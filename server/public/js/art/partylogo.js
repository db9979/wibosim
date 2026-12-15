// Parteilogos für Wiborien: eigene Bildmarken der fünf fiktiven Parteien (Liste: NPC_PARTIES in src/world.js) und
// erzeugte Marken für Spielerparteien. Jede Marke ist eine Grundform in Parteifarbe (Verlauf, Glanz, feine Kante) mit
// einem weißen bzw. dunklen Sinnbild. Bewusst schlicht und neutral, angelehnt an keine echte Partei.
//
//   WVP  Wiborische Volkspartei    Kreis, Brücke mit zwei Bögen (Verbindung von Stadt und Land)
//   SUW  Soziale Union Wiboriens   abgerundetes Quadrat, zwei verschlungene Ringe (Zusammenhalt)
//   GA   Grüne Allianz             Blattform, Keimling mit zwei Blättern
//   BB   Bürgerbund                Sechseck, Giebelhaus mit Tür (Nachbarschaft)
//   LMP  Liberale Marktpartei      Raute, zwei steigende Winkel (Aufstieg)
//
// Spielerparteien: Grundform und Zierlinie aus dem Kürzel (stets gleich), darin die Anfangsbuchstaben.
// Ohne DOM nutzbar (partyLogoSvg); im Browser schreibt partyLogo jede Marke einmal in ein Sprite und bindet sie per <use> ein.

const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const escX = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hexOk = (c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c ?? ''));
const full = (c) => (c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c);
const rgb = (c) => full(c).slice(1).match(/../g).map((x) => parseInt(x, 16));
const mix = (c, t, f) => { const a = rgb(c), b = rgb(t); return `#${a.map((v, i) => Math.round(v + (b[i] - v) * f).toString(16).padStart(2, '0')).join('')}`; };
const isLight = (c) => { const [r, g, b] = rgb(c); return 0.299 * r + 0.587 * g + 0.114 * b > 165; };
const hash = (s) => { let h = 2166136261; for (const ch of String(s ?? '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };

// Grundformen im Raster 40 x 40
const SHAPES = {
  kreis: 'M20 2a18 18 0 1 1 0 36a18 18 0 1 1 0-36z',
  quadrat: 'M10 2.5h20a7.5 7.5 0 0 1 7.5 7.5v20a7.5 7.5 0 0 1-7.5 7.5H10A7.5 7.5 0 0 1 2.5 30V10A7.5 7.5 0 0 1 10 2.5z',
  blatt: 'M20 2.5C30 2.5 37.5 10 37.5 20S30 37.5 20 37.5H6a3.5 3.5 0 0 1-3.5-3.5V20C2.5 10 10 2.5 20 2.5z',
  sechseck: 'M20 1.8 36 11v18L20 38.2 4 29V11z',
  raute: 'M20 1.5 38.5 20 20 38.5 1.5 20z',
  schild: 'M20 2 35.5 7v13c0 9.5-6.6 15.6-15.5 18.2C11.1 35.6 4.5 29.5 4.5 20V7z',
};

// Sinnbilder (ink = Farbe des Sinnbilds, c = Parteifarbe für Aussparungen)
const SYMBOLS = {
  wvp: (ink) => `<path d="M7.5 17.2h25v3.2h-25z" fill="${ink}"/><path d="M9.5 30v-6.4a5.2 5.2 0 0 1 10.4 0V30h-2.6v-6.2a2.6 2.6 0 0 0-5.2 0V30zM20.1 30v-6.4a5.2 5.2 0 0 1 10.4 0V30h-2.6v-6.2a2.6 2.6 0 0 0-5.2 0V30z" fill="${ink}"/><path d="M7.5 30.2h25" stroke="${ink}" stroke-width="1.6" stroke-linecap="round"/><circle cx="20" cy="11.4" r="2.6" fill="${ink}"/>`,
  suw: (ink) => `<circle cx="15.6" cy="20" r="7" fill="none" stroke="${ink}" stroke-width="3.3"/><circle cx="24.4" cy="20" r="7" fill="none" stroke="${ink}" stroke-width="3.3"/><path d="M20.9 14.6a7 7 0 0 1 0 10.8" fill="none" stroke="${ink}" stroke-width="3.3"/>`,
  ga: (ink) => `<path d="M20 32V19.5" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/><path d="M19.6 23.6c-7.2.4-10.6-3.6-10.8-9.4 6.2-.2 10.4 3 10.8 9.4z" fill="${ink}"/><path d="M20.4 20.2c-.4-7.4 3.6-11.4 10.6-11.8.2 6.8-3.4 11.4-10.6 11.8z" fill="${ink}"/><path d="M14 32h12" stroke="${ink}" stroke-width="2" stroke-linecap="round"/>`,
  bb: (ink, c) => `<path d="M8.5 20.5 20 10.5l11.5 10" fill="none" stroke="${ink}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M11.5 19.5V30h17V19.5L20 12.6z" fill="${ink}"/><path d="M17.6 30v-5.4a2.4 2.4 0 0 1 4.8 0V30z" fill="${c}"/><circle cx="20" cy="18.6" r="1.7" fill="${c}"/>`,
  lmp: (ink) => `<path d="M12 22.5l8-8 8 8" fill="none" stroke="${ink}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M13.5 29l6.5-6.5 6.5 6.5" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" opacity=".8"/><circle cx="20" cy="9.6" r="2" fill="${ink}"/>`,
};
const NPC = { wvp: 'kreis', suw: 'quadrat', ga: 'blatt', bb: 'sechseck', lmp: 'raute' };
const BY_SHORT = { WVP: 'wvp', SUW: 'suw', GA: 'ga', BB: 'bb', LMP: 'lmp' };
const PLAYER_SHAPES = ['kreis', 'quadrat', 'sechseck', 'schild', 'raute'];
// Zierlinien für Spielerparteien: unter den Buchstaben
const ORN = [
  (ink) => `<path d="M11 29.5h18" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" opacity=".85"/>`,
  (ink) => `<path d="M10.5 29.5q4.75-3 9.5 0t9.5 0" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round" opacity=".85"/>`,
  (ink) => `<path d="M14 31l3-3 3 3 3-3 3 3" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`,
  (ink) => `<circle cx="15" cy="29.6" r="1.3" fill="${ink}"/><circle cx="20" cy="29.6" r="1.3" fill="${ink}"/><circle cx="25" cy="29.6" r="1.3" fill="${ink}"/>`,
  (ink) => `<path d="M20 9.5l1.5 3 3.3.5-2.4 2.3.6 3.3L20 17l-3 1.6.6-3.3-2.4-2.3 3.3-.5z" fill="${ink}" opacity=".9"/>`,
];

/** Kennung der fiktiven Stammpartei (wvp, suw, ga, bb, lmp) oder null für Spielerparteien */
export function partyKind(p) {
  const id = String(p?.id ?? '').toLowerCase();
  if (NPC[id]) return id;
  return BY_SHORT[String(p?.short ?? '').toUpperCase()] && (!p?.id || NPC[id]) ? BY_SHORT[String(p.short).toUpperCase()] : null;
}

/** SVG-Innenleben der Marke (viewBox 0 0 40 40). u: eindeutiges Präfix für Verläufe. */
export function partyLogoSvg(p, u = 'pl') {
  const c = hexOk(p?.color) ? full(p.color) : '#888888';
  const kind = partyKind(p);
  const raw = String(p?.short ?? '?').trim() || '?';
  const h = hash(raw);
  const shape = SHAPES[kind ? NPC[kind] : PLAYER_SHAPES[h % PLAYER_SHAPES.length]];
  const lt = isLight(c);
  const ink = lt ? '#1b2333' : '#ffffff';
  let sym;
  if (kind) sym = SYMBOLS[kind](ink, mix(c, '#000000', 0.12));
  else {
    const t = [...raw].slice(0, 3).join('');
    const n = [...t].length;
    const fs = n === 1 ? 17 : n === 2 ? 14 : 11;
    const orn = ORN[(h >>> 4) % ORN.length];
    const star = orn === ORN[4];
    sym = `<text x="20" y="${star ? 27.5 : 24.5}" text-anchor="middle" font-family="${FONT}" font-size="${fs}" font-weight="800" letter-spacing="${n >= 3 ? '-.4' : '0'}" fill="${ink}">${escX(t)}</text>${orn(ink)}`;
  }
  return `<defs><linearGradient id="${u}-g" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${mix(c, '#ffffff', 0.28)}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, '#000000', 0.3)}"/></linearGradient><clipPath id="${u}-c"><path d="${shape}"/></clipPath></defs>`
    + `<path d="${shape}" fill="url(#${u}-g)"/>`
    + `<g clip-path="url(#${u}-c)"><ellipse cx="12" cy="2" rx="26" ry="13" fill="#fff" opacity="${lt ? '.3' : '.18'}"/></g>`
    + `<path d="${shape}" fill="none" stroke="${lt ? '#000' : '#fff'}" stroke-opacity="${lt ? '.2' : '.32'}" stroke-width="1.1"/>`
    + sym;
}

/** eigenständiges SVG (ohne Sprite), z. B. für Bilder in anderen SVGs oder Tests */
export function partyLogoStandalone(p, { size = 24, label = '', u } = {}) {
  const id = u ?? `pls-${hash(`${p?.id ?? ''}|${p?.short ?? ''}|${p?.color ?? ''}`).toString(36)}`;
  const a11y = label ? ` role="img" aria-label="${escX(label)}"` : ' aria-hidden="true"';
  return `<svg class="plogo" width="${size}" height="${size}" viewBox="0 0 40 40"${a11y} focusable="false">${partyLogoSvg(p, id)}</svg>`;
}

let sprite = null;
const made = new Set();
function ensure(p) {
  const color = hexOk(p.color) ? full(p.color) : '#888888';
  const id = `plg-${String(p.id ?? p.short ?? 'x').replace(/[^A-Za-z0-9_-]/g, '_')}-${String(p.short ?? '').replace(/[^A-Za-z0-9_-]/g, '_')}-${color.slice(1)}`;
  if (made.has(id) || typeof document === 'undefined') return id;
  if (!sprite?.isConnected) {
    sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sprite.setAttribute('class', 'logo-sprite');
    sprite.setAttribute('aria-hidden', 'true');
    document.body.prepend(sprite);
    made.clear();
  }
  sprite.insertAdjacentHTML('beforeend', `<symbol id="${id}" viewBox="0 0 40 40">${partyLogoSvg({ ...p, color }, id)}</symbol>`);
  made.add(id);
  return id;
}

/**
 * Parteilogo (dekorativ, wenn kein label – Kürzel und Name stehen daneben).
 * @param {{id?: string, short: string, color: string, name?: string}|null} p
 * @param {{size?: number, cls?: string, label?: string}} [o]
 */
export function partyLogo(p, { size = 22, cls = '', label } = {}) {
  if (!p) return '';
  const id = ensure(p);
  const a11y = label ? ` role="img" aria-label="${escX(label)}"` : ' aria-hidden="true"';
  return `<svg class="pmark plogo${cls ? ` ${cls}` : ''}" width="${size}" height="${size}" viewBox="0 0 40 40"${a11y} focusable="false"><use href="#${id}"/></svg>`;
}
