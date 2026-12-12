// Regressionstest (Prüf-Simulation, Seed 11): wartende Bracket-Beine ohne Mutter-Order nach einem ausgelösten Stopp.
// Die ausgelöste Order strich im selben Takt die ruhende Mutter-Order (Selbsthandel bzw. Deckungsprüfung im Buch),
// #dropOrphans nahm die Beine heraus – #processConditional schrieb danach aber seine alte Momentaufnahme der Liste
// zurück und holte die Beine wieder herein.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-brorph-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, recallsEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3 });
settings.news.enabled = false;

const orphans = (g) => g.ex.condOrders.filter((c) => c.status === 'pending' && c.parent && !g.stocks.get(c.symbol)?.book.orders.has(c.parent));

test('Ausgelöster Stopp streicht die Mutter-Order einer Bracket-Order: wartende Beine bleiben weg', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bro-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Klammer', password: 'geheim123' })).player;
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  assert.equal(g.market.phase, 'continuous');

  const sym = 'KRMA', s = g.stocks.get(sym);
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'market', qty: 10 });
  assert.equal(a.positions[sym]?.qty, 10);
  const stop = g.placeOrder(a, { symbol: sym, side: 'sell', type: 'stop', qty: 10, trigger: Math.round(s.last * 0.97 * 100) / 100 });
  const lim = Math.round(s.last * 0.85 * 100) / 100;
  const parent = g.placeOrder(a, { symbol: sym, side: 'buy', type: 'limit', qty: 10, price: lim, tif: 'gtc', bracket: { stopTrigger: Math.round(lim * 0.95 * 100) / 100, tpTrigger: Math.round(lim * 1.1 * 100) / 100 } });
  assert.equal(g.ex.condOrders.filter((c) => c.parent === parent.id && c.status === 'pending').length, 2);

  // Stopp sicher auslösen; während seine Market-Order ins Buch geht, streicht das Buch die ruhende Mutter-Order
  // (nachgestellt: Selbsthandelsschutz bzw. „nicht mehr gedeckt“ entfernen sie mitten im Abgleich)
  g.ex.condOrders.find((c) => c.id === stop.id).trigger = s.last * 10;
  const touch = g.derivs.touch.bind(g.derivs);
  g.derivs.touch = (...args) => {
    s.book.removeWhere((o) => o.id === parent.id, 'cancelled');
    return touch(...args);
  };
  try { g.ex.tick(1000); } finally { g.derivs.touch = touch; }

  assert.ok(!s.book.orders.has(parent.id), 'Mutter-Order gestrichen');
  assert.ok(!g.ex.condOrders.some((c) => c.id === stop.id), 'Stopp ausgelöst');
  assert.deepEqual(orphans(g).map((c) => c.id), [], 'keine wartenden Beine ohne Mutter-Order');
  store.close();
});

test('Neustart: wartende Bracket-Beine ohne Mutter-Order im gespeicherten Stand entfallen beim Laden', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bro-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  let store = new Store(dir);
  let g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Altstand', password: 'geheim123' })).player;
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  const s = g.stocks.get('RHBK');
  const lim = Math.round(s.last * 0.85 * 100) / 100;
  const parent = g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'limit', qty: 10, price: lim, tif: 'gtc', bracket: { stopTrigger: Math.round(lim * 0.95 * 100) / 100 } });
  // älterer Stand: Mutter-Order fehlt, das wartende Bein wurde trotzdem gespeichert
  s.book.removeWhere((o) => o.id === parent.id, 'cancelled');
  g.markDirty(a);
  g.flush(true);
  store.close();
  store = new Store(dir);
  g = new Game({ store, now: () => clock.t });
  assert.deepEqual(orphans(g).map((c) => c.id), []);
  store.close();
});
