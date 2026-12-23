// Firmenszenen (Server: src/imagefirm.js, Art „Firmenszenen“, Paket 3 „Firmenbilder“): Fotos aus dem Inneren der eigenen
// Firma als schmales Kopfbild der Bereiche (Geschäft, Personal, Vorstand & Aufsicht, Hauptversammlung, Wachstum) sowie der
// Tarifrunde (Blick in die Halle); Tippen öffnet die Großansicht. Die Fotos gelten je Branche, Stufe und Motiv (Symbolbild),
// nicht je Firma. Karte Kennung → Datei und die Kennungen der eigenen Firma lädt GET /api/firmimg?sym=; der Rundruf
// firmSceneImg ergänzt oder entfernt einzelne Fotos. Ohne Foto, bei ausgeschalteter Einstellung „Fotos vom Bildmodell“
// (ill.js genUsable) oder wenn ein Foto nicht lädt, steht nichts da – die Seite bleibt wie ohne Bildmodell.
import { on } from './net.js';
import { genUsable } from './art/ill.js';
import { openModal } from './ui.js';
import { esc } from './util.js';
import { pplPic } from './art/pplui.js';   // Porträts der Schlüsselpersonen (Fotos vom Bildmodell, falls da)

const FILE_RE = /^[0-9a-f]{64}\.jpg$/;
const RELOAD_MS = 10 * 60_000;
const FAIL_MS = 60_000;
/** Bildunterschrift je Motiv */
export const SCENE_LABEL = {
  halle: 'Arbeitsalltag', produkt: 'Produkt', belegschaft: 'Belegschaft', vorstand: 'Sitzung', hv: 'Hauptversammlung',
  spatenstich: 'Spatenstich', markteinfuehrung: 'Markteinführung', logistik: 'Lager und Logistik',
};
/** Kopfbild je Bereich/Unterreiter (das Cockpit zeigt den Firmensitz groß) */
export const AREA_SCENE = {
  'vorstand/sitzung': 'vorstand', 'vorstand/hv': 'hv',
  'geschaeft/produkte': 'produkt', 'geschaeft/kunden': 'markteinfuehrung', 'geschaeft/einkauf': 'logistik',
  'personal/belegschaft': 'belegschaft', 'personal/tarif': 'halle', 'berichte/wachstum': 'spatenstich',
};

let M = {};                                  // Kennung → Datei
let SC = { key: null, sym: null, scenes: {}, at: 0 };   // Kennungen der eigenen Firma je Motiv
let busy = false;
let rerender = () => {};
const FAILED = new Map();                    // Datei → Zeitpunkt des Ladefehlers

const usable = (f) => {
  const t = FAILED.get(f);
  if (t !== undefined && Date.now() - t < FAIL_MS) return false;
  if (t !== undefined) FAILED.delete(f);
  return genUsable(f);
};
/** Merkmal, an dem sich Branche, Stufe oder Hauptversammlung ändern können (dann Kennungen neu laden) */
const keyOf = (f) => `${f.symbol}|${f.sector}|${f.status}|${f.growth?.shown ?? 0}|${(f.employees ?? 0) >= 60 ? 1 : 0}`;

async function load(f) {
  if (busy) return;
  busy = true;
  const key = keyOf(f);
  try {
    const r = await fetch(`/api/firmimg?sym=${encodeURIComponent(f.symbol)}`, { headers: { accept: 'application/json' } });
    if (r.ok) {
      const j = await r.json();
      M = j?.map && typeof j.map === 'object' ? { ...j.map } : {};
      SC = { key, sym: f.symbol, scenes: j?.scenes && typeof j.scenes === 'object' ? j.scenes : {}, at: Date.now() };
      if (Object.keys(SC.scenes).some((m) => M[SC.scenes[m]])) rerender();
    } else SC = { key, sym: f.symbol, scenes: {}, at: Date.now() };
  } catch { SC = { key, sym: f.symbol, scenes: {}, at: Date.now() }; } finally { busy = false; }
}

/** Datei des Fotos zum Motiv der Firma oder null (lädt die Kennungen nach, wenn nötig) */
export function sceneFile(f, motif) {
  if (!f?.symbol) return null;
  if (SC.key !== keyOf(f) || Date.now() - SC.at > RELOAD_MS) { load(f); if (SC.sym !== f.symbol) return null; }
  const file = M[SC.scenes?.[motif]];
  return typeof file === 'string' && FILE_RE.test(file) && usable(file) ? file : null;
}

/** Porträts der Schlüsselpersonen (am Tisch der Sitzung); Spieler behalten ihren Avatar und stehen hier nicht */
function facesHtml(f) {
  const keys = (f?.depth?.keys ?? []).filter((k) => k?.name).slice(0, 4);
  if (!keys.length) return '';
  return `<span class="fsc-faces" aria-label="Am Tisch">${keys.map((k) => pplPic(k.name, { size: 28, role: k.role, mood: k.poach ? 'worried' : 'neutral', label: k.name })).join('')}</span>`;
}

/**
 * Foto als Kopfbild eines Bereichs (kind 'banner') oder als kleines Vorschaubild (kind 'thumb'); ohne Foto ''.
 * Tippen öffnet die Großansicht.
 */
export function sceneHtml(f, motif, kind = 'banner') {
  const file = sceneFile(f, motif);
  if (!file) return '';
  const lbl = SCENE_LABEL[motif] ?? 'Foto';
  const img = `<img class="fsc-img" src="/img/gen/${esc(file)}" alt="" loading="lazy" decoding="async" draggable="false">`;
  const btn = (inner, cls) => `<button type="button" class="${cls}" data-fsc-big="${esc(file)}" data-fsc-lbl="${esc(lbl)}" aria-label="${esc(`Foto groß ansehen: ${lbl}`)}">${inner}</button>`;
  if (kind === 'thumb') {
    return `<figure class="fsc fsc-thumb" data-gen-box="" data-fsc="${esc(motif)}">${btn(img, 'fsc-pic')}
      <figcaption class="small"><b>Einblick: ${esc(lbl)}</b><span class="muted">Symbolbild für Branche und Größe · KI-Bild</span>${btn('Groß ansehen', 'linkish fsc-more')}</figcaption></figure>`;
  }
  return `<figure class="fsc fsc-banner" data-gen-box="" data-fsc="${esc(motif)}">${btn(img, 'fsc-pic')}
    <figcaption class="small"><span>${esc(lbl)} <span class="fsc-src">· Symbolbild, KI-Bild</span></span>${motif === 'vorstand' ? facesHtml(f) : ''}</figcaption></figure>`;
}
/** Kopfbild zum Bereich/Unterreiter (Pfad „bereich/unter“) oder '' */
export function areaSceneHtml(f, path) {
  const m = AREA_SCENE[path];
  return m ? sceneHtml(f, m, 'banner') : '';
}

function openBig(file, lbl) {
  if (!FILE_RE.test(file)) return;
  openModal(`<h2>${esc(lbl)}</h2><figure class="fsc-big"><img src="/img/gen/${esc(file)}" alt="${esc(`Foto: ${lbl}`)}" decoding="async" draggable="false">
    <figcaption class="small muted">Symbolbild für Branche und Größe der Firma, erzeugt vom Bildmodell. Personen und Orte sind erfunden.</figcaption></figure>`, { wide: true, cls: 'fsc-dlg' });
}

let inited = false;
/** opt.render: Firmenseite neu zeichnen (nach dem Laden oder einem Rundruf) */
export function initFirmScene(opt = {}) {
  if (typeof opt.render === 'function') rerender = opt.render;
  if (inited) return;
  inited = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-fsc-big]');
    if (b) openBig(b.dataset.fscBig, b.dataset.fscLbl ?? 'Foto');
  });
  addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('fsc-img')) return;
    const f = (img.getAttribute('src') ?? '').split('/').pop();
    if (f) FAILED.set(f, Date.now());
    (img.closest('[data-gen-box]') ?? img).remove();
  }, true);
  on('firmSceneImg', (m) => {
    if (typeof m?.ref !== 'string') return;
    if (typeof m.file === 'string' && FILE_RE.test(m.file)) M[m.ref] = m.file; else delete M[m.ref];
    if (Object.values(SC.scenes ?? {}).includes(m.ref)) rerender();
  });
  document.addEventListener('wibo:genphoto', () => rerender());
}
