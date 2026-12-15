// Stufe 3, Runde 2 der Grafik: Orte des Alltags als Nachahmung echter Fotos (ersetzen die flachen Motive des alten
// Renderers in der 3D-Kulisse): Tankstelle, Ladepark, Haus mit Verkaufsschild, Fahnenreihe vor dem Regierungssitz,
// Waage vor dem Gericht, Gewächshaus, gesperrter Grenzübergang, Kontrollpunkt mit Schranke und Straßensperre mit
// Warnleuchten. Alles in Metern, auf dem Boden (Fußpunkt gemeldet), mit Licht aus einer Richtung, Kontakt- und
// Schlagschatten, nachts mit echten Lichtquellen. Nur erfundene Namen.
import { metalStops, groundTex, stains } from './material.js';
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, clamp, glow, castPole, contact, castBox, lamp } from './core.js';
import { solid, shadowBox, rq, rqd, textAt, door, grid } from './bau3.js';
import { standing } from './figur.js';
import { car } from './bauten.js';
import { portal } from './motive.js';
import { worker, zNear, flat, seg, realTree, van, mesh, cone, withFore, halfW, boxTruck } from './szenen.js';
import { SH, SY, UA, FA } from './koerper.js';
import { waveFlag } from './film.js';

const lit = (c) => !!(c.T.night || c.T.lamps);
const hook = (c, o) => { if (c.mirror == null && c.hooks && c.hooks.length < 150) c.hooks.push(o); };
/** Viereck aus vier Weltpunkten */
export const quad = (c, pts, fill, ex = '') => P(dq(pts.map((q) => c.p(...q))), fill, ex);
/** Fläche mit Licht nach Normale und Luftperspektive */
export const sh = (c, col, nv, Z, k = 0.85) => c.air(c.shade(col, nv), Z, k);

/**
 * Stehender Zylinder (Mast, Säule, Poller, Tank) von Y0 bis Y1 bei (X, Z), Radius rad: Rundung mit Licht zur
 * Lichtseite, Deckel als Ellipse, wenn er unter Augenhöhe liegt.
 */
export function cylV(c, X, Z, Y0, Y1, rad, col, o = {}) {
  const a = c.p(X - rad, Y1, Z), b = c.p(X + rad, Y0, Z), w = Math.max(0.6, b[0] - a[0]);
  const L = (c.side ?? 1) > 0, base = c.air(c.shade(col, [0, 0, -1], 0.95), Z, o.air ?? 0.85);
  const dk = darken(base, 0.3), hi = lighten(base, o.gloss ?? 0.14);
  // Metall (material.js): Glanzkante zur Lichtseite, Kernschatten, Reflexlicht am Rand; o.metal === false: matt
  const fill = w < 2 ? base : o.metal === false ? c.lgu([[0, L ? dk : hi], [L ? 0.66 : 0.34, L ? hi : mix(hi, base, 0.4)], [1, L ? mix(base, dk, 0.3) : dk]], a[0], 0, a[0] + w, 0)
    : c.lgu(metalStops(c, base, L, (o.gloss ?? 0.14) / 0.14 * 0.8), a[0], 0, a[0] + w, 0);
  const ry = Math.max(0.3, w * 0.16);
  let s = P(`M${n(a[0])} ${n(a[1])}V${n(b[1])}A${n(w / 2)} ${n(ry)} 0 0 0 ${n(a[0] + w)} ${n(b[1])}V${n(a[1])}z`, fill);
  if (Y1 < c.camY && w > 3) s += E(a[0] + w / 2, a[1], w / 2, ry, lighten(base, 0.06));
  return s;
}

/** Hand einer stehenden Figur (Fuß x, y in px, Größe hm in m bei Tiefe Z): Ziel [ux, uy] in Figureinheiten → Bildpunkt */
export function handAt(c, X, Z, hm, t, j = 1) {
  const Y = c.ground(X, Z), [x, y] = c.p(X, Y, Z), u = c.sx(hm, Z) / 100;
  const sx0 = j ? SH : -SH, dx = t[0] - sx0, dy = t[1] - SY, d = Math.hypot(dx, dy), L = (UA + FA) * 0.995, q = d > L ? L / d : 1;
  return [x + (sx0 + dx * q) * u, y - (SY + dy * q) * u];
}

/** Auto von hinten (Heck zur Kamera): Karosserie, Heckscheibe, Rückleuchten, Kennzeichen ohne Schrift */
export function carRear(c, X, Z, col, o = {}) {
  const Y = c.ground(X, Z), w = 1.82, L = 4.4, x0 = X - w / 2, x1 = X + w / 2;
  c.foot('Auto', X, Y, Z);
  c.dim('Auto', X, Y, Z, Y + 1.46);
  shadowBox(c, x0, x1, Z, Z + L, 1.45, Y, 0.5);
  const lamps = o.brake || lit(c);
  let s = solid(c, x0, x1, Y + 0.3, Y + 0.95, Z, Z + L, col, { snow: true, top: lighten(col, 0.08), face: (nm, F, fw) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0.04, 0.42, 0.42, 0.58), lamps ? '#ff3a2a' : c.air('#a8241c', Z, 0.6)) + P(F.q(fw - 0.42, 0.42, fw - 0.04, 0.58), lamps ? '#ff3a2a' : c.air('#a8241c', Z, 0.6));
    t += P(F.q(fw / 2 - 0.26, 0.12, fw / 2 + 0.26, 0.24), c.air('#f2f0e6', Z, 0.6)) + P(F.q(0, 0, fw, 0.07), c.air('#1e2024', Z, 0.7));
    return t;
  } });
  s += solid(c, x0 + 0.12, x1 - 0.12, Y + 0.95, Y + 1.45, Z + 0.7, Z + 2.9, col, { snow: true, top: lighten(col, 0.1), face: (nm, F, fw, fh) => (nm === 'front' ? P(F.q(0.08, 0.06, fw - 0.08, fh - 0.08), c.air(mix('#1e2838', c.T.sky[2] ?? '#9ab', 0.25), Z, 0.7)) : '') });
  // Heckscheibe schräg (von der Dachkante zur Kofferraumkante)
  s += quad(c, [[x0 + 0.14, Y + 0.95, Z + 0.05], [x1 - 0.14, Y + 0.95, Z + 0.05], [x1 - 0.18, Y + 1.43, Z + 0.7], [x0 + 0.18, Y + 1.43, Z + 0.7]], c.air(mix('#1e2838', c.T.sky[2] ?? '#9ab', 0.3), Z, 0.7));
  for (const wx of [x0 + 0.12, x1 - 0.32]) s += rq(c, wx, Y, wx + 0.2, Y + 0.32, Z + 0.6, '#16171a');
  if (lamps) for (const wx of [x0 + 0.23, x1 - 0.23]) { const q = c.p(wx, Y + 0.5, Z); s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(3, c.sx(0.7, Z)), '#ff3a2a', '#ff9a8a', o.brake ? 1 : 0.7); }
  return s;
}

/** Lkw von hinten (Koffer mit Flügeltüren, Rückleuchten, Unterfahrschutz); Zugmaschine verdeckt */
export function truckRear(c, X, Z, col, o = {}) {
  const Y = c.ground(X, Z), w = 2.55, L = 13.6, x0 = X - w / 2, x1 = X + w / 2;
  c.foot('Lkw', X, Y, Z);
  c.dim('Lkw', X, Y, Z, Y + 4);
  shadowBox(c, x0, x1, Z, Z + L + 3, 4, Y, 0.5);
  let s = rq(c, x0 + 0.2, Y, x0 + 0.6, Y + 1.05, Z + 1.2, '#141518') + rq(c, x1 - 0.6, Y, x1 - 0.2, Y + 1.05, Z + 1.2, '#141518');
  s += solid(c, x0, x1, Y + 1.15, Y + 4.0, Z, Z + L, col, { snow: true, top: darken(col, 0.05), face: (nm, F, fw, fh, nv, ZZ) => {
    if (nm === 'front') {
      let t = P(F.q(0.06, 0.06, fw - 0.06, fh - 0.06), c.air(lighten(col, 0.06), ZZ, 0.85));
      t += P(F.q(fw / 2 - 0.02, 0.06, fw / 2 + 0.02, fh - 0.06), c.air(darken(col, 0.35), ZZ, 0.85));
      let bars = '';
      for (const u of [0.5, 0.85, fw - 0.85, fw - 0.5]) bars += F.q(u - 0.025, 0.2, u + 0.025, fh - 0.2);
      t += P(bars, c.air('#6a6e74', ZZ, 0.8));
      if (o.label && c.sx(0.3, ZZ) > 3) t += textAt(c, X, Y + 1.15 + fh * 0.78, ZZ - 0.01, 0.2, o.label, c.air('#2a2c30', ZZ, 0.8), { weight: 800 });
      return t;
    }
    if (nm === 'left' || nm === 'right') return P(F.q(0, 0, fw, 0.3), c.air(darken(col, 0.25), ZZ, 0.85));
    return '';
  } });
  s += rq(c, x0 + 0.1, Y + 0.55, x1 - 0.1, Y + 0.7, Z - 0.05, c.air('#2a2c30', Z, 0.8));
  const on = o.brake || lit(c);
  for (const wx of [x0 + 0.3, x1 - 0.3]) {
    s += rq(c, wx - 0.22, Y + 0.85, wx + 0.22, Y + 1.05, Z - 0.06, on ? '#ff3a2a' : c.air('#b02a20', Z, 0.6));
    if (on) { const q = c.p(wx, Y + 0.95, Z); s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(3, c.sx(0.9, Z)), '#ff3a2a', '#ffb0a0', o.brake ? 1 : 0.75); }
  }
  s += rq(c, X - 0.26, Y + 0.72, X + 0.26, Y + 0.84, Z - 0.06, c.air('#f2f0e6', Z, 0.6));
  return s;
}

/** Fahnentuch am Mast: weht in Windrichtung, Falten als Licht und Schatten. kind: 'wibo' | Streifen [farben] */
export function cloth(c, X, Yt, Z, wm, hm, cols, o = {}) {
  const dir = c.wind >= 0 ? 1 : -1, a = 0.25 + Math.abs(c.wind) * 0.55, ph = o.ph ?? 0;
  // Tuch: u 0…1 entlang (vom Mast weg), v 0…1 von oben nach unten; Welle wächst zum freien Ende
  const droop = (1 - a) * 0.5;
  const pt = (u, v) => {
    const wave = Math.sin((u * 1.6 + ph) * Math.PI * 2) * hm * 0.12 * a * u;
    const xx = X + dir * (0.05 + u * wm * (0.75 + a * 0.25) * (1 - droop * 0.6));
    const yy = Yt - v * hm - wave - u * droop * hm * 1.4 * (0.6 + v * 0.4);
    return c.p(xx, yy, Z - u * dir * 0.25 * Math.sin(u * Math.PI * 1.6 + ph));
  };
  const K = 10;
  const band = (v0, v1) => {
    let d = 'M';
    for (let i = 0; i <= K; i++) { const q = pt(i / K, v0); d += (i ? 'L' : '') + n(q[0]) + ' ' + n(q[1]); }
    for (let i = K; i >= 0; i--) { const q = pt(i / K, v1); d += 'L' + n(q[0]) + ' ' + n(q[1]); }
    return d + 'z';
  };
  const col = (x) => c.air(c.shade(x, [0, 0, -1], 0.9), Z, 0.75);
  let s = '';
  if (o.wibo) {
    s += P(band(0, 1), col('#1f6f8b')) + P(band(0.28, 0.72), col('#f3ead3'));
    let d = 'M';
    for (let i = 1; i <= 8; i++) { const u = 0.12 + (i / 8) * 0.7, q = pt(u, 0.5 + 0.08 * Math.sin(i * 1.2)); d += (i > 1 ? 'L' : '') + n(q[0]) + ' ' + n(q[1]); }
    s += Ln(d, col('#e0a83a'), Math.max(0.6, c.sx(hm * 0.08, Z)), ' stroke-linecap="round" stroke-linejoin="round"');
  } else if (o.vert) {
    const k = cols.length;
    for (let j = 0; j < k; j++) {
      let d = 'M';
      for (let i = 0; i <= 3; i++) { const q = pt(j / k + (i / 3) / k, 0); d += (i ? 'L' : '') + n(q[0]) + ' ' + n(q[1]); }
      for (let i = 3; i >= 0; i--) { const q = pt(j / k + (i / 3) / k, 1); d += 'L' + n(q[0]) + ' ' + n(q[1]); }
      s += P(d + 'z', col(cols[j]));
    }
  } else {
    const k = cols.length;
    for (let j = 0; j < k; j++) s += P(band(j / k, (j + 1) / k + 0.002), col(cols[j]));
  }
  // Provinzfahne: Wappenscheibe nahe am Mast (unterscheidet sie sicher von echten Streifenfahnen)
  if (!o.wibo && o.emblem !== false) {
    const e = pt(0.27, 0.5), rr = Math.max(0.7, c.sx(hm * 0.2, Z));
    s += C(e[0], e[1], rr * 1.18, col('#f3ead3')) + C(e[0], e[1], rr, col(cols[0])) + C(e[0], e[1], rr * 0.45, col('#e0a83a'));
  }
  // Falten: Verlauf entlang des Tuchs (hell auf den Wellenbergen, dunkel in den Tälern)
  const q0 = pt(0, 0.5), q1 = pt(1, 0.5), stops = [];
  for (let i = 0; i <= 8; i++) { const u = i / 8, v = Math.sin((u * 1.6 + ph) * Math.PI * 2 + Math.PI / 2) * c.side * dir; stops.push([n(u), v > 0 ? '#ffffff' : '#000000', Math.abs(v) * 0.16 * a + 0.02]); }
  if (!c.lite || c.sx(wm, Z) > 30) s += P(band(0, 1), c.lgu(stops, q0[0], 0, q1[0], 0));
  return s;
}

/** Fahnenmast mit Tuch (Mast als Zylinder mit Knauf, Leine) */
export function flagPole(c, X, Z, hm, cols, o = {}) {
  const Y = c.ground(X, Z);
  c.foot('Fahnenmast', X, Y, Z);
  c.shadowOn(castPole(c, X, Z, hm, 0.16, Y) + contact(c, X, Y, Z, 0.6, 0.6, 0.3));
  let s = cylV(c, X, Z, Y, Y + hm, 0.07, '#d8dce0', { gloss: 0.3 });
  const t = c.p(X, Y + hm + 0.12, Z);
  s += C(t[0], t[1], Math.max(0.8, c.sx(0.12, Z)), c.air('#e0b44c', Z, 0.7));
  const fw = o.fw ?? 2.6, fh = o.fh ?? fw * 0.62;
  // Bewegtbild: das Tuch weht (Phase läuft vom Mast weg), Mast und Strahler bleiben im Grundbild
  const dirW = c.wind >= 0 ? 1 : -1, ca = c.p(X - dirW * 0.4, Y + hm + 0.6, Z), cb = c.p(X + dirW * (fw * 1.15 + 0.4), Y + hm - 0.15 - fh * 1.9, Z);
  s += waveFlag(c, Z, [Math.min(ca[0], cb[0]), Math.min(ca[1], cb[1]), Math.max(ca[0], cb[0]), Math.max(ca[1], cb[1])], (ph) => cloth(c, X, Y + hm - 0.15, Z, fw, fh, cols, { ...o, ph: (o.ph ?? 0) - ph }), () => cloth(c, X, Y + hm - 0.15, Z, fw, fh, cols, o));
  // nachts: Bodenstrahler am Fuß, Lichtkegel nach oben aufs Tuch
  if (o.up && lit(c)) {
    const g = c.p(X, Y + 0.05, Z), tp = c.p(X, Y + hm, Z), wq = c.sx(fw * 0.9, Z), dx = c.wind * c.sx(fw * 0.5, Z);
    s += P(`M${n(g[0] - c.sx(0.15, Z))} ${n(g[1])}L${n(tp[0] + dx - wq)} ${n(tp[1])}L${n(tp[0] + dx + wq)} ${n(tp[1])}L${n(g[0] + c.sx(0.15, Z))} ${n(g[1])}z`, c.lgu([[0, '#fff4d8', 0.32], [1, '#fff4d8', 0.04]], 0, g[1], 0, tp[1]));
    s += C(g[0], g[1], Math.max(1, c.sx(0.12, Z)), '#fff8e8') + glow({ ...c, L: 3 }, g[0], g[1], c.sx(0.8, Z), '#fff0c8', '#ffffff', 0.7);
    c.lights.push([g[0], g[1], g[1], '#fff0c8']);
  }
  return s;
}

/** Leuchte unter einem Dach (nach unten strahlend): Lichtfeld, Glanz, Lichtfleck am Boden */
function downLight(c, X, Yl, Z, w, Yg = 0) {
  const a = c.p(X - w / 2, Yl, Z), b = c.p(X + w / 2, Yl, Z), g = c.p(X, Yg, Z), rw = c.sx(w * 1.4, Z);
  let s = P(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n(g[0] + rw)} ${n(g[1])}L${n(g[0] - rw)} ${n(g[1])}z`, c.lgu([[0, '#fff2d0', c.T.night ? 0.22 : 0.12], [1, '#fff2d0', 0]], 0, a[1], 0, g[1]));
  s += E(g[0], g[1], rw * 1.2, Math.max(2, rw * 0.25), c.rg([[0, '#fff2d0', c.T.night ? 0.42 : 0.2], [1, '#fff2d0', 0]]));
  c.lights.push([(a[0] + b[0]) / 2, a[1], g[1], '#fff2d0']);
  return s;
}

/** Bodenfläche mit Fugenraster (Betonplatten, Pflaster) */
function slab(c, x0, x1, z0, z1, col, joint = 4, Y = 0.005) {
  let s = flat(c, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], Y, col);
  if (c.sx(joint, z0) < 6) return s;
  let d = '';
  for (let x = Math.ceil(x0 / joint) * joint; x < x1; x += joint) d += seg(c, [x, Y, Math.max(0.8, z0)], [x, Y, z1]);
  for (let z = z0 + joint; z < z1; z += joint) d += seg(c, [x0, Y, z], [x1, Y, z]);
  return s + Ln(d, darken(col, 0.18), 0.7, O(0.55));
}

// ================================================================================================ Tankstelle
const BRAND = ['#1f5f9a', '#c0392b', '#2e7d4f'];
/** Zapfsäule (0,9 m breit, 1,9 m hoch) mit Anzeige, Zapfpistolen an der Seite, Schläuchen */
function pump(c, X, Z, col, on) {
  const Y = c.ground(X, Z);
  c.foot('Zapfsäule', X, Y, Z);
  shadowBox(c, X - 0.45, X + 0.45, Z, Z + 0.5, 1.9, Y, 0.35);
  let s = solid(c, X - 0.45, X + 0.45, Y, Y + 1.9, Z, Z + 0.5, '#e8eaec', { snow: true, face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0, h - 0.32, w, h), c.air(col, ZZ, 0.8)) + P(F.q(0, 0, w, 0.18), c.air('#3a3d44', ZZ, 0.8));
    t += P(F.q(0.14, 1.12, w - 0.14, 1.5), on ? '#0e1a16' : c.air('#1a2024', ZZ, 0.8));
    t += P(F.q(0.2, 1.36, w - 0.2, 1.44), on ? '#8af0b0' : c.air('#4a7a5a', ZZ, 0.8)) + P(F.q(0.2, 1.2, w * 0.6, 1.28), on ? '#8af0b0' : c.air('#4a7a5a', ZZ, 0.8));
    let k = '';
    for (let i = 0; i < 3; i++) k += F.q(0.18 + i * 0.2, 0.82, 0.32 + i * 0.2, 0.98);
    t += P(k, c.air(['#2e7d4f'][0], ZZ, 0.8));
    return t;
  } });
  // Zapfpistolen in den Halterungen an beiden Seiten
  for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) s += rq(c, X + sd * 0.47 - 0.05 + sd * 0.04, Y + 0.95 + i * 0.28, X + sd * 0.47 + 0.05 + sd * 0.04, Y + 1.13 + i * 0.28, Z + 0.15, c.air(['#2a2c30', '#e8c23a', '#2e7d4f'][(i + (sd > 0 ? 1 : 0)) % 3], Z, 0.7));
  if (on) { const q = c.p(X, Y + 1.31, Z); hook(c, { t: 'led', x: q[0], y: q[1], r: c.sx(0.4, Z), col: '#8af0b0' }); }
  return s;
}
/**
 * Preismast an der Einfahrt: Marke oben, drei Preise mit Ziffern (nachts leuchtend). Höhe h (m): bis 6,2 m wird nur
 * der Stiel kürzer, darunter auch der Kasten (kleinere Preistafel, wie an engen Einfahrten).
 */
function pricePylon(c, X, Z, r, brand, h = 6.6) {
  const k = clamp((h - 1.0) / 4.4, 0.6, 1), Y = c.ground(X, Z), on = lit(c), w = 1.9 * k, pole = h - 4.4 * k;
  c.foot('Preismast', X, Y, Z);
  shadowBox(c, X - w / 2, X + w / 2, Z, Z + 0.45, h, Y, 0.4);
  const base = r.range(1.62, 1.98);
  const rows = [['SUPER', base], ['SUPER E10', base - 0.06], ['DIESEL', base - r.range(0.04, 0.14)]];
  let s = solid(c, X - 0.18, X + 0.18, Y, Y + pole, Z + 0.1, Z + 0.35, '#7a7e84', { snow: true });
  s += solid(c, X - w / 2, X + w / 2, Y + pole, Y + h, Z, Z + 0.45, '#2a2e36', { snow: true, light: false, face: (nm, F, fw, fh, nv, ZZ) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0.08 * k, fh - 0.95 * k, fw - 0.08 * k, fh - 0.08 * k), on ? '#f4f2ec' : c.air('#f4f2ec', ZZ, 0.7)) + P(F.q(0.08 * k, fh - 1.0 * k, fw - 0.08 * k, fh - 0.9 * k), c.air(brand, ZZ, 0.7));
    for (let i = 0; i < 3; i++) t += P(F.q(0.1 * k, (0.25 + i * 1.05) * k, fw - 0.1 * k, (1.15 + i * 1.05) * k), on ? '#0c0e12' : c.air('#14161a', ZZ, 0.8));
    return t;
  } });
  const ZZ = Z - 0.01;
  s += textAt(c, X, Y + h - 0.65 * k, ZZ, 0.3 * k, 'WIBOTANK', on ? brand : c.air(brand, Z, 0.7), { weight: 800 });
  rows.forEach(([lab, pr], i) => {
    const yb = Y + pole + (0.25 + (2 - i) * 1.05) * k;
    s += textAt(c, X - w / 2 + 0.16 * k, yb + 0.62 * k, ZZ, 0.2 * k, lab, on ? '#f4f2ec' : c.air('#e8e4dc', Z, 0.7), { anchor: 'start', weight: 700 });
    s += textAt(c, X + w / 2 - 0.14 * k, yb + 0.16 * k, ZZ, 0.52 * k, pr.toFixed(2).replace('.', ','), on ? '#ffcf4a' : c.air('#f2c230', Z, 0.6), { anchor: 'end', weight: 800 });
  });
  if (on) { const q = c.p(X, Y + h - 0.5 * k, Z); s = glow({ ...c, L: 3 }, q[0], q[1], c.sx(2.4 * k, Z), '#fff4e0', '#ffffff', 0.5) + s; hook(c, { t: 'led', x: q[0], y: c.p(X, Y + pole + 1.2 * k, Z)[1], r: c.sx(0.8 * k, Z), col: '#ffcf4a' }); }
  return s;
}
/** Tankstelle: Dach auf Stützen über zwei Zapfinseln, Autos an den Säulen, eine Kundin tankt, Shop mit Glasfront, Preismast */
function fuelItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, sd = r.sign(), on = lit(c), brand = r.pick(BRAND);
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), Zb = Z0 + 22, hw = halfW(c, Zb, 1.3) + 4;
  let ground = slab(c, X - hw, X + hw, za, Z0 + 18, c.air(c.shade(T.snow ? '#e4e8ec' : '#a8a6a0', [0, 1, 0]), Z0, 0.85), 4);
  // Beton der Tankstelle (material.js) mit Öl- und Reifenflecken an den Zapfinseln
  if (!T.snow) ground += groundTex(c, 'beton', za, Z0 + 18, 0.003, { x: X, half: hw }) + stains(c, r.fork('oel'), Math.max(za, Z0 - 6), Z0 + 4, 0.003, { k: 6, x: X, xr: 8, r0: 0.4, r1: 1.2, light: 0, dark: 1.5 });
  // Zapfinseln (längs x) mit Bordstein, Säulen in der Mitte
  const zi = Z0 + 0.6, isl = [[X - 7, X - 1.8], [X + 1.8, X + 7]];
  for (const [a, b] of isl) items.push({ z: zi, f: () => { c.foot('Insel', (a + b) / 2, 0, zi); return solid(c, a, b, 0, 0.16, zi, zi + 1.3, '#c8c4bc', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0, 0, w, 0.16), c.air('#e8c23a', zi, 0.8), O(0.8)) : '') }) + pump(c, (a + b) / 2, zi + 0.4, brand, on) + rq(c, b - 0.5, 0, b - 0.3, 1.0, zi + 0.2, c.air('#5a5e66', zi, 0.8)); } });
  const g0 = c.ground;
  c.ground = (x, z) => (z > zi && z <= zi + 1.3 && isl.some(([a, b]) => x >= a && x <= b) ? 0.16 : g0(x, z));
  // Dachstützen auf den Inseln
  const Hr = 5.1;
  for (const [a, b] of isl) for (const xc of [a + 0.6]) items.push({ z: zi + 0.65, f: () => { c.foot('Stütze', xc, 0.16, zi + 0.65); c.shadowOn(castPole(c, xc, zi + 0.65, Hr, 0.4)); return cylV(c, xc, zi + 0.65, 0.16, Hr, 0.2, '#e2e4e6'); } });
  // Dach: Unterseite (mit Leuchten), Blende vorn mit Markenband
  const rx0 = X - 9.5, rx1 = X + 9.5, rz0 = Z0 - 2.6, rz1 = Z0 + 5.8;
  items.push({ z: rz0 - 0.05, f: () => {
    shadowBox(c, rx0, rx1, rz0, rz1, Hr + 0.9, 0, 0.25);
    let s = '';
    if (c.camY < Hr) {
      s += quad(c, [[rx0, Hr, rz0], [rx1, Hr, rz0], [rx1, Hr, rz1], [rx0, Hr, rz1]], on ? '#e8ecef' : c.air(c.shade('#c8ccd0', [0, -1, 0]), Z0, 0.85));
      let lm = '';
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const lx = X - 6.6 + i * 4.4, lz = Z0 - 0.6 + j * 3.6; lm += dq([c.p(lx - 0.9, Hr - 0.01, lz - 0.3), c.p(lx + 0.9, Hr - 0.01, lz - 0.3), c.p(lx + 0.9, Hr - 0.01, lz + 0.3), c.p(lx - 0.9, Hr - 0.01, lz + 0.3)]); }
      s += P(lm, on ? '#ffffff' : c.air('#e8ecef', Z0, 0.8));
      if (on) for (let i = 0; i < 4; i++) s += downLight(c, X - 6.6 + i * 4.4, Hr - 0.02, Z0 + 1.2, 1.6);
    }
    s += solid(c, rx0, rx1, Hr, Hr + 0.95, rz0, rz1, '#f2f2ee', { snow: true, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0, 0.1, w, 0.28), c.air(brand, ZZ, 0.8)) + P(F.q(0, 0.32, w, 0.4), c.air('#e8c23a', ZZ, 0.8)) : nm === 'left' || nm === 'right' ? P(F.q(0, 0.1, w, 0.28), c.air(brand, ZZ, 0.8)) : '') });
    s += textAt(c, X, Hr + 0.52, rz0 - 0.01, 0.4, 'WIBOTANK', on ? brand : c.air(brand, Z0, 0.8), { weight: 800, ls: 2 });
    return s;
  } });
  // Autos an den Säulen (hinter den Inseln), eine Kundin tankt (vor dem Auto, Schlauch zur Tankklappe)
  const cr = r.fork('autos'), CC = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', '#c9c3b4', '#40553f'];
  const zc = zi + 1.7;
  isl.forEach(([a, b], i) => {
    if (i === 1 && cr.chance(0.35)) return;
    const Xc = (a + b) / 2 + cr.range(-0.4, 0.4), dir = cr.sign(), col = cr.pick(CC), rr = cr.fork(`c${i}`);
    items.push({ z: zc, f: () => car(c, Xc, zc, dir, col, rr) });
    if (i === (sd > 0 ? 0 : 1)) {
      // Tankende Person am Heck, Schlauch von der Säule über die Hand zur Tankklappe
      const xf = dir > 0 ? Xc - 1.6 : Xc + 1.6, Xp = xf - dir * 0.55, Zp = zi + 1.45, pr = rr.fork('kunde'), hm = pr.range(1.66, 1.82);
      const hand = [dir * 13, 66];
      items.push({ z: Zp, f: () => {
        let s = standing(c, Xp, Zp, pr, { hm, dir, hands: [[-dir * 11, 47], hand], back: false });
        const hp = handAt(c, Xp, Zp, hm, hand, 1), fp = c.p(xf, 0.82, zc - 0.02), pp = c.p((a + b) / 2 + 0.47 * (dir > 0 ? 1 : -1), 1.0, zi + 0.55);
        s += Ln(`M${n(pp[0])} ${n(pp[1])}Q${n((pp[0] + hp[0]) / 2)} ${n(Math.max(pp[1], hp[1]) + c.sx(0.5, Zp))} ${n(hp[0])} ${n(hp[1])}`, '#1a1a1e', Math.max(0.6, c.sx(0.035, Zp)));
        s += Ln(`M${n(hp[0])} ${n(hp[1])}L${n(fp[0])} ${n(fp[1])}`, '#2a2c30', Math.max(0.8, c.sx(0.05, Zp)), ' stroke-linecap="round"');
        return s;
      } });
    }
  });
  // Shop mit Glasfront hinter dem Dach
  const xs0 = X + sd * 2 - 8, xs1 = X + sd * 2 + 8, zs = Z0 + 11;
  items.push({ z: zs, f: () => {
    c.foot('Shop', (xs0 + xs1) / 2, 0, zs);
    shadowBox(c, xs0, xs1, zs, zs + 9, 4.2, 0, 0.4);
    let s = solid(c, xs0, xs1, 0, 4.2, zs, zs + 9, '#e6e4de', { snow: true, face: (nm, F, w, h, nv, ZZ) => {
      if (nm !== 'front') return '';
      const gl = on ? '#ffe2a6' : c.air(mix('#2a3550', T.sky[2] ?? '#9ab', 0.35), ZZ, 0.8);
      let t = P(F.q(0.6, 0.15, w - 0.6, 2.9), gl);
      // Regale innen (Farbstreifen), Pfosten der Glasfront
      let sh2 = '';
      for (let i = 0; i < 4; i++) sh2 += F.q(1.4 + i * 3.4, 0.4, 3.6 + i * 3.4, 1.9);
      t += P(sh2, c.air(on ? '#c89a58' : '#3a4048', ZZ, 0.8), O(0.55));
      let mu = '';
      for (let x = 0.6; x <= w - 0.5; x += 2.45) mu += F.q(x - 0.05, 0.15, x + 0.05, 2.9);
      t += P(mu, c.air('#3a3d44', ZZ, 0.8)) + P(F.q(0, 3.1, w, 4.2), c.air(brand, ZZ, 0.8)) + P(F.q(0, 3.0, w, 3.1), c.air('#e8c23a', ZZ, 0.8));
      return t;
    } });
    s += textAt(c, (xs0 + xs1) / 2, 3.35, zs - 0.01, 0.62, 'SHOP · BISTRO', '#f4f2ec', { weight: 800, ls: 1 });
    s += door(c, (xs0 + xs1) / 2 + 3.5, 0, zs - 0.02, 1.8, { h: 2.4, lit: true });
    return s;
  } });
  // Preismast vorn an der Einfahrt, Mülleimer und Luftsäule
  // Der Mast steht ganz im Bild: bei enger Bildwahl oder tiefer Kamera wird er kürzer (erst der Stiel, dann auch die
  // Preistafel); er bleibt vor dem Tankstellendach, damit ihn das Dach nicht verdeckt
  const top = c.H * 0.04, Zm = Z0 - 4.2;
  const hm = clamp(c.camY + ((c.hz - top) * Zm) / c.f, 3.6, 6.6), Xm = X - sd * Math.min(10.5, halfW(c, Zm, 1) * 0.82 - 1);
  items.push({ z: Zm, f: () => pricePylon(c, Xm, Zm, r.fork('preise'), brand, hm) });
  items.push({ z: zi + 0.3, f: () => { const xb = X + 7.6; c.foot('Eimer', xb, 0, zi + 0.3); return cylV(c, xb, zi + 0.3, 0, 0.9, 0.25, '#4a5058'); } });
  // Kundschaft zum Shop
  const kr = r.fork('kunden');
  for (let i = 0; i < 2; i++) { const Xi = (xs0 + xs1) / 2 + kr.range(-4, 4), Zi = zs - kr.range(1.2, 3), rr = kr.fork(`k${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: rr.chance(0.6), dir: rr.sign(), pose: rr.pick(['gehen', 'handy2', 'haengen']), walk: true }) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Ladepark
/** Ladesäule (0,5 × 1,7 m): Gehäuse, Bildschirm, Lichtring, Kabel am Haken */
function charger(c, X, Z, col, on, busy) {
  const Y = c.ground(X, Z);
  c.foot('Ladesäule', X, Y, Z);
  shadowBox(c, X - 0.28, X + 0.28, Z, Z + 0.35, 1.7, Y, 0.35);
  let s = solid(c, X - 0.28, X + 0.28, Y, Y + 1.7, Z, Z + 0.35, '#eef0f0', { snow: true, face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0, 0, w, 0.12), c.air('#3a3d44', ZZ, 0.8)) + P(F.q(0, h - 0.22, w, h), c.air(col, ZZ, 0.8));
    t += P(F.q(0.08, 1.05, w - 0.08, 1.4), on ? '#7ad0ff' : c.air('#1e3a4e', ZZ, 0.8));
    t += P(F.q(0.06, 0.55, w - 0.06, 0.62), busy ? '#3fe08a' : on ? '#7ad0ff' : c.air('#4aa0c8', ZZ, 0.8));
    return t;
  } });
  if (on) { const q = c.p(X, Y + 1.22, Z); s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(0.9, Z), '#7ad0ff', '#e8f6ff', 0.6); hook(c, { t: 'led', x: q[0], y: c.p(X, Y + 0.58, Z)[1], r: c.sx(0.3, Z), col: busy ? '#3fe08a' : '#7ad0ff' }); }
  return s;
}
/** Ladepark mit Solardach: Autos parken längs unter dem Dach, Säulen dazwischen, Kabel gesteckt, ein Fahrer steckt ein */
function chargeItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, on = lit(c), col = r.pick(['#2e8a5a', '#1f6f8b', '#3a6ab0']);
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Z0 + 20, 1.3) + 4;
  let ground = flat(c, [[X - hw, za], [X + hw, za], [X + hw, Z0 + 16], [X - hw, Z0 + 16]], 0.004, c.air(c.shade(T.snow ? '#e0e4e8' : '#55585e', [0, 1, 0]), Z0, 0.85));
  if (!T.snow) ground += groundTex(c, 'asphalt', za, Z0 + 16, 0.005, { x: X, half: hw }) + stains(c, r.fork('oel'), za, Z0 + 14, 0.005, { k: 5, x: X, xr: hw * 0.7, r0: 0.4, r1: 1.4, light: 0.5 });
  const k = 4, bw = 5.6, x0 = X - (k * bw) / 2, zc = Z0 + 0.6;
  // Stellflächen grün markiert, Trennlinien
  let bays = '', lines = '';
  for (let i = 0; i < k; i++) bays += dq([c.p(x0 + i * bw + 0.15, 0.008, zc - 0.5), c.p(x0 + (i + 1) * bw - 0.15, 0.008, zc - 0.5), c.p(x0 + (i + 1) * bw - 0.15, 0.008, zc + 2.4), c.p(x0 + i * bw + 0.15, 0.008, zc + 2.4)]);
  for (let i = 0; i <= k; i++) lines += dq([c.p(x0 + i * bw - 0.06, 0.01, zc - 0.6), c.p(x0 + i * bw + 0.06, 0.01, zc - 0.6), c.p(x0 + i * bw + 0.06, 0.01, zc + 2.5), c.p(x0 + i * bw - 0.06, 0.01, zc + 2.5)]);
  if (!T.snow) ground += P(bays, c.air('#3f8a5a', Z0, 0.85), O(0.75));
  ground += P(lines, c.air('#ecebe4', Z0, 0.85), O(0.85));
  // Solardach auf Stützen (hinten höher): Unterseite mit Trägern und Lichtleiste, Module oben
  const Hf = 4.0, Hb = 4.6, rz0 = zc - 1.4, rz1 = zc + 4.6, rx0 = x0 - 0.6, rx1 = x0 + k * bw + 0.6;
  for (let i = 0; i <= k; i += 2) { const xp = x0 + i * bw; items.push({ z: rz1 - 0.6, f: () => { c.foot('Stütze', xp, 0, rz1 - 0.6); c.shadowOn(castPole(c, xp, rz1 - 0.6, Hb, 0.3)); return solid(c, xp - 0.14, xp + 0.14, 0, Hb - 0.05, rz1 - 0.75, rz1 - 0.45, '#5a6068', { snow: false }); } }); }
  items.push({ z: rz0 - 0.02, f: () => {
    c.shadowOn(P(dq([[rx0, rz0], [rx1, rz0], [rx1, rz1], [rx0, rz1]].map(([x, z]) => c.p(x + c.shadowV[0] * 3.3, 0, Math.max(1, z + c.shadowV[1] * 3.3)))), c.shCol));
    let s = '';
    const yAt = (z) => Hf + ((Hb - Hf) * (z - rz0)) / (rz1 - rz0);
    if (c.camY < Hf) {
      s += quad(c, [[rx0, Hf, rz0], [rx1, Hf, rz0], [rx1, Hb, rz1], [rx0, Hb, rz1]], c.air(c.shade('#9aa2aa', [0, -1, 0]), Z0, 0.85));
      let bm = '';
      for (let x = rx0 + 1.4; x < rx1; x += 2.8) bm += dq([c.p(x - 0.06, Hf - 0.01, rz0), c.p(x + 0.06, Hf - 0.01, rz0), c.p(x + 0.06, Hb - 0.01, rz1), c.p(x - 0.06, Hb - 0.01, rz1)]);
      s += P(bm, c.air('#5a6068', Z0, 0.85));
      if (on) { s += quad(c, [[rx0 + 0.4, Hf - 0.02, rz0 + 0.5], [rx1 - 0.4, Hf - 0.02, rz0 + 0.5], [rx1 - 0.4, yAt(rz0 + 0.7) - 0.02, rz0 + 0.7], [rx0 + 0.4, yAt(rz0 + 0.7) - 0.02, rz0 + 0.7]], '#f4fbff'); for (let i = 0; i < k; i++) s += downLight(c, x0 + (i + 0.5) * bw, Hf, rz0 + 0.6, 1.6); }
    } else {
      // Module von oben: dunkelblau mit Zellraster und Himmelsglanz
      s += quad(c, [[rx0, Hf, rz0], [rx1, Hf, rz0], [rx1, Hb, rz1], [rx0, Hb, rz1]], c.air(T.snow ? '#eef2f6' : '#1e2c48', Z0, 0.8));
      if (!T.snow) { let gr = ''; for (let x = rx0 + 1.1; x < rx1; x += 1.1) gr += seg(c, [x, Hf + 0.01, rz0], [x, Hb + 0.01, rz1]); for (let j = 1; j < 4; j++) { const z = rz0 + ((rz1 - rz0) * j) / 4; gr += seg(c, [rx0, yAt(z) + 0.01, z], [rx1, yAt(z) + 0.01, z]); } s += Ln(gr, c.air('#8aa0c0', Z0, 0.8), 0.6, O(0.5)); }
    }
    s += solid(c, rx0, rx1, Hf - 0.22, Hf + 0.06, rz0 - 0.05, rz0 + 0.15, '#e8eaec', { snow: true, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0, 0, w, 0.08), c.air(col, ZZ, 0.8)) : '') });
    s += textAt(c, x0 + 1.6, Hf - 0.16, rz0 - 0.06, 0.18, 'LADEPARK', c.air('#2a2c30', Z0, 0.8), { weight: 800, ls: 1 });
    return s;
  } });
  // Autos parken längs (Seitenansicht) in den Buchten, Säulen in den Lücken davor, Kabel zur Ladeklappe vorn
  const cr = r.fork('autos'), CC = ['#e8e8e4', '#2f5d8a', '#3a3a40', '#9aa2ac', '#8c2f2f', '#d8d0c0', '#1f4f5a'];
  const busy = [];
  for (let i = 0; i < k; i++) {
    const Xc = x0 + (i + 0.5) * bw + 0.25, dir = 1, full = i === 0 || cr.chance(0.7), rr = cr.fork(`c${i}`), cc = cr.pick(CC);
    busy.push(full);
    if (full) items.push({ z: zc + 0.5, f: () => car(c, Xc, zc + 0.5, dir, cc, rr) });
  }
  for (let i = 0; i <= k; i++) {
    const xs = x0 + i * bw, b = busy[i] ?? false, zs = zc - 0.4;
    items.push({ z: zs, f: () => {
      let s = charger(c, xs, zs, col, on, b);
      if (b) { const a = c.p(xs + 0.3, 1.15, zs + 0.1), e = c.p(xs + 2.3, 0.85, zc + 0.48), m = c.p(xs + 1.2, 0.2, zs + 0.2); s += Ln(`M${n(a[0])} ${n(a[1])}Q${n(m[0])} ${n(m[1])} ${n(e[0])} ${n(e[1])}`, '#16171a', Math.max(0.7, c.sx(0.04, zs))); }
      return s;
    } });
  }
  // Fahrerin steckt ein (an der freien Bucht), ein Fahrer wartet mit Telefon, Hinweisschild
  const fr = r.fork('fahrer'), fi = busy.findIndex((b) => !b);
  const iF = fi >= 0 ? fi : k - 1, xP = x0 + iF * bw + 0.6;
  items.push({ z: zc - 1.2, f: () => standing(c, xP, zc - 1.2, fr.fork('a'), { dir: -1, hands: [[-14, 64], [10, 47]], kind: 'jacke' }) });
  items.push({ z: zc - 2.4, f: () => standing(c, X + fr.range(-3, 3), zc - 2.4, fr.fork('b'), { dir: fr.sign(), pose: 'handy2' }) });
  // große Säule am Bildrand vorn (Gruppe stellt sich auf die andere Seite)
  const es = r.sign(), zE = za + 1.6, xE = es * halfW(c, zE, 1) * 0.8;
  c.edgeProp = es;
  items.push({ z: zE, f: () => charger(c, xE, zE, col, on, false) });
  const xsn = rx1 + 1.6;
  items.push({ z: zc, f: () => {
    c.foot('Schild', xsn, 0, zc);
    c.shadowOn(castPole(c, xsn, zc, 2.6, 0.08));
    let s = rq(c, xsn - 0.04, 0, xsn + 0.04, 2.6, zc, c.air('#8a9098', zc, 0.8)) + rq(c, xsn - 0.4, 1.9, xsn + 0.4, 2.6, zc - 0.01, c.air('#1f5f9a', zc, 0.8)) + rq(c, xsn - 0.4, 1.5, xsn + 0.4, 1.86, zc - 0.01, c.air('#f4f2ec', zc, 0.8));
    s += textAt(c, xsn, 2.1, zc - 0.02, 0.42, 'P', '#ffffff', { weight: 800 }) + textAt(c, xsn, 1.6, zc - 0.02, 0.13, 'NUR LADEN', c.air('#2a2c30', zc, 0.8), { weight: 800 });
    return s;
  } });
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Haus mit Verkaufsschild
const HOUSE = ['#e8dcc4', '#d8c8a8', '#e4e0d4', '#c8b49a', '#dcd4c8', '#b8c4c0'];
/**
 * Einfamilienhaus traufständig: Wände, Satteldach (vordere Dachfläche, Giebel seitlich), Gauben, Schornstein, Fenster mit
 * Läden, Haustür mit Vordach; Fußpunkt Mitte vorn (X, Z), Breite w, Tiefe d
 */
export function house(c, X, Z, w, d, r, o = {}) {
  const T = c.T, wall = o.wall ?? r.pick(HOUSE), roof = o.roof ?? r.pick(['#8a3a2a', '#5a3a32', '#4a4e56', '#7a4a3a']);
  const x0 = X - w / 2, x1 = X + w / 2, z1 = Z + d, hw = o.h ?? 5.6, ridge = hw + d * 0.42, ov = 0.45;
  c.foot('Haus', X, 0, Z);
  shadowBox(c, x0, x1, Z, z1, ridge * 0.8, 0, 0.45);
  const wr = r.fork('fenster');
  let s = solid(c, x0, x1, 0, hw, Z, z1, wall, { snow: true, top: wall, face: (nm, F, fw, fh, nv, ZZ) => {
    if (nm === 'top') return '';
    let t = P(F.q(0, 0, fw, 0.45), c.air(darken(wall, 0.25), ZZ, 0.9));
    const cols = nm === 'front' ? Math.max(3, Math.round(fw / 2.6)) : 2;
    let gl = '', on2 = '', fr = '', shut = '';
    for (let j = 0; j < 2; j++) for (let i = 0; i < cols; i++) {
      const cx = (fw * (i + 0.5)) / cols, b = j ? 3.4 : 0.95;
      if (nm === 'front' && j === 0 && i === Math.floor(cols / 2)) continue;
      const q = F.q(cx - 0.55, b, cx + 0.55, b + 1.35);
      fr += F.q(cx - 0.65, b - 0.1, cx + 0.65, b + 1.45);
      (wr() < (T.win ?? 0) ? (on2 += q) : (gl += q));
      if (nm === 'front') shut += F.q(cx - 1.0, b, cx - 0.68, b + 1.35) + F.q(cx + 0.68, b, cx + 1.0, b + 1.35);
    }
    t += P(fr, c.air('#f4f2ec', ZZ, 0.85)) + P(gl, c.air(T.night ? '#1a2240' : mix(T.sky[2] ?? '#9ab', '#2a3550', 0.5), ZZ, 0.85)) + P(on2, c.air('#ffcf7a', ZZ, 0.4));
    if (shut) t += P(shut, c.air(o.shutter ?? '#3f5a4a', ZZ, 0.85));
    return t;
  } });
  // Giebeldreiecke an den sichtbaren Seiten
  const zm = Z + d / 2;
  for (const [xx, nm] of [[x0, -1], [x1, 1]]) if ((nm < 0 && c.camX < x0) || (nm > 0 && c.camX > x1)) s += quad(c, [[xx, hw, Z], [xx, hw, z1], [xx, ridge, zm], [xx, ridge, zm]], c.air(c.shade(wall, [nm, 0, 0]), zm, 0.9));
  // Dachflächen: hintere nur von oben, vordere immer; Ziegelreihen
  const rf = (nv) => c.air(c.shade(T.snow ? '#eef2f6' : roof, nv), Z, 0.9);
  if (c.camY > ridge) s += quad(c, [[x0 - ov, ridge, zm], [x1 + ov, ridge, zm], [x1 + ov, hw - 0.3, z1 + ov], [x0 - ov, hw - 0.3, z1 + ov]], rf([0, 0.8, 0.6]));
  const front = [[x0 - ov, hw - 0.3, Z - ov], [x1 + ov, hw - 0.3, Z - ov], [x1 + ov, ridge, zm], [x0 - ov, ridge, zm]];
  s += quad(c, front, rf([0, 0.75, -0.65]));
  if (!T.snow && c.sx(0.4, Z) > 2.2) { let tl = ''; for (let t2 = 0.12; t2 < 1; t2 += 0.11) { const y = hw - 0.3 + (ridge - hw + 0.3) * t2, z = Z - ov + (zm - Z + ov) * t2; tl += seg(c, [x0 - ov, y, z], [x1 + ov, y, z]); } s += Ln(tl, darken(rf([0, 0.75, -0.65]), 0.25), Math.max(0.5, c.sx(0.03, Z)), O(0.6)); }
  // Gaube und Schornstein
  const gx = X + r.range(-w * 0.2, w * 0.2), gt = 0.45, gz = Z - ov + (zm - Z + ov) * gt, gy = hw - 0.3 + (ridge - hw + 0.3) * gt;
  s += solid(c, gx - 0.9, gx + 0.9, gy - 0.2, gy + 1.5, gz, gz + 1.2, wall, { snow: true, top: roof, face: (nm, F, fw, fh, nv, ZZ) => (nm === 'front' ? P(F.q(0.35, 0.25, fw - 0.35, fh - 0.3), c.air(T.night && wr() < 0.6 ? '#ffcf7a' : mix(T.sky[2] ?? '#9ab', '#2a3550', 0.5), ZZ, 0.8)) : '') });
  s += quad(c, [[gx - 1.05, gy + 1.5, gz - 0.15], [gx + 1.05, gy + 1.5, gz - 0.15], [gx + 1.05, gy + 1.8, gz + 1.2], [gx - 1.05, gy + 1.8, gz + 1.2]], rf([0, 0.9, -0.4]));
  const cx2 = x1 - w * 0.22;
  s += solid(c, cx2 - 0.35, cx2 + 0.35, ridge - 1.2, ridge + 0.9, zm + 0.2, zm + 0.9, '#8a5a48', { snow: true });
  // Haustür mit Vordach und Stufe
  s += solid(c, X - 0.9, X + 0.9, 0, 0.18, Z - 0.6, Z, '#b8b4ac', { snow: true });
  s += door(c, X, 0.18, Z - 0.01, 1.05, { glass: false, col: o.door ?? '#5a3a2a', h: 2.15 });
  s += solid(c, X - 1.1, X + 1.1, 2.55, 2.7, Z - 0.9, Z, '#5a5e66', { snow: true });
  if (lit(c)) { const q = c.p(X + 0.8, 2.3, Z - 0.05); s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(1.2, Z), '#ffd890', '#fff8e0', 0.8); }
  return s;
}
/** Verkaufsschild am Pfosten im Vorgarten (erfundener Makler) */
function saleSign(c, X, Z, r, name) {
  const Y = c.ground(X, Z);
  c.foot('Schild', X, Y, Z);
  c.shadowOn(castPole(c, X, Z, 2.4, 0.1, Y) + contact(c, X, Y, Z, 0.5, 0.4, 0.3));
  let s = cylV(c, X - 0.5, Z, Y, Y + 2.4, 0.05, '#e8e4dc') + cylV(c, X + 0.5, Z, Y, Y + 2.4, 0.05, '#e8e4dc');
  s += solid(c, X - 0.62, X + 0.62, Y + 1.35, Y + 2.25, Z - 0.03, Z + 0.02, '#f4f2ec', { snow: true, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0, h - 0.3, w, h), c.air('#b8202a', ZZ, 0.8)) + P(F.q(0, 0, w, 0.16), c.air('#1f3a5a', ZZ, 0.8)) : '') });
  s += textAt(c, X, Y + 2.03, Z - 0.04, 0.15, 'ZU VERKAUFEN', '#ffffff', { weight: 800 });
  s += textAt(c, X, Y + 1.74, Z - 0.04, 0.1, name, c.air('#1f3a5a', Z, 0.7), { weight: 800 });
  s += textAt(c, X, Y + 1.55, Z - 0.04, 0.07, 'Besichtigung nach Absprache', c.air('#2a2c30', Z, 0.7), { weight: 600 });
  return s;
}
/** Holzzaun (Staketen) vor dem Vorgarten, x0…x1 bei Tiefe Z, mit Lücke fürs Gartentor */
function picket(c, x0, x1, Z, gap, col = '#f0ece2') {
  let d = '';
  const cc = c.air(c.shade(col, [0, 0, -1]), Z, 0.85);
  for (let x = x0; x <= x1; x += 0.16) { if (gap && x > gap[0] && x < gap[1]) continue; d += rqd(c, x, 0, x + 0.08, 0.95, Z); }
  for (const [a, b] of gap ? [[x0, gap[0]], [gap[1], x1]] : [[x0, x1]]) d += rqd(c, a, 0.25, b, 0.32, Z - 0.02) + rqd(c, a, 0.7, b, 0.77, Z - 0.02);
  c.foot('Zaun', x0, 0, Z);
  c.shadowOn(castBox(c, x0, x1, Z, Z + 0.05, 0.95, 0));
  return P(d, cc);
}
/** Hecke (Quader mit Blattstruktur) */
function hedge(c, x0, x1, Z, h, r) {
  c.foot('Hecke', (x0 + x1) / 2, 0, Z);
  shadowBox(c, x0, x1, Z, Z + 0.8, h, 0, 0.35);
  const col = c.T.snow ? '#dde4ea' : '#3f6a3a';
  let s = solid(c, x0, x1, 0, h, Z, Z + 0.8, col, { snow: true, top: c.T.snow ? '#f0f4f7' : '#4f7a42' });
  if (!c.T.snow && c.sx(0.2, Z) > 1.5) { let d = ''; for (let i = 0; i < (x1 - x0) * 6; i++) { const q = c.p(x0 + r() * (x1 - x0), r() * h, Z - 0.01); d += `M${n(q[0])} ${n(q[1])}m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0`; } s += P(d, c.air('#5a8a4a', Z, 0.8), O(0.7)); }
  return s;
}
/** Haus mit Verkaufsschild: Einfamilienhaus mit Vorgarten, Schild am Zaun, Maklerin zeigt einem Paar das Haus */
function saleItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, sd = r.sign();
  const zf = Z0 - 5.5, za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Z0 + 10, 1.3) + 4;
  // Rasen im Vorgarten, Weg zur Tür, Gehweg, Straße vorn
  let ground = flat(c, [[X - hw, zf], [X + hw, zf], [X + hw, Z0 + 14], [X - hw, Z0 + 14]], 0.004, c.air(c.shade(T.snow ? '#eef2f6' : '#6a8a4a', [0, 1, 0]), Z0, 0.85));
  ground += flat(c, [[X - 0.7, zf], [X + 0.7, zf], [X + 0.7, Z0], [X - 0.7, Z0]], 0.006, c.air(c.shade(T.snow ? '#e4e8ec' : '#c8c0b0', [0, 1, 0]), Z0, 0.85));
  ground += slab(c, X - hw, X + hw, zf - 2.6, zf, c.air(c.shade(T.snow ? '#e4e8ec' : '#b8b4ac', [0, 1, 0]), Z0, 0.85), 1.6, 0.006);
  if (za < zf - 2.6) ground += flat(c, [[X - hw, za], [X + hw, za], [X + hw, zf - 2.6], [X - hw, zf - 2.6]], 0.004, c.air(c.shade(T.snow ? '#d8dde2' : '#4a4c50', [0, 1, 0]), Z0, 0.85));
  const hr = r.fork('haus');
  items.push({ z: Z0, f: () => house(c, X, Z0, 11, 9, hr) });
  // Nachbarhäuser
  for (const s2 of [-1, 1]) { const Xn = X + s2 * hr.range(16, 19), rr = hr.fork(`n${s2}`); items.push({ z: Z0 + 3, f: () => house(c, Xn, Z0 + 3, rr.range(9, 11), 9, rr) }); }
  items.push({ z: zf + 0.1, f: () => picket(c, X - 7, X + 7, zf + 0.1, [X - 0.75, X + 0.75]) });
  for (const s2 of [-1, 1]) items.push({ z: Z0 - 1.2, f: () => hedge(c, X + s2 * 5.2 - 1.2, X + s2 * 5.2 + 1.2, Z0 - 1.2, 1.2, r.fork(`he${s2}`)) });
  // Baum im Garten, Auto in der Einfahrt
  items.push({ z: Z0 - 2.5, f: () => realTree(c, X - sd * 6.5, Z0 - 2.5, r.fork('baum'), 7) });
  const name = r.pick(['IMMOBILIEN LINDNER', 'HAUS & HOF WIBORG', 'MAKLERBÜRO SEEFELD', 'WOHNWERT KANTEN']);
  items.push({ z: zf + 0.6, f: () => saleSign(c, X + sd * 3.2, zf + 0.6, r.fork('schild'), name) });
  if (zf - 1.6 > za + 3) items.push({ z: zf - 1.6, f: () => car(c, X - sd * 8.5, zf - 1.6, sd, r.pick(['#2f5d8a', '#e2e0d8', '#3a3a40', '#8c2f2f']), r.fork('auto')) });
  // Maklerin mit Mappe zeigt aufs Haus, Paar hört zu (auf dem Gartenweg bzw. Gehweg)
  const mr = r.fork('makler'), Zm = zf - 0.9;
  items.push({ z: Zm, f: () => standing(c, X + sd * 1.2, Zm, mr.fork('m'), { dir: -sd, coat: '#2a2e3a', kind: 'sakko', pose: 'zeigen', m: -sd }) });
  items.push({ z: Zm - 0.5, f: () => standing(c, X - sd * 0.2, Zm - 0.5, mr.fork('a'), { back: true, dir: sd, hands: [[-8, 52], [6, 60]] }) });
  items.push({ z: Zm - 0.7, f: () => standing(c, X - sd * 0.9, Zm - 0.7, mr.fork('b'), { back: true, dir: sd, pose: 'verschraenkt' }) });
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Fahnenreihe
// Provinzfahnen: eigene Farbpaare (keine Ähnlichkeit zu echten Landesfahnen) und immer mit Wappenscheibe am Mast
const FLAGS = [['#1f6f8b', '#f3ead3', '#1f6f8b'], ['#2a5a3a', '#f2efe6', '#2a5a3a'], ['#6a3a5a', '#efe3d0'], ['#35506a', '#d9b36a', '#35506a'], ['#7a4a2a', '#efe3d0', '#7a4a2a'], ['#3a6a6a', '#e6d7a8'], ['#5a2f5a', '#f2efe6']];
/** Fahnenreihe vor dem Regierungssitz: hohe Masten auf dem Vorplatz (Landesfahne in der Mitte, Fahnen der Provinzen), Ehrenwache, Besucher */
function flagItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, k = r.int(5, 7), dx = 4.2;
  const Zp = Z0 + 22, pp = { ...pl, X, Z: Zp, dims: { w: 46, h: 19, d: 24 } };
  items.push({ z: Zp, f: portal(c, p, pp, r.fork('bau'), { text: 'STAATSKANZLEI', emblem: '#1f6f8b' }) });
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Zp, 1.3) + 4;
  const ground = slab(c, X - hw, X + hw, za, Zp + 2, c.air(c.shade(T.snow ? '#e8ecf0' : '#c8c0b0', [0, 1, 0]), Z0, 0.85), 2.4);
  const ph = r.range(0, 1), fr = r.fork('fahnen');
  // Masten in zwei Gruppen links und rechts der Achse: die Inschrift über dem Eingang bleibt frei
  const gap = 12, kl = Math.floor(k / 2);
  for (let i = 0; i < k; i++) {
    const Xi = i < kl ? X - gap / 2 - (kl - 1 - i) * dx : X + gap / 2 + (i - kl) * dx, mid = i === kl - 1 || i === kl, cols = mid ? null : fr.pick(FLAGS);
    items.push({ z: Z0, f: () => flagPole(c, Xi, Z0, 9, cols, { up: true, wibo: mid || i % 3 === 1, fw: 3.0, ph: ph + i * 0.17, vert: !mid && fr.chance(0.3) }) });
  }
  // Fundamentstreifen der Masten, Ehrenwache an der Treppe, Besucher mit Kamera
  for (const [a, b] of [[X - gap / 2 - (kl - 1) * dx - 1, X - gap / 2 + 1], [X + gap / 2 - 1, X + gap / 2 + (k - kl - 1) * dx + 1]]) items.push({ z: Z0 - 0.4, f: () => solid(c, a, b, 0, 0.12, Z0 - 0.4, Z0 + 0.4, '#a8a29a', { snow: true }) });
  const gr = r.fork('wache');
  for (const s2 of [-1, 1]) { const Xg = pp.X + s2 * 6.5, Zg = Zp - 1.6, rr = gr.fork(`w${s2}`); items.push({ z: Zg, f: () => standing(c, Xg, Zg, rr, { coat: '#1e2a3a', pants: '#1e2a3a', cap: '#1e2a3a', hm: 1.82, pose: 'haengen' }) }); }
  const vr = r.fork('besuch');
  for (let i = 0; i < 4; i++) { const Xi = X + vr.range(-10, 10), Zi = Z0 - vr.range(2, 5), rr = vr.fork(`b${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: true, dir: rr.sign(), pose: i === 0 ? 'foto' : rr.pick(['zeigen', 'haengen', 'handy']) }) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Waage vor dem Gericht
/** Bronzene Waage auf Steinsockel: Säule, geneigter Balken mit Ketten und Schalen, Knauf; tilt in Grad */
function scaleStatue(c, X, Z, tilt, r) {
  const Y = c.ground(X, Z), stone = '#c8c0b0', bronze = '#8a6a3a';
  c.foot('Sockel', X, Y, Z);
  shadowBox(c, X - 1.4, X + 1.4, Z, Z + 2.8, 7.4, Y, 0.45);
  let s = solid(c, X - 1.4, X + 1.4, Y, Y + 0.35, Z - 0.2, Z + 3.0, darken(stone, 0.08), { snow: true });
  s += solid(c, X - 1.15, X + 1.15, Y + 0.35, Y + 1.9, Z, Z + 2.8, stone, { snow: true, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0.12, h - 0.22, w - 0.12, h - 0.12), c.air(darken(stone, 0.15), ZZ, 0.8)) : '') });
  s += textAt(c, X, Y + 1.05, Z - 0.01, 0.2, 'GERECHTIGKEIT', c.air('#5a5040', Z, 0.7), { weight: 700, ls: 2 });
  const Zs = Z + 1.4, yb = Y + 1.9, yt = Y + 6.4;
  s += solid(c, X - 0.5, X + 0.5, yb, yb + 0.3, Zs - 0.5, Zs + 0.5, bronze, { snow: true });
  s += cylV(c, X, Zs - 0.2, yb + 0.3, yt, 0.16, bronze, { gloss: 0.35 });
  // Balken (Doppelstrich) um den Drehpunkt geneigt, Schalen an Ketten senkrecht darunter
  const a = (tilt * Math.PI) / 180, L = 2.3, pv = [X, yt + 0.1];
  const end = (sd) => [pv[0] + sd * L * Math.cos(a), pv[1] + sd * L * Math.sin(a)];
  const Zb = Zs - 0.35, br = c.air(c.shade(bronze, [0, 0.4, -0.9], 0.95), Zb, 0.8), hi = lighten(br, 0.25);
  const e0 = end(-1), e1 = end(1), q0 = c.p(e0[0], e0[1], Zb), q1 = c.p(e1[0], e1[1], Zb), lw = Math.max(1, c.sx(0.14, Zb));
  s += Ln(`M${n(q0[0])} ${n(q0[1])}L${n(q1[0])} ${n(q1[1])}`, br, lw, ' stroke-linecap="round"') + Ln(`M${n(q0[0])} ${n(q0[1] - lw * 0.3)}L${n(q1[0])} ${n(q1[1] - lw * 0.3)}`, hi, lw * 0.3, O(0.7));
  for (const [e, sd] of [[e0, -1], [e1, 1]]) {
    const top = c.p(e[0], e[1], Zb), py = e[1] - 1.7, pc = c.p(e[0], py, Zb), rx = c.sx(0.62, Zb), ry = rx * 0.28;
    s += Ln(`M${n(top[0])} ${n(top[1])}L${n(pc[0] - rx * 0.85)} ${n(pc[1])}M${n(top[0])} ${n(top[1])}L${n(pc[0] + rx * 0.85)} ${n(pc[1])}M${n(top[0])} ${n(top[1])}L${n(pc[0])} ${n(pc[1] + ry * 0.3)}`, darken(br, 0.2), Math.max(0.5, c.sx(0.025, Zb)));
    // Schale: Halbkugel mit Lichtverlauf und Rand
    s += P(`M${n(pc[0] - rx)} ${n(pc[1])}A${n(rx)} ${n(rx * 0.55)} 0 0 0 ${n(pc[0] + rx)} ${n(pc[1])}z`, c.lgu([[0, c.side > 0 ? darken(br, 0.3) : hi], [0.6, br], [1, c.side > 0 ? hi : darken(br, 0.3)]], pc[0] - rx, 0, pc[0] + rx, 0));
    s += E(pc[0], pc[1], rx, ry, darken(br, 0.25)) + E(pc[0], pc[1] - ry * 0.1, rx * 0.9, ry * 0.75, darken(br, 0.4));
    s += C(top[0], top[1], lw * 0.7, hi);
  }
  const pq = c.p(pv[0], pv[1], Zb);
  s += C(pq[0], pq[1], lw * 1.1, br) + C(pq[0], pq[1] - c.sx(0.55, Zb), c.sx(0.2, Zb), hi) + Ln(`M${n(pq[0])} ${n(pq[1])}V${n(pq[1] - c.sx(0.4, Zb))}`, br, lw * 0.6);
  if (c.T.night) { const g = c.p(X, Y, Z - 1.2); s += P(dq([c.p(X - 1.6, Y, Z - 0.3), c.p(X + 1.6, Y, Z - 0.3), c.p(X + 1, yt + 0.8, Zs), c.p(X - 1, yt + 0.8, Zs)]), c.lgu([[0, '#ffd890', 0.22], [1, '#ffd890', 0]], 0, g[1], 0, c.p(0, yt, Zs)[1])); }
  return s;
}
/** Gericht mit Säulenportal, davor die Waage auf dem Platz; Anwälte mit Akten, Presse an der Treppe */
function justiceItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T;
  const Zp = Z0 + 14, pp = { ...pl, X: X + r.range(-4, 4), Z: Zp, dims: { w: 40, h: 18, d: 24 } };
  items.push({ z: Zp, f: portal(c, p, pp, r.fork('bau'), { text: 'LANDGERICHT', emblem: '#5a4a2a' }) });
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Zp, 1.3) + 4;
  const ground = slab(c, X - hw, X + hw, za, Zp + 2, c.air(c.shade(T.snow ? '#e8ecf0' : '#c4bcae', [0, 1, 0]), Z0, 0.85), 2.4);
  const tilt = r.range(8, 14) * r.sign();
  const Xs = pp.X + (pp.X > X ? -1 : 1) * r.range(6.5, 8);
  items.push({ z: Z0, f: () => scaleStatue(c, Xs, Z0, tilt, r.fork('waage')) });
  // Anwältin und Mandant gehen zur Treppe, Kamerateam an der Seite
  const gr = r.fork('leute'), sd = r.sign();
  items.push({ z: Zp - 3, f: () => standing(c, pp.X + sd * 3, Zp - 3, gr.fork('a'), { back: true, coat: '#1e1e24', kind: 'sakko', hands: [[-11, 44], [10, 60]] }) });
  items.push({ z: Zp - 3.3, f: () => standing(c, pp.X + sd * 3.8, Zp - 3.3, gr.fork('b'), { back: true, coat: '#3a3a40', kind: 'sakko' }) });
  items.push({ z: Z0 - 2.2, f: () => standing(c, X - sd * 4.5, Z0 - 2.2, gr.fork('k'), { dir: sd, pose: 'foto', coat: '#2a2c30' }) });
  items.push({ z: Z0 - 2.6, f: () => standing(c, X - sd * 5.4, Z0 - 2.6, gr.fork('r'), { dir: sd, pose: 'notiz' }) });
  for (const s2 of [-1, 1]) { const Xl = X + s2 * 9, Zl = Z0 - 1; items.push({ z: Zl, f: () => lamp(c, Xl, Zl, -s2) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Gewächshaus
/**
 * Venlo-Gewächshaus: Glaswände mit Sprossen, Satteldächer längs zur Tiefe (vorn eine Reihe Giebel), innen Pflanzreihen
 * (Tomaten an Schnüren), nachts Pflanzenlicht (rosa) bzw. warmes Licht; Fuß vorn x0…x1 bei z0, Tiefe d
 */
function glasshouse(c, x0, x1, z0, d, r, o = {}) {
  const T = c.T, he = 4.6, bay = 4.0, gr = 1.0, z1 = z0 + d, glow2 = (T.night || T.lamps) ? (o.pink ? '#f0a0d8' : '#ffd8a0') : null;
  c.foot('Gewächshaus', (x0 + x1) / 2, 0, z0);
  shadowBox(c, x0, x1, z0, z1, he + 0.6, 0, 0.18);
  const inner = (F, w, h, ZZ, nm) => {
    // Innenleben durch das Glas: Pflanzreihen (dunkelgrün, nach hinten heller), Früchte als Punkte, Wege
    let t = P(F.q(0, 0, w, h), glow2 ? c.air(glow2, ZZ, 0.4) : c.air(mix('#8aa8a0', T.sky[2] ?? '#9ab', 0.4), ZZ, 0.8));
    const rows = Math.max(3, Math.round(w / 1.6));
    let pl2 = '', fr = '';
    for (let i = 0; i < rows; i++) { const a = (w * (i + 0.2)) / rows, b = (w * (i + 0.8)) / rows; pl2 += F.q(a, 0.25, b, h * (0.62 + 0.05 * Math.sin(i * 2.1))); }
    t += P(pl2, c.air(c.shade(T.snow ? '#3f6a3a' : '#3f7a3a', [0, 0, -1]), ZZ, 0.7), O(glow2 ? 0.75 : 0.85));
    if (c.sx(0.2, ZZ) > 1.2) for (let i = 0; i < rows * 4; i++) { const q = F.pt(r() * w, 0.5 + r() * h * 0.5); fr += `M${n(q[0])} ${n(q[1])}m-1.2 0a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0`; }
    if (fr) t += P(fr, c.air('#d8402a', ZZ, 0.6), O(0.85));
    // Glas: Himmelsspiegelung und Sprossen
    t += P(F.q(0, 0, w, h), c.lgu([[0, '#ffffff', glow2 ? 0.05 : 0.28], [0.5, T.sky[2] ?? '#bcd', glow2 ? 0.02 : 0.16], [1, '#ffffff', glow2 ? 0.04 : 0.22]], F.pt(0, 0)[0], F.pt(0, h)[1], F.pt(w, 0)[0], F.pt(0, 0)[1]));
    let mu = '';
    for (let x = 0; x <= w + 0.01; x += 1.0) mu += F.q(x - 0.025, 0, x + 0.025, h);
    for (const y of [0.6, h * 0.55, h - 0.05]) mu += F.q(0, y - 0.03, w, y + 0.03);
    t += P(mu, c.air('#e8ecef', ZZ, 0.7), O(0.85)) + P(F.q(0, 0, w, 0.6), c.air('#c8c4bc', ZZ, 0.8));
    return t;
  };
  let s = solid(c, x0, x1, 0, he, z0, z1, '#d8dcde', { snow: false, top: '#d8dcde', face: (nm, F, w, h, nv, ZZ) => (nm === 'top' ? '' : inner(F, w, h, ZZ, nm)) });
  // Dächer: Giebelreihe vorn (Glasdreiecke), Dachflächen nach Licht, Firstlinien in die Tiefe
  const kb = Math.max(1, Math.round((x1 - x0) / bay)), bw = (x1 - x0) / kb;
  let gab = '', roofL = '', roofR = '', ridges = '';
  for (let i = 0; i < kb; i++) {
    const a = x0 + i * bw, b = a + bw, m = (a + b) / 2;
    gab += dq([c.p(a, he, z0), c.p(b, he, z0), c.p(m, he + gr, z0)]);
    if (c.camY > he) { roofL += dq([c.p(a, he, z0), c.p(m, he + gr, z0), c.p(m, he + gr, z1), c.p(a, he, z1)]); roofR += dq([c.p(m, he + gr, z0), c.p(b, he, z0), c.p(b, he, z1), c.p(m, he + gr, z1)]); }
    ridges += seg(c, [m, he + gr, z0], [m, he + gr, z1]);
  }
  const rc = (nx) => c.air(c.shade(T.snow ? '#eef2f6' : '#b8c8d0', [nx, 0.9, 0]), z0, 0.8);
  if (roofL) s += P(roofL, rc(-0.45)) + P(roofR, rc(0.45));
  s += P(gab, glow2 ? c.air(glow2, z0, 0.4) : c.air(mix('#c8d8e0', T.sky[2] ?? '#9ab', 0.4), z0, 0.8)) + Ln(gab.replace(/z/g, 'z'), c.air('#e8ecef', z0, 0.7), Math.max(0.5, c.sx(0.05, z0)));
  s += Ln(ridges, c.air('#e8ecef', z0, 0.7), Math.max(0.5, c.sx(0.06, z0)), O(0.8));
  if (glow2) { const q = c.p((x0 + x1) / 2, he, z0); s += E(q[0], q[1], c.sx((x1 - x0) * 0.7, z0), c.sx(he * 1.4, z0), c.rg([[0, glow2, 0.22], [1, glow2, 0]])); }
  return s;
}
/** Pflanzenwagen (Rollcontainer 1,35 × 0,55 m, vier Böden mit Topfpflanzen, Blüten in einer Farbe) */
function plantTrolley(c, X, Z, r) {
  const Y = c.ground(X, Z), w = 1.35, d = 0.55, h = 1.9, fl = r.pick(['#e8506a', '#f2c230', '#f4f2ec', '#b05ad0', '#f07a28']);
  c.foot('Pflanzenwagen', X, Y, Z);
  c.dim('Pflanzenwagen', X, Y, Z, Y + h);
  shadowBox(c, X - w / 2, X + w / 2, Z, Z + d, h, Y, 0.35);
  let s = '';
  for (const xs of [X - w / 2, X + w / 2 - 0.04]) s += rq(c, xs, Y + 0.1, xs + 0.04, Y + h, Z, c.air('#9aa0a6', Z, 0.8));
  for (const xs of [X - w / 2 + 0.1, X + w / 2 - 0.1]) { const q = c.p(xs, Y + 0.05, Z); s += C(q[0], q[1], Math.max(0.6, c.sx(0.05, Z)), '#2a2c30'); }
  const ux = c.sx(0.13, Z);
  for (let j = 0; j < 4; j++) {
    const ys = Y + 0.15 + j * 0.45;
    s += rq(c, X - w / 2, ys - 0.03, X + w / 2, ys, Z - 0.01, c.air('#b8bec4', Z, 0.8));
    if (ux < 0.8) continue;
    let pots = '', lv = '', fls = '';
    for (let i = 0; i < 6; i++) {
      const xp = X - w / 2 + 0.13 + i * 0.22, a = c.p(xp - 0.07, ys + 0.12, Z - 0.02), b = c.p(xp + 0.07, ys, Z - 0.02), q = c.p(xp, ys + 0.2, Z - 0.03);
      pots += `M${n(a[0])} ${n(a[1])}H${n(b[0])}L${n(b[0] - ux * 0.12)} ${n(b[1])}H${n(a[0] + ux * 0.12)}z`;
      lv += `M${n(q[0] - ux * 0.9)} ${n(q[1])}a${n(ux * 0.9)} ${n(ux * 0.7)} 0 1 0 ${n(ux * 1.8)} 0a${n(ux * 0.9)} ${n(ux * 0.7)} 0 1 0 ${n(-ux * 1.8)} 0`;
      if (ux > 1.6) fls += `M${n(q[0] - ux * 0.35)} ${n(q[1] - ux * 0.3)}h${n(ux * 0.3)}M${n(q[0] + ux * 0.1)} ${n(q[1] - ux * 0.5)}h${n(ux * 0.3)}`;
    }
    s += P(pots, c.air('#3a3430', Z, 0.8)) + P(lv, c.air(c.shade('#3f7a3a', [0, 0.6, -0.8]), Z, 0.8));
    if (fls) s += Ln(fls, c.air(fl, Z, 0.7), Math.max(1, ux * 0.4), ' stroke-linecap="round"'); else s += P(lv, c.air(fl, Z, 0.7), O(0.35));
  }
  return s;
}
/** Folientunnel (halbrund, weiß, mit Bügeln) */
function polytunnel(c, X, Z, w, d) {
  const T = c.T, h = w * 0.45;
  c.foot('Folientunnel', X, 0, Z);
  shadowBox(c, X - w / 2, X + w / 2, Z, Z + d, h, 0, 0.25);
  const a = c.p(X - w / 2, 0, Z), b = c.p(X + w / 2, 0, Z), t = c.p(X, h, Z), rx = (b[0] - a[0]) / 2, ry = a[1] - t[1];
  const col = c.air(c.shade(T.snow ? '#f4f6f8' : '#e8ecea', [0, 0, -1]), Z, 0.85);
  let s = P(`M${n(a[0])} ${n(a[1])}A${n(rx)} ${n(ry)} 0 0 1 ${n(b[0])} ${n(b[1])}z`, c.lgu([[0, c.side > 0 ? darken(col, 0.15) : lighten(col, 0.05)], [1, c.side > 0 ? lighten(col, 0.05) : darken(col, 0.15)]], a[0], 0, b[0], 0));
  s += P(`M${n(X === X ? (a[0] + b[0]) / 2 - rx * 0.25 : 0)} ${n(a[1])}v${n(-ry * 0.7)}h${n(rx * 0.5)}v${n(ry * 0.7)}z`, c.air('#5a7a4a', Z, 0.7), O(0.7));
  return s;
}
/** Gewächshausanlage: großes Glashaus, Folientunnel, Wasserspeicher, Kisten mit Tomaten, Gärtnerin mit Erntewagen, Lieferwagen */
function greenItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, sd = r.sign();
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2);
  let ground = flat(c, [[X - 40, za], [X + 40, za], [X + 40, Z0 + 2], [X - 40, Z0 + 2]], 0.004, c.air(c.shade(T.snow ? '#e8ecf0' : '#a8a090', [0, 1, 0]), Z0, 0.85));
  const w = 28, x0 = X - w / 2 - sd * 3;
  items.push({ z: Z0, f: () => glasshouse(c, x0, x0 + w, Z0, 40, r.fork('glas'), { pink: r.chance(0.5) }) });
  items.push({ z: Z0 + 6, f: () => polytunnel(c, x0 + (sd > 0 ? w + 6 : -6), Z0 + 6, 7, 30) });
  // Wasserspeicher (runder Tank) am Rand
  const Xt = x0 + (sd > 0 ? -4 : w + 4);
  items.push({ z: Z0 + 2, f: () => { c.foot('Tank', Xt, 0, Z0 + 2); shadowBox(c, Xt - 2.5, Xt + 2.5, Z0 + 2, Z0 + 4, 4, 0, 0.35); return cylV(c, Xt, Z0 + 2, 0, 4, 2.6, '#6a8a7a'); } });
  // Kistenstapel und Erntewagen vor dem Tor, Gärtnerin schiebt, Kollege trägt eine Kiste
  const kr = r.fork('kisten'), Xk = X + sd * 2.5, Zk = Z0 - 2.2;
  items.push({ z: Zk, f: () => {
    c.foot('Palette', Xk, 0, Zk);
    shadowBox(c, Xk - 0.6, Xk + 0.6, Zk, Zk + 0.8, 1.0, 0, 0.35);
    let s = solid(c, Xk - 0.6, Xk + 0.6, 0, 0.14, Zk, Zk + 0.8, '#b89a6a', { snow: true });
    for (let j = 0; j < 3; j++) s += solid(c, Xk - 0.55, Xk + 0.55, 0.14 + j * 0.28, 0.4 + j * 0.28, Zk + 0.05, Zk + 0.75, '#2e6e8a', { snow: j === 2, top: j === 2 ? '#c83a2a' : '#2e6e8a' });
    return s;
  } });
  const gr = r.fork('gaertner');
  items.push({ z: Zk - 0.9, f: () => standing(c, Xk - sd * 1.6, Zk - 0.9, gr.fork('a'), { dir: sd, hands: [[sd * 9, 60], [sd * 15, 58]], coat: '#3f6a4a', kind: 'pulli' }) });
  items.push({ z: Zk - 0.6, f: () => { const Xp = Xk + sd * 1.4, hm = 1.76; let s = standing(c, Xp, Zk - 0.6, gr.fork('b'), { dir: -sd, hm, hands: [[-7, 60], [7, 60]], kind: 'hemd' }); const q = c.p(Xp, 1.02, Zk - 0.8), u = c.sx(0.25, Zk); s += R(q[0] - u, q[1] - u * 0.9, u * 2, u * 0.9, c.air('#2e6e8a', Zk, 0.7)) + R(q[0] - u * 0.9, q[1] - u * 1.05, u * 1.8, u * 0.25, '#c83a2a'); return s; } });
  // Pflanzenwagen in einer Reihe vor dem Tor, Hofpflaster mit Rinne
  const pr2 = r.fork('wagen'), nT = pr2.int(3, 5), xT = X - sd * 4.5;
  for (let i = 0; i < nT; i++) { const xi = xT - sd * i * 1.55, zi = Z0 - 3.6 - (i % 2) * 0.15, rr = pr2.fork(`w${i}`); items.push({ z: zi, f: () => plantTrolley(c, xi, zi, rr) }); }
  ground += slab(c, X - 40, X + 40, za, Z0 - 0.3, c.air(c.shade(T.snow ? '#e4e8ec' : '#b4aea2', [0, 1, 0]), Z0, 0.85), 2.2, 0.005);
  items.push({ z: Z0 - 4.5, f: () => van(c, x0 + (sd > 0 ? -8.5 : w + 8.5), Z0 - 4.5, sd, '#f2f2ee', r.fork('van'), 'GÄRTNEREI HOLM') });
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Grenzübergang (gesperrt)
/** Stacheldrahtrolle auf einer Zaunkrone (Schlaufen als Ellipsen) */
function wireCoil(c, x0, x1, Y, Z) {
  if (c.sx(0.6, Z) < 2) return '';
  let d = '';
  for (let x = x0; x < x1; x += 0.35) { const q = c.p(x, Y + 0.3, Z), rx = c.sx(0.3, Z), ry = c.sx(0.3, Z); d += `M${n(q[0] - rx)} ${n(q[1])}a${n(rx)} ${n(ry)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2 * rx)} 0`; }
  return Ln(d, c.air('#5a5e64', Z, 0.7), Math.max(0.4, c.sx(0.015, Z)), O(0.85));
}
/** Schiebetor (geschlossen) aus Stahlrahmen mit Gitter, rot-weiß gestreifter Querbalken, Haltschild */
function gate(c, x0, x1, Z, h) {
  c.foot('Tor', (x0 + x1) / 2, 0, Z);
  c.shadowOn(castBox(c, x0, x1, Z, Z + 0.1, h, 0));
  let s = mesh(c, x0, x1, Z, h, '#4a5058');
  s += rq(c, x0, h * 0.45, x1, h * 0.55, Z - 0.03, c.air('#f2efe6', Z, 0.7));
  let st = '';
  for (let x = x0; x < x1; x += 1.2) st += rqd(c, x, h * 0.45, Math.min(x1, x + 0.6), h * 0.55, Z - 0.04);
  s += P(st, c.air('#d0302a', Z, 0.7));
  const m = x0 + (x1 - x0) * 0.3, q = c.p(m, h * 0.78, Z - 0.05), rr = c.sx(0.42, Z);
  s += C(q[0], q[1], rr, c.air('#d0302a', Z, 0.6)) + C(q[0], q[1], rr * 0.85, '#ffffff', O(0)) + textAt(c, m, h * 0.78 - 0.1, Z - 0.06, 0.24, 'HALT', '#ffffff', { weight: 800 });
  return s;
}
/** Gesperrter Grenzübergang: hoher Zaun mit Stacheldraht über die ganze Breite, geschlossenes Tor über der Straße,
 * Wachhaus, Grenzbeamte am Tor, Lkw-Schlange von hinten, ein Fahrer wartet neben seinem Lkw; Flutlicht */
function borderItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, sd = r.sign(), hF = 3.6;
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Z0 + 30, 1.3) + 6, rw = 7.5;
  let ground = flat(c, [[X - rw / 2, za], [X + rw / 2, za], [X + rw / 2, Z0 + 120], [X - rw / 2, Z0 + 120]], 0.006, c.air(c.shade(T.snow ? '#dfe4ea' : '#55585e', [0, 1, 0]), Z0, 0.85));
  if (!T.snow) ground += groundTex(c, 'asphalt', za, Z0 + 120, 0.007, { x: X, half: rw / 2 }) + stains(c, r.fork('oel'), za, Z0 + 40, 0.007, { k: 4, x: X, xr: rw / 2 - 0.6, r0: 0.4, r1: 1.1, light: 0, dark: 1.3 });
  let mk = '';
  for (let z = za + 1; z < Z0 + 100; z += 6) mk += dq([c.p(X - 0.07, 0.01, z), c.p(X + 0.07, 0.01, z), c.p(X + 0.07, 0.01, z + 3), c.p(X - 0.07, 0.01, z + 3)]);
  ground += P(mk, c.air('#e8e4d8', Z0, 0.8));
  ground += flat(c, [[X - rw / 2 - 0.15, Z0 - 0.6], [X + rw / 2 + 0.15, Z0 - 0.6], [X + rw / 2 + 0.15, Z0 - 0.3], [X - rw / 2 - 0.15, Z0 - 0.3]], 0.012, c.air('#f2efe6', Z0, 0.8));
  // Zaun links und rechts vom Tor, Stacheldraht auf der Krone
  for (const s2 of [-1, 1]) {
    const a = s2 < 0 ? X - hw : X + rw / 2 + 0.3, b = s2 < 0 ? X - rw / 2 - 0.3 : X + hw;
    items.push({ z: Z0, f: () => mesh(c, a, b, Z0, hF, '#4a5058', { top: true }) + wireCoil(c, a, b, hF, Z0) });
  }
  items.push({ z: Z0 - 0.02, f: () => gate(c, X - rw / 2 - 0.3, X + rw / 2 + 0.3, Z0 - 0.02, hF) + wireCoil(c, X - rw / 2, X + rw / 2, hF, Z0 - 0.02) });
  // Wachhaus mit Schild, Flutlichtmast, Grenzstein
  const Xh = X + sd * (rw / 2 + 4.5), Zh = Z0 - 3.2;
  items.push({ z: Zh, f: () => {
    c.foot('Wachhaus', Xh, 0, Zh);
    shadowBox(c, Xh - 1.6, Xh + 1.6, Zh, Zh + 2.6, 2.9, 0, 0.4);
    let s = solid(c, Xh - 1.6, Xh + 1.6, 0, 2.8, Zh, Zh + 2.6, '#dcdad4', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.3, 1.1, w - 0.3, 2.3), lit(c) ? '#f2d79a' : c.air(mix('#33465a', T.sky[2] ?? '#9ab', 0.3), Zh, 0.8)) + P(F.q(0, 2.45, w, 2.8), c.air('#2a4a3a', Zh, 0.8)) : '') });
    s += solid(c, Xh - 1.9, Xh + 1.9, 2.8, 3.0, Zh - 0.5, Zh + 2.9, '#7a8088', { snow: true });
    s += textAt(c, Xh, 2.53, Zh - 0.01, 0.22, 'GRENZKONTROLLE', '#f4f2ec', { weight: 800 });
    return s;
  } });
  items.push({ z: Z0 - 0.6, f: () => { const xm = X - sd * (rw / 2 + 6); c.foot('Lichtmast', xm, 0, Z0 - 0.6); c.shadowOn(castPole(c, xm, Z0 - 0.6, 9, 0.25)); let s = cylV(c, xm, Z0 - 0.6, 0, 9, 0.12, '#8a9098'); s += solid(c, xm - 0.7, xm + 0.7, 8.6, 9.2, Z0 - 0.8, Z0 - 0.5, '#4a5058', { snow: true }); if (lit(c)) { const q = c.p(xm, 8.6, Z0 - 0.8); s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(3.5, Z0), '#f4f8ff', '#ffffff', 0.9); c.lights.push([q[0], q[1], c.p(xm, 0, Z0)[1], '#f4f8ff']); } return s; } });
  // Grenzbeamte am Tor (Uniform, Mütze), einer mit erhobener Hand
  const gr = r.fork('beamte');
  items.push({ z: Z0 - 1.6, f: () => standing(c, X + sd * 1.2, Z0 - 1.6, gr.fork('a'), { coat: '#3a4a3e', pants: '#2e3a32', cap: '#2e3a32', hm: 1.8, dir: -sd, pose: 'melden' }) });
  items.push({ z: Z0 - 2.1, f: () => standing(c, X + sd * 2.6, Z0 - 2.1, gr.fork('b'), { coat: '#3a4a3e', pants: '#2e3a32', cap: '#2e3a32', hm: 1.78, dir: -sd, pose: 'notiz' }) });
  // Lkw-Schlange von hinten auf der Spur, Fahrer daneben
  const tr = r.fork('lkw'), TC = ['#e8e6e0', '#c8ccd2', '#2f5d8a', '#c0392b', '#d8c8a0'];
  const z1 = Z0 - 8.5;
  for (let j = 0; j < 2; j++) { const Zt = z1 - j * 16, col = tr.pick(TC), lab = tr.pick(['', 'SPEDITION NORD', 'KANTEN LOGISTIK', '']); if (Zt < za + 5) continue; items.push({ z: Zt, f: () => truckRear(c, X + rw / 4, Zt, col, { label: lab, brake: j === 0 }) }); }
  items.push({ z: z1 + 0.5, f: () => standing(c, X - rw / 4 + 0.4, z1 + 0.5, tr.fork('fahrer'), { dir: sd, pose: 'telefon', kind: 'jacke' }) });
  if (z1 - 4 > za + 5) items.push({ z: z1 - 4, f: () => carRear(c, X - rw / 4, z1 - 4, tr.pick(['#3a3a40', '#9aa2ac', '#2f5d8a'])) });
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Kontrollpunkt mit Schranke
/** Betonleitwand (Jersey-Profil) längs x */
function jersey(c, x0, x1, Z) {
  c.foot('Leitwand', (x0 + x1) / 2, 0, Z);
  shadowBox(c, x0, x1, Z, Z + 0.6, 0.8, 0, 0.4);
  const col = '#c8c4bc';
  let s = solid(c, x0, x1, 0, 0.3, Z, Z + 0.6, col, { snow: true });
  s += quad(c, [[x0, 0.3, Z], [x1, 0.3, Z], [x1, 0.8, Z + 0.2], [x0, 0.8, Z + 0.2]], c.air(c.shade(col, [0, 0.4, -0.9]), Z, 0.85));
  s += solid(c, x0, x1, 0.8, 0.82, Z + 0.2, Z + 0.4, col, { snow: true });
  let st = '';
  for (let x = x0; x < x1 - 0.2; x += 0.8) st += dq([c.p(x, 0.32, Z), c.p(x + 0.4, 0.32, Z), c.p(x + 0.4, 0.62, Z + 0.12), c.p(x, 0.62, Z + 0.12)]);
  return s + P(st, c.air('#d0302a', Z, 0.7), O(0.85));
}
/** Schlagbaum mit Gegengewicht auf Pfosten, geschlossen über der Fahrbahn; rote Lampe */
function boom(c, X, Z, len, dir) {
  c.foot('Schranke', X, 0, Z);
  shadowBox(c, X - 0.3, X + 0.3, Z, Z + 0.6, 1.2, 0, 0.4);
  let s = solid(c, X - 0.3, X + 0.3, 0, 1.15, Z, Z + 0.6, '#e8e4dc', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0, 0.9, w, 1.0), c.air('#d0302a', Z, 0.7)) : '') });
  const a = c.p(X, 1.0, Z - 0.05), e = c.p(X + dir * len, 1.0, Z - 0.05), cw = c.p(X - dir * 1.0, 1.0, Z - 0.05), wq = Math.max(1, c.sx(0.12, Z));
  let st = '';
  for (let t = 0; t < 1; t += 0.12) st += `M${n(a[0] + (e[0] - a[0]) * t)} ${n(a[1])}L${n(a[0] + (e[0] - a[0]) * (t + 0.06))} ${n(a[1])}`;
  s += Ln(`M${n(cw[0])} ${n(cw[1])}L${n(e[0])} ${n(e[1])}`, '#f4f2ec', wq) + Ln(st, '#d0302a', wq);
  s += rq(c, X - dir * 1.1, 0.85, X - dir * 0.6, 1.15, Z - 0.1, c.air('#3a3d44', Z, 0.7));
  // Pendelstütze am Ende
  s += rq(c, X + dir * (len - 0.1) - 0.03, 0, X + dir * (len - 0.1) + 0.03, 1.0, Z - 0.05, c.air('#e8e4dc', Z, 0.7));
  const lq = c.p(X, 1.38, Z);
  s += rq(c, X - 0.12, 1.15, X + 0.12, 1.45, Z + 0.25, c.air('#2a2c30', Z, 0.7)) + C(lq[0], lq[1], Math.max(1, c.sx(0.09, Z)), '#ff3a2a') + glow({ ...c, L: 3 }, lq[0], lq[1], c.sx(0.8, Z), '#ff3a2a', '#ffd0c8', lit(c) ? 0.9 : 0.5);
  hook(c, { t: 'led', x: lq[0], y: lq[1], r: c.sx(0.5, Z), col: '#ff3a2a' });
  return s;
}
/** Kontrollpunkt: Schlagbaum über der Straße, Betonleitwände als Schikane, Kontrollcontainer, Beamte in Warnweste mit Kelle,
 * wartende Autos (von hinten, Bremslichter), Schild „Kontrolle“ */
function checkpointItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, sd = r.sign(), rw = 7;
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Z0 + 20, 1.3) + 6;
  let ground = flat(c, [[X - rw / 2, za], [X + rw / 2, za], [X + rw / 2, Z0 + 200], [X - rw / 2, Z0 + 200]], 0.006, c.air(c.shade(T.snow ? '#dfe4ea' : '#55585e', [0, 1, 0]), Z0, 0.85));
  if (!T.snow) ground += groundTex(c, 'asphalt', za, Z0 + 200, 0.007, { x: X, half: rw / 2 }) + stains(c, r.fork('oel'), za, Z0 + 40, 0.007, { k: 4, x: X, xr: rw / 2 - 0.6, r0: 0.4, r1: 1.1, light: 0, dark: 1.3 });
  let mk = '';
  for (const xs of [X - rw / 2 + 0.25, X + rw / 2 - 0.25]) mk += dq([c.p(xs - 0.07, 0.01, za), c.p(xs + 0.07, 0.01, za), c.p(xs + 0.07, 0.01, Z0 + 180), c.p(xs - 0.07, 0.01, Z0 + 180)]);
  ground += P(mk, c.air('#e8e4d8', Z0, 0.8));
  items.push({ z: Z0, f: () => boom(c, X - sd * (rw / 2 + 0.4), Z0, rw + 0.2, sd) });
  // Leitwände versetzt, Leitkegel
  items.push({ z: Z0 + 7, f: () => jersey(c, X - rw / 2, X + 0.4, Z0 + 7) });
  items.push({ z: Z0 + 13, f: () => jersey(c, X - 0.4, X + rw / 2, Z0 + 13) });
  for (let i = 0; i < 4; i++) { const xc = X - rw / 2 + 0.6 + i * 1.9, zc = Z0 - 1.3; items.push({ z: zc, f: () => cone(c, xc, zc) }); }
  // Kontrollcontainer mit Fenster, Schild
  const Xh = X + sd * (rw / 2 + 3.2), Zh = Z0 + 1;
  items.push({ z: Zh, f: () => {
    c.foot('Container', Xh, 0, Zh);
    shadowBox(c, Xh - 1.25, Xh + 1.25, Zh, Zh + 6, 2.6, 0, 0.4);
    let s = solid(c, Xh - 1.25, Xh + 1.25, 0, 2.6, Zh, Zh + 6, '#e4e2dc', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.3, 1.0, w - 0.3, 2.0), lit(c) ? '#f2d79a' : c.air(mix('#33465a', T.sky[2] ?? '#9ab', 0.3), Zh, 0.8)) : nm === 'left' || nm === 'right' ? P(F.q(1, 0, 2, 2.1), c.air('#8a8e94', Zh, 0.8)) : '') });
    s += rq(c, Xh - 1.2, 2.65, Xh + 1.2, 3.35, Zh - 0.01, c.air('#1f4f7a', Zh, 0.8)) + textAt(c, Xh, 2.83, Zh - 0.02, 0.38, 'KONTROLLE', '#ffffff', { weight: 800 });
    return s;
  } });
  // Beamte: einer hebt die Kelle (rote Scheibe), einer spricht mit dem Fahrer am ersten Auto
  const gr = r.fork('beamte'), uni = { coat: '#2a3a52', pants: '#1e2838', cap: '#2a3a52', vest: '#d8e840', hm: 1.8 };
  items.push({ z: Z0 - 2.2, f: () => {
    const Xb = X + sd * 1.0;
    let s = standing(c, Xb, Z0 - 2.2, gr.fork('a'), { ...uni, dir: -sd, hands: [[-11, 47], [-sd * 14 * -1, 104]] });
    const hp = handAt(c, Xb, Z0 - 2.2, 1.8, [-sd * 14 * -1, 104]), u = c.sx(0.16, Z0 - 2.2);
    s += Ln(`M${n(hp[0])} ${n(hp[1])}v${n(-u * 1.4)}`, '#2a2c30', Math.max(0.6, u * 0.25)) + C(hp[0], hp[1] - u * 1.9, u, '#d0302a') + C(hp[0], hp[1] - u * 1.9, u * 0.55, '#f4f2ec');
    return s;
  } });
  const zc1 = Z0 - 7.5;
  items.push({ z: zc1 + 0.2, f: () => standing(c, X + sd * 1.9, zc1 + 0.2, gr.fork('b'), { ...uni, dir: -sd, pose: 'notiz' }) });
  const cr = r.fork('autos'), CC = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac'];
  for (let j = 0; j < 3; j++) { const Zc = zc1 - j * 6.2; if (Zc < za + 1.5) continue; const col = cr.pick(CC); items.push({ z: Zc, f: () => carRear(c, X - sd * 0.3, Zc, col, { brake: true }) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Straßensperre mit Warnleuchten
/** Absperrschranke (Bake mit rot-weißen Feldern auf Füßen) mit gelber Warnleuchte obenauf */
function barricade(c, X, Z, w, on, i) {
  const Y = c.ground(X, Z);
  c.foot('Absperrung', X, Y, Z);
  c.shadowOn(castBox(c, X - w / 2, X + w / 2, Z, Z + 0.1, 1.2, Y) + contact(c, X, Y, Z, w, 0.5, 0.3));
  let s = '';
  for (const s2 of [-1, 1]) s += rq(c, X + s2 * (w / 2 - 0.15) - 0.03, Y, X + s2 * (w / 2 - 0.15) + 0.03, Y + 1.0, Z, c.air('#2a2c30', Z, 0.7)) + rq(c, X + s2 * (w / 2 - 0.15) - 0.3, Y, X + s2 * (w / 2 - 0.15) + 0.3, Y + 0.08, Z - 0.02, c.air('#2a2c30', Z, 0.7));
  const a = c.p(X - w / 2, Y + 1.0, Z), b = c.p(X + w / 2, Y + 0.75, Z), h = b[1] - a[1];
  s += R(a[0], a[1], b[0] - a[0], h, c.air('#f4f2ec', Z, 0.6));
  const id = c.def(`bake${n(h * 10)}`, (id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(h * 2)}" height="${n(h * 2)}" patternTransform="rotate(45)"><rect width="${n(h)}" height="${n(h * 2)}" fill="#d0302a"/></pattern>`);
  s += R(a[0], a[1], b[0] - a[0], h, `url(#${id})`);
  // Warnleuchte: schwarzes Gehäuse, gelbe Linse, nachts und in der Dämmerung mit Lichthof
  const q = c.p(X + (i % 2 ? 0.3 : -0.3), Y + 1.2, Z), lr = Math.max(1.2, c.sx(0.1, Z));
  s += rq(c, X + (i % 2 ? 0.3 : -0.3) - 0.11, Y + 1.0, X + (i % 2 ? 0.3 : -0.3) + 0.11, Y + 1.32, Z - 0.01, '#1e2024');
  s += C(q[0], q[1], lr, on ? '#ffd23a' : c.air('#f2b020', Z, 0.5));
  if (on) { s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(1.1, Z), '#ffb020', '#fff4c0', c.T.night ? 1 : 0.7); hook(c, { t: 'led', x: q[0], y: q[1], r: lr * 2.5, col: '#ffb020' }); }
  return s;
}
/** Fahrtrichtungstafel auf Anhänger (gelbe Tafel mit Pfeil aus Lampen) */
function arrowBoard(c, X, Z, dir, on) {
  const Y = c.ground(X, Z);
  c.foot('Anhänger', X, Y, Z);
  shadowBox(c, X - 1.3, X + 1.3, Z, Z + 2.5, 3.4, Y, 0.4);
  let s = solid(c, X - 1.1, X + 1.1, Y + 0.35, Y + 0.85, Z + 0.4, Z + 2.6, '#e8c23a', { snow: true });
  for (const s2 of [-1, 1]) { const q = c.p(X + s2 * 1.0, Y + 0.33, Z + 0.5); s += C(q[0], q[1], c.sx(0.33, Z), '#16171a'); }
  s += solid(c, X - 1.3, X + 1.3, Y + 0.9, Y + 3.4, Z, Z + 0.15, '#f2c230', { snow: true, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0.08, 0.08, w - 0.08, h - 0.08), c.air('#1a1c20', ZZ, 0.7)) : '') });
  // Pfeil aus Lampen
  const pts = [];
  for (let i = 0; i < 6; i++) pts.push([-0.8 + i * 0.32, 0]);
  for (let i = 1; i < 4; i++) pts.push([0.8 - i * 0.28, i * 0.28], [0.8 - i * 0.28, -i * 0.28]);
  let d = '';
  const rr = Math.max(0.9, c.sx(0.08, Z));
  for (const [u, v] of pts) { const q = c.p(X + dir * u, Y + 2.15 + v, Z - 0.01); d += `M${n(q[0] - rr)} ${n(q[1])}a${n(rr)} ${n(rr)} 0 1 0 ${n(2 * rr)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-2 * rr)} 0`; }
  s += P(d, on ? '#ffd23a' : c.air('#c89a2a', Z, 0.6));
  if (on) { const q = c.p(X, Y + 2.15, Z); s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(2.2, Z), '#ffb020', '#fff4c0', 0.6); hook(c, { t: 'led', x: q[0], y: q[1], r: c.sx(1.2, Z), col: '#ffb020' }); }
  return s;
}
/** Kleintransporter des Straßendienstes mit Warnlichtbalken */
function serviceVan(c, X, Z, dir, r, on) {
  let s = van(c, X, Z, dir, '#f2f2ee', r, 'STRASSENDIENST');
  const Y = c.ground(X, Z);
  s += solid(c, X - 0.7, X + 0.7, Y + 2.3, Y + 2.45, Z + 0.6, Z + 1.4, '#2a2c30', { snow: false });
  for (const s2 of [-1, 1]) { const q = c.p(X + s2 * 0.45, Y + 2.48, Z + 0.6); s += R(q[0] - c.sx(0.2, Z), q[1] - c.sx(0.1, Z), c.sx(0.4, Z), c.sx(0.12, Z), '#ffb020'); if (on) s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(1.2, Z), '#ffb020', '#fff4c0', 0.9); }
  s += rq(c, X - 2.6, Y + 0.75, X + 2.6, Y + 0.95, Z - 0.02, c.air('#f07a28', Z, 0.7));
  return s;
}
/** Straßensperre: Reihe Absperrschranken mit gelben Warnleuchten quer über die Straße, dahinter Grube mit Stahlplatten und
 * Sandsäcken, Fahrtrichtungstafel, Transporter des Straßendienstes, Arbeiter mit Warnweste, Leitkegel */
function closureItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, sd = r.sign(), on = true, rw = 9;
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, Z0 + 30, 1.3) + 6;
  let ground = flat(c, [[X - rw / 2, za], [X + rw / 2, za], [X + rw / 2, Z0 + 150], [X - rw / 2, Z0 + 150]], 0.006, c.air(c.shade(T.snow ? '#dfe4ea' : '#4e5156', [0, 1, 0]), Z0, 0.85));
  ground += flat(c, [[X - rw / 2 - 3, za], [X - rw / 2, za], [X - rw / 2, Z0 + 150], [X - rw / 2 - 3, Z0 + 150]], 0.012, c.air(c.shade(T.snow ? '#e8ecf0' : '#a8a49c', [0, 1, 0]), Z0, 0.85));
  ground += flat(c, [[X + rw / 2, za], [X + rw / 2 + 3, za], [X + rw / 2 + 3, Z0 + 150], [X + rw / 2, Z0 + 150]], 0.012, c.air(c.shade(T.snow ? '#e8ecf0' : '#a8a49c', [0, 1, 0]), Z0, 0.85));
  // Grube hinter der Sperre: aufgerissener Asphalt, Stahlplatte, Wasser darin
  const zg = Z0 + 3.2;
  ground += flat(c, [[X - 2.6, zg], [X + 1.8, zg - 0.3], [X + 2.4, zg + 2.6], [X - 2.2, zg + 2.9]], 0.008, c.air('#2a2622', Z0, 0.8));
  ground += flat(c, [[X - 2.2, zg + 0.4], [X + 1.5, zg + 0.2], [X + 1.9, zg + 2.3], [X - 1.8, zg + 2.5]], 0.009, c.air(T.night ? '#1a2440' : mix('#3a4a5a', T.sky[2] ?? '#9ab', 0.4), Z0, 0.8));
  ground += flat(c, [[X + 2.0, zg - 0.6], [X + 4.0, zg - 0.6], [X + 4.0, zg + 1.0], [X + 2.0, zg + 1.0]], 0.02, c.air('#5a5e64', Z0, 0.8));
  const k = Math.round(rw / 1.6);
  for (let i = 0; i < k; i++) { const xb = X - rw / 2 + 0.8 + i * ((rw - 1.6) / (k - 1)), zb = Z0 + (i % 2) * 0.12; items.push({ z: zb, f: () => barricade(c, xb, zb, 1.5, on, i) }); }
  // Sandsäcke am Grubenrand
  items.push({ z: zg - 0.2, f: () => { let s = ''; c.foot('Sandsäcke', X - 2, 0, zg - 0.2); for (let i = 0; i < 5; i++) { const q = c.p(X - 2.4 + i * 0.55, 0.16, zg - 0.2), rx = c.sx(0.3, zg), ry = c.sx(0.16, zg); s += E(q[0], q[1], rx, ry, c.air(c.shade('#b8a070', [0, 0.5, -0.8]), zg, 0.8)); } return s; } });
  items.push({ z: Z0 + 9, f: () => arrowBoard(c, X + sd * 1.6, Z0 + 9, -sd, on) });
  items.push({ z: Z0 + 14, f: () => serviceVan(c, X - sd * 1.5, Z0 + 14, sd, r.fork('van'), on) });
  for (let i = 0; i < 5; i++) { const xc = X + sd * (rw / 2 - 0.6) - sd * i * 0.9, zc = Z0 - 2.2 - i * 1.6; if (zc < za + 0.5) continue; items.push({ z: zc, f: () => cone(c, xc, zc) }); }
  // Arbeiter: einer winkt mit der Fahne den Verkehr um, einer spricht ins Funkgerät
  const wr = r.fork('arbeiter');
  items.push({ z: Z0 - 1.6, f: () => worker(c, X - sd * 2.6, Z0 - 1.6, wr.fork('a'), { dir: sd, pose: 'zeigen', m: sd }) });
  items.push({ z: Z0 + 2.2, f: () => worker(c, X + sd * 0.8, Z0 + 2.2, wr.fork('b'), { dir: -sd, pose: 'telefon', back: true }) });
  for (const s2 of [-1, 1]) items.push({ z: Z0 - 0.5, f: () => lamp(c, X + s2 * (rw / 2 + 1.6), Z0 - 0.5, -s2) });
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Verzeichnis
const camFore = { wide: 1.9, close: 1.8, low: 1.2 };
/** Szene mit eigenem Vorplatz in jeder Kulisse: die Kulisse lässt Platzmöblierung, Wege und Fahnen weg */
export const PLATZ = (o) => ({ fit: false, center: true, ...o, pre: (c, p, pl, r) => { pl.noPlaza = true; pl.noFlags = true; pl.noProps = true; pl.noTrees = true; pl.noPath = true; pl.band = [0, pl.Z + (o.band ?? 26)]; pl.hw = Math.max(pl.hw, (o.keepW ?? 14)); o.pre2?.(c, p, pl, r); } });
export const ORTE_M = {
  'verkehr:tankstelle': withFore(PLATZ({ fam: 'stadt', dims: { w: 22, h: 7.5, d: 18 }, frac: 1.6, keepW: 18, tf: { wide: 0.44, close: 0.5, low: 0.34, high: 0.56 }, eye: { high: 9 }, build: fuelItems }), { cam: camFore, g: { mood: 'reden' } }),
  'verkehr:ladesaeule': withFore(PLATZ({ fam: 'stadt', dims: { w: 17, h: 4, d: 8 }, frac: 1.6, keepW: 16, tf: { wide: 0.46, close: 0.52, low: 0.36, high: 0.58 }, eye: { high: 8 }, build: chargeItems }), { cam: camFore, g: { mood: 'reden' } }),
  'politik:fahnen': withFore(PLATZ({ fam: 'stadt', dims: { w: 30, h: 13, d: 48 }, frac: 1.35, keepW: 20, band: 30, tf: { wide: 0.5, close: 0.56, low: 0.36, high: 0.62 }, eye: { high: 10 }, build: flagItems }), { cam: { wide: 1.9, close: 1.8, low: 1.1 }, g: { mood: 'zeigen' } }),
  'krise:waage': withFore(PLATZ({ fam: 'stadt', dims: { w: 12, h: 8, d: 40 }, frac: 1.2, keepW: 8, band: 30, tf: { wide: 0.5, close: 0.56, low: 0.36, high: 0.6 }, eye: { high: 9 }, build: justiceItems }), { cam: { wide: 1.9, close: 1.8, low: 1.1 }, g: { office: true } }),
  'agrar:gewaechshaus': withFore(PLATZ({ fam: 'land', dims: { w: 24, h: 6, d: 40 }, frac: 1.6, keepW: 22, band: 60, tf: { wide: 0.44, close: 0.5, low: 0.34, high: 0.56 }, eye: { high: 10 }, build: greenItems }), { cam: { wide: 1.9, close: 1.8, low: 1.2 }, g: { mood: 'reden' } }),
  'krise:zaun': withFore(PLATZ({ fam: 'land', dims: { w: 20, h: 5, d: 4 }, frac: 1.3, keepW: 40, band: 120, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.62 }, eye: { high: 9 }, build: borderItems }), { cam: { wide: 2.0, close: 1.9, low: 1.3 }, g: { mood: 'sorge' } }),
  'krise:schranke': withFore(PLATZ({ fam: 'stadt', dims: { w: 16, h: 4, d: 4 }, frac: 1.3, keepW: 12, band: 200, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.62 }, eye: { high: 8 }, build: checkpointItems }), { cam: { wide: 1.9, close: 1.8, low: 1.2 }, g: { mood: 'sorge' } }),
  'krise:warnlicht': withFore(PLATZ({ fam: 'stadt', dims: { w: 16, h: 4, d: 4 }, frac: 1.3, keepW: 12, band: 150, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.62 }, eye: { high: 8 }, build: closureItems }), { cam: { wide: 1.9, close: 1.8, low: 1.2 }, g: { mood: 'schauen' } }),
  'bau:makler': withFore(PLATZ({ fam: 'stadt', dims: { w: 14, h: 10, d: 10 }, frac: 1.25, keepW: 22, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.6 }, eye: { high: 9 }, build: saleItems }), { cam: camFore, g: (c, p) => (p.framing === 'close' ? false : { mood: 'reden' }) }),
};
