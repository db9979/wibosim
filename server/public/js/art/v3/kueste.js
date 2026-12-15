// Stufe 3, Wasser: Reede (Frachter liegen vor Anker und warten, Lotsenboot, Tonne), Leuchtturm am Ende einer Mole
// (Blockwurf, Spaziergänger, Gischt, nachts Lichtfinger) und Straßenbrücke über den Fluss (Stabbogen, Pfeiler im
// Wasser, Autos und Lkw auf der Fahrbahn). Kulisse „Wasser“: die Kamera steht auf dem Kai, alles auf dem Wasser
// spiegelt sich (c.wst.refl). Schiffe melden ihren Grundriss (c.ship), Brücke und Mole ihre Fläche (c.wst.piers).
import { lighten, darken, mix, n, dq, P, R, C, E, Ln, O, glow, lamp, castPole, contact } from './core.js';
import { solid, rq, textAt } from './bau3.js';
import { standing } from './figur.js';
import { car } from './bauten.js';
import { freighter } from './anlagen.js';
import { halfW, seg, withFore, boxTruck } from './szenen.js';
import { cylV, quad } from './orte.js';

const lit = (c) => !!(c.T.night || c.T.lamps);
const hook = (c, o) => { if (c.mirror == null && c.hooks && c.hooks.length < 150) c.hooks.push(o); };
const QY = 1.3;
const NS = { snow: false };
/** Zeichenauftrag ins Bild und in die Spiegelung */
const both = (c, items, z, f) => { items.push({ z, f }); c.wst?.refl?.push({ z, f }); };

// ------------------------------------------------------------------------------------------------ Reede
/** Ankerkette vom Bug schräg ins Wasser, Ankerlichter (nachts) an Bug und Heck */
function anchorGear(c, x0, x1, z0, aft) {
  const bx = aft < 0 ? x1 : x0, bd = aft < 0 ? 1 : -1, sx = aft < 0 ? x0 : x1;
  const a = c.p(bx + bd * 4, 10, z0 - 0.1), b = c.p(bx + bd * 13, 0, z0 - 6);
  let s = Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, c.air('#3a3028', z0, 0.8), Math.max(0.5, c.sx(0.25, z0)));
  if (lit(c)) for (const [x, y] of [[bx + bd * 5, 17], [sx, 34]]) { const q = c.p(x, y, z0); s += C(q[0], q[1], Math.max(0.8, c.sx(0.5, z0)), '#fffbe8') + glow({ ...c, L: 3 }, q[0], q[1], Math.max(4, c.sx(6, z0)), '#fff4d0', '#ffffff', 0.8); }
  return s;
}
/** Lotsenboot (14 m): orangefarbener Rumpf, Steuerhaus, Schriftzug, Bugwelle und Kielwasser */
function pilotBoat(c, X, Z, dir) {
  const L = 14, x0 = X - L / 2, x1 = X + L / 2;
  c.foot('Boot', X, 0, Z);
  c.ship('Lotsenboot', x0, x1, Z, Z + 4.2);
  let s = '';
  // Kielwasser hinter dem Heck, Bugwelle
  const st = c.p(dir > 0 ? x0 : x1, 0, Z + 2), bw = c.p(dir > 0 ? x1 : x0, 0, Z);
  s += P(`M${n(st[0])} ${n(st[1])}l${n(-dir * c.sx(26, Z))} ${n(c.sx(0.4, Z))}l0 ${n(c.sx(1.2, Z))}z`, '#f4f8fa', O(0.45)) + E(bw[0], bw[1], c.sx(2.4, Z), c.sx(0.35, Z), '#f4f8fa', O(0.7));
  s += c.box(x0, x1, 0, 1.6, Z, Z + 4.2, (nm, F, w, h, nv) => P(F.q(0, 0, w, h), c.air(c.shade(nm === 'top' ? '#e8e4dc' : '#e8642a', nv), Z, 0.9)) + (nm === 'front' ? P(F.q(0, 0, w, 0.35), c.air('#2a2c30', Z, 0.9)) : ''));
  const cx0 = dir > 0 ? X - 2 : X - 3, cx1 = cx0 + 5;
  s += solid(c, cx0, cx1, 1.6, 3.6, Z + 0.6, Z + 3.6, '#f2f0ea', { ...NS, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0.3, 1.1, w - 0.3, 1.8), c.air(lit(c) ? '#ffd890' : '#2a3550', ZZ, 0.8)) : '') });
  s += textAt(c, X + dir * 3.4, 0.55, Z - 0.02, 0.6, 'LOTSE', '#ffffff', { weight: 800 });
  s += Ln(seg(c, [cx0 + 2.5, 3.6, Z + 2], [cx0 + 2.5, 6, Z + 2]), '#3a3d44', Math.max(0.5, c.sx(0.08, Z)));
  return s;
}
/** Fahrwassertonne (rot oder grün, Toppzeichen) */
function buoy(c, X, Z, col) {
  c.foot('Tonne', X, 0, Z);
  c.ship('Tonne', X - 0.9, X + 0.9, Z, Z + 1.8);
  let s = cylV(c, X, Z, 0, 1.4, 0.9, col) + cylV(c, X, Z, 1.4, 2.6, 0.18, '#3a3d44');
  const t = c.p(X, 3.0, Z), u = c.sx(0.45, Z);
  s += col === '#c0392b' ? R(t[0] - u, t[1] - u, 2 * u, 2 * u, col) : P(`M${n(t[0] - u)} ${n(t[1] + u)}L${n(t[0])} ${n(t[1] - u)}L${n(t[0] + u)} ${n(t[1] + u)}z`, col);
  if (lit(c)) { s += glow({ ...c, L: 3 }, t[0], t[1], Math.max(4, c.sx(2, Z)), col === '#c0392b' ? '#ff4a3a' : '#4aff7a', '#ffffff', 0.9); hook(c, { t: 'led', x: t[0], y: t[1], r: c.sx(0.8, Z), col: col === '#c0392b' ? '#ff4a3a' : '#4aff7a' }); }
  return s;
}
/** Münzfernrohr auf Säule an der Kaikante */
function telescope(c, X, Z, dir) {
  const Y = c.ground(X, Z);
  c.foot('Fernrohr', X, Y, Z);
  c.shadowOn(castPole(c, X, Z, 1.3, 0.2, Y) + contact(c, X, Y, Z, 0.6, 0.5, 0.3));
  let s = cylV(c, X, Z, Y, Y + 1.15, 0.07, '#2f5a6a') + cylV(c, X, Z, Y, Y + 0.1, 0.25, '#2f5a6a');
  const a = c.p(X - dir * 0.25, Y + 1.25, Z), b = c.p(X + dir * 0.45, Y + 1.42, Z + 0.3), w = Math.max(1.5, c.sx(0.2, Z));
  s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, '#3a7a8a', w, ' stroke-linecap="round"') + C(...c.p(X, Y + 1.25, Z), w * 0.7, '#2f5a6a');
  return s;
}
/** Reede: fünf bis acht Frachter vor Anker in gestaffelter Tiefe, Lotsenboot, Tonnen; vorn Fernrohr und Zuschauer */
function roadsItems(c, p, pl, r) {
  const items = [], st = c.wst, zq = st?.zq ?? pl.Z + 6;
  const k = c.lite ? r.int(3, 5) : r.int(4, 6), sr = r.fork('schiffe'), placed = [];
  for (let i = 0; i < k; i++) {
    const z0 = zq + 300 + ((i + sr.range(0.1, 0.9)) / k) * 700, L = sr.range(120, 185), beam = sr.range(22, 30), aft = sr.sign();
    const hw = halfW(c, z0, 1);
    // freie Stelle ohne Überdeckung, ganz auf Wasser (die Küstenkulisse hat Landzungen an den Seiten)
    const wet = (x) => !c.water || [[x - L / 2 - 10, z0], [x + L / 2 + 10, z0], [x - L / 2 - 10, z0 + beam], [x + L / 2 + 10, z0 + beam], [x, z0 + beam / 2]].every(([a, b]) => c.water(a, b));
    let Xc = null;
    for (let t = 0; t < 12; t++) { const x = sr.range(-hw * 0.95, hw * 0.95); if (wet(x) && !placed.some(([xx, z, l]) => Math.abs(xx - x) < (l + L) * 0.55 && Math.abs(z - z0) < 220)) { Xc = x; break; } }
    if (Xc == null) continue;
    placed.push([Xc, z0, L]);
    const x0 = Xc - L / 2, x1 = Xc + L / 2, fr = freighter(c, x0, x1, z0, z0 + beam, sr.fork(`f${i}`), aft);
    both(c, items, z0, () => fr() + anchorGear(c, x0, x1, z0, aft));
  }
  const dir = r.sign(), zb = zq + r.range(45, 80), xb = -dir * r.range(10, 30);
  both(c, items, zb, () => pilotBoat(c, xb, zb, dir));
  const tr = r.fork('tonnen');
  for (let i = 0; i < 2; i++) { const z = zq + tr.range(28, 60) + i * 30, x = (i ? 1 : -1) * tr.range(14, 30); both(c, items, z, () => buoy(c, x, z, i ? '#2e8a4a' : '#c0392b')); }
  const sd = c.edgeProp ?? r.sign(), Zt = zq - 1.1, Xt = sd * Math.min(6, halfW(c, Zt, 1) * 0.6);
  c.edgeProp = sd;
  items.push({ z: Zt, f: () => telescope(c, Xt, Zt, -sd) });
  return { items, people: 2, keep: (X, Z) => Z < zq - 1.5 };
}

// ------------------------------------------------------------------------------------------------ Leuchtturm
/** Blockwurf (Steine) längs einer Molenseite bei x = X von z0 bis z1 */
function riprap(c, X, z0, z1, sd, r) {
  let d = '', dl = '';
  for (let z = z0; z < z1; z += r.range(0.9, 1.6)) {
    const q = c.p(X + sd * r.range(0.3, 1.4), r.range(0.1, 0.8), z), rx = c.sx(r.range(0.4, 0.75), z), ry = rx * r.range(0.55, 0.8);
    d += `M${n(q[0] - rx)} ${n(q[1])}a${n(rx)} ${n(ry)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-2 * rx)} 0`;
    dl += `M${n(q[0] - rx * 0.6)} ${n(q[1] - ry * 0.3)}a${n(rx * 0.5)} ${n(ry * 0.4)} 0 1 1 ${n(rx * 0.8)} 0`;
  }
  const Zm = (z0 + z1) / 2;
  return P(d, c.air(c.shade(c.T.snow ? '#c8ccd2' : '#7e7c76', [0, 0.5, -0.8]), Zm, 0.85)) + Ln(dl, c.air('#9a9a94', Zm, 0.85), Math.max(0.5, c.sx(0.06, Zm)), O(0.7));
}
/** Leuchtturm: verjüngter Turm mit roten und weißen Bändern, Tür, Fenster, Galerie mit Geländer, Laterne, Kuppel */
function lighthouse(c, X, Z, Y, r) {
  const H = 24, r0 = 2.8, r1 = 2.0, on = lit(c) || !!c.T.wx;
  c.foot('Leuchtturm', X, Y, Z);
  c.shadowOn(castPole(c, X, Z, H, 4, Y));
  const at = (y) => r0 + ((r1 - r0) * (y - Y)) / H;
  let s = '';
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const ya = Y + (H * i) / bands, yb = Y + (H * (i + 1)) / bands, a = c.p(X - at(ya), ya, Z), b = c.p(X + at(ya), ya, Z), d = c.p(X + at(yb), yb, Z), e = c.p(X - at(yb), yb, Z);
    const col = i % 2 ? '#c0392b' : '#f2efe8', w = b[0] - a[0], L = (c.side ?? 1) > 0;
    s += P(dq([a, b, d, e]), w > 3 ? c.lgu([[0, L ? darken(col, 0.25) : lighten(col, 0.05)], [L ? 0.7 : 0.3, L ? lighten(col, 0.06) : col], [1, L ? darken(col, 0.05) : darken(col, 0.3)]], a[0], 0, b[0], 0) : col);
  }
  // Tür und Fenster
  s += rq(c, X - 0.5, Y, X + 0.5, Y + 2.2, Z - at(Y) * 0.9, c.air('#2a2c30', Z, 0.85));
  for (const y of [8, 13.5, 19]) s += rq(c, X - 0.3, Y + y, X + 0.3, Y + y + 1.0, Z - at(Y + y), c.air('#2a3550', Z, 0.85));
  // Galerie, Laterne, Kuppel
  const yg = Y + H;
  s += solid(c, X - r1 - 0.7, X + r1 + 0.7, yg, yg + 0.35, Z - 0.3, Z + 0.3, '#3a3d44', NS);
  const g0 = c.p(X - r1 - 0.6, yg + 0.35, Z), g1 = c.p(X + r1 + 0.6, yg + 1.3, Z);
  let rl = `M${n(g0[0])} ${n(g1[1])}H${n(g1[0])}`;
  for (let x = X - r1 - 0.6; x <= X + r1 + 0.61; x += 0.55) { const q = c.p(x, yg + 0.35, Z), t = c.p(x, yg + 1.3, Z); rl += `M${n(q[0])} ${n(q[1])}V${n(t[1])}`; }
  s += Ln(rl, c.air('#2a2c30', Z, 0.8), Math.max(0.5, c.sx(0.05, Z)));
  const l0 = c.p(X - 1.2, yg + 0.35, Z), l1 = c.p(X + 1.2, yg + 2.6, Z);
  s += R(l0[0], l1[1], l1[0] - l0[0], l0[1] - l1[1], on ? '#fff2c0' : c.air(mix('#9ab8c8', c.T.sky[2] ?? '#bcd', 0.4), Z, 0.8));
  s += Ln(`M${n((l0[0] + l1[0]) / 2)} ${n(l1[1])}V${n(l0[1])}`, '#2a2c30', Math.max(0.5, c.sx(0.06, Z)));
  const k0 = c.p(X - 1.5, yg + 2.6, Z), k1 = c.p(X + 1.5, yg + 2.6, Z), kt = c.p(X, yg + 3.8, Z);
  s += P(`M${n(k0[0])} ${n(k0[1])}Q${n(kt[0])} ${n(kt[1] - (k0[1] - kt[1]) * 0.6)} ${n(k1[0])} ${n(k1[1])}z`, c.air('#c0392b', Z, 0.85)) + C(kt[0], kt[1], Math.max(0.6, c.sx(0.15, Z)), '#3a3d44');
  if (on && c.mirror == null) {
    // Lichtfinger: zwei Strahlen von der Laterne, Lichthof
    const q = c.p(X, yg + 1.5, Z), dir = r.sign(), sp = c.sx(0.8, Z);
    for (const [d, a, L] of [[dir, 0.34, c.W * 0.5], [-dir, 0.14, c.W * 0.3]]) s += P(`M${n(q[0])} ${n(q[1] - sp)}L${n(q[0] + d * L)} ${n(q[1] - L * 0.03 - L * 0.035)}L${n(q[0] + d * L)} ${n(q[1] - L * 0.03 + L * 0.035)}L${n(q[0])} ${n(q[1] + sp)}z`, c.lgu([[0, '#fff4c8', a], [0.55, '#fff4c8', a * 0.35], [1, '#fff4c8', 0]], q[0], 0, q[0] + d * L, 0));
    s += glow({ ...c, L: 3 }, q[0], q[1], Math.max(10, c.sx(5, Z)), '#fff0b0', '#ffffff', 1);
    c.lights.push([q[0], q[1], c.p(X, Y, Z)[1], '#fff0b0']);
    hook(c, { t: 'led', x: q[0], y: q[1], r: c.sx(2, Z), col: '#fff0b0' });
  }
  return s;
}
/** Mole mit Leuchtturm: Molenkörper vom Kai ins Wasser, Blockwurf an den Seiten, Rundkopf mit Turm, Gischt, Spaziergänger */
function moleItems(c, p, pl, r) {
  const items = [], st = c.wst, zq = st?.zq ?? pl.Z + 6, T = c.T;
  const xm = pl.X, wm = 6, Lm = r.range(70, 105), z1 = zq + Lm, rk = 7;
  st?.piers.push({ x0: xm - wm / 2, x1: xm + wm / 2, z0: zq - 0.5, z1: z1, y: QY }, { x0: xm - rk, x1: xm + rk, z0: z1, z1: z1 + 2 * rk, y: QY });
  const col = T.snow ? '#e4e8ec' : '#9a968c', rr = r.fork('mole');
  const mole = () => {
    let s = '';
    // Rundkopf (Achteck), Molenkörper, Seitenwand zur Kamera hin
    const ring = [];
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ring.push([xm + Math.cos(a) * rk, z1 + rk + Math.sin(a) * rk]); }
    const sideX = xm > 0 ? xm - wm / 2 : xm + wm / 2;
    s += quad(c, [[sideX, 0, zq], [sideX, 0, z1], [sideX, QY, z1], [sideX, QY, zq]], c.air(c.shade(darken(col, 0.15), [xm > 0 ? -1 : 1, 0, 0]), z1, 0.85));
    s += P(dq(ring.map(([x, z]) => c.p(x, 0, z))), c.air(darken(col, 0.3), z1, 0.85)) + P(dq(ring.map(([x, z]) => c.p(x, QY, z))), c.air(c.shade(col, [0, 1, 0]), z1, 0.85));
    s += quad(c, [[xm - wm / 2, QY, zq], [xm + wm / 2, QY, zq], [xm + wm / 2, QY, z1 + 1], [xm - wm / 2, QY, z1 + 1]], c.air(c.shade(col, [0, 1, 0]), z1, 0.85));
    // Fugen quer, Poller
    let fu = '';
    for (let z = zq + 4; z < z1; z += 4) fu += seg(c, [xm - wm / 2, QY + 0.01, z], [xm + wm / 2, QY + 0.01, z]);
    s += Ln(fu, c.air(darken(col, 0.25), z1, 0.8), 0.6, O(0.5));
    for (const sd of [-1, 1]) s += riprap(c, xm + sd * wm / 2, zq + 1, z1, sd, rr.fork(`b${sd}`));
    return s;
  };
  // Steinschüttung und Spiegelbild enden an der Kaikante (der Kai davor verdeckt sie)
  const cut = (f) => () => { const y = c.p(0, QY, zq)[1]; return `<g clip-path="${c.clip(`M-10 -10H${c.W + 10}V${n(y)}H-10z`)}">${f()}</g>`; };
  both(c, items, z1 + 2 * rk + 1, cut(mole));
  const ZL = z1 + rk;
  both(c, items, ZL, () => lighthouse(c, xm, ZL, QY, r.fork('turm')));
  // Gischt am Molenkopf (nur im Bild, nicht gespiegelt)
  const gr = r.fork('gischt');
  items.push({ z: z1 - 0.5, f: () => {
    let d = '';
    const sd = gr.sign();
    for (let i = 0; i < 9; i++) { const q = c.p(xm + sd * gr.range(rk * 0.6, rk * 1.2), gr.range(0.3, 2.6), z1 + gr.range(0, rk)), rx = c.sx(gr.range(0.6, 1.6), z1); d += `M${n(q[0] - rx)} ${n(q[1])}a${n(rx)} ${n(rx * 0.7)} 0 1 0 ${n(2 * rx)} 0a${n(rx)} ${n(rx * 0.7)} 0 1 0 ${n(-2 * rx)} 0`; }
    return P(d, '#f4f8fa', O(T.wx === 'storm' ? 0.85 : 0.55));
  } });
  // Spaziergänger auf der Mole
  const wr = r.fork('leute');
  for (let i = 0; i < 4; i++) { const Zi = zq + wr.range(6, Lm - 4), Xi = xm + wr.range(-wm / 2 + 0.8, wm / 2 - 0.8), rp = wr.fork(`p${i}`); items.push({ z: Zi, f: () => standing(c, Xi, Zi, rp, { back: rp.chance(0.6), dir: rp.sign(), walk: true, umbrella: T.wx === 'rain' && rp.chance(0.5) ? rp.pick(['#2a3550', '#7a2f2f']) : undefined }) }); }
  // Möwen
  const mr = r.fork('moewen');
  let gull = '';
  for (let i = 0; i < 5; i++) { const x = mr.range(0.1, 0.9) * c.W, y = mr.range(0.08, 0.35) * c.H, w = mr.range(5, 11); gull += `M${n(x - w)} ${n(y - w * 0.2)}q${n(w * 0.5)} ${n(-w * 0.5)} ${n(w)} ${n(w * 0.2)}q${n(w * 0.5)} ${n(-w * 0.7)} ${n(w)} ${n(-w * 0.2)}`; }
  const sky = T.night ? '' : Ln(gull, '#3a3d44', 1.2, O(0.7));
  return { items, sky, people: 2, keep: (X, Z) => Z < zq - 1.5 };
}

// ------------------------------------------------------------------------------------------------ Straßenbrücke
/** Stabbogenbrücke quer über den Fluss: Fahrbahn auf Pfeilern, Bogen über der Hauptöffnung mit Hängern, Verkehr */
function bridgeItems(c, p, pl, r) {
  const items = [], st = c.wst, zq = st?.zq ?? pl.Z + 6, T = c.T;
  const zb = zq + r.range(28, 38), wd = 14, yd = 10, X = pl.X, span = r.range(56, 72), hw = halfW(c, zb + wd, 1.2) + 30;
  st?.piers.push({ x0: -1e5, x1: 1e5, z0: zb, z1: zb + wd, y: yd });
  const conc = T.snow ? '#e8ecef' : '#b8b4aa', steel = r.pick(['#2f6e8c', '#c0392b', '#e8e4dc', '#3f7a52']);
  // Pfeiler im Wasser (hinter der Fahrbahn gezeichnet: z hinten)
  const piers = [];
  for (let x = X - span / 2; x > -hw; x -= 36) piers.push(x);
  for (let x = X + span / 2; x < hw; x += 36) piers.push(x);
  const deckF = () => {
    let s = '';
    for (const xp of piers) {
      s += solid(c, xp - 1.6, xp + 1.6, 0, yd - 1.6, zb + 2, zb + wd - 2, conc, NS);
      s += solid(c, xp - 2.4, xp + 2.4, 0, 1.2, zb + 1.4, zb + wd - 1.4, darken(conc, 0.2), NS);
    }
    // Fahrbahnplatte mit Gesims, Untersicht
    if (c.camY < yd - 1.6) s += quad(c, [[-hw, yd - 1.6, zb], [hw, yd - 1.6, zb], [hw, yd - 1.6, zb + wd], [-hw, yd - 1.6, zb + wd]], c.air(darken(conc, 0.45), zb, 0.85));
    s += solid(c, -hw, hw, yd - 1.6, yd, zb, zb + wd, conc, { snow: true, face: (nm, F, w, h, nv, ZZ) => (nm === 'front' ? P(F.q(0, h - 0.35, w, h), c.air(lighten(conc, 0.12), ZZ, 0.85)) : '') });
    return s;
  };
  both(c, items, zb + wd + 0.2, deckF);
  // Bogen (zwei Ebenen) mit Hängern: hinten vor dem Verkehr, vorn danach
  const arch = (zz) => () => {
    const rise = span * 0.2, k = 28;
    let d = '', hg = '';
    for (let i = 0; i <= k; i++) { const t = i / k, x = X - span / 2 + span * t, y = yd + rise * 4 * t * (1 - t), q = c.p(x, y, zz); d += `${i ? 'L' : 'M'}${n(q[0])} ${n(q[1])}`; if (i % 2 === 0 && i > 0 && i < k) hg += seg(c, [x, y, zz], [x, yd, zz]); }
    const col = c.air(c.shade(steel, [0, 0, -1]), zz, 0.85);
    return Ln(d, col, Math.max(1.2, c.sx(1.4, zz)), ' stroke-linejoin="round"') + Ln(hg, col, Math.max(0.5, c.sx(0.12, zz))) + Ln(seg(c, [X - span / 2, yd + 0.2, zz], [X + span / 2, yd + 0.2, zz]), col, Math.max(1, c.sx(0.9, zz)));
  };
  both(c, items, zb + wd - 0.5, arch(zb + wd - 0.5));
  // Verkehr: Autos und Lkw in beiden Richtungen, Laternen am Geländer
  const vr = r.fork('verkehr'), CC = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#9aa2ac', '#d8c8a0', '#40553f'];
  for (const [lane, dir] of [[zb + 8.6, -1], [zb + 4.2, 1]]) {
    for (let x = -hw + vr.range(0, 20); x < hw; x += vr.range(14, 40)) {
      const rr = vr.fork(`v${n(lane)}${n(x)}`), truck = rr.chance(0.18), col = rr.pick(CC), xx = x;
      both(c, items, lane, () => (truck ? boxTruck(c, xx, lane, dir, rr) : car(c, xx, lane, dir, col, rr)));
      if (truck) x += 12;
    }
  }
  both(c, items, zb + 0.4, arch(zb + 0.4));
  // Stirnseite der Fahrbahnplatte vor dem Verkehr (die Kamera steht tiefer: sie verdeckt Räder und Unterkante), Brüstung, Laternen
  both(c, items, zb + 0.16, () => quad(c, [[-hw, yd - 1.6, zb], [hw, yd - 1.6, zb], [hw, yd, zb], [-hw, yd, zb]], c.air(c.shade(conc, [0, 0, -1]), zb, 0.85)) + quad(c, [[-hw, yd - 0.35, zb - 0.01], [hw, yd - 0.35, zb - 0.01], [hw, yd, zb - 0.01], [-hw, yd, zb - 0.01]], c.air(c.shade(lighten(conc, 0.12), [0, 0, -1]), zb, 0.85)));
  both(c, items, zb + 0.15, () => {
    let s = solid(c, -hw, hw, yd, yd + 1.0, zb + 0.15, zb + 0.45, lighten(conc, 0.05), NS);
    let rl = '';
    for (let x = Math.ceil(-hw / 2) * 2; x < hw; x += 2) rl += seg(c, [x, yd + 1.0, zb + 0.2], [x, yd + 1.25, zb + 0.2]);
    s += Ln(rl + seg(c, [-hw, yd + 1.25, zb + 0.2], [hw, yd + 1.25, zb + 0.2]), c.air('#5a5e66', zb, 0.85), Math.max(0.5, c.sx(0.08, zb)));
    return s;
  });
  for (let x = X - span / 2 + 6; x > -hw; x -= 18) { const xx = x; items.push({ z: zb + 0.1, f: () => lamp(c, xx, zb + 0.1, 1, 6) }); }
  for (let x = X - span / 2 + 24; x < hw; x += 18) { const xx = x; items.push({ z: zb + 0.1, f: () => lamp(c, xx, zb + 0.1, 1, 6) }); }
  return { items, people: 2, keep: (X2, Z) => Z < zq - 1.5 };
}

const WATER = (o) => ({ own: true, fam: 'wasser', fit: false, center: true, ...o });
export const KUESTE_M = {
  'krise:reede': withFore(WATER({ dims: { w: 12, h: 4, d: 3 }, frac: 1.0, zMin: 6, zMax: 10, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.6 }, eye: { high: 10 }, build: roadsItems }), { cam: { wide: 3.0, close: 2.9, low: 2.2 }, g: { mood: 'zeigen' } }),
  'generic:leuchtturm': withFore(WATER({ dims: { w: 12, h: 4, d: 3 }, frac: 1.0, zMin: 7, zMax: 11, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.6 }, eye: { high: 10 }, build: moleItems }), { cam: { wide: 3.0, close: 2.9, low: 2.2 }, g: { mood: 'zeigen' } }),
  'verkehr:bruecke': withFore(WATER({ dims: { w: 12, h: 4, d: 3 }, frac: 1.0, zMin: 6, zMax: 10, tf: { wide: 0.5, close: 0.56, low: 0.38, high: 0.6 }, eye: { high: 10 }, build: bridgeItems }), { cam: { wide: 3.0, close: 2.9, low: 2.2 }, g: { mood: 'reden' } }),
};
