// Prüfung „Konzern“: Zusammenspiel von Unternehmensereignissen (Insolvenz, Rückzug, Fusion, Abspaltung, Angebote,
// Hauptversammlung, Split) und Bereinigung der Kurshistorie bei einer Abspaltung. Regressionstests zu den Befunden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rk-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rkx-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous');
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
const blank = { cash: 0, realized: 0, fees: 0, trades: 0, recalls: [], borrowAccrued: 0, derivs: {} };

test('Insolvenz mit Schuldenschnitt sagt laufende Fusion, Abspaltung, Übernahmeangebot und Hauptversammlung ab', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Halter');
  toContinuous(ctx);
  // Fusion: Ziel wird saniert – ohne Absage würde der Käufer je alter Zielaktie 12,5× so viele Aktien ausgeben
  const T = 'GRNH', B = 'HLIO';
  const t = g.stocks.get(T), bu = g.stocks.get(B);
  a.positions[T] = { qty: 100, avgCost: 10 };
  g.merger.announce({ target: T, buyer: B, ratio: 0.25 });
  const bShares = bu.shares;
  g.credit.default(t, 0.4, { liquidate: false });
  assert.equal(g.merger.deals.length, 0, 'Fusion abgesagt');
  assert.equal(g.merger.state.history[0].status, 'failed');
  assert.match(g.merger.state.history[0].why, /Insolvenz/);
  assert.equal(bu.shares, bShares, 'keine neuen Käuferaktien');
  assert.ok(a.inbox.some((n) => /abgesagt/.test(n.title)), 'Aktionär informiert');
  assert.ok(g.chronicle.list(B).some((e) => e.title === 'Fusion abgesagt'));
  // Fusion: Käufer wird saniert
  g.merger.announce({ target: 'VOLT', buyer: 'NVLT', ratio: 0.5 });
  g.credit.default(g.stocks.get('NVLT'), 0.4, { liquidate: false });
  assert.equal(g.merger.deals.length, 0, 'Fusion auch bei Insolvenz des Käufers abgesagt');

  // Übernahmeangebot: Ziel wird saniert – der Bieter zahlte sonst den Angebotspreis für 12,5× so viele Aktien
  const s2 = g.stocks.get('BAUW');
  a.positions.BAUW = { qty: 50, avgCost: 20 };
  const o = g.corp.takeover('BAUW');
  g.corp.tender(a, 'BAUW', 50);
  const bidder = g.stocks.get(o.bidder);
  const nd0 = bidder.fund.bs.nd;
  g.credit.default(s2, 0.4, { liquidate: false });
  assert.equal(g.corp.offers.length, 0, 'Angebot zurückgezogen – keine Abrechnung zum Fristende');
  assert.equal(bidder.fund.bs.nd, nd0, 'keine Übernahme auf Kredit');
  assert.equal(g.stocks.get('BAUW').control ?? null, null);
  assert.equal(a.positions.BAUW.qty, 50, 'angediente Aktien bleiben im Depot');
  assert.ok(a.inbox.some((n) => /Angebot für BAUW entfällt/.test(n.title)));

  // Abspaltung: Mutter wird saniert – Ankündigung entfällt, Kürzel und Logo werden frei
  const x = g.spinoff.announce({ symbol: 'RHBK', alpha: 0.2, ratio: 4 });
  assert.ok(g.marks.of(x.symbol));
  g.credit.default(g.stocks.get('RHBK'), 0.4, { liquidate: false });
  assert.equal(g.spinoff.pending.length, 0, 'Abspaltung abgesagt');
  assert.equal(g.marks.of(x.symbol), null, 'Logo wieder frei');
  assert.equal(g.spinoff.state.history[0].status, 'cancelled');
  assert.ok(g.chronicle.list('RHBK').some((e) => /Abspaltung abgesagt/.test(e.title)));

  // Hauptversammlung: Sonderdividende wäre nach dem Schuldenschnitt auf die 12,5-fache Aktienzahl zu zahlen
  const h = g.stocks.get('WOHN');
  a.positions.WOHN = { qty: 10, avgCost: 30 };
  const m = g.agm.open.find((x) => x.symbol === 'WOHN') ?? g.agm.announce(h);
  g.agm.vote(a, m.id, Object.fromEntries(m.items.map((it) => [it.key, 'yes'])));
  g.credit.default(h, 0.4, { liquidate: false });
  assert.equal(g.agm.open.filter((x) => x.symbol === 'WOHN').length, 0, 'Hauptversammlung abgesagt');
  assert.ok(a.inbox.some((n) => /Hauptversammlung .* abgesagt/.test(n.title)));
});

test('Rückzug von der Börse sagt angekündigte Fusion, Abspaltung und Split sofort ab (Kalender, Reservierungen)', async () => {
  const ctx = setup();
  const { g } = ctx;
  toContinuous(ctx);
  const x = g.spinoff.announce({ symbol: 'NVLT', alpha: 0.2, ratio: 4 });
  g.merger.announce({ target: 'GRNH', buyer: 'HLIO', ratio: 0.25 });
  g.splits.announce(g.stocks.get('VOLT'), { num: 2, den: 1 });
  g.delist.delist(g.stocks.get('NVLT'), { reason: 'admin' });
  g.delist.delist(g.stocks.get('GRNH'), { reason: 'admin' });
  g.delist.delist(g.stocks.get('VOLT'), { reason: 'admin' });
  assert.equal(g.spinoff.pending.length, 0);
  assert.equal(g.merger.deals.length, 0);
  assert.equal(g.splits.st.pending.length, 0);
  assert.equal(g.marks.of(x.symbol), null, 'Logo der Tochter frei');
  const cal = g.calendar().items;
  assert.ok(!cal.some((i) => /Abspaltung|Fusion|Aktiensplit/.test(i.title)), 'keine Termine eingestellter Werte');
  // Kürzel und Name der abgesagten Tochter sind wieder frei
  assert.ok(!g.spinoff.reservedSymbols().includes(x.symbol));
  const fail = g.merger.state.history[0];
  assert.equal(fail.status, 'failed');
  assert.match(fail.why, /von der Börse genommen/);
  assert.ok(g.chronicle.list('HLIO').some((e) => e.title === 'Fusion abgesagt'));
});

test('Abspaltung: Tagesbalken, Intraday-Kerzen, Pflichtangebot, Sonderdividende, Kursziele und Mindestpreis-Faktor bereinigt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rk-bars-'));
  const ctx = setup(dir);
  const { g, store } = ctx;
  const a = await player(g, 'Bieterin');
  toContinuous(ctx);
  const sym = 'NVLT';
  const s = g.stocks.get(sym);
  const ts0 = g.clock.now() - 10_000;
  store.recordBar({ symbol: sym, day: g.day - 1, ts: ts0, o: 100, h: 110, l: 90, c: 105, v: 12345 });
  store.recordBar({ symbol: 'VOLT', day: g.day - 1, ts: ts0, o: 50, h: 55, l: 45, c: 52, v: 777 });
  s.candles = [{ t: ts0, o: 100, h: 110, l: 90, c: 105, v: 10 }];
  // offene Hauptversammlung mit Sonderdividende
  const m = g.agm.open.find((x) => x.symbol === sym) ?? g.agm.announce(s);
  const div = m.items.find((it) => it.key === 'dividend');
  if (div) div.amount = 2;
  else m.items.push({ key: 'dividend', title: 'Sonderdividende', amount: 2, desc: '', advice: 'yes', inst: 0.6, p: 0.6, impact: 0.004, good: 1 });
  // Kaufpreis aus der Zeit vor der Abspaltung (Mindestpreis eines Pflichtangebots)
  const tsBuy = g.clock.now() - 5000;
  const x = g.spinoff.announce({ symbol: sym, alpha: 0.2, ratio: 4 });
  // Pflichtangebot eines Spielers auf die Mutter (entsteht nach der Ankündigung – Meldeschwellen sperren das nicht)
  g.corp.offers.push({ id: 'm1', mandatory: true, target: sym, bidder: a.id, bidderName: a.name, bidderAcc: a.id, price: 100, premium: 0, p: 1, basis: { maxPaid: 100, vwap: 90, pct: 30 }, startDay: g.day, endDay: g.day + 5, sameSector: false, tenders: {}, announcedAt: Date.now(), season: g.season.n });
  const P0 = s.last;
  x.recordDay = g.day;
  ctx.clock.t += 1000;
  g.spinoff.newDay();
  const f = s.last / P0;
  assert.ok(f > 0.7 && f < 0.9);
  // Pflichtangebot und Sonderdividende je Aktie wie der Kurs angepasst
  const mo = g.corp.offers.find((o) => o.id === 'm1');
  assert.ok(near(mo.price, Math.round(100 * f * 100) / 100, 1e-9), `Angebotspreis ${mo.price}`);
  assert.ok(near(mo.basis.maxPaid, 100 * f, 1e-9));
  assert.ok(near(g.agm.open.find((x2) => x2.symbol === sym).items.find((it) => it.key === 'dividend').amount, Math.round(2 * f * 100) / 100, 1e-9));
  // Intraday-Kerzen und Kursziele der Analysten
  assert.ok(near(s.candles[0].c, 105 * f, 1e-9));
  assert.ok(s.fund.analysts.target < P0 * 1.6 && s.fund.analysts.target > s.last * 0.6, 'Kursziel auf den kleineren Konzern bezogen');
  // Mindestpreis-Faktor (holdings.maxPaid nutzt splits.adjust): alter Kaufpreis ÷ adjust = Preis auf heutiger Basis
  assert.ok(near(100 / g.splits.adjust(sym, tsBuy), 100 * f, 1e-9));
  assert.equal(g.splits.adjust('VOLT', tsBuy), 1);
  // Tagesbalken: Preise × f, Volumen unverändert, andere Werte unberührt
  g.flush(true);
  const bar = store.dailyBars(sym, 10).find((b) => b.day === g.day - 1);
  assert.ok(near(bar.c, 105 * f, 1e-9) && near(bar.h, 110 * f, 1e-9) && near(bar.l, 90 * f, 1e-9) && near(bar.o, 100 * f, 1e-9), `Balken ${JSON.stringify(bar)}`);
  assert.equal(bar.v, 12345, 'Volumen bleibt');
  const other = store.dailyBars('VOLT', 10).find((b) => b.day === g.day - 1);
  assert.equal(other.c, 52);
  assert.equal(other.v, 777);
});

test('Battle „3 Aktien“: Fusion tauscht das Ziel gegen den Käufer, Abspaltung erlaubt die Tochter', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rk-bt-'));
  const ctx = setup(dir);
  const { g } = ctx;
  const w = await player(g, 'Kaempfer');
  toContinuous(ctx);
  const rules = { symbols: ['GRNH', 'NVLT', 'VOLT'] };
  const acc = { ...blank, id: 'b:bt1:' + w.id, owner: w.id, battleId: 'bt1', kind: 'battle', cash: 10_000, startCash: 10_000, rules, positions: { GRNH: { qty: 40, avgCost: 10 }, NVLT: { qty: 8, avgCost: 100 } } };
  g.battleAccounts.set(acc.id, acc);
  g.bat.list.unshift({ id: 'bt1', a: w.id, b: 'x', status: 'running', mode: 'picks', rules: { symbols: [...rules.symbols] }, aAcc: acc.id, endsAt: Date.now() + 3_600_000 });
  // Fusion GRNH → HLIO
  const d = g.merger.announce({ target: 'GRNH', buyer: 'HLIO', ratio: 0.25 });
  g.merger.complete(d);
  assert.deepEqual(acc.rules.symbols, ['HLIO', 'NVLT', 'VOLT']);
  assert.deepEqual(g.bat.list[0].rules.symbols, ['HLIO', 'NVLT', 'VOLT']);
  assert.equal(acc.positions.HLIO.qty, 10);
  // eingebuchte Käuferaktien sind im Battle handelbar
  assert.doesNotThrow(() => g.placeOrder(w, { account: acc.id, symbol: 'HLIO', side: 'sell', type: 'market', qty: 1 }));
  // Abspaltung aus NVLT: Tochter kommt dazu
  const x = g.spinoff.announce({ symbol: 'NVLT', alpha: 0.2, ratio: 4 });
  x.recordDay = g.day;
  g.spinoff.newDay();
  assert.ok(acc.rules.symbols.includes(x.symbol));
  assert.ok(g.bat.list[0].rules.symbols.includes(x.symbol));
  assert.equal(acc.positions[x.symbol].qty, 2);
});

test('Sanierung: Bilanzhistorie je Aktie bereinigt, Abfindungsangebot eines Beherrschers stützt den Kurs nicht mehr', async () => {
  const ctx = setup();
  const { g } = ctx;
  const s = g.stocks.get('VOLT');
  s.fund.bsHist = [{ day: 1, label: 'Q1', bvps: 50, eps: 1.25, eq: 1e9 }];
  const floor = (s.fv ?? s.fair) * 1.1;
  g.econ.revalue(() => { s.control = { by: 'NVLT', floor, untilDay: g.day + 50 }; });
  const fv0 = s.fv;
  assert.ok(fv0 >= floor - 1e-9, 'Untergrenze wirkt vorher');
  g.credit.default(s, 0.4, { liquidate: false });
  assert.equal(s.control, null);
  assert.ok(s.fv < fv0 * 0.5, `innerer Wert fällt mit der Verwässerung (${s.fv} vs. ${fv0})`);
  assert.ok(near(s.fund.bsHist.find((h) => h.day === 1).eps, 0.1, 1e-9));
  assert.ok(near(s.fund.bsHist.find((h) => h.day === 1).bvps, 4, 1e-9));
  assert.ok(s.shares > 0 && Number.isInteger(s.shares));
});

test('Abspaltung und Zusammenlegung: gelöschte Orders nehmen ihre wartenden Bracket-Beine mit (keine Waisen)', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Klammer');
  toContinuous(ctx);
  const orphans = () => g.ex.condOrders.filter((c) => c.status === 'pending' && c.parent && !g.stocks.get(c.symbol).book.orders.has(c.parent));
  // Abspaltung: ruhende Kauforder mit Stopp/Ziel wird gelöscht
  const s = g.stocks.get('NVLT');
  const lim = Math.round(s.last * 0.9 * 100) / 100;
  g.placeOrder(a, { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 5, price: lim, tif: 'gtc', bracket: { stopTrigger: Math.round(lim * 0.9 * 100) / 100, tpTrigger: Math.round(lim * 1.1 * 100) / 100 } });
  assert.ok(g.ex.condOrders.some((c) => c.status === 'pending' && c.symbol === 'NVLT'), 'Bracket-Beine angelegt');
  const x = g.spinoff.announce({ symbol: 'NVLT', alpha: 0.2, ratio: 4 });
  x.recordDay = g.day;
  g.spinoff.newDay();
  assert.equal(orphans().length, 0, 'keine wartenden Beine ohne Mutter-Order nach der Abspaltung');
  assert.ok(!g.ex.condOrders.some((c) => c.status === 'pending' && c.symbol === 'NVLT'));
  // Zusammenlegung: Order, von der keine ganze Aktie übrig bliebe
  const v = g.stocks.get('VOLT');
  const lv = Math.round(v.last * 0.9 * 100) / 100;
  g.placeOrder(a, { symbol: 'VOLT', side: 'buy', type: 'limit', qty: 3, price: lv, tif: 'gtc', bracket: { stopTrigger: Math.round(lv * 0.9 * 100) / 100 } });
  g.splits.apply(v, { num: 1, den: 5 });
  assert.equal(orphans().length, 0, 'keine wartenden Beine ohne Mutter-Order nach der Zusammenlegung');
});

test('Index: Rückzug eines WIBO-10-Werts und danach seines Nachrückers – Stand springt nicht, Neustart behält die Kette', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rk-idx-'));
  const ctx = setup(dir);
  const { g } = ctx;
  const { INDEX_SYMBOLS } = await import('./world.js');
  const first = [...INDEX_SYMBOLS][0];
  const v0 = g.index().value;
  const r1 = g.delist.delist(g.stocks.get(first), { reason: 'admin' });
  assert.ok(r1.replacement && INDEX_SYMBOLS.has(r1.replacement));
  assert.ok(near(g.index().value, v0, 1e-9), 'kein Sprung beim ersten Rückzug');
  const r2 = g.delist.delist(g.stocks.get(r1.replacement), { reason: 'admin' });
  assert.ok(r2.replacement && r2.replacement !== r1.replacement && INDEX_SYMBOLS.has(r2.replacement));
  assert.ok(!INDEX_SYMBOLS.has(r1.replacement));
  assert.equal(INDEX_SYMBOLS.size, 10);
  assert.ok(near(g.index().value, v0, 1e-9), 'kein Sprung beim Rückzug des Nachrückers');
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.ok(near(g2.index().value, v0, 1e-9), 'Kette übersteht den Neustart');
  assert.ok(g2.indices.st.w10.members.includes(r2.replacement));
});
