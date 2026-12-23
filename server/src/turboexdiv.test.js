// Ex-Tag und Turbos (Gesamtprüfung M1): Basispreis und Knock-out-Schwelle sinken mit dem Dividendenabschlag
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-turboex-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { IDX } = await import('./derivatives.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  Date.now = () => clock.t;   // Umsätze tragen Date.now() – im Server dieselbe Uhr
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tex-'))), now: () => clock.t, broadcast() {}, sendTo() {}, isOnline: () => true, kick() {} });
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  assert.equal(g.market.phase, 'continuous');
  return { g, clock };
}
const act = (g, u, warrants = false) => [...g.derivs.products.values()].filter((p) => p.u === u && p.status === 'active' && (warrants ? p.kind === 'call' || p.kind === 'put' : p.kind === 'long' || p.kind === 'short'));
const near = (a, b, eps, m) => assert.ok(Math.abs(a - b) <= eps, `${m ?? ''} ${a} ≉ ${b} (±${eps})`);

test('Ex-Tag: Turbo Long und Short behalten Wert und Abstand, Optionsscheine und Bezugsverhältnis bleiben', async () => {
  const { g } = setup();
  const s = g.stocks.get('NVLT'), D = g.derivs;
  const p = (await g.register({ name: 'Turbofan', password: 'geheim123' })).player;
  const held = act(g, 'NVLT').find((x) => x.kind === 'short');
  p.derivs = { [held.id]: { qty: 10, avgCost: 1 } };
  const val = (x) => (x.kind === 'long' ? D.spot(x.u) - x.strike : x.strike - D.spot(x.u));
  const before = act(g, 'NVLT').map((x) => ({ x, v: val(x), ratio: x.ratio }));
  const idx = act(g, IDX).map((x) => ({ x, v: val(x) }));
  const warr = act(g, 'NVLT', true).map((x) => [x, x.strike]);
  assert.ok(before.length >= 4 && idx.length >= 4 && warr.length >= 4);
  const last0 = s.last, i0 = D.spot(IDX);
  g.ex.exDividend(s, 1.37);
  near(s.last, last0 - 1.37, 0.006);
  assert.ok(D.spot(IDX) < i0 - 0.5, 'Index sinkt mit');
  for (const { x, v, ratio } of before) { near(val(x), v, 2e-4, x.kind); assert.equal(x.ratio, ratio); assert.ok(val(x) >= v - 1e-9, 'nie näher an der Schwelle'); }
  for (const { x, v } of idx) near(val(x), v, 2e-4, 'WIBO-10');
  for (const [x, k] of warr) assert.equal(x.strike, k);
  const note = JSON.stringify(p.inbox ?? p.notifications ?? g.social.inbox?.(p) ?? '');
  if (note.length > 4) assert.match(note, /Turbo angepasst/);
  g.store.close();
});

test('Ex-Tag: weder Anpassung noch Abschlag löst einen Knock-out aus – auch ganz nah an der Schwelle und im laufenden Handel', () => {
  const { g, clock } = setup();
  const s = g.stocks.get('NVLT'), D = g.derivs;
  const [l] = act(g, 'NVLT').filter((x) => x.kind === 'long'), [k] = act(g, 'NVLT').filter((x) => x.kind === 'short');
  D.tick();   // Umsätze bis hierhin sind geprüft
  clock.t += 500;
  // Umsatz seit der letzten Prüfung zum alten Kurs: läge nach dem Abschlag über der gesenkten Schwelle des Short
  s.tape.unshift({ symbol: 'NVLT', price: s.last, qty: 1, ts: clock.t, side: 'buy' });
  l.strike = Math.round((s.last - 0.02) * 1e4) / 1e4; k.strike = Math.round((s.last + 0.02) * 1e4) / 1e4;
  g.ex.exDividend(s, 0.8);
  clock.t += 500;
  D.tick();
  assert.equal(l.status, 'active', 'Long lebt'); assert.equal(k.status, 'active', 'Short lebt');
  // Gegenprobe: eine vor dem Abschlag berührte Schwelle zählt weiterhin
  s.tape.unshift({ symbol: 'NVLT', price: k.strike + 0.01, qty: 1, ts: clock.t + 100, side: 'buy' });
  clock.t += 500;
  g.ex.exDividend(s, 0.8);
  assert.equal(k.status, 'ko'); assert.equal(l.status, 'active');
  g.store.close();
});
