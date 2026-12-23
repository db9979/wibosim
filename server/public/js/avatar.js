// Erzeugte Spieler-Avatare: runde Plakette mit Initiale(n), Farbe fest aus dem Namen abgeleitet – oder die selbst gestaltete
// Spielerfigur (art/look.js), sobald jemand eine gewählt hat. Reihenfolge: eigenes Bild, Figur, Initialen.
// Gleicher Name → gleiches Bild (auch nach dem Neuladen). Rein dekorativ (aria-hidden), der Name steht daneben.
import { esc, rivalNames } from './util.js';
import { lookDecode, lookSvg } from './art/look.js';

/** FNV-1a-Hash über den Namen (deterministisch, unabhängig von Groß-/Kleinschreibung) */
function hash(s) {
  let h = 0x811c9dc5;
  for (const ch of String(s ?? '').toLowerCase()) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}

/** Initialen: zwei Wörter → je ein Buchstabe, sonst Großbuchstaben im Wort („MaxMuster“ → MM), sonst der erste Buchstabe */
export function initials(name) {
  const s = String(name ?? '').trim();
  if (!s) return '?';
  const words = s.split(/[\s._\-]+/).filter(Boolean);
  const first = (w) => [...w].find((c) => /[\p{L}\p{N}]/u.test(c)) ?? '';
  if (words.length >= 2) return (first(words[0]) + first(words[1])).toUpperCase() || '?';
  const caps = [...s].filter((c) => /\p{Lu}/u.test(c));
  if (caps.length >= 2 && /\p{Lu}/u.test([...s][0])) return caps.slice(0, 2).join('');
  return first(s).toUpperCase() || '?';
}

// Gemeinsame Verläufe (Glanz oben, Schatten unten) – einmal ins Dokument, damit jedes Avatar-SVG
// gleich bleibt und patch() nicht bei jedem Zeichnen alles neu setzt.
function ensureDefs() {
  if (typeof document === 'undefined' || document.getElementById('av-defs')) return;
  const d = document.createElement('div');
  d.innerHTML = `<svg id="av-defs" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden" aria-hidden="true" focusable="false"><defs>
    <linearGradient id="av-shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="av-shade" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
    <clipPath id="av-clip"><circle cx="20" cy="20" r="18"/></clipPath>
    ${Object.entries(FRAMES).map(([id, [a, b]]) => `<linearGradient id="av-fr-${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient>`).join('')}</defs></svg>`;
  document.body.appendChild(d.firstChild);
}

// Muster für etwas Abwechslung (halbtransparent, im Kreis beschnitten)
const MOTIFS = [
  () => '<path d="M-4 30L30 -4h10L2 38z" fill="#fff" opacity=".13"/>',
  () => '<circle cx="33" cy="9" r="11" fill="#fff" opacity=".13"/><circle cx="6" cy="34" r="7" fill="#fff" opacity=".09"/>',
  () => '<path d="M0 27q10-7 20 0t20 0V40H0z" fill="#000" opacity=".12"/>',
  () => '<g fill="#fff" opacity=".14"><circle cx="9" cy="9" r="2"/><circle cx="31" cy="12" r="1.6"/><circle cx="29" cy="31" r="2.2"/><circle cx="8" cy="29" r="1.4"/></g>',
  () => '<path d="M20 2v36M2 20h36" stroke="#fff" stroke-width="5" opacity=".08"/>',
];

// Kleine Abzeichen unten rechts
const BADGES = {
  bot: { fill: '#7d8bb4', title: 'Computergesteuerter Rivale', glyph: '<rect x="30.2" y="30.4" width="5.6" height="4.6" rx="1.2" fill="#fff"/><circle cx="31.9" cy="32.6" r=".75" fill="#7d8bb4"/><circle cx="34.1" cy="32.6" r=".75" fill="#7d8bb4"/><path d="M33 30.4v-1.3" stroke="#fff" stroke-width=".9" stroke-linecap="round"/>' },
  agent: { fill: '#3d63e0', title: 'Handelt über einen KI-Agenten', glyph: '<rect x="30.4" y="30.4" width="5.2" height="5.2" rx="1" fill="none" stroke="#fff" stroke-width="1.1"/><path d="M32 29.3v1.1M34 29.3v1.1M32 35.6v1.1M34 35.6v1.1" stroke="#fff" stroke-width=".9"/>' },
  admin: { fill: '#e8a321', title: 'Spielleitung', glyph: '<path d="M33 29.6l1.05 2.1 2.3.33-1.67 1.62.4 2.3L33 34.9l-2.08 1.05.4-2.3-1.67-1.62 2.3-.33z" fill="#fff"/>' },
};

// Rahmen aus der Karriere (career.js am Server, nur Kosmetik): Name → Rahmen. Farben [hell, dunkel]
const FRAMES = {
  bronze: ['#f6c9a0', '#a7612b'], silber: ['#ffffff', '#8b96ad'], gold: ['#fff1a8', '#d18f12'],
  legende: ['#ffd56b', '#7b55f0'], sieger: ['#fff1a8', '#2f9a5b'], meister: ['#ffb3c2', '#d18f12'],
  unternehmer: ['#cfe8ff', '#1f5fa8'],
};
export const FRAME_IDS = Object.keys(FRAMES);
const FRAME = new Map();
/** Zuordnung der gewählten Avatar-Rahmen setzen ({Name: Rahmen}) */
export function setAvatarFrames(map) { FRAME.clear(); for (const [k, v] of Object.entries(map ?? {})) if (FRAMES[v]) FRAME.set(k, v); }
export const avatarFrame = (name) => FRAME.get(name) ?? null;
/** Ring (und bei Sonderrahmen ein Stern oben) im 40er-Raster */
function frameSvg(f) {
  if (!FRAMES[f]) return '';
  const star = ['legende', 'meister', 'sieger', 'unternehmer'].includes(f)
    ? `<path d="M20 -.2l1.25 2.55 2.8.4-2.03 1.98.48 2.8L20 6.2l-2.5 1.33.48-2.8-2.03-1.98 2.8-.4z" fill="${FRAMES[f][0]}" stroke="${FRAMES[f][1]}" stroke-width=".8" stroke-linejoin="round"/>` : '';
  return `<g class="av-frame"><circle cx="20" cy="20" r="18.8" fill="none" stroke="url(#av-fr-${f})" stroke-width="2.6"/><circle cx="20" cy="20" r="17.4" fill="none" stroke="#000" stroke-opacity=".18" stroke-width=".6"/>${star}</g>`;
}

// Eigene Bilder (images.js am Server): Spielername → Datei unter /img/. Fehlt ein Eintrag, gilt das erzeugte Bild.
const IMG = new Map();
/** Zuordnung der hochgeladenen Avatare setzen ({Name: Datei}) */
export function setAvatarImages(map) { IMG.clear(); for (const [k, v] of Object.entries(map ?? {})) if (/^[0-9a-f]{64}\.(webp|png|jpg)$/.test(v)) IMG.set(k, v); }
/** Datei des eigenen Avatars (oder null) */
export const avatarImage = (name) => IMG.get(name) ?? null;

// Spielerfiguren (look.js am Server): Spielername → Code. Fehlt ein Eintrag, gelten Profilbild bzw. Initialen wie bisher.
const LOOK = new Map();
/** Zuordnung der Spielerfiguren setzen ({Name: Code}) */
export function setAvatarLooks(map) { LOOK.clear(); for (const [k, v] of Object.entries(map ?? {})) if (typeof v === 'string' && v) LOOK.set(k, v); }
/** eine Figur setzen oder (leerer Code) entfernen */
export function setAvatarLook(name, code) { if (!name) return; if (typeof code === 'string' && code) LOOK.set(name, code); else LOOK.delete(name); }
/** Code der Figur eines Spielers (oder null) */
export const avatarLook = (name) => LOOK.get(name) ?? null;
/** Figur als Inhalt eines 40er-Kreises (im Kreis beschnitten) */
function lookInner(code, size) {
  const lk = lookDecode(code);
  if (!lk) return '';
  return lookSvg(lk, { size }).replace(/^<svg class="[^"]*" viewBox="([^"]+)" width="\d+" height="\d+"/, '<svg x="1.5" y="1.5" width="37" height="37" viewBox="11 8 78 78" preserveAspectRatio="xMidYMid slice"');   // näher am Gesicht als das Porträt
}

/** Grundfarbe aus dem Namen: Farbton aus dem Hash, Sättigung/Helligkeit so, dass weiße Schrift gut lesbar bleibt */
export function avatarHue(name) { return hash(name) % 360; }

/**
 * Avatar-SVG für einen Spielernamen.
 * @param {string} name
 * @param {{size?: number, cls?: string, badge?: 'bot'|'agent'|'admin'|null, muted?: boolean, label?: string, letters?: boolean, noLook?: boolean}} [o]
 *   letters: immer Initialen statt Bild und Spielerfigur (erfundene Personen); noLook: keine gezeichnete Figur (Firmenseiten)
 *   badge: kleines Abzeichen (Rivalen werden automatisch erkannt); muted: grau (z. B. gelöschtes Konto)
 */
export function avatar(name, { size = 28, cls = '', badge, muted = false, label, frame, letters = false, noLook = false } = {}) {
  ensureDefs();
  const h = hash(name);
  const hue = h % 360;
  const b = badge === undefined ? (rivalNames.has(name) ? 'bot' : null) : badge;
  const file = !muted && !letters && b !== 'bot' ? IMG.get(name) : null;
  const fr = muted || b === 'bot' ? null : frame === undefined ? FRAME.get(name) ?? null : FRAMES[frame] ? frame : null;
  const frCls = fr ? ` av-fr av-fr-${fr}` : '';
  if (file) {
    // eigenes Bild: feste Größe (kein Springen beim Laden), erst bei Sichtbarkeit laden
    const a11yI = label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"';
    const bdI = b && BADGES[b] ? `<svg class="av-badge-svg" viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true" focusable="false"><g class="av-badge"><circle cx="33" cy="33" r="5.6" fill="${BADGES[b].fill}" stroke="var(--panel, #fff)" stroke-width="1.6"/>${BADGES[b].glyph}</g><title>${esc(BADGES[b].title)}</title></svg>` : '';
    const frI = fr ? `<svg class="av-badge-svg av-frame-svg" viewBox="0 0 40 40" width="${size}" height="${size}" aria-hidden="true" focusable="false" style="overflow:visible">${frameSvg(fr)}</svg>` : '';
    return `<span class="avatar av-img${cls ? ` ${cls}` : ''}${b ? ` av-${b}` : ''}${frCls}" style="width:${size}px;height:${size}px"${a11yI}><img src="/img/${file}" width="${size}" height="${size}" alt="" loading="lazy" decoding="async">${frI}${bdI}</span>`;
  }
  const code = !muted && !letters && !noLook && b !== 'bot' ? LOOK.get(name) : null;
  if (code) {
    const inner = lookInner(code, size);
    if (inner) {
      const bdL = b && BADGES[b] ? `<g class="av-badge"><circle cx="33" cy="33" r="5.6" fill="${BADGES[b].fill}" stroke="var(--panel, #fff)" stroke-width="1.6"/>${BADGES[b].glyph}</g>` : '';
      const a11yL = label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"';
      return `<svg class="avatar av-look${cls ? ` ${cls}` : ''}${b ? ` av-${b}` : ''}${frCls}" width="${size}" height="${size}" viewBox="0 0 40 40"${a11yL} focusable="false"${fr ? ' style="overflow:visible"' : ''}>`
        + `<circle cx="20" cy="20" r="19.4" fill="hsl(${(hue + 28) % 360} 45% 62%)"/><g clip-path="url(#av-clip)">${inner}<ellipse cx="20" cy="8" rx="15" ry="9" fill="url(#av-shine)" opacity=".6"/></g>`
        + `${fr ? frameSvg(fr) : ''}${bdL}${b && BADGES[b] ? `<title>${esc(BADGES[b].title)}</title>` : ''}</svg>`;
    }
  }
  const base = muted ? '#7a8196' : `hsl(${hue} 62% 50%)`;
  const ring = muted ? '#9aa1b5' : `hsl(${(hue + 28) % 360} 78% 68%)`;
  const motif = MOTIFS[(h >>> 9) % MOTIFS.length]();
  const ini = initials(name);
  const fs = ini.length > 1 ? 14.5 : 18;
  const bd = b && BADGES[b] ? `<g class="av-badge"><circle cx="33" cy="33" r="5.6" fill="${BADGES[b].fill}" stroke="var(--panel, #fff)" stroke-width="1.6"/>${BADGES[b].glyph}</g>` : '';
  const a11y = label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"';
  return `<svg class="avatar${cls ? ` ${cls}` : ''}${b ? ` av-${b}` : ''}${frCls}" width="${size}" height="${size}" viewBox="0 0 40 40"${a11y} focusable="false"${fr ? ' style="overflow:visible"' : ''}>`
    + `<circle cx="20" cy="20" r="19.4" fill="${ring}"/>`
    + `<g clip-path="url(#av-clip)"><circle cx="20" cy="20" r="18" fill="${base}"/>${motif}<rect width="40" height="40" fill="url(#av-shade)"/><ellipse cx="20" cy="9" rx="15" ry="10" fill="url(#av-shine)"/></g>`
    + `<text x="20" y="20" dy=".36em" text-anchor="middle" font-size="${fs}" font-weight="800" fill="#fff" style="font-family:inherit;letter-spacing:-.02em" paint-order="stroke" stroke="rgba(0,0,0,.18)" stroke-width="1.2">${esc(ini)}</text>`
    + `${fr ? frameSvg(fr) : ''}${bd}${b && BADGES[b] ? `<title>${esc(BADGES[b].title)}</title>` : ''}</svg>`;
}
