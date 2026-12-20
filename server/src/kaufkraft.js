// Kaufkraft und reale Rendite (#99): Die Welt rechnet längst mit Inflation (world.js stepMacro, Kostenindex der Firmen,
// Lohnforderungen, nominales BIP). Für die Spieler wird sie hier greifbar:
//  – Preisindex: g.macro.cpi, kumuliert seit Bestehen der Welt (bzw. seit der Einführung: ältere Welten starten mit 1).
//    Je Handelstag wächst er mit der Inflation des Modells, auf das Spieljahr (cfg.daysPerYear) umgelegt – dieselbe
//    Zeitbasis wie der Kostenindex der Firmen (accrules.js costIdxStep je Quartal). Dazu eine knappe Stichprobe
//    g.macro.cpiHist [[Tag, Index], …] (höchstens etwa 50 Einträge) für „im letzten Spieljahr“.
//  – Bezugswert je Depot: p.cpiStart = Index beim Start des Depots (Saisonstart, Einstieg, Zurücksetzen). Die nominale
//    Rendite misst ab demselben Zeitpunkt (Startkapital), die reale teilt den Preisanstieg seitdem heraus:
//      real = (1 + nominal) / (Index jetzt / Index beim Start) − 1
//  – Kaufkraftverlust des Bargelds: was das heutige Guthaben gegenüber dem Preisniveau beim Start bzw. vor einem
//    Spieljahr weniger wert ist. Ohne ein volles Spieljahr Verlauf: aus der aktuellen Inflationsrate hochgerechnet.
//  – p.cashDays: Handelsschlüsse in Folge mit mindestens CASH_SHARE Bargeld im Depot (Coach-Hinweis, coach.js).
// Die Ranglisten sortieren weiter nach der nominalen Wertung; „Real“ ist eine eigene Ansicht (progress.js).

/** Bargeldanteil, ab dem ein Handelsschluss als „viel Bargeld“ zählt */
export const CASH_SHARE = 0.5;
/** so viele Handelsschlüsse in Folge mit viel Bargeld, bevor der Coach auf die Kaufkraft hinweist (mind. eine Spielwoche) */
export const cashDaysHint = (dpy) => Math.max(5, Math.round(Math.max(8, Number(dpy) || 252) / 12));
const HIST_SAMPLES = 48;

const fin = (x, d = 0) => (Number.isFinite(x) ? x : d);
const r6 = (x) => Math.round(x * 1e6) / 1e6;
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 1e4) / 1e4;

/**
 * Faktor des Preisindex für einen Handelstag. Inflation in % p. a. (wie world.js, dort auf −2 … 12 begrenzt).
 * @param {number} inflPct @param {number} daysPerYear Handelstage je Spieljahr
 */
export function cpiStep(inflPct, daysPerYear) {
  const r = Math.min(12, Math.max(-2, fin(Number(inflPct), 0)));
  return Math.pow(1 + r / 100, 1 / Math.max(1, fin(Number(daysPerYear), 252)));
}

/** Abstand der Stichproben im Verlauf (Handelstage) */
const histStep = (dpy) => Math.max(1, Math.round(Math.max(1, fin(dpy, 252)) / HIST_SAMPLES));

/**
 * Preisindex in einem (auch älteren) Makrozustand anlegen: fehlt er, beginnt er bei 1 (Migration). Mit `day` bekommt ein
 * leerer Verlauf seinen ersten Punkt (Bezug für „vor einem Spieljahr“).
 */
export function migrateCpi(m, day = null) {
  if (!m) return m;
  if (!(Number.isFinite(m.cpi) && m.cpi > 0)) m.cpi = 1;
  if (!Array.isArray(m.cpiHist)) m.cpiHist = [];
  m.cpiHist = m.cpiHist.filter((e) => Array.isArray(e) && Number.isFinite(e[0]) && Number.isFinite(e[1]) && e[1] > 0);
  if (!m.cpiHist.length && Number.isFinite(day)) m.cpiHist.push([day, m.cpi]);
  return m;
}

/**
 * Preisindex um einen Handelstag fortschreiben (Tagesbeginn, game/day.js newDay) und die Stichprobe pflegen.
 * @param {any} m Makrozustand (g.macro) @param {number} day neuer Handelstag (g.day) @param {number} dpy Handelstage je Spieljahr
 */
export function advanceCpi(m, day, dpy) {
  migrateCpi(m);
  m.cpi *= cpiStep(m.inflation, dpy);
  if (!(m.cpi > 0) || !Number.isFinite(m.cpi)) m.cpi = 1;
  const h = m.cpiHist, step = histStep(dpy);
  if (!h.length || day - h.at(-1)[0] >= step) h.push([day, m.cpi]);
  // nur so weit zurück, wie „vor einem Spieljahr“ braucht (plus etwas Rand)
  const keepFrom = day - Math.max(1, fin(dpy, 252)) - 2 * step;
  while (h.length > 1 && h[1][0] <= keepFrom) h.shift();
  return m.cpi;
}

/** Index am Ende des Handelstags `day` aus der Stichprobe (letzter Eintrag an oder vor `day`), sonst null */
export function cpiAt(m, day) {
  let v = null;
  for (const [d, x] of m?.cpiHist ?? []) { if (d <= day) v = x; else break; }
  return v;
}

/**
 * Reale Rendite in % aus der nominalen (in %) und dem Preisindex beim Start und jetzt. Deflation (Index gesunken)
 * macht die reale Rendite größer als die nominale. Ohne gültigen Index bleibt die nominale.
 */
export function realReturnPct(nominalPct, cpiStart, cpiNow) {
  const n = fin(nominalPct, 0);
  if (!(cpiStart > 0) || !(cpiNow > 0)) return n;
  return ((1 + n / 100) / (cpiNow / cpiStart) - 1) * 100;
}

/** Veränderung des Preisniveaus in % zwischen zwei Indexständen */
export const priceChangePct = (from, to) => (from > 0 && to > 0 ? (to / from - 1) * 100 : 0);

/**
 * Kaufkraftverlust eines Guthabens in €: so viel weniger ist es zum heutigen Preisniveau wert als zum Preisniveau `from`.
 * Negativ bei Deflation (Kaufkraft gewonnen). Kein oder negatives Guthaben: 0 (ein Minus ist eine Schuld, kein Erspartes).
 */
export function cashLoss(cash, from, to) {
  if (!(cash > 0) || !(from > 0) || !(to > 0)) return 0;
  return cash * (1 - from / to);
}

/** Kaufkraftverlust auf ein Jahr bei gleichbleibender Inflationsrate (in % p. a.) */
export const cashLossAtRate = (cash, inflPct) => (cash > 0 ? cash * (1 - 1 / (1 + Math.min(12, Math.max(-2, fin(inflPct, 0))) / 100)) : 0);

/**
 * Felder für das Depot (game/views.js portfolio, nur Hauptdepot) und die MCP-Schnittstelle.
 * @param {any} g Spiel @param {any} acc Hauptdepot (Spieler) @param {number} returnPct nominale Rendite seit Start (%)
 */
export function kaufkraftView(g, acc, returnPct) {
  const m = g.macro ?? {};
  const now = m.cpi > 0 ? m.cpi : 1;
  const start = acc.cpiStart > 0 ? acc.cpiStart : now;
  const dpy = Math.max(1, fin(g.cfg?.daysPerYear, 252));
  const day = fin(g.day, 0);
  const cash = Math.max(0, fin(acc.cash, 0));
  const inflPct = fin(m.published?.inflation ?? m.inflation, 0);
  const yearAgo = day > dpy ? cpiAt(m, day - dpy) : null;
  const yearBasis = yearAgo ? 'hist' : 'rate';
  return {
    cpi: r6(now), cpiStart: r6(start),
    priceChangePct: r4(priceChangePct(start, now)),
    realReturnPct: realReturnPct(returnPct, start, now),
    inflationPct: inflPct,
    cashLossStart: r2(cashLoss(cash, start, now)),
    cashLossYear: r2(yearAgo ? cashLoss(cash, yearAgo, now) : cashLossAtRate(cash, inflPct)),
    yearBasis, yearPriceChangePct: yearAgo ? r4(priceChangePct(yearAgo, now)) : r4(inflPct),
    cashDays: fin(acc.cashDays, 0), cashDaysHint: cashDaysHint(dpy),
  };
}

/** zum Handelsschluss (game/day.js): Handelsschlüsse in Folge mit viel Bargeld je Spieler zählen */
export function trackCash(g) {
  for (const p of g.players.values()) {
    if (p.banned) continue;
    const eq = g.equity(p);
    const share = eq > 0 ? Math.max(0, fin(p.cash, 0)) / eq : 0;
    const n = share >= CASH_SHARE ? fin(p.cashDays, 0) + 1 : 0;
    if (n !== (p.cashDays ?? 0)) { p.cashDays = n; g.markDirty(p); }
  }
}
