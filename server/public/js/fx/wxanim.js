// Bewegtes Wetter: steuert die Animationsebene der Nachrichtenbilder (art/parts/weatherfx.js) und der Karte.
// Animiert wird nur, was sichtbar ist (IntersectionObserver); bei verstecktem Tab steht alles still. In Listen bewegen
// sich höchstens LIST_MAX Bilder gleichzeitig und nur dezent, im Lesemodus und bei großen Bildern voll.
// Einstellung „Wetter animieren“ (an, dezent, aus) je Gerät; „Animationen reduzieren“ (fx/motion.js, folgt
// prefers-reduced-motion) schaltet ganz ab, Datensparen oder ein fast leerer Akku ohne Ladekabel stufen auf dezent.
import { store } from '../util.js';
import { reducedMotion } from './motion.js';
import { weatherFxHtml } from '../art/parts/weatherfx.js';

const KEY = 'wxAnim';
export const WX_MODES = { an: 'An', dezent: 'Dezent', aus: 'Aus' };
/** gespeicherte Wahl: an | dezent | aus */
export const wxPref = () => { const v = store.get(KEY, 'an'); return WX_MODES[v] ? v : 'an'; };
let saver = false;
/** Stufe: 0 still, 1 dezent, 2 voll. big: Lesemodus, großes Bild, Karte */
export function wxLevel(big = true) {
  if (reducedMotion()) return 0;
  const p = wxPref();
  if (p === 'aus') return 0;
  const top = p === 'dezent' || saver ? 1 : 2;
  return big ? top : top === 2 ? 1 : 0;
}
const hasDom = typeof document !== 'undefined';
const LIST_MAX = 3;
const BIG = '.ill-hero, .zt-hero, .ill-brief';
const getters = new WeakMap();   // Bild → () => Merkdaten
const seen = new Map();          // Bild → {ratio, top, w, h} (letzte Meldung des Beobachters)
const active = new Set();        // Bilder mit Animationsebene
let io = null, raf = 0;

/** Bild beobachten; meta() liefert die Merkdaten der Szene (renderScene(p, { fx })) */
export function wfxWatch(el, meta) {
  if (!hasDom || typeof IntersectionObserver !== 'function') return;
  init();
  getters.set(el, meta);
  io.observe(el);
}
function init() {
  if (io) return;
  io = new IntersectionObserver((es) => {
    for (const e of es) {
      const b = e.boundingClientRect;
      seen.set(e.target, { ratio: e.isIntersecting ? e.intersectionRatio : 0, top: b.top, w: b.width, h: b.height });
    }
    queue();
  }, { threshold: [0, 0.35, 0.7, 1] });
  document.addEventListener('visibilitychange', pauseSync);
  document.addEventListener('wibo:motion', refresh);
  document.addEventListener('wibo:wxanim', refresh);
  window.addEventListener('resize', () => { clearTimeout(init.t); init.t = setTimeout(resize, 200); }, { passive: true });
  pauseSync();
  // Energiesparen: Datensparmodus oder Akku unter 20 % ohne Ladekabel → dezent
  try {
    const cn = navigator.connection;
    if (cn?.saveData) saver = true;
    navigator.getBattery?.().then((b) => {
      const f = () => { const s = !!cn?.saveData || (!b.charging && b.level <= 0.2); if (s !== saver) { saver = s; refresh(); } };
      f(); b.addEventListener('levelchange', f); b.addEventListener('chargingchange', f);
    }).catch(() => {});
  } catch { /* egal */ }
}
function pauseSync() { document.documentElement.toggleAttribute('data-wfx-pause', document.hidden); }
const queue = () => { if (!raf) raf = requestAnimationFrame(update); };
const isBig = (el) => !!el.closest(BIG);

/** welche Bilder sich bewegen: alle sichtbaren großen, dazu die LIST_MAX am besten sichtbaren kleinen */
function update() {
  raf = 0;
  const want = new Set(), small = [];
  for (const [el, s] of seen) {
    if (!el.isConnected) { seen.delete(el); io.unobserve(el); continue; }
    if (s.ratio <= 0) continue;
    if (isBig(el)) want.add(el);
    else if (s.ratio >= 0.7) small.push([el, s]);
  }
  small.sort((a, b) => b[1].ratio - a[1].ratio || a[1].top - b[1].top);
  for (const [el] of small.slice(0, LIST_MAX)) want.add(el);
  for (const el of active) if (!want.has(el) || !el.isConnected) detach(el);
  for (const el of want) attach(el);
}
function detach(el) {
  active.delete(el);
  for (const x of el.querySelectorAll(':scope > .wfx')) x.remove();
}
function attach(el) {
  const lv = wxLevel(isBig(el));
  const cur = el.querySelector(':scope > .wfx');
  if (cur && Number(cur.dataset.l) === lv) return;
  if (cur) cur.remove();
  if (!lv) { active.delete(el); return; }
  let html = '';
  try { html = weatherFxHtml(getters.get(el)?.(), { level: lv }); } catch { html = ''; }
  if (!html) { active.delete(el); return; }
  el.insertAdjacentHTML('afterbegin', html);
  active.add(el);
  fit(el, seen.get(el));
}
/** Ebene wie das SVG (preserveAspectRatio slice) über den Rahmen legen */
function fit(el, s) {
  const x = el.querySelector(':scope > .wfx');
  if (!x || !s?.w || !s?.h) return;
  const ar = Number(x.dataset.ar) || 16 / 9;
  const w = Math.max(s.w, s.h * ar), h = w / ar;
  x.style.width = `${Math.ceil(w)}px`;
  x.style.height = `${Math.ceil(h)}px`;
}
function resize() {
  for (const el of active) {
    const b = el.getBoundingClientRect(), s = seen.get(el);
    if (s) { s.w = b.width; s.h = b.height; }
    fit(el, s);
  }
}
/** Einstellung geändert: alle Ebenen neu bauen (bzw. entfernen) */
function refresh() {
  for (const el of [...active]) detach(el);
  queue();
}

// ---------------------------------------------------------------- Einstellung in „Profil und Einstellungen“
/** Auswahl „Wetter animieren“ (Abschnitt „Darstellung“) */
export const wxPrefHtml = () => `<div class="field wfx-pref"><label for="sWxAnim">Wetter animieren</label><select id="sWxAnim">${Object.entries(WX_MODES).map(([k, v]) => `<option value="${k}" ${wxPref() === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <small class="muted block">Regen, Schnee, Wolken und Blitze in Nachrichtenbildern und auf der Karte, dazu Laufbänder, Bildschirme und Uhren in Innenräumen. Dezent: in Listen still, sonst sparsam. Bei „Animationen reduzieren“ bleibt alles still.</small></div>`;
/** Auswahl anbinden */
export function bindWxPref(root) {
  const s = root.querySelector('#sWxAnim');
  if (!s) return;
  s.addEventListener('change', () => setWxPref(s.value));
}
/** Wahl setzen (an | dezent | aus) */
export function setWxPref(v) {
  store.set(KEY, WX_MODES[v] ? v : 'an');
  document.dispatchEvent(new CustomEvent('wibo:wxanim', { detail: { mode: wxPref() } }));
}
