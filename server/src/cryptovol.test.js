// WiboCoin: Minutenkerzen ohne übermäßiges Mikrostruktur-Rauschen (docs/BALANCING.md, Abschnitt 27). Vorher lag die
// realisierte Volatilität aus Minutenkerzen bei rund 300 % p. a. (ausgewiesen 85 %): Der abklingende Market Impact der
// vielen kleinen Bot-Orders und das Springen des Schlusskurses zwischen Geld und Brief machten jede Minute unruhig
// (Spanne je Kerze rund 70 Bp.). Gemessen mit festem Zufall über sechs Stunden (zwei in der Handelszeit, vier abends,
// geschichtet auf einen Werktag hochgerechnet); der 30-Tage-Lauf steht in scripts/cryptovol.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cvt-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const { candleStats, SERVER_DEFAULTS } = await import('../scripts/cryptovol.mjs');
settings.news.enabled = false;
const TZ = settings.game.timezone;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** sechs Stunden ab Montag 15:30 mit den Standardwerten des Servers; liefert die Minutenkerzen von WIBC */
function run(seed) {
  const realNow = Date.now, realRnd = Math.random;
  const saved = { ...settings.game };
  try {
    Math.random = mulberry32(seed);
    const clock = { t: zonedTs(2027, 1, 4, 15, 30, TZ) };
    Date.now = () => clock.t;
    Object.assign(settings.game, SERVER_DEFAULTS);
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cvt-g-'))), now: () => clock.t });
    const bars = new Map();
    for (const end = clock.t + 6 * 3_600_000; clock.t < end;) {
      clock.t += g.market.phase !== 'closed' ? settings.game.tickMs : settings.game.tickClosedMs;
      g.tick();
      g.ex.pendingTrades.length = 0;
      g.drainChanged();
      const s = g.stocks.get('WIBC'), c = s.candles[s.candles.length - 1];
      if (c) bars.set(c.t, { ...c });
    }
    return { bars: [...bars.values()].sort((a, b) => a.t - b.t), closeAt: zonedTs(2027, 1, 4, 17, 35, TZ) };
  } finally {
    Date.now = realNow; Math.random = realRnd;
    Object.assign(settings.game, saved);
  }
}

test('Kennzahlen aus Minutenkerzen: Vola, große Tage, Docht/Körper', () => {
  // zwei Tage à 1440 Minuten, je +0,1 % je Minute ohne Dochte → Tagesrendite e^1,44 − 1
  const t0 = Date.UTC(2027, 0, 4);
  const bars = Array.from({ length: 2880 }, (_, i) => { const o = 100 * 1.001 ** i, c = o * 1.001; return { t: t0 + i * 60_000, o, h: c, l: o, c }; });
  const st = candleStats(bars, (t) => new Date(t).toISOString().slice(0, 10));
  assert.ok(Math.abs(st.vol - Math.log(1.001) * Math.sqrt(1440 * 365) * Math.sqrt(2879 / 2880)) < 1e-6);
  assert.equal(st.days, 2);
  assert.equal(st.big, 1, 'beide Tage > 15 %');
  assert.equal(st.wick, 0);
  // Docht doppelt so lang wie der Körper
  const w = candleStats([{ t: t0, o: 100, c: 101, h: 102, l: 99 }], () => 'x');
  assert.equal(w.wick, 2);
});

test('WIBC: Minutenvola im Zielband, ruhigere Kerzen, Dochte höchstens anderthalb Körper', (t) => {
  const { bars, closeAt } = run(11);
  assert.ok(bars.length > 300, `zu wenige Minutenkerzen (${bars.length})`);
  const st = candleStats(bars, (t) => new Date(t).toISOString().slice(0, 10));
  // Vola eines Werktags, geschichtet: zwei Stunden Handel stehen für 8,5 h, vier Stunden Abend für 15,5 h
  let qDay = 0, qNight = 0;
  for (let i = 1; i < bars.length; i++) { const r = Math.log(bars[i].c / bars[i - 1].c) ** 2; if (bars[i].t < closeAt) qDay += r; else qNight += r; }
  st.vol = Math.sqrt((qDay * (8.5 / 2) + qNight * (15.5 / 4)) * 365);
  const msg = `Vola ${(st.vol * 100).toFixed(0)} %, Spanne je Kerze ${(st.range * 1e4).toFixed(1)} Bp., Docht/Körper ${st.wick.toFixed(2)}`;
  t.diagnostic(msg);
  assert.ok(st.vol > 1.4 && st.vol < 2.2, `Minutenvola eines Werktags außerhalb des Bands (Ziel ≈ 180 %): ${msg}`);
  assert.ok(st.range < 0.005, `Minutenkerzen zu unruhig (vorher rund 70 Bp. je Kerze): ${msg}`);
  assert.ok(st.wick < 1.5, `Dochte zu lang: ${msg}`);
});
