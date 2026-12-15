// Straßennetz von Wiborien: berechnet EINMAL ein zusammenhängendes Netz und schreibt es als statische Pfaddaten nach
// public/js/art/roadpaths.js (wie geogen.mjs für die Grundkarte). Ablauf:
//   1. Kostenraster über die Karte (3 Karteneinheiten je Zelle): Gelände aus relief.js (gleiche Höhen wie die
//      Schummerung), Steigung teuer, Meer, See und Ausland gesperrt, der Fluss nur über wenige Brücken (teuer).
//   2. Autobahnen zwischen den großen Städten (Gabriel-Graph, Umwege verworfen), Landstraßen zwischen benachbarten
//      Städten (Relative-Nachbarschafts-Graph: zusammenhängend, ohne Kreuzungschaos), Kreisstraßen von jedem Dorf zur
//      nächsten Straße (Einmündung statt eigener Strecke bis in die Stadt).
//   3. Jede Strecke sucht den günstigsten Weg (A*, 8 Nachbarn); bereits gebaute Straßen sind billiger, so laufen neue
//      Strecken in vorhandene Trassen ein und es entstehen echte Knoten statt paralleler Linien.
//   4. Vereinfachen (Douglas-Peucker) und als weiche Kurven (Catmull-Rom → kubisch) ausgeben, Brücken als Punkte.
//
//   node scripts/roadgen.mjs   (deterministisch; Ergebnis bei gleichen Eingaben byte-gleich)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEW, REGION_D, OUTLINE_D, LAKE_D, RIVER_D, CITIES } from '../public/js/art/geopaths.js';
import { REGION_IDS, DOERFER } from '../public/js/art/geodata.js';
import { fbm, ridged, TER } from '../public/js/art/relief.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'public', 'js', 'art', 'roadpaths.js');
const CS = 3;                                     // Zellgröße in Karteneinheiten
const GW = Math.ceil(VIEW[0] / CS), GH = Math.ceil(VIEW[1] / CS), GN = GW * GH;

// ---------------------------------------------------------------- Geometrie
/** SVG-Pfad aus M/L/Z → Ringe [[x, y], …] */
function rings(d) {
  const out = [];
  let cur = null;
  for (const m of d.matchAll(/([MLZ])\s*([-\d.]*)\s*([-\d.]*)/g)) {
    if (m[1] === 'M') { cur = [[+m[2], +m[3]]]; out.push(cur); } else if (m[1] === 'L') cur.push([+m[2], +m[3]]);
  }
  return out;
}
function inside(rs, x, y) {
  let c = false;
  for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** Abstand Punkt–Polylinie */
function distLine(pts, x, y) {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
    best = Math.min(best, Math.hypot(ax + dx * t - x, ay + dy * t - y));
  }
  return best;
}

// ---------------------------------------------------------------- Kostenraster
const LAND = rings(OUTLINE_D), LAKE = rings(LAKE_D), RIVER = rings(RIVER_D).flat();
const REG = Object.fromEntries(REGION_IDS.map((k) => [k, rings(REGION_D[k])]));
const hgt = new Float32Array(GN), block = new Uint8Array(GN), river = new Uint8Array(GN);
for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
  const i = gy * GW + gx, x = (gx + 0.5) * CS, y = (gy + 0.5) * CS;
  if (!inside(LAND, x, y) || inside(LAKE, x, y)) { block[i] = 1; continue; }
  const k = REGION_IDS.find((r) => inside(REG[r], x, y)) ?? 'wiborg', t = TER[k];
  const n1 = fbm(x / 70, y / 70, 4);
  const n = t.ridge > 0.02 ? (1 - t.ridge) * (n1 - 0.35) + t.ridge * (ridged(x / 55, y / 55, 4) - 0.25) * 1.3 : n1 - 0.35;
  hgt[i] = Math.max(0, Math.min(1, t.base + t.amp * n));
  if (distLine(RIVER, x, y) < 3.2) river[i] = 1;
}
const roadAt = new Uint8Array(GN);   // 0 frei, 1 Kreisstraße, 2 Landstraße, 3 Autobahn
const cellOf = (x, y) => Math.min(GH - 1, Math.max(0, Math.floor(y / CS))) * GW + Math.min(GW - 1, Math.max(0, Math.floor(x / CS)));
/** nächste befahrbare Zelle (Städte am Wasser) */
function free(x, y) {
  let i = cellOf(x, y);
  if (!block[i]) return i;
  let best = -1, bd = Infinity;
  for (let j = 0; j < GN; j++) if (!block[j]) { const d = Math.hypot((j % GW) * CS - x, Math.floor(j / GW) * CS - y); if (d < bd) { bd = d; best = j; } }
  return best;
}
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
/**
 * Günstigster Weg von a nach b (Zellen). cls: Straßenklasse (Autobahnen scheuen Steigung stärker). until: Zielprüfung
 * (Einmündung in eine vorhandene Straße), dann ist b nur die Richtung.
 */
function route(a, b, cls, until = null) {
  const g = new Float64Array(GN).fill(Infinity), from = new Int32Array(GN).fill(-1), done = new Uint8Array(GN);
  const bx = b % GW, by = Math.floor(b / GW);
  const heap = [];
  const push = (i, f) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const slopeK = cls === 3 ? 900 : cls === 2 ? 520 : 300;
  const reuse = cls === 3 ? [1, 0.9, 0.8, 0.55] : cls === 2 ? [1, 0.7, 0.45, 0.6] : [1, 0.45, 0.4, 0.5];
  g[a] = 0; push(a, 0);
  while (heap.length) {
    const [, i] = pop();
    if (done[i]) continue;
    done[i] = 1;
    if (i === b || (until && until(i, g[i]))) { const p = []; for (let k = i; k >= 0; k = from[k]) p.push(k); return p.reverse(); }
    const x = i % GW, y = Math.floor(i / GW);
    for (const [dx, dy, dl] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const j = ny * GW + nx;
      if (block[j] || done[j]) continue;
      const dh = Math.abs(hgt[j] - hgt[i]) / (dl * CS);
      let c = dl * (1 + slopeK * dh * dh * 40 + hgt[j] * (cls === 3 ? 1.6 : 0.9));
      if (river[j] && !river[i]) c += roadAt[j] ? 4 : cls === 3 ? 60 : 90;   // Brücke: teuer, vorhandene Brücken mitnutzen
      c *= reuse[roadAt[j]];
      const ng = g[i] + c;
      if (ng < g[j]) { g[j] = ng; from[j] = i; push(j, ng + Math.hypot(nx - bx, ny - by) * 0.4); }
    }
  }
  return null;
}
const ctr = (i) => [((i % GW) + 0.5) * CS, (Math.floor(i / GW) + 0.5) * CS];

// ---------------------------------------------------------------- Netz
const hubs = CITIES.filter((c) => c.size >= 2);
const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
/** Gabriel-Graph: Kante ab, wenn kein Punkt im Kreis über ab liegt */
function gabriel(P) {
  const E = [];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const m = { x: (P[i].x + P[j].x) / 2, y: (P[i].y + P[j].y) / 2 }, r = d2(P[i], P[j]) / 4;
    if (!P.some((q, k) => k !== i && k !== j && d2(q, m) < r)) E.push([P[i], P[j]]);
  }
  return E;
}
/** Relative-Nachbarschafts-Graph: Kante ab, wenn kein Punkt beiden näher ist als sie einander */
function rng(P) {
  const E = [];
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const dij = d2(P[i], P[j]);
    if (!P.some((q, k) => k !== i && k !== j && Math.max(d2(q, P[i]), d2(q, P[j])) < dij)) E.push([P[i], P[j]]);
  }
  return E;
}
const lines = { 3: [], 2: [], 1: [] };
const bridges = [];
function build(a, b, cls, until = null) {
  const p = route(free(a.x, a.y), free(b.x, b.y), cls, until);
  if (!p) return null;
  for (let k = 0; k < p.length; k++) {
    const i = p[k];
    if (river[i] && k && !river[p[k - 1]] && roadAt[i] < 1) bridges.push([...ctr(i), cls]);
    roadAt[i] = Math.max(roadAt[i], cls);
  }
  const pts = p.map(ctr);
  pts[0] = [a.x, a.y];
  if (!until) pts[pts.length - 1] = [b.x, b.y];
  lines[cls].push(pts);
  return pts;
}
const len = (p) => p.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);

// Autobahnen: Gabriel-Graph der großen Städte, längste zuerst gebaut (bündeln sich), Umwege über 1,55 verworfen
const mw = gabriel(hubs).sort((e, f) => d2(f[0], f[1]) - d2(e[0], e[1]));
for (const [a, b] of mw) {
  const p = route(free(a.x, a.y), free(b.x, b.y), 3);
  if (p && p.length * CS < Math.sqrt(d2(a, b)) * 1.9) build(a, b, 3);
}
// Landstraßen: Nachbarschaftsgraph aller Städte, kurze zuerst
for (const [a, b] of rng(CITIES).sort((e, f) => d2(e[0], e[1]) - d2(f[0], f[1]))) build(a, b, 2);
// Kreisstraßen: jedes Dorf zur nächsten vorhandenen Straße (Einmündung), mindestens 12 Einheiten lang
for (const v of [...DOERFER].sort((p, q) => p.lod - q.lod || p.x - q.x)) {
  const near = [...CITIES, ...DOERFER.filter((w) => w !== v)].sort((p, q) => d2(p, v) - d2(q, v))[0];
  const s = free(v.x, v.y);
  build(v, near, 1, (i, gi) => roadAt[i] >= 1 && gi > 4 && Math.hypot(...ctr(i).map((c, k) => c - [v.x, v.y][k])) > 12);
}
// zweite Anbindung für Dörfer an längeren Wegen: Querverbindung zum zweitnächsten Ort (nur kurze)
for (const v of DOERFER) {
  const [, second] = [...CITIES, ...DOERFER.filter((w) => w !== v)].sort((p, q) => d2(p, v) - d2(q, v));
  if (second && d2(second, v) < 70 * 70) build(v, second, 1);
}

// ---------------------------------------------------------------- Ausgabe
/** Douglas-Peucker */
function simplify(p, eps) {
  if (p.length < 3) return p;
  let idx = 0, dm = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = distLine([p[0], p.at(-1)], ...p[i]); if (d > dm) { dm = d; idx = i; } }
  if (dm <= eps) return [p[0], p.at(-1)];
  return [...simplify(p.slice(0, idx + 1), eps).slice(0, -1), ...simplify(p.slice(idx), eps)];
}
const r1 = (v) => Math.round(v * 10) / 10;
/** weiche Kurve durch die Punkte (Catmull-Rom als kubische Bézier) */
function smoothD(p) {
  if (p.length < 3) return `M${r1(p[0][0])} ${r1(p[0][1])}L${r1(p[1][0])} ${r1(p[1][1])}`;
  let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i - 1] ?? p[i], b = p[i], c = p[i + 1], e = p[i + 2] ?? c;
    d += `C${r1(b[0] + (c[0] - a[0]) / 6)} ${r1(b[1] + (c[1] - a[1]) / 6)} ${r1(c[0] - (e[0] - b[0]) / 6)} ${r1(c[1] - (e[1] - b[1]) / 6)} ${r1(c[0])} ${r1(c[1])}`;
  }
  return d;
}
/** Teile einer Strecke, die schon von einer höheren Klasse befahren werden, weglassen (keine doppelten Linien) */
function own(pts, cls) {
  const segs = [];
  let cur = [];
  for (const q of pts) {
    const hi = roadAt[cellOf(q[0], q[1])] > cls;
    if (!hi) cur.push(q);
    else if (cur.length) { cur.push(q); segs.push(cur); cur = []; }
  }
  if (cur.length) segs.push(cur);
  return segs.filter((s) => s.length >= 2 && len(s) > 2);
}
/** Rastertreppen glätten: gleitender Mittelwert über ±k Punkte, Endpunkte fest (Anschlüsse bleiben exakt) */
function relax(p, k = 3, rounds = 2) {
  for (let r = 0; r < rounds; r++) {
    p = p.map((q, i) => {
      if (i === 0 || i === p.length - 1) return q;
      const a = Math.max(0, i - k), b = Math.min(p.length - 1, i + k);
      let x = 0, y = 0;
      for (let j = a; j <= b; j++) { x += p[j][0]; y += p[j][1]; }
      return [x / (b - a + 1), y / (b - a + 1)];
    });
  }
  return p;
}
const EPS = { 3: 2.0, 2: 1.6, 1: 1.3 };
const D = {};
for (const cls of [3, 2, 1]) D[cls] = lines[cls].flatMap((p) => own(p, cls)).map((p) => smoothD(simplify(relax(p), EPS[cls]))).join('');
const stat = Object.fromEntries([3, 2, 1].map((c) => [c, Math.round(lines[c].reduce((s, p) => s + len(p), 0))]));
const body = `// Erzeugt von scripts/roadgen.mjs – nicht von Hand bearbeiten.
// Straßennetz von Wiborien (Karteneinheiten wie geopaths.js): Autobahnen zwischen den großen Städten, Landstraßen
// zwischen benachbarten Städten, Kreisstraßen von den Dörfern zur nächsten Straße; über das Gelände geführt (Steigung,
// Meer, See), Fluss nur über Brücken (BRIDGES: x, y, Klasse). Längen in Karteneinheiten: ${JSON.stringify(stat)}.
export const ROAD_MW = ${JSON.stringify(D[3])};
export const ROAD_MAIN = ${JSON.stringify(D[2])};
export const ROAD_MINOR = ${JSON.stringify(D[1])};
export const BRIDGES = ${JSON.stringify(bridges.map(([x, y, c]) => [r1(x), r1(y), c]))};
`;
fs.writeFileSync(OUT, body);
console.log(`roadpaths.js: Autobahn ${stat[3]}, Landstraße ${stat[2]}, Kreisstraße ${stat[1]} Einheiten, ${bridges.length} Brücken, ${(body.length / 1024).toFixed(1)} KB`);
