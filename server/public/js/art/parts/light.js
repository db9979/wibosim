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

/** Abend- und Morgenlicht: warmer Schein auf der sonnenzugewandten Seite einer Fassade */
export function warm(c, x, y, w, h) {
  if (c.T.k !== 'dusk' && c.T.k !== 'dawn') return '';
  const f = once(c, 'wm', () => { const a = [[0, c.P.sun, 0.34], [0.55, c.P.sun, 0.1], [1, c.P.sun, 0]]; return c.lx < 0 ? lin(c, a, { x2: 1, y2: 0 }) : lin(c, a, { x1: 1, x2: 0, y2: 0 }); });
  return rect(x, y, w, h, f);
}
/** Materialien als feine Kachelmuster (je Bild einmal): Backstein, Betonplatten, Naturstein, Wellblech, Rolltor */
const MAT = {
  brick: [4, 2.4, '<path d="M0 .2h4M0 1.4h4M1 .2v1.2M3 1.4v1.2" stroke="#000" stroke-opacity=".2" stroke-width=".3"/><path d="M.2 .5h.6M2.2 1.7h.6" stroke="#fff" stroke-opacity=".12" stroke-width=".3"/>'],
  concrete: [11, 7, '<path d="M0 .2h11M.2 0v7" stroke="#000" stroke-opacity=".14" stroke-width=".35"/><path d="M0 .6h11" stroke="#fff" stroke-opacity=".1" stroke-width=".3"/><path d="M5 3h.5v.4H5zM8 5h.4v.4H8z" fill="#000" fill-opacity=".12"/>'],
  stone: [7, 3.2, '<path d="M0 .2h7M0 1.8h7M2 .2v1.6M5.5 1.8v1.4" stroke="#000" stroke-opacity=".1" stroke-width=".3"/>'],
  ribs: [2.2, 8, '<path d="M.3 0v8" stroke="#000" stroke-opacity=".16" stroke-width=".45"/><path d="M1 0v8" stroke="#fff" stroke-opacity=".12" stroke-width=".3"/>'],
  shutter: [6, 1.6, '<path d="M0 .3h6" stroke="#000" stroke-opacity=".25" stroke-width=".35"/>'],
};
export const material = (c, k) => once(c, `m${k}`, () => pattern(c, MAT[k][0], MAT[k][1], MAT[k][2]));

/** Faltenwurf als Verlauf (helle und dunkle Bahnen), für Fahnen, Transparente und Banner */
export const folds = (c) => once(c, 'fd', () => {
  const id = `§${(c.k++).toString(36)}`;
  c.defs.push(`<linearGradient id="${id}" x2=".34" y2="0" spreadMethod="reflect"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>`);
  return `url(#${id})`;
});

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
/** dezenter Glanz auf Bildschirmen: breiter, sehr schwacher Lichtschimmer statt harter Streifen */
export const glare = (c) => once(c, 'gs', () => lin(c, [[0, '#ffffff', 0.06], [0.35, '#ffffff', 0.02], [0.55, '#ffffff', 0], [1, '#ffffff', 0]], { x2: 1, y2: 1 }));
/** Glanz über einer Bildschirmfläche: feines Zeilenraster (Leuchtpunkte) und ein zurückhaltender Schimmer */
export function sheen(c, x, y, w, h, lines = true) {
  if (!lines) return rect(x, y, w, h, glare(c)) + rect(x, y, w, 0.6, '#ffffff', op(0.1));
  const sl = once(c, 'sl', () => pattern(c, 3, 2.4, '<path d="M0 0h3v.6H0z" fill="#000" fill-opacity=".14"/>'));
  return rect(x, y, w, h, sl) + rect(x, y, w, h, glare(c)) + rect(x, y, w, 0.6, '#ffffff', op(0.1));
}
