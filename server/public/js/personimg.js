// Porträtfotos erfundener Figuren (Server: src/imageperson.js): Karte Kennung → {ernst, freundlich?, besorgt?} beim Start
// laden (GET /api/personimg), Rundruf personImg einarbeiten und offene Plaketten (data-pid) ohne Neuzeichnen aktualisieren.
// Lädt ein Foto nicht, verschwindet es und die Zeichnung darunter bleibt; nach einer Minute versucht die nächste
// Darstellung es wieder. Einstellung „Fotos vom Bildmodell“ (ill.js genUsable) gilt auch hier. Spieler-Avatare nie.
import { on } from './net.js';
import { genUsable } from './art/ill.js';
import { setPhotoGate, setPersonImgs, setPersonImg, photoImgById } from './art/personphoto.js';

const FAILED = new Map();   // Datei → Zeitpunkt des Ladefehlers
const FAIL_MS = 60_000;
function usable(f) {
  const t = FAILED.get(f);
  if (t !== undefined && Date.now() - t < FAIL_MS) return false;
  if (t !== undefined) FAILED.delete(f);
  return genUsable(f);
}

/** offene Plaketten einer Person (oder aller) neu belegen: Foto dazu, weg oder anderer Ausdruck */
function repaint(id = null) {
  const sel = id ? `[data-pid="${CSS.escape(id)}"]` : '[data-pid]';
  for (const el of document.querySelectorAll(sel)) {
    const old = el.querySelector(':scope > img.ppl-ph');
    const html = photoImgById(el.dataset.pid, el.dataset.px, Number(el.dataset.ps));
    if (old && html && old.outerHTML === html) continue;
    old?.remove();
    if (html) el.insertAdjacentHTML('beforeend', html);
  }
}

async function load() {
  try {
    const r = await fetch('/api/personimg', { headers: { accept: 'application/json' } });
    if (!r.ok) return;
    const j = await r.json();
    setPersonImgs(j?.persons ?? {});
    repaint();
  } catch { /* ohne Fotos bleiben die Zeichnungen */ }
}

let inited = false;
export function initPersonImg() {
  if (inited) return;
  inited = true;
  setPhotoGate(usable);
  addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('ppl-ph')) return;
    const f = (img.getAttribute('src') ?? '').split('/').pop();
    if (f) FAILED.set(f, Date.now());
    img.remove();
  }, true);
  on('personImg', (m) => {
    if (typeof m?.id !== 'string') return;
    setPersonImg(m.id, m.img);
    repaint(m.id);
  });
  document.addEventListener('wibo:genphoto', () => repaint());
  load();
}
