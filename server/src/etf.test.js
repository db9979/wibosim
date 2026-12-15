// Indexfonds (ETFs): Korb und NAV folgen dem Index, laufende Kosten (TER), Handel im Orderbuch, Ausschüttung,
// Ansichten (Ticker, Detailseite, Chart-Zeiträume), alter Spielstand bekommt ETFs nachgerüstet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-etf-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { ETF_DEFS } = await import('./etf.js');
const { INDEX_SYMBOLS } = await import('./world.js');
const { filterTickers } = await import('../public/js/marketfilter.js');
const { hasMark } = await import('../public/js/logos.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, taxEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-e-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('ETFs: gelistet, Korb bildet den Index nach, Kurs startet beim NAV', () => {
  const { g } = setup();
  assert.equal(g.etfs.list().length, ETF_DEFS.length);
  for (const s of g.etfs.list()) {
    const nav = g.etfs.nav(s);
    assert.ok(Math.abs(nav / s.last - 1) < 1e-6, `${s.symbol}: NAV ${nav} ≠ Kurs ${s.last}`);
    const d = g.etfs.detail(s);
    const sum = d.members.reduce((a, m) => a + m.weight, 0);
    assert.ok(Math.abs(sum - 1) < 1e-6, `${s.symbol}: Gewichte ${sum}`);
    assert.ok(hasMark(s.symbol), `Logo ${s.symbol}`);
  }
  const w10 = g.etfs.detail(g.stocks.get('EW10')).members.map((m) => m.symbol).sort();
  assert.deepEqual(w10, [...INDEX_SYMBOLS].sort());
  const all = g.etfs.detail(g.stocks.get('EWALL'));
  assert.equal(all.members.length, [...g.stocks.values()].filter((s) => s.kind === 'stock').length);
  assert.ok(all.members[0].weight <= 0.08 + 1e-9, 'Kappung 8 % wie im Index');
  const tech = g.etfs.detail(g.stocks.get('ETECH'));
  assert.ok(tech.members.every((m) => m.sector === 'tech'));
  assert.ok(tech.members.every((m) => m.weight <= 0.25 + 1e-9));
  // Ticker und Marktfilter „ETF“
  const t = g.tickers().filter((x) => x.kind === 'etf');
  assert.equal(t.length, ETF_DEFS.length);
  assert.ok(t.every((x) => x.nav > 0 && Number.isFinite(x.premium) && x.ter > 0 && x.ter <= 0.005));
  assert.equal(filterTickers(g.tickers(), { seg: 'etf' }).length, ETF_DEFS.length);
  assert.ok(!filterTickers(g.tickers(), { seg: 'other' }).some((x) => x.kind === 'etf'));
  assert.ok(!filterTickers(g.tickers(), { seg: 'stocks' }).some((x) => x.kind === 'etf'));
});

test('NAV folgt dem Index, Kurs folgt dem NAV, Handel über das Orderbuch, Chart-Zeiträume', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Indexanlegerin');
  const e = g.stocks.get('EWMID');
  const i0 = g.indices.value('WIBOMID'), n0 = g.etfs.nav(e) - e.asset.accrued;
  toContinuous(ctx);
  const o = g.placeOrder(a, { symbol: 'EWMID', side: 'buy', type: 'market', qty: 200 });
  assert.equal(o.status, 'filled');
  assert.equal(a.positions.EWMID.qty, 200);
  step(ctx, 200);
  // Kursindex vs. NAV ohne angesammelte Dividenden: Abweichung nur durch die laufenden Kosten
  const ri = g.indices.value('WIBOMID') / i0, re = (g.etfs.nav(e) - e.asset.accrued) / n0;
  assert.ok(Math.abs(re / ri - 1) < 0.002, `Index ${ri} vs. ETF ${re}`);
  assert.ok(re <= ri + 1e-9, 'Kosten machen den ETF nicht besser als den Index');
  // Kurs nahe NAV (Market Maker quotiert um den NAV)
  toContinuous(ctx);
  step(ctx, 40);
  // im Zeitraffer (Handelstag 60 s) kann der Takt schon in der nächsten Eröffnungsauktion stehen: geprüft wird im Handel
  toContinuous(ctx);
  step(ctx, 3);
  for (const s of g.etfs.list()) {
    // Mitte des Buchs (der letzte Kurs kann aus der dünnen Eröffnungsauktion stammen)
    const mid = (s.book.bestBid() + s.book.bestAsk()) / 2;
    const prem = mid / g.etfs.nav(s) - 1;
    assert.ok(Math.abs(prem) < 0.02, `${s.symbol}: Abweichung ${prem}`);
    assert.ok(s.book.bestBid() && s.book.bestAsk() && s.book.bestAsk() / s.book.bestBid() - 1 < 0.01, `${s.symbol}: enge Spanne`);
  }
  // Verkauf, Tageskerzen und Zeiträume
  toContinuous(ctx);
  g.placeOrder(a, { symbol: 'EWMID', side: 'sell', type: 'market', qty: 200 });
  assert.ok(!a.positions.EWMID);
  assert.ok(g.store.dailyBars('EWMID').length >= 1);
  for (const r of ['1W', '1M', 'Max']) { const c = g.chartRange('EWMID', r); assert.ok(c.bars.length >= 1, `Zeitraum ${r}`); }
  // Intraday wie bei Aktien (Minutenkerzen des laufenden Tages)
  assert.equal(g.chartRange('EWMID', '1T').bars.length, g.chartRange('RHBK', '1T').bars.length);
  const c = g.company('EWMID', a.id);
  assert.equal(c.kind, 'etf');
  assert.ok(c.etf.members.length >= 10 && c.etf.indexName === 'WIBO-Mid' && c.etf.ter === 0.0015);
});

test('Laufende Kosten (TER) werden täglich anteilig vom NAV abgezogen', () => {
  const { g } = setup();
  const s = g.stocks.get('ETECH');
  const n0 = g.etfs.nav(s);
  const ter = s.etf.ter, dpy = g.cfg.daysPerYear;
  for (let d = 0; d < dpy; d++) g.etfs.newDay();     // ein Spieljahr, Kurse unverändert
  const n1 = g.etfs.nav(s);
  const expect = n0 * (1 - ter / dpy) ** dpy;
  assert.ok(Math.abs(n1 - expect) < 1e-6 * n0, `${n1} ≠ ${expect}`);
  assert.ok(Math.abs(n1 / n0 - 1 + ter) < ter * 0.01, `ein Jahr ≈ −TER (${(1 - n1 / n0) * 100} %)`);
});

test('Dividenden der Bestandteile: gesammelt im NAV, quartalsweise ausgeschüttet (mit Steuer und Teilfreistellung)', async () => {
  settings.game.taxEnabled = true;
  try {
    const ctx = setup();
    const { g } = ctx;
    const a = await player(g, 'Ausschüttung');
    const e = g.stocks.get('EW10');
    a.positions.EW10 = { qty: 1000, avgCost: e.last };
    const u = e.asset.basket.RHBK;
    const nav0 = g.etfs.nav(e);
    g.ex.exDividend(g.stocks.get('RHBK'), 2);   // Ex-Tag einer enthaltenen Aktie
    assert.ok(Math.abs(e.asset.accrued - u * 2) < 1e-9, 'Dividende angesammelt');
    assert.ok(Math.abs(g.etfs.nav(e) - nav0) < 1e-9, 'NAV unverändert: Kursabschlag der Aktie = Dividende im Fonds');
    // bis zur nächsten Ausschüttung: Ausschüttungstag erreicht
    e.asset.accrued = 5.123;
    e.asset.lastDistDay = g.day - g.cfg.quarterDays;
    const cash0 = a.cash, last0 = e.last;
    g.etfs.newDay();
    const per = 5.12;
    assert.ok(Math.abs(e.asset.accrued - 0.003 * (1 - e.etf.ter / g.cfg.daysPerYear)) < 0.001, 'Rest bleibt im Fonds');
    assert.equal(e.asset.dists[0].amount, per);
    assert.ok(Math.abs(e.last - (last0 - per)) < 0.011, 'Ex-Tag: Kurs um die Ausschüttung abgeschlagen');
    // 5.120 € Ausschüttung, 30 % steuerfrei → 3.584 € zählen, 2.584 € über dem Freibetrag
    const tax = Math.round(2584 * 0.26375 * 100) / 100;
    assert.ok(Math.abs(a.cash - (cash0 + 5120 - tax)) < 0.02, `Gutschrift ${a.cash - cash0}`);
    assert.ok(Math.abs(a.tax.other - 3584) < 0.01);
  } finally { settings.game.taxEnabled = false; }
});

test('Alter Spielstand ohne ETFs: werden beim Laden angelegt; Korb und NAV überstehen Speichern und Laden', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  toContinuous(ctx);
  step(ctx, 30);
  const nav = Object.fromEntries(g.etfs.list().map((s) => [s.symbol, g.etfs.nav(s)]));
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  for (const s of g2.etfs.list()) assert.ok(Math.abs(g2.etfs.nav(s) - nav[s.symbol]) < 1e-6, s.symbol);
  // ETFs aus dem Spielstand entfernen (wie vor der Einführung)
  const meta = g2.metaSnapshot();
  for (const k of Object.keys(meta.stocks)) if (ETF_DEFS.some((d) => d.symbol === k)) delete meta.stocks[k];
  g2.store.write({ meta, players: [], accounts: [], orders: new Map(), fills: [], deletedPlayers: [], deletedAccounts: [], sessions: [], deletedSessions: [], deletedSessionsOf: [] });
  const g3 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  for (const s of g3.etfs.list()) {
    assert.ok(Object.keys(s.asset.basket).length > 0, s.symbol);
    assert.ok(Math.abs(g3.etfs.nav(s) / s.last - 1) < 1e-6, `${s.symbol} startet beim NAV`);
  }
});

test('Branchen-ETF: fällt die letzte Aktie der Branche weg, bleibt kein eingestellter Wert im Korb (NAV bleibt)', () => {
  // zuletzt Insolvenz (Abfindung 0, Korb danach wertlos) bzw. Übernahme (Abfindung wird Barbestand)
  for (const insolvent of [true, false]) {
    const { g } = setup();
    const e = g.stocks.get('ETECH');
    const tech = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.sector === 'tech');
    assert.ok(tech.length >= 2);
    for (const [i, s] of tech.entries()) {
      const nav = g.etfs.nav(e);
      const last = insolvent && i === tech.length - 1, loss = last ? (e.asset.basket[s.symbol] ?? 0) * s.last : 0;
      g.delist.delist(s, last ? { reason: 'insolvency', price: 0 } : { reason: 'takeover', price: s.last });
      assert.ok(!Object.keys(e.asset.basket).some((sym) => g.stocks.get(sym)?.delisted), `nach ${s.symbol}: ${JSON.stringify(e.asset.basket)}`);
      assert.ok(Math.abs(g.etfs.nav(e) - (nav - loss)) < 1e-6 * nav, `NAV nach ${s.symbol}`);
    }
    assert.deepEqual(e.asset.basket, {});
    if (!insolvent) assert.ok(e.asset.accrued > 0 && Math.abs(g.etfs.nav(e) - e.asset.accrued) < 1e-9, 'Abfindungen als Barbestand');
  }
});
