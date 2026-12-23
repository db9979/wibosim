// Stopp oder Ziel löst aus, während die Mutter-Order erst teilweise ausgeführt ist (Gesamtprüfung M2, Entscheidung E3)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-brrest-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { roundTick } = await import('./orderbook.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, recallsEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3 });
settings.news.enabled = false;

/** Mutter-Order über 100 Stück, 30 davon ausgeführt */
async function setup(side, bracket) {
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) }, notes = [];
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-brr-'))), now: () => clock.t, broadcast() {}, sendTo() {}, isOnline: () => true, kick() {} });
  const a = (await g.register({ name: 'Klammer', password: 'geheim123' })).player;
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  const notify = g.notify.bind(g);
  g.notify = (id, n) => { if (id === a.id) notes.push(n); return notify(id, n); };
  const s = g.stocks.get('KRMA');
  const buy = side === 'buy';
  // abseits der Quotes des Market Makers: Ausgeführt wird nur, was der Test selbst einstellt
  const lim = roundTick(s.last * (buy ? 0.97 : 1.03));
  const f = (pct) => roundTick(lim * (1 + (buy ? 1 : -1) * pct));
  const parent = g.placeOrder(a, { symbol: 'KRMA', side, type: 'limit', qty: 100, price: lim, tif: 'gtc', bracket: { tpTrigger: f(0.05), ...(bracket ?? { stopTrigger: f(-0.05) }) } });
  assert.equal(parent.filled, 0);
  const o = s.book.orders.get(parent.id);
  const fill = (n) => { s.book.cancelAllOf('bot:mm:KRMA'); g.ex.botOrder(s, 'noise', buy ? 'sell' : 'buy', n, lim); };
  fill(30);
  assert.equal(o.filled, 30);
  const legs = () => g.ex.condOrders.filter((c) => c.parent === parent.id);
  assert.deepEqual(legs().map((c) => [c.status, c.qty]), [['conditional', 30], ['conditional', 30]]);
  return { g, a, s, o, legs, notes, fill, clock };
}
const run = (g) => g.ex.tick(1000);

for (const side of ['buy', 'sell']) for (const leg of ['takeprofit', 'stop', 'trailing']) {
  test(`${side === 'buy' ? 'Kauf' : 'Leerverkauf'}: ${leg} löst aus → Rest gestrichen und gemeldet, nichts ungeschützt`, async () => {
    const { g, a, s, o, legs, notes } = await setup(side, leg === 'trailing' ? { trailPct: 5 } : null);
    const c = legs().find((x) => x.type === leg);
    if (leg === 'trailing') c.ref = c.dir === 'below' ? s.last * 1.2 : s.last * 0.8; else c.trigger = c.dir === 'below' ? s.last * 1.1 : s.last * 0.9;
    run(g);
    assert.equal(s.book.orders.has(o.id), false, 'Rest nicht mehr im Buch');
    assert.equal(legs().length, 0);
    assert.equal(a.positions.KRMA?.qty ?? 0, 0, 'die 30 Stück sind geschlossen');
    const n = notes.find((x) => /^Rest der (Kauf|Verkaufs)order KRMA gestrichen/.test(x.title));
    assert.ok(n); assert.match(n.text, /30 von 100 Stück/); assert.match(n.text, /70 Stück/);
    g.store.close();
  });
}

test('Position vorher von Hand geschlossen: Stopp entfällt, der ungeschützte Rest auch', async () => {
  const { g, a, s, o, legs, notes } = await setup('buy');
  a.positions.KRMA.qty = 0;
  legs().find((x) => x.type === 'stop').trigger = s.last * 1.1;
  run(g);
  assert.equal(s.book.orders.has(o.id), false);
  assert.ok(notes.some((x) => /entfällt/.test(x.title)) && notes.some((x) => /^Rest der/.test(x.title)));
  g.store.close();
});

test('Ganz ausgeführte Mutter-Order: keine Streichung, keine Meldung', async () => {
  const { g, s, o, legs, notes, fill } = await setup('buy');
  fill(70);
  assert.equal(o.filled, 100);
  legs().find((x) => x.type === 'stop').trigger = s.last * 1.1;
  run(g);
  assert.ok(!notes.some((x) => /^Rest der/.test(x.title)));
  g.store.close();
});

test('Trailing-Stopp: eine weitere Teilausführung lockert ihn nicht', async () => {
  const { g, s, legs, fill } = await setup('buy', { trailPct: 5 });
  const c = legs().find((x) => x.type === 'trailing');
  c.ref = s.last * 1.03; const ref = c.ref;
  fill(10);
  assert.equal(c.qty, 40); assert.equal(c.ref, ref);
  g.store.close();
});

test('Neustart zwischen Teilausführung und Auslösung: der Rest wird trotzdem gestrichen', async () => {
  const { g, a, o, clock } = await setup('buy');
  g.flush(true);
  const g2 = new Game({ store: g.store, now: () => clock.t, broadcast() {}, sendTo() {}, isOnline: () => true, kick() {} });
  const s2 = g2.stocks.get('KRMA');
  assert.equal(s2.book.orders.get(o.id)?.filled, 30);
  clock.t += 1000; g2.tick();
  const c = g2.ex.condOrders.find((x) => x.parent === o.id && x.type === 'stop');
  assert.ok(c);
  c.trigger = s2.last * 1.1;
  for (let i = 0; i < 5 && g2.ex.condOrders.includes(c); i++) { clock.t += 1000; g2.tick(); }
  assert.equal(s2.book.orders.has(o.id), false);
  assert.ok(g2.players.get(a.id));
  g.store.close();
});
