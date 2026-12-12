// Hauptmotive: Börse/Finanzen, Wetter/Klima, Handel/Logistik, Gesundheit. Je acht parametrische Motive.
import { n, rect, rrect, circ, ell, poly, path, line, pline, g, op, box, lin, rad } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { tower, house, hall, columns, tank, silo, flag, sign, emblem, windows, wall } from '../parts/build.js';
import { tree, fence, lamp, rock } from '../parts/props.js';
import { crowd, person } from '../parts/people.js';
import { freighter, truck, train, plane, forklift, container, car, tug } from '../parts/vehicles.js';
import { water } from '../parts/land.js';
import { lightning } from '../parts/weather.js';
import { shadow } from './a.js';
import { screenBack, sheen, glow, shadeV } from '../parts/light.js';
import { chartGrid, candles, coinStack, sparkle, monitor, audience } from '../parts/stage.js';

/** Kursverlauf als Linie (steigend bei guter Stimmung, fallend bei schlechter) */
function trendPts(c, x, y, w, h, k = 10) {
  const dir = c.mood > 0.15 ? -1 : c.mood < -0.15 ? 1 : c.r.sign() * 0.3;
  const a = [];
  let v = 0.5;
  for (let i = 0; i <= k; i++) { v = Math.max(0, Math.min(1, v + dir * 0.06 + c.r.range(-0.12, 0.12))); a.push(x + (w * i) / k, y + h * v); }
  return a;
}
const upCol = (c) => (c.mood < -0.15 ? '#e0524a' : '#3fbf7f');
/** Stier oder Bär als stilisierte Skulptur aus Flächen (eigene Formen) */
function beast(c, x, yb, s, bull) {
  const P = c.P, col = c.r.pick([mix('#b07a3a', P.a2, 0.3), mix('#6e7782', P.lt, 0.2), mix(P.dk, P.a3, 0.3)]);
  const hi = lighten(col, 0.25), lo = darken(col, 0.25), d = c.r.sign();
  let body;
  if (bull) body = poly([-0.9, -0.55, -0.4, -0.75, 0.35, -0.7, 0.75, -0.95, 1.05, -0.8, 1.0, -0.5, 0.8, -0.35, 0.7, 0, 0.5, 0, 0.45, -0.3, -0.45, -0.3, -0.55, 0, -0.75, 0, -0.8, -0.35, -1.05, -0.45], col)
    + poly([0.75, -0.95, 0.68, -1.15, 0.85, -1.0], hi) + poly([0.98, -0.85, 1.12, -1.08, 1.08, -0.82], hi) + poly([-0.4, -0.75, 0.35, -0.7, 0.2, -0.45, -0.3, -0.5], hi, op(0.6)) + poly([-1.05, -0.45, -1.25, -0.25, -1.0, -0.4], lo);
  else body = poly([-1.0, -0.45, -0.7, -0.75, 0.2, -0.8, 0.6, -0.65, 0.95, -0.55, 1.1, -0.4, 0.95, -0.3, 0.7, -0.3, 0.65, 0, 0.45, 0, 0.4, -0.25, -0.5, -0.25, -0.55, 0, -0.75, 0, -0.85, -0.3], col)
    + circ(0.88, -0.66, 0.07, lo) + poly([-0.7, -0.75, 0.2, -0.8, 0.1, -0.55, -0.6, -0.5], hi, op(0.6));
  const ped = rect(x - s * 1.25, yb - s * 0.12, s * 2.5, s * 0.12, mix(P.lt, P.dk, 0.35)) + rect(x - s * 1.15, yb - s * 0.42, s * 2.3, s * 0.3, mix(P.lt, P.far, 0.3));
  return shadow(c, x, yb, s * 3) + ped + `<g transform="translate(${n(x)} ${n(yb - s * 0.42)}) scale(${n(s * d)} ${n(s)})">${body}</g>`;
}

export const boerse = [
  { k: 'parkett', room: true, label: 'Handelssaal mit Kurstafeln', people: 0, center: true, f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 1.8, o.y - o.s * 1.4, o.s * 3.6, o.s * 0.9, mix(P.dk, P.a3, 0.2));
    for (let i = 0; i < 3; i++) {
      const x = o.x - o.s * 1.7 + i * o.s * 1.15;
      s += screenBack(c, x, o.y - o.s * 1.32, o.s * 1.05, o.s * 0.72) + pline(trendPts(c, x + 3, o.y - o.s * 1.25, o.s * 1.05 - 6, o.s * 0.55), i === 1 ? upCol(c) : c.r.pick([P.a2, '#7fd4ff']), 1.2) + sheen(c, x, o.y - o.s * 1.32, o.s * 1.05, o.s * 0.72);
    }
    s += rect(o.x - o.s * 1.8, o.y - o.s * 0.5, o.s * 3.6, o.s * 0.06, P.a2, op(0.8));
    s += crowd(c, o.x - o.s * 1.7, o.x + o.s * 1.7, o.y, o.s * 0.42, c.r.int(6, 10), { pose: () => c.r.pick(['arm', 'phone', 'stand', 'case']) });
    return s;
  } },
  { k: 'stier', label: 'Stier-Skulptur vor der Börse', tods: ['dawn', 'day', 'dusk', 'night', 'snow', 'fog', 'overcast'], f(c, o) { return columns(c, o.x - o.s * 1.4, o.y - o.s * 0.3, o.s * 2.8, o.s * 0.9, {}) + beast(c, o.x, o.y, o.s * 0.5, true); } },
  { k: 'baer', label: 'Bären-Skulptur vor der Börse', tods: ['dusk', 'night', 'overcast', 'storm', 'rain', 'fog', 'snow'], f(c, o) { return columns(c, o.x - o.s * 1.4, o.y - o.s * 0.3, o.s * 2.8, o.s * 0.9, {}) + beast(c, o.x, o.y, o.s * 0.5, false); } },
  { k: 'laufschrift', label: 'Kurstafel mit Laufschrift', center: true, f(c, o) {
    const P = c.P, w = o.s * 2.6, h = o.s * 0.8, x = o.x - w / 2, y = o.y - o.s * 1.2;
    let s = rect(o.x - 2, y + h, 4, o.y - y - h, P.dk) + rect(o.x - o.s * 0.3, o.y - 3, o.s * 0.6, 3, P.dk) + screenBack(c, x, y, w, h);
    s += chartGrid(c, x + 4, y + h * 0.08, w - 8, h * 0.62, 3);
    const bars = 14;
    for (let i = 0; i < bars; i++) { const bh = h * 0.6 * c.r.range(0.15, 1), up = c.r() < (c.mood > 0 ? 0.75 : c.mood < 0 ? 0.25 : 0.5); s += rect(x + 4 + i * ((w - 8) / bars), y + h * 0.7 - bh, (w - 8) / bars - 2, bh, up ? '#3fbf7f' : '#e0524a', op(0.9)); }
    s += path(Array.from({ length: 10 }, (_, i) => box(x + 4 + i * (w - 8) / 10, y + h * 0.8, (w - 8) / 10 - 4, h * 0.08)).join(''), P.a2, op(0.85));
    return s + sheen(c, x, y, w, h);
  } },
  { k: 'muenzen', label: 'Münzstapel', center: true, people: 0, f(c, o) {
    const P = c.P, gold = mix(P.a2, '#e3b341', 0.65), k = c.r.int(3, 6), r = o.s * 0.19;
    let s = '';
    // Kurve als leuchtendes Band hinter den Stapeln
    const tp = trendPts(c, o.x - o.s * 1.3, o.y - o.s * 1.25, o.s * 2.6, o.s * 0.5, 7);
    s += pline(tp, upCol(c), 5, ` stroke-linejoin="round"${op(0.18)}`) + pline(tp, upCol(c), 1.8, ' stroke-linejoin="round"') + circ(tp[tp.length - 2], tp[tp.length - 1], 2.4, upCol(c)) + glow(c, tp[tp.length - 2], tp[tp.length - 1], o.s * 0.2, 0.7);
    for (let i = 0; i < k; i++) {
      const x = o.x + (i - (k - 1) / 2) * o.s * 0.45, hh = c.mood < -0.15 ? k - i : i + 1 + c.r.int(0, 2);
      s += coinStack(c, x, o.y + (i % 2) * o.s * 0.05, r, hh * 2 + 1, mix(gold, P.a2, (i % 3) * 0.1));
    }
    // einzelne Münze liegend vorn, Funkeln
    s += coinStack(c, o.x + o.s * (c.r.chance(0.5) ? -1 : 1) * ((k + 1) / 2) * 0.45, o.y + o.s * 0.12, r * 0.9, 1, gold);
    for (let i = 0; i < 3; i++) s += sparkle(o.x + c.r.range(-1.2, 1.2) * o.s, o.y - c.r.range(0.3, 1.1) * o.s, c.r.range(1.5, 3.2));
    return s;
  } },
  { k: 'bankfassade', label: 'Fassade der Zentralbank', f(c, o) {
    const P = c.P;
    return shadow(c, o.x, o.y, o.s * 2.8) + tower(c, o.x - o.s * 1.1, o.y - o.s * 0.6, o.s * 2.2, o.s * 0.7, { col: mix(P.lt, P.far, 0.2), win: 'grid', roof: 'flat' }) + columns(c, o.x - o.s * 1.3, o.y, o.s * 2.6, o.s * 0.8, { cols: c.r.int(5, 8) }) + emblem(c, o.x, o.y - o.s * 0.8, o.s * 0.08, P.a3, c.r.int(0, 2));
  } },
  { k: 'kerzen', room: true, label: 'Kerzenchart an der Wand', center: true, people: 0, f(c, o) {
    const P = c.P, w = o.s * 2.8, h = o.s * 1.1, x = o.x - w / 2, y = o.y - h - o.s * 0.25;
    const bias = c.mood > 0.15 ? -0.05 : c.mood < -0.15 ? 0.05 : 0;
    let s = screenBack(c, x, y, w, h) + chartGrid(c, x + w * 0.06, y + h * 0.08, w * 0.84, h * 0.84) + candles(c, x + w * 0.07, y + h * 0.1, w * 0.82, h * 0.8, c.r.int(16, 24), bias) + sheen(c, x, y, w, h);
    // Händlertische im Vordergrund: Monitore mit kleinen Kurven, Köpfe von hinten
    const dy = c.H - c.H * 0.1;
    s += rect(0, dy, c.W, c.H - dy, lin(c, [[0, mix(P.dk, P.a3, 0.3)], [1, darken(P.dk, 0.3)]])) + rect(0, dy, c.W, 0.8, lighten(P.a3, 0.3), op(0.5));
    for (let i = 0, k = c.r.int(3, 5); i < k; i++) {
      const mx = ((i + 0.5) / k) * c.W + c.r.range(-8, 8), mw = c.H * 0.16, my = dy - mw * 0.62 - mw * 0.18;
      s += monitor(c, mx, dy, mw, pline(trendPts(c, mx - mw * 0.42, my + mw * 0.1, mw * 0.84, mw * 0.42, 6), c.r.chance(0.5) ? '#3fd18a' : '#ff5a52', 0.7));
    }
    return s + audience(c, c.H + 2, c.H * 0.16, c.r.int(3, 5));
  } },
  { k: 'tresor', room: true, label: 'Tresortür', center: true, people: 0, f(c, o) {
    const P = c.P, r = o.s * 0.62, col = mix('#8d98a5', P.lt, 0.2), cy = o.y - r - o.s * 0.15, steel = mix(P.mid, P.dk, 0.4);
    // Stahlwand mit Platten und Nieten
    const wx = o.x - o.s * 1.6, wy = o.y - o.s * 1.5, ww = o.s * 3.2, wh = o.s * 1.5;
    let s = rect(wx, wy, ww, wh, lin(c, [[0, lighten(steel, 0.12)], [1, darken(steel, 0.2)]])), d = '', rv = '';
    for (let i = 1; i < 4; i++) d += `M${n(wx + (ww * i) / 4)} ${n(wy)}v${n(wh)}`;
    d += `M${n(wx)} ${n(wy + wh / 2)}h${n(ww)}`;
    for (let i = 0; i <= 4; i++) for (const yy of [wy + 3, wy + wh / 2 + 3, wy + wh - 3]) rv += `M${n(wx + (ww * i) / 4 + (i ? -3 : 3) - 0.7)} ${n(yy)}a.7 .7 0 1 0 1.4 0a.7 .7 0 1 0-1.4 0z`;
    s += path(d, 'none', ` stroke="${darken(steel, 0.35)}" stroke-width="0.8"`) + path(rv, lighten(steel, 0.35), op(0.8)) + rect(wx, wy, ww, wh, shadeV(c));
    // Tür: Rahmen, Scharniere, gebürsteter Stahl, Bolzenkranz, Speichenrad mit Glanz
    s += circ(o.x, cy, r * 1.16, darken(col, 0.45)) + circ(o.x, cy, r * 1.08, lin(c, [[0, darken(col, 0.1)], [1, darken(col, 0.4)]], { x2: 1, y2: 1 }));
    s += rect(o.x + r * 1.02, cy - r * 0.6, r * 0.14, r * 0.3, darken(col, 0.3)) + rect(o.x + r * 1.02, cy + r * 0.3, r * 0.14, r * 0.3, darken(col, 0.3));
    s += circ(o.x, cy, r, rad(c, [[0, lighten(col, 0.35)], [0.7, col], [1, darken(col, 0.25)]], { cx: 0.4, cy: 0.35, r: 0.7 }));
    let bolts = '';
    for (let i = 0; i < 16; i++) { const t = (i / 16) * Math.PI * 2, bx = o.x + Math.cos(t) * r * 0.88, by = cy + Math.sin(t) * r * 0.88, br = r * 0.035; bolts += `M${n(bx - br)} ${n(by)}a${n(br)} ${n(br)} 0 1 0 ${n(2 * br)} 0a${n(br)} ${n(br)} 0 1 0 ${n(-2 * br)} 0z`; }
    s += path(bolts, darken(col, 0.35)) + circ(o.x, cy, r * 0.7, 'none', ` stroke="${darken(col, 0.25)}" stroke-width="${n(Math.max(0.6, r * 0.02))}"`);
    let spokes = '';
    for (let i = 0; i < 6; i++) { const t = (i / 6) * Math.PI * 2 + 0.3; spokes += `M${n(o.x)} ${n(cy)}L${n(o.x + Math.cos(t) * r * 0.48)} ${n(cy + Math.sin(t) * r * 0.48)}`; }
    s += path(spokes, 'none', ` stroke="${darken(col, 0.45)}" stroke-width="${n(r * 0.06)}" stroke-linecap="round"`) + path(spokes, 'none', ` stroke="${lighten(col, 0.4)}" stroke-width="${n(r * 0.02)}" stroke-linecap="round"${op(0.6)}`);
    s += circ(o.x, cy, r * 0.5, 'none', ` stroke="${darken(col, 0.4)}" stroke-width="${n(r * 0.05)}"`) + circ(o.x, cy, r * 0.13, mix(P.a2, '#e3b341', 0.6)) + circ(o.x - r * 0.04, cy - r * 0.04, r * 0.05, '#ffffff', op(0.6));
    s += path(`M${n(o.x - r * 0.75)} ${n(cy - r * 0.35)}a${n(r * 0.85)} ${n(r * 0.85)} 0 0 1 ${n(r * 0.7)} ${n(-r * 0.5)}`, 'none', ` stroke="#ffffff" stroke-width="${n(r * 0.05)}" stroke-linecap="round"${op(0.35)}`);
    // Goldbarren davor
    const gold = mix(P.a2, '#e3b341', 0.65), gx = o.x + (c.r.chance(0.5) ? -1 : 1) * o.s * 1.15, gb = o.y - o.s * 0.02;
    for (const [dx, dy] of [[-1, 0], [0, 0], [1, 0], [-0.5, -1], [0.5, -1], [0, -2]]) { const bx = gx + dx * o.s * 0.2, by = gb + dy * o.s * 0.09; s += path(`M${n(bx - o.s * 0.1)} ${n(by)}l${n(o.s * 0.03)} ${n(-o.s * 0.09)}h${n(o.s * 0.14)}l${n(o.s * 0.03)} ${n(o.s * 0.09)}z`, lin(c, [[0, lighten(gold, 0.3)], [1, darken(gold, 0.25)]])) + rect(bx - o.s * 0.07, by - o.s * 0.09, o.s * 0.14, 0.6, '#fff6c8', op(0.8)); }
    return s + sparkle(gx + o.s * 0.1, gb - o.s * 0.25, 2.5);
  } },
];

export const wetter = [
  { k: 'gewitter', label: 'Gewitter über den Feldern', tods: ['storm', 'rain', 'night', 'dusk', 'overcast', 'day', 'dawn'], f(c, o) {
    let s = '';
    for (let i = 0; i < 2; i++) s += lightning(c, c.r.range(0.15, 0.85) * c.W, c.hz * 0.1, c.hz + 4);
    s += tree(c, o.x, o.y, o.s * 1.1, 'round') + house(c, o.x + o.s * 0.5, o.y, o.s * 0.6, o.s * 0.4);
    return s;
  } },
  { k: 'duerre', label: 'Ausgetrockneter Boden', tods: ['day', 'dusk', 'dawn', 'fog', 'overcast', 'night'], base: 0.7, f(c, o) {
    const P = c.P, col = mix('#c9a26a', P.ground, 0.3);
    let s = rect(0, c.hz + (c.H - c.hz) * 0.3, c.W, c.H, col);
    let d = '';
    for (let i = 0; i < 26; i++) { const x = c.r() * c.W, y = c.hz + (c.H - c.hz) * c.r.range(0.35, 1); d += `M${n(x)} ${n(y)}l${n(c.r.range(-12, 12))} ${n(c.r.range(-3, 3))}l${n(c.r.range(-10, 10))} ${n(c.r.range(2, 6))}`; }
    s += path(d, 'none', ` stroke="${darken(col, 0.35)}" stroke-width="0.8"`);
    s += rect(o.x - 1.2, o.y - o.s * 0.9, 2.4, o.s * 0.9, P.dk) + pline([o.x, o.y - o.s * 0.6, o.x - o.s * 0.3, o.y - o.s * 0.85, o.x - o.s * 0.4, o.y - o.s * 0.95], P.dk, 1.2) + pline([o.x, o.y - o.s * 0.75, o.x + o.s * 0.35, o.y - o.s * 1.0], P.dk, 1.2);
    s += circ(c.sunX, c.sunY, c.H * 0.09, '#fff3c4', op(0.5));
    return s;
  } },
  { k: 'hochwasser', label: 'Hochwasser in der Siedlung', tods: ['rain', 'overcast', 'storm', 'fog', 'dawn', 'day', 'dusk', 'night'], base: 0.6, f(c, o) {
    const P = c.P; let s = '';
    let x = o.x - o.s * 1.6;
    while (x < o.x + o.s * 1.6) { const w = o.s * c.r.range(0.4, 0.6); s += house(c, x, o.y, w, w * 0.75); x += w + o.s * 0.1; }
    s += water(c, o.y - o.s * 0.2, c.H, { lines: 12 });
    s += path(`M${n(o.x - o.s * 0.4)} ${n(o.y + o.s * 0.15)}h${n(o.s * 0.8)}l${n(-o.s * 0.12)} ${n(o.s * 0.12)}h${n(-o.s * 0.56)}z`, P.a1) + person(c, o.x, o.y + o.s * 0.15, o.s * 0.35, { pose: 'stand' });
    return s;
  } },
  { k: 'hitze', label: 'Hitzewelle mit Thermometer', tods: ['day', 'dusk', 'dawn', 'night', 'overcast', 'fog'], center: true, f(c, o) {
    const P = c.P, h = o.s * 1.1, x = o.x;
    let s = circ(c.sunX, c.sunY, c.H * 0.12, '#ffe39a', op(0.55));
    s += rrect(x - o.s * 0.1, o.y - h, o.s * 0.2, h, o.s * 0.1, P.lt) + circ(x, o.y - o.s * 0.05, o.s * 0.16, '#e0524a') + rect(x - o.s * 0.05, o.y - h * 0.85, o.s * 0.1, h * 0.8, '#e0524a');
    s += path(Array.from({ length: 7 }, (_, i) => box(x + o.s * 0.12, o.y - h * (0.25 + i * 0.1), o.s * 0.08, 0.8)).join(''), P.dk);
    let d = '';
    for (let i = 0; i < 5; i++) d += `M${n(c.r() * c.W)} ${n(c.hz + (c.H - c.hz) * c.r())}q4 -3 8 0t8 0`;
    return s + path(d, 'none', ` stroke="#ffffff" stroke-width="0.8"${op(0.5)}`);
  } },
  { k: 'schneesturm', label: 'Verschneite Straße mit Räumfahrzeug', tods: ['snow', 'night', 'overcast', 'fog', 'dawn', 'dusk', 'day'], f(c, o) {
    const P = c.P;
    let s = rect(0, o.y - o.s * 0.1, c.W, c.H, '#eef2f7', op(0.85));
    s += truck(c, o.x, o.y, o.s * 1.3, mix(P.a2, '#f2b53a', 0.6), 1, false) + poly([o.x + o.s * 0.68, o.y - o.s * 0.3, o.x + o.s * 0.95, o.y - o.s * 0.15, o.x + o.s * 0.95, o.y, o.x + o.s * 0.65, o.y], P.dk);
    s += circ(o.x + o.s * 0.4, o.y - o.s * 0.42, 1.8, '#ffb020') + circ(o.x + o.s * 0.4, o.y - o.s * 0.42, 6, '#ffb020', op(0.3));
    for (let i = 0; i < 4; i++) s += tree(c, c.r() * c.W, o.y - o.s * 0.05, o.s * c.r.range(0.5, 0.8), 'pine');
    return s;
  } },
  { k: 'regenbogen', label: 'Regenbogen nach dem Schauer', tods: ['day', 'rain', 'overcast', 'dawn', 'dusk', 'storm'], f(c, o) {
    const cols = ['#e05a5a', '#f0a050', '#f2d65a', '#6cc070', '#5aa0e0', '#8a6ad0'], r = o.s * 1.6;
    let s = g(cols.map((col, i) => path(`M${n(o.x - r + i * 4)} ${n(c.hz + 6)}a${n(r - i * 4)} ${n(r - i * 4)} 0 0 1 ${n(2 * (r - i * 4))} 0`, 'none', ` stroke="${col}" stroke-width="4"`)).join(''), op(0.6));
    s += tree(c, o.x - o.s * 0.8, o.y, o.s * 0.7) + tree(c, o.x + o.s, o.y, o.s * 0.5, 'poplar');
    return s;
  } },
  { k: 'windhose', label: 'Sturmböen in der Allee', tods: ['storm', 'overcast', 'rain', 'dusk', 'day', 'dawn', 'night'], f(c, o) {
    const P = c.P; let s = '';
    for (let i = 0; i < 5; i++) { const x = o.x + (i - 2) * o.s * 0.6; s += `<g transform="rotate(${n(c.wind * 14 + c.r.range(-4, 4))} ${n(x)} ${n(o.y)})">${tree(c, x, o.y, o.s * c.r.range(0.8, 1.1), c.r.pick(['round', 'poplar', 'birch']))}</g>`; }
    let d = '';
    for (let i = 0; i < 8; i++) { const y = c.r.range(0.2, 0.9) * c.H, x = c.r() * c.W; d += `M${n(x)} ${n(y)}q20 -6 40 0t40 0`; }
    s += path(d, 'none', ` stroke="#ffffff" stroke-width="1"${op(0.45)}`);
    for (let i = 0; i < 12; i++) s += ell(c.r() * c.W, c.r() * c.H * 0.9, 1.6, 0.8, c.r.pick([P.a2, P.a1, P.leaf]));
    return s;
  } },
  { k: 'wetterstation', label: 'Wetterstation mit Windmesser', center: true, f(c, o) {
    const P = c.P, h = o.s * 1.2;
    let s = rect(o.x - 0.8, o.y - h, 1.6, h, P.dk) + rect(o.x - o.s * 0.5, o.y - o.s * 0.4, o.s * 0.4, o.s * 0.3, P.lt) + path(Array.from({ length: 4 }, (_, i) => box(o.x - o.s * 0.48, o.y - o.s * (0.36 - i * 0.07), o.s * 0.36, 1)).join(''), darken(P.lt, 0.3));
    for (let i = 0; i < 3; i++) { const t = (i / 3) * Math.PI * 2 + c.r(); s += line(o.x, o.y - h, o.x + Math.cos(t) * o.s * 0.2, o.y - h + Math.sin(t) * o.s * 0.07, P.dk, 0.8) + circ(o.x + Math.cos(t) * o.s * 0.2, o.y - h + Math.sin(t) * o.s * 0.07, o.s * 0.05, P.a1); }
    s += poly([o.x, o.y - h * 0.8, o.x + o.s * 0.4 * (c.wind >= 0 ? 1 : -1), o.y - h * 0.78, o.x, o.y - h * 0.72], '#ef7d32') + fence(c, o.x - o.s, o.x + o.s, o.y, o.s * 0.15);
    return s;
  } },
];

export const handel = [
  { k: 'container', label: 'Containerstapel', f(c, o) {
    const P = c.P, cols = [P.a1, P.a2, P.a3, mix(P.a1, P.dk, 0.3), mix(P.a3, P.lt, 0.3), mix(P.a2, P.dk, 0.2)]; let s = shadow(c, o.x, o.y, o.s * 3);
    for (let i = 0; i < 5; i++) { const hh = c.r.int(1, 4); for (let j = 0; j < hh; j++) s += container(c, o.x - o.s * 1.3 + i * o.s * 0.52, o.y - j * o.s * 0.21, o.s * 0.5, cols[(i + j * 2) % cols.length]); }
    return s;
  } },
  { k: 'kran', label: 'Containerbrücke mit Frachter', base: 0.7, f(c, o) {
    const P = c.P, col = c.r.pick([P.a1, mix(P.a1, P.dk, 0.2), P.lt]), h = o.s * 1.4;
    let s = water(c, o.y - o.s * 0.15, c.H, { lines: 6 }) + freighter(c, o.x, o.y + o.s * 0.15, o.s * 2.4, c.r.sign());
    s += path(`M${n(o.x - o.s * 0.5)} ${n(o.y - o.s * 0.2)}v${n(-h)}M${n(o.x + o.s * 0.1)} ${n(o.y - o.s * 0.2)}v${n(-h)}M${n(o.x - o.s * 0.7)} ${n(o.y - o.s * 0.2 - h * 0.8)}h${n(o.s * 1.8)}M${n(o.x - o.s * 0.5)} ${n(o.y - o.s * 0.2 - h)}l${n(o.s * 0.3)} ${n(h * 0.2)}l${n(o.s * 0.3)} ${n(-h * 0.2)}`, 'none', ` stroke="${col}" stroke-width="${n(o.s * 0.06)}"`);
    s += rect(o.x + o.s * 0.5, o.y - o.s * 0.2 - h * 0.78, o.s * 0.14, o.s * 0.1, P.dk) + line(o.x + o.s * 0.57, o.y - o.s * 0.2 - h * 0.7, o.x + o.s * 0.57, o.y - o.s * 0.5, P.dk, 0.6) + container(c, o.x + o.s * 0.37, o.y - o.s * 0.42, o.s * 0.4, P.a2);
    return s;
  } },
  { k: 'lkw', label: 'Lkw-Kolonne auf der Autobahn', base: 0.78, f(c, o) {
    const P = c.P;
    let s = rect(0, o.y - o.s * 0.25, c.W, o.s * 0.4, mix(P.dk, P.mid, 0.4)) + path(`M0 ${n(o.y - o.s * 0.05)}H${n(c.W)}`, 'none', ` stroke="${P.lt}" stroke-width="1" stroke-dasharray="10 8"`);
    const k = c.r.int(2, 4), dir = c.r.sign();
    for (let i = 0; i < k; i++) s += truck(c, o.x + (i - (k - 1) / 2) * o.s * 1.1, o.y - o.s * 0.08, o.s * 0.95, undefined, dir);
    return s;
  } },
  { k: 'gueterzug', label: 'Güterzug', base: 0.72, f(c, o) {
    const P = c.P, y = o.y;
    let s = rect(0, y, c.W, o.s * 0.06, mix(P.dk, P.mid, 0.3)) + path(Array.from({ length: 40 }, (_, i) => box(i * 9, y + o.s * 0.06, 5, 1.5)).join(''), P.dk, op(0.6));
    s += train(c, o.x - o.s * 2.2, y, o.s * 4.4, c.r.int(5, 8), c.r.pick(['cont', 'tank']));
    for (let x = c.r() * 40; x < c.W; x += 60) s += rect(x, y - o.s * 0.75, 1.2, o.s * 0.75, P.dk);
    return s + line(0, y - o.s * 0.7, c.W, y - o.s * 0.7, P.dk, 0.5);
  } },
  { k: 'hafen', label: 'Frachthafen mit Schlepper', base: 0.6, f(c, o) {
    let s = water(c, c.hz, c.H, { lines: 10 }) + freighter(c, o.x, o.y, o.s * 2.6, c.r.sign()) + tug(c, o.x + o.s * 1.3, o.y + o.s * 0.3, o.s * 0.5, -1);
    return s;
  } },
  { k: 'lager', label: 'Logistikzentrum mit Gabelstapler', f(c, o) {
    const P = c.P;
    let s = shadow(c, o.x, o.y, o.s * 3) + hall(c, o.x - o.s * 1.4, o.y, o.s * 2.8, o.s * 0.6, { k: 'box', col: mix(P.lt, P.a3, 0.2) });
    for (let i = 0; i < 5; i++) s += rect(o.x - o.s * 1.3 + i * o.s * 0.55, o.y - o.s * 0.35, o.s * 0.4, o.s * 0.35, darken(P.lt, 0.35));
    s += forklift(c, o.x + o.s * 0.8, o.y + o.s * 0.15, o.s * 0.35) + truck(c, o.x - o.s * 0.6, o.y + o.s * 0.18, o.s * 0.8);
    return s;
  } },
  { k: 'frachtflug', label: 'Frachtflugzeug beim Start', f(c, o) {
    const P = c.P, dir = c.r.sign();
    let s = rect(0, o.y - o.s * 0.04, c.W, o.s * 0.08, mix(P.dk, P.mid, 0.4)) + path(`M0 ${n(o.y)}H${n(c.W)}`, 'none', ` stroke="${P.lt}" stroke-width="0.8" stroke-dasharray="12 10"`);
    s += plane(c, o.x, o.y - o.s * 0.6, o.s * 1.8, dir, 10);
    for (let i = 0; i < 4; i++) s += container(c, o.x - o.s * 1.4 + i * o.s * 0.3, o.y + o.s * 0.15, o.s * 0.28, c.r.pick([P.a1, P.a2, P.a3]));
    return s;
  } },
  { k: 'zoll', label: 'Zollstation an der Grenze', f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 1.3, o.y - o.s * 0.85, o.s * 2.6, o.s * 0.12, mix(P.a3, P.dk, 0.2)) + rect(o.x - o.s * 1.2, o.y - o.s * 0.73, 3, o.s * 0.73, P.dk) + rect(o.x + o.s * 1.2 - 3, o.y - o.s * 0.73, 3, o.s * 0.73, P.dk);
    s += rect(o.x - o.s * 0.2, o.y - o.s * 0.5, o.s * 0.4, o.s * 0.5, P.lt) + rect(o.x - o.s * 0.15, o.y - o.s * 0.45, o.s * 0.3, o.s * 0.15, P.winCar);
    s += truck(c, o.x - o.s * 0.75, o.y, o.s * 0.9, undefined, 1) + truck(c, o.x + o.s * 0.75, o.y, o.s * 0.9, undefined, -1);
    for (let i = 0; i < 6; i++) s += circ(o.x - o.s * 1.1 + i * o.s * 0.44, o.y - o.s * 0.8, 1.2, i % 2 ? '#3fbf7f' : '#ffb020');
    return s;
  } },
];

/** Gesundheits-Zeichen: grünes Herz mit Plus (kein Rotes Kreuz) */
const healthMark = (c, x, y, r) => circ(x, y, r, '#2f9e7a') + path(`${box(x - r * 0.15, y - r * 0.55, r * 0.3, r * 1.1)}${box(x - r * 0.55, y - r * 0.15, r * 1.1, r * 0.3)}`, '#ffffff');

export const gesundheit = [
  { k: 'klinik', label: 'Klinikum', f(c, o) {
    const P = c.P, col = mix(P.lt, '#ffffff', 0.4);
    let s = shadow(c, o.x, o.y, o.s * 3) + tower(c, o.x - o.s * 1.3, o.y, o.s * 1.2, o.s * 0.95, { col, win: 'band', roof: 'flat' }) + tower(c, o.x - o.s * 0.1, o.y, o.s * 1.4, o.s * 0.6, { col: mix(col, P.a3, 0.15), win: 'grid' });
    s += healthMark(c, o.x - o.s * 0.7, o.y - o.s * 1.08, o.s * 0.12) + rect(o.x + o.s * 0.2, o.y - o.s * 0.2, o.s * 0.5, o.s * 0.2, mix(P.a3, P.dk, 0.3));
    return s;
  } },
  { k: 'apotheke', label: 'Apotheke in der Einkaufsstraße', f(c, o) {
    const P = c.P, w = o.s * 1.4, h = o.s * 0.9;
    let s = rect(o.x - w / 2, o.y - h, w, h, wall(c, c.r.int(0, 7))) + rect(o.x - w * 0.42, o.y - h * 0.5, w * 0.84, h * 0.5, c.T.night ? c.P.lamp : P.win);
    s += rect(o.x - w * 0.45, o.y - h * 0.62, w * 0.9, h * 0.1, '#2f9e7a') + healthMark(c, o.x + w * 0.62, o.y - h * 0.75, o.s * 0.13) + rect(o.x + w * 0.5, o.y - h * 0.75, w * 0.08, 1.4, P.dk);
    for (let i = 0; i < 4; i++) s += rrect(o.x - w * 0.35 + i * w * 0.18, o.y - h * 0.3, w * 0.08, h * 0.16, 1.5, c.r.pick([P.a1, P.a2, P.lt]));
    return s;
  } },
  { k: 'labor', room: true, label: 'Labor mit Glaskolben', center: true, people: 0, f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 1.7, o.y - o.s * 1.4, o.s * 3.4, o.s * 1.4, mix(P.lt, P.far, 0.5), op(0.9)) + rect(o.x - o.s * 1.6, o.y - o.s * 0.4, o.s * 3.2, o.s * 0.06, P.dk);
    for (let i = 0; i < 4; i++) {
      const x = o.x - o.s * 1.1 + i * o.s * 0.75, col = c.r.pick([P.a1, P.a2, P.a3, '#5ec7b0']), r = o.s * c.r.range(0.12, 0.2);
      s += path(`M${n(x - r * 0.3)} ${n(o.y - o.s * 0.4 - r * 2.6)}v${n(r)}l${n(-r * 0.7)} ${n(r * 1.4)}a${n(r * 0.3)} ${n(r * 0.3)} 0 0 0 ${n(r * 0.3)} ${n(r * 0.2)}h${n(r * 1.4)}a${n(r * 0.3)} ${n(r * 0.3)} 0 0 0 ${n(r * 0.3)} ${n(-r * 0.2)}l${n(-r * 0.7)} ${n(-r * 1.4)}v${n(-r)}z`, 'rgba(255,255,255,0.55)') + rect(x - r * 0.8, o.y - o.s * 0.4 - r * 0.6, r * 1.6, r * 0.5, col, op(0.85));
    }
    s += person(c, o.x + o.s * 1.2, o.y, o.s * 0.8, { pose: 'stand', col: mix(P.lt, '#ffffff', 0.5) });
    return s;
  } },
  { k: 'mikroskop', room: true, label: 'Mikroskop im Forschungslabor', center: true, people: 0, f(c, o) {
    const P = c.P, col = mix(P.lt, P.dk, 0.15);
    let s = rect(o.x - o.s * 1.7, o.y - o.s * 1.4, o.s * 3.4, o.s * 1.4, mix(P.a3, P.lt, 0.6), op(0.9));
    s += rect(o.x - o.s * 0.4, o.y - o.s * 0.12, o.s * 0.8, o.s * 0.12, P.dk) + path(`M${n(o.x + o.s * 0.2)} ${n(o.y - o.s * 0.12)}v${n(-o.s * 0.5)}q0 ${n(-o.s * 0.3)} ${n(-o.s * 0.3)} ${n(-o.s * 0.4)}`, 'none', ` stroke="${col}" stroke-width="${n(o.s * 0.12)}" stroke-linecap="round"`);
    s += `<g transform="rotate(-25 ${n(o.x - o.s * 0.15)} ${n(o.y - o.s * 0.8)})">${rect(o.x - o.s * 0.22, o.y - o.s * 1.1, o.s * 0.14, o.s * 0.55, P.dk)}</g>` + rect(o.x - o.s * 0.3, o.y - o.s * 0.4, o.s * 0.5, o.s * 0.05, P.dk);
    s += circ(o.x + o.s * 0.9, o.y - o.s * 0.9, o.s * 0.3, 'rgba(255,255,255,0.4)') + circ(o.x + o.s * 0.85, o.y - o.s * 0.95, o.s * 0.06, '#5ec7b0') + circ(o.x + o.s * 1.0, o.y - o.s * 0.82, o.s * 0.05, P.a1);
    return s;
  } },
  { k: 'kapseln', room: true, label: 'Arzneikapseln', center: true, people: 0, f(c, o) {
    const P = c.P; let s = shadow(c, o.x, o.y, o.s * 2.4);
    for (let i = 0; i < 6; i++) {
      const x = o.x + c.r.range(-1.2, 1.2) * o.s, y = o.y - c.r.range(0.05, 0.25) * o.s, ang = c.r.range(-60, 60), w = o.s * 0.5, h = o.s * 0.2, col = c.r.pick([P.a1, P.a2, P.a3, '#5ec7b0']);
      s += `<g transform="rotate(${n(ang)} ${n(x)} ${n(y)})">${rrect(x - w / 2, y - h / 2, w, h, h / 2, P.lt)}${path(`M${n(x)} ${n(y - h / 2)}h${n(w / 2 - h / 2)}a${n(h / 2)} ${n(h / 2)} 0 0 1 0 ${n(h)}h${n(-w / 2 + h / 2)}z`, col)}</g>`;
    }
    s += rrect(o.x - o.s * 0.3, o.y - o.s * 1.1, o.s * 0.6, o.s * 0.8, 3, mix(P.a3, '#ffffff', 0.5)) + rect(o.x - o.s * 0.34, o.y - o.s * 1.2, o.s * 0.68, o.s * 0.15, P.a3) + healthMark(c, o.x, o.y - o.s * 0.7, o.s * 0.15);
    return s;
  } },
  { k: 'rettungswagen', label: 'Rettungswagen vor der Notaufnahme', f(c, o) {
    const P = c.P;
    let s = tower(c, o.x - o.s * 1.2, o.y - o.s * 0.1, o.s * 2.4, o.s * 0.75, { col: mix(P.lt, '#ffffff', 0.3), win: 'band' }) + rect(o.x - o.s * 0.5, o.y - o.s * 0.5, o.s, o.s * 0.08, '#2f9e7a');
    const w = o.s * 1.1, h = w * 0.42, x = o.x;
    s += rrect(x - w / 2, o.y - h, w * 0.75, h * 0.85, 2, '#f4f6f8') + rrect(x + w * 0.25, o.y - h * 0.65, w * 0.25, h * 0.5, 2, '#f4f6f8') + rect(x - w / 2, o.y - h * 0.45, w, h * 0.12, '#2f9e7a') + rect(x + w * 0.3, o.y - h * 0.6, w * 0.15, h * 0.2, P.winCar);
    s += circ(x - w * 0.3, o.y - h * 0.08, h * 0.16, P.dk) + circ(x + w * 0.3, o.y - h * 0.08, h * 0.16, P.dk) + rect(x - w * 0.1, o.y - h * 1.08, w * 0.15, h * 0.1, '#4aa3ff') + healthMark(c, x - w * 0.15, o.y - h * 0.68, h * 0.18);
    return s;
  } },
  { k: 'dna', label: 'DNA-Skulptur auf dem Forschungscampus', center: true, f(c, o) {
    const P = c.P, h = o.s * 1.3, k = 14;
    let s = rect(o.x - o.s * 0.4, o.y - o.s * 0.12, o.s * 0.8, o.s * 0.12, mix(P.lt, P.dk, 0.3));
    for (let i = 0; i < k; i++) { const t = i / k, y = o.y - o.s * 0.15 - t * h, a = t * Math.PI * 3, x1 = o.x + Math.sin(a) * o.s * 0.3, x2 = o.x - Math.sin(a) * o.s * 0.3; s += line(x1, y, x2, y, mix(P.lt, P.dk, 0.2), 0.8) + circ(x1, y, o.s * 0.045, P.a1) + circ(x2, y, o.s * 0.045, P.a3); }
    s += tower(c, o.x + o.s * 0.8, o.y - o.s * 0.05, o.s * 0.9, o.s * 0.5, { win: 'glass' });
    return s;
  } },
  { k: 'pflegeheim', label: 'Pflegeheim mit Garten', f(c, o) {
    const P = c.P;
    let s = shadow(c, o.x, o.y, o.s * 3) + tower(c, o.x - o.s * 1.2, o.y, o.s * 2.4, o.s * 0.55, { col: mix(P.lt, P.a2, 0.25), win: 'grid', roof: 'slant' });
    s += tree(c, o.x - o.s * 1.4, o.y + o.s * 0.1, o.s * 0.6) + tree(c, o.x + o.s * 1.4, o.y + o.s * 0.1, o.s * 0.5, 'birch') + person(c, o.x - o.s * 0.4, o.y + o.s * 0.15, o.s * 0.4, { pose: 'walk' }) + person(c, o.x - o.s * 0.2, o.y + o.s * 0.15, o.s * 0.36, { pose: 'stand' });
    return s;
  } },
];
