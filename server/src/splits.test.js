import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-split-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { COMPANIES } = await import('./world.js');
const { splitRatioFor, reverseRatioFor, parseRatio } = await import('./splits.js');
const { tickOf } = await import('../public/js/ticksize.js');
const { INDEX_IDS } = await import('./indices.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, turboEvening: 0.2 });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sp-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous');
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));

test('Verhältnisse: passend zur Kurshöhe, nur erlaubte Werte', () => {
  assert.equal(splitRatioFor(410, 400), 4);
  assert.equal(splitRatioFor(230, 400), 2);
  assert.equal(splitRatioFor(900, 400), 10);
  assert.equal(reverseRatioFor(0.8), 10);
  assert.deepEqual(parseRatio('4:1'), { num: 4, den: 1 });
  assert.deepEqual(parseRatio('1:10'), { num: 1, den: 10 });
  assert.equal(parseRatio('7:1'), null);
  assert.equal(parseRatio('2:3'), null);
});

test('Aktiensplit 4:1: Depotwerte, Orders, Alarme, Hebelprodukte, Indizes, ETFs und Verlauf konsistent – auch nach Neustart', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Halterin'), b = await player(g, 'Shortie');
  toContinuous(ctx);
  const sym = 'NVLT';
  const s = g.stocks.get(sym);
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'market', qty: 100 });
  g.placeOrder(b, { symbol: sym, side: 'sell', type: 'market', qty: 40 });
  const lim = Math.round(s.last * 0.9 * 100) / 100;
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'limit', qty: 10, price: lim, tif: 'gtc' });
  g.placeOrder(a, { symbol: sym, side: 'sell', type: 'stop', qty: 50, trigger: Math.round(s.last * 0.92 * 100) / 100 });
  g.placeOrder(a, { symbol: sym, side: 'sell', type: 'trailing', qty: 20, trailPct: 5 });
  g.after.addAlert(a, { symbol: sym, price: Math.round(s.last * 1.2 * 100) / 100 });
  const call = [...g.derivs.products.values()].find((p) => p.u === sym && p.kind === 'call' && p.status === 'active');
  const turbo = [...g.derivs.products.values()].find((p) => p.u === sym && p.kind === 'long' && p.status === 'active');
  assert.ok(call && turbo, 'Hebelprodukte auf die Aktie vorhanden');
  g.placeDeriv(a, { id: call.id, side: 'buy', qty: 200, ack: true });
  g.placeDeriv(a, { id: turbo.id, side: 'buy', qty: 100, ack: true });
  // offenes Übernahmeangebot und Hauptversammlung auf die Aktie
  const agm = g.agm.open.find((m) => m.symbol === sym) ?? g.agm.announce(s);   // automatisch angesetzte HV wiederverwenden
  // bis nach Handelsschluss (heutiger Tagesbalken gespeichert), dann Split außerhalb des Handels
  until(ctx, () => g.market.phase === 'closed');
  g.flush(true);
  const bars0 = g.store.dailyBars(sym, 50);
  assert.ok(bars0.length >= 1, 'Tagesbalken vorhanden');

  const before = {
    eqA: g.equity(a), eqB: g.equity(b), dvA: g.derivs.value(a), last: s.last, mcap: s.last * s.shares, shares: s.shares,
    idx: Object.fromEntries(INDEX_IDS.map((id) => [id, g.indices.value(id)])), w10: g.index().value,
    etf: Object.fromEntries(g.etfs.list().map((e) => [e.symbol, g.etfs.nav(e)])),
    ord: g.portfolio(a).orders.find((o) => o.symbol === sym), cond: g.ex.condOrders.filter((c) => c.symbol === sym).map((c) => ({ ...c, trig: g.ex.condTrigger(c) })),
    alert: a.alerts[0].price, call: { ...call }, turbo: { ...turbo }, eps: s.fund.quarters.at(-1).eps, cons: s.fund.consensus, target: s.fund.analysts.target,
    candle: s.candles.at(-1), avgA: a.positions[sym].avgCost, agmQty: Object.values(agm.votes).length,
    fv: g.econ.fv(s), qA: a.positions[sym].qty, qB: b.positions[sym].qty,   // Limit/Stopp/Trailing können im Tagesverlauf ausgeführt worden sein
  };
  const r = g.splits.apply(s, { num: 4, den: 1 });
  assert.equal(r.num, 4);

  // Bestände und Einstand
  assert.equal(a.positions[sym].qty, before.qA * 4);
  assert.equal(b.positions[sym].qty, before.qB * 4);
  assert.ok(near(a.positions[sym].avgCost, before.avgA / 4));
  assert.ok(near(g.equity(a), before.eqA, 1e-6), 'Depotwert Halterin gleich');
  assert.ok(near(g.equity(b), before.eqB, 1e-6), 'Depotwert Leerverkäufer gleich');
  // Kurs, Aktienzahl, Börsenwert, Fundamentaldaten, innerer Wert
  assert.ok(near(s.last, before.last / 4));
  assert.equal(s.shares, before.shares * 4);
  assert.ok(near(s.last * s.shares, before.mcap, 1e-9));
  assert.ok(near(s.fund.quarters.at(-1).eps, before.eps / 4, 1e-3));
  assert.ok(near(s.fund.consensus, before.cons / 4, 1e-3));
  assert.ok(near(s.fund.analysts.target, before.target / 4, 1e-2));
  assert.ok(near(g.econ.fv(s), before.fv / 4, 2e-3), 'innerer Wert je Aktie ÷ 4');
  // Orders und bedingte Orders
  const ord = g.portfolio(a).orders.find((o) => o.symbol === sym);
  assert.equal(ord.qty, before.ord.qty * 4);
  assert.ok(Math.abs(ord.price - before.ord.price / 4) <= 0.005 + 1e-9);
  for (const c0 of before.cond) {
    const c = g.ex.condOrders.find((x) => x.id === c0.id);
    assert.equal(c.qty, c0.qty * 4);
    // feste Auslöser liegen danach auf dem Kursraster (höchstens ein halber Schritt Rundung), Trailing rechnet genau
    assert.ok(near(g.ex.condTrigger(c), c0.trig / 4, c.type === 'trailing' ? 1e-6 : tickOf(c0.trig / 4) / 2 + 1e-9), `${c.type}: Auslöser ÷ 4`);
  }
  // Kursalarm
  assert.ok(Math.abs(a.alerts[0].price - before.alert / 4) < 1e-3);
  // Hebelprodukte: Basispreis ÷ 4, Bezugsverhältnis × 4, Wert je Schein gleich
  assert.ok(near(call.strike, before.call.strike / 4, 1e-5));
  assert.ok(near(call.ratio, before.call.ratio * 4, 1e-9));
  assert.ok(near(turbo.strike, before.turbo.strike / 4, 1e-5));
  assert.equal(turbo.status, 'active', 'Turbo nicht ausgeknockt');
  assert.ok(near(g.derivs.value(a), before.dvA, 0.02), 'Wert der Hebelprodukte praktisch gleich');
  // Indizes ohne Sprung, ETFs unverändert
  for (const id of INDEX_IDS) assert.ok(near(g.indices.value(id), before.idx[id], 1e-9), `${id} springt nicht`);
  assert.ok(near(g.index().value, before.w10, 1e-9));
  for (const e of g.etfs.list()) assert.ok(near(g.etfs.nav(e), before.etf[e.symbol], 1e-9), `${e.symbol}: NAV gleich`);
  // Intraday-Verlauf bereinigt
  assert.ok(near(s.candles.at(-1).c, before.candle.c / 4));
  assert.equal(s.candles.at(-1).v, Math.round(before.candle.v * 4));
  // Journal: Aktiensplit ohne Gewinn/Verlust und ohne Steuer
  g.flush(true);
  const j = g.store.journal(a.id, g.season.n).filter((x) => x.kind === 'split');
  assert.equal(j.length, 1);
  assert.equal(j[0].side, '4:1');
  assert.equal(j[0].qty, Math.abs(before.qA * 4));
  assert.equal(j[0].realized, 0);
  assert.equal(g.store.journal(a.id, g.season.n).filter((x) => x.kind === 'tax' && x.ts === j[0].ts).length, 0, 'keine Steuer');
  // Tagesbalken rückwirkend bereinigt
  const bars1 = g.store.dailyBars(sym, 50);
  for (const [i, x] of bars0.entries()) {
    assert.ok(near(bars1[i].c, x.c / 4, 1e-9), `Balken Tag ${x.day}`);
    assert.equal(bars1[i].v, Math.round(x.v * 4));
  }
  // Benachrichtigung, Chronik, Depot-Hinweis
  assert.ok(a.inbox.some((n) => /Aktiensplit NVLT 4:1/.test(n.title)));
  assert.ok(g.chronicle.list(sym).some((e) => e.kind === 'split' && /4:1/.test(e.title)));
  assert.equal(g.portfolio(a).positions.find((p) => p.symbol === sym).split?.label, '4:1');
  // weiterhandeln: Turbo nicht durch alte Umsätze ausgeknockt
  until(ctx, () => g.market.phase === 'continuous', 600);
  step(ctx, 5);
  assert.equal(turbo.status, 'active');
  assert.ok(s.last < before.last / 2, 'neuer Kurs auf dem bereinigten Niveau');

  // Neustart: Faktor gespeichert, Index und Bestände bleiben
  g.flush(true);
  const w10 = g.index().value, sh = s.shares, held = a.positions[sym].qty;   // umgerechnete Orders können beim Weiterhandeln ausgeführt worden sein
  const g2 = new Game({ store: new Store(ctx.dir), now: () => ctx.clock.t });
  const s2 = g2.stocks.get(sym);
  assert.equal(s2.splitF, 4);
  assert.equal(s2.baseShares, COMPANIES.find((c) => c.symbol === sym).shares * 4);
  assert.equal(s2.shares, sh);
  assert.ok(near(g2.index().value, w10, 1e-9), 'WIBO-10 nach Neustart gleich');
  assert.equal(g2.players.get(a.id).positions[sym].qty, held);
  assert.ok(g2.chronicle.list(sym).some((e) => e.kind === 'split'));
  assert.equal(g2.splits.lastOf(sym).num, 4);
});

test('Ankündigung: Kalender, Meldung, Ankündigungseffekt; wirksam zum Handelsbeginn; automatischer Auslöser', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Ankuendigung');
  toContinuous(ctx);
  const sym = 'AEGS';
  const s = g.stocks.get(sym);
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'market', qty: 30 });
  const fair0 = s.fair;
  const x = g.splits.announce(s, { num: 2, den: 1, lead: 1 });
  assert.ok(s.fair > fair0, 'kleiner positiver Ankündigungseffekt');
  assert.ok(s.fair / fair0 - 1 < 0.03);
  assert.ok(g.calendar(a).items.some((i) => i.kind === 'split' && i.symbol === sym));
  assert.ok(g.news.some((n) => /kündigt Aktiensplit 2:1 an/.test(n.title)));
  assert.equal(g.company(sym).split.pending.label, '2:1');
  assert.throws(() => g.splits.announce(s, { num: 2, den: 1 }), /bereits/);
  // noch nicht wirksam (auch nicht mitten im Handel)
  step(ctx, 3);
  assert.equal(a.positions[sym].qty, 30);
  const day0 = g.day;
  until(ctx, () => g.day > day0, 600);
  assert.equal(g.day, x.day);
  assert.ok(['preopen', 'opening'].includes(g.market.phase), 'wirksam zur Vorbörse');
  assert.equal(a.positions[sym].qty, 60);
  assert.equal(g.splits.pendingOf(sym), null);

  // automatischer Auslöser: Schwelle niedrig, Wahrscheinlichkeit 1
  const keep = { ...settings.game };
  try {
    Object.assign(settings.game, { splitThreshold: 50, splitDays: 1, splitProb: 1 });
    const hi = g.stocks.get('MEDX');
    g.splits.onClose();
    const p = g.splits.pendingOf('MEDX');
    assert.ok(p, 'MEDX (über 50 €) kündigt einen Split an');
    assert.equal(p.num, splitRatioFor(hi.close ?? hi.last, 50));
    assert.equal(g.splits.pendingOf(sym), null, 'AEGS: Split gerade erst vollzogen – Sperrfrist');
  } finally { Object.assign(settings.game, keep); }
});

test('Zusammenlegung 1:10: Spitzen in bar, Orders ohne ganze Aktie entfallen, Wert bleibt', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Pennyfan');
  toContinuous(ctx);
  const sym = 'NRLN';
  const s = g.stocks.get(sym);
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'market', qty: 105 });
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'limit', qty: 7, price: Math.round(s.last * 0.88 * 100) / 100, tif: 'gtc' });
  until(ctx, () => g.market.phase === 'closed');
  const eq0 = g.equity(a), cash0 = a.cash;
  g.splits.apply(s, { num: 1, den: 10 });
  assert.equal(a.positions[sym].qty, 10);
  assert.ok(near(a.cash, cash0 + 0.5 * g.priceOf(sym), 1e-9), 'halbe neue Aktie in bar ausgeglichen (zum Bewertungskurs, offex.js markPrice)');
  assert.ok(near(g.equity(a), eq0, 1e-9));
  assert.equal(g.portfolio(a).orders.filter((o) => o.symbol === sym).length, 0, 'Order über 7 alte Aktien entfällt');
  assert.ok(g.chronicle.list(sym).some((e) => e.kind === 'reverseSplit'));
});

test('Admin „Split jetzt“: außerhalb des Handels sofort, im Handel zum nächsten Handelsbeginn – mit Audit', async () => {
  const ctx = setup();
  const { g } = ctx;
  const admin = await player(g, 'Spielleitung');
  admin.isAdmin = true;
  toContinuous(ctx);
  const d = g.adminAction(admin, 'split', { value: { symbol: 'HNSA', ratio: '2:1' } });
  assert.equal(d.applied, false);
  assert.equal(d.effectiveDay, g.day + 1);
  until(ctx, () => g.market.phase === 'closed');
  const d2 = g.adminAction(admin, 'split', { value: { symbol: 'ROBO', ratio: 'auto' } });
  assert.equal(d2.applied, true);
  assert.ok(g.stocks.get('ROBO').splitF >= 2);
  assert.equal(g.store.auditLog(5).filter((x) => x.action === 'split').length, 2, 'Audit-Einträge');
  assert.throws(() => g.adminAction(admin, 'split', { value: { symbol: 'ROBO', ratio: '7:1' } }), /Ungültiges Verhältnis/);
});
