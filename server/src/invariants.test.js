// Randomisierter Belastungstest: viele Spieler, alle Ordertypen, Leerverkauf, Stornos, Margin Calls, Leihe/Rückrufe,
// Battles, Clan-Fonds und Andienungen über viele Handelstage. Nach jedem Takt werden die Geld- und Bestandsinvarianten
// geprüft; am Ende muss ein Neustart aus SQLite exakt dieselben Salden liefern.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-inv-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
// Hauptbuch, Invarianten und Neustart-Vergleich teilen sich alle Prüf-Simulationen (test/simkit.js, Geldregeln dort)
const { rng, instrument, checkAll, accountsState } = await import('../test/simkit.js');
const checkInvariants = (g, L, where) => checkAll(g, L, where);
const snapshot = accountsState;

Object.assign(settings.game, {
  rivalsEnabled: false,   // Rivalen entscheiden mit Math.random – der Belastungstest soll reproduzierbar bleiben (eigene Tests: rivals.test.js)
  dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5,
  recallsEnabled: true, lendNotional: 200_000, seasonDays: 365, fundFeeRate: 0.02, cancelFee: 0.1,
});
settings.news.enabled = false;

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
  const L = instrument(g, { debug: !!process.env.INV_DEBUG });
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
      // Hauptbuch an das neue Spielobjekt hängen
      L.attach(g);
      watch(g);
      for (let i = 0; i < players.length; i++) players[i] = g.players.get(players[i].id);
      checkInvariants(g, L, `nach Neustart ${steps}`);
    }
  }
  if (process.env.INV_DEBUG) { console.log({ steps, day: g.day, kinds: L.kinds, errors: Object.fromEntries(errors), battles: g.bat.list.length, offers: g.corp.history.length, seen }); }
  assert.ok(L.nFills > 200, `zu wenige Ausführungen (${L.nFills})`);
  assert.ok(L.kinds.borrow > 0, 'Leihgebühren gebucht');
  // Abschluss: Speichern und Neustart liefert identische Salden
  g.flush(true);
  const before = snapshot(g);
  store.close();
  const g2 = new Game({ store: new Store(dir), now: () => clock.t });
  assert.deepEqual(snapshot(g2), before);
});
