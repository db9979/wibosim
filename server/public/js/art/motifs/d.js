// Hauptmotive: Firmen/Unternehmen (Firmensitze nach Branche), Sport/Turniere des Spiels, Proteste (leere Schilder),
// allgemeines Ersatzmotiv. Je acht parametrische Motive.
import { n, rect, rrect, circ, ell, poly, path, line, pline, g, op, box, lin } from '../svg.js';
import { mix, darken, lighten } from '../color.js';
import { tower, house, hall, chimney, tank, silo, columns, dome, flag, sign, emblem, windows, wall } from '../parts/build.js';
import { tree, fence, lamp, bench, hedge, turbine, bollard } from '../parts/props.js';
import { crowd, person, throng, figures } from '../parts/people.js';
import { truck, car } from '../parts/vehicles.js';
import { water } from '../parts/land.js';
import { shadow } from './a.js';
import { screenBack, sheen, folds, glow } from '../parts/light.js';
import { puff } from '../parts/build.js';
import { head3, headStyle, SKIN3, HAIR3 } from '../v3/kopf.js';
import { brand } from '../cue.js';

/** Firmenlogo auf der Fassade: Logo und Kürzel der Firma aus der Meldung (cue.js), sonst eine erfundene geometrische Marke */
const mark = (c, x, y, r) => {
  if (c.cue?.logo && !c.logoDone) return brand(c, x, y, r * 3.8);
  const P = c.P, k = c.r.int(0, 3), col = c.r.pick([P.a1, P.a3, P.a2]);
  if (k === 0) return circ(x, y, r, col) + circ(x, y, r * 0.5, P.lt);
  if (k === 1) return poly([x, y - r, x + r, y + r * 0.8, x - r, y + r * 0.8], col) + poly([x, y - r * 0.2, x + r * 0.4, y + r * 0.6, x - r * 0.4, y + r * 0.6], P.lt);
  if (k === 2) return rect(x - r, y - r, r * 2, r * 2, col) + rect(x - r * 0.3, y - r, r * 0.6, r * 2, P.lt);
  return path(`M${n(x - r)} ${n(y + r * 0.5)}q${n(r)} ${n(-r * 2)} ${n(r * 2)} 0`, 'none', ` stroke="${col}" stroke-width="${n(r * 0.6)}" stroke-linecap="round"`);
};

export const firmen = [
  { k: 'glasturm', label: 'Firmenzentrale im Glasturm', f(c, o) {
    const w = o.s * 0.75, h = o.s * c.r.range(1.4, 1.8);
    return shadow(c, o.x, o.y, w * 2) + tower(c, o.x - w / 2, o.y, w, h, { win: 'glass', roof: c.r.pick(['slant', 'antenna', 'crown', 'step']) }) + tower(c, o.x + w * 0.55, o.y, w * 0.8, h * 0.5, { win: 'band' }) + mark(c, o.x, o.y - h * 0.92, o.s * 0.08);
  } },
  { k: 'werk', label: 'Werk mit Verwaltungsbau', f(c, o) {
    const P = c.P;
    // Silos, Sheddachhalle mit Schornsteinen, Förderbrücke zum Verwaltungsbau, Pforte mit Schranke, Parkplatz
    let s = shadow(c, o.x, o.y, o.s * 3.6) + silo(c, o.x - o.s * 1.95, o.y, o.s * 0.26, o.s * 0.7) + silo(c, o.x - o.s * 1.68, o.y, o.s * 0.26, o.s * 0.62);
    s += chimney(c, o.x - o.s * 1.15, o.y - o.s * 0.5, o.s * 0.12, o.s * 0.8, c.r.chance(0.75)) + (c.r.chance(0.5) ? chimney(c, o.x - o.s * 0.75, o.y - o.s * 0.5, o.s * 0.08, o.s * 0.5, c.r.chance(0.5)) : '');
    s += hall(c, o.x - o.s * 1.4, o.y, o.s * 1.85, o.s * 0.52, { k: 'shed' });
    s += rect(o.x + o.s * 0.42, o.y - o.s * 0.46, o.s * 0.12, o.s * 0.07, mix(P.lt, P.dk, 0.3)) + path(`M${n(o.x - o.s * 0.2)} ${n(o.y - o.s * 0.56)}H${n(o.x + o.s * 0.5)}`, 'none', ` stroke="${mix(P.lt, P.a2, 0.3)}" stroke-width="${n(Math.max(1, o.s * 0.04))}"`);
    s += tower(c, o.x + o.s * 0.5, o.y, o.s * 0.95, o.s * 0.85, { win: 'band' }) + mark(c, o.x + o.s * 0.97, o.y - o.s * 0.74, o.s * 0.08);
    // Pforte mit rot-weißer Schranke
    const gx = o.x + o.s * 1.6;
    s += rect(gx - o.s * 0.12, o.y - o.s * 0.22, o.s * 0.24, o.s * 0.22, mix(P.lt, '#ffffff', 0.3)) + rect(gx - o.s * 0.09, o.y - o.s * 0.18, o.s * 0.18, o.s * 0.07, c.T.night ? P.lamp : P.winCar) + rect(gx - o.s * 0.14, o.y - o.s * 0.24, o.s * 0.28, o.s * 0.03, P.dk);
    s += path(Array.from({ length: 6 }, (_, i) => box(gx - o.s * 0.16 - (i + 1) * o.s * 0.08, o.y - o.s * 0.12, o.s * 0.04, o.s * 0.025)).join(''), '#d2483f') + rect(gx - o.s * 0.66, o.y - o.s * 0.12, o.s * 0.5, o.s * 0.025, '#f2efe6', op(0.85));
    for (let i = 0; i < 3; i++) s += car(c, o.x + o.s * (0.62 + i * 0.32), o.y + o.s * 0.14, o.s * 0.28, undefined, 1);
    return s + truck(c, o.x - o.s * 0.5, o.y + o.s * 0.16, o.s * 0.75);
  } },
  { k: 'bankturm', label: 'Bankhaus mit Turm', f(c, o) {
    const P = c.P;
    return shadow(c, o.x, o.y, o.s * 2.6) + tower(c, o.x - o.s * 0.35, o.y, o.s * 0.7, o.s * 1.7, { win: 'strip', roof: 'spire', col: mix(P.lt, P.far, 0.3) }) + columns(c, o.x - o.s * 1.2, o.y, o.s * 2.4, o.s * 0.55, { cols: 6, pediment: false }) + mark(c, o.x, o.y - o.s * 1.55, o.s * 0.08);
  } },
  { k: 'campus', label: 'Forschungscampus', f(c, o) {
    let s = shadow(c, o.x, o.y, o.s * 3);
    for (let i = 0; i < 3; i++) s += tower(c, o.x - o.s * 1.4 + i * o.s * 0.95, o.y, o.s * 0.8, o.s * c.r.range(0.4, 0.75), { win: c.r.pick(['glass', 'band']), roof: 'flat' });
    s += rect(o.x - o.s * 0.6, o.y - o.s * 0.5, o.s * 1.2, o.s * 0.06, mix(c.P.lt, c.P.a3, 0.3)) + tree(c, o.x - o.s * 1.6, o.y + o.s * 0.1, o.s * 0.5) + tree(c, o.x + o.s * 1.6, o.y + o.s * 0.1, o.s * 0.6, 'poplar') + mark(c, o.x, o.y - o.s * 0.85, o.s * 0.09);
    return s;
  } },
  { k: 'handelshaus', label: 'Zentrale einer Handelskette', f(c, o) {
    const P = c.P;
    let s = shadow(c, o.x, o.y, o.s * 3) + tower(c, o.x - o.s * 1.3, o.y, o.s * 2.6, o.s * 0.7, { win: 'band', roof: 'flat', col: wall(c, c.r.int(0, 7)) });
    s += rect(o.x - o.s * 1.3, o.y - o.s * 0.82, o.s * 2.6, o.s * 0.12, c.r.pick([P.a1, P.a3])) + mark(c, o.x, o.y - o.s * 0.76, o.s * 0.05) + rect(o.x - o.s * 0.3, o.y - o.s * 0.25, o.s * 0.6, o.s * 0.25, c.T.night ? P.lamp : P.win);
    return s;
  } },
  { k: 'energiesitz', label: 'Sitz eines Versorgers mit Windrädern', f(c, o) {
    let s = shadow(c, o.x, o.y, o.s * 2.5) + tower(c, o.x - o.s * 0.6, o.y, o.s * 1.2, o.s * 0.9, { win: 'glass', roof: 'slant' }) + mark(c, o.x, o.y - o.s * 0.75, o.s * 0.08);
    for (let i = 0; i < 3; i++) s += turbine(c, o.x + (i - 1) * o.s * 1.2 + o.s * 0.3, o.y - o.s * 0.3, o.s * c.r.range(0.9, 1.3));
    return s;
  } },
  { k: 'medienhaus', label: 'Medienhaus mit Großbildwand', f(c, o) {
    const P = c.P, w = o.s * 1.6, h = o.s * 1.2;
    let s = shadow(c, o.x, o.y, w * 1.6) + tower(c, o.x - w / 2, o.y, w, h, { win: 'grid', roof: 'antenna' });
    s += rect(o.x - w * 0.42, o.y - h * 0.8, w * 0.84, h * 0.4, '#0b111d') + rect(o.x - w * 0.4, o.y - h * 0.78, w * 0.8, h * 0.36, lin(c, [[0, c.r.pick([P.a1, P.a3])], [1, c.r.pick([P.a2, '#7fd4ff'])]], { x2: 1, y2: 1 }));
    s += poly([o.x - w * 0.05, o.y - h * 0.68, o.x + w * 0.08, o.y - h * 0.6, o.x - w * 0.05, o.y - h * 0.52], '#ffffff', op(0.85));
    return s;
  } },
  { k: 'logistiksitz', label: 'Zentrale eines Logistikers', f(c, o) {
    let s = shadow(c, o.x, o.y, o.s * 3) + hall(c, o.x - o.s * 1.5, o.y, o.s * 2.0, o.s * 0.45, { k: 'barrel' }) + tower(c, o.x + o.s * 0.6, o.y, o.s * 0.7, o.s * 1.0, { win: 'band' }) + mark(c, o.x + o.s * 0.95, o.y - o.s * 0.9, o.s * 0.07);
    for (let i = 0; i < 3; i++) s += truck(c, o.x - o.s * 1.1 + i * o.s * 0.75, o.y + o.s * 0.18, o.s * 0.65);
    return s;
  } },
];

/** Pokal: Schale, Henkel, Fuß (eigene Form) */
function trophy(c, x, yb, h, col) {
  const P = c.P, f = lin(c, [[0, lighten(col, 0.4)], [0.5, col], [1, darken(col, 0.3)]], { x2: 1, y2: 0 });
  let s = rect(x - h * 0.28, yb - h * 0.12, h * 0.56, h * 0.12, P.dk) + rect(x - h * 0.2, yb - h * 0.2, h * 0.4, h * 0.08, darken(col, 0.2)) + rect(x - h * 0.05, yb - h * 0.45, h * 0.1, h * 0.25, f);
  s += path(`M${n(x - h * 0.32)} ${n(yb - h)}h${n(h * 0.64)}q0 ${n(h * 0.5)} ${n(-h * 0.32)} ${n(h * 0.55)}q${n(-h * 0.32)} ${n(-h * 0.05)} ${n(-h * 0.32)} ${n(-h * 0.55)}z`, f);
  s += path(`M${n(x - h * 0.32)} ${n(yb - h * 0.92)}q${n(-h * 0.22)} 0 ${n(-h * 0.18)} ${n(h * 0.2)}q${n(h * 0.03)} ${n(h * 0.12)} ${n(h * 0.2)} ${n(h * 0.14)}M${n(x + h * 0.32)} ${n(yb - h * 0.92)}q${n(h * 0.22)} 0 ${n(h * 0.18)} ${n(h * 0.2)}q${n(-h * 0.03)} ${n(h * 0.12)} ${n(-h * 0.2)} ${n(h * 0.14)}`, 'none', ` stroke="${col}" stroke-width="${n(h * 0.05)}"`);
  return s + ell(x - h * 0.12, yb - h * 0.8, h * 0.05, h * 0.14, '#ffffff', op(0.35));
}
const gold = (c) => mix(c.P.a2, '#e3b341', 0.6);
/** Konfetti als Rechtecke in Palettenfarben */
const confetti = (c, num, y0 = 0, y1) => { let s = ''; for (let i = 0; i < num; i++) { const x = c.r() * c.W, y = y0 + c.r() * ((y1 ?? c.H * 0.7) - y0); s += rect(x, y, 2.4, 1.2, c.r.pick([c.P.a1, c.P.a2, c.P.a3, c.P.lt]), ` transform="rotate(${n(c.r() * 180)} ${n(x)} ${n(y)})"`); } return s; };

export const sport = [
  { k: 'pokal', label: 'Siegerpokal auf dem Sockel', center: true, people: 0, f(c, o) {
    const P = c.P;
    return shadow(c, o.x, o.y, o.s * 1.6) + rect(o.x - o.s * 0.45, o.y - o.s * 0.4, o.s * 0.9, o.s * 0.4, mix(P.lt, P.dk, 0.3)) + trophy(c, o.x, o.y - o.s * 0.4, o.s * 0.9, gold(c)) + (c.mood >= 0 ? confetti(c, 24) : '');
  } },
  { k: 'arena', label: 'Turnierarena mit Flutlicht', tods: ['night', 'dusk', 'day', 'rain', 'fog', 'snow'], f(c, o) {
    const P = c.P, w = o.s * 2.6, h = o.s * 0.6;
    let s = path(`M${n(o.x - w / 2)} ${n(o.y)}v${n(-h * 0.7)}q${n(w / 2)} ${n(-h * 0.6)} ${n(w)} 0v${n(h * 0.7)}z`, mix(P.lt, P.far, 0.25)) + path(Array.from({ length: 10 }, (_, i) => `M${n(o.x - w / 2 + (w * (i + 0.5)) / 10)} ${n(o.y)}v${n(-h * 0.6)}`).join(''), 'none', ` stroke="${darken(P.lt, 0.3)}" stroke-width="1"`);
    s += rect(o.x - w / 2, o.y - h * 0.35, w, h * 0.08, c.r.pick([P.a1, P.a3]));
    for (const sd of [-1, 1]) { const x = o.x + sd * w * 0.58; s += rect(x - 1, o.y - h * 2, 2, h * 2, P.dk) + rect(x - h * 0.2, o.y - h * 2.1, h * 0.4, h * 0.15, P.dk) + circ(x, o.y - h * 2.03, h * 0.35, P.lamp, op(c.T.night || c.T.k === 'dusk' ? 0.4 : 0.15)); }
    return s;
  } },
  { k: 'podest', label: 'Siegerpodest', center: true, people: 0, f(c, o) {
    const P = c.P, w = o.s * 0.55, cols = [gold(c), mix('#b8c0c8', P.lt, 0.2), mix('#b8743a', P.a1, 0.2)];
    let s = shadow(c, o.x, o.y, w * 3.4);
    [[0, 0.55], [-1, 0.38], [1, 0.25]].forEach(([dx, hh], i) => {
      const x = o.x + dx * w - w / 2;
      s += rect(x, o.y - o.s * hh, w, o.s * hh, mix(P.lt, P.far, 0.2)) + rect(x, o.y - o.s * hh, w, o.s * 0.05, cols[i]) + person(c, x + w / 2, o.y - o.s * hh, o.s * 0.55, { pose: i === 0 ? 'arm' : 'stand' }) + circ(x + w / 2, o.y - o.s * hh - o.s * 0.35, o.s * 0.04, cols[i]);
    });
    return s + (c.mood >= 0 ? confetti(c, 18) : '');
  } },
  { k: 'medaillen', room: true, label: 'Medaillen am Band', center: true, people: 0, f(c, o) {
    const P = c.P, cols = [gold(c), mix('#b8c0c8', P.lt, 0.2), mix('#b8743a', P.a1, 0.2)]; let s = '';
    for (let i = 0; i < 3; i++) {
      const x = o.x + (i - 1) * o.s * 0.7, y = o.y - o.s * c.r.range(0.35, 0.55), rib = c.r.pick([P.a1, P.a3, P.a2]);
      s += poly([x - o.s * 0.15, y - o.s * 0.8, x - o.s * 0.02, y - o.s * 0.8, x + o.s * 0.05, y - o.s * 0.1, x - o.s * 0.08, y - o.s * 0.1], rib) + poly([x + o.s * 0.15, y - o.s * 0.8, x + o.s * 0.02, y - o.s * 0.8, x - o.s * 0.05, y - o.s * 0.1, x + o.s * 0.08, y - o.s * 0.1], darken(rib, 0.2));
      s += circ(x, y, o.s * 0.18, cols[i]) + circ(x, y, o.s * 0.12, 'none', ` stroke="${lighten(cols[i], 0.4)}" stroke-width="1"`) + emblem(c, x, y, o.s * 0.07, darken(cols[i], 0.15), 0);
    }
    return s;
  } },
  { k: 'anzeigetafel', label: 'Anzeigetafel im Duell', center: true, f(c, o) {
    const P = c.P, w = o.s * 2.4, h = o.s * 0.9, x = o.x - w / 2, y = o.y - h - o.s * 0.3;
    let s = rect(o.x - 2, y + h, 4, o.s * 0.3, P.dk) + screenBack(c, x, y, w, h);
    const a = c.r.range(0.3, 0.9), b = c.r.range(0.3, 0.9);
    s += rect(x + w * 0.1, y + h * 0.25, w * 0.35 * a, h * 0.18, P.a1) + rect(x + w * 0.55, y + h * 0.25, w * 0.35 * b, h * 0.18, P.a3);
    s += pline(trendPts(c, x + w * 0.05, y + h * 0.5, w * 0.9, h * 0.4), P.a1, 1.2) + pline(trendPts(c, x + w * 0.05, y + h * 0.5, w * 0.9, h * 0.4), P.a3, 1.2) + rect(o.x - 1, y + h * 0.15, 2, h * 0.35, P.lt);
    return s + sheen(c, x, y, w, h);
  } },
  { k: 'festhalle', room: true, label: 'Siegerehrung in der Festhalle', people: 0, center: true, f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 1.7, o.y - o.s * 1.4, o.s * 3.4, o.s * 1.0, mix(P.a3, P.dk, 0.45));
    for (let i = 0; i < 5; i++) s += poly([o.x - o.s * 1.6 + i * o.s * 0.75, o.y - o.s * 1.4, o.x - o.s * 1.3 + i * o.s * 0.75, o.y - o.s * 1.4, o.x - o.s * 1.45 + i * o.s * 0.75, o.y - o.s * 1.05], c.r.pick([P.a1, P.a2, P.lt]));
    s += trophy(c, o.x, o.y - o.s * 0.45, o.s * 0.5, gold(c)) + rect(o.x - o.s * 0.5, o.y - o.s * 0.45, o.s, o.s * 0.08, P.dk);
    s += crowd(c, o.x - o.s * 1.7, o.x + o.s * 1.7, o.y + o.s * 0.2, o.s * 0.45, c.r.int(8, 14), { pose: () => c.r.pick(['arm', 'arm', 'stand', 'camera']) });
    return s + confetti(c, 20, 0, o.y - o.s);
  } },
  { k: 'ziel', label: 'Zielband im Finale', center: true, f(c, o) {
    const P = c.P;
    let s = rect(o.x - o.s * 1.3, o.y - o.s * 1.2, 2.4, o.s * 1.2, P.dk) + rect(o.x + o.s * 1.3, o.y - o.s * 1.2, 2.4, o.s * 1.2, P.dk) + rect(o.x - o.s * 1.3, o.y - o.s * 1.25, o.s * 2.65, o.s * 0.2, c.r.pick([P.a1, P.a3]));
    s += path(Array.from({ length: 12 }, (_, i) => box(o.x - o.s * 1.3 + i * o.s * 0.22, o.y - o.s * 1.25 + (i % 2) * o.s * 0.1, o.s * 0.11, o.s * 0.1)).join(''), P.lt, op(0.85));
    s += pline([o.x - o.s * 1.3, o.y - o.s * 0.5, o.x, o.y - o.s * 0.42, o.x + o.s * 1.3, o.y - o.s * 0.5], P.a2, 1.4) + person(c, o.x, o.y, o.s * 0.75, { pose: 'arm' });
    return s;
  } },
  { k: 'wimpel', label: 'Wimpelketten über dem Turnierplatz', f(c, o) {
    const P = c.P; let s = '';
    for (let j = 0; j < 3; j++) {
      const y = c.hz * (0.3 + j * 0.2), sag = 14;
      s += path(`M-5 ${n(y)}Q${n(c.W / 2)} ${n(y + sag)} ${n(c.W + 5)} ${n(y)}`, 'none', ` stroke="${P.dk}" stroke-width="0.6"`);
      for (let x = 4; x < c.W; x += 12) { const t = x / c.W, yy = y + 4 * sag * t * (1 - t) * 0.5 * 2; s += poly([x, yy, x + 8, yy, x + 4, yy + 8], c.r.pick([P.a1, P.a2, P.a3, P.lt])); }
    }
    return s + trophy(c, o.x, o.y, o.s * 0.6, gold(c));
  } },
];
/** kleine Kurve für Anzeigetafeln */
function trendPts(c, x, y, w, h) { const a = []; let v = 0.5; for (let i = 0; i <= 8; i++) { v = Math.max(0, Math.min(1, v + c.r.range(-0.18, 0.18))); a.push(x + (w * i) / 8, y + h * v); } return a; }

const placard = (i, row) => (row === 0 && i % 3 === 1 ? 'arm' : 'placard');

/** Transparent mit Faltenwurf zwischen zwei Stangen (ohne Schrift; mit Losung zeichnet scene.js ein beschriftetes) */
function cloth(c, x1, x2, y, h, col) {
  const P = c.P, w = x2 - x1, d = `M${n(x1)} ${n(y)}q${n(w / 2)} ${n(h * 0.14)} ${n(w)} 0v${n(h)}q${n(-w / 4)} ${n(h * 0.1)} ${n(-w / 2)} ${n(h * 0.06)}t${n(-w / 2)} ${n(-h * 0.06)}z`;
  return rect(x1 - 0.8, y - h * 0.3, 1.6, h * 2.6, P.dk) + rect(x2 - 0.8, y - h * 0.3, 1.6, h * 2.6, P.dk) + path(d, col)
    + path(`M${n(x1 + w * 0.12)} ${n(y + h * 0.42)}h${n(w * 0.5)}M${n(x1 + w * 0.12)} ${n(y + h * 0.66)}h${n(w * 0.32)}`, 'none', ` stroke="${lighten(col, 0.55)}" stroke-width="${n(h * 0.12)}" stroke-linecap="round"${op(0.55)}`) + path(d, folds(c));
}
const bannerCol = (c) => c.r.pick(['#c0392b', '#1f6f8b', '#2e7d4f', '#3a4f8f', '#7b3f8c', '#b5651d']);
/** Fahnen über der Menge (wehend, verschiedene Höhen) */
function overFlags(c, x1, x2, y, h, k) {
  let s = '';
  for (let i = 0; i < k; i++) s += flag(c, x1 + ((i + 0.5) / k) * (x2 - x1) + c.r.range(-4, 4), y + c.r.range(-0.1, 0.1) * h, h * c.r.range(0.85, 1.15), { fw: h * 0.5 });
  return s;
}

export const proteste = [
  { k: 'demo', label: 'Demonstration mit leeren Schildern', people: 0, frame: false, f(c, o) {
    return overFlags(c, o.x - o.s * 1.5, o.x + o.s * 1.5, o.y - o.s * 0.15, o.s * 0.9, c.r.int(1, 3)) + throng(c, o.x - o.s * 1.8, o.x + o.s * 1.8, o.y + o.s * 0.1, o.s * 0.5, { pose: placard, rows: 4, per: 8, front: c.r.int(5, 7) });
  } },
  { k: 'zug', label: 'Protestzug mit Transparent', people: 0, frame: false, f(c, o) {
    const w = o.s * 2.1;
    let s = overFlags(c, o.x - o.s * 1.6, o.x + o.s * 1.6, o.y - o.s * 0.2, o.s * 0.85, 2);
    s += throng(c, o.x - o.s * 1.9, o.x + o.s * 1.9, o.y - o.s * 0.08, o.s * 0.42, { pose: placard, rows: 3, per: 8, front: 0 });
    if (!c.cue?.slogan) s += cloth(c, o.x - w / 2, o.x + w / 2, o.y - o.s * 0.58, o.s * 0.24, bannerCol(c));
    s += crowd(c, o.x - w * 0.48, o.x + w * 0.48, o.y + o.s * 0.15, o.s * 0.5, c.r.int(4, 6), { rows: 1, pose: 'walk' });
    return s;
  } },
  { k: 'megafon', label: 'Rednerin mit Megafon', people: 0, center: true, frame: false, f(c, o) {
    const P = c.P;
    let s = throng(c, o.x - o.s * 1.8, o.x + o.s * 1.8, o.y - o.s * 0.1, o.s * 0.4, { pose: placard, rows: 3, per: 8, front: c.r.int(5, 8) });
    s += rect(o.x - o.s * 0.35, o.y - o.s * 0.2, o.s * 0.7, o.s * 0.25, mix(P.mid, P.dk, 0.3)) + rect(o.x - o.s * 0.35, o.y - o.s * 0.2, o.s * 0.7, 0.8, lighten(P.mid, 0.3)) + person(c, o.x, o.y - o.s * 0.2, o.s * 0.75, { pose: 'megaphone' });
    for (let i = 1; i <= 3; i++) s += path(`M${n(o.x + o.s * 0.35 + i * 4)} ${n(o.y - o.s * 0.85)}a${n(i * 4)} ${n(i * 5)} 0 0 1 0 ${n(i * 10)}`, 'none', ` stroke="${P.lt}" stroke-width="1"${op(0.8 - i * 0.2)}`);
    return s;
  } },
  { k: 'streik', label: 'Streikposten vor dem Werkstor', people: 0, frame: false, f(c, o) {
    const P = c.P, gy = o.y - o.s * 0.05;
    let s = hall(c, o.x - o.s * 1.7, o.y - o.s * 0.3, o.s * 3.4, o.s * 0.62, { k: 'shed' }) + chimney(c, o.x + o.s * 1.25, o.y - o.s * 0.92, o.s * 0.12, o.s * 0.75, false);
    // Werkstor mit Pfeilern, Schranke und Pförtnerhaus
    s += fence(c, o.x - o.s * 1.9, o.x - o.s * 0.45, gy, o.s * 0.3) + fence(c, o.x + o.s * 0.45, o.x + o.s * 1.9, gy, o.s * 0.3);
    s += rect(o.x - o.s * 0.5, gy - o.s * 0.5, o.s * 0.08, o.s * 0.5, mix(P.lt, P.dk, 0.35)) + rect(o.x + o.s * 0.42, gy - o.s * 0.5, o.s * 0.08, o.s * 0.5, mix(P.lt, P.dk, 0.35));
    s += path(Array.from({ length: 8 }, (_, i) => box(o.x - o.s * 0.42 + i * o.s * 0.105, gy - o.s * 0.06, o.s * 0.05, o.s * 0.04)).join(''), '#d2483f') + rect(o.x - o.s * 0.42, gy - o.s * 0.06, o.s * 0.84, o.s * 0.04, '#f2efe6', op(0.9));
    s += cloth(c, o.x - o.s * 1.3, o.x - o.s * 0.55, gy - o.s * 0.42, o.s * 0.16, bannerCol(c));
    // Streikende in Warnwesten, Feuertonne mit Rauch, Gewerkschaftsfahnen
    s += overFlags(c, o.x - o.s * 1.2, o.x + o.s * 1.2, o.y - o.s * 0.05, o.s * 0.75, 2);
    s += figures(c, o.x - o.s * 1.5, o.x + o.s * 1.5, o.y + o.s * 0.06, o.s * 0.38, 9, 0.25, { pose: placard });
    s += crowd(c, o.x - o.s * 1.3, o.x + o.s * 1.3, o.y + o.s * 0.22, o.s * 0.48, c.r.int(5, 7), { pose: () => c.r.pick(['placard', 'placard', 'stand', 'arm']), rows: 1 });
    const vx = o.x - o.s * 1.55, vy = o.y + o.s * 0.26;
    s += rect(vx - o.s * 0.1, vy - o.s * 0.22, o.s * 0.2, o.s * 0.22, '#6a5038') + rect(vx - o.s * 0.1, vy - o.s * 0.16, o.s * 0.2, o.s * 0.02, '#4a3828') + path(`M${n(vx - o.s * 0.08)} ${n(vy - o.s * 0.22)}q${n(o.s * 0.04)} ${n(-o.s * 0.16)} ${n(o.s * 0.06)} ${n(-o.s * 0.06)}q${n(o.s * 0.03)} ${n(-o.s * 0.12)} ${n(o.s * 0.08)} ${n(-o.s * 0.02)}q${n(o.s * 0.02)} ${n(-o.s * 0.06)} ${n(o.s * 0.02)} ${n(o.s * 0.08)}z`, '#ffb020') + glow(c, vx, vy - o.s * 0.28, o.s * 0.35, c.T.night ? 1 : 0.6) + puff(c, vx, vy - o.s * 0.42, o.s * 0.07, mix(P.smoke, P.dk, 0.3));
    return s;
  } },
  { k: 'sitzblockade', label: 'Sitzblockade auf dem Platz', people: 0, base: 0.75, f(c, o) {
    const P = c.P; let s = '';
    for (let i = 0; i < 9; i++) {
      const x = o.x - o.s * 1.6 + i * o.s * 0.4, col = c.r.pick(c.crowdCols), h = o.s * 0.3;
      // im Schneidersitz: gekreuzte Beine, Rumpf mit Schultern, Arme auf den Knien, Kopf mit Gesicht und Frisur
      const hk = headStyle(`sb|${i}|${n(o.x)}|${col}`), skin = SKIN3[hk.k % SKIN3.length], hair = HAIR3[(hk.k >>> 4) % HAIR3.length], legs = darken(c.r.pick(['#3a4258', '#4a3a30', '#2f3a4a', '#5a5a62']), 0.1);
      s += ell(x, o.y + h * 0.02, h * 0.6, h * 0.1, '#000', op(0.18)) + path(`M${n(x - h * 0.55)} ${n(o.y)}q${n(-h * 0.04)} ${n(-h * 0.2)} ${n(h * 0.2)} ${n(-h * 0.24)}l${n(h * 0.35)} ${n(h * 0.1)}l${n(h * 0.35)} ${n(-h * 0.1)}q${n(h * 0.24)} ${n(h * 0.04)} ${n(h * 0.2)} ${n(h * 0.24)}z`, legs)
        + path(`M${n(x - h * 0.27)} ${n(o.y - h * 0.16)}l${n(-h * 0.03)} ${n(-h * 0.4)}q${n(h * 0.02)} ${n(-h * 0.14)} ${n(h * 0.14)} ${n(-h * 0.15)}h${n(h * 0.32)}q${n(h * 0.12)} ${n(h * 0.01)} ${n(h * 0.14)} ${n(h * 0.15)}l${n(-h * 0.03)} ${n(h * 0.4)}z`, col)
        + path(`M${n(x - h * 0.26)} ${n(o.y - h * 0.6)}l${n(-h * 0.08)} ${n(h * 0.3)}l${n(h * 0.14)} ${n(h * 0.14)}M${n(x + h * 0.26)} ${n(o.y - h * 0.6)}l${n(h * 0.08)} ${n(h * 0.3)}l${n(-h * 0.14)} ${n(h * 0.14)}`, 'none', ` stroke="${darken(col, 0.18)}" stroke-width="${n(h * 0.11)}" stroke-linecap="round" stroke-linejoin="round"`)
        + circ(x - h * 0.2, o.y - h * 0.16, h * 0.05, skin) + circ(x + h * 0.2, o.y - h * 0.16, h * 0.05, skin)
        + rect(x - h * 0.05, o.y - h * 0.78, h * 0.1, h * 0.06, darken(skin, 0.15)) + head3(x, o.y - h * 0.9, h * 0.15, { skin, hair, style: hk.style, grey: hk.grey, dir: i % 2 ? 1 : -1, lit: c.lx ?? 1 });
      if (i % 3 === 1) s += line(x + h * 0.3, o.y - h * 0.5, x + h * 0.4, o.y - h * 1.5, P.dk, 0.8) + rect(x + h * 0.1, o.y - h * 2, h * 0.7, h * 0.5, P.lt);
    }
    return figures(c, o.x - o.s * 1.9, o.x + o.s * 1.9, o.y - o.s * 0.25, o.s * 0.32, 12, 0.35, { pose: placard }) + s;
  } },
  { k: 'mahnwache', label: 'Mahnwache mit Kerzen', tods: ['night', 'dusk', 'fog', 'snow', 'rain', 'dawn'], people: 0, f(c, o) {
    const P = c.P;
    let s = figures(c, o.x - o.s * 1.7, o.x + o.s * 1.7, o.y - o.s * 0.12, o.s * 0.38, 11, 0.35) + crowd(c, o.x - o.s * 1.5, o.x + o.s * 1.5, o.y, o.s * 0.48, c.r.int(7, 10), { rows: 1, pose: 'stand' });
    for (let i = 0; i < 14; i++) { const x = o.x - o.s * 1.4 + i * o.s * 0.21, y = o.y + o.s * 0.15 + (i % 2) * 3; s += rect(x - 1, y - 4, 2, 4, P.lt) + ell(x, y - 5.5, 1, 1.8, '#ffb84a') + circ(x, y - 5, 5, '#ffb84a', op(0.18)); }
    return s;
  } },
  { k: 'fahnenmeer', label: 'Menge mit Fahnen in Vereinsfarben', people: 0, frame: false, f(c, o) {
    let s = '';
    const cols = [c.P.a1, c.P.lt, c.P.a3];
    for (let i = 0; i < 7; i++) s += flag(c, o.x - o.s * 1.7 + i * o.s * 0.55 + c.r.range(-6, 6), o.y - o.s * 0.3 - (i % 2) * o.s * 0.1, o.s * c.r.range(0.7, 1.05), { cols: i % 2 ? cols : undefined });
    return s + throng(c, o.x - o.s * 1.8, o.x + o.s * 1.8, o.y + o.s * 0.15, o.s * 0.45, { pose: () => c.r.pick(['arm', 'stand', 'arm']), rows: 4, per: 9, front: c.r.int(5, 7) });
  } },
  { k: 'parlamentsdemo', label: 'Protest vor dem Parlament', people: 0, frame: false, f(c, o) {
    const P = c.P;
    let s = columns(c, o.x - o.s * 1.1, o.y - o.s * 0.35, o.s * 2.2, o.s * 0.75, { cols: 7 }) + dome(c, o.x, o.y - o.s * 1.15, o.s * 0.3, P.a3) + flag(c, o.x - o.s * 1.25, o.y - o.s * 0.35, o.s * 0.9, { wibo: true }) + flag(c, o.x + o.s * 1.25, o.y - o.s * 0.35, o.s * 0.9, { wibo: true });
    return s + throng(c, o.x - o.s * 1.8, o.x + o.s * 1.8, o.y + o.s * 0.2, o.s * 0.45, { pose: placard, rows: 3, per: 9, front: c.r.int(5, 7) });
  } },
];

export const generic = [
  { k: 'brunnen', label: 'Stadtplatz mit Brunnen', f(c, o) {
    const P = c.P;
    let s = ell(o.x, o.y, o.s * 0.8, o.s * 0.15, mix(P.lt, P.dk, 0.3)) + ell(o.x, o.y - o.s * 0.04, o.s * 0.72, o.s * 0.11, mix(P.water, P.skyA, 0.3)) + rect(o.x - o.s * 0.06, o.y - o.s * 0.6, o.s * 0.12, o.s * 0.55, mix(P.lt, P.dk, 0.2)) + ell(o.x, o.y - o.s * 0.6, o.s * 0.3, o.s * 0.06, mix(P.lt, P.dk, 0.2));
    for (const sd of [-1, 1]) s += path(`M${n(o.x)} ${n(o.y - o.s * 0.75)}q${n(sd * o.s * 0.3)} ${n(-o.s * 0.2)} ${n(sd * o.s * 0.5)} ${n(o.s * 0.65)}`, 'none', ` stroke="#d8f0ff" stroke-width="1.2"${op(0.8)}`);
    return s + house(c, o.x - o.s * 1.8, o.y - o.s * 0.3, o.s * 0.7, o.s * 0.7) + house(c, o.x + o.s * 1.1, o.y - o.s * 0.3, o.s * 0.7, o.s * 0.8);
  } },
  { k: 'zeitungsstapel', label: 'Zeitungsstapel am Kiosk', center: true, people: 1, f(c, o) {
    const P = c.P; let s = shadow(c, o.x, o.y, o.s * 2);
    for (let i = 0; i < 6; i++) s += rect(o.x - o.s * 0.6 + c.r.range(-2, 2), o.y - (i + 1) * o.s * 0.08, o.s * 1.2, o.s * 0.075, i % 2 ? P.lt : darken(P.lt, 0.08));
    const y = o.y - o.s * 0.5;
    s += `<g transform="rotate(${n(c.r.range(-8, 8))} ${n(o.x)} ${n(y)})">${rect(o.x - o.s * 0.55, y - o.s * 0.5, o.s * 1.1, o.s * 0.6, P.lt)}${rect(o.x - o.s * 0.48, y - o.s * 0.45, o.s * 0.96, o.s * 0.08, P.dk)}${rect(o.x - o.s * 0.48, y - o.s * 0.32, o.s * 0.45, o.s * 0.3, c.r.pick([P.a1, P.a3]))}${path(Array.from({ length: 5 }, (_, i) => box(o.x + o.s * 0.02, y - o.s * (0.32 - i * 0.06), o.s * 0.45, 1)).join(''), P.dk, op(0.6))}</g>`;
    return s;
  } },
  { k: 'funkturm', label: 'Fernsehturm über der Stadt', f(c, o) {
    const P = c.P, h = o.s * 1.9, col = mix(P.lt, P.far, 0.2);
    let s = poly([o.x - o.s * 0.12, o.y, o.x - o.s * 0.04, o.y - h * 0.7, o.x + o.s * 0.04, o.y - h * 0.7, o.x + o.s * 0.12, o.y], col) + ell(o.x, o.y - h * 0.72, o.s * 0.2, o.s * 0.12, col) + rect(o.x - o.s * 0.2, o.y - h * 0.73, o.s * 0.4, o.s * 0.04, c.T.night ? P.lamp : P.win) + rect(o.x - 0.8, o.y - h, 1.6, h * 0.25, P.dk) + circ(o.x, o.y - h, 1.4, '#ff5040');
    let x = o.x - o.s * 1.6;
    while (x < o.x + o.s * 1.6) { const w = o.s * c.r.range(0.2, 0.32); if (Math.abs(x - o.x) > o.s * 0.25) s += tower(c, x, o.y + o.s * 0.05, w, o.s * c.r.range(0.25, 0.55), { side: 0, base: false }); x += w + 2; }
    return s;
  } },
  { k: 'uhrturm', label: 'Rathaus mit Uhrturm', f(c, o) {
    const P = c.P, col = mix(P.lt, P.a2, 0.25);
    let s = shadow(c, o.x, o.y, o.s * 2.6) + tower(c, o.x - o.s * 1.1, o.y, o.s * 2.2, o.s * 0.55, { col, win: 'arch', roof: 'flat' }) + tower(c, o.x - o.s * 0.2, o.y - o.s * 0.55, o.s * 0.4, o.s * 0.7, { col, win: 'none', roof: 'spire', side: 2 });
    s += circ(o.x, o.y - o.s * 1.0, o.s * 0.13, P.lt) + line(o.x, o.y - o.s * 1.0, o.x, o.y - o.s * 1.09, P.dk, 1) + line(o.x, o.y - o.s * 1.0, o.x + o.s * 0.07, o.y - o.s * 0.98, P.dk, 1);
    return s + flag(c, o.x + o.s * 0.9, o.y - o.s * 0.55, o.s * 0.5);
  } },
  { k: 'park', label: 'Stadtpark mit Bänken', f(c, o) {
    let s = '';
    for (let i = 0; i < 4; i++) s += tree(c, o.x + (i - 1.5) * o.s * 0.8, o.y - o.s * 0.1 * (i % 2), o.s * c.r.range(0.7, 1.0), c.r.pick(['round', 'birch', 'poplar', 'autumn']));
    s += bench(c, o.x - o.s * 0.5, o.y + o.s * 0.1, o.s * 0.5) + bench(c, o.x + o.s * 0.5, o.y + o.s * 0.1, o.s * 0.5) + lamp(c, o.x, o.y + o.s * 0.1, o.s * 0.7) + person(c, o.x - o.s * 1.2, o.y + o.s * 0.2, o.s * 0.45, { pose: 'walk' });
    return s;
  } },
  { k: 'globus', label: 'Globus-Skulptur am Platz', center: true, f(c, o) {
    const P = c.P, r = o.s * 0.5, cy = o.y - o.s * 0.3 - r, col = c.r.pick([P.a3, mix(P.a3, P.lt, 0.3), mix(P.a2, '#b07a3a', 0.4)]);
    let s = shadow(c, o.x, o.y, o.s * 1.4) + rect(o.x - o.s * 0.3, o.y - o.s * 0.3, o.s * 0.6, o.s * 0.3, mix(P.lt, P.dk, 0.3)) + circ(o.x, cy, r, 'none', ` stroke="${col}" stroke-width="2"`);
    s += ell(o.x, cy, r * 0.4, r, 'none', ` stroke="${col}" stroke-width="1.2"`) + ell(o.x, cy, r, r * 0.35, 'none', ` stroke="${col}" stroke-width="1.2"`) + line(o.x - r, cy, o.x + r, cy, col, 1.2) + line(o.x, cy - r, o.x, cy + r, col, 1.2);
    return s + path(`M${n(o.x - r * 0.5)} ${n(cy - r * 0.3)}q${n(r * 0.3)} ${n(-r * 0.3)} ${n(r * 0.6)} 0t${n(r * 0.3)} ${n(r * 0.4)}l${n(-r * 0.5)} ${n(r * 0.2)}z`, col, op(0.7));
  } },
  { k: 'leuchtturm', label: 'Leuchtturm an der Mole', base: 0.6, f(c, o) {
    const P = c.P, h = o.s * 1.5;
    let s = water(c, o.y - o.s * 0.1, c.H, { lines: 8 }) + rect(o.x - o.s * 1.6, o.y - o.s * 0.1, o.s * 2, o.s * 0.12, mix(P.lt, P.dk, 0.35));
    s += poly([o.x - o.s * 0.18, o.y - o.s * 0.1, o.x - o.s * 0.1, o.y - h, o.x + o.s * 0.1, o.y - h, o.x + o.s * 0.18, o.y - o.s * 0.1], P.lt);
    for (let i = 0; i < 3; i++) s += rect(o.x - o.s * (0.17 - i * 0.025), o.y - o.s * 0.3 - i * h * 0.28, o.s * (0.34 - i * 0.05), h * 0.12, P.a1);
    s += rect(o.x - o.s * 0.13, o.y - h - o.s * 0.2, o.s * 0.26, o.s * 0.2, c.T.night ? P.lamp : P.winCar) + poly([o.x - o.s * 0.16, o.y - h - o.s * 0.2, o.x, o.y - h - o.s * 0.35, o.x + o.s * 0.16, o.y - h - o.s * 0.2], P.dk);
    if (c.T.night || c.T.wx) s += poly([o.x, o.y - h - o.s * 0.1, o.x + o.s * 2.4, o.y - h - o.s * 0.5, o.x + o.s * 2.4, o.y - h + o.s * 0.3], P.lamp, op(0.2));
    return s;
  } },
  { k: 'stadtbruecke', label: 'Steinbrücke am Fluss', base: 0.62, f(c, o) {
    const P = c.P, col = mix(P.lt, P.far, 0.35), y = o.y - o.s * 0.4;
    let s = water(c, o.y - o.s * 0.05, c.H, { lines: 8 }) + rect(-5, y, c.W + 10, o.s * 0.1, col);
    for (let x = -o.s * 0.4; x < c.W + o.s; x += o.s * 0.9) s += path(`M${n(x)} ${n(o.y)}V${n(y + o.s * 0.1)}h${n(o.s * 0.9)}V${n(o.y)}a${n(o.s * 0.35)} ${n(o.s * 0.28)} 0 0 0 ${n(-o.s * 0.7)} 0z`, col);
    for (let x = 0; x < c.W; x += o.s * 0.45) s += lamp(c, x, y, o.s * 0.3);
    return s;
  } },
];
