// Eigene Canvas-Diagramme (ohne Bibliotheken): Kerzenchart mit Volumen und Fadenkreuz, Linienchart für Battles.
import { num, int, time, date } from './util.js';

const css = (name, fb) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fb;

class Base {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.hover = null;
    this.ro = new ResizeObserver(() => this.draw());
    this.ro.observe(canvas.parentElement ?? canvas);
    canvas.addEventListener('mousemove', (e) => { const r = canvas.getBoundingClientRect(); this.hover = { x: e.clientX - r.left, y: e.clientY - r.top }; this.draw(); });
    canvas.addEventListener('mouseleave', () => { this.hover = null; this.draw(); });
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
    return { up: css('--up', '#22c55e'), down: css('--down', '#ef4444'), text: css('--muted', '#8b97ad'), line: css('--line', '#222c42'), accent: css('--accent', '#3b82f6'), gold: css('--gold', '#f5b942'), fg: css('--text', '#dfe6f3'), bg: css('--panel', '#121826') };
  }
}

/** „schöne“ Achsenschritte */
function niceStep(range, n) {
  const raw = range / Math.max(1, n);
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}

export class CandleChart extends Base {
  constructor(canvas) { super(canvas); this.bars = []; this.opt = {}; }
  /** @param {{t:number,o:number,h:number,l:number,c:number,v:number}[]} bars @param {{daily?: boolean, last?: number, indicative?: number|null, prevClose?: number, empty?: string}} opt */
  set(bars, opt = {}) { this.bars = bars ?? []; this.opt = opt; this.draw(); }

  draw() {
    const { w, h } = this.size();
    const ctx = this.ctx, col = this.colors();
    ctx.clearRect(0, 0, w, h);
    ctx.font = '12px system-ui, sans-serif';
    const axisW = 64, padT = 10, timeH = 18;
    const volH = Math.max(28, Math.round(h * 0.16));
    const plotW = w - axisW - 6, priceH = h - padT - timeH - volH - 6;
    const maxBars = Math.max(10, Math.floor(plotW / 7));
    const bars = this.bars.slice(-maxBars);
    if (!bars.length) {
      ctx.fillStyle = col.text;
      ctx.textAlign = 'center';
      ctx.fillText(this.opt.empty ?? 'Noch keine Kursdaten', w / 2, h / 2);
      return;
    }
    let lo = Infinity, hi = -Infinity, vmax = 1;
    for (const b of bars) { lo = Math.min(lo, b.l); hi = Math.max(hi, b.h); vmax = Math.max(vmax, b.v ?? 0); }
    for (const extra of [this.opt.indicative, this.opt.prevClose]) if (Number.isFinite(extra)) { lo = Math.min(lo, extra); hi = Math.max(hi, extra); }
    if (hi - lo < hi * 0.002) { hi += hi * 0.002; lo -= lo * 0.002; }
    const padP = (hi - lo) * 0.06; hi += padP; lo -= padP;
    const y = (p) => padT + (hi - p) / (hi - lo) * priceH;
    const slot = plotW / maxBars;
    const x0 = plotW - bars.length * slot;
    const bw = Math.max(1, Math.min(12, slot * 0.7));

    // Raster + Preisachse
    ctx.strokeStyle = col.line; ctx.fillStyle = col.text; ctx.lineWidth = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const step = niceStep(hi - lo, 5);
    const dec = step < 0.1 ? 2 : step < 1 ? 2 : step < 10 ? 1 : 0;
    for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) {
      const yy = Math.round(y(p)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.fillText(num(p, dec), plotW + 6, yy);
    }
    // Vortagesschluss
    if (Number.isFinite(this.opt.prevClose) && !this.opt.daily) {
      ctx.setLineDash([2, 4]); ctx.strokeStyle = col.text;
      const yy = Math.round(y(this.opt.prevClose)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Kerzen + Volumen
    const volTop = padT + priceH + 6;
    bars.forEach((b, i) => {
      const cx = x0 + i * slot + slot / 2;
      const up = b.c >= b.o;
      ctx.strokeStyle = ctx.fillStyle = up ? col.up : col.down;
      ctx.beginPath(); ctx.moveTo(Math.round(cx) + 0.5, y(b.h)); ctx.lineTo(Math.round(cx) + 0.5, y(b.l)); ctx.stroke();
      const top = y(Math.max(b.o, b.c)), bh = Math.max(1, Math.abs(y(b.o) - y(b.c)));
      if (up) { ctx.lineWidth = 1; ctx.strokeRect(Math.round(cx - bw / 2) + 0.5, Math.round(top) + 0.5, Math.round(bw) - 1 || 1, Math.round(bh)); ctx.globalAlpha = 0.35; ctx.fillRect(Math.round(cx - bw / 2), Math.round(top), Math.round(bw), Math.round(bh)); ctx.globalAlpha = 1; }
      else ctx.fillRect(Math.round(cx - bw / 2), Math.round(top), Math.round(bw), Math.round(bh));
      const vh = ((b.v ?? 0) / vmax) * volH;
      ctx.globalAlpha = 0.45;
      ctx.fillRect(Math.round(cx - bw / 2), volTop + volH - vh, Math.round(bw), vh);
      ctx.globalAlpha = 1;
    });
    // Zeitachse
    ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const every = Math.max(1, Math.ceil(80 / slot));
    for (let i = bars.length - 1; i >= 0; i -= every) {
      const cx = x0 + i * slot + slot / 2;
      if (cx < 24) break;
      ctx.fillText(this.opt.daily ? (bars[i].label ?? date(bars[i].t)) : time(bars[i].t), cx, h - 4);
    }
    // letzter Kurs / indikativer Preis
    const mark = (p, color, label) => {
      if (!Number.isFinite(p)) return;
      const yy = Math.round(y(p)) + 0.5;
      ctx.strokeStyle = color; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = color; ctx.fillRect(plotW + 2, yy - 9, axisW - 2, 18);
      ctx.fillStyle = '#0b0f17'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(label ?? num(p, 2), plotW + 5, yy);
    };
    const lastBar = bars[bars.length - 1];
    if (!this.opt.daily) mark(this.opt.last ?? lastBar.c, lastBar.c >= (bars[0].o) ? col.up : col.down);
    if (Number.isFinite(this.opt.indicative)) mark(this.opt.indicative, col.gold, `≈${num(this.opt.indicative, 2)}`);

    // Fadenkreuz mit OHLC
    if (this.hover && this.hover.x < plotW) {
      const i = Math.floor((this.hover.x - x0) / slot);
      const b = bars[i];
      if (b) {
        const cx = Math.round(x0 + i * slot + slot / 2) + 0.5;
        ctx.strokeStyle = col.text; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(cx, padT); ctx.lineTo(cx, volTop + volH); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, Math.round(this.hover.y) + 0.5); ctx.lineTo(plotW, Math.round(this.hover.y) + 0.5); ctx.stroke();
        ctx.setLineDash([]);
        const txt = `${this.opt.daily ? (b.label ?? date(b.t)) : time(b.t)}  E ${num(b.o)}  H ${num(b.h)}  T ${num(b.l)}  S ${num(b.c)}  Vol ${int(b.v ?? 0)}`;
        ctx.font = '12px ui-monospace, monospace';
        const tw = ctx.measureText(txt).width + 12;
        ctx.fillStyle = 'rgba(11,15,23,.88)'; ctx.fillRect(4, 2, tw, 18);
        ctx.fillStyle = col.fg; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(txt, 10, 11);
      }
    }
  }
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
    const axisW = 56, padT = 22, padB = 18, plotW = w - axisW - 4, plotH = h - padT - padB;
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
    let lx = 6;
    this.series.forEach((s, i) => {
      const c = s.color ?? palette[i % palette.length];
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash(i === 1 ? [6, 3] : []);
      ctx.beginPath();
      s.points.forEach((p, j) => (j ? ctx.lineTo(x(p.t), y(p.v)) : ctx.moveTo(x(p.t), y(p.v))));
      if (s.points.length === 1) ctx.arc(x(s.points[0].t), y(s.points[0].v), 2, 0, 7);
      ctx.stroke(); ctx.setLineDash([]); ctx.lineWidth = 1;
      // Legende (Linienstil unterscheidet zusätzlich zur Farbe)
      ctx.fillStyle = c; ctx.fillRect(lx, 8, 14, 3);
      ctx.fillStyle = col.fg; ctx.textBaseline = 'middle';
      const lab = `${s.name}${s.points.length ? ` ${num(s.points[s.points.length - 1].v, 2)} %` : ''}`;
      ctx.fillText(lab, lx + 18, 10);
      lx += ctx.measureText(lab).width + 40;
    });
    ctx.fillStyle = col.text; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(time(t0), 20, h - 3);
    ctx.fillText(time(t1), plotW - 20, h - 3);
  }
}
