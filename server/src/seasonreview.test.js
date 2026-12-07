// Saisonrückblick: Kennzahlen an einem kleinen Beispiel, Titel, Snapshot beim Saisonwechsel, Neustart, Spieler ohne Trades.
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
const { Game } = await import('./game.js');
const { tradeFigures, pickTitles, maxDrawdown } = await import('./seasonreview.js');
const { analyzeTrades, journalStatsOf } = await import('./tradejournal.js');
const { hasIcon } = await import('../public/js/icons.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sr-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous');
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('Kennzahlen: bester Trade, Fehlgriff, offene Position, meistgehandelte Aktie, Gebühren, Dividenden, Steuer', () => {
  const t = 1_000_000;
  const f = (o) => ({ account: 'me', fee: 1, realized: 0, kind: 'trade', ...o });
  const fills = [
    f({ ts: t, symbol: 'AAA', side: 'buy', qty: 100, price: 10 }),
    f({ ts: t + 1e6, symbol: 'AAA', side: 'sell', qty: 100, price: 12, realized: 199 }),          // (12 − 10) · 100 − 1
    f({ ts: t + 2e6, symbol: 'BBB', side: 'buy', qty: 50, price: 20 }),
    f({ ts: t + 3e6, symbol: 'BBB', side: 'sell', qty: 30, price: 19, realized: -31 }),           // Teilausführungen einer Order …
    f({ ts: t + 3e6 + 5000, symbol: 'BBB', side: 'sell', qty: 20, price: 19, realized: -21 }),    // … werden zusammengefasst
    f({ ts: t + 4e6, symbol: 'AAA', side: 'div', qty: 0, price: 0.5, fee: 0, realized: 15, kind: 'dividend' }),
    f({ ts: t + 4e6, symbol: 'AAA', side: 'tax', qty: 0, price: 0, fee: 0, realized: -10, kind: 'tax' }),
    f({ ts: t + 5e6, symbol: 'CCC', side: 'buy', qty: 10, price: 5 }),
    f({ ts: t + 5e6, account: 'b:battle', symbol: 'ZZZ', side: 'sell', qty: 1, price: 1, realized: 9999 }),   // Battle-Depot zählt nicht
  ];
  const k = tradeFigures(fills, {
    account: 'me', positions: { CCC: { qty: 10, avgCost: 5 }, DDD: { qty: -10, avgCost: 30 } },
    priceOf: (s) => ({ CCC: 8, DDD: 31 })[s], nameOf: (s) => `Firma ${s}`,
  });
  assert.equal(k.best.symbol, 'AAA');
  assert.equal(k.best.kind, 'realized');
  assert.equal(k.best.pnl, 199);
  assert.equal(k.best.pct, 19.9, 'Einstand 1.000 €, nach Gebühr');
  assert.equal(k.worst.symbol, 'BBB');
  assert.equal(k.worst.pnl, -52, 'Teilausführungen zusammengefasst');
  assert.equal(k.worst.qty, 50);
  assert.equal(k.closed, 2, 'Teilausführungen einer Order = ein Trade (wie die Trade-Auswertung im Depot)');
  assert.equal(k.wins, 1);
  assert.equal(k.winRate, 0.5);
  assert.equal(k.bestOpen.symbol, 'CCC', 'offene Position getrennt als Buchgewinn');
  assert.equal(k.worstOpen.symbol, 'DDD');
  // eine Definition: gleiche Zahlen wie Trade-Auswertung und Journal im Depot
  const js = journalStatsOf(analyzeTrades(fills, { account: 'me' }));
  assert.equal(k.closed, js.closedTrades);
  assert.equal(k.winRate, js.winRate);
  assert.equal(k.best.pnl, js.best);
  assert.equal(k.worst.pnl, js.worst);
  assert.equal(k.top.symbol, 'BBB', 'meistgehandelt nach Anzahl Ausführungen');
  assert.equal(k.top.fills, 3);
  assert.equal(k.top.name, 'Firma BBB');
  assert.equal(k.fees, 6, 'Gebühren aller Ausführungen im Hauptdepot');
  assert.equal(k.dividends, 15);
  assert.equal(k.divCount, 1);
  assert.equal(k.taxFills, 10);
  assert.equal(k.fills, 6);

  // nur offene Positionen: kein „Trade“, aber Buchgewinn/-verlust – Short DDD 10 € hinten, Long CCC 30 € vorn
  const open = tradeFigures([], { account: 'me', positions: { CCC: { qty: 10, avgCost: 5 }, DDD: { qty: -10, avgCost: 30 } }, priceOf: (s) => ({ CCC: 8, DDD: 31 })[s], nameOf: (s) => s });
  assert.equal(open.best, null);
  assert.equal(open.worst, null);
  assert.equal(open.bestOpen.kind, 'open');
  assert.equal(open.bestOpen.symbol, 'CCC');
  assert.equal(open.bestOpen.pnl, 30);
  assert.equal(open.bestOpen.pct, 60);
  assert.equal(open.worstOpen.symbol, 'DDD');
  assert.equal(open.worstOpen.pnl, -10);
  assert.equal(open.worstOpen.side, 'short');
});

test('Titel: deterministisch, höchstens drei, Icons bekannt', () => {
  const base = { orders: 0, fills: 0, days: 20, returnPct: 0, indexPct: 0, startCash: 100_000, dividends: 0, divCount: 0, closed: 0, winRate: 0, shortWins: 0, derivFills: 0, maxDrawdown: 0, topShare: 0, taxes: 0, fees: 0 };
  assert.deepEqual(pickTitles(base).map((t) => t.id), ['zuschauer']);
  const busy = { ...base, orders: 150, fills: 150, returnPct: 30, indexPct: -2, divCount: 6, closed: 40, winRate: 0.7 };
  const a = pickTitles(busy), b = pickTitles({ ...busy });
  assert.deepEqual(a, b, 'gleiche Zahlen, gleiche Titel');
  assert.equal(a.length, 3);
  assert.deepEqual(a.map((t) => t.id), ['rakete', 'strom', 'bezwinger']);
  assert.deepEqual(pickTitles({ ...base, orders: 3, fills: 3, returnPct: 2, indexPct: 4 }).map((t) => t.id), ['ruhig']);
  assert.deepEqual(pickTitles({ ...base, orders: 30, fills: 30, returnPct: -3, indexPct: 4 }).map((t) => t.id), ['solide']);
  for (const t of pickTitles({ ...base, orders: 200, fills: 200, returnPct: -20, indexPct: 0, maxDrawdown: 25, taxes: 5000, fees: 5000, topShare: 0.9, derivFills: 9, shortWins: 3 })) assert.ok(hasIcon(t.icon), t.icon);
  assert.equal(Math.round(maxDrawdown([100, 120, 90, 130])), 25);
});

test('Saisonwechsel: Snapshot je Spieler mit Rang, Verlauf, Erfolgen; Spieler ohne Trades; Neustart', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const ps = [];
  for (let i = 0; i < 3; i++) ps.push(await player(g, `Rueck${i}`));
  const idle = await player(g, 'Zuschauer');
  toContinuous(ctx);
  settings.game.minTradesRanked = 1;
  try {
    ps.forEach((p, i) => { g.placeOrder(p, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 100 * (i + 1) }); p.cash += i * 1000; });
    // ein Handelsschluss in der Saison: Index, Depotwert und Rang werden gemerkt
    g.prog.dayClose(); g.review.dayClose();
    const p0 = ps[0];
    g.placeOrder(p0, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 50 });
    assert.equal(p0.seasonOrders, 2);
    assert.equal(p0.seasonTrack.pts.length, 1);
    assert.ok(p0.seasonTrack.pts[0].r >= 1, 'Rang gemerkt');

    // Zwischenstand der laufenden Saison
    const live = g.seasonReview(p0);
    assert.equal(live.review.live, true);
    assert.equal(live.current, 1);
    assert.equal(live.review.orders, 2);
    assert.ok(live.review.series.length >= 2, 'Start + Tagesschluss (+ jetzt)');
    assert.equal(live.review.series[0].e, settings.game.startCash);
    assert.ok(live.review.top?.symbol === 'RHBK');
    assert.deepEqual(live.seasons, []);

    g.prog.refresh();
    g.endSeason();
    assert.equal(g.season.n, 2);
    for (const p of [...ps, idle]) {
      const rv = g.store.seasonReview(p.id, 1);
      assert.ok(rv, `Snapshot für ${p.name}`);
      assert.equal(rv.live, false);
      assert.equal(rv.season, 1);
      assert.equal(rv.name, p.name);
      assert.equal(p.seasonOrders, 0, 'Zähler für die neue Saison zurückgesetzt');
      assert.equal(p.seasonTrack, null);
    }
    const winner = ps.reduce((a, b) => (g.store.seasonReview(a.id, 1).rank < g.store.seasonReview(b.id, 1).rank ? a : b));
    const wr = g.store.seasonReview(winner.id, 1);
    assert.equal(wr.rank, 1);
    assert.ok(wr.of >= 3);
    assert.ok(wr.achievements.some((x) => x.id === 'season_gold'), 'Podiums-Erfolg dieser Saison');
    assert.ok(wr.newTier && wr.leagueChange);
    const r0 = g.store.seasonReview(p0.id, 1);
    assert.equal(r0.orders, 2);
    assert.ok(Number.isFinite(r0.indexPct) && Number.isFinite(r0.alpha));
    assert.ok(Math.abs(r0.alpha - (r0.returnPct - r0.indexPct)) < 0.02);
    assert.ok(r0.best || r0.worst, 'Trade oder offene Position bewertet');
    assert.ok(r0.titles.length >= 1 && r0.titles.length <= 3);

    // Spieler ohne Trades
    const ri = g.store.seasonReview(idle.id, 1);
    assert.equal(ri.orders, 0);
    assert.equal(ri.fills, 0);
    assert.equal(ri.best, null);
    assert.equal(ri.worst, null);
    assert.equal(ri.top, null);
    assert.equal(ri.rank, null);
    assert.equal(ri.returnPct, 0);
    assert.deepEqual(ri.titles.map((t) => t.id), ['zuschauer']);

    // neue Saison: Zwischenstand startet leer, vergangene Saison bleibt abrufbar
    const now2 = g.seasonReview(p0);
    assert.equal(now2.review.season, 2);
    assert.equal(now2.review.orders, 0);
    assert.deepEqual(now2.seasons.map((s) => s.season), [1]);
    assert.throws(() => g.seasonReview(p0, 7), /keinen Rückblick/);

    // Neustart: Snapshot und Indexverlauf überstehen ihn
    g.flush(true);
    const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
    const again = g2.seasonReview(g2.players.get(p0.id), 1);
    assert.deepEqual(again.review, r0);
    assert.equal(again.current, 2);
    assert.equal(g2.review.state.n, 2);
    assert.ok(g2.review.state.i0 > 0, 'Indexstand zum Saisonstart gespeichert');
  } finally {
    settings.game.minTradesRanked = 5;
  }
});

test('Gelöschter Spieler: Rückblicke werden mit gelöscht', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sr-'));
  const st = new Store(dir);
  st.saveSeasonReviews([{ player: 'x1', season: 1, data: { returnPct: 1, rank: 2, of: 3 } }, { player: 'x2', season: 1, data: { returnPct: 0 } }]);
  assert.equal(st.seasonReviewList('x1').length, 1);
  st.write({ deletedPlayers: ['x1'] });
  assert.equal(st.seasonReview('x1', 1), null);
  assert.ok(st.seasonReview('x2', 1));
});
