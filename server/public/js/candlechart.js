// Interaktiver Kurschart (Canvas, ohne Bibliotheken): Kerzen, Linie oder Fläche, Volumen, Fadenkreuz mit Infozeile,
// Zoom und Verschieben (chartzoom.js), gleitende Durchschnitte und Bollinger-Bänder, eigene Trades und Order-Linien.
// Gezeichnet wird nur der sichtbare Ausschnitt, gebündelt in einem requestAnimationFrame. Neue Kurse gleiten in ~300 ms
// zum Ziel (laufende Kerze, Linienende, Preisschild); ein dezent pulsierender Punkt (CSS) markiert den letzten Kurs.
// Bei „Bewegung reduzieren“ springt alles, und ohne Sichtbarkeit (anderer Tab, weggescrollt) wird nicht gezeichnet.
import { num, time, date, compact } from './util.js';
import { ZoomCtl } from './chartzoom.js';
import { tickDec } from './ticksize.js';   // Nachkommastellen nach Kursraster
import {
  visibleRange, indexAt, xOf, aggregate, bucketSize, priceRange, scaleRange, niceStep, stepDecimals,
  timeTicks, tickEvery, smaInto, bollingerInto, recalcFrom, headKeys, droppedFront, isFull, barKey, glideAt, glideTo,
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
    this.ind = { ma20: { a: [], from: 0 }, ma50: { a: [], from: 0 }, bb: { a: { mid: [], up: [], lo: [] }, from: 0 } };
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
    for (const k of Object.keys(this.ind)) this.ind[k].from = Math.min(this.ind[k].from, rf);
    this.bars = bars; this.opt = opt; this.n0 = n; this.head = headKeys(bars); this.resMs = ms;
    this.disp = null;          // echter Kurs: ein Anzeige-Zwischenstand gilt nur bis zum nächsten echten Takt
    this.retarget(same);
    this.redraw();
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

  /** Indikatoren bei Bedarf fortschreiben (nur ab dem ersten geänderten Balken) */
  indicators() {
    const on = this.opt.ind ?? {}, bars = this.bars, n = bars.length, I = this.ind;
    if (on.ma20 && I.ma20.from < n) { smaInto(bars, 20, I.ma20.a, I.ma20.from); I.ma20.from = n; }
    if (on.ma50 && I.ma50.from < n) { smaInto(bars, 50, I.ma50.a, I.ma50.from); I.ma50.from = n; }
    if (on.bb && I.bb.from < n) { bollingerInto(bars, 20, 2, I.bb.a, I.bb.from); I.bb.from = n; }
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
    const plotW = Math.max(20, w - axisW), plotH = h - timeH;
    this.layout = { w: plotW, axis: plotW };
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
    for (const i of xTicks) { const xx = snap(X(i)); if (xx < 0 || xx > plotW) continue; ctx.beginPath(); ctx.moveTo(xx, 0); ctx.lineTo(xx, plotH); ctx.stroke(); }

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
        ctx.lineTo(pts[pts.length - 1][0], priceBot + 6); ctx.lineTo(pts[0][0], priceBot + 6); ctx.closePath();
        const gr = ctx.createLinearGradient(0, padT, 0, priceBot);
        gr.addColorStop(0, alpha(trend, 0.26)); gr.addColorStop(1, alpha(trend, 0.02));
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
    if (on.ma50) indPath(I.ma50.a, col.ma2, 1.5);
    if (on.ma20) indPath(I.ma20.a, col.ma1, 1.5);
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

    // ---- Achsen: Trennlinie, Preisbeschriftung, Zeitbeschriftung
    ctx.strokeStyle = col.line; ctx.lineWidth = hair;
    ctx.beginPath(); ctx.moveTo(snap(plotW), 0); ctx.lineTo(snap(plotW), plotH); ctx.moveTo(0, snap(plotH)); ctx.lineTo(w, snap(plotH)); ctx.stroke();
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
      ctx.fillText(s, xx, plotH + timeH / 2 + 1);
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

    // ---- Fadenkreuz mit Preis- und Zeitmarke
    const hp = this.hoverPt;
    let hi_ = to - 1;
    if (hp && hp.x >= 0 && hp.x < plotW) {
      const i = indexAt(v, hp.x, plotW, n);
      hi_ = Math.max(from, Math.min(to - 1, i));
      const b = real[hi_];
      const cx = snap(X(hi_));
      const yy = Math.max(0, Math.min(plotH, line ? y(all[hi_].c) : hp.y));
      ctx.strokeStyle = col.text; ctx.lineWidth = hair; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, plotH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, snap(yy)); ctx.lineTo(plotW, snap(yy)); ctx.stroke();
      ctx.setLineDash([]);
      if (line) { ctx.fillStyle = trend; ctx.strokeStyle = col.bg; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, y(all[hi_].c), 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1; }
      tag(line ? b.c : pAt(yy), col.crossBg, col.crossFg, num(line ? b.c : pAt(yy), Math.max(2, dec)));
      const tt = o.tipTitle ? o.tipTitle(b) : xl(b);
      ctx.font = `600 ${FONT}`;
      const tw = ctx.measureText(tt).width + 14;
      const bx = Math.max(0, Math.min(plotW - tw, cx - tw / 2));
      roundRect(ctx, bx, plotH + 2, tw, timeH - 4, 3); ctx.fillStyle = col.crossBg; ctx.fill();
      ctx.fillStyle = col.crossFg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(tt, bx + tw / 2, plotH + timeH / 2 + 1);
      ctx.font = FONT;
      // eigene Trades bzw. Order unter dem Fadenkreuz
      const rows = [
        ...((o.marks ?? []).find((m) => m.i === hi_)?.tip ?? []).map((t) => ({ t, color: t.startsWith('Dein Kauf') ? col.up : t.startsWith('Dein Verkauf') ? col.down : col.fg })),
        ...lvY.filter((z) => Math.abs(z.yy - hp.y) <= 8).map((z) => ({ t: z.l.tip, color: lvColor(z.l) })),
      ];
      if (rows.length) {
        ctx.font = `600 12px ${MONO}`;
        const tw2 = Math.max(...rows.map((rr) => ctx.measureText(rr.t).width)) + 16, th = rows.length * 16 + 8;
        let bx2 = cx + 12;
        if (bx2 + tw2 > plotW) bx2 = cx - 12 - tw2;
        bx2 = Math.max(2, bx2);
        const by2 = Math.min(priceBot - th, Math.max(padT, yy + 12));
        roundRect(ctx, bx2, by2, tw2, th, 4); ctx.fillStyle = alpha(col.tip, 0.96); ctx.fill(); ctx.strokeStyle = col.line; ctx.lineWidth = 1; ctx.stroke();
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        rows.forEach((rr, j) => { ctx.fillStyle = rr.color; ctx.fillText(rr.t, bx2 + 8, by2 + 12 + j * 16); });
        ctx.font = FONT;
      }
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
