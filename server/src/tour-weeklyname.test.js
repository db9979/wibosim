import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weeklyName } from './tournaments.js';

test('Wochenturnier: Name mit Kalenderwoche und deutschem Datum statt ISO-Montag', () => {
  assert.equal(weeklyName('2026-11-30'), 'Wochenturnier KW 49 · 30.11.–6.12.2026');
  assert.equal(weeklyName('2027-01-04'), 'Wochenturnier KW 1 · 4.1.–10.1.2027');
  assert.equal(weeklyName('W0'), 'Wochenturnier Woche 1');
  assert.doesNotMatch(weeklyName('2026-11-30'), /\d{4}-\d{2}-\d{2}/);
});
