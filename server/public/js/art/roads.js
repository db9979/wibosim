// Straßennetz von Wiborien für die Karte (map.js), rein rechnerisch und ohne DOM, fest aus den Kartendaten (gleiche Daten,
// gleiches Netz). Vier Klassen wie auf einer Straßenkarte:
//   A  Autobahn      Hauptstadt zu den großen Städten, dazu Übergänge ins Nachbarland (sichtbar auch auf kleinen Karten)
//   B  Fernstraße    verbindet alle Städte: minimaler Spannbaum plus einige Querverbindungen, wo der Umweg groß wäre
//   L  Landstraße    weitere Orte (Detailstufe 2) zum nächsten Ort oder an eine vorhandene Straße (Einmündung)
//   W  Weg           Dörfer (Detailstufe 3) an die nächste Straße oder den nächsten Ort
// Strecken sind sanft geschwungen (Bogen oder S-Kurve, fest je Strecke), meiden Meer und See und kreuzen einander
// möglichst nicht; Einmündungen liegen genau auf der Kurve der Straße, an die sie anschließen.
import { CITIES, SEA_D, LAKE_D, REGION_POLY } from './geopaths.js';
import { DOERFER } from './geodata.js';

/** Übergänge ins Nachbarland: Punkt jenseits des Kartenrands, Ausgangsstadt und Klasse (frei erfunden) */
const EXITS = [
  { name: 'Grenze West', x: -400, y: 452, from: 'Kesselbach', cls: 'A' },
  { name: 'Grenze Ost', x: 1400, y: 610, from: 'Oberwald', cls: 'A' },
  { name: 'Grenze Südwest', x: 120, y: 1100, from: 'Brückstedt', cls: 'B' },
  { name: 'Grenze Nordost', x: 1400, y: 372, from: 'Sandhorst', cls: 'B' },
];
/** Schwung je Klasse (Anteil der Streckenlänge, um den die Stützpunkte seitlich versetzt werden) */
const BEND = { A: 0.09, B: 0.12, L: 0.16, W: 0.22 };

// ---------------------------------------------------------------- Geometrie
/** Polygon(e) aus einem Pfad mit M/L/Z */
function polys(d) {
  return String(d).split('M').filter(Boolean).map((s) => s.replace(/Z/g, '').split('L').map((p) => p.trim().split(/[\s,]+/).map(Number)));
}
/** Polygon mit umgebendem Rechteck (schneller Vortest) */
const boxed = (p) => Object.assign(p, { x0: Math.min(...p.map((q) => q[0])), x1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) });
const SEA = polys(SEA_D).map(boxed), LAKE = polys(LAKE_D).map(boxed), LAND = Object.values(REGION_POLY).map((p) => boxed([...p]));
function inPoly(x, y, poly) {
  if (x < poly.x0 || x > poly.x1 || y < poly.y0 || y > poly.y1) return false;
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
const WET = new Map();
/** Wasser: Meer (auch jenseits des oberen Kartenrands) oder See; auf ganze Kartenpunkte gerundet und gemerkt */
export function isWater(x, y) {
  if (y < 0 && x > -400 && x < 1400) return true;
  const rx = Math.round(x), ry = Math.round(y), k = rx * 4096 + ry;
  let w = WET.get(k);
  if (w === undefined) { w = SEA.some((p) => inPoly(rx, ry, p)) || LAKE.some((p) => inPoly(rx, ry, p)); WET.set(k, w); }
  return w;
}
/** Punkt im Land Wiborien (in einer der Regionen) */
export const inLand = (x, y) => LAND.some((p) => inPoly(x, y, p));
/** Kleine feste Zahl in [-1, 1] aus zwei Punkten (gleiche Strecke, gleicher Schwung, unabhängig von der Richtung) */
function wobble(a, b, salt) {
  const [p, q] = a.x < b.x || (a.x === b.x && a.y <= b.y) ? [a, b] : [b, a];
  let h = 2166136261;
  for (const ch of `${p.x},${p.y},${q.x},${q.y},${salt}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return ((h >>> 0) % 2001) / 1000 - 1;
}
const r1 = (v) => Math.round(v * 10) / 10;
/** Kubische Kurve a → b: zwei Stützpunkte seitlich versetzt, mal als Bogen, mal als S-Kurve; flip kehrt die Seite um */
function bez(a, b, amt, salt = 0, flip = 1) {
  const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len, off = len * amt;
  const w1 = wobble(a, b, 1 + salt * 2), w2 = wobble(a, b, 2 + salt * 2);
  const s1 = (0.55 + 0.45 * Math.abs(w1)) * Math.sign(w1 || 1) * flip;
  const s2 = Math.abs(w2) > 0.4 ? -s1 * 0.8 : s1 * (0.6 + 0.3 * Math.abs(w2));
  return [{ x: a.x, y: a.y }, { x: r1(a.x + dx * 0.3 + nx * off * s1), y: r1(a.y + dy * 0.3 + ny * off * s1) },
    { x: r1(a.x + dx * 0.7 + nx * off * s2), y: r1(a.y + dy * 0.7 + ny * off * s2) }, { x: b.x, y: b.y }];
}
/** Punkt der Kurve bei t */
function at(c, t) {
  const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: k.reduce((s, w, i) => s + w * c[i].x, 0), y: k.reduce((s, w, i) => s + w * c[i].y, 0) };
}
const N_SAMPLE = 16;
const sample = (c) => Array.from({ length: N_SAMPLE + 1 }, (_, i) => at(c, i / N_SAMPLE));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
/** Kurve berührt Wasser (auch knapp daneben) */
function wet(pts) {
  return pts.some((p, i) => i > 0 && i < pts.length - 1 && (isWater(p.x, p.y) || isWater(p.x + 5, p.y) || isWater(p.x - 5, p.y) || isWater(p.x, p.y + 5) || isWater(p.x, p.y - 5)));
}
function segX(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (!d) return false;
  const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  return t > 0.02 && t < 0.98 && u > 0.02 && u < 0.98;
}
/** Zahl der Kreuzungen einer Linie mit vorhandenen Straßen (Abschnitte, die einen Endpunkt teilen, zählen nicht) */
function crossings(pts, roads) {
  let n = 0;
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (const r of roads) {
    if (r.box[0] > x1 || r.box[2] < x0 || r.box[1] > y1 || r.box[3] < y0) continue;
    if (dist(r.pts[0], pts[0]) < 1 || dist(r.pts[0], pts.at(-1)) < 1 || dist(r.pts.at(-1), pts[0]) < 1 || dist(r.pts.at(-1), pts.at(-1)) < 1) continue;
    let hit = false;
    for (let i = 1; i < pts.length && !hit; i++) for (let j = 1; j < r.pts.length && !hit; j++) hit = segX(pts[i - 1], pts[i], r.pts[j - 1], r.pts[j]);
    if (hit) n++;
  }
  return n;
}
/** Richtung (Grad) einer Kurve am Anfang (end = false) oder am Ende, jeweils vom Endpunkt weg */
function heading(c, end) {
  const [p, q] = end ? [c[3], c[2]] : [c[0], c[1]];
  return (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
}
const angGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
/** Läuft die Kurve über weite Strecken dicht neben einer vorhandenen Straße her (Anteil der inneren Stichproben; neben
 * Autobahnen gilt ein weiterer Abstand)? */
function hugs(pts, roads) {
  let near = 0;
  const close = (r, p) => {
    const m = r.cls === 'A' ? 30 : 13, bx = r.box;
    if (p.x < bx[0] - m || p.x > bx[2] + m || p.y < bx[1] - m || p.y > bx[3] + m) return false;
    return r.pts.some((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < m * m);
  };
  for (let i = 2; i < pts.length - 2; i++) if (roads.some((r) => close(r, pts[i]))) near++;
  return near / (pts.length - 4) > 0.3;
}
/** Liefe die Kurve an einem Ende fast deckungsgleich neben einer vorhandenen Straße heraus oder lange neben ihr her? */
function overlaps(c, roads, pts = sample(c)) {
  if (hugs(pts, roads)) return true;
  for (const [p, end] of [[c[0], false], [c[3], true]]) {
    const h = heading(c, end);
    for (const r of roads) {
      if (dist(r.c[0], p) < 1 && angGap(h, heading(r.c, false)) < 16) return true;
      if (dist(r.c[3], p) < 1 && angGap(h, heading(r.c, true)) < 16) return true;
    }
  }
  return false;
}
/**
 * Trockene Kurve a → b (erst der übliche Schwung, dann andere Formen, zuletzt gerade): bevorzugt eine, die an den Enden
 * nicht deckungsgleich neben vorhandenen Straßen verläuft (ok); null, wenn alle Formen Wasser berühren.
 */
function dryCurve(a, b, cls, roads = []) {
  const amt = BEND[cls];
  let fallback = null;
  for (const [k, salt, flip] of [[1, 0, 1], [1, 0, -1], [1, 1, 1], [1, 1, -1], [1.6, 0, 1], [1.6, 0, -1], [0.5, 0, 1], [0.5, 0, -1], [0, 0, 1]]) {
    const c = bez(a, b, amt * k, salt, flip), pts = sample(c);
    if (wet(pts)) continue;
    if (!overlaps(c, roads, pts)) return { c, pts, ok: true };
    fallback ??= { c, pts };
  }
  return fallback;
}

// ---------------------------------------------------------------- Netz
let NET = null;
/**
 * Das Netz (einmal berechnet): {roads: [{cls, a, b, c (Stützpunkte), pts (Stichproben)}], nodes: [{name, x, y, kind}]}.
 * a und b sind Namen von Orten, Grenzübergängen oder Einmündungen („Einmündung x,y“).
 */
export function roadNet() {
  if (NET) return NET;
  const roads = [], nodes = [];
  const node = (o, kind) => { const n = { name: o.name, x: o.x, y: o.y, kind, region: o.region }; nodes.push(n); return n; };
  const cities = CITIES.map((c) => node(c, c.size === 3 ? 'cap' : c.size === 2 ? 'big' : 'town'));
  const cap = cities.find((c) => c.kind === 'cap');
  // Komponenten (Union-Find über Namen)
  const par = new Map();
  const find = (k) => { while (par.has(k) && par.get(k) !== k) k = par.get(k); return k; };
  const join = (a, b) => { const x = find(a), y = find(b); if (x !== y) par.set(x, y); };
  for (const n of nodes) par.set(n.name, n.name);
  // Nachbarn je Knoten mit Weglänge (für Umwege); eine Einmündung teilt die Straße, an der sie liegt
  const adj = new Map();
  const len = (pts) => pts.reduce((s, p, i) => (i ? s + dist(p, pts[i - 1]) : 0), 0);
  const edge = (u, v, L) => { for (const [x, y] of [[u, v], [v, u]]) { if (!adj.has(x)) adj.set(x, []); adj.get(x).push([y, L]); } };
  const add = (a, b, cls, cv) => {
    const xs = cv.pts.map((p) => p.x), ys = cv.pts.map((p) => p.y);
    const r = { cls, a: a.name, b: b.name, c: cv.c, pts: cv.pts, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    roads.push(r); join(a.name, b.name); edge(a.name, b.name, len(cv.pts));
    if (b.on) { edge(b.name, b.on.r.a, len(b.on.r.pts.slice(0, b.on.i + 1))); edge(b.name, b.on.r.b, len(b.on.r.pts.slice(b.on.i))); }
    return r;
  };
  // A: Hauptstadt zu den großen Städten, Grenzübergänge
  for (const c of cities.filter((x) => x.kind === 'big')) { const cv = dryCurve(c, cap, 'A', roads); if (cv) add(c, cap, 'A', cv); }
  for (const e of EXITS) {
    const from = cities.find((c) => c.name === e.from);
    if (!from) continue;
    const ex = node(e, 'exit');
    par.set(ex.name, ex.name);
    const cv = dryCurve(from, ex, e.cls, roads);
    if (cv) add(from, ex, e.cls, cv);
  }
  // B: alle Städte verbinden (Kruskal mit den Autobahnen als Start), Kreuzungen und Grenzen zwischen Regionen kosten
  const cand = [];
  for (let i = 0; i < cities.length; i++) for (let j = i + 1; j < cities.length; j++) {
    const a = cities[i], b = cities[j], L = dist(a, b);
    if (L > 330) continue;
    cand.push({ a, b, L, w: L * (a.region === b.region ? 1 : 1.12) });
  }
  cand.sort((p, q) => p.w - q.w || p.a.name.localeCompare(q.a.name) || p.b.name.localeCompare(q.b.name));
  for (const pass of [0, 1]) {
    for (const e of cand) {
      if (find(e.a.name) === find(e.b.name)) continue;
      const cv = dryCurve(e.a, e.b, 'B', roads);
      if (!cv || (pass === 0 && crossings(cv.pts, roads))) continue;
      add(e.a, e.b, 'B', cv);
    }
  }
  // Querverbindungen: wo der Weg im Netz viel länger wäre als die Luftlinie, ohne Kreuzung und ohne Parallelstrecke
  const netDist = (from, to) => {
    const D = new Map([[from, 0]]), done = new Set();
    for (;;) {
      let u = null, du = Infinity;
      for (const [k, v] of D) if (!done.has(k) && v < du) { u = k; du = v; }
      if (u === null || u === to) return du;
      done.add(u);
      for (const [v, L] of adj.get(u) ?? []) if (du + L < (D.get(v) ?? Infinity)) D.set(v, du + L);
    }
  };
  let extra = 0;
  for (const e of cand.filter((x) => x.L < 240)) {
    if (extra >= 7) break;
    if (roads.some((r) => (r.a === e.a.name && r.b === e.b.name) || (r.a === e.b.name && r.b === e.a.name))) continue;
    // Nachbarschaft: kein dritter Ort näher an beiden Enden (sonst liefe die Strecke parallel zu zwei anderen)
    if (cities.some((c) => c !== e.a && c !== e.b && Math.max(dist(c, e.a), dist(c, e.b)) < e.L * 0.92)) continue;
    if (netDist(e.a.name, e.b.name) < e.L * 1.6) continue;
    const cv = dryCurve(e.a, e.b, 'B', roads);
    if (!cv?.ok || crossings(cv.pts, roads)) continue;
    add(e.a, e.b, 'B', cv);
    extra++;
  }
  // Anschluss eines Ortes: nächster Ort oder Einmündung in eine Straße (nicht in die Autobahn), ohne Kreuzung
  const link = (v, cls, targets) => {
    const opts = [];
    for (const t of targets) opts.push({ to: t, L: dist(v, t) });
    for (const r of roads) {
      if (r.cls === 'A') continue;
      for (let i = 3; i < r.pts.length - 3; i++) opts.push({ to: { name: `Einmündung ${r1(r.pts[i].x)},${r1(r.pts[i].y)}`, x: r1(r.pts[i].x), y: r1(r.pts[i].y), on: { r, i } }, L: dist(v, r.pts[i]) * 1.15 });
    }
    opts.sort((p, q) => p.L - q.L);
    for (const pass of [0, 1]) {
      for (const o of opts.slice(0, 14)) {
        if (o.L < 8) continue;
        const cv = dryCurve(v, o.to, cls, roads);
        if (!cv || (pass === 0 && crossings(cv.pts, roads))) continue;
        return add(v, o.to, cls, cv);
      }
    }
    return null;
  };
  // L: weitere Orte (Detailstufe 2), nächster zuerst; dazu je ein zweiter Anschluss, wo er einen großen Umweg spart
  const v2 = DOERFER.filter((d) => d.lod === 2).map((d) => node(d, 'place'));
  const nearNet = (v) => Math.min(...cities.map((c) => dist(c, v)));
  for (const v of [...v2].sort((p, q) => nearNet(p) - nearNet(q) || p.name.localeCompare(q.name))) {
    par.set(v.name, v.name);
    link(v, 'L', [...cities, ...v2.filter((x) => x !== v && roads.some((r) => r.a === x.name || r.b === x.name))]);
  }
  for (const v of v2) {
    const others = [...cities, ...v2].filter((x) => x !== v && !roads.some((r) => (r.a === v.name && r.b === x.name) || (r.b === v.name && r.a === x.name)))
      .map((x) => ({ x, L: dist(v, x) })).filter((o) => o.L < 150).sort((p, q) => p.L - q.L);
    const o = others[0];
    if (!o || [...cities, ...v2].some((c) => c !== v && c !== o.x && Math.max(dist(c, v), dist(c, o.x)) < o.L * 0.92)) continue;
    if (netDist(v.name, o.x.name) < o.L * 1.8) continue;
    const cv = dryCurve(v, o.x, 'L', roads);
    if (cv?.ok && !crossings(cv.pts, roads)) add(v, o.x, 'L', cv);
  }
  // W: Dörfer (Detailstufe 3)
  const v3 = DOERFER.filter((d) => d.lod === 3).map((d) => node(d, 'village'));
  for (const v of v3) link(v, 'W', [...cities, ...v2]);
  NET = { roads, nodes };
  return NET;
}
/** Pfad einer Kurve */
const pathOf = (r) => `M${r.c[0].x} ${r.c[0].y}C${r.c[1].x} ${r.c[1].y} ${r.c[2].x} ${r.c[2].y} ${r.c[3].x} ${r.c[3].y}`;
/** Pfade je Klasse ({A, B, L, W}: je ein zusammengefasster Pfad) */
export function roadPaths() {
  const out = { A: '', B: '', L: '', W: '' };
  for (const r of roadNet().roads) out[r.cls] += pathOf(r);
  return out;
}
