// Farbrechnung für die Illustrationen: Mischen, Aufhellen, Abdunkeln, Entsättigen (Hex-Farben #rrggbb).

const cache = new Map();
/** '#rrggbb' → [r, g, b] */
export function rgb(hex) {
  let v = cache.get(hex);
  if (v) return v;
  const h = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : hex;
  v = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  if (cache.size > 4000) cache.clear();
  cache.set(hex, v);
  return v;
}
const hx = (x) => { const v = Math.max(0, Math.min(255, Math.round(x))); return (v < 16 ? '0' : '') + v.toString(16); };
export const toHex = ([r, g, b]) => `#${hx(r)}${hx(g)}${hx(b)}`;
/** a und b mischen (t = 0 → a, 1 → b) */
export function mix(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const x = rgb(a), y = rgb(b);
  return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}
export const lighten = (c, t) => mix(c, '#ffffff', t);
export const darken = (c, t) => mix(c, '#000000', t);
/** relative Helligkeit 0…1 */
export function lum(c) { const [r, g, b] = rgb(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
/** Sättigung verringern (t = 1 → grau) */
export function desat(c, t) { const l = lum(c) * 255; return mix(c, toHex([l, l, l]), t); }
/** Farbton aus HSL (h 0–360, s, l 0–1) */
export function hsl(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return toHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}
