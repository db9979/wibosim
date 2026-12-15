// Stufe 3: Werks- und Logistikszenen als Nachahmung echter Fotos (ersetzen die flachen Motive des alten Renderers):
// Ölfeld mit Pferdekopfpumpen, Gaslager mit Kugeltanks, Zollkontrolle am Hafen, Logistiklager mit Laderampen und
// Rechencontainer im Gewerbegebiet. Jede Szene hat Vorder-, Mittel- und Hintergrund, Menschen in Arbeitskleidung mit
// Handlung, Fahrzeuge in echten Maßen; alles steht auf dem Boden (Fußpunkt gemeldet), Schatten fallen in die
// gemeinsame Richtung. Nur fiktive Namen.
import { metalStops, metalSphere, groundTex, stains } from './material.js';
import { mix, lighten, darken, n, dq, P, R, C, E, Ln, O, glow, castPole } from './core.js';
import { solid, shadowBox, rq, rqd, textAt } from './bau3.js';
import { standing } from './figur.js';
import { boxStack, BOX, lattice, sagLine } from './anlagen.js';
import { awning } from './bau3.js';
import { worker, zNear, flat, seg, boxTruck, realTree, van, mesh, gatehouse, hall, crew, withFore, cone, parkRow } from './szenen.js';

/** Viereck aus vier Weltpunkten */
const quad = (c, pts, fill, ex = '') => P(dq(pts.map((q) => c.p(...q))), fill, ex);
/** gerade Strebe (Rechteckprofil) zwischen zwei Weltpunkten in der Ebene Z, Breite w (m) */
function strut(c, a, b, w, Z, fill) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, nx = (-dy / L) * w / 2, ny = (dx / L) * w / 2;
  return quad(c, [[a[0] + nx, a[1] + ny, Z], [b[0] + nx, b[1] + ny, Z], [b[0] - nx, b[1] - ny, Z], [a[0] - nx, a[1] - ny, Z]], fill);
}
const shaded = (c, col, Z, k = 0.85) => c.air(c.shade(col, [0, 0, -1], 0.95), Z, k);

// ================================================================================================ Ölfeld
/**
 * Pferdekopfpumpe im Profil (Schwengel quer zur Blickrichtung): Betonfundament, Bock aus drei Stützen bis zum
 * Drehpunkt, Schwengel (Doppel-T) mit Pferdekopf über dem Bohrloch und Seilschlaufe zur Polierstange, hinten
 * Getriebe mit Kurbel, Gegengewichten und zwei Pleuelstangen zum Ausgleichsbalken, Elektromotor, Bohrlochkopf mit
 * Schiebern. s: Maßstab (1 = 11 m lang, 7 m hoch), ang: Neigung des Schwengels (Grad), dir: Kopf nach rechts (1) oder links
 */
export function pumpjack(c, X, Z, s, ang, dir, r, o = {}) {
  const Y = c.ground(X, Z);
  c.foot('Pumpe', X, Y, Z);
  c.dim('Pumpe', X, Y, Z, Y + 7 * s);
  const col = o.col ?? r.pick(['#3a5a7a', '#6a4a3a', '#4a5a3a', '#c8a030', '#5a5a62']);
  const steel = shaded(c, col, Z), dkS = c.air(darken(col, 0.3), Z, 0.85), conc = c.air(c.shade('#b8b2a6', [0, 1, -0.3]), Z, 0.9);
  const u = (v) => X + dir * v * s, w = (v) => Y + v * s;
  shadowBox(c, u(-5.2) < u(5.4) ? u(-5.2) : u(5.4), u(-5.2) < u(5.4) ? u(5.4) : u(-5.2), Z - 0.6 * s, Z + 1.4 * s, 4.5 * s, Y, 0.3);
  // Fundament und Grundrahmen
  let out = solid(c, Math.min(u(-5.4), u(4.2)), Math.max(u(-5.4), u(4.2)), Y, w(0.35), Z - 0.7 * s, Z + 1.3 * s, '#b8b2a6', { snow: true });
  out += quad(c, [[u(-5.2), w(0.35), Z - 0.75 * s], [u(4.0), w(0.35), Z - 0.75 * s], [u(4.0), w(0.6), Z - 0.75 * s], [u(-5.2), w(0.6), Z - 0.75 * s]], dkS);
  // Bock: zwei vordere Stützen (A) und eine hintere Strebe, Drehpunkt bei u 0, Höhe 5,6
  const piv = [u(0.2), w(5.6)];
  out += strut(c, [u(-1.1), w(0.55)], piv, 0.28 * s, Z - 0.9 * s, steel) + strut(c, [u(1.5), w(0.55)], piv, 0.28 * s, Z - 0.9 * s, steel);
  out += strut(c, [u(-2.2), w(0.55)], piv, 0.24 * s, Z + 0.4 * s, dkS);
  out += strut(c, [u(-0.7), w(2.4)], [u(1.15), w(2.4)], 0.12 * s, Z - 0.92 * s, dkS);
  // Schwengel um den Drehpunkt geneigt
  const a = (ang * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const B = (t, h = 0) => [piv[0] + dir * (t * ca - h * sa) * s, piv[1] + (t * sa + h * ca) * s];
  // Getriebe, Motor, Kurbel mit Gegengewicht (hinten)
  const gx = -3.6, gy = 1.9, crankA = r.range(0, Math.PI * 2);
  out += solid(c, Math.min(u(gx - 0.9), u(gx + 0.9)), Math.max(u(gx - 0.9), u(gx + 0.9)), w(0.6), w(gy + 0.3), Z - 0.5 * s, Z + 0.7 * s, col, { snow: true });
  out += solid(c, Math.min(u(gx - 2.0), u(gx - 1.1)), Math.max(u(gx - 2.0), u(gx - 1.1)), w(0.6), w(1.3), Z - 0.3 * s, Z + 0.5 * s, '#4a4e56', { snow: true });
  const cp = [u(gx) + dir * Math.cos(crankA) * 1.15 * s, w(gy) + Math.sin(crankA) * 1.15 * s];
  // Kurbelarm und Gegengewicht (Kreissegment) gegenüber dem Kurbelzapfen
  const cw = [u(gx) - dir * Math.cos(crankA) * 0.9 * s, w(gy) - Math.sin(crankA) * 0.9 * s];
  out += strut(c, cp, cw, 0.32 * s, Z - 0.95 * s, dkS);
  const q = c.p(cw[0], cw[1], Z - 0.96 * s);
  out += C(q[0], q[1], c.sx(0.85 * s, Z), c.air(darken(col, 0.15), Z, 0.85)) + C(q[0], q[1], c.sx(0.55 * s, Z), steel);
  const hub = c.p(u(gx), w(gy), Z - 0.97 * s);
  out += C(hub[0], hub[1], c.sx(0.22 * s, Z), '#2a2c30');
  // Pleuel vom Kurbelzapfen zum Ausgleichsbalken am hinteren Schwengelende
  const eq = B(-4.2, -0.15);
  out += strut(c, cp, eq, 0.14 * s, Z - 1.0 * s, c.air('#2a2c30', Z, 0.85));
  // Schwengel (Doppel-T) mit Steg und Gurten
  out += quad(c, [[...B(-4.6, 0.3), Z - 0.2 * s], [...B(4.4, 0.3), Z - 0.2 * s], [...B(4.4, -0.3), Z - 0.2 * s], [...B(-4.6, -0.3), Z - 0.2 * s]], steel);
  out += quad(c, [[...B(-4.6, 0.3), Z - 0.21 * s], [...B(4.4, 0.3), Z - 0.21 * s], [...B(4.4, 0.18), Z - 0.21 * s], [...B(-4.6, 0.18), Z - 0.21 * s]], c.air(lighten(col, 0.18), Z, 0.85));
  out += quad(c, [[...B(-4.8, 0.35), Z - 0.22 * s], [...B(-3.6, 0.35), Z - 0.22 * s], [...B(-3.6, -0.4), Z - 0.22 * s], [...B(-4.8, -0.4), Z - 0.22 * s]], dkS);
  const pv = c.p(...piv, Z - 1.0 * s);
  out += C(pv[0], pv[1], c.sx(0.25 * s, Z), '#2a2c30');
  // Pferdekopf: gebogene Platte am vorderen Ende, Seilschlaufe senkrecht zur Polierstange über dem Bohrloch
  const h0 = B(4.3, 0.55), h1 = B(5.3, 0.3), h2 = B(5.5, -0.6), h3 = B(5.3, -1.5), h4 = B(4.3, -0.4);
  const hp = [h0, h1, h2, h3, h4].map((v) => c.p(...v, Z - 0.2 * s));
  out += P(`M${n(hp[0][0])} ${n(hp[0][1])}Q${n(hp[1][0])} ${n(hp[1][1])} ${n(hp[2][0])} ${n(hp[2][1])}Q${n(hp[2][0])} ${n(hp[3][1])} ${n(hp[3][0])} ${n(hp[3][1])}L${n(hp[4][0])} ${n(hp[4][1])}z`, steel);
  // Bohrloch senkrecht unter der Kopfmitte (bei waagrechtem Schwengel); Seil vom Kopf zur Polierstange
  const wx = u(0.2 + 5.5), hb = B(5.5, -0.6), top = c.p(wx, Math.min(hb[1], w(5.0)), Z - 0.25 * s), wh = c.p(wx, w(1.9), Z - 0.25 * s);
  out += Ln(`M${n(top[0])} ${n(top[1])}V${n(wh[1])}`, '#1e2024', Math.max(0.6, c.sx(0.05 * s, Z)));
  // Bohrlochkopf mit Polierstange, Schiebern und Leitung zum Boden
  out += solid(c, wx - 0.22 * s, wx + 0.22 * s, Y, w(1.25), Z - 0.2 * s, Z + 0.2 * s, '#7a7e86', { snow: true });
  out += rq(c, wx - 0.45 * s, w(0.6), wx + 0.45 * s, w(0.8), Z - 0.21 * s, c.air('#c03a2a', Z, 0.8));
  out += rq(c, wx - 0.04 * s, w(1.25), wx + 0.04 * s, w(1.9), Z - 0.22 * s, '#d8dce0');
  return out;
}

/** stehender Zylindertank (Mantel mit Rundungslicht, Dach, Leiter mit Rückenschutz), Fuß X, Z */
export function tankV(c, X, Z, Rm, Hm, col, r, label = '') {
  const Y = c.ground(X, Z);
  c.foot('Tank', X, Y, Z);
  c.dim('Tank', X, Y, Z, Y + Hm);
  shadowBox(c, X - Rm, X + Rm, Z - Rm * 0.6, Z + Rm * 0.6, Hm, Y, 0.4);
  const a = c.p(X - Rm, Y, Z), b = c.p(X + Rm, Y + Hm, Z), rx = (b[0] - a[0]) / 2, ry = Math.max(1, rx * 0.12);
  const lit = c.side ?? 1, base = shaded(c, col, Z);
  const g = c.lgu(metalStops(c, base, lit > 0, 0.7), a[0], 0, b[0], 0);
  let s = P(`M${n(a[0])} ${n(b[1])}L${n(a[0])} ${n(a[1])}A${n(rx)} ${n(ry)} 0 0 0 ${n(b[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}z`, g);
  s += E((a[0] + b[0]) / 2, b[1], rx, ry, c.air(darken(col, 0.12), Z, 0.85));
  // Ringe (Schweißnähte) und Schrift
  let d = '';
  for (let k = 1; k < 4; k++) { const y = a[1] + ((b[1] - a[1]) * k) / 4; d += `M${n(a[0])} ${n(y)}A${n(rx)} ${n(ry)} 0 0 0 ${n(b[0])} ${n(y)}`; }
  s += Ln(d, c.air(darken(col, 0.22), Z, 0.85), Math.max(0.4, c.sx(0.04, Z)), O(0.6));
  if (label && c.sx(0.6, Z) > 5) s += textAt(c, X, Y + Hm * 0.55, Z - Rm * 0.98, Rm * 0.32, label, c.air('#2a3a4a', Z, 0.8), { weight: 800 });
  // Leiter auf der Lichtseite
  const lx = X + lit * Rm * 0.62;
  s += rq(c, lx - 0.25, Y + 0.6, lx - 0.2, Y + Hm, Z - Rm * 0.8, c.air('#4a4e56', Z, 0.8)) + rq(c, lx + 0.2, Y + 0.6, lx + 0.25, Y + Hm, Z - Rm * 0.8, c.air('#4a4e56', Z, 0.8));
  if (c.sx(0.3, Z) > 2) { let rr = ''; for (let y = Y + 0.9; y < Y + Hm; y += 0.35) rr += rqd(c, lx - 0.2, y, lx + 0.2, y + 0.05, Z - Rm * 0.8); s += P(rr, c.air('#4a4e56', Z, 0.8)); }
  s += rq(c, X - Rm, Y + Hm, X + Rm, Y + Hm + 0.9, Z - Rm * 0.2, 'none', ` stroke="${c.air('#d8a02a', Z, 0.8)}" stroke-width="${n(Math.max(0.5, c.sx(0.06, Z)))}"`);
  return s;
}

/** Pick-up des Feldservice (Kabine, Ladefläche, Rundumleuchte) */
function pickup(c, X, Z, dir, col, r, label = '') {
  const Y = c.ground(X, Z), L = 5.3, x0 = X - L / 2, x1 = X + L / 2, wd = 1.9;
  c.foot('Pick-up', X, Y, Z);
  c.dim('Pick-up', X, Y, Z, Y + 1.85);
  shadowBox(c, x0, x1, Z, Z + wd, 1.9, Y, 0.45);
  const cab0 = dir > 0 ? X - 0.2 : x0 + 0.9, cab1 = cab0 + 1.9;
  let s = solid(c, x0, x1, Y + 0.4, Y + 1.15, Z, Z + wd, col, { snow: true });
  s += solid(c, cab0, cab1, Y + 1.15, Y + 1.85, Z + 0.1, Z + wd - 0.1, col, { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.15, 0.08, w - 0.15, 0.62), c.air(mix('#2a3550', c.T.sky[2] ?? '#bcd', 0.35), Z, 0.7)) : '') });
  s += rq(c, x0 + 0.1, Y + 0.45, x1 - 0.1, Y + 0.5, Z - 0.01, c.air('#2a2c30', Z, 0.8));
  if (label) s += textAt(c, (cab0 + cab1) / 2, Y + 0.62, Z - 0.02, 0.2, label, c.air('#2a2c30', Z, 0.7), { weight: 800 });
  const wr = Math.max(1, c.sx(0.38, Z));
  for (const wx of [x0 + 0.9, x1 - 0.9]) { const q = c.p(wx, Y + 0.38, Z - 0.02); s += C(q[0], q[1], wr, '#1a1a1e') + C(q[0], q[1], wr * 0.45, c.air('#9aa0a8', Z, 0.6)); }
  const lb = c.p((cab0 + cab1) / 2, Y + 1.95, Z + 0.9);
  s += R(lb[0] - c.sx(0.25, Z), lb[1] - c.sx(0.08, Z), c.sx(0.5, Z), c.sx(0.1, Z), '#f29a1e');
  return s;
}

/**
 * Ölfeld: große Pumpe auf ihrem Platz aus Schotter im Mittelgrund, weitere Pumpen über die Ebene verteilt, Tanklager mit
 * zwei Tanks, Feldweg mit Pick-up, zwei Techniker am Bohrlochkopf (einer liest den Druck ab), Leitungen am Boden.
 */
function oilItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, dir = r.sign(), s = pl.dims.w / 11;
  const gravel = c.air(c.shade(T.snow ? '#e6eaee' : '#b8a888', [0, 1, 0]), Z0, 0.9);
  let ground = flat(c, [[X - 9, Z0 - 6], [X + 9, Z0 - 6], [X + 9, Z0 + 5], [X - 9, Z0 + 5]], 0.006, gravel);
  if (!T.snow) ground += groundTex(c, 'stein', Z0 - 6, Z0 + 5, 0.007, { x: X, half: 9 }) + stains(c, r.fork('oel'), Z0 - 5, Z0 + 4, 0.007, { k: 4, x: X, xr: 7, r0: 0.5, r1: 1.8, light: 0, dark: 1.6 });
  // Feldweg vom Bildrand zum Platz
  const za = Math.max(zNear(c, 0, 0) * 1.05, 2.5), wx = X - dir * 6;
  ground += flat(c, [[wx - 2 - dir * 10, za], [wx + 2 - dir * 10, za], [wx + 1.6, Z0 - 6], [wx - 1.6, Z0 - 6]], 0.005, c.air(c.shade(T.snow ? '#e0e4e8' : '#a89878', [0, 1, 0]), Z0 * 0.6, 0.9));
  items.push({ z: Z0, f: () => pumpjack(c, X, Z0, s, r.range(-11, 11), dir, r.fork('pumpe'), { col: r.pick(['#3a5a7a', '#c8a030', '#5a5a62']) }) });
  // Tanklager weiter hinten seitlich (Leitung liegt unterirdisch)
  const Zt = Z0 + 34, Xt = X - dir * 26;
  for (const [i, dx] of [[0, 0], [1, dir * -7.5]]) items.push({ z: Zt + i * 0.4, f: () => tankV(c, Xt + dx, Zt + i * 0.4, 3.2, 7.5, i ? '#d8d4ca' : '#e4e0d6', r.fork(`t${i}`), i ? '' : 'T-12') });
  items.push({ z: Zt - 3.5, f: () => mesh(c, Math.min(Xt - 5, Xt - dir * 12.5), Math.max(Xt + 5, Xt - dir * 12.5), Zt - 3.5, 1.8, '#6a7078') });
  // weitere Pumpen über die Ebene (kleiner, in Abständen)
  const fr = r.fork('feld');
  for (let i = 0; i < 6; i++) {
    const Zf = Z0 + 24 + i * fr.range(14, 26), Xf = X + (i % 2 ? 1 : -1) * fr.range(12, 48) * (1 + i * 0.25);
    items.push({ z: Zf, f: ((rr) => () => pumpjack(c, Xf, Zf, s * rr.range(0.8, 1), rr.range(-12, 12), rr.sign(), rr))(fr.fork(`p${i}`)) });
  }
  // Pick-up am Weg, Techniker am Bohrlochkopf
  const Zv = Z0 - 4.5, Xv = X - dir * 8;
  items.push({ z: Zv, f: () => pickup(c, Xv, Zv, dir, '#e8e4dc', r.fork('wagen'), 'FELDSERVICE') });
  const wr = r.fork('techniker'), Xw = X + dir * 5.6 * s;
  items.push({ z: Z0 - 1.2, f: () => worker(c, Xw - dir * 0.9, Z0 - 1.2, wr.fork('a'), { dir: dir, m: dir, pose: 'notiz' }) });
  items.push({ z: Z0 - 1.6, f: () => worker(c, Xw + dir * 0.7, Z0 - 1.6, wr.fork('b'), { dir: -dir, m: -dir, hands: [[dir * 14, 74], [dir * -6, 60]] }) });
  const tr = r.fork('baeume');
  for (let i = 0; i < 4; i++) { const Zq = Z0 + tr.range(30, 160), Xq = X + (i % 2 ? -1 : 1) * tr.range(25, 70); items.push({ z: Zq, f: ((rr) => () => realTree(c, Xq, Zq, rr, rr.range(7, 11)))(tr.fork(`b${i}`)) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Gaslager
/** Kugelgasbehälter auf acht Stützen mit Ringleitung, Treppe außen am Mantel; Mitte X, Z, Radius Rm */
function sphereTank(c, X, Z, Rm, r) {
  const Y = c.ground(X, Z), yc = Y + Rm + 2.6;
  c.foot('Kugeltank', X, Y, Z);
  c.dim('Kugeltank', X, Y, Z, yc + Rm);
  shadowBox(c, X - Rm, X + Rm, Z - Rm * 0.7, Z + Rm * 0.7, yc + Rm * 0.6, Y, 0.4);
  const legs = c.air('#7a7e86', Z, 0.85);
  let s = '';
  for (const k of [-0.95, -0.55, 0.55, 0.95]) s += rq(c, X + k * Rm - 0.18, Y, X + k * Rm + 0.18, yc, Z - Rm * 0.3, legs);
  for (const k of [-0.95, -0.55]) s += strut(c, [X + k * Rm, Y + 0.3], [X + (k + 0.4) * Rm, yc - Rm * 0.25], 0.1, Z - Rm * 0.32, legs) + strut(c, [X - k * Rm, Y + 0.3], [X - (k + 0.4) * Rm, yc - Rm * 0.25], 0.1, Z - Rm * 0.32, legs);
  const q = c.p(X, yc, Z - Rm * 0.2), rad = c.sx(Rm, Z), lit = c.side ?? 1;
  const sh = (col) => c.air(c.shade(col, [0, 0, -1], 0.95), Z, 0.85);
  s += metalSphere(c, q[0], q[1], rad, sh('#e4e7ea'), Z);
  s += E(q[0], q[1], rad, rad * 0.08, 'none', ` stroke="${c.air('#b0b4b8', Z, 0.85)}" stroke-width="${n(Math.max(0.5, c.sx(0.05, Z)))}"`);
  // Wendeltreppe als Schräge mit Geländer, Plattform oben
  const t0 = c.p(X - lit * Rm * 1.05, Y, Z - Rm * 0.5), t1 = c.p(X - lit * Rm * 0.2, yc + Rm * 0.96, Z - Rm * 0.5);
  s += Ln(`M${n(t0[0])} ${n(t0[1])}Q${n(t0[0] - lit * rad * 0.15)} ${n((t0[1] + t1[1]) / 2)} ${n(t1[0])} ${n(t1[1])}`, c.air('#5a5e66', Z, 0.85), Math.max(0.6, c.sx(0.12, Z)));
  s += rq(c, X - Rm * 0.25, yc + Rm * 0.96, X + Rm * 0.25, yc + Rm * 1.04, Z - Rm * 0.2, c.air('#5a5e66', Z, 0.85));
  return s;
}

/** Gaslager: zwei bis drei Kugeltanks hinter Zaun, Rohrbrücke, Pförtnerhaus mit Schranke, Tankwagen, Kontrollgang */
function gasItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, k = r.int(2, 3), Rm = 7;
  const pave = c.air(c.shade(T.snow ? '#e8ecf0' : '#a8a49a', [0, 1, 0]), Z0, 0.9);
  let ground = flat(c, [[X - 40, Z0 - 8], [X + 40, Z0 - 8], [X + 40, Z0 + 24], [X - 40, Z0 + 24]], 0.006, pave);
  if (!T.snow) ground += groundTex(c, 'beton', Z0 - 8, Z0 + 24, 0.007, { x: X, half: 40 }) + stains(c, r.fork('hof'), Z0 - 7, Z0 + 20, 0.007, { k: 6, x: X, xr: 30 });
  for (let i = 0; i < k; i++) { const Xs = X + (i - (k - 1) / 2) * 18, Zs = Z0 + 4 + (i % 2) * 2; items.push({ z: Zs, f: () => sphereTank(c, Xs, Zs, Rm, r.fork(`k${i}`)) }); }
  // Rohrbrücke vor den Tanks
  items.push({ z: Z0 - 1.5, f: () => {
    let s = '';
    for (let x = X - 30; x <= X + 30; x += 7.5) { c.foot('Rohrbrücke', x, 0, Z0 - 1.5); s += rq(c, x - 0.15, 0, x + 0.15, 4.2, Z0 - 1.5, c.air('#6a6e76', Z0, 0.85)); }
    s += rq(c, X - 31, 4.0, X + 31, 4.25, Z0 - 1.55, c.air('#7a7e86', Z0, 0.85));
    for (const [y, col] of [[4.5, '#e8d040'], [4.95, '#c8ccd0'], [5.4, '#c8ccd0']]) s += rq(c, X - 31, y - 0.2, X + 31, y + 0.2, Z0 - 1.6, shaded(c, col, Z0));
    return s;
  } });
  items.push({ z: Z0 - 6, f: () => mesh(c, X - 40, X + 40, Z0 - 6, 2.2, '#5a6068', { top: true }) });
  const gx = X + r.pick([-1, 1]) * 22;
  items.push({ z: Z0 - 8, f: () => gatehouse(c, gx, Z0 - 8, 'GASLAGER NORD', r.fork('tor')) });
  // Tankwagen fährt auf das Tor zu (steht vor dem Pförtnerhaus, nicht davor überlappend)
  const sg = gx > X ? 1 : -1, xt = gx - sg * 15;
  items.push({ z: Z0 - 11, f: () => boxTruck(c, xt, Z0 - 11, sg, r.fork('lkw'), { box: '#e8e4dc', empty: true }) + tankBody(c, xt, Z0 - 11, sg) });
  crew(c, items, X - 6, Z0 - 7.2, 2, r.fork('kontrolle'), { back: true });
  return { items, ground, people: 0, keep: () => false };
}
/** Tankaufbau (liegender Zylinder) auf der Ladefläche eines Lkw (boxTruck mit empty) */
function tankBody(c, X, Z, dir) {
  const Y = c.ground(X, Z), L = 16.5, x0 = X - L / 2 + (dir > 0 ? 0.6 : 3.2), x1 = x0 + 11.6;
  const a = c.p(x0, Y + 1.3, Z), b = c.p(x1, Y + 3.7, Z), h = a[1] - b[1];
  const g = c.lgu([[0, shaded(c, '#f4f6f8', Z)], [0.4, shaded(c, '#dfe3e6', Z)], [1, shaded(c, '#9aa0a6', Z)]], 0, b[1], 0, a[1]);
  return R(a[0], b[1], b[0] - a[0], h, g, ` rx="${n(h / 2)}"`) + textAt(c, (x0 + x1) / 2, Y + 2.2, Z - 0.02, 0.5, 'FLÜSSIGGAS', c.air('#2a3a4a', Z, 0.8), { weight: 800 });
}

// ================================================================================================ Zoll
/**
 * Zollkontrolle an der Hafenausfahrt: Dach über drei Spuren auf Stützen mit Schild „ZOLL“, Kontrollhäuschen,
 * Schranken, Lkw mit Containern in der Spur, Beamtinnen und Beamte in dunkelblauer Uniform prüfen Papiere und öffnen
 * eine Containertür, Kräne des Hafens im Hintergrund.
 */
function customsItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, lanes = 3, lw = 4.2, x0 = X - (lanes * lw) / 2, x1 = X + (lanes * lw) / 2, zc0 = Z0 - 3, zc1 = Z0 + 3, Hc = 6.2;
  const asph = c.air(c.shade(T.snow ? '#dfe4ea' : '#5a5e64', [0, 1, 0]), Z0, 0.9);
  const za = Math.max(zNear(c, 0, 0) * 1.05, 2.5);
  let ground = flat(c, [[x0 - 30, za], [x1 + 30, za], [x1 + 30, Z0 + 40], [x0 - 30, Z0 + 40]], 0.004, asph);
  if (!T.snow) ground += groundTex(c, 'asphalt', za, Z0 + 40, 0.005, { x: X, half: (x1 - x0) / 2 + 30 }) + stains(c, r.fork('oel'), za, Z0 + 20, 0.005, { k: 6, x: X, xr: (x1 - x0) / 2 + 6, r0: 0.4, r1: 1.4, light: 0.4, dark: 1.3 });
  // Spurmarkierung
  let mk = '';
  for (let i = 0; i <= lanes; i++) { const x = x0 + i * lw; for (let z = za + 1; z < Z0 + 30; z += 6) mk += dq([c.p(x - 0.08, 0.01, z), c.p(x + 0.08, 0.01, z), c.p(x + 0.08, 0.01, z + 3), c.p(x - 0.08, 0.01, z + 3)]); }
  ground += P(mk, c.air('#e8e4d8', Z0, 0.8));
  // Dach auf Stützen
  items.push({ z: zc0 - 0.2, f: () => {
    let s = '';
    for (let i = 0; i <= lanes; i++) for (const zz of [zc0, zc1]) { const x = x0 + i * lw; c.foot('Stütze', x, 0, zz); s += solid(c, x - 0.2, x + 0.2, 0, Hc, zz - 0.2, zz + 0.2, '#c8ccd0', { snow: false }); }
    shadowBox(c, x0 - 1, x1 + 1, zc0 - 1, zc1 + 1, Hc + 1.2, 0, 0.3);
    const lit = T.night || T.lamps;
    s += solid(c, x0 - 1, x1 + 1, Hc, Hc + 1.2, zc0 - 1, zc1 + 1, '#e8eaec', { snow: true, face: (nm, F, w) => (nm === 'front' ? (lit ? P(F.q(0.2, 0.15, w - 0.2, 1.1), '#e8eef4', O(0.92)) : '') + P(F.q(0, 0, w, 0.25), c.air('#1f4f7a', zc0, 0.8)) : '') });
    s += textAt(c, X, Hc + 0.32, zc0 - 1.02, 0.7, 'ZOLL · WIBORIEN', lit ? '#1f4f7a' : c.air('#1f4f7a', zc0, 0.8), { weight: 800, ls: 2 });
    // Deckenleuchten unter dem Dach (nachts)
    if (lit) for (let i = 0; i < lanes; i++) { const q = c.p(x0 + (i + 0.5) * lw, Hc - 0.05, zc0 + 1); s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(5, c.sx(2.2, zc0)), '#fff4d8', '#ffffff', 0.8); c.lights.push([q[0], q[1], c.p(0, 0, zc0 + 1)[1], '#fff4d8']); }
    // Ampeln und Spurschilder unter dem Dach
    for (let i = 0; i < lanes; i++) {
      const xm = x0 + (i + 0.5) * lw, q = c.p(xm, Hc - 0.5, zc0 - 0.9), rr = Math.max(1, c.sx(0.18, zc0));
      s += rq(c, xm - 0.5, Hc - 0.9, xm + 0.5, Hc - 0.1, zc0 - 0.88, c.air('#1e2024', zc0, 0.8));
      s += C(q[0] - rr * 1.3, q[1], rr, i === 1 ? '#3fd18a' : '#5a2a2a') + C(q[0] + rr * 1.3, q[1], rr, i === 1 ? '#2a3a2a' : '#ff4a3a');
      if (c.mirror == null && i !== 1) c.hooks.push({ t: 'led', x: q[0] + rr * 1.3, y: q[1], r: rr * 1.6, col: '#ff4a3a' });
    }
    return s;
  } });
  // Kontrollhäuschen zwischen den Spuren (Inseln mit Bordstein)
  for (let i = 1; i < lanes; i++) {
    const xb = x0 + i * lw;
    items.push({ z: zc0 + 0.4, f: () => {
      c.foot('Häuschen', xb, 0, zc0 + 0.4);
      shadowBox(c, xb - 0.8, xb + 0.8, zc0 + 0.4, zc0 + 2.6, 2.7, 0, 0.4);
      let s = solid(c, xb - 0.9, xb + 0.9, 0, 0.18, zc0 - 0.6, zc1, '#c8c4bc', { snow: true });
      s += solid(c, xb - 0.75, xb + 0.75, 0.18, 2.7, zc0 + 0.4, zc0 + 2.6, '#e4e6e8', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.12, 1.0, w - 0.12, 2.2), c.air(mix('#33465a', T.sky[2] ?? '#9ab', 0.3), zc0, 0.8)) + ((T.night || T.lamps) ? P(F.q(0.2, 1.1, w - 0.2, 2.1), '#f2d79a', O(0.8)) : '') : '') });
      return s;
    } });
  }
  // Schranken vor den Spuren (rot-weiß), mittlere offen
  items.push({ z: zc0 - 1.4, f: () => {
    let s = '';
    for (let i = 0; i < lanes; i++) {
      const xs = x0 + i * lw + 0.4, Zs = zc0 - 1.4, open = i === 1;
      c.foot('Schranke', xs, 0, Zs);
      s += solid(c, xs - 0.15, xs + 0.15, 0, 1.1, Zs - 0.15, Zs + 0.15, '#e8e4dc', { snow: true });
      const a = c.p(xs, 1.0, Zs - 0.2), b = open ? c.p(xs + 0.6, 4.2, Zs - 0.2) : c.p(xs + lw - 0.6, 1.0, Zs - 0.2), wq = Math.max(1, c.sx(0.1, Zs));
      const id = c.def(`schr${n(wq * 10)}`, (id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(wq * 8)}" height="${n(wq * 8)}" patternTransform="rotate(${open ? 0 : 0})"><rect width="${n(wq * 4)}" height="${n(wq * 8)}" fill="#d8302a"/><rect x="${n(wq * 4)}" width="${n(wq * 4)}" height="${n(wq * 8)}" fill="#f4f2ec"/></pattern>`);
      s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, `url(#${id})`, wq * 1.6);
    }
    return s;
  } });
  // Lkw mit Containern in den Spuren (Fahrtrichtung zur Kamera: Front sichtbar), einer wird geprüft
  const tr = r.fork('lkw');
  for (let i = 0; i < lanes; i++) {
    const xm = x0 + (i + 0.5) * lw;
    for (let j = 0; j < (i === 1 ? 1 : 2); j++) {
      const Zt = zc0 + (i === 1 ? -4.5 : 1.2 + j * 19), rr = tr.fork(`t${i}${j}`);
      items.push({ z: Zt, f: () => frontTruck(c, xm, Zt, rr) });
    }
  }
  // Beamte: eine prüft Papiere am Fahrerhaus, einer geht mit Klemmbrett, eine öffnet die Containertür
  const br = r.fork('beamte'), uni = { coat: '#1e2a44', pants: '#1a2030', cap: '#1e2a44' };
  const xm = x0 + 1.5 * lw;
  items.push({ z: zc0 - 6.6, f: () => standing(c, xm - 1.9, zc0 - 6.6, br.fork('a'), { ...uni, dir: 1, m: 1, hands: [[12, 92], [-8, 60]] }) });
  items.push({ z: zc0 - 9.5, f: () => standing(c, xm + 3.2, zc0 - 9.5, br.fork('b'), { ...uni, dir: -1, m: -1, pose: 'notiz' }) });
  items.push({ z: zc0 - 8.2, f: () => standing(c, xm - 3.6, zc0 - 8.2, br.fork('c'), { ...uni, back: true, pose: 'zeigen', m: 1 }) });
  // Hafenkräne und Containerstapel im Hintergrund
  const hr = r.fork('hafen');
  for (let i = 0; i < 3; i++) { const Zk = Z0 + 70 + i * 14, Xk = X + (i - 1) * 34 + hr.range(-4, 4); items.push({ z: Zk, f: () => craneFar(c, Xk, Zk, hr.pick(['#c0392b', '#2f6e9a', '#d8a02a'])) }); }
  items.push({ z: Z0 + 50, f: () => boxStack(c, X - 50, X - 12, 0, Z0 + 50, Z0 + 56, 3, hr.fork('stapel')) + boxStack(c, X + 14, X + 50, 0, Z0 + 52, Z0 + 58, 2, hr.fork('stapel2')) });
  for (const sd of [-1, 1]) for (let i = 0; i < 2; i++) items.push({ z: zc0 - 3 - i * 2, f: () => cone(c, X + sd * (lanes * lw / 2 + 0.8), zc0 - 3 - i * 2) });
  return { items, ground, people: 0, keep: () => false };
}
/** Sattelzug von vorn: Fahrerhaus mit Scheibe, Kühlergrill, Scheinwerfer; dahinter der Container (Front sichtbar) */
function frontTruck(c, X, Z, r) {
  const Y = c.ground(X, Z), wd = 2.5, cab = r.pick(['#c0392b', '#2f5d8a', '#e8e4dc', '#3f7a52', '#d8a02a', '#3a3a40']);
  c.foot('Lkw', X, Y, Z);
  c.dim('Lkw', X, Y, Z, Y + 4);
  shadowBox(c, X - wd / 2, X + wd / 2, Z, Z + 16, 4, Y, 0.45);
  // Container (12 m) hinter dem Fahrerhaus, nur Front und Seite
  let s = solid(c, X - wd / 2, X + wd / 2, Y + 1.3, Y + 4.0, Z + 3, Z + 15, r.pick(BOX), { snow: true });
  s += solid(c, X - wd / 2, X + wd / 2, Y + 0.6, Y + 3.5, Z, Z + 2.4, cab, { snow: true, face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    const gl = c.air(mix('#2a3550', c.T.sky[2] ?? '#bcd', 0.3), ZZ, 0.7);
    return P(F.q(0.15, 1.6, w - 0.15, 2.7), gl) + P(F.q(0.5, 0.3, w - 0.5, 1.1), c.air('#2a2c30', ZZ, 0.8)) + P(F.q(0, 0, w, 0.22), '#1e2024');
  } });
  for (const sd of [-1, 1]) { const q = c.p(X + sd * 0.95, Y + 0.95, Z - 0.02), rr = Math.max(0.8, c.sx(0.13, Z)); s += C(q[0], q[1], rr, c.T.lamps ? '#fff6d8' : '#e8ecef'); if (c.T.lamps) s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(4, c.sx(0.8, Z)), '#fff2c0', '#ffffff', 0.7); }
  for (const sd of [-1, 1]) s += rq(c, X + sd * 1.05 - 0.2, Y, X + sd * 1.05 + 0.2, Y + 0.85, Z + 0.3, '#16181c');
  return s;
}
/** ferner Containerkran (Portal mit Ausleger), stark vereinfacht wegen der Entfernung */
function craneFar(c, X, Z, col) {
  c.foot('Kran', X, 0, Z);
  const cc = c.air(col, Z, 0.95);
  let s = rq(c, X - 9, 0, X - 8, 40, Z, cc) + rq(c, X + 8, 0, X + 9, 40, Z, cc) + rq(c, X - 10, 38, X + 10, 42, Z, cc);
  s += rq(c, X - 12, 40, X + 40, 42.5, Z, cc) + rq(c, X - 1, 42, X + 1, 52, Z, cc);
  s += Ln(seg(c, [X, 52, Z], [X + 38, 42.5, Z]) + seg(c, [X, 52, Z], [X - 12, 42.5, Z]), cc, Math.max(0.5, c.sx(0.3, Z)));
  return s;
}

// ================================================================================================ Logistiklager
/** Gabelstapler mit Palette (Seitenansicht), Fahrerin am Steuer */
function forklift(c, X, Z, dir, r) {
  const Y = c.ground(X, Z);
  c.foot('Stapler', X, Y, Z);
  c.dim('Stapler', X, Y, Z, Y + 2.2);
  shadowBox(c, X - 1.4, X + 1.4, Z, Z + 1.2, 2.2, Y, 0.45);
  const u = (v) => X + dir * v, col = '#e8b020';
  // Fahrerin sitzt hinter der Seitenwand (zuerst gezeichnet, die Beine verdeckt der Rahmen)
  // (ihr Fußpunkt liegt auf dem Fahrzeugboden, nicht auf der Erde: der Stapler meldet den Bodenkontakt)
  const foot = c.foot;
  c.foot = () => {};
  let s = standing(c, u(-0.35), Z + 0.55, r.fork('fahrerin'), { Y: Y + 0.3, hm: 1.72, vest: '#f2c230', dir, m: dir, hands: [[dir * 14, 50], [dir * 10, 48]], shadow: false });
  c.foot = foot;
  s += solid(c, Math.min(u(-1.3), u(0.6)), Math.max(u(-1.3), u(0.6)), Y + 0.25, Y + 1.15, Z, Z + 1.1, col, { snow: false });
  s += solid(c, Math.min(u(-1.4), u(-0.9)), Math.max(u(-1.4), u(-0.9)), Y + 0.3, Y + 1.25, Z + 0.05, Z + 1.05, '#3a3c40', { snow: false });
  // Schutzdach auf vier Rohren
  for (const v of [-0.85, 0.5]) s += rq(c, u(v) - 0.04, Y + 1.15, u(v) + 0.04, Y + 2.15, Z - 0.01, c.air('#2a2c30', Z, 0.8));
  s += rq(c, Math.min(u(-0.9), u(0.55)), Y + 2.1, Math.max(u(-0.9), u(0.55)), Y + 2.2, Z - 0.02, c.air('#2a2c30', Z, 0.8));
  // Hubmast und Gabel mit Palette und Kartons
  s += rq(c, Math.min(u(0.7), u(0.82)), Y + 0.1, Math.max(u(0.7), u(0.82)), Y + 2.4, Z - 0.02, c.air('#3a3c40', Z, 0.8));
  const fy = Y + r.range(0.15, 0.9);
  s += rq(c, Math.min(u(0.82), u(2.0)), fy, Math.max(u(0.82), u(2.0)), fy + 0.08, Z - 0.03, c.air('#3a3c40', Z, 0.8));
  s += rq(c, Math.min(u(0.85), u(2.05)), fy + 0.08, Math.max(u(0.85), u(2.05)), fy + 0.22, Z - 0.04, c.air('#b89a6a', Z, 0.8));
  s += solid(c, Math.min(u(0.9), u(2.0)), Math.max(u(0.9), u(2.0)), fy + 0.22, fy + 1.1, Z - 0.05, Z + 1.0, '#c8a070', { snow: false, face: (nm, F, w) => (nm === 'front' ? P(F.q(0, 0.42, w, 0.47), c.air('#a07848', Z, 0.8)) : '') });
  for (const v of [-0.9, 0.35]) { const q = c.p(u(v), Y + 0.28, Z - 0.02), rr = Math.max(0.8, c.sx(0.28, Z)); s += C(q[0], q[1], rr, '#1a1a1e') + C(q[0], q[1], rr * 0.4, c.air('#9aa0a8', Z, 0.6)); }
  return s;
}

/**
 * Logistiklager: lange Halle mit Laderampen und Rolltoren, zwei Sattelzüge rückwärts angedockt, ein Lkw rangiert,
 * Stapler mit Paletten, Beschäftigte in Warnwesten mit Scanner, Parkplatz und Lichtmasten.
 */
function warehouseItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T, Wd = pl.dims.w, x0 = X - Wd / 2, x1 = X + Wd / 2, Hh = 11, dockH = 1.25;
  const pave = c.air(c.shade(T.snow ? '#e4e8ec' : '#8a8a8a', [0, 1, 0]), Z0, 0.9);
  const za = Math.max(zNear(c, 0, 0) * 1.05, 2.5);
  let ground = flat(c, [[x0 - 30, za], [x1 + 30, za], [x1 + 30, Z0 + 2], [x0 - 30, Z0 + 2]], 0.004, pave);
  if (!T.snow) ground += groundTex(c, 'beton', za, Z0 + 2, 0.005, { x: X, half: Wd / 2 + 30 }) + stains(c, r.fork('hof'), za, Z0, 0.005, { k: 7, x: X, xr: Wd / 2 + 10, r0: 0.5, r1: 2.4, dark: 1.3 });
  const docks = [];
  for (let x = x0 + 3; x < x1 - 3; x += 4.2) docks.push(x);
  const tr = r.fork('tore'), d0 = tr.int(1, docks.length - 4), used = new Set([d0, d0 + tr.int(2, 3)]);
  items.push({ z: Z0, f: () => {
    let s = hall(c, x0, x1, Z0, Z0 + 40, Hh, '#d8dcdf', r.fork('halle'), { band: [Hh - 2.2, Hh - 1.2] });
    s += textAt(c, X, Hh - 1.95, Z0 - 0.02, 0.8, 'LOGISTIKZENTRUM WIBORG', c.air('#ffffff', Z0, 0.8), { weight: 800, ls: 1 });
    // Rampe (Betonsockel) mit Toren, Torabdichtungen, Puffer
    s += solid(c, x0, x1, 0, dockH, Z0 - 0.6, Z0, '#a8a49c', { snow: true });
    for (const [i, x] of docks.entries()) {
      s += rq(c, x - 1.6, dockH, x + 1.6, dockH + 3.2, Z0 - 0.02, c.air('#2a2c30', Z0, 0.8));
      if (!used.has(i)) {
        s += rq(c, x - 1.45, dockH + 0.05, x + 1.45, dockH + 3.1, Z0 - 0.03, c.air('#c8ccd0', Z0, 0.8));
        let d = '';
        for (let y = dockH + 0.3; y < dockH + 3.1; y += 0.3) d += rqd(c, x - 1.45, y, x + 1.45, y + 0.03, Z0 - 0.04);
        s += P(d, c.air('#a8acb0', Z0, 0.8));
      } else s += rq(c, x - 1.45, dockH + 0.05, x + 1.45, dockH + 3.1, Z0 - 0.03, c.air(T.night || T.lamps ? '#e8d8a0' : '#4a4e54', Z0, 0.8));
      s += rq(c, x - 1.8, dockH + 3.2, x + 1.8, dockH + 3.45, Z0 - 0.05, c.air('#1e2024', Z0, 0.8)) + rq(c, x - 1.1, 0.5, x - 0.8, 1.1, Z0 - 0.62, '#1a1a1e') + rq(c, x + 0.8, 0.5, x + 1.1, 1.1, Z0 - 0.62, '#1a1a1e');
    }
    return s;
  } });
  // angedockte Sattelzüge: Auflieger rückwärts an der Rampe (Heck an der Halle), Zugmaschine zur Kamera
  for (const i of used) {
    const x = docks[i], rr = r.fork(`d${i}`);
    items.push({ z: Z0 - 16, f: () => frontTruck(c, x, Z0 - 16.6, rr) });
  }
  // rangierender Lkw quer, Stapler auf dem Hof, Beschäftigte mit Scanner
  const fr = r.fork('hof'), side = fr.sign();
  items.push({ z: Z0 - 26, f: () => boxTruck(c, X + side * 12, Z0 - 26, -side, fr.fork('quer')) });
  const Xs = X - side * 6, Zs = Z0 - 9;
  items.push({ z: Zs, f: () => forklift(c, Xs, Zs, side, fr.fork('stapler')) });
  items.push({ z: Zs - 2.3, f: () => worker(c, Xs + side * 3.2, Zs - 2.3, fr.fork('w1'), { dir: -side, m: -side, pose: 'notiz' }) });
  items.push({ z: Zs - 4, f: () => worker(c, Xs - side * 2.5, Zs - 4, fr.fork('w2'), { dir: side, m: side, back: true }) });
  // Parkplatz der Belegschaft vorn seitlich, Fahrbahnmarkierung auf dem Hof
  parkRow(c, items, X - side * (Wd / 2 + 2) - 14, X - side * (Wd / 2 + 2) + 14, Z0 - 34, fr.fork('park'), 0.3);
  let mk = '';
  for (let x = x0; x < x1; x += 4.2) mk += dq([c.p(x - 0.06, 0.01, Z0 - 22), c.p(x + 0.06, 0.01, Z0 - 22), c.p(x + 0.06, 0.01, Z0 - 2), c.p(x - 0.06, 0.01, Z0 - 2)]);
  ground += P(mk, c.air('#e8e4d8', Z0, 0.8), O(0.7));
  for (let i = 0; i < 3; i++) items.push({ z: Zs - 1.5 + i * 1.1, f: ((rr, k) => () => boxPallet(c, Xs + side * (4.5 + k * 1.4), Zs - 1.5 + k * 1.1, rr))(fr.fork(`pp${i}`), i) });
  // Lichtmasten am Hof
  for (const sd of [-1, 1]) items.push({ z: Z0 - 20, f: () => { const Xm = X + sd * (Wd / 2 - 2); c.foot('Lichtmast', Xm, 0, Z0 - 20); c.shadowOn(castPole(c, Xm, Z0 - 20, 12, 0.3, 0)); let t = rq(c, Xm - 0.15, 0, Xm + 0.15, 12, Z0 - 20, c.air('#8a9098', Z0, 0.85)) + rq(c, Xm - 0.8, 11.8, Xm + 0.8, 12.2, Z0 - 20, c.air('#5a5e66', Z0, 0.85)); if (T.night || T.lamps) { const q = c.p(Xm, 11.9, Z0 - 20); t += glow({ ...c, L: 3 }, q[0], q[1], Math.max(6, c.sx(2.5, Z0 - 20)), '#fff4d8', '#ffffff', 0.9); } return t; } });
  return { items, ground, people: 0, keep: () => false };
}
/** Palette mit gestapelten Kartons, mit Folie umwickelt */
function boxPallet(c, X, Z, r) {
  const Y = c.ground(X, Z);
  c.foot('Palette', X, Y, Z);
  shadowBox(c, X - 0.6, X + 0.6, Z, Z + 0.8, 1.4, Y, 0.4);
  let s = solid(c, X - 0.6, X + 0.6, Y, Y + 0.15, Z, Z + 0.8, '#b89a6a', { snow: false });
  s += solid(c, X - 0.58, X + 0.58, Y + 0.15, Y + r.range(1.0, 1.5), Z + 0.02, Z + 0.78, '#c8a070', { snow: true, face: (nm, F, w, h) => (nm === 'front' ? P(F.q(w / 2 - 0.01, 0, w / 2 + 0.01, h), c.air('#9a7848', Z, 0.8)) + P(F.q(0, h / 2 - 0.01, w, h / 2 + 0.01), c.air('#9a7848', Z, 0.8)) : '') });
  return s;
}

// ================================================================================================ Rechencontainer (Kryptowährung)
/**
 * Rechenzentrum aus Containern im Gewerbegebiet (Kryptowährung „schürfen“): Reihen von Containern mit Lüftergittern,
 * Trafostation, Kabeltrassen, Windräder am Horizont, Technikerin mit Laptop, Wartungswagen.
 */
function miningItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T;
  const gravel = c.air(c.shade(T.snow ? '#e6eaee' : '#a8a296', [0, 1, 0]), Z0, 0.9);
  let ground = flat(c, [[X - 34, Z0 - 10], [X + 34, Z0 - 10], [X + 34, Z0 + 26], [X - 34, Z0 + 26]], 0.006, gravel);
  if (!T.snow) ground += groundTex(c, 'stein', Z0 - 10, Z0 + 26, 0.007, { x: X, half: 34 }) + stains(c, r.fork('hof'), Z0 - 9, Z0 + 20, 0.007, { k: 5, x: X, xr: 26, r0: 1, r1: 3.5 });
  const rows = [[Z0, 5], [Z0 + 9, 6], [Z0 + 18, 6]], cw = 6.1, gap = 1.4;
  for (const [Zr, k] of rows) for (let i = 0; i < k; i++) {
    const xc = X + (i - (k - 1) / 2) * (cw + gap);
    items.push({ z: Zr, f: () => {
      c.foot('Container', xc, 0, Zr);
      shadowBox(c, xc - cw / 2, xc + cw / 2, Zr, Zr + 2.4, 2.9, 0, 0.4);
      let s = solid(c, xc - cw / 2, xc + cw / 2, 0.2, 2.9, Zr, Zr + 2.44, '#e4e6e8', { snow: true, face: (nm, F, w, h, nv, ZZ) => {
        if (nm !== 'front') return '';
        let t = '';
        // Lüftergitter: vier große Ventilatoren in Rahmen
        for (let j = 0; j < 4; j++) { const u0 = 0.35 + j * 1.38, q = F.pt(u0 + 0.6, 1.4), rr = c.sx(0.52, ZZ); t += P(F.q(u0, 0.75, u0 + 1.2, 2.05), c.air('#3a3e44', ZZ, 0.85)) + C(q[0], q[1], rr, c.air('#22252a', ZZ, 0.85)) + (rr > 3 ? Ln(`M${n(q[0] - rr * 0.8)} ${n(q[1])}h${n(rr * 1.6)}M${n(q[0])} ${n(q[1] - rr * 0.8)}v${n(rr * 1.6)}`, c.air('#5a5e66', ZZ, 0.85), Math.max(0.4, rr * 0.08)) : ''); }
        return t;
      } });
      s += solid(c, xc - cw / 2 - 0.1, xc + cw / 2 + 0.1, 0, 0.2, Zr - 0.1, Zr + 2.5, '#8a8680', { snow: false });
      return s;
    } });
  }
  // Kabeltrasse auf Stützen vor der ersten Reihe, Trafostation
  items.push({ z: Z0 - 1.6, f: () => { let s = ''; for (let x = X - 18; x <= X + 18; x += 6) { c.foot('Stütze', x, 0, Z0 - 1.6); s += rq(c, x - 0.06, 0, x + 0.06, 3.2, Z0 - 1.6, c.air('#6a6e76', Z0, 0.85)); } return s + rq(c, X - 18.5, 3.1, X + 18.5, 3.35, Z0 - 1.62, c.air('#5a5e66', Z0, 0.85)); } });
  const Xt = X + r.pick([-1, 1]) * 22, Zt = Z0 + 2;
  items.push({ z: Zt, f: () => { c.foot('Trafo', Xt, 0, Zt); shadowBox(c, Xt - 2, Xt + 2, Zt, Zt + 2.6, 2.8, 0, 0.4); return solid(c, Xt - 2, Xt + 2, 0, 2.8, Zt, Zt + 2.6, '#c8ccc4', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.4, 0, 1.6, 2.2), c.air('#8a9088', Zt, 0.85)) + P(F.q(2.4, 1.6, 3.4, 2.4), c.air('#f2c230', Zt, 0.85)) : '') }) + textAt(c, Xt + 0.9, 2.45, Zt - 0.01, 0.2, 'TRAFO', c.air('#2a2c30', Zt, 0.85), { weight: 800 }); } });
  items.push({ z: Z0 - 10, f: () => mesh(c, X - 34, X + 34, Z0 - 10, 2.2, '#5a6068', { top: true }) });
  // Technikerin mit Laptop am offenen Container, Wartungswagen
  const wr = r.fork('technik'), Xw = X - (cw + gap);
  items.push({ z: Z0 - 1.0, f: () => standing(c, Xw, Z0 - 1.0, wr.fork('a'), { kind: 'jacke', coat: '#2f5d8a', dir: 1, m: 1, hands: [[-4, 62], [6, 62]] }) + laptop(c, Xw, Z0 - 1.25) });
  items.push({ z: Z0 - 6.5, f: () => van(c, X + 10, Z0 - 6.5, -1, '#f2f2ee', wr.fork('van'), 'NETZWARTUNG') });
  return { items, ground, people: 0, keep: () => false };
}
/** aufgeklappter Laptop in den Händen (vor dem Bauch einer stehenden Figur bei X, Z) */
function laptop(c, X, Z) {
  const Y = c.ground(X, Z), a = c.p(X - 0.17, Y + 1.04, Z), b = c.p(X + 0.17, Y + 1.06, Z), t = c.p(X + 0.17, Y + 1.3, Z + 0.05);
  return R(a[0], b[1] - c.sx(0.02, Z), b[0] - a[0], Math.max(0.6, c.sx(0.03, Z)), '#2a2c30') + R(a[0], t[1], b[0] - a[0], b[1] - t[1], '#2a2c30') + R(a[0] + c.sx(0.02, Z), t[1] + c.sx(0.02, Z), b[0] - a[0] - c.sx(0.04, Z), b[1] - t[1] - c.sx(0.04, Z), c.T.night || c.T.lamps ? '#8ac8ff' : '#4a7aa8');
}


// ================================================================================================ Stromtrasse
/**
 * Hochspannungstrasse über Feldern: Gittermasten (Donaumast mit drei Traversen) ziehen schräg in die Tiefe, die
 * Leiterseile hängen zwischen ihnen durch, Isolatorketten an den Traversen; am vordersten Mast ein Montagetrupp
 * mit Wagen, Kabeltrommel und Absperrung.
 */
function gridItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, dir = r.sign(), T = c.T;
  const arms = [[7.5, 30], [10.5, 36], [6, 42]], H = 46;
  const towers = [];
  for (let i = -1; i < 8; i++) towers.push([X + dir * i * 22, Z0 + i * 55]);
  const col = '#6a6e76';
  for (const [i, [Xt, Zt]] of towers.entries()) {
    if (Zt < 3) continue;
    items.push({ z: Zt, f: () => {
      let t = lattice(c, Xt, Zt, H, 4.2, arms, col);
      // Isolatorketten an den Traversenenden (kurz senkrecht nach unten)
      let d = '';
      for (const [ax, ay] of arms) for (const sd of [-1, 1]) d += seg(c, [Xt + sd * ax, ay, Zt], [Xt + sd * ax, ay - 2.4, Zt]);
      t += Ln(d, c.air('#4a5058', Zt, 0.9), Math.max(0.5, c.sx(0.25, Zt)));
      // Seile zum nächsten Mast (in der Tiefe dahinter)
      const nx = towers[i + 1];
      if (nx) {
        let w = '';
        for (const [ax, ay] of arms) for (const sd of [-1, 1]) w += sagLine(c, [Xt + sd * ax, ay - 2.4, Zt], [nx[0] + sd * ax, ay - 2.4, nx[1]], 6);
        w += sagLine(c, [Xt, H, Zt], [nx[0], H, nx[1]], 4);
        t = Ln(w, c.air('#3a3e44', Zt, 0.9), Math.max(0.5, c.sx(0.06, Zt))) + t;
      }
      return t;
    } });
  }
  // Montagetrupp am vordersten Mast auf dem Feld
  const [X1, Z1] = towers.find(([, z]) => z >= Z0 - 1) ?? [X, Z0];
  const wr = r.fork('trupp'), sx = -dir;
  items.push({ z: Z1 - 6, f: () => van(c, X1 + sx * 9, Z1 - 6, dir, '#f2f2ee', wr.fork('van'), 'NETZBAU') });
  items.push({ z: Z1 - 4, f: () => drum(c, X1 + sx * 3.5, Z1 - 4) });
  crew(c, items, X1 + sx * 1.5, Z1 - 5.5, 3, wr.fork('crew'));
  items.push({ z: Z1 - 7.5, f: () => worker(c, X1 - sx * 2.5, Z1 - 7.5, wr.fork('zeigt'), { dir: sx, m: sx, pose: 'zeigen' }) });
  for (let i = 0; i < 4; i++) items.push({ z: Z1 - 9, f: () => cone(c, X1 + sx * (i * 2.2 - 2), Z1 - 9) });
  const tr = r.fork('baeume');
  for (let i = 0; i < 6; i++) { const Zq = Z0 + tr.range(20, 200), Xq = X + (i % 2 ? -1 : 1) * tr.range(18, 80); items.push({ z: Zq, f: ((rr) => () => realTree(c, Xq, Zq, rr, rr.range(7, 12)))(tr.fork(`b${i}`)) }); }
  return { items, ground: '', people: 0, keep: () => false };
}
/** Kabeltrommel aus Holz auf dem Boden (Seitenansicht, Durchmesser 1,8 m) */
function drum(c, X, Z) {
  const Y = c.ground(X, Z);
  c.foot('Kabeltrommel', X, Y, Z);
  shadowBox(c, X - 0.9, X + 0.9, Z, Z + 1.1, 1.8, Y, 0.4);
  const q = c.p(X, Y + 0.9, Z), rr = c.sx(0.9, Z);
  return C(q[0], q[1], rr, shaded(c, '#b08a5a', Z)) + C(q[0], q[1], rr * 0.62, shaded(c, '#2a2c30', Z)) + C(q[0], q[1], rr * 0.18, shaded(c, '#8a6a40', Z));
}

// ================================================================================================ Funkmast
/**
 * Mobilfunkmast am Ortsrand: Gittermast mit drei Antennenträgern (Paneele), zwei Richtfunkschüsseln, Technikschränke im
 * eingezäunten Fuß, Techniker mit Tablet und Wartungswagen; dahinter Dächer und Felder.
 */
function mastItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, H = 42;
  const gravel = c.air(c.shade(c.T.snow ? '#e6eaee' : '#a8a296', [0, 1, 0]), Z0, 0.9);
  const ground = flat(c, [[X - 6, Z0 - 6], [X + 6, Z0 - 6], [X + 6, Z0 + 6], [X - 6, Z0 + 6]], 0.006, gravel);
  items.push({ z: Z0, f: () => {
    let t = lattice(c, X, Z0, H, 2.4, [[1.6, H - 0.5], [1.8, H - 6], [1.4, H - 14]], '#8a9098');
    // Antennenpaneele an drei Ebenen (vorn sichtbar), Richtfunkschüsseln
    const pan = shaded(c, '#eef0f2', Z0);
    for (const [y, k] of [[H - 2.6, 3], [H - 8.2, 2]]) for (let j = 0; j < k; j++) { const x = X + (j - (k - 1) / 2) * 1.5; t += rq(c, x - 0.22, y - 1.3, x + 0.22, y + 1.3, Z0 - 0.4, pan) + rq(c, x - 0.22, y - 1.3, x - 0.14, y + 1.3, Z0 - 0.41, c.air('#b8bcc0', Z0, 0.9)); }
    for (const [sd, y] of [[-1, H - 14], [1, H - 17]]) { const q = c.p(X + sd * 1.6, y, Z0 - 0.4), rr = c.sx(0.6, Z0); t += E(q[0] + sd * rr * 0.3, q[1], rr * 0.55, rr, shaded(c, '#e4e6e8', Z0)) + E(q[0] + sd * rr * 0.42, q[1], rr * 0.35, rr * 0.75, c.air('#c8ccd0', Z0, 0.9)); }
    // Warnleuchte oben (nachts rot)
    const tp = c.p(X, H + 0.6, Z0);
    if (c.T.night || c.T.lamps) { t += glow({ ...c, L: 3 }, tp[0], tp[1], Math.max(3, c.sx(1.5, Z0)), '#ff4a3a', '#ffd0c8', 0.9); if (c.mirror == null) c.hooks.push({ t: 'led', x: tp[0], y: tp[1], r: Math.max(2, c.sx(0.8, Z0)), col: '#ff4a3a' }); }
    return t;
  } });
  // Technikschränke und Zaun am Fuß
  for (let j = 0; j < 3; j++) { const xs = X - 3.2 + j * 1.3; items.push({ z: Z0 - 2.2, f: () => { c.foot('Schrank', xs, 0, Z0 - 2.2); shadowBox(c, xs - 0.5, xs + 0.5, Z0 - 2.2, Z0 - 1.5, 1.7, 0, 0.4); return solid(c, xs - 0.5, xs + 0.5, 0, 1.7, Z0 - 2.2, Z0 - 1.5, '#d8dcd4', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.1, 1.45, 0.25, 1.55), '#3fd18a') + P(F.q(0.06, 0.1, w - 0.06, 1.3), c.air('#c4c8c0', Z0, 0.85)) : '') }); } }); }
  items.push({ z: Z0 - 5.5, f: () => mesh(c, X - 6, X + 6, Z0 - 5.5, 2.2, '#5a6068', { top: true }) });
  const wr = r.fork('technik');
  items.push({ z: Z0 - 3.4, f: () => worker(c, X - 1.6, Z0 - 3.4, wr.fork('a'), { dir: -1, m: -1, hands: [[-4, 62], [6, 63]] }) + rq(c, X - 1.85, 1.02, X - 1.4, 1.12, Z0 - 3.6, '#1a1c20') });
  items.push({ z: Z0 - 7.5, f: () => van(c, X + 10, Z0 - 7.5, -1, '#f2f2ee', wr.fork('van'), 'FUNKNETZ SERVICE') });
  const tr = r.fork('baeume');
  for (let i = 0; i < 4; i++) { const Zq = Z0 + tr.range(10, 60), Xq = X + (i % 2 ? -1 : 1) * tr.range(10, 30); items.push({ z: Zq, f: ((rr) => () => realTree(c, Xq, Zq, rr, rr.range(7, 11)))(tr.fork(`b${i}`)) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Bodenstation
/** Parabolantenne auf Sockel (Durchmesser D m), Schüssel nach links/rechts geneigt (tilt in Grad), Speisearm mit Erreger */
function dish(c, X, Z, D, tilt, r) {
  const Y = c.ground(X, Z), hc = D * 0.62;
  c.foot('Antenne', X, Y, Z);
  c.dim('Antenne', X, Y, Z, Y + hc + D / 2);
  shadowBox(c, X - D / 2, X + D / 2, Z, Z + D * 0.6, hc + D * 0.3, Y, 0.4);
  let s = solid(c, X - D * 0.12, X + D * 0.12, Y, Y + hc * 0.8, Z, Z + D * 0.24, '#d8dcdf', { snow: true });
  s += solid(c, X - D * 0.2, X + D * 0.2, Y, Y + 0.6, Z - 0.1, Z + D * 0.3, '#b8b4ac', { snow: true });
  const q = c.p(X, Y + hc, Z - 0.2), rx = c.sx(D / 2, Z), ry = rx * 0.42, a = tilt;
  const sh = (col) => c.air(c.shade(col, [0, 0, -1], 0.95), Z, 0.85);
  s += `<g transform="rotate(${a} ${n(q[0])} ${n(q[1])})">`;
  s += E(q[0], q[1], rx, ry * 1.6, sh('#c8ccd0'));
  s += E(q[0], q[1] - ry * 0.25, rx * 0.97, ry * 1.3, c.rgu([[0, sh('#ffffff')], [1, sh('#d8dcdf')]], q[0], q[1] - ry * 0.4, rx));
  // Speisearm (drei Streben) zum Erreger vor der Schüssel
  const f = [q[0], q[1] - ry * 2.6];
  s += Ln(`M${n(q[0] - rx * 0.6)} ${n(q[1] - ry * 0.1)}L${n(f[0])} ${n(f[1])}M${n(q[0] + rx * 0.6)} ${n(q[1] - ry * 0.1)}L${n(f[0])} ${n(f[1])}M${n(q[0])} ${n(q[1] + ry * 0.8)}L${n(f[0])} ${n(f[1])}`, sh('#8a9098'), Math.max(0.5, c.sx(0.12, Z)));
  s += C(f[0], f[1], Math.max(1, c.sx(0.35, Z)), sh('#5a6068'));
  return s + '</g>';
}
/**
 * Bodenstation für Satelliten (Raumfahrt, Telekommunikation): drei große Parabolantennen auf Sockeln in einer Reihe,
 * Betriebsgebäude mit Fensterband, Zaun, ein Ingenieurteam auf dem Weg; nachts Sterne über der Anlage.
 */
function stationItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, k = 3;
  const ground = flat(c, [[X - 30, Z0 - 8], [X + 30, Z0 - 8], [X + 30, Z0 + 20], [X - 30, Z0 + 20]], 0.006, c.air(c.shade(c.T.snow ? '#e6eaee' : '#b8b4a8', [0, 1, 0]), Z0, 0.9));
  const tl = r.range(-35, -15) * r.sign();
  for (let i = 0; i < k; i++) { const Xd = X + (i - 1) * 19, Zd = Z0 + (i % 2) * 4, D = i === 1 ? 15 : 11; items.push({ z: Zd, f: () => dish(c, Xd, Zd, D, tl, r.fork(`d${i}`)) }); }
  const Xb = X + r.pick([-1, 1]) * 30;
  items.push({ z: Z0 + 2, f: () => { c.foot('Haus', Xb, 0, Z0 + 2); shadowBox(c, Xb - 7, Xb + 7, Z0 + 2, Z0 + 12, 6, 0, 0.4); return solid(c, Xb - 7, Xb + 7, 0, 6, Z0 + 2, Z0 + 12, '#e4e2dc', { snow: true, face: (nm, F, w) => (nm === 'front' ? P(F.q(0.6, 2.4, w - 0.6, 4.2), c.air(c.T.night || c.T.lamps ? '#f2d79a' : '#4a6a8a', Z0, 0.85)) : '') }) + textAt(c, Xb, 4.6, Z0 + 1.98, 0.6, 'BODENSTATION NORDHEIDE', c.air('#2a3a4a', Z0, 0.8), { weight: 800 }); } });
  items.push({ z: Z0 - 8, f: () => mesh(c, X - 30, X + 30, Z0 - 8, 2.2, '#5a6068', { top: true }) });
  const gr = r.fork('team');
  for (let i = 0; i < 3; i++) { const Xi = X - 4 + i * 0.8, Zi = Z0 - 4 + gr.range(-0.3, 0.3), rr = gr.fork(`t${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rr, { back: i !== 1, dir: 1, m: 1, coat: rr.pick(['#e8e4dc', '#2f5d8a', '#3a3a40']), pose: i === 1 ? 'zeigen' : undefined }) }); }
  return { items, ground, people: 0, keep: () => false };
}

// ================================================================================================ Wochenmarkt
/** Marktstand: Tisch mit Kisten voller Ware, Dach aus gestreifter Plane auf Stangen, Händler dahinter */
function stall(c, X, Z, r, kind) {
  const Y = c.ground(X, Z), w = 3.6, x0 = X - w / 2, x1 = X + w / 2, col = r.pick(['#c0392b', '#2f6e9a', '#3f7a52', '#d8a02a', '#e8e4dc']);
  c.foot('Marktstand', X, Y, Z);
  shadowBox(c, x0, x1, Z, Z + 2.2, 2.6, Y, 0.35);
  let s = '';
  // Händlerin hinter dem Tisch, Rückwand, Stangen
  s += rq(c, x0, Y, x0 + 0.06, Y + 2.5, Z + 2.0, c.air('#5a5e66', Z, 0.8)) + rq(c, x1 - 0.06, Y, x1, Y + 2.5, Z + 2.0, c.air('#5a5e66', Z, 0.8));
  s += standing(c, X + r.range(-0.8, 0.8), Z + 1.2, r.fork('haendler'), { dir: 1, hands: [[-10, 56], [12, 60]], kind: 'pulli' });
  s += solid(c, x0 + 0.1, x1 - 0.1, Y, Y + 0.85, Z, Z + 0.9, '#8a6a4a', { snow: false });
  // Kisten mit Ware (Obst, Gemüse, Blumen, Käse) als Reihen kleiner Formen auf dem Tisch
  const goods = { obst: ['#d8402a', '#f2a030', '#e8d040', '#7ab03a'], gemuese: ['#3f8a3a', '#e86a2a', '#8a3a6a', '#c8b060'], blumen: ['#e84a7a', '#f2d040', '#c03a8a', '#f4f2ec'], kaese: ['#f2d070', '#e8c060', '#f4e4a0', '#d8a040'] }[kind];
  for (let j = 0; j < 4; j++) {
    const a = x0 + 0.25 + j * 0.82, ga = goods[j % 4];
    s += solid(c, a, a + 0.72, Y + 0.85, Y + 1.05, Z + 0.05, Z + 0.6, '#b89a6a', { snow: false });
    const q0 = c.p(a + 0.08, Y + 1.08, Z + 0.06), q1 = c.p(a + 0.64, Y + 1.08, Z + 0.06), rr = Math.max(0.7, c.sx(0.07, Z));
    let d = '';
    for (let u = q0[0] + rr; u < q1[0] - rr * 0.5; u += rr * 1.8) for (let v = 0; v < 2; v++) d += `M${n(u + v * rr * 0.9)} ${n(q0[1] - v * rr * 1.2)}m${n(-rr)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(2 * rr)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-2 * rr)} 0`;
    s += P(d, c.air(c.shade(ga, [0, 0.5, -0.8], 0.95), Z, 0.8));
  }
  s += rq(c, x0 + 0.3, Y + 0.45, x0 + 1.1, Y + 0.75, Z - 0.01, c.air('#f4f2ec', Z, 0.8));
  s += awning(c, x0 - 0.1, x1 + 0.1, Z + 2.1, Y + 2.6, 2.3, 0.35, col, col !== '#e8e4dc');
  return s;
}
/** Wochenmarkt auf dem Platz: zwei Reihen Stände, Kundschaft mit Taschen und Körben, Bummler, Altbauten dahinter */
function marketItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z;
  const kinds = ['obst', 'gemuese', 'blumen', 'kaese'], sr = r.fork('staende');
  for (const [row, Zr] of [[0, Z0], [1, Z0 + 7]]) for (let i = -2; i <= 2; i++) {
    const Xs = X + i * 4.2 + row * 2.1, rr = sr.fork(`s${row}${i}`), kind = rr.pick(kinds);
    items.push({ z: Zr, f: () => stall(c, Xs, Zr, rr, kind) });
  }
  const kr = r.fork('kunden');
  for (let i = 0; i < 7; i++) {
    const Xi = X + kr.range(-9, 9), Zi = Z0 - kr.range(0.8, 4.5), rr = kr.fork(`k${i}`);
    const shop = rr.chance(0.5);
    items.push({ z: Zi, f: () => {
      let t = standing(c, Xi, Zi, rr, { back: rr.chance(0.6), dir: rr.sign(), hands: shop ? [[-11, 44], [10, 50]] : undefined, pose: shop ? undefined : rr.pick(['haengen', 'zeigen', 'handy2']) });
      if (shop && t) { const Y = c.ground(Xi, Zi), u = 1.75; t += rq(c, Xi - 0.42, Y + 0.42, Xi - 0.16, Y + 0.78, Zi - 0.05, c.air(rr.pick(['#c8a070', '#3f7a52', '#2f5d8a', '#c0392b']), Zi, 0.8)); }
      return t;
    } });
  }
  return { items, people: 2, keep: (Xp, Zp) => Zp < Z0 - 1 || Zp > Z0 + 10 };
}

// ================================================================================================ Verzeichnis
const LAND = (o) => ({ fam: 'land', fit: false, center: true, ...o, pre: (c, p, pl) => { pl.noPath = true; pl.band = [0, pl.Z + (o.band ?? 60)]; } });
export const WERKE_M = {
  'energie:netz': withFore(LAND({ dims: { w: 22, h: 46, d: 6 }, frac: 0.95, tf: { wide: 0.62, close: 0.66, low: 0.5, high: 0.68 }, eye: { wide: 2.4, close: 2.2, low: 1.6, high: 10 }, band: 450, build: gridItems }), { cam: { wide: 2.0, close: 1.9, low: 1.3 }, g: { vest: true, mood: 'zeigen' } }),
  'technik:funkmast': withFore(LAND({ fit: true, fitK: 1.15, dims: { w: 12, h: 44, d: 12 }, frac: 0.75, tf: { wide: 0.6, close: 0.64, low: 0.5, high: 0.66 }, eye: { wide: 2.4, close: 2.2, low: 1.6, high: 10 }, band: 80, build: mastItems }), { cam: { wide: 2.0, close: 1.9, low: 1.3 }, g: { mood: 'schauen' } }),
  'technik:antennen': withFore(LAND({ dims: { w: 56, h: 17, d: 20 }, frac: 1.35, tf: { wide: 0.45, close: 0.5, low: 0.34, high: 0.56 }, eye: { wide: 2.6, close: 2.4, low: 1.6, high: 12 }, band: 80, build: stationItems }), { cam: { wide: 2.1, close: 2.0, low: 1.3 }, g: { mood: 'zeigen' } }),
  'konsum:markt': withFore({ fam: 'stadt', fit: false, center: true, dims: { w: 22, h: 3, d: 10 }, frac: 1.5, tf: { wide: 0.52, close: 0.56, low: 0.38, high: 0.6 }, eye: { wide: 3, close: 2.8, low: 1.8, high: 10 }, pre: (c, p, pl) => { pl.noProps = true; pl.noFlags = true; }, build: marketItems }, { cam: { wide: 2.0, close: 1.9, low: 1.2 }, g: { shop: true } }),
  'energie:oelpumpe': withFore(LAND({ dims: { w: 11, h: 7.5, d: 3 }, frac: 0.75, tf: { wide: 0.5, close: 0.55, low: 0.38, high: 0.62 }, eye: { wide: 2.4, close: 2.2, low: 1.5, high: 9 }, band: 200, build: oilItems }), { cam: { wide: 2.0, close: 1.9, low: 1.2 }, g: { vest: true, mood: 'zeigen' } }),
  'energie:gastanks': withFore(LAND({ dims: { w: 44, h: 17, d: 18 }, frac: 1.2, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 }, eye: { wide: 2.6, close: 2.4, low: 1.6, high: 12 }, build: gasItems }), { cam: { wide: 2.1, close: 2.0, low: 1.2 }, g: { vest: true } }),
  'handel:zoll': withFore(LAND({ dims: { w: 16, h: 7.4, d: 8 }, frac: 1.0, tf: { wide: 0.42, close: 0.46, low: 0.3, high: 0.55 }, eye: { wide: 2.4, close: 2.2, low: 1.6, high: 10 }, band: 120, build: customsItems }), { cam: { wide: 2.0, close: 1.9, low: 1.3 }, g: { mood: 'reden' } }),
  'handel:lager': withFore(LAND({ dims: { w: 58, h: 11, d: 40 }, frac: 1.35, tf: { wide: 0.4, close: 0.45, low: 0.3, high: 0.52 }, eye: { wide: 2.6, close: 2.4, low: 1.6, high: 12 }, band: 80, build: warehouseItems }), { cam: { wide: 2.2, close: 2.0, low: 1.3 }, g: { vest: true } }),
  'technik:kryptomuenze': withFore(LAND({ dims: { w: 40, h: 3, d: 24 }, frac: 1.7, tf: { wide: 0.45, close: 0.5, low: 0.34, high: 0.5 }, eye: { wide: 4, close: 3.6, low: 1.8, high: 9 }, band: 80, build: miningItems }), { cam: { wide: 4.2, close: 3.8, low: 1.6 }, g: { office: true } }),
};
export { pickup, forklift, frontTruck };
