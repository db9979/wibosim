// Parteimarken: kleines Wappen in Parteifarbe mit Kürzel, mit Farbverlauf und Glanz (ähnlich den Firmenlogos).
// Die Wappen werden einmal je Partei in ein verstecktes SVG-Sprite geschrieben und per <use> eingebunden.

const FONT = "system-ui,-apple-system,'Segoe UI',Roboto,sans-serif";
const SHIELD = 'M20 1.5 36.5 6.2V20.5c0 10.4-6.9 18-16.5 21.9C10.4 38.5 3.5 30.9 3.5 20.5V6.2z';
const escX = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hexOk = (c) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(c ?? ''));
const full = (c) => (c.length === 4 ? `#${[...c.slice(1)].map((x) => x + x).join('')}` : c);
const rgb = (c) => full(c).slice(1).match(/../g).map((x) => parseInt(x, 16));
const mix = (c, t, f) => { const a = rgb(c), b = rgb(t); return `#${a.map((v, i) => Math.round(v + (b[i] - v) * f).toString(16).padStart(2, '0')).join('')}`; };
/** Helle Parteifarbe? (dann dunkle Schrift) */
const light = (c) => { const [r, g, b] = rgb(c); return 0.299 * r + 0.587 * g + 0.114 * b > 170; };

/** SVG-Innenleben eines Wappens (viewBox 0 0 40 44); mini: nur der Anfangsbuchstabe (für sehr kleine Marken) */
export function partyMarkSvg(short, color, u = 'pm', mini = false) {
  const c = hexOk(color) ? full(color) : '#888888';
  const raw = String(short ?? '?').trim() || '?';
  const t = mini ? [...raw][0] : [...raw].slice(0, 5).join('');
  const n = [...t].length;
  const fs = mini ? 21 : n <= 2 ? 16 : n === 3 ? 12.5 : n === 4 ? 10 : 8.4;
  const ink = light(c) ? '#1b2333' : '#fff';
  return `<defs><linearGradient id="${u}-p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${mix(c, '#ffffff', 0.3)}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, '#000000', 0.32)}"/></linearGradient>`
    + `<clipPath id="${u}-c"><path d="${SHIELD}"/></clipPath>`
    + `<filter id="${u}-s" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1" stdDeviation=".8" flood-color="#000" flood-opacity=".3"/></filter></defs>`
    + `<path d="${SHIELD}" fill="url(#${u}-p)"/>`
    + `<g clip-path="url(#${u}-c)"><ellipse cx="13" cy="1" rx="28" ry="15" fill="#fff" opacity="${light(c) ? '.32' : '.2'}"/>`
    + `<path d="M3.5 33.5 36.5 26v18H3.5z" fill="#000" opacity=".1"/></g>`
    + `<path d="${SHIELD}" fill="none" stroke="${light(c) ? '#000' : '#fff'}" stroke-opacity="${light(c) ? '.18' : '.3'}" stroke-width="1.2"/>`
    + `<text x="20" y="${mini ? 28 : 21 + fs * 0.36}" text-anchor="middle" font-family="${FONT}" font-size="${fs}" font-weight="800" letter-spacing="${n >= 4 ? '-.3' : '0'}" fill="${ink}" filter="url(#${u}-s)">${escX(t)}</text>`;
}

let sprite = null;
const made = new Set();
function ensure(short, color, mini) {
  const id = `pm-${String(short).replace(/[^A-Za-z0-9_-]/g, '_')}-${String(color).replace(/[^0-9a-f]/gi, '')}${mini ? '-m' : ''}`;
  if (made.has(id) || typeof document === 'undefined') return id;
  if (!sprite) {
    sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sprite.setAttribute('class', 'logo-sprite');
    sprite.setAttribute('aria-hidden', 'true');
    document.body.prepend(sprite);
  }
  sprite.insertAdjacentHTML('beforeend', `<symbol id="${id}" viewBox="0 0 40 44">${partyMarkSvg(short, color, id, mini)}</symbol>`);
  made.add(id);
  return id;
}

/**
 * Parteiwappen (dekorativ – Kürzel/Name stehen daneben).
 * @param {{short: string, color: string, name?: string}} p Partei
 * @param {{size?: number, cls?: string, label?: string}} [o] size = Breite in px; unter 22 px nur der Anfangsbuchstabe
 */
export function partyMark(p, { size = 22, cls = '', label } = {}) {
  if (!p) return '';
  const mini = size < 22;
  const id = ensure(p.short, hexOk(p.color) ? p.color : '#888888', mini);
  const a11y = label ? ` role="img" aria-label="${escX(label)}"` : ' aria-hidden="true"';
  return `<svg class="pmark${cls ? ` ${cls}` : ''}" width="${size}" height="${Math.round(size * 1.1)}" viewBox="0 0 40 44"${a11y} focusable="false"><use href="#${id}"/></svg>`;
}
