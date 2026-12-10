// Flächen in Kursbildern und Depotlinien des Infomonitors (Seiten Kurse, Großanzeige, Merkliste, Wochenrückblick,
// Tagesfazit/Nachtbild): die Fläche unter der Kurslinie hell, die Abendhandels-Zone (rechts der Schluss-Marke) hinterlegt.
//
// Modus je Bild (Seitenmodell data.shade, gesetzt in pages.js withNotes):
//   'raster' – Schwarzweißbild (Format bw, Vorschau): feines Punktraster aus einzelnen schwarzen Pixeln, das die
//              1-Bit-Quantisierung übersteht. Unter der Linie 1 Pixel je 8 (4 × 4, diagonal versetzt), die Abendzone ruhiger
//              mit 1 Pixel je 18 (6 × 6) – beide auf dem festen Seitenraster (patternUnits userSpaceOnUse), also bei gleichem
//              Modell Pixel für Pixel gleich (Bildhash und ETag bleiben stabil). Ein weißer Saum unter der Linie hält das
//              Raster 2 Pixel von ihr fern, damit sie scharf bleibt.
//   'gray'   – das Gerät zeigt Graustufen (Format planes/gray2): echtes Hellgrau (#aaa) statt Raster.
//   null     – aus (Anzeige › „Flächen hinterlegen“ abgeschaltet).
import { LEVELS } from './render.js';

const [, , L, WH] = LEVELS;
export const AREA_ID = 'ek-raster';
export const ZONE_ID = 'ek-zone';
export const SHADE_MODES = ['raster', 'gray'];

/** Muster für den Rastermodus (einmal je Kursbild; gleiche IDs zeichnen gleich) */
export function shadeDefs(mode) {
  if (mode !== 'raster') return '';
  return `<defs><pattern id="${AREA_ID}" width="4" height="4" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="1" height="1" fill="#000"/><rect x="2" y="2" width="1" height="1" fill="#000"/></pattern>`
    + `<pattern id="${ZONE_ID}" width="6" height="6" patternUnits="userSpaceOnUse"><rect x="1" y="1" width="1" height="1" fill="#000"/><rect x="4" y="4" width="1" height="1" fill="#000"/></pattern></defs>`;
}
/** Füllung der Fläche unter der Linie bzw. der Abendzone ('' = keine) */
export const areaFill = (mode) => (mode === 'gray' ? L : mode === 'raster' ? `url(#${AREA_ID})` : '');
export const zoneFill = (mode) => (mode === 'gray' ? L : mode === 'raster' ? `url(#${ZONE_ID})` : '');
/** Fläche unter einem Linienzug (pts = „x,y“-Paare) bis zur Grundlinie baseY */
export function areaPath(pts, baseY, mode) {
  const f = areaFill(mode);
  if (!f || pts.length < 2) return '';
  const x0 = pts[0].split(',')[0], x1 = pts.at(-1).split(',')[0];
  return `<path d="M${x0} ${baseY} L${pts.join(' L')} L${x1} ${baseY} Z" fill="${f}"/>`;
}
/** weißer Saum unter der Linie (nur im Rastermodus), damit das Raster die Linie nicht berührt */
export function halo(pts, lw, mode) {
  if (mode !== 'raster' || pts.length < 2) return '';
  return `<polyline points="${pts.join(' ')}" fill="none" stroke="${WH}" stroke-width="${lw + 4}" stroke-linejoin="round" stroke-linecap="round"/>`;
}
/** Modus aus einem Seitenmodell (ältere Modelle ohne shade: Einstellung fill, Vorgabe Raster) */
export const shadeOf = (d, def = 'raster') => (d && d.shade !== undefined ? d.shade : d?.fill === false ? null : def);
