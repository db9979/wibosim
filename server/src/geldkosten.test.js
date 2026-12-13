// Paket „Geld und Kosten“: Zinsen auf dem Verrechnungskonto (interest.js), Saisonwertung nach latenter Steuer
// (tax.latent, game.rankEquity, progress.js), seltene und kleine Sonderdividenden mit Abschlag auf den inneren Wert
// (agm.js, fundamentals.js), dauerhafter Kursimpuls großer Spieleraufträge (exchange.js #permImpact).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-geld-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { interestRates, interestBases } = await import('./interest.js');
const { depthNotional } = await import('./exchange.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, taxEnabled: true, taxAllowance: 1000, taxRate: 0.25, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gk-'))), now: () => clock.t });
  return { g, clock };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const near = (a, b, eps = 0.011) => assert.ok(Math.abs(a - b) < eps, `${a} ≠ ${b}`);

// ---------------------------------------------------------------- 1. Zinsen
test('Zinssätze: Guthaben Leitzins − 0,75 Pp. (nie negativ), Rebate − 0,25 Pp., Soll + 4 Pp.; Bemessungsgrundlagen', () => {
  const cfg = { cashRateSpread: 0.75, shortRebateSpread: 0.25, debitRateSpread: 4 };
  const r = interestRates(3, cfg);
  near(r.credit, 0.0225, 1e-12); near(r.rebate, 0.0275, 1e-12); near(r.debit, 0.07, 1e-12);
  const z = interestRates(0.5, cfg);
  assert.equal(z.credit, 0, 'kein negativer Guthabenzins');
  near(z.debit, 0.045, 1e-12);
  // ohne Leerverkauf: alles freies Guthaben
  assert.deepEqual(interestBases(10_000, 0), { credit: 10_000, rebate: 0, debit: 0 });
  // Leerverkaufserlöse (Short 4.000 €) liegen als Sicherheit fest: Rebate darauf, Guthabenzins nur auf den Rest
  assert.deepEqual(interestBases(10_000, 4_000), { credit: 6_000, rebate: 4_000, debit: 0 });
  // Short-Kurs gestiegen bzw. Minus: Sollsaldo = Short − Bargeld, Rebate nur auf vorhandenes Bargeld
  assert.deepEqual(interestBases(3_000, 4_000), { credit: 0, rebate: 3_000, debit: 1_000 });
  assert.deepEqual(interestBases(-500, 0), { credit: 0, rebate: 0, debit: 500 });
});

test('Zinsen im Spiel: Abgrenzung nach Kalenderzeit, Gutschrift alle paar Handelstage, Steuer, Sollzins, Battle-Depots ausgenommen', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Sparerin');
  const b = await player(g, 'Ueberzogen');
  g.macro.rate = 3;
  a.cash = 500_000;
  b.cash = -10_000;
  const battle = { id: 'bt-test', owner: a.id, cash: 100_000, positions: {}, realized: 0, fees: 0, kind: 'battle' };
  g.battleAccounts.set(battle.id, battle);
  // ein Kalenderjahr (Turbo: 252 Handelstage je dayMs) in einem Schritt abgrenzen
  g.interest.accrue(252 * settings.game.dayMs);
  near(a.intAcc, 500_000 * 0.0225, 0.01);
  near(b.intDebAcc, 10_000 * 0.07, 0.01);
  assert.ok(!battle.intAcc, 'Battle-Depot bekommt keine Zinsen');
  // Buchung nur alle interestBookDays Handelstage (oder erzwungen zum Saisonende)
  g.day = 7; assert.equal(g.interest.book(), 0);
  const cash0 = a.cash, paid0 = a.tax?.paid ?? 0;
  g.day = 10; assert.equal(g.interest.book(), 2);
  near(a.cash - cash0 + ((a.tax?.paid ?? 0) - paid0), 11_250);
  assert.equal(a.intAcc, 0);
  near(a.intEarned, 11_250);
  // Zinserträge sind Kapitalerträge: Steuer auf (11.250 − 1.000 Freibetrag) × 26,375 %
  near(a.tax.paid, (11_250 - 1000) * 0.26375, 0.02);
  near(b.intPaid, 700);
  near(b.cash, -10_700);
  assert.equal(b.tax?.paid ?? 0, 0, 'Sollzinsen sind nicht abziehbar (keine Erstattung, kein Verlusttopf)');
  const fills = g.pendingFills.filter((f) => f.kind === 'interest' || f.kind === 'debitInterest');
  assert.deepEqual(fills.map((f) => f.kind).sort(), ['debitInterest', 'interest']);
  // Anzeige im Depot
  const v = g.portfolio(a).interest;
  assert.equal(v.on, true); near(v.creditRate, 0.0225, 1e-9); near(v.earned, 11_250);
  assert.equal(g.interest.view(battle).on, false);
  // Saisonende bucht den Rest vor dem Zurücksetzen
  g.interest.accrue(25 * settings.game.dayMs);
  assert.ok(a.intAcc > 0);
  const before = g.pendingFills.length;
  g.interest.book(true);
  assert.ok(g.pendingFills.length > before);
  // ausgeschaltet: keine Abgrenzung
  settings.game.interestEnabled = false;
  g.interest.accrue(252 * settings.game.dayMs);
  assert.equal(a.intAcc, 0);
  settings.game.interestEnabled = true;
});

test('Zinsgutschrift auf Leerverkaufserlöse: Rebate auf den Short, Leihgebühr getrennt', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Leerverkaeufer');
  g.macro.rate = 3;
  const s = g.stocks.get('RHBK');
  const qty = Math.floor(20_000 / s.last);
  a.positions.RHBK = { qty: -qty, avgCost: s.last };
  a.cash = 100_000 + qty * s.last;   // Erlös liegt auf dem Konto
  g.interest.accrue(252 * settings.game.dayMs);
  const short = qty * s.last;
  near(a.intAcc, 100_000 * 0.0225 + short * 0.0275, 0.05);
});

// ---------------------------------------------------------------- 2. Wertung nach latenter Steuer
test('Saisonwertung nach latenter Steuer: Realisieren steht nicht schlechter da als Liegenlassen', async () => {
  const ctx = setup();
  const { g } = ctx;
  toContinuous(ctx);
  settings.game.minTradesRanked = 0;
  const halter = await player(g, 'Halterin');
  const real = await player(g, 'Realisierer');
  const s = g.stocks.get('RHBK');
  const cost = Math.round(s.last * 0.7 * 100) / 100;
  for (const p of [halter, real]) { p.positions.RHBK = { qty: 1000, avgCost: cost }; p.cash = settings.game.startCash - 1000 * cost; p.trades = 5; }
  // Realisierer verkauft zum aktuellen Kurs (Buchung wie eine Ausführung ohne Gebühr) – die Steuer wird sofort einbehalten
  const px = g.priceOf('RHBK');
  delete real.positions.RHBK;
  real.cash += 1000 * px;
  g.recordFill({ ts: Date.now(), owner: real.id, account: real.id, symbol: 'RHBK', side: 'sell', qty: 1000, price: px, fee: 0, realized: 1000 * (px - cost), kind: 'trade' });
  assert.ok(real.tax.paid > 100, 'Steuer beim Realisieren gezahlt');
  // vorher: Depotwert (vor Steuer) – der Halter läge um die gezahlte Steuer vorn
  assert.ok(g.equity(halter) - g.equity(real) > 100);
  // jetzt: Wertung nach latenter Steuer – gleich auf (bis auf Rundung)
  near(g.tax.latent(halter), real.tax.paid, 0.02);
  near(g.rankEquity(halter), g.rankEquity(real), 0.03);
  g.prog.refresh();
  const lb = g.prog.leaderboard().equity;
  const rh = lb.find((r) => r.name === 'Halterin'), rr = lb.find((r) => r.name === 'Realisierer');
  near(rh.returnPct, rr.returnPct, 0.001);
  assert.ok(!('latentTax' in rh) && !('grossEquity' in rh), 'latente Steuer anderer Spieler bleibt privat');
  // Verlust: latente Steuer negativ (Erstattung bei Verkauf) – nur, wenn schon Steuer gezahlt wurde
  real.positions.RHBK = { qty: 100, avgCost: px * 1.5 };
  assert.ok(g.tax.latent(real) < 0);
  // Battle-Depot steuerfrei: Wertung = Depotwert
  const bt = { id: 'bt-x', owner: halter.id, cash: 50_000, positions: { RHBK: { qty: 10, avgCost: 1 } }, realized: 0, fees: 0 };
  g.battleAccounts.set(bt.id, bt);
  assert.equal(g.rankEquity(bt), g.equity(bt));
  // Steuer aus: keine latente Steuer
  settings.game.taxEnabled = false;
  assert.equal(g.tax.latent(halter), 0);
  settings.game.taxEnabled = true;
});

// ---------------------------------------------------------------- 3. Sonderdividende
test('Sonderdividende: selten (auf die Saison umgerechnet), klein, und der innere Wert sinkt am Ex-Tag mit', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  // Turbo: Saison = seasonDays Handelstage → Anteil am Spieljahr (calendarYears) × agmSpecialDivPerYear
  const yrs = g.clock.calendarYears(settings.game.seasonDays * settings.game.dayMs);
  near(g.agm.specialDivChance(), Math.min(1, yrs), 1e-9);
  settings.game.agmSpecialDivPerYear = 0;
  for (let i = 0; i < 30; i++) {
    g.agm.state.meetings = [];
    const m = g.agm.announce(g.stocks.get('HNSA'));
    assert.ok(!m.items.some((it) => it.key === 'dividend'), 'ohne Sonderdividende');
  }
  settings.game.agmSpecialDivPerYear = 400;   // erzwingen
  g.credit.payoutCapacity = () => 0.05;
  let m = null;
  for (let i = 0; i < 20; i++) { g.agm.state.meetings = []; m = g.agm.announce(g.stocks.get('HNSA')); if (m.items.some((x) => x.key === 'dividend')) break; }
  const it = m.items.find((x) => x.key === 'dividend');
  assert.ok(it, 'Sonderdividende auf der Tagesordnung');
  const s = g.stocks.get('HNSA');
  assert.ok(it.amount <= s.last * 0.0151 + 0.05 && it.amount >= Math.min(0.05, s.last * 0.005) - 1e-9, `0,5–1,5 % des Kurses (${it.amount} bei ${s.last})`);
  // Annahme erzwingen: alle Fonds dafür
  for (const x of m.items) x.inst = x.key === 'dividend' ? 0.95 : 0.05;
  // innerer Wert unmittelbar vor der Buchung und direkt danach (nächster Schritt der Versammlung: Kursreaktion auf die Beschlüsse)
  let fv0 = null, fv1 = null, fair0 = null, fair1 = null;
  const exd = g.ex.exDividend.bind(g.ex);
  g.ex.exDividend = (st, amt, label) => { if (st === s) { fv0 = g.econ.fv(s); fair0 = s.fair; } return exd(st, amt, label); };
  const sf = g.econ.shiftFair.bind(g.econ);
  g.econ.shiftFair = (st, f) => { if (st === s && fv0 !== null && fv1 === null) { fv1 = g.econ.fv(s); fair1 = s.fair; } return sf(st, f); };
  for (let i = 0; i < 400 && g.agm.open.some((x) => x.id === m.id); i++) step(ctx);
  const h = g.agm.state.history.find((x) => x.id === m.id);
  assert.ok(h.results.find((r) => r.key === 'dividend').ok, 'angenommen');
  // fairer Kurs und innerer Wert sinken beide um ungefähr den Betrag – keine Rückkehr zum alten inneren Wert
  assert.ok(s.fund.payLog < 0, 'Abschlag auf den inneren Wert');
  near(fv0 - fv1, it.amount, it.amount * 0.02 + 0.01);
  near(fair0 - fair1, it.amount, 0.011);
  settings.game.agmSpecialDivPerYear = 1;
});

// ---------------------------------------------------------------- 4. Market Impact
test('Market Impact: Spieler-Auftrag verschiebt den fairen Kurs dauerhaft (Wurzelgesetz), Zurückhandeln hebt es auf, Grenzen', async () => {
  const ctx = setup();
  const { g } = ctx;
  toContinuous(ctx);
  const a = await player(g, 'Grossanlegerin');
  a.cash = 5_000_000;
  const s = g.stocks.get('NRDW');
  const depth = depthNotional(s);
  // Bots allein: kein dauerhafter Anteil (Ursache „Orderfluss“ taucht nicht auf)
  step(ctx, 20);
  const causeOf = () => (g.causes.view(s.symbol)[0]?.items ?? []).find((x) => /Orderfluss/.test(x.label));
  assert.ok(!causeOf(), 'Bots verschieben den fairen Kurs nicht dauerhaft');
  // Summe der dauerhaften Verschiebungen (Ursache „Orderfluss“) unabhängig von Tageswechseln mitzählen
  let permSum = 0;
  const rec = g.causes.record.bind(g.causes);
  g.causes.record = (st, f) => { if (st === s && /Orderfluss/.test(g.causes.label ?? '')) permSum += Math.log(f); return rec(st, f); };
  const fair0 = s.fair;
  const qty = Math.floor((depth * 2) / s.last);   // zweimal die Markttiefe: Wurzelbereich
  const o = g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty });
  assert.ok(o.filled > 0, 'ausgeführt');
  const notional = g.pendingFills.filter((f) => f.account === a.id && f.side === 'buy').reduce((x, f) => x + f.qty * f.price, 0);
  const k = settings.game.impactPermShare * settings.game.impactPerDepth;
  const x = notional / depth;
  const expect = k * Math.min(x, Math.sqrt(x));
  const moved = Math.log(s.fair / fair0);
  assert.ok(moved > 0, 'fairer Kurs gestiegen');
  near(moved, Math.min(expect, settings.game.impactPermDayCap), 0.0005);
  assert.ok(causeOf(), 'Ursache sichtbar: Orderfluss');
  assert.ok(g.ex.metaActive(a.id, s.symbol), 'Schutzfrist der Hebelprodukte läuft weiter');
  // zurück (in mehreren Schritten, bis alles verkauft ist): der dauerhafte Teil wird wieder aufgehoben (bis auf den
  // Unterschied der Preise); gemessen an der Ursache „Orderfluss“ des Tages
  settings.game.impactMetaHalfLifeDays = 50;
  const flow = () => permSum;
  for (let i = 0; i < 20 && (a.positions[s.symbol]?.qty ?? 0) > 0; i++) { step(ctx, 2); g.placeOrder(a, { symbol: s.symbol, side: 'sell', type: 'market', qty: a.positions[s.symbol].qty }); }
  assert.equal(a.positions[s.symbol]?.qty ?? 0, 0, 'alles verkauft');
  assert.ok(Math.abs(flow()) < moved * 0.25, `zurückgehandelt: ${flow()} statt ${moved}`);
  // Stückeln spart nichts: zwei halbe Aufträge ≈ ein ganzer (gleiche Person, kurz hintereinander; dazwischen stellt
  // der Market Maker neue Kurse – die übrige Kursbewegung dieser Takte ist klein gegen den Impuls)
  g.ex.meta.clear();
  step(ctx, 3);
  const before = flow();
  g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty: Math.floor(qty / 2) });
  step(ctx, 3);
  g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty: Math.floor(qty / 2) });
  const two = flow() - before;
  const x2 = [...g.ex.meta.values()][0].q / depth;   // Summe beider Hälften (Abklingen hier abgeschaltet)
  const whole = k * Math.min(x2, Math.sqrt(x2));
  assert.ok(Math.abs(two - whole) < whole * 0.05, `gestückelt ${two} vs. in einem Stück ${whole}`);
  settings.game.impactMetaHalfLifeDays = 0.5;
  // kleiner Auftrag (ein Zehntel der Tiefe): dauerhaft genau der Anteil φ des linearen Impulses
  g.ex.meta.clear();
  const f3 = s.fair;
  const q3 = Math.floor((depth * 0.1) / s.last);
  g.placeOrder(a, { symbol: s.symbol, side: 'sell', type: 'market', qty: q3 });
  const n3 = g.pendingFills.filter((f) => f.account === a.id && f.side === 'sell').at(-1);
  const sold = g.pendingFills.filter((f) => f.account === a.id && f.side === 'sell' && f.ts === n3.ts).reduce((z, f) => z + f.qty * f.price, 0);
  near(Math.log(s.fair / f3), -k * (sold / depth), 0.0002);
  // Tagesgrenze je Wert
  assert.ok(Math.abs(s.ppDay.lr) <= settings.game.impactPermDayCap + 1e-12);
  // abschaltbar
  settings.game.playerPermImpact = false;
  const f2 = s.fair;
  g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty: Math.floor(qty / 4) });
  assert.equal(s.fair, f2);
  settings.game.playerPermImpact = true;
});

test('Market Impact: Grenze je Auftrag und je Tag hält auch sehr große Aufträge im Rahmen', async () => {
  const ctx = setup();
  const { g } = ctx;
  toContinuous(ctx);
  settings.game.impactPermDayCap = 0.005;
  const a = await player(g, 'Wal');
  a.cash = 50_000_000;
  const s = g.stocks.get('VOLT');
  const fair0 = s.fair;
  for (let i = 0; i < 5; i++) g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty: Math.floor((depthNotional(s) * 0.5) / s.last) });
  assert.ok(Math.log(s.fair / fair0) <= 0.005 + 1e-9, `höchstens 0,5 % je Tag (${Math.log(s.fair / fair0)})`);
  settings.game.impactPermDayCap = 0.03;
});
