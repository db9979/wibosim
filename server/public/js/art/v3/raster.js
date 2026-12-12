// Zwischenspeicher der Stufe-3-Bilder im Browser: Ein Bild wird einmal als SVG gezeichnet, einmal gerastert (Canvas →
// WebP bzw. JPEG als Blob-URL) und danach nur noch als fertiges Bild angezeigt. Das teure Rastern (Verläufe, Filter)
// passiert so nicht bei jedem Neuaufbau der Liste oder beim Scrollen, sondern genau einmal je Bild und Größe.
// Gerastert wird nacheinander in Leerlaufzeiten und nie während gescrollt wird; der Speicher ist begrenzt (LRU nach
// Bytes, abgelöste Blob-URLs werden freigegeben). Ohne Canvas (oder wenn es scheitert) dient die SVG-Blob-URL als Bild.

const hasDom = typeof document !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
const MAX_BYTES = 28 * 1024 * 1024, MAX_N = 320;
const cache = new Map();   // Schlüssel (Plan|Stufe) → { url, bytes, w }
let bytes = 0;
/** Messwerte (für Smoketest und Auswertung) */
export const stats = { jobs: 0, hits: 0, rasterMs: [], svgMs: [], encMs: [], fallback: 0, evicted: 0, scrollWaits: 0 };
if (hasDom && typeof window !== 'undefined') window.__wiboArt = stats;

/** fertiges Bild zu Schlüssel und Mindestbreite (in Pixeln) oder null */
export function cached(key, minW = 0) {
  const v = cache.get(key);
  if (!v || v.w < minW * 0.9) return null;
  cache.delete(key); cache.set(key, v);
  stats.hits++;
  return v.url;
}
function put(key, v) {
  const old = cache.get(key);
  if (old) { bytes -= old.bytes; cache.delete(key); if (old.url !== v.url) URL.revokeObjectURL(old.url); }
  cache.set(key, v);
  bytes += v.bytes;
  while ((bytes > MAX_BYTES || cache.size > MAX_N) && cache.size > 1) {
    const [k, o] = cache.entries().next().value;
    cache.delete(k);
    bytes -= o.bytes;
    stats.evicted++;
    // Angezeigte Bilder bleiben dekodiert stehen; ein späterer Neuaufbau rastert neu
    URL.revokeObjectURL(o.url);
  }
}
/** Speicherstand (für die Auswertung) */
export const usage = () => ({ n: cache.size, bytes });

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
 * Bild bestellen: make() liefert das SVG (wird erst gezeichnet, wenn der Auftrag dran ist), w × h die Rastergröße.
 * done(url) wird mit der fertigen Bild-URL aufgerufen. prio: vorn einreihen (großes Bild im Lesemodus).
 */
export function order(key, make, w, h, done, prio = false) {
  const hit = cached(key, w);
  if (hit) { done(hit); return; }
  const job = { key, make, w, h, done: [done] };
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
async function rasterize(job) {
  stats.jobs++;
  const t0 = performance.now();
  const svg = job.make();
  stats.svgMs.push(performance.now() - t0);
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  let url = svgUrl, size = svg.length * 2;
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = svgUrl;
    await img.decode();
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
