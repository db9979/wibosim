// Hebelprodukte: Bewertung (Black-Scholes), Spannen, Arbitragefreiheit, Handel mit dem Emittenten, Knock-out,
// Verfall mit Barausgleich, Finanzierungsanpassung, Saisonende, Dedup über clientId und alte Spielstände.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-deriv-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { blackScholes, floorValue, quotePair, warrantSpread, DERIV, IDX, RISK_TEXT } = await import('./derivatives.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dv-'))) {
  const clock = { t: Date.now() };
  const sent = [];
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t, sendTo: (pid, m) => sent.push({ pid, ...m }) });
  return { g, clock, sent, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 600) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous' && !ctx.g.stocks.get('NVLT').volaEndsAt);
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b} (±${eps})`);
const prods = (g, u, kind) => [...g.derivs.products.values()].filter((x) => x.status === 'active' && (!u || x.u === u) && (!kind || x.kind === kind));

test('Black-Scholes gegen Referenzwerte', () => {
  // Lehrbuchwerte (europäisch, ohne Dividende)
  near(blackScholes({ type: 'call', S: 100, K: 100, T: 1, r: 0.05, sigma: 0.2 }).price, 10.4506, 1e-3);
  near(blackScholes({ type: 'put', S: 100, K: 100, T: 1, r: 0.05, sigma: 0.2 }).price, 5.5735, 1e-3);
  near(blackScholes({ type: 'call', S: 42, K: 40, T: 0.5, r: 0.1, sigma: 0.2 }).price, 4.7594, 1e-3);
  near(blackScholes({ type: 'put', S: 42, K: 40, T: 0.5, r: 0.1, sigma: 0.2 }).price, 0.8086, 1e-3);
  near(blackScholes({ type: 'call', S: 42, K: 40, T: 0.5, r: 0.1, sigma: 0.2 }).delta, 0.7791, 1e-3);
  // Put-Call-Parität im Modell: C − P = (S − D) − K·e^(−rT)
  for (const [S, K, T, r, sigma, div] of [[100, 90, 0.3, 0.03, 0.4, 1.2], [50, 60, 1, 0.01, 0.25, 0], [10000, 10400, 0.1, 0.04, 0.18, 30]]) {
    const c = blackScholes({ type: 'call', S, K, T, r, sigma, div }).price, p = blackScholes({ type: 'put', S, K, T, r, sigma, div }).price;
    near(c - p, S - div - K * Math.exp(-r * T), 1e-6 * S);
  }
  // Dividenden verbilligen Calls und verteuern Puts; ohne Restlaufzeit gilt der innere Wert
  assert.ok(blackScholes({ type: 'call', S: 100, K: 100, T: 0.5, r: 0.03, sigma: 0.3, div: 2 }).price < blackScholes({ type: 'call', S: 100, K: 100, T: 0.5, r: 0.03, sigma: 0.3 }).price);
  assert.equal(blackScholes({ type: 'put', S: 80, K: 100, T: 0, r: 0.03, sigma: 0.3 }).price, 20);
});

test('Spanne, Mindest-Geldkurs, wertlose Scheine', () => {
  assert.equal(warrantSpread(0, 50), 0.01, 'am Geld, lange Laufzeit: 1 %');
  assert.ok(warrantSpread(2, 50) > warrantSpread(0.5, 50), 'weiter aus dem Geld → breiter');
  assert.ok(warrantSpread(0, 0.5) > warrantSpread(0, 10), 'kurz vor Fälligkeit → breiter');
  assert.ok(warrantSpread(5, 0) <= 0.15);
  const q = quotePair(1.234, 0.02);
  assert.ok(q.bid < 1.234 && q.ask > 1.234 && q.ask > q.bid);
  const cheap = quotePair(0.0012, 0.15);
  assert.equal(cheap.bid, 0.001, 'Mindest-Geldkurs 0,001 €');
  const worthless = quotePair(0.0001, 0.15);
  assert.equal(worthless.bid, 0, 'wertlos: Geld 0');
  assert.ok(worthless.ask >= 0.001, 'Brief nicht 0');
});

test('Produkte beim Start: Serien je Basiswert, Preis ≥ innerer Wert, Spanne 1–15 %, Calls etwas teurer', () => {
  const { g } = setup();
  const all = prods(g);
  assert.ok(all.length > 300, `${all.length} Produkte`);
  for (const u of ['NVLT', IDX, 'GOLD', 'OEL']) {
    assert.ok(prods(g, u, 'call').length >= 15 && prods(g, u, 'put').length >= 15, `Optionsscheine auf ${u}`);
    assert.deepEqual([...new Set(prods(g, u, 'call').map((x) => x.tenor))].sort(), ['1J', '1M', '1Q']);
  }
  for (const u of [IDX, 'GOLD', 'OEL', 'GAS', 'WIBC', 'NVLT']) assert.ok(prods(g, u, 'long').length >= 5 && prods(g, u, 'short').length >= 5, `Turbos auf ${u}`);
  assert.equal(prods(g, 'GAS', 'call').length, 0, 'keine Optionsscheine auf Gas');
  // Turbos mit Hebel 2–20
  const levs = prods(g, 'NVLT', 'long').map((x) => g.derivs.quote(x).lev);
  assert.ok(Math.min(...levs) < 2.5 && Math.max(...levs) > 15, levs.join());
  // Bewertung bei verschiedenen Kursen
  for (const shock of [0.6, 0.9, 1, 1.1, 1.6]) {
    for (const x of all) {
      const S = g.derivs.spot(x.u) * shock;
      const q = g.derivs.quote(x, { spot: S });
      if (q.ko) continue;
      assert.ok(q.mid + 1e-9 >= q.intrinsic, `${x.id}: Preis ≥ innerer Wert`);
      assert.ok(q.ask + 1e-9 >= q.intrinsic, `${x.id}: Brief ≥ innerer Wert`);
      assert.ok(q.ask > q.bid, `${x.id}: Brief > Geld`);
      assert.ok(q.bid === 0 || q.bid >= DERIV.tick, `${x.id}: Mindest-Geldkurs`);
      if (x.kind === 'call' || x.kind === 'put') assert.ok(q.spread >= 0.01 && q.spread <= 0.15, `${x.id}: Spanne ${q.spread}`);
    }
  }
  // Calls vs. Puts mit gleichem Abstand: meist etwas teurer (Zins), nicht erzwungen
  const S = g.derivs.spot('GOLD');
  const one = (kind, K) => g.derivs.quote({ kind, u: 'GOLD', strike: K, ratio: 0.1, expDay: g.day + 20, status: 'active' }).mid;
  assert.ok(one('call', S * 1.1) > one('put', S / 1.1) * 0.95);
});

test('Arbitragefreiheit: Put-Call-Parität, Untergrenzen, Kauf/Verkauf, Zeitwert, Spanne bei Verfall', () => {
  const { g } = setup();
  const d = g.derivs;
  const r = d.r();
  for (const c of prods(g, null, 'call')) {
    const p = [...d.products.values()].find((x) => x.kind === 'put' && x.u === c.u && x.strike === c.strike && x.expDay === c.expDay);
    assert.ok(p, 'zu jedem Call gibt es den Put');
    const days = d.daysLeft(c), T = days / g.cfg.daysPerYear, S = d.spot(c.u), div = d.divUntil(c.u, days);
    const qc = d.quote(c), qp = d.quote(p);
    const parity = (S - div - c.strike * Math.exp(-r * T)) * c.ratio;
    const tol = c.strike * c.ratio * (1 - Math.exp(-Math.abs(r) * T)) + (qc.ask - qc.bid) + (qp.ask - qp.bid) + 2 * DERIV.tick;
    assert.ok(Math.abs(qc.mid - qp.mid - parity) <= tol, `${c.id}/${p.id}: Parität grob eingehalten`);
    // Synthetik ohne Leerverkauf von Scheinen: Aktie + Put kaufen ≥ Basispreis + Dividenden (Bargeld bringt keine Zinsen)
    assert.ok(qp.ask / p.ratio + 1e-9 >= Math.max(0, p.strike - S + div), `${p.id}: Put ≥ K − S + D`);
    // Call + Aktie leerverkaufen: Call ≥ S − K
    assert.ok(qc.ask / c.ratio + 1e-9 >= S - c.strike, `${c.id}: Call ≥ S − K`);
  }
  for (const x of prods(g)) {
    const q0 = d.quote(x);
    // sofort zurückverkaufen: nie Gewinn
    assert.ok(q0.bid < q0.ask, `${x.id}: Kauf und Verkauf ohne Kursbewegung verliert`);
    // einen Handelstag später bei unverändertem Kurs: Geld morgen < Brief heute
    if (x.kind === 'call' || x.kind === 'put') {
      const q1 = d.quote(x, { days: Math.max(0, d.daysLeft(x) - 1) });
      assert.ok(q1.bid < q0.ask, `${x.id}: Zeitwert macht Halten nicht risikolos`);
      // Spanne bei Verfall: Barausgleich (innerer Wert) liegt nicht über dem Briefkurs
      const qEnd = d.quote(x, { days: 0 });
      assert.ok(qEnd.ask + 1e-9 >= qEnd.intrinsic, `${x.id}: Brief ≥ Barausgleich`);
    }
  }
});

test('Handel mit dem Emittenten: Risikohinweis, Kauf, Bewertung zum Geldkurs, kein Leerverkauf, Grenzen', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Hebelfan');
  toContinuous(ctx);
  const c = prods(g, 'NVLT', 'call').find((x) => x.tenor === '1Q');
  assert.throws(() => g.placeDeriv(a, { id: c.id, side: 'buy', qty: 100 }), (e) => e.needAck === true && e.message.includes(RISK_TEXT));
  const cash0 = a.cash;
  const q = g.derivs.quote(c);
  const o = g.placeDeriv(a, { id: c.id, side: 'buy', qty: 100, ack: true });
  assert.equal(o.status, 'filled');
  assert.equal(o.price, q.ask);
  assert.ok(a.derivAck, 'Hinweis bestätigt und gemerkt');
  const fee = 100 * q.ask * g.cfg.feeRate + g.cfg.fixedFee;
  near(a.cash, cash0 - 100 * q.ask - fee, 1e-6);
  assert.equal(a.derivs[c.id].qty, 100);
  assert.deepEqual(Object.keys(a.positions), [], 'keine Aktienposition');
  // Depot: eigene Gruppe, Wert zum Geldkurs, zählt zum Depotwert, belastet keine Margin
  const pf = g.portfolio(a);
  assert.equal(pf.derivs.length, 1);
  near(pf.derivs[0].value, 100 * g.derivs.quote(c).bid, 1e-9);
  near(g.equity(a), a.cash + 100 * g.derivs.quote(c).bid, 1e-6);
  assert.equal(g.margin(a).usage, 0);
  near(pf.equity, g.equity(a), 1e-6);
  // ohne Basiswertbewegung: sofortiger Verkauf bringt weniger als der Kauf gekostet hat
  assert.throws(() => g.placeDeriv(a, { id: c.id, side: 'sell', qty: 101 }), /Leerverkauf/);
  const p2 = prods(g, 'NVLT', 'put')[0];
  assert.throws(() => g.placeDeriv(a, { id: p2.id, side: 'sell', qty: 1 }), /Leerverkauf/);
  const sell = g.placeDeriv(a, { id: c.id, side: 'sell', qty: 100 });
  assert.ok(sell.realized < 0, 'Runde Kauf/Verkauf ist ein Verlust');
  assert.equal(a.derivs[c.id], undefined);
  // Grenzen: Ordergröße, Limit, Basiswert gesperrt
  const big = prods(g, IDX, 'long').sort((x, y) => g.derivs.quote(y).ask - g.derivs.quote(x).ask)[0];
  assert.throws(() => g.placeDeriv(a, { id: big.id, side: 'buy', qty: Math.ceil(DERIV.maxOrder / g.derivs.quote(big).ask) + 5 }), /je Order/);
  assert.throws(() => g.placeDeriv(a, { id: c.id, side: 'buy', qty: 10, limit: g.derivs.quote(c).ask * 0.5 }), /Limit/);
  // Basiswert wird nicht bewegt
  const s = g.stocks.get('NVLT');
  const last = s.last;
  g.placeDeriv(a, { id: c.id, side: 'buy', qty: 1000 });
  assert.equal(s.last, last, 'Basiswert unverändert');
  assert.equal(s.book.openOrdersOf(a.id).length, 0);
  // Fills: im Journal als „deriv“
  assert.ok(g.pendingFills.some((f) => f.kind === 'deriv' && f.symbol === c.id));
});

test('Dedup über clientId: Wiederholung kauft nicht doppelt', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Doppelt');
  toContinuous(ctx);
  const t = prods(g, 'GOLD', 'long')[0];
  const first = g.placeDeriv(a, { id: t.id, side: 'buy', qty: 10, ack: true, clientId: 'abc-12345678' });
  const again = g.placeDeriv(a, { id: t.id, side: 'buy', qty: 10, ack: true, clientId: 'abc-12345678' });
  assert.equal(again.duplicate, true);
  assert.equal(again.id, first.id);
  assert.equal(a.derivs[t.id].qty, 10, 'nur einmal gekauft');
  // dieselbe clientId einer Aktienorder kollidiert nicht mit Hebelprodukten
  const o = g.placeOrder(a, { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 1, price: Math.round(g.stocks.get('NVLT').last * 0.9 * 100) / 100, clientId: 'abc-12345678' });
  assert.equal(o.duplicate, undefined);
  g.placeDeriv(a, { id: t.id, side: 'buy', qty: 5, clientId: 'abc-87654321' });
  assert.equal(a.derivs[t.id].qty, 15);
});

test('Knock-out: sofortiger Verfall mit Benachrichtigung, Mein Tag, Toast; kein Kauf kurz davor', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const a = await player(g, 'Ausgeknockt');
  toContinuous(ctx);
  const s = g.stocks.get('NVLT');
  const t = prods(g, 'NVLT', 'long').sort((x, y) => y.strike - x.strike)[0];   // höchster Hebel
  s.last = Math.max(s.last, t.strike * 1.1);   // Zufallskurs nicht schon an der Schwelle
  g.placeDeriv(a, { id: t.id, side: 'buy', qty: 200, ack: true });
  const cost = a.derivs[t.id].qty * a.derivs[t.id].avgCost;
  // Knock-out-Nähe < 3 % → „Mein Tag“
  s.last = t.strike * 1.02;
  assert.ok(g.todo.items(a).some((x) => x.id === `dko-${t.id}` && x.group === 'urgent'));
  // Kauf zu nah an der Schwelle wird abgelehnt
  s.last = t.strike * 1.003;
  assert.throws(() => g.placeDeriv(a, { id: t.id, side: 'buy', qty: 10 }), /Knock-out-Schwelle/);
  // Kurs berührt die Schwelle: vor dem nächsten Takt ist auch kein Kauf/Verkauf mehr möglich
  s.last = t.strike * 0.999;
  assert.throws(() => g.placeDeriv(a, { id: t.id, side: 'sell', qty: 10 }), /Knock-out/);
  assert.equal(t.status, 'ko');
  assert.equal(a.derivs[t.id], undefined, 'Position ausgebucht');
  assert.ok(a.inbox.some((i) => i.kind === 'deriv' && i.title.includes('Knock-out')), 'Benachrichtigung');
  assert.ok(sent.some((m) => m.type === 'derivKO' && m.id === t.id && m.pid === a.id), 'Toast-Nachricht');
  assert.ok(g.todo.items(a).some((x) => x.id === `dhit-${t.id}`), 'Eintrag in Mein Tag');
  assert.ok(g.pendingFills.some((f) => f.kind === 'derivKO' && near2(f.realized, -cost)));
  assert.ok(a.achievements.includes('lever_ko'));
  // Knock-out im Takt (zwischenzeitliche Berührung über die Umsätze)
  const t2 = prods(g, 'NVLT', 'long').sort((x, y) => y.strike - x.strike)[0];
  s.last = g.stocks.get('NVLT').fair;
  g.placeDeriv(a, { id: t2.id, side: 'buy', qty: 10 });
  s.tape.unshift({ symbol: 'NVLT', price: t2.strike - 0.01, qty: 1, ts: g.clock.now() + 500 });
  ctx.clock.t += 1000; g.derivs.tick();
  assert.equal(t2.status, 'ko', 'Berührung zwischen zwei Takten zählt');
  // der Emittent legt neue Turbos auf
  g.derivs.issue({ warrants: false });
  assert.ok(prods(g, 'NVLT', 'long').length >= 5);
});
const near2 = (a, b) => Math.abs(a - b) < 1e-6;

test('Verfall mit Barausgleich zum Referenzkurs (Durchschnitt, sonst Schluss), danach ausgebucht', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const a = await player(g, 'Verfall');
  toContinuous(ctx);
  const s = g.stocks.get('NVLT');
  const c = prods(g, 'NVLT', 'call').filter((x) => x.strike < s.last).sort((x, y) => x.strike - y.strike)[0];   // im Geld
  const p = prods(g, 'NVLT', 'put').filter((x) => x.strike < s.last * 0.85)[0];                                 // weit aus dem Geld
  g.placeDeriv(a, { id: c.id, side: 'buy', qty: 50, ack: true });
  if (p) g.placeDeriv(a, { id: p.id, side: 'buy', qty: 50 });
  c.expDay = g.day; if (p) p.expDay = g.day;   // heute fällig
  assert.ok(g.todo.items(a).some((x) => x.id === `dexp-${c.id}` && x.group === 'today'), 'Mein Tag: heute fällig');
  assert.ok(g.calendar(a).items.some((i) => i.kind === 'expiry' && i.title.includes(g.derivs.name(c))), 'Kalender: eigene Fälligkeit');
  const day = g.day;
  until(ctx, () => g.day > day || g.market.phase === 'closed');
  assert.equal(c.status, 'expired');
  // Referenzkurs: Durchschnittskurs der letzten Handelsminuten samt Schlussauktion, ohne Umsatz der Schlusskurs
  assert.ok(['vwap', 'close'].includes(c.settleRef.kind));
  if (c.settleRef.kind === 'close') near(c.settleSpot, s.close, 1e-9);
  near(c.settleRef.close, s.close, 1e-9);
  assert.ok(Math.abs(c.settleSpot / s.close - 1) < 0.03, 'Durchschnitt nahe am Schluss');
  const expect = Math.round(Math.max(0, c.settleSpot - c.strike) * c.ratio * 1e4) / 1e4;
  near(c.settle, expect, 1e-9);
  assert.equal(a.derivs[c.id], undefined, 'ausgebucht');
  const f = g.pendingFills.find((x) => x.kind === 'derivExpiry' && x.symbol === c.id) ?? null;
  const fromStore = f ?? g.store.journal(a.id, g.season.n).find((x) => x.kind === 'derivExpiry' && x.symbol === c.id);
  assert.ok(fromStore, 'Abrechnung im Journal');
  near(fromStore.price, expect, 1e-9);
  assert.ok(sent.some((m) => m.type === 'derivExpiry' && m.id === c.id));
  if (p) { assert.equal(p.status, 'expired'); assert.equal(p.settle, 0, 'aus dem Geld: wertlos'); }
  // verfallene Serien werden ersetzt (rollierend)
  g.derivs.issue();
  assert.ok(prods(g, 'NVLT', 'call').every((x) => x.expDay >= g.day));
  assert.ok(prods(g, 'NVLT', 'call').some((x) => x.tenor === '1M'));
});

test('Finanzierungsanpassung der Turbos: Basispreis wandert täglich, nie zugunsten des Inhabers', () => {
  const { g } = setup();
  const d = g.derivs;
  const L = prods(g, 'GOLD', 'long')[0], Sh = prods(g, 'GOLD', 'short')[0];
  const kL = L.strike, kS = Sh.strike;
  const dpy = g.cfg.daysPerYear;
  g.macro.rate = 2.5;
  d.lastFin = null;
  d.onNewDay();
  near(L.strike, kL * (1 + (0.025 + DERIV.finSpread) / dpy), 1e-3);
  near(Sh.strike, kS * (1 + (0.025 - DERIV.finSpread) / dpy), 1e-3);
  assert.ok(L.strike > kL && Sh.strike < kS);
  // zweimal am selben Tag: keine doppelte Anpassung
  const k2 = L.strike; d.onNewDay(); assert.equal(L.strike, k2);
  // hoher Zins: Short-Basispreis steigt nicht (sonst risikoloser Zins mit Turbo Short + Aktie)
  g.macro.rate = 9; d.lastFin = null;
  const k3 = Sh.strike; d.onNewDay();
  assert.ok(Sh.strike <= k3);
});

test('Battles, Clan-Fonds, Massenhandel', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Regeltreu');
  toContinuous(ctx);
  a.derivAck = true;
  const call = prods(g, 'NVLT', 'call')[0], put = prods(g, 'NVLT', 'put')[0];
  // Clan-Fonds: nicht erlaubt
  const fund = { id: 'f:test', owner: a.id, kind: 'fund', cash: 50_000, positions: {}, realized: 0, fees: 0, trades: 0, rules: { noShort: true } };
  g.battleAccounts.set(fund.id, fund);
  g.clubs.managedFund = () => fund;
  assert.throws(() => g.placeDeriv(a, { id: call.id, side: 'buy', qty: 1, account: 'fund' }), /Clan-Fonds/);
  // Battle „Nur Long“: Call ja, Put nein
  const bacc = { id: 'b:test', owner: a.id, cash: 50_000, positions: {}, realized: 0, fees: 0, trades: 0, rules: { noShort: true } };
  g.battleAccounts.set(bacc.id, bacc);
  const orig = g.resolveAccount.bind(g);
  g.resolveAccount = (p, w) => (w === 'battle' ? bacc : orig(p, w));
  assert.throws(() => g.placeDeriv(a, { id: put.id, side: 'buy', qty: 1, account: 'battle' }), /steigende/);
  g.placeDeriv(a, { id: call.id, side: 'buy', qty: 5, account: 'battle' });
  assert.equal(bacc.derivs[call.id].qty, 5);
  // Battle „3 Aktien“: Basiswert muss erlaubt sein
  bacc.rules = { symbols: ['VOLT'] };
  assert.throws(() => g.placeDeriv(a, { id: call.id, side: 'buy', qty: 1, account: 'battle' }), /Battle nur erlaubt/);
  // Massenhandel: höchstens DERIV.perMinute Orders je Minute
  const t = prods(g, 'OEL', 'long')[0];
  let err = null;
  for (let i = 0; i < DERIV.perMinute + 2 && !err; i++) { try { g.placeDeriv(a, { id: t.id, side: 'buy', qty: 1 }); } catch (e) { err = e; } }
  assert.match(err?.message ?? '', /pro Minute/);
  // Einsatzgrenze je Basiswert
  g.derivs.rate.clear();
  a.cash = 1e6;
  const gold = prods(g, 'GOLD', 'call');
  assert.throws(() => { for (const x of gold) g.placeDeriv(a, { id: x.id, side: 'buy', qty: Math.floor(20_000 / g.derivs.quote(x).ask) }); }, /je Basiswert/);
});

test('Saisonende: alles zum Geldkurs ausgebucht, danach leeres Depot', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Saisonschluss');
  toContinuous(ctx);
  // WIBC läuft rund um die Uhr: bis zur Handelszeit können alle Short-Turbos ausgeknockt sein – dann wie beim
  // nächsten Tageswechsel neue Turbos auflegen (vorher gelegentlich undefined → Test schlug zufällig fehl)
  if (!prods(g, 'WIBC', 'short').length) g.derivs.issue({ warrants: false });
  const c = prods(g, IDX, 'call')[3], t = prods(g, 'WIBC', 'short')[0];
  assert.ok(c && t, 'Optionsschein und Short-Turbo vorhanden');
  g.placeDeriv(a, { id: c.id, side: 'buy', qty: 300, ack: true });
  g.placeDeriv(a, { id: t.id, side: 'buy', qty: 100 });
  const expect = a.cash + 300 * g.derivs.quote(c).bid + 100 * g.derivs.quote(t).bid;
  const eq = g.equity(a);
  near(eq, expect, 1e-6);
  g.derivs.liquidateAll('season');
  near(a.cash, expect, 1e-6);
  assert.deepEqual(a.derivs, {});
  assert.ok(g.pendingFills.filter((f) => f.kind === 'derivSeason').length === 2);
  g.placeDeriv(a, { id: c.id, side: 'buy', qty: 10 });
  g.endSeason();
  assert.deepEqual(a.derivs, {}, 'neue Saison: keine Hebelprodukte');
  assert.equal(a.cash, g.cfg.startCash);
});

test('Alter Spielstand ohne Hebelprodukte: Produkte werden beim Laden erzeugt, Positionen bleiben erhalten', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dv-old-'));
  const ctx = setup(dir);
  const a = await player(ctx.g, 'Altspieler');
  toContinuous(ctx);
  const c = prods(ctx.g, 'NVLT', 'call')[2];
  ctx.g.placeDeriv(a, { id: c.id, side: 'buy', qty: 20, ack: true });
  a.derivs.WHZZZZ = { qty: 10, avgCost: 1.5 };    // Produkt, das es nicht mehr gibt
  ctx.g.markDirty(a);
  ctx.g.flush(true);
  // Neustart mit Emittentendaten: Position bleibt
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  const a2 = g2.byName('Altspieler');
  assert.equal(a2.derivs[c.id].qty, 20);
  assert.equal(g2.derivs.products.get(c.id).strike, c.strike);
  assert.equal(a2.derivs.WHZZZZ, undefined, 'unbekanntes Produkt: Einsatz erstattet');
  near(a2.cash, a.cash + 15, 1e-6);
  // Spielstand von vor den Hebelprodukten (keine Metadaten, Spieler ohne derivs)
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dv-old2-'));
  const st = new Store(dir2);
  const g3 = new Game({ store: st, now: () => ctx.clock.t });
  const b = await player(g3, 'Veteran');
  delete b.derivs;
  g3.markDirty(b);
  g3.flush(true);
  st.db.prepare('DELETE FROM meta WHERE key = ?').run('derivs');
  const g4 = new Game({ store: new Store(dir2), now: () => ctx.clock.t });
  assert.ok(g4.derivs.products.size > 300, 'Produkte erzeugt');
  const b4 = g4.byName('Veteran');
  assert.equal(b4.derivs, undefined);
  assert.equal(g4.portfolio(b4).derivs.length, 0);
  near(g4.equity(b4), b4.cash, 1e-6);
});

test('Alter Spielstand: beendetes Hebelprodukt ohne Endtag wird beim Laden zum Aufräumen freigegeben', async () => {
  const { Derivs } = await import('./derivatives.js');
  const g = { day: 300, cfg: settings.game, clock: { now: () => Date.now() } };
  const d = new Derivs(g, { products: [
    { id: 'WH00B1', kind: 'long', u: 'NVLT', strike: 10, ratio: 0.1, status: 'delisted' },
    { id: 'WH00B2', kind: 'long', u: 'NVLT', strike: 10, ratio: 0.1, status: 'ko', endDay: null },
    { id: 'WH00B3', kind: 'long', u: 'NVLT', strike: 10, ratio: 0.1, status: 'active' },
  ] });
  assert.equal(d.products.get('WH00B1').endDay, 0);
  assert.equal(d.products.get('WH00B2').endDay, 0);
  assert.equal(d.products.get('WH00B3').endDay, undefined, 'laufende Produkte bleiben unberührt');
});
