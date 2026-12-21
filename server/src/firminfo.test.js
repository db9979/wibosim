// Spielerfirmen: Überblick und Kommunikation (firminfo.js) – Gewinnbrücke, Terminkalender, Benachrichtigungen,
// Gründer-Coach, Zwischenstand und Pressemitteilungen.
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
const I = await import('./firminfo.js');
const { kindCat } = await import('../public/js/notifycore.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmi-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental'];
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Chef${n}${no}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}
const sumRows = (b) => b.rows.reduce((a, r) => a + r.v, 0);

test('Gewinnbrücke (Rechnung): Summe der Teile = Veränderung, Rest als Sonstiges und Rundung', () => {
  const b = I.computeBridge({ prevOp: 1_000_000.4, prevBk: { foerderung: 300_000 }, op: 1_200_000.7, bk: { energie: -50_000.3, absicherung: 20_000, sonst: 7 }, lv: { projekte: 150_000, marke: -10_000 } });
  assert.equal(b.from, 1_300_000);
  assert.equal(b.to, Math.round(1_200_000.7 - 50_000.3 + 20_000 + 7));
  assert.equal(sumRows(b), b.to - b.from, 'Summe stimmt');
  const v = Object.fromEntries(b.rows.map((r) => [r.k, r.v]));
  assert.equal(v.projekte, 150_000);
  assert.equal(v.marke, -10_000);
  assert.equal(v.markt, Math.round(200_000.3 - 140_000));
  assert.equal(v.foerderung, -300_000, 'Förderung des Vorquartals fällt weg');
  assert.equal(v.energie, -50_000);
  assert.ok(v.sonst != null, 'Rest (Sonderbuchung ohne Ursache, Rundung) als Sonstiges');
  // ohne Bewegung: keine Zeilen
  assert.deepEqual(I.computeBridge({ prevOp: 5, op: 5 }).rows, []);
});

test('Gewinnbrücke im Spiel: Ursachen aus der Steuerung, Summe stimmt, öffentlich nur grob', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  toReport(g, pf);
  // im Quartal: Absicherung (Gebühr), Werbung, Lohn
  g.firm.hedge(p, { inst: 'gas', side: 'long', frac: 0.5, quarters: 2 });
  g.firm.brand(p, { ads: 'viel' });
  g.firm.staff(p, { wage: 'hoch' });
  assert.ok(pf.bridge.bk.absicherung < 0, 'Gebühr der Absicherung gemerkt');
  assert.ok(pf.bridge.lv.personal < 0, 'höherer Lohn senkt das Gewinnniveau');
  toReport(g, pf);
  const b = pf.bridge.hist[0];
  assert.equal(sumRows(b), b.to - b.from, 'Summe der Teile = Veränderung');
  const keys = b.rows.map((r) => r.k);
  for (const k of ['absicherung', 'personal', 'marke', 'markt']) assert.ok(keys.includes(k), `Ursache ${k}`);
  // prev.bk hält je Ursache gerundete Werte: die Summe der gerundeten Teile darf um höchstens 1 € je Teil abweichen
  const pbk = Object.values(pf.bridge.prev.bk);
  assert.ok(Math.abs(b.special - Math.round(pbk.reduce((a, x) => a + x, 0))) <= Math.max(1, pbk.length / 2), 'Sondereffekte = Summe der Ursachen (bis auf Rundung)');
  // Startups zeigen öffentlich keine Brücke; die Gründergruppe sieht sie in der Ansicht
  assert.equal(g.firm.publicInfo(pf.symbol).info.bridge, null);
  assert.equal(g.firm.view(p).firm.info.bridge[0].label, b.label);
  // grobe Fassung: zwei Teile, gleiche Summe
  pf.status = 'listed';
  const pub = I.publicView(g.firm, pf).bridge;
  pf.status = 'startup';
  assert.deepEqual(pub.rows.map((r) => r.label), ['Grundgeschäft', 'Sondereffekte']);
  assert.equal(pub.rows[0].v + pub.rows[1].v, pub.to - pub.from);
});

test('Terminkalender: Fristen sortiert, Krise und verletzte Förderauflage als Warnung; Benachrichtigung einmal je Ereignis', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  toReport(g, pf);
  const s = g.firm.stockOf(pf);
  g.firm.project(p, { op: 'start', size: 'mittel', budget: 'normal' });
  g.firm.subsidy(p, { id: 'forschung' });
  g.firm.hedge(p, { inst: 'strom', side: 'long', frac: 0.5, quarters: 1 });
  g.firm.adminCrisis(pf.id, 'rueckruf');
  let cal = I.calendar(g.firm, pf, s);
  const days = cal.map((x) => x.day);
  assert.deepEqual(days, [...days].sort((a, b) => a - b), 'nach Tag sortiert');
  const kinds = new Set(cal.map((x) => x.kind));
  for (const k of ['report', 'crisis', 'project', 'hedge', 'subsidy']) assert.ok(kinds.has(k), `Termin ${k}`);
  assert.equal(cal.find((x) => x.kind === 'crisis').level, 'warn');
  assert.ok(cal.find((x) => x.kind === 'subsidy').detail.includes('erfüllt'));
  // Auflage verletzen (Forschungszulage: laufendes Projekt nötig)
  g.firm.project(p, { op: 'stop', id: pf.projects[0].id });
  cal = I.calendar(g.firm, pf, s);
  assert.ok(cal.some((x) => x.kind === 'subsidy' && x.level === 'warn' && /NICHT erfüllt/.test(x.detail)));
  // Benachrichtigung: Kategorie abschaltbar, einmal je Ereignis
  assert.equal(kindCat('firmdue'), 'firmdue');
  pf.crisis.due = g.day + 1;
  const n0 = (p.inbox ?? []).filter((x) => x.kind === 'firmdue').length;
  I.day(g.firm, pf);
  I.day(g.firm, pf);
  const due = (p.inbox ?? []).filter((x) => x.kind === 'firmdue');
  assert.equal(due.length - n0, 2, 'Krisenfrist morgen + Förderauflage verletzt, je einmal');
  assert.ok(due.some((x) => /Krisenfrist morgen/.test(x.title)));
  assert.ok(due.some((x) => /Förderauflage verletzt/.test(x.title)));
  // Mein Tag: Krise als „Sofort handeln“
  const items = g.todo.items(p);
  assert.ok(items.some((x) => x.id.startsWith('firm-crisis-') && x.group === 'urgent'));
});

test('Gründer-Coach: Streikgefahr, Wette mit Absicherung, Förderauflage; „Alles im Plan“ nur ohne Warnung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  toReport(g, pf);
  const s = g.firm.stockOf(pf);
  pf.staff.mood = 80;
  pf.brand.ads = 'wenig'; pf.brand.value = 50;
  let c = I.coach(g.firm, pf, s);
  assert.ok(c.every((x) => ['good', 'hint', 'warn'].includes(x.level) && x.title && x.text && Array.isArray(x.explain)));
  pf.staff.mood = 20;
  g.firm.hedge(p, { inst: 'gas', side: 'long', frac: 0.8, quarters: 1 });
  g.firm.hedge(p, { inst: 'gas', side: 'long', frac: 0.5, quarters: 1 });
  c = I.coach(g.firm, pf, s);
  const ids = c.map((x) => x.id);
  assert.ok(ids.includes('strike'), 'Streikgefahr');
  assert.ok(ids.includes('bet-gas'), 'Absicherung größer als Bedarf = Wette');
  assert.ok(!ids.includes('calm'));
  assert.equal(c[0].level, 'warn', 'Warnungen zuerst');
  assert.ok(c.find((x) => x.id === 'strike').explain.some((l) => /Streikrisiko/.test(l)), 'Erklären mit Zahlen');
});

test('Zwischenstand: nach etwa einem und zwei Dritteln des Quartals, Zahlen beim Bericht', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  toReport(g, pf);
  const qd = settings.game.quarterDays;
  day(g, qd - 2);
  const z = (pf.monthly ?? []).filter((x) => x.kind === 'z' && x.report === pf.reports);
  assert.equal(z.length, 2);
  assert.ok(z[1].revenue >= z[0].revenue, 'Umsatz bisher wächst');
  assert.ok(Number.isFinite(z[0].cash) && Number.isFinite(z[0].mood));
  toReport(g, pf);
  assert.equal(pf.monthly.at(-1).kind, 'q');
  const m = g.firm.view(p).firm.info.monthly;
  assert.equal(m.insider, false, 'Startup: kein Insiderhinweis');
});

test('Pressemitteilungen: Prüfung wie die Beschreibung, Abstand, ohne Kurswirkung, Melden und Moderation', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  const other = await player(g, 'Leserin');
  // Prüfung
  assert.throws(() => I.checkPress('Kurz', 'Ein ganz normaler Text über unsere Arbeit in Wiborien.'), /Titel/);
  assert.throws(() => I.checkPress('Neues Werk eröffnet', 'Wir stellen 500 Mitarbeiter ein und wachsen stark.'), /Kennzahlen/);
  assert.throws(() => I.checkPress('Besuchen Sie uns', 'Mehr dazu auf www.beispiel.de und in unserem Laden.'), /Links/);
  assert.throws(() => I.checkPress('Unsere Prognose steigt', 'Wir erhöhen die Prognose für das laufende Jahr deutlich.'), /Ad-hoc/);
  assert.throws(() => I.checkPress('Ein Titel hier', 'x'.repeat(281)), /Text/);
  const ok = I.checkPress('Neue Werkstatt in Kutterbrück', 'Unsere Teams arbeiten ab sofort in einer hellen, neuen Werkstatt am Hafen.');
  assert.equal(ok.title, 'Neue Werkstatt in Kutterbrück');
  // nur der Gründer
  assert.throws(() => I.press(g.firm, other, ok), /Firma/);
  const news0 = g.news.length;
  I.press(g.firm, p, ok);
  const n = g.news.find((x) => x.id.startsWith(`pm-${pf.id}-`));
  assert.ok(n && g.news.length === news0 + 2, 'Pressemitteilung und kurzer Artikel der Börsenzeitung');
  const art = g.news.find((x) => x.id.startsWith(`firmz-${pf.id}-presse-`));
  assert.ok(art && art.sentiment === 0 && art.source === 'Börsenzeitung' && art.press.by === 'vorlage', 'Artikel ohne Kurswirkung, Vorlage ohne Modell');
  assert.equal(n.sentiment, 0, 'ohne Kurswirkung');
  assert.equal(n.source, 'Pressemitteilung');
  assert.equal(n.press.text, ok.text);
  assert.equal(pf.press.length, 1);
  // Abstand
  assert.throws(() => I.press(g.firm, p, ok), /höchstens eine Pressemitteilung/i);
  day(g, settings.game.firmPressDays ?? 5);
  I.press(g.firm, p, { title: 'Tag der offenen Tür', text: 'Am Samstag zeigen wir allen Gästen, wie unsere Steuerchips entstehen.' });
  assert.equal(pf.press.length, 2);
  // öffentlich sichtbar, Melden durch Mitspieler (einmal), nicht durch die Gründer
  const pm = I.publicView(g.firm, pf, other).press[0];
  assert.throws(() => I.pressReport(g.firm, p, { firm: pf.id, id: pm.id }), /Eigene/);
  I.pressReport(g.firm, other, { firm: pf.id, id: pm.id });
  assert.throws(() => I.pressReport(g.firm, other, { firm: pf.id, id: pm.id }), /schon gemeldet/);
  assert.equal(I.publicView(g.firm, pf, other).press[0].mine, true);
  const adm = g.firm.adminView().press;
  assert.equal(adm.list[0].reports, 1, 'gemeldete zuerst');
});

test('Pressemitteilungen: Spielleitung löscht und sperrt; notierte Firma ohne Kurssprung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  I.press(g.firm, p, { title: 'Neue Werkstatt in Kutterbrück', text: 'Unsere Teams arbeiten ab sofort in einer hellen, neuen Werkstatt am Hafen.' });
  const x = pf.press[0];
  g.firm.adminPress({ op: 'delete', id: pf.id, pm: x.id });
  assert.equal(pf.press.length, 0);
  assert.ok(!g.news.some((n) => n.id === x.nid), 'Meldung aus dem Ticker entfernt');
  g.firm.adminPress({ op: 'lock', id: pf.id });
  pf.pressDay = null;
  assert.throws(() => I.press(g.firm, p, { title: 'Noch ein Versuch hier', text: 'Wir möchten gern wieder etwas über unsere Arbeit erzählen.' }), /gesperrt/);
  g.firm.adminPress({ op: 'unlock', id: pf.id });
  // Kurswirkung: bei einer notierten Firma bleiben Kurs und innerer Wert gleich
  const st = [...g.stocks.values()].find((y) => y.kind === 'stock' && !y.delisted);
  pf.status = 'listed'; pf.symbol = st.symbol;
  const last = st.last, fv = st.fv, fair = st.fair;
  I.press(g.firm, p, { title: 'Neue Kantine eröffnet', text: 'Unsere Belegschaft isst ab heute in einer neuen Kantine mit regionaler Küche.' });
  assert.equal(st.last, last);
  assert.equal(st.fv, fv);
  assert.equal(st.fair, fair);
  assert.ok(g.chronicle.list(st.symbol).some((e) => e.kind === 'press'), 'in der Chronik');
});

test('Pressemitteilung: KI-Entwurf aus Stichworten oder Umformulieren füllt nur das Formular', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  const other = await player(g, 'Mitleserin');
  const sent = [];
  g.sendTo = (id, m) => sent.push({ id, m });
  let reply = 'Titel: Neue Werkstatt am Hafen\nText: Unsere Teams arbeiten ab sofort in einer hellen, neuen Werkstatt direkt am Hafen von Kutterbrück.';
  const asked = [];
  g.llm = { available: true, canAsk: () => true, askText: async (purpose, sys, user, o) => { asked.push({ purpose, user }); return o.validate(reply, () => null); } };
  const wait = () => new Promise((r) => setTimeout(r, 10));
  assert.equal(g.firm.view(p).firm.info.press.ai, true, 'Gründer sieht die KI-Hilfe');
  // Eingaben prüfen
  assert.throws(() => I.pressDraft(g.firm, other, { mode: 'stichworte', notes: 'Werkstatt' }), /Firma/);
  assert.throws(() => I.pressDraft(g.firm, p, { mode: 'stichworte', notes: '' }), /Stichworte/);
  assert.throws(() => I.pressDraft(g.firm, p, { mode: 'umformulieren', text: 'kurz' }), /Umformulieren/);
  // Stichworte → Entwurf kommt als Nachricht, nichts wird veröffentlicht
  const news0 = g.news.length;
  const r = I.pressDraft(g.firm, p, { mode: 'stichworte', notes: 'neue Werkstatt, Hafen, helle Räume' });
  assert.ok(r.pending && r.id);
  await wait();
  assert.equal(asked[0].purpose, 'firmpresseentwurf');
  assert.match(asked[0].user, /Stichworte: «neue Werkstatt/);
  const m = sent.at(-1);
  assert.equal(m.id, p.id);
  assert.equal(m.m.type, 'firmPressDraft');
  assert.equal(m.m.id, r.id);
  assert.equal(m.m.title, 'Neue Werkstatt am Hafen');
  assert.match(m.m.text, /Werkstatt direkt am Hafen/);
  assert.equal(g.news.length, news0, 'Entwurf wird nicht veröffentlicht');
  // Umformulieren: Zahlen im Entwurf werden verworfen → Fehlermeldung
  reply = 'Titel: Wir wachsen kräftig\nText: Ab sofort arbeiten 500 Menschen in unserer neuen Werkstatt am Hafen.';
  I.pressDraft(g.firm, p, { mode: 'umformulieren', title: 'Werkstatt', text: 'Wir haben jetzt eine neue Werkstatt am Hafen.' });
  await wait();
  assert.match(asked.at(-1).user, /Formuliere/);
  assert.ok(!/500/.test(sent.at(-1).m.text ?? ''), 'Entwurf mit Zahl wird nicht eingesetzt');
  assert.equal(sent.at(-1).m.offline, true, 'stattdessen Entwurf aus Bausteinen (ohne Sprachmodell)');
  assert.match(sent.at(-1).m.text, /neue Werkstatt am Hafen/, 'Umformulieren behält den eigenen Text');
  // Begrenzung je Stunde
  for (let i = 0; i < 4; i++) I.pressDraft(g.firm, p, { mode: 'stichworte', notes: 'Tag der offenen Tür' });
  assert.throws(() => I.pressDraft(g.firm, p, { mode: 'stichworte', notes: 'noch einer' }), /je Stunde/);
  // ohne KI: Formulierungshilfe aus Bausteinen (Offline-Korpus Gebiet C), passend zum Anlass, gültig wie eine echte Mitteilung
  g.llm = null;
  assert.equal(g.firm.view(p).firm.info.press.ai, true);
  const o = I.pressDraft(g.firm, p, { mode: 'stichworte', notes: 'Tag der offenen Tür in der neuen Werkstatt' });
  assert.ok(o.pending && o.offline);
  const om = sent.at(-1).m;
  assert.equal(om.id, o.id);
  assert.ok(om.title.length >= 5 && om.title.length <= 80 && om.text.length >= 20 && om.text.length <= 280);
  assert.doesNotThrow(() => I.checkPress(om.title, om.text));
  assert.match(om.text, /offenen Tür/);
});
