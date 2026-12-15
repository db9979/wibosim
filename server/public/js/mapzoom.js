// Zoom und Verschieben der Karte von Wiborien: Element <wibo-karte> (gezeichnet von art/map.js als Rahmen um das SVG).
// Der Ausschnitt ist eine viewBox-Transformation des SVG (keine Bibliothek); Städte, Beschriftungen und Firmen halten
// ihre Größe über die CSS-Variable --iz (1 / Vergrößerung), feinere Details erscheinen über die Klassen l2/l3.
// Bedienung: Strg/Cmd + Mausrad bzw. Trackpad-Pinch zoomt zur Mausposition (ohne Strg scrollt die Seite weiter, ein
// Hinweis blendet sich ein), Ziehen mit der Maus verschiebt, Doppelklick/Doppeltipp zoomt hinein, am Handy Pinch und
// Ziehen mit zwei Fingern (ein Finger scrollt die Seite), Knöpfe +, − und Zurücksetzen, Tastatur (Plus, Minus,
// Pfeiltasten, 0), solange die Karte den Fokus hat. Der Ausschnitt je Karte bleibt beim Neuzeichnen erhalten (Kennung
// data-map), damit Aktualisierungen der Seite ihn nicht zurücksetzen. Bei „Animationen reduzieren“ ohne Übergang.
// Wetterebene (art/mapwx.js): eine HTML-Ebene in Kartenkoordinaten, die show() per transform über das SVG legt; sie
// bewegt sich nur, solange die Karte sichtbar und der Tab aktiv ist (Klassen wx-run, wx-l1, wx-still nach wxLevel).
import { clampView, viewBoxOf, lodCls, ZOOM_MAX } from './art/map.js';
import { VIEW } from './art/geopaths.js';
import { reducedMotion } from './fx/motion.js';
import { wxLevel } from './fx/wxanim.js';

const views = new Map();   // Karten-Kennung → {z, cx, cy}
const clicks = new Map();  // Karten-Kennung → letzter Klick {t, x, y} (Doppelklick über Neuzeichnen hinweg)
const FULL = { z: 1, cx: VIEW[0] / 2, cy: VIEW[1] / 2 };
/** gespeicherter Ausschnitt einer Karte (oder null = ganze Karte) */
export const mapView = (id) => views.get(id) ?? null;
/** Ausschnitt setzen (null = ganze Karte); wirkt auf eine bereits gezeichnete Karte sofort */
export function setMapView(id, v) {
  if (v) views.set(id, clampView(v)); else views.delete(id);
  for (const el of document.querySelectorAll(`wibo-karte[data-map="${CSS.escape(id)}"]`)) el.show?.(views.get(id) ?? FULL);
}

/** Pixel je Karteneinheit bei Vergrößerung 1 (preserveAspectRatio meet) */
const unit = (r) => Math.min(r.width / VIEW[0], r.height / VIEW[1]) || 1;

// Wetterebene: nur sichtbare Karten bewegen sich; versteckter Tab oder geänderte Einstellung gleichen alle Karten ab
let wxIo = null;
const syncAll = () => { for (const k of document.querySelectorAll('wibo-karte')) k.wxSync?.(); };
function wxObserve(el) {
  if (typeof IntersectionObserver !== 'function') return;
  if (!wxIo) {
    wxIo = new IntersectionObserver((es) => { for (const e of es) { e.target.wxVis = e.isIntersecting; e.target.wxSync?.(); } });
    document.addEventListener('visibilitychange', syncAll);
    document.addEventListener('wibo:motion', syncAll);
    document.addEventListener('wibo:wxanim', syncAll);
  }
  wxIo.observe(el);
}

class WiboKarte extends HTMLElement {
  connectedCallback() {
    this.id_ = this.dataset.map || 'map';
    this.v = views.get(this.id_) ?? FULL;
    this.show(this.v);
    if (this.querySelector('.map-wxl')) {
      this.wxSync();
      wxObserve(this);
      if (!this.ro && typeof ResizeObserver === 'function') { this.ro = new ResizeObserver(() => this.placeWx()); this.ro.observe(this); }
    }
    if (this.bound) return;
    this.bound = true;
    this.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    this.addEventListener('pointerdown', (e) => this.onDown(e));
    this.addEventListener('pointermove', (e) => this.onMove(e));
    this.addEventListener('pointerup', (e) => this.onUp(e));
    this.addEventListener('pointercancel', (e) => this.onUp(e));
    this.addEventListener('touchstart', (e) => this.onTouch(e), { passive: true });
    this.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
    this.addEventListener('touchend', (e) => this.onTouch(e), { passive: true });
    this.addEventListener('touchcancel', (e) => this.onTouch(e), { passive: true });
    this.addEventListener('click', (e) => this.onClick(e), true);
    this.addEventListener('keydown', (e) => this.onKey(e));
  }
  disconnectedCallback() { cancelAnimationFrame(this.raf); this.raf = 0; clearTimeout(this.wxT); this.wxT = 0; this.wxAt = ''; this.classList.remove('wx-mv'); wxIo?.unobserve(this); this.ro?.disconnect(); this.ro = null; }
  get svg() { return this.querySelector('svg.map-svg'); }
  /** Bewegung der Wetterebene: still (Einstellung), dezent oder voll; läuft nur sichtbar und bei aktivem Tab */
  wxSync() {
    const lv = wxLevel(true);
    this.classList.toggle('wx-still', lv === 0);
    this.classList.toggle('wx-l1', lv === 1);
    this.classList.toggle('wx-run', lv > 0 && this.wxVis !== false && !document.hidden);
  }
  /** Wetterebene deckungsgleich zum SVG-Ausschnitt legen (Kartenkoordinaten → Pixel des Rahmens) */
  placeWx(r = this.svg?.getBoundingClientRect()) {
    const l = this.querySelector('.map-wxl');
    if (!l || !r?.width) return;
    const s = unit(r) * this.v.z, f = (x) => Math.round(x * 100) / 100;
    l.style.transform = `translate(${f(r.width / 2 - this.v.cx * s)}px,${f(r.height / 2 - this.v.cy * s)}px) scale(${Math.round(s * 10000) / 10000})`;
  }

  /** Während Zoom und Verschieben blendet die Wetterebene kurz aus und wird erst danach neu gelegt: so muss sie nicht
   *  in jedem Bild in neuer Größe gerastert werden, und der Übergang bleibt auch auf schwachen Geräten flüssig */
  moveWx(r) {
    if (!this.querySelector('.map-wxl')) return;
    const at = viewBoxOf(this.v);
    if (!this.wxAt || (this.wxAt === at && !this.wxT)) { this.wxAt = at; this.placeWx(r); return; }
    this.hideWx();
  }
  /** Wetterebene bis kurz nach der letzten Bewegung ausblenden (schon vor dem ersten Bild des Übergangs) */
  hideWx() {
    if (!this.wxAt) return;
    this.classList.add('wx-mv');
    clearTimeout(this.wxT);
    this.wxT = setTimeout(() => { this.wxT = 0; this.wxAt = viewBoxOf(this.v); this.placeWx(); this.classList.remove('wx-mv'); }, 180);
  }

  /** Ausschnitt ins SVG schreiben (viewBox, Gegenskalierung, Detailstufe, Zustand der Knöpfe) */
  show(v) {
    const s = this.svg;
    this.v = clampView(v);
    if (!s) return;
    const vb = viewBoxOf(this.v);
    if (s.getAttribute('viewBox') !== vb) s.setAttribute('viewBox', vb);
    // Gegenskalierung: Namen und Zeichen wachsen beim Zoomen nicht mit; auf kleinen Karten (Handy) wachsen sie nur, bis
    // sie gut lesbar sind (0,75 px je Karteneinheit, Ortsnamen gut 12 px), und bleiben dann gleich groß
    const r = s.getBoundingClientRect(), u1 = r.width ? unit(r) : 1, sc = u1 * this.v.z;
    s.style.setProperty('--iz', String(Math.round((1000 * Math.max(u1, Math.min(sc, 0.75))) / sc) / 1000));
    s.style.setProperty('--izd', String(Math.round(1000 * this.v.z ** -0.65) / 1000));   // Zierzeichen wachsen gedämpft
    s.setAttribute('class', `map-svg zoomable${lodCls(this.v.z)}`);
    if (r.width) this.moveWx(r);
    this.classList.toggle('zoomed', this.v.z > 1.001);
    const b = (k) => this.querySelector(`[data-zoom="${k}"]`);
    if (b('in')) b('in').disabled = this.v.z >= ZOOM_MAX - 1e-3;
    if (b('out')) b('out').disabled = this.v.z <= 1.001;
    if (b('reset')) b('reset').disabled = this.v.z <= 1.001;
  }
  /** Ausschnitt übernehmen und merken; anim: weicher Übergang (außer bei „Animationen reduzieren“) */
  set(v, anim = false) {
    const to = clampView(v);
    views.set(this.id_, to);
    if (viewBoxOf(to) !== viewBoxOf(this.v)) this.hideWx();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    if (!anim || reducedMotion()) {
      // während Gesten höchstens einmal je Bild zeichnen
      this.next = to;
      if (!this.rafG) this.rafG = requestAnimationFrame(() => { this.rafG = 0; this.show(this.next); });
      return;
    }
    const from = this.v, t0 = performance.now(), dur = 220;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
      // Vergrößerung geometrisch, Mitte so, dass sich der Übergang wie ein Zoom auf den Zielpunkt anfühlt
      const z = from.z * (to.z / from.z) ** e;
      this.show({ z, cx: from.cx + (to.cx - from.cx) * e, cy: from.cy + (to.cy - from.cy) * e });
      this.raf = k < 1 ? requestAnimationFrame(step) : 0;
    };
    this.raf = requestAnimationFrame(step);
  }
  /** um Faktor f zoomen, Bildschirmpunkt (px, py) bleibt fest (ohne Punkt: Mitte) */
  zoomBy(f, px, py, anim = false) {
    const r = this.svg?.getBoundingClientRect();
    if (!r?.width) return;
    const base = views.get(this.id_) ?? this.v;
    const z = Math.max(1, Math.min(ZOOM_MAX, base.z * f));
    const mx = px ?? r.left + r.width / 2, my = py ?? r.top + r.height / 2;
    const u = unit(r), ox = mx - (r.left + r.width / 2), oy = my - (r.top + r.height / 2);
    // Kartenpunkt unter dem Zeiger vor und nach dem Zoom gleich
    const ux = base.cx + ox / (u * base.z), uy = base.cy + oy / (u * base.z);
    this.set({ z, cx: ux - ox / (u * z), cy: uy - oy / (u * z) }, anim);
    this.say();
  }
  /** um Bildschirm-Pixel verschieben */
  panBy(dx, dy, anim = false) {
    const r = this.svg?.getBoundingClientRect();
    if (!r?.width) return;
    const base = views.get(this.id_) ?? this.v, s = unit(r) * base.z;
    this.set({ z: base.z, cx: base.cx - dx / s, cy: base.cy - dy / s }, anim);
  }
  reset() { this.set(FULL, true); this.say(); }
  /** Zoomstufe für Bildschirmleser ansagen */
  say() {
    const live = this.querySelector('[data-zoom-live]');
    const z = (views.get(this.id_) ?? FULL).z;
    if (live) live.textContent = z <= 1.001 ? 'Ganze Karte' : `Vergrößerung ${Math.round(z * 100)} Prozent`;
  }
  tip(text) {
    const t = this.querySelector('.map-tip');
    if (!t) return;
    if (text) t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.tipT);
    this.tipT = setTimeout(() => t.classList.remove('show'), 1400);
  }

  // ------------------------------------------------ Mausrad und Trackpad
  onWheel(e) {
    if (!(e.ctrlKey || e.metaKey)) { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) this.tip(/Mac/i.test(navigator.platform) ? 'Cmd oder Strg + Mausrad zum Zoomen' : 'Strg + Mausrad zum Zoomen'); return; }
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    this.zoomBy(Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.0022), e.clientX, e.clientY);
  }
  // ------------------------------------------------ Ziehen mit Maus oder Stift
  onDown(e) {
    if (e.pointerType === 'touch' || e.button !== 0 || e.target.closest?.('.map-ctl, .map-legend, .map-wxb')) return;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
  }
  onMove(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    if (!d.moved) { d.moved = true; try { this.setPointerCapture(e.pointerId); } catch { /* egal */ } this.classList.add('dragging'); }
    this.panBy(e.clientX - d.lx, e.clientY - d.ly);
    d.lx = e.clientX; d.ly = e.clientY;
  }
  onUp(e) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null;
    this.classList.remove('dragging');
    if (d.moved) { this.noClick = performance.now(); try { this.releasePointerCapture(e.pointerId); } catch { /* egal */ } }
  }
  // ------------------------------------------------ Touch: zwei Finger zoomen und verschieben, einer scrollt die Seite
  onTouch(e) {
    if (e.touches.length === 2) {
      const [a, b] = e.touches, r = this.svg?.getBoundingClientRect();
      if (!r?.width) return;
      const mx = (a.clientX + b.clientX) / 2, my = (a.clientY + b.clientY) / 2;
      const v = views.get(this.id_) ?? this.v, u = unit(r);
      const ox = mx - (r.left + r.width / 2), oy = my - (r.top + r.height / 2);
      this.pinch = { d0: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, z0: v.z, ux: v.cx + ox / (u * v.z), uy: v.cy + oy / (u * v.z), u, r };
      this.noClick = performance.now();
    } else if (this.pinch) { this.pinch = null; this.noClick = performance.now(); }
  }
  onTouchMove(e) {
    const p = this.pinch;
    if (!p || e.touches.length !== 2) return;
    e.preventDefault();
    const [a, b] = e.touches;
    const z = Math.max(1, Math.min(ZOOM_MAX, p.z0 * (Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / p.d0)));
    const ox = (a.clientX + b.clientX) / 2 - (p.r.left + p.r.width / 2), oy = (a.clientY + b.clientY) / 2 - (p.r.top + p.r.height / 2);
    // der Kartenpunkt zwischen den Fingern bleibt zwischen den Fingern
    this.set({ z, cx: p.ux - ox / (p.u * z), cy: p.uy - oy / (p.u * z) });
  }
  // ------------------------------------------------ Klicks: Knöpfe, Doppelklick, kein Klick nach dem Ziehen
  onClick(e) {
    const zb = e.target.closest?.('[data-zoom]');
    if (zb) {
      e.preventDefault(); e.stopPropagation();
      if (zb.dataset.zoom === 'in') this.zoomBy(1.6, undefined, undefined, true);
      else if (zb.dataset.zoom === 'out') this.zoomBy(1 / 1.6, undefined, undefined, true);
      else this.reset();
      return;
    }
    if (this.noClick && performance.now() - this.noClick < 350) { e.preventDefault(); e.stopPropagation(); return; }
    if (!e.target.closest?.('svg') || e.target.closest?.('.map-firm')) return;
    // Doppelklick/Doppeltipp: der erste Klick wählt wie gewohnt die Region, der zweite zoomt hinein
    const now = performance.now(), last = clicks.get(this.id_);
    clicks.set(this.id_, { t: now, x: e.clientX, y: e.clientY });
    if (last && now - last.t < 380 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 28 && e.detail !== 0) {
      e.preventDefault(); e.stopPropagation();
      clicks.delete(this.id_);
      const z = (views.get(this.id_) ?? FULL).z;
      if (z >= ZOOM_MAX - 1e-3) this.reset(); else this.zoomBy(2, e.clientX, e.clientY, true);
      // Neuzeichnen nach dem ersten Klick hat den Rahmen ersetzt: das neue Element zoomt
    }
  }
  // ------------------------------------------------ Tastatur
  onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = 70;
    const k = e.key;
    // ganze Karte: Pfeiltasten scrollen weiter die Seite
    if (k.startsWith('Arrow') && (views.get(this.id_) ?? FULL).z <= 1.001) return;
    if (k === '+' || k === '=' || k === 'Add') this.zoomBy(1.5, undefined, undefined, true);
    else if (k === '-' || k === '_' || k === 'Subtract') this.zoomBy(1 / 1.5, undefined, undefined, true);
    else if (k === '0') this.reset();
    else if (k === 'ArrowLeft') this.panBy(step, 0, true);
    else if (k === 'ArrowRight') this.panBy(-step, 0, true);
    else if (k === 'ArrowUp') this.panBy(0, step, true);
    else if (k === 'ArrowDown') this.panBy(0, -step, true);
    else return;
    e.preventDefault();
  }
}
if (typeof customElements !== 'undefined' && !customElements.get('wibo-karte')) customElements.define('wibo-karte', WiboKarte);
