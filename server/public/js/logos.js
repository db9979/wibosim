// Logos der fiktiven Firmen und Anlageklassen: je eine Bildmarke auf farbiger Platte (40er-Raster).
// Die Symbole werden bei Bedarf einmal in ein verstecktes SVG-Sprite geschrieben und per <use> eingebunden –
// so bleibt das Markup in Listen klein. Börsenneulinge (IPO) bekommen ein deterministisch erzeugtes Logo.
// Alle Marken sind für WiBoSim erfunden.

const W = '#fff';
const plate = (c) => `<rect width="40" height="40" rx="10" fill="${c}"/>`;
const edge = (light) => `<rect x=".5" y=".5" width="39" height="39" rx="9.5" fill="none" stroke="${light ? '#000' : '#fff'}" stroke-opacity="${light ? '.1' : '.14'}"/>`;
const st = (w, c = W, o = 1) => `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` stroke-opacity="${o}"` : ''}`;
const fo = (c = W, o = 1) => `fill="${c}"${o < 1 ? ` fill-opacity="${o}"` : ''}`;

// [Plattenfarbe, Bildmarke, helle Platte?]
const MARKS = {
  // ---------------------------------------------------------------- Aktien
  // Novalith: schlanker Monolith als Prisma
  NVLT: ['#4F46E5', `<path ${fo()} d="M20 6.5 27.5 10.5 20 14.5 12.5 10.5z"/><path ${fo(W, 0.78)} d="M12.5 11.6 19.4 15.3V33.8L12.5 29.6z"/><path ${fo(W, 0.48)} d="M27.5 11.6 20.6 15.3V33.8l6.9-4.2z"/>`],
  // Quantbit: Ring mit Bit-Quadrat als Q
  QBIT: ['#0F766E', `<circle cx="19" cy="19" r="9" ${st(4.2)}/><circle cx="19" cy="19" r="2.6" ${fo(W, 0.6)}/><rect x="24.5" y="24.5" width="8" height="8" rx="1.8" ${fo()}/>`],
  // Helion: Sonne über dem Horizont
  HLIO: ['#EA580C', `<path ${fo()} d="M11.5 24.5a8.5 8.5 0 0 1 17 0z"/><path ${st(2.6)} d="M20 8.5v3M9.2 13.2l2.1 2.1M30.8 13.2l-2.1 2.1M5.5 24.5h29"/><path ${st(2.6, W, 0.7)} d="M11 29.5h18"/><path ${st(2.6, W, 0.45)} d="M15.5 34h9"/>`],
  // Voltwerk: Blitz im Motorring
  VOLT: ['#18181B', `<circle cx="20" cy="20" r="13" ${st(2.2, '#FACC15', 0.45)}/><path fill="#FACC15" d="M22.5 6.5 12.5 22h7l-3 11.5 11-15.5h-7l2-11.5z"/>`],
  // Rheinbank: Dach über dem Fluss
  RHBK: ['#1E3A8A', `<path ${st(3.2)} d="M9 17.5 20 9.5l11 8"/><path ${st(2.6)} d="M9 23.5q2.75-2.6 5.5 0t5.5 0 5.5 0 5.5 0"/><path ${st(2.6, W, 0.6)} d="M9 29.5q2.75-2.6 5.5 0t5.5 0 5.5 0 5.5 0"/>`],
  // Medexa: vier Blätter als X
  MEDX: ['#059669', `<g transform="rotate(45 20 20)"><rect x="16.4" y="6.5" width="7.2" height="11.5" rx="3.6" ${fo()}/><rect x="16.4" y="22" width="7.2" height="11.5" rx="3.6" ${fo()}/><rect x="22" y="16.4" width="11.5" height="7.2" rx="3.6" ${fo(W, 0.62)}/><rect x="6.5" y="16.4" width="11.5" height="7.2" rx="3.6" ${fo(W, 0.62)}/></g>`],
  // Kaufrausch: Tragetasche mit Funkeln
  KRMA: ['#E11D48', `<path ${st(2.6)} d="M15.5 15v-2.5a4.5 4.5 0 0 1 9 0V15"/><path ${fo()} d="M10.5 15h19l-1.4 16.3a2.2 2.2 0 0 1-2.2 2H14.1a2.2 2.2 0 0 1-2.2-2z"/><path fill="#E11D48" d="M20 19.2c.5 3 1.6 4.1 4.6 4.6-3 .5-4.1 1.6-4.6 4.6-.5-3-1.6-4.1-4.6-4.6 3-.5 4.1-1.6 4.6-4.6z"/>`],
  // Stahlhafen: Doppel-T-Träger in Perspektive
  STHL: ['#475569', `<path ${fo()} d="M9 8.5h22v4.6h-8.2v13.8H31v4.6H9v-4.6h8.2V13.1H9z"/><path fill="#475569" fill-opacity=".3" d="M22.8 13.1 31 8.5v4.6zM22.8 26.9 31 31.5v-4.6z"/>`],
  // Aegis: Schild mit Winkeln
  AEGS: ['#4D5B2E', `<path ${fo(W, 0.16)} ${st(2.6).replace('fill="none" ', '')} d="M20 6.5 31 10.5v8.3c0 7-4.6 12.4-11 14.2-6.4-1.8-11-7.2-11-14.2v-8.3z"/><path ${st(3.2)} d="M14 16.5l6 4.5 6-4.5"/><path ${st(3.2, W, 0.6)} d="M15 22.5l5 3.7 5-3.7"/>`],
  // Grünhain: Blatt mit H₂-Perlen
  GRNH: ['#2F9E44', `<path ${fo()} d="M9.5 30C9.5 17.5 16.5 9.5 30.5 9.5c0 13.5-7.5 20.5-21 20.5z"/><path ${st(2, '#2F9E44')} d="M10 29.5l13-13"/><circle cx="27.5" cy="27" r="3" ${fo(W, 0.75)}/><circle cx="32" cy="32" r="1.9" ${fo(W, 0.55)}/>`],
  // Pixelhain: Pixelbaum
  PIXL: ['#7C3AED', (() => {
    const s = 4.6, g = 0.9, x0 = 20 - 2.5 * s - 2 * g, y0 = 7.5;
    const px = (c, r, o = 1) => `<rect x="${(x0 + c * (s + g)).toFixed(2)}" y="${(y0 + r * (s + g)).toFixed(2)}" width="${s}" height="${s}" rx="1" ${fo(W, o)}/>`;
    return [px(2, 0), px(1, 1), px(2, 1), px(3, 1, 0.65), px(0, 2), px(1, 2), px(2, 2, 0.65), px(3, 2), px(4, 2, 0.65), px(2, 3), px(2, 4, 0.65)].join('');
  })()],
  // Sensorik Nordwerk: Messwellen
  SNSR: ['#0891B2', `<circle cx="12" cy="28" r="3.2" ${fo()}/><path ${st(2.8)} d="M12 20a8 8 0 0 1 8 8"/><path ${st(2.8, W, 0.72)} d="M12 14a14 14 0 0 1 14 14"/><path ${st(2.8, W, 0.45)} d="M12 8a20 20 0 0 1 20 20"/>`],
  // Nordwind: Windrad über Wellen
  NRDW: ['#075985', `<path ${st(2.4)} d="M20 18v13"/><g ${fo()}><path d="M20 16.5c-1.6-2.7-1.9-6.4-.7-9.6a1.4 1.4 0 0 1 1.7 0c.9 3.3.6 6.6-1 9.6z"/><path transform="rotate(120 20 16.6)" d="M20 16.5c-1.6-2.7-1.9-6.4-.7-9.6a1.4 1.4 0 0 1 1.7 0c.9 3.3.6 6.6-1 9.6z"/><path transform="rotate(240 20 16.6)" d="M20 16.5c-1.6-2.7-1.9-6.4-.7-9.6a1.4 1.4 0 0 1 1.7 0c.9 3.3.6 6.6-1 9.6z"/></g><circle cx="20" cy="16.6" r="2" fill="#075985" stroke="#fff" stroke-width="1.6"/><path ${st(2.2, W, 0.55)} d="M8 33.5q3-2.4 6 0t6 0 6 0 6 0"/>`],
  // Radler Mobility: Rad in Bewegung
  RADL: ['#A3E635', `<circle cx="23" cy="20" r="9.2" ${st(3.2, '#1A2E05')}/><circle cx="23" cy="20" r="2.4" fill="#1A2E05"/><path ${st(2.6, '#1A2E05')} d="M5.5 15.5h5M4.5 20.5h6M6.5 25.5h4"/>`, true],
  // Kessler Zulieferwerke: Zahnrad mit Nabe
  ZULF: ['#57534E', `<path ${fo()} fill-rule="evenodd" d="M17.6 8.3 18 5.2h4l.4 3.1 3 1.2 2.5-1.9 2.8 2.8-1.9 2.5 1.2 3 3.1.4v4l-3.1.4-1.2 3 1.9 2.5-2.8 2.8-2.5-1.9-3 1.2-.4 3.1h-4l-.4-3.1-3-1.2-2.5 1.9-2.8-2.8 1.9-2.5-1.2-3-3.1-.4v-4l3.1-.4 1.2-3-1.9-2.5 2.8-2.8 2.5 1.9zM20 15a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"/><circle cx="20" cy="20" r="2.4" fill="#FB923C"/>`],
  // Hanse Versicherung: Kogge
  HNSA: ['#9F1239', `<path ${st(2.2)} d="M20 7v19"/><path ${fo()} d="M20 7l5 1.7L20 10.4z"/><path ${fo(W, 0.92)} d="M12.5 11.5h15c.9 3.8.9 7.6 0 11.5h-15c-.9-3.9-.9-7.7 0-11.5z"/><path ${fo()} d="M8 26.5h24l-3.6 6.5H11.6z"/>`],
  // Fintaxo: doppelter Pfeil für schnelle Zahlungen
  FNTX: ['#0B1220', `<path ${st(4.2, '#34D399', 0.55)} d="M11 12l8 8-8 8"/><path ${st(4.2, '#34D399')} d="M20 12l8 8-8 8"/>`],
  // Biovara: Doppelhelix
  BIOV: ['#C026D3', `<path ${st(1.8, W, 0.7)} d="M15.6 9.6h8.8M13.6 20h12.8M15.6 30.4h8.8"/><path ${st(2.8, W, 0.6)} d="M26 6.5c0 6.8-12 6.7-12 13.5S26 26.7 26 33.5"/><path ${st(2.8)} d="M14 6.5c0 6.8 12 6.7 12 13.5S14 26.7 14 33.5"/>`],
  // Vitalis Generika: Kapsel
  VITA: ['#0284C7', `<g transform="rotate(-45 19 21)"><path ${fo()} d="M14 16h5v10h-5a5 5 0 0 1 0-10z"/><path ${fo(W, 0.55)} d="M19.8 16H24a5 5 0 0 1 0 10h-4.2z"/></g><path ${st(2.2)} d="M29.5 7.5v6M26.5 10.5h6"/>`],
  // Kronquell: Krone über der Quelle
  BRAU: ['#B45309', `<path fill="#FEF3C7" d="M11 17.5 12.3 8.5l4.6 4L20 7l3.1 5.5 4.6-4L29 17.5z"/><path fill="#FEF3C7" d="M20 20.5c3.1 3.6 4.6 6.1 4.6 8.2a4.6 4.6 0 0 1-9.2 0c0-2.1 1.5-4.6 4.6-8.2z"/>`],
  // Baukraft: Ziegel unter dem Dach
  BAUW: ['#FBBF24', `<path ${st(2.8, '#1C1917')} d="M9 15 20 8.5 31 15"/><g fill="#1C1917"><rect x="15.6" y="17.5" width="8.8" height="4.6" rx=".9"/><rect x="10.8" y="23.4" width="8.6" height="4.6" rx=".9"/><rect x="20.6" y="23.4" width="8.6" height="4.6" rx=".9"/><rect x="6" y="29.3" width="8.6" height="4.6" rx=".9"/><rect x="15.7" y="29.3" width="8.6" height="4.6" rx=".9"/><rect x="25.4" y="29.3" width="8.6" height="4.6" rx=".9"/></g>`, true],
  // Robotik Alpen: Roboterarm
  ROBO: ['#2563EB', `<path ${st(3)} d="M8.5 32.5h12"/><path ${st(3.4)} d="M14.5 29.5 18.5 16l10.5-1"/><path ${st(2.4)} d="M29 15l3.5-3.5M29 15l3.5 3.5"/><g ${fo()}><circle cx="14.5" cy="29" r="3"/><circle cx="18.5" cy="16" r="3"/></g><g fill="#2563EB"><circle cx="14.5" cy="29" r="1.1"/><circle cx="18.5" cy="16" r="1.1"/></g>`],
  // Orbitum: Planet mit Umlaufbahn
  ORBT: ['#1E1B4B', `<circle cx="19" cy="21" r="7" ${fo()}/><g transform="rotate(-18 19 21)"><path ${st(4.4, '#1E1B4B')} d="M5 21a14 4.6 0 0 0 28 0"/><path ${st(2, W, 0.85)} d="M5 21a14 4.6 0 0 0 28 0M5 21a14 4.6 0 0 1 9.2-4.4M23.8 16.6A14 4.6 0 0 1 33 21"/></g><path fill="#FCD34D" d="M31 6.5c.4 2.4 1.1 3.1 3.5 3.5-2.4.4-3.1 1.1-3.5 3.5-.4-2.4-1.1-3.1-3.5-3.5 2.4-.4 3.1-1.1 3.5-3.5z"/>`],

  // ---------------------------------------------------------------- Anlageklassen
  // Gold: gestapelte Barren
  GOLD: ['#2B2112', (() => {
    const bar = (x, y) => `<path fill="#E8A317" stroke="#E8A317" stroke-width="1" stroke-linejoin="round" d="M${x} ${y + 6.5}l2.4-6.5h9.2l2.4 6.5z"/><path fill="#FDE68A" d="M${x + 2.75} ${y + 0.5}h8.5l.75 2h-10z"/>`;
    return bar(5.5, 25) + bar(20.5, 25) + bar(13, 16.5);
  })()],
  // Rohöl: Fass mit Tropfen
  OEL: ['#1F2937', `<path fill="#E5E7EB" d="M12.2 8.5h15.6c1.3 3.8 1.9 7.6 1.9 11.5s-.6 7.7-1.9 11.5H12.2c-1.3-3.8-1.9-7.6-1.9-11.5s.6-7.7 1.9-11.5z"/><path ${st(1.6, '#1F2937')} d="M10.8 14h18.4M10.8 26h18.4"/><path fill="#F59E0B" d="M20 15.6c2 2.5 3 4.1 3 5.5a3 3 0 0 1-6 0c0-1.4 1-3 3-5.5z"/>`],
  // Erdgas: Flamme
  GAS: ['#1D4ED8', `<path ${fo()} d="M20 33.5c-6 0-10-4.1-10-9.7 0-5 3.4-8.3 5.6-11.6.6 2.4 1.8 4.1 3.5 4.9.2-4.6 1.9-8.4 4.6-10.9.9 4.9 6.3 8.9 6.3 16.6 0 6.6-4.1 10.7-10 10.7z"/><path fill="#60A5FA" d="M20 33.5c-2.5 0-4.2-1.8-4.2-4.3 0-2.8 2.1-4.4 4.2-7 2.1 2.6 4.2 4.2 4.2 7 0 2.5-1.7 4.3-4.2 4.3z"/>`],
  // WiboCoin: Münze mit W
  WIBC: ['#2E1065', `<circle cx="20" cy="20" r="13" fill="#9333EA"/><circle cx="20" cy="20" r="10.6" ${st(1.4, '#E9D5FF', 0.55)}/><path ${st(2.8)} d="M13.2 15.2l3 10 3.8-7 3.8 7 3-10"/><path ${st(2)} d="M20 8.6v2.6M20 28.8v2.6"/>`],
  // US-Dollar
  USD: ['#14532D', `<circle cx="20" cy="20" r="12.5" ${st(2, '#BBF7D0', 0.7)}/><path ${st(2.7)} d="M24.4 15.6c-.8-1.6-2.4-2.4-4.4-2.4-2.5 0-4.3 1.3-4.3 3.2 0 4.5 9.1 2.5 9.1 7.1 0 2-1.9 3.3-4.8 3.3-2 0-3.7-.9-4.6-2.5M20 10.5v19"/>`],
  // Anleihen: Wappen der Republik Wiborien
  BOND: ['#172554', (() => {
    const star = (x, y, r) => {
      const p = [];
      for (let i = 0; i < 10; i++) { const a = Math.PI / 5 * i - Math.PI / 2, rr = i % 2 ? r * 0.45 : r; p.push(`${(x + rr * Math.cos(a)).toFixed(2)} ${(y + rr * Math.sin(a)).toFixed(2)}`); }
      return `M${p.join('L')}z`;
    };
    return `<path fill="#E5B84B" d="M20 6 30.5 9.8v8.6c0 7.2-4.4 12.6-10.5 14.6-6.1-2-10.5-7.4-10.5-14.6V9.8z"/><path fill="#172554" d="${star(15.4, 14.6, 2.3)}${star(20, 12.8, 2.3)}${star(24.6, 14.6, 2.3)}"/><path ${st(1.9, '#172554')} d="M13 20.5h14"/><path ${st(1.9, '#172554')} d="M13.5 24.6q1.6-1.5 3.25 0t3.25 0 3.25 0 3.25 0"/><path ${st(1.9, '#172554')} d="M15.6 28.6q1.1-1 2.2 0t2.2 0 2.2 0 2.2 0"/>`;
  })()],
  // Index WIBO-10
  IDX: ['#0F172A', `<g fill="#3B82F6"><rect x="9" y="23" width="5.2" height="9" rx="1.2"/></g><rect x="17.4" y="19" width="5.2" height="13" rx="1.2" fill="#60A5FA"/><rect x="25.8" y="14" width="5.2" height="18" rx="1.2" fill="#93C5FD"/><path ${st(2.4)} d="M8 17.5l7.5-5.5 5 2.5L31 7.5"/><circle cx="31" cy="7.5" r="2" fill="#fff"/>`],
};
const ALIAS = { WIB2: 'BOND', WIB10: 'BOND', 'WIBO-10': 'IDX' };

// ---------------------------------------------------------------- Generator für Börsenneulinge
const GEN_COLORS = ['#0F766E', '#1D4ED8', '#7C3AED', '#BE185D', '#B45309', '#047857', '#4338CA', '#0369A1', '#9D174D', '#3F6212', '#7E22CE', '#C2410C'];
function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
const GEN_SHAPES = [
  `<circle cx="20" cy="20" r="12.5" ${st(2.4, W, 0.35)}/>`,
  `<path ${fo(W, 0.16)} d="M20 5.5 34.5 20 20 34.5 5.5 20z"/>`,
  `<path ${fo(W, 0.16)} d="M20 6.5l11.7 6.75v13.5L20 33.5 8.3 26.75v-13.5z"/>`,
  `<path ${fo(W, 0.14)} d="M40 0v30a10 10 0 0 1-10 10H0z"/>`,
  `<path ${st(2.4, W, 0.28)} d="M4 30 30 4M10 36 36 10"/>`,
  `<circle cx="20" cy="20" r="13" ${fo(W, 0.16)}/>`,
];
/** Deterministisches Logo aus Symbol (und Name): Farbe, Form und Monogramm */
export function genMark(sym, name = '') {
  const h = hash(sym);
  const color = GEN_COLORS[h % GEN_COLORS.length];
  const shape = GEN_SHAPES[(h >>> 8) % GEN_SHAPES.length];
  const ch = (String(name || sym).normalize('NFD').replace(/[^A-Za-z0-9]/g, '')[0] ?? '?').toUpperCase();
  return [color, `${shape}<text x="20" y="27.2" text-anchor="middle" font-family="system-ui,-apple-system,'Segoe UI',Roboto,sans-serif" font-size="20" font-weight="800" fill="#fff">${ch}</text>`];
}

/** Unternehmensanleihen (z. B. NVLT5, HLIO10) tragen die Marke ihres Emittenten */
const issuerOf = (sym) => { const m = /^([A-Z]{4})\d{1,2}$/.exec(String(sym)); return m && Object.hasOwn(MARKS, m[1]) ? m[1] : null; };
const keyOf = (sym) => ALIAS[sym] ?? issuerOf(sym) ?? sym;
/** Bekannte Bildmarke? (sonst Generator) */
export const hasMark = (sym) => Object.hasOwn(MARKS, keyOf(sym));
/** Vollständiges SVG-Innenleben (viewBox 0 0 40 40) einer Marke – auch für Übersicht und Tests */
export function markSvg(sym, name = '') {
  const k = keyOf(sym);
  const [c, body, light] = Object.hasOwn(MARKS, k) ? MARKS[k] : genMark(sym, name);
  return plate(c) + body + edge(light);
}
/** Markenfarbe (z. B. für Akzente) */
export const markColor = (sym, name = '') => (Object.hasOwn(MARKS, keyOf(sym)) ? MARKS[keyOf(sym)][0] : genMark(sym, name)[0]);

// ---------------------------------------------------------------- Sprite
let sprite = null;
const made = new Set();
const idOf = (sym) => `lg-${String(sym).replace(/[^A-Za-z0-9_-]/g, '_')}`;
function ensure(sym, name) {
  const id = idOf(sym);
  if (made.has(id) || typeof document === 'undefined') return id;
  if (!sprite) {
    sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sprite.setAttribute('class', 'logo-sprite');
    sprite.setAttribute('aria-hidden', 'true');
    document.body.prepend(sprite);
  }
  sprite.insertAdjacentHTML('beforeend', `<symbol id="${id}" viewBox="0 0 40 40">${markSvg(sym, name)}</symbol>`);
  made.add(id);
  return id;
}

let nameOf = () => '';
/** Namensquelle für Börsenneulinge (Monogramm aus dem Firmennamen) */
export function setLogoNames(fn) { nameOf = fn; }

/**
 * Logo als kleines SVG (dekorativ – der Name steht daneben).
 * @param {string} sym Symbol (z. B. NVLT, GOLD, WIBO-10)
 * @param {{size?: number, cls?: string, name?: string, label?: string}} [o]
 */
export function logo(sym, { size = 24, cls = '', name, label } = {}) {
  if (!sym) return '';
  const id = ensure(sym, name ?? nameOf(sym));
  const a11y = label ? ` role="img" aria-label="${String(label).replace(/[&<>"]/g, '')}"` : ' aria-hidden="true"';
  return `<svg class="tlogo${cls ? ` ${cls}` : ''}" width="${size}" height="${size}" viewBox="0 0 40 40"${a11y} focusable="false"><use href="#${id}"/></svg>`;
}

/** Alle festen Marken (für die Übersicht) */
export const MARK_SYMBOLS = Object.keys(MARKS);
