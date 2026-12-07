import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-spin-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { POOL_KEYS } = await import('../public/js/logopool.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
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
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const blank = { cash: 0, realized: 0, fees: 0, trades: 0, recalls: [], borrowAccrued: 0, derivs: {} };

test('Abspaltung: Wertgleichheit, alle Kontenarten, Einstand, Leerverkäufer, Orders, Hebel, Indizes und Logo', async () => {
  const ctx = setup();
  const { g } = ctx;
  const events = [];
  g.achievements = { onEvent: (...a) => events.push(a) };
  const a = await player(g, 'Aktionaer'), c = await player(g, 'Rundzahl'), b = await player(g, 'Leerverkaeufer'), w = await player(g, 'Beobachter');
  const riv = await player(g, 'Rivale');
  riv.rival = { char: 'value', active: false, mem: {} };
  toContinuous(ctx);
  const sym = 'NVLT';
  const s = g.stocks.get(sym);
  // Orders, Stopp, Kursalarm, Hebelprodukt
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'limit', qty: 5, price: Math.round(s.last * 0.88 * 100) / 100, tif: 'gtc' });
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'market', qty: 3 });
  g.placeOrder(a, { symbol: sym, side: 'sell', type: 'stop', qty: 3, trigger: Math.round(s.last * 0.9 * 100) / 100 });
  const stop = g.ex.condOrders.find((x) => x.symbol === sym && x.owner === a.id);
  const trig0 = stop.trigger;
  w.alerts = [{ id: 'al1', symbol: sym, price: 200, dir: 'above', ts: Date.now() }];
  a.derivAck = true;
  const put = [...g.derivs.products.values()].find((p) => p.u === sym && p.kind === 'put' && p.status === 'active');
  g.placeDeriv(a, { id: put.id, side: 'buy', qty: 50, ack: true });
  // Bestände (Einstand gezielt gesetzt): Haupt-, Battle-, Fondsdepot, Leerverkauf, Rivale
  a.positions[sym] = { qty: 103, avgCost: 100 };
  c.positions[sym] = { qty: 40, avgCost: 90 };
  b.positions[sym] = { qty: -41, avgCost: 120 };
  riv.positions[sym] = { qty: 20, avgCost: 130 };
  const fund = { ...blank, id: 'f:test', owner: w.id, kind: 'fund', cash: 1000, positions: { [sym]: { qty: 50, avgCost: 110 } } };
  const bat = { ...blank, id: 'b:test', owner: w.id, kind: 'battle', cash: 1000, positions: { [sym]: { qty: 7, avgCost: 140 } } };
  g.battleAccounts.set(fund.id, fund); g.battleAccounts.set(bat.id, bat);

  const x = g.spinoff.announce({ symbol: sym, alpha: 0.2, ratio: 4 });
  assert.equal(x.ratio, 4);
  assert.ok(g.marks.of(x.symbol), 'Logo bei der Ankündigung reserviert');
  assert.ok(POOL_KEYS.tech.includes(g.marks.of(x.symbol)), 'Logo aus dem Pool der Branche');
  assert.ok(g.calendar().items.some((i) => /Abspaltung/.test(i.title)));
  assert.equal(g.tickers().find((t) => t.symbol === sym).corp, 'spinoff');
  assert.equal(g.company(sym, a.id).corporate.spinoff.role, 'parent');
  assert.ok(a.inbox.some((n) => /Abspaltung bei NVLT/.test(n.title)));
  assert.throws(() => g.spinoff.announce({ symbol: sym }), /Abspaltung angekündigt/);
  // kein Aktiensplit während der Ankündigung (das Bezugsverhältnis bezieht sich auf die alte Stückzahl)
  assert.throws(() => g.splits.apply(g.stocks.get(sym), { num: 2, den: 1 }), /Abspaltung angekündigt/);
  assert.throws(() => g.splits.announce(g.stocks.get(sym), { num: 2, den: 1 }), /Abspaltung angekündigt/);

  // Stichtag
  const P0 = s.last, cons0 = s.fund.consensus, rev0 = s.fund.quarters.at(-1).revenue, debt0 = s.fund.bs.debt;
  const ids = ['WIBOMID', 'WIBOSMALL', 'WIBOALL'];
  const idx0 = Object.fromEntries(ids.map((id) => [id, g.indices.value(id)]));
  const w10 = g.index().value;
  const etfs0 = [...g.stocks.values()].filter((e) => e.kind === 'etf').map((e) => [e, g.etfs.nav(e)]);
  const q0 = g.derivs.quote(put);
  const shares0 = s.shares;
  const cashA = a.cash, cashB = b.cash, taxA = a.tax?.paid ?? 0;
  x.recordDay = g.day;
  g.spinoff.newDay();
  assert.equal(g.spinoff.pending.length, 0);
  const ch = g.stocks.get(x.symbol);
  assert.ok(ch && ch.kind === 'stock' && !ch.delisted, 'Tochter gelistet');
  const C = ch.last, P1 = s.last, f = P1 / P0;
  // Wertgleichheit je Aktie (bis auf Rundung auf Cent)
  assert.ok(Math.abs(P1 + C / 4 - P0) < 0.006, `Mutter ${P1} + Tochter ${C}/4 = vorher ${P0}`);
  assert.ok(near(C, 0.2 * P0 * 4, 0.01));
  assert.equal(ch.shares, Math.floor(shares0 / 4));
  assert.ok(ch.ipo?.spinoff?.from === sym);
  assert.ok(g.tickers().some((t) => t.symbol === ch.symbol));
  assert.equal(g.marks.of(ch.symbol), g.marks.of(x.symbol));
  // Fundamentaldaten: Anteil wandert zur Tochter
  assert.ok(near(s.fund.consensus, cons0 * f, 1e-9));
  assert.ok(Math.abs(s.fund.quarters.at(-1).revenue + ch.fund.quarters.at(-1).revenue - rev0) <= 2, 'Umsatz aufgeteilt');
  assert.ok(near(s.fund.bs.debt + ch.fund.bs.debt, debt0, 1e-9), 'Schulden aufgeteilt');
  assert.ok(near(ch.fund.consensus * ch.shares, cons0 * shares0 * (1 - f), 1e-6), 'Gewinn der Tochter = abgezogener Gewinn');
  assert.ok(ch.fv > 0 && Math.abs(Math.log(ch.fv / C)) < 0.5, 'innerer Wert der Tochter plausibel');
  // Aktionär: 103 / 4 = 25 Tochteraktien + 0,75 bar; Einstand aufgeteilt
  assert.equal(a.positions[ch.symbol].qty, 25);
  assert.ok(near(a.positions[sym].avgCost, 100 * f, 1e-12));
  assert.ok(near(a.positions[ch.symbol].avgCost, 100 * (1 - f) * 4, 1e-12));
  assert.ok(near(a.cash - cashA + (a.tax?.paid ?? 0) - taxA, 0.75 * C, 1e-9), 'Bruchteil bar (abzüglich Steuer)');
  const before = 103 * P0, after = 103 * P1 + 25 * C + 0.75 * C;
  assert.ok(Math.abs(after - before) < 103 * 0.006, 'Depotwert unverändert');
  // runde Stückzahl: kein Barausgleich, keine Steuer
  assert.equal(c.positions[ch.symbol].qty, 10);
  assert.equal(c.tax?.paid ?? 0, 0);
  // Leerverkäufer liefert die Tochter mit
  assert.equal(b.positions[sym].qty, -41);
  assert.equal(b.positions[ch.symbol].qty, -10);
  assert.ok(near(b.positions[ch.symbol].avgCost, 120 * (1 - f) * 4, 1e-12));
  assert.ok(b.cash < cashB, 'Bruchteil bezahlt der Leerverkäufer');
  // Rivale, Clan-Fonds, Battle-Depot
  assert.equal(riv.positions[ch.symbol].qty, 5);
  assert.equal(fund.positions[ch.symbol].qty, 12);
  assert.ok(near(fund.cash - 1000, 0.5 * C, 1e-9));
  assert.equal(bat.positions[ch.symbol].qty, 1);
  // Orders: ruhende gelöscht, Stopp angepasst; Kursalarm angepasst
  assert.equal(g.portfolio(a).orders.filter((o) => o.symbol === sym).length, 0);
  assert.ok(near(stop.trigger, Math.round(trig0 * f * 100) / 100, 1e-9));
  assert.ok(near(w.alerts[0].price, Math.round(200 * f * 100) / 100, 1e-9));
  assert.ok(a.inbox.some((n) => /Orders NVLT gelöscht/.test(n.title)));
  assert.ok(a.inbox.some((n) => /im Depot/.test(n.title)));
  // Hebelprodukt: innerer Wert bleibt
  const q1 = g.derivs.quote(put);
  assert.ok(Math.abs(q1.intrinsic - q0.intrinsic) < 0.01, 'innerer Wert des Puts unverändert');
  assert.ok(a.inbox.some((n) => /Angepasst:/.test(n.title)));
  // Indizes und ETFs ohne Sprung
  assert.ok(near(g.index().value, w10, 1e-9), 'WIBO-10 ohne Sprung');
  for (const id of ids) assert.ok(near(g.indices.value(id), idx0[id], 1e-5), `${id} ohne Sprung`);
  for (const [e, nav] of etfs0) assert.ok(near(g.etfs.nav(e), nav, 1e-5), `${e.symbol}: NAV unverändert (bis auf Cent-Rundung)`);
  // Erfolge-Haken, Journal
  assert.ok(events.some(([pid, kind, d]) => pid === a.id && kind === 'spinoffReceived' && d.symbol === ch.symbol && d.qty === 25));
  g.flush(true);
  const j = g.store.journal(a.id, g.season.n);
  const ins = j.find((r) => r.kind === 'spinoff');
  assert.equal(ins.qty, 25);
  assert.equal(ins.realized, 0);
  assert.ok(j.some((r) => r.kind === 'spinoffCash'));
  assert.ok(!g.store.journal(c.id, g.season.n).some((r) => r.kind === 'tax'), 'Einbuchung ohne Steuer');
  // Handel in der Tochter möglich, Ansicht vorhanden
  assert.equal(g.company(ch.symbol, a.id).corporate.spinoff.role, 'child');
  step(ctx, 30);
  assert.ok(ch.last > 0 && Number.isFinite(ch.fair));
});

test('Abspaltung: Neustart während der Ankündigung und nach dem Stichtag', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sp-r-'));
  const ctx = setup(dir);
  const { g } = ctx;
  const a = await player(g, 'Neustart');
  a.positions.VOLT = { qty: 60, avgCost: 80 };
  g.markDirty(a);
  const x = g.adminAction({ name: 'admin' }, 'spinoff', { value: { symbol: 'VOLT', ratio: 3 } });
  const mark = g.marks.of(x.child);
  assert.ok(mark);
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.equal(g2.spinoff.pending.length, 1);
  assert.equal(g2.marks.of(x.child), mark, 'reservierte Marke übersteht den Neustart');
  assert.throws(() => g2.ipo.announce({ sector: 'auto', name: x.name }), /vergeben/);
  const p = g2.spinoff.pending[0];
  p.recordDay = g2.day;
  g2.spinoff.newDay();
  const ch = g2.stocks.get(x.child);
  assert.ok(ch);
  assert.equal(g2.players.get(a.id).positions[x.child].qty, 20);
  g2.flush(true);
  const g3 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  const ch3 = g3.stocks.get(x.child);
  assert.ok(ch3 && !ch3.delisted, 'Tochter nach Neustart gelistet');
  assert.equal(ch3.shares, ch.shares);
  assert.ok(near(ch3.fund.consensus, ch.fund.consensus, 1e-12), 'Zahlen der Tochter gespeichert');
  assert.equal(g3.players.get(a.id).positions[x.child].qty, 20);
  assert.equal(g3.marks.of(x.child), mark);
  assert.equal(g3.spinoff.state.history[0].symbol, x.child);
});

test('Abspaltung: automatische Auswahl, Sperren und Einstellungen', async () => {
  const { g } = setup();
  settings.game.spinoffEnabled = false;
  g.spinoff.newDay();
  assert.equal(g.spinoff.pending.length, 0, 'aus: keine automatische Abspaltung');
  const c = g.spinoff.candidates();
  assert.ok(c.length > 3);
  const med = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.last * s.shares).sort((x, y) => x - y)[30];
  assert.ok(c.every((s) => s.last * s.shares >= med * 0.5), 'nur größere Konzerne');
  settings.game.spinoffEnabled = true;
  g.spinoff.state.nextDay = g.day;
  g.spinoff.newDay();
  assert.equal(g.spinoff.pending.length, 1, 'an: Ankündigung');
  settings.game.spinoffEnabled = false;
  const x = g.spinoff.pending[0];
  assert.ok(x.ratio >= 1 && x.alpha > 0 && x.alpha < 0.5);
  // Fusion und Übernahme sperren die Mutter
  assert.throws(() => g.merger.announce({ target: x.parent }), /Abspaltung/);
  assert.equal(g.corp.bidders(g.stocks.get('KRMA')).some((s) => s.symbol === x.parent), false);
});
