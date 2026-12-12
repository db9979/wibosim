// Menschen in Wiborien: Porträts (Kopf und Schultern) als Inline-SVG, aus einem Startwert (Personen-ID oder Name)
// stets gleich erzeugt. Flach und freundlich, mit leichten Verläufen ab mittlerer Größe. Merkmale: Gesichtsform,
// Hautton, über 30 Frisuren und Kopfbedeckungen, Haarfarbe, Augen, Brauen, Nase, Mund und Ausdruck, Brillen, Bärte,
// Schmuck, Kleidung nach Rolle, Altersspuren und Hintergrund. Keine echten Personen, keine Überzeichnung von Herkunft.
//
//   portrait({ seed, mood, role, size, name, gender, age, label })  → '<svg …>'
//     mood: neutral | smile | serious | worried | cheer (auch 0–100: Stimmung)
//     role: ceo, finanzen, technik, vertrieb, politik, minister, journalist, arbeit, rente, unter, jung, land, buerger …
//     size: Anzeigegröße in px; bis 40 px grobe Züge, ab 120 px feine Details
//   portraitTraits(…) liefert die gewählten Merkmale (Tests, Vielfalt).
// Ohne DOM nutzbar (Tests in Node). Kein Netz, keine Bilddateien.

// ---------------------------------------------------------------- Zufall mit Startwert
export function hashStr(s) {
  let h1 = 0xdeadbeef ^ 0, h2 = 0x41c6ce57 ^ 0;
  const str = String(s ?? '');
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0) ^ (h1 >>> 0);
}
/** Zufallsquelle (mulberry32) mit Hilfen */
export function rng(seed) {
  let a = hashStr(seed) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = {
    next,
    range: (lo, hi) => lo + next() * (hi - lo),
    int: (lo, hi) => Math.floor(lo + next() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
    /** gewichtete Wahl: [[wert, gewicht], …] */
    weighted: (list) => {
      let tot = 0;
      for (const [, w] of list) tot += Math.max(0, w);
      let x = next() * tot;
      for (const [v, w] of list) { x -= Math.max(0, w); if (x < 0) return v; }
      return list[list.length - 1][0];
    },
  };
  return r;
}

// ---------------------------------------------------------------- Farben
const hx = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** Mischung zweier Hex-Farben (t = Anteil von b) */
export function mix(a, b, t) {
  const A = hx(a), B = hx(b);
  return `#${A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
const lum = (c) => { const [r, g, b] = hx(c); return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; };
export const escA = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f1 = (n) => +n.toFixed(1);

// Hauttöne: breites, natürliches Spektrum von sehr hell bis sehr dunkel
export const SKIN = ['#f7e0cd', '#f2d2b8', '#ecc4a4', '#e3b48f', '#d9a57e', '#cb9068', '#bb7d55', '#a56b45', '#90593a', '#7a4a30', '#643b27', '#4e2e1f'];
const HAIR = {
  schwarz: '#1d1714', dunkelbraun: '#33241c', braun: '#4e3628', hellbraun: '#6e4c34', kastanie: '#86522f', kupfer: '#a5532c',
  rot: '#c06a38', dunkelblond: '#a7865a', blond: '#d3ad6d', hellblond: '#e5cf9c', grau: '#8f8b86', silber: '#bdb9b2', weiss: '#e6e3dd',
  blau: '#4f6ad8', violett: '#8352c9', pink: '#d4588f', petrol: '#2a9a96',
};
const EYE = ['#3a2a20', '#4f3420', '#5d4a2a', '#4d6a3b', '#4a6f9a', '#66717c'];
const BG = [['#dfe9f5', '#c9d9ee'], ['#e4efdf', '#cfe2c7'], ['#f5e5d6', '#ecd0b8'], ['#ede2f3', '#dccbea'], ['#dff0ee', '#c6e4e0'], ['#f5eed2', '#ebdfae'],
  ['#e6e5f5', '#d0cfee'], ['#f3dfe2', '#e8c6cb'], ['#dce8e3', '#c4d9d1'], ['#ece4da', '#ddd0bf'], ['#e1ecf1', '#c8dce6'], ['#f1e9df', '#e3d3bf']];
const CLOTH = ['#2f4566', '#3d5a80', '#2a7f7a', '#3f6b4a', '#6b7340', '#c9a03a', '#b25b3a', '#7d2f3f', '#6a4a7a', '#3a3d44', '#7b8089',
  '#c8b89a', '#7fa7cf', '#d9776a', '#d8c3a0', '#4a6b8f', '#9b5c8f', '#5b8c5a', '#e0a35a', '#5d6e7e'];
const SUIT = ['#26324a', '#2f3a4c', '#3a3d44', '#4a4f58', '#5a4636', '#2d4a46', '#5b6a7a', '#6d3b44', '#3b4d6b', '#8a8f98'];
/** Farben für die Spielerfiguren (art/look.js) */
export const HAIR_COLORS = HAIR, CLOTH_COLORS = CLOTH, BG_COLORS = BG;

// ---------------------------------------------------------------- Namen → Erscheinung (nur grobe Wahrscheinlichkeit)
const F_NAMES = new Set(['anna', 'lea', 'mira', 'ida', 'nora', 'greta', 'lina', 'frida', 'hanna', 'ella', 'wiebke', 'lena', 'sofia', 'frieda', 'annelie',
  'cordula', 'eske', 'frauke', 'hedda', 'jutta', 'lorna', 'nele', 'petra', 'rieke', 'thea', 'henrike', 'clara', 'marlene', 'vera', 'selin', 'edda',
  'marta', 'jana', 'ilka', 'sonja', 'leonie', 'gesa', 'antje', 'maria', 'sara', 'emma', 'mia', 'ayla', 'elif', 'amira', 'leyla', 'zoe', 'katrin',
  'birte', 'silke', 'ute', 'heike', 'meike', 'svenja', 'ines', 'nadia', 'nadja', 'yasmin', 'aylin', 'fatma', 'olga', 'irina', 'paula', 'luisa', 'merle']);
const M_NAMES = new Set(['jonas', 'felix', 'paul', 'ben', 'emil', 'theo', 'oskar', 'moritz', 'karl', 'jakob', 'till', 'karim', 'malte', 'yusuf', 'lukas',
  'bertram', 'detlef', 'gernot', 'ingmar', 'kilian', 'magnus', 'oswin', 'quirin', 'silas', 'ole', 'jannik', 'tarek', 'bastian', 'konrad', 'ruben',
  'jens', 'bernhard', 'tobias', 'matthias', 'arne', 'hauke', 'volker', 'uwe', 'hans', 'peter', 'max', 'leon', 'finn', 'noah', 'elias', 'omar',
  'mehmet', 'ali', 'can', 'deniz', 'sven', 'henning', 'frank', 'dirk', 'kai', 'nils', 'timo', 'jan', 'tom', 'erik', 'olaf', 'rolf', 'lars']);
const F_WORDS = /(?:in|frau|mutter|tochter|schwester|oma)\b/i;
const M_WORDS = /\b(?:herr|vater|sohn|bruder|opa|landwirt|busfahrer|lagerist|rentner|azubi|berufseinsteiger|handwerksmeister|bürgermeister)\b/i;
/** 'f' | 'm' | null aus Vorname oder Berufsbezeichnung */
export function guessGender(name) {
  const s = String(name ?? '').trim();
  if (!s) return null;
  const first = s.split(/[\s,(]+/)[0].toLowerCase().replace(/[^a-zäöüß-]/g, '');
  if (F_NAMES.has(first)) return 'f';
  if (M_NAMES.has(first)) return 'm';
  const w = s.split(/\s+aus\s+/)[0];
  if (/(?:erin|eurin|istin|antin|entin|ierin|lerin|nerin|terin|herin|gerin|derin)\b/i.test(w) || F_WORDS.test(w.split(/\s+/)[0] ?? '')) return 'f';
  if (M_WORDS.test(w)) return 'm';
  return null;
}

// ---------------------------------------------------------------- Stimmung
export const MOODS = ['neutral', 'smile', 'serious', 'worried', 'cheer'];
const MOOD_ALIAS = { neutral: 'neutral', ruhig: 'neutral', smile: 'smile', laecheln: 'smile', froh: 'smile', serious: 'serious', ernst: 'serious', worried: 'worried', besorgt: 'worried', sad: 'worried', cheer: 'cheer', jubel: 'cheer', happy: 'cheer' };
/** Stimmung 0–100 oder Name → Ausdruck */
export function moodOf(m) {
  if (typeof m === 'number' && Number.isFinite(m)) return m < 25 ? 'worried' : m < 43 ? 'serious' : m < 57 ? 'neutral' : m < 76 ? 'smile' : 'cheer';
  return MOOD_ALIAS[String(m ?? '').toLowerCase()] ?? 'neutral';
}
export const MOOD_LABEL = { neutral: 'gelassen', smile: 'lächelnd', serious: 'ernst', worried: 'besorgt', cheer: 'jubelnd' };

// ---------------------------------------------------------------- Rollen → Kleidung, Alter, Kopfbedeckung
// Gewichte je Oberteil; acc = Zusatz (Helm, Schal …)
const TOPS = ['tee', 'vneck', 'blazer', 'blazerTie', 'shirt', 'polo', 'turtle', 'hoodie', 'lab', 'vest', 'overall', 'cardigan', 'blouse', 'knit', 'uniform', 'jacket'];
const ROLE = {
  ceo:        { tops: { blazerTie: 4, blazer: 4, turtle: 1.5, shirt: 1.5, blouse: 1 }, age: [0.05, 0.35, 0.4, 0.2] },
  finanzen:   { tops: { blazerTie: 4, blazer: 3, shirt: 2, cardigan: 1, blouse: 1 }, age: [0.1, 0.45, 0.35, 0.1] },
  technik:    { tops: { lab: 3, turtle: 1.5, hoodie: 1.5, shirt: 1.5, tee: 1, knit: 1 }, age: [0.2, 0.5, 0.25, 0.05] },
  vertrieb:   { tops: { blazer: 3, polo: 2, shirt: 2, blouse: 1.5, jacket: 1 }, age: [0.25, 0.5, 0.2, 0.05] },
  politik:    { tops: { blazerTie: 3, blazer: 4, blouse: 1.5, cardigan: 0.5 }, age: [0.05, 0.35, 0.4, 0.2], scarf: 0.12 },
  minister:   { tops: { blazerTie: 4, blazer: 4, blouse: 1 }, age: [0.02, 0.3, 0.45, 0.23], scarf: 0.08 },
  journalist: { tops: { cardigan: 2, jacket: 2, shirt: 2, knit: 1.5, turtle: 1 }, age: [0.2, 0.5, 0.25, 0.05], scarf: 0.15 },
  arbeit:     { tops: { vest: 2.5, tee: 2, overall: 1, uniform: 1.5, polo: 1, hoodie: 1 }, age: [0.25, 0.45, 0.25, 0.05], helmet: 0.22 },
  rente:      { tops: { cardigan: 3, knit: 2, shirt: 1.5, blouse: 1.5, jacket: 1 }, age: [0, 0, 0.1, 0.9], scarf: 0.15 },
  unter:      { tops: { blazer: 2.5, shirt: 2, polo: 1.5, blouse: 1, jacket: 1.5, vest: 0.5 }, age: [0.1, 0.45, 0.35, 0.1] },
  jung:       { tops: { hoodie: 3, tee: 2.5, knit: 1, jacket: 1.5, vneck: 1 }, age: [0.85, 0.15, 0, 0], cap: 0.2 },
  land:       { tops: { overall: 2.5, shirt: 2, knit: 1.5, jacket: 1.5, vest: 0.5 }, age: [0.15, 0.4, 0.3, 0.15], cap: 0.25 },
  gewerkschaft: { tops: { jacket: 2, hoodie: 1.5, tee: 1.5, vest: 1, polo: 1 }, age: [0.15, 0.45, 0.3, 0.1], scarf: 0.2 },
  buerger:    { tops: { tee: 2, vneck: 1.5, shirt: 1.5, polo: 1, hoodie: 1, knit: 1.5, cardigan: 1, blouse: 1, jacket: 1.5 }, age: [0.25, 0.35, 0.25, 0.15], scarf: 0.08, cap: 0.06 },
};
ROLE.vorstand = ROLE.ceo; ROLE.kandidat = ROLE.vertrieb; ROLE.chef = ROLE.ceo; ROLE.sprecher = ROLE.politik;
ROLE.interview = ROLE.vertrieb; ROLE.rivale = ROLE.vertrieb; ROLE.aufsicht = ROLE.finanzen;

// ---------------------------------------------------------------- Frisuren (ab 30, mit Kopfbedeckungen)
// g: Gewichte für f/m/x; len: lang (Hinterkopf); cover: verdeckt Haar und Ohren; hat: Kopfbedeckung über kurzem Haar
const HAIRSTYLES = [
  ['glatze', { f: 0.1, m: 2.2, x: 0.6 }], ['stoppel', { f: 0.4, m: 2.5, x: 1 }], ['kurz', { f: 0.8, m: 3, x: 1.5 }], ['seitenscheitel', { f: 0.5, m: 3, x: 1 }],
  ['tolle', { f: 0.2, m: 2, x: 0.8 }], ['geheimratsecken', { f: 0, m: 1.6, x: 0.2 }], ['haarkranz', { f: 0, m: 1.2, x: 0.1 }], ['zurueck', { f: 0.3, m: 1.6, x: 0.6 }],
  ['locken-kurz', { f: 1.2, m: 2, x: 1.2 }], ['afro', { f: 1.3, m: 1.2, x: 1 }], ['afro-puff', { f: 1.2, m: 0.1, x: 0.5 }], ['twists', { f: 0.8, m: 1.4, x: 0.8 }],
  ['locs', { f: 1, m: 1, x: 0.8 }], ['cornrows', { f: 0.6, m: 1, x: 0.5 }], ['box-braids', { f: 1.4, m: 0.1, x: 0.4 }], ['zwei-zoepfe', { f: 1.2, m: 0, x: 0.2 }],
  ['zopf', { f: 1.2, m: 0.05, x: 0.3 }], ['bob', { f: 2.4, m: 0.1, x: 0.8 }], ['lang-glatt', { f: 2.6, m: 0.3, x: 0.6 }], ['lang-wellig', { f: 2.2, m: 0.2, x: 0.5 }],
  ['pferdeschwanz', { f: 2, m: 0.2, x: 0.6 }], ['dutt-hoch', { f: 1.8, m: 0.1, x: 0.5 }], ['dutt-tief', { f: 1.5, m: 0.05, x: 0.4 }], ['pixie', { f: 1.8, m: 0.2, x: 1.3 }],
  ['pony', { f: 2, m: 0.3, x: 0.9 }], ['seitlich-lang', { f: 1.6, m: 0.1, x: 0.5 }], ['undercut', { f: 0.6, m: 1.6, x: 1.4 }], ['strubbel', { f: 0.4, m: 1.4, x: 1.1 }],
  ['mittelscheitel', { f: 0.8, m: 1.2, x: 1 }], ['maennerdutt', { f: 0, m: 0.7, x: 0.5 }], ['lang-locken', { f: 1.8, m: 0.3, x: 0.6 }], ['schulterlang', { f: 1.6, m: 0.6, x: 1 }],
  ['hijab', { f: 0.75, m: 0, x: 0 }], ['kopftuch', { f: 0.35, m: 0, x: 0.1 }], ['turban', { f: 0, m: 0.4, x: 0 }], ['muetze', { f: 0.5, m: 0.6, x: 0.6 }],
  ['basecap', { f: 0.3, m: 0.6, x: 0.5 }], ['schiebermuetze', { f: 0.15, m: 0.5, x: 0.2 }],
];
export const HAIRSTYLE_IDS = HAIRSTYLES.map(([id]) => id);
const COVER = new Set(['hijab', 'kopftuch', 'turban']);
const HATS = new Set(['muetze', 'basecap', 'schiebermuetze']);
const LONG = new Set(['lang-glatt', 'lang-wellig', 'seitlich-lang', 'lang-locken', 'box-braids', 'locs', 'schulterlang', 'bob', 'zwei-zoepfe']);
const FACES = { oval: { w: 16.5, j: 9, chin: 66, top: 22 }, rund: { w: 18, j: 11.5, chin: 64.5, top: 22.5 }, lang: { w: 15.6, j: 8.6, chin: 67, top: 20.5 },
  eckig: { w: 17.6, j: 12.8, chin: 65.5, top: 22 }, herz: { w: 17.6, j: 6.8, chin: 66, top: 21.5 }, raute: { w: 17, j: 8, chin: 66.5, top: 23 } };
const GLASSES = ['rund', 'eckig', 'horn', 'katze', 'oval', 'dick', 'randlos', 'halb'];
const BEARDS = ['stoppeln', 'vollbart', 'kinnbart', 'schnurrbart', 'kurz', 'lang', 'oberlippe-kinn'];

/** Merkmale aus dem Startwert (ohne Zeichnen) */
export function portraitTraits({ seed = '', role = 'buerger', gender, age, name } = {}) {
  const r = rng(`ppl|${seed}`);
  const R = ROLE[role] ?? ROLE.buerger;
  const g = gender === 'f' || gender === 'm' || gender === 'x' ? gender : guessGender(name ?? seed) ?? r.weighted([['f', 0.47], ['m', 0.47], ['x', 0.06]]);
  const ageCls = Number.isFinite(age) ? (age < 30 ? 0 : age < 45 ? 1 : age < 62 ? 2 : 3) : r.weighted(R.age.map((w, i) => [i, w]));
  const faceId = r.pick(Object.keys(FACES));
  const skin = r.int(0, SKIN.length - 1);
  // Haarfarbe: dunkle Töne häufiger bei dunkler Haut, grau mit dem Alter, selten gefärbt bei jungen Leuten
  const dark = skin >= 6;
  let hairColor = r.weighted([['schwarz', dark ? 5 : 1.6], ['dunkelbraun', dark ? 3 : 2.4], ['braun', 2.4], ['hellbraun', dark ? 0.6 : 1.8], ['kastanie', 1.2], ['kupfer', dark ? 0.2 : 0.8],
    ['rot', dark ? 0.1 : 0.6], ['dunkelblond', dark ? 0.2 : 1.4], ['blond', dark ? 0.2 : 1.3], ['hellblond', dark ? 0.1 : 0.8]]);
  if (ageCls === 0 && r.chance(0.08)) hairColor = r.pick(['blau', 'violett', 'pink', 'petrol']);
  const grey = ageCls === 3 ? r.weighted([['weiss', 2], ['silber', 2.5], ['grau', 1.5], [null, 0.12]]) : ageCls === 2 ? r.weighted([['grau', 1], ['silber', 0.4], [null, 3]]) : null;
  if (grey) hairColor = grey;
  let styles = HAIRSTYLES.map(([id, w]) => [id, w[g]]);
  if (ageCls === 3) styles = styles.map(([id, w]) => [id, ['afro-puff', 'zwei-zoepfe', 'undercut', 'basecap', 'box-braids', 'strubbel'].includes(id) ? w * 0.15 : ['glatze', 'haarkranz', 'geheimratsecken', 'kurz', 'bob', 'dutt-tief'].includes(id) ? w * 1.8 : w]);
  if (ageCls === 0) styles = styles.map(([id, w]) => [id, ['haarkranz', 'geheimratsecken'].includes(id) ? w * 0.05 : w]);
  const hair = r.weighted(styles);
  const R2 = rng(`ppl|${seed}|${role}`);
  const tops = Object.entries(R.tops);
  // Röcke/Blusen nur, wenn passend; sonst neutral verteilt
  const top = R2.weighted(tops.map(([t, w]) => [t, t === 'blouse' ? (g === 'm' ? 0.05 : w) : w]));
  const cloth = R2.pick(top.startsWith('blazer') ? SUIT : CLOTH);
  const cloth2 = R2.pick(CLOTH);
  let acc = null;
  if (role === 'arbeit' && !COVER.has(hair) && R2.chance(R.helmet ?? 0)) acc = 'helm';
  else if (R2.chance(R.scarf ?? 0.04)) acc = 'schal';
  const capRole = !COVER.has(hair) && !HATS.has(hair) && acc !== 'helm' && R2.chance(R.cap ?? 0);
  const glasses = r.chance(ageCls >= 2 ? 0.45 : 0.22) ? r.pick(GLASSES) : null;
  const beard = g === 'm' && r.chance(ageCls === 0 ? 0.3 : 0.42) ? r.pick(BEARDS) : null;
  const earrings = (g === 'f' ? r.chance(0.45) : g === 'x' ? r.chance(0.3) : r.chance(0.1)) ? r.pick(['stecker', 'ring', 'tropfen']) : null;
  return {
    gender: g, age: ageCls, face: faceId, skin, hair: capRole ? (r.next(), 'basecap') : hair, hairColor, top, cloth, cloth2, acc, glasses, beard, earrings,
    eyes: r.pick(['punkt', 'mandel', 'rund', 'schmal', 'lid']), eyeColor: r.int(0, EYE.length - 1), brows: r.pick(['gerade', 'bogen', 'kraeftig', 'fein', 'kantig']),
    nose: r.pick(['haken', 'rund', 'knopf', 'breit', 'gerade']), bg: r.int(0, BG.length - 1),
    // feine Abweichungen
    ew: r.range(6.2, 7.6), ey: r.range(44, 46), mw: r.range(4.4, 6), my: r.range(55.6, 57.4), sb: r.range(33, 39), fw: r.range(-0.6, 0.8), blush: r.chance(0.5),
    freckles: skin <= 3 && r.chance(0.15), part: r.pick([-5, -3, 3, 5]), hatColor: r.pick(CLOTH), neckLen: r.range(0, 2),
  };
}

// ---------------------------------------------------------------- Zeichnen
const P = (d, fill, x = '') => `<path d="${d}" fill="${fill}"${x}/>`;
const S = (d, stroke, sw, x = '') => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${x}/>`;
const C = (cx, cy, r, fill, x = '') => `<circle cx="${f1(cx)}" cy="${f1(cy)}" r="${f1(r)}" fill="${fill}"${x}/>`;
const E = (cx, cy, rx, ry, fill, x = '') => `<ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}" fill="${fill}"${x}/>`;

function headPath(H) {
  const { w, j, chin, top, cy } = H;
  return `M50 ${f1(top)}C${f1(50 + w * 0.56)} ${f1(top)} ${f1(50 + w)} ${f1(top + 8)} ${f1(50 + w)} ${cy}C${f1(50 + w)} ${f1(cy + 11)} ${f1(50 + j)} ${f1(chin - 3)} 50 ${f1(chin)}`
    + `C${f1(50 - j)} ${f1(chin - 3)} ${f1(50 - w)} ${f1(cy + 11)} ${f1(50 - w)} ${cy}C${f1(50 - w)} ${f1(top + 8)} ${f1(50 - w * 0.56)} ${f1(top)} 50 ${f1(top)}Z`;
}
/** Haarkappe: Kuppel über dem Kopf mit Haaransatz (hl = Abstand Ansatz zum Scheitelpunkt) */
function cap(H, { th = 1.6, hl = 7, part = 0, low = 3 } = {}) {
  const L = 50 - H.w - th, Rr = 50 + H.w + th, y0 = H.cy + 1 - low + 3;
  const peak = H.top - th - 0.4, cc = y0 + (peak - y0) / 0.75;
  const ht = H.top + hl;
  return `M${f1(L)} ${f1(y0)}C${f1(L)} ${f1(cc)} ${f1(Rr)} ${f1(cc)} ${f1(Rr)} ${f1(y0)}L${f1(50 + H.w - 0.4)} ${f1(H.cy - low)}C${f1(50 + H.w - 1)} ${f1(ht - 3)} ${f1(56 + part)} ${f1(ht)} ${f1(50 + part)} ${f1(ht + 0.6)}`
    + `C${f1(44 + part)} ${f1(ht)} ${f1(50 - H.w + 1)} ${f1(ht - 3)} ${f1(50 - H.w + 0.4)} ${f1(H.cy - low)}Z`;
}
/** Haar hinter dem Kopf bis zur Länge len */
function backHair(H, len, spread = 5, th = 3) {
  const L = 50 - H.w - th, Rr = 50 + H.w + th, cc = H.top - 10;
  return `M${f1(L)} ${f1(H.cy)}C${f1(L - 1)} ${f1(cc)} ${f1(Rr + 1)} ${f1(cc)} ${f1(Rr)} ${f1(H.cy)}L${f1(Rr + spread)} ${f1(len)}Q50 ${f1(len + 3)} ${f1(L - spread)} ${f1(len)}Z`;
}
/** Locken als Kreise auf einer Kuppel */
function curls(H, { r0 = 3.4, rows = 2, extra = 0, color, shade, det }) {
  let o = '';
  const n = det === 0 ? 7 : 11;
  for (let k = 0; k < rows; k++) {
    const rad = H.w + 1.5 + extra - k * 3.5;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + (i / n) * Math.PI;
      const x = 50 + Math.cos(a) * rad, y = H.cy - 6 + Math.sin(a) * (rad + 4 - k);
      o += C(x, y, r0 + ((i + k) % 3) * 0.5, k ? shade : color);
    }
  }
  return o;
}

function hairLayers(t, H, hc, det) {
  const hs = mix(hc, '#000000', 0.28), hh = mix(hc, '#ffffff', 0.22);
  const lines = (d) => (det >= 1 ? S(d, hs, 0.7, ' opacity=".55"') : '');
  const sh = (d) => (det >= 2 ? S(d, hh, 0.8, ' opacity=".45"') : '');
  let back = '', front = '';
  const p = t.part;
  switch (t.hair) {
    case 'glatze': front = det >= 2 ? E(44, H.top + 6, 5, 2.2, '#ffffff', ' opacity=".18"') : ''; break;
    case 'stoppel': front = P(cap(H, { th: 0.5, hl: 6.5 }), hc, ' opacity=".85"'); break;
    case 'kurz': front = P(cap(H, { th: 1.6, hl: 6.5 }), hc) + lines(`M44 ${H.top + 2}q3 3 6 3M52 ${H.top + 1}q3 2 5 4`); break;
    case 'seitenscheitel': front = P(cap(H, { th: 1.8, hl: 7, part: p }), hc) + P(`M${50 + p} ${H.top + 7.5}C${50 + p - Math.sign(p) * 6} ${H.top + 2} ${50 - Math.sign(p) * (H.w - 2)} ${H.top + 4} ${50 - Math.sign(p) * (H.w + 1)} ${H.cy - 6}L${50 - Math.sign(p) * (H.w + 1.5)} ${H.top + 3}Z`, hc) + lines(`M${50 + p} ${H.top + 7}L${50 + p * 0.6} ${H.top - 1}`); break;
    case 'tolle': front = P(cap(H, { th: 1.6, hl: 7 }), hc) + P(`M40 ${H.top + 4}C40 ${H.top - 7} 58 ${H.top - 9} 62 ${H.top + 1}C57 ${H.top - 2} 48 ${H.top - 1} 44 ${H.top + 6}Z`, hc) + sh(`M46 ${H.top - 2}q6 -4 12 -1`); break;
    case 'geheimratsecken': front = P(cap(H, { th: 1.2, hl: 7 }), hc) + E(50 - 8, H.top + 6, 4.5, 4, 'var(--ppl-skin)') + E(50 + 8, H.top + 6, 4.5, 4, 'var(--ppl-skin)'); break;
    case 'haarkranz': front = P(`M${50 - H.w - 1.4} ${H.cy + 1}C${50 - H.w - 2} ${H.top + 8} ${50 - H.w + 3} ${H.top + 6} ${50 - H.w + 5} ${H.top + 9}L${50 - H.w + 1} ${H.cy - 3}Z`, hc) + P(`M${50 + H.w + 1.4} ${H.cy + 1}C${50 + H.w + 2} ${H.top + 8} ${50 + H.w - 3} ${H.top + 6} ${50 + H.w - 5} ${H.top + 9}L${50 + H.w - 1} ${H.cy - 3}Z`, hc); break;
    case 'zurueck': front = P(cap(H, { th: 1.8, hl: 4 }), hc) + lines(`M44 ${H.top + 4}Q46 ${H.top - 1} 50 ${H.top - 1}M50 ${H.top + 4}Q53 ${H.top} 56 ${H.top}M56 ${H.top + 5}Q58 ${H.top + 1} 61 ${H.top + 3}`); break;
    case 'locken-kurz': front = P(cap(H, { th: 1.4, hl: 6 }), hc) + curls(H, { r0: 3.2, rows: 2, color: hc, shade: hs, det }); break;
    case 'afro': back = C(50, H.cy - 8, H.w + 10, hc) + (det >= 1 ? curls(H, { r0: 4, rows: 1, extra: 8.5, color: hc, shade: hs, det }) : ''); front = P(cap(H, { th: 1, hl: 5.5 }), hc); break;
    case 'afro-puff': back = C(50, H.top - 6, 10, hc) + (det >= 1 ? C(47, H.top - 9, 3, hh, ' opacity=".35"') : ''); front = P(cap(H, { th: 0.8, hl: 6 }), hc) + P(`M45 ${H.top - 1}h10v3h-10z`, t.hatColor); break;
    case 'twists': front = P(cap(H, { th: 1, hl: 6.5 }), hc); for (let i = 0; i < 11; i++) { const a = Math.PI * (1.06 + i * 0.088); front += E(50 + Math.cos(a) * (H.w + 0.5), H.cy - 5 + Math.sin(a) * (H.w + 1), 2.3, 3.4, i % 2 ? hc : hs); } break;
    case 'locs': back = P(backHair(H, 72, 4), hs) + (det >= 1 ? [-1, 1].map((s) => [3, 7, 11].map((d) => S(`M${50 + s * (H.w + d - 6)} ${H.cy}L${50 + s * (H.w + d - 4)} 72`, hs, 1.6)).join('')).join('') : ''); front = P(cap(H, { th: 1.8, hl: 6 }), hc) + lines(`M44 ${H.top + 1}l1 6M50 ${H.top}v7M56 ${H.top + 1}l-1 6`); break;
    case 'cornrows': front = P(cap(H, { th: 0.8, hl: 5.5 }), hc) + (det >= 1 ? [-8, -4, 0, 4, 8].map((x) => S(`M${50 + x} ${H.top + 6}Q${50 + x * 1.4} ${H.top - 1} ${50 + x * 1.8} ${H.top + 2}`, hh, 0.8, ' opacity=".6"')).join('') : ''); break;
    case 'box-braids': back = P(backHair(H, 80, 6), hs) + (det >= 1 ? [-1, 1].map((s) => [2, 6, 10, 14].map((d) => S(`M${50 + s * (H.w + d - 7)} ${H.cy}L${50 + s * (H.w + d - 4)} 79`, hs, 1.2)).join('')).join('') : ''); front = P(cap(H, { th: 1.6, hl: 6, part: 0 }), hc) + lines(`M50 ${H.top + 6}V${H.top - 1}`); break;
    case 'zwei-zoepfe': back = [-1, 1].map((s) => P(`M${50 + s * (H.w - 2)} ${H.cy - 2}q${s * 6} 6 ${s * 5} 14q${s * -3} 8 ${s * 1} 16l${s * -4} 1q${s * -4} -9 ${s * -1} -17q${s * 2} -8 ${s * -3} -12z`, hc)).join(''); front = P(cap(H, { th: 1.6, hl: 7, part: 0 }), hc) + lines(`M50 ${H.top + 7}V${H.top - 1}`); break;
    case 'zopf': back = P(`M50 ${H.top}c9 0 12 10 9 22c-2 9 2 18 -1 30l-5 0c-1 -10 -3 -20 -2 -30z`, hs); front = P(cap(H, { th: 1.6, hl: 6.5 }), hc) + lines(`M46 ${H.top + 4}Q50 ${H.top} 55 ${H.top + 3}`); break;
    case 'bob': back = P(backHair(H, 60, 1.5, 4), hs); front = P(cap(H, { th: 3.4, hl: 9, part: p }), hc) + P(`M${50 - H.w - 3.4} ${H.cy - 4}L${50 - H.w - 3.6} 60L${50 - H.w + 1} 60L${50 - H.w + 1} ${H.cy - 6}Z`, hc) + P(`M${50 + H.w + 3.4} ${H.cy - 4}L${50 + H.w + 3.6} 60L${50 + H.w - 1} 60L${50 + H.w - 1} ${H.cy - 6}Z`, hc) + sh(`M42 ${H.top + 2}q6 -4 14 -1`); break;
    case 'lang-glatt': back = P(backHair(H, 82, 4), hs); front = P(cap(H, { th: 2.2, hl: 8, part: p }), hc) + [-1, 1].map((s) => P(`M${50 + s * (H.w + 2.2)} ${H.cy - 6}L${50 + s * (H.w + 4.6)} 78L${50 + s * (H.w - 0.5)} 76L${50 + s * (H.w - 0.5)} ${H.cy - 4}Z`, hc)).join('') + sh(`M42 ${H.top + 3}q6 -5 14 -2`); break;
    case 'lang-wellig': back = P(backHair(H, 80, 7), hs) + (det >= 1 ? [-1, 1].map((s) => S(`M${50 + s * (H.w + 4)} ${H.cy}q${s * 4} 8 0 14q${s * -4} 8 ${s * 2} 18`, hs, 1)).join('') : ''); front = P(cap(H, { th: 2.4, hl: 8, part: p }), hc) + [-1, 1].map((s) => P(`M${50 + s * (H.w + 2.4)} ${H.cy - 6}q${s * 4} 10 ${s * 1} 18q${s * -2} 8 ${s * 3} 14L${50 + s * (H.w - 1)} 72L${50 + s * (H.w - 0.5)} ${H.cy - 4}Z`, hc)).join(''); break;
    case 'pferdeschwanz': back = P(`M${50 + H.w - 2} ${H.top + 4}c8 2 10 12 8 22c-1 8 -5 14 -7 18c1 -8 0 -14 -3 -20z`, hc); front = P(cap(H, { th: 1.6, hl: 6.5 }), hc) + lines(`M42 ${H.top + 6}Q50 ${H.top - 1} 60 ${H.top + 4}`); break;
    case 'dutt-hoch': back = C(50, H.top - 5, 6.5, hc) + (det >= 1 ? S(`M45 ${H.top - 5}q5 -4 10 0`, hs, 0.8) : ''); front = P(cap(H, { th: 1.4, hl: 6.5 }), hc) + lines(`M43 ${H.top + 5}Q50 ${H.top - 1} 57 ${H.top + 5}`); break;
    case 'dutt-tief': back = C(50 + H.w * 0.6, H.cy - 6, 6, hs); front = P(cap(H, { th: 1.5, hl: 6.5, part: p }), hc) + lines(`M44 ${H.top + 4}Q52 ${H.top} 60 ${H.top + 6}`); break;
    case 'pixie': front = P(cap(H, { th: 1.8, hl: 8, part: p }), hc) + P(`M${50 + p * 2} ${H.top + 1}C${46 + p} ${H.top + 4} ${43} ${H.top + 9} ${50 - H.w + 1} ${H.top + 12}C${45} ${H.top + 12} ${52} ${H.top + 9} ${56 + p} ${H.top + 4}Z`, hc); break;
    case 'pony': back = P(backHair(H, 66, 2), hs); front = P(cap(H, { th: 2.4, hl: 12 }), hc) + P(`M${50 - H.w + 1} ${H.top + 12}L${50 + H.w - 1} ${H.top + 12}L${50 + H.w - 3} ${H.top + 4}L${50 - H.w + 3} ${H.top + 4}Z`, hc) + lines(`M44 ${H.top + 12}l-1 -6M50 ${H.top + 12}v-6M56 ${H.top + 12}l1 -6`) + [-1, 1].map((s) => P(`M${50 + s * (H.w + 2.4)} ${H.cy - 6}L${50 + s * (H.w + 3.4)} 64L${50 + s * (H.w - 0.5)} 63L${50 + s * (H.w - 0.5)} ${H.cy - 4}Z`, hc)).join(''); break;
    case 'seitlich-lang': back = P(backHair(H, 78, 5), hs); front = P(cap(H, { th: 2.2, hl: 8, part: p }), hc) + P(`M${50 + p} ${H.top + 6}C${50 - Math.sign(p) * 8} ${H.top + 6} ${50 - Math.sign(p) * (H.w + 1)} ${H.top + 14} ${50 - Math.sign(p) * (H.w + 4)} 74L${50 - Math.sign(p) * (H.w - 0.5)} 72L${50 - Math.sign(p) * (H.w - 1)} ${H.top + 10}Z`, hc); break;
    case 'undercut': front = P(cap(H, { th: 0.5, hl: 6.5 }), hc, ' opacity=".7"') + P(`M${50 - H.w + 1} ${H.top + 7}C${50 - H.w + 1} ${H.top - 6} ${50 + H.w - 1} ${H.top - 7} ${50 + H.w + 1} ${H.top + 5}C${54} ${H.top + 1} ${46} ${H.top + 3} ${50 - H.w + 1} ${H.top + 7}Z`, hc) + sh(`M44 ${H.top}q6 -4 12 -1`); break;
    case 'strubbel': front = P(cap(H, { th: 2, hl: 7 }), hc) + P(`M${50 - H.w - 1} ${H.top + 8}l2 -7l2 4l2 -7l3 5l2 -6l3 5l3 -6l2 6l3 -5l2 6l3 -3l1 7Z`, hc); break;
    case 'mittelscheitel': front = P(cap(H, { th: 2, hl: 9 }), hc) + [-1, 1].map((s) => P(`M50 ${H.top + 1}C${50 + s * 6} ${H.top + 3} ${50 + s * (H.w - 1)} ${H.top + 8} ${50 + s * (H.w + 1)} ${H.cy - 2}L${50 + s * (H.w + 2)} ${H.top + 4}Z`, hc)).join('') + lines(`M50 ${H.top + 1}V${H.top - 2}`); break;
    case 'maennerdutt': back = C(50, H.top - 3, 4.6, hs); front = P(cap(H, { th: 1.4, hl: 5.5 }), hc) + lines(`M44 ${H.top + 4}Q50 ${H.top - 2} 56 ${H.top + 4}`); break;
    case 'lang-locken': back = P(backHair(H, 78, 8), hs) + (det >= 1 ? [-1, 1].map((s) => [0, 8, 16].map((d) => C(50 + s * (H.w + 5), H.cy + 4 + d * 1.6, 3.6, hs)).join('')).join('') : ''); front = P(cap(H, { th: 1.6, hl: 6.5 }), hc) + curls(H, { r0: 3.4, rows: 2, color: hc, shade: hs, det }); break;
    case 'schulterlang': back = P(backHair(H, 70, 3), hs); front = P(cap(H, { th: 2.2, hl: 8, part: p }), hc) + [-1, 1].map((s) => P(`M${50 + s * (H.w + 2.2)} ${H.cy - 6}L${50 + s * (H.w + 3.6)} 69L${50 + s * (H.w - 0.5)} 67L${50 + s * (H.w - 0.5)} ${H.cy - 4}Z`, hc)).join(''); break;
    case 'muetze': front = P(cap(H, { th: 1, hl: 7 }), hc) + P(`M${50 - H.w - 2.4} ${H.top + 10}C${50 - H.w - 3} ${H.top - 12} ${50 + H.w + 3} ${H.top - 12} ${50 + H.w + 2.4} ${H.top + 10}Z`, t.hatColor) + P(`M${50 - H.w - 3} ${H.top + 6}h${2 * H.w + 6}v6h-${2 * H.w + 6}z`, mix(t.hatColor, '#000000', 0.15)) + (det >= 1 ? [-10, -5, 0, 5, 10].map((x) => S(`M${50 + x} ${H.top + 6.6}v5`, mix(t.hatColor, '#000000', 0.3), 0.6)).join('') : '') + (t.part > 0 ? C(50, H.top - 6, 3.4, mix(t.hatColor, '#ffffff', 0.3)) : ''); break;
    case 'basecap': front = P(cap(H, { th: 1.4, hl: 7 }), hc) + P(`M${50 - H.w - 1.6} ${H.top + 9}C${50 - H.w - 2} ${H.top - 9} ${50 + H.w + 2} ${H.top - 9} ${50 + H.w + 1.6} ${H.top + 9}Z`, t.hatColor) + P(`M${50 - H.w - 2} ${H.top + 8}Q50 ${H.top + 5} ${50 + H.w + 9} ${H.top + 10}Q${50 + H.w + 4} ${H.top + 13} ${50 - H.w - 2} ${H.top + 10}Z`, mix(t.hatColor, '#000000', 0.2)) + C(50, H.top - 3.6, 1.2, mix(t.hatColor, '#000000', 0.25)); break;
    case 'schiebermuetze': front = P(cap(H, { th: 1.4, hl: 7 }), hc) + P(`M${50 - H.w - 2} ${H.top + 9}C${50 - H.w - 2} ${H.top - 4} ${50 + H.w + 4} ${H.top - 6} ${50 + H.w + 3} ${H.top + 7}Z`, t.hatColor) + P(`M${50 - H.w - 1} ${H.top + 8}Q50 ${H.top + 5} ${50 + H.w + 1} ${H.top + 8}Q50 ${H.top + 12} ${50 - H.w - 1} ${H.top + 8}Z`, mix(t.hatColor, '#000000', 0.22)) + (det >= 1 ? S(`M${50 - H.w} ${H.top + 4}Q50 ${H.top - 1} ${50 + H.w + 2} ${H.top + 3}`, mix(t.hatColor, '#000000', 0.25), 0.6) : ''); break;
    // ---- nur für Spielerfiguren (art/look.js); kommen in der Zufallswahl nicht vor, damit erzeugte Porträts gleich bleiben
    case 'irokese': front = P(cap(H, { th: 0.4, hl: 6.5 }), hc, ' opacity=".5"') + P(`M45.5 ${H.top + 8}C45 ${H.top} 46 ${H.top - 9} 50 ${H.top - 13}C54 ${H.top - 9} 55 ${H.top} 54.5 ${H.top + 8}Z`, hc) + (det >= 1 ? S(`M50 ${H.top - 11}V${H.top + 6}`, hs, 0.8, ' opacity=".6"') + sh(`M48 ${H.top - 8}q1 -2 2 -3`) : ''); break;
    case 'space-buns': back = C(50 - H.w + 2.5, H.top - 0.5, 6.2, hc) + C(50 + H.w - 2.5, H.top - 0.5, 6.2, hc) + (det >= 1 ? S(`M${50 - H.w - 1} ${H.top - 2}q3.5 -4 7 0M${50 + H.w - 6} ${H.top - 2}q3.5 -4 7 0`, hs, 0.8) : ''); front = P(cap(H, { th: 1.6, hl: 7, part: 0 }), hc) + lines(`M50 ${H.top + 7}V${H.top - 1}`); break;
    case 'flechtkranz': {
      front = P(cap(H, { th: 1.6, hl: 7.5, part: 0 }), hc);
      for (let i = 0; i <= 12; i++) { const a = Math.PI * (1.02 + i * 0.08), x = 50 + Math.cos(a) * (H.w + 0.6), y = H.cy - 7 + Math.sin(a) * (H.w + 2.2); front += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="2.9" ry="1.9" fill="${i % 2 ? hs : hc}" transform="rotate(${f1((a * 180) / Math.PI + 90 + (i % 2 ? 24 : -24))} ${f1(x)} ${f1(y)})"/>`; }
      break;
    }
    case 'seitenzopf': {
      back = P(backHair(H, 62, 1, 3), hs);
      front = P(cap(H, { th: 2, hl: 8, part: 4 }), hc);
      for (let i = 0; i < 7; i++) { const x = 50 + H.w + 1 + i * 0.7, y = H.cy + 2 + i * 5; front += E(x, y, 3 - i * 0.12, 3.2, i % 2 ? hs : hc); }
      front += C(50 + H.w + 5.6, H.cy + 37, 1.4, t.hatColor);
      break;
    }
    case 'fade': front = P(cap(H, { th: 0.4, hl: 6.5 }), hc, ' opacity=".45"') + P(`M${50 - H.w + 2.5} ${H.top + 7}C${50 - H.w + 2.5} ${H.top - 6} ${50 + H.w - 2.5} ${H.top - 6} ${50 + H.w - 2.5} ${H.top + 7}Q50 ${H.top + 3.5} ${50 - H.w + 2.5} ${H.top + 7}Z`, hc) + sh(`M45 ${H.top - 1}q5 -3 10 0`); break;
    case 'wuschel': back = C(50, H.cy - 7, H.w + 5.5, hs); front = P(cap(H, { th: 1.6, hl: 7 }), hc) + curls(H, { r0: 3.6, rows: 2, extra: 2.5, color: hc, shade: hs, det }); break;
    default: break;
  }
  return { back, front };
}

function coverLayer(t, H, det) {
  const c = t.hatColor, cs = mix(c, '#000000', 0.18), ch = mix(c, '#ffffff', 0.2);
  const face = `M50 ${f1(H.top + 4)}C${f1(50 + H.w - 1)} ${f1(H.top + 4)} ${f1(50 + H.w - 1.5)} ${f1(H.cy)} ${f1(50 + H.w - 2)} ${f1(H.cy + 6)}C${f1(50 + H.w - 3)} ${f1(H.chin - 6)} ${f1(54)} ${f1(H.chin + 0.5)} 50 ${f1(H.chin + 0.5)}`
    + `C46 ${f1(H.chin + 0.5)} ${f1(50 - H.w + 3)} ${f1(H.chin - 6)} ${f1(50 - H.w + 2)} ${f1(H.cy + 6)}C${f1(50 - H.w + 1.5)} ${f1(H.cy)} ${f1(50 - H.w + 1)} ${f1(H.top + 4)} 50 ${f1(H.top + 4)}Z`;
  if (t.hair === 'hijab') {
    const o = `M${f1(50 - H.w - 6)} ${f1(H.cy)}C${f1(50 - H.w - 7)} ${f1(H.top - 11)} ${f1(50 + H.w + 7)} ${f1(H.top - 11)} ${f1(50 + H.w + 6)} ${f1(H.cy)}C${f1(50 + H.w + 7)} 66 ${f1(50 + H.w + 13)} 76 ${f1(50 + H.w + 18)} 90L${f1(50 - H.w - 18)} 90C${f1(50 - H.w - 13)} 76 ${f1(50 - H.w - 7)} 66 ${f1(50 - H.w - 6)} ${f1(H.cy)}Z`;
    return { back: '', front: P(o + face, c, ' fill-rule="evenodd"') + (det >= 1 ? S(`M${f1(50 - H.w - 3)} ${f1(H.cy + 14)}Q50 ${f1(H.chin + 10)} ${f1(50 + H.w + 6)} 78`, cs, 1) + S(`M${f1(50 - H.w + 1)} ${f1(H.top + 2)}Q50 ${f1(H.top - 2)} ${f1(50 + H.w - 1)} ${f1(H.top + 2)}`, ch, 0.9, ' opacity=".7"') : '') };
  }
  if (t.hair === 'kopftuch') {
    const o = `M${f1(50 - H.w - 3)} ${f1(H.cy + 2)}C${f1(50 - H.w - 4)} ${f1(H.top - 9)} ${f1(50 + H.w + 4)} ${f1(H.top - 9)} ${f1(50 + H.w + 3)} ${f1(H.cy + 2)}C${f1(50 + H.w + 2)} ${f1(H.cy + 8)} ${f1(50 + H.w - 1)} ${f1(H.cy + 4)} ${f1(50 + H.w - 1)} ${f1(H.cy - 2)}C${f1(50 + H.w - 2)} ${f1(H.top + 9)} ${f1(50 - H.w + 2)} ${f1(H.top + 9)} ${f1(50 - H.w + 1)} ${f1(H.cy - 2)}C${f1(50 - H.w + 1)} ${f1(H.cy + 4)} ${f1(50 - H.w - 2)} ${f1(H.cy + 8)} ${f1(50 - H.w - 3)} ${f1(H.cy + 2)}Z`;
    const knot = P(`M${f1(50 + H.w)} ${f1(H.cy + 4)}l7 6l-2 5l-6 -6z`, cs) + P(`M${f1(50 + H.w)} ${f1(H.cy + 4)}l4 9l-3 3l-3 -7z`, c);
    const dots = det >= 1 ? [[-8, -4], [0, -7], [8, -4], [-4, 0], [4, 0]].map(([x, y]) => C(50 + x, H.top + 4 + y, 0.9, ch)).join('') : '';
    return { back: '', front: P(o, c) + dots + knot };
  }
  // Turban: gewickelte Lagen
  const o = `M${f1(50 - H.w - 2.6)} ${f1(H.top + 11)}C${f1(50 - H.w - 4)} ${f1(H.top - 13)} ${f1(50 + H.w + 4)} ${f1(H.top - 13)} ${f1(50 + H.w + 2.6)} ${f1(H.top + 11)}Q50 ${f1(H.top + 6)} ${f1(50 - H.w - 2.6)} ${f1(H.top + 11)}Z`;
  const folds = det >= 1 ? S(`M${f1(50 - H.w - 1)} ${f1(H.top + 6)}Q48 ${f1(H.top - 1)} ${f1(50 + H.w + 1)} ${f1(H.top - 2)}`, cs, 1.1) + S(`M${f1(50 - H.w + 1)} ${f1(H.top)}Q52 ${f1(H.top - 6)} ${f1(50 + H.w)} ${f1(H.top + 4)}`, cs, 1.1) + S(`M50 ${f1(H.top + 7)}L${f1(53)} ${f1(H.top - 6)}`, ch, 0.9, ' opacity=".7"') : '';
  return { back: '', front: P(o, c) + folds };
}

function eyes(t, H, mood, det, ink) {
  const xs = [50 - t.ew, 50 + t.ew], y = t.ey;
  if (mood === 'cheer') return xs.map((x) => S(`M${f1(x - 2.4)} ${f1(y + 0.8)}Q${f1(x)} ${f1(y - 2)} ${f1(x + 2.4)} ${f1(y + 0.8)}`, ink, det === 0 ? 1.9 : 1.3)).join('');
  const big = mood === 'worried' ? 1.12 : 1;
  const iris = EYE[t.eyeColor];
  return xs.map((x) => {
    if (det === 0) return E(x, y, 1.9 * big, (t.eyes === 'schmal' ? 1.4 : 2) * big, ink);
    let o = '';
    switch (t.eyes) {
      case 'punkt': o = C(x, y, 1.6 * big, ink); break;
      case 'mandel': o = (det >= 2 ? E(x, y, 2.9, 1.7 * big, '#fbf8f4') + C(x, y, 1.45, iris) : '') + C(x, y, det >= 2 ? 0.8 : 1.5, ink) + S(`M${f1(x - 2.9)} ${f1(y)}Q${f1(x)} ${f1(y - 2.4 * big)} ${f1(x + 2.9)} ${f1(y - 0.2)}`, ink, 0.8); break;
      case 'rund': o = (det >= 2 ? C(x, y, 2.3 * big, '#fbf8f4') + C(x, y + 0.2, 1.5, iris) : '') + C(x, y + 0.2, det >= 2 ? 0.85 : 1.8 * big, ink); break;
      case 'schmal': o = E(x, y, 2.2, 1.05 * big, ink) + (det >= 2 ? S(`M${f1(x - 2.6)} ${f1(y - 1)}Q${f1(x)} ${f1(y - 2.4)} ${f1(x + 2.6)} ${f1(y - 1)}`, ink, 0.6, ' opacity=".6"') : ''); break;
      default: o = C(x, y + 0.3, 1.6 * big, ink) + S(`M${f1(x - 2.6)} ${f1(y - 0.8)}Q${f1(x)} ${f1(y - 2.2)} ${f1(x + 2.6)} ${f1(y - 0.8)}`, ink, 0.9); break;
    }
    if (det >= 2 && t.eyes !== 'schmal') o += C(x + 0.55, y - 0.5, 0.42, '#ffffff');
    return o;
  }).join('');
}
function brows(t, mood, det, hc) {
  const y = t.ey - 5.2 - (mood === 'cheer' ? 1.2 : mood === 'worried' ? 0.4 : 0);
  const sw = det === 0 ? 2 : t.brows === 'kraeftig' ? 1.9 : t.brows === 'fein' ? 0.9 : 1.3;
  // innere Enden: besorgt hoch, ernst tief
  const tilt = mood === 'worried' ? -1.6 : mood === 'serious' ? 1.3 : mood === 'cheer' ? -0.3 : 0;
  const col = mix(hc, '#000000', 0.25);
  return [-1, 1].map((s) => {
    const xi = 50 + s * (t.ew - 2.6), xo = 50 + s * (t.ew + 3);
    const yi = y + tilt, yo = y + (t.brows === 'kantig' ? 0.6 : 0.2);
    const mid = t.brows === 'bogen' ? -1.6 : t.brows === 'gerade' ? -0.2 : t.brows === 'kantig' ? -1.8 : -0.9;
    const mx = t.brows === 'kantig' ? xi + (xo - xi) * 0.65 : (xi + xo) / 2;
    return t.brows === 'kantig' ? S(`M${f1(xi)} ${f1(yi)}L${f1(mx)} ${f1(Math.min(yi, yo) + mid)}L${f1(xo)} ${f1(yo + 0.8)}`, col, sw) : S(`M${f1(xi)} ${f1(yi)}Q${f1(mx)} ${f1((yi + yo) / 2 + mid)} ${f1(xo)} ${f1(yo)}`, col, sw);
  }).join('');
}
function nose(t, det, shade) {
  if (det === 0) return S('M50 49.5q-1 2.4 0.6 3', shade, 1.3);
  const y = t.ey + 4;
  switch (t.nose) {
    case 'haken': return S(`M50.6 ${f1(y)}q1.4 4.2 -0.4 5.4q-1 0.4 -2 0`, shade, 1);
    case 'rund': return E(50, y + 4.4, 2.2, 1.6, shade, ' opacity=".55"');
    case 'knopf': return C(48.6, y + 5, 0.75, shade) + C(51.4, y + 5, 0.75, shade);
    case 'breit': return S(`M47 ${f1(y + 5)}q1 1.2 3 0.8q2 0.4 3 -0.8`, shade, 1.1);
    default: return S(`M50 ${f1(y)}v4.6q-0.4 0.9 -1.6 0.6`, shade, 1);
  }
}
function mouth(t, mood, det, ink, lip) {
  const y = t.my, w = t.mw, sw = det === 0 ? 1.9 : 1.2;
  switch (mood) {
    case 'smile': return det >= 2 ? P(`M${f1(50 - w)} ${f1(y - 0.6)}Q50 ${f1(y + 4.6)} ${f1(50 + w)} ${f1(y - 0.6)}Q50 ${f1(y + 1.4)} ${f1(50 - w)} ${f1(y - 0.6)}Z`, ink) + S(`M${f1(50 - w + 1)} ${f1(y + 0.4)}Q50 ${f1(y + 1.6)} ${f1(50 + w - 1)} ${f1(y + 0.4)}`, '#ffffff', 0.7, ' opacity=".9"') : S(`M${f1(50 - w)} ${f1(y - 0.6)}Q50 ${f1(y + 3.6)} ${f1(50 + w)} ${f1(y - 0.6)}`, ink, sw);
    case 'serious': return S(`M${f1(50 - w + 0.6)} ${f1(y + 0.5)}Q50 ${f1(y - 0.2)} ${f1(50 + w - 0.6)} ${f1(y + 0.5)}`, ink, sw);
    case 'worried': return S(`M${f1(50 - w + 0.6)} ${f1(y + 1.4)}Q50 ${f1(y - 1.6)} ${f1(50 + w - 0.6)} ${f1(y + 1.4)}`, ink, sw);
    case 'cheer': return P(`M${f1(50 - w - 0.6)} ${f1(y - 1)}Q50 ${f1(y - 0.2)} ${f1(50 + w + 0.6)} ${f1(y - 1)}Q${f1(50 + w)} ${f1(y + 6)} 50 ${f1(y + 6.2)}Q${f1(50 - w)} ${f1(y + 6)} ${f1(50 - w - 0.6)} ${f1(y - 1)}Z`, ink)
      + (det >= 1 ? P(`M${f1(50 - w + 0.4)} ${f1(y - 0.6)}Q50 ${f1(y + 0.2)} ${f1(50 + w - 0.4)} ${f1(y - 0.6)}L${f1(50 + w - 1)} ${f1(y + 0.9)}Q50 ${f1(y + 1.6)} ${f1(50 - w + 1)} ${f1(y + 0.9)}Z`, '#ffffff') + E(50, y + 4.6, w * 0.5, 1.3, lip) : '');
    default: return S(`M${f1(50 - w + 0.6)} ${f1(y)}Q50 ${f1(y + 1.3)} ${f1(50 + w - 0.6)} ${f1(y)}`, ink, sw);
  }
}
function beard(t, H, hc, det) {
  const c = hc, b = t.beard;
  const jaw = `M${f1(50 - H.w + 0.3)} ${f1(H.cy + 2)}C${f1(50 - H.w + 0.5)} ${f1(H.cy + 12)} ${f1(50 - H.j)} ${f1(H.chin - 2)} 50 ${f1(H.chin + (b === 'lang' ? 7 : 1.2))}C${f1(50 + H.j)} ${f1(H.chin - 2)} ${f1(50 + H.w - 0.5)} ${f1(H.cy + 12)} ${f1(50 + H.w - 0.3)} ${f1(H.cy + 2)}`;
  const inner = `L${f1(50 + H.w - 3)} ${f1(H.cy + 3)}C${f1(50 + 8)} ${f1(t.my - 4)} ${f1(50 + 4)} ${f1(t.my - 3)} 50 ${f1(t.my - 3.2)}C${f1(50 - 4)} ${f1(t.my - 3)} ${f1(50 - 8)} ${f1(t.my - 4)} ${f1(50 - H.w + 3)} ${f1(H.cy + 3)}Z`;
  const must = P(`M${f1(50 - t.mw - 1)} ${f1(t.my - 0.4)}Q${f1(50 - 2)} ${f1(t.my - 4.4)} 50 ${f1(t.my - 2.8)}Q${f1(50 + 2)} ${f1(t.my - 4.4)} ${f1(50 + t.mw + 1)} ${f1(t.my - 0.4)}Q50 ${f1(t.my - 2)} ${f1(50 - t.mw - 1)} ${f1(t.my - 0.4)}Z`, c);
  switch (b) {
    case 'stoppeln': return P(jaw + inner, c, ' opacity=".28"');
    case 'vollbart': case 'lang': return P(jaw + inner, c) + must + (det >= 1 ? P(`M${f1(50 - t.mw + 0.6)} ${f1(t.my + 1.6)}Q50 ${f1(t.my + 3.4)} ${f1(50 + t.mw - 0.6)} ${f1(t.my + 1.6)}Q50 ${f1(t.my + 5)} ${f1(50 - t.mw + 0.6)} ${f1(t.my + 1.6)}Z`, 'var(--ppl-skin)') : '');
    case 'kurz': return P(jaw + inner, c, ' opacity=".75"') + must;
    case 'kinnbart': return P(`M${f1(50 - 4.5)} ${f1(t.my + 2)}Q50 ${f1(t.my + 1)} ${f1(50 + 4.5)} ${f1(t.my + 2)}Q${f1(50 + 4)} ${f1(H.chin + 1)} 50 ${f1(H.chin + 1.5)}Q${f1(50 - 4)} ${f1(H.chin + 1)} ${f1(50 - 4.5)} ${f1(t.my + 2)}Z`, c);
    case 'schnurrbart': return must;
    default: return must + P(`M47.5 ${f1(t.my + 2.4)}h5l-1 ${f1(H.chin - t.my - 2)}h-3z`, c);
  }
}
function glassesSvg(t, det) {
  const xs = [50 - t.ew, 50 + t.ew], y = t.ey;
  const col = t.glasses === 'dick' ? '#7d2f3f' : t.glasses === 'katze' ? '#3d2a4a' : t.glasses === 'randlos' ? '#9aa4ad' : '#2b2b30';
  const sw = det === 0 ? 1.5 : t.glasses === 'dick' || t.glasses === 'horn' ? 1.6 : t.glasses === 'randlos' ? 0.6 : 1;
  const lens = det >= 2 ? ' fill="#ffffff" fill-opacity=".18"' : ' fill="none"';
  const one = (x) => {
    switch (t.glasses) {
      case 'rund': return `<circle cx="${f1(x)}" cy="${f1(y)}" r="4"${lens} stroke="${col}" stroke-width="${sw}"/>`;
      case 'oval': return `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="4.4" ry="3.2"${lens} stroke="${col}" stroke-width="${sw}"/>`;
      case 'katze': return `<path d="M${f1(x - 4.6)} ${f1(y - 2.6)}Q${f1(x)} ${f1(y - 3.4)} ${f1(x + 4.8)} ${f1(y - 3.4)}Q${f1(x + 4.2)} ${f1(y + 3.4)} ${f1(x)} ${f1(y + 3)}Q${f1(x - 4.2)} ${f1(y + 3)} ${f1(x - 4.6)} ${f1(y - 2.6)}Z"${lens} stroke="${col}" stroke-width="${sw}"/>`;
      case 'halb': return S(`M${f1(x - 4.4)} ${f1(y)}Q${f1(x)} ${f1(y + 4.6)} ${f1(x + 4.4)} ${f1(y)}`, col, sw) + S(`M${f1(x - 4.4)} ${f1(y - 0.4)}h8.8`, col, sw * 0.6);
      case 'horn': return `<rect x="${f1(x - 4.6)}" y="${f1(y - 3.2)}" width="9.2" height="6.6" rx="2"${lens} stroke="${col}" stroke-width="${sw * 0.7}"/>` + S(`M${f1(x - 4.6)} ${f1(y - 2.6)}h9.2`, col, sw * 1.4);
      default: return `<rect x="${f1(x - 4.6)}" y="${f1(y - 3.2)}" width="9.2" height="6.6" rx="${t.glasses === 'dick' ? 2.4 : 1.4}"${lens} stroke="${col}" stroke-width="${sw}"/>`;
    }
  };
  return xs.map(one).join('') + S(`M${f1(xs[0] + 4)} ${f1(y - 0.6)}Q50 ${f1(y - 2)} ${f1(xs[1] - 4)} ${f1(y - 0.6)}`, col, sw * 0.8);
}

function clothes(t, det, skin, skinS) {
  const c = t.cloth, cs = mix(c, '#000000', 0.22), ch = mix(c, '#ffffff', 0.18), sb = t.sb;
  const body = `M${f1(50 - sb)} 101L${f1(50 - sb)} 93C${f1(50 - sb)} 83 ${f1(50 - sb + 6)} 77.5 ${f1(50 - 13)} 75.5Q50 73 ${f1(50 + 13)} 75.5C${f1(50 + sb - 6)} 77.5 ${f1(50 + sb)} 83 ${f1(50 + sb)} 93L${f1(50 + sb)} 101Z`;
  const shirtW = '#f4f2ec';
  let o = '';
  const uNeck = (fill = skin) => P('M43.5 74.6Q50 83 56.5 74.6Z', fill);
  const collar = (col = shirtW) => P('M43.6 74.4L47.4 81L50 77Z', col) + P('M56.4 74.4L52.6 81L50 77Z', col);
  switch (t.top) {
    case 'tee': o = P(body, c) + uNeck() + S('M43.5 74.8Q50 83.2 56.5 74.8', cs, 1.2); break;
    case 'vneck': o = P(body, c) + P('M44 74.6L50 85L56 74.6Z', skin) + S('M44 74.8L50 85.2L56 74.8', cs, 1.2); break;
    case 'blazer': case 'blazerTie': {
      const tie = t.top === 'blazerTie';
      o = P(body, c) + P('M42.6 74.6L50 92L57.4 74.6Z', tie ? shirtW : t.gender === 'f' ? t.cloth2 : shirtW) + collar(tie || t.gender !== 'f' ? shirtW : mix(t.cloth2, '#ffffff', 0.2));
      if (tie) o += P('M48.7 79.4L51.3 79.4L52.6 89L50 93L47.4 89Z', t.cloth2) + P('M48.2 77.6L51.8 77.6L51.2 80.2L48.8 80.2Z', mix(t.cloth2, '#000000', 0.2));
      else if (t.gender !== 'f') o += P('M46.4 74.8Q50 79.6 53.6 74.8L52.6 77.6Q50 80 47.4 77.6Z', skin);
      o += P(`M42.4 74.4L50 93L45.6 88L38.6 80.2Z`, cs) + P(`M57.6 74.4L50 93L54.4 88L61.4 80.2Z`, cs);
      if (det >= 2) o += C(50, 96.5, 0.9, mix(c, '#000000', 0.45)) + S(`M${f1(50 - sb + 8)} 92h6`, ch, 0.9, ' opacity=".7"') + P('M33.5 87h4.4l-0.4 1.4h-3.6z', '#f4f2ec', ' opacity=".9"');
      break;
    }
    case 'shirt': o = P(body, c) + P('M45 74.6L50 81L55 74.6Z', skin) + collar(ch) + S('M50 81V101', cs, 0.9) + (det >= 1 ? [86, 92, 98].map((y) => C(50.9, y, 0.6, cs)).join('') : ''); break;
    case 'polo': o = P(body, c) + P('M46 74.6L50 80L54 74.6Z', skin) + collar(ch) + S('M50 80V86', cs, 0.9) + (det >= 1 ? C(50.9, 83, 0.55, cs) : ''); break;
    case 'turtle': o = P(body, c) + P('M43.2 66.8h13.6v9.2Q50 78 43.2 76Z', ch) + (det >= 1 ? [45.5, 48.5, 51.5, 54.5].map((x) => S(`M${x} 68v7`, c, 0.6, ' opacity=".55"')).join('') : ''); break;
    case 'hoodie': o = P(body, c) + P('M40 74.6Q50 66 60 74.6Q57 82 50 82Q43 82 40 74.6Z', cs) + uNeck(skin) + S('M47.4 80.6v8M52.6 80.6v7', ch, 0.9) + (det >= 1 ? C(47.4, 89, 0.8, ch) + C(52.6, 88, 0.8, ch) : ''); break;
    case 'lab': o = P(body, '#f3f4f2') + P('M44 74.6L50 86L56 74.6Z', t.cloth2) + P('M42.6 74.4L50 89L46 87L38.6 80Z', '#dfe2e2') + P('M57.4 74.4L50 89L54 87L61.4 80Z', '#dfe2e2') + S('M50 89V101', '#c9cdcd', 0.9) + (det >= 1 ? P('M58 88h6v1.2h-6z', '#c9cdcd') + S('M60.2 85.6v3', '#3d5a80', 1.2) : ''); break;
    case 'vest': o = P(body, t.cloth2) + uNeck() + P(`M${f1(50 - sb)} 93C${f1(50 - sb)} 83 ${f1(50 - sb + 6)} 77.5 ${f1(50 - 12)} 75.6L45 101L${f1(50 - sb)} 101Z`, '#f08a24') + P(`M${f1(50 + sb)} 93C${f1(50 + sb)} 83 ${f1(50 + sb - 6)} 77.5 ${f1(50 + 12)} 75.6L55 101L${f1(50 + sb)} 101Z`, '#f08a24') + P(`M${f1(50 - sb + 0.4)} 90h${f1(sb - 5.6)}v2.4h-${f1(sb - 5.6)}zM${f1(55.2)} 90h${f1(sb - 5.6)}v2.4h-${f1(sb - 5.6)}z`, '#d9dde0'); break;
    case 'overall': o = P(body, t.cloth2) + uNeck() + (det >= 1 ? [80, 86, 92, 98].map((y) => S(`M${f1(50 - sb)} ${y}H${f1(50 + sb)}`, mix(t.cloth2, '#000000', 0.25), 0.6, ' opacity=".5"')).join('') : '') + P('M41 101V89h18v12Z', c) + P('M41 89L39 76.6l3 -0.8L44 89ZM59 89L61 76.6l-3 -0.8L56 89Z', c) + C(43, 90.6, 0.9, ch) + C(57, 90.6, 0.9, ch); break;
    case 'cardigan': o = P(body, c) + P('M44 74.6L50 92L56 74.6Z', t.cloth2) + P('M44.3 74.8Q50 79 55.7 74.8L55 76.4Q50 80.4 45 76.4Z', skin) + S('M44 74.8L50 92.4L56 74.8', cs, 1.4) + (det >= 1 ? [86, 92, 98].map((y) => C(48, y, 0.75, ch)).join('') : ''); break;
    case 'blouse': o = P(body, c) + P('M43.8 74.6Q50 84 56.2 74.6Z', skin) + S('M43.8 74.8Q50 84.4 56.2 74.8', ch, 1.2) + (det >= 1 ? S('M45.5 75.6Q50 82 54.5 75.6', '#e7c768', 0.6) + C(50, 81.4, 1, '#e7c768') : ''); break;
    case 'knit': o = P(body, c) + uNeck() + S('M43.5 74.8Q50 83.2 56.5 74.8', cs, 2.2) + (det >= 1 ? [44, 50, 56].map((x) => S(`M${x} 86l1.4 3l1.4 -3`, ch, 0.7, ' opacity=".7"')).join('') : ''); break;
    case 'uniform': o = P(body, c) + P('M45 74.6L50 81L55 74.6Z', skin) + collar(cs) + P(`M${f1(50 - sb + 4)} 78h7v2h-7z`, mix(c, '#ffffff', 0.4)) + P('M56 86h6v4h-6z', cs) + (det >= 1 ? S('M50 81V101', cs, 0.9) : ''); break;
    // ---- nur für Spielerfiguren (art/look.js)
    case 'smoking': {
      const sat = mix(c, '#ffffff', 0.16);
      o = P(body, c) + P('M42.6 74.6L50 93L57.4 74.6Z', shirtW) + collar(shirtW) + P(`M42.4 74.4L50 93L45.4 88.6L38.4 80.4Z`, sat) + P(`M57.6 74.4L50 93L54.6 88.6L61.6 80.4Z`, sat)
        + P('M45.6 77.2L50 79.2L54.4 77.2V81.4L50 79.4L45.6 81.4Z', '#16181d') + C(50, 79.3, 1.1, '#2a2d35')
        + (det >= 1 ? [84, 88.5].map((y) => C(50, y, 0.6, '#3a3d44')).join('') + P('M33.4 86.4l2.4 -1.6 2.6 1.6 -0.4 1.2h-4.2z', '#f4f2ec') : '');
      break;
    }
    case 'trikot': {
      const st2 = t.cloth2;
      o = P(body, c) + P(`M${f1(50 - sb)} 93C${f1(50 - sb)} 85 ${f1(50 - sb + 3)} 79 ${f1(50 - 13)} 75.6L40 78C37 81 ${f1(50 - sb + 3)} 86 ${f1(50 - sb + 1)} 93Z`, st2) + P(`M${f1(50 + sb)} 93C${f1(50 + sb)} 85 ${f1(50 + sb - 3)} 79 ${f1(50 + 13)} 75.6L60 78C63 81 ${f1(50 + sb - 3)} 86 ${f1(50 + sb - 1)} 93Z`, st2)
        + P('M43.6 74.6L50 82.6L56.4 74.6Z', skin) + S('M43.6 74.8L50 82.8L56.4 74.8', st2, 1.8)
        + (det >= 1 ? `<text x="57.5" y="96" text-anchor="middle" font-size="9" font-weight="800" fill="${st2}" style="font-family:inherit">1</text>` + S(`M${f1(50 - sb + 2)} 98H${f1(50 + sb - 2)}`, st2, 1.2, ' opacity=".5"') : '');
      break;
    }
    case 'lederjacke': {
      const lj = mix(c, '#000000', 0.35), lh = mix(lj, '#ffffff', 0.18);
      o = P(body, lj) + P('M43 74.6L50 90L57 74.6Z', t.cloth2) + uNeck() + S('M43.5 74.8Q50 80.5 56.5 74.8', mix(t.cloth2, '#000000', 0.2), 1)
        + P('M42.4 74.2L48 92L44 92L36.6 80.6Z', lh) + P('M57.6 74.2L52 92L56 92L63.4 80.6Z', lh) + S('M47.6 92V101', '#c9cdd3', 0.9)
        + (det >= 1 ? S(`M${f1(50 - sb + 4)} 92l5 -1`, '#c9cdd3', 0.8) + S('M38.5 83.5l3 6', lh, 0.6, ' opacity=".7"') + S('M61.5 83.5l-3 6', lh, 0.6, ' opacity=".7"') : '');
      break;
    }
    case 'dreiteiler': {
      const wv = mix(t.cloth2, '#000000', 0.25);
      o = P(body, c) + P('M42.6 74.6L50 92L57.4 74.6Z', shirtW) + collar(shirtW) + P('M44.6 79L50 92L55.4 79L56.6 101H43.4Z', wv)
        + P('M48.7 79.4L51.3 79.4L52.3 87L50 90L47.7 87Z', t.cloth2) + P('M48.2 77.6L51.8 77.6L51.2 80.2L48.8 80.2Z', mix(t.cloth2, '#000000', 0.2))
        + P(`M42.4 74.4L50 93L45.6 88L38.6 80.2Z`, cs) + P(`M57.6 74.4L50 93L54.6 88L61.4 80.2Z`, cs)
        + (det >= 1 ? [93, 96.5, 100].map((y) => C(50, y, 0.6, mix(wv, '#ffffff', 0.4))).join('') + S('M44 96q3 -1 5 1', '#e2b84a', 0.6) : '');
      break;
    }
    default: o = P(body, c) + P('M45 74.6L50 81L55 74.6Z', skin) + P('M42 74.6L46 82L50 78L54 82L58 74.6L55 73.6L50 77L45 73.6Z', cs) + S('M50 81V101', cs, 1.2) + (det >= 1 ? S(`M${f1(50 - sb + 5)} 86h7`, cs, 1) : ''); break;
  }
  if (t.acc === 'schal') o += P('M41.4 72.6Q50 79 58.6 72.6L59.8 76.8Q50 84 40.2 76.8Z', t.hatColor) + P('M53 79l4 12l-4.6 1l-2 -12z', mix(t.hatColor, '#000000', 0.12)) + (det >= 1 ? S('M53.6 89.4l4.6 -1', mix(t.hatColor, '#ffffff', 0.35), 0.7) : '');
  return o;
}

// ---------------------------------------------------------------- Zubehör der Spielerfiguren (art/look.js)
/** Zubehör über dem Gesicht: Kopfhörer, Headset, Fliege, Ketten, Anstecker, Hut, Stirnband, Krone, Lorbeer, Monokel */
export const EXTRA_IDS = ['kopfhoerer', 'headset', 'fliege', 'perlenkette', 'kette', 'anstecker', 'hut', 'stirnband', 'krone', 'lorbeer', 'monokel'];
function extras(t, H, det, list) {
  let o = '';
  const ac = t.hatColor, acD = mix(ac, '#000000', 0.3), gold = '#e8b93a', goldD = '#9a6a0a';
  for (const x of list) {
    switch (x) {
      case 'kopfhoerer': o += S(`M${f1(50 - H.w - 2.4)} ${f1(H.cy - 1)}C${f1(50 - H.w - 3)} ${f1(H.top - 13)} ${f1(50 + H.w + 3)} ${f1(H.top - 13)} ${f1(50 + H.w + 2.4)} ${f1(H.cy - 1)}`, '#2b2f38', det ? 2.4 : 3)
        + [-1, 1].map((sg) => `<rect x="${f1(50 + sg * (H.w + 1.6) - 3)}" y="${f1(H.cy - 6)}" width="6" height="10.5" rx="3" fill="#2b2f38"/>` + (det ? `<rect x="${f1(50 + sg * (H.w + 1.6) - 1.6)}" y="${f1(H.cy - 4.4)}" width="3.2" height="7.4" rx="1.6" fill="${ac}"/>` : '')).join(''); break;
      case 'headset': o += S(`M${f1(50 - H.w - 1)} ${f1(H.cy - 3)}C${f1(50 - H.w - 2)} ${f1(H.top - 11)} ${f1(50 + H.w + 2)} ${f1(H.top - 11)} ${f1(50 + H.w + 1)} ${f1(H.cy - 3)}`, '#3a3f4a', 1.4)
        + `<rect x="${f1(50 + H.w - 1.5)}" y="${f1(H.cy - 4)}" width="4.4" height="8" rx="2.2" fill="#2b2f38"/>` + S(`M${f1(50 + H.w + 0.6)} ${f1(H.cy + 3)}Q${f1(50 + H.w - 1)} ${f1(t.my + 3)} ${f1(50 + t.mw + 2.4)} ${f1(t.my + 0.8)}`, '#2b2f38', 1.1) + C(50 + t.mw + 2.4, t.my + 0.8, 1.3, ac); break;
      case 'fliege': o += P('M45.4 76.6L50 78.8L54.6 76.6V81.2L50 79L45.4 81.2Z', ac) + C(50, 78.9, 1.15, acD); break;
      case 'perlenkette': { for (let i = 0; i <= 12; i++) { const k = i / 12, x = 42.6 + 14.8 * k, y = 75 + 4 * (2 * k * (1 - k)) * 4.2; o += C(x, y, det ? 1.05 : 1.3, '#f6f1e7', ' stroke="#c9bfa8" stroke-width=".35"'); } break; }
      case 'kette': o += S('M43 75.2Q50 87 57 75.2', gold, det ? 0.9 : 1.2) + P('M50 81.6l2.2 2.6 -2.2 2.6 -2.2 -2.6z', gold, ` stroke="${goldD}" stroke-width=".4"`); break;
      case 'anstecker': o += C(38.4, 87, 2.8, gold, ` stroke="${goldD}" stroke-width=".5"`) + C(38.4, 87, 1.9, ac) + (det ? `<path d="M36.9 86.1l.75 2.1.75-1.5.75 1.5.75-2.1" fill="none" stroke="#fff" stroke-width=".5" stroke-linejoin="round"/>` : ''); break;
      case 'hut': o += P(`M${f1(50 - H.w - 0.6)} ${f1(H.top + 7)}C${f1(50 - H.w)} ${f1(H.top - 11)} ${f1(50 + H.w)} ${f1(H.top - 11)} ${f1(50 + H.w + 0.6)} ${f1(H.top + 7)}Z`, ac)
        + P(`M${f1(50 - H.w - 0.4)} ${f1(H.top + 3.4)}h${f1(2 * H.w + 0.8)}v3.2h-${f1(2 * H.w + 0.8)}z`, acD) + E(50, H.top + 7.6, H.w + 9, 2.8, mix(ac, '#000000', 0.15))
        + (det ? S(`M44 ${f1(H.top - 4)}q6 -3 12 0`, mix(ac, '#ffffff', 0.3), 0.8, ' opacity=".6"') : ''); break;
      case 'stirnband': o += P(`M${f1(50 - H.w - 0.6)} ${f1(H.top + 9)}Q50 ${f1(H.top + 4.6)} ${f1(50 + H.w + 0.6)} ${f1(H.top + 9)}L${f1(50 + H.w + 0.6)} ${f1(H.top + 12.6)}Q50 ${f1(H.top + 8.4)} ${f1(50 - H.w - 0.6)} ${f1(H.top + 12.6)}Z`, ac)
        + (det ? S(`M${f1(50 - H.w)} ${f1(H.top + 10.6)}Q50 ${f1(H.top + 6.6)} ${f1(50 + H.w)} ${f1(H.top + 10.6)}`, '#ffffff', 0.6, ' opacity=".55"') : ''); break;
      case 'krone': o += P(`M41.5 ${f1(H.top)}L41 ${f1(H.top - 9)}L45.6 ${f1(H.top - 4.6)}L50 ${f1(H.top - 11.4)}L54.4 ${f1(H.top - 4.6)}L59 ${f1(H.top - 9)}L58.5 ${f1(H.top)}Z`, gold, ` stroke="${goldD}" stroke-width=".6" stroke-linejoin="round"`)
        + P(`M41.6 ${f1(H.top - 2.4)}h16.8v2.4h-16.8z`, mix(gold, '#000000', 0.15)) + (det ? C(50, H.top - 6, 1.2, '#d0364b') + C(45.2, H.top - 3.4, 0.8, '#3b7dd8') + C(54.8, H.top - 3.4, 0.8, '#2f9a5b') + C(41, H.top - 9.4, 0.9, gold) + C(59, H.top - 9.4, 0.9, gold) + C(50, H.top - 11.8, 0.9, gold) : ''); break;
      case 'lorbeer': {
        for (const sg of [-1, 1]) for (let i = 0; i < 6; i++) {
          const a = Math.PI * (sg < 0 ? 1.1 + i * 0.075 : 1.9 - i * 0.075), x = 50 + Math.cos(a) * (H.w + 2), y = H.cy - 8 + Math.sin(a) * (H.w + 3.5);
          o += `<ellipse cx="${f1(x)}" cy="${f1(y)}" rx="1.4" ry="3" fill="${i % 2 ? '#d9a92a' : '#f0c84a'}" stroke="${goldD}" stroke-width=".3" transform="rotate(${f1((a * 180) / Math.PI + 90 + sg * 35)} ${f1(x)} ${f1(y)})"/>`;
        }
        break;
      }
      case 'monokel': { const x = 50 + t.ew, y = t.ey; o += `<circle cx="${f1(x)}" cy="${f1(y)}" r="4.1" fill="#ffffff" fill-opacity=".18" stroke="${gold}" stroke-width="${det ? 0.9 : 1.3}"/>` + S(`M${f1(x + 2.6)} ${f1(y + 3.2)}Q${f1(x + 5)} ${f1(y + 14)} ${f1(x + 2)} 76`, gold, 0.5, ' opacity=".85"'); break; }
      default: break;
    }
  }
  return o;
}

// ---------------------------------------------------------------- Zusammensetzen
const CACHE = new Map();
const DET = (size) => (size <= 44 ? 0 : size < 112 ? 1 : 2);
/**
 * Porträt als SVG-Text.
 * @param {{seed?:string|number, mood?:string|number, role?:string, size?:number, name?:string, gender?:'f'|'m'|'x', age?:number, label?:string, cls?:string}} o
 */
export function portrait(o = {}) {
  const size = Math.max(16, Math.round(o.size ?? 48));
  const mood = moodOf(o.mood);
  const seed = String(o.seed ?? o.name ?? '');
  const ov = o.traits && typeof o.traits === 'object' ? o.traits : null;
  const xs = Array.isArray(o.extra) ? o.extra.filter((x) => EXTRA_IDS.includes(x)) : [];
  const key = `${seed}|${mood}|${size}|${o.role ?? ''}|${o.gender ?? ''}|${o.age ?? ''}|${o.name ?? ''}|${o.label ?? ''}|${o.cls ?? ''}${ov ? `|${JSON.stringify(ov)}` : ''}${xs.length ? `|${xs.join(',')}` : ''}${o.bare ? '|b' : ''}`;
  const hit = CACHE.get(key);
  if (hit) return hit;
  // traits: einzelne Merkmale fest vorgeben (Spielerfiguren aus art/look.js); extra: Zubehör; bare: ohne Hintergrund
  const t0 = portraitTraits({ seed, role: o.role, gender: o.gender, age: o.age, name: o.name });
  const t = ov ? { ...t0, ...ov } : t0;
  const det = DET(size);
  const F = FACES[t.face];
  const H = { w: F.w + t.fw * 0.6, j: F.j, chin: F.chin, top: F.top, cy: 44 };
  const skin = SKIN[t.skin], skinS = mix(skin, '#5a2e1a', 0.2), skinD = mix(skin, '#2a140b', 0.35);
  const ink = lum(skin) > 0.35 ? mix(skin, '#1b0f0a', 0.8) : mix(skin, '#0d0705', 0.75);
  const lip = mix(skin, '#9b3b3b', 0.35);
  const hc = HAIR[t.hairColor] ?? HAIR.braun;
  const [bg1, bg2] = BG[t.bg];
  const uid = `p${(hashStr(key) >>> 0).toString(36)}`;
  const cover = COVER.has(t.hair);
  const hl = cover ? coverLayer(t, H, det) : hairLayers(t, H, hc, det);
  let g = '';
  // Hintergrund
  if (o.bare) g += det >= 2 ? `<defs><linearGradient id="${uid}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".16"/><stop offset=".6" stop-color="#ffffff" stop-opacity="0"/></linearGradient></defs>` : '';
  else g += det >= 1 ? `<defs><radialGradient id="${uid}b" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></radialGradient>${det >= 2 ? `<linearGradient id="${uid}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".16"/><stop offset=".6" stop-color="#ffffff" stop-opacity="0"/></linearGradient>` : ''}</defs><rect width="100" height="100" fill="url(#${uid}b)"/>` : `<rect width="100" height="100" fill="${bg1}"/>`;
  if (det >= 2 && !o.bare) g += C(82, 18, 12, '#ffffff', ' opacity=".18"') + C(14, 84, 9, bg2, ' opacity=".6"');
  g += hl.back;
  // Hals und Kleidung
  g += P(`M43.6 ${f1(H.chin - 8)}h12.8v${f1(16 + t.neckLen)}Q50 ${f1(H.chin + 14 + t.neckLen)} 43.6 ${f1(H.chin + 8 + t.neckLen)}Z`, skinS);
  g += clothes(t, det, skinS, skinD);
  // Ohren
  if (!cover) g += E(50 - H.w, 46, 2.8, 4.6, skinS) + E(50 + H.w, 46, 2.8, 4.6, skinS) + (det >= 2 ? E(50 - H.w + 0.4, 46, 1.2, 2.6, skinD, ' opacity=".35"') + E(50 + H.w - 0.4, 46, 1.2, 2.6, skinD, ' opacity=".35"') : '');
  // Kopf
  g += P(headPath(H), skin);
  if (det >= 2) g += P(headPath(H), `url(#${uid}s)`) + E(50, H.chin - 1, H.j * 0.9, 2, skinS, ' opacity=".35"');
  // Altersspuren
  if (det >= 1 && t.age >= 2) {
    const wr = mix(skin, '#3a1d10', 0.35), op = t.age === 3 ? '.7' : '.45';
    g += S(`M${f1(50 - t.mw - 1.6)} ${f1(t.my - 4.6)}q-1.2 2.6 -0.2 4.6M${f1(50 + t.mw + 1.6)} ${f1(t.my - 4.6)}q1.2 2.6 0.2 4.6`, wr, 0.7, ` opacity="${op}"`);
    if (t.age === 3 || det >= 2) g += S(`M44 ${f1(t.ey - 10.2)}q6 -1.4 12 0`, wr, 0.6, ` opacity="${op}"`) + (det >= 2 ? S(`M${f1(50 - t.ew - 4.4)} ${f1(t.ey - 0.4)}l-1.6 -0.8M${f1(50 - t.ew - 4.4)} ${f1(t.ey + 1)}l-1.6 0.6M${f1(50 + t.ew + 4.4)} ${f1(t.ey - 0.4)}l1.6 -0.8M${f1(50 + t.ew + 4.4)} ${f1(t.ey + 1)}l1.6 0.6`, wr, 0.5, ` opacity="${op}"`) : '');
  }
  if (det >= 1 && (t.blush || mood === 'cheer' || mood === 'smile')) g += E(50 - t.ew - 1, t.my - 3, 2.8, 1.6, '#e06a6a', ` opacity="${mood === 'cheer' ? '.28' : '.16'}"`) + E(50 + t.ew + 1, t.my - 3, 2.8, 1.6, '#e06a6a', ` opacity="${mood === 'cheer' ? '.28' : '.16'}"`);
  if (det >= 2 && t.freckles) g += [[-9, 0], [-7, 1.4], [-10, 1.8], [9, 0], [7, 1.4], [10, 1.8]].map(([x, y]) => C(50 + x, t.ey + 5 + y, 0.4, skinD, ' opacity=".6"')).join('');
  g += eyes(t, H, mood, det, ink);
  if (!cover || det >= 0) g += brows(t, mood, det, cover ? '#3a2a20' : hc);
  g += nose(t, det, skinD);
  if (t.beard && !(t.beard === 'stoppeln' && det === 0)) g += beard(t, H, t.hairColor === 'weiss' || t.hairColor === 'silber' ? hc : mix(hc, '#000000', 0.08), det);
  g += mouth(t, mood, det, mix(ink, '#7a2b2b', 0.25), lip);
  // Schmuck an den Ohren
  if (t.earrings && !cover && !LONG.has(t.hair) && det >= 1) {
    const ec = '#e2b84a';
    g += [-1, 1].map((s) => (t.earrings === 'ring' ? `<circle cx="${f1(50 + s * H.w)}" cy="52.6" r="1.8" fill="none" stroke="${ec}" stroke-width="0.8"/>` : t.earrings === 'tropfen' ? E(50 + s * H.w, 53, 0.9, 1.6, ec) : C(50 + s * H.w, 50.6, 0.9, ec))).join('');
  }
  g += hl.front;
  if (t.glasses) g += glassesSvg(t, det);
  if (xs.length) g += extras(t, H, det, xs);
  // Schutzhelm
  if (t.acc === 'helm' && !cover) {
    const hc2 = t.part > 0 ? '#f2c230' : t.part < -4 ? '#f4f4f0' : '#f08a24';
    g += P(`M${f1(50 - H.w - 2)} ${f1(H.top + 9)}C${f1(50 - H.w - 2)} ${f1(H.top - 12)} ${f1(50 + H.w + 2)} ${f1(H.top - 12)} ${f1(50 + H.w + 2)} ${f1(H.top + 9)}Z`, hc2)
      + P(`M${f1(50 - H.w - 5)} ${f1(H.top + 8)}h${f1(2 * H.w + 10)}v2.6h-${f1(2 * H.w + 10)}z`, mix(hc2, '#000000', 0.15)) + P(`M47.6 ${f1(H.top - 6.6)}h4.8v14h-4.8z`, mix(hc2, '#ffffff', 0.25));
  }
  const label = o.label ?? (o.name ? `Porträt von ${o.name}` : '');
  const a11y = label ? ` role="img" aria-label="${escA(label)}"` : ' aria-hidden="true"';
  g = g.replace(/var\(--ppl-skin\)/g, skin);
  const svg = `<svg class="ppl-pt ppl-d${det}${o.cls ? ` ${escA(o.cls)}` : ''}" viewBox="4 6 92 92" width="${size}" height="${size}"${a11y} focusable="false">${g}</svg>`;
  if (CACHE.size > 800) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, svg);
  return svg;
}

/** Porträt einer benannten Figur: Name als Startwert und Beschriftung */
export function person(name, { mood, role, size = 40, cls = '', seed } = {}) {
  return portrait({ seed: seed ?? name, name, mood, role, size, cls });
}
