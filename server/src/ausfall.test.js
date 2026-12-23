// Stromausfall, Fehler in Nebenmodulen und nicht endliche Zahlen (Gesamtprüfung, Code 1, 3, 4, 8)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ausfall-'));
process.env.DATA_DIR = TMP;
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { applyFill } = await import('./accounts.js');
const { OrderBook } = await import('./orderbook.js');
const { MONEY } = await import('./invchecks.js');
const { fillFault } = await import('./faults.js');
Object.assign(settings.game, { rivalsEnabled: false, firmInsideEvents: false });
settings.news.enabled = false;
const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
const realNow = Date.now;
test.before(() => { Date.now = () => clock.t; });
test.after(() => { Date.now = realNow; });
const mk = (dir = fs.mkdtempSync(path.join(TMP, 'g-'))) => Object.assign(new Game({ store: new Store(dir), isOnline: () => true, now: () => clock.t }), { dir });
const step = (g, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
/** Stromausfall: Datenbank im jetzigen Zustand kopieren und neu öffnen */
function crash(g) {
  const d = fs.mkdtempSync(path.join(TMP, 'k-'));
  for (const f of fs.readdirSync(g.dir)) if (f.startsWith('wibosim.db')) fs.copyFileSync(path.join(g.dir, f), path.join(d, f));
  return mk(d);
}
function quiet(fn) { const e = console.error, out = []; console.error = (...a) => out.push(a.join(' ')); try { fn(); } finally { console.error = e; } return out; }

test('Stromausfall gleich nach einer Einlage: Konto und Firma stehen auf demselben Stand', async () => {
  const g = mk();
  const p = await player(g, 'Gamma');
  p.xp = 3000;
  g.firm.found(p, { ...FOUND, name: 'Moorfeld Werke', sector: 'industry' });
  step(g, 3); g.flush(true); step(g);
  const before = p.cash;
  g.firm.topUp(p, { amount: 5000 });
  assert.ok(p.cash < before - 4999);
  step(g);
  const h = crash(g), q = h.byName('Gamma');
  assert.equal(q.cash, p.cash);
  assert.equal(h.firm.firmOf(q.id).holders[q.id].paid, g.firm.firmOf(p.id).holders[p.id].paid, 'die Einlage ist in der Firma angekommen');
  // ohne Geldbewegung bleibt es beim gedrosselten Speichern (SD-Karte)
  const at = g.lastMetaAt;
  g.metaDirty = true; step(g);
  assert.equal(g.lastMetaAt, at);
  g.store.close(); h.store.close();
});

test('Clan-Fonds: Einzahlung liegt mit dem Anlegerkonto in derselben Transaktion', async () => {
  const g = mk();
  const a = await player(g, 'Alpha'), b = await player(g, 'Beta');
  a.xp = b.xp = 3000;
  const c = g.clubs.create(a, { name: 'Kutterclub', tag: 'KUT' });
  const club = g.clubs.clubOf(a.id);
  assert.ok(club, JSON.stringify(c));
  club.members.push?.(b.id);
  g.clubs.openFund(a);
  g.flush(true); step(g);
  g.clubs.invest(a, 4000);
  step(g);
  const h = crash(g), acc = g.clubs.fundAcc(club), acc2 = h.battleAccounts.get(acc.id);
  assert.equal(h.byName('Alpha').cash, a.cash); assert.equal(acc2.cash, acc.cash); assert.deepEqual(acc2.units, acc.units);
  g.store.close(); h.store.close();
});

test('Fehler in Nebenmodulen: der Takt läuft weiter, speichert und zählt den Fehler', async () => {
  const g = mk();
  const p = await player(g, 'Alpha');
  const mods = ['gov', 'pol', 'agm', 'bat', 'predict', 'after', 'clubs', 'tour', 'evt', 'rivals', 'stage'];
  for (const m of mods) g[m].tick = () => { throw new Error(`Testfehler ${m}`); };
  let traded = 0;
  const ex = g.ex.tick.bind(g.ex);
  g.ex.tick = (dt) => { traded++; return ex(dt); };
  p.cash = 4711; g.markDirty(p);
  const out = quiet(() => { step(g, 3); });
  assert.equal(traded, 3);
  assert.equal(g.faults.take(), mods.length * 3); assert.equal(g.faults.take(), 0);
  assert.equal(out.length, mods.length, 'gleiche Meldung nur einmal je Minute');
  const h = crash(g);
  assert.equal(h.byName('Alpha').cash, 4711);
  g.store.close(); h.store.close();
});

test('Ungültige Buchung: wird ausgesondert und gemeldet, alles andere gespeichert', async () => {
  const g = mk();
  const p = await player(g, 'Alpha');
  g.flush(true);
  const good = { ts: clock.t, owner: p.id, account: p.id, symbol: 'NVLT', side: 'buy', qty: 3, price: 10, fee: 0, realized: 0, kind: 'trade', season: 1 };
  assert.equal(fillFault(good), null);
  g.pendingFills.push({ ...good, qty: NaN }, good, { ...good, price: undefined }, { ...good, owner: null });
  p.cash = 5000; g.markDirty(p);
  const out = quiet(() => g.flush());
  assert.equal(g.pendingFills.length, 0); assert.equal(g.faults.take(), 3); assert.match(out[0], /qty = NaN/);
  assert.deepEqual(g.store.journal(p.id, 1).map((f) => f.qty), [3]);
  // Bargeld, das keine Zahl ist, überschreibt den letzten guten Stand nicht
  p.cash = NaN; g.markDirty(p);
  quiet(() => g.flush());
  const h = crash(g);
  assert.equal(h.byName('Alpha').cash, 5000);
  p.cash = 5000; g.store.close(); h.store.close();
});

test('Kaputte Zahl in den Daten einer Firma erreicht weder fairen Wert noch Kurs, Orderbuch oder Depots', async () => {
  const g = mk();
  const p = await player(g, 'Alpha');
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) step(g);
  const s = g.stocks.get('NVLT'), corp = g.corp.adjust.bind(g.corp);
  applyFill(p, 'NVLT', 10, s.last, 0);
  g.corp.adjust = (x, v) => (x === s ? NaN : corp(x, v));
  quiet(() => { g.econ.revalue(() => {}); g.econ.refreshFv(); step(g, 30); });
  for (const k of ['fv', 'fair', 'last']) assert.ok(Number.isFinite(s[k]) && s[k] > 0, `${k} = ${s[k]}`);
  assert.ok(g.faults.take() > 0); assert.ok(Number.isFinite(g.equity(p)));
  // Buchung mit kaputter Zahl: abgelehnt, bevor sich etwas ändert
  const cash = p.cash;
  assert.throws(() => applyFill(p, 'NVLT', 1, NaN, 0), /abgelehnt/);
  assert.equal(p.cash, cash); assert.equal(p.positions.NVLT.qty, 10);
  const b = new OrderBook('X');
  b.submit({ ownerId: 'a', side: 'sell', type: 'limit', price: NaN, qty: 5 }); b.addResting({ ownerId: 'a', side: 'sell', type: 'limit', price: 5, qty: NaN });
  assert.equal(b.asks.length, 0);
  g.store.close();
});

test('Hauptbuch-Prüfung kennt Firmenanleihen', () => {
  assert.equal(MONEY.firmbond({ cash: -1006 }), -1006);
  assert.equal(MONEY.default({ cash: 40, side: 'sell', qty: 0, price: 0, fee: 0 }), 40, 'Quote im Insolvenzverfahren einer Spielerfirma');
});
