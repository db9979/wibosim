// Saisonlänge im Zeitraffer: seasonDays zählte bisher immer Kalendertage. Bei 15-Minuten-Handelstagen ergaben die
// 14 Tage der Turbo-Voreinstellung rund 1.344 Handelstage (42 Spieljahre), Saisonwertung praktisch nie erreichbar.
// Jetzt zählt seasonDays im Turbo Handelstage; die Voreinstellung (20) entspricht wie im Hybrid vier Spielwochen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TIME_PRESETS } from './settings.js';
import { seasonMs, DAY } from './game/consts.js';

test('Saisonlänge: Turbo in Handelstagen, Echtzeit in Kalendertagen', () => {
  assert.equal(seasonMs({ timeMode: 'turbo', seasonDays: 20, dayMs: 15 * 60_000 }), 5 * 3_600_000, '20 Handelstage à 15 min = 5 h');
  assert.equal(seasonMs({ timeMode: 'turbo', seasonDays: 20, dayMs: 60_000 }), 20 * 60_000);
  assert.equal(seasonMs({ timeMode: 'hybrid', seasonDays: 28, dayMs: 15 * 60_000 }), 28 * DAY, 'dayMs gilt nur im Turbo');
  assert.equal(seasonMs({ timeMode: 'realtime', seasonDays: 91, dayMs: 60_000 }), 91 * DAY);
});

test('Voreinstellungen stimmig: Saison ≈ vier Spielwochen, Spieljahr und Quartal passen zueinander', () => {
  const trading = { hybrid: 28 * 5 / 7, realtime: 91 * 5 / 7, turbo: TIME_PRESETS.turbo.seasonDays };   // Handelstage je Saison
  for (const [mode, p] of Object.entries(TIME_PRESETS)) {
    assert.equal(p.daysPerYear % p.quarterDays, 0, `${mode}: ganze Quartale je Spieljahr`);
    assert.ok(trading[mode] >= 0.9 * p.quarterDays && trading[mode] <= p.daysPerYear, `${mode}: Saison etwa ein Quartal bis ein Spieljahr`);
  }
  assert.equal(trading.turbo, 20, 'Turbo: 4 Spielwochen à 5 Handelstage wie im Hybrid (28 Kalendertage = 20 Handelstage)');
  assert.ok(trading.turbo / TIME_PRESETS.turbo.daysPerYear < 1, 'Turbo: weniger als ein Spieljahr je Saison (vorher 42)');
});
