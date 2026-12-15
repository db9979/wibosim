// Spielerfirmen, Paket „Strategie“ (firmplus.js): Verantwortungs-Rating, Tochterfirmen, Auslandsmärkte, Tarifrunde –
// Regeln, Missbrauchsschutz, Migration alter Spielstände und konsistente Konzernzahlen.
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
const R = await import('./firmrules.js');
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');
const P = await import('./firmplay.js');
const EXT = await import('./firmplus.js');
const B = await import('./firmbot.js');
const { ESG, SUBS, AB, LAB } = EXT;

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmCrisisRate: 0, firmAbroadTariff: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmplus-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.spinoff?.newDay?.(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let nameNo = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtau', 'Hagebuche', 'Ilmgrund', 'Jochberg', 'Kranich', 'Lerchen', 'Mispel', 'Nesselau'];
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
function withRandom(v, fn) {
  const r = Math.random;
  Math.random = () => v;
  try { return fn(); } finally { Math.random = r; }
}
const bigBudget = (F, pf, s) => { const b = P.budget(F, pf, s); b.limit = Math.max(b.limit, 50 * C.qE(s)); b.used = 0; };

// ====================================================================== Verantwortungs-Rating
test('Verantwortungs-Rating: Buchstaben, Ziel aus Energie/Belegschaft/Krisen, verzögerte Annäherung', () => {
  assert.equal(ESG.letterOf(80), 'A'); assert.equal(ESG.letterOf(60), 'B'); assert.equal(ESG.letterOf(45), 'C'); assert.equal(ESG.letterOf(30), 'D'); assert.equal(ESG.letterOf(29.9), 'E');
  const F = { cfg: {}, g: { day: 0 } };
  const tech = { sector: 'tech', staff: { mood: 60, wage: 'markt' }, esg: { green: 0, pen: 0 } };
  const mat = { sector: 'materials', staff: { mood: 60, wage: 'markt' }, esg: { green: 0, pen: 0 } };
  assert.ok(ESG.target(F, mat).total < ESG.target(F, tech).total, 'energiehungrige Branche startet schlechter');
  const good = { ...tech, staff: { mood: 85, wage: 'hoch' }, esg: { green: 30, pen: 0 } };
  assert.equal(ESG.letterOf(ESG.target(F, good).total), 'A');
  const bad = { ...mat, staff: { mood: 20, wage: 'niedrig' }, esg: { green: 0, pen: -20 }, labor: { turnover: 0.25 } };
  assert.equal(ESG.letterOf(ESG.target(F, bad).total), 'E');
  // Strafpunkte gedeckelt
  const x = { esg: { pen: 0 } };
  ESG.addPen(x, -100); assert.equal(x.esg.pen, -40);
});

test('Verantwortungs-Rating: Umbau über das Budget, einmal je Quartal, Ertrag später; Greenwashing wird aufgedeckt; Förderung und Bewerber', async () => {
  const g = new Game({ store: new Store(dir()) });
  try {
    const { p, pf, s } = await listed(g, { sector: 'materials' });
    const F = g.firm;
    EXT.ensure(F, pf);
    // Migration: Startwert = heutiges Ziel (kein Sprung)
    assert.ok(Math.abs(pf.esg.score - ESG.target(F, pf).total) < 1e-6 || pf.esg.hist.length > 0);
    // Budget: Umbau zählt im Quartalsbudget, Überziehen nur mit Zustimmung
    const b = P.budget(F, pf, s); b.used = b.limit;
    assert.throws(() => ESG.act(F, p, { op: 'umbau', size: 'gross' }), /^Error: Quartalsbudget reicht nicht|Quartalsbudget/);
    b.used = 0;
    const cash0 = s.fund.bs.cash ?? 0;
    ESG.act(F, p, { op: 'umbau', size: 'gross' });
    assert.ok((P.budget(F, pf, s).items.verantwortung ?? 0) > 0, 'Budgetposten „Nachhaltiger Umbau“');
    assert.ok(pf.esg.green > 0 && pf.esg.pay.length === 1);
    assert.ok((s.fund.bs.cash ?? 0) <= cash0 || s.fund.bs.bank, 'kostet Kasse');
    assert.throws(() => ESG.act(F, p, { op: 'umbau', size: 'klein' }), /je Quartal/);
    // Ertrag kommt erst nach zwei Quartalen, nicht sofort; Wert insgesamt höchstens etwa die Kosten (kein Geldautomat)
    const k = pf.esg.pay[0].k;
    assert.ok(k > 0 && k * R.ENERGY.materials.need < 1);
    assert.ok(k * 60 <= ESG.ESG.umbau.gross.k * 1.4 + 1e-9, 'Ertrag im Wert höchstens 1,4 × Kosten (Branchenfaktor)');
    toReport(g, pf);
    assert.equal(pf.esg.pay.length, 1, 'nach einem Quartal noch offen');
    toReport(g, pf);
    assert.equal(pf.esg.pay.length, 0, 'nach zwei Quartalen ausgezahlt');
    // Greenwashing: offensiver Bericht bei großer Lücke, öffentliche Krise deckt auf
    pf.esg.score = 35; pf.esg.reportQ = -1;
    ESG.act(F, p, { op: 'bericht', tone: 'offensiv' });
    assert.ok(pf.esg.claim && pf.esg.claim.gap >= 10);
    assert.throws(() => ESG.act(F, p, { op: 'bericht', tone: 'sachlich' }), /je Quartal/);
    const rep0 = pf.rep ?? 60, cred0 = pf.esg.cred;
    C.openCrisis(F, pf, 'umwelt');
    day(g, 1);
    assert.equal(pf.esg.exposed, 1, 'aufgedeckt');
    assert.ok(pf.esg.cred < cred0 && (pf.rep ?? 60) < rep0 && !pf.esg.claim);
    assert.ok(F.view(p).firm.info.recent.some((x) => /Greenwashing/.test(x.title) && x.area === 'strategie/verantwortung'));
    // Krisenreaktion: schlechteste Antwort kostet Punkte
    const pen0 = pf.esg.pen;
    g.firm.crisis(p, { option: 'bestreiten' });
    day(g, 1);
    assert.ok(pf.esg.pen < pen0, 'schlechteste Reaktion senkt das Rating');
    // Förderung: E kein Zugang, A mehr
    pf.esg.score = 10;
    assert.equal(ESG.subsidyK(F, pf), 0);
    const X = await import('./firmmarket.js');
    const id = Object.keys(R.SUBSIDIES).find((k) => X.condOk(pf, k));
    if (id && !pf.subsidy) assert.throws(() => g.firm.subsidy(p, { id }), /Verantwortungs-Rating E/);
    pf.esg.score = 90;
    assert.equal(ESG.subsidyK(F, pf), 1.15);
    // Bewerber: A stärker und günstiger, E schwächer und teurer (gleiche Grundliste)
    const base = D.makeCands(pf.id, 'x', 3);
    const a = ESG.adjustCands(F, { esg: { score: 90 } }, structuredClone(base));
    const e = ESG.adjustCands(F, { esg: { score: 10 } }, structuredClone(base));
    const sum = (l) => l.reduce((x, c) => x + c.str, 0);
    assert.ok(sum(a) > sum(base) && sum(e) < sum(base));
    assert.ok(a[0].salK < base[0].salK && e[0].salK > base[0].salK);
  } finally { g.stop?.(); }
});

test('Grünfonds und Boykott: nur über das Orderbuch, gedeckelt; Boykott vorübergehend', async () => {
  const g = new Game({ store: new Store(dir()) });
  try {
    const { pf, s } = await listed(g);
    const F = g.firm;
    EXT.ensure(F, pf);
    pf.esg.score = 90; pf.esg.fundM = null; s.instJob = null;
    const last0 = s.last, fv0 = s.fv;
    ESG.dayAll(F);
    assert.ok(s.instJob && s.instJob.side === 'buy', 'gestreckter Kaufauftrag');
    assert.equal(s.last, last0); assert.equal(s.fv, fv0, 'kein direkter Eingriff in Kurs oder inneren Wert');
    const cap = Math.floor(s.shares * 0.03);
    F.plus.green.hold[pf.symbol] = cap; pf.esg.fundM = null; s.instJob = null;
    ESG.dayAll(F);
    assert.ok(!s.instJob, 'Deckel erreicht: kein weiterer Kauf');
    pf.esg.score = 10; pf.esg.fundM = null;
    ESG.dayAll(F);
    assert.equal(s.instJob?.side, 'sell');
    assert.ok(s.instJob.total <= cap);
    // Boykott: nur bei E, Gewinnniveau sinkt vorübergehend (tmpF), Ereignis in der Bevölkerung
    const c0 = s.fund.consensus;
    pf.esg.boyM = null; pf.esg.boyQ = -1;
    settings.game.firmEsgBoycott = 1;
    withRandom(0.01, () => ESG.day(F, pf, s));
    settings.game.firmEsgBoycott = 0.3;
    assert.equal(pf.esg.boycotts, 1);
    assert.ok(s.fund.consensus < c0 && pf.tmpF < 1);
    if (g.pop?.on) assert.ok(g.pop.impulses.some((x) => x.label === 'Boykott'));
    pf.esg.score = 70;
    assert.equal(ESG.boycottP(F, pf), 0, 'kein Boykott über E');
  } finally { g.stop?.(); }
});

// ====================================================================== Tarifrunde
test('Tarifrunde: Forderung aus Inflation, Stimmung und Gewinn; Abschluss wirkt aufs Niveau; Zwangsschlichtung; alte Krise entfällt', async () => {
  const g = new Game({ store: new Store(dir()) });
  try {
    const { p, pf, s } = await listed(g);
    const F = g.firm;
    EXT.ensure(F, pf);
    const d = LAB.demandOf(F, pf, s);
    assert.ok(d.demand >= LAB.LAB.min && d.demand <= LAB.LAB.max);
    assert.ok(d.neutral >= 1 && d.neutral <= 5);
    assert.ok(LAB.levelOf(F, d.neutral + 2, d.neutral) < 0 && LAB.levelOf(F, d.neutral, d.neutral) === 0);
    assert.ok(LAB.acceptP(pf, 'kompromiss', 5, 2) > LAB.acceptP(pf, 'hart', 5, 2));
    // Runde startet am Termin, steht in „Als Nächstes“ und „Jetzt entscheiden“
    assert.ok(F.view(p).firm.info.cal.some((x) => x.kind === 'tarif'));
    pf.labor.next = g.day + 1;
    day(g, 1);
    assert.ok(pf.labor.round, 'Runde offen');
    assert.ok(F.view(p).firm.info.todo.some((x) => x.area === 'strategie/tarif'));
    assert.ok(pf.labor.round.story?.text, 'Erklärung der Gewerkschaft (Vorlage)');
    const c0 = s.fund.consensus, mood0 = pf.staff.mood;
    LAB.act(F, p, { choice: 'annehmen' });
    assert.ok(!pf.labor.round && pf.labor.last.how === 'einigung');
    if (pf.labor.last.w > pf.labor.last.neutral) assert.ok(s.fund.consensus < c0, 'teurer Abschluss senkt das Gewinnniveau');
    assert.ok(pf.staff.mood >= mood0);
    assert.ok(pf.labor.next > g.day + 3 * settings.game.quarterDays, 'nächste Runde in einem Jahr');
    assert.throws(() => LAB.act(F, p, { choice: 'annehmen' }), /keine Tarifrunde/);
    // Frist verpasst: Zwangsschlichtung mit Gebühr
    pf.labor.next = g.day + 1;
    day(g, 1);
    const trust0 = pf.labor.trust;
    day(g, (settings.game.firmLaborDays ?? 5) + 1);
    assert.equal(pf.labor.last.how, 'schlichtung');
    assert.ok(pf.labor.trust < trust0);
    // die alte Krise „Tarifrunde“ wird nicht mehr geöffnet
    for (let i = 0; i < 5; i++) toReport(g, pf);
    assert.ok(!pf.crises.some((x) => x.kind === 'tarif') && pf.crisis?.kind !== 'tarif');
  } finally { g.stop?.(); }
});

test('Tarifrunde: Streik kostet Produktion über die wahre Erwartung, Ad-hoc-Pflicht, Projekte verzögern sich', async () => {
  const g = new Game({ store: new Store(dir()) });
  try {
    const { p, pf, s } = await listed(g);
    const F = g.firm;
    EXT.ensure(F, pf);
    pf.labor.next = g.day + 1;
    day(g, 1);
    withRandom(0.99, () => LAB.act(F, p, { choice: 'hart' }));   // abgelehnt → Warnstreik
    assert.equal(pf.labor.round.stage, 'warnstreik');
    const gb0 = s.fund.gbias ?? 0;
    withRandom(0.99, () => LAB.act(F, p, { choice: 'hart' }));   // Streik
    assert.equal(pf.labor.last.how, 'streik');
    assert.ok((s.fund.gbias ?? 0) > gb0, 'wahres Ergebnis sinkt (gbias steigt), Konsens nicht direkt');
    assert.ok(pf.inside.some((i) => i.src === 'streik' && i.kind === 'lieferproblem' && !i.published), 'Insiderinformation → Ad-hoc-Pflicht');
    assert.ok(pf.fx.some((x) => x.kind === 'streik' && x.delay), 'Projekte verzögern sich mit dem nächsten Bericht');
    assert.ok(pf.esg.pen < 0, 'Streik belastet das Verantwortungs-Rating');
    // Rivalen/Bots verhandeln selbst
    pf.labor.next = g.day + 1;
    day(g, 1);
    const errs = [];
    LAB.botAct(F, pf, p, 'vorsichtig', (k, fn) => { try { fn(); } catch (e) { errs.push(e.message); } });
    assert.ok(!pf.labor.round || pf.labor.round.stage === 'warnstreik', errs.join('; '));
  } finally { g.stop?.(); }
});

// ====================================================================== Ausland
test('Ausland: Eintritt über Budget, Anlauf, Höchstzahl, Wiedereintritt gesperrt, Rückzug nimmt die Wirkung zurück, Absicherung', async () => {
  const g = new Game({ store: new Store(dir()) });
  try {
    const { p, pf, s } = await listed(g);
    const F = g.firm;
    EXT.ensure(F, pf);
    while (pf.reports < AB.AB.minReports) toReport(g, pf);
    bigBudget(F, pf, s);
    const c0 = s.fund.consensus;
    AB.act(F, p, { op: 'enter', id: 'nordmark' });
    const m = pf.abroad.markets[0];
    assert.equal(m.stage, 0);
    assert.ok(m.applied > 0 && s.fund.consensus > c0 * 0.9);
    assert.ok((P.budget(F, pf, s).items.ausland ?? 0) > 0);
    assert.throws(() => AB.act(F, p, { op: 'enter', id: 'nordmark' }), /schon in/);
    assert.throws(() => AB.act(F, p, { op: 'enter', id: 'valdoria' }), /je Quartal/);
    // Wert: volle Wirkung im Wert höchstens etwa 1,5 × Eintrittskosten (kein Geldautomat)
    const full = AB.gainOf(AB.COUNTRIES.nordmark.size) * 60;
    assert.ok(full / (AB.AB.entryK * AB.COUNTRIES.nordmark.size) < 1.5, `Verhältnis ${full / (AB.AB.entryK * AB.COUNTRIES.nordmark.size)}`);
    toReport(g, pf);
    assert.equal(m.stage, 1);
    bigBudget(F, pf, s);
    AB.act(F, p, { op: 'enter', id: 'ostravien' });
    toReport(g, pf); bigBudget(F, pf, s);
    assert.throws(() => AB.act(F, p, { op: 'enter', id: 'valdoria' }), /Höchstens 2/);
    // Absicherung: Gebühr, danach kein Wechselkurseffekt
    AB.act(F, p, { op: 'hedge', id: 'ostravien', quarters: 2 });
    const mo = pf.abroad.markets.find((x) => x.id === 'ostravien');
    const fx0 = mo.fxSum;
    F.plus.fx.ostravien.rate = 1.3;
    toReport(g, pf);
    assert.equal(mo.fxSum, fx0, 'abgesichert: kein Effekt');
    // Rückzug: Abfindung, Gewinnwirkung fällt weg, Wiedereintritt gesperrt
    const applied = m.applied, cons = s.fund.consensus;
    AB.act(F, p, { op: 'leave', id: 'nordmark' });
    assert.ok(s.fund.consensus < cons);
    assert.ok(applied > 0);
    bigBudget(F, pf, s); pf.abroad.enterQ = -1;
    assert.throws(() => AB.act(F, p, { op: 'enter', id: 'nordmark' }), /Wiedereintritt/);
    // Wechselkurs bleibt in einem vernünftigen Band (Rückkehr zur Mitte)
    F.plus.fx.suedmeer.rate = 1;
    const d0 = g.day;   // je Handelstag eigener fester Zufall
    for (let i = 0; i < 400; i++) { g.day = d0 + i + 1; AB.dayAll(F); }
    g.day = d0;
    assert.ok(F.plus.fx.suedmeer.rate > 0.5 && F.plus.fx.suedmeer.rate < 2);
    // Zölle: nur mit Zollereignis, gelten für alle Firmen im Land und enden wieder
    settings.game.firmAbroadTariff = 1000;
    AB.dayAll(F);
    settings.game.firmAbroadTariff = 0;
    assert.ok(F.plus.tariffs.ostravien, 'Zollereignis');
    assert.ok(mo.tariffK > 0);
    F.plus.tariffs.ostravien.until = g.day;
    AB.dayAll(F);
    assert.equal(mo.tariffK, 0);
  } finally { g.stop?.(); }
});

// ====================================================================== Töchter
test('Töchter: Zukauf als Tochter, Segmente ergeben den Konzern, Budgetanteil, Verkauf, Teilbörsengang mit Minderheiten', async () => {
  const g = new Game({ store: new Store(dir()) });
  Object.assign(settings.game, { firmBuyPerSeason: 3, firmBuyMaxPct: 200, firmBuyMaxLev: 50 });
  try {
    const A = await listed(g);
    const T = await startup(g);
    day(g, settings.game.quarterDays + 1);
    C.ensure(T.pf); D.ensure(T.pf, g.firm);
    A.s.fund.cr.n = 8;
    // Zielfirma deutlich kleiner als die Mutter (Gewinn etwa 40 %): sonst stößt der Segmentanteil je nach Zufall des
    // Spielverlaufs an die Obergrenze von 80 % des Konzerngewinns, und der Test schlug gelegentlich fehl
    T.s.fund.consensus = Math.min(T.s.fund.consensus, (0.4 * C.qE(A.s)) / T.s.shares);
    const F = g.firm;
    assert.ok(F.view(A.p).firm.buy.asSubOk);
    g.firm.buyFirm(A.p, { op: 'offer', target: T.pf.symbol, prem: 0.2, asSub: true });
    assert.ok(A.pf.buy.asSub);
    g.firm.buyFirm(T.p, { op: 'accept' });
    const T_E = Math.max(0, T.s.fund.consensus) * T.s.shares;
    day(g, (settings.game.firmBuyReviewDays ?? 2) + 1);
    assert.equal(T.pf.status, 'closed');
    assert.equal(A.pf.subs.length, 1, 'als Tochter geführt');
    assert.ok(!A.pf.integ, 'keine Synergien');
    const sub = A.pf.subs[0];
    assert.ok(sub.share > 0 && sub.share < 0.8);
    assert.ok(Math.abs(sub.share * C.qE(A.s) - T_E) / T_E < 0.35, 'Segment ≈ Gewinn der übernommenen Firma');
    // Segmente: Summe = Konzern (keine Doppelzählung)
    const seg = SUBS.segments(F, A.pf, A.s);
    const sumE = seg.rows.reduce((a, r) => a + r.E, 0), sumV = seg.rows.reduce((a, r) => a + r.V, 0);
    assert.ok(Math.abs(sumE - seg.total.E) <= seg.rows.length, `${sumE} gegen ${seg.total.E}`);
    assert.ok(Math.abs(sumV - seg.total.V) <= seg.rows.length);
    // Budgetanteil: Investition im nächsten Quartal, Ertrag ein Quartal später; Anteil der Tochter steigt
    SUBS.act(F, A.p, { op: 'budget', id: sub.id, pct: 10 });
    assert.throws(() => SUBS.act(F, A.p, { op: 'budget', id: sub.id, pct: 12 }), /0, 5, 10 oder 15/);
    assert.throws(() => SUBS.act(F, A.p, { op: 'sell', id: sub.id }), /frühestens/);
    toReport(g, A.pf);
    assert.ok(sub.invested > 0 && sub.pay.length === 1);
    toReport(g, A.pf);
    const seg2 = SUBS.segments(F, A.pf, A.s);
    assert.ok(Math.abs(seg2.rows.reduce((a, r) => a + r.share, 0) - 1) < 1e-3, 'Anteile summieren sich zu 1');
    // Teilbörsengang: Erlös an die Mutter, Minderheiten abgezogen, Tochter an der Börse
    const cons0 = A.s.fund.consensus, share0 = sub.share;
    SUBS.act(F, A.p, { op: 'carve', id: sub.id, keep: 0.6 });
    assert.equal(sub.status, 'zeichnung');
    assert.throws(() => SUBS.act(F, A.p, { op: 'sell', id: sub.id }), /Teilbörsengang läuft/);
    const x = g.ipo.pending.find((i) => i.carve?.sub === sub.id);
    assert.ok(x && x.offered === Math.round(x.totalShares * 0.4));
    x.fair = x.hi * 3; g.macro.sentiment = 1;
    day(g, x.closeDay - g.day);
    if (sub.status === 'boerse') {
      const child = g.stocks.get(sub.listed.symbol);
      assert.ok(child && !child.firm);
      assert.ok(A.s.fund.consensus < cons0 * (1 + 0.02) , 'Minderheitsanteil fällt aus dem Gewinn der Mutter');
      const childE = child.fund.consensus * child.shares;
      assert.ok(Math.abs(childE / (share0 * cons0 * A.s.shares) - 1) < 0.2, 'Tochter hat ihren Anteil an den Zahlen');
      assert.ok(Math.abs(SUBS.segments(F, A.pf, A.s).rows.reduce((a, r) => a + r.share, 0) - 1) < 1e-3);
      // Restanteil: höchstens innerer Wert (kein Hochtreiben)
      child.last = child.last * 5;
      const cash0 = A.s.fund.bs.cash ?? 0;
      SUBS.act(F, A.p, { op: 'sellstake', id: sub.id });
      assert.equal(A.pf.subs.length, 0);
      const got = (A.s.fund.bs.cash ?? 0) - cash0;
      assert.ok(got <= (child.fv > 0 ? child.fv : child.last) * sub.listed.shares + 1, 'höchstens innerer Wert');
    } else assert.equal(sub.status, 'aktiv', 'abgesagt: Tochter bleibt');
  } finally { g.stop?.(); }
});

test('Töchter: Abspaltung bucht die Tochteraktien der Gründergruppe ins Depot; Verkauf etwa zum fairen Wert', async () => {
  const g = new Game({ store: new Store(dir()) });
  try {
    const A = await listed(g);
    const F = g.firm;
    EXT.ensure(F, A.pf);
    // Tochter direkt anlegen (Zukauf siehe oben)
    const sub = SUBS.adopt(F, A.pf, A.s, { name: 'Ostwerk Pumpen', sector: 'tech', E: 0.25 * C.qE(A.s), total: 1, fair: 1, kind: 'startup' });
    const sub2 = SUBS.adopt(F, A.pf, A.s, { name: 'Brückenhof Sensorik', sector: 'tech', E: 0.1 * C.qE(A.s), total: 1, fair: 1, kind: 'startup' });
    sub.r = sub2.r = A.pf.reports - 3;
    const shareBefore = sub2.share;
    // Verkauf: Erlös ≈ Anteil × Wert (Abschlag), Gewinnniveau sinkt um den Anteil
    const V = C.valueOf(A.pf, A.s), c0 = A.s.fund.consensus;
    withRandom(0.5, () => SUBS.act(F, A.p, { op: 'sell', id: sub2.id }));
    assert.ok(A.s.fund.consensus < c0);
    assert.ok(A.pf.subsLog[0].v <= shareBefore * V * 1.08 + 1);
    // Abspaltung
    SUBS.act(F, A.p, { op: 'spinoff', id: sub.id });
    assert.equal(sub.status, 'abspaltung');
    const x = g.spinoff.pending.find((y) => y.id === sub.spin);
    assert.ok(x && x.parent === A.pf.symbol);
    const h = A.pf.holders[A.p.id];
    day(g, x.recordDay - g.day);
    const rec = g.spinoff.state.history.find((y) => y.id === x.id);
    assert.equal(rec?.status, 'done');
    assert.equal(A.pf.subs.length, 0);
    const pos = g.players.get(A.p.id).positions[rec.symbol];
    assert.ok(pos && pos.qty === Math.floor(h.shares / A.pf.scale / rec.ratio), 'Gründer bekommt Tochteraktien ins Depot');
  } finally { g.stop?.(); }
});

// ====================================================================== Migration, Speichern, Bots
test('Migration und Speichern: alte Firmen ziehen nach, Zustand übersteht Neustart; Bots mit neuen Strategien laufen', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const { p, pf, s } = await listed(g);
  // alter Spielstand: ohne Paket-Felder
  delete pf.esg; delete pf.labor; delete pf.abroad; delete pf.subs; delete pf.subsLog;
  g.firm.plus = {};
  day(g, 2);
  assert.ok(pf.esg && pf.labor && pf.abroad && Array.isArray(pf.subs));
  assert.ok(Number.isFinite(pf.labor.next) && pf.labor.next >= g.day - 2);
  assert.ok(g.firm.plus.fx?.nordmark, 'Wechselkurse angelegt');
  const v = g.firm.view(p).firm.plus;
  assert.ok(v.esg && v.labor && v.abroad && v.subs);
  const pub = g.firm.publicInfo(pf.symbol);
  assert.ok(pub.plus?.esg?.letter);
  assert.ok(!('green' in pub.plus.esg) && !('pay' in pub.plus.esg), 'öffentlich keine internen Zahlen');
  // Schnappschuss (Diagnose-Export: meta:firm enthält plus und die Felder an der Firma)
  const snap = JSON.parse(JSON.stringify(g.firm.snapshot()));
  assert.ok(snap.plus?.fx?.nordmark);
  const sp = snap.list.find((x) => x.id === pf.id);
  assert.ok(sp.esg && sp.labor && sp.abroad && Array.isArray(sp.subs));
  // Admin
  const row = g.firm.adminView().firms.find((x) => x.id === pf.id);
  assert.ok(row.ctl.esg);
  // Bots: neue Strategien führen ohne Fehler (außer Regelablehnungen)
  const errs = [];
  for (const strat of EXT.STRATS_F) {
    pf.bot = strat;
    for (let i = 0; i < 5; i++) { B.act(g.firm, pf, p, strat, (k, e) => { if (!/Budget|je Quartal|frühestens|Höchstens|Quartalsbudget|nicht|keine|erst|schon/i.test(e.message)) errs.push(`${strat}/${k}: ${e.message}`); }); day(g, 1); }
  }
  assert.deepEqual(errs, []);
  assert.ok(B.STRATS.includes('gruenbauer'));
  g.stop?.();
});
