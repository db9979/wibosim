// Bühne und Büro für die häufigsten Börsenmotive (Geschäftszahlen, Analysten, Zinsentscheid, Kurstafel):
// Publikum von hinten, Rednerpult, Bühnenlicht, Diagrammraster mit Achsen, Kerzen mit Docht, Münzen mit Rändelung.
import { n, rect, circ, ell, path, op, lin, box, once } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { glassSheen } from './light.js';

const HAIR = ['#2b211c', '#4a3324', '#6b4a2e', '#a8774a', '#d9b778', '#1d1d24', '#8b8b8b', '#c9c4bc'];
const SKIN = ['#e9bf9b', '#c98e64', '#a86f48', '#7d4f33', '#f1d0b5'];

/** Publikum von hinten am unteren Bildrand: zwei Reihen Köpfe und Schultern mit Kantenlicht von der Bühne */
export function audience(c, yb, h, num) {
  const P = c.P, hl = mix(P.lamp, '#ffffff', 0.4);
  let s = '', rimD = '';
  for (let row = 1; row >= 0; row--) {
    const k = row ? num + 1 : num, hh0 = h * (row ? 0.82 : 1), y = yb - row * h * 0.32;
    for (let i = 0; i < k; i++) {
      const x = ((i + (row ? 0 : 0.5) + c.r.range(-0.22, 0.22)) / k) * c.W, hh = hh0 * c.r.range(0.88, 1.08);
      const col = mix(mix(c.r.pick(c.crowdCols), P.dk, 0.35 + row * 0.15), P.shc, 0.2), hair = mix(c.r.pick(HAIR), P.dk, 0.35 + row * 0.15);
      s += path(`M${n(x - hh * 0.5)} ${n(y)}v${n(-hh * 0.3)}q0 ${n(-hh * 0.24)} ${n(hh * 0.5)} ${n(-hh * 0.24)}q${n(hh * 0.5)} 0 ${n(hh * 0.5)} ${n(hh * 0.24)}v${n(hh * 0.3)}z`, col);
      s += rect(x - hh * 0.07, y - hh * 0.62, hh * 0.14, hh * 0.12, darken(c.r.pick(SKIN), 0.35));
      s += circ(x, y - hh * 0.72, hh * 0.19, hair);
      rimD += `M${n(x - hh * 0.15)} ${n(y - hh * 0.86)}a${n(hh * 0.19)} ${n(hh * 0.19)} 0 0 1 ${n(hh * 0.3)} 0M${n(x - hh * 0.4)} ${n(y - hh * 0.48)}q${n(hh * 0.4)} ${n(-hh * 0.12)} ${n(hh * 0.8)} 0`;
    }
  }
  return s + path(rimD, 'none', ` stroke="${hl}" stroke-width="${n(Math.max(0.5, h * 0.025))}" stroke-linecap="round"${op(0.45)}`);
}

/** Rednerpult mit Logoplatte, Kante und Mikrofon */
export function lectern(c, x, yb, s, mark = '') {
  const P = c.P, col = mix(P.a3, P.dk, 0.4), w = s * 0.42, h = s * 0.5;
  return path(`M${n(x - w / 2)} ${n(yb - h)}h${n(w)}l${n(-w * 0.08)} ${n(h)}h${n(-w * 0.84)}z`, lin(c, [[0, lighten(col, 0.15)], [1, darken(col, 0.3)]], { x2: 1, y2: 0 }))
    + rect(x - w * 0.58, yb - h - s * 0.04, w * 1.16, s * 0.05, lighten(col, 0.25)) + rect(x - w * 0.58, yb - h - s * 0.04, w * 1.16, 0.6, '#ffffff', op(0.4))
    + path(`M${n(x + w * 0.1)} ${n(yb - h - s * 0.04)}q${n(-w * 0.05)} ${n(-s * 0.12)} ${n(-w * 0.18)} ${n(-s * 0.16)}`, 'none', ` stroke="${P.dk}" stroke-width="${n(Math.max(0.6, s * 0.012))}"`) + circ(x - w * 0.08, yb - h - s * 0.2, s * 0.018, P.dk) + mark;
}

/** Bühnenlicht: Kegel von oben mit Lichtfleck am Boden */
export function spot(c, x, y0, yb, w) {
  const f = once(c, 'spot', () => lin(c, [[0, '#fff3d6', 0.34], [1, '#fff3d6', 0.06]]));
  return path(`M${n(x - w * 0.12)} ${n(y0)}L${n(x - w)} ${n(yb)}H${n(x + w)}L${n(x + w * 0.12)} ${n(y0)}z`, f) + ell(x, yb, w * 1.05, w * 0.16, '#fff3d6', op(0.28));
}

/** Diagrammraster: waagerechte Linien, Achsen, Skalenstriche und Zeilen statt Beschriftung */
export function chartGrid(c, x, y, w, h, rows = 4) {
  let d = '', t = '';
  for (let i = 0; i <= rows; i++) { const yy = y + (h * i) / rows; d += `M${n(x)} ${n(yy)}h${n(w)}`; t += box(x - w * 0.06, yy - 0.5, w * 0.04, 1); }
  return path(d, 'none', ' stroke="#9fb7d9" stroke-width="0.4" stroke-dasharray="2 2" opacity="0.45"') + path(`M${n(x)} ${n(y)}V${n(y + h)}H${n(x + w)}`, 'none', ' stroke="#b9cbe6" stroke-width="0.7" opacity="0.7"') + path(t, '#b9cbe6', op(0.5));
}

/** Kerzenchart: Kerzen mit Docht, gleitender Durchschnitt, Volumen unten, Kursmarke an der letzten Kerze */
export function candles(c, x, y, w, h, k, bias) {
  const up = '#3fd18a', dn = '#ff5a52';
  let v = 0.5, a = [], gU = '', gD = '', wU = '', wD = '', vol = '', ma = [];
  const cw = (w / k) * 0.58;
  for (let i = 0; i < k; i++) {
    const o2 = v; v = Math.max(0.08, Math.min(0.88, v + bias + c.r.range(-0.14, 0.14)));
    const isUp = v < o2, cx = x + ((i + 0.5) * w) / k, hi = Math.min(o2, v) - c.r.range(0.02, 0.07), lo = Math.max(o2, v) + c.r.range(0.02, 0.07);
    const wick = `M${n(cx)} ${n(y + h * 0.8 * hi)}V${n(y + h * 0.8 * lo)}`, body = box(cx - cw / 2, y + h * 0.8 * Math.min(o2, v), cw, Math.max(0.8, h * 0.8 * Math.abs(v - o2)));
    if (isUp) { gU += body; wU += wick; } else { gD += body; wD += wick; }
    vol += box(cx - cw / 2, y + h * (1 - c.r.range(0.04, 0.14)), cw, h * 0.14);
    a.push(v); ma.push(cx, y + h * 0.8 * (a.slice(-4).reduce((p, q) => p + q, 0) / Math.min(4, a.length)));
  }
  const ly = y + h * 0.8 * v, last = a.length > 1 && a[a.length - 1] < a[a.length - 2];
  return path(vol, '#7f95b8', op(0.35)) + path(wU, 'none', ` stroke="${up}" stroke-width="0.6"`) + path(wD, 'none', ` stroke="${dn}" stroke-width="0.6"`) + path(gU, up) + path(gD, dn)
    + path(`M${ma.map((q) => n(q)).join(' ')}`, 'none', ' stroke="#f2c14e" stroke-width="0.9" opacity="0.85"')
    + path(`M${n(x)} ${n(ly)}H${n(x + w)}`, 'none', ` stroke="${last ? up : dn}" stroke-width="0.5" stroke-dasharray="1.5 1.5"`) + rect(x + w + 1, ly - 3, w * 0.07, 6, last ? up : dn, ' rx="1"') + rect(x + w + 2.2, ly - 0.5, w * 0.045, 1, '#ffffff', op(0.85));
}

/** Münzstapel mit Rändelung, Glanz auf der Seite und geprägter Oberseite */
export function coinStack(c, x, yb, r, k, gold) {
  const ry = r * 0.34, t = r * 0.2, side = lin(c, [[0, darken(gold, 0.3)], [0.3, lighten(gold, 0.35)], [0.55, gold], [1, darken(gold, 0.4)]], { x2: 1, y2: 0 });
  let s = ell(x, yb, r * 1.15, ry * 1.1, '#000000', op(0.18)), knurl = '';
  for (let j = 0; j < k; j++) {
    const yy = yb - j * t;
    s += path(`M${n(x - r)} ${n(yy - t)}v${n(t)}a${n(r)} ${n(ry)} 0 0 0 ${n(2 * r)} 0v${n(-t)}z`, side);
    if (r > 7 && j % 2 === 0) for (let q = -3; q <= 3; q++) knurl += `M${n(x + (q / 4) * r)} ${n(yy - t * 0.85 + Math.sqrt(1 - (q / 4) ** 2) * ry)}v${n(t * 0.7)}`;
  }
  const top = yb - k * t;
  s += ell(x, top, r, ry, lighten(gold, 0.15)) + ell(x, top, r * 0.78, ry * 0.78, 'none', ` stroke="${darken(gold, 0.2)}" stroke-width="${n(Math.max(0.4, r * 0.05))}"`) + ell(x - r * 0.15, top - ry * 0.2, r * 0.35, ry * 0.25, '#ffffff', op(0.35));
  return s + (knurl ? path(knurl, 'none', ` stroke="${darken(gold, 0.35)}" stroke-width="0.35"${op(0.6)}`) : '');
}
/** kleiner Funkelstern */
export const sparkle = (x, y, r, col = '#ffffff') => path(`M${n(x)} ${n(y - r)}Q${n(x)} ${n(y)} ${n(x + r)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y + r)}Q${n(x)} ${n(y)} ${n(x - r)} ${n(y)}Q${n(x)} ${n(y)} ${n(x)} ${n(y - r)}z`, col, op(0.9));
/** Monitor auf einem Schreibtisch, von hinten-schräg gesehen (Bildschirm zum Betrachter) */
export function monitor(c, x, yb, w, inner = '') {
  const h = w * 0.62, y = yb - h - w * 0.18;
  return rect(x - w * 0.04, yb - w * 0.18, w * 0.08, w * 0.18, c.P.dk) + rect(x - w * 0.2, yb - w * 0.03, w * 0.4, w * 0.03, c.P.dk)
    + rect(x - w / 2 - 1, y - 1, w + 2, h + 2, '#15181f', ' rx="1"') + rect(x - w / 2, y, w, h, once(c, 'mon', () => lin(c, [[0, '#1e3358'], [1, '#0d1628']]))) + inner + rect(x - w / 2, y, w, h, glassSheen(c));
}
