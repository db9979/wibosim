import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrderBook } from './orderbook.js';

test('Preis-Zeit-Priorität und Teilausführung', () => {
  const b = new OrderBook('X');
  b.submit({ ownerId: 'a', side: 'sell', type: 'limit', qty: 10, price: 101 });
  b.submit({ ownerId: 'b', side: 'sell', type: 'limit', qty: 10, price: 100 });
  b.submit({ ownerId: 'c', side: 'sell', type: 'limit', qty: 10, price: 100 });
  const { order, trades } = b.submit({ ownerId: 'd', side: 'buy', type: 'limit', qty: 25, price: 101 });
  assert.deepEqual(trades.map((t) => [t.sellerId, t.qty, t.price]), [['b', 10, 100], ['c', 10, 100], ['a', 5, 101]]);
  assert.equal(order.status, 'filled');
  assert.equal(b.depth().asks[0].qty, 5);
});

test('Limit-Order ruht im Buch, Market-Order ohne Liquidität wird storniert', () => {
  const b = new OrderBook('X');
  const r = b.submit({ ownerId: 'a', side: 'buy', type: 'limit', qty: 5, price: 99 });
  assert.equal(r.order.status, 'open');
  assert.equal(b.bestBid(), 99);
  const m = b.submit({ ownerId: 'b', side: 'buy', type: 'market', qty: 5 });
  assert.equal(m.order.status, 'cancelled');
  assert.ok(b.cancel(r.order.id, 'a'));
  assert.equal(b.bestBid(), null);
});

test('Self-Trade-Prevention', () => {
  const b = new OrderBook('X');
  b.submit({ ownerId: 'a', side: 'sell', type: 'limit', qty: 5, price: 100 });
  const { trades } = b.submit({ ownerId: 'a', side: 'buy', type: 'limit', qty: 5, price: 100 });
  assert.equal(trades.length, 0);
});

test('Iceberg zeigt nur die Spitze und lädt nach', () => {
  const b = new OrderBook('X');
  b.submit({ ownerId: 'a', side: 'sell', type: 'limit', qty: 100, price: 100, peak: 10 });
  assert.equal(b.depth().asks[0].qty, 10);
  const { trades } = b.submit({ ownerId: 'b', side: 'buy', type: 'limit', qty: 25, price: 100 });
  assert.equal(trades.reduce((x, t) => x + t.qty, 0), 25);
  assert.equal(b.depth().asks[0].qty, 5, 'neue Spitze nach zwei vollen Scheiben');
});

test('FOK: ganz oder gar nicht, IOC: Rest verfällt', () => {
  const b = new OrderBook('X');
  b.submit({ ownerId: 'a', side: 'sell', type: 'limit', qty: 10, price: 100 });
  const fok = b.submit({ ownerId: 'b', side: 'buy', type: 'limit', qty: 20, price: 100, tif: 'fok' });
  assert.equal(fok.order.status, 'cancelled');
  assert.equal(fok.trades.length, 0);
  const ioc = b.submit({ ownerId: 'b', side: 'buy', type: 'limit', qty: 20, price: 100, tif: 'ioc' });
  assert.equal(ioc.order.filled, 10);
  assert.equal(ioc.order.status, 'partial-cancelled');
  assert.equal(b.bestBid(), null);
});

test('Preiskorridor stoppt die Ausführung außerhalb der Grenzen', () => {
  const b = new OrderBook('X');
  b.submit({ ownerId: 'a', side: 'sell', type: 'limit', qty: 10, price: 100 });
  b.submit({ ownerId: 'a', side: 'sell', type: 'limit', qty: 10, price: 110 });
  const r = b.submit({ ownerId: 'b', side: 'buy', type: 'market', qty: 20 }, { lo: 95, hi: 105 });
  assert.equal(r.order.filled, 10);
  assert.equal(r.stopped, true);
});

test('Auktion: Einheitspreis mit maximalem Volumen, Buch danach nicht gekreuzt', () => {
  const b = new OrderBook('X');
  b.addResting({ ownerId: 'a', side: 'buy', type: 'limit', qty: 10, price: 102 });
  b.addResting({ ownerId: 'b', side: 'buy', type: 'limit', qty: 10, price: 100 });
  b.addResting({ ownerId: 'c', side: 'sell', type: 'limit', qty: 15, price: 99 });
  b.addResting({ ownerId: 'd', side: 'sell', type: 'limit', qty: 10, price: 101 });
  const ind = b.indicative(100);
  assert.equal(ind.volume, 15);
  const r = b.uncross(100);
  assert.equal(r.volume, 15);
  assert.ok(r.trades.every((t) => t.price === r.price && t.auction));
  assert.ok(!(b.bestBid() >= b.bestAsk()), 'Buch nicht mehr gekreuzt');
});

test('Auktion: Market-Orders haben Vorrang, Reste verfallen', () => {
  const b = new OrderBook('X');
  b.addResting({ ownerId: 'a', side: 'buy', type: 'market', qty: 30 });
  b.addResting({ ownerId: 'c', side: 'sell', type: 'limit', qty: 20, price: 99 });
  const r = b.uncross(100);
  assert.equal(r.volume, 20);
  assert.equal(b.bids.length, 0);
});
