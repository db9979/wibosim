import test from 'node:test';
import assert from 'node:assert/strict';
import { pctDe } from './util.js';

test('Ereignistexte: Prozent im deutschen Format mit echtem Minus, nie „−0,00“', () => {
  assert.equal(pctDe(-6.1712), '−6,17 %');
  assert.equal(pctDe(0), '0,00 %');
  assert.equal(pctDe(-0.001), '0,00 %');
  assert.equal(pctDe(-0.01), '−0,01 %');
  assert.equal(pctDe(1234.5), '+1.234,50 %');
});
