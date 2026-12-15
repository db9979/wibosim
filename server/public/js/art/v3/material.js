// Stufe 3: gemeinsame Materialbibliothek (Asphalt, Beton, Ziegel, Putz, Pflaster, Glas, Gras, Wasser, Metall, Holz).
// Ein Material ist eine Grundfarbe (mat) plus eine Oberflächenstruktur als SVG-Muster: eine Kachel in Metern (einmal je
// Szene, deterministisch aus dem Szenen-Seed), die nur aus Schwarz und Weiß mit geringer Deckkraft besteht und deshalb
// über jede beleuchtete Grundfarbe gelegt werden kann. Größenstufen und Bodenbänder verweisen mit href auf dieselbe
// Kachel (wenige Byte je Stufe). Keine Rauschfilter, kein feComposite: rastert schnell im Browser und in resvg (E-Ink).
// Wetter und Tageszeit: nass dunkler und glänzend (Himmel und Lichter spiegeln sich), Schnee deckt waagerechte Flächen
// (Fahrspuren bleiben dunkel), nachts ist die Struktur gedämpft.
import { mix, lighten, darken } from '../color.js';
import { n, P, R, O, Ln, clamp, dq } from './kit.js';

/** Grundfarben (Tageslicht, trocken, unbeleuchtet) */
export const MAT = {
  asphalt: '#55585e', beton: '#aaa79f', ziegel: '#9a4a3a', putz: '#e2d4ba', pflaster: '#b4b0a8', glas: '#5f7f9c',
  gras: '#6f9a4e', wasser: '#2f5470', metall: '#a9b1ba', holz: '#8a6440', stein: '#8a8e90',
};

/**
 * Grundfarbe eines Materials nach Wetter: nass dunkler und satter (Asphalt fast schwarz), Schnee auf waagerechten
 * Flächen (o.up). col ersetzt die Grundfarbe aus MAT (Motive mit eigener Farbe).
 */
export function mat(c, name, o = {}) {
  const T = c.T, col = o.col ?? MAT[name] ?? '#888888';
  if (o.up && T.snow && name !== 'wasser') return name === 'asphalt' ? '#c8ced6' : '#e8edf2';
  if (T.wet && o.up) return name === 'asphalt' ? '#34383f' : name === 'gras' ? darken(col, 0.12) : darken(col, 0.22);
  return col;
}

// ------------------------------------------------------------------------------------------------ Kacheln
const f1 = (v) => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
const rq = (x, y, w, h) => `M${f1(x)} ${f1(y)}h${f1(w)}v${f1(h)}h${f1(-w)}z`;
// Sparsame Bausteine: Körner als Punkte (Strich der Länge 0,1 mit runden Enden), Flecken als Kapseln (kurzer, dicker
// Strich mit runden Enden). Ein Pfad je Ton und Stärke; das kostet ein Fünftel des Textes von Ellipsen.
const dots = (r, k, w, h) => { let d = ''; for (let i = 0; i < k; i++) d += `M${Math.round(r.range(0, w))} ${Math.round(r.range(0, h))}h.1`; return d; };
const caps = (r, k, w, h, l0, l1) => { let d = ''; for (let i = 0; i < k; i++) d += `M${Math.round(r.range(0, w))} ${Math.round(r.range(0, h))}h${Math.round(r.range(l0, l1))}`; return d; };
const st = (d, col, a, sw, ex = '') => (d ? `<path d="${d}" stroke="${col}" stroke-opacity="${a}" stroke-width="${sw}" stroke-linecap="round"${ex}/>` : '');
/** Kacheln: Größe (Einheiten), Einheiten je Meter, kleinstes Merkmal (m) und Inhalt aus dem Zufall der Szene */
const TILE = {
  // Asphalt: Splitt (helle und dunkle Körner), ausgebesserte Flicken mit Kante, Risse, glatt gefahrene Stellen
  asphalt: { w: 60, h: 60, u: 10, fs: 0.06, make(r) {
    let fl = '', cr = '';
    for (let i = 0; i < 2; i++) fl += rq(Math.round(r.range(0, 46)), Math.round(r.range(0, 50)), Math.round(r.range(7, 14)), Math.round(r.range(4, 9)));
    for (let i = 0; i < 3; i++) {
      let x = r.range(0, 60), y = r.range(0, 60), d = `M${Math.round(x)} ${Math.round(y)}`;
      const a = r.range(0, Math.PI * 2);
      for (let j = 0; j < 5; j++) { x += Math.cos(a + r.range(-0.9, 0.9)) * r.range(1.5, 4); y += Math.sin(a + r.range(-0.9, 0.9)) * r.range(1.5, 4); d += `L${f1(x)} ${f1(y)}`; }
      cr += d;
    }
    return `<path d="${fl}" fill="#000" fill-opacity=".12" stroke="#000" stroke-opacity=".2" stroke-width=".35"/>`
      + st(cr, '#000', 0.4, 0.3, ' fill="none" stroke-linejoin="round"') + st(dots(r, 26, 60, 60), '#000', 0.3, 0.5) + st(dots(r, 20, 60, 60), '#fff', 0.22, 0.45);
  } },
  // Beton (Boden: Kai, Hof, Rampe): weiche Flecken, Ölflecken, feine Risse, Körnung
  beton: { w: 80, h: 80, u: 10, fs: 0.08, make(r) {
    let cr = '';
    for (let i = 0; i < 2; i++) { let x = r.range(0, 80), y = r.range(0, 80); cr += `M${Math.round(x)} ${Math.round(y)}`; for (let j = 0; j < 5; j++) { x += r.range(-4, 4); y += r.range(1, 4); cr += `L${f1(x)} ${f1(y)}`; } }
    return st(caps(r, 3, 80, 80, 1, 3), '#000', 0.07, 2.5) + st(dots(r, 20, 80, 80), '#000', 0.22, 0.4) + st(dots(r, 10, 80, 80), '#fff', 0.2, 0.4) + st(cr, '#000', 0.3, 0.3, ' fill="none"');
  } },
  // Pflaster bzw. Plattenbelag: Kaugummiflecken, Körnung, ausgetretene helle Stellen
  pflaster: { w: 50, h: 50, u: 10, fs: 0.06, make(r) {
    return st(dots(r, 20, 50, 50), '#000', 0.18, 0.3) + st(dots(r, 9, 50, 50), '#000', 0.28, 0.45) + st(dots(r, 8, 50, 50), '#fff', 0.2, 0.35);
  } },
  // Putz: leichte Fleckigkeit in zwei Größen, feiner Sand
  putz: { w: 70, h: 70, u: 10, fs: 0.3, make(r) {
    return st(caps(r, 8, 70, 70, 4, 16), '#000', 0.045, 8) + st(caps(r, 6, 70, 70, 4, 16), '#fff', 0.05, 9) + st(dots(r, 10, 70, 70), '#000', 0.12, 0.3);
  } },
  // Ziegel (cm): Läuferverband 25 × 8 cm mit hellen Fugen, Steine in drei Brenntönen
  ziegel: { w: 150, h: 48, u: 100, fs: 0.07, make(r) {
    const t = ['', '', ''];
    let vj = '';
    for (let j = 0; j < 6; j++) for (let i = 0; i < 7; i++) {
      const x = i * 25 - (j % 2 ? 12.5 : 0);
      if (x >= 150) continue;
      const v = r();
      // Stein als dicker Strich (7 cm hoch) von x0 bis x1
      if (v < 0.62) { const k = v < 0.22 ? 0 : v < 0.44 ? 1 : 2, x0 = Math.max(0, x), x1 = Math.min(150, x + 24); t[k] += `M${f1(x0)} ${j * 8 + 3.5}H${f1(x1)}`; }
      if (x > 0) vj += `M${f1(x - 0.5)} ${j * 8}v7`;
    }
    let hj = '';
    for (let j = 0; j < 6; j++) hj += `M0 ${j * 8 + 7.5}h150`;
    const tone = (d, col, a) => (d ? `<path d="${d}" stroke="${col}" stroke-opacity="${a}"/>` : '');
    return `<g stroke-width="7">${tone(t[0], '#000', 0.16)}${tone(t[1], '#fff', 0.1)}${tone(t[2], '#3a1408', 0.2)}</g>`
      + `<path d="${hj}${vj}" stroke="#e8dccb" stroke-opacity=".5"/>`;
  } },
  // Sichtbeton (Wand): Schalungsfugen 2,5 × 1,25 m, Ankerlöcher, Tafeln in leicht verschiedenen Tönen, Wasserfahnen
  sichtbeton: { w: 50, h: 25, u: 10, fs: 0.12, make(r) {
    let lt = '', dk = '', holes = '', wf = '';
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const v = r(); if (v < 0.35) dk += rq(i * 25, j * 12.5, 25, 12.5); else if (v > 0.65) lt += rq(i * 25, j * 12.5, 25, 12.5); }
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) for (const [a, b] of [[4, 3], [12.5, 3], [21, 3], [4, 9.5], [12.5, 9.5], [21, 9.5]]) holes += `M${f1(i * 25 + a)} ${f1(j * 12.5 + b)}h.1`;
    for (let i = 0; i < 3; i++) { const x = Math.round(r.range(1, 48)), y = Math.round(r.range(0, 10)); wf += `M${x} ${y}v${Math.round(r.range(5, 12))}`; }
    return `<path d="${dk}" fill="#000" fill-opacity=".05"/><path d="${lt}" fill="#fff" fill-opacity=".06"/>` + st(wf, '#000', 0.05, 1.2)
      + `<path d="M0 12.4h50M0 24.9h50M24.9 0v25M49.9 0v25" stroke="#000" stroke-opacity=".2" stroke-width=".22"/>` + st(holes, '#000', 0.3, 0.4);
  } },
  // Gras: Halme (stehen senkrecht, deshalb ohne Verkürzung), dunkle und helle, dicht wie ein Rasen
  gras: { w: 16, h: 6, u: 10, fs: 0.05, make(r) {
    let dk = '', lt = '';
    for (let i = 0; i < 34; i++) {
      const x = r.range(0, 16), y = r.range(1.2, 6), h = r.range(0.5, 1.3), dx = r.range(-0.4, 0.4);
      const seg = `M${f1(x)} ${f1(y)}l${f1(dx)} ${f1(-h)}`;
      if (r.chance(0.55)) dk += seg; else lt += seg;
    }
    return st(dk, '#000', 0.14, 0.16) + st(lt, '#fff', 0.1, 0.14);
  } },
  // Wasser: kleine Wellen mit hellem Kamm (Himmel) und dunklem Tal, gegeneinander versetzt
  wasser: { w: 72, h: 24, u: 10, fs: 0.35, make(r) {
    let hi = '', lo = '';
    for (let i = 0; i < 26; i++) {
      const x = r.range(-4, 72), y = r.range(0.5, 24), w = r.range(2, 8), a = r.range(0.5, 1.2);
      hi += `M${f1(x)} ${f1(y)}q${f1(w / 2)} ${f1(-a)} ${f1(w)} 0`;
      if (r.chance(0.7)) lo += `M${f1(x + w * 0.25)} ${f1(y + a * 0.8)}q${f1(w * 0.3)} ${f1(a * 0.6)} ${f1(w * 0.6)} 0`;
    }
    return `<g fill="none">${st(lo, '#000', 0.2, 0.4)}${st(hi, '#fff', 0.24, 0.3)}</g>`;
  } },
  // Holz: Maserung (lange feine Streifen)
  holz: { w: 30, h: 60, u: 10, fs: 0.04, make(r) {
    let dk = '', lt = '';
    for (let i = 0; i < 20; i++) { const x = r.range(0, 30), y = Math.round(r.range(0, 60)); const seg = `M${f1(x)} ${y}v${Math.round(r.range(6, 22))}`; if (r.chance(0.5)) dk += seg; else lt += seg; }
    return st(dk, '#000', 0.14, 0.2) + st(lt, '#fff', 0.08, 0.25);
  } },
  // Steinboden (innen) bzw. Naturstein: Wolken im Stein, Körnung
  stein: { w: 40, h: 40, u: 10, fs: 0.06, make(r) {
    return st(caps(r, 6, 40, 40, 2, 7), '#000', 0.06, 3) + st(caps(r, 5, 40, 40, 2, 8), '#fff', 0.06, 3) + st(dots(r, 14, 40, 40), '#000', 0.2, 0.25);
  } },
  // Schnee auf dem Boden: weiche Verwehungen, Trittspuren
  schnee: { w: 60, h: 60, u: 10, fs: 0.15, make(r) {
    let tr = '';
    for (let i = 0; i < 14; i++) { const x = Math.round(r.range(0, 58)), y = Math.round(r.range(0, 58)); tr += `M${x} ${y}v2M${x + 2} ${y + 3}v2`; }
    return st(caps(r, 7, 60, 60, 6, 16), '#4a5a78', 0.06, 4) + st(tr, '#4a5a78', 0.13, 1);
  } },
};

/** Kachel einmal je Szene und Material (Kennung über c.def) */
function base(c, name) {
  const t = TILE[name];
  return c.def(`mt${name}`, (id) => `<pattern id="${id}" width="${t.w}" height="${t.h}" patternUnits="userSpaceOnUse">${t.make(c.r.fork(`mat${name}`))}</pattern>`);
}
/** Stufen der Größe: 2^(1/4) (etwa 19 %), damit wenige Stufen je Szene entstehen */
const qs = (v) => { const e = Math.round(Math.log2(v) * 4) / 4; return +(2 ** e).toPrecision(3); };
/** Zahl ohne führende Null (kürzer) */
const sh = (v) => String(v).replace(/^(-?)0\./, '$1.');
/** Muster eines Materials in Bildmaßstab sx × sy (px je Meter), optional ausgerichtet an tx, ty */
function variant(c, name, sx, sy, tx = 0, ty = 0) {
  const t = TILE[name], b = base(c, name);
  const a = qs(sx / t.u), d = qs(sy / t.u), x = Math.round(tx), y = Math.round(ty);
  const tf = x || y ? `matrix(${sh(a)} 0 0 ${sh(d)} ${x} ${y})` : `scale(${sh(a)} ${sh(d)})`;
  return `url(#${c.def(`mv${name}${a},${d},${x},${y}`, (id) => `<pattern id="${id}" href="#${b}" patternTransform="${tf}"/>`)})`;
}
/** Pixel des fertigen Rasterbilds je Bildeinheit (Liste etwa 400 px breit, Großbild etwa 800–1280) */
const pxk = (c) => (c.lite ? 0.33 : 0.8);
/** Stärke der Struktur nach Licht: nachts gedämpft, bei bedecktem Himmel etwas weicher */
export const texK = (c) => (c.T.night ? 0.55 : c.T.diffuse ? 0.85 : 1);

/**
 * Struktur einer senkrechten Fläche (parallel zur Bildebene oder fast): Muster-URL oder '' (zu klein, um sichtbar zu
 * sein). Z: Tiefe der Fläche; ax, ay: Ausrichtung (Bildpunkt einer Ecke, für Fugen und Rahmen).
 */
export function tex(c, name, Z, ax = 0, ay = 0) {
  const t = TILE[name];
  if (!t || c.mirror != null) return '';
  const k = c.sx(1, Z);
  if (k * t.fs * pxk(c) < 1.1) return '';
  return variant(c, name, k, k, ax, ay);
}
/** Ist die Fläche F (w × h m) im Bild groß genug für eine Struktur? (kleine und ferne Flächen bleiben glatt) */
export const texBig = (c, F, w, h) => {
  const a = F.pt(0, 0), b = F.pt(w, h);
  return Math.abs(b[0] - a[0]) * Math.abs(b[1] - a[1]) > (c.lite ? 9000 : 4000);
};
/** Struktur über eine Fläche (Pfad d) legen, Stärke a × Tageslicht */
export function texOn(c, name, d, Z, a = 1, ax = 0, ay = 0) {
  const u = tex(c, name, Z, ax, ay), k = a * texK(c);
  return u ? P(d, u, k < 0.99 ? O(k) : '') : '';
}

/**
 * Struktur auf einem waagerechten Boden (Höhe Y) zwischen den Tiefen z0 und z1, quer über das Bild (x0…x1 in m bei
 * Tiefe 1, sonst bis zum Bildrand): in Tiefenbändern, die Kachel je Band in der Tiefe verkürzt (Fluchtperspektive).
 * o: { a (Stärke), up (Gras: Halme stehen, keine Verkürzung), ratio (Bandverhältnis), x (Mitte), half (halbe Breite in m) }
 */
export function groundTex(c, name, z0, z1, Y = 0, o = {}) {
  const t = TILE[name];
  if (!t || c.mirror != null) return '';
  const h = c.camY - Y;
  if (h <= 0.2) return '';
  const zn = Math.max(z0, 0.8 * (c.f * h) / Math.max(1, c.H - c.hz) + 0.2);
  const ratio = o.ratio ?? 1.6;
  const a = (o.a ?? 1) * texK(c);
  let s = '';
  for (let za = zn; za < z1; za *= ratio) {
    const zb = Math.min(z1, za * ratio), zm = Math.sqrt(za * zb);
    const k = c.sx(1, zm);
    // Merkmal kleiner als ein Pixel: weiter hinten nichts mehr (Fläche bleibt glatt, wie im Foto)
    if (k * t.fs * pxk(c) < 0.9) break;
    const sy = o.up ? k : k * clamp(h / zm, 0.02, 1);
    const half = (z) => o.half ?? ((c.W / 2 + 40) * z) / c.f;
    const xm = o.x ?? c.camX;
    const pts = [c.p(xm - half(za), Y, za), c.p(xm + half(za), Y, za), c.p(xm + half(zb), Y, zb), c.p(xm - half(zb), Y, zb)];
    s += P(dq(pts), variant(c, name, k, sy), a < 0.99 ? O(a) : '');
  }
  return s;
}

/**
 * Flecken auf dem Boden (Höhe Y) zwischen den Tiefen z0 und z1, in der Welt verteilt (keine Kachel, also keine
 * Wiederholung): dunkle Flecken (Schmutz, Öl, Nässe) und helle, abgetretene Stellen, weich auslaufend und in der Tiefe
 * verkürzt. k: Anzahl; xr: halbe Breite in m (sonst bis zum Bildrand); dark/light: Deckkraft.
 */
export function stains(c, r, z0, z1, Y = 0, o = {}) {
  const h = c.camY - Y;
  if (h <= 0.2 || c.mirror != null || z1 <= z0) return '';
  const k = o.k ?? 6, kk = texK(c), dk = c.rg([[0, '#1a1410', 0.16 * (o.dark ?? 1) * kk], [0.55, '#1a1410', 0.07 * (o.dark ?? 1) * kk], [1, '#1a1410', 0]]);
  const lt = o.light === 0 ? '' : c.rg([[0, '#ffffff', 0.12 * (o.light ?? 1) * kk], [0.6, '#ffffff', 0.05 * (o.light ?? 1) * kk], [1, '#ffffff', 0]]);
  let s = '';
  for (let i = 0; i < k; i++) {
    const Z = z0 * (z1 / z0) ** Math.pow(r(), 1.3), half = o.xr ?? ((c.W / 2) * Z) / c.f, X = (o.x ?? c.camX) + r.range(-half, half);
    const [x, y] = c.p(X, Y, Z), rx = c.sx(r.range(o.r0 ?? 0.8, o.r1 ?? 3.5), Z), ry = rx * clamp(h / Z, 0.04, 1) * r.range(0.6, 1.3);
    if (rx < 3 || y > c.H + ry || y < c.hz) continue;
    s += `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(rx)}" ry="${n(Math.max(0.8, ry))}" fill="${i % 3 === 2 && o.light !== 0 ? lt : dk}"/>`;
  }
  return s;
}

/** Bodenstreifen zwischen den Tiefen z0 und z1 über die ganze Bildbreite (Pfadstück) */
const band = (c, z0, z1, Y = 0) => {
  const a = (z) => ((c.W / 2 + 80) * z) / c.f;
  return dq([c.p(-a(z0) + c.camX, Y, z0), c.p(a(z0) + c.camX, Y, z0), c.p(a(z1) + c.camX, Y, z1), c.p(-a(z1) + c.camX, Y, z1)]);
};
/**
 * Fahrbahnverschleiß: je Spur (Fahrzeugvorderseite bei Tiefe zl) zwei Reifenspuren quer durchs Bild und ein dunkler
 * Ölstreifen in der Mitte. Trocken glatt gefahren (dunkler), nass stehen Wasserfilme darin (hell, Himmel), im Schnee
 * sind die Spuren dunkel freigefahren (Matsch).
 */
export function roadWear(c, z0, z1, lanes, Y = 0) {
  const T = c.T;
  let tr = '', oil = '';
  for (const zl of lanes) {
    for (const zt of [zl + 0.15, zl + 1.65]) if (zt - 0.28 > z0 && zt + 0.28 < z1) tr += band(c, zt - 0.28, zt + 0.28, Y);
    if (zl + 0.9 + 0.3 < z1) oil += band(c, zl + 0.65, zl + 1.15, Y);
  }
  if (T.snow) return P(tr, c.air('#6a717c', (z0 + z1) / 2), O(0.6)) + P(oil, '#8a929c', O(0.25));
  if (T.wet) return P(tr, c.air(lighten(T.sky[2], 0.1), (z0 + z1) / 2), O(T.night ? 0.12 : 0.2)) + P(oil, '#000', O(0.08));
  return P(tr, '#000', O(0.09 * texK(c))) + P(oil, '#000', O(0.07 * texK(c)));
}

/**
 * Nasser Boden glänzt: helle Himmelsspiegelung (zum Horizont kräftiger) und senkrechte Lichtbahnen unter Laternen,
 * Fenstern und Scheinwerfern (c.lights), wie im Foto nach Regen. Für Flächen ohne eigenes Wasser (Wasser spiegelt
 * selbst). y0…y1: Bildzeilen des Bodens.
 */
export function wetSheen(c, y0, y1, skip = () => false) {
  const T = c.T;
  if (!T.wet || c.mirror != null) return '';
  let s = '';
  const tall = Math.max(1, y1 - y0);
  for (const [x, , wy, col] of c.lights) {
    if (wy < y0 || wy > y1 || skip(x, wy)) continue;
    const len = Math.min(y1 - wy, 24 + (wy - c.hz) * 1.1), w = clamp((wy - c.hz) * 0.05, 2, 9);
    if (len < 4) continue;
    s += R(x - w / 2, wy, w, len, c.lg([[0, col, T.night ? 0.42 : 0.3], [1, col, 0]]));
  }
  return s ? `<g>${s}</g>` : '';
}

/**
 * Glasfassade wie fotografiert (Vorderseite F, w × h in m, Tiefe Z): Himmel spiegelt sich oben hell, unten das
 * Gegenüber (Häuser auf der anderen Straßenseite als dunkle, unregelmäßige Silhouette mit Fensterreihen), jede Scheibe
 * etwas anders geneigt (leicht verschiedene Helligkeit), Rahmen als Raster ausgerichtet an der Fassade.
 * o: { col (Glasfarbe), dx, dy (Raster in m), r (Zufall), front (Fläche parallel zur Bildebene) }
 */
export function glassFace(c, F, w, h, Z, o = {}) {
  const T = c.T, r = o.r;
  const p0 = F.pt(0, h), p1 = F.pt(0, 0);
  const night = T.night;
  let s = P(F.q(0, 0, w, h), c.air(mix(o.col ?? MAT.glas, T.sky[1], night ? 0.15 : 0.35), Z));
  // Himmel: oben hell (spiegelt den Himmel über der Kamera), unten dunkler
  s += P(F.q(0, 0, w, h), c.lgu([[0, lighten(T.sky[2], 0.12), night ? 0.1 : 0.6], [0.55, T.sky[1], night ? 0.06 : 0.22], [1, darken(T.sky[0], 0.25), 0.45]], 0, p0[1], 0, p1[1]));
  const big = Math.abs(p1[1] - p0[1]);
  // Gegenüber: Silhouette der Häuser jenseits der Straße im unteren Teil der Fassade
  if (r && big > 40 && !night) {
    const top = Math.min(h * 0.62, 14 + r.range(0, 12));
    let x = 0;
    const pts = [F.pt(0, 0)];
    while (x < w) {
      const bw = r.range(6, 16), bh = top * r.range(0.45, 1);
      pts.push(F.pt(x, bh), F.pt(Math.min(w, x + bw), bh));
      x += bw;
    }
    pts.push(F.pt(w, 0));
    const d = dq(pts);
    const rc = c.air(mix(darken(T.sky[0], 0.35), '#5a5248', 0.35), Z);
    s += P(d, rc, O(T.diffuse ? 0.4 : 0.5));
  }
  // Spiegelung des hellen Himmels als breiter, schräger Lichtstreif (wie im Foto über eine ganze Fassade)
  if (big > 30) s += P(F.q(0, 0, w, h), c.lg([[0, '#ffffff', 0], [0.3, '#ffffff', night ? 0.03 : 0.13], [0.42, '#ffffff', night ? 0.01 : 0.04], [0.6, '#ffffff', 0]], 0, 0, 1, 0.55));
  // Scheiben in leicht verschiedener Helligkeit und Rahmen: Muster an der Fassade ausgerichtet (nur Vorderseiten)
  const dx = o.dx ?? 1.5, dy = o.dy ?? 3.6, k = c.sx(1, Z);
  if (o.front !== false && k * Math.min(dx, dy) * pxk(c) > 2.2) {
    const kx = Math.max(1, Math.round(w / dx)), ky = Math.max(1, Math.round(h / dy)), ex = w / kx, ey = h / ky;
    const gw = ex * k, gh = ey * k, lw = Math.max(0.6, Math.min(3, 0.09 * k));
    const id = c.def(`gl${f1(gw)},${f1(gh)},${f1(lw)},${night ? 1 : 0}`, (id) => {
      // 3 × 2 Scheiben je Kachel in verschiedenen Tönen, dann Pfosten und Riegel
      const W3 = gw * 3, H2 = gh * 2, t = [0.035, -0.02, 0.012, -0.03, 0.022, 0];
      let pane = '';
      t.forEach((v, i) => { if (v) pane += `<rect x="${n((i % 3) * gw)}" y="${n(Math.floor(i / 3) * gh)}" width="${n(gw)}" height="${n(gh)}" fill="${v > 0 ? '#fff' : '#000'}" fill-opacity="${Math.abs(v) * (night ? 0.5 : 1)}"/>`; });
      const fr = `M0 ${n(lw / 2)}H${n(W3)}M0 ${n(gh + lw / 2)}H${n(W3)}M${n(lw / 2)} 0V${n(H2)}M${n(gw + lw / 2)} 0V${n(H2)}M${n(2 * gw + lw / 2)} 0V${n(H2)}`;
      return `<pattern id="${id}" width="${n(W3)}" height="${n(H2)}" patternUnits="userSpaceOnUse">${pane}<path d="${fr}" stroke="#1e262e" stroke-opacity=".7" stroke-width="${n(lw)}"/><path d="${fr}" stroke="#fff" stroke-opacity=".12" stroke-width="${n(lw * 0.4)}" transform="translate(${n(lw * 0.5)} ${n(lw * 0.5)})"/></pattern>`;
    });
    const a = F.pt(0, h);
    s += P(F.q(0, 0, w, h), `url(#${c.def(`gp${id}${Math.round(a[0])},${Math.round(a[1])}`, (id2) => `<pattern id="${id2}" href="#${id}" patternTransform="translate(${Math.round(a[0])} ${Math.round(a[1])})"/>`)})`);
  }
  return s;
}

/**
 * Metall (Zylinder, Tank, Rohr): Verlaufsstufen quer über die Rundung mit Glanzkante zur Lichtseite (schmal und hell),
 * Kernschatten auf der abgewandten Seite und Reflexlicht am Rand. L: Licht von rechts. Nachts und bei bedecktem
 * Himmel ist die Glanzkante breiter und schwächer.
 */
export function metalStops(c, base, L, gloss = 1) {
  const T = c.T, soft = T.diffuse || T.night;
  const dk = darken(base, 0.34), hi = lighten(base, soft ? 0.16 * gloss : 0.42 * gloss), mid = lighten(base, 0.06), ref = mix(dk, base, 0.45);
  const g = soft ? 0.12 : 0.05;
  const st = [[0, ref], [0.1, dk], [0.42, base], [0.7 - g, mid], [0.76, hi], [0.76 + g, mid], [0.94, mix(base, dk, 0.25)], [1, mix(base, dk, 0.45)]];
  return L ? st : st.map(([o, col]) => [n2(1 - o), col]).reverse();
}
const n2 = (v) => Math.round(v * 100) / 100;

/**
 * Lackierte Metallkugel (Gasbehälter) an (x, y) mit Radius rr px: Rundung zur Lichtseite, Glanzpunkt mit Hof, unten
 * Reflexlicht vom Boden (warm) und darüber eine dunkle Spiegelung des Horizonts; base = Lackfarbe (beleuchtet, mit Dunst).
 */
export function metalSphere(c, x, y, rr, base, Z) {
  const T = c.T, lx = c.side ?? 1, soft = T.diffuse || T.night;
  let s = `<circle cx="${n(x)}" cy="${n(y)}" r="${n(rr)}" fill="${c.rgu([[0, lighten(base, soft ? 0.2 : 0.45)], [0.3, lighten(base, 0.08)], [0.75, darken(base, 0.18)], [1, darken(base, 0.38)]], x + lx * rr * 0.35, y - rr * 0.4, rr * 1.45)}"/>`;
  if (rr < 6) return s;
  // Horizont spiegelt sich als dunkles Band unter der Mitte, darunter heller Boden (Reflexlicht)
  s += `<ellipse cx="${n(x)}" cy="${n(y + rr * 0.18)}" rx="${n(rr * 0.97)}" ry="${n(rr * 0.13)}" fill="${darken(base, 0.35)}" opacity="${soft ? 0.12 : 0.2}"/>`;
  s += `<ellipse cx="${n(x)}" cy="${n(y + rr * 0.72)}" rx="${n(rr * 0.62)}" ry="${n(rr * 0.22)}" fill="${c.air(mix(T.warm ?? '#ffe2a8', '#ffffff', 0.4), Z)}" opacity="${soft ? 0.08 : 0.16}"/>`;
  // Glanzpunkt der Sonne (bei Sonne klein und hell, sonst breit und schwach)
  const g = soft ? 0.32 : 0.14, hx = x + lx * rr * 0.38, hy = y - rr * 0.42;
  s += `<circle cx="${n(hx)}" cy="${n(hy)}" r="${n(rr * g * 2)}" fill="${c.rg([[0, '#ffffff', soft ? 0.25 : 0.85], [0.4, '#ffffff', soft ? 0.1 : 0.25], [1, '#ffffff', 0]])}"/>`;
  return s;
}

export { Ln };
