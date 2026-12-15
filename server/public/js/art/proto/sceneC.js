// Prototyp Szene C: Chemiewerk Kesselbach mit Rohrleitungen und Schornsteinen, dahinter Windräder und Solarfelder
// der Rotenmoor-Ebene, Felder, Hügel und Wolkenhimmel. Detailstufe L 1…4, gleiche Komposition in allen Stufen.
// Wind kommt von links vorn: Rauch zieht nach rechts, alle Rotoren zeigen gegen den Wind.
import { scene, sky, cloud, tree, grain, paper, vignette, painterly, texture, grade, svg, mix, lighten, darken, n, dq, P, R, C, E, Ln, G, O, circ, bumpy, clamp } from './kit.js';

const WIND = [0.8, 0, -0.6]; // Windrichtung (wohin die Luft strömt)

export function sceneC(L, seed = 'kesselbach-c', info = {}) {
  const c = scene({
    L, seed, hz: 450, f: 800, camY: 14, camX: 0, sun: [0.62, 0.62, -0.48],
    sunCol: '#fff0c8', skyCol: '#8fb4dc', amb: 0.58, lk: 1.5, haze: '#c4d6e6', hazeZ: L === 1 ? 2600 : 2200,
  });
  c.ground = () => 0;
  const r = c.r, { W, H } = c;
  let out = sky(c, ['#3a78c2', '#6ea2d8', '#a9cbe9', '#dde9f1'], [1320, -60], '#fff6dc', 700);
  // Haufenwolken: Licht von rechts, Basis weit über den Hügeln
  const cr = r.fork('wolken');
  for (const [x, y, w] of [[250, 120, 260], [720, 80, 320], [1120, 150, 240], [520, 250, 130], [960, 280, 120], [90, 290, 110]]) out += cloud(c, x, y, w, '#ffffff', '#b4c6da', 1, cr, 0.3);
  // Hügel in zwei Staffeln
  out += hills(c, 7000, 340, '#8fa8c4', r.fork('h1'), 0.0011);
  out += hills(c, 4200, 210, '#7f9e8e', r.fork('h2'), 0.0018);
  // Ebene
  out += plain(c);
  // Windräder (fern → nah)
  const tr = r.fork('wind');
  const tur = [];
  for (let i = 0; i < (L >= 2 ? 14 : 9); i++) { const z = tr.range(1100, 3400); tur.push([tr.range(-0.8, 0.8) * z, z, tr.range(0, 120)]); }
  tur.push([-330, 640, 30], [160, 560, 75], [430, 660, 10], [640, 900, 50], [-560, 920, 95]);
  tur.sort((a, b) => b[1] - a[1]);
  let far = '';
  for (const [x, z, a] of tur) far += turbine(c, x, z, a);
  out += L >= 4 ? G(far, `filter="${c.blur(0.5)}"`) : far;
  // Solarfeld rechts
  out += solar(c, 24, 120, 112, 270);
  // Stromtrasse mit durchhängenden Leiterseilen
  const pyl = [[30, 64], [50, 132], [70, 212], [90, 300], [110, 400]];
  // Werk
  out += plant(c, r.fork('werk'));
  out += powerline(c, pyl);
  // Felder vorn
  out += fields(c, r.fork('felder'));
  out += post(c);
  if (L >= 4) out = painterly(c, out, 1.8);
  info.feet = c.checkFeet();
  return svg(c, out, 'Prototyp: Chemiewerk Kesselbach mit Windrädern und Solarfeldern der Rotenmoor-Ebene');
}

/* ---------- Landschaft ---------- */
function hills(c, Z, hMax, col, r, fq) {
  const L = c.L, { W } = c;
  const ph = r.range(0, 100);
  let d = `M-10 ${n(c.gy(Z))}`;
  for (let x = -10; x <= W + 10; x += 10) {
    const X = ((x - c.cx) * Z) / c.f;
    const h = hMax * (0.45 + 0.3 * Math.sin(X * fq + ph) + 0.18 * Math.sin(X * fq * 2.7 + ph * 2) + 0.07 * Math.sin(X * fq * 7.3));
    d += `L${x} ${n(c.p(X, h, Z)[1])}`;
  }
  d += `L${W + 10} ${n(c.gy(Z))}z`;
  const cc = c.air(col, Z, 0.75);
  let s = P(d, L >= 2 ? c.lgu([[0, lighten(cc, 0.06)], [1, mix(cc, c.haze, 0.5)]], 0, c.gy(Z) - c.sx(hMax, Z), 0, c.gy(Z)) : cc);
  if (L >= 3) {
    // Waldstreifen und Lichtseite der Kuppen
    let wd = '';
    for (let i = 0; i < 40; i++) { const x = r.range(0, W), X = ((x - c.cx) * Z) / c.f, y = c.gy(Z) - r.range(2, 10); wd += circ(x, y, r.range(4, 14), r.range(2, 5)); }
    s += P(wd, darken(cc, 0.12), O(0.5));
  }
  return s;
}
function plain(c) {
  const L = c.L, { W, H } = c;
  const y0 = c.hz;
  let s = R(0, y0 - 1, W, H - y0 + 1, L >= 2 ? c.lgu([[0, c.air('#8fa56a', 3000)], [0.25, '#90a868'], [1, '#6f8a4a']], 0, y0, 0, H) : '#8aa266');
  // ferne Feldstreifen der Ebene
  const r = c.r.fork('ebene');
  let d1 = '', d2 = '';
  for (let z = 700; z < 5000; z *= 1.13) {
    const ya = c.gy(z), yb = c.gy(z * 1.06);
    const x0 = r.range(-200, W), w = r.range(150, 600);
    (r.chance(0.5) ? (d1 += `M${n(x0)} ${n(ya)}h${n(w)}L${n(x0 + w * 0.95)} ${n(yb)}h${n(-w * 0.9)}z`) : (d2 += `M${n(x0)} ${n(ya)}h${n(w)}L${n(x0 + w * 0.95)} ${n(yb)}h${n(-w * 0.9)}z`));
  }
  s += P(d1, c.air('#c9b862', 2000), O(0.7)) + P(d2, c.air('#6f8e4c', 2000), O(0.6));
  return s;
}

/* ---------- Windrad ---------- */
function turbine(c, X, Z, ang) {
  const L = c.L;
  const hub = 100, bl = 56;
  c.foot('Windrad', X, 0, Z);
  const col = c.air('#f2f4f6', Z, 0.9), sh = c.air('#b8c2cc', Z, 0.9);
  const b = c.p(X, 0, Z), t = c.p(X, hub, Z);
  const w0 = Math.max(0.9, c.sx(4.2, Z)), w1 = Math.max(0.6, c.sx(2.2, Z));
  let s = '';
  // Fundament und Kontaktschatten
  s += E(b[0] - c.sx(6, Z), b[1], Math.max(1.5, c.sx(12, Z)), Math.max(0.5, c.sx(3, Z)), '#2a3a20', O(0.3));
  s += P(`M${n(b[0] - w0 / 2)} ${n(b[1])}L${n(t[0] - w1 / 2)} ${n(t[1])}h${n(w1)}L${n(b[0] + w0 / 2)} ${n(b[1])}z`, L >= 2 ? c.lg([[0, sh], [0.6, col], [1, lighten(col, 0.3)]], 0, 0, 1, 0) : col);
  // Rotorebene senkrecht zur Windrichtung, Gondel zeigt in den Wind
  const nv = [-WIND[0], 0, -WIND[2]];
  const side = [WIND[2] * -1, 0, WIND[0]]; // waagerecht in der Rotorebene
  const sl = Math.hypot(side[0], side[2]);
  side[0] /= sl; side[2] /= sl;
  const hc = [X + nv[0] * 4, hub, Z + nv[2] * 4];
  // Gondel
  const g0 = c.p(X - nv[0] * 5, hub + 1.5, Z - nv[2] * 5), g1 = c.p(X + nv[0] * 4, hub + 1.5, Z + nv[2] * 4);
  s += Ln(`M${n(g0[0])} ${n(g0[1])}L${n(g1[0])} ${n(g1[1])}`, col, Math.max(1, c.sx(4, Z)), ' stroke-linecap="round"');
  // Blätter
  let d = '';
  for (let k = 0; k < 3; k++) {
    const a = ((ang + k * 120) * Math.PI) / 180;
    const pt = (rr, off) => { const ca = Math.cos(a), sa = Math.sin(a), co = Math.cos(a + Math.PI / 2), so = Math.sin(a + Math.PI / 2); return c.p(hc[0] + side[0] * (ca * rr + co * off), hc[1] + sa * rr + so * off, hc[2] + side[2] * (ca * rr + co * off)); };
    const q = [pt(1.5, -1.6), pt(bl * 0.25, -1.8), pt(bl, -0.3), pt(bl, 0.2), pt(bl * 0.3, 1.2), pt(1.5, 1.4)];
    d += dq(q);
  }
  s += P(d, col);
  if (L >= 2) s += P(d, 'none', ` stroke="${sh}" stroke-width="0.5"`);
  const hp = c.p(...hc);
  s += C(hp[0], hp[1], Math.max(0.8, c.sx(2.2, Z)), L >= 2 ? lighten(col, 0.2) : col);
  return s;
}

/* ---------- Solarfeld ---------- */
function solar(c, x0, x1, z0, z1) {
  const L = c.L;
  let s = '';
  // Wiese unter den Modulen
  s += P(dq([c.p(x0 - 4, 0, z0 - 4), c.p(x1 + 4, 0, z0 - 4), c.p(x1 + 4, 0, z1), c.p(x0 - 4, 0, z1)]), c.air('#7d9a58', (z0 + z1) / 2));
  const rows = [];
  for (let z = z1 - 9; z >= z0; z -= 9) rows.push(z);
  for (const z of rows) {
    const zz = z;
    // Modulreihe: Unterkante 0,8 m, Oberkante 2,9 m hinten, zur Sonne geneigt
    const a0 = c.p(x0, 0.8, zz), a1 = c.p(x1, 0.8, zz), b1 = c.p(x1, 2.9, zz + 2.6), b0 = c.p(x0, 2.9, zz + 2.6);
    const cc = c.air('#2c4a78', zz, 0.8), hi = c.air('#7fa6d4', zz, 0.8);
    s += P(dq([a0, a1, b1, b0]), L >= 2 ? c.lgu([[0, cc], [1, hi]], 0, a0[1], 0, b0[1]) : cc);
    // Gestell
    const leg = c.p(x0, 0, zz);
    if (Math.abs(a0[1] - b0[1]) > 1.2) {
      let legs = '';
      for (let x = x0; x <= x1; x += 12) { const p0 = c.p(x, 0, zz + 1.8), p1 = c.p(x, 2.6, zz + 1.8); legs += `M${n(p0[0])} ${n(p0[1])}V${n(p1[1])}`; c.foot('Solargestell', x, 0, zz + 1.8); }
      s += Ln(legs, c.air('#5a6068', zz), 0.7);
    }
    if (L >= 2) s += Ln(`M${n(a0[0])} ${n(a0[1])}L${n(a1[0])} ${n(a1[1])}`, c.air('#c8d4e0', zz), 0.6);
    if (L >= 3 && Math.abs(a0[1] - b0[1]) > 3) {
      // Zellraster und Himmelsglanz
      let g = '';
      for (let x = x0 + 2; x < x1; x += L >= 4 ? 1.1 : 2.2) { const p = c.p(x, 0.8, zz), q = c.p(x, 2.9, zz + 2.6); g += `M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`; }
      s += Ln(g, c.air('#1e3458', zz), 0.4, O(0.6));
      const m0 = c.p(x0 + 60, 2.2, zz + 1.8), m1 = c.p(x0 + 110, 2.2, zz + 1.8);
      s += Ln(`M${n(m0[0])} ${n(m0[1])}L${n(m1[0])} ${n(m1[1])}`, '#e8f2ff', 1, O(0.45));
    }
  }
  // Zaun
  if (L >= 2) { const f0 = c.p(x0 - 4, 1.8, z0 - 4), f1 = c.p(x1 + 4, 1.8, z0 - 4); s += Ln(`M${n(f0[0])} ${n(f0[1])}L${n(f1[0])} ${n(f1[1])}`, '#55605a', 0.6, O(0.7)); }
  // Wechselrichterhaus
  s += c.box(x0 - 2, x0 + 4, 0, 3, z0 - 3, z0 + 3, (nm, f, w, hh, nv) => P(f.q(0, 0, w, hh), c.air(c.shade('#d8d4c8', nv), z0)));
  c.foot('Wechselrichterhaus', x0 - 2, 0, z0 - 3);
  return s;
}

/* ---------- Chemiewerk ---------- */
function cyl(c, X, Z, rad, y0, y1, col, o = {}) {
  // senkrechter Zylinder (Tank, Kolonne, Schornstein): Mantel mit Rundungsverlauf, sichtbarer Deckel unter Augenhöhe
  const L = c.L;
  c.foot(o.name ?? 'Zylinder', X, y0, Z);
  const cx = c.p(X, y0, Z)[0], w = c.sx(rad, Z);
  const yb = c.p(X, y0, Z)[1], yt = c.p(X, y1, Z)[1];
  const ryB = Math.abs(c.p(X, y0, Z - rad)[1] - c.p(X, y0, Z + rad)[1]) / 2, ryT = Math.abs(c.p(X, y1, Z - rad)[1] - c.p(X, y1, Z + rad)[1]) / 2;
  const base = c.air(col, Z, o.airK ?? 1);
  const lit = c.air(c.shade(col, [0.7, 0, -0.7]), Z, o.airK ?? 1), dark = c.air(c.shade(col, [-0.8, 0, -0.6]), Z, o.airK ?? 1);
  const fill = L === 1 ? base : c.lg(L >= 3 ? [[0, dark], [0.35, mix(dark, lit, 0.5)], [0.72, lit], [0.84, lighten(lit, 0.25)], [1, mix(lit, dark, 0.3)]] : [[0, dark], [0.7, lit], [1, mix(lit, dark, 0.2)]], 0, 0, 1, 0);
  let s = '';
  const topBelowEye = y1 < c.camY;
  s += `<path d="M${n(cx - w)} ${n(yt)}V${n(yb)}A${n(w)} ${n(ryB)} 0 0 0 ${n(cx + w)} ${n(yb)}V${n(yt)}${topBelowEye ? `A${n(w)} ${n(ryT)} 0 0 1 ${n(cx - w)} ${n(yt)}` : `A${n(w)} ${n(ryT)} 0 0 0 ${n(cx - w)} ${n(yt)}`}z" fill="${fill}"/>`;
  if (L === 1) s += R(cx + w * 0.25, yt, w * 0.45, yb - yt, lighten(base, 0.18), O(0.6));
  if (topBelowEye) s += E(cx, yt, w, ryT, c.air(c.shade(col, [0, 1, 0]), Z, o.airK ?? 1));
  if (o.bands) {
    // Ringe (Schornstein rot-weiß, Kolonnen-Bühnen)
    for (const [b0, b1, bc] of o.bands) {
      const ya = c.p(X, b0, Z)[1], yb2 = c.p(X, b1, Z)[1];
      s += `<path d="M${n(cx - w)} ${n(yb2)}V${n(ya)}A${n(w)} ${n(ryB)} 0 0 0 ${n(cx + w)} ${n(ya)}V${n(yb2)}A${n(w)} ${n(ryB)} 0 0 1 ${n(cx - w)} ${n(yb2)}z" fill="${L === 1 ? c.air(bc, Z) : c.lg([[0, darken(c.air(bc, Z), 0.25)], [0.72, c.air(bc, Z)], [1, darken(c.air(bc, Z), 0.1)]], 0, 0, 1, 0)}"/>`;
    }
  }
  if (o.rings && L >= 2) {
    let d = '';
    for (const y of o.rings) { const yy = c.p(X, y, Z)[1]; d += `M${n(cx - w)} ${n(yy)}A${n(w)} ${n(ryB)} 0 0 0 ${n(cx + w)} ${n(yy)}`; }
    s += Ln(d, darken(dark, 0.15), Math.max(0.5, w * 0.06), O(0.7));
  }
  if (L >= 3) s += Ln(`M${n(cx + w * 0.92)} ${n(yt + 1)}V${n(yb)}`, '#fff6dc', Math.max(0.6, w * 0.06), O(0.6));
  if (L >= 2) s += E(cx - w * 0.6, yb, w * 1.6, Math.max(1, ryB * 0.5), '#1e2a18', O(0.25) + ` filter="${c.blur(1.2)}"`);
  return s;
}
function plume(c, x, y, size, r, col = '#f4f2ee') {
  // Rauchfahne vom Schornstein, zieht mit dem Wind nach rechts und steigt, wird breiter und blasser
  const L = c.L;
  const k = L === 1 ? 6 : L === 2 ? 9 : 14;
  let s = '';
  const dx = 1, dy = -0.32;
  const puffs = [];
  for (let i = 0; i < k; i++) {
    const t = i / (k - 1);
    const d = size * (0.2 + t * 6.5);
    puffs.push([x + dx * d + r.range(-3, 3), y + dy * d - size * 0.25 * Math.sqrt(t) + r.range(-2, 2), size * (0.35 + t * 1.25), 1 - t * 0.75]);
  }
  const sh = darken(col, 0.18);
  if (L === 1) return puffs.map(([px, py, pr, a]) => C(px, py, pr, col, O(a * 0.95))).join('');
  if (L === 2) return puffs.map(([px, py, pr, a]) => C(px, py, pr, c.rg([[0, col], [0.7, col], [1, sh]], 0.4, 0.35, 0.65), O(a * 0.9))).join('');
  const f = L >= 4 ? c.filter('smoke4', '<feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="3" seed="12" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="16" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="1.4"/>') : c.blur(1.6);
  let body = '';
  for (const [px, py, pr, a] of puffs) body += `<g opacity="${n(a * 100) / 100}">${P(bumpy(px, py, pr, 9, r, 0.14), sh)}${P(bumpy(px + pr * 0.16, py - pr * 0.2, pr * 0.78, 8, r, 0.12), col)}${L >= 4 ? C(px + pr * 0.35, py - pr * 0.35, pr * 0.35, '#ffffff', O(0.6)) : ''}</g>`;
  s += G(body, `filter="${f}"`);
  return s;
}
function plant(c, r) {
  const L = c.L;
  let s = '';
  const items = [];
  // Werksgelände (Beton) als Bodenfläche
  s += P(dq([c.p(-240, 0, 132), c.p(40, 0, 132), c.p(40, 0, 340), c.p(-240, 0, 340)]), c.air('#b0aa9c', 220));
  if (L >= 2) {
    // Werksstraße und Fugen
    s += P(dq([c.p(-240, 0, 140), c.p(40, 0, 140), c.p(40, 0, 146), c.p(-240, 0, 146)]), c.air('#7a7a78', 140));
  }
  // Hallen und Prozessbauten
  const blds = [[-225, -165, 0, 30, 262, 300, '#c9c2b4'], [-150, -116, 0, 36, 192, 214, '#d8d2c6'], [-60, -22, 0, 22, 212, 250, '#b8b4aa'], [-112, -84, 0, 16, 152, 172, '#cfc4ae'], [-2, 26, 0, 15, 160, 188, '#c4beb0']];
  for (const b of blds) items.push({ z: b[4], s: () => building(c, ...b) });
  // Tanks, Kugelbehälter, Kolonnen, Schornsteine
  for (const [x, z] of [[-205, 186], [-184, 190], [-200, 222]]) items.push({ z, s: () => cyl(c, x, z, 11, 0, 19, '#e2e2de', { name: 'Tank', rings: [6, 12] }) });
  for (const [x, z] of [[-96, 200], [-74, 200]]) items.push({ z, s: () => sphere(c, x, z, 10) });
  for (const [x, z, h] of [[-136, 240, 78], [-124, 252, 62], [-40, 192, 54]]) items.push({ z, s: () => cyl(c, x, z, 3.2, 0, h, '#d8dcd8', { name: 'Kolonne', rings: [h * 0.25, h * 0.5, h * 0.75], bands: [[h - 2, h, '#9aa0a4']] }) + (L >= 2 ? platforms(c, x, z, h) : '') });
  const chim = [[-172, 300, 140], [-82, 320, 112]];
  for (const [x, z, h] of chim) items.push({ z, s: () => cyl(c, x, z, 5, 0, h, '#e8e6e0', { name: 'Schornstein', bands: [[h - 10, h - 5, '#c0392b'], [h - 20, h - 15, '#c0392b'], [h - 5, h, '#3a3a3a']] }) });
  // Fackel
  items.push({ z: 330, s: () => flare(c, 16, 330, 90) });
  items.sort((a, b) => b.z - a.z);
  for (const it of items) s += it.s();
  // Rohrbrücke mit Stützen quer über das Gelände
  s += pipeRack(c, -222, 30, 176, 7);
  if (L >= 2) s += pipeRack(c, -160, -24, 232, 9);
  // Rauchfahnen (nach dem Werk, damit sie davor liegen)
  const pr = r.fork('rauch');
  for (const [x, z, h] of chim) { const p = c.p(x, h, z); s += plume(c, p[0], p[1], c.sx(6, z), pr.fork(`r${x}`)); }
  return L >= 3 ? texture(c, s, 0.1, 0.08, L >= 4 ? 0.12 : 0) : s;
}
function building(c, x0, x1, y0, y1, z0, z1, col) {
  const L = c.L;
  c.foot('Werkshalle', x0, y0, z0); c.foot('Werkshalle', x1, y0, z0);
  const zm = (z0 + z1) / 2;
  return c.box(x0, x1, y0, y1, z0, z1, (nm, f, w, hh, nv) => {
    const cc = c.air(c.shade(col, nv), zm);
    let s = P(f.q(0, 0, w, hh), cc);
    if (nm === 'top') {
      if (L >= 2) { let d = ''; for (let u = 4; u < w; u += 6) d += f.q(u, hh * 0.2, u + 2.5, hh * 0.8); s += P(d, darken(cc, 0.12)); }
      return s;
    }
    if (L >= 2) {
      // Fensterbänder, Rolltore
      let d = '';
      for (let y = 4; y < hh - 2; y += 6) d += f.q(1, y, w - 1, y + 1.6);
      s += P(d, c.air('#4a5868', zm), O(0.8));
      if (nm === 'front') s += P(f.q(w * 0.2, 0, w * 0.2 + 5, 5), c.air('#7a7a74', zm));
    }
    if (L >= 2) s += P(f.q(0, hh - 0.6, w, hh), lighten(cc, 0.15));
    return s;
  });
}
function sphere(c, X, Z, rad) {
  const L = c.L;
  const cy = rad + 4;
  c.foot('Kugelbehälter', X, 0, Z);
  const p = c.p(X, cy, Z), w = c.sx(rad, Z);
  const col = c.air('#ececea', Z);
  let s = '';
  // Stützbeine bis auf den Boden
  let legs = '';
  for (const dx of [-0.8, -0.3, 0.3, 0.8]) { const a = c.p(X + dx * rad, cy - rad * 0.3, Z), b = c.p(X + dx * rad, 0, Z); legs += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  s += Ln(legs, c.air('#7a7e82', Z), Math.max(0.8, c.sx(0.7, Z)));
  s += E(p[0] - w * 0.4, c.gy(Z), w * 1.4, w * 0.15, '#1e2a18', O(0.25));
  s += C(p[0], p[1], w, L === 1 ? col : c.rg([[0, '#ffffff'], [0.45, col], [1, c.air('#9aa0a6', Z)]], 0.68, 0.32, 0.75));
  if (L === 1) s += C(p[0] + w * 0.3, p[1] - w * 0.3, w * 0.35, '#ffffff', O(0.5));
  if (L >= 2) s += Ln(`M${n(p[0] - w)} ${n(p[1])}A${n(w)} ${n(w * 0.25)} 0 0 0 ${n(p[0] + w)} ${n(p[1])}`, c.air('#a0a4a8', Z), 0.7);
  if (L >= 3) s += C(p[0] + w * 0.4, p[1] - w * 0.4, w * 0.12, '#ffffff', O(0.8));
  return s;
}
function platforms(c, X, Z, h) {
  // Bühnen mit Geländer an der Kolonne, Leiter
  const w = c.sx(5, Z);
  let d = '';
  for (const y of [h * 0.3, h * 0.55, h * 0.8]) { const p = c.p(X, y, Z), q = c.p(X, y + 1.1, Z); d += `M${n(p[0] - w)} ${n(p[1])}h${n(w * 2)}M${n(q[0] - w)} ${n(q[1])}h${n(w * 2)}`; }
  const a = c.p(X + 3.4, 0, Z), b = c.p(X + 3.4, h * 0.85, Z);
  d += `M${n(a[0])} ${n(a[1])}V${n(b[1])}`;
  return Ln(d, c.air('#5a5e62', Z), 0.7);
}
function flare(c, X, Z, h) {
  const L = c.L;
  c.foot('Fackel', X, 0, Z);
  const a = c.p(X, 0, Z), b = c.p(X, h, Z), w = Math.max(0.8, c.sx(1.2, Z));
  let s = R(a[0] - w / 2, b[1], w, a[1] - b[1], c.air('#8a8e92', Z));
  // Abspannseile
  for (const dx of [-20, 20]) { const g = c.p(X + dx, 0, Z), t = c.p(X, h * 0.8, Z); s += Ln(`M${n(g[0])} ${n(g[1])}L${n(t[0])} ${n(t[1])}`, c.air('#8a8e92', Z), 0.5, O(0.7)); }
  // Flamme, zum Wind geneigt
  const fl = c.sx(5, Z);
  s += P(`M${n(b[0] - fl * 0.3)} ${n(b[1])}Q${n(b[0] + fl * 0.4)} ${n(b[1] - fl * 1.2)} ${n(b[0] + fl * 1.1)} ${n(b[1] - fl * 1.6)}Q${n(b[0] + fl * 0.5)} ${n(b[1] - fl * 0.6)} ${n(b[0] + fl * 0.3)} ${n(b[1])}z`, L >= 2 ? c.lg([[0, '#fff2a0'], [1, '#ff7a2a']], 0, 1, 1, 0) : '#ff9a3a');
  return s;
}
function pipeRack(c, x0, x1, z, y) {
  // Rohrbrücke: drei Rohre auf Jochen, jedes Joch mit zwei Stützen bis zum Boden
  const L = c.L;
  let s = '';
  let posts = '';
  for (let x = x0; x <= x1; x += 12) {
    const a = c.p(x, 0, z), b = c.p(x, y + 0.5, z);
    posts += `M${n(a[0])} ${n(a[1])}V${n(b[1])}`;
    c.foot('Rohrbrückenstütze', x, 0, z);
  }
  s += Ln(posts, c.air('#6a6e72', z), Math.max(0.8, c.sx(0.6, z)));
  const cols = ['#c8c6c0', '#9aa8b4', '#c9a24a'];
  for (let i = 0; i < 3; i++) {
    const yy = y + 0.6 + i * 0.9, a = c.p(x0, yy, z), b = c.p(x1, yy, z);
    s += Ln(`M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`, c.air(cols[i], z), Math.max(0.8, c.sx(0.7, z)));
    if (L >= 3) s += Ln(`M${n(a[0])} ${n(a[1] - c.sx(0.25, z))}L${n(b[0])} ${n(b[1] - c.sx(0.25, z))}`, '#ffffff', 0.4, O(0.6));
  }
  return s;
}

/* ---------- Stromtrasse ---------- */
function powerline(c, pyl) {
  const L = c.L;
  let s = '';
  const H = 42, arms = [[-9, 36], [9, 36], [-7, 28], [7, 28]];
  for (const [x, z] of pyl.slice().reverse()) s += pylon(c, x, z, H);
  // Leiterseile als Kettenlinie zwischen den Masten (Durchhang 4 % der Spannweite)
  let d = '';
  // Trasse läuft hinter der Kamera weiter: gedachter Mast vor dem Bildrand
  const all = [[pyl[0][0] - (pyl[1][0] - pyl[0][0]) * 0.65, pyl[0][1] - (pyl[1][1] - pyl[0][1]) * 0.65], ...pyl];
  for (let i = 0; i < all.length - 1; i++) {
    const [xa, za] = all[i], [xb, zb] = all[i + 1];
    const span = Math.hypot(xb - xa, zb - za), sag = span * 0.04;
    for (const [ax, ay] of arms) {
      let seg = '';
      for (let k = 0; k <= 16; k++) {
        const t = k / 16;
        const X = xa + ax + (xb - xa) * t, Z = za + (zb - za) * t;
        const Y = ay - sag * 4 * t * (1 - t) - sag * 0.15 * (Math.cosh((t - 0.5) * 2) - 1);
        const p = c.p(X, Y, Z);
        seg += `${k ? 'L' : 'M'}${n(p[0])} ${n(p[1])}`;
      }
      d += seg;
    }
  }
  s += Ln(d, '#3a4048', L >= 2 ? 0.8 : 0.9, O(0.8));
  return s;
}
function pylon(c, X, Z, h) {
  const L = c.L;
  c.foot('Strommast', X, 0, Z);
  const col = c.air('#5a626a', Z);
  const pt = (x, y) => c.p(X + x, y, Z);
  const b0 = pt(-4, 0), b1 = pt(4, 0), t0 = pt(-1, h), t1 = pt(1, h);
  let d = `M${n(b0[0])} ${n(b0[1])}L${n(t0[0])} ${n(t0[1])}M${n(b1[0])} ${n(b1[1])}L${n(t1[0])} ${n(t1[1])}`;
  for (const [ax, ay] of [[9, 36], [7, 28]]) { const a = pt(-ax, ay), b = pt(ax, ay); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
  if (L >= 2) {
    // Fachwerk-Diagonalen
    for (let y = 0; y < h - 4; y += 5) { const wA = 4 - (3 * y) / h, wB = 4 - (3 * (y + 5)) / h; const a = pt(-wA, y), b = pt(wB, y + 5), e = pt(wA, y), f = pt(-wB, y + 5); d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}M${n(e[0])} ${n(e[1])}L${n(f[0])} ${n(f[1])}`; }
  }
  const tp = pt(0, h + 4);
  d += `M${n(t0[0])} ${n(t0[1])}L${n(tp[0])} ${n(tp[1])}L${n(t1[0])} ${n(t1[1])}`;
  let s = Ln(d, col, Math.max(0.6, c.sx(0.5, Z)));
  s += E((b0[0] + b1[0]) / 2 - c.sx(6, Z), b0[1], c.sx(8, Z), c.sx(1.5, Z), '#1e2a18', O(0.25));
  return s;
}

/* ---------- Felder im Vordergrund ---------- */
function fields(c, r) {
  const L = c.L, { W, H } = c;
  let s = '';
  // Parzellen in Fluchtperspektive: Grenzen entlang der Tiefe (x = konst.) und quer (z = konst.)
  const zA = 34, zB = 132;
  const xs = [-300, -95, -36, 14, 70, 300];
  const zs = [zA, 58, 92, zB];
  const cols = ['#d9c14a', '#9db25a', '#8a6a48', '#6f9a48', '#c8b06a', '#7fa252'];
  let k = 0;
  for (let j = zs.length - 2; j >= 0; j--) for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i], x1 = xs[i + 1], z0 = zs[j], z1 = zs[j + 1];
    // Solarfeld und Werk liegen dahinter: Parzellen nur bis zB
    const col = cols[(i * 2 + j * 3 + k) % cols.length];
    const zm = (z0 + z1) / 2;
    const q = dq([c.p(x0, 0, z0), c.p(x1, 0, z0), c.p(x1, 0, z1), c.p(x0, 0, z1)]);
    s += P(q, L >= 2 ? c.lgu([[0, c.air(col, z1)], [1, darken(col, 0.06)]], 0, c.gy(z1), 0, c.gy(z0)) : c.air(col, zm));
    // Ackerfurchen in Fahrtrichtung (laufen zum Fluchtpunkt)
    if (L >= 2) {
      let fu = '';
      const step = col === '#8a6a48' ? 1.2 : 2.4;
      for (let x = x0 + step; x < x1; x += step * (L >= 4 ? 1 : 2)) { const a = c.p(x, 0, z0), b = c.p(x, 0, z1); fu += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`; }
      s += Ln(fu, darken(col, 0.18), 0.6, O(0.45));
    }
    k++;
  }
  // Feldweg zum Werk
  s += P(dq([c.p(-6, 0, 30), c.p(-1, 0, 30), c.p(-1, 0, 136), c.p(-6, 0, 136)]), '#c9b590');
  if (L >= 2) s += P(dq([c.p(-4.2, 0, 30), c.p(-2.8, 0, 30), c.p(-2.8, 0, 136), c.p(-4.2, 0, 136)]), '#93a35e', O(0.8));
  // Hecken und Baumreihen an den Feldgrenzen (z = 140 und 225)
  const trees = [];
  for (const z of [128, 92]) for (let x = -300; x < 300; x += r.range(7, 14)) if (r.chance(z === 92 ? 0.3 : 0.5) && Math.abs(x + 3) > 6 && !(z === 128 && x > -260 && x < 30)) trees.push([x, z + r.range(-1, 1)]);
  trees.sort((a, b) => b[1] - a[1]);
  for (const [x, z] of trees) {
    c.foot('Baum', x, 0, z);
    const p = c.p(x, 0, z);
    if (p[0] < -40 || p[0] > W + 40) continue;
    s += tree(c, p[0], p[1], c.sx(r.range(9, 14), z), { leaf: c.air(r.pick(['#4f7a3c', '#5e8a42', '#3f6a38']), z, 0.8), r, lit: 1, trunk: c.air('#5a4a3a', z), rim: '#fff6d0', shadow: true });
  }
  // Mohn und Gräser am unteren Rand
  if (L >= 2) {
    let gr = '', fl = '';
    for (let i = 0; i < (L >= 4 ? 260 : L >= 3 ? 150 : 70); i++) {
      const x = r.range(0, W), y = H - r.range(0, 30), h = r.range(10, 34) * (L >= 4 ? 1.8 : 1);
      gr += `M${n(x)} ${n(y)}q${n(r.range(-4, 4))} ${n(-h / 2)} ${n(r.range(-6, 8))} ${n(-h)}`;
      if (r.chance(0.12)) fl += circ(x + r.range(-4, 6), y - h, r.range(2, 3.4));
    }
    const fg = Ln(gr, '#5a7a3a', L >= 4 ? 2 : 1.1, O(0.8)) + P(fl, '#d8402a');
    s += L >= 4 ? G(fg, `filter="${c.blur(2.2)}"`) : fg;
  }
  return s;
}

function post(c) {
  const L = c.L, { W, H } = c;
  let s = '';
  if (L >= 2) s += R(0, c.hz - 60, W, 80, c.lgu([[0, c.haze, 0], [0.75, c.haze, 0.35], [1, c.haze, 0]], 0, c.hz - 60, 0, c.hz + 20));
  if (L >= 3) {
    // Sonne von rechts: warmer Schein, Wolkenschatten über den Feldern, Struktur
    s += R(0, 0, W, H, c.rgu([[0, '#fff2c8', L >= 4 ? 0.3 : 0.24], [1, '#fff2c8', 0]], W + 80, -40, 700, 0.8), ' style="mix-blend-mode:screen"');
    // Wolkenschatten auf Feldern und Ebene (unter den Wolken, von der Sonne weg versetzt)
    for (const [x, y, w, h] of L >= 4 ? [[380, 650, 360, 50], [900, 560, 260, 26], [150, 520, 220, 18], [700, 478, 300, 10]] : [[380, 650, 360, 50]]) s += E(x, y, w, h, '#1e3a5a', O(0.14) + ` filter="${c.blur(L >= 4 ? 22 : 30)}"`);
    s += grade(c, '#ffe08a', '#30508a', 1, L >= 4 ? 1 : 0.8);
    s += paper(c, 0.12);
    s += vignette(c, '#1e2a3a', 0.25);
    s += grain(c, L >= 4 ? 0.1 : 0.14);
  }
  return s;
}
