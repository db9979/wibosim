// Datenpflege (upkeep.js): löscht nur Altes, Charts und Endpunkte funktionieren danach, Einstellungen greifen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-upkeep-'));
const { settings, updateSettings, publicSettings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Upkeep, MIN_BARS_DAYS } = await import('./upkeep.js');
const { aggregate } = await import('./chartrange.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;
const DEFAULTS = { ...settings.upkeep };
const DAY = 86_400_000;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-uk-'));
  const store = new Store(dir);
  const g = new Game({ store, now: () => Date.now() });
  Object.assign(settings.upkeep, DEFAULTS);
  return { g, store, dir, up: new Upkeep(g) };
}
/** Tagesbalken für Tage 1..n schreiben (deterministisch) */
function seedBars(store, symbol, n, t0 = Date.now() - n * DAY) {
  for (let d = 1; d <= n; d++) {
    const c = 100 + Math.sin(d / 7) * 10 + d * 0.01;
    store.recordBar({ symbol, day: d, ts: t0 + d * DAY, o: c - 0.5, h: c + 2 + (d % 3), l: c - 2 - (d % 4), c, v: 1000 + d });
  }
}
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('Tagesbalken: Altes wird zu Wochenbalken, Junges bleibt; Wochenansicht unverändert; idempotent', () => {
  const { g, store, up } = setup();
  const sym = 'KRMA';
  seedBars(store, sym, 1200);
  g.day = 1200;
  const before = store.dailyBarsFrom(sym, 0);
  settings.upkeep.barsWeeklyDays = 500;
  const r = up.run({ by: 'Test' });
  const after = store.dailyBarsFrom(sym, 0);
  assert.ok(r.removed.Tagesbalken > 0);
  // jüngste 500 Handelstage unverändert als Tagesbalken
  const recentBefore = before.filter((b) => b.day > 700), recentAfter = after.filter((b) => b.day > 700);
  assert.deepEqual(recentAfter, recentBefore);
  // alte Tage: genau ein Balken je Block von 5 Handelstagen, identisch zur Wochen-Aggregation der Charts
  const cutoff = Math.floor((1200 - 500 - 1) / 5) * 5 + 1;
  const old = after.filter((b) => b.day < cutoff);
  const want = aggregate(before.filter((b) => b.day < cutoff), 5).map(({ day, ts, o, h, l, c, v }) => ({ day, ts, o, h, l, c, v }));
  assert.equal(old.length, want.length);
  for (let i = 0; i < old.length; i++) for (const k of ['day', 'ts', 'o', 'h', 'l', 'c', 'v']) assert.ok(Math.abs(old[i][k] - want[i][k]) < 1e-9, `${k} @${old[i].day}`);
  assert.deepEqual(aggregate(after.filter((b) => b.day < cutoff), 5).map((b) => b.c), want.map((b) => b.c));
  // Charts funktionieren danach (alle Zeiträume)
  assert.ok(g.chartRange(sym, '1T'), '1T (Minutenkerzen) wirft nicht');
  for (const range of ['1W', '1M', '1Q', '1J', 'Max']) assert.ok(g.chartRange(sym, range).bars.length > 0, range);
  assert.equal(g.company(sym).dailyBars.length, 120);
  // zweiter Lauf: nichts mehr zu tun
  assert.equal(up.run({ by: 'Test' }).removed.Tagesbalken, undefined);
});

test('Untergrenze 420 Handelstage und „0 = aus“', () => {
  const { g, store, up } = setup();
  seedBars(store, 'NVLT', 600);
  g.day = 600;
  settings.upkeep.barsWeeklyDays = 10;     // zu klein → es gilt die Untergrenze
  up.run({ by: 'Test' });
  const rows = store.dailyBarsFrom('NVLT', 0);
  assert.ok(rows.filter((b) => b.day > 600 - MIN_BARS_DAYS).length >= MIN_BARS_DAYS - 1, 'die letzten 420 Tage bleiben Tagesbalken');
  assert.ok(rows.length < 600);
  const { g: g2, store: s2, up: up2 } = setup();
  seedBars(s2, 'NVLT', 900);
  g2.day = 900;
  settings.upkeep.barsWeeklyDays = 0;
  up2.run({ by: 'Test' });
  assert.equal(s2.dailyBarsFrom('NVLT', 0).length, 900, 'abgeschaltet: nichts verdichtet');
});

test('Eingestellte Aktie: Kursverlauf nach der Frist auf Wochenwerte, Minutenkerzen weg; Ansichten funktionieren', () => {
  const { g, store, up } = setup();
  const sym = 'GRNH';
  seedBars(store, sym, 80);
  seedBars(store, 'KRMA', 80);
  g.day = 80;
  g.delist.delist(g.stocks.get(sym), { reason: 'admin', price: 50, why: 'Test' });
  const s = g.stocks.get(sym);
  s.candles = [{ t: 1, o: 1, h: 1, l: 1, c: 1, v: 1 }];
  settings.upkeep.barsWeeklyDays = 0;
  settings.upkeep.delistedWeeklyDays = 30;
  up.run({ by: 'Test' });
  assert.equal(store.dailyBarsFrom(sym, 0).length, 80, 'Frist noch nicht um');
  g.day = 80 + 30;
  const r = up.run({ by: 'Test' });
  assert.equal(store.dailyBarsFrom(sym, 0).length, 16);
  assert.equal(store.dailyBarsFrom('KRMA', 0).length, 80, 'andere Aktien unberührt');
  assert.deepEqual(s.candles, []);
  assert.ok(r.removed['Tagesbalken eingestellter Aktien'] > 0);
  assert.ok(g.company(sym));
  assert.ok(g.chartRange(sym, 'Max').bars.length > 0);
  assert.equal(up.run({ by: 'Test' }).removed['Tagesbalken eingestellter Aktien'], undefined, 'nur einmal');
});

test('Protokolle, gelöschte Inhalte, Journal: nur Altes und nur Erlaubtes wird gelöscht', async () => {
  const { g, store, up } = setup();
  const db = store.db;
  const now = Date.now(), old = now - 400 * DAY, mid = now - 60 * DAY;
  const human = await player(g, 'Mensch'), rival = await player(g, 'Rivalin');
  rival.rival = { mem: {} };
  g.season.n = 5;
  // Audit
  db.prepare('INSERT INTO audit (ts, actor, action, detail) VALUES (?,?,?,?)').run(old, 'Anna', 'alt', '{}');
  db.prepare('INSERT INTO audit (ts, actor, action, detail) VALUES (?,?,?,?)').run(mid, 'Anna', 'jung', '{}');
  // Kommentare: gelöscht+alt weg, sichtbar+alt bleibt
  const c1 = store.addComment({ target: 'KRMA', ts: mid, player: human.id, name: 'Mensch', text: 'weg' });
  store.addComment({ target: 'KRMA', ts: old, player: human.id, name: 'Mensch', text: 'bleibt' });
  store.deleteComment(c1);
  // Nachrichten: gelöscht+alt weg, gelöscht+offen gemeldet bleibt, normal bleibt
  const m1 = store.addDm({ conv: 'a|b', ts: mid, sender: 'a', recipient: 'b', text: 'weg' });
  const m2 = store.addDm({ conv: 'a|b', ts: mid, sender: 'a', recipient: 'b', text: 'gemeldet' });
  const m3 = store.addDm({ conv: 'a|b', ts: old, sender: 'a', recipient: 'b', text: 'bleibt' });
  store.deleteDm(m1); store.deleteDm(m2);
  store.addDmReport({ ts: mid, msg: m2, reporter: 'b', reason: 'x' });
  const rDone = store.addDmReport({ ts: old, msg: m3, reporter: 'b', reason: 'y' });
  store.closeDmReport(rDone, 'dismiss');
  // Journal: Spieler aller Saisons bleibt, Rivale nur die letzten 2 Saisons, gelöschtes Konto weg
  const fill = (owner, season) => db.prepare("INSERT INTO fills (ts, owner, account, season, symbol, side, qty, price, fee, realized, kind) VALUES (?,?,?,?,'KRMA','buy',1,10,0,0,'trade')").run(old, owner, owner, season);
  for (const s of [1, 2, 3, 4, 5]) { fill(human.id, s); fill(rival.id, s); fill('p:weg', s); }

  const r = up.run({ by: 'Test' });
  const n = (sql, ...a) => db.prepare(sql).get(...a).n;
  assert.equal(n('SELECT COUNT(*) AS n FROM audit WHERE action = ?', 'alt'), 0);
  assert.equal(n('SELECT COUNT(*) AS n FROM audit WHERE action = ?', 'jung'), 1);
  assert.equal(n('SELECT COUNT(*) AS n FROM comments'), 1);
  assert.deepEqual(db.prepare('SELECT id FROM dms ORDER BY id').all().map((x) => x.id), [m2, m3]);
  assert.equal(n('SELECT COUNT(*) AS n FROM dm_reports'), 1, 'erledigte alte Meldung entfernt, offene bleibt');
  assert.equal(n('SELECT COUNT(*) AS n FROM fills WHERE owner = ?', human.id), 5, 'Spieler-Journal nie gelöscht');
  assert.deepEqual(db.prepare('SELECT season FROM fills WHERE owner = ? ORDER BY season').all(rival.id).map((x) => x.season), [4, 5]);
  assert.equal(n('SELECT COUNT(*) AS n FROM fills WHERE owner = ?', 'p:weg'), 0);
  assert.ok(r.removed['Journal der Rivalen'] === 3 && r.removed['Journal gelöschter Konten'] === 5);
  assert.equal(store.journal(human.id, 1).length, 1);
  // Erfolge und Depot unberührt
  assert.ok(Array.isArray(g.players.get(human.id).achievements));
  // Audit-Eintrag des Laufs
  assert.ok(store.auditLog(5).some((a) => a.action === 'upkeep' && a.actor === 'Test'));
});

test('Einstellungen greifen: alles auf 0/aus → nichts gelöscht; abgeschaltet → nie fällig', async () => {
  const { g, store, up } = setup();
  const db = store.db;
  db.prepare('INSERT INTO audit (ts, actor, action, detail) VALUES (?,?,?,?)').run(Date.now() - 4000 * DAY, 'Anna', 'uralt', '{}');
  db.prepare("INSERT INTO fills (ts, owner, account, season, symbol, side, qty, price, fee, realized, kind) VALUES (1,'p:weg','p:weg',1,'KRMA','buy',1,10,0,0,'trade')").run();
  updateSettings({ upkeep: { auditDays: 0, deletedDays: 0, reportsDays: 0, dmDays: 0, rivalFillSeasons: 0, orphanFills: false, barsWeeklyDays: 0, delistedWeeklyDays: 0, vacuumDays: 0 } });
  const r = up.run({ by: 'Test' });
  assert.deepEqual(r.removed, {});
  assert.equal(r.vacuum, null);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM fills').get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action = 'uralt'").get().n, 1);
  // Admin-Schema: eigene Gruppe mit deutschen Beschriftungen
  const pub = publicSettings();
  assert.equal(pub.schema.upkeep.enabled.group, 'Datenpflege');
  assert.equal(pub.values.upkeep.auditDays, 0);
  updateSettings({ upkeep: { enabled: false } });
  up.state.lastDay = null;
  assert.equal(up.due(), false);
  assert.equal(up.maybeRun(), null);
  updateSettings({ upkeep: { ...DEFAULTS } });
  assert.throws(() => updateSettings({ upkeep: { hour: 25 } }), /höchstens 23/);
  void g;
});

test('Zeitpunkt: nur bei geschlossener Börse, nicht während einer Sicherung; im Turbo einmal je Handelstag', () => {
  const { g, store, up } = setup();
  assert.equal(g.market.phase, 'closed');
  up.state.lastDay = null;
  assert.equal(up.due(), true);
  g.market.phase = 'continuous';
  assert.equal(up.maybeRun(), null);
  assert.throws(() => up.run(), /Börse ist geöffnet/);
  assert.ok(up.run({ by: 'Anna' }), 'von Hand auch bei offener Börse');
  g.market.phase = 'closed';
  store.busy = 'backup';
  assert.equal(up.maybeRun(), null);
  assert.throws(() => up.run({ by: 'Anna' }), /Sicherung/);
  store.busy = null;
  up.state.lastDay = null;
  const r = up.maybeRun();
  assert.ok(r, 'fällig und erlaubt');
  assert.equal(up.maybeRun(), null, 'am selben Handelstag nicht noch einmal');
  g.day += 1;
  assert.ok(up.maybeRun());
});

test('Verdichten der Datei: Umstellung auf schrittweises VACUUM, Datenbank intakt, Status übersteht Neustart; Admin-Ansicht', () => {
  const { g, store, dir, up } = setup();
  seedBars(store, 'KRMA', 300);
  g.day = 300;
  store.db.prepare("DELETE FROM daily_bars WHERE day < 200").run();
  const r = up.run({ by: 'Anna' });
  assert.equal(r.vacuum, 'vacuum');
  assert.equal(Object.values(store.db.prepare('PRAGMA auto_vacuum').get())[0], 2);
  assert.equal(Object.values(store.db.prepare('PRAGMA quick_check').get())[0], 'ok');
  store.db.prepare("DELETE FROM daily_bars WHERE day < 250").run();
  assert.equal(up.run({ by: 'Anna' }).vacuum, 'incremental');
  assert.equal(Object.values(store.db.prepare('PRAGMA freelist_count').get())[0], 0);
  const v = up.view();
  assert.ok(v.size.db > 0 && v.tables.length > 0 && v.tables.some((t) => t.name === 'daily_bars'));
  assert.ok(v.lastRun?.ts && v.autoVacuum === 'schrittweise');
  // Spielstand lädt danach normal; Zustand der Datenpflege bleibt erhalten
  g.flush(true);
  store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  const up2 = new Upkeep(g2);
  assert.equal(up2.state.lastRun.by, 'Anna');
  assert.ok(up2.state.lastVacuumAt > 0);
  assert.equal(g2.store.dailyBarsFrom('KRMA', 0).length, 51);
});

test('Meta: unveränderte Einträge werden nicht erneut geschrieben, Neuladen sieht den aktuellen Stand', () => {
  const { g, store, dir } = setup();
  g.flush(true);
  let writes = 0;
  const orig = store.q.metaSet;
  store.q.metaSet = { run: (...a) => { writes++; return orig.run(...a); } };
  g.flush(true);
  const all = Object.keys(g.metaSnapshot()).length;
  assert.ok(writes < all, `nur geänderte Schlüssel (${writes} von ${all})`);
  store.q.metaSet = orig;
  g.ipo.state.nextDay = 12345;
  g.flush(true);
  store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  assert.equal(g2.ipo.state.nextDay, 12345);
});
