// Rückkanal vom reMarkable: heruntergeladenes Dokument (.rmdoc von `rmapi get`) lesen, Striche auf PDF-Seiten abbilden,
// Ankreuzfelder erkennen, Tagebuchseiten als SVG.
//
// Dokument: ZIP mit <id>.content (JSON: Seitenliste, Ausrichtung, Zoom), <id>.metadata, <id>.pdf und je beschriebener Seite
// <id>/<seiten-id>.rm (Format v6, rmlines.js). Die Seitenliste steht in .content: formatVersion 2 → cPages.pages[] mit
// id, idx (Sortierschlüssel), redir.value (Index der PDF-Seite; fehlt bei eingefügten leeren Seiten), deleted;
// ältere Fassung → pages[] (IDs) und redirectionPageMap[] (PDF-Seite je Eintrag, −1 = eingefügt).
//
// Abbildung Strich → PDF-Seite (Annahmen, siehe docs/REMARKABLE.md „Koordinaten“):
// - Ursprung der Striche: x = 0 in der Mitte der Seite, y = 0 an der Oberkante; y wächst nach unten (wie rmscene, rmc,
//   rmapi annotations/pdf.go).
// - Maßstab: pt je Einheit = 72 / Auflösung des Rasters, in dem die Seite angelegt ist. Das Raster steht im Block
//   SceneInfo (Papiergröße): 1404 × 1872 → 226 dpi (reMarkable 2, auch Altdateien ohne Angabe), 1620 × 2160 → 229 dpi
//   (Paper Pro), 954 × 1696 → 264 dpi (Paper Pro Move). Zoom und Ausrichtung in .content/.pagedata ändern nur die
//   Ansicht, nicht die gespeicherten Koordinaten.
// - Weil Firmwarestände das unterschiedlich halten können (manche rechnen auch auf dem Move im Raster des reMarkable 2),
//   wird nicht blind vertraut: Alle Raster (±2 % fein) werden gegen die bekannten Kästchen des Formulars geprüft; es gilt
//   die Abbildung, bei der am meisten Tinte in Kästchen fällt (bei Gleichstand die zum Raster der Datei passende).
//   Kommt ein zweites Raster fast gleich gut weg und ergibt eine andere Antwort, wird die Gruppe „unklar“.
//
// Erkennung je Kästchen (Strichlänge in pt, s = Kantenlänge; alle Schwellen relativ zu s, gelten so für 12 pt auf dem
// Move wie für 18,4 pt auf großen Geräten und für ältere Formulare mit 17–24 pt):
// - jeder Strich zählt nur für das Kästchen, in dem am meisten von ihm liegt (Nachbarn in engen Zeilen stören nicht);
// - innen = Kästchen um 12 % je Seite verkleinert, Rand = bis 30 % um das Kästchen herum (ohne innen);
// - ausgemalt (mindestens 14 von 16 Feldern des Kästchens bedeckt und ≥ 3 · s Tinte) → „korrigiert“: zählt als nicht
//   angekreuzt;
// - angekreuzt: ≥ 0,9 · s Tinte innen (ein Strich quer durchs Kästchen reicht) – liegt mehr Tinte auf dem Rand als innen,
//   ist es „knapp“ → unklar;
// - etwas Tinte (≥ 0,3 · s innen oder ≥ 0,9 · s am Rand) → unklar; sonst leer.
// Je Gruppe (eine Wahl): genau ein Kreuz und nichts Unklares → Wert; nichts → leer; sonst „unklar“ (zwei Kreuze, knapp).
// Radierer und Textmarker zählen nicht als Kreuz.
import crypto from 'node:crypto';
import { readZip } from './rmzip.js';
import { parseLines, isEraser, isHighlighter, COLOR_HEX, LinesError } from './rmlines.js';

export const DOC_LIMITS = Object.freeze({ MAX_PAGES: 200, MAX_FORM_PAGES: 40, TIME_MS: 8000 });
/** Raster je Gerät: Papiergröße in Einheiten und Auflösung */
export const GRIDS = Object.freeze({
  rm2: { paper: [1404, 1872], dpi: 226 },
  pro: { paper: [1620, 2160], dpi: 229 },
  move: { paper: [954, 1696], dpi: 264 },
});
const FINE = [1, 0.995, 1.005, 0.99, 1.01, 0.985, 1.015, 0.98, 1.02];

export class DocError extends Error {
  constructor(message) { super(message); this.kind = 'doc'; }
}

/** Raster zu einer Papiergröße (oder null) */
export function gridOf(paper) {
  if (!paper) return null;
  for (const [k, g] of Object.entries(GRIDS)) if (Math.abs(g.paper[0] - paper[0]) <= 2 && Math.abs(g.paper[1] - paper[1]) <= 2) return k;
  return null;
}

/** Einheit → pt (Abbildung c: {pageW, s, dx?, dy?}) */
export const toPt = (x, y, c) => [c.pageW / 2 + x * c.s + (c.dx ?? 0), y * c.s + (c.dy ?? 0)];
/** pt → Einheit (Umkehrung, für synthetische Testdateien) */
export const fromPt = (X, Y, c) => [(X - c.pageW / 2 - (c.dx ?? 0)) / c.s, (Y - (c.dy ?? 0)) / c.s];

// ================================================================ Dokument lesen
/**
 * .rmdoc (ZIP) lesen: Seiten in Reihenfolge mit PDF-Seitenindex und gelesenen Strichen.
 * @returns {{id: string, orientation: string, fileType: string, pages: Array<{i: number, id: string, pdf: number|null, hash: string|null, lines: any[], paper: [number, number]|null}>}}
 */
export function readDoc(buf, { maxPages = DOC_LIMITS.MAX_PAGES, now = () => performance.now(), timeMs = DOC_LIMITS.TIME_MS } = {}) {
  const t0 = now();
  const files = readZip(buf, { filter: (n) => /\.(content|rm|metadata)$/.test(n) && !/\.pdf$/.test(n) });
  const contentName = [...files.keys()].find((n) => /^[^/]+\.content$/.test(n));
  if (!contentName) throw new DocError('Kein reMarkable-Dokument (.content fehlt)');
  const id = contentName.replace(/\.content$/, '');
  let content;
  try {
    const raw = files.get(contentName);
    if (raw.length > 4 * 1024 * 1024) throw new Error('groß');
    content = JSON.parse(raw.toString('utf8'));
  } catch { throw new DocError('Seitenliste nicht lesbar'); }
  if (!content || typeof content !== 'object') throw new DocError('Seitenliste nicht lesbar');
  // Seitenliste
  let list = [];
  if (Array.isArray(content?.cPages?.pages)) {
    list = content.cPages.pages
      .filter((x) => x && typeof x.id === 'string' && !(x.deleted?.value > 0))
      .map((x, k) => ({ id: x.id, key: String(x.idx?.value ?? '').padEnd(12, ' ') + String(k).padStart(6, '0'), pdf: Number.isInteger(x.redir?.value) ? x.redir.value : null }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  } else if (Array.isArray(content?.pages)) {
    const red = Array.isArray(content.redirectionPageMap) ? content.redirectionPageMap : null;
    list = content.pages.filter((x) => typeof x === 'string').map((pid, k) => ({ id: pid, pdf: red ? (Number.isInteger(red[k]) && red[k] >= 0 ? red[k] : null) : (content.fileType === 'pdf' ? k : null) }));
  }
  if (list.length > maxPages) throw new DocError('Zu viele Seiten');
  const pages = [];
  list.forEach((pg, i) => {
    if (now() - t0 > timeMs) throw new DocError('Zeitlimit beim Lesen');
    if (!/^[\w-]{1,80}$/.test(pg.id)) return;
    const rm = files.get(`${id}/${pg.id}.rm`);
    let lines = [], paper = null, hash = null;
    if (rm) {
      hash = crypto.createHash('sha1').update(rm).digest('hex').slice(0, 16);
      try {
        const r = parseLines(rm, { limits: { TIME_MS: Math.max(200, timeMs - (now() - t0)) } });
        lines = r.lines; paper = r.paper;
      } catch (e) {
        if (e instanceof LinesError && /Zeitlimit|Zu viele/.test(e.message)) throw new DocError(e.message);
        lines = []; // nicht lesbare Seite: ohne Striche
      }
    }
    pages.push({ i, id: pg.id, pdf: pg.pdf, hash, lines, paper });
  });
  return { id, orientation: String(content.orientation ?? 'portrait'), fileType: String(content.fileType ?? ''), pages };
}

// ================================================================ Striche → Strecken in pt
/** Striche einer Seite, die als Tinte zählen (kein Radierer, kein Textmarker) */
const inkLines = (lines) => lines.filter((l) => !isEraser(l.tool) && !isHighlighter(l.tool) && l.n > 0);

/** Länge der Strecken in Rechtecken: für jede Strecke in Stücken ≤ 1 pt die Mitte prüfen */
function walk(lines, c, fn) {
  for (const l of lines) {
    const xy = l.xy;
    let [px, py] = toPt(xy[0], xy[1], c);
    if (l.n === 1) { fn(px, py, 0.6); continue; }   // Punkt (Tupfer): ein wenig Tinte
    for (let i = 1; i < l.n; i++) {
      const [qx, qy] = toPt(xy[2 * i], xy[2 * i + 1], c);
      const len = Math.hypot(qx - px, qy - py);
      if (len > 0 && len < 2000) {
        const k = Math.min(400, Math.max(1, Math.ceil(len)));
        const step = len / k;
        for (let j = 0; j < k; j++) { const t = (j + 0.5) / k; fn(px + (qx - px) * t, py + (qy - py) * t, step); }
      }
      px = qx; py = qy;
    }
  }
}

/** Raster der Kästchen für schnelle Suche */
function cellIndex(opts, cell = 24) {
  const m = new Map();
  for (const o of opts) {
    const pad = o.w * 0.3;
    for (let cx = Math.floor((o.x - pad) / cell); cx <= Math.floor((o.x + o.w + pad) / cell); cx++) {
      for (let cy = Math.floor((o.y - pad) / cell); cy <= Math.floor((o.y + o.h + pad) / cell); cy++) {
        const k = `${cx},${cy}`;
        if (!m.has(k)) m.set(k, []);
        m.get(k).push(o);
      }
    }
  }
  return (x, y) => m.get(`${Math.floor(x / cell)},${Math.floor(y / cell)}`) ?? [];
}

/**
 * Tinte je Kästchen messen. pages: Seiten aus readDoc (pdf = Seitenindex), layout: Formularlage, c: Abbildung.
 * Jeder Strich zählt nur für EIN Kästchen – das, in dem (bzw. an dessen Rand) am meisten von ihm liegt. So stört ein
 * großes Kreuz, das über sein Kästchen hinausragt, nicht den Rand des Nachbarn darüber oder darunter (kleine Kästchen,
 * enge Zeilen). Dazu je Kästchen, wie viele Felder eines 4 × 4-Rasters im Kästchen nennenswert Tinte haben (Bedeckung, für
 * „ausgemalt“).
 * @returns {Map<any, {inner: number, box: number, ring: number, cov: number}>} Kästchen → Tinte in pt
 */
export function measure(pages, layout, c) {
  const ink = new Map();
  for (const pg of pages) {
    if (pg.pdf === null || pg.pdf === undefined || pg.pdf >= layout.pages) continue;
    const opts = layout.groups.flatMap((g) => g.opts).filter((o) => o.p === pg.pdf);
    if (!opts.length) continue;
    const find = cellIndex(opts);
    for (const line of inkLines(pg.lines)) {
      const part = new Map();   // Kästchen → Anteil dieses Strichs
      walk([line], { pageW: layout.W, s: c.s, dx: c.dx, dy: c.dy }, (x, y, len) => {
        for (const o of find(x, y)) {
          const pad = o.w * 0.3, inset = o.w * 0.12;
          if (x < o.x - pad || x > o.x + o.w + pad || y < o.y - pad || y > o.y + o.h + pad) continue;
          const v = part.get(o) ?? { inner: 0, box: 0, ring: 0, cells: new Array(16).fill(0) };
          const inBox = x >= o.x && x <= o.x + o.w && y >= o.y && y <= o.y + o.h;
          const inInner = x >= o.x + inset && x <= o.x + o.w - inset && y >= o.y + inset && y <= o.y + o.h - inset;
          if (inInner) v.inner += len; else v.ring += len;
          if (inBox) {
            v.box += len;
            const cx = Math.min(3, Math.floor(((x - o.x) / o.w) * 4)), cy = Math.min(3, Math.floor(((y - o.y) / o.h) * 4));
            v.cells[cy * 4 + cx] += len;
          }
          part.set(o, v);
        }
      });
      if (!part.size) continue;
      // Besitzer: meiste Tinte im Kästchen, ohne Tinte im Kästchen der Rand mit der meisten Tinte
      let own = null, best = -1;
      for (const [o, v] of part) { const w = v.box > 0 ? 1e6 + v.box : v.ring; if (w > best) { best = w; own = o; } }
      const v = part.get(own);
      const t = ink.get(own) ?? { inner: 0, box: 0, ring: 0, cells: new Array(16).fill(0) };
      t.inner += v.inner; t.box += v.box; t.ring += v.ring;
      v.cells.forEach((x, i) => { t.cells[i] += x; });
      ink.set(own, t);
    }
  }
  // Bedeckung: Felder mit nennenswert Tinte (mindestens 35 % der Feldkante), damit ein Strich, der ein Feld nur streift,
  // nicht zählt
  for (const [o, v] of ink) { const min = 0.35 * (o.w / 4); v.cov = v.cells.filter((x) => x >= min).length; delete v.cells; }
  return ink;
}

/**
 * Zustand eines Kästchens: '-' leer, 'x' angekreuzt, '?' unklar, 'k' korrigiert (ausgemalt).
 * Ausgemalt heißt: fast das ganze Kästchen bedeckt (mindestens 14 von 16 Feldern) und dichte Tinte (≥ 3 · s) – unabhängig
 * von der Kästchengröße; ein Kreuz (auch mehrfach nachgezogen) bedeckt höchstens 8–10 Felder, ein Kreis um die Mitte 12.
 * Ohne Bedeckungsangabe (ältere Messungen) gilt die frühere Regel ≥ 5,5 · s.
 */
export function boxState(v, size) {
  if (!v) return '-';
  const s = size;
  if (v.cov !== undefined ? v.cov >= 14 && v.box >= 3 * s : v.box >= 5.5 * s) return 'k';
  if (v.inner >= 0.9 * s) return v.ring > 1.2 * v.inner ? '?' : 'x';
  if (v.inner >= 0.3 * s || v.ring >= 0.9 * s) return '?';
  return '-';
}

/** Entscheidung je Gruppe */
export function decideGroups(layout, ink) {
  const out = {};
  for (const g of layout.groups) {
    const st = g.opts.map((o) => ({ v: o.v, st: boxState(ink.get(o), Math.min(o.w, o.h)) }));
    const x = st.filter((q) => q.st === 'x').map((q) => q.v);
    const q = st.filter((q2) => q2.st === '?').map((q2) => q2.v);
    const k = st.filter((q2) => q2.st === 'k').map((q2) => q2.v);
    if (x.length === 1 && !q.length) out[g.key] = { state: 'ok', value: x[0], korr: k };
    else if (!x.length && !q.length) out[g.key] = { state: 'leer', korr: k };
    else out[g.key] = { state: 'unklar', cands: [...x, ...q], why: x.length > 1 ? 'mehrere Kreuze' : 'Kreuz undeutlich oder knapp am Rand', korr: k };
  }
  return out;
}

/** Abbildungen zum Ausprobieren: je Raster ±2 % in feinen Schritten; bevorzugt das Raster der Datei bzw. des Geräts */
export function candidates(paper, dev) {
  const first = gridOf(paper) ?? (GRIDS[dev] ? dev : 'rm2');
  const order = [first, ...Object.keys(GRIDS).filter((k) => k !== first)];
  const out = [];
  for (const k of order) for (const f of FINE) out.push({ grid: k, s: (72 / GRIDS[k].dpi) * f, f, pref: k === first });
  return out;
}

/**
 * Formular auswerten: beste Abbildung suchen, Gruppen entscheiden, Gegenprobe mit dem zweitbesten Raster.
 * @returns {{decisions: Record<string, any>, cal: {grid: string, s: number, f: number, score: number, alt: string|null}, ink: number}}
 */
export function evaluate(doc, layout, { dev = 'move' } = {}) {
  const paper = doc.pages.find((p) => p.paper)?.paper ?? null;
  const total = doc.pages.reduce((a, p) => a + inkLines(p.lines).length, 0);
  const sc = candidates(paper, dev).map((c) => {
    const ink = measure(doc.pages, layout, c);
    let score = 0;
    // Tinte mittig in Kästchen zählt, Tinte auf Rändern dagegen (bei falscher Abbildung liegen Kreuze quer über den Linien)
    for (const [o, v] of ink) score += Math.min(v.inner, 6 * o.w) - v.ring;
    return { ...c, score, ink };
  });
  // bestes je Raster; bei (fast) gleichem Wert (Unterschied höchstens 0,5 pt bzw. 1 %) gewinnt das bevorzugte Raster, dann
  // die kleinste Abweichung – Paper Pro und reMarkable 2 liegen nur 1,3 % auseinander
  const tie = (a, b) => Math.abs(a.score - b.score) <= Math.max(0.5, 0.01 * Math.max(Math.abs(a.score), Math.abs(b.score)));
  const better = (a, b) => (!tie(a, b) ? a.score > b.score : a.pref !== b.pref ? a.pref : Math.abs(a.f - 1) < Math.abs(b.f - 1));
  const bestOf = new Map();
  for (const c of sc) { const b = bestOf.get(c.grid); if (!b || better(c, b)) bestOf.set(c.grid, c); }
  const ranked = [...bestOf.values()].sort((a, b) => (better(a, b) ? -1 : 1));
  // Vorgabe ist das Raster der Datei (bzw. des Geräts) ohne Skalierung. Eine andere Abbildung gewinnt nur deutlich und mit
  // positivem Wert – sonst würde z. B. ein einzelnes Kreuz auf dem Rand (negativer Wert) „weggerechnet“, indem eine
  // Abbildung gewählt wird, bei der die Tinte neben allen Kästchen liegt (Wert 0), und das Kreuz ginge still verloren.
  const base = sc.find((c) => c.pref && c.f === 1) ?? ranked[0];
  let best = ranked[0];
  if (best !== base && !(best.score > 0 && best.score - base.score > Math.max(3, 0.15 * Math.abs(base.score)))) best = base;
  const decisions = decideGroups(layout, best.ink);
  let alt = null;
  const second = ranked.find((c) => c.grid !== best.grid);
  if (second && best.score > 0 && second.score >= 0.85 * best.score) {
    const d2 = decideGroups(layout, second.ink);
    for (const [k, d] of Object.entries(decisions)) {
      const e = d2[k];
      if (d.state !== e.state || d.value !== e.value) {
        decisions[k] = { state: 'unklar', cands: [...new Set([d.value, e.value, ...(d.cands ?? []), ...(e.cands ?? [])].filter((v) => v !== undefined))], why: 'Lage auf der Seite nicht eindeutig', korr: d.korr ?? [] };
        alt = second.grid;
      }
    }
  }
  return { decisions, cal: { grid: best.grid, s: Math.round(best.s * 1e5) / 1e5, f: best.f, score: Math.round(best.score * 10) / 10, alt }, ink: total };
}

// ================================================================ Tagebuch: Seite als SVG
const SVG_MAX = 400_000;
/**
 * Striche einer Seite als SVG (Breite w, Höhe h in pt). guides: Hilfslinien und Datum der Vorlage (oder null).
 * c: Abbildung {pageW, s}. Reine Zahlen und feste Farben – kein Text aus der Datei landet im SVG.
 */
export function pageSvg(lines, { w, h, c, guides = null, title = '' }) {
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w.toFixed(1)} ${h.toFixed(1)}" width="${Math.round(w * 2)}" height="${Math.round(h * 2)}">`, `<rect width="100%" height="100%" fill="#fff"/>`];
  if (guides) {
    for (const y of guides.lines) parts.push(`<line x1="${guides.M}" y1="${y}" x2="${(w - guides.M).toFixed(1)}" y2="${y}" stroke="#cfcfcf" stroke-width="0.4"/>`);
    if (title) parts.push(`<text x="${guides.M}" y="${(guides.headY + guides.size).toFixed(1)}" font-family="sans-serif" font-size="${guides.size}" font-weight="700" fill="#141414">${esc(title)}</text>`);
  }
  let size = parts.join('').length;
  for (const l of lines) {
    if (isEraser(l.tool) || l.n < 1) continue;
    const hl = isHighlighter(l.tool);
    let avgW = 0;
    for (let i = 0; i < l.n; i++) avgW += l.w[i];
    avgW = l.n ? avgW / l.n : 2;
    const sw = Math.max(0.35, Math.min(hl ? 14 : 6, avgW * c.s * (hl ? 1 : 0.55)));
    const col = /^#[0-9a-f]{6}$/i.test(COLOR_HEX[l.color] ?? '') ? COLOR_HEX[l.color] : '#141414';
    // Punkte ausdünnen: nur wer mindestens 0,6 pt vom letzten entfernt ist
    let d = '', lx = null, ly = null;
    for (let i = 0; i < l.n; i++) {
      const [x, y] = toPt(l.xy[2 * i], l.xy[2 * i + 1], c);
      if (lx !== null && Math.hypot(x - lx, y - ly) < 0.6 && i < l.n - 1) continue;
      d += `${d ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
      lx = x; ly = y;
    }
    if (l.n === 1) d += `l0.1 0`;
    const el = `<path d="${d}" fill="none" stroke="${col}" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"${hl ? ' stroke-opacity="0.35"' : ''}/>`;
    size += el.length;
    if (size > SVG_MAX) break;   // sehr volle Seite: Rest weglassen statt riesiger Bilder
    parts.push(el);
  }
  parts.push('</svg>');
  return parts.join('');
}
function esc(s) { return String(s ?? '').replace(/[<>&"']/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[ch]); }

/** Abbildung für eine Tagebuchseite: Vorlage (PDF) wie Formulare, Notizbuch: Papier des Rasters */
export function diaryMapping(page, { pdfW = null, dev = 'move' } = {}) {
  const grid = gridOf(page.paper) ?? (GRIDS[dev] ? dev : 'rm2');
  const s = 72 / GRIDS[grid].dpi;
  if (pdfW) return { pageW: pdfW, s };
  const [pw, ph] = page.paper ?? GRIDS[grid].paper;
  return { pageW: pw * s, s, w: pw * s, h: ph * s };
}
