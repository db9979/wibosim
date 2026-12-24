// Wertungsrendite (risikobereinigte Saisonwertung): Rendite minus Schwankungsabzug.
//
//   Schwankung   = Wurzel aus der Summe der quadrierten Tagesveränderungen des Depots (Handelsschluss zu
//                  Handelsschluss, dazu der laufende Tag), in Prozent
//   Freibetrag   = freie Tagesschwankung × Wurzel(Zahl der Tage, mindestens 20) – so viel schwankt ein Aktiendepot;
//                  die Untergrenze von 20 Tagen verhindert, dass zu Saisonbeginn schon ein einzelner guter Tag Abzug kostet
//   Abzug        = Faktor × max(0, Schwankung − Freibetrag), in Prozentpunkten
//   Wertung      = Rendite − Abzug
//
// Warum so: Die Rendite wächst mit der Zahl der Tage, der Abzug nur mit ihrer Wurzel – über eine Saison setzt sich also
// Können (beständiger Vorsprung) gegen Glück (hohe Streuung) durch. Ein einzelner großer Tag wird fast ganz abgezogen
// (Schwankung ≈ |Tagesveränderung|), ein Lotterieschein bringt in der Wertung deshalb kaum etwas. Wer im Rahmen eines
// gestreuten Depots schwankt, zahlt nichts: Unter Normalbedingungen ist die Wertung dann gleich der Rendite.
// Robust bei wenigen Daten: Die Summe braucht keine Mindestzahl an Tagen (0 Tage → kein Abzug), keinen Mittelwert und
// keine geschätzte Standardabweichung; der Freibetrag gilt von Anfang an wie für 20 Handelstage.

/** Voreinstellungen (settings.js scoreRiskK, scoreFreeVol) */
export const RISK_DEFAULTS = { k: 3, freeDaily: 0.0125, minDays: 20 };
/** Voreinstellungen bis 0.258: Eine Saison, die damit begonnen hat, endet auch damit (progress.js risk2On) */
export const RISK_OLD = { k: 2, freeDaily: 0.02 };

/** Einstellungen aus der Konfiguration (scoreFreeVol in Prozent je Handelstag) */
export function riskParams(cfg = {}) {
  const k = Number(cfg.scoreRiskK), f = Number(cfg.scoreFreeVol);
  return { k: Number.isFinite(k) && k >= 0 ? k : RISK_DEFAULTS.k, freeDaily: Number.isFinite(f) && f >= 0 ? f / 100 : RISK_DEFAULTS.freeDaily };
}
/** Einstellungen der laufenden Saison: Vor der Umstellung (neu: false) gelten statt der neuen Voreinstellungen noch die alten; eigene Werte der Spielleitung bleiben */
export function riskParamsFor(cfg, neu) {
  const p = riskParams(cfg);
  if (neu) return p;
  return { k: p.k === RISK_DEFAULTS.k ? RISK_OLD.k : p.k, freeDaily: p.freeDaily === RISK_DEFAULTS.freeDaily ? RISK_OLD.freeDaily : p.freeDaily };
}

/**
 * Wertungsrendite aus der Werte-Reihe einer Saison (rein, testbar).
 * @param {number[]} closes Depotwerte zu den Handelsschlüssen der Saison (aufsteigend), ggf. mit dem aktuellen Wert am Ende
 * @param {{startCash: number, k?: number, freeDaily?: number, minDays?: number}} o
 * @returns {{returnPct: number, volPct: number, freePct: number, penaltyPct: number, scorePct: number, days: number}}
 */
export function riskScore(closes, { startCash, k = RISK_DEFAULTS.k, freeDaily = RISK_DEFAULTS.freeDaily, minDays = RISK_DEFAULTS.minDays } = {}) {
  const start = Number(startCash) > 0 ? Number(startCash) : 1;
  const vals = (closes ?? []).filter((v) => Number.isFinite(v) && v >= 0);
  let prev = start, ss = 0, days = 0;
  for (const v of vals) {
    if (prev > 0) { const r = v / prev - 1; ss += r * r; days++; }
    prev = v;
  }
  const last = vals.length ? vals.at(-1) : start;
  const returnPct = (last / start - 1) * 100;
  const volPct = Math.sqrt(ss) * 100;
  const freePct = freeDaily * Math.sqrt(Math.max(days, minDays)) * 100;
  const penaltyPct = k * Math.max(0, volPct - freePct);
  return { returnPct, volPct, freePct, penaltyPct, scorePct: returnPct - penaltyPct, days };
}

/** Werte-Reihe eines Spielers: Schlüsse der Saison (p.eqHist) und der aktuelle Depotwert, wenn er sich davon unterscheidet */
export function seriesOf(p, equityNow) {
  const h = (p.eqHist ?? []).filter((v) => Number.isFinite(v));
  if (Number.isFinite(equityNow) && (!h.length || Math.abs(equityNow / Math.max(1e-9, h.at(-1)) - 1) > 1e-6)) return [...h, equityNow];
  return h;
}

/** Mittlere Wertungsrendite der letzten (bis zu) acht gewerteten Saisons – über mehrere Saisons gleicht sich Glück aus (null unter zwei Saisons) */
export function avgScore(seasons) {
  const list = (seasons ?? []).filter((s) => s.n && s.rank && Number.isFinite(s.scorePct)).slice(-8);
  return list.length >= 2 ? { n: list.length, pct: Math.round((list.reduce((a, s) => a + s.scorePct, 0) / list.length) * 100) / 100, plus: list.filter((s) => s.scorePct > (Number.isFinite(s.indexPct) ? s.indexPct : 0)).length } : null;
}
