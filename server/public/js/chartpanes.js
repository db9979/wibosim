// Unterfenster unter dem Kurschart (RSI, MACD, Stochastik, ATR, Orderbuch-Schieflage): zeichnet fertig berechnete
// Reihen (chartosc.js oscPanes) im sichtbaren Ausschnitt – gleiche Zeitachse, gleiche Bündelung wie die Kerzen.
import { paneRange } from './chartosc.js';
import { num } from './util.js';

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object[]} panes Unterfenster {title, lo?, hi?, auto?, guides, band?, marks?, dec, series [{vals, color, kind, label}], note?}
 * @param {object} L Lage: {top, ph, plotW, axisW, from, to, k, n, X(i), bw, col, alpha(c, a), font, mono, hover (Index|null), snap(v), hair}
 */
export function drawPanes(ctx, panes, L) {
  const { plotW, from, to, k, n, X, col, alpha, hair, snap } = L;
  panes.forEach((pane, j) => {
    const top = L.top + j * L.ph, bot = top + L.ph;
    const { lo, hi } = paneRange(pane, from, to);
    const pad = 6;
    const y = (v) => top + pad + ((hi - v) / (hi - lo || 1)) * (L.ph - pad * 2);
    // Trennlinie
    ctx.strokeStyle = col.line; ctx.lineWidth = hair; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(0, snap(top)); ctx.lineTo(plotW + L.axisW, snap(top)); ctx.stroke();
    ctx.save();
    ctx.beginPath(); ctx.rect(0, top + 1, plotW, L.ph - 1); ctx.clip();
    if (pane.band) {
      ctx.fillStyle = alpha(col.text, 0.06);
      ctx.fillRect(0, y(pane.band[1]), plotW, y(pane.band[0]) - y(pane.band[1]));
    }
    ctx.strokeStyle = alpha(col.text, 0.35); ctx.setLineDash([2, 4]);
    for (const g of pane.guides ?? []) { if (g < lo || g > hi) continue; const yy = snap(y(g)); ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(plotW, yy); ctx.stroke(); }
    ctx.setLineDash([]);
    for (const s of pane.series) {
      if (s.kind === 'hist') {
        const zy = y(Math.max(lo, Math.min(hi, 0)));
        for (let i = Math.max(0, from - k); i < Math.min(n, to + k); i += k) {
          const v = s.vals[i];
          if (!Number.isFinite(v)) continue;
          ctx.fillStyle = alpha(v >= 0 ? col.up : col.down, 0.55);
          const yy = y(v);
          ctx.fillRect(X(i) - L.bw / 2, Math.min(yy, zy), Math.max(hair, L.bw), Math.max(hair, Math.abs(yy - zy)));
        }
        continue;
      }
      ctx.beginPath();
      let started = false;
      for (let i = Math.max(0, from - k); i < Math.min(n, to + k); i += k) {
        const v = s.vals[i];
        if (!Number.isFinite(v)) { started = false; continue; }
        if (started) ctx.lineTo(X(i), y(v)); else { ctx.moveTo(X(i), y(v)); started = true; }
      }
      ctx.strokeStyle = col[s.color] ?? col.accent; ctx.lineWidth = 1.4; ctx.stroke(); ctx.lineWidth = 1;
    }
    // zu wenig Kerzen (auch mit Vorlauf): kurzer Hinweis statt eines leeren Fensters
    if (pane.note) {
      ctx.font = L.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const tw = Math.min(plotW - 12, ctx.measureText(pane.note).width + 14), cy = top + L.ph / 2 + 6;
      ctx.fillStyle = alpha(col.bg, 0.85); ctx.fillRect(plotW / 2 - tw / 2, cy - 9, tw, 18);
      ctx.fillStyle = col.text; ctx.fillText(pane.note, plotW / 2, cy, plotW - 16);
    }
    ctx.restore();
    // Achsenwerte rechts: Leitlinien (bzw. oben/unten bei automatischer Skala)
    ctx.font = L.font; ctx.fillStyle = col.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    const marks = pane.auto ? [hi - (hi - lo) * 0.1, lo + (hi - lo) * 0.1] : (pane.marks ?? pane.band ?? pane.guides ?? []);
    const md = pane.auto ? Math.min(3, pane.dec ?? 2) : marks.every(Number.isInteger) ? 0 : 1;
    for (const g of marks) { const yy = y(g); if (yy > top + 6 && yy < bot - 4) ctx.fillText(num(g, md), plotW + 7, yy); }
    // Titel und Werte (am Fadenkreuz bzw. neueste sichtbare Kerze)
    const hi_ = Number.isFinite(L.hover) ? L.hover : to - 1;
    ctx.font = `10.5px ${L.mono}`; ctx.textBaseline = 'top';
    const parts = [{ t: pane.title, c: col.text }];
    for (const s of pane.series) { const v = s.vals[hi_]; parts.push({ t: Number.isFinite(v) ? num(v, pane.dec ?? 2) : '–', c: s.kind === 'hist' ? (v >= 0 ? col.up : col.down) : col[s.color] ?? col.fg }); }
    let x = 6;
    const wTot = parts.reduce((s, p) => s + ctx.measureText(p.t).width + 8, 0);
    ctx.fillStyle = alpha(col.bg, 0.78); ctx.fillRect(3, top + 3, Math.min(plotW - 6, wTot + 4), 14);
    for (const p of parts) { ctx.fillStyle = p.c; ctx.fillText(p.t, x, top + 4.5); x += ctx.measureText(p.t).width + 8; if (x > plotW - 10) break; }
  });
}
