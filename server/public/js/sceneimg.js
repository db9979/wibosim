// Fotos der Szenen der Bevölkerung (Server: src/imagescene.js): Karte Kennung → Datei beim Start laden (GET /api/sceneimg),
// Rundruf sceneImg einarbeiten und offene Szenen (figure[data-scene-ref], art/scenephoto.js) ohne Neuzeichnen tauschen.
// Lädt ein Foto nicht, kommt die Zeichnung zurück; nach einer Minute versucht die nächste Darstellung es wieder.
// Einstellung „Fotos vom Bildmodell“ (ill.js genUsable) gilt auch hier. Ereignis wibo:sceneimg für das Kopfbild „Mein Tag“.
import { on } from './net.js';
import { genUsable } from './art/ill.js';
import { setSceneGate, setSceneImgs, setSceneImg, sceneRefresh } from './art/scenephoto.js';

const FAILED = new Map();   // Datei → Zeitpunkt des Ladefehlers
const FAIL_MS = 60_000;
function usable(f) {
  const t = FAILED.get(f);
  if (t !== undefined && Date.now() - t < FAIL_MS) return false;
  if (t !== undefined) FAILED.delete(f);
  return genUsable(f);
}

async function load() {
  try {
    const r = await fetch('/api/sceneimg', { headers: { accept: 'application/json' } });
    if (!r.ok) return;
    const j = await r.json();
    setSceneImgs(j?.map ?? {});
    sceneRefresh();
    changedNow();
  } catch { /* ohne Fotos bleiben die Zeichnungen */ }
}

/** andere Stellen mit Szenenfotos (Kopfbild „Mein Tag“, today.js) neu zeichnen lassen */
const changedNow = () => document.dispatchEvent(new CustomEvent('wibo:sceneimg'));

let inited = false;
export function initSceneImg() {
  if (inited) return;
  inited = true;
  setSceneGate(usable);
  addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('scene-gimg')) return;
    FAILED.set(img.dataset.sceneFile, Date.now());
    sceneRefresh(img.closest('figure[data-scene-ref]')?.dataset.sceneRef ?? null);
  }, true);
  on('sceneImg', (m) => {
    if (typeof m?.ref !== 'string') return;
    setSceneImg(m.ref, m.file ?? null);
    sceneRefresh(m.ref);
    changedNow();
  });
  document.addEventListener('wibo:genphoto', () => sceneRefresh());
  load();
}
