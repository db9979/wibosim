// Stufe 3, Jahreszeiten auf dem Land: Schneesturm (Räumfahrzeug mit Schild und Rundumleuchten auf der Landstraße,
// Schneestangen, Verwehungen, ein Auto im Graben mit Warnblinker, Treiben in Böen) und Weinlese (Rebzeilen in die
// Tiefe, Leserinnen mit Eimern und Kisten, Traktor mit Traubenwagen am Querweg). Kulisse „Land“.
import { lighten, mix, n, dq, P, R, C, E, Ln, O, glow } from './core.js';
import { solid, shadowBox, rq } from './bau3.js';
import { standing } from './figur.js';
import { car } from './bauten.js';
import { zNear, halfW, flat, seg, worker } from './szenen.js';
import { quad, handAt } from './orte.js';

const lit = (c) => !!(c.T.night || c.T.lamps);
const hook = (c, o) => { if (c.mirror == null && c.hooks && c.hooks.length < 150) c.hooks.push(o); };
const NS = { snow: false };

// ------------------------------------------------------------------------------------------------ Schneesturm
/** Räumfahrzeug von vorn: Kabine, Aufbau mit Streuer, schräges Räumschild, Scheinwerfer, Rundumleuchten, Schneefahne */
function plough(c, X, Z, r, dirB) {
  const Y = 0, on = true;
  c.foot('Räumfahrzeug', X, Y, Z);
  c.dim('Lkw', X, Y, Z, Y + 3.7);
  shadowBox(c, X - 1.3, X + 1.3, Z, Z + 8, 3.6, Y, 0.35);
  const orange = '#f07a1a';
  // Aufbau hinter der Kabine (Streugutbehälter), Kabine
  let s = solid(c, X - 1.25, X + 1.25, 1.1, 3.4, Z + 2.4, Z + 7.5, orange, { top: '#f4f6f8' });
  s += solid(c, X - 1.25, X + 1.25, 0.9, 3.65, Z + 0.25, Z + 2.4, orange, { top: '#f4f6f8', face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    const gl = c.air(mix('#2a3550', c.T.sky[2] ?? '#bcd', 0.25), ZZ, 0.8);
    let t = P(F.q(0.15, 1.45, w - 0.15, 2.55), gl) + P(F.q(0.2, 0.25, w - 0.2, 0.85), c.air('#2a2c30', ZZ, 0.8));
    t += P(F.q(0.08, 2.62, w - 0.08, 2.75), c.air('#1e2024', ZZ, 0.8));
    return t;
  } });
  // Räder vorn (unter dem Schild sichtbar)
  for (const sx of [-1, 1]) s += rq(c, X + sx * 1.05 - 0.22, 0, X + sx * 1.05 + 0.22, 0.95, Z + 0.4, '#16171a');
  // Räumschild: schräg (eine Seite weiter vorn), gelb-schwarze Warnmarkierung, Schnee davor
  const a0 = [X - dirB * 1.9, Z - 1.9], a1 = [X + dirB * 1.6, Z - 0.6];
  s += quad(c, [[a0[0], 0, a0[1]], [a1[0], 0, a1[1]], [a1[0], 1.15, a1[1]], [a0[0], 1.15, a0[1]]], c.air(c.shade(orange, [0, 0.2, -1]), Z, 0.85));
  let st = '';
  for (let t = 0; t < 1; t += 0.14) { const p0 = [a0[0] + (a1[0] - a0[0]) * t, a0[1] + (a1[1] - a0[1]) * t], p1 = [a0[0] + (a1[0] - a0[0]) * (t + 0.07), a0[1] + (a1[1] - a0[1]) * (t + 0.07)]; st += dq([c.p(p0[0], 0.85, p0[1]), c.p(p1[0], 0.85, p1[1]), c.p(p1[0], 1.15, p1[1]), c.p(p0[0], 1.15, p0[1])]); }
  s += P(st, '#1e2024', O(0.85));
  // Schneewalze vor dem Schild, Schneefahne zur abgewandten Seite
  const sr = r.fork('fahne');
  let snow = '';
  for (let i = 0; i < 10; i++) { const t = sr.range(0, 1), x = a0[0] + (a1[0] - a0[0]) * t, z = a0[1] + (a1[1] - a0[1]) * t - 0.4, q = c.p(x, 0.3, z), rx = c.sx(sr.range(0.3, 0.6), z); snow += `M${n(q[0] - rx)} ${n(q[1])}a${n(rx)} ${n(rx * 0.7)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(rx * 0.7)} 0 1 0 ${n(-2 * rx)} 0`; }
  for (let i = 0; i < 14; i++) { const t = i / 14, q = c.p(a1[0] + dirB * (0.3 + t * 2.6), 0.35 + Math.sin(t * 2.4) * 0.55, a1[1] + t * 1.2), rx = c.sx(0.28 + t * 0.3, Z); snow += `M${n(q[0] - rx)} ${n(q[1])}a${n(rx)} ${n(rx * 0.8)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(rx * 0.8)} 0 1 0 ${n(-2 * rx)} 0`; }
  s += P(snow, '#f4f7fa', O(0.85));
  // Scheinwerfer, Rundumleuchten auf dem Dach
  for (const sx of [-1, 1]) { const q = c.p(X + sx * 0.85, 1.25, Z + 0.24); s += C(q[0], q[1], Math.max(1, c.sx(0.13, Z)), '#fffbe8') + glow({ ...c, L: 3 }, q[0], q[1], c.sx(2.2, Z), '#fff4d0', '#ffffff', on ? 0.9 : 0.5); }
  for (const sx of [-1, 1]) {
    const q = c.p(X + sx * 0.8, 3.78, Z + 0.6);
    s += rq(c, X + sx * 0.8 - 0.14, 3.65, X + sx * 0.8 + 0.14, 3.9, Z + 0.6, '#ff9a1a') + glow({ ...c, L: 3 }, q[0], q[1], c.sx(1.5, Z), '#ff8a10', '#ffd090', 0.9);
    hook(c, { t: 'led', x: q[0], y: q[1], r: c.sx(1.2, Z), col: '#ff9a1a' });
  }
  c.lights.push([c.p(X, 1.2, Z)[0], c.p(X, 1.2, Z)[1], c.p(X, 0, Z)[1], '#fff4d0']);
  return s;
}
/** Schneestange (orange mit Reflektor) am Fahrbahnrand */
function snowPole(c, X, Z) {
  c.foot('Schneestange', X, 0, Z);
  const a = c.p(X, 0, Z), b = c.p(X, 2.0, Z), w = Math.max(0.6, c.sx(0.05, Z));
  let s = R(a[0] - w / 2, b[1], w, a[1] - b[1], c.air('#f07a1a', Z, 0.7));
  for (let y = 0.3; y < 2; y += 0.45) { const q = c.p(X, y, Z); s += R(q[0] - w / 2, q[1] - c.sx(0.12, Z), w, c.sx(0.12, Z), c.air('#1e2024', Z, 0.7)); }
  return s;
}
/** Schneetreiben vor dem Bild: schräge Striche in Böen (zwei Größen), Weißschleier am Horizont */
function blizzard(c, r, dense) {
  const W = c.W, H = c.H, sl = c.wind >= 0 ? 1 : -1;
  let a = '', b = '';
  const k = c.lite ? 140 : 320;
  for (let i = 0; i < k; i++) {
    const x = r.range(-60, W + 60), y = r.range(-20, H), big = r.chance(0.25), l = big ? r.range(14, 30) : r.range(5, 12);
    const seg2 = `M${n(x)} ${n(y)}l${n(sl * l * 0.9)} ${n(l * 0.45)}`;
    if (big) b += seg2; else a += seg2;
  }
  let s = R(0, c.hz - H * 0.25, W, H * 0.5, c.lgu([[0, '#f2f5f8', 0], [0.5, '#f2f5f8', dense ? 0.55 : 0.35], [1, '#f2f5f8', 0]], 0, c.hz - H * 0.25, 0, c.hz + H * 0.25));
  s += Ln(a, '#ffffff', 1.1, ' stroke-linecap="round" opacity=".7"') + Ln(b, '#ffffff', 2.2, ' stroke-linecap="round" opacity=".55"');
  return s;
}
/** Landstraße im Schneesturm: geräumte Spuren, Verwehungen, Schneestangen, Räumfahrzeug kommt entgegen, Auto im Graben */
function stormItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, rw = 7;
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), hw = halfW(c, 400, 1.3) + 40;
  // Schneedecke über das ganze Land (auch nachts, wenn die Tageszeit keinen Schnee liegen hat)
  const snowC = c.T.night ? '#9aa6bc' : '#eef2f6';
  let ground = flat(c, [[-hw, za], [hw, za], [hw, 2000], [-hw, 2000]], 0.002, c.air(snowC, 200, 0.6));
  // Fahrbahn: grau mit Schneeresten, zwei dunklere Fahrspuren, Verwehungen am Rand
  ground += flat(c, [[X - rw / 2, za], [X + rw / 2, za], [X + rw / 2, Z0 + 400], [X - rw / 2, Z0 + 400]], 0.004, c.air(c.T.night ? '#6a7488' : '#c8ced6', Z0, 0.7));
  for (const u of [-1.9, -0.9, 0.9, 1.9]) ground += flat(c, [[X + u - 0.3, za], [X + u + 0.3, za], [X + u + 0.3, Z0 + 300], [X + u - 0.3, Z0 + 300]], 0.006, c.air(c.T.night ? '#5a6478' : '#aab2bc', Z0, 0.75), O(0.45));
  for (const sd of [-1, 1]) ground += flat(c, [[X + sd * rw / 2, za], [X + sd * (rw / 2 + 0.9), za], [X + sd * (rw / 2 + 0.9), Z0 + 300], [X + sd * rw / 2, Z0 + 300]], 0.008, c.air(lighten(snowC, 0.03), Z0, 0.6));
  // Schneestangen beidseits alle 25 m
  for (const sd of [-1, 1]) for (let z = Math.max(za + 5, 9); z < Z0 + 220; z += 25) { const zz = z + (sd > 0 ? 8 : 0), xx = X + sd * (rw / 2 + 0.6); items.push({ z: zz, f: () => snowPole(c, xx, zz) }); }
  // Räumfahrzeug auf der Gegenfahrbahn, kommt auf die Kamera zu
  const dirB = r.sign(), Xp = X + dirB * 1.2;
  items.push({ z: Z0, f: () => plough(c, Xp, Z0, r.fork('pflug'), dirB) });
  // zweites Fahrzeug weit hinten (nur Lichter im Treiben)
  items.push({ z: Z0 + 60, f: () => { const q = c.p(X - dirB * 1.6, 1, Z0 + 60); return glow({ ...c, L: 3 }, q[0] - 3, q[1], 10, '#fff4d0', '#ffffff', 0.7) + glow({ ...c, L: 3 }, q[0] + 3, q[1], 10, '#fff4d0', '#ffffff', 0.7); } });
  // Auto im Graben mit Warnblinker, Fahrer telefoniert, Helfer schaufelt
  const sd = -dirB, zc = Z0 + r.range(3, 6), xc = X + sd * (rw / 2 + 2.8), rr = r.fork('auto');
  items.push({ z: zc, f: () => {
    let s = car(c, xc, zc, sd, rr.pick(['#8c2f2f', '#2f5d8a', '#3a3a40', '#e2e0d8']), rr);
    // Schnee auf dem Dach und an der Flanke (Auto steckt fest)
    s += quad(c, [[xc - 1.3, 1.42, zc + 0.15], [xc + 1.0, 1.42, zc + 0.15], [xc + 1.0, 1.52, zc + 1.6], [xc - 1.3, 1.52, zc + 1.6]], '#f4f7fa');
    let dr = '';
    for (let i = 0; i < 6; i++) { const q = c.p(xc - 2 + i * 0.8, 0.25, zc - 0.15), rx = c.sx(0.6, zc); dr += `M${n(q[0] - rx)} ${n(q[1])}a${n(rx)} ${n(rx * 0.55)} 0 1 1 ${n(2 * rx)} 0z`; }
    s += P(dr, '#f4f7fa');
    for (const x of [xc - 2.1, xc + 2.1]) { const q = c.p(x, 0.75, zc); s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(1.4, zc), '#ffa020', '#fff0c0', 0.9); hook(c, { t: 'led', x: q[0], y: q[1], r: c.sx(0.6, zc), col: '#ffa020' }); }
    return s;
  } });
  // Warndreieck hinter dem Auto
  const zt = zc - 6;
  if (zt > za + 1) items.push({ z: zt, f: () => { const xt = xc - sd * 0.5, a = c.p(xt - 0.3, 0, zt), b = c.p(xt + 0.3, 0, zt), t = c.p(xt, 0.5, zt); c.foot('Warndreieck', xt, 0, zt); return P(`M${n(a[0])} ${n(a[1])}L${n(t[0])} ${n(t[1])}L${n(b[0])} ${n(b[1])}z`, '#d0302a') + P(`M${n(a[0] + (b[0] - a[0]) * 0.25)} ${n(a[1] - (a[1] - t[1]) * 0.15)}L${n(t[0])} ${n(t[1] + (a[1] - t[1]) * 0.4)}L${n(b[0] - (b[0] - a[0]) * 0.25)} ${n(a[1] - (a[1] - t[1]) * 0.15)}z`, '#f4f2ec'); } });
  const pr = r.fork('leute');
  items.push({ z: zc - 1.2, f: () => standing(c, xc - sd * 1.2, zc - 1.2, pr.fork('f'), { dir: -sd, hands: [[-7, 96], [9, 50]], coat: '#3a4a6a', kind: 'jacke' }) });
  items.push({ z: zc - 0.9, f: () => {
    const Xs = xc + sd * 2.6, hm = 1.78, hands = [[-6, 40], [8, 58]];
    let s = worker(c, Xs, zc - 0.9, pr.fork('s'), { dir: -sd, hm, hands, kind: 'jacke' });
    const a = handAt(c, Xs, zc - 0.9, hm, hands[0], 0), b = handAt(c, Xs, zc - 0.9, hm, hands[1], 1), u = c.sx(hm, zc) / 100;
    s += Ln(`M${n(b[0])} ${n(b[1])}L${n(a[0] + (a[0] - b[0]) * 0.6)} ${n(a[1] + u * 8)}`, '#6a4a2a', Math.max(0.6, u * 1.2)) + P(`M${n(a[0] + (a[0] - b[0]) * 0.6 - u * 4)} ${n(a[1] + u * 8)}h${n(u * 8)}l${n(-u)} ${n(u * 5)}h${n(-u * 6)}z`, '#5a6068');
    return s;
  } });
  // Treiben vor allem
  const front = blizzard(c, r.fork('treiben'), !lit(c));
  return { items, ground, front, people: 0, keep: () => false };
}

// ------------------------------------------------------------------------------------------------ Weinlese
/** Rebzeile quer zum Blick bei Tiefe z (Vorderkante): Laubwand mit gezackter Krone, Herbstflecken, Trauben unten,
 * Stämme und Pfähle darunter. Weit hinten nur noch die Laubwand. */
function vineRow(c, xa, xb, z, r) {
  const T = c.T, top = 1.8 + r.range(-0.05, 0.05), bot = 0.55, d = 0.4;
  // im Schnee (Eisweinlese) sind die Reben kahl: Holzton, Schnee obenauf, keine Laubflecken
  const leaf = T.snow ? r.pick(['#7a6650', '#6e5c48']) : r.pick(['#5a8236', '#66863a', '#72883a', '#8a8a3a', '#9a8a3a']), aut = r.pick(['#c8a03a', '#c0862e', '#a8542a']);
  const px = c.sx(1, z);
  let s = '';
  // Stämme und Pfähle (unter der Laubwand sichtbar)
  if (px > 9) {
    let st = '';
    for (let x = Math.ceil(xa / 1.2) * 1.2; x < xb; x += 1.2) st += seg(c, [x, 0, z + 0.2], [x + 0.08, bot + 0.05, z + 0.2]);
    s += Ln(st, c.air('#5a4634', z, 0.8), Math.max(0.6, c.sx(0.07, z)));
  }
  let po = '';
  for (let x = Math.ceil(xa / 6) * 6; x < xb && px > 4; x += 6) po += seg(c, [x, 0, z + 0.05], [x, top + 0.2, z + 0.05]);
  // Laubwand: Oberseite (bei Blick von oben), Vorderseite mit gezackter Krone und weicher Unterkante
  const step = Math.max(0.5, 9 / px), tops = [];
  for (let x = xa; x <= xb + step; x += step) tops.push([x, top + r.range(-0.14, 0.12)]);
  if (c.camY > top) s += P(dq([c.p(xa, top, z), c.p(xb, top, z), c.p(xb, top, z + d), c.p(xa, top, z + d)]), c.air(T.snow ? '#eef2f6' : c.shade(lighten(leaf, 0.1), [0, 1, 0]), z, 0.85));
  let f = `M${n(c.p(xa, bot, z)[0])} ${n(c.p(xa, bot, z)[1])}`;
  for (const [x, y] of tops) { const q = c.p(x, y, z); f += `L${n(q[0])} ${n(q[1])}`; }
  for (let i = tops.length - 1; i >= 0; i--) { const q = c.p(tops[i][0], bot + (i % 2 ? 0.02 : -0.08), z); f += `L${n(q[0])} ${n(q[1])}`; }
  s += P(f + 'z', c.air(c.shade(leaf, [0, 0.15, -1]), z, 0.85), T.snow ? O(0.6) : '');
  // Herbstlaub und Trauben nur vorn, wo sie lesbar sind
  if (px > 25) {
    let au = '', gr = '';
    for (let x = xa + r.range(0, 1); x < xb; x += r.range(0.35, 0.9)) { const q = c.p(x, r.range(bot + 0.3, top - 0.15), z - 0.01), u = c.sx(r.range(0.08, 0.18), z); au += `M${n(q[0] - u)} ${n(q[1])}a${n(u)} ${n(u * 0.7)} 0 1 0 ${n(2 * u)} 0a${n(u)} ${n(u * 0.7)} 0 1 0 ${n(-2 * u)} 0`; }
    if (!T.snow) s += P(au, c.air(c.shade(aut, [0, 0.15, -1]), z, 0.8), O(0.7));
    if (px > 30) {
      // Trauben: je Traube ein gerundetes Dreieck mit Glanzpunkt, nur an den vorderen Zeilen
      const v = c.sx(0.09, z), lw = Math.max(0.6, v * 0.9);
      for (let x = xa + r.range(0, 0.6); x < xb; x += r.range(0.7, 1.3)) {
        const q = c.p(x, bot + r.range(-0.04, 0.1), z - 0.02);
        gr += `M${n(q[0] - v)} ${n(q[1])}h${n(2 * v)}l${n(-v)} ${n(v * 2)}z`;
      }
      s += P(gr, c.air('#3e2a58', z, 0.85), ` stroke="${c.air('#3e2a58', z, 0.85)}" stroke-width="${n(lw)}" stroke-linejoin="round"`);
    }
  }
  s += Ln(po, c.air('#7a6a54', z, 0.8), Math.max(0.6, c.sx(0.07, z)));
  return s;
}
/** Lesekiste (rot, grün oder gelb) mit Trauben */
function crate(c, X, Z, col, Y = 0) {
  if (!Y) c.foot('Kiste', X, 0, Z);
  let s = solid(c, X - 0.3, X + 0.3, Y, Y + 0.3, Z, Z + 0.4, col, NS);
  const q = c.p(X, Y + 0.31, Z + 0.15), u = c.sx(0.26, Z);
  s += E(q[0], q[1], u, u * 0.3, c.air('#3e2a58', Z, 0.85));
  return s;
}
/** Schmalspurtraktor mit Traubenwagen (Seitenansicht), Fahrtrichtung dir */
function tractor(c, X, Z, dir, r) {
  const col = r.pick(['#b8382c', '#2e7d4f', '#2f5d8a']);
  c.foot('Traktor', X, 0, Z);
  c.dim('Auto', X, 0, Z, 1.5);
  shadowBox(c, X - 5, X + 1.6, Z, Z + 1.3, 2.2, 0, 0.35);
  // Anhänger hinter dem Traktor mit Traubenberg
  const tx = X - dir * 3.6;
  let s = solid(c, tx - 1.5, tx + 1.5, 0.65, 1.35, Z + 0.1, Z + 1.3, '#a8a8ae', NS);
  const a = c.p(tx - 1.45, 1.35, Z + 0.1), b = c.p(tx + 1.45, 1.35, Z + 0.1), t = c.p(tx, 1.75, Z + 0.7);
  s += P(`M${n(a[0])} ${n(a[1])}Q${n(t[0])} ${n(2 * t[1] - a[1])} ${n(b[0])} ${n(b[1])}z`, c.air('#3e2a58', Z, 0.85));
  const tw = c.p(tx, 0.38, Z);
  s += C(tw[0], tw[1], c.sx(0.38, Z), '#1a1a1e') + C(tw[0], tw[1], c.sx(0.16, Z), '#6a6a70');
  s += Ln(seg(c, [tx + dir * 1.5, 0.7, Z + 0.6], [X - dir * 1.2, 0.7, Z + 0.6]), '#2a2c30', Math.max(0.6, c.sx(0.06, Z)));
  // Traktor: Motorhaube, Sitz, Bügel, Räder
  s += solid(c, X - 1.2, X + 1.3, 0.55, 1.25, Z + 0.3, Z + 1.0, col, NS);
  s += solid(c, X - dir * 1.3 - 0.35, X - dir * 1.3 + 0.35, 0.9, 1.4, Z + 0.35, Z + 0.95, '#2a2c30', NS);
  const cb = X - dir * 1.0;
  s += Ln(seg(c, [cb, 1.25, Z + 0.25], [cb, 2.3, Z + 0.25]) + seg(c, [cb - dir * 0.7, 2.3, Z + 0.25], [cb, 2.3, Z + 0.25]) + seg(c, [cb - dir * 0.7, 2.3, Z + 0.25], [cb - dir * 0.7, 1.3, Z + 0.25]), '#2a2c30', Math.max(0.6, c.sx(0.07, Z)));
  const rb = c.p(X - dir * 0.9, 0.62, Z), fb = c.p(X + dir * 0.95, 0.38, Z);
  s += C(rb[0], rb[1], c.sx(0.62, Z), '#1a1a1e') + C(rb[0], rb[1], c.sx(0.28, Z), lighten(col, 0.1)) + C(fb[0], fb[1], c.sx(0.38, Z), '#1a1a1e') + C(fb[0], fb[1], c.sx(0.17, Z), lighten(col, 0.1));
  // Scheinwerfer vorn (Nachtlese): Lichtkegel auf den Weg, Arbeitslicht am Bügel
  const hl = c.p(X + dir * 1.3, 1.0, Z + 0.4);
  if (lit(c)) {
    const tip = c.p(X + dir * 9, 0, Z + 0.4), tip2 = c.p(X + dir * 9, 0, Z - 1.5);
    s += P(`M${n(hl[0])} ${n(hl[1])}L${n(tip[0])} ${n(tip[1])}L${n(tip2[0])} ${n(tip2[1])}z`, '#fff2c8', O(0.22));
    const wl = c.p(cb, 2.35, Z + 0.25);
    s += glow({ ...c, L: 3 }, wl[0], wl[1], c.sx(1.4, Z), '#fff2c8', '#ffffff', 0.7);
    c.lights.push([wl[0], wl[1], c.p(cb, 0, Z)[1], '#fff2c8']);
  }
  s += C(hl[0], hl[1], Math.max(1, c.sx(0.1, Z)), lit(c) ? '#fffbe8' : '#d8d4c8') + (lit(c) ? glow({ ...c, L: 3 }, hl[0], hl[1], c.sx(1.2, Z), '#fff2c8', '#ffffff', 0.9) : '');
  return s;
}
/** Weinlese: vorn der Wirtschaftsweg mit Traktor, Kisten und Leserinnen, dahinter Rebzeilen quer zum Blick,
 * in den Gassen Leserinnen (Schultern über der Laubwand) */
function harvestItems(c, p, pl, r) {
  const items = [], X = pl.X, Z0 = pl.Z, T = c.T;
  const za = Math.max(zNear(c, 0, 0) * 1.02, 2), gap = 2.4, zr = Math.max(Z0 + 1, za + 6), zEnd = zr + 50;
  const hw = (z) => halfW(c, z, 1.06) + 1;
  const soil = T.snow ? '#e8eef2' : '#8a7a58';
  let ground = flat(c, [[-hw(zEnd), za], [hw(zEnd), za], [hw(zEnd), zEnd], [-hw(zEnd), zEnd]], 0.002, c.air(c.shade(soil, [0, 1, 0]), Z0, 0.85));
  // Gassen begrünt, Weg vorn hell
  let gs = '';
  for (let z = zr + 0.4; z < zEnd; z += gap) gs += dq([c.p(-hw(z), 0.003, z), c.p(hw(z), 0.003, z), c.p(hw(z), 0.003, z + gap * 0.62), c.p(-hw(z), 0.003, z + gap * 0.62)]);
  ground += P(gs, c.air(c.shade(T.snow ? '#f2f5f8' : '#6e8a40', [0, 1, 0]), Z0, 0.8), O(0.8));
  ground += flat(c, [[-hw(zr), za], [hw(zr), za], [hw(zr), zr - 0.3], [-hw(zr), zr - 0.3]], 0.004, c.air(c.shade(T.snow ? '#e4e8ec' : '#c2b496', [0, 1, 0]), Z0, 0.85));
  const rr = r.fork('zeilen');
  for (let z = zr, i = 0; z < zEnd; z += gap, i++) { const rz = rr.fork(`z${i}`), zz = z, w = hw(z); items.push({ z: zz, f: () => vineRow(c, -w, w, zz, rz) }); }
  // Leserinnen in den Gassen: Schultern und Köpfe über der Laubwand, Hände an der Rebe
  const lr = r.fork('lese'), CC = ['#c0392b', '#2e7d4f', '#e8a23a'];
  const k = c.lite ? 6 : 9;
  for (let j = 0; j < k; j++) {
    const row = lr.int(0, 6), Zi = zr + row * gap + gap * 0.55, Xi = X + lr.range(-0.9, 0.9) * hw(Zi) * 0.8, rp = lr.fork(`p${j}`);
    const hands = rp.pick([[[-12, 64], [10, 56]], [[-9, 58], [13, 66]], [[-14, 72], [8, 60]]]);
    items.push({ z: Zi, f: () => standing(c, Xi, Zi, rp, { back: rp.chance(0.3), dir: rp.sign(), hands, coat: rp.pick(['#3a6a8a', '#8a3b3b', '#c8a060', '#4f6d4f', '#e8e4dc']), cap: rp.chance(0.6) ? rp.pick(['#e8e4dc', '#c8a060', '#2a4a6a']) : undefined }) });
  }
  // Wirtschaftsweg vorn: Traktor mit Traubenwagen, Kistenstapel, zwei Leserinnen mit Kisten
  const sd = r.sign(), zt = Math.max(za + 2.5, zr - 2.2);
  items.push({ z: zt, f: () => tractor(c, X + sd * 3.2, zt, -sd, r.fork('traktor')) });
  const ks = r.fork('kisten');
  for (let i = 0; i < 5; i++) {
    const xk = X - sd * (2.2 + (i % 3) * 0.65), zk = zr - 0.9, Yk = i >= 3 ? 0.3 : 0, col = ks.pick(CC);
    items.push({ z: zk - i * 0.001, f: () => crate(c, xk + (i >= 3 ? 0.3 : 0), zk, col, Yk) });
  }
  const zp = Math.max(za + 1.2, zr - 1.6), pr = r.fork('leute');
  items.push({ z: zp, f: () => standing(c, X - sd * 0.6, zp, pr.fork('a'), { dir: sd, hands: [[-10, 52], [10, 52]], coat: '#8a3b3b', cap: '#e8e4dc' }) + crate(c, X - sd * 0.6, zp - 0.35, '#2e7d4f', 0.85) });
  items.push({ z: zp + 0.4, f: () => standing(c, X - sd * 3.8, zp + 0.4, pr.fork('b'), { dir: -sd, hands: [[-11, 46], [12, 62]], coat: '#4f6d4f' }) });
  return { items, ground, people: 0, keep: () => false };
}

const LAND = (o) => ({ own: true, fam: 'land', fit: false, center: true, ...o, pre: (c, p, pl) => { pl.noPath = true; pl.noTrees = true; pl.band = [0, pl.Z + (o.band ?? 80)]; pl.hw = Math.max(pl.hw, 40); } });
export const SAISON_M = {
  'wetter:schneesturm': LAND({ dims: { w: 16, h: 4, d: 10 }, frac: 1.0, zMin: 12, zMax: 16, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.44 }, eye: { high: 6 }, cam: { wide: 1.8, close: 1.7, low: 1.1 }, band: 400, build: stormItems }),
  'agrar:weinlese': LAND({ dims: { w: 14, h: 2, d: 10 }, frac: 1.0, zMin: 8, zMax: 11, tf: { wide: 0.4, close: 0.44, low: 0.5, high: 0.5 }, eye: { high: 7 }, cam: { wide: 3.4, close: 3.0, low: 2.4 }, band: 70, build: harvestItems }),
};
