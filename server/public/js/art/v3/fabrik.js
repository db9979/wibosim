// Stufe 3, Fertigungshalle: Schweißlinie im Karosseriebau. Rohkarossen fahren auf einem Förderband quer durchs Bild,
// Industrieroboter mit sechs Achsen schweißen an Seitenwand, Dach und Heck (Funkenflug), gelbe Schutzzäune mit
// Durchgang, Bodenmarkierungen, Bedienpult mit Statusanzeige, Warnleuchte; vorn eine Ingenieurin mit Tablet und ein
// Kollege, der auf die Linie zeigt. Raum: Kulisse „Innenraum“ im Stil „werk“ (hohe Halle, Lichtbänder, Kabeltrassen).
// Nur erfundene Beschriftung (Hallennummer, Linie).
import { lighten, darken, n, dq, P, R, C, E, Ln, O, glow, contact, castBox } from './core.js';
import { solid, shadowBox, rq, textAt } from './bau3.js';
import { standing } from './figur.js';
import { mesh } from './szenen.js';
import { cylV, handAt } from './orte.js';

const lit = (c) => !!(c.T.night || c.T.lamps);
const hook = (c, o) => { if (c.mirror == null && c.hooks && c.hooks.length < 150) c.hooks.push(o); };
const NS = { snow: false };

/** dicke Strecke zwischen zwei Weltpunkten (Roboterglied): Grundfarbe, Lichtkante oben, Schattenkante unten */
function limb(c, a, b, wm, col) {
  const p = c.p(...a), q = c.p(...b), Zm = (a[2] + b[2]) / 2, w = Math.max(1, c.sx(wm, Zm));
  const base = c.air(c.shade(col, [0, 0, -1]), Zm, 0.9);
  const d = `M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`;
  let s = Ln(d, darken(base, 0.28), w, ' stroke-linecap="round"') + Ln(d, base, w * 0.8, ' stroke-linecap="round"');
  // Lichtkante zur Lichtseite (oben), schmal
  const nx = -(q[1] - p[1]), ny = q[0] - p[0], L = Math.hypot(nx, ny) || 1, k = (ny / L > 0 ? -1 : 1) * w * 0.22;
  if (w > 3) s += Ln(`M${n(p[0] + (nx / L) * k)} ${n(p[1] + (ny / L) * k)}L${n(q[0] + (nx / L) * k)} ${n(q[1] + (ny / L) * k)}`, lighten(base, 0.22), w * 0.2, ' stroke-linecap="round"');
  return s;
}
/** Gelenk (Scheibe) an einem Weltpunkt */
function joint(c, a, rm, col) {
  const p = c.p(...a), rr = Math.max(0.8, c.sx(rm, a[2])), base = c.air(c.shade(col, [0, 0, -1]), a[2], 0.9);
  return C(p[0], p[1], rr, darken(base, 0.2)) + C(p[0] - rr * 0.15, p[1] - rr * 0.15, rr * 0.62, lighten(base, 0.08)) + C(p[0], p[1], rr * 0.25, darken(base, 0.45));
}
/** Funkenflug am Schweißpunkt (gelb-weiß, kurze Strahlen nach unten gebogen), Lichthof, Merkpunkt für die Animation */
function sparks(c, T3, r) {
  const p = c.p(...T3), u = Math.max(1, c.sx(0.6, T3[2]));
  let d = '';
  for (let i = 0; i < 14; i++) { const a = r.range(-Math.PI, 0.3), l = u * r.range(0.3, 1); d += `M${n(p[0])} ${n(p[1])}q${n(Math.cos(a) * l * 0.6)} ${n(Math.sin(a) * l * 0.6)} ${n(Math.cos(a) * l)} ${n(Math.sin(a) * l + l * 0.5)}`; }
  let s = glow({ ...c, L: 3 }, p[0], p[1], u * 2.6, '#ffb040', '#fff6d0', 0.95);
  s += Ln(d, '#ffd060', Math.max(0.5, u * 0.04), ' stroke-linecap="round"') + C(p[0], p[1], Math.max(1, u * 0.12), '#ffffff');
  c.lights.push([p[0], p[1], c.p(T3[0], 0, T3[2])[1], '#ffc060']);
  hook(c, { t: 'led', x: p[0], y: p[1], r: u * 0.8, col: '#ffc060' });
  return s;
}
/**
 * Knickarmroboter: Sockel bei (Xb, Zb), Werkzeugspitze am Weltpunkt tg. Zwei Armglieder (Rechnung in der senkrechten
 * Ebene durch Schulter und Ziel), Handgelenk mit Schweißzange, Kabelschlauch am Oberarm.
 */
function robot(c, Xb, Zb, tg, col, r, o = {}) {
  c.foot('Roboter', Xb, 0, Zb);
  c.shadowOn(contact(c, Xb, 0, Zb, 1.3, 1.1, 0.4) + castBox(c, Xb - 0.4, Xb + 0.4, Zb - 0.4, Zb + 0.4, 1.8, 0));
  let s = solid(c, Xb - 0.5, Xb + 0.5, 0, 0.22, Zb - 0.5, Zb + 0.5, '#4a4e56', NS);
  s += cylV(c, Xb, Zb, 0.22, 0.95, 0.4, col);
  const dx = tg[0] - Xb, dz = tg[2] - Zb, hd = Math.hypot(dx, dz) || 1, ux = dx / hd, uz = dz / hd;
  const S = [Xb + ux * 0.15, 1.15, Zb + uz * 0.15];
  const Wp = [tg[0] - ux * 0.5, tg[1] + 0.35, tg[2] - uz * 0.5];
  const L1 = 1.45, L2 = 1.35, h = Math.hypot(Wp[0] - S[0], Wp[2] - S[2]), v = Wp[1] - S[1];
  const D = Math.min(L1 + L2 - 0.05, Math.max(0.4, Math.hypot(h, v)));
  const a = Math.atan2(v, h), b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)))), e = a + b;
  const El = [S[0] + ux * Math.cos(e) * L1, S[1] + Math.sin(e) * L1, S[2] + uz * Math.cos(e) * L1];
  const Wr = Wp;
  // Zeichenfolge: was weiter hinten liegt, zuerst
  const parts = [
    { z: (S[2] + El[2]) / 2, f: () => limb(c, S, El, 0.36, col) + joint(c, S, 0.3, col) },
    { z: (El[2] + Wr[2]) / 2, f: () => limb(c, El, Wr, 0.27, col) + Ln(`M${n(c.p(...El)[0])} ${n(c.p(...El)[1] - c.sx(0.18, El[2]))}Q${n(c.p((El[0] + Wr[0]) / 2, (El[1] + Wr[1]) / 2 + 0.35, (El[2] + Wr[2]) / 2)[0])} ${n(c.p((El[0] + Wr[0]) / 2, (El[1] + Wr[1]) / 2 + 0.35, (El[2] + Wr[2]) / 2)[1])} ${n(c.p(...Wr)[0])} ${n(c.p(...Wr)[1] - c.sx(0.12, Wr[2]))}`, '#24262b', Math.max(0.6, c.sx(0.07, Wr[2]))) + joint(c, El, 0.24, col) },
    { z: Wr[2], f: () => {
      // Schweißzange: Gehäuse am Handgelenk, Elektrodenarm bis zum Schweißpunkt
      let t = limb(c, Wr, [Wr[0] + ux * 0.18, Wr[1] - 0.12, Wr[2] + uz * 0.18], 0.24, '#3a3d44') + joint(c, Wr, 0.17, col);
      t += limb(c, [Wr[0] + ux * 0.18, Wr[1] - 0.12, Wr[2] + uz * 0.18], tg, 0.06, '#8a8e94');
      return t;
    } },
  ].sort((p, q) => q.z - p.z);
  for (const it of parts) s += it.f();
  if (o.weld) s += sparks(c, tg, r);
  return s;
}
/** Rohkarosse (blankes Blech, ohne Räder) auf einem Schlitten, Seitenansicht; Front bei z = Z, Länge 4,5 m */
function shell(c, X, Y, Z, dir, r) {
  const L = 4.5, Wd = 1.8, x0 = X - L / 2, x1 = X + L / 2, col = r.pick(['#b8bec4', '#aab0b8', '#c4c8cc']);
  c.dim('Auto', X, Y, Z, Y + 1.45);
  const sh = (nm, nv) => c.air(c.shade(nm === 'top' ? lighten(col, 0.1) : col, nv), Z, 0.9);
  let s = c.box(x0, x1, Y + 0.3, Y + 0.95, Z, Z + Wd, (nm, F, w, h, nv) => {
    let f = P(F.q(0, 0, w, h), sh(nm, nv));
    if (nm === 'front') {
      // Radläufe (dunkel, offen), Türfugen, Schweißpunkte als feine Reihe
      for (const u of [0.85, w - 0.85]) { const q = F.pt(u, 0), rr = c.sx(0.42, Z); f += `<path d="M${n(q[0] - rr)} ${n(q[1])}A${n(rr)} ${n(rr)} 0 0 1 ${n(q[0] + rr)} ${n(q[1])}z" fill="#1e2024"/>`; }
      let jn = '';
      for (const u of [1.65, 2.75]) { const a = F.pt(u, 0.05), b = F.pt(u, h - 0.02); jn += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
      f += Ln(jn, darken(col, 0.35), Math.max(0.5, c.sx(0.015, Z)));
    }
    return f;
  });
  const c0 = dir > 0 ? x0 + 1.1 : x0 + 1.4, c1 = dir > 0 ? x1 - 1.4 : x1 - 1.1;
  s += c.box(c0, c1, Y + 0.95, Y + 1.45, Z + 0.12, Z + Wd - 0.12, (nm, F, w, h, nv) => {
    let f = P(F.q(0, 0, w, h), sh(nm, nv));
    // Fensteröffnungen: Blick ins leere Innere (dunkel), B-Säule
    if (nm === 'front') f += P(F.q(0.12, 0.05, w / 2 - 0.07, h - 0.07), '#2a2c32') + P(F.q(w / 2 + 0.07, 0.05, w - 0.12, h - 0.07), '#2a2c32');
    return f;
  });
  return s;
}
/** Förderband quer durchs Bild: Gestell, Rollenbahn, gelb-schwarze Kante vorn */
function conveyor(c, x0, x1, Z, d) {
  c.foot('Förderband', (x0 + x1) / 2, 0, Z);
  shadowBox(c, x0, x1, Z, Z + d, 0.5, 0, 0.3);
  let s = solid(c, x0, x1, 0, 0.5, Z, Z + d, '#5a5e66', { ...NS, face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    let st = '';
    for (let u = 0; u < w; u += 0.5) st += F.q(u, h - 0.1, Math.min(w, u + 0.25), h);
    return P(F.q(0, h - 0.1, w, h), c.air('#1e2024', ZZ, 0.85)) + P(st, c.air('#e8c23a', ZZ, 0.85));
  } });
  let ro = '';
  for (let x = x0 + 0.3; x < x1; x += 0.6) { const a = c.p(x, 0.51, Z + 0.1), b = c.p(x + 0.12, 0.51, Z + d - 0.1); ro += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  s += Ln(ro, c.air('#9aa0a8', Z, 0.8), Math.max(0.5, c.sx(0.04, Z)), O(0.8));
  return s;
}
/** Bedienpult auf Fuß mit Bildschirm (Taktzeit, Status) */
function panelStand(c, X, Z, on, r) {
  c.foot('Bedienpult', X, 0, Z);
  shadowBox(c, X - 0.35, X + 0.35, Z, Z + 0.3, 1.6, 0, 0.35);
  let s = solid(c, X - 0.08, X + 0.08, 0, 1.05, Z + 0.1, Z + 0.25, '#6a6e76', NS);
  s += solid(c, X - 0.38, X + 0.38, 1.05, 1.62, Z, Z + 0.22, '#3a3d44', { ...NS, face: (nm, F, w, h, nv, ZZ) => {
    if (nm !== 'front') return '';
    let t = P(F.q(0.05, 0.06, w - 0.05, h - 0.05), on ? '#0e2a22' : '#12261e');
    for (let i = 0; i < 3; i++) t += P(F.q(0.1, 0.12 + i * 0.12, 0.1 + (w - 0.3) * (0.4 + 0.18 * i), 0.18 + i * 0.12), i === 2 ? '#ffb020' : '#3fe08a', O(0.9));
    return t;
  } });
  s += textAt(c, X, 1.5, Z - 0.01, 0.06, 'TAKT 58 s', '#cfeedd', { weight: 700 });
  const q = c.p(X, 1.33, Z);
  s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(0.5, Z), '#3fe08a', '#c8ffe0', on ? 0.6 : 0.35);
  return s;
}
/** Warnleuchte auf Mast (orange, Rundumlicht) */
function beaconPole(c, X, Z, h) {
  c.foot('Warnleuchte', X, 0, Z);
  let s = cylV(c, X, Z, 0, h, 0.04, '#9aa0a8') + cylV(c, X, Z, h, h + 0.22, 0.09, '#ff8a1a', { gloss: 0.3 });
  const q = c.p(X, h + 0.11, Z);
  s += glow({ ...c, L: 3 }, q[0], q[1], c.sx(0.9, Z), '#ff8a1a', '#ffe0b0', 0.85);
  hook(c, { t: 'led', x: q[0], y: q[1], r: c.sx(0.4, Z), col: '#ff8a1a' });
  return s;
}

/** Schweißlinie im Raum (Kulisse Innenraum): Bänder, Karossen, Roboter, Zäune, Menschen */
function lineItems(c, p, pl, r) {
  const items = [], rm = c.room3 ?? { Zw: pl.Z + 4, half: 7, Yc: 7 }, half = rm.half, Zw = rm.Zw, on = lit(c);
  const Zl = Math.min(pl.Z, Zw - 4.6), X = 0, dir = r.sign(), col = r.pick(['#e8892a', '#e8a22a', '#d86a2a']);
  // Bodenmarkierungen: gelbe Linien längs des Zauns, schraffierte Sperrfläche um die Zelle
  let g = '';
  const fq = (x0, x1, z0, z1) => dq([c.p(x0, 0.006, z0), c.p(x1, 0.006, z0), c.p(x1, 0.006, z1), c.p(x0, 0.006, z1)]);
  for (const z of [Zl - 2.55, Zl + 4.2]) g += fq(-half, half, z, z + 0.1);
  let hatch = '';
  for (let x = -half; x < half; x += 0.6) hatch += dq([c.p(x, 0.006, Zl - 2.4), c.p(x + 0.25, 0.006, Zl - 2.4), c.p(x + 0.55, 0.006, Zl - 1.9), c.p(x + 0.3, 0.006, Zl - 1.9)]);
  const ground = P(g, '#e8c23a', O(0.9)) + P(hatch, '#e8c23a', O(0.5));
  // Hallenbeschriftung an der Rückwand (über der Linie, erfunden)
  const hall = r.int(2, 6), line = r.int(1, 4);
  items.push({ z: Zw - 0.02, f: () => rq(c, -2.5, 4.4, 2.5, 5.3, Zw - 0.02, '#1f4f7a') + textAt(c, 0, 4.68, Zw - 0.03, 0.44, `HALLE ${hall} · LINIE ${line}`, '#f4f2ec', { weight: 800, ls: 2 }) });
  // Förderband mit drei Karossen (die mittlere wird geschweißt)
  items.push({ z: Zl, f: () => conveyor(c, -half - 1, half + 1, Zl, 2.0) });
  const kr = r.fork('karossen');
  for (const k of [-1, 0, 1]) { const Xk = X + k * 6.4, rr = kr.fork(`k${k}`); if (Math.abs(Xk) - 2.2 > half) continue; items.push({ z: Zl + 0.08, f: () => shell(c, Xk, 0.55, Zl + 0.1, dir, rr) }); }
  // Roboter: einer vorn an der Seitenwand, einer hinten über dem Dach, einer am Heck; an den Nachbarkarossen je einer
  const rr = r.fork('roboter');
  const bots = [
    [X - 2.4, Zl - 1.1, [X - 0.9, 1.0, Zl + 0.08], true],
    [X + 1.0, Zl + 3.1, [X + 0.4, 2.0, Zl + 0.9], true],
    [X + 2.7, Zl - 1.0, [X + 1.7, 0.85, Zl + 0.08], rr.chance(0.6)],
    [X - 6.4 + 1.6, Zl + 3.2, [X - 6.4 + 0.8, 2.0, Zl + 1.0], rr.chance(0.5)],
    [X + 6.4 - 1.4, Zl + 3.2, [X + 6.4 - 0.6, 2.0, Zl + 1.0], rr.chance(0.5)],
  ];
  bots.forEach(([Xb, Zb, tg, weld], i) => { if (Math.abs(Xb) > half - 0.6) return; const r2 = rr.fork(`b${i}`); items.push({ z: Zb, f: () => robot(c, Xb, Zb, tg, col, r2, { weld }) }); });
  // Schutzzaun vorn mit Durchgang (gelbe Pfosten, Gitter), seitlich und hinten
  const zf = Zl - 2.3, gap0 = X - 1.2, gap1 = X + 1.2;
  items.push({ z: zf, f: () => guard(c, -half + 0.3, gap0, zf, 2.0) + guard(c, gap1, half - 0.3, zf, 2.0) + postsAt(c, [gap0, gap1], zf, 2.05) });
  items.push({ z: Zl + 4.0, f: () => guard(c, -half + 0.3, half - 0.3, Zl + 4.0, 2.0) });
  // Bedienpult am Durchgang, Warnleuchte
  const sp = r.sign();
  items.push({ z: zf - 0.6, f: () => panelStand(c, X + sp * 2.2, zf - 0.6, on, r.fork('pult')) });
  items.push({ z: zf - 0.1, f: () => beaconPole(c, X - sp * 1.5, zf - 0.1, 2.4) });
  // Menschen: Ingenieurin mit Tablet am Pult (halb vom Rücken), Kollege zeigt auf die Linie
  const mr = r.fork('leute'), ov = mr.pick(['#2a3a5a', '#3a4a3a', '#2e3440']);
  const Xa = X + sp * 3.1, Za = zf - 1.5, hm = mr.range(1.64, 1.76), hands = [[-6, 66], [6, 66]];
  items.push({ z: Za, f: () => {
    let s = standing(c, Xa, Za, mr.fork('a'), { hm, dir: -sp, coat: ov, pants: ov, hands, cap: '#f4f1e8' });
    const a = handAt(c, Xa, Za, hm, hands[0], 0), b = handAt(c, Xa, Za, hm, hands[1], 1), u = c.sx(hm, Za) / 100;
    s += R(Math.min(a[0], b[0]) - u * 2, Math.min(a[1], b[1]) - u * 10, Math.abs(b[0] - a[0]) + u * 4, u * 9, '#1a1c20') + R(Math.min(a[0], b[0]) - u * 1, Math.min(a[1], b[1]) - u * 9, Math.abs(b[0] - a[0]) + u * 2, u * 7, on ? '#9ad0ff' : '#5a8ab0', O(0.85));
    return s;
  } });
  items.push({ z: Za + 0.5, f: () => standing(c, Xa - sp * 0.9, Za + 0.5, mr.fork('b'), { dir: -sp, coat: ov, pants: ov, cap: '#f2c230', pose: 'zeigen', m: -sp }) });
  // Gitterbox mit Blechteilen am Rand
  const Xg = -sp * (half - 1.4), Zg = zf - 0.9;
  items.push({ z: Zg, f: () => {
    c.foot('Gitterbox', Xg, 0, Zg);
    shadowBox(c, Xg - 0.6, Xg + 0.6, Zg, Zg + 0.8, 1, 0, 0.35);
    let s = solid(c, Xg - 0.6, Xg + 0.6, 0, 0.12, Zg, Zg + 0.8, '#5a5e66', NS);
    s += solid(c, Xg - 0.55, Xg + 0.55, 0.12, 0.7, Zg + 0.05, Zg + 0.75, '#9aa2aa', { ...NS, top: '#7a828a' });
    s += mesh(c, Xg - 0.6, Xg + 0.6, Zg, 0.95, '#6a6e76');
    return s;
  } });
  return { items, ground, people: 0, keep: () => false };
}
/** Schutzzaun der Roboterzelle: gelbe Pfosten alle 2 m, dunkler Rahmen, feines Drahtgitter (durchsichtig) */
function guard(c, x0, x1, Z, h) {
  if (x1 - x0 < 0.4) return '';
  const a = c.p(x0, 0.15, Z), b = c.p(x1, h, Z), g = Math.max(2, c.sx(0.1, Z));
  const id = c.def(`gitter${Math.round(g)}`, (id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(g)}" height="${n(g)}"><path d="M0 0L${n(g)} ${n(g)}M${n(g)} 0L0 ${n(g)}" stroke="#2a2c30" stroke-width="0.5" fill="none"/></pattern>`);
  let s = R(a[0], b[1], b[0] - a[0], a[1] - b[1], `url(#${id})`, O(0.35)) + R(a[0], b[1], b[0] - a[0], a[1] - b[1], '#3a3d44', O(0.06));
  let fr = rq(c, x0, h - 0.06, x1, h, Z, c.air('#3a3d44', Z, 0.85)) + rq(c, x0, 0.12, x1, 0.18, Z, c.air('#3a3d44', Z, 0.85));
  for (let x = x0; x <= x1 + 0.01; x += 2) { c.foot('Zaunpfosten', x, 0, Z); fr += rq(c, x - 0.04, 0, x + 0.04, h + 0.03, Z - 0.01, c.air('#e8c23a', Z, 0.85)); }
  return s + fr;
}
/** gelbe Torpfosten am Durchgang */
function postsAt(c, xs, Z, h) {
  let s = '';
  for (const x of xs) s += rq(c, x - 0.06, 0, x + 0.06, h, Z - 0.02, c.air('#e8c23a', Z, 0.85));
  return s;
}

export const FABRIK_M = {
  'technik:roboter': {
    fam: 'innen', dims: { w: 9, h: 3, d: 4 }, frac: 1.1, fit: false, center: true, tf: { wide: 0.5, close: 0.55, low: 0.4, high: 0.6 },
    cam: { wide: 1.75, close: 1.65, low: 1.05, high: 3.6 },
    pre: (c, p, pl) => { pl.style = 'werk'; pl.noPlants = true; pl.wall = { x0: -2.6, x1: 2.6, y0: 4.3, y1: 5.5 }; },
    build: lineItems,
  },
};
