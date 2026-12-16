// Stufe 3: Bausteine der 3D-Hauptmotive in Metern (Quader mit Licht und Luftperspektive, Säulen, Stufen, Türen,
// Fensterbänder, Markisen, Zäune, Tore, Schranken, Einkaufswagen, Kisten, Paletten, Feuertonne, Logos und Schilder).
// Die Kamera blickt waagerecht in die Tiefe (ein Fluchtpunkt): Vorderseiten liegen parallel zur Bildebene, Schrift und
// Logos darauf werden nur skaliert. Jedes stehende Ding meldet seinen Fußpunkt (c.foot), Dinge mit bekannter
// wirklicher Größe (Tür, Einkaufswagen, Pult …) zusätzlich ihre Höhe (c.dim) für die Größenprüfung.
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, clamp, glow, contact, castBox, castPole, aoFoot, faceLight, litRooms } from './core.js';
import { FONT } from '../cue.js';
import { glassFace, texOn, texBig } from './material.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** Rechteck auf einer Vorderseite (parallel zur Bildebene) bei Tiefe Z: x0…x1, y0…y1 in m */
export function rq(c, x0, y0, x1, y1, Z, fill, ex = '') {
  const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z);
  return R(a[0], a[1], b[0] - a[0], b[1] - a[1], fill, ex);
}
/** Pfadstück eines Rechtecks auf einer Vorderseite (zum Sammeln vieler Fenster in einem Pfad) */
export function rqd(c, x0, y0, x1, y1, Z) {
  const a = c.p(x0, y1, Z), b = c.p(x1, y0, Z);
  return `M${n(a[0])} ${n(a[1])}H${n(b[0])}V${n(b[1])}H${n(a[0])}z`;
}
/** Text auf einer Vorderseite: Mitte x, Grundlinie y (m), Schriftgröße in m */
export function textAt(c, X, Y, Z, size, text, fill, o = {}) {
  const [x, y] = c.p(X, Y, Z), fs = c.sx(size, Z);
  if (fs < 3.5) return '';
  return `<text x="${n(x)}" y="${n(y)}" text-anchor="${o.anchor ?? 'middle'}" font-size="${n(fs)}" font-weight="${o.weight ?? 800}" ${FONT} fill="${fill}"${o.ls ? ` letter-spacing="${o.ls}"` : ''}>${esc(text)}</text>`;
}

/** beleuchtete Farbe einer Fläche mit Luftperspektive */
export const lit = (c, col, nv, Z, k = 1) => c.air(c.shade(col, nv, k), Z);

/**
 * Quader x0…x1, y0…y1, z0…z1 (m) in Farbe col, Flächen nach Licht. o: { top (Farbe Dach), face(name, F, w, h, nv) →
 * zusätzliche Zeichnung auf der Fläche, air (Faktor Luftperspektive) }
 */
export function solid(c, x0, x1, y0, y1, z0, z1, col, o = {}) {
  const zm = (z0 + z1) / 2;
  return c.box(x0, x1, y0, y1, z0, z1, (nm, F, w, h, nv) => {
    const Z = nm === 'front' ? z0 : zm;
    const base = nm === 'top' ? (c.T.snow && o.snow !== false && y1 > c.camY - 40 ? '#eef2f6' : o.top ?? darken(col, 0.2)) : col;
    let f = P(F.q(0, 0, w, h), c.air(c.shade(base, nv, o.k ?? 1), Z, o.air ?? 1));
    // Material (material.js) über der Grundfarbe: Vorderseite o.mat (an der Ecke ausgerichtet), Seiten Putzflecken
    if (o.mat && nm !== 'top' && texBig(c, F, w, h)) { const fm = nm === 'front' ? o.mat : o.side ?? 'putz'; f += texOn(c, fm, F.q(0, 0, w, h), Z, o.matA ?? 1, ...(fm === 'ziegel' || fm === 'sichtbeton' ? F.pt(0, 0) : [0, 0])); }
    if (o.face) f += o.face(nm, F, w, h, nv, Z) ?? '';
    // Licht wie im Foto: Himmelslicht oben, Verdeckung am Fuß (steht der Quader auf dem Boden), Gegenlichtkante
    if (o.light !== false) f += faceLight(c, nm, F, w, h, Z, y0 - (c.ground ? c.ground((x0 + x1) / 2, z0) : 0) < 0.25);
    return f;
  });
}
/** Schatten eines Quaders auf den Boden (Schlag- und Kontaktschatten) */
export function shadowBox(c, x0, x1, z0, z1, h, Y = 0, a = 0.4) {
  c.shadowOn(castBox(c, x0, x1, z0, z1, h, Y) + contact(c, (x0 + x1) / 2, Y, (z0 + z1) / 2, (x1 - x0) * 1.05, z1 - z0, a) + (h > 1.8 ? aoFoot(c, x0, x1, z0, Y, a, Math.min(1.2, 0.35 + h * 0.12)) : ''));
}

/** Säule (Zylinder) von Y0 bis Y1 bei (X, Z), Durchmesser d: Rundung nach Lichtseite, Basis und Kapitell */
export function column(c, X, Z, Y0, Y1, d, col) {
  const a = c.p(X - d / 2, Y1, Z), b = c.p(X + d / 2, Y0, Z), w = b[0] - a[0];
  const L = c.side > 0;
  const dk = lit(c, col, [0, 0, -1], Z, 0.6), lt = lighten(lit(c, col, [L ? 1 : -1, 0, -0.5], Z), 0.08);
  let s = R(a[0], a[1], w, b[1] - a[1], c.lgu([[0, L ? dk : lt], [0.35, L ? mix(dk, lt, 0.5) : lt], [0.75, L ? lt : mix(dk, lt, 0.5)], [1, L ? lt : dk]], a[0], 0, b[0], 0));
  if (w > 7) {
    // Kannelierung
    let d2 = '';
    for (let i = 1; i < 6; i++) d2 += `M${n(a[0] + (w * i) / 6)} ${n(a[1] + w * 0.4)}V${n(b[1] - w * 0.4)}`;
    s += Ln(d2, darken(col, 0.3), Math.max(0.5, w * 0.03), O(0.35));
  }
  const cap = c.sx(d * 0.22, Z);
  s += R(a[0] - w * 0.14, a[1], w * 1.28, cap, lit(c, lighten(col, 0.05), [0, 0, -1], Z)) + R(a[0] - w * 0.12, b[1] - cap, w * 1.24, cap, lit(c, darken(col, 0.05), [0, 0, -1], Z));
  return s;
}

/** Stufen vor einer Fassade: k Stufen, Breite x0…x1, oberste Stufe endet bei z1 auf Höhe hTop */
export function steps(c, x0, x1, z1, Y, hTop, k, col) {
  let s = '';
  const dz = 0.32, dh = hTop / k;
  for (let i = 0; i < k; i++) {
    const za = z1 - (k - i) * dz;
    c.foot('Stufe', (x0 + x1) / 2, Y, za);
    s += solid(c, x0 - (k - i) * 0.15, x1 + (k - i) * 0.15, Y, Y + dh * (i + 1), za, z1, col, { top: lighten(col, 0.06) });
  }
  return s;
}

/**
 * Tür auf einer Vorderseite: Mitte X, Breite w (m), Höhe 2,1 m (Doppeltür 2,1–2,4 m); Glas oder Holz, nachts Licht.
 * Meldet die Höhe für die Größenprüfung.
 */
export function door(c, X, Y, Z, w = 1.0, o = {}) {
  const h = o.h ?? 2.1;
  c.dim(o.name ?? 'Tür', X, Y, Z, Y + h);
  const T = c.T, frame = c.air(o.frame ?? '#3a3d44', Z, 0.7);
  const glassC = T.night || (o.lit && T.lamps) ? '#ffd690' : o.glass === false ? (o.col ?? '#6a4a32') : mix('#2a3550', T.sky[2], 0.35);
  let s = rq(c, X - w / 2 - 0.08, Y, X + w / 2 + 0.08, Y + h + 0.1, Z, frame) + rq(c, X - w / 2, Y, X + w / 2, Y + h, Z, c.air(glassC, Z, 0.6));
  if (o.glass !== false) s += rq(c, X - 0.03, Y, X + 0.03, Y + h, Z, frame) + rq(c, X - w / 2, Y + h * 0.5, X + w / 2, Y + h * 0.52, Z, frame, O(0.6));
  else s += rq(c, X - w / 2 + 0.12, Y + h * 0.55, X + w / 2 - 0.12, Y + h - 0.15, Z, darken(c.air(glassC, Z), 0.12)) + rq(c, X - w / 2 + 0.12, Y + 0.2, X + w / 2 - 0.12, Y + h * 0.48, Z, darken(c.air(glassC, Z), 0.12));
  if ((T.night || T.lamps) && o.light !== false) c.lights.push([c.p(X, Y + 1, Z)[0], c.p(X, Y + 1, Z)[1], c.p(X, Y, Z)[1], '#ffd690']);
  return s;
}

/** Fensterraster auf einer Vorderseite (Breite x0…x1, Geschosse ab y0 alle dy, Fenster ww × wh), nachts teils hell */
export function grid(c, x0, x1, y0, y1, Z, r, o = {}) {
  const dx = o.dx ?? 3, dy = o.dy ?? 3.4, ww = o.ww ?? 1.4, wh = o.wh ?? 1.8;
  const cols = Math.max(1, Math.floor((x1 - x0) / dx)), rows = Math.max(1, Math.floor((y1 - y0) / dy));
  const sx = (x1 - x0 - cols * dx) / 2;
  if (c.sx(ww, Z) < 1) return '';
  let off = '', sill = '';
  const on = [], lit2 = o.lit ?? c.T.win, rw = c.T.night && r.fork ? r.fork(`licht${x0}|${y0}|${Z}`) : null;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = x0 + sx + i * dx + (dx - ww) / 2, b = y0 + j * dy;
    if (o.skip?.(a, b, ww, wh)) continue;
    if (r() < lit2) on.push([a, b, ww, wh]); else off += rqd(c, a, b, a + ww, b + wh, Z);
    if (!c.lite || c.sx(ww, Z) > 4) sill += rqd(c, a - 0.08, b - 0.14, a + ww + 0.08, b, Z);
  }
  const glass = o.glass ?? (c.T.night ? '#1a2240' : mix(c.T.sky[2], '#2a3550', 0.45));
  return P(off, c.air(glass, Z, 0.85)) + litRooms(c, on, (a, b, a2, b2) => rqd(c, a, b, a2, b2, Z), Z, c.sx(ww, Z), rw, 0.4, { office: !!o.office }) + (sill ? P(sill, c.air(o.sill ?? '#e8e2d6', Z, 0.85), O(0.8)) : '');
}

/** Glasfassade (Vorhangfassade) auf einer Fläche F (Breite w, Höhe h) mit Himmelsspiegelung und Pfosten */
export function curtain(c, F, w, h, Z, o = {}) {
  const T = c.T, p0 = F.pt(0, h), p1 = F.pt(0, 0);
  // Vorderseite (parallel zur Bildebene): Glas wie fotografiert (material.js: Himmel, Gegenüber, Scheiben, Rahmen)
  const front = Math.abs(F.pt(w, 0)[1] - p1[1]) < 0.5;
  let s = front ? glassFace(c, F, w, h, Z, { col: o.col ?? '#5f7f9c', dx: o.dx ?? 1.5, dy: o.dy ?? 3.6, r: o.r?.fork?.('glas') }) : P(F.q(0, 0, w, h), c.air(mix(o.col ?? '#5f7f9c', T.sky[1], 0.35), Z));
  if (front) return s + curtainLights(c, F, w, h, Z, o);
  s += P(F.q(0, 0, w, h), c.lgu([[0, lighten(T.sky[2], 0.12), T.night ? 0.12 : 0.6], [0.6, T.sky[1], 0.2], [1, darken(T.sky[0], 0.25), 0.45]], 0, p0[1], 0, p1[1]));
  const kx = Math.max(2, Math.round(w / (o.dx ?? 1.5))), ky = Math.max(2, Math.round(h / (o.dy ?? 3.6)));
  if (c.sx(o.dx ?? 1.5, Z) > 2.2) {
    let m = '';
    for (let i = 1; i < kx; i++) { const a = F.pt((w * i) / kx, 0), b = F.pt((w * i) / kx, h); m += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let j = 1; j < ky; j++) { const a = F.pt(0, (h * j) / ky), b = F.pt(w, (h * j) / ky); m += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(m, c.air('#2a3440', Z, 0.7), Math.max(0.5, c.sx(0.08, Z)), O(0.75));
  }
  return s + curtainLights(c, F, w, h, Z, o);
}
/** erleuchtete Büros hinter der Glasfassade: einzelne Felder hell */
function curtainLights(c, F, w, h, Z, o) {
  const T = c.T, kx = Math.max(2, Math.round(w / (o.dx ?? 1.5))), ky = Math.max(2, Math.round(h / (o.dy ?? 3.6)));
  let s = '';
  if (T.night || T.win > 0.15) {
    // erleuchtete Büros: einzelne Felder hell
    // Räume hinter dem Glas wie bei den Fensterbändern: Lichtfarbe je Raum, Deckenleuchten, Schreibtische
    const on = [];
    const rr = o.r;
    for (let j = 0; j < ky; j++) for (let i = 0; i < kx; i++) if (rr && rr() < T.win * 0.9) on.push([(w * i) / kx + 0.1, (h * j) / ky + 0.4, w / kx - 0.2, h / ky - 0.9]);
    if (on.length) s += G(litRooms(c, on, F.q, Z, c.sx(w / kx, Z), T.night && rr?.fork ? rr.fork('licht') : null, 0.4, { office: true }), T.night ? '' : 'opacity=".7"');
  }
  return s;
}

/** Markise über einem Schaufenster: am Mauerwerk (z0) auf Höhe y1, schräg nach vorn bis z0 − dz auf Höhe y0 */
export function awning(c, x0, x1, z0, y1, dz, drop, col, stripes = true) {
  const yb = y1 - drop;
  let s = P(dq([c.p(x0, y1, z0), c.p(x1, y1, z0), c.p(x1, yb, z0 - dz), c.p(x0, yb, z0 - dz)]), c.air(c.shade(col, [0, 0.7, -0.7]), z0));
  if (stripes) {
    let d = '';
    const k = Math.max(3, Math.round((x1 - x0) / 0.5));
    for (let i = 0; i < k; i += 2) { const a = x0 + ((x1 - x0) * i) / k, b = x0 + ((x1 - x0) * (i + 1)) / k; d += dq([c.p(a, y1, z0), c.p(b, y1, z0), c.p(b, yb, z0 - dz), c.p(a, yb, z0 - dz)]); }
    s += P(d, '#ffffff', O(0.55));
  }
  // Volant vorn
  s += rq(c, x0, yb - 0.28, x1, yb, z0 - dz, c.air(c.shade(darken(col, 0.1), [0, 0, -1]), z0 - dz));
  return s;
}

/** Logo der Firma (aus dem Bildzeichen) auf einer Vorderseite, Mitte (X, Y), Kantenlänge size (m); Kürzel darunter */
export function logoFront(c, cue, X, Y, Z, size, o = {}) {
  if (!cue?.logo) return '';
  const [x, y] = c.p(X, Y, Z), sz = c.sx(size, Z);
  if (sz < 6) return '';
  let s = '';
  if (o.plate) s += R(x - sz * 0.62, y - sz * 0.62, sz * 1.24, sz * (cue.ticker ? 1.75 : 1.24), o.plate, O(0.92));
  s += `<svg x="${n(x - sz / 2)}" y="${n(y - sz / 2)}" width="${n(sz)}" height="${n(sz)}" viewBox="0 0 40 40">${cue.logo}</svg>`;
  if (cue.ticker && o.ticker !== false) {
    const fs = sz * 0.36;
    s += `<text x="${n(x)}" y="${n(y + sz * 0.5 + fs * 1.05)}" text-anchor="middle" font-size="${n(fs)}" font-weight="800" ${FONT} fill="${o.tcol ?? '#ffffff'}" letter-spacing=".04em">${esc(cue.ticker)}</text>`;
  }
  return s;
}
/** Hauszeichen ohne Firmenlogo: Kreis mit Welle bzw. Rauten (erfunden), Mitte (X, Y), Durchmesser size */
export function mark(c, X, Y, Z, size, col, r) {
  const [x, y] = c.p(X, Y, Z), rr = c.sx(size / 2, Z);
  if (rr < 2) return '';
  const k = r ? r.int(0, 2) : 0;
  let s = C(x, y, rr, col);
  if (k === 0) s += `<path d="M${n(x - rr * 0.55)} ${n(y + rr * 0.1)}q${n(rr * 0.28)} ${n(-rr * 0.4)} ${n(rr * 0.55)} 0t${n(rr * 0.55)} 0" stroke="#ffffff" stroke-width="${n(rr * 0.2)}" fill="none" stroke-linecap="round"/>`;
  else if (k === 1) s += `<path d="M${n(x)} ${n(y - rr * 0.6)}L${n(x + rr * 0.5)} ${n(y)}L${n(x)} ${n(y + rr * 0.6)}L${n(x - rr * 0.5)} ${n(y)}z" fill="#ffffff"/>`;
  else s += C(x, y, rr * 0.55, 'none', ` stroke="#ffffff" stroke-width="${n(rr * 0.2)}"`);
  return s;
}

/** Fahnenmast mit Fahne (weht im Wind) an Weltpunkt (X, Z) auf Boden Y; hm Masthöhe */
export function mastFlag(c, X, Y, Z, hm, col) {
  c.foot('Fahnenmast', X, Y, Z);
  c.shadowOn(castPole(c, X, Z, hm, 0.12, Y));
  const [x, y] = c.p(X, Y, Z), top = c.p(X, Y + hm, Z), w = Math.max(1, c.sx(0.12, Z));
  const fw = c.sx(1.8, Z) * (0.6 + Math.abs(c.wind) * 0.5), fh = c.sx(1.15, Z), dir = c.wind >= 0 ? 1 : -1, wv = fh * 0.16 * (0.4 + Math.abs(c.wind));
  const d = `M${n(x)} ${n(top[1] + 1)}q${n(dir * fw / 2)} ${n(-wv)} ${n(dir * fw)} ${n(wv * 0.4)}v${n(fh)}q${n(-dir * fw / 2)} ${n(-wv)} ${n(-dir * fw)} ${n(-wv * 0.4)}z`;
  return R(x - w / 2, top[1], w, y - top[1], c.air('#c8ccd2', Z, 0.6)) + P(d, c.air(col, Z, 0.7)) + P(d, c.lgu([[0, '#000', 0.12], [0.5, '#fff', 0.1], [1, '#000', 0.15]], x, 0, x + dir * fw, 0));
}

/** Zaun (Stabgitter) entlang x0…x1 bei Tiefe Z, Höhe h */
export function fence(c, x0, x1, Z, Y, h, col = '#5a606a') {
  const cc = c.air(col, Z, 0.8);
  let posts = '', bars = '';
  const step = 2.5;
  for (let x = x0; x <= x1 + 0.01; x += step) { c.foot('Zaunpfosten', x, Y, Z); posts += rqd(c, x - 0.05, Y, x + 0.05, Y + h + 0.05, Z); }
  if (c.sx(0.12, Z) > 0.8) for (let x = x0; x <= x1; x += 0.14) { const a = c.p(x, Y + 0.08, Z), b = c.p(x, Y + h, Z); bars += `M${n(a[0])} ${n(a[1])}V${n(b[1])}`; }
  const rail = rqd(c, x0, Y + h - 0.12, x1, Y + h - 0.04, Z) + rqd(c, x0, Y + 0.12, x1, Y + 0.2, Z);
  return Ln(bars, cc, Math.max(0.4, c.sx(0.025, Z)), O(0.8)) + P(posts + rail, cc);
}

/** Schranke an einem Pfosten: Baum waagerecht (geschlossen) oder hochgeklappt */
export function barrier(c, X, Y, Z, len, open = false) {
  c.foot('Schranke', X, Y, Z);
  let s = rq(c, X - 0.18, Y, X + 0.18, Y + 1.0, Z, lit(c, '#e8e4dc', [0, 0, -1], Z));
  const a = c.p(X, Y + 0.95, Z);
  const e = open ? c.p(X + 0.35, Y + 0.95 + len * 0.95, Z) : c.p(X + len, Y + 0.95, Z);
  const w = Math.max(1, c.sx(0.1, Z));
  s += Ln(`M${n(a[0])} ${n(a[1])}L${n(e[0])} ${n(e[1])}`, '#f2efe6', w * 1.2);
  // rote Felder
  let d = '';
  for (let t = 0.1; t < 1; t += 0.22) d += `M${n(a[0] + (e[0] - a[0]) * t)} ${n(a[1] + (e[1] - a[1]) * t)}L${n(a[0] + (e[0] - a[0]) * (t + 0.11))} ${n(a[1] + (e[1] - a[1]) * (t + 0.11))}`;
  return s + Ln(d, '#d2483f', w * 1.2);
}

/**
 * Einkaufswagen in Seitenansicht bei (X, Z), Griff zur Seite dir; echte Größe: 1,0 m hoch, 0,9 m lang.
 * Meldet Fuß und Höhe (Größenprüfung).
 */
export function cart(c, X, Z, dir = 1, o = {}) {
  const Y = c.ground(X, Z);
  c.foot('Einkaufswagen', X, Y, Z);
  c.dim('Einkaufswagen', X, Y, Z, Y + 1.0);
  c.shadowOn(contact(c, X, Y, Z, 1.0, 0.6, 0.3) + castBox(c, X - 0.45, X + 0.45, Z - 0.28, Z + 0.28, 0.95, Y));
  const p = (u, v) => c.p(X + dir * u, Y + v, Z);
  const col = c.air(o.col ?? '#a8b0b8', Z, 0.6), lw = Math.max(0.5, c.sx(0.025, Z));
  // Korb: oben 0,9 m lang (0,35 … 1,0 m Höhe), unten schmaler
  const t0 = p(-0.45, 0.98), t1 = p(0.42, 0.98), b1 = p(0.3, 0.42), b0 = p(-0.4, 0.42);
  let s = '';
  if (o.goods) s += P(dq([p(-0.38, 0.86), p(-0.1, 1.08), p(0.2, 1.0), p(0.36, 0.86), p(0.3, 0.5), p(-0.36, 0.5)]), c.air(o.goods, Z, 0.6));
  s += P(dq([t0, t1, b1, b0]), col, O(0.18));
  let g = `M${n(t0[0])} ${n(t0[1])}L${n(t1[0])} ${n(t1[1])}L${n(b1[0])} ${n(b1[1])}L${n(b0[0])} ${n(b0[1])}z`;
  if (c.sx(0.1, Z) > 1.2) {
    for (let i = 1; i < 6; i++) { const t = i / 6, a = [t0[0] + (t1[0] - t0[0]) * t, t0[1]], b = [b0[0] + (b1[0] - b0[0]) * t, b0[1]]; g += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let j = 1; j < 3; j++) { const v = 0.42 + (0.98 - 0.42) * j / 3, a = p(-0.45 + 0.05 * (1 - j / 3), v), b = p(0.3 + 0.12 * j / 3, v); g += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  }
  // Griff, Gestell, Räder
  const hg = p(-0.52, 1.0), hb = p(-0.45, 0.95), f0 = p(-0.4, 0.12), f1 = p(0.32, 0.12);
  g += `M${n(hb[0])} ${n(hb[1])}L${n(hg[0])} ${n(hg[1])}M${n(b0[0])} ${n(b0[1])}L${n(f0[0])} ${n(f0[1])}M${n(b1[0])} ${n(b1[1])}L${n(f1[0])} ${n(f1[1])}M${n(f0[0])} ${n(f0[1])}L${n(f1[0])} ${n(f1[1])}`;
  s += Ln(g, col, lw, ' stroke-linejoin="round"');
  s += Ln(`M${n(hg[0])} ${n(hg[1])}l${n(dir * -c.sx(0.02, Z))} 0`, c.air(o.handle ?? '#c0392b', Z, 0.6), lw * 3, ' stroke-linecap="round"');
  const wr = Math.max(0.8, c.sx(0.06, Z));
  for (const u of [-0.38, 0.3]) { const q = p(u, 0.06); s += C(q[0], q[1], wr, '#1e1e22'); }
  return s;
}

/** Kiste (Paket) oder Palette mit Kartons */
export function crate(c, X, Z, w, h, d, col, Y = c.ground(X, Z)) {
  c.foot('Kiste', X, Y, Z);
  shadowBox(c, X - w / 2, X + w / 2, Z, Z + d, h, Y, 0.3);
  return solid(c, X - w / 2, X + w / 2, Y, Y + h, Z, Z + d, col, { top: lighten(col, 0.1), snow: false, face: (nm, F, fw, fh) => (nm === 'front' && c.sx(fw, Z) > 8 ? P(F.q(fw * 0.45, 0, fw * 0.55, fh), darken(col, 0.18), O(0.6)) : '') });
}

/** Feuertonne mit Flammen und Lichtschein (Streikposten am Abend) */
export function fireBarrel(c, X, Z) {
  const Y = c.ground(X, Z);
  c.foot('Feuertonne', X, Y, Z);
  c.dim('Feuertonne', X, Y, Z, Y + 0.9);
  c.shadowOn(contact(c, X, Y, Z, 0.8, 0.6, 0.35));
  const a = c.p(X - 0.3, Y + 0.9, Z), b = c.p(X + 0.3, Y, Z), w = b[0] - a[0];
  let s = R(a[0], a[1], w, b[1] - a[1], c.lgu([[0, '#2a2a2e'], [0.5, '#4a4a50'], [1, '#1e1e22']], a[0], 0, b[0], 0));
  s += Ln(`M${n(a[0])} ${n(a[1] + (b[1] - a[1]) * 0.33)}h${n(w)}M${n(a[0])} ${n(a[1] + (b[1] - a[1]) * 0.66)}h${n(w)}`, '#5a5a60', Math.max(0.5, w * 0.05));
  const fh = c.sx(0.55, Z);
  s += `<path d="M${n(a[0] + w * 0.1)} ${n(a[1])}Q${n(a[0] + w * 0.2)} ${n(a[1] - fh * 0.6)} ${n(a[0] + w * 0.4)} ${n(a[1] - fh)}Q${n(a[0] + w * 0.5)} ${n(a[1] - fh * 0.5)} ${n(a[0] + w * 0.65)} ${n(a[1] - fh * 0.8)}Q${n(a[0] + w * 0.8)} ${n(a[1] - fh * 0.3)} ${n(a[0] + w * 0.9)} ${n(a[1])}z" fill="#ff9a3a"/>`;
  s += `<path d="M${n(a[0] + w * 0.3)} ${n(a[1])}Q${n(a[0] + w * 0.4)} ${n(a[1] - fh * 0.45)} ${n(a[0] + w * 0.5)} ${n(a[1] - fh * 0.6)}Q${n(a[0] + w * 0.6)} ${n(a[1] - fh * 0.3)} ${n(a[0] + w * 0.7)} ${n(a[1])}z" fill="#ffe28a"/>`;
  s += glow({ ...c, L: 3 }, (a[0] + b[0]) / 2, a[1] - fh * 0.3, c.sx(2.2, Z), '#ff9a3a', '#fff0c0', 0.8);
  c.lights.push([(a[0] + b[0]) / 2, a[1], b[1], '#ff9a3a']);
  return s;
}

/** Warndreieck auf einem Pfosten (Fuß auf dem Boden), Höhe 1,4 m */
export function warnTri(c, X, Z) {
  const Y = c.ground(X, Z);
  c.foot('Warnschild', X, Y, Z);
  const a = c.p(X, Y, Z), t = c.p(X, Y + 1.45, Z), m = c.p(X, Y + 0.85, Z), w = c.sx(0.75, Z);
  let s = Ln(`M${n(a[0])} ${n(a[1])}V${n(m[1])}`, '#4a4f58', Math.max(0.8, c.sx(0.05, Z)));
  s += P(`M${n(t[0])} ${n(t[1])}L${n(t[0] + w / 2)} ${n(m[1])}H${n(t[0] - w / 2)}z`, '#d2483f') + P(`M${n(t[0])} ${n(t[1] + w * 0.16)}L${n(t[0] + w * 0.36)} ${n(m[1] - w * 0.06)}H${n(t[0] - w * 0.36)}z`, '#ffffff');
  s += R(t[0] - w * 0.04, t[1] + w * 0.3, w * 0.08, w * 0.24, '#1d2433') + C(t[0], m[1] - w * 0.13, w * 0.045, '#1d2433');
  return s;
}

/** Absperrband zwischen Pfosten (x0…x1 bei Tiefe Z), Pfosten stehen auf dem Boden */
export function tapeLine(c, x0, x1, Z, Y = c.ground(x0, Z)) {
  let s = '';
  const k = Math.max(1, Math.round((x1 - x0) / 2.5));
  for (let i = 0; i <= k; i++) { const x = x0 + ((x1 - x0) * i) / k; c.foot('Absperrpfosten', x, Y, Z); s += rq(c, x - 0.04, Y, x + 0.04, Y + 1.0, Z, c.air('#c0392b', Z, 0.6)); }
  const a = c.p(x0, Y + 0.9, Z), b = c.p(x1, Y + 0.9, Z), h = Math.max(1, c.sx(0.08, Z));
  s += R(a[0], a[1] - h / 2, b[0] - a[0], h, '#ffffff');
  let d = '';
  for (let x = a[0]; x < b[0]; x += h * 4) d += `M${n(x)} ${n(a[1] + h / 2)}l${n(h * 1.6)} ${n(-h)}h${n(h * 1.6)}l${n(-h * 1.6)} ${n(h)}z`;
  return s + P(d, '#d2483f');
}

/** Lkw (Zugmaschine mit Koffer) in Seitenansicht bei (X, Z), Fahrtrichtung dir; 4 m hoch, 16 m lang */
export function truck(c, X, Z, dir, col, r) {
  const Y = c.ground(X, Z);
  c.foot('Lkw', X, Y, Z);
  c.dim('Lkw', X, Y, Z, Y + 4);
  const L = 16, x0 = X - L / 2, x1 = X + L / 2;
  shadowBox(c, x0, x1, Z, Z + 2.5, 4, Y, 0.45);
  const cabX0 = dir > 0 ? x1 - 2.6 : x0, cabX1 = cabX0 + 2.6, trX0 = dir > 0 ? x0 : x0 + 3, trX1 = dir > 0 ? x1 - 3 : x1;
  let s = solid(c, trX0, trX1, Y + 1.1, Y + 4, Z, Z + 2.5, '#e8e6e0', { face: (nm, F, w, h) => (nm === 'front' ? P(F.q(0.4, 1.0, w - 0.4, 1.9), c.air(col, Z, 0.7)) : '') });
  s += solid(c, cabX0, cabX1, Y + 0.8, Y + 3.4, Z, Z + 2.5, col, { face: (nm, F, w, h) => (nm === 'front' ? P(F.q(dir > 0 ? 1.0 : 0.3, 1.5, dir > 0 ? 2.3 : 1.6, 2.4), c.air(mix('#2a3550', c.T.sky[2], 0.3), Z, 0.7)) : '') });
  s += rq(c, x0 + 0.5, Y + 0.6, x1 - 0.5, Y + 1.1, Z, c.air('#2a2c30', Z, 0.7));
  const wr = Math.max(1, c.sx(0.5, Z));
  for (const wx of [x0 + 1.5, x0 + 2.9, x1 - 4.5, dir > 0 ? x1 - 1.2 : x0 + 1.2]) { const q = c.p(wx, Y + 0.5, Z); s += C(q[0], q[1], wr, '#1a1a1e') + C(q[0], q[1], wr * 0.45, c.air('#9aa0a8', Z, 0.6)); }
  if (c.T.lamps) { const q = c.p(dir > 0 ? x1 : x0, Y + 1.0, Z); s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(5, c.sx(1.6, Z)), '#fff2c0', '#ffffff', 0.9); c.lights.push([q[0], q[1], c.p(X, Y, Z)[1], '#fff2c0']); }
  return s;
}

export { esc };
