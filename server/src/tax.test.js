// Abgeltungsteuer: Rechenregeln (Töpfe, Sparerpauschbetrag, Teilfreistellung) und Einbehalt im Spiel
// (Gewinn, Verlust mit Erstattung, Leerverkauf, Dividende, Battle-Depot steuerfrei, Rücksetzung zur neuen Saison).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tax-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { taxState, taxDelta, fullRate } = await import('../public/js/taxcalc.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, taxEnabled: true, taxAllowance: 1000, taxRate: 0.25 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tx-'))), now: () => clock.t });
  return { g, clock };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const near = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

test('Rechenregeln: Satz mit Soli, Sparerpauschbetrag, Aktien- und allgemeiner Verlusttopf', () => {
  near(fullRate(0.25), 0.26375, 1e-12);
  // Aktiengewinn 3.000 €: 2.000 € steuerpflichtig
  let s = taxState({ stock: 3000, other: 0 }, 1000, 0.25);
  near(s.due, 527.5); assert.equal(s.allowanceLeft, 0);
  // Aktienverlust darf Zinsen/Dividenden NICHT mindern
  s = taxState({ stock: -500, other: 2000 }, 1000, 0.25);
  assert.equal(s.stockLossPot, 500); near(s.due, 263.75);
  // allgemeiner Verlust (z. B. Anleihe, Hebelprodukt) mindert auch Aktiengewinne
  s = taxState({ stock: 3000, other: -1500 }, 1000, 0.25);
  near(s.due, 131.88); assert.equal(s.generalLossPot, 0);
  s = taxState({ stock: 200, other: -1500 }, 1000, 0.25);
  assert.equal(s.due, 0); assert.equal(s.generalLossPot, 1300); assert.equal(s.allowanceLeft, 1000);
  // Freibetrag teilweise genutzt
  s = taxState({ stock: 0, other: 400 }, 1000, 0.25);
  assert.equal(s.allowanceUsed, 400); assert.equal(s.allowanceLeft, 600); assert.equal(s.due, 0);
  // ETF: 30 % Teilfreistellung (1.000 € Gewinn → 700 € zählen)
  assert.equal(taxDelta({ stock: 0, other: 1000, paid: 0 }, 1000, { kind: 'etf' }), Math.round(700 * 0.26375 * 100) / 100);
  // Verlust nach Gewinn: negative Differenz = Erstattung
  assert.equal(taxDelta({ stock: 3000, other: 0, paid: 527.5 }, -1000, { kind: 'stock' }), -263.75);
});

test('Verkauf mit Gewinn: Steuer wird einbehalten, Verlust danach erstattet (Gutschrift)', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Steuerzahlerin');
  toContinuous(ctx);
  const s = g.stocks.get('RHBK');
  a.positions.RHBK = { qty: 1000, avgCost: Math.round(s.last * 0.8 * 100) / 100 };
  a.cash -= 1000 * a.positions.RHBK.avgCost;
  const cash0 = a.cash;
  const fills = [];
  g.sendTo = (id, m) => { if (m.type === 'fill' && id === a.id) fills.push(m); };
  const o = g.placeOrder(a, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 1000 });
  assert.equal(o.status, 'filled');
  const realized = fills.reduce((x, f) => x + f.realized, 0);
  const proceeds = fills.reduce((x, f) => x + f.qty * f.price - f.fee, 0);
  assert.ok(realized > 1000, `Gewinn ${realized}`);
  const due = Math.round((realized - 1000) * 0.26375 * 100) / 100;
  near(a.tax.paid, due, 0.05);
  near(a.cash, cash0 + proceeds - a.tax.paid, 0.02);
  near(fills.reduce((x, f) => x + (f.tax ?? 0), 0), a.tax.paid, 0.02);   // Steuerzeile in der Ausführungsmeldung
  near(a.tax.stock, realized, 0.02);   // Summe gerundeter Teilausführungen darf um einen Cent abweichen
  const v = g.portfolio(a).tax;
  assert.equal(v.on, true); assert.equal(v.allowanceLeft, 0); near(v.paid, a.tax.paid);
  // Verlust im selben Steuerjahr: Erstattung bis höchstens zur gezahlten Steuer
  const paid = a.tax.paid;
  a.positions.RHBK = { qty: 1000, avgCost: Math.round(s.last * 1.1 * 100) / 100 };
  const cash1 = a.cash;
  g.placeOrder(a, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 1000 });
  assert.ok(a.tax.paid < paid, 'Erstattung');
  assert.ok(a.tax.paid >= 0);
  assert.ok(a.tax.refunded > 0);
  assert.ok(a.cash > cash1, 'Erlös inkl. Gutschrift');
  // Buchungen im Journal
  g.flush(true);
  const rows = g.store.journal(a.id, g.season.n).filter((r) => r.kind === 'tax');
  assert.ok(rows.some((r) => r.side === 'tax') && rows.some((r) => r.side === 'taxrefund'));
});

test('Aktienverluste mindern nur Aktiengewinne; Dividenden sind steuerpflichtig; Leerverkauf: Gewinn bei Eindeckung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Topfprüfer');
  toContinuous(ctx);
  const s = g.stocks.get('STHL');
  // Aktienverlust 2.000 € → Aktien-Verlusttopf
  a.positions.STHL = { qty: 500, avgCost: s.last + 4 };
  g.placeOrder(a, { symbol: 'STHL', side: 'sell', type: 'market', qty: 500 });
  assert.ok(a.tax.stock < -1500, `Aktientopf ${a.tax.stock}`);   // Verkaufskurs schwankt mit dem Geldkurs der Bots
  assert.equal(a.tax.paid, 0);
  // Dividende 3.000 €: Aktienverluste dürfen sie nicht mindern → 2.000 € über dem Freibetrag
  const d = g.stocks.get('MEDX');
  a.positions.MEDX = { qty: 3000, avgCost: d.last };
  g.ex.exDividend(d, 1);
  near(a.tax.other, 3000);
  near(a.tax.paid, 2000 * 0.26375, 0.02);
  // Leerverkauf: Gewinn bei Eindeckung zählt in den Aktientopf und verrechnet den Aktienverlust
  const r = g.stocks.get('VOLT');
  a.positions.VOLT = { qty: -400, avgCost: r.last + 10 };
  const stockBefore = a.tax.stock;
  g.placeOrder(a, { symbol: 'VOLT', side: 'buy', type: 'market', qty: 400 });
  assert.ok(!a.positions.VOLT, 'eingedeckt');
  assert.ok(a.tax.stock > stockBefore + 3500, `Eindeckungsgewinn im Aktientopf (${stockBefore} → ${a.tax.stock})`);
  // Topf jetzt positiv: Aktiengewinn nach Verrechnung zusätzlich besteuert
  const st = taxState(a.tax, 1000, 0.25);
  near(a.tax.paid, st.due);
  // Leerverkäufer zahlt Dividendenausgleich: negativer Ertrag im allgemeinen Topf
  a.positions.KRMA = { qty: -100, avgCost: g.stocks.get('KRMA').last };
  const other0 = a.tax.other;
  g.ex.exDividend(g.stocks.get('KRMA'), 0.5);
  near(a.tax.other, other0 - 50);
});

test('Battle-Depot und abgeschaltete Steuer: keine Steuer; neue Saison setzt das Steuerjahr zurück', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Duellantin');
  toContinuous(ctx);
  const acc = { id: 'b:test1', owner: a.id, kind: 'battle', cash: 50_000, positions: { RHBK: { qty: 1000, avgCost: g.stocks.get('RHBK').last * 0.5 } }, realized: 0, fees: 0, trades: 0, recalls: [], borrowAccrued: 0 };
  g.battleAccounts.set(acc.id, acc);
  g.bat.active = () => ({ a: a.id, aAcc: acc.id, b: 'x', bAcc: 'y' });
  const cashB = acc.cash;
  g.placeOrder(a, { symbol: 'RHBK', side: 'sell', type: 'market', qty: 1000, account: 'battle' });
  assert.ok(acc.cash > cashB + 1000 * g.stocks.get('RHBK').last * 0.9 - 100, 'Erlös ohne Steuer');
  assert.equal(acc.tax, undefined, 'Battle-Depot ist steuerfrei');
  assert.equal(a.tax.paid, 0);
  assert.equal(g.portfolio(acc).tax.on, false);
  // Einstellung aus: sofort keine Steuer mehr
  settings.game.taxEnabled = false;
  a.positions.HLIO = { qty: 1000, avgCost: g.stocks.get('HLIO').last * 0.5 };
  g.placeOrder(a, { symbol: 'HLIO', side: 'sell', type: 'market', qty: 1000 });
  assert.equal(a.tax.paid, 0);
  assert.equal(g.portfolio(a).tax.on, false);
  settings.game.taxEnabled = true;
  // Gewinn mit Steuer, dann Saisonwechsel: Steuerjahr beginnt neu
  a.positions.HLIO = { qty: 1000, avgCost: g.stocks.get('HLIO').last * 0.5 };
  g.placeOrder(a, { symbol: 'HLIO', side: 'sell', type: 'market', qty: 1000 });
  assert.ok(a.tax.paid > 0);
  g.bat.active = () => null;
  g.endSeason();
  assert.deepEqual({ stock: a.tax.stock, other: a.tax.other, paid: a.tax.paid }, { stock: 0, other: 0, paid: 0 });
  assert.equal(g.tax.active(), true, 'neue Saison übernimmt die Einstellung');
});

test('Alter Spielstand: laufende Saison bleibt steuerfrei, Steuer gilt ab der nächsten Saison', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-txold-'));
  const clock = { t: Date.now() };
  const g1 = new Game({ store: new Store(dir), now: () => clock.t });
  const { player: alt } = await g1.register({ name: 'Altspieler', password: 'geheim123' });
  alt.trades = 4; alt.positions.RHBK = { qty: 10, avgCost: 50 }; g1.markDirty(alt);   // hat schon gehandelt
  delete g1.season.tax;            // Spielstand vor Einführung der Steuer
  g1.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => clock.t });
  assert.equal(g2.season.tax, false);
  assert.equal(g2.tax.active(), false);
  const p = g2.byName('Altspieler');
  assert.equal(g2.portfolio(p).tax.nextSeason, true);
  g2.endSeason();
  assert.equal(g2.tax.active(), true);
  // Neuaufsetzen der Börse (frische Depots, neue Saison ohne Angabe): Einstellung gilt sofort
  g2.resetAccountsForRestart();
  delete g2.season.tax;
  g2.flush(true);
  const g3 = new Game({ store: new Store(dir), now: () => clock.t });
  assert.equal(g3.tax.active(), true);
});
