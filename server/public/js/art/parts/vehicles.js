// Fahrzeuge: Auto, Lieferwagen, Lkw, Bus, Straßenbahn, Zug, Frachtschiff, Fähre, Segelboot, Schlepper, Flugzeug,
// Traktor, Gabelstapler, Bagger, Container. Seitenansicht, Richtung dir = 1 (nach rechts) oder −1.
import { n, rect, rrect, circ, ell, poly, path, line, g, op, box, lin, pattern, once } from '../svg.js';
import { shadeV } from './light.js';
import { mix, darken, lighten } from '../color.js';

const wheel = (c, x, y, r) => circ(x, y, r, c.P.dk) + circ(x, y, r * 0.45, mix(c.P.lt, c.P.mid, 0.4));
const flip = (x, dir, inner) => (dir < 0 ? `<g transform="translate(${n(2 * x)} 0) scale(-1 1)">${inner}</g>` : inner);

export function car(c, x, yb, w, col, dir = 1) {
  col = col ?? c.r.pick([c.P.a1, c.P.a2, c.P.a3, c.P.lt, mix(c.P.dk, c.P.lt, 0.3)]);
  const h = w * 0.42, k = c.r.int(0, 2);
  let s = rrect(x - w / 2, yb - h * 0.62, w, h * 0.42, h * 0.12, col);
  s += k === 0 ? poly([x - w * 0.3, yb - h * 0.6, x - w * 0.16, yb - h, x + w * 0.18, yb - h, x + w * 0.34, yb - h * 0.6], col)
    : k === 1 ? poly([x - w * 0.42, yb - h * 0.6, x - w * 0.36, yb - h, x + w * 0.22, yb - h, x + w * 0.38, yb - h * 0.6], col)
      : poly([x - w * 0.2, yb - h * 0.6, x - w * 0.1, yb - h * 0.92, x + w * 0.14, yb - h * 0.92, x + w * 0.3, yb - h * 0.6], col);
  s += poly([x - w * 0.12, yb - h * 0.64, x - w * 0.06, yb - h * 0.9, x + w * 0.14, yb - h * 0.9, x + w * 0.26, yb - h * 0.64], c.P.winCar);
  s += wheel(c, x - w * 0.3, yb - h * 0.18, h * 0.2) + wheel(c, x + w * 0.3, yb - h * 0.18, h * 0.2);
  if (c.T.night) s += circ(x + w * 0.5, yb - h * 0.45, 1.3, c.P.lamp) + poly([x + w * 0.5, yb - h * 0.45, x + w * 1.1, yb - h * 0.7, x + w * 1.1, yb - h * 0.1], c.P.lamp, op(0.15));
  return flip(x, dir, s);
}

export function truck(c, x, yb, w, col, dir = 1, box2 = true) {
  col = col ?? c.r.pick([c.P.a1, c.P.a3, c.P.lt]);
  const h = w * 0.38;
  let s = box2 ? rect(x - w / 2, yb - h, w * 0.72, h * 0.82, col) + path(box(x - w * 0.46, yb - h * 0.75, w * 0.62, h * 0.06), lighten(col, 0.4), op(0.7)) : '';
  s += rrect(x + w * 0.24, yb - h * 0.8, w * 0.26, h * 0.62, 2, darken(col, 0.25)) + rect(x + w * 0.36, yb - h * 0.72, w * 0.12, h * 0.22, c.P.winCar);
  s += rect(x - w / 2, yb - h * 0.22, w, h * 0.06, c.P.dk);
  for (const t of [-0.38, -0.2, 0.36]) s += wheel(c, x + w * t, yb - h * 0.1, h * 0.12);
  return flip(x, dir, s);
}

export function bus(c, x, yb, w, col, dir = 1) {
  col = col ?? c.r.pick([c.P.a2, c.P.a1, c.P.a3]);
  const h = w * 0.3;
  let s = rrect(x - w / 2, yb - h, w, h * 0.85, h * 0.15, col) + rect(x - w * 0.46, yb - h * 0.85, w * 0.92, h * 0.32, c.T.night ? c.P.lamp : c.P.winCar);
  s += path(Array.from({ length: 6 }, (_, i) => box(x - w * 0.46 + (i + 1) * w * 0.13, yb - h * 0.85, 0.8, h * 0.32)).join(''), col);
  s += wheel(c, x - w * 0.32, yb - h * 0.13, h * 0.13) + wheel(c, x + w * 0.3, yb - h * 0.13, h * 0.13);
  return flip(x, dir, s);
}

export function tram(c, x, yb, w, col) {
  col = col ?? c.r.pick([c.P.a1, c.P.a2]);
  const h = w * 0.26;
  let s = path(`M${n(x - w * 0.2)} ${n(yb - h * 1.3)}l${n(w * 0.06)} ${n(h * 0.3)}l${n(w * 0.06)} ${n(-h * 0.3)}`, 'none', ` stroke="${c.P.dk}" stroke-width="0.8"`);
  s += rrect(x - w / 2, yb - h, w, h * 0.88, h * 0.25, col) + rect(x - w / 2, yb - h * 0.3, w, h * 0.1, c.P.lt);
  s += windowsRow(c, x - w * 0.45, yb - h * 0.82, w * 0.9, h * 0.35, 7);
  return s + line(0, yb - h * 1.3, c.W, yb - h * 1.3, c.P.dk, 0.4);
}
const windowsRow = (c, x, y, w, h, k) => path(Array.from({ length: k }, (_, i) => box(x + (w / k) * i + 1, y, w / k - 2, h)).join(''), c.T.night ? c.P.lamp : c.P.winCar);

/** Zug: Lok und Wagen (Personen, Container oder Kessel) */
export function train(c, x, yb, w, cars, kind) {
  kind = kind ?? c.r.pick(['pax', 'cont', 'tank']);
  const h = w * 0.07, cw = w / (cars + 1), col = c.r.pick([c.P.a1, c.P.a3, c.P.a2]);
  let s = rect(x, yb - h * 0.15, w, h * 0.15, c.P.dk);
  s += path(`M${n(x)} ${n(yb - h * 0.2)}h${n(cw * 0.85)}v${n(-h * 0.7)}q0 ${n(-h * 0.3)} ${n(-cw * 0.25)} ${n(-h * 0.3)}h${n(-cw * 0.6)}z`, col) + rect(x + cw * 0.5, yb - h * 0.95, cw * 0.18, h * 0.3, c.P.winCar);
  for (let i = 1; i <= cars; i++) {
    const cx = x + i * cw;
    if (kind === 'pax') s += rrect(cx, yb - h, cw * 0.95, h * 0.8, 2, mix(col, c.P.lt, 0.5)) + windowsRow(c, cx + 2, yb - h * 0.85, cw * 0.95 - 4, h * 0.3, 4);
    else if (kind === 'cont') s += rect(cx, yb - h * 0.95, cw * 0.95, h * 0.75, c.r.pick([c.P.a1, c.P.a2, c.P.a3, c.P.mid]));
    else s += rrect(cx, yb - h * 0.85, cw * 0.95, h * 0.62, h * 0.3, mix(c.P.lt, c.P.dk, 0.25));
  }
  return s;
}

/** Frachtschiff mit Containerladung, Brücke achtern */
export function freighter(c, x, yb, w, dir = 1, load = 0.8) {
  const P = c.P, h = w * 0.12, hull = c.r.pick([P.a1, P.dk, P.a3, darken(P.a1, 0.3)]);
  let s = poly([x - w / 2, yb - h, x + w / 2, yb - h, x + w * 0.44, yb, x - w * 0.46, yb], lin(c, [[0, lighten(hull, 0.15)], [1, darken(hull, 0.3)]])) + rect(x - w / 2, yb - h * 0.35, w * 0.96, h * 0.12, P.lt, op(0.6)) + rect(x - w / 2, yb - h, w, 0.7, lighten(hull, 0.4), op(0.8)) + rect(x - w * 0.46, yb - h * 0.12, w * 0.9, h * 0.12, '#7a2a24', op(0.7));
  s += rect(x - w * 0.44, yb - h * 2.4, w * 0.12, h * 1.4, P.lt) + rect(x - w * 0.42, yb - h * 2.2, w * 0.08, h * 0.3, P.winCar) + rect(x - w * 0.4, yb - h * 3, w * 0.03, h * 0.6, P.dk);
  const cols = [P.a1, P.a2, P.a3, P.mid, mix(P.a1, P.a2, 0.5)];
  const stacks = Math.round(w / 14 * load), byCol = {};
  let all = '', hi = '';
  for (let i = 0; i < stacks; i++) {
    const hh = c.r.int(1, 3);
    for (let j = 0; j < hh; j++) { const bx = x - w * 0.3 + i * (w * 0.72 / Math.max(1, stacks)), by = yb - h * (1.6 + j * 0.6), bw = w * 0.72 / Math.max(1, stacks) - 0.6, ci = (i * 3 + j) % 5; byCol[ci] = (byCol[ci] ?? '') + box(bx, by, bw, h * 0.58); all += box(bx, by, bw, h * 0.58); hi += box(bx, by, bw, 0.5); }
  }
  for (const ci in byCol) s += path(byCol[ci], cols[ci]);
  if (all) s += path(all, ribs(c)) + path(hi, '#ffffff', op(0.3));
  return flip(x, dir, s);
}
export function ferry(c, x, yb, w, dir = 1) {
  const P = c.P, h = w * 0.14;
  let s = poly([x - w / 2, yb - h, x + w / 2, yb - h, x + w * 0.42, yb, x - w * 0.45, yb], P.lt) + rect(x - w * 0.45, yb - h * 0.4, w * 0.9, h * 0.15, P.a3);
  s += rect(x - w * 0.35, yb - h * 1.8, w * 0.65, h * 0.8, mix(P.lt, '#ffffff', 0.5)) + windowsRow(c, x - w * 0.33, yb - h * 1.65, w * 0.6, h * 0.3, 8);
  s += rect(x - w * 0.15, yb - h * 2.5, w * 0.3, h * 0.7, P.lt) + rect(x, yb - h * 3, w * 0.06, h * 0.6, P.a1);
  return flip(x, dir, s);
}
export function sailboat(c, x, yb, w, dir = 1) {
  const P = c.P;
  const s = path(`M${n(x - w / 2)} ${n(yb - w * 0.12)}h${n(w)}l${n(-w * 0.12)} ${n(w * 0.12)}h${n(-w * 0.76)}z`, P.dk) + rect(x - 0.5, yb - w * 0.9, 1, w * 0.8, P.dk)
    + poly([x + 1, yb - w * 0.88, x + 1, yb - w * 0.18, x + w * 0.42, yb - w * 0.18], P.lt) + poly([x - 1, yb - w * 0.7, x - 1, yb - w * 0.18, x - w * 0.3, yb - w * 0.18], c.r.pick([P.a1, P.a2, P.lt]));
  return flip(x, dir, s);
}
export function tug(c, x, yb, w, dir = 1) {
  const P = c.P, h = w * 0.25;
  const s = poly([x - w / 2, yb - h, x + w / 2, yb - h * 1.2, x + w * 0.4, yb, x - w * 0.45, yb], P.a1) + rect(x - w * 0.2, yb - h * 2, w * 0.35, h, P.lt) + rect(x - w * 0.15, yb - h * 1.8, w * 0.25, h * 0.35, P.winCar) + rect(x - w * 0.05, yb - h * 2.6, w * 0.1, h * 0.6, P.dk);
  return flip(x, dir, s);
}

export function plane(c, x, y, w, dir = 1, climb = 0) {
  const P = c.P, col = mix(P.lt, '#ffffff', 0.5), h = w * 0.1;
  let s = path(`M${n(x - w / 2)} ${n(y)}q${n(w * 0.1)} ${n(-h)} ${n(w * 0.3)} ${n(-h)}h${n(w * 0.55)}q${n(w * 0.15)} 0 ${n(w * 0.15)} ${n(h * 0.5)}q0 ${n(h * 0.5)} ${n(-w * 0.15)} ${n(h * 0.5)}h${n(-w * 0.85)}z`, col);
  s += poly([x - w * 0.42, y - h * 0.6, x - w * 0.5, y - h * 2.4, x - w * 0.36, y - h * 2.4, x - w * 0.28, y - h * 0.8], c.P.a1);
  s += poly([x - w * 0.05, y - h * 0.2, x - w * 0.22, y + h * 1.8, x - w * 0.12, y + h * 1.8, x + w * 0.15, y - h * 0.2], darken(col, 0.15));
  s += path(Array.from({ length: 8 }, (_, i) => box(x - w * 0.25 + i * w * 0.07, y - h * 0.65, w * 0.03, h * 0.25)).join(''), P.winCar);
  const t = climb ? ` transform="rotate(${n(-climb * dir)} ${n(x)} ${n(y)})"` : '';
  return `<g${t}>${flip(x, dir, s)}</g>`;
}

export function tractor(c, x, yb, w, dir = 1) {
  const P = c.P, col = c.r.pick([P.a1, P.a3, mix(P.a3, P.leaf, 0.5), P.a2]), h = w * 0.7;
  let s = rect(x - w * 0.15, yb - h * 0.55, w * 0.6, h * 0.25, col) + rect(x - w * 0.45, yb - h, w * 0.4, h * 0.55, col) + rect(x - w * 0.4, yb - h * 0.93, w * 0.3, h * 0.3, P.winCar) + rect(x + w * 0.3, yb - h * 0.75, w * 0.05, h * 0.2, P.dk);
  s += wheel(c, x - w * 0.28, yb - h * 0.3, h * 0.3) + wheel(c, x + w * 0.3, yb - h * 0.17, h * 0.17);
  return flip(x, dir, s);
}
export function forklift(c, x, yb, w, dir = 1) {
  const P = c.P, h = w;
  let s = rect(x - w * 0.4, yb - h * 0.45, w * 0.6, h * 0.3, P.a2) + path(`M${n(x - w * 0.35)} ${n(yb - h * 0.45)}v${n(-h * 0.4)}h${n(w * 0.45)}v${n(h * 0.4)}`, 'none', ` stroke="${P.dk}" stroke-width="1.2"`);
  s += rect(x + w * 0.25, yb - h, w * 0.06, h * 0.9, P.dk) + rect(x + w * 0.31, yb - h * 0.12, w * 0.3, h * 0.05, P.dk) + rect(x + w * 0.31, yb - h * 0.5, w * 0.36, h * 0.36, mix(P.a2, '#a0703c', 0.6));
  s += wheel(c, x - w * 0.25, yb - h * 0.1, h * 0.1) + wheel(c, x + w * 0.1, yb - h * 0.1, h * 0.1);
  return flip(x, dir, s);
}
export function excavator(c, x, yb, w, dir = 1) {
  const P = c.P, col = mix(P.a2, '#f2b53a', 0.5), h = w * 0.8;
  let s = rrect(x - w * 0.45, yb - h * 0.2, w * 0.7, h * 0.2, h * 0.1, P.dk) + rect(x - w * 0.4, yb - h * 0.55, w * 0.6, h * 0.35, col) + rect(x - w * 0.38, yb - h * 0.8, w * 0.25, h * 0.27, col) + rect(x - w * 0.35, yb - h * 0.76, w * 0.18, h * 0.15, P.winCar);
  s += path(`M${n(x + w * 0.1)} ${n(yb - h * 0.5)}L${n(x + w * 0.45)} ${n(yb - h)}L${n(x + w * 0.7)} ${n(yb - h * 0.45)}`, 'none', ` stroke="${col}" stroke-width="${n(w * 0.07)}" stroke-linejoin="round"`);
  s += poly([x + w * 0.62, yb - h * 0.48, x + w * 0.82, yb - h * 0.4, x + w * 0.72, yb - h * 0.22], P.dk);
  return flip(x, dir, s);
}
const ribs = (c) => once(c, 'rib', () => pattern(c, 2.2, 4, '<path d="M0 0h.8v4H0z" fill="#000" fill-opacity=".16"/><path d="M.9 0h.4v4H.9z" fill="#fff" fill-opacity=".14"/>'));
/** Container mit Wellblech (gemeinsames Rippenmuster), Eckbeschlägen, Licht oben und Schatten unten */
export function container(c, x, yb, w, col) {
  const h = w * 0.42, rib = ribs(c);
  return rect(x, yb - h, w, h, col) + rect(x + 1, yb - h + 0.8, w - 2, h - 1.6, rib) + rect(x, yb - h, w, h, shadeV(c))
    + path(`${box(x, yb - h, 1, h)}${box(x + w - 1, yb - h, 1, h)}`, darken(col, 0.3)) + rect(x, yb - h, w, 0.6, lighten(col, 0.35), op(0.8)) + rect(x, yb - 0.6, w, 0.6, darken(col, 0.5));
}
