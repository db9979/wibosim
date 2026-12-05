// Firmenporträt – Bausteine ohne DOM (Adresse, Knopf, SVG-Diagramme), genutzt von portrait.js und den Tests.
import { esc, num } from './util.js';
import { icon } from './icons.js';

export const SOURCE = 'WiBoSim – fiktive Börse Wiborien';
export const HASH_RE = /^#?firma\/([A-Za-z0-9.-]{1,16})$/;

/** Symbol aus einer Adresse „#firma/NVLT“ (oder null) */
export function portraitSym(hash) {
  let h = String(hash ?? '');
  try { h = decodeURIComponent(h); } catch { /* ungültige Kodierung */ }
  const m = HASH_RE.exec(h.trim());
  return m ? m[1].toUpperCase() : null;
}
/** Teilbare Adresse eines Porträts */
export const portraitUrl = (sym, origin = globalThis.location?.origin ?? '') => `${origin}/firma/${encodeURIComponent(String(sym).toUpperCase())}`;
/** Knopf „Firmenporträt“ (data-prt öffnet die Seite, siehe initPortrait) */
export const portraitBtn = (sym, { cls = 'btn ghost small', label = 'Firmenporträt' } = {}) =>
  `<button type="button" class="${cls} prt-btn" data-prt="${esc(sym)}" title="Firmenporträt: alle Zahlen auf einer Seite, zum Drucken oder als PDF">${icon('doc')}<span>${esc(label)}</span></button>`;


/** kleine Balken je Quartal; negative Werte nach unten */
export function barsSvg(vals, labels = [], fmt = (v) => String(v), { w = 168, h = 52 } = {}) {
  const v = vals.map((x) => (Number.isFinite(x) ? x : null));
  const ok = v.filter((x) => x !== null);
  if (!ok.length) return `<svg class="prt-bars" viewBox="0 0 ${w} ${h}" aria-hidden="true"><text x="${w / 2}" y="${h / 2 + 4}" text-anchor="middle" class="prt-ax">keine Daten</text></svg>`;
  const max = Math.max(0, ...ok), min = Math.min(0, ...ok), span = max - min || 1;
  const bw = w / v.length, zero = h - 4 - ((0 - min) / span) * (h - 8);
  const bars = v.map((x, i) => {
    if (x === null) return '';
    const y = h - 4 - ((x - min) / span) * (h - 8);
    const top = Math.min(y, zero), hh = Math.max(1, Math.abs(zero - y));
    return `<rect x="${(i * bw + bw * 0.15).toFixed(1)}" y="${top.toFixed(1)}" width="${(bw * 0.7).toFixed(1)}" height="${hh.toFixed(1)}" rx="1.5" class="${x < 0 ? 'neg' : i === v.length - 1 ? 'last' : ''}"><title>${esc(labels[i] ?? '')}: ${esc(fmt(x))}</title></rect>`;
  }).join('');
  return `<svg class="prt-bars" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${bars}<line x1="0" x2="${w}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}" class="prt-zero"/></svg>`;
}

/** Linienchart: series = [{pts:[[x,y]], cls}], x = Handelstag. Liefert SVG-Text. */
export function lineSvg(series, { w = 720, h = 220, yFmt = (v) => num(v, 2), xLbl = (d) => `Tag ${d}`, area = false, base = null, marks = [] } = {}) {
  const all = series.flatMap((s) => s.pts);
  if (all.length < 2) return `<svg class="prt-line" viewBox="0 0 ${w} ${h}" aria-hidden="true"><text x="${w / 2}" y="${h / 2}" text-anchor="middle" class="prt-ax">Noch zu wenig Kursverlauf für ein Diagramm.</text></svg>`;
  const pl = 8, pr = 58, pt = 10, pb = 22;
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (base !== null) { y0 = Math.min(y0, base); y1 = Math.max(y1, base); }
  const pad = (y1 - y0) * 0.08 || Math.abs(y1) * 0.02 || 1;
  y0 -= pad; y1 += pad;
  const X = (x) => pl + ((x - x0) / Math.max(1, x1 - x0)) * (w - pl - pr);
  const Y = (y) => pt + (1 - (y - y0) / (y1 - y0)) * (h - pt - pb);
  // Achsen: 4 Hilfslinien, 5 Tagesmarken
  const grid = [0, 1, 2, 3].map((i) => { const v = y0 + ((i + 0.5) / 4) * (y1 - y0); return `<line x1="${pl}" x2="${w - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="prt-grid"/><text x="${w - pr + 6}" y="${(Y(v) + 4).toFixed(1)}" class="prt-ax">${esc(yFmt(v))}</text>`; }).join('');
  const ticks = (w < 520 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => { const d = Math.round(x0 + f * (x1 - x0)); return `<text x="${X(d).toFixed(1)}" y="${h - 6}" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}" class="prt-ax">${esc(xLbl(d))}</text>`; }).join('');
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  const lines = series.map((s) => {
    if (s.pts.length < 2) return '';
    const d = path(s.pts);
    const fill = area && s.area ? `<path d="${d}L${X(s.pts.at(-1)[0]).toFixed(1)},${(h - pb).toFixed(1)}L${X(s.pts[0][0]).toFixed(1)},${(h - pb).toFixed(1)}Z" class="prt-area"/>` : '';
    return `${fill}<path d="${d}" class="prt-ln ${s.cls ?? ''}"/>`;
  }).join('');
  const bl = base !== null ? `<line x1="${pl}" x2="${w - pr}" y1="${Y(base).toFixed(1)}" y2="${Y(base).toFixed(1)}" class="prt-base"/>` : '';
  const mk = marks.map((m) => `<circle cx="${X(m.x).toFixed(1)}" cy="${Y(m.y).toFixed(1)}" r="3.5" class="prt-mk ${m.cls ?? ''}"/><text x="${X(m.x).toFixed(1)}" y="${(Y(m.y) + (m.below ? 16 : -8)).toFixed(1)}" text-anchor="${X(m.x) < pl + 50 ? 'start' : X(m.x) > w - pr - 50 ? 'end' : 'middle'}" class="prt-ax prt-mkt">${esc(m.label)}</text>`).join('');
  return `<svg class="prt-line" viewBox="0 0 ${w} ${h}" aria-hidden="true">${grid}${bl}${lines}${mk}${ticks}</svg>`;
}

/** Gleiche Tage, Start = 100 */
export const norm = (pts, from) => { const s = pts.find((p) => p[0] >= from); return s && s[1] > 0 ? pts.filter((p) => p[0] >= from).map((p) => [p[0], (p[1] / s[1]) * 100]) : []; };
