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
export function lineSvg(series, { w = 720, h = 220, yFmt = (v) => num(v, 2), xLbl = (d) => `Tag ${d}`, area = false, base = null, marks = [], events = [], cross = false } = {}) {
  const all = series.flatMap((s) => s.pts);
  if (all.length < 2) return `<svg class="prt-line" viewBox="0 0 ${w} ${h}" aria-hidden="true"><text x="${w / 2}" y="${h / 2}" text-anchor="middle" class="prt-ax">Noch zu wenig Kursverlauf für ein Diagramm.</text></svg>`;
  const evH = events.length ? 26 : 0;   // Ereignisleiste über der Zeitachse
  const pl = 8, pr = 64, pt = 10, pb = 22 + evH;
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  if (base !== null) { y0 = Math.min(y0, base); y1 = Math.max(y1, base); }
  const pad = (y1 - y0) * 0.08 || Math.abs(y1) * 0.02 || 1;
  y0 -= marks.some((m) => m.below) ? pad * 2.4 : pad; y1 += marks.length ? pad * 1.6 : pad;   // Platz für „Hoch“ und „Tief“
  const X = (x) => pl + ((x - x0) / Math.max(1, x1 - x0)) * (w - pl - pr);
  const Y = (y) => pt + (1 - (y - y0) / (y1 - y0)) * (h - pt - pb);
  // Achsen: Hilfslinien auf runden Werten (1-2-5-Raster), Teilstriche an der Preisachse, 5 Tagesmarken
  const raw = (y1 - y0) / (h < 180 ? 3 : 4), mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? 10 * mag;
  const vals = [];
  for (let v = Math.ceil(y0 / step) * step; v <= y1 + 1e-9 && vals.length < 8; v += step) vals.push(v);
  const grid = vals.map((v) => `<line x1="${pl}" x2="${w - pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="prt-grid"/><line x1="${w - pr}" x2="${w - pr + 4}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" class="prt-tick"/><text x="${w - pr + 7}" y="${(Y(v) + 4).toFixed(1)}" class="prt-ax">${esc(yFmt(v))}</text>`).join('');
  const ticks = (w < 520 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map((f) => { const d = Math.round(x0 + f * (x1 - x0)); return `<text x="${X(d).toFixed(1)}" y="${h - 6}" text-anchor="${f === 0 ? 'start' : f === 1 ? 'end' : 'middle'}" class="prt-ax">${esc(xLbl(d))}</text>`; }).join('');
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('');
  const lines = series.map((s) => {
    if (s.pts.length < 2) return '';
    const d = path(s.pts);
    const gid = `prtg${Math.round(w)}${s.cls ?? ''}${s.pts.length}`;
    const fill = area && s.area ? `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="prt-gs0"/><stop offset="1" class="prt-gs1"/></linearGradient></defs><path d="${d}L${X(s.pts.at(-1)[0]).toFixed(1)},${(h - pb).toFixed(1)}L${X(s.pts[0][0]).toFixed(1)},${(h - pb).toFixed(1)}Z" class="prt-area" style="fill:url(#${gid})"/>` : '';
    return `${fill}<path d="${d}" class="prt-ln ${s.cls ?? ''}"/>`;
  }).join('');
  const bl = base !== null ? `<line x1="${pl}" x2="${w - pr}" y1="${Y(base).toFixed(1)}" y2="${Y(base).toFixed(1)}" class="prt-base"/>` : '';
  const mk = marks.map((m) => `<circle cx="${X(m.x).toFixed(1)}" cy="${Y(m.y).toFixed(1)}" r="3.5" class="prt-mk ${m.cls ?? ''}"/><text x="${X(m.x).toFixed(1)}" y="${(Y(m.y) + (m.below ? 16 : -8)).toFixed(1)}" text-anchor="${X(m.x) < pl + 50 ? 'start' : X(m.x) > w - pr - 50 ? 'end' : 'middle'}" class="prt-ax prt-mkt">${esc(m.label)}</text>`).join('');
  // Ereignisse (Quartalszahlen, Ex-Tag, Splits, Meldungen): Marken mit Kürzel in einer Leiste, nahe zusammengefasst
  let ev = '';
  if (events.length) {
    const ey = h - 22 - evH / 2;
    const groups = [];
    for (const e of [...events].sort((a, b) => a.x - b.x)) {
      const xx = X(e.x), g = groups.at(-1);
      if (g && xx - g.x0 < 34) g.list.push(e); else groups.push({ x0: xx, list: [e] });
    }
    ev = `<rect x="${pl}" y="${h - 22 - evH}" width="${w - pl - pr}" height="${evH}" class="prt-evband"/>` + groups.map((g) => {
      const e = g.list[0], xx = Math.max(pl + 10, Math.min(w - pr - 10, g.x0));
      const txt = g.list.map((q) => `${q.label}: ${q.title}${q.text ? ` – ${q.text}` : ''}`).join('\n');
      return `<g class="prt-ev prt-ev-${esc(e.kind)}" data-tip="${esc(txt)}"><title>${esc(txt)}</title><line x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${pt}" y2="${(ey - 9).toFixed(1)}" class="prt-evl"/><rect x="${(xx - 9).toFixed(1)}" y="${(ey - 9).toFixed(1)}" width="18" height="18" rx="5" class="prt-evr"/><text x="${xx.toFixed(1)}" y="${(ey + 4.5).toFixed(1)}" class="prt-evg">${esc(e.glyph)}</text>${g.list.length > 1 ? `<text x="${(xx + 12).toFixed(1)}" y="${(ey + 4.5).toFixed(1)}" class="prt-evn">${g.list.length}</text>` : ''}</g>`;
    }).join('');
  }
  // Fadenkreuz (portrait.js bewegt es): Geometrie als Daten am SVG
  const geo = cross ? ` data-geo="${esc(JSON.stringify({ pl, pr, pt, pb, x0, x1, y0, y1, w, h }))}"` : '';
  const cr = cross ? `<g class="prt-cross" visibility="hidden"><line class="prt-crl" y1="${pt}" y2="${h - pb}"/><circle class="prt-crc" r="4"/><rect class="prt-crb" rx="6" height="38"/><text class="prt-crt prt-crt1"/><text class="prt-crt prt-crt2"/></g>` : '';
  return `<svg class="prt-line" viewBox="0 0 ${w} ${h}" aria-hidden="true"${geo}>${grid}${bl}${lines}${mk}${ev}${ticks}${cr}</svg>`;
}

/** Gleiche Tage, Start = 100 */
export const norm = (pts, from) => { const s = pts.find((p) => p[0] >= from); return s && s[1] > 0 ? pts.filter((p) => p[0] >= from).map((p) => [p[0], (p[1] / s[1]) * 100]) : []; };
