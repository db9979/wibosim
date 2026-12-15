// Baukasten der Stufe 3 („Illustration“) für Nachrichtenbilder (aus dem Prototyp in art/proto/ übernommen).
// Kleine 3D-Projektion (gemeinsamer Horizont und Fluchtpunkt), Flächen mit Licht nach Sonnenrichtung,
// Luftperspektive, Verläufe und Filter je Detailstufe L (1 flach … 4 maximal), Bodenkontakt-Prüfung.
// Alles hängt nur vom Startwert ab. Kennungen (Verläufe, Filter) tragen das Präfix o.idp: mehrere Bilder auf einer
// Seite kollidieren so nicht.
import { rng } from '../rng.js';
import { mix, lighten, darken, rgb, toHex } from '../color.js';
import { head3, headStyle } from './kopf.js';

export { mix, lighten, darken };
// Stellen der Koordinaten: Stufe 1 ganzzahlig (kleinere Dateien), sonst eine Nachkommastelle
let PREC = 10;
export const n = (v) => Math.round(v * PREC) / PREC;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** wirkliche Höhen (m) der Dinge, die ihre Größe melden (c.dim): Spanne für die Größenprüfung */
export const REAL = {
  'Mensch': [1.55, 1.95], 'Mensch sitzend': [1.0, 1.55], 'Tür': [1.95, 3.0], 'Portaltür': [2.8, 4.6], 'Einkaufswagen': [0.9, 1.15],
  'Auto': [1.3, 1.7], 'Lkw': [3.5, 4.2], 'Pult': [1.0, 1.3], 'Feuertonne': [0.75, 1.0], 'Transparent': [1.3, 1.9], 'Megafon': [0.2, 0.45],
  'Kurstafel': [3, 12], 'Flugzeug': [10, 14], 'Anzeigemast': [3, 4.5],
};

/** Punktliste → Pfadstück */
export const dq = (a) => {
  let s = 'M';
  for (let i = 0; i < a.length; i++) s += (i ? 'L' : '') + n(a[i][0]) + ' ' + n(a[i][1]);
  return s + 'z';
};
export const P = (d, fill, x = '') => (d ? `<path d="${d}" fill="${fill}"${x}/>` : '');
export const R = (x, y, w, h, fill, ex = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, w))}" height="${n(Math.max(0, h))}" fill="${fill}"${ex}/>`;
export const C = (x, y, r, fill, ex = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(Math.max(0, r))}" fill="${fill}"${ex}/>`;
export const E = (x, y, rx, ry, fill, ex = '') => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(Math.max(0, rx))}" ry="${n(Math.max(0, ry))}" fill="${fill}"${ex}/>`;
export const Ln = (d, stroke, w, ex = '') => (d ? `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${n(w * 100) / 100}"${ex}/>` : '');
export const G = (inner, attrs = '') => (inner ? `<g ${attrs}>${inner}</g>` : '');
export const O = (o) => ` opacity="${Math.round(o * 100) / 100}"`;

/** Farbe nach Helligkeitsfaktor skalieren (k > 1 heller) */
export function scale(hex, k) {
  const [r, g, b] = rgb(hex);
  return toHex([r * k, g * k, b * k]);
}

/**
 * Szene anlegen. o: { W, H, L, seed, hz (Horizont px), f (Brennweite px), camY, camX, sun [x,y,z] (zur Sonne),
 * sunCol, amb, haze (Dunstfarbe), hazeZ (Dunstweite m) }
 */
export function scene(o) {
  const W = o.W ?? 1280, H = o.H ?? 720;
  PREC = o.prec ?? (o.L === 1 ? 1 : 10);
  const c = { ...o, W, H, cx: o.cx ?? W / 2, camX: o.camX ?? 0, defs: [], dk: new Map(), uid: 0, mirror: null, idp: o.idp ?? 'p' };
  c.r = rng(o.seed);
  const sl = Math.hypot(...o.sun);
  c.sunV = o.sun.map((v) => v / sl);
  c.def = (key, make) => {
    if (!c.dk.has(key)) { const id = c.idp + (c.uid++).toString(36); c.defs.push(make(id)); c.dk.set(key, id); }
    return c.dk.get(key);
  };
  /** Weltpunkt (m) → Bildpunkt (px); im Spiegelmodus an der Wasserfläche gespiegelt */
  c.p = (X, Y, Z) => {
    if (c.mirror != null) Y = 2 * c.mirror - Y;
    return [c.cx + (c.f * (X - c.camX)) / Z, c.hz + (c.f * (c.camY - Y)) / Z];
  };
  // Bodenkontakt-Prüfung: jedes platzierte Objekt meldet seinen Fußpunkt (Weltkoordinaten); c.ground(X, Z) liefert
  // die Höhe der Oberfläche dort (Straße, Insel, Kai, Wasser …). checkFeet vergleicht beides in Bildpixeln.
  c.feet = [];
  c.foot = (name, X, Y, Z) => { if (c.mirror == null) c.feet.push([name, X, Y, Z]); };
  // Schiffsprüfung: Schiffe und Boote melden ihren Grundriss auf der Wasserlinie; c.water(X, Z) sagt, ob dort Wasser
  // ist (setzt die Kulisse bzw. das Motiv mit Wasserfläche). checkShips meldet jeden Grundriss, der Land berührt.
  c.ships = [];
  c.ship = (name, x0, x1, z0, z1) => { if (c.mirror == null) c.ships.push([name, Math.min(x0, x1), Math.max(x0, x1), z0, z1]); };
  c.water = () => false;
  c.checkShips = () => {
    const bad = [];
    for (const [name, x0, x1, z0, z1] of c.ships) {
      const pts = [];
      for (let i = 0; i <= 4; i++) for (const z of [z0, (z0 + z1) / 2, z1]) pts.push([x0 + ((x1 - x0) * i) / 4, z]);
      const dry = pts.filter(([X, Z]) => !c.water(X, Z));
      if (dry.length) bad.push({ name, x0: Math.round(x0), x1: Math.round(x1), z0: Math.round(z0), z1: Math.round(z1), dry: dry.length });
    }
    return { n: c.ships.length, bad };
  };
  // Größenprüfung: Dinge mit bekannter wirklicher Größe (Mensch, Tür, Einkaufswagen, Auto …) melden Fuß und Oberkante;
  // die Prüfung rechnet die gezeichnete Höhe über die Projektion in Meter zurück und vergleicht sie mit Menschen
  c.dims = [];
  c.dim = (name, X, Y, Z, top) => { if (c.mirror == null) c.dims.push([name, X, Y, Z, top]); };
  c.checkDims = () => c.dims.map(([name, X, Y, Z, top]) => {
    const px = c.p(X, Y, Z)[1] - c.p(X, top, Z)[1];
    return { name, m: Math.round(((px * Z) / c.f) * 100) / 100, px: n(px), Z: n(Z) };
  });
  // Größenprüfung: Höhe jedes gemeldeten Dings relativ zu den Menschen im selben Bild (Median, auf 1,75 m bezogen);
  // was außerhalb seiner wirklichen Spanne liegt (REAL), wird gemeldet – z. B. ein Einkaufswagen, so hoch wie ein Mensch
  c.checkSizes = () => {
    const all = c.checkDims(), hum = all.filter((d) => d.name === 'Mensch').map((d) => d.m).sort((a, b) => a - b);
    const k = hum.length ? hum[Math.floor(hum.length / 2)] / 1.75 : 1;
    const bad = [];
    for (const d of all) {
      const lim = REAL[d.name];
      if (!lim) continue;
      const m = Math.round((d.m / k) * 100) / 100;
      if (m < lim[0] || m > lim[1]) bad.push({ name: d.name, m, lim });
    }
    return { n: all.length, k: Math.round(k * 100) / 100, bad };
  };
  c.checkFeet = (tol = 1) => {
    const bad = [];
    for (const [name, X, Y, Z] of c.feet) {
      const gY = c.ground ? c.ground(X, Z) : 0;
      const dy = c.p(X, Y, Z)[1] - c.p(X, gY, Z)[1];
      if (Math.abs(dy) > tol) bad.push({ name, X: n(X), Z: n(Z), Y, gY, dy: n(dy) });
    }
    return { n: c.feet.length, bad };
  };
  c.sx = (m, Z) => (c.f * m) / Z; // Länge in m bei Tiefe Z → px
  c.gy = (Z, Y = 0) => c.p(0, Y, Z)[1];
  c.zAt = (y, Y = 0) => (c.f * (c.camY - Y)) / (y - c.hz); // Tiefe eines Bodenpunkts in Bildhöhe y

  const stopStr = (stops) => stops.map(([of, col, a]) => `<stop offset="${of}" stop-color="${col}"${a != null && a < 1 ? ` stop-opacity="${Math.round(a * 1000) / 1000}"` : ''}/>`).join('');
  /** linearer Verlauf (Objektkoordinaten) */
  c.lg = (stops, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => `url(#${c.def(`lg${JSON.stringify(stops)}${x1},${y1},${x2},${y2}`, (id) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stopStr(stops)}</linearGradient>`)})`;
  /** linearer Verlauf in Bildkoordinaten */
  c.lgu = (stops, x1, y1, x2, y2) => `url(#${c.def(`lu${JSON.stringify(stops)}${n(x1)},${n(y1)},${n(x2)},${n(y2)}`, (id) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}">${stopStr(stops)}</linearGradient>`)})`;
  /** radialer Verlauf (Objektkoordinaten) */
  c.rg = (stops, cx = 0.5, cy = 0.5, r = 0.5) => `url(#${c.def(`rg${JSON.stringify(stops)}${cx},${cy},${r}`, (id) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stopStr(stops)}</radialGradient>`)})`;
  /** radialer Verlauf in Bildkoordinaten (optional gestaucht: sy) */
  c.rgu = (stops, cx, cy, r, sy = 1) => `url(#${c.def(`ru${JSON.stringify(stops)}${n(cx)},${n(cy)},${n(r)},${sy}`, (id) => `<radialGradient id="${id}" gradientUnits="userSpaceOnUse" cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"${sy !== 1 ? ` gradientTransform="translate(0 ${n(cy * (1 - sy))}) scale(1 ${sy})"` : ''}>${stopStr(stops)}</radialGradient>`)})`;
  /** Filter (einmal je Szene) */
  c.filter = (key, body, box = 'x="-30%" y="-30%" width="160%" height="160%"') => `url(#${c.def(`f${key}`, (id) => `<filter id="${id}" ${box} color-interpolation-filters="sRGB">${body}</filter>`)})`;
  c.blur = (s) => c.filter(`b${s}`, `<feGaussianBlur stdDeviation="${s}"/>`);
  c.clip = (d) => `url(#${c.def(`c${d}`, (id) => `<clipPath id="${id}"><path d="${d}"/></clipPath>`)})`;

  /** Licht einer Fläche mit Normale nv: 0 (Schatten) … 1 (volle Sonne) */
  c.light = (nv) => clamp(nv[0] * c.sunV[0] + nv[1] * c.sunV[1] + nv[2] * c.sunV[2], 0, 1);
  /** Grundfarbe einer Fläche → beleuchtete Farbe */
  c.shade = (base, nv, k = 1) => {
    const l = c.light(nv);
    const amb = c.amb ?? 0.55;
    let col = scale(base, amb + (1 - amb) * Math.min(1, l * (c.lk ?? 1) * k));
    // ab Stufe 3 kräftigere Farbtemperatur: warmes Licht, kühle Schatten
    const warm = c.L >= 3 ? 0.3 : 0.16, cool = (c.cool ?? 0) + (c.L >= 3 ? 0.24 : 0.12);
    if (l > 0.05 && c.sunCol) col = mix(col, c.sunCol, warm * l);
    else if (c.skyCol) col = mix(col, c.skyCol, cool);
    return col;
  };
  /** Luftperspektive: Farbe mit Tiefe Z in den Dunst mischen (Stufe 1 in groben Schritten) */
  c.air = (col, Z, k = 1) => {
    let t = 1 - Math.exp(-Z / c.hazeZ);
    if (c.L === 1) t = Math.round(t * 4) / 4;
    return mix(col, c.haze, clamp(t * k * (c.L === 1 ? 0.85 : 1), 0, 0.97));
  };
  /** Fläche im Raum: Ursprung o, Achsen u und v (Einheitsvektoren in m) */
  c.face = (o, u, v = [0, 1, 0]) => {
    const pt = (a, b) => c.p(o[0] + a * u[0] + b * v[0], o[1] + a * u[1] + b * v[1], o[2] + a * u[2] + b * v[2]);
    const z = (a, b) => o[2] + a * u[2] + b * v[2];
    return { pt, z, q: (a0, b0, a1, b1) => dq([pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1)]), poly: (ab) => dq(ab.map(([a, b]) => pt(a, b))) };
  };
  /** Quader: Seitenflächen, die zur Kamera zeigen, in richtiger Reihenfolge; cb(name, face, breite, höhe, normale) */
  c.box = (x0, x1, y0, y1, z0, z1, cb) => {
    const out = [];
    // Dach (nur sichtbar, wenn unter Augenhöhe)
    if (y1 < c.camY) out.push(['top', c.face([x0, y1, z1], [1, 0, 0], [0, 0, -1]), x1 - x0, z1 - z0, [0, 1, 0]]);
    if (c.camX < x0) out.push(['left', c.face([x0, y0, z1], [0, 0, -1]), z1 - z0, y1 - y0, [-1, 0, 0]]);
    if (c.camX > x1) out.push(['right', c.face([x1, y0, z0], [0, 0, 1]), z1 - z0, y1 - y0, [1, 0, 0]]);
    out.push(['front', c.face([x0, y0, z0], [1, 0, 0]), x1 - x0, y1 - y0, [0, 0, -1]]);
    let s = '';
    for (const a of out) s += cb(...a) ?? '';
    return s;
  };
  return c;
}

/** Himmelsverlauf mit Lichthof; Stufe 1 in Bändern */
export function sky(c, cols, sunXY, glowCol, glowR = 500) {
  const { W, H, L } = c;
  let s = '';
  const bottom = c.hz + 4;
  if (L === 1) {
    const k = 7;
    for (let i = 0; i < k; i++) {
      const t = i / (k - 1);
      const col = pick3(cols, Math.pow(t, 0.9));
      const y0 = (bottom * i) / k;
      s += R(0, y0, W, bottom - y0 + 1, col);
    }
    if (sunXY) for (let i = 3; i >= 1; i--) s += C(sunXY[0], sunXY[1], glowR * 0.12 * i, glowCol, O(0.12));
    return s;
  }
  s += R(0, 0, W, bottom, c.lgu(cols.map((col, i) => [n(i / (cols.length - 1)), col]), 0, 0, 0, bottom));
  if (sunXY) s += R(0, 0, W, bottom, c.rgu([[0, glowCol, L >= 3 ? 0.75 : 0.55], [0.25, glowCol, 0.28], [1, glowCol, 0]], sunXY[0], sunXY[1], glowR, 0.7));
  return s;
}
function pick3(cols, t) {
  const k = (cols.length - 1) * t, i = Math.min(cols.length - 2, Math.floor(k));
  return mix(cols[i], cols[i + 1], k - i);
}

/**
 * Haufenwolke an (x, y) mit Breite w; lit = Lichtseite (-1 links, 1 rechts). Stufe 1 flach zweifarbig,
 * Stufe 2 mit Verlauf, Stufe 3 weich mit Lichtkante, Stufe 4 aufgelockerte Ränder (Turbulenz) und mehrere Lagen.
 */
export function cloud(c, x, y, w, col, shCol, lit = 1, r = c.r, flat = 0.38) {
  const L = c.L;
  const blobs = [];
  const k = L >= 3 ? 9 : 6;
  for (let i = 0; i < k; i++) {
    const t = i / (k - 1);
    const bx = x - w / 2 + w * t + r.range(-w * 0.04, w * 0.04);
    const hump = Math.sin(Math.PI * t);
    const br = w * (0.1 + 0.16 * hump) * r.range(0.8, 1.15);
    blobs.push([bx, y - br * 0.35 - hump * w * 0.08, br]);
  }
  const base = y + w * 0.02;
  const d = blobs.map(([bx, by, br]) => `M${n(bx - br)} ${n(by)}a${n(br)} ${n(br)} 0 1 0 ${n(2 * br)} 0a${n(br)} ${n(br)} 0 1 0 ${n(-2 * br)} 0z`).join('') + `M${n(x - w / 2)} ${n(base - w * flat * 0.25)}v${n(w * 0.06)}h${n(w)}v${n(-w * 0.06)}z`;
  const clipBase = `M${n(x - w)} ${n(base)}V${n(y - w)}H${n(x + w)}V${n(base)}z`;
  const cl = c.clip(clipBase);
  if (L === 1) {
    const sh = blobs.map(([bx, by, br]) => `M${n(bx - br)} ${n(by + br * 0.35)}a${n(br)} ${n(br * 0.6)} 0 1 0 ${n(2 * br)} 0a${n(br)} ${n(br * 0.6)} 0 1 0 ${n(-2 * br)} 0z`).join('');
    return G(P(d, col) + P(sh, shCol), `clip-path="${cl}"`);
  }
  const fill = c.lg([[0, lighten(col, 0.12)], [0.55, col], [1, shCol]], lit > 0 ? 0.7 : 0.3, 0, lit > 0 ? 0.3 : 0.7, 1);
  if (L === 2) return G(P(d, fill), `clip-path="${cl}"`);
  // Stufe 3/4: weich, Schattenlage, Lichtkante
  const soft = L === 4
    ? c.filter('cl4', '<feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="3" seed="3" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="26" xChannelSelector="R" yChannelSelector="G" result="d"/><feGaussianBlur in="d" stdDeviation="1.6"/>', 'x="-20%" y="-30%" width="140%" height="160%"')
    : c.blur(2.2);
  const rim = blobs.map(([bx, by, br]) => C(bx + lit * br * 0.3, by - br * 0.42, br * 0.6, lighten(col, 0.4))).join('');
  let inner = P(d, shCol) + G(blobs.map(([bx, by, br]) => C(bx + lit * br * 0.12, by - br * 0.24, br * 0.82, col)).join('') + G(rim, O(0.6)), '');
  if (L === 4) inner += blobs.map(([bx, by, br]) => C(bx + lit * br * 0.3, by - br * 0.3, br * 0.45, lighten(col, 0.55), O(0.35))).join('');
  // Unterseite im Schatten: Verlauf, auf die Wolkenform beschnitten
  const sh = R(x - w, base - w * 0.2, w * 2, w * 0.2, c.lgu([[0, shCol, 0], [1, shCol, 0.95]], 0, base - w * 0.2, 0, base));
  return G(G(inner + G(sh, `clip-path="${c.clip(d)}"`), `filter="${soft}"`), `clip-path="${cl}"`);
}

/** Lichtpunkt mit Hof (Laternen, Positionslichter) */
export function glow(c, x, y, r, col, core = '#fff8e0', a = 1) {
  if (c.L === 1) return C(x, y, Math.max(1.5, r * 0.12), core) + C(x, y, r * 0.3, col, O(0.22 * a));
  return C(x, y, r, c.rg([[0, col, 0.55 * a], [0.35, col, 0.18 * a], [1, col, 0]])) + C(x, y, Math.max(0.8, r * 0.09), core);
}

/**
 * Mensch (Fußpunkt x, y; Höhe h in px). o: { coat, pants, skin, hair, dir (−1/1), step 0…1, bag, lit (−1/1), arm }
 */
export function person(c, x, y, h, o) {
  const L = c.L, s = h / 100, d = o.dir ?? 1;
  const coat = o.coat, pants = o.pants ?? darken(o.coat, 0.45), skin = o.skin ?? '#e0b090', hair = o.hair ?? '#3a2a20';
  const st = (o.step ?? 0.5) * 2 - 1; // −1 … 1 Schrittstellung
  const X = (v) => n(x + v * s * d), Y = (v) => n(y - v * s);
  let out = '';
  // Schatten am Boden
  if (o.shadow === false) { /* Schatten zeichnet der Aufrufer (Sonnenrichtung) */ } else if (L >= 2) out += E(x + (o.shx ?? 6) * s, y, 22 * s, 3.2 * s, '#000', ` opacity="${L >= 3 ? 0.28 : 0.22}"${L >= 2 && h > 30 ? ` filter="${c.blur(Math.max(0.6, s * 1.4))}"` : ''}`);
  else out += E(x + 4 * s, y, 16 * s, 2 * s, '#000', O(0.18));
  // Beine
  const legW = 6.5;
  const leg = (ph, col) => `<path d="M${X(-3)} ${Y(48)}L${X(-3 + ph * 10)} ${Y(2)}h${n(legW * s * d)}L${X(4)} ${Y(48)}z" fill="${col}"/>`;
  out += leg(-st, darken(pants, 0.18)) + leg(st, pants);
  // Schuhe
  out += E(x + (-1 + st * 10 + 2) * s * d, y - 1.5 * s, 5.5 * s, 2.4 * s, '#2a2522') + E(x + (-1 - st * 10 + 2) * s * d, y - 1.5 * s, 5.5 * s, 2.4 * s, '#1e1a18');
  // Rumpf (Mantel)
  const coatF = L >= 2 ? c.lg([[0, lighten(coat, 0.12)], [1, darken(coat, 0.15)]], o.lit > 0 ? 1 : 0, 0, o.lit > 0 ? 0 : 1, 0) : coat;
  const hem = o.long ? 30 : 44;
  out += `<path d="M${X(-9)} ${Y(hem)}Q${X(-10)} ${Y(70)} ${X(-7)} ${Y(80)}Q${X(0)} ${Y(84)} ${X(8)} ${Y(80)}Q${X(11)} ${Y(70)} ${X(10)} ${Y(hem)}z" fill="${coatF}"/>`;
  // Arme (schwingen gegen die Beine)
  const arm = (ph, col) => `<path d="M${X(ph > 0 ? 4 : -4)} ${Y(79)}Q${X(ph * 9)} ${Y(64)} ${X(ph * 11 + 1)} ${Y(50)}" stroke="${col}" stroke-width="${n(5.5 * s)}" stroke-linecap="round" fill="none"/>`;
  out += arm(st, darken(coat, 0.22));
  if (L >= 2) out += C(x + (st * 11 + 1) * s * d, y - 49 * s, 2.6 * s, skin);
  // Kopf und Haare
  out += `<rect x="${X(-1.5)}" y="${Y(86)}" width="${n(4 * s)}" height="${n(4 * s)}" fill="${darken(skin, 0.15)}"/>`;
  const hk = headStyle(`${n(x)}|${n(y)}|${skin}|${hair}`);
  out += head3(x + (o.back ? 0 : 1 * s * d), y - 92 * s, 6.6 * s, { skin, hair, style: hk.style, grey: hk.grey, back: o.back, dir: d, lit: o.lit ?? 1, face: L >= 3 });
  out += arm(-st, coat);
  if (L >= 2) out += C(x + (-st * 11 + 1) * s * d, y - 49 * s, 2.6 * s, skin);
  // Tasche
  // Schirm: Stock aus der vorderen Hand senkrecht nach oben, Dach über dem Kopf (hängt an der Hand, schwebt nicht)
  if (o.umbrella) {
    const hx = x + (-st * 11 + 1) * s * d, top = y - 118 * s, ur = 19 * s;
    out += `<path d="M${n(hx)} ${Y(49)}V${n(top)}" stroke="#2a2522" stroke-width="${n(Math.max(0.6, 1.3 * s))}"/>`;
    out += `<path d="M${n(hx - ur)} ${n(top + ur * 0.42)}Q${n(hx - ur * 0.9)} ${n(top - ur * 0.5)} ${n(hx)} ${n(top - ur * 0.55)}Q${n(hx + ur * 0.9)} ${n(top - ur * 0.5)} ${n(hx + ur)} ${n(top + ur * 0.42)}q${n(-ur / 3)} ${n(-ur * 0.16)} ${n(-ur * 2 / 3)} 0q${n(-ur / 3)} ${n(-ur * 0.16)} ${n(-ur * 2 / 3)} 0q${n(-ur / 3)} ${n(-ur * 0.16)} ${n(-ur * 2 / 3)} 0z" fill="${o.umbrella}"/>`;
    if (L >= 3) out += `<path d="M${n(hx - ur * 0.8)} ${n(top)}Q${n(hx)} ${n(top - ur * 0.62)} ${n(hx + ur * 0.4)} ${n(top - ur * 0.42)}" stroke="#ffffff" stroke-opacity=".25" stroke-width="${n(1.4 * s)}" fill="none"/>`;
  }
  if (o.bag && L >= 2) out += `<rect x="${n(x + (-st * 11 - 3) * s * d - (d < 0 ? 9 * s : 0))}" y="${Y(50)}" width="${n(9 * s)}" height="${n(11 * s)}" rx="${n(1.5 * s)}" fill="${o.bag}"/>`;
  // Kragen, Schal, Knopfleiste
  if (L >= 2) out += `<path d="M${X(-5)} ${Y(81)}L${X(1)} ${Y(72)}L${X(6)} ${Y(81)}z" fill="${o.scarf ?? darken(coat, 0.3)}"/>`;
  if (L >= 4) out += `<path d="M${X(1)} ${Y(72)}V${Y(hem + 2)}" stroke="${darken(coat, 0.35)}" stroke-width="${n(0.7 * s)}"/>` + `<path d="M${X(-9)} ${Y(hem + 3)}h${n(19 * s * d)}" stroke="${darken(coat, 0.25)}" stroke-width="${n(0.8 * s)}" opacity=".6"/>`;
  // Lichtkante (Stufe 3+)
  if (L >= 3) {
    const lx = o.lit ?? 1, rc = o.rim ?? '#fff3d0';
    out += `<path d="M${n(x + lx * 9.5 * s)} ${Y(hem + 2)}Q${n(x + lx * 10.5 * s)} ${Y(70)} ${n(x + lx * 7.5 * s)} ${Y(79)}" stroke="${rc}" stroke-width="${n(1.4 * s)}" fill="none" opacity=".7"/>`
      + `<path d="M${n(x + lx * 6.5 * s + s * d)} ${Y(96)}Q${n(x + lx * 7.6 * s + s * d)} ${Y(92)} ${n(x + lx * 6 * s + s * d)} ${Y(88)}" stroke="${rc}" stroke-width="${n(1.2 * s)}" fill="none" opacity=".75"/>`;
  }
  return out;
}

/** Kreis als Pfadstück (für Sammelpfade) */
export const circ = (x, y, r, ry = r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(ry)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(ry)} 0 1 0 ${n(-2 * r)} 0z`;
/** Kreis mit welligem Rand (Blattwerk, Rauch, Wolken): k Ausbuchtungen */
export function bumpy(x, y, rad, k, r, amp = 0.18) {
  let d = '';
  const a0 = r.range(0, 6.28);
  for (let i = 0; i <= k; i++) {
    const a = a0 + (i / k) * Math.PI * 2, rr = rad * (1 + (i % 2 ? amp : -amp * 0.3) * r.range(0.6, 1.2));
    const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.92;
    if (!i) d += `M${n(px)} ${n(py)}`;
    else {
      const am = a - Math.PI / k, rm = rad * (1 + amp * 1.4);
      d += `Q${n(x + Math.cos(am) * rm)} ${n(y + Math.sin(am) * rm * 0.92)} ${n(px)} ${n(py)}`;
    }
  }
  return d + 'z';
}

/**
 * Laubbaum: Fußpunkt (x, y), Höhe h px. Krone aus Blattballen, jeder Ballen dreistufig (Schatten, Mitte, Licht);
 * Stufe 1: wenige glatte Ballen in zwei Tönen; 2: mehr Ballen, drei Töne, Äste; 3: wellige Ränder, Lichtkante;
 * 4: dichte Ballen, Blatttupfer, Himmelslücken.
 */
export function tree(c, x, y, h, o) {
  const L = c.L, r = o.r ?? c.r, leaf = o.leaf, lx = o.lit ?? -1;
  const dark = o.dark ?? darken(leaf, 0.32), light = o.light ?? lighten(mix(leaf, '#d8e870', 0.3), 0.14);
  let s = '';
  const tw = h * 0.032, crownY = y - h * 0.64, cr = h * 0.3;
  if (o.shadow !== false) s += E(x - lx * h * 0.14, y, h * 0.26, h * 0.04, '#0a1a30', O(0.22) + (L >= 2 ? ` filter="${c.blur(Math.max(1, h * 0.025))}"` : ''));
  const trunk = o.trunk ?? '#5a4636';
  s += `<path d="M${n(x - tw)} ${n(y)}Q${n(x - tw * 0.5)} ${n(y - h * 0.2)} ${n(x - tw * 0.55)} ${n(crownY + cr * 0.2)}h${n(tw * 1.1)}Q${n(x + tw * 0.5)} ${n(y - h * 0.2)} ${n(x + tw)} ${n(y)}z" fill="${trunk}"/>`;
  if (L >= 2) {
    s += `<path d="M${n(x + lx * tw * 0.2)} ${n(y)}Q${n(x + lx * tw * 0.1)} ${n(y - h * 0.2)} ${n(x + lx * tw * 0.3)} ${n(crownY + cr * 0.2)}h${n(-lx * tw * 0.4)}Q${n(x + lx * tw * 0.6)} ${n(y - h * 0.2)} ${n(x + lx * tw)} ${n(y)}z" fill="${lighten(trunk, 0.2)}"/>`;
    const br = `M${n(x)} ${n(crownY + cr * 0.45)}q${n(-cr * 0.2)} ${n(-cr * 0.2)} ${n(-cr * 0.5)} ${n(-cr * 0.45)}M${n(x)} ${n(crownY + cr * 0.3)}q${n(cr * 0.2)} ${n(-cr * 0.2)} ${n(cr * 0.55)} ${n(-cr * 0.5)}M${n(x)} ${n(crownY + cr * 0.4)}v${n(-cr * 0.75)}`;
    s += Ln(br, trunk, Math.max(0.6, tw * 0.6), ' stroke-linecap="round"');
  }
  const k = L === 1 ? 5 : L === 2 ? 8 : L === 3 ? 11 : 16;
  const blobs = [];
  for (let i = 0; i < k; i++) {
    const a = (i / k) * Math.PI * 2 + r.range(-0.4, 0.4), d = (i === 0 ? 0 : r.range(0.35, 0.75)) * cr;
    blobs.push([x + Math.cos(a) * d * 1.1, crownY + Math.sin(a) * d * 0.8 + cr * 0.05, cr * r.range(0.4, 0.55) * (L >= 4 ? 0.85 : 1)]);
  }
  if (L >= 4) for (let i = 0; i < 6; i++) { const a = r.range(0, 6.28); blobs.push([x + Math.cos(a) * cr * 0.85, crownY + Math.sin(a) * cr * 0.65, cr * r.range(0.25, 0.35)]); }
  // von oben nach unten zeichnen: untere Ballen überdecken die oberen nicht, sondern liegen davor
  blobs.sort((a, b) => a[1] - b[1]);
  const shape = (bx, by, br) => (L >= 3 ? bumpy(bx, by, br, L >= 4 ? 11 : 8, r, 0.12) : circ(bx, by, br));
  let base = '', mid = '', hi = '', spots = '', rim = '';
  for (const [bx, by, br] of blobs) {
    base += shape(bx, by, br);
    if (L === 1) { hi += circ(bx + lx * br * 0.28, by - br * 0.3, br * 0.55); continue; }
    mid += shape(bx + lx * br * 0.12, by - br * 0.14, br * 0.8);
    hi += shape(bx + lx * br * 0.32, by - br * 0.36, br * 0.45);
    if (L >= 3) rim += `M${n(bx + lx * br * 0.05)} ${n(by - br * 0.98)}a${n(br)} ${n(br)} 0 0 ${lx > 0 ? 1 : 0} ${n(lx * br * 0.85)} ${n(br * 0.55)}`;
  }
  if (L >= 4) for (let i = 0; i < 60; i++) { const a = r.range(0, 6.28), d = Math.sqrt(r()) * cr; const bx = x + Math.cos(a) * d * 1.05, by = crownY + Math.sin(a) * d * 0.8; if ((bx - x) * lx + (crownY - by) > -cr * 0.2) spots += circ(bx, by, cr * r.range(0.03, 0.06), cr * 0.035); }
  s += P(base, L === 1 ? leaf : dark) + P(mid, leaf) + P(hi, light, L === 1 ? O(0.9) : '');
  if (L >= 3 && o.rim) s += Ln(rim, o.rim, Math.max(0.7, cr * 0.02), O(0.4) + ' stroke-linecap="round"');
  if (spots) s += P(spots, lighten(light, 0.25), O(0.7));
  if (L >= 4) for (let i = 0; i < 4; i++) s += C(x + r.range(-cr * 0.5, cr * 0.5), crownY + r.range(-cr * 0.35, cr * 0.15), cr * 0.045, o.sky ?? '#cfe3f2', O(0.7));
  return s;
}

/** Regen: schräge Striche; Stufe 3+ zwei Lagen mit Unschärfe, Stufe 4 mit Spritzern am Boden */
export function rain(c, k, col, slant = -0.18, len = 26, yMin = 0) {
  const { W, H, L, r } = c;
  let near = '', far = '';
  for (let i = 0; i < k; i++) {
    const x = r.range(-40, W + 40), y = r.range(yMin, H), l = len * r.range(0.6, 1.3);
    const seg = `M${n(x)} ${n(y)}l${n(slant * l)} ${n(l)}`;
    if (r.chance(0.35)) near += seg; else far += seg;
  }
  if (L === 1) return Ln(far + near, col, 1, O(0.35));
  if (L === 2) return Ln(far, col, 0.8, O(0.3)) + Ln(near, col, 1.2, O(0.35));
  return Ln(far, col, 0.7, O(0.32) + ' stroke-linecap="round"') + Ln(near, col, 1.8, O(0.3) + ` stroke-linecap="round" filter="${c.blur(1.1)}"`);
}

/** Körnung und Papierstruktur (Stufe 3/4) */
export function grain(c, a = 0.1) {
  const f = c.filter('grain', '<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="matrix" values="0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  1.6 0 0 0 -0.55"/>', 'x="0" y="0" width="100%" height="100%"');
  return `<rect width="${c.W}" height="${c.H}" filter="${f}" opacity="${a}" style="mix-blend-mode:overlay"/>`;
}
/** grobe Malstruktur (wolkiges Rauschen, multipliziert) */
export function paper(c, a = 0.12, freq = 0.006) {
  const f = c.filter(`paper${freq}`, `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="4" seed="11"/><feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.42  0 0 0 0 0.4  0 0 0 -2.2 1.35"/>`, 'x="0" y="0" width="100%" height="100%"');
  return `<rect width="${c.W}" height="${c.H}" filter="${f}" opacity="${a}" style="mix-blend-mode:multiply"/>`;
}
export function vignette(c, col = '#000', a = 0.35) {
  return R(0, 0, c.W, c.H, c.rgu([[0.55, col, 0], [1, col, a]], c.W / 2, c.H * 0.55, c.W * 0.62, 0.75));
}

/** Putz- und Materialstruktur nur auf den Flächen der Gruppe (Stufe 3/4): feine Flecken, dunkel und hell */
export function texture(c, inner, k = 0.5, freq = 0.05, fine = 0) {
  const fineF = fine ? `<feTurbulence type="fractalNoise" baseFrequency="${fine}" numOctaves="1" seed="9" result="u"/><feColorMatrix in="u" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${k * 0.9} 0 0 0 ${-k * 0.42}" result="v"/><feComposite in="v" in2="SourceGraphic" operator="in" result="fk"/>` : '';
  const f = c.filter(`tex${freq}${k}${fine}`, `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="5" result="t"/><feColorMatrix in="t" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${k} 0 0 0 ${-k * 0.48}" result="m"/><feComposite in="m" in2="SourceGraphic" operator="in" result="d"/><feColorMatrix in="t" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 0.95  ${-k * 0.8} 0 0 0 ${k * 0.32}" result="l"/><feComposite in="l" in2="SourceGraphic" operator="in" result="lk"/>${fineF}<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="d"/><feMergeNode in="lk"/>${fine ? '<feMergeNode in="fk"/>' : ''}</feMerge>`, 'x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse"');
  return `<g filter="${f}">${inner}</g>`;
}

/** Lichtstimmung (Stufe 3/4): warme Lichtseite (weiches Licht), kühle Schattenseite (multipliziert) */
export function grade(c, warm, cool, lx, k = 1) {
  const { W, H } = c;
  const x1 = lx > 0 ? W : 0, x0 = W - x1;
  return R(0, 0, W, H, c.lgu([[0, warm, 0.55 * k], [0.6, warm, 0]], x1, 0, x0, H), ' style="mix-blend-mode:soft-light"')
    + R(0, 0, W, H, c.lgu([[0.35, cool, 0], [1, cool, 0.32 * k]], x1, 0, x0, H), ' style="mix-blend-mode:multiply"');
}
/** Leuchten (Stufe 4): helle Lichter weich überstrahlen lassen */
export function bloom(c, inner, s = 6) {
  return `<g filter="${c.blur(s)}" style="mix-blend-mode:screen" opacity="0.8">${inner}</g>`;
}

/** Malerischer Auftrag (Stufe 4): Kanten leicht verwischt wie Pinselstriche */
export function painterly(c, inner, scaleK = 2.5) {
  const f = c.filter('paint', `<feTurbulence type="fractalNoise" baseFrequency="0.06 0.035" numOctaves="2" seed="21" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="${scaleK}" xChannelSelector="R" yChannelSelector="G"/>`, 'x="0" y="0" width="100%" height="100%" filterUnits="userSpaceOnUse"');
  return `<g filter="${f}">${inner}</g>`;
}

/** Gesamtbild zusammensetzen */
export function svg(c, body, label) {
  const a = label === false ? ' aria-hidden="true" focusable="false"' : ` role="img" aria-label="${String(label).replace(/"/g, '&quot;')}"`;
  // kürzer schreiben, gleichbedeutend: Deckkraft ohne führende Null, Verlaufsstopp 0 ohne offset (Vorgabe),
  // Pfadzahlen ohne Leerzeichen vor dem Minus
  const out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${c.W} ${c.H}" preserveAspectRatio="xMidYMid slice"${a}><defs>${c.defs.join('')}</defs>${body}</svg>`;
  return out.replace(/(opacity=")0\./g, '$1.').replace(/<stop offset="0" /g, '<stop ').replace(/ d="[^"]*"/g, (m) => m.replace(/ -/g, '-'));
}
