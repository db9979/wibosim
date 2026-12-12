// Hauptmotive: Energie, Politik, Krise/Konflikt (abstrakt, ohne Waffen), Technik. Je acht parametrische Motive.
import { n, rect, rrect, circ, ell, poly, path, line, pline, g, op, box, lin, rad, pattern, once } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { tower, house, hall, chimney, puff, tank, sphere, columns, dome, flag, sign, emblem, windows, wall } from '../parts/build.js';
import { turbine, pylon, fence, tree, lamp, bollard } from '../parts/props.js';
import { crowd, person, throng } from '../parts/people.js';
import { freighter, tug, truck } from '../parts/vehicles.js';
import { water } from '../parts/land.js';
import { shadeV } from '../parts/light.js';
import { spot, lectern } from '../parts/stage.js';

/** Schattenellipse unter einem Motiv */
export const shadow = (c, x, y, w) => ell(x, y + 1, w / 2, Math.max(1.5, w * 0.05), c.P.dk, op(0.18));

export const energie = [
  { k: 'windpark', label: 'Windpark', frame: false, f(c, o) {
    // Windräder in drei Staffeln: hinten klein und im Dunst, vorn groß; Zufahrtsweg und Umspannkasten
    let s = '';
    const far = c.r.int(4, 7);
    for (let i = 0; i < far; i++) s += `<g opacity="0.5">${turbine(c, c.W * ((i + 0.5) / far) + c.r.range(-10, 10), c.hz + 1, c.H * c.r.range(0.1, 0.16))}</g>`;
    const k = c.r.int(3, 5);
    for (let i = 0; i < k; i++) { const t = i / (k - 1 || 1), d = 0.45 + 0.55 * c.r(); s += turbine(c, o.x + (t - 0.5) * o.s * 2.6, o.y - (1 - d) * o.s * 0.3, o.s * (0.6 + d * 0.6), c.r() * 120); }
    return s + rect(o.x + o.s * 0.9, o.y - o.s * 0.14, o.s * 0.22, o.s * 0.14, mix(c.P.lt, c.P.mid, 0.3)) + rect(o.x + o.s * 0.9, o.y - o.s * 0.14, o.s * 0.22, 0.6, '#ffffff', op(0.4));
  } },
  { k: 'kraftwerk', label: 'Kraftwerk mit Kühltürmen', f(c, o) {
    const P = c.P, k = c.r.int(1, 3), tw = o.s * 0.42; let s = shadow(c, o.x, o.y, o.s * 2);
    for (let i = 0; i < k; i++) {
      const x = o.x + (i - (k - 1) / 2) * tw * 1.15, h = o.s * c.r.range(0.7, 0.95), col = mix(P.lt, P.far, 0.25 + i * 0.1);
      const f = lin(c, [[0, darken(col, 0.12)], [0.4, lighten(col, 0.15)], [1, darken(col, 0.3)]], { x2: 1, y2: 0 });
      s += path(`M${n(x - tw / 2)} ${n(o.y)}C${n(x - tw * 0.28)} ${n(o.y - h * 0.5)} ${n(x - tw * 0.28)} ${n(o.y - h * 0.7)} ${n(x - tw * 0.36)} ${n(o.y - h)}H${n(x + tw * 0.36)}C${n(x + tw * 0.28)} ${n(o.y - h * 0.7)} ${n(x + tw * 0.28)} ${n(o.y - h * 0.5)} ${n(x + tw / 2)} ${n(o.y)}z`, f);
      if (c.mood >= -0.5) s += puff(c, x, o.y - h, tw * 0.45, mix(P.lt, '#ffffff', 0.5));
    }
    s += hall(c, o.x + tw * k * 0.5, o.y, o.s * 0.7, o.s * 0.22, { k: 'box' }) + chimney(c, o.x - tw * k * 0.7, o.y, o.s * 0.08, o.s * 0.9, c.r.chance(0.6));
    return s;
  } },
  { k: 'pipeline', label: 'Pipeline auf Stelzen', frame: false, f(c, o) {
    // Leitung läuft aus dem Vordergrund schräg in die Tiefe: Stützen werden kleiner, Farbe verblasst im Dunst
    const P = c.P, col = mix(P.lt, P.a2, 0.3), side = c.r.sign(), x0 = side > 0 ? -c.W * 0.05 : c.W * 1.05, y0 = c.H + 2, x1 = o.x + side * o.s * 1.6, y1 = c.hz + (o.y - c.hz) * 0.15;
    const at = (t) => [x0 + (x1 - x0) * (1 - Math.pow(1 - t, 1.8)), y0 + (y1 - y0) * (1 - Math.pow(1 - t, 1.8))];
    const sz = (t) => o.s * 0.16 * (1 - t * 0.85);
    let s = '', top = '', bot = '', sup = '';
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, [x, y] = at(t), r = sz(t), h = r * 2.6;
      top += `${i ? 'L' : 'M'}${n(x)} ${n(y - h - r)}`; bot = `L${n(x)} ${n(y - h + r)}` + bot;
      if (i % 2 === 0) sup += `M${n(x - r * 0.6)} ${n(y)}L${n(x)} ${n(y - h)}L${n(x + r * 0.6)} ${n(y)}`;
    }
    s += path(sup, 'none', ` stroke="${P.dk}" stroke-width="${n(Math.max(0.6, o.s * 0.02))}"`);
    s += path(top + bot + 'z', lin(c, [[0, lighten(col, 0.3)], [0.5, col], [1, darken(col, 0.35)]]));
    s += path(top, 'none', ` stroke="${lighten(col, 0.5)}" stroke-width="${n(Math.max(0.5, o.s * 0.012))}"${op(0.8)}`);
    // Schieberstation mit Handrad, gelbe Markierungspfähle
    const [vx, vy] = at(0.32), vr = sz(0.32);
    s += rect(vx - vr * 0.6, vy - vr * 4.2, vr * 1.2, vr * 1.4, P.a1) + rect(vx - vr * 0.12, vy - vr * 5.4, vr * 0.24, vr * 1.2, P.dk) + ell(vx, vy - vr * 5.4, vr * 0.9, vr * 0.28, 'none', ` stroke="${P.a1}" stroke-width="${n(vr * 0.25)}"`) + rect(vx - vr * 2.2, vy - vr * 0.6, vr * 4.4, vr * 0.6, mix(P.lt, P.dk, 0.35));
    let mk = '';
    for (const t of [0.12, 0.5, 0.75]) { const [x, y] = at(t), r = sz(t); mk += box(x + side * r * 5, y - r * 4, Math.max(0.6, r * 0.4), r * 4); }
    s += path(mk, '#e8c34a') + hall(c, o.x - side * o.s * 0.9, o.y - o.s * 0.2, o.s * 0.9, o.s * 0.35, { k: 'box' });
    return s;
  } },
  { k: 'solar', label: 'Solarfeld', base: 0.55, f(c, o) {
    const P = c.P, rows = c.r.int(4, 6), panel = lin(c, [[0, mix('#2c4f8c', c.P.skyA, 0.35)], [1, '#1d2f5a']]); let s = '';
    for (let j = 0; j < rows; j++) {
      const t = j / rows, y = o.y + (c.H - o.y) * t * 0.9, w = c.W * (0.5 + t * 0.9), h = 4 + t * 10, x0 = o.x - w / 2;
      s += poly([x0, y, x0 + w, y, x0 + w + h * 0.3, y + h, x0 - h * 0.3, y + h], panel) + path(Array.from({ length: Math.round(w / 12) }, (_, i) => `M${n(x0 + i * 12)} ${n(y)}l${n(-h * 0.03)} ${n(h)}`).join(''), 'none', ` stroke="${lighten(P.skyA, 0.3)}" stroke-width="0.4"${op(0.6)}`);
      s += rect(x0, y + h, w, 1.2, P.dk, op(0.6));
    }
    return s;
  } },
  { k: 'netz', label: 'Hochspannungsleitung', f(c, o) {
    const k = c.r.int(3, 5); let s = '';
    const pts = Array.from({ length: k }, (_, i) => { const d = (i + 1) / k; return [o.x + (i - (k - 1) / 2) * o.s * 0.8 + c.r.range(-5, 5), o.s * (0.5 + d * 0.7), o.y - (1 - d) * o.s * 0.3]; });
    for (let i = 0; i < k; i++) s += pylon(c, pts[i][0], pts[i][2], pts[i][1], pts[i + 1]);
    return s;
  } },
  { k: 'gastanks', label: 'Gasspeicher', f(c, o) {
    let s = shadow(c, o.x, o.y, o.s * 2);
    const k = c.r.int(2, 3);
    for (let i = 0; i < k; i++) s += sphere(c, o.x + (i - (k - 1) / 2) * o.s * 0.55, o.y, o.s * 0.22);
    s += tank(c, o.x + o.s * 0.85, o.y, o.s * 0.3, o.s * 0.45) + rect(o.x - o.s, o.y - o.s * 0.3, o.s * 2, 1.2, c.P.dk, op(0.7));
    return s;
  } },
  { k: 'umspannwerk', label: 'Umspannwerk', f(c, o) {
    const P = c.P; let s = fence(c, o.x - o.s * 1.1, o.x + o.s * 1.1, o.y, o.s * 0.12);
    for (let i = 0; i < 4; i++) {
      const x = o.x + (i - 1.5) * o.s * 0.5, h = o.s * 0.35;
      s += rect(x - o.s * 0.12, o.y - h, o.s * 0.24, h * 0.7, mix(P.mid, P.dk, 0.3)) + path(Array.from({ length: 4 }, (_, j) => box(x - o.s * 0.14, o.y - h + j * h * 0.15, o.s * 0.28, 1.2)).join(''), darken(P.mid, 0.3));
      s += rect(x - 0.6, o.y - h * 1.6, 1.2, h * 0.9, P.dk) + circ(x, o.y - h * 1.6, 1.6, P.a2);
    }
    s += pline([o.x - o.s, o.y - o.s * 0.55, o.x + o.s, o.y - o.s * 0.55], P.dk, 0.5);
    return s;
  } },
  { k: 'staudamm', label: 'Wasserkraftwerk am Staudamm', base: 0.7, f(c, o) {
    const P = c.P, top = o.y - o.s * 0.7, w = o.s * 2.4;
    let s = water(c, c.hz, top + 4, { lines: 4 }).replace(`width="${n(c.W)}"`, `width="${n(c.W)}"`);
    s += path(`M${n(o.x - w / 2)} ${n(top)}H${n(o.x + w / 2)}Q${n(o.x + w * 0.45)} ${n(o.y - o.s * 0.2)} ${n(o.x + w * 0.55)} ${n(o.y)}H${n(o.x - w * 0.55)}Q${n(o.x - w * 0.45)} ${n(o.y - o.s * 0.2)} ${n(o.x - w / 2)} ${n(top)}z`, mix(P.lt, P.far, 0.35));
    for (let i = -1; i <= 1; i++) s += rect(o.x + i * w * 0.18 - 3, top + 4, 6, o.y - top - 4, lin(c, [[0, lighten(P.water, 0.4)], [1, '#ffffff']]), op(0.85));
    s += rect(o.x - w * 0.15, top - o.s * 0.1, w * 0.3, o.s * 0.1, P.lt);
    return s;
  } },
];

/** Parlamentsgebäude Wiboriens: Säulen, Kuppel, Fahnen */
function parliament(c, o) {
  const P = c.P, w = o.s * 2.1, h = o.s * 0.62;
  let s = shadow(c, o.x, o.y, w * 1.2);
  s += rect(o.x - w * 0.72, o.y - h * 0.8, w * 1.44, h * 0.8, mix(P.lt, P.far, 0.3)) + windows(c, o.x - w * 0.7, o.y - h * 0.75, w * 0.18, h * 0.6, { style: 'arch' }) + windows(c, o.x + w * 0.52, o.y - h * 0.75, w * 0.18, h * 0.6, { style: 'arch' });
  s += dome(c, o.x, o.y - h * 1.05, o.s * 0.42, c.r.pick([P.a3, mix(P.a3, P.lt, 0.3), mix(P.a2, P.dk, 0.2)]));
  s += columns(c, o.x - w / 2, o.y, w, h, { cols: c.r.int(6, 9) });
  s += flag(c, o.x - w * 0.6, o.y - h * 0.8, o.s * 0.5, { wibo: true }) + flag(c, o.x + w * 0.6, o.y - h * 0.8, o.s * 0.5, { wibo: true });
  return s;
}
const fc = (c) => (c.flagCols ??= [c.P.a3, c.P.lt, c.P.a1]);

export const politik = [
  { k: 'parlament', label: 'Parlament Wiboriens', f(c, o) { fc(c); return parliament(c, o); } },
  { k: 'rednerpult', room: true, label: 'Rednerpult mit Mikrofonen', center: true, people: 0, f(c, o) {
    const P = c.P, w = o.s * 0.6; fc(c);
    // Stoffwand mit Falten, Emblem über der Rednerin, Bühnenlicht
    const bc = mix(P.a3, P.dk, 0.35), bx = o.x - o.s * 1.4, bw = o.s * 2.8, by = o.y - o.s * 1.25, bh = o.s * 1.05;
    let s = rect(bx, by, bw, bh, bc) + rect(bx, by, bw, bh, once(c, 'drape', () => pattern(c, 9, 10, '<path d="M0 0h9v10H0z" fill="#000" fill-opacity=".12"/><path d="M1 0h4v10H1z" fill="#fff" fill-opacity=".1"/><path d="M5 0h1.5v10H5z" fill="#000" fill-opacity=".12"/>', { x: bx })))
      + rect(bx, by, bw, bh, shadeV(c)) + rect(bx, by, bw, o.s * 0.06, darken(bc, 0.3)) + emblem(c, bx + bw * 0.84, by + o.s * 0.28, o.s * 0.13, mix(P.a2, '#e0a83a', 0.4), c.r.int(0, 2)) + spot(c, o.x, by, o.y, o.s * 0.45);
    s += flag(c, o.x - o.s * 1.1, o.y, o.s * 1.1, { wibo: true, fw: o.s * 0.4 });
    s += person(c, o.x, o.y - o.s * 0.08, o.s * 0.95, { pose: 'stand' });
    s += poly([o.x - w / 2, o.y - o.s * 0.45, o.x + w / 2, o.y - o.s * 0.45, o.x + w * 0.38, o.y, o.x - w * 0.38, o.y], mix(P.a2, P.dk, 0.45)) + emblem(c, o.x, o.y - o.s * 0.25, o.s * 0.1, P.a2, 0);
    for (const dx of [-0.12, 0.05, 0.16]) s += line(o.x + w * dx, o.y - o.s * 0.45, o.x + w * dx * 0.6, o.y - o.s * 0.62, P.dk, 0.8) + circ(o.x + w * dx * 0.6, o.y - o.s * 0.63, 1.5, P.dk);
    return s;
  } },
  { k: 'wahlurne', label: 'Wahlurne mit Stimmzetteln', center: true, people: 2, f(c, o) {
    const P = c.P, w = o.s * 0.9, h = o.s * 0.7;
    let s = shadow(c, o.x, o.y, w * 1.4) + rect(o.x - w * 0.8, o.y - h * 0.15, w * 1.6, h * 0.15, mix(P.a3, P.dk, 0.3));
    s += rect(o.x - w / 2, o.y - h, w, h * 0.85, lin(c, [[0, 'rgba(255,255,255,0.6)'], [1, lighten(P.a3, 0.6)]])) + rect(o.x - w / 2, o.y - h * 1.05, w, h * 0.08, P.a3) + rect(o.x - w * 0.2, o.y - h * 1.04, w * 0.4, h * 0.03, P.dk);
    for (let i = 0; i < 7; i++) s += rect(o.x - w * 0.4 + c.r() * w * 0.65, o.y - h * 0.25 - c.r() * h * 0.4, w * 0.18, w * 0.12, P.lt, ` transform="rotate(${n(c.r.range(-30, 30))} ${n(o.x)} ${n(o.y - h * 0.4)})"`);
    s += poly([o.x - w * 0.08, o.y - h * 1.35, o.x + w * 0.14, o.y - h * 1.35, o.x + w * 0.12, o.y - h * 1.02, o.x - w * 0.1, o.y - h * 1.02], P.lt) + path(box(o.x - w * 0.04, o.y - h * 1.25, w * 0.12, 1), P.dk) + path(`M${n(o.x - w * 0.02)} ${n(o.y - h * 1.17)}l2 2l4 -4`, 'none', ` stroke="${P.a1}" stroke-width="1"`);
    return s;
  } },
  { k: 'fahnen', label: 'Fahnenreihe in Landesfarben', f(c, o) {
    fc(c); let s = '';
    const k = c.r.int(4, 7);
    for (let i = 0; i < k; i++) s += flag(c, o.x + (i - (k - 1) / 2) * o.s * 0.45, o.y, o.s * c.r.range(1, 1.2), { wibo: i % 2 === 1 });
    return s;
  } },
  { k: 'platz', label: 'Menschen vor dem Regierungssitz', people: 0, f(c, o) {
    fc(c); const P = c.P;
    let s = tower(c, o.x - o.s * 0.9, o.y - o.s * 0.25, o.s * 1.8, o.s * 0.7, { col: mix(P.lt, P.far, 0.3), win: 'arch', roof: 'crown' });
    s += flag(c, o.x, o.y - o.s * 0.95, o.s * 0.4, { wibo: true });
    s += throng(c, o.x - o.s * 1.6, o.x + o.s * 1.6, o.y + o.s * 0.15, o.s * 0.36, { pose: () => c.r.pick(['stand', 'arm', 'placard', 'stand']), rows: 3, per: 9, front: c.r.int(5, 7) });
    return s;
  } },
  { k: 'ministerium', label: 'Ministerium mit Säulenportal', f(c, o) {
    const P = c.P, col = mix(P.lt, P.a2, 0.2);
    let s = shadow(c, o.x, o.y, o.s * 2.6) + tower(c, o.x - o.s * 1.2, o.y, o.s * 2.4, o.s * 0.75, { col, win: 'grid', roof: 'flat' });
    s += columns(c, o.x - o.s * 0.45, o.y, o.s * 0.9, o.s * 0.6, { cols: 4, col: lighten(col, 0.2) }) + emblem(c, o.x, o.y - o.s * 0.67, o.s * 0.07, P.a3, 1);
    return s;
  } },
  { k: 'runde', room: true, label: 'Verhandlungsrunde am runden Tisch', center: true, people: 0, base: 0.8, f(c, o) {
    const P = c.P, rx = o.s * 0.9, ry = o.s * 0.22; fc(c);
    let s = rect(o.x - o.s * 1.6, o.y - o.s * 1.2, o.s * 3.2, o.s * 0.7, mix(P.lt, P.far, 0.4), op(0.7)) + flag(c, o.x - o.s * 1.3, o.y - o.s * 0.2, o.s * 0.9, { wibo: true }) + flag(c, o.x + o.s * 1.3, o.y - o.s * 0.2, o.s * 0.9);
    const k = c.r.int(5, 8);
    for (let i = 0; i < k; i++) { const t = Math.PI + (i / (k - 1)) * Math.PI; s += person(c, o.x + Math.cos(t) * rx * 1.05, o.y - ry * 0.4 + Math.sin(t) * ry, o.s * 0.55, { pose: 'stand' }); }
    s += ell(o.x, o.y - ry * 0.2, rx, ry, mix(P.a3, P.dk, 0.4)) + ell(o.x, o.y - ry * 0.35, rx * 0.96, ry * 0.85, mix(P.a3, P.lt, 0.15));
    for (let i = 0; i < k; i++) s += rect(o.x + (i - (k - 1) / 2) * rx * 0.28 - 2, o.y - ry * 0.5, 4, 2.5, P.lt);
    return s;
  } },
  { k: 'presse', room: true, label: 'Pressekonferenz', center: true, people: 0, f(c, o) {
    const P = c.P; fc(c);
    let s = rect(o.x - o.s * 1.3, o.y - o.s * 1.15, o.s * 2.6, o.s * 0.8, mix(P.a3, P.dk, 0.25));
    for (let i = 0; i < 12; i++) s += emblem(c, o.x - o.s * 1.15 + (i % 6) * o.s * 0.46, o.y - o.s * (i < 6 ? 1.0 : 0.7), o.s * 0.06, lighten(P.a3, 0.2), 0);
    s += rect(o.x - o.s * 1.3, o.y - o.s * 1.15, o.s * 2.6, o.s * 0.8, shadeV(c)) + rect(o.x - o.s * 1.3, o.y - o.s * 0.35, o.s * 2.6, o.s * 0.05, darken(P.a3, 0.4));
    s += spot(c, o.x, o.y - o.s * 1.15, o.y - o.s * 0.3, o.s * 0.4) + person(c, o.x, o.y - o.s * 0.3, o.s * 0.8, { pose: 'stand' }) + lectern(c, o.x, o.y - o.s * 0.3, o.s * 0.6, emblem(c, o.x, o.y - o.s * 0.45, o.s * 0.05, P.a2, 0));
    s += crowd(c, o.x - o.s * 1.5, o.x + o.s * 1.5, o.y + o.s * 0.25, o.s * 0.45, c.r.int(6, 10), { pose: () => c.r.pick(['camera', 'camera', 'phone', 'arm']), rows: 1 });
    return s;
  } },
];

export const krise = [
  { k: 'unwetterfront', label: 'Dunkle Wolkenfront über der Stadt', tods: ['storm', 'overcast', 'dusk', 'rain', 'night'], f(c, o) {
    const P = c.P, col = mix(P.dk, '#3b4252', 0.5);
    let s = '';
    for (let i = 0; i < 6; i++) s += circ(c.W * (i / 5) + c.r.range(-15, 15), c.hz * c.r.range(0.15, 0.45), c.H * c.r.range(0.18, 0.3), col, op(0.82));
    let x = o.x - o.s * 1.3;
    while (x < o.x + o.s * 1.3) { const w = o.s * c.r.range(0.18, 0.32); s += tower(c, x, o.y, w, o.s * c.r.range(0.3, 0.9), { side: 0, win: 'grid', wo: { lit: 0.3 }, base: false }); x += w + 2; }
    return s;
  } },
  { k: 'schranke', label: 'Geschlossene Schranke', center: true, people: 0, f(c, o) {
    const P = c.P, w = o.s * 2.2, y = o.y - o.s * 0.42;
    let s = rect(o.x - w / 2 - 3, y - 4, 7, o.y - y + 4, P.dk) + rect(o.x - w / 2 - 6, y - o.s * 0.2, 13, o.s * 0.22, P.lt);
    for (let i = 0; i < 10; i++) s += rect(o.x - w / 2 + (i * w) / 10, y, w / 10, o.s * 0.06, i % 2 ? P.lt : '#d6402e');
    s += circ(o.x - w / 2, y - o.s * 0.25, o.s * 0.05, '#ff5040') + circ(o.x - w / 2, y - o.s * 0.25, o.s * 0.14, '#ff5040', op(0.25));
    for (let i = 0; i < 4; i++) { const bx = o.x - o.s + i * o.s * 0.6; s += poly([bx - o.s * 0.12, o.y, bx, o.y - o.s * 0.28, bx + o.s * 0.12, o.y], '#ef7d32') + rect(bx - o.s * 0.07, o.y - o.s * 0.16, o.s * 0.14, o.s * 0.04, P.lt); }
    return s;
  } },
  { k: 'reede', label: 'Schiffe vor Anker auf der Reede', base: 0.5, f(c, o) {
    const P = c.P;
    let s = water(c, c.hz, c.H, { lines: 14 });
    const k = c.r.int(3, 6);
    for (let i = 0; i < k; i++) { const d = (i + 1) / k, y = c.hz + (c.H - c.hz) * (0.15 + d * 0.6); s += freighter(c, c.r.range(0.1, 0.9) * c.W, y, o.s * (0.6 + d * 1.1), c.r.sign(), c.r.range(0.3, 1)); }
    return s;
  } },
  { k: 'riss', label: 'Riss im Boden', center: true, base: 0.7, f(c, o) {
    const P = c.P; let d = `M${n(o.x - o.s * 1.6)} ${n(o.y)}`, x = o.x - o.s * 1.6, y = o.y;
    const a = [];
    while (x < o.x + o.s * 1.6) { x += o.s * c.r.range(0.1, 0.25); y = o.y + c.r.range(-o.s * 0.12, o.s * 0.12); a.push([x, y]); }
    const w = (t) => o.s * 0.07 * Math.sin(Math.PI * t);
    d += a.map(([px, py], i) => `L${n(px)} ${n(py - w(i / a.length))}`).join('') + [...a].reverse().map(([px, py], i) => `L${n(px)} ${n(py + w(1 - i / a.length) + 1)}`).join('') + 'z';
    let s = path(d, P.dk);
    for (let i = 0; i < 3; i++) { const [px, py] = a[c.r.int(0, a.length - 1)]; s += pline([px, py, px + c.r.range(-15, 15), py + c.r.range(5, 14), px + c.r.range(-20, 20), py + c.r.range(14, 22)], P.dk, 0.8); }
    s += tower(c, o.x - o.s * 0.3, o.y - o.s * 0.25, o.s * 0.6, o.s * 0.8, { win: 'grid' }) + rect(o.x - o.s * 0.9, o.y - o.s * 0.42, o.s * 0.4, o.s * 0.3, '#ef7d32') + rect(o.x - o.s * 0.9, o.y - o.s * 0.32, o.s * 0.4, o.s * 0.05, P.lt);
    return s;
  } },
  { k: 'warnlicht', label: 'Warnleuchten und Absperrung', people: 1, f(c, o) {
    const P = c.P; let s = '';
    for (let i = 0; i < 6; i++) { const x = o.x + (i - 2.5) * o.s * 0.42; s += rect(x - 1, o.y - o.s * 0.5, 2, o.s * 0.5, P.dk) + rect(x - o.s * 0.08, o.y - o.s * 0.62, o.s * 0.16, o.s * 0.12, P.dk) + circ(x, o.y - o.s * 0.56, o.s * 0.045, '#ffb020') + circ(x, o.y - o.s * 0.56, o.s * 0.15, '#ffb020', op(c.T.night ? 0.35 : 0.18)); }
    s += rect(o.x - o.s * 1.2, o.y - o.s * 0.3, o.s * 2.4, o.s * 0.05, '#ffd23f') + path(Array.from({ length: 12 }, (_, i) => box(o.x - o.s * 1.2 + i * o.s * 0.2, o.y - o.s * 0.3, o.s * 0.1, o.s * 0.05)).join(''), P.dk);
    return s;
  } },
  { k: 'leerhafen', label: 'Stillstand im Containerhafen', f(c, o) {
    const P = c.P; let s = '';
    for (let i = 0; i < 5; i++) for (let j = 0; j < c.r.int(1, 4); j++) s += rect(o.x - o.s * 1.2 + i * o.s * 0.5, o.y - (j + 1) * o.s * 0.17, o.s * 0.48, o.s * 0.16, mix(c.r.pick([P.a1, P.a2, P.a3]), P.dk, 0.35));
    s += path(`M${n(o.x + o.s * 1.3)} ${n(o.y)}v${n(-o.s * 1.2)}h${n(-o.s * 1.4)}M${n(o.x + o.s * 1.1)} ${n(o.y)}v${n(-o.s * 1.2)}`, 'none', ` stroke="${mix(P.a1, P.dk, 0.3)}" stroke-width="${n(o.s * 0.05)}"`) + circ(o.x + o.s * 1.3, o.y - o.s * 1.25, o.s * 0.04, '#ff5040');
    return s;
  } },
  { k: 'waage', label: 'Kippende Waage', center: true, people: 0, f(c, o) {
    const P = c.P, tilt = c.r.range(8, 18) * c.r.sign(), col = mix(P.a2, '#c9a24a', 0.5);
    let s = rect(o.x - o.s * 0.35, o.y - o.s * 0.08, o.s * 0.7, o.s * 0.08, darken(col, 0.3)) + rect(o.x - o.s * 0.04, o.y - o.s * 1.1, o.s * 0.08, o.s * 1.05, col);
    let arm = rect(o.x - o.s * 0.9, o.y - o.s * 1.08, o.s * 1.8, o.s * 0.05, col);
    for (const sd of [-1, 1]) { const px = o.x + sd * o.s * 0.85; arm += line(px, o.y - o.s * 1.05, px - o.s * 0.2, o.y - o.s * 0.6, col, 0.7) + line(px, o.y - o.s * 1.05, px + o.s * 0.2, o.y - o.s * 0.6, col, 0.7) + path(`M${n(px - o.s * 0.26)} ${n(o.y - o.s * 0.6)}a${n(o.s * 0.26)} ${n(o.s * 0.1)} 0 0 0 ${n(o.s * 0.52)} 0z`, darken(col, 0.15)); }
    s += `<g transform="rotate(${n(tilt)} ${n(o.x)} ${n(o.y - o.s * 1.05)})">${arm}</g>` + circ(o.x, o.y - o.s * 1.12, o.s * 0.06, darken(col, 0.2));
    return s;
  } },
  { k: 'zaun', label: 'Gesperrter Grenzübergang', people: 0, f(c, o) {
    const P = c.P; let s = '';
    for (let x = -5; x < c.W + 5; x += o.s * 0.3) s += rect(x, o.y - o.s * 0.75, 1.6, o.s * 0.75, P.dk);
    let d = '';
    for (let x = -5; x < c.W + 5; x += 6) d += `M${n(x)} ${n(o.y - o.s * 0.72)}l6 ${n(o.s * 0.7)}M${n(x + 6)} ${n(o.y - o.s * 0.72)}l-6 ${n(o.s * 0.7)}`;
    s += path(d, 'none', ` stroke="${mix(P.dk, P.lt, 0.35)}" stroke-width="0.4"${op(0.7)}`) + rect(o.x - o.s * 0.5, o.y - o.s * 1.05, o.s, o.s * 0.3, mix(P.lt, P.far, 0.3)) + rect(o.x - o.s * 0.4, o.y - o.s * 1.0, o.s * 0.8, o.s * 0.12, P.winCar);
    s += truck(c, o.x - o.s * 0.9, o.y + o.s * 0.15, o.s * 0.8) + truck(c, o.x - o.s * 1.8, o.y + o.s * 0.15, o.s * 0.8);
    return s;
  } },
];

export const technik = [
  { k: 'chip', room: true, label: 'Mikrochip mit Leiterbahnen', center: true, people: 0, f(c, o) {
    const P = c.P, w = o.s * 0.9, x = o.x - w / 2, y = o.y - o.s * 1.05, col = mix(P.dk, P.a3, 0.25);
    let s = rect(o.x - o.s * 1.7, o.y - o.s * 1.5, o.s * 3.4, o.s * 1.5, mix(P.a3, P.dk, 0.55), op(0.85));
    let d = '';
    for (let i = 0; i < 14; i++) { const sx = o.x + c.r.range(-1.6, 1.6) * o.s, sy = o.y - c.r.range(0.05, 1.4) * o.s; d += `M${n(sx)} ${n(sy)}H${n(o.x + (sx > o.x ? w / 2 : -w / 2))}`; }
    s += path(d, 'none', ` stroke="${P.a2}" stroke-width="0.8"${op(0.8)}`);
    let pins = '';
    for (let i = 0; i < 8; i++) pins += box(x + w * (0.08 + i * 0.12), y - 4, 2, 4) + box(x + w * (0.08 + i * 0.12), y + w, 2, 4) + box(x - 4, y + w * (0.08 + i * 0.12), 4, 2) + box(x + w, y + w * (0.08 + i * 0.12), 4, 2);
    s += path(pins, lighten(P.a2, 0.3)) + rect(x, y, w, w, col) + rect(x + w * 0.2, y + w * 0.2, w * 0.6, w * 0.6, lin(c, [[0, lighten(col, 0.3)], [1, col]], { x2: 1, y2: 1 })) + circ(x + w * 0.12, y + w * 0.12, 1.4, P.a2);
    return s;
  } },
  { k: 'rechenzentrum', label: 'Rechenzentrum', f(c, o) {
    const P = c.P, w = o.s * 2.4, h = o.s * 0.55, col = mix(P.lt, P.far, 0.25);
    let s = shadow(c, o.x, o.y, w) + rect(o.x - w / 2, o.y - h, w, h, col);
    for (let i = 0; i < 6; i++) s += rect(o.x - w / 2 + w * (0.06 + i * 0.155), o.y - h * 0.8, w * 0.11, h * 0.6, mix(P.dk, P.a3, 0.2)) + path(Array.from({ length: 5 }, (_, j) => box(o.x - w / 2 + w * (0.075 + i * 0.155), o.y - h * (0.74 - j * 0.11), w * 0.03, 1.2)).join(''), c.r.pick([P.a2, '#5ef0b0', P.a1]));
    for (let i = 0; i < 4; i++) { const fx = o.x - w * 0.35 + i * w * 0.23; s += rect(fx, o.y - h - o.s * 0.12, w * 0.16, o.s * 0.12, darken(col, 0.2)) + circ(fx + w * 0.08, o.y - h - o.s * 0.06, o.s * 0.045, darken(col, 0.45)); }
    return s;
  } },
  { k: 'roboter', label: 'Industrieroboter', center: true, people: 0, f(c, o) {
    const P = c.P, col = c.r.pick([P.a2, P.a1, mix(P.a2, '#f2b53a', 0.5)]), a1 = c.r.range(-70, -40), a2 = c.r.range(40, 90);
    const L1 = o.s * 0.75, L2 = o.s * 0.6, bx = o.x - o.s * 0.3, by = o.y - o.s * 0.2;
    const ex = bx + Math.cos((a1 * Math.PI) / 180) * L1 * -1, ey = by + Math.sin((a1 * Math.PI) / 180) * L1;
    const t2 = ((a1 + a2) * Math.PI) / 180, fx = ex + Math.cos(t2) * L2, fy = ey + Math.sin(t2) * L2;
    let s = rect(o.x - o.s * 1.6, o.y - o.s * 0.02, o.s * 3.2, o.s * 0.06, P.dk, op(0.5)) + rect(bx - o.s * 0.25, o.y - o.s * 0.2, o.s * 0.5, o.s * 0.2, darken(col, 0.3));
    s += line(bx, by, ex, ey, col, o.s * 0.16, ' stroke-linecap="round"') + line(ex, ey, fx, fy, col, o.s * 0.12, ' stroke-linecap="round"') + circ(bx, by, o.s * 0.12, darken(col, 0.2)) + circ(ex, ey, o.s * 0.1, darken(col, 0.2));
    s += path(`M${n(fx)} ${n(fy)}l${n(o.s * 0.08)} ${n(o.s * 0.12)}M${n(fx)} ${n(fy)}l${n(-o.s * 0.08)} ${n(o.s * 0.12)}`, 'none', ` stroke="${P.dk}" stroke-width="1.6"`);
    s += rect(fx - o.s * 0.2, o.y - o.s * 0.3, o.s * 0.4, o.s * 0.28, mix(P.lt, P.a3, 0.3)) + rect(o.x + o.s * 0.6, o.y - o.s * 0.3, o.s * 0.4, o.s * 0.28, mix(P.lt, P.a3, 0.3));
    return s;
  } },
  { k: 'antennen', label: 'Satellitenschüsseln', f(c, o) {
    const P = c.P; let s = '';
    const k = c.r.int(2, 4);
    for (let i = 0; i < k; i++) {
      const x = o.x + (i - (k - 1) / 2) * o.s * 0.8, r = o.s * c.r.range(0.25, 0.4), ang = c.r.range(-40, -10) * (i % 2 ? 1 : -1);
      s += poly([x - r * 0.3, o.y, x, o.y - r * 1.2, x + r * 0.3, o.y], mix(P.lt, P.far, 0.4));
      s += `<g transform="rotate(${n(ang)} ${n(x)} ${n(o.y - r * 1.4)})">${path(`M${n(x - r)} ${n(o.y - r * 1.4)}a${n(r)} ${n(r * 0.45)} 0 0 0 ${n(2 * r)} 0z`, mix(P.lt, '#ffffff', 0.5))}${line(x, o.y - r * 1.4, x, o.y - r * 2.1, P.dk, 0.8)}${circ(x, o.y - r * 2.1, 1.5, P.a1)}</g>`;
    }
    return s;
  } },
  { k: 'funkmast', label: 'Funkmast mit Signalwellen', f(c, o) {
    const P = c.P, h = o.s * 1.4;
    let s = pylon(c, o.x, o.y, h);
    for (let i = 0; i < 3; i++) s += rect(o.x - o.s * 0.08 + (i - 1) * o.s * 0.08, o.y - h * (0.88 - i * 0.07), o.s * 0.06, o.s * 0.18, mix(P.lt, P.far, 0.2));
    for (let i = 1; i <= 3; i++) for (const sd of [-1, 1]) s += path(`M${n(o.x + sd * o.s * 0.2 * i)} ${n(o.y - h * 0.95 - o.s * 0.15 * i)}a${n(o.s * 0.25 * i)} ${n(o.s * 0.25 * i)} 0 0 ${sd > 0 ? 1 : 0} 0 ${n(o.s * 0.3 * i)}`, 'none', ` stroke="${P.a2}" stroke-width="1.2"${op(0.9 - i * 0.2)}`);
    return s;
  } },
  { k: 'drohne', label: 'Lieferdrohne über der Stadt', f(c, o) {
    const P = c.P, x = o.x, y = c.hz * c.r.range(0.4, 0.75), w = o.s * 0.7;
    let s = '';
    let bx = o.x - o.s * 1.4;
    while (bx < o.x + o.s * 1.4) { const bw = o.s * c.r.range(0.2, 0.35); s += tower(c, bx, o.y, bw, o.s * c.r.range(0.3, 0.75), { side: 0 }); bx += bw + 3; }
    s += rect(x - w * 0.3, y - w * 0.08, w * 0.6, w * 0.16, P.dk) + line(x - w * 0.5, y - w * 0.12, x + w * 0.5, y - w * 0.12, P.dk, 1.2);
    for (const sd of [-1, 1]) s += ell(x + sd * w * 0.5, y - w * 0.16, w * 0.18, w * 0.03, P.dk, op(0.6));
    s += line(x, y + w * 0.08, x, y + w * 0.3, P.dk, 0.6) + rect(x - w * 0.12, y + w * 0.3, w * 0.24, w * 0.2, mix(P.a2, '#a0703c', 0.5));
    return s;
  } },
  { k: 'labor', room: true, label: 'Forschungslabor mit Bildschirmen', people: 0, center: true, f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 1.6, o.y - o.s * 1.3, o.s * 3.2, o.s * 1.3, mix(P.lt, P.far, 0.55), op(0.9));
    for (let i = 0; i < 3; i++) {
      const x = o.x + (i - 1) * o.s * 0.85;
      s += rect(x - o.s * 0.35, o.y - o.s * 1.05, o.s * 0.7, o.s * 0.42, P.dk) + rect(x - o.s * 0.32, o.y - o.s * 1.02, o.s * 0.64, o.s * 0.36, mix(P.a3, '#0b1d33', 0.6));
      const pts = Array.from({ length: 8 }, (_, j) => [x - o.s * 0.3 + j * o.s * 0.085, o.y - o.s * (0.75 + c.r() * 0.22)]).flat();
      s += pline(pts, c.r.pick([P.a2, '#5ef0b0', P.a1]), 1);
    }
    s += rect(o.x - o.s * 1.5, o.y - o.s * 0.35, o.s * 3, o.s * 0.06, P.dk) + person(c, o.x - o.s * 0.6, o.y, o.s * 0.75, { pose: 'stand' }) + person(c, o.x + o.s * 0.7, o.y, o.s * 0.7, { pose: 'phone', flip: true });
    return s;
  } },
  { k: 'quanten', room: true, label: 'Quantenrechner im Kühlschrank', center: true, people: 0, f(c, o) {
    const P = c.P, col = c.r.pick([P.a2, mix(P.a2, '#d9a441', 0.6), lighten(P.a1, 0.2)]);
    let s = rect(o.x - o.s * 1.6, o.y - o.s * 1.5, o.s * 3.2, o.s * 1.5, mix(P.dk, P.a3, 0.3), op(0.9));
    const levels = 5;
    for (let i = 0; i < levels; i++) {
      const y = o.y - o.s * 1.3 + i * o.s * 0.24, w = o.s * (0.9 - i * 0.12);
      s += rect(o.x - w / 2, y, w, o.s * 0.05, col);
      if (i < levels - 1) for (let j = -2; j <= 2; j++) s += line(o.x + j * w * 0.18, y + o.s * 0.05, o.x + j * w * 0.15, y + o.s * 0.24, lighten(col, 0.3), 0.7);
    }
    s += rect(o.x - o.s * 0.1, o.y - o.s * 0.3, o.s * 0.2, o.s * 0.12, col) + circ(o.x, o.y - o.s * 0.15, o.s * 0.06, '#7fd4ff', op(0.9)) + circ(o.x, o.y - o.s * 0.15, o.s * 0.18, '#7fd4ff', op(0.2));
    return s;
  } },
];
