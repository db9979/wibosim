// E-Ink-Bild: SVG (eink/pages.js) → Rasterbild (resvg, mitgelieferte Inter-Schrift) → 4 Graustufen → Ausgabeformate.
//
// Graustufen: 0 = Schwarz, 1 = Dunkelgrau, 2 = Hellgrau, 3 = Weiß. Quantisiert wird ohne Dithering nach dem nächsten
// Grauwert (Text bleibt scharf; die Kantenglättung der Schrift wird zu einer schmalen grauen Kante).
//
// Formate (Bitreihenfolge siehe docs/INFOMONITOR.md):
//   gray2  gepackter 2-Bit-Puffer, Hochformat 528 × 792, Zeile für Zeile von oben, 132 Byte je Zeile, je Byte 4 Pixel,
//          das erste (linke) Pixel in Bit 7–6 („MSB zuerst“) – 104.544 Byte. Identisch mit den Bilddaten eines PNG mit
//          2 Bit Graustufen (ohne die Filter-Bytes).
//   planes zwei 1-Bit-Ebenen in Panel-Ausrichtung (Querformat 792 × 528 nach Drehung, 99 Byte je Zeile): erst die Ebene
//          mit dem hohen Bit jedes Grauwerts, dann die mit dem niedrigen – je 52.272 Byte, zusammen 104.544. So kann das
//          Gerät beide Ebenen ohne Bildpuffer direkt an den Panel-Controller streamen (DTM1/DTM2).
//   bw     nur die hohe Ebene (Schwarzweiß-Rückfall: Hellgrau → Weiß, Dunkelgrau → Schwarz), 52.272 Byte.
//   png    Vorschau für den Browser (PNG, 2 Bit Graustufen).
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fontFiles, foldGlyphs } from './fontmetrics.js';

const require = createRequire(import.meta.url);
let Resvg = null;
function resvg() {
  if (!Resvg) ({ Resvg } = require('@resvg/resvg-js'));
  return Resvg;
}

export const W = 528, H = 792;
export const ROW = W / 4;                      // 132 Byte je Zeile (2 Bit/Pixel)
export const FRAME_BYTES = ROW * H;            // 104.544
export const PLANE_BYTES = (H / 8) * W;        // 52.272 (Querformat: 792 Pixel = 99 Byte je Zeile, 528 Zeilen)
export const LEVELS = ['#000000', '#555555', '#aaaaaa', '#ffffff'];
export const ROTATIONS = ['cw', 'ccw', 'none'];

/** SVG → Grauwerte 0..3 je Pixel (Uint8Array W*H) */
export function rasterize(svg) {
  const R = resvg();
  const img = new R(foldGlyphs(svg), {
    fitTo: { mode: 'original' }, background: '#ffffff', shapeRendering: 2, textRendering: 1,
    font: { fontFiles: fontFiles(), loadSystemFonts: false, defaultFontFamily: 'Inter', sansSerifFamily: 'Inter' },
  }).render();
  if (img.width !== W || img.height !== H) throw new Error(`E-Ink-Bild hat die falsche Größe (${img.width}×${img.height})`);
  const px = img.pixels;
  const out = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    const a = px[j + 3] / 255;
    const l = (0.299 * px[j] + 0.587 * px[j + 1] + 0.114 * px[j + 2]) * a + 255 * (1 - a);
    out[i] = l < 43 ? 0 : l < 128 ? 1 : l < 213 ? 2 : 3;
  }
  return out;
}

/** Grauwerte → gepackter 2-Bit-Puffer (Hochformat, MSB zuerst) */
export function pack2(levels) {
  const out = Buffer.alloc(FRAME_BYTES);
  for (let y = 0; y < H; y++) {
    for (let bx = 0; bx < ROW; bx++) {
      const i = y * W + bx * 4;
      out[y * ROW + bx] = (levels[i] << 6) | (levels[i + 1] << 4) | (levels[i + 2] << 2) | levels[i + 3];
    }
  }
  return out;
}

/** gepackter 2-Bit-Puffer → Grauwerte (für Tests und die Vorschau aus dem Zwischenspeicher) */
export function unpack2(buf) {
  const out = new Uint8Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = (buf[i >> 2] >> (6 - 2 * (i & 3))) & 3;
  return out;
}

/**
 * Zwei 1-Bit-Ebenen in Panel-Ausrichtung. rot: 'cw' = Hochformat um 90° im Uhrzeigersinn gedreht (Panel 792 breit,
 * 528 hoch), 'ccw' = gegen den Uhrzeigersinn, 'none' = Hochformat (528 breit, 792 hoch). Bit = 1 bedeutet „Bit des
 * Grauwerts gesetzt“, also Weiß in beiden Ebenen.
 */
export function planes(levels, rot = 'cw') {
  const pw = rot === 'none' ? W : H, ph = rot === 'none' ? H : W;
  const stride = pw / 8;
  const hi = Buffer.alloc(stride * ph), lo = Buffer.alloc(stride * ph);
  for (let Y = 0; Y < ph; Y++) {
    for (let X = 0; X < pw; X++) {
      let x, y;
      if (rot === 'cw') { x = Y; y = H - 1 - X; } else if (rot === 'ccw') { x = W - 1 - Y; y = X; } else { x = X; y = Y; }
      const v = levels[y * W + x];
      const o = Y * stride + (X >> 3), bit = 0x80 >> (X & 7);
      if (v & 2) hi[o] |= bit;
      if (v & 1) lo[o] |= bit;
    }
  }
  return { hi, lo };
}

// ---------------------------------------------------------------- PNG (2 Bit Graustufen)
const crcBuf = (type, data) => { const b = Buffer.alloc(4); b.writeUInt32BE(zlib.crc32(Buffer.concat([Buffer.from(type, 'latin1'), data])) >>> 0); return b; };
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  return Buffer.concat([len, Buffer.from(type, 'latin1'), data, crcBuf(type, data)]);
}
/** gepackter 2-Bit-Puffer → PNG (Farbtyp 0, Bittiefe 2: dieselbe Bitreihenfolge, je Zeile ein Filter-Byte 0) */
export function png2(packed) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 2; ihdr[9] = 0; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((ROW + 1) * H);
  for (let y = 0; y < H; y++) packed.copy(raw, y * (ROW + 1) + 1, y * ROW, (y + 1) * ROW);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

/** Alle Formate aus einem SVG. png: false spart das PNG (Deflate, Stufe 9) – die Geräte-Bilder brauchen es nicht (ab 1.3.2) */
export function renderAll(svg, { png = true } = {}) {
  const levels = rasterize(svg);
  const gray2 = pack2(levels);
  return { levels, gray2, png: png ? png2(gray2) : null };
}

/** Ausgabe in einem Format; rot nur für planes/bw */
export function encode(levels, gray2, fmt, rot = 'cw') {
  if (fmt === 'gray2') return gray2;
  if (fmt === 'png') return png2(gray2);
  const { hi, lo } = planes(levels, rot);
  return fmt === 'bw' ? hi : Buffer.concat([hi, lo]);
}
