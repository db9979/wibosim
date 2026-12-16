// Synthetische annotierte reMarkable-Dokumente für Tests und Vorschau (remarkable3.test.js, Ersatz-Cloud): Kreuze,
// Haken, ausgemalte Kästchen und Kreuze auf dem Rand an bekannten Kästchen eines Formulars – als Striche im Format v6
// (rmlines.js writeLines), umgerechnet in das Raster eines Geräts (rueck.js fromPt), verpackt wie `rmapi get` (.rmdoc).
import { writeLines, PEN } from '../src/remarkable/rmlines.js';
import { GRIDS, fromPt } from '../src/remarkable/rueck.js';
import { zipStore } from '../src/remarkable/epub.js';

/** Strecke in Punkte im Abstand von etwa 1,5 pt zerlegen (wie ein echter Stift) */
function line(a, b) {
  const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]);
}

/**
 * Striche (in pt) für ein Kästchen o = {x, y, w, h}.
 * kind: x (Kreuz) | big (Kreuz 1,5-mal so groß wie das Kästchen) | check (Haken) | fill (ausgemalt) | edge (Kreuz auf der
 * rechten Kante) | small (winziger Strich) | slash
 */
export function marksPt(o, { kind = 'x', off = [0, 0], size = 0.7 } = {}) {
  const cx = o.x + o.w / 2 + off[0] + (kind === 'edge' ? o.w / 2 : 0), cy = o.y + o.h / 2 + off[1];
  const r = (o.w * (kind === 'big' ? 1.5 : size)) / 2;
  if (kind === 'x' || kind === 'big') return [line([cx - r, cy - r], [cx + r, cy + r]), line([cx + r, cy - r], [cx - r, cy + r])];
  if (kind === 'edge') return [line([cx - r, cy - r], [cx + r, cy + r]), line([cx + r, cy - r], [cx - r, cy + r])];
  if (kind === 'check') return [[...line([cx - r, cy], [cx - r * 0.2, cy + r]), ...line([cx - r * 0.2, cy + r], [cx + r, cy - r]).slice(1)]];
  if (kind === 'slash') return [line([cx - r, cy + r], [cx + r, cy - r])];
  if (kind === 'small') return [line([cx - 1, cy], [cx + 1.5, cy + 0.5])];
  if (kind === 'fill') {
    const pts = [];
    for (let y = o.y + 1.2, k = 0; y < o.y + o.h - 1; y += 1.2, k++) pts.push(...line(k % 2 ? [o.x + o.w - 1.5, y] : [o.x + 1.5, y], k % 2 ? [o.x + 1.5, y + 0.6] : [o.x + o.w - 1.5, y + 0.6]));
    return [pts];
  }
  throw new Error(`Unbekannte Markierung ${kind}`);
}

/** Kästchen einer Gruppe zu einem Wert */
export function optOf(layout, key, v) {
  const g = layout.groups.find((x) => x.key === key);
  const o = g?.opts.find((x) => x.v === String(v));
  if (!o) throw new Error(`Kein Kästchen ${key}=${v}`);
  return o;
}

/** Stückzahl als Kreuz bei einer festen Menge (Formulare ab Fassung 2) */
export const qtyMark = (row, qty, o = {}) => ({ key: `${row}.qty`, v: String(qty), ...o });

/** Stückzahl als Kreuze in den Ziffergruppen (ältere Formulare, Fassung 1; führende Nullen bleiben leer) */
export function qtyMarks(row, qty) {
  const s = String(qty);
  return s.split('').map((d, i) => ({ key: `${row}.q${s.length - 1 - i}`, v: d }));
}

/**
 * Annotiertes Dokument wie `rmapi get` (ZIP: .content, .metadata, .pdf, Seiten als .rm v6).
 * @param {{layout: {W: number, pages: number, groups: any[]}, marks?: Array<{key: string, v: string, kind?: string, off?: number[]}>,
 *   grid?: 'move'|'pro'|'rm2', paper?: boolean, f?: number, extra?: Array<{p: number, pts: number[][], tool?: number}>, tool?: number,
 *   insertBlank?: boolean, legacy?: boolean, rawPages?: Record<number, Buffer>}} o
 */
export function synthRmdoc({ layout, marks = [], grid = 'move', paper = true, f = 1, extra = [], tool = PEN.FINELINER_2, insertBlank = false, legacy = false, rawPages = {}, paperSize = null }) {
  const c = { pageW: layout.W, s: (72 / GRIDS[grid].dpi) * f };
  const byPage = new Map();
  const add = (p, pts, t = tool) => { if (!byPage.has(p)) byPage.set(p, []); byPage.get(p).push({ tool: t, color: 0, thick: 2, points: pts.map(([x, y]) => [...fromPt(x, y, c), 16, 90]) }); };
  for (const m of marks) {
    const o = optOf(layout, m.key, m.v);
    for (const st of marksPt(o, { kind: m.kind ?? 'x', off: m.off ?? [0, 0] })) add(o.p, st, m.tool ?? tool);
  }
  for (const e of extra) add(e.p, e.pts, e.tool ?? tool);
  const id = 'a1b2c3d4-0000-4000-8000-00000000c0de';
  const files = [];
  const pages = [];
  for (let i = 0; i < layout.pages; i++) {
    pages.push({ id: `seite-${i}`, idx: { timestamp: '1:2', value: `b${String.fromCharCode(97 + i)}` }, redir: { timestamp: '1:2', value: i } });
    if (insertBlank && i === 0) pages.push({ id: 'eingefuegt', idx: { timestamp: '1:2', value: 'ba5' } });
  }
  for (const [p, lines] of byPage) files.push({ name: `${id}/seite-${p}.rm`, data: writeLines({ paper: paper ? (paperSize ?? GRIDS[grid].paper) : null, lines }) });
  for (const [p, buf] of Object.entries(rawPages)) files.push({ name: `${id}/seite-${p}.rm`, data: buf });
  const content = legacy
    ? { fileType: 'pdf', formatVersion: 1, orientation: 'portrait', pageCount: layout.pages, pages: pages.filter((x) => x.redir).map((x) => x.id), redirectionPageMap: pages.filter((x) => x.redir).map((x) => x.redir.value) }
    : { cPages: { pages }, fileType: 'pdf', formatVersion: 2, orientation: 'portrait', pageCount: pages.length, zoomMode: 'bestFit' };
  files.unshift({ name: `${id}.content`, data: JSON.stringify(content) }, { name: `${id}.metadata`, data: JSON.stringify({ type: 'DocumentType', visibleName: 'Formular' }) }, { name: `${id}.pdf`, data: '%PDF-1.4\n%%EOF\n', store: true });
  return zipStore(files);
}
