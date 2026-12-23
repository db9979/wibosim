// Firmenporträt, Runde 2: branchenabhängige Nettomarge (margins.js) und echte Dividende je Quartal (q.dps).
// Kern: Gewinne, Erwartungen, Dividenden und Kurse sind bei gleichem Zufallsstartwert GENAU wie vor der Änderung
// (Vergleichswerte test/fixtures/prt2-before.json, erzeugt mit test/prt2sim.js auf 0.63.0; der Spielteil wurde mit dem
// Kursraster nach Preis neu erzeugt, weil feinere Schritte den Kursverlauf ändern, und erneut mit der weichen Sättigung
// der Marktstimmung und der Zinsregel ohne Mini-Anhebung in der Rezession, weil sich damit die Konjunktur ändert, und mit
// dem Parlamentstakt von etwa einer Vorlage je zwei Tage, weil Gesetze die Kurse bewegen, und mit den Stimmen der
// Aktionärsvereinigung Wiborien, weil sie Beschlüsse der Hauptversammlungen kippen kann, und mit der Wahl von Ziel und Bieter
// bei Übernahmen aus der Lage, npchooks.js, weil ein anderes Ziel einen anderen Kursverlauf ergibt, mit Zinsen und seltenen
// Sonderdividenden aus Paket 4, mit dem Kursmodell der Rohstoffe und mit Paket 3
// „Bewertung und Konjunktur“, weil Startzins, Bewertung und Rezessionsabschlag Gewinne und Kurse ändern – die
// Unternehmenszahlen dazu unter fundNow, die Margenprüfung vergleicht weiter mit dem Stand 0.63.0 unter fund), zuletzt mit
// Paket 2 „Kursverlauf“ (BALANCING.md 60), weil sich der Preisprozess der Aktien ändert (nur der Spielteil), und mit Paket 5
// „Zeitskalen“ (BALANCING.md 61), weil Makro-Zeitraffer, Okun-Gesetz und Haushaltsweg die Konjunktur ändern (nur der Spielteil),
// und mit Abschnitt 62, weil der stetige Lagerabschlag und der Bestandsabbau des Market Makers die Quotes ändern (nur der Spielteil),
// und mit Abschnitt 67, weil Gewinn je Aktie, Erwartung und Konsens vierstellig statt auf Cent gerundet gespeichert werden (beide Teile;
// Startquartale weichen dadurch höchstens um einen halben Cent ab).
// Nur der Umsatz ändert sich.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fundSim, gameSim } from '../test/prt2sim.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BEFORE = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/fixtures/prt2-before.json'), 'utf8'));
const M = await import('./margins.js');
const F = await import('./fundamentals.js');
const { COMPANIES } = await import('./world.js');
const { scaleFund, mergeFunds } = await import('./corpaction.js');

const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const marginsBy = (res) => {
  const by = {};
  for (const x of Object.values(res)) x.eps.forEach((e, i) => { const r = x.revenue[i]; if (r > 0) (by[x.sector] ??= []).push((e * x.shares) / 1e6 / r); });
  return by;
};

test('Vorher-Nachher (Unternehmenszahlen, 4 Spieljahre): Gewinne, Erwartungen, Dividenden, Werte unverändert', async () => {
  const now = await fundSim(ROOT);
  // fundNow: Unternehmenszahlen nach Paket 3 (Wachstumsprämie und Rezessionsabschlag ändern Gewinne und Werte, BALANCING.md 59);
  // fund: Stand 0.63.0 vor der Margenableitung (nur noch für den Vergleich der Margen unten)
  const REF = BEFORE.fundNow ?? BEFORE.fund;
  const syms = Object.keys(REF);
  assert.deepEqual(Object.keys(now), syms, 'dieselben Firmen');
  let quarters = 0;
  for (const sym of syms) {
    const a = REF[sym], b = now[sym];
    assert.deepEqual(b.init, a.init, `${sym}: Startquartale`);
    assert.deepEqual(b.eps, a.eps, `${sym}: Gewinn je Aktie`);
    assert.deepEqual(b.est, a.est, `${sym}: Erwartung`);
    assert.deepEqual(b.div, a.div, `${sym}: Dividende`);
    assert.deepEqual(b.fv, a.fv, `${sym}: Fundamentalwert`);
    assert.equal(b.consensus, a.consensus, `${sym}: Konsens`);
    quarters += b.eps.length;
  }
  assert.ok(quarters >= 900, `${quarters} Quartalsberichte verglichen`);
  // vorher: alle Branchen ≈ 12 %; jetzt: deutlich unterschiedlich
  const old = marginsBy(BEFORE.fund), neu = marginsBy(now);
  for (const v of Object.values(old)) assert.ok(Math.abs(mean(v) - 0.12) < 0.01, 'vorher überall rund 12 %');
  assert.ok(mean(neu.tech) > 0.15 && mean(neu.pharma) > 0.13, 'Software/Technik und Pharma hoch');
  assert.ok(mean(neu.logistics) < 0.06 && mean(neu.consumer) < mean(neu.tech), 'Handel und Logistik niedrig');
  assert.ok(mean(neu.utilities) > 0.06 && mean(neu.utilities) < 0.12, 'Versorger mittel');
  const sd = (a) => Math.sqrt(mean(a.map((x) => (x - mean(a)) ** 2)));
  assert.ok(sd(neu.energy) > 0.005, 'Energie schwankt mit Öl-/Gaspreis');
  const means = Object.values(neu).map(mean);
  assert.ok(Math.max(...means) / Math.min(...means) > 4, 'Spannweite zwischen den Branchen');
});

test('Vorher-Nachher (ganzes Spiel im Zeitraffer, 16 Handelstage): Schlusskurse und Gewinne unverändert', async () => {
  const now = await gameSim(ROOT);
  for (const [sym, a] of Object.entries(BEFORE.game)) {
    const b = now[sym];
    assert.ok(b, sym);
    assert.deepEqual(b.closes, a.closes, `${sym}: Schlusskurse`);
    assert.deepEqual(b.eps, a.eps, `${sym}: Gewinn je Aktie`);
    assert.equal(b.consensus, a.consensus, `${sym}: Konsens`);
    assert.equal(b.fv, a.fv, `${sym}: innerer Wert`);
    assert.equal(b.lastDividend, a.lastDividend, `${sym}: Dividende`);
  }
});

test('Marge: fest je Firma (aus dem Kürzel), Banken/Versicherungen mit Erträgen bzw. Beiträgen, Umsatz bleibt bei Verlust positiv', () => {
  const s = { symbol: 'NVLT', sector: 'tech', shares: 4.2e8 };
  assert.equal(M.baseMargin(s), M.baseMargin({ ...s }), 'deterministisch');
  assert.notEqual(M.baseMargin(s), M.baseMargin({ ...s, symbol: 'PIXL' }), 'je Firma anders');
  assert.equal(M.quarterMargin(s, 'Q2/3'), M.quarterMargin(s, 'Q2/3'));
  assert.equal(M.revenueKind({ symbol: 'RHBK', sector: 'banks' }), 'ertraege');
  assert.equal(M.revenueKind({ symbol: 'HNSA', sector: 'banks' }), 'beitraege');
  assert.equal(M.revenueKind(s), 'umsatz');
  const r = M.deriveRevenue(s, 1, -0.5, 'Q1/2');
  assert.ok(r > 0, 'Umsatz aus der Erwartung, auch im Verlustquartal');
  assert.equal(M.deriveRevenue(s, 0, 0, 'Q1/2'), null);
  // Energie: teures Öl hebt die Marge, Chemie leidet unter teurem Gas
  const en = { symbol: 'HLIO', sector: 'energy', gasSens: 0.2 }, ch = { symbol: 'CHMX', sector: 'materials' };
  const hi = { gdp: 1.5, ext: { oil: 0.4, gas: 0.4 } }, lo = { gdp: 1.5, ext: { oil: -0.3, gas: -0.3 } };
  assert.ok(M.quarterMargin(en, 'Q1/1', { noise: 0, macro: hi }) > M.quarterMargin(en, 'Q1/1', { noise: 0, macro: lo }));
  assert.ok(M.quarterMargin(ch, 'Q1/1', { noise: 0, macro: hi }) < M.quarterMargin(ch, 'Q1/1', { noise: 0, macro: lo }));
});

test('Alter Spielstand: Umsätze einmal deterministisch neu abgeleitet, Gewinne unberührt, Bilanzhistorie mit', () => {
  const s = { symbol: 'KRMA', sector: 'consumer', shares: 7e8 };
  const q = (label, eps, day) => ({ label, eps, est: eps * 1.01, surprise: 0, revenue: Math.round((eps * s.shares) / 0.12 / 1e6), day });
  s.fund = { quarters: [q('Q-1', 0.2, 0), q('Q1/1', 0.21, 21), q('Q2/1', -0.05, 42)], bsHist: [{ day: 21, revenue: 1225 }, { day: 30, revenue: 5 }] };
  const eps = s.fund.quarters.map((x) => x.eps);
  assert.equal(M.upgradeRevenue(s), true);
  assert.deepEqual(s.fund.quarters.map((x) => x.eps), eps);
  const m = (x) => (x.eps * s.shares) / 1e6 / x.revenue;
  assert.ok(m(s.fund.quarters[1]) < 0.06, `Handel: niedrige Marge (${m(s.fund.quarters[1])})`);
  assert.ok(s.fund.quarters[2].revenue > 0 && m(s.fund.quarters[2]) < 0, 'Verlustquartal: negative Marge, positiver Umsatz');
  assert.equal(s.fund.bsHist[0].revenue, s.fund.quarters[1].revenue, 'Stichtag der Zahlen umgerechnet');
  assert.equal(s.fund.bsHist[1].revenue, 5, 'anderer Stichtag unverändert');
  const snap = JSON.stringify(s.fund);
  assert.equal(M.upgradeRevenue(s), false, 'nur einmal');
  assert.equal(JSON.stringify(s.fund), snap);
  const s2 = { symbol: 'KRMA', sector: 'consumer', shares: 7e8, fund: { quarters: [q('Q-1', 0.2, 0), q('Q1/1', 0.21, 21), q('Q2/1', -0.05, 42)] } };
  M.upgradeRevenue(s2);
  assert.deepEqual(s2.fund.quarters.map((x) => x.revenue), s.fund.quarters.map((x) => x.revenue), 'deterministisch');
});

test('Dividende je Quartal: Start und Zahlen tragen die erklärte Dividende, Ausfall streicht sie', () => {
  const c = COMPANIES.find((x) => x.symbol === 'HLIO');
  const s = { ...c, last: c.price };
  s.fund = F.initFundamentals(s, 0, 0);
  assert.ok(s.fund.quarters.every((q) => Number.isFinite(q.dps)), 'Vorlaufquartale mit Dividende');
  assert.equal(s.fund.quarters.at(-1).dps, s.fund.lastDividend, 'letztes Vorlaufquartal = zuletzt gezahlte Dividende');
  assert.equal(s.fund.revV, M.REV_VERSION);
  const macro = { gdp: 1.2, inflation: 2, sectorMood: {}, regime: 'normal', ext: {} };
  let ev = null;
  for (let d = 1; d < 30 && !ev; d++) ev = F.dailyFundamentals(s, d, macro, 21, 0).find((e) => e.kind === 'earnings');
  assert.ok(ev, 'Zahlen');
  assert.equal(ev.quarter.dps, ev.dividend, 'q.dps = erklärte Dividende');
  assert.ok(ev.quarter.dps > 0 && s.fund.pendingDividend === ev.dividend);
  F.cancelPendingDividend(s.fund);
  assert.equal(s.fund.quarters.at(-1).dps, 0, 'gestrichen: nicht gezahlt');
  assert.equal(s.fund.pendingDividend, 0);
  assert.equal(s.fund.exDivDay, null);
});

test('Dividende je Quartal bei Kapitalmaßnahmen: Abspaltung/Split skaliert, Fusion pro forma, fehlende bleibt Schätzung', () => {
  const f = { quarters: [{ eps: 2, est: 2, dps: 1, revenue: 100 }, { eps: 2, est: 2, revenue: 100 }], consensus: 2, lastDividend: 1 };
  const x = scaleFund(f, 0.5, 0.8);
  assert.equal(x.quarters[0].dps, 0.5);
  assert.equal(x.quarters[1].dps, undefined, 'ohne Wert bleibt geschätzt');
  const fb = { quarters: [{ eps: 2, est: 2, dps: 1, revenue: 10 }, { eps: 2, est: 2, dps: 1, revenue: 10 }], consensus: 2, lastDividend: 1 };
  const ft = { quarters: [{ eps: 4, est: 4, revenue: 5 }, { eps: 4, est: 4, dps: 3, revenue: 5 }], consensus: 4, lastDividend: 3 };
  mergeFunds(fb, 100, ft, 50, 200);
  assert.equal(fb.quarters[1].dps, (1 * 100 + 3 * 50) / 200, 'gewichtet wie der Gewinn');
  assert.equal(fb.quarters[0].dps, undefined, 'Ziel ohne Wert → Schätzung');
  // Split im laufenden Spiel: splits.js rechnet q.dps mit um (Quelltext-Prüfung, die Logik testet splits.test.js)
  const src = fs.readFileSync(path.join(ROOT, 'src/splits.js'), 'utf8');
  assert.match(src, /dps: r4\(P\(q\.dps\)\)/);
});
