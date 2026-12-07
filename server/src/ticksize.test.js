// Kursraster nach Preis (public/js/ticksize.js): Tabelle, Rundung, Grenzen 10/50 €, Prüfung und Meldung auf Server und
// Client, Market Maker/Rivalen/Auktionen/Abendhandel/Stopps auf dem Raster, alte Cent-Orders bleiben gültig, Geld stimmt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { readFileSync } from 'node:fs';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tick-'));
const T = await import('../public/js/ticksize.js');
const { TICK_TABLE, MIN_TICK, tickOf, tickDec, roundTick, floorTick, ceilTick, onTick, stepTick, tickText, tickError, tickInput } = T;
const OB = await import('./orderbook.js');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { rng, instrument, checkAll, accountsState } = await import('../test/simkit.js');
settings.news.enabled = false;

const EPS = 1e-9;
/** unabhängige Rasterprüfung (ganzzahlig in Tausendsteln, ohne die geprüfte Funktion) */
const milli = (p) => Math.round(p * 1000);
const gridOk = (p) => {
  if (!(p > 0) || Math.abs(p * 1000 - milli(p)) > 1e-6) return false;
  const m = milli(p);
  return p < 10 ? true : p < 50 ? m % 5 === 0 : m % 10 === 0;
};

test('Tabelle: eine Quelle, aufsteigend, Grenzen 10 und 50 €, kleinste Schrittweite 0,001 €', () => {
  assert.deepEqual(TICK_TABLE.map((r) => r[1]), [0.001, 0.005, 0.01]);
  assert.equal(MIN_TICK, 0.001);
  assert.equal(OB.tickOf, tickOf, 'Orderbuch nutzt dieselbe Tabelle');
  assert.equal(OB.roundTick, roundTick);
  for (const [p, t, d] of [[0.002, 0.001, 3], [9.999, 0.001, 3], [10, 0.005, 3], [10.005, 0.005, 3], [49.995, 0.005, 3], [50, 0.01, 2], [141.37, 0.01, 2], [65000, 0.01, 2]]) {
    assert.equal(tickOf(p), t, `Schritt bei ${p}`);
    assert.equal(tickDec(p), d, `Stellen bei ${p}`);
  }
});

test('Runden: immer auf dem Raster, idempotent, höchstens ein halber Schritt daneben (auch an den Grenzen)', () => {
  const R = rng(17);
  const samples = [9.9996, 9.9994, 10.0024, 10.0026, 49.9974, 49.9976, 50.004, 50.006, 0.0004, 0.0016, 12.3456, 4.2135, 99.995];
  for (let i = 0; i < 20000; i++) samples.push(Math.exp(R() * Math.log(5000)) * (0.002 + R()));
  for (const p of samples) {
    const r = roundTick(p);
    if (r === 0) { assert.ok(p < MIN_TICK, `${p} → 0 nur unter dem kleinsten Schritt`); continue; }
    assert.ok(gridOk(r), `${p} → ${r} liegt auf dem Raster`);
    assert.ok(onTick(r), `onTick(${r})`);
    assert.equal(roundTick(r), r, 'idempotent');
    assert.ok(Math.abs(r - p) <= Math.max(tickOf(p), tickOf(r)) / 2 + EPS, `${p} → ${r} zu weit`);
    const f = floorTick(p), c = ceilTick(p);
    assert.ok(f <= p + EPS && c >= p - EPS, `${f} ≤ ${p} ≤ ${c}`);
    if (f > 0) assert.ok(gridOk(f), `floor ${f}`);
    assert.ok(gridOk(c), `ceil ${c}`);
    assert.ok(c - f <= Math.max(tickOf(f), tickOf(c)) + EPS);
  }
  // Grenzen: genau 10 bzw. 50 liegen auf beiden Rastern
  assert.equal(roundTick(9.9996), 10);
  assert.equal(roundTick(49.9976), 50);
  assert.equal(roundTick(50.004), 50);
  assert.equal(roundTick(10.0026), 10.005);
  assert.equal(roundTick(4.2135), 4.214);   // Gleitkomma: kein 4,213499999…
  assert.equal(floorTick(30.004999999), 30);
  assert.equal(ceilTick(30 + 1e-11), 30, 'Gleitkomma-Rest springt nicht eine Stufe weiter');
});

test('Schritte: nach oben/unten lückenlos über die Grenzen, Gleitkomma-sicher', () => {
  const up = [9.997];
  while (up.at(-1) < 10.02) up.push(stepTick(up.at(-1), 1));
  assert.deepEqual(up, [9.997, 9.998, 9.999, 10, 10.005, 10.01, 10.015, 10.02]);
  const up2 = [49.985];
  while (up2.at(-1) < 50.03) up2.push(stepTick(up2.at(-1), 1));
  assert.deepEqual(up2, [49.985, 49.99, 49.995, 50, 50.01, 50.02, 50.03]);
  const down = [50.02];
  while (down.at(-1) > 49.98) down.push(stepTick(down.at(-1), -1));
  assert.deepEqual(down, [50.02, 50.01, 50, 49.995, 49.99, 49.985, 49.98]);
  const down2 = [10.01];
  while (down2.at(-1) > 9.997) down2.push(stepTick(down2.at(-1), -1));
  assert.deepEqual(down2, [10.01, 10.005, 10, 9.999, 9.998, 9.997]);
  assert.equal(stepTick(0.001, -1), MIN_TICK, 'nie unter den kleinsten Kurs');
  // 10 000 Schritte: keine Drift (jeder Wert exakt wie aus Tausendsteln gerechnet)
  let p = 5;
  for (let i = 0; i < 10000; i++) { p = stepTick(p, 1); assert.ok(gridOk(p), `${p}`); }
  assert.equal(p, 35, `10 000 Schritte ab 5 €: 5000 × 0,001 bis 10 €, dann 5000 × 0,005 → 35 € (${p})`);
});

test('Alte Cent-Kurse liegen auf jedem Raster; Prüfung toleriert Gleitkomma-Reste, nicht aber Zwischenwerte', () => {
  for (let c = 1; c <= 200000; c++) assert.ok(onTick(c / 100), `${c / 100}`);
  assert.ok(onTick(0.1 + 0.2), '0,30000000000000004');
  assert.ok(onTick(30.005) && onTick(30.005000000001) && onTick(4.213));
  for (const p of [30.003, 30.0051, 50.005, 49.999, 10.001, 4.2135, 0, -1, NaN, Infinity]) assert.ok(!onTick(p), `${p} nicht erlaubt`);
});

test('Texte: Meldung nennt die Schrittweite, Eingabefeld mit passenden Stellen', () => {
  assert.equal(tickText(30), '0,005 €');
  assert.equal(tickText(7), '0,001 €');
  assert.equal(tickText(120), '0,01 €');
  assert.equal(tickError(30.003), 'Limit passt nicht zum Kursraster: Schrittweite 0,005 € (Kurse von 10 bis unter 50 €)');
  assert.match(tickError(5.0005), /Schrittweite 0,001 € \(Kurse unter 10 €\)/);
  assert.match(tickError(141.255), /Schrittweite 0,01 € \(Kurse ab 50 €\)/);
  assert.equal(tickInput(4.2), '4,200');
  assert.equal(tickInput(30.0049), '30,005');
  assert.equal(tickInput(141.256), '141,26');
});

test('Limit-Spanne im Orderticket liegt auf dem Raster und wird vom Server angenommen (±20 %)', () => {
  // dieselbe Rechnung wie limitBand in public/js/trade.js
  const band = (last) => {
    let lo = ceilTick(last * 0.8), hi = floorTick(last * 1.2);
    if (lo / last - 1 < -0.2) lo = roundTick(lo + tickOf(lo));
    if (hi / last - 1 > 0.2) hi = roundTick(hi - tickOf(hi - 1e-9));
    return { lo, hi };
  };
  const src = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(src, /let lo = ceilTick\(t\.last \* 0\.8\), hi = floorTick\(t\.last \* 1\.2\);/);
  const R = rng(5);
  for (let i = 0; i < 20000; i++) {
    const last = roundTick(0.05 + R() * 400);
    const { lo, hi } = band(last);
    assert.ok(onTick(lo) && onTick(hi), `${last}: ${lo}/${hi} auf dem Raster`);
    assert.ok(!(Math.abs(lo / last - 1) > 0.2) && !(Math.abs(hi / last - 1) > 0.2), `${last}: Spanne ${lo}–${hi} innerhalb ±20 %`);
    assert.ok(lo <= last && hi >= last);
  }
});

test('Client und Server prüfen gleich und melden die Schrittweite; Anzeige mit Raster-Stellen', () => {
  const tr = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(tr, /if \(!onTick\(o\.price\)\) throw new Error\(tickError\(o\.price\)\);/);
  assert.match(tr, /data-lim="grid"/);
  assert.match(tr, /Spread \$\{num\(ba - bb, tickDec\(bb\)\)\}/, 'Spanne im Orderbuch mit Raster-Stellen');
  assert.match(tr, /Schritt \$\{tickText\(/);
  assert.doesNotMatch(tr, /toFixed\(2\)\.replace\('\.', ','\)/, 'keine festen zwei Stellen im Ticket');
  const ex = readFileSync(new URL('./exchange.js', import.meta.url), 'utf8');
  assert.match(ex, /if \(!onTick\(price\)\) throw new Error\(tickError\(price\)\);/);
  assert.match(ex, /if \(!onTick\(lim\)\) throw new Error\(tickError\(lim\)\);/, 'Abendhandel prüft ebenso');
  const util = readFileSync(new URL('../public/js/util.js', import.meta.url), 'utf8');
  assert.match(util, /export const kurs = \(x\) => num\(x, tickDec\(x\)\);/);
  const mcp = readFileSync(new URL('./mcptools.js', import.meta.url), 'utf8');
  assert.match(mcp, /Kursraster \$\{tickText\(t\.last\)\}/);
  assert.match(mcp, /Schritte von 0,005 €/);
});

// ---------------------------------------------------------------------------------------------------- im Spiel
const newGame = async (dir) => {
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { clock, store, g };
};
const continuous = (g, clock) => { for (let i = 0; i < 3000 && !g.ex.isContinuous([...g.stocks.values()][0]); i++) { clock.t += 1000; g.tick(); } };
const band3 = (g) => {
  const by = { a: null, b: null, c: null };
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock' || s.delisted) continue;
    if (s.last < 9 && !by.a) by.a = s;
    else if (s.last > 11 && s.last < 45 && !by.b) by.b = s;
    else if (s.last > 60 && !by.c) by.c = s;
  }
  return by;
};

test('Server: Limit außerhalb des Rasters wird mit Schrittweite abgelehnt, feine Limits liegen exakt im Buch', async () => {
  const { clock, store, g } = await newGame(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tick-a-')));
  Object.assign(settings.game, { rivalsEnabled: false });
  const { player: p } = await g.register({ name: 'Raster', password: 'geheim123' });
  continuous(g, clock);
  const { a, b, c } = band3(g);
  assert.ok(a && b && c, 'je ein Wert in jeder Preisstufe');
  const below = (s, k) => roundTick(s.last * 0.95) - k * tickOf(s.last);
  // nicht auf dem Raster
  for (const [s, bad] of [[a, roundTick(a.last * 0.95) + 0.0004], [b, roundTick(b.last * 0.95) + 0.002], [c, roundTick(c.last * 0.95) + 0.005]]) {
    assert.throws(() => g.placeOrder(p, { symbol: s.symbol, side: 'buy', type: 'limit', qty: 1, price: bad }), (e) => {
      assert.equal(e.message, tickError(bad));
      assert.match(e.message, new RegExp(`Schrittweite ${tickText(bad).replace('.', '\\.')}`));
      return true;
    }, `${s.symbol} ${bad}`);
    assert.throws(() => g.placeOrder(p, { symbol: s.symbol, side: 'buy', type: 'stoplimit', qty: 1, price: bad, trigger: s.last * 1.02 }), /Kursraster/);
  }
  // auf dem feinen Raster: angenommen, exakt so im Buch
  // ein Limit, das nicht zufällig auf einem ganzen Cent liegt (sonst zeigt String() nur zwei Stellen)
  let ka = 3;
  while (Math.round(roundTick(below(a, ka)) * 1000) % 10 === 0) ka++;
  const okA = roundTick(below(a, ka)), okB = roundTick(below(b, 1));
  assert.equal(String(okA).split('.')[1]?.length ?? 0, 3, 'drei Nachkommastellen');
  const oa = g.placeOrder(p, { symbol: a.symbol, side: 'buy', type: 'limit', qty: 2, price: okA, tif: 'gtc' });
  const ob = g.placeOrder(p, { symbol: b.symbol, side: 'buy', type: 'limit', qty: 2, price: okB + 1e-12, tif: 'gtc' });
  assert.equal(a.book.orders.get(oa.id).price, okA);
  assert.equal(b.book.orders.get(ob.id).price, okB, 'Gleitkomma-Rest wird entfernt');
  // Reservierung: genau Limit × Stück (+ Gebühren) – keine Cent-Rundung, die Geld erzeugt
  const res = g.ex.reserved(p);
  assert.ok(res.cash > okA * 2 + okB * 2 && res.cash < (okA * 2 + okB * 2) * 1.01 + 50);
  // Auslöser werden aufs Raster gerundet
  const st = g.placeOrder(p, { symbol: b.symbol, side: 'buy', type: 'stop', qty: 1, trigger: b.last * 1.0123 });
  const cond = g.ex.condOrders.find((x) => x.id === st.id);
  assert.ok(onTick(cond.trigger), `Auslöser ${cond.trigger}`);
  // Ausführung zu einem feinen Kurs: Preis auf dem Raster, Gebühr = Taker-Anteil × Umsatz + Fixentgelt, Kasse exakt
  const fills = [];
  const send = g.sendTo.bind(g);
  g.sendTo = (id, m) => { if (m?.type === 'fill') fills.push(m); return send(id, m); };
  const cash0 = p.cash;
  const ask = a.book.bestAsk();
  assert.ok(ask > 0 && onTick(ask), `Brief ${ask} auf dem Raster`);
  g.placeOrder(p, { symbol: a.symbol, side: 'buy', type: 'limit', qty: 7, price: ask, tif: 'ioc' });
  assert.ok(fills.length >= 1, 'ausgeführt');
  let paid = 0;
  for (const [i, f] of fills.entries()) {
    assert.ok(onTick(f.price) && f.price <= ask + EPS, `Preis ${f.price}`);
    const want = f.qty * f.price * settings.game.feeRate + (i === 0 ? settings.game.fixedFee : 0);
    assert.ok(Math.abs(f.fee - want) < 1e-9, `Gebühr ${f.fee} statt ${want}`);
    paid += f.qty * f.price + f.fee;
  }
  assert.ok(Math.abs(cash0 - p.cash - paid) < 1e-9, `Kasse: ${cash0 - p.cash} statt ${paid}`);
  store.close();
});

test('Spiel: Bots, Market Maker, Auktionen, Abendkurs, Spieler – alle Kurse auf dem Raster, Buch nie gekreuzt, Geld und Gebühren stimmen; Neustart rundet nichts weg', { timeout: 240_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tick-g-'));
  let { clock, store, g } = await newGame(dir);
  Object.assign(settings.game, { rivalsEnabled: true, dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5 });
  const R = rng(99);
  const players = [];
  for (let i = 0; i < 6; i++) players.push((await g.register({ name: `Tick${i}`, password: 'geheim123' })).player);
  const L = instrument(g);
  const symbols = [...g.stocks.keys()].filter((k) => g.stocks.get(k).kind === 'stock');
  const off = { book: 0, tape: 0, last: 0, cand: 0, eve: 0, cond: 0 };
  const where = [];
  const look = (label) => {
    for (const s of g.stocks.values()) {
      if (s.kind !== 'stock' && s.kind !== 'etf') continue;
      for (const side of [s.book.bids, s.book.asks]) for (const o of side) if (o.type === 'limit' && !gridOk(o.price)) { off.book++; where.push(`${label} Buch ${s.symbol} ${o.price} ${o.ownerId}`); }
      for (const t of s.tape.slice(0, 20)) if (!gridOk(t.price)) { off.tape++; where.push(`${label} Umsatz ${s.symbol} ${t.price}`); }
      if (!gridOk(s.last)) { off.last++; where.push(`${label} Kurs ${s.symbol} ${s.last}`); }
      const cd = s.candles.at(-1);
      if (cd && ![cd.o, cd.h, cd.l, cd.c].every(gridOk)) { off.cand++; where.push(`${label} Kerze ${s.symbol} ${JSON.stringify(cd)}`); }
      if (g.ex.isContinuous(s)) {
        const bb = s.book.bestBid(), ba = s.book.bestAsk();
        if (bb !== null && ba !== null) assert.ok(bb < ba, `${label}: ${s.symbol} Buch gekreuzt ${bb}/${ba}`);
      } else {
        const q = g.ex.eveningQuote?.(s);
        if (q && !(gridOk(q.bid) && gridOk(q.ask) && q.bid < q.ask)) { off.eve++; where.push(`${label} Abend ${s.symbol} ${q.bid}/${q.ask}`); }
      }
    }
    for (const c of g.ex.condOrders) if ((c.trigger !== null && !gridOk(c.trigger)) || (c.limit !== null && c.limit !== undefined && !gridOk(c.limit))) { off.cond++; where.push(`${label} Bedingt ${c.symbol} ${c.trigger}/${c.limit}`); }
  };
  let rejected = 0, placed = 0;
  const startDay = g.day;
  let steps = 0;
  while (g.day < startDay + 4) {
    clock.t += 1000;
    g.tick();
    steps++;
    checkAll(g, L, `Schritt ${steps}`);
    if (steps % 5 === 0) look(`Schritt ${steps}`);
    for (let k = 0; k < 4; k++) {
      const p = players[Math.floor(R() * players.length)];
      const sym = symbols[Math.floor(R() * symbols.length)];
      const s = g.stocks.get(sym);
      const raw = s.last * (1 + (R() - 0.5) * 0.06);
      const type = ['limit', 'limit', 'limit', 'market', 'stop', 'stoplimit', 'takeprofit'][Math.floor(R() * 7)];
      const side = R() < 0.5 ? 'buy' : 'sell';
      const o = { symbol: sym, side, type, qty: 1 + Math.floor(R() * 120), tif: R() < 0.5 ? 'gtc' : 'day' };
      const exact = R() < 0.8;
      if (type === 'limit' || type === 'stoplimit') o.price = exact ? roundTick(raw) : raw;
      if (type === 'stop' || type === 'stoplimit') o.trigger = s.last * (side === 'sell' ? 0.97 : 1.03);
      if (type === 'takeprofit') o.trigger = s.last * (side === 'sell' ? 1.03 : 0.97);
      if (type === 'limit' && R() < 0.15) o.bracket = { stopTrigger: s.last * (side === 'buy' ? 0.95 : 1.05), tpTrigger: s.last * (side === 'buy' ? 1.05 : 0.95) };
      try {
        g.placeOrder(p, o); placed++;
      } catch (e) {
        if (/Kursraster/.test(e.message)) { rejected++; assert.ok(!onTick(o.price), `abgelehnt, obwohl auf dem Raster: ${o.price}`); assert.equal(e.message, tickError(o.price)); }
        else if (/is not|undefined|NaN|Cannot/.test(e.message)) throw e;
      }
    }
    if (steps % 300 === 0) {
      // Neustart: gespeicherte (auch feine) Limits bleiben unverändert
      g.flush(true);
      const before = accountsState(g);
      store.close();
      store = new Store(dir);
      g = new Game({ store, now: () => clock.t });
      assert.deepEqual(accountsState(g), before, 'Neustart verändert Orders oder Salden');
      L.attach(g);
      for (let i = 0; i < players.length; i++) players[i] = g.players.get(players[i].id);
      checkAll(g, L, `nach Neustart ${steps}`);
    }
  }
  assert.ok(placed > 400 && rejected > 50, `Orders ${placed}, abgelehnt ${rejected}`);
  assert.deepEqual(off, { book: 0, tape: 0, last: 0, cand: 0, eve: 0, cond: 0 }, where.slice(0, 8).join('\n'));
  // feines Raster ist im Spiel: günstige Werte notieren mit drei Stellen
  const cheap = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.last < 50);
  const third = cheap.flatMap((s) => s.tape.map((t) => t.price)).filter((x) => Math.abs(x * 100 - Math.round(x * 100)) > 1e-6);
  assert.ok(third.length > 20, `Umsätze zwischen den Cent-Stufen: ${third.length}`);
  store.close();
});

test('Laden: alte Orders mit Gleitkomma-Resten werden aufs Raster gelegt (idempotent), Cent-Limits bleiben', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tick-l-'));
  let { clock, store, g } = await newGame(dir);
  Object.assign(settings.game, { rivalsEnabled: false });
  const { player: p } = await g.register({ name: 'Altbestand', password: 'geheim123' });
  continuous(g, clock);
  const { b, c } = band3(g);
  const lb = roundTick(b.last * 0.9), lc = Math.round(c.last * 0.9 * 100) / 100;
  const ob = g.placeOrder(p, { symbol: b.symbol, side: 'buy', type: 'limit', qty: 3, price: lb, tif: 'gtc' });
  const oc = g.placeOrder(p, { symbol: c.symbol, side: 'buy', type: 'limit', qty: 3, price: lc, tif: 'gtc' });
  const st = g.placeOrder(p, { symbol: c.symbol, side: 'buy', type: 'stop', qty: 1, trigger: c.last * 1.05 });
  // wie aus einem alten Stand: Gleitkomma-Rest im gespeicherten Limit und Auslöser
  b.book.orders.get(ob.id).price = lb + 3e-10;
  g.ex.condOrders.find((x) => x.id === st.id).trigger += 2e-10;
  g.markDirty(p);
  g.flush(true);
  store.close();
  store = new Store(dir);
  g = new Game({ store, now: () => clock.t });
  assert.equal(g.stocks.get(b.symbol).book.orders.get(ob.id).price, lb);
  assert.equal(g.stocks.get(c.symbol).book.orders.get(oc.id).price, lc, 'Cent-Limit unverändert');
  assert.ok(onTick(g.ex.condOrders.find((x) => x.id === st.id).trigger));
  const snap = accountsState(g);
  g.flush(true);
  store.close();
  store = new Store(dir);
  g = new Game({ store, now: () => clock.t });
  assert.deepEqual(accountsState(g), snap, 'zweites Laden ändert nichts mehr');
  store.close();
});
