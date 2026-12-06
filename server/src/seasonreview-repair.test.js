import test from 'node:test';
import assert from 'node:assert/strict';
import { repairSeasonIndexStart, seasonStartIndex } from './seasonreview.js';

const T0 = Date.UTC(2026, 11, 4, 6);   // Saisonstart Freitag früh (Neuaufsetzen mit Vorjahr)

function world({ i0, d0, repairs = {} }) {
  return {
    repairs,
    season: { n: 2, startedAt: T0 },
    review: { state: { n: 2, d0, i0, pts: [{ d: 251, v: 9743 }] } },
    // Vorjahr bis Tag 250 (Donnerstag), Tag 251 = erster Saisontag (Freitag, −2,57 %)
    indices: { st: { hist: { WIBO10: [[249, 9950], [250, 10000], [251, 9743]] } } },
    store: { dayTimes: () => [{ day: 249, ts: T0 - 2 * 864e5 }, { day: 250, ts: T0 - 864e5 }, { day: 251, ts: T0 + 3 * 3600e3 }] },
  };
}

test('Saisonstart-Index aus der Historie: Schluss vor dem ersten Saisontag', () => {
  assert.equal(seasonStartIndex([[1, 10], [2, 11], [3, 12]], 3), 11);
  assert.equal(seasonStartIndex([[3, 12]], 3), null);
  assert.equal(seasonStartIndex([], NaN), null);
});

test('Reparatur: Startstand aus dem ersten Saisonschluss wird zum Vortagesschluss – einmalig', () => {
  const g = world({ i0: 9743, d0: 251 });
  assert.equal(repairSeasonIndexStart(g), true);
  assert.equal(g.review.state.i0, 10000);
  assert.equal(g.review.state.d0, 250);
  assert.ok(g.repairs.reviewIdxStart > 0);
  // zweiter Lauf: nichts mehr
  g.review.state.i0 = 1;
  assert.equal(repairSeasonIndexStart(g), false);
  assert.equal(g.review.state.i0, 1);
});

test('Reparatur: korrekter Startstand und Saison ohne Handelstag bleiben unverändert', () => {
  const ok = world({ i0: 10000, d0: 250 });
  assert.equal(repairSeasonIndexStart(ok), false);
  assert.equal(ok.review.state.i0, 10000);
  const fresh = world({ i0: 10000, d0: 250 });
  fresh.store.dayTimes = () => [{ day: 250, ts: T0 - 864e5 }];
  assert.equal(repairSeasonIndexStart(fresh), false);
  const other = world({ i0: 9743, d0: 251 });
  other.review.state.n = 1;
  assert.equal(repairSeasonIndexStart(other), false);
  assert.equal(other.review.state.i0, 9743);
});
