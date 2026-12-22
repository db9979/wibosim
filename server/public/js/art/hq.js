// Firmensitz als Illustration (Inline-SVG, 320 × 200): wächst mit der Firmenstufe (0 kleiner Betrieb, 1 kleines Büro,
// 2 Bürohaus, 3 Hochhaus, 4 Campus) und zeigt die Branche (Technik: Glas und Antennen, Industrie: Hallen und Schlote,
// Energie: Windräder und Tanks, Banken: Säulen und Stein, Konsum: Ladenfronten, Pharma: Laborflügel, Logistik: Rampen
// und Lastwagen, Medien: Bildwand, Immobilien, Telekom, Versorger, Gesundheit, Chemie, Verteidigung, Automobil).
// Alles Weitere kommt fest aus dem Startwert der Firma: Baustil, Fassaden- und Glasfarben, Fenstermuster, Dachform,
// Umgebung (Hügel, Stadt, Meer, Wald, Berge, Fluss), Bäume, Vorplatz, Lage des Firmenschilds. Tageszeit folgt der
// Börsenphase, dazu Wetter, Krise (Gerüst, dunkle Fenster) und laufende Projekte (Baukran).
// Reine Funktion ohne DOM: hq({seed, stage, sector, crisis, phase, w, h, weather, build, brand, logo, label, name}).
// Ergebnisse werden je Parametersatz zwischengespeichert. Eigener kleiner Zufallsgenerator (Mulberry32), damit die
// Bilder auch ohne gemeinsame Bild-Bibliothek gleich bleiben.

const GY = 162;   // Bodenlinie
const W0 = 320, H0 = 200;

function hashStr(s) { let h = 0x811c9dc5; for (const ch of String(s ?? '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Zufallsquelle mit Hilfen: r() 0…1, int(a,b), pick(list), chance(p), range(a,b) */
export function rng(seed) {
  const r = mulberry(typeof seed === 'number' ? seed >>> 0 : hashStr(seed));
  const f = () => r();
  f.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  f.pick = (l) => l[Math.floor(r() * l.length)];
  f.chance = (p) => r() < p;
  f.range = (a, b) => a + r() * (b - a);
  return f;
}
const n1 = (x) => Math.round(x * 10) / 10;
const hexRgb = (c) => { const h = String(c).replace('#', ''); const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.padEnd(6, '0'); return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0); };
/** Farbe a Richtung b mischen (t = 0…1) */
export const mix = (a, b, t) => `#${hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const dk = (c, t = 0.25) => mix(c, '#000000', t);
const lt = (c, t = 0.25) => mix(c, '#ffffff', t);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------- Kataloge
/** Fassaden: [Wand, Kante/Dach, Akzent] */
const FACADES = [
  ['#e8e2d6', '#8f8676', '#c9a46a'], ['#d9d4cc', '#6f7077', '#4f7fa8'], ['#c97b5a', '#7a4a3a', '#e6d3b3'], ['#efe9dd', '#a29a88', '#5d8a6a'],
  ['#b9c2c9', '#55606b', '#e0b04a'], ['#e4cfa8', '#8a6f45', '#7b4b33'], ['#f3f1ec', '#9aa3ad', '#d06a4a'], ['#a7a39b', '#4d4a45', '#c7d36b'],
  ['#d7b9a0', '#6e5546', '#3e6f8e'], ['#cfd8d2', '#5c6e65', '#b85c74'], ['#8f9aa6', '#3f4852', '#f0c75e'], ['#e9dcc9', '#7f6a55', '#a63d40'],
];
const GLASS = [['#7fb2d9', '#3f6d96'], ['#8fc9c2', '#3d7f7a'], ['#a9b8d8', '#4b5c8c'], ['#9bc4a4', '#47704f'], ['#c6d2dc', '#5f7383'], ['#b7a6cf', '#5a4b7a']];
const STYLES = ['modern', 'klassisch', 'industrie', 'oeko', 'kantig', 'verspielt'];
const WINDOWS = ['raster', 'band', 'streifen', 'versetzt', 'bogen', 'vorhang'];
const ROOFS = ['flach', 'giebel', 'pult', 'tonne', 'gruen', 'solar', 'stufen', 'spitze'];
const BGS = ['huegel', 'stadt', 'meer', 'wald', 'berge', 'fluss'];
const TREES = ['rund', 'kegel', 'pappel', 'gemischt', 'birke'];
const FRONTS = ['parkplatz', 'platz', 'rasen', 'strasse', 'teich'];
const SIGNS = ['fassade', 'dach', 'stele'];
/** Branchen → Bildgruppe */
const KIND = { tech: 'tech', telecom: 'telecom', media: 'media', banks: 'bank', realestate: 'immo', consumer: 'laden', pharma: 'labor', health: 'klinik',
  industry: 'halle', auto: 'auto', materials: 'chemie', defense: 'wehr', energy: 'energie', utilities: 'versorger', logistics: 'logistik' };
export const HQ_SECTORS = Object.keys(KIND);
export const HQ_STAGES = ['Übernommener Betrieb', 'Kleines Büro', 'Bürohaus', 'Hochhaus', 'Campus'];
const SKY = {
  morgen: ['#8db6e6', '#f7d5b4', '#fff2c4', 0.1, '#ffb070'],
  tag: ['#5b9fdf', '#cfe6f7', '#fff7d6', 0, '#ffffff'],
  abend: ['#4a4f8f', '#f2a06e', '#ffcf8a', 0.2, '#5a2d6b'],
  nacht: ['#1a2650', '#3a4c7e', '#f2f0d8', 0.48, '#0a1230'],
};
/** Börsenphase (state.market.phase, after) → Tageszeit */
export function todOf(phase, after = null) {
  if (['morgen', 'tag', 'abend', 'nacht'].includes(phase)) return phase;
  if (phase === 'preopen' || phase === 'opening') return 'morgen';
  if (phase === 'continuous') return 'tag';
  if (phase === 'closing') return 'abend';
  return after && after !== 'weekend' ? 'abend' : 'nacht';
}
/** Wetter aus der Wetterart des Spiels (offtext kontext.js) */
export function weatherOf(art) {
  if (['klar', 'wolkig', 'regen', 'schnee', 'nebel'].includes(art)) return art;
  if (['regnerisch', 'gewittrig', 'stuermisch'].includes(art)) return 'regen';
  if (['verschneit', 'frostig'].includes(art)) return 'schnee';
  if (art === 'neblig') return 'nebel';
  if (['wolkig', 'grau', 'windig'].includes(art)) return 'wolkig';
  return 'klar';
}
/** Stufe aus Angaben einer Firma: tier (0–3 Spielerfirma), status, employees, mcap, w10 */
export function hqStage({ tier = null, status = '', employees = 0, mcap = 0, w10 = false, player = false } = {}) {
  if (w10) return 4;
  if (player || tier != null) {
    const t = Number(tier) || 0;
    return t === 0 ? 0 : Math.min(4, t + 1);   // wie geo.firmStage: Stufe 0 ist der übernommene Betrieb (Paket 9)
  }
  if (employees >= 20000 || mcap >= 2e10) return 4;
  if (employees >= 6000 || mcap >= 5e9) return 3;
  if (employees >= 1500 || mcap >= 1e9) return 2;
  return 1;
}
const TIER_IDX = { 'Kleiner Mittelstand': 0, Kleinbetrieb: 0, Startup: 0, Mittelstand: 1, Konzern: 2, Indexkandidat: 3 };   // „Startup“ bis Paket 8, „Kleinbetrieb“ in Paket 8
/** Stufenzahl aus dem Stufennamen (firmgrowth: label) */
export const tierIdx = (label) => TIER_IDX[label] ?? null;

// ---------------------------------------------------------------- Zeichnen
/** Szene: sammelt Defs und Ebenen */
function scene(u) {
  const S = { u, defs: [], back: [], mid: [], yard: [], front: [], n: 0, lit: [], signs: [], glow: [] };
  S.id = (k) => `${u}${k}${S.n++}`;
  return S;
}
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${fill}"${extra}/>`;
// Vieleck am rechten Bildrand abschneiden (Sutherland-Hodgman an x = W0), damit nichts über das Bild hinausragt
const clipR = (pts) => {
  if (pts.every(([x]) => x <= W0)) return pts;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ia = a[0] <= W0, ib = b[0] <= W0;
    if (ia) out.push(a);
    if (ia !== ib) out.push([W0, a[1] + (b[1] - a[1]) * (W0 - a[0]) / (b[0] - a[0])]);
  }
  return out.length >= 3 ? out : [[W0, 0], [W0, 0], [W0, 0]];
};
const poly = (pts, fill, extra = '') => `<path d="M${clipR(pts).map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L')}Z" fill="${fill}"${extra}/>`;
const circ = (x, y, r, fill, extra = '') => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${fill}"${extra}/>`;
const lin = (x1, y1, x2, y2, st, w = 1, extra = '') => `<path d="M${n1(x1)} ${n1(y1)}L${n1(x2)} ${n1(y2)}" stroke="${st}" stroke-width="${w}"${extra}/>`;

/** Fenstermuster als <pattern>; gibt die Füllung zurück und merkt Zellen für beleuchtete Fenster */
function windows(S, P, x, y, w, h, kind, { cw = 10, ch = 11, glass = P.glass, frame = null } = {}) {
  const id = S.id('w');
  const g = glass[0], gd = glass[1];
  let cell;
  if (kind === 'band') { ch = Math.max(8, ch); cell = rect(0, ch * 0.28, cw, ch * 0.44, g) + rect(0, ch * 0.28, cw, 1, gd); }
  else if (kind === 'streifen') cell = rect(cw * 0.3, ch * 0.12, cw * 0.4, ch * 0.76, g) + rect(cw * 0.3, ch * 0.12, cw * 0.4, 1.2, gd);
  else if (kind === 'versetzt') { ch *= 2; cell = rect(cw * 0.15, ch * 0.08, cw * 0.4, ch * 0.34, g) + rect(cw * 0.5, ch * 0.58, cw * 0.4, ch * 0.34, g); }
  else if (kind === 'bogen') cell = `<path d="M${n1(cw * 0.25)} ${n1(ch * 0.85)}V${n1(ch * 0.4)}A${n1(cw * 0.25)} ${n1(cw * 0.25)} 0 0 1 ${n1(cw * 0.75)} ${n1(ch * 0.4)}V${n1(ch * 0.85)}Z" fill="${g}"/>`;
  else if (kind === 'vorhang') cell = rect(0, 0, cw, ch, g) + rect(0, 0, cw, 0.8, gd) + rect(0, 0, 0.8, ch, gd) + rect(cw * 0.15, ch * 0.15, cw * 0.3, ch * 0.5, lt(g, 0.35), ' opacity=".5"');
  else cell = rect(cw * 0.18, ch * 0.18, cw * 0.64, ch * 0.6, g) + rect(cw * 0.18, ch * 0.18, cw * 0.64, 1.1, gd);
  if (frame) cell += rect(0, ch - 1, cw, 1, frame, ' opacity=".35"');
  S.defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" x="${n1(x)}" y="${n1(y)}" width="${n1(cw)}" height="${n1(ch)}">${cell}</pattern>`);
  S.lit.push({ x, y, w, h, cw, ch, kind });
  return `url(#${id})`;
}
/** Quader mit Front, Seitenfläche und Fensterfeld */
function block(S, P, x, y, w, h, o = {}) {
  const wall = o.wall ?? P.wall, side = dk(wall, 0.22), d = o.depth ?? Math.min(10, w * 0.12);
  const out = [];
  out.push(poly([[x + w, y], [x + w + d, y - d * 0.5], [x + w + d, y + h - d * 0.5], [x + w, y + h]], side));
  out.push(rect(x, y, w, h, o.grad ? `url(#${o.grad})` : wall));
  if (o.win !== false) {
    const m = o.margin ?? 4, top = o.top ?? 5, bot = o.bottom ?? (o.door ? 12 : 4);
    const ww = w - m * 2, wh = h - top - bot;
    if (ww > 6 && wh > 6) out.push(rect(x + m, y + top, ww, wh, windows(S, P, x + m, y + top, ww, wh, o.wk ?? P.win, { cw: o.cw ?? P.cw, ch: o.ch ?? P.ch, glass: o.glass ?? P.glass, frame: o.frame })));
  }
  if (o.door) { const dw = Math.min(16, w * 0.3); out.push(rect(x + w / 2 - dw / 2, y + h - 11, dw, 11, dk(P.glass[1], 0.2)) + rect(x + w / 2 - dw / 2 - 2, y + h - 13, dw + 4, 2.4, P.trim)); }
  out.push(rect(x, y, w, 1.6, dk(wall, 0.12)));
  return out.join('');
}
/** Dach auf einem Quader */
function roof(S, P, x, y, w, kind, R) {
  const c = P.roof, out = [];
  if (kind === 'giebel') out.push(poly([[x - 3, y], [x + w / 2, y - Math.min(26, w * 0.35)], [x + w + 3, y]], c), poly([[x + w / 2, y - Math.min(26, w * 0.35)], [x + w + 3, y], [x + w + 9, y - 4], [x + w / 2 + 6, y - Math.min(26, w * 0.35) - 3]], dk(c, 0.2)));
  else if (kind === 'pult') out.push(poly([[x - 2, y], [x - 2, y - 12], [x + w + 2, y - 4], [x + w + 2, y]], c));
  else if (kind === 'tonne') out.push(`<path d="M${n1(x)} ${n1(y)}Q${n1(x + w / 2)} ${n1(y - Math.min(22, w * 0.3))} ${n1(x + w)} ${n1(y)}Z" fill="${c}"/>`);
  else if (kind === 'gruen') { out.push(rect(x - 1, y - 4, w + 2, 4, '#6c8f4e')); for (let i = 0; i < Math.floor(w / 9); i++) out.push(circ(x + 4 + i * 9 + R.range(0, 3), y - 5, R.range(2.5, 4.5), R.pick(['#7fa65a', '#5f8a45', '#93b86a']))); }
  else if (kind === 'solar') { out.push(rect(x - 1, y - 2, w + 2, 2, P.trim)); for (let i = 0; i < Math.floor((w - 4) / 11); i++) out.push(poly([[x + 3 + i * 11, y - 2], [x + 6 + i * 11, y - 8], [x + 13 + i * 11, y - 8], [x + 10 + i * 11, y - 2]], '#2e4a78')); }
  else if (kind === 'stufen') { out.push(rect(x + w * 0.12, y - 8, w * 0.76, 8, dk(P.wall, 0.08)), rect(x + w * 0.28, y - 14, w * 0.44, 6, dk(P.wall, 0.14))); }
  else if (kind === 'spitze') { out.push(poly([[x + w * 0.2, y], [x + w / 2, y - Math.min(30, w * 0.5)], [x + w * 0.8, y]], c), lin(x + w / 2, y - Math.min(30, w * 0.5), x + w / 2, y - Math.min(30, w * 0.5) - 10, dk(c, 0.3), 1.4)); }
  else out.push(rect(x - 1.5, y - 3, w + 3, 3, P.trim));
  return out.join('');
}
/** Firmenschild: Logo (Innenleben viewBox 0 0 40 40) oder Platte mit Kürzel */
function sign(S, P, x, y, s, o) {
  const out = [rect(x - 1.5, y - 1.5, s + 3, s + 3, '#ffffff', ` rx="${n1(s * 0.22)}" opacity=".9"`)];
  if (o.logo) out.push(`<svg x="${n1(x)}" y="${n1(y)}" width="${n1(s)}" height="${n1(s)}" viewBox="0 0 40 40">${o.logo}</svg>`);
  else out.push(rect(x, y, s, s, P.brand, ` rx="${n1(s * 0.2)}"`), `<text x="${n1(x + s / 2)}" y="${n1(y + s * 0.66)}" font-size="${n1(s * (o.label.length > 3 ? 0.32 : 0.42))}" font-weight="700" text-anchor="middle" fill="#fff" font-family="system-ui,sans-serif">${esc(o.label)}</text>`);
  S.signs.push({ x: x + s / 2, y: y + s / 2, r: s * 0.9 });
  return out.join('');
}
function tree(R, x, kind, s = 1, base = GY) {
  const k = kind === 'gemischt' ? R.pick(['rund', 'kegel', 'pappel', 'birke']) : kind;
  const g = R.pick(['#5d8a4a', '#6f9a52', '#4f7d48', '#7aa35c', '#3f6e45']);
  const h = R.range(14, 22) * s;
  if (k === 'kegel') return rect(x - 1, base - 4 * s, 2 * s, 4 * s, '#6b4f3a') + poly([[x - 7 * s, base - 3 * s], [x, base - h - 4], [x + 7 * s, base - 3 * s]], g);
  if (k === 'pappel') return rect(x - 1, base - 4 * s, 2 * s, 4 * s, '#6b4f3a') + `<ellipse cx="${n1(x)}" cy="${n1(base - h * 0.7)}" rx="${n1(4 * s)}" ry="${n1(h * 0.6)}" fill="${g}"/>`;
  if (k === 'birke') return rect(x - 0.8, base - h * 0.6, 1.6 * s, h * 0.6, '#e9e6dc') + circ(x - 3 * s, base - h * 0.75, 5 * s, lt(g, 0.15)) + circ(x + 3 * s, base - h * 0.85, 5 * s, g);
  return rect(x - 1.2, base - 6 * s, 2.4 * s, 6 * s, '#6b4f3a') + circ(x, base - h * 0.6, 7 * s, g) + circ(x - 3 * s, base - h * 0.5, 4 * s, lt(g, 0.12));
}
function car(R, x, y, c = null, s = 1) {
  const col = c ?? R.pick(['#c0392b', '#2e86c1', '#f4d03f', '#ecf0f1', '#34495e', '#7d3c98', '#27ae60']);
  return `<path d="M${n1(x)} ${n1(y)}h${n1(16 * s)}v${n1(-4 * s)}l${n1(-3 * s)}${n1(-1 * s)}l${n1(-3 * s)}${n1(-3.5 * s)}h${n1(-6 * s)}l${n1(-3 * s)}${n1(3.5 * s)}l${n1(-1 * s)}${n1(1 * s)}z" fill="${col}"/>${circ(x + 4 * s, y, 1.8 * s, '#222')}${circ(x + 12 * s, y, 1.8 * s, '#222')}`;
}
function truck(R, x, y, c) {
  return rect(x, y - 14, 26, 12, c) + rect(x + 26, y - 10, 9, 8, dk(c, 0.15)) + rect(x + 28, y - 9, 5, 3.5, '#bcd4e6') + circ(x + 6, y - 1.5, 2.4, '#222') + circ(x + 30, y - 1.5, 2.4, '#222') + circ(x + 18, y - 1.5, 2.4, '#222');
}
function turbine(x, base, h, c = '#f4f6f7', ang = 0) {
  const hx = x, hy = base - h;
  const blades = [0, 120, 240].map((a) => `<path d="M${hx} ${hy}l-1.3 -1L${hx} ${n1(hy - h * 0.42)}l1.3 1z" fill="${c}" transform="rotate(${a + ang} ${hx} ${hy})"/>`).join('');
  return `<path d="M${n1(x - 1.6)} ${base}L${n1(x - 0.7)} ${n1(hy)}h1.4L${n1(x + 1.6)} ${base}z" fill="${c}"/><g class="hq-rotor" style="transform-origin:${hx}px ${n1(hy)}px">${blades}</g>${circ(hx, hy, 1.5, dk(c, 0.2))}`;
}
function tank(x, base, w, h, c) {
  return rect(x, base - h, w, h, c) + `<ellipse cx="${n1(x + w / 2)}" cy="${n1(base - h)}" rx="${n1(w / 2)}" ry="${n1(w * 0.14)}" fill="${lt(c, 0.2)}"/>` + rect(x + w * 0.7, base - h, w * 0.12, h, dk(c, 0.12));
}
function chimney(S, x, base, h, c, smoke = true) {
  let s = rect(x, base - h, 6, h, c) + rect(x - 0.8, base - h, 7.6, 3, dk(c, 0.2)) + rect(x, base - h + 6, 6, 2, '#c0392b', ' opacity=".7"');
  if (smoke) s += `<g class="hq-smoke" opacity=".55">${circ(x + 4, base - h - 6, 4, '#dfe3e6')}${circ(x + 9, base - h - 12, 5.5, '#e8ebed')}${circ(x + 16, base - h - 17, 6.5, '#eef0f2')}</g>`;
  return s;
}
function mast(x, base, h, c = '#7f8c8d') {
  let s = `<path d="M${n1(x - h * 0.12)} ${base}L${x} ${n1(base - h)}L${n1(x + h * 0.12)} ${base}" fill="none" stroke="${c}" stroke-width="1.3"/>`;
  for (let i = 1; i < 6; i++) { const y = base - (h * i) / 6, hw = h * 0.12 * (1 - i / 6); s += lin(x - hw, y, x + hw, y - h / 12, c, 0.8); }
  return s + rect(x - 2, base - h * 0.78, 4, 5, '#bdc3c7') + rect(x - 2.5, base - h * 0.6, 5, 4, '#bdc3c7') + circ(x, base - h, 1.4, '#e74c3c');
}
function dish(x, y, s, c = '#ecf0f1') { return `<path d="M${n1(x - s)} ${n1(y)}A${n1(s)} ${n1(s * 0.8)} 0 0 0 ${n1(x + s)} ${n1(y - s * 0.6)}Z" fill="${c}"/>` + lin(x, y - s * 0.2, x + s * 0.6, y - s * 0.9, dk(c, 0.3), 0.8) + rect(x - 0.8, y, 1.6, s * 0.7, dk(c, 0.3)); }
function crane(S, R, x, base, h, c) {
  const top = base - h, jl = R.range(46, 70), cl = 18;
  let s = '';
  s += rect(x - 2.5, top, 5, h, 'none', ` stroke="${c}" stroke-width="1"`);
  for (let y = top + 5; y < base; y += 6) s += lin(x - 2.5, y, x + 2.5, y - 5, c, 0.7);
  s += rect(x - cl, top - 3, cl + jl, 3, c) + lin(x, top - 3, x, top - 12, c, 1.4) + lin(x, top - 12, x + jl * 0.7, top - 3, c, 0.7) + lin(x, top - 12, x - cl, top - 3, c, 0.7);
  s += rect(x - cl, top, 8, 6, '#7f8c8d') + rect(x + 3, top, 6, 5, '#f4d03f');
  const hx = x + jl * R.range(0.45, 0.85), hy = top + R.range(22, Math.max(24, h * 0.6));
  s += lin(hx, top, hx, hy, '#555', 0.6) + rect(hx - 6, hy, 12, 4, R.pick(['#e67e22', '#95a5a6', '#2e86c1']));
  return `<g class="hq-crane">${s}</g>`;
}
function scaffold(x, y, w, h) {
  let s = rect(x - 3, y - 3, w + 6, h + 3, '#d5dbe0', ' opacity=".35"');
  for (let xi = x - 3; xi <= x + w + 3; xi += 9) s += lin(xi, y - 3, xi, y + h, '#8a7b65', 1);
  for (let yi = y + h; yi >= y - 3; yi -= 10) s += lin(x - 3, yi, x + w + 3, yi, '#a08b6a', 1.4);
  for (let xi = x - 3; xi < x + w; xi += 18) s += lin(xi, y + h, xi + 9, y + h - 10, '#8a7b65', 0.6);
  return `<g class="hq-scaff">${s}</g>`;
}

// ---------------------------------------------------------------- Hintergrund
function background(S, P, R, tod, bg) {
  const [top, bot, sun, , ] = SKY[tod];
  const sky = S.id('s');
  S.defs.push(`<linearGradient id="${sky}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bot}"/></linearGradient>`);
  const out = [rect(0, 0, W0, H0, `url(#${sky})`)];
  if (tod === 'nacht') { for (let i = 0; i < 18; i++) out.push(circ(R.range(4, 316), R.range(4, 80), R.range(0.4, 1.1), '#fffbe6', ` opacity="${n1(R.range(0.4, 0.95))}"`)); const mx = R.range(40, 280), my = R.range(18, 40); out.push(circ(mx, my, 9, sun) + circ(mx + 4, my - 3, 8, top, ' opacity=".85"')); }
  else { const sx = tod === 'morgen' ? R.range(30, 90) : tod === 'abend' ? R.range(230, 290) : R.range(70, 250), sy = tod === 'tag' ? R.range(22, 40) : R.range(70, 96); out.push(circ(sx, sy, 22, sun, ' opacity=".25"') + circ(sx, sy, 11, sun)); }
  // Wolken
  const nc = P.weather === 'klar' ? R.int(0, 2) : P.weather === 'nebel' ? 1 : R.int(3, 5);
  const cc = P.weather === 'klar' ? '#ffffff' : P.weather === 'regen' ? '#9aa4ad' : '#d7dde2';
  for (let i = 0; i < nc; i++) { const x0 = R.range(10, 290), y = R.range(14, 64), s = R.range(0.7, 1.4), x = Math.min(x0, W0 - 31 * s); out.push(`<g opacity="${tod === 'nacht' ? 0.35 : 0.85}">${circ(x, y, 9 * s, cc)}${circ(x + 10 * s, y - 4 * s, 11 * s, cc)}${circ(x + 22 * s, y, 8 * s, cc)}${rect(x - 2 * s, y, 32 * s, 8 * s, cc, ` rx="${n1(4 * s)}"`)}</g>`); }
  // Ferne
  const far = mix(P.hill, bot, 0.45);
  if (bg === 'berge') { let x = -20; while (x < W0) { const w = R.range(50, 90), h = R.range(40, 70); out.push(poly([[x, GY - 18], [x + w / 2, GY - 18 - h], [x + w, GY - 18]], mix('#7a8a9a', bot, 0.35)), poly([[x + w / 2 - w * 0.12, GY - 18 - h * 0.76], [x + w / 2, GY - 18 - h], [x + w / 2 + w * 0.12, GY - 18 - h * 0.76]], '#f4f6f8')); x += w * R.range(0.55, 0.8); } }
  if (bg === 'stadt') { let x = R.range(-10, 4); while (x < W0) { const w = Math.min(R.range(14, 30), W0 - x), h = R.range(24, 62); out.push(rect(x, GY - 14 - h, w, h + 14, mix('#8e99a8', bot, 0.4))); if (R.chance(0.4)) out.push(rect(x + w / 2 - 0.5, GY - 14 - h - 8, 1, 8, mix('#8e99a8', bot, 0.4))); x += w + R.range(1, 6); } }
  if (bg === 'meer') out.push(rect(0, GY - 26, W0, 26, mix('#4f8fbf', bot, 0.25)), rect(0, GY - 26, W0, 1.5, lt('#4f8fbf', 0.4)), `<path d="M${n1(R.range(20, 260))} ${GY - 22}l8 0l-2 3h-5z" fill="#fff"/>`);
  const hillD = (y0, amp, seed) => { let d = `M0 ${GY}L0 ${n1(y0)}`; for (let x = 0; x < W0; x += 40) d += `Q${n1(x + 20)} ${n1(y0 - amp * (0.4 + ((seed * (x + 7)) % 13) / 13))} ${n1(x + 40)} ${n1(y0 + ((seed * x) % 5) - 2)}`; return `${d}L${W0} ${GY}Z`; };
  if (bg === 'huegel' || bg === 'fluss' || bg === 'wald') out.push(`<path d="${hillD(GY - 30, 22, R.int(3, 11))}" fill="${far}"/>`);
  out.push(`<path d="${hillD(GY - 16, bg === 'huegel' ? 16 : 8, R.int(3, 11))}" fill="${mix(P.hill, bot, 0.15)}"/>`);
  if (bg === 'wald') for (let x = R.range(0, 8); x < W0; x += R.range(7, 12)) out.push(poly([[x - 5, GY - 12], [x, GY - 12 - R.range(12, 20)], [x + 5, GY - 12]], mix('#3f6e45', bot, 0.25)));
  if (bg === 'fluss') out.push(`<path d="M0 ${GY - 8}Q${n1(R.range(80, 140))} ${GY - 14} ${n1(R.range(170, 220))} ${GY - 9}T${W0} ${GY - 10}V${GY - 4}H0Z" fill="${mix('#5d9ccf', bot, 0.2)}"/>`);
  return out.join('');
}
function ground(S, P, R, front, trees) {
  const g = S.id('g');
  S.defs.push(`<linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.grass}"/><stop offset="1" stop-color="${dk(P.grass, 0.18)}"/></linearGradient>`);
  const out = [rect(0, GY, W0, H0 - GY, `url(#${g})`)];
  if (front === 'strasse' || front === 'parkplatz') out.push(rect(0, GY + 18, W0, 14, '#5d6168'), `<path d="M0 ${GY + 25}H${W0}" stroke="#f2f2f2" stroke-width="1" stroke-dasharray="8 7"/>`);
  if (front === 'parkplatz') { out.push(rect(R.range(8, 40), GY + 2, 110, 14, '#7d828a')); for (let i = 0; i < R.int(2, 5); i++) out.push(car(R, 24 + i * 21, GY + 14, null, 0.9)); }
  if (front === 'platz') { out.push(rect(70, GY + 1, 180, 16, '#d8d2c4')); for (let x = 74; x < 248; x += 12) out.push(lin(x, GY + 1, x, GY + 17, '#c6bfae', 0.6)); out.push(circ(160, GY + 9, 5, '#9fc4dd'), circ(160, GY + 9, 2, '#e8f4fb')); }
  if (front === 'teich') out.push(`<ellipse cx="${n1(R.range(60, 260))}" cy="${GY + 16}" rx="34" ry="6" fill="#7fb6d8"/>`);
  if (front === 'rasen') for (let i = 0; i < 9; i++) out.push(circ(R.range(10, 310), R.range(GY + 4, GY + 34), R.range(0.8, 1.6), R.pick(['#f7dc6f', '#ffffff', '#e59866'])));
  const nT = trees === 'birke' ? R.int(2, 4) : R.int(2, 5);
  for (let i = 0; i < nT; i++) { const x = R.chance(0.5) ? R.range(4, 46) : R.range(272, 316); S.front.push(tree(R, x, trees, R.range(0.8, 1.15))); }
  return out.join('');
}

// ---------------------------------------------------------------- Gebäude je Stufe
function mainBuilding(S, P, R, stage, kind, o) {
  const cx = 160 + R.range(-18, 18);
  const parts = [];
  let box;   // Hauptkörper {x, y, w, h}
  const classic = kind === 'bank' || P.style === 'klassisch';
  const wk = classic ? 'bogen' : kind === 'tech' || kind === 'media' || kind === 'telecom' ? (P.win === 'bogen' ? 'vorhang' : P.win) : P.win;
  if (stage === 0) {
    const w = R.range(56, 70), h = R.range(32, 40), x = cx - w / 2 - 14;
    parts.push(block(S, P, x, GY - h, w, h, { wk: R.pick(['raster', 'streifen', 'bogen']), cw: 14, ch: 14, top: 6, bottom: 8, door: true, depth: 5 }));
    // übernommener kleiner Betrieb: Bürotrakt (meist Flach- oder Pultdach) und daneben eine Werkhalle mit Rolltor
    parts.push(roof(S, P, x, GY - h, w, R.pick(['flach', 'pult', 'flach', 'giebel']), R));
    const gw = 46, gx = x + w + 3;
    parts.push(rect(gx, GY - 30, gw, 30, '#b9bdb9') + rect(gx + 8, GY - 23, gw - 16, 23, '#a7adb3'));
    for (let x2 = gx + 2; x2 < gx + gw - 1; x2 += 3) parts.push(lin(x2, GY - 30, x2, GY - 24, '#a3a8a4', 0.5));
    for (let y = GY - 21; y < GY; y += 3) parts.push(lin(gx + 8, y, gx + gw - 8, y, '#8b9198', 0.7));
    parts.push(rect(gx - 1, GY - 32, gw + 2, 3, dk('#b9bdb9', 0.25)));
    parts.push(car(R, gx + gw + 4, GY + 6, null, 1));
    // Palette mit Kisten vor der Halle
    if (R.chance(0.6)) parts.push(`<g opacity=".95">${rect(gx - 12, GY - 2, 11, 2, '#a5794a')}${rect(gx - 11, GY - 7, 4, 5, '#c49a62')}${rect(gx - 6.5, GY - 6, 4.5, 4, '#b98c55')}</g>`);
    box = { x, y: GY - h, w, h, gx, gw };
  } else if (stage === 1) {
    const w = R.range(78, 96), h = R.range(52, 66), x = cx - w / 2;
    parts.push(block(S, P, x, GY - h, w, h, { wk, door: true, depth: 7 }));
    parts.push(roof(S, P, x, GY - h, w, R.pick(P.roofs1), R));
    if (R.chance(0.5)) parts.push(rect(x + 4, GY - 16, w - 8, 3, P.accent));
    box = { x, y: GY - h, w, h };
  } else if (stage === 2) {
    const w = R.range(96, 118), h = R.range(78, 98), x = cx - w / 2;
    if (classic) parts.push(columns(S, P, x, GY - h, w, h));
    else parts.push(block(S, P, x, GY - h, w, h, { wk, door: true, depth: 9 }));
    parts.push(roof(S, P, x, GY - h, w, classic ? 'stufen' : R.pick(P.roofs2), R));
    if (R.chance(0.55)) { const ww = R.range(34, 46), wx = R.chance(0.5) ? x - ww + 2 : x + w + 8, wh = h * R.range(0.4, 0.6); parts.unshift(block(S, P, wx, GY - wh, ww, wh, { wk, wall: lt(P.wall, 0.06), depth: 5 }) + roof(S, P, wx, GY - wh, ww, 'flach', R)); }
    box = { x, y: GY - h, w, h };
  } else {
    // Hochhaus (3) bzw. Campus (4): Sockel, Turm, beim Campus Flügel
    const pw = R.range(120, 150), ph = R.range(22, 30), px = cx - pw / 2;
    const tw = R.range(50, 68), th = Math.min(GY - ph - 30, stage === 4 ? R.range(112, 126) : R.range(96, 116)), tx = cx - tw / 2 + R.range(-14, 14);
    if (stage === 4) {
      const wingH = R.range(38, 52);
      parts.push(block(S, P, 6 + R.range(0, 10), GY - wingH, R.range(64, 80), wingH, { wk: P.win2, wall: lt(P.wall, 0.08), depth: 6 }) + roof(S, P, 10, GY - wingH, 70, R.pick(['gruen', 'solar', 'flach']), R));
      parts.push(block(S, P, 232 - R.range(0, 10), GY - wingH * 0.9, R.range(64, 80), wingH * 0.9, { wk: P.win2, wall: lt(P.wall, 0.04), depth: 6 }));
      if (R.chance(0.6)) { const t2w = tw * 0.7, t2h = th * R.range(0.55, 0.75), t2x = tx + (R.chance(0.5) ? -t2w - 6 : tw + 10); parts.push(block(S, P, t2x, GY - t2h, t2w, t2h, { wk, glass: P.glass2, depth: 6 }) + roof(S, P, t2x, GY - t2h, t2w, 'flach', R)); }
    }
    if (classic) parts.push(columns(S, P, px, GY - ph - 10, pw, ph + 10));
    else parts.push(block(S, P, px, GY - ph, pw, ph, { wk: 'band', door: true, depth: 8, wall: dk(P.wall, 0.04) }));
    const tg = S.id('t');
    S.defs.push(`<linearGradient id="${tg}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${lt(P.tower, 0.12)}"/><stop offset="1" stop-color="${dk(P.tower, 0.08)}"/></linearGradient>`);
    parts.push(block(S, P, tx, GY - ph - th, tw, th, { wk: P.towerWin, grad: tg, wall: P.tower, depth: 10, cw: P.towerWin === 'vorhang' ? 8 : 9, ch: 9, glass: P.towerGlass }));
    const rk = R.pick(['flach', 'spitze', 'stufen', 'pult', 'helipad', 'krone']);
    const ry = GY - ph - th;
    if (rk === 'helipad') parts.push(rect(tx - 2, ry - 3, tw + 4, 3, P.trim) + circ(tx + tw / 2, ry - 4, Math.min(12, tw * 0.22), '#4d5560') + `<text x="${n1(tx + tw / 2)}" y="${n1(ry - 1.5)}" font-size="7" font-weight="700" text-anchor="middle" fill="#f4d03f" font-family="system-ui,sans-serif">H</text>`);
    else if (rk === 'krone') { for (let i = 0; i < 5; i++) parts.push(rect(tx + 2 + i * (tw - 4) / 5, ry - 10, (tw - 4) / 5 - 2, 10, lt(P.tower, 0.2))); }
    else parts.push(roof(S, P, tx, ry, tw, rk, R));
    box = { x: tx, y: ry, w: tw, h: th + ph, px, pw, ph };
  }
  return { html: parts.join(''), box, cx };
}
/** Klassische Fassade mit Säulen und Giebel (Banken, klassischer Stil) */
function columns(S, P, x, y, w, h) {
  const stone = lt(P.wall, 0.1), shade = dk(stone, 0.18);
  const out = [rect(x, y, w, h, stone), poly([[x + w, y], [x + w + 8, y - 4], [x + w + 8, y + h - 4], [x + w, y + h]], shade)];
  const n = Math.max(4, Math.round(w / 16));
  for (let i = 0; i < n; i++) { const cx = x + 6 + (i * (w - 12)) / (n - 1); out.push(rect(cx - 2.6, y + 10, 5.2, h - 14, lt(stone, 0.25)), rect(cx - 2.6, y + 10, 1.2, h - 14, shade, ' opacity=".5"')); }
  out.push(rect(x - 3, y + 6, w + 6, 4, P.trim), rect(x - 3, y + h - 4, w + 6, 4, shade));
  out.push(poly([[x - 4, y + 6], [x + w / 2, y - Math.min(18, w * 0.16)], [x + w + 4, y + 6]], stone), poly([[x + w * 0.3, y + 3], [x + w / 2, y - Math.min(18, w * 0.16) + 6], [x + w * 0.7, y + 3]], shade, ' opacity=".35"'));
  out.push(rect(x + w / 2 - 7, y + h - 18, 14, 14, dk(P.glass[1], 0.25)));
  S.lit.push({ x: x + 8, y: y + 14, w: w - 16, h: h - 22, cw: (w - 16) / (n - 1), ch: (h - 22) / 2, kind: 'saeule' });
  return out.join('');
}

// ---------------------------------------------------------------- Branchenmodule
function sectorModule(S, P, R, stage, kind, b, cx) {
  const L = [], left = b.x - 8, right = b.x + b.w + (stage >= 3 ? 14 : 12);
  const big = stage >= 2, sc = [0.55, 0.75, 1, 1.15, 1.3][stage];
  const roofY = b.y, side = (w) => (R.chance(0.5) && left - w > 2 ? left - w : Math.min(W0 - w - 2, right));
  if (kind === 'tech') {
    L.push(mast(b.x + b.w * R.range(0.2, 0.8), roofY - 2, 14 * sc + 6, '#7f8c8d'));
    if (stage >= 1) L.push(dish(b.x + b.w * R.range(0.15, 0.4), roofY - 2, 4 * sc + 2));
    if (big) { const w = 46 * sc, x = side(w); L.push(block(S, P, x, GY - 20 * sc, w, 20 * sc, { win: false, wall: '#cfd6dc', depth: 4 })); for (let i = 0; i < 5; i++) L.push(rect(x + 4 + i * (w - 8) / 5, GY - 15 * sc, (w - 8) / 5 - 2, 10 * sc, '#55606b')); }
  } else if (kind === 'telecom') {
    L.push(mast(stage >= 2 ? side(10) + 5 : b.x + b.w + 14, GY, 48 * sc + 20, '#c0392b'));
    L.push(dish(b.x + b.w * 0.3, roofY - 2, 5 * sc + 2), dish(b.x + b.w * 0.7, roofY - 2, 3.5 * sc + 2));
  } else if (kind === 'media') {
    const w = Math.min(b.w - 8, 50 * sc), h = w * 0.55, x = b.x + (b.w - w) / 2, y = b.y + Math.min(14, b.h * 0.2);
    const sg = S.id('m');
    S.defs.push(`<linearGradient id="${sg}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${P.brand}"/><stop offset="1" stop-color="${mix(P.brand, '#2c2a6b', 0.6)}"/></linearGradient>`);
    L.push(rect(x - 2, y - 2, w + 4, h + 4, '#222'), rect(x, y, w, h, `url(#${sg})`), poly([[x + w * 0.44, y + h * 0.3], [x + w * 0.44, y + h * 0.7], [x + w * 0.62, y + h * 0.5]], '#ffffff', ' opacity=".9"'));
    S.glow.push({ x: x + w / 2, y: y + h / 2, r: w * 0.7, c: P.brand });
    if (big) { const x2 = side(40 * sc); L.push(`<path d="M${n1(x2)} ${GY}A${n1(20 * sc)} ${n1(20 * sc)} 0 0 1 ${n1(x2 + 40 * sc)} ${GY}Z" fill="${lt(P.wall, 0.15)}"/>`, dish(x2 + 20 * sc, GY - 20 * sc, 5)); }
  } else if (kind === 'bank') {
    if (stage >= 3) L.push(`<path d="M${n1(b.px + b.pw * 0.12)} ${n1(GY - b.ph - 10)}A16 12 0 0 1 ${n1(b.px + b.pw * 0.12 + 32)} ${n1(GY - b.ph - 10)}Z" fill="${mix('#6aa58c', P.wall, 0.3)}"/>`);
    if (stage <= 1) L.push(rect(b.x + 6, b.y + b.h - 26, b.w - 12, 3, P.trim), rect(b.x + b.w / 2 - 6, b.y + b.h - 18, 12, 6, '#d4ac0d'));
  } else if (kind === 'immo') {
    const n = stage >= 2 ? 2 : 1;
    for (let i = 0; i < n; i++) { const w = 34 * sc, h = (40 + i * 12) * sc, x = side(w); L.push(block(S, P, x, GY - h, w, h, { wk: 'raster', wall: R.pick(['#e8d5b7', '#d6e4e0', '#f0e2d0', '#d9d0e3']), cw: 8, ch: 9, depth: 5 })); for (let y = GY - h + 9; y < GY - 6; y += 9) L.push(rect(x - 1, y, w + 2, 1.4, '#7f8c8d')); }
    if (!S.hasCrane) L.push(rect(b.x + b.w + 2, GY - 24, 2, 24, '#7f8c8d') + poly([[b.x + b.w + 4, GY - 24], [b.x + b.w + 18, GY - 20], [b.x + b.w + 4, GY - 16]], P.accent));
  } else if (kind === 'laden') {
    const w = Math.min(b.w - 4, 70), x = b.x + (b.w - w) / 2, y = GY - 16;
    const ag = S.id('a');
    S.defs.push(`<pattern id="${ag}" patternUnits="userSpaceOnUse" width="8" height="6"><rect width="4" height="6" fill="${P.brand}"/><rect x="4" width="4" height="6" fill="#ffffff"/></pattern>`);
    L.push(rect(x, y - 2, w, 18, dk(P.glass[1], 0.1)), rect(x + 2, y, w - 4, 14, lt(P.glass[0], 0.2)), `<path d="M${n1(x - 3)} ${n1(y - 8)}h${n1(w + 6)}l-4 7h${n1(-w + 2)}z" fill="url(#${ag})"/>`);
    if (big) { const sx = side(30); L.push(tank(sx, GY, 12, 34 * sc, '#d5c7a3'), tank(sx + 15, GY, 12, 28 * sc, '#cdbf9b')); }
    S.front.push(`<g>${rect(x + w + 6, GY + 4, 7, 5, 'none', ' stroke="#7f8c8d" stroke-width=".8"')}${circ(x + w + 8, GY + 10, 0.9, '#555')}${circ(x + w + 12, GY + 10, 0.9, '#555')}</g>`);
  } else if (kind === 'labor' || kind === 'klinik') {
    const w = 52 * sc, h = 30 * sc, x = side(w);
    L.push(block(S, P, x, GY - h, w, h, { wk: 'band', wall: '#f4f7f7', glass: ['#a8d8d0', '#4f9a8f'], depth: 5, ch: 9 }));
    L.push(rect(x, GY - h + 4, w, 2, kind === 'klinik' ? '#c0392b' : '#16a085'));
    for (let i = 0; i < 3; i++) L.push(rect(x + 6 + i * (w / 3.4), GY - h - 6, 6, 6, '#b0bec5'));
    if (kind === 'klinik') { const kx = b.x + b.w - 14, ky = b.y + 8; L.push(rect(kx, ky + 3, 10, 4, '#e74c3c'), rect(kx + 3, ky, 4, 10, '#e74c3c')); if (stage >= 3) L.push(circ(b.x + b.w / 2, b.y - 4, 9, '#4d5560')); S.front.push(rect(right, GY + 4, 22, 9, '#ffffff') + rect(right + 15, GY + 6, 5, 4, '#bcd4e6') + rect(right + 2, GY + 7, 10, 2, '#e74c3c') + circ(right + 5, GY + 13, 1.6, '#222') + circ(right + 17, GY + 13, 1.6, '#222')); }
    else if (big) { const gx = side(36 * sc); L.push(`<path d="M${n1(gx)} ${GY}V${n1(GY - 12 * sc)}Q${n1(gx + 18 * sc)} ${n1(GY - 28 * sc)} ${n1(gx + 36 * sc)} ${n1(GY - 12 * sc)}V${GY}Z" fill="#cfeee8" opacity=".85"/>`); for (let i = 1; i < 4; i++) L.push(lin(gx + i * 9 * sc, GY, gx + i * 9 * sc, GY - 18 * sc, '#8fc1b7', 0.6)); }
  } else if (kind === 'halle' || kind === 'auto' || kind === 'wehr') {
    const n = stage >= 3 ? 3 : stage >= 1 ? 2 : 1, tw = 20 * sc, h = 22 * sc, w = n * tw, x = side(w);
    let d = `M${n1(x)} ${GY}V${n1(GY - h)}`;
    for (let i = 0; i < n; i++) d += kind === 'wehr' ? `Q${n1(x + i * tw + tw / 2)} ${n1(GY - h - 12 * sc)} ${n1(x + (i + 1) * tw)} ${n1(GY - h)}` : `L${n1(x + i * tw + tw * 0.75)} ${n1(GY - h - 10 * sc)}V${n1(GY - h)}L${n1(x + (i + 1) * tw)} ${n1(GY - h)}`;
    L.push(`<path d="${d}V${GY}Z" fill="${kind === 'wehr' ? '#7d8a6a' : dk(P.wall, 0.1)}"/>`);
    if (kind !== 'wehr') for (let i = 0; i < n; i++) L.push(poly([[x + i * tw + tw * 0.75, GY - h - 10 * sc], [x + i * tw + tw * 0.75 + 1.2, GY - h - 9 * sc], [x + i * tw + tw * 0.78, GY - h]], P.glass[0]));
    L.push(rect(x + 4, GY - 12 * sc, 10 * sc, 12 * sc, '#8b9198'));
    if (kind === 'halle' || (kind === 'auto' && big)) L.push(chimney(S, x + w - 10, GY, 34 * sc + 10, '#9a8f86'), stage >= 3 ? chimney(S, x + w - 22, GY, 26 * sc + 8, '#a59a90') : '');
    if (kind === 'auto') { for (let i = 0; i < Math.min(4, stage + 2); i++) S.front.push(car(R, 70 + i * 20, GY + 13, null, 0.9)); if (big) S.yard.push(`<ellipse cx="160" cy="${GY + 12}" rx="120" ry="7" fill="none" stroke="#6f747b" stroke-width="3"/>`); }
    if (kind === 'wehr') { L.push(dish(x + w + 10, GY - 6, 7, '#b5bfa6')); S.front.push(`<path d="M0 ${GY + 3}H${W0}" stroke="#7f8c8d" stroke-width=".8" stroke-dasharray="1 3"/>`); }
  } else if (kind === 'chemie') {
    const x = side(54 * sc);
    L.push(tank(x, GY, 16 * sc, 30 * sc, '#dfe6e9'), tank(x + 19 * sc, GY, 16 * sc, 24 * sc, '#cfd8dc'), tank(x + 38 * sc, GY, 12 * sc, 36 * sc, '#e5e8e8'));
    L.push(lin(x, GY - 14 * sc, x + 52 * sc, GY - 14 * sc, '#95a5a6', 1.6), lin(x + 8, GY - 30 * sc, x + 8, b.y + b.h * 0.6, '#95a5a6', 1.2));
    if (stage >= 2) L.push(rect(x + 44 * sc, GY - 56 * sc, 3, 20 * sc, '#7f8c8d'), `<path class="hq-flame" d="M${n1(x + 45.5 * sc)} ${n1(GY - 56 * sc - 7)}q3 4 0 7q-3-3 0-7z" fill="#f39c12"/>`);
  } else if (kind === 'energie') {
    const nT = Math.min(5, stage + 2);
    for (let i = 0; i < nT; i++) { const tx = R.range(10, 310), tb = GY - R.range(8, 18), th = R.range(34, 56) * Math.min(1.1, sc + 0.2), m = th * 0.45 + 2; S.mid.push(turbine(Math.min(W0 - m, Math.max(m, tx)), tb, th, '#f4f6f7', R.int(0, 119))); }   // Rotor bleibt im Bild
    if (stage >= 1) { const x = side(40 * sc); L.push(tank(x, GY, 18 * sc, 20 * sc, '#ecf0f1'), tank(x + 21 * sc, GY, 18 * sc, 20 * sc, '#e5e8e8')); }
    if (big) for (let i = 0; i < 5; i++) S.front.push(poly([[12 + i * 18, GY + 10], [16 + i * 18, GY + 4], [28 + i * 18, GY + 4], [24 + i * 18, GY + 10]], '#2e4a78'));
  } else if (kind === 'versorger') {
    const x = side(46 * sc);
    L.push(`<path d="M${n1(x)} ${GY}C${n1(x + 8 * sc)} ${n1(GY - 22 * sc)} ${n1(x + 6 * sc)} ${n1(GY - 34 * sc)} ${n1(x + 2 * sc)} ${n1(GY - 44 * sc)}H${n1(x + 30 * sc)}C${n1(x + 26 * sc)} ${n1(GY - 34 * sc)} ${n1(x + 24 * sc)} ${n1(GY - 22 * sc)} ${n1(x + 32 * sc)} ${GY}Z" fill="#c9d1d6"/>`);
    L.push(`<g class="hq-smoke" opacity=".6">${circ(x + 16 * sc, GY - 50 * sc, 8 * sc, '#f2f4f5')}${circ(x + 24 * sc, GY - 56 * sc, 7 * sc, '#f7f8f9')}</g>`);
    if (stage >= 1) L.push(rect(x + 38 * sc, GY - 30 * sc, 2.4, 30 * sc, '#7f8c8d') + `<ellipse cx="${n1(x + 39 * sc)}" cy="${n1(GY - 34 * sc)}" rx="${n1(8 * sc)}" ry="${n1(6 * sc)}" fill="${P.accent}"/>`);
  } else if (kind === 'logistik') {
    const w = 64 * sc, h = 26 * sc, x = side(w);
    L.push(block(S, P, x, GY - h, w, h, { win: false, wall: '#b8c1c8', depth: 5 }));
    for (let i = 0; i < 4; i++) L.push(rect(x + 4 + i * (w - 8) / 4, GY - 12 * sc, (w - 8) / 4 - 3, 12 * sc, '#6f7a83'));
    const cols = ['#c0392b', '#2471a3', '#d4ac0d', '#1e8449', '#ca6f1e'];
    for (let i = 0; i < Math.min(6, stage + 3); i++) S.front.push(rect(R.range(190, 290), GY + R.range(1, 6) - (i % 2) * 7, 18, 7, R.pick(cols)));
    S.front.push(truck(R, R.range(10, 70), GY + 16, P.brand));
    if (big && P.bg === 'meer') S.back.push(`<path d="M${n1(R.range(220, 280))} ${GY - 26}v-30h26v4h-22v26" fill="none" stroke="#c0392b" stroke-width="2"/>`);
  }
  return L.join('');
}

// ---------------------------------------------------------------- Licht
function lights(S, P, R, tod, crisis) {
  const out = [];
  const share = crisis ? 0.08 : tod === 'nacht' ? 0.45 : tod === 'abend' ? 0.32 : tod === 'morgen' ? 0.14 : 0;
  if (!share) return ['', ''];
  const lc = R.pick(['#ffe39a', '#fff1c1', '#ffd27a']);
  let n = 0;
  for (const f of S.lit) {
    const cols = Math.max(1, Math.floor(f.w / f.cw)), rows = Math.max(1, Math.floor(f.h / f.ch));
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (n > 70 || !R.chance(share)) continue;
      const x = f.x + c * f.cw, y = f.y + r * f.ch;
      if (f.kind === 'band') out.push(rect(x, y + f.ch * 0.28, f.cw, f.ch * 0.44, lc));
      else if (f.kind === 'versetzt') out.push(rect(x + f.cw * 0.15, y + f.ch * 0.08, f.cw * 0.4, f.ch * 0.34, lc));
      else if (f.kind === 'streifen') out.push(rect(x + f.cw * 0.3, y + f.ch * 0.12, f.cw * 0.4, f.ch * 0.76, lc));
      else if (f.kind === 'vorhang') out.push(rect(x + 0.8, y + 0.8, f.cw - 0.8, f.ch - 0.8, lc, ' opacity=".85"'));
      else if (f.kind === 'saeule') out.push(rect(x + f.cw * 0.25, y + 3, f.cw * 0.5, f.ch - 6, lc, ' opacity=".8"'));
      else out.push(rect(x + f.cw * 0.18, y + f.ch * 0.18, f.cw * 0.64, f.ch * 0.6, lc));
      n++;
    }
  }
  const rest = [];
  if (!crisis && (tod === 'nacht' || tod === 'abend')) {
    for (const s of S.signs) out.push(circ(s.x, s.y, s.r, P.brand, ' opacity=".28"'));
    for (const gl of S.glow) out.push(circ(gl.x, gl.y, gl.r, gl.c, ' opacity=".2"'));
    for (let x = R.range(20, 40); x < W0; x += R.range(70, 110)) rest.push(rect(x, GY - 2, 1.4, 20, '#4d5560') + circ(x + 0.7, GY - 3, 6, '#ffe39a', ' opacity=".35"') + circ(x + 0.7, GY - 3, 1.6, '#fff6d6'));
  }
  return [out.join(''), rest.join('')];
}
function weatherFx(S, R, w) {
  if (w === 'regen') { const id = S.id('r'); S.defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="14" height="18"><path d="M3 0l-2 6M10 9l-2 6" stroke="#dfe9f2" stroke-width=".8" opacity=".7"/></pattern>`); return rect(0, 0, W0, H0, '#56636f', ' opacity=".14"') + rect(0, 0, W0, H0, `url(#${id})`); }
  if (w === 'schnee') { const id = S.id('n'); S.defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="22" height="20"><circle cx="4" cy="5" r="1" fill="#fff"/><circle cx="15" cy="13" r="1.3" fill="#fff"/><circle cx="10" cy="2" r=".7" fill="#fff"/></pattern>`); return rect(0, GY - 1, W0, 4, '#ffffff', ' opacity=".85"') + rect(0, GY + 3, W0, H0 - GY, '#ffffff', ' opacity=".4"') + rect(0, 0, W0, H0, `url(#${id})`); }
  if (w === 'nebel') { const id = S.id('f'); S.defs.push(`<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".05"/><stop offset=".7" stop-color="#eef1f3" stop-opacity=".7"/><stop offset="1" stop-color="#ffffff" stop-opacity=".35"/></linearGradient>`); return rect(0, 40, W0, H0 - 40, `url(#${id})`); }
  if (w === 'wolkig') return rect(0, 0, W0, H0, '#7d8a96', ' opacity=".08"');
  return '';
}

// ---------------------------------------------------------------- Merkmale aus dem Startwert
/** feste Merkmale einer Firma (bleiben beim Wachsen gleich) */
export function hqTraits(seed, sector = '') {
  const R = rng(`hq|${seed}`);
  const kind = KIND[sector] ?? 'tech';
  const style = R.pick(STYLES);
  const fac = FACADES[R.int(0, FACADES.length - 1)];
  const gl = GLASS[R.int(0, GLASS.length - 1)], gl2 = GLASS[R.int(0, GLASS.length - 1)];
  let win = R.pick(WINDOWS);
  if (kind === 'bank' && R.chance(0.6)) win = 'bogen';
  const roofK = R.pick(ROOFS);
  const bg = R.pick(BGS), trees = R.pick(TREES), front = R.pick(FRONTS), signAt = R.pick(SIGNS);
  const towerWin = kind === 'tech' || kind === 'media' || kind === 'telecom' || style === 'modern' ? R.pick(['vorhang', 'band', 'raster']) : R.pick(['raster', 'streifen', 'band', 'vorhang']);
  const hill = R.pick(['#8fb57a', '#a3bf7f', '#7fa77a', '#b4c58a', '#93ad86']);
  const grass = R.pick(['#9cc47c', '#8fbb72', '#a8c98a', '#94b97c']);
  const tower = R.chance(0.45) ? mix(gl[0], fac[0], 0.25) : fac[0];
  const sig = [style, FACADES.indexOf(fac), GLASS.indexOf(gl), win, roofK, bg, trees, front, signAt, towerWin].join('|');
  return { kind, style, fac, gl, gl2, win, roofK, bg, trees, front, signAt, towerWin, hill, grass, tower, sig, accentAlt: fac[2] };
}

// ---------------------------------------------------------------- Einstieg
const CACHE = new Map();
/**
 * Firmensitz als SVG-Text. seed: z. B. Firmen-ID oder Kürzel; stage 0–4; sector wie world.js; crisis; phase
 * (Börsenphase oder Tageszeit); weather (klar|wolkig|regen|schnee|nebel oder Wetterart des Spiels); build (Baukran);
 * brand (Markenfarbe), logo (Innenleben einer 40er-Marke), label (Kürzel), name (für die Beschreibung); w/h Anzeigegröße.
 */
export function hq(o = {}) {
  const key = JSON.stringify([o.seed, o.stage, o.sector, !!o.crisis, o.phase, o.after ?? null, o.weather ?? null, !!o.build, o.brand ?? null, o.logo ? hashStr(o.logo) : null, o.label ?? null, o.name ?? null, o.w ?? null, o.h ?? null, o.cls ?? null]);
  const hit = CACHE.get(key);
  if (hit) return hit;
  const svg = draw(o);
  if (CACHE.size > 300) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, svg);
  return svg;
}
function draw(o) {
  const stage = Math.max(0, Math.min(4, Math.round(Number(o.stage) || 0)));
  const T = hqTraits(o.seed ?? 'x', o.sector);
  const R = rng(`hq|${o.seed}|${stage}|${o.sector}`);
  const tod = todOf(o.phase, o.after);
  const weather = o.weather ? weatherOf(o.weather) : R.pick(['klar', 'klar', 'klar', 'wolkig', 'wolkig', 'regen', 'nebel']);
  const u = `hq${hashStr(`${o.seed}|${stage}|${o.sector}|${tod}|${weather}|${o.crisis ? 1 : 0}`).toString(36)}`;
  const S = scene(u);
  const brand = /^#[0-9a-f]{6}$/i.test(o.brand ?? '') ? o.brand : T.fac[2];
  const P = {
    wall: T.fac[0], roof: T.fac[1], trim: dk(T.fac[1], 0.1), accent: T.accentAlt, brand, glass: T.gl, glass2: T.gl2, win: T.win, win2: T.win === 'bogen' ? 'raster' : T.win,
    cw: T.win === 'versetzt' ? 12 : 10, ch: 11, style: T.style, hill: T.hill, grass: T.grass, tower: T.tower, towerWin: T.towerWin, towerGlass: T.style === 'oeko' ? T.gl2 : T.gl,
    weather, bg: T.bg,
    roofs1: T.roofK === 'stufen' || T.roofK === 'spitze' ? ['flach', 'giebel'] : [T.roofK, 'flach'], roofs2: T.roofK === 'giebel' ? ['flach', 'stufen'] : [T.roofK, 'flach', 'stufen'],
  };
  if (o.crisis) { P.glass = [mix(P.glass[0], '#4a525a', 0.55), dk(P.glass[1], 0.3)]; P.towerGlass = P.glass; }
  const label = String(o.label ?? '').slice(0, 4).toUpperCase() || 'AG';
  const back = background(S, P, R, tod, T.bg);
  const grd = ground(S, P, R, T.front, T.trees);
  const m = mainBuilding(S, P, R, stage, T.kind, o);
  const mod = sectorModule(S, P, R, stage, T.kind, m.box, m.cx);
  // Schild
  const b = m.box, ss = [12, 13, 16, 18, 20][stage];
  let sg = '';
  const at = stage === 0 ? 'fassade' : T.signAt;
  if (at === 'dach' && stage >= 2) sg = sign(S, P, b.x + b.w / 2 - ss / 2, b.y - ss - 6, ss, { logo: o.logo, label });
  else if (at === 'stele') { const sx = Math.min(W0 - ss - 6, b.x + b.w + 6); sg = rect(sx + ss / 2 - 1.5, GY - 14, 3, 14, '#5d6168') + sign(S, P, sx, GY - 14 - ss, ss, { logo: o.logo, label }); }
  else sg = sign(S, P, b.x + Math.max(3, b.w * 0.12), b.y + Math.min(8, b.h * 0.12) + (stage >= 3 ? 4 : 0), ss, { logo: o.logo, label });
  // Baustelle, Krise
  let extra = '';
  if (o.build) { S.hasCrane = true; const cx = b.x + b.w + 18 > 280 ? Math.max(30, b.x - 40) : b.x + b.w + 18; extra += crane(S, R, cx, GY, Math.max(60, Math.min(130, b.h + 26)), '#e5a823') + rect(cx - 16, GY - 10, 34, 10, 'none', ' stroke="#c0392b" stroke-width="1" stroke-dasharray="3 2"'); }
  if (o.crisis) { const sw = Math.min(b.w, 60), sx = b.x + b.w - sw, sh = Math.min(b.h, 70); extra += scaffold(sx, GY - sh, sw, sh) + `<path d="M${n1(b.x - 20)} ${GY + 8}H${n1(b.x + b.w + 20)}" stroke="#f1c40f" stroke-width="2.4" stroke-dasharray="5 4"/>`; }
  const [, , , amb, tint] = SKY[tod];
  const night = amb ? rect(0, 0, W0, H0, tint, ` opacity="${amb}"`) : '';
  const [lit, lamps] = lights(S, P, R, tod, !!o.crisis);
  const k = [1.42, 1.2, 1, 1, 1][stage];
  const tf = k !== 1 ? ` transform="translate(${n1(m.cx)} ${GY}) scale(${k}) translate(${n1(-m.cx)} ${-GY})"` : '';
  const wfx = weatherFx(S, R, weather);
  const crisisTint = o.crisis ? rect(0, 0, W0, H0, '#6b6f75', ' opacity=".12"') : '';
  const w = o.w ?? W0, h = o.h ?? H0;
  const desc = `${o.name ? `${o.name}: ` : ''}${HQ_STAGES[stage]}${o.crisis ? ', in der Krise' : ''}${o.build ? ', mit Baustelle' : ''}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="hq-svg${o.cls ? ` ${esc(o.cls)}` : ''}" viewBox="0 0 ${W0} ${H0}" width="${w}" height="${h}" role="img" aria-label="${esc(`Firmensitz ${desc}`)}" data-stage="${stage}" data-sig="${esc(T.sig)}"><defs>${S.defs.join('')}</defs>`
    + `${back}${S.back.join('')}${S.mid.join('')}${grd}${S.yard.join('')}<g${tf}>${mod}${m.html}${sg}${extra}</g>${S.front.join('')}${crisisTint}${wfx}${night}<g${tf}>${lit}</g>${lamps}</svg>`;
}
