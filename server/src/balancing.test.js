// Logikkorrekturen aus dem Balancing (docs/BALANCING.md, Abschnitt 5): Länderrisiko und Banken, Übernahmeziele,
// Market Making gegen informierten Fluss
import { test } from 'node:test';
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
const { ADJACENT } = await import('./corporate.js');
const { SECTORS } = await import('./world.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bal-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}

test('Länderrisiko: steigender Risikoaufschlag belastet Banken stärker als den Rest des Markts', () => {
  const { g } = setup();
  const value = () => Object.fromEntries([...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => [s.symbol, g.econ.fv(s)]));
  assert.ok(g.gov.riskPremium() < 0.2, 'Start ohne nennenswerten Aufschlag');
  const before = value();
  g.gov.budget.debt = 160;   // Schuldenkrise: Aufschlag ≈ 2 Prozentpunkte
  g.gov.budget.deficit = 6;
  const rp = g.gov.riskPremium();
  assert.ok(rp > 1.5, `Risikoaufschlag ${rp}`);
  const after = value();
  const ret = (sym) => after[sym] / before[sym] - 1;
  const banks = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.sector === 'banks').map((s) => s.symbol);
  const others = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.sector !== 'banks').map((s) => s.symbol);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const sym of banks) assert.ok(ret(sym) < -0.1, `${sym}: ${(ret(sym) * 100).toFixed(1)} % – Banken müssen verlieren`);
  assert.ok(mean(banks.map(ret)) < mean(others.map(ret)) - 0.08, 'Banken verlieren deutlich mehr als der Markt');
  // Leitzins-Erhöhung hilft den Banken weiterhin (Zinsmarge)
  g.gov.budget.debt = 60; g.gov.budget.deficit = 1;
  const base = value();
  g.macro.rate += 1;
  assert.ok(value().RHBK / base.RHBK > 0.99, 'höherer Leitzins schadet Banken kaum (Marge gleicht Diskont aus)');
});

test('Übernahmen: nur plausible Ziele mit passendem, deutlich größerem Bieter; keine Anleihen, Devisen, Krypto oder frischen Börsengänge', () => {
  const { g } = setup();
  const ADJ = ADJACENT; // gleiche Nachbarbranchen wie im Spiel (ab 0.25 mit den neuen Branchen)
  for (const k of Object.keys(SECTORS)) assert.ok(Array.isArray(ADJ[k]), `Nachbarbranchen für ${k}`);
  // ein „frischer Börsengang“: am selben Tag notiert
  const fresh = g.stocks.get('BIOV');
  fresh.ipo = { day: g.day, price: fresh.last };
  const mcap = (s) => s.last * s.shares;
  let made = 0;
  const targets = new Set();
  for (let i = 0; i < 300; i++) {
    g.corp.offers = [];
    const o = g.corp.takeover();
    if (!o) continue;
    made++;
    const t = g.stocks.get(o.target), b = g.stocks.get(o.bidder);
    targets.add(t.symbol);
    assert.equal(t.kind, 'stock', `Ziel ${t.symbol} ist keine Aktie`);
    assert.equal(b.kind, 'stock', `Bieter ${b.symbol} ist keine Aktie`);
    assert.notEqual(t.symbol, 'BIOV', 'kein Ziel am ersten Handelstag nach dem Börsengang');
    assert.ok(mcap(b) >= 2 * mcap(t), `${b.symbol} ist zu klein für ${t.symbol}`);
    assert.ok(b.sector === t.sector || ADJ[b.sector].includes(t.sector), `${b.symbol} (${b.sector}) passt nicht zu ${t.symbol} (${t.sector})`);
  }
  g.corp.offers = [];
  assert.ok(made >= 290, `nur ${made} von 300 Versuchen ergaben ein Angebot – Ziele ohne Bieter werden gezogen`);
  assert.ok(targets.size >= 6, 'verschiedene Ziele');
  for (const sym of ['WIB10', 'WIB2', 'USD', 'OEL', 'GAS', 'GOLD', 'WIBC']) {
    if (!g.stocks.has(sym)) continue;
    assert.throws(() => g.corp.takeover(sym), /Aktie/);
    assert.ok(!targets.has(sym));
  }
  // nach der Haltefrist ist der Börsenneuling ein mögliches Ziel
  fresh.ipo.day = g.day - settings.game.quarterDays - 1;
  assert.ok(g.corp.bidders(fresh).length > 0);
});

const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };

test('Market Making: Bot behält beim Neuquotieren seine Zeitpriorität – wer sich an denselben Kurs stellt, steht dahinter', async () => {
  const ctx = setup();
  const { g } = ctx;
  const { marketMaker } = await import('./bots.js');
  const p = (await g.register({ name: 'Quotierer', password: 'geheim123' })).player;
  until(ctx, () => g.market.phase === 'continuous' && g.stocks.get('RHBK').book.bestBid());
  const s = g.stocks.get('RHBK');
  s.mmState.ticks = 1000;
  marketMaker(g, s, g.econ.volNow(s));   // Quotes auf die aktuelle Mitte bringen
  const bid = s.book.bestBid();
  const o = g.placeOrder(p, { symbol: 'RHBK', side: 'buy', type: 'limit', price: bid, qty: 10 });
  // Neuquotieren erzwingen, ohne dass sich die Mitte bewegt
  s.mmState.ticks = 1000;
  marketMaker(g, s, g.econ.volNow(s));
  const level = s.book.bids.filter((x) => Math.abs(x.price - bid) < 0.005);
  const iPlayer = level.findIndex((x) => x.id === o.id);
  const iBot = level.findIndex((x) => x.ownerId === 'bot:mm:RHBK');
  assert.ok(iPlayer >= 0, 'Spielerorder liegt im Buch');
  assert.ok(iBot >= 0 && iBot < iPlayer, 'Bot-Quote bleibt vor der später eingestellten Spielerorder');
});

test('Market Making: veraltete Quotes werden nach einer Nachricht von informierten Händlern genommen (adverse Selektion)', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = (await g.register({ name: 'Marktmacherin', password: 'geheim123' })).player;
  until(ctx, () => g.market.phase === 'continuous' && g.stocks.get('KRMA').book.bestAsk());
  const s = g.stocks.get('KRMA');
  g.placeOrder(p, { symbol: 'KRMA', side: 'buy', type: 'market', qty: 200 });   // Bestand, damit der Verkauf nicht leer ist
  const posBefore = p.positions.KRMA.qty;
  const bid = s.book.bestBid(), ask = s.book.bestAsk();
  g.placeOrder(p, { symbol: 'KRMA', side: 'sell', type: 'limit', price: ask, qty: 100 });
  g.placeOrder(p, { symbol: 'KRMA', side: 'buy', type: 'limit', price: bid, qty: 100 });
  // gute Nachricht: fairer Wert springt um 3 %
  g.econ.shiftFair(s, 1.03);
  step(ctx);
  assert.equal(p.positions.KRMA?.qty ?? 0, posBefore - 100, 'das zu billige Verkaufslimit wurde sofort ausgeführt');
  assert.ok(s.book.openOrdersOf(p.id).some((o) => o.side === 'buy'), 'das Kauflimit (jetzt unter dem Kurs) bleibt liegen');
  assert.ok(ask < s.fair * Math.exp(s.imp ?? 0), 'verkauft unter dem neuen fairen Kurs – Verlust durch adverse Selektion');
});

// ---------------------------------------------------------------- Langfrist-Drift (docs/BALANCING.md, Abschnitt 7)
const { initFundamentals, dailyFundamentals } = await import('./fundamentals.js');
const { createMacro } = await import('./world.js');
function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function withRandom(rand, fn) { const orig = Math.random; Math.random = rand; try { return fn(); } finally { Math.random = orig; } }
const firm = () => { const s = { symbol: 'TEST', sector: 'industry', price: 50, shares: 1e8, growth: 0.03 }; s.fund = initFundamentals(s, 0, 0); return s; };

test('Gewinnwarnung nimmt das Quartal nur vorweg – mit und ohne Warnung derselbe Gewinn', () => {
  const Q = 21;
  const run = (warn) => withRandom(mulberry(7), () => {
    const s = firm(), f = s.fund, m = createMacro();
    f.nextEarningsDay = 10;
    f.pre = { surprise: -0.12, drift: 0, cutF: 1 };    // das Quartal steht schon fest: 12 % unter der Erwartung
    if (!warn) f.warningIssued = true;                 // Warnung unterdrücken
    const consBefore = f.consensus;
    let warned = null;
    for (let day = 7; day <= 10; day++) {
      // mit Warnung: die Entscheidung am ersten Tag sicher auslösen (Zufall nur dafür festlegen)
      if (warn && day === 7) { warned = withRandom(() => 0.01, () => dailyFundamentals(s, day, m, Q)).find((e) => e.kind === 'warning'); continue; }
      dailyFundamentals(s, day, m, Q);
    }
    return { eps: f.quarters.at(-1).eps, consBefore, warned, surprise: f.quarters.at(-1).surprise };
  });
  const a = run(true), b = run(false);
  assert.ok(a.warned, 'Warnung kam');
  assert.ok(Math.abs(a.eps - b.eps) <= 0.011, `Gewinn mit Warnung ${a.eps} = ohne Warnung ${b.eps}`);
  assert.ok(Math.abs(b.eps / b.consBefore - 0.88) < 0.02, 'Ergebnis = vorab feststehende Abweichung');
  assert.ok(Math.abs(a.surprise) < Math.abs(b.surprise), 'nach der Warnung fällt die Überraschung am Zahlentag kleiner aus');
});

test('Konjunkturdelle in den Gewinnen bildet sich nach der Rezession zurück (keine dauerhafte Drift)', () => {
  const Q = 21, years = 6, recYears = 1, runs = 150;
  let sum = 0;
  for (let i = 0; i < runs; i++) {
    // gleiche Zufallsfolge für beide Pfade; Warnungen ändern den Gewinn nicht (Test oben) und sind hier ausgeblendet
    const path = (recession) => withRandom(mulberry(1000 + i), () => {
      const s = firm(), m = createMacro();
      for (let day = 1; day <= years * 4 * Q; day++) {
        const rec = recession && day <= recYears * 4 * Q;
        m.regime = rec ? 'recession' : 'expansion'; m.gdp = rec ? -1 : 1;
        s.fund.warningIssued = true;
        dailyFundamentals(s, day, m, Q);
      }
      return Math.log(s.fund.consensus);
    });
    sum += path(true) - path(false);
  }
  const gap = sum / runs;
  // ohne Rückkehr läge der Abstand bei rund −50 % (4 Quartale à ≈ −12 %); mit Rückkehr bleibt nach 5 Jahren nur ein kleiner Rest
  assert.ok(gap > -0.06, `Gewinnniveau nach der Rezession ${(gap * 100).toFixed(1)} % unter dem Pfad ohne Rezession`);
  assert.ok(gap < 0.03, `keine Überkompensation (${(gap * 100).toFixed(1)} %)`);
});
