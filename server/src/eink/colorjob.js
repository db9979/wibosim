// Farbige Szenenbilder für Papier-Ausgaben (reMarkable, remarkable/pdf.js): RGBA aus resvg → Druck-Entwicklung → JPEG.
// Läuft im Zeichner-Kindprozess (scenejob.js, Modus 'jpeg'), nie im Spielserver.
//
// Farb-E-Ink (reMarkable Paper Pro und Paper Pro Move) zeigt Farben deutlich blasser und dunkler als ein Bildschirm, das
// Graustufen-Gerät reMarkable 2 macht daraus Grau. Darum, abgestimmt an Vorschaubildern:
//   - Schwarz- und Weißpunkt aus dem Histogramm (0,5 % / 99,5 %), Mitten leicht angehoben (E-Ink wirkt dunkler),
//   - sanfte S-Kurve für Kontrast in den Mitten,
//   - Sättigung etwas kräftiger (auf dem Gerät bleibt davon eine natürliche Farbe),
//   - leichtes Unscharf maskieren, damit Umrisse von Menschen und Fenstern beim Verkleinern auf dem Gerät halten.
// Kodierung: Baseline-JPEG (jpeg-js), Qualität je nach Bildgröße – die ganze Ausgabe soll unter 3 MB bleiben.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let jpeg = null;

/** Stellschrauben (Tests und Abstimmung) */
export const PRINT = Object.freeze({ lo: 0.005, hi: 0.995, lift: 0.06, s: 0.18, sat: 1.18, sharp: 0.45 });

/** RGBA → RGBA (neu), entwickelt für Farb-E-Ink */
export function printTone(rgba, w, h, o = {}) {
  const t = { ...PRINT, ...o };
  const n = w * h;
  const Y = new Float32Array(n);
  const hist = new Uint32Array(256);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = rgba[j + 3] / 255;
    // Transparenz auf Weiß
    const r = rgba[j] * a + 255 * (1 - a), g = rgba[j + 1] * a + 255 * (1 - a), b = rgba[j + 2] * a + 255 * (1 - a);
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    Y[i] = y;
    hist[Math.max(0, Math.min(255, Math.round(y)))]++;
  }
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= n * t.lo) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= n * (1 - t.hi)) { hi = v; break; } }
  lo = Math.min(lo, 60); hi = Math.max(hi, 190);
  const span = Math.max(1, hi - lo);
  // Tonkurve auf die Helligkeit: strecken, Mitten anheben, S-Kurve
  const lut = new Float32Array(256);
  for (let v = 0; v < 256; v++) {
    let x = Math.max(0, Math.min(1, (v - lo) / span));
    x = x + t.lift * x * (1 - x) * 2;
    x = x + t.s * x * (1 - x) * (2 * x - 1) * 2;
    lut[v] = Math.max(0, Math.min(1, x)) * 255;
  }
  // Unscharf maskieren auf der Helligkeit (3 × 3)
  const out = new Uint8ClampedArray(n * 4);
  for (let yy = 0; yy < h; yy++) {
    for (let xx = 0; xx < w; xx++) {
      const i = yy * w + xx, j = i * 4;
      const a = rgba[j + 3] / 255;
      const r0 = rgba[j] * a + 255 * (1 - a), g0 = rgba[j + 1] * a + 255 * (1 - a), b0 = rgba[j + 2] * a + 255 * (1 - a);
      const y0 = Y[i];
      let s = 0, k = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const y1 = Math.max(0, Math.min(h - 1, yy + dy));
        for (let dx = -1; dx <= 1; dx++) { s += Y[y1 * w + Math.max(0, Math.min(w - 1, xx + dx))]; k++; }
      }
      const ySharp = y0 + t.sharp * (y0 - s / k);
      const yNew = lut[Math.max(0, Math.min(255, Math.round(ySharp)))];
      // Farbe: Verhältnis zur alten Helligkeit beibehalten, Sättigung um die neue Helligkeit verstärken
      const f = y0 > 1 ? yNew / y0 : 1;
      let r = r0 * f, g = g0 * f, b = b0 * f;
      const yl = 0.299 * r + 0.587 * g + 0.114 * b;
      r = yl + (r - yl) * t.sat; g = yl + (g - yl) * t.sat; b = yl + (b - yl) * t.sat;
      out[j] = r; out[j + 1] = g; out[j + 2] = b; out[j + 3] = 255;
    }
  }
  return out;
}

/** JPEG-Qualität nach Pixelzahl: große Bilder stärker komprimiert */
export const qualityFor = (w, h) => (w * h > 900_000 ? 74 : w * h > 400_000 ? 78 : 82);

/** RGBA (resvg) → JPEG-Puffer */
export function colorJpeg(rgba, w, h, quality = qualityFor(w, h)) {
  jpeg ??= require('jpeg-js');
  const data = printTone(rgba, w, h);
  const r = jpeg.encode({ data: Buffer.from(data.buffer, data.byteOffset, data.byteLength), width: w, height: h }, Math.max(40, Math.min(92, Math.round(quality))));
  return Buffer.from(r.data);
}
