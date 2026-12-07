// Unternehmensanleihen mit fester Fälligkeit (Team Märkte, mktbonds.js): Startbestand quer über die Bonität, Bewertung
// (Barwert mit Staatsrendite + Risikoaufschlag, Zug zu 100), Kupon, Rückzahlung an alle Konten, neue Emission, Ausfall zur
// Rückzahlungsquote, Kündigung nach Übernahme, Anleihe aus Übernahmeschulden, Speichern/Laden und alte Spielstände.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mktb-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { fixedDirty } = await import('./mktbonds.js');
const { N_BBB_MINUS } = await import('./ratings.js');
const { TOOLS } = await import('./mcptools.js');
Object.assign(settings.game, { taxEnabled: false, recallsEnabled: false });
settings.news.enabled = false;

const newGame = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mktb-g-'))) => ({ g: new Game({ store: new Store(dir), now: () => Date.now() }), dir });
const fixed = (g) => [...g.stocks.values()].filter((s) => s.kind === 'bond' && s.matDay && !s.delisted);
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const blank = { cash: 0, realized: 0, fees: 0, trades: 0, recalls: [], borrowAccrued: 0, derivs: {} };
/** Tage vorspulen wie die Vorbörse (Kupons, Fälligkeiten, Emissionen) */
const days = (g, n) => { for (let i = 0; i < n; i++) { g.day++; g.assets.newDay(); } };

test('Startbestand: mktBondCount Anleihen quer über die Bonität, Kurs nahe 100, Kupon zur Marktrendite, gestaffelte Fälligkeiten', () => {
  const { g } = newGame();
  const b = fixed(g);
  assert.equal(b.length, settings.game.mktBondCount);
  const notches = b.map((x) => g.credit.notch(x.issuer));
  assert.ok(Math.min(...notches) <= N_BBB_MINUS - 3, `bestes Rating ${Math.min(...notches)}`);
  assert.ok(Math.max(...notches) > N_BBB_MINUS, `mindestens eine Hochzinsanleihe (${notches})`);
  assert.equal(new Set(b.map((x) => x.issuer)).size, b.length, 'je Emittent eine Anleihe');
  const constIssuers = new Set([...g.stocks.values()].filter((x) => x.kind === 'bond' && x.issuer && !x.matDay).map((x) => x.issuer));
  for (const s of b) {
    assert.ok(!constIssuers.has(s.issuer), `${s.symbol}: Emittent ohne zweite Anleihe`);
    assert.ok(s.last > 85 && s.last < 115, `${s.symbol} Kurs ${s.last}`);
    assert.ok(s.matDay > g.day && s.matDay - g.day <= 5 * g.cfg.daysPerYear + 1, `${s.symbol} fällig an Tag ${s.matDay}`);
    assert.match(s.name, /%-Anleihe$/);
    const i = g.assets.info(s);
    assert.equal(i.fixed, true);
    assert.ok(Math.abs(i.yield - g.mktBonds.fairYield(s)) < 0.05, `${s.symbol}: Rendite aus dem Kurs ≈ Staat + Aufschlag`);
    assert.ok(Math.abs(s.coupon - i.yield) < 1, `${s.symbol}: Kupon ${s.coupon} nahe Rendite ${i.yield}`);
    const v = g.mktBonds.view(s);
    assert.equal(v.status, 'läuft');
    assert.ok(v.spread > 0 && Number.isFinite(v.govYield));
  }
  // Hochzins zahlt mehr
  const byN = [...b].sort((x, y) => g.credit.notch(x.issuer) - g.credit.notch(y.issuer));
  assert.ok(g.mktBonds.view(byN.at(-1)).spread > g.mktBonds.view(byN[0]).spread * 3, 'Aufschlag steigt mit schlechterem Rating');
  // Marktliste: eigene Kennzeichnung (matIn) im Ticker
  const t = g.tickers?.()?.find?.((x) => x.symbol === b[0].symbol);
  if (t) assert.ok(Number.isFinite(t.matIn));
});

test('Bewertung: Barwertformel, Zug zu 100 vor der Fälligkeit, Herabstufung drückt den Kurs', () => {
  assert.ok(Math.abs(fixedDirty(5, 3, 5) - 100) < 0.01 + 5 / 4, 'Kupon = Rendite → um 100 (+ Stückzins)');
  assert.ok(fixedDirty(3, 4, 6) < 90 && fixedDirty(8, 4, 5) > 110);
  const { g } = newGame();
  const s = fixed(g).sort((a, b) => b.matDay - a.matDay)[0];   // längste Restlaufzeit
  const val = () => g.assets.value(s, g.econ.ctx());
  const v0 = val();
  const issuer = g.stocks.get(s.issuer);
  const n0 = issuer.fund.cr.n;
  const sp0 = g.credit.spread(s);
  issuer.fund.cr.n = Math.min(19, n0 + 3);
  const v1 = val(), sp1 = g.credit.spread(s);
  issuer.fund.cr.n = n0;
  const dur = g.assets.info(s).duration;
  assert.ok(sp1 > sp0, 'Aufschlag weitet sich');
  assert.ok(v0 - v1 > 0.6 * dur * (sp1 - sp0), `Herabstufung um 3 Stufen: ${v0.toFixed(2)} → ${v1.toFixed(2)} (Duration ${dur.toFixed(2)}, Aufschlag ${sp0.toFixed(2)} → ${sp1.toFixed(2)})`);
  // kurz vor der Fälligkeit liegt der Wert bei 100 + letzter Kupon, ganz unabhängig vom Rating
  const day0 = g.day;
  g.day = s.matDay - 1;
  issuer.fund.cr.n = Math.min(19, n0 + 3);
  const vEnd = val();
  issuer.fund.cr.n = n0;
  g.day = day0;
  assert.ok(Math.abs(vEnd - (100 + s.coupon / 4)) < 0.6, `kurz vor Fälligkeit ${vEnd.toFixed(2)}`);
});

test('Kupon und Rückzahlung: alle Konten (Spieler, Leerverkäufer, Battle, Fonds), Orders gelöscht, neue Emission mit Meldung', async () => {
  const { g } = newGame();
  g.cfg.mktBondReissue = 1;
  try {
    const s = fixed(g).sort((a, b) => a.matDay - b.matDay)[0];
    const sym = s.symbol, cp = s.coupon;
    const a = await player(g, 'Anna');
    const c = await player(g, 'Clara');
    a.positions[sym] = { qty: 50, avgCost: 97 };
    c.positions[sym] = { qty: -10, avgCost: 101 };
    const fund = { ...blank, id: 'f:mkt', owner: a.id, kind: 'fund', cash: 0, positions: { [sym]: { qty: 20, avgCost: 99 } } };
    const bat = { ...blank, id: 'b:mkt', owner: c.id, kind: 'battle', cash: 0, positions: { [sym]: { qty: 5, avgCost: 100 } } };
    g.battleAccounts.set(fund.id, fund); g.battleAccounts.set(bat.id, bat);
    const fills = [];
    const rec = g.recordFill.bind(g);
    g.recordFill = (f) => { fills.push(f); return rec(f); };
    const cashA = a.cash, cashC = c.cash;
    days(g, s.matDay - g.day);
    assert.ok(s.delisted, 'nach der Fälligkeit nicht mehr gehandelt');
    assert.equal(s.delisted.reason, 'matured');
    assert.ok(!a.positions[sym]?.qty && !c.positions[sym]?.qty && !fund.positions[sym]?.qty && !bat.positions[sym]?.qty, 'alle Positionen ausgebucht');
    // letzter Kupon + 100 € je Stück (Anna); Leerverkäuferin zahlt Kupon und deckt zu 100 ein
    const coupons = fills.filter((f) => f.symbol === sym && f.kind === 'coupon' && f.account === a.id).reduce((x, f) => x + f.qty * f.price, 0);
    assert.ok(coupons > 0, 'Kupon gezahlt');
    assert.ok(Math.abs(a.cash - cashA - 50 * 100 - coupons) < 0.02, `Anna: Rückzahlung (${(a.cash - cashA).toFixed(2)})`);
    assert.ok(c.cash < cashC - 10 * 100 + 1e-6, 'Clara deckt zu 100 ein (und zahlt den Kupon)');
    assert.ok(fund.cash >= 20 * 100 && bat.cash >= 5 * 100, 'Fonds und Battle-Depot zurückgezahlt');
    const mat = fills.filter((f) => f.kind === 'maturity' && f.symbol === sym);
    assert.equal(mat.length, 4);
    assert.ok(mat.every((f) => f.price === 100));
    assert.ok(Math.abs(mat.find((f) => f.account === a.id).realized - 50 * 3) < 1e-6, 'Kursgewinn bis 100 realisiert');
    assert.ok(g.mktBonds.history.some((h) => h.symbol === sym && h.kind === 'matured'));
    assert.ok(g.mktBonds.stats.matured >= 1);
    // geplante Anschlussemission: gleiches Kürzel, wieder handelbar, Meldung
    const sl = g.mktBonds.slotOf(sym);
    assert.ok(sl.pendingDay > g.day);
    days(g, sl.pendingDay - g.day);
    assert.ok(!s.delisted, 'neu begeben');
    assert.ok(s.matDay > g.day && sl.issues === 2);
    assert.ok(Math.abs(s.last - 100) < 8, `Neuemission nahe 100 (${s.last})`);
    assert.ok(g.news.some((n) => n.symbol === sym && /begibt eine neue Anleihe/.test(n.title)));
    assert.equal(g.mktBonds.view(s).issues, 2);
    void cp;
  } finally { g.cfg.mktBondReissue = 0.6; }
});

test('Ausfall: Abwicklung zur Rückzahlungsquote, Anleihe beendet; Kündigung zu 100 nach Rückzug des Emittenten', async () => {
  const { g } = newGame();
  const [s1, s2] = fixed(g);
  const a = await player(g, 'Anna');
  a.positions[s1.symbol] = { qty: 100, avgCost: 95 };
  a.positions[s2.symbol] = { qty: 30, avgCost: 102 };
  const cash0 = a.cash;
  g.credit.default(g.stocks.get(s1.issuer), 0.3, { liquidate: false });
  assert.ok(!a.positions[s1.symbol]?.qty);
  assert.ok(Math.abs(a.cash - cash0 - 100 * 30) < 0.01, 'Restwert 30 € je Stück');
  assert.equal(s1.delisted?.reason, 'default');
  assert.equal(g.mktBonds.view(s1).status, 'ausgefallen');
  assert.equal(g.mktBonds.stats.defaults, 1);
  // Emittent der zweiten Anleihe wird von der Börse genommen (Admin/Übernahme): Gläubiger kündigen → 100 €
  const cash1 = a.cash;
  g.delist.delist(g.stocks.get(s2.issuer), { reason: 'admin', why: 'Test' });
  days(g, 1);
  assert.equal(s2.delisted?.reason, 'called');
  assert.ok(!a.positions[s2.symbol]?.qty);
  assert.ok(a.cash - cash1 >= 30 * 100 - 0.01, 'Kündigung zum Nennwert');
  // freie Plätze werden mit neuen Emittenten aufgefüllt (eine fest geplante Anschlussemission nach dem Ausfall zählt mit)
  const planned = g.mktBonds.slots.filter((sl) => sl.pendingDay !== null && g.stocks.get(sl.symbol)?.delisted).length;
  assert.equal(fixed(g).length + planned, settings.game.mktBondCount);
});

test('Übernahme auf Kredit: ein Teil der neuen Schulden wird als Anleihe begeben (ohne Bilanzbuchung)', () => {
  const { g } = newGame();
  const busy = new Set([...g.stocks.values()].filter((x) => x.kind === 'bond' && x.issuer).map((x) => x.issuer));
  const bidder = [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.fund?.bs?.bank && s.fund?.cr && !busy.has(s.symbol));
  const debt0 = bidder.fund.bs.debt;
  const b = g.mktBonds.onBorrow(bidder, 4e10);
  assert.ok(b && b.matDay && b.issuer === bidder.symbol, 'neue Anleihe');
  assert.equal(b.shares * 100, 4e9, 'Volumen = 10 % der Übernahmeschulden');
  assert.equal(bidder.fund.bs.debt, debt0, 'Bilanz unverändert (keine Doppelzählung)');
  assert.ok(g.news.some((n) => n.symbol === b.symbol && /Finanzierung einer Übernahme/.test(n.title)));
  // zweite Übernahme: laufende Anleihe wird aufgestockt
  const sh = b.shares;
  assert.equal(g.mktBonds.onBorrow(bidder, 2e10), b);
  assert.ok(b.shares > sh);
  g.cfg.mktBondDebtShare = 0;
  try { assert.equal(g.mktBonds.onBorrow(bidder, 2e10), null, '0 = aus'); } finally { g.cfg.mktBondDebtShare = 0.1; }
});

test('Speichern/Laden und alter Spielstand ohne Anleihen mit Fälligkeit; Agenten-Werkzeuge', async () => {
  const { g, dir } = newGame();
  const before = fixed(g).map((s) => [s.symbol, s.matDay, s.coupon]);
  const p = await player(g, 'Anna');
  p.positions[before[0][0]] = { qty: 7, avgCost: 100 };
  g.markDirty(p);
  g.flush(true);
  g.store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  assert.deepEqual(fixed(g2).map((s) => [s.symbol, s.matDay, s.coupon]), before, 'Anleihen nach dem Neustart unverändert');
  assert.equal(g2.players.get(p.id).positions[before[0][0]].qty, 7);
  g2.flush(true);
  g2.store.close();
  // alter Spielstand: keine Plätze, keine Anleihen → werden beim Laden ergänzt
  const store = new Store(dir);
  const { meta } = store.load();
  for (const [sym] of before) delete meta.stocks[sym];
  delete meta.mktBonds;
  store.write({ meta });
  store.close();
  const g3 = new Game({ store: new Store(dir), now: () => Date.now() });
  assert.equal(fixed(g3).length, settings.game.mktBondCount, 'ergänzt');
  // MCP: Übersicht und Detail
  const list = TOOLS.find((t) => t.name === 'list_bonds').run({ game: g3, p: null }, {});
  assert.ok(list.data.bonds.length >= fixed(g3).length);
  assert.match(list.text, /fällig in \d+ Handelstag/);
  assert.match(list.text, /konstant/);
  const s = fixed(g3)[0];
  const det = TOOLS.find((t) => t.name === 'get_company').run({ game: g3, p: { id: 'x' } }, { symbol: s.symbol });
  assert.match(det.text, /Rendite \d+,\d\d %/);
  assert.match(det.text, /Risikoaufschlag \d+ Bp\./);
  assert.match(det.text, /fällig in \d+ Handelstag/);
  assert.equal(det.data.fixed, true);
  assert.ok(det.data.yield > 0 && det.data.yield < 40, `Rendite in Prozent (${det.data.yield})`);
  g3.store.close();
});
