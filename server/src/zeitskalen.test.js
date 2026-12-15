// Zeitskalen (docs/BALANCING.md, Abschnitt 61): Makro-Zeitraffer, Okun-Gesetz in Veränderungen, Politikeffekte in
// Echtzeit, Haushaltswirkung von Gesetzen mit Aufbau und langsamer Gegenfinanzierung
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
const W = await import('./world.js');
const B = await import('./budget.js');

/** Zufall für den Test: Rauschen aus (Box-Muller mit 0,25: cos(π/2) = 0), kein Regimewechsel */
function quiet(fn) {
  const rnd = Math.random;
  Math.random = () => 0.25;
  try { return fn(); } finally { Math.random = rnd; }
}

test('Makro: Okun-Gesetz in Veränderungen – Schwächephase baut Arbeitslosigkeit auf, kein Sprung bei einer BIP-Zahl', () => quiet(() => {
  const m = W.createMacro();
  m.ext = { oil: 0, usd: 0, risk: 0 };
  m.unemployment = W.NAIRU;
  m.regime = 'recession';
  m.gdp = -1;
  const u0 = m.unemployment;
  W.stepMacro(m, 1 / 252, 2 / 252);
  assert.ok(Math.abs(m.unemployment - u0) < 0.02, `ein Tag: ${m.unemployment - u0}`);
  // zwei Saisons (130 Handelstage) Rezession: die Quote steigt spürbar
  for (let i = 0; i < 130; i++) { m.regime = 'recession'; W.stepMacro(m, 1 / 252, 2 / 252); }
  assert.ok(m.unemployment - u0 > 0.4, `Rezession: +${(m.unemployment - u0).toFixed(2)} Pp.`);
  // im Aufschwung kehrt sie im Lauf eines Jahres zur strukturellen Quote zurück
  const uHigh = m.unemployment;
  for (let i = 0; i < 252; i++) { m.regime = 'expansion'; W.stepMacro(m, 1 / 252, 2 / 252); }
  assert.ok(m.unemployment < uHigh - 0.2, `Rückkehr: ${uHigh.toFixed(2)} → ${m.unemployment.toFixed(2)}`);
}));

test('Makro: Zeitraffer ×2 für die Konjunktur, Politikeffekte klingen in Echtzeit ab', () => quiet(() => {
  assert.equal(W.MACRO_SPEED, 2);
  const m = W.createMacro();
  m.ext = { oil: 0, usd: 0, risk: 0 };
  m.eqShift.gdp = 1;
  const dpy = 252;
  for (let i = 0; i < dpy * W.POLICY_HALF_LIFE_YEARS; i++) W.stepMacro(m, 1 / dpy, 2 / dpy);
  assert.ok(Math.abs(m.eqShift.gdp - 0.5) < 0.01, `Halbwertszeit eine Legislatur: ${m.eqShift.gdp}`);
  // Anpassung des Wachstums an das Gleichgewicht: Rate 1,5 je Makrojahr = 3 je Spieljahr
  const a = W.createMacro();
  a.ext = { oil: 0, usd: 0, risk: 0 };
  a.gdp = 3;
  W.stepMacro(a, 0.01, 2 / dpy);
  const eq = a.gdpEq;
  assert.ok(Math.abs((3 - a.gdp) - 1.5 * W.MACRO_SPEED * 0.01 * (3 - eq)) < 1e-6, `${3 - a.gdp}`);
}));

test('Haushalt: Gesetzeskosten bauen sich auf und sind nach einer Legislatur zur Hälfte gegenfinanziert', () => {
  const dt = 1 / 252;
  let pending = 1, s = 0, peak = 0, peakDay = 0;
  const T = B.CONSOLIDATION_TARGET;
  s = T;
  for (let d = 1; d <= 400; d++) {
    const flow = pending * B.stepShare(B.LAW_PHASE_IN_RATE, dt);
    pending -= flow; s += flow;
    s += (T - s) * B.stepShare(B.CONSOLIDATION_RATE, dt);
    if (s - T > peak) { peak = s - T; peakDay = d; }
    if (d === 1) assert.ok(s - T < 0.05, 'kein Sprung am ersten Tag');
  }
  assert.ok(peak > 0.6 && peak < 0.8, `Spitze ${peak.toFixed(2)}`);
  assert.ok(peakDay > 50 && peakDay < 120, `Spitze nach ${peakDay} Handelstagen`);
  // reine Gegenfinanzierung: Halbwertszeit ein halbes Spieljahr (zwei Saisons)
  assert.ok(Math.abs((1 - B.stepShare(B.CONSOLIDATION_RATE, 0.5)) - 0.5) < 1e-9);
});
