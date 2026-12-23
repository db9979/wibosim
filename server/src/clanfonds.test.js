import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-clanfonds-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { mandateReject, MANDATES } = await import('./clubs.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(t0 = Date.now()) {
  const clock = { t: t0 };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cf-'))), now: () => clock.t, sendTo: () => {} });
  return { g, clock };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const titles = (p) => (p.inbox ?? []).map((i) => `${i.title} ${i.text}`).join(' | ');

test('Mandat: Regeln je Mandat (rein), nur die Clanleitung setzt es, Kauf außerhalb des Mandats und zu große Einzelposition abgelehnt', async () => {
  // reine Regeln
  const st = (o) => ({ symbol: 'TST', kind: 'stock', sector: 'tech', last: 100, fund: { lastDividend: 0, g: 0.02 }, ...o });
  assert.equal(mandateReject('frei', st()), null);
  assert.match(mandateReject('dividende', st()), /Dividendenrendite/);
  assert.equal(mandateReject('dividende', st({ fund: { lastDividend: 1 } })), null, '4 % Rendite');
  assert.equal(mandateReject('dividende', st({ kind: 'bond' })), null);
  assert.match(mandateReject('wachstum', st()), /Wachstum/);
  assert.equal(mandateReject('wachstum', st({ fund: { g: 0.12 } })), null);
  assert.match(mandateReject('defensiv', st()), /Absicherung/);
  assert.equal(mandateReject('defensiv', st({ sector: 'utilities' })), null);
  assert.equal(mandateReject('defensiv', st({ symbol: 'GOLD', kind: 'commodity' })), null);
  assert.equal(MANDATES.defensiv.label, 'Absicherung');

  const ctx = setup();
  const { g } = ctx;
  const m = await player(g, 'Mandatsleiterin'), x = await player(g, 'Mandatsanleger');
  const club = g.clubs.create(m, { name: 'Mandatclan', tag: 'MAN' });
  g.clubs.join(x, club.id);
  const acc = g.clubs.openFund(m);
  g.clubs.invest(m, 40_000);   // nur die Leitung hält Anteile: Mandat direkt, keine Abstimmung (clanvotes.test.js)
  assert.throws(() => g.clubs.setMandate(x, 'dividende'), /Nur der Gründer/);
  assert.throws(() => g.clubs.setMandate(m, 'spekulativ'), /Mandat wählen/);
  toContinuous(ctx);
  const stocks = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && s.last > 0);
  const bad = stocks.find((s) => mandateReject('defensiv', s));
  const good = stocks.find((s) => !mandateReject('defensiv', s));
  assert.ok(bad && good, 'Testwerte vorhanden');
  // frei: keine Grenze je Wert
  g.placeOrder(m, { symbol: bad.symbol, side: 'buy', type: 'market', qty: Math.floor(12_000 / bad.last), account: 'fund' });
  g.clubs.setMandate(m, 'defensiv');
  assert.ok(titles(x).includes('Fondsmandat: Absicherung'), 'Mitglieder werden benachrichtigt');
  assert.equal(g.clubs.get(club.id).mandate.kind, 'defensiv');
  assert.throws(() => g.placeOrder(m, { symbol: bad.symbol, side: 'buy', type: 'market', qty: 1, account: 'fund' }), /Mandat „Absicherung“/);
  // bestehende Position darf verkauft werden
  g.placeOrder(m, { symbol: bad.symbol, side: 'sell', type: 'market', qty: 1, account: 'fund' });
  // Absicherung: höchstens 2/3 von 25 % ≈ 16,7 % in einem Wert
  assert.throws(() => g.placeOrder(m, { symbol: good.symbol, side: 'buy', type: 'market', qty: Math.ceil(8_000 / good.last), account: 'fund' }), /höchstens 16,67 % des Fondsvermögens/);
  g.placeOrder(m, { symbol: good.symbol, side: 'buy', type: 'market', qty: Math.floor(5_000 / good.last), account: 'fund' });
  assert.ok(acc.positions[good.symbol]?.qty > 0);
  const fv = g.clubs.view(m).club.fund;
  assert.equal(fv.mandate.kind, 'defensiv');
  assert.ok(Math.abs(fv.mandate.maxPosPct - 50 / 3) < 1e-9);
});

test('Zugriff, Vorlaufhandel und Erfolgsgebühr: benannte Manager handeln, Vorlauf wird gemeldet und kostet die Gebühr', async () => {
  const ctx = setup();
  const { g } = ctx;
  const m = await player(g, 'Fondsleitung'), k = await player(g, 'Comanagerin'), x = await player(g, 'Fondsanleger');
  const club = g.clubs.create(m, { name: 'Vorlaufclan', tag: 'VOR' });
  g.clubs.join(k, club.id); g.clubs.join(x, club.id);
  const acc = g.clubs.openFund(m);
  g.clubs.invest(x, 40_000);
  toContinuous(ctx);
  const sym = 'NVLT';
  const c = g.clubs.get(club.id);
  // nur die Clanleitung
  assert.throws(() => g.placeOrder(k, { symbol: sym, side: 'buy', type: 'market', qty: 5, account: 'fund' }), /Fonds/);
  assert.throws(() => g.clubs.setAccess(k, 'manager', ['Comanagerin']), /Nur der Gründer/);
  assert.throws(() => g.clubs.setAccess(m, 'manager', ['Niemand']), /kein Mitglied/);
  settings.game.fundManagersMax = 0;
  try { assert.throws(() => g.clubs.setAccess(m, 'manager', ['Comanagerin']), /Höchstens 0/); } finally { settings.game.fundManagersMax = 3; }
  g.clubs.setAccess(m, 'manager', ['Comanagerin']);
  assert.ok(titles(k).includes('Du handelst jetzt für den Fonds'));
  assert.ok(g.clubs.canManage(c, k.id));
  // eigener Kauf, dann lange (mehr als 30 Handelsminuten) nichts: keine Meldung
  g.placeOrder(k, { symbol: sym, side: 'buy', type: 'market', qty: 5 });
  step(ctx, 10);   // 10 s = 1/6 Handelstag ≈ 85 Handelsminuten
  g.placeOrder(k, { symbol: sym, side: 'buy', type: 'market', qty: 5, account: 'fund' });
  assert.ok(acc.positions[sym]?.qty > 0, 'Co-Managerin handelt für den Fonds');
  assert.equal((c.fundFlags ?? []).length, 0);
  // eigener Kauf, gleich danach Fondskauf im selben Wert: Vorlaufhandel
  g.placeOrder(k, { symbol: sym, side: 'buy', type: 'market', qty: 5 });
  step(ctx, 1);
  g.placeOrder(k, { symbol: sym, side: 'buy', type: 'market', qty: 5, account: 'fund' });
  assert.equal(c.fundFlags.length, 1);
  assert.equal(c.fundFlags[0].name, 'Comanagerin');
  assert.equal(c.feeForfeit[k.id], g.season.n);
  assert.ok(titles(x).includes(`Vorlaufhandel im Clan-Fonds: ${sym}`), 'Clan wird benachrichtigt');
  // Gegenrichtung zählt nicht
  g.placeOrder(m, { symbol: sym, side: 'sell', type: 'market', qty: 0 + 1, account: 'fund' });
  assert.equal(c.fundFlags.length, 1);
  // Erfolgsgebühr: 10 % vom Gewinn, höchstens 5.000 €, nach Fondsorders aufgeteilt
  const pf = g.clubs.perfFee(c, acc, 50_000);
  assert.equal(pf.gain, 10_000);
  assert.equal(pf.fee, 1_000);
  const byName = Object.fromEntries(pf.shares.map((s) => [s.name, s]));
  assert.equal(byName.Comanagerin.orders, 2);
  assert.equal(byName.Fondsleitung.orders, 1);
  assert.equal(byName.Comanagerin.forfeited, true);
  assert.ok(Math.abs(byName.Fondsleitung.fee - 1000 / 3) < 0.01);
  assert.equal(g.clubs.perfFee(c, acc, 200_000).fee, 5_000, 'Deckel');
  assert.equal(g.clubs.perfFee(c, acc, 30_000).fee, 0, 'kein Gewinn, keine Gebühr');
  // Ansicht der Clanleitung zeigt Meldungen und Gebühr
  const fv = g.clubs.view(x).club.fund;
  assert.equal(fv.flags[0].symbol, sym);
  assert.equal(fv.flags[0].pid, undefined, 'ohne interne Kennung');
  assert.deepEqual(fv.managers.map((q) => q.name), ['Fondsleitung', 'Comanagerin']);
  assert.ok(fv.log.some((l) => /Vorlaufhandel gemeldet/.test(l.text)));
  // Saisonende: Gewinn im Fonds → Leitung erhält ihren Anteil, Co-Managerin nicht (Vorlauf)
  acc.cash += 20_000;
  g.endSeason();
  assert.ok(titles(m).includes('Erfolgsgebühr aus dem Fonds'), 'Leitung erhält die Erfolgsgebühr');
  assert.ok(!titles(k).includes('Erfolgsgebühr aus dem Fonds'), 'verwirkt');
  assert.equal(acc.totalUnits, 0);
  assert.equal(c.fundTraders, null);
  assert.deepEqual(c.feeForfeit, {});
});

test('Vorlaufhandel über einen Neustart: eigene Ausführungen im Fenster werden gespeichert und nach dem Laden erkannt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cf-re-'));
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: () => {} });
  const ctx = { g, clock };
  const m = await player(g, 'Neustartleitung'), x = await player(g, 'Neustartanleger');
  const club = g.clubs.create(m, { name: 'Neustartclan', tag: 'NEU' });
  g.clubs.join(x, club.id);
  g.clubs.openFund(m);
  g.clubs.invest(x, 40_000);
  toContinuous(ctx);
  const sym = 'NVLT';
  g.placeOrder(m, { symbol: sym, side: 'buy', type: 'market', qty: 5 });
  // eine Order kann in Teilen ausgeführt werden (z. B. 3 + 2 Stück)
  assert.equal((g.clubs.own.get(m.id) ?? []).reduce((n, o) => n + o.qty, 0), 5, 'eigene Ausführung vorgemerkt');
  // Teilausführungen im selben Augenblick zählen als eine Ausführung, die Gegenrichtung getrennt
  const own0 = g.clubs.own.get(m.id);
  assert.equal(own0.length, 1, 'eine Ausführung');
  const part = { account: m.id, owner: m.id, symbol: sym };
  g.clubs.noteFill({ ...part, side: 'buy', qty: 2 });
  g.clubs.noteFill({ ...part, side: 'sell', qty: 1 });
  assert.deepEqual(g.clubs.own.get(m.id).map((o) => [o.side, o.qty]), [['buy', 7], ['sell', 1]]);
  assert.equal(g.clubs.snapshot().own[m.id][0].sym, sym, 'im Spielstand');
  g.flush(true);
  // Neustart: neues Spiel aus demselben Speicher, kurz danach die Fondsorder
  const g2 = new Game({ store: new Store(dir), now: () => clock.t, sendTo: () => {} });
  assert.equal(g2.clubs.own.get(m.id)?.[0]?.side, 'buy', 'nach dem Laden wieder da');
  const ctx2 = { g: g2, clock };
  step(ctx2, 1);
  toContinuous(ctx2);
  const m2 = g2.players.get(m.id);
  g2.placeOrder(m2, { symbol: sym, side: 'buy', type: 'market', qty: 5, account: 'fund' });
  const c2 = g2.clubs.get(club.id);
  assert.equal(c2.fundFlags?.length, 1, 'Vorlaufhandel trotz Neustart gemeldet');
  assert.equal(c2.feeForfeit[m.id], g2.season.n);
  // außerhalb des Fensters wird nichts mehr gespeichert
  clock.t += 30_000;
  assert.deepEqual(g2.clubs.snapshot().own, {}, 'abgelaufene Einträge fallen weg');
  // alter Spielstand ohne Feld und kaputte Einträge
  const { Clubs } = await import('./clubs.js');
  const stub = { battleAccounts: new Map(), deletedAccounts: new Set() };
  assert.equal(new Clubs(stub, { list: [] }).own.size, 0);
  assert.equal(new Clubs(stub, { list: [], own: { a: [{ sym: 1 }], b: 'x', c: [{ sym: 'X', side: 'buy', ts: 5 }] } }).own.size, 1);
});
