// Staatshaushalt Wiboriens aufgeschlüsselt: Einnahmen nach Art, Ausgaben nach Bereich, Jahresabschluss und Hinweise.
//
// Wichtig: Diese Datei ändert NICHTS am Spielverlauf. Schulden, Defizit, Rating, Risikoaufschlag und Anleihezinsen
// rechnet government.js (#stepBudget) wie bisher. Hier wird nur aufgeteilt, was dort entsteht:
//   Defizit = strukturell + konjunkturell (BIP-Lücke) + Arbeitsmarkt + Zinsen      (alles in % des BIP p. a.)
// Die Aufteilung nimmt typische Anteile eines Zentralhaushalts als Grundlage, verschiebt sie mit Konjunktur und
// Energiepreisen und bucht die Kosten beschlossener Gesetze in den passenden Bereich (budgetcore.js). Der Posten
// „Verwaltung & Sonstiges“ ist der Ausgleich – so ergibt Ausgaben − Einnahmen immer genau das Defizit.
//
// Gesetzeskosten bauen sich nach dem Inkrafttreten über einige Wochen auf (LAW_PHASE_IN_RATE) und werden danach langsam
// gegenfinanziert (strukturell → CONSOLIDATION_TARGET mit CONSOLIDATION_RATE, Halbwertszeit eine Legislatur). Die hier
// geführten Anteile je Bereich laufen mit genau denselben Raten, damit die Zuordnung stimmig bleibt (docs/BALANCING.md,
// Abschnitt 61; vorher sofort voll wirksam und nach 29 Handelstagen halbiert).
//
// Gespeichert wird sparsam im Haushaltsstand (gov.budget.hh): nominales BIP, Gesetzesanteile je Bereich, die
// Bestandteile des letzten Tagesschritts, Jahressummen des laufenden Jahres und die letzten Jahresabschlüsse.
import { REV, EXP, BIP_START, areaOf, toMrd, fmtMrd } from '../public/js/budgetcore.js';
import { TREND_GDP } from './world.js';
import { noticeAll } from './notifyprefs.js';

export { areaOf };

/** Grundanteile in % des BIP (ohne Konjunktur, Gesetze und Zinsen) */
const BASE_REV = { inc: 10.5, corp: 3.0, vat: 7.5, nrg: 1.8, oth: 4.0 };
const BASE_EXP = { social: 12.0, edu: 3.2, def: 1.4, infra: 2.8, energy: 0.9, subs: 1.6 };
/** Konjunkturkomponente (BIP-Lücke): 60 % über weniger Steuern, 40 % über mehr Sozialausgaben */
const CYC_REV = { inc: 0.27, corp: 0.18, vat: 0.15 };
const CYC_SOCIAL = 0.4;
/** Arbeitsmarktkomponente: halb weniger Einkommensteuer, halb mehr Arbeitslosengeld */
const UN_INC = 0.5, UN_SOCIAL = 0.5;
const KEEP_YEARS = 6;

// ---------------------------------------------------------------- Zeitskalen des Haushalts (docs/BALANCING.md, Abschnitt 61)
/** Aufbau der Gesetzeskosten nach dem Inkrafttreten (je Spieljahr): Hälfte nach ≈ 29 Handelstagen, fast voll nach zwei Saisons */
export const LAW_PHASE_IN_RATE = 6;
/** Gegenfinanzierung neuer Lasten (je Spieljahr): Halbwertszeit ein halbes Spieljahr ≈ eine Legislatur (zwei Saisons) */
export const CONSOLIDATION_RATE = Math.LN2 / 0.5;
/**
 * Ziel der Gegenfinanzierung: strukturelles Defizit in % des BIP (Primärüberschuss). −2,5 statt −1: Weil neue Lasten jetzt
 * gut viermal so lange wirken, läge das Defizit mit −1 im Mittel bei knapp 3 % (gemessen 2,7 % statt 1,3 %); mit −2,5
 * bleibt es im Mittel nahe dem Wert, der die Schuldenquote hält (docs/BALANCING.md, Abschnitt 61).
 */
export const CONSOLIDATION_TARGET = -2.5;
/** Konjunktur- und Arbeitsmarktkomponente folgen den veröffentlichten Daten verzögert (Steuern und Sozialausgaben laufen nach) */
export const CYC_ADJUST_RATE = 4;
/** Anteil, der in einem Haushaltsschritt der Länge dt (Spieljahre) bei Rate r übergeht */
export const stepShare = (r, dt) => 1 - Math.exp(-r * Math.max(0, fin(dt)));
/** Konjunkturkomponente (BIP-Lücke) und Arbeitsmarktkomponente des Defizits aus veröffentlichten Daten (Zielwerte) */
export function cyclicalTargets(pub) {
  return { cyc: 0.5 * (TREND_GDP - fin(pub?.gdp, TREND_GDP)), un: 0.25 * (fin(pub?.unemployment, 5.8) - 5.8) };
}
const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
const r3 = (x) => Math.round(fin(x) * 1000) / 1000;
const nf = (x, d = 1) => fin(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const eurTxt = (x) => `${fin(x).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Abgeltungsteuer, die alle Hauptdepots in der laufenden Saison netto gezahlt haben (tax.js: acc.tax.paid) */
export function seasonPlayerTax(g) {
  let s = 0;
  for (const p of g.players?.values?.() ?? []) s += fin(p?.tax?.paid);
  return Math.round(s * 100) / 100;
}

/** Haushaltsstand anlegen bzw. ergänzen */
export function hhOf(b, g) {
  if (!b.hh || typeof b.hh !== 'object') b.hh = { gdpNom: BIP_START, laws: {}, ptax: g ? seasonPlayerTax(g) : 0, year: null, acc: null, years: [], alerts: {}, closed: null, parts: null };
  const h = b.hh;
  h.gdpNom = fin(h.gdpNom, BIP_START);
  h.laws ??= {};
  h.years ??= [];
  h.alerts ??= {};
  h.ptax = fin(h.ptax);
  return h;
}

/** Zugeständnis o. Ä. wirkt sofort (population.js): Kosten dem Bereich zuordnen */
export function noteLawCost(b, cost, area) {
  if (!Number.isFinite(cost) || !cost) return;
  const h = hhOf(b);
  const a = String(area ?? 'other');
  h.laws[a] = fin(h.laws[a]) + cost;
}

/** Gesetz tritt in Kraft (government.applyCost): Kosten kommen in den Aufbau (pending), je Bereich gemerkt */
export function noteLawPending(b, cost, area) {
  if (!Number.isFinite(cost) || !cost) return;
  const h = hhOf(b);
  h.pending ??= {};
  const a = String(area ?? 'other');
  h.pending[a] = fin(h.pending[a]) + cost;
}

/** Abgeltungsteuer der Spieler (tax.js, Einbehalt > 0, Erstattung < 0) – Summe über alle Saisons */
export function notePlayerTax(b, delta, g) {
  if (!Number.isFinite(delta) || !delta) return;
  const fresh = !b.hh;
  const h = hhOf(b, g);
  if (!fresh) h.ptax = Math.round((h.ptax + delta) * 100) / 100;   // frisch angelegt: die Saisonsumme enthält delta schon
}

/**
 * Aufteilung aus den Bestandteilen eines Haushaltsschritts. parts: {s, cyc, un, i, oil, gas, laws}; deficit: das
 * vom Spiel berechnete Defizit. Alle Werte in % des BIP. Garantiert: Σ Ausgaben − Σ Einnahmen = deficit.
 */
export function compute(parts, deficit) {
  const p = parts ?? {};
  const L = p.laws ?? {};
  const cyc = fin(p.cyc), un = fin(p.un);
  const law = (k) => fin(L[k]);
  // Energie: Mengensteuern sinken bei teurer Energie; der Preisanstieg bringt dafür mehr Mehrwertsteuer
  const nrgFactor = Math.min(1.3, Math.max(0.5, 1 - 0.25 * fin(p.oil) - 0.15 * fin(p.gas)));
  const nrgShift = BASE_REV.nrg * (nrgFactor - 1);
  const rev = {
    inc: BASE_REV.inc - CYC_REV.inc * cyc - UN_INC * un - law('r:inc'),
    corp: BASE_REV.corp - CYC_REV.corp * cyc - law('r:corp'),
    vat: BASE_REV.vat - CYC_REV.vat * cyc - nrgShift - law('r:vat'),
    nrg: BASE_REV.nrg + nrgShift - law('r:nrg'),
    oth: BASE_REV.oth - law('r:oth'),
  };
  const exp = {
    social: BASE_EXP.social + CYC_SOCIAL * cyc + UN_SOCIAL * un + law('social'),
    interest: fin(p.i),
    edu: BASE_EXP.edu + law('edu'),
    def: BASE_EXP.def + law('def'),
    infra: BASE_EXP.infra + law('infra'),
    energy: BASE_EXP.energy + law('energy'),
    subs: BASE_EXP.subs + law('subs'),
    other: 0,
  };
  // keine negativen Posten (z. B. nach vielen Aufhebungen): auf 0 setzen, der Ausgleich läuft über „Sonstiges“
  for (const k of Object.keys(rev)) rev[k] = Math.max(0, rev[k]);
  for (const k of Object.keys(exp)) exp[k] = Math.max(0, exp[k]);
  const sum = (o) => Object.values(o).reduce((a, x) => a + x, 0);
  const d = fin(deficit, fin(p.s) + cyc + un + fin(p.i));
  let other = d + sum(rev) - sum(exp);
  if (other < 0) { rev.oth += -other; other = 0; }
  exp.other = other;
  const totalRev = sum(rev), totalExp = sum(exp);
  return { rev, exp, totalRev, totalExp, deficit: totalExp - totalRev };
}

/** Bestandteile, falls noch kein Haushaltsschritt gelaufen ist (frischer Stand): aus dem aktuellen Zustand schätzen */
function estimateParts(gov) {
  const b = gov.budget, m = gov.g.macro ?? {}, pub = m.published ?? m;
  const y10 = fin(gov.g.assets?.curve?.().y10, 3);
  return {
    s: fin(b.structural), cyc: fin(b.cycS?.cyc, cyclicalTargets(pub).cyc), un: fin(b.cycS?.un, cyclicalTargets(pub).un),
    i: fin(b.debt) * (0.7 * 2.4 + 0.3 * y10) / 100, oil: fin(m.ext?.oil), gas: fin(m.ext?.gasCpi), laws: { ...(b.hh?.laws ?? {}) },
  };
}

const yearOf = (day, dpy) => Math.floor(Math.max(0, fin(day)) / Math.max(1, dpy)) + 1;

/**
 * Nach jedem Haushaltsschritt (government.#stepBudget, nach Defizit und Schulden): Bestandteile merken, Jahr
 * fortschreiben, nominales BIP wachsen lassen, Gesetzesanteile abklingen lassen, Hinweise und Jahresabschluss.
 * ctx: {s, cyc, un, i, dt, nominal} – genau die Werte, mit denen government.js das Defizit gerechnet hat.
 */
export function afterStep(gov, ctx) {
  const g = gov.g, b = gov.budget, h = hhOf(b, g);
  const ext = g.macro?.ext ?? {};
  h.parts = { s: fin(ctx.s), cyc: fin(ctx.cyc), un: fin(ctx.un), i: fin(ctx.i), oil: fin(ext.oil), gas: fin(ext.gasCpi), laws: { ...h.laws } };
  const bd = compute(h.parts, b.deficit);
  const dpy = Math.max(1, fin(g.cfg?.daysPerYear, 252));
  const y = yearOf(g.day, dpy);
  if (h.year == null || !h.acc) { h.year = y; h.acc = freshAcc(h, b); }
  else if (y !== h.year) {
    closeYear(gov, h);
    h.year = y;
    h.acc = freshAcc(h, b);
  }
  const a = h.acc;
  a.n++;
  for (const k of Object.keys(bd.rev)) a.rev[k] = fin(a.rev[k]) + bd.rev[k];
  for (const k of Object.keys(bd.exp)) a.exp[k] = fin(a.exp[k]) + bd.exp[k];
  a.def += bd.deficit;
  a.gdp += h.gdpNom;
  // nominales BIP wächst mit realem Wachstum + Inflation (dieselbe Rate wie die Schuldenquote in government.js)
  h.gdpNom = Math.min(1e6, Math.max(100, h.gdpNom * (1 + fin(ctx.nominal, 0.03) * fin(ctx.dt))));
  // Gesetzesanteile laufen wie das strukturelle Defizit: Aufbau aus h.pending, Gegenfinanzierung mit CONSOLIDATION_RATE
  const f = 1 - stepShare(CONSOLIDATION_RATE, ctx.dt), up = stepShare(LAW_PHASE_IN_RATE, ctx.dt);
  for (const k of Object.keys(h.laws)) { h.laws[k] *= f; if (!Number.isFinite(h.laws[k]) || Math.abs(h.laws[k]) < 1e-4) delete h.laws[k]; }
  for (const k of Object.keys(h.pending ?? {})) {
    const flow = fin(h.pending[k]) * up;
    h.laws[k] = fin(h.laws[k]) + flow;
    h.pending[k] = fin(h.pending[k]) - flow;
    if (!Number.isFinite(h.pending[k]) || Math.abs(h.pending[k]) < 1e-4) delete h.pending[k];
  }
  try { alerts(gov, h, dpy); } catch (e) { console.warn('[haushalt]', e.message); }
}

function freshAcc(h, b) { return { n: 0, rev: {}, exp: {}, def: 0, gdp: 0, debt0: r3(b.debt), ptax0: h.ptax }; }

/** Jahresabschluss: Durchschnitt der Tage, Meldung, Hinweis an alle (nach Einstellung) */
function closeYear(gov, h) {
  const g = gov.g, b = gov.budget, a = h.acc;
  if (!a || a.n < 1) return null;
  const avg = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r3(v / a.n)]));
  const rec = {
    y: h.year, day: g.day - 1, ts: g.clock?.now?.() ?? Date.now(), n: a.n,
    rev: avg(a.rev), exp: avg(a.exp), def: r3(a.def / a.n), gdp: Math.round((a.gdp / a.n) * 10) / 10,
    debt0: a.debt0, debt: r3(b.debt), ptax: Math.round((h.ptax - fin(a.ptax0)) * 100) / 100, rating: b.rating,
  };
  const prev = h.years[0] ?? null;
  rec.text = closeText(rec, prev);
  h.years.unshift(rec);
  if (h.years.length > KEEP_YEARS) h.years.length = KEEP_YEARS;
  h.closed = { y: rec.y, ts: rec.ts };
  g.metaDirty = true;
  try {
    g.addNews?.({ id: `haushalt-${rec.y}-${rec.ts}`, title: `Haushaltsabschluss Jahr ${rec.y}: ${rec.text}`, source: 'Finanzministerium', real: false, sentiment: 0, sectors: [], ts: rec.ts }, false);
    noticeAll(g, { kind: 'politics', title: `Haushaltsabschluss Jahr ${rec.y}`, text: rec.text, action: { polTab: 'haushalt' } });
  } catch (e) { console.warn('[haushalt]', e.message); }
  return rec;
}

const sumObj = (o) => Object.values(o ?? {}).reduce((x, v) => x + fin(v), 0);
const mrdOf = (pct, gdp) => fmtMrd(toMrd(pct, gdp));

function closeText(rec, prev) {
  const rv = sumObj(rec.rev), ex = sumObj(rec.exp);
  const parts = [`Einnahmen ${mrdOf(rv, rec.gdp)}, Ausgaben ${mrdOf(ex, rec.gdp)}, ${rec.def >= 0 ? 'Defizit' : 'Überschuss'} ${mrdOf(Math.abs(rec.def), rec.gdp)} (${nf(Math.abs(rec.def), 1)} % des BIP).`];
  parts.push(`Für Zinsen gingen ${mrdOf(rec.exp.interest, rec.gdp)} drauf.`);
  if (prev) {
    const dd = rec.def - prev.def;
    if (Math.abs(dd) >= 0.05) parts.push(`Das Defizit ${dd > 0 ? 'stieg' : 'sank'} gegenüber dem Vorjahr um ${nf(Math.abs(dd), 1)} Prozentpunkte.`);
    else parts.push('Das Defizit blieb gegenüber dem Vorjahr nahezu gleich.');
  }
  parts.push(`Schuldenquote ${nf(rec.debt, 1)} %, Rating ${rec.rating ?? '–'}.`);
  if (rec.ptax) parts.push(`Die Abgeltungsteuer der Spieler brachte ${eurTxt(rec.ptax)}.`);
  return parts.join(' ');
}

/** Hinweise bei auffälligen Änderungen – sparsam: je Art höchstens zweimal im Jahr, insgesamt mit Abstand */
function alerts(gov, h, dpy) {
  const g = gov.g, b = gov.budget, hist = b.history ?? [];
  const day = fin(g.day);
  const last = Math.max(0, ...Object.values(h.alerts).map((x) => fin(x)));
  if (day - last < Math.max(2, dpy / 8) && last) return;
  const ago = (n) => { for (let i = hist.length - 1; i >= 0; i--) if (hist[i].day <= day - n) return hist[i]; return null; };
  const cur = hist.at(-1);
  if (!cur) return;
  const ok = (k) => !h.alerts[k] || day - h.alerts[k] >= dpy / 2;
  const say = (k, title, sentiment = 0) => {
    h.alerts[k] = day;
    g.addNews?.({ id: `haushalt-${k}-${day}-${g.clock?.now?.() ?? Date.now()}`, title, source: 'Finanzministerium', real: false, sentiment, sectors: [], ts: g.clock?.now?.() ?? Date.now() }, false);
    g.metaDirty = true;
  };
  const q = ago(Math.max(2, Math.round(dpy / 4)));
  if (q && Number.isFinite(q.i) && Number.isFinite(cur.i) && ok('zins')) {
    const d = cur.i - q.i;
    if (d >= 0.3) return say('zins', `Zinslast steigt: Wiborien zahlt jetzt ${mrdOf(cur.i, h.gdpNom)} Zinsen im Jahr (${nf(cur.i, 1)} % des BIP, vor einem Vierteljahr ${nf(q.i, 1)} %)`);
    if (d <= -0.3) return say('zins', `Zinslast sinkt: Wiborien zahlt nur noch ${mrdOf(cur.i, h.gdpNom)} Zinsen im Jahr (${nf(cur.i, 1)} % des BIP, vor einem Vierteljahr ${nf(q.i, 1)} %)`);
  }
  const e = ago(Math.max(2, Math.round(dpy / 8)));
  if (e && Number.isFinite(e.deficit) && ok('defizit')) {
    const d = cur.deficit - e.deficit;
    if (Math.abs(d) >= 1) return say('defizit', `Defizit ${d > 0 ? 'springt' : 'fällt deutlich'}: Neuverschuldung jetzt ${nf(cur.deficit, 1)} % des BIP (${mrdOf(Math.abs(cur.deficit), h.gdpNom)} im Jahr), zuvor ${nf(e.deficit, 1)} %`);
  }
  return null;
}

/** Ansicht für die Politik-Seite und die MCP-Schnittstelle */
export function budgetView(gov) {
  const g = gov.g, b = gov.budget, h = hhOf(b, g);
  const parts = h.parts ?? estimateParts(gov);
  const bd = compute(parts, b.deficit);
  const gdp = h.gdpNom;
  const dpy = Math.max(1, fin(g.cfg?.daysPerYear, 252));
  const prev = h.years[0] ?? null;
  const row = ([k, label, hint], side) => {
    const pct = side === 'rev' ? bd.rev[k] : bd.exp[k];
    const pv = prev ? (side === 'rev' ? prev.rev?.[k] : prev.exp?.[k]) : null;
    return { k, label, hint, pct: r3(pct), mrd: Math.round(toMrd(pct, gdp) * 10) / 10, prev: Number.isFinite(pv) ? r3(pv) : null };
  };
  const season = seasonPlayerTax(g);
  const revEur = toMrd(bd.totalRev, gdp) * 1e9;
  const laws = Object.entries(parts.laws ?? {}).filter(([, v]) => Math.abs(v) >= 0.005).map(([area, pct]) => ({ area, pct: r3(pct), mrd: Math.round(toMrd(pct, gdp) * 10) / 10 })).sort((x, y) => Math.abs(y.pct) - Math.abs(x.pct));
  return {
    gdpNom: Math.round(gdp * 10) / 10, year: h.year ?? yearOf(g.day, dpy), dayInYear: ((fin(g.day) % dpy) + 1), daysPerYear: dpy,
    rev: REV.map((x) => row(x, 'rev')), exp: EXP.map((x) => row(x, 'exp')),
    totalRev: r3(bd.totalRev), totalExp: r3(bd.totalExp), deficit: r3(bd.deficit), deficitMrd: Math.round(toMrd(bd.deficit, gdp) * 10) / 10,
    debtMrd: Math.round(toMrd(b.debt, gdp)),
    split: { structural: r3(parts.s), cyclical: r3(fin(parts.cyc) + fin(parts.un)), interest: r3(parts.i), primary: r3(bd.deficit - bd.exp.interest), pending: r3(b.pending) },
    laws,
    playerTax: { season, total: Math.max(season, h.ptax), shareOfRevenue: revEur > 0 ? Math.max(season, h.ptax) / revEur * 100 : 0 },
    prev: prev ? { y: prev.y, totalRev: r3(sumObj(prev.rev)), totalExp: r3(sumObj(prev.exp)), deficit: prev.def, gdp: prev.gdp, debt: prev.debt, ptax: prev.ptax, interest: prev.exp?.interest ?? null } : null,
    years: h.years.map((x) => ({ y: x.y, totalRev: r3(sumObj(x.rev)), totalExp: r3(sumObj(x.exp)), deficit: x.def, gdp: x.gdp, debt: x.debt, interest: x.exp?.interest ?? null, ptax: x.ptax })),
    lastClose: h.closed ?? null,
  };
}

/** Abschnitt „Haushaltsabschluss“ für die Börsenzeitung – nur in der ersten Ausgabe nach dem Abschluss */
export function pressSection(gov, since = 0) {
  const h = gov?.budget?.hh;
  const rec = h?.years?.[0];
  if (!rec || !h.closed || h.closed.y !== rec.y || !(rec.ts >= since)) return null;
  return {
    title: `Haushaltsabschluss Jahr ${rec.y}`,
    text: `Das Finanzministerium hat das Haushaltsjahr ${rec.y} abgeschlossen. ${rec.text}`,
    facts: { jahr: rec.y, abschluss: rec.text },
  };
}
