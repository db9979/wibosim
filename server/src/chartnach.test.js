// Nacharbeiten am Chart-Paket: Unterfenster mit Vorlauf (MACD-Signallinie auch im kurzen 1J), Hinweis bei zu wenig
// Kerzen, Linienalarm einer Trendlinie auf demselben Kerzenraster wie die gezeichnete Linie (Nacht- und Wochenendlücken),
// kompakte Auswahlleiste am Handy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { oscPanes, macdOf, oscNeed } from '../public/js/chartosc.js';
import { linePriceAt, xOfTime, cleanDrawing, gridOf, mergeDrawings } from '../public/js/chartdraw.js';
import { buildRange, warmDays, WARM_BARS, aggregate } from './chartrange.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const C = (closes) => closes.map((c) => ({ o: c, h: c + 0.5, l: c - 0.5, c }));
const wave = (n, k = 0) => C(Array.from({ length: n }, (_, i) => 100 + Math.sin((i + k) / 3) * 6 + i * 0.05));

test('Unterfenster mit Vorlauf: MACD-Signallinie über alle 32 Kerzen, gleich der Rechnung über die ganze Reihe', () => {
  const all = wave(120), warm = all.slice(0, 88), bars = all.slice(88);
  const cfg = { macd: { on: true }, rsi: { on: true } };
  const [rsi, macd] = oscPanes(bars, cfg, warm);
  assert.equal(macd.key, 'macd');
  for (const s of macd.series) assert.equal(s.vals.length, 32, 'nur die gezeigten Kerzen');
  const sig = macd.series.find((s) => s.label === 'Signal').vals;
  assert.ok(sig.every(Number.isFinite), 'Signallinie über den ganzen Zeitraum');
  const full = macdOf(all);
  sig.forEach((v, i) => near(v, full.signal[88 + i]));
  assert.equal(macd.note, undefined);
  assert.ok(rsi.series[0].vals.every(Number.isFinite));
  // ohne Vorlauf (wie bisher): Signallinie leer, dafür ein Hinweis
  const bare = oscPanes(bars, cfg).find((p) => p.key === 'macd');
  assert.ok(bare.series.find((s) => s.label === 'Signal').vals.every((v) => !Number.isFinite(v)));
  assert.match(bare.note, /^zu wenig Kerzen für MACD-Signallinie \(32 da, 34 nötig\)$/);
  // gar nichts zu rechnen: Hinweis nennt das ganze Fenster
  const tiny = oscPanes(wave(6), { rsi: { on: true }, stoch: { on: true } });
  assert.match(tiny[0].note, /zu wenig Kerzen für RSI \(6 da, 15 nötig\)/);
  assert.match(tiny[1].note, /zu wenig Kerzen für Stochastik \(6 da, 16 nötig\)/);
  assert.deepEqual(oscNeed('macd', { macd: { f: 12, s: 26, sig: 9 } }), { MACD: 26, Signal: 34 });
  // kaputte Vorlauf-Kerzen fallen weg, statt die Rechnung zu vergiften
  const dirty = oscPanes(bars, cfg, [...warm, { c: NaN }, null]).find((p) => p.key === 'macd');
  dirty.series.find((s) => s.label === 'Signal').vals.forEach((v, i) => near(v, full.signal[88 + i]));
});

test('buildRange mit warm: Kerzen derselben Stufe vor dem Zeitraum, höchstens WARM_BARS', () => {
  const cfg = { daysPerYear: 32, quarterDays: 8, candleMs: 10_000, timeMode: 'turbo' };
  const T0 = Date.UTC(2026, 0, 5, 16, 30);
  const stored = Array.from({ length: 300 }, (_, i) => ({ day: i + 1, ts: T0 + i * 86_400_000, o: 100, h: 101, l: 99, c: 100 + (i % 7), v: 10 }));
  const stock = { last: 104, open: 100, high: 105, low: 99, volume: 5, prevClose: 103, candles: [] };
  const r = buildRange({ range: '1J', cfg, day: 301, phase: 'closed', stock, stored, now: T0, warm: true });
  assert.equal(r.level, 'day');
  assert.equal(r.bars.length, 32);
  assert.equal(r.warm.length, WARM_BARS);
  assert.equal(r.warm.at(-1).day, r.from - 1, 'Vorlauf endet direkt vor dem Zeitraum');
  assert.equal(buildRange({ range: '1J', cfg, day: 301, phase: 'closed', stock, stored, now: T0 }).warm, undefined, 'nur auf Wunsch');
  // gebündelte Stufe (Max mit vielen Tagen hat keinen Vorlauf; 1J mit 400 Tagen je Jahr: Wochenkerzen)
  const big = { daysPerYear: 400, quarterDays: 100, candleMs: 60_000, timeMode: 'hybrid' };
  const many = Array.from({ length: 1400 }, (_, i) => ({ day: i + 1, ts: T0 + i * 86_400_000, o: 100, h: 101, l: 99, c: 100, v: 1 }));
  const w = buildRange({ range: '1J', cfg: big, day: 1401, phase: 'closed', stock, stored: many, now: T0, warm: true });
  assert.equal(w.level, 'week');
  assert.ok(w.warm.length > 100 && w.warm.every((b) => b.day < w.from));
  assert.ok(w.warm.every((b) => b.n <= 5));
  assert.ok(warmDays(400, big) >= WARM_BARS * 5, 'genug Tage für den Vorlauf laden');
  assert.equal(warmDays(0, big), 0); assert.equal(warmDays(null, big), 0);
  assert.equal(buildRange({ range: 'Max', cfg, day: 301, phase: 'closed', stock, stored, now: T0, warm: true }).warm, undefined);
  assert.deepEqual(aggregate([], 5), []);
});

test('Trendlinie über Kerzen: Linienkurs folgt den Kerzenpositionen wie die gezeichnete Linie (Lücken zählen nicht)', () => {
  const M = 60_000, night = 16 * 3_600_000, T = 1.7e12;
  // erster Handelstag: 10 Minutenkerzen, dann Nacht, zweiter Tag: 10 Kerzen
  const bars = [...Array.from({ length: 10 }, (_, i) => ({ t: T + i * M })), ...Array.from({ length: 10 }, (_, i) => ({ t: T + 9 * M + night + (i + 1) * M }))];
  const d = cleanDrawing({ id: 'tr0001', k: 'trend', a: { t: T, p: 100 }, b: { t: T + 9 * M, p: 109 }, x: 'c' });
  assert.equal(d.x, 'c');
  // so zeichnet der Chart: gerade Linie in Bildschirm-x = Kerzenposition
  const drawn = (t) => { const ax = xOfTime(bars, d.a.t), bx = xOfTime(bars, d.b.t); return d.a.p + ((d.b.p - d.a.p) * (xOfTime(bars, t) - ax)) / (bx - ax); };
  for (const t of [bars[10].t, bars[15].t, bars[19].t, bars[19].t + 3 * M]) near(linePriceAt(d, t, bars), drawn(t), 1e-9);
  near(linePriceAt(d, bars[10].t, bars), 110, 1e-9);
  assert.ok(linePriceAt(d, bars[10].t) > 1000, 'zeitlinear liefe die Linie über die Nacht davon');
  // Raster aus den Kerzen des Charts; nur Trendlinien tragen es, und es gehört zur Lage
  assert.equal(gridOf(bars), 'c'); assert.equal(gridOf([{ day: 3, ts: 5 }]), 'd');
  assert.equal(cleanDrawing({ id: 'hl0001', k: 'hline', a: { t: 1, p: 5 }, x: 'c' }).x, undefined);
  assert.equal(cleanDrawing({ id: 'tr0002', k: 'trend', a: { t: 1, p: 5 }, b: { t: 2, p: 6 }, x: 'z' }).x, undefined);
  const armed = { ...d, al: { dir: 'up', st: 'fired' } };
  assert.equal(mergeDrawings([armed], [{ ...armed, x: 'd', al: { dir: 'up' } }])[0].al.st, 'armed', 'anderes Raster: Alarm neu scharf');
});

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cn-'));
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: (pid, m) => { sent.push({ pid, ...m }); } });
  g.market.phase = 'continuous';
  return { g, sent, clock };
}

test('Linienalarm einer Trendlinie: löst dort aus, wo die Linie im Chart liegt – nicht zeitlinear über die Nacht', async () => {
  const { g, sent, clock } = setup();
  const p = (await g.register({ name: 'Linienzieherin', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  const M = 60_000, night = 16 * 3_600_000, t0 = clock.t - 2 * night;
  // Minutenkerzen: zehn am Vortag, Nacht, fünf heute; die Linie steigt um 1 € je Kerze
  s.candles = [...Array.from({ length: 10 }, (_, i) => ({ t: t0 + i * M, o: 100, h: 100, l: 100, c: 100, v: 1 })),
    ...Array.from({ length: 5 }, (_, i) => ({ t: t0 + 9 * M + night + (i + 1) * M, o: 100, h: 100, l: 100, c: 100, v: 1 }))];
  clock.t = s.candles.at(-1).t + Math.min(30_000, g.cfg.candleMs / 2);   // in der letzten Kerze: Linie bei 114 (Kerzenmitte wie im Chart)
  s.last = 112;
  g.draw.save(p, 'NRDW', [{ id: 'trnach', k: 'trend', a: { t: t0, p: 100 }, b: { t: t0 + 9 * M, p: 109 }, x: 'c', al: { dir: 'up' } }]);
  g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 0, 'noch unter der Linie');
  s.last = 116;
  g.draw.check();
  const al = sent.filter((x) => x.type === 'alert');
  assert.equal(al.length, 1, 'über die gezeichnete Linie gestiegen: Alarm');
  const { linePriceAt: lp } = await import('../public/js/chartdraw.js');
  const want = lp({ k: 'trend', a: { t: t0, p: 100 }, b: { t: t0 + 9 * M, p: 109 } }, clock.t, s.candles);
  assert.ok(Math.abs(want - 114) < 0.1 && Math.abs(al[0].target - want) < 0.01, `Linienkurs ${al[0].target}, erwartet ${want}`);
  // ältere Zeichnung ohne Raster: Minutenkerzen reichen bis zum Anker, also dasselbe Raster
  s.last = 112;
  g.draw.save(p, 'NRDW', [{ id: 'trlegc', k: 'trend', a: { t: t0, p: 100 }, b: { t: t0 + 9 * M, p: 109 }, al: { dir: 'up' } }]);
  s.last = 116;
  g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 2);
});

test('Linienalarm auf Tageskerzen: laufender Handelstag ist die nächste Kerze, Wochenenden zählen nicht', async () => {
  const { g, sent, clock } = setup();
  const p = (await g.register({ name: 'Tageslinie', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  const D = 86_400_000;
  g.day = 20;
  // fünf gespeicherte Handelstage, dazwischen ein Wochenende (drei Tage Abstand)
  const days = [1, 2, 3, 6, 7].map((k, i) => ({ symbol: 'NRDW', day: 15 + i, ts: clock.t - (9 - k) * D, o: 100, h: 100, l: 100, c: 100, v: 1 }));
  for (const b of days) g.store.recordBar(b);
  s.last = 103;
  // Linie durch den ersten und zweiten gespeicherten Tag: +1 € je Tageskerze; heute (sechste Kerze) also 105
  g.draw.save(p, 'NRDW', [{ id: 'trday1', k: 'trend', a: { t: days[0].ts, p: 100 }, b: { t: days[1].ts, p: 101 }, x: 'd', al: { dir: 'up' } }]);
  g.draw.check();
  s.last = 106;
  g.draw.check();
  const al = sent.filter((x) => x.type === 'alert');
  assert.equal(al.length, 1);
  assert.ok(Math.abs(al[0].target - 105) < 1e-6, `Linienkurs ${al[0].target}`);
});

test('Auswahlleiste: am Handy schmal unten, nur Symbole mit Beschriftung für Screenreader; leere Fläche schließt sie', () => {
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const mob = css.slice(css.indexOf('/* Auswahlleiste am Handy'));
  assert.match(mob, /\.cc-sel \{ top: auto; bottom: calc\(var\(--cc-plot-b, 22px\) \+ 3px\);/, 'über der Kursflächen-Unterkante, nicht über Ereignisleiste und Zeitachse');
  assert.match(mob, /\.cc-sel-k, \.cc-sel-t, \.cc-sel \.cc-al-st \{ position: absolute !important;/);
  const js = fs.readFileSync(new URL('../public/js/charttools.js', import.meta.url), 'utf8');
  for (const l of ['Farbe wechseln', 'Zeichnung löschen', 'Auswahl aufheben', 'Alarm neu scharf stellen']) assert.ok(js.includes(`'${l}'`) || js.includes(`"${l}"`), l);
  assert.match(js, /if \(x > G\.plotW \|\| y > G\.plotH\) \{ if \(this\.sel && !this\.tool\) this\.select\(null\); return; \}/);
  assert.match(js, /if \(this\.sel\) this\.select\(null\);\n  \}/, 'Tippen ins Leere der Kursfläche hebt die Auswahl auf');
  const help = fs.readFileSync(new URL('../public/js/helptext.js', import.meta.url), 'utf8');
  assert.match(help, /Nächte und Wochenenden ohne Kerzen schieben sie nicht weiter/);
  assert.doesNotMatch(help, /rechnet der Server mit der Zeit weiter/);
});
