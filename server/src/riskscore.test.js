import { test } from 'node:test';
import assert from 'node:assert/strict';
import { riskScore, riskParams, seriesOf, RISK_DEFAULTS } from './riskscore.js';

const S = 100_000;
const path = (rets) => { let v = S; return rets.map((r) => (v *= 1 + r)); };

test('Wertungsrendite: ruhiges Depot ohne Abzug, Hebel-Glückstreffer fast ganz abgezogen', () => {
  // 63 Tage gestreutes Depot, 0,9 % Tagesschwankung, +8 %: Wertung = Rendite
  const calm = path(Array.from({ length: 63 }, (_, i) => (i % 2 ? 0.009 : -0.009) + 0.08 / 63));
  const c = riskScore(calm, { startCash: S });
  assert.equal(c.days, 63);
  assert.equal(c.penaltyPct, 0);
  assert.equal(c.scorePct, c.returnPct);
  // ein einziger Glückstag +40 %: Schwankung ≈ 40 %, Freibetrag 1,25 % · √20 ≈ 5,6 % → Abzug 3 · 34,4
  const lucky = riskScore(path([0.4]), { startCash: S });
  assert.ok(Math.abs(lucky.volPct - 40) < 1e-9);
  assert.ok(Math.abs(lucky.freePct - 1.25 * Math.sqrt(20)) < 1e-9);
  assert.ok(lucky.scorePct < 0, 'Lotterieschein bringt in der Wertung nichts');
  // Turbo-Streuung: große Tagesausschläge, am Ende +30 % – Wertung weit unter dem ruhigen Depot
  const wild = path(Array.from({ length: 40 }, (_, i) => (i % 2 ? 0.15 : -0.12)));
  const w = riskScore(wild, { startCash: S });
  assert.ok(w.returnPct > c.returnPct && w.scorePct < c.scorePct);
});

test('Wertungsrendite: robust bei wenigen Daten, Parameter, Werte-Reihe', () => {
  assert.deepEqual(riskScore([], { startCash: S }), { returnPct: 0, volPct: 0, freePct: RISK_DEFAULTS.freeDaily * Math.sqrt(20) * 100, penaltyPct: 0, scorePct: 0, days: 0 });
  // zu Saisonbeginn: +5 % am ersten Tag kostet nichts (Freibetrag wie für 20 Tage)
  assert.equal(riskScore([S * 1.05], { startCash: S }).penaltyPct, 0);
  // Faktor 0: reine Rendite
  assert.equal(riskScore(path([0.5, -0.3]), { startCash: S, k: 0 }).penaltyPct, 0);
  // Verluste werden nicht gestaucht: Wertung nie über der Rendite
  const loss = riskScore(path([-0.3, -0.2]), { startCash: S });
  assert.ok(loss.scorePct <= loss.returnPct);
  assert.deepEqual(riskParams({ scoreRiskK: 1.5, scoreFreeVol: 3 }), { k: 1.5, freeDaily: 0.03 });
  assert.deepEqual(riskParams({}), { k: RISK_DEFAULTS.k, freeDaily: RISK_DEFAULTS.freeDaily });
  // Werte-Reihe: Schlüsse plus aktueller Wert, wenn er sich unterscheidet
  assert.deepEqual(seriesOf({ eqHist: [S, S * 1.01] }, S * 1.01), [S, S * 1.01]);
  assert.deepEqual(seriesOf({ eqHist: [S] }, S * 1.02), [S, S * 1.02]);
  assert.deepEqual(seriesOf({}, S), [S]);
});
