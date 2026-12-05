// Statische Dateien komprimiert ausliefern (Team Netz): Skripte, Stile, HTML, SVG und JSON werden beim ersten Abruf
// einmal mit Brotli bzw. gzip gepackt und im Speicher gehalten (Schlüssel: Pfad, Größe, Änderungszeit). Ohne
// Accept-Encoding, für kleine oder andere Dateien bleibt es bei express.static. Gleiche Cache-Regel wie dort
// (no-cache + ETag): nach einem Update holen alle Clients sofort die neuen Dateien, sonst nur eine kurze 304-Antwort.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const MIN_BYTES = 1024;

/** bevorzugte Kodierung aus Accept-Encoding: 'br' | 'gzip' | null (q=0 schließt aus) */
export function pickEncoding(accept) {
  const list = String(accept ?? '').toLowerCase().split(',').map((x) => x.trim().split(';'));
  const ok = (name) => list.some(([n, ...params]) => n.trim() === name && !params.some((p) => /^\s*q=0(\.0*)?\s*$/.test(p)));
  return ok('br') ? 'br' : ok('gzip') ? 'gzip' : null;
}

/**
 * @param {string} root Ordner der statischen Dateien
 * @param {{maxBytes?: number}} [opt] Obergrenze des Zwischenspeichers (gepackte Bytes)
 */
export function staticZip(root, { maxBytes = 8 * 1024 * 1024 } = {}) {
  const cache = new Map();          // rel → {key, raw:{gzip, br}, etag}
  let bytes = 0;
  const stats = { hits: 0, packed: 0, notModified: 0 };
  const mw = (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let rel;
    try { rel = decodeURIComponent(req.path); } catch { return next(); }
    if (rel.endsWith('/')) rel += 'index.html';
    const type = TYPES[path.extname(rel).toLowerCase()];
    if (!type || rel.includes('\0') || rel.split('/').some((seg) => seg === '..' || seg.startsWith('.'))) return next();
    const enc = pickEncoding(req.headers['accept-encoding']);
    if (!enc) return next();
    const file = path.join(root, rel);
    if (!file.startsWith(root + path.sep)) return next();
    let st;
    try { st = fs.statSync(file); } catch { return next(); }
    if (!st.isFile() || st.size < MIN_BYTES) return next();
    const key = `${st.size}-${Math.floor(st.mtimeMs)}`;
    let e = cache.get(rel);
    if (!e || e.key !== key) {
      if (e) bytes -= (e.gzip?.length ?? 0) + (e.br?.length ?? 0);
      e = { key, etag: `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}` };
      cache.set(rel, e);
    }
    const etag = `${e.etag}-${enc}"`;
    res.set({ 'Content-Type': type, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding', ETag: etag });
    if (req.headers['if-none-match'] === etag) { stats.notModified++; return res.status(304).end(); }
    if (!e[enc]) {
      let raw;
      try { raw = fs.readFileSync(file); } catch { return next(); }
      e[enc] = enc === 'br'
        ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } })
        : zlib.gzipSync(raw, { level: 9 });
      bytes += e[enc].length;
      stats.packed++;
      if (bytes > maxBytes) { for (const [k, v] of cache) if (k !== rel) { bytes -= (v.gzip?.length ?? 0) + (v.br?.length ?? 0); cache.delete(k); if (bytes <= maxBytes / 2) break; } }
    } else stats.hits++;
    res.set({ 'Content-Encoding': enc, 'Content-Length': String(e[enc].length) });
    return req.method === 'HEAD' ? res.end() : res.end(e[enc]);
  };
  mw.stats = stats;
  return mw;
}
