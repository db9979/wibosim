// Squeeze-out durch einen Spieler (holdings.js → delist.js, Grund 'squeeze'), Sperre des Pflichtangebots während einer
// angekündigten Kapitalmaßnahme und Nachrücker im Battle „3 Aktien“ nach einem Rückzug (battles.js).
// Aktienzahl wird im Test verkleinert, damit 90 % mit Spielgeld erreichbar sind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sq-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { reasonText } = await import('./delist.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, taxEnabled: false, holdingsEnabled: true, mandatoryOffer: true, squeezeOutPct: 90, squeezeOutPlayer: true, squeezeOutWaitDays: 2, squeezeOutSeasonGuardDays: 2 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sq-'))), now: () => clock.t });
  return { g, clock };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

/** Pflichtangebot anlegen und (ohne Andienung bzw. mit Andienung von `tender`) beenden: Grundlage für den Squeeze-out */
function offerDone(g, a, s, tender = null) {
  const o = g.holdings.mandatory(a, s, 30.5);
  assert.ok(o, 'Pflichtangebot angelegt');
  if (tender) g.corp.tender(tender[0], s.symbol, tender[1]);
  o.endDay = g.day;
  // zufällige Kapitalmaßnahmen am Folgetag ausschließen (ein Rückkauf änderte sonst gelegentlich die Aktienzahl)
  g.corp.capitalIncrease = g.corp.buyback = () => {};
  try { g.corp.newDay(); } finally { delete g.corp.capitalIncrease; delete g.corp.buyback; }
  assert.ok(!g.corp.offers.includes(o));
  assert.ok(a.bids?.[s.symbol], 'eigenes Angebot gemerkt');
  return o;
}

test('Squeeze-out durch Spieler: Frist, Bestätigung, Abfindung aller Konten, eigener Anteil, Rückzug mit Namen, Erfolg', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Mehrheitlerin');
  const b = await player(g, 'Kleinanleger');
  const c = await player(g, 'Leerverkäuferin');
  const d = await player(g, 'Battlespieler');
  toContinuous(ctx);
  const s = g.stocks.get('HLIO');
  s.shares = 10_000;
  a.positions.HLIO = { qty: 9_000, avgCost: s.last };
  b.positions.HLIO = { qty: 400, avgCost: s.last * 0.8 };
  a.cash = 1_000_000;
  // Angebot zu einem Preis über dem Kurs: die Abfindung muss mindestens so hoch sein
  const o = offerDone(g, a, s, [b, 100]);
  assert.equal(a.positions.HLIO.qty, 9_100, 'Andienung ausgeführt');
  assert.equal(b.positions.HLIO.qty, 300);
  c.positions.HLIO = { qty: -50, avgCost: s.last };
  // Battle-Depot eines anderen Spielers mit der Aktie (wird ebenfalls abgefunden)
  g.bat.start(d, b, 'arena', g.bat.durations()[1]);
  const bt = g.bat.active(d.id);
  const dAcc = g.battleAccounts.get(bt.aAcc);
  dAcc.positions.HLIO = { qty: 20, avgCost: s.last };

  // Ansicht: steht an, aber Mindestfrist
  let q = g.company('HLIO', a.id).stake.squeeze;
  assert.ok(q && !q.ok && /Mindestfrist/.test(q.why), q?.why);
  assert.throws(() => g.holdings.squeezeOut(a, 'HLIO', { ack: true }), /Mindestfrist/);
  assert.equal(g.company('HLIO', b.id).stake.squeeze, null, 'für andere kein Thema');
  a.bids.HLIO.day -= 2;
  q = g.holdings.squeezeQuote(a.id, 'HLIO');
  assert.ok(q.ok, q.why);
  // Preisregeln: mindestens Angebotspreis, Durchschnittskurs, höchster eigener Kaufpreis, letzter Kurs
  assert.ok(q.price >= o.price - 1e-9 && q.price >= q.basis.vwap - 0.01 && q.price >= s.last - 1e-9 && q.price >= q.basis.maxPaid - 0.01);
  assert.ok(q.ownPrice <= Math.min(q.basis.vwap, s.last) + 1e-9, 'eigener Anteil höchstens zum fairen Kurs');
  assert.equal(q.others, 10_000 - 9_100);
  assert.ok(Math.abs(q.pay - q.others * q.price) < 0.01);
  assert.ok(Math.abs(q.net - (q.credit - q.pay)) < 0.01 && q.net > 0);

  // ohne Bestätigung: Rückfrage mit den Kosten
  assert.throws(() => g.holdings.squeezeOut(a, 'HLIO'), (e) => e.needAck === 'squeeze' && /kostet dich/.test(e.message));
  const cash0 = { a: a.cash, b: b.cash, c: c.cash, d: dAcc.cash };
  const r = g.holdings.squeezeOut(a, 'HLIO', { ack: true });
  assert.equal(s.delisted.reason, 'squeeze');
  assert.equal(s.delisted.price, q.price);
  assert.equal(s.delisted.byName, 'Mehrheitlerin');
  assert.equal(g.delist.info(s).reasonText, 'Squeeze-out durch Mehrheitlerin');
  assert.equal(reasonText('squeeze', 'X'), 'Squeeze-out durch X');
  // alle Konten glattgestellt
  for (const acc of g.allAccounts()) assert.equal(acc.positions.HLIO, undefined, `${acc.id} hält noch HLIO`);
  assert.ok(Math.abs(b.cash - (cash0.b + 300 * q.price)) < 1e-6, 'Kleinaktionär abgefunden');
  assert.ok(Math.abs(c.cash - (cash0.c - 50 * q.price)) < 1e-6, 'Leerverkauf eingedeckt');
  assert.ok(Math.abs(dAcc.cash - (cash0.d + 20 * q.price)) < 1e-6, 'Battle-Depot abgefunden');
  // Hauptaktionär: ganzes Unternehmen zum fairen Kurs gutgeschrieben, Abfindung der anderen bezahlt
  assert.ok(Math.abs(a.cash - (cash0.a + q.net)) < 1e-4, `${a.cash} vs. ${cash0.a + q.net}`);
  assert.ok(Math.abs(r.own.net - q.net) < 0.01);
  assert.ok(!a.bids.HLIO, 'Angebot verbraucht');
  // Meldung, Chronik, Benachrichtigung, Erfolg
  assert.ok(g.news.some((n) => n.symbol === 'HLIO' && /Squeeze-out durch Mehrheitlerin/.test(n.title)));
  assert.ok(g.chronicle.view('HLIO').items.some((x) => /Squeeze-out durch Mehrheitlerin/.test(x.title)), 'Chronik');
  assert.ok(a.inbox.some((n) => /Squeeze-out HLIO vollzogen/.test(n.title)), 'Nachricht an den Hauptaktionär');
  assert.ok(b.inbox.some((n) => /von der Börse genommen/.test(n.title) && /Squeeze-out durch Mehrheitlerin/.test(n.text)), 'Nachricht an Minderheitsaktionär');
  assert.ok(a.achievements.includes('squeeze_out'));
  assert.ok(g.delist.history[0].reason === 'squeeze' && g.delist.history[0].byName === 'Mehrheitlerin');
  // keine Orders/Handel mehr
  assert.throws(() => g.placeOrder(b, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 1 }), /Squeeze-out durch Mehrheitlerin/);
});

test('Squeeze-out: Hinderungsgründe (ohne Angebot, Schwelle, Battle-Depot, Saisonende, abgeschaltet, laufende Kapitalmaßnahme)', async () => {
  const ctx = setup();
  const { g, clock } = ctx;
  const a = await player(g, 'Hauptaktionär');
  const b = await player(g, 'Gegner');
  toContinuous(ctx);
  const s = g.stocks.get('MEDX');
  s.shares = 10_000;
  a.positions.MEDX = { qty: 9_500, avgCost: s.last };
  // ohne eigenes Angebot
  assert.match(g.holdings.squeezeQuote(a.id, 'MEDX').why, /nur nach einem eigenen Angebot/);
  assert.throws(() => g.holdings.squeezeOut(a, 'MEDX', { ack: true }), /eigenen Angebot/);
  offerDone(g, a, s);
  a.bids.MEDX.day -= 5;
  assert.ok(g.holdings.squeezeQuote(a.id, 'MEDX').ok);
  // unter der Schwelle (nur Hauptdepot zählt)
  a.positions.MEDX.qty = 8_000;
  assert.match(g.holdings.squeezeQuote(a.id, 'MEDX').why, /mindestens 90/);
  a.positions.MEDX.qty = 9_500;
  // eigene Position im Battle-Depot sperrt
  g.bat.start(a, b, 'arena', g.bat.durations()[1]);
  const acc = g.battleAccounts.get(g.bat.active(a.id).aAcc);
  acc.positions.MEDX = { qty: 10, avgCost: s.last };
  assert.match(g.holdings.squeezeQuote(a.id, 'MEDX').why, /nur aus dem Hauptdepot/);
  delete acc.positions.MEDX;
  // letzte Tage der Saison
  const end0 = g.season.endsAt;
  g.season.endsAt = clock.t + 86_400_000;   // Turbo: 1.440 Handelstage – kein Hindernis (Saison zählt Handelstage)
  assert.doesNotMatch(String(g.holdings.squeezeQuote(a.id, 'MEDX').why), /letzten 2 Tagen der Saison/);
  g.season.endsAt = clock.t + g.cfg.dayMs;   // noch ein Handelstag
  assert.match(g.holdings.squeezeQuote(a.id, 'MEDX').why, /letzten 2 Tagen der Saison/);
  g.season.endsAt = end0;
  // angekündigter Split
  g.splits.st.pending.push({ id: 'x', symbol: 'MEDX', name: s.name, num: 2, den: 1, day: g.day + 3, announcedDay: g.day, ts: clock.t });
  assert.match(g.holdings.squeezeQuote(a.id, 'MEDX').why, /Aktiensplit angekündigt/);
  g.splits.st.pending.pop();
  // Frist abgelaufen
  const d0 = a.bids.MEDX.day;
  a.bids.MEDX.day = g.day - 2 * g.cfg.quarterDays - 1;
  assert.match(g.holdings.squeezeQuote(a.id, 'MEDX').why, /Frist ist abgelaufen/);
  a.bids.MEDX.day = d0;
  // abgeschaltet
  settings.game.squeezeOutPlayer = false;
  try {
    assert.equal(g.company('MEDX', a.id).stake.squeeze, null);
    assert.throws(() => g.holdings.squeezeOut(a, 'MEDX', { ack: true }), /abgeschaltet|eigenen Angebot/);
  } finally { settings.game.squeezeOutPlayer = true; }
  // neue Saison: Anspruch verfällt
  assert.ok(g.holdings.squeezeQuote(a.id, 'MEDX').ok);
  g.season.n += 1;
  assert.match(g.holdings.squeezeQuote(a.id, 'MEDX').why, /nur nach einem eigenen Angebot/);
  assert.ok(!s.delisted);
});

test('Pflichtangebot startet nicht, solange eine Abspaltung, Fusion oder ein Split angekündigt ist', async () => {
  const ctx = setup();
  const { g, clock } = ctx;
  const a = await player(g, 'Käuferin');
  toContinuous(ctx);
  const s = g.stocks.get('HLIO');
  s.shares = 10_000;
  a.positions.HLIO = { qty: 2_950, avgCost: s.last };
  a.cash = 5_000_000;
  g.splits.st.pending.push({ id: 'y', symbol: 'HLIO', name: s.name, num: 2, den: 1, day: g.day + 3, announcedDay: g.day, ts: clock.t });
  assert.throws(() => g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 100, ackOffer: true }), /Aktiensplit angekündigt.*kein Pflichtangebot/);
  // unter 30 % weiter möglich
  assert.equal(g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 10 }).status, 'filled');
  g.splits.st.pending.pop();
  const realMerger = g.merger.dealOf;
  g.merger.dealOf = (sym) => (sym === 'HLIO' ? { target: 'HLIO' } : null);
  try {
    assert.throws(() => g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 100, ackOffer: true }), /Fusion angekündigt/);
  } finally { g.merger.dealOf = realMerger; }
  const realSpin = g.spinoff.badge;
  g.spinoff.badge = (sym) => (sym === 'HLIO' ? 'spinoff' : null);
  try {
    assert.throws(() => g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 100, ackOffer: true }), /Abspaltung angekündigt/);
  } finally { g.spinoff.badge = realSpin; }
  // danach wieder normal (Rückfrage zum Pflichtangebot)
  assert.throws(() => g.placeOrder(a, { symbol: 'HLIO', side: 'buy', type: 'market', qty: 100 }), (e) => e.needAck === 'offer');
});

test('Battle „3 Aktien“: Nachrücker aus demselben Segment für beide Seiten, Abrechnung, Nachricht, Fusion füllt auf', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Picker');
  const b = await player(g, 'Gegenpicker');
  toContinuous(ctx);
  const bt = g.bat.start(a, b, 'picks', g.bat.durations()[1]);
  const [gone, ...keep] = bt.rules.symbols;
  const seg = g.indices.segOf(gone);
  const accA = g.battleAccounts.get(bt.aAcc), accB = g.battleAccounts.get(bt.bAcc);
  const s = g.stocks.get(gone);
  accA.positions[gone] = { qty: 10, avgCost: s.last };
  const cashA = accA.cash;
  const px = s.last;
  g.delist.delist(s, { reason: 'admin', price: px, why: 'Test' });
  const syms = bt.rules.symbols;
  assert.equal(syms.length, 3);
  assert.ok(!syms.includes(gone));
  for (const k of keep) assert.ok(syms.includes(k));
  const repl = syms.find((x) => !keep.includes(x));
  assert.equal(g.indices.segOf(repl) === seg || !g.indices.stocks().some((x) => g.indices.segOf(x.symbol) === seg && ![...keep, gone].includes(x.symbol)), true, 'Nachrücker aus demselben Segment');
  assert.ok(!g.stocks.get(repl).delisted);
  // beide Seiten gleich
  assert.deepEqual(accA.rules.symbols, syms);
  assert.deepEqual(accB.rules.symbols, syms);
  assert.equal(bt.swaps.at(-1).from, gone);
  assert.equal(bt.swaps.at(-1).to, repl);
  // Position abgerechnet (delist), Nachricht an beide
  assert.equal(accA.positions[gone], undefined);
  assert.ok(Math.abs(accA.cash - (cashA + 10 * px)) < 1e-6);
  for (const pl of [a, b]) assert.ok(pl.inbox.some((n) => n.title === `Battle: ${repl} rückt nach`), pl.name);
  // Handel im Nachrücker erlaubt, im eingestellten Wert nicht
  assert.doesNotThrow(() => g.placeOrder(a, { symbol: repl, side: 'buy', type: 'market', qty: 1, account: accA.id }));
  // Fusion: Käufer war schon in der Auswahl → doppelt → auffüllen
  const [t0, b0] = syms;
  for (const acc of [accA, accB]) acc.rules.symbols = [b0, syms[2]];
  bt.rules.symbols = [b0, syms[2]];   // wie merger.battleSymbols nach dem Umtausch (t0 → b0, Duplikat entfernt)
  g.delist.delist(g.stocks.get(t0), { reason: 'merger', price: g.stocks.get(t0).last, by: b0 });
  assert.equal(bt.rules.symbols.length, 3, 'wieder drei Werte');
  assert.deepEqual(accA.rules.symbols, bt.rules.symbols);
  assert.ok(!bt.rules.symbols.includes(t0));
});
