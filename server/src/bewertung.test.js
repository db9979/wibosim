// Paket „Bewertung und Konjunktur“ (docs/BALANCING.md, Abschnitt 58): Wachstums-KGV ohne planbare Überrendite,
// Rezession mit Branchenbeta, Aktien an der langen Rendite, Zinspfad über vier Sitzungen und treffsichere Forward Guidance,
// neutraler Zins im Gleichgewicht, dauerhafte Ereigniswirkung, zyklische Kreditaufschläge, Put-Skew, Umstellung alter Stände.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bew-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const W = await import('./world.js');
const F = await import('./fundamentals.js');
const { bondPrice } = await import('./assets.js');
const { spreadCycle } = await import('./credit.js');
const { skewFactor } = await import('./derivatives.js');
const { computeOutlook } = await import('./outlook.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

const RANDOM = Math.random;
function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function setup(seed = 7) {
  Math.random = mulberry32(seed);
  const clock = { t: Date.UTC(2026, 0, 5, 9) };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bew-'))), now: () => clock.t });
  return { g, clock };
}
const done = () => { Math.random = RANDOM; };
const stock = (sym) => { const c = W.COMPANIES.find((x) => x.symbol === sym); const s = { ...c, kind: 'stock', last: c.price }; s.fund = F.initFundamentals(s, 0, 0); return s; };

test('Wachstums-KGV: ohne Überraschung rücken alle Wachstumsraten gleich schnell vor (keine planbare Überrendite)', () => {
  const drift = (g0) => { let g = g0, l = 0; for (let q = 0; q < 4; q++) { l += F.reportStep(g); g -= 0.1 * (g - F.G_STAR); } return Math.exp(l) - 1; };
  const d = [0, 0.03, 0.08, 0.15, 0.25, 0.4].map(drift);
  for (const x of d) assert.ok(Math.abs(x - d[1]) < 0.002, `Drift je Jahr ${d.map((y) => (y * 100).toFixed(2)).join(' / ')} %`);
  assert.ok(Math.abs(d[1] - F.G_STAR) < 0.002, 'Wert wächst mit dem Gleichgewichtswachstum');
  assert.equal(F.growthPrem(0.05), 1);
  assert.ok(F.growthPrem(0.4) > 2.2 && F.growthPrem(0.4) < 2.45, `Wachstumswert mit höherem KGV (${F.growthPrem(0.4)})`);
  assert.ok(F.growthPrem(0) < 0.9 && F.growthPrem(-0.5) === 0.5, 'Untergrenze');
  // Startkurs bleibt: Gewinn passt sich der Prämie an
  const s = stock('GRNH');
  const pe = F.valuationPe(s, W.NEUTRAL_DISC);
  assert.ok(Math.abs(pe / (W.SECTORS[s.sector].pe * F.growthPrem(s.growth)) - 1) < 1e-12, 'beim neutralen Diskontsatz Sektor-KGV × Prämie');
});

test('Rezession: Zykliker verlieren deutlich mehr als Defensive, Verschuldung erhöht den Abschlag nur leicht', () => {
  const hit = {};
  for (const c of W.COMPANIES) { const s = stock(c.symbol); (hit[c.sector] ??= []).push(F.recessionHit(s)); }
  const avg = (k) => hit[k].reduce((a, x) => a + x, 0) / hit[k].length;
  for (const k of ['auto', 'materials', 'tech', 'industry']) assert.ok(avg(k) < -0.055, `${k}: ${avg(k)}`);
  for (const k of ['utilities', 'pharma', 'health', 'defense', 'telecom']) assert.ok(avg(k) > -0.022, `${k}: ${avg(k)}`);
  assert.ok(avg('realestate') > avg('auto') && avg('utilities') > avg('tech'), 'nicht mehr umgekehrt über den Verschuldungsgrad');
  // Verschuldung: Faktor 0,85 + 0,15 × recessionLev (0,6 … 1,6) → höchstens ±10 % um den Branchenwert
  const s = stock('VOLT');
  const base = F.recessionHit({ ...s, fund: { ...s.fund, bs: null } });
  assert.ok(Math.abs(base + F.RECESSION_PER_BETA * W.SECTORS[s.sector].gdpSens) < 1e-12);
  // Spielerfirma: eigenes Konjunkturbeta und Abschwächung
  assert.ok(Math.abs(F.recessionHit({ ...s, fund: { bs: null }, sens: { gdp: 0.5, rec: 0.5 } }) + F.RECESSION_PER_BETA * 0.25) < 1e-12);
});

test('Diskontsatz: Aktien an 0,3 × kurzem Zins + 0,7 × 10-jähriger Rendite, Zinskurve überträgt rund 37 % auf 10 Jahre', () => {
  const ctx = (r) => ({ rateEff: r, longNeutral: W.longNeutralOf(W.NEUTRAL_INFL), risk: 0, sentiment: 0 });
  const dy10 = W.yieldAt(10, ctx(W.NEUTRAL_RATE + 1)) - W.yieldAt(10, ctx(W.NEUTRAL_RATE));
  const dy2 = W.yieldAt(2, ctx(W.NEUTRAL_RATE + 1)) - W.yieldAt(2, ctx(W.NEUTRAL_RATE));
  assert.ok(dy10 > 0.33 && dy10 < 0.42, `10 J.: ${dy10}`);
  assert.ok(dy2 > 0.75 && dy2 < 0.83, `2 J.: ${dy2}`);
  assert.equal(W.equityDiscount(W.NEUTRAL_RATE, W.NEUTRAL_INFL), W.NEUTRAL_DISC);
  // dauerhafter Schritt +25 Bp.: Aktie ≈ −1,5 %, 10-jährige Anleihe ≈ −0,8 % → Verhältnis ≈ 2 (vorher ≈ 6,6)
  const s = stock('NVLT');
  const eq = F.valuationPe(s, W.equityDiscount(W.NEUTRAL_RATE + 0.25)) / F.valuationPe(s, W.NEUTRAL_DISC) - 1;
  const y0 = W.yieldAt(10, ctx(W.NEUTRAL_RATE)), y1 = W.yieldAt(10, ctx(W.NEUTRAL_RATE + 0.25));
  const bd = bondPrice(3, 10, y1) / bondPrice(3, 10, y0) - 1;
  assert.ok(eq < -0.01 && eq > -0.022, `Aktie ${eq}`);
  assert.ok(bd < -0.006 && bd > -0.011, `Anleihe ${bd}`);
  assert.ok(eq / bd > 1.4 && eq / bd < 3, `Verhältnis ${eq / bd}`);
  // höhere Inflationserwartung erhöht den Diskontsatz (über die lange Rendite)
  assert.ok(W.equityDiscount(W.NEUTRAL_RATE, 3.2) > W.NEUTRAL_DISC + 0.2);
  // ohne discRate (Werkzeuge, Tests): rateEff als kurzer Zins
  assert.equal(F.discOf({ rateEff: W.NEUTRAL_RATE }), W.NEUTRAL_DISC);
  assert.equal(F.discOf({ discRate: 4.2, rateEff: 1 }), 4.2);
});

test('Zinspfad: exakte Erwartung je Sitzung wie der Monte-Carlo, Pfad über vier Sitzungen, Gewichte summieren auf 1', () => {
  Math.random = mulberry32(3);
  try {
    for (const [infl, gdp, rate] of [[3.2, 1.5, 2.9], [1.4, 0.2, 2.9], [2.2, 1.2, 2.9], [2.0, -0.8, 3.5]]) {
      const m = { rate, inflation: infl, gdp, published: { inflation: infl, gdp } };
      const mc = W.cbExpectation(m, 6000).mean, ex = W.expectedDecision(m);
      assert.ok(Math.abs(mc - ex) < 0.02, `MC ${mc} vs. exakt ${ex} (${infl}/${gdp}/${rate})`);
    }
  } finally { done(); }
  assert.ok(Math.abs(W.CB_PATH_W.reduce((a, x) => a + x, 0) - 1) < 1e-12);
  const hot = { rate: 2.9, inflation: 3.4, gdp: 1.6, published: { inflation: 3.4, gdp: 1.6 } };
  const p = W.cbPath(hot, W.expectedDecision(hot));
  assert.equal(p.length, W.CB_PATH_N);
  for (let i = 1; i < p.length; i++) assert.ok(p[i] >= p[i - 1] - 1e-9, `Anhebungszyklus kumuliert ${p}`);
  assert.ok(p[3] > p[0] + 0.2, `Zyklus über mehrere Sitzungen eingepreist ${p}`);
  assert.ok(W.pathShift({ path: p }) > p[0], 'gewichteter Pfad über der nächsten Sitzung');
  assert.equal(W.pathShift({ mean: 0.25 }), 0.25, 'alter Spielstand ohne Pfad: nächste Sitzung');
  // planbarer Sprung am Sitzungstag: mit Pfad deutlich kleiner als mit nur der nächsten Sitzung
  let jNext = 0, jPath = 0, r = hot.rate;
  for (let k = 0; k < 5; k++) {
    const m = { ...hot, rate: r };
    const e = W.expectedDecision(m), b = { n: r + e, p: r + W.pathShift({ path: W.cbPath(m, e) }) };
    r += Math.round(e / 0.25) * 0.25;
    const m2 = { ...hot, rate: r }, e2 = W.expectedDecision(m2);
    jNext += Math.abs(r + e2 - b.n); jPath += Math.abs(r + W.pathShift({ path: W.cbPath(m2, e2) }) - b.p);
  }
  assert.ok(jPath < 0.8 * jNext, `Sprünge am Sitzungstag: Pfad ${jPath} vs. nächste Sitzung ${jNext}`);
  // eine einzelne Veröffentlichung (+0,2 Pp. Inflation, +0,5 Pp. Wachstum) verschiebt den Pfad nur gedämpft: spätere Sitzungen
  // zählen mit CB_PATH_DECAY, sonst bewegte eine Zahl den Index um 4 %
  const ps = (inflation, gdp) => { const m = { rate: 2.9, inflation, gdp, published: { inflation, gdp } }; const e = W.expectedDecision(m); return { e, p: W.pathShift({ path: W.cbPath(m, e) }) }; };
  const a = ps(2.2, 1.2), b = ps(2.4, 1.7);
  assert.ok(b.p - a.p < 1.4 * (b.e - a.e), `Pfad ${b.p - a.p} vs. nächste Sitzung ${b.e - a.e}`);
});

test('Neutralzins: neue Welt startet im Gleichgewicht – kein planbarer Anhebungszyklus', () => {
  const m = W.createMacro();
  assert.equal(m.rate, W.NEUTRAL_RATE);
  assert.equal(m.inflation, W.NEUTRAL_INFL);
  const p = W.cbPath(m, W.expectedDecision(m));
  assert.ok(Math.abs(p[0]) < 0.03 && Math.abs(p[3]) < 0.08, `erwarteter Pfad ab Start ${p}`);
  // Gleichgewicht der Taylor-Regel gegen inflEq/gdpEq im Aufschwung: π ≈ 2,2, g ≈ 1,22, i ≈ 2,9
  const x = 0.295 / 1.41, pi = 2.29 - 0.42 * x;
  assert.ok(Math.abs(pi + 0.5 + x - W.NEUTRAL_RATE) < 0.03 && Math.abs(pi - W.NEUTRAL_INFL) < 0.02);
});

test('Forward Guidance: Rat folgt dem Signal vom Vortag fast immer, Markt glaubt ihm zu 90 %', () => {
  const { g } = setup(11);
  try {
    const m = g.macro;
    Object.assign(m, { rate: 2.9, inflation: 2.2, gdp: 1.2, published: { ...m.published, inflation: 2.2, gdp: 1.2 } });
    g.econ.cbExpect = { probs: { 0.25: 0.9, 0: 0.1 }, mean: 0.225, path: [0.225, 0.3, 0.33, 0.35], forDay: g.day, hint: 0.25 };
    let follow = 0;
    const n = 400;
    for (let i = 0; i < n; i++) { const d = g.econ.councilDecision(); if (d.decision === 0.25) follow++; assert.equal(d.votes[3], d.decision, 'Median = Entscheid'); }
    assert.ok(follow / n > 0.86, `folgt dem Signal in ${follow}/${n}`);
    // ohne Signal für heute: freie Entscheidung nach Lage (Gleichgewicht → meist Pause)
    g.econ.cbExpect = { ...g.econ.cbExpect, forDay: g.day + 1 };
    let hold = 0;
    for (let i = 0; i < 200; i++) if (g.econ.councilDecision().decision === 0) hold++;
    assert.ok(hold > 150, `im Gleichgewicht meist Pause (${hold}/200)`);
    assert.equal(W.CB_HINT_TRUST, 0.9);
  } finally { done(); }
});

test('Bewertungskontext: Pfad im kurzen Zins, Diskontsatz aus langer Rendite, Rohstoffe an der nächsten Sitzung', () => {
  const { g } = setup(5);
  try {
    g.econ.cbExpect = { probs: { 0.25: 1 }, mean: 0.25, path: [0.25, 0.5, 0.75, 1], forDay: g.day + 5, hint: null };
    const c = g.econ.ctx();
    const infl = (g.macro.published ?? g.macro).inflation;
    assert.ok(Math.abs(c.baseRate - (g.macro.rate + 0.75)) < 1e-9, 'kurzer Zins mit gewichtetem Pfad (0,1/0,2/0,3/0,4)');
    assert.ok(Math.abs(c.nextRate - (g.macro.rate + 0.25)) < 1e-9);
    assert.ok(Math.abs(c.discRate - (W.equityDiscount(c.baseRate, infl) + c.risk * 0.5)) < 1e-9);
    // Rohstoffe unverändert an der nächsten Sitzung, Anleihen am Pfad
    const gold = g.stocks.get('GOLD');
    const v1 = g.econ.valueOf(gold, c), v2 = g.assets.value(gold, { ...c, rateEff: c.nextRate });
    assert.ok(Math.abs(v1 / v2 - 1) < 1e-12, 'Gold an der nächsten Sitzung');
    const w = g.stocks.get('WIB2');
    assert.ok(Math.abs(g.econ.valueOf(w, c) / g.assets.value(w, { ...c, rateEff: c.baseRate }) - 1) < 1e-12, 'Anleihe am Pfad');
  } finally { done(); }
});

test('Ereignisse: dauerhafter Anteil im inneren Wert, nur die Überreaktion läuft zurück; Meldungen mit Ursache', () => {
  const { g, clock } = setup(9);
  try {
    for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
    const s = g.stocks.get('VOLT');
    const fv0 = g.econ.valueOf(s, g.econ.ctx()), fair0 = s.fair, ev0 = s.fund.evLog ?? 0;
    const x = g.econ.eventShift(s, 0.04, 0.5, { closed: false });
    assert.ok(Math.abs(x - 0.04) < 1e-12 && Math.abs(s.fair / fair0 - 1.04) < 1e-9, 'fairer Kurs springt voll');
    assert.ok(Math.abs(s.fund.evLog - ev0 - 0.5 * Math.log(1.04)) < 1e-5, 'halber Anteil dauerhaft');
    const fv1 = g.econ.valueOf(s, g.econ.ctx());
    assert.ok(Math.abs(fv1 / fv0 - Math.exp(s.fund.evLog - ev0)) < 0.002, `innerer Wert um den dauerhaften Teil höher (${fv1 / fv0})`);
    // sehr langsames Abklingen (ein Spieljahr Halbwertszeit)
    const ev = s.fund.evLog;
    F.dailyFundamentals(s, g.day, { ...g.macro }, g.cfg.quarterDays, 0);
    assert.ok(Math.abs(s.fund.evLog / ev - Math.exp(-Math.LN2 / F.EV_HALF_LIFE_DAYS)) < 1e-3);
    // Branchenmeldung: betroffene Branche dauerhaft, andere nur über die Marktstimmung (vorübergehend)
    const t = g.stocks.get('NVLT'), bank = g.stocks.get('RHBK');
    const evT = t.fund.evLog ?? 0, evB = bank.fund.evLog ?? 0;
    g.causes.set('Nachricht: Testmeldung');
    g.econ.newsImpact({ id: 'x', title: 'Halbleiter-Boom', sentiment: 0.8, sectors: [t.sector], real: false, analysis: { strength: 0.8 } });
    g.causes.set(null);
    assert.ok((t.fund.evLog ?? 0) > evT + 0.001, `Technologie dauerhaft (${t.fund.evLog})`);
    assert.equal(bank.fund.evLog ?? 0, evB, 'Marktstimmung bleibt vorübergehend');
  } finally { done(); }
});

test('Konjunkturdaten, Wahl und Konsumklima wirken mit dauerhaftem Anteil und Ursache', () => {
  const { g } = setup(21);
  try {
    // Konjunkturdaten am Veröffentlichungstag: Überraschung z → jede Aktie ≈ 0,5 % × z × Beta, die Hälfte dauerhaft
    let tries = 0, z = 0;
    do {
      for (const s of g.stocks.values()) if (s.fund) delete s.fund.evLog;
      g.day = g.cfg.macroEveryDays * (10 + tries);
      g.econ.newDay();
      const su = g.macro.published.surprise;
      z = Math.max(-4, Math.min(4, su.gdp / 0.2 - 0.5 * su.unemployment / 0.1));
      tries++;
    } while (Math.abs(z) < 0.5 && tries < 30);
    assert.ok(Math.abs(z) >= 0.5, 'Überraschung erzeugt');
    const auto = [...g.stocks.values()].find((s) => s.kind === 'stock' && s.sector === 'auto' && !s.delisted);
    const util = [...g.stocks.values()].find((s) => s.kind === 'stock' && s.sector === 'utilities' && !s.delisted);
    assert.ok(Math.sign(auto.fund.evLog) === Math.sign(z) && Math.abs(auto.fund.evLog) > Math.abs(util.fund.evLog ?? 0), `Zykliker stärker (${auto.fund.evLog} / ${util.fund.evLog})`);
    const why = g.causes.view(auto.symbol)[0]?.items ?? [];
    assert.ok(why.some((x) => /Konjunkturdaten: Wachstum/.test(x.label)), 'Ursache „Konjunkturdaten“');
    // Wahl und Konsumklima: Quelltext bindet den dauerhaften Anteil ein (Abläufe testen government/population-Tests)
    const gov = fs.readFileSync(new URL('./government.js', import.meta.url), 'utf8');
    assert.match(gov, /eventShift\(s, clamp\(ELECTION_K \* surprise \* beta/);
    assert.match(gov, /Wahlergebnis: Regierung/);
    const pop = fs.readFileSync(new URL('./population.js', import.meta.url), 'utf8');
    assert.match(pop, /addPermanent\?\.\(s, CLIMATE_PERM \* lr\)/);
  } finally { done(); }
});

test('Kreditaufschläge: in der Rezession Hochzins ≈ 2,2-fach, Investment Grade ≈ 1,6-fach, höchstens dreifach', () => {
  const mk = (gdp, sentiment = 0) => ({ sentiment, published: { gdp } });
  assert.equal(spreadCycle(mk(1.2), true), 1);
  assert.equal(spreadCycle(mk(1.2), false), 1);
  assert.ok(Math.abs(spreadCycle(mk(-1), true) - 2.2) < 1e-9 && Math.abs(spreadCycle(mk(-1), false) - 1.6) < 1e-9);
  assert.equal(spreadCycle(mk(-3, -0.9), true), 3);
  assert.ok(spreadCycle(mk(2, 0.9), false) >= 0.7);
});

test('Optionsscheine: Put-Skew – tiefere Basispreise mit höherer impliziter Vola, Rohstoffe flach', () => {
  const T = 0.25, sig = 0.25;
  const put10 = skewFactor(90, 100, sig, T, 'NVLT'), call10 = skewFactor(110, 100, sig, T, 'NVLT');
  assert.ok(put10 > 1.1 && put10 < 1.2, `Put 10 % aus dem Geld ×${put10} (≈ +3 Vola-Punkte)`);
  assert.ok(call10 < 0.9, `Call 10 % aus dem Geld ×${call10}`);
  assert.equal(skewFactor(100, 100, sig, T, 'NVLT'), 1);
  assert.equal(skewFactor(80, 100, sig, T, 'GOLD'), 1);
  assert.ok(skewFactor(90, 100, sig, 1, 'NVLT') < put10, 'längere Laufzeit flacher');
  assert.ok(skewFactor(1, 100, sig, T, 'NVLT') <= 1.35 && skewFactor(1000, 100, sig, T, 'NVLT') >= 0.85, 'begrenzt');
  // im Spiel: Quote eines Puts tief aus dem Geld trägt die höhere Vola
  const { g } = setup(13);
  try {
    const d = g.derivs;
    const puts = [...d.products.values()].filter((p) => p.status === 'active' && p.kind === 'put' && p.u === 'NVLT');
    const S = d.spot('NVLT');
    const low = puts.sort((a, b) => a.strike - b.strike)[0];
    const q = d.quote(low);
    assert.ok(low.strike < S && q.sigma > d.sigma('NVLT') * 1.001, `Put ${low.strike} bei Kurs ${S}: σ ${q.sigma} > ${d.sigma('NVLT')}`);
  } finally { done(); }
});

test('Alter Spielstand: Bewertung einmal umgestellt, innerer Wert im Moment der Umstellung unverändert', () => {
  const s = stock('GRNH');
  delete s.fund.valV;
  const old = { rateEff: 2.5, baseRate: 2.5, outlook: 1 };
  const ctx = { rateEff: W.NEUTRAL_RATE, baseRate: W.NEUTRAL_RATE, discRate: W.NEUTRAL_DISC, day: 0, quarterDays: 63 };
  const before = F.coreValue(s, ctx);
  assert.equal(F.migrateValuation(s, old, ctx), true);
  assert.equal(s.fund.valV, F.VAL_VERSION);
  // Wachstumswert: alte Prämie 1,7 statt neu ≈ 2,3 → valLog gleicht genau aus
  const pe0 = F.legacyValuationPe(s, 2.5), pe1 = F.valuationPe(s, W.NEUTRAL_DISC);
  assert.ok(Math.abs(s.fund.valLog - Math.log(pe0 / pe1)) < 1e-5, `valLog ${s.fund.valLog}`);
  assert.ok(Math.abs(before * Math.exp(s.fund.valLog) - before * pe0 / pe1) < 1e-6 * before);
  assert.equal(F.migrateValuation(s, old, ctx), false, 'nur einmal');
  assert.equal(stock('NVLT').fund.valV, F.VAL_VERSION, 'neue Firmen gleich nach neuer Bewertung');
  // Ausblick der Umstellung mit dem früheren neutralen Zins
  const m = W.createMacro();
  const a = computeOutlook({ macro: m, rateEff: 2.5, neutral: 2.5 }), b = computeOutlook({ macro: m, rateEff: 2.5 });
  assert.ok(a.realestate.factor < b.realestate.factor, 'Ausblick mit altem neutralem Zins: 2,5 % galten als neutral, nicht als niedrig (Immobilien zinsabhängig)');
});

test('Alter Spielstand im Spiel: alle Aktien ohne valV werden beim Laden einmal umgestellt', () => {
  const { g } = setup(17);
  try {
    const st = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.fund);
    for (const s of st) { delete s.fund.valV; delete s.fund.valLog; }
    const n = g.econ.migrateValuation();
    assert.equal(n, st.length);
    assert.ok(st.every((s) => s.fund.valV === F.VAL_VERSION && Number.isFinite(s.fund.valLog)));
    const grnh = g.stocks.get('GRNH'), volt = g.stocks.get('VOLT');
    assert.ok(grnh.fund.valLog < volt.fund.valLog, 'Wachstumswert: alte, kleinere Prämie bleibt im Moment der Umstellung');
    assert.equal(g.econ.migrateValuation(), 0, 'nur einmal');
    const src = fs.readFileSync(new URL('./game/persist.js', import.meta.url), 'utf8');
    assert.ok(src.indexOf('g.econ.migrateValuation()') > src.indexOf('g.econ.initOutlook()') && src.indexOf('g.econ.migrateValuation()') < src.indexOf('g.econ.refreshFv()'), 'vor dem ersten inneren Wert');
  } finally { done(); }
});
