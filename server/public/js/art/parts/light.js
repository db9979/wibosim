// Licht und Schatten: gemeinsam genutzte Verläufe (je Bild einmal angelegt, in Objektkoordinaten, daher für beliebig
// viele Flächen wiederverwendbar), Kantenlicht, weiche Schlagschatten, Lichtkegel und Lichthöfe.
// Die Lichtrichtung kommt aus c.lx (−1: Licht von links, 1: Licht von rechts), passend zur Sonne in scene.js.
import { n, rect, ell, path, op, lin, rad, pattern, once } from '../svg.js';
import { mix, lighten } from '../color.js';

/** Fassadenverlauf: oben etwas Himmelslicht, unten Bodenschatten (Umgebungsverdeckung) */
export const shadeV = (c) => once(c, 'sv', () => lin(c, [[0, '#ffffff', c.T.night ? 0.04 : 0.14], [0.3, '#ffffff', 0], [0.75, '#000000', 0.05], [1, '#000000', c.T.night ? 0.3 : 0.24]]));
/** Rundung quer (Säule, Tank, Stamm): helle Kante zur Sonne, dunkle Seite gegenüber */
export const shadeH = (c) => once(c, 'sh', () => {
  const a = [[0, '#ffffff', 0.05], [0.28, '#ffffff', c.T.night ? 0.08 : 0.3], [0.55, '#000000', 0.02], [1, '#000000', 0.34]];
  return c.lx < 0 ? lin(c, a, { x2: 1, y2: 0 }) : lin(c, a, { x1: 1, x2: 0, y2: 0 });
});
/** Glasspiegelung: diagonaler heller Streifen */
export const glassSheen = (c) => once(c, 'gl', () => lin(c, [[0, '#ffffff', 0], [0.42, '#ffffff', 0], [0.48, '#ffffff', c.T.night ? 0.08 : 0.2], [0.6, '#ffffff', 0.03], [0.68, '#ffffff', c.T.night ? 0.05 : 0.12], [0.74, '#ffffff', 0]], { x2: 1, y2: 1 }));
/** weicher Schatten (Ellipse mit Verlauf nach außen) */
export const softShadow = (c) => once(c, 'ss', () => rad(c, [[0, c.P.shc, 0.42], [0.6, c.P.shc, 0.2], [1, c.P.shc, 0]]));
/** warmer Lichthof (Laterne, Fenster bei Nacht) */
export const glowFill = (c) => once(c, 'gw', () => rad(c, [[0, c.P.lamp, 0.55], [0.35, c.P.lamp, 0.2], [1, c.P.lamp, 0]]));

/** Kantenlicht an einer senkrechten Fläche (x, y, w, h): schmaler heller Streifen auf der Sonnenseite */
export function rim(c, x, y, w, h, a = 0.45) {
  if (w < 3 || h < 3) return '';
  const sw = Math.max(0.6, Math.min(2, w * 0.06));
  return rect(c.lx < 0 ? x : x + w - sw, y, sw, h, c.P.hl, op(c.T.night ? a * 0.35 : a));
}
/** weicher Schlagschatten am Boden, von der Sonne weg gestreckt */
export function castShadow(c, x, yb, w, len = 1) {
  const dx = -c.lx * w * 0.35 * len;
  return ell(x + dx, yb, w * (0.55 + 0.25 * len), Math.max(1.5, w * 0.07), softShadow(c));
}
/** Lichthof um eine Lichtquelle */
export const glow = (c, x, y, r, a = 1) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${glowFill(c)}"${a < 1 ? op(a) : ''}/>`;
/** Lichtkegel nach unten (Laterne, Scheinwerfer) mit Lichtfleck am Boden */
export function cone(c, x, y, yb, w) {
  const f = once(c, 'cn', () => lin(c, [[0, c.P.lamp, 0.32], [1, c.P.lamp, 0.04]]));
  return path(`M${n(x - w * 0.12)} ${n(y)}L${n(x - w)} ${n(yb)}H${n(x + w)}L${n(x + w * 0.12)} ${n(y)}z`, f) + ell(x, yb, w * 1.1, w * 0.18, glowFill(c), op(0.8));
}

/** Bildschirm, Leinwand, Kurstafel: Lichtschein auf der Wand dahinter, Rahmen mit Glanzkante, tiefe Fläche */
export function screenBack(c, x, y, w, h) {
  const P = c.P, gl = once(c, 'sg', () => rad(c, [[0, '#8cc4ff', c.T.night ? 0.34 : 0.2], [1, '#8cc4ff', 0]]));
  const face = once(c, 'sf', () => lin(c, [[0, '#1c2e52'], [0.55, '#111c33'], [1, '#0a0f1c']]));
  return ell(x + w / 2, y + h / 2, w * 0.85, h * 1.05, gl) + rect(x - 3, y - 3, w + 6, h + 6, mix(P.dk, '#000000', 0.35), ' rx="1.5"')
    + rect(x - 3, y - 3, w + 6, 0.9, lighten(P.dk, 0.35), op(0.8)) + rect(x, y, w, h, face);
}
/** Glanz über einer Bildschirmfläche: Streifenraster (Leuchtpunkte) und schräge Spiegelung */
export function sheen(c, x, y, w, h, lines = true) {
  if (!lines) return rect(x, y, w, h, glassSheen(c)) + rect(x, y, w, 0.8, '#ffffff', op(0.22));
  const sl = once(c, 'sl', () => pattern(c, 3, 2.4, '<path d="M0 0h3v.7H0z" fill="#000" fill-opacity=".22"/>'));
  return rect(x, y, w, h, sl) + rect(x, y, w, h, glassSheen(c)) + rect(x, y, w, 0.8, '#ffffff', op(0.22));
}
