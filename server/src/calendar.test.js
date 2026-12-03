import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holidays, isTradingDate, zonedTs, tzParts, Clock } from './calendar.js';

const TZ = 'Europe/Berlin';
const cfg = { timeMode: 'hybrid', timezone: TZ, preOpenTime: '08:00', openTime: '09:00', closeTime: '17:30', closeAuctionMin: 5, dayMs: 900_000 };

test('Börsenfeiertage (Xetra) und Wochenenden', () => {
  const h = holidays(2026);
  for (const d of ['2026-01-01', '2026-04-03', '2026-04-06', '2026-05-01', '2026-12-24', '2026-12-25', '2026-12-31']) assert.ok(h.has(d), d);
  assert.equal(isTradingDate(2026, 12, 5), false, 'Samstag');
  assert.equal(isTradingDate(2026, 12, 3), true, 'Donnerstag');
});

test('Zeitzonen inkl. Sommerzeit', () => {
  const winter = zonedTs(2026, 12, 3, 9, 0, TZ);
  assert.equal(new Date(winter).toISOString(), '2026-12-03T08:00:00.000Z');
  const summer = zonedTs(2026, 7, 1, 9, 0, TZ);
  assert.equal(new Date(summer).toISOString(), '2026-07-01T07:00:00.000Z');
  assert.equal(tzParts(summer, TZ).hh, 9);
});

test('Handelsphasen über den Tag', () => {
  const at = (h, m) => zonedTs(2026, 12, 3, h, m, TZ);
  const c = new Clock(() => cfg);
  assert.equal(c.state(at(7, 0)).phase, 'closed');
  assert.equal(c.state(at(8, 30)).phase, 'preopen');
  assert.equal(c.state(at(10, 0)).phase, 'continuous');
  assert.equal(c.state(at(17, 32)).phase, 'closing');
  const night = c.state(at(18, 0));
  assert.equal(night.phase, 'closed');
  assert.equal(night.date, '2026-12-04', 'nächster Handelstag');
  // Freitagabend → Montag
  const fri = c.state(zonedTs(2026, 12, 4, 20, 0, TZ));
  assert.equal(fri.date, '2026-12-07');
  // Heiligabend geschlossen
  assert.equal(c.state(zonedTs(2026, 12, 24, 10, 0, TZ)).phase, 'closed');
});

test('Turbo: kurze Handelstage ohne Nachtpause', () => {
  let t = 1_000_000;
  const c = new Clock(() => ({ ...cfg, timeMode: 'turbo', dayMs: 60_000 }), () => t);
  assert.equal(c.state().phase, 'preopen');
  t += 10_000;
  assert.equal(c.state().phase, 'continuous');
  t += 49_000;
  assert.equal(c.state().phase, 'closing');
  t += 2_000;
  assert.equal(c.state().date, 'T1');
});
