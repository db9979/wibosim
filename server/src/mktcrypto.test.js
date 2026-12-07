// Krypto-Grenze (Team Märkte, cryptocap.js): Prüfung beim Kauf mit verständlicher Meldung, offene Kauforders zählen mit,
// erneute Prüfung bei der Ausführung, kein Zwangsverkauf, Battle-Depots/Clan-Fonds, Einstellung 0 = aus, Depotansicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mktc-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { cryptoRoom, cryptoMaxQty, cryptoFillOk, cryptoCap } = await import('./cryptocap.js');
const { TOOLS } = await import('./mcptools.js');
Object.assign(settings.game, { taxEnabled: false, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mktc-g-'))), now: () => clock.t });
  return { g, clock };
}
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const toContinuous = ({ g, clock }) => { for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); } assert.equal(g.market.phase, 'continuous'); };

test('Einstellung: Standard 25 %, 0 schaltet die Grenze ab', () => {
  assert.equal(settings.game.mktCryptoMaxPct, 25);
  assert.equal(cryptoCap({ mktCryptoMaxPct: 25 }), 0.25);
  assert.equal(cryptoCap({ mktCryptoMaxPct: 0 }), 0);
  assert.equal(cryptoCap({}), 0.25);
});

test('Kauf über der Grenze: abgelehnt mit erlaubter Stückzahl; bis zur Grenze möglich; Depotansicht und MCP zeigen den Spielraum', async () => {
  const { g } = setup();
  const a = await player(g, 'Anna');
  const s = g.stocks.get('WIBC');
  const px = s.last;
  const max = cryptoMaxQty(g, a, s, px);
  assert.ok(max > 10 && max * px <= 0.25 * g.equity(a) + 1e-6, `Höchstmenge ${max}`);
  let err = null;
  try { g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'limit', price: px, qty: max + 5 }); } catch (e) { err = e; }
  assert.ok(err, 'Order über der Grenze abgelehnt');
  assert.match(err.message, /Krypto-Grenze: Höchstens 25 % deines Depotwerts/);
  assert.match(err.message, new RegExp(`Erlaubt sind noch bis ${max} Stück WIBC`));
  // Kauforder genau bis zur Grenze (ruhend unter dem Kurs, damit sie offen bleibt) wird angenommen …
  const lim = Math.round(px * 0.85 * 100) / 100;
  const m2 = cryptoMaxQty(g, a, s, lim);
  const o = g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'limit', price: lim, qty: m2 });
  assert.ok(o?.id ?? o, 'Order bis zur Grenze angenommen');
  // … und zählt mit: weitere Käufe sind gesperrt
  const r = cryptoRoom(g, a);
  assert.ok(r.pending > 0 && r.room < lim, `offene Kauforders zählen (${r.pending}, Rest ${r.room})`);
  assert.throws(() => g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'limit', price: lim, qty: 2 }), /Krypto-Grenze/);
  // Andere Anlageklassen sind nicht betroffen
  g.placeOrder(a, { symbol: 'GOLD', side: 'buy', type: 'limit', price: Math.round(g.stocks.get('GOLD').last * 0.85 * 100) / 100, qty: 10 });
  const pf = g.portfolio(a);
  assert.equal(pf.crypto.on, true);
  assert.equal(pf.crypto.pct, 25);
  assert.ok(pf.crypto.pending > 0);
  const tool = TOOLS.find((t) => t.name === 'get_portfolio');
  const res = tool.run({ game: g, p: a }, {});
  assert.match(res.text, /Krypto-Grenze: höchstens 25 %/);
  assert.equal(res.data.crypto.maxPct, 25);
});

test('Ausführung: ruhende Kauforder, die die Grenze inzwischen überschreiten würde, wird gestrichen (mit Hinweis)', async () => {
  const ctx = setup(), { g } = ctx;
  toContinuous(ctx);
  const a = await player(g, 'Anna');
  const b = await player(g, 'Bernd');
  const s = g.stocks.get('WIBC');
  // Market Maker aus dem Buch: sonst hängt es vom Zufallskurs ab, ob Annas Gebot gleich gegen sie läuft oder das Buch sich kreuzt
  s.book.removeWhere((x) => String(x.ownerId).startsWith('bot:'), 'cancelled');
  s.volaEndsAt = 0; s.refAuction = s.last;   // eine zufällig laufende Volatilitätsunterbrechung würde jede Ausführung verhindern
  const lim = Math.round(s.last * 0.985 * 100) / 100;   // im Preiskorridor
  const qty = Math.floor(cryptoMaxQty(g, a, s, lim) * 0.9);
  const o = g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'limit', price: lim, qty });
  const oid = o.id ?? o.order?.id;
  // Depotwert sinkt deutlich (z. B. Verluste anderswo) – Geld reicht noch für die Order, die Grenze aber nicht
  a.cash = Math.max(qty * lim * 1.5, 0.5 * a.cash);
  assert.ok(!cryptoFillOk(g, a, s, qty, lim));
  b.positions.WIBC = { qty: qty + 10, avgCost: lim };
  const notes = [];
  const notify = g.notify.bind(g);
  g.notify = (pid, n) => { notes.push({ pid, ...n }); return notify(pid, n); };
  s.book.removeWhere((x) => String(x.ownerId).startsWith('bot:') && x.side === 'buy', 'cancelled');   // Annas Order ist das beste Gebot
  try { g.placeOrder(b, { symbol: 'WIBC', side: 'sell', type: 'limit', price: lim, qty }); } catch { /* Verkauf darf scheitern, wenn kein Käufer da ist */ }
  assert.ok(!(a.positions.WIBC?.qty > 0), 'nichts gekauft');
  assert.ok(!s.book.openOrdersOf(a.id).some((x) => x.id === oid), 'ruhende Kauforder gestrichen');
  assert.ok(notes.some((n) => n.pid === a.id && /gestrichen/.test(n.title) && /Krypto-Grenze/.test(n.text)), 'Hinweis an Anna');
});

test('Kein Zwangsverkauf: steigt Krypto über die Grenze, bleibt der Bestand; Verkaufen geht, Nachkaufen nicht', async () => {
  const { g } = setup();
  const a = await player(g, 'Anna');
  const s = g.stocks.get('WIBC');
  a.positions.WIBC = { qty: Math.ceil((0.4 * a.cash) / s.last), avgCost: s.last };
  a.cash *= 0.6;
  const q0 = a.positions.WIBC.qty;
  for (let i = 0; i < 3; i++) { g.day++; g.assets.newDay(); }
  assert.equal(a.positions.WIBC.qty, q0, 'Bestand unverändert');
  assert.equal(cryptoMaxQty(g, a, s, s.last), 0);
  assert.throws(() => g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'limit', price: s.last, qty: 1 }), /Weitere Käufe sind erst möglich/);
  assert.doesNotThrow(() => g.placeOrder(a, { symbol: 'WIBC', side: 'sell', type: 'limit', price: Math.round(s.last * 1.15 * 100) / 100, qty: 1 }));
});

test('Battle-Depot und Clan-Fonds: Grenze bezieht sich auf das jeweilige Konto; 0 % = aus', async () => {
  const { g } = setup();
  const a = await player(g, 'Anna');
  const s = g.stocks.get('WIBC');
  const fund = { id: 'f:mkt', owner: a.id, kind: 'fund', cash: 20_000, positions: {}, realized: 0, fees: 0, trades: 0, recalls: [], borrowAccrued: 0, derivs: {}, rules: { noShort: true } };
  g.battleAccounts.set(fund.id, fund);
  g.clubs.managedFund = () => fund;
  const max = cryptoMaxQty(g, fund, s, s.last);
  assert.ok(max * s.last <= 0.25 * 20_000 + 1e-6 && max >= 1, `Fonds: höchstens ${max} Stück`);
  assert.throws(() => g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'limit', price: s.last, qty: max + 3, account: 'fund' }), /Krypto-Grenze/);
  // Grenze aus
  g.cfg.mktCryptoMaxPct = 0;
  try {
    assert.equal(cryptoRoom(g, fund).on, false);
    assert.equal(g.portfolio(a).crypto.on, false);
    assert.doesNotThrow(() => g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'limit', price: Math.round(s.last * 0.85 * 100) / 100, qty: max + 3, account: 'fund' }));
  } finally { g.cfg.mktCryptoMaxPct = 25; }
});

test('Rivalen halten die Grenze ein', async () => {
  const { g, clock } = setup();
  await g.rivals.ensure();
  const riv = g.rivals.all()[0];
  assert.ok(riv, 'Rivale vorhanden');
  const s = g.stocks.get('WIBC');
  const max = cryptoMaxQty(g, riv, s, s.last);
  assert.throws(() => g.ex.place(riv, { symbol: 'WIBC', side: 'buy', type: 'limit', price: s.last, qty: max + 1 }), /Krypto-Grenze/);
  for (let i = 0; i < 30; i++) { clock.t += 1000; g.tick(); }
  const held = (riv.positions.WIBC?.qty ?? 0) * s.last;
  assert.ok(held <= 0.25 * g.equity(riv) * 1.03 + 1, `Rivale hält ${held.toFixed(0)} € in Krypto`);
});
