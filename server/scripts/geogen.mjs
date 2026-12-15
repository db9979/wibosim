// Karte von Wiborien: erzeugt Küste, Grenzen, See, Fluss, Inseln und Zierzeichen EINMAL aus einem festen Startwert und
// schreibt sie als statische Pfaddaten nach public/js/art/geopaths.js. Die Regionen sind die sechs Regionen des Spiels
// (firmrules.js REGIONS, offtext lokal.js REGIONEN). Ablauf: grobe Eckpunkte (Hand), dazwischen Mittelpunktverschiebung
// (fraktal, natürlich wirkend) und Glättung nach Chaikin; gemeinsame Grenzen werden nur einmal erzeugt, damit die
// Nachbarregionen exakt aneinanderstoßen.
//
//   node scripts/geogen.mjs        (schreibt die Datei neu; Ergebnis ist bei gleichem Startwert byte-gleich)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEED = 0x57b0;   // fester Startwert – nicht ändern, sonst verschiebt sich die Karte
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'public', 'js', 'art', 'geopaths.js');

function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const rnd = mulberry(SEED);

/** Mittelpunktverschiebung zwischen a und b (ohne b) */
function displace(a, b, depth, rough) {
  if (depth === 0) return [a];
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const nx = -(b[1] - a[1]) / (len || 1), ny = (b[0] - a[0]) / (len || 1);
  const off = (rnd() - 0.5) * len * rough;
  const m = [(a[0] + b[0]) / 2 + nx * off, (a[1] + b[1]) / 2 + ny * off];
  return [...displace(a, m, depth - 1, rough), ...displace(m, b, depth - 1, rough)];
}
/** Chaikin-Glättung mit festen Endpunkten */
function chaikin(pts, n = 2) {
  let p = pts;
  for (let k = 0; k < n; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    q.push(p.at(-1));
    p = q;
  }
  return p;
}
/** Ramer-Douglas-Peucker */
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / L;
    if (d > max) { max = d; idx = i; }
  }
  if (max <= eps) return [a, b];
  return [...simplify(pts.slice(0, idx + 1), eps).slice(0, -1), ...simplify(pts.slice(idx), eps)];
}
/** Linie durch Stützpunkte: fraktal, geglättet, vereinfacht, gerundet */
function line(ctrl, { depth = 4, rough = 0.32, smooth = 2, eps = 0.7 } = {}) {
  let pts = [];
  for (let i = 0; i < ctrl.length - 1; i++) pts.push(...displace(ctrl[i], ctrl[i + 1], depth, rough));
  pts.push(ctrl.at(-1));
  pts = simplify(chaikin(pts, smooth), eps);
  return pts.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
}
/** geschlossene Form um einen Mittelpunkt (See, Inseln) */
function blob(cx, cy, rx, ry, n = 14, j = 0.28) {
  const ctrl = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = 1 + (rnd() - 0.5) * j; ctrl.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]); }
  ctrl.push(ctrl[0]);
  let pts = [];
  for (let i = 0; i < ctrl.length - 1; i++) pts.push(...displace(ctrl[i], ctrl[i + 1], 2, 0.25));
  pts.push(ctrl[0]);
  return chaikin(pts, 2).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
}

// ---------------------------------------------------------------- Eckpunkte (Hand)
const P = { P0: [95, 262], P1: [318, 176], P3: [690, 150], P4: [900, 236], P5: [948, 430], P6: [858, 640], P7: [640, 722], P9: [178, 628] };
const J = { J1: [390, 330], J2: [630, 315], J3: [668, 480], J4: [520, 548], J5: [372, 500] };
const COAST = { depth: 4, rough: 0.55, smooth: 1, eps: 0.6 };
const LAND = { depth: 4, rough: 0.4, smooth: 2, eps: 0.7 };
const INNER = { depth: 4, rough: 0.34, smooth: 2, eps: 0.7 };
const E = {
  // Küste (Norden)
  c01: line([P.P0, [130, 236], [200, 228], [236, 196], P.P1], COAST),
  c13: line([P.P1, [372, 150], [420, 166], [452, 204], [500, 228], [540, 196], [566, 150], [612, 128], [650, 140], P.P3], COAST),
  c34: line([P.P3, [742, 132], [790, 96], [818, 104], [826, 150], [870, 170], P.P4], COAST),
  // Landgrenzen zu den Nachbarländern
  l45: line([P.P4, [918, 280], [962, 330], [932, 384], P.P5], LAND),
  l56: line([P.P5, [930, 500], [952, 560], [900, 604], P.P6], LAND),
  l67: line([P.P6, [800, 676], [740, 690], [700, 736], P.P7], LAND),
  l79: line([P.P7, [590, 748], [520, 730], [470, 746], [400, 718], [330, 706], [250, 668], P.P9], LAND),
  l90: line([P.P9, [150, 590], [122, 560], [92, 500], [60, 470], [78, 410], [52, 352], [84, 300], P.P0], LAND),
  // innere Grenzen
  e1: line([P.P1, [350, 262], J.J1], INNER),
  e2: line([J.J1, [510, 300], J.J2], INNER),
  e3: line([J.J2, [668, 232], P.P3], INNER),
  e4: line([J.J2, [660, 400], J.J3], INNER),
  e5: line([J.J3, [800, 452], P.P5], INNER),
  e6: line([J.J3, [600, 520], J.J4], INNER),
  e7: line([J.J4, [590, 640], P.P7], INNER),
  e8: line([J.J4, [440, 530], J.J5], INNER),
  e9: line([J.J5, [280, 560], P.P9], INNER),
  e10: line([J.J5, [372, 410], J.J1], INNER),
};
const rev = (k) => [...E[k]].reverse();
const join = (parts) => { const out = []; for (const p of parts) out.push(...(out.length ? p.slice(1) : p)); return out; };
const REG = {
  nordhafen: join([E.c13, rev('e3'), rev('e2'), rev('e1')]),
  rotenmoor: join([E.c34, E.l45, rev('e5'), rev('e4'), E.e3]),
  oberwald: join([E.l56, E.l67, rev('e7'), rev('e6'), E.e5]),
  talheim: join([E.l79, rev('e9'), rev('e8'), E.e7]),
  kesselbach: join([E.l90, E.c01, E.e1, rev('e10'), E.e9]),
  wiborg: join([E.e2, E.e4, E.e6, E.e8, E.e10]),
};
const outline = join([E.c01, E.c13, E.c34, E.l45, E.l56, E.l67, E.l79, E.l90]);
const coast = join([E.c01, E.c13, E.c34]);
// Meer: Nachbarküsten links und rechts bis zum Rand, dann oben herum
const westCoast = line([[0, 300], [40, 286], P.P0], { depth: 3, rough: 0.4, smooth: 2, eps: 0.8 });
const eastCoast = line([P.P4, [960, 262], [1000, 282]], { depth: 3, rough: 0.4, smooth: 2, eps: 0.8 });
const sea = join([westCoast, coast, eastCoast]).concat([[1000, 0], [0, 0]]);
// gestrichelte Grenzen der Nachbarländer bis zum Kartenrand
const nb = [line([P.P5, [990, 470], [1000, 476]], LAND), line([P.P7, [650, 745], [655, 760]], LAND), line([P.P9, [80, 690], [0, 712]], LAND)];
// See bei Schilfwangen am See (Talheim), Fluss von den Oberwälder Bergen durch den See und die Hauptstadt in die Bucht von Nordhafen
const lake = blob(432, 616, 30, 17, 12, 0.3);
const river = line([[742, 612], [660, 596], [560, 604], [462, 612], [430, 600], [415, 560], [452, 500], [470, 440], [500, 400], [486, 340], [494, 280], [505, 228]], { depth: 2, rough: 0.28, smooth: 3, eps: 0.5 });
const islands = [blob(228, 148, 22, 9, 10, 0.4), blob(770, 118, 16, 8, 9, 0.4), blob(806, 132, 8, 5, 8, 0.4)];

// ---------------------------------------------------------------- Punkt-in-Polygon und Zierzeichen
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const edgeDist = (p, poly) => { let m = Infinity; for (let i = 0; i < poly.length - 1; i++) m = Math.min(m, distSeg(p, poly[i], poly[i + 1])); return m; };
function scatter(id, n, minGap, margin, avoid = []) {
  const poly = REG[id], out = [];
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  for (let t = 0; t < 4000 && out.length < n; t++) {
    const p = [Math.round(x0 + rnd() * (x1 - x0)), Math.round(y0 + rnd() * (y1 - y0))];
    if (!inside(p, poly) || edgeDist(p, poly) < margin) continue;
    if (out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < minGap)) continue;
    if (avoid.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < (q[2] ?? 34))) continue;
    out.push(p);
  }
  return out;
}
// Städte (aus offtext lokal.js) – Lage von Hand, Prüfung im Test
const CITIES = [
  ['Wiborg', 'wiborg', 505, 420, 3], ['Fernstedt', 'wiborg', 438, 372, 1], ['Lindenhall', 'wiborg', 588, 452, 1],
  ['Nordhafen', 'nordhafen', 508, 246, 2], ['Möwenhafen', 'nordhafen', 386, 208, 1], ['Marschhaven', 'nordhafen', 566, 282, 1],
  ['Talheim', 'talheim', 528, 650, 2], ['Schilfwangen am See', 'talheim', 398, 646, 1], ['Brückstedt', 'talheim', 290, 640, 1],
  ['Kesselbach', 'kesselbach', 236, 404, 2], ['Steinachen', 'kesselbach', 160, 318, 1], ['Glockenstein', 'kesselbach', 296, 516, 1],
  ['Oberwald', 'oberwald', 764, 578, 2], ['Sankt Algis', 'oberwald', 690, 652, 1], ['Falkenroda', 'oberwald', 846, 516, 1],
  ['Rotenmoor', 'rotenmoor', 792, 332, 2], ['Torfstedt', 'rotenmoor', 722, 250, 1], ['Sandhorst', 'rotenmoor', 872, 400, 1],
];
const LABEL = { wiborg: [520, 486], nordhafen: [470, 292], talheim: [380, 690], kesselbach: [180, 470], oberwald: [812, 614], rotenmoor: [810, 280] };
const avoid = [...CITIES.map((c) => [c[2], c[3], 30]), ...Object.values(LABEL).map((l) => [l[0], l[1], 44]), [432, 616, 48]];
const DECO = {
  berg: scatter('oberwald', 9, 30, 14, avoid),
  moor: scatter('rotenmoor', 10, 26, 12, avoid),
  werk: scatter('kesselbach', 6, 34, 16, avoid),
  feld: scatter('talheim', 8, 30, 12, avoid),
  wald: [...scatter('oberwald', 6, 24, 12, avoid), ...scatter('kesselbach', 3, 24, 12, avoid), ...scatter('wiborg', 3, 24, 12, avoid)],
  welle: [[160, 120], [330, 80], [470, 60], [610, 70], [700, 40], [880, 110], [90, 200], [620, 30]],
};
// Ankerpunkte für Firmensitze je Region (dicht, mit Abstand) – Firmen werden auf diese Plätze verteilt
const SLOTS = Object.fromEntries(Object.keys(REG).map((id) => [id, scatter(id, 40, 15, 12, [[432, 616, 40]])]));

// ---------------------------------------------------------------- Ausgabe
const f1 = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const d = (pts, close = true) => `M${pts.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L')}${close ? 'Z' : ''}`;
const flat = (pts) => pts.map(([x, y]) => [Math.round(x), Math.round(y)]);
const body = `// Erzeugt von scripts/geogen.mjs (fester Startwert ${SEED}) – nicht von Hand bearbeiten.
// Statische Pfaddaten der Karte von Wiborien (viewBox 0 0 1000 760): Regionen, Küste, Meer, See, Fluss, Inseln,
// Grenzen zu den Nachbarländern, Städte, Zierzeichen und Plätze für Firmensitze.
export const VIEW = [1000, 760];
export const REGION_D = ${JSON.stringify(Object.fromEntries(Object.entries(REG).map(([k, v]) => [k, d(v)])), null, 0)};
export const REGION_POLY = ${JSON.stringify(Object.fromEntries(Object.entries(REG).map(([k, v]) => [k, flat(v)])))};
export const OUTLINE_D = ${JSON.stringify(d(outline))};
export const COAST_D = ${JSON.stringify(d(coast, false))};
export const SEA_D = ${JSON.stringify(d(sea))};
export const LAKE_D = ${JSON.stringify(d(lake))};
export const RIVER_D = ${JSON.stringify(d(river, false))};
export const ISLANDS_D = ${JSON.stringify(islands.map((x) => d(x)))};
export const NEIGHBOR_D = ${JSON.stringify(nb.map((x) => d(x, false)))};
export const CITIES = ${JSON.stringify(CITIES.map(([name, region, x, y, size]) => ({ name, region, x, y, size })))};
export const LABEL_AT = ${JSON.stringify(LABEL)};
export const DECO = ${JSON.stringify(DECO)};
export const SLOTS = ${JSON.stringify(SLOTS)};
`;
fs.writeFileSync(OUT, body);
console.log(`geschrieben: ${path.relative(ROOT, OUT)} (${(body.length / 1024).toFixed(1)} KB)`);
