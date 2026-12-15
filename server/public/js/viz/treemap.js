// Marktkarte (Treemap): reine Rechnung ohne DOM – Squarified-Layout (Bruls, Huizing, van Wijk), Gruppierung nach
// Branche, kleine Kacheln in „Weitere“ und die Farbskala für die Tagesveränderung (Blau = Plus, Grau = 0, Orange = Minus;
// für Rot-Grün-Schwäche unterscheidbar, die Prozentzahl steht zusätzlich in der Kachel).

/**
 * Rechteck in Kacheln mit möglichst quadratischem Seitenverhältnis teilen. Fläche ∝ Wert.
 * @param {number[]} values Werte ≥ 0 (beliebige Reihenfolge)
 * @param {{x: number, y: number, w: number, h: number}} r
 * @returns {{x: number, y: number, w: number, h: number}[]} Rechtecke in der Reihenfolge der Eingabe
 */
export function squarify(values, r) {
  const out = values.map(() => ({ x: r.x, y: r.y, w: 0, h: 0 }));
  const items = values.map((v, i) => ({ v: Math.max(0, Number(v) || 0), i })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v || a.i - b.i);
  const total = items.reduce((s, x) => s + x.v, 0);
  if (!items.length || !(r.w > 0) || !(r.h > 0) || !(total > 0)) return out;
  const scale = (r.w * r.h) / total;
  const areas = items.map((x) => x.v * scale);
  let { x, y, w, h } = r;
  const worst = (row, side) => {
    const s = row.reduce((a, b) => a + b, 0);
    if (!s) return Infinity;
    const mx = Math.max(...row), mn = Math.min(...row);
    return Math.max((side * side * mx) / (s * s), (s * s) / (side * side * mn));
  };
  let i = 0;
  while (i < items.length) {
    const side = Math.min(w, h);
    const row = [areas[i]];
    let j = i + 1;
    while (j < items.length && worst([...row, areas[j]], side) <= worst(row, side)) { row.push(areas[j]); j++; }
    const s = row.reduce((a, b) => a + b, 0);
    if (w >= h) {
      // Spalte links
      const cw = j >= items.length ? w : s / h;
      let yy = y;
      row.forEach((a, k) => { const hh = k === row.length - 1 ? y + h - yy : a / cw; out[items[i + k].i] = { x, y: yy, w: cw, h: hh }; yy += hh; });
      x += cw; w -= cw;
    } else {
      // Zeile oben
      const rh = j >= items.length ? h : s / w;
      let xx = x;
      row.forEach((a, k) => { const ww = k === row.length - 1 ? x + w - xx : a / rh; out[items[i + k].i] = { x: xx, y, w: ww, h: rh }; xx += ww; });
      y += rh; h -= rh;
    }
    i = j;
  }
  return out;
}

export const MORE = '_more';

/**
 * Marktkarte: Branchen als Blöcke (Fläche = Börsenwert der Branche), darin je Aktie eine Kachel. Aktien, deren Kachel
 * kleiner als minW × minH würde, wandern in den Block „Weitere“ (eine Sammelkachel mit gedeckelter, nicht maßstäblicher
 * Fläche: antippbar, aber höchstens 16 % der Karte).
 * @param {{sym: string, sector: string, v: number}[]} stocks v = Börsenwert
 * @param {{w: number, h: number, minW?: number, minH?: number, gap?: number, head?: number, hard?: number}} opt head: Höhe der Branchenzeile, hard: Mindestkante
 * @returns {{groups: {key: string, v: number, x: number, y: number, w: number, h: number, head: boolean, tiles: {sym: string, x: number, y: number, w: number, h: number}[]}[], more: string[]}}
 */
export function heatLayout(stocks, opt = {}) {
  // hard: keine Kachel schmaler/niedriger als hard px (Tippziel) – zu dünne wandern ebenfalls nach „Weitere“
  const { hard = 0 } = opt;
  const out = new Set();
  let L = null;
  for (let it = 0; it < 6; it++) {
    L = layoutOnce(stocks, opt, out);
    const thin = hard ? L.groups.flatMap((g) => g.tiles).filter((t) => t.w < hard || t.h < hard) : [];
    if (!thin.length) break;
    for (const t of thin) out.add(t.sym);
  }
  return L;
}

function layoutOnce(stocks, { w, h, minW = 44, minH = 32, gap = 2, head = 16 } = {}, forced = new Set()) {
  const list = stocks.filter((s) => s && s.v > 0 && s.sym);
  const minA = minW * minH * 1.25;   // Squarify erreicht nicht immer 1:1 – etwas Reserve
  // „Weitere“ bekommt eine feste, gedeckelte Fläche (nicht maßstäblich: höchstens 16 %, mindestens antippbar) – sonst
  // fräße die Summe vieler kleiner Werte die Karte und für die großen bliebe weniger Platz
  const A = w * h, maxMore = A * 0.16, needMore = minA * 1.8;
  const sum = (arr) => arr.reduce((a, s) => a + s.v, 0);
  let keep = list.filter((s) => !forced.has(s.sym)), more = list.filter((s) => forced.has(s.sym));
  const areaMore = () => (more.length ? Math.min(maxMore, Math.max(needMore, (sum(more) / (sum(list) || 1)) * A)) : 0);
  for (let it = 0; it < 12; it++) {
    const k = (A - areaMore()) / (sum(keep) || 1);
    const nk = keep.filter((s) => s.v * k >= minA);
    if (nk.length === keep.length) break;
    more = [...more, ...keep.filter((s) => s.v * k < minA)];
    keep = nk;
  }
  if (more.length === 1 && keep.length && !forced.size) { keep = list; more = []; }   // eine einzelne „Weitere“-Kachel bringt nichts
  const by = new Map();
  for (const s of keep) { if (!by.has(s.sector)) by.set(s.sector, []); by.get(s.sector).push(s); }
  const groups = [...by].map(([key, arr]) => ({ key, v: arr.reduce((a, s) => a + s.v, 0), items: arr.sort((a, b) => b.v - a.v || a.sym.localeCompare(b.sym)) }));
  if (more.length) {
    const aM = areaMore();
    const k = keep.length ? (A - aM) / sum(keep) : 1;
    groups.push({ key: MORE, v: keep.length ? aM / k : 1, items: [] });
  }
  groups.sort((a, b) => (a.key === MORE) - (b.key === MORE) || b.v - a.v || a.key.localeCompare(b.key));
  // „Weitere“ als Streifen über die ganze Breite unten, die Branchen darüber
  const mg = groups.find((g) => g.key === MORE);
  const hM = mg ? Math.min(h * 0.4, Math.max(minH + 6, areaMore() / w)) : 0;
  const top = groups.filter((g) => g !== mg);
  const tr0 = squarify(top.map((g) => g.v), { x: 0, y: 0, w, h: h - hM });
  const rects = groups.map((g) => (g === mg ? { x: 0, y: h - hM, w, h: hM } : tr0[top.indexOf(g)]));
  const half = gap / 2;
  return {
    more: more.sort((a, b) => b.v - a.v).map((s) => s.sym),
    groups: groups.map((g, i) => {
      const r = rects[i];
      const withHead = g.key !== MORE && r.h >= head + minH * 1.4 && r.w >= 64;
      const inner = { x: r.x + half, y: r.y + half + (withHead ? head : 0), w: Math.max(0, r.w - gap), h: Math.max(0, r.h - gap - (withHead ? head : 0)) };
      const tr = g.key === MORE ? [] : squarify(g.items.map((s) => s.v), inner);
      return {
        key: g.key, v: g.v, x: r.x, y: r.y, w: r.w, h: r.h, head: withHead,
        tiles: g.items.map((s, k) => ({ sym: s.sym, x: tr[k].x + half, y: tr[k].y + half, w: Math.max(0, tr[k].w - gap), h: Math.max(0, tr[k].h - gap) })),
      };
    }),
  };
}

// ---------------------------------------------------------------- Farbskala
// Blau (Plus) – Grau (0) – Orange (Minus); je Thema eigene Stufen, geprüft gegen die Kartenfläche. Ab ±3 % volle Farbe.
export const HEAT = {
  dark: { neg: ['#8a4a12', '#e07a1f'], mid: '#3a4253', pos: ['#24508f', '#4a8fe8'] },
  light: { neg: ['#f3c493', '#c2560a'], mid: '#d5dae2', pos: ['#a9c7ee', '#1f5bd8'] },
};
export const HEAT_MAX = 3;

const hex2 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => { const x = hex2(a), y = hex2(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };

/**
 * Kachelfarbe zur Tagesveränderung in Prozent.
 * @param {number} chg @param {'dark'|'light'} theme
 */
export function heatColor(chg, theme = 'dark') {
  const p = HEAT[theme] ?? HEAT.dark;
  if (!Number.isFinite(chg) || Math.abs(chg) < 0.05) return p.mid;
  const t = Math.min(1, Math.abs(chg) / HEAT_MAX);
  const arm = chg > 0 ? p.pos : p.neg;
  // erste Hälfte: Grau → mittlere Stufe, zweite Hälfte: → volle Stufe
  return t <= 0.5 ? mix(p.mid, arm[0], t / 0.5) : mix(arm[0], arm[1], (t - 0.5) / 0.5);
}

/** relative Leuchtdichte (WCAG) */
export function luminance(hex) {
  const [r, g, b] = hex2(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Schriftfarbe auf einer Kachel: die mit dem höheren Kontrast */
export const textOn = (bg) => (contrast(bg, '#ffffff') >= contrast(bg, '#111827') ? '#ffffff' : '#111827');

/**
 * Heatmap der Handelsansicht: Gruppen (Branchen) als Blöcke, darin je Wert eine Kachel – beides squarified, Fläche ∝ Wert.
 * Anders als heatLayout ohne Sammelblock „Weitere“: jede Kachel bleibt maßstäblich (sehr kleine bekommen nur keine Schrift).
 * @param {{key: string, group: string, v: number}[]} items v ≥ 0 (0 = weggelassen)
 * @param {{w: number, h: number, gap?: number, head?: number, minHeadH?: number}} opt head: Höhe der Gruppenzeile
 * @returns {{groups: {key: string, v: number, x: number, y: number, w: number, h: number, head: boolean, tiles: {key: string, v: number, x: number, y: number, w: number, h: number}[]}[]}}
 */
export function groupedTreemap(items, { w, h, gap = 2, head = 18, minHeadH = 54 } = {}) {
  const by = new Map();
  for (const it of items) {
    if (!it || !(it.v > 0) || !it.key) continue;
    if (!by.has(it.group)) by.set(it.group, []);
    by.get(it.group).push(it);
  }
  const groups = [...by].map(([key, arr]) => ({ key, v: arr.reduce((a, x) => a + x.v, 0), items: arr.sort((a, b) => b.v - a.v || a.key.localeCompare(b.key)) }))
    .sort((a, b) => b.v - a.v || a.key.localeCompare(b.key));
  const rects = squarify(groups.map((g) => g.v), { x: 0, y: 0, w, h });
  const half = gap / 2;
  return {
    groups: groups.map((g, i) => {
      const r = rects[i];
      const withHead = r.h >= minHeadH && r.w >= 60;
      const inner = { x: r.x + half, y: r.y + half + (withHead ? head : 0), w: Math.max(0, r.w - gap), h: Math.max(0, r.h - gap - (withHead ? head : 0)) };
      const tr = squarify(g.items.map((x) => x.v), inner);
      return {
        key: g.key, v: g.v, x: r.x, y: r.y, w: r.w, h: r.h, head: withHead,
        tiles: g.items.map((x, k) => ({ key: x.key, v: x.v, x: tr[k].x + half, y: tr[k].y + half, w: Math.max(0, tr[k].w - gap), h: Math.max(0, tr[k].h - gap) })),
      };
    }),
  };
}
