import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cr-'));
const { aggregate, aggregateCandles, pickLevel, rangeDays, buildRange, MAX_BARS } = await import('./chartrange.js');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

settings.news.enabled = false;
const HYBRID = { daysPerYear: 84, quarterDays: 21, candleMs: 60_000, timeMode: 'hybrid' };
const REAL = { daysPerYear: 252, quarterDays: 63, candleMs: 60_000, timeMode: 'realtime' };
const T0 = Date.UTC(2026, 0, 5, 16, 30);
const bars = (n, start = 1) => Array.from({ length: n }, (_, i) => {
  const d = start + i, c = 100 + Math.sin(d / 7) * 10 + d * 0.1;
  return { day: d, ts: T0 + d * 86_400_000, o: c - 0.5, h: c + 1, l: c - 1.5, c, v: 1000 + d };
});

test('Zeiträume in Handelstagen je Zeitmodus', () => {
  assert.deepEqual(['1T', '1W', '1M', '1Q', '1J', 'Max'].map((r) => rangeDays(r, HYBRID)), [0, 5, 7, 21, 84, null]);
  assert.deepEqual(['1M', '1Q', '1J'].map((r) => rangeDays(r, REAL)), [21, 63, 252]);
  assert.equal(rangeDays('1M', { daysPerYear: 32, quarterDays: 8 }), 5, 'Turbo: 1M mindestens 5 Tage');
  assert.throws(() => rangeDays('5J', HYBRID), /Zeitraum/);
});

test('Aggregation: Wochenkerzen mit OHLCV und stabilen Blockgrenzen', () => {
  const b = bars(12);
  const w = aggregate(b, 5);
  assert.equal(w.length, 3);
  assert.deepEqual([w[0].day, w[0].dayTo, w[1].day, w[1].dayTo, w[2].day, w[2].dayTo], [1, 5, 6, 10, 11, 12]);
  const first = b.slice(0, 5);
  assert.equal(w[0].o, first[0].o);
  assert.equal(w[0].c, first[4].c);
  assert.equal(w[0].h, Math.max(...first.map((x) => x.h)));
  assert.equal(w[0].l, Math.min(...first.map((x) => x.l)));
  assert.equal(w[0].v, first.reduce((a, x) => a + x.v, 0));
  // Start mitten in einer Woche: Block 6–10 bleibt Block 6–10
  const w2 = aggregate(b.slice(7), 5);
  assert.deepEqual(w2.map((x) => [x.day, x.dayTo]), [[8, 10], [11, 12]]);
  // laufender Tag: vPrev = Volumen ohne den laufenden Tag
  const live = [...b.slice(0, 11), { ...b[11], live: true }];
  const w3 = aggregate(live, 5);
  assert.equal(w3[2].live, true);
  assert.equal(w3[2].vPrev, b[10].v);
});

test('Stufenwahl: höchstens MAX_BARS Balken', () => {
  assert.equal(pickLevel(bars(150), HYBRID).level, 'day');
  const w = pickLevel(bars(400), HYBRID);
  assert.equal(w.level, 'week');
  assert.ok(w.bars.length <= MAX_BARS);
  const m = pickLevel(bars(2000), REAL);
  assert.equal(m.level, 'month');
  assert.equal(m.days, 21);
  assert.ok(m.bars.length <= MAX_BARS && m.bars.length >= 90);
  const y = pickLevel(bars(20000), HYBRID);
  assert.ok(y.bars.length <= MAX_BARS);
});

test('Minutenkerzen werden zu Mehr-Minuten-Kerzen zusammengefasst', () => {
  const cs = Array.from({ length: 480 }, (_, i) => ({ t: T0 + i * 60_000, o: 10, h: 11 + (i % 7), l: 9, c: 10 + i / 100, v: 1 }));
  const { bars: b, mins } = aggregateCandles(cs, 60_000);
  assert.ok(b.length <= MAX_BARS);
  assert.ok(mins > 1);
  assert.equal(b.reduce((a, x) => a + x.v, 0), 480, 'Volumen bleibt erhalten');
  assert.equal(b[b.length - 1].c, cs[cs.length - 1].c);
});

test('buildRange: Zeitraum, Basis, „Daten seit Tag N“ und laufender Tag', () => {
  const stored = bars(30);
  const stock = { last: 120, open: 118, high: 121, low: 117, volume: 500, prevClose: stored[29].c, candles: [] };
  const r = buildRange({ range: '1Q', cfg: HYBRID, day: 31, phase: 'continuous', stock, stored, now: T0 });
  assert.equal(r.level, 'day');
  assert.equal(r.wantFrom, 11);
  assert.equal(r.from, 11);
  assert.equal(r.to, 31);
  assert.equal(r.bars.length, 21);
  assert.equal(r.base, stored[9].c, 'Basis = Schluss vor dem Zeitraum');
  assert.equal(r.bars[r.bars.length - 1].live, true);
  assert.equal(r.bars[r.bars.length - 1].c, 120);
  assert.equal(r.partial, false);
  // zu wenig Daten: 1J will 84 Tage, es gibt 30 (+ heute)
  const j = buildRange({ range: '1J', cfg: HYBRID, day: 31, phase: 'closed', stock, stored, now: T0 });
  assert.equal(j.partial, true);
  assert.equal(j.from, 1);
  assert.equal(j.bars.length, 30, 'nach Schluss kein laufender Balken');
  assert.equal(j.base, stored[0].o, 'ohne Vortag: Eröffnung des ersten Tages');
  // gar keine Daten
  const e = buildRange({ range: '1M', cfg: HYBRID, day: 1, phase: 'preopen', stock, stored: [], now: T0 });
  assert.equal(e.bars.length, 0);
  assert.equal(e.from, null);
  // 1T: nur Kerzen seit dem letzten Schluss
  const cs = [{ t: stored[29].ts - 120_000, o: 1, h: 1, l: 1, c: 1, v: 1 }, { t: stored[29].ts + 60_000, o: 2, h: 2, l: 2, c: 2, v: 1 }];
  const d = buildRange({ range: '1T', cfg: HYBRID, day: 31, phase: 'continuous', stock: { ...stock, candles: cs }, stored, now: T0 });
  assert.equal(d.level, 'minute');
  assert.deepEqual(d.bars.map((x) => x.c), [2]);
});

test('buildRange 1W: Intraday, wenn die Minutenkerzen den Zeitraum abdecken, sonst Tageskerzen', () => {
  const stored = bars(10);
  const ms = 10_000;
  const cfg = { daysPerYear: 32, quarterDays: 8, candleMs: ms, timeMode: 'turbo' };
  const stock = { last: 101, open: 100, high: 102, low: 99, volume: 5, prevClose: 100, candles: [] };
  // keine ausreichende Historie → Tageskerzen
  const short = { ...stock, candles: [{ t: stored[9].ts + ms, o: 1, h: 1, l: 1, c: 1, v: 1 }] };
  const a = buildRange({ range: '1W', cfg, day: 11, phase: 'continuous', stock: short, stored, now: T0 });
  assert.equal(a.level, 'day');
  assert.equal(a.bars.length, 5);
  // Historie reicht bis vor den Zeitraum → Minutenkerzen mit Tageszuordnung
  const t0 = stored[5].ts - 5 * ms;
  const cs = Array.from({ length: Math.ceil((stored[9].ts + 60 * ms - t0) / (ms * 100)) }, (_, i) => ({ t: t0 + i * ms * 100, o: 1, h: 2, l: 0.5, c: 1 + i / 1000, v: 1 }));
  const b = buildRange({ range: '1W', cfg, day: 11, phase: 'continuous', stock: { ...stock, candles: cs }, stored, now: T0 });
  assert.equal(b.level, 'minute');
  assert.ok(b.bars.length > 5 && b.bars.length <= MAX_BARS);
  assert.ok(b.bars.every((x) => x.t >= stored[5].ts), 'nur Kerzen nach dem Schluss vor dem Zeitraum');
  assert.equal(b.bars[0].day, 7);
  assert.equal(b.bars[b.bars.length - 1].day, 11);
  assert.equal(b.base, stored[5].c);
});

test('Game.chartRange liest alle gespeicherten Tage (ohne 120er-Grenze)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-crg-'));
  const store = new Store(dir);
  for (const b of bars(260)) store.recordBar({ symbol: 'NVLT', ...b });
  const g = new Game({ store, now: () => T0 });
  g.day = 261;
  const max = g.chartRange('NVLT', 'Max');
  assert.equal(max.from, 1);
  assert.ok(max.bars.length <= MAX_BARS);
  assert.notEqual(max.level, 'day');
  assert.equal(max.bars.reduce((a, x) => a + x.v, 0), bars(260).reduce((a, x) => a + x.v, 0), 'kein Tag verloren');
  const j = g.chartRange('NVLT', '1J');
  assert.equal(j.days, g.cfg.daysPerYear);
  assert.equal(j.level, 'day');
  assert.throws(() => g.chartRange('XXX', '1M'), /Unbekannt/);
  assert.throws(() => g.chartRange('NVLT', 'foo'), /Zeitraum/);
  store.close();
});
