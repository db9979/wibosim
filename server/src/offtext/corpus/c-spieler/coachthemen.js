// Gebiet C – Börsencoach: Themen einer freien Frage zum eigenen Depot erkennen (ohne Sprachmodell).
//
// Normalisierung: Kleinbuchstaben, Umlaute als ae/oe/ue (so treffen „Gebühren“ und „Gebuehren“ dasselbe Muster), ß → ss.
// Je Thema starke Muster (eindeutige Wörter), schwache Muster (allgemeine Wörter wie „Risiko“, „Gewinn“ – zählen nur,
// wenn kein anderes Thema stark trifft) und Stichwörter für Tippfehler (Abstand höchstens 1, ab 9 Buchstaben 2).
// Liefert höchstens zwei Themen in der Reihenfolge, in der sie in der Frage vorkommen.

/** Frage → Vergleichsform */
export function faltung(s) {
  return String(s ?? '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9%€.,?!' -]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Themen: id → {stark, schwach?, kw?} (Muster auf der Vergleichsform) */
export const THEMEN = [
  { id: 'kurs', stark: /(warum|wieso|weshalb|wie kommt|was ist los|was war los).{0,60}(gefallen|gestiegen|faellt|fallt|steigt|fiel|stieg|abgestuerzt|abgeschmiert|eingebrochen|eingeknickt|explodiert|gesprungen|rutscht|abgerutscht|im keller|nach oben|nach unten|so stark|so tief|so hoch|zugelegt|abgesackt|gecrasht|crash)|(gefallen|gestiegen|abgestuerzt|eingebrochen|abgeschmiert).{0,40}(warum|wieso|weshalb)|(kurs|aktie)\w* (im keller|bricht ein|stuerzt|faellt|fallt|steigt|schiesst)|was ist (da |hier )?los|kurssturz|kurssprung|kursrutsch|kursbewegung|kursverlauf erklaer|ursache|grund fuer den (kurs|anstieg|absturz|einbruch)|was bewegt/, kw: ['kurssturz', 'kursbewegung'] },
  { id: 'stopp', stark: /stop|stopp|ausgeloes|ausgelost|trailing|take.?profit|bedingte|absicher|abgesichert|notbremse|verlustbegrenz|reissleine/, kw: ['stoploss', 'absicherung', 'trailing'] },
  { id: 'gebuehren', stark: /gebuehr|gebuhr|gebur|kosten|kostet|entgelt|spesen|\bteuer|provision|spread|maker|taker/, kw: ['gebuehren', 'gebuehr', 'ordergebuehr'] },
  { id: 'hebel', stark: /hebel|turbo|knock|\bko\b|\bko-|options?schein|derivat|zertifikat|\bcall\b|\bput\b|basiswert/, kw: ['hebelprodukt', 'optionsschein', 'zertifikat', 'knockout'] },
  { id: 'short', stark: /short|leerverk|leer verk|rueckruf|eindeck|leihzins|leihgebuehr|wertpapierleihe|auf fallende/, kw: ['leerverkauf', 'leerverkaeufe', 'shorten'] },
  { id: 'margin', stark: /margin|nachschuss|auslastung|kredit|beleih|zwangsglatt|glattgestellt|glattstellung|auf pump|geliehen/, kw: ['margin', 'auslastung', 'nachschuss'] },
  { id: 'klumpen', stark: /klump|streu|verteil|divers|konzentr|branche|sektor|einseitig|alles auf (eine|einen)|zu viel in|alle eier/, schwach: /risiko|riskant|gefaehrlich|sicher genug/, kw: ['klumpenrisiko', 'streuung', 'diversifikation', 'verteilung'] },
  { id: 'journal', stark: /haltedauer|auswertung|verhaltensmuster|uebertrad|overtrad|zu frueh|laufen lass|meine trades|tagebuch|journal|handelsmuster/, kw: ['tagebuch', 'auswertung'] },
  { id: 'dividende', stark: /divid|\bdivi\b|ausschuett|ausschutt|ex.?tag|ex-datum|dividene|divdend|dividned/, kw: ['dividende', 'dividenden', 'ausschuettung'] },
  { id: 'steuer', stark: /steuer|steur|abgeltung|freibetrag|freistell|verlusttopf|finanzamt|versteuer|sparerpausch/, kw: ['steuern', 'steuer', 'freibetrag', 'abgeltungsteuer'] },
  { id: 'fonds', stark: /fonds|\bfond\b|\betfs?\b|indexfond|clanfond|anteilswert|sparplan/, kw: ['fonds', 'indexfonds', 'clanfonds'] },
  { id: 'firma', stark: /(eigene|meine|unsere|meiner|meinem|eigenen) (firma|unternehmen|gruendung|startup|aktiengesellschaft)|gruender|start.?up|firmengruend|boersengang|\bipo\b|firmenwert|firmenanteil|meine ag\b/, kw: ['firmengruendung', 'gruender', 'boersengang'] },
  { id: 'krypto', stark: /krypto|crypto|wibo.?coin|\bwibc\b|\bcoins?\b|bitcoin|token/, kw: ['krypto', 'kryptos', 'wibocoin'] },
  { id: 'abendhandel', stark: /abend|wochenend|nachts|nach boersenschluss|nach handelsschluss|ausserboers|nachboers|vorboers|samstag|sonntag|feiertag|handelszeit|oeffnungszeit|rund um die uhr|wann (kann|darf) ich (handeln|traden)|boerse (zu|geschlossen)/, kw: ['abendhandel', 'wochenende', 'wochenendhandel', 'handelszeiten'] },
  { id: 'battle', stark: /battle|batle|battel|duell|turnier|\belo\b|gegner|herausforder|arena/, kw: ['battle', 'battles', 'turnier', 'turniere', 'herausforderung'] },
  { id: 'rangliste', stark: /rangliste|ranking|\brang\b|\bplatz\b|platzierung|\bliga\b|aufstieg|abstieg|tabelle|wertungsrendite|\bwertung\b|gewertet|bestenliste|\bscore\b/, kw: ['rangliste', 'platzierung', 'wertung'] },
  { id: 'order', stark: /\blimit|market.?order|marktorder|ordertyp|orderart|order.?typ|\bmarket\b|\borders?\b|auftrag|auftraege|ausgefuehrt|ausgefuhrt|teilausf|orderbuch|gueltig bis/, kw: ['limitorder', 'marketorder', 'ordertypen', 'ausgefuehrt'] },
  { id: 'watchlist', stark: /watch.?list|beobachtungsliste|merkliste|kursalarm|\balarm|preisalarm|benachrichtig|beobacht/, kw: ['watchlist', 'kursalarm', 'beobachtungsliste'] },
  { id: 'anleihe', stark: /anleihe|\bbonds?\b|kupon|coupon|rating|bonitaet|bonitat|ausfallrisiko|pleite|insolven|herabgestuft|ratingagentur/, kw: ['anleihe', 'anleihen', 'bonitaet', 'staatsanleihe'] },
  { id: 'hv', stark: /hauptversamm|\bhv\b|stimmrecht|abstimm|tagesordnung|vollmacht|aktionaersversamml|gegenantrag|stimme abgeben|stimmen abgeben/, kw: ['hauptversammlung', 'stimmrecht', 'abstimmung'] },
  { id: 'stufe', stark: /\bstufe|level|\bxp\b|erfahrungspunkt|aufgabe|quest|freischalt|abzeichen|achievement|erfolge\b|erfahrung sammeln/, kw: ['erfahrungspunkte', 'aufgaben', 'tagesaufgaben', 'freischalten'] },
  { id: 'bargeld', stark: /bargeld|\bcash\b|liquid|kaufkraft|investier|unangelegt|rumliegen|herumliegen|auf dem konto|geld uebrig|freies geld|wie viel geld/, kw: ['bargeld', 'liquiditaet', 'investieren'] },
  { id: 'leistung', stark: /rendite|performance|bilanz|trefferquote|abschneid|profit.?faktor/, schwach: /wie steh|wie lauf|wie gut bin|stehe ich|laeuft es|lauft es|wie mache ich mich|wie schlage ich mich|verlust|minus|verlier|verloren|eingebuesst|schlecht|gewinn|\bplus\b|im roten|im gruenen/, kw: ['rendite', 'performance', 'trefferquote'] },
];

/** Levenshtein-Abstand (klein, für Tippfehler) */
function abstand(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/** Trifft ein Wort der Frage ein Stichwort mit Tippfehler? Position des Worts oder -1 */
function tippfehler(worte, kw) {
  for (const { w, at } of worte) {
    if (w.length < 6) continue;
    for (const k of kw) {
      if (k.length < 6) continue;
      const tol = k.length >= 9 ? 2 : 1;
      if (abstand(w, k, tol) <= tol || (w.length > k.length && abstand(w.slice(0, k.length), k, tol) <= Math.min(1, tol))) return at;
    }
  }
  return -1;
}

/**
 * Themen einer Frage (höchstens max, in der Reihenfolge des Vorkommens). Ohne Treffer: [].
 * @param {string} q @param {number} max
 */
export function coachThemen(q, max = 2) {
  const s = faltung(q);
  if (!s) return [];
  const worte = [];
  for (const m of s.matchAll(/[a-z]+/g)) worte.push({ w: m[0], at: m.index });
  const stark = [], schwach = [];
  for (const t of THEMEN) {
    const m = t.stark.exec(s);
    let at = m ? m.index : -1;
    if (at < 0 && t.kw) at = tippfehler(worte, t.kw);
    if (at >= 0) { stark.push({ id: t.id, at }); continue; }
    const w = t.schwach?.exec(s);
    if (w) schwach.push({ id: t.id, at: w.index });
  }
  let hit = stark.length ? stark : schwach;
  // „Warum ist meine Aktie gefallen?“: Kursfrage schlägt die allgemeinen Wörter der übrigen Themen
  if (hit.some((x) => x.id === 'kurs')) hit = hit.filter((x) => x.id === 'kurs' || !['leistung', 'order'].includes(x.id));
  // Stop-Limit, „Order ausgeführt“ beim Stopp: der Stopp ist das Thema
  if (hit.some((x) => x.id === 'stopp') && hit.some((x) => x.id === 'order') && /stop.?limit|stop.?loss|stopp/.test(s) && !/limit.?order|market.?order|ordertyp|orderart/.test(s)) hit = hit.filter((x) => x.id !== 'order');
  // Leerverkauf mit Margin: beides darf bleiben; „Leihzins kostet“ ist kein Gebührenthema
  if (hit.some((x) => x.id === 'short') && /leihzins|leihgebuehr/.test(s)) hit = hit.filter((x) => x.id !== 'gebuehren');
  return [...hit].sort((a, b) => a.at - b.at).slice(0, max).map((x) => x.id);
}

/** Reine Regelfrage ohne Bezug zum eigenen Depot („Was ist ein ETF?“) */
export function regelFrage(q) {
  const s = faltung(q);
  const frage = /^(was (ist|sind|bedeutet|bedeuten|heisst|macht|versteht man)|wie (funktioniert|funktionieren|geht|gehen|berechnet|wird|werden|lange)|erklaer|wofuer|was bringt|was bringen|gibt es|wann (gibt|ist|sind|wird))/.test(s);
  const eigen = /\b(mein|meine|meinen|meinem|meiner|meines|ich|mir|mich|bei mir|unser|unsere)\b/.test(s);
  return frage && !eigen;
}
