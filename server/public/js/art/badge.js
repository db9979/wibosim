// Erzeugte Abzeichen (prozedurales SVG): aus einem Startwert (z. B. der ID eines Erfolgs) entstehen Form, Rand,
// Motiv, Farbpalette, Muster und kleine Details. Gleicher Startwert → gleiches Bild; verschiedene Startwerte sehen
// fast immer verschieden aus. Gesperrte Abzeichen erscheinen als graue Silhouette.
// Reines SVG ohne Bilder aus dem Netz; alle Motive sind hier von Hand gezeichnet (Kasten 0..40).

// ---------------------------------------------------------------- Zufall aus dem Startwert
/** FNV-1a über den Text, dann gemischt – liefert eine 32-Bit-Zahl */
export function seedHash(s) {
  let h = 2166136261 >>> 0;
  const t = String(s ?? '');
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0; h ^= h >>> 15;
  return h >>> 0;
}
/** kleiner Zufallsgenerator (mulberry32) */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r1 = (x) => Math.round(x * 10) / 10;

// ---------------------------------------------------------------- Farbpaletten (Verlauf oben/unten, Motiv, Akzent, Schatten)
export const PALETTES = [
  { id: 'fjord', a: '#2a7fb8', b: '#0f3a5c', m: '#eef7ff', x: '#7fd1ff', d: '#0a2740' },
  { id: 'tanne', a: '#2f8a57', b: '#164a2c', m: '#f1ffe9', x: '#b9e68c', d: '#0d3019' },
  { id: 'bernstein', a: '#f2ad3d', b: '#b8641a', m: '#fff7e2', x: '#7a3b0a', d: '#6b3207' },
  { id: 'weinrot', a: '#a8344f', b: '#5e1528', m: '#ffe9ef', x: '#ffb3c4', d: '#3d0c19' },
  { id: 'lavendel', a: '#8466de', b: '#45309a', m: '#f3eeff', x: '#d2c2ff', d: '#2a1b66' },
  { id: 'petrol', a: '#169393', b: '#0a4f57', m: '#e8fffb', x: '#76e6d4', d: '#063438' },
  { id: 'schiefer', a: '#64768f', b: '#2f3a4c', m: '#f0f4fa', x: '#b3c9e6', d: '#1c2431' },
  { id: 'koralle', a: '#f27a5e', b: '#b33b2e', m: '#fff2ec', x: '#ffd166', d: '#6e1f16' },
  { id: 'nachtblau', a: '#2b3a6e', b: '#10183a', m: '#ffe39a', x: '#8fb6ff', d: '#070c22' },
  { id: 'moos', a: '#869a33', b: '#4a5714', m: '#fbffe8', x: '#ecdf74', d: '#2d360b' },
  { id: 'ozean', a: '#2e93e0', b: '#1450a0', m: '#ffffff', x: '#ffd166', d: '#0b2f63' },
  { id: 'pflaume', a: '#7a3478', b: '#3a113f', m: '#ffe8fb', x: '#f4a9e8', d: '#250829' },
  { id: 'sand', a: '#e3c389', b: '#a07d44', m: '#3c2a10', x: '#fff4d8', d: '#5a4220' },
  { id: 'gletscher', a: '#c8e8f5', b: '#7fb2cf', m: '#12324a', x: '#ffffff', d: '#2b5571' },
  { id: 'rost', a: '#bd5a2e', b: '#6e2c12', m: '#fff2e8', x: '#f7c47b', d: '#43190a' },
  { id: 'smaragd', a: '#1aae79', b: '#0b6347', m: '#ecfff7', x: '#ffe08a', d: '#06402d' },
  { id: 'kirsche', a: '#d94141', b: '#8e1c1c', m: '#fff4f4', x: '#ffd166', d: '#5a0f0f' },
  { id: 'graphit', a: '#434852', b: '#1c1f25', m: '#f6c752', x: '#8fd3ff', d: '#0c0e12' },
];

// ---------------------------------------------------------------- Metall der Seltenheit (Bronze, Silber, Gold, Platin)
// a/b: Grundtöne des Verlaufs, hi/lo: Glanzlicht und Tiefe, n: Zahl der Sterne, gem: Edelstein (nur Platin)
const METAL = {
  bronze: { a: '#f0b27a', b: '#8a4f22', hi: '#ffe0c2', lo: '#5a3013', n: 1 },
  silver: { a: '#f6f8fc', b: '#8f9bb0', hi: '#ffffff', lo: '#5b667a', n: 2 },
  gold: { a: '#ffe68f', b: '#c4860f', hi: '#fff6cf', lo: '#7d5205', n: 3 },
  platinum: { a: '#eef3fa', b: '#8696ad', hi: '#ffffff', lo: '#3d4b60', n: 4, gem: '#9fdcff' },
};
/** Stufen für die freie Wahl aus dem Startwert (Platin nur gezielt, z. B. für die schwersten Erfolge) */
export const TIERS = ['bronze', 'silver', 'gold'];
/** alle Seltenheitsstufen, aufsteigend */
export const RARITIES = ['bronze', 'silver', 'gold', 'platinum'];
/** deutsche Namen der Seltenheitsstufen */
export const RARITY_LABEL = { bronze: 'Bronze', silver: 'Silber', gold: 'Gold', platinum: 'Platin' };

// ---------------------------------------------------------------- Motive (Kasten 0..40; F = Motiv, A = Akzent, D = Schatten)
const sw = (w) => `stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" fill="none"`;
const star5 = (cx, cy, R, r, fill) => {
  let p = '';
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const q = i % 2 ? r : R; p += `${i ? 'L' : 'M'}${r1(cx + q * Math.cos(a))} ${r1(cy + q * Math.sin(a))}`; }
  return `<path d="${p}Z" fill="${fill}"/>`;
};
const spark = (cx, cy, s, fill) => `<path d="M${cx} ${cy - s}Q${cx} ${cy} ${cx + s} ${cy}Q${cx} ${cy} ${cx} ${cy + s}Q${cx} ${cy} ${cx - s} ${cy}Q${cx} ${cy} ${cx} ${cy - s}Z" fill="${fill}"/>`;

/** Motiv-Bibliothek: id → (F, A, D) => SVG-Gruppe im Kasten 40×40 */
export const MOTIFS = {
  bull: (F, A, D) => `<path d="M4 9c1.5 6.5 6 9.5 11 9.5h10c5 0 9.5-3 11-9.5-.6 7.5-4.2 11.8-9 13v5.5c0 4.6-3.3 8-7 8s-7-3.4-7-8V22C8.2 20.8 4.6 16.5 4 9z" fill="${F}"/><circle cx="16.6" cy="31.2" r="1.3" fill="${D}"/><circle cx="23.4" cy="31.2" r="1.3" fill="${D}"/><circle cx="15.5" cy="22.8" r="1.4" fill="${D}"/><circle cx="24.5" cy="22.8" r="1.4" fill="${D}"/><path d="M15 18.5h10" stroke="${A}" ${sw(1.6)}/>`,
  bear: (F, A, D) => `<circle cx="10.5" cy="11" r="5.2" fill="${F}"/><circle cx="29.5" cy="11" r="5.2" fill="${F}"/><circle cx="20" cy="22" r="12.5" fill="${F}"/><ellipse cx="20" cy="27" rx="6.2" ry="4.6" fill="${A}"/><circle cx="20" cy="25.4" r="1.9" fill="${D}"/><circle cx="15.2" cy="19" r="1.5" fill="${D}"/><circle cx="24.8" cy="19" r="1.5" fill="${D}"/>`,
  chartUp: (F, A) => `<path d="M6 5v29h29" stroke="${F}" ${sw(3)}/><path d="M10 28l7-8 5 5 10-12" stroke="${A}" ${sw(3.2)}/><path d="M26.5 12.5H33v6.5" stroke="${A}" ${sw(3.2)}/>`,
  chartDown: (F, A) => `<path d="M6 5v29h29" stroke="${F}" ${sw(3)}/><path d="M10 11l7 8 5-5 10 12" stroke="${A}" ${sw(3.2)}/><path d="M26.5 26.5H33V20" stroke="${A}" ${sw(3.2)}/>`,
  candles: (F, A) => `<path d="M10 6v28M20 4v30M30 8v24" stroke="${F}" ${sw(1.8)}/><rect x="6.5" y="12" width="7" height="13" rx="1.2" fill="${A}"/><rect x="16.5" y="9" width="7" height="10" rx="1.2" fill="${F}"/><rect x="26.5" y="14" width="7" height="12" rx="1.2" fill="${A}"/>`,
  coin: (F, A, D) => `<circle cx="20" cy="20" r="15" fill="${F}"/><circle cx="20" cy="20" r="11.5" fill="none" stroke="${D}" stroke-width="1.4" stroke-dasharray="1.6 1.6"/><path d="M12.5 14l3.2 12 4.3-9 4.3 9 3.2-12" stroke="${D}" ${sw(2.4)}/><path d="M11.5 19.5h17" stroke="${A}" ${sw(1.4)}/>`,
  coinStack: (F, A, D) => `<ellipse cx="20" cy="31" rx="12" ry="4" fill="${F}"/><rect x="8" y="23" width="24" height="8" fill="${F}"/><ellipse cx="20" cy="23" rx="12" ry="4" fill="${A}"/><rect x="8" y="15" width="24" height="8" fill="${F}"/><ellipse cx="20" cy="15" rx="12" ry="4" fill="${A}"/><rect x="8" y="7" width="24" height="8" fill="${F}"/><ellipse cx="20" cy="7" rx="12" ry="4" fill="${A}"/><path d="M8 15v-8M32 15V7M8 23v-8M32 23v-8M8 31v-8M32 31v-8" stroke="${D}" stroke-width="1" opacity=".5"/>`,
  scale: (F, A) => `<path d="M20 5v29M12 35h16M7 10h26" stroke="${F}" ${sw(2.6)}/><circle cx="20" cy="6" r="2.4" fill="${A}"/><path d="M7 10l-4.5 10h9zM33 10l-4.5 10h9z" stroke="${F}" ${sw(1.6)}/><path d="M2.5 20a4.5 3 0 0 0 9 0zM28.5 20a4.5 3 0 0 0 9 0z" fill="${A}"/>`,
  gavel: (F, A) => `<g transform="rotate(-40 20 18)"><rect x="9" y="7" width="18" height="9" rx="2" fill="${F}"/><rect x="7" y="6" width="4" height="11" rx="1.2" fill="${A}"/><rect x="25" y="6" width="4" height="11" rx="1.2" fill="${A}"/><rect x="16.5" y="16" width="3.4" height="18" rx="1.5" fill="${F}"/></g><rect x="20" y="31" width="16" height="5" rx="1.5" fill="${A}"/>`,
  rocket: (F, A, D) => `<path d="M20 3c6.5 5 9 12.5 7.5 21h-15C11 15.5 13.5 8 20 3z" fill="${F}"/><circle cx="20" cy="14" r="3.4" fill="${D}"/><circle cx="20" cy="14" r="1.8" fill="${A}"/><path d="M12.6 19l-5 6.5 1.5 4 4.5-3.5zM27.4 19l5 6.5-1.5 4-4.5-3.5z" fill="${A}"/><path d="M15.5 25.5h9L22.5 33 20 37.5 17.5 33z" fill="${A}" opacity=".9"/>`,
  lighthouse: (F, A, D) => `<path d="M15 14h10l2.5 21h-15z" fill="${F}"/><path d="M14.3 20.5h11.4l.7 5H13.6z" fill="${D}" opacity=".55"/><rect x="14" y="9" width="12" height="5" rx="1" fill="${A}"/><path d="M13 9l7-5 7 5z" fill="${F}"/><path d="M26 10.5l10-4v8zM14 10.5l-10-4v8z" fill="${A}" opacity=".55"/><path d="M8 36h24" stroke="${F}" ${sw(2.2)}/>`,
  crown: (F, A) => `<path d="M5 30L3.5 11l9 8L20 6l7.5 13 9-8L35 30z" fill="${F}"/><rect x="5" y="30" width="30" height="5" rx="1.5" fill="${F}"/><circle cx="20" cy="22" r="2.6" fill="${A}"/><circle cx="11.5" cy="25" r="1.8" fill="${A}"/><circle cx="28.5" cy="25" r="1.8" fill="${A}"/><circle cx="3.5" cy="11" r="2" fill="${A}"/><circle cx="20" cy="6" r="2.2" fill="${A}"/><circle cx="36.5" cy="11" r="2" fill="${A}"/>`,
  handshake: (F, A, D) => `<path d="M1.5 15.5l6-4 3.5 1.5L5 26l-4-2z" fill="${A}"/><path d="M38.5 15.5l-6-4-3.5 1.5L35 26l4-2z" fill="${A}"/><path d="M10.5 13.5l6.5-2.5 5 2 7-1.5 4.5 3.5-5 11.5-6.5 5c-1.7 1.3-3.6.8-4.6-.6l-1.2-1.5-1.6 1c-1.5.8-3.3.2-4-1.3L6.5 25z" fill="${F}"/><path d="M17 11l-4.5 6.2c1.2 1.6 3.4 1.8 4.8.4L20.5 14M17.5 24l3 3.3M20 21.5l3.4 3.6M22.6 19l3.2 3.4" stroke="${D}" ${sw(1.3)} opacity=".7"/>`,
  factory: (F, A, D) => `<path d="M3 35V18l8 5v-5l8 5v-5l8 5V8h6v27z" fill="${F}"/><rect x="8" y="27" width="4" height="4" fill="${D}" opacity=".6"/><rect x="16" y="27" width="4" height="4" fill="${D}" opacity=".6"/><rect x="24" y="27" width="4" height="4" fill="${D}" opacity=".6"/><circle cx="31" cy="5" r="2.4" fill="${A}" opacity=".85"/><circle cx="35" cy="3" r="1.6" fill="${A}" opacity=".6"/>`,
  leaf: (F, A) => `<path d="M7 33C5 18 15 6 34 5c1 18-9 30-24 29z" fill="${F}"/><path d="M8 33C14 24 21 17 30 10M15 25l-1-7M20 20l6 0.5M23 15.5l-.5-5" stroke="${A}" ${sw(1.6)}/>`,
  bolt: (F, A) => `<path d="M23 3L8 22.5h10L15.5 37 32 16H21.5z" fill="${F}"/><path d="M23 3L8 22.5h4" stroke="${A}" ${sw(1.4)} opacity=".8"/>`,
  target: (F, A, D) => `<circle cx="18" cy="22" r="14" fill="${F}"/><circle cx="18" cy="22" r="9.5" fill="${D}" opacity=".35"/><circle cx="18" cy="22" r="5" fill="${F}"/><circle cx="18" cy="22" r="2" fill="${A}"/><path d="M18 22L35 5" stroke="${A}" ${sw(2.2)}/><path d="M30 4.5h5.5V10" stroke="${A}" ${sw(2.2)}/>`,
  chip: (F, A, D) => `<rect x="10" y="10" width="20" height="20" rx="3" fill="${F}"/><rect x="15" y="15" width="10" height="10" rx="1.5" fill="${A}"/><path d="M15 10V4M20 10V4M25 10V4M15 36v-6M20 36v-6M25 36v-6M10 15H4M10 20H4M10 25H4M36 15h-6M36 20h-6M36 25h-6" stroke="${F}" ${sw(2)}/><circle cx="13.5" cy="13.5" r="1" fill="${D}"/>`,
  pie: (F, A) => `<path d="M18 7a14 14 0 1 0 14 14H18z" fill="${F}"/><path d="M22 3a14 14 0 0 1 14 14H22z" fill="${A}"/>`,
  moneybag: (F, A, D) => `<path d="M14 8h12l-3 5c7 3 11 9 11 15 0 5-4 8-14 8S6 33 6 28c0-6 4-12 11-15z" fill="${F}"/><path d="M15 13h10" stroke="${A}" ${sw(2.2)}/><path d="M14.5 20l2.5 9 3-6 3 6 2.5-9" stroke="${D}" ${sw(2)}/>`,
  bandage: (F, A, D) => `<g transform="rotate(-35 20 20)"><rect x="3" y="13" width="34" height="14" rx="7" fill="${F}"/><rect x="14" y="13" width="12" height="14" fill="${A}"/><circle cx="18" cy="17.5" r=".9" fill="${D}"/><circle cx="22" cy="17.5" r=".9" fill="${D}"/><circle cx="18" cy="22.5" r=".9" fill="${D}"/><circle cx="22" cy="22.5" r=".9" fill="${D}"/></g>`,
  cycle: (F, A) => `<path d="M31 14A12.5 12.5 0 0 0 9 13" stroke="${F}" ${sw(3)}/><path d="M9 26a12.5 12.5 0 0 0 22 1" stroke="${A}" ${sw(3)}/><path d="M32 6v8.5h-8.5" stroke="${F}" ${sw(3)}/><path d="M8 34v-8.5h8.5" stroke="${A}" ${sw(3)}/>`,
  ballot: (F, A, D) => `<path d="M14 4h13l-1 16H15z" fill="${A}"/><path d="M17.5 10l2.2 2.4 4-5" stroke="${D}" ${sw(1.8)}/><rect x="5" y="17" width="30" height="19" rx="2.5" fill="${F}"/><rect x="11" y="16" width="18" height="3.4" rx="1.4" fill="${D}"/>`,
  check: (F, A, D) => `<circle cx="20" cy="20" r="15.5" fill="${F}"/><path d="M12 20.5l5.5 5.5L29 14" stroke="${D}" ${sw(3.6)}/><path d="M9.5 13A12.5 12.5 0 0 1 20 7.5" stroke="${A}" ${sw(1.6)}/>`,
  swords: (F, A) => `<path d="M7 5l17 17M33 5L16 22" stroke="${F}" ${sw(3.4)}/><path d="M20 26l-6 6M20 26l6 6" stroke="${F}" ${sw(3)}/><path d="M11 25l6 6M29 25l-6 6" stroke="${A}" ${sw(3)}/><circle cx="12" cy="34" r="2.6" fill="${A}"/><circle cx="28" cy="34" r="2.6" fill="${A}"/>`,
  star: (F, A) => `${star5(20, 21, 16, 7, F)}${star5(20, 21, 8, 3.5, A)}`,
  podium: (F, A, D) => `<rect x="14" y="14" width="12" height="22" rx="1" fill="${F}"/><rect x="3" y="21" width="11" height="15" rx="1" fill="${A}"/><rect x="26" y="25" width="11" height="11" rx="1" fill="${A}"/><path d="M19 19.5l2-1.5v8" stroke="${D}" ${sw(2)}/>${star5(20, 7, 4.5, 2, F)}`,
  trophy: (F, A, D) => `<path d="M11 5h18v8c0 6-4 10-9 10s-9-4-9-10z" fill="${F}"/><path d="M11 8H5c0 6 3 9 7 9.5M29 8h6c0 6-3 9-7 9.5" stroke="${F}" ${sw(2.4)}/><rect x="17.5" y="22" width="5" height="6" fill="${F}"/><rect x="11" y="28" width="18" height="7" rx="1.5" fill="${A}"/><path d="M15 9.5v4.5" stroke="${D}" ${sw(1.8)} opacity=".45"/>`,
  network: (F, A) => `<path d="M20 9L8 20l12 11 12-11zM8 20h24M20 9v22" stroke="${F}" ${sw(1.8)}/><circle cx="20" cy="8" r="4" fill="${A}"/><circle cx="7" cy="20" r="4" fill="${F}"/><circle cx="33" cy="20" r="4" fill="${F}"/><circle cx="20" cy="32" r="4" fill="${A}"/><circle cx="20" cy="20" r="2.5" fill="${A}"/>`,
  globe: (F, A, D) => `<circle cx="20" cy="20" r="15" fill="${F}"/><path d="M5 20h30M20 5c-6 4-6 26 0 30M20 5c6 4 6 26 0 30M8 12h24M8 28h24" stroke="${D}" ${sw(1.3)} opacity=".55"/><path d="M12 15c3-2 5 1 8 0s3 3 1 5-5 1-6 4-4 1-4-2 0-5 1-7z" fill="${A}" opacity=".85"/>`,
  flame: (F, A) => `<path d="M20 3c2 7 11 10 11 21 0 7-5 12-11 12S9 31 9 24c0-6 3-9 5-11 0 4 2 6 4 6 0-6-1-11 2-16z" fill="${F}"/><path d="M20 20c1 4 6 5 6 10 0 3-3 5-6 5s-6-2-6-5c0-3 2-4 3-5 0 2 1 3 2 3 0-3 0-5 1-8z" fill="${A}"/>`,
  ticket: (F, A, D) => `<path d="M4 11h32v6a3 3 0 0 0 0 6v6H4v-6a3 3 0 0 0 0-6z" fill="${F}"/><path d="M27 11v18" stroke="${D}" stroke-width="1.4" stroke-dasharray="2 2"/>${star5(15.5, 20, 5, 2.2, A)}`,
  gift: (F, A, D) => `<rect x="6" y="17" width="28" height="18" rx="1.5" fill="${F}"/><rect x="4" y="12" width="32" height="6" rx="1.5" fill="${F}"/><rect x="17.5" y="12" width="5" height="23" fill="${A}"/><path d="M20 12c-3-6-10-7-10-3s6 3 10 3zM20 12c3-6 10-7 10-3s-6 3-10 3z" fill="${A}"/><path d="M6 18h28" stroke="${D}" stroke-width="1" opacity=".4"/>`,
  archive: (F, A, D) => `<rect x="4" y="7" width="32" height="8" rx="1.5" fill="${A}"/><rect x="6" y="15" width="28" height="19" rx="1.5" fill="${F}"/><rect x="15" y="19" width="10" height="4" rx="2" fill="${D}" opacity=".6"/>`,
  scroll: (F, A, D) => `<path d="M9 7h20c3 0 4 2 4 4v20c0 2.5-2 4-4 4H11c-2 0-3-1.5-3-3.5V7z" fill="${F}"/><path d="M9 7a3 3 0 0 0-3 3v3h3" fill="${A}"/><path d="M13 13h14M13 18h14M13 23h10" stroke="${D}" ${sw(1.5)} opacity=".6"/><circle cx="27" cy="29" r="3.4" fill="${A}"/>`,
  alarm: (F, A, D) => `<circle cx="20" cy="22" r="13" fill="${F}"/><path d="M20 14v8.5l5.5 3" stroke="${D}" ${sw(2.4)}/><path d="M5 9a6 6 0 0 1 8-4M35 9a6 6 0 0 0-8-4" stroke="${A}" ${sw(3)}/><path d="M11 33l-3 3.5M29 33l3 3.5" stroke="${F}" ${sw(2.4)}/>`,
  flag: (F, A) => `<path d="M8 4v33" stroke="${F}" ${sw(2.6)}/><path d="M9.5 6c7-3 11 3 18 0 2-1 4-1 5 0v15c-1-1-3-1-5 0-7 3-11-3-18 0z" fill="${A}"/><path d="M9.5 13.5c7-3 11 3 18 0 2-1 4-1 5 0" stroke="${F}" ${sw(1.2)} opacity=".6"/>`,
  book: (F, A, D) => `<path d="M20 9c-5-3-11-3-16-1v25c5-2 11-2 16 1zM20 9c5-3 11-3 16-1v25c-5-2-11-2-16 1z" fill="${F}"/><path d="M20 9v25" stroke="${D}" stroke-width="1.4"/><path d="M8 14c3-1 6-1 9 0M8 19c3-1 6-1 9 0M23 14c3-1 6-1 9 0M23 19c3-1 6-1 9 0" stroke="${A}" ${sw(1.3)}/>`,
  cap: (F, A) => `<path d="M2 15L20 7l18 8-18 8z" fill="${F}"/><path d="M9 18.5V27c3 3 7 4 11 4s8-1 11-4v-8.5L20 23z" fill="${F}" opacity=".85"/><path d="M34 16.5V27" stroke="${A}" ${sw(1.6)}/><circle cx="34" cy="28.5" r="2" fill="${A}"/>`,
  anchor: (F, A) => `<circle cx="20" cy="7" r="3.4" stroke="${F}" ${sw(2.4)}/><path d="M20 10.5V35M12 16h16M6 23c1 8 7 12 14 12s13-4 14-12" stroke="${F}" ${sw(2.6)}/><path d="M3.5 25l2.5-3 3 2.5M36.5 25L34 22l-3 2.5" stroke="${A}" ${sw(2.2)}/>`,
  key: (F, A, D) => `<circle cx="12" cy="20" r="8.5" fill="${F}"/><circle cx="12" cy="20" r="3.2" fill="${D}" opacity=".6"/><path d="M20 20h16M30 20v6M35 20v5" stroke="${F}" ${sw(3.2)}/><path d="M7 15.5a6 6 0 0 1 4-2" stroke="${A}" ${sw(1.5)}/>`,
  hourglass: (F, A) => `<path d="M9 4h22M9 36h22" stroke="${F}" ${sw(2.8)}/><path d="M11 5c0 8 7 11 7 15s-7 7-7 15h18c0-8-7-11-7-15s7-7 7-15z" fill="${F}" opacity=".9"/><path d="M14.5 10h11c-1 3-4.5 5-5.5 7-1-2-4.5-4-5.5-7zM14 33c1-3 4-5 6-5.5 2 .5 5 2.5 6 5.5z" fill="${A}"/>`,
  bell: (F, A, D) => `<path d="M20 5c-7 0-10 6-10 12v8l-4 5h28l-4-5v-8c0-6-3-12-10-12z" fill="${F}"/><circle cx="20" cy="33.5" r="3.4" fill="${A}"/><rect x="18" y="2" width="4" height="4.5" rx="1.5" fill="${A}"/><path d="M14 13c.8-2.5 2.5-4 4.5-4.5" stroke="${D}" ${sw(1.5)} opacity=".45"/>`,
  magnifier: (F, A) => `<circle cx="16" cy="16" r="10.5" stroke="${F}" ${sw(3.4)}/><path d="M24 24l10 10" stroke="${F}" ${sw(4.6)}/><path d="M10.5 18l3.5-4 3 2.5 4-5" stroke="${A}" ${sw(2)}/>`,
  compass: (F, A, D) => `<circle cx="20" cy="20" r="15.5" stroke="${F}" ${sw(1.8)}/><path d="M20 3l4 17-4 17-4-17z" fill="${F}"/><path d="M3 20l17-4 17 4-17 4z" fill="${A}"/><path d="M20 3l4 17h-8z" fill="${A}"/><circle cx="20" cy="20" r="2.4" fill="${D}"/>`,
  parliament: (F, A, D) => `<path d="M3 14L20 5l17 9z" fill="${F}"/><rect x="4" y="14" width="32" height="3" fill="${A}"/><path d="M8 18v13M14.5 18v13M20 18v13M25.5 18v13M32 18v13" stroke="${F}" ${sw(3)}/><rect x="3" y="31" width="34" height="4" rx="1" fill="${F}"/><circle cx="20" cy="10.5" r="1.8" fill="${D}" opacity=".6"/>`,
  owl: (F, A, D) => `<path d="M8 8l5 4h14l5-4v17c0 7-5 12-12 12S8 32 8 25z" fill="${F}"/><circle cx="15" cy="18" r="4.6" fill="${A}"/><circle cx="25" cy="18" r="4.6" fill="${A}"/><circle cx="15" cy="18" r="2" fill="${D}"/><circle cx="25" cy="18" r="2" fill="${D}"/><path d="M18.5 23.5L20 26l1.5-2.5z" fill="${D}"/><path d="M14 29c2 1.5 4 2 6 2s4-.5 6-2" stroke="${D}" ${sw(1.2)} opacity=".45"/>`,
  wheat: (F, A) => `<path d="M20 37V8" stroke="${F}" ${sw(2)}/>${[10, 16, 22].map((y) => `<ellipse cx="15.5" cy="${y}" rx="2.8" ry="5" transform="rotate(-35 15.5 ${y})" fill="${F}"/><ellipse cx="24.5" cy="${y}" rx="2.8" ry="5" transform="rotate(35 24.5 ${y})" fill="${F}"/>`).join('')}<ellipse cx="20" cy="5.5" rx="2.6" ry="4.5" fill="${A}"/>`,
  gear: (F, A, D) => {
    let p = '';
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; const o = (d, w) => `${r1(20 + d * Math.cos(a + w))} ${r1(20 + d * Math.sin(a + w))}`; p += `${i ? 'L' : 'M'}${o(12, -0.32)}L${o(16.5, -0.2)}L${o(16.5, 0.2)}L${o(12, 0.32)}`; }
    return `<path d="${p}Z" fill="${F}"/><circle cx="20" cy="20" r="5.5" fill="${A}"/><circle cx="20" cy="20" r="2.3" fill="${D}"/>`;
  },
  mountain: (F, A) => `<circle cx="28" cy="10" r="5" fill="${A}"/><path d="M2 34l12-19 7 10 5-6 12 15z" fill="${F}"/><path d="M14 15l-3.5 5.5 3.5-1.5 3 2z" fill="${A}" opacity=".8"/>`,
  ship: (F, A, D) => `<path d="M19 4v22M19 6l11 16H19zM17 9L8 22h9z" fill="${A}" stroke="${A}" stroke-width=".6"/><path d="M19 4v22" stroke="${F}" ${sw(1.6)}/><path d="M4 27h32l-5 7H9z" fill="${F}"/><path d="M3 37c3-2 5-2 8 0s5 2 8 0 5-2 8 0 5 2 8 0" stroke="${D}" ${sw(1.4)} opacity=".5"/>`,
  piggy: (F, A, D) => `<ellipse cx="19" cy="22" rx="14" ry="10.5" fill="${F}"/><path d="M11 13l-2-6 6 4z" fill="${F}"/><rect x="30" y="18" width="6" height="7" rx="2.5" fill="${F}"/><rect x="15" y="9" width="8" height="2.6" rx="1.2" fill="${A}"/><path d="M10 31v5M26 31v5" stroke="${F}" ${sw(3.4)}/><circle cx="25" cy="18.5" r="1.3" fill="${D}"/><circle cx="34" cy="21.5" r=".8" fill="${D}"/>`,
  briefcase: (F, A, D) => `<path d="M14 11V7.5c0-1 1-2 2-2h8c1 0 2 1 2 2V11" stroke="${F}" ${sw(2.4)}/><rect x="3" y="11" width="34" height="23" rx="3" fill="${F}"/><path d="M3 20h34" stroke="${D}" stroke-width="1.4" opacity=".45"/><rect x="16.5" y="17.5" width="7" height="6" rx="1.2" fill="${A}"/>`,
  gem: (F, A, D) => `<path d="M11 6h18l7 9-16 20L4 15z" fill="${F}"/><path d="M4 15h32M11 6l5 9 4-9 4 9 5-9M16 15l4 20 4-20" stroke="${D}" ${sw(1.2)} opacity=".45"/><path d="M11 6l5 9H4z" fill="${A}" opacity=".85"/>`,
  moon: (F, A) => `<path d="M26 5a15 15 0 1 0 9 22A12.5 12.5 0 1 1 26 5z" fill="${F}"/>${spark(30, 11, 3.6, A)}${spark(35, 19, 2.2, A)}`,
  tree: (F, A, D) => `<path d="M20 3l11 13h-5l7 9h-9v0H16v0H7l7-9H9z" fill="${F}"/><rect x="17.5" y="25" width="5" height="10" fill="${D}" opacity=".7"/><circle cx="17" cy="12" r="1.6" fill="${A}"/><circle cx="24" cy="19" r="1.6" fill="${A}"/><circle cx="14" cy="21" r="1.4" fill="${A}"/><path d="M8 36h24" stroke="${F}" ${sw(2)}/>`,
  tower: (F, A, D) => `<rect x="12" y="10" width="16" height="25" fill="${F}"/><path d="M10 10V5h4v2.5h3V5h6v2.5h3V5h4v5z" fill="${F}"/><path d="M17 35v-7a3 3 0 0 1 6 0v7z" fill="${D}" opacity=".6"/><circle cx="20" cy="18" r="3.4" fill="${A}"/><path d="M20 16v2l1.4 1" stroke="${D}" ${sw(1)}/>`,
  dove: (F, A) => `<path d="M4 22c6-1 9-4 12-9 2-4 6-6 10-5l5-2-2 5c2 6-1 13-9 16l-8 1 4-4c-5 0-9-1-12-2z" fill="${F}"/><path d="M16 13c-2-4-6-6-10-5 2 4 5 6 10 7z" fill="${F}" opacity=".85"/><path d="M28 23c2 1 4 1 6 0" stroke="${A}" ${sw(1.8)}/><circle cx="26.5" cy="10" r="1" fill="${A}"/>`,
  sun: (F, A) => `<circle cx="20" cy="20" r="8" fill="${F}"/>${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `<path d="M${r1(20 + 11.5 * Math.cos(a))} ${r1(20 + 11.5 * Math.sin(a))}L${r1(20 + 16.5 * Math.cos(a))} ${r1(20 + 16.5 * Math.sin(a))}" stroke="${i % 2 ? A : F}" ${sw(2.6)}/>`; }).join('')}`,
};
export const MOTIF_IDS = Object.keys(MOTIFS);

// Symbolnamen der Erfolge (src/achievements.js, Feld icon) → passendes Motiv
const ICON_MOTIF = {
  target: 'target', bolt: 'bolt', chip: 'chip', pie: 'pie', 'chart-up': 'chartUp', rocket: 'rocket', moneybag: 'moneybag', bandage: 'bandage',
  refresh: 'cycle', ballot: 'ballot', bear: 'bear', 'chart-down': 'chartDown', euro: 'coin', 'shield-check': 'check', swords: 'swords', medal: 'star',
  crown: 'crown', 'medal-1': 'podium', 'medal-2': 'podium', 'medal-3': 'podium', trophy: 'trophy', handshake: 'handshake', network: 'network',
  globe: 'globe', flame: 'flame', ticket: 'ticket', gift: 'gift', archive: 'archive', trash: 'scroll', alarm: 'alarm', flag: 'flag', book: 'book',
  dividend: 'coinStack', cap: 'cap', bull: 'bull', key: 'key', bell: 'bell', star: 'star', check: 'check', scales: 'scale',
};

// ---------------------------------------------------------------- Formen (Kasten 100×100)
const poly = (n, R, rot = -90, cx = 50, cy = 50) => {
  let p = '';
  for (let i = 0; i < n; i++) { const a = ((rot + (i * 360) / n) * Math.PI) / 180; p += `${i ? 'L' : 'M'}${r1(cx + R * Math.cos(a))} ${r1(cy + R * Math.sin(a))}`; }
  return `${p}Z`;
};
const starPath = (n, R, r, rot = -90, cx = 50, cy = 50) => {
  let p = '';
  for (let i = 0; i < n * 2; i++) { const a = ((rot + (i * 180) / n) * Math.PI) / 180; const q = i % 2 ? r : R; p += `${i ? 'L' : 'M'}${r1(cx + q * Math.cos(a))} ${r1(cy + q * Math.sin(a))}`; }
  return `${p}Z`;
};
const circ = (R, cx = 50, cy = 50) => `M${cx - R} ${cy}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0Z`;
const scallop = (n, R, bump) => {
  let p = '';
  for (let i = 0; i < n; i++) {
    const a0 = (i * 2 * Math.PI) / n - Math.PI / 2, a1 = ((i + 1) * 2 * Math.PI) / n - Math.PI / 2, am = (a0 + a1) / 2;
    if (!i) p += `M${r1(50 + R * Math.cos(a0))} ${r1(50 + R * Math.sin(a0))}`;
    p += `Q${r1(50 + (R + bump) * Math.cos(am))} ${r1(50 + (R + bump) * Math.sin(am))} ${r1(50 + R * Math.cos(a1))} ${r1(50 + R * Math.sin(a1))}`;
  }
  return `${p}Z`;
};
const cog = (n, Ro, Ri) => {
  let p = '';
  const st = (2 * Math.PI) / n;
  for (let i = 0; i < n; i++) {
    const a = i * st - Math.PI / 2;
    const pt = (r, x) => `${r1(50 + r * Math.cos(a + x * st))} ${r1(50 + r * Math.sin(a + x * st))}`;
    p += `${i ? 'L' : 'M'}${pt(Ri, -0.5)}L${pt(Ri, -0.28)}L${pt(Ro, -0.18)}L${pt(Ro, 0.18)}L${pt(Ri, 0.28)}`;
  }
  return `${p}Z`;
};

/** Formen: d = Umriss, cx/cy = Mitte des Felds, k = Feld (Anteil am Umriss), ms = Größe des Motivs, top = oberster Punkt des Umrisses
 *  (dort sitzen die Stufen-Sterne), ty = feste Höhe der Sterne */
export const SHAPES = [
  { id: 'kreis', d: circ(45), k: 0.84, ms: 1.18, top: 5 },
  { id: 'schild', d: 'M50 4L89 15V45C89 70 73 86 50 96 27 86 11 70 11 45V15Z', cy: 47, k: 0.85, ms: 1.1, top: 4 },
  { id: 'wappen', d: 'M12 8H88V48C88 73 70 88 50 96 30 88 12 73 12 48Z', cy: 48, k: 0.85, ms: 1.12, top: 8 },
  { id: 'sechseck', d: poly(6, 47, -90), k: 0.84, ms: 1.1, top: 3 },
  { id: 'achteck', d: poly(8, 46, -67.5), k: 0.85, ms: 1.18, top: 7.5 },
  { id: 'stern', d: starPath(8, 48, 38, -90), k: 0.78, ms: 1.0, top: 2 },
  { id: 'rosette', d: starPath(14, 47, 40.5, -90), k: 0.8, ms: 1.08, top: 3 },
  { id: 'siegel', d: scallop(16, 41, 7), k: 0.84, ms: 1.1, top: 5 },
  { id: 'zahnrad', d: cog(12, 47, 39.5), k: 0.8, ms: 1.02, top: 3 },
  { id: 'raute', d: 'M50 3L95 50 50 97 5 50Z', k: 0.8, ms: 0.92, top: 3 },
  { id: 'fuenfeck', d: poly(5, 48, -90, 50, 53), cy: 53, k: 0.82, ms: 1.0, top: 5 },
  { id: 'tafel', d: 'M23 7H77Q93 7 93 23V77Q93 93 77 93H23Q7 93 7 77V23Q7 7 23 7Z', k: 0.86, ms: 1.2, top: 7 },
  { id: 'wimpel', d: 'M16 5H84V78L50 97 16 78Z', cy: 46, k: 0.84, ms: 1.06, top: 5 },
  { id: 'band', d: circ(35, 50, 40), cy: 40, k: 0.82, ms: 0.84, top: 5, ribbon: true },
  { id: 'lorbeer', d: circ(33), k: 0.82, ms: 0.84, top: 17, ty: 92, laurel: true },
];
export const SHAPE_IDS = SHAPES.map((s) => s.id);

const RIMS = ['schlicht', 'perlen', 'doppelt', 'striche', 'kordel', 'kante'];
const PATTERNS = ['leer', 'strahlen', 'ringe', 'streifen', 'punkte', 'winkel', 'wellen'];
const DETAILS = ['funken', 'band', 'seitenpunkte', 'bogen', 'ecksterne'];

// ---------------------------------------------------------------- Schwierigkeit der Erfolge (Metall)
// Platin: die seltensten Erfolge (Sieg über eine ganze Saison, Turnier, Meisterschaft, Alleineigentum)
const PLATINUM = new Set(['season_gold', 'tournament_win', 'elo_1200', 'evt_special_all', 'firm_top', 'squeeze_out', 'boersenprofi', 'networker_10']);
const GOLD = new Set(['return_50', 'millionaire', 'trades_1000', 'season_gold', 'tournament_win', 'ipo_rocket', 'firm_top', 'boersenprofi',
  'evt_final_win', 'goal_five', 'lever_double', 'activist_win']);
const SILVER = new Set(['trades_100', 'battle_10', 'season_silver', 'networker_3', 'ipo_5', 'corp_chronicler', 'firm_listed', 'firm_mid', 'evt_special_win',
  'evt_final_podium', 'goal_double', 'comeback', 'turnaround_bet', 'squeeze_profit', 'mentor_ipo', 'mentee_ipo', 'short_default', 'sold_before_default',
  'dividend_5', 'return_10', 'season_bronze', 'firm_dividend', 'risk_manager', 'diversified']);
/** Seltenheit eines Erfolgs nach Schwierigkeit: bronze | silver | gold | platinum */
export const achTier = (id) => (PLATINUM.has(id) ? 'platinum' : GOLD.has(id) ? 'gold' : SILVER.has(id) ? 'silver' : 'bronze');

// ---------------------------------------------------------------- Bauplan
/**
 * Bauteile eines Abzeichens aus dem Startwert (ohne SVG) – für Tests und die Übersicht.
 * @param {string} seed @param {{motif?: string, hint?: string, tier?: string, shape?: string, palette?: string}} [o]
 */
export function badgeParts(seed, o = {}) {
  const h = seedHash(seed);
  const R = rng(h);
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const shape = pick(SHAPES), motif = pick(MOTIF_IDS), palette = pick(PALETTES);
  const rim = pick(RIMS), pattern = pick(PATTERNS);
  const tier = pick(TIERS);
  const nDet = Math.floor(R() * 3);
  const det = new Set();
  for (let i = 0; i < nDet; i++) det.add(pick(DETAILS));
  const sheen = R() < 0.55;
  const rot = Math.floor(R() * 360);
  const rays = 10 + 2 * Math.floor(R() * 6);
  const want = o.motif ?? (o.hint && ICON_MOTIF[o.hint]) ?? null;
  return {
    h,
    shape: (o.shape && SHAPES.find((s) => s.id === o.shape)) || shape,
    motif: want && (want === 'zahl' || MOTIFS[want]) ? want : motif,
    palette: (o.palette && PALETTES.find((p) => p.id === o.palette)) || palette,
    rim, pattern, tier: RARITIES.includes(o.tier) ? o.tier : tier, details: [...det], sheen, rot, rays,
  };
}

function patternSvg(kind, P, rot, rays) {
  const c = P.x;
  if (kind === 'strahlen') {
    let s = '';
    for (let i = 0; i < rays; i += 2) {
      const a0 = (i * 2 * Math.PI) / rays, a1 = ((i + 1) * 2 * Math.PI) / rays;
      s += `M50 50L${r1(50 + 70 * Math.cos(a0))} ${r1(50 + 70 * Math.sin(a0))}L${r1(50 + 70 * Math.cos(a1))} ${r1(50 + 70 * Math.sin(a1))}Z`;
    }
    return `<path d="${s}" fill="${c}" opacity=".13" transform="rotate(${rot} 50 50)"/>`;
  }
  if (kind === 'ringe') return `<g fill="none" stroke="${c}" stroke-width="2" opacity=".16">${[12, 20, 28, 36, 44].map((q) => `<circle cx="50" cy="50" r="${q}"/>`).join('')}</g>`;
  if (kind === 'streifen') return `<g stroke="${c}" stroke-width="3" opacity=".12" transform="rotate(${rot % 180} 50 50)">${Array.from({ length: 12 }, (_, i) => `<path d="M${i * 10 - 10} -10V110"/>`).join('')}</g>`;
  if (kind === 'punkte') {
    let s = '';
    for (let y = 8; y < 100; y += 9) for (let x = (y / 9) % 2 ? 8 : 12.5; x < 100; x += 9) s += `M${x} ${y}h.01`;
    return `<path d="${s}" stroke="${c}" stroke-width="2.6" stroke-linecap="round" opacity=".2"/>`;
  }
  if (kind === 'winkel') return `<g fill="none" stroke="${c}" stroke-width="3" opacity=".13">${[20, 36, 52, 68, 84].map((y) => `<path d="M0 ${y + 10}L50 ${y - 6}L100 ${y + 10}"/>`).join('')}</g>`;
  if (kind === 'wellen') return `<g fill="none" stroke="${c}" stroke-width="2.4" opacity=".15">${[22, 34, 46, 58, 70, 82].map((y) => `<path d="M0 ${y}q12.5 -6 25 0t25 0t25 0t25 0"/>`).join('')}</g>`;
  return '';
}

function rimSvg(kind, d, cx, cy, k, M, P) {
  const at = (q) => `transform="translate(${cx} ${cy}) scale(${q}) translate(${-cx} ${-cy})"`;
  const mid = r1((1 + k) / 2 * 1000) / 1000;
  if (kind === 'perlen') return `<path d="${d}" ${at(mid)} fill="none" stroke="${M.hi}" stroke-width="2.8" stroke-dasharray="0 5.6" stroke-linecap="round"/>`;
  if (kind === 'doppelt') return `<path d="${d}" ${at(k - 0.06)} fill="none" stroke="${P.m}" stroke-width="1.3" opacity=".55"/>`;
  if (kind === 'striche') return `<path d="${d}" ${at(mid)} fill="none" stroke="${M.lo}" stroke-width="3.6" stroke-dasharray="1.4 3.2" opacity=".55"/>`;
  if (kind === 'kordel') return `<path d="${d}" ${at(mid)} fill="none" stroke="${M.lo}" stroke-width="2" stroke-dasharray="4 2.4" opacity=".6"/>`;
  if (kind === 'kante') return `<path d="${d}" fill="none" stroke="#fff" stroke-width="2" opacity=".35" ${at(0.985)}/>`;
  return '';
}

function laurelSvg(fill, lo) {
  let s = '';
  for (let i = 0; i < 7; i++) {
    for (const [a, tilt] of [[105 + i * 20, 18], [75 - i * 20, -18]]) {
      const x = r1(50 + 41 * Math.cos((a * Math.PI) / 180)), y = r1(50 + 41 * Math.sin((a * Math.PI) / 180));
      s += `<ellipse cx="${x}" cy="${y}" rx="3.4" ry="7.6" fill="${fill}" transform="rotate(${a + tilt} ${x} ${y})"/>`;
    }
  }
  return `<path d="M22 79A40 40 0 0 0 50 91A40 40 0 0 0 78 79" fill="none" stroke="${lo}" stroke-width="1.6" opacity=".7"/><g stroke="${lo}" stroke-width=".7">${s}</g>`;
}

function ribbonSvg(P, M) {
  return `<path d="M33 58L22 95l11-6 6 9 9-34zM67 58l11 37-11-6-6 9-9-34z" fill="${P.b}" stroke="${M.lo}" stroke-width="1.2"/><path d="M33 58l-5 18M67 58l5 18" stroke="${P.x}" stroke-width="2" opacity=".5"/>`;
}

/**
 * Abzeichen als SVG-Text.
 * @param {string} seed Startwert (z. B. ID des Erfolgs)
 * @param {{size?: number, cls?: string, locked?: boolean, tier?: string, motif?: string, hint?: string, label?: string, uid?: string, title?: string}} [o]
 *   label: Zahl oder kurzer Text statt des Motivs (Stufen-Abzeichen); uid: Zusatz für eindeutige IDs, wenn dasselbe Abzeichen
 *   mehrfach auf der Seite steht; title: zugänglicher Name (sonst rein dekorativ)
 */
export function badgeSvg(seed, o = {}) {
  const q = badgeParts(seed, { ...o, motif: o.label != null ? 'zahl' : o.motif });
  const S = q.shape, P = q.palette, M = METAL[q.tier];
  const cx = S.cx ?? 50, cy = S.cy ?? 50;
  const id = `bdg${q.h.toString(36)}${o.uid ? `-${String(o.uid).replace(/[^\w-]/g, '')}` : ''}${o.locked ? 'l' : ''}`;
  const at = (k) => `transform="translate(${cx} ${cy}) scale(${k}) translate(${-cx} ${-cy})"`;
  const size = o.size ?? 64;
  const a11y = o.title ? `role="img" aria-label="${String(o.title).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])}"` : 'aria-hidden="true"';
  const head = `<svg class="bdg${o.cls ? ` ${o.cls}` : ''}${o.locked ? ' bdg-locked' : ''}" viewBox="0 0 100 100" width="${size}" height="${size}" ${a11y} focusable="false" data-bdg="${S.id}.${q.motif}.${P.id}">`;
  const ms = S.ms * 1.12;
  const mx = r1(cx - 20 * ms), my = r1(cy - 20 * ms - (q.details.includes('band') && !o.locked ? 3 : 0));
  const motifG = (F, A, D) => (q.motif === 'zahl'
    ? `<text x="${cx}" y="${cy + 1}" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-weight="800" font-size="${String(o.label).length > 2 ? 26 : 36}" fill="${F}" stroke="${D}" stroke-width="1.2" paint-order="stroke">${String(o.label).replace(/[&<>]/g, '')}</text>`
    : `<g transform="translate(${mx} ${my}) scale(${r1(ms * 100) / 100})">${MOTIFS[q.motif](F, A, D)}</g>`);
  if (o.locked) {
    // Silhouette: Form und Motiv in Grau, ohne Verlauf, Muster und Details
    const behind = S.ribbon ? '<path d="M33 58L22 95l11-6 6 9 9-34zM67 58l11 37-11-6-6 9-9-34z" fill="#7d8594" opacity=".55"/>' : S.laurel ? laurelSvg('#7d8594', '#7d8594') : '';
    return `${head}${behind}<path d="${S.d}" fill="#7d8594" opacity=".6"/><path d="${S.d}" ${at(S.k)} fill="#5d6574" opacity=".75"/><g opacity=".7">${motifG('#a9b0bd', '#a9b0bd', '#5d6574')}</g></svg>`;
  }
  // Metallverlauf: mehrere Lichtkanten wie bei poliertem Metall; Fase oben hell, unten dunkel
  const defs = `<defs><linearGradient id="${id}m" x1="0" y1="0" x2=".55" y2="1"><stop offset="0" stop-color="${M.hi}"/><stop offset=".2" stop-color="${M.a}"/><stop offset=".46" stop-color="${M.b}"/><stop offset=".6" stop-color="${M.a}"/><stop offset=".82" stop-color="${M.lo}"/><stop offset="1" stop-color="${M.b}"/></linearGradient>`
    + `<linearGradient id="${id}v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${M.hi}"/><stop offset=".5" stop-color="${M.hi}" stop-opacity="0"/><stop offset=".5" stop-color="${M.lo}" stop-opacity="0"/><stop offset="1" stop-color="${M.lo}"/></linearGradient>`
    + `<mask id="${id}r"><path d="${S.d}" fill="#fff"/><path d="${S.d}" ${at(S.k)} fill="#000"/></mask>`
    + `<linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${P.a}"/><stop offset="1" stop-color="${P.b}"/></linearGradient>`
    + `<clipPath id="${id}c"><path d="${S.d}" ${at(S.k)}/></clipPath></defs>`;
  const behind = S.ribbon ? ribbonSvg(P, M) : S.laurel ? laurelSvg(`url(#${id}m)`, M.lo) : '';
  let field = `<path d="${S.d}" ${at(S.k)} fill="url(#${id}f)"/>`;
  const pat = patternSvg(q.pattern, P, q.rot, q.rays);
  const sheen = q.sheen ? `<ellipse cx="${cx - 8}" cy="${cy - 26}" rx="34" ry="18" fill="#fff" opacity=".14"/>` : '';
  if (pat || sheen) field += `<g clip-path="url(#${id}c)">${pat}${sheen}</g>`;
  const rim = rimSvg(q.rim, S.d, cx, cy, S.k, M, P);
  // Gravur: Rille im Metallrand (dunkle Linie mit hellem Grat), ab Gold feine Guilloche-Strahlen im Rand
  const gm = r1(((1 + S.k) / 2 + 0.012) * 1000) / 1000;
  let engr = `<path d="${S.d}" ${at(gm)} fill="none" stroke="${M.lo}" stroke-width=".9" opacity=".55"/><path d="${S.d}" ${at(r1((gm - 0.014) * 1000) / 1000)} fill="none" stroke="${M.hi}" stroke-width=".6" opacity=".7"/>`;
  if (q.tier === 'gold' || q.tier === 'platinum') {
    let rays = '';
    const n = q.tier === 'platinum' ? 72 : 48;
    for (let i = 0; i < n; i++) { const a = (i * 2 * Math.PI) / n; rays += `M${r1(cx + 30 * Math.cos(a))} ${r1(cy + 30 * Math.sin(a))}L${r1(cx + 60 * Math.cos(a))} ${r1(cy + 60 * Math.sin(a))}`; }
    engr = `<path d="${rays}" stroke="${M.lo}" stroke-width=".45" opacity=".35" mask="url(#${id}r)"/>${engr}`;
  }
  const bevel = `<path d="${S.d}" fill="none" stroke="url(#${id}v)" stroke-width="1.6" opacity=".8" ${at(0.985)}/>`;
  const inner = `<path d="${S.d}" ${at(S.k)} fill="none" stroke="${P.d}" stroke-width="1.6" opacity=".5"/>`;
  // Details
  let det = '';
  const fr = 44 * S.k;   // Feldradius ungefähr
  if (q.details.includes('funken')) det += spark(r1(cx + fr * 0.62), r1(cy - fr * 0.5), 4.2, P.x) + spark(r1(cx - fr * 0.66), r1(cy - fr * 0.3), 2.8, P.x) + spark(r1(cx + fr * 0.5), r1(cy + fr * 0.55), 2.2, P.m);
  if (q.details.includes('seitenpunkte')) det += `<circle cx="${r1(cx - fr * 0.82)}" cy="${cy}" r="2.2" fill="${P.x}"/><circle cx="${r1(cx + fr * 0.82)}" cy="${cy}" r="2.2" fill="${P.x}"/>`;
  if (q.details.includes('bogen')) det += `<path d="M${r1(cx - fr * 0.7)} ${r1(cy + fr * 0.15)}A${r1(fr * 0.72)} ${r1(fr * 0.72)} 0 0 1 ${r1(cx + fr * 0.7)} ${r1(cy + fr * 0.15)}" fill="none" stroke="${P.x}" stroke-width="1.6" stroke-dasharray="3 3" opacity=".7"/>`;
  if (q.details.includes('ecksterne')) det += star5(r1(cx - fr * 0.62), r1(cy + fr * 0.6), 3.4, 1.5, P.x) + star5(r1(cx + fr * 0.62), r1(cy + fr * 0.6), 3.4, 1.5, P.x);
  let band = '';
  if (q.details.includes('band')) {
    const y = r1(cy + fr * 0.62);
    band = `<path d="M${cx - 34} ${y - 5}H${cx + 34}L${cx + 30} ${y + 1}L${cx + 34} ${y + 7}H${cx - 34}L${cx - 30} ${y + 1}Z" fill="${P.x}" stroke="${P.d}" stroke-width="1" opacity=".95"/><path d="M${cx - 22} ${y + 1}H${cx + 22}" stroke="${P.d}" stroke-width="1.2" stroke-dasharray="2 2.4" opacity=".6"/>`;
  }
  // Stufe: kleine Sterne oben im Rand (1 Bronze, 2 Silber, 3 Gold)
  let tierS = '';
  const ty = S.ty ?? r1(cy - (cy - S.top) * S.k + 6);
  const gap = M.n > 3 ? 7.4 : 8.5;
  for (let i = 0; i < M.n; i++) { const x = r1(cx + (i - (M.n - 1) / 2) * gap); tierS += star5(x, ty, M.n > 3 ? 3.4 : 3.8, 1.5, M.hi); }
  tierS = `<g stroke="${M.lo}" stroke-width=".6">${tierS}</g>`;
  // Platin: geschliffener Edelstein unten im Rand
  let gem = '';
  if (M.gem) {
    const gy = r1(cy + (96 - cy) * S.k * 0.98 - 1);
    gem = `<path d="M${cx} ${r1(gy - 4.6)}L${cx + 4.6} ${gy}L${cx} ${r1(gy + 4.6)}L${cx - 4.6} ${gy}Z" fill="${M.gem}" stroke="${M.lo}" stroke-width=".7"/><path d="M${cx} ${r1(gy - 4.6)}L${cx + 4.6} ${gy}H${cx - 4.6}Z" fill="#fff" opacity=".55"/>`;
  }
  return `${head.replace('focusable="false"', `focusable="false" data-tier="${q.tier}"`)}${defs}${behind}<path d="${S.d}" fill="url(#${id}m)" stroke="${M.lo}" stroke-width="1.4"/>${engr}${bevel}${field}${inner}${rim}${det}${motifG(P.m, P.x, P.d)}${band}${tierS}${gem}</svg>`;
}

/** Abzeichen eines Erfolgs ({id, icon, unlocked}) – gesperrt als Silhouette */
export function achBadge(a, o = {}) {
  return badgeSvg(`erfolg:${a.id}`, { hint: a.icon, tier: achTier(a.id), locked: o.locked ?? a.unlocked === false, ...o });
}
