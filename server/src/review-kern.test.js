// Regressionstests der Code-Prüfung „Kern“ (Handel und Buchhaltung): Neustart-Konsistenz der Kursdaten,
// Ausführungsprüfung über mehrere Teilausführungen, Fill-or-Kill, Aufräumen der Hebelprodukte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kern-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { roundTick } = await import('./orderbook.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

/** frisches Spiel im fortlaufenden Handel */
async function world(names = ['Kernprueferin']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kern-g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  let store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const ps = [];
  for (const name of names) ps.push((await g.register({ name, password: 'geheim123' })).player);
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  assert.equal(g.market.phase, 'continuous');
  const reopen = () => { g.flush(true); store.close(); store = new Store(dir); return new Game({ store, now: () => clock.t }); };
  return { g, ps, clock, reopen };
}

/** Buch eines Werts leeren (nur zwischen zwei Takten – die Bots quotieren im nächsten Takt neu) */
function clearBook(g, sym) {
  const s = g.stocks.get(sym);
  for (const o of [...s.book.orders.values()]) s.book.cancel(o.id);
  return s;
}

test('Neustart: Referenzkurs der Auktion, Leih-Rückruf, letzte Auktion und Vortagesflüsse bleiben erhalten', async () => {
  const { g, reopen } = await world();
  const s = g.stocks.get('RHBK');
  s.refAuction = roundTick(s.last * 0.97);
  s.lend = { recalled: 0.25 };
  s.lastAuction = { kind: 'open', price: s.refAuction, volume: 123, ts: 42 };
  s.flowPrev = { noise: 7, players: 3, day: g.day };
  g.metaDirty = true;
  const g2 = reopen();
  const s2 = g2.stocks.get('RHBK');
  assert.equal(s2.refAuction, s.refAuction, 'Referenzkurs der letzten Auktion (statischer Preiskorridor)');
  assert.equal(s2.lend.recalled, 0.25, 'ein Rückruf der Leihgeber darf nicht durch einen Neustart verschwinden');
  assert.equal(g2.ex.lendPool(s2), g.ex.lendPool(s));
  assert.deepEqual(s2.lastAuction, s.lastAuction);
  assert.deepEqual(s2.flowPrev, s.flowPrev);
});

test('Teilausführungen gegen mehrere ruhende Orders desselben Kontos: Kaufkraft wird kumuliert geprüft', async () => {
  const { g, ps: [b] } = await world(['Bieterin']);
  const s = clearBook(g, 'RHBK');
  const px = roundTick(s.last * 0.99);
  const qty = Math.floor(40_000 / px);
  g.placeOrder(b, { symbol: s.symbol, side: 'buy', type: 'limit', price: px, qty, tif: 'gtc' });
  g.placeOrder(b, { symbol: s.symbol, side: 'buy', type: 'limit', price: px, qty, tif: 'gtc' });
  assert.equal(s.book.openOrdersOf(b.id).length, 2);
  // Kaufkraft sinkt nach dem Platzieren (z. B. Verluste an anderer Stelle): nur noch für eine der beiden Orders
  g.adminAction(b, 'cash', { id: b.id, value: -50_000 });
  assert.ok(b.cash > qty * px * 1.01 && b.cash < 2 * qty * px);
  g.ex.botOrder(s, 'noise', 'sell', 2 * qty, roundTick(px * 0.99));
  assert.equal(b.positions[s.symbol]?.qty, qty, 'nur die gedeckte Order wird ausgeführt');
  assert.ok(b.cash >= -1e-6, `Konto überzogen: ${b.cash}`);
  assert.equal(s.book.openOrdersOf(b.id).length, 0, 'die nicht mehr gedeckte Order wird gestrichen');
});

test('Teilausführungen eines Leerverkaufs über mehrere ruhende Orders: Margin wird kumuliert geprüft', async () => {
  const { g, ps: [b] } = await world(['Shorterin']);
  const s = clearBook(g, 'RHBK');
  const px = roundTick(s.last * 1.01);
  const qty = Math.floor(60_000 / px);
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: px, qty, tif: 'gtc' });
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: px, qty, tif: 'gtc' });
  // Eigenkapital sinkt: 100 000 − 60 000 = 40 000 € → höchstens 80 000 € Short-Volumen (50 % Initial Margin)
  g.adminAction(b, 'cash', { id: b.id, value: -60_000 });
  g.ex.botOrder(s, 'noise', 'buy', 2 * qty, roundTick(px * 1.01));
  const m = g.margin(b);
  assert.equal(b.positions[s.symbol]?.qty, -qty, 'nur ein Leerverkauf innerhalb der Margin');
  assert.ok(m.short <= (m.equity / g.cfg.initialMargin) * 1.05 + 1e-6, `Short ${m.short} über der Margin (Eigenkapital ${m.equity})`);
});

test('Fill-or-Kill: ganz oder gar nicht, auch wenn eine ruhende Order beim Ausführen nicht mehr gedeckt ist', async () => {
  const { g, ps: [a, b, c] } = await world(['Kaeuferin', 'Gesperrt', 'Verkaeufer']);
  const s = clearBook(g, 'RHBK');
  const px = roundTick(s.last);
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: px, qty: 60, tif: 'gtc' });   // Leerverkauf
  g.placeOrder(c, { symbol: s.symbol, side: 'sell', type: 'limit', price: roundTick(px + 0.01), qty: 40, tif: 'gtc' });
  b.locked = true;   // Eigenkapital negativ: Leerverkäufe nicht mehr erlaubt
  const before = a.cash;
  const r = g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'limit', price: roundTick(px + 0.05), qty: 100, tif: 'fok' });
  assert.equal(r.filled, 0, 'Fill-or-Kill darf nicht teilweise ausgeführt werden');
  assert.equal(a.positions[s.symbol], undefined);
  assert.equal(a.cash, before);
});

test('Hebelprodukte: vom Markt genommene Turbos werden nach einigen Tagen aus dem Spielstand entfernt', async () => {
  const { g } = await world();
  const d = g.derivs;
  const u = 'GOLD';
  const s = g.stocks.get(u);
  const was = s.last;
  // Kurs springt weit weg: Turbos mit Hebel < 1,6 (und ohne Inhaber) nimmt der Emittent vom Markt
  s.last = was * 0.35;
  d.issue({ warrants: false });
  s.last = was;
  const gone = [...d.products.values()].filter((p) => p.u === u && p.status === 'delisted');
  assert.ok(gone.length > 0, 'Testvoraussetzung: Turbos vom Markt genommen');
  g.day += 5;
  d.onNewDay();
  for (const p of gone) assert.ok(!d.products.has(p.id), `Produkt ${p.id} (${p.status}) bleibt für immer im Spielstand`);
});

test('Neustart während einer Volatilitätsunterbrechung: die Auktion wird danach ordentlich ausgeglichen', async () => {
  const { g, ps: [a, b], clock, reopen } = await world(['Marktkauf', 'Limitverkauf']);
  const s = g.stocks.get('RHBK');
  const was = settings.game.volAuctionSec;
  settings.game.volAuctionSec = 5;   // kurze Unterbrechung: endet sicher noch im fortlaufenden Handel
  g.ex.startVola(s, 'Prüfung');
  settings.game.volAuctionSec = was;
  assert.equal(g.ex.status(s), 'vola');
  g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty: 10 });
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: roundTick(s.last * 0.99), qty: 10, tif: 'gtc' });
  const g2 = reopen();
  const s2 = g2.stocks.get('RHBK');
  assert.ok(s2.volaEndsAt > 0, 'die Unterbrechung läuft nach dem Neustart weiter');
  assert.equal(g2.ex.status(s2), 'vola');
  for (let i = 0; i < 200 && g2.market.phase === 'continuous' && s2.volaEndsAt; i++) { clock.t += 1000; g2.tick(); }
  assert.equal(s2.volaEndsAt, 0);
  const left = [...s2.book.orders.values()].filter((o) => o.type === 'market');
  assert.deepEqual(left.map((o) => o.ownerId), [], 'keine Market-Order bleibt im fortlaufenden Handel im Buch liegen');
  assert.equal(g2.players.get(a.id).positions[s.symbol]?.qty, 10, 'die Market-Order wird in der Auktion ausgeführt');
});
