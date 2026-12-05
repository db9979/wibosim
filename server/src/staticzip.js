// Statische Dateien komprimiert ausliefern (Team Netz): Skripte, Stile, HTML, SVG und JSON werden einmal mit Brotli
// bzw. gzip gepackt und im Speicher gehalten (Schlüssel: Datei relativ zum Ordner, gültig für Größe + Änderungszeit).
// Ohne Accept-Encoding, für kleine oder andere Dateien bleibt es bei express.static. Gleiche Cache-Regel wie dort
// (no-cache + ETag): nach einem Update holen alle Clients sofort die neuen Dateien, sonst nur eine kurze 304-Antwort.
//
// Schutz gegen Überlastung (Sicherheitsprüfung H1): gepackt wird nie im Request und nie synchron, sondern in einer
// Warteschlange nacheinander im Hintergrund (zlib asynchron, Threadpool). Bis ein Paket fertig ist, geht die Datei
// ungepackt über express.static hinaus. Pfadvarianten (//, /./, %2F …) führen nie zu neuen Einträgen: Pfade mit
// leeren Abschnitten gehen gleich an next(), und der Schlüssel ist die aufgelöste Datei. Der Zwischenspeicher ist
// nach Einträgen und Bytes begrenzt.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);
const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const MIN_BYTES = 1024;
const MAX_FILE = 4 * 1024 * 1024;   // größere Dateien nicht packen (gehören nicht in den öffentlichen Ordner)

/** bevorzugte Kodierung aus Accept-Encoding: 'br' | 'gzip' | null (q=0 schließt aus) */
export function pickEncoding(accept) {
  const list = String(accept ?? '').toLowerCase().split(',').map((x) => x.trim().split(';'));
  const ok = (name) => list.some(([n, ...params]) => n.trim() === name && !params.some((p) => /^\s*q=0(\.0*)?\s*$/.test(p)));
  return ok('br') ? 'br' : ok('gzip') ? 'gzip' : null;
}

/**
 * @param {string} root Ordner der statischen Dateien
 * @param {{maxBytes?: number, maxEntries?: number, prewarm?: boolean}} [opt] Obergrenzen des Zwischenspeichers (gepackte
 *   Bytes, Einträge); prewarm: alle passenden Dateien gleich beim Start im Hintergrund packen
 */
export function staticZip(root, { maxBytes = 8 * 1024 * 1024, maxEntries = 400, prewarm = false } = {}) {
  root = path.resolve(root);
  const cache = new Map();          // rel (aufgelöst) → {key, etag, br, gzip, size}
  let bytes = 0;
  const stats = { hits: 0, packed: 0, notModified: 0, passed: 0, queued: 0 };
  const queue = [];                 // rel-Pfade, die gepackt werden sollen (je Datei höchstens einmal)
  const queuedSet = new Set();
  let running = null;               // laufende Abarbeitung der Warteschlange (Promise)
  let idleWaiters = [];

  const drop = (rel) => { const e = cache.get(rel); if (e) { bytes -= e.size; cache.delete(rel); } };

  /** Datei packen (asynchron) und eintragen; bei Fehler oder geänderter Datei einfach weglassen */
  async function pack(rel) {
    const file = path.join(root, rel);
    let st;
    try { st = await fs.promises.stat(file); } catch { drop(rel); return; }
    if (!st.isFile() || st.size < MIN_BYTES || st.size > MAX_FILE) { drop(rel); return; }
    const key = `${st.size}-${Math.floor(st.mtimeMs)}`;
    if (cache.get(rel)?.key === key) return;
    let raw;
    try { raw = await fs.promises.readFile(file); } catch { drop(rel); return; }
    const [br, gz] = await Promise.all([
      brotli(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }),
      gzip(raw, { level: 9 }),
    ]);
    drop(rel);
    const e = { key, etag: `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}`, br, gzip: gz, size: br.length + gz.length };
    cache.set(rel, e);
    bytes += e.size;
    stats.packed += 2;
    // Grenzen: älteste Einträge zuerst verdrängen (Map behält die Einfügereihenfolge)
    for (const k of cache.keys()) {
      if (bytes <= maxBytes && cache.size <= maxEntries) break;
      if (k !== rel) drop(k);
    }
  }

  function enqueue(rel) {
    if (queuedSet.has(rel)) return;
    queuedSet.add(rel);
    queue.push(rel);
    stats.queued++;
    if (!running) {
      running = (async () => {
        while (queue.length) {
          const r = queue.shift();
          try { await pack(r); } catch (e) { console.warn('[staticzip]', r, e.message); }
          queuedSet.delete(r);
        }
      })().finally(() => { running = null; const w = idleWaiters; idleWaiters = []; for (const f of w) f(); });
    }
  }

  /** Pfad aus der Anfrage → Datei relativ zu root (normiert) oder null */
  function resolveRel(reqPath) {
    let rel;
    try { rel = decodeURIComponent(reqPath); } catch { return null; }
    if (rel.endsWith('/')) rel += 'index.html';
    if (!rel.startsWith('/') || rel.includes('\0') || rel.includes('\\')) return null;
    const segs = rel.slice(1).split('/');
    // leere Abschnitte (//), „.“, „..“ und versteckte Dateien: nicht hier (express.static entscheidet)
    if (segs.some((seg) => seg === '' || seg.startsWith('.'))) return null;
    if (!TYPES[path.extname(rel).toLowerCase()]) return null;
    const file = path.resolve(root, ...segs);
    if (!file.startsWith(root + path.sep)) return null;
    return path.relative(root, file).split(path.sep).join('/');
  }

  const mw = (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const enc = pickEncoding(req.headers['accept-encoding']);
    if (!enc) return next();
    const rel = resolveRel(req.path);
    if (!rel) return next();
    let st;
    try { st = fs.statSync(path.join(root, rel)); } catch { return next(); }
    if (!st.isFile() || st.size < MIN_BYTES || st.size > MAX_FILE) return next();
    const e = cache.get(rel);
    if (!e || e.key !== `${st.size}-${Math.floor(st.mtimeMs)}`) {
      // noch nicht (oder veraltet) gepackt: im Hintergrund packen lassen, diesmal ungepackt ausliefern
      enqueue(rel);
      stats.passed++;
      return next();
    }
    const etag = `${e.etag}-${enc}"`;
    res.set({ 'Content-Type': TYPES[path.extname(rel).toLowerCase()], 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding', ETag: etag });
    if (req.headers['if-none-match'] === etag) { stats.notModified++; return res.status(304).end(); }
    stats.hits++;
    res.set({ 'Content-Encoding': enc, 'Content-Length': String(e[enc].length) });
    return req.method === 'HEAD' ? res.end() : res.end(e[enc]);
  };

  /** alle passenden Dateien unter root in die Warteschlange (beim Start) */
  function warm(dir = root, depth = 0) {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of list) {
      if (d.name.startsWith('.')) continue;
      const full = path.join(dir, d.name);
      if (d.isDirectory() && depth < 6) warm(full, depth + 1);
      else if (d.isFile() && TYPES[path.extname(d.name).toLowerCase()]) enqueue(path.relative(root, full).split(path.sep).join('/'));
    }
  }
  if (prewarm) warm();

  mw.stats = stats;
  /** Anzahl der Einträge im Zwischenspeicher (für Tests und Messwerte) */
  mw.size = () => cache.size;
  /** wartet, bis die Warteschlange leer ist */
  mw.idle = () => (running ? new Promise((r) => idleWaiters.push(r)) : Promise.resolve());
  return mw;
}
