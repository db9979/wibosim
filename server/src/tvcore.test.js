// Handelsansichten Liste, Terminal, Heatmap (public/js/tvcore.js, viz/treemap.js): Treemap-Layout, Filter, Sortieren,
// Gruppieren, Zeiträume, Farbskala, Terminal-Layout und Einstellungen je Spieler – ohne Browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  chipFilter, chipCounts, sortRows, groupRows, groupAvg, colValue, spreadPct, turnoverOf, periodChange, heatFill, textColor, contrastOf,
  cleanLayout, movePanel, togglePanel, resizeCols, resizeRows, DEFAULT_LAYOUT, PANEL_IDS, MIN_COL,
  cleanPrefs, readPrefs, writePrefs, DEFAULT_COLS, sparkD, livePts, LIST_COLS, CHIPS,
} from '../public/js/tvcore.js';
import { groupedTreemap } from '../public/js/viz/treemap.js';

const T = [
  { symbol: 'AAA', name: 'Alpha Werke', kind: 'stock', sector: 'tech', last: 100, prevClose: 98, change: 2.04, bid: 99.9, ask: 100.1, mcap: 5e9, turnover: 2e6, pe: 18, divYield: 0.02, high: 101, low: 97 },
  { symbol: 'BBB', name: 'Beta Bank', kind: 'stock', sector: 'banks', last: 20, prevClose: 21, change: -4.76, bid: 19.98, ask: 20.02, mcap: 1e9, turnover: 5e5, pe: null, divYield: 0.05 },
  { symbol: 'CCC', name: 'Cäsar Chips', kind: 'stock', sector: 'tech', last: 50, prevClose: 50, change: 0, bid: null, ask: 50.2, mcap: 2e9, turnover: 1e6, pe: 30, divYield: 0 },
  { symbol: 'ETF1', name: 'Indexfonds', kind: 'etf', sector: 'etf', last: 10, change: 0.5, volume: 1000, mcap: null },
  { symbol: 'WIBC', name: 'WiboCoin', kind: 'crypto', sector: 'crypto', last: 3000, change: -1, volume: 10, mcap: null },
];
const syms = (l) => l.map((t) => t.symbol);

test('Chips: Depot, Merkliste, Anlageklassen, Hebel, Gewinner/Verlierer (sortiert) und Zähler', () => {
  const ctx = { held: new Set(['BBB']), watch: new Set(['AAA', 'WIBC']), lev: new Set(['AAA']) };
  assert.deepEqual(syms(chipFilter(T, 'all', ctx)), ['AAA', 'BBB', 'CCC', 'ETF1', 'WIBC']);
  assert.deepEqual(syms(chipFilter(T, 'held', ctx)), ['BBB']);
  assert.deepEqual(syms(chipFilter(T, 'watch', ctx)), ['AAA', 'WIBC']);
  assert.deepEqual(syms(chipFilter(T, 'stock', ctx)), ['AAA', 'BBB', 'CCC']);
  assert.deepEqual(syms(chipFilter(T, 'etf', ctx)), ['ETF1']);
  assert.deepEqual(syms(chipFilter(T, 'crypto', ctx)), ['WIBC']);
  assert.deepEqual(syms(chipFilter(T, 'lev', ctx)), ['AAA']);
  assert.deepEqual(syms(chipFilter(T, 'gain', ctx)), ['AAA', 'ETF1']);
  assert.deepEqual(syms(chipFilter(T, 'loss', ctx)), ['BBB', 'WIBC']);
  const n = chipCounts(T, ctx);
  assert.equal(n.all, 5); assert.equal(n.held, 1); assert.equal(n.loss, 2);
  assert.deepEqual(Object.keys(n), CHIPS.map(([k]) => k));
});

test('Sortieren: Zahlen und Text (deutsch), stabil, fehlende Werte immer unten', () => {
  assert.deepEqual(syms(sortRows(T, 'chg', -1)), ['AAA', 'ETF1', 'CCC', 'WIBC', 'BBB']);
  assert.deepEqual(syms(sortRows(T, 'chg', 1)), ['BBB', 'WIBC', 'CCC', 'ETF1', 'AAA']);
  assert.deepEqual(syms(sortRows(T, 'pe', 1)), ['AAA', 'CCC', 'BBB', 'ETF1', 'WIBC']);
  assert.deepEqual(syms(sortRows(T, 'pe', -1)), ['CCC', 'AAA', 'BBB', 'ETF1', 'WIBC']);
  assert.deepEqual(syms(sortRows(T, 'name', 1)), ['AAA', 'BBB', 'CCC', 'ETF1', 'WIBC']);
  assert.deepEqual(syms(sortRows(T, null)), syms(T));
  // Umsatz: Aktien vom Server, sonst Stück × Kurs
  assert.equal(turnoverOf(T[3]), 10_000);
  assert.deepEqual(syms(sortRows(T, 'turnover', -1)).slice(0, 2), ['AAA', 'CCC']);
  // Spread in Prozent der Mitte; ohne Geld kein Spread
  assert.ok(Math.abs(spreadPct(T[0]) - 0.2) < 1e-9);
  assert.equal(spreadPct(T[2]), null);
  // Position und RSI aus dem Zusammenhang
  const ctx = { pos: new Map([['BBB', { qty: 10, pnl: -12 }]]), stats: { rows: { AAA: [1, 1, 1, 71.5] } } };
  assert.equal(colValue(T[1], 'pos', ctx), -12);
  assert.equal(colValue(T[0], 'pos', ctx), null);
  assert.equal(colValue(T[0], 'rsi', ctx), 71.5);
  assert.deepEqual(syms(sortRows(T, 'pos', 1, ctx)).slice(0, 1), ['BBB']);
});

test('Gruppieren: Aktien nach Branche (größte zuerst) mit Durchschnitt, übrige nach Anlageklasse; aus = eine Gruppe', () => {
  const g = groupRows(T, 'sector', { sectorName: (k) => ({ tech: 'Technologie', banks: 'Banken' })[k] });
  assert.deepEqual(g.map((x) => x.label), ['Technologie', 'Banken', 'ETFs', 'Krypto']);
  assert.deepEqual(syms(g[0].items), ['AAA', 'CCC']);
  // börsenwertgewichtet: (2,04 · 5 + 0 · 2) / 7
  assert.ok(Math.abs(g[0].avg - (2.04 * 5) / 7) < 1e-9);
  assert.ok(Math.abs(groupAvg([T[3], T[4]]) - (-0.25)) < 1e-9);
  assert.deepEqual(groupRows(T, 'kind').map((x) => x.label), ['Aktien', 'ETFs', 'Krypto']);
  const none = groupRows(T, 'none');
  assert.equal(none.length, 1);
  assert.equal(none[0].items.length, 5);
});

test('Zeiträume: Heute aus dem Ticker, Woche/Monat/Saison aus den Bezugskursen', () => {
  const stats = { rows: { AAA: [80, 125, null, 50] } };
  assert.equal(periodChange(T[0], 'day', stats), 2.04);
  assert.ok(Math.abs(periodChange(T[0], 'week', stats) - 25) < 1e-9);
  assert.ok(Math.abs(periodChange(T[0], 'month', stats) - -20) < 1e-9);
  assert.equal(periodChange(T[0], 'season', stats), null);
  assert.equal(periodChange(T[1], 'week', stats), null);
});

test('Farbskala: Grau bei 0, Richtung erkennbar, Schrift mit Kontrast ≥ 4,5 in beiden Schemata und beiden Paletten', () => {
  for (const theme of ['dark', 'light']) for (const cb of [false, true]) {
    const mid = heatFill(0, { theme, cb });
    assert.equal(heatFill(null, { theme, cb }), mid);
    assert.notEqual(heatFill(2, { theme, cb }), heatFill(-2, { theme, cb }));
    for (const v of [-9, -3, -1.5, -0.4, 0, 0.4, 1.5, 3, 9]) {
      const bg = heatFill(v, { theme, cb, max: 3 });
      assert.ok(contrastOf(bg, textColor(bg)) >= 4.5, `${theme}/${cb ? 'blau-orange' : 'rot-grün'} ${v}: ${bg}`);
    }
    // über dem Maximum bleibt die Farbe gleich
    assert.equal(heatFill(5, { theme, cb, max: 3 }), heatFill(50, { theme, cb, max: 3 }));
  }
  assert.notEqual(heatFill(2, { cb: false }), heatFill(2, { cb: true }));
});

const inside = (r, R, eps = 1e-6) => r.x >= R.x - eps && r.y >= R.y - eps && r.x + r.w <= R.x + R.w + eps && r.y + r.h <= R.y + R.h + eps;
const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

test('Heatmap-Treemap: Gruppen proportional und im Rahmen, Kacheln im Block, ohne Überlappung, gutes Seitenverhältnis', () => {
  const secs = ['tech', 'banks', 'energy', 'pharma', 'auto', 'telco'];
  const items = Array.from({ length: 60 }, (_, i) => ({ key: `S${i}`, group: secs[i % secs.length], v: 1e9 / (1 + i) ** 1.3 }));
  items.push({ key: 'NULL', group: 'tech', v: 0 });
  const W = 1200, H = 700;
  const L = groupedTreemap(items, { w: W, h: H, gap: 2, head: 18 });
  const tot = items.reduce((a, x) => a + x.v, 0);
  assert.equal(L.groups.length, secs.length);
  assert.ok(L.groups.every((g, i, a) => i === 0 || a[i - 1].v >= g.v), 'größte Gruppe zuerst');
  const tiles = L.groups.flatMap((g) => g.tiles);
  assert.equal(tiles.length, 60, 'Werte ohne Größe fehlen, alle anderen da');
  for (const g of L.groups) {
    assert.ok(inside(g, { x: 0, y: 0, w: W, h: H }), `Gruppe ${g.key} im Rahmen`);
    assert.ok(Math.abs((g.w * g.h) / (W * H) - g.v / tot) < 1e-6, `Gruppe ${g.key} proportional`);
    for (const t of g.tiles) assert.ok(inside(t, g), `${t.key} im Block ${g.key}`);
    // innerhalb des Blocks proportional (nach Abzug der Fugen nur näherungsweise)
    const big = g.tiles[0], small = g.tiles[g.tiles.length - 1];
    assert.ok(big.w * big.h >= small.w * small.h, `${g.key}: größter Wert hat die größte Kachel`);
  }
  for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) assert.ok(overlap(tiles[i], tiles[j]) < 1e-6, `${tiles[i].key}/${tiles[j].key}`);
  // Squarified: die großen Kacheln sind nicht extrem lang gezogen
  const ratios = tiles.filter((t) => t.w * t.h > (W * H) / 120).map((t) => Math.max(t.w / t.h, t.h / t.w));
  assert.ok(Math.max(...ratios) < 4.5, `Seitenverhältnis ${Math.max(...ratios).toFixed(2)}`);
  // Gruppenzeile nur in ausreichend großen Blöcken; Kacheln beginnen darunter
  for (const g of L.groups.filter((x) => x.head)) assert.ok(g.tiles.every((t) => t.y >= g.y + 18), g.key);
  assert.deepEqual(groupedTreemap([], { w: 10, h: 10 }).groups, []);
});

test('Terminal-Layout: Standard gültig, jedes Feld genau einmal, Verschieben, Ausblenden, Größen mit Grenzen', () => {
  const d = cleanLayout(null);
  assert.deepEqual(d, cleanLayout(DEFAULT_LAYOUT));
  assert.deepEqual(d.cols.flat().sort(), [...PANEL_IDS].sort());
  // kaputte Daten: doppelte und unbekannte Felder fallen weg, fehlende kommen in ihre Standardspalte
  const bad = cleanLayout({ w: [1, 1, 1], cols: [['watch', 'watch', 'xx'], ['chart'], []], h: { chart: 'x' }, hidden: ['news', 'nix'] });
  assert.deepEqual(bad.cols.flat().sort(), [...PANEL_IDS].sort());
  assert.deepEqual(bad.hidden, ['news']);
  assert.ok(Math.abs(bad.w.reduce((a, b) => a + b, 0) - 100) < 0.5);
  assert.equal(bad.h.chart, DEFAULT_LAYOUT.h.chart);
  // verschieben
  let L = movePanel(d, 'orders', 'up');
  assert.deepEqual(L.cols[1], ['orders', 'chart']);
  assert.deepEqual(movePanel(L, 'orders', 'up').cols[1], ['orders', 'chart'], 'oben bleibt oben');
  L = movePanel(d, 'watch', 'right');
  assert.deepEqual(L.cols[0], []);
  assert.deepEqual(L.cols[1], ['chart', 'orders', 'watch']);
  assert.deepEqual(movePanel(d, 'watch', 'left'), cleanLayout(d), 'links außen bleibt');
  assert.deepEqual(d.cols[1], ['chart', 'orders'], 'Original unverändert');
  // ausblenden: mindestens eines bleibt
  let H = d;
  for (const id of PANEL_IDS) H = togglePanel(H, id);
  assert.equal(H.hidden.length, PANEL_IDS.length - 1);
  assert.deepEqual(togglePanel(togglePanel(d, 'news'), 'news').hidden, []);
  // Spaltenbreiten: Summe bleibt, Mindestbreite gilt
  const R = resizeCols(d, 0, -50);
  assert.equal(R.w[0], MIN_COL);
  assert.ok(Math.abs(R.w.reduce((a, b) => a + b, 0) - 100) < 0.01);
  const Q = resizeRows(d, 'chart', 'orders', 0.99);
  assert.ok(Q.h.chart / (Q.h.chart + Q.h.orders) <= 0.851);
});

function memStore() {
  const m = new Map();
  return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), raw: m };
}

test('Einstellungen: je Spieler getrennt gespeichert, geprüft beim Lesen, höchstens sechs Spieler je Browser', () => {
  const st = memStore();
  assert.equal(readPrefs(st, 'p:1').mode, 'classic');
  writePrefs(st, 'p:1', { mode: 'heat', heat: { size: 'pos', period: 'week', cb: true }, list: { cols: ['sym', 'last'], dense: false, sort: 'chg', dir: -1, chip: 'loss', group: 'none' } });
  writePrefs(st, 'p:2', { mode: 'terminal' });
  const a = readPrefs(st, 'p:1');
  assert.equal(a.mode, 'heat');
  assert.deepEqual(a.heat, { size: 'pos', period: 'week', cb: true });
  assert.deepEqual(a.list.cols, ['sym', 'last', 'act'], 'feste Spalten bleiben immer');
  assert.equal(a.list.dense, false);
  assert.equal(a.list.sort, 'chg');
  assert.equal(a.list.dir, -1);
  assert.equal(readPrefs(st, 'p:2').mode, 'terminal');
  assert.equal(readPrefs(st, '').mode, 'classic', 'Gast eigener Eintrag');
  // Unsinn aus dem Speicher
  st.set('tvPrefs', { 'p:3': { mode: 'x', list: { chip: 'nope', sort: 'evil', cols: 'all' }, heat: { size: 1 }, term: 7 } });
  const c = readPrefs(st, 'p:3');
  assert.equal(c.mode, 'classic');
  assert.equal(c.list.chip, 'all');
  assert.equal(c.list.sort, null);
  assert.deepEqual(c.list.cols, DEFAULT_COLS);
  assert.equal(c.heat.size, 'mcap');
  assert.deepEqual(c.term, cleanLayout(null));
  for (let i = 0; i < 10; i++) writePrefs(st, `u${i}`, { mode: 'list' });
  assert.equal(Object.keys(st.get('tvPrefs')).length, 6);
  assert.equal(readPrefs(st, 'u9').mode, 'list');
  assert.ok(LIST_COLS.every((x) => x.l));
});

test('Mini-Kurve: Pfad im Rahmen, laufender Kurs als letzter Punkt', () => {
  const d = sparkD([0, 10, 5], 100, 24, 2);
  assert.match(d, /^M0\.0 22\.0L50\.0 2\.0L100\.0 12\.0$/);
  assert.equal(sparkD([1]), '');
  assert.deepEqual(livePts({ symbol: 'A', last: 101, prevClose: 100 }, { sp: { A: [0, 20, 30] } }), [0, 20, 100]);
  assert.deepEqual(livePts({ symbol: 'A', last: 101, prevClose: 100 }, null), [0, 100]);
});

test('Handelsansichten: kein Emoji in den neuen Client-Dateien', () => {
  const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
  for (const f of ['tvcore.js', 'tradeviews.js', 'tvlist.js', 'tvterm.js', 'tvheat.js']) {
    const src = fs.readFileSync(new URL(`../public/js/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, EMOJI, f);
  }
});
