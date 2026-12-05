// Taby-Erinnerung bei Prozent-Kursalarmen (tabycore.js): Prozentmarke statt errechnetem Euro-Zielkurs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { alertReminder } from '../public/js/tabycore.js';

test('Alarm „seit Kauf“: ±8 % seit Kauf, Bewegung in Prozent, kein Euro-Ziel', () => {
  const r = alertReminder({ symbol: 'NVLT', price: 154.1, target: 153.9, dir: 'above', mode: 'cost', pct: 8, pdir: 'both', move: 8.14 });
  assert.match(r.text, /±8 % seit Kauf/);
  assert.match(r.title, /NVLT \+8,1 % seit Kauf – jetzt 154,10 €/);
  assert.doesNotMatch(r.title + r.text, /153,90/, 'kein rechnerischer Zielkurs');
  const down = alertReminder({ symbol: 'NVLT', price: 130, target: 131, dir: 'below', mode: 'cost', pct: 5, pdir: 'below', move: -5.3 });
  assert.match(down.text, /−5 % seit Kauf/);
  assert.match(down.title, /−5,3 % seit Kauf/);
});

test('Alarm Tagesbewegung: „Tagesbewegung über 5 %“', () => {
  const r = alertReminder({ symbol: 'AGX', price: 21, target: 20.9, dir: 'above', mode: 'day', pct: 5, move: 5.5 });
  assert.match(r.text, /Tagesbewegung über 5 %/);
  assert.match(r.title, /AGX \+5,5 % heute/);
  assert.notEqual(r.id, alertReminder({ symbol: 'AGX', price: 21, target: 20.9, dir: 'above', mode: 'day', pct: 3, move: 5.5 }).id, 'andere Marke, andere Erinnerung');
});

test('Euro-Alarm unverändert; ältere Server ohne pdir: ±', () => {
  const r = alertReminder({ symbol: 'NVLT', price: 143.2, target: 142.5, dir: 'above' });
  assert.match(r.title, /NVLT ≥ 142,50 €/);
  assert.match(alertReminder({ symbol: 'X', price: 1, dir: 'above', mode: 'cost', pct: 2.5, move: 2.6 }).text, /±2,5 % seit Kauf/);
});

test('Server meldet die Richtung der Marke mit (afterhours.js → pdir)', () => {
  const src = fs.readFileSync(new URL('./afterhours.js', import.meta.url), 'utf8');
  assert.match(src, /pdir: a\.dir/);
});
