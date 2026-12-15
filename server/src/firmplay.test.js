// Spielerfirmen, Spieltiefe (firmplay.js): Budget-Rahmen je Quartal, Quartalsnote, Glaubwürdigkeit, Spielschleife, erste
// Schritte und die Grenze der öffentlichen Ansicht (keine Insiderzahlen, kein Budget, keine Kasse eines Startups).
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
const P = await import('./firmplay.js');
const R = await import('./firmrules.js');
const C = await import('./firmops.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmCrisisRate: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmplay-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental'];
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

test('Budget-Rahmen: Quartalsgewinn plus kleiner Teil der Kasse, je nach Hebel „Investieren“', () => {
  const E = 1_000_000;
  assert.equal(P.budgetLimit({ E, cash: 50e6, invest: 'normal' }), 1_500_000);
  assert.equal(P.budgetLimit({ E, cash: 500e6, invest: 'normal' }), 2_000_000, 'Kassenanteil höchstens ein Quartalsgewinn');
  assert.equal(P.budgetLimit({ E, cash: 50e6, invest: 'gewinn' }), 900_000);
  assert.equal(P.budgetLimit({ E, cash: 50e6, invest: 'offensiv' }), 2_250_000);
  assert.equal(P.budgetLimit({ E: -5e5, cash: 0, invest: 'offensiv' }), 0, 'Verlust: kein Rahmen aus dem Gewinn');
});

test('Quartalsnote: Punkte aus Zahlen, Krisen, Projekten, Ad-hoc und Budget', () => {
  const a = P.quarterGrade({ surprise: 0.05, opNow: 120, opPrev: 100, launches: 1, budgetLimit: 10, budgetUsed: 5 });
  assert.equal(a.grade, 'A');
  assert.equal(a.reasons[0].t, 'Plan übertroffen', 'Startup: „Plan“ statt „Erwartung“');
  const b = P.quarterGrade({ listed: true, surprise: 0, crisesOk: 1, failed: 1, first: true });
  assert.equal(b.grade, 'B−');
  assert.match(P.gradeLine(b), /^B−: (Prognose getroffen|Krise gelöst|Projekt gescheitert)/);
  const d = P.quarterGrade({ listed: true, surprise: -0.1, crisesMissed: 1, adhocBad: 1, budgetOver: 5 });
  assert.equal(d.grade, 'D');
  assert.ok(d.pts <= -6);
  assert.equal(P.quarterGrade({}).grade, 'C+', 'ohne Ereignisse: neutral');
});

test('Glaubwürdigkeit als Zahl 0–100', () => {
  assert.equal(P.credScore(0.8, 0), 80);
  assert.equal(P.credScore(1, 0), 100);
  assert.ok(P.credScore(0.8, 0.03) < 60);
  assert.equal(P.credScore(0.2, 0.15), 0);
  assert.equal(P.credLabel(80), 'gut');
  assert.equal(P.credLabel(50), 'gering');
});

test('Budget: Ausgaben zählen, Überziehen nur mit Zustimmung und gegen Aufschlag; Vorstand setzt den Rahmen neu', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  const b0 = P.budget(g.firm, pf, s);
  assert.ok(b0.limit > 0, 'Rahmen angelegt');
  const E = C.qE(s);
  // Projekt mittel: erste Stufe zählt
  g.firm.project(p, { op: 'start', size: 'mittel', budget: 'normal' });
  assert.equal(pf.budget.used, Math.round(R.stageCost('std', 0, {}) * E));
  assert.equal(pf.budget.items.projekte, pf.budget.used);
  // Rahmen künstlich knapp: ein Standort passt nicht mehr (aber in den doppelten Rahmen, bis zu dem die Bank vorfinanziert)
  pf.budget.limit = Math.max(pf.budget.used + Math.round(0.1 * E), Math.round(R.SITE_OPEN * E));
  pf.budget.used = pf.budget.limit - Math.round(0.1 * E);
  assert.throws(() => g.firm.site(p, { open: Object.keys(R.REGIONS).find((r) => !pf.sites.some((x) => x.region === r)) }), /Quartalsbudget reicht nicht/);
  assert.equal(pf.sites.length, 1, 'nichts passiert');
  // mit Zustimmung: Aufschlag (BUDGET.overFee) auf den überzogenen Teil, öffentlich im Verlauf
  const cash0 = s.fund.bs.cash;
  const region = Object.keys(R.REGIONS).find((r) => !pf.sites.some((x) => x.region === r));
  g.firm.site(p, { open: region, over: true });
  assert.equal(pf.sites.length, 2);
  const over = Math.round(R.SITE_OPEN * E - 0.1 * E);
  assert.ok(Math.abs(pf.budget.over - over) <= 2, `überzogen ${pf.budget.over} statt ${over}`);
  assert.ok(Math.abs(pf.budget.fee - over * P.BUDGET.overFee) <= 2);
  assert.ok(cash0 - s.fund.bs.cash > R.SITE_OPEN * E, 'Aufschlag kommt zu den Standortkosten hinzu');
  assert.ok(pf.decisions.some((d) => d.kind === 'budget' && /Quartalsbudget überschritten/.test(d.text)));
  // ein neues Quartal: neuer Rahmen, die Ausgaben beginnen von vorn (laufende Projektstufen und Werbung zählen)
  toReport(g, pf);
  assert.equal(P.budget(g.firm, pf, s).q, pf.reports);
  assert.ok(pf.budgetPrev.over > 0, 'Überziehung bleibt am alten Quartal');
  assert.equal(pf.budget.over, 0);
  // Vorstand beschließt „offensiv“: Rahmen ×1,5, Ausgaben des Quartals bleiben
  const used = pf.budget.used;
  g.firm.decide(p, { invest: 'offensiv' });
  const want = P.budgetLimit({ E: C.qE(s), cash: s.fund.bs.cash, invest: 'offensiv' });
  assert.equal(pf.budget.limit, want);
  assert.equal(pf.budget.used, used);
});

test('Quartalsbericht: Note mit Gründen, Meldung nennt sie; Spielschleife und erste Schritte in der Ansicht', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  const v0 = g.firm.view(p).firm.play;
  assert.equal(v0.cycle.phase, 'initiativen', 'die Gründung hat die Strategie schon festgelegt');
  assert.deepEqual(v0.cycle.phases.map((x) => x.id), ['bericht', 'bilanz', 'vorstand', 'initiativen', 'zwischenstand', 'next']);
  assert.ok(v0.steps && v0.steps.list.length === 7 && v0.steps.done < 7);
  assert.equal(v0.steps.list.find((x) => x.id === 'report').done, false);
  g.firm.project(p, { op: 'start', size: 'klein', budget: 'normal' });
  const v1 = g.firm.view(p).firm.play;
  assert.ok(v1.steps.list.find((x) => x.id === 'project').done, 'Haken beim ersten Projekt');
  assert.ok(v1.cycle.marks.some((m) => m.kind === 'project'), 'Entscheidungstag der Projektstufe auf der Leiste');
  assert.ok(v1.budget.used > 0 && v1.budget.limit > 0);
  toReport(g, pf);
  assert.equal(pf.grades[0].report, pf.reports);
  assert.match(pf.grades[0].grade, /^[A-D]/);
  const recent = pf.recent.find((r) => /^Quartalszahlen/.test(r.title));
  assert.ok(recent && /Quartalsnote [A-D]/.test(recent.text), 'Meldung zu den Zahlen nennt die Note');
  const v2 = g.firm.view(p).firm.play;
  assert.equal(v2.grades[0].report, pf.reports);
  assert.ok(['bilanz', 'vorstand'].includes(v2.cycle.phase));
});

test('Öffentliche Ansicht: Kopf mit Stammdaten, beim Startup nur Größe und Bonität – kein Gewinn, keine Kasse, kein Budget', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  const viewer = await player(g, 'Neugier');
  toReport(g, pf);
  const pub = g.firm.publicInfo(pf.symbol, viewer);
  assert.equal(pub.status, 'startup');
  assert.equal(pub.head.symbol, pf.symbol);
  assert.equal(pub.head.listed, false);
  assert.ok(pub.head.equity > 0, 'Eigenkapital (Handelsregister) ist öffentlich');
  assert.ok(pub.head.quarters.length >= 1);
  for (const q of pub.head.quarters) assert.deepEqual(Object.keys(q).sort(), ['label', 'revenue'], 'Startup: nur Umsatz je Quartal');
  const json = JSON.stringify(pub);
  for (const k of ['"budget"', '"cash"', '"inside"', '"proj"', '"agmPlan"', '"steps"', '"cycle"', '"valuation"']) assert.ok(!json.includes(k), `nicht öffentlich: ${k}`);
  assert.ok(pub.play && Array.isArray(pub.play.grades), 'Noten des Vorstands sind öffentlich');
  assert.equal(pub.play.cred, null, 'Glaubwürdigkeit erst nach dem Börsengang');
  // der Gründer sieht dieselbe öffentliche Ansicht (Vorschau), seine Ansicht enthält das Budget
  assert.ok(g.firm.view(p).firm.play.budget);
});

test('Aktionen reichen „over“ an die Budgetprüfung durch (Spieler-Schnittstelle)', async () => {
  const { firmActions } = await import('./firm.js');
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  const acts = firmActions(g, (x) => x);
  const b = P.budget(g.firm, pf, s);
  b.limit = Math.round(R.SITE_OPEN * C.qE(s) * 0.6); b.used = Math.round(R.SITE_OPEN * C.qE(s) * 0.1);
  const region = Object.keys(R.REGIONS).find((r) => !pf.sites.some((x) => x.region === r));
  assert.throws(() => acts.firmSite(p, { open: region }), /Quartalsbudget reicht nicht/);
  acts.firmSite(p, { open: region, over: true });
  assert.equal(pf.sites.length, 2);
  assert.ok(pf.budget.over > 0);
  // mehr als den doppelten Rahmen finanziert die Bank nicht vor – auch nicht mit Zustimmung
  b.limit = 1; b.used = 1;
  const r2 = Object.keys(R.REGIONS).find((r) => !pf.sites.some((x) => x.region === r));
  assert.throws(() => acts.firmSite(p, { open: r2, over: true }), /Quartalsbudget ausgeschöpft/);
});
