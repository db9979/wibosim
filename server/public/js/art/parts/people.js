// Menschen als flache Silhouetten: stehen, gehen, Aktentasche, Schirm, Schild (leer), Arm hoch, Kind, Telefon,
// Megafon, Kamera. Menge (crowd) mit Größen- und Farbstreuung. Keine Gesichter, keine Abzeichen.
import { n, rect, rrect, circ, ell, poly, path, line, g, op } from '../svg.js';
import { mix, darken, lighten } from '../color.js';

export const POSES = ['stand', 'walk', 'case', 'umbrella', 'placard', 'arm', 'child', 'phone', 'megaphone', 'camera'];

/** eine Person, Füße bei (x, yb), Höhe h */
export function person(c, x, yb, h, o = {}) {
  const P = c.P, pose = o.pose ?? c.r.pick(['stand', 'walk', 'case', 'phone', 'stand']);
  const col = o.col ?? c.r.pick(c.crowdCols), skin = o.skin ?? mix(col, P.lt, 0.35);
  if (pose === 'child') h *= 0.62;
  const hr = h * 0.095, sw = h * 0.26, top = yb - h;
  let s = '';
  // Beine
  if (pose === 'walk') s += path(`M${n(x - sw * 0.2)} ${n(yb - h * 0.45)}l${n(-sw * 0.35)} ${n(h * 0.45)}h${n(sw * 0.22)}l${n(sw * 0.3)} ${n(-h * 0.3)}l${n(sw * 0.2)} ${n(h * 0.3)}h${n(sw * 0.22)}l${n(-sw * 0.25)} ${n(-h * 0.45)}z`, darken(col, 0.35));
  else s += rect(x - sw * 0.32, yb - h * 0.46, sw * 0.28, h * 0.46, darken(col, 0.35)) + rect(x + sw * 0.04, yb - h * 0.46, sw * 0.28, h * 0.46, darken(col, 0.35));
  // Rumpf und Kopf
  s += path(`M${n(x - sw / 2)} ${n(yb - h * 0.42)}v${n(-h * 0.26)}q0 ${n(-h * 0.1)} ${n(sw * 0.3)} ${n(-h * 0.1)}h${n(sw * 0.4)}q${n(sw * 0.3)} 0 ${n(sw * 0.3)} ${n(h * 0.1)}v${n(h * 0.26)}z`, col);
  s += circ(x, top + hr * 1.1, hr, skin) + path(`M${n(x - hr)} ${n(top + hr)}a${n(hr)} ${n(hr)} 0 0 1 ${n(2 * hr)} 0z`, darken(col, 0.5), op(o.hair === false ? 0 : 0.8));
  const ax = x + sw * 0.5, ay = yb - h * 0.72;
  if (pose === 'case') s += rect(ax - 0.4, ay, sw * 0.18, h * 0.24, col) + rect(ax - sw * 0.2, yb - h * 0.5, sw * 0.6, h * 0.16, darken(P.a3, 0.4));
  else if (pose === 'umbrella') s += line(ax, ay, ax, top - h * 0.12, P.dk, 0.7) + path(`M${n(ax - h * 0.32)} ${n(top - h * 0.1)}a${n(h * 0.32)} ${n(h * 0.2)} 0 0 1 ${n(h * 0.64)} 0z`, o.ucol ?? c.r.pick([P.a1, P.a2, P.a3, P.dk]));
  else if (pose === 'placard') s += line(ax, ay, ax, top - h * 0.25, darken(P.a2, 0.4), 0.9) + rrect(ax - h * 0.2, top - h * 0.48, h * 0.4, h * 0.26, 0.8, o.pcol ?? c.r.pick([P.lt, lighten(P.a2, 0.4), lighten(P.a1, 0.5)]));
  else if (pose === 'arm') s += path(`M${n(ax - 0.5)} ${n(ay + h * 0.02)}l${n(sw * 0.35)} ${n(-h * 0.3)}`, 'none', ` stroke="${col}" stroke-width="${n(sw * 0.22)}" stroke-linecap="round"`);
  else if (pose === 'phone') s += rect(x + sw * 0.05, top + hr * 0.8, hr * 0.5, hr * 0.9, P.dk);
  else if (pose === 'megaphone') s += poly([ax, ay - h * 0.05, ax + h * 0.2, ay - h * 0.14, ax + h * 0.2, ay + h * 0.06], P.a1);
  else if (pose === 'camera') s += rect(ax - h * 0.05, ay - h * 0.12, h * 0.18, h * 0.12, P.dk) + circ(ax + h * 0.13, ay - h * 0.06, h * 0.035, P.lt);
  return o.flip ? `<g transform="translate(${n(2 * x)} 0) scale(-1 1)">${s}</g>` : s;
}

/** Menschenmenge zwischen x1 und x2: hinten kleiner und blasser */
export function crowd(c, x1, x2, yb, h, num, o = {}) {
  let s = '';
  const rows = o.rows ?? (num > 10 ? 3 : num > 4 ? 2 : 1);
  for (let row = rows - 1; row >= 0; row--) {
    const k = Math.ceil(num / rows), hh = h * (1 - row * 0.16), y = yb - row * h * 0.18;
    for (let i = 0; i < k; i++) {
      const x = x1 + ((i + 0.5 + c.r.range(-0.3, 0.3)) / k) * (x2 - x1);
      const col = mix(c.r.pick(c.crowdCols), c.P.haze, row * 0.22);
      s += person(c, x, y, hh * c.r.range(0.88, 1.08), { pose: o.pose ? (typeof o.pose === 'function' ? o.pose(i, row) : o.pose) : undefined, col, flip: c.r.chance(0.5) });
    }
  }
  return s;
}
