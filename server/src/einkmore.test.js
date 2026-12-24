// Infomonitor: Seiten Termine, Rangliste & Liga, Depot im Detail, Wochenrückblick (morepages.js), Nachtbild Tagesfazit,
// Urkunde bei Stufenaufstieg und Saisonende, Akku-Auswertung (akku.js: Verlauf mit Ladekennung, gemessener Verbrauch ohne
// Ladezeiten, Verbrauchsanteile je Seite und Takt). Seitenliste und Takt, Modelle mit leeren und vollen Daten, stabiler Hash,
// kein Inhalt über der Fußzeile (auch mit Meldungsband und QR-Code).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Devices, DEFAULT_PAGES, PAGE_PACE, BATT_DAYS } = await import('./eink/devices.js');
const { buildModel, withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES, NIGHT_PAGE } = await import('./eink/pages.js');
const { pageVisible, visiblePages, rememberBase, QR_HASH, CONDITIONAL_PAGES, setViewPrefs, viewPrefs } = await import('./eink/livepages.js');
const { MORE_PAGE_IDS, DEPOT_ROWS, AWARD_PAGE, awardDue, awardShown, nightPageOf, moreDiag, weekVisible } = await import('./eink/morepages.js');
const { recordBattery, batteryUse, noteUse, useCosts, akkuView, akkuDiag, paceText, thinHistory } = await import('./eink/akku.js');
const { rasterize, W } = await import('./eink/render.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const long = 'mit einer ausgesprochen langen Überschrift, die auf dem kleinen Bildschirm sicher umbrechen und gekürzt werden muss';
const BAND = { id: 'x', when: '10:12', tag: 'Ad-hoc', title: `Ad-hoc: Großauftrag ${long}`, text: '', more: 2 };

async function setup() {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkmore-'))), sendTo: () => {} });
  const p = (await g.register({ name: 'Annika', password: 'geheim123' })).player;
  const e = (await g.register({ name: 'Neuling', password: 'geheim123' })).player;
  const others = [];
  for (let i = 0; i < 5; i++) others.push((await g.register({ name: `Spieler ${i + 1}`, password: 'geheim123' })).player);
  const syms = g.listed().filter((s) => s.kind === 'stock');
  p.xp = 3000; p.trades = 20; e.trades = 0; p.inbox = []; e.inbox = [];
  p.positions = {};
  let cost = 0;
  syms.slice(0, 16).forEach((s, i) => { const qty = 10 + i * 5; p.positions[s.symbol] = { qty, avgCost: s.last * (1 + ((i % 3) - 1) * 0.05) }; cost += qty * s.last; });
  p.cash = 108_000 - cost;
  p.watch = syms.slice(16, 19).map((s) => s.symbol);
  others.forEach((o, i) => { o.cash = 90_000 + i * 8_000; o.trades = 10; o.inbox = []; });
  g.prog.refresh();
  rememberBase(p.id, 'https://wibosim.example.org');
  return { g, p, e, others, syms };
}
/** kein Inhalt zwischen Seiteninhalt und Fußzeile (y 727…748), links vom QR-Code */
function assertNoOverflow(svg, what) {
  const px = rasterize(svg);
  for (let y = 727; y < 749; y++) for (let x = 0; x < 380; x++) if (px[y * W + x] !== 3) assert.fail(`${what}: Inhalt bei x=${x}, y=${y}`);
}
const allPages = [...MORE_PAGE_IDS, 'fazit', AWARD_PAGE];

test('Seitenliste: neue Seiten zuschaltbar, nicht ab Werk, Takt und QR-Ziele; Wochenrückblick bedingt', () => {
  for (const id of MORE_PAGE_IDS) {
    assert.ok(PAGE_IDS.includes(id), id);
    assert.ok(OPTIONAL_PAGES.includes(id), `${id} zuschaltbar`);
    assert.ok(!DEFAULT_PAGES.includes(id), `${id} nicht ab Werk`);
    assert.ok(['live', 'mittel', 'ruhig'].includes(PAGE_PACE[id]), `${id} Takt`);
  }
  assert.equal(PAGE_PACE.termine, 'mittel', 'mit den Ereignissen zu eigenen Werten (früher Seite „Heute“)');
  assert.equal(PAGE_PACE.depotdetail, 'live');
  assert.equal(PAGE_PACE[AWARD_PAGE], 'mittel');
  assert.equal(QR_HASH.termine, 'termine');
  assert.equal(QR_HASH.rangliste, 'fortschritt');
  assert.equal(QR_HASH.depotdetail, 'depot');
  assert.equal(QR_HASH[AWARD_PAGE], 'fortschritt');
  assert.ok(CONDITIONAL_PAGES.includes('woche'));
  assert.ok(!PAGE_IDS.includes(AWARD_PAGE) && !PAGE_IDS.includes('fazit'), 'Urkunde und Tagesfazit sind keine wählbaren Seiten');
});

test('Alle neuen Seiten: voll, leer, mit Band und QR – passt über die Fußzeile, Hash stabil', async () => {
  const { g, p, e } = await setup();
  const now = Date.now();
  for (const id of allPages) {
    for (const [who, what] of [[p, 'voll'], [e, 'leer']]) {
      const m = buildModel(g, who, id, { now, index: 2, count: 5, battery: 80 });
      assert.ok(m.head, `${id} Kopf`);
      assertNoOverflow(pageSvg(m, '10:00'), `${id} ${what}`);
      const again = buildModel(g, who, id, { now: now + 20_000, index: 2, count: 5, battery: 80 });
      assert.deepEqual(again.data, m.data, `${id} ${what}: gleiche Daten → gleiches Modell (kein Sekundenzähler)`);
    }
    const q = withNotes(g, p, id, { now, index: 2, count: 5, battery: 80 });
    assert.ok(q.foot.qr, `${id} QR`);
    q.band = BAND;
    assertNoOverflow(pageSvg(q, '10:00'), `${id} mit Band und QR`);
  }
});

test('Depot im Detail: größte Positionen zuerst, weitere auf Folgeseiten, Bargeld und Gesamt', async () => {
  const { g, p, e } = await setup();
  const d = buildModel(g, p, 'depotdetail', {}).data;
  assert.equal(d.total, 16);
  assert.equal(d.rows.length, DEPOT_ROWS);
  assert.deepEqual(d.part, { k: 1, n: 3 }, '16 Positionen: drei Seiten zu je 6');
  const val = (r) => Math.abs(r.qty * r.px);
  for (let i = 1; i < d.rows.length; i++) assert.ok(val(d.rows[i - 1]) >= val(d.rows[i]) - 0.01, 'absteigend nach Wert');
  assert.equal(d.tail, null, 'kein Rest: alles auf Folgeseiten erreichbar');
  const p3 = buildModel(g, p, 'depotdetail', { part: 3 }).data;
  assert.equal(p3.rows.length, 16 - 2 * DEPOT_ROWS);
  assert.equal(p3.from, 2 * DEPOT_ROWS + 1);
  assert.ok(val(d.rows.at(-1)) >= val(p3.rows[0]) - 0.01, 'Folgeseiten setzen die Reihenfolge fort');
  assert.equal(d.cash, Math.round(g.portfolio(p).cash));
  assert.equal(d.equity, Math.round(g.portfolio(p).equity));
  for (const r of d.rows) assert.ok(r.w > 0 && r.w <= 1, 'Anteil am Depot');
  const z = buildModel(g, e, 'depotdetail', {}).data;
  assert.deepEqual(z.rows, []);
  assert.equal(z.tail, null);
});

test('Rangliste & Liga: Platz, Nachbarn mit Abstand, Top 3, Saisonende als Datum', async () => {
  const { g, p, e } = await setup();
  const d = buildModel(g, p, 'rangliste', {}).data;
  assert.ok(Number.isFinite(d.rank) && d.of >= 5);
  assert.equal(d.top.length, 3);
  assert.ok(d.top.every((t, i) => t.rank === i + 1));
  if (d.above) assert.ok(d.above.rank === d.rank - 1 && d.above.eur >= 0);
  if (d.below) assert.ok(d.below.rank === d.rank + 1 && d.below.eur >= 0);
  assert.ok(d.above || d.below, 'mindestens ein Nachbar');
  assert.ok(!('countdown' in d) && typeof d.ends === 'string', 'Saisonende als Datum, kein Countdown');
  const z = buildModel(g, e, 'rangliste', {}).data;
  assert.equal(z.rank, null, 'ohne Trades kein Platz');
  assert.ok(z.need > 0);
});

test('Termine: eigene Werte zuerst, Gruppen Heute/Morgen/Diese Woche, nur echte Spieldaten', async () => {
  const { g, p, e } = await setup();
  const d = buildModel(g, p, 'termine', {}).data;
  for (const gr of d.groups) {
    assert.ok(['Heute', 'Morgen', 'Diese Woche'].includes(gr.label), gr.label);
    const marks = gr.items.map((x) => (x.mark ? 0 : 1));
    assert.deepEqual(marks, [...marks].sort((a, b) => a - b), 'Depot/Merkliste vor allgemeinen Terminen');
  }
  const held = new Set(Object.keys(p.positions));
  const z = buildModel(g, e, 'termine', {}).data;
  assert.ok(z.groups.every((gr) => gr.items.every((x) => !x.mark)), 'ohne Depot keine Depot-Marken');
  assert.ok(held.size > 0);
});

test('Wochenrückblick: nur vom Freitagsschluss bis Montag sichtbar; Rendite, Linie, Platzänderung', async () => {
  const { g, p } = await setup();
  g.market.phase = 'closed';
  g.day = 9;   // Turbo: Tag 5 der Spielwoche
  assert.equal(weekVisible(g), true);
  assert.ok(pageVisible(g, p, 'woche'));
  assert.deepEqual(visiblePages(g, p, ['markt', 'woche']), ['markt', 'woche']);
  g.day = 7;
  assert.equal(weekVisible(g), false);
  assert.deepEqual(visiblePages(g, p, ['markt', 'woche']), ['markt']);
  assert.deepEqual(visiblePages(g, p, ['woche']), ['markt'], 'nie leer');
  g.day = 9; g.market.phase = 'continuous';
  assert.equal(weekVisible(g), false, 'nicht im Handel');
  const d = buildModel(g, p, 'woche', {}).data;
  assert.ok(Number.isFinite(d.ret) && Number.isFinite(d.equity));
  assert.ok(Array.isArray(d.line) && d.line.length >= 2);
  assert.ok(d.rank && d.rank.of >= 5);
  // Platzänderung nur, wenn der Depotwert zählt: Die Wertungsrendite vom Wochenbeginn ist nicht gespeichert
  assert.equal(d.rank.change === null, g.prog.riskOn());
});

test('Nachtbild: Tagesfazit ab Werk, Morgen-Briefing wählbar; Fehlwerte abgelehnt', async () => {
  const { g, p } = await setup();
  assert.equal(viewPrefs(p).night, 'fazit');
  assert.equal(nightPageOf(p), 'fazit');
  const m = withNotes(g, p, NIGHT_PAGE, { rest: 'Nachtruhe bis 7:00', count: 0 });
  assert.equal(m.head, 'Tagesfazit');
  const svg = pageSvg(m, '23:30');
  assert.match(svg, /Nachtruhe bis 7:00/);
  assert.ok(Number.isFinite(m.data.equity) && Number.isFinite(m.data.dayEur));
  assert.ok(!svg.includes('<circle'), 'keine Seitenpunkte');
  setViewPrefs(g, p, { night: 'briefing' });
  assert.equal(nightPageOf(p), 'briefing');
  assert.equal(withNotes(g, p, NIGHT_PAGE, { rest: 'Nachtruhe bis 7:00', count: 0 }).head, 'Morgen-Briefing');
  assert.throws(() => setViewPrefs(g, p, { night: 'disko' }), /Unbekanntes Nachtbild/);
  assert.throws(() => setViewPrefs(g, p, { award: 'ja' }), /Urkunde/);
  assert.deepEqual(moreDiag(g).nachtbild, { fazit: 0, briefing: 1 });
});

test('Urkunde: einmal beim nächsten Abruf nach Stufenaufstieg und Saisonende, abschaltbar, Vorabruf zählt nicht', async () => {
  const { g, p } = await setup();
  const t = { now: Date.now() };
  const dv = g.eink = new Devices({ game: g, now: () => t.now });
  const a = dv.start({ model: 'X3', fw: '1.3.2' });
  const d = dv.byId.get(dv.pair(p, a.code).id);
  dv.setPrefs(p, { pages: ['markt', 'meldungen'], mode: 'boerse', night: false });
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, 'markt', 'erster Abruf merkt sich nur den Stand');
  p.xp = 20_000;
  t.now += 60_000;
  assert.equal(dv.frame(d, p, { page: 2, fmt: 'bw', wake: 'timer', prefetch: true }).pageId, 'meldungen', 'Vorabruf: keine Urkunde');
  const u = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
  assert.equal(u.pageId, AWARD_PAGE);
  assert.ok(u.body);
  const m = buildModel(g, p, AWARD_PAGE, {});
  assert.equal(m.data.kind, 'stufe');
  assert.ok(m.data.level > 1 && !m.data.sample);
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, 'markt', 'nur einmal');
  // Saisonende mit Rückblick
  p.recap = { season: g.season.n, rank: 2, of: 7, returnPct: 12.345, tier: 'Silber' };
  g.season.n += 1;
  const s = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button' });
  assert.equal(s.pageId, AWARD_PAGE);
  const sm = buildModel(g, p, AWARD_PAGE, {}).data;
  assert.equal(sm.kind, 'saison');
  assert.equal(sm.rank, 2);
  assertNoOverflow(pageSvg(buildModel(g, p, AWARD_PAGE, {}), '10:00'), 'Saison-Urkunde');
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button' }).pageId, 'markt');
  // abgeschaltet: kein Eintrag, auch nicht später
  setViewPrefs(g, p, { award: false });
  p.xp = 200_000;
  assert.equal(awardDue(g, p, t.now), null);
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' }).pageId, 'markt');
  setViewPrefs(g, p, { award: true });
  assert.equal(awardDue(g, p, t.now), null, 'verpasster Aufstieg kommt nicht nachträglich');
  awardShown(g, p);   // leere Warteschlange: nichts passiert
  assert.ok(dv.preview(p, AWARD_PAGE).png.length > 100, 'Vorschau im Spiel');
});

test('Akku: Verlauf mit Ladekennung, Verbrauch ohne Ladezeiten, Prognose mit Datum, höchstens 30 Tage', () => {
  const d = {};
  const t0 = Date.parse('2026-11-01T00:00:00Z');
  let pct = 100;
  for (let h = 0; h < 40 * 24; h++) {
    const charging = h >= 10 * 24 && h < 10 * 24 + 4;
    if (charging) pct = Math.min(100, pct + 15); else if (h % 12 === 0) pct -= 1;   // 2 %/Tag
    recordBattery(d, Math.max(0, pct), t0 + h * 3_600_000, charging);
    recordBattery(d, Math.max(0, pct), t0 + h * 3_600_000 + 600_000, charging);   // zweiter Abruf in der Stunde: kein Punkt
  }
  assert.ok(d.bh.length <= BATT_DAYS * 24 + 2);
  assert.ok(d.bh.at(-1)[0] - d.bh[0][0] <= BATT_DAYS * 1440);
  assert.ok(d.bh.every((x, i) => i === 0 || x[0] - d.bh[i - 1][0] >= 60));
  const now = t0 + 40 * 24 * 3_600_000;
  const u = batteryUse(d.bh, now);
  assert.ok(Math.abs(u.perDay - 2) < 0.15, `etwa 2 %/Tag, war ${u.perDay}`);
  assert.ok(Math.abs(u.mahDay - 13) < 1.2, `etwa 13 mAh/Tag bei 650 mAh, war ${u.mahDay}`);
  assert.ok(u.until > now && Number.isFinite(u.days));
  assert.match(u.text, /reicht noch etwa/);
  // mit Ladephase im Fenster: Ladezeit zählt nicht als Verbrauch, Ladung gezählt
  const w = { bh: [] };
  for (let h = 0; h < 6 * 24; h++) recordBattery(w, h < 72 ? 80 - Math.floor(h / 12) : h < 76 ? 95 : 95 - Math.floor((h - 76) / 12), t0 + h * 3_600_000, h >= 72 && h < 76);
  const v = batteryUse(w.bh, t0 + 6 * 24 * 3_600_000);
  assert.equal(v.charges, 1);
  assert.ok(Math.abs(v.perDay - 2) < 0.35, `Laden herausgerechnet, war ${v.perDay}`);
  // zu kurz gemessen: noch keine Prognose
  assert.equal(batteryUse(w.bh.slice(0, 20), t0 + 20 * 3_600_000).perDay, null);
  assert.ok(thinHistory(d.bh, 100).length <= 101 + d.bh.filter((x) => x[2]).length);
});

test('Akku: Verbrauchsanteile je Seite und Takt, Tasten, Tiefschlaf; Hinweis auf den größten Posten', () => {
  const d = { kv: null, lastSeen: 0 };
  const t0 = Date.parse('2026-11-01T08:00:00Z');
  let t = t0;
  for (let i = 0; i < 3 * 24 * 12; i++) { noteUse(d, { id: 'kurse', wake: 'timer', refresh: 300, now: t }); t += 300_000; }
  for (let i = 0; i < 20; i++) noteUse(d, { id: 'markt', wake: 'timer', refresh: 3600, now: t });
  for (let i = 0; i < 30; i++) noteUse(d, { id: 'markt', wake: 'button', refresh: 300, now: t });
  // gemeldete Zeiten (X-Diag) zählen je Meldung einmal
  d.kv = { wm: 3000, fm: 800, dm: 1400, am: 6000, at: t }; d.lastSeen = t;
  noteUse(d, { id: 'kurse', wake: 'timer', refresh: 300, now: t });
  noteUse(d, { id: 'kurse', wake: 'timer', refresh: 300, now: t });
  assert.equal(d.use.t.button?.n, 1, 'gleiche Meldung nur einmal, für den vorigen Weckgrund (Taste)');
  assert.equal(d.use.t.timer, undefined);
  const c = useCosts(d, t, (id) => ({ kurse: 'Kurse', markt: 'Markt & Depot' }[id] ?? id));
  assert.equal(c.parts[0].key, 'seite:kurse');
  assert.match(c.hint, /^Seite Kurse im 5-Minuten-Takt: ca\. \d+ % des Verbrauchs$/);
  assert.ok(c.parts.some((x) => x.key === 'tasten'));
  assert.ok(c.parts.some((x) => x.key === 'schlaf'));
  const sum = c.split.wifi + c.split.draw + c.split.wait + c.split.sleep;
  assert.ok(sum >= 97 && sum <= 103, `Aufteilung ergibt 100 %, war ${sum}`);
  assert.equal(paceText(300), '5-Minuten-Takt');
  assert.equal(paceText(900), '15-Minuten-Takt');
  assert.equal(paceText(3600), 'Stunden-Takt');
  assert.equal(paceText(90 * 60), '2-Stunden-Takt');
  const v = akkuView({ ...d, bh: [[1, 90], [200, 89]] }, t);
  assert.ok(v.pts.length === 2 && v.costs.hint);
  const diag = akkuDiag([{ ...d, bh: [[1, 90], [200, 89]], lastSeen: t, id: 'geheim', player: 'p1', name: 'Küche' }], t);
  assert.equal(diag.geraete, 1);
  assert.ok(!JSON.stringify(diag).includes('geheim') && !JSON.stringify(diag).includes('Küche') && !JSON.stringify(diag).includes('p1'), 'keine Geräte- und Spielerdaten');
});

test('Akku im Spiel: Geräteansicht mit Kurve und Kostenanteilen nach Abrufen', async () => {
  const { g, p } = await setup();
  const t = { now: Date.parse('2026-12-08T09:00:00Z') };
  const dv = g.eink = new Devices({ game: g, now: () => t.now });
  const a = dv.start({ model: 'X3', fw: '1.3.2' });
  const d = dv.byId.get(dv.pair(p, a.code).id);
  dv.setPrefs(p, { pages: ['markt'], mode: 'boerse', night: false });
  for (let i = 0; i < 4 * 24; i++) {
    dv.report(d, { battery: String(90 - Math.floor(i / 12)), diag: 'mv=3900;wm=3100;fm=700;dm=1500;am=5800', wake: 'timer' });
    dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' });
    t.now += 3_600_000;
  }
  const v = dv.state(p).devices[0];
  assert.ok(v.akku, 'Akku-Auswertung');
  assert.ok(v.akku.pts.length >= 90);
  assert.ok(Math.abs(v.akku.perDay - 2) < 0.3, `etwa 2 %/Tag, war ${v.akku.perDay}`);
  assert.match(v.akku.costs.hint, /^Seite Markt & Depot im .*Takt: ca\. \d+ % des Verbrauchs$/);
  assert.ok(v.akku.costs.measured, 'gemeldete Zeiten genutzt');
});

test('Termine: Ereignisse zu eigenen Werten darunter; frühere Seite „Heute“ wird zu „Termine“ (Auswahl, Lieblingsseite, Profile, Vorschau)', async () => {
  const { g, p, e, syms } = await setup();
  const sym = Object.keys(p.positions)[0];
  g.watchAlerts = { per: new Map([[p.id, { list: [{ sym, kind: 'move', title: 'Kurs bewegt sich stark' }] }]]) };
  g.calendar = () => ({ items: [] });
  const m = buildModel(g, p, 'termine', { now: Date.now() });
  assert.equal(m.data.events.length, 1);
  assert.equal(m.data.events[0].sym, sym);
  assert.equal(m.data.events[0].mark, 'Depot');
  const t = pageSvg(m, '10:00').replace(/<[^>]+>/g, ' ');
  assert.match(t, /Neu bei deinen Werten/i);
  assert.match(t, /Kurs bewegt sich stark/);
  assertNoOverflow(pageSvg(m, '10:00'), 'Termine mit Ereignissen');
  assert.deepEqual(buildModel(g, e, 'termine', { now: Date.now() }).data.events, []);
  void syms;
  // Umzug: „heute“ gibt es nicht mehr, gespeicherte Auswahlen zeigen „termine“ an ihrer Stelle
  assert.ok(!PAGE_IDS.includes('heute'));
  const dv = new Devices({ game: g, now: () => Date.now() });
  const alt = { id: 'alt', eink: { pages: ['markt', 'heute', 'merkliste'], known: PAGE_IDS, fav: 'heute', prof: { on: true, morning: 'heute' } } };
  const pr = dv.prefs(alt);
  assert.deepEqual(pr.pages, ['markt', 'termine', 'merkliste']);
  assert.equal(pr.fav, 'termine');
  assert.equal(pr.prof.morning, 'termine');
  const beide = { id: 'beide', eink: { pages: ['termine', 'markt', 'heute'], known: PAGE_IDS } };
  assert.deepEqual(dv.prefs(beide).pages, ['termine', 'markt'], 'schon gewählt: bleibt an ihrem Platz, keine Doppelung');
  assert.deepEqual(dv.setPrefs(p, { pages: ['markt', 'heute'] }).pages, ['markt', 'termine'], 'alte ID beim Speichern');
  assert.ok(dv.preview(p, 'heute').png.length > 100, 'Vorschau der alten ID');
});
