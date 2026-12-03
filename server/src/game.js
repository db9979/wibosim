import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { OrderBook, roundTick, TICK } from './orderbook.js';
import { COMPANIES, SECTORS, BILLS, createMacro, centralBankDecision, stepMacro } from './world.js';
import { settings } from './settings.js';
import { ACHIEVEMENTS, checkAchievements } from './achievements.js';
import { notify } from './mailer.js';

// Live-Konfiguration (änderbar im Admin-Menü)
export const CONFIG = settings.game;
const MAX_CANDLES = 500;
const DAY = 86_400_000;

const hashPw = (pw, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
const checkPw = (pw, stored) => {
  const [salt, h] = String(stored).split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex'); const b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
};
const eloExpected = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));

const isBot = (id) => id.startsWith('bot:');
const rnd = (a, b) => a + Math.random() * (b - a);
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

export class Game {
  constructor({ broadcast, sendTo, state } = {}) {
    this.broadcast = broadcast ?? (() => {});
    this.sendTo = sendTo ?? (() => {});
    this.macro = state?.macro ?? createMacro();
    this.players = new Map(Object.entries(state?.players ?? {}));
    this.events = state?.events ?? [];
    this.news = state?.news ?? [];
    this.day = state?.day ?? 1;
    this.dayStartedAt = Date.now();
    this.stocks = new Map();
    for (const c of COMPANIES) {
      const saved = state?.stocks?.[c.symbol];
      const price = saved?.last ?? c.price;
      this.stocks.set(c.symbol, {
        ...c,
        fair: saved?.fair ?? price,
        last: price,
        prevClose: saved?.prevClose ?? price,
        open: price, high: price, low: price,
        volume: 0,
        candles: saved?.candles ?? [],
        book: new OrderBook(c.symbol),
        tape: [],
      });
    }
    this.season = state?.season ?? { n: 1, startedAt: Date.now(), endsAt: Date.now() + CONFIG.seasonDays * DAY };
    this.hallOfFame = state?.hallOfFame ?? [];
    this.battles = state?.battles ?? [];   // abgeschlossene + laufende Duelle
    this.invites = new Map();               // inviteId -> {from,to,durationMin,ts}
    this.parliament = null;
    this.pendingTrades = [];
    this.newBillRound();
  }

  // ---------------------------------------------------------------- Spieler
  register({ name, password, email }) {
    if (!CONFIG.registrationOpen) throw new Error('Registrierung ist derzeit geschlossen');
    name = String(name ?? '').trim().slice(0, 20);
    if (!/^[\p{L}\p{N} _.-]{3,20}$/u.test(name)) throw new Error('Name: 3–20 Zeichen, Buchstaben/Ziffern');
    if (String(password ?? '').length < 6) throw new Error('Passwort: mindestens 6 Zeichen');
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Ungültige E-Mail-Adresse');
    if (this.byName(name)) throw new Error('Name ist bereits vergeben');
    const id = `p:${randomBytes(6).toString('hex')}`;
    const p = {
      id, name, token: randomBytes(24).toString('hex'), pw: hashPw(String(password)),
      email: email ? String(email).trim() : '', notify: { battle: true, season: true, achievements: false },
      isAdmin: this.players.size === 0 || name === process.env.ADMIN_USER, // erster Spieler wird Admin
      banned: false, joined: Date.now(), lastSeen: Date.now(),
      elo: 1000, battleStats: { w: 0, l: 0, d: 0 }, achievements: [], seasonsPlayed: 1, bestReturn: 0,
      ...this.#freshAccount(),
    };
    this.players.set(id, p);
    this.log('player', `${name} ist dem Markt beigetreten`);
    return p;
  }

  #freshAccount() {
    return { cash: CONFIG.startCash, positions: {}, realized: 0, fees: 0, trades: 0, peakEquity: CONFIG.startCash, votes: 0, wasDown20: false };
  }

  login(name, password) {
    const p = this.byName(name);
    if (!p || !checkPw(String(password ?? ''), p.pw)) throw new Error('Name oder Passwort falsch');
    if (p.banned) throw new Error('Dieses Konto ist gesperrt');
    return p;
  }

  byName(name) {
    const n = String(name ?? '').trim().toLowerCase();
    for (const p of this.players.values()) if (p.name.toLowerCase() === n) return p;
    return null;
  }

  byToken(token) {
    if (!token) return null;
    for (const p of this.players.values()) if (p.token === token && !p.banned) return p;
    return null;
  }

  updateProfile(p, { email, notify: nt, password, oldPassword }) {
    if (email !== undefined) {
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Ungültige E-Mail-Adresse');
      p.email = String(email).trim();
    }
    if (nt) for (const k of Object.keys(p.notify)) if (k in nt) p.notify[k] = !!nt[k];
    if (password) {
      if (!checkPw(String(oldPassword ?? ''), p.pw)) throw new Error('Altes Passwort falsch');
      if (String(password).length < 6) throw new Error('Passwort: mindestens 6 Zeichen');
      p.pw = hashPw(String(password));
      p.token = randomBytes(24).toString('hex'); // andere Sitzungen abmelden
    }
    return this.profile(p);
  }

  profile(p) {
    return {
      name: p.name, email: p.email, notify: p.notify, isAdmin: p.isAdmin, elo: Math.round(p.elo),
      battleStats: p.battleStats, achievements: p.achievements.map((id) => ({ id, ...ACHIEVEMENTS[id] })),
      allAchievements: Object.entries(ACHIEVEMENTS).map(([id, a]) => ({ id, ...a, unlocked: p.achievements.includes(id) })),
      joined: p.joined, seasonsPlayed: p.seasonsPlayed, bestReturn: p.bestReturn,
    };
  }

  unlock(p, id) {
    if (p.achievements.includes(id) || !ACHIEVEMENTS[id]) return;
    p.achievements.push(id);
    const a = ACHIEVEMENTS[id];
    this.sendTo(p.id, { type: 'achievement', achievement: { id, ...a } });
    this.log('achievement', `${p.name} erhält „${a.title}“`);
    notify(p, 'achievements', `Erfolg freigeschaltet: ${a.title}`, a.desc);
  }

  reserved(p) {
    let cash = 0;
    const qty = {};
    for (const s of this.stocks.values()) {
      for (const o of s.book.openOrdersOf(p.id)) {
        const rest = o.qty - o.filled;
        if (o.side === 'buy') cash += rest * o.price * (1 + CONFIG.feeRate);
        else qty[o.symbol] = (qty[o.symbol] ?? 0) + rest;
      }
    }
    return { cash, qty };
  }

  equity(p) {
    let v = p.cash;
    for (const [sym, pos] of Object.entries(p.positions)) v += pos.qty * this.stocks.get(sym).last;
    return v;
  }

  portfolio(p) {
    const res = this.reserved(p);
    const positions = Object.entries(p.positions)
      .filter(([, pos]) => pos.qty > 0)
      .map(([sym, pos]) => {
        const last = this.stocks.get(sym).last;
        return { symbol: sym, qty: pos.qty, avgCost: pos.avgCost, last, value: pos.qty * last, pnl: (last - pos.avgCost) * pos.qty };
      });
    const orders = [...this.stocks.values()].flatMap((s) => s.book.openOrdersOf(p.id))
      .map(({ id, symbol, side, type, price, qty, filled, ts, status }) => ({ id, symbol, side, type, price, qty, filled, ts, status }));
    const equity = this.equity(p);
    return {
      name: p.name, cash: p.cash, available: p.cash - res.cash, equity,
      returnPct: (equity / CONFIG.startCash - 1) * 100,
      realized: p.realized, fees: p.fees, positions, orders,
    };
  }

  leaderboard() {
    const active = [...this.players.values()].filter((p) => !p.banned);
    return {
      season: { ...this.season },
      equity: active
        .map((p) => ({ name: p.name, equity: this.equity(p), returnPct: (this.equity(p) / CONFIG.startCash - 1) * 100, trades: p.trades, achievements: p.achievements.length }))
        .sort((a, b) => b.equity - a.equity).slice(0, 50),
      elo: active
        .filter((p) => p.battleStats.w + p.battleStats.l + p.battleStats.d > 0)
        .map((p) => ({ name: p.name, elo: Math.round(p.elo), ...p.battleStats }))
        .sort((a, b) => b.elo - a.elo).slice(0, 50),
      hallOfFame: this.hallOfFame.slice(0, 20),
    };
  }

  // ---------------------------------------------------------------- Battles
  challenge(p, opponentName, durationMin) {
    const o = this.byName(opponentName);
    if (!o || o.banned) throw new Error('Gegner nicht gefunden');
    if (o.id === p.id) throw new Error('Du kannst dich nicht selbst herausfordern');
    durationMin = Math.round(Number(durationMin));
    if (![5, 15, 30, 60, 240, 1440].includes(durationMin)) throw new Error('Ungültige Dauer');
    if (this.activeBattle(p.id) || this.activeBattle(o.id)) throw new Error('Einer der Spieler ist bereits in einem Battle');
    const id = randomBytes(5).toString('hex');
    const inv = { id, from: p.id, to: o.id, fromName: p.name, toName: o.name, durationMin, ts: Date.now() };
    this.invites.set(id, inv);
    this.sendTo(o.id, { type: 'battleInvite', invite: inv });
    notify(o, 'battle', `${p.name} fordert dich heraus!`, `${p.name} fordert dich zu einem ${durationMin}-Minuten-Börsenduell heraus. Melde dich an, um anzunehmen.`);
    return inv;
  }

  respondInvite(p, inviteId, accept) {
    const inv = this.invites.get(inviteId);
    if (!inv || inv.to !== p.id) throw new Error('Einladung nicht gefunden');
    this.invites.delete(inviteId);
    if (Date.now() - inv.ts > 10 * 60_000) throw new Error('Einladung ist abgelaufen');
    if (!accept) { this.sendTo(inv.from, { type: 'battleDeclined', by: p.name }); return null; }
    if (this.activeBattle(inv.from) || this.activeBattle(inv.to)) throw new Error('Ein Spieler ist bereits in einem Battle');
    const a = this.players.get(inv.from); const b = p;
    const battle = {
      id: inv.id, a: a.id, b: b.id, aName: a.name, bName: b.name,
      aStart: this.equity(a), bStart: this.equity(b), startedAt: Date.now(),
      endsAt: Date.now() + inv.durationMin * 60_000, durationMin: inv.durationMin, status: 'running',
    };
    this.battles.unshift(battle);
    if (this.battles.length > 500) this.battles.pop();
    this.log('battle', `Battle gestartet: ${a.name} vs. ${b.name} (${inv.durationMin} Min.)`);
    this.sendTo(a.id, { type: 'battle', battle: this.battleView(battle) });
    this.sendTo(b.id, { type: 'battle', battle: this.battleView(battle) });
    return battle;
  }

  activeBattle(pid) { return this.battles.find((x) => x.status === 'running' && (x.a === pid || x.b === pid)); }

  battleView(bt) {
    const a = this.players.get(bt.a); const b = this.players.get(bt.b);
    const ar = bt.status === 'running' ? (a ? (this.equity(a) / bt.aStart - 1) * 100 : 0) : bt.aReturn;
    const br = bt.status === 'running' ? (b ? (this.equity(b) / bt.bStart - 1) * 100 : 0) : bt.bReturn;
    return { ...bt, aReturn: ar, bReturn: br };
  }

  myBattles(pid) {
    return {
      active: this.activeBattle(pid) ? this.battleView(this.activeBattle(pid)) : null,
      invites: [...this.invites.values()].filter((i) => i.to === pid || i.from === pid),
      history: this.battles.filter((x) => x.status === 'done' && (x.a === pid || x.b === pid)).slice(0, 20),
    };
  }

  #finishBattles() {
    for (const bt of this.battles) {
      if (bt.status !== 'running' || Date.now() < bt.endsAt) continue;
      const v = this.battleView(bt);
      bt.aReturn = v.aReturn; bt.bReturn = v.bReturn; bt.status = 'done';
      const a = this.players.get(bt.a); const b = this.players.get(bt.b);
      const diff = bt.aReturn - bt.bReturn;
      const score = Math.abs(diff) < 0.01 ? 0.5 : diff > 0 ? 1 : 0;
      bt.winner = score === 0.5 ? null : score === 1 ? bt.aName : bt.bName;
      if (a && b) {
        const k = 32; const ea = eloExpected(a.elo, b.elo);
        a.elo += k * (score - ea); b.elo += k * ((1 - score) - (1 - ea));
        const tag = score === 0.5 ? 'd' : null;
        if (tag) { a.battleStats.d++; b.battleStats.d++; }
        else {
          const winner = score === 1 ? a : b;
          winner.battleStats.w++; (score === 1 ? b : a).battleStats.l++;
          this.unlock(winner, 'battle_win');
          if (winner.battleStats.w >= 10) this.unlock(winner, 'battle_10');
          if (Math.max(a.elo, b.elo) >= 1200) this.unlock(a.elo >= 1200 ? a : b, 'elo_1200');
        }
        for (const pl of [a, b]) {
          this.sendTo(pl.id, { type: 'battleEnd', battle: bt });
          notify(pl, 'battle', 'Battle beendet', `${bt.aName} ${bt.aReturn.toFixed(2)} % vs. ${bt.bName} ${bt.bReturn.toFixed(2)} % – ${bt.winner ? `Sieger: ${bt.winner}` : 'Unentschieden'}`);
        }
      }
      this.log('battle', `Battle beendet: ${bt.aName} (${bt.aReturn.toFixed(2)} %) vs. ${bt.bName} (${bt.bReturn.toFixed(2)} %) – ${bt.winner ? `Sieger: ${bt.winner}` : 'Unentschieden'}`);
    }
    for (const [id, inv] of this.invites) if (Date.now() - inv.ts > 10 * 60_000) this.invites.delete(id);
  }

  // ---------------------------------------------------------------- Saison
  endSeason() {
    const board = this.leaderboard().equity;
    this.hallOfFame.unshift({
      season: this.season.n, endedAt: Date.now(),
      top: board.slice(0, 10).map((r, i) => ({ rank: i + 1, name: r.name, returnPct: r.returnPct, equity: r.equity })),
    });
    board.slice(0, 3).forEach((r, i) => { const p = this.byName(r.name); if (p) this.unlock(p, ['season_gold', 'season_silver', 'season_bronze'][i]); });
    for (const s of this.stocks.values()) for (const p of this.players.values()) s.book.cancelAllOf(p.id);
    for (const p of this.players.values()) {
      const ret = (this.equity(p) / CONFIG.startCash - 1) * 100;
      p.bestReturn = Math.max(p.bestReturn ?? 0, ret);
      Object.assign(p, this.#freshAccount());
      p.seasonsPlayed = (p.seasonsPlayed ?? 1) + 1;
      notify(p, 'season', `Saison ${this.season.n} beendet`, `Dein Endergebnis: ${ret.toFixed(2)} %. Saison ${this.season.n + 1} startet jetzt – alle starten wieder mit ${CONFIG.startCash.toLocaleString('de-DE')} €.`);
    }
    for (const bt of this.battles) if (bt.status === 'running') bt.status = 'cancelled';
    this.season = { n: this.season.n + 1, startedAt: Date.now(), endsAt: Date.now() + CONFIG.seasonDays * DAY };
    this.log('season', `Saison ${this.season.n} gestartet – alle Depots zurückgesetzt`);
    this.broadcast({ type: 'season', season: this.season });
  }

  // ---------------------------------------------------------------- Admin
  adminPlayers() {
    return [...this.players.values()].map((p) => ({
      id: p.id, name: p.name, email: p.email, isAdmin: p.isAdmin, banned: p.banned, joined: p.joined, lastSeen: p.lastSeen,
      equity: this.equity(p), trades: p.trades, elo: Math.round(p.elo), achievements: p.achievements.length,
    }));
  }

  adminAction(action, { id, value } = {}) {
    const p = id ? this.players.get(id) : null;
    if (['reset', 'ban', 'unban', 'admin', 'delete', 'cash'].includes(action) && !p) throw new Error('Spieler nicht gefunden');
    switch (action) {
      case 'reset': for (const s of this.stocks.values()) s.book.cancelAllOf(p.id); Object.assign(p, this.#freshAccount()); break;
      case 'ban': p.banned = true; for (const s of this.stocks.values()) s.book.cancelAllOf(p.id); break;
      case 'unban': p.banned = false; break;
      case 'admin': p.isAdmin = !!value; break;
      case 'cash': p.cash += Number(value) || 0; break;
      case 'delete': for (const s of this.stocks.values()) s.book.cancelAllOf(p.id); this.players.delete(p.id); break;
      case 'endSeason': this.endSeason(); break;
      case 'centralBank': this.#centralBank(); break;
      case 'nextBill': this.#closeBillRound(); break;
      case 'news': {
        const v = value ?? {};
        this.addNews({ id: `admin-${Date.now()}`, title: String(v.title ?? '').slice(0, 200), source: 'Redaktion (Admin)', real: false,
          sentiment: Math.max(-1, Math.min(1, Number(v.sentiment) || 0)), sectors: [].concat(v.sectors ?? []).filter((x) => SECTORS[x]), ts: Date.now() });
        break;
      }
      case 'broadcast': this.broadcast({ type: 'announcement', text: String(value ?? '').slice(0, 300) }); break;
      default: throw new Error('Unbekannte Aktion');
    }
    return true;
  }

  // ---------------------------------------------------------------- Orders
  placeOrder(p, { symbol, side, type, qty, price }) {
    const s = this.stocks.get(symbol);
    if (!s) throw new Error('Unbekanntes Wertpapier');
    if (!['buy', 'sell'].includes(side)) throw new Error('Ungültige Seite');
    if (!['limit', 'market'].includes(type)) throw new Error('Ungültiger Ordertyp');
    qty = Math.floor(Number(qty));
    if (!(qty >= 1 && qty <= 1_000_000)) throw new Error('Ungültige Stückzahl');
    if (type === 'limit') {
      price = Number(price);
      if (!(price > 0)) throw new Error('Ungültiges Limit');
      if (Math.abs(price / s.last - 1) > 0.2) throw new Error('Limit weicht mehr als 20 % vom Kurs ab');
    }
    const res = this.reserved(p);
    if (side === 'buy') {
      const est = qty * (type === 'limit' ? price : (s.book.bestAsk() ?? s.last) * 1.02) * (1 + CONFIG.feeRate);
      if (est > p.cash - res.cash) throw new Error('Nicht genug verfügbares Kapital');
    } else {
      const have = (p.positions[symbol]?.qty ?? 0) - (res.qty[symbol] ?? 0);
      if (qty > have) throw new Error('Nicht genug Stücke im Depot (Leerverkauf noch nicht freigeschaltet)');
    }
    const r = this.#submit(s, { ownerId: p.id, side, type, qty, price });
    return r.order;
  }

  cancelOrder(p, orderId) {
    for (const s of this.stocks.values()) {
      const o = s.book.cancel(Number(orderId), p.id);
      if (o) return o;
    }
    throw new Error('Order nicht gefunden');
  }

  #submit(s, o) {
    const canFill = (taker, maker, qty, px) => {
      const buyerId = taker.side === 'buy' ? taker.ownerId : maker.ownerId;
      const sellerId = taker.side === 'buy' ? maker.ownerId : taker.ownerId;
      if (!isBot(buyerId)) {
        const b = this.players.get(buyerId);
        if (b.cash < qty * px * (1 + CONFIG.feeRate)) return false;
      }
      if (!isBot(sellerId)) {
        const se = this.players.get(sellerId);
        if ((se.positions[s.symbol]?.qty ?? 0) < qty) return false;
      }
      return true;
    };
    const r = s.book.submit(o, canFill);
    for (const t of r.trades) this.#settle(s, t);
    return r;
  }

  #settle(s, t) {
    const notional = t.qty * t.price;
    const fee = notional * CONFIG.feeRate;
    const b = this.players.get(t.buyerId);
    if (b) {
      const pos = (b.positions[s.symbol] ??= { qty: 0, avgCost: 0 });
      pos.avgCost = (pos.avgCost * pos.qty + notional + fee) / (pos.qty + t.qty);
      pos.qty += t.qty;
      b.cash -= notional + fee;
      b.fees += fee;
      b.trades++;
      this.sendTo(b.id, { type: 'fill', side: 'buy', symbol: s.symbol, qty: t.qty, price: t.price });
    }
    const se = this.players.get(t.sellerId);
    if (se) {
      const pos = se.positions[s.symbol];
      se.realized += (t.price - pos.avgCost) * t.qty - fee;
      pos.qty -= t.qty;
      if (pos.qty <= 0) delete se.positions[s.symbol];
      se.cash += notional - fee;
      se.fees += fee;
      se.trades++;
      this.sendTo(se.id, { type: 'fill', side: 'sell', symbol: s.symbol, qty: t.qty, price: t.price });
    }
    // Preisbildung: letzter Trade = Kurs. Spielerdruck verschiebt auch den fairen Wert leicht.
    s.last = t.price;
    s.high = Math.max(s.high, t.price);
    s.low = Math.min(s.low, t.price);
    s.volume += t.qty;
    if (b || se) s.fair += (t.price - s.fair) * Math.min(0.5, t.qty / 20_000);
    this.#candle(s, t.price, t.qty, t.ts);
    const pub = { symbol: s.symbol, price: t.price, qty: t.qty, side: t.aggressor, ts: t.ts, player: !!(b || se) };
    s.tape.unshift(pub);
    if (s.tape.length > 50) s.tape.pop();
    this.pendingTrades.push(pub);
  }

  #candle(s, px, qty, ts) {
    const t = Math.floor(ts / CONFIG.candleMs) * CONFIG.candleMs;
    const c = s.candles[s.candles.length - 1];
    if (c && c.t === t) { c.h = Math.max(c.h, px); c.l = Math.min(c.l, px); c.c = px; c.v += qty; }
    else {
      s.candles.push({ t, o: c?.c ?? px, h: Math.max(px, c?.c ?? px), l: Math.min(px, c?.c ?? px), c: px, v: qty });
      if (s.candles.length > MAX_CANDLES) s.candles.shift();
    }
  }

  // ---------------------------------------------------------------- Simulation
  tick() {
    const dtYears = CONFIG.tickMs / CONFIG.dayMs / 252;
    stepMacro(this.macro, dtYears);
    for (const s of this.stocks.values()) {
      const sec = SECTORS[s.sector];
      // Fairer Wert: geometrische Brownsche Bewegung + Sektor-/Marktstimmung
      const drift = (this.macro.sectorMood[s.sector] * 0.8 + this.macro.sentiment * 0.4 + (this.macro.gdp - 1) * sec.gdpSens * 0.05) * dtYears;
      s.fair *= Math.exp(drift - 0.5 * s.vol ** 2 * dtYears + s.vol * Math.sqrt(dtYears) * gauss());
      this.#marketMaker(s);
      this.#noiseTraders(s);
    }
    if (Date.now() - this.dayStartedAt >= CONFIG.dayMs) this.#newDay();
    if (this.parliament && Date.now() >= this.parliament.endsAt) this.#closeBillRound();
    this.#finishBattles();
    if (Date.now() >= this.season.endsAt) this.endSeason();
    if (++this.tickCount % 5 === 0) for (const p of this.players.values()) {
      const eq = this.equity(p);
      p.peakEquity = Math.max(p.peakEquity ?? eq, eq);
      for (const id of checkAchievements(p, eq, CONFIG.startCash)) this.unlock(p, id);
    }
  }
  tickCount = 0;

  #marketMaker(s) {
    const id = `bot:mm:${s.symbol}`;
    s.book.cancelAllOf(id);
    const mid = 0.75 * s.fair + 0.25 * s.last;
    const half = Math.max(TICK, mid * (0.0004 + s.vol * 0.001));
    for (let i = 0; i < 6; i++) {
      const off = half * (1 + i * 0.8);
      const size = Math.round(rnd(40, 160) * (1 + i * 0.6) * (100 / Math.max(10, mid)) ** 0.5 * 3);
      s.book.submit({ ownerId: id, side: 'buy', type: 'limit', qty: size, price: roundTick(mid - off) });
      s.book.submit({ ownerId: id, side: 'sell', type: 'limit', qty: size, price: roundTick(mid + off) });
    }
  }

  #noiseTraders(s) {
    const n = Math.random() < 0.7 ? 1 + Math.floor(Math.random() * 2) : 0;
    for (let i = 0; i < n; i++) {
      const mis = (s.fair - s.last) / s.last;
      const pBuy = 0.5 + Math.max(-0.35, Math.min(0.35, mis * 40)) + this.macro.sentiment * 0.1;
      const side = Math.random() < pBuy ? 'buy' : 'sell';
      const qty = Math.max(1, Math.round(Math.abs(gauss()) * 60 * (100 / Math.max(10, s.last)) ** 0.5));
      this.#submit(s, { ownerId: `bot:noise:${i}`, side, type: 'market', qty });
    }
  }

  #newDay() {
    this.day++;
    this.dayStartedAt = Date.now();
    for (const s of this.stocks.values()) {
      s.prevClose = s.last; s.open = s.last; s.high = s.last; s.low = s.last; s.volume = 0;
    }
    this.log('market', `Handelstag ${this.day} eröffnet`);
    if (this.day % CONFIG.cbEveryDays === 0) this.#centralBank();
  }

  #centralBank() {
    const d = centralBankDecision(this.macro);
    this.macro.rate = Math.max(0, +(this.macro.rate + d).toFixed(2));
    const txt = d === 0
      ? `Zentralbank belässt Leitzins bei ${this.macro.rate.toFixed(2)} %`
      : `Zentralbank ${d > 0 ? 'erhöht' : 'senkt'} Leitzins um ${Math.abs(d * 100)} Bp. auf ${this.macro.rate.toFixed(2)} %`;
    for (const s of this.stocks.values()) s.fair *= 1 + SECTORS[s.sector].rateSens * d * 0.04;
    this.macro.sentiment += -d * 0.3;
    this.addNews({ id: `cb-${Date.now()}`, title: txt, source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() }, false);
    this.log('policy', txt);
  }

  // ---------------------------------------------------------------- News
  addNews(n, applyImpact = true) {
    this.news.unshift(n);
    if (this.news.length > 100) this.news.pop();
    if (applyImpact && n.sentiment) {
      const affected = [];
      for (const s of this.stocks.values()) {
        let impact = n.sentiment * 0.004 * CONFIG.newsImpact; // allgemeiner Marktimpuls
        if (n.sectors.includes(s.sector)) impact += n.sentiment * rnd(0.008, 0.025) * CONFIG.newsImpact;
        s.fair *= 1 + impact;
        if (Math.abs(impact) > 0.005) affected.push(s.symbol);
      }
      for (const sec of n.sectors) this.macro.sectorMood[sec] = Math.max(-1, Math.min(1, this.macro.sectorMood[sec] + n.sentiment * 0.3));
      this.macro.sentiment = Math.max(-1, Math.min(1, this.macro.sentiment + n.sentiment * 0.1));
      n.affected = affected;
    }
    this.broadcast({ type: 'news', news: n });
  }

  // ---------------------------------------------------------------- Parlament
  newBillRound() {
    const recent = new Set(this.events.slice(0, 6).map((e) => e.billId).filter(Boolean));
    const pool = BILLS.filter((b) => !recent.has(b.id));
    const bill = pool[Math.floor(Math.random() * pool.length)];
    this.parliament = { bill, votes: {}, baseline: rnd(0.35, 0.65), endsAt: Date.now() + CONFIG.billRoundMs };
    this.broadcast({ type: 'parliament', parliament: this.parliamentView() });
  }

  vote(p, billId, yes) {
    if (!this.parliament || this.parliament.bill.id !== billId) throw new Error('Keine laufende Abstimmung zu dieser Vorlage');
    if (!(p.id in this.parliament.votes)) p.votes = (p.votes ?? 0) + 1;
    this.parliament.votes[p.id] = !!yes;
    this.broadcast({ type: 'parliament', parliament: this.parliamentView() });
  }

  parliamentView(pid) {
    const pa = this.parliament;
    if (!pa) return null;
    const v = Object.values(pa.votes);
    return {
      bill: pa.bill, endsAt: pa.endsAt, yes: v.filter(Boolean).length, no: v.filter((x) => !x).length,
      baseline: Math.round(pa.baseline * 100), myVote: pid ? pa.votes[pid] : undefined,
      sectors: Object.fromEntries(Object.keys(pa.bill.effects).map((k) => [k, SECTORS[k].name])),
    };
  }

  #closeBillRound() {
    const pa = this.parliament;
    const v = Object.values(pa.votes);
    // Fraktionen stellen 60 % der Stimmen, die Spieler (als Wähler/Lobby) 40 %
    const share = v.length ? 0.6 * pa.baseline + 0.4 * (v.filter(Boolean).length / v.length) : pa.baseline;
    const passed = share > 0.5;
    const txt = `Parlament ${passed ? 'beschließt' : 'lehnt ab'}: ${pa.bill.title} (${Math.round(share * 100)} % Ja)`;
    if (passed) {
      for (const s of this.stocks.values()) s.fair *= 1 + (pa.bill.effects[s.sector] ?? 0) * rnd(0.6, 1.2);
      for (const [k, d] of Object.entries(pa.bill.macro)) this.macro[k] += d;
    }
    this.addNews({ id: `bill-${Date.now()}`, title: txt, source: 'Bundestag (Spiel)', real: false, sentiment: 0, sectors: Object.keys(pa.bill.effects), ts: Date.now() }, false);
    this.log('policy', txt, { billId: pa.bill.id, passed });
    this.newBillRound();
  }

  // ---------------------------------------------------------------- Views
  log(kind, text, extra = {}) {
    this.events.unshift({ kind, text, ts: Date.now(), ...extra });
    if (this.events.length > 200) this.events.pop();
    this.broadcast({ type: 'event', event: this.events[0] });
  }

  tickers() {
    return [...this.stocks.values()].map((s) => ({
      symbol: s.symbol, name: s.name, sector: s.sector, last: s.last, prevClose: s.prevClose,
      change: (s.last / s.prevClose - 1) * 100, high: s.high, low: s.low, volume: s.volume,
      bid: s.book.bestBid(), ask: s.book.bestAsk(), mcap: s.last * s.shares,
    }));
  }

  index() {
    // Kapitalgewichteter Index WIBO-10, Basis 10.000
    const base = COMPANIES.reduce((a, c) => a + c.price * c.shares, 0);
    const now = [...this.stocks.values()].reduce((a, s) => a + s.last * s.shares, 0);
    const prev = [...this.stocks.values()].reduce((a, s) => a + s.prevClose * s.shares, 0);
    return { value: (now / base) * 10_000, change: (now / prev - 1) * 100 };
  }

  marketView() {
    return {
      day: this.day, dayEndsAt: this.dayStartedAt + CONFIG.dayMs, macro: this.macro,
      index: this.index(), tickers: this.tickers(), sectors: SECTORS,
    };
  }

  snapshot() {
    return {
      savedAt: Date.now(), day: this.day, season: this.season, hallOfFame: this.hallOfFame,
      battles: this.battles.slice(0, 500), macro: this.macro, events: this.events, news: this.news.slice(0, 50),
      players: Object.fromEntries(this.players),
      stocks: Object.fromEntries([...this.stocks.values()].map((s) => [s.symbol, { fair: s.fair, last: s.last, prevClose: s.prevClose, candles: s.candles.slice(-300) }])),
    };
  }
}
