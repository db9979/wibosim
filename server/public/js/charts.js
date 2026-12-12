// Eigene Canvas-Diagramme (ohne Bibliotheken): Linien- und Zeichenfunktions-Diagramme, Linienchart für Battles (Kurschart: candlechart.js).
import { num, time } from './util.js';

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

// Der Kurschart im Handel (Kerzen/Linie/Fläche mit Zoom, Fadenkreuz und Indikatoren) steht in candlechart.js.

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
    // Verlaufsfläche unter der ersten Reihe (die eigene Kurve), läuft zur Nulllinie hin aus
    const s0 = this.series[0];
    if (s0?.points.length > 1) {
      const c = paintColor(s0.color, palette[0]), y0 = y(0);
      let top = y0, bot = y0;
      for (const p of s0.points) { top = Math.min(top, y(p.v)); bot = Math.max(bot, y(p.v)); }
      ctx.beginPath();
      s0.points.forEach((p, j) => (j ? ctx.lineTo(x(p.t), y(p.v)) : ctx.moveTo(x(p.t), y(p.v))));
      ctx.lineTo(x(s0.points[s0.points.length - 1].t), y0); ctx.lineTo(x(s0.points[0].t), y0); ctx.closePath();
      const g = ctx.createLinearGradient(0, top, 0, bot);
      const a = (k) => alpha(c, k);
      if (top < y0 - 1) { g.addColorStop(0, a(0.26)); g.addColorStop(Math.max(0, Math.min(1, (y0 - top) / Math.max(1, bot - top))), a(0.02)); }
      else g.addColorStop(0, a(0.02));
      if (bot > y0 + 1) g.addColorStop(1, a(0.2));
      ctx.fillStyle = g; ctx.fill();
    }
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
    // Fadenkreuz mit Tooltip: Zeit und Stand jeder Reihe am nächsten Messpunkt (Maus folgt, Finger tippt oder zieht)
    const hv = this.hover;
    if (hv && hv.x >= 0 && hv.x <= plotW && hv.y >= padT - 6 && hv.y <= padT + plotH + 6) {
      const tAt = t0 + (t1 === t0 ? 0 : (hv.x / plotW) * (t1 - t0));
      const near = (s) => { let b = null; for (const p of s.points) if (!b || Math.abs(p.t - tAt) < Math.abs(b.t - tAt)) b = p; return b; };
      const hits = this.series.map((s, i) => ({ s, i, p: near(s) })).filter((h0) => h0.p);
      if (hits.length) {
        const tt = hits[0].p.t, cx = Math.round(x(tt)) + 0.5;
        ctx.strokeStyle = col.text; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, padT + plotH); ctx.stroke(); ctx.setLineDash([]);
        const rows = [{ t: `${time(tt)} Uhr`, c: col.fg, b: true }];
        for (const h0 of hits) {
          const c = paintColor(h0.s.color, palette[h0.i % palette.length]);
          ctx.fillStyle = c; ctx.strokeStyle = col.bg; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x(h0.p.t), y(h0.p.v), 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1;
          rows.push({ t: `${h0.s.name} ${h0.p.v > 0 ? '+' : ''}${num(h0.p.v, 2)} %`, c });
        }
        if (hits.length === 2) { const d = hits[0].p.v - hits[1].p.v; rows.push({ t: `Abstand ${d > 0 ? '+' : ''}${num(d, 2)} Pp.`, c: col.text }); }
        ctx.font = '600 12px system-ui, sans-serif';
        const tw = Math.max(...rows.map((r) => ctx.measureText(r.t).width)) + 18, th = rows.length * 17 + 8;
        let bx = cx + 12; if (bx + tw > plotW) bx = cx - 12 - tw; bx = Math.max(2, bx);
        const by = Math.max(padT, Math.min(padT + plotH - th, hv.y - th - 10));
        ctx.fillStyle = col.tip; ctx.globalAlpha = 0.96; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by, tw, th, 6); else ctx.rect(bx, by, tw, th); ctx.fill(); ctx.globalAlpha = 1;
        ctx.strokeStyle = col.line; ctx.stroke();
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        rows.forEach((r, j) => { ctx.font = `${r.b ? '700' : '500'} 12px system-ui, sans-serif`; ctx.fillStyle = r.c; ctx.fillText(r.t, bx + 9, by + 12 + j * 17); });
        ctx.font = '12px system-ui, sans-serif';
      }
    }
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
