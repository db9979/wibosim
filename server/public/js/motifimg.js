// Motivfotos (Server: src/imagemotif.js, Art „Motive“): Karte Kennung „<Kategorie>:<Motiv>“ → Datei beim Start laden
// (GET /api/motifimg), Rundruf motifImg einarbeiten und offene Bilder (Pressemitteilungen, Posteingang, Gesetzesvorlage;
// .ill[data-motif], art/ill.js motifRefresh) ohne Neuzeichnen der Seite tauschen. Lädt ein Foto nicht, kommt die Zeichnung
// zurück (ill.js); die Einstellung „Fotos vom Bildmodell“ gilt auch hier.
import { on } from './net.js';
import { setMotifSource, motifRefresh } from './art/ill.js';

let M = {};   // Kennung → Datei
const FILE_RE = /^[0-9a-f]{64}\.jpg$/;

async function load() {
  try {
    const r = await fetch('/api/motifimg', { headers: { accept: 'application/json' } });
    if (!r.ok) return;
    const j = await r.json();
    M = j?.map && typeof j.map === 'object' ? { ...j.map } : {};
    motifRefresh();
  } catch { /* ohne Fotos bleiben die Zeichnungen */ }
}

let inited = false;
export function initMotifImg() {
  if (inited) return;
  inited = true;
  setMotifSource((k) => { const f = M[k]; return typeof f === 'string' && FILE_RE.test(f) ? f : null; });
  on('motifImg', (m) => {
    if (typeof m?.key !== 'string') return;
    if (typeof m.file === 'string' && FILE_RE.test(m.file)) M[m.key] = m.file; else delete M[m.key];
    motifRefresh(m.key);
  });
  document.addEventListener('wibo:genphoto', () => motifRefresh());
  load();
}
