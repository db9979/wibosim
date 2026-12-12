// Depot gegen WIBO-10: beide Reihen als Rendite seit Saisonstart (gemeinsame Achse in %), dazu die eigenen Käufe (Dreieck
// nach oben) und Verkäufe (Dreieck nach unten) auf der Depotlinie. Reine Rechnung + SVG-Text; kein DOM.

const TRADE_KINDS = new Set(['trade', 'auction', 'evening', 'ipo']);

/**
 * Verlauf aus dem Saisonrückblick (series: {d, e, i, t?}) in Prozent seit dem Start.
 * @returns {{d: number, t: number|null, dep: number, idx: number|null, e: number, i: number|null, now?: boolean}[]}
 */
export function perfPoints(series) {
  const s = (series ?? []).filter((x) => Number.isFinite(x?.e) && x.e > 0);
  if (!s.length) return [];
  const e0 = s[0].e, i0 = s.find((x) => x.i > 0)?.i ?? null;
  return s.map((x) => ({ d: x.d, t: Number.isFinite(x.t) ? x.t : null, e: x.e, i: x.i ?? null, dep: (x.e / e0 - 1) * 100, idx: i0 && x.i > 0 ? (x.i / i0 - 1) * 100 : null, ...(x.now ? { now: true } : {}) }));
}

/**
 * Eigene Ausführungen (Journal) den Punkten zuordnen: ein Trade gehört zum ersten Handelsschluss danach (oder zum
 * aktuellen Stand). Je Punkt und Seite ein Marker mit bis zu 4 Einzelheiten.
 * @param {{ts: number, side: string, symbol: string, qty: number, price: number, kind?: string, account?: string}[]} rows
 * @param {{t: number|null, now?: boolean}[]} pts
 * @returns {{i: number, side: 'buy'|'sell', n: number, trades: {ts: number, symbol: string, qty: number, price: number}[]}[]}
 */
export function perfMarks(rows, pts) {
  const known = pts.map((p, i) => [p.t, i]).filter(([t]) => Number.isFinite(t));
  if (!known.length) return [];
  const first = known[0][0];
  const map = new Map();
  for (const r of rows ?? []) {
    if (!r || !TRADE_KINDS.has(r.kind ?? 'trade') || (r.side !== 'buy' && r.side !== 'sell') || !(r.qty > 0)) continue;
    if (/^(b|f):/.test(String(r.account ?? ''))) continue;   // nur das Hauptdepot
    if (!Number.isFinite(r.ts)) continue;
    // vor dem ersten bekannten Schluss: nur, wenn davor kein Punkt ohne Zeit liegt (sonst wäre der Tag unbekannt)
    if (r.ts <= first && known[0][1] > 1) continue;
    const hit = known.find(([t]) => t >= r.ts);
    const i = hit ? hit[1] : pts.at(-1)?.now ? pts.length - 1 : null;
    if (i === null) continue;
    const key = `${i}|${r.side}`;
    if (!map.has(key)) map.set(key, { i, side: r.side, n: 0, trades: [] });
    const m = map.get(key);
    m.n++;
    if (m.trades.length < 4) m.trades.push({ ts: r.ts, symbol: r.symbol, qty: r.qty, price: r.price });
  }
  return [...map.values()].sort((a, b) => a.i - b.i || (a.side === 'buy' ? -1 : 1));
}

/** gerundete Schritte für die Achse */
export function niceTicks(lo, hi, n = 4) {
  const span = Math.max(hi - lo, 1e-9);
  const raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? 10 * mag;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
}

const f = (x) => (Math.round(x * 10) / 10).toString();
const escA = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pc = (v) => `${v > 0.05 ? '+' : v < -0.05 ? '−' : '±'}${Math.abs(v).toFixed(Math.abs(v) >= 10 ? 0 : 1).replace('.', ',')} %`;

/**
 * SVG des Vergleichs. Gibt neben dem SVG die Geometrie zurück (für Fadenkreuz/Hinweise im Browser).
 * @param {ReturnType<typeof perfPoints>} pts @param {ReturnType<typeof perfMarks>} marks
 * @param {{w?: number, h?: number, idxName?: string, tip?: (m: any) => string}} o
 */
export function perfSvg(pts, marks, { w = 600, h = 190, idxName = 'WIBO-10', tip = null } = {}) {
  if (pts.length < 2) return { svg: '', xs: [] };
  const L = 40, Rr = 8, T = 10, B = 18;
  const vals = pts.flatMap((p) => [p.dep, p.idx]).filter(Number.isFinite);
  let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const pad = Math.max((hi - lo) * 0.1, 0.5);
  lo -= pad; hi += pad;
  const X = (i) => L + (i / (pts.length - 1)) * (w - L - Rr);
  const Y = (v) => T + (1 - (v - lo) / (hi - lo)) * (h - T - B);
  const ticks = niceTicks(lo, hi, h < 160 ? 3 : 4);
  const grid = ticks.map((v) => `<line class="vz-grid${v === 0 ? ' vz-zero' : ''}" x1="${L}" x2="${w - Rr}" y1="${f(Y(v))}" y2="${f(Y(v))}"/><text class="vz-ax" x="${L - 5}" y="${f(Y(v) + 3.5)}">${escA(pc(v))}</text>`).join('');
  const line = (k) => pts.map((p, i) => (Number.isFinite(p[k]) ? `${f(X(i))},${f(Y(p[k]))}` : null)).filter(Boolean).join(' ');
  const ip = line('idx');
  // Verlaufsfläche unter der Depotlinie bis zur Nulllinie (Farbe nach Vorzeichen des Endstands)
  const dp = pts.map((p, i) => `${f(X(i))},${f(Y(p.dep))}`);
  const gid = `vzg${w}x${h}`;
  const z = f(Y(0));
  const area = `<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="0" y1="${f(T)}" x2="0" y2="${f(h - B)}"><stop offset="0" class="vz-ga0"/><stop offset="${Math.max(0, Math.min(1, (Y(0) - T) / (h - T - B))).toFixed(3)}" class="vz-ga1"/><stop offset="1" class="vz-ga2"/></linearGradient></defs><path class="vz-area" style="fill:url(#${gid})" d="M${f(X(0))},${z} L${dp.join(' L')} L${f(X(pts.length - 1))},${z}Z"/>`;
  const mk = marks.map((m) => {
    const p = pts[m.i];
    const x = X(m.i), y = Y(p.dep), s = 6.5;
    const buy = m.side === 'buy';
    // Kauf: Dreieck unter der Linie, Spitze nach oben; Verkauf: über der Linie, Spitze nach unten
    const d = buy ? `M${f(x)} ${f(y + 3)}l${s} ${s * 1.5}h${-2 * s}z` : `M${f(x)} ${f(y - 3)}l${s} ${-s * 1.5}h${-2 * s}z`;
    const label = tip ? tip(m) : `${buy ? 'Kauf' : 'Verkauf'} (${m.n})`;
    return `<g class="vz-mk vz-mk-${m.side}" tabindex="0" role="img" aria-label="${escA(label)}" data-tip="${escA(label)}"><rect class="vz-hit" x="${f(x - 16)}" y="${f(buy ? y : y - 32)}" width="32" height="32"/><path d="${d}"/></g>`;
  }).join('');
  const last = pts.at(-1);
  const svg = `<svg class="vz-perf-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${escA(`Depot ${pc(last.dep)} gegen ${idxName} ${Number.isFinite(last.idx) ? pc(last.idx) : '–'} seit Saisonstart, ${marks.filter((m) => m.side === 'buy').reduce((a, m) => a + m.n, 0)} Käufe und ${marks.filter((m) => m.side === 'sell').reduce((a, m) => a + m.n, 0)} Verkäufe markiert`)}" focusable="false">
    ${grid}
    ${area}
    ${ip ? `<polyline class="vz-l-idx" points="${ip}"/>` : ''}
    <polyline class="vz-l-dep" points="${line('dep')}"/>
    <circle class="vz-end" cx="${f(X(pts.length - 1))}" cy="${f(Y(last.dep))}" r="3.5"/>
    <line class="vz-cross" x1="0" x2="0" y1="${T}" y2="${h - B}" visibility="hidden"/>
    ${mk}
  </svg>`;
  return { svg, xs: pts.map((_, i) => X(i)), L, R: w - Rr };
}
