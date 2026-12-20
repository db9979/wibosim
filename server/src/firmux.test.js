// „Meine Firma“ (Umbau): Zahlen, denen man trauen kann – festgeschriebene Quartalsergebnisse, Geldfluss der Kasse,
// „Jetzt entscheiden“, „Zuletzt passiert“, Coach ohne falsches „Alles im Plan“, schlanke Ansicht mit Prüfsumme,
// Gründung nur als AG/SE mit wählbarem Hauptstandort, Ausschreibungen mit Wertung, Vorstandsbrief mit Einmaleffekten,
// Insiderereignisse passend zur Firma, Hauptversammlung mit Vorlauf und Porträt nur aus Spieldaten.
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
const A = await import('./firmai.js');
const X = await import('./firmmarket.js');
const G = await import('./firmgov.js');
const { firmActions, liteView, viewRev } = await import('./firm.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmux-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Birkholz', 'Eschenrode'];
async function startup(g, o = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Chef${n}${no}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector: 'tech', ...o });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}

test('Quartalsergebnis bleibt nach einer Kapitalmaßnahme gleich (festgeschrieben, nicht Gewinn je Aktie × neue Aktien)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  toReport(g, pf); toReport(g, pf);
  const before = g.firm.view(p).firm.quarters.map((q) => q.op);
  assert.ok(before.length >= 2);
  assert.ok(before.every(Number.isFinite));
  const q0 = s.fund.quarters.at(-1);
  assert.equal(q0.op, before.at(-1), 'q.op beim Bericht gesetzt');
  // Mitgründer steigt ein: mehr Aktien, Gewinn je Aktie früherer Quartale bleibt – das Ergebnis in € auch
  const n0 = s.shares;
  g.firm.topUp(p, { amount: 5_000 });
  assert.ok(s.shares > n0, 'neue Aktien durch Nachschuss');
  const after = g.firm.view(p).firm.quarters.map((q) => q.op);
  assert.deepEqual(after, before, 'alte Quartale ändern sich nicht');
  // ältere Stände ohne q.op: mit den Aktien vor dem Börsengang rechnen
  const q = { eps: 2, day: 5 };
  assert.equal(g.firm.quarterOp({ ipoDay: 10, ipo: { offered: 100 } }, { shares: 1100 }, q), 2000);
  assert.equal(g.firm.quarterOp({}, { shares: 1100 }, { ...q, op: 77 }), 77);
});

test('Geldfluss der Kasse: Einlage und Buchungen gemerkt, beim Bericht abgeschlossen (Rest = Verschuldungsziel)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  assert.ok(pf.cashFlow && Number.isFinite(pf.cashFlow.start), 'Anfangsstand bei der Gründung');
  toReport(g, pf);
  g.firm.brand(p, { ads: 'viel' });
  g.firm.hedge(p, { inst: 'gas', side: 'long', frac: 0.5, quarters: 2 });
  const v = g.firm.view(p).firm.info.cash;
  assert.ok(Number.isFinite(v.now));
  assert.ok(v.rows.some((r) => r.k === 'absicherung' && r.v < 0), 'Gebühr der Absicherung im laufenden Geldfluss');
  toReport(g, pf);
  const c = pf.bridge.hist[0].cash;
  assert.ok(c, 'Geldfluss am Bericht');
  const sum = c.op + c.rows.reduce((a, r) => a + r.v, 0) + c.rest;
  assert.equal(sum, c.to - c.from, 'Summe der Teile = Veränderung der Kasse');
  // neues Quartal beginnt ohne die Posten des alten (ein Zufallsereignis kann im selben Takt schon neu buchen)
  assert.ok(!('absicherung' in pf.cashFlow.items) && !('werbung' in pf.cashFlow.items), 'neues Quartal beginnt ohne alte Posten');
});

test('Jetzt entscheiden und Coach: Krise und offene Vorstandssitzung erscheinen, „Alles im Plan“ nur ohne offene Punkte', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  toReport(g, pf);
  assert.ok(g.firm.boardOpen(pf));
  let t = I.todo(g.firm, pf, s, p);
  assert.ok(t.some((x) => x.id === 'board' && x.area === 'vorstand'));
  let c = I.coach(g.firm, pf, s, t);
  assert.ok(!c.some((x) => x.id === 'calm'), 'kein „Alles im Plan“ bei offener Sitzung');
  pf.crisis = { id: 'k1', kind: Object.keys((await import('./firmrules.js')).CRISES)[0], day: g.day, due: g.day + 3 };
  t = I.todo(g.firm, pf, s, p);
  assert.equal(t[0].level, 'warn');
  assert.equal(t[0].area, 'geschaeft/lage');
  assert.equal(t[0].due, g.day + 3);
  pf.crisis = null;
  // gescheitertes Projekt und Rüge der Aufsicht kennt der Coach
  pf.projDone = [{ name: 'Nordwind', day: g.day, how: 'gescheitert', spent: 300_000, stage: 1, kind: 'std' }];
  pf.notices = [{ day: g.day, kind: 'late', text: 'Gewinnwarnung zu spät', fine: 0 }];
  c = I.coach(g.firm, pf, s, []);
  assert.ok(c.some((x) => x.id === 'failed-Nordwind'));
  assert.ok(c.some((x) => x.id === 'rebuke' && x.level === 'warn'));
  // Ansicht liefert todo, recent und cash
  const info = g.firm.view(p).firm.info;
  assert.ok(Array.isArray(info.todo) && Array.isArray(info.recent) && info.cash);
});

test('Zuletzt passiert: Meldungen mit Tonlage und Bereich, Sprungziel in der Benachrichtigung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  g.firm.tell(pf, 'Projekt Nordwind gescheitert', 'Stufe nicht bestanden.');
  g.firm.tell(pf, 'Zuschlag: Brückenbau', 'Gewonnen.');
  assert.equal(pf.recent[0].tone, 'good');
  assert.equal(pf.recent[0].area, 'geschaeft/lage');
  assert.equal(pf.recent[1].tone, 'bad');
  assert.equal(pf.recent[1].area, 'geschaeft/projekte');
  assert.equal(I.areaOf('Hauptversammlung X angesetzt'), 'vorstand/hv');
  assert.equal(I.areaOf('Streik bei X'), 'personal/belegschaft');
  const n = (g.inbox?.list?.(p.id) ?? p.inbox ?? []).find?.((x) => /Zuschlag/.test(x.title));
  if (n) assert.equal(n.action?.area, 'geschaeft/lage');
});

test('Schlanke Ansicht: ohne Kataloge, mit Prüfsumme; unverändert nur {same}; Kataloge als eigene Abfrage', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p } = await startup(g);
  const acts = firmActions(g, (x) => x);
  const full = acts.firmView(p, {}).firm;
  assert.ok(full.catalog && full.ctlCatalog && full.hqs);
  const lite = acts.firmView(p, { lite: true }).firm;
  assert.equal(lite.catalog, undefined);
  assert.equal(lite.ctlCatalog, undefined);
  assert.equal(lite.sectors, undefined, 'mit Firma keine Branchenliste');
  assert.ok(lite.rev && lite.firm);
  assert.ok(JSON.stringify(lite).length < JSON.stringify(full).length * 0.8);
  const same = acts.firmView(p, { lite: true, rev: lite.rev }).firm;
  assert.deepEqual(same, { same: true, rev: lite.rev });
  const cat = acts.firmCatalog(p, {}).firmCatalog;
  assert.ok(cat.catalog && cat.ctlCatalog && cat.rev);
  assert.deepEqual(cat.legalForms, ['AG', 'SE']);
  assert.equal(viewRev({ a: 1 }), viewRev({ a: 1 }));
  assert.notEqual(viewRev({ a: 1 }), viewRev({ a: 2 }));
  assert.equal(liteView({ day: 3, x: 1 }).day, 3);
  // Rangliste (Aufgaben & Ligen → Unternehmer) bringt die Liste der Spielerfirmen mit
  const rk = acts.firmRanking(p, {}).firmRanking;
  assert.ok(Array.isArray(rk.rows) && rk.firms.some((x) => x.founder === p.name && x.status === 'startup'));
});

test('Gründung: nur AG oder SE, Hauptstandort wählbar', async () => {
  const g = new Game({ store: new Store(dir()) });
  const p = await player(g, 'Formfrage');
  assert.throws(() => g.firm.found(p, { ...FOUND, name: 'Formfrage Werke', sector: 'tech', legal: 'Holding AG' }), /AG oder SE/);
  const R = await import('./firmrules.js');
  const region = Object.keys(R.REGIONS).at(-1);
  assert.throws(() => g.firm.found(p, { ...FOUND, name: 'Formfrage Werke', sector: 'tech', region: 'nirgendwo' }), /Hauptstandort/);
  g.firm.found(p, { ...FOUND, name: 'Formfrage Werke', sector: 'tech', legal: 'SE', region });
  const pf = g.firm.firmOf(p.id);
  const v = g.firm.view(p).firm;
  assert.equal(pf.sites.find((x) => x.main).region, region);
  assert.ok(v.ctl.sites.some((x) => x.region === region || x.id === region || x.label === R.REGIONS[region].label));
});

test('Ausschreibung: Verlierer erfahren Wertung, Platz und Abstand – die niedrigste Wertung gewinnt', () => {
  const a = { score: 1.05, name: 'A' }, b = { score: 1.12, name: 'B' };
  const t1 = X.scoreText(a, [a, b]);
  assert.match(t1, /Platz 1 von 2/);
  assert.match(t1, /niedrigste Wertung gewinnt/);
  const t2 = X.scoreText(b, [a, b]);
  assert.match(t2, /Platz 2 von 2/);
  assert.match(t2, /Abstand zum Gewinner 0,07/);
});

test('Vorstandsbrief: erst die Einmaleffekte des Quartals, ein weggefallener Einmaleffekt „entfiel“; kleine Beträge in Tsd. €', () => {
  const pf = { name: 'Kiesel Werke' };
  const b = { label: 'Q2/1', prevLabel: 'Q1/1', from: 900_000, to: 1_000_000, op: 1_300_000, prevOp: 1_300_000, special: -300_000,
    bk: { projekte: -300_000, energie: -20_000 }, prevBk: { standorte: -400_000 },
    rows: [{ k: 'standorte', label: 'Standorte', v: 400_000 }, { k: 'projekte', label: 'Projekte', v: -300_000 }] };
  const t = A.letterTpl(pf, b);
  assert.match(t, /Einmalig wirkten in diesem Quartal: Projekte −0,3 Mio\. €, Energie und Dollar −20 Tsd\. €/);
  assert.match(t, /entfiel die Belastung aus Standorte/);
  assert.ok(!/größten Beitrag/.test(t), 'kein „größter Beitrag“ durch weggefallene Einmalkosten');
  assert.equal(A.amt(20_000), '20 Tsd. €');
  assert.equal(A.amt(400), 'kaum etwas');
});

test('Insiderereignis „Produkt früher marktreif“ nur mit laufendem Projekt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g);
  pf.status = 'listed'; pf.projects = [];
  settings.game.firmInsideEvents = true;
  const orig = Math.random;
  try {
    // erste Zufallszahl: Ereignis tritt ein; zweite: Art = produkt (Index 1 von 5); dritte: Größe
    const seq = [0, 0.25, 0.5];
    let i = 0;
    Math.random = () => seq[i++ % seq.length];
    s.fund.nextEarningsDay = g.day + 10;
    G.insiderDay(g.firm, pf, s);
  } finally { Math.random = orig; settings.game.firmInsideEvents = false; pf.status = 'startup'; }
  assert.equal(pf.inside.at(-1).kind, 'grossauftrag');
});

test('Hauptversammlung einer Spielerfirma: Termin mit Vorlauf, frühestens ein Quartal nach der Erstnotiz', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf } = await startup(g);
  pf.status = 'listed'; pf.ipoDay = g.day;
  const s = { firm: pf.id, symbol: pf.symbol };
  assert.equal(g.firm.agmReady(s), false);
  const qd = settings.game.quarterDays ?? 21;
  assert.ok(pf.agmDue >= g.day + qd, 'nicht direkt nach der Erstnotiz');
  assert.ok(pf.recent.some((r) => /angesetzt/.test(r.title)), 'Gründergruppe erfährt den Termin');
  const due = pf.agmDue;
  g.day = due;
  assert.equal(g.firm.agmReady(s), true);
  assert.equal(pf.agmDue, due, 'Termin bleibt in der Saison');
  assert.equal(g.firm.agmReady({ symbol: 'XYZ' }), true, 'fremde Aktien sind immer bereit');
  pf.status = 'startup';
});

test('Porträt einer Spielerfirma: keine erfundenen Produkte, Meilensteine und Beschäftigte aus dem Spielstand', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g);
  const f = g.firm.storyFacts(pf.symbol);
  // Produkte nur aus dem Spielstand: die Startprodukte der Gründung (firmdepth.starters), nichts Erfundenes
  const live = pf.products.map((x) => (x.desc ? `${x.name} – ${x.desc}` : x.name));
  assert.ok(live.length >= 2 && live.length <= 3);
  assert.deepEqual(f.products, live);
  assert.match(f.milestones[0].text, /Gründung in Kutterbrück/);
  assert.equal(f.employees, s.employees);
  const st = g.story?.view?.(pf.symbol);
  if (st) {
    assert.deepEqual(st.products, live);
    assert.ok(!/Einführung der Marke/.test(JSON.stringify(st.milestones)));
    const m = /rund ([\d.]+) (Menschen|Beschäftigte)/i.exec(st.founding ?? '');
    if (m) assert.equal(m[1], Math.round(s.employees).toLocaleString('de-DE'));
  }
});
