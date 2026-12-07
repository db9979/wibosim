import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-delist-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { INDEX_SYMBOLS } = await import('./world.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dl-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous');
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const near = (a, b, tol = 1e-6) => Math.abs(a / b - 1) < tol;

test('Insolvenz ohne Sanierung: Long und Short glattgestellt, Orders weg, Index ohne Sprung, Aktie nicht mehr handelbar', async () => {
  const ctx = setup();
  const { g } = ctx;
  const released = [];
  { const orig = g.marks.release.bind(g.marks); g.marks.release = (sym, o) => { released.push(sym); return orig(sym, o); }; }          // Logo-Pool (falls vorhanden) bekommt die Marke zurück
  const a = await player(g, 'Langhalter'), b = await player(g, 'Leerverkaeufer'), w = await player(g, 'Beobachter');
  toContinuous(ctx);
  const sym = 'KRMA';
  assert.ok(INDEX_SYMBOLS.has(sym), 'Testaktie steckt im WIBO-10');
  const s = g.stocks.get(sym);
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'market', qty: 100 });
  g.placeOrder(b, { symbol: sym, side: 'sell', type: 'market', qty: 80 });
  assert.equal(a.positions[sym].qty, 100);
  assert.equal(b.positions[sym].qty, -80);
  const lim = Math.round(s.last * 0.9 * 100) / 100;
  g.placeOrder(a, { symbol: sym, side: 'buy', type: 'limit', qty: 10, price: lim, tif: 'gtc' });
  g.placeOrder(a, { symbol: sym, side: 'sell', type: 'stop', qty: 50, trigger: s.last * 0.95 });
  assert.ok(g.portfolio(a).orders.length >= 1 && g.portfolio(a).cond.length >= 1);
  w.watch = [sym]; w.alerts = [{ id: 'x1', symbol: sym, price: s.last * 1.1, dir: 'above', ts: Date.now() }];
  // Hebelprodukt auf die Aktie
  const put = [...g.derivs.products.values()].find((p) => p.u === sym && p.kind === 'put' && p.status === 'active');
  assert.ok(put, 'Optionsschein auf die Aktie vorhanden');
  g.placeDeriv(a, { id: put.id, side: 'buy', qty: 100, ack: true });
  const ew10 = g.stocks.get('EW10');
  const nav0 = g.etfs.nav(ew10), u0 = ew10.asset.basket[sym], px0 = s.last;
  const cashA = a.cash, cashB = b.cash;

  const r = g.credit.default(s, 0.3, { liquidate: true, why: 'Testabwicklung' });
  assert.ok(r.delisted, 'abgewickelt statt saniert');
  assert.equal(s.delisted.reason, 'insolvency');
  assert.equal(s.delisted.price, 0);
  // Positionen: Aktionär geht leer aus, Leerverkäufer deckt zu 0 € ein
  assert.equal(a.positions[sym], undefined);
  assert.equal(b.positions[sym], undefined);
  assert.ok(Math.abs(put.settle - put.ratio * put.strike) < 1e-6, 'Optionsschein mit innerem Wert zum Abfindungskurs 0 € abgerechnet');
  assert.equal(a.derivs[put.id], undefined);
  assert.ok(a.cash > cashA, 'Gutschrift aus dem Put (abzüglich Steuer)');
  assert.ok(b.cash <= cashB + 1e-6 && cashB - b.cash < 0.3 * 80 * s.delisted.last, 'Eindecken zu 0 € kostet nichts (nur Steuer auf den Gewinn)');
  assert.ok(b.realized > 0, 'Leerverkäufer realisiert den Gewinn');
  assert.equal(put.status, 'expired');
  // Orders und bedingte Orders gelöscht, Merkliste und Kursalarm bereinigt
  assert.equal(g.portfolio(a).orders.filter((o) => o.symbol === sym).length, 0);
  assert.equal(g.ex.condOrders.filter((c) => c.symbol === sym).length, 0);
  assert.deepEqual(w.watch, []);
  assert.deepEqual(w.alerts, []);
  assert.ok(a.inbox.some((n) => /von der Börse genommen/.test(n.title)));
  // Index ohne Sprung, Nachrücker im WIBO-10, ETF-NAV unverändert
  for (const [id, v] of Object.entries(r.liquidation.index.before)) assert.ok(near(r.liquidation.index.after[id], v, 1e-9), `${id} springt nicht`);
  assert.ok(near(g.index().value, r.liquidation.index.before.WIBO10, 1e-9));
  assert.equal(INDEX_SYMBOLS.size, 10);
  assert.ok(!INDEX_SYMBOLS.has(sym));
  assert.ok(r.liquidation.replacement && INDEX_SYMBOLS.has(r.liquidation.replacement));
  for (const id of ['WIBOMID', 'WIBOSMALL', 'WIBOALL']) assert.equal(g.indices.st.idx[id].units[sym], undefined, `${id} ohne ${sym}`);
  assert.equal(ew10.asset.basket[sym], undefined);
  assert.ok(near(g.etfs.nav(ew10), nav0 - u0 * px0, 1e-9), 'ETF-NAV sinkt genau um den Ausfall, das Umschichten selbst ändert ihn nicht');
  // nicht mehr handelbar, nicht mehr in Marktliste und Suche
  assert.throws(() => g.placeOrder(a, { symbol: sym, side: 'buy', type: 'market', qty: 1 }), /von der Börse genommen/);
  assert.throws(() => g.after.addAlert(a, { symbol: sym, price: 1 }), /von der Börse genommen/);
  assert.ok(!g.tickers().some((t) => t.symbol === sym));
  assert.ok(!g.corp.stocks().includes(s));
  assert.equal(g.ex.status(s), 'closed');
  // Meldung und Ansicht
  assert.ok(g.news.some((n) => String(n.id).startsWith('delist-') && n.symbol === sym));
  assert.ok(g.events.some((e) => /Rückzug von der Börse/.test(e.text)));
  const c = g.company(sym);
  assert.equal(c.delisted.reason, 'insolvency');
  assert.deepEqual(released, [sym]);
  // Journal: Abfindung als eigene Buchung
  g.flush(true);
  const j = g.store.journal(a.id, g.season.n).filter((x) => x.kind === 'delist');
  assert.equal(j.length, 1);
  assert.equal(j[0].qty, 100);
  assert.equal(j[0].price, 0);
  // weiterlaufen: Kurs bleibt eingefroren, keine Zahlen/HV/Börsengang-Fehler
  step(ctx, 150);
  assert.equal(s.last, 0);
  assert.ok(!g.agm.open.some((m) => m.symbol === sym));
});

test('Squeeze-out: nach Übernahme mit hoher Annahmequote werden alle zum Angebotspreis abgefunden', async () => {
  const ctx = setup();
  const { g } = ctx;
  settings.game.delistTakeover = true;
  try {
    const a = await player(g, 'Andiener'), h = await player(g, 'Halter'), sh = await player(g, 'Shorty');
    toContinuous(ctx);
    for (const [p, q] of [[a, 60], [h, 40], [sh, -30]]) g.placeOrder(p, { symbol: 'GRNH', side: q > 0 ? 'buy' : 'sell', type: 'market', qty: Math.abs(q) });
    const o = g.corp.takeover('GRNH', 'HLIO');
    g.corp.tender(a, 'GRNH', 60);
    Object.assign(o, { p: 1, endDay: g.day, accept: 0.99 });
    g.corp.newDay();
    const s = g.stocks.get('GRNH');
    assert.equal(s.delisted?.reason, 'takeover');
    assert.equal(s.delisted.price, o.price);
    assert.equal(s.delisted.by, 'HLIO');
    for (const p of [a, h, sh]) assert.equal(p.positions.GRNH, undefined);
    g.flush(true);
    const jh = g.store.journal(h.id, g.season.n).find((x) => x.kind === 'delist');
    assert.equal(jh.price, o.price);
    assert.equal(jh.qty, 40);
    const js = g.store.journal(sh.id, g.season.n).find((x) => x.kind === 'delist');
    assert.equal(js.side, 'buy');
    assert.equal(g.store.journal(a.id, g.season.n).find((x) => x.symbol === 'GRNH' && x.side === 'sell').kind, 'tender');
    assert.ok(g.news.some((n) => /Squeeze-out/.test(n.title)));

    // niedrige Annahmequote: Übernahme gelingt, Aktie bleibt gelistet (Abfindungsangebot wie bisher)
    const o2 = g.corp.takeover('KRMA', 'NVLT');
    Object.assign(o2, { p: 1, endDay: g.day, accept: 0.5 });
    g.corp.newDay();
    assert.ok(!g.stocks.get('KRMA').delisted);
    assert.ok(g.stocks.get('KRMA').control);
  } finally { settings.game.delistTakeover = false; }
});

test('Neustart: eingestellte Aktie, Indexzusammensetzung und Basis bleiben erhalten', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dl-r-'));
  const ctx = setup(dir);
  const { g } = ctx;
  const a = await player(g, 'Neustart');
  toContinuous(ctx);
  g.placeOrder(a, { symbol: 'MEDX', side: 'buy', type: 'market', qty: 20 });
  const r = g.adminAction(a, 'delist', { value: { symbol: 'MEDX' } });
  assert.equal(g.stocks.get('MEDX').delisted.reason, 'admin');
  const members = [...INDEX_SYMBOLS].sort();
  const idx = g.index().value;
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  const s2 = g2.stocks.get('MEDX');
  assert.ok(s2.delisted, 'Zustand übersteht den Neustart');
  assert.equal(s2.delisted.price, r.price);
  assert.deepEqual([...INDEX_SYMBOLS].sort(), members);
  assert.ok(near(g2.index().value, idx, 1e-6), 'Indexstand nach Neustart gleich');
  assert.ok(!g2.tickers().some((t) => t.symbol === 'MEDX'));
  assert.equal(g2.delist.history[0].symbol, 'MEDX');
  assert.equal(g2.players.get(a.id).positions.MEDX, undefined);
  assert.throws(() => g2.placeOrder(g2.players.get(a.id), { symbol: 'MEDX', side: 'buy', type: 'market', qty: 1 }), /von der Börse genommen/);
  const ctx2 = { g: g2, clock: ctx.clock };
  step(ctx2, 120);
  assert.ok(!g2.tickers().some((t) => t.symbol === 'MEDX'));
});

test('Sanierung bleibt möglich; Abwicklung nach Regel (erneute Insolvenz, sehr niedriger Restwert)', async () => {
  const ctx = setup();
  const { g } = ctx;
  const s = g.stocks.get('VOLT');
  const sh0 = s.shares;
  const r = g.credit.default(s, 0.35);
  assert.ok(!r.delisted && !s.delisted, 'saniert wie bisher');
  assert.ok(s.shares > sh0 * 10, 'Gläubiger übernehmen die Mehrheit');
  // zweite Insolvenz kurz danach: abwickeln
  const why = g.delist.insolvencyRule(s, { recovery: 0.4, bank: false, equity: 1e9, prevDefaultDay: s.fund.cr.defaulted });
  assert.match(why, /erneute Insolvenz/);
  // sehr niedriger Restwert bzw. Bank ohne Eigenkapital
  const t = g.stocks.get('STHL');
  assert.match(g.delist.insolvencyRule(t, { recovery: 0.2, bank: false, equity: 1, prevDefaultDay: null }), /Restwert/);
  assert.match(g.delist.insolvencyRule(t, { recovery: 0.4, bank: true, equity: -5, prevDefaultDay: null }), /Eigenkapital/);
  assert.equal(g.delist.insolvencyRule(t, { recovery: 0.4, bank: false, equity: 1, prevDefaultDay: null }), null);
  settings.game.delistInsolvency = false;
  try { assert.equal(g.delist.insolvencyRule(t, { recovery: 0.2, bank: false, equity: 1, prevDefaultDay: null }), null, 'abschaltbar'); }
  finally { settings.game.delistInsolvency = true; }
  // natürliche zweite Insolvenz → Abwicklung, Anleihen eingestellt
  const r2 = g.credit.default(s, 0.4);
  assert.ok(r2.delisted && s.delisted);
  for (const b of [...g.stocks.values()].filter((x) => x.kind === 'bond' && x.issuer === 'VOLT')) assert.ok(b.delisted, `${b.symbol} eingestellt`);
  // Logo-Pool ist vorhanden; die Freigabe greift über g.marks.release
  assert.equal(typeof g.marks.release, 'function');
});

test('Börsengänge: unter der Ziel-Anzahl kommen sie häufiger', async () => {
  const { g } = setup();
  settings.game.ipoTargetStocks = 0;
  const normal = g.ipo.everyDays();
  assert.equal(normal, settings.game.ipoEveryDays);
  settings.game.ipoTargetStocks = g.ipo.listedCount() + 3;
  assert.ok(g.ipo.everyDays() < normal);
  g.adminAction({ name: 'Test' }, 'delist', { value: { symbol: 'AEGS' } });
  assert.equal(g.ipo.listedCount(), settings.game.ipoTargetStocks - 4);
  settings.game.ipoTargetStocks = 60;
});
