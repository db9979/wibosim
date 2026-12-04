// Branchen-Symbole im Stil der Strich-Icons (24er-Raster, Klasse .ico, Füllung per --icon-fill) mit eigener Farbe je Branche.
// Vorhandene Icons aus icons.js werden wiederverwendet; fehlende Formen sind hier für WiBoSim gezeichnet.
import { icon } from './icons.js';

const OWN = {
  auto: '<path class="f" d="M3.75 15.25v-2.6l2.1-4.4A2 2 0 0 1 7.65 7.1h8.7a2 2 0 0 1 1.8 1.15l2.1 4.4v2.6a1 1 0 0 1-1 1H4.75a1 1 0 0 1-1-1z"/><path d="M4.25 12.5h15.5"/><circle cx="7.75" cy="16.75" r="1.9"/><circle cx="16.25" cy="16.75" r="1.9"/>',
  pharma: '<g transform="rotate(-45 12 12)"><rect class="f" x="3.25" y="8.25" width="17.5" height="7.5" rx="3.75"/><path d="M12 8.25v7.5"/></g>',
  industry: '<path class="f" d="M3.5 20.5v-9.25l5 3.25v-3.25l5 3.25v-3.25l4.5 3V4h2.75v16.5z"/><path d="M6.75 17.25h1.75M11.25 17.25H13M15.75 17.25h1.75"/>',
  realestate: '<path class="f" d="M4.5 10.5 12 4l7.5 6.5v10h-15z"/><path d="M10 20.5v-5.25h4v5.25"/>',
  utilities: '<path class="f" d="M12 3.5c3.25 4 5.75 7.25 5.75 10.5a5.75 5.75 0 0 1-11.5 0c0-3.25 2.5-6.5 5.75-10.5z"/><path d="M9.25 14.25A2.75 2.75 0 0 0 12 17"/>',
  telecom: '<circle class="s" cx="12" cy="9.5" r="1.7"/><path d="M12 11.25 8.75 20.5M12 11.25l3.25 9.25M9.75 17.25h4.5M8.4 5.9a5 5 0 0 0 0 7.2M15.6 5.9a5 5 0 0 1 0 7.2M5.6 3.4a8.6 8.6 0 0 0 0 12.2M18.4 3.4a8.6 8.6 0 0 1 0 12.2"/>',
  logistics: '<path class="f" d="M2.75 6.25h11v10.5h-11z"/><path class="f" d="M13.75 9.25h3.9l3.6 3.85v3.65h-7.5z"/><circle cx="7" cy="17.5" r="1.9"/><circle cx="17.25" cy="17.5" r="1.9"/>',
  media: '<rect class="f" x="3" y="4.75" width="18" height="12.75" rx="2.25"/><path class="s" d="M10.25 8.4v5.7l4.75-2.85z"/><path d="M8.5 20.5h7"/>',
  materials: '<path class="f" d="M10.25 3.5v5.25L5 18.2a1.5 1.5 0 0 0 1.3 2.3h11.4a1.5 1.5 0 0 0 1.3-2.3l-5.25-9.45V3.5z"/><path d="M8.75 3.5h6.5M7.4 14.5h9.2"/>',
  health: '<path class="f" d="M9.25 3.75h5.5V9.25h5.5v5.5h-5.5v5.5h-5.5v-5.5h-5.5v-5.5h5.5z"/>',
};
const REUSE = { tech: 'chip', energy: 'bolt', banks: 'bank', consumer: 'cart', defense: 'shield' };
/** Farbe je Branche (über Variablen bzw. feste, in hellen und dunklen Looks lesbare Töne) */
const HUE = {
  tech: '#6366f1', energy: '#f59e0b', auto: '#64748b', banks: '#2563eb', pharma: '#db2777', consumer: '#f97316', industry: '#78716c',
  defense: '#4d7c0f', realestate: '#a16207', utilities: '#0891b2', telecom: '#7c3aed', logistics: '#0d9488', media: '#e11d48', materials: '#9333ea', health: '#059669',
};

/** Hat die Branche ein eigenes Symbol? */
export const hasSectorIcon = (k) => Object.hasOwn(OWN, k) || Object.hasOwn(REUSE, k);
/** Farbe einer Branche (Rückfall: Akzentfarbe) */
export const sectorHue = (k) => HUE[k] ?? 'var(--accent)';

/** Branchen-Symbol als Inline-SVG (dekorativ, der Name steht daneben) */
export function sectorIcon(k, { size = 18, cls = '' } = {}) {
  if (Object.hasOwn(REUSE, k)) return icon(REUSE[k], { size, cls: `sec-ico${cls ? ` ${cls}` : ''}` });
  if (!Object.hasOwn(OWN, k)) return icon('briefcase', { size, cls: `sec-ico${cls ? ` ${cls}` : ''}` });
  return `<svg class="ico sec-ico${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false">${OWN[k]}</svg>`;
}
