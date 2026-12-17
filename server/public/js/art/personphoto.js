// Porträtfotos erfundener Figuren vom Bildmodell (Server: src/imageperson.js, Art „Personen“). Ohne DOM nutzbar
// (Server und Tests importieren es): Kennung je Person, Ausdruck je Stimmung, HTML der runden Plakette.
//
// Je Person bis zu drei Fotos derselben Person: ernst (zuerst erzeugt), freundlich und besorgt (aus dem ernsten Foto
// abgeleitet). Fehlt ein Ausdruck, gilt das ernste Foto. Die Zuordnung kommt als Karte Kennung → {ernst, freundlich?,
// besorgt?} vom Server (GET /api/personimg, Rundruf personImg; js/personimg.js). Kennung = Prüfsumme des Startwerts, den
// auch portrait() bekommt (people.js hashStr) – Texte der Bürgerstimmen stehen so nicht in der Karte.
// Unter PHOTO_MIN Pixeln bleibt die Zeichnung (ein Foto ist dort nicht mehr zu erkennen); bis SMALL Pixel rückt das Foto
// näher ans Gesicht. Das Foto liegt über der Zeichnung: Lädt es nicht, verschwindet es und die Zeichnung bleibt.
import { hashStr, moodOf } from './people.js';

export const PERSON_EXPR = ['ernst', 'freundlich', 'besorgt'];
export const PHOTO_MIN = 28;
const SMALL = 40;
const FILE_RE = /^[0-9a-f]{64}\.jpg$/;

/** Kennung einer Person aus dem Startwert des Porträts (seed ?? name) */
export const personId = (seed) => (hashStr(String(seed ?? '')) >>> 0).toString(36);
/** Stimmung der Zeichnung → Ausdruck des Fotos: lächelnd/jubelnd → freundlich, besorgt → besorgt, sonst ernst */
export function exprOf(mood) {
  const m = moodOf(mood);
  return m === 'smile' || m === 'cheer' ? 'freundlich' : m === 'worried' ? 'besorgt' : 'ernst';
}

const MAP = new Map();   // Kennung → {ernst, freundlich?, besorgt?}
let gate = () => false;  // Foto zeigbar? (Client: ill.js genUsable – Einstellung „Fotos vom Bildmodell“, nicht eben fehlgeschlagen)
/** Prüfung, ob ein Foto gezeigt werden darf (Client setzt genUsable) */
export function setPhotoGate(fn) { gate = typeof fn === 'function' ? fn : () => false; }
const clean = (e) => {
  const o = {};
  for (const k of PERSON_EXPR) if (typeof e?.[k] === 'string' && FILE_RE.test(e[k])) o[k] = e[k];
  return o.ernst ? o : null;
};
/** ganze Karte setzen (Antwort von /api/personimg) */
export function setPersonImgs(obj) {
  MAP.clear();
  for (const [id, e] of Object.entries(obj ?? {})) { const c = clean(e); if (c) MAP.set(id, c); }
}
/** eine Person setzen oder (img leer/ohne ernst) entfernen */
export function setPersonImg(id, img) {
  const c = clean(img);
  if (c) MAP.set(String(id), c); else MAP.delete(String(id));
}
export const personImgCount = () => MAP.size;
/** Foto zur Kennung und zum Ausdruck (fehlt der Ausdruck: das ernste Foto) oder null */
export function photoFileById(id, expr) {
  const e = MAP.get(String(id));
  if (!e) return null;
  const f = e[expr] ?? e.ernst;
  return gate(f) ? f : null;
}
/** Foto zur Person (Startwert) und Stimmung oder null */
export const personPhotoFile = (seed, mood) => photoFileById(personId(seed), exprOf(mood));
/** <img> über der Zeichnung zur Kennung (oder '' ohne zeigbares Foto bzw. zu klein) */
export function photoImgById(id, expr, size) {
  if (!(size >= PHOTO_MIN)) return '';
  const f = photoFileById(id, expr);
  return f ? `<img class="ppl-ph${size <= SMALL ? ' ppl-ph-s' : ''}" src="/img/gen/${f}" alt="" loading="lazy" decoding="async" draggable="false">` : '';
}
/** <img> über der Zeichnung zur Person (Startwert) und Stimmung */
export const personPhotoImg = (seed, mood, size) => photoImgById(personId(seed), exprOf(mood), size);
/** Merkmale am Rahmen, damit ein später eintreffendes Foto (personImg) ohne Neuzeichnen erscheint */
export function personAttrs(seed, mood, size) {
  if (!(size >= PHOTO_MIN)) return '';
  return ` data-pid="${personId(seed)}" data-px="${exprOf(mood)}" data-ps="${Math.round(size)}"`;
}
/** Zeichnung (SVG-Text) einer Gesichterreihe mit Foto in runder Hülle; ohne Foto die Zeichnung unverändert */
export function withPersonPhoto(svg, seed, mood, size) {
  const img = personPhotoImg(seed, mood, size);
  return img ? `<span class="ppl-av ppl-phw" style="width:${Math.round(size)}px;height:${Math.round(size)}px"${personAttrs(seed, mood, size)}>${svg}${img}</span>` : svg;
}
