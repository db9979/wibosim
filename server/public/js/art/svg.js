// Kleine SVG-Bausteine: kurze Zahlen, Flächen, Linien, Verläufe. Ids tragen den Platzhalter „§“, den scene() ersetzt.

/** Zahl auf eine Nachkommastelle */
export const n = (v) => Math.round(v * 10) / 10;
/** Punktliste [x, y, x, y, …] als Pfad-Koordinaten */
export const pts = (a) => { let s = ''; for (let i = 0; i < a.length; i++) s += (i ? ' ' : '') + n(a[i]); return s; };
export const poly = (a, fill, x = '') => `<path d="M${pts(a)}z" fill="${fill}"${x}/>`;
export const path = (d, fill, x = '') => (d ? `<path d="${d}" fill="${fill}"${x}/>` : '');
export const rect = (x, y, w, h, fill, ex = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, w))}" height="${n(Math.max(0, h))}" fill="${fill}"${ex}/>`;
export const rrect = (x, y, w, h, r, fill, ex = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, w))}" height="${n(Math.max(0, h))}" rx="${n(r)}" fill="${fill}"${ex}/>`;
export const circ = (x, y, r, fill, ex = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(Math.max(0, r))}" fill="${fill}"${ex}/>`;
export const ell = (x, y, rx, ry, fill, ex = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(Math.max(0, rx))}" ry="${n(Math.max(0, ry))}" fill="${fill}"${ex}/>`;
export const line = (x1, y1, x2, y2, stroke, w = 1, ex = '') => `<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" stroke="${stroke}" stroke-width="${n(w)}"${ex}/>`;
/** offene Linie durch Punkte */
export const pline = (a, stroke, w = 1, ex = '') => `<path d="M${pts(a)}" fill="none" stroke="${stroke}" stroke-width="${n(w)}"${ex}/>`;
export const g = (inner, attrs = '') => (inner ? `<g${attrs ? ` ${attrs}` : ''}>${inner}</g>` : '');
export const op = (o) => ` opacity="${n(o * 100) / 100}"`;
/** kleines Rechteck als Pfadstück (für viele Fenster in einem Pfad) */
export const box = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;

/** kurze Zahl für Attribute: 0.5 → .5 */
const sn = (v) => String(v).replace(/^(-?)0\./, '$1.');
const stopsOf = (stops) => stops.map(([o, col, a]) => `<stop offset="${sn(o)}" stop-color="${col}"${a != null && a < 1 ? ` stop-opacity="${sn(n(a * 100) / 100)}"` : ''}/>`).join('');
/** Verlauf anlegen; gibt die Füllung url(#…) zurück. stops: [[offset, farbe, deckkraft?], …]. Nur Abweichungen von
 * den Standardwerten (x1 = y1 = y2 = 0, x2 = 1) werden geschrieben. */
// gleiche Verläufe und Muster werden je Bild nur einmal abgelegt (Schlüssel: der Inhalt ohne id)
function def(c, tag, body) {
  const m = c.defMap ?? (c.defMap = new Map()), key = tag + body;
  let id = m.get(key);
  if (!id) { id = `§${(c.k++).toString(36)}`; m.set(key, id); c.defs.push(`<${tag} id="${id}"${body}</${tag}>`); }
  return `url(#${id})`;
}
export function lin(c, stops, { x2 = 0, y2 = 1, x1 = 0, y1 = 0 } = {}) {
  return def(c, 'linearGradient', `${x1 ? ` x1="${sn(x1)}"` : ''}${y1 ? ` y1="${sn(y1)}"` : ''}${x2 !== 1 ? ` x2="${sn(x2)}"` : ''}${y2 ? ` y2="${sn(y2)}"` : ''}>${stopsOf(stops)}`);
}
export function rad(c, stops, { cx = 0.5, cy = 0.5, r = 0.5 } = {}) {
  return def(c, 'radialGradient', `${cx !== 0.5 ? ` cx="${sn(n(cx * 1000) / 1000)}"` : ''}${cy !== 0.5 ? ` cy="${sn(n(cy * 1000) / 1000)}"` : ''}${r !== 0.5 ? ` r="${sn(r)}"` : ''}>${stopsOf(stops)}`);
}
/** Kachelmuster (z. B. Fenster); inner in Musterkoordinaten 0…w, 0…h */
export function pattern(c, w, h, inner, { x = 0, y = 0 } = {}) {
  return def(c, 'pattern', ` patternUnits="userSpaceOnUse" x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}">${inner}`);
}
/** gemeinsam genutzte Definition (Verlauf, Muster) je Bild nur einmal anlegen: once(c, 'name', () => lin(c, …)) */
export function once(c, key, f) {
  const m = c.once ?? (c.once = {});
  return m[key] ?? (m[key] = f());
}
