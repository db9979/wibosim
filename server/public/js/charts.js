// Eigene Canvas-Diagramme (ohne Bibliotheken): Kurschart (Kerzen oder Linie) mit Volumen und Fadenkreuz, Linienchart für Battles.
import { num, int, time, date } from './util.js';

const css = (name, fb) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;
/** Farbangabe auflösen: „var(--name)“ wird zur Zeichenzeit aus dem aktuellen Farbschema gelesen */
const paintColor = (c, fb) => {
  const m = /^var\((--[\w-]+)\)$/.exec(String(c ?? '').trim());
  return m ? css(m[1], fb) : (c ?? fb);
};

// Alle Diagramme merken, um sie beim Wechsel des Farbschemas (Ereignis „wibo:theme“ aus theme.js) neu zu zeichnen.
const charts = new Set();
document.addEventListener('wibo:theme', () => {
  for (const ch of charts) {
    if (!ch.c.isConnected) { charts.delete(ch); continue; }
    try { ch.draw(); } catch (e) { console.error('[chart]', e); }
  }
});

// Per Finger geöffnete Tooltips bleiben stehen, bis woanders hingetippt wird
const touched = new Set();
document.addEventListener('pointerdown', (e) => {
  for (const ch of touched) if (e.target !== ch.c) { touched.delete(ch); ch.hover = null; ch.draw(); }
}, { capture: true, passive: true });

class Base {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.hover = null;
    charts.add(this);
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(canvas.parentElement ?? canvas);
    // Fadenkreuz: Maus folgt dem Zeiger; Finger per Tippen oder waagerechtem Ziehen. „touch-action: pan-y“ lässt
    // senkrechtes Wischen beim Browser (Seite scrollt weiter), der bricht dann den Zeiger ab (pointercancel).
    canvas.style.touchAction = 'pan-y';
    const at = (e) => { const r = canvas.getBoundingClientRect(); this.hover = { x: e.clientX - r.left, y: e.clientY - r.top }; this.draw(); };
    canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || this.drag) at(e); });
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') { this.drag = true; touched.add(this); at(e); } });
    canvas.addEventListener('pointerup', () => { this.drag = false; });
    canvas.addEventListener('pointercancel', () => { this.drag = false; this.hover = null; this.draw(); });
    canvas.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { this.hover = null; this.draw(); } });
  }
  size() {
    const r = this.c.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(10, Math.round(r.width)), h = Math.max(10, Math.round(r.height));
    if (this.c.width !== w * dpr || this.c.height !== h * dpr) { this.c.width = w * dpr; this.c.height = h * dpr; }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }
  colors() {
    return { up: css('--up', '#22c55e'), down: css('--down', '#ef4444'), text: css('--muted', '#8b97ad'), line: css('--line', '#222c42'), accent: css('--accent', '#3b82f6'), gold: css('--gold', '#f5b942'), fg: css('--text', '#dfe6f3'), bg: css('--panel', '#121826'), onSignal: css('--on-signal', '#0b0f17'), tip: css('--tip-bg', '#0d1422') };
  }
}

/** „schöne“ Achsenschritte */
function niceStep(range, n) {
  const raw = range / Math.max(1, n);
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}

/** Legende in Zeilen umbrechen: liefert Positionen je Eintrag und die benötigte Höhe */
function legendLayout(ctx, labels, x0, maxX, gap, mark = 16) {
  const items = [];
  let x = x0, row = 0;
  for (const lab of labels) {
    const wdt = mark + ctx.measureText(lab).width;
    if (x > x0 && x + wdt > maxX) { row++; x = x0; }
    items.push({ x, y: 10 + row * 16 });
    x += wdt + gap - mark;
  }
  return { items, height: 16 + row * 16 };
}

/** Text auf mehrere Zeilen umbrechen (für Leertexte im Canvas) */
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
function emptyText(ctx, col, text, w, h) {
  ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const lines = wrapText(ctx, text, Math.max(120, Math.min(460, w - 40)));
  lines.forEach((l, i) => ctx.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 17));
}
/** Farbe mit Deckkraft (#rgb, #rrggbb oder rgb()) */
function alpha(c, a) {
  const s = String(c).trim();
  let m = /^#([0-9a-f]{3})$/i.exec(s);
  if (m) return `rgba(${[...m[1]].map((x) => parseInt(x + x, 16)).join(',')},${a})`;
  m = /^#([0-9a-f]{6})$/i.exec(s);
  if (m) return `rgba(${[0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(',')},${a})`;
  m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m) return `rgba(${m[1].split(',').slice(0, 3).join(',')},${a})`;
  return s;
}

/**
 * Kurschart: Kerzen oder Linie mit Fläche, Volumen, Fadenkreuz mit Tooltip.
 * opt: {style: 'candle'|'line', fit (alle Balken einpassen), last, indicative, prevClose (gestrichelt), base (Zeitraumbeginn → Linienfarbe, Tooltip),
 *       xLabel(b), tipTitle(b), empty, daily (ohne Kursmarke, Beschriftung b.label),
 *       marks [{i (Index in bars), buy {qty, px}|null, sell {qty, px}|null, tip [Text]}] eigene Trades (chartmarks.js),
 *       levels [{p, kind: 'stop'|'tp'|'limit', side, label, tip}] aktive eigene Orders als Linien}
 */
export class CandleChart extends Base {
  constructor(canvas) { super(canvas); this.bars = []; this.opt = {}; }
  /** @param {{t?:number,o:number,h:number,l:number,c:number,v:number}[]} bars */
  set(bars, opt = {}) { this.bars = bars ?? []; this.opt = opt; this.draw(); }

  draw() {
    const { w, h } = this.size();
    const ctx = this.ctx, col = this.colors(), o = this.opt;
    ctx.clearRect(0, 0, w, h);
    ctx.font = '12px system-ui, sans-serif';
    const axisW = 64, padT = 10, timeH = 18;
    const volH = Math.max(28, Math.round(h * 0.16));
    const plotW = w - axisW - 6, priceH = h - padT - timeH - volH - 6;
    const line = o.style === 'line' && this.bars.length > 1;   // ein einzelner Balken ist als Kerze aussagekräftiger
    const fit = o.fit || line;
    const maxBars = fit ? Math.max(1, this.bars.length) : Math.max(10, Math.floor(plotW / 7));
    const bars = this.bars.slice(-maxBars);
    if (!bars.length) { emptyText(ctx, col, o.empty ?? 'Noch keine Kursdaten', w, h); return; }
    let lo = Infinity, hi = -Infinity, vmax = 1;
    for (const b of bars) { lo = Math.min(lo, line ? b.c : b.l); hi = Math.max(hi, line ? b.c : b.h); vmax = Math.max(vmax, b.v ?? 0); }
    for (const extra of [o.indicative, o.prevClose, line ? o.last : null]) if (Number.isFinite(extra)) { lo = Math.min(lo, extra); hi = Math.max(hi, extra); }
    // Eigene Trades und Order-Linien: nahe Marken in den Bereich nehmen, weit entfernte nur am Rand andeuten
    const off = this.bars.length - bars.length;
    const marks = (o.marks ?? []).filter((m) => m.i >= off && m.i < this.bars.length);
    for (const m of marks) for (const x of [m.buy?.px, m.sell?.px]) if (Number.isFinite(x)) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    const levels = (o.levels ?? []).filter((l) => Number.isFinite(l.p) && l.p > 0);
    { const sp = Math.max(hi - lo, hi * 0.01); for (const l of levels) if (l.p > lo - sp * 0.6 && l.p < hi + sp * 0.6) { lo = Math.min(lo, l.p); hi = Math.max(hi, l.p); } }
    if (hi - lo < hi * 0.002) { hi += hi * 0.002; lo -= lo * 0.002; }
    const padP = (hi - lo) * 0.06; hi += padP; lo -= padP;
    const y = (p) => padT + (hi - p) / (hi - lo) * priceH;
    // fit: alle Balken einpassen; sonst füllen die Kerzen die Breite (keine Lücke links), höchstens 24 px je Kerze
    const slot = fit ? plotW / Math.max(bars.length, 2) : Math.max(plotW / maxBars, Math.min(24, plotW / bars.length));
    const x0 = plotW - bars.length * slot;
    const bw = Math.max(1, Math.min(12, slot * 0.7));
    const cxOf = (i) => x0 + i * slot + slot / 2;
    const xLabel = o.xLabel ?? ((b) => (o.daily ? (b.label ?? date(b.t)) : time(b.t)));
    const first = bars[0], lastBar = bars[bars.length - 1];
    const base = Number.isFinite(o.base) && o.base > 0 ? o.base : first.o;
    const trend = (o.last ?? lastBar.c) >= base ? col.up : col.down;

    // Raster + Preisachse
    ctx.strokeStyle = col.line; ctx.fillStyle = col.text; ctx.lineWidth = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const step = niceStep(hi - lo, 5);
    const dec = step < 1 ? 2 : step < 10 ? 1 : 0;
    for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
      const yy = Math.round(y(p)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.fillText(num(p, dec), plotW + 6, yy);
    }
    // Vortagesschluss
    if (Number.isFinite(o.prevClose) && !o.daily) {
      ctx.setLineDash([2, 4]); ctx.strokeStyle = col.text;
      const yy = Math.round(y(o.prevClose)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Volumen
    const volTop = padT + priceH + 6;
    bars.forEach((b, i) => {
      const vh = ((b.v ?? 0) / vmax) * volH;
      ctx.fillStyle = line ? col.text : (b.c >= b.o ? col.up : col.down);
      ctx.globalAlpha = line ? 0.35 : 0.45;
      ctx.fillRect(Math.round(cxOf(i) - bw / 2), volTop + volH - vh, Math.max(1, Math.round(bw)), vh);
      ctx.globalAlpha = 1;
    });
    if (line) {
      // Linie mit dezenter Fläche, Farbe nach Vorzeichen im Zeitraum
      const pts = bars.map((b, i) => [cxOf(i), y(b.c)]);
      if (pts.length === 1) pts.unshift([Math.max(0, pts[0][0] - slot), pts[0][1]]);
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.strokeStyle = trend; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(); ctx.lineWidth = 1;
      ctx.lineTo(pts[pts.length - 1][0], padT + priceH); ctx.lineTo(pts[0][0], padT + priceH); ctx.closePath();
      const g = ctx.createLinearGradient(0, padT, 0, padT + priceH);
      g.addColorStop(0, alpha(trend, 0.22)); g.addColorStop(1, alpha(trend, 0.02));
      ctx.fillStyle = g; ctx.fill();
      if (bars.length <= 12) { ctx.fillStyle = trend; for (let i = 0; i < bars.length; i++) { ctx.beginPath(); ctx.arc(cxOf(i), y(bars[i].c), 2.5, 0, 7); ctx.fill(); } }
    } else {
      bars.forEach((b, i) => {
        const cx = cxOf(i);
        const up = b.c >= b.o;
        ctx.strokeStyle = ctx.fillStyle = up ? col.up : col.down;
        ctx.beginPath(); ctx.moveTo(Math.round(cx) + 0.5, y(b.h)); ctx.lineTo(Math.round(cx) + 0.5, y(b.l)); ctx.stroke();
        const top = y(Math.max(b.o, b.c)), bh = Math.max(1, Math.abs(y(b.o) - y(b.c)));
        if (up && bw >= 3) { ctx.lineWidth = 1; ctx.strokeRect(Math.round(cx - bw / 2) + 0.5, Math.round(top) + 0.5, Math.round(bw) - 1 || 1, Math.round(bh)); ctx.globalAlpha = 0.35; ctx.fillRect(Math.round(cx - bw / 2), Math.round(top), Math.round(bw), Math.round(bh)); ctx.globalAlpha = 1; }
        else ctx.fillRect(Math.round(cx - bw / 2), Math.round(top), Math.max(1, Math.round(bw)), Math.round(bh));
      });
    }
    // Order-Linien (gestrichelt, Beschriftung links) und eigene Trades (Dreiecke am Ausführungskurs)
    const lvColor = (l) => (l.kind === 'stop' ? col.down : l.kind === 'tp' ? col.up : l.side === 'buy' ? col.accent : col.gold);
    const lvY = [];
    if (levels.length) {
      ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      let prevY = -Infinity;
      for (const l of levels) {   // absteigend nach Kurs sortiert → Beschriftungen von oben nach unten
        const out = l.p > hi ? 1 : l.p < lo ? -1 : 0;
        const yy = Math.round(out > 0 ? padT + 1 : out < 0 ? padT + priceH - 1 : y(l.p)) + 0.5;
        const c = lvColor(l);
        lvY.push({ l, yy });
        if (!out) { ctx.strokeStyle = c; ctx.lineWidth = 1.25; ctx.setLineDash([6, 3]); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1; }
        const txt = `${l.label} ${num(l.p, 2)}${out > 0 ? ' ↑' : out < 0 ? ' ↓' : ''}`;
        const tw = ctx.measureText(txt).width + 10;
        const ty = Math.min(padT + priceH - 8, Math.max(padT + 8, Math.max(yy - 9, prevY + 16)));
        prevY = ty;
        ctx.fillStyle = col.bg; ctx.globalAlpha = 0.92; ctx.fillRect(4, ty - 8, tw, 16); ctx.globalAlpha = 1;
        ctx.strokeStyle = c; ctx.strokeRect(4.5, ty - 7.5, tw - 1, 15);
        ctx.fillStyle = c; ctx.fillText(txt, 9, ty + 0.5);
      }
      ctx.font = '12px system-ui, sans-serif';
    }
    for (const m of marks) {
      const cx = cxOf(m.i - off);
      for (const [k, d] of [['buy', 1], ['sell', -1]]) {
        if (!m[k]) continue;
        const py = Math.max(padT, Math.min(padT + priceH, y(m[k].px)));
        ctx.beginPath(); ctx.moveTo(cx, py + 2 * d); ctx.lineTo(cx - 6, py + 12 * d); ctx.lineTo(cx + 6, py + 12 * d); ctx.closePath();
        ctx.fillStyle = k === 'buy' ? col.up : col.down; ctx.strokeStyle = col.bg; ctx.lineWidth = 1.5; ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
      }
    }
    // Zeitachse: Abstand nach Breite der Beschriftung
    ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const lw = ctx.measureText(xLabel(lastBar)).width;
    const every = Math.max(1, Math.ceil((lw + 24) / slot));
    for (let i = bars.length - 1; i >= 0; i -= every) {
      const cx = Math.min(plotW - lw / 2, cxOf(i));
      if (cx < lw / 2 + 2) break;
      ctx.fillText(xLabel(bars[i]), cx, h - 4);
    }
    // letzter Kurs / indikativer Preis
    const mark = (p, color, label) => {
      if (!Number.isFinite(p)) return;
      const yy = Math.round(y(p)) + 0.5;
      ctx.strokeStyle = color; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = color; ctx.fillRect(plotW + 2, yy - 9, axisW - 2, 18);
      ctx.fillStyle = col.onSignal; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(label ?? num(p, 2), plotW + 5, yy);
    };
    if (!o.daily) mark(o.last ?? lastBar.c, trend);
    if (Number.isFinite(o.indicative)) mark(o.indicative, col.gold, `≈${num(o.indicative, 2)}`);

    // Fadenkreuz mit Tooltip: Zeit/Datum, Kurs bzw. E/H/T/S, Veränderung seit Zeitraumbeginn, Volumen
    if (this.hover && this.hover.x < plotW + 4 && this.hover.x >= x0 - slot / 2) {
      const i = Math.max(0, Math.min(bars.length - 1, Math.floor((this.hover.x - x0) / slot)));
      const b = bars[i];
      const cx = Math.round(cxOf(i)) + 0.5;
      const yy = Math.round(line ? y(b.c) : Math.max(padT, Math.min(padT + priceH, this.hover.y))) + 0.5;
      ctx.strokeStyle = col.text; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, volTop + volH); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.setLineDash([]);
      if (line) { ctx.fillStyle = trend; ctx.strokeStyle = col.bg; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, y(b.c), 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1; }
      const d = (b.c / base - 1) * 100;
      const rows = [
        { t: o.tipTitle ? o.tipTitle(b) : xLabel(b), bold: true },
        ...(line ? [{ t: `Kurs ${num(b.c)} €` }] : [{ t: `E ${num(b.o)}  H ${num(b.h)}` }, { t: `T ${num(b.l)}  S ${num(b.c)}` }]),
        { t: `${d >= 0 ? '+' : '−'}${num(Math.abs(d), 2)} % seit Beginn`, color: d >= 0 ? col.up : col.down },
        { t: `Volumen ${int(b.v ?? 0)}` },
        ...(marks.find((m) => m.i - off === i)?.tip ?? []).map((t) => ({ t, color: t.startsWith('Dein Kauf') ? col.up : t.startsWith('Dein Verkauf') ? col.down : undefined })),
        ...lvY.filter((z) => Math.abs(z.yy - this.hover.y) <= 7).map((z) => ({ t: z.l.tip, color: lvColor(z.l) })),
      ];
      const mono = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.font = `600 ${mono}`;
      const tw = Math.max(...rows.map((r) => ctx.measureText(r.t).width)) + 16;
      const th = rows.length * 16 + 8;
      let bx = cx + 12;
      if (bx + tw > plotW) bx = cx - 12 - tw;
      bx = Math.max(2, bx);
      const by = padT + 2;
      ctx.fillStyle = col.tip; ctx.globalAlpha = 0.95; ctx.fillRect(bx, by, tw, th); ctx.globalAlpha = 1;
      ctx.strokeStyle = col.line; ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, th - 1);
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      rows.forEach((r, k) => {
        ctx.font = r.bold ? `600 ${mono}` : mono;
        ctx.fillStyle = r.color ?? col.fg;
        ctx.fillText(r.t, bx + 8, by + 12 + k * 16);
      });
      ctx.font = '12px system-ui, sans-serif';
    }
  }
}

// ================================================================ Kleine Diagramme mit Zeichenfunktion
/** Canvas mit austauschbarer Zeichenfunktion – überlebt Neuzeichnen bei Größenänderung */
class FnChart extends Base {
  constructor(canvas) { super(canvas); this.fn = null; }
  set(fn) { this.fn = fn; this.draw(); }
  draw() {
    if (!this.c.isConnected) { this.ro.disconnect(); return; }
    const { w, h } = this.size();
    this.ctx.clearRect(0, 0, w, h);
    this.ctx.font = '12px system-ui, sans-serif';
    this.ctx.setLineDash([]);
    this.fn?.(this.ctx, w, h, this.colors(), this.hover);
  }
}
const fnCharts = new WeakMap();
/** Zeichenfunktion an ein Canvas hängen (wiederverwendbar nach patch()) */
export function paint(canvas, fn) {
  if (!canvas) return;
  let c = fnCharts.get(canvas);
  if (!c) { c = new FnChart(canvas); fnCharts.set(canvas, c); }
  c.set(fn);
}

/**
 * XY-Linien: series [{name, color, dash?, points [{x, y}]}]
 * opt: {yFmt, xFmt, xTicks [x], xScale (x→x'), hlines [{y, label, color}], marks [{x, y, label, color}], endLabel (Wert am Linienende), minSpanRel, yMin, yMax, legend, empty,
 *       area (Fläche unter der Linie, nach unten auslaufend; Standard: an bei genau einer Reihe, aus bei mehreren)}
 */
export function lineChart(series, opt = {}) {
  return (ctx, w, h, col, hover) => {
    const pts = series.flatMap((s) => s.points);
    if (!pts.length) { ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.fillText(opt.empty ?? 'Noch keine Daten', w / 2, h / 2); return; }
    const xs = opt.xScale ?? ((x) => x);
    const axisW = 46, padB = 18, plotW = w - axisW - 8;
    const legend = opt.legend ? legendLayout(ctx, series.map((s) => s.name), axisW, w - 4, 30) : null;
    const padT = legend ? legend.height + 6 : 8, plotH = h - padT - padB;
    let lo = Math.min(...pts.map((p) => p.y), ...(opt.hlines ?? []).map((l) => l.y)), hi = Math.max(...pts.map((p) => p.y), ...(opt.hlines ?? []).map((l) => l.y));
    if (opt.yMin !== undefined) lo = Math.min(lo, opt.yMin);
    if (opt.yMax !== undefined) hi = Math.max(hi, opt.yMax);
    if (hi - lo < 1e-6) { hi += 0.5; lo -= 0.5; }
    // Mindestspanne relativ zum Wert (z. B. Indizes: sonst zeigt die Achse winzige Schwankungen mit lauter gleichen Zahlen)
    if (opt.minSpanRel && hi - lo < Math.abs(hi + lo) / 2 * opt.minSpanRel) { const m = (hi + lo) / 2, s = Math.abs(m) * opt.minSpanRel / 2; hi = m + s; lo = m - s; }
    const pad = (hi - lo) * 0.08; hi += pad; lo -= pad;
    const x0 = Math.min(...pts.map((p) => xs(p.x))), x1 = Math.max(...pts.map((p) => xs(p.x)));
    const X = (x) => axisW + (x1 === x0 ? plotW / 2 : ((xs(x) - x0) / (x1 - x0)) * plotW);
    const Y = (y) => padT + ((hi - y) / (hi - lo)) * plotH;
    const yFmt = opt.yFmt ?? ((v) => num(v, 1));
    ctx.strokeStyle = col.line; ctx.fillStyle = col.text; ctx.lineWidth = 1; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const step = niceStep(hi - lo, 4);
    const hl = (opt.hlines ?? []).map((l) => Y(l.y));
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const yy = Math.round(Y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(axisW, yy); ctx.lineTo(axisW + plotW, yy); ctx.stroke();
      if (!hl.some((z) => Math.abs(z - yy) < 3)) ctx.fillText(yFmt(v, step), axisW - 6, yy);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const xFmt = opt.xFmt ?? ((x) => String(x));
    const ticks = opt.xTicks ?? [pts[0].x, pts[pts.length - 1].x];
    // Achsenbeschriftung nie abschneiden: Text komplett innerhalb der Zeichenfläche halten
    for (const t of ticks) { const s = xFmt(t), tw = ctx.measureText(s).width; ctx.fillText(s, Math.min(w - 2 - tw / 2, Math.max(axisW + tw / 2, X(t))), h - 4); }
    for (const l of opt.hlines ?? []) {
      const yy = Math.round(Y(l.y)) + 0.5;
      const lc = paintColor(l.color, col.text);
      ctx.strokeStyle = lc; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(axisW, yy); ctx.lineTo(axisW + plotW, yy); ctx.stroke(); ctx.setLineDash([]);

    }
    const palette = [col.accent, col.gold, col.up, col.down];
    // Fläche unter der Linie: Verlauf in Linienfarbe, läuft zur Grundlinie hin aus (nur Einzelreihen, sonst unruhig)
    const area = opt.area ?? series.length === 1;
    if (area) {
      series.forEach((s, i) => {
        if (s.points.length < 2 || s.dash) return;
        const c = paintColor(s.color, palette[i % palette.length]);
        const top = Math.min(...s.points.map((p) => Y(p.y))), base = padT + plotH;
        ctx.beginPath();
        s.points.forEach((p, j) => (j ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
        ctx.lineTo(X(s.points[s.points.length - 1].x), base); ctx.lineTo(X(s.points[0].x), base); ctx.closePath();
        const g = ctx.createLinearGradient(0, top, 0, base);
        g.addColorStop(0, alpha(c, 0.28)); g.addColorStop(0.6, alpha(c, 0.08)); g.addColorStop(1, alpha(c, 0));
        ctx.fillStyle = g; ctx.fill();
      });
    }
    series.forEach((s, i) => {
      const c = paintColor(s.color, palette[i % palette.length]);
      ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.setLineDash(s.dash ?? []);
      ctx.beginPath();
      s.points.forEach((p, j) => (j ? ctx.lineTo(X(p.x), Y(p.y)) : ctx.moveTo(X(p.x), Y(p.y))));
      ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
      if (s.points.length <= 12) for (const p of s.points) { ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), 2.5, 0, 7); ctx.fill(); }
      if (legend) {
        const pos = legend.items[i];
        ctx.fillRect(pos.x, pos.y - 2, 12, 3);
        ctx.fillStyle = col.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(s.name, pos.x + 16, pos.y);
      }
    });
    // Beschriftungen der Hilfslinien zuletzt: rechts am Linienende, mit Hintergrund – über Kurven und ohne Achsenwerte zu verdecken
    for (const l of opt.hlines ?? []) {
      if (!l.label) continue;
      const yy = Math.round(Y(l.y)) + 0.5;
      ctx.textAlign = 'right'; ctx.textBaseline = 'bottom';
      const tw = ctx.measureText(l.label).width;
      const ty = yy - 2 < padT + 12 ? yy + 14 : yy - 2;
      ctx.fillStyle = col.bg; ctx.fillRect(axisW + plotW - tw - 6, ty - 13, tw + 6, 14);
      ctx.fillStyle = paintColor(l.color, col.text); ctx.fillText(l.label, axisW + plotW - 3, ty);
    }
    // Aktueller Wert: Punkt am Linienende mit Beschriftung
    if (opt.endLabel && series[0]?.points.length) {
      const p = series[0].points[series[0].points.length - 1];
      const xx = X(p.x), yy = Y(p.y);
      const c = paintColor(series[0].color, col.accent);
      ctx.fillStyle = c; ctx.strokeStyle = col.bg; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(xx, yy, 4.5, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
      ctx.font = '600 12px system-ui, sans-serif';
      const tw = ctx.measureText(opt.endLabel).width;
      const bx = Math.max(axisW + 2, Math.min(xx - tw - 18, w - tw - 14)), by = yy - 12 < padT + 10 ? yy + 12 : yy - 12;
      ctx.fillStyle = col.bg; ctx.fillRect(bx, by - 9, tw + 10, 18);
      ctx.fillStyle = c; ctx.globalAlpha = 0.25; ctx.fillRect(bx, by - 9, tw + 10, 18); ctx.globalAlpha = 1;
      ctx.fillStyle = col.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(opt.endLabel, bx + 5, by + 0.5);
      ctx.font = '12px system-ui, sans-serif';
    }
    for (const m of opt.marks ?? []) {
      const xx = X(m.x), yy = Y(m.y);
      ctx.fillStyle = paintColor(m.color, col.gold); ctx.strokeStyle = col.bg; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(xx, yy, 5, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
      ctx.fillStyle = col.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(m.label, Math.min(w - 30, Math.max(axisW + 30, xx)), yy - 8);
    }
    if (hover && hover.x > axisW && opt.hoverFmt) {
      let best = null, bd = Infinity;
      for (const p of pts) { const d = Math.abs(X(p.x) - hover.x); if (d < bd) { bd = d; best = p; } }
      if (best) {
        const txt = opt.hoverFmt(best);
        ctx.font = '12px ui-monospace, monospace';
        const tw = ctx.measureText(txt).width + 12;
        const bx = Math.min(w - tw - 2, Math.max(2, X(best.x) - tw / 2));
        ctx.fillStyle = col.tip; ctx.globalAlpha = 0.9; ctx.fillRect(bx, padT, tw, 18); ctx.globalAlpha = 1;
        ctx.fillStyle = col.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(txt, bx + 6, padT + 9);
      }
    }
  };
}

/** Halbkreis-Sitzverteilung: parties [{short, color, seats, coalition}] in Reihenfolge links → rechts */
export function hemicycle(parties, total) {
  return (ctx, w, h, col) => {
    const cx = w / 2, cy = h - 6;
    const R = Math.min(w / 2 - 6, h - 12), r0 = R * 0.38;
    const rows = Math.max(4, Math.round(Math.sqrt(total / 3.2)));
    const radii = Array.from({ length: rows }, (_, i) => r0 + ((R - r0) * (i + 0.5)) / rows);
    const sumR = radii.reduce((a, x) => a + x, 0);
    const spots = [];
    let left = total;
    radii.forEach((r, i) => {
      const n = i === rows - 1 ? left : Math.round((total * r) / sumR);
      left -= n;
      for (let k = 0; k < n; k++) {
        const a = Math.PI - (Math.PI * (k + 0.5)) / n;
        spots.push({ a, x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) });
      }
    });
    spots.sort((p, q) => q.a - p.a);
    const dot = Math.max(1.5, Math.min(7, ((R - r0) / rows) * 0.38));
    let i = 0;
    for (const p of parties) {
      for (let k = 0; k < p.seats && i < spots.length; k++, i++) {
        const s = spots[i];
        ctx.fillStyle = paintColor(p.color, col.text);
        ctx.beginPath(); ctx.arc(s.x, s.y, dot, 0, 7); ctx.fill();
        if (p.coalition) { ctx.strokeStyle = col.fg; ctx.lineWidth = 1; ctx.stroke(); }
      }
    }
    ctx.fillStyle = col.fg; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(String(total), cx, cy - 18);
    ctx.font = '12px system-ui, sans-serif'; ctx.fillStyle = col.text;
    ctx.fillText(`Mehrheit ab ${Math.floor(total / 2) + 1}`, cx, cy - 2);
  };
}

/** Linienchart (z. B. Battle-Verlauf in %) */
export class LineChart extends Base {
  constructor(canvas) { super(canvas); this.series = []; this.opt = {}; }
  /** @param {{name: string, color?: string, points: {t:number, v:number}[]}[]} series */
  set(series, opt = {}) { this.series = series ?? []; this.opt = opt; this.draw(); }
  draw() {
    const { w, h } = this.size();
    const ctx = this.ctx, col = this.colors();
    ctx.clearRect(0, 0, w, h);
    ctx.font = '12px system-ui, sans-serif';
    const pts = this.series.flatMap((s) => s.points);
    if (pts.length < 1) { ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.fillText(this.opt.empty ?? 'Verlauf erscheint nach den ersten Messpunkten', w / 2, h / 2); return; }
    const axisW = 56, padB = 18, plotW = w - axisW - 4;
    const labs = this.series.map((s) => `${s.name}${s.points.length ? ` ${num(s.points[s.points.length - 1].v, 2)} %` : ''}`);
    const legend = legendLayout(ctx, labs, 6, w - 4, 40, 18);
    const padT = legend.height + 6, plotH = h - padT - padB;
    let lo = Math.min(0, ...pts.map((p) => p.v)), hi = Math.max(0, ...pts.map((p) => p.v));
    if (hi - lo < 0.2) { hi += 0.1; lo -= 0.1; }
    const t0 = Math.min(...pts.map((p) => p.t)), t1 = Math.max(this.opt.tEnd ?? 0, ...pts.map((p) => p.t));
    const x = (t) => (t1 === t0 ? plotW / 2 : ((t - t0) / (t1 - t0)) * plotW);
    const y = (v) => padT + ((hi - v) / (hi - lo)) * plotH;
    ctx.strokeStyle = col.line; ctx.fillStyle = col.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const step = niceStep(hi - lo, 4);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const yy = Math.round(y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.fillText(`${num(v, step < 0.1 ? 2 : step < 1 ? 1 : 0)} %`, plotW + 6, yy);
    }
    ctx.strokeStyle = col.text; ctx.beginPath(); ctx.moveTo(0, Math.round(y(0)) + 0.5); ctx.lineTo(plotW, Math.round(y(0)) + 0.5); ctx.stroke();
    const palette = [col.accent, col.gold, col.up, col.down];
    this.series.forEach((s, i) => {
      const c = paintColor(s.color, palette[i % palette.length]);
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash(i === 1 ? [6, 3] : []);
      ctx.beginPath();
      s.points.forEach((p, j) => (j ? ctx.lineTo(x(p.t), y(p.v)) : ctx.moveTo(x(p.t), y(p.v))));
      if (s.points.length === 1) ctx.arc(x(s.points[0].t), y(s.points[0].v), 2, 0, 7);
      ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
      // Legende (Linienstil unterscheidet zusätzlich zur Farbe)
      const pos = legend.items[i];
      ctx.fillStyle = c; ctx.fillRect(pos.x, pos.y - 2, 14, 3);
      ctx.fillStyle = col.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(labs[i], pos.x + 18, pos.y);
    });
    ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(time(t0), 20, h - 3);
    ctx.fillText(time(t1), plotW - 20, h - 3);
  }
}

/** Zinskurve mit Markierungen bei 2 und 10 Jahren */
export function curveChart(cv) {
  if (!cv?.points?.length) return lineChart([], { empty: 'Keine Zinskurve' });
  const tf = (T) => (T < 1 ? `${Math.round(T * 12)} M` : `${T} J`);
  return lineChart([{ name: 'Rendite', points: cv.points.map((p) => ({ x: p.T, y: p.y })) }], {
    xScale: Math.sqrt, xTicks: [0.25, 2, 5, 10, 30].filter((T) => cv.points.some((p) => p.T === T)), xFmt: tf,
    yFmt: (v, step) => `${num(v, step < 0.1 ? 2 : 1)} %`,
    marks: [{ x: 2, y: cv.y2, label: `2 J. ${num(cv.y2, 2)} %` }, { x: 10, y: cv.y10, label: `10 J. ${num(cv.y10, 2)} %` }],
    hoverFmt: (p) => `${tf(p.x)}: ${num(p.y, 2)} %`,
  });
}
