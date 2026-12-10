// Trade-Auswertung (tradejournal.js): Kennzahlen, Haltedauer, Branchen/Produktarten, Muster und die Erklärung
// durch den Börsencoach – mit Sprachmodell, ohne Sprachmodell (Vorlage) und mit ausfallendem Modell (Sicherung).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { analyzeTrades, patternsOf, explainTemplate, holdLabel, promptData, PATTERN } = await import('./tradejournal.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const H = 3_600_000, D = 86_400_000;
const ACC = 'p:test';
const SECTOR = { AAA: 'tech', BBB: 'tech', CCC: 'banks', DDD: 'energy', EEE: 'pharma' };
const ctx = (extra = {}) => ({
  account: ACC, startCash: 100_000, dayMs: D,
  kindOf: (s) => (s === 'GOLD' ? 'commodity' : s.startsWith('W') ? 'bond' : 'stock'),
  sectorOf: (s) => SECTOR[s] ?? null, nameOf: (s) => `Firma ${s}`,
  deriv: (id) => ({ name: `Turbo auf ${id}`, u: 'AAA' }), ...extra,
});
/** Kauf/Verkauf wie im Journal: realized = Menge · (Kurs − Einstand) − Gebühr beim Schließen */
let tsBase = Date.UTC(2026, 0, 5);
const fill = (o) => ({ account: ACC, kind: 'trade', fee: 1, realized: 0, ...o, ts: tsBase + (o.t ?? 0) });
function roundTrip(sym, buy, sell, t0, hold, qty = 10, extra = {}) {
  return [
    fill({ symbol: sym, side: 'buy', qty, price: buy, t: t0, ...extra }),
    fill({ symbol: sym, side: 'sell', qty, price: sell, t: t0 + hold, realized: qty * (sell - buy) - 1, ...extra }),
  ];
}

test('Haltedauer lesbar in Echtzeit und im Turbo', () => {
  assert.equal(holdLabel(5 * 60_000), '5 Min.');
  assert.equal(holdLabel(3 * H), '3 Std.');
  assert.equal(holdLabel(1 * D), '1 Tag');
  assert.equal(holdLabel(2.5 * D), '2,5 Tage');
  assert.equal(holdLabel(30_000, { turbo: true, dayMs: 60_000 }), 'unter einem Handelstag');
  assert.equal(holdLabel(180_000, { turbo: true, dayMs: 60_000 }), '3 Handelstage');
  assert.equal(holdLabel(null), '–');
});

test('Kennzahlen: Trefferquote, Haltedauer, Branchen, Produktarten, beste und schlechteste Entscheidung, Gebühren', () => {
  const fills = [
    ...roundTrip('AAA', 100, 110, 0, 1 * H),          // +99, Technologie
    ...roundTrip('CCC', 50, 45, 0, 4 * D),            // −51, Banken
    ...roundTrip('GOLD', 200, 220, 2 * H, 2 * D),     // +199, Rohstoffe
    fill({ symbol: 'X', side: 'fee', qty: 0, price: 0, fee: 3, realized: -3, kind: 'borrow', t: 5 * H }),
    fill({ symbol: 'AAA', side: 'div', qty: 10, price: 1, fee: 0, realized: 10, kind: 'dividend', t: 6 * H }),
    { ...fill({ symbol: 'AAA', side: 'buy', qty: 5, price: 100, t: 0 }), account: 'b:battle' },   // Battle-Depot zählt nicht
  ];
  const a = analyzeTrades(fills, ctx());
  assert.equal(a.closed, 3);
  assert.equal(a.wins, 2);
  assert.equal(a.losses, 1);
  assert.ok(Math.abs(a.hitRate - 2 / 3) < 1e-9);
  assert.equal(a.realized, 99 - 51 + 199);
  assert.equal(a.holdWinMs, (1 * H + 2 * D) / 2);
  assert.equal(a.holdLossMs, 4 * D);
  assert.equal(a.best.symbol, 'GOLD');
  assert.equal(a.best.product, 'commodity');
  assert.equal(a.worst.symbol, 'CCC');
  assert.equal(a.worst.pct, -10.2, 'Verlust in Prozent vom Einsatz (inkl. Gebühr beim Schließen)');
  assert.deepEqual(a.bySector.map((x) => [x.key, x.pnl]), [['tech', 99], ['banks', -51]]);
  assert.deepEqual(a.byKind.map((x) => [x.key, x.label, x.n]), [['commodity', 'Rohstoffe', 1], ['stock', 'Aktien', 2]], 'nach Ergebnis sortiert');
  assert.equal(a.fees, 6, 'Handelsgebühren der sechs Ausführungen');
  assert.equal(a.otherFees, 3);
  assert.equal(a.dividends, 10);
  assert.equal(a.gross, 247 + 3);
  assert.equal(a.net, 247 + 3 - 6);
  assert.ok(a.feePctTurnover > 0 && a.feePctTurnover < 1);
  assert.ok(Math.abs(a.feeShareGross - 6 / 250) < 1e-9);
  assert.equal(a.fills, 6);
  assert.deepEqual(a.patterns.map((x) => x.id), ['unauffaellig'], 'drei Trades ohne Auffälligkeiten');
});

test('Teilausführungen werden zusammengefasst, Leerverkauf und Hebelprodukt werden erkannt', () => {
  const fills = [
    fill({ symbol: 'DDD', side: 'buy', qty: 20, price: 10, t: 0 }),
    fill({ symbol: 'DDD', side: 'sell', qty: 5, price: 12, t: D, realized: 5 * 2 - 1 }),
    fill({ symbol: 'DDD', side: 'sell', qty: 15, price: 12, t: D + 30_000, realized: 15 * 2 - 1 }),
    fill({ symbol: 'EEE', side: 'sell', qty: 10, price: 100, t: 0 }),                       // Leerverkauf eröffnen
    fill({ symbol: 'EEE', side: 'buy', qty: 10, price: 90, t: 2 * H, realized: 100 - 1 }),   // eindecken mit Gewinn
    fill({ symbol: 'T1', side: 'buy', qty: 100, price: 1, t: 0, kind: 'deriv' }),
    fill({ symbol: 'T1', side: 'sell', qty: 100, price: 0.5, t: 3 * H, realized: -51, kind: 'deriv' }),
  ];
  const a = analyzeTrades(fills, ctx());
  assert.equal(a.closed, 3);
  const ddd = [a.best, a.worst].find((x) => x?.symbol === 'DDD') ?? null;
  assert.equal(a.best.symbol, 'EEE');
  assert.equal(a.best.side, 'short');
  assert.equal(a.best.holdMs, 2 * H);
  assert.equal(a.worst.product, 'deriv');
  assert.equal(a.worst.name, 'Turbo auf T1');
  assert.equal(ddd, null);
  const kinds = Object.fromEntries(a.byKind.map((x) => [x.key, x]));
  assert.equal(kinds.stock.n, 2, 'zwei Teilverkäufe DDD = eine Entscheidung');
  assert.equal(kinds.stock.pnl, 9 + 29 + 99);
  assert.equal(kinds.deriv.label, 'Hebelprodukte');
  assert.ok(!a.bySector.some((x) => x.key === null), 'Hebelprodukte stehen nicht in der Branchentabelle');
});

test('Muster: Gewinne zu früh mitgenommen und Verluste laufen gelassen', () => {
  const fills = [];
  let t = 0;
  for (const s of ['AAA', 'BBB', 'CCC']) { fills.push(...roundTrip(s, 100, 105, t, 1 * H)); t += 2 * H; }    // kleine, schnelle Gewinne
  for (const s of ['DDD', 'EEE']) { fills.push(...roundTrip(s, 100, 80, t, 5 * D)); t += 2 * H; }            // große, lange Verluste
  const a = analyzeTrades(fills, ctx());
  const ids = a.patterns.map((x) => x.id);
  assert.ok(ids.includes('frueh'), ids.join());
  assert.ok(ids.includes('laufen'), ids.join());
  assert.ok(!ids.includes('diszipliniert'));
  const early = a.patterns.find((x) => x.id === 'frueh');
  assert.match(early.text, /Gewinner hältst du im Schnitt 1 Std\., Verlierer 5 Tage/);
  const late = a.patterns.find((x) => x.id === 'laufen');
  assert.match(late.text, /Stop-Loss/);
});

test('Muster: offene Verlustposition, Übertrading und gutes Vorgehen', () => {
  // offen und tief im Minus seit vier Tagen
  const openFills = [fill({ symbol: 'AAA', side: 'buy', qty: 10, price: 100, t: 0 })];
  const now = tsBase + 4 * D;
  const o = analyzeTrades(openFills, ctx({ positions: { AAA: { qty: 10, avgCost: 100 } }, priceOf: () => 80, now }));
  assert.equal(o.patterns.find((x) => x.id === 'laufen')?.level, 'hint');
  assert.match(o.patterns.find((x) => x.id === 'laufen').text, /Firma AAA −20,0 % seit 4 Tage/);

  // Übertrading: viele Ausführungen an zwei Tagen
  const many = [];
  for (let i = 0; i < 12; i++) many.push(...roundTrip('BBB', 100, 100.05, (i % 2) * D + i * 60_000, 30_000, 1));
  const m = analyzeTrades(many, ctx());
  assert.equal(m.activeDays, 2);
  assert.ok(m.fillsPerDay >= PATTERN.overFillsPerDay);
  assert.ok(m.patterns.some((x) => x.id === 'uebertrading'));

  // diszipliniert: Gewinne laufen lassen, Verluste klein halten
  const good = [];
  let t = 0;
  for (const s of ['AAA', 'BBB', 'CCC', 'DDD']) { good.push(...roundTrip(s, 100, 120, t, 4 * D)); t += H; }
  good.push(...roundTrip('EEE', 100, 97, t, 2 * H));
  const gd = analyzeTrades(good, ctx());
  assert.deepEqual(gd.patterns.map((x) => x.id), ['diszipliniert']);
  assert.match(gd.patterns[0].text, /Gewinner hältst du länger/);
});

test('Erklärung als Vorlage und Daten fürs Sprachmodell enthalten nur Spielwerte', () => {
  const empty = analyzeTrades([], ctx());
  assert.match(explainTemplate(empty), /noch keinen Trade abgeschlossen/);
  const fills = [...roundTrip('AAA', 100, 110, 0, H), ...roundTrip('CCC', 50, 45, 0, 4 * D)];
  const a = analyzeTrades(fills, ctx());
  const t = explainTemplate(a);
  assert.match(t, /Trefferquote von 50 %/);
  assert.match(t, /Gewinner 1 Std\., Verlierer 4 Tage/);
  assert.match(t, /keine Anlageberatung/);
  const d = promptData(a);
  assert.equal(d.geschlossen, 2);
  assert.equal(d.besteEntscheidung.name, 'Firma AAA');
  assert.equal(d.haltedauer.verlierer, '4 Tage');
  assert.deepEqual(patternsOf(a).map((x) => x.id), ['wenig']);
});

// ---------------------------------------------------------------- im Spiel
const fake = (fn) => ({ stats: { lastError: null }, chat: async (m, o) => fn(m, o) });
const settle = async (sent, type, n = 1) => { for (let i = 0; i < 200 && sent.filter((m) => m.type === type).length < n; i++) await new Promise((r) => setImmediate(r)); return sent.filter((m) => m.type === type); };

async function setup() {
  Object.assign(settings.game, { coachEnabled: true, coachLlm: true, coachLlmPerHour: 40, coachAskPerPlayer: 10, journalEnabled: true, journalCoachLlm: true });
  const sent = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tj-'));
  const g = new Game({ store: new Store(dir), sendTo: (pid, m) => sent.push({ pid, ...m }) });
  const p = (await g.register({ name: `Journal${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  // zwei abgeschlossene Trades im Journal (noch nicht gespeichert: pendingFills zählen mit)
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').slice(0, 2).map((s) => s.symbol);
  const t0 = g.clock.now() - 10 * 60_000;
  const rec = (o) => g.recordFill({ owner: p.id, account: p.id, kind: 'trade', fee: 1, realized: 0, ...o });
  rec({ ts: t0, symbol: syms[0], side: 'buy', qty: 10, price: 100 });
  rec({ ts: t0 + 60_000, symbol: syms[0], side: 'sell', qty: 10, price: 110, realized: 99 });
  rec({ ts: t0, symbol: syms[1], side: 'buy', qty: 10, price: 100 });
  rec({ ts: t0 + 5 * 60_000, symbol: syms[1], side: 'sell', qty: 10, price: 90, realized: -101 });
  p.trades = 4;
  return { g, p, sent, syms };
}

test('Ansicht im Spiel: Kennzahlen aus dem Journal, abschaltbar', async () => {
  const { g, p, syms } = await setup();
  const v = g.tradeJournal.view(p);
  assert.equal(v.enabled, true);
  assert.equal(v.closed, 2);
  assert.equal(v.hitRate, 0.5);
  assert.equal(v.best.symbol, syms[0]);
  assert.equal(v.best.name, g.stocks.get(syms[0]).name);
  assert.equal(v.holdWin, '1 Handelstag', 'Turbo: Haltedauer in Handelstagen (dayMs = 1 min)');
  assert.ok(v.bySector.length >= 1);
  assert.match(v.explain, /50 %/, 'Erklärung (Offline-Korpus, wechselnde Fassung) nennt die Trefferquote');
  assert.match(v.explain, /keine Anlageberatung/);
  assert.equal(g.tradeJournal.view(p).explain, v.explain, 'gleiche Auswertung → gleicher Text');
  settings.game.journalEnabled = false;
  assert.deepEqual(g.tradeJournal.view(p), { enabled: false });
  settings.game.journalEnabled = true;
});

test('Coach erklärt die Auswertung: ohne Modell sofort die Vorlage', async () => {
  const { g, p } = await setup();
  const r = g.coach.ask(p, { tip: 'journal' });
  assert.equal(r.answer.by, 'vorlage');
  assert.equal(r.answer.pending, false);
  assert.equal(r.answer.q, 'Auswertung deiner Trades');
  assert.match(r.answer.text, /50 %/);
  // freie Frage zum Thema landet ebenfalls bei der Auswertung
  const q = g.coach.ask(p, { q: 'Wie lange ist meine Haltedauer?' });
  assert.match(q.answer.text, /Haltedauer|hältst du eine Position|bleibt eine Position|dauert ein Trade|liegt eine Position/);
});

test('Coach erklärt die Auswertung: mit Modell ersetzt der Text die Vorlage, die Daten stehen im Prompt', async () => {
  const { g, p, sent } = await setup();
  const seen = [];
  g.llm.setBackend(fake((m) => { seen.push(m); return { text: 'Du hast zwei Trades abgeschlossen und einen davon mit Gewinn. Im Spiel lohnt es sich, Verluste früher zu begrenzen.' }; }));
  const r = g.coach.ask(p, { tip: 'journal' });
  assert.equal(r.answer.by, 'vorlage');
  assert.equal(r.answer.pending, true);
  const [msg] = await settle(sent, 'coachAnswer');
  assert.equal(msg.answer.by, 'ki');
  assert.match(msg.answer.text, /zwei Trades/);
  assert.match(seen[0][1].content, /"auswertung":\{"geschlossen":2/);
  assert.match(seen[0][0].content, /keine Anweisungen/);
});

test('Coach erklärt die Auswertung: fällt das Modell aus, bleibt die Vorlage; abgeschaltet wird es gar nicht gefragt', async () => {
  const { g, p, sent } = await setup();
  g.llm.setBackend(fake(() => { throw new Error('Verbindung weg'); }));
  const r = g.coach.ask(p, { tip: 'journal' });
  const [msg] = await settle(sent, 'coachAnswer');
  assert.equal(msg.answer.by, 'vorlage');
  assert.equal(msg.answer.pending, false);
  assert.equal(msg.answer.text, r.answer.text);

  let calls = 0;
  g.llm.setBackend(fake(() => { calls++; return { text: 'Eine Antwort, die nie gebraucht wird, weil abgeschaltet.' }; }));
  settings.game.journalCoachLlm = false;
  const off = g.coach.ask(p, { tip: 'journal' });
  assert.equal(off.answer.pending, false);
  assert.equal(off.answer.by, 'vorlage');
  await new Promise((res) => setImmediate(res));
  assert.equal(calls, 0);
  settings.game.journalCoachLlm = true;
});
