// Team Daten: Nutzungsstatistik – Tageszähler ohne Personenbezug, Bündelung/Säuberung der Client-Meldungen,
// Sitzungsklassen, Trichter je Kohorte, Tageswechsel und Aufbewahrung, Abschalten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { UsageStats, sessionClass, F_REG, F_ORDER, F_D2, F_OLD } from './usage.js';

const DAY = 86_400_000;
function mk(cfg = {}) {
  const clock = { t: Date.UTC(2026, 2, 10, 10, 0) };
  const db = new DatabaseSync(':memory:');
  const c = { timezone: 'Europe/Berlin', datStats: true, datStatsKeepDays: 180, ...cfg };
  const dirty = [];
  const u = new UsageStats({ db, cfg: () => c, now: () => clock.t, markDirty: (p) => dirty.push(p.id) });
  return { u, db, clock, c, dirty };
}
const P = (id, name, extra = {}) => ({ id, name, joined: Date.UTC(2026, 0, 1), trades: 0, ...extra });
const allRows = (db) => db.prepare('SELECT day, key, n FROM usage_daily ORDER BY day, key').all();

test('Aggregation ohne Personenbezug: nur Tag, Schlüssel und Zahl – keine IDs oder Namen in der Datenbank', () => {
  const { u, db } = mk();
  const a = P('p:aaaa1111', 'Annegret'), b = P('p:bbbb2222', 'Bertram');
  for (let i = 0; i < 3; i++) u.action(a, 'order', { orderType: 'limit', symbol: 'X' }, null);
  u.action(b, 'paper', {});
  u.action(b, 'coachAsk', {});
  u.report(a, { views: { depot: 2, markt: 1 }, tabs: { 'markt.company': 1 }, dev: 'm' });
  u.report(b, { views: { depot: 1 }, dev: 'd' });
  u.flush();
  const rows = allRows(db);
  const dump = JSON.stringify(rows);
  for (const s of ['aaaa1111', 'bbbb2222', 'Annegret', 'Bertram', 'p:']) assert.ok(!dump.includes(s), `enthält ${s}`);
  for (const r of rows) assert.match(r.key, /^(act|[a-z]{1,2}:[a-z0-9_.-]+)$/i, r.key);
  const n = (k) => rows.filter((r) => r.key === k).reduce((x, r) => x + r.n, 0);
  assert.equal(n('act'), 2, 'aktive Spieler eindeutig');
  assert.equal(n('f:order'), 3);
  assert.equal(n('o:limit'), 3);
  assert.equal(n('f:paper'), 1);
  assert.equal(n('v:depot'), 3);
  assert.equal(n('t:markt.company'), 1);
  assert.equal(n('d:m'), 1);
  assert.equal(n('d:d'), 1);
  // die Tabelle hat keine Spalte für Spieler
  assert.deepEqual(db.prepare('PRAGMA table_info(usage_daily)').all().map((c) => c.name), ['day', 'key', 'n']);
});

test('Client-Meldung: unbekannte Ansichten, Müll-Schlüssel und Riesenzahlen werden verworfen, gedrosselt', () => {
  const { u, clock } = mk();
  const a = P('p:a', 'A');
  assert.deepEqual(u.report(a, { views: { depot: 1e9, '<script>': 4, ['x'.repeat(80)]: 1, gibtsnicht: 3 }, tabs: { 'a.b.c.d': 1, 'markt.news': -5 }, dev: 'tablet' }), { ok: true });
  assert.equal(u.report(a, { views: { depot: 1 } }).later, true, 'zweite Meldung innerhalb 20 s');
  clock.t += 30_000;
  assert.equal(u.report(a, { views: { depot: 1 } }).ok, true);
  const d = u.rows(1)[u.dayKey()];
  assert.equal(d['v:depot'], 31, 'Deckel 30 je Meldung');
  assert.equal(Object.keys(d).filter((k) => k.startsWith('t:')).length, 0);
  assert.equal(Object.keys(d).filter((k) => k.startsWith('d:')).length, 0);
  assert.equal(d['v:gibtsnicht'], undefined);
});

test('Sitzungsdauer in Klassen aus den offenen Verbindungen; kurze Unterbrechung zählt nicht als neue Sitzung', () => {
  const { u, clock } = mk();
  assert.deepEqual([30_000, 3 * 60_000, 10 * 60_000, 30 * 60_000, 2 * 3_600_000].map(sessionClass), ['lt1', '1-5', '5-15', '15-60', 'gt60']);
  u.sweep(['p:a', 'p:b']);
  for (let i = 0; i < 12; i++) { clock.t += 60_000; u.sweep(['p:a', 'p:b']); }     // 12 Minuten online
  clock.t += 60_000; u.sweep(['p:a']);                                                 // b weg
  clock.t += 2 * 60_000; u.sweep(['p:a', 'p:b']);                                      // b nach 3 Min. zurück: gleiche Sitzung
  for (let i = 0; i < 10; i++) { clock.t += 60_000; u.sweep(['p:a']); }                // b endgültig weg
  const d = u.rows(1)[u.dayKey()];
  assert.equal(d['s:15-60'], 1, 'b: eine Sitzung (über 15 Min.)');
  assert.equal(Object.keys(d).filter((k) => k.startsWith('s:')).reduce((x, k) => x + d[k], 0), 1, 'a ist noch online');
  assert.equal(u.sess.size, 1);
});

test('Trichter: Schritte je Spieler einmal, gebucht auf den Registrierungstag; Bestandskonten bleiben draußen', () => {
  const { u, clock, dirty } = mk();
  const t0 = clock.t;
  const n = P('p:neu', 'Neu', { joined: t0 - 60_000 });
  const alt = P('p:alt', 'Alt', { joined: t0 - 40 * DAY, trades: 50 });
  u.seen(n); u.seen(alt);
  assert.equal(n.datF, F_REG);
  assert.equal(alt.datF, F_OLD);
  u.action(n, 'order', { orderType: 'market' }); u.action(n, 'order', { orderType: 'market' });
  assert.equal(n.datF & F_ORDER, F_ORDER);
  clock.t = t0 + 30 * 3_600_000; u.seen(n); u.seen(n);       // Tag 2
  assert.equal(n.datF & F_D2, F_D2);
  clock.t = t0 + 8 * DAY; n.onb = { doneAt: clock.t }; u.seen(n);   // Woche 1 + Einstieg
  u.flush();
  const v = u.view();
  const f = Object.fromEntries(v.funnel.map((x) => [x.key, x.n]));
  assert.deepEqual(f, { reg: 1, order: 1, d2: 1, w1: 1, onb: 1 });
  assert.equal(v.cohorts.length, 1);
  assert.equal(v.cohorts[0].day, u.dayKey(t0), 'Kohorte = Registrierungstag');
  assert.ok(dirty.includes('p:neu'), 'Merkfeld wird gespeichert');
});

test('Tageswechsel schreibt die Zähler, Aufbewahrung löscht alte Tage, Abschalten zählt nichts', () => {
  const { u, db, clock, c } = mk({ datStatsKeepDays: 10 });
  const a = P('p:a', 'A');
  u.action(a, 'paper', {});
  assert.equal(allRows(db).length, 0, 'erst beim Schreiben in der Datenbank');
  clock.t += DAY; u.action(a, 'paper', {});
  assert.ok(allRows(db).length >= 2, 'Tageswechsel schreibt den Vortag');
  assert.equal(u.active.size, 1, 'Aktiv-Menge neu für den neuen Tag');
  clock.t += 20 * DAY; u.flush();
  assert.ok(allRows(db).every((r) => r.day >= u.dayKey(clock.t - 10 * DAY)), 'alte Tage gelöscht');
  c.datStats = false;
  const before = JSON.stringify(allRows(db));
  u.action(a, 'order', {}); assert.equal(u.report(a, { views: { depot: 1 } }).off, true); u.sweep(['p:a']); u.flush();
  assert.equal(JSON.stringify(allRows(db)), before);
});

test('Auswertung: Gruppen, wenig genutzt (inklusive nie genutzter Funktionen und Ansichten), Sicht ohne Datenbank', () => {
  const { u } = mk();
  const a = P('p:a', 'A');
  for (let i = 0; i < 5; i++) u.action(a, 'order', { orderType: 'limit' });
  u.action(a, 'vote', {});
  const v = u.view({ actions: ['order', 'vote', 'lobby', 'clanCreate'] });
  assert.equal(v.groups[0].group, 'Handel');
  assert.ok(v.low.some((l) => l.name === 'lobby' && l.d30 === 0));
  assert.ok(v.low.some((l) => l.kind === 'Ansicht' && l.d30 === 0));
  assert.equal(v.active.length, 30);
  const nodb = new UsageStats({ db: null, cfg: () => ({ timezone: 'Europe/Berlin' }) });
  nodb.action(a, 'order', {});
  assert.equal(nodb.flush(), 0);
  assert.equal(nodb.view().features.find((f) => f.name === 'order').d30, 1);
});

test('Statistik 0.224: jede Aktion hat einen Bereich oder wird übersprungen, Reiter in Klartext', async () => {
  const { groupOf, isSkipped, tabLabel, FEATURE_GROUPS } = await import('./usage.js');
  const { createActions } = await import('./server/actions.js');
  const stub = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : stub), apply: () => stub, construct: () => stub });
  const { ACTIONS } = createActions({ game: stub, guard: stub });
  const left = Object.keys(ACTIONS).filter((n) => !isSkipped(n) && groupOf(n) === 'Sonstiges');
  assert.deepEqual(left, [], `ohne Bereich: ${left.join(', ')}`);
  assert.ok(FEATURE_GROUPS.some(([g, l]) => g === 'Meine Firma' && l.includes('firmFound')));
  for (const a of ['candles', 'sparks', 'todayWidget']) assert.ok(isSkipped(a), `${a} lädt die App von selbst`);
  assert.equal(tabLabel('gruender.uebersicht'), 'Meine Firma › Übersicht');
  assert.equal(tabLabel('news.nt-firmen'), 'Nachrichten › Firmen');
  assert.equal(tabLabel('gruender.finanzen-bilanz'), 'Meine Firma › Finanzen › Bilanz');
  assert.match(tabLabel('gruender.firmtab'), /alle Reiter .*bis 0\.223/);
});
