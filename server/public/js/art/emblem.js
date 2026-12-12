// Clan-Wappen: eigene, handgebaute Bausteine für Wiborien (Schildform, Teilung/Muster, zwei Feldfarben, ein Zeichen
// in eigener Farbe, wahlweise Rand, Mauerkrone und Band mit dem Clan-Kürzel). Reine Funktionen ohne DOM – genutzt vom
// Client (js/clanmark.js, Wappen-Baukasten in js/clans.js) und vom Server (src/clanemblem.js: Prüfung, Standardwappen).
//
// Ein Wappen ist ein kleines Objekt aus bekannten Kennungen: { s: Form, p: Muster, c1: Feld, c2: zweite Farbe,
// m: Zeichen, mc: Farbe des Zeichens, b: Rand }. Nie freies SVG – gezeichnet wird nur aus den Tabellen hier.
// Kontrastregel (angelehnt an die heraldische Farbregel): Die beiden Feldfarben müssen sich deutlich unterscheiden, und
// das Zeichen muss sich von jeder Farbe abheben, auf der es liegt (Muster geben an, welche das sind).
// Koordinaten: Wappen im Raster 120 x 150 (Schild x 10–110, y 14–134), Zeichen im Raster 48 x 48.

const r1 = (x) => Math.round(x * 10) / 10;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- Farben
/** Palette: Kennung → [Bezeichnung, Farbwert]. Metalle (Gold, Silber, Creme) und kräftige Farben */
const COLORS = {
  gold: ['Gold', '#e3b341'], silber: ['Silber', '#e6eaf0'], creme: ['Creme', '#f3e6c8'], schwarz: ['Schwarz', '#1d2230'],
  rot: ['Rot', '#c4363b'], bordeaux: ['Bordeaux', '#7a1f33'], rose: ['Rosé', '#e88fa6'], orange: ['Orange', '#e3792c'],
  kupfer: ['Kupfer', '#b0643a'], sand: ['Sand', '#d6bd8a'], gruen: ['Grün', '#2f8a4e'], tanne: ['Tanne', '#1d4b39'],
  tuerkis: ['Türkis', '#1f9aa0'], himmel: ['Himmel', '#7db5e6'], blau: ['Blau', '#2756a8'], marine: ['Marine', '#1b2d5c'],
  purpur: ['Purpur', '#6d3a8e'], schiefer: ['Schiefer', '#5a6576'],
};
const METALS = new Set(['gold', 'silber', 'creme']);
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const LUM = Object.fromEntries(Object.entries(COLORS).map(([k, [, h]]) => { const [r, g, b] = rgb(h).map(lin); return [k, 0.2126 * r + 0.7152 * g + 0.0722 * b]; }));
/** Kontrastverhältnis zweier Palettenfarben (1–21, wie WCAG) */
export function contrast(a, b) { const x = LUM[a], y = LUM[b]; if (x === undefined || y === undefined) return 1; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/** Mindestkontrast zwischen den beiden Feldfarben und zwischen Zeichen und Untergrund */
export const FIELD_MIN = 1.45, SYMBOL_MIN = 2.1;
const hex = (id) => COLORS[id]?.[1] ?? '#888888';
/** Farbe abdunkeln (t < 0) oder aufhellen (t > 0) */
function shade(h, t) { return `#${rgb(h).map((c) => Math.round(t < 0 ? c * (1 + t) : c + (255 - c) * t).toString(16).padStart(2, '0')).join('')}`; }
/** Linienfarbe für Einzelheiten im Zeichen: dunkel auf hellen, hell auf dunklen Farben */
const detail = (id) => (LUM[id] > 0.28 ? shade(hex(id), -0.62) : shade(hex(id), 0.62));

// ---------------------------------------------------------------- Schildformen (Raster 120 x 150)
const scallop = () => {   // Rosette: zwölf Bögen um einen Kreis
  const n = 12, R = 44, cx = 60, cy = 74;
  let d = '';
  for (let k = 0; k < n; k++) {
    const a0 = ((k / n) * 2 - 0.5) * Math.PI, a1 = (((k + 1) / n) * 2 - 0.5) * Math.PI;
    const p0 = [cx + R * Math.cos(a0), cy + R * Math.sin(a0)], p1 = [cx + R * Math.cos(a1), cy + R * Math.sin(a1)];
    d += `${k ? '' : `M${r1(p0[0])} ${r1(p0[1])}`}A12 12 0 0 1 ${r1(p1[0])} ${r1(p1[1])}`;
  }
  return `${d}z`;
};
const SHAPES = {
  heater: ['Dreieckschild', 'M10 14h100v50c0 36-22 58-50 70-28-12-50-34-50-70z'],
  rund: ['Rundschild', 'M10 14h100v68a50 52 0 0 1-100 0z'],
  gotisch: ['Gotisch', 'M10 24q25-16 50-8 25-8 50 8v34c0 38-22 60-50 76-28-16-50-38-50-76z'],
  franz: ['Französisch', 'M10 14h100v92q0 10-10 12l-34 8-6 8-6-8-34-8q-10-2-10-12z'],
  kreis: ['Kreis', 'M10 74a50 50 0 1 0 100 0a50 50 0 1 0-100 0z'],
  oval: ['Oval', 'M14 74a46 60 0 1 0 92 0a46 60 0 1 0-92 0z'],
  raute: ['Raute', 'M60 14l50 60-50 60-50-60z'],
  achteck: ['Achteck', 'M40 14h40l30 30v60l-30 30H40l-30-30V44z'],
  wabe: ['Wabe', 'M60 14l50 30v60l-50 30-50-30V44z'],
  banner: ['Banner', 'M14 14h92v120l-46-22-46 22z'],
  kartusche: ['Kartusche', 'M24 14h72q0 12 14 12v96q-14 0-14 12H24q0-12-14-12V26q14 0 14-12z'],
  rosette: ['Rosette', scallop()],
  tropfen: ['Tropfen', 'M60 14c28 0 50 20 50 48 0 30-24 52-50 72C34 114 10 92 10 62c0-28 22-48 50-48z'],
  zinne: ['Zinnenschild', 'M10 14h20v10h13V14h34v10h13V14h20v50c0 36-22 58-50 70-28-12-50-34-50-70z'],
  tafel: ['Tafel', 'M10 26q0-12 12-12h76q12 0 12 12v96q0 12-12 12H22q-12 0-12-12z'],
};

// ---------------------------------------------------------------- Teilungen und Muster (A = Feld, B = zweite Farbe)
const grid = (w, h, fn) => { let d = ''; for (let y = 14, j = 0; y < 134; y += h, j++) for (let x = 10, i = 0; x < 110; x += w, i++) if (fn(i, j)) d += `M${x} ${y}h${w}v${h}h-${w}z`; return d; };
const rays = (n, fill) => {
  let d = '';
  for (let k = 0; k < n; k += 2) {
    const a0 = (k / n) * 2 * Math.PI - Math.PI / 2, a1 = ((k + 1) / n) * 2 * Math.PI - Math.PI / 2;
    d += `M60 74L${r1(60 + 120 * Math.cos(a0))} ${r1(74 + 120 * Math.sin(a0))}L${r1(60 + 120 * Math.cos(a1))} ${r1(74 + 120 * Math.sin(a1))}z`;
  }
  return `<path fill="${fill}" d="${d}"/>`;
};
const lozenges = () => { let d = ''; for (let y = 14, j = 0; y < 150; y += 20, j++) for (let x = j % 2 ? 0 : 10; x < 120; x += 20) d += `M${x + 10} ${y}l10 10-10 10-10-10z`; return d; };
const wave = (y) => `M0 ${y}q7.5-7 15 0t15 0 15 0 15 0 15 0 15 0 15 0 15 0V150H0z`;
/** Muster: Bezeichnung, Zeichnung (A, B, Schildpfad), Untergrund des Zeichens ('A', 'B' oder 'AB'), Lage des Zeichens */
const PATTERNS = {
  voll: ['Ungeteilt', () => '', 'A'],
  gespalten: ['Gespalten', (A, B) => `<path fill="${B}" d="M60 0h60v150H60z"/>`, 'AB'],
  geteilt: ['Geteilt', (A, B) => `<path fill="${B}" d="M0 74h120v76H0z"/>`, 'AB'],
  schraeg: ['Schräg geteilt', (A, B) => `<path fill="${B}" d="M0 4L120 144V150H0z"/>`, 'AB'],
  schraeglinks: ['Schräglinks geteilt', (A, B) => `<path fill="${B}" d="M120 4L0 144V150H120z"/>`, 'AB'],
  geviert: ['Geviert', (A, B) => `<path fill="${B}" d="M60 0h60v74H60zM0 74h60v76H0z"/>`, 'AB'],
  sparren: ['Sparren', (A, B) => `<path fill="${B}" d="M0 130l60-52 60 52v-26L60 52 0 104z"/>`, 'A', { dy: -14, k: 0.9 }],
  pfahl: ['Pfahl', (A, B) => `<path fill="${B}" d="M40 0h40v150H40z"/>`, 'B', { k: 0.85 }],
  balken: ['Balken', (A, B) => `<path fill="${B}" d="M0 54h120v40H0z"/>`, 'B', { k: 0.8 }],
  kreuz: ['Kreuz', (A, B) => `<path fill="${B}" d="M44 0h32v150H44zM0 58h120v32H0z"/>`, 'B', { k: 0.75 }],
  schraegkreuz: ['Schrägkreuz', (A, B) => `<path fill="none" stroke="${B}" stroke-width="20" d="M4 8L116 140M116 8L4 140"/>`, 'AB'],
  schraegbalken: ['Schrägbalken', (A, B) => `<path fill="none" stroke="${B}" stroke-width="30" d="M0 4L120 144"/>`, 'AB'],
  pfaehle: ['Gepfählt', (A, B) => `<path fill="${B}" d="M26.7 0h16.6v150H26.7zM60 0h16.6v150H60zM93.3 0h16.7v150H93.3z"/>`, 'AB'],
  baender: ['Gebändert', (A, B) => `<path fill="${B}" d="M0 34h120v20H0zM0 74h120v20H0zM0 114h120v20H0z"/>`, 'AB'],
  schach: ['Geschacht', (A, B) => `<path fill="${B}" d="${grid(20, 20, (i, j) => (i + j) % 2 === 1)}"/>`, 'AB'],
  rauten: ['Gerautet', (A, B) => `<path fill="${B}" d="${lozenges()}"/>`, 'AB'],
  wellen: ['Wellen', (A, B) => `<path fill="${B}" d="${wave(96)}"/><path fill="${A}" d="${wave(112)}"/><path fill="${B}" d="${wave(126)}"/>`, 'A', { dy: -12, k: 0.9 }],
  haupt: ['Schildhaupt', (A, B) => `<path fill="${B}" d="M0 0h120v44H0z"/>`, 'A', { dy: 12, k: 0.9 }],
  dreiberg: ['Dreiberg', (A, B) => `<path fill="${B}" d="M0 150V114q14-14 28-6 16-24 32-24t32 24q14-8 28 6V150z"/>`, 'A', { dy: -12, k: 0.9 }],
  staender: ['Geständert', (A, B) => rays(8, B), 'AB'],
  sonne: ['Strahlen', (A, B) => rays(24, B), 'AB'],
  spitze: ['Spitze', (A, B) => `<path fill="${B}" d="M28 0h64L60 128z"/>`, 'AB'],
  bord: ['Bord', (A, B, d) => `<path fill="none" stroke="${B}" stroke-width="24" d="${d}"/>`, 'A', { k: 0.85 }],
  zinnen: ['Zinnenschnitt', (A, B) => `<path fill="${B}" d="M0 150V82h15V70h15v12h15V70h15v12h15V70h15v12h15V70h15v80z"/>`, 'AB'],
  flanken: ['Flanken', (A, B) => `<path fill="${B}" d="M0 0h32q-8 74 0 150H0zM120 0H88q8 74 0 150h32z"/>`, 'A', { k: 0.85 }],
};

// ---------------------------------------------------------------- Zeichen (Raster 48 x 48)
// Flächen erben die Farbe des Zeichens, Einzelheiten zeichnen in currentColor (Detailfarbe), Linien über --m.
const D = (d, w = 1.4) => `<path fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const DF = (d) => `<path fill="currentColor" stroke="none" d="${d}"/>`;
const L = (d, w = 3) => `<path fill="none" style="stroke:var(--m)" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const dot = (x, y, r = 1.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
/** symmetrische Fläche: halbe Kontur von oben Mitte (x = 24) rechts herum bis unten Mitte */
function mirror(half) {
  const left = half.slice(1, -1).reverse().map(([x, y]) => [48 - x, y]);
  return `<path d="M${[...half, ...left].map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}z"/>`;
}
function star(n, ro, ri, cx = 24, cy = 24, rot = -90) {
  const pts = [];
  for (let k = 0; k < n * 2; k++) { const a = ((rot + (k * 180) / n) * Math.PI) / 180, r = k % 2 ? ri : ro; pts.push(`${r1(cx + r * Math.cos(a))} ${r1(cy + r * Math.sin(a))}`); }
  return `M${pts.join('L')}z`;
}
const turn = (n, el, cx = 24, cy = 24, off = 0) => Array.from({ length: n }, (_, k) => `<g transform="rotate(${r1(off + (k * 360) / n)} ${cx} ${cy})">${el}</g>`).join('');
const gear = () => {
  const n = 10, ro = 21, ri = 16.5;
  let d = '';
  for (let k = 0; k < n; k++) {
    const a = (k / n) * 2 * Math.PI, w = (Math.PI / n) * 0.55;
    const p = (r, t) => `${r1(24 + r * Math.cos(t))} ${r1(24 + r * Math.sin(t))}`;
    d += `${k ? 'L' : 'M'}${p(ri, a - w * 1.25)}L${p(ro, a - w * 0.75)}L${p(ro, a + w * 0.75)}L${p(ri, a + w * 1.25)}`;
  }
  return `<path fill-rule="evenodd" d="${d}zM24 17a7 7 0 1 0 0 14a7 7 0 1 0 0-14z"/>`;
};
const wheat = () => {
  let g = '<path d="M23 10h2v34h-2z"/><path d="M24 44c-6-2-10-6-11-12 5 1 9 5 11 12z"/>';
  for (let i = 0; i < 5; i++) { const y = 13 + i * 6; g += `<ellipse cx="19.5" cy="${y}" rx="3" ry="5.4" transform="rotate(-32 19.5 ${y})"/><ellipse cx="28.5" cy="${y}" rx="3" ry="5.4" transform="rotate(32 28.5 ${y})"/>`; }
  return `${g}<ellipse cx="24" cy="7" rx="2.8" ry="5"/>`;
};
const laurel = () => {
  let g = L('M18 42C8 36 5 24 9 12', 2) + L('M30 42c10-6 13-18 9-30', 2);
  for (let i = 0; i < 5; i++) {
    const t = i / 4, y = 38 - t * 26, xl = 12 - Math.sin(t * Math.PI) * 4 + t * -1;
    g += `<ellipse cx="${r1(xl - 3)}" cy="${r1(y)}" rx="2.4" ry="5" transform="rotate(${r1(-50 + t * 30)} ${r1(xl - 3)} ${r1(y)})"/><ellipse cx="${r1(xl + 3.5)}" cy="${r1(y - 2)}" rx="2.2" ry="4.6" transform="rotate(${r1(40 - t * 10)} ${r1(xl + 3.5)} ${r1(y - 2)})"/>`;
    g += `<ellipse cx="${r1(48 - xl + 3)}" cy="${r1(y)}" rx="2.4" ry="5" transform="rotate(${r1(50 - t * 30)} ${r1(48 - xl + 3)} ${r1(y)})"/><ellipse cx="${r1(48 - xl - 3.5)}" cy="${r1(y - 2)}" rx="2.2" ry="4.6" transform="rotate(${r1(-40 + t * 10)} ${r1(48 - xl - 3.5)} ${r1(y - 2)})"/>`;
  }
  return g;
};
const shell = () => {
  let d = 'M24 42L6 22c2-10 10-16 18-16s16 6 18 16z';
  let lines = '';
  for (let k = 1; k < 6; k++) { const a = Math.PI + (k / 6) * Math.PI; lines += `M24 41L${r1(24 + 17 * Math.cos(a))} ${r1(24 + 17 * Math.sin(a))}`; }
  return `<path d="${d}"/><path d="M18 42h12l-2 4h-8z"/>${D(lines, 1.3)}`;
};
const flake = () => {
  const arm = L('M24 24V4M24 9l-4-4M24 9l4-4M24 16l-6-5M24 16l6-5', 2.6);
  return turn(6, arm) + '<circle cx="24" cy="24" r="3.5"/>';
};
const compass = () => {
  let g = '<circle cx="24" cy="24" r="16" fill="none" style="stroke:var(--m)" stroke-width="2"/>';
  g += `<path d="${star(4, 13, 4, 24, 24, -45)}"/>`;
  for (let k = 0; k < 4; k++) g += `<g transform="rotate(${k * 90} 24 24)"><path d="M24 2l4.5 18H19.5z"/>${DF('M24 2l4.5 18H24z')}</g>`;
  return `${g}<circle cx="24" cy="24" r="3" fill="currentColor" stroke="none"/>`;
};
const helm = () => {
  let g = '<path fill-rule="evenodd" d="M24 8a16 16 0 1 1 0 32a16 16 0 1 1 0-32zm0 4a12 12 0 1 0 0 24a12 12 0 1 0 0-24z"/>';
  g += turn(8, '<path d="M23 3h2v12h-2z"/><circle cx="24" cy="3.5" r="2.6"/>', 24, 24, 22.5);
  return `${g}<circle cx="24" cy="24" r="5"/>${dot(24, 24, 2)}`;
};

/** Zeichen: Kennung → [Bezeichnung, Gruppe, Inhalt] */
const SYMBOLS = {
  // Börse und Geld
  stier: ['Stier', 'Börse', `${mirror([[24, 15], [28, 15], [33, 11], [38, 12], [44, 7], [43, 13], [38, 19], [32, 21], [31, 31], [29, 39], [24, 45]])}${dot(19, 27)}${dot(29, 27)}${D('M20 38.5h1M27 38.5h1', 2)}${D('M18 34c3 6 9 6 12 0', 1.2)}`],
  baer: ['Bär', 'Börse', `<circle cx="11.5" cy="12" r="6"/><circle cx="36.5" cy="12" r="6"/><path d="M24 9c10 0 16 7 16 16 0 10-7 17-16 17S8 35 8 25c0-9 6-16 16-16z"/>${D('M9.5 11a3 3 0 0 1 4-1M38.5 11a3 3 0 0 0-4-1', 1.2)}${dot(18, 23)}${dot(30, 23)}${D('M18 33a6 4.5 0 0 0 12 0a6 4.5 0 0 0-12 0z', 1.3)}${DF('M21.5 30h5l-2.5 2.6z')}`],
  muenzen: ['Münzstapel', 'Börse', [36, 27, 18, 9].map((y) => `<path d="M8 ${y}v4c0 2.8 7.2 5 16 5s16-2.2 16-5v-4"/><ellipse cx="24" cy="${y}" rx="16" ry="5"/>${D(`M8 ${y + 2.5}c3 2.5 9 3.5 16 3.5s13-1 16-3.5`, 1.1)}`).join('') + D('M14 9h20', 1.2)],
  muenze: ['Taler', 'Börse', `<circle cx="24" cy="24" r="20"/>${D('M24 9a15 15 0 1 1 0 30a15 15 0 1 1 0-30z', 1.3)}${D('M15.5 18l3.5 13 5-9 5 9 3.5-13', 2.2)}`],
  kurve: ['Kurs nach oben', 'Börse', `${L('M5 44h38', 2.4)}${L('M6 37l10-11 8 7 13-15', 4.2)}<path d="M31 11h12v12z"/>`],
  waage: ['Waage', 'Börse', `<circle cx="24" cy="7.5" r="3"/><rect x="22.5" y="9" width="3" height="31"/><path d="M13 45h22l-4-6H17z"/><rect x="5" y="11" width="38" height="3" rx="1.5"/>${L('M9 13l-6 15M9 13l6 15M39 13l-6 15M39 13l6 15', 1.2)}<path d="M1.5 28h15a7.5 5 0 0 1-15 0z"/><path d="M31.5 28h15a7.5 5 0 0 1-15 0z"/>`],
  schluessel: ['Schlüssel', 'Börse', `<g transform="rotate(-35 24 24)"><path fill-rule="evenodd" d="M24 2a10 10 0 1 1 0 20a10 10 0 1 1 0-20zm0 5.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9z"/><path d="M21.5 20h5v26h-5z"/><path d="M26 35h7v4h-7zM26 41h5v4h-5z"/></g>`],
  tresor: ['Tresor', 'Börse', `<rect x="5" y="6" width="38" height="34" rx="3"/><rect x="8" y="40" width="6" height="4"/><rect x="34" y="40" width="6" height="4"/>${D('M9.5 10.5h29v25h-29z', 1.3)}${D('M24 16a7 7 0 1 1 0 14a7 7 0 1 1 0-14zM24 16v3M24 27v3M17 23h3M28 23h3', 1.3)}${dot(24, 23, 2)}${D('M36 18v10', 2.2)}`],
  diamant: ['Edelstein', 'Börse', `<path d="M13 7h22l10 12-21 25L3 19z"/>${D('M3 19h42M13 7l5 12 6-12 6 12 5-12M18 19l6 25 6-25', 1.1)}`],
  krone: ['Krone', 'Börse', `<path d="M4 15l9 8 5-14 6 10 6-10 5 14 9-8-4 23H8z"/><rect x="7" y="38" width="34" height="6" rx="1.5"/><circle cx="4" cy="13" r="2.6"/><circle cx="18" cy="7" r="2.6"/><circle cx="30" cy="7" r="2.6"/><circle cx="44" cy="13" r="2.6"/><circle cx="24" cy="16" r="2.6"/>${dot(15, 41, 1.6)}${dot(24, 41, 1.8)}${dot(33, 41, 1.6)}`],
  sack: ['Geldsack', 'Börse', `<path d="M17 4h14l-3.5 7c9 4 15.5 12 15.5 21 0 8-7 13-19 13S5 40 5 32c0-9 6.5-17 15.5-21z"/>${D('M18.5 12.5h11', 2.2)}${D('M16.5 24l3.5 11 4-7.5 4 7.5 3.5-11', 2)}`],
  glocke: ['Börsenglocke', 'Börse', `<path d="M24 4a3 3 0 0 1 3 3v1.5c7 2 11 8 11 16v8l4.5 5.5h-37L10 32.5v-8c0-8 4-14 11-16V7a3 3 0 0 1 3-3z"/><circle cx="24" cy="42" r="4"/>${D('M14 31h20', 1.2)}`],
  hammer: ['Auktionshammer', 'Börse', `<g transform="rotate(-38 22 20)"><rect x="9" y="9" width="24" height="11" rx="2"/><rect x="7" y="7.5" width="4.5" height="14" rx="1.2"/><rect x="30.5" y="7.5" width="4.5" height="14" rx="1.2"/><rect x="19.5" y="20" width="4" height="24" rx="2"/></g><rect x="26" y="38" width="19" height="6" rx="1.5"/>`],
  // Natur
  eiche: ['Eiche', 'Natur', `<circle cx="14.5" cy="20" r="9"/><circle cx="33.5" cy="20" r="9"/><circle cx="24" cy="13" r="10.5"/><circle cx="24" cy="25" r="10"/><path d="M21 28h6l1.5 11 6.5 5H13l6.5-5z"/>${D('M15 21c2-3 5-4 7-3M26 16c3-1 6 0 7 3', 1.1)}`],
  eichenblatt: ['Eichenblatt', 'Natur', `${mirror([[24, 3], [28, 7], [27, 11], [32, 10], [33, 15], [29, 18], [35, 19], [35, 25], [30, 27], [34, 31], [31, 36], [26, 35], [25, 40], [25, 46], [24, 46]])}${D('M24 8v34M24 17l5-3M24 23l6-1M24 30l5 2M24 17l-5-3M24 23l-6-1M24 30l-5 2', 1.1)}`],
  aehre: ['Ähre', 'Natur', wheat()],
  tanne: ['Tanne', 'Natur', `<path d="M24 2l10 12h-5l10 11h-5l10 12H8l10-12h-5l10-11h-5z"/><rect x="21" y="37" width="6" height="8"/>`],
  blume: ['Rose', 'Natur', `${turn(5, '<circle cx="24" cy="12.5" r="8"/>')}${turn(5, '<path d="M24 2.5l2.5 5h-5z"/>', 24, 24, 36)}<circle cx="24" cy="24" r="7"/>${D('M24 18.5a5.5 5.5 0 1 1 0 11a5.5 5.5 0 1 1 0-11z', 1.2)}${dot(24, 24, 2.2)}`],
  sonne: ['Sonne', 'Natur', `<path d="${star(12, 22, 13)}"/><circle cx="24" cy="24" r="10"/>${D('M24 16a8 8 0 1 1 0 16a8 8 0 1 1 0-16z', 1.1)}`],
  mond: ['Mond und Stern', 'Natur', `<path d="M28 4a20 20 0 1 0 15 32A16 16 0 1 1 28 4z"/><path d="${star(5, 6.5, 2.7, 36, 16)}"/>`],
  stern: ['Stern', 'Natur', `<path d="${star(5, 22, 9, 24, 25.5)}"/>${D('M24 9.5v10M24 25.5l9-3M24 25.5l-9-3M24 25.5l6 8M24 25.5l-6 8', 1)}`],
  berg: ['Berge', 'Natur', `<path d="M1 43l14-22 6 8 10-18 16 32z"/>${DF('M31 11l4.5 7.5-3-1.2-1.5 2.4-1.5-2.4-3 1.2zM15 21l3.2 4.8-2.2-.8-1 1.6-1-1.6-2.2.8z')}`],
  welle: ['Wellen', 'Natur', L('M3 15q5.25-6 10.5 0t10.5 0 10.5 0 10.5 0M3 25q5.25-6 10.5 0t10.5 0 10.5 0 10.5 0M3 35q5.25-6 10.5 0t10.5 0 10.5 0 10.5 0', 4.4)],
  blitz: ['Blitz', 'Natur', '<path d="M29 2L8 27.5h12L14 46l25-28H26.5z"/>'],
  flamme: ['Flamme', 'Natur', `<path d="M24 2c2 8 13 12 13 25 0 10-6 17-13 17S11 37 11 28c0-6 3-10 5.5-13 0 4 2 7.5 4.5 7.5-1-8 1-15 3-20.5z"/>${DF('M24 25c2.5 4 5.5 6.5 5.5 11a5.5 5.5 0 0 1-11 0c0-3.5 3-6 5.5-11z')}`],
  flocke: ['Eiskristall', 'Natur', flake()],
  klee: ['Kleeblatt', 'Natur', `<circle cx="24" cy="13" r="7.5"/><circle cx="14" cy="24" r="7.5"/><circle cx="34" cy="24" r="7.5"/><circle cx="24" cy="24" r="5"/>${L('M24 27c1 7 4 12 9 16', 2.6)}${D('M24 9v6M18 24h-6M30 24h6', 1.1)}`],
  muschel: ['Muschel', 'Natur', shell()],
  // Tiere
  eule: ['Eule', 'Tiere', `<path d="M9 7l7 6c2.5-1.5 5-2 8-2s5.5.5 8 2l7-6v20c0 10-6.5 17-15 17S9 37 9 27z"/><circle cx="18" cy="22" r="6" fill="currentColor" stroke="none"/><circle cx="30" cy="22" r="6" fill="currentColor" stroke="none"/><circle cx="18" cy="22" r="2.4"/><circle cx="30" cy="22" r="2.4"/>${DF('M21.5 27h5l-2.5 4.5z')}${D('M14 34c3 2 6 3 10 3s7-1 10-3M16 38c2.5 1.5 5 2 8 2s5.5-.5 8-2', 1.1)}<path d="M18 44h4v2h-4zM26 44h4v2h-4z"/>`],
  fuchs: ['Fuchs', 'Tiere', `${mirror([[24, 14], [31, 13], [41, 3], [42, 14], [41, 21], [37, 30], [29, 38], [24, 45]])}${DF('M15 23l6 2-5 2zM33 23l-6 2 5 2z')}${DF('M21.5 41h5l-2.5 3z')}${D('M19 33c2 2 3.5 4 5 7 1.5-3 3-5 5-7', 1.2)}${D('M10 8l5 6M38 8l-5 6', 1.2)}`],
  adler: ['Adler', 'Tiere', `${mirror([[24, 5], [27, 6.5], [28, 10], [26.5, 14], [29, 15.5], [37, 8], [45, 5], [45, 12], [42, 13], [44.5, 18], [40, 18.5], [41.5, 23.5], [37, 23], [36, 27], [30.5, 25], [29.5, 31], [34, 37], [30, 37], [31, 42], [27, 39], [26, 45], [24, 43]])}${dot(26.2, 9.2, 1)}${dot(21.8, 9.2, 1)}${D('M22.5 12.5L24 15l1.5-2.5', 1)}`],
  wolf: ['Wolf', 'Tiere', `${mirror([[24, 11], [28, 11], [35, 2], [37, 14], [41, 22], [37, 26], [33, 34], [28, 41], [24, 43]])}${DF('M16 22l6 1.5-5 2.5zM32 22l-6 1.5 5 2.5z')}${DF('M21.5 39h5l-2.5 3z')}${D('M24 26v10M38 9l-3 6M10 9l3 6', 1.1)}`],
  hirsch: ['Hirsch', 'Tiere', `${mirror([[24, 18], [28, 18], [36, 15], [31, 23], [30, 30], [27, 38], [25.5, 45], [24, 45]])}${L('M27.5 18c4-5 7-10 7.5-16M33 9.5l7-3M34.5 4.5l4.5-3.5M30.5 13.5l6.5.8', 2.4)}${L('M20.5 18c-4-5-7-10-7.5-16M15 9.5l-7-3M13.5 4.5L9 1M17.5 13.5l-6.5.8', 2.4)}${dot(21, 25)}${dot(27, 25)}${DF('M22 42h4l-2 2.5z')}`],
  loewe: ['Löwe', 'Tiere', `<path d="${star(14, 22, 16.5)}"/>${D('M24 12a12 12 0 1 1 0 24a12 12 0 1 1 0-24z', 1.3)}${dot(19.5, 22, 1.6)}${dot(28.5, 22, 1.6)}${DF('M21.5 27h5L24 30z')}${D('M24 30v2.5M20 33.5c2 1.5 6 1.5 8 0M17 18.5l4 1.5M31 18.5l-4 1.5', 1.2)}`],
  fisch: ['Fisch', 'Tiere', `<path d="M3 24c6-9.5 16-13 27-8.5L43 7l-3.5 17L43 41l-13-8.5C19 37 9 33.5 3 24z"/>${dot(11, 22, 1.8)}${D('M17 17c2.5 4 2.5 10 0 14M23 18c1.5 2 2 4 2 6M23 30c1.5-2 2-4 2-6', 1.2)}`],
  pferd: ['Ross', 'Tiere', `<path d="M13 44h24v-4c-1-6-3.5-9-2.5-15.5 1.2-8.5-3.5-15.5-11.5-18.5l-1-4.5-3 4.5C14 8 10 13 8 19l-2.5 5.5 3 3 5.5-2 4.5-1c-2 4.5-6.5 7.5-5.5 15z"/>${dot(18.5, 15, 1.6)}${D('M22 8c5 1 9 6 10 12M24 12c4 2 6 6 6.5 10', 1.1)}${D('M12 40h26', 1.2)}`],
  biene: ['Biene', 'Tiere', `<ellipse cx="15" cy="15" rx="8.5" ry="6" transform="rotate(-28 15 15)"/><ellipse cx="33" cy="15" rx="8.5" ry="6" transform="rotate(28 33 15)"/><ellipse cx="24" cy="29" rx="9" ry="13"/><circle cx="24" cy="13" r="5.5"/>${DF('M15.5 25.5h17v3.4h-17zM16 32h16v3.4H16z')}<path d="M22.5 41.5h3L24 46z"/>${D('M21 8.5l-3-5M27 8.5l3-5', 1.2)}`],
  rabe: ['Rabe', 'Tiere', `<path d="M3 21l9-3.5c2-7.5 8-11.5 14.5-10 5 1.2 8.5 5 9.5 10l9 15-9.5-3-3 6.5-4.5-3.5-2 6.5-4.5-6.5C14 33 8 29 6.5 24z"/>${dot(19, 14, 1.6)}${D('M24 22c3 3 7 5 12 6M23 27c3 2 6 3 9 3.5', 1.1)}${L('M20 40v6M16 40l-1 6', 1.6)}`],
  eichhorn: ['Eichhörnchen', 'Tiere', `<path d="M17 41C6 38 3 29 5 19 7 9 15 4 22 8c-6 2.5-8 8.5-6 14.5 2 5 5 9.5 1 18.5z"/><path d="M31 44c-8 0-13-4-13-11 0-5 3-8.5 7-10.5l-2-4c-1-3 1-6 4-6.5l2-4.5 2 4.5c3 1 5 4 4 8l-3 3c3.5 2 4.5 5.5 3.5 9.5L38 44z"/>${dot(30, 17, 1.4)}${DF('M31.5 27c2 0 3.5 1.5 3.5 3.5s-1.5 3.5-3.5 3.5-3.5-1.5-3.5-3.5 1.5-3.5 3.5-3.5z')}${D('M10 16c1 6 3 11 6 15', 1.1)}`],
  wal: ['Wal', 'Tiere', `<path d="M3 27c0-8 9.5-14 21-14 9 0 15 5 17 10l5.5-6.5v15l-5.5-4.5c-3 6.5-10 10.5-19 10.5C10 37.5 3 33 3 27z"/>${dot(12, 25, 1.6)}${D('M6 31c5 3 12 4 20 2', 1.2)}${L('M20 9c0-3 2-5 4-6M20 9c0-3-2-5-4-6M20 9v3', 2)}`],
  // Wasser und Bauten
  leuchtturm: ['Leuchtturm', 'Bauten', `<path d="M31 10l14-5v12z" opacity=".55"/><path d="M17 10L3 5v12z" opacity=".55"/><path d="M17 8l7-6 7 6z"/><rect x="18" y="8" width="12" height="6"/><path d="M19 14h10l3.5 28h-17z"/><rect x="11" y="42" width="26" height="4" rx="1"/>${DF('M18.3 22h11.4l.5 4H17.8zM17.4 32h13.2l.5 4H16.9z')}${dot(24, 11, 1.6)}`],
  anker: ['Anker', 'Bauten', `<circle cx="24" cy="7.5" r="4" fill="none" style="stroke:var(--m)" stroke-width="3"/><rect x="22" y="11" width="4" height="31"/><rect x="13" y="16" width="22" height="4" rx="2"/>${L('M7.5 28c0 8.5 7.5 14.5 16.5 14.5s16.5-6 16.5-14.5', 4)}<path d="M3 31l4.5-7 4.5 7zM36 31l4.5-7 4.5 7z"/>`],
  schiff: ['Kogge', 'Bauten', `<path d="M3 31h42l-6.5 11h-29z"/><rect x="23" y="4" width="2.5" height="27"/><path d="M25.5 6c8.5 4 12.5 10.5 12.5 22H25.5z"/><path d="M23 10c-6.5 4.5-9.5 10.5-10 18h10z"/><path d="M25.5 3h8l-2.5 2.5 2.5 2.5h-8z"/>${D('M8 36h32', 1.2)}${L('M2 46q4-3 8 0t8 0 8 0 8 0 8 0 4-1', 1.6)}`],
  turm: ['Turm', 'Bauten', `<path d="M11 4h6.5v5h3V4h7v5h3V4H37v10l-3 3v27H14V17l-3-3z"/>${DF('M19.5 44V36a4.5 4.5 0 0 1 9 0v8z')}${DF('M21.5 21h5v6h-5z')}${D('M14 17h20', 1.2)}`],
  burg: ['Burg', 'Bauten', `<path d="M3 6h3.5v3h3V6H13v3h3V6h3v14h2v-4h3v4h3v-4h3v4h2V6h3v3h3V6h3.5v3h3V6H45v38H3z"/>${DF('M19 44V33a5 5 0 0 1 10 0v11z')}${DF('M8.5 15h4v6h-4zM35.5 15h4v6h-4z')}${D('M3 20h42', 1.1)}`],
  bruecke: ['Brücke', 'Bauten', `<path d="M1 20h46v7c-6 0-10.5 4.5-10.5 10.5V44h-4v-6c0-5-4-8.5-8.5-8.5s-8.5 3.5-8.5 8.5v6h-4v-6.5C11.5 31.5 7 27 1 27z"/>${L('M3 20v-6M11 20v-6M19 20v-6M29 20v-6M37 20v-6M45 20v-6M2 14h44', 1.8)}${L('M1 46q5-2.5 10 0t10 0 10 0 10 0 6 0', 1.4)}`],
  kompass: ['Kompass', 'Bauten', compass()],
  steuerrad: ['Steuerrad', 'Bauten', helm()],
  // Werk und Wissen
  zahnrad: ['Zahnrad', 'Werk', gear()],
  amboss: ['Amboss', 'Werk', `<path d="M3 13h29c5 0 10 2 13 6.5-6 .5-10 2-12.5 4.5v4c0 2 1.5 3 4.5 4V36H12v-4c3-1 4.5-2 4.5-4v-4C10 22.5 5.5 18.5 3 13z"/><rect x="9" y="36" width="30" height="6" rx="1.5"/>${D('M3 13.5h29', 1.2)}`],
  fabrik: ['Fabrik', 'Werk', `<path d="M3 44V24l10-6v6l10-6v6l10-6V7h3.5V4h4v3H44v37z"/>${DF('M7 30h4v4H7zM15 30h4v4h-4zM23 30h4v4h-4zM31 30h4v4h-4zM37 18h3v4h-3z')}${D('M36.5 7h7', 1.1)}`],
  windrad: ['Windrad', 'Werk', `<path d="M22.8 20h2.4l2.3 24h-7z"/>${turn(3, '<path d="M24 17.5c-1.6-5.5-1.2-11.5 1.5-16 1.4 5 .8 11-1.5 16z"/>', 24, 18)}<circle cx="24" cy="18" r="2.8"/>${dot(24, 18, 1.2)}<rect x="15" y="43" width="18" height="3" rx="1"/>`],
  schlaegel: ['Schlägel und Eisen', 'Werk', `<g transform="rotate(42 24 24)"><rect x="22" y="9" width="4" height="36" rx="2"/><path d="M16 4h16l-2 7H18z"/></g><g transform="rotate(-42 24 24)"><rect x="22" y="9" width="4" height="36" rx="2"/><path d="M15 6l9-3 9 3v4H15z"/></g>`],
  gluehbirne: ['Einfall', 'Werk', `<path d="M24 3a14 14 0 0 1 8.5 25c-2 1.8-3 4-3 7h-11c0-3-1-5.2-3-7A14 14 0 0 1 24 3z"/><rect x="18" y="36" width="12" height="3.5" rx="1"/><rect x="19" y="40.5" width="10" height="3.5" rx="1"/><path d="M21.5 45h5l-1 2h-3z"/>${D('M20 25l2-5 2 4 2-4 2 5M21 34v-8M27 34v-8', 1.2)}`],
  buch: ['Buch', 'Werk', `<path d="M3 11c7.5-2 14.5-1 21 3 6.5-4 13.5-5 21-3v29c-7.5-2-14.5-1-21 3-6.5-4-13.5-5-21-3z"/>${D('M24 14v28M8 17c4-1 8-.5 12 1M8 23c4-1 8-.5 12 1M8 29c4-1 8-.5 12 1M28 18c4-1.5 8-2 12-1M28 24c4-1.5 8-2 12-1M28 30c4-1.5 8-2 12-1', 1.1)}`],
  feder: ['Feder', 'Werk', `<path d="M41 3C27 5 16 15 12 31l-2.5 11 4.5-6.5c14-4 22.5-14.5 27-32.5z"/>${D('M37 8C27 17 19 27 12 38M28 12l-2 6 6-1M22 20l-2 6 6-1', 1.2)}`],
  sanduhr: ['Sanduhr', 'Werk', `<path d="M9 3h30v4.5h-2.5c0 8-8.5 12-8.5 16.5s8.5 8.5 8.5 16.5H39V45H9v-4.5h2.5c0-8 8.5-12 8.5-16.5s-8.5-8.5-8.5-16.5H9z"/>${DF('M17 13h14c-1 3-4 5-7 7-3-2-6-4-7-7zM15.5 40c.5-4 4-7 8.5-8.5 4.5 1.5 8 4.5 8.5 8.5z')}`],
  schwerter: ['Gekreuzte Schwerter', 'Werk', ['42', '-42'].map((a) => `<g transform="rotate(${a} 24 24)"><path d="M22.4 2l1.6-2 1.6 2v31h-3.2z"/><rect x="17" y="32" width="14" height="3" rx="1.2"/><rect x="22.5" y="35" width="3" height="7"/><circle cx="24" cy="43.5" r="2.4"/></g>`).join('')],
  herz: ['Herz', 'Werk', `<path d="M24 43S4.5 31 4.5 17.5C4.5 11 8.5 7 14.5 7c4 0 7.5 2 9.5 6 2-4 5.5-6 9.5-6 6 0 10 4 10 10.5C43.5 31 24 43 24 43z"/>${D('M11 15c1-3 3-4 5-4', 1.4)}`],
  lorbeer: ['Lorbeerkranz', 'Werk', laurel()],
  fackel: ['Fackel', 'Werk', `<path d="M20 22h8l-2 23h-4z"/><path d="M16.5 17.5h15l-2.5 5.5H19z"/><path d="M24 1.5c1 5 7.5 7.5 7.5 12.5a7.5 7.5 0 0 1-15 0c0-3 2-5.5 3.5-7.5 0 2.5 1 4 2 4 0-4 1-7 2-9z"/>${DF('M24 9c1 2.5 3.5 4 3.5 6.5a3.5 3.5 0 0 1-7 0c0-2 2-3.5 3.5-6.5z')}`],
  korb: ['Bienenkorb', 'Werk', `<path d="M24 5c8 0 14 6 14 14v3.5l4 4v6l-2 2v6.5H8V34.5l-2-2v-6l4-4V19c0-8 6-14 14-14z"/>${D('M10.5 15h27M9 22.5h30M6.5 29.5h35M8.5 36h31', 1.2)}${DF('M20 41a4 4 0 0 1 8 0z')}`],
};

// ---------------------------------------------------------------- Rand, Krone und Band
const BORDERS = { ohne: 'Ohne', rand: 'Rand', doppel: 'Doppelrand', band: 'Band mit Kürzel', krone: 'Mauerkrone', kroneband: 'Krone und Band' };

export const EMB_SHAPES = Object.entries(SHAPES).map(([id, [label, d]]) => ({ id, label, d }));
export const EMB_PATTERNS = Object.entries(PATTERNS).map(([id, [label, , under]]) => ({ id, label, under }));
export const EMB_COLORS = Object.entries(COLORS).map(([id, [label, value]]) => ({ id, label, value, metal: METALS.has(id) }));
export const EMB_SYMBOLS = Object.entries(SYMBOLS).map(([id, [label, group]]) => ({ id, label, group }));
export const EMB_BORDERS = Object.entries(BORDERS).map(([id, label]) => ({ id, label }));
export const EMB_KEYS = ['s', 'p', 'c1', 'c2', 'm', 'mc', 'b'];

// ---------------------------------------------------------------- Regeln
/** Unterscheiden sich die beiden Feldfarben genug? (bei „Ungeteilt“ zählt nur die erste) */
export function fieldOk(p, c1, c2) { return p === 'voll' || (c1 !== c2 && contrast(c1, c2) >= FIELD_MIN); }
/** Hebt sich das Zeichen von jeder Farbe ab, auf der es liegt? */
export function symbolOk(p, c1, c2, mc) {
  const under = PATTERNS[p]?.[2] ?? 'AB';
  return (!under.includes('A') || contrast(mc, c1) >= SYMBOL_MIN) && (!under.includes('B') || contrast(mc, c2) >= SYMBOL_MIN);
}

/** FNV-1a über eine Zeichenkette */
export function hashStr(s) { let h = 0x811c9dc5; for (const ch of String(s ?? '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
/** kleiner, deterministischer Zufallsgenerator (mulberry32) */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const SHAPE_IDS = Object.keys(SHAPES), PATTERN_IDS = Object.keys(PATTERNS), COLOR_IDS = Object.keys(COLORS), SYMBOL_IDS = Object.keys(SYMBOLS), BORDER_IDS = Object.keys(BORDERS);

/**
 * Standardwappen aus einem Startwert (z. B. der Clan-ID): gleiche Eingabe → gleiches Wappen. Bevorzugt harmonische
 * Paare (Metall zu Farbe) und Metalle für das Zeichen; hält die Kontrastregel immer ein.
 */
export function defaultEmblem(seed) {
  const r = rng(hashStr(`wappen:${seed}`));
  const pick = (a) => a[Math.floor(r() * a.length) % a.length];
  const weighted = (a, w) => { let s = 0; const t = a.map((x) => (s += w(x))); const v = r() * s; return a[t.findIndex((x) => v < x)] ?? a[a.length - 1]; };
  for (let tries = 0; tries < 60; tries++) {
    const s = pick(SHAPE_IDS);
    const p = weighted(PATTERN_IDS, (x) => (x === 'voll' ? 0.6 : 1));
    const c1 = pick(COLOR_IDS);
    const c2s = COLOR_IDS.filter((c) => c !== c1 && fieldOk('gespalten', c1, c));
    if (!c2s.length) continue;
    const c2 = weighted(c2s, (c) => (METALS.has(c) !== METALS.has(c1) ? 2.2 : 1));
    const mcs = COLOR_IDS.filter((c) => c !== c1 && symbolOk(p, c1, c2, c));
    if (!mcs.length) continue;
    const mc = weighted(mcs, (c) => (METALS.has(c) || c === 'schwarz' ? 2.5 : 1));
    const m = pick(SYMBOL_IDS);
    const b = weighted(BORDER_IDS, (x) => ({ ohne: 3, rand: 2, doppel: 1, band: 2, krone: 1, kroneband: 1 }[x]));
    return { s, p, c1, c2, m, mc, b };
  }
  return { s: 'heater', p: 'geteilt', c1: 'blau', c2: 'gold', m: SYMBOL_IDS[hashStr(seed) % SYMBOL_IDS.length], mc: 'silber', b: 'ohne' };
}

/** Kurzschlüssel eines Wappens (Vergleich, Vielfalt) */
export const emblemKey = (e) => (e ? EMB_KEYS.map((k) => e[k] ?? '').join('.') : '');

const KNOWN = { s: SHAPES, p: PATTERNS, c1: COLORS, c2: COLORS, m: SYMBOLS, mc: COLORS, b: BORDERS };
const WHAT = { s: 'Schildform', p: 'Teilung', c1: 'Feldfarbe', c2: 'zweite Farbe', m: 'Zeichen', mc: 'Farbe des Zeichens', b: 'Rand' };
/**
 * Wappen streng prüfen (Server und Baukasten): nur bekannte Felder und Kennungen, kleine Eingabe, Kontrastregel.
 * Gibt ein neues, sauberes Objekt zurück oder wirft einen Fehler mit deutscher Meldung.
 */
export function normEmblem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Wappen: ungültige Angaben');
  const keys = Object.keys(raw);
  if (keys.length > EMB_KEYS.length) throw new Error('Wappen: zu viele Angaben');
  let size = 0;
  for (const k of keys) {
    if (!EMB_KEYS.includes(k)) throw new Error('Wappen: unbekannte Angabe');
    const v = raw[k];
    if (v === undefined) continue;
    if (typeof v !== 'string' || v.length > 16) throw new Error(`Wappen: ${WHAT[k]} ungültig`);
    size += v.length;
    if (!Object.hasOwn(KNOWN[k], v)) throw new Error(`Wappen: unbekannte ${WHAT[k]}`);
  }
  if (size > 120) throw new Error('Wappen: zu viele Angaben');
  for (const k of EMB_KEYS) if (k !== 'b' && raw[k] === undefined) throw new Error(`Wappen: ${WHAT[k]} fehlt`);
  const e = { s: raw.s, p: raw.p, c1: raw.c1, c2: raw.c2, m: raw.m, mc: raw.mc, b: raw.b ?? 'ohne' };
  if (!fieldOk(e.p, e.c1, e.c2)) throw new Error('Wappen: Die beiden Feldfarben heben sich zu wenig voneinander ab');
  if (!symbolOk(e.p, e.c1, e.c2, e.mc)) throw new Error('Wappen: Das Zeichen hebt sich zu wenig vom Feld ab');
  return e;
}
/** alle Kennungen bekannt (Kontrast egal) – für Vorschauen im Baukasten */
export function knownIds(e) { return !!e && typeof e === 'object' && ['s', 'p', 'c1', 'c2', 'm', 'mc'].every((k) => typeof e[k] === 'string' && Object.hasOwn(KNOWN[k], e[k])) && (e.b === undefined || Object.hasOwn(BORDERS, e.b)); }
/** Farbwert einer Palettenfarbe und passende Detailfarbe für Zeichen */
export const colorHex = (id) => hex(id);
export const detailColor = (id) => detail(id);
/**
 * Wappen nach einer Änderung im Baukasten wieder regelkonform machen: passt die zweite Farbe nicht mehr, wird die
 * nächste passende gewählt; ebenso die Farbe des Zeichens (Metalle zuerst).
 */
export function fixEmblem(e) {
  const out = { b: 'ohne', ...e };
  if (!fieldOk(out.p, out.c1, out.c2)) out.c2 = COLOR_IDS.filter((c) => fieldOk('gespalten', out.c1, c)).sort((a, b) => contrast(out.c1, b) - contrast(out.c1, a))[0] ?? out.c2;
  if (!symbolOk(out.p, out.c1, out.c2, out.mc)) {
    const ok = COLOR_IDS.filter((c) => symbolOk(out.p, out.c1, out.c2, c));
    out.mc = ok.find((c) => METALS.has(c)) ?? ok.find((c) => c === 'schwarz') ?? ok[0] ?? out.mc;
  }
  if (!symbolOk(out.p, out.c1, out.c2, out.mc)) {   // keine Zeichenfarbe passt: zweite Farbe tauschen
    for (const c2 of COLOR_IDS) {
      if (!fieldOk(out.p, out.c1, c2)) continue;
      const mc = COLOR_IDS.find((c) => symbolOk(out.p, out.c1, c2, c));
      if (mc) { out.c2 = c2; out.mc = mc; break; }
    }
  }
  return out;
}
/** wie normEmblem, aber ohne Fehler: ungültig → null */
export function safeEmblem(raw) { try { return normEmblem(raw); } catch { return null; } }

// ---------------------------------------------------------------- Zeichnen
const GLOSS = '<linearGradient id="emb-gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient>';
/** Definitionen für eine Form (Beschnitt) */
export const shapeDef = (s) => (SHAPES[s] ? `<clipPath id="emb-sh-${s}"><path d="${SHAPES[s][1]}"/></clipPath>` : '');
/** Definition eines Zeichens als wiederverwendbares <symbol> */
export const symbolDef = (m) => (SYMBOLS[m] ? `<symbol id="emb-m-${m}" viewBox="0 0 48 48" overflow="visible">${SYMBOLS[m][2]}</symbol>` : '');
/** alle Definitionen, die ein Wappen braucht (für eingebettete Darstellung) */
export const emblemDefs = (e) => `${GLOSS}${shapeDef(e.s)}${symbolDef(e.m)}`;
export const glossDef = () => GLOSS;

const metalFor = (c1) => (contrast('gold', c1) >= contrast('silber', c1) ? 'gold' : 'silber');
const crown = (metal) => {
  const f = hex(metal), o = shade(f, -0.55);
  return `<path fill="${f}" stroke="${o}" stroke-width="1.6" stroke-linejoin="round" d="M30 22V7h8v5h6V7h8v5h6V3h4v9h6V7h8v5h6V7h8v15z"/><path fill="${o}" d="M57 22v-6a3 3 0 0 1 6 0v6zM39 22v-4h4v4zM77 22v-4h4v4z"/>`;
};
const ribbon = (metal, tag, small) => {
  const f = hex(metal), o = shade(f, -0.5), t = shade(f, -0.72);
  return `<path fill="${shade(f, -0.25)}" stroke="${o}" stroke-width="1.4" stroke-linejoin="round" d="M4 124h16v18H4l5-9z"/><path fill="${shade(f, -0.25)}" stroke="${o}" stroke-width="1.4" stroke-linejoin="round" d="M116 124h-16v18h16l-5-9z"/>`
    + `<path fill="${f}" stroke="${o}" stroke-width="1.6" stroke-linejoin="round" d="M16 120q44 8 88 0v20q-44 8-88 0z"/>`
    + (tag && !small ? `<text x="60" y="135.5" text-anchor="middle" font-size="15" font-weight="800" letter-spacing="2" fill="${t}" style="font-family:inherit">${esc(tag)}</text>` : '');
};

/**
 * SVG eines Wappens.
 * @param {object} e Wappen (geprüft); ungültig → Standardwappen aus `seed`
 * @param {{size?: number, tag?: string, label?: string, cls?: string, inline?: boolean, seed?: string}} [o]
 *   inline: Definitionen ins SVG schreiben (sonst verweist es auf gemeinsame Definitionen, siehe js/clanmark.js)
 */
export function emblemSvg(e, { size = 48, tag = '', label = '', cls = '', inline = true, seed = 'wibo', loose = false } = {}) {
  const em = safeEmblem(e) ?? (loose && knownIds(e) ? { b: 'ohne', ...e } : defaultEmblem(seed));
  const A = hex(em.c1), B = hex(em.c2), M = hex(em.mc);
  const [, d] = SHAPES[em.s];
  const [, draw, , pos = {}] = PATTERNS[em.p];
  const small = size < 44;
  const k = 1.42 * (pos.k ?? 1), w = 48 * k, cx = 60, cy = 74 + (pos.dy ?? 0);
  const metal = metalFor(em.c1);
  const out = shade(A, -0.55);
  const hasBand = em.b === 'band' || em.b === 'kroneband', hasCrown = em.b === 'krone' || em.b === 'kroneband';
  const border = em.b === 'rand' || em.b === 'doppel'
    ? `<path d="${d}" fill="none" stroke="${hex(metal)}" stroke-width="${em.b === 'doppel' ? 12 : 9}" clip-path="url(#emb-sh-${em.s})"/>${em.b === 'doppel' ? `<path d="${d}" fill="none" stroke="${out}" stroke-width="5" clip-path="url(#emb-sh-${em.s})"/>` : ''}`
    : '';
  const a11y = label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"';
  return `<svg class="emb${cls ? ` ${cls}` : ''}" viewBox="0 0 120 150" width="${r1(size)}" height="${r1(size * 1.25)}"${a11y} focusable="false">`
    + (inline ? `<defs>${emblemDefs(em)}</defs>` : '')
    + `<g clip-path="url(#emb-sh-${em.s})"><rect width="120" height="150" fill="${A}"/>${draw(A, B, d)}${border}<rect width="120" height="150" fill="url(#emb-gl)"/></g>`
    + `<use href="#emb-m-${em.m}" x="${r1(cx - w / 2)}" y="${r1(cy - w / 2)}" width="${r1(w)}" height="${r1(w)}" fill="${M}" stroke="${detail(em.mc)}" stroke-width="${small ? 0.8 : 1.1}" stroke-linejoin="round" color="${detail(em.mc)}" style="--m:${M}"/>`
    + `<path d="${d}" fill="none" stroke="${out}" stroke-width="${small ? 4 : 3}" stroke-linejoin="round"/>`
    + (hasCrown ? crown(metal) : '')
    + (hasBand ? ribbon(metal, tag, small) : '')
    + '</svg>';
}
