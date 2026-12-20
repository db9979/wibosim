// Chart-Paket: Indikatoren (RSI, MACD, Stochastik, ATR) mit bekannten Werten, Chance-Risiko-Planer (R-Vielfaches,
// Stückzahl aus dem Risikobudget), Orderbuch-Schieflage, Rückblick-Modus und Zeichnungsregeln (reine Funktionen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emaOf, rsiOf, macdOf, stochOf, atrOf, trueRange, cleanOsc, oscPanes, paneRange, oscLabel, OSC_HELP } from '../public/js/chartosc.js';
import { riskPlan, rText, planDefaults } from '../public/js/riskplan.js';
import { bookImbalance, skewWord, skewSeries } from '../public/js/bookskew.js';
import { replayCut, replayStep, replayStart, practiceResult } from '../public/js/chartreplay.js';
import { cleanDrawing, cleanDrawings, mergeDrawings, linePriceAt, crossed, fibLevels, xOfTime, timeOfX, hitDrawing, distToSeg, MAX_DRAW_PER_SYMBOL } from '../public/js/chartdraw.js';

const C = (closes) => closes.map((c) => ({ o: c, h: c, l: c, c }));
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('EMA: Start mit dem einfachen Durchschnitt, dann exponentiell', () => {
  const e = emaOf([1, 2, 3, 4, 5], 3);
  assert.ok(Number.isNaN(e[1]));
  near(e[2], 2); near(e[3], 3); near(e[4], 4);
});

test('RSI nach Wilder: Handrechnung und Grenzfälle', () => {
  const r = rsiOf(C([1, 2, 3, 2, 3, 4]), 2);
  assert.ok(Number.isNaN(r[1]));
  near(r[2], 100); near(r[3], 50); near(r[4], 75); near(r[5], 87.5);
  assert.equal(rsiOf(C([5, 5, 5, 5]), 2)[3], 50, 'ohne Bewegung 50');
  assert.equal(rsiOf(C([1, 2]), 14).every(Number.isNaN), true, 'zu wenige Kerzen');
});

test('MACD: gleichmäßiger Anstieg ergibt konstante Linie, Histogramm 0', () => {
  const m = macdOf(C([1, 2, 3, 4, 5, 6]), 2, 3, 2);
  near(m.line[2], 0.5); near(m.line[5], 0.5);
  near(m.signal[3], 0.5); near(m.hist[5], 0);
  assert.ok(Number.isNaN(m.signal[2]));
});

test('Stochastik und ATR: Handrechnung', () => {
  const bars = [{ h: 10, l: 8, c: 9 }, { h: 11, l: 9, c: 10 }, { h: 12, l: 10, c: 12 }, { h: 12, l: 9, c: 9 }];
  const s = stochOf(bars, 3, 2);
  near(s.k[2], 100);                 // Schluss 12 am Hoch der Spanne 8 … 12
  near(s.k[3], 0);                   // Schluss 9 am Tief der Spanne 9 … 12
  near(s.d[3], 50);
  assert.deepEqual(trueRange(bars), [2, 2, 2, 3]);
  const a = atrOf(bars, 3);
  near(a[2], 2); near(a[3], (2 * 2 + 3) / 3);
});

test('Einstellungen der Unterfenster: Grenzen, Vorgaben, Beschriftung, Fenster', () => {
  const c = cleanOsc({ rsi: { on: true, p: 500 }, macd: { on: true, f: 30, s: 10 }, stoch: { k: 'x' } });
  assert.equal(c.rsi.p, 50); assert.equal(c.macd.s, 31, 'langsam > schnell'); assert.equal(c.stoch.k, 14); assert.equal(c.atr.on, false);
  assert.equal(oscLabel('macd', cleanOsc({})), 'MACD 12/26/9');
  const bars = C(Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 5));
  const panes = oscPanes(bars, { rsi: { on: true }, atr: { on: true } });
  assert.deepEqual(panes.map((p) => p.key), ['rsi', 'atr']);
  assert.deepEqual(paneRange(panes[0], 0, 60), { lo: 0, hi: 100 });
  const r = paneRange(panes[1], 0, 60);
  assert.ok(r.lo <= 0 && r.hi > 0);
  for (const k of ['rsi', 'macd', 'stoch', 'atr']) assert.ok(OSC_HELP[k].what && OSC_HELP[k].read);
});

test('Chance-Risiko-Planer: R-Vielfaches, Stückzahl aus Risikobudget, Short, Fehler', () => {
  const fees = { taker: 0, fixed: 0 };
  const p = riskPlan({ entry: 100, stop: 95, target: 115, riskPct: 1, equity: 10_000, fees });
  assert.equal(p.ok, true); assert.equal(p.side, 'buy');
  near(p.r, 3); near(p.needWin, 0.25); assert.equal(p.qty, 20); near(p.riskEur, 100); near(p.rewardEur, 300);
  assert.equal(rText(p.r), '1 : 3');
  const s = riskPlan({ entry: 50, stop: 52, target: 45, riskPct: 2, equity: 5_000, fees });
  assert.equal(s.side, 'sell'); near(s.r, 2.5); assert.equal(s.qty, 50);
  assert.equal(riskPlan({ entry: 100, stop: 95, target: 90, riskPct: 1, equity: 1e4, fees }).why, 'Ziel muss über dem Einstieg liegen');
  assert.equal(riskPlan({ entry: 100, stop: 100 }).why, 'Stop liegt auf dem Einstieg');
  const cap = riskPlan({ entry: 100, stop: 99, target: 110, riskPct: 5, equity: 10_000, fees, available: 1_000 });
  assert.equal(cap.qty, 10); assert.equal(cap.capped, 'kaufkraft');
  assert.deepEqual(planDefaults(100), { entry: 100, stop: 97, target: 106 });
});

test('Orderbuch-Schieflage: Band um die Mitte, Worte, Verlauf je Balken', () => {
  const depth = { bids: [{ price: 100, qty: 10 }, { price: 99.5, qty: 20 }, { price: 97, qty: 100 }], asks: [{ price: 100.5, qty: 5 }, { price: 101, qty: 15 }, { price: 103, qty: 50 }] };
  const r = bookImbalance(depth, { pct: 1 });
  assert.equal(r.ok, true); assert.equal(r.bid, 30); assert.equal(r.ask, 20); near(r.imb, 0.2); near(r.mid, 100.25);
  near(bookImbalance(depth, { pct: 5 }).imb, (130 - 70) / 200);
  assert.equal(bookImbalance({ bids: [], asks: depth.asks }).ok, false);
  assert.equal(skewWord(0.1), 'ausgeglichen'); assert.equal(skewWord(0.3), 'Übergewicht Kauf'); assert.equal(skewWord(-0.6), 'starkes Übergewicht Verkauf');
  const bars = [{ t: 0 }, { t: 60 }, { t: 120 }];
  const ser = skewSeries(bars, [{ t: 70, imb: 0.5 }, { t: 100, imb: -0.2 }], 60);
  assert.ok(Number.isNaN(ser[0])); near(ser[1], -0.2); near(ser[2], -0.2);
});

test('Rückblick: Ausschnitt, Schritte, Übungstrades ohne Blick in die Zukunft', () => {
  const bars = C([10, 11, 12, 11, 13, 15]);
  assert.equal(replayCut(bars, 3).length, 3);
  assert.equal(replayStep(6, 1, 6), 6); assert.equal(replayStep(1, -1, 6), 1);
  assert.equal(replayStart(30), 10);
  const t = [{ side: 'buy', i: 1, px: 11 }, { side: 'sell', i: 2, px: 12, exitI: 3, exitPx: 11 }, { side: 'buy', i: 5, px: 15 }];
  const r = practiceResult(t, bars, 5);   // sichtbar bis Kerze 4 (Schluss 13)
  assert.equal(r.n, 2, 'Trade in der Zukunft zählt nicht');
  near(r.rows[0].pct, (13 / 11 - 1) * 100); assert.equal(r.rows[0].open, true);
  near(r.rows[1].pct, (1 / 12) * 100); assert.equal(r.rows[1].open, false);
  assert.equal(r.wins, 2);
});

test('Zeichnungen: Prüfen, Grenzen, Alarmzustand, Linienkurs, Kreuzen, Fibonacci', () => {
  assert.equal(cleanDrawing({ id: 'abcd', k: 'trend', a: { t: 1000, p: 10 }, b: { t: 1000, p: 12 } }), null, 'senkrecht');
  assert.equal(cleanDrawing({ id: 'x', k: 'hline', a: { t: 1, p: 10 } }), null, 'Kennung');
  assert.equal(cleanDrawing({ id: 'abcd', k: 'kreis', a: { t: 1, p: 10 } }), null);
  const h = cleanDrawing({ id: 'abcd', k: 'hline', a: { t: 5, p: 10 }, b: { t: 9, p: 1 }, al: { dir: 'up', st: 'fired' }, junk: 1 });
  assert.deepEqual(h, { id: 'abcd', k: 'hline', a: { t: 5, p: 10 }, al: { dir: 'up', st: 'fired' } });
  assert.equal(cleanDrawing({ id: 'abce', k: 'rect', a: { t: 5, p: 10 }, b: { t: 9, p: 12 }, al: { dir: 'up' } }).al, undefined, 'Zonen ohne Alarm');
  const many = Array.from({ length: 40 }, (_, i) => ({ id: `id${String(i).padStart(3, '0')}`, k: 'hline', a: { t: 1, p: 10 + i } }));
  assert.equal(cleanDrawings(many).length, MAX_DRAW_PER_SYMBOL);
  // Server führt den Alarmzustand: ausgelöst bleibt ausgelöst, bis verschoben oder neu scharf gestellt
  const fired = [{ ...h }];
  assert.equal(mergeDrawings(fired, [{ ...h, al: { dir: 'up', st: 'armed' } }])[0].al.st, 'fired');
  assert.equal(mergeDrawings(fired, [{ ...h, al: { dir: 'up', arm: true } }])[0].al.st, 'armed');
  assert.equal(mergeDrawings(fired, [{ ...h, a: { t: 5, p: 11 }, al: { dir: 'up' } }])[0].al.st, 'armed', 'verschoben');
  const tr = { k: 'trend', a: { t: 0, p: 10 }, b: { t: 100, p: 20 } };
  near(linePriceAt(tr, 200), 30); near(linePriceAt(h, 1e6), 10);
  assert.equal(crossed('up', 9, 10, 10), true); assert.equal(crossed('up', 11, 12, 10), false); assert.equal(crossed('down', 11, 9, 10), true);
  fibLevels({ a: { p: 100 }, b: { p: 200 } }).forEach((l, i) => near(l.p, [200, 176.4, 161.8, 150, 138.2, 121.4, 100][i], 1e-9));
});

test('Zeichnungen: Zeit und Balkenposition (auch außerhalb der Daten) und Treffer', () => {
  const bars = [{ t: 0 }, { t: 60 }, { t: 180 }, { t: 240 }];
  near(xOfTime(bars, 60), 1.5); near(xOfTime(bars, 120), 2); near(xOfTime(bars, 300), 4.25, 1e-9); near(xOfTime(bars, -60), -0.25);
  for (const x of [0.2, 1.5, 2.7, 5]) near(xOfTime(bars, timeOfX(bars, x)), x, 1e-9);
  assert.equal(xOfTime([{ ts: 1000 }], 1000), 0.5, 'Tagesbalken mit ts');
  const S = { X: (t) => t, Y: (p) => 100 - p, w: 400 };
  const tr = { k: 'trend', a: { t: 10, p: 50 }, b: { t: 110, p: 50 } };
  assert.equal(hitDrawing(tr, 12, 50, S), 'a');
  assert.equal(hitDrawing(tr, 60, 52, S), 'body');
  assert.equal(hitDrawing(tr, 300, 50, S), 'body', 'nach rechts verlängert');
  assert.equal(hitDrawing(tr, 60, 70, S), null);
  assert.equal(hitDrawing({ k: 'hline', a: { t: 0, p: 20 } }, 200, 81, S), 'body');
  near(distToSeg(0, 5, -10, 0, 10, 0), 5);
});
