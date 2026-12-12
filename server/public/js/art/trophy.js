// Erzeugte Pokale für Turniersieger und Battle-Ergebnisse: Kelch, Henkel, Schaft, Sockel, Verzierung, Metall und
// Schleife folgen einem Startwert (Turnier- oder Battle-ID) – jeder Pokal sieht etwas anders aus. Reine Funktion.
import { hashStr, rng } from './emblem.js';

const METALS = [
  { n: 'gold', a: '#fff0a6', b: '#e3a826', c: '#9a6510' },
  { n: 'silber', a: '#ffffff', b: '#bcc6d6', c: '#6d7890' },
  { n: 'bronze', a: '#ffd2a8', b: '#c47a3c', c: '#7a4219' },
  { n: 'rosegold', a: '#ffe0d6', b: '#df9a86', c: '#985446' },
];
/** Platin (für besondere Ehrungen, metal: 'platin') */
const PLATIN = { n: 'platin', a: '#ffffff', b: '#a9b8cc', c: '#4b5a70' };
const RIBBONS = ['#c4363b', '#2756a8', '#2f8a4e', '#6d3a8e', '#1f9aa0', '#e3792c'];
// Kelche im Raster 80 x 100 (Mitte x = 40), Oberkante y = 10
const CUPS = [
  'M16 12h48c0 22-8 36-24 38-16-2-24-16-24-38z',                   // klassisch
  'M20 12h40c2 14-2 30-20 36-18-6-22-22-20-36z',                   // schlank
  'M14 12h52c-2 12-6 22-14 30-4 4-8 6-12 6s-8-2-12-6c-8-8-12-18-14-30z',   // Schale
  'M18 10h44l-4 6c6 8 6 24-18 32-24-8-24-24-18-32z',               // Urne
  'M22 12h36l-4 30c-1 5-7 8-14 8s-13-3-14-8z',                     // Becher
  'M12 14q28-8 56 0c-4 20-12 32-28 34-16-2-24-14-28-34z',          // Muschelkelch
];
const HANDLES = [
  'M16 18c-12 0-12 18 4 20M64 18c12 0 12 18-4 20',
  'M17 16H7v10c0 6 6 10 12 10M63 16h10v10c0 6-6 10-12 10',
  'M18 16c-14-6-14 22 4 22M62 16c14-6 14 22-4 22',
  'M18 20c-8 2-10 10-4 14M62 20c8 2 10 10 4 14',
  '',
];
const STEMS = [
  'M36 48h8v14h-8z',
  'M37 48h6l2 8-2 8h-6l-2-8z',
  'M34 48h12l-3 6h-6zM37 54h6v10h-6z',
  'M38 48h4v6a4 4 0 1 1 0 8v2h-4v-2a4 4 0 1 1 0-8z',
];
const BASES = [
  'M24 64h32v8H24zM18 72h44v10H18z',
  'M26 64h28l6 10H20zM16 74h48v8H16z',
  'M28 64h24v6H28zM22 70h36v6H22zM16 76h48v7H16z',
  'M20 64h40q4 9 0 18H20q-4-9 0-18z',
];
const star = (cx, cy, r) => { const p = []; for (let k = 0; k < 10; k++) { const a = (-90 + k * 36) * Math.PI / 180, q = k % 2 ? r * 0.42 : r; p.push(`${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`); } return `M${p.join('L')}z`; };
const ORN = [
  (c) => `<path d="${star(40, 26, 8)}" fill="${c}"/>`,
  (c) => `<circle cx="40" cy="26" r="8" fill="none" stroke="${c}" stroke-width="2.4"/><circle cx="40" cy="26" r="3" fill="${c}"/>`,
  (c) => `<path d="M40 16l9 10-9 10-9-10z" fill="${c}"/>`,
  (c) => `<path d="M30 30c4-8 6-10 10-14 4 4 6 6 10 14" fill="none" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/><path d="M34 33h12" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>`,
  (c) => `<path d="M42 15l-8 13h6l-3 10 9-14h-6z" fill="${c}"/>`,
  (c) => `<path d="M31 18c0 8 4 14 9 15M49 18c0 8-4 14-9 15" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/><circle cx="40" cy="24" r="3" fill="${c}"/>`,
  (c) => `<path d="M30 28l6-8 4 5 4-5 6 8z" fill="${c}"/>`,
  (c) => `<path d="M28 22h24M28 28h24" stroke="${c}" stroke-width="2.4"/>`,
];

/**
 * Pokal-SVG. place: 1 Gold-Rang (Metall nach Startwert, meist Gold), 2 Silber, 3 Bronze; dim: grauer Platzhalter.
 * metal: festes Metall (gold, silber, bronze, rosegold, platin); plate: kurze Gravur auf dem Sockel (z. B. „S12“ oder „1“).
 * Schnittstelle bleibt stabil (Turnierbaum, Duellszene, Siegerehrung).
 * @param {string} seed @param {{size?: number, place?: number, dim?: boolean, label?: string, cls?: string, metal?: string, plate?: string}} [o]
 */
export function trophySvg(seed, { size = 64, place = 1, dim = false, label = '', cls = '', metal, plate = '' } = {}) {
  const r = rng(hashStr(`pokal:${seed}`));
  const pick = (a) => a[Math.floor(r() * a.length) % a.length];
  const cup = pick(CUPS), handle = pick(HANDLES), stem = pick(STEMS), base = pick(BASES), orn = pick(ORN);
  let m = place === 2 ? METALS[1] : place === 3 ? METALS[2] : r() < 0.72 ? METALS[0] : pick(METALS);
  if (metal) m = metal === 'platin' ? PLATIN : METALS.find((x) => x.n === metal) ?? m;
  if (dim) m = { a: '#c9cfda', b: '#8a93a6', c: '#596276' };
  const rib = pick(RIBBONS);
  const id = `tr${(hashStr(seed) % 1e6).toString(36)}${place}${dim ? 'd' : ''}${metal ? metal[0] : ''}`;
  const a11y = label ? ` role="img" aria-label="${label.replace(/[<>&"]/g, '')}"` : ' aria-hidden="true"';
  const sparkle = dim ? '' : `<path d="${star(66, 12, 4)}" fill="#fff" opacity=".85"/><path d="${star(14, 40, 2.6)}" fill="#fff" opacity=".7"/>`;
  const txt = String(plate ?? '').replace(/[^\p{L}\p{N} .–-]/gu, '').slice(0, 5);
  // Gravurplakette auf dem Sockel: vertiefte Fläche mit dunkler Ober- und heller Unterkante, darin die Gravur
  const plq = dim ? '' : `<rect x="29" y="${txt ? 74.5 : 75.5}" width="22" height="${txt ? 7 : 5}" rx="1.2" fill="${m.c}" opacity=".28"/><path d="M29.6 ${txt ? 75 : 76}h20.8" stroke="${m.c}" stroke-width=".8" opacity=".7"/><path d="M29.6 ${txt ? 81.2 : 80.2}h20.8" stroke="#fff" stroke-width=".7" opacity=".6"/>`
    + (txt ? `<text x="40" y="80.2" text-anchor="middle" font-size="5.4" font-weight="800" fill="${m.c}" style="font-family:inherit;letter-spacing:.04em">${txt}</text>` : '');
  return `<svg class="trophy${cls ? ` ${cls}` : ''}" viewBox="0 0 80 100" width="${size}" height="${Math.round(size * 1.25)}"${a11y} focusable="false" data-metal="${m.n ?? 'grau'}">`
    + `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${m.c}"/><stop offset=".22" stop-color="${m.b}"/><stop offset=".36" stop-color="${m.a}"/><stop offset=".44" stop-color="#fff" stop-opacity="${dim ? 0 : 0.9}"/><stop offset=".52" stop-color="${m.a}"/><stop offset=".72" stop-color="${m.b}"/><stop offset="1" stop-color="${m.c}"/></linearGradient>`
    + `<linearGradient id="${id}v" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".22"/></linearGradient></defs>`
    + `<ellipse cx="40" cy="92" rx="26" ry="4" fill="#000" opacity=".22"/>`
    + (handle ? `<path d="${handle}" fill="none" stroke="${m.c}" stroke-width="6.4" stroke-linecap="round" opacity=".55"/><path d="${handle}" fill="none" stroke="url(#${id})" stroke-width="4.6" stroke-linecap="round"/><path d="${handle}" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round" opacity=".45" transform="translate(0 -.8)"/>` : '')
    + `<path d="${stem}" fill="url(#${id})" stroke="${m.c}" stroke-width="1"/><path d="${base}" fill="url(#${id})" stroke="${m.c}" stroke-width="1.2"/><path d="${base}" fill="url(#${id}v)"/>`
    + (dim ? '' : `<path d="M30 76h20v4H30z" fill="${rib}" opacity="${txt ? 0 : 0.9}"/>`) + plq
    + `<path d="${cup}" fill="url(#${id})" stroke="${m.c}" stroke-width="1.4" stroke-linejoin="round"/><path d="${cup}" fill="url(#${id}v)"/>`
    + `<path d="M17 13.6h46" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".6"/>`
    + `<path d="M24 14c0 14 4 24 10 30" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".45"/>`
    + `<g transform="translate(0 .7)" opacity=".45">${orn('#fff')}</g><g opacity=".9">${orn(m.c)}</g>`
    + (dim ? '' : `<path d="M30 46l-6 16 6-3 3 6 4-17zM50 46l6 16-6-3-3 6-4-17z" fill="${rib}"/><path d="M30 46l-6 16 6-3z" fill="#fff" opacity=".18"/>`)
    + sparkle + '</svg>';
}
