// Prototyp Szene B: Innenstadt Wiborg am Tag – Boulevard mit Altbauten, Glastürmen, Straßenbahn, Menschen,
// Bäumen und der Börse am Ende der Straße. Detailstufe L 1…4, gleiche Komposition in allen Stufen.
import { scene, sky, cloud, person, tree, grain, paper, vignette, texture, painterly, grade, svg, mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, clamp } from './kit.js';

const FAC = ['#e9d8b4', '#dcb08a', '#cf9478', '#e6d09a', '#bcc8c2', '#d9c6b0', '#c9a37c', '#efe3c9', '#d8bfa0', '#b7bfcc'];
const AWN = ['#b8413c', '#2f6e5e', '#3b5a8c', '#c98a2b', '#7a4d7a'];
const SIGN = ['#2d3d55', '#7a2f2f', '#24584a', '#3a3a3a', '#8a6a2a'];
const COATS = ['#3b4a6b', '#8c3b3b', '#c79a48', '#4f6d4f', '#6b4f7a', '#2f2f35', '#b56d4a', '#5d7f9a', '#d8cfc0', '#8a8f96'];

export function sceneB(L, seed = 'wiborg-b', info = {}) {
  const c = scene({
    L, seed, hz: 440, f: 700, camY: 1.75, camX: -4.6, sun: [-0.55, 0.72, -0.42],
    sunCol: '#fff1cf', skyCol: '#9cc4e8', amb: 0.6, lk: 1.75, haze: '#cfdeeb', hazeZ: L === 1 ? 520 : 420,
  });
  // Oberflächenhöhe: Haltestelleninsel 0,25 m, sonst Straßenniveau
  c.ground = (X, Z) => (X >= -6.4 && X <= -3.5 && Z >= 4 && Z <= 34 ? 0.25 : 0);
  const r = c.r, { W, H } = c;
  const SKY = ['#2f73bd', '#5f9ad6', '#9cc4e8', '#d7e7f1'];
  let out = sky(c, SKY, [-120, -160], '#fff6dc', 900);

  // Wolken (nur im Himmelskeil über der Straße sichtbar)
  const cr = r.fork('wolken');
  const cl = [[575, 80, 150], [790, 50, 200], [700, 170, 105], [905, 140, 120], [480, 30, 110]];
  for (const [x, y, w] of cl) out += cloud(c, x, y, w, '#ffffff', '#b9cde2', -1, cr);

  // ferne Glastürme hinter der Börse
  const fr = r.fork('tuerme');
  const towers = [[-95, -62, 360, 395, 118], [-52, -30, 300, 325, 142], [24, 48, 330, 352, 156], [56, 84, 420, 450, 104], [-14, 6, 520, 540, 96]];
  towers.sort((a, b) => b[2] - a[2]);
  let far = '';
  if (L >= 2) far += tvTower(c, -260, 1500);
  for (const t of towers) far += glassTower(c, t[0], t[1], t[2], t[3], t[4], fr, 'fern');
  far += boerse(c, 150);
  // Tiefenunschärfe (Stufe 4): Hintergrund leicht weich
  out += L >= 4 ? G(far, `filter="${c.blur(0.7)}"`) : far;

  // Boden: Fahrbahn, Gehwege, Gleisbett, Bordsteine, Markierungen
  out += ground(c, r.fork('boden'));

  // Häuserzeilen (beide Seiten, von hinten nach vorn)
  const br = r.fork('haeuser');
  const blds = [];
  for (const side of [-1, 1]) {
    let z = 4;
    let i = 0;
    while (z < 128) {
      const len = Math.min(128 - z, br.range(13, 22));
      let h = br.range(15.5, 20.5);
      const glass = side === 1 && i === 3;
      if (glass) h = 46;
      blds.push({ side, z0: z, z1: z + len, h, glass, col: FAC[br.int(0, FAC.length - 1)], i, r: br.fork(`h${side}${i}`) });
      z += len;
      i++;
    }
  }
  // Schatten der linken Häuserzeile auf dem Boden
  out += buildingShadows(c, blds.filter((b) => b.side === -1));
  blds.sort((a, b) => b.z0 - a.z0);
  let bs = '';
  for (const b of blds) bs += b.glass ? glassTower(c, 20, 44, b.z0, b.z1, b.h, b.r, 'zeile') : altbau(c, b);
  out += L >= 3 ? texture(c, bs, L >= 4 ? 0.26 : 0.22, 0.03, L >= 4 ? 0.22 : 0) : bs;

  // Dinge auf der Straße, nach Tiefe sortiert
  const items = [];
  const or = r.fork('objekte');
  // Bäume rechts (Sonnenseite) und links
  for (let z = 14; z < 125; z += 13) items.push({ z, s: () => streetTree(c, 15.2, z, or) });
  for (let z = 20; z < 125; z += 26) items.push({ z, s: () => streetTree(c, -15.4, z, or) });
  // Fahrleitungsmasten in der Gleismitte und Laternen
  for (let z = 16; z < 140; z += 28) items.push({ z, s: () => catPole(c, z) });
  items.push({ z: 150, s: () => wires(c) });
  for (let z = 16; z < 130; z += 26) items.push({ z, s: () => lamp(c, -14.6, z, 1) });
  // Haltestelle mit Dach
  items.push({ z: 9, s: () => shelter(c, -6.2, 9, 16.5) });
  // Straßenbahn auf dem rechten Gleis (fährt stadtauswärts)
  items.push({ z: 12, s: () => tram(c, 0.25, 12, 41) });
  // Autos
  items.push({ z: 17, s: () => car(c, -11.2, 17, '#2f5d8a', -1) });
  items.push({ z: 36, s: () => car(c, -11.6, 36, '#e2e0d8', -1) });
  items.push({ z: 62, s: () => car(c, -10.6, 62, '#d9d4c8', -1) });
  items.push({ z: 46, s: () => car(c, 7.8, 46, '#8c2f2f', 1) });
  items.push({ z: 90, s: () => car(c, 9.2, 90, '#3a3d42', 1) });
  if (L >= 2) items.push({ z: 108, s: () => car(c, -10.8, 108, '#c6a24a', -1) });
  // Menschen
  const pr = r.fork('menschen');
  const ppl = [
    [-17.2, 19, 1], [-16.4, 27, -1], [-18.6, 36, 1], [-16.9, 52, -1], [-17.8, 74, 1], [16.4, 27, -1], [17.6, 33, 1], [16.6, 47, 1], [18.2, 58, -1], [16.8, 80, -1],
    [-5.5, 12.2, 1], [-5.0, 14.5, -1], [-3.8, 6.4, -1], [-4.2, 21, 1], [-3.9, 27, -1],
  ];
  if (L >= 2) ppl.push([-18.2, 45, -1], [17.9, 40, -1], [-16.2, 64, 1], [17.2, 70, 1], [-17.4, 98, -1], [16.2, 104, 1]);
  if (L >= 4) ppl.push([-15.9, 31, 1], [18.8, 52, 1], [-18.9, 58, -1], [16.0, 92, -1], [-16.6, 86, 1], [-5.8, 19, -1]);
  for (const [x, z, d] of ppl) {
    const o = { coat: COATS[pr.int(0, COATS.length - 1)], dir: d, step: pr(), bag: pr.chance(0.4) ? pr.pick(['#5a3a2a', '#2a2a2a', '#b08a5a']) : null, hair: pr.pick(['#2a1e18', '#5a3c26', '#b08a5a', '#1b1b1b', '#8a8a8a']), skin: pr.pick(['#e8c0a0', '#d6a27c', '#a87652', '#f0cdb0']), long: pr.chance(0.3) };
    items.push({ z, s: () => walker(c, x, z, o) });
  }
  if (L >= 2) {
    items.push({ z: 33, s: () => bench(c, -19.2, 33) });
    items.push({ z: 42, s: () => column(c, 15.0, 42, or) });
  }
  if (L >= 4) {
    // Vordergrundfigur, angeschnitten und unscharf (Tiefenschärfe)
    items.push({ z: 2.6, s: () => G(walker(c, -6.6, 2.6, { coat: '#3a3f55', dir: 1, step: 0.3, hair: '#2a1e18', skin: '#e0b090', bag: '#5a3a2a' }), `filter="${c.blur(5)}"`) });
    items.push({ z: 25, s: () => bike(c, -14.9, 25) });
    items.push({ z: 18, s: () => bin(c, -14.8, 18) });
  }
  if (L >= 4) {
    // Lichtsprenkel im Baumschatten
    const dr = r.fork('sprenkel');
    for (let z = 14; z < 125; z += 13) items.push({ z: z + 0.5, s: () => { let d = ''; for (let i = 0; i < 14; i++) { const p = c.p(15.2 + dr.range(-1, 4.5), 0.01, z + dr.range(-2, 3)); d += `M${n(p[0] - c.sx(0.3, z))} ${n(p[1])}a${n(c.sx(0.3, z))} ${n(c.sx(0.08, z))} 0 1 0 ${n(c.sx(0.6, z))} 0a${n(c.sx(0.3, z))} ${n(c.sx(0.08, z))} 0 1 0 ${n(-c.sx(0.6, z))} 0z`; } return P(d, '#fff4d0', O(0.35)); } });
    // Tauben auf dem Platz der Haltestelle
    for (const [x, z] of [[-5.9, 7.5], [-5.6, 8.1], [-4.9, 9.4], [-6.1, 10.2]]) items.push({ z, s: () => { const p = c.p(x, 0.25, z), k = c.sx(0.3, z); return E(p[0], p[1] - k * 0.4, k * 0.6, k * 0.35, '#7a7f8a') + C(p[0] + k * 0.45, p[1] - k * 0.75, k * 0.2, '#5a5f6a') + E(p[0], p[1], k * 0.6, k * 0.12, '#000', O(0.25)); } });
  }
  items.sort((a, b) => b.z - a.z);
  for (const it of items) out += it.s();

  // malerischer Auftrag (Stufe 4), dann Licht, Dunst, Struktur
  if (L >= 4) out = painterly(c, out, 2.2);
  out += post(c);
  info.feet = c.checkFeet();
  return svg(c, out, 'Prototyp: Innenstadt von Wiborg am Tag, Boulevard mit Straßenbahn und Börse');
}

/* ---------- Boden ---------- */
function ground(c, r) {
  const L = c.L, { W, H } = c;
  const zN = 2.2, zF = 160;
  const strip = (x0, x1, col, y = 0, z0 = zN, z1 = zF) => P(dq([c.p(x0, y, z0), c.p(x1, y, z0), c.p(x1, y, z1), c.p(x0, y, z1)]), col);
  const asphalt = '#6d7076', walk = '#b9b2a6', curb = '#d6d0c4', bed = '#6f8f4e';
  let s = R(0, c.hz - 2, W, H - c.hz + 2, L >= 2 ? c.lgu([[0, c.air(asphalt, 160)], [1, darken(asphalt, 0.08)]], 0, c.hz, 0, H) : asphalt);
  // Platz vor der Börse
  s += strip(-40, 40, L >= 2 ? '#a9a296' : walk, 0, 128, 152);
  s += strip(-60, -20.0, walk) + strip(20.0, 60, walk);
  s += strip(-20.0, -14.2, walk) + strip(14.2, 20.0, walk);
  s += strip(-14.2, -14.0, curb, 0.12) + strip(14.0, 14.2, curb, 0.12);
  // Haltestelleninsel
  s += strip(-6.4, -3.5, '#c4bdb0', 0.25, 4, 34);
  s += P(dq([c.p(-3.5, 0.25, 4), c.p(-3.5, 0, 4), c.p(-3.5, 0, 34), c.p(-3.5, 0.25, 34)]), '#8e887d');
  if (L >= 2) {
    let j = '';
    for (let z = 4; z < 34; z += 0.8) { const a = c.p(-6.4, 0.25, z), b = c.p(-3.5, 0.25, z); j += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let x = -6.4; x < -3.5; x += 0.48) { const a = c.p(x, 0.25, 4), b = c.p(x, 0.25, 34); j += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    s += Ln(j, '#9a9386', 0.6, O(0.5));
  }
  s += strip(-3.85, -3.65, '#f0ece2', 0.25, 4, 34);
  s += strip(-3.3, 3.3, bed, 0, zN, 128);
  if (L >= 2) {
    // Rasengleis mit Halmen-Struktur, Schienen mit Glanz
    s += strip(-3.3, 3.3, c.lgu([[0, c.air(bed, 120, 0.8)], [1, darken(bed, 0.1)]], 0, c.hz, 0, H), 0, zN, 128);
  }
  const rail = '#55575c', railHi = '#d9dde2';
  for (const tx of [-1.6, 1.6]) for (const dx of [-0.72, 0.72]) {
    s += strip(tx + dx - 0.04, tx + dx + 0.04, rail, 0.02, zN, 128);
    if (L >= 2) s += strip(tx + dx - 0.015, tx + dx + 0.015, railHi, 0.03, zN, 128);
  }
  // Fahrbahnmarkierung (gestrichelt)
  let dash = '';
  for (let z = 3; z < 128; z += 6) for (const x of [-9.2, 8.8]) dash += dq([c.p(x - 0.07, 0, z), c.p(x + 0.07, 0, z), c.p(x + 0.07, 0, z + 3), c.p(x - 0.07, 0, z + 3)]);
  s += P(dash, '#e6e4dc', O(0.85));
  // Zebrastreifen vor der Börse
  let zeb = '';
  for (let x = -12; x < 12; x += 1.2) zeb += dq([c.p(x, 0, 120), c.p(x + 0.6, 0, 120), c.p(x + 0.6, 0, 125), c.p(x, 0, 125)]);
  for (let x = -13.6; x < -6.6; x += 1.0) zeb += dq([c.p(x, 0, 5.2), c.p(x + 0.5, 0, 5.2), c.p(x + 0.5, 0, 8.2), c.p(x, 0, 8.2)]);
  s += P(zeb, '#ebe8e0', O(0.8));
  if (L >= 2) {
    // Fugen der Gehwegplatten in Fluchtperspektive
    let j = '';
    for (const [a, b] of [[-20, -14.2], [14.2, 20]]) {
      for (let x = a; x <= b + 0.01; x += (b - a) / 4) j += `M${n(c.p(x, 0, zN)[0])} ${n(c.p(x, 0, zN)[1])}L${n(c.p(x, 0, zF)[0])} ${n(c.p(x, 0, zF)[1])}`;
      for (let z = 2.6; z < 128; z *= L >= 4 ? 1.06 : 1.12) { const p0 = c.p(a, 0, z), p1 = c.p(b, 0, z); j += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
    }
    s += Ln(j, '#8f887c', 0.7, O(0.45));
    // Bordsteinkante
    s += strip(-14.0, -13.85, '#4a4c50', 0.0) + strip(13.85, 14.0, '#4a4c50', 0.0);
  }
  if (L >= 3) {
    // Asphalt-Flicken und Reifenspuren, leicht glänzende Spurrinnen
    let pt = '';
    for (const x of [-12.4, -10.6, 7.6, 9.6, 11.8]) pt += dq([c.p(x - 0.35, 0, zN), c.p(x + 0.35, 0, zN), c.p(x + 0.35, 0, 128), c.p(x - 0.35, 0, 128)]);
    s += P(pt, '#5a5c61', O(0.35));

  }
  return s;
}

function buildingShadows(c, blds) {
  const kx = -c.sunV[0] / c.sunV[1], kz = -c.sunV[2] / c.sunV[1];
  let d = '';
  for (const b of blds) {
    const h = b.h + 3.4;
    const pts = [[-20, b.z0], [-20 + h * kx, b.z0 + h * kz], [-20 + h * kx, b.z1 + h * kz], [-20, b.z1]];
    d += dq(pts.map(([x, z]) => c.p(x, 0.01, Math.max(2.2, z))));
  }
  const col = '#1d2a4a';
  if (c.L === 1) return P(d, col, O(0.28));
  if (c.L === 2) return P(d, col, O(0.3) + ` filter="${c.blur(2)}"`);
  return P(d, c.lgu([[0, '#22305a', 0.36], [1, '#22305a', 0.22]], 0, c.H, 0, c.hz), ` filter="${c.blur(c.L === 4 ? 3 : 2)}"`);
}

/* ---------- Altbau ---------- */
function altbau(c, b) {
  const L = c.L, r = b.r, side = b.side, xf = side * 20, len = b.z1 - b.z0, h = b.h;
  const nrm = [-side, 0, 0];
  const zm = (b.z0 + b.z1) / 2;
  const F = c.face([xf, 0, b.z0], [0, 0, 1]);
  c.foot('Altbau', xf, 0, b.z0); c.foot('Altbau', xf, 0, b.z1);
  const base = c.shade(b.col, nrm);
  const wallC = c.air(base, zm);
  const dk = (col, t) => darken(col, t), lt = (col, t) => lighten(col, t);
  let s = '';
  // Stirnseite (Brandwand/Ecke), sichtbar über niedrigeren Nachbarn
  const fF = c.face([xf, 0, b.z0], [side, 0, 0]);
  const depth = 14, rh = 3.6, rs = 1.45;
  const frontC = c.air(c.shade(b.col, [0, 0, -1]), b.z0);
  s += P(fF.poly([[0, 0], [depth, 0], [depth, h], [depth - rs, h + rh], [rs, h + rh], [0, h]]), frontC);
  // Mansarddach von vorn
  s += P(fF.poly([[0, h], [rs, h + rh], [depth - rs, h + rh], [depth, h]]), c.air(c.shade('#5a6170', [0, 0.4, -0.9]), b.z0));
  // Mansarddach zur Straße
  const RF = c.face([xf, h, b.z0], [0, 0, 1], [-side * (rs / rh), 1, 0]);
  const roofC = c.air(c.shade('#56606f', [-side * 0.8, 0.6, 0]), zm);
  // Schornsteine und Gauben
  const chim = [];
  const nCh = r.int(1, 3);
  for (let i = 0; i < nCh; i++) chim.push(r.range(1.5, len - 2));
  let roof = P(RF.q(0, 0, len, rh), L >= 2 ? c.lgu([[0, lighten(roofC, 0.08)], [1, darken(roofC, 0.1)]], 0, RF.pt(0, rh)[1], 0, RF.pt(0, 0)[1]) : roofC);
  for (const u of chim) {
    const cx0 = xf - side * 1.2;
    roof += c.box(Math.min(cx0, cx0 - side * 0.7), Math.max(cx0, cx0 - side * 0.7), h + rh - 1.0, h + rh + 1.2, b.z0 + u, b.z0 + u + 0.9, (nm, f, w, hh, nv) => P(f.q(0, 0, w, hh), c.air(c.shade('#8c5a48', nv), zm)) + (L >= 2 && nm === 'front' ? P(f.q(-0.1, hh - 0.2, w + 0.1, hh), c.air('#6a4a3c', zm)) : ''));
  }
  // Gauben (Dachfenster)
  const axes = Math.max(2, Math.round(len / 3.3)), bw = len / axes;
  const DF = c.face([xf - side * 0.3, h, b.z0], [0, 0, 1]);
  const dormC = c.air(lighten(base, 0.12), zm);
  for (let a = 0; a < axes; a++) {
    if (a % 2 && L < 3) continue;
    const u0 = a * bw + bw / 2 - 0.55, u1 = u0 + 1.1;
    roof += P(DF.poly([[u0 - 0.25, 0.3], [u1 + 0.25, 0.3], [u1 + 0.25, 2.1], [(u0 + u1) / 2, 2.8], [u0 - 0.25, 2.1]]), dormC) + P(DF.q(u0, 0.5, u1, 1.9), c.air(side > 0 ? '#5d7590' : '#34435a', zm));
    if (L >= 2) roof += Ln(DF.poly([[u0 - 0.35, 2.05], [(u0 + u1) / 2, 2.85], [u1 + 0.35, 2.05]]).replace('z', ''), c.air(darken(roofC, 0.2), zm), 1.2);
  }
  s += roof;
  // Fassade
  const wallFill = L >= 2 ? c.lgu([[0, lighten(wallC, 0.04)], [1, darken(wallC, 0.06)]], 0, F.pt(len / 2, h)[1], 0, F.pt(len / 2, 0)[1]) : wallC;
  s += P(F.q(0, 0, len, h), wallFill);
  // Erdgeschoss etwas dunkler (Sockel), Gurtgesims, Traufgesims
  s += P(F.q(0, 0, len, 4.4), dk(wallC, 0.08));
  s += P(F.q(0, 4.3, len, 4.65), lt(wallC, side > 0 ? 0.25 : 0.1));
  s += P(F.q(0, h - 0.9, len, h), lt(wallC, side > 0 ? 0.3 : 0.12));
  if (L >= 2) s += P(F.q(0, h - 1.05, len, h - 0.9), dk(wallC, 0.3)) + P(F.q(0, 4.15, len, 4.3), dk(wallC, 0.22));
  if (L >= 3 && side > 0) s += P(F.q(0, h - 1.9, len, h - 1.05), L >= 4 ? c.lgu([[0, '#1a2440', 0], [1, '#1a2440', 0.28]], 0, F.pt(0, h - 1.9)[1], 0, F.pt(0, h - 1.05)[1]) : '#1a2440', L >= 4 ? '' : O(0.2));
  if (L >= 3) {
    // Ecklisenen
    s += P(F.q(0, 4.65, 0.55, h - 1.05), lt(wallC, 0.1)) + P(F.q(len - 0.55, 4.65, len, h - 1.05), dk(wallC, 0.06));
    // Fugen im Sockel (Rustika)
    if (L >= 4) { let ru = ''; for (let y = 0.9; y < 4.2; y += 0.55) ru += `M${n(F.pt(0, y)[0])} ${n(F.pt(0, y)[1])}L${n(F.pt(len, y)[0])} ${n(F.pt(len, y)[1])}`; s += Ln(ru, dk(wallC, 0.3), 0.6, O(0.5)); }
  }
  // Fenster der Obergeschosse
  const gf = 4.65, fh = 3.2, nf = Math.floor((h - gf - 1.0) / fh);
  const glassLit = side > 0;
  const glass = c.air(glassLit ? '#5d7590' : '#34435a', zm, 0.8);
  const glassHi = c.air(glassLit ? '#b9d2e8' : '#7189a6', zm, 0.8);
  const frame = c.air(lighten(b.col, 0.45), zm);
  let dReveal = '', dFr = '', dGl = '', dHi = '', dSill = '', dSillSh = '', dCross = '', dStreak = '', dCurt = '', dPed = '', dBal = '', dPlant = '';
  const pedFloor = r.int(0, 1);
  const balc = L >= 3 && r.chance(0.5);
  for (let f = 0; f < nf; f++) {
    const b0 = gf + f * fh + 0.85, b1 = b0 + (f === pedFloor ? 2.1 : 1.85);
    for (let a = 0; a < axes; a++) {
      const u0 = a * bw + bw / 2 - 0.6, u1 = u0 + 1.2;
      const pw = Math.abs(F.pt(u1, b0)[0] - F.pt(u0, b0)[0]);
      if (pw < 0.8) continue;
      if (L >= 2) dFr += F.q(u0 - 0.14, b0 - 0.1, u1 + 0.14, b1 + 0.14);
      dGl += F.q(u0, b0, u1, b1);
      if (L >= 2) dHi += F.q(u0, b1 - 0.62, u1, b1);
      if (L >= 2) { dSill += F.q(u0 - 0.24, b0 - 0.24, u1 + 0.24, b0 - 0.06); dSillSh += F.q(u0 - 0.2, b0 - 0.4, u1 + 0.2, b0 - 0.24); }
      if (L >= 2 && pw > 3) dCross += `M${n(F.pt((u0 + u1) / 2, b0)[0])} ${n(F.pt((u0 + u1) / 2, b0)[1])}L${n(F.pt((u0 + u1) / 2, b1)[0])} ${n(F.pt((u0 + u1) / 2, b1)[1])}M${n(F.pt(u0, b1 - 0.62)[0])} ${n(F.pt(u0, b1 - 0.62)[1])}L${n(F.pt(u1, b1 - 0.62)[0])} ${n(F.pt(u1, b1 - 0.62)[1])}`;
      if (L >= 2 && f === pedFloor) dPed += F.poly([[u0 - 0.3, b1 + 0.2], [u1 + 0.3, b1 + 0.2], [(u0 + u1) / 2, b1 + 0.75]]);
      else if (L >= 2) dPed += F.q(u0 - 0.25, b1 + 0.18, u1 + 0.25, b1 + 0.38);
      if (L >= 3 && glassLit && pw > 2) dReveal += F.poly([[u0, b1], [u1, b1], [u1, b1 - 0.3], [u0 + 0.22, b1 - 0.3], [u0 + 0.22, b0], [u0, b0]]);
      if (L >= 3 && pw > 2) dStreak += F.poly([[u0 + 0.15, b0], [u0 + 0.45, b0], [u0 + 0.95, b1 - 0.62], [u0 + 0.65, b1 - 0.62]]);
      if (L >= 4 && r.chance(0.45)) dCurt += F.q(u0 + 0.04, b0 + 0.05, u0 + 0.32, b1 - 0.66) + F.q(u1 - 0.32, b0 + 0.05, u1 - 0.04, b1 - 0.66);
      if (L >= 4 && r.chance(0.15)) dPlant += F.q(u0 + 0.1, b0, u0 + 0.5, b0 + 0.35) + F.q(u0 + 0.6, b0, u0 + 1.0, b0 + 0.28);
      if (balc && f === pedFloor && a % 2 === 0) {
        // kleiner Balkon mit Gitter (vor die Fassade gesetzt)
        const B = c.face([xf - side * 0.9, b0 - 0.25, b.z0], [0, 0, 1]);
        dBal += B.q(u0 - 0.4, 0, u1 + 0.4, 0.18);
        for (let k = 0; k <= 6; k++) { const uu = u0 - 0.4 + ((u1 - u0 + 0.8) * k) / 6; dBal += `M${n(B.pt(uu, 0.18)[0])} ${n(B.pt(uu, 0.18)[1])}L${n(B.pt(uu, 1.0)[0])} ${n(B.pt(uu, 1.0)[1])}`; }
        dBal += `M${n(B.pt(u0 - 0.4, 1)[0])} ${n(B.pt(u0 - 0.4, 1)[1])}L${n(B.pt(u1 + 0.4, 1)[0])} ${n(B.pt(u1 + 0.4, 1)[1])}`;
      }
    }
  }
  s += P(dPed, lt(wallC, side > 0 ? 0.28 : 0.1)) + P(dSillSh, dk(wallC, 0.18)) + P(dFr, frame) + P(dGl, L >= 2 ? glass : c.air('#40526a', zm)) + P(dHi, glassHi, O(0.75));
  s += P(dReveal, '#1a2440', O(0.35)) + P(dCurt, c.air('#eee4d0', zm), O(0.85)) + P(dPlant, c.air('#4f7a3c', zm)) + Ln(dCross, frame, 0.8) + P(dStreak, '#ffffff', O(glassLit ? 0.28 : 0.14)) + P(dSill, lt(wallC, 0.32));
  if (dBal) s += Ln(dBal, c.air('#2c2f36', zm), 0.9);
  // Erdgeschoss: Läden mit Schaufenstern, Schildern ohne Text und Markisen
  const shops = Math.max(1, Math.round(len / 7));
  const sw = len / shops;
  let dWin = '', dDoor = '', dHiS = '', dSign = '', dGly = '', awn = '';
  for (let k = 0; k < shops; k++) {
    const u0 = k * sw + 0.6, u1 = (k + 1) * sw - 0.6;
    const du = r.range(0.3, 0.7), door0 = u0 + (u1 - u0) * du - 0.55;
    dWin += F.q(u0, 0.45, door0 - 0.15, 3.1) + F.q(door0 + 1.25, 0.45, u1, 3.1);
    dDoor += F.q(door0, 0, door0 + 1.1, 2.7);
    if (L >= 2) dHiS += F.poly([[u0 + 0.3, 0.45], [u0 + 1.0, 0.45], [u0 + 2.2, 3.1], [u0 + 1.5, 3.1]]);
    const sc = SIGN[r.int(0, SIGN.length - 1)];
    if (L >= 2) {
      dSign += `<path d="${F.q(u0 + 0.4, 3.35, u1 - 0.4, 4.0)}" fill="${c.air(sc, zm)}"/>`;
      // erfundene Zeichen statt Schrift: kleine Balken und ein Kreis-Signet
      const gl = [];
      const gx0 = u0 + 0.9, k2 = r.int(3, 6);
      gl.push(F.q(gx0, 3.5, gx0 + 0.42, 3.85));
      for (let i = 0; i < k2; i++) gl.push(F.q(gx0 + 0.7 + i * 0.45, 3.55, gx0 + 0.7 + i * 0.45 + 0.3, 3.8));
      dGly += gl.join('');
    }
    if (r.chance(0.6)) {
      const ac = AWN[r.int(0, AWN.length - 1)];
      const pa = (u, y, out) => c.p(xf - side * out, y, b.z0 + u);
      const strips = L >= 2 ? Math.max(2, Math.round((u1 - u0) / 0.5)) : 1;
      for (let i = 0; i < strips; i++) {
        const a0 = u0 + ((u1 - u0) * i) / strips, a1 = u0 + ((u1 - u0) * (i + 1)) / strips;
        const col = L >= 2 && i % 2 ? lighten(ac, 0.75) : ac;
        awn += P(dq([pa(a0, 3.3, 0), pa(a1, 3.3, 0), pa(a1, 2.55, 1.5), pa(a0, 2.55, 1.5)]), c.air(c.shade(col, [-side * 0.5, -0.8, 0]), zm));
      }
      // Volant (Saum)
      awn += P(dq([pa(u0, 2.55, 1.5), pa(u1, 2.55, 1.5), pa(u1, 2.3, 1.5), pa(u0, 2.3, 1.5)]), c.air(darken(ac, 0.15), zm));
    }
  }
  s += P(dWin, c.air(glassLit ? '#3d4e62' : '#2a3546', zm, 0.7)) + P(dHiS, '#ffffff', O(glassLit ? 0.22 : 0.1)) + P(dDoor, c.air('#3a2c24', zm));
  if (L >= 4) {
    // Ware hinter dem Schaufenster: farbige Tupfer
    let ware = '';
    for (let k = 0; k < shops * 6; k++) { const u = r.range(0.8, len - 0.8), y = r.range(0.6, 1.6); ware += `<path d="${F.q(u, y, u + 0.35, y + r.range(0.2, 0.6))}" fill="${c.air(r.pick(['#c9a55a', '#8a3b3b', '#e0dcd0', '#3f6d8a', '#6a8a4a']), zm)}" opacity=".75"/>`; }
    s += ware;
  }
  s += dSign + P(dGly, c.air('#f1ead8', zm), O(0.9)) + awn;
  // Luftperspektive über die Fassadenlänge (Stufe 2+)
  if (L >= 2) {
    const a0 = 1 - Math.exp(-b.z0 / c.hazeZ), a1 = 1 - Math.exp(-b.z1 / c.hazeZ);
    const p0 = F.pt(0, 0), p1 = F.pt(len, 0);
    s += P(dq([F.pt(0, 0), F.pt(len, 0), F.pt(len, h), RF.pt(len, rh), RF.pt(0, rh), F.pt(0, h)]), c.lgu([[0, c.haze, a0 * 0.7], [1, c.haze, a1 * 0.7]], p0[0], 0, p1[0], 0));
  }
  // Lichtkante an der Traufe (Stufe 3+), sonnenseitig
  if (L >= 3 && side > 0) s += Ln(`M${n(F.pt(0, h)[0])} ${n(F.pt(0, h)[1])}L${n(F.pt(len, h)[0])} ${n(F.pt(len, h)[1])}`, '#fff6dc', 1.2, O(0.6));
  // Kontaktschatten am Fuß der Fassade
  if (L >= 2) s += P(F.q(0, 0, len, 0.5), '#000', O(0.12));
  return s;
}

/* ---------- Glasturm ---------- */
function glassTower(c, x0, x1, z0, z1, h, r, mode) {
  const L = c.L;
  let s = '';
  const zm = (z0 + z1) / 2;
  const tint = r.pick(['#5b86b0', '#4f7d96', '#6d8fae', '#5a7a8c']);
  c.foot('Glasturm', x0, 0, z0); c.foot('Glasturm', x1, 0, z0);
  s += c.box(x0, x1, 0, h, z0, z1, (nm, f, w, hh, nv) => {
    if (nm === 'top') return '';
    const lit = c.light(nv);
    // Glas spiegelt den Himmel: oben heller, unten dunkler; Sonnenseite heller
    const top = c.air(mix(tint, '#cfe3f4', 0.35 + lit * 0.4), zm, 0.9), bot = c.air(darken(tint, 0.25 - lit * 0.2), zm, 0.9);
    const p0 = f.pt(0, hh), p1 = f.pt(0, 0);
    let t = P(f.q(0, 0, w, hh), L === 1 ? mix(top, bot, 0.5) : c.lgu([[0, top], [0.6, mix(top, bot, 0.55)], [1, bot]], 0, p0[1], 0, p1[1]));
    if (L === 1) {
      // flache Bänder statt Verlauf
      let bands = '';
      for (let y = 4; y < hh; y += 8) bands += f.q(0, y, w, y + 3.5);
      t += P(bands, top, O(0.6));
    }
    // Spiegelung von Wolken und Nachbarn (Stufe 3+): schräge helle und dunkle Felder
    if (L >= 3) {
      t += P(f.poly([[0, hh * 0.55], [w * 0.5, hh * 0.85], [w * 0.75, hh * 0.85], [w * 0.15, hh * 0.45]]), '#ffffff', O(0.18 + lit * 0.12));
      t += P(f.poly([[w * 0.55, 0], [w, 0], [w, hh * 0.32], [w * 0.7, hh * 0.22]]), '#1c2a3c', O(0.25));
    }
    // Pfosten-Riegel-Raster
    const stepY = L >= 4 ? 3.6 : 7.2, stepU = L >= 4 ? 1.6 : 3.2;
    const pxW = Math.abs(f.pt(w, 0)[0] - f.pt(0, 0)[0]);
    if (L >= 2 || pxW > 30) {
      let grid = '';
      for (let y = stepY; y < hh; y += stepY) { const a = f.pt(0, y), b = f.pt(w, y); grid += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
      if (pxW / (w / stepU) > 2.2) for (let u = stepU; u < w; u += stepU) { const a = f.pt(u, 0), b = f.pt(u, hh); grid += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
      t += Ln(grid, c.air(darken(tint, 0.45), zm, 0.8), mode === 'fern' ? 0.5 : 0.8, O(L === 1 ? 0.5 : 0.7));
    }
    if (L >= 4) {
      // einzelne Scheiben leicht unterschiedlich getönt, Deckenkanten der Geschosse sichtbar
      let pan = '';
      for (let y = 0; y < hh - stepY; y += stepY) for (let u = 0; u < w - stepU; u += stepU) if (r.chance(0.12)) pan += f.q(u, y, u + stepU, y + stepY);
      t += P(pan, '#ffffff', O(0.12));
    }
    // Lichtkante
    if (L >= 3 && lit > 0.2) t += Ln(`M${n(f.pt(0, hh)[0])} ${n(f.pt(0, hh)[1])}L${n(f.pt(w, hh)[0])} ${n(f.pt(w, hh)[1])}`, '#ffffff', 1, O(0.6));
    return t;
  });
  // Dachaufbau (Technik)
  if (L >= 2) {
    const mx = (x0 + x1) / 2, mz = z0 + 2;
    s += c.box(mx - 4, mx + 4, h, h + 3.2, mz + 1, mz + 7, (nm, f, w, hh, nv) => nm === 'top' ? '' : P(f.q(0, 0, w, hh), c.air(c.shade('#8a949e', nv), zm)));
    if (L >= 3) { const a = c.p(mx, h + 3.2, mz + 4), b = c.p(mx, h + 12, mz + 4); s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, c.air('#5a626b', zm), 0.8); }
  }
  return s;
}

/* ---------- Fernsehturm (fern, Wahrzeichen) ---------- */
function tvTower(c, x, z) {
  const col = c.air('#9aa3ad', z, 0.85);
  const b = c.p(x, 0, z), t = c.p(x, 230, z), k = c.p(x, 170, z);
  const w = c.sx(9, z), kw = c.sx(16, z);
  let s = P(`M${n(b[0] - w)} ${n(b[1])}L${n(t[0] - w * 0.25)} ${n(k[1])}h${n(w * 0.5)}L${n(b[0] + w)} ${n(b[1])}z`, col);
  s += E(k[0], k[1] - c.sx(4, z), kw, c.sx(7, z), col) + R(t[0] - 0.6, t[1], 1.2, k[1] - t[1], col);
  return s;
}

/* ---------- Börse ---------- */
function boerse(c, z) {
  const L = c.L;
  const stone = '#e4dccb';
  const lit = c.air(c.shade(stone, [0, 0, -1]), z), shd = c.air(c.shade(stone, [1, 0, 0]), z);
  const F = c.face([-18, 0, z], [1, 0, 0]);
  c.foot('Börse', -18, 0, z); c.foot('Börse', 18, 0, z);
  let s = '';
  // Kuppel auf Tambour (weiter hinten)
  const zd = z + 14;
  const D = c.face([-6, 0, zd], [1, 0, 0]);
  const dome = c.air('#6f9b8f', zd);
  const cx = c.p(0, 0, zd)[0], dr = c.sx(6.5, zd), yb = c.p(0, 24, zd)[1];
  s += P(D.q(-0.5, 18, 12.5, 24), c.air(c.shade(stone, [0, 0, -1]), zd));
  if (L >= 2) { let wd = ''; for (let i = 0; i < 6; i++) wd += D.q(0.4 + i * 2, 19.2, 1.4 + i * 2, 22.8); s += P(wd, c.air('#4a5566', zd)); }
  s += P(`M${n(cx - dr)} ${n(yb)}A${n(dr)} ${n(dr * 0.95)} 0 0 1 ${n(cx + dr)} ${n(yb)}z`, L >= 2 ? c.lg([[0, lighten(dome, 0.25)], [0.6, dome], [1, darken(dome, 0.25)]], 0, 0, 1, 0) : dome);
  if (L >= 3) { let rib = ''; for (let i = 1; i < 6; i++) { const a = Math.PI * (i / 6); rib += `M${n(cx)} ${n(yb - dr * 0.95)}Q${n(cx - Math.cos(a) * dr * 0.9)} ${n(yb - dr * 0.6)} ${n(cx - Math.cos(a) * dr)} ${n(yb)}`; } s += Ln(rib, darken(dome, 0.25), 0.7, O(0.7)); }
  s += R(cx - c.sx(0.9, zd), yb - dr * 0.95 - c.sx(2.5, zd), c.sx(1.8, zd), c.sx(2.5, zd), c.air(stone, zd));
  // Hauptbau mit Seitenflügeln
  s += P(F.q(0, 0, 36, 17.5), shd);
  s += P(F.q(0, 0, 36, 17.5), lit);
  // Flügelfenster
  let wn = '';
  for (const u0 of [0.9, 2.9, 31.3, 33.3]) for (const y of [4.2, 9.6]) wn += F.q(u0, y, u0 + 1.3, y + 3.2);
  s += P(wn, c.air('#4b5568', z));
  // Treppe
  for (let i = 0; i < (L >= 2 ? 6 : 3); i++) {
    const k = L >= 2 ? 6 : 3, y0 = (2.4 * i) / k, y1 = (2.4 * (i + 1)) / k;
    s += P(F.q(5 - i * 0.1, y0, 31 + i * 0.1, y1), i % 2 ? lighten(lit, 0.06) : darken(lit, 0.06));
  }
  // Säulenhalle: dunkle Rückwand mit Türen, Säulen
  s += P(F.q(5.5, 2.4, 30.5, 15), c.air(darken(stone, 0.42), z));
  let doors = '';
  for (const u of [10.6, 16.9, 23.2]) doors += F.q(u, 2.4, u + 2.2, 7.6);
  s += P(doors, c.air('#2e2620', z));
  const ncol = 8;
  let cols = '', colSh = '', caps = '';
  for (let i = 0; i < ncol; i++) {
    const u = 6.2 + (i * (29.8 - 6.2 - 1.3)) / (ncol - 1);
    cols += F.q(u, 2.4, u + 1.3, 14.6);
    if (L >= 2) colSh += F.q(u + 0.85, 2.4, u + 1.3, 14.6);
    caps += F.q(u - 0.2, 14.3, u + 1.5, 15) + F.q(u - 0.2, 2.4, u + 1.5, 2.9);
  }
  s += P(cols, L >= 2 ? lighten(lit, 0.05) : lit) + P(colSh, darken(lit, 0.18)) + P(caps, lighten(lit, 0.1));
  if (L >= 3) { let fl = ''; for (let i = 0; i < ncol; i++) { const u = 6.2 + (i * (29.8 - 6.2 - 1.3)) / (ncol - 1); for (const du of [0.3, 0.6]) fl += `M${n(F.pt(u + du, 3)[0])} ${n(F.pt(u + du, 3)[1])}L${n(F.pt(u + du, 14.2)[0])} ${n(F.pt(u + du, 14.2)[1])}`; } s += Ln(fl, darken(lit, 0.12), 0.5, O(0.6)); }
  // Gebälk und Giebel
  s += P(F.q(4.6, 15, 31.4, 17.5), lit) + P(F.q(4.6, 15, 31.4, 15.4), darken(lit, 0.15));
  s += P(F.poly([[4.4, 17.5], [31.6, 17.5], [18, 22.2]]), lighten(lit, 0.04));
  s += P(F.poly([[6.4, 17.9], [29.6, 17.9], [18, 21.5]]), darken(lit, 0.1));
  if (L >= 2) {
    // Giebelfeld mit Relief (abstrakte Figurengruppe) und Fahnen auf dem Dach
    let rel = '';
    for (let i = 0; i < 7; i++) { const u = 9.5 + i * 2.4, hh = 1.2 + (1 - Math.abs(i - 3) / 3) * 1.6; rel += F.q(u, 17.95, u + 0.9, 17.95 + hh); }
    s += P(rel, lighten(lit, 0.1));
    for (const u of [1.5, 34.5]) {
      const a = F.pt(u, 17.5), b = F.pt(u, 23);
      s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, c.air('#555', z), 0.7);
      const fw = c.sx(2.6, z), fh2 = c.sx(1.6, z);
      s += P(`M${n(b[0])} ${n(b[1])}h${n(fw)}l${n(-fw * 0.15)} ${n(fh2 / 2)}l${n(fw * 0.15)} ${n(fh2 / 2)}h${n(-fw)}z`, c.air('#2c5a9a', z)) + R(b[0], b[1] + fh2 * 0.4, fw * 0.9, fh2 * 0.2, c.air('#e8c34a', z));
    }
  }
  s += P(F.q(0, 17.5, 4.4, 18.2), lighten(lit, 0.08)) + P(F.q(31.6, 17.5, 36, 18.2), lighten(lit, 0.08));
  return s;
}

/* ---------- Straßenmöbel und Fahrzeuge ---------- */
function streetTree(c, x, z, r) {
  const p = c.p(x, 0, z), h = c.sx(8.5, z);
  c.foot('Baum', x, 0, z);
  const leaf = c.air(x > 0 ? '#5f9a45' : '#3f6e3c', z, 0.8);
  let s = '';
  if (c.L >= 2) s += P(dq([c.p(x - 0.8, 0.02, z - 0.8), c.p(x + 0.8, 0.02, z - 0.8), c.p(x + 0.8, 0.02, z + 0.8), c.p(x - 0.8, 0.02, z + 0.8)]), '#6a5a48');
  s += tree(c, p[0], p[1], h, { leaf, r, lit: -1, trunk: c.air('#5b4a3a', z), rim: c.L >= 3 ? '#fff4c8' : null, sky: '#d7e7f1', shadow: true });
  return s;
}
function catPole(c, z) {
  const L = c.L;
  const col = c.air('#4b5058', z);
  const a = c.p(0, 0, z), b = c.p(0, 6.6, z), w = Math.max(0.8, c.sx(0.22, z));
  c.foot('Fahrleitungsmast', 0, 0, z);
  let s = R(a[0] - w / 2, b[1], w, a[1] - b[1], col);
  const l = c.p(-2.2, 6.3, z), rr = c.p(2.2, 6.3, z);
  s += Ln(`M${n(l[0])} ${n(l[1])}L${n(rr[0])} ${n(rr[1])}`, col, Math.max(0.6, w * 0.5));
  return s;
}
function wires(c) {
  // Fahrdrähte über beiden Gleisen
  let d = '';
  for (const tx of [-1.6, 1.6]) for (const y of c.L >= 2 ? [5.9, 6.4] : [5.9]) { const p0 = c.p(tx, y, 2.5), p1 = c.p(tx, y, 150); d += `M${n(p0[0])} ${n(p0[1])}L${n(p1[0])} ${n(p1[1])}`; }
  return Ln(d, '#2c3036', c.L >= 2 ? 1.2 : 1, O(0.75));
}
function lamp(c, x, z, side) {
  const L = c.L;
  const col = c.air('#3a3f46', z);
  c.foot('Laterne', x, 0, z);
  const a = c.p(x, 0, z), b = c.p(x, 7.2, z), arm = c.p(x + side * 1.6, 7.0, z), w = Math.max(0.7, c.sx(0.16, z));
  let s = R(a[0] - w / 2, b[1], w, a[1] - b[1], col);
  s += Ln(`M${n(b[0])} ${n(b[1])}Q${n(b[0])} ${n(b[1] - c.sx(0.6, z))} ${n(arm[0])} ${n(arm[1])}`, col, w * 0.8);
  s += E(arm[0], arm[1] + c.sx(0.1, z), c.sx(0.45, z), c.sx(0.14, z), col);
  if (L >= 2) s += R(a[0] - w, a[1] - c.sx(0.6, z), w * 2, c.sx(0.6, z), col);
  return s;
}
function shelter(c, x0, z0, z1) {
  const L = c.L;
  let s = '';
  const zm = (z0 + z1) / 2;
  const glass = '#a9c6dc';
  // Rückwand (Glas) und Dach
  const F = c.face([x0, 0.25, z0], [0, 0, 1]);
  s += P(F.q(0, 0.1, z1 - z0, 2.4), c.air(glass, zm), O(L >= 2 ? 0.45 : 0.6));
  if (L >= 2) {
    let fr = '';
    for (let u = 0; u <= z1 - z0 + 0.01; u += (z1 - z0) / 4) fr += `M${n(F.pt(u, 0)[0])} ${n(F.pt(u, 0)[1])}L${n(F.pt(u, 2.6)[0])} ${n(F.pt(u, 2.6)[1])}`;
    s += Ln(fr, c.air('#3a4048', zm), 1.2);
    // Werbetafel ohne Text: Farbfläche mit Formen
    s += P(F.q((z1 - z0) * 0.75 + 0.2, 0.4, z1 - z0 - 0.2, 2.2), c.air('#e8b84a', zm)) + P(F.q((z1 - z0) * 0.8, 1.1, z1 - z0 - 0.5, 1.7), c.air('#c0392b', zm));
  }
  let posts = '';
  for (const zz of [z0 + 0.3, z1 - 0.3]) for (const xx of [x0 + 0.1]) { c.foot('Haltestellenstütze', xx, 0.25, zz); const a = c.p(xx, 0.25, zz), b = c.p(xx, 2.8, zz); posts += R(a[0] - c.sx(0.06, zz), b[1], c.sx(0.12, zz), a[1] - b[1], c.air('#3a4048', zz)); }
  s += posts;
  const roof = [c.p(x0, 2.8, z0), c.p(x0 + 2.4, 2.75, z0), c.p(x0 + 2.4, 2.75, z1), c.p(x0, 2.8, z1)];
  s += P(dq(roof), c.air('#5d6670', zm));
  s += P(dq([c.p(x0 + 2.4, 2.75, z0), c.p(x0 + 2.4, 2.55, z0), c.p(x0 + 2.4, 2.55, z1), c.p(x0 + 2.4, 2.75, z1)]), c.air('#3b4148', zm));
  return s;
}
function tram(c, x0, z0, z1) {
  const L = c.L;
  const x1 = x0 + 2.65, y0 = 0.35, y1 = 3.55;
  const red = '#c3343c', cream = '#f1e6cf';
  let s = '';
  // Schatten unter dem Zug
  s += P(dq([c.p(x0 - 0.2, 0.02, z0 - 0.2), c.p(x1 + 1.6, 0.02, z0 + 1), c.p(x1 + 1.6, 0.02, z1 + 1), c.p(x0 - 0.2, 0.02, z1)]), '#16203a', O(0.35) + (L >= 2 ? ` filter="${c.blur(2.5)}"` : ''));
  // Seite (zur Kamera, x = x0)
  const S = c.face([x0, 0, z0], [0, 0, 1]);
  const len = z1 - z0;
  c.foot('Straßenbahn', x0, 0, z0); c.foot('Straßenbahn', x0, 0, z1);
  // Drehgestelle mit Rädern bis auf die Schiene
  let bog = '';
  for (const u of [2.2, len / 2, len - 2.2]) bog += S.q(u - 1.3, 0, u + 1.3, 0.4);
  s += P(bog, '#1c1c20');
  const sideC = c.air(c.shade(red, [-1, 0, 0]), (z0 + z1) / 2);
  const p0 = S.pt(0, 0), p1 = S.pt(len, 0);
  s += P(S.q(0, y0, len, y1), L >= 2 ? c.lgu([[0, c.air(red, z0)], [1, sideC]], p0[0], 0, p1[0], 0) : sideC);
  // Fensterband, Türen, Gelenke
  const glass = '#2a3444';
  let win = '', door = '', joint = '', hi = '', pax = '';
  const segs = 3, sl = len / segs;
  for (let k = 0; k < segs; k++) {
    const a = k * sl;
    joint += S.q(a - 0.25, y0, a + 0.25, y1);
    for (let i = 0; i < 4; i++) {
      const u0 = a + 0.6 + i * (sl - 1.2) / 4 + 0.12, u1 = a + 0.6 + (i + 1) * (sl - 1.2) / 4 - 0.12;
      if (i === 1) { door += S.q(u0, y0 + 0.05, u1, y1 - 0.45); win += S.q(u0 + 0.1, 1.2, u1 - 0.1, y1 - 0.6); continue; }
      win += S.q(u0, 1.45, u1, y1 - 0.5);
      if (L >= 3) hi += S.poly([[u0 + 0.3, 1.45], [u0 + 0.9, 1.45], [u0 + 1.6, y1 - 0.5], [u0 + 1.0, y1 - 0.5]]);
      if (L >= 4 && c.r.chance(0.6)) { const m = (u0 + u1) / 2 + c.r.range(-0.5, 0.5); pax += S.q(m - 0.22, 1.45, m + 0.22, 2.5); const hc = S.pt(m, 2.7); pax += `M${n(hc[0] - c.sx(0.2, z0 + m))} ${n(hc[1])}a${n(c.sx(0.2, z0 + m))} ${n(c.sx(0.2, z0 + m))} 0 1 0 ${n(c.sx(0.4, z0 + m))} 0a${n(c.sx(0.2, z0 + m))} ${n(c.sx(0.2, z0 + m))} 0 1 0 ${n(-c.sx(0.4, z0 + m))} 0z`; }
    }
  }
  s += P(S.q(0, y1 - 0.42, len, y1), c.air(cream, z0 + len / 2)) + P(S.q(0, y0, len, 0.9), c.air(darken(red, 0.25), z0 + len / 2));
  s += P(win, glass) + P(pax, '#1a2230', O(0.8)) + P(door, c.air('#9a2a30', z0)) + P(hi, '#ffffff', O(0.18));
  if (L >= 2) s += P(joint, '#2a2a2e', O(0.85));
  // Dach und Stromabnehmer
  const T = c.face([x0, y1, z0], [0, 0, 1], [0.35, 1, 0]);
  s += P(T.q(0, 0, len, 0.25), c.air('#bfc4c9', z0 + len / 2));
  const pa = c.p(x0 + 1.3, y1 + 0.3, z0 + 6), pb = c.p(x0 + 1.3, 5.9, z0 + 8.2), pc = c.p(x0 + 1.3, y1 + 0.3, z0 + 10);
  s += Ln(`M${n(pa[0])} ${n(pa[1])}L${n(pb[0])} ${n(pb[1])}L${n(pc[0])} ${n(pc[1])}`, '#2c3036', L >= 2 ? 1.6 : 1.4);
  // Heck (zur Kamera, z = z0)
  const B = c.face([x0, 0, z0], [1, 0, 0]);
  const backC = c.shade(red, [0, 0, -1]);
  s += P(B.poly([[0, y0], [2.65, y0], [2.65, y1 - 0.1], [2.45, y1 + 0.05], [0.2, y1 + 0.05], [0, y1 - 0.1]]), backC);
  s += P(B.q(0.2, 1.4, 2.45, y1 - 0.35), L >= 2 ? c.lg([[0, '#6d8aa6'], [1, '#1f2a38']]) : '#2a3444');
  s += P(B.q(0, y1 - 0.3, 2.65, y1 - 0.05), cream);
  if (L >= 2) {
    // Liniennummer auf hellem Feld (Ziffer reicht als fiktive Kennung)
    s += P(B.q(0.5, y1 - 0.32, 2.15, y1 - 0.08), '#1b1b1b') + P(B.q(0.6, y1 - 0.29, 1.4, y1 - 0.11), '#f2c230');
    s += P(B.q(0.2, 0.6, 0.6, 0.85), '#e04040') + P(B.q(2.05, 0.6, 2.45, 0.85), '#e04040');
    s += P(B.q(0.15, y0, 2.5, 0.55), darken(red, 0.4));
  }
  if (L >= 3) {
    s += P(B.poly([[0.5, 1.4], [1.0, 1.4], [1.9, y1 - 0.35], [1.4, y1 - 0.35]]), '#ffffff', O(0.2));
    s += Ln(`M${n(S.pt(0, y1)[0])} ${n(S.pt(0, y1)[1])}L${n(S.pt(len, y1)[0])} ${n(S.pt(len, y1)[1])}`, '#fff3d6', 1.2, O(0.7));
  }
  return s;
}
function car(c, x0, z0, col, dir) {
  const L = c.L;
  const x1 = x0 + 1.8;
  const zm = z0 + 2;
  c.foot('Auto', x0, 0, z0 + 0.8);
  let s = '';
  s += P(dq([c.p(x0 - 0.1, 0.01, z0 - 0.1), c.p(x1 + 1.3, 0.01, z0 + 0.8), c.p(x1 + 1.3, 0.01, z0 + 5), c.p(x0 - 0.1, 0.01, z0 + 4.4)]), '#101830', O(0.3) + (L >= 2 ? ` filter="${c.blur(1.5)}"` : ''));
  // Räder
  for (const zz of [z0 + 0.8, z0 + 3.5]) {
    const camSide = c.camX < x0 ? x0 : x1;
    const p = c.p(camSide, 0.33, zz);
    s += E(p[0], p[1], c.sx(0.12, zz), c.sx(0.33, zz), '#1a1a1c');
  }
  const body = (nm, f, w, hh, nv) => {
    const cc = c.air(c.shade(col, nv), zm);
    return P(f.q(0, 0, w, hh), L >= 2 && nm !== 'top' ? c.lgu([[0, lighten(cc, 0.12)], [1, darken(cc, 0.12)]], 0, f.pt(0, hh)[1], 0, f.pt(0, 0)[1]) : cc);
  };
  s += c.box(x0, x1, 0.3, 1.0, z0, z0 + 4.3, body);
  s += c.box(x0 + 0.15, x1 - 0.15, 1.0, 1.45, z0 + 1.1, z0 + 3.3, (nm, f, w, hh, nv) => {
    if (nm === 'top') return P(f.q(0, 0, w, hh), c.air(c.shade(col, nv), zm));
    let t = P(f.q(0, 0, w, hh), c.air(nm === 'front' ? '#3a4a5e' : '#2a3442', zm));
    if (L >= 2) t += P(f.q(0, hh - 0.08, w, hh), c.air(c.shade(col, nv), zm));
    if (L >= 3) t += P(f.poly([[w * 0.2, 0], [w * 0.4, 0], [w * 0.6, hh], [w * 0.4, hh]]), '#ffffff', O(0.2));
    return t;
  });
  // Front-/Heckleuchten
  const F = c.face([x0, 0, z0], [1, 0, 0]);
  const lc = dir < 0 ? '#f6f2e0' : '#d23a2a';
  s += P(F.q(0.1, 0.62, 0.45, 0.82) + F.q(1.35, 0.62, 1.7, 0.82), lc);
  if (L >= 2) s += P(F.q(0.55, 0.4, 1.25, 0.55), dir < 0 ? '#2a2a2a' : '#e8e4d8') + P(F.q(-0.02, 0.3, 1.82, 0.42), '#2a2b2e');
  return s;
}
function walker(c, x, z, o) {
  const gy = c.ground(x, z);
  c.foot('Mensch', x, gy, z);
  const p = c.p(x, gy, z), h = c.sx(1.76, z);
  const shadow = x < -6 ? 1 : 0; // linke Seite im Hausschatten
  const lit = x > -6 ? -1 : 1;
  const oo = { ...o, coat: c.air(shadow ? darken(o.coat, 0.18) : o.coat, z, 0.8), pants: c.air(darken(o.coat, 0.5), z, 0.8), lit, shx: shadow ? 3 : 10, rim: shadow ? '#cfe0f0' : '#fff2cc' };
  return person(c, p[0], p[1], h, oo);
}
function bench(c, x, z) {
  const col = c.air('#6a4a32', z), mt = c.air('#2f3237', z);
  const F = c.face([x, 0, z], [0, 0, 1]);
  c.foot('Bank', x, 0, z);
  return P(F.q(0, 0.42, 1.8, 0.5), col) + P(F.q(0, 0.6, 1.8, 0.9), col) + P(F.q(0.1, 0, 0.2, 0.9) + F.q(1.6, 0, 1.7, 0.9), mt);
}
function column(c, x, z, r) {
  // Anschlagsäule mit bunten Plakaten ohne Schrift
  const p = c.p(x, 0, z), w = c.sx(1.2, z), h = c.sx(3.2, z);
  c.foot('Anschlagsäule', x, 0, z);
  let s = R(p[0] - w / 2, p[1] - h, w, h, c.air('#3e5a46', z));
  const cols = ['#e8b84a', '#c0392b', '#2c6ea3', '#f0ece0', '#7a4d7a'];
  for (let i = 0; i < 4; i++) s += R(p[0] - w * 0.45, p[1] - h * (0.92 - i * 0.2), w * 0.9, h * 0.17, c.air(cols[(i + r.int(0, 4)) % 5], z));
  s += E(p[0], p[1] - h, w * 0.6, w * 0.18, c.air('#2f4536', z)) + E(p[0], p[1] - h - w * 0.15, w * 0.3, w * 0.25, c.air('#2f4536', z));
  if (c.L >= 2) s += R(p[0] - w / 2, p[1] - h, w * 0.3, h, c.lg([[0, '#ffffff', 0.25], [1, '#ffffff', 0]], 0, 0, 1, 0));
  return s;
}
function bike(c, x, z) {
  const a = c.p(x, 0.35, z), b = c.p(x, 0.35, z + 1.1), r = c.sx(0.35, z);
  c.foot('Fahrrad', x, 0, z);
  return E(a[0], a[1], r * 0.35, r, 'none', ` stroke="${c.air('#222', z)}" stroke-width="1"`) + E(b[0], b[1], r * 0.32, r * 0.95, 'none', ` stroke="${c.air('#222', z)}" stroke-width="1"`) + Ln(`M${n(a[0])} ${n(a[1])}L${n((a[0] + b[0]) / 2)} ${n(a[1] - r * 1.4)}L${n(b[0])} ${n(b[1])}`, c.air('#2f5d8a', z), 1.2);
}
function bin(c, x, z) {
  c.foot('Papierkorb', x, 0, z);
  const p = c.p(x, 0, z), w = c.sx(0.5, z), h = c.sx(0.9, z);
  return R(p[0] - w / 2, p[1] - h, w, h, c.air('#5a6a52', z)) + R(p[0] - w / 2, p[1] - h, w, h * 0.15, c.air('#3e4a38', z));
}

/* ---------- Nachbearbeitung je Stufe ---------- */
function post(c) {
  const L = c.L, { W, H } = c;
  let s = '';
  // Dunst am Straßenende (Luftperspektive)
  const vp = c.p(0, 0, 150);
  if (L >= 2) s += R(0, c.hz - 160, W, 220, c.rgu([[0, c.haze, L >= 3 ? 0.55 : 0.35], [1, c.haze, 0]], vp[0], c.hz - 30, 280, 0.55));
  if (L >= 3) {
    // Sonnenstrahlen von links oben durch die Straßenschlucht
    let rays = '';
    for (const [a, w] of [[0.18, 60], [0.3, 40], [0.42, 90]]) rays += `M${n(-50)} ${n(-80)}L${n(W * a + w)} ${n(H)}L${n(W * a - w)} ${n(H)}z`;
    s += P(rays, c.lgu([[0, '#fff3d0', L >= 4 ? 0.4 : 0.34], [1, '#fff3d0', 0]], 0, 0, W * 0.45, H), ` filter="${c.blur(16)}" style="mix-blend-mode:screen"`);
    // Sonnenflecken auf der Straße, wo das Licht durch die Querstraße fällt
    const pt = (x, z) => c.p(x, 0.02, z);
    s += P(dq([pt(-20, 117), pt(-6, 128), pt(14, 128), pt(14, 117)]), '#fff1c8', O(0.25) + ` filter="${c.blur(3)}" style="mix-blend-mode:screen"`);
    s += grade(c, '#ffd27a', '#3a4a8a', -1, L >= 4 ? 1.1 : 0.9);
    s += paper(c, L >= 4 ? 0.16 : 0.12);
    s += vignette(c, '#1b2a44', 0.28);
    s += grain(c, L >= 4 ? 0.1 : 0.14);
  }
  return s;
}
