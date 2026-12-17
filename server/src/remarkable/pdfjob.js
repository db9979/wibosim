// PDF-Satz außerhalb des Hauptthreads: ein Worker-Thread (pdfworker.js) setzt alle Unterlagen nacheinander. Der
// Hauptthread baut nur die Modelle (Spielstand lesen, wenige Millisekunden) und wartet asynchron. Fällt der Worker aus
// (Absturz, Speicher), setzt der nächste Auftrag einen neuen auf; geht gar kein Worker, wird im Hauptthread gesetzt.
// Nach IDLE_MS ohne Auftrag endet der Worker (Speicher frei auf dem Raspberry Pi). Je Auftrag ein Zeitlimit.
import { Worker } from 'node:worker_threads';
import { kurierPdf, wochenplanPdf } from './pdf.js';
import { DRAW } from './mappen.js';
import { FORM_DRAW } from './formulare.js';
import { handbuchPdf } from './handbuch.js';

const IDLE_MS = 60_000;
const JOB_MS = 60_000;
/** längeres Zeitlimit für große Unterlagen (Handbuch: über 300 Seiten, auf dem Raspberry Pi neben dem Spiel langsam) */
export const JOB_MS_OF = { handbuch: 5 * 60_000 };

/** Satz im aktuellen Thread (Worker selbst, Rückfall, Tests) */
export async function renderInline(kind, model, { dev = 'move', imgs = {} } = {}) {
  if (kind === 'kurier') {
    const im = {};
    for (const [k, v] of Object.entries(imgs ?? {})) if (v) im[k] = Buffer.isBuffer(v) ? v : Buffer.from(v.buffer, v.byteOffset, v.byteLength);
    return kurierPdf(model, { dev, imgs: im });
  }
  if (kind === 'woche') return wochenplanPdf(model, { dev });
  if (kind === 'handbuch') return handbuchPdf(model, { dev });
  const fn = DRAW[kind] ?? FORM_DRAW[kind];
  if (!fn) throw new Error(`Unbekannte Unterlage ${kind}`);
  return fn(model, { dev });
}

let worker = null, idle = null, seq = 0;
const waiting = new Map();   // id → {resolve, reject, timer}
export const jobStats = { worker: 0, inline: 0, restarts: 0, ms: 0, maxMs: 0 };
let disabled = false;

function stop() {
  const w = worker;
  worker = null;
  if (w) w.terminate().catch(() => {});
}
function failAll(err) {
  for (const [id, x] of waiting) { clearTimeout(x.timer); x.reject(err); waiting.delete(id); }
}
function ensure() {
  if (worker) return worker;
  try {
    const w = new Worker(new URL('./pdfworker.js', import.meta.url));
    w.unref();
    w.on('message', (m) => {
      const x = waiting.get(m.id);
      if (!x) return;
      waiting.delete(m.id);
      clearTimeout(x.timer);
      if (m.ok) {
        jobStats.worker++; jobStats.ms += m.ms; jobStats.maxMs = Math.max(jobStats.maxMs, m.ms);
        x.resolve({ pdf: Buffer.from(m.pdf.buffer, m.pdf.byteOffset, m.pdf.byteLength), pages: m.pages, ms: m.ms });
      } else x.reject(new Error(m.error));
      if (!waiting.size) { clearTimeout(idle); idle = setTimeout(stop, IDLE_MS); idle.unref?.(); }
    });
    w.on('error', (e) => { if (worker === w) { worker = null; jobStats.restarts++; } failAll(e); });
    w.on('exit', () => { if (worker === w) worker = null; if (waiting.size) failAll(new Error('PDF-Worker beendet')); });
    worker = w;
    return w;
  } catch {
    disabled = true;
    return null;
  }
}

/**
 * Unterlage setzen – im Worker, sonst im Hauptthread. imgs: {Schlüssel: Buffer} (nur Kurier).
 * @returns {Promise<{pdf: Buffer, pages: number}>}
 */
export function renderPdf(kind, model, { dev = 'move', imgs = {}, inline = false } = {}) {
  if (inline || disabled || process.env.RM_PDF_INLINE === '1') { jobStats.inline++; return renderInline(kind, model, { dev, imgs }); }
  const w = ensure();
  if (!w) { jobStats.inline++; return renderInline(kind, model, { dev, imgs }); }
  clearTimeout(idle);
  const id = ++seq;
  const im = {};
  for (const [k, v] of Object.entries(imgs ?? {})) if (v) im[k] = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('PDF-Satz: Zeitlimit')); stop(); }, JOB_MS_OF[kind] ?? JOB_MS);
    timer.unref?.();
    waiting.set(id, { resolve, reject, timer });
    try { w.postMessage({ id, kind, model, dev, imgs: im }); } catch (e) { clearTimeout(timer); waiting.delete(id); reject(e); }
  });
}

/** Worker beenden (Tests, Herunterfahren) */
export function stopPdfWorker() { clearTimeout(idle); stop(); }
