// Hauptmotive: Konsum, Bau/Immobilien, Agrar, Verkehr. Je acht parametrische Motive.
import { n, rect, rrect, circ, ell, poly, path, line, pline, g, op, box, lin } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { tower, house, hall, silo, tank, sign, windows, wall, flag } from '../parts/build.js';
import { tree, fence, lamp, haybale, bench, hedge, signpost } from '../parts/props.js';
import { crowd, person } from '../parts/people.js';
import { car, truck, bus, tram, train, plane, tractor, excavator } from '../parts/vehicles.js';
import { water } from '../parts/land.js';
import { shadow } from './a.js';

/** Markise mit Streifen */
const awning = (c, x, y, w, h, c1, c2) => {
  const k = Math.max(3, Math.round(w / 6));
  let s = '';
  for (let i = 0; i < k; i++) s += poly([x + (i * w) / k, y, x + ((i + 1) * w) / k, y, x + ((i + 1) * w) / k + 1, y + h, x + (i * w) / k + 1, y + h], i % 2 ? c2 : c1);
  return s + path(Array.from({ length: k }, (_, i) => `M${n(x + (i * w) / k + 1)} ${n(y + h)}a${n(w / k / 2)} ${n(h * 0.25)} 0 0 0 ${n(w / k)} 0`).join(''), c1);
};

export const konsum = [
  { k: 'ladenzeile', label: 'Ladenzeile mit Markisen', people: 3, f(c, o) {
    const P = c.P; let s = '';
    const k = c.r.int(3, 4), w = (o.s * 3) / k;
    for (let i = 0; i < k; i++) {
      const x = o.x - o.s * 1.5 + i * w, h = o.s * c.r.range(0.9, 1.2);
      s += rect(x, o.y - h, w - 1, h, wall(c, i + c.r.int(0, 5))) + windows(c, x + 2, o.y - h + 3, w - 5, h * 0.4, { style: 'grid', cols: 2, rows: 2 });
      s += rect(x + w * 0.1, o.y - h * 0.38, w * 0.8 - 1, h * 0.38, c.T.night ? P.lamp : P.win) + awning(c, x, o.y - h * 0.48, w - 1, h * 0.1, c.r.pick([P.a1, P.a3, P.a2]), P.lt);
    }
    return s;
  } },
  { k: 'markt', label: 'Wochenmarkt mit Ständen', people: 4, f(c, o) {
    const P = c.P; let s = '';
    for (let i = 0; i < 3; i++) {
      const x = o.x + (i - 1) * o.s * 0.95, w = o.s * 0.85, h = o.s * 0.6, col = c.r.pick([P.a1, P.a3, P.a2]);
      s += rect(x - w / 2 + 1, o.y - h, 1.2, h, P.dk) + rect(x + w / 2 - 2, o.y - h, 1.2, h, P.dk) + awning(c, x - w / 2, o.y - h, w, h * 0.2, col, P.lt) + rect(x - w / 2, o.y - h * 0.38, w, h * 0.08, darken(P.a2, 0.4));
      for (let j = 0; j < 6; j++) s += circ(x - w * 0.4 + j * w * 0.16, o.y - h * 0.42, w * 0.06, c.r.pick([P.a1, P.a2, '#7fb54a', '#e8a33d']));
    }
    return s;
  } },
  { k: 'tueten', label: 'Einkaufstüten', center: true, people: 0, f(c, o) {
    const P = c.P; let s = shadow(c, o.x, o.y, o.s * 2.2);
    const k = c.r.int(3, 4);
    for (let i = 0; i < k; i++) {
      const w = o.s * c.r.range(0.4, 0.6), h = w * c.r.range(1.1, 1.4), x = o.x + (i - (k - 1) / 2) * o.s * 0.45, col = c.r.pick([P.a1, P.a2, P.a3, P.lt]);
      s += rect(x - w / 2, o.y - h, w, h, col) + poly([x + w / 2, o.y - h, x + w * 0.62, o.y - h * 0.95, x + w * 0.62, o.y, x + w / 2, o.y], darken(col, 0.2)) + path(`M${n(x - w * 0.2)} ${n(o.y - h)}a${n(w * 0.2)} ${n(w * 0.25)} 0 0 1 ${n(w * 0.4)} 0`, 'none', ` stroke="${darken(col, 0.4)}" stroke-width="1.2"`);
      s += circ(x, o.y - h * 0.5, w * 0.15, lighten(col, 0.5), op(0.8));
    }
    return s;
  } },
  { k: 'kaufhaus', label: 'Kaufhaus am Abend', tods: ['dusk', 'night', 'snow', 'rain', 'fog', 'overcast', 'day'], f(c, o) {
    const P = c.P;
    let s = shadow(c, o.x, o.y, o.s * 3) + tower(c, o.x - o.s * 1.3, o.y, o.s * 2.6, o.s * 1.0, { win: 'band', roof: 'step', col: mix(P.lt, P.a2, 0.2) });
    s += rect(o.x - o.s * 1.2, o.y - o.s * 0.3, o.s * 2.4, o.s * 0.3, c.T.night ? P.lamp : P.win) + rect(o.x - o.s * 0.2, o.y - o.s * 0.3, o.s * 0.4, o.s * 0.3, P.dk, op(0.5));
    for (let i = 0; i < 9; i++) s += circ(o.x - o.s * 1.2 + i * o.s * 0.3, o.y - o.s * 0.36, 1.1, c.r.pick([P.a1, P.a2, '#ffffff']));
    return s;
  } },
  { k: 'cafe', label: 'Café mit Terrasse', people: 0, f(c, o) {
    const P = c.P;
    let s = house(c, o.x - o.s * 0.8, o.y, o.s * 1.6, o.s * 0.9, { flat: true }) + awning(c, o.x - o.s * 0.85, o.y - o.s * 0.55, o.s * 1.7, o.s * 0.12, c.r.pick([P.a1, P.a3]), P.lt);
    for (let i = 0; i < 3; i++) { const x = o.x - o.s * 0.9 + i * o.s * 0.9; s += rect(x - o.s * 0.15, o.y + o.s * 0.05, o.s * 0.3, o.s * 0.03, P.dk) + rect(x - 0.6, o.y + o.s * 0.05, 1.2, o.s * 0.2, P.dk) + path(`M${n(x - o.s * 0.2)} ${n(o.y - o.s * 0.15)}l${n(o.s * 0.2)} ${n(-o.s * 0.15)}l${n(o.s * 0.2)} ${n(o.s * 0.15)}z`, c.r.pick([P.a2, P.lt])) + rect(x - 0.4, o.y - o.s * 0.15, 0.8, o.s * 0.2, P.dk); }
    s += person(c, o.x - o.s * 1.2, o.y + o.s * 0.25, o.s * 0.45) + person(c, o.x + o.s * 0.3, o.y + o.s * 0.25, o.s * 0.45, { pose: 'phone' });
    return s;
  } },
  { k: 'pakete', label: 'Paketstapel vor der Haustür', center: true, people: 0, f(c, o) {
    const P = c.P, card = mix('#c49a62', P.a2, 0.2);
    let s = rect(o.x - o.s * 1.6, o.y - o.s * 1.4, o.s * 3.2, o.s * 1.4, wall(c, c.r.int(0, 7))) + rect(o.x + o.s * 0.3, o.y - o.s * 1.1, o.s * 0.55, o.s * 1.1, darken(P.a3, 0.3)) + circ(o.x + o.s * 0.75, o.y - o.s * 0.55, 1.4, P.a2);
    const k = c.r.int(3, 6);
    for (let i = 0; i < k; i++) { const w = o.s * c.r.range(0.25, 0.45), x = o.x - o.s * 1.0 + (i % 3) * o.s * 0.42, y = o.y - Math.floor(i / 3) * o.s * 0.3; s += rect(x, y - w * 0.7, w, w * 0.7, i % 2 ? card : darken(card, 0.12)) + rect(x + w * 0.42, y - w * 0.7, w * 0.16, w * 0.7, lighten(card, 0.3), op(0.7)); }
    return s;
  } },
  { k: 'einkaufswagen', label: 'Einkaufswagen vor dem Supermarkt', center: true, f(c, o) {
    const P = c.P, w = o.s * 0.9, h = o.s * 0.55, x = o.x - w / 2, y = o.y - h - o.s * 0.15;
    let s = hall(c, o.x - o.s * 1.6, o.y - o.s * 0.4, o.s * 3.2, o.s * 0.6, { k: 'box', col: mix(P.lt, P.a1, 0.15) }) + rect(o.x - o.s * 1.4, o.y - o.s * 0.95, o.s * 0.8, o.s * 0.12, P.a1);
    let d = '';
    for (let i = 0; i <= 6; i++) d += `M${n(x + (w * i) / 6)} ${n(y)}l${n(w * 0.05)} ${n(h)}`;
    for (let j = 0; j <= 3; j++) d += `M${n(x + j * w * 0.0125)} ${n(y + (h * j) / 3)}h${n(w)}`;
    s += path(d, 'none', ` stroke="${mix(P.lt, P.dk, 0.3)}" stroke-width="0.8"`) + pline([x - w * 0.2, y - h * 0.15, x, y, x + w * 0.08, y + h + o.s * 0.05, x + w, y + h + o.s * 0.05], P.dk, 1.2);
    s += circ(x + w * 0.15, o.y - 2, 2.4, P.dk) + circ(x + w * 0.9, o.y - 2, 2.4, P.dk);
    for (let i = 0; i < 4; i++) s += rect(x + w * (0.1 + i * 0.2), y - o.s * 0.12, w * 0.15, o.s * 0.15, c.r.pick([P.a1, P.a2, P.a3, '#7fb54a']));
    return s;
  } },
  { k: 'schaufenster', label: 'Schaufenster mit Preisschildern', center: true, people: 1, f(c, o) {
    const P = c.P, w = o.s * 2.6, h = o.s * 1.2;
    let s = rect(o.x - w / 2 - 4, o.y - h - 8, w + 8, h + 8, wall(c, c.r.int(0, 7))) + rect(o.x - w / 2, o.y - h, w, h, c.T.night ? mix(P.lamp, P.lt, 0.5) : mix(P.win, P.lt, 0.4));
    for (let i = 0; i < 4; i++) {
      const x = o.x - w * 0.38 + i * w * 0.25, hh = h * c.r.range(0.3, 0.6);
      s += rect(x - w * 0.06, o.y - hh, w * 0.12, hh, c.r.pick([P.a1, P.a2, P.a3, P.dk])) + rect(x - w * 0.04, o.y - hh - h * 0.12, w * 0.08, h * 0.08, P.lt) + rect(x - w * 0.03, o.y - hh - h * 0.1, w * 0.06, 1, P.a1);
    }
    return s + rect(o.x - w / 2, o.y - h, w, h * 0.12, P.a1);
  } },
];

/** Baukran mit Ausleger, Gegengewicht und Last */
function towerCrane(c, x, yb, h, dir = 1) {
  const P = c.P, col = c.r.pick([mix(P.a2, '#f2b53a', 0.6), P.a1, mix(P.a1, '#e05a3a', 0.5)]), jib = h * 0.8, w = Math.max(2.5, h * 0.05);
  let d = `M${n(x)} ${n(yb)}V${n(yb - h)}M${n(x + w)} ${n(yb)}V${n(yb - h)}`;
  for (let y = yb; y > yb - h; y -= w * 1.6) d += `M${n(x)} ${n(y)}L${n(x + w)} ${n(y - w * 1.6)}`;
  let s = path(d, 'none', ` stroke="${col}" stroke-width="0.8"`);
  s += rect(x - jib * 0.3 * dir + (dir < 0 ? w : 0), yb - h - w, jib * 1.3 * dir, w, col, dir < 0 ? ` transform="translate(${n(2 * x + w)} 0) scale(-1 1)"` : '');
  s += poly([x, yb - h - w, x + w / 2, yb - h - w * 4, x + w, yb - h - w], col) + rect(x - w, yb - h + w * 0.2, w * 3, w * 1.4, P.dk) + rect(x - jib * 0.28 * dir - (dir > 0 ? 0 : w * 2), yb - h, w * 2, w * 1.4, mix(P.lt, P.dk, 0.4));
  const lx = x + jib * c.r.range(0.4, 0.95) * dir;
  s += line(lx, yb - h, lx, yb - h * c.r.range(0.35, 0.7), P.dk, 0.5);
  return s;
}

export const bau = [
  { k: 'rohbau', label: 'Rohbau mit Turmdrehkran', f(c, o) {
    const P = c.P, w = o.s * 1.3, floors = c.r.int(4, 7), fh = o.s * 0.15, x = o.x - w / 2;
    let s = shadow(c, o.x, o.y, w * 1.4);
    for (let i = 0; i < floors; i++) s += rect(x, o.y - (i + 1) * fh, w, fh * 0.2, mix(P.lt, P.dk, 0.25)) + path(Array.from({ length: 5 }, (_, j) => box(x + j * (w / 4) - (j === 4 ? 2 : 0), o.y - (i + 1) * fh, 2, fh)).join(''), mix(P.lt, P.dk, 0.35));
    s += windows(c, x + 2, o.y - fh * 2, w - 4, fh * 2, { style: 'glass' }) + towerCrane(c, o.x + w * 0.7, o.y, o.s * 1.6, -1);
    return s;
  } },
  { k: 'geruest', label: 'Fassade im Gerüst', f(c, o) {
    const P = c.P, w = o.s * 1.8, h = o.s * 1.1, x = o.x - w / 2;
    let s = tower(c, x, o.y, w, h, { win: 'grid' });
    let d = '';
    for (let i = 0; i <= 6; i++) d += `M${n(x - 3 + (w + 6) * i / 6)} ${n(o.y)}V${n(o.y - h - 4)}`;
    for (let j = 0; j <= 5; j++) d += `M${n(x - 3)} ${n(o.y - (h + 4) * j / 5)}H${n(x + w + 3)}`;
    for (let j = 0; j < 5; j++) d += `M${n(x - 3)} ${n(o.y - (h + 4) * j / 5)}L${n(x - 3 + (w + 6) / 6)} ${n(o.y - (h + 4) * (j + 1) / 5)}`;
    s += path(d, 'none', ` stroke="${mix(P.a2, P.dk, 0.3)}" stroke-width="0.8"`) + rect(x - 3, o.y - h * 0.55, (w + 6) * 0.5, h * 0.4, c.r.pick(['#4f8fbf', '#7fb54a', P.a3]), op(0.35));
    return s;
  } },
  { k: 'neubau', label: 'Neubausiedlung', f(c, o) {
    let s = '';
    const k = c.r.int(3, 5);
    for (let i = 0; i < k; i++) { const w = o.s * c.r.range(0.45, 0.6), x = o.x - o.s * 1.4 + i * (o.s * 2.8 / k); s += house(c, x, o.y, w, w * c.r.range(0.7, 1), { col: wall(c, i * 2) }); }
    s += fence(c, o.x - o.s * 1.5, o.x + o.s * 1.5, o.y + o.s * 0.15, o.s * 0.12) + signpost(c, o.x + o.s * 1.6, o.y + o.s * 0.15, o.s * 0.4);
    return s;
  } },
  { k: 'bagger', label: 'Bagger in der Baugrube', base: 0.68, f(c, o) {
    const P = c.P;
    let s = path(`M${n(o.x - o.s * 1.6)} ${n(o.y)}l${n(o.s * 0.3)} ${n(o.s * 0.3)}h${n(o.s * 2.6)}l${n(o.s * 0.3)} ${n(-o.s * 0.3)}z`, mix('#9a7650', P.ground, 0.3));
    s += excavator(c, o.x - o.s * 0.3, o.y, o.s * 1.1, c.r.sign()) + poly([o.x + o.s * 0.8, o.y, o.x + o.s * 1.1, o.y - o.s * 0.35, o.x + o.s * 1.45, o.y], mix('#9a7650', P.ground, 0.15));
    return s;
  } },
  { k: 'ziegel', label: 'Ziegelstapel und Betonmischer', center: true, f(c, o) {
    const P = c.P, brick = mix('#b5553c', P.a1, 0.3); let s = shadow(c, o.x, o.y, o.s * 2.6);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4 - (j % 2 ? 1 : 0); i++) s += rect(o.x - o.s * 1.2 + i * o.s * 0.26 + (j % 2) * o.s * 0.13, o.y - (j + 1) * o.s * 0.11, o.s * 0.24, o.s * 0.1, i % 2 ? brick : darken(brick, 0.1));
    const mx = o.x + o.s * 0.6;
    s += `<g transform="rotate(-20 ${n(mx)} ${n(o.y - o.s * 0.45)})">${ell(mx, o.y - o.s * 0.45, o.s * 0.35, o.s * 0.25, c.r.pick([P.a2, P.a1, P.a3]))}${path(Array.from({ length: 3 }, (_, i) => `M${n(mx - o.s * 0.25 + i * o.s * 0.17)} ${n(o.y - o.s * 0.68)}l${n(o.s * 0.1)} ${n(o.s * 0.45)}`).join(''), 'none', ` stroke="${P.dk}" stroke-width="0.8"${op(0.5)}`)}</g>`;
    s += line(mx - o.s * 0.3, o.y, mx, o.y - o.s * 0.3, P.dk, 1.5) + line(mx + o.s * 0.3, o.y, mx, o.y - o.s * 0.3, P.dk, 1.5);
    return s;
  } },
  { k: 'wohnblock', label: 'Wohnblock mit Balkonen', f(c, o) {
    const P = c.P, w = o.s * 1.4, h = o.s * 1.3, x = o.x - w / 2;
    let s = shadow(c, o.x, o.y, w * 1.4) + tower(c, x, o.y, w, h, { win: 'grid', roof: c.r.pick(['flat', 'slant']) });
    const floors = 6;
    for (let i = 0; i < floors; i++) for (let j = 0; j < 3; j++) s += rect(x + w * (0.08 + j * 0.31), o.y - h + h * (0.12 + i * 0.14), w * 0.24, h * 0.03, c.r.pick([P.a1, P.a3, P.lt, P.a2]));
    s += tree(c, o.x - w * 0.8, o.y + o.s * 0.05, o.s * 0.6) + tree(c, o.x + w * 0.85, o.y + o.s * 0.05, o.s * 0.5);
    return s;
  } },
  { k: 'brueckenbau', label: 'Brücke im Bau', base: 0.62, f(c, o) {
    const P = c.P, col = mix(P.lt, P.far, 0.35), y = o.y - o.s * 0.55;
    let s = water(c, o.y, c.H, { lines: 6 });
    for (let i = 0; i < 4; i++) s += rect(o.x - o.s * 1.5 + i * o.s, y, o.s * 0.15, o.y - y + 4, col);
    s += rect(-5, y - o.s * 0.08, o.x + o.s * 0.6, o.s * 0.1, col) + rect(o.x + o.s * 1.0, y - o.s * 0.08, c.W, o.s * 0.1, col) + towerCrane(c, o.x + o.s * 0.75, y - o.s * 0.08, o.s * 1.1, -1);
    return s;
  } },
  { k: 'makler', label: 'Haus mit Verkaufsschild', center: true, f(c, o) {
    const P = c.P;
    let s = house(c, o.x - o.s * 0.75, o.y - o.s * 0.15, o.s * 1.5, o.s * 0.9) + hedge(c, o.x - o.s * 1.3, o.y + o.s * 0.05, o.s * 0.8, o.s * 0.2) + tree(c, o.x + o.s * 1.2, o.y, o.s * 0.8);
    s += sign(c, o.x + o.s * 0.2, o.y + o.s * 0.12, o.s * 0.5, o.s * 0.5, c.r.pick([P.a1, P.a3]), 1);
    return s;
  } },
];

export const agrar = [
  { k: 'weizen', label: 'Weizenfeld mit Traktor', base: 0.6, f(c, o) {
    const P = c.P, col = mix('#e0b84f', P.a2, 0.3);
    let s = rect(0, o.y - o.s * 0.05, c.W, c.H, col);
    let d = '';
    for (let i = 0; i < 60; i++) { const x = c.r() * c.W, y = o.y + c.r() * (c.H - o.y); d += `M${n(x)} ${n(y)}l-1 ${n(-3 - (y - o.y) * 0.05)}`; }
    s += path(d, 'none', ` stroke="${darken(col, 0.25)}" stroke-width="0.8"`) + tractor(c, o.x, o.y + o.s * 0.1, o.s * 0.7, c.r.sign());
    return s;
  } },
  { k: 'silos', label: 'Getreidesilos', f(c, o) {
    let s = shadow(c, o.x, o.y, o.s * 2.4);
    const k = c.r.int(2, 4);
    for (let i = 0; i < k; i++) s += silo(c, o.x + (i - k / 2) * o.s * 0.42, o.y, o.s * 0.38, o.s * c.r.range(1, 1.3));
    s += tower(c, o.x + (k / 2) * o.s * 0.42, o.y, o.s * 0.3, o.s * 1.5, { side: 2, win: 'none', roof: 'slant' });
    return s;
  } },
  { k: 'hof', label: 'Bauernhof mit Scheune', f(c, o) {
    const P = c.P, red = mix('#a8412f', P.a1, 0.4), w = o.s * 1.3, h = o.s * 0.6;
    let s = shadow(c, o.x, o.y, o.s * 2.8) + rect(o.x - w / 2, o.y - h, w, h, red) + poly([o.x - w * 0.58, o.y - h, o.x, o.y - h * 1.75, o.x + w * 0.58, o.y - h], darken(red, 0.3));
    s += rect(o.x - w * 0.18, o.y - h * 0.7, w * 0.36, h * 0.7, darken(red, 0.4)) + path(`M${n(o.x - w * 0.18)} ${n(o.y - h * 0.7)}l${n(w * 0.36)} ${n(h * 0.7)}M${n(o.x + w * 0.18)} ${n(o.y - h * 0.7)}l${n(-w * 0.36)} ${n(h * 0.7)}`, 'none', ` stroke="${P.lt}" stroke-width="1"`);
    s += silo(c, o.x + w * 0.6, o.y, o.s * 0.3, o.s * 1.0) + haybale(c, o.x - w * 0.8, o.y + o.s * 0.08, o.s * 0.12) + fence(c, o.x - o.s * 1.6, o.x - w * 0.6, o.y + o.s * 0.12, o.s * 0.15);
    return s;
  } },
  { k: 'maehdrescher', label: 'Mähdrescher bei der Ernte', base: 0.62, tods: ['day', 'dusk', 'dawn', 'overcast', 'fog'], f(c, o) {
    const P = c.P, col = c.r.pick([mix('#4f9a3a', P.leaf, 0.3), P.a1, mix(P.a2, '#e0b030', 0.5)]), w = o.s * 1.4, h = w * 0.45, x = o.x;
    let s = rect(0, o.y - o.s * 0.05, c.W, c.H, mix('#e0b84f', P.ground, 0.25));
    s += rect(x - w * 0.35, o.y - h, w * 0.65, h * 0.7, col) + rect(x + w * 0.05, o.y - h * 1.25, w * 0.25, h * 0.35, col) + rect(x + w * 0.08, o.y - h * 1.2, w * 0.18, h * 0.2, P.winCar);
    s += rect(x + w * 0.3, o.y - h * 0.35, w * 0.3, h * 0.25, darken(col, 0.3)) + path(Array.from({ length: 6 }, (_, i) => `M${n(x + w * 0.32 + i * w * 0.05)} ${n(o.y - h * 0.1)}v${n(-h * 0.25)}`).join(''), 'none', ` stroke="${P.dk}" stroke-width="0.8"`);
    s += line(x - w * 0.3, o.y - h * 0.9, x - w * 0.55, o.y - h * 1.1, darken(col, 0.2), 2) + circ(x - w * 0.2, o.y - h * 0.15, h * 0.22, P.dk) + circ(x + w * 0.15, o.y - h * 0.12, h * 0.15, P.dk);
    s += ell(x + w * 0.5, o.y - h * 0.4, w * 0.25, h * 0.4, mix('#e8d08a', P.lt, 0.3), op(0.45));
    return s;
  } },
  { k: 'weide', label: 'Weide mit Kühen', f(c, o) {
    const P = c.P; let s = fence(c, -2, c.W + 2, o.y - o.s * 0.2, o.s * 0.2);
    const k = c.r.int(2, 4);
    for (let i = 0; i < k; i++) {
      const x = o.x + (i - (k - 1) / 2) * o.s * 0.8, y = o.y + c.r.range(-0.05, 0.15) * o.s, w = o.s * 0.5, h = w * 0.5, d = c.r.sign(), col = c.r.pick(['#f2efe8', '#6b4a35', '#2e2a28']);
      s += `<g transform="translate(${n(x)} ${n(y)}) scale(${d} 1)">${rrect(-w / 2, -h * 1.3, w * 0.8, h * 0.6, h * 0.25, col)}${rect(-w * 0.45, -h * 0.75, 2, h * 0.75, darken(col, 0.3))}${rect(w * 0.18, -h * 0.75, 2, h * 0.75, darken(col, 0.3))}${rrect(w * 0.25, -h * 1.45, w * 0.28, h * 0.4, h * 0.12, col)}${circ(-w * 0.1, -h, h * 0.15, col === '#f2efe8' ? '#2e2a28' : '#f2efe8')}</g>`;
    }
    return s + tree(c, o.x + o.s * 1.4, o.y - o.s * 0.15, o.s * 0.8);
  } },
  { k: 'gewaechshaus', label: 'Gewächshäuser', f(c, o) {
    const P = c.P; let s = '';
    for (let i = 0; i < 3; i++) {
      const x = o.x + (i - 1) * o.s * 0.95, w = o.s * 0.85, h = o.s * 0.5;
      s += path(`M${n(x - w / 2)} ${n(o.y)}v${n(-h * 0.5)}q${n(w / 2)} ${n(-h)} ${n(w)} 0v${n(h * 0.5)}z`, mix('#dff3f0', P.skyA, 0.3), op(0.75)) + path(Array.from({ length: 5 }, (_, j) => `M${n(x - w / 2 + (w * (j + 1)) / 6)} ${n(o.y)}v${n(-h * 0.8)}`).join(''), 'none', ` stroke="${P.lt}" stroke-width="0.6"`);
      for (let j = 0; j < 5; j++) s += circ(x - w * 0.35 + j * w * 0.18, o.y - h * 0.15, w * 0.06, P.leaf);
    }
    return s;
  } },
  { k: 'weinlese', label: 'Weinlese am Hang', people: 0, f(c, o) {
    const P = c.P; let s = '';
    for (let j = 0; j < 4; j++) { const y = o.y - j * o.s * 0.22; s += line(0, y, c.W, y - o.s * 0.1, P.dk, 0.6); for (let x = (j % 2) * 8; x < c.W; x += 16) s += circ(x, y - o.s * 0.08 - (x / c.W) * o.s * 0.1, o.s * 0.08, P.leaf) + circ(x + 2, y - o.s * 0.03 - (x / c.W) * o.s * 0.1, o.s * 0.035, mix('#5a2a5e', P.a1, 0.2)); }
    s += person(c, o.x, o.y + o.s * 0.2, o.s * 0.5, { pose: 'stand' }) + rect(o.x + o.s * 0.2, o.y + o.s * 0.05, o.s * 0.2, o.s * 0.15, mix('#c49a62', P.a2, 0.2));
    return s;
  } },
  { k: 'bewaesserung', label: 'Bewässerung auf dem Acker', f(c, o) {
    const P = c.P; let s = rows(c, o.y - o.s * 0.1);
    const k = c.r.int(4, 6), y = o.y - o.s * 0.5;
    s += rect(o.x - o.s * 1.6, y, o.s * 3.2, 2, mix(P.lt, P.dk, 0.3));
    for (let i = 0; i < k; i++) { const x = o.x - o.s * 1.5 + i * (o.s * 3 / (k - 1)); s += line(x, y, x - o.s * 0.15, o.y, P.dk, 0.8) + line(x, y, x + o.s * 0.15, o.y, P.dk, 0.8) + path(`M${n(x - o.s * 0.25)} ${n(y + o.s * 0.35)}q${n(o.s * 0.25)} ${n(-o.s * 0.4)} ${n(o.s * 0.5)} 0`, 'none', ` stroke="#bfe6ff" stroke-width="1.2"${op(0.7)}`); }
    return s;
  } },
];
const rows = (c, y0) => { let d = ''; for (let i = -10; i <= 10; i++) d += `M${n(c.W / 2 + i * 6)} ${n(y0)}L${n(c.W / 2 + i * 40)} ${n(c.H)}`; return rect(0, y0, c.W, c.H - y0, mix(c.P.ground, '#7a5a3a', 0.35)) + path(d, 'none', ` stroke="${c.P.leaf}" stroke-width="1.6"`); };

export const verkehr = [
  { k: 'autobahn', label: 'Autobahn mit Verkehr', base: 0.75, f(c, o) {
    const P = c.P, y = o.y;
    let s = rect(0, y - o.s * 0.3, c.W, o.s * 0.5, mix(P.dk, P.mid, 0.45)) + path(`M0 ${n(y - o.s * 0.06)}H${n(c.W)}`, 'none', ` stroke="${P.lt}" stroke-width="1" stroke-dasharray="10 8"`);
    for (let i = 0; i < c.r.int(3, 6); i++) s += car(c, c.r() * c.W, y - o.s * (i % 2 ? 0.12 : -0.12), o.s * 0.5, undefined, i % 2 ? -1 : 1);
    s += rect(o.x - o.s * 1.2, y - o.s * 0.95, o.s * 2.4, o.s * 0.25, '#2f7a4a') + rect(o.x - o.s * 1.15, y - o.s * 0.92, o.s * 2.3, o.s * 0.19, 'none', ` stroke="#ffffff" stroke-width="0.8"`) + rect(o.x - o.s * 1.1, y - o.s * 0.7, 2, o.s * 0.42, P.dk) + rect(o.x + o.s * 1.1, y - o.s * 0.7, 2, o.s * 0.42, P.dk);
    return s;
  } },
  { k: 'viadukt', label: 'Zug auf dem Viadukt', base: 0.72, f(c, o) {
    const P = c.P, top = o.y - o.s * 0.7, col = mix(P.lt, P.far, 0.3);
    let s = rect(-5, top, c.W + 10, o.s * 0.1, col);
    for (let x = -10; x < c.W + 20; x += o.s * 0.6) s += path(`M${n(x)} ${n(o.y)}V${n(top + o.s * 0.3)}a${n(o.s * 0.22)} ${n(o.s * 0.2)} 0 0 1 ${n(o.s * 0.44)} 0V${n(o.y)}h${n(o.s * 0.16)}V${n(top)}h${n(-o.s * 0.76)}V${n(o.y)}z`, col);
    s += train(c, o.x - o.s * 1.8, top, o.s * 3.6, c.r.int(3, 5), 'pax');
    return s;
  } },
  { k: 'flughafen', label: 'Flughafen mit Tower', f(c, o) {
    const P = c.P;
    let s = rect(0, o.y - o.s * 0.05, c.W, o.s * 0.1, mix(P.dk, P.mid, 0.4)) + hall(c, o.x - o.s * 1.6, o.y - o.s * 0.05, o.s * 1.5, o.s * 0.3, { k: 'barrel' });
    const tx = o.x + o.s * 0.3;
    s += rect(tx - o.s * 0.06, o.y - o.s * 1.1, o.s * 0.12, o.s * 1.05, mix(P.lt, P.far, 0.2)) + poly([tx - o.s * 0.2, o.y - o.s * 1.1, tx + o.s * 0.2, o.y - o.s * 1.1, tx + o.s * 0.15, o.y - o.s * 1.3, tx - o.s * 0.15, o.y - o.s * 1.3], P.winCar) + rect(tx - o.s * 0.18, o.y - o.s * 1.36, o.s * 0.36, o.s * 0.06, P.lt);
    s += plane(c, o.x + o.s * 1.0, o.y - o.s * 0.12, o.s * 1.2, -1) + plane(c, o.x - o.s * 0.4, c.hz * 0.6, o.s * 0.7, 1, 12);
    return s;
  } },
  { k: 'tram', label: 'Straßenbahn in der Innenstadt', f(c, o) {
    const P = c.P;
    let s = tower(c, o.x - o.s * 1.7, o.y - o.s * 0.25, o.s * 0.8, o.s * 0.9, { side: 0 }) + tower(c, o.x + o.s * 0.9, o.y - o.s * 0.25, o.s * 0.8, o.s * 1.1, { side: 0 });
    s += rect(0, o.y - o.s * 0.05, c.W, o.s * 0.1, mix(P.dk, P.mid, 0.4)) + line(0, o.y, c.W, o.y, mix(P.lt, P.dk, 0.4), 0.6) + tram(c, o.x, o.y - o.s * 0.02, o.s * 1.8);
    return s;
  } },
  { k: 'bruecke', label: 'Brücke mit Pendlerverkehr', base: 0.6, f(c, o) {
    const P = c.P, y = o.y - o.s * 0.3, col = c.r.pick([P.a1, mix(P.a1, P.dk, 0.3), P.a3]);
    let s = water(c, o.y - o.s * 0.1, c.H, { lines: 8 }) + rect(-5, y, c.W + 10, o.s * 0.08, mix(P.lt, P.dk, 0.3));
    let d = '';
    for (let i = 0; i < 7; i++) { const x0 = o.x - o.s * 1.8 + i * o.s * 0.6; d += `M${n(x0)} ${n(y)}l${n(o.s * 0.3)} ${n(-o.s * 0.4)}l${n(o.s * 0.3)} ${n(o.s * 0.4)}`; }
    s += path(`${d}M${n(o.x - o.s * 1.8)} ${n(y - o.s * 0.4)}h${n(o.s * 3.9)}`, 'none', ` stroke="${col}" stroke-width="1.6"`);
    for (let i = 0; i < 4; i++) s += car(c, o.x - o.s * 1.5 + i * o.s * 0.8, y, o.s * 0.35, undefined, i % 2 ? -1 : 1);
    for (let x = -10; x < c.W; x += o.s * 0.9) s += rect(x, y + o.s * 0.08, o.s * 0.1, o.y - y + 4, mix(P.lt, P.dk, 0.35));
    return s;
  } },
  { k: 'bahnhof', label: 'Bahnhofshalle', f(c, o) {
    const P = c.P, w = o.s * 2.6, h = o.s * 0.9;
    let s = shadow(c, o.x, o.y, w) + rect(o.x - w / 2, o.y - h * 0.6, w, h * 0.6, mix(P.lt, P.far, 0.2)) + path(`M${n(o.x - w * 0.42)} ${n(o.y - h * 0.6)}a${n(w * 0.42)} ${n(h * 0.5)} 0 0 1 ${n(w * 0.84)} 0z`, mix(P.lt, P.a3, 0.2));
    s += path(`M${n(o.x - w * 0.36)} ${n(o.y - h * 0.62)}a${n(w * 0.36)} ${n(h * 0.42)} 0 0 1 ${n(w * 0.72)} 0z`, P.win) + path(Array.from({ length: 7 }, (_, i) => `M${n(o.x - w * 0.36 + i * w * 0.12)} ${n(o.y - h * 0.62)}V${n(o.y - h * 1.0)}`).join(''), 'none', ` stroke="${mix(P.lt, P.dk, 0.3)}" stroke-width="0.8"`);
    s += rect(o.x - o.s * 0.3, o.y - h * 0.95 - o.s * 0.3, o.s * 0.6, o.s * 0.15, P.lt) + circ(o.x, o.y - h * 0.62 - o.s * 0.05, o.s * 0.1, P.lt) + windows(c, o.x - w * 0.48, o.y - h * 0.5, w * 0.96, h * 0.4, { style: 'arch' });
    return s;
  } },
  { k: 'ladesaeule', label: 'Ladesäulen für Elektroautos', center: true, f(c, o) {
    const P = c.P; let s = rect(o.x - o.s * 1.6, o.y - o.s * 0.95, o.s * 3.2, o.s * 0.08, mix(P.lt, P.dk, 0.3)) + rect(o.x - o.s * 1.5, o.y - o.s * 0.87, 2, o.s * 0.87, P.dk) + rect(o.x + o.s * 1.5, o.y - o.s * 0.87, 2, o.s * 0.87, P.dk);
    for (let i = 0; i < 3; i++) { const x = o.x + (i - 1) * o.s; s += rrect(x - o.s * 0.08, o.y - o.s * 0.5, o.s * 0.16, o.s * 0.5, 2, c.r.pick([P.a3, '#2f9e7a', P.a1])) + rect(x - o.s * 0.05, o.y - o.s * 0.45, o.s * 0.1, o.s * 0.08, '#7fd4ff') + path(`M${n(x + o.s * 0.08)} ${n(o.y - o.s * 0.3)}q${n(o.s * 0.15)} ${n(o.s * 0.1)} ${n(o.s * 0.25)} ${n(o.s * 0.2)}`, 'none', ` stroke="${P.dk}" stroke-width="1"`); }
    s += car(c, o.x - o.s * 0.5, o.y + o.s * 0.05, o.s * 0.7, undefined, 1) + car(c, o.x + o.s * 0.55, o.y + o.s * 0.05, o.s * 0.7, undefined, -1);
    return s;
  } },
  { k: 'bushaltestelle', label: 'Bus an der Haltestelle', f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 1.4, o.y - o.s * 0.6, o.s * 0.7, o.s * 0.05, P.dk) + rect(o.x - o.s * 1.4, o.y - o.s * 0.55, o.s * 0.7, o.s * 0.5, mix(P.win, P.lt, 0.4), op(0.6)) + rect(o.x - o.s * 1.42, o.y - o.s * 0.6, 1.4, o.s * 0.6, P.dk) + rect(o.x - o.s * 0.72, o.y - o.s * 0.6, 1.4, o.s * 0.6, P.dk);
    s += person(c, o.x - o.s * 1.2, o.y, o.s * 0.45, { pose: 'phone' }) + person(c, o.x - o.s * 0.95, o.y, o.s * 0.42) + bus(c, o.x + o.s * 0.5, o.y + o.s * 0.05, o.s * 1.6, undefined, -1);
    return s;
  } },
];
