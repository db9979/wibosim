// Erfolge aus dem Firmenleben (achievements.js → AchievementHooks): Börsengang, Rückzug, Insolvenz, Split/Abspaltung/Fusion.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-corpach-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { ACHIEVEMENTS, CORP_CHRONICLER_N } = await import('./achievements.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ca-'))) {
  const clock = { t: Date.now() };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const count = (p, id) => p.achievements.filter((x) => x === id).length;

test('Erfolge Firmenleben: Definitionen vollständig, deutsche Texte, eigener Abschnitt', () => {
  const ids = ['ipo_first', 'ipo_5', 'ipo_rocket', 'split_held', 'spinoff_received', 'merger_converted', 'delist_paid', 'squeeze_profit', 'delist_zero', 'sold_before_default', 'short_default', 'corp_chronicler'];
  for (const id of ids) {
    const a = ACHIEVEMENTS[id];
    assert.ok(a, id);
    assert.equal(a.group, 'corp');
    assert.ok(a.title.length >= 3 && a.desc.length >= 10);
  }
});

test('Börsengang: Zuteilung → „Zeichnungsschein“, fünf verschiedene → „Emissionsprofi“, nichts doppelt', async () => {
  const { g } = setup();
  const p = await player(g, 'Zeichner');
  const x = g.adminAction({ name: 'admin' }, 'ipo', { value: { sector: 'tech', name: 'Erfolgswerk AG' } });
  const ipo = g.ipo.pending.find((i) => i.id === x.ipo);
  g.ipo.subscribe(p, ipo.id, 50);
  ipo.fair = ipo.hi * 2;
  g.macro.sentiment = 1;
  g.day = ipo.closeDay;
  g.ipo.newDay();
  assert.ok(p.positions[ipo.symbol]?.qty > 0, 'zugeteilt');
  assert.ok(p.achievements.includes('ipo_first'));
  assert.ok(!p.achievements.includes('ipo_5'));
  // dieselbe Zuteilung noch einmal gemeldet: zählt nicht doppelt
  for (let i = 0; i < 6; i++) g.achievements.onEvent(p, 'ipoSubscribed', { id: ipo.id, symbol: ipo.symbol, qty: 1 });
  assert.equal(p.achStats.ipos.length, 1);
  assert.ok(!p.achievements.includes('ipo_5'));
  for (const id of ['a', 'b', 'c', 'd']) g.achievements.onEvent(p.name, 'ipoSubscribed', { id, qty: 3 });
  assert.ok(p.achievements.includes('ipo_5'));
  assert.equal(count(p, 'ipo_first'), 1);
  // keine Zuteilung (qty 0) zählt nicht
  const q = await player(g, 'Leerausgang');
  g.achievements.onEvent(q, 'ipoSubscribed', { id: 'z', qty: 0 });
  assert.ok(!q.achievements.includes('ipo_first'));
});

test('Börsenneuling +50 % seit Erstnotiz → „Frühstarter“ (nur mit Gewinn)', async () => {
  const { g } = setup();
  const p = await player(g, 'Raketenfan');
  const x = g.adminAction({ name: 'admin' }, 'ipo', { value: { sector: 'energy', name: 'Steilflug Energie AG' } });
  const ipo = g.ipo.pending.find((i) => i.id === x.ipo);
  g.ipo.subscribe(p, ipo.id, 40);
  ipo.fair = ipo.hi * 2; g.macro.sentiment = 1; g.day = ipo.closeDay;
  g.ipo.newDay();
  const s = g.stocks.get(ipo.symbol);
  g.store.recordBar({ symbol: s.symbol, day: g.day, ts: Date.now(), o: ipo.price, h: ipo.price, l: ipo.price, c: ipo.price, v: 1 });
  g.day += 1;
  s.last = ipo.price * 1.3;
  g.achievements.periodic(p);
  assert.ok(!p.achievements.includes('ipo_rocket'), '+30 % reicht nicht');
  s.last = ipo.price * 1.55;
  g.achievements.periodic(p);
  assert.ok(p.achievements.includes('ipo_rocket'));
});

test('Abwicklung nach Insolvenz: Aktionär „Wertpapier-Tapete“, Leerverkäufer „Pleitegeier“, rechtzeitiger Verkäufer „Rettungsboot“', async () => {
  const ctx = setup();
  const { g } = ctx;
  const holder = await player(g, 'Bisszuletzt'), shorty = await player(g, 'Geier'), quick = await player(g, 'Fluchtweg'), late = await player(g, 'Zuspaet');
  toContinuous(ctx);
  const sym = 'KRMA';
  g.placeOrder(holder, { symbol: sym, side: 'buy', type: 'market', qty: 30 });
  g.placeOrder(shorty, { symbol: sym, side: 'sell', type: 'market', qty: 20 });
  g.placeOrder(quick, { symbol: sym, side: 'buy', type: 'market', qty: 25 });
  g.placeOrder(late, { symbol: sym, side: 'buy', type: 'market', qty: 25 });
  step(ctx, 3);
  g.placeOrder(quick, { symbol: sym, side: 'sell', type: 'market', qty: 25 });          // ganz raus
  g.placeOrder(late, { symbol: sym, side: 'sell', type: 'market', qty: 10 });           // noch investiert
  g.flush(true);                                                                          // Verkäufe stehen im Journal
  g.credit.default(g.stocks.get(sym), 0.3, { liquidate: true, why: 'Test' });
  assert.ok(holder.achievements.includes('delist_zero'));
  assert.ok(!holder.achievements.includes('delist_paid'), '0 € ist keine Abfindung');
  assert.ok(shorty.achievements.includes('short_default'));
  assert.ok(quick.achievements.includes('sold_before_default'));
  assert.ok(!late.achievements.includes('sold_before_default'), 'wer noch hält, ist nicht ausgestiegen');
  assert.ok(!holder.achievements.includes('sold_before_default'));
});

test('Rettungsboot: großer Verlust beim Ausstieg zählt nicht', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = await player(g, 'Panikverkauf');
  toContinuous(ctx);
  const s = g.stocks.get('NVLT');
  // Verkauf mit 30 % Verlust (Journal direkt, wie ihn recordFill schreibt)
  g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: s.symbol, side: 'sell', qty: 10, price: 70, fee: 0, realized: -300, kind: 'trade' });
  g.achievements.onDefault(s);
  assert.ok(!p.achievements.includes('sold_before_default'));
  const q = await player(g, 'Gutgelaunt');
  g.recordFill({ ts: g.clock.now(), owner: q.id, account: q.id, symbol: s.symbol, side: 'sell', qty: 10, price: 95, fee: 0, realized: -50, kind: 'trade' });
  g.achievements.onDefault(s);
  assert.ok(q.achievements.includes('sold_before_default'), '−5 % ist ein kleiner Verlust');
});

test('Squeeze-out mit Gewinn → „Abgefunden“ und „Zitronenpresse“', async () => {
  const ctx = setup();
  const { g } = ctx;
  settings.game.delistTakeover = true;
  try {
    const a = await player(g, 'Andiener2'), h = await player(g, 'Halter2');
    toContinuous(ctx);
    g.placeOrder(a, { symbol: 'GRNH', side: 'buy', type: 'market', qty: 60 });
    g.placeOrder(h, { symbol: 'GRNH', side: 'buy', type: 'market', qty: 40 });
    const o = g.corp.takeover('GRNH', 'HLIO');
    g.corp.tender(a, 'GRNH', 60);
    Object.assign(o, { p: 1, endDay: g.day, accept: 0.99 });
    h.positions.GRNH.avgCost = o.price * 0.8;                 // Einstand sicher unter dem Angebot
    g.corp.newDay();
    assert.equal(g.stocks.get('GRNH').delisted?.reason, 'takeover');
    assert.ok(h.achievements.includes('delist_paid'));
    assert.ok(h.achievements.includes('squeeze_profit'));
    assert.ok(!a.achievements.includes('delist_paid'), 'wer angedient hat, wurde nicht abgefunden');
  } finally { settings.game.delistTakeover = false; }
});

test('Haken für Split, Abspaltung, Fusion; „Wirtschaftshistoriker“; übersteht Neustart ohne Doppelvergabe', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const p = await player(g, 'Chronist');
  assert.deepEqual(g.achievements.onEvent(p.id, 'splitHeld', { symbol: 'KRMA', ratio: 4 }), ['split_held']);
  assert.deepEqual(g.achievements.onEvent(p.name, 'spinoffReceived', { symbol: 'NEU1', from: 'KRMA', qty: 10 }), ['spinoff_received']);
  assert.deepEqual(g.achievements.onEvent(p, 'mergerConverted', { from: 'A', to: 'B', qty: 5 }), ['merger_converted']);
  assert.deepEqual(g.achievements.onEvent(p, 'splitHeld', { symbol: 'KRMA' }), [], 'kein zweites Mal');
  assert.deepEqual(g.achievements.onEvent(p, 'unbekannt', {}), []);
  assert.deepEqual(g.achievements.onEvent('niemand', 'splitHeld', {}), []);
  g.achievements.onEvent(p, 'ipoSubscribed', { id: 'x1', qty: 1 });
  assert.ok(!p.achievements.includes('corp_chronicler'));
  const got = g.achievements.onEvent(p, 'delistPaid', { symbol: 'Z', reason: 'admin', pnl: -5, qty: 3, price: 10 });
  assert.equal(CORP_CHRONICLER_N, 5);
  assert.deepEqual(got, ['delist_paid', 'corp_chronicler']);
  // Battle-Depot zählt für den Besitzer, Clan-Fonds nicht
  assert.equal(g.achievements.player({ id: 'b:x', owner: p.id }), p);
  assert.equal(g.achievements.player({ id: 'f:x', owner: p.id, kind: 'fund' }), null);
  const n = p.achievements.length;
  g.flush(true);
  ctx.store.close();
  const g2 = new Game({ store: new Store(dir) });
  const p2 = g2.players.get(p.id);
  assert.equal(p2.achievements.length, n);
  for (const id of ['split_held', 'spinoff_received', 'merger_converted', 'delist_paid', 'corp_chronicler', 'ipo_first']) assert.equal(count(p2, id), 1, id);
  assert.deepEqual(g2.achievements.onEvent(p2, 'mergerConverted', {}), []);
  assert.deepEqual(p2.achStats.ipos, ['x1']);
  assert.ok(g2.profile(p2).allAchievements.some((a) => a.id === 'corp_chronicler' && a.unlocked && a.group === 'corp'));
});
