// Einmalige Reparatur (game/persist.js): Kurse, die bis 0.90 im Abend-/Wochenendhandel ohne Abschluss mit der
// Market-Maker-Quote mitliefen, gehen bei geschlossener Börse auf den Schlusskurs zurück – echte Abendabschlüsse
// (s.ah) und Krypto bleiben, und das Ganze läuft nur einmal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repairOffHoursLast } from './game/persist.js';

const mk = (symbol, last, close, extra = {}) => ({ symbol, last, close, ah: null, allDay: false, delisted: null, ...extra });
const world = (phase, stocks) => ({ market: { phase }, repairs: {}, stocks: new Map(stocks.map((s) => [s.symbol, s])), log() {} });

test('Kurs ohne Abschluss: bei geschlossener Börse zurück auf den Schlusskurs, nur einmal', () => {
  const a = mk('AAA', 7.396, 8.49), b = mk('BBB', 12.23, 14.96, { ah: { venue: 'weekend', ts: 1 } });
  const c = mk('WIBC', 406, 593, { allDay: true }), d = mk('DDD', 20, 20);
  const g = world('closed', [a, b, c, d]);
  assert.equal(repairOffHoursLast(g), 1);
  assert.equal(a.last, 8.49);
  assert.equal(b.last, 12.23, 'echter Wochenendabschluss bleibt');
  assert.equal(c.last, 406, 'Krypto handelt rund um die Uhr');
  a.last = 7;   // spätere Änderung: die Reparatur läuft nicht noch einmal
  assert.equal(repairOffHoursLast(g), 0);
  assert.equal(a.last, 7);
});

test('Kurs ohne Abschluss: bei offener Börse nichts ändern, aber als erledigt merken', () => {
  const a = mk('AAA', 7.396, 8.49);
  const g = world('continuous', [a]);
  assert.equal(repairOffHoursLast(g), 0);
  assert.equal(a.last, 7.396);
  assert.ok(g.repairs.offHoursLast);
});
