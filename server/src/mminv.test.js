// Lagerbestand des Market Makers baut sich im Handel ab (economy.js decayMmInv, docs/BALANCING.md Abschnitt 62)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { decayMmInv } = await import('./economy.js');
const { mmSkew, MM_SKEW_LOTS_STOCK } = await import('./bots.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0, agmEnabled: false, recallsEnabled: false });
settings.news.enabled = false;

const RANDOM = Math.random;
const HL0 = settings.game.mmInvHalfLifeDays;
afterEach(() => { Math.random = RANDOM; settings.game.mmInvHalfLifeDays = HL0; });
function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

test('decayMmInv: Halbwertszeit, 0 = nie, Rest unter einem halben Stück fällt weg', () => {
  const s = { mmInv: 10_000 };
  decayMmInv(s, 0.5, 0.5);
  assert.ok(Math.abs(s.mmInv - 5000) < 1e-6);
  decayMmInv(s, 0.25, 0.5); decayMmInv(s, 0.25, 0.5);
  assert.ok(Math.abs(s.mmInv - 2500) < 1e-6, 'in Teilschritten gleich');
  const n = { mmInv: -8000 };
  decayMmInv(n, 1, 0.5);
  assert.ok(Math.abs(n.mmInv + 2000) < 1e-6, 'Leerbestand ebenso');
  const z = { mmInv: 4000 };
  decayMmInv(z, 5, 0);
  assert.equal(z.mmInv, 4000, 'Halbwertszeit 0: kein Abbau');
  const t = { mmInv: 0.6 };
  decayMmInv(t, 0.5, 0.5);
  assert.equal(t.mmInv, 0);
});

test('Preisdruck gering: Lagerabschlag sinkt je Handelsstunde höchstens um rund 0,06 % (unter einer Runde Spanne + Gebühren)', () => {
  const hl = settings.game.mmInvHalfLifeDays;
  assert.ok(hl >= 0.25 && hl <= 5, `Halbwertszeit ${hl} Handelstage`);
  const hour = 1 / 8.5;   // Handelstag 09:00–17:30
  const s = { kind: 'stock', mmInv: 1e6 };   // weit über der Grenze des Abschlags: der Abschlag fällt erst, wenn er sie unterschreitet
  let worst = 0;
  for (let i = 0; i < 200; i++) {
    const a = mmSkew(s);
    decayMmInv(s, hour, hl);
    worst = Math.max(worst, a - mmSkew(s));
  }
  const cap = 0.004;
  assert.ok(worst <= cap * (1 - 2 ** (-hour / hl)) + 1e-12, `größte Änderung je Stunde ${worst}`);
  // eine Runde (Kauf und Verkauf) kostet mindestens die doppelte Taker-Gebühr und die Mindestspanne des Market Makers (2 × 0,04 %)
  const roundTrip = 2 * settings.game.feeRate + 2 * 0.0004;
  assert.ok(worst < roundTrip, `Abbau je Stunde ${worst} < Kosten einer Runde ${roundTrip}`);
});

/** Turbo-Handelstag im fortlaufenden Handel: großer Bestand, n Takte */
function runInv(hl, ticks, seed) {
  Math.random = mulberry32(seed);
  settings.game.mmInvHalfLifeDays = hl;
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mm-'))), now: () => clock.t });
  const step = () => { clock.t += 1000; g.tick(); };
  for (let i = 0; i < 200 && !(g.market.phase === 'continuous' && !g.stocks.get('NVLT').volaEndsAt); i++) step();
  assert.equal(g.market.phase, 'continuous');
  const s = g.stocks.get('NVLT');
  s.mmInv = 1e6;   // Bot-Umsatz eines Takts ist dagegen klein
  let n = 0;
  for (; n < ticks && g.market.phase === 'continuous'; n++) step();
  return { inv: s.mmInv, n };
}

test('im Handel: Bestand baut sich ab (Halbwertszeit), ohne Abbau bleibt er stehen', () => {
  // Turbo: ein Handelstag = 60 Takte, Halbwertszeit 0,25 Tage = 15 Takte
  const a = runInv(0.25, 15, 11);
  const b = runInv(0, 15, 11);
  assert.ok(a.n === 15 && b.n === 15, 'ganz im fortlaufenden Handel');
  assert.ok(Math.abs(b.inv / 1e6 - 1) < 0.02, `ohne Abbau ${b.inv}`);
  assert.ok(a.inv / b.inv > 0.4 && a.inv / b.inv < 0.6, `nach einer Halbwertszeit ${a.inv} (ohne Abbau ${b.inv})`);
});

test('Lagerabschlag: linear im Bestand (Losgrößen), kein Sprung beim Vorzeichenwechsel; Grenze je Klasse', () => {
  const st = (mmInv, last = 100) => ({ kind: 'stock', mmInv, last });
  // vorher: Bestand / 20 000 als Anteil – schon 80 Stück erreichten die Grenze 0,4 %, ein Wechsel von +100 auf −100 Stück sprang um 0,8 %
  assert.ok(Math.abs(mmSkew(st(100)) - mmSkew(st(-100))) < 0.0001, 'Vorzeichenwechsel ohne Sprung');
  assert.ok(Math.abs(mmSkew(st(MM_SKEW_LOTS_STOCK / 2)) - 0.002) < 1e-12, 'halber Bestand = halber Abschlag');
  assert.equal(mmSkew(st(10 * MM_SKEW_LOTS_STOCK)), 0.004, 'Grenze 0,4 %');
  assert.equal(mmSkew(st(-10 * MM_SKEW_LOTS_STOCK)), -0.004);
  // billige Aktie: Bots handeln √(100/Kurs)-mal so viele Stück – gleicher Abschlag je Los
  assert.ok(Math.abs(mmSkew(st(2 * 10_000, 25)) - mmSkew(st(10_000, 100))) < 1e-12);
  // ein großer Minutenumsatz des Market Makers (p99 ≈ 5 000 Stück) bewegt den Abschlag um höchstens 0,01 %
  assert.ok(mmSkew(st(5000)) <= 0.0001 + 1e-12);
  // Rohstoffe, Devisen, Anleihen, Indexfonds (Abschnitt 63): ebenfalls linear, Grenze wie in Abschnitt 58 (0,4 % · vol/0,3).
  // Vorher Bestand / 20 000: 1 000 Stück standen schon an der Grenze, ein Wechsel auf −1 000 sprang um die doppelte Grenze
  const ot = (kind, mmInv, vol, last = 100) => ({ kind, mmInv, vol, last });
  for (const [kind, vol] of [['commodity', 0.3], ['fx', 0.08], ['bond', 0.03], ['etf', 0.2]]) {
    assert.ok(Math.abs(mmSkew(ot(kind, 1000, vol)) - mmSkew(ot(kind, -1000, vol))) < 1e-4, `${kind}: Vorzeichenwechsel ohne Sprung`);
    assert.ok(mmSkew(ot(kind, 5000, vol)) > 0 && mmSkew(ot(kind, -5000, vol)) < 0, `${kind}: Richtung`);
  }
  assert.equal(mmSkew(ot('commodity', 10 * MM_SKEW_LOTS_STOCK, 0.3)), 0.004);
  assert.equal(mmSkew(ot('bond', -10 * MM_SKEW_LOTS_STOCK, 0.03)), -0.0004);
  assert.ok(Math.abs(mmSkew(ot('commodity', MM_SKEW_LOTS_STOCK / 2, 0.15)) - 0.001) < 1e-12, 'Gold: halbe Grenze bei halbem Bestand');
  // Krypto unverändert (Abschnitt 27)
  assert.equal(mmSkew({ kind: 'crypto', mmInv: 50, vol: 0.85 }), 50 / 20_000);
});
