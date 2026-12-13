// Infomonitor: Lese- und Lageseiten (eink/lesepages.js, eink/lagepages.js) – Zeitung lesen (Titelseite mit
// Inhaltsverzeichnis, Zeitungsseiten als Unterseiten, Artikel über mehrere Seiten), Firmen-Steckbrief (gewähltes Kürzel oder
// reihum Depot/Merkliste), Politik & Volk, Konjunktur & Energie; leere Zustände mit Hinweis; Grenze der Seitenzahl.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einklese-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Devices, DEFAULT_PAGES, PAGE_PACE, MAX_ON_PAGES, BATCH_MAX } = await import('./eink/devices.js');
const { withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES } = await import('./eink/pages.js');
const { subCount, subModel, subSvg, SUB_PAGES, SUB_MAX } = await import('./eink/subpages.js');
const { QR_HASH, rememberBase, setViewPrefs, viewPrefs } = await import('./eink/livepages.js');
const { rasterize, W } = await import('./eink/render.js');
const { moodWord, trendWord } = await import('./popvoice.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const NEW = ['zeitung', 'steckbrief', 'politik', 'konjunktur'];

async function setup({ holdings = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einklese-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), sendTo: () => {} });
  const p = (await g.register({ name: 'Leserin', password: 'geheim123' })).player;
  const npc = g.listed().filter((s) => s.kind === 'stock' && !s.firm && s.fund && s.strat?.kind);
  if (holdings) {
    p.positions = { [npc[0].symbol]: { qty: 10, avgCost: npc[0].last } };
    p.watch = npc.slice(1, 4).map((s) => s.symbol);
  }
  rememberBase(p.id, 'https://wibosim.example.org');
  return { g, p, npc };
}
const model = (g, p, id, now = Date.now()) => withNotes(g, p, id, { now, index: 1, count: 4, battery: 80 });
/** Text eines SVG ohne Auszeichnung (Entities aufgelöst) */
const text = (svg) => svg.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
/** nichts zwischen Inhalt und Fußzeile (y 727…749) links neben dem QR-Code */
function assertNoOverflow(svg, what) {
  const px = rasterize(svg);
  for (let y = 727; y < 749; y++) for (let x = 0; x < 380; x++) if (px[y * W + x] !== 3) assert.fail(`${what}: Inhalt bei x=${x}, y=${y}`);
}
const subs = (g, p, m) => Array.from({ length: subCount(p, m) }, (_, i) => subModel(g, p, m, i + 1, { now: Date.now(), index: 1, count: 4 }));

test('Seitenliste: vier neue Seiten zuschaltbar, ab Werk aus, Takt, QR-Ziel, Unterseiten für Zeitung und Steckbrief', () => {
  for (const id of NEW) {
    assert.ok(PAGE_IDS.includes(id), id);
    assert.ok(OPTIONAL_PAGES.includes(id), `${id} zuschaltbar`);
    assert.ok(!DEFAULT_PAGES.includes(id), `${id} nicht ab Werk`);
    assert.ok(PAGE_PACE[id], `${id} mit Takt`);
    assert.ok(QR_HASH[id], `${id} mit QR-Ziel`);
  }
  assert.equal(SUB_PAGES.zeitung.def, true);
  assert.equal(SUB_PAGES.steckbrief.def, true);
});

test('Zeitung: ohne Ausgabe Hinweis; mit Ausgaben Titelseite, Inhaltsverzeichnis und Zeitungsseiten als Unterseiten', async () => {
  const { g, p } = await setup();
  g.press.issues.length = 0;
  let m = model(g, p, 'zeitung');
  assert.equal(m.data.empty, true);
  assert.equal(subCount(p, m), 0);
  assert.match(text(pageSvg(m, '10:00')), /Noch keine Ausgabe erschienen/);
  g.press.publish({ kind: 'vorab' });
  g.press.publish({ kind: 'firmen' });
  m = model(g, p, 'zeitung');
  const d = m.data;
  assert.equal(d.name, 'Die Schlussglocke');
  assert.ok(d.toc.length >= 3, 'Artikel der Tagesausgabe im Inhaltsverzeichnis');
  assert.ok(d.toc.every((x) => x.page >= 2), 'Seitenzahlen ab 2 (Titelseite = 1)');
  assert.ok(d.fw && d.fw.toc.length >= 1, 'Firmen der Woche im Inhaltsverzeichnis');
  const svg = pageSvg(m, '10:00');
  const t = text(svg);
  assert.match(t, /Die Schlussglocke/);
  assert.match(t, /IN DIESER AUSGABE/);
  assert.match(t, /FIRMEN DER WOCHE/);
  assert.match(t, /S\. 2/);
  assertNoOverflow(svg, 'Titelseite');
  // Unterseiten: Zeitungsseiten mit Kopf der Ausgabe, „Seite k von n“
  const n = subCount(p, m);
  assert.ok(n >= 2 && n <= SUB_MAX, `Zeitungsseiten ${n}`);
  const pages = subs(g, p, m);
  pages.forEach((sm, i) => {
    assert.equal(sm.data.own, 'zeitung');
    const ss = subSvg(sm, '10:00', pageSvg);
    assert.match(text(ss), new RegExp(`Seite ${i + 2} von ${n + 1}`));
    assertNoOverflow(ss, `Zeitungsseite ${i + 2}`);
  });
  assert.match(pages.map((sm) => text(subSvg(sm, '10:00', pageSvg))).join(' '), /FIRMEN DER WOCHE/, 'Sonntagsausgabe auf den hinteren Seiten');
  // stabil: gleiche Ausgabe → gleiches Modell
  assert.deepEqual(model(g, p, 'zeitung', Date.now() + 30_000).data, d);
});

test('Zeitung: lange Artikel laufen über mehrere Seiten, nach fünf Seiten Hinweis aufs Spiel; ohne Unterseiten Hinweis', async () => {
  const { g, p } = await setup();
  g.press.issues.length = 0;
  g.press.publish({ kind: 'vorab' });
  const x = g.press.issues[0];
  const long = Array.from({ length: 40 }, (_, i) => `Satz ${i + 1} über die Lage an der Börse von Wiborien mit vielen Einzelheiten.`).join(' ');
  x.market = { title: 'Marktbericht', text: long, by: 'vorlage' };
  x.politics = { title: 'Aus dem Parlament', text: long, by: 'vorlage' };
  x.comment = { title: 'Langer Kommentar', text: long, by: 'vorlage' };
  const m = model(g, p, 'zeitung');
  assert.equal(subCount(p, m), SUB_MAX, 'höchstens fünf Zeitungsseiten');
  const all = subs(g, p, m).map((sm) => text(subSvg(sm, '10:00', pageSvg)));
  assert.match(all.join(' '), /\(FORTSETZUNG\)/, 'Artikel geht auf der nächsten Seite weiter');
  assert.match(all.at(-1), /Weiter im Spiel/, 'Rest im Spiel');
  assert.ok(m.data.toc.some((t) => t.page === null), 'nicht mehr passende Artikel: „im Spiel“');
  assert.match(text(pageSvg(m, '10:00')), /im Spiel/);
  // Unterseiten im Spiel ausgeschaltet: keine Seitenzahlen, Hinweis
  p.eink = { ...(p.eink ?? {}), subs: { zeitung: false } };
  const off = model(g, p, 'zeitung');
  assert.equal(subCount(p, off), 0);
  assert.match(text(pageSvg(off, '10:00')), /Unterseiten für „Zeitung“ im Spiel einschalten/);
});

test('Steckbrief: reihum Depot und Merkliste (Unterseiten), gewähltes Kürzel, Nicht-Firma und leerer Zustand', async () => {
  const { g, p, npc } = await setup();
  const m = model(g, p, 'steckbrief');
  const d = m.data;
  assert.equal(d.mode, 'auto');
  assert.equal(d.card.sym, npc[0].symbol, 'Depot zuerst');
  assert.equal(d.mark, 'Depot');
  assert.equal(d.of, 4);
  assert.deepEqual(d.subs.map((x) => x.sym), p.watch, 'Merkliste als Unterseiten');
  assert.ok(d.card.phase && d.card.strategy && d.card.ceo?.name, 'Phase, Strategie, Vorstand');
  assert.equal(m.foot.qr, `https://wibosim.example.org/#firma/${npc[0].symbol}`);
  const svg = pageSvg(m, '10:00');
  const t = text(svg);
  for (const w of ['FIRMEN-STECKBRIEF', 'PHASE', 'STRATEGIE', 'VORSTAND', 'UMBAU', 'AKTIVIST', 'PROGNOSE', 'TERMINE', npc[0].symbol]) assert.ok(t.includes(w), w);
  assert.match(t, /Wert 1 von 4/, 'Stelle in der Reihe in der Kopfzeile');
  assert.match(t, /Depot/);
  assert.equal(t.split(npc[0].symbol).length - 1, 1, 'Kürzel nur einmal (nicht zusätzlich in der Kopfzeile)');
  assertNoOverflow(svg, 'Steckbrief');
  const ss = subs(g, p, m);
  assert.equal(ss.length, 3);
  assert.equal(ss[1].data.card.sym, p.watch[1]);
  assert.match(text(subSvg(ss[1], '10:00', pageSvg)), new RegExp(`Wert 3 von 4.*Merkliste`));
  // gewähltes Kürzel: nur dieser Wert, keine Unterseiten
  setViewPrefs(g, p, { card: npc[5].symbol });
  assert.equal(viewPrefs(p).card, npc[5].symbol);
  const one = model(g, p, 'steckbrief');
  assert.equal(one.data.card.sym, npc[5].symbol);
  assert.equal(subCount(p, one), 0);
  assert.throws(() => setViewPrefs(g, p, { card: 'GIBTSNICHT' }), /Unbekanntes Kürzel/);
  // Rohstoff: kein Steckbrief, Hinweis
  setViewPrefs(g, p, { card: 'GOLD' });
  const gold = model(g, p, 'steckbrief');
  assert.equal(gold.data.card.missing, 'art');
  assert.match(text(pageSvg(gold, '10:00')), /keine Aktie/);
  // reihum ohne Werte
  setViewPrefs(g, p, { card: 'auto' });
  p.positions = {}; p.watch = [];
  const empty = model(g, p, 'steckbrief');
  assert.equal(empty.data.empty, true);
  assert.match(text(pageSvg(empty, '10:00')), /Keine Computerfirma im Depot oder auf der Merkliste/);
});

test('Politik & Volk: Regierung, Umfrage als Balken, Wahl mit Datum, Stimmung mit moodWord/trendWord, Reportage', async () => {
  const { g, p } = await setup();
  let m = model(g, p, 'politik');
  assert.ok(m.data.gov?.parties.length >= 1, 'Koalition');
  assert.equal(m.data.polls.label, 'Prognose', 'ohne Umfrage die Prognose');
  assert.ok(m.data.dates.some((x) => x.tag === 'Wahl'), 'Parlamentswahl mit Datum');
  assert.ok(m.data.dates.every((x) => /^\S\S \d+\.\d+\. \d\d:\d\d$/.test(x.when)), 'Datum ohne Countdown');
  const grp = m.data.mood.groups[0];
  assert.equal(grp.word, moodWord(grp.mood));
  assert.equal(grp.trend, trendWord(0));
  // veröffentlichte Umfrage und Reportage der Woche
  const shares = Object.fromEntries(g.gov.allParties().map((x, i) => [x.id, [0.3, 0.25, 0.2, 0.12, 0.08][i] ?? 0.02]));
  g.gov.polls.unshift({ ts: Date.now(), day: g.day, institute: 'Institut Nordlicht', shares });
  g.pop.voice.week = { id: 'x', day: g.day, ts: Date.now(), title: 'Stimmungsbericht der Woche', text: 'Ruhige Woche im Land.', by: 'vorlage', groups: [],
    reportage: { title: 'Stimmung in Wiborien', lines: [{ group: 'arbeit', who: 'Mira Lindqvist, Schichtleiterin aus Talheim', text: 'In Talheim trifft man Mira Lindqvist bei der Frühschicht. Sie sieht die Lage gemischt.' }], by: 'vorlage' } };
  m = model(g, p, 'politik');
  assert.match(m.data.polls.label, /^Umfrage Institut Nordlicht/);
  assert.equal(m.data.polls.rows[0].pct, 30);
  const svg = pageSvg(m, '10:00');
  const t = text(svg);
  for (const w of ['REGIERUNG', 'ABSTIMMUNGEN & WAHLEN', 'STIMMUNG IM VOLK', 'STIMMUNG IN WIBORIEN', 'Mira Lindqvist', '30,0 %', 'Hürde']) assert.ok(t.includes(w), w);
  assertNoOverflow(svg, 'Politik');
  // ohne anstehende Termine: Hinweis
  g.gov.election.done = true;
  const quiet = model(g, p, 'politik');
  if (!quiet.data.dates.length) assert.match(text(pageSvg(quiet, '10:00')), /Keine Abstimmung und keine Wahl angesetzt/);
});

test('Konjunktur & Energie: Leitzins mit Sitzung, Kacheln, Strom/Gas als Wochenlinie, Rohstoffe; ohne Stromdaten Hinweis', async () => {
  const { g, p } = await setup();
  let m = model(g, p, 'konjunktur');
  const d = m.data;
  assert.equal(d.cb.rate, g.econ.macro.rate);
  assert.ok(d.cb.next, 'nächste Sitzung mit Datum');
  assert.deepEqual(d.assets.map((a) => a.sym), ['OEL', 'GAS', 'GOLD', 'WEIZ']);
  assert.equal(d.power, null);
  let t = text(pageSvg(m, '10:00'));
  for (const w of ['LEITZINS', 'INFLATION', 'WACHSTUM', 'ENERGIE', 'ROHSTOFFE', 'OEL', 'WEIZ', 'Keine aktuellen Stromdaten', 'Nächste ']) assert.ok(t.includes(w), w);
  // Stromdaten (Tagesmittel) und letzte Zinsentscheidung
  const pv = g.energy.publicView.bind(g.energy);
  g.energy.publicView = () => ({ ...pv(), power: { price: { now: 92.4, dev: 0.12 }, days: [80, 85, 90, 101, 95, 88, 92].map((price, i) => ({ date: `2026-12-0${i + 1}`, price })) } });
  g.econ.lastDecision = { ts: Date.now(), decision: 0.25, expected: 0.1, votes: [1, 1, 0], rate: 2.75 };
  m = model(g, p, 'konjunktur');
  assert.deepEqual(m.data.power.line, [80, 85, 90, 101, 95, 88, 92]);
  assert.equal(m.data.power.dev, 12);
  assert.equal(m.data.cb.last.text, '+25 Bp.');
  const svg = pageSvg(m, '10:00');
  t = text(svg);
  assert.match(t, /92,4/);
  assert.match(t, /\+12 % zum Normal/);
  assert.match(t, /Zuletzt \+25 Bp\./);
  assert.match(svg, /<polyline/);
  assertNoOverflow(svg, 'Konjunktur');
  // stabil
  assert.deepEqual(model(g, p, 'konjunktur', Date.now() + 20_000).data, m.data);
});

test('Seitenzahl: höchstens MAX_ON_PAGES gleichzeitig; längere ältere Auswahl bleibt ordnbar; Unterseiten nur auf Plätzen 1…12', async () => {
  const { g, p } = await setup();
  const dv = new Devices({ game: g, firmware: { info: () => null }, now: () => Date.now() });
  assert.equal(MAX_ON_PAGES, 20);
  assert.ok(PAGE_IDS.length > MAX_ON_PAGES, 'mehr Seiten, als gleichzeitig gehen');
  assert.throws(() => dv.setPrefs(p, { pages: PAGE_IDS.slice(0, MAX_ON_PAGES + 1) }), /Höchstens 20 Seiten gleichzeitig/);
  assert.equal(dv.setPrefs(p, { pages: PAGE_IDS.slice(0, MAX_ON_PAGES) }).pages.length, MAX_ON_PAGES);
  // ältere Auswahl mit mehr Seiten: umordnen und verkleinern geht
  p.eink.pages = PAGE_IDS.slice(0, MAX_ON_PAGES + 2);
  const longer = [...p.eink.pages].reverse();
  assert.equal(dv.setPrefs(p, { pages: longer }).pages.length, MAX_ON_PAGES + 2);
  assert.equal(dv.setPrefs(p, { pages: longer.slice(1) }).pages.length, MAX_ON_PAGES + 1);
  // Gerät ab 1.4.0: Zeitung auf Platz 13 hat keine Unterseiten, auf Platz 2 schon
  g.press.publish({ kind: 'vorab' });
  const a = dv.start({ model: 'X3', fw: '1.4.0' });
  dv.pair(p, a.code);
  const { key } = dv.poll(a.id, a.secret);
  const d = dv.verify(key).device;
  dv.report(d, { battery: '80', fw: '1.4.0' });
  dv.setPrefs(p, { night: 'aus' });
  setViewPrefs(g, p, { skip: false });   // feste Plätze: leere Seiten nicht überspringen
  const rest = PAGE_IDS.filter((x) => x !== 'zeitung' && x !== 'battle' && x !== 'woche' && x !== 'chef' && x !== 'abendhandel').slice(0, BATCH_MAX);
  dv.setPrefs(p, { pages: [...rest, 'zeitung'] });
  const far = dv.frame(d, p, { page: BATCH_MAX + 1, fmt: 'bw' });
  assert.equal(far.pageId, 'zeitung');
  assert.equal(far.subs, 0, 'hinter dem Zwischenspeicher keine Unterseiten');
  dv.setPrefs(p, { pages: ['markt', 'zeitung'] });
  const near = dv.frame(d, p, { page: 2, fmt: 'bw' });
  assert.equal(near.pageId, 'zeitung');
  assert.ok(near.subs >= 1, 'vorn mit Unterseiten');
  assert.equal(dv.frame(d, p, { page: 2, sub: 1, fmt: 'bw' }).sub, 1);
});
