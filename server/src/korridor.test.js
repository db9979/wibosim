// Preiskorridore (docs/BALANCING.md, Abschnitt 63): ruhige Werte enger, unruhige Phasen weiter, Krypto wie bisher; der
// dynamische Korridor hält Abstand zur Spanne des Market Makers (Kauf nach Verkauf zum Geldkurs ist keine Unterbrechung),
// ein echter Nachrichtensprung löst weiter eine Unterbrechung aus. corridorVolRef = 0: bisheriges Verhalten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-korr-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { CORRIDOR_SCALE, BOT_PRICE_PROTECT } = await import('./exchange.js');
settings.news.enabled = false;

// fester Zufall: die Bots handeln reproduzierbar
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const realRandom = Math.random;
test.after(() => { Math.random = realRandom; });

function setup(over = {}) {
  Math.random = mulberry32(42);
  Object.assign(settings.game, { dayMs: 15 * 60_000, corridorVolRef: 0.2, staticCorridor: 0.08, dynamicCorridor: 0.03, ...over });
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-korr-g-'))), now: () => clock.t });
  const starts = [];
  const orig = g.ex.startVola.bind(g.ex);
  g.ex.startVola = (s, reason, mult, info) => { if (!s.volaEndsAt && !s.delisted) starts.push({ sym: s.symbol, info }); return orig(s, reason, mult, info); };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) step();
  return { g, clock, starts, step };
}

test('Korridorfaktor: ruhige Werte enger, unruhige Phase weiter, Krypto wie bisher, 0 = fest', () => {
  const { g } = setup();
  const ex = g.ex;
  const bond = g.stocks.get('WIB2'), usd = g.stocks.get('USD'), coin = g.stocks.get('WIBC');
  const stock = [...g.stocks.values()].find((s) => s.kind === 'stock' && s.vol >= 0.3 && !s.delisted);
  for (const s of [bond, usd, stock]) { s.hDay = 1; s.hx = 0; }
  g.macro.volX = 0;
  assert.equal(ex.corridorScale(bond), CORRIDOR_SCALE[0], 'Anleihe: halb so weit');
  assert.ok(ex.corridorScale(usd) < 1 && ex.corridorScale(usd) >= CORRIDOR_SCALE[0], 'Dollar enger');
  assert.equal(ex.corridorScale(stock), 1, 'Aktie mit üblicher Vola: eingestellter Korridor');
  stock.hDay = 9;   // dreifache Vola (Vola-Cluster)
  assert.ok(Math.abs(ex.corridorScale(stock) - 1.5) < 1e-9, 'unruhige Phase: weiter');
  stock.hDay = 100;
  assert.equal(ex.corridorScale(stock), CORRIDOR_SCALE[1]);
  coin.hDay = 1;
  assert.ok(ex.corridorScale(coin) >= 2.5, 'Krypto mindestens wie bisher');
  settings.game.corridorVolRef = 0;
  assert.equal(ex.corridorScale(stock), 1);
  assert.equal(ex.corridorScale(bond), 1);
  assert.equal(ex.corridorScale(coin), coin.corridorMult);
});

test('dynamischer Korridor: mindestens doppelte Spanne des Market Makers plus Preisschutz der Bots', () => {
  const { g } = setup();
  const s = [...g.stocks.values()].find((x) => x.kind === 'bond' && x.issuer);
  s.volaEndsAt = 0; s.volaStreak = 0; s.refAuction = s.last;
  s.mmState = { mid: s.last, half: s.last * 0.012, ticks: 0 };   // 2,4 % breit (Hochzinsanleihe)
  const c = g.ex.corridor(s);
  assert.ok(c.hi / s.last - 1 >= 2 * 0.024 + BOT_PRICE_PROTECT - 1e-9, `oben ${c.hi / s.last - 1}`);
  settings.game.corridorVolRef = 0;
  assert.ok(Math.abs(g.ex.corridor(s).hi / s.last - 1 - 0.03) < 1e-9, 'ohne: fest 3 %');
});

test('Nachrichtensprung von 6 % löst bei einer gewöhnlichen Aktie weiter eine Unterbrechung aus; Rauschen nicht', () => {
  const ctx = setup();
  const { g, starts, step } = ctx;
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.delisted && x.vol >= 0.25 && x.vol <= 0.4 && (x.liq ?? 1) >= 1);
  s.hDay = 1; s.hx = 0; g.macro.volX = 0; s.volaEndsAt = 0; s.refAuction = s.last;
  step(60);
  assert.equal(starts.filter((x) => x.sym === s.symbol).length, 0, 'ohne Nachricht keine Unterbrechung');
  g.econ.shiftFair(s, 1.06);
  step(30);
  const mine = starts.filter((x) => x.sym === s.symbol);
  assert.ok(mine.length >= 1, 'Sprung löst eine Unterbrechung aus');
  assert.ok(['dynamisch', 'statisch'].includes(mine[0].info?.kind), `Art ${mine[0].info?.kind}`);
});
