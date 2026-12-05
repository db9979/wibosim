// Bonitätsnoten für Unternehmen (reine Tabellen und Hilfsfunktionen, ohne Spielzustand).
// Skala wie bei Ratingagenturen üblich: AAA (beste) … C, dazu D für „ausgefallen“. Ab BB+ abwärts gilt eine Note als
// „spekulativ“ (Hochzins); die Grenze zwischen BBB− und BB+ ist für viele Anleger eine harte Schwelle.

export const RATINGS = ['AAA', 'AA+', 'AA', 'AA-', 'A+', 'A', 'A-', 'BBB+', 'BBB', 'BBB-', 'BB+', 'BB', 'BB-', 'B+', 'B', 'B-', 'CCC+', 'CCC', 'CCC-', 'CC', 'C', 'D'];
export const N_BBB_MINUS = 9;           // letzte Note „Investment Grade“
export const N_CCC = 16;                // ab hier: akute Ausfallgefahr
export const N_C = 20;
export const N_D = 21;

/** Note → Index (0 = AAA … 21 = D); unbekannt → BBB */
export const notchOf = (r) => { const i = RATINGS.indexOf(r); return i < 0 ? 8 : i; };
export const ratingOf = (n) => RATINGS[Math.max(0, Math.min(N_D, Math.round(n)))];
export const isHighYield = (n) => n > N_BBB_MINUS;

// Risikoaufschlag ggü. Staatsanleihen gleicher Laufzeit in Basispunkten je Note (AAA … C)
const SPREAD_BP = [35, 45, 55, 65, 80, 95, 110, 140, 170, 210, 280, 340, 410, 500, 600, 720, 900, 1150, 1450, 1900, 2500];
/** Risikoaufschlag in Prozentpunkten (stetig zwischen den Noten) */
export function spreadPp(n) {
  const x = Math.max(0, Math.min(N_C, n));
  const lo = Math.floor(x), hi = Math.min(N_C, lo + 1), w = x - lo;
  return (SPREAD_BP[lo] * (1 - w) + SPREAD_BP[hi] * w) / 100;
}

// Bewertungsabschlag der Aktie (log.) je Note: Investment Grade kaum, darunter wachsend (Kapitalkosten, Ausfallrisiko,
// Anleger, die keine Hochzinswerte halten dürfen)
const EQ_PEN = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.015, 0.025, 0.035, 0.05, 0.07, 0.095, 0.13, 0.17, 0.22, 0.3, 0.4];
export function equityPenalty(n) { return EQ_PEN[Math.max(0, Math.min(N_C, Math.round(n)))]; }

// Ausfallwahrscheinlichkeit je Quartal (Ratingüberprüfung zu den Zahlen) für die Noten BB+ … C, in ruhiger Konjunktur.
// Etwa die Ausfallquoten der Agenturen in schwächeren Jahren (je Jahr: BB 1 %, B+ 4 %, B 7 %, B− 11 %, CCC 25 %, C 75 %).
// Früher erst ab CCC+ – dorthin kam kaum eine Firma, Insolvenzen gab es praktisch nie (docs/BALANCING.md, Abschnitt 15).
const PD_Q = { 10: 0.0015, 11: 0.0025, 12: 0.005, 13: 0.01, 14: 0.018, 15: 0.03, 16: 0.04, 17: 0.07, 18: 0.1, 19: 0.18, 20: 0.3 };
export function defaultProbQ(n) { return PD_Q[Math.round(n)] ?? 0; }

/** Staatsrating (AAA, AA, A, BBB, BB, B) → Notenindex der Unternehmensskala */
export const SOV_NOTCH = { AAA: 0, AA: 2, A: 5, BBB: 8, BB: 11, B: 14 };

export const OUTLOOK_LABEL = { positiv: 'positiv', stabil: 'stabil', negativ: 'negativ' };
