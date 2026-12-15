// Kursverlauf der Aktien (docs/BALANCING.md, Abschnitt 60): Faktormodell (Markt und Branche), Volatilitäts-Cluster mit
// Leverage-Effekt, dauerhafter Anteil des Rauschens, U-Form im Tagesverlauf, Analysten mit Trägheit und Herdenverhalten,
// gedämpfter Bot-Impuls und die Umstellung alter Spielstände ohne Kurssprung. Der Preisprozess läuft hier direkt über
// econ.step mit einem Handelstag je Schritt (ohne Auktionen, Bots und Meldungen), damit der Test schnell bleibt; geprüft
// wird über mehrere Seeds mit dem Median, Kontrollläufe mit abgeschaltetem Teil zeigen, dass die Kennzahl den Teil misst.
import '../test/tmpclean.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kv-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const { intradayU, stockBeta, ANALYST_REVISE_DAYS } = await import('./economy.js');
const { updateAnalysts, fundamentalValue, KV_VERSION } = await import('./fundamentals.js');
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

const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
function corr(a, b) {
  const ma = mean(a), mb = mean(b);
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : 0;
}
const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };

/** Spiel mit festem Zufall und fester Uhr (Dienstag 12:00, Handel offen); over: Einstellungen nur für diesen Lauf */
function withGame(seed, over, fn) {
  const saved = { ...settings.game }, realNow = Date.now, realRnd = Math.random;
  Object.assign(settings.game, over);
  Math.random = mulberry32(seed * 7919 + 17);
  const clock = { t: zonedTs(2027, 1, 12, 12, 0, TZ) };
  Date.now = () => clock.t;
  try {
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kv-g-'))), now: () => clock.t });
    return fn(g);
  } finally {
    Object.assign(settings.game, saved); Date.now = realNow; Math.random = realRnd;
  }
}

/**
 * days Handelstage Preisprozess, je Tag ein Schritt. Liefert je Aktie die täglichen log. Renditen des fairen Kurses, die
 * Branche und die Markt-Vola (macro.volX) je Tag.
 */
function run(seed, days, over = {}) {
  return withGame(seed, { intradayU: false, intradayConsensus: false, ...over }, (g) => {
    const stocks = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted);
    const dayMs = 1 / g.clock.dayFraction(1);
    const r = stocks.map(() => []), vx = [];
    let prev = stocks.map((s) => s.fair);
    for (let d = 0; d < days; d++) {
      g.econ.step(dayMs, true);
      stocks.forEach((s, i) => { r[i].push(Math.log(s.fair / prev[i])); });
      prev = stocks.map((s) => s.fair);
      vx.push(g.econ.macro.volX ?? 0);
    }
    return { r, vx, sectors: stocks.map((s) => s.sector), betas: stocks.map(stockBeta) };
  });
}

/** Korrelationen: mittlere Paarkorrelation gleiche Branche / andere Branche, Index-Vola relativ zur mittleren Aktienvola */
function factorStats({ r, sectors }) {
  const same = [], other = [];
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) (sectors[i] === sectors[j] ? same : other).push(corr(r[i], r[j]));
  const idx = r[0].map((_, t) => mean(r.map((x) => x[t])));
  return { same: mean(same), other: mean(other), idxRel: sd(idx) / median(r.map(sd)), idx };
}

/** Autokorrelation der Beträge (Lag 1) je Aktie, Median über die Aktien */
function acfAbs(r, lag = 1) {
  return median(r.map((x) => { const a = x.map(Math.abs); return corr(a.slice(0, -lag), a.slice(lag)); }));
}

/**
 * Varianzverhältnis der k-Tages-Rendite zu k × Tagesrendite nach Lo/MacKinlay (überlappend, unverzerrt), Median über die
 * Aktien. Mittelwert je Aktie abgezogen.
 */
function vr(r, k) {
  return median(r.map((x) => {
    const n = x.length, mu = mean(x);
    const s1 = x.reduce((a, v) => a + (v - mu) ** 2, 0) / (n - 1);
    let acc = 0, sk = 0;
    for (let i = 0; i < n; i++) { acc += x[i]; if (i >= k) acc -= x[i - k]; if (i >= k - 1) sk += (acc - k * mu) ** 2; }
    const m = k * (n - k + 1) * (1 - k / n);
    return sk / m / s1;
  }));
}

const SEEDS = [1, 2, 3];
const DAYS = 250;
/** Läufe mit den Standardwerten, von mehreren Tests genutzt */
let base = null;
const baseRuns = () => (base ??= SEEDS.map((s) => run(s, DAYS)));

test('Faktormodell: Aktien einer Branche laufen enger zusammen als branchenfremde, der Index schwankt deutlich weniger', () => {
  const on = baseRuns().map(factorStats);
  const off = SEEDS.map((s) => factorStats(run(s, DAYS, { mktFactorRho: 0, sectorFactorRho: 0 })));
  const same = median(on.map((x) => x.same)), other = median(on.map((x) => x.other)), idxRel = median(on.map((x) => x.idxRel));
  // real: Paarkorrelation großer Aktien 0,2–0,35, innerhalb der Branche 0,35–0,55; Index-Vola ≈ halbe Einzelaktienvola
  assert.ok(other > 0.2 && other < 0.45, `Paarkorrelation fremde Branche ${other.toFixed(2)}`);
  assert.ok(same > other + 0.08, `gleiche Branche ${same.toFixed(2)} gegenüber ${other.toFixed(2)}`);
  assert.ok(idxRel > 0.45 && idxRel < 0.8, `Index-Vola / Aktienvola ${idxRel.toFixed(2)}`);
  // Kontrolle: ohne Faktoren bleibt nur, was Makro und Stimmung gemeinsam bewegen
  const otherOff = median(off.map((x) => x.other));
  assert.ok(otherOff < other - 0.1, `ohne Faktoren ${otherOff.toFixed(2)}`);
});

test('Vola-Cluster: unruhige Tage folgen auf unruhige, die Markt-Vola steigt nach fallenden Kursen', () => {
  const on = baseRuns();
  const off = SEEDS.map((s) => run(s, DAYS, { volMktVar: 0, volIdioVar: 0 }));
  const a1 = median(on.map((x) => acfAbs(x.r))), a1Off = median(off.map((x) => acfAbs(x.r)));
  // real: Autokorrelation der Tagesbeträge 0,1–0,25 je Aktie; ohne stochastische Vola nur Reste aus hDay
  assert.ok(a1 > 0.08, `Autokorrelation |r| ${a1.toFixed(3)}`);
  assert.ok(a1 > a1Off + 0.05, `gegenüber ohne Cluster ${a1Off.toFixed(3)}`);
  // Leverage: Indexrendite heute gegen Änderung der Markt-Vola (negativ)
  const lev = median(on.map((x) => {
    const idx = factorStats(x).idx, dv = x.vx.map((v, t) => (t ? v - x.vx[t - 1] : 0));
    return corr(idx.slice(1), dv.slice(1));
  }));
  assert.ok(lev < -0.3, `Leverage ${lev.toFixed(2)}`);
});

test('dauerhafte Innovationen: das Rauschen läuft nicht mehr planbar zum inneren Wert zurück', () => {
  const on = baseRuns();
  // gleicher Seed, gleiche Zufallszahlen: noisePermShare ändert nur, wohin das Rauschen geht (Vergleich paarweise je Seed)
  const off = SEEDS.map((s) => run(s, DAYS, { noisePermShare: 0 }));
  const vOn = on.map((x) => vr(x.r, 20)), vOff = off.map((x) => vr(x.r, 20));
  const diff = vOn.map((v, i) => v - vOff[i]);
  // Varianzverhältnis über 20 Tage: ohne dauerhaften Anteil ≈ 0,75 (Rückkehr mit Halbwertszeit 20 Tagen), mit 90 % ≈ 0,93.
  // Bei 250 Tagen streut der Median über die Aktien je Seed um ≈ 0,1 (Seeds 1–12: 0,74–1,23, gemeinsame Markt-Vola), die
  // Differenz je Seed um ≈ 0,05 (Seeds 1–12: 0,07–0,28) – Grenzen bei rund drei Standardfehlern des Medians aus drei Seeds
  assert.ok(median(vOn) > 0.75, `Varianzverhältnis 20 Tage ${vOn.map((v) => v.toFixed(2))}`);
  assert.ok(median(diff) > 0.06, `gegenüber rein vorübergehendem Rauschen ${vOff.map((v) => v.toFixed(2))}`);
  assert.ok(diff.every((d) => d > 0), 'je Seed weniger Rückkehr');
});

test('U-Form im Tagesverlauf: im Mittel 1, Eröffnung lebhaft, Mittag ruhig, Schluss etwas lebhafter', () => {
  let m = 0;
  const n = 5100;
  for (let i = 0; i < n; i++) m += intradayU((i + 0.5) / n) / n;
  assert.ok(Math.abs(m - 1) < 0.01, `Mittel ${m.toFixed(3)}`);
  const open = intradayU(0), noon = intradayU(0.5), close = intradayU(1);
  assert.ok(open > 2.5 * noon, `Eröffnung ${open.toFixed(2)} / Mittag ${noon.toFixed(2)}`);
  assert.ok(close > 1.5 * noon && close < open, `Schluss ${close.toFixed(2)}`);
  // erste halbe Stunde (30 von 510 Minuten) gegenüber Mittag: real etwa das Doppelte bis Dreifache
  let first = 0;
  for (let i = 0; i < 300; i++) first += intradayU(((i + 0.5) / 300) * (30 / 510)) / 300;
  assert.ok(first > 1.8 * noon && first < 3.5 * noon, `erste halbe Stunde ${(first / noon).toFixed(2)} × Mittag`);
  assert.equal(intradayU(NaN), 1);
});

test('Analysten: Häuser revidieren gestaffelt, laufen dem Kurs nach und lehnen sich aneinander an', () => {
  withGame(4, {}, (g) => {
    const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && x.fund);
    updateAnalysts(s, s.last, { p: 1 });
    const first = s.fund.analysts;
    assert.equal(first.ratings.length, 8);
    // ohne Revision bleibt das Objekt dasselbe (kein unnötiges Senden an die Clients)
    Math.random = () => 0.99;
    assert.equal(updateAnalysts(s, s.last, { p: 1 / ANALYST_REVISE_DAYS }), false);
    assert.equal(s.fund.analysts, first);
    Math.random = mulberry32(99);
    // Trägheit: nach einem Kurssprung um +30 % ziehen an einem Tag im Mittel nur wenige Häuser nach
    const t0 = first.target;
    let moved = 0;
    const N = 200;
    for (let k = 0; k < N; k++) {
      s.fund.analysts = first;
      updateAnalysts(s, s.last * 1.3, { p: 1 / ANALYST_REVISE_DAYS });
      moved += s.fund.analysts.ratings.filter((r, i) => r !== first.ratings[i]).length;
    }
    const share = moved / (N * 8);
    assert.ok(share > 0.01 && share < 0.06, `Anteil revidierter Häuser je Tag ${share.toFixed(3)}`);
    // nach den Zahlen revidieren fast alle; das Mittel zieht in Richtung des neuen Ankers, aber nicht ganz (Herde)
    s.fund.analysts = first;
    s.fund.anErr = 0;
    updateAnalysts(s, s.last * 1.3, { p: 1 });
    const t1 = s.fund.analysts.target;
    assert.ok(t1 > t0 * 1.1 && t1 < t0 * 1.3, `Kursziel ${t0} → ${t1}`);
    // Streuung der Ziele (log.) im realen Rahmen von 5–15 %
    const lt = s.fund.analysts.ratings.map((r) => Math.log(r.target));
    assert.ok(sd(lt) > 0.02 && sd(lt) < 0.15, `Streuung ${sd(lt).toFixed(3)}`);
  });
});

test('Umstellung alter Spielstände: kein Kurssprung, die Fehlbewertung wird dauerhaft', () => {
  withGame(5, {}, (g) => {
    const stocks = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.fund);
    const ctx = g.econ.ctx();
    for (const [i, s] of stocks.entries()) { s.mis = ((i % 7) - 3) * 0.03; delete s.fund.kvV; }
    const before = stocks.map((s) => ({ target: fundamentalValue(s, ctx) * Math.exp(s.mis), fair: s.fair }));
    assert.equal(g.econ.migratePriceModel(), stocks.length);
    stocks.forEach((s, i) => {
      const target = fundamentalValue(s, ctx) * Math.exp(s.mis);
      assert.ok(Math.abs(target / before[i].target - 1) < 1e-5, `${s.sym}: Ziel ${before[i].target} → ${target}`);
      assert.equal(s.fair, before[i].fair);
      assert.equal(s.mis, 0);
      assert.equal(s.fund.kvV, KV_VERSION);
    });
    assert.equal(g.econ.migratePriceModel(), 0);   // zweiter Aufruf ändert nichts
  });
});

test('Marktbeta je Branche im realen Rahmen', () => {
  withGame(6, {}, (g) => {
    const b = [...g.stocks.values()].filter((s) => s.kind === 'stock').map(stockBeta);
    assert.ok(Math.min(...b) >= 0.5 && Math.max(...b) <= 1.3);
    assert.ok(Math.abs(mean(b) - 1) < 0.15, `mittleres Beta ${mean(b).toFixed(2)}`);
    assert.ok(Math.max(...b) - Math.min(...b) > 0.3, 'Branchen unterscheiden sich');
  });
});
