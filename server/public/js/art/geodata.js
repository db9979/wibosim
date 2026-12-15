// Geografie von Wiborien (gemeinsam für Server und Browser, ohne DOM): die sechs Regionen des Spiels mit Namen wie in
// firmrules.js (REGIONS, Standorte der Spielerfirmen) und offtext lokal.js (Orte, Klima), dazu die Bevölkerungsmischung
// je Region (Anteile der Gruppen aus population.js) und die feste Zuordnung eines Firmensitzes zu einer Region.
// Alles frei erfunden. Pfaddaten der Karte: geopaths.js (erzeugt von scripts/geogen.mjs); Firmensitze: places.js.
import { regionOfSitz } from './places.js';

/** Regionen: label wie firmrules.js, kurz für die Karte, dat (Ortsangabe), klima, Wirtschaft, Bevölkerungsmischung */
export const REGIONS = {
  wiborg: { label: 'Hauptstadtregion Wiborg', short: 'Hauptstadtregion', dat: 'in der Hauptstadtregion', klima: 'mitte', econ: 'Regierung, Banken, Medien und Technologie',
    mix: { arbeit: 0.36, rente: 0.2, unter: 0.16, jung: 0.24, land: 0.04 }, hue: '#d9b65c' },
  nordhafen: { label: 'Nordhafen (Küste)', short: 'Nordhafen', dat: 'an der Küste um Nordhafen', klima: 'kueste', econ: 'Hafen, Werften, Logistik und Windkraft vor der Küste',
    mix: { arbeit: 0.48, rente: 0.26, unter: 0.08, jung: 0.1, land: 0.08 }, hue: '#5fa59a' },
  talheim: { label: 'Talheimer Mittelland', short: 'Talheim', dat: 'im Talheimer Mittelland', klima: 'mitte', econ: 'Mittelstand, Lebensmittel, Gesundheit und Obstbau am See',
    mix: { arbeit: 0.3, rente: 0.32, unter: 0.12, jung: 0.08, land: 0.18 }, hue: '#93b45a' },
  kesselbach: { label: 'Kesselbacher Industriegürtel', short: 'Kesselbach', dat: 'im Kesselbacher Industriegürtel', klima: 'mitte', econ: 'Stahl, Chemie, Maschinen- und Fahrzeugbau',
    mix: { arbeit: 0.58, rente: 0.2, unter: 0.08, jung: 0.08, land: 0.06 }, hue: '#a8826a' },
  oberwald: { label: 'Oberwälder Bergland', short: 'Oberwald', dat: 'im Oberwälder Bergland', klima: 'berg', econ: 'Wasserkraft, Holz, Tourismus und Feinmechanik', sub: true,
    mix: { arbeit: 0.3, rente: 0.3, unter: 0.1, jung: 0.06, land: 0.24 }, hue: '#5f8f58' },
  rotenmoor: { label: 'Rotenmoor-Ebene', short: 'Rotenmoor', dat: 'in der Rotenmoor-Ebene', klima: 'ebene', econ: 'Landwirtschaft, Solarparks, Speicher und Biogas', sub: true,
    mix: { arbeit: 0.32, rente: 0.26, unter: 0.07, jung: 0.07, land: 0.28 }, hue: '#b8705a' },
};
export const REGION_IDS = Object.keys(REGIONS);
/** Orte je Region (wie offtext lokal.js REGIONEN.orte) */
export const ORTE = {
  wiborg: ['Wiborg', 'Fernstedt', 'Uferstedt', 'Lindenhall', 'Westerkamp'],
  nordhafen: ['Nordhafen', 'Möwenhafen', 'Marschhaven', 'Salzkoog', 'Neustrand'],
  talheim: ['Talheim', 'Schilfwangen am See', 'Brückstedt', 'Eschenried', 'Silberau', 'Weidenau am Fluss'],
  kesselbach: ['Kesselbach', 'Kieselbach', 'Steinachen', 'Glockenstein', 'Mühlhagen'],
  oberwald: ['Oberwald', 'Bergwiesen', 'Tannwiesen', 'Falkenroda', 'Sankt Algis'],
  rotenmoor: ['Rotenmoor', 'Altmoor', 'Torfstedt', 'Borkenfeld', 'Sandhorst'],
};
/**
 * Kleinere Orte für die gezoomte Karte (Lage in Kartenkoordinaten wie geopaths.js, jeweils in ihrer Region): lod 2 =
 * sichtbar ab etwa doppelter Vergrößerung (übrige Orte der Offline-Texte), lod 3 = erst ab etwa dreifacher (Dörfer, frei
 * erfunden und nur auf der Karte).
 */
export const DOERFER = [
  { name: 'Uferstedt', region: 'wiborg', x: 618, y: 353, lod: 2 },
  { name: 'Westerkamp', region: 'wiborg', x: 423, y: 458, lod: 2 },
  { name: 'Kanzlerhain', region: 'wiborg', x: 543, y: 354, lod: 3 },
  { name: 'Parkweiler', region: 'wiborg', x: 578, y: 393, lod: 3 },
  { name: 'Salzkoog', region: 'nordhafen', x: 598, y: 189, lod: 2 },
  { name: 'Neustrand', region: 'nordhafen', x: 394, y: 273, lod: 2 },
  { name: 'Dünenbüll', region: 'nordhafen', x: 657, y: 172, lod: 3 },
  { name: 'Krabbensiel', region: 'nordhafen', x: 622, y: 245, lod: 3 },
  { name: 'Eschenried', region: 'talheim', x: 384, y: 543, lod: 2 },
  { name: 'Silberau', region: 'talheim', x: 479, y: 722, lod: 2 },
  { name: 'Weidenau am Fluss', region: 'talheim', x: 597, y: 704, lod: 2 },
  { name: 'Kirschenwang', region: 'talheim', x: 490, y: 577, lod: 3 },
  { name: 'Obstwiesen', region: 'talheim', x: 329, y: 580, lod: 3 },
  { name: 'Kieselbach', region: 'kesselbach', x: 341, y: 352, lod: 2 },
  { name: 'Mühlhagen', region: 'kesselbach', x: 254, y: 293, lod: 2 },
  { name: 'Schlackenrode', region: 'kesselbach', x: 206, y: 581, lod: 3 },
  { name: 'Hüttenwalde', region: 'kesselbach', x: 300, y: 219, lod: 3 },
  { name: 'Bergwiesen', region: 'oberwald', x: 669, y: 520, lod: 2 },
  { name: 'Tannwiesen', region: 'oberwald', x: 590, y: 581, lod: 2 },
  { name: 'Gamskar', region: 'oberwald', x: 744, y: 487, lod: 3 },
  { name: 'Hochtannen', region: 'oberwald', x: 928, y: 543, lod: 3 },
  { name: 'Altmoor', region: 'rotenmoor', x: 772, y: 163, lod: 2 },
  { name: 'Borkenfeld', region: 'rotenmoor', x: 704, y: 399, lod: 2 },
  { name: 'Wollgrasweiler', region: 'rotenmoor', x: 905, y: 324, lod: 3 },
  { name: 'Moorlichten', region: 'rotenmoor', x: 788, y: 419, lod: 3 },
];
/** Branchen, die eine Region anzieht (nur Rückfall, wenn ein Sitz keinen Ort in Wiborien nennt) */
const PULL = {
  wiborg: ['banks', 'tech', 'media', 'telecom', 'realestate'], nordhafen: ['logistics', 'energy', 'defense'],
  talheim: ['consumer', 'health', 'pharma'], kesselbach: ['industry', 'materials', 'auto'],
  oberwald: ['utilities', 'energy', 'health'], rotenmoor: ['energy', 'consumer', 'utilities'],
};

/** FNV-1a über einen Text (stabil, für Zuordnungen und Startwerte) */
export function hashStr(s) {
  let h = 0x811c9dc5;
  for (const ch of String(s ?? '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
/** Region eines Firmenlabels aus firmrules.js („Rotenmoor-Ebene“) oder einer Regions-ID */
export function regionOfLabel(x) {
  const s = String(x ?? '');
  if (Object.hasOwn(REGIONS, s)) return s;
  return REGION_IDS.find((k) => REGIONS[k].label === s) ?? null;
}
/**
 * Region eines Firmensitzes: Ort in Wiborien (ORTE) oder Firmensitz aus places.js → seine Region; sonst fest aus dem
 * Namen des Sitzes (gleicher Sitz, gleiche Region), leicht gewichtet nach der Branche, die die Regionen anziehen.
 */
export function regionOfHq(hq, sector = '') {
  const s = String(hq ?? '').trim();
  for (const k of REGION_IDS) if (ORTE[k].includes(s)) return k;
  const sitz = regionOfSitz(s);
  if (sitz) return sitz;
  const w = REGION_IDS.map((k) => (PULL[k].includes(sector) ? 2.2 : 1));
  const sum = w.reduce((a, b) => a + b, 0);
  let x = ((hashStr(s || sector || 'Wiborien') % 10007) / 10007) * sum;
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x < 0) return REGION_IDS[i]; }
  return REGION_IDS[0];
}
/** Gruppenstimmung (0–100 je Gruppe) → geschätzte Stimmung je Region; Unterschiede verstärkt, damit sie sichtbar werden */
export function regionMood(groups) {
  const by = Object.fromEntries((groups ?? []).map((g) => [g.id, g.mood]));
  const nat = (groups ?? []).reduce((a, g) => a + (g.mood ?? 50) * (g.share ?? 0), 0) / Math.max(1e-9, (groups ?? []).reduce((a, g) => a + (g.share ?? 0), 0)) || 50;
  const out = {};
  for (const k of REGION_IDS) {
    const m = REGIONS[k].mix;
    let s = 0, w = 0;
    for (const [g, x] of Object.entries(m)) if (Number.isFinite(by[g])) { s += by[g] * x; w += x; }
    const raw = w ? s / w : nat;
    out[k] = Math.max(0, Math.min(100, Math.round(nat + 2 * (raw - nat))));
  }
  return out;
}
/**
 * Wahlergebnis je Region aus dem Landesergebnis (shares: Partei → Anteil) und der Parteinähe der Gruppen
 * (aff: Gruppe → {Partei: Gewicht}): Parteien legen dort zu, wo ihre Gruppen stark sind. Summe je Region wie im Land.
 */
export function regionVotes(shares, aff) {
  const nat = {}, out = {};
  const groupsNat = { arbeit: 0.42, rente: 0.24, unter: 0.1, jung: 0.12, land: 0.12 };
  const lean = (mix, p) => Object.entries(mix).reduce((a, [g, x]) => a + x * (aff?.[g]?.[p] ?? 0), 0);
  for (const p of Object.keys(shares ?? {})) nat[p] = lean(groupsNat, p);
  const total = Object.values(shares ?? {}).reduce((a, v) => a + Math.max(0, v), 0);   // Rest = Sonstige
  for (const k of REGION_IDS) {
    const r = {};
    let sum = 0;
    for (const [p, v] of Object.entries(shares ?? {})) {
      const f = nat[p] > 0 ? (0.25 + lean(REGIONS[k].mix, p)) / (0.25 + nat[p]) : 1;
      r[p] = Math.max(0, v) * f; sum += r[p];
    }
    for (const p of Object.keys(r)) r[p] = sum > 0 ? Math.round((r[p] / sum) * total * 1000) / 1000 : 0;
    out[k] = r;
  }
  return out;
}
