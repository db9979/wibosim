// Fotos zu den Szenen der Bevölkerung (Bildmodell, Art „Szenen“, server/src/imagescene.js): Zuordnung Kennung → Foto vom
// Server (GET /api/sceneimg, Rundruf sceneImg) und Darstellung im Rahmen der gezeichneten Szene (pplui.js volkSceneHtml).
// Gibt es zur Kennung der Szene (art/scenespec.js) ein Foto und sind „Fotos vom Bildmodell“ an, steht das Foto da (gleicher
// Rahmen und gleiches Seitenverhältnis, lazy, Bildunterschrift mit „KI-Bild“), sonst die Zeichnung. Lädt das Foto nicht,
// kommt die Zeichnung zurück; nach einer Minute versucht die nächste Darstellung das Foto wieder.
import { genUsable } from './ill.js';
import { api, on } from '../net.js';
import { esc } from '../util.js';

const hasDom = typeof document !== 'undefined';
let M = null;           // Kennung → Datei; null = noch nicht geladen
let loading = false, loadedAt = 0;
const RELOAD_MS = 60_000;
const fail = new Map();  // Datei → Zeitpunkt des Ladefehlers
const FAIL_MS = 60_000;
const figs = new Map();  // Kennung → {svg, cap, capPhoto} der zuletzt gezeigten Szene (Rückfall, Aktualisieren ohne Neuladen)

async function load() {
  if (loading || !hasDom) return;
  loading = true; loadedAt = Date.now();
  try { const r = await api('/api/sceneimg', { auth: false, feedback: false }); M = r?.map && typeof r.map === 'object' ? { ...r.map } : {}; refresh(); } catch { /* ohne Fotos */ } finally { loading = false; }
}
if (hasDom) on('sceneImg', (m) => {
  if (typeof m?.ref !== 'string') return;
  M ??= {};
  if (m.file) M[m.ref] = m.file; else delete M[m.ref];
  refresh(m.ref);
});

/** Foto zur Kennung, wenn zeigbar (Einstellung an, nicht eben fehlgeschlagen) – sonst null */
export function sceneFile(ref) {
  if (M === null && Date.now() - loadedAt > RELOAD_MS) load();
  const f = M?.[ref] ?? null;
  if (!f || !genUsable(f)) return null;
  const t = fail.get(f);
  if (t !== undefined && Date.now() - t < FAIL_MS) return null;
  return f;
}

const inner = (ref, e) => {
  const f = sceneFile(ref);
  return f
    ? `<img class="scene-gimg" src="/img/gen/${esc(f)}" alt="${esc(e.capPhoto)}" loading="lazy" decoding="async" draggable="false" data-scene-file="${esc(f)}"><figcaption class="small muted">${esc(e.capPhoto)} · KI-Bild</figcaption>`
    : `${e.svg}<figcaption class="small muted">${esc(e.cap)}</figcaption>`;
};
/**
 * Szene im Rahmen: Foto zur Kennung oder die Zeichnung. ref: Kennung (scenespec.js), svg: gezeichnete Szene, cap:
 * Bildunterschrift der Zeichnung, capPhoto: Bildunterschrift des Fotos (ohne „KI-Bild“), cls: zusätzliche Klasse
 */
export function sceneFigHtml(ref, { svg, cap, capPhoto, cls = '' }) {
  const e = { svg, cap, capPhoto: capPhoto ?? cap };
  figs.set(ref, e);
  if (figs.size > 50) figs.delete(figs.keys().next().value);
  return `<figure class="mood-scene${cls ? ` ${cls}` : ''}" data-scene-ref="${esc(ref)}">${inner(ref, e)}</figure>`;
}

/** offene Szenen neu setzen (Foto neu da, verworfen, Liste geladen) */
function refresh(only = null) {
  if (!hasDom) return;
  for (const el of document.querySelectorAll('figure[data-scene-ref]')) {
    const ref = el.dataset.sceneRef;
    if (only && ref !== only) continue;
    const e = figs.get(ref);
    if (!e) continue;
    const want = sceneFile(ref), has = el.querySelector('img.scene-gimg')?.dataset.sceneFile ?? null;
    if (want !== has) el.innerHTML = inner(ref, e);
  }
}
// Foto lädt nicht: Zeichnung zurück
if (hasDom) {
  addEventListener('error', (ev) => {
    const img = ev.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('scene-gimg')) return;
    fail.set(img.dataset.sceneFile, Date.now());
    const el = img.closest('figure[data-scene-ref]'), e = el && figs.get(el.dataset.sceneRef);
    if (e) el.innerHTML = inner(el.dataset.sceneRef, e);
  }, true);
  document.addEventListener('wibo:genphoto', () => refresh());
}
