// Nettomargen und abgeleiteter Umsatz der Quartalsberichte.
//
// Das Spiel rechnet nur mit dem Gewinn (je Aktie); der Umsatz ist eine Anzeigegröße für Porträt, Bilanzhistorie und
// Branchenvergleich. Früher war er überall Gewinn / 0,12 – jede Firma hatte damit dieselbe Nettomarge von 12 %.
// Jetzt: Umsatz = erwarteter Quartalsgewinn / Marge, mit
//   – Grundmarge je Geschäftsmodell (Bilanzprofil aus credit.js, sonst Branche): Software hoch, Handel und Logistik
//     niedrig, Versorger mittel, Pharma hoch …
//   – fester, kleiner Abweichung je Firma (aus dem Kürzel abgeleitet, also in jedem Spielstand gleich),
//   – leichtem Jahreszeiten-Zyklus je Quartal und Rauschen,
//   – bei laufenden Quartalen zusätzlich Konjunktur und Energiepreise (Energie, Chemie schwanken damit).
// Weil der Umsatz am erwarteten (nicht am tatsächlichen) Gewinn hängt, sinkt die ausgewiesene Marge bei einer
// Enttäuschung und wird bei Verlusten negativ – der Umsatz bleibt positiv.
// Gewinn, Gewinn je Aktie, Kurse und Bewertung ändern sich dadurch NICHT: hier wird kein Zufall gezogen (das Rauschen
// laufender Quartale kommt aus dem gauss()-Aufruf, der schon früher für den Umsatz gezogen wurde).
//
// Banken und Versicherungen: statt Umsatz werden Erträge (Zins- und Provisionsüberschuss) bzw. Beitragseinnahmen
// ausgewiesen (revenueKind), Margen entsprechend.
import { SECTORS, TREND_GDP } from './world.js';
import { profileKeyOf } from './credit.js';
import { clamp } from './util.js';

/** Version der Umsatzableitung in fund.revV (Spielstände mit älterer Ableitung werden beim Laden einmal umgerechnet) */
export const REV_VERSION = 2;

/** Grundmarge (Gewinn / Umsatz) je Bilanzprofil (credit.js) */
export const MARGIN_BY_PROFILE = {
  software: 0.22, chips: 0.16, utility: 0.085, hydrogen: 0.04, auto: 0.06, supplier: 0.045, emobility: 0.03,
  bank: 0.24, insurer: 0.07, fintech: 0.2, regionalbank: 0.22,
  pharma: 0.19, generics: 0.12, biotech: 0.12, medtech: 0.14, clinic: 0.05,
  retail: 0.03, brewery: 0.11, steel: 0.045, construction: 0.045, machinery: 0.08, defense: 0.1, space: 0.07,
  telecom: 0.1, reit: 0.3, logistics: 0.04, chemicals: 0.07, media: 0.1,
};
/**
 * Grundmarge einzelner Firmen, wo die des Geschäftsmodells nicht zum Gewinn passt: Radler Mobility verdient mit Marke und
 * Flotten deutlich mehr als ein reiner Ladenetz-Betreiber – sonst stünden über 10 Mrd. € Umsatz bei einem E-Bike-Hersteller.
 */
export const MARGIN_BY_SYMBOL = { RADL: 0.09 };
/** Rückfall je Branche (unbekanntes Profil) */
const MARGIN_BY_SECTOR = {
  tech: 0.17, energy: 0.08, auto: 0.06, banks: 0.24, pharma: 0.18, consumer: 0.05, industry: 0.08, defense: 0.1,
  realestate: 0.3, utilities: 0.085, telecom: 0.1, logistics: 0.04, media: 0.1, materials: 0.07, health: 0.08,
};
const FIRM_SD = 0.16;      // feste Abweichung je Firma (log., gleichverteilt ±)
const SEASON_AMP = 0.035;  // Jahreszeiten-Zyklus (relativ)
const NOISE_SD = 0.035;    // Rauschen je Quartal (relativ)

/** Zahl in [0, 1) aus einem Text (FNV-1a), für feste Eigenschaften je Firma */
export function hashUnit(str) {
  let h = 0x811c9dc5;
  for (const ch of String(str)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}
/** annähernd normalverteilte, feste Zahl (Mittel 0, Streuung 1) aus einem Text – ohne Math.random */
export function hashGauss(str) {
  let a = 0;
  for (let i = 0; i < 4; i++) a += hashUnit(`${str}#${i}`);
  return (a - 2) * Math.sqrt(3);
}

const profileKey = (s) => { try { return profileKeyOf(s); } catch { return null; } };

/** Art der Umsatzgröße: 'umsatz' | 'ertraege' (Banken, Zahlungsdienste) | 'beitraege' (Versicherungen) */
export function revenueKind(s) {
  const k = profileKey(s);
  if (k === 'insurer') return 'beitraege';
  if (k === 'bank' || k === 'regionalbank' || k === 'fintech') return 'ertraege';
  return 'umsatz';
}
export const REVENUE_LABEL = { umsatz: 'Umsatz', ertraege: 'Erträge', beitraege: 'Beitragseinnahmen' };

/** Grundmarge der Firma: Geschäftsmodell × feste Abweichung je Firma */
export function baseMargin(s, opt = {}) {
  const k = profileKey(s);
  const m = (opt.model ? null : MARGIN_BY_SYMBOL[s.symbol]) ?? MARGIN_BY_PROFILE[k] ?? MARGIN_BY_SECTOR[s.sector] ?? 0.08;
  return m * Math.exp(FIRM_SD * (2 * hashUnit(`marge|${s.symbol}`) - 1));
}

/** Quartal 1–4 aus der Bezeichnung („Q3/2“, „Q-2“ → rückwärts) */
function quarterNo(label) {
  const m = /^Q([1-4])\//.exec(String(label ?? ''));
  if (m) return Number(m[1]);
  const v = /^Q-(\d+)/.exec(String(label ?? ''));
  return v ? (((4 - Number(v[1])) % 4) + 4) % 4 + 1 : 1;
}

/** Konjunktur- und Energieteil der Marge (log.), aus der Makrolage beim Bericht */
export function cycleLog(s, macro) {
  if (!macro) return 0;
  const sec = SECTORS[s.sector] ?? {};
  const ext = macro.ext ?? {};
  const energy = 1.2 * ((sec.oil ?? 0) * (ext.oil ?? 0) + (s.gasSens ?? sec.gas ?? 0) * (ext.gas ?? 0));
  const gdp = 0.04 * (sec.gdpSens ?? 1) * ((macro.gdp ?? TREND_GDP) - TREND_GDP);
  return clamp(energy + gdp, -0.4, 0.4);
}

/**
 * Marge eines Quartals. noise: Rauschen (Streuung 1; null = fest aus Kürzel und Quartal), macro: Makrolage (nur für
 * laufende Quartale – bei älteren ist sie nicht mehr bekannt).
 */
export function quarterMargin(s, label, { noise = null, macro = null } = {}) {
  const z = Number.isFinite(noise) ? clamp(noise, -3, 3) : hashGauss(`marge|${s.symbol}|${label}`);
  const phase = hashUnit(`saison|${s.symbol}`) * 4;
  const season = SEASON_AMP * Math.sin((2 * Math.PI * (quarterNo(label) + phase)) / 4);
  return clamp(baseMargin(s) * Math.exp(season + NOISE_SD * z + cycleLog(s, macro)), 0.01, 0.6);
}

/**
 * Umsatz (Mio. €, eine Nachkommastelle) aus dem erwarteten Gewinn je Aktie des Quartals (ref) und der Marge. Ohne positive Erwartung
 * (z. B. Verlustquartale alter Spielstände) dient der Betrag des Gewinns als Maßstab; null, wenn beides fehlt.
 */
export function deriveRevenue(s, ref, eps, label, opt = {}) {
  const base = ref > 0 ? ref : Math.abs(eps ?? 0);
  if (!(base > 0) || !(s.shares > 0)) return null;
  // auf 0,1 Mio. € (früher volle Mio. – kleine Firmen zeigten dann 0 oder springende Umsätze)
  return Math.round((base * s.shares) / quarterMargin(s, label, opt) / 1e5) / 10;
}

/**
 * Spielstand aus älterer Version: Umsätze der gespeicherten Quartale (und der Bilanzhistorie) einmal neu ableiten.
 * Deterministisch (nur Kürzel, Bezeichnung, Erwartung, Gewinn) – Gewinn und Kurs bleiben unberührt.
 */
export function upgradeRevenue(s) {
  const f = s?.fund;
  if (!f) return false;
  if (f.revV >= REV_VERSION) return ownMargin(s);
  const byDay = new Map();
  for (const q of f.quarters ?? []) {
    const r = deriveRevenue(s, q.est, q.eps, q.label);
    if (r === null) continue;
    q.revenue = r;
    if (q.day > 0) byDay.set(q.day, r);
  }
  for (const h of f.bsHist ?? []) if (byDay.has(h.day) && Number.isFinite(h.revenue)) h.revenue = byDay.get(h.day);
  f.revV = REV_VERSION;
  if (MARGIN_BY_SYMBOL[s.symbol]) f.revM = MARGIN_BY_SYMBOL[s.symbol];
  return true;
}

/** eigene Marge einer Firma nachträglich eingeführt: gespeicherte Umsätze einmal im Verhältnis der Margen umrechnen */
function ownMargin(s) {
  const f = s.fund, m = MARGIN_BY_SYMBOL[s.symbol];
  if (!m || f.revM === m) return false;
  const k = baseMargin(s, { model: true }) / baseMargin(s);
  for (const x of [...(f.quarters ?? []), ...(f.bsHist ?? [])]) if (Number.isFinite(x.revenue)) x.revenue = Math.round(x.revenue * k * 10) / 10;
  f.revM = m;
  return true;
}
