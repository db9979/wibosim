// Interaktiver Kurschart: Zoom-Mathematik, sichtbarer Bereich, Mitlaufen bei Live-Daten, Grenzen, Indikatoren (chartview.js)
// sowie Quelltext-Prüfungen für Bedienung (Finger, Tastatur, Bewegung reduzieren) und Einbindung im Handel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  MIN_BARS, clampView, fullView, isFull, defaultView, zoomAt, panBy, pinchView, visibleRange, indexAt, xOf,
  followData, headKeys, droppedFront, aggregate, bucketSize, priceRange, scaleRange, niceStep, timeTicks, tickEvery,
  smaInto, bollingerInto, recalcFrom, cleanInd,
} from '../public/js/chartview.js';

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const mk = (n, f = (i) => 10 + i) => Array.from({ length: n }, (_, i) => ({ t: 1000 + i * 60, o: f(i), h: f(i) + 1, l: f(i) - 1, c: f(i) + 0.5, v: 100 + i }));

test('Grenzen: nie über die Daten hinaus, Mindestanzahl Balken, höchstens alle', () => {
  assert.deepEqual(clampView({ a: -5, b: 10 }, 100), { a: 0, b: 15 });
  assert.deepEqual(clampView({ a: 95, b: 110 }, 100), { a: 85, b: 100 });
  const v = clampView({ a: 50, b: 51 }, 100);
  near(v.b - v.a, MIN_BARS);
  assert.deepEqual(clampView({ a: -10, b: 500 }, 100), { a: 0, b: 100 });
  // weniger Balken als die Mindestanzahl: alle zeigen
  assert.deepEqual(clampView({ a: 1, b: 2 }, 3), { a: 0, b: 3 });
  assert.deepEqual(clampView({ a: 0, b: 1 }, 0), { a: 0, b: 1 });
  assert.ok(isFull(fullView(40), 40));
});

test('Standardansicht: alles bzw. die letzten lesbaren Kerzen', () => {
  assert.deepEqual(defaultView(300, 700, { fit: true }), { a: 0, b: 300 });
  assert.deepEqual(defaultView(300, 700, { fit: false }), { a: 200, b: 300 });
  assert.deepEqual(defaultView(30, 700, { fit: false }), { a: 0, b: 30 });
});

test('Zoom um den Anker: der Balken unter dem Mauszeiger bleibt an seiner Stelle', () => {
  const v = { a: 100, b: 200 };
  const frac = 0.3, anchor = v.a + frac * (v.b - v.a);
  const z = zoomAt(v, 0.5, frac, 1000);
  near(z.b - z.a, 50);
  near(z.a + frac * (z.b - z.a), anchor);
  // Herauszoomen am rechten Rand wird an den Daten begrenzt
  const out = zoomAt({ a: 900, b: 1000 }, 4, 1, 1000);
  assert.deepEqual(out, { a: 600, b: 1000 });
  // Hineinzoomen stoppt bei der Mindestanzahl
  const tight = zoomAt({ a: 10, b: 20 }, 0.01, 0.5, 1000);
  near(tight.b - tight.a, MIN_BARS);
});

test('Verschieben und Zwei-Finger-Zoom', () => {
  assert.deepEqual(panBy({ a: 10, b: 30 }, 5, 100), { a: 15, b: 35 });
  assert.deepEqual(panBy({ a: 10, b: 30 }, -50, 100), { a: 0, b: 20 });
  assert.deepEqual(panBy({ a: 10, b: 30 }, 500, 100), { a: 80, b: 100 });
  // Finger auseinander (Abstand verdoppelt) um die Mitte: halbe Spanne, Index unter der Mitte bleibt
  const v0 = { a: 0, b: 100 }, w = 400;
  const p = pinchView(v0, 100, 200, 200, 200, w, 100);
  near(p.b - p.a, 50);
  near(p.a + (200 / w) * 50, 50);
  // Mitte wandert mit (zwei Finger verschieben zugleich)
  const q = pinchView({ a: 20, b: 60 }, 100, 100, 200, 100, w, 100);
  near(q.a, 30);
});

test('Sichtbarer Bereich, Index unter dem Zeiger, Pixel einer Kerze', () => {
  assert.deepEqual(visibleRange({ a: 10.4, b: 20.2 }, 100), { from: 10, to: 21 });
  assert.deepEqual(visibleRange({ a: 0, b: 5 }, 3), { from: 0, to: 3 });
  assert.equal(indexAt({ a: 0, b: 10 }, 55, 100, 10), 5);
  assert.equal(indexAt({ a: 0, b: 10 }, 999, 100, 10), 9);
  near(xOf({ a: 0, b: 10 }, 0, 100), 5);
  near(xOf({ a: 5, b: 15 }, 5, 100), 5);
});

test('Live-Daten: alles bleibt alles, rechter Rand läuft mit, sonst bleibt die Position', () => {
  assert.deepEqual(followData({ a: 0, b: 100 }, 100, 101, 0), { a: 0, b: 101 });
  assert.deepEqual(followData({ a: 60, b: 100 }, 100, 101, 0), { a: 61, b: 101 });
  assert.deepEqual(followData({ a: 20, b: 60 }, 100, 101, 0), { a: 20, b: 60 });
  // vorn gekappt (z. B. höchstens 500 Minutenkerzen): dieselben Kerzen bleiben im Bild
  assert.deepEqual(followData({ a: 20, b: 60 }, 500, 500, 1), { a: 19, b: 59 });
  // Wiedererkennen über die Schlüssel der ersten Balken
  const bars = mk(10), head = headKeys(bars);
  assert.equal(droppedFront(head, bars), 0);
  assert.equal(droppedFront(head, bars.slice(2)), 2);
  assert.equal(droppedFront(head, mk(5, (i) => i).map((b) => ({ ...b, t: 1 }))), -1);
  assert.equal(droppedFront([], bars), -1);
  assert.equal(recalcFrom(true, 10, 0), 9);
  assert.equal(recalcFrom(true, 10, 2), 0);
  assert.equal(recalcFrom(false, 10, 0), 0);
});

test('Dichte Kerzen werden stabil zusammengefasst (Gruppen an Vielfachen von k)', () => {
  const bars = mk(10);
  assert.equal(bucketSize(8), 1);
  assert.equal(bucketSize(0.5), 4);
  const g = aggregate(bars, 3, 10, 4);
  assert.deepEqual(g.map((x) => x.i), [0, 4, 8]);
  assert.deepEqual({ o: g[1].o, c: g[1].c, h: g[1].h, l: g[1].l, v: g[1].v, k: g[1].k }, { o: 14, c: 17.5, h: 18, l: 13, v: 104 + 105 + 106 + 107, k: 4 });
  assert.equal(g[2].k, 2);
  assert.equal(aggregate(bars, 2, 5, 1).length, 3);
});

test('Preisbereich passt sich an den sichtbaren Ausschnitt an, ferne Linien drücken die Kerzen nicht platt', () => {
  const bars = mk(100);
  const r = priceRange(bars, 10, 20, { pad: 0 });
  assert.equal(r.lo, 19); assert.equal(r.hi, 30);
  const rl = priceRange(bars, 10, 20, { line: true, pad: 0 });
  assert.equal(rl.lo, 20.5); assert.equal(rl.hi, 29.5);
  // nahe Order-Linie wird einbezogen, weit entfernte nicht
  assert.equal(priceRange(bars, 10, 20, { pad: 0, near: [32, 500] }).hi, 32);
  assert.equal(priceRange(bars, 10, 20, { pad: 0, extras: [40] }).hi, 40);
  assert.equal(priceRange(bars, 5, 5), null);
  // flacher Verlauf bekommt eine Mindestspanne
  const flat = priceRange([{ o: 10, h: 10, l: 10, c: 10, v: 0 }], 0, 1, { pad: 0 });
  assert.ok(flat.hi > 10 && flat.lo < 10);
  const s = scaleRange({ lo: 10, hi: 20, vmax: 1 }, 2);
  assert.deepEqual([s.lo, s.hi], [5, 25]);
  assert.equal(niceStep(10, 5), 2);
  assert.equal(niceStep(0.37, 4), 0.1);
  assert.deepEqual(timeTicks(3, 25, 10), [10, 20]);
  assert.equal(tickEvery(10, 60), 10);
  assert.equal(tickEvery(1, 60), 60);
});

test('Gleitender Durchschnitt und Bollinger-Bänder, fortschreibbar ab dem letzten Balken', () => {
  const bars = mk(30, (i) => i);   // Schluss = i + 0.5
  const ma = smaInto(bars, 5);
  assert.ok(Number.isNaN(ma[3]));
  near(ma[4], 2.5);
  near(ma[29], 27.5);
  // letzter Balken ändert sich, neuer kommt dazu: nur ab dem letzten alten Balken neu rechnen
  const more = [...bars.slice(0, 29), { ...bars[29], c: 100 }, { ...bars[29], c: 50 }];
  smaInto(more, 5, ma, recalcFrom(true, 30, 0));
  const full = smaInto(more, 5);
  assert.equal(ma.length, 31);
  for (let i = 4; i < 31; i++) near(ma[i], full[i], 1e-9);
  const bb = bollingerInto(bars, 20, 2);
  near(bb.mid[19], 10);
  const sd = Math.sqrt(Array.from({ length: 20 }, (_, i) => (i + 0.5 - 10) ** 2).reduce((a, x) => a + x, 0) / 20);
  near(bb.up[19], 10 + 2 * sd, 1e-9);
  near(bb.lo[19], 10 - 2 * sd, 1e-9);
  assert.ok(Number.isNaN(bb.up[18]));
  assert.deepEqual(cleanInd({ ma20: true, bb: 'x', foo: 1 }), { ma20: true, ma50: false, bb: false });
  assert.deepEqual(cleanInd(null), { ma20: false, ma50: false, bb: false });
});

test('Bedienung: Finger ohne Seitenzoom, Tastatur, Trägheit nur ohne „Bewegung reduzieren“', () => {
  const z = read('js/chartzoom.js');
  assert.match(z, /el\.style\.touchAction = 'pan-y'/, 'senkrechtes Wischen scrollt weiter die Seite');
  assert.match(z, /addEventListener\('wheel', \(e\) => this\.wheel\(e\), \{ \.\.\.sig, passive: false \}\)/);
  assert.match(z, /addEventListener\('touchmove'[^\n]*passive: false/);
  assert.match(z, /gesturestart/);
  assert.match(z, /prefers-reduced-motion: reduce/);
  assert.match(z, /if \(reduced\(\) \|\| g\.samples\.length < 2\) return;/);
  for (const k of ["'ArrowLeft'", "'ArrowRight'", "'+'", "'-'", "'0'"]) assert.ok(z.includes(`case ${k}`), k);
  assert.match(z, /dblclick/);
  const c = read('js/candlechart.js');
  assert.match(c, /devicePixelRatio/);
  assert.match(c, /requestAnimationFrame/);
  assert.match(c, /aria-describedby/);
  assert.match(c, /aria-live="polite"/);
  assert.doesNotMatch(c, /#[0-9a-f]{6}['"]\s*[,;]\s*$/m, 'Farben kommen aus CSS-Variablen');
  const css = read('style.css');
  assert.match(css, /\/\* ---------- Team Chart/);
  assert.match(css, /--cc-ma1:/);
  assert.match(css, /\.card\.cc-fs \{ position: fixed;/);
});

test('Handel nutzt den interaktiven Chart, Einstellungen werden gemerkt', () => {
  const t = read('js/trade.js');
  assert.match(t, /import \{ CandleChart, fullscreen \} from '\.\/candlechart\.js'/);
  assert.match(t, /store\.get\('chartInd'\)/);
  assert.match(t, /store\.set\('chartInd', chartInd\)/);
  assert.match(t, /const viewKey = `\$\{S\.symbol\}\|\$\{range\}`/);
  const idx = read('index.html');
  assert.match(idx, /data-style="area"/);
  assert.match(idx, /data-act="chartFs"/);
  assert.match(idx, /data-ind="ma20"[\s\S]*data-ind="ma50"[\s\S]*data-ind="bb"/);
  // andere Diagramme bleiben in charts.js
  const ch = read('js/charts.js');
  for (const f of ['export function paint', 'export function lineChart', 'export class LineChart', 'export function hemicycle', 'export function curveChart']) assert.ok(ch.includes(f), f);
});
