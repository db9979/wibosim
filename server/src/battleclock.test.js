// Battle-Uhr (battleclock.js) und Wochenend-Fenster (battleweekend.js) über dem echten Börsenkalender (Echtzeit).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Clock } from './calendar.js';
import { tradableAt, projectEnd, activeBetween, resumeAt } from './battleclock.js';
import { WeekendSlots } from './battleweekend.js';
import { Battles } from './battles.js';

const at = (iso) => new Date(iso).getTime();
const base = { timeMode: 'realtime', timezone: 'Europe/Berlin', preOpenTime: '08:00', openTime: '09:00', closeTime: '17:30', closeAuctionMin: 5, eveningEnd: '22:00', weekendStart: '10:00', weekendEnd: '18:00', dayMs: 900_000, battleWkLock: '20:00', battleWkPfEval: '12:00' };
const mk = (over = {}, t = 0) => { const cfg = { ...base, eveningTrading: false, weekendTrading: false, ...over }; const box = { t }; return { cfg, box, clock: new Clock(() => cfg, () => box.t) }; };
const H = 3_600_000, M = 60_000;

test('Battle-Uhr: handelbar nur in Auktionen, Handel sowie eingeschaltetem Abend-/Wochenendhandel', () => {
  const { clock, cfg } = mk();
  assert.equal(tradableAt(clock, at('2026-12-04T10:00:00+01:00')), true, 'Freitag Handel');
  assert.equal(tradableAt(clock, at('2026-12-04T17:32:00+01:00')), true, 'Schlussauktion');
  assert.equal(tradableAt(clock, at('2026-12-04T08:30:00+01:00')), false, 'Vorbörse vor der Aufrufphase');
  assert.equal(tradableAt(clock, at('2026-12-04T08:55:00+01:00')), true, 'Aufrufphase der Eröffnungsauktion');
  assert.equal(tradableAt(clock, at('2026-12-04T19:00:00+01:00')), false, 'abends ohne Abendhandel');
  assert.equal(tradableAt(clock, at('2026-12-05T12:00:00+01:00')), false, 'Samstag ohne Wochenendhandel');
  cfg.eveningTrading = true; cfg.weekendTrading = true;
  assert.equal(tradableAt(clock, at('2026-12-04T19:00:00+01:00')), true, 'Abendhandel');
  assert.equal(tradableAt(clock, at('2026-12-05T12:00:00+01:00')), true, 'Wochenendhandel');
  assert.equal(tradableAt(clock, at('2026-12-05T19:00:00+01:00')), false, 'Samstagabend');
});

test('Battle-Uhr: voraussichtliches Ende, gelaufene Zeit und Wiederanlauf über das Wochenende', () => {
  const { clock, cfg } = mk();
  const fr = at('2026-12-04T17:00:00+01:00');
  // 35 Minuten bis zum Ende der Schlussauktion, Rest ab Montag 08:50 (Aufrufphase)
  assert.equal(projectEnd(clock, fr, 4 * H), at('2026-12-07T12:15:00+01:00'));
  assert.equal(activeBetween(clock, fr, at('2026-12-07T09:00:00+01:00')), 45 * M);
  assert.equal(resumeAt(clock, at('2026-12-05T12:00:00+01:00')), at('2026-12-07T08:50:00+01:00'));
  assert.equal(resumeAt(clock, fr), fr, 'läuft schon');
  cfg.eveningTrading = true;
  assert.equal(projectEnd(clock, fr, 4 * H), at('2026-12-04T21:00:00+01:00'), 'mit Abendhandel noch am Freitag');
  cfg.eveningTrading = false; cfg.weekendTrading = true;
  assert.equal(projectEnd(clock, fr, 4 * H), at('2026-12-05T13:25:00+01:00'), 'mit Wochenendhandel am Samstag');
  // Feiertage: Heiligabend bis Stephanstag und Wochenende – weiter erst am 28.12.
  cfg.weekendTrading = false;
  assert.equal(resumeAt(clock, at('2026-12-23T20:00:00+01:00')), at('2026-12-28T08:50:00+01:00'));
});

test('Wochenend-Fenster: Freitag nach Schluss bis Sonntag 20 Uhr, auch vor Feiertagen; nicht unter der Woche', () => {
  const { clock, cfg, box } = mk();
  const wk = new WeekendSlots({ clock, cfg, stocks: new Map() });
  box.t = at('2026-12-02T18:00:00+01:00');
  assert.equal(wk.window(box.t), null, 'Mittwochabend');
  box.t = at('2026-12-04T15:00:00+01:00');
  assert.equal(wk.window(box.t), null, 'Freitag während des Handels');
  const fr = wk.window(at('2026-12-04T18:00:00+01:00'));
  assert.equal(fr.key, '2026-12-07');
  assert.equal(fr.lockAt, at('2026-12-06T20:00:00+01:00'));
  assert.equal(fr.tipAt, at('2026-12-07T09:00:00+01:00'));
  assert.equal(fr.pfEvalAt, at('2026-12-07T12:00:00+01:00'));
  assert.equal(wk.window(at('2026-12-06T19:59:00+01:00')).key, '2026-12-07', 'Sonntag kurz vor Schluss');
  assert.equal(wk.window(at('2026-12-06T20:00:00+01:00')), null, 'Abgabeschluss');
  assert.equal(wk.window(at('2026-12-07T07:00:00+01:00')), null, 'Montag früh');
  const xmas = wk.window(at('2026-12-23T18:00:00+01:00'));
  assert.equal(xmas.key, '2026-12-28');
  assert.equal(xmas.lockAt, at('2026-12-27T20:00:00+01:00'));
  cfg.battleWkLock = '18:30';
  assert.equal(wk.window(at('2026-12-04T18:00:00+01:00')).lockAt, at('2026-12-06T18:30:00+01:00'), 'Abgabeschluss einstellbar');
});

test('Saisonende: Ankündigung rechnet mit pausierter Uhr (voraussichtliches Ende statt Zähler)', () => {
  const { clock, cfg, box } = mk({}, at('2026-12-04T17:00:00+01:00'));
  const g = { clock, cfg: { ...cfg, battlePauseClosed: true }, battleAccounts: new Map(), deletedAccounts: new Set(), market: { phase: 'continuous' }, afterHours: () => null, season: { endsAt: 0 } };
  const bat = new Battles(g, { list: [{ id: 'x', a: 'p:a', b: 'p:b', mode: 'classic', status: 'running', startedAt: Date.now(), endsAt: Date.now() + 4 * H, durationMin: 240 }] });
  const bt = bat.list[0];
  assert.equal(bt.clock, 'market', 'laufendes Battle übernommen');
  assert.equal(bt.pausedMs, 0);
  const off = Date.now() - box.t;
  const end = bat.projEnd(bt);
  assert.ok(Math.abs(end - (at('2026-12-07T12:15:00+01:00') + off)) < 2000, 'Ende am Montag');
  g.season.endsAt = Date.now() + 5 * H;   // Zähler (4 h) liegt davor, das echte Ende danach
  assert.equal(bat.seasonCut(bt), true);
  g.cfg.battlePauseClosed = false;
  bt.proj = null;
  assert.equal(bat.seasonCut(bt), false, 'ohne Pause: Ende nach Wanduhr');
});
