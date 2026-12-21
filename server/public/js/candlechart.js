// Interaktiver Kurschart (Canvas, ohne Bibliotheken): Kerzen, Linie oder Fläche, Volumen, Fadenkreuz mit Infozeile,
// Zoom und Verschieben (chartzoom.js), gleitende Durchschnitte und Bollinger-Bänder, eigene Trades und Order-Linien.
// Gezeichnet wird nur der sichtbare Ausschnitt, gebündelt in einem requestAnimationFrame. Neue Kurse gleiten in ~300 ms
// zum Ziel (laufende Kerze, Linienende, Preisschild); ein dezent pulsierender Punkt (CSS) markiert den letzten Kurs.
// Bei „Bewegung reduzieren“ springt alles, und ohne Sichtbarkeit (anderer Tab, weggescrollt) wird nicht gezeichnet.
import { num, time, date, compact } from './util.js';
import { ZoomCtl } from './chartzoom.js';
import { tickDec } from './ticksize.js';   // Nachkommastellen nach Kursraster
import { EVENT_KINDS, clusterMarks } from './chartevents.js';   // Ereignismarker auf der Zeitachse
import { oscPanes } from './chartosc.js';      // Unterfenster: RSI, MACD, Stochastik, ATR (nur bei neuen Daten gerechnet)
import { drawPanes } from './chartpanes.js';
import {
  visibleRange, indexAt, xOf, aggregate, bucketSize, priceRange, scaleRange, niceStep, stepDecimals,
  timeTicks, tickEvery, indicatorsInto, indState, indNote, recalcFrom, headKeys, droppedFront, isFull, barKey, glideAt, glideTo,
  MIN_BARS, RES_MIN, pickRes, bodyWidth, remapView, timeAtIndex, indexAtTime, monoCurve, placeTags,
} from './chartview.js';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- Farben (aus CSS-Variablen, je Farbschema einmal aufgelöst)
let colCache = null;
const COLS = {
  up: ['--up', '#22c55e'], down: ['--down', '#ef4444'], text: ['--muted', '#8b97ad'], line: ['--line', '#222c42'],
  accent: ['--accent', '#3b82f6'], gold: ['--gold', '#f5b942'], fg: ['--text', '#dfe6f3'], bg: ['--panel', '#121826'],
  onSignal: ['--on-signal', '#0b0f17'], tip: ['--tip-bg', '#0d1422'],
  grid: ['--cc-grid', 'rgba(127,127,127,.14)'], ma1: ['--cc-ma1', '#3b82f6'], ma2: ['--cc-ma2', '#f5b942'], bb: ['--cc-bb', '#a78bfa'],
  crossBg: ['--cc-cross-bg', '#dfe6f3'], crossFg: ['--cc-cross-fg', '#121826'],
};
function colors() {
  if (colCache) return colCache;
  const probe = document.createElement('span');
  probe.style.display = 'none';
  document.body.appendChild(probe);
  const out = {};
  for (const [k, [v, fb]] of Object.entries(COLS)) {
    probe.style.color = fb;
    probe.style.color = `var(${v}, ${fb})`;
    out[k] = getComputedStyle(probe).color || fb;
  }
  probe.remove();
  return (colCache = out);
}
/** Farbe mit Deckkraft (rgb(), rgba(), color(srgb …), #rrggbb) */
function alpha(c, a) {
  const s = String(c).trim();
  let m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).slice(0, 3); return `rgba(${p.join(',')},${a})`; }
  m = /^color\((\S+)\s+([^/)]+?)(?:\s*\/\s*[^)]+)?\)$/i.exec(s);
  if (m) return `color(${m[1]} ${m[2].trim()} / ${a})`;
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return `rgba(${[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(',')},${a})`;
  return s;
}

const charts = new Set();
if (typeof document !== 'undefined') {
  document.addEventListener('wibo:theme', () => {
    colCache = null;
    for (const ch of charts) { if (!ch.c.isConnected) continue; ch.redraw(); }
  });
}

const FONT = '11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const escH = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FADE_MS = 420;
const ease = (p) => 1 - (1 - p) ** 3;

function wrapText(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  for (const w of String(text).split(/\s+/)) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}

/**
 * Kurschart. set(bars, opt) mit bars [{t?|ts?|day?, o, h, l, c, v}] und
 * opt: {style: 'candle'|'line'|'area', fit (Standardansicht: alles), viewKey (andere Daten → Ausschnitt zurücksetzen),
 *       last, indicative, prevClose (gestrichelt), base (Zeitraumbeginn → Farbe), xLabel(b), tipTitle(b), empty,
 *       off {from, to?, label?} (außerbörslicher Zeitraum der Kerzen b.t, hinterlegt und beschriftet),
 *       mid (aktuelle Mitte des Market Makers: dünne Linie „Mitte“ über den außerbörslichen Bereich, mit b.m der Kerzen),
 *       daily (ohne Kursmarke, Beschriftung b.label), ind {ma20, ma50, bb},
 *       marks [{i (Index in bars), buy {qty, px}|null, sell {qty, px}|null, tip [Text], off?}] eigene Trades (chartmarks.js;
 *       off: außerbörslich ausgeführt → zusätzlich beschriftet „dein Kauf“/„dein Verkauf“),
 *       levels [{p, kind: 'stop'|'tp'|'limit', side, label, tip}] aktive eigene Orders als Linien,
 *       events [{i, kind, items [{title, text?}]}] Ereignisse (chartevents.js) als antippbare Marken in einer Leiste über der Zeitachse,
 *       baseLabel (Text zur Veränderung im Tooltip, Standard „im Zeitraum“),
 *       osc (Einstellungen der Unterfenster, chartosc.js cleanOsc), warm (Kerzen vor bars in derselben Kerzenlänge: Vorlauf
 *       der Unterfenster und der gleitenden Durchschnitte/Bollinger, nicht gezeigt), panes [Unterfenster von außen, z. B. Orderbuch-Schieflage],
 *       overlay(ctx, G, layer) (zeichnet Zusätzliches: layer 'plot' in der Kursfläche, 'axis' an der Preisachse; G = Lage, auch als chart.geom),
 *       liveBar (letzte Kerze läuft noch: Anzeige-Zwischenkurse bewegen auch sie), minBars (Mindestanzahl sichtbarer Balken), res {ms, levels [ms grob → fein], from {ms: erste Zeit}, base (Kerzenlänge des Spiels; gröbere Stufen sind gebündelt), max (höchstens
 *       so viele Kerzen im Bild, sonst gröber bündeln), full (Stufe für „Alles“), onRes(ms, win)}:
 *       Kerzenlänge der Balken und mögliche Auflösungen; beim Zoomen bittet der Chart per onRes um eine andere,
 *       der Aufrufer liefert dann mit set() die Balken dieser Auflösung (gleicher Zeitbereich bleibt im Bild)}
 */
export class CandleChart {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.bars = []; this.opt = {};
    this.key = null; this.n0 = 0; this.head = [];
    this.hoverPt = null;
    this.yk = 1;               // senkrechte Streckung (Ziehen an der Preisachse)
    this.raf = 0;
    this.gl = null;            // Gleiten des laufenden Kurses {from, to, t0, bk} (chartview.js glideTo)
    this.visible = true;       // im Bild (IntersectionObserver); sonst wird erst beim Einblenden gezeichnet
    this.dirty = false;
    this.layout = { w: 100, axis: 60 };
    this.ind = indState();     // MA 20, MA 50, Bollinger über Vorlauf und gezeigte Kerzen (chartview.js indicatorsInto)
    charts.add(this);
    canvas.ccChart = this;     // für Prüfungen im Browser (Ausschnitt lesen)
    this.zoom = new ZoomCtl(canvas, {
      count: () => this.bars.length,
      plot: () => this.layout,
      redraw: () => this.redraw(),
      hover: (p) => { this.hoverPt = p; this.redraw(); },
      yScale: (f) => { this.yk = Math.max(0.25, Math.min(8, this.yk * f)); this.redraw(); },
      yReset: () => { this.yk = 1; this.redraw(); },
      announce: (msg) => this.announce(msg),
      minBars: () => this.opt.minBars ?? MIN_BARS,
      onReset: () => this.wantRes('full'),
    });
    this.resMs = 0;            // Kerzenlänge der gezeigten Balken (opt.res.ms)
    this.resWin = null;        // erbetener Zeitbereich für den Wechsel der Auflösung
    // Tastatur und Screenreader: fokussierbar, Bedienhinweis und Ansage nach Tastaturbedienung
    const wrap = canvas.parentElement;
    if (!canvas.hasAttribute('tabindex')) canvas.tabIndex = 0;
    canvas.setAttribute('aria-roledescription', 'Kurschart');
    if (wrap && !wrap.querySelector('.cc-help')) {
      const id = `${canvas.id || 'cc'}Help`;
      wrap.insertAdjacentHTML('beforeend', `<p class="sr cc-help" id="${id}">Pfeiltasten links und rechts verschieben den Ausschnitt, Plus und Minus zoomen, 0 zeigt den ganzen Zeitraum, Pos1 und Ende springen zum Anfang bzw. zu den neuesten Kursen.</p><p class="sr cc-live" aria-live="polite"></p>
        <div class="cc-ctl" role="group" aria-label="Zoom">
          <button type="button" class="cc-b" data-cc="out" aria-label="Verkleinern" title="Verkleinern (Minus)"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12h12"/></svg></button>
          <button type="button" class="cc-b" data-cc="in" aria-label="Vergrößern" title="Vergrößern (Plus)"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 12h12M12 6v12"/></svg></button>
          <button type="button" class="cc-b cc-reset" data-cc="reset" title="Ganzen Zeitraum zeigen (0 oder Doppeltippen)">Alles</button>
        </div>`);
      canvas.setAttribute('aria-describedby', id);
      wrap.querySelector('.cc-ctl').addEventListener('click', (e) => {
        const b = e.target.closest('[data-cc]');
        if (!b) return;
        const z = this.zoom, n = this.bars.length, v = z.get();
        if (b.dataset.cc === 'reset') z.reset();
        else z.set({ ...v, ...zoomed(v, b.dataset.cc === 'in' ? 0.7 : 1 / 0.7, n, this.opt.minBars ?? MIN_BARS) });
      });
    }
    this.ro = new ResizeObserver(() => this.redraw());
    this.ro.observe(wrap ?? canvas);
    // pulsierender Punkt am letzten Kurs (Linie/Fläche): CSS-Animation, kostet kein Zeichnen je Bild
    this.pulse = null;
    if (wrap) {
      this.pulse = document.createElement('span');
      this.pulse.className = 'cc-pulse';
      this.pulse.setAttribute('aria-hidden', 'true');
      wrap.appendChild(this.pulse);
    }
    if (typeof IntersectionObserver === 'function') {
      this.io = new IntersectionObserver((es) => {
        const vis = es.some((e) => e.isIntersecting);
        if (vis === this.visible) return;
        this.visible = vis;
        if (vis && this.dirty) this.redraw();
        if (!vis) this.pulse?.classList.remove('on');
      });
      this.io.observe(canvas);
    }
  }

  /** @param {object[]} bars @param {object} opt */
  set(bars, opt = {}) {
    bars = bars ?? [];
    const key = opt.viewKey ?? '';
    const n = bars.length;
    const fit = !!(opt.fit || opt.style !== 'candle');
    let rf, same = false;
    const ms = opt.res?.ms ?? 0;
    if (key !== this.key) {
      // weicher Übergang beim Wechsel des Zeitraums: altes Bild festhalten (bis die neuen Balken da sind)
      if (this.key !== null && this.bars.length && !reduced() && this.visible) this.snap = this.snapshot();
      this.fade = null;
      this.closeEv();
      this.key = key; this.yk = 1; this.zoom.restart(fit); rf = 0; this.resWin = null;
    } else if (ms !== this.resMs && this.resMs && ms) {
      // andere Auflösung für denselben Wert: gleicher Zeitbereich in den neuen Balken
      const from = { bars: this.bars, ms: this.resMs }, to = { bars, ms };
      const v = remapView(this.zoom.get(), from, to, this.resWin);
      this.bars = bars;          // vor remap: der Ausschnitt wird an den neuen Balken begrenzt
      this.zoom.remap(v, (x) => indexAtTime(bars, timeAtIndex(from.bars, x, from.ms), ms));
      this.resWin = null; rf = 0;
    } else {
      this.resWin = null;
      const dropped = this.n0 ? droppedFront(this.head, bars) : -1;
      this.zoom.fit = fit;
      this.zoom.data(this.n0, n, dropped);
      rf = recalcFrom(dropped >= 0, this.n0, dropped);
      same = dropped >= 0;
    }
    for (const k of ['ma20', 'ma50', 'bb']) this.ind[k].from = Math.min(this.ind[k].from, rf);
    this.bars = bars; this.opt = opt; this.n0 = n; this.head = headKeys(bars); this.resMs = ms;
    this.seq = (this.seq ?? 0) + 1;   // neue Daten: Unterfenster bei Bedarf neu rechnen (panes())
    if (this.snap && n) { this.fade = { img: this.snap.img, w: this.snap.w, h: this.snap.h, t0: performance.now() }; this.snap = null; }
    this.disp = null;          // echter Kurs: ein Anzeige-Zwischenstand gilt nur bis zum nächsten echten Takt
    this.retarget(same);
    this.redraw();
  }

  /** Kopie des aktuellen Bilds (für den Übergang beim Zeitraumwechsel) */
  snapshot() {
    try {
      const img = document.createElement('canvas');
      img.width = this.c.width; img.height = this.c.height;
      if (!img.width || !img.height) return null;
      img.getContext('2d').drawImage(this.c, 0, 0);
      return { img, w: img.width, h: img.height };
    } catch { return null; }
  }

  /** Ereignis-Hinweis schließen */
  closeEv() {
    if (!this.evPop || this.evPop.hidden) return;
    this.evPop.hidden = true;
    this.evSel = null;
    this.evLayer?.querySelectorAll('[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    this.redraw();
  }

  /** Ereignis-Hinweis zu einer Marke öffnen (pin: per Klick/Tippen festgehalten) */
  openEv(btn, pin) {
    const k = Number(btn.dataset.ev);
    const grp = this.evGroups?.[k];
    if (!grp || !this.evPop) return;
    const xl = this.opt.tipTitle ?? this.xLabel();
    const rows = grp.marks.map((m) => {
      const K = EVENT_KINDS[m.kind];
      const b = this.bars[m.i];
      return `<li class="cc-evi cc-ev-${m.kind}"><span class="cc-evg" aria-hidden="true">${K.glyph}</span><div><p class="cc-evt"><b>${escH(K.label)}</b> <small>${escH(b ? xl(b) : '')}</small></p>${m.items.map((it) => `<p class="cc-evx"><span>${escH(it.title)}</span>${it.text ? `<small>${escH(it.text)}</small>` : ''}</p>`).join('')}</div></li>`;
    }).join('');
    this.evPop.innerHTML = `<button type="button" class="cc-evclose" aria-label="Hinweis schließen">×</button><ul>${rows}</ul>`;
    this.evPop.hidden = false;
    this.evPop.dataset.pin = pin ? '1' : '';
    this.evSel = grp.marks.map((m) => m.i);
    this.evLayer.querySelectorAll('[aria-expanded="true"]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
    btn.setAttribute('aria-expanded', 'true');
    // Lage: über der Marke, waagerecht im Chart gehalten
    const wrap = this.c.parentElement;
    const wr = wrap.getBoundingClientRect(), br = btn.getBoundingClientRect();
    const pw = Math.min(300, wr.width - 12);
    this.evPop.style.width = `${pw}px`;
    const left = Math.max(6, Math.min(wr.width - pw - 6, br.left - wr.left + br.width / 2 - pw / 2));
    this.evPop.style.left = `${left}px`;
    const ph = this.evPop.offsetHeight;
    this.evPop.style.top = `${Math.max(4, br.top - wr.top - ph - 6)}px`;
    this.redraw();
  }

  /** Marken der Ereignisleiste als Knöpfe über dem Canvas (antippbar, fokussierbar, mit Beschriftung) */
  placeEvents(list, X, plotW, top, xl) {
    const wrap = this.c.parentElement;
    if (!wrap) return;
    if (!this.evLayer) {
      this.evLayer = document.createElement('div');
      this.evLayer.className = 'cc-evl';
      this.evLayer.setAttribute('role', 'group');
      this.evLayer.setAttribute('aria-label', 'Ereignisse im Chart');
      wrap.appendChild(this.evLayer);
      this.evPop = document.createElement('div');
      this.evPop.className = 'cc-evpop';
      this.evPop.setAttribute('role', 'dialog');
      this.evPop.setAttribute('aria-label', 'Ereignis');
      this.evPop.hidden = true;
      wrap.appendChild(this.evPop);
      this.evLayer.addEventListener('click', (e) => {
        const b = e.target.closest('[data-ev]');
        if (!b) return;
        if (!this.evPop.hidden && this.evPop.dataset.pin && b.getAttribute('aria-expanded') === 'true') this.closeEv(); else this.openEv(b, true);
      });
      this.evLayer.addEventListener('pointerover', (e) => { const b = e.target.closest('[data-ev]'); if (b && e.pointerType === 'mouse' && !this.evPop.dataset.pin) this.openEv(b, false); });
      this.evLayer.addEventListener('pointerout', (e) => { const b = e.target.closest('[data-ev]'); if (b && e.pointerType === 'mouse' && !this.evPop.dataset.pin && !b.contains(e.relatedTarget)) this.closeEv(); });
      this.evPop.addEventListener('click', (e) => { if (e.target.closest('.cc-evclose')) { this.closeEv(); } });
      document.addEventListener('pointerdown', (e) => { if (!this.evPop.hidden && !this.evPop.contains(e.target) && !this.evLayer.contains(e.target)) this.closeEv(); }, { capture: true, passive: true });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !this.evPop.hidden) { e.stopPropagation(); this.closeEv(); } }, true);
    }
    const marks = list.map((e) => ({ ...e, x: X(e.i) })).filter((m) => m.x >= -4 && m.x <= plotW + 4);
    const groups = clusterMarks(marks, 30);
    const key = groups.map((g) => g.marks.map((m) => `${m.i}${m.kind}`).join(',')).join('|');
    if (key !== this.evKey) {
      this.evKey = key;
      this.evGroups = groups;
      if (!this.evPop.hidden) { this.evPop.hidden = true; this.evSel = null; }
      this.evLayer.innerHTML = groups.map((g, k) => {
        const kinds = [...new Set(g.marks.map((m) => m.kind))];
        const lab = g.marks.map((m) => `${EVENT_KINDS[m.kind].label} ${xl(this.bars[m.i])}: ${m.items[0]?.title ?? ''}`).join('; ');
        return `<button type="button" class="cc-evb cc-ev-${kinds[0]}${kinds.length > 1 ? ' cc-evm' : ''}" data-ev="${k}" aria-expanded="false" aria-label="${escH(lab)}"><span class="cc-evg" aria-hidden="true">${EVENT_KINDS[kinds[0]].glyph}</span>${g.marks.length > 1 ? `<span class="cc-evn" aria-hidden="true">${g.marks.length}</span>` : ''}</button>`;
      }).join('');
    } else this.evGroups = groups;
    this.evLayer.style.top = `${top}px`;
    this.evLayer.style.width = `${plotW}px`;
    const btns = this.evLayer.children;
    for (let k = 0; k < groups.length && k < btns.length; k++) btns[k].style.transform = `translateX(${(Math.max(14, Math.min(plotW - 14, groups[k].x)) - 16).toFixed(1)}px)`;
  }

  /** Um eine andere Auflösung bitten (ms oder 'full' = gröbste mit allem); der Aufrufer antwortet mit set() */
  wantRes(ms, win = null) {
    const R = this.opt.res;
    if (!R?.onRes) return;
    if (ms === 'full') { const top = R.full ?? R.levels[0]; if (R.ms === top) return; ms = top; win = 'full'; }
    if (ms === R.ms) return;
    this.resWin = win;
    queueMicrotask(() => R.onRes(ms, win));
  }

  /**
   * Anzeige-Zwischenkurs (Server: displayticks.js) – nur Darstellung: Linienende, Kurslinie, Preisschild und, wenn die
   * letzte Kerze noch läuft (opt.liveBar), auch sie. Texte zeigen weiter den echten Kurs; set() ersetzt den Stand.
   */
  live(p) {
    const o = this.opt;
    if (!Number.isFinite(p) || !(p > 0) || !this.bars.length || !Number.isFinite(o.last) || o.daily) return;
    this.disp = p;
    this.retarget(true);
    this.redraw();
  }

  /** Ziel des Gleitens neu setzen: laufende (letzte) Kerze und letzter Kurs; same = gleiche Daten wie zuvor */
  retarget(same) {
    const n = this.bars.length;
    if (!n) { this.gl = null; return; }
    const lb = this.bars[n - 1], o = this.opt;
    const d = this.disp ?? null;
    const p = d ?? (Number.isFinite(o.last) && !o.daily ? o.last : lb.c);
    const to = d !== null && o.liveBar
      ? { c: d, h: Math.max(lb.h, d), l: Math.min(lb.l, d), v: lb.v ?? 0, p }
      : { c: lb.c, h: lb.h, l: lb.l, v: lb.v ?? 0, p };
    const prev = this.gl;
    if (prev && same && Object.keys(to).every((k) => prev.to[k] === to[k]) && prev.bk === barKey(lb)) return;
    const jump = !same || reduced() || !this.visible || (typeof document !== 'undefined' && document.hidden);
    this.gl = glideTo(prev, to, barKey(lb), performance.now(), { jump });
  }

  redraw() {
    if (this.raf) return;
    if (!this.visible) { this.dirty = true; return; }   // weggescrollt: erst beim Einblenden zeichnen
    this.dirty = false;
    this.raf = requestAnimationFrame(() => { this.raf = 0; try { this.draw(); } catch (e) { console.error('[chart]', e); } });
  }

  announce(msg) {
    const live = this.c.parentElement?.querySelector('.cc-live');
    if (!live || !this.bars.length) return;
    clearTimeout(this.annT);
    // erst nach der Geste lesen: inzwischen kann die Auflösung (und damit die Balken) gewechselt haben
    this.annT = setTimeout(() => {
      const n = this.bars.length;
      if (!n) return;
      const { from, to } = visibleRange(this.zoom.get(), n);
      const xl = this.xLabel();
      live.textContent = `${msg}: ${xl(this.bars[from])} bis ${xl(this.bars[Math.max(from, to - 1)])}, ${to - from} von ${n} Balken`;
    }, 250);
  }

  xLabel() { const o = this.opt; return o.xLabel ?? ((b) => (o.daily ? (b.label ?? date(b.t)) : time(b.t))); }

  /** Indikatoren bei Bedarf fortschreiben (nur ab dem ersten geänderten Balken; anderer Vorlauf: alles neu) */
  indicators() { indicatorsInto(this.ind, this.bars, this.opt.warm, this.opt.ind ?? {}); }

  /** Unterfenster für die aktuellen Daten (nur neu gerechnet, wenn sich Kerzen, Einstellungen oder fremde Fenster ändern) */
  panes() {
    const o = this.opt, key = `${this.seq}|${JSON.stringify(o.osc ?? null)}`;
    if (this.pc?.key !== key) this.pc = { key, list: o.osc ? oscPanes(this.bars, o.osc, o.warm) : [] };
    return [...this.pc.list, ...(o.panes ?? [])];
  }

  draw() {
    const c = this.c;
    if (!c.isConnected) { this.ro.disconnect(); this.io?.disconnect(); this.zoom.destroy(); charts.delete(this); return; }
    const r = c.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;   // ausgeblendet – ResizeObserver zeichnet beim Einblenden
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const w = Math.round(r.width), h = Math.round(r.height);
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.font = FONT; ctx.setLineDash([]); ctx.lineWidth = 1;
    const col = colors(), o = this.opt, real = this.bars, n = real.length;
    // Gleiten: laufende Kerze und Kurs zwischen altem und neuem Wert (Texte zeigen immer die echten Werte)
    const gv = this.gl && n ? glideAt(this.gl, performance.now()) : null;
    let all = real;
    if (gv) {   // auch nach dem Gleiten: Ziel kann ein Anzeige-Zwischenkurs sein
      const lb = real[n - 1], g = gv.v;
      all = real.slice(0, n - 1);
      all.push({ ...lb, c: g.c, h: Math.max(g.h, lb.o, g.c), l: Math.min(g.l, lb.o, g.c), v: g.v });
    }
    const realLast = o.last ?? real[n - 1]?.c;
    const lastP = gv && !o.daily && Number.isFinite(gv.v.p) ? gv.v.p : realLast;
    // scharfe Haarlinien: auf Gerätepixel ausrichten
    const hair = Math.max(1, Math.round(dpr)) / dpr;
    const snap = (v) => (Math.round(v * dpr) + (Math.max(1, Math.round(dpr)) % 2) / 2) / dpr;
    const wrap = c.parentElement;
    if (!n) {
      this.layout = { w: w - 56, axis: w - 56 };
      wrap?.classList.remove('cc-zoomed');
      this.pulse?.classList.remove('on');
      if (this.evLayer) { this.evLayer.innerHTML = ''; this.evKey = ''; }
      // neuer Zeitraum lädt: bisheriges Bild blass dahinter, statt leer zu blitzen
      if (this.snap && this.snap.w === c.width && this.snap.h === c.height) {
        ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.28; ctx.drawImage(this.snap.img, 0, 0); ctx.restore();
      }
      ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const lines = wrapText(ctx, o.empty ?? 'Noch keine Kursdaten', Math.max(120, Math.min(460, w - 40)));
      lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 17));
      return;
    }
    const style = o.style === 'line' || o.style === 'area' ? (n > 1 ? o.style : 'candle') : 'candle';
    const line = style !== 'candle';
    this.indicators();
    const on = o.ind ?? {}, I = this.ind;

    // Ausschnitt und Preisbereich (Achsenbreite hängt von der Größe der Zahlen ab → zuerst schätzen)
    const est = Math.max(...[all[n - 1].h, o.last, o.indicative].filter(Number.isFinite));
    const axisW = Math.max(54, Math.ceil(ctx.measureText(num(est * 1.05, tickDec(est))).width) + 18);
    const timeH = 22;
    const evs = (o.events ?? []).filter((e) => e.i >= 0 && e.i < n);
    const evH = evs.length ? 34 : 0;   // Ereignisleiste zwischen Kursfläche und Zeitachse
    // Unterfenster (Oszillatoren) zwischen Kursfläche und Ereignisleiste
    const panes = this.panes();
    const ph = panes.length ? Math.max(40, Math.min(84, Math.floor(((h - timeH - evH) * 0.42) / panes.length))) : 0;
    const oscH = ph * panes.length;
    const plotW = Math.max(20, w - axisW), plotH = h - timeH - evH - oscH;
    // Übergang nach Zeitraumwechsel: neue Kurve zeichnet sich von links ein, das alte Bild blendet aus
    const fd = this.fade && this.fade.w === c.width && this.fade.h === c.height ? this.fade : null;
    const fp = fd ? Math.min(1, (performance.now() - fd.t0) / FADE_MS) : 1;
    if (this.fade && (!fd || fp >= 1)) this.fade = null;
    this.layout = { w: plotW, axis: plotW };
    // Abstand der Kursfläche vom unteren Rand (Unterfenster, Ereignisleiste, Zeitachse): die Auswahlleiste am Handy sitzt
    // darüber, damit Ereignismarken und Zeitachse frei bleiben (style.css .cc-sel)
    const plotB = h - plotH;
    if (wrap && this.plotB !== plotB) { this.plotB = plotB; wrap.style.setProperty('--cc-plot-b', `${plotB}px`); }
    const v = this.zoom.get();
    wrap?.classList.toggle('cc-zoomed', !isFull(v, n));
    const { from, to } = visibleRange(v, n);
    const span = v.b - v.a, slot = plotW / span;
    // Auflösung passend zum Zoom: am Anschlag feiner, weit herausgezoomt gröber (nicht während des Gleitens der Daten)
    const R = o.res;
    if (R?.onRes && R.levels?.length > 1 && !this.resWin) {
      const tA = timeAtIndex(real, v.a, R.ms), tB = timeAtIndex(real, v.b, R.ms);
      const want = pickRes(R.ms, R.levels, span, (ms) => !(R.from?.[ms] > tA + R.ms), o.minBars ?? RES_MIN, isFull(v, n), { base: R.base ?? R.levels[0], max: R.max ?? Infinity });
      if (want !== R.ms) this.wantRes(want, { a: tA, b: tB });
    }
    const k = bucketSize(slot, line ? 1 : 2);
    const groups = aggregate(all, from, to, k);
    const extras = [];
    const rightEdge = v.b >= n - 0.5;
    if (line && rightEdge && Number.isFinite(o.last)) extras.push(lastP);
    for (const m of o.marks ?? []) if (m.i >= from && m.i < to) for (const x of [m.buy?.px, m.sell?.px]) if (Number.isFinite(x)) extras.push(x);
    const pushInd = (arr) => { for (let i = from; i < to; i += k) if (Number.isFinite(arr[i])) extras.push(arr[i]); };
    if (on.ma20) pushInd(I.ma20.a);
    if (on.ma50) pushInd(I.ma50.a);
    if (on.bb) { pushInd(I.bb.a.up); pushInd(I.bb.a.lo); }
    const levels = (o.levels ?? []).filter((l) => Number.isFinite(l.p) && l.p > 0);
    const near = [...levels.map((l) => l.p), o.indicative, o.off ? o.mid : NaN, rightEdge ? o.prevClose : NaN, rightEdge && !line ? (Number.isFinite(o.last) ? lastP : NaN) : NaN];
    const pr = scaleRange(priceRange(all, from, to, { line, extras, near, pad: 0.08 }), this.yk);
    const { lo, hi, vmax } = pr;
    const infoRows = plotW < 430 ? 2 : 1;
    const padT = 8 + infoRows * 15 + (on.ma20 || on.ma50 || on.bb ? 15 : 0);
    const volH = Math.max(24, Math.round(plotH * 0.18));
    const priceBot = plotH - Math.round(volH * 0.55) - 6;
    const y = (p) => padT + ((hi - p) / (hi - lo)) * (priceBot - padT);
    const pAt = (yy) => hi - ((yy - padT) / (priceBot - padT)) * (hi - lo);
    const X = (i) => xOf(v, i, plotW);
    const xl = this.xLabel();
    const first = all[0], lastBar = all[n - 1];
    const base = Number.isFinite(o.base) && o.base > 0 ? o.base : first.o;
    const trend = realLast >= base ? col.up : col.down;

    // ---- Gitter und Preisachse
    const step = niceStep(hi - lo, Math.max(3, Math.round((priceBot - padT) / 52)));
    const dec = stepDecimals(step);
    ctx.lineWidth = hair; ctx.strokeStyle = col.grid;
    const yTicks = [];
    for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) { const yy = y(p); if (yy > 4 && yy < plotH - 4) yTicks.push([p, yy]); }
    for (const [, yy] of yTicks) { ctx.beginPath(); ctx.moveTo(0, snap(yy)); ctx.lineTo(plotW, snap(yy)); ctx.stroke(); }
    // Zeitachse: Abstand nach Breite der Beschriftung, immer Vielfache → ruhig beim Verschieben
    const lw = ctx.measureText(xl(lastBar)).width;
    const every = tickEvery(slot, lw + 22);
    const xTicks = timeTicks(from, to, every);
    for (const i of xTicks) { const xx = snap(X(i)); if (xx < 0 || xx > plotW) continue; ctx.beginPath(); ctx.moveTo(xx, 0); ctx.lineTo(xx, plotH + oscH); ctx.stroke(); }

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, plotW, plotH); ctx.clip();
    // ---- außerbörslicher Bereich (Abend-/Wochenendhandel, offex.js): Kerzen mit o.off.from ≤ t < o.off.to hinterlegt
    if (o.off && Number.isFinite(o.off.from)) {
      const inOff = (b) => Number.isFinite(b?.t) && b.t >= o.off.from && !(b.t >= (o.off.to ?? Infinity));
      let i0 = -1, i1 = -1;
      for (let i = 0; i < n; i++) if (inOff(all[i])) { if (i0 < 0) i0 = i; i1 = i; }
      if (i0 >= 0) {
        const x0 = Math.max(0, X(i0) - slot / 2), x1 = Math.min(plotW, X(i1) + slot / 2);
        if (x1 > 0 && x0 < plotW) {
          ctx.fillStyle = alpha(col.gold, 0.08);
          ctx.fillRect(x0, 0, x1 - x0, plotH);
          ctx.strokeStyle = alpha(col.gold, 0.55); ctx.lineWidth = hair; ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(snap(x0), 0); ctx.lineTo(snap(x0), plotH); ctx.stroke(); ctx.setLineDash([]);
          const lbl = o.off.label ?? 'außerbörslich';
          ctx.font = `600 ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
          if (x1 - x0 > ctx.measureText(lbl).width + 10) { ctx.fillStyle = alpha(col.gold, 0.9); ctx.fillText(lbl, x0 + 5, padT + 2); }
          ctx.font = FONT;
        }
      }
    }
    // ---- Volumen (unten, halbtransparent in Kerzenfarbe)
    const bw = bodyWidth(slot * k);   // rund drei Viertel des Platzes, mindestens 1 px Abstand
    for (const g of groups) {
      const vh = ((g.v ?? 0) / (vmax * k)) * volH;
      if (vh <= 0) continue;
      const cx = X(g.i + (g.k - 1) / 2);
      ctx.fillStyle = g.c >= g.o ? col.up : col.down;
      // laufende Kerze kräftiger: ihr Volumenbalken wächst sichtbar mit (gleitet wie die Kerze)
      ctx.globalAlpha = o.liveBar && g.i + g.k >= n ? 0.55 : 0.28;
      ctx.fillRect(Math.round((cx - bw / 2) * dpr) / dpr, plotH - vh, Math.max(hair, Math.round(bw * dpr) / dpr), vh);
    }
    ctx.globalAlpha = 1;
    // ---- Bollinger-Band (Fläche hinter dem Kurs)
    const indPath = (arr, stroke, width = 1.25, dash = []) => {
      ctx.beginPath();
      let started = false;
      for (let i = Math.max(0, from - k); i < Math.min(n, to + k); i += k) {
        const val = arr[i];
        if (!Number.isFinite(val)) { started = false; continue; }
        const xx = X(i), yy = y(val);
        if (started) ctx.lineTo(xx, yy); else { ctx.moveTo(xx, yy); started = true; }
      }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1; }
    };
    if (on.bb) {
      const B = I.bb.a;
      ctx.beginPath();
      const idx = [];
      for (let i = Math.max(0, from - k); i < Math.min(n, to + k); i += k) if (Number.isFinite(B.up[i])) idx.push(i);
      if (idx.length > 1) {
        idx.forEach((i, j) => (j ? ctx.lineTo(X(i), y(B.up[i])) : ctx.moveTo(X(i), y(B.up[i]))));
        for (let j = idx.length - 1; j >= 0; j--) ctx.lineTo(X(idx[j]), y(B.lo[idx[j]]));
        ctx.closePath(); ctx.fillStyle = alpha(col.bb, 0.08); ctx.fill();
      }
      indPath(B.up, alpha(col.bb, 0.75), 1);
      indPath(B.lo, alpha(col.bb, 0.75), 1);
      indPath(B.mid, alpha(col.bb, 0.6), 1, [4, 3]);
    }
    // ---- Kurs: Linie / Fläche / Kerzen
    if (fp < 1) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, plotW * ease(fp) + 1, plotH); ctx.clip(); }
    if (line) {
      const pts = groups.map((g) => [X(g.i + g.k - 1), y(g.c)]);
      // Linie bis an die Ränder fortsetzen (Balken links/rechts außerhalb des Ausschnitts)
      if (from > 0) pts.unshift([X(from - 1), y(all[from - 1].c)]);
      if (to < n) pts.push([X(to), y(all[to].c)]);
      ctx.beginPath();
      // geglättet, aber monoton zwischen den Punkten (kein Überschwingen über Hoch/Tief hinaus, chartview.monoCurve)
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (const c of monoCurve(pts)) ctx.bezierCurveTo(c[0], c[1], c[2], c[3], c[4], c[5]);
      ctx.strokeStyle = trend; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineWidth = 1;
      if (style === 'area') {
        // Verlaufsfläche: oben kräftig an der Kurve, läuft bis zur Volumenzone aus
        let top = priceBot;
        for (const q of pts) if (q[1] < top) top = q[1];
        ctx.lineTo(pts[pts.length - 1][0], plotH); ctx.lineTo(pts[0][0], plotH); ctx.closePath();
        const gr = ctx.createLinearGradient(0, Math.max(padT, top), 0, plotH);
        gr.addColorStop(0, alpha(trend, 0.34)); gr.addColorStop(0.55, alpha(trend, 0.1)); gr.addColorStop(1, alpha(trend, 0));
        ctx.fillStyle = gr; ctx.fill();
      }
      if (to - from <= 14) { ctx.fillStyle = trend; for (let i = from; i < to; i++) { ctx.beginPath(); ctx.arc(X(i), y(all[i].c), 2.5, 0, 7); ctx.fill(); } }
    } else {
      for (const g of groups) {
        const cx = X(g.i + (g.k - 1) / 2);
        const up = g.c >= g.o;
        const cc = up ? col.up : col.down;
        ctx.strokeStyle = ctx.fillStyle = cc;
        ctx.lineWidth = hair;
        const sx = snap(cx);
        ctx.beginPath(); ctx.moveTo(sx, y(g.h)); ctx.lineTo(sx, y(g.l)); ctx.stroke();
        const top = y(Math.max(g.o, g.c)), bh = Math.max(hair, Math.abs(y(g.o) - y(g.c)));
        const bx = Math.round((cx - bw / 2) * dpr) / dpr, bwp = Math.max(hair, Math.round(bw * dpr) / dpr);
        ctx.fillRect(bx, top, bwp, bh);
      }
    }
    if (fp < 1) ctx.restore();
    if (on.ma50) indPath(I.ma50.a, col.ma2, 1.5);
    if (on.ma20) indPath(I.ma20.a, col.ma1, 1.5);
    // zu wenig Kerzen auch mit Vorlauf (junger Wert, kurzer Zeitraum): kurzer Hinweis wie in den Unterfenstern
    const iNote = indNote(on, I.have ?? n);
    if (iNote) {
      ctx.font = FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = Math.min(plotW - 12, ctx.measureText(iNote).width + 14), cy = padT + 10;
      ctx.fillStyle = alpha(col.bg, 0.85); ctx.fillRect(plotW / 2 - tw / 2, cy - 9, tw, 18);
      ctx.fillStyle = col.text; ctx.fillText(iNote, plotW / 2, cy, plotW - 16);
    }
    // ---- Mitte des Market Makers über den außerbörslichen Bereich (dünne Linie „Mitte“): daran wird das Depot abends
    // bewertet; ein einzelner Abschluss zu Geld oder Brief liegt sichtbar neben ihr statt als Kurssprung zu wirken
    const midPts = [];
    let midBox = null;   // Platz der Beschriftung „Mitte“ (eigene Abschlüsse weichen ihr aus)
    if (o.off && Number.isFinite(o.off.from)) {
      const inOff = (b) => Number.isFinite(b?.t) && b.t >= o.off.from && !(b.t >= (o.off.to ?? Infinity));
      const idx = [];
      for (let i = 0; i < n; i++) if (inOff(all[i])) idx.push(i);
      // je Kerze die Mitte zum Abschluss (b.m); davor ohne Wert die nächste bekannte, am Ende die aktuelle Mitte
      let nx = Number.isFinite(o.mid) && !o.off.to ? o.mid : NaN;
      const vals = idx.map(() => NaN);
      for (let j = idx.length - 1; j >= 0; j--) { const m = all[idx[j]].m; if (m > 0) nx = m; vals[j] = nx; }
      idx.forEach((i, j) => { if (Number.isFinite(vals[j])) midPts.push([X(i), y(vals[j])]); });
      if (idx.length && !o.off.to && Number.isFinite(o.mid)) midPts.push([X(idx[idx.length - 1]) + slot / 2, y(o.mid)]);
      if (midPts.length) midPts.unshift([X(idx[0]) - slot / 2, midPts[0][1]]);
      if (midPts.length > 1) {
        ctx.strokeStyle = alpha(col.gold, 0.95); ctx.lineWidth = 1.25; ctx.setLineDash([5, 3]);
        ctx.beginPath(); ctx.moveTo(midPts[0][0], midPts[0][1]);
        for (let j = 1; j < midPts.length; j++) { ctx.lineTo(midPts[j][0], midPts[j - 1][1]); ctx.lineTo(midPts[j][0], midPts[j][1]); }
        ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
        // Beschriftung links vor dem Beginn der Linie, knapp darunter (eigene Abschlüsse stehen darüber bzw. daneben)
        const [lx, ly] = midPts[0];
        ctx.font = `600 ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
        const lbl = 'Mitte', tw = ctx.measureText(lbl).width;
        const tx = Math.max(tw + 6, lx - 4), ty = Math.min(priceBot - 12, ly + 3);
        ctx.fillStyle = alpha(col.bg, 0.85); ctx.fillRect(tx - tw - 3, ty - 1, tw + 6, 14);
        midBox = { x0: tx - tw - 3, x1: tx + 3, y0: ty - 1, y1: ty + 13 };
        ctx.fillStyle = col.gold; ctx.fillText(lbl, tx, ty);
        ctx.font = FONT;
      }
    }
    ctx.restore();

    // ---- Vortagesschluss (gestrichelt, beschriftet)
    if (Number.isFinite(o.prevClose) && !o.daily) {
      const yy = y(o.prevClose);
      if (yy > padT - 4 && yy < priceBot + 4) {
        ctx.setLineDash([2, 4]); ctx.strokeStyle = col.text; ctx.lineWidth = hair;
        ctx.beginPath(); ctx.moveTo(0, snap(yy)); ctx.lineTo(plotW, snap(yy)); ctx.stroke(); ctx.setLineDash([]);
        ctx.font = `600 ${FONT}`; ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
        const t = `Vortag ${num(o.prevClose, 2)}`, tw = ctx.measureText(t).width;
        ctx.fillStyle = alpha(col.bg, 0.8); ctx.fillRect(plotW - tw - 10, yy - 15, tw + 8, 14);
        ctx.fillStyle = col.text; ctx.fillText(t, plotW - 6, yy - 2);
        ctx.font = FONT;
      }
    }
    // ---- Order-Linien (gestrichelt, Beschriftung links)
    const lvColor = (l) => (l.kind === 'stop' ? col.down : l.kind === 'tp' ? col.up : l.side === 'buy' ? col.accent : col.gold);
    const lvY = [];
    if (levels.length) {
      ctx.font = `600 ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      let prevY = -Infinity;
      for (const l of levels) {   // absteigend nach Kurs sortiert → Beschriftungen von oben nach unten
        const out = l.p > hi ? 1 : l.p < lo ? -1 : 0;
        const yy = snap(out > 0 ? padT + 1 : out < 0 ? priceBot - 1 : y(l.p));
        const lc = lvColor(l);
        lvY.push({ l, yy });
        if (!out) { ctx.strokeStyle = lc; ctx.lineWidth = 1.25; ctx.setLineDash([6, 3]); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1; }
        const txt = `${l.label} ${num(l.p, 2)}${out > 0 ? ' ↑' : out < 0 ? ' ↓' : ''}`;
        const tw = ctx.measureText(txt).width + 10;
        const ty = Math.min(priceBot - 8, Math.max(padT + 8, Math.max(yy - 9, prevY + 16)));
        prevY = ty;
        ctx.fillStyle = alpha(col.bg, 0.92); ctx.fillRect(4, ty - 8, tw, 16);
        ctx.strokeStyle = lc; ctx.lineWidth = hair; ctx.strokeRect(snap(4), snap(ty - 8), tw - 1, 15);
        ctx.fillStyle = lc; ctx.fillText(txt, 9, ty + 0.5);
      }
      ctx.font = FONT;
    }
    // ---- eigene Trades (Dreiecke am Ausführungskurs)
    const marks = (o.marks ?? []).filter((m) => m.i >= from && m.i < to);
    for (const m of marks) {
      const cx = X(m.i);
      for (const [kk, d] of [['buy', 1], ['sell', -1]]) {
        if (!m[kk]) continue;
        const py = Math.max(padT, Math.min(priceBot, y(m[kk].px)));
        ctx.beginPath(); ctx.moveTo(cx, py + 2 * d); ctx.lineTo(cx - 6, py + 12 * d); ctx.lineTo(cx + 6, py + 12 * d); ctx.closePath();
        ctx.fillStyle = kk === 'buy' ? col.up : col.down; ctx.strokeStyle = col.bg; ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
        if (m.off) {   // außerbörslich: eigener Abschluss mit dem Market Maker, kein Marktgeschehen → deutlich beschriften
          const lbl = kk === 'buy' ? 'dein Kauf' : 'dein Verkauf';
          ctx.font = `600 ${FONT}`; ctx.textBaseline = 'middle';
          const tw = ctx.measureText(lbl).width + 10;
          const left = cx - 10 - tw >= 2 && cx + 10 + tw > plotW;
          const bx = left ? cx - 10 - tw : Math.min(plotW - tw - 2, cx + 10);
          let by = py + 7 * d;
          if (midBox && bx < midBox.x1 && bx + tw > midBox.x0 && by + 8 > midBox.y0 && by - 8 < midBox.y1) by = d > 0 ? midBox.y0 - 9 : midBox.y1 + 9;
          roundRect(ctx, bx, by - 8, tw, 16, 3); ctx.fillStyle = alpha(col.bg, 0.92); ctx.fill();
          ctx.strokeStyle = kk === 'buy' ? col.up : col.down; ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = kk === 'buy' ? col.up : col.down; ctx.textAlign = 'left'; ctx.fillText(lbl, bx + 5, by + 0.5);
          ctx.font = FONT;
        }
      }
    }

    // ---- Zusätzliches von außen (Zeichnungen, Chance-Risiko-Zonen, Rückblick): in der Kursfläche
    const G = { X, xAt: (f) => ((f - v.a) / span) * plotW, fAt: (x) => v.a + (x / plotW) * span, y, pAt, plotW, plotH, padT, priceBot, from, to, n, k, v, bars: real,
      col, alpha, hair, snap, dpr, w, h, axisW, font: FONT, mono: MONO, lastP, lo, hi, roundRect: (...a) => roundRect(ctx, ...a) };
    this.geom = G;
    if (o.overlay) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, plotW, plotH); ctx.clip(); try { o.overlay(ctx, G, 'plot'); } catch (e) { console.error('[chart overlay]', e); } ctx.restore(); ctx.font = FONT; ctx.setLineDash([]); ctx.lineWidth = 1; ctx.globalAlpha = 1; }
    // ---- Unterfenster (Oszillatoren)
    if (oscH) drawPanes(ctx, panes, { top: plotH, ph, plotW, axisW, from, to, k, n, X, bw, col, alpha, font: FONT, mono: MONO, hair, snap,
      hover: this.hoverPt && this.hoverPt.x >= 0 && this.hoverPt.x < plotW ? Math.max(from, Math.min(to - 1, indexAt(v, this.hoverPt.x, plotW, n))) : null });
    // ---- Achsen: Trennlinie, Preisbeschriftung, Zeitbeschriftung
    ctx.strokeStyle = col.line; ctx.lineWidth = hair;
    ctx.beginPath(); ctx.moveTo(snap(plotW), 0); ctx.lineTo(snap(plotW), plotH + oscH); ctx.moveTo(0, snap(plotH)); ctx.lineTo(w, snap(plotH)); ctx.stroke();
    // Teilstriche: kurz an Preis- und Zeitachse, damit Raster und Beschriftung sichtbar zusammengehören
    ctx.beginPath();
    for (const [, yy] of yTicks) { ctx.moveTo(snap(plotW), snap(yy)); ctx.lineTo(snap(plotW) + 4, snap(yy)); }
    const tickY = plotH + oscH + evH;
    for (const i of xTicks) { const xx = snap(X(i)); if (xx < 0 || xx > plotW) continue; ctx.moveTo(xx, snap(tickY)); ctx.lineTo(xx, snap(tickY) + 4); }
    ctx.stroke();
    // ---- Ereignisleiste: dezentes Band, Marken als Knöpfe darüber (placeEvents); gewählte Marke als Linie durch den Chart
    if (evH) {
      ctx.fillStyle = alpha(col.text, 0.06);
      ctx.fillRect(0, plotH + oscH + 1, plotW, evH - 1);
      ctx.strokeStyle = col.line; ctx.beginPath(); ctx.moveTo(0, snap(plotH + oscH + evH)); ctx.lineTo(plotW, snap(plotH + oscH + evH)); ctx.stroke();
      // senkrechte Hilfslinien je Ereignis (schwach), die gewählte deutlich
      const sel = new Set(this.evSel ?? []);
      for (const e of evs) {
        const xx = X(e.i);
        if (xx < 0 || xx > plotW) continue;
        const on = sel.has(e.i);
        if (!on && e.kind !== 'earnings' && e.kind !== 'split' && e.kind !== 'dividend') continue;
        ctx.strokeStyle = alpha(on ? col.fg : col.text, on ? 0.6 : 0.22); ctx.setLineDash(on ? [] : [2, 4]);
        ctx.beginPath(); ctx.moveTo(snap(xx), padT); ctx.lineTo(snap(xx), plotH + oscH + 4); ctx.stroke(); ctx.setLineDash([]);
      }
    }
    if (evH) this.placeEvents(evs, X, plotW, plotH + oscH + 1, this.opt.tipTitle ?? xl);
    else if (this.evLayer && this.evKey) { this.evLayer.innerHTML = ''; this.evKey = ''; this.evGroups = []; if (this.evPop) this.evPop.hidden = true; }
    // Marken rechts in Rangfolge: letzter Kurs (farbig), indikativer Preis, Vortagesschluss – überlappen sie (schmaler
    // Chart, Kurse nah beieinander), wird die nachrangige knapp versetzt oder weggelassen (placeTags)
    const want = [];
    if (!o.daily && Number.isFinite(lastP)) want.push({ k: 'last', p: lastP, y: y(lastP) });
    if (Number.isFinite(o.indicative)) want.push({ k: 'ind', p: o.indicative, y: y(o.indicative) });
    if (Number.isFinite(o.prevClose) && !o.daily) { const yy = y(o.prevClose); if (yy > padT - 4 && yy < priceBot + 4) want.push({ k: 'prev', p: o.prevClose, y: yy }); }
    const placed = placeTags(want, { h: 18, lo: padT - 2, hi: priceBot + 2 });
    // Achsenwerte nicht unter den Marken zeigen
    const tagY = placed.map((t) => t.y);
    ctx.fillStyle = col.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    for (const [p, yy] of yTicks) if (!tagY.some((t) => Math.abs(t - yy) < 15)) ctx.fillText(num(p, dec), plotW + 7, yy);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const i of xTicks) {
      const xx = X(i), s = xl(all[i]), tw = ctx.measureText(s).width;
      if (xx - tw / 2 < 2 || xx + tw / 2 > plotW - 2) continue;
      ctx.fillText(s, xx, plotH + oscH + evH + timeH / 2 + 1);
    }
    // ---- Marken rechts: letzter Kurs (farbig), indikativer Preis, Vortagesschluss
    const tag = (p, bg, fg, label, outline = false, at = null) => {
      if (!Number.isFinite(p)) return;
      const yy = at ?? Math.max(padT - 2, Math.min(priceBot + 2, y(p)));
      ctx.font = `600 ${FONT}`;
      roundRect(ctx, plotW + 1, yy - 9, axisW - 2, 18, 3);
      if (outline) { ctx.fillStyle = col.bg; ctx.fill(); ctx.strokeStyle = bg; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = bg; } else { ctx.fillStyle = bg; ctx.fill(); ctx.fillStyle = fg; }
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(label ?? num(p, tickDec(p)), plotW + 6, yy + 0.5);
      ctx.font = FONT;
    };
    if (!o.daily && Number.isFinite(lastP)) {
      const yy = y(lastP);
      if (yy > 0 && yy < plotH) { ctx.strokeStyle = trend; ctx.lineWidth = hair; ctx.setLineDash([1, 3]); ctx.beginPath(); ctx.moveTo(0, snap(yy)); ctx.lineTo(plotW, snap(yy)); ctx.stroke(); ctx.setLineDash([]); }
    }
    // nachrangige zuerst, der letzte Kurs zuletzt (liegt oben)
    for (const t of [...placed].reverse()) {
      if (t.k === 'prev') tag(t.p, col.text, col.bg, undefined, true, t.y);
      else if (t.k === 'ind') tag(t.p, col.gold, col.onSignal, `≈${num(t.p, tickDec(t.p))}`, false, t.y);
      else tag(t.p, trend, col.onSignal, Number.isFinite(realLast) ? num(realLast, tickDec(realLast)) : undefined, false, t.y);
    }
    if (o.overlay) { try { o.overlay(ctx, G, 'axis'); } catch (e) { console.error('[chart overlay]', e); } ctx.font = FONT; ctx.setLineDash([]); ctx.lineWidth = 1; ctx.globalAlpha = 1; }

    // ---- Fadenkreuz mit Preis- und Zeitmarke
    const hp = this.hoverPt;
    let hi_ = to - 1;
    if (hp && hp.x >= 0 && hp.x < plotW) {
      const i = indexAt(v, hp.x, plotW, n);
      hi_ = Math.max(from, Math.min(to - 1, i));
      const b = real[hi_];
      const cx = snap(X(hi_));
      const inPane = !line && hp.y > plotH;   // Zeiger im Unterfenster: kein Preis-Fadenkreuz
      const yy = Math.max(0, Math.min(plotH, line ? y(all[hi_].c) : hp.y));
      ctx.strokeStyle = col.text; ctx.lineWidth = hair; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, plotH + oscH); ctx.stroke();
      if (!inPane) { ctx.beginPath(); ctx.moveTo(0, snap(yy)); ctx.lineTo(plotW, snap(yy)); ctx.stroke(); }
      ctx.setLineDash([]);
      if (line) { ctx.fillStyle = trend; ctx.strokeStyle = col.bg; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, y(all[hi_].c), 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1; }
      if (!inPane) tag(line ? b.c : pAt(yy), col.crossBg, col.crossFg, num(line ? b.c : pAt(yy), Math.max(2, dec)));
      const tt = o.tipTitle ? o.tipTitle(b) : xl(b);
      ctx.font = `600 ${FONT}`;
      const tw = ctx.measureText(tt).width + 14;
      const bx = Math.max(0, Math.min(plotW - tw, cx - tw / 2));
      roundRect(ctx, bx, plotH + oscH + evH + 2, tw, timeH - 4, 3); ctx.fillStyle = col.crossBg; ctx.fill();
      ctx.fillStyle = col.crossFg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tt, bx + tw / 2, plotH + oscH + evH + timeH / 2 + 1);
      ctx.font = FONT;
      // Tooltip am Fadenkreuz: Zeit, Kurs, Veränderung zum Vorbalken und seit Beginn des Zeitraums, dazu eigene Trades
      // und Orders unter dem Zeiger
      const pdT = Math.max(tickDec(b.c), dec);
      const prevB = hi_ > 0 ? real[hi_ - 1].c : (Number.isFinite(o.base) ? o.base : b.o);
      const dBar = prevB ? (b.c / prevB - 1) * 100 : 0;
      const dBase = base ? (b.c / base - 1) * 100 : 0;
      const sg = (x) => `${x > 0.005 ? '+' : x < -0.005 ? '\u2212' : '±'}${num(Math.abs(x), 2)} %`;
      const rows = [
        { t: tt, color: col.fg, bold: true },
        { t: `Kurs ${num(b.c, pdT)} €`, color: col.fg },
        { t: `${sg(dBar)} zum Vorbalken`, color: dBar >= 0 ? col.up : col.down },
        { t: `${sg(dBase)} ${o.baseLabel ?? 'im Zeitraum'}`, color: dBase >= 0 ? col.up : col.down },
        ...((o.marks ?? []).find((m) => m.i === hi_)?.tip ?? []).map((t) => ({ t, color: t.startsWith('Dein Kauf') ? col.up : t.startsWith('Dein Verkauf') ? col.down : col.fg })),
        ...lvY.filter((z) => Math.abs(z.yy - hp.y) <= 8).map((z) => ({ t: z.l.tip, color: lvColor(z.l) })),
      ];
      ctx.font = `600 12px ${FONT.replace(/^11px /, '')}`;
      const tw2 = Math.min(plotW - 8, Math.max(...rows.map((rr) => ctx.measureText(rr.t).width)) + 20), th = rows.length * 17 + 10;
      let bx2 = cx + 14;
      if (bx2 + tw2 > plotW - 2) bx2 = cx - 14 - tw2;
      bx2 = Math.max(2, bx2);
      const py = line ? y(all[hi_].c) : yy;
      // über dem Punkt, wenn Platz ist – sonst darunter (Finger verdeckt am Handy den Bereich unter dem Punkt nicht)
      let by2 = py - th - 14;
      if (by2 < padT) by2 = Math.min(plotH - th - 2, py + 14);
      by2 = Math.max(2, by2);
      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,.22)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 2;
      roundRect(ctx, bx2, by2, tw2, th, 7); ctx.fillStyle = alpha(col.tip, 0.97); ctx.fill();
      ctx.restore();
      roundRect(ctx, bx2 + 0.5, by2 + 0.5, tw2 - 1, th - 1, 7); ctx.strokeStyle = col.line; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = trend; ctx.fillRect(bx2 + 1, by2 + 7, 3, th - 14);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      rows.forEach((rr, j) => {
        ctx.font = rr.bold ? `700 12px ${FONT.replace(/^11px /, '')}` : `12px ${MONO}`;
        ctx.fillStyle = rr.color; ctx.fillText(rr.t, bx2 + 11, by2 + 13 + j * 17, tw2 - 16);
      });
      ctx.font = FONT;
    }

    // ---- Infozeile oben links: E/H/T/S, Änderung, Volumen der Kerze (bzw. der neuesten sichtbaren) und Indikatoren
    if (hi_ >= 0) {
      const b = real[hi_];
      const prev = hi_ > 0 ? real[hi_ - 1].c : (Number.isFinite(o.base) ? o.base : b.o);
      const d = prev ? (b.c / prev - 1) * 100 : 0;
      const dc = b.c >= b.o ? col.up : col.down;
      const pd = Math.max(tickDec(b.c), dec);
      const seg = [];
      const add = (lbl, val, color) => seg.push({ lbl, val, color });
      if (line) add('Kurs', num(b.c, pd), dc);
      else { add('E', num(b.o, pd), dc); add('H', num(b.h, pd), dc); add('T', num(b.l, pd), dc); add('S', num(b.c, pd), dc); }
      if (b.m > 0) add('Mitte', num(b.m, pd), col.gold);   // außerbörslich: Mitte des Market Makers zum Abschluss
      const row2 = [];
      row2.push({ lbl: '', val: `${d > 0 ? '+' : d < 0 ? '−' : '±'}${num(Math.abs(d), 2)} %`, color: d >= 0 ? col.up : col.down });
      row2.push({ lbl: 'Vol', val: compact(b.v ?? 0), color: col.fg });
      const rows = infoRows === 1 ? [[...seg, ...row2]] : [seg, row2];
      const indRow = [];
      if (on.ma20) indRow.push({ lbl: 'MA 20', val: num(I.ma20.a[hi_], pd), color: col.ma1 });
      if (on.ma50) indRow.push({ lbl: 'MA 50', val: num(I.ma50.a[hi_], pd), color: col.ma2 });
      if (on.bb) indRow.push({ lbl: 'BB 20', val: `${num(I.bb.a.lo[hi_], pd)} – ${num(I.bb.a.up[hi_], pd)}`, color: col.bb });
      if (indRow.length) rows.push(indRow);
      ctx.font = `11px ${MONO}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
      const widths = rows.map((rw) => rw.reduce((s, z) => s + (z.lbl ? ctx.measureText(`${z.lbl} `).width : 0) + ctx.measureText(z.val).width + 10, 0));
      const boxW = Math.min(plotW - 8, Math.max(...widths) + 8);
      roundRect(ctx, 4, 4, boxW, rows.length * 15 + 5, 4); ctx.fillStyle = alpha(col.bg, 0.78); ctx.fill();
      rows.forEach((rw, j) => {
        let x = 9;
        const yy = 12 + j * 15;
        for (const z of rw) {
          if (z.lbl) { ctx.fillStyle = col.text; ctx.fillText(`${z.lbl} `, x, yy); x += ctx.measureText(`${z.lbl} `).width; }
          ctx.fillStyle = z.color; ctx.fillText(z.val, x, yy); x += ctx.measureText(z.val).width + 10;
        }
      });
      ctx.font = FONT;
    }

    // ---- pulsierender Punkt am Linienende (nur Linie/Fläche mit laufendem Kurs, rechter Rand im Bild)
    if (this.pulse) {
      const px = X(n - 1), py = y(all[n - 1].c);
      const on = line && !o.daily && rightEdge && Number.isFinite(o.last) && px >= 0 && px <= plotW && py >= padT - 2 && py <= priceBot + 2;
      this.pulse.classList.toggle('on', on);
      if (on) { this.pulse.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`; this.pulse.style.setProperty('--cc-pulse', trend); }
    }
    // altes Bild des vorigen Zeitraums blendet aus (Übergang läuft: nächstes Bild)
    if (fd && fp < 1) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = (1 - ease(fp)) * 0.85; ctx.drawImage(fd.img, 0, 0); ctx.restore();
      this.redraw();
    }
    if (gv && !gv.done) this.redraw();   // Gleiten läuft: nächstes Bild
  }
}

/** Zoomstufe um die Mitte (für die Knöpfe) */
function zoomed(v, f, n, minBars = MIN_BARS) {
  const span = v.b - v.a, m = (v.a + v.b) / 2;
  const next = Math.max(Math.min(minBars, n), Math.min(n, span * f));
  return { a: m - next / 2, b: m + next / 2 };
}

// ---------------------------------------------------------------- Vollbild
/**
 * Element als Vollbild-Ansicht zeigen (fest über der Seite; wo möglich echtes Vollbild und Querformat).
 * Escape, der Knopf oder „Zurück“ schließen. Liefert {open, close, toggle, isOpen}.
 */
export function fullscreen(el, { onChange } = {}) {
  let open = false, pushed = false, skipPop = false;
  const doc = document.documentElement;
  const set = (on) => {
    if (open === on) return;
    open = on;
    el.classList.toggle('cc-fs', on);
    doc.classList.toggle('cc-fs-open', on);
    onChange?.(on);
  };
  const close = ({ fromPop = false } = {}) => {
    if (!open) return;
    set(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    if (pushed && !fromPop && history.state?.ccFs) { skipPop = true; history.back(); }
    pushed = false;
  };
  const show = () => {
    if (open) return;
    set(true);
    try { history.pushState({ ...(history.state ?? {}), ccFs: true }, ''); pushed = true; } catch { /* egal */ }
    // echtes Vollbild nur auf Geräten, die es für beliebige Elemente können; Querformat ist ein Wunsch, kein Muss
    if (el.requestFullscreen && matchMedia('(pointer: coarse)').matches) {
      el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    }
  };
  // vor den Verlaufs-Handlern der App: „Zurück“ schließt nur die Vollbild-Ansicht
  window.addEventListener('popstate', (e) => {
    if (skipPop) { skipPop = false; e.stopImmediatePropagation(); return; }
    if (open && !history.state?.ccFs) { pushed = false; close({ fromPop: true }); e.stopImmediatePropagation(); }
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open && !e.defaultPrevented && !document.querySelector('.modal-bg')) { e.preventDefault(); close(); }
  });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && open && el.requestFullscreen && matchMedia('(pointer: coarse)').matches) close(); });
  return { open: show, close, toggle: () => (open ? close() : show()), isOpen: () => open };
}
