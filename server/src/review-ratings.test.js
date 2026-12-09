// Regressionstests „Ratings, Splits, Insolvenzen“ (Langfrist-Balancing, docs/BALANCING.md Abschnitt 15):
// Zinslast driftet nicht mehr, Tilgung aus freiem Cashflow, Dividendenkürzung im Hochzinsbereich, symmetrische
// Hysterese, Ausfallwahrscheinlichkeit je Note und Konjunktur, firmeneigene Gewinnentwicklung, Split nach Kursanstieg.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-revrat-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { metrics, scoreNotch } = await import('./credit.js');
const { defaultProbQ, N_CCC } = await import('./ratings.js');
const { payoutOf, payoutNow, creditPayoutK, dailyFundamentals, IDIO_SD } = await import('./fundamentals.js');
const { runUpRatioFor } = await import('./splits.js');
settings.news.enabled = false;

const newGame = () => new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-revrat-g-'))), now: () => Date.now() });
const stocks = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted);
const nonBank = (g) => stocks(g).filter((s) => !s.fund.bs.bank);
const withSettings = (o, fn) => { const keep = { ...settings.game }; try { Object.assign(settings.game, o); return fn(); } finally { Object.assign(settings.game, keep); } };

test('Zinslast: ohne Zins- oder Notenänderung bleibt der Kreditzins beim Start (früher Drift auf den vollen Marktzins)', () => {
  const g = newGame();
  const firms = nonBank(g);
  const kd0 = new Map(firms.map((s) => [s.symbol, s.fund.bs.kd]));
  for (let q = 0; q < 12; q++) for (const s of firms) g.credit.onEarnings(s, { quarter: { eps: s.fund.quarters.at(-1).eps }, dividend: 0 }, null);
  for (const s of firms) assert.ok(Math.abs(s.fund.bs.kd - kd0.get(s.symbol)) < 0.002, `${s.symbol}: Kreditzins ${kd0.get(s.symbol)} → ${s.fund.bs.kd}`);
  // Herabstufung bzw. höhere Staatsrendite verteuern neue Schulden weiterhin
  const s = firms.find((x) => x.fund.cr.n < 9);
  const kd = s.fund.bs.kd;
  s.fund.cr.n += 6;
  for (let q = 0; q < 8; q++) g.credit.onEarnings(s, { quarter: { eps: s.fund.quarters.at(-1).eps }, dividend: 0 }, null);
  assert.ok(s.fund.bs.kd > kd + 0.01, `schlechtere Note → teurere Refinanzierung (${kd} → ${s.fund.bs.kd})`);
});

test('Schuldenabbau: über dem Verschuldungsziel tilgt die Firma aus dem freien Cashflow (schneller als bisher)', () => {
  const g = newGame();
  const s = nonBank(g).find((x) => x.fund.bs.levT > 0.3 && x.fund.bs.levT < 2.5);
  const b = s.fund.bs;
  const target = () => b.levT * metrics(s).ebitda;
  const eps = s.fund.quarters.at(-1).eps, niQ = eps * s.shares;
  b.nd = target() + 2 * niQ; b.debt = b.nd + b.cash;
  const nd0 = b.nd, keep = structuredClone(b);
  const run = (dividend) => { Object.assign(b, structuredClone(keep)); g.credit.onEarnings(s, { quarter: { eps }, dividend }, null); return { nd: b.nd, t: target() }; };
  const A = run(0), B = run(eps);
  assert.ok(Math.abs(A.t / B.t - 1) < 0.02, 'fast gleiches Ziel');
  const old = (r) => nd0 + (r.t - nd0) * 0.14;          // bisherige Regel: 14 % der Lücke je Quartal
  assert.ok(A.nd < old(A) - 0.1 * niQ, `ohne Dividende schneller als bisher (${A.nd.toExponential(3)} vs ${old(A).toExponential(3)})`);
  assert.ok(A.nd >= A.t - 1, 'nicht unter das Ziel');
  assert.ok(B.nd > A.nd, 'Dividende mindert die Tilgung');
  assert.ok(B.nd <= old(B) + 1, 'mindestens das bisherige Tempo');
  // unter dem Ziel: langsamer Aufbau wie bisher (Investitionen auf Kredit)
  Object.assign(b, structuredClone(keep));
  b.nd = target() * 0.5; b.debt = Math.max(0, b.nd + b.cash);
  const nd = b.nd;
  g.credit.onEarnings(s, { quarter: { eps }, dividend: 0 }, null);
  assert.ok(b.nd > nd, 'unter dem Ziel steigen die Nettoschulden');
});

test('Ausschüttungspolitik: Hochzinsfirmen kürzen die Dividende, ab CCC+ keine Dividende', () => {
  const g = newGame();
  const s = nonBank(g).find((x) => payoutOf(x) > 0.2);
  delete s.strat;   // ohne NPC-Strategie (npcstrat.js verschiebt die Quote zusätzlich, eigener Test)
  assert.equal(creditPayoutK(9), 1);
  assert.ok(creditPayoutK(10) < 1 && creditPayoutK(13) < creditPayoutK(10) && creditPayoutK(15) > 0);
  assert.equal(creditPayoutK(N_CCC), 0);
  for (let n = 1; n < 20; n++) assert.ok(creditPayoutK(n) <= creditPayoutK(n - 1), 'monoton');
  s.fund.cr.n = 5; assert.equal(payoutNow(s), payoutOf(s));
  s.fund.cr.n = 14; assert.ok(payoutNow(s) < payoutOf(s) * 0.6);
  // Quartalszahlen: Dividende mit gekürzter Quote
  s.fund.nextEarningsDay = g.day;
  s.fund.pre = { surprise: 0, drift: 0, cutF: 1 };
  const ev = dailyFundamentals(s, g.day, g.macro, settings.game.quarterDays).find((e) => e.kind === 'earnings');
  assert.ok(Math.abs(ev.dividend - Math.round(ev.quarter.eps * payoutOf(s) * creditPayoutK(14) * 100) / 100) < 0.011, `Dividende ${ev.dividend}`);
});

test('Hysterese ist symmetrisch: eine Note Abstand löst Hoch- wie Herabstufung aus, weniger keine', () => {
  const g = newGame();
  const s = nonBank(g).filter((x) => x.fund.cr.n >= 7 && x.fund.cr.n <= 12)[0];
  const c = s.fund.cr;
  const n0 = c.n;
  // geglättete Einschätzung v = (Kennzahlen + bisheriger Wert) / 2 auf einen Zielwert setzen
  const reviewAt = (v) => { c.n = n0; c.val = 2 * v - scoreNotch(s); g.credit.review(s, 'Test'); return c.n; };
  assert.equal(reviewAt(n0 + 0.9), n0, 'knapp unter einer Note schlechter: keine Herabstufung');
  assert.equal(reviewAt(n0 - 0.9), n0, 'knapp unter einer Note besser: keine Hochstufung');
  assert.equal(reviewAt(n0 + 1.05), n0 + 1, 'Herabstufung um eine Note');
  assert.equal(reviewAt(n0 - 1.05), n0 - 1, 'Hochstufung um eine Note');
  assert.equal(reviewAt(n0 + 2.2), n0 + 2);
  assert.equal(reviewAt(n0 - 2.2), n0 - 2);
});

test('Ausfall: Wahrscheinlichkeit je Note ab BB+, höher in der Rezession; in Tests unterhalb CCC+ abgeschaltet', () => {
  const g = newGame();
  for (let n = 0; n <= 9; n++) assert.equal(defaultProbQ(n), 0, 'Investment Grade fällt nicht aus');
  for (let n = 11; n <= 20; n++) assert.ok(defaultProbQ(n) > defaultProbQ(n - 1), `steigt mit der Note (${n})`);
  // grob wie die Ausfallquoten der Agenturen: B im Jahr etwa 3–8 %, CCC+ über 10 %
  const yr = (n) => 1 - (1 - defaultProbQ(n)) ** 4;
  assert.ok(yr(14) > 0.03 && yr(14) < 0.08, `B: ${yr(14)}`);
  assert.ok(yr(16) > 0.1, `CCC+: ${yr(16)}`);
  const s = nonBank(g).find((x) => x.fund.cr.n >= 10 && x.fund.cr.n < N_CCC) ?? nonBank(g)[0];
  s.fund.cr.n = 14;
  assert.equal(g.credit.defaultProb(s), 0, 'Testumgebung: creditDefaultScale = 0');
  withSettings({ creditDefaultScale: 1 }, () => {
    g.macro.regime = 'expansion'; g.macro.published = { ...(g.macro.published ?? {}), gdp: 1.5 };
    const calm = g.credit.defaultProb(s);
    assert.ok(Math.abs(calm - defaultProbQ(14)) < 1e-12, `ruhige Konjunktur: Tabellenwert (${calm})`);
    g.macro.regime = 'recession';
    const crisis = g.credit.defaultProb(s);
    assert.ok(crisis >= calm * 2, `Rezession: höher (${calm} → ${crisis})`);
    s.fund.cr.n = 5;
    assert.equal(g.credit.defaultProb(s), 0);
    // zur Quartalsüberprüfung fällt eine B-Firma bei Pech aus (Sanierung mit Schuldenschnitt)
    s.fund.cr.n = 14; s.fund.cr.val = 14;
    const rnd = Math.random;
    Math.random = () => 0;
    try { g.credit.review(s, 'Quartalszahlen'); } finally { Math.random = rnd; }
    assert.ok(s.fund.cr.defaulted === g.day, 'Ausfall bei der Quartalsüberprüfung');
    assert.equal(g.credit.stats.defaults, 1);
  });
  // Kapitalmaßnahmen lösen unterhalb CCC+ keinen Zufallsausfall aus
  const t = nonBank(g).find((x) => x !== s && !x.fund.cr.defaulted);
  t.fund.cr.n = 14; t.fund.cr.val = 14;
  withSettings({ creditDefaultScale: 1 }, () => {
    const rnd = Math.random; Math.random = () => 0;
    try { g.credit.review(t, 'Aktienrückkauf'); } finally { Math.random = rnd; }
  });
  assert.ok(!t.fund.cr.defaulted, 'kein Ausfall außerhalb der Quartalsüberprüfung');
});

test('Firmeneigene Gewinnentwicklung: Schätzungen wandern ohne mittlere Drift mit der vorgesehenen Streuung', () => {
  const g = newGame();
  const qd = settings.game.quarterDays;
  const base = nonBank(g)[0];
  const n = 300, days = 4 * qd;
  const logs = [];
  for (let i = 0; i < n; i++) {
    const s = { ...base, fund: { ...structuredClone(base.fund), policy: [], nextEarningsDay: 1e9, streak: null } };
    const c0 = s.fund.consensus;
    for (let d = 1; d <= days; d++) dailyFundamentals(s, d, g.macro, qd);
    logs.push(Math.log(s.fund.consensus / c0));
  }
  const m = logs.reduce((a, x) => a + x, 0) / n;
  const sd = Math.sqrt(logs.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1));
  const arith = logs.reduce((a, x) => a + Math.exp(x), 0) / n;
  assert.ok(sd > IDIO_SD * 0.8 && sd < IDIO_SD * 1.2, `Streuung je Spieljahr ${sd.toFixed(3)} (Soll ${IDIO_SD})`);
  assert.ok(Math.abs(arith - 1) < 0.04, `keine mittlere Drift (${arith.toFixed(3)})`);
});

test('Split nach starkem Kursanstieg: Bezugskurs, Mindestkurs, Verhältnis, Bezug nach dem Split neu', () => {
  const g = newGame();
  assert.equal(runUpRatioFor(84, 40), 2);
  assert.equal(runUpRatioFor(130, 40), 3);
  assert.equal(runUpRatioFor(100, 0), 2);
  const hi = stocks(g).find((s) => s.last > 60 && s.last < 300);
  const lo = stocks(g).find((s) => s.last < 20);
  withSettings({ splitThreshold: 400, splitDays: 1, splitProb: 1, splitRunUp: 2, splitMinPrice: 50 }, () => {
    g.splits.onClose();                                   // Bezugskurse anlegen (heutiger Schluss)
    assert.equal(g.splits.pendingOf(hi.symbol), null, 'ohne Anstieg kein Split');
    const pxHi = hi.close ?? hi.last, pxLo = lo.close ?? lo.last;
    g.splits.st.ref[hi.symbol] = { p: pxHi / 2.1, ts: g.clock.now() - 1000 };
    g.splits.st.ref[lo.symbol] = { p: pxLo / 3, ts: g.clock.now() - 1000 };
    g.splits.onClose();
    const p = g.splits.pendingOf(hi.symbol);
    assert.ok(p, `${hi.symbol}: Kurs verdoppelt → Split angekündigt`);
    assert.equal(p.num, 2);
    assert.equal(g.splits.pendingOf(lo.symbol), null, `${lo.symbol}: unter dem Mindestkurs kein Split`);
    g.splits.st.pending = [];
    g.splits.apply(hi, { num: 2, den: 1 });
    assert.ok(Math.abs(g.splits.refPrice(hi) - hi.last) < 1e-9, 'Bezugskurs nach dem Split = neuer Kurs');
    assert.ok(g.splits.snapshot().ref[hi.symbol], 'Bezugskurs im Spielstand');
  });
});
