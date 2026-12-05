// Regression: Stop-Loss/Take-Profit lassen sich im Orderticket in Prozent zum Kurs einstellen (Feld + Schnellwahl).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');

test('Orderticket: Prozentfeld und Schnellwahl für den Auslöser', () => {
  assert.match(src, /id="oTrigPct"/);
  assert.match(src, /\[2, 5, 10, 15, 20\]\.map\(\(n\) => `<button type="button" class="btn ghost small" data-trigpct=/);
  assert.match(src, /e\.target\.id === 'oTrigPct'\) \{ setTrigPct\(val\('oTrigPct'\)\)/);
  assert.match(src, /closest\('\[data-trigpct\]'\)/);
});

test('Orderticket: Richtung – Stop-Loss beim Verkauf unter, Take-Profit über dem Kurs', () => {
  assert.match(src, /function trigBelow\(type\) \{ return \(side === 'sell'\) === \(type !== 'takeprofit'\); \}/);
  assert.match(src, /te\.value = dec\(t\.last \* \(trigBelow\(v\('oType'\)\.value\) \? 1 - pc \/ 100 : 1 \+ pc \/ 100\)\)/);
});

test('Orderticket: per Prozent gesetzter Auslöser folgt dem Kurs, ein eingetippter Betrag nicht', () => {
  assert.match(src, /const pc = \(te\._pct \?\? 5\) \/ 100;/);
  assert.match(src, /e\.target\.id === 'oTrigger'\) \{ e\.target\._auto = false; e\.target\._pct = null; \}/);
});
