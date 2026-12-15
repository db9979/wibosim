// Gericht mit Justitia und Gasspeicher: Justitia-Statue (Augenbinde, Waage, Schwert) auf Sockel, Gerichtsgebäude mit
// Flügeln, Freitreppe, Säulenhalle und Waage im Giebel; Kugelgasbehälter auf Stützen mit Treppe und Ringträger,
// Scheibengasbehälter mit Füllstandsanzeige, Rohrleitungen mit Flanschen. Licht und Schatten nach c.lx.
import { n, rect, rrect, circ, ell, path, poly, op, box, lin, rad, once } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { columns, windows, flag, emblem } from './build.js';
import { shadeV, shadeH, rim, softShadow, glow, material } from './light.js';
import { meshFence } from './energy.js';

const sw = (col, w, a = 1) => ` stroke="${col}" stroke-width="${n(w)}"${a < 1 ? op(a) : ''}`;
const lit = (c) => c.T.night || c.T.k === 'dusk';

/** Justitia auf Sockel: Gewand mit Faltenwurf, Augenbinde, erhobene Waage, gesenktes Schwert. h: Höhe der Figur */
export function justitia(c, x, yb, h, col) {
  const P = c.P, lx = c.lx ?? 1, ph = h * 0.45, pw = h * 0.42;
  col = col ?? mix('#b88a4a', P.a2, 0.25);
  const dk = darken(col, 0.35), lt = lighten(col, 0.35), stone = mix(P.lt, '#cfc8ba', 0.4);
  // Sockel mit Gesims und Inschrifttafel
  let s = ell(x - lx * pw * 0.4, yb, pw * 0.9, pw * 0.12, softShadow(c)) + rect(x - pw / 2, yb - ph, pw, ph, stone) + rect(x - pw / 2, yb - ph, pw, ph, shadeV(c)) + rim(c, x - pw / 2, yb - ph, pw, ph);
  s += rect(x - pw * 0.6, yb - ph - h * 0.04, pw * 1.2, h * 0.04, lighten(stone, 0.15)) + rect(x - pw * 0.6, yb - h * 0.04, pw * 1.2, h * 0.04, darken(stone, 0.12)) + rect(x - pw * 0.28, yb - ph * 0.65, pw * 0.56, ph * 0.25, darken(stone, 0.12));
  const fb = yb - ph - h * 0.04, top = fb - h;
  // Gewand: weit fallend, Falten als Linien, Schattenseite
  const robe = `M${n(x - h * 0.17)} ${n(fb)}L${n(x - h * 0.1)} ${n(top + h * 0.3)}Q${n(x)} ${n(top + h * 0.22)} ${n(x + h * 0.1)} ${n(top + h * 0.3)}L${n(x + h * 0.17)} ${n(fb)}z`;
  s += path(robe, lin(c, [[0, lx < 0 ? lt : dk], [0.5, col], [1, lx < 0 ? dk : lt]], { x2: 1, y2: 0 }));
  s += path(`M${n(x - h * 0.08)} ${n(top + h * 0.4)}L${n(x - h * 0.11)} ${n(fb)}M${n(x)} ${n(top + h * 0.35)}V${n(fb)}M${n(x + h * 0.07)} ${n(top + h * 0.42)}L${n(x + h * 0.1)} ${n(fb)}`, 'none', sw(dk, Math.max(0.4, h * 0.012), 0.7));
  // Kopf mit Haarknoten und Augenbinde
  const hy = top + h * 0.17, hr = h * 0.075;
  s += rect(x - h * 0.025, top + h * 0.22, h * 0.05, h * 0.07, col) + circ(x, hy, hr, col) + circ(x + lx * hr * 0.2, hy - hr * 0.2, hr * 0.6, lt, op(0.35)) + circ(x - hr * 0.6, hy - hr * 0.6, hr * 0.4, col);
  s += rect(x - hr * 1.05, hy - hr * 0.25, hr * 2.1, hr * 0.42, mix('#f2efe6', col, 0.25)) + path(`M${n(x - hr)} ${n(hy - hr * 0.05)}l${n(-hr * 0.7)} ${n(hr * 0.6)}`, 'none', sw(mix('#f2efe6', col, 0.25), hr * 0.25));
  // rechter Arm hoch mit Waage, linker Arm mit Schwert
  const ax = x + h * 0.22, ay = top + h * 0.02;
  s += path(`M${n(x + h * 0.08)} ${n(top + h * 0.32)}L${n(ax)} ${n(ay + h * 0.06)}`, 'none', sw(col, h * 0.045) + ' stroke-linecap="round"');
  const bw = h * 0.22, py = ay + h * 0.2, gold = mix('#e3b341', col, 0.3);
  s += path(`M${n(ax)} ${n(ay + h * 0.06)}V${n(ay - h * 0.02)}M${n(ax - bw)} ${n(ay)}H${n(ax + bw)}M${n(ax - bw)} ${n(ay)}L${n(ax - bw * 1.25)} ${n(py)}M${n(ax - bw)} ${n(ay)}L${n(ax - bw * 0.75)} ${n(py)}M${n(ax + bw)} ${n(ay)}L${n(ax + bw * 0.75)} ${n(py)}M${n(ax + bw)} ${n(ay)}L${n(ax + bw * 1.25)} ${n(py)}`, 'none', sw(gold, Math.max(0.4, h * 0.012)));
  for (const sx of [-1, 1]) s += path(`M${n(ax + sx * bw - bw * 0.3)} ${n(py)}a${n(bw * 0.3)} ${n(bw * 0.14)} 0 0 0 ${n(bw * 0.6)} 0z`, gold);
  s += path(`M${n(x - h * 0.08)} ${n(top + h * 0.32)}L${n(x - h * 0.2)} ${n(top + h * 0.55)}`, 'none', sw(col, h * 0.045) + ' stroke-linecap="round"');
  s += path(`M${n(x - h * 0.2)} ${n(top + h * 0.5)}L${n(x - h * 0.24)} ${n(fb - h * 0.08)}`, 'none', sw(mix('#d9dde3', col, 0.2), Math.max(0.5, h * 0.025))) + path(`M${n(x - h * 0.25)} ${n(top + h * 0.54)}l${n(h * 0.1)} ${n(-h * 0.01)}`, 'none', sw(gold, Math.max(0.5, h * 0.025)));
  return s;
}

/** Gerichtsgebäude: Flügel mit hohen Fenstern, Säulenhalle mit Giebelrelief (Waage), Freitreppe, Laternen */
export function courthouse(c, o) {
  const P = c.P, s0 = o.s, col = mix(P.lt, '#e6dfd0', 0.4), w = s0 * 2.3, h = s0 * 0.95, x = o.x - w / 2, wingW = s0 * 0.75, wh = h * 0.72;
  let s = ell(o.x - c.lx * s0 * 0.4, o.y + 1, s0 * 2.4, s0 * 0.1, softShadow(c));
  // Seitenflügel mit Naturstein, Gesims und hohen Fenstern
  for (const sx of [-1, 1]) {
    const wx = sx < 0 ? x - wingW + s0 * 0.05 : x + w - s0 * 0.05, wy = o.y - wh;
    s += rect(wx, wy, wingW, wh, col) + rect(wx, wy, wingW, wh, material(c, 'stone'), op(0.9)) + windows(c, wx + wingW * 0.1, wy + wh * 0.15, wingW * 0.8, wh * 0.7, { style: 'arch', cols: 3, rows: 2, lit: 0.6, fw: wingW * 0.13, fh: wh * 0.24 });
    s += rect(wx, wy, wingW, wh, shadeV(c)) + rim(c, wx, wy, wingW, wh) + rect(wx - 1, wy - h * 0.04, wingW + 2, h * 0.04, lighten(col, 0.1)) + rect(wx - 1, wy, wingW + 2, 0.8, darken(col, 0.3), op(0.6));
  }
  // Säulenhalle mit Treppe und Giebel (aus build.js), darüber das Relief
  s += columns(c, x, o.y, w, h, { cols: 6, col });
  const gy = o.y - h + h * 0.02, gold = mix(P.a2, '#e3b341', 0.55), ww = s0 * 0.22;
  s += path(`M${n(o.x)} ${n(gy - h * 0.06)}V${n(gy + h * 0.04)}M${n(o.x - ww)} ${n(gy - h * 0.035)}H${n(o.x + ww)}M${n(o.x - s0 * 0.07)} ${n(gy + h * 0.045)}H${n(o.x + s0 * 0.07)}`, 'none', sw(gold, Math.max(0.7, s0 * 0.014)));
  for (const sx of [-1, 1]) s += path(`M${n(o.x + sx * ww)} ${n(gy - h * 0.035)}v${n(h * 0.03)}`, 'none', sw(gold, 0.5)) + path(`M${n(o.x + sx * ww - s0 * 0.045)} ${n(gy)}a${n(s0 * 0.045)} ${n(s0 * 0.02)} 0 0 0 ${n(s0 * 0.09)} 0z`, gold);
  s += flag(c, o.x, o.y - h * 1.12, s0 * 0.45, { wibo: true });
  // Laternen neben dem Eingang
  for (const sx of [-1, 1]) {
    const lx = o.x + sx * w * 0.56, ly = o.y - s0 * 0.36;
    s += rect(lx - 0.6, ly, 1.2, o.y - ly, P.dk) + rrect(lx - s0 * 0.03, ly - s0 * 0.07, s0 * 0.06, s0 * 0.07, 1, lit(c) ? P.lamp : mix(P.dk, P.lt, 0.4));
    if (lit(c)) s += glow(c, lx, ly - s0 * 0.035, s0 * 0.25);
  }
  return s;
}

/** Kugelgasbehälter auf Stützen: Kugel mit Licht und Glanz, Ringträger, Stützen mit Kreuzverband, Treppe, Plattform */
export function sphereTank(c, cx, yb, r, col) {
  const P = c.P, lx = c.lx ?? 1, cy = yb - r * 1.55, legC = mix(darken(col, 0.4), P.dk, 0.3);
  let s = ell(cx - lx * r * 0.5, yb, r * 1.4, r * 0.12, softShadow(c)), legs = '', brace = '';
  const lxs = [-0.93, -0.62, -0.22, 0.22, 0.62, 0.93];
  for (let i = 0; i < lxs.length; i++) {
    const x = cx + lxs[i] * r;
    legs += box(x - r * 0.035, cy + r * 0.2, r * 0.07, yb - cy - r * 0.2);
    if (i) { const xp = cx + lxs[i - 1] * r; brace += `M${n(xp)} ${n(yb - r * 0.05)}L${n(x)} ${n(cy + r * 0.75)}M${n(x)} ${n(yb - r * 0.05)}L${n(xp)} ${n(cy + r * 0.75)}`; }
  }
  s += path(brace, 'none', sw(legC, Math.max(0.4, r * 0.025))) + path(legs, legC) + path(legs, shadeH(c));
  const f = rad(c, [[0, lighten(col, 0.4)], [0.5, col], [1, darken(col, 0.35)]], { cx: 0.5 - lx * 0.2, cy: 0.32, r: 0.78 });
  s += circ(cx, cy, r, f);
  // Breitengrade (Schweißnähte), Ringträger am Äquator
  s += path(`M${n(cx - r * 0.87)} ${n(cy - r * 0.5)}a${n(r * 0.87)} ${n(r * 0.1)} 0 0 0 ${n(r * 1.74)} 0M${n(cx - r * 0.87)} ${n(cy + r * 0.5)}a${n(r * 0.87)} ${n(r * 0.1)} 0 0 0 ${n(r * 1.74)} 0M${n(cx)} ${n(cy - r)}a${n(r * 0.35)} ${n(r)} 0 0 0 0 ${n(2 * r)}`, 'none', sw(darken(col, 0.2), Math.max(0.3, r * 0.012), 0.6));
  s += path(`M${n(cx - r)} ${n(cy)}a${n(r)} ${n(r * 0.13)} 0 0 0 ${n(2 * r)} 0`, 'none', sw(darken(col, 0.3), Math.max(0.6, r * 0.05)));
  s += ell(cx + lx * r * 0.42, cy - r * 0.45, r * 0.22, r * 0.14, '#ffffff', op(c.T.night ? 0.08 : 0.35));
  // Treppe am Meridian zur Plattform, Geländer
  const sx = cx - lx * r * 0.55, st = `M${n(sx)} ${n(yb)}V${n(cy + r * 0.84)}Q${n(cx - lx * r * 1.05)} ${n(cy)} ${n(cx - lx * r * 0.2)} ${n(cy - r * 0.98)}`;
  s += path(st, 'none', sw(darken(col, 0.45), Math.max(0.5, r * 0.04))) + path(st, 'none', sw(lighten(col, 0.2), Math.max(0.3, r * 0.015), 0.6));
  s += rect(cx - r * 0.22, cy - r * 1.04, r * 0.44, r * 0.05, darken(col, 0.4)) + path(`M${n(cx - r * 0.22)} ${n(cy - r * 1.04)}v${n(-r * 0.1)}h${n(r * 0.44)}v${n(r * 0.1)}`, 'none', sw(darken(col, 0.4), Math.max(0.3, r * 0.015)));
  if (lit(c) || c.T.wx) s += circ(cx, cy - r * 1.16, Math.max(0.5, r * 0.04), '#ff4a3a') + circ(cx, cy - r * 1.16, r * 0.15, '#ff4a3a', op(0.2));
  return s;
}

/** Gasspeicher: Kugelbehälter, Scheibengasbehälter mit Füllstand, Rohrbrücke, Messhaus, Zaun */
export function gasStorage(c, o) {
  const P = c.P, s0 = o.s, col = mix(P.lt, '#e9e6dc', 0.45), k = c.r.int(2, 3), r = s0 * 0.36;
  let s = '';
  // Scheibengasbehälter hinten: Rippen, Rundung, Kuppeldach, Treppe, Füllstand nach Stimmung
  const side = c.r.chance(0.5) ? -1 : 1, gw = s0 * 0.9, gh = s0 * 1.25, gx = o.x + side * s0 * 1.5 - gw / 2, gyb = o.y - s0 * 0.12;
  const gc = mix(mix(P.lt, '#c9ccd0', 0.5), P.haze, 0.15);
  s += rect(gx, gyb - gh, gw, gh, gc) + rect(gx, gyb - gh, gw, gh, material(c, 'ribs')) + rect(gx, gyb - gh, gw, gh, shadeH(c)) + path(`M${n(gx)} ${n(gyb - gh)}a${n(gw / 2)} ${n(gw * 0.12)} 0 0 1 ${n(gw)} 0z`, darken(gc, 0.12));
  let stair = `M${n(gx + gw * 0.1)} ${n(gyb)}`;
  for (let i = 1; i <= 5; i++) stair += `L${n(gx + gw * (i % 2 ? 0.9 : 0.1))} ${n(gyb - (gh * i) / 5)}`;
  s += path(stair, 'none', sw(darken(gc, 0.45), Math.max(0.4, s0 * 0.012)));
  const lvl = Math.max(0.15, Math.min(0.95, 0.55 + (c.mood ?? 0) * 0.4)), gaugeX = gx + gw * (side < 0 ? 0.04 : 0.86);
  s += rect(gaugeX, gyb - gh * 0.9, gw * 0.1, gh * 0.8, mix(P.dk, '#2a3040', 0.4)) + rect(gaugeX + gw * 0.02, gyb - gh * 0.1 - gh * 0.8 * lvl, gw * 0.06, gh * 0.8 * lvl - gh * 0.02, lvl > 0.5 ? '#3aa860' : '#d2483f');
  if (lit(c) || c.T.wx) s += circ(gx + gw / 2, gyb - gh - gw * 0.12, Math.max(0.5, s0 * 0.012), '#ff4a3a');
  // Rohrbrücke: gelbe Gasleitungen mit Flanschen und Steigleitungen zu den Kugeln
  const py = o.y - s0 * 0.16, pipe = '#d9a93a', pf = lin(c, [[0, lighten(pipe, 0.35)], [0.5, pipe], [1, darken(pipe, 0.35)]]);
  const x0 = o.x - s0 * 2.2, x1 = o.x + s0 * 2.2;
  let fl = '', sup = '';
  for (let x = x0 + s0 * 0.2; x < x1; x += s0 * 0.45) { fl += box(x, py - s0 * 0.06, s0 * 0.03, s0 * 0.12); sup += box(x + s0 * 0.2, py + s0 * 0.04, s0 * 0.025, o.y - py - s0 * 0.04); }
  s += path(sup, mix(P.dk, '#5d6570', 0.3)) + rect(x0, py - s0 * 0.045, x1 - x0, s0 * 0.09, pf) + rect(x0, py + s0 * 0.06, x1 - x0, s0 * 0.05, lin(c, [[0, lighten(P.lt, 0.2)], [1, darken(P.lt, 0.3)]])) + path(fl, darken(pipe, 0.3));
  // Kugelbehälter in einer Reihe
  for (let i = 0; i < k; i++) {
    const cx = o.x + (i - (k - 1) / 2) * r * 2.45 - side * s0 * 0.35;
    s += sphereTank(c, cx, o.y, r, col);
  }
  // Messhaus mit Warnschild, Zaun vorn
  const hx = o.x - side * s0 * 1.85, hw = s0 * 0.45, hh = s0 * 0.3;
  s += rect(hx - hw / 2, o.y - hh, hw, hh, mix(P.lt, '#d6d3ca', 0.4)) + rect(hx - hw / 2, o.y - hh, hw, hh, shadeV(c)) + rect(hx - hw * 0.55, o.y - hh - s0 * 0.03, hw * 1.1, s0 * 0.03, darken(P.mid, 0.3)) + rect(hx - hw * 0.3, o.y - hh * 0.75, hw * 0.2, hh * 0.75, mix(P.dk, '#5d6670', 0.4));
  s += path(`M${n(hx + hw * 0.15)} ${n(o.y - hh * 0.75)}l${n(hw * 0.12)} ${n(hw * 0.2)}h${n(-hw * 0.24)}z`, '#f2c94c');
  if (lit(c)) s += glow(c, hx - hw * 0.2, o.y - hh * 0.85, s0 * 0.2);
  s += meshFence(c, -2, c.W + 2, o.y + (c.H - o.y) * 0.6, s0 * 0.22);
  return s;
}
