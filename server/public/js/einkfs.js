// Infomonitor-Vorschau im Vollbild: zeigt die Seiten des E-Ink-Geräts groß, eine nach der anderen (Pfeiltasten,
// Wischen, Knöpfe). Nutzt die Fullscreen-API, wo der Browser sie für Elemente kann; sonst (z. B. iPhone) deckt eine
// feste Ebene das ganze Fenster ab. Esc, „Vollbild beenden“ oder das Verlassen des Vollbilds schließen die Ansicht.
import { esc } from './util.js';
import { icon } from './icons.js';

let cur = null;   // offene Ansicht: { el, shots, i, prevFocus }

const fsEl = () => document.fullscreenElement ?? document.webkitFullscreenElement ?? null;
/** Kann der Browser Elemente ins Vollbild holen? */
export const fullscreenOk = () => typeof document !== 'undefined' && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);

function paint() {
  const { el, shots, i } = cur;
  const s = shots[i];
  const img = el.querySelector('.ekfs-img');
  img.src = s.src;
  img.alt = `Vorschau: ${s.title}`;
  el.querySelector('.ekfs-t').textContent = s.title;
  el.querySelector('.ekfs-n').textContent = `${i + 1} / ${shots.length}`;
  el.querySelector('[data-ekfs="prev"]').disabled = i === 0;
  el.querySelector('[data-ekfs="next"]').disabled = i === shots.length - 1;
}

function step(d) {
  if (!cur) return;
  const j = Math.min(cur.shots.length - 1, Math.max(0, cur.i + d));
  if (j === cur.i) return;
  cur.i = j;
  paint();
}

/** Ansicht schließen (verlässt auch das Vollbild des Browsers) */
export function closeEinkFullscreen() {
  if (!cur) return;
  const { el, prevFocus } = cur;
  cur = null;
  document.removeEventListener('keydown', onKey, true);
  document.removeEventListener('fullscreenchange', onFsChange);
  document.removeEventListener('webkitfullscreenchange', onFsChange);
  if (fsEl() === el) (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
  el.remove();
  document.documentElement.classList.remove('ekfs-open');
  if (prevFocus && document.contains(prevFocus)) prevFocus.focus?.({ preventScroll: true });
}

function onFsChange() { if (cur && cur.native && fsEl() !== cur.el) closeEinkFullscreen(); }

// Tastatur vor den Dialog-Handlern (ui.js) abfangen: Esc schließt nur diese Ansicht, Tab bleibt in ihr
function onKey(e) {
  if (!cur) return;
  const k = e.key;
  if (k === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeEinkFullscreen(); return; }
  if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); e.stopImmediatePropagation(); step(k === 'ArrowLeft' ? -1 : 1); return; }
  if (k === 'Tab') {
    e.stopImmediatePropagation();
    const list = [...cur.el.querySelectorAll('button:not(:disabled)')];
    const a = document.activeElement, n = list.indexOf(a);
    e.preventDefault();
    const next = list[(n < 0 ? 0 : n + (e.shiftKey ? -1 : 1) + list.length) % list.length];
    next?.focus();
  }
}

/**
 * Vollbild öffnen.
 * @param {{id: string, title: string, src: string}[]} shots Seiten mit Bildadresse (data:-URL)
 * @param {number} [start] Index der ersten Seite
 */
export function openEinkFullscreen(shots, start = 0) {
  if (!shots?.length) return;
  closeEinkFullscreen();
  const el = document.createElement('div');
  el.className = 'ekfs';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Infomonitor-Vorschau im Vollbild');
  el.innerHTML = `<div class="ekfs-bar">
      <p class="ekfs-cap"><b class="ekfs-t"></b> <span class="ekfs-n"></span></p>
      <button type="button" class="ekfs-btn ekfs-x" data-ekfs="close" aria-label="Vollbild beenden">${icon('fullscreen-exit', { size: 20 })}<span>Vollbild beenden</span></button>
    </div>
    <div class="ekfs-stage">
      <button type="button" class="ekfs-btn ekfs-nav" data-ekfs="prev" aria-label="Vorige Seite">${icon('back', { size: 24 })}</button>
      <div class="ekfs-dev"><img class="ekfs-img" width="528" height="792" alt=""></div>
      <button type="button" class="ekfs-btn ekfs-nav" data-ekfs="next" aria-label="Nächste Seite">${icon('chev-right', { size: 24 })}</button>
    </div>
    <p class="ekfs-hint">${esc('Pfeiltasten oder Wischen blättern · Esc beendet')}</p>`;
  document.body.append(el);
  document.documentElement.classList.add('ekfs-open');
  cur = { el, shots, i: Math.min(shots.length - 1, Math.max(0, start)), prevFocus: document.activeElement, native: false };
  paint();
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ekfs]');
    if (!b) return;
    const a = b.dataset.ekfs;
    if (a === 'close') closeEinkFullscreen();
    else step(a === 'prev' ? -1 : 1);
  });
  // Wischen (Handy): waagerecht ab 40 px
  let x0 = null;
  el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1); });
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);
  el.querySelector('[data-ekfs="close"]').focus({ preventScroll: true });
  // Echtes Vollbild, wo möglich; schlägt es fehl, bleibt die fensterfüllende Ebene (Rückfall)
  const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
  if (fullscreenOk() && req) {
    try {
      const p = req.call(el, { navigationUI: 'hide' });
      const ok = () => { if (cur?.el === el) { cur.native = true; el.classList.add('ekfs-native'); } };
      if (p?.then) p.then(ok, () => el.classList.add('ekfs-fallback')); else ok();
    } catch { el.classList.add('ekfs-fallback'); }
  } else el.classList.add('ekfs-fallback');
}
