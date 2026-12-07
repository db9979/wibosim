// Volatilitätsunterbrechung darf sich nicht endlos wiederholen (Saison-Zeitraffer: WIBC tagelang eingefroren,
// ETFs ganze Turbo-Tage ohne Umsatz). Ursachen: Tageswechsel brach die Krypto-Auktion ohne Ausgleich ab (Kurs und
// Referenz blieben stehen), und im Turbo mit kurzen Tagen dauerte eine Auktion länger als der Handelstag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-vloop-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
settings.news.enabled = false;

function setup(dayMs = 15 * 60_000) {
  settings.game.dayMs = dayMs;
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-vloop-g-'))), now: () => clock.t });
  const starts = [];
  const orig = g.ex.startVola.bind(g.ex);
  g.ex.startVola = (s, reason, mult) => { if (!s.volaEndsAt && !s.delisted) starts.push({ sym: s.symbol, t: clock.t }); return orig(s, reason, mult); };
  return { g, clock, starts };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };

test('fairer Wert 15 % über dem letzten Kurs: Unterbrechung endet nach höchstens 2 Auktionen', () => {
  const ctx = setup();
  const { g, starts } = ctx;
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) step(ctx);
  assert.equal(g.market.phase, 'continuous');
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.allDay && !x.delisted);
  s.volaEndsAt = 0; s.refAuction = s.last;
  const target = s.last * 1.15;
  s.fair = target; s.fv = null; s.imp = 0;
  const fixFair = () => { s.fair = target; s.imp = 0; };
  let cont = 0;
  for (let i = 0; i < 400 && g.market.phase === 'continuous'; i++) {
    fixFair(); step(ctx);
    if (g.ex.status(s) === 'continuous' && starts.some((x) => x.sym === s.symbol)) cont++;
    if (cont > 30) break;
  }
  const mine = starts.filter((x) => x.sym === s.symbol);
  assert.ok(mine.length >= 1, 'der Sprung löst eine Unterbrechung aus');
  assert.ok(mine.length <= 2, `höchstens 2 Auktionen, waren ${mine.length}`);
  assert.equal(g.ex.status(s), 'continuous');
  assert.ok(Math.abs(s.last / target - 1) < 0.03, `Kurs schließt zum fairen Wert auf (${s.last} vs. ${target.toFixed(2)})`);
});

test('Krypto im Turbo mit 1-Minuten-Tagen: Unterbrechung übersteht den Tageswechsel und endet mit Auktion', () => {
  const ctx = setup(60_000);
  const { g, starts } = ctx;
  const s = g.stocks.get('WIBC');
  step(ctx, 5);
  s.volaEndsAt = 0; s.refAuction = s.last;
  // Unterbrechung kurz vor dem Tageswechsel
  const day0 = g.day;
  for (let i = 0; i < 200 && g.clock.state().nextPreOpen - g.clock.now() > 3000; i++) step(ctx);
  assert.equal(g.day, day0);
  s.fair = s.last * 1.3; s.imp = 0;
  g.ex.startVola(s, 'Test');
  assert.ok(s.volaEndsAt > 0);
  assert.ok(s.volaEndsAt - g.clock.now() <= 10_000 + 2500 + 1, 'Auktion im kurzen Turbo-Tag gekürzt');
  let after = null;
  for (let i = 0; i < 30 && s.volaEndsAt; i++) { step(ctx); if (g.day !== day0 && s.volaEndsAt) after = true; }
  assert.ok(after, 'Unterbrechung läuft über den Tageswechsel weiter (nicht stillschweigend abgebrochen)');
  assert.equal(s.volaEndsAt, 0);
  assert.equal(s.lastAuction?.kind, 'vola', 'endet mit Auktion');
  assert.ok(Math.abs(s.last / (s.fair * Math.exp(s.imp ?? 0)) - 1) < 0.05, 'Kurs nach der Auktion am fairen Wert');
  // danach über mehrere Tage: kein Dauer-Stillstand
  starts.length = 0;
  let vola = 0;
  const prices = new Set();
  for (let i = 0; i < 600; i++) { step(ctx); if (s.volaEndsAt) vola++; prices.add(s.last); }
  assert.ok(vola < 150, `WIBC höchstens ein Viertel der Zeit unterbrochen (${vola}/600 Takte)`);
  assert.ok(prices.size > 100, 'Kurs bewegt sich');
});

test('Folgeunterbrechungen weiten den Korridor schrittweise', () => {
  const ctx = setup();
  const { g, clock } = ctx;
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) step(ctx);
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.allDay);
  g.ex.startVola(s, 'Test');
  assert.equal(s.volaStreak, 0);
  s.volaEndsAt = clock.t - 1; step(ctx);
  assert.equal(s.volaEndsAt, 0);
  g.ex.startVola(s, 'Test');
  assert.equal(s.volaStreak, 1, 'kurz danach: Folgeunterbrechung');
  s.volaEndsAt = clock.t - 1; step(ctx);
  clock.t += 10 * 60_000;
  g.ex.startVola(s, 'Test');
  assert.equal(s.volaStreak, 0, 'mit Abstand: wieder normaler Korridor');
});
