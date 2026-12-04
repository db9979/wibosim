// Randomisierter Belastungstest: viele Spieler, alle Ordertypen, Leerverkauf, Stornos, Margin Calls, Leihe/Rückrufe,
// Battles, Clan-Fonds und Andienungen über viele Handelstage. Nach jedem Takt werden die Geld- und Bestandsinvarianten
// geprüft; am Ende muss ein Neustart aus SQLite exakt dieselben Salden liefern.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-inv-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { isBot } = await import('./exchange.js');

Object.assign(settings.game, {
  rivalsEnabled: false,   // Rivalen entscheiden mit Math.random – der Belastungstest soll reproduzierbar bleiben (eigene Tests: rivals.test.js)
  dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5,
  recallsEnabled: true, lendNotional: 200_000, seasonDays: 365, fundFeeRate: 0.02, cancelFee: 0.1,
});
settings.news.enabled = false;

// reproduzierbarer Zufall für die Spieleraktionen (die Engine selbst nutzt Math.random)
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const POS_KINDS = new Set(['trade', 'auction', 'tender', 'fundclose']);
const FEE_KINDS = new Set(['trade', 'auction', 'cancel', 'borrow', 'fundfee']);

/** Beobachter: zählt jede Buchung mit und führt ein unabhängiges Hauptbuch */
function instrument(g) {
  const L = {
    pos: new Map(),       // accId -> {sym: qty} aus den Fills
    fees: new Map(),      // accId -> Summe Gebühren aus den Fills
    botNet: {},           // sym -> Nettobestand der Bots (aus den Trades des Orderbuchs)
    sink: {},             // sym -> Stück, die das System verlassen haben (Andienung, Fondsauflösung, gelöschte Konten)
    money: 0,             // erwartete Summe aller Kontostände
    fills: [],
    trades: [],
  };
  const pos = (id) => { if (!L.pos.has(id)) L.pos.set(id, {}); return L.pos.get(id); };
  const orig = g.recordFill.bind(g);
  g.recordFill = (f) => {
    L.fills.push(f);
    const sgn = f.side === 'buy' ? 1 : f.side === 'sell' ? -1 : 0;
    if (POS_KINDS.has(f.kind)) {
      const p = pos(f.account);
      p[f.symbol] = (p[f.symbol] ?? 0) + sgn * f.qty;
      if (f.kind === 'tender' || f.kind === 'fundclose') L.sink[f.symbol] = (L.sink[f.symbol] ?? 0) - sgn * f.qty;
    }
    if (FEE_KINDS.has(f.kind) && (f.side === 'buy' || f.side === 'sell' || f.side === 'fee')) L.fees.set(f.account, (L.fees.get(f.account) ?? 0) + f.fee);
    // Geldfluss in/aus dem System (Überträge zwischen Konten – Fondsein-/auszahlung, Verwaltungsgebühr – sind neutral)
    if (f.kind === 'trade' || f.kind === 'auction') L.money += -sgn * f.qty * f.price - f.fee;
    else if (f.kind === 'tender' || f.kind === 'fundclose') L.money += -sgn * f.qty * f.price;
    else if (f.kind === 'dividend' || f.kind === 'coupon') L.money += f.realized;
    else if (['cancel', 'borrow', 'fine', 'party', 'lobby'].includes(f.kind)) L.money -= f.fee;
    else if (f.kind === 'tax') L.money += f.realized;   // Abgeltungsteuer: Einbehalt (realized < 0) bzw. Erstattung
    return orig(f);
  };
  // Bot-Seite jeder Ausführung direkt am Orderbuch mitzählen
  for (const s of g.stocks.values()) {
    const book = s.book;
    const tally = (r) => { for (const t of r.trades) { if (process.env.INV_DEBUG && (!isBot(t.buyerId) || !isBot(t.sellerId))) L.trades.push({ ...t, bo: null, so: null, n: L.fills.length }); if (isBot(t.buyerId)) L.botNet[s.symbol] = (L.botNet[s.symbol] ?? 0) + t.qty; if (isBot(t.sellerId)) L.botNet[s.symbol] = (L.botNet[s.symbol] ?? 0) - t.qty; } return r; };
    const sub = book.submit.bind(book), unc = book.uncross.bind(book);
    book.submit = (...a) => tally(sub(...a));
    book.uncross = (...a) => tally(unc(...a));
  }
  // gelöschte Konten (Battle-Ende, Clan-Auflösung): Restbestände verlassen das System, Geld ebenso
  const del = g.battleAccounts.delete.bind(g.battleAccounts);
  g.battleAccounts.delete = (id) => {
    const acc = g.battleAccounts.get(id);
    if (acc) {
      for (const [sym, p] of Object.entries(acc.positions)) L.sink[sym] = (L.sink[sym] ?? 0) + p.qty;
      L.money -= acc.cash;
      L.pos.delete(id);
    }
    return del(id);
  };
  const set = g.battleAccounts.set.bind(g.battleAccounts);
  g.battleAccounts.set = (id, acc) => { if (!g.battleAccounts.has(id)) L.money += acc.cash; return set(id, acc); };
  L.money = g.allAccounts().reduce((a, x) => a + x.cash, 0);
  return L;
}

const fin = (x, what) => assert.ok(Number.isFinite(x), `${what} ist nicht endlich: ${x}`);

function checkInvariants(g, L, where) {
  const accs = g.allAccounts();
  // 1) keine NaN/Infinity, ganzzahlige Bestände, keine Shorts in Long-only-Konten
  let money = 0;
  for (const a of accs) {
    fin(a.cash, `${where}: Cash ${a.id}`); fin(a.fees ?? 0, `${where}: Gebühren ${a.id}`); fin(a.realized ?? 0, `${where}: realisiert ${a.id}`);
    fin(a.borrowAccrued ?? 0, `${where}: Leihgebühr ${a.id}`);
    money += a.cash;
    for (const [sym, p] of Object.entries(a.positions)) {
      assert.ok(Number.isInteger(p.qty) && p.qty !== 0, `${where}: Bestand ${a.id} ${sym} = ${p.qty}`);
      fin(p.avgCost, `${where}: Einstand ${a.id} ${sym}`);
      if (a.rules?.noShort) assert.ok(p.qty > 0, `${where}: Short im Long-only-Konto ${a.id} ${sym} ${p.qty}`);
      assert.ok(g.stocks.has(sym), `${where}: unbekanntes Symbol ${sym}`);
    }
    if (a.kind === 'fund') {
      fin(a.totalUnits, `${where}: Fondsanteile`);
      const sum = Object.values(a.units).reduce((x, u) => x + u, 0);
      assert.ok(Math.abs(sum - a.totalUnits) < 1e-3, `${where}: Anteile ${sum} ≠ ${a.totalUnits}`);
      for (const u of Object.values(a.units)) assert.ok(u > 0 && Number.isFinite(u), `${where}: Anteil ${u}`);
    }
    // 2) Bestand je Konto = Summe der gebuchten Fills
    const led = L.pos.get(a.id) ?? {};
    for (const sym of new Set([...Object.keys(led), ...Object.keys(a.positions)])) {
      assert.equal(a.positions[sym]?.qty ?? 0, led[sym] ?? 0, `${where}: Bestand ${a.id} ${sym} passt nicht zu den Fills`);
    }
    // 3) Gebühren = Summe der gebuchten Gebühren
    const fees = L.fees.get(a.id) ?? 0;
    assert.ok(Math.abs((a.fees ?? 0) - fees) < 1e-6, `${where}: Gebühren ${a.id} ${a.fees} ≠ ${fees}`);
  }
  // 4) Geld: Summe aller Konten = Startgeld + Zu-/Abflüsse aus Trades mit Bots, Gebühren, Dividenden …
  assert.ok(Math.abs(money - L.money) < 1e-4 * Math.max(1, Math.abs(L.money)) + 0.01, `${where}: Geldmenge ${money} ≠ ${L.money}`);
  // 5) Stückzahlen je Instrument: Spieler + Bots + abgeflossen = 0
  for (const s of g.stocks.values()) {
    let held = 0;
    for (const a of accs) held += a.positions[s.symbol]?.qty ?? 0;
    if (process.env.INV_DEBUG && held + (L.botNet[s.symbol] ?? 0) + (L.sink[s.symbol] ?? 0) !== 0) {
      console.log('TRADES', where, held, L.botNet[s.symbol], L.sink[s.symbol]); for (const t of L.trades.filter((t) => t.symbol === s.symbol).slice(-12)) console.log('T', t.id, t.buyerId, t.sellerId, t.qty, t.price, t.auction, 'n', t.n);
      for (const f of L.fills.filter((f) => f.symbol === s.symbol).slice(-12)) console.log('F', f.account, f.side, f.qty, f.price, f.kind); for (const [sym, p] of Object.entries({})) void sym;
    }
    assert.equal(held + (L.botNet[s.symbol] ?? 0) + (L.sink[s.symbol] ?? 0), 0, `${where}: Stückzahl ${s.symbol} nicht erhalten`);
  }
  // 6) Orderbuch: Indizes konsistent, sortiert, keine Waisen
  for (const s of g.stocks.values()) {
    const b = s.book;
    const listed = [...b.bids, ...b.asks];
    assert.equal(listed.length, b.orders.size, `${where}: ${s.symbol} Buch/Index`);
    let owned = 0;
    for (const set of b.byOwner.values()) owned += set.size;
    assert.equal(owned, b.orders.size, `${where}: ${s.symbol} Besitzerindex`);
    for (const o of listed) {
      assert.equal(b.orders.get(o.id), o, `${where}: Order ${o.id} fehlt im Index`);
      assert.ok(['open', 'partial'].includes(o.status), `${where}: Order ${o.id} im Buch mit Status ${o.status}`);
      assert.ok(o.filled < o.qty, `${where}: ausgeführte Order ${o.id} im Buch`);
      if (!isBot(o.ownerId)) assert.ok(g.account(o.ownerId), `${where}: Order ${o.id} ohne Konto`);
    }
    for (let i = 1; i < b.bids.length; i++) if (b.bids[i].type === 'limit' && b.bids[i - 1].type === 'limit') assert.ok(b.bids[i - 1].price >= b.bids[i].price, `${where}: Bids unsortiert`);
    for (let i = 1; i < b.asks.length; i++) if (b.asks[i].type === 'limit' && b.asks[i - 1].type === 'limit') assert.ok(b.asks[i - 1].price <= b.asks[i].price, `${where}: Asks unsortiert`);
    if (g.ex.isContinuous(s)) {
      const bb = b.bestBid(), ba = b.bestAsk();
      if (bb && ba) assert.ok(bb < ba, `${where}: ${s.symbol} Buch gekreuzt ${bb} ≥ ${ba}`);
    }
    fin(s.last, `${where}: Kurs ${s.symbol}`);
    assert.ok(s.last > 0, `${where}: Kurs ${s.symbol} ≤ 0`);
  }
  for (const c of g.ex.condOrders) assert.ok(g.account(c.accountId), `${where}: bedingte Order ${c.id} ohne Konto`);
}

function snapshot(g) {
  const accs = {};
  for (const a of g.allAccounts()) {
    accs[a.id] = {
      cash: a.cash, fees: a.fees, realized: a.realized, locked: !!a.locked, units: a.units ?? null, totalUnits: a.totalUnits ?? null,
      positions: Object.fromEntries(Object.entries(a.positions).map(([k, p]) => [k, { qty: p.qty, avgCost: p.avgCost }])),
      orders: g.ex.ordersOf(a.id).map((o) => `${o.kind}:${o.id}:${o.symbol}:${o.side}:${o.qty}:${o.filled ?? ''}:${o.price ?? o.trigger ?? ''}`).sort(),
    };
  }
  return accs;
}

test('Belastungstest: Geld, Bestände, Gebühren und Orderbuch bleiben über viele Handelstage konsistent', { timeout: 240_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-inv-g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  let store = new Store(dir);
  let g = new Game({ store, now: () => clock.t });
  const R = rng(4711);
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const N = 14;
  const players = [];
  for (let i = 0; i < N; i++) players.push((await g.register({ name: `Spieler${i}`, password: 'geheim123' })).player);
  let L = instrument(g);
  const seen = {};
  const watch = (gg) => { const log = gg.log.bind(gg); gg.log = (kind, text, extra) => { seen[kind] = (seen[kind] ?? 0) + 1; return log(kind, text, extra); }; };
  watch(g);
  const symbols = [...g.stocks.keys()];

  // Clan mit Fonds (Gründer = Spieler0), drei Mitglieder
  const club = g.clubs.create(players[0], { name: 'Stressclan', tag: 'STR', open: true });
  for (const p of players.slice(1, 4)) g.clubs.join(p, club.id);
  g.clubs.openFund(players[0]);

  const errors = new Map();
  const tryDo = (label, fn) => { try { return fn(); } catch (e) { { const key = `${label}: ${String(e?.message).replace(/[\d.,]+/g, '#').slice(0, 50)}`; errors.set(key, (errors.get(key) ?? 0) + 1); } if (!(e instanceof Error) || /is not|undefined|null|NaN|Cannot/.test(e.message)) throw e; return null; } };

  const randomOrder = (p) => {
    const sym = pick(symbols);
    const s = g.stocks.get(sym);
    const side = R() < 0.5 ? 'buy' : 'sell';
    const type = pick(['limit', 'limit', 'limit', 'market', 'market', 'stop', 'stoplimit', 'takeprofit', 'trailing']);
    const qty = pick([1, 3, 10, 50, 200, 1000, 5000, Math.floor(R() * 400) + 1]);
    const px = Math.round(s.last * (1 + (R() - 0.5) * 0.08) * 100) / 100;
    const o = { symbol: sym, side, type, qty, tif: pick(['day', 'day', 'gtc', 'ioc', 'fok', 'gtd']) };
    if (o.tif === 'gtd') o.expireAt = clock.t + 3 * 86_400_000;
    if (type === 'limit' || type === 'stoplimit') o.price = px;
    if (type === 'stop' || type === 'stoplimit') o.trigger = Math.round(s.last * (side === 'sell' ? 0.97 : 1.03) * 100) / 100;
    if (type === 'takeprofit') o.trigger = Math.round(s.last * (side === 'sell' ? 1.03 : 0.97) * 100) / 100;
    if (type === 'trailing') o.trailPct = pick([1, 2, 5]);
    if (type === 'limit' && R() < 0.15 && qty > 5) o.peak = Math.max(1, Math.floor(qty / 4));
    if ((type === 'limit' || type === 'market') && R() < 0.15) o.bracket = { stopTrigger: Math.round(s.last * (side === 'buy' ? 0.95 : 1.05) * 100) / 100, tpTrigger: Math.round(s.last * (side === 'buy' ? 1.05 : 0.95) * 100) / 100 };
    if (type === 'stop' && R() < 0.3) o.oco = { trigger: Math.round(s.last * (side === 'sell' ? 1.04 : 0.96) * 100) / 100 };
    const r = R();
    o.account = r < 0.15 ? 'battle' : r < 0.22 && p === players[0] ? 'fund' : 'main';
    return o;
  };

  const DAYS = 25;
  const startDay = g.day;
  let steps = 0;
  while (g.day < startDay + DAYS) {
    clock.t += 1000;
    g.tick();
    steps++;
    checkInvariants(g, L, `Schritt ${steps} (Tag ${g.day}, ${g.market.phase})`);

    // zufällige Spieleraktionen
    for (let k = 0; k < 8; k++) {
      const p = pick(players);
      const a = R();
      if (a < 0.55) {
        const o = randomOrder(p);
        const res = tryDo('order', () => g.placeOrder(p, o));
        if (res && ['filled', 'cancelled', 'partial-cancelled'].includes(res.status)) {
          for (const s of g.stocks.values()) assert.ok(!s.book.orders.has(res.id) || s.symbol !== res.symbol, `erledigte Order ${res.id} ruht noch im Buch`);
        }
      } else if (a < 0.7) {
        const accs = [p, ...g.allAccounts().filter((x) => x.owner === p.id)];
        const ids = accs.flatMap((acc) => g.ex.ordersOf(acc.id).map((o) => o.id));
        if (ids.length) {
          const id = pick(ids);
          const c = tryDo('cancel', () => g.cancelOrder(p, id));
          if (c && typeof c.id === 'number') for (const s of g.stocks.values()) assert.ok(!s.book.orders.has(c.id), `stornierte Order ${c.id} ruht noch im Buch`);
          if (c && typeof c.id === 'string') assert.ok(!g.ex.condOrders.some((x) => x.id === c.id), `stornierte bedingte Order ${c.id} noch aktiv`);
        }
      } else if (a < 0.74) {
        const which = pick(['main', 'battle', 'fund']);
        const acc = tryDo('cancelAll', () => g.resolveAccount(p, which));
        if (acc) {
          g.ex.cancelAll(acc.id);
          assert.equal(g.ex.ordersOf(acc.id).length, 0, 'nach „alle stornieren“ keine Orders mehr');
        }
      } else if (a < 0.78) {
        tryDo('battle', () => g.bat.queueJoin(p, pick(['classic', 'arena', 'longonly', 'picks']), 5, true));
      } else if (a < 0.84) {
        if (g.clubs.clubOf(p.id)?.id === club.id) tryDo('invest', () => g.clubs.invest(p, pick([100, 500, 2500, 20_000])));
      } else if (a < 0.9) {
        if (g.clubs.fundAcc(club)?.units[p.id]) tryDo('redeem', () => g.clubs.redeem(p, club.id, R() < 0.3 ? 'all' : Math.round(R() * 30 * 1e4) / 1e4));
      } else if (a < 0.95) {
        const o = g.corp.offers[0];
        if (o) tryDo('tender', () => g.corp.tender(p, o.target, Math.floor(R() * Math.max(1, p.positions[o.target]?.qty ?? 0) + (R() < 0.2 ? 1 : 0))));
      }
    }
    // Ereignisse: Battles beenden, Übernahmen, Kapitalmaßnahmen, Kursschocks (→ Margin Calls), Rückrufe
    if (steps % 37 === 0) for (const bt of g.bat.list) if (bt.status === 'running' && R() < 0.5) bt.endsAt = 0;
    if (steps % 90 === 0 && !g.corp.offers.length) tryDo('takeover', () => g.corp.takeover());
    if (steps % 120 === 0) { const s = g.stocks.get(pick(symbols.slice(0, 10))); if (s.kind === 'stock') (R() < 0.5 ? g.corp.capitalIncrease(s) : g.corp.buyback(s)); }
    if (steps % 45 === 0) { const s = g.stocks.get(pick(symbols)); s.fair *= R() < 0.5 ? 1.15 : 0.87; }
    if (steps % 200 === 0) for (const s of g.stocks.values()) s.lend.recalled = 0.5;

    // Neustart mitten im Spiel: gespeicherter Stand = Stand im Speicher
    if (steps % 400 === 0) {
      g.flush(true);
      const before = snapshot(g);
      store.close();
      store = new Store(dir);
      g = new Game({ store, now: () => clock.t });
      assert.deepEqual(snapshot(g), before, 'Neustart verändert Salden, Bestände oder Orders');
      // Hauptbuch auf das neue Spielobjekt übertragen
      const old = L;
      L = instrument(g);
      Object.assign(L, { pos: old.pos, fees: old.fees, botNet: old.botNet, sink: old.sink, money: old.money });
      watch(g);
      for (let i = 0; i < players.length; i++) players[i] = g.players.get(players[i].id);
      checkInvariants(g, L, `nach Neustart ${steps}`);
    }
  }
  if (process.env.INV_DEBUG) { const k = {}; for (const f of L.fills) k[f.kind] = (k[f.kind] ?? 0) + 1; console.log({ steps, day: g.day, kinds: k, errors: Object.fromEntries(errors), battles: g.bat.list.length, offers: g.corp.history.length, seen }); }
  assert.ok(L.fills.length > 200, `zu wenige Ausführungen (${L.fills.length})`);
  assert.ok(L.fills.some((f) => f.kind === 'borrow'), 'Leihgebühren gebucht');
  // Abschluss: Speichern und Neustart liefert identische Salden
  g.flush(true);
  const before = snapshot(g);
  store.close();
  const g2 = new Game({ store: new Store(dir), now: () => clock.t });
  assert.deepEqual(snapshot(g2), before);
});
