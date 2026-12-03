import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
let Game; let CONFIG;
before(async () => { ({ Game, CONFIG } = await import('./game.js')); });

function setup({ breaker = false } = {}) {
  CONFIG.cbThreshold = breaker ? 0.05 : 10;  // Unterbrechungen nur im eigenen Test
  CONFIG.marketHaltPct = breaker ? 0.07 : 10;
  const g = new Game();
  const a = g.register({ name: 'Alice', password: 'secret1' });
  const b = g.register({ name: 'Bob', password: 'secret2' });
  for (let i = 0; i < 20; i++) g.tick();
  return { g, a, b };
}

test('Leerverkauf: Short eröffnen, Erlös gebunden, mit Gewinn/Verlust schließen', () => {
  const { g, a } = setup();
  const o = g.placeOrder(a, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 1000 });
  assert.equal(o.status, 'filled');
  assert.equal(a.positions.RHBK.qty, -1000);
  const m = g.margin(a);
  assert.ok(m.short > 20_000);
  assert.ok(Math.abs(m.buyingPower - (a.cash - m.short)) < 1e-6);
  assert.ok(Math.abs(m.equity - 100_000) < 200, 'Eigenkapital ≈ Startkapital minus Spread/Gebühr');
  g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 1000 });
  assert.equal(a.positions.RHBK, undefined);
});

test('Initial Margin begrenzt Leerverkäufe', () => {
  const { g, a } = setup();
  assert.throws(() => g.placeOrder(a, { symbol: 'NVLT', side: 'sell', type: 'limit', qty: 5000, price: g.stocks.get('NVLT').last }), /Margin reicht nicht/);
});

test('Margin Call stellt Shorts zwangsweise glatt, bis die Margin wieder erfüllt ist', () => {
  const { g, a } = setup();
  g.placeOrder(a, { symbol: 'GRNH', side: 'sell', type: 'market', qty: 15000 }); // ~150k short bei 100k EK
  const q0 = -a.positions.GRNH.qty;
  assert.ok(q0 > 1000, 'Short eröffnet (Teilausführung je nach Markttiefe)');
  const s = g.stocks.get('GRNH');
  const p1 = a.cash / (1.2 * q0);        // Kurs, bei dem das Eigenkapital nur noch 20 % des Short-Volumens beträgt
  s.fair = p1; s.last = p1;
  assert.ok(g.margin(a).usage >= 1, 'Margin unterschritten');
  s.haltedUntil = 0; g.marketHaltUntil = 0;
  for (let i = 0; i < 30 && a.positions.GRNH; i++) { s.haltedUntil = 0; g.marketHaltUntil = 0; g.tick(); }
  assert.ok(-(a.positions.GRNH?.qty ?? 0) < q0, 'Short wurde eingedeckt');
  assert.ok(g.margin(a).usage < 1, 'Margin wieder erfüllt');
  assert.ok(a.achievements.includes('margin_call'));
});

test('Stop-Loss und Take-Profit lösen aus', () => {
  const { g, a } = setup();
  g.placeOrder(a, { symbol: 'MEDX', side: 'buy', type: 'market', qty: 100 });
  const s = g.stocks.get('MEDX');
  const c = g.placeOrder(a, { symbol: 'MEDX', side: 'sell', type: 'stop', qty: 100, trigger: s.last * 0.97 });
  assert.equal(c.status, 'conditional');
  assert.throws(() => g.placeOrder(a, { symbol: 'MEDX', side: 'sell', type: 'takeprofit', qty: 10, trigger: s.last * 0.9 }), /über dem aktuellen Kurs/);
  s.fair *= 0.9; s.last *= 0.95; // Kurs fällt unter den Stop
  g.tick();
  assert.equal(g.condOrders.length, 0);
  assert.ok((a.positions.MEDX?.qty ?? 0) === 0, 'Position verkauft');
});

test('Trailing-Stop zieht nach', () => {
  const { g, a } = setup();
  g.placeOrder(a, { symbol: 'KRMA', side: 'buy', type: 'market', qty: 100 });
  const s = g.stocks.get('KRMA');
  g.placeOrder(a, { symbol: 'KRMA', side: 'sell', type: 'trailing', qty: 100, trailPct: 5 });
  const start = g.condOrders[0].ref;
  s.last = start * 1.04; s.fair = s.last; s.haltedUntil = 0; g.marketHaltUntil = 0;
  g.tick();
  assert.ok(g.condOrders[0].ref >= start * 1.03);
});

test('Quartalszahlen und Dividende', () => {
  const { g, a } = setup();
  g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 500 });
  const s = g.stocks.get('HLIO');
  const n = s.fund.quarters.length;
  g.adminAction('earnings', { value: 'HLIO' });
  assert.equal(s.fund.quarters.length, n + 1);
  assert.ok(s.fund.pendingDividend > 0);
  assert.ok(g.news.some((x) => x.symbol === 'HLIO'));
  const cash = a.cash;
  s.fund.exDivDay = g.day; g.adminAction('earnings', { value: 'HLIO' }); // löst auch ex-Div aus
  assert.ok(a.cash > cash, 'Dividende gutgeschrieben');
});

test('Battle-Arena mit eigenem Depot und Modus „Nur Long“', () => {
  const { g, a, b } = setup();
  const inv = g.challenge(a, 'Bob', 5, 'longonly');
  const bt = g.respondInvite(b, inv.id, true);
  assert.equal(bt.mode, 'longonly');
  const acc = g.resolveAccount(a, 'battle');
  assert.equal(acc.cash, CONFIG.battleCash);
  g.placeOrder(a, { symbol: 'VOLT', side: 'buy', type: 'market', qty: 50, account: 'battle' });
  assert.equal(acc.positions.VOLT.qty, 50);
  assert.equal(a.positions.VOLT, undefined, 'Hauptdepot unberührt');
  assert.throws(() => g.placeOrder(a, { symbol: 'VOLT', side: 'sell', type: 'market', qty: 100, account: 'battle' }), /Leerverkäufe/);
  bt.endsAt = Date.now() - 1; g.tick();
  assert.equal(bt.status, 'done');
  assert.equal(g.battleAccounts.size, 0);
});

test('Aufsicht: Handel zwischen Battle-Gegnern annulliert das Battle', () => {
  const { g, a, b } = setup();
  const inv = g.challenge(a, 'Bob', 15, 'classic');
  const bt = g.respondInvite(b, inv.id, true);
  g.placeOrder(a, { symbol: 'STHL', side: 'buy', type: 'market', qty: 200 });
  const s = g.stocks.get('STHL');
  s.book.cancelAllOf('bot:mm:STHL');
  const px = Math.round(s.last * 100) / 100;
  g.placeOrder(a, { symbol: 'STHL', side: 'sell', type: 'limit', qty: 100, price: px });
  g.placeOrder(b, { symbol: 'STHL', side: 'buy', type: 'limit', qty: 100, price: px });
  assert.equal(bt.status, 'annulled');
  assert.ok(g.cases.some((c) => c.kind === 'battle'));
});

test('Volatilitätsunterbrechung bei starkem Kurssprung', () => {
  const { g, a } = setup({ breaker: true });
  const s = g.stocks.get('QBIT');
  s.fair *= 1.15; // Fairer Wert springt → MM quotiert höher → Kurssprung
  for (let i = 0; i < 3; i++) g.tick();
  assert.ok(g.isHalted(s), 'Handel unterbrochen');
  const q = g.placeOrder(a, { symbol: 'QBIT', side: 'buy', type: 'limit', qty: 10, price: s.last });
  assert.equal(q.status, 'queued');
  assert.throws(() => g.placeOrder(a, { symbol: 'QBIT', side: 'buy', type: 'market', qty: 10 }), /unterbrochen/);
});
