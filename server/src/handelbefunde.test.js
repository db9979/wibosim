// Befunde aus dem Rundgang durch den Handel (Wochenendhandel): Klartext bei Limit gegen die Market-Maker-Quote,
// einheitliche Basis der Tagesänderung, ETF „seit Auflage“ inkl. Ausschüttungen, Gewinnserie, Gesetzesnamen,
// Singular/Plural der Handelstage, Orderfluss und Umsätze über einen Neustart, Zinskurve aus den Marktrenditen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hb-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { dayBase, dayChangePct, sessionChangePct } = await import('./offex.js');
const { streakText } = await import('./fundamentals.js');
const { eveFill } = await import('../public/js/evefill.js');
const { tdIn } = await import('../public/js/util.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hb-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, dir, clock };
}

test('Abend-/Wochenendhandel: Limit unter dem Brief wird nicht ausgeführt, sonst zur Quote', () => {
  const q = { bid: 89.34, ask: 91.6 };
  assert.deepEqual(eveFill(q, 'buy', 'limit', 89.5), { fills: false, price: null, quote: 91.6 });
  assert.deepEqual(eveFill(q, 'buy', 'limit', 91.6), { fills: true, price: 91.6, quote: 91.6 });
  assert.deepEqual(eveFill(q, 'buy', 'limit', 95), { fills: true, price: 91.6, quote: 91.6 }, 'ausgeführt zum Brief, nicht zum Limit');
  assert.equal(eveFill(q, 'sell', 'limit', 90).fills, false);
  assert.deepEqual(eveFill(q, 'sell', 'limit', 89), { fills: true, price: 89.34, quote: 89.34 });
  assert.deepEqual(eveFill(q, 'buy', 'market'), { fills: true, price: 91.6, quote: 91.6 });
  assert.equal(eveFill(q, 'buy', 'limit', null).fills, false);
  assert.equal(eveFill(null, 'buy', 'market').fills, false);
});

test('Tagesänderung: eine Basis – Vortagesschluss, mit außerbörslichem Kurs der Schlusskurs', () => {
  const s = { last: 89.5, close: 99.6, prevClose: 105.95, ah: null, allDay: false };
  assert.equal(dayBase(s), 105.95);
  assert.ok(Math.abs(dayChangePct(s) - (89.5 / 105.95 - 1) * 100) < 1e-9);
  s.ah = { venue: 'weekend', ts: 1 };
  assert.equal(dayBase(s), 99.6);
  assert.ok(Math.abs(dayChangePct(s) - -10.1406) < 1e-3, 'wie die Marktliste (ah.change)');
  assert.ok(Math.abs(sessionChangePct(s) - -5.993) < 1e-3, 'Handelstag: Schluss ggü. Vortag');
  const coin = { last: 404, close: 600, prevClose: 600, ah: { venue: 'weekend' }, allDay: true };
  assert.equal(dayBase(coin), 600, 'Krypto: immer Vortag');
});

test('Depot, ETF-Bestandteile, Watchlist und Marktliste zeigen dieselbe Tagesänderung', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Heutetester', password: 'geheim123' })).player;
  const s = g.stocks.get('NVLT');
  Object.assign(s, { prevClose: 105.95, close: 99.6, last: 89.5, ah: { venue: 'weekend', ts: Date.now() } });
  p.positions.NVLT = { qty: 10, avgCost: 90 };
  p.watch = ['NVLT'];
  const list = g.tickers().find((t) => t.symbol === 'NVLT').change;
  const depot = g.portfolio(p).positions.find((x) => x.symbol === 'NVLT').dayChange;
  const etf = g.etfs.detail(g.stocks.get('EW10')).members.find((m) => m.symbol === 'NVLT').change;
  assert.ok(Math.abs(list - depot) < 0.01, `Marktliste ${list} vs. Depot ${depot}`);
  assert.ok(Math.abs(list - etf) < 0.01, `Marktliste ${list} vs. ETF ${etf}`);
  const w = g.after.plan(p).watch.find((x) => x.symbol === 'NVLT');
  assert.ok(Math.abs(w.eveChange - list) < 0.01, 'Watchlist „Abend“ = Marktliste');
  assert.ok(Math.abs(w.change - g.tickers().find((t) => t.symbol === 'NVLT').dayChange) < 0.01, 'Watchlist „Tag“ = „am Handelstag“ der Wertseite');
});

test('ETF seit Auflage: Gesamtertrag zählt alle Ausschüttungen mit, der Korb allein ist kleiner', () => {
  const { g } = setup();
  const e = g.stocks.get('EW10');
  e.asset.start.nav = 100;
  e.asset.dists = [{ day: 3, amount: 1.29 }, { day: 2, amount: 1.89 }];
  e.asset.distSum = 7.35;   // mehr als die Liste (sie hält nur die letzten Ausschüttungen)
  const nav = g.etfs.nav(e), d = g.etfs.detail(e);
  assert.ok(Math.abs(d.sinceStart.etf - ((nav + 7.35) / 100 - 1)) < 1e-9);
  assert.ok(d.sinceStart.etf > d.sinceStart.basket, 'mit Ausschüttungen besser als nur der Korb');
  assert.equal(d.sinceStart.distSum, 7.35);
  delete e.asset.distSum;   // älterer Spielstand: Summe aus der Liste
  assert.ok(Math.abs(g.etfs.detail(e).sinceStart.distSum - 3.18) < 1e-9);
});

test('Gewinnserie: Text sagt, wogegen gezählt wird (Vorjahresquartal)', () => {
  assert.equal(streakText({ streak: { yoy: 4, beat: 0 } }), '4 Quartale in Folge über Vorjahr');
  assert.equal(streakText({ streak: { yoy: 1, beat: 3 } }), '3 Quartale in Folge über den Erwartungen');
  assert.equal(streakText({ streak: { yoy: 1, beat: 1 } }), '');
});

test('Gesetzeswirkung je Aktie: Name aus dem Katalog statt Schlüssel, Beschluss vor Inkrafttreten', () => {
  const { g } = setup();
  const s = g.stocks.get('NVLT');
  s.fund.policy = [{ log: Math.log(1 - 0.037), startDay: g.day + 2, days: 63, bill: 'aiact' }, { log: Math.log(1.1), startDay: g.day, days: 63, bill: 'studie-MD-123' }];
  const pol = g.company('NVLT').policy;
  assert.equal(pol[0].bill, 'Strenge KI-Regulierung');
  assert.equal(pol[0].startDay - pol[0].passedDay, settings.game.inForceDays);
  assert.equal(pol[1].bill, 'Studie MD-123');
  assert.equal(pol[1].passedDay, null);
  assert.equal(g.pol.billTitle('repeal:aiact'), 'Aufhebung: Strenge KI-Regulierung');
  assert.equal(g.pol.billTitle('gibtsnicht'), 'gibtsnicht');
});

test('Handelstage: Singular und Plural', () => {
  assert.equal(tdIn(1), 'in 1 Handelstag');
  assert.equal(tdIn(3), 'in 3 Handelstagen');
});

test('Orderfluss des Tags und letzte Umsätze überstehen einen Neustart', () => {
  const { g, dir, clock } = setup();
  const s = g.stocks.get('NVLT');
  s.flow.mm = 1200; s.flow.noise = 300; s.playerFlow = 252;
  s.flowPrev = { ...s.flow, players: 10, day: g.day };
  s.tape.unshift({ symbol: 'NVLT', price: 89.5, qty: 252, side: 'sell', ts: clock.t, player: true, auction: false, evening: true });
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => clock.t });
  const s2 = g2.stocks.get('NVLT');
  assert.equal(s2.flow.mm, 1200);
  assert.equal(s2.playerFlow, 252);
  assert.equal(s2.tape[0].price, 89.5);
  assert.ok(g2.company('NVLT').flowPrev, 'Orderfluss Vortag');
  assert.ok(Object.keys(s2.flow).length >= 5, 'alle Arten vorhanden');
});

test('Zinskurve der Anzeige: 2 und 10 Jahre wie die Rendite der Staatsanleihen', () => {
  const { g } = setup();
  const b10 = g.stocks.get('WIB10');
  b10.last = b10.last * 0.98;   // Marktkurs weicht vom inneren Wert ab
  const cv = g.assets.curveView();
  const y10 = g.assets.info(b10).yield, y2 = g.assets.info(g.stocks.get('WIB2')).yield;
  assert.ok(Math.abs(cv.y10 - y10) < 1e-12 && Math.abs(cv.y2 - y2) < 1e-12);
  assert.equal(cv.points.find((p) => p.T === 10).y, cv.y10);
  assert.ok(Math.abs(cv.spread - (y10 - y2)) < 1e-12);
  assert.ok(Math.abs(cv.model.y10 - g.assets.curve().y10) < 1e-12, 'Modell bleibt abrufbar');
  assert.ok(Math.abs(g.tickers().find((t) => t.symbol === 'WIB10').yield - cv.y10) < 0.001, 'Kopf der Anleihe = Zinskurve');
});
