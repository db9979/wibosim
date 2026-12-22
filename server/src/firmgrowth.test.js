// Spielerfirmen: Wachstum über Saisons (firmgrowth.js) – Langzeitprojekte über die Saisongrenze, Firmenstufen,
// WIBO-10-Aufnahme nach Regeln (Index stetig, ETF kauft nach) und Saisonthemen (angekündigt, gedeckelt).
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
const { INDEX_SYMBOLS, SECTORS } = await import('./world.js');
const { PROFILE } = await import('./ipo.js');
const { restoreW10 } = await import('./indices.js');
const C = await import('./firmops.js');
const P = await import('./firmplay.js');
const GR = await import('./firmgrowth.js');
const { neighbors } = await import('./firmmodel.js');
const { firmStage } = await import('./geo.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmCrisisRate: 0, firmAbroadTariff: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmgrowth-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental'];
let nameNo = 0;
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[nameNo++ % NAMES.length];
  const p = await player(g, `Chef${n}${nameNo}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
async function listed(g, { sector = 'tech' } = {}) {
  const { p, pf } = await startup(g, { sector });
  const other = await player(g, `Anleger${nameNo}`);
  day(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  return { p, other, pf, s: g.stocks.get(pf.symbol) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}
const bigBudget = (F, pf, s) => { const b = P.budget(F, pf, s); b.limit = Math.max(b.limit, 50 * C.qE(s)); b.used = 0; };
/** Saisonwechsel wie in game/day.js endSeason, nur der Firmenteil (Nummer weiter, dann firm.onSeason) */
const nextSeason = (g) => { g.season = { ...g.season, n: g.season.n + 1, startedAt: Date.now(), endsAt: Date.now() + 30 * 86_400_000 }; g.firm.onSeason(); };
const rel = (a, b) => Math.abs(a / b - 1);

test('Langzeitprojekt: Kosten jetzt, Fortschritt je Quartal, Teilwert unterwegs, Wirkung ab Fertigstellung, nicht abkürzbar', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.firmThemeBoost = 0;   // Rückenwind des Saisonthemas hier heraushalten
  settings.game.firmLongDelay = 0;    // ohne Verzögerung: genau need Quartale
  try {
    const { p, pf, s } = await startup(g);
    const F = g.firm;
    assert.throws(() => GR.act(F, p, { op: 'start', kind: 'forschung' }), /Erst ab Stufe Mittelstand/);
    GR.ensure(pf).tier = 1; pf.growth.since[1] = g.season.n;
    bigBudget(F, pf, s);
    const eq0 = s.fund.bs.eq;
    GR.act(F, p, { op: 'start', kind: 'forschung' });
    const y = pf.growth.long[0];
    assert.equal(y.status, 'laeuft');
    assert.ok(y.cost > 0 && s.fund.bs.eq < eq0, 'Startkosten aus der Firmenkasse');
    // nur eines gleichzeitig im Mittelstand, kein zweites derselben Art
    assert.throws(() => GR.act(F, p, { op: 'start', kind: 'werk' }), /Höchstens 1 Langzeitprojekt/);
    // nicht abkürzbar: keine Aktion zum Beschleunigen oder für mehr Budget
    assert.throws(() => GR.act(F, p, { op: 'accel', id: y.id }), /Unbekannte Aktion/);
    assert.throws(() => GR.act(F, p, { op: 'budget', id: y.id }), /Unbekannte Aktion/);
    // Zeitleiste in „Projekte“ (firmops.view)
    const tl = C.view(F, pf).long;
    assert.equal(tl.list.length, 1);
    assert.deepEqual(tl.list[0].steps, ['now', 'open', 'open']);
    // drei Quartalsberichte (der erste im Startquartal zählt nicht, falls er noch im selben Berichtszeitraum liegt);
    // unterwegs preist der Markt schon einen Teil der Wirkung ein (BALANCING 36: GR.LONG_PRE)
    const L = GR.LONG.forschung;
    for (let i = 0; i < 6 && y.prog < 1; i++) toReport(g, pf);
    assert.equal(y.prog, 1);
    assert.ok(y.kPre > 0 && pf.growth.k > 0 && pf.growth.k < L.k * GR.LONG_PRE, 'Teilwert nach dem ersten Fortschritt');
    assert.throws(() => GR.act(F, p, { op: 'start', kind: 'werk' }), /Höchstens 1/);
    for (let i = 0; i < 6 && pf.growth.long.length; i++) toReport(g, pf);
    // fertig: sofort in Betrieb (ab dem Quartal nach der Fertigstellung), Gesamtwirkung wie vorher
    assert.equal(pf.growth.long.length, 0);
    assert.equal(pf.growth.done[0].status, 'aktiv');
    assert.equal(pf.growth.done[0].prog, 3);
    assert.ok(pf.growth.done[0].spent > pf.growth.done[0].cost, 'laufende Kosten je Quartal');
    assert.ok(Math.abs(pf.growth.k - L.k) < 2e-3, `Gewinnniveau gesamt ${pf.growth.k} statt ${L.k}`);
    assert.ok(Math.abs(GR.gAdd(pf) - L.g) < 1e-9, 'Wachstum dauerhaft höher');
    // Wirkung bleibt bei Saisonwechseln (kein doppeltes Anrechnen)
    const k1 = pf.growth.k, cons1 = s.fund.consensus;
    nextSeason(g);
    assert.equal(pf.growth.k, k1);
    assert.ok(rel(s.fund.consensus, cons1) < 0.2, 'kein Sprung zum Saisonwechsel');
    nextSeason(g);
    assert.equal(pf.growth.k, k1);
  } finally { settings.game.firmThemeBoost = 2; settings.game.firmLongDelay = 1; }
});

test('Langzeitprojekt: Verzögerung je Quartal, Deckel, Auslandsniederlassung über die Höchstzahl', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.firmLongDelay = 3;   // 60–90 % Verzögerung je Quartal
  try {
    const { p, pf, s } = await listed(g);
    const F = g.firm;
    GR.ensure(pf).tier = 2; pf.growth.since[2] = g.season.n;
    bigBudget(F, pf, s);
    // Deckel erreicht → nichts mehr, was aufs Gewinnniveau wirkt
    pf.growth.k = 0.25;
    assert.match(GR.whyNot(F, pf, s, 'werk')[0], /Deckel/);
    pf.growth.k = 0;
    GR.act(F, p, { op: 'start', kind: 'werk' });
    GR.act(F, p, { op: 'start', kind: 'ausland', country: 'nordmark' });
    assert.equal(pf.growth.long.length, 2, 'Konzern: zwei gleichzeitig');
    assert.throws(() => GR.act(F, p, { op: 'start', kind: 'forschung' }), /Höchstens 2/);
    for (let i = 0; i < 4; i++) toReport(g, pf);
    const w = pf.growth.long.find((y) => y.kind === 'werk');
    assert.ok(w.delays > 0, 'Verzögerungen kommen vor');
    assert.equal(w.prog + w.delays, Math.max(0, pf.reports - w.rep), 'je Bericht entweder Fortschritt oder Verzögerung');
    // Auslandsniederlassung fertig → zusätzlicher Markt auch über der Höchstzahl
    settings.game.firmLongDelay = 0;
    for (let i = 0; i < 8 && pf.growth.long.some((y) => y.kind === 'ausland' && y.status === 'laeuft'); i++) toReport(g, pf);
    pf.abroad.markets.push({ id: 'valdoria', day: g.day, r: pf.reports, stage: 2, q: 1, applied: 0, ref: 1, hedge: null, tariffK: 0, cost: 0, fxSum: 0 });
    pf.abroad.markets.push({ id: 'ostravien', day: g.day, r: pf.reports, stage: 2, q: 1, applied: 0, ref: 1, hedge: null, tariffK: 0, cost: 0, fxSum: 0 });
    nextSeason(g);
    assert.ok(pf.abroad.markets.some((m) => m.id === 'nordmark' && m.long && m.stage === 1), 'Niederlassung als dritter Markt, Anlauf ab Stufe 2');
    assert.equal(pf.abroad.markets.length, 3);
  } finally { settings.game.firmLongDelay = 1; }
});

test('Firmenstufen: Aufstieg nach Umsatz, Wert und Dauer; Konzern schaltet Projektplatz frei', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await listed(g);
  const F = g.firm;
  assert.equal(GR.ensure(pf).tier, 0);
  // erste Stufe heißt seit Paket 9 „Kleiner Mittelstand“ (Paket 8 „Kleinbetrieb“; Kennung bleibt 'startup')
  assert.equal(GR.view(F, pf).label, 'Kleiner Mittelstand');
  assert.equal(GR.TIERS[0].id, 'startup');
  // Paket 9: Bild des Firmensitzes folgt der Stufe – die übernommene, schon notierte Firma zeigt Stufe 0
  s.employees = 390;
  assert.equal(firmStage(F, pf, s), 0);
  // Mittelstand: Jahresumsatz ≥ 12 Mio. €, Wert ≥ 60 Mio. €, 4 Berichte
  for (const q of s.fund.quarters.slice(-4)) q.revenue = 5;
  pf.reports = Math.max(pf.reports, 4);
  s.last = (70e6 / s.shares);
  const projMax0 = C.view(F, pf).projMax;
  assert.ok(GR.checkTier(F, pf, s));
  assert.equal(pf.growth.tier, 1);
  assert.ok(pf.decisions.some((d) => /Mittelstand/.test(d.text)));
  assert.ok(g.news.some((n) => /steigt in den Mittelstand auf/.test(n.title)));
  assert.equal(firmStage(F, pf, s), 2, 'Mittelstand: Bild Stufe 2');
  // Konzern: notiert, Jahresumsatz ≥ 30 Mio. €, Börsenwert ≥ 150 Mio. €, zwei Saisonwechsel seit der Gründung
  for (const q of s.fund.quarters.slice(-4)) q.revenue = 9;
  s.last = 200e6 / s.shares;
  assert.ok(!GR.checkTier(F, pf, s), 'Dauer fehlt noch');
  assert.ok(GR.view(F, pf).next.checks.some((c) => c.id === 'seasons' && !c.ok));
  pf.foundedSeason = g.season.n - 2;
  assert.ok(GR.checkTier(F, pf, s));
  assert.equal(pf.growth.tier, 2);
  assert.equal(C.view(F, pf).projMax, projMax0 + 1, 'ein zusätzlicher Projektplatz');
  // Stufen 1 und 2 bleiben erreicht
  s.last = 1;
  GR.checkTier(F, pf, s);
  assert.equal(pf.growth.tier, 2);
  assert.equal(GR.view(F, pf).label, 'Konzern');
});

test('WIBO-10: Aufnahme nach Regeln (zweimal in Folge), Index stetig, ETF kauft nach; Herausnahme', async () => {
  const g = new Game({ store: new Store(dir()) });
  const before = [...INDEX_SYMBOLS];
  try {
    const { pf, s } = await listed(g);
    const F = g.firm;
    GR.ensure(pf).tier = 2; pf.growth.since[2] = g.season.n - 1;
    s.last = 500e6 / s.shares; s.prevClose = s.close = s.last;
    s.turnoverAvg = 1e6;
    assert.ok(GR.indexChecks(F, pf, s).every((c) => c.ok), 'erfüllt alle Regeln');
    const smallest = [...INDEX_SYMBOLS].map((x) => g.stocks.get(x)).sort((a, b) => a.last * a.shares - b.last * b.shares)[0];
    // erste Überprüfung: Kandidat, noch nicht im Index
    nextSeason(g);
    assert.equal(pf.growth.cand, 1);
    assert.ok(!INDEX_SYMBOLS.has(pf.symbol));
    assert.equal(GR.tierOf(F, pf), 3, 'Stufe Indexkandidat');
    const etf = g.stocks.get('EW10');
    const nav0 = g.etfs.nav(etf);
    const idx0 = g.index().value, idx10 = g.indices.value('WIBO10'), mid0 = g.indices.value('WIBOMID');
    s.instJob = null;
    // zweite Überprüfung: Aufnahme, ersetzt den kleinsten Wert
    nextSeason(g);
    assert.ok(INDEX_SYMBOLS.has(pf.symbol), 'aufgenommen');
    assert.ok(!INDEX_SYMBOLS.has(smallest.symbol), `${smallest.symbol} ersetzt`);
    assert.equal(INDEX_SYMBOLS.size, 10);
    assert.ok(rel(g.index().value, idx0) < 1e-9, 'WIBO-10 springt nicht (Basis verkettet)');
    assert.ok(rel(g.indices.value('WIBO10'), idx10) < 1e-9);
    assert.ok(rel(g.indices.value('WIBOMID'), mid0) < 1e-9, 'WIBO-Mid verkettet');
    assert.deepEqual(g.indices.st.w10.members.sort(), [...INDEX_SYMBOLS].sort(), 'Zusammensetzung gespeichert');
    assert.ok(etf.asset.basket[pf.symbol] > 0, 'Index-ETF hat die Aktie im Korb');
    assert.ok(!(etf.asset.basket[smallest.symbol] > 0), 'alter Wert raus aus dem Korb');
    assert.ok(rel(g.etfs.nav(etf), nav0) < 1e-9, 'NAV bleibt beim Umschichten');
    assert.equal(s.instJob?.side, 'buy', 'Indexfonds kaufen über das Orderbuch nach');
    assert.ok(s.instJob.total > 0);
    assert.equal(g.stocks.get(smallest.symbol).instJob?.side, 'sell');
    assert.ok(g.news.some((n) => /steigt in den WIBO-10 auf/.test(n.title)));
    assert.equal(g.indices.segOf(pf.symbol), 'large');
    // ETF-Takt hält den Korb
    g.etfs.newDay();
    assert.ok(etf.asset.basket[pf.symbol] > 0);
    // Herausnahme: Börsenwert unter 60 % der Mindestgröße → größter Wert außerhalb kehrt zurück
    s.last = 100e6 / s.shares; s.prevClose = s.close = s.last;
    const idx1 = g.index().value;
    const back = g.listed().filter((x) => x.kind === 'stock' && !INDEX_SYMBOLS.has(x.symbol) && !F.bySymbol(x.symbol)).sort((a, b) => b.last * b.shares - a.last * a.shares)[0];
    nextSeason(g);
    assert.ok(!INDEX_SYMBOLS.has(pf.symbol), 'herausgenommen');
    assert.ok(INDEX_SYMBOLS.has(back.symbol));
    assert.ok(rel(g.index().value, idx1) < 1e-9, 'stetig auch bei der Herausnahme');
    assert.equal(s.instJob?.side, 'sell');
    for (const id of ['WIBO10', 'WIBOMID', 'WIBOSMALL', 'WIBOALL']) assert.ok(g.indices.value(id) > 0);
  } finally { restoreW10({ members: before }); }
});

test('WIBO-10: ohne Plätze oder ohne zweite Überprüfung keine Aufnahme; Regeln in der Ansicht', async () => {
  const g = new Game({ store: new Store(dir()) });
  const before = [...INDEX_SYMBOLS];
  settings.game.firmIndexSlots = 0;
  try {
    const { p, pf, s } = await listed(g);
    const F = g.firm;
    GR.ensure(pf).tier = 2; pf.growth.since[2] = g.season.n - 1;
    s.last = 500e6 / s.shares; s.turnoverAvg = 1e6;
    nextSeason(g); nextSeason(g); nextSeason(g);
    assert.ok(!INDEX_SYMBOLS.has(pf.symbol));
    settings.game.firmIndexSlots = 1;
    s.turnoverAvg = 0;   // zu wenig Handel
    nextSeason(g);
    assert.equal(pf.growth.cand, 0);
    const v = F.view(p).firm.growth;
    assert.ok(v.index.checks.some((c) => c.id === 'turn' && !c.ok));
    assert.equal(v.index.need, 2);
    assert.ok(v.index.smallest?.symbol);
  } finally { settings.game.firmIndexSlots = 1; restoreW10({ members: before }); }
});

test('Saisonthema: eine Woche vorher angekündigt, gedeckelter Rückenwind, Schwerpunkt einmal je Saison', async () => {
  const g = new Game({ store: new Store(dir()) });
  const F = g.firm;
  day(g, 1);
  const st = GR.state(F);
  assert.equal(st.theme.season, g.season.n, 'Thema der laufenden Saison gesetzt');
  assert.equal(st.next, null, 'noch nicht angekündigt');
  // eine Woche vor Saisonende: Ankündigung mit Zeitungsmeldung, Termin und Kopfzeile
  g.season.endsAt = g.clock.now() + 60_000;   // Turbo: Saison 20 Minuten, Ankündigung ein Viertel davor
  day(g, 1);
  assert.equal(st.next?.season, g.season.n + 1);
  assert.notEqual(st.next.id, st.theme.id, 'nie zweimal hintereinander');
  const T = GR.THEMES[st.next.id];
  assert.ok(g.news.some((n) => n.source === 'Börsenzeitung' && n.title.includes(T.title) && /Angekündigt/.test(n.title)));
  assert.ok(g.calendar(null).items.some((i) => i.title === `Neues Saisonthema: ${T.title}`));
  assert.equal(g.marketView().season.theme.next.title, T.title);
  // Firmen: eine in der Themenbranche, eine mit Nachbarbranche als Schwerpunkt
  const sectA = T.sectors[0];
  const other = Object.keys(SECTORS).find((k) => !T.sectors.includes(k) && neighbors(k).some((x) => T.sectors.includes(x)) && PROFILE[k]);
  assert.ok(other, 'Nachbarbranche gefunden');
  const a = await startup(g, { sector: sectA });
  const b = await startup(g, { sector: other });
  bigBudget(F, b.pf, b.s);
  const nb = neighbors(other).find((x) => T.sectors.includes(x));
  assert.throws(() => GR.act(F, b.p, { op: 'focus', focus: sectA === other ? 'xx' : 'gibtsnicht' }), /Nachbarbranche/);
  const eq0 = b.s.fund.bs.eq;
  GR.act(F, b.p, { op: 'focus', focus: nb });
  assert.ok(b.s.fund.bs.eq < eq0, 'Umbau kostet');
  assert.throws(() => GR.act(F, b.p, { op: 'focus', focus: null }), /einmal je Saison/);
  const ca = a.s.fund.consensus, cb = b.s.fund.consensus;
  nextSeason(g);
  assert.equal(st.theme.id, Object.keys(GR.THEMES).find((k) => GR.THEMES[k] === T), 'angekündigtes Thema gilt');
  assert.equal(a.pf.growth.themeK, 0.02);
  assert.equal(b.pf.growth.themeK, 0.01, 'Schwerpunkt: halber Rückenwind');
  assert.ok(rel(a.s.fund.consensus, ca * 1.02) < 1e-6);
  assert.ok(rel(b.s.fund.consensus, cb * 1.01) < 1e-6);
  assert.equal(GR.publicView(F, a.pf).fit, 1, 'passt zum Saisonthema');
  // Branchenstimmung: Rückenwind bis zum Deckel, nie darüber, nie nach unten
  const m = g.macro.sectorMood;
  const [s1, s2] = T.sectors;
  m[s1] = -0.3; m[s2] = 0.35;
  const before = Object.fromEntries(Object.entries(m));
  for (let i = 0; i < 30; i++) GR.dayAll(F);
  assert.ok(m[s1] <= 0.1 + 1e-12 && m[s1] > -0.3, 'angehoben, gedeckelt');
  assert.equal(Math.round(m[s1] * 1e9) / 1e9, 0.1);
  assert.equal(m[s2], 0.35, 'über dem Deckel bleibt unberührt');
  for (const k of Object.keys(m)) if (!T.sectors.includes(k)) assert.equal(m[k], before[k], `${k} unverändert`);
  // nächste Saison anderes Thema: alter Rückenwind fällt weg
  nextSeason(g);
  const T2 = GR.THEMES[st.theme.id];
  if (!T2.sectors.includes(sectA)) { assert.equal(a.pf.growth.themeK, 0); assert.ok(rel(a.s.fund.consensus, ca) < 1e-6); }
  // abgeschaltet: kein Thema in der Kopfzeile
  settings.game.firmThemes = false;
  try { assert.equal(g.marketView().season.theme, null); } finally { settings.game.firmThemes = true; }
});
