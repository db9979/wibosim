// Bilder der eigenen Firma (Server: src/imagefirm.js, src/imageserie.js, Art „Firmenszenen“): Kopfbild der Bereiche, große
// Produktbilder, dazu die ruhige Fläche in Firmenfarbe, die überall gilt, wo ein Foto fehlt oder nicht lädt. Karte
// Kennung → Datei und die Kennungen der Firma lädt GET /api/firmimg?sym=; der Rundruf firmSceneImg ergänzt oder entfernt
// einzelne Fotos. Je Motiv gilt das eigene Foto, sonst das eigene einer früheren Stufe, sonst das gemeinsame der Branche.
//
// Ein Stil: Ist das Bildmodell an, steht ohne Foto die Fläche mit Logo da, nie eine Zeichnung. Ist es aus (Server oder
// Geräteeinstellung „Fotos vom Bildmodell“), entfallen Kopf- und Produktbilder, und den Firmensitz zeichnet karte.js.
// Das Logo liegt als eigene Ebene unten links über dem Bild (dort bleibt das Foto laut Beschreibung ruhig), nie im Foto.
import { on } from './net.js';
import { genOn, genUsable, photoSrc } from './art/ill.js';
import { openModal } from './ui.js';
import { esc, store } from './util.js';
import { logo, markSvg, markColor } from './logos.js';
import { pplPic } from './art/pplui.js';   // Schlüsselpersonen (Foto, sonst Initialen)

const FILE_RE = /^[0-9a-f]{64}\.jpg$/;
const RELOAD_MS = 10 * 60_000;
const FAIL_MS = 60_000;
/** Bildunterschrift je Motiv */
export const SCENE_LABEL = {
  halle: 'Arbeitsalltag', produkt: 'Produkt', belegschaft: 'Das Team', vorstand: 'Sitzung des Vorstands', hv: 'Hauptversammlung',
  spatenstich: 'Spatenstich', markteinfuehrung: 'Markteinführung', logistik: 'Lager und Logistik',
};
/** Kopfbild je Bereich/Unterreiter (das Cockpit zeigt den Firmensitz groß, „Produkte“ die Produktbilder) */
export const AREA_SCENE = {
  'vorstand/sitzung': 'vorstand',   // während der Hauptversammlung: Motiv 'hv'
  'geschaeft/kunden': 'markteinfuehrung', 'geschaeft/einkauf': 'logistik', 'geschaeft/lage': 'halle',
  'personal/belegschaft': 'belegschaft', 'berichte/wachstum': 'spatenstich',
};
/** Angezeigte Breite je Verwendung (sizes); Produktbilder am Handy etwas kleiner angegeben: drei auf einer Seite */
const SIZES = { banner: '100vw', prod: '(max-width: 760px) 66vw, 400px', big: '(max-width: 960px) 100vw, 1100px' };

let M = {}, W = {};                          // Kennung → Datei, Datei → Breite
const EMPTY = { key: null, sym: null, scenes: {}, products: {}, at: 0 };
let SC = EMPTY;                              // Kennungen der eigenen Firma
let busy = false;
let rerender = () => {};
const FAILED = new Map();                    // Datei → Zeitpunkt des Ladefehlers

// ---------------------------------------------------------------- Bildmodell an?
// Vor der ersten Antwort gilt der letzte Stand dieses Geräts (sonst „an“), damit beim Öffnen nichts umspringt.
const MODEL = 'firmImgModel';
let model = null;
const modelNow = () => (model ??= { hq: true, sc: true, ...(store.get(MODEL, null) ?? {}) });
function setModel(m) { const old = modelNow(); if (old.hq === m.hq && old.sc === m.sc) return false; model = m; store.set(MODEL, m); return true; }
/** Kommen Fotos (Firmensitz: kind 'hq', sonst Szenen und Produkte)? Dann nie eine Zeichnung zeigen */
export const photosOn = (kind = 'sc') => genOn() && !!modelNow()[kind];

// ---------------------------------------------------------------- Bausteine
const optOf = (f) => ({ mark: f.mark ?? null, sector: f.sector });
/** Logo der Firma: notiert wie überall im Spiel, sonst als Kachel aus dem Pool (eigenes Logo, wenn hochgeladen) */
export const firmMark = (f, size = 40) => (f.status === 'listed' && f.symbol ? logo(f.symbol, { size, name: f.name }) : `<svg class="tlogo firm-logo" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true" focusable="false">${markSvg(f.symbol ?? f.sym, f.name ?? '', optOf(f))}</svg>`);
/**
 * Verlauf aus der Firmenfarbe [hell oben rechts, dunkel unten links]: gleicher Farbton, feste Helligkeit – so ist jede Farbe als
 * Firmenfarbe zu erkennen (auch ein graues Braun) und weiße Schrift links unten immer lesbar (mindestens 4,5:1)
 */
export function calmColors(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex ?? '')) ?? [0, '3b5b86'];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo, l = (hi + lo) / 2;
  const h = d ? Math.round((60 * (hi === r ? (g - b) / d + 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4)) % 360) : 215;
  const s = Math.round(100 * Math.min(0.62, Math.max(0.24, d ? d / (1 - Math.abs(2 * l - 1)) : 0)));
  return [`hsl(${h} ${s}% 37%)`, `hsl(${h} ${s}% 21%)`];
}
/** ruhige Fläche in Firmenfarbe; o: {logo: Größe des Logos (0 = ohne), cls} */
export function calmHtml(f, { logo: size = 0, cls = '' } = {}) {
  let c = null;
  try { c = markColor(f.symbol ?? f.sym, f.name ?? '', { ...optOf(f), noImg: true }); } catch { /* Ersatzfarbe */ }
  const [a, b] = calmColors(c);
  return `<span class="fcalm${cls ? ` ${cls}` : ''}" style="--fa:${a};--fb:${b}" aria-hidden="true">${size ? firmMark(f, size) : ''}</span>`;
}

// ---------------------------------------------------------------- Daten
const usable = (f) => {
  const t = FAILED.get(f);
  if (t !== undefined && Date.now() - t < FAIL_MS) return false;
  if (t !== undefined) FAILED.delete(f);
  return genUsable(f);
};
/** Merkmal, an dem sich Kennungen ändern können (Branche, Stufe, Hauptversammlung, Produkte und ihre Namen) */
const keyOf = (f) => `${f.symbol}|${f.sector}|${f.status}|${f.growth?.shown ?? 0}|${(f.employees ?? 0) >= 60 ? 1 : 0}|${(f.depth?.products ?? []).map((x) => `${x.id}:${x.name}`).join(',')}`;
const obj = (x) => (x && typeof x === 'object' ? x : {});

async function load(f) {
  if (busy) return;
  busy = true;
  const key = keyOf(f), next = { ...EMPTY, key, sym: f.symbol, at: Date.now() };
  let draw = SC.sym !== f.symbol;
  try {
    const r = await fetch(`/api/firmimg?sym=${encodeURIComponent(f.symbol)}`, { headers: { accept: 'application/json' } });
    if (r.ok) {
      const j = await r.json();
      M = { ...obj(j?.map) }; W = { ...obj(j?.w) };
      SC = { ...next, scenes: obj(j?.scenes), products: obj(j?.products) };
      setModel({ hq: !!j?.hq, sc: !!(j?.on && j?.model) });
      draw = true;
    } else SC = next;
  } catch { SC = next; } finally { busy = false; }
  if (draw) rerender();   // patch() ändert nur, was anders ist
}
/** Kennungen der Firma bereit? (lädt sie nach, wenn nötig) */
export function ready(f) {
  if (!f?.symbol) return false;
  if (SC.key !== keyOf(f) || Date.now() - SC.at > RELOAD_MS) load(f);
  return SC.sym === f.symbol;
}
const firstFile = (refs) => {
  for (const ref of [].concat(refs ?? [])) { const x = M[ref]; if (typeof x === 'string' && FILE_RE.test(x) && usable(x)) return { file: x, own: !ref.startsWith('firmszene|') }; }
  return null;
};
/** Foto zum Motiv der Firma: {file, own (eigenes, nicht gemeinsames)} oder null */
export const scenePhoto = (f, motif) => (ready(f) ? firstFile(SC.scenes[motif]) : null);
export const sceneFile = (f, motif) => scenePhoto(f, motif)?.file ?? null;

// ---------------------------------------------------------------- Kopfbild eines Bereichs
/** Schlüsselpersonen (am Tisch der Sitzung); Spieler stehen hier nicht */
function facesHtml(f) {
  const keys = (f?.depth?.keys ?? []).filter((k) => k?.name).slice(0, 4);
  if (!keys.length) return '';
  return `<span class="fsc-faces" aria-label="Am Tisch">${keys.map((k) => pplPic(k.name, { size: 32, role: k.role, mood: k.poach ? 'worried' : 'neutral', label: k.name, plain: true })).join('')}</span>`;
}
const imgHtml = (file, sizes) => `<img class="fsc-img" ${photoSrc(file, W[file], sizes)} alt="" loading="lazy" decoding="async" draggable="false">`;
const bigBtn = (file, lbl, own, inner, cls = 'fsc-pic') => `<button type="button" class="${cls}" data-fsc-big="${esc(file)}" data-fsc-lbl="${esc(lbl)}"${own ? ' data-fsc-own=""' : ''} aria-label="${esc(`Foto groß ansehen: ${lbl}`)}">${inner}</button>`;
/** Bild über die volle Breite mit Logo; ohne Foto ein flacher Streifen in Firmenfarbe, bei ausgeschaltetem Bildmodell '' */
export function sceneHtml(f, motif) {
  const p = scenePhoto(f, motif), lbl = SCENE_LABEL[motif] ?? 'Foto';
  if (!p && !photosOn()) return '';
  const cap = `<figcaption>${firmMark(f, 40)}<span class="fsc-t"><b>${esc(lbl)}</b>${p ? `<small>${p.own ? 'KI-Bild' : 'Symbolbild, KI-Bild'}</small>` : ''}</span>${motif === 'vorstand' ? facesHtml(f) : ''}</figcaption>`;
  return `<figure class="fsc fsc-banner${p ? '' : ' fsc-calm'}" data-fsc="${esc(motif)}">${calmHtml(f)}${p ? bigBtn(p.file, lbl, p.own, imgHtml(p.file, SIZES.banner)) : ''}${cap}</figure>`;
}
/** Kopfbild zum Bereich/Unterreiter (Pfad „bereich/unter“) oder '' */
export function areaSceneHtml(f, path) {
  // „Produkte“: das gemeinsame Produktfoto der Branche nur, bis das erste eigene Produktbild da ist
  if (path === 'geschaeft/produkte') return ready(f) && !Object.values(SC.products).some((x) => firstFile(x?.refs)) && scenePhoto(f, 'produkt') ? sceneHtml(f, 'produkt') : '';
  const m = path === 'vorstand/sitzung' && f?.gov?.agmOpen ? 'hv' : AREA_SCENE[path];
  return m ? sceneHtml(f, m) : '';
}

// ---------------------------------------------------------------- Produktbild
/** großes Bild neben dem Namen eines Produkts: Foto, sonst Fläche mit Logo; bei ausgeschaltetem Bildmodell ohne Foto '' */
export function productPicHtml(f, x) {
  const e = ready(f) ? SC.products[x.id] : null, p = firstFile(e?.refs);
  if (!p && !photosOn()) return '';
  return `<figure class="fsc fsc-prod">${calmHtml(f, { logo: 52 })}${p ? `${bigBtn(p.file, x.name, true, imgHtml(p.file, SIZES.prod))}<figcaption>KI-Bild</figcaption>` : ''}</figure>`;
}

function openBig(file, lbl, own) {
  if (!FILE_RE.test(file)) return;
  openModal(`<h2>${esc(lbl)}</h2><figure class="fsc-big"><img ${photoSrc(file, W[file], SIZES.big)} alt="${esc(`Foto: ${lbl}`)}" decoding="async" draggable="false">
    <figcaption class="small muted">${own ? 'Bild deiner Firma' : 'Symbolbild für Branche und Größe der Firma'}, erzeugt vom Bildmodell. Personen, Orte und Gegenstände sind erfunden.</figcaption></figure>`, { wide: true, cls: 'fsc-dlg' });
}

let inited = false;
/** opt.render: Firmenseite neu zeichnen (nach dem Laden oder einem Rundruf) */
export function initFirmScene(opt = {}) {
  if (typeof opt.render === 'function') rerender = opt.render;
  if (inited) return;
  inited = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-fsc-big]');
    if (b) openBig(b.dataset.fscBig, b.dataset.fscLbl ?? 'Foto', b.hasAttribute('data-fsc-own'));
  });
  addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('fsc-img')) return;
    const f = (img.getAttribute('src') ?? '').split('/').pop().split('?')[0];
    if (f) FAILED.set(f, Date.now());
    rerender();   // darunter liegt schon die ruhige Fläche; neu gezeichnet ohne Knopf und Bildnachweis
  }, true);
  on('firmSceneImg', (m) => {
    if (typeof m?.ref !== 'string') return;
    if (typeof m.file === 'string' && FILE_RE.test(m.file)) { M[m.ref] = m.file; if (m.w) W[m.file] = Number(m.w); } else delete M[m.ref];
    if (Object.values(SC.scenes).some((l) => [].concat(l).includes(m.ref)) || Object.values(SC.products).some((x) => x?.refs?.includes(m.ref))) rerender();
  });
  document.addEventListener('wibo:genphoto', () => rerender());
}
