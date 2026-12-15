// PDF-Satz im Worker-Thread (pdfjob.js startet ihn bei Bedarf und beendet ihn nach einer Weile ohne Arbeit). Der Satz
// (pdfkit, Probelauf und Echtlauf) kostet je Unterlage 0,1–0,7 s Rechenzeit; im Worker läuft er auf einem anderen Kern
// und blockiert den Spielserver nie. Die Modelle kommen fertig als JSON (Spielstand liest nur der Hauptthread).
// Nachricht {id, kind, model, dev, imgs: {Schlüssel: Uint8Array}} → {id, ok, pdf (Uint8Array), pages, ms} bzw. {id, ok: false, error}.
import { parentPort } from 'node:worker_threads';
import { renderInline } from './pdfjob.js';

parentPort.on('message', async (msg) => {
  const t = performance.now();
  try {
    const r = await renderInline(msg.kind, msg.model, { dev: msg.dev, imgs: msg.imgs ?? {} });
    const pdf = new Uint8Array(r.pdf.buffer, r.pdf.byteOffset, r.pdf.byteLength);
    const copy = pdf.slice();   // eigener Speicher, damit er übertragen (statt kopiert) werden kann
    parentPort.postMessage({ id: msg.id, ok: true, pdf: copy, pages: r.pages, ms: Math.round(performance.now() - t) }, [copy.buffer]);
  } catch (e) {
    parentPort.postMessage({ id: msg.id, ok: false, error: String(e?.message ?? e).slice(0, 200) });
  }
});
