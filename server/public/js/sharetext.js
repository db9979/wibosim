// Textumbruch für gezeichnete Karten (Canvas): reine Funktionen ohne DOM, damit sie auch ohne Browser prüfbar sind.

/**
 * Erzähltext für die Teilen-Karte: in Zeilen umbrechen (Breite per measure), höchstens maxLines Zeilen.
 * Gekürzt wird möglichst am Satzende; sonst endet die letzte Zeile mit „…“.
 * @param {string} text @param {(s: string) => number} measure @param {number} maxW @param {number} maxLines
 * @returns {string[]}
 */
export function storyLines(text, measure, maxW, maxLines) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let cur = '', i = 0, end = -1;   // end: Index der Zeile/Länge, an der zuletzt ein Satz endete
  for (; i < words.length; i++) {
    const w = words[i];
    const t = cur ? `${cur} ${w}` : w;
    if (measure(t) <= maxW || !cur) { cur = t; } else {
      lines.push(cur); cur = w;
      if (lines.length === maxLines) break;
    }
    if (/[.!?…][“”"')]?$/.test(w)) end = { n: lines.length, len: cur.length };
  }
  if (lines.length < maxLines && cur) { lines.push(cur); cur = ''; }
  const full = i >= words.length && !cur;
  if (full) return lines.map((l) => fit(l, measure, maxW));
  // gekürzt: am letzten Satzende abschneiden, wenn dabei mindestens die Hälfte der Zeilen bleibt
  if (end !== -1 && end.n >= Math.ceil(maxLines / 2) - 1 && end.n < lines.length) {
    const out = lines.slice(0, end.n + 1);
    out[end.n] = out[end.n].slice(0, end.len);
    if (out.length >= Math.ceil(maxLines / 2)) return out.map((l) => fit(l, measure, maxW));
  }
  const out = lines.slice(0, maxLines);
  let last = out[out.length - 1];
  while (last.length > 1 && measure(`${last} …`) > maxW) last = last.replace(/\s*\S+$/, '') || last.slice(0, -1);
  out[out.length - 1] = `${last.replace(/[\s,;:–-]+$/, '')} …`;
  return out.map((l) => fit(l, measure, maxW));
}
const fit = (l, measure, maxW) => { let t = l; while (t.length > 1 && measure(t) > maxW) t = `${t.slice(0, -2)}…`; return t; };
