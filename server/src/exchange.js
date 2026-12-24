// Börsenmechanik: Orderannahme & Risikoprüfung, fortlaufender Handel mit Preiskorridoren,
// Auktionen (Eröffnung, Schluss, Volatilitätsunterbrechung), bedingte Orders (Stop, Trailing, OCO, Bracket),
// Abrechnung mit Maker/Taker-Gebühren, Market Impact, Margin, Wertpapierleihe mit Rückrufen.
import { roundTick, tickOf, MIN_TICK } from './orderbook.js';
import { onTick, tickError } from '../public/js/ticksize.js';
import { applyFill } from './accounts.js';
import { rnd, clamp, fmt, pushFront } from './util.js';
import { runBots, auctionLadder, mmSkew } from './bots.js';
/** Wertarten, deren Eröffnungstaxe ohne Umsatz den Lagerabschlag des Market Makers enthält (wie seine Quotes im Handel) */
const SKEW_TAXE = new Set(['commodity', 'fx', 'bond', 'stock', 'etf']);
import { VIOLATIONS } from './regulator.js';
import { checkCryptoBuy, cryptoFillOk } from './cryptocap.js';
import { gapPct, quoteFair, mmMid } from './offex.js';
import { candleCap } from './candlecap.js';

const DAY = 86_400_000;
const ORDER_TYPES = new Set(['limit', 'market', 'stop', 'stoplimit', 'takeprofit', 'trailing']);
const COND_TYPES = new Set(['stop', 'stoplimit', 'takeprofit', 'trailing']);
const TIFS = new Set(['day', 'gtc', 'gtd', 'ioc', 'fok']);
export const COND_LABEL = { stop: 'Stop-Loss', stoplimit: 'Stop-Limit', takeprofit: 'Take-Profit', trailing: 'Trailing-Stop' };
/** Grenzen des Korridorfaktors nach Volatilität (corridorScale): ruhige Werte höchstens halb so eng, unruhige Phasen höchstens doppelt so weit */
export const CORRIDOR_SCALE = [0.5, 2];
/** Preisschutz der Bot-Orders (marketable Limit, IOC): höchstens so weit über den besten Briefkurs bzw. unter den Geldkurs */
export const BOT_PRICE_PROTECT = 0.01;
/** aktuelle Spanne des Market Makers (Anteil der Mitte), 0 ohne Quotes */
const mmSpread = (s) => (s.mmState?.mid > 0 && s.mmState.half > 0 ? (2 * s.mmState.half) / s.mmState.mid : 0);
export const isBot = (id) => typeof id === 'string' && id.startsWith('bot:');
/** Markttiefe in € als Maßstab für den Kursimpuls */
// Markttiefe (€) für den Market Impact; Small Caps (s.liq < 1) sind dünner – dieselbe Order bewegt den Kurs stärker
export const depthNotional = (s) => Math.max(2e5 * (s.liq ?? 1), s.price * s.shares * 2e-5);

export const publicOrder = (o) => ({
  id: o.id, symbol: o.symbol, side: o.side, type: o.type, price: o.price, qty: o.qty, filled: o.filled, ts: o.ts,
  status: o.status, tif: o.tif, expireAt: o.expireAt ?? null, peak: o.peak ?? null,
});

export class Exchange {
  /** Zwischenspeicher: Werte mit wartenden Bracket-Beinen (#dropOrphans) */
  #pend = null;
  constructor(g) {
    this.g = g;
    this.condOrders = [];
    this.nextCondId = 1;
    this.pendingTrades = [];
    this.marketHaltLevel = 0;
  }
  get cfg() { return this.g.cfg; }
  now() { return this.g.clock.now(); }

  // ================================================================ Status
  /** 'continuous' | 'vola' | 'call' (Eröffnung/Schluss) | 'closed' (Vorbörse/Nacht) */
  status(s) {
    if (s.delisted) return 'closed';          // von der Börse genommen (delist.js): kein Handel, keine Auktion
    if (s.allDay) return s.volaEndsAt ? 'vola' : 'continuous';      // Krypto: rund um die Uhr
    const ph = this.g.market.phase;
    if (ph === 'opening' || ph === 'closing') return 'call';
    if (ph !== 'continuous') return 'closed';
    return s.volaEndsAt ? 'vola' : 'continuous';
  }
  isContinuous(s) { return this.status(s) === 'continuous'; }
  allDay() { return [...this.g.stocks.values()].filter((s) => s.allDay); }

  // ================================================================ Reservierungen & Risiko
  reserved(acc) {
    let cash = 0, shortNotional = 0, count = 0;
    const sellQty = {};
    for (const s of this.g.stocks.values()) {
      const list = s.book.openOrdersOf(acc.id);
      if (!list.length) continue;
      count += list.length;
      let sq = 0;
      for (const o of list) {
        const rest = o.qty - o.filled;
        if (o.side === 'buy') cash += rest * (o.price ?? s.last * 1.1) * (1 + this.cfg.feeRate) + (o.meta?.fixedPaid ? 0 : this.cfg.fixedFee);
        else sq += rest;
      }
      if (sq) {
        sellQty[s.symbol] = sq;
        const long = Math.max(0, acc.positions[s.symbol]?.qty ?? 0);
        shortNotional += Math.max(0, sq - long) * s.last;
      }
    }
    cash += this.g.ipo?.hold(acc) ?? 0;   // Zeichnungen für Börsengänge
    cash += this.g.holdings?.hold(acc) ?? 0;   // reserviert für ein laufendes Pflichtangebot (holdings.js)
    cash += this.g.agm?.hold?.(acc) ?? 0;   // Kautionen laufender Stimmpakte (agmsocial.js)
    return { cash, sellQty, shortNotional, count };
  }

  condCount(acc) { return this.condOrders.filter((c) => c.accountId === acc.id).length; }

  #checkLock(acc, s, side) {
    if (!acc.locked) return;
    const pos = acc.positions[s.symbol]?.qty ?? 0;
    if ((side === 'buy' && pos >= 0) || (side === 'sell' && pos <= 0)) {
      throw new Error('Depot gesperrt: Eigenkapital ist negativ – nur das Abbauen von Positionen ist erlaubt');
    }
  }

  #checkRisk(acc, s, { side, type, qty, price }, res) {
    const g = this.g, cfg = this.cfg;
    const m = g.margin(acc);
    const px = type === 'limit' ? price : (side === 'buy' ? s.book.bestAsk() : s.book.bestBid()) ?? s.last;
    const pos = acc.positions[s.symbol]?.qty ?? 0;
    if (side === 'buy') {
      const cover = Math.min(qty, Math.max(0, -pos));
      const fr = this.#takerRate(acc, qty * px);
      const need = (qty - cover) * px * 1.02 * (1 + fr) + cover * px * fr + cfg.fixedFee;
      if (qty > cover && need > m.buyingPower - res.cash + 1e-6) throw new Error('Nicht genug Kaufkraft (Leerverkaufserlöse sind als Sicherheit gebunden)');
      if (qty === cover && cover * px > acc.cash - res.cash + 1e-6) throw new Error('Nicht genug Guthaben zum Eindecken');
      checkCryptoBuy(g, acc, s, qty - cover, px);   // Krypto-Grenze (cryptocap.js)
    } else {
      const off = acc.owner ? null : g.corp?.offers.find((x) => x.target === s.symbol);
      const tendered = off ? (off.tenders?.[acc.id] ?? 0) + (off.rival?.tenders?.[acc.id] ?? 0) : 0;   // angediente Aktien sind gesperrt (auch beim Gegenbieter)
      const have = Math.max(0, pos) - (res.sellQty[s.symbol] ?? 0) - tendered;
      const shortQty = qty - Math.max(0, have);
      if (shortQty > 0) {
        if (s.noShort) throw new Error(`${s.name} kann nicht leerverkauft werden`);
        if (!cfg.shortingEnabled) throw new Error('Leerverkäufe sind derzeit deaktiviert');
        if (acc.rules?.noShort) throw new Error(acc.kind === 'fund' ? 'Clan-Fonds dürfen keine Leerverkäufe tätigen' : 'In diesem Battle-Modus sind Leerverkäufe nicht erlaubt');
        const left = m.shortCapacity - res.shortNotional;
        if (shortQty * px > left + 1e-6) {
          throw new Error(`Margin reicht nicht: max. ${fmt(Math.max(0, left))} € zusätzliches Short-Volumen (${Math.round(cfg.initialMargin * 100)} % Sicherheitsleistung, offene Orders eingerechnet)`);
        }
        if (shortQty > this.lendAvailable(s)) throw new Error(`Leihpool für ${s.symbol} erschöpft (hard to borrow) – derzeit max. ${this.lendAvailable(s)} Stück leihbar`);
      }
    }
  }

  // ================================================================ Orders
  /**
   * Order eines Spielers. type: limit | market | stop | stoplimit | takeprofit | trailing
   * tif: day | gtc | gtd | ioc | fok · peak: Iceberg · bracket: {stopTrigger|trailPct, tpTrigger} · oco: {trigger}
   */
  place(p, o) {
    if (o.venue === 'evening') return this.placeEvening(p, o);
    const g = this.g, cfg = this.cfg;
    const acc = g.resolveAccount(p, o.account, o.accountId);
    const s = g.stocks.get(o.symbol);
    if (!s) throw new Error('Unbekanntes Wertpapier');
    if (s.delisted) throw new Error(g.delist.error(s));
    if (s.firm) g.firm?.checkOrder(p, s);   // Insiderregeln der Spielerfirmen (firm.js)
    if (!['buy', 'sell'].includes(o.side)) throw new Error('Ungültige Seite');
    const type = o.type ?? 'limit';
    if (!ORDER_TYPES.has(type)) throw new Error('Ungültiger Ordertyp');
    if (acc.rules?.symbols && !acc.rules.symbols.includes(s.symbol)) throw new Error(`Im Battle nur erlaubt: ${acc.rules.label ?? acc.rules.symbols.join(', ')}`);
    const qty = Math.floor(Number(o.qty));
    if (!(qty >= 1 && qty <= 1_000_000)) throw new Error('Ungültige Stückzahl');
    let price = null;
    if (type === 'limit' || type === 'stoplimit') {
      price = Number(o.price);
      if (!(price > 0) || !Number.isFinite(price)) throw new Error('Ungültiges Limit');
      // Kursraster nach Preis (ticksize.js): unter 10 € 0,001, bis unter 50 € 0,005, sonst 0,01 €
      if (!onTick(price)) throw new Error(tickError(price));
      price = roundTick(price);   // Gleitkomma-Reste entfernen
      if (Math.abs(price / s.last - 1) > 0.2) throw new Error('Limit weicht mehr als 20 % vom Kurs ab');
    }
    this.#checkLock(acc, s, o.side);
    // Clan-Fonds (clubs.js): Zugriff, Mandat und größte Einzelposition; nach dem Platzieren Vorlaufhandel prüfen
    const fund = acc.kind === 'fund' ? g.clubs.checkFundOrder(p, acc, s, o.side, qty, price ?? (o.side === 'buy' ? s.book.bestAsk() : s.book.bestBid()) ?? s.last) : null;
    g.gov?.checkTrade(p, s, o.side, acc, qty);
    g.holdings?.checkOrder(p, acc, s, o.side, qty, price ?? s.book.bestAsk() ?? s.last, o);   // 30 %: Pflichtangebot bestätigen
    // vorgemerkt: Hauptdepot, Börse für diesen Wert gerade nicht im fortlaufenden Handel (Tagesaufgabe „Order vormerken“)
    const collected = acc === p && !s.allDay && !this.isContinuous(s);
    if (COND_TYPES.has(type)) {
      const r = this.#placeConditional(p, acc, s, { ...o, type, qty, price });
      if (collected) g.prog.event(p, 'preorder');
      if (fund) g.clubs.noteFundOrder(p, acc, s, o.side, qty);
      return r;
    }

    let tif = TIFS.has(o.tif) ? o.tif : 'day';
    // Einstieg: Die erste vorgemerkte Order eines neuen Spielers gilt bis zur Ausführung statt nur bis Handelsschluss –
    // sonst verfiel jede zweite erste Order ungesehen (Folge: Fehlschlag statt Rückmeldung)
    if (acc === p && p.onb && !p.onb.firstOrder && !p.rival) {
      p.onb.firstOrder = this.now();
      if (collected && tif === 'day') tif = 'gtc';
    }
    const now = this.now();
    let expireAt = null;
    if (tif === 'gtd') {
      expireAt = typeof o.expireAt === 'number' ? o.expireAt : Date.parse(`${o.expireAt}T23:59:59`);
      if (!(expireAt > now && expireAt < now + 90 * DAY)) throw new Error('Gültig bis: Datum innerhalb der nächsten 90 Tage wählen');
    }
    if (tif === 'gtc') expireAt = now + 90 * DAY;
    let peak = null;
    if (o.peak) {
      peak = Math.floor(Number(o.peak));
      if (type !== 'limit') throw new Error('Iceberg-Orders nur als Limit-Order');
      if (!(peak >= 1 && peak < qty)) throw new Error('Iceberg: sichtbare Spitze muss kleiner als die Gesamtmenge sein');
    }
    if ((tif === 'ioc' || tif === 'fok') && !this.isContinuous(s)) throw new Error('IOC/FOK sind nur im fortlaufenden Handel möglich');
    const res = this.reserved(acc);
    if (res.count + this.condCount(acc) >= cfg.maxOpenOrders) throw new Error(`Maximal ${cfg.maxOpenOrders} offene Orders je Depot`);
    const bracket = o.bracket ? this.#validateBracket(s, o.side, o.bracket, type === 'limit' ? price : s.last) : null;

    const order = this.#placeNow(acc, s, { side: o.side, type, qty, price, tif, expireAt, peak, meta: bracket ? { bracket: true } : {} }, { res });
    if (bracket) this.#attachBracket(p, acc, s, order, bracket);
    this.#countOrder(acc);
    if (type === 'limit') g.prog.event(p, 'limit');   // geführter Einstieg: erste Limit-Order
    if (collected) g.prog.event(p, 'preorder');
    if (fund) g.clubs.noteFundOrder(p, acc, s, o.side, qty);
    return publicOrder(order);
  }

  // ================================================================ Abend- & Wochenendhandel
  /** Kurs des Market Makers nach Börsenschluss (nur im Abend-/Wochenendfenster, nicht für Krypto) */
  eveningQuote(s) {
    const after = this.g.afterHours();
    if (!after || s.allDay || s.delisted) return null;
    // Mitte wie in der Eröffnungsauktion (fairer Wert mit Kursimpuls des Tages) plus eigener Abenddruck: so schließt die
    // Quote an den Schluss an, und die Indikation (offex.js) zeigt denselben Kurs, den die Eröffnung ohne Orders hätte
    const mid = mmMid(s);
    // Small Caps (s.liq < 1): breitere Spanne und kleinere Höchststückzahl beim Market Maker
    const liq = s.liq ?? 1;
    const half = this.cfg.eveningSpread * (1 + 2 * this.g.econ.volNow(s)) * (after === 'weekend' ? 1.5 : 1) / Math.sqrt(liq);
    const bid = roundTick(mid * (1 - half)), ask = Math.max(roundTick(mid * (1 + half)), roundTick(bid + tickOf(bid)));
    return { bid, ask, mid: roundTick(mid), maxQty: Math.max(1, Math.floor((this.cfg.eveningMaxOrder * liq) / ask)), venue: after };
  }

  /** Order im Abendhandel: sofort gegen den Market Maker (oder gar nicht) */
  placeEvening(p, o) {
    const g = this.g, cfg = this.cfg;
    const acc = g.resolveAccount(p, o.account, o.accountId);
    const s = g.stocks.get(o.symbol);
    if (!s) throw new Error('Unbekanntes Wertpapier');
    if (s.delisted) throw new Error(g.delist.error(s));
    if (s.allDay) throw new Error(`${s.name} handelt ohnehin rund um die Uhr – bitte normal ordern`);
    if (s.firm) g.firm?.checkOrder(p, s);   // Insiderregeln der Spielerfirmen (firm.js)
    const q = this.eveningQuote(s);
    if (!q) throw new Error('Abendhandel ist gerade nicht geöffnet');
    if (!['buy', 'sell'].includes(o.side)) throw new Error('Ungültige Seite');
    if (acc.rules?.symbols && !acc.rules.symbols.includes(s.symbol)) throw new Error(`Im Battle nur erlaubt: ${acc.rules.label ?? acc.rules.symbols.join(', ')}`);
    const qty = Math.floor(Number(o.qty));
    if (!(qty >= 1)) throw new Error('Ungültige Stückzahl');
    if (qty > q.maxQty) throw new Error(`Im Abendhandel höchstens ${q.maxQty} Stück je Order (bis ${fmt(cfg.eveningMaxOrder)} €)`);
    const px = o.side === 'buy' ? q.ask : q.bid;
    if (o.type === 'limit') {
      const lim = Number(o.price);
      if (!(lim > 0)) throw new Error('Ungültiges Limit');
      if (!onTick(lim)) throw new Error(tickError(lim));
      if (o.side === 'buy' ? px > lim + 1e-9 : px < lim - 1e-9) throw new Error(`Market Maker ${o.side === 'buy' ? 'verkauft' : 'kauft'} nur zu ${fmt(px)} € – dein Limit ${fmt(lim)} € wird nicht erreicht. Wähle ein Limit ${o.side === 'buy' ? 'ab' : 'bis'} ${fmt(px)} € oder „Für Eröffnung vormerken“ – dann wartet die Order auf die Eröffnungsauktion.`);
    } else if (o.type && o.type !== 'market') throw new Error('Im Abendhandel nur Market- oder Limit-Orders');
    this.#checkLock(acc, s, o.side);
    const fund = acc.kind === 'fund' ? g.clubs.checkFundOrder(p, acc, s, o.side, qty, px) : null;   // Clan-Fonds: Mandat (clubs.js)
    g.gov?.checkTrade(p, s, o.side, acc, qty);
    g.holdings?.checkOrder(p, acc, s, o.side, qty, px, o);
    this.#checkRisk(acc, s, { side: o.side, type: 'limit', qty, price: px }, this.reserved(acc));
    if (fund) g.clubs.noteFundOrder(p, acc, s, o.side, qty);
    g.derivs?.touch(g.ownerOf(acc), s.symbol, s.last);   // Hebelprodukte: Kurs vor dem eigenen Handel (Manipulationsschutz)
    const ts = this.now();
    const mine = { id: `e${ts.toString(36)}${Math.floor(Math.random() * 1e4)}`, ownerId: acc.id, group: g.ownerOf(acc), side: o.side, type: 'evening', price: px, qty, filled: qty, meta: {} };
    const mm = { ownerId: 'bot:mm', meta: {} };
    const buy = o.side === 'buy';
    this.#settle(s, { qty, price: px, ts, buyerId: buy ? acc.id : 'bot:mm', sellerId: buy ? 'bot:mm' : acc.id, bo: buy ? mine : mm, so: buy ? mm : mine, aggressor: o.side, evening: true });
    // dünner Markt: der Market Maker verschiebt seinen Kurs spürbar
    const sign = buy ? 1 : -1;
    s.eveImp = clamp((s.eveImp ?? 0) + (sign * 2 * cfg.impactPerDepth * qty * px) / depthNotional(s), -0.1, 0.1);
    // Kurs = Preis dieses Abschlusses (#settle), außerbörslich bis zur nächsten Eröffnung (offex.js); die Quote folgt eveImp
    s.ah = { venue: q.venue, ts };
    // Mitte des Market Makers zum Abschluss an der Kerze merken (Feld m, nur außerbörsliche Kerzen): der Tageschart zeigt
    // damit die Linie „Mitte“, an der das Depot abends bewertet wird (offex.js markPrice) – ein eigener Kauf zum Brief
    // liest sich so nicht als Kurssprung
    const cdl = s.candles[s.candles.length - 1];
    if (cdl && cdl.t <= ts) cdl.m = q.mid;
    this.#countOrder(acc);
    const pl = g.players.get(g.ownerOf(acc));
    if (pl) g.prog.event(pl, 'evening');
    if (pl && o.type === 'limit') g.prog.event(pl, 'limit');   // geführter Einstieg: Limit-Order zählt auch abends/am Wochenende
    return { id: mine.id, symbol: s.symbol, side: o.side, type: 'evening', qty, filled: qty, price: px, status: 'filled', venue: q.venue };
  }

  /**
   * Takt im Abendhandel: Market-Maker-Druck klingt ab. Die Quote folgt dem fairen Wert, der Kurs (s.last) aber nur echten
   * Abschlüssen – kein Kurs ohne Handel (offex.js). Früher lief s.last hier mit der Quote mit.
   */
  #eveningTick(dtMs) {
    const k = Math.exp((-Math.LN2 * dtMs) / (this.g.clock.turbo ? 20_000 : 1_800_000));
    for (const s of this.g.stocks.values()) if (!s.allDay) s.eveImp = (s.eveImp ?? 0) * k;
  }

  /**
   * Nach der Eröffnungsauktion (game/day.js openMarket): Abendkurse sind erledigt. Bedingte Orders prüft der nächste Takt
   * (im selben Spieltakt, nachdem die Market Maker das Buch gefüllt haben – sonst fände der Stop kein Gegenüber) mit dem
   * Eröffnungskurs; ausgelöste Stops nennen dann die Eröffnungslücke gegenüber ihrem Auslöser. Bleibt ein Wert nach der
   * Auktion zunächst unterbrochen (Volatilitätsunterbrechung bei großer Lücke), gilt seine erste fortlaufende Prüfung als
   * Eröffnung (openPending).
   */
  onOpen() {
    this.openPending = new Set();
    for (const s of this.g.stocks.values()) if (!s.allDay) { s.ah = null; this.openPending.add(s.symbol); }
    this.openCheck = true;
  }

  #countOrder(acc) {
    const st = this.#dayStats(acc);
    st.orders++;
    acc.seasonOrders = (acc.seasonOrders ?? 0) + 1;   // Saisonrückblick
  }

  #dayStats(acc) {
    const d = this.g.day;
    if (!acc.dayStats || acc.dayStats.day !== d) acc.dayStats = { day: d, orders: 0, cancels: 0, fills: 0 };
    return acc.dayStats;
  }

  /**
   * Umsatzzuschlag: der Teil des Tagesumsatzes jenseits von turnoverFree × Depotwert (Stand vor der ersten Ausführung des
   * Tages) kostet zusätzlich turnoverFee. Trifft nur Dauerquotierer, die ihr Depot am Tag viele Male umschlagen
   * (docs/BALANCING.md, Abschnitt 68). → Umsatz über der Freigrenze in €
   */
  turnoverOver(acc, notional) {
    const { turnoverFree: free, turnoverFee: rate } = this.cfg;
    if (!(rate > 0) || !(free > 0)) return 0;
    const st = this.#dayStats(acc);
    st.base ??= Math.max(1000, this.g.equity(acc));
    return Math.min(notional, Math.max(0, (st.turn ?? 0) + notional - free * st.base));
  }
  /** Taker-Satz für Kaufkraftprüfungen, mit Zuschlag, wenn die Order die Freigrenze überschreitet */
  #takerRate(acc, notional) { return this.cfg.feeRate + (this.turnoverOver(acc, notional) > 0 ? this.cfg.turnoverFee : 0); }

  #placeNow(acc, s, spec, { force = false, res } = {}) {
    if (!force) this.#checkRisk(acc, s, spec, res ?? this.reserved(acc));
    this.g.derivs?.touch(this.g.ownerOf(acc), s.symbol, s.last);   // Hebelprodukte: Kurs vor dem eigenen Handel (Manipulationsschutz)
    const base = { ownerId: acc.id, group: this.g.ownerOf(acc), ...spec };
    this.g.markDirty(acc);
    if (!this.isContinuous(s)) {
      if (spec.tif === 'ioc' || spec.tif === 'fok') throw new Error('IOC/FOK sind nur im fortlaufenden Handel möglich');
      return s.book.addResting(base); // Auktion/Vorbörse: sammeln
    }
    return this.#submitContinuous(s, base, force).order;
  }

  /**
   * Breite des Preiskorridors eines Werts im Verhältnis zu den eingestellten Korridoren (docs/BALANCING.md, Abschnitt 63),
   * mit corridorVolRef > 0 aus drei Teilen:
   *  – ruhige Werte enger: Grundvola × Markt-Vola unter corridorVolRef → bis zur Hälfte (Anleihen, Dollar, ruhige Versorger);
   *  – unruhige Phase weiter: liegt die aktuelle Vola über dem Doppelten der eigenen Grundvola (Vola-Cluster nach Nachrichten,
   *    Zahlen, Krisen), wächst der Korridor mit, höchstens auf das Doppelte;
   *  – Krypto wie bisher mit corridorMult (2,5).
   * Bewusst nicht weiter für normal unruhige Nebenwerte: Ein Korridor nach der vollen Vola nahm alle Unterbrechungen weg, auch
   * die nach echten Nachrichtensprüngen (Messung 0,05 je Tag). Zusätzlich hält der dynamische Korridor Abstand zur Spanne des
   * Market Makers (corridor). corridorVolRef = 0: feste Korridore, nur Krypto mit corridorMult (bisheriges Verhalten).
   */
  corridorScale(s) {
    const mult = s.corridorMult ?? 1, ref = Number(this.cfg.corridorVolRef) || 0;
    if (!(ref > 0)) return mult;
    const v = this.g.econ?.volNow?.(s) ?? s.vol;
    if (!(v > 0) || !(s.vol > 0)) return mult;
    const calm = clamp(v / ref, CORRIDOR_SCALE[0], 1), wild = clamp(v / (2 * s.vol), 1, CORRIDOR_SCALE[1]);
    return mult * calm * wild;
  }

  /** Preiskorridor {lo, hi} (dazu statische Grenzen sLo/sHi und Bezug ref) für den fortlaufenden Handel */
  corridor(s) {
    // Folgeunterbrechungen kurz hintereinander: Korridor schrittweise weiter (bis 4-fach), damit der Kurs zum fairen Wert
    // aufschließen kann, statt nach jeder Auktion sofort wieder anzuschlagen
    const c = this.cfg, k = this.corridorScale(s) * Math.min(4, 1 + 0.75 * (s.volaStreak ?? 0));
    const ref = s.refAuction ?? s.last;
    // dynamischer Korridor mindestens so weit, dass ein Kauf nach einem Verkauf zum Geldkurs (Spanne) samt Preisschutz der
    // Bot-Orders (1 %) ihn nicht reißt: Unternehmensanleihen mit hohem Risikoaufschlag quotieren 1–2 % breit (credit.mmWiden);
    // der statische nie enger als der dynamische
    const floor = Number(c.corridorVolRef) > 0 ? 2 * mmSpread(s) + BOT_PRICE_PROTECT : 0;
    const dyn = Math.max(c.dynamicCorridor * k, floor), stat = Math.max(c.staticCorridor * k, floor);
    const sLo = ref * (1 - stat), sHi = ref * (1 + stat);
    const dLo = s.last * (1 - dyn), dHi = s.last * (1 + dyn);
    return { lo: Math.max(sLo, dLo), hi: Math.min(sHi, dHi), sLo, sHi, ref };
  }

  #submitContinuous(s, o, force = false) {
    const { lo, hi, sLo, sHi, ref } = this.corridor(s);
    s.midBefore = s.book.mid() ?? s.last;
    const last0 = s.last;
    const r = s.book.submit(o, { canFill: this.#canFill(s, force), lo, hi });
    for (const t of r.trades) this.#settle(s, t);
    // Das Buch kann ruhende Spielerorders streichen (Selbsthandel, nicht mehr gedeckt): wartende Bracket-Beine mitnehmen
    this.#dropOrphans(s);
    if (r.stopped) {
      // Preis läge außerhalb des Korridors → Volatilitätsunterbrechung, Rest geht in die Auktion
      const ord = r.order;
      if (ord.status !== 'filled' && ord.type === 'market' && ord.tif !== 'ioc' && ord.tif !== 'fok' && !isBot(ord.ownerId)) {
        r.order = s.book.addResting({ ...ord });
      }
      // Art: statischer Korridor (gegenüber der letzten Auktion) oder dynamischer (gegenüber dem letzten Trade) – für Diagnose und Messung
      const px = r.stopPx;
      const kind = px != null && (px < sLo || px > sHi) ? 'statisch' : 'dynamisch';
      this.startVola(s, `Preiskorridor verletzt (${fmt(lo)}–${fmt(hi)} €)`, 1, { kind, px, last: last0, ref, mid: s.midBefore, bot: isBot(ord.ownerId) ? String(ord.ownerId).split(':')[1] : 'spieler' });
    }
    return r;
  }

  /**
   * Risikoprüfung pro Teilausführung. Liefert true oder die Seite, deren Order nicht (mehr) gedeckt ist.
   * Abgerechnet wird erst nach dem Abgleich (submit/uncross) – deshalb merkt sich die Prüfung, was ein Konto in diesem
   * Abgleich schon gekauft bzw. leerverkauft hat, sonst würde jede Teilausführung gegen denselben alten Kontostand
   * geprüft (mehrere ruhende Orders eines Kontos, eine Order, die durch viele Preisstufen läuft). dry: nur prüfen.
   * Je Konto: qty (Bestandsänderung), spend (Cash), bp (verbrauchte Kaufkraft), short (neuer Short-Wert).
   */
  #canFill(s, force) {
    const g = this.g, cfg = this.cfg;
    // je Konto {qty, spend, short} – erst bei der ersten Spielerausführung angelegt (Bot-Quotes laufen ohne)
    let real = null, dryRun = null;
    const lent = { real: 0, dry: 0 };
    return (tk, mk, qty, px, dry = false) => {
      const k = dry ? 'dry' : 'real';
      const buyer = tk.side === 'buy' ? tk : mk;
      const seller = tk.side === 'buy' ? mk : tk;
      let bAcc = null, sAcc = null, spend = 0, bp = 0, newShort = 0;
      if (isBot(buyer.ownerId) && isBot(seller.ownerId)) return true;
      const led = dry ? (dryRun ??= new Map()) : (real ??= new Map());
      if (!isBot(buyer.ownerId)) {
        bAcc = g.account(buyer.ownerId);
        if (!bAcc) return 'buy';
        const d = led.get(bAcc.id);
        const pos = (bAcc.positions[s.symbol]?.qty ?? 0) + (d?.qty ?? 0);
        const cover = Math.min(qty, Math.max(0, -pos));
        const fr = this.#takerRate(bAcc, qty * px);
        spend = qty * px * (1 + fr);
        // Kaufkraft (Cash − Short-Wert): Eindecken kostet Cash, gibt aber den Short-Wert frei – zählt nur mit dem Aufpreis
        bp = (qty - cover) * px * (1 + fr) + cover * Math.max(0, px * (1 + fr) - s.last);
        if (!(buyer === tk && force)) {
          if (qty > cover) {
            const m = g.margin(bAcc);
            if ((qty - cover) * px * (1 + fr) > m.buyingPower - (d?.bp ?? 0) + 1e-6) return 'buy';
          } else if (bAcc.cash - (d?.spend ?? 0) + 1e-6 < spend) return 'buy';
        }
        // Krypto-Grenze auch bei der Ausführung (ruhende Kauf-Limits, ausgelöste Stopps): sonst wird die Order gestrichen
        if (qty > cover && s.kind === 'crypto' && !cryptoFillOk(g, bAcc, s, qty - cover, px, d?.qty ?? 0)) {
          if (!dry) this.#cryptoCancelNote(buyer, s);
          return 'buy';
        }
      }
      if (!isBot(seller.ownerId)) {
        sAcc = g.account(seller.ownerId);
        if (!sAcc) return 'sell';
        const d = led.get(sAcc.id);
        const pos = (sAcc.positions[s.symbol]?.qty ?? 0) + (d?.qty ?? 0);
        newShort = Math.max(0, qty - Math.max(0, pos));
        if (newShort > 0 && !(seller === tk && force)) {
          if (!cfg.shortingEnabled || sAcc.rules?.noShort || sAcc.locked) return 'sell';
          const m = g.margin(sAcc);
          if (m.short + (d?.short ?? 0) + newShort * px > (Math.max(0, m.equity) / cfg.initialMargin) * 1.05) return 'sell';
          if (newShort > this.lendAvailable(s) - lent[k]) return 'sell';
        }
      }
      // vormerken (Käufe kosten Geld; Verkaufserlöse zählen erst nach der Abrechnung)
      if (bAcc) { const d = led.get(bAcc.id) ?? { qty: 0, spend: 0, bp: 0, short: 0 }; d.qty += qty; d.spend += spend; d.bp += bp; led.set(bAcc.id, d); }
      if (sAcc) { const d = led.get(sAcc.id) ?? { qty: 0, spend: 0, bp: 0, short: 0 }; d.qty -= qty; d.short += newShort * px; led.set(sAcc.id, d); }
      lent[k] += newShort;
      return true;
    };
  }

  /** Hinweis, wenn eine ruhende Krypto-Kauforder an der Positionsgrenze scheitert und gestrichen wird */
  #cryptoNoted = new Set();
  #cryptoCancelNote(o, s) {
    if (this.#cryptoNoted.has(o.id)) return;
    if (this.#cryptoNoted.size > 500) this.#cryptoNoted.clear();
    this.#cryptoNoted.add(o.id);
    this.g.notify(o.group, { kind: 'order', title: `Order ${s.symbol} gestrichen`, text: `Krypto-Grenze: Die Ausführung deiner Kauforder (${o.qty - o.filled} Stück) hätte den erlaubten Krypto-Anteil am Depotwert überschritten. Das Orderticket zeigt, wie viele Stück noch erlaubt sind.`, action: { symbol: s.symbol } });
  }

  /** Bot-Order: marketable Limit (±1 % oder fester Grenzpreis) mit IOC – nie ungeschützte Market-Orders */
  botOrder(s, arche, side, qty, limit = null) {
    if (qty < 1 || !this.isContinuous(s)) return;
    const ref = side === 'buy' ? (s.book.bestAsk() ?? s.last) : (s.book.bestBid() ?? s.last);
    const price = limit ?? roundTick(ref * (side === 'buy' ? 1 + BOT_PRICE_PROTECT : 1 - BOT_PRICE_PROTECT));
    this.#submitContinuous(s, { ownerId: `bot:${arche}:${s.symbol}`, side, type: 'limit', price, qty: Math.floor(qty), tif: 'ioc' });
  }

  /** Quote des Market Makers: läuft durch die normale Ausführung (kreuzt sie Spielerorders, wird abgerechnet) */
  botQuote(s, side, price, qty) {
    if (qty < 1 || !this.isContinuous(s)) return;
    this.#submitContinuous(s, { ownerId: `bot:mm:${s.symbol}`, side, type: 'limit', price, qty: Math.floor(qty), tif: 'gtc' });
  }

  // ================================================================ Bracket / OCO / bedingte Orders
  #validateBracket(s, side, b, ref) {
    const out = {};
    const exitSide = side === 'buy' ? 'sell' : 'buy';
    if (!b || typeof b !== 'object') return null;
    // wie bei Stop-Orders: endlich und höchstens 30 % vom Kurs (Infinity würde als null gespeichert und nach dem Neustart sofort auslösen)
    for (const k of ['stopTrigger', 'tpTrigger']) {
      if (b[k] && !(Number.isFinite(Number(b[k])) && Math.abs(Number(b[k]) / ref - 1) <= 0.3)) throw new Error('Bracket: Auslöser höchstens 30 % vom Kurs entfernt');
    }
    if (b.trailPct) {
      const t = Number(b.trailPct) / 100;
      if (!(t >= 0.005 && t <= 0.3)) throw new Error('Bracket: Trailing-Abstand 0,5–30 %');
      out.stop = { type: 'trailing', trailPct: t };
    } else if (b.stopTrigger) {
      const t = Number(b.stopTrigger);
      if (!(t > 0) || (exitSide === 'sell' ? t >= ref : t <= ref)) throw new Error('Bracket: Stop muss auf der Verlustseite liegen');
      out.stop = { type: 'stop', trigger: roundTick(t) };
    }
    if (b.tpTrigger) {
      const t = Number(b.tpTrigger);
      if (!(t > 0) || (exitSide === 'sell' ? t <= ref : t >= ref)) throw new Error('Bracket: Take-Profit muss auf der Gewinnseite liegen');
      out.tp = { type: 'takeprofit', trigger: roundTick(t) };
    }
    if (!out.stop && !out.tp) return null;
    return out;
  }

  #attachBracket(p, acc, s, order, b) {
    const exitSide = order.side === 'buy' ? 'sell' : 'buy';
    const oco = b.stop && b.tp ? `oco${this.nextCondId}` : null;
    for (const leg of [b.stop, b.tp].filter(Boolean)) {
      const c = this.#makeCond(p, acc, s, { side: exitSide, type: leg.type, qty: Math.max(0, order.filled), trigger: leg.trigger, trailPct: leg.trailPct });
      c.parent = order.id; c.oco = oco; c.reduceOnly = true;
      c.status = order.filled > 0 ? 'conditional' : 'pending';
      this.condOrders.push(c);
    }
    if (order.status === 'cancelled') this.#dropChildren(order.id);
  }

  #activateBracket(order) {
    for (const c of this.condOrders) {
      if (c.parent !== order.id) continue;
      const last = this.g.stocks.get(c.symbol).last;
      // Trailing-Stopp: ab der ersten Teilausführung mitziehen, weitere Teilausführungen lockern ihn nicht wieder
      c.ref = c.status === 'conditional' ? (c.dir === 'below' ? Math.max(c.ref, last) : Math.min(c.ref, last)) : last;
      c.qty = order.filled;
      c.status = 'conditional';
    }
  }

  /**
   * Stopp oder Ziel eines Brackets hat ausgelöst, die Mutter-Order ist aber erst teilweise ausgeführt: Ihr Rest wird
   * gestrichen und gemeldet. Beide Schutzorders sind mit der Auslösung verbraucht – ein später ausgeführter Rest läge
   * ohne Stopp im Depot. Vor der Ausstiegsorder aufrufen (sonst träfe sie auf den eigenen Rest im Buch).
   */
  #dropParentRest(c, s, label) {
    const o = c.parent ? s.book.orders.get(c.parent) : null;
    if (!o || o.ownerId !== c.accountId) return;
    const rest = o.qty - o.filled;
    s.book.cancel(o.id);
    this.#dropChildren(o.id);
    const what = o.side === 'buy' ? 'Kauforder' : 'Verkaufsorder';
    this.g.diag?.count('risiko', 'bracketRestGestrichen');
    this.g.notify(c.owner, { kind: 'order', title: `Rest der ${what} ${c.symbol} gestrichen`, text: `${label} hat ausgelöst, bevor deine ${what} ganz ausgeführt war (${o.filled} von ${o.qty} Stück). Die übrigen ${rest} Stück wurden gestrichen – sie wären sonst ohne Stopp und Ziel ausgeführt worden. Wenn du weiter handeln willst, gib eine neue Order auf.`, action: { symbol: c.symbol } });
  }

  #dropChildren(orderId) {
    this.condOrders = this.condOrders.filter((c) => !(c.parent === orderId && c.status === 'pending'));
  }

  /** wartende Bracket-Beine, deren Mutter-Order nicht mehr im Buch liegt, entfernen */
  #dropOrphans(s) {
    // läuft bei jeder Order (auch jeder Bot-Quote): nur Werte mit wartenden Bracket-Beinen prüfen. Der Zwischenspeicher
    // gilt, solange die Liste dieselbe ist und nicht wächst (neue wartende Beine kommen nur per push hinzu; aus
    // „wartend“ wird höchstens „bedingt“ – dann wird unnötig, aber korrekt geprüft).
    const list = this.condOrders;
    if (this.#pend?.arr !== list || this.#pend.n !== list.length) {
      const syms = new Set();
      for (const c of list) if (c.status === 'pending' && c.parent) syms.add(c.symbol);
      this.#pend = { arr: list, n: list.length, syms };
    }
    if (!this.#pend.syms.has(s.symbol)) return;
    const keep = this.condOrders.filter((c) => !(c.status === 'pending' && c.parent && c.symbol === s.symbol && !s.book.orders.has(c.parent)));
    if (keep.length === this.condOrders.length) return;
    for (const c of this.condOrders) if (!keep.includes(c)) { const acc = this.g.account(c.accountId); if (acc) this.g.markDirty(acc); }
    this.condOrders = keep;
  }

  /** Orders wurden außerhalb der Börse aus dem Buch genommen (Insolvenz, Ausfall): wartende Bracket-Beine entfallen */
  dropChildrenOf(orders) { for (const o of orders) this.#dropChildren(o.id); }

  #makeCond(p, acc, s, o) {
    const last = s.last;
    const isStop = o.type !== 'takeprofit';
    const dir = (o.side === 'sell') === isStop ? 'below' : 'above';
    const pos = acc.positions[s.symbol]?.qty ?? 0;
    return {
      id: `c${this.nextCondId++}`, owner: p.id, accountId: acc.id, symbol: s.symbol, side: o.side, type: o.type,
      qty: o.qty, limit: o.price ?? null, trigger: o.type === 'trailing' ? null : o.trigger, trailPct: o.trailPct ?? null, dir,
      ref: last, ts: this.now(), status: 'conditional', oco: null, parent: null,
      reduceOnly: (o.side === 'sell' && pos > 0) || (o.side === 'buy' && pos < 0),
    };
  }

  #placeConditional(p, acc, s, o) {
    const last = s.last;
    const mk = (spec) => {
      const trailPct = spec.type === 'trailing' ? Number(spec.trailPct) / 100 : null;
      // Auslöser aufs Kursraster (ein Auslöser liegt nicht im Buch – runden statt ablehnen)
      const trigger = spec.type === 'trailing' ? NaN : roundTick(Number(spec.trigger));
      if (spec.type === 'trailing') {
        if (!(trailPct >= 0.005 && trailPct <= 0.3)) throw new Error('Trailing-Abstand: 0,5–30 %');
      } else if (!(trigger > 0) || Math.abs(trigger / last - 1) > 0.3) throw new Error('Ungültiger Auslösekurs');
      const c = this.#makeCond(p, acc, s, { ...spec, trigger, trailPct });
      if (spec.type !== 'trailing') {
        if (c.dir === 'below' && trigger >= last) throw new Error('Auslösekurs muss unter dem aktuellen Kurs liegen');
        if (c.dir === 'above' && trigger <= last) throw new Error('Auslösekurs muss über dem aktuellen Kurs liegen');
      }
      return c;
    };
    const mine = this.condOrders.filter((c) => c.owner === p.id).length;
    const n = o.oco ? 2 : 1;
    if (mine + n > this.cfg.maxCondOrders) throw new Error(`Maximal ${this.cfg.maxCondOrders} bedingte Orders`);
    const first = mk(o);
    const list = [first];
    if (o.oco) {
      const otherType = o.type === 'takeprofit' ? 'stop' : 'takeprofit';
      const second = mk({ side: o.side, type: otherType, qty: o.qty, trigger: o.oco.trigger });
      first.oco = second.oco = `oco${first.id}`;
      list.push(second);
    }
    this.condOrders.push(...list);
    this.g.markDirty(acc);
    // Aufgabe „absichern“: nur Verkaufsstopps auf einen gehaltenen Bestand (kein Kauf-Stopp ohne Position)
    if ((first.type === 'stop' || first.type === 'trailing' || o.oco) && first.side === 'sell' && first.reduceOnly) this.g.prog.event(p, 'stop');
    return { ...first, trigger: this.condTrigger(first), legs: list.length };
  }

  condTrigger(c) {
    if (c.type !== 'trailing') return c.trigger;
    return c.dir === 'below' ? c.ref * (1 - c.trailPct) : c.ref * (1 + c.trailPct);
  }

  #processConditional() {
    const fired = new Set();
    const keep = [];
    const pending = this.openPending;
    const list = this.condOrders;
    for (const c of list) {
      if (fired.has(c.oco) && c.oco) continue;            // OCO-Partner bereits ausgelöst
      const s = this.g.stocks.get(c.symbol);
      const acc = this.g.account(c.accountId);
      if (!acc) continue;
      if (c.status !== 'conditional' || !this.isContinuous(s) || c.qty <= 0) { keep.push(c); continue; }
      const open = !!pending?.has(c.symbol);              // erste fortlaufende Prüfung nach der Eröffnung
      if (c.type === 'trailing') {
        const ref = c.dir === 'below' ? Math.max(c.ref, s.last) : Math.min(c.ref, s.last);
        if (ref !== c.ref) { c.ref = ref; this.g.markDirty(acc); }   // nachgezogener Stopp muss mitgespeichert werden
      }
      const trig = this.condTrigger(c);
      const hit = c.dir === 'below' ? s.last <= trig : s.last >= trig;
      if (!hit) { keep.push(c); continue; }
      if (c.oco) fired.add(c.oco);
      const label = COND_LABEL[c.type];
      this.#dropParentRest(c, s, label);
      let qty = c.qty;
      const pos = acc.positions[c.symbol]?.qty ?? 0;
      if (c.reduceOnly) qty = Math.min(qty, c.side === 'sell' ? Math.max(0, pos) : Math.max(0, -pos));
      if (qty <= 0) {
        this.g.notify(c.owner, { kind: 'order', title: `${label} ${c.symbol} entfällt`, text: 'Die abgesicherte Position besteht nicht mehr.' });
        this.g.markDirty(acc);   // entfallene Order auch aus dem gespeicherten Stand nehmen
        continue;
      }
      // Eröffnungslücke: Kurs stand über Nacht, die Eröffnungsauktion liegt jenseits des Auslösers (offex.js)
      const px0 = s.open ?? s.last;
      const gap = open && !s.allDay && (c.dir === 'below' ? px0 < trig : px0 > trig) && Math.abs(px0 - trig) >= 0.005 ? { trig, open: px0, pct: Math.round(gapPct(trig, px0) * 100) / 100 } : null;
      try {
        const o = this.#placeNow(acc, s, { side: c.side, type: c.type === 'stoplimit' ? 'limit' : 'market', qty, price: c.limit, tif: 'day', meta: gap ? { openGap: gap } : {} });
        this.g.coach?.noteTrigger(c, { trig, qty, price: s.last, filled: o.filled ?? 0, status: o.status });
        this.g.diag?.count('risiko', `ausgeloest:${c.type}`);
        const what = `${c.side === 'buy' ? 'Kauf' : 'Verkauf'} ${qty} × ${c.symbol}`;
        const text = gap
          ? `${label} zur Eröffnung ausgelöst: ${what} – Eröffnungskurs ${fmt(gap.open)} € statt Auslöser ${fmt(trig)} € (Lücke ${gap.pct > 0 ? '+' : gap.pct < 0 ? '−' : ''}${fmt(Math.abs(gap.pct))} %)`
          : `${label} ausgelöst: ${what} (Auslöser ${fmt(trig)} €)`;
        this.g.sendTo(c.owner, { type: 'condTriggered', text, order: { status: o.status, filled: o.filled }, ...(gap ? { gap } : {}) });
        if (gap) this.g.notify(c.owner, { kind: 'order', title: `${label} ${c.symbol} zur Eröffnung`, text: `${text}. Über Nacht wird nicht gehandelt – der Stop greift erst mit dem ersten Kurs der Eröffnungsauktion.`, action: { symbol: c.symbol } });
        if (c.type !== 'stoplimit' && (o.filled ?? 0) < qty) {
          const rest = qty - (o.filled ?? 0);
          this.g.notify(c.owner, { kind: 'order', title: `${label} ${c.symbol} ${o.filled ? 'nur teilweise' : 'nicht'} ausgeführt`, text: `${o.filled ? `Nur ${o.filled} von ${qty} Stück wurden` : `Keines der ${qty} Stück wurde`} ausgeführt – im Orderbuch fand sich kein Gegenüber. ${rest} Stück liegen weiter im Depot und sind jetzt ohne Stop.` });
        }
        if ((c.type === 'stop' || c.type === 'trailing') && c.side === 'sell') this.g.unlock(this.g.players.get(c.owner), 'risk_manager');
      } catch (e) {
        this.g.notify(c.owner, { kind: 'order', title: `${label} ${c.symbol} nicht ausgeführt`, text: e.message });
      }
      this.g.markDirty(acc);
    }
    // Nicht die Momentaufnahme zurückschreiben: Während der Schleife kann die Liste ersetzt worden sein – eine ausgelöste
    // Order streicht per Selbsthandel/Deckungsprüfung eine ruhende Mutter-Order, #dropOrphans nimmt deren wartende
    // Bracket-Beine heraus. Mit `keep` kämen diese Beine ohne Mutter-Order zurück. Deshalb nur entfernen, was hier
    // ausgelöst wurde oder entfallen ist; Änderungen von außen bleiben erhalten.
    const kept = new Set(keep), seen = new Set(list);
    this.condOrders = this.condOrders.filter((c) => (kept.has(c) || !seen.has(c)) && !(c.oco && fired.has(c.oco)));
    if (pending) {
      for (const sym of pending) { const s = this.g.stocks.get(sym); if (!s || s.delisted || this.isContinuous(s)) pending.delete(sym); }
      if (!pending.size) this.openPending = null;
    }
  }

  cancel(p, orderId) {
    const id = String(orderId);
    const c = this.condOrders.find((x) => x.id === id && x.owner === p.id);
    if (c) {
      this.condOrders = this.condOrders.filter((x) => x !== c && !(c.oco && x.oco === c.oco));
      this.g.markDirty(this.g.account(c.accountId) ?? p);
      return c;
    }
    for (const s of this.g.stocks.values()) {
      const o = s.book.cancel(Number(orderId), p.id);
      if (!o) continue;
      const acc = this.g.account(o.ownerId);
      this.#dropChildren(o.id);
      if (acc) {
        this.g.markDirty(acc);
        const st = this.#dayStats(acc);
        st.cancels++;
        if (st.cancels > 50 && st.cancels > 10 * Math.max(1, st.fills) && this.cfg.cancelFee > 0) {
          this.#bookFee(acc, this.cfg.cancelFee, 'cancel', s.symbol);
        }
      }
      const best = o.side === 'buy' ? s.book.bestBid() : s.book.bestAsk();
      const avg = s.tape.length ? s.tape.reduce((a, t) => a + t.qty * t.price, 0) / s.tape.length : 5000;
      this.g.findings(this.g.reg.checkCancel({ owner: p.id, order: o, avgTradeNotional: avg, nearBest: best ? Math.abs(o.price / best - 1) < 0.01 : true }));
      return o;
    }
    // benannte Fondsmanager (clubs.js): Orders des Clan-Fonds gehören zur Gruppe der Clanleitung – streichen dürfen sie trotzdem
    let fund = null;
    try { fund = this.g.clubs?.managedFund?.(p) ?? null; } catch { fund = null; }
    if (fund && fund.owner !== p.id) {
      for (const s of this.g.stocks.values()) {
        const mine = s.book.orders?.get?.(Number(orderId));
        if (mine?.ownerId !== fund.id) continue;
        const o = s.book.cancel(Number(orderId));
        if (!o) break;
        this.#dropChildren(o.id);
        this.g.markDirty(fund);
        return o;
      }
    }
    throw new Error('Order nicht gefunden');
  }

  #bookFee(acc, fee, kind, symbol = '-') {
    acc.cash -= fee; acc.fees = (acc.fees ?? 0) + fee; acc.realized = (acc.realized ?? 0) - fee;
    this.g.recordFill({ ts: this.now(), owner: this.g.ownerOf(acc), account: acc.id, symbol, side: 'fee', qty: 0, price: 0, fee, realized: -fee, kind });
    this.g.markDirty(acc);
  }

  cancelAll(accId) {
    for (const s of this.g.stocks.values()) for (const o of s.book.cancelAllOf(accId)) this.#dropChildren(o.id);
    this.condOrders = this.condOrders.filter((c) => c.accountId !== accId);
    const acc = this.g.account(accId);
    if (acc) this.g.markDirty(acc);
  }

  // ================================================================ Abrechnung
  #settle(s, t) {
    const g = this.g, cfg = this.cfg;
    // zweite Schranke: nichts buchen und keinen Kurs setzen, wenn Preis oder Stückzahl keine Zahl ist
    if (!Number.isFinite(t.price) || !Number.isFinite(t.qty)) { g.faults?.report(`abschluss ${s.symbol}`, `Abschluss verworfen (Preis ${t.price}, Stück ${t.qty})`); return; }
    const notional = t.qty * t.price;
    const buyer = isBot(t.buyerId) ? null : g.account(t.buyerId);
    const seller = isBot(t.sellerId) ? null : g.account(t.sellerId);
    for (const [acc, signed, side, ord, ownerId] of [[buyer, t.qty, 'buy', t.bo, t.buyerId], [seller, -t.qty, 'sell', t.so, t.sellerId]]) {
      if (!acc) {
        const arche = ownerId.split(':')[1];
        if (arche in s.flow) s.flow[arche] += t.qty;
        if (arche === 'mm') s.mmInv += signed;
        continue;
      }
      const taker = !!t.auction || t.aggressor === side;
      ord.meta ??= {};
      let fee = notional * (taker ? cfg.feeRate : cfg.makerFeeRate);
      if (!ord.meta.fixedPaid) { fee += cfg.fixedFee; ord.meta.fixedPaid = true; }
      const over = this.turnoverOver(acc, notional);
      if (over > 0) fee += over * cfg.turnoverFee;
      fee = Math.max(fee, -notional * 0.001);
      const before = acc.positions[s.symbol]?.qty ?? 0;
      // allererste Ausführung eines neuen Spielers (Hauptdepot, geführter Einstieg): eigene, ruhige Rückmeldung
      const firstFill = !(acc.trades > 0) && !!acc.onb && !acc.rival && !acc.owner && acc.kind !== 'fund';
      const gross = applyFill(acc, s.symbol, signed, t.price, fee);
      const realized = gross !== 0 ? gross - fee : 0;
      const owner = g.ownerOf(acc);
      s.playerFlow += t.qty;
      const st = this.#dayStats(acc);
      st.fills++;
      st.turn = (st.turn ?? 0) + notional;
      if (over > 0 && !st.overNote) {
        st.overNote = true;
        g.notify(owner, { kind: 'order', title: 'Sehr hoher Umsatz heute',
          text: `Du hast heute schon mehr als das ${String(cfg.turnoverFree).replace('.', ',')}-Fache deines Depotwerts gehandelt. Für jeden weiteren Handel bis zum nächsten Handelstag kommen ${fmt(cfg.turnoverFee * 100)} % Umsatzzuschlag zur Gebühr dazu.` });
      }
      const rec = { ts: t.ts, owner, account: acc.id, symbol: s.symbol, side, qty: t.qty, price: t.price, fee, realized, kind: t.auction ? 'auction' : t.evening ? 'evening' : 'trade' };
      g.recordFill(rec);
      g.markDirty(acc);
      g.sendTo(owner, { type: 'fill', side, symbol: s.symbol, qty: t.qty, price: t.price, account: acc.kind === 'fund' ? 'fund' : acc.owner ? 'battle' : 'main', realized, auction: !!t.auction, evening: !!t.evening, maker: !taker, fee, tax: rec.tax ?? 0, before, ...(ord.meta.openGap ? { gap: ord.meta.openGap } : {}), ...(firstFill ? { first: true } : {}) });   // before: Bestand davor (Client: gekauft/eingedeckt/verkauft/leer verkauft)
      if (firstFill) {
        // einzeln, ohne Erfahrungspunkte daneben und nie in einer Sammelmeldung (bundle.js) – die erste Folge soll man sehen
        g.notify(owner, { kind: 'order', nobundle: true, title: 'Deine erste Order ist ausgeführt',
          text: `${t.qty} × ${s.symbol} ${side === 'buy' ? 'gekauft' : 'verkauft'} zu ${fmt(t.price)} €${t.auction ? ' in der Auktion' : ''}. Im Depot steht die Position jetzt mit Einstand, aktuellem Kurs und Gewinn oder Verlust – dort kannst du sie auch mit einem Stopp absichern.`,
          action: { view: 'depot', symbol: s.symbol } });
      }
      const p = g.players.get(owner);
      if (p) {
        // Aufgaben zählen je Order, nicht je Teilausführung (Iceberg, mehrere Gegenseiten)
        if (!ord.meta.questCounted) { ord.meta.questCounted = true; g.prog.event(p, 'trade'); }
        if (p.invitedBy && !p.inviteActiveAt) g.invites?.onTrade(p);
        if (!taker) g.prog.event(p, 'makerfill');
        if (t.auction) g.prog.event(p, 'auction');
        if (realized > 0) g.prog.event(p, 'profit');
        if (before < 0 && side === 'buy' && realized > 0) g.unlock(p, 'short_profit');
        g.pol.checkTrade(p, s, side, notional);
      }
      if (ord.meta.bracket) this.#activateBracket(ord);
    }
    s.last = t.price;
    if (!t.evening) this.g.derivs?.noteTrade(s, t.price, t.qty, this.now(), !!t.auction);   // Referenzkurs für den Barausgleich der Optionsscheine (Spieluhr)
    s.high = Math.max(s.high, t.price);
    s.low = Math.min(s.low, t.price);
    s.volume += t.qty;
    s.turnover += notional;
    if (!t.auction && !t.evening) {
      // symmetrischer Market Impact (Kyle): jeder Aggressor – Spieler oder Bot – verschiebt die Quotes
      const sign = t.aggressor === 'buy' ? 1 : -1;
      // Nebenwerte (s.liq < 1): die dünnere Markttiefe wirkt nur zum Teil (liq^smallCapImpact) – sonst trieben die festen
      // Bot-Stückzahlen ihre Kurse an Handelstagen zu zweistelligen Sprüngen (docs/BALANCING.md, Abschnitt 18)
      // Krypto (cryptoImpactScale): der abklingende Impuls der vielen kleinen Orders war bei WIBC das Minutenrauschen – realisierte
      // Vola aus Minutenkerzen rund 300 % bei ausgewiesenen 85 %, lange Dochte (docs/BALANCING.md, Abschnitt 27)
      const thin = ((s.liq ?? 1) < 1 ? (s.liq ?? 1) ** (cfg.smallCapImpact ?? 0) : 1) * (s.kind === 'crypto' ? cfg.cryptoImpactScale ?? 1 : 1);
      // Spieler-Aggressor: ein Teil des Impulses ist dauerhaft (#permImpact, Wurzelgesetz über den ganzen Auftrag), nur der
      // Rest klingt ab. Bots unverändert (rein temporär).
      const aggAcc = t.aggressor === 'buy' ? buyer : seller;
      // ETFs ausgenommen: Ausgabe und Rücknahme von Anteilen halten ihren Kurs am NAV, ein dauerhafter Impuls im Fonds selbst
      // ließe ihn davon weglaufen (der Impuls gehört zu den Bestandteilen)
      const phi = aggAcc && s.kind !== 'etf' && cfg.playerPermImpact !== false ? clamp(cfg.impactPermShare ?? 0.4, 0, 0.9) : 0;
      // Bot-Aggressor (botImpactScale, Abschnitt 60): ihr abklingender Impuls war das Minutenrauschen der Aktien – realisierte
      // Vola aus Minutenkursen ein Vielfaches der Tagesvola, Stopps lösten zufällig aus. Krypto hat eigene Werte (cryptoImpactScale).
      const botK = aggAcc || s.kind === 'crypto' ? 1 : clamp(cfg.botImpactScale ?? 1, 0, 1);
      s.imp = clamp(s.imp + ((1 - phi) * sign * cfg.impactPerDepth * notional * thin * botK) / depthNotional(s), -0.15, 0.15);
      if (phi > 0) this.#permImpact(s, g.ownerOf(aggAcc), sign * notional, thin, phi);
      if (t.aggressor === 'buy' ? buyer : seller) s.toxic = Math.min(1, s.toxic + (0.3 * notional) / depthNotional(s));
    }
    this.#candle(s, t.price, t.qty, t.ts);
    // öffentliches Umsatzband: ohne Kennzeichen, ob ein Spieler beteiligt war – sonst ließe sich gezielt gegen große
    // Spielerorders handeln (ihr Kursimpuls klingt ab). Eigene Abschlüsse erkennt der Client an den eigenen Ausführungen.
    const pub = { symbol: s.symbol, price: t.price, qty: t.qty, side: t.aggressor, ts: t.ts, auction: !!t.auction, evening: !!t.evening };
    pushFront(s.tape, pub, 50);
    this.pendingTrades.push(pub);

    if (buyer && seller && cfg.regulatorEnabled) {
      const bo = g.ownerOf(buyer), so = g.ownerOf(seller);
      const bt = g.bat.active(bo);
      const opponents = !!bt && (bt.a === so || bt.b === so);
      g.findings(g.reg.checkTrade({
        buyerOwner: bo, sellerOwner: so, price: t.price, qty: t.qty, mid: t.auction ? t.price : (s.midBefore ?? s.last),
        battleOpponents: opponents, sameIp: g.sharedIp(bo, so), advNotional: s.turnoverAvg ?? 1e6,
        buyerFund: buyer.kind === 'fund', sellerFund: seller.kind === 'fund',
      }));
    }
    // Mehrfachkonten (multiacct.js): Werte-Verschiebung zwischen zwei Spielern über das Orderbuch
    g.diag?.onTrade(s, t, buyer, seller);   // Handelsanteile, Slippage, Spielerpaare (diaglog.js)
    g.mwhy?.onTrade(s, t, buyer, seller);   // Umsatz je Teilnehmerart und Konto, große Orders (marketwhy.js)
    if (buyer && seller) g.multi?.noteTrade({ buyerOwner: g.ownerOf(buyer), sellerOwner: g.ownerOf(seller), price: t.price, qty: t.qty, mid: t.auction ? t.price : (s.midBefore ?? s.last) });
  }

  // ================================================================ Dauerhafter Kursimpuls großer Spieleraufträge
  /**
   * Wurzelgesetz des Market Impact (Almgren/Kyle; Bouchaud: I ≈ Y·σ·√(Q/V)): Der dauerhafte Teil hängt an der Größe des
   * ganzen Auftrags Q (Summe der Ausführungen einer Person in einem Wert, klingt mit impactMetaHalfLifeDays ab), nicht an
   * der einzelnen Teilausführung – Stückeln spart nichts. Mit x = |Q| / Markttiefe: P(Q) = φ · impactPerDepth · min(x, √x).
   * Bis zur Markttiefe ist der dauerhafte Teil also genau der Anteil φ des bisherigen (linearen) Impulses – kleine
   * Aufträge kosten so viel wie früher –, darüber wächst er nur noch mit der Wurzel. Jede Ausführung verschiebt den fairen Kurs um P(Q_neu) −
   * P(Q_vorher); ein sofortiges Zurückhandeln hebt die Verschiebung wieder auf (kein Gratisgewinn). Grenzen: je Auftrag
   * impactPermMax, je Wert und Handelstag (alle Spieler zusammen) impactPermDayCap. Der verschobene faire Kurs wird danach
   * wie jede Neubewertung langsam zum inneren Wert gezogen (pullHalfLifeDays) – Spieler bewegen Kurse realistisch, aber
   * nicht beliebig und nicht für immer. Ursache in „Warum bewegt sich der Kurs?“ (causes.js); der Spieler bekommt einen
   * Hinweis (Nachricht 'impact', gesammelt je Takt).
   */
  #permImpact(s, owner, signedNotional, thin, phi) {
    const g = this.g, cfg = this.cfg;
    const depth = depthNotional(s);
    if (!(depth > 0) || !owner || s.delisted) return;
    this.meta ??= new Map();
    const k = `${owner}\t${s.symbol}`;
    const now = this.now();
    const e = this.meta.get(k);
    const q0 = e ? this.#metaDecayed(e, now) : 0;
    const q1 = q0 + signedNotional;
    const kappa = phi * cfg.impactPerDepth * thin;
    const pmax = cfg.impactPermMax ?? 0.02;
    // bis zur Markttiefe proportional (Anteil φ des bisherigen Impulses), darüber mit der Wurzel (konkav, gedeckelt)
    const P = (q) => { const x = Math.abs(q) / depth; return Math.sign(q) * Math.min(pmax, kappa * Math.min(x, Math.sqrt(x))); };
    let inc = P(q1) - P(q0);
    // Tagesgrenze je Wert (alle Spieler): der dauerhafte Teil bleibt innerhalb ±impactPermDayCap
    const cap = cfg.impactPermDayCap ?? 0.03;
    if (!s.ppDay || s.ppDay.day !== g.day) s.ppDay = { day: g.day, lr: 0 };
    const lr = clamp(s.ppDay.lr + inc, -cap, cap);
    inc = lr - s.ppDay.lr;
    s.ppDay.lr = lr;
    this.meta.set(k, { q: q1, t: now });
    if (this.meta.size > 5000) for (const [kk, x] of this.meta) if (Math.abs(this.#metaDecayed(x, now)) < 1) this.meta.delete(kk);
    if (!inc) return;
    g.causes?.with('Orderfluss: große Aufträge (dauerhafter Teil des Kursimpulses)', () => g.econ.shiftFair(s, Math.exp(inc)));
    this.impNote ??= new Map();
    const n = this.impNote.get(k) ?? { owner, symbol: s.symbol, lr: 0 };
    n.lr += inc;
    this.impNote.set(k, n);
  }
  #metaDecayed(e, now) {
    const hl = this.cfg.impactMetaHalfLifeDays ?? 0.5;
    const d = this.g.clock.dayFraction(Math.max(0, now - e.t));
    return e.q * Math.exp((-Math.LN2 * d) / Math.max(1e-6, hl));
  }
  /** Läuft für diese Person ein Auftrag mit spürbarem dauerhaftem Impuls in diesem Wert? (Schutzfrist der Hebelprodukte) */
  metaActive(owner, sym) {
    const e = this.meta?.get(`${owner}\t${sym}`);
    const s = this.g.stocks.get(sym);
    if (!e || !s) return false;
    const q = this.#metaDecayed(e, this.now());
    const x = Math.abs(q) / Math.max(1, depthNotional(s));
    return this.cfg.impactPerDepth * Math.min(x, Math.sqrt(x)) * (this.cfg.impactPermShare ?? 0.4) >= 5e-4;
  }
  /** gesammelte Hinweise an die Spieler (einmal je Takt) */
  #flushImpactNotes() {
    if (!this.impNote?.size) return;
    for (const n of this.impNote.values()) {
      if (Math.abs(n.lr) < 5e-4) continue;
      const pct = (Math.exp(n.lr) - 1) * 100;
      this.g.sendTo(n.owner, { type: 'impact', symbol: n.symbol, permPct: Math.round(pct * 100) / 100 });
    }
    this.impNote.clear();
  }

  #candle(s, px, qty, ts) {
    this.g.fine?.add(s.symbol, ts, px, qty);   // 5-Sekunden-Kerzen für den Zoom im Tageschart (finecandles.js)
    const ms = this.cfg.candleMs;
    const t = Math.floor(ts / ms) * ms;
    const c = s.candles[s.candles.length - 1];
    if (c && c.t === t) { c.h = Math.max(c.h, px); c.l = Math.min(c.l, px); c.c = px; c.v += qty; }
    else {
      s.candles.push({ t, o: c?.c ?? px, h: Math.max(px, c?.c ?? px), l: Math.min(px, c?.c ?? px), c: px, v: qty });
      if (s.candles.length > candleCap(this.cfg.candleMs)) s.candles.shift();   // ganzer Handelstag samt Abendhandel bzw. 24 h (candlecap.js)
    }
  }

  // ================================================================ Auktionen
  /** Auktion ausgleichen (Eröffnung, Schluss oder Ende einer Volatilitätsunterbrechung) */
  uncross(s, kind) {
    if (s.delisted) return { trades: [], price: null, volume: 0 };
    const owners = new Set();
    for (const o of [...s.book.bids, ...s.book.asks]) if (!isBot(o.ownerId)) owners.add(o.ownerId);
    const r = s.book.uncross(s.refAuction ?? s.last, this.#canFill(s, false));
    for (const t of r.trades) this.#settle(s, t);
    s.book.cancelAllOf(`bot:mm:${s.symbol}`);
    for (const id of owners) { const acc = this.g.account(id); if (acc) this.g.markDirty(acc); }
    this.#dropOrphans(s);
    if (!r.price && kind !== 'close') {
      // keine Umsätze: Taxe (Mitte des Market Makers) wird Referenz- und Eröffnungskurs, ohne Umsatz
      // Rohstoffe, Devisen, Anleihen, Aktien: mit dem Lagerabschlag des Market Makers wie im Handel – sonst öffnet der Wert
      // jeden Tag um diesen Abschlag neben dem Schlusskurs (BALANCING.md 58; Aktien seit dem stetigen Abschlag, Abschnitt 62)
      const taxe = quoteFair(s) * Math.exp(s.imp ?? 0) * (SKEW_TAXE.has(s.kind) ? 1 - mmSkew(s) : 1);
      if (Number.isFinite(taxe) && taxe > 0) { s.last = roundTick(taxe); s.high = Math.max(s.high, s.last); s.low = Math.min(s.low, s.last); }
    }
    s.refAuction = r.price ?? s.last;
    s.indicative = null;
    s.lastAuction = { kind, price: r.price, volume: r.volume, ts: this.now() };
    return r;
  }

  /** info (optional): Art der Unterbrechung für Diagnose und Messung ({kind: 'statisch'|'dynamisch'|'marktweit', px, last, ref, bot}) */
  startVola(s, reason, mult = 1, info = null) {
    if (s.volaEndsAt || s.delisted) return;
    const turbo = this.g.clock.turbo, now = this.now();
    // Folge-Unterbrechung (kurz nach dem Ende der letzten): Zähler für den breiteren Korridor
    s.volaStreak = s.volaEndedAt && now - s.volaEndedAt < 10_000 ? Math.min(4, (s.volaStreak ?? 0) + 1) : 0;
    let dur = this.cfg.volAuctionSec * 1000 * mult, jitter = turbo ? 5000 : 30_000;
    // Turbo mit kurzen Tagen: Auktion höchstens ~8 % des Handelstags, sonst steht ein Wert den ganzen Tag still
    const cap = turbo ? Math.max(10_000, this.cfg.dayMs * 0.08) * mult : Infinity;
    if (dur > cap) { dur = cap; jitter = Math.min(jitter, dur / 4); }
    s.volaEndsAt = now + dur + rnd(0, jitter);
    this.g.metaDirty = true;   // mit dem nächsten Takt speichern (Neustart mitten in der Unterbrechung)
    s.book.cancelAllOf(`bot:mm:${s.symbol}`);
    s.instJob = null;
    const txt = `Volatilitätsunterbrechung ${s.symbol}: ${reason} – Auktion bis ca. ${new Date(s.volaEndsAt).toLocaleTimeString('de-DE', { timeZone: this.cfg.timezone })}`;
    this.g.log('halt', txt);
    this.g.diag?.count('handel', 'volaUnterbrechung');
    if (info?.kind === 'statisch' || info?.kind === 'dynamisch') this.g.diag?.count('handel', info.kind === 'statisch' ? 'volaKorridorStatisch' : 'volaKorridorDynamisch');
    try { this.g.health?.onHalt(s, info); } catch { /* nur messen (markthealth.js) */ }
    this.g.addNews({ id: `halt-${this.now()}-${s.symbol}`, title: txt, source: 'Börse', real: false, sentiment: 0, sectors: [], symbol: s.symbol, ts: this.now() }, false);
  }

  #endVolas(list = this.g.stocks.values()) {
    for (const s of list) {
      if (!s.volaEndsAt || this.now() < s.volaEndsAt) continue;
      s.volaEndsAt = 0;
      s.volaEndedAt = this.now();
      const r = this.uncross(s, 'vola');
      this.g.log('halt', `${s.symbol}: Handel fortgesetzt${r.price ? ` zu ${fmt(r.price)} € (${r.volume} Stück in der Auktion)` : ''}`);
    }
  }

  #checkMarketHalt() {
    const ch = this.g.index().change / 100;
    const levels = [this.cfg.marketHaltPct, this.cfg.marketHaltPct * 1.85];
    const lvl = levels.filter((l) => ch <= -l).length;
    if (lvl <= this.marketHaltLevel) return;
    this.marketHaltLevel = lvl;
    for (const s of this.g.stocks.values()) { if (s.allDay) continue; s.volaEndsAt = 0; this.startVola(s, `marktweite Unterbrechung Stufe ${lvl}`, lvl === 1 ? 3 : 6, { kind: 'marktweit' }); }
    const txt = `Marktweite Handelsunterbrechung (Stufe ${lvl}): WIBO-10 ${(ch * 100).toFixed(1).replace('.', ',')} %`;
    this.g.log('halt', txt);
    this.g.diag?.count('handel', 'marktweiteUnterbrechung');
    try { this.g.health?.onMarketHalt(); } catch { /* nur messen */ }
  }

  // ================================================================ Margin
  #checkMargins() {
    const g = this.g, cfg = this.cfg;
    for (const acc of g.allAccounts()) {
      if (acc.kind === 'fund' && !(acc.totalUnits > 0)) continue;   // leerer Clan-Fonds (Eigenkapital 0) ist kein Margin-Fall
      const hasShort = Object.values(acc.positions).some((p) => p.qty < 0);
      const m = g.margin(acc);
      const owner = g.players.get(g.ownerOf(acc));
      if (m.equity <= 0 && !acc.locked) {
        acc.locked = true;
        g.markDirty(acc);
        g.notify(owner?.id, { kind: 'margin', title: 'Depot gesperrt', text: 'Dein Eigenkapital ist negativ. Neue Positionen sind gesperrt, bis das Konto wieder ausgeglichen ist.', email: 'margin' });
      } else if (acc.locked && m.equity > 0 && m.usage < 1) {
        acc.locked = false;
        g.markDirty(acc);
        g.notify(owner?.id, { kind: 'margin', title: 'Depot entsperrt', text: 'Dein Eigenkapital ist wieder positiv.' });
      }
      if (!hasShort) continue;
      if (m.usage < 1) {
        if (m.usage > 0.8 && !acc.marginWarned) {
          acc.marginWarned = true;
          g.sendTo(g.ownerOf(acc), { type: 'marginWarning', usage: m.usage });
          try { const r = g.webPush?.margin(owner, m.usage, { battle: !!acc.owner }); if (r?.catch) r.catch(() => {}); } catch { /* egal */ }   // Team App: Web Push (entprellt)
        } else if (m.usage < 0.7) acc.marginWarned = false;
        continue;
      }
      // Margin Call: nur so viel eindecken, bis die Auslastung wieder bei ~80 % liegt (IOC-Limit mit Preisschutz)
      const target = (0.8 * Math.max(0, m.equity)) / cfg.maintMargin;
      let toCover = m.short - target;
      const shorts = Object.entries(acc.positions).filter(([, p]) => p.qty < 0);
      let covered = 0;
      for (const [sym, pos] of shorts) {
        const s = g.stocks.get(sym);
        if (!this.isContinuous(s)) continue;
        const value = -pos.qty * s.last;
        const share = m.equity > 0 ? value / m.short : 1;
        const qty = Math.min(-pos.qty, Math.ceil((toCover * share) / s.last) + 1);
        if (qty <= 0) continue;
        const r = this.#submitContinuous(s, { ownerId: acc.id, group: g.ownerOf(acc), side: 'buy', type: 'limit', price: roundTick(s.last * 1.03), qty, tif: 'ioc' }, true);
        covered += r.order.filled;
      }
      if (!covered) continue;
      g.markDirty(acc);
      const txt = `Margin Call: ${covered} Stück Short-Positionen von ${owner?.name ?? '?'}${acc.owner ? ' (Battle-Depot)' : ''} zwangsweise eingedeckt`;
      g.log('margin', txt);
      g.diag?.count('risiko', 'marginCall');
      g.sendTo(g.ownerOf(acc), { type: 'marginCall', text: txt });
      g.notify(owner?.id, { kind: 'margin', title: 'Margin Call', text: `${txt}. Eigenkapital lag unter ${Math.round(cfg.maintMargin * 100)} % des Short-Volumens.`, email: 'margin' });
      g.unlock(owner, 'margin_call');
    }
  }

  // ================================================================ Wertpapierleihe
  #updateLending() {
    const used = {};
    for (const acc of this.g.allAccounts()) {
      for (const [sym, p] of Object.entries(acc.positions)) if (p.qty < 0) used[sym] = (used[sym] ?? 0) - p.qty;
    }
    for (const s of this.g.stocks.values()) s.shortUsed = used[s.symbol] ?? 0;
  }

  lendPool(s) {
    const base = (this.cfg.lendNotional * clamp((s.price * s.shares) / 2e10, 0.5, 2)) / Math.max(0.5, s.last);
    return Math.floor(base * (1 - (s.lend?.recalled ?? 0)));
  }
  lendAvailable(s) { return Math.max(0, this.lendPool(s) - (s.shortUsed ?? 0)); }
  lendUtil(s) { return (s.shortUsed ?? 0) / Math.max(1, this.lendPool(s)); }
  lendRate(s) {
    const u = Math.min(1.5, this.lendUtil(s));
    return this.cfg.borrowBase + 0.04 * u + (u > 0.8 ? 0.6 * ((u - 0.8) / 0.2) ** 2 : 0);
  }
  lendInfo(s) {
    return { pool: this.lendPool(s), used: s.shortUsed ?? 0, util: this.lendUtil(s), rate: this.lendRate(s), hardToBorrow: this.lendUtil(s) > 0.9, recalled: s.lend?.recalled ?? 0 };
  }

  #accrueBorrow(dtMs) {
    const years = this.g.clock.calendarYears(dtMs);
    if (years <= 0) return;
    for (const acc of this.g.allAccounts()) {
      for (const [sym, p] of Object.entries(acc.positions)) {
        if (p.qty >= 0) continue;
        const s = this.g.stocks.get(sym);
        acc.borrowAccrued = (acc.borrowAccrued ?? 0) + -p.qty * s.last * this.lendRate(s) * years;
      }
    }
  }

  /** Rückrufe der Leihgeber: täglich zufällig, häufiger bei hoher Auslastung */
  #dailyRecalls() {
    if (!this.cfg.recallsEnabled) return;
    const g = this.g;
    for (const s of g.stocks.values()) {
      if (s.delisted) continue;
      s.lend ??= { recalled: 0 };
      s.lend.recalled = 0;
      const util = this.lendUtil(s);
      if (Math.random() > 0.02 + (util > 0.8 ? 0.25 : 0) || !s.shortUsed) continue;
      s.lend.recalled = +rnd(0.1, 0.3).toFixed(2);
      const pool = this.lendPool(s);
      const excess = s.shortUsed - pool;
      g.addNews({ id: `recall-${this.now()}-${s.symbol}`, title: `Leihgeber rufen ${Math.round(s.lend.recalled * 100)} % der verliehenen ${s.symbol}-Aktien zurück – Leihgebühr steigt`, source: 'Börse', real: false, sentiment: 0, sectors: [], symbol: s.symbol, ts: this.now() }, false);
      if (excess <= 0) continue;
      const deadline = this.now() + (g.clock.turbo ? 3 * 60_000 : 3 * 3_600_000);
      for (const acc of g.allAccounts()) {
        const q = -(acc.positions[s.symbol]?.qty ?? 0);
        if (q <= 0) continue;
        const need = Math.ceil((excess * q) / s.shortUsed);
        (acc.recalls ??= []).push({ symbol: s.symbol, targetShort: Math.max(0, q - need), deadline });
        g.markDirty(acc);
        g.notify(g.ownerOf(acc), { kind: 'margin', title: `Rückruf ${s.symbol}`, text: `Der Leihgeber ruft Aktien zurück: Reduziere deinen Short in ${s.symbol} bis ${new Date(deadline).toLocaleTimeString('de-DE', { timeZone: this.cfg.timezone })} auf höchstens ${Math.max(0, q - need)} Stück – sonst wird zwangsweise eingedeckt.`, email: 'margin' });
      }
    }
  }

  #processRecalls() {
    const now = this.now();
    for (const acc of this.g.allAccounts()) {
      if (!acc.recalls?.length) continue;
      const n = acc.recalls.length;
      acc.recalls = acc.recalls.filter((r) => {
        const q = -(acc.positions[r.symbol]?.qty ?? 0);
        if (q <= r.targetShort) return false;
        if (now < r.deadline) return true;
        const s = this.g.stocks.get(r.symbol);
        if (!this.isContinuous(s)) return true;
        const res = this.#submitContinuous(s, { ownerId: acc.id, group: this.g.ownerOf(acc), side: 'buy', type: 'limit', price: roundTick(s.last * 1.03), qty: q - r.targetShort, tif: 'ioc' }, true);
        if (res.order.filled) this.g.diag?.count('risiko', 'zwangseindeckungRueckruf');
        if (res.order.filled) this.g.notify(this.g.ownerOf(acc), { kind: 'margin', title: `Zwangseindeckung ${r.symbol}`, text: `${res.order.filled} Stück wegen Rückruf eingedeckt.` });
        return res.order.filled < q - r.targetShort;
      });
      if (acc.recalls.length !== n) this.g.markDirty(acc);   // nur speichern, wenn sich etwas geändert hat (Ausführungen markieren selbst)
    }
  }

  // ================================================================ Dividende
  /** Ex-Tag: Dividende buchen, Kurs/Trigger anpassen, ruhende Spielerorders löschen (Xetra-Praxis) */
  exDividend(s, amount, label = 'Dividende') {
    const coupon = label === 'Kupon';
    const g = this.g;
    let holders = 0;
    if (!coupon) g.etfs?.onDividend(s, amount);   // ETFs sammeln die Dividenden ihrer Aktien bis zur Ausschüttung
    for (const acc of g.allAccounts()) {
      const pos = acc.positions[s.symbol];
      if (!pos || pos.qty === 0) continue;
      const pay = pos.qty * amount;                 // Leerverkäufer zahlen die Dividende
      acc.cash += pay; acc.realized += pay;
      holders++;
      const owner = g.ownerOf(acc);
      const rec = { ts: this.now(), owner, account: acc.id, symbol: s.symbol, side: 'div', qty: pos.qty, price: amount, fee: 0, realized: pay, kind: coupon ? 'coupon' : 'dividend' };
      g.recordFill(rec);
      g.markDirty(acc);
      g.sendTo(owner, { type: 'dividend', symbol: s.symbol, amount: pay, tax: rec.tax ?? 0 });
      if (pay > 0 && !acc.owner && !coupon) {
        const p = g.players.get(owner);
        p.dividendCount = (p.dividendCount ?? 0) + 1;
        g.prog.event(p, 'dividend');
        if (p.dividendCount >= 5) g.unlock(p, 'dividend_5');
      }
    }
    for (const o of s.book.removeWhere((o) => !isBot(o.ownerId), 'cancelled')) {
      this.#dropChildren(o.id);   // wartende Bracket-Beine der gelöschten Order entfallen mit ihr
      const acc = g.account(o.ownerId);
      if (acc) g.markDirty(acc);
      g.notify(o.group, { kind: 'order', title: `Order ${s.symbol} gelöscht`, text: `Am Ex-Tag (${label}) werden ruhende Orders gelöscht (${o.side === 'buy' ? 'Kauf' : 'Verkauf'} ${o.qty - o.filled} Stück).` });
    }
    for (const c of this.condOrders) {
      if (c.symbol !== s.symbol) continue;
      if (c.trigger) c.trigger = Math.max(MIN_TICK, roundTick(c.trigger - amount));
      if (c.limit) c.limit = Math.max(MIN_TICK, roundTick(c.limit - amount));
      c.ref = Math.max(MIN_TICK, c.ref - amount);
      const a = g.account(c.accountId); if (a) g.markDirty(a);    // angepasste Stopps mitspeichern
    }
    const exPx = Math.max(MIN_TICK, roundTick(s.last - amount));
    // Turbos: Basispreis und Schwelle sinken genau um den Abschlag, vor der Kursänderung (derivatives.js)
    try { g.derivs?.exDividend(s, s.last - exPx, label); } catch (e) { console.warn('[hebel]', e.message); }
    s.fair = Math.max(0.5, s.fair - amount);
    s.last = exPx;
    s.prevClose = Math.max(MIN_TICK, s.prevClose - amount);
    s.refAuction = Math.max(MIN_TICK, (s.refAuction ?? s.last) - amount);
    g.log('market', `${s.symbol} ex ${label} ${fmt(amount)} € (${holders} Depots)`);
  }

  // ================================================================ Tagesablauf
  onNewDay() {
    this.marketHaltLevel = 0;
    const now = this.now();
    for (const s of this.g.stocks.values()) {
      if (s.allDay) {
        // Krypto läuft durch: eine laufende Unterbrechung endet regulär mit ihrer Auktion (früher hier ohne Auktion
        // abgebrochen – Kurs und Referenz blieben stehen, der nächste Abschluss am fairen Wert löste sofort die nächste
        // Unterbrechung aus, im Turbo mit kurzen Tagen tagelang)
        if (!s.volaEndsAt) s.refAuction = s.last;
      } else {
        s.volaEndsAt = 0;
        s.refAuction = s.close ?? s.last;
        s.volaStreak = 0;
      }
      for (const o of s.book.removeWhere((o) => !isBot(o.ownerId) && o.expireAt && o.expireAt < now)) {
        this.#dropChildren(o.id);
        const acc = this.g.account(o.ownerId); if (acc) this.g.markDirty(acc);
        this.g.notify(o.group, { kind: 'order', title: `Order ${s.symbol} abgelaufen`, text: `${o.side === 'buy' ? 'Kauf' : 'Verkauf'} ${o.qty - o.filled} Stück (Gültigkeit erreicht).` });
      }
    }
    this.#updateLending();
    this.#dailyRecalls();
  }

  /** Nach der Schlussauktion: Tagesorders verfallen, Leihgebühren und (alle paar Tage) Zinsen werden gebucht */
  onDayClose() {
    for (const s of this.g.stocks.values()) {
      for (const o of s.book.removeWhere((o) => isBot(o.ownerId), 'cancelled')) void o;
      const expired = s.book.removeWhere((o) => o.tif === 'day');
      if (expired.length) this.g.diag?.count('orders', 'verfallen', expired.length);
      const byOwner = new Map();
      for (const o of expired) {
        this.#dropChildren(o.id);
        byOwner.set(o.group, (byOwner.get(o.group) ?? 0) + 1);
        const acc = this.g.account(o.ownerId); if (acc) this.g.markDirty(acc);
      }
      for (const [pid, n] of byOwner) this.g.sendTo(pid, { type: 'condTriggered', text: `${n} ${n === 1 ? 'Tagesorder' : 'Tagesorders'} in ${s.symbol} ${n === 1 ? 'ist' : 'sind'} mit Handelsschluss verfallen` });
    }
    for (const acc of this.g.allAccounts()) {
      if (acc.borrowAccrued > 0.005) {
        const fee = Math.round(acc.borrowAccrued * 100) / 100;
        acc.borrowAccrued = 0;
        this.#bookFee(acc, fee, 'borrow');
      }
    }
    this.g.interest?.book();   // Zinsen gutschreiben bzw. belasten (alle interestBookDays Handelstage)
  }

  // ================================================================ Takt
  tick(dtMs) {
    const g = this.g;
    this.#updateLending();
    for (const s of g.stocks.values()) {
      const st = this.status(s);
      if (st === 'continuous') runBots(g, s, g.econ.volNow(s));
      else if (st === 'vola' || st === 'call') auctionLadder(g, s, g.econ.volNow(s));
      s.indicative = st === 'continuous' ? null : s.book.indicative(s.refAuction ?? s.last);
      s.toxic *= 0.995;
    }
    if (g.market.phase === 'continuous') {
      this.#endVolas();
      this.#processConditional();
      if (g.tickCount % 2 === 0 || this.openCheck) this.#checkMargins();
      this.openCheck = false;
      this.#processRecalls();
      if (g.tickCount % 5 === 0) this.#checkMarketHalt();
    } else {
      if (g.afterHours()) this.#eveningTick(dtMs);
    }
    if (g.market.phase !== 'continuous' && this.allDay().length) {
      // Börse zu: Krypto läuft weiter (Volatilitätsunterbrechungen, Stopps & Co. nur dort)
      this.#endVolas(this.allDay());
      this.#processConditional();
    }
    this.#accrueBorrow(dtMs);
    this.#flushImpactNotes();
    this.g.interest?.accrue(dtMs);   // Guthaben-, Rebate- und Sollzinsen abgrenzen (interest.js)
  }

  /** Persistierbare Orders eines Kontos (Buch + bedingt) */
  ordersOf(accId) {
    const out = [];
    for (const s of this.g.stocks.values()) {
      for (const o of s.book.openOrdersOf(accId)) {
        const { id, symbol, ownerId, group, side, type, price, qty, filled, ts, tif, expireAt, peak, meta } = o;
        out.push({ kind: 'book', id, symbol, ownerId, group, side, type, price, qty, filled, ts, tif, expireAt, peak, meta });
      }
    }
    for (const c of this.condOrders) if (c.accountId === accId) out.push({ kind: 'cond', ...c });
    return out;
  }
}

export { VIOLATIONS };
