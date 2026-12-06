// Einmalige Reparatur des Wochenrückblicks der Startwoche (Neuaufsetzen mit Vorjahr): Index, Trades und Ergebnis ab
// Saisonstart, kein Rivalenvergleich mehr aus der alten Rechnung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repairWeekRecaps } from './afterhours.js';

const AT = Date.UTC(2026, 11, 4, 6);          // Saisonstart Freitag früh
const CLOSE = AT + 11 * 3600e3;               // Freitagsschluss

function world(recap) {
  const p = { id: 'p1', weekRecap: recap };
  const fills = [
    { ts: AT - 3600e3, account: 'p1', symbol: 'WIBC', side: 'sell', qty: 10, price: 500, fee: 1, realized: 5103.9, kind: 'trade' },   // Vorwelt
    { ts: AT + 3600e3, account: 'p1', symbol: 'WIBC', side: 'buy', qty: 59, price: 370, fee: 2, realized: 0, kind: 'trade' },
    { ts: AT + 2 * 3600e3, account: 'p1', symbol: 'WIBC', side: 'sell', qty: 30, price: 400, fee: 2, realized: 898, kind: 'trade' },
    { ts: AT + 2 * 3600e3 + 5000, account: 'p1', symbol: 'WIBC', side: 'sell', qty: 29, price: 400, fee: 2, realized: 868, kind: 'trade' },
  ];
  return {
    repairs: {}, p,
    season: { n: 2, startedAt: AT },
    clock: { localDay: (t) => ({ week: Math.floor((t - Date.UTC(2026, 10, 30)) / (7 * 864e5)) }) },   // Woche ab Montag 30.11.
    review: { state: { n: 2, i0: 10000 } },
    indices: { st: { hist: { WIBO10: [[250, 10000], [251, 9743]] } } },
    store: {
      dayTimes: () => [{ day: 250, ts: AT - 864e5 }, { day: 251, ts: AT + 3 * 3600e3 }],
      fillsSince: (id, ts) => fills.filter((f) => f.ts >= ts),
    },
    players: new Map([['p1', p]]),
    markDirty() {},
  };
}

test('Wochenrückblick der Startwoche: ab Saisonstart neu gerechnet, einmalig', () => {
  const g = world({ ts: CLOSE, pct: -0.46, index: -6.61, rank: 1, of: 1, best: { symbol: 'WIBC', realized: 5103.9 }, worst: null, rivals: 7, rivalsBeaten: 4, topRival: { name: 'Kurt Kontra', pct: 0.2 } });
  assert.equal(repairWeekRecaps(g), 1);
  const r = g.p.weekRecap;
  assert.ok(Math.abs(r.index - (-2.57)) < 0.01, `Index ${r.index}`);
  assert.equal(r.best.realized, 1766, 'Teilausführungen einer Order = ein Trade, ohne Vorwelt-Ausführung');
  assert.equal(r.trades, 1);
  assert.equal(r.sinceSeason, true);
  assert.equal(r.rivals, 0);
  assert.equal(r.topRival, null);
  assert.equal(r.pct, -0.46, 'Rendite zum Schluss bleibt');
  r.index = 99;
  assert.equal(repairWeekRecaps(g), 0);
  assert.equal(r.index, 99);
});

test('Rückblick einer anderen Woche oder schon ab Saisonstart bleibt', () => {
  const old = world({ ts: AT - 2 * 864e5, pct: 1, index: 2 });
  assert.equal(repairWeekRecaps(old), 0);
  assert.equal(old.p.weekRecap.index, 2);
  const ok = world({ ts: CLOSE, pct: 1, index: -2.57, sinceSeason: true });
  assert.equal(repairWeekRecaps(ok), 0);
});
