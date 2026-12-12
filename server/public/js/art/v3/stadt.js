// Stufe 3, Kulisse „Stadt“ (Skyline, Bankenviertel, Altstadt, Vorstadt): ein Platz mit Pflaster in Fluchtperspektive,
// dahinter eine Querstraße mit Autos und eine Häuserzeile, seitlich Straßenwände, Bäume, Laternen, Bänke und Fahnen.
// Das Hauptmotiv steht frei auf dem Platz; vor ihm bleibt die Sicht frei.
import { streetTree, lamp, bench, flag, mix, lighten, darken, n, dq, P, R, Ln, O } from './core.js';
import { building, car, farCity, tvTower, facadeCol } from './bauten.js';

export const BGS = ['skyline', 'bankenviertel', 'altstadt', 'vorstadt'];
const CARS = ['#2f5d8a', '#e2e0d8', '#8c2f2f', '#3a3a40', '#c8a040', '#4f6d4f', '#9aa2ac'];

export function prep(c) {
  c.ground = () => 0;
  return { standY: 0, zMax: 120 };
}

/** Bodenstreifen zwischen den Tiefen z0 und z1 über die ganze Bildbreite */
export const strip = (c, z0, z1, fill, Y = 0, ex = '') => {
  const a = (z) => ((c.W / 2 + 80) * z) / c.f;
  return P(dq([c.p(-a(z0) + c.camX, Y, z0), c.p(a(z0) + c.camX, Y, z0), c.p(a(z1) + c.camX, Y, z1), c.p(-a(z1) + c.camX, Y, z1)]), fill, ex);
};

export function build(c, p, r, pl) {
  const bg = p.bg, T = c.T;
  const Zb = pl.Z + r.range(14, 26);
  const items = [];
  const add = (z, f) => items.push({ z, f });
  // ------------------------------------------------ Ferne
  const fr = r.fork('fern');
  let far = '';
  if (bg === 'skyline' || bg === 'bankenviertel') {
    far += farCity(c, fr, 2400, 'tuerme') + farCity(c, fr.fork('m'), 1200, 'buero');
    if (bg === 'skyline' || fr.chance(0.4)) far += tvTower(c, fr.range(-0.8, 0.8) * (c.W / 2) * 1800 / c.f, 1800);
  } else if (bg === 'altstadt') far += farCity(c, fr, 1500, 'alt') + farCity(c, fr.fork('n'), 700, 'alt');
  else far += farCity(c, fr, 1600, 'flach') + farCity(c, fr.fork('n'), 600, 'flach');
  // ------------------------------------------------ Boden: Platz, Gehweg, Querstraße
  const zr0 = Zb - 11, zr1 = Zb - 1.5;
  const snow = T.snow, wet = T.wet;
  const paveC = snow ? '#e8edf2' : c.shade(bg === 'altstadt' ? '#b8a48a' : bg === 'vorstadt' ? '#a8a49a' : '#b4b0a8', [0, 1, 0]);
  const roadC = snow ? '#c8ced6' : c.shade(wet ? '#3a3e46' : '#55585e', [0, 1, 0]);
  let ground = R(0, c.hz - 2, c.W, c.H - c.hz + 2, c.air(paveC, 60, 0.6));
  ground += strip(c, 1, zr0, c.lgu([[0, c.air(paveC, zr0)], [1, darken(paveC, wet ? 0.25 : 0.05)]], 0, c.p(0, 0, zr0)[1], 0, c.H));
  ground += strip(c, zr0, zr0 + 0.25, c.air(lighten(paveC, 0.2), zr0)) + strip(c, zr0 + 0.25, zr1, c.air(roadC, Zb)) + strip(c, zr1, Zb + 60, c.air(paveC, Zb));
  // Fahrbahnmarkierung (gestrichelte Mittellinie)
  if (!snow) {
    let d = '';
    const zm = (zr0 + zr1) / 2, a = ((c.W / 2 + 80) * zm) / c.f;
    for (let x = -a; x < a; x += 6) d += dq([c.p(x, 0, zm - 0.08), c.p(x + 3, 0, zm - 0.08), c.p(x + 3, 0, zm + 0.08), c.p(x, 0, zm + 0.08)]);
    ground += P(d, c.air('#f0ede4', zm), O(0.8));
  }
  // Pflasterfugen in Fluchtperspektive (Querfugen nach Tiefe, Längsfugen zum Fluchtpunkt)
  {
    let d = '';
    const fz = (z) => ((c.W / 2 + 80) * z) / c.f;
    for (let z = 2; z < zr0; z *= 1.16) { const a = c.p(-fz(z), 0, z), b = c.p(fz(z), 0, z); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    for (let x = -60; x <= 60; x += 2.5) { const a = c.p(x, 0, 1.2), b = c.p(x, 0, zr0); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
    ground += Ln(d, darken(paveC, 0.22), c.lite ? 0.8 : 0.7, O(snow ? 0.2 : 0.45));
  }
  if (wet) {
    // nasser Platz spiegelt den hellen Himmel; Pfützen
    ground += strip(c, 1, zr0, c.lgu([[0, T.sky[3], 0.35], [1, T.sky[3], 0.05]], 0, c.p(0, 0, zr0)[1], 0, c.H));
    const pr = r.fork('pfuetzen');
    for (let i = 0; i < 3; i++) {
      const X = pr.range(-8, 8), Z = pr.range(4, Math.max(5, pl.Z - 2)), [x, y] = c.p(X, 0, Z), rx = c.sx(pr.range(0.8, 1.6), Z), ry = Math.max(2, rx * 0.18);
      ground += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(ry)}" fill="${T.sky[2]}" opacity=".45"/>`;
      c.hooks.push({ t: 'pud', x, y, rx, ry });
    }
  }
  // ------------------------------------------------ Häuserzeile hinter der Straße
  const br = r.fork('zeile');
  const span = ((c.W / 2 + 120) * Zb) / c.f;
  let x = -span;
  while (x < span) {
    const vor = bg === 'vorstadt';
    const w = vor ? br.range(9, 12) : br.range(12, 22);
    let h, kind = 'alt', gable = 0, col = facadeCol(br), warn = false;
    if (bg === 'bankenviertel') { kind = br.chance(0.45) ? 'glas' : 'bank'; h = kind === 'glas' ? br.range(48, 110) : br.range(20, 30); warn = kind === 'glas' && h > 70; col = kind === 'bank' ? mix('#d8d0c0', col, 0.3) : col; }
    else if (bg === 'skyline') { kind = br.chance(0.3) ? 'glas' : 'buero'; h = kind === 'glas' ? br.range(40, 80) : br.range(18, 32); warn = h > 60; }
    else if (bg === 'altstadt') { kind = 'alt'; h = br.range(11, 16); gable = br.range(4, 7); }
    else { kind = 'haus'; h = br.range(5.5, 7); gable = br.range(2.6, 3.6); }
    const b = { x0: x, x1: x + w, z0: Zb + (vor ? br.range(2, 6) : 0), z1: Zb + br.range(12, 18), h, kind, col, gable, warn, shop: !vor && kind !== 'glas' && br.chance(0.7) ? br.pick([c.pal.a1, c.pal.a3, '#b8413c', '#2f6e5e', '#3b5a8c']) : null };
    add(b.z0, () => building(c, b, br.fork(`b${n(x)}`)));
    x += w + (vor ? br.range(4, 8) : br.range(0, 1.5));
  }
  // ------------------------------------------------ Seitliche Häuserwände (lassen das Motiv frei)
  const sr = r.fork('seiten');
  const sides = bg === 'vorstadt' ? [] : sr.chance(0.75) ? [-1, 1] : [sr.sign()];
  for (const sd of sides) {
    const edge = sd < 0 ? Math.min(-11, pl.X - pl.hw - 5) : Math.max(11, pl.X + pl.hw + 5);
    let z = sr.range(2, 6);
    let i = 0;
    while (z < zr0 - 1) {
      const len = Math.min(zr0 - 1 - z, sr.range(10, 18)), h = bg === 'bankenviertel' ? sr.range(18, 34) : bg === 'skyline' ? sr.range(16, 28) : sr.range(12, 17);
      const kind = bg === 'bankenviertel' && sr.chance(0.3) ? 'glas' : bg === 'altstadt' ? 'alt' : sr.chance(0.5) ? 'alt' : 'buero';
      const b = { x0: sd < 0 ? edge - 14 : edge, x1: sd < 0 ? edge : edge + 14, z0: z, z1: z + len, h, kind, col: facadeCol(sr), shop: kind !== 'glas' ? sr.pick([c.pal.a1, c.pal.a2, '#b8413c', '#2f6e5e', '#3b5a8c']) : null };
      add(z + len, () => building(c, b, sr.fork(`s${sd}${i}`)));
      z += len;
      i++;
    }
  }
  // ------------------------------------------------ Bäume, Laternen, Autos, Bänke, Fahnen
  const or = r.fork('dinge');
  const frei = (X, Z, m = 1.5) => Z > pl.Z + 1 || Math.abs(X - pl.X) > pl.hw + m;
  for (let X = -span; X < span; X += or.range(9, 14)) {
    const Z = zr0 - 1.2;
    if (bg !== 'bankenviertel' || or.chance(0.5)) add(Z, ((X) => () => streetTree(c, X, Z, or.fork(`t${n(X)}`), bg === 'vorstadt' ? 8 : 7))(X));
  }
  for (let X = -span + or.range(0, 8); X < span; X += 16) { const Z = zr0 - 0.6; add(Z, ((X) => () => lamp(c, X, Z, 1))(X)); }
  const nc = or.int(1, 3);
  for (let i = 0; i < nc; i++) {
    const lane = or.chance(0.5), Z = lane ? zr0 + 1.2 : zr0 + 5, dir = lane ? -1 : 1, X = or.range(-span * 0.8, span * 0.8), col = or.pick([...CARS, c.pal.a1]);
    add(Z, () => car(c, X, Z, dir, col, or));
  }
  // Vordergrund: Bäume und Bänke am Rand, abseits des Motivs
  for (const sd of [-1, 1]) {
    if (!or.chance(0.65)) continue;
    const Z = or.range(7, 13), X = sd * or.range(7.5, 10) * (Z / 9);
    if (frei(X, Z, 3)) add(Z, () => streetTree(c, X, Z, or.fork(`v${sd}`), 7.5));
    const Zb2 = or.range(5, 9), Xb = sd * or.range(4, 6);
    if (frei(Xb, Zb2, 2.5) && or.chance(0.6)) add(Zb2, () => bench(c, Xb, Zb2));
  }
  if (bg === 'bankenviertel' || or.chance(0.3)) {
    const cols = ['#2f5d8a', '#b8413c', '#c98a2b', c.pal.a1];
    for (let i = 0; i < 3; i++) { const X = pl.X + (i - 1) * 4 + (or.chance(0.5) ? pl.hw + 4 : -pl.hw - 4), Z = Math.min(zr0 - 2, pl.Z + 3); add(Z, () => flag(c, X, Z, 8, cols[i], or)); }
  }
  return { far, ground, items, walk: (X, Z) => Z > 2 && Z < zr0 - 1.5, zFront: zr0, people: 4 };
}
