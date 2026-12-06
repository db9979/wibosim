// Lasttest-Skript (scripts/loadtest.mjs): Auswertung und ein kurzer echter Lauf; dazu die Engpass-Korrektur in fmt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pct, stats, parseMetrics, histDiff, parseProcStat, thinkMs, pick, formatReport, run } from '../scripts/loadtest.mjs';
import { fmt } from './util.js';

test('Lasttest: Perzentile und Kennzahlen', () => {
  assert.equal(pct([], 50), null);
  const a = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(pct(a, 50), 50);
  assert.equal(pct(a, 95), 95);
  assert.equal(pct(a, 100), 100);
  const s = stats([3, 1, 2]);
  assert.deepEqual([s.n, s.avg, s.p50, s.max], [3, 2, 2, 3]);
});

test('Lasttest: /metrics mit Histogramm auslesen und Fenster bilden', () => {
  const t0 = parseMetrics('# TYPE x gauge\nwibosim_ticks_total 10\nwibosim_tick_duration_ms_bucket{le="10"} 5\nwibosim_tick_duration_ms_bucket{le="50"} 9\nwibosim_tick_duration_ms_bucket{le="+Inf"} 10\nwibosim_tick_duration_ms_sum 200\nwibosim_tick_duration_ms_count 10\n');
  assert.equal(t0.wibosim_ticks_total, 10);
  assert.equal(t0['wibosim_tick_duration_ms_bucket{le="50"}'], 9);
  const t1 = parseMetrics('wibosim_tick_duration_ms_bucket{le="10"} 55\nwibosim_tick_duration_ms_bucket{le="50"} 104\nwibosim_tick_duration_ms_bucket{le="+Inf"} 110\nwibosim_tick_duration_ms_sum 1700\nwibosim_tick_duration_ms_count 110\n');
  const h = histDiff(t0, t1, 'wibosim_tick_duration_ms');
  assert.equal(h.count, 100);
  assert.equal(h.avg, 15);
  assert.equal(h.p50, 10);                 // genau an der Grenze des ersten Buckets
  assert.ok(h.p95 > 10 && h.p95 <= 50);
  assert.deepEqual(h.over, { 10: 50, 50: 5 });
  assert.equal(histDiff(t1, t1, 'wibosim_tick_duration_ms'), null);
});

test('Lasttest: CPU-Zeit aus /proc/<pid>/stat (Name mit Leerzeichen und Klammern)', () => {
  const line = '1234 (node (x) y) S 1 1234 1234 0 -1 4194560 100 0 0 0 250 75 0 0 20 0 11 0 100 0 0';
  assert.equal(parseProcStat(line), 325);
});

test('Lasttest: Denkpausen unregelmäßig, aber begrenzt; gewichtete Auswahl', () => {
  for (const r of [0, 0.5, 0.999999]) {
    const t = thinkMs(4000, () => r);
    assert.ok(t >= 600 && t <= 16000, String(t));
  }
  assert.equal(pick([['a', 1], ['b', 0]], () => 0.99), 'a');
  assert.equal(pick([['a', 1], ['b', 3]], () => 0.5), 'b');
});

test('fmt: gleiche Ausgabe wie toLocaleString (mit echtem Minus, ohne „−0,00“), auch für Nicht-Zahlen', () => {
  for (const x of [0, -0, 1, 1234567.891, -0.005, -12.5, 0.125, 1e21, NaN, Infinity, -Infinity]) {
    assert.equal(fmt(x), x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'negative' }).replace(/^-(?=\d)/, '\u2212'));
  }
  assert.equal(fmt(-12.5), '\u221212,50');
  assert.equal(fmt('12.5'), '12.5');
});

test('Lasttest: kurzer echter Lauf gegen einen eigenen Server', { timeout: 90_000 }, async () => {
  const r = await run({ players: 3, guests: 1, duration: 4, warmup: 1, think: 400, mode: 'turbo' });
  assert.equal(r.players, 3);
  assert.ok(r.requests.total > 5, `nur ${r.requests.total} Anfragen`);
  assert.equal(r.requests.timeouts, 0);
  assert.equal(r.disconnects, 0);
  assert.ok(r.latencyAll.n > 0);
  assert.ok(r.tick.serverMs?.count >= 2, 'Takt-Histogramm aus /metrics');
  assert.equal(r.tickMs, 1000);
  assert.ok(r.bytesPerClientSec > 1000);
  assert.ok(r.push.market?.n > 0 || r.push.mkd?.n > 0, 'Marktdaten (volle Liste oder Delta-Takt)');
  assert.equal(r.gaps, 0, 'Delta-Takt ohne Lücken');
  if (process.platform === 'linux') { assert.ok(r.cpu); assert.ok(r.mem.max > 0); }
  assert.ok(r.disk.after.total > 0);
  const text = formatReport(r);
  assert.match(text, /Antwortzeiten je Befehl/);
  assert.match(text, /Schätzung Raspberry Pi/);
});
