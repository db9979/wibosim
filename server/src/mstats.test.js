import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rsiOf, baseAt, sparkPoints, marketStats, SPARK_PTS } from './mstats.js';

test('RSI: zu wenig Daten → null, nur steigend → 100, nur fallend → 0, gemischt dazwischen', () => {
  assert.equal(rsiOf([1, 2, 3]), null);
  assert.equal(rsiOf(Array.from({ length: 15 }, (_, i) => 10 + i)), 100);
  assert.equal(rsiOf(Array.from({ length: 15 }, (_, i) => 30 - i)), 0);
  assert.equal(rsiOf(Array.from({ length: 15 }, () => 10)), 50);
  const mix = [10, 11, 10, 11, 10, 11, 10, 11, 10, 11, 10, 11, 10, 11, 12];
  const r = rsiOf(mix);
  assert.ok(r > 50 && r < 100, String(r));
});

test('Bezugskurs: letzter Schluss bis zum Stichtag, sonst Eröffnung des ersten Balkens', () => {
  const bars = [{ day: 3, o: 9, c: 10 }, { day: 4, o: 10, c: 11 }, { day: 6, o: 11, c: 12 }];
  assert.equal(baseAt(bars, 5), 11);
  assert.equal(baseAt(bars, 6), 12);
  assert.equal(baseAt(bars, 1), 9);
  assert.equal(baseAt([], 1), null);
});

test('Tagesverlauf: feste Zahl an Stützpunkten in Basispunkten, Lücken gefüllt', () => {
  const cs = [{ t: 0, c: 100 }, { t: 50, c: 101 }, { t: 100, c: 99 }];
  const p = sparkPoints(cs, 100, 10);
  assert.equal(p.length, 10);
  assert.equal(p[0], 0);
  assert.equal(p[5], 100);
  assert.equal(p[9], -100);
  assert.ok(p.every(Number.isInteger));
  assert.deepEqual(sparkPoints([], 100), []);
  assert.deepEqual(sparkPoints(cs, 0), []);
});

function fakeGame() {
  const mk = (symbol, last, prevClose) => ({ symbol, last, prevClose, candles: [{ t: 500, c: prevClose }, { t: 900, c: last }, { t: 50, c: 1 }].sort((a, b) => a.t - b.t) });
  const stocks = [mk('AAA', 110, 100), mk('BBB', 50, 52)];
  let queries = 0;
  const bars = (sym) => Array.from({ length: 30 }, (_, i) => ({ day: i + 1, ts: (i + 1) * 10, o: 80 + i, c: sym === 'AAA' ? 80 + i : 60 - i * 0.2 }));
  return {
    day: 31, cfg: { daysPerYear: 240 }, season: { n: 1, startedAt: 205 },
    clock: { now: () => 1_000_000 },
    listed: () => stocks,
    store: { dailyBars: (s, n) => { queries++; return bars(s).slice(-n); }, dayTimes: () => bars('AAA').map((b) => ({ day: b.day, ts: b.ts })) },
    get queries() { return queries; },
  };
}

test('mstats: Bezugskurse, RSI und Kurve je Wert; Tagesbalken nur einmal je Handelstag gelesen', () => {
  const g = fakeGame();
  const r = marketStats(g);
  assert.equal(r.day, 31);
  assert.deepEqual(Object.keys(r.rows), ['AAA', 'BBB']);
  const [w, m, s, rsi] = r.rows.AAA;
  assert.equal(w, 80 + 25);          // Schluss Tag 26 (31 − 5)
  assert.equal(m, 80 + 10);          // Schluss Tag 11 (31 − 20)
  assert.equal(s, 80 + 19);          // Saison ab Tag 21 → Schluss Tag 20
  assert.equal(rsi, 100);
  assert.deepEqual(r.from, { w: 26, m: 11, s: 20 });
  // Kurve nur seit dem letzten Tagesbalken (ts 300), in Basispunkten zum Vortagesschluss
  assert.equal(r.sp.AAA.length, SPARK_PTS);
  assert.equal(r.sp.AAA[0], 0);
  assert.equal(r.sp.AAA.at(-1), 1000);
  const q = g.queries;
  g.clock.now = () => 1_010_000;     // neuer 5-s-Abschnitt, gleicher Handelstag
  marketStats(g);
  assert.equal(g.queries, q, 'Tagesbalken neu gelesen');
  g.day = 32;
  marketStats(g);
  assert.ok(g.queries > q, 'neuer Handelstag liest neu');
});

test('Aktion „mstats“ ist eingetragen, nur lesend, im Client als Abfrage geführt und dokumentiert', () => {
  const src = fs.readFileSync(new URL('./server/actions.js', import.meta.url), 'utf8');
  assert.match(src, /mstats: \(\) => \(\{ mstats: marketStats\(game\) \}\)/);
  assert.match(src, /READ_ONLY\.add\('mstats'\)/);
  assert.match(fs.readFileSync(new URL('../public/js/net.js', import.meta.url), 'utf8'), /'mstats'\]\);/);
  assert.match(fs.readFileSync(new URL('../../docs/API.md', import.meta.url), 'utf8'), /`mstats`/);
});
