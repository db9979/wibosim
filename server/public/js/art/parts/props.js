// Requisiten für Mittel- und Vordergrund: Bäume (fünf Arten), Laternen, Bänke, Zäune, Strommasten, Windräder,
// Poller, Hecken, Felsen, Strohballen, Wegweiser, Kioske, Bojen, Gras, Blumen, Pfützen, Zweige.
import { n, rect, rrect, circ, ell, poly, path, line, g, op, box } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { glow, cone, shadeH } from './light.js';
import { fxHook, swayG } from './weatherfx.js';

/** Baum: round | pine | poplar | birch | bush | autumn */
export function tree(c, x, yb, h, k) { return swayG(c, 'ws', treeRaw(c, x, yb, h, k)); }
function treeRaw(c, x, yb, h, k) {
  k = k ?? c.r.pick(['round', 'pine', 'poplar', 'birch', 'bush']);
  const P = c.P, leaf = c.leaf ?? P.leaf, trunk = darken(P.dk, -0.1);
  if (k === 'pine') {
    const L = -(c.lx ?? 1), d1 = darken(leaf, 0.22), d2 = darken(leaf, 0.08);
    let s = rect(x - h * 0.03, yb - h * 0.2, h * 0.06, h * 0.2, trunk);
    for (const [y0, y1, wd] of [[0.18, 0.6, 0.26], [0.38, 0.8, 0.2], [0.56, 1, 0.14]]) s += poly([x - h * wd, yb - h * y0, x, yb - h * y1, x + h * wd, yb - h * y0], d1) + poly([x, yb - h * y0 - h * 0.02, x, yb - h * y1, x + L * h * wd, yb - h * y0], d2);
    return s;
  }
  if (k === 'poplar') return rect(x - h * 0.025, yb - h * 0.2, h * 0.05, h * 0.2, trunk) + ell(x, yb - h * 0.58, h * 0.12, h * 0.42, leaf) + ell(x + h * 0.03, yb - h * 0.6, h * 0.06, h * 0.34, lighten(leaf, 0.12));
  if (k === 'birch') return rect(x - h * 0.025, yb - h * 0.55, h * 0.05, h * 0.55, '#eeeeea') + path(`${box(x - h * 0.025, yb - h * 0.4, h * 0.05, h * 0.02)}${box(x - h * 0.025, yb - h * 0.25, h * 0.05, h * 0.02)}`, P.dk) + circ(x - h * 0.1, yb - h * 0.62, h * 0.17, lighten(leaf, 0.1)) + circ(x + h * 0.1, yb - h * 0.7, h * 0.2, leaf) + circ(x, yb - h * 0.85, h * 0.15, lighten(leaf, 0.2));
  if (k === 'bush') return ell(x, yb - h * 0.2, h * 0.32, h * 0.22, darken(leaf, 0.1)) + ell(x - h * 0.08, yb - h * 0.28, h * 0.18, h * 0.16, leaf);
  const lc = k === 'autumn' ? c.r.pick([P.a1, P.a2, mix(P.a1, P.a2, 0.5)]) : leaf, L = -(c.lx ?? 1);
  // Krone aus Blattbüscheln: dunkler Grund, beleuchtete Büschel zur Sonne, helle Tupfer
  let s = rect(x - h * 0.035, yb - h * 0.45, h * 0.07, h * 0.45, trunk) + path(`M${n(x)} ${n(yb - h * 0.4)}l${n(-h * 0.1)} ${n(-h * 0.14)}M${n(x)} ${n(yb - h * 0.36)}l${n(h * 0.09)} ${n(-h * 0.12)}`, 'none', ` stroke="${trunk}" stroke-width="${n(h * 0.025)}"`);
  s += circ(x, yb - h * 0.62, h * 0.3, darken(lc, 0.2)) + circ(x - h * 0.17, yb - h * 0.55, h * 0.16, darken(lc, 0.14)) + circ(x + h * 0.17, yb - h * 0.57, h * 0.15, darken(lc, 0.16));
  s += circ(x + L * h * 0.07, yb - h * 0.72, h * 0.21, lc) + circ(x + L * h * 0.17, yb - h * 0.6, h * 0.12, lc) + circ(x + L * h * 0.1, yb - h * 0.8, h * 0.13, lighten(lc, 0.14));
  if (h > 14) s += path(`M${n(x + L * h * 0.12 - h * 0.05)} ${n(yb - h * 0.82)}a${n(h * 0.06)} ${n(h * 0.06)} 0 0 1 ${n(h * 0.1)} 0M${n(x + L * h * 0.2 - h * 0.04)} ${n(yb - h * 0.63)}a${n(h * 0.05)} ${n(h * 0.05)} 0 0 1 ${n(h * 0.08)} 0`, 'none', ` stroke="${lighten(lc, 0.3)}" stroke-width="${n(h * 0.025)}" stroke-linecap="round"${op(0.8)}`);
  return s;
}

/** Baumreihe/Wald als Silhouette */
export function forest(c, x1, x2, yb, h, col) {
  const a = [x1, yb];
  let x = x1;
  while (x < x2) { const w = h * c.r.range(0.25, 0.45), hh = h * c.r.range(0.6, 1); a.push(x + w / 2, yb - hh, x + w, yb - hh * 0.35); x += w * 0.7; }
  a.push(x2, yb);
  return poly(a, col);
}

export function lamp(c, x, yb, h) {
  const P = c.P, k = c.r.int(0, 2);
  let s = rect(x - 0.6, yb - h, 1.2, h, P.dk);
  if (k === 0) s += path(`M${n(x)} ${n(yb - h)}q${n(h * 0.15)} 0 ${n(h * 0.2)} ${n(h * 0.08)}`, 'none', ` stroke="${P.dk}" stroke-width="1"`) + ell(x + h * 0.2, yb - h * 0.9, h * 0.06, h * 0.025, P.dk);
  else if (k === 1) s += rect(x - h * 0.05, yb - h * 1.08, h * 0.1, h * 0.1, P.dk) + rect(x - h * 0.035, yb - h * 1.06, h * 0.07, h * 0.06, c.T.night ? P.lamp : lighten(P.lt, 0.2));
  else s += circ(x, yb - h, h * 0.06, c.T.night ? P.lamp : P.lt);
  if (c.T.night || c.T.wx === 'fog' || c.T.k === 'dusk') { const lx = x + (k === 0 ? h * 0.2 : 0), ly = yb - h * (k === 1 ? 1.02 : 0.88); s += glow(c, lx, ly, h * 0.4) + (c.T.night ? cone(c, lx, ly, yb, h * 0.28) : ''); }
  return s;
}

export function bench(c, x, yb, w) {
  const P = c.P, col = darken(P.a3, 0.2);
  return rect(x, yb - w * 0.28, w, w * 0.08, col) + rect(x, yb - w * 0.45, w, w * 0.08, col) + rect(x + w * 0.1, yb - w * 0.28, 1, w * 0.28, P.dk) + rect(x + w * 0.88, yb - w * 0.28, 1, w * 0.28, P.dk);
}

export function fence(c, x1, x2, yb, h, col) {
  col = col ?? darken(c.P.lt, 0.35);
  let d = `M${n(x1)} ${n(yb - h * 0.7)}H${n(x2)}M${n(x1)} ${n(yb - h * 0.3)}H${n(x2)}`;
  for (let x = x1; x <= x2; x += h * 0.9) d += `M${n(x)} ${n(yb)}v${n(-h)}`;
  return path(d, 'none', ` stroke="${col}" stroke-width="1"`);
}

/** Gittermast mit Leitungen bis zum nächsten Mast */
export function pylon(c, x, yb, h, next) {
  const P = c.P, col = mix(P.dk, P.mid, 0.3);
  let d = `M${n(x - h * 0.16)} ${n(yb)}L${n(x - h * 0.04)} ${n(yb - h)}L${n(x + h * 0.04)} ${n(yb - h)}L${n(x + h * 0.16)} ${n(yb)}`;
  d += `M${n(x - h * 0.25)} ${n(yb - h * 0.78)}h${n(h * 0.5)}M${n(x - h * 0.18)} ${n(yb - h * 0.6)}h${n(h * 0.36)}`;
  for (let i = 0; i < 4; i++) d += `M${n(x - h * (0.14 - i * 0.025))} ${n(yb - h * i * 0.22)}L${n(x + h * (0.11 - i * 0.025))} ${n(yb - h * (i + 1) * 0.22)}`;
  let s = path(d, 'none', ` stroke="${col}" stroke-width="0.9"`);
  if (next) for (const dy of [0.78, 0.6]) s += path(`M${n(x - h * 0.22)} ${n(yb - h * dy)}Q${n((x + next[0]) / 2)} ${n(yb - h * dy + h * 0.15)} ${n(next[0] - next[1] * 0.22)} ${n(next[2] - next[1] * dy)}`, 'none', ` stroke="${col}" stroke-width="0.5"${op(0.8)}`);
  return s;
}

/** Windrad: schlanker Turm mit Rundung, Gondel, drei Flügel mit Licht- und Schattenkante, rote Spitzen */
export function turbine(c, x, yb, h, a) {
  const P = c.P, col = mix(P.lt, '#ffffff', 0.4), hub = [x, yb - h];
  a = a ?? c.r() * 120;
  let s = poly([x - h * 0.028, yb, x - h * 0.011, yb - h, x + h * 0.011, yb - h, x + h * 0.028, yb], col) + (h > 20 ? poly([x - h * 0.028, yb, x - h * 0.011, yb - h, x + h * 0.011, yb - h, x + h * 0.028, yb], shadeH(c)) : '');
  s += rrect(x - h * 0.05, yb - h - h * 0.03, h * 0.1, h * 0.055, h * 0.02, darken(col, 0.08));
  let bl = '', bd = '', tip = '';
  for (let i = 0; i < 3; i++) {
    const t = ((a + i * 120) * Math.PI) / 180, L = h * 0.48;
    const ex = hub[0] + Math.cos(t) * L, ey = hub[1] + Math.sin(t) * L, px = -Math.sin(t) * h * 0.032, py = Math.cos(t) * h * 0.032;
    bl += `M${n(hub[0] + px)} ${n(hub[1] + py)}L${n(ex)} ${n(ey)}L${n(hub[0])} ${n(hub[1])}z`;
    bd += `M${n(hub[0])} ${n(hub[1])}L${n(ex)} ${n(ey)}L${n(hub[0] - px * 0.35)} ${n(hub[1] - py * 0.35)}z`;
    if (h > 24) tip += `M${n(hub[0] + Math.cos(t) * L * 0.86)} ${n(hub[1] + Math.sin(t) * L * 0.86)}L${n(ex)} ${n(ey)}`;
  }
  s += path(bl, col) + path(bd, darken(col, 0.16));
  if (tip) s += path(tip, 'none', ` stroke="#d2483f" stroke-width="${n(h * 0.018)}"${op(0.8)}`);
  return s + circ(hub[0], hub[1], h * 0.032, darken(col, 0.2)) + (c.T.night ? circ(hub[0], hub[1] - h * 0.035, 1.2, '#ff5a4a') : '');
}

export function bollard(c, x, yb, h) { return rrect(x - h * 0.18, yb - h, h * 0.36, h, h * 0.15, c.P.dk) + rect(x - h * 0.18, yb - h * 0.8, h * 0.36, h * 0.12, c.P.a2); }
export function hedge(c, x, yb, w, h) { return rrect(x, yb - h, w, h, h * 0.4, darken(c.P.leaf, 0.15)) + rrect(x + 2, yb - h, w - 4, h * 0.4, h * 0.2, c.P.leaf, op(0.6)); }
export function rock(c, x, yb, w) { const col = mix(c.P.mid, c.P.dk, 0.3); return poly([x, yb, x + w * 0.2, yb - w * 0.5, x + w * 0.6, yb - w * 0.6, x + w, yb], col) + poly([x + w * 0.2, yb - w * 0.5, x + w * 0.6, yb - w * 0.6, x + w * 0.5, yb - w * 0.2], lighten(col, 0.15)); }
export function haybale(c, x, yb, r) { const col = mix(c.P.a2, '#d9b45a', 0.5); return circ(x, yb - r, r, col) + circ(x, yb - r, r * 0.6, 'none', ` stroke="${darken(col, 0.2)}" stroke-width="0.8"`) + circ(x, yb - r, r * 0.25, darken(col, 0.2)); }
export function signpost(c, x, yb, h) {
  const P = c.P;
  return rect(x - 0.6, yb - h, 1.2, h, P.dk) + poly([x, yb - h, x + h * 0.4, yb - h, x + h * 0.48, yb - h * 0.92, x + h * 0.4, yb - h * 0.84, x, yb - h * 0.84], P.a3) + poly([x, yb - h * 0.75, x - h * 0.36, yb - h * 0.75, x - h * 0.44, yb - h * 0.67, x - h * 0.36, yb - h * 0.59, x, yb - h * 0.59], P.a1);
}
export function kiosk(c, x, yb, w) {
  const P = c.P, h = w * 0.9;
  let s = rect(x, yb - h, w, h, P.lt) + rect(x + w * 0.1, yb - h * 0.75, w * 0.8, h * 0.35, c.T.night ? P.lamp : P.win);
  for (let i = 0; i < 5; i++) s += poly([x - w * 0.05 + i * w * 0.22, yb - h, x + i * w * 0.22 + w * 0.17, yb - h, x + i * w * 0.22 + w * 0.2, yb - h * 0.82, x - w * 0.08 + i * w * 0.22, yb - h * 0.82], i % 2 ? P.lt : P.a1);
  return s;
}
export function buoy(c, x, yb, h) { return poly([x - h * 0.3, yb, x - h * 0.12, yb - h * 0.8, x + h * 0.12, yb - h * 0.8, x + h * 0.3, yb], c.P.a1) + rect(x - h * 0.2, yb - h * 0.5, h * 0.4, h * 0.15, c.P.lt) + rect(x - 0.5, yb - h * 1.1, 1, h * 0.3, c.P.dk); }

/** Grasbüschel als ein Pfad */
export function grass(c, x1, x2, yb, h, col, num) {
  let d = '';
  num = num ?? Math.round((x2 - x1) / 8);
  for (let i = 0; i < num; i++) {
    const x = x1 + c.r() * (x2 - x1), hh = h * c.r.range(0.5, 1);
    d += `M${n(x - 1.5)} ${n(yb)}q${n(-1)} ${n(-hh * 0.6)} ${n(-2.5)} ${n(-hh)}q${n(2)} ${n(hh * 0.4)} ${n(3)} ${n(hh * 0.4)}q${n(0.5)} ${n(-hh * 0.5)} ${n(2.5)} ${n(-hh * 0.8)}q${n(-0.5)} ${n(hh * 0.6)} ${n(0.5)} ${n(hh * 0.8)}z`;
  }
  return path(d, col ?? darken(c.P.ground, 0.25));
}
export function flowers(c, x1, x2, yb, num) {
  let s = '';
  const cols = [c.P.a1, c.P.a2, c.P.lt];
  for (let i = 0; i < num; i++) { const x = x1 + c.r() * (x2 - x1), y = yb - c.r() * 6; s += circ(x, y, c.r.range(0.9, 1.6), cols[i % 3]); }
  return s;
}
export function puddles(c, yb, num) {
  let s = '';
  for (let i = 0; i < num; i++) {
    const x = c.r() * c.W, y = yb + c.r() * (c.H - yb), rx = c.r.range(10, 26), ry = c.r.range(1.5, 3);
    fxHook(c, { t: 'pud', x, y, rx, ry });
    s += ell(x, y, rx, ry, c.P.skyB, op(0.45));
  }
  return s;
}
/** Zweig, der von oben in den Bildrand ragt (Rahmung) */
export function branch(c, side) {
  const P = c.P, x0 = side < 0 ? -4 : c.W + 4, dir = side < 0 ? 1 : -1, y0 = c.r.range(-4, c.H * 0.12);
  const lc = c.T.k === 'snow' ? '#f4f7fb' : darken(P.leaf, 0.3);
  let s = path(`M${n(x0)} ${n(y0)}q${n(dir * c.W * 0.12)} ${n(c.H * 0.06)} ${n(dir * c.W * 0.22)} ${n(c.H * 0.02)}`, 'none', ` stroke="${P.dk}" stroke-width="2"`);
  for (let i = 0; i < 9; i++) {
    const t = i / 9, x = x0 + dir * c.W * 0.22 * t, y = y0 + c.H * 0.05 * Math.sin(t * 3) + (i % 2 ? 4 : -2);
    s += ell(x, y + 3, 5, 2.4, lc, ` transform="rotate(${n(dir * (25 + i * 7))} ${n(x)} ${n(y + 3)})"`);
  }
  return s;
}
