// Regression: Tageszusammenfassung nennt, welcher Punkt Aufmerksamkeit braucht und warum.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summaryTemplate } from './opsdesk.js';

const facts = (over = {}) => ({
  at: Date.now(), day: 5, season: 1, phase: 'continuous',
  players: { humans: 1, active24: 1, online: 1, new24: 0 },
  bots: { suspectCount: 0, suspects: [], notable: 0 }, bugs: { open: 0, new24: 0, kinds: [] }, cases: { day: 0 },
  market: { index: { value: 8086, change: -3.4 }, gainers: [{ name: 'Frachtwerk', change: 3.4 }], losers: [{ name: 'Sensorik', change: -12.3 }] },
  macro: { rate: 1.25, inflation: 1.9, gdp: -0.5, unemployment: 5.9 },
  tech: { tickMs: 16, memoryMb: 127, tickErrors: 0 },
  ...over,
});

test('Titel nennt die Bereiche mit Hinweis, Markt-Zeile nennt den Grund', () => {
  const s = summaryTemplate(facts());
  assert.equal(s.title, '1 Punkt braucht Aufmerksamkeit: Markt');
  assert.match(s.points.find((p) => p.area === 'Markt').text, /Grund für den Hinweis: Der Leitindex hat sich um 3 % oder mehr bewegt/);
});

test('Bereiche im Titel ohne Doppelung, ruhiger Tag ohne Hinweis', () => {
  const s = summaryTemplate(facts({ tech: { tickMs: 300, memoryMb: 500, tickErrors: 0 } }));
  assert.equal(s.title, '3 Punkte brauchen Aufmerksamkeit: Markt, Technik');
  const q = summaryTemplate(facts({ market: { index: { value: 8000, change: 0.4 }, gainers: [], losers: [] } }));
  assert.equal(q.title, 'Ruhiger Tag – nichts Auffälliges');
});
