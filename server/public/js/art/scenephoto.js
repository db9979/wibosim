// Fotos zu den Szenen der Bevölkerung (Bildmodell, Art „Szenen“, server/src/imagescene.js): Zuordnung Kennung → Foto und
// Darstellung im Rahmen der gezeichneten Szene (pplui.js volkSceneHtml). Ohne DOM nutzbar; laden, Rundruf sceneImg und
// Ladefehler verdrahtet js/sceneimg.js (setSceneGate, setSceneImgs, setSceneImg, sceneRefresh).
// Gibt es zur Kennung der Szene (art/scenespec.js) ein Foto und sind „Fotos vom Bildmodell“ an, steht das Foto da (gleicher
// Rahmen und gleiches Seitenverhältnis, lazy, Bildunterschrift mit „KI-Bild“), sonst die Zeichnung. Lädt das Foto nicht,
// kommt die Zeichnung zurück.
import { esc } from '../util.js';

let M = {};                // Kennung → Datei
let gate = () => false;    // Foto zeigbar? (Einstellung, Ladefehler; js/sceneimg.js) – ohne Verdrahtung nie
const figs = new Map();    // Kennung → {svg, cap, capPhoto} der zuletzt gezeigten Szene (Rückfall, Aktualisieren ohne Neuladen)

export function setSceneGate(fn) { gate = typeof fn === 'function' ? fn : () => false; }
export function setSceneImgs(map) { M = map && typeof map === 'object' ? { ...map } : {}; }
export function setSceneImg(ref, file) { if (file) M[ref] = file; else delete M[ref]; }

/** Foto zur Kennung, wenn zeigbar – sonst null */
export function sceneFile(ref) {
  const f = M[ref] ?? null;
  return f && /^[0-9a-f]{64}\.jpg$/.test(f) && gate(f) ? f : null;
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

/** offene Szenen neu setzen (Foto neu da, verworfen, Liste geladen, Ladefehler, Einstellung umgeschaltet); only: nur diese Kennung */
export function sceneRefresh(only = null) {
  if (typeof document === 'undefined') return;
  for (const el of document.querySelectorAll('figure[data-scene-ref]')) {
    const ref = el.dataset.sceneRef;
    if (only && ref !== only) continue;
    const e = figs.get(ref);
    if (!e) continue;
    const want = sceneFile(ref), has = el.querySelector('img.scene-gimg')?.dataset.sceneFile ?? null;
    if (want !== has) el.innerHTML = inner(ref, e);
  }
}
