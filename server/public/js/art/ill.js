// Illustrationen im Spiel: Platzhalter mit deutscher Bildbeschreibung, gezeichnet erst, wenn sie ins Bild kommen
// (IntersectionObserver), Zwischenspeicher der fertigen SVG-Zeichenketten (LRU). Für Meldungen: Bildpläne mit
// Abstand zu den Nachbarn und einem kleinen Gedächtnis je Gerät (localStorage), damit ein Bild stabil bleibt.
import { renderScene, sceneLabel, planScene, TODS } from './scene.js';
import { planFeed, newsSpec, comboOf, articleSpec } from './newsart.js';
import { MOTIFS } from './motifs/index.js';
import { motifKey } from './motifspec.js';   // Kennung des Motivfotos (Bildmodell, Art „Motive“)
import { setFirmNames } from './newsmatch.js';
import { newsCat } from '../newscat.js';
import { S } from '../state.js';
import { uid, esc, store } from '../util.js';
import { wfxWatch } from '../fx/wxanim.js';   // bewegtes Wetter über sichtbaren Bildern
import { stillWxHtml } from './parts/weatherfx.js';   // stiller Niederschlag über gerasterten Bildern
import { renderV3, v3Supports } from './v3/index.js';   // Stufe 3 („Illustration“) für umgebaute Kulissen
import { order as v3Order, cached as v3Cached, now as v3Now, rasterOk } from './v3/raster.js';

const LRU_MAX = 180;
const cache = new Map();   // Schlüssel → SVG mit Platzhalter „§“ für die Kennungen
const plans = new Map();   // Schlüssel → Plan (für das spätere Zeichnen)
// Firmensitz (v3/firma.js): gleicher Aufbau zu jeder Tageszeit (Schlüssel ohne Tageszeit), Bild aber je Tageszeit
const keyOf = (p) => `${p.key}${p.firm ? `|${p.tod}` : ''}|${p.w}x${p.h}`;
function cacheGet(k) { const v = cache.get(k); if (v !== undefined) { cache.delete(k); cache.set(k, v); } return v; }
function cachePut(k, v) { cache.set(k, v); if (cache.size > LRU_MAX) cache.delete(cache.keys().next().value); }
const fresh = (t) => t.replaceAll('§', uid('il'));   // eindeutige Kennungen je Einbau (patch() blendet sie beim Vergleich aus)
const metas = new Map();   // Schlüssel → Merkdaten für die Wetter-Animation (klein, eigener Deckel)
/** zeichnen und die Merkdaten für die Animationsebene mitnehmen */
function draw(k, p) {
  const fx = {}, t = renderScene(p, { idp: '§', label: false, fx });
  cachePut(k, t);
  metas.set(k, fx);
  if (metas.size > 400) metas.delete(metas.keys().next().value);
  return t;
}
/** Merkdaten der Wetter-Animation zu einem Bild-Schlüssel (fehlen sie, wird das Bild einmal neu gezeichnet) */
function metaOf(k) {
  if (metas.has(k)) return metas.get(k);
  const p = plans.get(k);
  if (!p) return null;
  if (p.gimg) { metas.set(k, photoMeta(p)); return metas.get(k); }
  if (useV3(p)) drawV3(k, p, 'list'); else draw(k, p);
  return metas.get(k) ?? null;
}

// ---------------------------------------------------------------- Weiche: Stufe 3 oder alter Renderer
// Umgebaute Kulissen zeichnet die Stufe 3 (art/v3/). Ihre Bilder kommen als fertig gerastertes Bild (<img>, Blob-URL)
// aus dem Zwischenspeicher in raster.js: einmal zeichnen, rastern und wie ein Foto nachbearbeiten (v3/foto.js), danach
// nur noch anzeigen. Kennungen im SVG können so auch mit mehreren Bildern auf einer Seite nicht kollidieren (jedes Bild
// ist ein eigenes Dokument).
const useV3 = (p) => rasterOk && v3Supports(p);
/**
 * Regen und Schnee zeichnet die Stufe 3 hier nicht ins Raster (wx: false), sondern als eigene Ebene darüber: bewegt
 * (fx/wxanim.js) oder still (.wst, stillWxHtml). Sonst stünden gezeichnete Striche unter dem fallenden Regen der
 * Animationsebene. Eigener Schlüssel (RV) für diese Raster, damit sie nie mit Bildern samt Niederschlag verwechselt werden.
 */
const RV = 'ow';
const rkey = (k, detail) => `${k}|${detail}|${RV}`;
/** Stufe-3-SVG zeichnen und die Merkdaten der Animationsebene mitnehmen */
function drawV3(k, p, detail, foto = false) {
  const fx = {}, fo = foto ? {} : null, t = renderV3(p, { detail, idp: 'v', label: false, fx, foto: fo, wx: false });
  metas.set(k, fx);
  if (metas.size > 400) metas.delete(metas.keys().next().value);
  // mit Foto-Nachbearbeitung (v3/foto.js) zusätzlich die Merkdaten für Tiefe und Licht
  return fo ? { svg: t, foto: fo } : t;
}
const imgTag = (url) => `<img class="ill-img" src="${url}" alt="" decoding="async" draggable="false">`;
/**
 * Rastergröße nach der angezeigten Breite (Pixeldichte höchstens 2); ab 480 CSS-Pixeln die große Detailstufe, ebenso
 * im Lesemodus (data-v3-big, Aufmacherbild einer Meldung) auch auf dem Telefon
 */
function v3Size(el) {
  const cw = el.getBoundingClientRect().width || 320, dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const detail = cw >= 480 || el.hasAttribute('data-v3-big') ? 'big' : 'list';
  const w = Math.max(320, Math.min(detail === 'big' ? 1920 : 960, Math.ceil((cw * dpr) / 160) * 160));
  return { detail, w, h: Math.round((w * 9) / 16) };
}
/** Platzhalter füllen: Bild bestellen (Warteschlange in raster.js), dann einsetzen */
function fillV3(el, p, prio = false) {
  const k = el.dataset.ill, { detail, w, h } = v3Size(el);
  v3Order(rkey(k, detail), (foto) => drawV3(k, p, detail, foto), w, h, (url) => {
    if (!el.isConnected) return;
    still(el);
    const cur = el.querySelector(':scope > img.ill-img');
    if (cur) {
      // schon ein Bild da (SVG sofort gezeigt): erst dekodieren, dann tauschen – kein Aufblitzen
      const im = new Image();
      im.src = url;
      im.decode().then(() => { if (cur.isConnected) cur.src = url; }, () => {});
      return;
    }
    el.insertAdjacentHTML('beforeend', imgTag(url));
    el.classList.add('ill-on');
    watch(el);
  }, prio || detail === 'big', detail);
}
/** Ebene mit stillem Niederschlag zum Bild (nur Stufe 3; ersetzt eine veraltete eines anderen Bildes) */
function still(el) {
  const k = el.dataset.ill, old = el.querySelector(':scope > .wst');
  if (old?.dataset.k === k) return;
  old?.remove();
  const h = wstHtml(k, metas.get(k) ?? metaOf(k));
  if (h) el.insertAdjacentHTML('beforeend', h);
}
/** stiller Niederschlag mit dem Bild-Schlüssel (data-k: erkennt veraltete Ebenen) */
const wstHtml = (k, m) => (m ? stillWxHtml(m).replace('<span class="wst"', `<span class="wst" data-k="${esc(k)}"`) : '');

/** fertiges SVG zu einem Plan (aus dem Zwischenspeicher oder neu gezeichnet) */
export function svgFor(p) {
  const k = keyOf(p);
  let t = cacheGet(k);
  if (!t) t = draw(k, p);
  return fresh(t);
}

/**
 * Bild-Platzhalter (HTML). Ist das Bild schon gezeichnet, steht es sofort drin; sonst zeichnet es der Beobachter,
 * sobald es sichtbar wird. o: { cls, tag, label, eager, big (große Detailstufe ohne sofortiges Zeichnen) }
 */
export function illHtml(p, o = {}) {
  if (p?.gimg && genOn() && !failedNow(p.gimg)) return photoHtml(p, o);
  if (p?.gimg) p = basePlan(p);
  const k = keyOf(p);
  plans.set(k, p);
  if (plans.size > 800) plans.delete(plans.keys().next().value);
  if (useV3(p)) {
    // Stufe 3: fertiges Bild aus dem Zwischenspeicher, sonst Platzhalter (bzw. sofort als SVG-Bild, wenn eager)
    let url = o.eager ? null : v3Cached(rkey(k, o.big ? 'big' : 'list')) ?? (o.big ? v3Cached(rkey(k, 'list')) : null);
    if (o.eager) url = v3Cached(rkey(k, 'big')) ?? v3Now(rkey(k, 'svg'), drawV3(k, p, 'big'), 1920);
    queueScan();
    const tag = o.tag ?? 'span';
    const wst = url ? wstHtml(k, metas.get(k)) : '';
    return `<${tag} class="ill${o.cls ? ` ${o.cls}` : ''}${url ? ' ill-on' : ''}" role="img" aria-label="${esc(o.label ?? sceneLabel(p))}" data-ill="${esc(k)}"${moAttr(p)} data-v3=""${o.eager || o.big ? ' data-v3-big=""' : ''}>${url ? imgTag(url) : ''}${wst}</${tag}>`;
  }
  let t = cacheGet(k);
  if (!t && o.eager) t = draw(k, p);
  queueScan();
  const tag = o.tag ?? 'span';
  return `<${tag} class="ill${o.cls ? ` ${o.cls}` : ''}${t ? ' ill-on' : ''}" role="img" aria-label="${esc(o.label ?? sceneLabel(p))}" data-ill="${esc(k)}"${moAttr(p)}>${t ? fresh(t) : ''}</${tag}>`;
}

// ---------------------------------------------------------------- Fotos vom Bildmodell (imagegen.js am Server)
// Hat eine Meldung ein Foto (n.gimg, /img/gen/<sha256>.jpg) und ist „Fotos vom Bildmodell“ an (Gerät, Standard an), steht
// statt der gezeichneten Szene das Foto da – mit derselben Bildbeschreibung (aria-label aus sceneLabel), ohne Wetterebene
// darüber (das Wetter steckt schon im Foto; data-wfx-w hält die Wetter-Animation fern). Lädt das Foto nicht (verworfen, gelöscht, offline), zeichnet der Platzhalter die Szene wie bisher.
const GEN_KEY = 'genPhotos';
/** Fotos vom Bildmodell zeigen? (Einstellung „Darstellung“, je Gerät) */
export const genOn = () => store.get(GEN_KEY, true) !== false;
export function setGenOn(on) { store.set(GEN_KEY, !!on); if (hasDom) document.dispatchEvent(new CustomEvent('wibo:genphoto', { detail: { on: !!on } })); }
// Fotos, die gerade nicht geladen werden konnten (Server startet neu, Netz weg): Zeitpunkt des Fehlers. Nach GFAIL_MS
// versucht die nächste Darstellung das Foto wieder – ein vorhandenes Foto fällt so nicht dauerhaft auf die Zeichnung zurück.
const gfail = new Map();
const GFAIL_MS = 60_000;
const failedNow = (f) => { const t = gfail.get(f); if (t === undefined) return false; if (Date.now() - t < GFAIL_MS) return true; gfail.delete(f); return false; };
const GEN_RE = /^[0-9a-f]{64}\.jpg$/;
/** Foto gerade zeigbar? (Einstellung an, gültiger Dateiname, nicht eben erst fehlgeschlagen) – auch für den Firmensitz (karte.js) */
export const genUsable = (f) => genOn() && GEN_RE.test(String(f ?? '')) && !failedNow(f);
/** Plan mit Foto (gimg) aus einer Meldung; ohne gültiges Foto der Plan unverändert */
const withGen = (p, n) => (p && n?.gimg && GEN_RE.test(n.gimg) ? { ...p, gimg: n.gimg, gtod: TODS[n.gtod] ? n.gtod : p.tod, ...(typeof n.gcap === 'string' && n.gcap ? { gcap: n.gcap } : {}) } : p);
/** Plan mit dem Foto eines Artikels (Zeitung: a.gimg, a.gtod); ohne Foto der Plan unverändert. illHtml zeigt dann das Foto */
export const genPlan = withGen;
/** Kennung des Motivfotos als Attribut (Platzhalter, die motifRefresh tauschen darf) */
const moAttr = (p) => (p?.mkey ? ` data-motif="${esc(p.mkey)}"` : '');
/** gezeichneter Plan zu einem Plan mit Foto */
function basePlan(p) { const b = { ...p }; delete b.gimg; delete b.gtod; delete b.gcap; return b; }
/** Merkdaten der Wetterebene über dem Foto (ohne Ankerpunkte der Zeichnung) */
function photoMeta(p) {
  const T = TODS[p.gtod] ?? TODS[p.tod] ?? TODS.day;
  return { seed: `${p.gimg}|wx`, W: 320, H: 180, hz: 108, wind: 0.3, tod: p.gtod ?? p.tod, wx: T.wx ?? null, night: !!T.night, room: false, bg: p.bg, mood: p.mood, hooks: [], P: { fog: '#e9ecef' }, photo: true, still: true };
}
/**
 * src bzw. srcset eines Fotos. w: Breite am Server (nur Firmenbilder; dann gibt es ab 960 eine kleine Fassung mit 800 Pixeln),
 * sizes: angezeigte Breite. Ohne w nur das Foto selbst.
 */
export function photoSrc(file, w, sizes) {
  const u = `/img/gen/${esc(file)}`, n = Number(w) || 0;
  return n >= 960 && sizes ? `src="${u}?g=klein" srcset="${u}?g=klein 800w, ${u} ${n}w" sizes="${esc(sizes)}"` : `src="${u}"`;
}
function photoHtml(p, o) {
  // Motivfoto: dasselbe Foto steht über verschiedenen Zeichnungen – Schlüssel mit dem Plan, damit der Rückfall die richtige zeichnet
  const k = `gen|${p.gimg}|${p.gtod ?? ''}${p.mkey ? `|${keyOf(p)}` : ''}`;
  plans.set(k, p);
  queueScan();
  const tag = o.tag ?? 'span';
  return `<${tag} class="ill ill-on ill-gen${o.cls ? ` ${o.cls}` : ''}" role="img" aria-label="${esc(o.label ?? (p.gcap ? `Foto: ${p.gcap}` : sceneLabel(basePlan(p))))}" data-ill="${esc(k)}"${moAttr(p)} data-gimg="${esc(p.gimg)}" data-wfx-w=""${o.eager || o.big ? ' data-v3-big=""' : ''}><img class="ill-img ill-gimg" ${photoSrc(p.gimg, p.gw, o.sizes)} alt="" loading="${o.eager ? 'eager' : 'lazy'}" decoding="async" draggable="false"></${tag}>`;
}
/**
 * Foto vom Bildmodell ohne gezeichneten Ersatz (Ortsbilder, imagegen.js Art „Orte“): gleiche Darstellung wie photoHtml
 * (lazy, ohne Wetterebene, data-wfx-w), aber ohne Plan. Nicht zeigbar → ''. Lädt das Foto nicht, verschwindet der
 * umgebende Rahmen mit data-gen-box (samt Bildunterschrift und Knöpfen) bzw. das Bild selbst – es bleibt nichts zurück.
 * o: {cls, tag, label, w (Breite am Server), sizes}
 */
export function genImgHtml(file, o = {}) {
  if (!genUsable(file)) return '';
  const tag = o.tag ?? 'span';
  return `<${tag} class="ill ill-on ill-gen${o.cls ? ` ${o.cls}` : ''}" role="img" aria-label="${esc(o.label ?? 'Foto')}" data-gimg="${esc(file)}" data-gen-only="" data-wfx-w=""><img class="ill-img ill-gimg" ${photoSrc(file, o.w, o.sizes)} alt="" loading="lazy" decoding="async" draggable="false"></${tag}>`;
}
/** Foto lädt nicht: Platzhalter durch die gezeichnete Szene ersetzen */
function photoFail(el) {
  const p = plans.get(el.dataset.ill);
  gfail.set(el.dataset.gimg, Date.now());
  if (!p || !el.isConnected) return;
  const cls = [...el.classList].filter((c) => !['ill', 'ill-on', 'ill-gen'].includes(c)).join(' ');
  el.outerHTML = illHtml(basePlan(p), { tag: el.tagName.toLowerCase(), cls: cls || undefined, label: el.getAttribute('aria-label') ?? undefined, big: el.hasAttribute('data-v3-big') });
}

// ---------------------------------------------------------------- Zeichnen, wenn sichtbar
let io, scanQ = false, fillQ = [], fillOn = false;
const hasDom = typeof document !== 'undefined' && typeof requestAnimationFrame === 'function';
function fillNow(el) {
  const p = plans.get(el.dataset.ill);
  if (!p || !el.isConnected) return;
  if (el.hasAttribute('data-gimg')) return;   // Foto: nichts zu zeichnen
  if (el.hasAttribute('data-v3')) { fillV3(el, p); return; }
  el.innerHTML = svgFor(p);
  el.classList.add('ill-on');
  watch(el);
}
/** fertiges Bild an die Wetter-Animation melden (sie entscheidet selbst, ob und wie stark es sich bewegt) */
function watch(el) {
  el.setAttribute('data-wfx-w', '');
  // Stufe 3: großes Bild darf zum Bewegtbild werden (Plan für art/v3/filmraster.js)
  const film = el.hasAttribute('data-v3') ? () => { const k = el.dataset.ill; return { key: k, plan: plans.get(k) }; } : null;
  wfxWatch(el, () => metaOf(el.dataset.ill), film);
}
/** höchstens ~8 ms je Bild-Takt zeichnen, den Rest im nächsten */
function pump() {
  const t0 = performance.now();
  while (fillQ.length && performance.now() - t0 < 8) fillNow(fillQ.shift());
  if (fillQ.length) requestAnimationFrame(pump); else fillOn = false;
}
function enqueue(el) { fillQ.push(el); if (!fillOn) { fillOn = true; requestAnimationFrame(pump); } }
function scan() {
  scanQ = false;
  if (!io && typeof IntersectionObserver === 'function') io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); enqueue(e.target); } }, { rootMargin: '240px 0px' });
  for (const el of document.querySelectorAll('.ill[data-ill]:not(.ill-on):not([data-ill-w])')) {
    el.setAttribute('data-ill-w', '');
    if (io) io.observe(el); else enqueue(el);
  }
  for (const el of document.querySelectorAll('.ill.ill-on[data-ill]:not([data-wfx-w])')) watch(el);
  // stiller Niederschlag eines anderen Bildes (Rahmen beim Nachziehen der Seite weiterverwendet): ersetzen
  for (const x of document.querySelectorAll('.ill[data-v3] > .wst')) if (x.dataset.k !== x.parentElement.dataset.ill) still(x.parentElement);
  // sofort gezeigte Stufe-3-Bilder (SVG) im Hintergrund rastern und tauschen; Listenbilder aus kleinerem Vorrat nachschärfen
  for (const el of document.querySelectorAll('.ill.ill-on[data-v3]:not([data-v3-r])')) {
    el.setAttribute('data-v3-r', '');
    const p = plans.get(el.dataset.ill);
    if (p) fillV3(el, p, true);
  }
}
function queueScan() { if (!hasDom || scanQ) return; scanQ = true; requestAnimationFrame(scan); }
// Bild lässt sich nicht (mehr) laden (z. B. URL freigegeben oder Speicher knapp): Platzhalter zurücksetzen und neu
// zeichnen lassen statt leer stehen zu bleiben – höchstens zweimal je Bild, damit nichts im Kreis läuft
const retried = new Map();
if (hasDom) addEventListener('error', (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains('ill-img')) return;
  const only = img.closest('.ill[data-gen-only]');
  if (only) { gfail.set(only.dataset.gimg, Date.now()); (only.closest('[data-gen-box]') ?? only).remove(); return; }
  const el = img.closest('.ill[data-ill]');
  if (!el) return;
  if (el.hasAttribute('data-gimg')) { photoFail(el); return; }
  const k = el.dataset.ill, n = retried.get(k) ?? 0;
  if (n >= 2) return;
  retried.set(k, n + 1);
  if (retried.size > 400) retried.delete(retried.keys().next().value);
  img.remove();
  el.classList.remove('ill-on');
  el.removeAttribute('data-ill-w');
  el.removeAttribute('data-v3-r');
  el.removeAttribute('data-wfx-w');
  queueScan();
}, true);

// ---------------------------------------------------------------- Meldungen: Pläne mit Abstand und Gedächtnis
const MEMO = 'artMemo', RECENT = 'artRecent', MEMO_MAX = 400;
let memo = null, memoT = 0;
function loadMemo() { if (!memo) { const m = store.get(MEMO, {}); memo = new Map(Array.isArray(m) ? m : Object.entries(m ?? {})); } return memo; }
function saveMemo() {
  clearTimeout(memoT);
  memoT = setTimeout(() => { const m = loadMemo(); while (m.size > MEMO_MAX) m.delete(m.keys().next().value); store.set(MEMO, [...m]); }, 400);
}
// Branche und Name je Symbol; die Firmennamen gehen an den Bildbezug (newsmatch.js), damit Wörter im Namen nicht zählen
let namesSig = '';
const sectorMap = () => {
  const m = new Map();
  for (const t of S.tickers ?? []) m.set(t.symbol, t);
  const sig = `${m.size}|${S.tickers?.[0]?.symbol ?? ''}|${S.tickers?.at?.(-1)?.symbol ?? ''}`;
  if (sig !== namesSig) { namesSig = sig; setFirmNames((S.tickers ?? []).filter((t) => t.kind === 'stock' || !t.kind).map((t) => t.name)); }
  return m;
};
const specFor = (sec) => (n) => { const t = n?.symbol ? sec.get(n.symbol) : null; return newsSpec(n, { sector: t?.sector, name: t?.name, cat: newsCat(n) }); };

/**
 * Bildpläne zu einer Liste von Meldungen (in Feed-Reihenfolge): Map id → Plan.
 * Die ersten drei Kombinationen merkt sich das Gerät als „zuletzt gezeigt“ für die nächste Liste.
 */
export function newsPlans(list, { w = 320, h = 180 } = {}) {
  const items = (list ?? []).filter((n) => n?.title);
  const m = loadMemo();
  const before = m.size;
  const seedRecent = store.get(RECENT, []) ?? [];
  const ps = planFeed(items, { memo: m, seedRecent: Array.isArray(seedRecent) ? seedRecent.slice(-2) : [], spec: specFor(sectorMap()), w, h });
  if (m.size !== before || ps.some((p, i) => m.get(String(items[i].id ?? items[i].title)) !== p.variant)) saveMemo();
  if (ps.length) store.set(RECENT, ps.slice(0, 3).map(comboOf));
  const out = new Map();
  items.forEach((n, i) => out.set(String(n.id ?? n.title), withGen(ps[i], n)));
  return out;
}
/** Plan zu einer einzelnen Meldung (mit gemerkter Variante, falls vorhanden) */
export function newsPlan(n, { w = 320, h = 180 } = {}) {
  const sec = sectorMap();
  const v = loadMemo().get(String(n?.id ?? n?.title ?? ''));
  return withGen(planScene({ ...specFor(sec)(n), variant: Number.isInteger(v) ? v : 0, w, h }), n);
}
/**
 * Derselbe Plan in anderem Format (z. B. groß im Lesemodus oder als Banner). Seit 0.152.0 wird NICHT neu im anderen
 * Format gezeichnet: Eine Szene ordnet Personen, Gebäude und Beiwerk je nach Breite und Höhe anders an, so dass das
 * große Bild anders aussah als die Vorschau. Gezeichnet wird immer im Format der Vorschau; das SVG skaliert verlustfrei
 * und wird bei anderem Seitenverhältnis mittig zugeschnitten (preserveAspectRatio slice). w und h bleiben als Hinweis.
 */
export const resized = (p, _w, _h) => p;

/**
 * Plan für einen Zeitungsartikel: Bildbezug aus Kicker, Überschrift und Text (newsmatch.js); passt nichts, die
 * vorgegebene Kategorie der Rubrik. Firmengeschichten (a.symbol) zeigen Sitz und Logo der Firma.
 */
export function articlePlan(a, { seed, category, mood = 0, w = 320, h = 180 } = {}) {
  const sec = a?.symbol ? sectorMap().get(a.symbol) : null;
  return planScene({ ...articleSpec(a, { seed, category, mood, sector: sec?.sector, name: sec?.name }), w, h });
}

// ---------------------------------------------------------------- Motivfotos (Bildmodell, Art „Motive“, server/src/imagemotif.js)
// Pressemitteilungen, Lesebereich des Posteingangs und das Bild zur Gesetzesvorlage haben kein Foto je Text, sondern eines je
// Szenenmotiv (Kennung „<Kategorie>:<Motiv>“, art/motifspec.js). Die Zuordnung Kennung → Datei lädt js/motifimg.js und
// reicht sie über setMotifSource herein. Ohne Foto (oder wenn es nicht lädt) bleibt die Zeichnung.
let motifFile = () => null;
/** Quelle der Motivfotos setzen: fn(Kennung) → Dateiname oder null (js/motifimg.js) */
export function setMotifSource(fn) { motifFile = typeof fn === 'function' ? fn : () => null; }
/**
 * Plan mit dem Motivfoto seines Motivs (gimg, Tageslicht, Bildunterschrift = Name des Motivs); ohne Foto der Plan mit
 * Kennung (mkey), damit ein später eintreffendes Foto den Platzhalter tauschen kann
 */
export function motifPhoto(p) {
  const k = motifKey(p);
  if (!k) return p;
  const q = p.mkey === k ? p : { ...p, mkey: k };
  if (p.gimg) return q;
  const f = motifFile(k);
  if (!f || !GEN_RE.test(f)) return q;
  const m = MOTIFS[p.cat]?.find((x) => x.k === p.motif);
  return { ...q, gimg: f, gtod: 'day', ...(m?.label ? { gcap: m.label } : {}) };
}
/** Plan zu Artikelangaben aus art/motifspec.js ({a, seed, category, mood}) samt Motivfoto */
export const articleMotifPlan = (x, { w = 320, h = 180 } = {}) => motifPhoto(articlePlan(x.a, { seed: x.seed, category: x.category, mood: x.mood, w, h }));
/** offene Bilder mit Motivkennung neu belegen (Foto neu, verworfen, Liste geladen, Einstellung umgeschaltet); only: nur diese Kennung */
export function motifRefresh(only = null) {
  if (!hasDom) return;
  for (const el of document.querySelectorAll('.ill[data-motif]')) {
    if (only && el.dataset.motif !== only) continue;
    const p = plans.get(el.dataset.ill);
    if (!p || !el.isConnected) continue;
    const np = motifPhoto(basePlan(p));
    const want = np.gimg && genOn() && !failedNow(np.gimg) ? np.gimg : null;
    if (want === (el.dataset.gimg ?? null)) continue;
    const cls = [...el.classList].filter((c) => !['ill', 'ill-on', 'ill-gen'].includes(c)).join(' ');
    el.outerHTML = illHtml(np, { tag: el.tagName.toLowerCase(), cls: cls || undefined, big: el.hasAttribute('data-v3-big') });
  }
}
