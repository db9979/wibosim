// Fotos vom Bildmodell für den Infomonitor: JPEG → Ausschnitt → Zielgröße (Flächenmittel, farbig) → dither.js. Reine
// Rechenfunktionen, laufen im Kindprozess der Szenenbilder (scenejob.js) – das Entpacken kostet Rechenzeit und Speicher.
import { createRequire } from 'node:module';
import { ditherScene, pack } from './dither.js';

const require = createRequire(import.meta.url);
let jpegLib = null;

/**
 * Tonwerte für Fotos: weniger Schärfung, Klarheit und Farbkanten als bei Zeichnungen (Fotos haben Struktur in jeder Fläche,
 * sonst rauscht das Raster), dafür etwas heller – vier Graustufen lassen dunkle Innenräume sonst zulaufen.
 */
export const PHOTO_TONE = Object.freeze({ gray: Object.freeze({ mid: 0.58, sharp: 0.55, clarity: 0.3, chroma: 0.25, snap: 0.3 }), bw: Object.freeze({ mid: 0.6, s: 0.35, sharp: 0.9, chroma: 0.25 }) });

/** Ausschnitt im Seitenverhältnis w : h (größtmöglich); pos 0 = oben bzw. links … 1, sonst mittig → [x, y, Breite, Höhe] */
export function cropBox(sw, sh, w, h, pos = 0.5) {
  let cw = sw, ch = Math.round((sw * h) / w);
  if (ch > sh) { ch = sh; cw = Math.round((sh * w) / h); }
  return [Math.round((sw - cw) / 2), Math.round((sh - ch) * pos), Math.max(1, cw), Math.max(1, ch)];
}
/** Farbbild (RGBA) auf w × h: jedes Zielpixel ist das Mittel seiner Quellpixel */
export function shrinkRgba(px, sw, sh, w, h, pos = 0.5) {
  const [ox, oy, cw, ch] = cropBox(sw, sh, w, h, pos);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const y0 = oy + Math.floor((y * ch) / h), y1 = Math.max(y0 + 1, oy + Math.floor(((y + 1) * ch) / h));
    for (let x = 0; x < w; x++) {
      const x0 = ox + Math.floor((x * cw) / w), x1 = Math.max(x0 + 1, ox + Math.floor(((x + 1) * cw) / w));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { const o = (yy * sw + xx) * 4; r += px[o]; g += px[o + 1]; b += px[o + 2]; n++; }
      const i = (y * w + x) * 4;
      out[i] = r / n; out[i + 1] = g / n; out[i + 2] = b / n; out[i + 3] = 255;
    }
  }
  return out;
}
/** Auftrag: Bilddatei → Stufen (2 Bit gepackt) */
export function runPhoto({ src, w, h, mode, pos }) {
  jpegLib ??= require('jpeg-js');
  const img = jpegLib.decode(src, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 24, maxMemoryUsageInMB: 256 });
  return pack(ditherScene(shrinkRgba(img.data, img.width, img.height, w, h, pos), w, h, mode, { tone: PHOTO_TONE[mode === 'bw' ? 'bw' : 'gray'] }), w, h);
}
