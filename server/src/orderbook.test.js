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
