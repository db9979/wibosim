// Karte von Wiborien als Inline-SVG mit Ebenen: Firmensitze (Größe nach Börsenwert, Farbe nach Branche),
// Stimmung und Proteste je Region, Wahlergebnis je Region, Energie und Wetter. Die Grundkarte (Küste, Grenzen, See,
// Fluss, Städte) ist statisch (geopaths.js), die Ebenen sind leichte Auflagen. Reine Textfunktionen ohne DOM:
// wiboMapHtml(data, opts, state) liefert Chips, zoombaren Kartenrahmen (wibo-karte, Bedienung in mapzoom.js) samt
// Legende und Zoom-Knöpfen, daneben die Übersicht der Regionen oder die Detailtafel; wiboMap(el, data, opts) setzt das
// Ergebnis in ein Element (für Einbindung ohne eigene Zustandsverwaltung). Klicks und Tasten verarbeitet karte.js.
// Zoom: Ausschnitt als viewBox (clampView/viewBoxOf), Städte, Namen, Firmen und Werte bleiben über --iz gleich groß,
// Autobahnen und Fernstraßen sind immer zu sehen, Landstraßen, weitere Orte und Dörfer (geodata.js DOERFER) erst ab
// Detailstufe 2 bzw. 3 (Straßennetz: roads.js).
import { VIEW, REGION_D, OUTLINE_D, COAST_D, SEA_D, LAKE_D, RIVER_D, ISLANDS_D, NEIGHBOR_D, CITIES, LABEL_AT, DECO, SLOTS } from './geopaths.js';
import { REGIONS, REGION_IDS, ORTE, DOERFER } from './geodata.js';
import { mapWxHtml } from './mapwx.js';
import { roadPaths } from './roads.js';   // Straßennetz (Autobahn, Fernstraße, Landstraße, Weg)   // Wetterebene (ziehende Wolken, Regen, Schnee, Gewitter, Nebel, Wind)

export const LAYERS = { firmen: 'Firmensitze', stimmung: 'Stimmung & Proteste', wahl: 'Wahl', energie: 'Energie & Wetter' };
const SECTOR_HUE = {
  tech: '#6366f1', energy: '#f59e0b', auto: '#64748b', banks: '#2563eb', pharma: '#db2777', consumer: '#f97316', industry: '#78716c',
  defense: '#4d7c0f', realestate: '#a16207', utilities: '#0891b2', telecom: '#7c3aed', logistics: '#0d9488', media: '#e11d48', materials: '#9333ea', health: '#059669',
};
const SECTOR_NAME = { tech: 'Technologie', energy: 'Energie', auto: 'Automobil', banks: 'Banken', pharma: 'Pharma', consumer: 'Konsum', industry: 'Industrie',
  defense: 'Verteidigung', realestate: 'Immobilien', utilities: 'Versorger', telecom: 'Telekommunikation', logistics: 'Logistik & Transport', media: 'Medien & Unterhaltung', materials: 'Chemie & Rohstoffe', health: 'Gesundheit' };
/** Klickziel einer Firma: Startups öffnen die öffentliche Ansicht, notierte Firmen das Firmenporträt */
const firmAttr = (f) => (f.player && f.status !== 'listed' ? `data-act="firmPub" data-sym="${esc(f.sym)}"` : `data-prt="${esc(f.sym)}"`);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const int = (x) => Math.round(Number(x) || 0).toLocaleString('de-DE');
const pct = (x, d = 0) => `${(Math.round((Number(x) || 0) * 100 * 10 ** d) / 10 ** d).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
const bn = (v) => (v >= 1e9 ? `${(v / 1e9).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Mrd. €` : v >= 1e6 ? `${Math.round(v / 1e6).toLocaleString('de-DE')} Mio. €` : '–');
const hexRgb = (c) => { const h = String(c).replace('#', ''); const v = h.length === 3 ? h.split('').map((x) => x + x).join('') : h.padEnd(6, '0'); return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0); };
const mix = (a, b, t) => `#${hexRgb(a).map((v, i) => Math.round(v + (hexRgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
const ramp = (stops, t) => { t = Math.max(0, Math.min(1, t)); const i = Math.min(stops.length - 2, Math.floor(t * (stops.length - 1))); return mix(stops[i], stops[i + 1], t * (stops.length - 1) - i); };
const MOOD_RAMP = ['#d65a4a', '#ee9b4d', '#f2d06b', '#9fcb6b', '#55a868'];
const ENERGY_RAMP = ['#4aa9a0', '#9fd0b4', '#f2d06b', '#ee9b4d', '#d65a4a'];
export const moodWord = (m) => (m >= 65 ? 'zufrieden' : m >= 55 ? 'eher zufrieden' : m > 45 ? 'gemischt' : m > 35 ? 'unzufrieden' : 'aufgebracht');
const WX = { sonnig: 'sonne', heiter: 'sonne', wolkig: 'wolke', grau: 'wolke', neblig: 'nebel', regnerisch: 'regen', stuermisch: 'wind', windig: 'wind', gewittrig: 'regen', schwuel: 'sonne', heiss: 'sonne', mild: 'sonne', frostig: 'schnee', verschneit: 'schnee' };

/** Wettersymbol (Mittelpunkt x,y) */
function wxGlyph(art, x, y, s = 1) {
  const k = WX[art] ?? 'wolke';
  const cloud = `<path d="M${x - 11 * s} ${y + 4 * s}a6 6 0 0 1 3-11a8 8 0 0 1 15 1a5 5 0 0 1 4 10z" fill="#f4f6f8" stroke="#8a97a4" stroke-width="1.2"/>`;
  if (k === 'sonne') return `<g><circle cx="${x}" cy="${y}" r="${7 * s}" fill="#f6c445" stroke="#d9a21b" stroke-width="1.2"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d="M${x} ${y - 10 * s}v${-4 * s}" stroke="#e0a91e" stroke-width="1.8" stroke-linecap="round" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g>`;
  if (k === 'regen') return `<g>${cloud}${[-6, 0, 6].map((d) => `<path d="M${x + d * s} ${y + 7 * s}l-2 6" stroke="#4f8fc0" stroke-width="1.8" stroke-linecap="round"/>`).join('')}</g>`;
  if (k === 'schnee') return `<g>${cloud}${[-6, 0, 6].map((d, i) => `<circle cx="${x + d * s}" cy="${y + (9 + (i % 2) * 3) * s}" r="${1.7 * s}" fill="#9fc3e0"/>`).join('')}</g>`;
  if (k === 'nebel') return `<g>${[-6, 0, 6].map((d, i) => `<path d="M${x - 11 * s + i * 2} ${y + d * s}h${20 * s}" stroke="#8a97a4" stroke-width="2.4" stroke-linecap="round"/>`).join('')}</g>`;
  if (k === 'wind') return `<g fill="none" stroke="#6f8796" stroke-width="2" stroke-linecap="round"><path d="M${x - 12} ${y - 4}h16a4 4 0 1 0-4-4"/><path d="M${x - 12} ${y + 3}h20a4 4 0 1 1-4 4"/></g>`;
  return `<g>${cloud}</g>`;
}
/** Zierzeichen: auf der zoombaren Karte in einer Gruppe, die beim Zoomen nur gedämpft mitwächst (--izd) */
const dk = (x, y, inner) => `<g class="mkd" style="transform-origin:${x}px ${y}px">${inner}</g>`;
/** Zierzeichen der Grundkarte */
function decoSvg(compact) {
  const o = [];
  for (const [x, y] of DECO.berg) o.push(dk(x, y, `<path d="M${x - 11} ${y + 7}L${x} ${y - 9}L${x + 11} ${y + 7}Z" fill="#7f9a78"/><path d="M${x - 3.5} ${y - 4}L${x} ${y - 9}L${x + 3.5} ${y - 4}l-1.7 1.4l-1.8-1.6l-1.8 1.6z" fill="#f3f5f2"/>`));
  if (compact) return o.join('');
  for (const [x, y] of DECO.moor) o.push(dk(x, y, `<path d="M${x - 6} ${y}h12M${x - 3} ${y}l-2-5M${x} ${y}v-6M${x + 3} ${y}l2-5" stroke="#9a7b62" stroke-width="1.3" stroke-linecap="round"/>`));
  for (const [x, y] of DECO.werk) o.push(dk(x, y, `<path d="M${x - 9} ${y + 6}v-8l5 3v-3l5 3v-3l4 2.5v-9h3v15z" fill="#8c7b70"/>`));
  for (const [x, y] of DECO.feld) o.push(dk(x, y, `<g opacity=".8"><rect x="${x - 9}" y="${y - 5}" width="18" height="10" rx="1.5" fill="#cfdc9a"/><path d="M${x - 9} ${y - 2}h18M${x - 9} ${y + 1}h18" stroke="#b1c178" stroke-width="1"/></g>`));
  for (const [x, y] of DECO.wald) o.push(dk(x, y, `<path d="M${x - 5} ${y + 4}L${x} ${y - 7}L${x + 5} ${y + 4}Z" fill="#6f9a62"/><path d="M${x + 1} ${y + 5}L${x + 6} ${y - 4}L${x + 11} ${y + 5}Z" fill="#5f8a55"/>`));
  for (const [x, y] of DECO.welle) o.push(dk(x, y, `<path d="M${x - 10} ${y}q5-4 10 0t10 0" fill="none" stroke="#e8f3fa" stroke-width="1.6" stroke-linecap="round" opacity=".8"/>`));
  return o.join('');
}

/** Firmen auf die Plätze ihrer Region verteilen (größte zuerst) */
export function placeFirms(firms) {
  const by = {}, out = [];
  for (const f of [...(firms ?? [])].sort((a, b) => (b.mcap ?? 0) - (a.mcap ?? 0) || String(a.sym).localeCompare(String(b.sym)))) {
    const k = REGIONS[f.region] ? f.region : 'wiborg';
    const i = (by[k] = (by[k] ?? -1) + 1), sl = SLOTS[k], p = sl[i % sl.length], ring = Math.floor(i / sl.length);
    out.push({ ...f, region: k, x: p[0] + ring * 7, y: p[1] + ring * 5 });
  }
  return out;
}
/** Farbe einer Region in einer Ebene */
function regionFill(data, layer, k) {
  if (layer === 'stimmung' && data.mood) return ramp(MOOD_RAMP, (data.mood[k] - 25) / 50);
  if (layer === 'wahl' && data.election) {
    const r = data.election.regions[k] ?? {}, top = Object.entries(r).sort((a, b) => b[1] - a[1]);
    const p = data.election.parties.find((x) => x.id === top[0]?.[0]);
    if (p) return mix(/^#[0-9a-f]{6}$/i.test(p.color) ? p.color : '#888888', '#ffffff', Math.max(0.15, 0.6 - ((top[0][1] - (top[1]?.[1] ?? 0)) * 3)));
  }
  if (layer === 'energie' && data.energy) { const e = data.energy.regions[k]?.energy ?? 1; return ramp(ENERGY_RAMP, ((e * (data.energy.index ?? 100)) / 100 - 0.88) / 0.24); }
  return mix(REGIONS[k].hue, '#fbf8ef', 0.62);
}

// ---------------------------------------------------------------- Ausschnitt (Zoom)
/** größte Vergrößerung der zoombaren Karte */
export const ZOOM_MAX = 4;
const clampN = (x, a, b) => Math.max(a, Math.min(b, x));
/** Ausschnitt {z, cx, cy} (Vergrößerung, Mitte in Kartenkoordinaten) so begrenzen, dass er in der Karte bleibt */
export function clampView(v) {
  const z = clampN(Number(v?.z) || 1, 1, ZOOM_MAX), hw = VIEW[0] / 2 / z, hh = VIEW[1] / 2 / z;
  const cx = Number.isFinite(v?.cx) ? v.cx : VIEW[0] / 2, cy = Number.isFinite(v?.cy) ? v.cy : VIEW[1] / 2;
  return { z, cx: clampN(cx, hw, VIEW[0] - hw), cy: clampN(cy, hh, VIEW[1] - hh) };
}
/** viewBox-Text eines Ausschnitts */
export function viewBoxOf(v) {
  const c = clampView(v), w = VIEW[0] / c.z, h = VIEW[1] / c.z;
  return [c.cx - w / 2, c.cy - h / 2, w, h].map((n) => Math.round(n * 100) / 100).join(' ');
}
/** Detailstufe einer Vergrößerung: 1 Grundkarte, 2 mehr Orte und Straßen, 3 auch Dörfer */
export const lodOf = (z) => (z >= 2.8 ? 3 : z >= 1.8 ? 2 : 1);
/** Klassen der Detailstufe am SVG */
export const lodCls = (z) => { const l = lodOf(z); return `${l >= 2 ? ' l2' : ''}${l >= 3 ? ' l3' : ''}`; };
/** Ausschnitt auf eine Region (Beschriftungspunkt) */
export const regionView = (k, z = 2) => (LABEL_AT[k] ? clampView({ z, cx: LABEL_AT[k][0], cy: LABEL_AT[k][1] }) : clampView(null));
/** Gruppe, die beim Zoomen gegen die Vergrößerung gehalten wird (Punkt x,y bleibt fest): CSS skaliert mit --iz */
const mk = (x, y) => `style="transform-origin:${x}px ${y}px"`;
/**
 * Straßennetz (roads.js) als wenige Pfade: erst die Ränder (dunkle Kontur), dann die Füllung, Autobahnen zuletzt (als
 * Brücken über den übrigen Straßen). Autobahn und Fernstraße auch auf kleinen Karten, Landstraßen ab Stufe 2, Wege ab 3.
 */
function roadsSvg(compact) {
  const p = roadPaths();
  if (compact) return `<g class="map-roads" aria-hidden="true"><path class="map-rd b0" d="${p.B}"/><path class="map-rd a0" d="${p.A}"/><path class="map-rd a1" d="${p.A}"/></g>`;
  return `<g class="map-roads" aria-hidden="true"><path class="map-rd w lod3" d="${p.W}"/><path class="map-rd l0 lod2" d="${p.L}"/><path class="map-rd b0" d="${p.B}"/>`
    + `<path class="map-rd l1 lod2" d="${p.L}"/><path class="map-rd b1" d="${p.B}"/><path class="map-rd a0" d="${p.A}"/><path class="map-rd a1" d="${p.A}"/></g>`;
}

/** ungefähre Ausdehnung eines Stadtnamens (Kartenkoordinaten bei Vergrößerung 1) */
function labelBox(c, side) {
  const w = c.name.length * (c.size === 3 ? 11.5 : 9.4), h = c.size === 3 ? 21 : 17, gap = c.size === 3 ? 12 : 8;
  if (side === 'left') return { x0: c.x - gap - w, x1: c.x - gap, y0: c.y - h + 5, y1: c.y + 5, x: c.x - gap, y: c.y + 4, anchor: 'end' };
  if (side === 'below') return { x0: c.x - w / 2, x1: c.x + w / 2, y0: c.y + 6, y1: c.y + 6 + h, x: c.x, y: c.y + 20, anchor: 'middle' };
  if (side === 'above') return { x0: c.x - w / 2, x1: c.x + w / 2, y0: c.y - 8 - h, y1: c.y - 8, x: c.x, y: c.y - 12, anchor: 'middle' };
  return { x0: c.x + gap, x1: c.x + gap + w, y0: c.y - h + 5, y1: c.y + 5, x: c.x + gap, y: c.y + 4, anchor: '' };
}
/**
 * Flächen, die Stadtnamen meiden: Regionsname (groß, gesperrt) und darunter der Wert der Ebene (Stimmung, Wahl, Wetter;
 * immer frei gehalten, damit die Namen beim Ebenenwechsel nicht springen).
 */
export function regionLabelZones() {
  return REGION_IDS.filter((k) => LABEL_AT[k]).map((k) => {
    const [x, y] = LABEL_AT[k], w = REGIONS[k].short.length * 15.5 + 6;
    return [{ k, x0: x - w / 2, x1: x + w / 2, y0: y - 18, y1: y + 5 }, { k, x0: x - 48, x1: x + 62, y0: y + 6, y1: y + 39 }];
  }).flat();
}
const SIDES = ['right', 'left', 'below', 'above'];
let LABELS = null;
/**
 * Lage der Stadtnamen (fest, ohne Zufall): größere Städte zuerst; je Name die erste Seite (rechts, links, darunter,
 * darüber), die keinen anderen Ort, keinen schon gesetzten Namen und keinen Regionsnamen samt Wert berührt. Passt
 * keine, die Seite mit der kleinsten Überdeckung (bei Gleichstand die frühere).
 */
export function cityLabels() {
  if (LABELS) return LABELS;
  LABELS = new Map();
  const PAD = 2;
  const hit = (b, c) => Math.abs(c.x - Math.max(b.x0, Math.min(b.x1, c.x))) < 7 && Math.abs(c.y - Math.max(b.y0, Math.min(b.y1, c.y))) < 7;
  const area = (b, o) => Math.max(0, Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0) + PAD) * Math.max(0, Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0) + PAD);
  const zones = regionLabelZones();
  const placed = [];
  for (const c of [...CITIES].sort((a, b) => b.size - a.size || a.x - b.x || (a.name < b.name ? -1 : 1))) {
    let best = null, bestCost = Infinity;
    for (const side of SIDES) {
      const b = labelBox(c, side);
      const cost = CITIES.filter((o) => o !== c && hit(b, o)).length * 1e6 + [...placed, ...zones].reduce((a, o) => a + area(b, o), 0);
      if (cost < bestCost) { best = b; bestCost = cost; }
      if (cost === 0) break;
    }
    placed.push(best);
    LABELS.set(c.name, best);
  }
  return LABELS;
}

/**
 * Karte als SVG. opts: {id, layer, compact, focus (Kürzel), sites ([Regionen]), sel (Region), title, view ({z, cx, cy})}.
 * Die große Karte ist zoombar (Klasse zoomable): Städte, Beschriftungen, Firmen und Werte stehen in Gruppen (mk), die
 * beim Zoomen gegen die Vergrößerung gehalten werden; Landstraßen, weitere Orte und Dörfer erscheinen erst ab Stufe 2 bzw. 3.
 */
/** Lager einer Spielerfirma (öffentlich, Lieferkette Stufe 2) für den Kartentitel */
const WH_LBL = { werk: 'Werkslager', lager: 'Lager', kuehl: 'Kühllager', halle: 'Halle', verteil: 'Verteilzentrum', hafen: 'Hafenlager' };
function whTxt(f) {
  const extra = (f.wh ?? []).filter((h) => h.kind !== 'werk');
  return extra.length ? `; ${extra.map((h) => `${WH_LBL[h.kind] ?? 'Lager'} ${REGIONS[h.region]?.label ?? h.region}`).join(', ')}` : '';
}
export function wiboMapSvg(data, opts = {}) {
  const d = data ?? {};
  const id = String(opts.id ?? 'map').replace(/[^\w-]/g, '');
  const layer = LAYERS[opts.layer] ? opts.layer : 'firmen';
  const compact = !!opts.compact;
  const sites = new Set(opts.sites ?? []);
  const sel = opts.sel ?? null;
  const placed = placeFirms(d.firms ?? []);
  const focus = opts.focus ? placed.find((f) => f.sym === opts.focus) : null;
  const view = compact ? clampView(null) : clampView(opts.view);
  const o = [], badge = {};
  o.push(`<defs><linearGradient id="${id}-sea" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="320"><stop offset="0" stop-color="#8fc0de"/><stop offset="1" stop-color="#b9dcef"/></linearGradient>`
    + `<filter id="${id}-sh" x="-5%" y="-5%" width="110%" height="115%"><feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#2d3b48" flood-opacity=".18"/></filter></defs>`);
  // Hintergrund über den Kartenrand hinaus (breitere Rahmen zeigen Nachbarland und Meer statt leerer Flächen)
  if (compact) o.push(`<rect width="${VIEW[0]}" height="${VIEW[1]}" fill="#ebe7da"/>`);
  else o.push(`<rect x="-3000" y="-3000" width="${VIEW[0] + 6000}" height="${VIEW[1] + 6000}" fill="#ebe7da"/><path d="M-3000 -3000H${VIEW[0] + 3000}V282H${VIEW[0]}V0H0V300H-3000Z" fill="url(#${id}-sea)"/>`);
  o.push(`<path d="${SEA_D}" fill="url(#${id}-sea)"/>`);
  for (const nd of NEIGHBOR_D) o.push(`<path class="map-nb" d="${nd}" fill="none" stroke="#b9b3a2" stroke-width="2" stroke-dasharray="7 6"/>`);
  if (!compact) o.push(`<text x="70" y="40" class="map-sea-t">Nordmeer</text><text x="40" y="740" class="map-nb-t">Nachbarland</text><text x="960" y="560" class="map-nb-t" text-anchor="end">Nachbarland</text>`);
  for (const isl of ISLANDS_D) o.push(`<path d="${isl}" fill="#d9e3c4" stroke="#fff" stroke-width="2"/>`);
  o.push(`<path d="${OUTLINE_D}" fill="#f4efe0" filter="url(#${id}-sh)"/>`);
  for (const k of REGION_IDS) {
    const lab = `${REGIONS[k].label}${layer === 'stimmung' && d.mood ? `, Stimmung ${d.mood[k]} (${moodWord(d.mood[k])})` : ''}${layer === 'firmen' ? `, ${placed.filter((f) => f.region === k).length} Firmensitze` : ''}`;
    const cls = `map-reg${sel === k ? ' sel' : ''}${sites.has(k) ? ' site' : ''}`;
    o.push(compact ? `<path class="${cls}" d="${REGION_D[k]}" fill="${sites.has(k) ? mix(REGIONS[k].hue, '#ffffff', 0.25) : regionFill(d, 'firmen', k)}"/>`
      : `<path class="${cls}" d="${REGION_D[k]}" fill="${regionFill(d, layer, k)}" data-act="mapReg" data-map="${id}" data-reg="${k}" tabindex="0" role="button" aria-pressed="${sel === k}" aria-label="${esc(lab)}"><title>${esc(REGIONS[k].label)}</title></path>`);
  }
  o.push(`<path class="map-coast" d="${COAST_D}" fill="none" stroke="#5f8fae" stroke-width="2.2" stroke-linejoin="round"/>`);
  o.push(`<path d="${RIVER_D}" fill="none" stroke="#79aed2" stroke-width="${compact ? 5 : 3.2}" stroke-linecap="round" stroke-linejoin="round"/><path d="${LAKE_D}" fill="#9dcbe6" stroke="#79aed2" stroke-width="1.5"/>`);
  o.push(`<g class="map-deco" aria-hidden="true">${decoSvg(compact)}</g>`);
  o.push(roadsSvg(compact));
  // Ebenen
  if (!compact && layer === 'firmen') {
    const max = Math.max(1, ...placed.map((f) => f.mcap ?? 0));
    for (const f of placed) {
      const r = 5 + 13 * Math.sqrt((f.mcap ?? 0) / max), c = SECTOR_HUE[f.sector] ?? '#6b7280';
      o.push(`<g class="map-firm mk${f.player ? ' pl' : ''}" ${mk(f.x, f.y)} ${firmAttr(f)}><title>${esc(`${f.name} (${SECTOR_NAME[f.sector] ?? f.sector}${f.mcap ? `, ${bn(f.mcap)}` : ''})${whTxt(f)}`)}</title>`
        + `<circle cx="${f.x}" cy="${f.y}" r="${r.toFixed(1)}" fill="${c}" fill-opacity=".85" stroke="#fff" stroke-width="${f.player ? 2.6 : 1.4}"/>${f.player ? `<circle cx="${f.x}" cy="${f.y}" r="${(r + 4).toFixed(1)}" fill="none" stroke="${c}" stroke-width="1.6" stroke-dasharray="3 2"/>` : ''}</g>`);
    }
  }
  if (!compact && layer === 'stimmung' && d.mood) {
    for (const k of REGION_IDS) {
      const [x, y] = LABEL_AT[k];
      let s = `<rect x="${x - 26}" y="${y + 8}" width="52" height="24" rx="12" fill="#fff" fill-opacity=".9" stroke="${ramp(MOOD_RAMP, (d.mood[k] - 25) / 50)}" stroke-width="2"/><text x="${x}" y="${y + 25}" class="map-val" text-anchor="middle">${d.mood[k]}</text>`;
      const pr = d.protests?.[k] ?? [];
      if (pr.length) s += `<g class="map-protest"><circle class="map-pulse" cx="${x + 40}" cy="${y + 20}" r="14" fill="#d65a4a" fill-opacity=".35"/><circle cx="${x + 40}" cy="${y + 20}" r="11" fill="#d65a4a"/><path d="M${x + 34} ${y + 17}h3l6-4v14l-6-4h-3z" fill="#fff"/><text x="${x + 54}" y="${y + 12}" class="map-badge">${pr.length}</text></g>`;
      badge[k] = s;
    }
  }
  if (!compact && layer === 'wahl' && d.election) {
    for (const k of REGION_IDS) {
      const [x, y] = LABEL_AT[k];
      const r = Object.entries(d.election.regions[k] ?? {}).sort((a, b) => b[1] - a[1]);
      let cx = x - 45;
      const bars = r.map(([p, v]) => { const party = d.election.parties.find((z) => z.id === p); const w = v * 90; const s = `<rect x="${cx.toFixed(1)}" y="${y + 10}" width="${w.toFixed(1)}" height="10" fill="${esc(party?.color ?? '#999')}"/>`; cx += w; return s; }).join('');
      const top = d.election.parties.find((z) => z.id === r[0]?.[0]);
      badge[k] = `<rect x="${x - 47}" y="${y + 8}" width="94" height="30" rx="4" fill="#fff" fill-opacity=".9"/>${bars}<text x="${x}" y="${y + 34}" class="map-val s" text-anchor="middle">${esc(top?.short ?? '')} ${pct(r[0]?.[1] ?? 0)}</text>`;
    }
  }
  if (!compact && layer === 'energie') {
    for (const [x, y] of [[300, 120], [340, 100], [650, 96]]) o.push(`<g aria-hidden="true" class="map-turb"><path d="M${x} ${y + 18}v-18" stroke="#fff" stroke-width="2"/><g class="map-rot" style="transform-origin:${x}px ${y}px">${[0, 120, 240].map((a) => `<path d="M${x} ${y}v-11" stroke="#fff" stroke-width="2" stroke-linecap="round" transform="rotate(${a} ${x} ${y})"/>`).join('')}</g></g>`);
    for (const k of REGION_IDS) {
      const [x, y] = LABEL_AT[k], w = d.weather?.[k];
      if (w) badge[k] = `<rect x="${x - 32}" y="${y + 6}" width="64" height="30" rx="15" fill="#fff" fill-opacity=".9"/>${wxGlyph(w.art, x - 14, y + 21, 0.85)}<text x="${x + 14}" y="${y + 26}" class="map-val s" text-anchor="middle">${w.temp}°</text>`;
    }
  }
  // Orte: Dörfer (erst beim Zoomen), Städte, darüber Regionsnamen samt Wert der Ebene
  if (!compact) {
    for (const v of DOERFER) {
      o.push(`<g class="map-city vil mk lod${v.lod}" ${mk(v.x, v.y)} aria-hidden="true"><circle cx="${v.x}" cy="${v.y}" r="2.6" fill="#5d6670" stroke="#fff" stroke-width="1.2"/><text x="${v.x + 6}" y="${v.y + 4}" class="map-ct vil">${esc(v.name)}</text></g>`);
    }
    for (const c of CITIES) {
      const cap = c.size === 3, lp = cityLabels().get(c.name);
      o.push(`<g class="map-city mk${c.size === 1 ? ' minor' : ''}" ${mk(c.x, c.y)} aria-hidden="true">${cap ? `<path d="M${c.x} ${c.y - 9}l2.6 5.6 6.1.6-4.6 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6-4.6-4.1 6.1-.6z" fill="#b8323b" stroke="#fff" stroke-width="1.4"/>` : `<circle cx="${c.x}" cy="${c.y}" r="${c.size === 2 ? 5 : 3.4}" fill="#3d4650" stroke="#fff" stroke-width="1.6"/>`}`
        + `<text x="${lp.x}" y="${lp.y}"${lp.anchor ? ` text-anchor="${lp.anchor}"` : ''} class="map-ct${cap ? ' cap' : ''}">${esc(c.name)}</text></g>`);
    }
    for (const k of REGION_IDS) {
      const [x, y] = LABEL_AT[k];
      o.push(`<g class="map-rg mk" ${mk(x, y)} aria-hidden="true">${badge[k] ?? ''}<text x="${x}" y="${y}" class="map-rl" text-anchor="middle">${esc(REGIONS[k].short.toUpperCase())}</text></g>`);
    }
  }
  if (focus || (compact && sites.size)) {
    const pins = focus ? [focus] : [];
    if (compact && !focus) for (const s of sites) pins.push({ x: LABEL_AT[s][0], y: LABEL_AT[s][1], sym: '' });
    for (const p of pins) o.push(`<g class="map-pin${compact ? '' : ' mk'}" ${compact ? '' : mk(p.x, p.y)} aria-hidden="true"><path d="M${p.x} ${p.y}c-9-14-16-20-16-30a16 16 0 0 1 32 0c0 10-7 16-16 30z" fill="#b8323b" stroke="#fff" stroke-width="3" transform="translate(0 -2)"/><circle cx="${p.x}" cy="${p.y - 32}" r="6" fill="#fff"/></g>`);
  }
  // Lieferkette Stufe 2 (kompakt): Warenströme als Linien zwischen den Regionen (Breite nach Anteil, Ausland zum Rand) und
  // Lager als kleine Quadrate neben dem Regionsnamen (Werk dunkel, weitere Lager hell)
  if (compact && Array.isArray(opts.flows) && opts.flows.length) {
    const MODE_DASH = { strasse: '', schiene: '10 5', schiff: '3 6', luft: '1 7' };
    for (const fl of opts.flows) {
      const a = LABEL_AT[fl.a];
      const b = fl.b ? LABEL_AT[fl.b] : [VIEW[0] - 30, VIEW[1] - 120];
      if (!a || !b || (fl.a === fl.b)) continue;
      const wd = Math.max(1.5, Math.min(9, 40 * (Number(fl.w) || 0)));
      const mx = (a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.12, my = (a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.12;
      o.push(`<path class="map-flow ${fl.leg === 'in' ? 'in' : 'out'}" d="M${a[0]} ${a[1]}Q${mx.toFixed(0)} ${my.toFixed(0)} ${b[0]} ${b[1]}" fill="none" stroke="${fl.leg === 'in' ? '#6b7f95' : '#b8323b'}" stroke-opacity=".7" stroke-width="${wd.toFixed(1)}" stroke-linecap="round"${MODE_DASH[fl.mode] ? ` stroke-dasharray="${MODE_DASH[fl.mode]}"` : ''}/>`);
    }
  }
  if (compact && Array.isArray(opts.wh) && opts.wh.length) {
    const seen = {};
    for (const h of opts.wh) {
      const at = LABEL_AT[h.region];
      if (!at) continue;
      const n = (seen[h.region] = (seen[h.region] ?? 0) + 1) - 1;
      const x = at[0] + 22 + n * 26, y = at[1] - 30;
      o.push(`<rect class="map-wh" x="${x}" y="${y}" width="20" height="20" rx="3" fill="${h.kind === 'werk' ? '#2d3b48' : '#fff'}" stroke="#2d3b48" stroke-width="3"/>`);
    }
  }
  const title = opts.title ?? (compact ? `Lage in Wiborien${sites.size ? `: ${[...sites].map((s) => REGIONS[s]?.label).filter(Boolean).join(', ')}` : ''}` : `Karte von Wiborien – ${LAYERS[layer]}`);
  return `<svg class="map-svg${compact ? ' compact' : ` zoomable${lodCls(view.z)}`}" viewBox="${compact ? `0 0 ${VIEW[0]} ${VIEW[1]}` : viewBoxOf(view)}"${compact ? '' : ` style="--iz:${Math.round(1000 / view.z) / 1000};--izd:${Math.round(1000 * view.z ** -0.65) / 1000}"`} role="${compact ? 'img' : 'group'}" aria-label="${esc(title)}" preserveAspectRatio="xMidYMid meet">${o.join('')}</svg>`;
}

/** Legende der Ebene: ov = kompakt in der Karte (unten links), foot = Erklärung klein unter der Karte */
function legendParts(d, layer) {
  if (layer === 'firmen') {
    const used = [...new Set((d.firms ?? []).map((f) => f.sector))].filter((s) => SECTOR_HUE[s]).sort((a, b) => (SECTOR_NAME[a] ?? a).localeCompare(SECTOR_NAME[b] ?? b, 'de'));
    return { ov: '<ul class="map-leg plain"><li><i class="sz"></i>Kreis: Börsenwert</li><li><i class="pl"></i>Spielerfirma</li></ul>',
      foot: `<ul class="map-leg plain">${used.map((s) => `<li><i style="background:${SECTOR_HUE[s]}"></i>${esc(SECTOR_NAME[s] ?? s)}</li>`).join('')}</ul><p>Kreisgröße nach Börsenwert (nicht notierte Firmen nach Eigenkapital), Farbe nach Branche.</p>` };
  }
  if (layer === 'stimmung') {
    return d.mood ? { ov: `<div class="map-scale" style="background:linear-gradient(90deg,${MOOD_RAMP.join(',')})"></div><p class="map-scale-l"><span>aufgebracht</span><span>gemischt</span><span>zufrieden</span></p>`,
      foot: '<p>Geschätzt aus der Stimmung der Gruppen und der Bevölkerung jeder Region. Rote Zeichen: Proteste und Streiks der letzten drei Wochen.</p>' }
      : { ov: '', foot: '<p>Die Stimmung der Bevölkerung ist in diesem Spiel ausgeschaltet.</p>' };
  }
  if (layer === 'wahl') {
    return d.election ? { ov: `<ul class="map-leg plain">${d.election.parties.filter((p) => (d.election.national[p.id] ?? 0) > 0).map((p) => `<li><i style="background:${esc(p.color)}"></i>${esc(p.short)} ${pct(d.election.national[p.id] ?? 0)}</li>`).join('')}</ul>`,
      foot: `<p>${d.election.source === 'wahl' ? 'Letzte Parlamentswahl' : 'Neueste Umfrage'} im Land; je Region geschätzt nach der Parteinähe der Bevölkerungsgruppen. Farbe: stärkste Partei, kräftiger bei klarem Vorsprung.</p>` }
      : { ov: '', foot: '<p>Noch kein Wahlergebnis.</p>' };
  }
  return { ov: `<div class="map-scale" style="background:linear-gradient(90deg,${ENERGY_RAMP.join(',')})"></div><p class="map-scale-l"><span>günstig</span><span>üblich</span><span>teuer</span></p>`,
    foot: `<p>Energiekosten der Region (wie bei Standorten) mal Energieindex des Landes (${int(d.energy?.index ?? 100)}). Wetter des Tages je Region.</p>` };
}
/** Zeichenerklärung des Straßennetzes (unter jeder Ebene) */
const ROAD_LEG = '<ul class="map-leg plain map-rdleg" aria-label="Straßen"><li><i class="rd a"></i>Autobahn</li><li><i class="rd b"></i>Fernstraße</li>'
  + '<li><i class="rd l"></i>Landstraße (beim Heranzoomen)</li><li><i class="rd w"></i>Weg</li></ul>';
/** Übersicht ohne Auswahl: Regionen mit dem Wert der Ebene, sortiert, mit Klick zur Region */
function rankHtml(d, id, layer) {
  const placed = placeFirms(d.firms ?? []);
  let head = 'Firmensitze je Region', asc = false;
  const rows = REGION_IDS.map((k) => {
    if (layer === 'stimmung' && d.mood) {
      const m = d.mood[k], pr = (d.protests?.[k] ?? []).length;
      head = 'Stimmung je Region';
      return { k, v: m, txt: String(m), sub: `${moodWord(m)}${pr ? ` · ${pr} ${pr === 1 ? 'Protest' : 'Proteste'}` : ''}`, c: ramp(MOOD_RAMP, (m - 25) / 50), hot: pr > 0 };
    }
    if (layer === 'wahl' && d.election) {
      const top = Object.entries(d.election.regions[k] ?? {}).sort((a, b) => b[1] - a[1]);
      const p = d.election.parties.find((z) => z.id === top[0]?.[0]);
      head = 'Stärkste Partei je Region';
      return { k, v: top[0]?.[1] ?? 0, txt: `${p?.short ?? '–'} ${pct(top[0]?.[1] ?? 0)}`, sub: top[1] ? `vor ${d.election.parties.find((z) => z.id === top[1][0])?.short ?? ''} ${pct(top[1][1])}` : '', c: p?.color ?? '#999999' };
    }
    if (layer === 'energie') {
      const e = d.energy?.regions?.[k], w = d.weather?.[k];
      const val = e ? Math.round((e.energy ?? 1) * (d.energy?.index ?? 100)) : 0;
      head = 'Energiepreis und Wetter'; asc = true;
      return { k, v: val, txt: e ? int(val) : '–', sub: w ? `${w.temp} °C, ${w.adj}` : '', c: regionFill(d, 'energie', k) };
    }
    const fs = placed.filter((f) => f.region === k);
    return { k, v: fs.length, txt: int(fs.length), sub: fs.length ? bn(fs.reduce((a, f) => a + (f.mcap ?? 0), 0)) : 'noch keine', c: REGIONS[k].hue };
  }).sort((a, b) => (asc ? a.v - b.v : b.v - a.v) || a.k.localeCompare(b.k));
  const max = Math.max(1e-9, ...rows.map((r) => r.v)), min = Math.min(...rows.map((r) => r.v));
  const w = (v) => (layer === 'energie' ? 25 + (75 * (v - min)) / Math.max(1e-9, max - min) : (100 * v) / max);
  return `<div class="map-rank" role="region" aria-label="${esc(head)}"><h3 class="map-rh">${esc(head)}</h3><ol class="plain map-rks">${rows.map((r) => `<li><button type="button" class="map-rk${r.hot ? ' hot' : ''}" data-act="mapReg" data-map="${id}" data-reg="${r.k}" aria-label="${esc(`${REGIONS[r.k].label}: ${r.txt}${r.sub ? `, ${r.sub}` : ''}`)}">`
    + `<i style="background:${esc(r.c)}"></i><span class="n">${esc(REGIONS[r.k].short)}</span><b class="v">${esc(r.txt)}</b><small>${esc(r.sub)}</small><span class="bar"><b style="width:${Math.max(4, Math.min(100, w(r.v))).toFixed(0)}%;background:${esc(r.c)}"></b></span></button></li>`).join('')}</ol>
    <p class="small muted map-hint">Region antippen für Firmen, Stimmung, Wahl und Wetter.</p></div>`;
}
/**
 * Detailtafel einer Region. photo: optional (k) → HTML des Ortsbilds oben in der Tafel (karte.js, Fotos vom Bildmodell);
 * ohne Foto bleibt die Tafel wie bisher
 */
function panelHtml(d, id, k, photo = null) {
  if (!k) return '';
  const R = REGIONS[k];
  const firms = placeFirms(d.firms ?? []).filter((f) => f.region === k);
  const w = d.weather?.[k], m = d.mood?.[k], pr = d.protests?.[k] ?? [];
  const votes = d.election ? Object.entries(d.election.regions[k] ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 4) : [];
  const kpis = [`<div class="map-k"><small>Firmensitze</small><b>${int(firms.length)}</b></div>`];
  if (Number.isFinite(m)) kpis.push(`<div class="map-k"><small>Stimmung</small><b>${m}</b><span>${moodWord(m)}</span></div>`);
  if (w) kpis.push(`<div class="map-k"><small>Wetter</small><b>${w.temp} °C</b><span>${esc(w.adj)}</span></div>`);
  const en = d.energy?.regions?.[k];
  if (en) kpis.push(`<div class="map-k"><small>Kosten · Energie</small><b>${int(en.cost * 100)} · ${int(en.energy * 100)}</b><span>${R.sub ? 'Fördergebiet' : 'Index 100 = Landesmittel'}</span></div>`);
  return `<div class="map-panel open" id="${id}-panel" role="region" aria-label="${esc(R.label)}">
    <div class="map-ph"><h3>${esc(R.label)}</h3><button type="button" class="btn ghost small map-x" data-act="mapReg" data-map="${id}" data-reg="" aria-label="Detailtafel schließen">×</button></div>
    ${typeof photo === 'function' ? photo(k) ?? '' : ''}
    <p class="small">${esc(R.econ)}. Orte: ${esc(ORTE[k].join(', '))}.</p>
    <div class="map-ks">${kpis.join('')}</div>
    ${pr.length ? `<h4 class="map-h4">Proteste und Streiks</h4><ul class="plain map-pr">${pr.slice(0, 3).map((p) => `<li class="small">${esc(p.title)}</li>`).join('')}</ul>` : ''}
    ${votes.length ? `<h4 class="map-h4">Wahl (geschätzt)</h4><ul class="plain map-votes">${votes.map(([p, v]) => { const party = d.election.parties.find((z) => z.id === p); return `<li><span>${esc(party?.short ?? p)}</span><i><b style="width:${Math.min(100, v * 200).toFixed(0)}%;background:${esc(party?.color ?? '#999')}"></b></i><span class="num">${pct(v)}</span></li>`; }).join('')}</ul>` : ''}
    ${firms.length ? `<h4 class="map-h4">Größte Firmensitze</h4><ul class="plain map-firms">${firms.slice(0, 8).map((f) => `<li><button type="button" class="map-fb" ${firmAttr(f)}><i style="background:${SECTOR_HUE[f.sector] ?? '#999'}"></i><span>${esc(f.name)}</span><small>${f.mcap ? bn(f.mcap) : ''}</small></button></li>`).join('')}</ul>${firms.length > 8 ? `<p class="small muted">und ${int(firms.length - 8)} weitere</p>` : ''}` : '<p class="small muted">Hier hat noch keine Firma ihren Sitz.</p>'}
  </div>`;
}

/** Knopf-Symbol „Zurücksetzen“ (Rahmen mit Ecken, ganze Karte) */
const WX_ICO = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path d="M5.5 13.5a3.5 3.5 0 0 1 .6-7 4.6 4.6 0 0 1 8.6 1.4 2.8 2.8 0 0 1-.2 5.6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M7 16l-1 2M11 16l-1 2M15 16l-1 2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const RESET_ICO = '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path d="M3 7V3h4M17 7V3h-4M3 13v4h4M17 13v4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="10" cy="10" r="2.4" fill="currentColor"/></svg>';
/**
 * Vollständige Karte mit Ebenen-Chips, Zoom-Knöpfen, Legende in der Karte und daneben (am Handy darunter) entweder
 * der Übersicht der Regionen oder der Detailtafel der gewählten Region (HTML-Text). Das Element wibo-karte bekommt
 * Zoom und Verschieben von mapzoom.js (ohne dieses Modul bleibt es eine normale, nicht zoombare Karte).
 * opts: {id, layers (Liste der Chips), focus, sites, view}; state: {layer, sel, wx (Wetterebene sichtbar, Standard an),
 * photo ((k) → HTML des Ortsbilds oben in der Detailtafel, optional)}.
 * Mit Wetterdaten liegt über dem SVG die Wetterebene (mapwx.js), ein Knopf „Wetter“ blendet sie ein und aus.
 */
export function wiboMapHtml(data, opts = {}, state = {}) {
  const d = data ?? {};
  const id = String(opts.id ?? 'map').replace(/[^\w-]/g, '');
  const layers = (opts.layers ?? Object.keys(LAYERS)).filter((l) => LAYERS[l]);
  const layer = layers.includes(state.layer) ? state.layer : layers[0];
  const sel = state.sel && REGIONS[state.sel] ? state.sel : null;
  const chips = layers.length > 1 ? `<div class="map-chips" role="group" aria-label="Ebenen der Karte">${layers.map((l) => `<button type="button" class="map-chip" data-act="mapLayer" data-map="${id}" data-layer="${l}" aria-pressed="${l === layer}">${esc(LAYERS[l])}</button>`).join('')}</div>` : '';
  const leg = legendParts(d, layer);
  const ctl = '<div class="map-ctl" role="group" aria-label="Zoom der Karte"><button type="button" class="map-zb" data-zoom="in" aria-label="Karte vergrößern" title="Vergrößern (Plus)">+</button>'
    + `<button type="button" class="map-zb" data-zoom="out" aria-label="Karte verkleinern" title="Verkleinern (Minus)">−</button><button type="button" class="map-zb" data-zoom="reset" aria-label="Ansicht zurücksetzen" title="Ganze Karte (0)">${RESET_ICO}</button></div>`;
  const wxl = mapWxHtml(d, { id }), wxOn = state.wx !== false;
  const wxb = wxl ? `<button type="button" class="map-wxb" data-act="mapWx" aria-pressed="${wxOn}" title="Wetterebene ein- oder ausblenden">${WX_ICO}<span>Wetter</span></button>` : '';
  const frame = `<wibo-karte class="map-frame${wxl && !wxOn ? ' wx-off' : ''}" data-map="${id}" tabindex="0" role="group" aria-roledescription="Karte" aria-label="Karte von Wiborien: Plus und Minus zoomen, Pfeiltasten verschieben, 0 zeigt die ganze Karte">`
    + `${wiboMapSvg(d, { id, layer, sel, focus: opts.focus, sites: opts.sites, view: opts.view })}${wxl}${leg.ov ? `<div class="map-legend" aria-hidden="true">${leg.ov}</div>` : ''}${wxb}${ctl}`
    + '<div class="map-tip" aria-hidden="true">Strg + Mausrad zum Zoomen</div><span class="sr" aria-live="polite" data-zoom-live></span></wibo-karte>';
  return `<div class="map-wrap${sel ? ' has-sel' : ''}" id="${id}" data-layer="${layer}"><div class="map-grid"><div class="map-main">${chips}${frame}</div>`
    + `<div class="map-side">${sel ? panelHtml(d, id, sel, state.photo) : rankHtml(d, id, layer)}</div></div><div class="map-foot small muted">${leg.foot}${ROAD_LEG}</div></div>`;
}
/** Karte in ein Element setzen (ohne eigene Zustandsverwaltung) */
export function wiboMap(el, data, opts = {}) {
  if (!el) return;
  el.innerHTML = opts.compact ? wiboMapSvg(data, opts) : wiboMapHtml(data, opts, { layer: opts.layer, sel: opts.sel });
}
