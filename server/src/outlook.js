// Branchenausblick: erwartetes Wachstum je Branche gegenüber ihrem Normalwachstum (in Prozentpunkten).
//
// Bausteine (aus öffentlichen Daten): Konjunktur (veröffentlichtes BIP-Wachstum × Konjunkturbeta der Branche), Inflation
// (Preissetzungsmacht minus Kostenanteil), Zinsen (Nachfrage zinsabhängiger Branchen: Bau, Versorger, Autokredite …),
// Branchenstimmung (geglättete sectorMood aus Nachrichten, Daten und Lieferketten), dazu Öl, Gas, Dollar und Politik.
//
// Eingepreist über den Ausblick werden nur Konjunktur, Inflation, Zinsnachfrage und Stimmung (höchstens ±4 Pp. → ±4 % Wert).
// Öl, Gas, Dollar und Gesetze stecken schon über die Gewinnschätzungen im inneren Wert (fundamentals.js) – sie werden im
// Ausblick nur angezeigt, damit nichts doppelt zählt. Die rohe sectorMood wirkt weiter wie bisher (Drift, Quartalszahlen);
// der Ausblick nutzt ihren gleitenden Mittelwert, damit nicht jede Schlagzeile den Ausblick dreht.
import { SECTORS, TREND_GDP, INFL_TARGET, NEUTRAL_RATE } from './world.js';
import { clamp } from './util.js';

/** Nachfragewirkung je Prozentpunkt Zins über neutral (Pp. Wachstum) – zinsabhängige Branchen reagieren stärker */
export const RATE_DEMAND = {
  tech: -0.3, energy: -0.45, auto: -0.5, banks: 0.3, pharma: 0, consumer: -0.3, industry: -0.65, defense: 0,
  realestate: -0.9, utilities: -0.35, telecom: -0.2, logistics: -0.3, media: -0.2, materials: -0.4, health: -0.1,
};
const RATE_WHY = {
  energy: 'Versorger investieren auf Kredit', industry: 'Bau und Investitionen hängen an Krediten', auto: 'Autokäufe auf Kredit',
  consumer: 'Konsumkredite', tech: 'Wachstum auf Pump wird teurer', banks: 'Zinsmarge',
  realestate: 'Hauskäufe und Neubau hängen an den Bauzinsen', utilities: 'Netze und Kraftwerke auf Kredit', materials: 'Bau und Industrie als Abnehmer',
};
export const OUTLOOK_PRICE = 0.01;       // Wertwirkung je Pp. eingepreistem Ausblick (log.)
const PRICED_CAP = 4, TOTAL_CAP = 6;
// Die Konjunktur wirkt schon über Quartalszahlen und Prognosen auf den Gewinn – im Ausblick zählt sie nur zur Hälfte
const GDP_PRICED = 0.5;

/** Geglättete Branchenstimmung fortschreiben (einmal je Handelstag) */
export function stepMoodAvg(m) {
  const avg = (m.moodAvg ??= { ...m.sectorMood });
  for (const k of Object.keys(SECTORS)) avg[k] = 0.85 * (avg[k] ?? 0) + 0.15 * (m.sectorMood[k] ?? 0);
  return avg;
}

/**
 * Ausblick aller Branchen. ext: Öl/Gas/Dollar (log. Abweichungen), rateEff: Leitzins inkl. erwarteter Änderung,
 * policy: {Branche: log. Wirkung erwarteter/neuer Gesetze}, normal: {Branche: Normalwachstum p. a.}
 */
export function computeOutlook({ macro, rateEff, ext = {}, policy = {}, normal = {} }) {
  const pub = macro.published ?? macro;
  const mood = macro.moodAvg ?? macro.sectorMood ?? {};
  const out = {};
  for (const [k, sec] of Object.entries(SECTORS)) {
    const parts = [
      { key: 'gdp', label: 'Konjunktur', pp: sec.gdpSens * ((pub.gdp ?? TREND_GDP) - TREND_GDP), priced: true, w: GDP_PRICED },
      { key: 'infl', label: 'Inflation', pp: (sec.pricing - sec.cost) * ((pub.inflation ?? INFL_TARGET) - INFL_TARGET) * 0.6, priced: true },
      { key: 'rate', label: `Zinsen${RATE_WHY[k] ? ` (${RATE_WHY[k]})` : ''}`, pp: (RATE_DEMAND[k] ?? 0) * (rateEff - NEUTRAL_RATE), priced: true },
      { key: 'mood', label: 'Branchenstimmung', pp: 2.5 * (mood[k] ?? 0), priced: true },
      { key: 'oil', label: 'Ölpreis', pp: 10 * (sec.oil ?? 0) * (ext.oil ?? 0) },
      { key: 'gas', label: 'Gaspreis', pp: 10 * (sec.gas ?? 0) * (ext.gas ?? 0) },
      { key: 'fx', label: 'Dollar', pp: 10 * (sec.fx ?? 0) * (ext.usd ?? 0) },
      { key: 'policy', label: 'Politik', pp: 20 * (policy[k] ?? 0) },
    ];
    const priced = clamp(parts.filter((p) => p.priced).reduce((a, p) => a + p.pp * (p.w ?? 1), 0), -PRICED_CAP, PRICED_CAP);
    const total = clamp(parts.reduce((a, p) => a + p.pp, 0), -TOTAL_CAP, TOTAL_CAP);
    const reasons = parts.filter((p) => Math.abs(p.pp) >= 0.15).sort((a, b) => Math.abs(b.pp) - Math.abs(a.pp)).slice(0, 3)
      .map((p) => ({ label: p.label, pp: Math.round(p.pp * 100) / 100, priced: !!p.priced }));
    out[k] = { sector: k, name: sec.name, normal: normal[k] ?? 0.03, total, priced, factor: Math.exp(OUTLOOK_PRICE * priced), reasons };
  }
  return out;
}

/** Kurzurteil für die Anzeige */
export function outlookWord(pp) {
  return pp >= 1.5 ? 'deutlich besser' : pp >= 0.4 ? 'besser' : pp <= -1.5 ? 'deutlich schwächer' : pp <= -0.4 ? 'schwächer' : 'normal';
}
