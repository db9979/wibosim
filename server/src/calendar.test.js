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

test('Turbo-Kalender: Neustart übernimmt Anker; Tageslänge ändern und Moduswechsel ohne Sprung', () => {
  let t = 5_000_000;
  const conf = { ...cfg, timeMode: 'turbo', dayMs: 15 * 60_000 };
  const c = new Clock(() => conf, () => t);
  t += 4.5 * conf.dayMs;                                   // Tag 4, Mitte
  assert.equal(c.localDay().day, 'T4');
  const saved = JSON.parse(JSON.stringify(c.snapshot()));
  // Neustart 2 s später: Server-Startzeit ist nicht mehr der Anker
  t += 2000;
  const c2 = new Clock(() => conf, () => t);
  assert.equal(c2.localDay().day, 'T0', 'ohne gespeicherten Stand begänne der Kalender neu');
  c2.restore(saved);
  assert.equal(c2.localDay().day, 'T4', 'gespeicherter Anker gilt');
  // ältere Spielstände: nur turboEpoch
  const c3 = new Clock(() => conf, () => t);
  c3.restore({ turboEpoch: saved.turboEpoch });
  assert.equal(c3.localDay().day, 'T4');
  // Tageslänge zur Laufzeit von 15 auf 1 Minute: bleibt Tag 4 (vorher sprang der Kalender auf Tag 67)
  conf.dayMs = 60_000;
  assert.equal(c2.localDay().day, 'T4');
  t += 60_000;
  assert.equal(c2.localDay().day, 'T5', 'danach im neuen Takt weiter');
  // Echtzeit und zurück auf Turbo: Zählung geht nach dem letzten Turbo-Tag weiter
  conf.timeMode = 'hybrid';
  c2.state();
  t += 3 * 86_400_000;
  conf.timeMode = 'turbo';
  assert.equal(c2.localDay().day, 'T6');
  assert.equal(c2.state().phase, 'preopen', 'neuer Tag beginnt');
  // im Echtzeitmodus gespeichert, im Turbo geladen: ebenfalls nach dem letzten Turbo-Tag
  const c4 = new Clock(() => conf, () => t);
  c4.restore({ ...c2.snapshot(), turbo: false });
  assert.equal(c4.localDay().day, 'T7');
});

test('Turbo: Takt bei geschlossener Börse höchstens ein Fünftel des Abendfensters (Abendhandel erreichbar)', () => {
  const conf = { ...cfg, timeMode: 'turbo', dayMs: 60_000, tickMs: 1000, tickClosedMs: 10_000, eveningTrading: true, turboEvening: 0.15 };
  const c = new Clock(() => conf, () => 0);
  assert.equal(c.closedTickMs(), 1800, '1-Minuten-Tag: Abend 9 s → Takt 1,8 s (vorher 10 s, Abend verpasst)');
  conf.dayMs = 15 * 60_000;
  assert.equal(c.closedTickMs(), 10_000, '15-Minuten-Tag: Abend 135 s → eingestellte 10 s reichen');
  conf.dayMs = 60_000; conf.eveningTrading = false;
  assert.equal(c.closedTickMs(), 1000, 'ohne Abendhandel: Vorbörse (3 s) → mindestens der normale Takt');
  conf.timeMode = 'hybrid';
  assert.equal(c.closedTickMs(), 10_000, 'Echtzeit unverändert');
});
