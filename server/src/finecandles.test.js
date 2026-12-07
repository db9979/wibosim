// Feine Kerzen (5 s) für den Zoom im Tageschart: Ringpuffer (finecandles.js), Lieferung über „chart“ (fine: true),
// Auflösungswahl und Umrechnen des Ausschnitts beim Wechsel (chartview.js) sowie die Einbindung im Handel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { readFileSync } from 'node:fs';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fc-'));
const { FineCandles, FINE_MS, fineLevels } = await import('./finecandles.js');
const { bucketBars, timeAtIndex, indexAtTime, remapView, pickRes, RES_MIN, RES_UP } = await import('../public/js/chartview.js');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
settings.news.enabled = false;

const T0 = Date.UTC(2026, 0, 5, 9, 0);
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('Stufen passend zur Kerzenlänge des Profils', () => {
  assert.deepEqual(fineLevels(60_000), [30_000, 15_000, 5_000]);
  assert.deepEqual(fineLevels(10_000), [5_000], 'Turbo: 10-s-Kerzen, darunter nur 5 s');
  assert.deepEqual(fineLevels(45_000), [15_000, 5_000], 'nur Stufen, die in der Kerzenlänge aufgehen');
  assert.deepEqual(fineLevels(5_000), []);
});

test('Ringpuffer: OHLCV je 5 s, Eröffnung = voriger Schluss, begrenzter Umfang', () => {
  const f = new FineCandles({ windowMs: 60_000 });   // 12 Kerzen
  f.add('A', T0 + 100, 10, 5);
  f.add('A', T0 + 2000, 10.5, 3);
  f.add('A', T0 + 4999, 9.8, 2);
  f.add('A', T0 + 5000, 10.1, 1);
  const l = f.list('A');
  assert.equal(l.length, 2);
  assert.deepEqual(l[0], { t: T0, o: 10, h: 10.5, l: 9.8, c: 9.8, v: 10 });
  assert.deepEqual(l[1], { t: T0 + 5000, o: 9.8, h: 10.1, l: 9.8, c: 10.1, v: 1 });
  assert.deepEqual(f.last('A'), l[1]);
  // ältere Zeit (Uhr zurück): landet in der letzten Kerze, keine Lücke rückwärts
  f.add('A', T0 + 10, 10.2, 1);
  assert.equal(f.list('A').length, 2);
  assert.equal(f.last('A').c, 10.2);
  // über den Umfang hinaus: die ältesten fallen weg, die Reihenfolge bleibt
  for (let i = 2; i < 40; i++) f.add('A', T0 + i * FINE_MS, 10 + i / 100, 1);
  const all = f.list('A');
  assert.equal(all.length, 12);
  for (let i = 1; i < all.length; i++) { assert.equal(all[i].t - all[i - 1].t, FINE_MS); assert.equal(all[i].o, all[i - 1].c); }
  assert.equal(all[all.length - 1].t, T0 + 39 * FINE_MS);
  assert.deepEqual(f.list('A', T0 + 35 * FINE_MS).map((c) => c.t), [35, 36, 37, 38, 39].map((i) => T0 + i * FINE_MS));
  // ungültige Kurse werden ignoriert, andere Werte getrennt, Speicher fest je Wert
  f.add('A', T0 + 41 * FINE_MS, NaN, 1);
  f.add('A', T0 + 41 * FINE_MS, 0, 1);
  assert.equal(f.list('A').length, 12);
  assert.deepEqual(f.list('B'), []);
  assert.equal(f.last('B'), null);
  assert.equal(f.bytes(), 12 * 6 * 8);
  f.clear('A');
  assert.deepEqual(f.list('A'), []);
  // Standard: eine Stunde à 5 s ≈ 35 KB je Wert
  assert.equal(new FineCandles().cap, 720);
});

test('Kompakt für den Client: Zeit als Index ab t0', () => {
  const f = new FineCandles();
  f.add('A', T0, 10, 1); f.add('A', T0 + 15_000, 11, 2);
  const p = f.packed('A');
  assert.deepEqual(p, { ms: FINE_MS, t0: T0, rows: [[0, 10, 10, 10, 10, 1], [3, 10, 11, 10, 11, 2]] });
  assert.deepEqual(f.packed('A', T0 + 1), { ms: FINE_MS, t0: T0 + 15_000, rows: [[0, 10, 11, 10, 11, 2]] });
  assert.deepEqual(f.packed('X').rows, []);
});

test('5-s-Kerzen zusammengefasst ergeben genau die Minutenkerzen des Spiels', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fcg-'));
  const store = new Store(dir);
  let now = T0;
  const g = new Game({ store, now: () => now });
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.allDay);
  s.candles = [];
  g.fine.clear(s.symbol);
  // Umsätze wie im Spiel über die Kerzenbildung der Börse (privat: über #settle → #candle). Hier direkt die öffentliche
  // Wirkung prüfen: dieselben Umsätze in beide Kerzenreihen.
  const ms = g.cfg.candleMs;
  let px = s.last;
  for (let i = 0; i < 400; i++) {
    now = T0 + i * 1700;
    px = Math.max(1, px * (1 + (Math.sin(i * 1.3) * 0.002)));
    const t = Math.floor(now / ms) * ms;
    const c = s.candles[s.candles.length - 1];
    if (c && c.t === t) { c.h = Math.max(c.h, px); c.l = Math.min(c.l, px); c.c = px; c.v += 3; }
    else s.candles.push({ t, o: c?.c ?? px, h: Math.max(px, c?.c ?? px), l: Math.min(px, c?.c ?? px), c: px, v: 3 });
    g.fine.add(s.symbol, now, px, 3);
  }
  const agg = bucketBars(g.fine.list(s.symbol), ms);
  assert.equal(agg.length, s.candles.length);
  for (let i = 0; i < agg.length; i++) for (const k of ['t', 'o', 'h', 'l', 'c', 'v']) near(agg[i][k], s.candles[i][k]);
  // „chart“ 1T mit fine: Stufen und gepackte Kerzen seit Handelsbeginn; ohne fine nur die Stufen
  const r = g.chartRange(s.symbol, '1T', { fine: true });
  assert.deepEqual(r.fineLevels, fineLevels(ms));
  assert.equal(r.fine.ms, FINE_MS);
  assert.equal(r.fine.rows.length, g.fine.list(s.symbol, r.since).length);
  assert.equal(g.chartRange(s.symbol, '1T').fine, undefined);
  assert.equal(g.chartRange(s.symbol, '1M', { fine: true }).fine, undefined, 'nur im Tageschart');
  store.close();
});

test('Börse schreibt jeden Umsatz auch in die feinen Kerzen; Aktiensplit verwirft sie', () => {
  const ex = readFileSync(new URL('./exchange.js', import.meta.url), 'utf8');
  assert.match(ex, /#candle\(s, px, qty, ts\) \{\n {4}this\.g\.fine\?\.add\(s\.symbol, ts, px, qty\);/);
  assert.match(readFileSync(new URL('./splits.js', import.meta.url), 'utf8'), /g\.fine\?\.clear\(s\.symbol\)/);
  const tick = readFileSync(new URL('./server/tick.js', import.meta.url), 'utf8');
  assert.match(tick, /fc: game\.fine\?\.last\(sym\) \?\? null/, 'laufende 5-s-Kerze mit dem Orderbuch-Takt');
  const act = readFileSync(new URL('./server/actions.js', import.meta.url), 'utf8');
  assert.match(act, /fine: m\.fine === true/);
});

test('Zusammenfassen nach Zeit, Zeit ↔ Balkenposition (auch mit Lücken)', () => {
  const b5 = [0, 1, 2, 3, 7, 8].map((k, i) => ({ t: k * 5000, o: 10 + i, h: 11 + i, l: 9 + i, c: 10.5 + i, v: 1 }));
  const b15 = bucketBars(b5, 15_000);
  assert.deepEqual(b15.map((b) => b.t), [0, 15_000, 30_000]);
  assert.deepEqual(b15[0], { t: 0, o: 10, h: 13, l: 9, c: 12.5, v: 3 });
  assert.deepEqual(b15[1], { t: 15_000, o: 13, h: 14, l: 12, c: 13.5, v: 1 });
  assert.deepEqual(b15[2], { t: 30_000, o: 14, h: 16, l: 13, c: 15.5, v: 2 });
  assert.deepEqual(bucketBars([], 15_000), []);
  assert.equal(timeAtIndex(b5, 0, 5000), 0);
  assert.equal(timeAtIndex(b5, 2.5, 5000), 12_500);
  assert.equal(timeAtIndex(b5, 4, 5000), 35_000);
  assert.equal(timeAtIndex(b5, 6, 5000), 45_000, 'rechter Rand: Ende des letzten Balkens');
  assert.equal(indexAtTime(b5, 12_500, 5000), 2.5);
  assert.equal(indexAtTime(b5, 25_000, 5000), 4, 'in der Lücke: Beginn des nächsten Balkens');
  assert.equal(indexAtTime(b5, -5, 5000), 0);
  assert.equal(indexAtTime(b5, 1e9, 5000), 6);
  for (const x of [0, 0.3, 1, 2.75, 4.5, 5.9]) near(indexAtTime(b5, timeAtIndex(b5, x, 5000), 5000), x);
});

test('Auflösung: am Zoom-Anschlag feiner, weit draußen gröber – mit Abstand gegen Hin- und Herspringen', () => {
  const L = [60_000, 30_000, 15_000, 5_000];
  assert.equal(pickRes(60_000, L, 40), 60_000);
  assert.equal(pickRes(60_000, L, RES_MIN), 30_000, 'Anschlag in der Minutenansicht → 30 s');
  assert.equal(pickRes(60_000, L, RES_MIN, () => false), 60_000, 'ohne feine Daten bleibt es bei Minuten');
  assert.equal(pickRes(30_000, L, 2 * RES_MIN), 30_000, 'direkt nach dem Wechsel: bleibt');
  assert.equal(pickRes(30_000, L, RES_MIN), 15_000);
  assert.equal(pickRes(15_000, L, RES_MIN), 5_000);
  assert.equal(pickRes(5_000, L, RES_MIN), 5_000, 'feiner geht es nicht');
  // heraus: erst ab RES_MIN × RES_UP Balken der gröberen Stufe
  assert.equal(pickRes(5_000, L, 3 * RES_MIN * RES_UP - 1), 5_000);
  assert.equal(pickRes(5_000, L, 3 * RES_MIN * RES_UP), 15_000);
  assert.equal(pickRes(30_000, L, 2 * RES_MIN * RES_UP), 60_000);
  // ganz herausgezoomt (alles sichtbar): schon ab mehr als RES_MIN gröberen Balken zurück – früh am Tag gibt es nur wenige
  assert.equal(pickRes(30_000, L, 47, () => true, RES_MIN, false), 30_000, 'Ausschnitt: noch zu wenige Minutenkerzen');
  assert.equal(pickRes(30_000, L, 47, () => true, RES_MIN, true), 60_000, 'alles sichtbar: 23,5 Minutenkerzen reichen');
  assert.equal(pickRes(30_000, L, 40, () => true, RES_MIN, true), 30_000, 'genau 20 Minutenkerzen: bliebe am Anschlag → kein Wechsel');
  assert.equal(pickRes(60_000, L, 23.5, () => true, RES_MIN, true), 60_000, 'danach stabil in Minuten');
  // nach jedem Wechsel ist die neue Stufe stabil (kein sofortiges Zurück)
  for (const [i, ms] of L.entries()) {
    if (i + 1 < L.length) { const span = (RES_MIN * ms) / L[i + 1]; assert.equal(pickRes(L[i + 1], L, span), L[i + 1], `nach feiner ${L[i + 1]}`); }
    if (i > 0) assert.equal(pickRes(L[i - 1], L, RES_MIN * RES_UP), L[i - 1], `nach gröber ${L[i - 1]}`);
  }
  assert.equal(pickRes(42, L, 10), 60_000, 'unbekannte Stufe → gröbste');
});

test('Wechsel der Auflösung: gleicher Zeitbereich, rechter Rand bleibt rechts, „Alles“ zeigt alles', () => {
  const m = Array.from({ length: 30 }, (_, i) => ({ t: i * 60_000 }));
  const s = Array.from({ length: 180 }, (_, i) => ({ t: 1_800_000 - 180 * 5000 + i * 5000 }));   // letzte 15 min à 5 s
  const from = { bars: m, ms: 60_000 }, to = { bars: s, ms: 5000 };
  // Ausschnitt mitten in den feinen Daten
  const v = remapView({ a: 20, b: 25 }, from, to);
  near(v.a, 60); near(v.b, 120);
  // rechter Rand im Bild → bleibt am rechten Rand, gleiche Dauer
  const r = remapView({ a: 25, b: 30 }, from, to);
  near(r.b, 180); near(r.a, 120);
  // erbetener Zeitbereich hat Vorrang; 'full' zeigt alles
  const w = remapView({ a: 0, b: 30 }, from, to, { a: 1_200_000, b: 1_260_000 });
  near(w.a, 60); near(w.b, 72);
  assert.deepEqual(remapView({ a: 3, b: 9 }, to, from, 'full'), { a: 0, b: 30 });
  // zurück zu Minuten: linker Rand bleibt links
  const back = remapView({ a: 0, b: 60 }, to, from);
  near(back.a, 0);
  near(back.b, 20);
});

test('Handel: Auflösung wählbar per Zoom, Anzeige der Kerzenlänge, Mindestanzahl im Tageschart', () => {
  const t = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(t, /request\('chart', \{ symbol: sym, range: '1T', fine: true \}\)/);
  assert.match(t, /minBars: RES_MIN, res: resOpt\(since\)/);
  assert.match(t, /`\$\{minuteWord\(ms\)\}-Kerzen`/, 'z. B. „5-Sekunden-Kerzen seit 17:02“');
  assert.match(t, /if \(m\.fc && fine\.sym === m\.symbol\)/, 'laufende 5-s-Kerze aus dem Orderbuch-Takt');
  const c = readFileSync(new URL('../public/js/candlechart.js', import.meta.url), 'utf8');
  assert.match(c, /const want = pickRes\(R\.ms, R\.levels, span/);
  assert.match(c, /this\.zoom\.remap\(v,/);
  const z = readFileSync(new URL('../public/js/chartzoom.js', import.meta.url), 'utf8');
  assert.match(z, /mb\(\) \{ return this\.host\.minBars\?\.\(\) \?\? MIN_BARS; \}/);
  assert.match(z, /remap\(v, map\) \{/);
});
