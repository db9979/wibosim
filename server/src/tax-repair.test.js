// Einmalige Reparatur der Steuertöpfe: Rundungsreste aus der Zeit, als die Töpfe je Buchung gerundet wurden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { potsFromFills, repairTaxPots } from './tax.js';

const FILLS = [
  { account: 'p1', symbol: 'WIBC', kind: 'trade', side: 'buy', fee: 9.876, realized: 0 },
  { account: 'p1', symbol: 'WIBC', kind: 'trade', side: 'sell', fee: 10.123, realized: -500.456 },
  { account: 'p1', symbol: 'ALFA', kind: 'trade', side: 'sell', fee: 2.5, realized: 100.333 },
  { account: 'p1', symbol: 'ALFA', kind: 'dividend', side: 'div', fee: 0, realized: 10 },
  { account: 'p1', symbol: '-', kind: 'tax', side: 'tax', fee: 0, realized: -5 },
  { account: 'battle1', symbol: 'WIBC', kind: 'trade', side: 'sell', fee: 1, realized: -50 },
];
const kindOf = (s) => (s === 'ALFA' ? 'stock' : 'crypto');

test('Töpfe aus den Buchungen: gleiche Regeln wie der Einbehalt (Kaufgebühr mindert, Dividende allgemein)', () => {
  const p = potsFromFills(FILLS, 'p1', kindOf);
  assert.ok(Math.abs(p.other - (-9.876 - 500.456 + 10)) < 1e-9);
  assert.ok(Math.abs(p.stock - 100.333) < 1e-9);
});

function world(tax) {
  const p = { id: 'p1', tax };
  return { repairs: {}, season: { n: 2, tax: true }, stocks: new Map([['ALFA', { kind: 'stock' }], ['WIBC', { kind: 'crypto' }]]), players: new Map([['p1', p]]), store: { seasonFills: () => FILLS }, markDirty() {}, p };
}

test('Reparatur: Rundungsrest wird bereinigt, einmalig; große Abweichungen bleiben stehen', () => {
  const g = world({ stock: 100.33, other: -500.35, paid: 0 });
  assert.equal(repairTaxPots(g), 1);
  assert.ok(Math.abs(g.p.tax.other - (-500.332)) < 1e-9);
  assert.ok(Math.abs(g.p.tax.stock - 100.333) < 1e-9);
  g.p.tax.other = -1;
  assert.equal(repairTaxPots(g), 0, 'nur einmal');
  const big = world({ stock: 100.333, other: -700, paid: 0 });
  assert.equal(repairTaxPots(big), 0);
  assert.equal(big.p.tax.other, -700);
});
