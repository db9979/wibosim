// Zwischenspeicher der Stufe-3-Bilder im Browser: Ein Bild wird einmal als SVG gezeichnet, einmal gerastert (Canvas →
// WebP bzw. JPEG als Blob-URL) und danach nur noch als fertiges Bild angezeigt. Das teure Rastern (Verläufe, Filter)
// passiert so nicht bei jedem Neuaufbau der Liste oder beim Scrollen, sondern genau einmal je Bild und Größe.
// Beim Rastern entwickelt foto.js das Bild wie ein Pressefoto (Tiefenunschärfe, Glanz, Tonwerte, Korn); ohne Canvas,
// nach Fehlern oder wenn das zu lange dauert, bleibt es beim einfach gerasterten SVG.
// Gerastert wird nacheinander in Leerlaufzeiten und nie während gescrollt wird; der Speicher ist begrenzt (LRU nach
// Bytes, abgelöste Blob-URLs werden freigegeben). Ohne Canvas (oder wenn es scheitert) dient die SVG-Blob-URL als Bild.

import { fotoOk, fotoOff, fotoTime, fotoCanvas, fotoSize, fotoStats, toBlob } from './foto.js';

const hasDom = typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
const MAX_BYTES = 28 * 1024 * 1024, MAX_N = 320;
const cache = new Map();   // Schlüssel (Plan|Stufe) → { url, bytes, w }
let bytes = 0;
/** Messwerte (für Smoketest und Auswertung) */
export const stats = { jobs: 0, hits: 0, rasterMs: [], svgMs: [], encMs: [], fallback: 0, evicted: 0, scrollWaits: 0 };
stats.foto = fotoStats;
if (hasDom && typeof window !== 'undefined') window.__wiboArt = stats;

/** fertiges Bild zu Schlüssel und Mindestbreite (in Pixeln) oder null */
export function cached(key, minW = 0) {
  const v = cache.get(key);
  if (!v || v.w < minW * 0.9) return null;
  cache.delete(key); cache.set(key, v);
  stats.hits++;
  return v.url;
}
// Bild-URLs erst freigeben, wenn kein angezeigtes Bild sie mehr nutzt: Browser (besonders Safari) verwerfen die
// dekodierten Daten von Bildern außerhalb des Blickfelds und laden sie später über die URL neu – eine schon
// freigegebene URL ließe das Bild dann leer, bis die Seite neu geladen wird.
const parked = new Set();
const inDom = (url) => hasDom && !!document.querySelector(`img[src="${url}"]`);
function release(url) {
  if (inDom(url)) { parked.add(url); return; }
  parked.delete(url);
  URL.revokeObjectURL(url);
}
/** geparkte URLs freigeben, die inzwischen niemand mehr zeigt */
function sweep() { for (const u of [...parked]) if (!inDom(u)) { parked.delete(u); URL.revokeObjectURL(u); } }
function put(key, v) {
  sweep();
  const old = cache.get(key);
  if (old) { bytes -= old.bytes; cache.delete(key); if (old.url !== v.url) release(old.url); }
  cache.set(key, v);
  bytes += v.bytes;
  while ((bytes > MAX_BYTES || cache.size > MAX_N) && cache.size > 1) {
    const [k, o] = cache.entries().next().value;
    cache.delete(k);
    bytes -= o.bytes;
    stats.evicted++;
    // noch angezeigte Bilder behalten ihre URL (geparkt), ein späterer Neuaufbau rastert neu
    release(o.url);
  }
}
/** Speicherstand (für die Auswertung) */
export const usage = () => ({ n: cache.size, bytes, parked: parked.size });

// ---------------------------------------------------------------- Warteschlange: eins nach dem anderen, nicht beim Scrollen
let lastScroll = 0, busy = false;
const queue = [];
if (hasDom) addEventListener('scroll', () => { lastScroll = performance.now(); }, { capture: true, passive: true });
const idle = (f) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 400 }) : setTimeout(f, 16));

let webp = null;
function mime() {
  if (webp === null) { try { const cv = document.createElement('canvas'); cv.width = cv.height = 2; webp = cv.toDataURL('image/webp').startsWith('data:image/webp'); } catch { webp = false; } }
  return webp ? 'image/webp' : 'image/jpeg';
}

/**
 * Bild bestellen: make(foto) liefert das SVG (wird erst gezeichnet, wenn der Auftrag dran ist), mit foto = true
 * { svg, foto } (Merkdaten für die Nachbearbeitung); w × h die Rastergröße. done(url) wird mit der fertigen Bild-URL
 * aufgerufen. prio: vorn einreihen (großes Bild im Lesemodus). detail: 'big' | 'list' (ohne: keine Nachbearbeitung).
 */
export function order(key, make, w, h, done, prio = false, detail = null) {
  const hit = cached(key, w);
  if (hit) { done(hit); return; }
  const job = { key, make, w, h, done: [done], detail };
  const same = queue.find((j) => j.key === key);
  if (same) { same.done.push(done); same.w = Math.max(same.w, w); same.h = Math.max(same.h, h); return; }
  if (prio) queue.unshift(job); else queue.push(job);
  pump();
}
function pump() {
  if (busy || !queue.length) return;
  busy = true;
  idle(run);
}
async function run() {
  const since = performance.now() - lastScroll;
  if (since < 140) { stats.scrollWaits++; setTimeout(run, 160 - since); return; }
  const job = queue.shift();
  try { await rasterize(job); } catch { /* Bild bleibt Platzhalter; nächster Auftrag */ }
  busy = false;
  pump();
}
const loadSvg = async (svg) => {
  const u = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  const img = new Image();
  img.decoding = 'async';
  img.src = u;
  try { await img.decode(); } finally { URL.revokeObjectURL(u); }
  return img;
};
/** Foto-Nachbearbeitung (foto.js): Blob oder null (dann einfaches Rastern) */
async function develop(job, img, info) {
  try {
    const { w, h } = fotoSize(job.w, job.detail);
    const t0 = performance.now();
    const sil = info.near && job.detail === 'big' ? await loadSvg(info.near).catch(() => null) : null;
    // gemessen wird nur die Nachbearbeitung: Umriss laden und alles nach dem Rastern des Bildes (ohne Kodieren)
    let ms = performance.now() - t0, t1 = 0;
    const cv = fotoCanvas(img, sil, w, h, info, job.detail, (step, x) => { if (step === 'bild') { x.getImageData(0, 0, 1, 1); t1 = performance.now(); } });
    cv.getContext('2d').getImageData(0, 0, 1, 1);   // ausstehende Zeichenschritte jetzt ausführen (ehrliche Messung)
    ms += performance.now() - t1;
    const blob = await toBlob(cv, mime(), 0.86);
    fotoTime(ms);
    return blob?.size ? blob : null;
  } catch {
    if (++fotoStats.fail >= 3) fotoOff('fehler');
    return null;
  }
}
async function rasterize(job) {
  stats.jobs++;
  const t0 = performance.now();
  const r = job.make(!!job.detail && fotoOk());
  const svg = typeof r === 'string' ? r : r?.svg, info = typeof r === 'string' ? null : r?.foto;
  stats.svgMs.push(performance.now() - t0);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  let url = svgUrl, size = svg.length * 2;
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = svgUrl;
    await img.decode();
    const fb = info ? await develop(job, img, info) : null;
    if (fb) {
      url = URL.createObjectURL(fb); size = fb.size; URL.revokeObjectURL(svgUrl);
      put(job.key, { url, bytes: size, w: job.w });
      for (const d of job.done) d(url);
      return;
    }
    const cv = document.createElement('canvas');
    cv.width = job.w; cv.height = job.h;
    const ctx = cv.getContext('2d');
    const t1 = performance.now();
    ctx.drawImage(img, 0, 0, job.w, job.h);
    stats.rasterMs.push(performance.now() - t1);
    const t2 = performance.now();
    const blob = await new Promise((res) => cv.toBlob(res, mime(), 0.86));
    stats.encMs.push(performance.now() - t2);
    if (blob && blob.size) { url = URL.createObjectURL(blob); size = blob.size; URL.revokeObjectURL(svgUrl); }
    else stats.fallback++;
  } catch { stats.fallback++; }
  put(job.key, { url, bytes: size, w: job.w });
  for (const d of job.done) d(url);
}

/** SVG sofort als Bild (für das große Bild, das ohne Wartezeit erscheinen soll); wird ebenfalls zwischengespeichert */
export function now(key, svg, w) {
  const hit = cached(key, w);
  if (hit) return hit;
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  put(key, { url, bytes: svg.length * 2, w });
  return url;
}
export const rasterOk = hasDom;
