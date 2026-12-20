// Spielerfirmen, Spieltiefe: Quartals-Spielschleife (Phasen und Entscheidungstage), Budget-Rahmen je Quartal, geführter
// Einstieg („Deine ersten Schritte“), Quartalsnote des Vorstands und Glaubwürdigkeit mit Verlauf. Nimmt wie firmops.js
// die Firms-Instanz (F) als erstes Argument; reine Regeln (budgetLimit, quarterGrade, credScore) sind ohne Spielzustand
// und in firmplay.test.js geprüft.
//
// Budget: Die Vorstandssitzung legt mit dem Hebel „Investieren“ das Investitionsbudget des Quartals fest – ein Quartals-
// gewinn plus ein kleiner Teil der Kasse (höchstens ein weiterer Quartalsgewinn), mal 0,6 / 1 / 1,5 je nach Hebel.
// Projekte (alle Stufen), neue Standorte, Preiskampf, Relaunches und Führungskräfte (Antrittsgeld, Gespräch mit
// Bewerbern) ziehen daraus. Werbung und weitere Standorte kosten seit BALANCING 36 laufend als Gewinnniveau (firmops
// syncRun) und nicht mehr aus dem Budget. Laufende Verpflichtungen
// (nächste Projektstufe) werden nur gezählt; neue Entscheidungen über dem Rahmen gehen nur
// mit ausdrücklicher Zustimmung und kosten 50 % Aufschlag auf den überzogenen Betrag (teure Zwischenfinanzierung, als
// Sondereffekt „Zinsen“), bei notierten Firmen zusätzlich Ansehen. Mehr als den Rahmen noch einmal gibt die Bank nicht
// her (höchstens doppelter Rahmen je Quartal). Das Budget erzeugt nie Geld; es macht Knappheit sichtbar und verteuert das
// „alles machen“ (docs/BALANCING.md, Abschnitt 36: mit 25 % lag der Aufschlag unter der Rendite der Projekte).
import * as R from './firmrules.js';
import * as C from './firmops.js';
import { clamp } from './util.js';
import { effCash } from './fundamentals.js';

const mio = (x) => `${(x / 1e6).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: Math.abs(x) >= 1e8 ? 0 : 1 })} Mio. €`;

// ====================================================================== Regeln
export const BUDGET = {
  baseE: 1,              // Quartalsgewinne je Quartal
  cashK: 0.01,           // Anteil der Kasse …
  cashCapE: 1,           // … höchstens so viele Quartalsgewinne
  invest: { gewinn: 0.6, normal: 1, offensiv: 1.5 },
  overFee: 0.5,          // Aufschlag auf den überzogenen Betrag (bis 0.117: 0,25)
  overRep: 3,            // Ansehen je Überziehung (nur notiert)
  overMaxK: 1,           // höchstens so viel des Rahmens zusätzlich (Ausgaben eines Quartals ≤ 2 × Rahmen)
};
/** Kategorien, die aus dem Budget ziehen (Schlüssel wie die Gewinnbrücke) */
export const BUDGET_KINDS = { projekte: 'Projekte', standorte: 'Standorte', marke: 'Werbung', preiskampf: 'Preiskampf', produkte: 'Relaunches', personal: 'Personal (Antrittsgeld, Personalberater, Abfindungen, Einarbeitung)',
  einkauf: 'Einkauf (Lieferantenwechsel, Zweitlieferant)', logistik: 'Lager und Logistik (Eröffnungen, Fuhrpark)' };   // Lieferkette (ab Stufe 1)
/** Investitionsbudget eines Quartals in € (E: Quartalsgewinn, cash: Kasse, invest: Hebel) */
export function budgetLimit({ E = 0, cash = 0, invest = 'normal' } = {}) {
  const e = Math.max(0, E);
  const base = BUDGET.baseE * e + Math.min(BUDGET.cashCapE * e, BUDGET.cashK * Math.max(0, cash));
  return Math.round(base * (BUDGET.invest[invest] ?? 1));
}

/** Glaubwürdigkeit als Zahl 0–100 aus Vertrauen (0,2–1) und Abschlag für verfehlte Prognosen (credLog) */
export function credScore(trust = 0.8, credLog = 0) {
  return Math.round(clamp(clamp(trust, 0.2, 1) * 100 - (credLog ?? 0) * 800, 0, 100));
}
export function credLabel(v) { return v >= 75 ? 'gut' : v >= 55 ? 'angekratzt' : v >= 35 ? 'gering' : 'sehr gering'; }

/**
 * Quartalsnote des Vorstands aus den Ereignissen eines Quartals (reine Regel). facts: {surprise, opNow, opPrev, first,
 * crisesOk, crisesMissed, launches, failed, adhocBad, notices, budgetOver, budgetUsed, budgetLimit, listed}.
 * Liefert {grade, pts, reasons: [{t, v}]} – reasons nach Gewicht, die Note aus der Punktsumme.
 */
export const GRADES = [[5, 'A'], [4, 'A−'], [3, 'B+'], [2, 'B'], [1, 'B−'], [0, 'C+'], [-1, 'C'], [-2, 'C−'], [-Infinity, 'D']];
export function quarterGrade(x = {}) {
  const r = [];
  const add = (t, v) => { if (v) r.push({ t, v }); };
  const s = Number(x.surprise);
  if (Number.isFinite(s)) {
    if (s >= 0.02) add(x.listed ? 'Erwartung übertroffen' : 'Plan übertroffen', 2);
    else if (s >= -0.02) add(x.listed ? 'Prognose getroffen' : 'Plan getroffen', 1);
    else add(x.listed ? 'Prognose verfehlt' : 'Plan verfehlt', -2);
  }
  if (!x.first && Number.isFinite(x.opNow) && Number.isFinite(x.opPrev)) {
    const base = Math.max(Math.abs(x.opPrev), 1);
    if (x.opNow - x.opPrev > 0.03 * base) add('Ergebnis gesteigert', 1);
    else if (x.opNow - x.opPrev < -0.1 * base) add('Ergebnis gesunken', -1);
  }
  if (x.crisesOk) add(x.crisesOk === 1 ? 'Krise gelöst' : `${x.crisesOk} Krisen gelöst`, Math.min(2, x.crisesOk));
  if (x.crisesMissed) add('Krisenfrist verpasst', -2 * Math.min(2, x.crisesMissed));
  if (x.launches) add(x.launches === 1 ? 'Produkt eingeführt' : `${x.launches} Produkte eingeführt`, Math.min(3, 2 * x.launches));
  if (x.failed) add(x.failed === 1 ? 'Projekt gescheitert' : `${x.failed} Projekte gescheitert`, -Math.min(2, x.failed));
  if (x.adhocBad) add('Ad-hoc-Meldung nicht gedeckt', -2 * Math.min(2, x.adhocBad));
  if (x.notices) add('Hinweis der Börsenaufsicht', -2);
  if (x.budgetOver > 0) add('Budget überschritten', -1);
  else if (x.budgetLimit > 0 && x.budgetUsed >= 0.3 * x.budgetLimit) add('im Budget investiert', 1);
  const pts = r.reduce((a, y) => a + y.v, 0);
  const grade = GRADES.find(([min]) => pts >= min)[1];
  r.sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  return { grade, pts, reasons: r };
}
/** kurze Zeile „B+: Prognose getroffen, Krise gelöst, Projekt gescheitert“ */
export const gradeLine = (g) => `${g.grade}${g.reasons.length ? `: ${g.reasons.slice(0, 3).map((x) => x.t).join(', ')}` : ''}`;

// ====================================================================== Budget (Zustand an der Firma)
const on = (F) => C.on(F) && F.cfg.firmBudgetEnabled !== false;
// Hauptbuch (Stufe 2): Kasse mit Überleitung aus der Umstellung, damit der Budgetrahmen nicht springt
const cashOf = (s) => (s?.fund?.bs && !s.fund.bs.bank ? effCash(s.fund.bs) ?? 0 : 0);
/** Budget des laufenden Quartals (legt beim ersten Zugriff im neuen Quartal einen neuen Rahmen an) */
export function budget(F, pf, s) {
  const b = pf.budget;
  if (b && b.q === pf.reports) return b;
  if (b) pf.budgetPrev = b;
  pf.budget = { q: pf.reports, from: F.g.day, limit: budgetLimit({ E: C.qE(s), cash: cashOf(s), invest: pf.levers?.invest }), used: 0, over: 0, fee: 0, items: {} };
  return pf.budget;
}
/** Vorstandssitzung: Rahmen mit dem beschlossenen Hebel neu festlegen (Ausgaben des Quartals bleiben) */
export function rebudget(F, pf, s) {
  if (!on(F) || !s?.fund) return;
  const b = budget(F, pf, s);
  b.limit = budgetLimit({ E: C.qE(s), cash: cashOf(s), invest: pf.levers?.invest });
  b.set = F.g.day;
}
/**
 * Vor einer neuen Ausgabe prüfen: passt sie in den Rahmen? Sonst nur mit o.over (Zustimmung) – liefert den überzogenen
 * Betrag (0, wenn alles passt). Fehlermeldung beginnt mit „Quartalsbudget“ (die Oberfläche fragt dann nach).
 */
export function gate(F, pf, s, real, o = {}) {
  if (!on(F) || !s?.fund || !(real > 0)) return 0;
  const b = budget(F, pf, s);
  // Paket 1 (firmactivist.js): nach einem Misstrauensvotum keine neuen Ausgaben bzw. Sparprogramm mit halbem Rahmen
  const rs = pf.act?.restrict && F.g.day < pf.act.restrict.until ? pf.act.restrict : null;
  if (rs?.kind === 'rechte') throw new Error(rs.text);
  if (rs?.kind === 'spar' && real > b.limit * 0.5 - b.used + 1) throw new Error(`${rs.text} – frei sind ${mio(Math.max(0, b.limit * 0.5 - b.used))}`);
  const free = b.limit - b.used;
  if (real <= free + 1) return 0;
  const over = Math.round(real - Math.max(0, free));
  const room = b.limit * (1 + BUDGET.overMaxK) - b.used;
  if (real > room + 1) throw new Error(`Quartalsbudget ausgeschöpft: Mehr als den doppelten Rahmen (${mio(b.limit * (1 + BUDGET.overMaxK))}) finanziert die Bank in einem Quartal nicht vor – frei bis dahin ${mio(Math.max(0, room))}, nötig ${mio(real)}`);
  if (!o.over) throw new Error(`Quartalsbudget reicht nicht: frei ${mio(Math.max(0, free))}, nötig ${mio(real)}. Überziehen kostet ${mio(over * BUDGET.overFee)} Aufschlag (Zwischenfinanzierung)${pf.status === 'listed' ? ' und etwas Ansehen' : ''}.`);
  return over;
}
/** Ausgabe zählen (Projekte, Standorte, Werbung, Preiskampf, Relaunch) */
export function spend(F, pf, s, real, kind) {
  if (!on(F) || !s?.fund || !(real > 0)) return;
  const b = budget(F, pf, s);
  b.used = Math.round(b.used + real);
  b.items[kind] = Math.round((b.items[kind] ?? 0) + real);
}
/** Überziehung bezahlen: Aufschlag als Sondereffekt „Zinsen“, öffentlich im Verlauf; notiert kostet es Ansehen */
export function charge(F, pf, s, over, what) {
  if (!(over > 0) || !s?.fund) return;
  const b = budget(F, pf, s);
  const fee = Math.round(over * BUDGET.overFee);
  C.mut(F, pf, s, () => C.book(F, pf, s, -fee), 'zinsen');
  b.over = Math.round(b.over + over);
  b.fee = Math.round(b.fee + fee);
  pf.budgetLog = { n: (pf.budgetLog?.n ?? 0) + 1, fee: Math.round((pf.budgetLog?.fee ?? 0) + fee) };   // Summen über alle Quartale (Simulation, Spielleitung)
  if (pf.status === 'listed') pf.rep = clamp((pf.rep ?? 60) - BUDGET.overRep, 0, 100);
  F.logDecision(pf, { kind: 'budget', text: `Quartalsbudget überschritten (${what}): ${mio(over)} über dem Rahmen, Aufschlag ${mio(fee)}` });
}
function budgetView(F, pf, s) {
  if (!on(F) || !s?.fund || pf.status === 'ipo' || pf.status === 'closed') return null;
  const b = budget(F, pf, s);
  const E = C.qE(s);
  const prev = pf.budgetPrev && pf.budgetPrev.q === pf.reports - 1 ? { limit: pf.budgetPrev.limit, used: pf.budgetPrev.used, over: pf.budgetPrev.over } : null;
  return {
    limit: b.limit, used: b.used, free: Math.max(0, b.limit - b.used), over: b.over, fee: b.fee, set: b.set ?? null, invest: pf.levers?.invest,
    items: Object.entries(BUDGET_KINDS).map(([k, label]) => ({ k, label, v: b.items[k] ?? 0 })).filter((x) => x.v),
    E: Math.round(E), feeK: BUDGET.overFee, factors: BUDGET.invest,
    costs: { site: Math.round(R.SITE_OPEN * E), pricewar: Math.round(R.PRICEWAR.cost * E), project: Math.round(R.stageCost(R.kindOf(pf.sector), 0, {}) * E) },
    prev,
  };
}

// ====================================================================== Quartals-Spielschleife
/**
 * Phasen des laufenden Quartals: Bericht → Bilanz → Vorstandssitzung → Initiativen → Zwischenstand → Bericht. Dazu alle
 * Entscheidungstage (Projektstufen, Krisenfrist, Hauptversammlung) als Marken auf derselben Leiste. Nur aus dem Spielstand.
 */
export function cycle(F, pf, s) {
  const g = F.g, f = s?.fund;
  if (!f || pf.status === 'closed' || pf.status === 'ipo') return null;
  const qd = Math.max(3, F.cfg.quarterDays ?? 21);
  const end = f.nextEarningsDay;
  const start = pf.reports > 0 ? pf.lastReportDay ?? end - qd : pf.foundedDay ?? end - qd;
  const step = Math.max(2, Math.round(qd / 3));
  const z = [start + step, start + 2 * step].filter((d) => d < end);
  const boardOpen = F.boardOpen(pf);
  const grade = (pf.grades ?? [])[0];
  const now = g.day;
  const phase = boardOpen ? (pf.reports > 0 && grade?.report === pf.reports && now - start <= 1 ? 'bilanz' : 'vorstand') : z[0] != null && now < z[0] ? 'initiativen' : now < end ? 'zwischenstand' : 'bericht';
  const marks = [];
  for (const x of pf.projects ?? []) {
    if (!Number.isFinite(x.stageEnd)) continue;
    const st = R.STAGES[x.kind]?.[x.stage];
    marks.push({ day: x.stageEnd, kind: 'project', label: `${x.name}: ${st?.label ?? 'Stufe'}`, area: 'geschaeft/projekte' });
  }
  if (pf.crisis) marks.push({ day: pf.crisis.due, kind: 'crisis', label: `Krisenfrist: ${R.CRISES[pf.crisis.kind]?.title ?? 'Krise'}`, area: 'geschaeft/lage' });
  if (pf.status === 'listed' && Number.isFinite(pf.agmDue) && pf.agmDueSeason === g.season?.n && g.agm?.state?.held?.[pf.symbol] !== g.season?.n) marks.push({ day: pf.agmDue, kind: 'agm', label: 'Hauptversammlung', area: 'vorstand/hv' });
  for (const d of z) marks.push({ day: d, kind: 'z', label: 'Zwischenstand', area: 'uebersicht' });
  return {
    start, end, day: now, phase, boardOpen, step,
    phases: [
      { id: 'bericht', label: 'Bericht', day: pf.reports > 0 ? start : null, done: pf.reports > 0 },
      { id: 'bilanz', label: 'Bilanz', day: pf.reports > 0 ? start : null, done: pf.reports > 0 && phase !== 'bilanz', grade: grade?.report === pf.reports ? grade.grade : null },
      { id: 'vorstand', label: 'Vorstandssitzung', day: pf.boardReport === pf.reports ? pf.boardDay ?? null : null, done: !boardOpen },
      { id: 'initiativen', label: 'Initiativen', day: null, done: phase === 'zwischenstand' || phase === 'bericht' },
      { id: 'zwischenstand', label: 'Zwischenstand', day: z[0] ?? null, done: z.length > 0 && now >= z.at(-1) },
      { id: 'next', label: 'Bericht', day: end, done: false },
    ],
    marks: marks.filter((m) => m.day >= start - 1 && m.day <= end + qd).sort((a, b) => a.day - b.day),
  };
}

// ====================================================================== Geführter Einstieg
/** „Deine ersten Schritte“ (erste zwei Quartale): Haken aus dem Spielstand, kurzes Warum, Sprungziel */
export function steps(F, pf, s) {
  if (!C.on(F) || pf.status === 'closed' || pf.status === 'ipo' || (pf.reports ?? 0) >= 3) return null;
  C.ensure(pf);
  const need = R.ENERGY[pf.sector]?.need ?? 0.05;
  const starts = (pf.products ?? []).filter((x) => x.plan).length;
  const list = [
    { id: 'board', t: 'Strategie festlegen', why: 'Mit der Gründung stehen die Hebel: Sie bestimmen Marge, Wachstum, Risiko – und das Investitionsbudget des Quartals. Ändern könnt ihr sie nach jedem Quartalsbericht.', done: true, area: 'vorstand' },
    { id: 'project', t: 'Erstes Projekt starten', why: `${starts ? `Eure ${starts} Startprodukte sind schon am Markt (Reiter „Produkte & Projekte“): Relaunch, Preisklasse und Nachfolger lassen sich sofort planen. ` : ''}Neue Produkte, die das Gewinnniveau über den Plan heben, entstehen aus Projekten${pf.firstProj ? ' – das erste läuft mit Startbonus (Stufen ein Viertel kürzer)' : ''}. Ein Projekt kann scheitern – klein oder mittel anfangen.`, done: (pf.projects?.length ?? 0) > 0 || (pf.projDone?.length ?? 0) > 0, area: 'geschaeft/projekte' },
    { id: 'team', t: 'Standort oder Personal', why: 'Ein zweiter Standort bringt Wachstum, eine Führungskraft bessere Projektchancen. Beides kostet – das Budget zeigt, was geht.', done: (pf.sites?.length ?? 1) > 1 || (pf.keys?.length ?? 0) > 0 || (pf.staff?.changed ?? -1) >= 0, area: 'personal/belegschaft' },
    { id: 'hedge', t: need >= 0.08 ? 'Energie absichern' : 'Absicherung: nur wenn nötig', why: need >= 0.08 ? `Energie macht etwa ${Math.round(need * 100)} % eurer Kosten aus – eine Absicherung glättet Preissprünge, kostet aber Gebühr.` : `Bei etwa ${Math.round(need * 100)} % Energiekosten lohnt eine Absicherung kaum – überspringen ist eine gute Entscheidung.`, done: need < 0.08 || (pf.hedges?.length ?? 0) > 0 || (pf.hedgeLog?.length ?? 0) > 0, area: 'finanzen/finanzierung' },
    { id: 'press', t: 'Pressemitteilung schreiben', why: 'Mitspieler sehen, was ihr vorhabt. Sie bewegt den Kurs nicht, aber das Interesse.', done: (pf.press?.length ?? 0) > 0, area: 'geschaeft/marke' },
    { id: 'report', t: 'Erste Zahlen abwarten', why: 'Mit dem Quartalsbericht zeigt sich, was eure Entscheidungen bewirken – Bilanz und Quartalsnote folgen sofort.', done: (pf.reports ?? 0) > 0, area: 'berichte' },
    { id: 'board2', t: 'Vorstandssitzung nach den Zahlen', why: 'Nach jedem Bericht legt der Vorstand Kurs und Budget für das neue Quartal fest.', done: (pf.reports ?? 0) > 0 && pf.boardReport === pf.reports && pf.reports >= 1, area: 'vorstand' },
  ];
  const done = list.filter((x) => x.done).length;
  if (done === list.length) return null;
  return { list, done, n: list.length };
}

// ====================================================================== Quartalsbericht
/** nach jedem Quartalsbericht (firm.js #afterReport, nach firminfo.reportEnd): Note, Glaubwürdigkeit, Budget */
export function reportEnd(F, pf, s, q, cred = null) {
  const g = F.g;
  const from = pf.qFrom ?? pf.foundedDay ?? g.day - (F.cfg.quarterDays ?? 21);
  const inQ = (d) => Number.isFinite(d) && d > from && d <= g.day;
  const b = [pf.budgetPrev, pf.budget].find((x) => x && x.q === pf.reports - 1) ?? null;
  const br = pf.bridge?.hist?.[0];
  const crises = (pf.crises ?? []).filter((x) => inQ(x.day));
  const done = (pf.projDone ?? []).filter((x) => inQ(x.day));
  const facts = {
    listed: pf.status === 'listed', surprise: q?.surprise, first: !br || br.prevLabel === 'Gründung' || pf.reports <= 1,
    opNow: br?.op, opPrev: br?.prevOp,
    // Paket 5: nach Geschäftsordnung entschiedene Krisen zählen weder als gelöst noch als verpasst
    crisesOk: crises.filter((x) => !x.auto && !x.go).length, crisesMissed: crises.filter((x) => x.auto && !x.go).length,
    launches: done.filter((x) => x.how === 'erfolgreich eingeführt').length, failed: done.filter((x) => x.how === 'gescheitert').length,
    adhocBad: (pf.adhoc ?? []).filter((a) => a.report === pf.reports - 1 && a.status === 'uncovered').length,
    notices: (pf.notices ?? []).filter((n) => inQ(n.day)).length,
    budgetOver: b?.over ?? 0, budgetUsed: b?.used ?? 0, budgetLimit: b?.limit ?? 0,
  };
  const gr = quarterGrade(facts);
  const row = { report: pf.reports, label: q?.label ?? '–', day: g.day, grade: gr.grade, pts: gr.pts, reasons: gr.reasons.slice(0, 5) };
  pf.grades = [row, ...(pf.grades ?? [])].slice(0, 8);
  pf.gradeSum = { n: (pf.gradeSum?.n ?? 0) + 1, pts: (pf.gradeSum?.pts ?? 0) + gr.pts, used: (pf.gradeSum?.used ?? 0) + (b?.limit ? Math.min(2, b.used / b.limit) : 0) };
  if (pf.status === 'listed') {
    const v = credScore(pf.trust, pf.credLog);
    pf.credHist = [...(pf.credHist ?? []), { day: g.day, label: row.label, v, missed: !!cred?.missed }].slice(-12);
  }
  pf.qFrom = g.day;
  return row;
}

// ====================================================================== Ansichten
/** vertraulich („Meine Firma“): Spielschleife, Budget, erste Schritte, Noten */
export function view(F, pf, s) {
  if (!s?.fund || pf.status === 'closed') return null;
  return {
    cycle: cycle(F, pf, s),
    budget: budgetView(F, pf, s),
    steps: steps(F, pf, s),
    grades: (pf.grades ?? []).slice(0, 4),
    cred: pf.status === 'listed' ? credPublic(pf) : null,
  };
}
/** Glaubwürdigkeit mit Verlauf (öffentlich, nur notiert) */
export function credPublic(pf) {
  const v = credScore(pf.trust, pf.credLog);
  return { v, label: credLabel(v), hist: (pf.credHist ?? []).map((x) => ({ day: x.day, label: x.label, v: x.v, missed: !!x.missed })), misses: pf.misses ?? 0 };
}
/** öffentlich: Noten des Vorstands (aus öffentlichen Ereignissen) */
export function publicView(F, pf) {
  return { grades: (pf.grades ?? []).slice(0, 4).map((x) => ({ label: x.label, grade: x.grade, reasons: x.reasons.slice(0, 3).map((y) => y.t) })), cred: pf.status === 'listed' ? credPublic(pf) : null };
}
/** Neuaufsetzen der Börse: Handelstage verschieben */
export function shiftDays(pf, d) {
  for (const k of ['qFrom']) if (Number.isFinite(pf[k])) pf[k] += d;
  for (const b of [pf.budget, pf.budgetPrev]) if (b) { if (Number.isFinite(b.from)) b.from += d; if (Number.isFinite(b.set)) b.set += d; }
  for (const x of [...(pf.grades ?? []), ...(pf.credHist ?? [])]) if (Number.isFinite(x.day)) x.day += d;
}
