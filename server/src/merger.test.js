import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-merger-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { INDEX_SYMBOLS } = await import('./world.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mg-')), t0 = Date.now()) {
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

test('Fusion: Umtausch in allen Konten, Einstand, Leerverkäufe, Arbitrage, Orders, Hebel, Rückzug ohne Abfindung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const events = [];
  g.achievements = { onEvent: (...a) => events.push(a) };
  const a = await player(g, 'Zielaktionaer'), c = await player(g, 'Rundzahl'), b = await player(g, 'Leerverkaeufer');
  const arb = await player(g, 'Arbitrage'), w = await player(g, 'Beobachter'), riv = await player(g, 'Rivale');
  riv.rival = { char: 'value', active: false, mem: {} };
  toContinuous(ctx);
  const T = 'GRNH', Bs = 'HLIO';
  const t = g.stocks.get(T), bu = g.stocks.get(Bs);
  g.placeOrder(a, { symbol: T, side: 'buy', type: 'market', qty: 2 });
  g.placeOrder(a, { symbol: T, side: 'buy', type: 'limit', qty: 5, price: Math.round(t.last * 0.9 * 100) / 100, tif: 'gtc' });
  g.placeOrder(a, { symbol: T, side: 'sell', type: 'stop', qty: 2, trigger: Math.round(t.last * 0.92 * 100) / 100 });
  w.watch = [T]; w.alerts = [{ id: 'al1', symbol: T, price: Math.round(t.last * 1.3 * 100) / 100, dir: 'above', ts: Date.now() }];
  w.derivAck = true;
  const call = [...g.derivs.products.values()].find((p) => p.u === T && p.kind === 'call' && p.status === 'active');
  g.placeDeriv(w, { id: call.id, side: 'buy', qty: 100, ack: true });

  const d = g.merger.announce({ target: T, buyer: Bs, ratio: 0.25 });
  assert.equal(d.ratio, 0.25);
  assert.equal(g.tickers().find((x) => x.symbol === T).corp, 'merger');
  assert.equal(g.tickers().find((x) => x.symbol === Bs).corp, 'merger');
  const v = g.company(T, a.id).corporate.merger;
  assert.equal(v.role, 'target');
  assert.ok(near(v.exchangeValue, Math.round(0.25 * bu.last * 100) / 100, 1e-9));
  assert.ok(g.calendar().items.some((i) => /Hauptversammlung/.test(i.title)));
  assert.throws(() => g.merger.announce({ target: Bs }), /Fusion/);
  assert.throws(() => g.splits.apply(bu, { num: 2, den: 1 }), /Fusion angekündigt/);   // Umtauschverhältnis gilt für die alte Stückzahl
  assert.throws(() => g.corp.takeover(T), /Übernahme/);

  // Bestände nach der Ankündigung (Einstand gezielt gesetzt)
  a.positions[T] = { qty: 37, avgCost: 10 };
  c.positions[T] = { qty: 40, avgCost: 8 };
  b.positions[T] = { qty: -20, avgCost: 12 };
  arb.positions[T] = { qty: 100, avgCost: 9 };          // Fusions-Arbitrage: Ziel long …
  arb.positions[Bs] = { qty: -30, avgCost: 45 };        // … Käufer short
  riv.positions[T] = { qty: 8, avgCost: 9.5 };
  const fund = { ...blank, id: 'f:test', owner: w.id, kind: 'fund', cash: 1000, positions: { [T]: { qty: 50, avgCost: 11 } } };
  const bat = { ...blank, id: 'b:test', owner: w.id, kind: 'battle', cash: 1000, positions: { [T]: { qty: 6, avgCost: 10 } } };
  g.battleAccounts.set(fund.id, fund); g.battleAccounts.set(bat.id, bat);
  const eengy = g.stocks.get('EENGY');
  const uT = eengy.asset.basket[T] ?? 0, uB = eengy.asset.basket[Bs] ?? 0;
  const tSh = t.shares, bSh = bu.shares, cT = t.fund.consensus, cB = bu.fund.consensus;
  const cashA = a.cash, cashB = b.cash, taxA = a.tax?.paid ?? 0;

  const ok = g.merger.decide(d, true);
  assert.equal(ok, true);
  const B = bu.last, px = Math.round(0.25 * B * 100) / 100;
  assert.equal(g.merger.deals.length, 0);
  // Ziel eingestellt mit Grund „merger“, Umtauschwert als eingefrorener Kurs
  assert.equal(t.delisted?.reason, 'merger');
  assert.equal(t.delisted.by, Bs);
  assert.ok(near(t.delisted.price, px, 1e-9));
  // Aktionär: 37 × 0,25 = 9,25 → 9 HLIO + 0,25 bar; Einstand übertragen
  assert.equal(a.positions[T], undefined);
  assert.equal(a.positions[Bs].qty, 9);
  assert.ok(near(a.positions[Bs].avgCost, 10 / 0.25, 1e-12));
  assert.ok(near(a.cash - cashA + (a.tax?.paid ?? 0) - taxA, 0.25 * B, 1e-9), 'Bruchteil bar zum Käuferkurs (abzüglich Steuer)');
  // runde Stückzahl: kein Barausgleich, keine Steuer
  assert.equal(c.positions[Bs].qty, 10);
  assert.equal(c.tax?.paid ?? 0, 0);
  // Leerverkauf des Ziels → Leerverkauf des Käufers
  assert.equal(b.positions[T], undefined);
  assert.equal(b.positions[Bs].qty, -5);
  assert.ok(near(b.positions[Bs].avgCost, 12 / 0.25, 1e-12));
  assert.ok(near(b.cash, cashB, 1e-9), 'ganze Stücke: kein Geld');
  // Arbitrage: 25 HLIO eingebucht, mit −30 verrechnet → −5 bleiben, Gewinn gegen den übertragenen Einstand realisiert
  assert.equal(arb.positions[Bs].qty, -5);
  assert.ok(near(arb.realized, 25 * (45 - 9 / 0.25), 1e-9));
  // Rivale, Fonds, Battle
  assert.equal(riv.positions[Bs].qty, 2);
  assert.equal(fund.positions[Bs].qty, 12);
  assert.ok(near(fund.cash - 1000, 0.5 * B, 1e-9));
  assert.equal(bat.positions[Bs].qty, 1);
  // keine zusätzliche Abfindung durch den Rückzug
  g.flush(true);
  for (const p of [a, b, c, arb]) assert.ok(!g.store.journal(p.id, g.season.n).some((r) => r.kind === 'delist'), `${p.name}: keine Abfindungsbuchung`);
  const ja = g.store.journal(a.id, g.season.n);
  assert.ok(ja.some((r) => r.kind === 'merger' && r.symbol === T && r.realized === 0));
  assert.ok(ja.some((r) => r.kind === 'merger' && r.symbol === Bs && r.qty === 9));
  assert.ok(ja.some((r) => r.kind === 'mergerCash'));
  assert.ok(!g.store.journal(c.id, g.season.n).some((r) => r.kind === 'tax'), 'Umtausch steuerfrei');
  // Orders gestrichen, Kursalarm und Merkliste auf den Käufer umgestellt
  assert.equal(g.portfolio(a).orders.filter((o) => o.symbol === T).length, 0);
  assert.equal(g.ex.condOrders.filter((x) => x.symbol === T).length, 0);
  assert.ok(a.inbox.some((n) => /gestrichen/.test(n.title)));
  assert.deepEqual(w.watch, [Bs]);
  assert.equal(w.alerts[0].symbol, Bs);
  // Hebelprodukt zum Umtauschwert abgerechnet
  assert.equal(call.status, 'expired');
  assert.ok(near(call.settle, Math.round(Math.max(0, px - call.strike) * call.ratio * 1e4) / 1e4, 1e-9));
  // Käufer: Aktien und Zahlen zusammengeführt
  assert.equal(bu.shares, bSh + Math.round(tSh * 0.25));
  assert.ok(near(bu.fund.consensus, (cB * bSh + cT * tSh) / bu.shares, 1e-9));
  // Index: Nachrücker, ETF-Korb umgetauscht
  assert.ok(!INDEX_SYMBOLS.has(T));
  assert.equal(INDEX_SYMBOLS.size, 10);
  assert.equal(eengy.asset.basket[T], undefined);
  if (uT) assert.ok(eengy.asset.basket[Bs] > uB, 'Branchen-ETF hält jetzt mehr HLIO');
  // Meldung, Erfolge-Haken
  assert.ok(g.news.some((n) => /Fusion vollzogen/.test(n.title)));
  assert.ok(events.some(([pid, kind, x]) => pid === a.id && kind === 'mergerConverted' && x.to === Bs && x.qty === 9));
  assert.ok(a.inbox.some((n) => /Fusion vollzogen/.test(n.title)));
  assert.equal(g.company(T).delisted.reason, 'merger');
  step(ctx, 20);
  assert.ok(!g.tickers().some((x) => x.symbol === T));
});

test('Fusion: Kursdynamik in der Ankündigung und Scheitern', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Spekulant');
  toContinuous(ctx);
  const t = g.stocks.get('KRMA'), bu = g.stocks.get('NVLT');
  settings.game.mergerFailProb = 0.2;
  const sa = g.econ.fv(t);
  const d = g.merger.announce({ target: 'KRMA', buyer: 'NVLT' });
  assert.ok(d.p > 0.5 && d.p < 1);
  assert.ok(d.ratio > 0);
  // innerer Wert = p × Umtauschwert + (1 − p) × eigener Wert
  const fv = g.econ.fv(t);
  assert.ok(near(fv, d.p * d.ratio * bu.fair + (1 - d.p) * sa, 0.02), 'Umtauschwert mit Vollzugschance eingepreist');
  assert.ok(fv > sa, 'Aufschlag');
  // Ziel läuft mit dem Käufer mit
  const f0 = t.fair;
  bu.fair *= 1.1;
  g.merger.tick();
  const wgt = (d.p * d.ratio * bu.fair) / t.fv;
  assert.ok(near(t.fair, f0 * (1 + Math.min(1, wgt) * 0.1), 1e-6), 'fairer Kurs des Ziels folgt dem Käufer');
  // Hauptversammlung stimmt zu, Kartellamt untersagt → gescheitert
  a.positions.KRMA = { qty: 40, avgCost: 18 };
  const before = g.econ.fv(t);
  g.merger.decide(d, false);
  assert.equal(g.merger.deals.length, 0);
  assert.ok(!t.delisted);
  assert.equal(a.positions.KRMA.qty, 40);
  assert.ok(g.econ.fv(t) < before, 'Aufschlag fällt weg');
  assert.ok(g.news.some((n) => /Fusion gescheitert/.test(n.title)));
  assert.equal(g.merger.state.history[0].status, 'failed');
  assert.ok(a.inbox.some((n) => /gescheitert/.test(n.title)));
  settings.game.mergerFailProb = 0.15;
});

test('Fusion: Neustart während der Ankündigung, Ablauf über die Handelstage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mg-r-'));
  const ctx = setup(dir);
  const { g } = ctx;
  const a = await player(g, 'Neustart');
  a.positions.ROBO = { qty: 50, avgCost: 90 };
  g.markDirty(a);
  const det = g.adminAction({ name: 'admin' }, 'merger', { value: { target: 'ROBO', buyer: 'STHL' } });
  assert.equal(det.target, 'ROBO');
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  const d = g2.merger.deals[0];
  assert.ok(d, 'Fusion übersteht den Neustart');
  assert.equal(g2.tickers().find((x) => x.symbol === 'ROBO').corp, 'merger');
  const sa = g2.econ.valueOf(g2.stocks.get('ROBO'), g2.econ.ctx());
  assert.ok(sa > 0);
  // Hauptversammlung am voteDay (Zufall ausgeschaltet über Wahrscheinlichkeiten 1)
  Object.assign(d, { pHv: 1, pK: 1 });
  g2.day = d.voteDay;
  g2.merger.newDay();
  assert.equal(d.stage, 'antitrust');
  g2.day = d.endDay;
  g2.merger.newDay();
  assert.equal(g2.stocks.get('ROBO').delisted?.reason, 'merger');
  const pa = g2.players.get(a.id);
  assert.equal(pa.positions.ROBO, undefined);
  assert.equal(pa.positions.STHL.qty, Math.floor(50 * d.ratio + 1e-9));
  g2.flush(true);
  const g3 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.equal(g3.stocks.get('ROBO').delisted?.reason, 'merger');
  assert.equal(g3.merger.deals.length, 0);
  assert.equal(g3.merger.state.history[0].status, 'done');
  assert.equal(g3.stocks.get('STHL').shares, g2.stocks.get('STHL').shares, 'Aktienzahl des Käufers gespeichert');
});

test('Fusionsziel: Größe einer Spielerfirma als Unternehmenswert, Computerfirmen nach Börsenwert (Paket 8)', async () => {
  const { targetSize } = await import('./npchooks.js');
  const npc = { last: 50, shares: 2e6, fund: { bs: { nd: -40e6, debt: 10e6, cash: 50e6 } } };
  assert.equal(targetSize(npc), 50 * 2e6, 'Computerfirma: Börsenwert, Nettoschulden zählen nicht');
  const mk = (nd, br) => ({ firm: true, last: 50, shares: 2e6, fund: { bs: { nd, debt: 0, cash: 0, ...(br ? { br } : {}) } } });
  const kasse = mk(-60e6), frei = mk(-5e6), schulden = mk(30e6);
  assert.equal(targetSize(kasse), 40e6, 'volle Kasse: Börsenwert minus Kasse');
  assert.equal(targetSize(frei), 95e6, 'Reserve ausgegeben: kein kleineres Ziel mehr');
  assert.equal(targetSize(schulden), 130e6, 'Schulden zählen dazu');
  assert.equal(targetSize(mk(-200e6)), 25e6, 'mindestens ein Viertel des Börsenwerts');
  assert.equal(targetSize(mk(-5e6, { debt: 20e6, cash: 0 })), 115e6, 'Brückenfinanzierung zählt zu den Schulden');
  assert.equal(targetSize({ firm: true, last: 50, shares: 2e6, fund: { bs: { bank: true, nd: 99e6 } } }), 100e6, 'Spielerbank: Börsenwert');
  assert.equal(targetSize({ firm: true, last: 50, shares: 2e6 }), 100e6, 'ohne Bilanz: Börsenwert');
});
