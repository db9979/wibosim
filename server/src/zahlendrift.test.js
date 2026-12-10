// Balancing Abschnitt 54 (docs/BALANCING.md): Kursdrift nach Quartalszahlen. Der innere Wert einer Computerfirma darf am
// Zahlentag im Mittel nicht springen (erwartete Überraschung läuft über growthAccrual vorher ein, f.beat), und in den Tagen
// vor den Zahlen nicht systematisch fallen (ausgebliebene oder erfolgte Gewinnwarnung, f.wLog). Die Reaktion auf die
// Richtung der Überraschung bleibt. Ereignisstudie im ganzen Spiel: node scripts/zahlendrift.mjs (im Ordner server).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { initFundamentals, dailyFundamentals, fundamentalValue, accruedDividend, expectedBeat, preEarningsLog, streakLog } = await import('./fundamentals.js');
const { SECTORS, TREND_GDP, INFL_TARGET, NEUTRAL_RATE } = await import('./world.js');

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Eine Firma über viele Quartale mit wechselnder Konjunktur (je Quartal AR(1): Wachstum, Stimmung, gelegentlich Rezession).
 * Liefert je Zahlentag: Sprung des inneren Werts am Zahlentag (log.), Änderung in den drei Tagen davor, Überraschung.
 */
function simulate({ quarters = 600, seed = 1, accrual = true, sector = 'tech' } = {}) {
  const rnd = Math.random;
  Math.random = mulberry32(seed);
  try {
    const qd = 63;
    const s = { symbol: 'X', sector, price: 50, growth: 0.05, shares: 1e6, last: 50 };
    s.fund = initFundamentals(s, 0, 0);
    const macro = { gdp: TREND_GDP, inflation: INFL_TARGET, sectorMood: { [sector]: 0 }, regime: 'normal' };
    let gx = 0, mood = 0;
    const ctx = (day) => ({ rateEff: NEUTRAL_RATE, day, quarterDays: qd, growthAccrual: accrual });
    // innerer Wert ohne aufgelaufene Dividende (die fällt am Ex-Tag heraus und wird ausgezahlt) und ohne Aufgeld der
    // Gewinnserie (eigener Mechanismus: Abschlag beim Reißen am Zahlentag, Abklingen dazwischen)
    const val = (day) => Math.log(fundamentalValue(s, ctx(day)) - accruedDividend(s, day, qd)) - streakLog(s.fund);
    const out = [];
    const hist = [];
    for (let day = 1; day <= quarters * qd; day++) {
      const v0 = val(day);
      const evs = dailyFundamentals(s, day, macro, qd, 0);
      const v1 = val(day);
      hist.push(v1 - v0);
      const ev = evs.find((e) => e.kind === 'earnings');
      if (ev) {
        // neue Konjunktur für das nächste Quartal (wirkt ab dem nächsten Tag)
        gx = 0.8 * gx + 0.6 * (Math.random() * 2 - 1) * 1.7;
        mood = Math.max(-1, Math.min(1, 0.8 * mood + 0.25 * (Math.random() * 2 - 1)));
        Object.assign(macro, { gdp: TREND_GDP + gx, sectorMood: { [sector]: mood }, regime: gx < -1.2 ? 'recession' : 'normal' });
        if (day > 8 * qd) {
          const pre = hist.slice(-4, -1).reduce((a, x) => a + x, 0);
          out.push({ jump: v1 - v0, pre, surprise: ev.quarter.surprise, warned: hist.slice(-4, -1).some((x) => x < -0.02) });
        }
      }
    }
    return out;
  } finally { Math.random = rnd; }
}
const mean = (xs) => xs.reduce((a, x) => a + x, 0) / xs.length;
const se = (xs) => { const m = mean(xs); return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1) / xs.length); };

test('Zahlentag: kein mittlerer Sprung des inneren Werts, Reaktion auf die Richtung der Überraschung bleibt', () => {
  const evs = [1, 2, 3].flatMap((seed) => simulate({ seed }));
  const j = evs.map((e) => e.jump);
  assert.ok(evs.length > 1500);
  assert.ok(Math.abs(mean(j)) < Math.max(0.0025, 3 * se(j)), `mittlerer Sprung ${(mean(j) * 100).toFixed(2)} % (± ${(se(j) * 100).toFixed(2)})`);
  const up = evs.filter((e) => e.surprise > 0.03).map((e) => e.jump), down = evs.filter((e) => e.surprise < -0.03).map((e) => e.jump);
  assert.ok(mean(up) > 0.02, `gute Zahlen: ${(mean(up) * 100).toFixed(2)} %`);
  assert.ok(mean(down) < -0.01, `schwache Zahlen: ${(mean(down) * 100).toFixed(2)} %`);
  // ohne den eingepreisten Anteil (wie bis 0.122) sprang der Wert im Mittel deutlich nach oben
  const old = [1, 2, 3].flatMap((seed) => simulate({ seed, accrual: false })).map((e) => e.jump);
  assert.ok(mean(old) > mean(j) + 0.004, `vorher ${(mean(old) * 100).toFixed(2)} %, nachher ${(mean(j) * 100).toFixed(2)} %`);
});

test('Tage vor den Zahlen: kein systematischer Rückgang (Warnung und ausgebliebene Warnung eingepreist)', () => {
  const evs = [4, 5, 6].flatMap((seed) => simulate({ seed }));
  const pre = evs.map((e) => e.pre), both = evs.map((e) => e.pre + e.jump);
  assert.ok(Math.abs(mean(pre)) < Math.max(0.0025, 3 * se(pre)), `drei Tage vorher ${(mean(pre) * 100).toFixed(2)} %`);
  assert.ok(Math.abs(mean(both)) < Math.max(0.0025, 3 * se(both)), `drei Tage vorher bis Zahlentag ${(mean(both) * 100).toFixed(2)} %`);
});

test('erwarteter Sprung und Lage vor den Zahlen: Vorzeichen und Grenzen', () => {
  const s = { symbol: 'X', sector: 'tech', price: 50, growth: 0.05, shares: 1e6, last: 50 };
  s.fund = initFundamentals(s, 0, 0);
  const macro = { gdp: TREND_GDP, inflation: INFL_TARGET, sectorMood: { tech: 0 }, regime: 'normal' };
  assert.ok(expectedBeat(s, macro) > 0, 'Firmen übertreffen im Mittel leicht');
  assert.ok(expectedBeat(s, { ...macro, gdp: TREND_GDP + 1.5, sectorMood: { tech: 0.5 } }) > expectedBeat(s, macro), 'Aufschwung: mehr');
  assert.ok(expectedBeat(s, { ...macro, gdp: TREND_GDP - 2, regime: 'recession' }) < 0, 'Rezession: Verfehlen erwartet');
  assert.equal(preEarningsLog(s), 0, 'ohne feststehendes Quartal kein Anteil');
  s.fund.pre = { surprise: 0.01, drift: 0, cutF: 1, k: 2 };
  assert.ok(preEarningsLog(s) > 0, 'keine Warnung nach zwei Prüftagen: gute Nachricht');
  s.fund.pre = { surprise: -0.08, drift: 0, cutF: 0.93 }; s.fund.warningIssued = true;
  assert.ok(preEarningsLog(s) < 0, 'nach der Warnung: Rest der Enttäuschung erwartet');
  assert.ok(Object.keys(SECTORS).includes('tech'));
});
