import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { OrderBook } from './orderbook.js';
import { COMPANIES, SECTORS, BILLS, createMacro, centralBankDecision, stepMacro } from './world.js';
import { settings } from './settings.js';
import { ACHIEVEMENTS, checkAchievements } from './achievements.js';
import { notify } from './mailer.js';
import { applyFill, equityOf, marginInfo } from './accounts.js';
import { initFundamentals, dailyFundamentals, updateAnalysts, fundamentalValue, epsTTM, payoutOf } from './fundamentals.js';
import { runBots, startInstitutional, ARCHETYPES } from './bots.js';
import { Regulator, VIOLATIONS } from './regulator.js';
import { recordFill, recordBar, dailyBars, journal, journalStats } from './db.js';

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
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const fmt = (x) => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const BATTLE_MODES = {
  classic:  { name: 'Klassisch',   desc: 'Prozentuale Entwicklung des Hauptdepots' },
  arena:    { name: 'Arena',       desc: 'Eigenes Battle-Depot mit gleichem Startkapital, alles erlaubt' },
  longonly: { name: 'Nur Long',    desc: 'Eigenes Battle-Depot, keine Leerverkäufe' },
  picks:    { name: '3 Aktien',    desc: 'Eigenes Battle-Depot, nur drei zufällig gezogene Aktien handelbar' },
};
const DURATIONS = [5, 15, 30, 60, 240, 1440];
const ORDER_TYPES = ['limit', 'market', 'stop', 'stoplimit', 'takeprofit', 'trailing'];
const COND_TYPES = new Set(['stop', 'stoplimit', 'takeprofit', 'trailing']);

export class Game {
  constructor({ broadcast, sendTo, state } = {}) {
    this.broadcast = broadcast ?? (() => {});
    this.sendTo = sendTo ?? (() => {});
    this.macro = state?.macro ?? createMacro();
    this.players = new Map(Object.entries(state?.players ?? {}));
    for (const p of this.players.values()) this.#migratePlayer(p);
    this.battleAccounts = new Map(Object.entries(state?.battleAccounts ?? {}));
    this.events = state?.events ?? [];
    this.news = state?.news ?? [];
    this.day = state?.day ?? 1;
    this.dayStartedAt = Date.now();
    this.stocks = new Map();
    COMPANIES.forEach((c, idx) => {
      const saved = state?.stocks?.[c.symbol];
      const price = saved?.last ?? c.price;
      const s = {
        ...c,
        fair: saved?.fair ?? price,
        last: price,
        prevClose: saved?.prevClose ?? price,
        open: price, high: price, low: price,
        volume: 0,
        candles: saved?.candles ?? [],
        book: new OrderBook(c.symbol),
        tape: [],
        h: saved?.h ?? null,          // GARCH-Varianz je Tick
        win: [],                      // Kursfenster für Volatilitätsunterbrechung
        haltedUntil: 0,
        queue: [],                    // während einer Unterbrechung gesammelte Limit-Orders
        flow: Object.fromEntries(Object.keys(ARCHETYPES).map((k) => [k, 0])),
        playerFlow: 0,
        instJob: null, mmInv: 0,
      };
      s.fund = saved?.fund ?? initFundamentals(s, idx, this.day, CONFIG.quarterDays);
      updateAnalysts(s, this.macro);
      this.stocks.set(c.symbol, s);
    });
    this.season = state?.season ?? { n: 1, startedAt: Date.now(), endsAt: Date.now() + CONFIG.seasonDays * DAY };
    this.hallOfFame = state?.hallOfFame ?? [];
    this.battles = state?.battles ?? [];
    this.invites = new Map();
    this.condOrders = state?.condOrders ?? [];
    this.nextCondId = state?.nextCondId ?? 1;
    this.cases = state?.cases ?? [];            // öffentliche Aufsichtsverfahren
    this.regulator = new Regulator();
    this.marketHaltUntil = 0;
    this.marketHaltLevel = 0;
    this.parliament = null;
    this.pendingTrades = [];
    this.tickCount = 0;
    this.newBillRound();
  }

  #migratePlayer(p) {
    p.compliance ??= { cases: 0, warnings: 0, fines: 0, finedTotal: 0 };
    p.dividendCount ??= 0;
    p.notify ??= { battle: true, season: true, achievements: false };
    p.notify.margin ??= true;
  }

  // ================================================================ Spieler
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
      email: email ? String(email).trim() : '', notify: { battle: true, season: true, achievements: false, margin: true },
      isAdmin: this.players.size === 0 || name === process.env.ADMIN_USER, // erster Spieler wird Admin
      banned: false, joined: Date.now(), lastSeen: Date.now(),
      elo: 1000, battleStats: { w: 0, l: 0, d: 0 }, achievements: [], seasonsPlayed: 1, bestReturn: 0,
      ...this.#freshAccount(),
    };
    this.#migratePlayer(p);
    this.players.set(id, p);
    this.log('player', `${name} ist dem Markt beigetreten`);
    return p;
  }

  #freshAccount() {
    return { cash: CONFIG.startCash, positions: {}, realized: 0, fees: 0, trades: 0, peakEquity: CONFIG.startCash, votes: 0, wasDown20: false, dividendCount: 0 };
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
      id: p.id, name: p.name, email: p.email, notify: p.notify, isAdmin: p.isAdmin, elo: Math.round(p.elo),
      battleStats: p.battleStats, achievements: p.achievements.map((id) => ({ id, ...ACHIEVEMENTS[id] })),
      allAchievements: Object.entries(ACHIEVEMENTS).map(([id, a]) => ({ id, ...a, unlocked: p.achievements.includes(id) })),
      joined: p.joined, seasonsPlayed: p.seasonsPlayed, bestReturn: p.bestReturn, compliance: p.compliance,
    };
  }

  unlock(p, id) {
    if (!p || p.achievements.includes(id) || !ACHIEVEMENTS[id]) return;
    p.achievements.push(id);
    const a = ACHIEVEMENTS[id];
    this.sendTo(p.id, { type: 'achievement', achievement: { id, ...a } });
    this.log('achievement', `${p.name} erhält „${a.title}“`);
    notify(p, 'achievements', `Erfolg freigeschaltet: ${a.title}`, a.desc);
  }

  // ================================================================ Konten
  priceOf = (sym) => this.stocks.get(sym).last;
  account(id) { return this.players.get(id) ?? this.battleAccounts.get(id) ?? null; }
  ownerOf(acc) { return acc.owner ?? acc.id; }
  allAccounts() { return [...this.players.values(), ...this.battleAccounts.values()]; }
  equity(acc) { return equityOf(acc, this.priceOf); }
  margin(acc) { return marginInfo(acc, this.priceOf, CONFIG); }

  /** 'main' oder 'battle' → Kontoobjekt des Spielers */
  resolveAccount(p, which) {
    if (!which || which === 'main') return p;
    const bt = this.activeBattle(p.id);
    const accId = bt && (bt.a === p.id ? bt.aAcc : bt.bAcc);
    const acc = accId && this.battleAccounts.get(accId);
    if (!acc) throw new Error('Kein aktives Battle-Depot');
    return acc;
  }

  reserved(acc) {
    let cash = 0;
    const sellQty = {};
    const add = (o) => {
      const rest = o.qty - o.filled;
      if (o.side === 'buy') cash += rest * o.price * (1 + CONFIG.feeRate);
      else sellQty[o.symbol] = (sellQty[o.symbol] ?? 0) + rest;
    };
    for (const s of this.stocks.values()) {
      s.book.openOrdersOf(acc.id).forEach(add);
      s.queue.filter((o) => o.ownerId === acc.id).forEach(add);
    }
    return { cash, sellQty };
  }

  portfolio(acc) {
    const res = this.reserved(acc);
    const m = this.margin(acc);
    const positions = Object.entries(acc.positions)
      .filter(([, pos]) => pos.qty !== 0)
      .map(([sym, pos]) => {
        const last = this.priceOf(sym);
        return { symbol: sym, qty: pos.qty, avgCost: pos.avgCost, last, value: pos.qty * last, pnl: (last - pos.avgCost) * pos.qty, short: pos.qty < 0 };
      });
    const pick = ({ id, symbol, side, type, price, qty, filled, ts, status }) => ({ id, symbol, side, type, price, qty, filled, ts, status });
    const orders = [
      ...[...this.stocks.values()].flatMap((s) => s.book.openOrdersOf(acc.id)).map(pick),
      ...[...this.stocks.values()].flatMap((s) => s.queue.filter((o) => o.ownerId === acc.id)).map((o) => ({ ...pick(o), status: 'queued' })),
    ];
    const cond = this.condOrders.filter((c) => c.accountId === acc.id).map((c) => ({ ...c, trigger: this.#condTrigger(c) }));
    const start = acc.startCash ?? CONFIG.startCash;
    return {
      accountId: acc.id, kind: acc.owner ? 'battle' : 'main', rules: acc.rules ?? null,
      name: acc.name, cash: acc.cash, available: m.buyingPower - res.cash, equity: m.equity,
      returnPct: (m.equity / start - 1) * 100, realized: acc.realized, fees: acc.fees,
      longValue: m.long, shortValue: m.short, shortCapacity: m.shortCapacity, marginUsage: m.usage,
      positions, orders, cond, compliance: acc.compliance,
    };
  }

  // ================================================================ Orders
  /**
   * Order eines Spielers. type: limit | market | stop | stoplimit | takeprofit | trailing
   * account: 'main' | 'battle'
   */
  placeOrder(p, o) {
    const acc = this.resolveAccount(p, o.account);
    const s = this.stocks.get(o.symbol);
    if (!s) throw new Error('Unbekanntes Wertpapier');
    if (!['buy', 'sell'].includes(o.side)) throw new Error('Ungültige Seite');
    if (!ORDER_TYPES.includes(o.type)) throw new Error('Ungültiger Ordertyp');
    if (acc.rules?.symbols && !acc.rules.symbols.includes(s.symbol)) throw new Error(`Im Battle nur erlaubt: ${acc.rules.symbols.join(', ')}`);
    const qty = Math.floor(Number(o.qty));
    if (!(qty >= 1 && qty <= 1_000_000)) throw new Error('Ungültige Stückzahl');
    let price = null;
    if (o.type === 'limit' || o.type === 'stoplimit') {
      price = Number(o.price);
      if (!(price > 0)) throw new Error('Ungültiges Limit');
      if (Math.abs(price / s.last - 1) > 0.2) throw new Error('Limit weicht mehr als 20 % vom Kurs ab');
    }
    if (COND_TYPES.has(o.type)) return this.#placeConditional(p, acc, s, { ...o, qty, price });
    return this.#placeNow(acc, s, { side: o.side, type: o.type, qty, price });
  }

  #placeNow(acc, s, { side, type, qty, price }, { force = false } = {}) {
    if (!force) this.#checkRisk(acc, s, side, type, qty, price);
    const group = this.ownerOf(acc);
    if (this.isHalted(s)) {
      if (type === 'market') throw new Error(`Handel in ${s.symbol} ist unterbrochen – nur Limit-Orders werden gesammelt`);
      const q = { id: `q${Date.now()}${Math.floor(Math.random() * 1e4)}`, symbol: s.symbol, ownerId: acc.id, group, side, type, qty, price, filled: 0, ts: Date.now(), status: 'queued' };
      s.queue.push(q);
      return q;
    }
    return this.#submit(s, { ownerId: acc.id, group, side, type, qty, price, force }).order;
  }

  #checkRisk(acc, s, side, type, qty, price) {
    const res = this.reserved(acc);
    const m = this.margin(acc);
    const px = type === 'limit' || type === 'stoplimit' ? price : (side === 'buy' ? s.book.bestAsk() : s.book.bestBid()) ?? s.last;
    const pos = acc.positions[s.symbol]?.qty ?? 0;
    if (side === 'buy') {
      const cover = Math.min(qty, Math.max(0, -pos));
      const need = (qty - cover) * px * 1.02 * (1 + CONFIG.feeRate) + cover * px * CONFIG.feeRate;
      if (need > m.buyingPower - res.cash + 1e-6) throw new Error('Nicht genug Kaufkraft (Leerverkaufserlöse sind als Sicherheit gebunden)');
    } else {
      const have = Math.max(0, pos) - (res.sellQty[s.symbol] ?? 0);
      const shortQty = qty - Math.max(0, have);
      if (shortQty > 0) {
        if (!CONFIG.shortingEnabled) throw new Error('Leerverkäufe sind derzeit deaktiviert');
        if (acc.rules?.noShort) throw new Error('In diesem Battle-Modus sind Leerverkäufe nicht erlaubt');
        if (shortQty * px > m.shortCapacity + 1e-6) {
          throw new Error(`Margin reicht nicht: max. ${fmt(m.shortCapacity)} € zusätzliches Short-Volumen (${Math.round(CONFIG.initialMargin * 100)} % Sicherheitsleistung)`);
        }
      }
    }
  }

  #placeConditional(p, acc, s, o) {
    const last = s.last;
    const trailPct = o.type === 'trailing' ? Number(o.trailPct) / 100 : null;
    let trigger = Number(o.trigger);
    if (o.type === 'trailing') {
      if (!(trailPct >= 0.005 && trailPct <= 0.3)) throw new Error('Trailing-Abstand: 0,5–30 %');
    } else if (!(trigger > 0) || Math.abs(trigger / last - 1) > 0.3) throw new Error('Ungültiger Auslösekurs');
    // Richtung: Stop verkauft unter dem Kurs / kauft darüber, Take-Profit umgekehrt
    const isStop = o.type !== 'takeprofit';
    const dir = (o.side === 'sell') === isStop ? 'below' : 'above';
    if (o.type !== 'trailing') {
      if (dir === 'below' && trigger >= last) throw new Error('Auslösekurs muss unter dem aktuellen Kurs liegen');
      if (dir === 'above' && trigger <= last) throw new Error('Auslösekurs muss über dem aktuellen Kurs liegen');
    }
    if (this.condOrders.filter((c) => c.owner === p.id).length >= 50) throw new Error('Maximal 50 bedingte Orders');
    const c = {
      id: `c${this.nextCondId++}`, owner: p.id, accountId: acc.id, symbol: s.symbol, side: o.side, type: o.type,
      qty: o.qty, limit: o.price, trigger: o.type === 'trailing' ? null : trigger, trailPct, dir,
      ref: last, ts: Date.now(), status: 'conditional',
    };
    this.condOrders.push(c);
    return { ...c, trigger: this.#condTrigger(c) };
  }

  #condTrigger(c) {
    if (c.type !== 'trailing') return c.trigger;
    return c.dir === 'below' ? c.ref * (1 - c.trailPct) : c.ref * (1 + c.trailPct);
  }

  #processConditional() {
    const keep = [];
    for (const c of this.condOrders) {
      const s = this.stocks.get(c.symbol);
      const acc = this.account(c.accountId);
      if (!acc) continue;
      if (this.isHalted(s)) { keep.push(c); continue; }
      if (c.type === 'trailing') c.ref = c.dir === 'below' ? Math.max(c.ref, s.last) : Math.min(c.ref, s.last);
      const trig = this.#condTrigger(c);
      const hit = c.dir === 'below' ? s.last <= trig : s.last >= trig;
      if (!hit) { keep.push(c); continue; }
      const label = { stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' }[c.type];
      try {
        const o = this.#placeNow(acc, s, { side: c.side, type: c.type === 'stoplimit' ? 'limit' : 'market', qty: c.qty, price: c.limit });
        this.sendTo(c.owner, { type: 'condTriggered', text: `${label} ausgelöst: ${c.side === 'buy' ? 'Kauf' : 'Verkauf'} ${c.qty} × ${c.symbol} (Auslöser ${fmt(trig)} €)`, order: { status: o.status, filled: o.filled } });
        if (c.type === 'stop' || c.type === 'trailing') this.unlock(this.players.get(c.owner), 'risk_manager');
      } catch (e) {
        this.sendTo(c.owner, { type: 'condTriggered', error: true, text: `${label} für ${c.symbol} konnte nicht ausgeführt werden: ${e.message}` });
      }
    }
    this.condOrders = keep;
  }

  cancelOrder(p, orderId) {
    const id = String(orderId);
    const ci = this.condOrders.findIndex((c) => c.id === id && c.owner === p.id);
    if (ci !== -1) return this.condOrders.splice(ci, 1)[0];
    for (const s of this.stocks.values()) {
      const qi = s.queue.findIndex((q) => q.id === id && q.group === p.id);
      if (qi !== -1) return s.queue.splice(qi, 1)[0];
      const o = s.book.cancel(Number(orderId), p.id);
      if (o) {
        const avg = s.volume && s.tape.length ? s.tape.reduce((a, t) => a + t.qty, 0) / s.tape.length : 50;
        this.#findings(this.regulator.checkCancel({ owner: p.id, order: o, avgVolumePerTrade: avg }));
        return o;
      }
    }
    throw new Error('Order nicht gefunden');
  }

  #cancelAllOfAccount(accId) {
    for (const s of this.stocks.values()) {
      s.book.cancelAllOf(accId);
      s.queue = s.queue.filter((q) => q.ownerId !== accId);
    }
    this.condOrders = this.condOrders.filter((c) => c.accountId !== accId);
  }

  botOrder(s, arche, side, qty) {
    if (this.isHalted(s) || qty < 1) return;
    this.#submit(s, { ownerId: `bot:${arche}:${s.symbol}`, side, type: 'market', qty });
  }

  #submit(s, o) {
    const canFill = (taker, maker, qty, px) => {
      if (this.isHalted(s)) return false;
      const buyer = taker.side === 'buy' ? taker : maker;
      const seller = taker.side === 'buy' ? maker : taker;
      if (!isBot(buyer.ownerId) && !(buyer === taker && o.force)) {
        const acc = this.account(buyer.ownerId);
        if (!acc || acc.cash + 1e-6 < qty * px * (1 + CONFIG.feeRate)) return false;
      }
      if (!isBot(seller.ownerId)) {
        const acc = this.account(seller.ownerId);
        if (!acc) return false;
        const pos = acc.positions[s.symbol]?.qty ?? 0;
        if (pos - qty < 0 && (!CONFIG.shortingEnabled || acc.rules?.noShort)) return false;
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
    const refPrice = s.refMid ?? s.last;
    const buyer = this.account(t.buyerId);
    const seller = this.account(t.sellerId);
    for (const [acc, signed, side] of [[buyer, t.qty, 'buy'], [seller, -t.qty, 'sell']]) {
      if (!acc) {
        const arche = (side === 'buy' ? t.buyerId : t.sellerId).split(':')[1];
        if (arche in s.flow) s.flow[arche] += t.qty;
        if (arche === 'mm') s.mmInv += signed;
        continue;
      }
      const before = acc.positions[s.symbol]?.qty ?? 0;
      const gross = applyFill(acc, s.symbol, signed, t.price, fee);
      const realized = gross !== 0 ? gross - fee : 0; // nur Schließungen haben realisierte G/V
      const owner = this.ownerOf(acc);
      s.playerFlow += t.qty;
      recordFill({ ts: t.ts, owner, account: acc.id, season: this.season.n, symbol: s.symbol, side, qty: t.qty, price: t.price, fee, realized });
      this.sendTo(owner, { type: 'fill', side, symbol: s.symbol, qty: t.qty, price: t.price, account: acc.owner ? 'battle' : 'main', realized });
      if (before < 0 && side === 'buy' && realized > 0) this.unlock(this.players.get(owner), 'short_profit');
    }
    // Preisbildung: letzter Trade = Kurs. Spielerdruck verschiebt auch den fairen Wert leicht.
    s.last = t.price;
    s.high = Math.max(s.high, t.price);
    s.low = Math.min(s.low, t.price);
    s.volume += t.qty;
    if (buyer || seller) s.fair += (t.price - s.fair) * Math.min(0.5, t.qty / 20_000);
    this.#candle(s, t.price, t.qty, t.ts);
    const pub = { symbol: s.symbol, price: t.price, qty: t.qty, side: t.aggressor, ts: t.ts, player: !!(buyer || seller) };
    s.tape.unshift(pub);
    if (s.tape.length > 50) s.tape.pop();
    this.pendingTrades.push(pub);

    // Aufsicht: nur Geschäfte zwischen zwei Spielern
    if (buyer && seller && CONFIG.regulatorEnabled) {
      const bo = this.ownerOf(buyer); const so = this.ownerOf(seller);
      const bt = this.activeBattle(bo);
      const opponents = !!bt && (bt.a === so || bt.b === so);
      this.#findings(this.regulator.checkTrade({ buyerOwner: bo, sellerOwner: so, price: t.price, qty: t.qty, refPrice, battleOpponents: opponents }));
    }
    this.#checkCircuitBreaker(s, t.ts);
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

  // ================================================================ Handelsunterbrechungen
  isHalted(s) { const now = Date.now(); return now < s.haltedUntil || now < this.marketHaltUntil; }

  #checkCircuitBreaker(s, ts) {
    s.win.push({ t: ts, p: s.last });
    while (s.win.length && ts - s.win[0].t > CONFIG.cbWindowMs) s.win.shift();
    const ref = s.win[0].p;
    const move = s.last / ref - 1;
    if (Math.abs(move) < CONFIG.cbThreshold || this.isHalted(s)) return;
    s.haltedUntil = Date.now() + CONFIG.cbHaltMs;
    s.win = [];
    s.book.cancelAllOf(`bot:mm:${s.symbol}`);
    const txt = `Volatilitätsunterbrechung in ${s.symbol}: ${move > 0 ? '+' : ''}${(move * 100).toFixed(1)} % in ${Math.round(CONFIG.cbWindowMs / 60000)} Min. – Handel ruht ${Math.round(CONFIG.cbHaltMs / 1000)} s`;
    this.log('halt', txt);
    this.addNews({ id: `halt-${Date.now()}-${s.symbol}`, title: txt, source: 'Börse', real: false, sentiment: 0, sectors: [], symbol: s.symbol, ts: Date.now() }, false);
  }

  #checkMarketHalt() {
    const ch = this.index().change / 100;
    const levels = [CONFIG.marketHaltPct, CONFIG.marketHaltPct * 1.85]; // z. B. −7 % und −13 %
    const lvl = levels.filter((l) => ch <= -l).length;
    if (lvl > this.marketHaltLevel) {
      this.marketHaltLevel = lvl;
      this.marketHaltUntil = Date.now() + CONFIG.cbHaltMs * (lvl === 1 ? 3 : 6);
      for (const s of this.stocks.values()) s.book.cancelAllOf(`bot:mm:${s.symbol}`);
      const txt = `Marktweite Handelsunterbrechung (Stufe ${lvl}): WIBO-10 ${(ch * 100).toFixed(1)} %`;
      this.log('halt', txt);
      this.addNews({ id: `mhalt-${Date.now()}`, title: txt, source: 'Börse', real: false, sentiment: 0, sectors: [], ts: Date.now() }, false);
    }
  }

  #reopenHalted() {
    for (const s of this.stocks.values()) {
      if (!s.queue.length || this.isHalted(s)) continue;
      // Wiedereröffnung: gesammelte Orders in Zeitreihenfolge ins Buch (nach neuen MM-Quotes)
      const q = s.queue; s.queue = [];
      for (const o of q) {
        const acc = this.account(o.ownerId);
        if (!acc) continue;
        try { this.#placeNow(acc, s, o); } catch (e) { this.sendTo(o.group, { type: 'condTriggered', error: true, text: `Gesammelte Order ${s.symbol} verworfen: ${e.message}` }); }
      }
    }
  }

  // ================================================================ Margin
  #checkMargins() {
    for (const acc of this.allAccounts()) {
      if (!Object.values(acc.positions).some((p) => p.qty < 0)) continue;
      const m = this.margin(acc);
      if (m.usage < 1) {
        if (m.usage > 0.8 && !acc.marginWarned) {
          acc.marginWarned = true;
          this.sendTo(this.ownerOf(acc), { type: 'marginWarning', usage: m.usage });
        } else if (m.usage < 0.7) acc.marginWarned = false;
        continue;
      }
      // Margin Call → Zwangsglattstellung aller Short-Positionen
      const owner = this.players.get(this.ownerOf(acc));
      this.#cancelAllOfAccount(acc.id);
      for (const [sym, pos] of Object.entries(acc.positions)) {
        if (pos.qty >= 0) continue;
        const s = this.stocks.get(sym);
        if (this.isHalted(s)) continue;
        this.#submit(s, { ownerId: acc.id, group: this.ownerOf(acc), side: 'buy', type: 'market', qty: -pos.qty, force: true });
      }
      const txt = `Margin Call: Short-Positionen von ${owner?.name ?? '?'}${acc.owner ? ' (Battle-Depot)' : ''} zwangsweise glattgestellt`;
      this.log('margin', txt);
      this.sendTo(this.ownerOf(acc), { type: 'marginCall', text: txt });
      notify(owner, 'margin', 'Margin Call – Positionen glattgestellt', `${txt}. Eigenkapital lag unter ${Math.round(CONFIG.maintMargin * 100)} % des Short-Volumens.`);
      this.unlock(owner, 'margin_call');
    }
  }

  // ================================================================ Aufsicht
  #findings(list) {
    for (const f of list) {
      const p = this.players.get(f.owner);
      if (!p) continue;
      const recent = this.cases.find((c) => c.owner === p.id && c.kind === f.kind && Date.now() - c.ts < 60_000);
      if (recent) continue;
      p.compliance.cases++;
      let fine = 0;
      if (p.compliance.cases === 1) p.compliance.warnings++;
      else {
        fine = Math.round(Math.max(0, this.equity(p)) * CONFIG.fineRate * Math.min(5, p.compliance.cases - 1));
        p.cash -= fine; p.realized -= fine;
        p.compliance.fines++; p.compliance.finedTotal += fine;
      }
      const c = { id: randomBytes(4).toString('hex'), ts: Date.now(), owner: p.id, name: p.name, kind: f.kind, text: VIOLATIONS[f.kind], detail: f.detail, fine };
      this.cases.unshift(c);
      if (this.cases.length > 300) this.cases.pop();
      const txt = `Aufsicht: ${fine ? `Bußgeld ${fmt(fine)} € gegen` : 'Verwarnung für'} ${p.name} – ${VIOLATIONS[f.kind]}`;
      this.log('regulator', txt);
      this.sendTo(p.id, { type: 'regulator', case: c, text: txt });
      if (f.kind === 'battle') this.#annulBattle(this.activeBattle(p.id), 'Handel zwischen den Gegnern');
    }
  }

  // ================================================================ Battles
  challenge(p, opponentName, durationMin, mode = 'classic') {
    const o = this.byName(opponentName);
    if (!o || o.banned) throw new Error('Gegner nicht gefunden');
    if (o.id === p.id) throw new Error('Du kannst dich nicht selbst herausfordern');
    durationMin = Math.round(Number(durationMin));
    if (!DURATIONS.includes(durationMin)) throw new Error('Ungültige Dauer');
    if (!BATTLE_MODES[mode]) throw new Error('Ungültiger Battle-Modus');
    if (this.activeBattle(p.id) || this.activeBattle(o.id)) throw new Error('Einer der Spieler ist bereits in einem Battle');
    const id = randomBytes(5).toString('hex');
    const inv = { id, from: p.id, to: o.id, fromName: p.name, toName: o.name, durationMin, mode, modeName: BATTLE_MODES[mode].name, ts: Date.now() };
    this.invites.set(id, inv);
    this.sendTo(o.id, { type: 'battleInvite', invite: inv });
    notify(o, 'battle', `${p.name} fordert dich heraus!`, `${p.name} fordert dich zu einem ${durationMin}-Minuten-Börsenduell (${BATTLE_MODES[mode].name}) heraus. Melde dich an, um anzunehmen.`);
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
    const mode = inv.mode ?? 'classic';
    const battle = {
      id: inv.id, a: a.id, b: b.id, aName: a.name, bName: b.name, mode, modeName: BATTLE_MODES[mode].name,
      startedAt: Date.now(), endsAt: Date.now() + inv.durationMin * 60_000, durationMin: inv.durationMin, status: 'running',
    };
    if (mode === 'classic') {
      battle.aStart = this.equity(a); battle.bStart = this.equity(b);
    } else {
      const rules = {};
      if (mode === 'longonly') rules.noShort = true;
      if (mode === 'picks') rules.symbols = [...this.stocks.keys()].sort(() => Math.random() - 0.5).slice(0, 3);
      for (const [pl, key] of [[a, 'aAcc'], [b, 'bAcc']]) {
        const acc = {
          id: `b:${battle.id}:${pl.id}`, owner: pl.id, battleId: battle.id, name: `${pl.name} (Battle)`,
          cash: CONFIG.battleCash, startCash: CONFIG.battleCash, positions: {}, realized: 0, fees: 0, trades: 0, rules,
        };
        this.battleAccounts.set(acc.id, acc);
        battle[key] = acc.id;
      }
      battle.aStart = battle.bStart = CONFIG.battleCash;
      battle.rules = rules;
    }
    this.battles.unshift(battle);
    if (this.battles.length > 500) this.battles.pop();
    this.log('battle', `Battle gestartet: ${a.name} vs. ${b.name} (${battle.modeName}, ${inv.durationMin} Min.)`);
    for (const pl of [a, b]) this.sendTo(pl.id, { type: 'battle', battle: this.battleView(battle) });
    return battle;
  }

  activeBattle(pid) { return this.battles.find((x) => x.status === 'running' && (x.a === pid || x.b === pid)); }

  #battleEquity(bt, side) {
    const acc = bt.mode === 'classic' ? this.players.get(bt[side]) : this.battleAccounts.get(bt[`${side}Acc`]);
    return acc ? this.equity(acc) : bt[`${side}Start`];
  }

  battleView(bt) {
    if (bt.status !== 'running') return bt;
    return { ...bt, aReturn: (this.#battleEquity(bt, 'a') / bt.aStart - 1) * 100, bReturn: (this.#battleEquity(bt, 'b') / bt.bStart - 1) * 100 };
  }

  myBattles(pid) {
    const active = this.activeBattle(pid);
    const accId = active && active.mode !== 'classic' ? (active.a === pid ? active.aAcc : active.bAcc) : null;
    return {
      active: active ? this.battleView(active) : null,
      account: accId && this.battleAccounts.get(accId) ? this.portfolio(this.battleAccounts.get(accId)) : null,
      invites: [...this.invites.values()].filter((i) => i.to === pid || i.from === pid),
      history: this.battles.filter((x) => x.status !== 'running' && (x.a === pid || x.b === pid)).slice(0, 20),
      modes: BATTLE_MODES,
    };
  }

  #closeBattleAccounts(bt) {
    for (const k of ['aAcc', 'bAcc']) {
      if (!bt[k]) continue;
      this.#cancelAllOfAccount(bt[k]);
      this.battleAccounts.delete(bt[k]);
    }
  }

  #annulBattle(bt, reason) {
    if (!bt || bt.status !== 'running') return;
    const v = this.battleView(bt);
    Object.assign(bt, { aReturn: v.aReturn, bReturn: v.bReturn, status: 'annulled', winner: null, reason });
    this.#closeBattleAccounts(bt);
    this.log('battle', `Battle annulliert: ${bt.aName} vs. ${bt.bName} – ${reason}`);
    for (const id of [bt.a, bt.b]) this.sendTo(id, { type: 'battleEnd', battle: bt });
  }

  #finishBattles() {
    for (const bt of this.battles) {
      if (bt.status !== 'running' || Date.now() < bt.endsAt) continue;
      const v = this.battleView(bt);
      bt.aReturn = v.aReturn; bt.bReturn = v.bReturn; bt.status = 'done';
      this.#closeBattleAccounts(bt);
      const a = this.players.get(bt.a); const b = this.players.get(bt.b);
      const diff = bt.aReturn - bt.bReturn;
      const score = Math.abs(diff) < 0.01 ? 0.5 : diff > 0 ? 1 : 0;
      bt.winner = score === 0.5 ? null : score === 1 ? bt.aName : bt.bName;
      if (a && b) {
        const k = 32; const ea = eloExpected(a.elo, b.elo);
        a.elo += k * (score - ea); b.elo += k * ((1 - score) - (1 - ea));
        if (score === 0.5) { a.battleStats.d++; b.battleStats.d++; }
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
      this.log('battle', `Battle beendet (${bt.modeName ?? 'Klassisch'}): ${bt.aName} (${bt.aReturn.toFixed(2)} %) vs. ${bt.bName} (${bt.bReturn.toFixed(2)} %) – ${bt.winner ? `Sieger: ${bt.winner}` : 'Unentschieden'}`);
    }
    for (const [id, inv] of this.invites) if (Date.now() - inv.ts > 10 * 60_000) this.invites.delete(id);
  }

  // ================================================================ Ranglisten & Saison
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

  endSeason() {
    const board = this.leaderboard().equity;
    this.hallOfFame.unshift({
      season: this.season.n, endedAt: Date.now(),
      top: board.slice(0, 10).map((r, i) => ({ rank: i + 1, name: r.name, returnPct: r.returnPct, equity: r.equity })),
    });
    board.slice(0, 3).forEach((r, i) => { const p = this.byName(r.name); if (p) this.unlock(p, ['season_gold', 'season_silver', 'season_bronze'][i]); });
    for (const bt of this.battles) if (bt.status === 'running') { bt.status = 'cancelled'; this.#closeBattleAccounts(bt); }
    for (const p of this.players.values()) this.#cancelAllOfAccount(p.id);
    for (const p of this.players.values()) {
      const ret = (this.equity(p) / CONFIG.startCash - 1) * 100;
      p.bestReturn = Math.max(p.bestReturn ?? 0, ret);
      Object.assign(p, this.#freshAccount());
      p.seasonsPlayed = (p.seasonsPlayed ?? 1) + 1;
      notify(p, 'season', `Saison ${this.season.n} beendet`, `Dein Endergebnis: ${ret.toFixed(2)} %. Saison ${this.season.n + 1} startet jetzt – alle starten wieder mit ${CONFIG.startCash.toLocaleString('de-DE')} €.`);
    }
    this.season = { n: this.season.n + 1, startedAt: Date.now(), endsAt: Date.now() + CONFIG.seasonDays * DAY };
    this.log('season', `Saison ${this.season.n} gestartet – alle Depots zurückgesetzt`);
    this.broadcast({ type: 'season', season: this.season });
  }

  // ================================================================ Admin
  adminPlayers() {
    return [...this.players.values()].map((p) => ({
      id: p.id, name: p.name, email: p.email, isAdmin: p.isAdmin, banned: p.banned, joined: p.joined, lastSeen: p.lastSeen,
      equity: this.equity(p), trades: p.trades, elo: Math.round(p.elo), achievements: p.achievements.length,
      shortValue: this.margin(p).short, compliance: p.compliance,
    }));
  }

  adminAction(action, { id, value } = {}) {
    const p = id ? this.players.get(id) : null;
    if (['reset', 'ban', 'unban', 'admin', 'delete', 'cash', 'clearCompliance'].includes(action) && !p) throw new Error('Spieler nicht gefunden');
    switch (action) {
      case 'reset': this.#cancelAllOfAccount(p.id); Object.assign(p, this.#freshAccount()); break;
      case 'ban': p.banned = true; this.#cancelAllOfAccount(p.id); break;
      case 'unban': p.banned = false; break;
      case 'admin': p.isAdmin = !!value; break;
      case 'cash': p.cash += Number(value) || 0; break;
      case 'clearCompliance': p.compliance = { cases: 0, warnings: 0, fines: 0, finedTotal: 0 }; break;
      case 'delete': this.#cancelAllOfAccount(p.id); this.players.delete(p.id); break;
      case 'endSeason': this.endSeason(); break;
      case 'centralBank': this.#centralBank(); break;
      case 'nextBill': this.#closeBillRound(); break;
      case 'earnings': { const s = this.stocks.get(value); if (!s) throw new Error('Unbekanntes Symbol'); s.fund.nextEarningsDay = this.day; this.#runFundamentals(s); break; }
      case 'news': {
        const v = value ?? {};
        this.addNews({ id: `admin-${Date.now()}`, title: String(v.title ?? '').slice(0, 200), source: 'Redaktion (Admin)', real: false,
          sentiment: clamp(Number(v.sentiment) || 0, -1, 1), sectors: [].concat(v.sectors ?? []).filter((x) => SECTORS[x]), ts: Date.now() });
        break;
      }
      case 'broadcast': this.broadcast({ type: 'announcement', text: String(value ?? '').slice(0, 300) }); break;
      default: throw new Error('Unbekannte Aktion');
    }
    return true;
  }

  // ================================================================ Simulation
  tick() {
    const dtYears = CONFIG.tickMs / CONFIG.dayMs / 252;
    const dtDays = CONFIG.tickMs / CONFIG.dayMs;
    stepMacro(this.macro, dtYears);
    for (const s of this.stocks.values()) {
      const sec = SECTORS[s.sector];
      // Volatilitäts-Clustering (GARCH(1,1)) mit fetten Rändern
      const L = s.vol ** 2 * dtYears;                  // langfristige Varianz je Tick
      s.h = clamp(s.h ?? L, L * 0.2, L * 30);
      let z = gauss();
      if (Math.random() < 0.0015) z *= rnd(3, 6);      // seltene Sprünge
      const eps = Math.sqrt(s.h) * z;
      s.h = L * 0.005 + 0.02 * eps * eps + 0.975 * s.h;
      // Drift: Stimmung, Konjunktur und langsamer Zug zum fundamentalen Wert (Halbwertszeit ~3 Handelstage)
      const fv = fundamentalValue(s, this.macro);
      const pull = (Math.LN2 / 3) * dtDays * Math.log(fv / s.fair);
      const drift = (this.macro.sectorMood[s.sector] * 0.8 + this.macro.sentiment * 0.4 + (this.macro.gdp - 1) * sec.gdpSens * 0.05) * dtYears;
      s.fair *= Math.exp(drift + pull - 0.5 * s.h + eps);
      s.refMid = 0.75 * s.fair + 0.25 * s.last;
      runBots(this, s, this.volNow(s), this.isHalted(s));
    }
    this.#reopenHalted();
    this.#processConditional();
    if (this.tickCount % 2 === 0) this.#checkMargins();
    if (this.tickCount % 5 === 0) this.#checkMarketHalt();
    if (Date.now() - this.dayStartedAt >= CONFIG.dayMs) this.#newDay();
    if (this.parliament && Date.now() >= this.parliament.endsAt) this.#closeBillRound();
    this.#finishBattles();
    if (Date.now() >= this.season.endsAt) this.endSeason();
    if (++this.tickCount % 5 === 0) {
      for (const p of this.players.values()) {
        const eq = this.equity(p);
        p.peakEquity = Math.max(p.peakEquity ?? eq, eq);
        for (const id of checkAchievements(p, eq, CONFIG.startCash)) this.unlock(p, id);
      }
    }
    if (this.tickCount % 300 === 0) this.regulator.cleanup();
  }

  /** aktuelle annualisierte Volatilität aus der GARCH-Varianz */
  volNow(s) {
    const dtYears = CONFIG.tickMs / CONFIG.dayMs / 252;
    return Math.sqrt((s.h ?? s.vol ** 2 * dtYears) / dtYears);
  }

  #newDay() {
    for (const s of this.stocks.values()) {
      recordBar({ symbol: s.symbol, day: this.day, ts: Date.now(), o: s.open, h: s.high, l: s.low, c: s.last, v: s.volume });
    }
    this.day++;
    this.dayStartedAt = Date.now();
    this.marketHaltLevel = 0;
    for (const s of this.stocks.values()) {
      s.prevClose = s.last; s.open = s.last; s.high = s.last; s.low = s.last; s.volume = 0; s.playerFlow = 0;
      for (const k in s.flow) s.flow[k] = 0;
    }
    // Leihgebühren für Leerverkäufe
    for (const acc of this.allAccounts()) {
      const short = this.margin(acc).short;
      if (short <= 0) continue;
      const fee = (short * CONFIG.borrowRate) / 252;
      acc.cash -= fee; acc.fees += fee; acc.realized -= fee;
      recordFill({ ts: Date.now(), owner: this.ownerOf(acc), account: acc.id, season: this.season.n, symbol: '-', side: 'fee', qty: 0, price: 0, fee, realized: -fee, kind: 'borrow' });
    }
    this.log('market', `Handelstag ${this.day} eröffnet`);
    for (const s of this.stocks.values()) { this.#runFundamentals(s); updateAnalysts(s, this.macro); }
    if (this.day % CONFIG.cbEveryDays === 0) this.#centralBank();
  }

  #runFundamentals(s) {
    for (const ev of dailyFundamentals(s, this.day, this.macro, CONFIG.quarterDays)) {
      if (ev.kind === 'earnings') {
        const q = ev.quarter;
        const beat = q.surprise >= 0;
        const move = clamp(q.surprise * 0.5 + ev.guidance * 0.8, -0.2, 0.2);
        s.fair *= 1 + move;
        s.h = (s.h ?? 0) * 4;                               // Unruhe nach den Zahlen
        if (Math.abs(move) > 0.02) startInstitutional(s, move > 0 ? 'buy' : 'sell', clamp(Math.abs(move) * 25, 0.5, 3));
        const title = `${s.name}: Gewinn je Aktie ${fmt(q.eps)} € – Erwartung ${fmt(q.est)} € ${beat ? 'übertroffen' : 'verfehlt'} (${q.surprise >= 0 ? '+' : ''}${(q.surprise * 100).toFixed(1)} %)${ev.dividend > 0 ? ` · Dividende ${fmt(ev.dividend)} €` : ''}`;
        this.addNews({ id: `earn-${Date.now()}-${s.symbol}`, title, source: 'Unternehmensmeldung', real: false, sentiment: clamp(q.surprise * 4, -1, 1), sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
      } else if (ev.kind === 'warning') {
        s.fair *= 1 - ev.cut * 0.8;
        s.h = (s.h ?? 0) * 3;
        startInstitutional(s, 'sell', 1.5);
        this.addNews({ id: `warn-${Date.now()}-${s.symbol}`, title: `Gewinnwarnung: ${s.name} senkt Prognose um ${(ev.cut * 100).toFixed(0)} %`, source: 'Unternehmensmeldung', real: false, sentiment: -0.8, sectors: [s.sector], symbol: s.symbol, affected: [s.symbol], ts: Date.now() }, false);
      } else if (ev.kind === 'exdiv') {
        this.#payDividend(s, ev.amount);
      }
    }
  }

  #payDividend(s, amount) {
    let holders = 0;
    for (const acc of this.allAccounts()) {
      const pos = acc.positions[s.symbol];
      if (!pos || pos.qty === 0) continue;
      const pay = pos.qty * amount;                  // Leerverkäufer müssen die Dividende ausgleichen
      acc.cash += pay; acc.realized += pay;
      holders++;
      const owner = this.ownerOf(acc);
      recordFill({ ts: Date.now(), owner, account: acc.id, season: this.season.n, symbol: s.symbol, side: 'div', qty: pos.qty, price: amount, fee: 0, realized: pay, kind: 'dividend' });
      this.sendTo(owner, { type: 'dividend', symbol: s.symbol, amount: pay });
      if (pay > 0 && !acc.owner) {
        const p = this.players.get(owner);
        p.dividendCount = (p.dividendCount ?? 0) + 1;
        if (p.dividendCount >= 5) this.unlock(p, 'dividend_5');
      }
    }
    // Dividendenabschlag: Kurs und fairer Wert fallen um die Ausschüttung
    s.fair = Math.max(0.5, s.fair - amount);
    s.last = Math.max(0.01, Math.round((s.last - amount) * 100) / 100);
    s.prevClose = Math.max(0.01, s.prevClose - amount);
    s.win = [];
    this.log('market', `${s.symbol} ex Dividende ${fmt(amount)} € (${holders} Spielerdepots)`);
  }

  #centralBank() {
    const d = centralBankDecision(this.macro);
    this.macro.rate = Math.max(0, +(this.macro.rate + d).toFixed(2));
    const txt = d === 0
      ? `Zentralbank belässt Leitzins bei ${this.macro.rate.toFixed(2)} %`
      : `Zentralbank ${d > 0 ? 'erhöht' : 'senkt'} Leitzins um ${Math.abs(d * 100)} Bp. auf ${this.macro.rate.toFixed(2)} %`;
    for (const s of this.stocks.values()) {
      s.fair *= 1 + SECTORS[s.sector].rateSens * d * 0.04;
      if (d !== 0) s.h = (s.h ?? 0) * 2;
    }
    this.macro.sentiment += -d * 0.3;
    this.addNews({ id: `cb-${Date.now()}`, title: txt, source: 'Zentralbank', real: false, sentiment: 0, sectors: [], ts: Date.now() }, false);
    this.log('policy', txt);
  }

  // ================================================================ News
  addNews(n, applyImpact = true) {
    this.news.unshift(n);
    if (this.news.length > 100) this.news.pop();
    if (applyImpact && n.sentiment) {
      const affected = [];
      for (const s of this.stocks.values()) {
        let impact = n.sentiment * 0.004 * CONFIG.newsImpact; // allgemeiner Marktimpuls
        if (n.sectors.includes(s.sector)) impact += n.sentiment * rnd(0.008, 0.025) * CONFIG.newsImpact;
        s.fair *= 1 + impact;
        s.h = (s.h ?? 0) + impact * impact * 0.5;             // Nachrichten erhöhen die Volatilität
        if (Math.abs(impact) > 0.005) affected.push(s.symbol);
        if (Math.abs(impact) > 0.015 && Math.random() < 0.5) startInstitutional(s, impact > 0 ? 'buy' : 'sell', Math.abs(impact) * 40);
      }
      for (const sec of n.sectors) this.macro.sectorMood[sec] = clamp(this.macro.sectorMood[sec] + n.sentiment * 0.3, -1, 1);
      this.macro.sentiment = clamp(this.macro.sentiment + n.sentiment * 0.1, -1, 1);
      n.affected = affected;
    }
    this.broadcast({ type: 'news', news: n });
  }

  // ================================================================ Parlament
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

  // ================================================================ Ansichten
  log(kind, text, extra = {}) {
    this.events.unshift({ kind, text, ts: Date.now(), ...extra });
    if (this.events.length > 200) this.events.pop();
    this.broadcast({ type: 'event', event: this.events[0] });
  }

  tickers() {
    return [...this.stocks.values()].map((s) => {
      const eps = epsTTM(s.fund);
      return {
        symbol: s.symbol, name: s.name, sector: s.sector, last: s.last, prevClose: s.prevClose,
        change: (s.last / s.prevClose - 1) * 100, high: s.high, low: s.low, volume: s.volume,
        bid: s.book.bestBid(), ask: s.book.bestAsk(), mcap: s.last * s.shares,
        vol: this.volNow(s), pe: eps > 0 ? s.last / eps : null, divYield: (s.fund.lastDividend * 4) / s.last,
        halted: this.isHalted(s) ? Math.max(s.haltedUntil, this.marketHaltUntil) : 0,
        earningsIn: s.fund.nextEarningsDay - this.day,
      };
    });
  }

  company(symbol) {
    const s = this.stocks.get(symbol);
    if (!s) throw new Error('Unbekanntes Wertpapier');
    const f = s.fund;
    const eps = epsTTM(f);
    const holders = [];
    let shortInterest = 0;
    for (const p of this.players.values()) {
      const q = p.positions[symbol]?.qty ?? 0;
      if (q > 0) holders.push({ name: p.name, qty: q, pct: (q / s.shares) * 100 });
      if (q < 0) shortInterest += -q;
    }
    holders.sort((a, b) => b.qty - a.qty);
    const totalFlow = Object.values(s.flow).reduce((a, b) => a + b, 0) + s.playerFlow;
    return {
      symbol, name: s.name, sector: s.sector, sectorName: SECTORS[s.sector].name, desc: s.desc, founded: s.founded, hq: s.hq, employees: s.employees,
      last: s.last, shares: s.shares, mcap: s.last * s.shares, vol: this.volNow(s), baseVol: s.vol, growth: s.growth,
      epsTTM: eps, pe: eps > 0 ? s.last / eps : null, sectorPe: SECTORS[s.sector].pe,
      payout: payoutOf(s), lastDividend: f.lastDividend, divYield: (f.lastDividend * 4) / s.last,
      pendingDividend: f.pendingDividend, exDivDay: f.exDivDay,
      consensus: f.consensus, nextEarningsDay: f.nextEarningsDay, day: this.day, quarters: f.quarters.slice(-8),
      analysts: f.analysts, fairValue: fundamentalValue(s, this.macro),
      holders: holders.slice(0, 10), shortInterest,
      flow: Object.fromEntries(Object.entries(s.flow).map(([k, v]) => [k, { ...ARCHETYPES[k], qty: v, pct: totalFlow ? v / totalFlow : 0 }])),
      playerFlow: { qty: s.playerFlow, pct: totalFlow ? s.playerFlow / totalFlow : 0 },
      halted: this.isHalted(s) ? Math.max(s.haltedUntil, this.marketHaltUntil) : 0,
      dailyBars: dailyBars(symbol, 60),
    };
  }

  journal(p) { return { rows: journal(p.id, this.season.n), stats: journalStats(p.id, this.season.n) }; }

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
      marketHalt: Date.now() < this.marketHaltUntil ? this.marketHaltUntil : 0,
    };
  }

  snapshot() {
    return {
      savedAt: Date.now(), day: this.day, season: this.season, hallOfFame: this.hallOfFame,
      battles: this.battles.slice(0, 500), macro: this.macro, events: this.events, news: this.news.slice(0, 50),
      players: Object.fromEntries(this.players), battleAccounts: Object.fromEntries(this.battleAccounts),
      condOrders: this.condOrders, nextCondId: this.nextCondId, cases: this.cases.slice(0, 300),
      stocks: Object.fromEntries([...this.stocks.values()].map((s) => [s.symbol, {
        fair: s.fair, last: s.last, prevClose: s.prevClose, h: s.h, fund: s.fund, candles: s.candles.slice(-300),
      }])),
    };
  }
}
