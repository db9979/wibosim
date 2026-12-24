// Szenenbilder auf dem Infomonitor: die Illustrationen der Meldungen (public/js/art, Stufe 3 wie im Spiel) als fertiges
// Graustufen- bzw. Schwarzweißbild für die E-Ink-Seiten – Titelbild des Aufmachers in „Zeitung lesen“, ein Bild je
// Börsennachricht (Unterseite, wo Platz ist) und die Seite „Bilder des Tages“ (Diashow am Netzteil).
//
// Grundsätze:
//  - Nie auf dem Weg einer Geräte-Anfrage zeichnen. Ein Seitenmodell fragt sceneRef(plan, w, h, mode): Liegt das Bild fertig
//    vor (Speicher oder Platte), kommt eine Kennung zurück und die Seite zeigt es; sonst null – die Seite bleibt bei der
//    Textfassung, das Bild wird bestellt und ist beim nächsten Abruf da (neuer Hash, also neues Bild fürs Gerät).
//  - Gezeichnet wird in einem eigenen Kindprozess (scenejob.js): resvg kann bei manchen Szenen mit einem Panic abbrechen, der
//    sonst den Spielserver beenden würde; nebenbei läuft das Zeichnen auf einem anderen Kern. Der Prozess startet bei Bedarf,
//    arbeitet die Warteschlange nacheinander ab und beendet sich nach 90 s ohne Arbeit (bzw. nach 40 Bildern, gegen
//    wachsenden Speicher). Ein Absturz oder eine Zeitüberschreitung (20 s) trifft nur dieses eine Bild (6 h gesperrt).
//  - Zwischenspeicher: im Speicher (LRU, höchstens 6 MB) und auf der Platte (DATA_DIR/eink-szenen, höchstens 600 Bilder bzw.
//    30 MB, älteste zuerst raus). Schlüssel: Plan + Größe + Modus + Stand der Zeichen- und Rasterregeln (Hash über
//    public/js/art und dither.js) – ändert sich eine Szene im Spiel, wird neu gezeichnet.
//  - Vorausberechnen: warmScenes (jede Minute aus routes/eink.js) bestellt die Bilder der neuesten Zeitung und der stärksten
//    Meldungen für alle Spieler mit Gerät und passender Seite – meist liegt das Bild schon bereit, wenn das Gerät fragt.
//  - Gibt es zur Meldung, zum Artikel oder zur Firma ein Foto vom Bildmodell (imagegen.js), nimmt pictureRef das Foto statt der
//    Zeichnung: gleicher Weg über Warteschlange, Kindprozess (photojob.js) und Zwischenspeicher.
//  - Nur fiktive Inhalte: Ein Plan trägt Motiv, Kulisse, Licht und Bildzeichen (Kürzel fiktiver Firmen, feste Losungen),
//    nie den Wortlaut einer Meldung – echte Schlagzeilen kommen nicht ins Bild (art/newsmatch.js).
//  - Aus: Umgebungsvariable EINK_SCENES=0; in Tests (NODE_ENV=test) ab Werk aus, setSceneArt({ enabled: true }) schaltet ein.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { planScene, sceneLabel } from '../../public/js/art/scene.js';
import { newsSpec, articleSpec } from '../../public/js/art/newsart.js';
import { setFirmNames } from '../../public/js/art/newsmatch.js';
import { newsCat } from '../../public/js/newscat.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ART_DIR = path.join(HERE, '../../public/js/art');
/** Stand der Rasterregeln (dither.js): bei Änderungen erhöhen, dann wird alles neu gezeichnet */
export const DITHER_REV = 3;
export const MEM_MAX = 6 * 1024 * 1024;
export const DISK_MAX_FILES = 600, DISK_MAX_BYTES = 30 * 1024 * 1024;
const QUEUE_MAX = 48, JOB_TIMEOUT_MS = 20_000, FAIL_MS = 6 * 3600_000, RECYCLE_JOBS = 40;
export const MODES = ['gray', 'bw'];

const cfg = {
  enabled: process.env.EINK_SCENES !== '0' && process.env.NODE_ENV !== 'test',
  dir: null,
  idleMs: 90_000,
};
/** Einstellungen (Tests): { enabled, dir (Zwischenspeicher auf der Platte, null = DATA_DIR/eink-szenen), idleMs } */
export function setSceneArt(o = {}) {
  if (typeof o.enabled === 'boolean') cfg.enabled = o.enabled;
  if (o.dir !== undefined) { cfg.dir = o.dir; diskOk = null; }
  if (Number.isFinite(o.idleMs)) cfg.idleMs = o.idleMs;
}
export const sceneArtOn = () => cfg.enabled;

/** Messwerte (Diagnose, Tests) */
export const stats = { hits: 0, diskHits: 0, misses: 0, jobs: 0, done: 0, failed: 0, crashes: 0, timeouts: 0, spawns: 0, dropped: 0, ms: 0, maxMs: 0, childRss: 0 };

// ---------------------------------------------------------------- Stand der Zeichenregeln
let rev = null;
function artRev() {
  if (rev) return rev;
  const h = crypto.createHash('sha1');
  h.update(`dither${DITHER_REV}`);
  const walk = (dir) => {
    let names = [];
    try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of names.sort((a, b) => a.name.localeCompare(b.name))) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f);
      else if (e.name.endsWith('.js')) { try { h.update(e.name); h.update(fs.readFileSync(f)); } catch { /* fehlt: egal */ } }
    }
  };
  walk(ART_DIR);
  try { h.update(fs.readFileSync(path.join(HERE, 'dither.js'))); h.update(fs.readFileSync(path.join(HERE, 'scenejob.js'))); } catch { /* egal */ }
  rev = h.digest('hex').slice(0, 10);
  return rev;
}

// ---------------------------------------------------------------- Pläne
const plans = new Map();   // Kennung → Plan (für Seitenmodelle, die nur die Kennung tragen)
const PLANS_MAX = 2000;
/** Plan merken und seine kurze Kennung liefern (stabil für denselben Plan) */
export function planRef(plan) {
  if (!plan?.key) return null;
  const ref = crypto.createHash('sha1').update(JSON.stringify(plan)).digest('hex').slice(0, 12);
  plans.delete(ref);
  plans.set(ref, plan);
  while (plans.size > PLANS_MAX) plans.delete(plans.keys().next().value);
  return ref;
}
export const planOf = (ref) => (ref ? plans.get(ref) ?? null : null);

let namesSig = '';
/** Firmennamen an den Bildbezug geben (Wörter im Namen zählen nicht als Thema) – wie im Spiel (ill.js) */
function syncNames(g) {
  const list = [];
  for (const s of g.stocks?.values?.() ?? []) if (s && (s.kind === 'stock' || !s.kind) && s.name) list.push(s.name);
  const sig = `${list.length}|${list[0] ?? ''}|${list.at(-1) ?? ''}`;
  if (sig !== namesSig) { namesSig = sig; setFirmNames(list); }
}
/** Plan zu einer Meldung (wie newsPlan im Spiel, Variante 0) */
export function newsScenePlan(g, n) {
  if (!n?.title) return null;
  syncNames(g);
  const s = n.symbol ? g.stocks?.get(n.symbol) : null;
  return planScene({ ...newsSpec(n, { sector: s?.sector, name: s?.name, cat: newsCat(n) }), variant: 0, w: 320, h: 180 });
}
const newsRefs = new Map();   // Meldung → Kennung ihres Plans (Seitenmodelle werden oft gebaut, der Bildbezug kostet etwas)
/** Kennung des Plans einer Meldung (planRef(newsScenePlan(…)), gemerkt je Meldung) oder null */
export function newsRef(g, n) {
  if (!n?.title) return null;
  const k = `${n.id ?? ''}|${n.title}|${n.symbol ?? ''}|${n.sentiment ?? ''}|${n.real === true ? 1 : 0}`;
  const r = newsRefs.get(k);
  const note = (ref) => { if (!ref) return ref; if (isPhoto(n.gimg)) photos.set(ref, n.gimg); else photos.delete(ref); if (photos.size > PLANS_MAX) photos.delete(photos.keys().next().value); return ref; };
  if (r && plans.has(r)) return note(r);
  const ref = note(planRef(newsScenePlan(g, n)));
  newsRefs.set(k, ref);
  if (newsRefs.size > 1000) newsRefs.delete(newsRefs.keys().next().value);
  return ref;
}
/** Plan zu einem Zeitungsartikel (wie articlePlan im Spiel): Bildbezug aus Kicker, Überschrift und Text */
export function articleScenePlan(g, a, { seed, category = 'generic', mood = 0 } = {}) {
  syncNames(g);
  const s = a?.symbol ? g.stocks?.get(a.symbol) : null;
  return planScene({ ...articleSpec(a, { seed, category, mood, sector: s?.sector, name: s?.name }), w: 320, h: 180 });
}
/** Bildbeschreibung (deutsch, ohne „Illustration:“) – für Bildunterschriften */
export function sceneCaption(plan) {
  try { return String(sceneLabel(plan) ?? '').replace(/^Illustration:\s*/, '').trim(); } catch { return ''; }
}

// ---------------------------------------------------------------- Zwischenspeicher
const mem = new Map();     // Kennung → { w, h, mode, data, uri }
let memBytes = 0;
const photos = new Map();   // Kennung des Plans → Foto der Meldung (Dateiname), siehe newsRef
const failed = new Map();  // Kennung → Zeitpunkt des Fehlers
const idOf = (plan, w, h, mode) => crypto.createHash('sha1').update(`${artRev()}|${JSON.stringify(plan)}|${w}x${h}|${mode}`).digest('hex').slice(0, 20);
function memPut(id, e) {
  const old = mem.get(id);
  if (old) { memBytes -= old.data.length; mem.delete(id); }
  mem.set(id, e);
  memBytes += e.data.length;
  while (memBytes > MEM_MAX && mem.size > 1) {
    const [k, v] = mem.entries().next().value;
    mem.delete(k);
    memBytes -= v.data.length;
  }
}
function memGet(id) {
  const e = mem.get(id);
  if (!e) return null;
  mem.delete(id); mem.set(id, e);
  return e;
}

let diskOk = null, writes = 0;
function diskDir() {
  if (diskOk === false) return null;
  const dir = cfg.dir ?? path.join(process.env.DATA_DIR ?? path.resolve('data'), 'eink-szenen');
  if (diskOk === null) {
    try { fs.mkdirSync(dir, { recursive: true }); diskOk = true; } catch { diskOk = false; return null; }
  }
  return dir;
}
const MAGIC = Buffer.from('WSZ1');
function diskGet(id, w, h, mode) {
  const dir = diskDir();
  if (!dir) return null;
  try {
    const b = fs.readFileSync(path.join(dir, `${id}.bin`));
    if (b.length < 9 || !b.subarray(0, 4).equals(MAGIC) || b.readUInt16LE(4) !== w || b.readUInt16LE(6) !== h || b[8] !== MODES.indexOf(mode)) return null;
    const data = Buffer.from(b.subarray(9));
    if (data.length !== Math.ceil(w / 4) * h) return null;
    return data;
  } catch { return null; }
}
function diskPut(id, w, h, mode, data) {
  const dir = diskDir();
  if (!dir) return;
  const head = Buffer.alloc(9);
  MAGIC.copy(head, 0); head.writeUInt16LE(w, 4); head.writeUInt16LE(h, 6); head[8] = MODES.indexOf(mode);
  const f = path.join(dir, `${id}.bin`), tmp = `${f}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, Buffer.concat([head, data])); fs.renameSync(tmp, f); } catch { try { fs.rmSync(tmp, { force: true }); } catch { /* egal */ } return; }
  if (++writes % 25 === 1) diskPrune();
}
/** Platte begrenzen: älteste Bilder zuerst raus */
export function diskPrune() {
  const dir = diskDir();
  if (!dir) return;
  let list = [];
  try {
    list = fs.readdirSync(dir).filter((n) => n.endsWith('.bin')).map((n) => { const st = fs.statSync(path.join(dir, n)); return { n, t: st.mtimeMs, s: st.size }; });
  } catch { return; }
  list.sort((a, b) => b.t - a.t);
  let bytes = 0;
  list.forEach((x, i) => {
    bytes += x.s;
    if (i >= DISK_MAX_FILES || bytes > DISK_MAX_BYTES) { try { fs.rmSync(path.join(dir, x.n), { force: true }); } catch { /* egal */ } }
  });
}

// ---------------------------------------------------------------- Abfrage
/**
 * Fertiges Szenenbild oder null. plan aus newsScenePlan/articleScenePlan, w × h in Gerätepixeln, mode 'gray' (4 Stufen) oder
 * 'bw' (Schwarzweiß). Fehlt es, wird es bestellt (prio: vor den Vorausberechnungen). Rückgabe { id, w, h, mode } – gehört
 * so ins Seitenmodell (Hash).
 */
export function sceneRef(plan, w, h, mode = 'gray', { prio = true } = {}) {
  if (!cfg.enabled || !plan?.key) return null;
  w = Math.max(16, Math.min(792, Math.round(w)));
  h = Math.max(16, Math.min(792, Math.round(h)));
  mode = mode === 'bw' ? 'bw' : 'gray';
  const id = idOf(plan, w, h, mode);
  if (memGet(id)) { stats.hits++; return { id, w, h, mode }; }
  const data = diskGet(id, w, h, mode);
  if (data) {
    stats.diskHits++;
    memPut(id, { w, h, mode, data, uri: null });
    return { id, w, h, mode };
  }
  stats.misses++;
  order(id, plan, w, h, mode, prio);
  return null;
}
const PHOTO_RE = /^[0-9a-f]{64}\.jpg$/;
export const isPhoto = (f) => typeof f === 'string' && PHOTO_RE.test(f);
/** Foto der Meldung zu einem Plan (newsRef), falls es eins gibt */
export const photoOf = (ref) => photos.get(ref) ?? null;
/** Stand der Fotoregeln (photojob.js): bei Änderungen erhöhen */
export const PHOTO_REV = 1;
/**
 * Foto vom Bildmodell als fertiges Rasterbild oder null; file: Dateiname (gimg, himg.day), pos: Lage des Ausschnitts bei
 * abweichendem Format (0 = oben, 1 = unten). Fehlt es, wird es bestellt wie eine Szene. → { ref, wait: bestellt }
 */
function photoRef(g, file, w, h, mode, { prio = true, pos = 0.5 } = {}) {
  if (!cfg.enabled || !isPhoto(file) || !g.imagegen?.file) return { ref: null, wait: false };
  w = Math.max(16, Math.min(792, Math.round(w)));
  h = Math.max(16, Math.min(792, Math.round(h)));
  const id = crypto.createHash('sha1').update(`foto|${DITHER_REV}|${PHOTO_REV}|${file}|${w}x${h}|${mode}|${pos}`).digest('hex').slice(0, 20);
  if (memGet(id)) { stats.hits++; return { ref: { id, w, h, mode }, wait: false }; }
  const data = diskGet(id, w, h, mode);
  if (data) { stats.diskHits++; memPut(id, { w, h, mode, data, uri: null }); return { ref: { id, w, h, mode }, wait: false }; }
  if (queued.has(id) || busy?.id === id) return { ref: null, wait: true };
  const f = failed.get(id);
  if (f && Date.now() - f < FAIL_MS) return { ref: null, wait: false };
  let src = null;
  try { src = g.imagegen.file(file, { small: true }); } catch { src = null; }
  if (!src) return { ref: null, wait: false };   // verworfen oder gelöscht: die Zeichnung bleibt
  stats.misses++;
  order(id, { cat: 'foto', motif: file.slice(0, 8), photo: { src, pos } }, w, h, mode, prio);
  return { ref: null, wait: true };
}
/**
 * Bild einer Seite: das Foto vom Bildmodell, wenn es eins gibt, sonst die gezeichnete Szene. Solange das Foto noch
 * vorbereitet wird, bleibt eine schon fertige Szene stehen, eine neue wird nicht bestellt.
 */
export function pictureRef(g, { photo = null, plan = null } = {}, w, h, mode = 'gray', o = {}) {
  mode = mode === 'bw' ? 'bw' : 'gray';
  const f = photoRef(g, photo, w, h, mode, o);
  if (f.ref) return f.ref;
  if (!f.wait) return sceneRef(plan, w, h, mode, o);
  const id = plan?.key ? idOf(plan, Math.round(w), Math.round(h), mode) : null;
  return id && memGet(id) ? { id, w: Math.round(w), h: Math.round(h), mode } : null;
}
/** Bild schon da? (ohne zu bestellen) */
export const sceneReady = (ref) => !!(ref?.id && mem.has(ref.id));

/** Stufen 0…3 eines fertigen Bildes (Uint8Array w*h) oder null */
export function sceneLevels(ref) {
  const e = ref?.id ? memGet(ref.id) : null;
  if (!e) return null;
  const row = Math.ceil(e.w / 4), out = new Uint8Array(e.w * e.h);
  for (let y = 0; y < e.h; y++) for (let x = 0; x < e.w; x++) out[y * e.w + x] = (e.data[y * row + (x >> 2)] >> (6 - 2 * (x & 3))) & 3;
  return out;
}

/** PNG (Graustufen, 2 Bit) aus gepackten Stufen – Bitreihenfolge wie render.js png2, also ohne Umrechnung */
function png2(w, h, data) {
  const row = Math.ceil(w / 4);
  const raw = Buffer.alloc((row + 1) * h);
  for (let y = 0; y < h; y++) data.copy(raw, y * (row + 1) + 1, y * row, (y + 1) * row);
  const chunk = (type, d) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), d]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 2; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
/** PNG eines fertigen Bildes (Vorschau, Tests) oder null */
export function scenePng(ref) {
  const e = ref?.id ? memGet(ref.id) : null;
  return e ? png2(e.w, e.h, e.data) : null;
}

/**
 * Bild als SVG-Element für eine E-Ink-Seite an (x, y), Pixel für Pixel (image-rendering optimizeSpeed: resvg setzt die
 * Pixel ohne Glättung, die vier Grauwerte treffen genau die Stufen von render.js). '' = Bild nicht (mehr) da.
 */
export function sceneImage(ref, x, y) {
  const e = ref?.id ? memGet(ref.id) : null;
  if (!e) return '';
  e.uri ??= `data:image/png;base64,${png2(e.w, e.h, e.data).toString('base64')}`;
  return `<image x="${Math.round(x)}" y="${Math.round(y)}" width="${e.w}" height="${e.h}" image-rendering="optimizeSpeed" preserveAspectRatio="none" href="${e.uri}"/>`;
}

// ---------------------------------------------------------------- Farbbilder (JPEG) für Papier-Ausgaben
// Die reMarkable-Ausgaben (remarkable/pdf.js) brauchen dieselben Szenen in Farbe und größer. Gezeichnet wird im selben
// Kindprozess und in derselben Warteschlange (Modus 'jpeg', scenejob.js → colorjob.js); das Ergebnis ist ein fertiges JPEG.
// Zwischenspeicher: im Speicher (höchstens 8 MB) und auf der Platte (DATA_DIR/papier-bilder, höchstens 200 Bilder bzw.
// 40 MB) – die Morgenausgaben aller Spieler teilen sich meist dieselben Bilder.
export const JPG_MEM_MAX = 8 * 1024 * 1024, JPG_DISK_FILES = 200, JPG_DISK_BYTES = 40 * 1024 * 1024, JPG_MAX_SIDE = 1600;
const jpgMem = new Map();
let jpgBytes = 0, jpgWrites = 0;
const waiters = new Map();   // Kennung → [resolve]
function settle(id, data) {
  const list = waiters.get(id);
  if (!list) return;
  waiters.delete(id);
  for (const fn of list) { try { fn(data); } catch { /* egal */ } }
}
function jpgDir() {
  const base = diskDir();
  if (!base) return null;
  const dir = path.join(path.dirname(base), 'papier-bilder');
  try { fs.mkdirSync(dir, { recursive: true }); return dir; } catch { return null; }
}
function jpgPut(id, data) {
  const old = jpgMem.get(id);
  if (old) { jpgBytes -= old.length; jpgMem.delete(id); }
  jpgMem.set(id, data);
  jpgBytes += data.length;
  while (jpgBytes > JPG_MEM_MAX && jpgMem.size > 1) {
    const [k, v] = jpgMem.entries().next().value;
    jpgMem.delete(k); jpgBytes -= v.length;
  }
  const dir = jpgDir();
  if (!dir) return;
  const f = path.join(dir, `${id}.jpg`), tmp = `${f}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, data); fs.renameSync(tmp, f); } catch { try { fs.rmSync(tmp, { force: true }); } catch { /* egal */ } return; }
  if (++jpgWrites % 20 === 1) {
    try {
      const list = fs.readdirSync(dir).filter((n) => n.endsWith('.jpg')).map((n) => { const st = fs.statSync(path.join(dir, n)); return { n, t: st.mtimeMs, s: st.size }; }).sort((a, b) => b.t - a.t);
      let bytes = 0;
      list.forEach((x, i) => { bytes += x.s; if (i >= JPG_DISK_FILES || bytes > JPG_DISK_BYTES) { try { fs.rmSync(path.join(dir, x.n), { force: true }); } catch { /* egal */ } } });
    } catch { /* egal */ }
  }
}
function jpgGet(id) {
  const e = jpgMem.get(id);
  if (e) { jpgMem.delete(id); jpgMem.set(id, e); return e; }
  const dir = jpgDir();
  if (!dir) return null;
  try {
    const b = fs.readFileSync(path.join(dir, `${id}.jpg`));
    if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) { jpgMem.set(id, b); jpgBytes += b.length; return b; }
  } catch { /* nicht da */ }
  return null;
}

/**
 * Farbiges Szenenbild als JPEG (w × h Pixel, Ausschnitt mittig) – wartet auf den Zeichner, höchstens waitMs.
 * null, wenn Szenenbilder aus sind, der Plan fehlt, das Zeichnen scheitert oder zu lange dauert (die Ausgabe erscheint
 * dann ohne dieses Bild).
 * @returns {Promise<Buffer|null>}
 */
export function sceneJpeg(plan, w, h, { waitMs = 45_000 } = {}) {
  if (!cfg.enabled || !plan?.key) return Promise.resolve(null);
  w = Math.max(32, Math.min(JPG_MAX_SIDE, Math.round(w)));
  h = Math.max(32, Math.min(JPG_MAX_SIDE, Math.round(h)));
  const id = idOf(plan, w, h, 'jpeg');
  const hit = jpgGet(id);
  if (hit) { stats.hits++; return Promise.resolve(hit); }
  const f = failed.get(id);
  if (f && Date.now() - f < FAIL_MS) return Promise.resolve(null);
  stats.misses++;
  return new Promise((resolve) => {
    let done = false;
    const fin = (d) => { if (done) return; done = true; clearTimeout(t); resolve(d ?? null); };
    const t = setTimeout(() => fin(null), waitMs);
    t.unref?.();
    if (!waiters.has(id)) waiters.set(id, []);
    waiters.get(id).push(fin);
    order(id, plan, w, h, 'jpeg', true);
  });
}

// ---------------------------------------------------------------- Warteschlange und Kindprozess
const queue = [];          // { id, plan, w, h, mode, prio }
const queued = new Set();
let child = null, busy = null, childJobs = 0, seq = 0;

function order(id, plan, w, h, mode, prio) {
  const f = failed.get(id);
  if (f && Date.now() - f < FAIL_MS) return;
  if (queued.has(id) || busy?.id === id) return;
  const job = { id, plan, w, h, mode, prio };
  if (prio) {
    const i = queue.findIndex((q) => !q.prio);
    queue.splice(i < 0 ? queue.length : i, 0, job);
  } else queue.push(job);
  queued.add(id);
  while (queue.length > QUEUE_MAX) {
    // zuerst Vorausberechnungen verwerfen, sonst die älteste Bestellung
    const k = queue.findLastIndex((q) => !q.prio);
    const [x] = queue.splice(k >= 0 ? k : queue.length - 1, 1);
    queued.delete(x.id);
    settle(x.id, null);
    stats.dropped++;
  }
  setImmediate(pump);
}

function spawn() {
  stats.spawns++;
  childJobs = 0;
  const env = { ...process.env, WIBO_SCENE_CHILD: '1', WIBO_SCENE_IDLE_MS: String(cfg.idleMs) };
  delete env.NODE_OPTIONS;   // Heap-Grenze des Spielservers gilt hier nicht (eigene, kleinere unten)
  const c = fork(path.join(HERE, 'scenejob.js'), [], {
    env, serialization: 'advanced', stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
    // wenig Speicher: kleiner Heap, kleine junge Generation; gc nach jedem Bild (resvg-Speicher außerhalb des Heaps)
    execArgv: ['--expose-gc', '--max-old-space-size=96', '--max-semi-space-size=1', '--disable-warning=ExperimentalWarning'],
  });
  c.unref();
  c.channel?.unref?.();
  c.on('message', (msg) => onMessage(c, msg));
  c.on('exit', (code, sig) => onExit(c, code, sig));
  c.on('error', (e) => { console.warn('[szenenbild] Zeichner:', e.message); });
  return c;
}

function pump() {
  if (busy || !queue.length || !cfg.enabled) return;
  const job = queue.shift();
  queued.delete(job.id);
  if (job.mode === 'jpeg' ? jpgMem.has(job.id) : memGet(job.id)) { if (job.mode === 'jpeg') settle(job.id, jpgMem.get(job.id)); setImmediate(pump); return; }
  if (!child || childJobs >= RECYCLE_JOBS) {
    if (child) { const old = child; child = null; try { old.disconnect(); } catch { /* schon weg */ } }
    child = spawn();
  }
  childJobs++;
  stats.jobs++;
  const n = ++seq;
  busy = { ...job, n, at: Date.now(), timer: setTimeout(() => timeout(n), JOB_TIMEOUT_MS) };
  busy.timer.unref?.();
  try { child.send({ id: job.id, n, ...(job.plan.photo ? { photo: job.plan.photo } : { plan: job.plan }), w: job.w, h: job.h, mode: job.mode }); } catch (e) { finish(false, e.message); }
}

function finish(ok, err) {
  if (!busy) return;
  clearTimeout(busy.timer);
  if (!ok) {
    settle(busy.id, null);
    stats.failed++;
    failed.set(busy.id, Date.now());
    if (failed.size > 500) failed.delete(failed.keys().next().value);
    if (err) console.warn(`[szenenbild] ${busy.plan.cat}:${busy.plan.motif} nicht gezeichnet: ${err}`);
  }
  busy = null;
  setImmediate(pump);
}
function onMessage(c, msg) {
  if (c !== child || !msg || msg.ready) return;
  if (!busy || msg.id !== busy.id) return;
  if (msg.ok && msg.data) {
    const data = Buffer.from(msg.data.buffer ?? msg.data, msg.data.byteOffset ?? 0, msg.data.byteLength ?? msg.data.length);
    if (busy.mode === 'jpeg') {
      // Farbbild für Papier-Ausgaben: JPEG (beginnt mit FF D8), eigener Zwischenspeicher
      if (data.length > 4 && data[0] === 0xff && data[1] === 0xd8) {
        jpgPut(busy.id, data);
        stats.done++;
        const ms = Date.now() - busy.at;
        stats.ms += ms; stats.maxMs = Math.max(stats.maxMs, ms);
        if (Number.isFinite(msg.rss)) stats.childRss = Math.max(stats.childRss, msg.rss);
        settle(busy.id, data);
        finish(true);
        return;
      }
      finish(false, 'kein JPEG');
      return;
    }
    if (data.length === Math.ceil(busy.w / 4) * busy.h) {
      memPut(busy.id, { w: busy.w, h: busy.h, mode: busy.mode, data, uri: null });
      diskPut(busy.id, busy.w, busy.h, busy.mode, data);
      stats.done++;
      const ms = Date.now() - busy.at;
      stats.ms += ms; stats.maxMs = Math.max(stats.maxMs, ms);
      if (Number.isFinite(msg.rss)) stats.childRss = Math.max(stats.childRss, msg.rss);
      finish(true);
      return;
    }
    finish(false, 'falsche Größe');
    return;
  }
  finish(false, msg.error ?? 'unbekannt');
}
function onExit(c, code, sig) {
  if (c !== child) return;
  child = null;
  // mitten in einer Arbeit beendet: Absturz (Panic in resvg) – nur dieses Bild sperren
  if (busy) { stats.crashes++; finish(false, `Zeichner beendet (${sig ?? code})`); }
}
function timeout(n) {
  if (!busy || busy.n !== n) return;
  stats.timeouts++;
  const c = child;
  child = null;
  try { c?.kill('SIGKILL'); } catch { /* egal */ }
  finish(false, 'Zeitüberschreitung');
}

/** Alles fertig? (Tests) – wartet höchstens ms */
export async function sceneIdle(ms = 30_000) {
  const t0 = Date.now();
  while ((busy || queue.length) && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 20));
  return !busy && !queue.length;
}
/** Zeichner beenden und Speicher leeren (Tests) */
export function sceneReset({ keepDisk = true } = {}) {
  queue.length = 0; queued.clear(); failed.clear();
  if (busy) { clearTimeout(busy.timer); busy = null; }
  if (child) { const c = child; child = null; try { c.kill(); } catch { /* egal */ } }
  mem.clear(); memBytes = 0; plans.clear(); newsRefs.clear(); photos.clear(); jpgMem.clear(); jpgBytes = 0;
  for (const id of [...waiters.keys()]) settle(id, null);
  if (!keepDisk) { const d = diskDir(); if (d) try { fs.rmSync(d, { recursive: true, force: true }); diskOk = null; } catch { /* egal */ } }
  for (const k of Object.keys(stats)) stats[k] = 0;
}
/** Zustand für Diagnose und Spielleitung */
export const sceneUsage = () => ({ on: cfg.enabled, mem: mem.size, memBytes, jpg: jpgMem.size, jpgBytes, queue: queue.length, busy: !!busy, child: !!child, pid: child?.pid ?? null, failed: failed.size, ...stats });
