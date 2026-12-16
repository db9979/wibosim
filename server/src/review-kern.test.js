// Regressionstests der Code-Prüfung „Kern“ (Handel und Buchhaltung): Neustart-Konsistenz der Kursdaten,
// Ausführungsprüfung über mehrere Teilausführungen, Fill-or-Kill, Aufräumen der Hebelprodukte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kern-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { roundTick } = await import('./orderbook.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

/** frisches Spiel im fortlaufenden Handel */
async function world(names = ['Kernprueferin']) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kern-g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  let store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const ps = [];
  for (const name of names) ps.push((await g.register({ name, password: 'geheim123' })).player);
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  assert.equal(g.market.phase, 'continuous');
  const reopen = () => { g.flush(true); store.close(); store = new Store(dir); return new Game({ store, now: () => clock.t }); };
  return { g, ps, clock, reopen };
}

/** Buch eines Werts leeren (nur zwischen zwei Takten – die Bots quotieren im nächsten Takt neu) */
function clearBook(g, sym) {
  const s = g.stocks.get(sym);
  for (const o of [...s.book.orders.values()]) s.book.cancel(o.id);
  return s;
}

test('Neustart: Referenzkurs der Auktion, Leih-Rückruf, letzte Auktion und Vortagesflüsse bleiben erhalten', async () => {
  const { g, reopen } = await world();
  const s = g.stocks.get('RHBK');
  s.refAuction = roundTick(s.last * 0.97);
  s.lend = { recalled: 0.25 };
  s.lastAuction = { kind: 'open', price: s.refAuction, volume: 123, ts: 42 };
  s.flowPrev = { noise: 7, players: 3, day: g.day };
  g.metaDirty = true;
  const g2 = reopen();
  const s2 = g2.stocks.get('RHBK');
  assert.equal(s2.refAuction, s.refAuction, 'Referenzkurs der letzten Auktion (statischer Preiskorridor)');
  assert.equal(s2.lend.recalled, 0.25, 'ein Rückruf der Leihgeber darf nicht durch einen Neustart verschwinden');
  assert.equal(g2.ex.lendPool(s2), g.ex.lendPool(s));
  assert.deepEqual(s2.lastAuction, s.lastAuction);
  assert.deepEqual(s2.flowPrev, s.flowPrev);
});

test('Teilausführungen gegen mehrere ruhende Orders desselben Kontos: Kaufkraft wird kumuliert geprüft', async () => {
  const { g, ps: [b] } = await world(['Bieterin']);
  const s = clearBook(g, 'RHBK');
  const px = roundTick(s.last * 0.99);
  const qty = Math.floor(40_000 / px);
  g.placeOrder(b, { symbol: s.symbol, side: 'buy', type: 'limit', price: px, qty, tif: 'gtc' });
  g.placeOrder(b, { symbol: s.symbol, side: 'buy', type: 'limit', price: px, qty, tif: 'gtc' });
  assert.equal(s.book.openOrdersOf(b.id).length, 2);
  // Kaufkraft sinkt nach dem Platzieren (z. B. Verluste an anderer Stelle): nur noch für eine der beiden Orders
  g.adminAction(b, 'cash', { id: b.id, value: -50_000 });
  assert.ok(b.cash > qty * px * 1.01 && b.cash < 2 * qty * px);
  g.ex.botOrder(s, 'noise', 'sell', 2 * qty, roundTick(px * 0.99));
  assert.equal(b.positions[s.symbol]?.qty, qty, 'nur die gedeckte Order wird ausgeführt');
  assert.ok(b.cash >= -1e-6, `Konto überzogen: ${b.cash}`);
  assert.equal(s.book.openOrdersOf(b.id).length, 0, 'die nicht mehr gedeckte Order wird gestrichen');
});

test('Teilausführungen eines Leerverkaufs über mehrere ruhende Orders: Margin wird kumuliert geprüft', async () => {
  const { g, ps: [b] } = await world(['Shorterin']);
  const s = clearBook(g, 'RHBK');
  const px = roundTick(s.last * 1.01);
  const qty = Math.floor(60_000 / px);
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: px, qty, tif: 'gtc' });
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: px, qty, tif: 'gtc' });
  // Eigenkapital sinkt: 100 000 − 60 000 = 40 000 € → höchstens 80 000 € Short-Volumen (50 % Initial Margin)
  g.adminAction(b, 'cash', { id: b.id, value: -60_000 });
  g.ex.botOrder(s, 'noise', 'buy', 2 * qty, roundTick(px * 1.01));
  const m = g.margin(b);
  assert.equal(b.positions[s.symbol]?.qty, -qty, 'nur ein Leerverkauf innerhalb der Margin');
  assert.ok(m.short <= (m.equity / g.cfg.initialMargin) * 1.05 + 1e-6, `Short ${m.short} über der Margin (Eigenkapital ${m.equity})`);
});

test('Fill-or-Kill: ganz oder gar nicht, auch wenn eine ruhende Order beim Ausführen nicht mehr gedeckt ist', async () => {
  const { g, ps: [a, b, c] } = await world(['Kaeuferin', 'Gesperrt', 'Verkaeufer']);
  const s = clearBook(g, 'RHBK');
  const px = roundTick(s.last);
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: px, qty: 60, tif: 'gtc' });   // Leerverkauf
  g.placeOrder(c, { symbol: s.symbol, side: 'sell', type: 'limit', price: roundTick(px + 0.01), qty: 40, tif: 'gtc' });
  b.locked = true;   // Eigenkapital negativ: Leerverkäufe nicht mehr erlaubt
  const before = a.cash;
  const r = g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'limit', price: roundTick(px + 0.05), qty: 100, tif: 'fok' });
  assert.equal(r.filled, 0, 'Fill-or-Kill darf nicht teilweise ausgeführt werden');
  assert.equal(a.positions[s.symbol], undefined);
  assert.equal(a.cash, before);
});

test('Hebelprodukte: vom Markt genommene Turbos werden nach einigen Tagen aus dem Spielstand entfernt', async () => {
  const { g } = await world();
  const d = g.derivs;
  const u = 'GOLD';
  const s = g.stocks.get(u);
  const was = s.last;
  // Kurs springt weit weg: Turbos mit Hebel < 1,6 (und ohne Inhaber) nimmt der Emittent vom Markt
  s.last = was * 0.35;
  d.issue({ warrants: false });
  s.last = was;
  const gone = [...d.products.values()].filter((p) => p.u === u && p.status === 'delisted');
  assert.ok(gone.length > 0, 'Testvoraussetzung: Turbos vom Markt genommen');
  g.day += 5;
  d.onNewDay();
  for (const p of gone) assert.ok(!d.products.has(p.id), `Produkt ${p.id} (${p.status}) bleibt für immer im Spielstand`);
});

test('Neustart während einer Volatilitätsunterbrechung: die Auktion wird danach ordentlich ausgeglichen', async () => {
  const { g, ps: [a, b], clock, reopen } = await world(['Marktkauf', 'Limitverkauf']);
  const s = g.stocks.get('RHBK');
  const was = settings.game.volAuctionSec;
  settings.game.volAuctionSec = 5;   // kurze Unterbrechung: endet sicher noch im fortlaufenden Handel
  g.ex.startVola(s, 'Prüfung');
  settings.game.volAuctionSec = was;
  assert.equal(g.ex.status(s), 'vola');
  g.placeOrder(a, { symbol: s.symbol, side: 'buy', type: 'market', qty: 10 });
  g.placeOrder(b, { symbol: s.symbol, side: 'sell', type: 'limit', price: roundTick(s.last * 0.99), qty: 10, tif: 'gtc' });
  const g2 = reopen();
  const s2 = g2.stocks.get('RHBK');
  assert.ok(s2.volaEndsAt > 0, 'die Unterbrechung läuft nach dem Neustart weiter');
  assert.equal(g2.ex.status(s2), 'vola');
  for (let i = 0; i < 200 && g2.market.phase === 'continuous' && s2.volaEndsAt; i++) { clock.t += 1000; g2.tick(); }
  assert.equal(s2.volaEndsAt, 0);
  const left = [...s2.book.orders.values()].filter((o) => o.type === 'market');
  assert.deepEqual(left.map((o) => o.ownerId), [], 'keine Market-Order bleibt im fortlaufenden Handel im Buch liegen');
  assert.equal(g2.players.get(a.id).positions[s.symbol]?.qty, 10, 'die Market-Order wird in der Auktion ausgeführt');
});

/** kleiner Zufallsgenerator mit Startwert (Mulberry32) – feste Zufallspfade für Tests, die vom Marktgeschehen abhängen */
function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SEED_HEBEL = 20261216;
// Bots, Rauschen und Volatilitätsunterbrechungen hängen am Zufall: mit festem Startwert (und fester Wanduhr) läuft der Test
// allein immer denselben Pfad. Im Gesamtlauf der Datei bleibt ein Rest Abhängigkeit von den Tests davor (fortlaufende
// Nummern, Zustand der Module) – darum fängt der Test zusätzlich ab, dass die Schutzfrist in einer Auktion oder nach
// Handelsschluss endet (dort ruht der Handel mit Hebelprodukten zu Recht).
test('Hebelprodukte: eigener Kursschub im Basiswert bringt beim Verkauf des Scheins nichts; Emissionsvolumen ist begrenzt', async (tc) => {
  const rnd = Math.random, realNow = Date.now;
  Math.random = mulberry32(SEED_HEBEL);
  // auch die Wanduhr fest: Teile des Spiels stempeln mit Date.now (Ordern, Meldungen) – unter Last wären es andere Werte
  const wall = { t: Date.UTC(2026, 0, 5, 7, 0) };
  Date.now = () => wall.t;
  try { await hebelSchub(tc, wall); } finally { Math.random = rnd; Date.now = realNow; }
});
async function hebelSchub(tc, wall) {
  const { g, ps: [m, other], clock } = await world(['Schieber', 'Zuschauerin']);
  // Wanduhr läuft ab hier mit der Spieluhr
  Object.defineProperty(wall, 't', { get: () => clock.t });
  const d = g.derivs;
  const u = 'GRNH';
  const s = g.stocks.get(u);
  const t = [...d.products.values()].filter((x) => x.u === u && x.kind === 'long' && x.status === 'active')
    .map((x) => ({ x, q: d.quote(x) })).filter((y) => y.q.lev > 8 && y.q.lev < 40).sort((a, b) => b.q.lev - a.q.lev)[0];
  assert.ok(t, 'Testvoraussetzung: Turbo Long mit hohem Hebel');
  m.cash = 200_000;
  const qty = Math.floor(Math.min(20_000, 0.5 * d.cap(u) * t.q.ask / d.unitExposure(t.x)) / t.q.ask);
  g.placeDeriv(m, { id: t.x.id, side: 'buy', qty, ack: true });
  const bid0 = d.quote(t.x, { pid: m.id }).bid;
  // eigener Kursschub mit einer großen Kauforder
  g.placeOrder(m, { symbol: u, side: 'buy', type: 'market', qty: Math.floor(60_000 / s.last) });
  // Bots/Volatilitätsunterbrechung können den Schub im selben Takt schlucken: notfalls nachlegen
  for (let i = 0; i < 3 && !(d.quote(t.x).bid > bid0) && g.ex.status(s) === 'continuous'; i++) {
    g.placeOrder(m, { symbol: u, side: 'buy', type: 'limit', price: roundTick(s.last * 1.02), qty: Math.floor(30_000 / s.last), tif: 'day' });
  }
  // löst der Schub eine Volatilitätsunterbrechung aus, wird er erst in der Auktion danach ausgeführt
  for (let i = 0; i < 400 && g.ex.status(s) === 'vola'; i++) { clock.t += 1000; g.tick(); }
  const mine = d.quote(t.x, { pid: m.id });
  if (!(d.quote(t.x).bid > bid0)) { tc.skip(`Zufallspfad: Schub hebt den Schein nicht (Status ${g.ex.status(s)}, Kurs ${s.last})`); return; }
  assert.ok(mine.guarded && mine.bid <= bid0 + 1e-9, `nach eigenem Schub kauft der Emittent nicht über dem Kurs vor dem Schub zurück (${mine.bid} > ${bid0})`);
  assert.ok(!d.quote(t.x, { pid: other.id }).guarded, 'andere Spieler handeln zum normalen Kurs');
  const cash0 = m.cash;
  g.placeDeriv(m, { id: t.x.id, side: 'sell', qty });
  assert.ok(m.cash - cash0 <= qty * bid0 + 1e-6, 'Verkaufserlös höchstens zum Kurs vor dem Schub');
  // nach Ablauf der Schutzfrist gilt wieder der normale Kurs
  for (let i = 0; i < 4000 && d.touchRef(m.id, u); i++) { clock.t += 1000; g.tick(); }
  assert.ok(!d.quote(t.x, { pid: m.id }).guarded, 'die Schutzfrist läuft ab');
  // Der Zeitlauf endet, wo die Schutzfrist endet – je nach Zufallspfad (Größe des Schubs, Nachlegen, Abklingen) auch in einer
  // Auktion oder nach Handelsschluss. Dort ruht der Handel mit Hebelprodukten zu Recht: bis zum fortlaufenden Handel weiter.
  const untilContinuous = () => {
    for (let i = 0; i < 4000 && g.ex.status(s) !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
    assert.equal(g.ex.status(s), 'continuous', 'Testvoraussetzung: fortlaufender Handel im Basiswert');
  };
  untilContinuous();
  // Emissionsvolumen je Spieler und Basiswert
  other.cash = 50_000_000;
  const mult = settings.game.derivDepthMult;
  settings.game.derivDepthMult = 0.5;   // Grenze sicher vor dem Höchsteinsatz je Basiswert erreichen
  // nach dem Zeitlauf kann der erste Schein nah an der Knock-out-Schwelle liegen: Schein mit dem kleinsten Hebel nehmen
  const far = [...d.products.values()].filter((x) => x.u === u && x.kind === 'long' && x.status === 'active')
    .map((x) => ({ x, q: d.quote(x) })).sort((a, b) => a.q.lev - b.q.lev)[0];
  const q = far.q;
  const n = Math.ceil(1.2 * d.cap(u) / d.unitExposure(far.x, q));
  let err = null;
  for (let i = 0; i < 400 && !err; i++) {
    try { g.placeDeriv(other, { id: far.x.id, side: 'buy', qty: Math.min(n, Math.floor(20_000 / q.ask)), ack: true, key: `k${i}` }); } catch (e) { err = e; }
    // Auktion oder Handelsschluss mitten in der Kaufserie: kein Ergebnis zur Grenze – weiter im fortlaufenden Handel
    if (err && g.ex.status(s) !== 'continuous' && !/Emissionsvolumen/.test(err.message)) { err = null; untilContinuous(); }
  }
  const cap = d.cap(u), used = d.exposure(other.id, u);
  settings.game.derivDepthMult = mult;
  assert.match(err?.message ?? '', /Emissionsvolumen ausgeschöpft/);
  assert.ok(used <= cap * 1.001, 'Grenze wird eingehalten');
}

test('Kauf, der erst einen Leerverkauf eindeckt und dann long geht: läuft durch alle Preisstufen, Buch nie gekreuzt', async () => {
  const { g, ps: [a, b] } = await world(['Eindeckerin', 'Verkaeufer']);
  const s = clearBook(g, 'RHBK');
  const L = s.last;
  // a ist 1000 Stück short (Erlös im Cash) und hat Kaufkraft für gut 1000 weitere Stück
  a.positions.RHBK = { qty: -1000, avgCost: L };
  a.cash = 1000 * L + 1000 * L * 1.05 + 2000;
  b.positions.RHBK = { qty: 5000, avgCost: L };
  for (const k of [1, 1.005, 1.01, 1.015]) g.placeOrder(b, { symbol: 'RHBK', side: 'sell', type: 'limit', price: roundTick(L * k), qty: 500, tif: 'gtc' });
  const o = g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'limit', price: roundTick(L * 1.02), qty: 2000, tif: 'gtc' });
  assert.equal(a.positions.RHBK?.qty, 1000, `eingedeckt und 1000 long (Order ${o.status}, ausgeführt ${o.filled})`);
  const bb = s.book.bestBid(), ba = s.book.bestAsk();
  assert.ok(!(bb && ba && bb >= ba), `Buch gekreuzt ${bb} ≥ ${ba}`);
});

test('Saisonende: offene IPO-Zeichnungen werden verworfen, Kaufkraft frei, Zeichner benachrichtigt', async () => {
  const { g, ps: [p] } = await world(['Zeichnerin']);
  const x = g.ipo.announce({ source: 'admin' });
  g.ipo.subscribe(p, x.id, 100);
  assert.ok(g.ipo.hold(p) > 0, 'Testvoraussetzung: Zeichnung reserviert Kaufkraft');
  const sent = [];
  const notify = g.notify.bind(g);
  g.notify = (pid, n) => { sent.push({ pid, ...n }); return notify(pid, n); };
  g.endSeason();
  const y = g.ipo.pending.find((i) => i.id === x.id);
  assert.ok(y && y.status === 'signup', 'die Zeichnungsfrist läuft weiter');
  assert.deepEqual(y.orders, {}, 'Zeichnungen der alten Saison sind verworfen');
  assert.equal(g.ipo.hold(p), 0);
  assert.equal(g.freeCash(p), g.cfg.startCash, 'das neue Depot hat die volle Kaufkraft');
  assert.ok(sent.some((n) => n.pid === p.id && n.kind === 'ipo' && /verworfen/.test(n.title)), 'Zeichner wird benachrichtigt');
});

test('Gelöschter Spieler: Fondsanteile werden beim Löschen zurückgenommen, kein Fondsvermögen geht verloren', async () => {
  const { g, ps: [mgr, a, b] } = await world(['Fondsmanagerin', 'Anlegerin', 'Wegzug']);
  const admin = { id: 'admin', name: 'Admin', admin: true };
  const c = g.clubs.create(mgr, { name: 'Pruefclan', tag: 'PRF', open: true });
  g.clubs.join(a, c.id); g.clubs.join(b, c.id);
  g.clubs.openFund(mgr);
  g.clubs.invest(a, 10_000); g.clubs.invest(b, 30_000);
  const acc = g.clubs.fundAcc(c);
  // Fonds investiert fast alles: Auszahlung aus freier Liquidität nicht möglich → Anteile verfallen zugunsten der übrigen
  settings.game.fundVoteTradePct = 0;   // große Order ohne Abstimmung (siehe clanvotes.test.js)
  try { g.placeOrder(mgr, { account: 'fund', symbol: 'RHBK', side: 'buy', type: 'market', qty: Math.floor(35_000 / g.stocks.get('RHBK').last) }); } finally { settings.game.fundVoteTradePct = 20; }
  const eq0 = g.equity(acc);
  g.adminAction(admin, 'delete', { id: b.id });
  assert.ok(!(b.id in acc.units), 'Anteile des gelöschten Kontos sind sofort weg');
  assert.ok(!g.clubs.get(c.id).members.some((m) => m.id === b.id));
  assert.ok(Math.abs(g.clubs.unitsValue(a.id) - eq0) < 0.05, 'das Fondsvermögen gehört jetzt den übrigen Anlegern');
  // Auflösung zahlt das ganze Vermögen an die übrigen Anleger aus
  const cash0 = a.cash, paid0 = a.tax?.paid ?? 0;
  g.clubs.liquidate(c, 'Prüfung');
  const gross = a.cash - cash0 + (a.tax?.paid ?? 0) - paid0;   // Auszahlung vor Abgeltungsteuer auf den Gewinn
  assert.ok(Math.abs(gross - eq0) < 0.05, `Auszahlung ${gross} statt ${eq0}`);
  // einziger Anleger wird gelöscht: Fonds wird vorher aufgelöst und ausgezahlt (kein herrenloses Vermögen)
  g.clubs.invest(a, 5_000);
  g.adminAction(admin, 'delete', { id: a.id });
  assert.equal(acc.totalUnits, 0);
  assert.ok(Math.abs(acc.cash) < 0.005 && !Object.keys(acc.positions).length, 'Fonds leer');
});
