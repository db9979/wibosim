// Beteiligungen: Meldeschwellen (Stimmrechtsmitteilung hoch/runter), Zurechnung über Battle-Depot und Clan-Fonds,
// Pflichtangebot ab 30 % (Bestätigung, Finanzierung, Mindestpreis, Andienung, anteilige Zuteilung), neue Saison.
// Aktienzahl wird im Test verkleinert, damit Schwellen mit Spielgeld erreichbar sind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hold-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { levelOf, THRESHOLDS } = await import('./holdings.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, taxEnabled: false, holdingsEnabled: true, mandatoryOffer: true });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-h-'))), now: () => clock.t });
  return { g, clock };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const stakeNews = (g, sym) => g.news.filter((n) => n.source === 'Stimmrechtsmitteilung' && n.symbol === sym);

test('Schwellen: 3/5/…/75 %, nur erreichte Stufe zählt', () => {
  assert.deepEqual(THRESHOLDS, [3, 5, 10, 15, 20, 25, 30, 50, 75]);
  assert.equal(levelOf(2.99), 0);
  assert.equal(levelOf(3), 3);
  assert.equal(levelOf(29.9), 25);
  assert.equal(levelOf(30), 30);
  assert.equal(levelOf(80), 75);
});

test('Stimmrechtsmitteilung beim Über- und Unterschreiten, mit Namen; Aktionärsstruktur und eigener Anteil', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Großaktionärin');
  toContinuous(ctx);
  const s = g.stocks.get('KRFT');
  s.shares = 10_000;
  const o = g.placeOrder(a, { symbol: 'KRFT', side: 'buy', type: 'market', qty: 400 });
  assert.equal(o.status, 'filled');
  step(ctx);
  assert.equal(a.stakes.KRFT, 3);
  let n = stakeNews(g, 'KRFT');
  assert.equal(n.length, 1);
  assert.match(n[0].title, /Großaktionärin hält 4 % an .* Meldeschwelle 3 % überschritten/);
  // Struktur auf der Detailseite
  const c = g.company('KRFT', a.id);
  assert.equal(c.structure.major[0].name, 'Großaktionärin');
  assert.ok(Math.abs(c.structure.major[0].pct - 4) < 1e-9);
  assert.ok(Math.abs(c.structure.freeFloat - 96) < 1e-9);
  assert.equal(c.stake.level, 3);
  assert.equal(c.stake.next, 5);
  assert.equal(c.stake.nextQty, 100);
  assert.equal(c.stake.offerQty, 2600);
  // weiterer Kauf innerhalb derselben Stufe: keine neue Meldung
  g.placeOrder(a, { symbol: 'KRFT', side: 'buy', type: 'market', qty: 50 });
  step(ctx);
  assert.equal(stakeNews(g, 'KRFT').length, 1);
  // Verkauf unter 3 %: Meldung „unterschritten“, Stufe gelöscht
  g.placeOrder(a, { symbol: 'KRFT', side: 'sell', type: 'market', qty: 300 });
  step(ctx);
  n = stakeNews(g, 'KRFT');
  assert.equal(n.length, 2);
  assert.match(n[0].title, /Meldeschwelle 3 % unterschritten/);
  assert.equal(a.stakes.KRFT, undefined);
  // Leerverkauf zählt nicht
  g.placeOrder(a, { symbol: 'KRFT', side: 'sell', type: 'market', qty: 1000 });
  step(ctx);
  assert.ok(a.positions.KRFT.qty < 0);
  assert.equal(stakeNews(g, 'KRFT').length, 2);
  // Abschaltbar
  settings.game.holdingsEnabled = false;
  try {
    g.placeOrder(a, { symbol: 'KRFT', side: 'buy', type: 'market', qty: 1500 });
    step(ctx);
    assert.equal(stakeNews(g, 'KRFT').length, 2);
  } finally { settings.game.holdingsEnabled = true; }
});

test('Zurechnung: Battle-Depot und selbst verwalteter Clan-Fonds zählen zur Person', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Fondsmanager');
  const s = g.stocks.get('STHL');
  s.shares = 10_000;
  const blank = { cash: 0, realized: 0, fees: 0, trades: 0, recalls: [], borrowAccrued: 0 };
  g.battleAccounts.set('f:test', { ...blank, id: 'f:test', owner: a.id, kind: 'fund', positions: { STHL: { qty: 300, avgCost: s.last } } });
  g.battleAccounts.set('b:test', { ...blank, id: 'b:test', owner: a.id, kind: 'battle', positions: { STHL: { qty: 150, avgCost: s.last } } });
  a.positions.STHL = { qty: 100, avgCost: s.last };
  const r = g.holdings.check(a.id, 'STHL');
  assert.equal(r.lvl, 5);
  assert.match(stakeNews(g, 'STHL')[0].title, /5,5 % .*davon 3 % über den Clan-Fonds/);
  const st = g.holdings.structure(s);
  assert.equal(st.major.length, 1);
  assert.ok(Math.abs(st.major[0].fundPct - 3) < 1e-9);
  // Fill im Battle-Depot löst die Prüfung für den Eigentümer aus
  g.holdings.noteFill({ owner: a.id, account: 'b:test', symbol: 'STHL', qty: 10, side: 'buy', kind: 'trade' });
  assert.ok(g.holdings.pending.has(`${a.id}\tSTHL`));
});

test('Pflichtangebot ab 30 %: Bestätigung, Finanzierung, Mindestpreis, Reservierung, Andienung, anteilige Zuteilung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Bieterin');
  const b = await player(g, 'Kleinaktionär');
  const c = await player(g, 'Zweitaktionärin');
  toContinuous(ctx);
  const s = g.stocks.get('HLIO');
  s.shares = 10_000;
  a.positions.HLIO = { qty: 2900, avgCost: s.last };
  a.cash = 2_000_000;
  // viele Aktien bei anderen: das Pflichtangebot wäre nicht finanzierbar
  b.positions.HLIO = { qty: Math.ceil(5_000_000 / s.last), avgCost: s.last };
  assert.throws(() => g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 200 }), (e) => e.needAck === 'offer' && /Pflichtangebot/.test(e.message));
  assert.throws(() => g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 200, ackOffer: true }), /Finanzierung fehlt/);
  // unter 30 % bleibt alles wie gehabt
  assert.equal(g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 50 }).status, 'filled');
  // finanzierbar
  b.positions.HLIO = { qty: 300, avgCost: s.last };
  c.positions.HLIO = { qty: 200, avgCost: s.last };
  const free0 = g.freeCash(a);
  const o = g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 100, ackOffer: true });
  assert.equal(o.status, 'filled');
  step(ctx);
  assert.equal(a.stakes.HLIO, 30);
  const off = g.holdings.offerOf(a.id, 'HLIO');
  assert.ok(off, 'Pflichtangebot veröffentlicht');
  assert.ok(g.news.some((n) => n.source === 'Pflichtangebot' && n.title.includes('Bieterin')));
  // Mindestpreis: höchster eigener Kaufpreis und Durchschnittskurs
  const paidMax = Math.max(...g.pendingFills.filter((f) => f.owner === a.id && f.symbol === 'HLIO' && f.side === 'buy').map((f) => f.price));
  assert.ok(off.price >= paidMax - 1e-9, `${off.price} ≥ ${paidMax}`);
  assert.ok(off.price >= g.holdings.vwap('HLIO') - 0.01);
  const floor = Math.max(off.basis.maxPaid, off.basis.vwap);   // gerundete Angaben; Preis wird auf den Cent aufgerundet
  assert.ok(off.price >= floor - 0.005 && off.price - floor < 0.011, `${off.price} vs. ${floor}`);
  // Reservierung im Hauptdepot: Preis × übrige Spieleraktien (500)
  assert.ok(Math.abs(g.holdings.hold(a) - off.price * 500) < 1e-6);
  assert.ok(g.freeCash(a) < free0 - off.price * 500 + 1, 'Kaufkraft sinkt um die Reservierung');
  // kein zweites Angebot, keine weitere Bestätigung nötig
  g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 10 });
  step(ctx);
  assert.equal(g.corp.offers.filter((x) => x.mandatory).length, 1);
  // Ansicht
  const vb = g.company('HLIO', b.id).offer ?? g.corp.offerView(off, b.id);
  assert.equal(vb.mandatory, true);
  assert.equal(vb.bidderName, 'Bieterin');
  assert.equal(g.corp.offerView(off, a.id).mine, true);
  // Andienung: Bieter selbst darf nicht
  assert.throws(() => g.corp.tender(a, 'HLIO', 100), /selbst der Bieter/);
  g.corp.tender(b, 'HLIO', 300);
  g.corp.tender(c, 'HLIO', 200);
  // Bieter hat bis Fristende Geld ausgegeben: nur die Hälfte ist gedeckt → anteilig
  a.cash = off.price * 250;
  const bCash = b.cash, aQty = a.positions.HLIO.qty;
  off.endDay = g.day;
  g.corp.newDay();
  assert.ok(!g.corp.offers.includes(off), 'Angebot beendet');
  assert.equal(b.positions.HLIO.qty, 150);
  assert.equal(c.positions.HLIO.qty, 100);
  assert.equal(a.positions.HLIO.qty, aQty + 250);
  assert.ok(Math.abs(b.cash - (bCash + 150 * off.price)) < 1e-6);
  assert.ok(a.cash >= -1e-6);
  assert.ok(g.pendingFills.some((f) => f.owner === b.id && f.kind === 'tender' && f.side === 'sell'));
  assert.ok(g.news.some((n) => n.source === 'Pflichtangebot' && /anteilig 50 %/.test(n.title)));
});

test('Pflichtangebot abschaltbar; neue Saison setzt Stufen zurück und lässt alte Angebote verfallen', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Saisonbieter');
  const b = await player(g, 'Mitaktionär');
  toContinuous(ctx);
  const s = g.stocks.get('MEDX');
  s.shares = 10_000;
  a.positions.MEDX = { qty: 2950, avgCost: s.last };
  b.positions.MEDX = { qty: 100, avgCost: s.last };
  settings.game.mandatoryOffer = false;
  try {
    assert.equal(g.placeOrder(a, { symbol: 'MEDX', side: 'buy', type: 'market', qty: 100 }).status, 'filled');
    step(ctx);
    assert.equal(a.stakes.MEDX, 30);
    assert.equal(g.holdings.offerOf(a.id, 'MEDX'), null);
  } finally { settings.game.mandatoryOffer = true; }
  // Angebot von Hand anlegen (wie nach einer Schwelle) und andienen
  const o = g.holdings.mandatory(a, s, 30.5);
  assert.ok(o);
  g.corp.tender(b, 'MEDX', 100);
  g.endSeason();
  assert.deepEqual(a.stakes, {});
  step(ctx);
  assert.ok(!g.corp.offers.includes(o), 'altes Pflichtangebot verfällt');
  assert.equal(g.holdings.hold(a), 0);
});
