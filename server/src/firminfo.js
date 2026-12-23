// Spielerfirmen: Überblick und Kommunikation – Terminkalender „Als Nächstes“, Gewinnbrücke je Quartal, Zwischenstände
// zwischen den Quartalen, Gründer-Coach und eigene Pressemitteilungen.
//
// Grundsatz: mehr Verständnis, kein neuer Vorteil. Alles hier stammt aus Zahlen, die es schon gibt; nichts ändert Gewinn,
// Kurs oder Kasse. Die Gründergruppe sieht alles, Mitspieler nur die grobe Gewinnbrücke (Grundgeschäft und
// Sondereffekte, erst nach den Zahlen) und die Pressemitteilungen. Pressemitteilungen haben keine Kurswirkung
// (sentiment 0, ohne Neubewertung); kursrelevante Meldungen laufen weiter nur über die festen Ad-hoc-Bausteine.
//
// Andockstellen: firmops.mut (Ursache je Buchung → track), firm.js (#afterReport → reportStart/reportEnd, newDay → day,
// Ansichten, Aktionen), game/admin.js (Moderation der Pressemitteilungen), todo.js („Mein Tag“ über registerTodo).
//
// Gewinnbrücke: „Ergebnis“ = operativer Quartalsgewinn (Gewinn je Aktie × Aktien) + Sondereffekte des Quartals (alle
// Buchungen der Steuerung in der Firmenkasse, firmops.book). Zwischen zwei Berichten wird je Ursache gemerkt,
//  – wie viel gebucht wurde (Sondereffekt; zählt zum Quartal, dessen Bericht gerade abgeschlossen wird) und
//  – wie stark sich der erwartete Quartalsgewinn verschoben hat (Gewinnniveau; zählt zum nächsten operativen Gewinn).
// Was der operative Gewinn darüber hinaus ändert (Wachstum, Konjunktur, Überraschung, Strategie), ist „Grundgeschäft und
// Markt“; Rundungen landen in „Sonstiges und Rundung“. So ist die Summe der Teile immer genau die Veränderung.
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as X from './firmmarket.js';
import * as M from './firmmodel.js';
import * as G from './firmgov.js';
import { INSTRUMENTS } from './assets.js';
import { registerTodo } from './todo.js';
import { checkFirmText, DESC_FIGURE_RE, START_CASH } from './firm.js';
import { clamp, cleanText, r2, uid, plural } from './util.js';
import * as A from './firmai.js';
import { SECTORS } from './world.js';
import { offRender } from './offtext/index.js';
import { anlassVon } from './offtext/corpus/c-spieler/presse.js';   // KI-Texte: Vorstandsbrief, Coach, Börsenzeitung, Vorprüfung
import * as EXT from './firmplus.js';   // [Paket Strategie] Termine und offene Entscheidungen
import * as P1 from './firmpaket1.js';   // Paket 1: offene Entscheidungen (Telefonkonferenz, Großkunden, Patente)
import * as ACC from './firmacc.js';
import * as Z from './firmzahl.js';   // eine Zahl je Größe: berichtet, bereinigt, Sondereffekte, Buchungen der Steuerung   // Schattenbuchhaltung: Ursache der laufenden Buchung, Änderungen des Gewinnniveaus

const mio = (x) => Z.mioTxt(x);   // wie die Anzeige: Mio. € ab 50 Tsd. €, sonst Tsd. € (firmzahl.js)
const pctS = (x, d = 0) => `${(x * 100).toLocaleString('de-DE', { maximumFractionDigits: d })} %`;
const BASE = Object.fromEntries(INSTRUMENTS.map((i) => [i.symbol, i.price]));
const HEDGE_SYM = { gas: 'GAS', oel: 'OEL', usd: 'USD' };

// ====================================================================== Gewinnbrücke
/** Ursachen in fester Reihenfolge (Schlüssel → Bezeichnung) */
export const BRIDGE = [
  ['markt', 'Grundgeschäft und Markt'], ['projekte', 'Projekte'], ['produkte', 'Produkte'], ['energie', 'Energie und Dollar'], ['absicherung', 'Absicherungen'],
  ['personal', 'Löhne und Personal'], ['standorte', 'Standorte'], ['krisen', 'Krisen'], ['marke', 'Marke und Werbung'],
  ['foerderung', 'Förderung'], ['staat', 'Staatsaufträge'], ['preiskampf', 'Preiskampf'], ['partner', 'Lieferverträge und Joint Ventures'],
  ['zinsen', 'Zinsen und Anleihen'], ['fuehrung', 'Führungskräfte'], ['zukauf', 'Zukäufe'], ['patente', 'Patente und Lizenzen'], ['kunden', 'Großkunden'],   // Paket 1
  // [Paket Strategie] firmesg.js, firmabroad.js, firmsubs.js, firmlabor.js
  ['verantwortung', 'Nachhaltiger Umbau und Ruf'], ['ausland', 'Auslandsmärkte und Wechselkurse'], ['toechter', 'Tochterfirmen'], ['tarif', 'Tarifrunde und Fluktuation'],
  // Lieferkette (firmsc.js, docs/LIEFERKETTE.md 2.10): Abweichungen vom Plan je Bereich
  ['einkauf', 'Einkauf und Lieferanten'], ['logistik', 'Lager, Logistik und Kapitalbindung'], ['vertrieb', 'Vertrieb, Rabatte und Zahlungsziele'],
  ['sonst', 'Sonstiges und Rundung'],
];
const KEYS = new Set(BRIDGE.map(([k]) => k));
const BRIDGE_LBL = Object.fromEntries(BRIDGE);
/** Quartale nach Bezeichnung (Gewinnbrücke in den Begriffen der Anzeige) */
const quarterMap = (s) => new Map((s?.fund?.quarters ?? []).map((q) => [q.label, q]));
const HIST = 4;

function bstate(pf) {
  pf.bridge ??= { bk: {}, lv: {}, lvQ: null, prev: null, hist: [] };
  return pf.bridge;
}
/** erwarteter Quartalsgewinn in € ohne Prognose-Aufschlag des Vorstands */
export function expE(s) {
  const f = s?.fund;
  if (!f) return 0;
  return (f.consensus / (1 + (f.gbias ?? 0))) * (s.shares ?? 0);
}
/** Ursache für eine Buchung bzw. Änderung des Gewinnniveaus merken (Sondereffekt in €, Gewinnniveau in € je Quartal) */
export function noteBridge(pf, key, booked = 0, level = 0) {
  const k = KEYS.has(key) && key !== 'markt' ? key : 'sonst';
  const b = bstate(pf);
  if (Number.isFinite(booked) && booked) { b.bk[k] = (b.bk[k] ?? 0) + booked; cashNote(pf, k, booked); dayBook(pf, k, booked); }
  if (Number.isFinite(level) && level) b.lv[k] = (b.lv[k] ?? 0) + level;
}

/**
 * Tageszahlen (firmdaily.js): Buchung dem heutigen Eintrag zuschreiben, nach einem Bericht bis zum nächsten Tagestakt
 * vormerken. Hier statt in firmdaily.js, damit firminfo.js nicht von firmdaily.js abhängt (firmdaily liest firminfo).
 * Eintrag: [Handelstag, Quartal, Umsatz, operatives Ergebnis, Buchungen, {Ursache: €}]
 */
function dayBook(pf, k, v) {
  if (!pf || pf.status === 'closed') return;
  const D = (pf.daily ??= { log: [], cr: null });
  D.log ??= [];
  const e = D.log.at(-1);
  if (e && !(D.cr != null && e[1] <= D.cr)) {
    e[4] = (e[4] ?? 0) + v;
    e[5] ??= {};
    e[5][k] = (e[5][k] ?? 0) + v;
  } else {
    D.pend ??= { b: 0, k: {} };
    D.pend.b += v;
    D.pend.k[k] = (D.pend.k[k] ?? 0) + v;
  }
}

// ====================================================================== Kasse: Geldfluss je Quartal
// Die Kasse einer Firma ist ein Bilanzwert (credit.js): Sie folgt dem Gewinn, den Buchungen der Steuerung und dem
// Verschuldungsziel (Hebel „Verschuldung“). Zwischen zwei Berichten merken wir, was die Kasse bewegt hat – Buchungen je
// Ursache, Einlagen, Ausschüttungen, Börsengang. Was übrig bleibt, ist ehrlich als „Kredite, Investitionen und
// Abschreibungen“ ausgewiesen: die Anpassung an das Verschuldungsziel. Nichts davon wird erfunden.
const CASH_LBL = {
  ...Object.fromEntries(BRIDGE), kapital: 'Einlagen und Kapitalerhöhungen', ipo: 'Erlös aus dem Börsengang',
  ausschuettung: 'Ausschüttungen an die Inhaber', rueckkauf: 'Aktienrückkauf', anleihe: 'Anleihen (Ausgabe, Rückzahlung)',
  verguetung: 'Vergütung des Vorstands', lobby: 'Lobbyarbeit',
};
const cashOf = (s) => (s?.fund?.bs && !s.fund.bs.bank ? s.fund.bs.cash ?? 0 : null);
const debtOf = (s) => (s?.fund?.bs && !s.fund.bs.bank && Number.isFinite(s.fund.bs.debt) ? s.fund.bs.debt : null);
/** Geldbewegung zwischen zwei Berichten merken (amount in €, positiv = in die Kasse) */
export function cashNote(pf, key, amount) {
  if (!pf || !Number.isFinite(amount) || !amount) return;
  pf.cashFlow ??= { start: null, items: {} };
  pf.cashFlow.items[key] = (pf.cashFlow.items[key] ?? 0) + amount;
}
/** Anfangsstand der Kasse festhalten (Gründung, ältere Stände beim ersten Tagestakt) */
export function cashStart(pf, s) {
  const c = cashOf(s);
  pf.cashFlow = { start: c, debt0: debtOf(s), items: pf.cashFlow?.start == null ? {} : pf.cashFlow.items ?? {} };
}
/**
 * Anfangsstand nachtragen, wo er fehlt (start null). So entstand es: Der Geldfluss wird erst seit „Meine Firma, Phase 1“
 * (0.84) gemerkt. Bei älteren Firmen legte die erste gemerkte Buchung (z. B. Führungskräfte) den Geldfluss ohne
 * Anfangsstand an, day() ergänzte ihn danach nicht mehr – „Seit der Gründung“ zeigte nur diese eine Buchung, Förderung
 * und Projektzahlungen davor fehlten, und ohne Anfangsstand auch der Rest. Vor dem ersten Quartalsbericht („seit der
 * Gründung“) wird der Anfangsstand aus der Gründereinlage rekonstruiert (Kassenanteil wie bei der Gründung), Förderung, Projektzahlungen und Einlagen der
 * Mitgründer aus den Firmendaten; was dann noch fehlt, steht als nicht zugeordneter Rest da. Nach einem Bericht gilt
 * der heutige Stand abzüglich der gemerkten Posten.
 * @returns {boolean} ob nachgetragen wurde
 */
export function ensureCashStart(pf, s) {
  const now = cashOf(s);
  if (now == null || (pf.cashFlow && pf.cashFlow.start != null)) return false;
  const items = { ...(pf.cashFlow?.items ?? {}) };
  const sc = pf.scale ?? 1;
  if (!(pf.reports > 0)) {
    const hs = Object.values(pf.holders ?? {});
    const founder = hs.filter((h) => h.role === 'founder').reduce((a, h) => a + (h.paid ?? 0), 0) * sc * START_CASH;   // wie firm.js #makeShadow
    const others = hs.filter((h) => h.role !== 'founder').reduce((a, h) => a + (h.paid ?? 0), 0) * sc;
    const atLeast = (k, v) => { if (Math.abs(v) > Math.abs(items[k] ?? 0)) items[k] = v; };
    atLeast('kapital', others);
    atLeast('foerderung', (pf.subsidy?.amount ?? 0) + (pf.subsHist ?? []).filter((x) => x.how !== 'zurückgefordert').reduce((a, x) => a + (x.amount ?? 0), 0));
    atLeast('projekte', -(pf.projects ?? []).reduce((a, x) => a + (x.spent ?? 0), 0));
    if (founder > 0) { pf.cashFlow = { start: founder, items }; return true; }
  }
  pf.cashFlow = { start: now - Object.values(items).reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0), items };
  return true;
}
/** Gebuchte Quartalszahlen festschreiben, bevor sich die Zahl der Aktien ändert (Börsengang, Einlage, Kapitalerhöhung) */
export function freezeQuarters(s) {
  for (const q of s?.fund?.quarters ?? []) if (!Number.isFinite(q.op) && Number.isFinite(q.eps)) q.op = Math.round(q.eps * (s.shares ?? 0));
}
/** Kassenbewegungen je Ursache aus dem Hauptbuch (Stufe 2): Bezeichnungen wie in der Kassenbrücke */
const LEDGER_LBL = {
  markt: 'Laufendes Geschäft (Umsatz minus bezahlte Kosten)', steuern: 'Steuern', zinsen: 'Zinsen und Kupons', investition: 'Investitionen in Anlagen',
  treasury: 'Kredite (Aufnahme und Tilgung, Verschuldungsziel)', umlauf: 'Umlaufvermögen (Vorräte, Forderungen, Lieferanten)', dividende: 'Dividende',
  gruendung: 'Gründungsinvestition', beteiligung: 'Beteiligungen', abschluss: 'Abschluss', eroeffnung: 'Eröffnung', sanierung: 'Schuldenschnitt', bank: 'Bankgeschäft',
};
/** Bezeichnung einer Ursache der Kassenbewegung (Hauptbuch und gemerkte Bewegungen) */
export const ledgerLabel = (k) => LEDGER_LBL[k] ?? CASH_LBL[k] ?? 'Sonstiges';
const ledgerRows = (kasse) => ACC.cashRows(kasse).map((r) => ({ k: r.k, label: ledgerLabel(r.k), v: r.v }));
const onLedger = (pf, s) => !!(pf?.acc && s?.fund?.bs?.accV && !s.fund.bs.bank);
/**
 * Kassenbrücke des Quartals. Mit Hauptbuch (Stufe 2) aus dem Journal: Kasse zu Beginn und am Ende des abgeschlossenen
 * Quartals, jede Zahlung nach Ursache – die Posten ergeben genau die Veränderung (kein Rest). Sonst aus den gemerkten
 * Bewegungen, der Rest als Kredite und Investitionen.
 */
function cashFlowEnd(pf, s, op, day = null) {
  const to = cashOf(s);
  const cf = pf.cashFlow;
  let out = null;
  const rep = onLedger(pf, s) ? pf.acc.hist.at(-1) : null;
  if (rep && rep.kasse && (day == null || rep.day === day)) {
    const rows = ledgerRows(rep.bridge?.kasse);
    out = { from: Math.round(rep.kasse.from), to: Math.round(rep.kasse.to), op: 0, rows, rest: 0, ledger: true, kf: rep.kf?.direct ?? null };
    // Rundung der Posten auf volle € dem größten Posten zuschlagen: die Brücke geht ohne Rest auf
    const rest = out.to - out.from - rows.reduce((a, r) => a + r.v, 0);
    if (rows.length) rows[0].v += rest; else out.rest = rest;
  } else if (cf && cf.start != null && to != null) {
    const rows = Object.entries(cf.items ?? {}).map(([k, v]) => ({ k, label: CASH_LBL[k] ?? 'Sonstiges', v: Math.round(v) })).filter((r) => r.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
    const known = Math.round(op) + rows.reduce((a, r) => a + r.v, 0);
    out = { from: Math.round(cf.start), to: Math.round(to), op: Math.round(op), rows };
    out.rest = out.to - out.from - known;
    splitRest(out, cf, s);
  }
  pf.cashFlow = { start: to, debt0: debtOf(s), items: {} };
  return out;
}
/**
 * Rest der Kassenbrücke aufteilen (nur Anzeige): Kreditaufnahme bzw. Tilgung = Veränderung der Schulden seit dem
 * Anfangsstand; der Rest sind Investitionen und übrige Bilanzbewegungen (Abschreibungen kosten kein Geld – sie sind im
 * Gewinn abgezogen und hier gegengerechnet). Ohne gemerkten Schuldenstand bleibt es bei einem Posten.
 */
function splitRest(out, cf, s) {
  const d1 = debtOf(s);
  if (!Number.isFinite(cf?.debt0) || d1 == null) return out;
  out.credit = Math.round(d1 - cf.debt0);
  out.invest = out.rest - out.credit;
  return out;
}
/** Änderung an den Zahlen ausführen und ihre Wirkung der Ursache zuschreiben (firmops.mut) */
export function track(pf, s, fn, why) {
  if (!pf || !s?.fund) return fn();
  const e0 = expE(s), b0 = pf.ctlBook ?? 0;
  try { return ACC.withWhy(why, fn); } finally {
    const lv = expE(s) - e0;
    noteBridge(pf, why, ((pf.ctlBook ?? 0) - b0) * (pf.scale ?? 1), lv);
    ACC.onLevel(pf, why, lv);   // Schattenbuchhaltung: Änderung des Gewinnniveaus nur merken
  }
}
/** Quartalsbericht beginnt (vor Schritt C): Gewinnniveau-Änderungen bis hierher gehören zu diesem Quartal */
export function reportStart(pf, s, q) {
  const b = bstate(pf);
  b.lvQ = b.lv;
  b.lv = {};
  b.opNow = (q?.eps ?? 0) * (s?.shares ?? 0);
}
const sumOf = (o) => Object.values(o ?? {}).reduce((a, x) => a + (Number.isFinite(x) ? x : 0), 0);
/** Brücke aus Vorquartal, operativem Gewinn, Gewinnniveau- und Sondereffekten (reine Rechnung, für Tests) */
export function computeBridge({ prevOp = 0, prevBk = {}, op = 0, bk = {}, lv = {} }) {
  const parts = {};
  const add = (k, v) => { if (Number.isFinite(v) && v) parts[k] = (parts[k] ?? 0) + v; };
  let sumLv = 0;
  for (const [k, v] of Object.entries(lv)) { add(k, v); sumLv += v; }
  add('markt', op - prevOp - sumLv);
  for (const k of new Set([...Object.keys(bk), ...Object.keys(prevBk)])) add(k, (bk[k] ?? 0) - (prevBk[k] ?? 0));
  const from = Math.round(prevOp + sumOf(prevBk)), to = Math.round(op + sumOf(bk));
  const rows = BRIDGE.filter(([k]) => k !== 'sonst' && Math.round(parts[k] ?? 0) !== 0).map(([k, label]) => ({ k, label, v: Math.round(parts[k]) }));
  const rest = to - from - rows.reduce((a, r) => a + r.v, 0);
  if (rest) rows.push({ k: 'sonst', label: 'Sonstiges und Rundung', v: rest });
  return { from, to, rows, op: Math.round(op), special: Math.round(sumOf(bk)), prevOp: Math.round(prevOp), prevSpecial: Math.round(sumOf(prevBk)) };
}
/** Quartalsbericht abgeschlossen (nach Schritt C): Brücke festhalten, Zähler zurücksetzen, Zwischenstand „Zahlen“ */
export function reportEnd(F, pf, s, q) {
  const b = bstate(pf);
  const op = b.opNow ?? (q?.eps ?? 0) * (s?.shares ?? 0);
  let prev = b.prev;
  if (!prev) {
    const qs = s?.fund?.quarters ?? [];
    const pq = qs.length >= 2 ? qs.at(-2) : null;
    prev = pq ? { op: Number.isFinite(pq.op) ? pq.op : pq.eps * s.shares, bk: {}, label: pq.label } : { op: 0, bk: {}, label: 'Gründung' };
  }
  const out = { label: q?.label ?? '–', prevLabel: prev.label, day: F.g.day, ...computeBridge({ prevOp: prev.op, prevBk: prev.bk ?? {}, op, bk: b.bk, lv: b.lvQ ?? {} }) };
  // Sondereffekte dieses Quartals je Ursache (absolut) und die des Vorquartals: der Brief nennt erst die Einmaleffekte,
  // dann die Veränderungen
  out.bk = Object.fromEntries(Object.entries(b.bk).map(([k, v]) => [k, Math.round(v)]).filter(([, v]) => v));
  out.prevBk = prev.bk ?? {};
  // Quartalszahlen festschreiben: operativer Gewinn und Sondereffekte zum Zeitpunkt des Berichts (ändern sich später
  // nicht mehr, auch wenn neue Aktien hinzukommen)
  if (q) { q.op = Math.round(op); q.sp = out.special; }
  try { out.cash = cashFlowEnd(pf, s, op, F.g.day); } catch (e) { console.warn('[firma/kasse]', e.message); }
  b.hist = [out, ...(b.hist ?? [])].slice(0, HIST);
  // Vorstandsbrief: Brücke in Worten (vertraulich; notiert zusätzlich öffentlich aus der groben Brücke)
  // Brief in den Begriffen der Anzeige (firmzahl.js): mit Hauptbuch vom berichteten Ergebnis zum berichteten Ergebnis
  try {
    const v = Z.bridgeView(out, quarterMap(s), BRIDGE_LBL);
    const pv = v.ledger ? { ...v, bk: null, prevBk: null } : v;
    A.letter(F, pf, out, pf.status === 'listed' ? Z.coarseView(v) : null, pv);
  } catch (e) { console.warn('[firma/ki]', e.message); }
  b.prev = { op, bk: Object.fromEntries(Object.entries(b.bk).map(([k, v]) => [k, Math.round(v)])), label: out.label };
  b.bk = {};
  b.lvQ = null;
  b.opNow = null;
  try { snapshot(F, pf, s, 'q', out); } catch (e) { console.warn('[firma/info]', e.message); }
  return out;
}
/** öffentliche, grobe Fassung (Firmenporträt): Grundgeschäft (bereinigt) und Sondereffekte, Begriffe wie firmzahl.js */
function bridgePublic(F, pf) {
  const x = pf.bridge?.hist?.[0];
  if (!x) return null;
  return { ...Z.coarseView(Z.bridgeView(x, quarterMap(F.stockOf?.(pf)), BRIDGE_LBL)), letter: x.pubLetter ?? null };
}

// ====================================================================== Zwischenstand (Monatszahlen)
const qdOf = (F) => Math.max(3, F.cfg.quarterDays ?? 21);
const stepOf = (F) => Math.max(2, Math.round(qdOf(F) / 3));
/** erwarteter Quartalsgewinn, wie ihn der Vorstand kennt: notiert ohne eigene Prognose und Ad-hoc-Meldungen (keine Insiderwahrheit) */
export function knownE(pf, s) {
  const f = s?.fund;
  if (!f) return 0;
  if (pf.status === 'listed') return (f.consensus / (1 + (pf.guideB ?? 0)) / (pf.qAdj ?? 1)) * s.shares;
  return expE(s);
}
/** vorhandene Hochrechnung: notiert die vertrauliche aus firmgov.js, Startup die feststehende Abweichung kurz vor den Zahlen */
export function projection(pf, s) {
  if (pf.status === 'listed') return pf.preDay != null && Number.isFinite(pf.proj) ? pf.proj : null;
  const pre = s?.fund?.pre;
  return pre ? r2((1 + pre.surprise) / (pre.cutF ?? 1) - 1) : null;
}
function snapshot(F, pf, s, kind = 'z', rep = null) {
  const g = F.g, f = s?.fund;
  if (!f) return null;
  const qd = qdOf(F);
  const since = Math.max(0, g.day - (pf.lastReportDay ?? pf.foundedDay ?? g.day));
  const lastQ = f.quarters?.at(-1);
  const E = knownE(pf, s);
  const lastOp = lastQ ? lastQ.eps * s.shares : 0;
  const revQ = lastQ?.revenue != null ? lastQ.revenue * (lastOp > 0 ? clamp(E / lastOp, 0.5, 2) : 1) : null;
  const x = {
    day: g.day, kind, report: pf.reports,
    revenue: kind === 'q' ? lastQ?.revenue ?? null : revQ != null ? r2(revQ * clamp(since / qd, 0, 1)) : null,
    revQ: kind === 'q' ? lastQ?.revenue ?? null : revQ != null ? r2(revQ) : null,
    E: Math.round(kind === 'q' && rep ? rep.op : E), proj: kind === 'q' ? null : projection(pf, s),
    cash: f.bs && !f.bs.bank ? Math.round(f.bs.cash ?? 0) : null, eq: Math.round(f.bs?.eq ?? 0),
    mood: pf.staff?.mood ?? null, brand: pf.brand?.value ?? null,
    projCost: Math.round(-(pf.bridge?.bk?.projekte ?? 0)), projects: pf.projects?.length ?? 0,
  };
  pf.monthly = [...(pf.monthly ?? []), x].slice(-12);
  return x;
}
function monthlyView(F, pf, s) {
  const g = F.g, f = s?.fund;
  const step = stepOf(F);
  const since = g.day - (pf.lastReportDay ?? g.day);
  const nextZ = since < step ? (pf.lastReportDay ?? g.day) + step : since < 2 * step ? (pf.lastReportDay ?? g.day) + 2 * step : null;
  return {
    list: pf.monthly ?? [], step, next: nextZ != null && f && nextZ < f.nextEarningsDay ? nextZ : null,
    insider: pf.status === 'listed',
  };
}

// ====================================================================== Terminkalender „Als Nächstes“
/** Handelstag des Quartalsberichts Nummer n (pf.reports zählt die bisherigen) */
function repDay(F, pf, s, n) {
  const f = s?.fund;
  if (!f) return null;
  return f.nextEarningsDay + Math.max(0, n - pf.reports - 1) * qdOf(F);
}
/** alle Fristen der eigenen Firma, sortiert (level: warn = rot, hint = gelb, null = neutral) */
export function calendar(F, pf, s) {
  C.ensure(pf); X.ensure(pf);
  const g = F.g, f = s?.fund, cfg = F.cfg;
  if (!f || pf.status === 'closed') return [];
  const out = [];
  const add = (day, kind, title, detail = '', level = null) => { if (Number.isFinite(day)) out.push({ day, in: day - g.day, kind, title, detail, level }); };
  const listed = pf.status === 'listed';
  const nextRep = f.nextEarningsDay;
  if (pf.status !== 'ipo') add(nextRep, 'report', 'Quartalszahlen', F.boardOpen(pf) ? 'Die Vorstandssitzung dieses Quartals ist noch offen – danach beginnt ein neues Quartal.' : 'Danach ist die Vorstandssitzung für das neue Quartal offen.');
  if (pf.crisis) {
    const C0 = R.CRISES[pf.crisis.kind];
    const left = pf.crisis.due - g.day;
    add(pf.crisis.due, 'crisis', `Krisenfrist: ${C0?.title ?? 'Krise'}`, left <= 0 ? 'Heute entscheiden – sonst gilt automatisch die schlechteste Reaktion.' : left === 1 ? 'Frist morgen – sonst gilt automatisch die schlechteste Reaktion.' : 'Ohne Entscheidung gilt die schlechteste Reaktion.', 'warn');
  }
  for (const x of pf.projects ?? []) {
    const st = R.STAGES[x.kind]?.[x.stage];
    const lead = !x.jv || x.jv.lead;
    // Tag der Entscheidung nur aus dem Projekt (stageEnd, gesetzt von firmops.stageWindow)
    if (!Number.isFinite(x.stageEnd)) C.stageWindow(F, pf, s, x);
    add(Number.isFinite(x.stageEnd) ? x.stageEnd : null, 'project', `Projekt ${x.name}: ${st?.label ?? 'Stufe'} entscheidet sich`, `${lead ? 'Eigener Termin der Stufe' : 'Termin des Partners, der das Joint Venture führt'}: Chance etwa ${pctS(R.stageP(x.kind, x.stage, { budget: x.budget, mood: pf.staff.mood, accel: x.accel }))}.`);
  }
  for (const h of pf.hedges ?? []) add(h.due, 'hedge', `Absicherung ${R.HEDGE[h.inst]?.label ?? h.inst} fällig`, `Abrechnung zum dann gültigen Preis (Terminpreis ${r2(h.lock).toLocaleString('de-DE')}).`, h.due - g.day <= 1 ? 'hint' : null);
  if (pf.subsidy) {
    const P = R.SUBSIDIES[pf.subsidy.id];
    const ok = X.condOk(pf, pf.subsidy.id);
    add(repDay(F, pf, s, pf.subsidy.until), 'subsidy', `Ende der Förderauflage: ${P?.label ?? pf.subsidy.id}`, ok ? `Auflage derzeit erfüllt: ${P?.cond ?? ''}` : `Auflage derzeit NICHT erfüllt (${P?.cond ?? ''}) – Rückforderung von 110 % beim nächsten Quartalsbericht.`, ok ? null : 'warn');
    if (!ok) add(nextRep, 'subsidy', 'Förderauflage verletzt – Rückforderung droht', `${P?.cond ?? ''}. Geprüft wird mit jedem Quartalsbericht.`, 'warn');
  }
  if (listed) {
    const lock = pf.lockUntil ?? Infinity;
    if (g.day < lock && Number.isFinite(lock)) add(lock, 'window', 'Haltefrist der Gründer endet', 'Danach Eigengeschäfte nur im Handelsfenster nach den Quartalszahlen.');
    const why = F.windowWhy(pf);
    const wd = cfg.firmWindowDays ?? 5;
    if (!why) add(pf.lastReportDay + wd, 'window', 'Handelsfenster für Eigengeschäfte schließt', 'Offen bis zu diesem Tag – oder bis zur Vorstandssitzung, je nachdem, was zuerst kommt.', pf.lastReportDay + wd - g.day <= 1 ? 'hint' : null);
    else if (nextRep + 1 >= lock) add(nextRep + 1, 'window', 'Handelsfenster für Eigengeschäfte öffnet', `Derzeit geschlossen: ${why}.`);
  }
  const agm = g.agm?.open?.find((m) => m.symbol === pf.symbol);
  if (agm) add(g.day, 'agm', 'Hauptversammlung läuft', 'Abstimmung bis zum Ende des Abendhandels.', 'hint');
  else if (listed && Number.isFinite(pf.agmDue) && pf.agmDueSeason === g.season?.n && g.agm?.state?.held?.[pf.symbol] !== g.season?.n) add(pf.agmDue, 'agm', 'Hauptversammlung', pf.agmDue < g.day ? 'Der angekündigte Tag ist vorbei – die Einladung geht zum Beginn des nächsten Handelstags hinaus.' : pf.agmPlan ? 'Die Anträge des Vorstands stehen – die Einladung geht an diesem Tag hinaus.' : 'Anträge des Vorstands sind bis dahin möglich (Kapitalmarkt).', pf.agmDue - g.day <= 2 ? 'hint' : null);
  if (pf.iday && !pf.iday.report) {
    const open = (pf.iday.questions ?? []).filter((x) => !x.answer).length;
    add(pf.iday.day, 'iday', 'Investorentag', open ? `${open} ${plural(open, 'Frage', 'Fragen')} noch unbeantwortet.` : 'Fragen der Aktionäre beantworten.', open ? 'hint' : null);
  }
  for (const b of (pf.bonds ?? []).filter((x) => x.status === 'live')) {
    const nc = Math.min(b.lastCoupon + qdOf(F), b.matDay);
    if (nc < b.matDay) add(nc, 'bond', `Kupon ${b.name}`, `${String(b.coupon).replace('.', ',')} % p. a. an die Gläubiger.`);
    add(b.matDay, 'bond', `Fälligkeit ${b.name}`, 'Rückzahlung zum Nennwert aus der Firmenkasse.');
  }
  for (const c of pf.supply ?? []) {
    const q = c.role === 'bezieht' ? F.get(c.partner) : pf;
    const qs = q ? F.stockOf(q) : null;
    const day = qs?.fund ? qs.fund.nextEarningsDay + Math.max(0, c.left - 1) * qdOf(F) : null;
    add(day, 'supply', `Liefervertrag mit ${c.partnerName} endet`, `Noch ${c.left} ${plural(c.left, 'Quartal', 'Quartale')}, abgerechnet mit dem Bericht des Lieferanten.`);
  }
  for (const c of pf.contracts ?? []) add(repDay(F, pf, s, pf.reports + c.left), 'tender', `Staatsauftrag ${c.title}: letzte Abrechnung`, `Noch ${c.left} ${plural(c.left, 'Quartal', 'Quartale')}.`);
  for (const t of F.tenders?.open ?? []) {
    if (t.sector !== pf.sector || t.bids?.some((x) => x.firm === pf.id)) continue;
    add(t.due, 'tender', `Ausschreibung „${t.title}“: Angebotsfrist`, `${mio(t.volume)} – noch kein Angebot abgegeben.`, t.due - g.day <= 1 ? 'hint' : null);
  }
  if (pf.boardReq) add(pf.boardReq.due, 'board', `Aufsichtsrat entscheidet: ${R.BOARD_ITEMS[pf.boardReq.kind] ?? pf.boardReq.kind}`, 'Ohne Mehrheit dagegen gilt der Antrag als genehmigt.');
  if (pf.status === 'ipo') {
    const x = g.ipo?.pending?.find((i) => i.firm === pf.id);
    if (x) add(x.closeDay, 'ipo', 'Zeichnungsfrist des Börsengangs endet', 'Danach Zuteilung und Erstnotiz.');
  }
  EXT.calendar(F, pf, add);   // [Paket Strategie] Tarifrunde, Zölle
  const rank = { warn: 0, hint: 1 };
  return out.sort((a, b) => a.day - b.day || (rank[a.level] ?? 2) - (rank[b.level] ?? 2));
}

// ====================================================================== Benachrichtigungen (einmal je Ereignis)
function sendDue(F, pf, key, title, text) {
  pf.dueSent ??= {};
  if (pf.dueSent[key] != null) return false;
  pf.dueSent[key] = F.g.day;
  for (const pid of Object.keys(pf.holders ?? {})) F.g.notify(pid, { kind: 'firmdue', title, text, action: { view: 'gruender', ...(areaOf(title) ? { area: areaOf(title) } : {}) } });
  F.touch();
  return true;
}
/** täglich (firm.js newDay, nach Schritt C): Fristen melden und Zwischenstände festhalten */
export function day(F, pf) {
  if (pf.status === 'closed' || pf.status === 'ipo') return;
  const g = F.g;
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  C.ensure(pf); X.ensure(pf);
  if (!pf.cashFlow) cashStart(pf, s);   // ältere Stände: Geldfluss ab heute
  else ensureCashStart(pf, s);           // Geldfluss ohne Anfangsstand (erste Buchung vor dem Anfangsstand gemerkt)
  if (pf.crisis && pf.crisis.due - g.day <= 1) {
    const t = R.CRISES[pf.crisis.kind]?.title ?? 'Krise';
    sendDue(F, pf, `k${pf.crisis.id}`, `Krisenfrist ${pf.crisis.due - g.day <= 0 ? 'heute' : 'morgen'}: ${t}`, `${pf.name}: Der Vorstand muss bis Handelstag ${pf.crisis.due} reagieren – sonst gilt automatisch die schlechteste Reaktion.`);
  }
  if (pf.subsidy) {
    const key = `s${pf.subsidy.id}${pf.subsidy.day}`;
    if (!X.condOk(pf, pf.subsidy.id)) {
      const P = R.SUBSIDIES[pf.subsidy.id];
      sendDue(F, pf, key, `Förderauflage verletzt: ${P?.label ?? pf.subsidy.id}`, `${pf.name}: ${P?.cond ?? 'Auflage'} ist derzeit nicht erfüllt. Bleibt es so, fordert das Ministerium beim nächsten Quartalsbericht (Handelstag ${s.fund.nextEarningsDay}) 110 % zurück.`);
    } else if (pf.dueSent?.[key] != null) { delete pf.dueSent[key]; F.touch(); }
  }
  for (const h of pf.hedges ?? []) {
    if (h.due - g.day === 1) sendDue(F, pf, `h${h.id}`, `Absicherung ${R.HEDGE[h.inst]?.label ?? h.inst} morgen fällig`, `${pf.name}: Abgerechnet wird morgen zum dann gültigen Preis (Terminpreis ${r2(h.lock).toLocaleString('de-DE')}).`);
  }
  if (pf.dueSent) for (const [k, d] of Object.entries(pf.dueSent)) if (g.day - d > 3 * qdOf(F)) delete pf.dueSent[k];
  // Zwischenstand nach etwa einem und zwei Dritteln des Quartals
  const step = stepOf(F), since = g.day - (pf.lastReportDay ?? pf.foundedDay ?? g.day);
  const k = since >= 2 * step ? 2 : since >= step ? 1 : 0;
  if (k && since < qdOf(F) && pf.zDone !== `${pf.reports}-${k}`) {
    pf.zDone = `${pf.reports}-${k}`;
    snapshot(F, pf, s, 'z');
    F.touch();
  }
}

// ====================================================================== Zuletzt passiert
// Jede Meldung an die Gründergruppe (firm.js #notifyHolders) landet auch hier – mit Tonlage (gut/schlecht/neutral) und
// dem Bereich, in dem man reagieren kann. Die Oberfläche zeigt daraus „Zuletzt passiert“ und einen Hinweis beim Öffnen.
const RECENT_MAX = 12;
const TONE_BAD = /gescheitert|kein zuschlag|streik|verpasst|zurückgefordert|ausschluss|abgelehnt|börsenaufsicht|abgesagt|^krise|nicht möglich|verletzt|abgeworben/i;
const TONE_GOOD = /erfolgreich|geschafft|^zuschlag|genehmigt|ist an der börse|abgeschlossen|angenommen|ergebnis der hauptversammlung/i;
/** Bereich der Oberfläche zu einer Meldung (für Sprungziele) */
export function areaOf(title) {
  const t = String(title ?? '');
  if (/Krise|Frist verpasst|Folgen:|Ausschreibung|Zuschlag|Staatsauftrag/.test(t)) return 'geschaeft/lage';
  // [Paket Strategie] vor „Streik“ (Team)
  if (/Tarifrunde|Tarifabschluss|Warnstreik|Schlichtung|Gewerkschaft/.test(t)) return 'personal/tarif';
  if (/Verantwortungs-Rating|Greenwashing|Boykott|Nachhaltig/.test(t)) return 'vorstand/verantwortung';
  if (/Markteintritt|Rückzug aus|Zölle in|Währungsabsicherung/.test(t)) return 'berichte/ausland';
  if (/Tochter|Abspaltung|Teilbörsengang|Restanteil/.test(t)) return 'toechter';   // Alias: Wachstum & Berichte, Abschnitt Töchter
  // Paket 1 (vor „Vertrag“/„Partner“, „Hauptversammlung“)
  if (/Patent|Lizenz/.test(t)) return 'geschaeft/patente';
  if (/Großkunde|Vertrag läuft aus|Vertrag verlängert|Klumpenrisiko/.test(t)) return 'geschaeft/kunden';
  if (/Aktionärsantrag/.test(t)) return 'vorstand/hv';
  if (/Telefonkonferenz/.test(t)) return 'vorstand/kapitalmarkt';
  if (/Projekt|Joint Venture/.test(t)) return 'geschaeft/projekte';
  if (/Liefervertrag|Vorschlag|Preiskampf|Partner/.test(t)) return 'geschaeft/partner';
  if (/Investorentag|Marke/.test(t)) return 'geschaeft/marke';
  if (/Abwerb|Führungskraft/.test(t)) return 'personal/fuehrung';
  if (/Streik|Standort/.test(t)) return 'personal/belegschaft';
  if (/Absicherung|Förderung|Rückforderung|Nachschuss|Anleihe|Kaufangebot/.test(t)) return 'finanzen/finanzierung';
  if (/Quartalszahlen/.test(t)) return 'berichte';
  if (/Hauptversammlung/.test(t)) return 'vorstand/hv';
  if (/Ad-hoc|Börsenaufsicht|Insider|Hochrechnung|Handelsfenster|Eigengeschäft/.test(t)) return 'vorstand/kapitalmarkt';
  if (/Aufsichtsrat/.test(t)) return 'vorstand/aufsicht';
  if (/Börsengang|Börse|Vorstand|Übernahme|Budget/.test(t)) return 'vorstand';
  return null;
}
export function noteRecent(F, pf, title, text) {
  if (!pf) return null;
  const tone = TONE_BAD.test(title) ? 'bad' : TONE_GOOD.test(title) ? 'good' : 'info';
  const r = { id: uid(3), day: F.g.day, ts: Date.now(), title: String(title).slice(0, 140), text: String(text ?? '').slice(0, 400), tone, area: areaOf(title) };
  pf.recent = [r, ...(pf.recent ?? [])].slice(0, RECENT_MAX);
  return r;
}

// ====================================================================== Jetzt entscheiden
// Offene Entscheidungen der Firma, nach Dringlichkeit: {id, level: warn|hint|idea, title, text, due (Handelstag oder
// null), area (Bereich/Unterbereich der Oberfläche), founder (nur der Vorstand kann entscheiden)}. Nur aus dem Spielstand.
const TODO_RANK = { warn: 0, hint: 1, idea: 2 };
export function todo(F, pf, s, p = null) {
  const g = F.g, f = s?.fund;
  if (!f || pf.status === 'closed' || pf.status === 'ipo') return [];
  C.ensure(pf); X.ensure(pf);
  const out = [];
  const add = (id, level, title, text, due, area, founder = true) => out.push({ id, level, title, text, due: Number.isFinite(due) ? due : null, area, founder });
  const listed = pf.status === 'listed';
  // Buchhaltung Stufe 5 (firmacc.js liq5): drohende Zahlungsunfähigkeit mit Frist, knappe Liquidität als Hinweis
  const lq = pf.acc?.p5?.liq;
  if (lq?.case && !lq.case.dead) add('liq', 'warn', 'Zahlungsunfähigkeit droht', 'Die Kreditlinie ist überzogen – bis zur Frist umschulden, Anlagen verkaufen oder Geld beschaffen, sonst ist die Firma zahlungsunfähig.', lq.case.due, 'finanzen/kasse');
  else if (lq?.state === 'knapp') add('liq-knapp', 'hint', 'Liquidität knapp', 'Kasse und freie Kreditlinie reichen nur noch kurz – weniger investieren, Dividende senken oder Geld nachschießen.', null, 'finanzen/kasse');
  if (pf.crisis) {
    const C0 = R.CRISES[pf.crisis.kind];
    add(`crisis-${pf.crisis.id}`, 'warn', `Krise: ${C0?.title ?? 'Krise'}`, `Ohne Entscheidung gilt „${C0?.options?.find((o) => o.worst)?.label ?? 'die schlechteste Reaktion'}“.`, pf.crisis.due, 'geschaeft/lage');
  }
  if (listed) {
    const pend = G.insidePending(pf);
    if (pend.length) add('inside', 'warn', 'Insiderinformation veröffentlichen', `${pend.length} unveröffentlichte Insiderinformation${pend.length === 1 ? '' : 'en'} – Eigengeschäfte sind gesperrt, bis eine passende Ad-hoc-Meldung erscheint.`, f.nextEarningsDay, 'vorstand/kapitalmarkt');
    const warned = (pf.adhoc ?? []).some((a) => a.report === pf.reports && a.claim < 0);
    if (pf.preDay != null && (pf.proj ?? 0) <= M.LATE_WARN && !warned) add('duty', 'warn', 'Gewinnwarnung fällig', 'Die Hochrechnung liegt deutlich unter der Erwartung – ohne Ad-hoc-Meldung vor den Zahlen meldet sich die Börsenaufsicht.', f.nextEarningsDay, 'vorstand/kapitalmarkt');
    const agm = g.agm?.open?.find((m) => m.symbol === pf.symbol);
    if (agm && p && !agm.votes?.[p.id]) add('agm-vote', 'hint', 'Hauptversammlung: abstimmen', 'Die Abstimmung läuft bis zum Ende des Abendhandels.', g.day, 'vorstand/hv', false);
    else if (!agm && Number.isFinite(pf.agmDue) && pf.agmDueSeason === g.season?.n && g.agm?.state?.held?.[pf.symbol] !== g.season?.n && !pf.agmPlan) add('agm-plan', 'hint', 'Anträge für die Hauptversammlung', `Die Hauptversammlung ist für Handelstag ${pf.agmDue} angesetzt${pf.agmDue < g.day ? ' und überfällig – die Einladung geht zum Beginn des nächsten Handelstags hinaus' : ' – bis dahin kann der Vorstand Anträge stellen'}.`, pf.agmDue, 'vorstand/hv');
    let deal = null, isOffer = false;
    try { const r = G.dealFor(F, pf); deal = r.o ?? r.d; isOffer = !!r.o; } catch { deal = null; }
    if (deal && pf.offerRec?.id !== deal.id) add(`offer-${deal.id}`, 'warn', isOffer ? 'Übernahmeangebot: Empfehlung abgeben' : 'Fusionsangebot: Empfehlung abgeben', 'Der Vorstand empfiehlt den Aktionären Annahme oder Ablehnung.', deal.endDay ?? deal.voteDay, 'vorstand');
  }
  if (F.boardOpen(pf)) add('board', 'hint', 'Vorstandssitzung offen', 'Strategie für das neue Quartal festlegen (oder unverändert bestätigen).', f.nextEarningsDay, 'vorstand');
  if (pf.buyIn) add('buyin', 'warn', `Kaufangebot von ${pf.buyIn.fromName ?? pf.buyIn.name ?? 'einer Firma'}`, 'Annehmen oder ablehnen.', pf.buyIn.due, 'finanzen/finanzierung');
  for (const k of (pf.keys ?? []).filter((x) => x.poach)) add(`poach-${k.id}`, 'warn', `Abwerbeversuch: ${k.name ?? 'Führungskraft'}`, 'Halten (Gehalt erhöhen) oder gehen lassen.', k.poach?.due, 'personal/fuehrung');
  for (const x of pf.jvIn ?? []) add(`jv-${x.id}`, 'hint', `Vorschlag von ${x.fromName}`, x.kind === 'jv' ? 'Joint Venture annehmen oder ablehnen.' : 'Liefervertrag annehmen oder ablehnen.', x.day + 5, 'geschaeft/partner');
  if (pf.boardReq && p && pf.boardReq.seats?.includes(p.id) && pf.boardReq.votes?.[p.id] == null) add('boardreq', 'hint', `Aufsichtsrat: ${R.BOARD_ITEMS[pf.boardReq.kind] ?? 'Antrag'}`, 'Zustimmen oder ablehnen – ohne Mehrheit dagegen gilt der Antrag als genehmigt.', pf.boardReq.due, 'geschaeft/partner', false);
  if (pf.iday && !pf.iday.report) {
    const n = (pf.iday.questions ?? []).filter((x) => !x.answer).length;
    if (n) add('iday', 'hint', 'Investorentag: Fragen beantworten', `${n} ${plural(n, 'Frage', 'Fragen')} der Aktionäre offen.`, pf.iday.day, 'geschaeft/marke');
  }
  if (!(pf.contracts ?? []).length) {
    for (const t of F.tenders?.open ?? []) {
      if (t.sector !== pf.sector || t.bids?.some((x) => x.firm === pf.id)) continue;
      add(`tender-${t.id}`, 'hint', `Ausschreibung „${t.title}“`, `${mio(t.volume)} – noch kein Angebot abgegeben.`, t.due, 'geschaeft/lage');
    }
  }
  if (pf.status === 'startup' && !pf.ipo && F.ipoCheck(pf).length === 0) add('ipo', 'idea', 'Börsengang möglich', 'Alle Voraussetzungen sind erfüllt – Prospekt prüfen und Zeichnung starten.', null, 'vorstand');
  // Lieferkette: offene Entscheidungen (Einkauf unter „Geschäft → Einkauf“)
  for (const d of pf.sc?.dec ?? []) add(`sc-${d.id}`, d.kind === 'ausfall' ? 'warn' : 'hint', d.title, `Ohne Entscheidung gilt „${d.opts?.find((o) => o.id === d.rec)?.label ?? 'die Empfehlung'}“.`, d.due, d.area === 'einkauf' ? 'geschaeft/einkauf' : d.area === 'logistik' ? 'geschaeft/logistik' : d.area === 'vertrieb' ? 'geschaeft/vertrieb' : 'geschaeft/produkte');
  if (C.on(F) && (pf.projects?.length ?? 0) === 0 && !pf.crisis) add('proj', 'idea', 'Kein Projekt in Arbeit', `Ohne Projekte entstehen keine neuen Produkte.${pf.firstProj ? ' Das erste Projekt läuft mit Startbonus: jede Stufe ein Viertel kürzer.' : ''}`, null, 'geschaeft/projekte');
  // neue Gründung: die Startprodukte sind schon am Markt (bis zum ersten Quartalsbericht)
  const starts = (pf.products ?? []).filter((x) => x.plan).length;
  if (C.on(F) && starts && (pf.reports ?? 0) === 0) add('start', 'hint', `${starts} Startprodukte am Markt`, 'Euer Stammgeschäft läuft schon: Relaunch, Preisklasse und Nachfolgeprojekte sind sofort möglich (Reiter „Produkte & Projekte“).', null, 'geschaeft/produkte');
  EXT.todo(F, pf, add);   // [Paket Strategie] Tarifrunde, Währungen, Töchter
  P1.todo(F, pf, add);   // Paket 1: Telefonkonferenz, Vertragsverlängerungen, Patentangebote und -klagen
  return out.sort((a, b) => TODO_RANK[a.level] - TODO_RANK[b.level] || (a.due ?? Infinity) - (b.due ?? Infinity));
}

// ====================================================================== Gründer-Coach
const LEVEL = { warn: 0, hint: 1, good: 2 };
/** Hinweise aus den Firmendaten: {id, level: good|hint|warn, title, text, explain: [Zeilen mit Zahlen]} */
export function coach(F, pf, s, open = null) {
  C.ensure(pf); X.ensure(pf);
  const g = F.g, f = s?.fund;
  if (!f || pf.status === 'closed' || pf.status === 'ipo') return [];
  const out = [];
  const add = (id, level, title, text, explain = []) => out.push({ id, level, title, text, explain });
  const E = Math.max(1, C.qE(s));
  // Krise offen
  if (pf.crisis) {
    const C0 = R.CRISES[pf.crisis.kind];
    const left = pf.crisis.due - g.day;
    add('crisis', 'warn', `Krise offen: ${C0?.title ?? 'Krise'}`, `Noch ${Math.max(0, left)} ${plural(Math.max(0, left), 'Handelstag', 'Handelstage')} – ohne Entscheidung gilt „${C0?.options?.find((o) => o.worst)?.label ?? 'die schlechteste Reaktion'}“.`,
      (C0?.options ?? []).map((o) => `${o.label}: sofort ${mio((o.cost ?? 0) * E)}, im Mittel insgesamt ${mio(R.optionCost(o, Math.min(120, C.valueOf(pf, s) / E)) * E)}`));
  }
  // Stimmung und Streik
  const popWork = g.pop?.on ? g.pop.mood?.arbeit ?? 0 : 0;
  const mood = pf.staff.mood, target = R.moodTarget({ wage: pf.staff.wage, popWork, focus: pf.levers?.focus, brand: pf.brand.value });
  const sp = R.strikeP(mood, popWork);
  if (sp > 0) add('strike', 'warn', 'Streikgefahr', `Die Stimmung liegt bei ${Math.round(mood)} – unter 35 droht mit jedem Quartalsbericht ein Streik.`, [`Streikrisiko je Quartal etwa ${pctS(sp)}`, `Ein Streik kostet etwa ${mio(R.STRIKE_HIT * E)}`, `Stimmung läuft auf etwa ${Math.round(target)} zu (Lohn ${R.WAGES[pf.staff.wage]?.label ?? pf.staff.wage})`]);
  else if (target < mood - 3) add('mood', 'hint', 'Stimmung fällt', `Beim jetzigen Lohn und Kurs sinkt die Stimmung von ${Math.round(mood)} Richtung ${Math.round(target)}.`, [`Lohnniveau: ${R.WAGES[pf.staff.wage]?.label ?? pf.staff.wage}`, `Ausrichtung: ${pf.levers?.focus ?? '–'}`, 'Unter 35 droht ein Streik; gute Stimmung erhöht die Erfolgschance der Projekte.']);
  else if (mood >= 70) add('moodok', 'good', 'Belegschaft zufrieden', `Stimmung ${Math.round(mood)} – das hilft auch den Projekten.`, [`Ziel beim jetzigen Kurs: ${Math.round(target)}`]);
  // Förderauflage
  if (pf.subsidy) {
    const P = R.SUBSIDIES[pf.subsidy.id];
    if (!X.condOk(pf, pf.subsidy.id)) add('subsidy', 'warn', 'Förderauflage in Gefahr', `„${P?.cond ?? ''}“ ist derzeit nicht erfüllt – beim nächsten Quartalsbericht fordert das Ministerium 110 % zurück.`, [`Förderung ${mio(pf.subsidy.amount)}, Rückforderung ${mio(pf.subsidy.amount * R.SUB_CLAWBACK)}`, `Nächster Bericht: Handelstag ${f.nextEarningsDay}`]);
    else add('subsidyok', 'good', 'Förderauflage erfüllt', `${P?.label ?? 'Förderung'}: noch ${Math.max(0, pf.subsidy.until - pf.reports)} ${plural(Math.max(0, pf.subsidy.until - pf.reports), 'Quartal', 'Quartale')} Auflage.`, [P?.cond ?? '']);
  }
  // Kasse vor der nächsten Projektstufe
  const b = f.bs;
  // fällig: Stufen, die bis zum nächsten Quartalsbericht entscheiden (eigener Termin je Projekt)
  const dueCost = (pf.projects ?? []).filter((x) => Number.isFinite(x.stageEnd) && x.stageEnd <= f.nextEarningsDay && (!x.jv || x.jv.lead)).reduce((a, x) => a + R.stageCost(x.kind, Math.min(x.stage + 1, R.STAGES[x.kind].length - 1), { size: x.size, budget: x.budget }) * (x.jv ? x.jv.E * x.jv.share : E), 0);
  if (b && !b.bank && dueCost > 0 && (b.cash ?? 0) < dueCost * 1.2) add('cash', 'warn', 'Kasse knapp vor der nächsten Projektstufe', `Bis zum nächsten Bericht werden für die nächsten Projektstufen etwa ${mio(dueCost)} fällig, in der Kasse liegen ${mio(b.cash ?? 0)}.`, ['Fehlt Geld, steigen die Schulden und die Bonität leidet.', 'Budget senken, ein Projekt abbrechen oder Kapital nachschießen.']);
  // Projekte und Bewertung
  const vq = Math.min(120, C.valueOf(pf, s) / E);
  const ev = R.projectEV(R.kindOf(pf.sector), { size: 'mittel', mood, vq });
  if ((pf.projects?.length ?? 0) < (F.cfg.firmProjMax ?? R.PROJ_MAX) && ev.ev < 0.15 * ev.cost) {
    add('projev', 'hint', 'Neues Projekt lohnt sich kaum', `Bei der jetzigen Bewertung bringt ein mittleres Projekt im Mittel ${ev.ev >= 0 ? 'kaum mehr als' : 'weniger als'} es kostet.`, [`Erfolgschance aller Stufen ${pctS(ev.p)}`, `erwartete Kosten ${mio(ev.cost * E)}, erwarteter Ertrag ${mio(ev.gain * E)}`, `Wert der Firma etwa ${Math.round(vq)} Quartalsgewinne – je höher, desto mehr ist ein Produkt wert`]);
  }
  for (const x of pf.projects ?? []) {
    const p = R.stageP(x.kind, x.stage, { budget: x.budget, mood, accel: x.accel });
    if (p < 0.5) add(`proj-${x.id}`, 'hint', `Projekt ${x.name}: riskante Stufe`, `Die laufende Stufe gelingt nur mit etwa ${pctS(p)}.`, [`bisher ausgegeben ${mio(x.spent)}`, 'Mehr Budget und bessere Stimmung erhöhen die Chance; Beschleunigen senkt sie.']);
  }
  // Energie und Absicherung
  const need = R.ENERGY[pf.sector] ?? R.ENERGY.industry;
  for (const inst of Object.keys(R.HEDGE)) {
    const hedged = (pf.hedges ?? []).filter((h) => h.inst === inst).reduce((a, h) => a + h.frac, 0);
    if (hedged > 1 + 1e-9) {
      add(`bet-${inst}`, 'warn', `Absicherung ${R.HEDGE[inst].label} größer als der Bedarf`, `${pctS(hedged)} der Bezugsgröße – was über 100 % hinausgeht, ist eine Wette auf den Preis.`, ['Eine Wette kann die Förderauflage „Effizienzprogramm“ verletzen.', `Bezugsgröße etwa ${mio(R.exposure(pf.sector, inst) * E)} je Jahr`]);
      continue;
    }
    const share = inst === 'usd' ? 0 : need.need * (need[inst] ?? 0);
    if (share < 0.02) continue;
    const now = C.refPrice(F, inst), base = inst === 'strom' ? 100 : BASE[HEDGE_SYM[inst]] ?? now;
    const dev = base > 0 && now > 0 ? Math.log(now / base) : 0;
    if (dev > 0.15 && hedged < 0.3) add(`hedge-${inst}`, 'hint', `${R.HEDGE[inst].label} teuer, kaum abgesichert`, `Der Preis liegt etwa ${pctS(Math.exp(dev) - 1)} über dem langjährigen Mittel; abgesichert sind ${pctS(hedged)} des Bedarfs.`, [`Anteil an den Kosten etwa ${pctS(share, 1)}`, 'Der Terminpreis rechnet die erwartete Rückkehr zum Mittel schon ein – Absichern ist Versicherung, kein sicherer Gewinn.']);
  }
  // Handelsfenster bald zu
  if (pf.status === 'listed' && !F.windowWhy(pf)) {
    const left = pf.lastReportDay + (F.cfg.firmWindowDays ?? 5) - g.day;
    if (left <= 1) add('window', 'hint', 'Handelsfenster bald zu', left <= 0 ? 'Heute ist der letzte Tag für Eigengeschäfte in diesem Quartal.' : 'Morgen ist der letzte Tag für Eigengeschäfte in diesem Quartal.', ['Die Vorstandssitzung schließt das Fenster sofort.', 'Danach Handelssperre bis nach den nächsten Zahlen.']);
  }
  // Marke
  const climate = g.pop?.on ? g.pop.climateNow?.() ?? 0 : 0;
  const bt = R.brandTarget(pf.brand.ads, climate);
  if (bt < pf.brand.value - 3) add('brand', 'hint', 'Marke sinkt', `Ohne mehr Werbung fällt der Markenwert von ${Math.round(pf.brand.value)} Richtung ${Math.round(bt)}.`, [`Werbung: ${R.ADS[pf.brand.ads]?.label ?? pf.brand.ads}`, `Konsumklima ${climate.toLocaleString('de-DE', { maximumFractionDigits: 2 })}`, R.CONSUMER_FACING.has(pf.sector) ? 'In eurer Branche wirkt die Marke stark auf den Gewinn.' : 'In eurer Branche wirkt die Marke nur schwach auf den Gewinn.']);
  // Was zuletzt schiefging: gescheitertes Projekt, Hinweis der Börsenaufsicht, angekratzte Glaubwürdigkeit
  const since = g.day - qdOf(F);
  const failed = (pf.projDone ?? []).find((x) => x.day >= since && /gescheitert/.test(x.how ?? ''));
  if (failed) add(`failed-${failed.name}`, 'hint', `Projekt ${failed.name} gescheitert`, `Die Stufe ist nicht bestanden; ${mio(failed.spent ?? 0)} Entwicklungskosten sind abgeschrieben.`, ['Abgeschriebene Kosten sind ein Sondereffekt – sie belasten nur das Quartal, in dem sie anfallen.', 'Mehr Budget und bessere Stimmung erhöhen beim nächsten Projekt die Chance je Stufe.']);
  const rebuke = (pf.notices ?? []).find((n) => n.day >= since);
  if (rebuke) add('rebuke', 'warn', 'Rüge der Börsenaufsicht', rebuke.text, [rebuke.fine ? `Bußgeld ${mio(rebuke.fine)}` : 'Kein Bußgeld', 'Wiederholte Hinweise kosten Glaubwürdigkeit und gefährden die Entlastung auf der Hauptversammlung.']);
  if ((pf.credLog ?? 0) > 0.005) add('cred', (pf.credLog ?? 0) > 0.03 ? 'warn' : 'hint', 'Glaubwürdigkeit angekratzt', 'Verfehlte Prognosen: Analysten rechnen einen Abschlag auf den Kurs ein.', ['Eine realistische Prognose in der Vorstandssitzung lässt den Abschlag langsam abklingen.', `Verfehlte Prognosen bisher: ${pf.misses ?? 0}`]);
  if (F.boardOpen(pf)) add('board', 'hint', 'Vorstandssitzung offen', 'Die Strategie für dieses Quartal ist noch nicht festgelegt – auch „unverändert“ ist eine Entscheidung.', [`Nächste Zahlen an Handelstag ${f.nextEarningsDay}`]);
  // „Alles im Plan“ nur, wenn auch keine Entscheidung offen ist
  const pending = (open ?? []).filter((x) => x.level !== 'idea' && !out.some((y) => y.id === x.id));
  if (pending.length) add('open', 'hint', `${pending.length} Entscheidung${pending.length === 1 ? '' : 'en'} offen`, pending.slice(0, 3).map((x) => x.title).join(' · '), pending.map((x) => `${x.title}${x.due != null ? ` (bis Handelstag ${x.due})` : ''}`));
  if (!out.some((x) => x.level !== 'good')) add('calm', 'good', 'Alles im Plan', 'Gerade drängt nichts – ein guter Moment, die nächste Vorstandssitzung in Ruhe vorzubereiten.', [`Nächste Zahlen an Handelstag ${f.nextEarningsDay}`]);
  return out.sort((a, b2) => LEVEL[a.level] - LEVEL[b2.level]);
}

// ====================================================================== Pressemitteilungen
export const PRESS_TITLE = [5, 80];
export const PRESS_TEXT = [20, 280];
const ADHOC_RE = /ad[\s-]?hoc|gewinnwarnung|prognose|kursziel|kaufempfehlung|kaufen sie|jetzt kaufen/i;
/** Titel und Text prüfen (wie die Firmenbeschreibung: keine Kennzahlen, Links, echten Marken, Beleidigungen) */
export function checkPress(title, text) {
  const t = cleanText(String(title ?? '').replace(/\s+/g, ' '), PRESS_TITLE[1] + 20).trim();
  const x = cleanText(String(text ?? '').replace(/\s+/g, ' '), PRESS_TEXT[1] + 40).trim();
  if (t.length < PRESS_TITLE[0] || t.length > PRESS_TITLE[1]) throw new Error(`Titel: ${PRESS_TITLE[0]} bis ${PRESS_TITLE[1]} Zeichen`);
  if (x.length < PRESS_TEXT[0] || x.length > PRESS_TEXT[1]) throw new Error(`Text: ${PRESS_TEXT[0]} bis ${PRESS_TEXT[1]} Zeichen`);
  checkFirmText(t, 'Titel');
  checkFirmText(x, 'Text');
  if (DESC_FIGURE_RE.test(t) || DESC_FIGURE_RE.test(x)) throw new Error('Pressemitteilung: bitte ohne Kennzahlen wie Umsatz, Mitarbeiterzahl oder Prozente – die Zahlen der Firma veröffentlicht das Spiel selbst');
  if (ADHOC_RE.test(t) || ADHOC_RE.test(x)) throw new Error('Pressemitteilung: Prognosen, Gewinnwarnungen und Empfehlungen gehören nicht hierher – kursrelevante Meldungen nur als Ad-hoc-Meldung aus den festen Bausteinen');
  return { title: t, text: x };
}
const pressEvery = (F) => Math.max(0, Math.round(F.cfg.firmPressDays ?? 5));
/** Warum gerade keine Pressemitteilung möglich ist (null = möglich) */
export function pressWhy(F, pf) {
  if (F.cfg.firmPress === false) return 'Pressemitteilungen sind derzeit abgeschaltet';
  if (pf.status === 'ipo') return 'Während der Zeichnung des Börsengangs gilt Ruhe – der Prospekt spricht';
  if (pf.status === 'closed') return 'Die Firma ist beendet';
  if (pf.pressLock) return 'Die Spielleitung hat Pressemitteilungen dieser Firma gesperrt';
  const every = pressEvery(F);
  if (pf.pressDay != null && F.g.day - pf.pressDay < every) return `Höchstens eine Pressemitteilung je ${every} Handelstage – wieder ab Handelstag ${pf.pressDay + every}`;
  return null;
}
export function press(F, p, o = {}) {
  const g = F.g;
  const pf = F.founderFirm(p);
  const why = pressWhy(F, pf);
  if (why) throw new Error(why);
  const { title, text } = checkPress(o.title, o.text);
  const listed = pf.status === 'listed';
  const id = uid(3);
  const nid = `pm-${pf.id}-${id}`;
  g.addNews({ id: nid, title: `Pressemitteilung ${pf.name}: ${title}`, source: 'Pressemitteilung', real: false, sentiment: 0, sectors: [pf.sector], ...(listed ? { symbol: pf.symbol, affected: [pf.symbol] } : {}), ts: Date.now(), press: { text, by: 'firma' } }, false);
  const ch = listed ? g.chronicle?.add?.(pf.symbol, { kind: 'press', title: `Pressemitteilung: ${title}`, text }) : null;
  const entry = { id, day: g.day, ts: Date.now(), title, text, by: p.name, nid, ch: ch?.id ?? null, reports: [] };
  pf.press = [entry, ...(pf.press ?? [])].slice(0, 12);
  pf.pressDay = g.day;
  // Vorprüfung (nur Hinweis für die Spielleitung, nie Sperre) und kurzer Artikel der Börsenzeitung aus Titel und Text
  try { A.pressCheck(F, pf, entry); } catch (e) { console.warn('[firma/ki]', e.message); }
  try { A.paper(F, pf, 'presse', { headline: `${pf.name} meldet: ${title}`, title, text }); } catch (e) { console.warn('[firma/ki]', e.message); }
  F.logDecision(pf, { kind: 'press', text: `Pressemitteilung: ${title}` });
  F.touch();
  return F.view(p);
}
/** Entwürfe je Firma und Stunde (nur im Speicher) */
const DRAFTS_PER_HOUR = 6;
const draftLog = new Map();
/**
 * KI-Entwurf für eine Pressemitteilung (Stichworte → Entwurf, oder Umformulieren). Antwortet sofort mit {pending, id};
 * der Entwurf kommt als Nachricht „firmPressDraft“ {id, title, text} bzw. {id, error}. Veröffentlicht wird nichts.
 */
export function pressDraft(F, p, o = {}) {
  const g = F.g;
  const pf = F.founderFirm(p);
  const why = pressWhy(F, pf);
  if (why) throw new Error(why);
  const mode = o.mode === 'umformulieren' ? 'umformulieren' : 'stichworte';
  const notes = cleanText(String(o.notes ?? '').replace(/\s+/g, ' '), 240).trim();
  const title = cleanText(String(o.title ?? '').replace(/\s+/g, ' '), PRESS_TITLE[1] + 20).trim();
  const text = cleanText(String(o.text ?? '').replace(/\s+/g, ' '), PRESS_TEXT[1] + 40).trim();
  if (mode === 'stichworte') {
    if (notes.length < 3) throw new Error('Bitte ein paar Stichworte eingeben, worum es gehen soll');
    checkFirmText(notes, 'Stichworte');
  } else {
    if (text.length < 10) throw new Error('Zum Umformulieren erst einen Text schreiben (mindestens 10 Zeichen)');
    if (title) checkFirmText(title, 'Titel');
    checkFirmText(text, 'Text');
  }
  const id0 = uid(3);
  const sendTo = (id, m) => { try { g.sendTo?.(p.id, { type: 'firmPressDraft', id, ...m }); } catch { /* offline */ } };
  if (!A.enabled(F, 'draft') || !g.llm?.available) {
    // ohne Sprachmodell: Entwurf aus Bausteinen (Nachricht wie beim KI-Entwurf, der Client wartet darauf)
    const r = offlineDraft(F, pf, { mode, notes, title, text });
    if (!r) throw new Error('Für diese Stichworte gibt es keinen passenden Entwurf – bitte selbst formulieren');
    sendTo(id0, { title: r.title, text: r.text, offline: true });
    return { pending: true, id: id0, offline: true };
  }
  const now = Date.now();
  const log = (draftLog.get(pf.id) ?? []).filter((t) => now - t < 3_600_000);
  if (log.length >= DRAFTS_PER_HOUR) throw new Error(`Höchstens ${DRAFTS_PER_HOUR} KI-Entwürfe je Stunde – bitte etwas später noch einmal`);
  log.push(now);
  draftLog.set(pf.id, log);
  const id = uid(3);
  const send = (m) => { try { g.sendTo?.(p.id, { type: 'firmPressDraft', id, ...m }); } catch { /* offline */ } };
  A.pressDraft(F, pf, { mode, notes, title, text, check: checkPress, limits: { title: PRESS_TITLE, text: PRESS_TEXT }, off: { id: 'firmpresseentwurf.bausteine', data: draftData(F, pf, { mode, notes, title, text }) } })
    .then((r) => {
      if (r) return send({ title: r.title, text: r.text });
      const o2 = offlineDraft(F, pf, { mode, notes, title, text });
      return send(o2 ? { title: o2.title, text: o2.text, offline: true } : { error: 'Die KI hat gerade keinen passenden Entwurf geliefert – bitte noch einmal versuchen oder selbst formulieren' });
    })
    .catch(() => { const o2 = offlineDraft(F, pf, { mode, notes, title, text }); send(o2 ? { title: o2.title, text: o2.text, offline: true } : { error: 'Die KI-Hilfe ist gerade nicht verfügbar' }); });
  return { pending: true, id };
}

/** Daten des Entwurfs aus Bausteinen (firmpresseentwurf.bausteine) – auch für die Werkstatt bei der Modellanfrage */
export function draftData(F, pf, { mode, notes, title, text }) {
  const s = F.g.stocks?.get?.(pf.symbol);
  const sector = pf.sector ?? s?.sector ?? null;
  const branche = (sector && SECTORS[sector]?.name) || 'Wirtschaft';
  const stichworte = notes.replace(/[.!?\s]+$/, '').slice(0, 160);
  return { firma: pf.name, branche, ort: pf.hq ?? null, anlass: anlassVon(notes || text), stichworte, modus: mode, eigen: mode === 'umformulieren' ? text : '', eigenTitel: mode === 'umformulieren' ? title : '' };
}
/**
 * Entwurf ohne Sprachmodell (Gebiet C, firmpresseentwurf.bausteine): Bausteine passend zum Anlass aus den Stichworten
 * und zu den Firmendaten; geprüft wie eine echte Pressemitteilung. null, wenn kein gültiger Entwurf entsteht.
 */
export function offlineDraft(F, pf, { mode, notes, title, text }) {
  const d = draftData(F, pf, { mode, notes, title, text });
  for (let i = 0; i < 4; i++) {
    const r = offRender(F.g, 'firmpresseentwurf.bausteine', i < 2 ? d : { ...d, ort: null }, { key: `${pf.id}|${mode}|${notes}|${text}|${i}` });
    if (!r?.text || !r.title) continue;
    try { return checkPress(r.title, r.text); } catch { /* nächster Versuch */ }
  }
  return null;
}

/** Mitspieler meldet eine Pressemitteilung (einmal je Spieler), die Spielleitung sieht es in der Firmenübersicht */
export function pressReport(F, p, o = {}) {
  const pf = F.bySymbol(String(o.symbol ?? '')) ?? F.get(o.firm);
  const x = pf?.press?.find((y) => y.id === String(o.id ?? ''));
  if (!x) throw new Error('Diese Pressemitteilung gibt es nicht (mehr)');
  if (pf.holders?.[p.id]) throw new Error('Eigene Pressemitteilungen meldest du nicht – löschen kann sie die Spielleitung');
  x.reports ??= [];
  if (x.reports.includes(p.id)) throw new Error('Du hast diese Pressemitteilung schon gemeldet');
  x.reports.push(p.id);
  if (x.reports.length > 20) x.reports.length = 20;
  F.adminNote(`Pressemitteilung von ${pf.name} gemeldet (${x.reports.length}×): „${x.title}“`, pf.id);
  F.touch();
  return { ok: true };
}
/** Spielleitung: Pressemitteilung löschen, Meldungen verwerfen, Firma sperren oder entsperren */
export function pressAdmin(F, { op, id, pm } = {}) {
  const g = F.g;
  const pf = F.get(id);
  if (!pf) throw new Error('Unbekannte Firma');
  if (op === 'lock' || op === 'unlock') {
    pf.pressLock = op === 'lock';
    F.adminNote(`Spielleitung: Pressemitteilungen von ${pf.name} ${pf.pressLock ? 'gesperrt' : 'wieder erlaubt'}`, pf.id);
    if (pf.pressLock) F.tell(pf, 'Pressemitteilungen gesperrt', 'Die Spielleitung hat Pressemitteilungen eurer Firma bis auf Weiteres gesperrt.');
    F.touch();
    return { firm: pf.id, name: pf.name, lock: pf.pressLock };
  }
  const x = pf.press?.find((y) => y.id === String(pm ?? ''));
  if (!x) throw new Error('Diese Pressemitteilung gibt es nicht (mehr)');
  if (op === 'dismiss') { x.reports = []; F.touch(); return { firm: pf.id, name: pf.name, pm: x.id, dismissed: true }; }
  if (op !== 'delete') throw new Error('Unbekannte Aktion');
  pf.press = pf.press.filter((y) => y !== x);
  const i = g.news?.findIndex?.((n) => n.id === x.nid) ?? -1;
  if (i >= 0) { g.news.splice(i, 1); g.metaDirty = true; }
  const list = g.chronicle?.by?.[pf.symbol];
  if (list && x.ch) { const j = list.findIndex((e) => e.id === x.ch); if (j >= 0) list.splice(j, 1); }
  F.adminNote(`Spielleitung: Pressemitteilung von ${pf.name} gelöscht („${x.title}“)`, pf.id);
  F.tell(pf, 'Pressemitteilung gelöscht', `Die Spielleitung hat eure Pressemitteilung „${x.title}“ entfernt.`);
  F.touch();
  return { firm: pf.id, name: pf.name, pm: x.id, deleted: true };
}
const pressRow = (x) => ({ id: x.id, day: x.day, ts: x.ts, title: x.title, text: x.text });
/** Spielleitung: alle Pressemitteilungen (gemeldete zuerst) */
export function adminPress(F) {
  const out = [];
  for (const pf of F.list) for (const x of pf.press ?? []) out.push({ ...pressRow(x), firm: pf.id, name: pf.name, symbol: pf.symbol, by: x.by, reports: x.reports?.length ?? 0, lock: !!pf.pressLock, ai: x.ai ?? null });
  const flagged = (r) => (r.ai && r.ai.flag !== 'ok' ? 1 : 0);
  return {
    list: out.sort((a, b) => b.reports - a.reports || flagged(b) - flagged(a) || b.ts - a.ts).slice(0, 40),
    locked: F.list.filter((pf) => pf.pressLock && pf.status !== 'closed').map((pf) => ({ id: pf.id, name: pf.name, symbol: pf.symbol })),
    firms: F.active().map((pf) => ({ id: pf.id, name: pf.name, symbol: pf.symbol, lock: !!pf.pressLock })),
  };
}

// ====================================================================== Ansichten
/** vertrauliche Ansicht für die Gründergruppe („Meine Firma“) */
export function view(F, pf, p) {
  const s = F.stockOf(pf);
  if (!s?.fund || pf.status === 'closed') return null;
  const isFounder = pf.owner === p?.id;
  const why = pressWhy(F, pf);
  const open = todo(F, pf, s, p);
  return {
    cal: calendar(F, pf, s),
    todo: open,
    recent: (pf.recent ?? []).slice(0, 8),
    cash: cashView(pf, s),
    coach: pf.status === 'ipo' ? [] : A.coach(F, pf, coach(F, pf, s, open)),   // je Hinweis ggf. ein formulierter Satz (ai)
    monthly: monthlyView(F, pf, s),
    bridge: (pf.bridge?.hist ?? []).map((x) => Z.bridgeView(x, quarterMap(s), BRIDGE_LBL)),   // Begriffe wie Kopf und GuV (firmzahl.js)
    press: { list: (pf.press ?? []).map((x) => ({ ...pressRow(x), reports: x.reports?.length ?? 0 })), why: isFounder ? why : 'Pressemitteilungen schreibt der Gründer (Vorstand)', every: pressEvery(F), title: PRESS_TITLE, text: PRESS_TEXT, lock: !!pf.pressLock, ai: !!isFounder },
    day: F.g.day,
  };
}
/** Kasse jetzt und Geldfluss seit dem letzten Bericht (aus den gemerkten Bewegungen) */
export function cashView(pf, s) {
  const now = cashOf(s);
  if (now == null) return null;
  if (onLedger(pf, s)) {
    // Hauptbuch (Stufe 2): Zahlungen des laufenden Quartals je Ursache aus dem Journal
    const since = Math.round(pf.acc.q.bal0.KASSE ?? 0);
    const rows = ledgerRows(ACC.bridgeOf(pf.acc.q.rows).kasse);
    return { now: Math.round(now), since, rows, rest: Math.round(now) - since - rows.reduce((a, r) => a + r.v, 0), ledger: true };
  }
  const cf = pf.cashFlow;
  const rows = Object.entries(cf?.items ?? {}).map(([k, v]) => ({ k, label: CASH_LBL[k] ?? 'Sonstiges', v: Math.round(v) })).filter((r) => r.v).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
  const since = cf?.start != null ? Math.round(cf.start) : null;
  // rest: was die Kasse seit dem Anfangsstand bewegt hat, ohne einer gemerkten Ursache zugeordnet zu sein (z. B. Stände
  // von vor der Aufzeichnung) – so ergeben Anfangsstand + Posten + Rest immer den heutigen Stand
  const rest = since != null ? Math.round(now) - since - rows.reduce((a, r) => a + r.v, 0) : 0;
  return splitRest({ now: Math.round(now), since, rows, rest }, cf, s);
}
/** öffentliche Angaben (Unternehmensansicht, Firmenporträt, MCP): grobe Brücke nur notiert, Pressemitteilungen */
export function publicView(F, pf, p = null) {
  return {
    bridge: pf.status === 'listed' ? bridgePublic(F, pf) : null,
    press: (pf.press ?? []).slice(0, 6).map((x) => ({ ...pressRow(x), mine: !!p && (x.reports ?? []).includes(p.id) })),
  };
}

// ====================================================================== Spieler-Aktionen und „Mein Tag“
export function actions(game, need) {
  return {
    firmPress: (p, m) => ({ firm: press(game.firm, need(p), { title: m.title, text: m.text }) }),
    firmPressDraft: (p, m) => pressDraft(game.firm, need(p), { mode: m.mode, notes: m.notes, title: m.title, text: m.text }),
    firmPressReport: (p, m) => (pressReport(game.firm, need(p), { symbol: m.symbol, firm: m.firm, id: m.id }), { ok: true }),
  };
}

registerTodo('firmdue', (g, p, ctx) => {
  const F = g.firm;
  const pf = F?.firmOf?.(p.id);
  if (!pf || pf.status === 'closed' || pf.status === 'ipo') return [];
  const s = F.stockOf(pf);
  if (!s?.fund) return [];
  const out = [];
  const target = { view: 'gruender' };
  if (pf.crisis) {
    const left = pf.crisis.due - g.day;
    out.push({ id: `firm-crisis-${pf.crisis.id}`, group: 'urgent', icon: 'warn', title: `${pf.name}: Krise „${R.CRISES[pf.crisis.kind]?.title ?? 'Krise'}“ entscheiden`,
      detail: left <= 0 ? 'Frist endet heute – sonst gilt die schlechteste Reaktion.' : `Noch ${left} Handelstag${left === 1 ? '' : 'e'} Zeit.`, deadline: ctx.dayStart(Math.max(0, left)), target: { ...target, area: 'geschaeft/lage' } });
  }
  if (pf.subsidy && !X.condOk(pf, pf.subsidy.id)) {
    out.push({ id: `firm-subsidy-${pf.subsidy.id}`, group: 'today', icon: 'alarm', title: `${pf.name}: Förderauflage verletzt`,
      detail: `${R.SUBSIDIES[pf.subsidy.id]?.cond ?? ''} – sonst Rückforderung beim nächsten Quartalsbericht.`, deadline: ctx.dayStart(Math.max(0, s.fund.nextEarningsDay - g.day)), target: { ...target, area: 'finanzen/finanzierung' } });
  }
  for (const h of pf.hedges ?? []) {
    if (h.due - g.day <= 1) out.push({ id: `firm-hedge-${h.id}`, group: 'watch', icon: 'timer', title: `${pf.name}: Absicherung ${R.HEDGE[h.inst]?.label ?? h.inst} wird fällig`, detail: 'Abrechnung zum dann gültigen Preis.', target: { ...target, area: 'finanzen/finanzierung' } });
  }
  if (pf.owner === p.id && pf.status === 'listed' && !F.windowWhy(pf)) {
    const left = pf.lastReportDay + (F.cfg.firmWindowDays ?? 5) - g.day;
    if (left <= 1) out.push({ id: `firm-window-${pf.reports}`, group: 'watch', icon: 'briefcase', title: `${pf.name}: Handelsfenster schließt ${left <= 0 ? 'heute' : 'morgen'}`, detail: 'Eigengeschäfte nur bis dahin oder bis zur Vorstandssitzung.', target: { ...target, area: 'vorstand/kapitalmarkt' } });
  }
  return out;
});

/** Neuaufsetzen der Börse: Handelstage verschieben */
export function shiftDays(pf, d) {
  if (Number.isFinite(pf.pressDay)) pf.pressDay += d;
  if (Number.isFinite(pf.agmDue)) pf.agmDue += d;
  for (const x of pf.recent ?? []) if (Number.isFinite(x.day)) x.day += d;
  for (const x of [...(pf.press ?? []), ...(pf.monthly ?? []), ...(pf.bridge?.hist ?? [])]) if (Number.isFinite(x.day)) x.day += d;
  if (pf.dueSent) for (const k of Object.keys(pf.dueSent)) if (Number.isFinite(pf.dueSent[k])) pf.dueSent[k] += d;
}
