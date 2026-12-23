import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-clubs-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Regulator } = await import('./regulator.js');
const { equityOf } = await import('./accounts.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-c-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const sent = [];
  const g = new Game({ store, now: () => clock.t, sendTo: (pid, msg) => sent.push({ pid, msg }) });
  return { g, clock, dir, store, sent };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous');
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const near = (a, b, eps = 0.02) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('Clan: Gründen, Kürzel eindeutig, Beitritt offen/auf Einladung, Höchstzahl, Entfernen, Nachfolge', async () => {
  const { g } = setup();
  const [a, b, c, d] = await Promise.all(['Gründerin', 'Bernd', 'Carla', 'Dora'].map((n) => player(g, n)));
  assert.throws(() => g.clubs.create(a, { name: 'X', tag: 'AB' }), /Clan-Name/);
  assert.throws(() => g.clubs.create(a, { name: 'Bärenclan', tag: 'A1' }), /Kürzel/);
  const club = g.clubs.create(a, { name: 'Bärenclan', tag: 'bär', open: false });
  assert.equal(club.tag, 'BÄR');
  assert.throws(() => g.clubs.create(b, { name: 'Andere', tag: 'BÄR' }), /bereits vergeben/);
  assert.throws(() => g.clubs.create(a, { name: 'Zweiter', tag: 'ZW' }), /bereits in einem Clan/);
  assert.throws(() => g.clubs.join(b, club.id), /Einladung/);
  g.clubs.invite(a, 'Bernd');
  assert.ok(b.inbox.some((i) => i.kind === 'clan'));
  g.clubs.join(b, club.id);
  assert.throws(() => g.clubs.kick(b, 'Gründerin'), /Nur der Gründer/);
  settings.game.clanMaxMembers = 2;
  g.clubs.setOpen(a, true);
  assert.throws(() => g.clubs.join(c, club.id), /voll/);
  settings.game.clanMaxMembers = 12;
  g.clubs.join(c, club.id);
  g.clubs.kick(a, 'Carla');
  assert.equal(g.clubs.clubOf(c.id), null);
  g.clubs.join(d, club.id);
  g.clubs.leave(a);                                   // Gründerin geht → dienstältestes Mitglied übernimmt
  assert.equal(g.clubs.get(club.id).founder, b.id);
  g.clubs.leave(d); g.clubs.leave(b);                 // letzter geht → aufgelöst
  assert.equal(g.clubs.get(club.id), null);
});

test('Clan-Pinnwand: nur Mitglieder lesen und schreiben, Versand nur an Mitglieder', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const a = await player(g, 'Wand-A'), b = await player(g, 'Wand-B'), x = await player(g, 'Fremd');
  const club = g.clubs.create(a, { name: 'Pinnwand', tag: 'PW' });
  g.clubs.join(b, club.id);
  const target = `clan:${club.id}`;
  assert.throws(() => g.social.comments(target, x), /nur für Mitglieder/);
  assert.throws(() => g.social.postComment(x, target, 'Hallo zusammen'), /nur für Mitglieder/);
  sent.length = 0;
  g.social.postComment(a, target, 'Morgen kaufen wir Stahl.');
  const to = sent.filter((m) => m.msg.type === 'comment').map((m) => m.pid).sort();
  assert.deepEqual(to, [a.id, b.id].sort());
  assert.equal(g.social.comments(target, b).length, 1);
});

test('Fonds: Einzahlen zum NAV, Handel durch den Manager, Rückgabe nur bis zur freien Liquidität, Depotwert ohne Doppelzählung', async (t) => {
  const ctx = setup();
  const { g } = ctx;
  const m = await player(g, 'Managerin'), inv = await player(g, 'Anlegerin');
  const club = g.clubs.create(m, { name: 'Fondsclan', tag: 'FND' });
  g.clubs.join(inv, club.id);
  assert.throws(() => g.clubs.openFund(inv), /Nur der Gründer/);
  const acc = g.clubs.openFund(m);
  assert.equal(acc.kind, 'fund');
  assert.equal(acc.owner, m.id);
  toContinuous(ctx);
  const eq0 = g.equity(inv);
  const r = g.clubs.invest(inv, 40_000);
  assert.equal(r.nav, 100);
  assert.equal(acc.units[inv.id], 400);
  near(g.equity(inv), eq0);                                         // Einzahlung ist wertneutral
  assert.equal(g.margin(inv).buyingPower, inv.cash, 'Kaufkraft nur aus dem Hauptdepot');
  assert.equal(g.portfolio(inv).fundValue > 39_000, true);
  settings.game.fundMaxInvest = 50_000;
  assert.throws(() => g.clubs.invest(inv, 20_000), /Höchstens/);
  settings.game.fundMaxInvest = 0;
  // Manager handelt mit dem Fondskonto
  assert.throws(() => g.placeOrder(inv, { symbol: 'NVLT', side: 'buy', type: 'market', qty: 1, account: 'fund' }), /keinen Clan-Fonds/);
  const px = g.stocks.get('NVLT').last;
  const qty = Math.floor((38_500 / px));
  // große Orders ohne Abstimmung (die Freigabe durch die Anleger prüft clanvotes.test.js)
  settings.game.fundVoteTradePct = 0;
  t.after(() => { settings.game.fundVoteTradePct = 20; });
  g.placeOrder(m, { symbol: 'NVLT', side: 'buy', type: 'market', qty, account: 'fund' });
  assert.ok(acc.positions.NVLT?.qty > 0, 'Kauf im Fonds');
  assert.equal(m.positions.NVLT, undefined, 'Hauptdepot des Managers unberührt');
  assert.throws(() => g.placeOrder(m, { symbol: 'NVLT', side: 'sell', type: 'market', qty: qty + 10, account: 'fund' }), /Leerverkäufe/);
  // keine Doppelzählung: Managerin hat keine Anteile → ihr Depotwert ist nur ihr Hauptdepot
  near(g.equity(m), equityOf(m, g.priceOf));
  near(g.equity(inv), equityOf(inv, g.priceOf) + acc.units[inv.id] * g.clubs.nav(acc));
  assert.ok(g.prog.refresh().equity.every((row) => Number.isFinite(row.equity)));
  assert.throws(() => g.clubs.redeem(inv, club.id, 400), /Positionen zu verkaufen/);
  const small = g.clubs.redeem(inv, club.id, 5);
  assert.ok(small.amount > 0);
  g.placeOrder(m, { symbol: 'NVLT', side: 'sell', type: 'market', qty: acc.positions.NVLT.qty, account: 'fund' });
  const all = g.clubs.redeem(inv, club.id, 'all');
  assert.ok(all.amount > 30_000);
  assert.equal(acc.totalUnits, 0);
  assert.ok(acc.cash < 1, `Fonds leer: ${acc.cash} ${JSON.stringify(acc.positions)}`);
  g.flush();
  assert.ok(g.store.journal(inv.id, g.season.n).some((x) => x.kind === 'fund' && x.side === 'redeem'));
  // Journal-Statistik der Managerin enthält keine Fonds-Trades
  assert.equal(g.store.journalStats(m.id, g.season.n).closedTrades, 0);
});

test('Aufsicht: Geschäft zwischen Fonds und eigenem Depot wird gemeldet; Self-Trade-Prevention verhindert es im Buch', async () => {
  const reg = new Regulator();
  const f = reg.checkTrade({ buyerOwner: 'p:1', sellerOwner: 'p:1', price: 10, qty: 100, mid: 10, buyerFund: true, sellerFund: false });
  assert.equal(f.length, 1);
  assert.equal(f[0].kind, 'fund');
  assert.equal(reg.checkTrade({ buyerOwner: 'p:1', sellerOwner: 'p:1', price: 10, qty: 100, mid: 10 }).length, 0);

  const ctx = setup();
  const { g } = ctx;
  const m = await player(g, 'Wascher');
  const club = g.clubs.create(m, { name: 'Waschclan', tag: 'WSH' });
  const acc = g.clubs.openFund(m);
  g.clubs.invest(m, 20_000);
  toContinuous(ctx);
  const s = g.stocks.get('AEGS');
  g.placeOrder(m, { symbol: 'AEGS', side: 'buy', type: 'market', qty: 30 });
  s.book.cancelAllOf(`bot:mm:${s.symbol}`);
  const px = Math.round(s.last * 1.1 * 100) / 100;
  g.placeOrder(m, { symbol: 'AEGS', side: 'sell', type: 'limit', qty: 30, price: px });
  const before = m.positions.AEGS.qty;
  g.placeOrder(m, { symbol: 'AEGS', side: 'buy', type: 'limit', qty: 30, price: px, account: 'fund' });
  assert.equal(m.positions.AEGS.qty, before, 'kein Geschäft zwischen Fonds und eigenem Depot');
  assert.ok(!s.book.openOrdersOf(m.id).some((o) => o.side === 'sell' && o.price === px), 'Self-Trade-Prevention hat die ruhende Order gestrichen');
  assert.ok(club && acc);
});

test('Clan-Rangliste: Ø Wertungsrendite gewerteter Mitglieder, Rang ab drei (Fondsanteile zählen mit)', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Rang-A'), b = await player(g, 'Rang-B'), c = await player(g, 'Rang-C'), d = await player(g, 'Rang-D');
  const club = g.clubs.create(a, { name: 'Rangclan', tag: 'RNG' });
  g.clubs.join(b, club.id);
  g.clubs.create(c, { name: 'Leerclan', tag: 'LR' });
  a.trades = b.trades = settings.game.minTradesRanked;
  a.cash += 10_000;                     // +10 %
  b.cash -= 2_000;                      // −2 %
  let lb = g.prog.refresh();
  let row = lb.clans.find((x) => x.tag === 'RNG');
  assert.ok(!(row?.rank > 0), 'zwei gewertete Mitglieder: noch kein Rang');
  g.clubs.join(d, club.id);
  d.trades = settings.game.minTradesRanked;
  d.cash += 4_000;                      // +4 %
  lb = g.prog.refresh();
  row = lb.clans.find((x) => x.tag === 'RNG');
  near(row.returnPct, 4, 1e-6);
  const byId = new Map(lb.equity.map((x) => [x.name, x]));
  near(row.scorePct, ['Rang-A', 'Rang-B', 'Rang-D'].reduce((n, k) => n + byId.get(k).scorePct, 0) / 3, 0.02);
  assert.equal(row.rank, 1);
  assert.ok(!lb.clans.some((x) => x.tag === 'LR'), 'Clans ohne gewertete Mitglieder erscheinen nicht in der Rangliste');
  const list = g.clubs.list('lr');
  assert.equal(list.results[0].tag, 'LR');
});

test('Saisonende: Fonds wird zum letzten Kurs aufgelöst und anteilig ausgezahlt, bevor die Depots zurückgesetzt werden', async () => {
  const ctx = setup();
  const { g } = ctx;
  const m = await player(g, 'Saison-M'), x = await player(g, 'Saison-X');
  const club = g.clubs.create(m, { name: 'Saisonclan', tag: 'SSN' });
  g.clubs.join(x, club.id);
  const acc = g.clubs.openFund(m);
  g.clubs.invest(m, 10_000);
  g.clubs.invest(x, 30_000);
  toContinuous(ctx);
  g.placeOrder(m, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 200, account: 'fund' });
  const navEnd = g.clubs.nav(acc);
  const expectX = acc.units[x.id] * navEnd;
  const eqX = g.equity(x);
  g.endSeason();
  assert.equal(acc.totalUnits, 0);
  assert.deepEqual(acc.positions, {});
  near(x.recap.equity, eqX, 1);                         // Rückblick enthält den Fondswert
  assert.ok(x.inbox.some((i) => i.kind === 'clan' && /ausgezahlt/.test(i.title)));
  assert.equal(x.cash, settings.game.startCash, 'danach Reset');
  assert.ok(expectX > 29_000);
  assert.ok(g.clubs.get(club.id), 'Clan bleibt über die Saison bestehen');
});

test('Verwaltungsgebühr geht einmal je Handelstag an den Manager', async () => {
  const ctx = setup();
  const { g } = ctx;
  const m = await player(g, 'Gebühr-M'), x = await player(g, 'Gebühr-X');
  const club = g.clubs.create(m, { name: 'Gebührclan', tag: 'GEB' });
  g.clubs.join(x, club.id);
  const acc = g.clubs.openFund(m);
  g.clubs.invest(x, 50_000);
  settings.game.fundFeeRate = 0.02;
  step(ctx, 20);
  const cash0 = m.cash;
  const day = g.day;
  until(ctx, () => g.day > day + 1, 600);
  step(ctx, 20);
  settings.game.fundFeeRate = 0;
  assert.ok(m.cash > cash0, 'Manager erhält Gebühr');
  assert.ok(acc.feesPaid > 0);
  assert.ok(g.clubs.nav(acc) < 100);
});

test('Neustart: Clan, Fonds, Anteile und Fondsorders bleiben erhalten', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const m = await player(g, 'Persist-M'), x = await player(g, 'Persist-X');
  const club = g.clubs.create(m, { name: 'Dauerclan', tag: 'DAU', open: false });
  g.clubs.invite(m, 'Persist-X');
  g.clubs.join(x, club.id);
  const acc = g.clubs.openFund(m);
  g.clubs.invest(x, 25_000);
  toContinuous(ctx);
  g.placeOrder(m, { symbol: 'KRMA', side: 'buy', type: 'market', qty: 100, account: 'fund' });
  const s = g.stocks.get('KRMA');
  const o = g.placeOrder(m, { symbol: 'KRMA', side: 'buy', type: 'limit', qty: 10, price: Math.round(s.last * 0.85 * 100) / 100, tif: 'gtc', account: 'fund' });
  const nav = g.clubs.nav(acc);
  step(ctx);
  g.flush(true);
  ctx.store.close();
  const ctx2 = setup(dir, ctx.clock.t);
  const g2 = ctx2.g;
  const c2 = g2.clubs.get(club.id);
  assert.equal(c2.members.length, 2);
  assert.equal(c2.open, false);
  const acc2 = g2.battleAccounts.get(acc.id);
  assert.equal(acc2.kind, 'fund');
  assert.equal(acc2.units[x.id], 250);
  assert.equal(acc2.positions.KRMA.qty, 100);
  near(g2.clubs.nav(acc2), nav, 0.5);
  assert.equal(g2.stocks.get('KRMA').book.openOrdersOf(acc.id)[0]?.id, o.id);
  assert.equal(g2.clubs.fundPortfolioFor(m.id).kind, 'fund');
  near(g2.equity(g2.players.get(x.id)), g.equity(x), 1);
});

test('Fondsdepot direkt nach Gründung: „Heute“ ist null, nicht −100 % gegen das Startkapital', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Fondsneu');
  g.clubs.create(a, { name: 'Neuclan', tag: 'NEU' });
  g.clubs.openFund(a);
  const pf = g.clubs.fundPortfolioFor(a.id);
  assert.equal(pf.dayPnL, 0);
  assert.equal(pf.dayPnLPct, 0);
  assert.equal(pf.startCash, 0);
});
