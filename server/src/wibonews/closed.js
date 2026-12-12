// Meldungen bei geschlossener Börse: Solange in Wiborien nicht gehandelt wird (Phase „closed“ oder Vorbörse), darf keine
// Meldung so klingen, als bewegten sich die Kurse an der Börse Wiborien gerade („Börse reagiert positiv“, „Bankaktien
// gefragt“, „Anleger greifen zu“). Die Wirkung einer Nachricht zeigt sich dann erst zum nächsten Handelsstart (vorbörsliche
// Indikation und Eröffnungslücke). Stimmungen („Anleger erleichtert“, „rücken in den Blick“) und Erwartungen („dürfte“,
// „könnte“, „hoffen“) bleiben erlaubt.

/** Phasen, in denen an der Börse Wiborien nichts gehandelt wird */
export const CLOSED_PHASES = new Set(['closed', 'preopen']);

/** Börse Wiborien gerade ohne Handel? (g.market.phase; ohne Markt: offen) */
export function marketClosed(g) {
  const ph = g?.market?.phase;
  return typeof ph === 'string' && CLOSED_PHASES.has(ph);
}

// Bezug auf den Handel in Wiborien
const HOME = /Börse Wiborien|Börse in Wiborg|Anleger in Wiborg|Händler in Wiborg|Anleger aus Wiborien|Kurse in Wiborien|Aktien aus Wiborien|Werte aus Wiborien|an der Börse\b|Börsianer/u;
// Wörter, die eine laufende Kursbewegung behaupten
const MOVE = /\b(?:reagiert|reagieren|gefragt|unter Druck|greift|greifen|trennen sich|trennt sich|Auftrieb|legt zu|legen zu|zulegen|steigt|steigen|fällt|fallen|leidet|leiden|stützt|stützen|gibt nach|geben nach|zieht an|ziehen an|Talfahrt|Höhenflug|Kursrutsch|Kurssprung|springt|springen|bricht ein|brechen ein|klettert|klettern|sackt|sacken|rutscht|rutschen|verliert|verlieren|gewinnt|gewinnen|im Plus|im Minus|erholt sich|erholen sich|schließt|schließen|eröffnet|eröffnen)\b/u;
// Erwartung statt Behauptung
const MODAL = /\b(?:dürfte|dürften|könnte|könnten|wohl|hoffen|hofft|fürchten|fürchtet|rechnen|rechnet|erwarten|erwartet|fragen sich|fragt sich|zum Handelsstart|zum Wochenstart|zur Eröffnung|am Montag|kommende Woche|nächste Woche|gewöhnlich|sobald)\b/u;

/** behauptet der Satz eine laufende Kursbewegung an der Börse Wiborien? */
export function liveClaim(s) {
  const t = String(s ?? '');
  return HOME.test(t) && MOVE.test(t) && !MODAL.test(t);
}

/** Satz in eine Erwartung umformen (bekannte Muster) oder null */
function toExpectation(s) {
  let m = s.match(/^An der Börse Wiborien geraten (.+?) unter Druck\.$/u);
  if (m) return `Zum nächsten Handelsstart dürften an der Börse Wiborien ${m[1]} unter Druck geraten.`;
  m = s.match(/^(.+?) an der Börse Wiborien geraten unter Druck\.$/u);
  if (m) return `${m[1]} an der Börse Wiborien dürften zum nächsten Handelsstart unter Druck geraten.`;
  m = s.match(/^An der Börse Wiborien leiden (\S+(?: \S+){0,4}?)\.$/u);
  if (m && !m[1].includes(',')) return `Zum nächsten Handelsstart dürften an der Börse Wiborien ${m[1]} leiden.`;
  m = s.match(/^An der Börse Wiborien stützt das (.+?)\.$/u);
  if (m) return `Zum nächsten Handelsstart dürfte das an der Börse Wiborien ${m[1]} stützen.`;
  return null;
}

export const CLOSED_NOTE = 'Die Börse Wiborien ist gerade geschlossen; die Wirkung zeigt sich erst zum nächsten Handelsstart.';

/**
 * Meldungstext für geschlossene Börse: Sätze mit laufender Kursbewegung werden zur Erwartung umgeformt oder (einmal) durch
 * den Hinweis auf den nächsten Handelsstart ersetzt, weitere solche Sätze entfallen. Unveränderter Text bleibt, wie er ist.
 */
export function closedText(text) {
  const t = String(text ?? '').trim();
  if (!t) return t;
  const parts = t.match(/[^.!?]+[.!?]+/gu) ?? [t];
  let noted = false;
  const out = [];
  for (const raw of parts) {
    const s = raw.trim();
    if (!liveClaim(s)) { out.push(s); continue; }
    const e = toExpectation(s);
    if (e) out.push(e);
    else if (!noted) { out.push(CLOSED_NOTE); noted = true; }
  }
  return out.join(' ');
}
