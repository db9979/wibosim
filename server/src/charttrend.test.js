// Trendlinien über Ansichten hinweg (chartdraw.js trendPath): Eine Linie liegt auf ihrem Kerzenraster (Minuten- bzw.
// Tageskerzen, gebündelte Minutenkerzen) und wird in jeder anderen Ansicht über deren Kerzen an derselben Stelle gezeigt –
// genau dort, wo der Server den Linienalarm prüft (trendLevel). Nächte und Wochenenden zählen nicht mit.
// Dazu: gleitende Durchschnitte und Bollinger mit Vorlauf (chartview.js indicatorsInto, indNote).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import '../test/tmpclean.js';
import {
  trendPath, trendLevel, gridX, gridFor, gridCovers, pathAt, packGrid, unpackGrid, dayGrid, anchorView, bucketGrid,
  cleanDrawing, sameGeom, xOfTime, timeOfX, hitDrawing,
} from '../public/js/chartdraw.js';
import { indicatorsInto, indState, indNote, smaInto, bollingerInto } from '../public/js/chartview.js';

process.env.NODE_ENV = 'test';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { chartGrid } = await import('./game/views.js');

const M = 60_000, H = 3_600_000, D = 86_400_000;
const near = (a, b, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} statt ${b}`);
const T0 = Date.UTC(2026, 10, 2, 8, 0);   // Montag, 9:00 Uhr Ortszeit

/** Handelstage Mo–Fr (Wochenende ausgelassen), je 9:00–17:30 mit Minutenkerzen alle `step` Minuten */
function market(days, step = 30) {
  const closes = [], mins = [];
  let d = 0;
  for (let k = 0; closes.length < days; k++) {
    const day0 = T0 + k * D;
    const wd = new Date(day0).getUTCDay();
    if (wd === 0 || wd === 6) continue;
    for (let m = 0; m < 510; m += step) mins.push({ t: day0 + m * M });
    closes.push({ day: ++d, ts: day0 + 510 * M });
  }
  return { closes, mins };
}
/** Punkte auf einer Geraden? */
function straight(pts) {
  const [f0, p0] = pts[0], [f1, p1] = pts[pts.length - 1];
  const k = (p1 - p0) / (f1 - f0);
  for (const [f, p] of pts) near(p, p0 + k * (f - f0), 1e-6, `Punkt bei ${f}:`);
}

test('Tageslinie (1J) in der eigenen Ansicht gerade, in Minutenkerzen (1W, 1T) je Handelstag an der Stelle des Alarms', () => {
  const { closes, mins } = market(12, 30);   // zwei Wochenenden
  const g = dayGrid(closes);                // Börse zu: keine laufende Kerze
  // Linie durch Tag 2 und Tag 4 (Kerzenmitten): +1 € je Handelstag
  const d = cleanDrawing({ id: 'tr0001', k: 'trend', a: { t: closes[1].ts, p: 101 }, b: { t: closes[3].ts, p: 103 }, x: 'd' });
  // Tagesansicht = Raster: gerade, durch beide Anker, am Wochenende kein Sprung
  const view = closes.map((c) => ({ ...c, o: 1, h: 1, l: 1, c: 1 }));
  const pts = trendPath(d, view, g, { from: 0, to: view.length });
  straight(pts.filter(([f]) => f <= view.length - 0.5));
  near(pathAt(pts, 1.5), 101); near(pathAt(pts, 3.5), 103);
  near(pathAt(pts, 5.5), 105, 1e-9, 'Montag nach dem Wochenende: nur eine Kerze weiter');
  for (let i = 1; i < view.length; i++) near(pathAt(pts, i + 0.5), trendLevel(d, closes[i].ts, g), 1e-9, `Tag ${i + 1}`);
  // Minutenansicht: jede Kerze eines Handelstags zeigt den Linienkurs dieses Tags (Stufen), die Nacht zählt nicht
  const pm = trendPath(d, mins, g, { from: 0, to: mins.length });
  for (const [f, p] of pm.slice(1)) {
    const i = f - 0.5;
    if (!Number.isInteger(i) || i >= mins.length) continue;   // rechts der letzten Kerze: fortgesetzt
    const day = closes.findIndex((c) => c.ts >= mins[i].t);
    near(p, 100 + day, 1e-9, `Minute ${i}`);
    near(p, trendLevel(d, mins[i].t, g), 1e-9, 'gezeichnet = Alarm');
  }
  // Wochenende: Freitag letzte Minute -> Montag erste Minute genau ein Tag weiter
  const fri = mins.findIndex((m) => new Date(m.t).getUTCDay() === 5);
  const lastFri = mins.findLastIndex((m, j) => j >= fri && new Date(m.t).getUTCDay() === 5);
  near(trendLevel(d, mins[lastFri + 1].t, g) - trendLevel(d, mins[lastFri].t, g), 1, 1e-9, 'über das Wochenende');
});

test('Minutenlinie (1T) in Tageskerzen (1M): Linienkurs am Tagesschluss wie der Alarm, Nacht zählt eine Kerze', () => {
  const { closes, mins } = market(6, 1);   // Minutenkerzen ohne Lücke im Handel
  const g = { x: 'c', bars: mins, ms: M };
  const k0 = 510 * 2;   // erste Minute des dritten Tags
  const d = cleanDrawing({ id: 'tr0002', k: 'trend', a: { t: mins[k0].t, p: 100 }, b: { t: mins[k0 + 10].t, p: 101 }, x: 'c' });   // +0,1 € je Minute
  // Linienalarm: zur letzten Minute des Tags 509 Kerzen weiter, über Nacht nur eine Kerze
  near(trendLevel(d, mins[k0 + 509].t + 20_000, g), 100 + 50.9, 1e-9);
  near(trendLevel(d, mins[k0 + 510].t, g), 100 + 51, 1e-9, 'Nacht: nächste Kerze');
  near(trendLevel(d, mins[k0 + 509].t + 3 * H, g), 100 + 51, 1e-9, 'nachts gilt die nächste Kerze');
  // Tagesansicht: Punkte an den Tagesschlüssen gleich dem Alarm dort
  const view = closes.map((c) => ({ ...c }));
  const pts = trendPath(d, view, g, { from: 0, to: view.length });
  for (let i = 2; i < view.length; i++) near(pathAt(pts, i + 0.5), trendLevel(d, closes[i].ts, g), 1e-9, `Tag ${i + 1}`);
  near(pathAt(pts, 2.5), 100 + 51, 1e-9, 'Schluss Tag 3: Kerze nach der letzten Minute');
  // Anfang der Linie (Anker) nicht vor dem Raster: sonst nicht berechenbar (Chart zeichnet dann gerade wie bisher)
  assert.ok(gridCovers(g, d));
  assert.equal(gridFor({ ...d, a: { t: mins[0].t - D, p: 1 } }, { c: g }), null);
});

test('Gebündelte Minutenkerzen (1W mit 30-Minuten-Kerzen): in der eigenen Ansicht gerade, im 1T stufig wie der Alarm', () => {
  const { mins } = market(7, 1);
  const base = { x: 'c', bars: mins, ms: M };
  const g30 = bucketGrid(base, 30);
  const view = g30.bars.map((b) => ({ t: b.t }));   // so bündelt chartrange.js die Woche
  const d = cleanDrawing({ id: 'tr0003', k: 'trend', a: { t: view[3].t, p: 50 }, b: { t: view[20].t, p: 67 }, x: 'c', u: 30 });
  assert.equal(d.u, 30);
  const g = gridFor(d, { c: base });
  assert.equal(g.ms, 30 * M);
  const pts = trendPath(d, view, g, { from: 0, to: view.length });
  straight(pts.filter(([f]) => f <= view.length - 0.5));
  // Minutenansicht: innerhalb eines 30-Minuten-Blocks derselbe Kurs, dann eine Stufe weiter
  const pm = trendPath(d, mins, g, { from: 0, to: mins.length });
  const at = (i) => pathAt(pm, i + 0.5);
  const i0 = mins.findIndex((m) => m.t >= view[25].t);
  near(at(i0), at(i0 + 29)); near(at(i0 + 30) - at(i0), 1, 1e-9);
  for (const i of [i0, i0 + 7, i0 + 31]) near(at(i), trendLevel(d, mins[i].t, g), 1e-9);
  // u nur bei Minutenraster, gehört zur Lage
  assert.equal(cleanDrawing({ ...d, x: 'd' }).u, undefined);
  assert.ok(!sameGeom(d, { ...d, u: 15 }));
});

test('Laufender Handelstag: fester Zeitpunkt im Tagesraster, Anker darauf wandert nicht; Ansicht übernimmt ihn', () => {
  const { closes } = market(5);
  const tn = closes.at(-1).ts;
  const nowA = tn + 16 * H, nowB = tn + 23 * H;
  const gA = dayGrid(closes, nowA), gB = dayGrid(closes, nowB);
  assert.equal(gA.bars.length, 6);
  assert.deepEqual(gA.bars, gB.bars, 'Zeitpunkt des laufenden Tags hängt nicht an der Uhr');
  near(gridX(gA, nowA, true), 5.5); near(gridX(gB, nowB, true), 5.5, 1e-9, 'heute: laufende Kerze');
  near(gridX(gB, nowB + 2 * D, true), gridX(gB, nowB + 2 * D), 1e-9, 'Zukunft: fortgesetzt');
  // Tagesansicht mit laufender Kerze (Zeitpunkt beim Laden): für die Lage der Zeichnungen am festen Zeitpunkt
  const view = [...closes.map((c) => ({ ...c })), { day: 6, ts: nowA - 3 * H, live: true }];
  const av = anchorView(view, gA);
  assert.equal(av.at(-1).ts, gA.bars.at(-1).ts);
  assert.equal(view.at(-1).ts, nowA - 3 * H, 'Kerzen des Charts bleiben unverändert');
  // Anker auf der laufenden Kerze: gleiche Lage in Ansicht und Raster, auch Stunden später
  const t = Math.round(timeOfX(av, 5.5));
  near(xOfTime(av, t), 5.5); near(gridX(gB, t), 5.5);
  assert.equal(anchorView(view, dayGrid(closes)), view, 'ohne laufenden Tag nichts zu tun');
});

test('Raster für den Browser: verpackt und entpackt verlustfrei, neuere Kerzen hängen sich an', () => {
  const { closes, mins } = market(4, 1);
  const cs = mins.filter((m, i) => i % 7 !== 3);   // Minuten ohne Abschluss
  const pk = packGrid(closes, cs.slice(0, -20), M, true);
  assert.ok(pk.c.length < cs.length / 3, 'Läufe statt einzelner Zeiten');
  const now = closes.at(-1).ts + 2 * H;
  const u = unpackGrid(JSON.parse(JSON.stringify(pk)), cs, now);
  assert.deepEqual(u.c.bars.map((b) => b.t), cs.map((b) => b.t));
  assert.deepEqual(u.d.bars.slice(0, -1).map((b) => b.ts), closes.map((b) => b.ts));
  assert.equal(u.d.live, now);
  assert.equal(unpackGrid(null), null);
});

test('Server und Browser rechnen dieselbe Linie: Alarm löst am gezeichneten Linienkurs aus (Tagesraster mit Wochenende)', async () => {
  const clock = { t: Date.UTC(2026, 10, 16, 12, 0) };   // Montag Mittag
  const sent = [];
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ct-'))), now: () => clock.t, sendTo: (pid, m) => sent.push(m) });
  g.market.phase = 'continuous';
  g.day = 30;
  const p = (await g.register({ name: 'Linienprobe', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  // Handelsschlüsse Mo 2.11. bis Fr 13.11. (zwei Wochenenden), heute laufender Tag
  const ts = []; for (let k = 0; k < 12; k++) { const t = Date.UTC(2026, 10, 2 + k, 16, 30); const wd = new Date(t).getUTCDay(); if (wd && wd < 6) ts.push(t); }
  ts.forEach((t, i) => g.store.recordBar({ symbol: 'NRDW', day: 20 + i, ts: t, o: 100, h: 100, l: 100, c: 100, v: 1 }));
  const d = { id: 'trsrv1', k: 'trend', a: { t: ts[0], p: 100 }, b: { t: ts[1], p: 100.5 }, x: 'd', al: { dir: 'up' } };   // +0,5 € je Tag
  // was der Browser zeichnet: Raster aus chart (grid: true), am laufenden Tag
  const grids = unpackGrid(JSON.parse(JSON.stringify(chartGrid(g, s))), [], clock.t);
  const drawn = trendLevel(d, clock.t, gridFor(d, grids));
  near(drawn, 100 + 0.5 * ts.length, 1e-9, 'heute = Kerze nach dem letzten Schluss');
  s.last = drawn - 0.2;
  g.draw.save(p, 'NRDW', [d]);
  g.draw.check();
  s.last = drawn + 0.2;
  g.draw.check();
  const al = sent.filter((x) => x.type === 'alert');
  assert.equal(al.length, 1);
  near(al[0].target, Math.round(drawn * 100) / 100, 1e-9, 'Alarm bei der gezeichneten Linie');
  // Treffer auf dem Linienzug (Bildschirm) statt auf der Geraden zwischen den Ankern
  const zug = [[0, 50], [100, 50], [101, 10], [200, 10]];
  const S = { X: (t) => t, Y: (q) => q, w: 300, path: () => zug };
  const dd = { k: 'trend', a: { t: 0, p: 50 }, b: { t: 200, p: 10 } };
  assert.equal(hitDrawing(dd, 150, 12, S), 'body');
  assert.equal(hitDrawing(dd, 150, 30, S), null, 'Gerade der Anker wäre hier, der Linienzug nicht');
});

test('MA 20, MA 50 und Bollinger mit Vorlauf: Linien ab dem linken Rand, gleich der Rechnung über die ganze Reihe', () => {
  const all = Array.from({ length: 90 }, (_, i) => ({ t: i, o: 1, h: 1, l: 1, c: 100 + Math.sin(i / 3) * 5 + i * 0.1 }));
  const warm = all.slice(0, 60), bars = all.slice(60);
  const I = indicatorsInto(indState(), bars, warm, { ma20: true, ma50: true, bb: true });
  const ma50 = smaInto(all, 50), ma20 = smaInto(all, 20), bb = bollingerInto(all, 20, 2);
  assert.equal(I.ma50.a.length, 30);
  for (let i = 0; i < 30; i++) {
    near(I.ma50.a[i], ma50[60 + i]); near(I.ma20.a[i], ma20[60 + i]);
    near(I.bb.a.up[i], bb.up[60 + i]); near(I.bb.a.lo[i], bb.lo[60 + i]);
  }
  assert.ok(Number.isFinite(I.ma50.a[0]), 'MA 50 schon an der ersten gezeigten Kerze');
  // neue Kerze: nur fortgeschrieben (gleicher Vorlauf), Ergebnis wie neu gerechnet
  const more = [...bars, { t: 90, o: 1, h: 1, l: 1, c: 120 }];
  I.ma50.from = I.ma20.from = I.bb.from = bars.length - 1;
  indicatorsInto(I, more, warm, { ma20: true, ma50: true, bb: true });
  near(I.ma50.a[30], smaInto([...all, more.at(-1)], 50)[90]);
  // anderer Vorlauf: alles neu
  const I2 = indicatorsInto(indState(), bars, warm.slice(-30), { ma50: true });
  near(I2.ma50.a[29], ma50[89]); assert.ok(Number.isNaN(I2.ma50.a[18]) && Number.isFinite(I2.ma50.a[19]), 'mit 30 Kerzen Vorlauf ab der 20. Kerze');
  assert.equal(I2.have, 60);
  // zu wenig Kerzen auch mit Vorlauf: Hinweis wie bei den Unterfenstern
  assert.equal(indNote({ ma50: true }, 32), 'zu wenig Kerzen für MA50 (32 da, 50 nötig)');
  assert.equal(indNote({ ma20: true, ma50: true, bb: true }, 12), 'zu wenig Kerzen für MA20 und Bollinger (12 da, 20 nötig), MA50 (50 nötig)');
  assert.equal(indNote({ ma20: true, ma50: false }, 30), '');
  assert.equal(indNote({ ma50: true }, 50), '');
});
