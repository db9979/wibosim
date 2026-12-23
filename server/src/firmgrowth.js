// Spielerfirmen: Wachstum über mehrere Saisons. Drei Teile, alle mit kleinen Einhängepunkten in firm.js (Tagestakt,
// Quartalsbericht, Saisonwechsel, Wachstum, Ansichten, Aktionen) und firmops.js (Projektplätze, Projekt-Zeitleiste):
//
// 1. Langzeitprojekte (Forschungszentrum, neues Werk, Auslandsniederlassung): Kosten jetzt (Start aus dem
//    Quartalsbudget oder über einen Bankkredit), Fortschritt je Quartalsbericht mit Risiko auf Verzögerung, laufende
//    Kosten je Quartal. Mit jedem Fortschritt preist der Markt einen Teil der Wirkung ein (Teilwert, LONG_PRE), mit der
//    Fertigstellung wirkt der Rest ab dem neuen Quartal – dauerhaft über Gewinnniveau und Wachstum bzw. als zusätzlicher
//    Auslandsmarkt (firmabroad.grant). Nichts lässt sich beschleunigen; höchstens ein bis zwei gleichzeitig.
//    Bis 0.117 wirkten sie erst zum Saisonwechsel nach der Fertigstellung und gingen in typischer Spieldauer nie in
//    Betrieb (docs/BALANCING.md, Abschnitt 36).
// 2. Firmenstufen Kleiner Mittelstand, Mittelstand, Konzern, Indexkandidat nach Jahresumsatz, Wert und Dauer (die erste
//    hieß bis Paket 8 „Startup“, in Paket 8 „Kleinbetrieb“; Kennung 'startup' bleibt. Die Firma beginnt mit der Übernahme
//    eines eingeführten kleinen Mittelständlers: bei der Mindesteinlage je nach Branche rund 80 bis 220 Beschäftigte und
//    10 bis 120 Mio. € Jahresumsatz, mit mehr Einlage proportional mehr – nach EU-Abgrenzung ein mittleres, kein kleines
//    Unternehmen; Paket 9). Jede Stufe schaltet
//    etwas frei (Langzeitprojekte, zweiter Platz, Auslandsniederlassung, zusätzlicher Projektplatz, WIBO-10-Prüfung).
//    Indexüberprüfung zu jedem Saisonwechsel nach festen Regeln (Börsenwert, Ø Tagesumsatz, Streubesitz, zweimal in
//    Folge). Aufnahme ersetzt den kleinsten Wert des WIBO-10, Herausnahme holt den größten Wert außerhalb zurück; die
//    Basis wird verkettet (Indexstand springt nicht), die Index-ETFs schichten um und kaufen bzw. verkaufen über einen
//    gestreckten Auftrag im Orderbuch nach.
// 3. Saisonthemen: Jede Saison begünstigt ein Thema zwei Branchen. Angekündigt eine Woche vor Saisonende, wirksam ab
//    Saisonbeginn: Branchenstimmung (macro.sectorMood) bekommt täglich etwas Rückenwind bis zu einem Deckel – das trifft
//    alle Aktien der Branchen, Startups (Quartalszahlen), Rivalen und Computerfirmen gleich. Spielerfirmen der Branche
//    bzw. mit passendem Branchenschwerpunkt bekommen dazu einen kleinen Nachfrage-Rückenwind im Gewinnniveau (gedeckelt,
//    gilt eine Saison). Den Schwerpunkt (eine Nachbarbranche) kann der Gründer einmal je Saison gegen Kosten umstellen.
//
// Wirkung der Langzeitprojekte: Teilwert und Rest zählen in der laufenden Saison (gewollt: die Wahl soll sich im Rang
// zeigen). Saisonthemen wirken weiter zum Saisonwechsel VOR dem Neusetzen der Ranglistenbasis (firm.rebase). Alles läuft
// über Unternehmenszahlen, nie direkt über den Kurs.
// Zustand: an der Firma pf.growth, übergreifend F.plus.growth (Saisonthema, Indexüberprüfungen) – beides im
// Firmen-Schnappschuss (Diagnose-Export: Bereich meta:firm).
import * as C from './firmops.js';
import * as P from './firmplay.js';
import * as AB from './firmabroad.js';
import { neighbors } from './firmmodel.js';
import { SECTORS, INDEX_SYMBOLS } from './world.js';
import { startInstitutional } from './bots.js';
import { seasonMs } from './game/consts.js';
import { news, mio, pctS, seeded, front } from './firmstrat.js';
import { clamp, r2, uid } from './util.js';
import { RATINGS } from './ratings.js';
import * as ACC from './firmacc.js';   // Hauptbuch (Stufe 2): Langzeitprojekte als Investition

const DAY = 86_400_000;
const PAPER = 'Börsenzeitung';
export const on = (F) => C.on(F) && F.cfg.firmGrowth !== false;
const themesOn = (F) => F.cfg.firmThemes !== false;
const live = (pf) => pf.status === 'startup' || pf.status === 'listed';

// ====================================================================== Regeln
/** Langzeitprojekte. cost/run: Quartalsgewinne (E) beim Start bzw. je Quartal; need: Quartale Fortschritt; delay:
 *  Grundrisiko je Quartal; k: Gewinnniveau (dauerhaft); g: Wachstum (dauerhaft, je Jahr) */
export const LONG = {
  forschung: { label: 'Forschungszentrum', tier: 1, cost: 1.5, run: 0.15, need: 3, delay: 0.2, k: 0.04, g: 0.003,
    text: 'Eigenes Forschungszentrum: bessere Produkte und Verfahren – dauerhaft höhere Marge und etwas mehr Wachstum.' },
  werk: { label: 'Neues Werk', tier: 1, cost: 2.5, run: 0.2, need: 4, delay: 0.25, k: 0.07, g: 0.002,
    text: 'Zweites großes Werk: mehr Kapazität und Umsatz – dauerhaft höheres Gewinnniveau, etwas mehr Wachstum.' },
  ausland: { label: 'Auslandsniederlassung', tier: 2, cost: 1.2, run: 0.1, need: 3, delay: 0.3, k: 0, g: 0, abroad: true,
    text: 'Eigene Niederlassung in einem Nachbarland: ein Auslandsmarkt über die Höchstzahl hinaus, Anlauf ab der zweiten Stufe und bessere Qualität des Eintritts.' },
};
/** Teilwert: mit jedem Quartal Fortschritt preist der Markt diesen Anteil der Wirkung (Gewinnniveau) ein */
export const LONG_PRE = 0.5;
/** Start über einen Bankkredit statt aus dem Quartalsbudget: Bereitstellungsgebühr (Anteil der Startkosten), nur bis
 *  zur Note BB (Hochzins darunter bekommt keinen Investitionskredit); die Schulden steigen um die Startkosten */
export const LONG_CREDIT = { fee: 0.06, maxNotch: 11 };
/** Firmenstufen (Mio. €, mal firmTierScale). Indexkandidat ergibt sich aus den Indexregeln (unten). Mittelstand: 2 statt
 *  4 Quartalsberichte (in Echtzeit etwa ein Bericht je Saison; BALANCING 36) */
export const TIERS = [
  { id: 'startup', label: 'Kleiner Mittelstand', opens: 'Projekte, Standorte, Marke, Börsengang' },
  { id: 'mittelstand', label: 'Mittelstand', rev: 12, val: 60, reports: 2, opens: 'Langzeitprojekte: Forschungszentrum und neues Werk (eines gleichzeitig)' },
  { id: 'konzern', label: 'Konzern', rev: 30, val: 150, seasons: 2, listed: true, opens: 'Zwei Langzeitprojekte gleichzeitig, Auslandsniederlassung über die Höchstzahl der Auslandsmärkte hinaus, ein zusätzlicher Projektplatz' },
  { id: 'index', label: 'Indexkandidat', opens: 'Aufnahme in den WIBO-10 bei der Indexüberprüfung zum Saisonwechsel' },
];
/** Saisonthemen (fiktive Schwerpunkte der Regierung und der Wirtschaftspresse Wiboriens) */
export const THEMES = {
  energiewende: { title: 'Energiewende', sectors: ['energy', 'utilities'], text: 'Netze, Speicher und Kraftwerke stehen im Mittelpunkt – Energieerzeuger und Versorger haben Rückenwind.' },
  gesundheit: { title: 'Gesundheit', sectors: ['pharma', 'health'], text: 'Kliniken, Pflege und neue Arzneien sind das große Thema – Pharma und Gesundheit profitieren.' },
  digitalisierung: { title: 'Digitalisierung', sectors: ['tech', 'telecom'], text: 'Behörden und Betriebe werden digital – Technologie und Telekommunikation sind gefragt.' },
  mobilitaet: { title: 'Mobilität', sectors: ['auto', 'logistics'], text: 'Neue Antriebe und schnellere Lieferketten – Autobauer und Logistik bekommen Aufträge.' },
  infrastruktur: { title: 'Infrastruktur', sectors: ['industry', 'materials'], text: 'Brücken, Schienen und Fabriken werden erneuert – Industrie und Grundstoffe sind gefragt.' },
  wohnen: { title: 'Wohnen und Bauen', sectors: ['realestate', 'banks'], text: 'Wohnungsbau hat Vorrang – Immobilien und Baufinanzierer profitieren.' },
  kaufkraft: { title: 'Kaufkraft', sectors: ['consumer', 'media'], text: 'Entlastungen stärken die Haushalte – Konsum, Medien und Unterhaltung legen zu.' },
  sicherheit: { title: 'Sicherheit', sectors: ['defense', 'telecom'], text: 'Schutz von Netzen und Grenzen wird ausgebaut – Verteidigung und sichere Kommunikation sind gefragt.' },
};
const THEME_IDS = Object.keys(THEMES);
/** Indexregeln: Mindestwerte (mal Einstellungen), Puffer fürs Bleiben */
export const IDX = { float: 0.25, stayK: 0.6, listedSeasons: 1 };

const sc = (F) => Math.max(0.1, Number(F.cfg.firmTierScale) || 1);
const qE = (s) => C.qE(s);
const longMaxCfg = (F) => clamp(Math.round(Number(F.cfg.firmLongMax ?? 2)), 0, 2);
const capK = (F) => Math.max(0, Number(F.cfg.firmLongCapK ?? 25) / 100);

/** Zustand an der Firma (ältere Stände ziehen nach) */
export function ensure(pf) {
  pf.growth ??= {};
  const x = pf.growth;
  x.tier ??= 0; x.hist ??= []; x.since ??= {};
  x.long ??= []; x.done ??= [];
  x.k ??= 0; x.g ??= 0; x.cand ??= 0;
  x.focus ??= null; x.themeK ??= 0;
  return x;
}
/** übergreifender Zustand (Saisonthema, Indexüberprüfungen) */
export function state(F) {
  F.plus ??= {};
  const st = (F.plus.growth ??= {});
  st.theme ??= null; st.next ??= null; st.reviews ??= []; st.log ??= [];
  return st;
}

// ====================================================================== Kennzahlen
/** Jahresumsatz in Mio. € (letzte vier Quartale; weniger Quartale hochgerechnet) */
export function annualRevenue(s) {
  const qs = (s?.fund?.quarters ?? []).slice(-4).filter((q) => Number.isFinite(q.revenue));
  if (!qs.length) return 0;
  return r2((qs.reduce((a, q) => a + q.revenue, 0) * 4) / qs.length);
}
/** Wert in €: notiert Börsenwert, sonst Buchwert */
export function valueOf(pf, s) {
  if (!s) return 0;
  if (pf.status === 'listed') return s.delisted ? 0 : Math.max(0, s.last * s.shares);
  return Math.max(0, s.fund?.bs?.eq ?? 0);
}
const seasonsOld = (F, pf) => Math.max(0, F.g.season.n - (pf.foundedSeason ?? F.g.season.n));
const freeFloat = (F, pf, s) => (s?.shares ? clamp(1 - F.groupShares(pf) / s.shares, 0, 1) : 0);

/** Prüfliste für eine Stufe (1 = Mittelstand, 2 = Konzern) */
export function tierChecks(F, pf, s, n) {
  const t = TIERS[n], k = sc(F), out = [];
  if (!t) return out;
  if (t.listed) out.push({ id: 'listed', label: 'An der Börse notiert', ok: pf.status === 'listed' });
  if (t.rev) { const have = annualRevenue(s); out.push({ id: 'rev', label: `Jahresumsatz mindestens ${r2(t.rev * k)} Mio. €`, ok: have >= t.rev * k, have, need: r2(t.rev * k) }); }
  if (t.val) { const have = r2(valueOf(pf, s) / 1e6); out.push({ id: 'val', label: `${pf.status === 'listed' ? 'Börsenwert' : 'Eigenkapital'} mindestens ${r2(t.val * k)} Mio. €`, ok: have >= t.val * k, have, need: r2(t.val * k) }); }
  if (t.reports) out.push({ id: 'reports', label: `Mindestens ${t.reports} Quartalsberichte`, ok: (pf.reports ?? 0) >= t.reports, have: pf.reports ?? 0, need: t.reports });
  if (t.seasons) out.push({ id: 'seasons', label: `Mindestens ${t.seasons} Saisonwechsel seit der Gründung`, ok: seasonsOld(F, pf) >= t.seasons, have: seasonsOld(F, pf), need: t.seasons });
  return out;
}
/** Indexregeln für eine Firma: Liste der Bedingungen (ok je Bedingung) */
export function indexChecks(F, pf, s, { stay = false } = {}) {
  const g = F.g, x = ensure(pf), k = stay ? IDX.stayK : 1;
  const mcap = pf.status === 'listed' && s && !s.delisted ? s.last * s.shares : 0;
  const minM = Math.max(0, Number(F.cfg.firmIndexMcap ?? 400)) * 1e6 * k;
  const minT = Math.max(0, Number(F.cfg.firmIndexTurnover ?? 0.2)) * 1e6 * k;
  const turn = s?.turnoverAvg ?? 0;
  const ff = freeFloat(F, pf, s);
  const out = [
    { id: 'listed', label: 'An der Börse notiert', ok: pf.status === 'listed' && !!s && !s.delisted },
    { id: 'tier', label: 'Stufe Konzern seit mindestens einer Saison', ok: x.tier >= 2 && Number.isFinite(x.since[2]) && x.since[2] < g.season.n },
    { id: 'mcap', label: `Börsenwert mindestens ${mio(minM)}`, ok: mcap >= minM, have: Math.round(mcap), need: Math.round(minM) },
    { id: 'turn', label: `Ø Tagesumsatz an der Börse mindestens ${mio(minT)}`, ok: turn >= minT, have: Math.round(turn), need: Math.round(minT) },
    { id: 'float', label: `Streubesitz mindestens ${pctS(IDX.float)}`, ok: ff >= IDX.float, have: r2(ff), need: IDX.float },
  ];
  return stay ? out.filter((c) => c.id !== 'tier') : out;
}
const allOk = (cs) => cs.every((c) => c.ok);
export const inIndex = (pf) => pf.status === 'listed' && INDEX_SYMBOLS.has(pf.symbol);
/** angezeigte Stufe: 0–2 erreicht (bleibt), 3 = erfüllt gerade die Indexregeln bzw. ist im WIBO-10 */
export function tierOf(F, pf) {
  const x = ensure(pf);
  if (x.tier >= 2 && (inIndex(pf) || allOk(indexChecks(F, pf, F.stockOf(pf))))) return 3;
  return x.tier;
}

// ====================================================================== Stufen
/** Aufstieg prüfen (je Quartalsbericht und zum Saisonwechsel); Stufen 1 und 2 bleiben erreicht */
export function checkTier(F, pf, s) {
  if (!on(F) || !live(pf) || !s?.fund) return false;
  const x = ensure(pf);
  let up = false;
  while (x.tier < 2 && allOk(tierChecks(F, pf, s, x.tier + 1))) {
    x.tier++;
    x.since[x.tier] = F.g.season.n;
    x.hist = front(x.hist, { tier: x.tier, day: F.g.day, season: F.g.season.n }, 8);
    up = true;
    const t = TIERS[x.tier];
    F.logDecision(pf, { kind: 'wachstum', text: `Aufstieg zur Stufe ${t.label}` });
    news(F, pf, `${pf.name} steigt ${x.tier === 1 ? 'in den Mittelstand' : 'in die Liga der Konzerne'} auf`, 0, { source: PAPER, chronicle: 'founder', short: `Stufe ${t.label}` });
    F.tell(pf, `Neue Stufe: ${t.label}`, `${pf.name} ist jetzt ${t.label}. Neu möglich: ${t.opens}.`);
    F.g.diag?.count?.('firma', `stufe:${t.id}`);
  }
  if (up) F.touch();
  return up;
}

// ====================================================================== Langzeitprojekte
/** Höchstzahl gleichzeitig: Mittelstand 1, Konzern 2 (gedeckelt durch firmLongMax) */
export function longMax(F, pf) {
  const t = ensure(pf).tier;
  return Math.min(longMaxCfg(F), t >= 2 ? 2 : t >= 1 ? 1 : 0);
}
/** zusätzlicher Projektplatz ab Stufe Konzern (firmops.project) */
export function projBonus(F, pf) { return on(F) && (pf.growth?.tier ?? 0) >= 2 ? 1 : 0; }
/** dauerhafter Wachstumszuschlag aus fertigen Langzeitprojekten (firm.#growth) */
export function gAdd(pf) { return Number(pf.growth?.g) || 0; }
/** Kosten beim Start in € (Auslandsniederlassung: wie ein Markteintritt mal 1,2 × cost) */
export function costOf(F, pf, s, kind, country = null) {
  const L = LONG[kind];
  if (!L) return 0;
  const E = qE(s);
  if (L.abroad) return Math.round(L.cost * AB.AB.entryK * (AB.COUNTRIES[country]?.size ?? 0.1) * E);
  return Math.round(L.cost * E);
}
const runOf = (F, pf, s, x) => Math.round((LONG[x.kind]?.run ?? 0.1) * qE(s));
/** Verzögerungsrisiko je Quartal: Grundrisiko × Einstellung, schlechte Stimmung erhöht, gute senkt */
export function delayP(F, pf, kind) {
  const m = pf.staff?.mood ?? 60;
  const f = m < 45 ? 1.4 : m >= 70 ? 0.75 : 1;
  return clamp((LONG[kind]?.delay ?? 0.2) * f * Math.max(0, Number(F.cfg.firmLongDelay ?? 1)), 0, 0.9);
}
/** Warum ein Langzeitprojekt dieser Art (noch) nicht startet – leere Liste = möglich */
export function whyNot(F, pf, s, kind, country = null) {
  const L = LONG[kind], x = ensure(pf), why = [];
  if (!L) return ['Unbekannte Projektart'];
  if (!on(F)) why.push('Langzeitprojekte sind derzeit abgeschaltet');
  if (x.tier < L.tier) why.push(`Erst ab Stufe ${TIERS[L.tier].label}`);
  if (x.long.filter((y) => y.status === 'laeuft' || y.status === 'fertig').length >= longMax(F, pf)) why.push(`Höchstens ${longMax(F, pf) || 'kein'} Langzeitprojekt${longMax(F, pf) === 1 ? '' : 'e'} gleichzeitig (Stufe ${TIERS[x.tier].label})`);
  if (x.long.some((y) => y.kind === kind && y.status !== 'aktiv')) why.push(`${L.label}: läuft schon`);
  if (L.k && x.k >= capK(F) - 1e-9) why.push(`Deckel erreicht: Langzeitprojekte wirken zusammen höchstens ${pctS(capK(F))} aufs Gewinnniveau`);
  if (L.abroad) {
    if (!AB.on(F)) why.push('Die Auslandsexpansion ist derzeit abgeschaltet');
    else if (country && !AB.COUNTRIES[country]) why.push('Bitte ein Land wählen');
    else if (country && (pf.abroad?.markets ?? []).some((m) => m.id === country)) why.push(`Die Firma ist schon in ${AB.COUNTRIES[country].name}`);
    else if (country && x.long.some((y) => y.country === country && y.status !== 'aktiv')) why.push('Für dieses Land läuft schon eine Niederlassung');
  }
  return why;
}
/** Spieleraktion: op start | stop | focus */
export function act(F, p, o = {}) {
  const pf = F.founderFirm(p);
  if (pf.status === 'ipo' || pf.status === 'closed') throw new Error(pf.status === 'ipo' ? 'Während der Zeichnungsfrist ruht der Betrieb der Vorstandsentscheidungen' : 'Die Firma ist beendet');
  if (!C.on(F)) throw new Error('Diese Steuerung ist derzeit abgeschaltet');
  C.ensure(pf); ensure(pf);
  const s = F.stockOf(pf);
  if (!s?.fund) throw new Error('Firma nicht gefunden');
  const op = String(o.op ?? '');
  if (op === 'start') start(F, pf, s, String(o.kind ?? ''), o.country ? String(o.country) : null, o);
  else if (op === 'stop') stop(F, pf, String(o.id ?? ''));
  else if (op === 'focus') setFocus(F, pf, s, o.focus == null || o.focus === '' ? null : String(o.focus), o);
  else throw new Error('Unbekannte Aktion');
  F.touch();
  return F.view(p);
}
function budgetKind() { if (!P.BUDGET_KINDS.wachstum) P.BUDGET_KINDS.wachstum = 'Langzeitprojekte und Schwerpunkt'; }
/** Ausgabe aus dem Quartalsbudget (Rückfrage beim Überziehen) und der Firmenkasse; why: Gewinnbrücke */
function pay(F, pf, s, real, o, what, why = 'projekte', cap = null) {
  budgetKind();
  const over = P.gate(F, pf, s, real, { over: !!o.over });
  C.mut(F, pf, s, () => (cap ? ACC.asCapex(() => C.book(F, pf, s, -real), cap) : C.book(F, pf, s, -real)), why);
  P.spend(F, pf, s, real, 'wachstum');
  if (over) P.charge(F, pf, s, over, what);
}
/** Warum kein Investitionskredit (leer = möglich) */
export function creditWhy(F, pf, s) {
  const n = s?.fund?.cr?.n ?? 99;
  if (n > LONG_CREDIT.maxNotch) return [`Die Bank finanziert Langzeitprojekte nur bis zur Note BB (jetzt ${RATINGS[Math.min(RATINGS.length - 1, Math.round(n))] ?? '–'})`];
  if (pf.bank?.open) return ['Erst das offene Bankgespräch klären'];
  return [];
}
function start(F, pf, s, kind, country, o) {
  const L = LONG[kind];
  if (!L) throw new Error('Bitte eine Projektart wählen');
  if (L.abroad && !country) throw new Error('Bitte ein Land wählen');
  const why = whyNot(F, pf, s, kind, country);
  if (why.length) throw new Error(why[0]);
  const cost = costOf(F, pf, s, kind, country);
  const name = L.abroad ? `${L.label} ${AB.COUNTRIES[country].name}` : L.label;
  const credit = o.finance === 'kredit';
  if (credit) {
    // Investitionskredit: nicht aus dem Quartalsbudget, dafür Gebühr; die Schulden steigen (Kreditauflagen, firmrisk.js)
    const cw = creditWhy(F, pf, s);
    if (cw.length) throw new Error(cw[0]);
    const fee = Math.round(cost * LONG_CREDIT.fee);
    // Hauptbuch (Stufe 2): Langzeitprojekt als Investition über einen Investitionskredit (Kasse an FK_INV, Anlage)
    C.mut(F, pf, s, () => ACC.asCapex(() => C.book(F, pf, s, -cost), { kind: 'projekt', what: `Langzeitprojekt ${name}`, fin: 'FK_INV' }), 'projekte');
    C.mut(F, pf, s, () => C.book(F, pf, s, -fee), 'zinsen');
    F.logDecision(pf, { kind: 'wachstum', text: `${name} über einen Investitionskredit finanziert: ${mio(cost)}, Gebühr ${mio(fee)}` });
  } else pay(F, pf, s, cost, o, name, 'projekte', { kind: 'projekt', what: `Langzeitprojekt ${name}` });
  const x = ensure(pf);
  const y = { id: uid(3), kind, name, country: L.abroad ? country : null, day: F.g.day, season: F.g.season.n, rep: pf.reports ?? 0, need: L.need, prog: 0, delays: 0, spent: cost, cost, status: 'laeuft', doneDay: null, doneSeason: null, log: [], kPre: 0, credit };
  x.long.push(y);
  F.logDecision(pf, { kind: 'wachstum', text: `Langzeitprojekt ${name} gestartet: ${mio(cost)}, ${L.need} Quartale, Teilwert mit jedem Fortschritt, volle Wirkung ab dem Quartal nach der Fertigstellung` });
  if (pf.status === 'listed') news(F, pf, `${pf.name} startet ein Langzeitprojekt: ${name}`, 0.03, { chronicle: 'board', short: `${name} gestartet` });
  F.tell(pf, `Langzeitprojekt ${name} gestartet`, `Kosten ${mio(cost)}${credit ? ' über einen Investitionskredit' : ''}. Fortschritt je Quartalsbericht (${L.need} Quartale, Verzögerungsrisiko etwa ${pctS(delayP(F, pf, kind))} je Quartal, laufende Kosten etwa ${mio(runOf(F, pf, s, y))} je Quartal). Mit jedem Fortschritt preist der Markt einen Teil der Wirkung ein; voll wirkt es ab dem Quartal nach der Fertigstellung.`);
  F.g.diag?.count?.('firma', `langzeit:${kind}`);
  return y;
}
function stop(F, pf, id) {
  const x = ensure(pf);
  const y = x.long.find((z) => z.id === id);
  if (!y) throw new Error('Unbekanntes Langzeitprojekt');
  if (y.status !== 'laeuft') throw new Error('Ein fertiges Projekt geht mit dem nächsten Quartal in Betrieb');
  // der schon eingepreiste Teilwert fällt wieder weg
  if (y.kPre > 0) {
    const s = F.stockOf(pf);
    if (s?.fund) C.mut(F, pf, s, () => C.level(s, 1 / (1 + y.kPre) - 1), 'projekte');
    x.k = Math.max(0, Math.round((x.k - y.kPre) * 1e5) / 1e5);
    y.kPre = 0;
  }
  x.long = x.long.filter((z) => z !== y);
  x.done = front(x.done, { ...y, status: 'abgebrochen', endDay: F.g.day, endSeason: F.g.season.n, log: undefined }, 8);
  F.logDecision(pf, { kind: 'wachstum', text: `Langzeitprojekt ${y.name} abgebrochen – ${mio(y.spent)} abgeschrieben` });
}
/** Quartalsbericht: Fortschritt oder Verzögerung, laufende Kosten (nicht im Startquartal) */
function quarterLong(F, pf, s) {
  const x = ensure(pf);
  // ältere Stände: fertig gemeldet und noch nicht in Betrieb → jetzt (ab dem Quartal nach der Fertigstellung)
  if (x.long.some((y) => y.status === 'fertig')) activateLong(F, pf, s, { now: true });
  for (const y of [...x.long]) {
    if (y.status !== 'laeuft' || (pf.reports ?? 0) <= y.rep) continue;
    const run = runOf(F, pf, s, y);
    if (run > 0) {
      C.mut(F, pf, s, () => C.bookRun(F, pf, s, -run), 'projekte');
      y.spent = Math.round(y.spent + run);
    }
    // feste Zufallsquelle je Firma, Projekt und Bericht (gleicher Spielstand → gleicher Ausgang)
    const late = seeded(`langzeit:${pf.id}:${y.id}:${pf.reports}`)() < delayP(F, pf, y.kind);
    if (late) {
      y.delays++;
      y.log = front(y.log, { day: F.g.day, what: 'verzögert' }, 8);
      F.tell(pf, `${y.name}: Verzögerung`, `In diesem Quartal ging es nicht voran (Genehmigungen, Lieferanten, Fachkräfte). Stand ${y.prog} von ${y.need} Quartalen; die laufenden Kosten (${mio(run)}) fallen trotzdem an.`);
      continue;
    }
    y.prog++;
    y.log = front(y.log, { day: F.g.day, what: `Quartal ${y.prog} von ${y.need}` }, 8);
    // Teilwert: der Markt preist einen Teil der Wirkung mit jedem Fortschritt ein (gedeckelt wie die volle Wirkung)
    const L = LONG[y.kind];
    if (L?.k && y.prog < y.need) {
      const k = Math.max(0, Math.min((L.k * LONG_PRE) / y.need, capK(F) - x.k));
      if (k > 0) {
        C.mut(F, pf, s, () => C.level(s, k), 'projekte');
        y.kPre = Math.round(((1 + (y.kPre ?? 0)) * (1 + k) - 1) * 1e5) / 1e5;
        x.k = Math.round((x.k + k) * 1e5) / 1e5;
      }
    }
    if (y.prog >= y.need) {
      y.status = 'fertig'; y.doneDay = F.g.day; y.doneSeason = F.g.season.n;
      F.logDecision(pf, { kind: 'wachstum', text: `Langzeitprojekt ${y.name} fertig – in Betrieb ab dem neuen Quartal` });
      if (pf.status === 'listed') news(F, pf, `${pf.name}: ${y.name} fertiggestellt und in Betrieb`, 0.05, { chronicle: 'board', short: `${y.name} fertig` });
      activateLong(F, pf, s, { now: true });
    }
  }
}
/** fertige Projekte gehen in Betrieb (dauerhafte Wirkung, gedeckelt): mit dem Bericht der Fertigstellung (now) bzw.
 *  ältere Stände spätestens zum Saisonwechsel */
function activateLong(F, pf, s, { now = false } = {}) {
  const x = ensure(pf);
  for (const y of [...x.long]) {
    if (y.status !== 'fertig' || (!now && !(y.doneSeason < F.g.season.n))) continue;
    const L = LONG[y.kind];
    let eff = '';
    if (L.abroad) {
      const m = AB.grant(F, pf, s, y.country, { q: 1.15, stage: 1 });
      eff = m ? `Auslandsmarkt ${AB.COUNTRIES[y.country].name} (Anlauf ab Stufe 2)` : 'kein zusätzlicher Markt (schon vorhanden)';
    } else {
      // Rest nach dem Teilwert: Gesamtwirkung (1 + kPre)(1 + k) = 1 + L.k
      const pre = y.kPre ?? 0;
      const k = Math.max(0, Math.min((1 + L.k) / (1 + pre) - 1, capK(F) - x.k));
      if (k > 0) C.mut(F, pf, s, () => C.level(s, k), 'projekte');
      x.k = Math.round((x.k + k) * 1e5) / 1e5;
      x.g = Math.round((x.g + L.g) * 1e5) / 1e5;
      F.regrow(pf);
      eff = `Gewinnniveau +${pctS(k, 1)}, Wachstum +${pctS(L.g, 1)} je Jahr`;
    }
    y.status = 'aktiv'; y.liveSeason = F.g.season.n; y.eff = eff;
    x.long = x.long.filter((z) => z !== y);
    x.done = front(x.done, { ...y, log: undefined, endDay: F.g.day, endSeason: F.g.season.n }, 8);
    F.logDecision(pf, { kind: 'wachstum', text: `${y.name} in Betrieb: ${eff}` });
    F.tell(pf, `${y.name} in Betrieb`, `Ab jetzt wirkt das Langzeitprojekt dauerhaft: ${eff}.`);
  }
}

// ====================================================================== Saisonthemen
const lead = (F) => Math.min(Math.max(0, Number(F.cfg.firmThemeLeadDays ?? 7)) * DAY, seasonMs(F.cfg) / 4);
const nowOf = (F) => F.g.clock?.now?.() ?? Date.now();
/** Thema der Saison n (feste Zufallsquelle, nie zweimal hintereinander dasselbe) */
export function pickTheme(n, prev = null) {
  const pool = THEME_IDS.filter((id) => id !== prev);
  return pool[Math.floor(seeded(`saisonthema:${n}`)() * pool.length)] ?? THEME_IDS[0];
}
export const themeOf = (F) => (themesOn(F) ? THEMES[state(F).theme?.id] ?? null : null);
const sectorNames = (t) => t.sectors.map((k) => SECTORS[k]?.name ?? k).join(' und ');
/** Passt die Firma zum Thema? 1 = eigene Branche, 0,5 = Schwerpunkt, 0 = nein */
export function fit(pf, t) {
  if (!t) return 0;
  if (t.sectors.includes(pf.sector)) return 1;
  if (pf.growth?.focus && t.sectors.includes(pf.growth.focus)) return 0.5;
  return 0;
}
function themeNews(F, id, title, sectors) {
  F.g.addNews({ id, title, source: PAPER, real: false, sentiment: 0, sectors, ts: Date.now() }, false);
}
/** Thema setzen (Saisonbeginn bzw. erster Takt nach dem Einbau) */
function setTheme(F, quiet = false) {
  const st = state(F), n = F.g.season.n;
  const id = st.next?.season === n && THEMES[st.next.id] ? st.next.id : pickTheme(n, st.theme?.id ?? null);
  st.theme = { season: n, id, day: F.g.day };
  st.next = null;
  st.log = front(st.log, { season: n, id }, 12);
  const t = THEMES[id];
  if (!quiet) themeNews(F, `thema-${n}`, `Saisonthema ${t.title}: ${sectorNames(t)} mit Rückenwind`, t.sectors);
  F.touch();
}
/** eine Woche vor Saisonende: nächstes Thema ankündigen */
function announce(F) {
  const st = state(F), g = F.g, n = g.season.n + 1;
  if (st.next?.season === n || !(g.season?.endsAt > 0) || nowOf(F) < g.season.endsAt - lead(F)) return;
  const id = pickTheme(n, st.theme?.id ?? null), t = THEMES[id];
  st.next = { season: n, id, day: g.day, ts: Date.now() };
  themeNews(F, `thema-ank-${n}`, `Angekündigt: Saison ${n} steht im Zeichen von „${t.title}“ – ${sectorNames(t)} dürften profitieren`, t.sectors);
  g.log?.('season', `Saisonthema der nächsten Saison: ${t.title} (${sectorNames(t)})`);
  for (const pf of F.active()) {
    if (!live(pf) || F.g.players.get(pf.owner)?.rival) continue;
    const f = fit(pf, t);
    F.tell(pf, `Nächstes Saisonthema: ${t.title}`, `${t.text} ${f >= 1 ? 'Eure Branche passt – Rückenwind ab der neuen Saison.' : f > 0 ? 'Euer Branchenschwerpunkt passt – etwas Rückenwind ab der neuen Saison.' : 'Eure Branche gehört nicht dazu. Den Branchenschwerpunkt (Wachstum & Berichte → Wachstum & Ausland) könnt ihr einmal je Saison umstellen.'}`);
  }
  F.touch();
}
/** täglich: Branchenstimmung der Themenbranchen bis zum Deckel anheben (nie darüber, nie nach unten) */
function moodWind(F) {
  const t = themeOf(F), m = F.g.macro?.sectorMood;
  if (!t || !m) return;
  const cap = clamp(Number(F.cfg.firmThemeMood ?? 0.1), 0, 0.5), step = cap / 5;
  if (!(cap > 0)) return;
  for (const k of t.sectors) if (Number.isFinite(m[k]) && m[k] < cap) m[k] = Math.min(cap, m[k] + step);
}
/** Saisonbeginn: Nachfrage-Rückenwind der Spielerfirmen neu setzen (alte Saison raus, neue rein) */
function themeLevel(F, pf, s) {
  const x = ensure(pf);
  const want = themesOn(F) ? clamp(Number(F.cfg.firmThemeBoost ?? 2), 0, 5) / 100 * fit(pf, themeOf(F)) : 0;
  const prev = x.themeK ?? 0;
  if (Math.abs(want - prev) < 1e-9) return;
  const k = (1 + want) / (1 + prev) - 1;
  C.mut(F, pf, s, () => C.level(s, k), 'markt');
  x.themeK = Math.round(want * 1e6) / 1e6;
}
/** Schwerpunkt umstellen: Nachbarbranche oder keiner, einmal je Saison, mit Kosten; Rückenwind ab dem Saisonwechsel */
function setFocus(F, pf, s, focus, o) {
  const x = ensure(pf), n = F.g.season.n;
  if (!themesOn(F)) throw new Error('Saisonthemen sind derzeit abgeschaltet');
  if (focus != null && !neighbors(pf.sector).includes(focus)) throw new Error('Schwerpunkt: nur eine Nachbarbranche der eigenen Branche');
  if (focus === x.focus) throw new Error('Das ist schon der Schwerpunkt');
  if (x.focusSeason === n) throw new Error('Den Branchenschwerpunkt kann der Vorstand nur einmal je Saison umstellen');
  const cost = focusCost(F, s);
  if (cost > 0) pay(F, pf, s, cost, o, 'Branchenschwerpunkt', 'markt');
  x.focus = focus; x.focusSeason = n;
  F.logDecision(pf, { kind: 'wachstum', text: `Branchenschwerpunkt: ${focus ? SECTORS[focus]?.name ?? focus : 'keiner'} (Umbau ${mio(cost)}, wirkt ab dem Saisonwechsel)` });
}
const focusCost = (F, s) => Math.round(Math.max(0, Number(F.cfg.firmFocusCost ?? 0.5)) * qE(s));

// ====================================================================== WIBO-10: Indexüberprüfung
const mcapOf = (s) => (s && !s.delisted ? s.last * s.shares : 0);
/** gestreckter Auftrag der Index-ETFs über das Orderbuch (wie Grünfonds Waldmark, bots.js) */
function etfFlow(F, s, side) {
  const k = Math.max(0, Number(F.cfg.firmIndexFlow ?? 3));
  if (!s || s.delisted || !(k > 0) || !(s.last > 0)) return 0;
  const was = s.instJob;
  startInstitutional(s, side, k);
  const add = s.instJob.total;
  // laufender Auftrag (z. B. Grünfonds) bleibt: gleiche Richtung aufstocken, sonst nur der neue
  if (was && was.side === side) { was.total += add; was.remaining += add; s.instJob = was; }
  return add;
}
/** WIBO-10: Wert out gegen in tauschen, Basis verketten (Stand bleibt), übrige Indizes und Index-ETFs nachziehen */
export function swapW10(F, outSym, inSym) {
  const g = F.g, I = g.indices;
  if (!I || !INDEX_SYMBOLS.has(outSym) || INDEX_SYMBOLS.has(inSym)) return null;
  const before = g.index().value;
  const old = I.w10Sum(), base = I.w10Base();
  INDEX_SYMBOLS.delete(outSym);
  INDEX_SYMBOLS.add(inSym);
  const now = I.w10Sum();
  I.st.w10 = { members: [...INDEX_SYMBOLS], base: old > 0 && now > 0 ? (base * now) / old : base };
  const keep = I.st.lastRebalanceDay;
  I.rebalance({ silent: true });
  I.st.lastRebalanceDay = keep;
  I.st.changes = [{ day: g.day, up: [], down: [], out: outSym, w10: inSym }, ...(I.st.changes ?? [])].slice(0, 12);
  try { g.etfs?.onDelist?.(outSym); } catch (e) { console.warn('[wachstum/etf]', e.message); }   // Index-ETFs schichten um (NAV bleibt)
  const buy = etfFlow(F, g.stocks.get(inSym), 'buy');
  const sell = etfFlow(F, g.stocks.get(outSym), 'sell');
  g.metaDirty = true;
  return { before, after: g.index().value, buy, sell };
}
/** Indexüberprüfung zum Saisonwechsel: Spielerfirmen herausnehmen bzw. aufnehmen (nachvollziehbare Regeln, siehe IDX) */
export function indexReview(F) {
  const g = F.g, st = state(F);
  const slots = Math.max(0, Math.round(Number(F.cfg.firmIndexSlots ?? 1)));
  const need = Math.max(1, Math.round(Number(F.cfg.firmIndexReviews ?? 2)));
  const rec = { season: g.season.n, day: g.day, cands: [], in: null, out: [] };
  const isFirm = (sym) => !!F.bySymbol(sym);
  // 1. Herausnahme: Spielerfirmen im Index, die die Bleibe-Regeln (60 % der Mindestwerte) nicht mehr erfüllen
  for (const pf of F.active().filter(inIndex)) {
    const s = g.stocks.get(pf.symbol);
    const cs = indexChecks(F, pf, s, { stay: true });
    if (allOk(cs) && slots > 0) continue;
    const back = g.listed().filter((x) => x.kind === 'stock' && !INDEX_SYMBOLS.has(x.symbol) && !isFirm(x.symbol) && x.last > 0).sort((a, b) => mcapOf(b) - mcapOf(a))[0];
    if (!back) continue;
    const r = swapW10(F, pf.symbol, back.symbol);
    if (!r) continue;
    ensure(pf).cand = 0;
    rec.out.push({ symbol: pf.symbol, name: pf.name, back: back.symbol, why: slots > 0 ? cs.filter((c) => !c.ok).map((c) => c.label) : ['Keine Plätze für Spielerfirmen'] });
    g.addNews({ id: `w10-out-${pf.symbol}-${g.season.n}`, title: `Indexüberprüfung: ${pf.name} verlässt den WIBO-10, ${back.name} kehrt zurück – Indexfonds schichten um`, source: 'Börse Wiborien', real: false, sentiment: 0, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol, back.symbol], ts: Date.now() }, false);
    g.chronicle?.add?.(pf.symbol, { kind: 'warning', title: 'Abschied aus dem WIBO-10' });
    F.tell(pf, 'WIBO-10: Herausnahme', `Bei der Indexüberprüfung erfüllte ${pf.name} die Regeln nicht mehr (${rec.out.at(-1).why.join('; ')}). Nachrücker ist ${back.name}. Die Index-ETFs verkaufen ihren Bestand über das Orderbuch.`);
  }
  // 2. Kandidaten zählen (zweimal in Folge erfüllt)
  const cands = [];
  for (const pf of F.active()) {
    if (pf.status !== 'listed' || inIndex(pf)) continue;
    const x = ensure(pf);
    const cs = indexChecks(F, pf, g.stocks.get(pf.symbol));
    x.cand = allOk(cs) ? (x.cand ?? 0) + 1 : 0;
    rec.cands.push({ symbol: pf.symbol, name: pf.name, ok: allOk(cs), n: x.cand, miss: cs.filter((c) => !c.ok).map((c) => c.label) });
    if (x.cand >= need) cands.push(pf);
  }
  // 3. Aufnahme: größter Kandidat ersetzt den kleinsten Wert (keine Spielerfirma), solange Plätze frei sind
  let free = slots - F.active().filter(inIndex).length;
  cands.sort((a, b) => mcapOf(g.stocks.get(b.symbol)) - mcapOf(g.stocks.get(a.symbol)));
  for (const pf of cands) {
    if (free <= 0) break;
    const out = [...INDEX_SYMBOLS].map((sym) => g.stocks.get(sym)).filter((x) => x && !isFirm(x.symbol)).sort((a, b) => mcapOf(a) - mcapOf(b))[0];
    if (!out) break;
    const r = swapW10(F, out.symbol, pf.symbol);
    if (!r) continue;
    free--;
    const x = ensure(pf);
    x.cand = 0;
    x.idx = front(x.idx, { season: g.season.n, day: g.day, what: 'aufgenommen', out: out.symbol }, 6);
    rec.in = { symbol: pf.symbol, name: pf.name, out: out.symbol, outName: out.name, buy: r.buy };
    g.addNews({ id: `w10-in-${pf.symbol}-${g.season.n}`, title: `Indexüberprüfung: ${pf.name} steigt in den WIBO-10 auf und ersetzt ${out.name} – Indexfonds kaufen nach`, source: 'Börse Wiborien', real: false, sentiment: 0, sectors: [pf.sector], symbol: pf.symbol, affected: [pf.symbol, out.symbol], ts: Date.now() }, false);
    g.chronicle?.add?.(pf.symbol, { kind: 'founder', title: 'Aufnahme in den WIBO-10', text: `Die Gründerfirma von ${pf.ownerName} gehört jetzt zum Leitindex.` });
    g.log?.('market', `WIBO-10: ${pf.name} ersetzt ${out.name} (Indexstand unverändert)`);
    F.logDecision(pf, { kind: 'wachstum', text: `Aufnahme in den WIBO-10 (ersetzt ${out.name})` });
    F.tell(pf, 'Aufnahme in den WIBO-10', `${pf.name} gehört ab sofort zum Leitindex. Die Index-ETFs nehmen die Aktie in ihren Korb und kaufen über das Orderbuch nach. Bei jeder Indexüberprüfung zum Saisonwechsel wird geprüft, ob die Firma die Regeln weiter erfüllt (60 % der Mindestwerte genügen zum Bleiben).`);
    F.g.diag?.count?.('firma', 'wibo10:aufnahme');
  }
  st.reviews = front(st.reviews, rec, 8);
  F.touch();
  return rec;
}

// ====================================================================== Takt (Einhängepunkte in firm.js)
/** täglich über alle Firmen (firm.newDay): Thema setzen bzw. ankündigen, Branchenstimmung */
export function dayAll(F) {
  try {
    if (!themesOn(F)) return;
    const st = state(F);
    if (st.theme?.season !== F.g.season.n) setTheme(F, !!st.theme);   // erster Einbau: ohne Meldung am Saisonbeginn nachholen
    announce(F);
    moodWind(F);
  } catch (e) { console.warn('[firma/wachstum]', e.message); }
}
/** Quartalsbericht (firm.#afterReport): Langzeitprojekte, Stufe */
export function quarter(F, pf, s) {
  if (!on(F) || !live(pf)) return;
  try {
    ensure(pf);
    quarterLong(F, pf, s);
    checkTier(F, pf, s);
  } catch (e) { console.warn('[firma/wachstum]', pf.id, e.message); }
}
/** Saisonwechsel (firm.onSeason, VOR rebase): Thema, Projekte in Betrieb, Rückenwind, Stufen, Indexüberprüfung */
export function onSeason(F) {
  try {
    if (themesOn(F)) setTheme(F);
    for (const pf of F.active()) {
      if (!live(pf)) continue;
      const s = F.stockOf(pf);
      if (!s?.fund) continue;
      try {
        ensure(pf);
        if (on(F)) activateLong(F, pf, s);
        themeLevel(F, pf, s);
        if (on(F)) checkTier(F, pf, s);
      } catch (e) { console.warn('[firma/wachstum]', pf.id, e.message); }
    }
    if (on(F)) indexReview(F);
  } catch (e) { console.warn('[firma/wachstum]', e.message); }
}
/** Neuaufsetzen der Börse: Handelstage verschieben */
export function shiftDays(pf, d) {
  const x = pf.growth;
  if (!x) return;
  for (const y of [...(x.long ?? []), ...(x.done ?? []), ...(x.hist ?? []), ...(x.idx ?? [])]) {
    for (const k of ['day', 'doneDay', 'endDay']) if (Number.isFinite(y[k])) y[k] += d;
    for (const l of y.log ?? []) if (Number.isFinite(l.day)) l.day += d;
  }
}

// ====================================================================== Ansichten
/** Saisonthema für Kopfzeile, Termine und Firmenseite */
export function themeView(F) {
  if (!themesOn(F)) return null;
  const st = state(F);
  const one = (x) => (x && THEMES[x.id] ? { id: x.id, season: x.season, title: THEMES[x.id].title, text: THEMES[x.id].text, sectors: THEMES[x.id].sectors.map((k) => ({ id: k, name: SECTORS[k]?.name ?? k })) } : null);
  const g = F.g;
  return { now: one(st.theme), next: one(st.next), announceAt: g.season?.endsAt ? g.season.endsAt - lead(F) : null, cap: clamp(Number(F.cfg.firmThemeMood ?? 0.1), 0, 0.5), boost: clamp(Number(F.cfg.firmThemeBoost ?? 2), 0, 5) / 100 };
}
/** Termine (game/views.js calendar): Ankündigung bzw. Beginn des nächsten Themas */
export function calendarItems(F) {
  const t = themeView(F), g = F.g;
  if (!t || !g.season?.endsAt) return [];
  if (t.next) return [{ ts: g.season.endsAt, kind: 'season', title: `Neues Saisonthema: ${t.next.title}`, detail: `Rückenwind für ${t.next.sectors.map((x) => x.name).join(' und ')} ab Saison ${t.next.season}` }];
  return t.announceAt > Date.now() ? [{ ts: t.announceAt, kind: 'season', title: 'Ankündigung des nächsten Saisonthemas', detail: 'eine Woche vor Saisonende' }] : [];
}
/** Langzeitprojekte für die Projekt-Zeitleiste (firmops.view) */
export function longView(F, pf, s) {
  if (!on(F)) return null;
  const x = ensure(pf), g = F.g;
  const qd = Math.max(1, F.cfg.quarterDays ?? 21);
  const next = s?.fund?.nextEarningsDay;
  const list = x.long.map((y) => {
    const left = Math.max(0, y.need - y.prog);
    // erwarteter Abschluss: ohne weitere Verzögerung mit dem left-ten Bericht ab jetzt (im Startquartal zählt der erste nicht)
    const startQ = (pf.reports ?? 0) <= y.rep ? 1 : 0;
    const eta = y.status === 'laeuft' && Number.isFinite(next) ? next + (left - 1 + startQ) * qd : null;
    return {
      id: y.id, kind: y.kind, label: LONG[y.kind]?.label ?? y.kind, name: y.name, country: y.country ? AB.COUNTRIES[y.country]?.name ?? y.country : null,
      prog: y.prog, need: y.need, delays: y.delays, spent: y.spent, status: y.status, day: y.day, season: y.season,
      steps: Array.from({ length: y.need }, (_, i) => (i < y.prog ? 'done' : i === y.prog && y.status === 'laeuft' ? 'now' : 'open')),
      eta, etaIn: eta != null ? Math.max(0, eta - g.day) : null, run: runOf(F, pf, s, y), p: r2(1 - delayP(F, pf, y.kind)),
      live: y.status === 'fertig' ? 'mit dem nächsten Quartalsbericht' : 'ab dem Quartal nach der Fertigstellung (Teilwert schon mit jedem Fortschritt)', kPre: y.kPre ?? 0, credit: !!y.credit, log: (y.log ?? []).slice(0, 4),
      effect: LONG[y.kind]?.abroad ? 'zusätzlicher Auslandsmarkt' : `Gewinnniveau +${pctS(LONG[y.kind].k, 0)}, Wachstum +${pctS(LONG[y.kind].g, 1)} je Jahr`,
    };
  });
  return { list, max: longMax(F, pf), done: x.done.slice(0, 6).map((y) => ({ name: y.name, status: y.status, eff: y.eff ?? null, endDay: y.endDay ?? null, spent: y.spent })), k: x.k, g: x.g, capK: capK(F) };
}
/** vertrauliche Ansicht „Wachstum & Berichte → Wachstum & Ausland“ */
export function view(F, pf, p) {
  if (!C.on(F) || !live(pf)) return null;
  const s = F.stockOf(pf);
  if (!s?.fund) return null;
  const x = ensure(pf), g = F.g;
  const t = themeView(F);
  const nextTier = x.tier < 2 ? x.tier + 1 : null;
  const st = state(F);
  const countries = AB.on(F) ? Object.entries(AB.COUNTRIES).map(([id, c]) => ({ id, name: c.name, cost: costOf(F, pf, s, 'ausland', id), why: whyNot(F, pf, s, 'ausland', id)[0] ?? null })) : [];
  return {
    on: on(F), tier: x.tier, shown: tierOf(F, pf), label: TIERS[tierOf(F, pf)].label,
    tiers: TIERS.map((y, i) => ({ id: y.id, label: y.label, opens: y.opens, reached: i <= x.tier || (i === 3 && tierOf(F, pf) === 3), season: x.since[i] ?? null })),
    next: nextTier ? { label: TIERS[nextTier].label, checks: tierChecks(F, pf, s, nextTier) } : null,
    revenue: annualRevenue(s), revN: C.revenueOf(s).n, value: Math.round(valueOf(pf, s)), seasons: seasonsOld(F, pf),
    long: longView(F, pf, s),
    kinds: Object.entries(LONG).map(([id, L]) => ({ id, label: L.label, text: L.text, tier: TIERS[L.tier].label, need: L.need, cost: L.abroad ? null : costOf(F, pf, s, id), run: Math.round(L.run * qE(s)), delay: r2(delayP(F, pf, id)), k: L.k, g: L.g, pre: LONG_PRE, abroad: !!L.abroad, why: L.abroad ? whyNot(F, pf, s, id).filter((w) => !/Land/.test(w))[0] ?? null : whyNot(F, pf, s, id)[0] ?? null })),
    credit: { fee: LONG_CREDIT.fee, why: creditWhy(F, pf, s)[0] ?? null, free: Math.max(0, Math.round((P.budget(F, pf, s).limit ?? 0) - (P.budget(F, pf, s).used ?? 0))) },
    countries,
    index: on(F) ? {
      member: inIndex(pf), cand: x.cand ?? 0, need: Math.max(1, Math.round(Number(F.cfg.firmIndexReviews ?? 2))), slots: Math.max(0, Math.round(Number(F.cfg.firmIndexSlots ?? 1))),
      checks: indexChecks(F, pf, s, { stay: inIndex(pf) }), stay: inIndex(pf), last: st.reviews[0] ? { season: st.reviews[0].season, inName: st.reviews[0].in?.name ?? null, out: st.reviews[0].out.map((o) => o.name) } : null,
      smallest: smallestW10(F),
    } : null,
    theme: t ? { ...t, fitNow: fit(pf, t.now), fitNext: t.next ? fit(pf, t.next) : null, applied: x.themeK } : null,
    focus: themesOn(F) ? { cur: x.focus, curName: x.focus ? SECTORS[x.focus]?.name ?? x.focus : null, options: neighbors(pf.sector).map((k) => ({ id: k, name: SECTORS[k]?.name ?? k })), cost: focusCost(F, s), can: x.focusSeason !== g.season.n, season: x.focusSeason ?? null } : null,
  };
}
function smallestW10(F) {
  const s = [...INDEX_SYMBOLS].map((sym) => F.g.stocks.get(sym)).filter((x) => x && !F.bySymbol(x.symbol)).sort((a, b) => mcapOf(a) - mcapOf(b))[0];
  return s ? { symbol: s.symbol, name: s.name, mcap: Math.round(mcapOf(s)) } : null;
}
/** öffentliche Angaben (Unternehmensansicht): Stufe, WIBO-10, Saisonthema, laufende Langzeitprojekte */
export function publicView(F, pf) {
  if (!C.on(F) || pf.status === 'ipo' || pf.status === 'closed') return null;
  const x = ensure(pf), t = themeOf(F);
  return {
    tier: TIERS[tierOf(F, pf)].label, w10: inIndex(pf), fit: t ? fit(pf, t) : 0, theme: t?.title ?? null, focus: x.focus ? SECTORS[x.focus]?.name ?? x.focus : null,
    long: on(F) ? x.long.map((y) => ({ name: y.name, prog: y.prog, need: y.need, status: y.status })) : [],
  };
}
/** Spielleitung */
export function adminRow(pf) {
  const x = pf.growth;
  if (!x) return {};
  return { stufe: TIERS[x.tier ?? 0]?.label, langzeit: (x.long ?? []).map((y) => `${y.name} ${y.prog}/${y.need}`).join(', ') || null };
}
/** Spieler-Aktionen (firm.js firmActions) */
export function actions(game, need) {
  return { firmGrowth: (p, m) => ({ firm: act(game.firm, need(p), { op: m.op, kind: m.kind, country: m.country, id: m.id, focus: m.focus, over: m.over === true, finance: m.finance === 'kredit' ? 'kredit' : null }) }) };
}
