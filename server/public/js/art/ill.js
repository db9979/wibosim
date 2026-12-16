// Illustrationen im Spiel: Platzhalter mit deutscher Bildbeschreibung, gezeichnet erst, wenn sie ins Bild kommen
// (IntersectionObserver), Zwischenspeicher der fertigen SVG-Zeichenketten (LRU). Für Meldungen: Bildpläne mit
// Abstand zu den Nachbarn und einem kleinen Gedächtnis je Gerät (localStorage), damit ein Bild stabil bleibt.
import { renderScene, sceneLabel, planScene } from './scene.js';
import { planFeed, newsSpec, comboOf } from './newsart.js';
import { matchNews, setFirmNames } from './newsmatch.js';
import { newsCat } from '../newscat.js';
import { S } from '../state.js';
import { uid, esc, store } from '../util.js';
import { wfxWatch } from '../fx/wxanim.js';   // bewegtes Wetter über sichtbaren Bildern
import { renderV3, v3Supports } from './v3/index.js';   // Stufe 3 („Illustration“) für umgebaute Kulissen
import { order as v3Order, cached as v3Cached, now as v3Now, rasterOk } from './v3/raster.js';

const LRU_MAX = 180;
const cache = new Map();   // Schlüssel → SVG mit Platzhalter „§“ für die Kennungen
const plans = new Map();   // Schlüssel → Plan (für das spätere Zeichnen)
const keyOf = (p) => `${p.key}|${p.w}x${p.h}`;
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
  if (useV3(p)) drawV3(k, p, 'list'); else draw(k, p);
  return metas.get(k) ?? null;
}

// ---------------------------------------------------------------- Weiche: Stufe 3 oder alter Renderer
// Umgebaute Kulissen zeichnet die Stufe 3 (art/v3/). Ihre Bilder kommen als fertig gerastertes Bild (<img>, Blob-URL)
// aus dem Zwischenspeicher in raster.js: einmal zeichnen, rastern und wie ein Foto nachbearbeiten (v3/foto.js), danach
// nur noch anzeigen. Kennungen im SVG können so auch mit mehreren Bildern auf einer Seite nicht kollidieren (jedes Bild
// ist ein eigenes Dokument).
const useV3 = (p) => rasterOk && v3Supports(p);
/** Stufe-3-SVG zeichnen und die Merkdaten der Animationsebene mitnehmen */
function drawV3(k, p, detail, foto = false) {
  const fx = {}, fo = foto ? {} : null, t = renderV3(p, { detail, idp: 'v', label: false, fx, foto: fo });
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
  v3Order(`${k}|${detail}`, (foto) => drawV3(k, p, detail, foto), w, h, (url) => {
    if (!el.isConnected) return;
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

/** fertiges SVG zu einem Plan (aus dem Zwischenspeicher oder neu gezeichnet) */
export function svgFor(p) {
  const k = keyOf(p);
  let t = cacheGet(k);
  if (!t) t = draw(k, p);
  return fresh(t);
}

/**
 * Bild-Platzhalter (HTML). Ist das Bild schon gezeichnet, steht es sofort drin; sonst zeichnet es der Beobachter,
 * sobald es sichtbar wird. o: { cls, tag, label, eager }
 */
export function illHtml(p, o = {}) {
  const k = keyOf(p);
  plans.set(k, p);
  if (plans.size > 800) plans.delete(plans.keys().next().value);
  if (useV3(p)) {
    // Stufe 3: fertiges Bild aus dem Zwischenspeicher, sonst Platzhalter (bzw. sofort als SVG-Bild, wenn eager)
    let url = o.eager ? null : v3Cached(`${k}|list`);
    if (o.eager) url = v3Cached(`${k}|big`) ?? v3Now(`${k}|svg`, drawV3(k, p, 'big'), 1920);
    queueScan();
    const tag = o.tag ?? 'span';
    return `<${tag} class="ill${o.cls ? ` ${o.cls}` : ''}${url ? ' ill-on' : ''}" role="img" aria-label="${esc(o.label ?? sceneLabel(p))}" data-ill="${esc(k)}" data-v3=""${o.eager ? ' data-v3-big=""' : ''}>${url ? imgTag(url) : ''}</${tag}>`;
  }
  let t = cacheGet(k);
  if (!t && o.eager) t = draw(k, p);
  queueScan();
  const tag = o.tag ?? 'span';
  return `<${tag} class="ill${o.cls ? ` ${o.cls}` : ''}${t ? ' ill-on' : ''}" role="img" aria-label="${esc(o.label ?? sceneLabel(p))}" data-ill="${esc(k)}">${t ? fresh(t) : ''}</${tag}>`;
}

// ---------------------------------------------------------------- Zeichnen, wenn sichtbar
let io, scanQ = false, fillQ = [], fillOn = false;
const hasDom = typeof document !== 'undefined' && typeof requestAnimationFrame === 'function';
function fillNow(el) {
  const p = plans.get(el.dataset.ill);
  if (!p || !el.isConnected) return;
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
  const el = img.closest('.ill[data-ill]');
  if (!el) return;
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
  items.forEach((n, i) => out.set(String(n.id ?? n.title), ps[i]));
  return out;
}
/** Plan zu einer einzelnen Meldung (mit gemerkter Variante, falls vorhanden) */
export function newsPlan(n, { w = 320, h = 180 } = {}) {
  const sec = sectorMap();
  const v = loadMemo().get(String(n?.id ?? n?.title ?? ''));
  return planScene({ ...specFor(sec)(n), variant: Number.isInteger(v) ? v : 0, w, h });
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
  const n = { id: seed ?? a?.title ?? '', title: `${a?.kicker ?? ''} ${a?.title ?? ''}`, text: a?.text ?? '', symbol: a?.symbol ?? null, sentiment: mood };
  const mt = matchNews(n, { sector: sec?.sector, name: sec?.name });
  if (mt.fallback) return planScene({ seed: n.id, category: category ?? 'generic', mood, w, h });
  return planScene({ seed: n.id, category: mt.motifs[0].split(':')[0], mood, w, h, motifs: mt.motifs, bgs: mt.bgs ?? undefined, tods: mt.tods ?? undefined, cue: mt.cue, topic: mt.topic, desc: mt.desc || undefined });
}
