// Bilddateien des Bildmodells umrechnen (imagegen.js): prüfen, auf 16:9 zuschneiden, verkleinern, als JPEG neu kodieren
// (Metadaten fallen weg). Große Fassung höchstens 1600 × 900, dazu eine kleine (800 breit) für Kacheln und Handy.
// Kleine Vorlagen werden in der großen Fassung nie vergrößert: Liefert das Modell nur 1024 × 576, wird genau das gespeichert.
// Umrechnen kostet je Bild rund 0,3 s Rechenzeit (auf einem Raspberry Pi ein Mehrfaches) und läuft darum in einem eigenen
// Thread (convertAsync); der Spieltakt steht dabei nicht still.
import { createRequire } from 'node:module';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { inspectImage } from './images.js';

const require = createRequire(import.meta.url);
let Resvg = null, jpeg = null;

export const MAX_IN = 12 * 1024 * 1024;        // Bilddatei vom Modell höchstens 12 MB
const MAX_SIDE = 4096, MIN_SIDE = 64;
/** gewöhnliche Fassung (Meldungen, Zeitung, Orte …) */
export const OUT_W = 960, OUT_H = 540, QUALITY = 82;
/** große Fassung (Firmensitze und Firmenbilder) und die kleine dazu */
export const BIG_W = 1600, BIG_H = 900, BIG_QUALITY = 80, SMALL_W = 800, SMALL_QUALITY = 78;
/** schmaler darf eine Vorlage für ein Firmenbild nach dem Zuschnitt nicht sein */
export const BIG_MIN_W = 640;

/** Verkleinern durch Mitteln der Fläche (ohne Treppen und Flimmern); px: RGBA */
export function shrink(px, w, h, W, H) {
  const out = Buffer.alloc(W * H * 4);
  const tmp = new Float32Array(W * h * 3), sx = w / W, sy = h / H;
  for (let x = 0; x < W; x++) {
    const a = x * sx, b = Math.min(w, (x + 1) * sx), i0 = Math.floor(a), i1 = Math.min(w, Math.ceil(b - 1e-9));
    for (let i = i0; i < i1; i++) {
      const k = (Math.min(b, i + 1) - Math.max(a, i)) / (b - a);
      for (let y = 0; y < h; y++) { const s = (y * w + i) * 4, d = (y * W + x) * 3; tmp[d] += px[s] * k; tmp[d + 1] += px[s + 1] * k; tmp[d + 2] += px[s + 2] * k; }
    }
  }
  const row = new Float32Array(W * 3);
  for (let y = 0; y < H; y++) {
    const a = y * sy, b = Math.min(h, (y + 1) * sy), i0 = Math.floor(a), i1 = Math.min(h, Math.ceil(b - 1e-9));
    row.fill(0);
    for (let i = i0; i < i1; i++) { const k = (Math.min(b, i + 1) - Math.max(a, i)) / (b - a), o = i * W * 3; for (let x = 0; x < W * 3; x++) row[x] += tmp[o + x] * k; }
    for (let x = 0; x < W; x++) { const d = (y * W + x) * 4; out[d] = row[x * 3] + 0.5; out[d + 1] = row[x * 3 + 1] + 0.5; out[d + 2] = row[x * 3 + 2] + 0.5; out[d + 3] = 255; }
  }
  return out;
}

/**
 * Bilddatei → {jpg, w, h, small?}. big: höchstens 1600 × 900 ohne Vergrößern, dazu small (800 breit, wenn die große Fassung
 * deutlich breiter ist); sonst immer 960 × 540. Zuschnitt mittig und füllend. Wirft mit deutscher Meldung.
 */
export function convert(buf, { big = false } = {}) {
  const info = inspectImage(buf, { maxBytes: MAX_IN });   // wirft bei falscher Signatur, Aufbau, Größe
  if (info.w > MAX_SIDE || info.h > MAX_SIDE || info.w < MIN_SIDE || info.h < MIN_SIDE) throw new Error(`Bildgröße ${info.w}×${info.h} außerhalb des erlaubten Bereichs`);
  let w = OUT_W, h = OUT_H;
  if (big) {
    w = Math.min(BIG_W, Math.floor(Math.min(info.w, (info.h * 16) / 9)));
    if (w < BIG_MIN_W) throw new Error(`Bild zu klein (${info.w}×${info.h}), nötig sind nach dem Zuschnitt mindestens ${BIG_MIN_W} Pixel Breite`);
    h = Math.round((w * 9) / 16);
  }
  Resvg ??= require('@resvg/resvg-js').Resvg;
  jpeg ??= require('jpeg-js');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" href="data:${info.mime};base64,${info.data.toString('base64')}"/></svg>`;
  const img = new Resvg(svg, { fitTo: { mode: 'original' } }).render();
  if (img.width !== w || img.height !== h) throw new Error('Bild ließ sich nicht umrechnen');
  const px = img.pixels;
  // Bild nicht lesbar (z. B. Format, das resvg nicht kennt): dann bleibt die Fläche durchsichtig
  for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.75], [0.25, 0.75], [0.75, 0.25]]) {
    if (!(px[((Math.floor(fy * h) * w) + Math.floor(fx * w)) * 4 + 3] > 0)) throw new Error('Bildinhalt nicht lesbar');
  }
  const enc = (data, W, H, q) => Buffer.from(jpeg.encode({ data, width: W, height: H }, q).data);
  const jpg = enc(Buffer.from(px.buffer, px.byteOffset, px.byteLength), w, h, big ? BIG_QUALITY : QUALITY);
  if (!big || w < SMALL_W * 1.2) return { jpg, w, h };
  const H = Math.round((SMALL_W * 9) / 16);
  return { jpg, w, h, small: enc(shrink(px, w, h, SMALL_W, H), SMALL_W, H, SMALL_QUALITY) };
}

/** wie convert, in einem eigenen Thread; lässt sich keiner starten, hier im Prozess */
export function convertAsync(buf, opt = {}) {
  return new Promise((resolve, reject) => {
    let w, done = false;
    const end = (fn, x) => { if (done) return; done = true; clearTimeout(t); fn(x); w?.terminate?.().catch(() => {}); };
    const t = setTimeout(() => end(reject, new Error('Umrechnen des Bildes dauerte zu lange')), 60_000);
    const here = () => { try { end(resolve, convert(buf, opt)); } catch (e) { end(reject, e); } };
    try {
      w = new Worker(new URL(import.meta.url), { workerData: { bildUmrechnen: true, buf, opt } });
      w.once('message', (m) => (m?.error ? end(reject, new Error(m.error)) : end(resolve, { ...m, jpg: Buffer.from(m.jpg), ...(m.small ? { small: Buffer.from(m.small) } : {}) })));
      w.once('error', here);
      w.once('exit', () => { if (!done) here(); });
    } catch { here(); }
  });
}
if (!isMainThread && workerData?.bildUmrechnen) {
  let r;
  try { r = convert(Buffer.from(workerData.buf), workerData.opt); } catch (e) { r = { error: e.message }; }
  parentPort.postMessage(r);
}
