// Sprachprüfung für Texte des Sprachmodells: typische, eindeutig falsche Wendungen, die kleine Modelle auf Deutsch
// produzieren (erfundene Adjektive, abgeschnittene Wörter). Trifft ein Muster, wird die Antwort verworfen und die
// regelbasierte Vorlage bleibt stehen (llmhub.js: askText, rivalmind.js: Sprüche der Rivalen).
//
// Bewusst kurz und streng: Jedes Muster muss im normalen Deutsch praktisch ausgeschlossen sein, damit keine
// brauchbaren Antworten verloren gehen.

const SLIPS = [
  // „reserves Kapital“, „reserver Geld“: kein deutsches Adjektiv (gemeint: Reserve, zurückgehaltenes Kapital)
  [/\breserve[rs]?\s+(?:Kapital|Geld|Bargeld|Polster|Mittel|Cash)\b/, 'erfundenes Adjektiv'],
  // „Schönes Du, gerne wieder!“: „Du“ als Nomen nach einem Adjektiv auf -es, direkt vor einem Satzzeichen –
  // abgeschnittenes Wort (Duell). „Wenn Du …“ oder „aber Du solltest“ treffen nicht.
  [/(?<!\p{L})\p{Lu}\p{Ll}+es\s+Du(?=[,.!?;:])/u, 'abgeschnittenes Wort'],
  // Wortstummel mit Bindestrich am Satzende („im Depot-.“)
  [/\p{L}-[.!?](?:\s|$)/u, 'abgebrochenes Wort'],
];

/**
 * Sprachfehler im Text finden.
 * @param {string} t
 * @returns {{why: string, hit: string}|null}
 */
export function textSlip(t) {
  const s = String(t ?? '');
  for (const [re, why] of SLIPS) {
    const m = s.match(re);
    if (m) return { why, hit: m[0].trim().slice(0, 40) };
  }
  return null;
}
