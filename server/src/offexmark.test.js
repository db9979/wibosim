// Bewertung außerhalb der Börsenzeit (offex.js markPrice, docs/BALANCING.md Abschnitt 53): Im Abend-/Wochenendhandel
// zählt für Depotwert und Ranglisten die Mitte des Market Makers, nicht der letzte Abschluss. Ein Kauf von einem Stück
// zum Brief hebt den Depotwert nicht (er sinkt um den halben Spread und die Gebühr), die Rangliste bleibt, wie sie war.
// Nachts gilt wieder der offizielle Schluss, die Margin rechnet nie günstiger als mit dem letzten Kurs.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mark-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { markPrice, marginPrice } = await import('./offex.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, eveningTrading: true, agmEnabled: false, minTradesRanked: 0 });
settings.news.enabled = false;

const RANDOM = Math.random;
function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
afterEach(() => { Math.random = RANDOM; });
function setup(seed) {
  Math.random = mulberry32(seed);
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mk-'))), now: () => clock.t });
  return { g, clock };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const SYM = 'NVLT';

/** gleiche Position für beide Spieler, B mit 1 € mehr Bargeld (steht in der Rangliste knapp vor A) */
function hold(g, p, s, qty, extra = 0) {
  p.positions[SYM] = { qty, avgCost: s.last };
  p.cash = g.cfg.startCash - qty * s.last + extra;
  p.trades = 5;
}

test('Abendhandel: Kauf eines Stücks zum Brief hebt Depotwert und Rangliste nicht (Bewertung zur Mitte)', async () => {
  const ctx = setup(0x5eed);
  const { g } = ctx;
  const a = (await g.register({ name: 'Abendkauf', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Ruhighalter', password: 'geheim123' })).player;
  until(ctx, () => g.market.phase === 'continuous');
  const s = g.stocks.get(SYM);
  hold(g, a, s, 300);
  hold(g, b, s, 300, 1);
  until(ctx, () => g.afterHours() === 'evening');
  step(ctx);
  const q = g.ex.eveningQuote(s);
  assert.ok(q && q.ask > q.mid && q.mid > q.bid, 'Market Maker stellt Geld/Brief');
  // Bewertung zur Mitte (ungerundet, offex.js mmMid; die Quote zeigt sie aufs Kursraster gerundet)
  const m0 = markPrice(g, s);
  assert.ok(Math.abs(m0 - q.mid) <= 0.0051, 'abends: Bewertung zur Mitte, schon ohne Abendkurs');
  g.prog.refresh();
  const rankB = g.prog.rankOf(b.id)?.rank, rankA = g.prog.rankOf(a.id)?.rank;
  assert.ok(rankB < rankA, 'B steht vor A');
  const eq0 = g.equity(a), eqB0 = g.equity(b);
  assert.ok(Math.abs(eq0 - (a.cash + 300 * m0)) < 1e-6, 'Depotwert = Bargeld + Stück × Mitte');

  const r = g.placeOrder(a, { symbol: SYM, side: 'buy', qty: 1, type: 'market', venue: 'evening' });
  assert.equal(r.status, 'filled');
  assert.equal(r.price, q.ask, 'Ausführung zum Brief');
  assert.ok(s.ah, 'außerbörslicher Kurs gesetzt');
  assert.equal(s.last, q.ask, 'angezeigter Kurs = letzter Abschluss (Brief)');
  const q1 = g.ex.eveningQuote(s), m1 = markPrice(g, s);
  assert.ok(Math.abs(m1 - q1.mid) <= 0.0051);
  const fee = settings.game.fixedFee + q.ask * settings.game.feeRate;
  const eq1 = g.equity(a);
  // Bewertung zur aktuellen Mitte (der Kauf verschiebt die Quote des Market Makers ein wenig)
  assert.ok(Math.abs(eq1 - (a.cash + 301 * m1)) < 1e-6, 'nach dem Kauf: weiter zur Mitte bewertet');
  // gegenüber der alten Bewertung zum letzten Kurs: die ganze Position wäre zum Brief bewertet worden
  const old = a.cash + 301 * s.last;
  assert.ok(old - eq1 > 300 * (q.ask - m1) - 1e-6, 'nicht zum Abendkurs bewertet');
  // Depotwert sinkt um halben Spread und Gebühr (bis auf die eigene Kursbewegung der Mitte)
  const drift = 301 * (m1 - m0);
  assert.ok(Math.abs(eq1 - drift - (eq0 - (q.ask - m0) - fee)) < 0.02, `Depotwert ${eq1} statt ${eq0 - (q.ask - m0) - fee + drift}`);
  assert.ok(Math.abs(drift) < 0.05 * Math.abs(300 * (q.ask - m0)), 'ein Stück bewegt die Mitte kaum');
  assert.ok(eq1 < eq0, 'kein Gewinn durch den eigenen Abschluss');
  assert.ok(Math.abs(g.equity(b) - eqB0 - 300 * (m1 - m0)) < 1e-6, 'B: nur die Mitte zählt, nicht der Abschluss von A');
  g.prog.refresh();
  assert.equal(g.prog.rankOf(b.id)?.rank, rankB, 'Rangliste: B bleibt vorn');
  assert.equal(g.prog.rankOf(a.id)?.rank, rankA, 'Rangliste: A rückt nicht vor');

  // Depotansicht: Wert zur Mitte, Kurs = letzter Abschluss, Hinweis „abends bewertet mit Mitte“
  const pf = g.portfolio(a);
  const pos = pf.positions.find((x) => x.symbol === SYM);
  assert.equal(pos.last, s.last);
  assert.equal(pos.mark, m1);
  assert.equal(pos.markKind, 'mid');
  assert.ok(Math.abs(pos.value - 301 * m1) < 1e-6);
  assert.ok(Math.abs(pf.equity - g.equity(a)) < 1e-6, 'Depotansicht = Rangliste');

  // Margin nie günstiger als bisher (letzter Kurs): Long zum kleineren Kurs
  assert.equal(marginPrice(g, s, 301), Math.min(m1, s.last));
  assert.equal(marginPrice(g, s, -10), Math.max(m1, s.last));
  assert.ok(g.margin(a).equity <= a.cash + 301 * s.last + 1e-6);

  // nach dem Abendhandel (Nacht bzw. Vorbörse): offizieller Schlusskurs, nicht der Abendkurs
  // (im Turbo folgt auf den Abendhandel direkt die Eröffnungsauktion; der Abendkurs gilt bis zu ihrem Ende)
  until(ctx, () => g.afterHours() === null && g.market.phase !== 'continuous');
  assert.ok(s.ah, 'Abendkurs gilt noch');
  assert.equal(markPrice(g, s), s.close, 'nach dem Abendhandel bis zur Eröffnung: Bewertung zum offiziellen Schluss');
  assert.ok(Math.abs(g.equity(a) - (a.cash + 301 * s.close)) < 1e-6);
  // mit der Eröffnung wird der Auktionskurs zum Bewertungskurs
  until(ctx, () => g.market.phase === 'continuous');
  assert.equal(markPrice(g, s), s.last);
  assert.ok(Math.abs(g.equity(a) - (a.cash + 301 * s.last)) < 1e-6);
});

test('Tagesabschluss bewertet mit dem offiziellen Schluss, Krypto immer zum letzten Kurs', async () => {
  const ctx = setup(0xc105e);
  const { g } = ctx;
  const p = (await g.register({ name: 'Schlussrechner', password: 'geheim123' })).player;
  until(ctx, () => g.market.phase === 'continuous');
  const s = g.stocks.get(SYM);
  hold(g, p, s, 200);
  until(ctx, () => g.market.phase === 'closed' && g.market.lastCloseAt > 0);
  // Depotverlauf: Punkt zum Handelsschluss mit dem Schlusskurs (nicht mit der Mitte des beginnenden Abendhandels)
  const last = p.eqHist[p.eqHist.length - 1];
  assert.ok(Math.abs(last - Math.round((p.cash + 200 * s.close) * 100) / 100) < 0.011, `Depotverlauf ${last}`);
  const w = g.stocks.get('WIBC');
  assert.equal(markPrice(g, w), w.last, 'Krypto: letzter Kurs');
});
