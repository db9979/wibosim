// Handelsansichten „Klassisch | Liste | Terminal | Heatmap“: reine Rechnung ohne DOM (Einstellungen je Spieler,
// Spalten, Filter-Chips, Sortieren, Gruppieren, Veränderung über Zeiträume, Terminal-Layout, Farbskala der Heatmap,
// Mini-Kurven). Darstellung: tradeviews.js (Umschalter, Platz für Ticket und Chart), tvlist.js, tvterm.js, tvheat.js.
// Läuft auch im Node-Test (src/tvcore.test.js).

export const MODES = ['classic', 'list', 'terminal', 'heat'];
export const MODE_LABEL = { classic: 'Klassisch', list: 'Liste', terminal: 'Terminal', heat: 'Heatmap' };

// ---------------------------------------------------------------- Liste: Spalten, Chips, Gruppen
/** Spalten der Liste. fixed: immer sichtbar (nicht abwählbar). num: rechtsbündige Zahl. sort: sortierbar. */
export const LIST_COLS = [
  { k: 'sym', l: 'Kürzel', fixed: true, sort: true },
  { k: 'name', l: 'Name', sort: true },
  { k: 'last', l: 'Letzter', num: true, sort: true },
  { k: 'chg', l: 'Änd.', num: true, sort: true, title: 'Veränderung seit dem letzten Schlusskurs' },
  { k: 'bid', l: 'Geld', num: true, sort: true },
  { k: 'ask', l: 'Brief', num: true, sort: true },
  { k: 'spread', l: 'Spread', num: true, sort: true, title: 'Abstand zwischen Brief und Geld in Prozent der Mitte' },
  { k: 'range', l: 'Tagesspanne', num: true, sort: true, title: 'Tagestief bis Tageshoch' },
  { k: 'turnover', l: 'Umsatz', num: true, sort: true, title: 'Umsatz heute in Euro' },
  { k: 'spark', l: 'Heute', title: 'Tagesverlauf' },
  { k: 'pe', l: 'KGV', num: true, sort: true, title: 'Kurs-Gewinn-Verhältnis' },
  { k: 'div', l: 'Div.', num: true, sort: true, title: 'Dividendenrendite (bei ETFs Ausschüttung, bei Anleihen Kupon)' },
  { k: 'rsi', l: 'RSI', num: true, sort: true, title: 'Relative-Stärke-Index über 14 Handelstage: über 70 heiß gelaufen, unter 30 überverkauft' },
  { k: 'pos', l: 'Position', num: true, sort: true, title: 'Stück im gewählten Depot und Gewinn/Verlust seit dem Einstand' },
  { k: 'act', l: 'Handeln', fixed: true },
];
export const COL_KEYS = LIST_COLS.map((c) => c.k);
export const DEFAULT_COLS = [...COL_KEYS];

export const CHIPS = [
  ['all', 'Alle'], ['held', 'Depot'], ['watch', 'Merkliste'], ['stock', 'Aktien'], ['etf', 'ETFs'],
  ['crypto', 'Krypto'], ['lev', 'Hebel'], ['gain', 'Gewinner'], ['loss', 'Verlierer'],
];
export const GROUPS = [['sector', 'Branche'], ['kind', 'Anlageklasse'], ['none', 'aus']];
export const KIND_NAME = { stock: 'Aktien', etf: 'ETFs', bond: 'Anleihen', commodity: 'Rohstoffe', fx: 'Devisen', crypto: 'Krypto' };
const KIND_ORDER = ['stock', 'etf', 'bond', 'commodity', 'fx', 'crypto'];

const kindOf = (t) => t?.kind ?? 'stock';
/** Umsatz in € (Aktien: Tagesumsatz vom Server, sonst Stück × Kurs) */
export const turnoverOf = (t) => (Number.isFinite(t?.turnover) ? t.turnover : (t?.volume ?? 0) * (t?.last ?? 0));
/** Spread in Prozent der Mitte (null ohne beide Seiten) */
export function spreadPct(t) {
  const b = t?.bid, a = t?.ask;
  if (!(b > 0) || !(a > 0) || a < b) return null;
  return ((a - b) / ((a + b) / 2)) * 100;
}

/**
 * Wert einer Spalte für Sortieren und Anzeige.
 * ctx: { pos: Map<sym, {qty, pnl}>, stats: {rows}, sectorName }
 */
export function colValue(t, k, ctx = {}) {
  switch (k) {
    case 'sym': return t.symbol;
    case 'name': return String(t.name ?? '');
    case 'last': return t.last ?? null;
    case 'chg': return Number.isFinite(t.change) ? t.change : null;
    case 'bid': return t.bid ?? null;
    case 'ask': return t.ask ?? null;
    case 'spread': return spreadPct(t);
    case 'range': return Number.isFinite(t.high) && Number.isFinite(t.low) && t.last ? (t.high - t.low) / t.last : null;
    case 'turnover': return turnoverOf(t);
    case 'pe': return Number.isFinite(t.pe) ? t.pe : null;
    case 'div': return Number.isFinite(t.divYield) ? t.divYield : null;
    case 'rsi': { const r = ctx.stats?.rows?.[t.symbol]; return r && Number.isFinite(r[3]) ? r[3] : null; }
    case 'pos': { const p = ctx.pos?.get(t.symbol); return p ? (Number.isFinite(p.pnl) ? p.pnl : 0) : null; }
    default: return null;
  }
}

/**
 * Filter-Chip anwenden. ctx: { watch: Set, held: Set, lev: Set (Werte mit Hebelprodukten) }
 * @param {any[]} list @param {string} chip
 */
export function chipFilter(list, chip, ctx = {}) {
  switch (chip) {
    case 'held': return list.filter((t) => ctx.held?.has(t.symbol));
    case 'watch': return list.filter((t) => ctx.watch?.has(t.symbol));
    case 'stock': return list.filter((t) => kindOf(t) === 'stock');
    case 'etf': return list.filter((t) => kindOf(t) === 'etf');
    case 'crypto': return list.filter((t) => kindOf(t) === 'crypto');
    case 'lev': return list.filter((t) => ctx.lev?.has(t.symbol));
    case 'gain': return list.filter((t) => (t.change ?? 0) > 0).sort((a, b) => b.change - a.change);
    case 'loss': return list.filter((t) => (t.change ?? 0) < 0).sort((a, b) => a.change - b.change);
    default: return list.slice();
  }
}

/** Zahl der Treffer je Chip (für die Beschriftung „Alle 64“) */
export function chipCounts(list, ctx = {}) {
  const out = {};
  for (const [k] of CHIPS) out[k] = chipFilter(list, k, ctx).length;
  return out;
}

/**
 * Sortieren (stabil; ohne Spalte bleibt die Reihenfolge). Fehlende Werte stehen immer unten.
 * @param {any[]} list @param {string|null} key @param {1|-1} dir
 */
export function sortRows(list, key, dir = 1, ctx = {}) {
  if (!key) return list.slice();
  const vals = new Map(list.map((t) => [t, colValue(t, key, ctx)]));
  return list.map((t, i) => [t, i]).sort(([a, i], [b, j]) => {
    const x = vals.get(a), y = vals.get(b);
    const nx = x === null || x === undefined, ny = y === null || y === undefined;
    if (nx || ny) return nx === ny ? i - j : nx ? 1 : -1;
    const c = typeof x === 'string' ? x.localeCompare(y, 'de') : x - y;
    return c ? c * dir : i - j;
  }).map(([t]) => t);
}

/** gewichtete (Börsenwert) bzw. einfache mittlere Veränderung einer Gruppe in Prozent */
export function groupAvg(list) {
  let a = 0, w = 0, s = 0, n = 0;
  for (const t of list) {
    if (!Number.isFinite(t.change)) continue;
    s += t.change; n++;
    if (t.mcap > 0) { a += t.change * t.mcap; w += t.mcap; }
  }
  return w ? a / w : n ? s / n : 0;
}

/**
 * Zeilen gruppieren. mode: 'sector' (Aktien nach Branche, übrige nach Anlageklasse), 'kind' oder 'none'.
 * @returns {{key: string, label: string, avg: number, items: any[]}[]}
 */
export function groupRows(list, mode, ctx = {}) {
  if (mode === 'none') return [{ key: '', label: '', avg: groupAvg(list), items: list }];
  const keyOf = (t) => (mode === 'sector' && kindOf(t) === 'stock' ? `s:${t.sector ?? ''}` : `k:${kindOf(t)}`);
  const by = new Map();
  for (const t of list) { const k = keyOf(t); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
  const label = (k) => (k.startsWith('s:') ? ctx.sectorName?.(k.slice(2)) || 'Aktien' : KIND_NAME[k.slice(2)] ?? k.slice(2));
  const rank = (k) => (k.startsWith('s:') ? -1 : KIND_ORDER.indexOf(k.slice(2)));
  const groups = [...by].map(([key, items]) => ({ key, label: label(key), avg: groupAvg(items), items }));
  // Branchen nach Börsenwert (größte zuerst), dann die Anlageklassen in fester Reihenfolge
  const cap = (g) => g.items.reduce((a, t) => a + (t.mcap ?? 0), 0);
  return groups.sort((a, b) => rank(a.key) - rank(b.key) || cap(b) - cap(a) || a.label.localeCompare(b.label, 'de'));
}

// ---------------------------------------------------------------- Zeiträume (Heute, Woche, Monat, Saison)
export const PERIODS = [['day', 'Heute'], ['week', 'Woche'], ['month', 'Monat'], ['season', 'Saison']];
const PIDX = { week: 0, month: 1, season: 2 };
/** Veränderung in Prozent über einen Zeitraum; Woche/Monat/Saison aus den Bezugskursen der Aktion „mstats“ */
export function periodChange(t, period, stats) {
  if (!t) return null;
  if (period === 'day' || !(period in PIDX)) return Number.isFinite(t.change) ? t.change : null;
  const b = stats?.rows?.[t.symbol]?.[PIDX[period]];
  return b > 0 && t.last > 0 ? (t.last / b - 1) * 100 : null;
}
/** volle Farbe ab dieser Veränderung (je Zeitraum, damit eine Woche nicht nur aus Vollfarben besteht) */
export const PERIOD_MAX = { day: 3, week: 6, month: 10, season: 20 };

// ---------------------------------------------------------------- Heatmap: Farbskala
// Rot – Grau – Grün (Standard) bzw. Orange – Grau – Blau (für Rot-Grün-Schwäche). Dunkles Schema: tiefe Töne mit weißer
// Schrift; helles Schema: hellere Töne, die Schrift wählt textColor nach Kontrast. Die Prozentzahl steht immer in der Kachel.
export const HEAT_RG = {
  dark: { neg: ['#5a2328', '#b3363a'], mid: '#2a3242', pos: ['#14532d', '#16803c'] },
  light: { neg: ['#f6c9c9', '#c22b2b'], mid: '#dde2ea', pos: ['#bfe5cc', '#12803f'] },
};
export const HEAT_BO = {
  dark: { neg: ['#7a420f', '#a8530b'], mid: '#2a3242', pos: ['#1f4a85', '#2f6cc4'] },
  light: { neg: ['#f6d3ad', '#b8530a'], mid: '#dde2ea', pos: ['#bcd3f3', '#1f5bd8'] },
};
const hex2 = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mixHex = (a, b, t) => { const x = hex2(a), y = hex2(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; };

/**
 * Kachelfarbe zur Veränderung (Prozent).
 * @param {number|null} chg @param {{theme?: 'dark'|'light', cb?: boolean, max?: number}} o
 */
export function heatFill(chg, { theme = 'dark', cb = false, max = 3 } = {}) {
  const p = (cb ? HEAT_BO : HEAT_RG)[theme] ?? HEAT_RG.dark;
  if (!Number.isFinite(chg) || Math.abs(chg) < max * 0.02) return p.mid;
  const t = Math.min(1, Math.abs(chg) / max);
  const arm = chg > 0 ? p.pos : p.neg;
  return t <= 0.5 ? mixHex(p.mid, arm[0], t / 0.5) : mixHex(arm[0], arm[1], (t - 0.5) / 0.5);
}
const lum = (hex) => { const [r, g, b] = hex2(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** Kontrastverhältnis nach WCAG */
export const contrastOf = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Schriftfarbe mit dem höheren Kontrast */
export const textColor = (bg) => (contrastOf(bg, '#ffffff') >= contrastOf(bg, '#0f172a') ? '#ffffff' : '#0f172a');

// ---------------------------------------------------------------- Terminal: Felder und Layout
export const PANELS = { watch: 'Merkliste', chart: 'Chart', book: 'Orderbuch', depot: 'Depot', orders: 'Offene Orders · Ausführungen', news: 'Nachrichten live' };
export const PANEL_IDS = Object.keys(PANELS);
/** w: Spaltenbreiten in Prozent, cols: Felder je Spalte von oben nach unten, h: Höhenanteile, hidden: ausgeblendet */
export const DEFAULT_LAYOUT = Object.freeze({
  w: [19, 52, 29],
  cols: [['watch'], ['chart', 'orders'], ['book', 'depot', 'news']],
  h: { watch: 1, chart: 2.6, orders: 1, book: 2.1, depot: 0.9, news: 1 },
  hidden: [],
});
export const MIN_COL = 12;
const copyLayout = (L) => ({ w: [...L.w], cols: L.cols.map((c) => [...c]), h: { ...L.h }, hidden: [...L.hidden] });

/** Gespeichertes Layout prüfen: jedes Feld genau einmal, Breiten gültig (sonst Standard) */
export function cleanLayout(o) {
  const d = copyLayout(DEFAULT_LAYOUT);
  if (!o || typeof o !== 'object' || !Array.isArray(o.cols) || o.cols.length !== 3 || !Array.isArray(o.w) || o.w.length !== 3) return d;
  const seen = new Set();
  const cols = o.cols.map((c) => (Array.isArray(c) ? c : []).filter((id) => PANELS[id] && !seen.has(id) && seen.add(id)));
  for (const id of PANEL_IDS) if (!seen.has(id)) cols[DEFAULT_LAYOUT.cols.findIndex((c) => c.includes(id))].push(id);
  const w = o.w.map((x) => (Number.isFinite(+x) ? Math.max(MIN_COL, +x) : 0));
  const sum = w.reduce((a, b) => a + b, 0);
  const h = { ...d.h };
  for (const id of PANEL_IDS) if (Number.isFinite(+o.h?.[id]) && +o.h[id] > 0.1 && +o.h[id] < 20) h[id] = +o.h[id];
  return {
    w: sum > 0 ? w.map((x) => Math.round((x / sum) * 1000) / 10) : d.w,
    cols, h,
    hidden: [...new Set((Array.isArray(o.hidden) ? o.hidden : []).filter((id) => PANELS[id]))].filter((id, _, a) => a.length < PANEL_IDS.length),
  };
}

/** Feld verschieben: 'up'/'down' innerhalb der Spalte, 'left'/'right' ans Ende der Nachbarspalte */
export function movePanel(L0, id, dir) {
  const L = copyLayout(L0);
  const ci = L.cols.findIndex((c) => c.includes(id));
  if (ci < 0) return L;
  const col = L.cols[ci], i = col.indexOf(id);
  if (dir === 'up' || dir === 'down') {
    // ausgeblendete Felder überspringen
    const vis = col.filter((x) => !L.hidden.includes(x));
    const vi = vis.indexOf(id), vj = vi + (dir === 'up' ? -1 : 1);
    if (vi < 0 || vj < 0 || vj >= vis.length) return L;
    const j = col.indexOf(vis[vj]);
    [col[i], col[j]] = [col[j], col[i]];
    return L;
  }
  const cj = ci + (dir === 'left' ? -1 : 1);
  if (cj < 0 || cj > 2) return L;
  col.splice(i, 1);
  L.cols[cj].push(id);
  return L;
}

/** Feld ein- oder ausblenden (mindestens eines bleibt sichtbar) */
export function togglePanel(L0, id) {
  const L = copyLayout(L0);
  if (L.hidden.includes(id)) L.hidden = L.hidden.filter((x) => x !== id);
  else if (L.hidden.length < PANEL_IDS.length - 1) L.hidden.push(id);
  return L;
}

/** Spaltengrenze i (0: zwischen Spalte 1 und 2, 1: zwischen 2 und 3) um dx Prozentpunkte verschieben */
export function resizeCols(L0, i, dx) {
  const L = copyLayout(L0);
  const a = L.w[i], b = L.w[i + 1];
  const d = Math.max(MIN_COL - a, Math.min(b - MIN_COL, dx));
  L.w[i] = Math.round((a + d) * 10) / 10;
  L.w[i + 1] = Math.round((b - d) * 10) / 10;
  return L;
}

/** Höhenverhältnis zweier übereinanderliegender Felder ändern (f: Anteil des oberen an beiden, 0–1) */
export function resizeRows(L0, upper, lower, f) {
  const L = copyLayout(L0);
  const sum = (L.h[upper] ?? 1) + (L.h[lower] ?? 1);
  const k = Math.max(0.15, Math.min(0.85, f));
  L.h[upper] = Math.round(sum * k * 100) / 100;
  L.h[lower] = Math.round(sum * (1 - k) * 100) / 100;
  return L;
}

// ---------------------------------------------------------------- Einstellungen je Spieler
export const DEFAULT_PREFS = Object.freeze({
  mode: 'classic',
  list: { chip: 'all', group: 'sector', sort: null, dir: 1, cols: DEFAULT_COLS, dense: true },
  term: DEFAULT_LAYOUT,
  heat: { size: 'mcap', period: 'day', cb: false },
});
const pick = (v, allowed, d) => (allowed.includes(v) ? v : d);

/** Gespeicherte Einstellungen prüfen (localStorage kann alles enthalten) */
export function cleanPrefs(o) {
  const x = o && typeof o === 'object' ? o : {};
  const l = x.list && typeof x.list === 'object' ? x.list : {};
  const h = x.heat && typeof x.heat === 'object' ? x.heat : {};
  const cols = Array.isArray(l.cols) ? COL_KEYS.filter((k) => l.cols.includes(k) || LIST_COLS.find((c) => c.k === k).fixed) : [...DEFAULT_COLS];
  return {
    mode: pick(x.mode, MODES, 'classic'),
    list: {
      chip: pick(l.chip, CHIPS.map(([k]) => k), 'all'),
      group: pick(l.group, GROUPS.map(([k]) => k), 'sector'),
      sort: l.sort === null || l.sort === undefined ? null : pick(l.sort, LIST_COLS.filter((c) => c.sort).map((c) => c.k), null),
      dir: l.dir === -1 ? -1 : 1,
      cols,
      dense: l.dense !== false,
    },
    term: cleanLayout(x.term),
    heat: { size: pick(h.size, ['mcap', 'turnover', 'pos'], 'mcap'), period: pick(h.period, PERIODS.map(([k]) => k), 'day'), cb: h.cb === true },
  };
}

const PREFS_KEY = 'tvPrefs';
const MAX_USERS = 6;
/** Einstellungen eines Spielers lesen (uid: Spieler-ID, ohne Anmeldung „gast“). st: {get, set} wie util.store */
export function readPrefs(st, uid) {
  const all = st.get(PREFS_KEY, {}) ?? {};
  return cleanPrefs(all && typeof all === 'object' ? all[uid || 'gast'] : null);
}
/** Einstellungen eines Spielers speichern; höchstens MAX_USERS Spieler je Browser (älteste fallen weg) */
export function writePrefs(st, uid, prefs) {
  const all0 = st.get(PREFS_KEY, {});
  const all = all0 && typeof all0 === 'object' && !Array.isArray(all0) ? { ...all0 } : {};
  const k = uid || 'gast';
  delete all[k];
  all[k] = cleanPrefs(prefs);
  const keys = Object.keys(all);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_USERS))) delete all[old];
  st.set(PREFS_KEY, all);
  return all[k];
}

// ---------------------------------------------------------------- Mini-Kurve
/**
 * SVG-Pfad einer Mini-Kurve.
 * @param {number[]} pts @param {number} w @param {number} h @param {number} pad
 */
export function sparkD(pts, w = 100, h = 24, pad = 2) {
  const v = (pts ?? []).filter(Number.isFinite);
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  return v.map((x, i) => `${i ? 'L' : 'M'}${((i / (v.length - 1)) * w).toFixed(1)} ${(pad + (1 - (x - lo) / span) * (h - 2 * pad)).toFixed(1)}`).join('');
}

/** Tagesverlauf eines Werts: Punkte aus „mstats“ (Basispunkte) mit dem laufenden Kurs als letztem Punkt */
export function livePts(t, stats) {
  const sp = stats?.sp?.[t?.symbol];
  const live = t?.prevClose > 0 && t?.last > 0 ? Math.round((t.last / t.prevClose - 1) * 1e4) : null;
  if (!sp?.length) return live === null ? [] : [0, live];
  return live === null ? sp : [...sp.slice(0, -1), live];
}
