// Soll-Werte für das Balancing – EINE Quelle für Diagnose-Export (diagnose.js), Prüfbericht (diagreport.js,
// scripts/diagnose.mjs) und Kurzfassung. Herkunft der Zahlen: docs/BALANCING.md (Abschnitte 1, 10, 22 und die Messreihen im
// Echtzeit-Kalender). Wer dort ein Ziel ändert, ändert es hier – Export und Prüfbericht ziehen mit.
//
// Jeder Eintrag: ok = grüner Bereich [von, bis], warn = gelber Bereich (außerhalb: rot). null = offen.

export const BALANCE_TARGETS = {
  volRatio: {
    label: 'Aktien: Ist-Vola ÷ Ziel-Vola (Median)', unit: '×', ok: [0.8, 1.7], warn: [0.6, 2.5],
    why: 'gewollt 1,3–2 × Ziel wegen Zahlentagen, Sprüngen und Nachrichten; 5–10 × wäre ein Aufschaukeln (BALANCING.md 1, 22: echter Takt 1,16)',
  },
  indexSeasonPct: {
    label: 'WIBO-10: Saisonrendite', unit: '%', ok: [3, 8], warn: [-6, 15],
    why: 'Ziel 3–8 % je Saison (Index wächst 9–13 % je Spieljahr, eine Saison ist ein Viertel davon; BALANCING.md 22)',
  },
  indexDaySdPct: {
    label: 'WIBO-10: Tagesschwankung (SD)', unit: '%', ok: [0.4, 1.3], warn: [0.2, 2.0],
    why: 'gemessen 0,9 % im echten Takt (BALANCING.md 22)',
  },
  defaultsPerYear: {
    label: 'Firmenausfälle je Spieljahr', unit: 'je Jahr', ok: [0, 0.8], warn: [0, 1.5],
    why: '≈ 0,3 im Hybrid, 0,4–0,6 im Zeitraffer; Ziel < 1 je Spieljahr (BALANCING.md 10, 22)',
  },
  haltsPerDay: {
    label: 'Volatilitätsunterbrechungen je Handelstag', unit: 'je Tag', ok: [0, 1.5], warn: [0, 4],
    why: 'gemessen 8,8 je 15 Handelstage ≈ 0,6 je Tag (BALANCING.md 22)',
  },
  firmDecisionsPerSeason: {
    label: 'Spielerfirmen: Anlässe zum Entscheiden je Firma und Saison', unit: 'je Saison', ok: [1, 3], warn: [0.5, 5],
    why: 'Firmen-Takt: 1,5–1,9 Anlässe (Projektentscheidungen, Zwischenberichte, Krisen) neben den Quartalszahlen (BALANCING.md 22)',
  },
  firmCrisesPerSeason: {
    label: 'Spielerfirmen: Krisen je Firma und Saison', unit: 'je Saison', ok: [0.4, 1.4], warn: [0.1, 2.5],
    why: 'Krisentakt höchstens 42 Handelstage, gemessen 0,86 je Firma und Saison (BALANCING.md 22)',
  },
  careerPointsSeason: {
    label: 'Karrierepunkte je Saison (Median aktiver Spieler)', unit: 'Punkte', ok: [20, 110], warn: [5, 150],
    why: 'gute Saison 60–90 Punkte, Deckel 150 (BALANCING.md 22, Karrierepunkte)',
  },
  llmFallbackPct: {
    label: 'KI-Rückfälle auf Regelwerk/Vorlage', unit: '%', ok: [0, 20], warn: [0, 50],
    why: 'Rückfälle sind erlaubt, gehäuft deuten sie auf ein überlastetes oder falsch eingestelltes Modell',
  },
  tickMsMean: {
    label: 'Spieltakt: mittlere Dauer', unit: 'ms', ok: [0, 120], warn: [0, 600],
    why: 'Pi 4: p99 ≈ 20–35 ms erwartet (BALANCING.md 4.5); Ausfall-Meldung ab 2500 ms',
  },
  playerTop1Share: {
    label: 'Handelsanteil der Spieler am Umsatz (Median je Wert)', unit: '%', ok: [0, 35], warn: [0, 60],
    why: 'Spieler sollen Kurse bewegen dürfen, aber nicht den Markt dominieren (Kursursachen: Orderfluss)',
  },
  newsMoveShare: {
    label: 'Anteil der Kursbewegung durch Nachrichten', unit: '%', ok: [3, 35], warn: [0, 55],
    why: 'Wirkungsbudget: mehr Quellen ≠ mehr Ausschläge (BALANCING.md 11)',
  },
};

/** Ampel für einen Wert: 'gruen' | 'gelb' | 'rot' | 'offen' (kein Wert) */
export function rate(key, v) {
  const t = BALANCE_TARGETS[key];
  if (!t || v === null || v === undefined || !Number.isFinite(v)) return 'offen';
  if (v >= t.ok[0] && v <= t.ok[1]) return 'gruen';
  if (v >= t.warn[0] && v <= t.warn[1]) return 'gelb';
  return 'rot';
}

/** Tabelle für den Export (ohne Funktionen) */
export const targetsTable = () => Object.fromEntries(Object.entries(BALANCE_TARGETS).map(([k, t]) => [k, { ...t }]));
