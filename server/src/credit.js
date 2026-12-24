// Bilanzen, Bonität und Unternehmensanleihen.
//
// Jede Aktie bekommt eine fiktive, zur Branche passende Bilanz (Eigenkapital, Finanzschulden, Kasse; Banken mit Bilanzsumme
// und Eigenkapitalquote). Sie wird zu jedem Quartal fortgeschrieben: Gewinn minus Dividende erhöht das Eigenkapital, die
// Nettoverschuldung läuft langsam auf das Ziel des Unternehmens (× EBITDA) zu, Kapitalerhöhung, Rückkauf und Übernahme
// verschieben Eigenkapital, Kasse und Schulden. Daraus folgen Kennzahlen (Buchwert je Aktie, KBV, Nettoschulden/EBITDA,
// Zinsdeckung, Eigenkapitalquote) und eine Note der (fiktiven) Ratingagentur Meridian von AAA bis C.
//
// Wirkung: Das Rating ändert den inneren Wert der Aktie (Abschlag im Hochzinsbereich, siehe ratings.js) und den
// Risikoaufschlag der Unternehmensanleihen. Herab- und Hochstufungen sind Ereignisse mit Meldung und Kursreaktion.
// Im Extremfall (Note CCC und schlechter) droht der Ausfall: Anleihen werden zum Restwert abgewickelt, die Gläubiger
// tauschen Forderungen gegen Aktien (Schuldenschnitt), der Aktienkurs stürzt.
import { SECTORS, TREND_GDP } from './world.js';
import { RATINGS, spreadPp, defaultProbQ, isHighYield, SOV_NOTCH, N_CCC, N_C, N_D, N_BBB_MINUS } from './ratings.js';
import { coreValue, updatePbRef, epsTTM, bookPerShare, levRateEps, streakText, streakLen, streakPremium, cancelPendingDividend, effNd, effDebt, epsMin } from './fundamentals.js';
import { applyFill } from './accounts.js';
import { clamp, rnd, fmt, r2, r4 } from './util.js';

const AGENCY = 'Ratingagentur Meridian';
const nf = (x, d) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const TAX = 0.25;
const G_STAR = 0.03;
// Schuldenabbau über dem Verschuldungsziel: Anteil des freien Cashflows, der in die Tilgung geht, und Anteil der
// Abschreibungen, der nicht für Ersatzinvestitionen gebraucht wird
const FCF_REPAY = 0.8, FCF_DA = 0.2;

// ---------------------------------------------------------------- Bilanzprofile
// roe: Eigenkapitalrendite beim Start (→ Eigenkapital = Gewinn / roe) · ebitdaK: EBITDA je € Gewinn · lev: Ziel-Nettoschulden/EBITDA
// cashK: Kasse je € EBITDA · bank: Bankbilanz mit Eigenkapitalquote eqT · adj: Feinkorrektur der Note (Geschäftsmodell, Marktstellung)
const PROFILES = {
  software:   { roe: 0.22, ebitdaK: 1.5, lev: -0.8, cashK: 0.6, label: 'Software (kaum Schulden, viel Kasse)' },
  chips:      { roe: 0.2,  ebitdaK: 1.7, lev: 0.3,  cashK: 0.5, label: 'Technologie/Hardware' },
  utility:    { roe: 0.09, ebitdaK: 3.6, lev: 3.8,  cashK: 0.25, label: 'Versorger (hoch verschuldet, stabile Erträge)', adj: -3 },
  hydrogen:   { roe: 0.05, ebitdaK: 3.0, lev: 3.2,  cashK: 0.8, label: 'Wachstumsfirma (Energie)' },
  auto:       { roe: 0.1,  ebitdaK: 3.0, lev: 1.1,  cashK: 0.6, label: 'Autobauer', adj: 0.6 },
  supplier:   { roe: 0.09, ebitdaK: 3.2, lev: 2.0,  cashK: 0.3, label: 'Zulieferer' },
  emobility:  { roe: 0.06, ebitdaK: 2.6, lev: 3.4,  cashK: 0.5, label: 'Wachstumsfirma (Mobilität)' },
  bank:       { bank: true, roe: 0.08, eqT: 0.055, label: 'Universalbank (Eigenkapitalquote)' },
  insurer:    { bank: true, roe: 0.11, eqT: 0.08, label: 'Versicherung (Eigenkapitalquote)', adj: -1 },
  fintech:    { bank: true, roe: 0.12, eqT: 0.22, label: 'Zahlungsdienst (Eigenkapitalquote)', adj: 1 },
  pharma:     { roe: 0.16, ebitdaK: 1.8, lev: 1.2,  cashK: 0.4, label: 'Pharma', adj: -0.5 },
  generics:   { roe: 0.12, ebitdaK: 1.9, lev: 1.9,  cashK: 0.3, label: 'Generika (stabil, mittlere Schulden)', adj: -0.5 },
  biotech:    { roe: 0.04, ebitdaK: 1.5, lev: -1.5, cashK: 0.4, label: 'Biotech (Kasse aus Finanzierungsrunden)', adj: 7.5 },
  retail:     { roe: 0.1,  ebitdaK: 3.0, lev: 2.6,  cashK: 0.3, label: 'Handel (Mieten, Lager)', adj: 0.8 },
  brewery:    { roe: 0.14, ebitdaK: 2.2, lev: 1.8,  cashK: 0.3, label: 'Markenartikel', adj: -1 },
  steel:      { roe: 0.08, ebitdaK: 3.0, lev: 1.8,  cashK: 0.3, label: 'Stahl/Anlagenbau' },
  construction: { roe: 0.11, ebitdaK: 2.6, lev: 2.8, cashK: 0.3, label: 'Bau (zinsabhängig)' },
  machinery:  { roe: 0.15, ebitdaK: 1.8, lev: 0.6,  cashK: 0.4, label: 'Maschinenbau' },
  defense:    { roe: 0.18, ebitdaK: 1.7, lev: 0.6,  cashK: 0.4, label: 'Rüstung (Staatsaufträge)', adj: -0.5 },
  space:      { roe: 0.1,  ebitdaK: 2.0, lev: 1.8,  cashK: 0.4, label: 'Raumfahrt' },
  // ab Version 0.25 (neue Branchen)
  telecom:    { roe: 0.1,  ebitdaK: 3.4, lev: 2.8,  cashK: 0.2, label: 'Telekom (Netze auf Kredit, stabile Erträge)', adj: -1.5 },
  reit:       { roe: 0.05, ebitdaK: 2.2, lev: 6.5,  cashK: 0.2, label: 'Immobilien (hoher Fremdkapitalanteil)', adj: -4 },
  logistics:  { roe: 0.13, ebitdaK: 2.6, lev: 1.6,  cashK: 0.3, label: 'Logistik (Flotten, Leasing)' },
  chemicals:  { roe: 0.11, ebitdaK: 2.4, lev: 1.5,  cashK: 0.4, label: 'Chemie/Rohstoffe (anlagenintensiv)' },
  media:      { roe: 0.12, ebitdaK: 2.0, lev: 1.4,  cashK: 0.4, label: 'Medien' },
  clinic:     { roe: 0.08, ebitdaK: 2.8, lev: 2.6,  cashK: 0.3, label: 'Kliniken/Pflege (Immobilien, Personal)', adj: -1 },
  medtech:    { roe: 0.17, ebitdaK: 1.7, lev: 0.8,  cashK: 0.5, label: 'Medizintechnik' },
  regionalbank: { bank: true, roe: 0.07, eqT: 0.07, label: 'Regionalbank (Eigenkapitalquote)' },
};
const BY_SYMBOL = {
  NVLT: 'chips', QBIT: 'software', HLIO: 'utility', VOLT: 'auto', RHBK: 'bank', MEDX: 'pharma', KRMA: 'retail', STHL: 'steel',
  AEGS: 'defense', GRNH: 'hydrogen', PIXL: 'software', SNSR: 'chips', NRDW: 'utility', RADL: 'emobility', ZULF: 'supplier',
  HNSA: 'insurer', FNTX: 'fintech', BIOV: 'biotech', VITA: 'generics', BRAU: 'brewery', BAUW: 'construction', ROBO: 'machinery', ORBT: 'space',
};
const BY_SECTOR = {
  tech: 'chips', energy: 'utility', auto: 'auto', banks: 'bank', pharma: 'pharma', consumer: 'retail', industry: 'machinery', defense: 'defense',
  realestate: 'reit', utilities: 'utility', telecom: 'telecom', logistics: 'logistics', media: 'media', materials: 'chemicals', health: 'clinic',
};
/** Schlüssel des Bilanzprofils (z. B. für eine abgespaltene Tochter, die das Profil der Mutter übernimmt) */
export function profileKeyOf(s) { return BY_SYMBOL[s.symbol] ?? s.profile ?? BY_SECTOR[s.sector] ?? 'machinery'; }
export function profileOf(s) { return PROFILES[profileKeyOf(s)] ?? PROFILES.machinery; }

// ---------------------------------------------------------------- Unternehmensanleihen
// Konstante Restlaufzeit wie bei WIB2/WIB10 (Kurs in € je 100 € Nennwert, Kupon vierteljährlich, Stückzinsen im Kurs).
// Kupon beim Start ≈ Rendite der Staatsanleihe gleicher Laufzeit + Risikoaufschlag der Startnote.
export const CORP_BONDS = [
  { symbol: 'NVLT5', issuer: 'NVLT', maturity: 5, coupon: 3.875, shares: 1.2e8, vol: 0.04, desc: 'Unternehmensanleihe der Novalith Systems AG, Restlaufzeit konstant 5 Jahre. Solide Bonität, geringer Aufschlag.' },
  { symbol: 'RHBK5', issuer: 'RHBK', maturity: 5, coupon: 4.125, shares: 1.5e8, vol: 0.045, desc: 'Vorrangige Anleihe der Uferbank Holding, Restlaufzeit konstant 5 Jahre. Hängt an der Eigenkapitalquote der Bank und an den Staatsfinanzen.' },
  { symbol: 'HLIO10', issuer: 'HLIO', maturity: 10, coupon: 4.875, shares: 1.5e8, vol: 0.075, desc: 'Langlaufende Anleihe des Versorgers Helion Energie, Restlaufzeit konstant 10 Jahre. Stabile Erträge, hohe Schulden – reagiert stark auf Zinsen.' },
  { symbol: 'VOLT5', issuer: 'VOLT', maturity: 5, coupon: 4.375, shares: 1.2e8, vol: 0.05, desc: 'Unternehmensanleihe der Voltwerk Motoren AG, Restlaufzeit konstant 5 Jahre. Konjunkturabhängig.' },
  { symbol: 'BAUW6', issuer: 'BAUW', maturity: 6, coupon: 5.875, shares: 8e7, vol: 0.06, desc: 'Anleihe der Baukraft Werke AG, Restlaufzeit konstant 6 Jahre. Knapp unter „Investment Grade“ – reagiert auf Zinsen, Bauaufträge und das Rating.' },
  { symbol: 'RADL4', issuer: 'RADL', maturity: 4, coupon: 8.5, shares: 5e7, vol: 0.09, desc: 'Hochzinsanleihe der Radler Mobility SE, Restlaufzeit konstant 4 Jahre. Hoher Kupon für hohes Ausfallrisiko.', highYield: true },
  { symbol: 'GRNH5', issuer: 'GRNH', maturity: 5, coupon: 9.0, shares: 5e7, vol: 0.1, desc: 'Hochzinsanleihe der Grünhafen Wasserstoff, Restlaufzeit konstant 5 Jahre. Das Unternehmen ist noch kaum profitabel – hoher Kupon, hohes Risiko.', highYield: true },
  // ab Version 0.25: Anleihen zweier Mid Caps
  { symbol: 'WOHN7', issuer: 'WOHN', maturity: 7, coupon: 5.25, shares: 8e7, vol: 0.07, desc: 'Anleihe der Wohnwerk Immobilien SE, Restlaufzeit konstant 7 Jahre. Hoch verschuldeter Vermieter – lange Laufzeit, stark zinsabhängig.' },
  { symbol: 'WBTK8', issuer: 'WBTK', maturity: 8, coupon: 4.5, shares: 1e8, vol: 0.06, desc: 'Anleihe der Weitblick Telekom AG, Restlaufzeit konstant 8 Jahre. Stabile Erträge aus dem Netz, hohe Schulden.' },
].map((b) => ({ kind: 'bond', price: 100, pullDays: 0.5, misSd: b.highYield ? 0.008 : 0.004, name: `${b.issuer}-Anleihe ${b.maturity} J.`, ...b }));
// Anzeigenamen der Anleihen: „Novalith-Anleihe 5 J.“
const ISSUER_SHORT = { NVLT: 'Novalith', RHBK: 'Uferbank', HLIO: 'Helion', VOLT: 'Voltwerk', BAUW: 'Baukraft', RADL: 'Radler', GRNH: 'Grünhafen', WOHN: 'Wohnwerk', WBTK: 'Weitblick' };
for (const b of CORP_BONDS) b.name = `${ISSUER_SHORT[b.issuer] ?? b.issuer}-Anleihe ${b.maturity} J.`;

// ---------------------------------------------------------------- Bilanz anlegen
const ttm = (a) => (a ?? []).reduce((x, y) => x + y, 0);

/** Startbilanz passend zu Gewinn und Branche (alle Beträge in €). f = s.fund (kann noch nicht an s hängen). */
export function initBalance(s, f = s.fund) {
  const pr = profileOf(s);
  const niQ = Math.max(1e-6, (f.quarters.at(-1)?.eps ?? f.consensus) * s.shares);
  const ni = ttmEps(f) * s.shares > 0 ? ttmEps(f) * s.shares : niQ * 4;
  const eq = ni / pr.roe;
  let b;
  if (pr.bank) {
    b = { bank: true, eq, assets: eq / pr.eqT, eqT: pr.eqT, niQ: [ni / 4, ni / 4, ni / 4, ni / 4] };
  } else {
    // EBITDA = Gewinn vor Steuern + Zinsen + Abschreibungen; Zinsen hängen an den Schulden → kurz iterieren
    const kd = 0.035;
    let ebitda = ni * pr.ebitdaK, nd = 0, cash = 0, debt = 0, interest = 0;
    for (let i = 0; i < 6; i++) {
      nd = pr.lev * ebitda;
      cash = Math.max(pr.cashK * ebitda, -nd + 0.05 * ebitda);
      debt = Math.max(0, nd + cash);
      interest = debt * kd;
      const da = ebitda - ni / (1 - TAX) - interest;
      if (da < 0.1 * ebitda) ebitda = (ni / (1 - TAX) + interest) / 0.9;
    }
    const da = ebitda - ni / (1 - TAX) - interest;
    b = {
      eq, nd, cash, debt, kd, levT: pr.lev, cashK: pr.cashK, daRate: da / Math.max(1, eq + Math.max(0, nd)),
      ebitdaQ: [ebitda / 4, ebitda / 4, ebitda / 4, ebitda / 4], acqEbitda: 0, niQ: [ni / 4, ni / 4, ni / 4, ni / 4],
    };
  }
  b.pbRef = null;            // übliches KBV – wird zu den ersten Zahlen festgelegt (ohne Kurssprung)
  b.adj = pr.adj ?? 0;
  f.bs = b;
  if (s.firm) b.szV = 1;     // Obergrenze nach Größe gilt von Anfang an (kein Bestandsschutz)
  const n = Math.min(N_CCC - 1, Math.round(scoreNotch(s, f)));
  f.cr = { n, ref: n, val: scoreNotch(s, f), outlook: 'stabil', since: 0, hist: [] };
  f.bsHist = [balanceSnap(s, f, { day: 0, label: 'Start' })];
  return b;
}

// ---------------------------------------------------------------- Historie
export const BS_HIST_MAX = 12;           // Bilanzstichtage (Quartale)
export const RATING_HIST_MAX = 20;       // Ratingwechsel je Unternehmen
const fin = (x, d = 3) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);

/** Kennzahlen zum Bilanzstichtag (kompakt, für die Historie) */
export function balanceSnap(s, f = s.fund, { day, label, q = null } = {}) {
  const m = metrics(s, f), c = f.cr;
  const bv = f.bs.eq / Math.max(1, s.shares);
  return {
    day, label, bank: m.bank,
    eq: Math.round(m.eq), debt: Math.round(m.debt), nd: m.bank ? null : Math.round(m.nd), cash: m.bank ? null : Math.round(m.cash),
    ebitda: m.bank ? null : Math.round(m.ebitda), lev: m.bank ? null : fin(m.lev, 2), icr: m.bank ? null : fin(Math.min(99, m.icr), 2),
    de: m.bank ? null : fin(m.de, 2), eqRatio: m.bank ? fin(m.eqRatio, 4) : fin(m.eq / Math.max(1, m.eq + m.debt), 4), roe: fin(m.roe, 4),
    bvps: fin(bv, 2), eps: q ? q.eps : null, revenue: q ? q.revenue ?? null : null, surprise: q ? fin(q.surprise ?? 0, 4) : null,
    notch: c?.n ?? null, rating: c ? RATINGS[c.n] : null, outlook: c?.outlook ?? null,
    // Umlaufvermögen (Lieferkette Stufe 2): Vorräte, Forderungen, Verbindlichkeiten, Kapitalumschlagsdauer
    ...(f.bs.wc && !m.bank ? { inv: Math.round(f.bs.wc.inv ?? 0), ar: Math.round(f.bs.wc.ar ?? 0), ap: Math.round(f.bs.wc.ap ?? 0), ccc: fin(f.bs.wc.ccc ?? null, 1) } : {}),
  };
}

/** Note zu einem früheren Spieltag aus der Ratinghistorie (neueste zuerst) zurückrechnen */
export function notchAt(c, day) {
  let r = RATINGS[c.n];
  for (const h of c.hist ?? []) if (h.day > day) r = h.from;
  return r;
}

/**
 * Historie der Bilanzstichtage (neueste zuerst). Gespeicherte Stichtage sind vollständig; ältere Spielstände ohne
 * gespeicherte Historie werden aus den Quartalszahlen rekonstruiert (Gewinn, Umsatz, Note aus der Ratinghistorie –
 * Bilanzwerte gibt es dafür nicht, sie bleiben leer).
 */
export function quarterHistory(s, f = s.fund) {
  const c = f.cr;
  const saved = (f.bsHist ?? []).map((h) => ({ ...h, partial: false }));
  const days = new Set(saved.map((h) => h.day));
  const rebuilt = (f.quarters ?? []).filter((q) => q.day > 0 && !days.has(q.day)).map((q) => {
    const rating = c ? notchAt(c, q.day) : null;
    return { day: q.day, label: q.label, partial: true, eps: q.eps, revenue: q.revenue ?? null, surprise: fin(q.surprise ?? 0, 4), rating, notch: rating ? RATINGS.indexOf(rating) : null, outlook: null };
  });
  return [...saved, ...rebuilt].sort((a, b) => b.day - a.day).slice(0, BS_HIST_MAX);
}
function ttmEps(f) { return f.quarters.slice(-4).reduce((a, q) => a + q.eps, 0); }

// ---------------------------------------------------------------- Kennzahlen & Note
/** Kennzahlen aus der Bilanz */
export function metrics(s, f = s.fund) {
  const b = f.bs;
  const ni = ttm(b.niQ);
  if (b.bank) {
    const eqRatio = b.eq / Math.max(1, b.assets);
    return { bank: true, eq: b.eq, assets: b.assets, debt: b.assets - b.eq, eqRatio, ni, roe: ni / Math.max(1, b.eq) };
  }
  const ebitda = ttm(b.ebitdaQ) + (b.acqEbitda ?? 0);
  // Spielerfirmen mit Hauptbuch (firmacc.js, Stufe 2): Kennzahlen der Note mit Überleitung aus der Umstellung (b.br),
  // angezeigt werden Kasse, Schulden und Nettoschulden des Hauptbuchs
  const nd = b.br ? effNd(b) : b.nd, debt = b.br ? effDebt(b) : b.debt;
  const interest = debt * b.kd;
  // Umlaufvermögen (Lieferkette Stufe 2): frei gewordenes Kapital (gestreckte Zahlungsziele, leere Lager) verbessert die
  // Verschuldung für Note und Kreditauflagen nicht – nur gebundenes Kapital zählt (sonst ließen sich Auflagen umgehen)
  const wcFree = b.wc && b.wc.delta < 0 ? -b.wc.delta : 0;
  return {
    bank: false, eq: b.eq, debt: b.debt, cash: b.cash, nd: b.nd, ebitda, interest, ni,
    lev: ebitda > 0 ? (nd + wcFree) / ebitda : Infinity,
    icr: interest > 1 ? ebitda / interest : Infinity,
    de: b.eq > 0 ? debt / b.eq : Infinity,
    roe: ni / Math.max(1, b.eq),
    ...(b.br ? { ndRating: nd } : {}),
  };
}

/**
 * Obergrenze der Note nach Größe (nur Spielerfirmen): bis 50 Mio. € EBITDA im Jahr höchstens BBB+, darüber stetig besser,
 * ab 500 Mio. € keine Grenze. Banken: Ergebnis vor Steuern statt EBITDA. b.szCap: bessere Note aus der Zeit vor der
 * Regel – sie bleibt, bis die Firma von selbst schlechter bewertet wird (keepSizeCap, sizeRatchet).
 */
export const SIZE_CAP = { n: 7, from: 50e6, to: 500e6 };
export function sizeFloor(s, f = s.fund) {
  if (!s?.firm || !f?.bs) return 0;
  const m = metrics(s, f), e = m.bank ? m.ni / (1 - TAX) : m.ebitda;
  const n = SIZE_CAP.n * (1 - clamp(Math.log10(Math.max(1, e) / SIZE_CAP.from) / Math.log10(SIZE_CAP.to / SIZE_CAP.from), 0, 1));
  return Number.isFinite(f.bs.szCap) ? Math.min(n, f.bs.szCap) : n;
}
/** Spielstand von vor der Obergrenze (b.szV fehlt): die heutige, bessere Note einmal festhalten */
export function keepSizeCap(s, f = s?.fund) {
  const b = f?.bs;
  if (!s?.firm || !b || !f.cr || b.szV) return;
  if (f.cr.n < sizeFloor(s, f)) b.szCap = f.cr.n;
  b.szV = 1;
}
/** nach jeder Überprüfung: die festgehaltene Note folgt nur nach unten und entfällt an der Obergrenze */
export function sizeRatchet(s) {
  const f = s?.fund, b = f?.bs;
  if (!Number.isFinite(b?.szCap)) return;
  if (f.cr.n > b.szCap) b.szCap = f.cr.n;
  if (b.szCap >= SIZE_CAP.n) delete b.szCap;
}

/** Stetige Note (0 = AAA … 20 = C) aus Verschuldung, Zinsdeckung, Gewinnstabilität und Größe */
export function scoreNotch(s, f = s.fund) {
  const m = metrics(s, f);
  const b = f.bs;
  // Gewinnstabilität: Schwankung des Geschäfts (Aktienvolatilität als Maß für das Geschäftsrisiko) und Streuung der Überraschungen
  const sur = f.quarters.slice(-8).map((q) => q.surprise ?? 0);
  const sdSur = sur.length > 2 ? Math.sqrt(sur.reduce((a, x) => a + x * x, 0) / sur.length) : 0.04;
  const stab = 9 * ((s.vol ?? 0.3) - 0.3) + 12 * clamp(sdSur - 0.04, -0.03, 0.2);
  const loss = m.ni < 0 ? 2.5 : 0;
  let v;
  if (m.bank) {
    // Banken: Eigenkapitalquote im Verhältnis zum Ziel des Geschäftsmodells, Ertragskraft, Größe
    const size = -1.2 * (Math.log10(Math.max(1e7, b.eq)) - 10);
    v = 6.5 + 16 * Math.log(b.eqT / Math.max(0.005, m.eqRatio)) - 12 * clamp(m.roe - 0.08, -0.2, 0.1) + stab + loss + size;
  } else {
    const L = Number.isFinite(m.lev) ? clamp(m.lev, -1, 12) : 12;
    const icr = Number.isFinite(m.icr) ? clamp(m.icr, 0.3, 40) : 40;
    const size = -1.1 * (Math.log10(Math.max(1e7, m.ebitda)) - 9);
    const cyc = 1.0 * ((SECTORS[s.sector]?.gdpSens ?? 1) - 1);        // konjunkturabhängige Branchen etwas schlechter
    v = 8 + 1.1 * L - 1.8 * Math.log(icr / 6) + stab + loss + size + cyc + (m.ebitda <= 0 ? 4 : 0);
  }
  // Spielerfirmen (firmrisk.js): offenes Preisrisiko ohne Absicherung, Kündigung durch die Bank
  return clamp(Math.max(v + (b.adj ?? 0), sizeFloor(s, f)) + (b.riskAdj ?? 0), 0, N_C);
}

// ---------------------------------------------------------------- Laufzeit
const HIST_MAX = 80, DEFAULTS_MAX = 30;

/** Rezessionssignal aus dem veröffentlichten Wachstum: 0 ab +0,5 %, 1 bei −1 %, höchstens 1,5 */
export function recessionSignal(m) {
  const gdp = m?.published?.gdp ?? m?.gdp ?? 1;
  return clamp((0.5 - gdp) / 1.5, 0, 1.5);
}
/** Konjunkturfaktor der Kreditaufschläge: Stimmung und Rezessionssignal, Hochzins doppelt so empfindlich (0,7 … 3) */
export function spreadCycle(m, hy) {
  return clamp(1 - 0.35 * (m?.sentiment ?? 0) + (hy ? 1.2 : 0.6) * recessionSignal(m), 0.7, 3);
}

export class Credit {
  constructor(g, saved) {
    this.g = g;
    this.history = saved?.history ?? [];        // Ratingänderungen und Ausfälle (neueste zuerst)
    this.defaults = saved?.defaults ?? [];       // [{day, symbol, recovery}]
    this.stats = saved?.stats ?? { up: 0, down: 0, defaults: 0 };
  }
  get cfg() { return this.g.cfg; }
  // Listen im Speicher und im Spielstand gleich lang halten (sonst ändert ein Neustart sie, und defaults wüchse unbegrenzt)
  #trim() { if (this.history.length > HIST_MAX) this.history.length = HIST_MAX; if (this.defaults.length > DEFAULTS_MAX) this.defaults.length = DEFAULTS_MAX; }
  snapshot() { this.#trim(); return { history: this.history.slice(0, HIST_MAX), defaults: this.defaults.slice(0, DEFAULTS_MAX), stats: this.stats }; }
  stocks() { return [...this.g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted); }
  /** Kennzahlen einer Aktie (npcdistress.js) */
  metricsOf(s) { return s?.fund?.bs ? metrics(s) : null; }
  /** Note außerhalb der Quartalsprüfung setzen (Zahlungsschwierigkeiten, npcdistress.js): Meldung und Neubewertung wie immer */
  setNote(s, n, reason) { const c = s.fund?.cr; if (!c || c.n === n) return; const from = c.n; c.val = n; c.outlook = n > from ? 'negativ' : 'stabil'; this.#change(s, n, reason); }
  bonds(issuer = null) { return [...this.g.stocks.values()].filter((s) => s.kind === 'bond' && s.issuer && !s.delisted && (!issuer || s.issuer === issuer)); }

  /**
   * Schattenbuchhaltung der Spielerfirmen (firmacc.js, ab firmAcc 1): dieselbe Bewegung parallel ins Hauptbuch der Firma.
   * Nur für Spielerfirmen (s.firm); liest nur, ändert nichts an Bilanz, Konsens oder Kurs. Computerfirmen: kein Aufruf.
   */
  #acc(kind, s, amount, extra) {
    if (!s?.firm) return;
    try { this.g.firm?.accHook?.(kind, s, amount, extra); } catch (e) { console.warn('[buchhaltung]', e.message); }
  }

  /** Spielerfirma mit Hauptbuch (Stufe 2): Bilanz folgt dem Hauptbuch, die alte Fortschreibung entfällt */
  #led(s) {
    const b = s?.fund?.bs;
    return !!(s?.firm && b?.accV && !b.bank && this.g.firm?.accLedger?.(s));
  }
  /**
   * Bilanz einer Spielerfirma aus dem Hauptbuch spiegeln (firmacc.js, Stufe 2): Eigenkapital, Kasse, Schulden,
   * Nettoschulden und Wertbrücke. Gibt false zurück, wenn die Firma nicht umgestellt ist (Computerfirmen: immer).
   */
  syncFromLedger(s) {
    if (!s?.firm) return false;
    try { return !!this.g.firm?.accSync?.(s); } catch (e) { console.warn('[buchhaltung/spiegel]', e.message); return false; }
  }

  /** ältere Spielstände: Bilanz und Rating beim Laden erzeugen */
  ensure(s) {
    if (s.kind !== 'stock' || !s.fund) return;
    if (!s.fund.bs) initBalance(s, s.fund);
    // Bilanzhistorie je Quartal: ältere Stände starten leer (Anzeige rekonstruiert aus den Quartalszahlen)
    s.fund.bsHist ??= [];
    s.fund.cr.hist ??= [];
  }

  /** Bilanzstichtag festhalten (nach Quartalszahlen und Ratingüberprüfung) */
  recordQuarter(s, q = s.fund?.quarters?.at(-1)) {
    const f = s.fund;
    if (!f?.bs || !f.cr) return null;
    const day = q?.day ?? this.g.day;
    const snap = balanceSnap(s, f, { day, label: q?.label ?? `Tag ${day}`, q });
    f.bsHist = [...(f.bsHist ?? []).filter((h) => h.day !== day), snap].sort((a, b) => a.day - b.day).slice(-BS_HIST_MAX);
    return snap;
  }

  notch(sym) { return this.g.stocks.get(sym)?.fund?.cr?.n ?? 8; }
  ratingOf(sym) { const c = this.g.stocks.get(sym)?.fund?.cr; return c ? RATINGS[c.n] : null; }

  /**
   * Risikoaufschlag einer Unternehmensanleihe (Pp.): Note des Emittenten × Konjunkturfaktor (spreadCycle). In einer
   * Rezession (veröffentlichtes Wachstum −1 %) weiten sich Hochzins-Aufschläge auf das ≈ 2,2-Fache, Investment Grade auf
   * das ≈ 1,6-Fache, mit schlechter Stimmung bis zum Dreifachen (real 2,5–3× bzw. ≈ 2×; vorher höchstens 1,7×).
   */
  spread(b, note = null) {
    const s = this.g.stocks.get(b.issuer);
    const n = note ?? s?.fund?.cr?.n ?? 8;
    if (n >= N_D) return spreadPp(N_C);
    return spreadPp(n) * spreadCycle(this.g.macro, isHighYield(n));
  }

  /** Erwarteter Restwert der Anleihen bei einer Insolvenz (Anteil am Nennwert, ohne den Zufall des Ausfalltags) */
  recoveryOf(s) {
    const b = s.fund.bs, m = metrics(s);
    const cover = m.bank ? clamp(m.eqRatio / 0.05, 0, 1) : clamp((b.eq + b.debt) / Math.max(1, b.debt) - 1, 0, 1);
    return clamp(0.2 + 0.25 * cover, 0.2, 0.5);
  }
  /**
   * Kurs einer Anleihe, deren Emittent mit den Gläubigern verhandelt (npcdistress.js): Erwartungswert aus Restwert und Kurs
   * nach einer Einigung – sonst wäre schon der Kauf oder Leerverkauf bis zur Entscheidung ein sicheres Geschäft.
   * price: Kurs je Risikoaufschlag in Prozentpunkten. null: kein Emittent in Not.
   */
  distressPrice(b, price) {
    const s = b.issuer ? this.g.stocks.get(b.issuer) : null;
    if (!s?.fund?.ds || !s.fund.bs || s.delisted) return null;
    const p = s.fund.ds.p ?? 0.5;
    return p * this.recoveryOf(s) * 100 + (1 - p) * price(this.spread(b, s.fund.ds.n1 ?? 14));
  }

  /** Breite der Market-Maker-Quotes einer Anleihe (Faktor): je schlechter die Note, desto weiter */
  mmWiden(b) { return b.issuer ? 1 + this.spread(b) / 1.2 : 1; }

  /** Marktzins für neue Schulden eines Emittenten (Staatsrendite 5 J. + Aufschlag der Note) */
  #rawKd(s) {
    const a = this.g.assets;
    const y5 = a ? a.yieldAt5() : 3;
    return (y5 + spreadPp(s.fund.cr?.n ?? 8)) / 100;
  }
  /**
   * Zins, zu dem der Emittent neue Schulden aufnimmt. Die Startbilanzen rechnen mit 3,5 % (gemischter Altbestand aus
   * langen Laufzeiten und besicherten Krediten); dieser Vorteil gegenüber dem Marktzins zum Start (b.kdAdj, beim ersten
   * Aufruf festgehalten) bleibt erhalten. Früher lief jeder Kredit zum vollen Marktzins aus – die Zinslast stieg bei
   * unverändertem Zinsniveau über Jahre, die Zinsdeckung sank und die Noten drifteten dauerhaft nach unten
   * (docs/BALANCING.md, Abschnitt 15). Änderungen von Zinsniveau und Note wirken weiter voll.
   */
  #marketKd(s) {
    const b = s.fund.bs, raw = this.#rawKd(s);
    if (b && !b.bank && !Number.isFinite(b.kdAdj)) b.kdAdj = clamp(raw - b.kd, 0, 0.1);
    // Notierte Spielerfirmen leihen etwas günstiger: Zugang zum Kapitalmarkt (firmvalue.js, docs/BALANCING.md 68)
    const cap = s.firm && this.g.stocks.has(s.symbol) && this.g.cfg.firmListedKdPp !== 0 ? Math.max(0, Number(this.g.cfg.firmListedKdPp ?? 0.5)) / 100 : 0;
    return Math.max(0.005, raw - (b?.kdAdj ?? 0) - cap);
  }

  // ------------------------------------------------ Fortschreibung
  /** Quartalszahlen: Gewinn und Dividende ins Eigenkapital, Schulden, Zinsen, EBITDA; übliches KBV nachführen */
  onEarnings(s, ev, ctx) {
    const f = s.fund, b = f.bs;
    if (!b) return;
    if (this.#led(s)) return this.#earningsLedger(s, ev, ctx);
    const ni = ev.quarter.eps * s.shares;
    const div = (ev.dividend ?? 0) * s.shares;
    b.eq += ni - div;
    // Sonderaufwand (npcstrat.js: Umbau, Kassensturz) mindert das Eigenkapital, aber nicht die bereinigte Ertragskraft,
    // nach der die Note gemessen wird (wie bei Ratingagenturen üblich)
    const chg = ev.quarter.charge;
    const niA = Number.isFinite(chg) && chg < 0 && chg > -1 ? ni / (1 + chg) : ni;
    b.niQ = [...(b.niQ ?? []), niA].slice(-4);
    if (b.paid12) b.paid12 *= 0.75;                               // Gedächtnis für Sonderausschüttungen ≈ ein Jahr
    if (b.bank) {
      b.assets *= 1 + clamp((f.g ?? G_STAR) / 4, -0.02, 0.04);
      // Banken steuern die Eigenkapitalquote langsam zum Ziel (Bilanz wächst oder schrumpft)
      b.assets += (b.eq / b.eqT - b.assets) * 0.12;
    } else {
      const interestQ = (b.debt * b.kd) / 4;
      const da = (b.daRate * (b.eq + Math.max(0, b.nd))) / 4;
      const ebitda = (niA > 0 ? niA / (1 - TAX) : niA) + interestQ + Math.max(0, da);
      b.ebitdaQ = [...(b.ebitdaQ ?? []), ebitda].slice(-4);
      const e = ttm(b.ebitdaQ) + (b.acqEbitda ?? 0);
      const target = b.levT * Math.max(0, e);
      // Spielerfirmen mit Umlaufvermögen (Lieferkette Stufe 2, docs/LIEFERKETTE.md 5.9): Die Zielverschuldung steuert nur den
      // Kern der Nettoschulden (ohne die Kapitalbindung aus Entscheidungen) – sonst würde gebundenes Kapital binnen zweier
      // Berichte „wegfinanziert“ und bliebe folgenlos. Ohne Umlaufvermögen ist wd 0 und alles bitgleich wie bisher.
      const wd = s.firm && b.wc && Number.isFinite(b.wc.delta) ? b.wc.delta : 0;
      if (wd) b.nd -= wd;
      if (b.nd > target) {
        // Über dem Ziel (nach Rückkauf, Übernahme, Verlusten): Tilgung aus dem freien Cashflow – einbehaltener Gewinn nach
        // Dividende (schwache Noten schütten weniger aus, siehe fundamentals.payoutNow) plus der Teil der Abschreibungen,
        // der nicht reinvestiert werden muss; mindestens im bisherigen Tempo (Halbwertszeit gut ein Jahr)
        const fcf = Math.max(0, ni - div) + FCF_DA * Math.max(0, da);
        b.nd -= Math.min(b.nd - target, Math.max((b.nd - target) * 0.14, FCF_REPAY * fcf));
      } else {
        // unter dem Ziel: Investitionen und Ausschüttungen auf Kredit, Halbwertszeit gut ein Jahr. Spielerfirmen nehmen den
        // Kredit ihres Verschuldungsziels zügig auf (halber Weg je Bericht, BALANCING 36) – sonst bliebe „viel Kredit“
        // bei der Kasse aus Gründung und Börsengang jahrelang folgenlos
        b.nd += (target - b.nd) * (s.firm ? 0.5 : 0.14);
      }
      if (ni < 0) b.nd += -ni * 0.5;                           // Verluste verbrennen Kasse
      if (wd) b.nd += wd;
      if (b.acqEbitda) b.acqEbitda *= 1 + G_STAR / 4;
      b.cash = Math.max(b.cashK * Math.max(0, e), -b.nd + 0.05 * Math.max(0, e), 0);
      b.debt = Math.max(0, b.nd + b.cash);
      b.kd += (this.#marketKd(s) - b.kd) * 0.08;               // Refinanzierung: alte Kredite laufen aus, neue zum Marktzins
    }
    if (ctx) updatePbRef(s, coreValue(s, ctx));
    if (s.firm) this.#acc('earnings', s, ni, { ev, div });
  }

  /**
   * Quartalszahlen einer Spielerfirma mit Hauptbuch (Stufe 2): Kennzahlen der Note wie bisher (Gewinn, EBITDA mit Zinsen
   * und Abschreibungen aus den Bewertungsgrößen), Refinanzierung; Eigenkapital, Kasse und Schulden kommen aus dem
   * Abschluss des Hauptbuchs (Treasury mit Verschuldungsziel, Investitionen, Dividende) – keine Ziel- oder Kassenformel.
   */
  #earningsLedger(s, ev, ctx) {
    const f = s.fund, b = f.bs;
    const ni = ev.quarter.eps * s.shares;
    const div = (ev.dividend ?? 0) * s.shares;
    const chg = ev.quarter.charge;
    const niA = Number.isFinite(chg) && chg < 0 && chg > -1 ? ni / (1 + chg) : ni;
    b.niQ = [...(b.niQ ?? []), niA].slice(-4);
    if (b.paid12) b.paid12 *= 0.75;
    const interestQ = (effDebt(b) * b.kd) / 4;
    // Paket 7 (firmacc.js): eine Wertminderung des Firmenwerts mindert das Eigenkapital ohne Zahlung – die Abschreibungen
    // der Ertragskraft (und damit EBITDA und Note) rechnen mit dem Eigenkapital vor der Wertminderung (b.wmAdd)
    const da = (b.daRate * (b.eq + (b.wmAdd ?? 0) + ni - div + Math.max(0, effNd(b)))) / 4;
    const ebitda = (niA > 0 ? niA / (1 - TAX) : niA) + interestQ + Math.max(0, da);
    b.ebitdaQ = [...(b.ebitdaQ ?? []), ebitda].slice(-4);
    const e = ttm(b.ebitdaQ) + (b.acqEbitda ?? 0);
    if (b.acqEbitda) b.acqEbitda *= 1 + G_STAR / 4;
    b.kd += (this.#marketKd(s) - b.kd) * 0.08;
    this.#acc('earnings', s, ni, { ev, div, da, e });
    this.syncFromLedger(s);
    if (ctx) updatePbRef(s, coreValue(s, ctx));
  }

  /** Kapitalerhöhung: Erlös erhöht Eigenkapital und Kasse */
  onCapitalIncrease(s, proceeds) {
    const b = s.fund?.bs;
    if (!b) return;
    if (this.#led(s)) { this.#acc('capital', s, proceeds); this.syncFromLedger(s); return; }
    b.eq += proceeds;
    if (b.bank) b.assets += proceeds;
    else { b.cash += proceeds; b.nd -= proceeds; b.debt = Math.max(0, b.nd + b.cash); }
    if (s.firm) this.#acc('capital', s, proceeds);
  }
  /** Rückkauf: Kasse (oder neue Schulden) gegen eigene Aktien */
  onBuyback(s, cost) {
    const b = s.fund?.bs;
    if (!b) return;
    if (this.#led(s)) { b.paid12 = (b.paid12 ?? 0) + cost; this.#acc('buyback', s, cost); this.syncFromLedger(s); return; }
    b.eq -= cost;
    b.paid12 = (b.paid12 ?? 0) + cost;
    if (s.firm) this.#acc('buyback', s, cost);
    if (b.bank) { b.assets -= cost; return; }
    b.nd += cost;
    const use = Math.min(cost, Math.max(0, b.cash - b.cashK * Math.max(0, ttm(b.ebitdaQ))));
    b.cash -= use;
    b.debt = Math.max(0, b.nd + b.cash);
  }
  /**
   * Umlaufvermögen ändert sich (Lieferkette Stufe 2, docs/LIEFERKETTE.md 5.9): Mehr gebundenes Kapital (Vorräte, Forderungen
   * minus Verbindlichkeiten) erhöht die Nettoschulden, frei werdendes senkt sie; das Eigenkapital bleibt (Tausch Kasse gegen
   * Vorräte). Kasse und Schulden wie beim Rückkauf. Nur Spielerfirmen ohne Bankbilanz. Gibt die Änderung der Kasse zurück.
   */
  onWorkingCapital(s, dNWC, parts = null) {
    const b = s.fund?.bs;
    if (!b || b.bank || !Number.isFinite(dNWC)) return 0;
    b.wc ??= { inv: 0, ar: 0, ap: 0, base: 0, delta: 0 };
    if (parts) for (const k of ['inv', 'ar', 'ap', 'base']) if (Number.isFinite(parts[k])) b.wc[k] = Math.round(parts[k]);
    if (this.#led(s)) {
      // Hauptbuch (Stufe 2): Bestände voll aus der Kasse, Bilanz gespiegelt; delta bleibt Maß für das gebundene Kapital
      const cash0 = b.cash;
      this.#acc('wc', s, dNWC, { parts: parts ? { inv: b.wc.inv, ar: b.wc.ar, ap: b.wc.ap } : null });
      if (dNWC) b.wc.delta = Math.round((b.wc.delta + dNWC) * 100) / 100;
      this.syncFromLedger(s);
      return b.cash - cash0;
    }
    if (s.firm) this.#acc('wc', s, dNWC, { parts: parts ? { inv: b.wc.inv, ar: b.wc.ar, ap: b.wc.ap } : null });
    if (!dNWC) return 0;
    const cash0 = b.cash;
    b.nd += dNWC;
    b.wc.delta = Math.round((b.wc.delta + dNWC) * 100) / 100;
    if (dNWC > 0) b.cash -= Math.min(dNWC, Math.max(0, b.cash - b.cashK * Math.max(0, ttm(b.ebitdaQ))));
    b.cash = Math.max(b.cash, -b.nd, 0);
    b.debt = Math.max(0, b.nd + b.cash);
    return b.cash - cash0;
  }
  /** Sonderdividende: Eigenkapital sinkt, bezahlt aus Kasse bzw. Schulden */
  onPayout(s, amount) {
    const b = s.fund?.bs;
    if (!b || !(amount > 0)) return;
    if (this.#led(s)) { b.paid12 = (b.paid12 ?? 0) + amount; this.#acc('payout', s, amount); this.syncFromLedger(s); return; }
    b.eq -= amount;
    b.paid12 = (b.paid12 ?? 0) + amount;
    if (s.firm) this.#acc('payout', s, amount);
    if (b.bank) { b.assets -= amount; return; }
    b.nd += amount;
    b.cash = Math.max(0, b.cash - amount);
    b.debt = Math.max(0, b.nd + b.cash);
  }

  /**
   * Wie viel die Bilanz für Rückkauf oder Sonderdividende hergibt (Anteil am Börsenwert): gut die Hälfte des Jahresgewinns,
   * dazu überschüssige Kasse bzw. Spielraum bis zur Zielverschuldung (Banken: Eigenkapital über der Zielquote).
   * Firmen mit schwacher Note (Hochzins) schütten nichts Zusätzliches aus.
   */
  payoutCapacity(s) {
    const f = s.fund, b = f?.bs;
    if (!b || !f.cr) return 0.05;
    if (f.cr.n > N_BBB_MINUS + 1) return 0;
    const m = metrics(s);
    let room = 0.6 * Math.max(0, m.ni) - (b.paid12 ?? 0);      // was im letzten Jahr schon zusätzlich ausgeschüttet wurde, zählt mit
    if (b.bank) room += Math.max(0, b.eq - b.eqT * 1.1 * b.assets);
    else room += Math.max(0, b.levT * Math.max(0, m.ebitda) - (b.br ? effNd(b) : b.nd)) * 0.5;
    const mcap = Math.max(1, s.last * s.shares);
    return clamp(room / mcap, 0, 0.06);
  }

  /** Übernahme vollzogen: Kaufpreis zu großen Teilen auf Kredit, das EBITDA des Ziels zählt beim Käufer mit */
  onAcquisition(bidder, target, price) {
    const b = bidder.fund?.bs, t = target.fund?.bs;
    if (!b) return;
    const total = price * target.shares;
    const led = this.#led(bidder);
    if (bidder.firm) this.#acc('acq', bidder, total, { name: target.name });
    if (b.bank) { b.assets += total; return; }
    if (led) this.syncFromLedger(bidder);
    else {
      b.nd += total;
      b.debt = Math.max(0, b.nd + b.cash);
    }
    const te = t && !t.bank ? ttm(t.ebitdaQ) : (t ? ttm(t.niQ) / (1 - TAX) : 0);
    b.acqEbitda = (b.acqEbitda ?? 0) + Math.max(0, te);
    // ein Teil der neuen Schulden als handelbare Anleihe (mktbonds.js; nur Abbild, die Bilanz bleibt wie oben)
    try { this.g.mktBonds?.onBorrow(bidder, total); } catch (e) { console.warn('[anleihen]', e.message); }
  }

  // ------------------------------------------------ Ratingüberprüfung
  /** Note neu bestimmen (nach Zahlen oder Kapitalmaßnahme). Änderungen sind Ereignisse mit Kursreaktion. */
  review(s, reason = 'Quartalszahlen') {
    const f = s.fund, c = f?.cr;
    if (!c || !f.bs) return null;
    if (c.n >= N_D) return null;                                 // im Ausfall: neue Note erst nach der Sanierung
    if (f.ds) { if (reason === 'Quartalszahlen') this.recordQuarter(s); return c; }   // Verhandlung mit den Gläubigern läuft (npcdistress.js): Note steht bis zur Entscheidung
    // Die Agentur glättet: halb neue Kennzahlen, halb bisherige Einschätzung (Ratings schwanken weniger als Quartalszahlen)
    let v = 0.5 * scoreNotch(s, f) + 0.5 * (c.val ?? c.n);
    c.val = v;
    // Länderobergrenze: kaum besser als der Staat (Banken höchstens gleich gut)
    const sov = SOV_NOTCH[this.g.gov?.budget?.rating] ?? 2;
    v = Math.max(v, sov - (f.bs.bank ? 0 : 1));
    let n = c.n;
    if (Math.abs(v - n) >= 1) n = clamp(Math.round(v), c.n - 3, c.n + 3);
    n = Math.min(N_C, n);
    c.outlook = v < n - 0.25 ? 'positiv' : v > n + 0.25 ? 'negativ' : 'stabil';
    if (n !== c.n) this.#change(s, n, reason);
    sizeRatchet(s);
    // Ausfall mit Wahrscheinlichkeit je Quartalsüberprüfung: je Note (Hochzinsbereich), in Krisen und bei Verlusten höher
    if (reason === 'Quartalszahlen' || c.n >= N_CCC) {
      // Computerfirmen: erst die Vorwarnung (npcdistress.js), Spielerfirmen haben ihre eigene Risikosteuerung
      if (Math.random() < this.defaultProb(s)) { if (s.firm || !this.g.distress?.on() || !this.g.distress.warn(s)) this.default(s); }
    }
    if (reason === 'Quartalszahlen') this.recordQuarter(s);
    return c;
  }

  /**
   * Ausfallwahrscheinlichkeit je Quartal: Tabelle je Note (ratings.defaultProbQ), mal Krisenfaktor (Rezession, schwaches
   * Wachstum, Verluste). Unterhalb von CCC+ skaliert cfg.creditDefaultScale (in Tests 0, damit nichts zufällig ausfällt).
   */
  defaultProb(s) {
    const c = s.fund?.cr;
    if (!c || c.n >= N_D) return 0;
    const m = this.g.macro ?? {};
    const gdp = m.published?.gdp ?? m.gdp ?? TREND_GDP;
    let k = m.regime === 'recession' ? 3 : 1 + 0.5 * clamp(TREND_GDP - gdp, 0, 2);
    if (s.fund.bs && metrics(s).ni < 0) k *= 1.5;
    const scale = c.n >= N_CCC ? 1 : (this.cfg.creditDefaultScale ?? 1);
    return clamp(defaultProbQ(c.n) * k * scale, 0, 0.6);
  }

  #change(s, n, reason) {
    const g = this.g, c = s.fund.cr;
    const from = c.n, up = n < from;
    const fallen = from <= N_BBB_MINUS && n > N_BBB_MINUS, rising = from > N_BBB_MINUS && n <= N_BBB_MINUS;
    g.causes?.set(`Rating: ${up ? 'Hochstufung' : 'Herabstufung'} auf ${RATINGS[n]}`);
    g.econ.revalue(() => { c.n = n; c.since = g.day; });
    g.econ.bumpVol(s, up ? 1.4 : 2);
    for (const b of this.bonds(s.symbol)) g.econ.bumpVol(b, up ? 1.5 : 2.5);
    this.stats[up ? 'up' : 'down']++;
    const m = metrics(s);
    const why = m.bank ? `Eigenkapitalquote ${nf(m.eqRatio * 100, 1)} %` : `Nettoschulden ${Number.isFinite(m.lev) ? `${nf(m.lev, 1)}× EBITDA` : 'bei negativem EBITDA'}, Zinsdeckung ${Number.isFinite(m.icr) ? `${nf(m.icr, 1)}×` : 'hoch'}`;
    c.hist = [{ day: g.day, ts: g.clock.now(), from: RATINGS[from], to: RATINGS[n], kind: up ? 'up' : 'down', reason, why, outlook: c.outlook, ig: fallen ? 'lost' : rising ? 'regained' : null }, ...(c.hist ?? [])].slice(0, RATING_HIST_MAX);
    const extra = fallen ? ' – Verlust des Investment-Grade-Status' : rising ? ' – zurück im Investment Grade' : '';
    const title = `${AGENCY} ${up ? 'hebt' : 'senkt'} das Rating von ${s.name} von ${RATINGS[from]} auf ${RATINGS[n]}${extra} (${why}; Anlass: ${reason}, Ausblick ${c.outlook})`;
    const rid = this.#news(s, title, up ? 0.4 : -0.5, 'crate');
    // Verlust oder Rückkehr des Investment Grade: Ad-hoc-Mitteilung der Firma (firmpress.js), nur Text
    if (fallen || rising) g.firmPress?.release(s, { kind: 'rating', level: 'adhoc', newsId: rid, facts: { up, ratingFrom: RATINGS[from], ratingTo: RATINGS[n], agency: AGENCY, reason } });
    g.chronicle?.add?.(s.symbol, { kind: 'rating', title: `Rating ${up ? 'angehoben' : 'gesenkt'}: ${RATINGS[from]} → ${RATINGS[n]}${extra}`, text: `${AGENCY}: ${why}; Anlass: ${reason}, Ausblick ${c.outlook}`, data: { from: RATINGS[from], to: RATINGS[n] } });
    this.history.unshift({ ts: g.clock.now(), day: g.day, symbol: s.symbol, from: RATINGS[from], to: RATINGS[n], kind: up ? 'up' : 'down' });
    this.#trim();
    for (const p of g.players.values()) {
      const held = (p.positions[s.symbol]?.qty ?? 0) !== 0 || this.bonds(s.symbol).some((b) => (p.positions[b.symbol]?.qty ?? 0) !== 0);
      if (!held || p.rival) continue;
      const qS = p.positions[s.symbol]?.qty ?? 0;
      const qB = this.bonds(s.symbol).reduce((a, b) => a + Math.abs(p.positions[b.symbol]?.qty ?? 0), 0);
      const mine = [qS ? `${Math.abs(qS).toLocaleString('de-DE')} Aktien${qS < 0 ? ' (Leerverkauf)' : ''}` : '', qB ? `${qB.toLocaleString('de-DE')} Anleihen` : ''].filter(Boolean).join(', ');
      const mean = up ? 'Bessere Bonität senkt die Finanzierungskosten der Firma und stützt Anleihe- und Aktienkurse.' : 'Schlechtere Bonität verteuert die Finanzierung der Firma und drückt meist auf Anleihe- und Aktienkurse.';
      g.notify(p.id, {
        kind: 'corporate', title: `Rating ${s.symbol}: ${RATINGS[from]} → ${RATINGS[n]}`,
        text: `${AGENCY} ${up ? 'hebt' : 'senkt'} die Bonitätsnote von ${s.name} von ${RATINGS[from]} auf ${RATINGS[n]}${extra}. ${mean} Die Kurse schwanken vorübergehend stärker. Du hältst ${mine}.`,
        facts: [
          ['Neue Note', `${RATINGS[n]} (vorher ${RATINGS[from]})${extra ? ` ${extra.replace(/^ – /, '– ')}` : ''}`, up ? 'pos' : 'neg'],
          ['Begründung', why],
          ['Anlass', reason],
          ['Ausblick', c.outlook],
          ['Dein Bestand', mine],
        ],
        action: { symbol: s.symbol },
      });
    }
  }

  #news(s, title, sentiment, prefix) {
    const g = this.g;
    const affected = [s.symbol, ...this.bonds(s.symbol).map((b) => b.symbol)];
    const id = `${prefix}-${g.clock.now()}-${s.symbol}`;
    g.addNews({ id, title, source: AGENCY, real: false, sentiment, sectors: [s.sector], symbol: s.symbol, affected, ts: g.clock.now() }, false);
    g.log('corporate', title, { symbol: s.symbol });
    g.corp?.note?.(s, title);
    g.metaDirty = true;
    return id;
  }

  // ------------------------------------------------ Ausfall
  /**
   * Zahlungsausfall: Anleihen werden zum Restwert (20–50 % je nach Vermögensdeckung) abgewickelt, Spielerpositionen glattgestellt.
   * Danach Sanierung: Schuldenschnitt, Gläubiger erhalten die große Mehrheit der Aktien (Verwässerung), neue Note.
   * Oder – nach der Regel in delist.js (erneute Insolvenz, Bank ohne Eigenkapital, sehr niedriger Restwert, Zufall) –
   * Abwicklung: keine Sanierung, die Aktie wird von der Börse genommen, Aktionäre gehen leer aus.
   * opts.liquidate: true/false erzwingt Abwicklung bzw. Sanierung (Tests, Spielleitung).
   */
  default(s, recovery = null, opts = {}) {
    const g = this.g, f = s.fund, b = f.bs;
    if (!b || s.delisted) return null;
    const m = metrics(s);
    // Restwert: höher, wenn noch viel Eigenkapital/Vermögen hinter den Schulden steht
    const cover = m.bank ? clamp(m.eqRatio / 0.05, 0, 1) : clamp((b.eq + b.debt) / Math.max(1, b.debt) - 1, 0, 1);
    const R = recovery ?? r2(clamp(0.2 + 0.25 * cover + rnd(-0.05, 0.05), 0.2, 0.5));
    try { g.achievements?.onDefault?.(s); } catch (e) { console.warn('[erfolge]', e.message); }   // „Rettungsboot“: rechtzeitig ausgestiegen
    g.causes?.set(`Insolvenz: ${s.name}`);
    // Spielerfirmen (firm.js): keine Sanierung per Schuldenschnitt (das Gründerregister kennt keinen Aktientausch) – Abwicklung
    const pfirm = s.firm && g.firm?.bySymbol?.(s.symbol);
    const why = pfirm && opts.liquidate !== false ? (typeof opts.why === 'string' && opts.why ? opts.why : 'Spielerfirma ohne tragfähiges Sanierungskonzept')
      : opts.liquidate === false ? null
      : opts.liquidate === true ? (typeof opts.why === 'string' && opts.why ? opts.why : 'kein tragfähiges Sanierungskonzept')
        : g.delist?.insolvencyRule(s, { recovery: R, bank: !!b.bank, equity: b.eq, prevDefaultDay: f.cr.defaulted ?? null }) ?? null;
    const settled = [];
    for (const bond of this.bonds(s.symbol)) settled.push(this.#settleBond(bond, R));
    try { g.mktBonds?.onDefault(s, R); } catch (e) { console.warn('[anleihen]', e.message); }   // feste Fälligkeit: beendet
    if (why && g.delist) return this.#liquidate(s, R, settled, why);
    if (f.ds) this.g.distress?.clear(s);   // Sanierung statt Entscheidung der Gläubiger (Spielleitung): Abschlag entfällt
    // Sanierung: Gläubiger tauschen Forderungen in Aktien (Altaktionäre behalten ~8 %), Schulden sinken auf den Restwert
    const keep = 0.08;
    const oldShares = s.shares, prevN = Math.min(N_C, f.cr.n);
    g.econ.revalue(() => {
      f.cr.n = N_D; f.cr.since = g.day;
      s.shares = Math.round(oldShares / keep);
      f.consensus = r4(Math.max(epsMin(s), f.consensus * keep * 1.2));
      cancelPendingDividend(f);
      f.quarters = f.quarters.map((q) => ({ ...q, eps: r4(q.eps * keep), est: r4(q.est * keep), ...(Number.isFinite(q.dps) ? { dps: Math.round(q.dps * keep * 1e4) / 1e4 } : {}), ...(Number.isFinite(q.epsRep) ? { epsRep: Math.round(q.epsRep * keep * 1e4) / 1e4 } : {}) }));
      f.lastDividend = 0;
      if (b.bank) { const lost = (b.assets - b.eq) * (1 - R) * 0.15; b.eq += lost; }
      else {
        const cut = b.debt * (1 - R);
        if (this.#led(s)) { this.#acc('sanierung', s, cut); this.syncFromLedger(s); } else {
          b.eq += cut; b.debt -= cut; b.nd -= cut;
          if (s.firm) this.#acc('sanierung', s, cut);
        }
        b.kd = this.#marketKd(s);
      }
      f.streak = { yoy: 0, beat: 0, hit: 0 };
      b.pbRef = null;
      // Abfindungsangebot eines beherrschenden Konzerns galt für die alte Aktienzahl – es entfällt mit dem Schuldenschnitt
      // (sonst hielte die Untergrenze den fairen Kurs trotz 92 % Verwässerung oben)
      if (s.control) s.control = null;
    });
    for (const o of s.book.removeWhere((o) => !String(o.ownerId).startsWith('bot:'), 'cancelled')) {
      g.ex.dropChildrenOf([o]);
      const acc = g.account(o.ownerId); if (acc) g.markDirty(acc);
      g.notify(o.group, { kind: 'order', title: `Order ${s.symbol} gelöscht`, text: 'Wegen der Insolvenz wurden ruhende Orders in dieser Aktie gelöscht.' });
    }
    g.econ.bumpVol(s, 6);
    // Gewinn und Buchwert je Aktie der Bilanzhistorie auf die neue Aktienzahl beziehen (wie die Quartalszahlen oben)
    if (f.bsHist) f.bsHist = f.bsHist.map((h) => ({ ...h, bvps: Number.isFinite(h.bvps) ? r2(h.bvps * keep) : h.bvps, eps: Number.isFinite(h.eps) ? r4(h.eps * keep) : h.eps }));
    // Laufende Kapitalmaßnahmen beziehen sich auf die alte Aktienzahl (×12,5 nach dem Tausch) – absagen
    const stop = `Insolvenz von ${s.name} mit Schuldenschnitt`;
    try { g.merger?.abort?.(s.symbol, stop); } catch (e) { console.warn('[insolvenz/fusion]', e.message); }
    try { g.spinoff?.abort?.(s.symbol, stop); } catch (e) { console.warn('[insolvenz/abspaltung]', e.message); }
    try { g.corp?.withdraw?.(s.symbol, stop); } catch (e) { console.warn('[insolvenz/angebot]', e.message); }
    try { g.agm?.cancel?.(s.symbol, stop); } catch (e) { console.warn('[insolvenz/hv]', e.message); }
    // neue Note nach der Sanierung (meist B-Bereich)
    const n = clamp(Math.round(scoreNotch(s)), 13, N_CCC - 1);
    f.cr.n = n; f.cr.val = n; f.cr.outlook = 'stabil';
    const ts = g.clock.now();
    f.cr.hist = [
      { day: g.day, ts, from: 'D', to: RATINGS[n], kind: 'restructure', reason: 'Sanierung nach Schuldenschnitt', outlook: 'stabil' },
      { day: g.day, ts, from: RATINGS[prevN], to: 'D', kind: 'default', reason: `Zahlungsausfall, Restwert der Anleihen ${nf(R * 100, 0)} %` },
      ...(f.cr.hist ?? []),
    ].slice(0, RATING_HIST_MAX);
    f.cr.defaulted = g.day;
    // Anleihen neu begeben (gleiche Laufzeit, Kupon zur neuen Note)
    for (const bond of this.bonds(s.symbol)) this.#reissue(bond);
    this.stats.defaults++;
    this.defaults.unshift({ day: g.day, ts: g.clock.now(), symbol: s.symbol, recovery: R });
    this.history.unshift({ ts: g.clock.now(), day: g.day, symbol: s.symbol, from: RATINGS[prevN], to: 'D', kind: 'default' });
    this.#trim();
    const title = `Insolvenz: ${s.name} kann Zinsen nicht mehr bedienen – Anleihen werden zu ${nf(R * 100, 0)} % des Nennwerts abgewickelt, Gläubiger übernehmen ${nf((1 - keep) * 100, 0)} % der Aktien (Schuldenschnitt). Neue Note nach der Sanierung: ${RATINGS[n]}`;
    const did = this.#news(s, title, -1, 'default');
    g.firmPress?.release(s, { kind: 'default', level: 'pm', phase: 'krise', newsId: did, facts: { recoveryPct: Math.round(R * 100), creditorsPct: Math.round((1 - keep) * 100), rating: RATINGS[n] } });   // Mitteilung der Firma (firmpress.js)
    g.chronicle?.add?.(s.symbol, { kind: 'default', title: 'Zahlungsausfall – Rating D', text: `Anleihen zu ${nf(R * 100, 0)} % des Nennwerts abgewickelt`, data: { recovery: R } });
    g.chronicle?.add?.(s.symbol, { kind: 'restructure', title: `Sanierung: Schuldenschnitt, neues Rating ${RATINGS[n]}`, text: `Die Gläubiger übernehmen ${nf((1 - keep) * 100, 0)} % der Aktien, die Altaktionäre werden stark verwässert.`, data: { to: RATINGS[n] } });
    for (const p of g.players.values()) {
      const q = p.positions[s.symbol]?.qty ?? 0;
      if (!q || p.rival) continue;
      g.notify(p.id, {
        kind: 'corporate', title: `Insolvenz ${s.symbol}`,
        text: `${s.name} kann die Zinsen nicht mehr bedienen. Schuldenschnitt: Die Gläubiger übernehmen ${nf((1 - keep) * 100, 0)} % der Aktien. Deine ${Math.abs(q).toLocaleString('de-DE')} Aktien${q < 0 ? ' (Leerverkauf)' : ''} bleiben im Depot, stehen aber nur noch für ${nf(keep * 100, 0)} % des bisherigen Anteils an der Firma. Neue Note nach der Sanierung: ${RATINGS[n]}.`,
        facts: [
          ['Gläubiger übernehmen', `${nf((1 - keep) * 100, 0)} % der Aktien`, 'neg'],
          ['Deine Aktien', `${Math.abs(q).toLocaleString('de-DE')} Stück${q < 0 ? ' (Leerverkauf)' : ''}, Anteil auf ${nf(keep * 100, 0)} % verwässert`],
          ['Anleihen', `abgewickelt zu ${nf(R * 100, 0)} % des Nennwerts`],
          ['Neue Note', `${RATINGS[n]} (vorher ${RATINGS[prevN]})`],
        ],
        action: { symbol: s.symbol },
      });
    }
    g.econ.cascade(s.sector, -0.01, `Insolvenz ${s.symbol}`);
    return { recovery: R, settled };
  }

  /** Abwicklung statt Sanierung: Note D bleibt, Anleihen sind zum Restwert abgewickelt, die Aktie wird eingestellt (0 €) */
  #liquidate(s, R, settled, why) {
    const g = this.g, f = s.fund;
    const prevN = Math.min(N_C, f.cr.n);
    const ts = g.clock.now();
    f.cr.n = N_D; f.cr.since = g.day; f.cr.val = N_D; f.cr.outlook = 'stabil';
    f.cr.hist = [
      { day: g.day, ts, from: 'D', to: 'D', kind: 'liquidation', reason: `Abwicklung statt Sanierung: ${why}`, outlook: 'stabil' },
      { day: g.day, ts, from: RATINGS[prevN], to: 'D', kind: 'default', reason: `Zahlungsausfall, Restwert der Anleihen ${nf(R * 100, 0)} %` },
      ...(f.cr.hist ?? []),
    ].slice(0, RATING_HIST_MAX);
    f.cr.defaulted = g.day;
    cancelPendingDividend(f);
    f.lastDividend = 0;
    this.stats.defaults++;
    this.defaults.unshift({ day: g.day, ts, symbol: s.symbol, recovery: R, liquidated: true });
    this.history.unshift({ ts, day: g.day, symbol: s.symbol, from: RATINGS[prevN], to: 'D', kind: 'default' });
    this.#trim();
    const title = `Insolvenz: ${s.name} kann Zinsen nicht mehr bedienen – Anleihen werden zu ${nf(R * 100, 0)} % des Nennwerts abgewickelt. Keine Sanierung (${why}): Das Unternehmen wird abgewickelt und von der Börse genommen, die Aktionäre gehen leer aus.`;
    const did = this.#news(s, title, -1, 'default');
    g.firmPress?.release(s, { kind: 'default', level: 'pm', phase: 'krise', newsId: did, facts: { recoveryPct: Math.round(R * 100), liquidated: true, reason: why } });   // Mitteilung der Firma (firmpress.js)
    g.chronicle?.add?.(s.symbol, { kind: 'default', title: 'Zahlungsausfall – keine Sanierung', text: `Anleihen zu ${nf(R * 100, 0)} % des Nennwerts abgewickelt. ${why}.`, data: { recovery: R, liquidated: true } });
    for (const x of settled) g.delist.delistBond(g.stocks.get(x.symbol), x.price);
    g.econ.cascade(s.sector, -0.015, `Insolvenz ${s.symbol}`);
    const r = g.delist.delist(s, { reason: 'insolvency', price: 0, why });
    return { recovery: R, settled, delisted: true, liquidation: r };
  }

  /** Anleihe zum Restwert abwickeln: alle Positionen (auch Leerverkäufe) werden zum Restwert glattgestellt */
  #settleBond(bond, R) {
    const g = this.g;
    const px = r2(R * 100);
    let n = 0, paid = 0;
    for (const o of bond.book.removeWhere((o) => !String(o.ownerId).startsWith('bot:'), 'cancelled')) {
      const acc = g.account(o.ownerId); if (acc) g.markDirty(acc);
      g.notify(o.group, { kind: 'order', title: `Order ${bond.symbol} gelöscht`, text: 'Die Anleihe ist ausgefallen und wurde abgewickelt.' });
    }
    g.ex.condOrders = g.ex.condOrders.filter((c) => {
      if (c.symbol !== bond.symbol) return true;
      const acc = g.account(c.accountId); if (acc) g.markDirty(acc);
      return false;
    });
    for (const acc of g.allAccounts()) {
      const q = acc.positions[bond.symbol]?.qty ?? 0;
      if (!q) continue;
      const realized = applyFill(acc, bond.symbol, -q, px, 0);
      acc.trades -= 1;                                   // Abwicklung zählt nicht als Trade
      const owner = g.ownerOf(acc);
      g.recordFill({ ts: g.clock.now(), owner, account: acc.id, symbol: bond.symbol, side: q > 0 ? 'sell' : 'buy', qty: Math.abs(q), price: px, fee: 0, realized, kind: 'default' });
      g.markDirty(acc);
      n++; paid += q * px;
      const res = `${realized >= 0 ? '+' : '−'}${fmt(Math.abs(realized))} €`;
      g.notify(owner, { kind: 'corporate', title: `Anleihe ${bond.symbol} ausgefallen`, text: `Der Emittent ist zahlungsunfähig. ${Math.abs(q)} Stück zum Restwert von ${fmt(px)} € je 100 € Nennwert ${q > 0 ? 'ausgebucht' : 'eingedeckt'} (${fmt(Math.abs(q * px))} €); dein Ergebnis ${res}. Die Position ist damit abgeschlossen.`,
        facts: [
          ['Restwert', `${fmt(px)} € je 100 € Nennwert`, 'neg'],
          ['Stückzahl', `${Math.abs(q).toLocaleString('de-DE')}${q < 0 ? ' (Leerverkauf)' : ''}`],
          [q > 0 ? 'Gutschrift' : 'Belastung', `${fmt(Math.abs(q * px))} €`],
          ['Dein Ergebnis', res, realized > 0 ? 'pos' : realized < 0 ? 'neg' : null],
        ],
        action: { symbol: bond.symbol } });
    }
    g.log('market', `${bond.symbol}: Ausfall – ${n} Depots zum Restwert ${fmt(px)} € abgewickelt`);
    return { symbol: bond.symbol, price: px, accounts: n, paid };
  }

  /** Nach dem Ausfall: neue Anleihe gleicher Laufzeit mit Kupon zur neuen Note, Kurs neu bewertet */
  #reissue(bond) {
    const g = this.g;
    const y = g.assets.yieldAtT(bond.maturity) + this.spread(bond);
    bond.coupon = Math.round(y * 8) / 8;
    bond.asset = { ...(bond.asset ?? {}), couponStart: g.day };
    const v = r2(g.econ.fv(bond));
    Object.assign(bond, { fair: v, last: v, prevClose: v, close: v, open: v, high: v, low: v, refAuction: v, fv: v, mis: 0, imp: 0, mmInv: 0 });
    if (bond.mmState) bond.mmState.mid = 0;
    bond.book.cancelAllOf(`bot:mm:${bond.symbol}`);
  }

  // ------------------------------------------------ Ansichten
  /** Bilanzkarte für die Unternehmensansicht */
  companyView(s) {
    const f = s.fund, c = f?.cr;
    if (!f?.bs || !c) return null;
    const m = metrics(s);
    const bv = bookPerShare(s);
    const pr = profileOf(s);
    const eps = epsTTM(f);
    return {
      profile: pr.label, bank: m.bank,
      equity: m.eq, debt: m.debt, cash: m.bank ? null : m.cash, netDebt: m.bank ? null : m.nd, assets: m.bank ? m.assets : null,
      bookPerShare: bv, pb: bv > 0 ? s.last / bv : null, roe: m.roe,
      ebitda: m.bank ? null : m.ebitda, lev: m.bank ? null : (Number.isFinite(m.lev) ? m.lev : null), icr: m.bank ? null : (Number.isFinite(m.icr) ? Math.min(99, m.icr) : null),
      debtEquity: m.bank ? null : (Number.isFinite(m.de) ? m.de : null), eqRatio: m.bank ? m.eqRatio : null, eqTarget: m.bank ? f.bs.eqT : null,
      kd: m.bank ? null : f.bs.kd, rateSens: levRateEps(s),
      ...(f.ds ? { distress: { day: f.ds.day, due: f.ds.due, left: Math.max(0, f.ds.due - this.g.day), p: this.g.distress?.pFail?.() ?? null } } : {}),
      rating: RATINGS[c.n], notch: c.n, outlook: c.outlook, highYield: isHighYield(c.n), since: c.since, hist: c.hist ?? [], defaulted: c.defaulted ?? null,
      qhist: quarterHistory(s), day: this.g.day,
      pe: eps > 0 ? s.last / eps : null,
      bonds: this.bonds(s.symbol).map((b) => ({ symbol: b.symbol, name: b.name, last: b.last, coupon: b.coupon, maturity: b.maturity, yield: this.g.assets.info(b).yield, spread: this.spread(b) })),
      wc: !m.bank && f.bs.wc ? { inv: f.bs.wc.inv, ar: f.bs.wc.ar, ap: f.bs.wc.ap, base: f.bs.wc.base, delta: f.bs.wc.delta, ccc: f.bs.wc.ccc ?? null, ref: f.bs.wc.ref ?? null } : null,
      streak: { yoy: f.streak?.yoy ?? 0, beat: f.streak?.beat ?? 0, len: streakLen(f), text: streakText(f), premium: streakPremium(f), hit: f.streak?.hit ?? 0, last: f.streak?.last ?? null },
    };
  }

  /** Detail einer Unternehmensanleihe */
  bondView(b) {
    const s = this.g.stocks.get(b.issuer);
    const c = s?.fund?.cr;
    return {
      issuer: b.issuer, issuerName: s?.name ?? b.issuer, rating: c ? RATINGS[c.n] : null, outlook: c?.outlook ?? null, highYield: c ? isHighYield(c.n) : false,
      spread: this.spread(b), govYield: this.g.assets.yieldAtT(b.maturity), hist: c?.hist ?? [],
      lastDefault: this.defaults.find((d) => d.symbol === b.issuer) ?? null,
      metrics: s ? this.companyView(s) : null,
    };
  }

  /** Ratingübersicht aller Firmen (für Ticker und Briefing) */
  ratings() { return Object.fromEntries(this.stocks().filter((s) => s.fund?.cr).map((s) => [s.symbol, { rating: RATINGS[s.fund.cr.n], outlook: s.fund.cr.outlook }])); }

  /** Kalender: Rating-Überprüfungen mit Ausblick ≠ stabil (zu den nächsten Zahlen) */
  calendarItems(at) {
    const g = this.g, out = [];
    for (const s of this.stocks()) {
      const c = s.fund?.cr;
      if (!c || c.outlook === 'stabil') continue;
      const k = s.fund.nextEarningsDay - g.day;
      if (k < 0 || k > this.cfg.quarterDays) continue;
      out.push({ ts: at(k), dayIn: k, kind: 'rating', symbol: s.symbol, title: `Rating-Überprüfung ${s.name}`, detail: `${AGENCY}: ${RATINGS[c.n]}, Ausblick ${c.outlook} – mit den Quartalszahlen` });
    }
    return out;
  }
}

export { RATINGS };
