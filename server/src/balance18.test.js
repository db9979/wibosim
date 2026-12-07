// Balancing Abschnitt 18 (docs/BALANCING.md): Wachstum zwischen den Zahlen, Nachrichten bei geschlossener Börse,
// Tagesbudget für Krypto-Hype
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'hybrid';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-b18-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { growthAccrual, reportStep } = await import('./fundamentals.js');
settings.news.enabled = false;

const newGame = () => new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-b18-g-'))), now: () => Date.now() });
const bad = (i) => ({ id: `b18-${i}`, title: `Schwere Sorge um die Konjunktur ${i}`, source: 'Test', real: false, sentiment: -0.8, sectors: [], ts: Date.now() });

test('Wachstum zwischen den Zahlen: Abschlag schrumpft bis zum Zahlentag auf null', () => {
  const qd = 21;
  for (const g of [-0.05, 0.03, 0.08, 0.2]) {
    const f = { g, nextEarningsDay: 100 };
    const step = reportStep(g);
    assert.ok(Math.abs(Math.log(growthAccrual(f, 100 - qd, qd)) + step) < 1e-12, 'Quartalsbeginn: voller Abschlag');
    assert.equal(growthAccrual(f, 100, qd), 1, 'Zahlentag: kein Abschlag');
    // gleichmäßig: jeder Tag trägt denselben log. Schritt
    const d1 = Math.log(growthAccrual(f, 90, qd) / growthAccrual(f, 89, qd));
    const d2 = Math.log(growthAccrual(f, 95, qd) / growthAccrual(f, 94, qd));
    assert.ok(Math.abs(d1 - d2) < 1e-12 && Math.abs(d1 - step / qd) < 1e-12);
  }
  assert.ok(reportStep(0.08) > 0, 'Wachstumswert: Gewinnsprung überwiegt den sinkenden Wachstumsaufschlag');
  assert.equal(growthAccrual({ g: 0.1 }, 5, 21), 1, 'ohne Zahlentermin kein Abschlag');
});

test('Wochenende: Nachrichtenwirkung bei geschlossener Börse halbiert und je Wert gedeckelt, Krypto ausgenommen', () => {
  const rnd = Math.random;
  try {
    const run = (phase, cfg) => {
      Math.random = () => 0.5;
      const g = newGame();
      Object.assign(g.cfg, cfg);
      g.market.phase = phase;
      const stocks = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.allDay && !s.delisted);
      const f0 = new Map(stocks.map((s) => [s.symbol, s.fair]));
      const w = g.stocks.get('WIBC'), w0 = w.fair;
      for (let i = 0; i < 40; i++) g.econ.newsImpact(bad(i));
      const moves = stocks.map((s) => Math.log(s.fair / f0.get(s.symbol)));
      return { min: Math.min(...moves), mean: moves.reduce((a, b) => a + b, 0) / moves.length, wibc: Math.log(w.fair / w0) };
    };
    const open = run('continuous', {});
    const closed = run('closed', { closedNewsImpact: 0.5, closedNewsCap: 0.03 });
    const off = run('closed', { closedNewsImpact: 1, closedNewsCap: 1 });
    assert.ok(open.mean < -0.03, `ohne Deckel deutlich negativ (${open.mean})`);
    assert.ok(Math.abs(off.mean - open.mean) < 1e-9, 'abgeschaltet wie im Handel');
    assert.ok(closed.min >= -0.03 - 1e-9, `Deckel je Wert (${closed.min})`);
    assert.ok(closed.mean > open.mean / 2, 'deutlich gedämpft');
    assert.ok(Math.abs(closed.wibc - open.wibc) < 1e-9, 'Krypto rund um die Uhr: keine Dämpfung');
  } finally { Math.random = rnd; }
});

test('Wochenende: Deckel gilt je Schließzeit (neuer Handelstag setzt ihn zurück)', () => {
  const g = newGame();
  Object.assign(g.cfg, { closedNewsImpact: 1, closedNewsCap: 0.02 });
  g.market.phase = 'closed';
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && !x.allDay);
  const f0 = s.fair;
  for (let i = 0; i < 30; i++) g.econ.newsImpact(bad(i));
  assert.ok(Math.log(s.fair / f0) >= -0.02 - 1e-9);
  g.market.lastCloseAt = (g.market.lastCloseAt || 0) + 86_400_000;   // nächster Handelsschluss: neues Fenster
  const f1 = s.fair;
  for (let i = 30; i < 60; i++) g.econ.newsImpact(bad(i));
  assert.ok(Math.log(s.fair / f1) < -0.005, 'nach dem Handelstag wieder Spielraum');
});

test('Eröffnungslücke: Gesamtdeckel über Schließzeit, Lieferketten und Vorbörse, Stimmung gedämpft (0.114.1)', () => {
  const g = newGame();
  Object.assign(g.cfg, { closedNewsImpact: 0.5, closedNewsCap: 0.03, openGapNewsCap: 0.06 });
  g.market.phase = 'closed';
  g.market.lastCloseAt = 1;
  const stocks = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.allDay && !x.delisted);
  const f0 = new Map(stocks.map((x) => [x.symbol, x.fair]));
  const oel = g.stocks.get('OEL'), o0 = oel.fair;
  const war = (i) => ({ id: `gap-${i}`, title: `Eskalation ${i}`, source: 'T', real: true, weight: 1, sentiment: -0.8, sectors: ['tech', 'auto'], ts: Date.now(),
    analysis: { strength: 0.9, topics: { risk: 0.9, oil: 0.9 } } });
  for (let i = 0; i < 150; i++) g.econ.newsImpact(war(i));
  assert.ok(Math.log(oel.fair / o0) <= 0.03 + 1e-6, `Öl: Angebotsschocks zählen zum Deckel (${Math.log(oel.fair / o0)})`);
  assert.ok(g.macro.sectorMood.tech > -1, 'Branchenstimmung läuft nicht an den Anschlag');
  // Lieferketten zum Tagesbeginn und Meldungen der Vorbörse: zusammen höchstens openGapNewsCap
  g.econ.cascades.push({ from: 'tech', sector: 'auto', impact: -0.06, day: g.day, cause: 'Test' });
  g.econ.newsImpact({ ...war(999), sectors: [] });   // noch geschlossen
  g.market.phase = 'preopen';
  g.day += 1;
  g.econ.newDay();
  for (let i = 150; i < 220; i++) g.econ.newsImpact(war(i));
  for (const x of stocks) {
    const nb = x.closedNews?.sum ?? 0;
    assert.ok(nb >= -0.06 - 1e-9 && nb <= 0.06 + 1e-9, `${x.symbol}: Nachrichtenanteil ${nb}`);
  }
  const auto = stocks.filter((x) => x.sector === 'auto').map((x) => Math.log(x.fair / f0.get(x.symbol)));
  assert.ok(Math.min(...auto) > -0.15, `Autowerte nicht zweistellig abgestürzt (${Math.min(...auto)})`);
  g.market.phase = 'continuous';
  const s = stocks[0], f1 = s.fair;
  g.econ.newsImpact(war(5000));
  assert.ok(s.closedNews.sum >= -0.06 - 1e-9, 'im Handel kein Deckel mehr nötig');
  assert.ok(f1 > 0);
});

test('Krypto: Hype-Schübe je Tag gedeckelt, Budget erholt sich über den Tag', () => {
  const realNow = Date.now;
  let t = Date.UTC(2027, 0, 9, 12, 0);
  Date.now = () => t;
  try {
    const g = newGame();
    Object.assign(g.cfg, { cryptoHypeCap: 0.12, cryptoEventScale: 1 });
    const w = g.stocks.get('WIBC');
    const crash = { title: 'Test-Hackerangriff', size: -0.35 };
    const h0 = w.asset?.hype ?? 0, f0 = w.fair;
    for (let i = 0; i < 4; i++) g.assets.cryptoEvent(crash);
    const dh = w.asset.hype - h0;
    assert.ok(dh >= -0.12 - 1e-9 && dh < -0.11, `Hype-Schub gedeckelt (${dh})`);
    assert.ok(w.fair / f0 > 0.87, 'Kurs fällt höchstens um den Deckel');
    // Gegenrichtung bleibt frei
    g.assets.hype(w, 0.05);
    assert.ok(Math.abs(w.asset.hype - h0 - dh - 0.05) < 1e-9);
    // zwei Tage später wieder Spielraum
    t += 2 * 86_400_000;
    const h1 = w.asset.hype;
    g.assets.cryptoEvent(crash);
    assert.ok(w.asset.hype - h1 < -0.06, 'Budget erholt');
    // abgeschaltet: volle Größe
    g.cfg.cryptoHypeCap = 0;
    const h2 = w.asset.hype;
    g.assets.hype(w, -0.3);
    assert.ok(Math.abs(w.asset.hype - h2 + 0.3) < 1e-9);
  } finally { Date.now = realNow; }
});

test('Krypto: Panik-/FOMO-Bots handeln bei geschlossener Börse nicht (kein Dauerkauf gegen den Freitagsschluss)', async () => {
  const { panic } = await import('./bots.js');
  const g = newGame();
  const w = g.stocks.get('WIBC');
  w.prevClose = w.last / 1.2;              // 20 % über dem letzten Schluss
  g.macro.sentiment = 0.8;
  const orders = [];
  const o = g.ex.botOrder.bind(g.ex);
  g.ex.botOrder = (s, kind, side, qty, ...r) => { orders.push(`${kind}:${side}`); return o(s, kind, side, qty, ...r); };
  const rnd = Math.random;
  try {
    Math.random = () => 0.01;
    g.market.phase = 'closed';
    for (let i = 0; i < 20; i++) panic(g, w);
    assert.equal(orders.length, 0, 'Wochenende/Nacht: keine Panikorders');
    g.market.phase = 'continuous';
    panic(g, w);
    assert.deepEqual(orders, ['panic:buy'], 'im Handel wie bisher');
  } finally { Math.random = rnd; }
});

test('Krypto: Market Impact klingt nachts in echter Zeit ab, nicht mit der verlangsamten Nachtuhr', () => {
  const g = newGame();
  const w = g.stocks.get('WIBC');
  g.market.phase = 'closed';
  w.imp = 0.1;
  const hl = g.cfg.impactHalfLifeDays, dayMs = g.clock.dayFraction(3_600_000) > 0 ? 3_600_000 / g.clock.dayFraction(3_600_000) : 0;
  // eine Halbwertszeit echter Handelszeit in kleinen Schritten
  const steps = 50, dt = (hl * dayMs) / steps;
  for (let i = 0; i < steps; i++) g.econ.step(dt, false, null);
  assert.ok(Math.abs(w.imp - 0.05) < 0.002, `nach einer Halbwertszeit halbiert (${w.imp})`);
});
