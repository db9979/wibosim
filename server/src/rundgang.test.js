// Befunde aus dem Rundgang (Mein Tag, Depot, Termine, Ranglisten, Saisonrückblick, Community): gleiche Zahlen an
// allen Stellen, richtige Bezugswerte am Wochenende, Sprachprüfung für Texte des Sprachmodells.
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
const { textSlip } = await import('./textcheck.js');
const { cleanSay } = await import('./rivalmind.js');
const { rankWords } = await import('../public/js/rankwords.js');
const { analyzeTrades, journalStatsOf } = await import('./tradejournal.js');
const { checkAchievements } = await import('./achievements.js');
const { applyFill } = await import('./accounts.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rundgang-'))), now: () => clock.t });
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
  step(3);
  return { g, clock, step };
}

test('Sprachprüfung: erfundene Wörter und abgeschnittene Sprüche werden erkannt, normales Deutsch nicht', () => {
  assert.ok(textSlip('Mit 72 Prozent Bargeldanteil hast du sehr viel reserves Kapital, das sicher dasteht.'));
  assert.ok(textSlip('Solide Werte halten, was sie versprechen. Schönes Du, gerne wieder!'));
  for (const ok of ['Wenn Du magst, schau ins Depot.', 'Schönes Duell, gerne wieder!', 'Du hast viel Bargeld als Reserve.', 'Halte etwas Kapital in Reserve.', 'Aber Du solltest einen Stopp setzen.', 'Ein- und Ausstieg gut geplant.']) {
    assert.equal(textSlip(ok), null, ok);
  }
  assert.equal(cleanSay('„Schönes Du, gerne wieder!“'), null, 'Rivalen-Spruch mit Fehler → fester Spruch');
  assert.equal(cleanSay('„Schönes Duell, gerne wieder!“'), 'Schönes Duell, gerne wieder!');
});

test('Platz in Worten: 1 von 1 ist der einzige, nicht „besser als 99 %“', () => {
  assert.equal(rankWords(1, 1), 'einziger Spieler in der Wertung');
  assert.equal(rankWords(1, 10), 'vor allen anderen');
  assert.equal(rankWords(3, 11), 'vor 80 % der anderen');
  assert.equal(rankWords(10, 10), 'hinter allen anderen');
});

test('Journal-Kennzahlen wie die Auswertung: Teilausführungen einer Order sind ein Trade', () => {
  const t0 = 1_000_000;
  const f = (o) => ({ account: 'p1', kind: 'trade', fee: 1, ...o });
  const fills = [
    f({ ts: t0, symbol: 'WIBC', side: 'buy', qty: 59, price: 380, realized: 0 }),
    f({ ts: t0 + 3_600_000, symbol: 'WIBC', side: 'sell', qty: 30, price: 420, realized: 1199 }),
    f({ ts: t0 + 3_600_500, symbol: 'WIBC', side: 'sell', qty: 29, price: 420, realized: 1159 }),
    f({ ts: t0 + 7_200_000, symbol: 'WIBC', side: 'buy', qty: 50, price: 400, realized: 0 }),
    f({ ts: t0 + 9_000_000, symbol: 'WIBC', side: 'sell', qty: 50, price: 380, realized: -1001 }),
  ];
  const a = analyzeTrades(fills, { account: 'p1' });
  const s = journalStatsOf(a);
  assert.equal(s.closedTrades, 2, 'zwei Verkaufsorders, nicht drei Ausführungen');
  assert.equal(s.winRate, 0.5);
  assert.equal(s.best, 2358, 'bester Trade = ganze Order');
  assert.equal(s.worst, -1001);
  assert.equal(a.realized - a.net, 2, 'Differenz Auswertung/Gesamt = Kaufgebühren');
});

test('Steuertopf = „Realisiert“ im Depot: Töpfe ohne Rundung je Buchung', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Steuerzahlerin', password: 'geheim123' })).player;
  g.season.tax = true;
  g.cfg.taxEnabled = true;
  const sym = [...g.stocks.values()].find((s) => s.kind === 'crypto' || s.kind === 'commodity')?.symbol ?? 'WIBC';
  let realized = 0;
  for (let i = 0; i < 40; i++) {
    const qty = 3, buyPx = 100.333 + i, sellPx = 99.871 + i;
    realized += applyFill(p, sym, qty, buyPx, 0.137) - 0.137;
    g.tax.onFill({ ts: 0, owner: p.id, account: p.id, symbol: sym, side: 'buy', qty, price: buyPx, fee: 0.137, realized: 0, kind: 'trade' });
    const gross = applyFill(p, sym, -qty, sellPx, 0.129);
    realized += gross - 0.129;
    g.tax.onFill({ ts: 0, owner: p.id, account: p.id, symbol: sym, side: 'sell', qty, price: sellPx, fee: 0.129, realized: gross - 0.129, kind: 'trade' });
  }
  const pf = g.portfolio(p);
  assert.ok(Math.abs(pf.tax.generalLossPot + pf.realized) < 0.005, `Verlusttopf ${pf.tax.generalLossPot} zu Realisiert ${pf.realized}`);
  assert.ok(Math.abs(realized - p.realized) < 1e-9);
});

test('Renditeerfolge nur zum Handelsschluss', () => {
  const p = { trades: 3, positions: {}, achievements: [] };
  assert.ok(!checkAchievements(p, 111_000, 100_000).includes('return_10'), 'zwischendurch nicht');
  assert.ok(checkAchievements(p, 111_000, 100_000, { atClose: true }).includes('return_10'), 'zum Schluss ja');
});

test('Depot „heute“: an Tagen ohne Handel seit dem letzten Schluss, sonst seit Tagesbeginn', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Wochenendspielerin', password: 'geheim123' })).player;
  p.dayStartEquity = g.cfg.startCash;
  p.eqHist = [99_544];
  // Börse offen: Tagesbeginn zählt
  g.market.phase = 'continuous';
  assert.equal(g.prog.dayBase(p).since, 'open');
  // Schluss an einem früheren Kalendertag, Börse zu (Sonntag): letzter Schluss zählt
  g.market.phase = 'closed';
  g.market.lastCloseAt = g.clock.now() - 3 * g.cfg.dayMs;
  const b = g.prog.dayBase(p);
  assert.deepEqual(b, { v: 99_544, since: 'close' });
  const pf = g.portfolio(p);
  assert.equal(pf.daySince, 'close');
  assert.ok(Math.abs(pf.dayPnL - (pf.equity - 99_544)) < 1e-6, 'Heute = Depotwert minus Schluss, nicht minus Startkapital');
  // gleicher Kalendertag wie der Schluss (Freitagabend): weiter der Tagesbeginn
  g.market.lastCloseAt = g.clock.now();
  assert.equal(g.prog.dayBase(p).since, 'open');
  const lb = g.prog.refresh();
  assert.ok(lb.basis && ['open', 'close'].includes(lb.basis.day) && ['week', 'season'].includes(lb.basis.week));
});

test('Mein Tag: „Position absichern“ verschwindet mit erledigter Tagesaufgabe, Kopf kennt offene Tagesaufgaben', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Absicherin', password: 'geheim123' })).player;
  p.positions.NRDW = { qty: 10, avgCost: 10 };
  g.onb?.finish?.(p);
  p.onb = null;
  g.prog.quests(p);
  p.quests.daily = [{ id: 'd_stop', progress: 0, done: false }, { id: 'd_trade', progress: 0, done: false }];
  let v = g.todo.view(p);
  const stop = v.items.find((x) => x.id === 'stop');
  assert.ok(stop, 'Hinweis da, solange nicht abgesichert');
  assert.match(stop.detail, /Tagesaufgabe/);
  assert.deepEqual(v.quests, { done: 0, n: 2 });
  p.quests.daily[0].done = true;
  v = g.todo.view(p);
  assert.ok(!v.items.some((x) => x.id === 'stop'), 'Stopp heute schon gesetzt (Tagesaufgabe erledigt) → kein Hinweis mehr');
  assert.deepEqual(v.quests, { done: 1, n: 2 });
});

test('Tippspiel WiboCoin: Text mit aktuellem Kurs, Wertung gegen den Kurs beim eigenen Tipp', async () => {
  const { g } = setup();
  const a = (await g.register({ name: 'Frueh', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Spaet', password: 'geheim123' })).player;
  const s = g.stocks.get('WIBC');
  s.last = 592.97;
  const q = { id: 'q-wibc', kind: 'wibc', day: g.day, lockAt: g.clock.now() + 300_000, status: 'open', answers: {}, createdAt: g.clock.now(), text: 'Steht WiboCoin zur Eröffnung höher als jetzt (592,97 €)?', options: [['up', 'Höher'], ['down', 'Tiefer']], ref: 592.97 };
  g.predict.qs.push(q);
  g.predict.tip(a, q.id, 'down');
  s.last = 405;   // Wochenende: Kurs gefallen
  assert.match(g.predict.publicQ(q, null).text, /405,00/, 'offene Frage nennt den aktuellen Kurs');
  assert.match(g.predict.publicQ(q, a).text, /592,97/, 'getippt: eigener Bezugskurs');
  g.predict.tip(b, q.id, 'down');
  s.last = 420;   // Eröffnung: über 405, unter 592,97
  g.predict.onOpen();
  assert.equal(g.predict.publicQ(q, a).hit, true, 'A tippte bei 592,97 auf tiefer → richtig');
  assert.equal(g.predict.publicQ(q, b).hit, false, 'B tippte bei 405 auf tiefer → falsch');
});

test('Jahreswertung: ohne Wertung beendete Saison zählt nicht als abgeschlossen', async () => {
  const { g } = setup();
  await g.register({ name: 'Karrierist', password: 'geheim123' });
  g.season.n = 2;
  g.career.scored = [];
  const y = g.career.yearStandings(1);
  assert.equal(y.done, 0);
  assert.deepEqual(y.skipped, [1]);
  g.career.scored = [1];
  assert.equal(g.career.yearStandings(1).done, 1);
  assert.deepEqual(g.career.snapshot().scored, [1]);
});
