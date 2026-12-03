// Orderbuch mit Preis-Zeit-Priorität (wie Xetra / NASDAQ).
// Unterstützt Limit- und Market-Orders, Teilausführungen und Stornos.

let nextOrderId = 1;
let nextTradeId = 1;

export const TICK = 0.01;
export const roundTick = (p) => Math.round(Math.round(p / TICK) * TICK * 100) / 100;

export class OrderBook {
  constructor(symbol) {
    this.symbol = symbol;
    this.bids = []; // absteigend nach Preis, dann Zeit
    this.asks = []; // aufsteigend nach Preis, dann Zeit
    this.orders = new Map();
  }

  bestBid() { return this.bids[0]?.price ?? null; }
  bestAsk() { return this.asks[0]?.price ?? null; }

  /**
   * @param {{ownerId:string, side:'buy'|'sell', type:'limit'|'market', qty:number, price?:number}} o
   * @param {(order, qty, price) => boolean} [canFill] Risikoprüfung pro Teilausführung
   * @returns {{order, trades: Array}}
   */
  submit(o, canFill = () => true) {
    const order = {
      id: nextOrderId++,
      symbol: this.symbol,
      ownerId: o.ownerId,          // Konto (Hauptdepot oder Battle-Depot)
      group: o.group ?? o.ownerId, // wirtschaftlich Berechtigter (Spieler) – für Self-Trade-Prevention
      side: o.side,
      type: o.type,
      price: o.type === 'limit' ? roundTick(o.price) : null,
      qty: Math.floor(o.qty),
      filled: 0,
      ts: Date.now(),
      status: 'open',
    };
    const trades = [];
    const book = order.side === 'buy' ? this.asks : this.bids;
    const crosses = (lvl) =>
      order.type === 'market' ||
      (order.side === 'buy' ? lvl.price <= order.price : lvl.price >= order.price);

    while (order.filled < order.qty && book.length && crosses(book[0])) {
      const resting = book[0];
      // Self-Trade-Prevention: eigene ruhende Order (auch aus anderem Depot desselben Spielers) wird storniert
      if (resting.group === order.group) {
        this.#remove(resting, 'cancelled');
        continue;
      }
      const qty = Math.min(order.qty - order.filled, resting.qty - resting.filled);
      if (!canFill(order, resting, qty, resting.price)) break;
      order.filled += qty;
      resting.filled += qty;
      const buyer = order.side === 'buy' ? order : resting;
      const seller = order.side === 'buy' ? resting : order;
      trades.push({
        id: nextTradeId++,
        symbol: this.symbol,
        price: resting.price,
        qty,
        buyOrderId: buyer.id,
        sellOrderId: seller.id,
        buyerId: buyer.ownerId,
        sellerId: seller.ownerId,
        aggressor: order.side,
        ts: Date.now(),
      });
      if (resting.filled >= resting.qty) this.#remove(resting, 'filled');
    }

    if (order.filled >= order.qty) order.status = 'filled';
    else if (order.type === 'market') order.status = order.filled ? 'partial-cancelled' : 'cancelled';
    else this.#rest(order);
    return { order, trades };
  }

  /** Storno; group (Spieler) muss passen, falls angegeben */
  cancel(orderId, group) {
    const o = this.orders.get(orderId);
    if (!o || (group && o.group !== group)) return null;
    this.#remove(o, 'cancelled');
    return o;
  }

  cancelAllOf(ownerId) {
    for (const o of [...this.orders.values()]) if (o.ownerId === ownerId) this.#remove(o, 'cancelled');
  }

  openOrdersOf(ownerId) {
    return [...this.orders.values()].filter((o) => o.ownerId === ownerId);
  }

  openOrdersOfGroup(group) {
    return [...this.orders.values()].filter((o) => o.group === group);
  }

  /** Aggregierte Markttiefe (Level 2) */
  depth(levels = 10) {
    const agg = (side) => {
      const out = [];
      for (const o of side) {
        const rest = o.qty - o.filled;
        const last = out[out.length - 1];
        if (last && Math.abs(last.price - o.price) < TICK / 2) { last.qty += rest; last.count++; }
        else if (out.length < levels) out.push({ price: o.price, qty: rest, count: 1 });
        else break;
      }
      return out;
    };
    return { bids: agg(this.bids), asks: agg(this.asks) };
  }

  #rest(order) {
    order.status = order.filled ? 'partial' : 'open';
    const side = order.side === 'buy' ? this.bids : this.asks;
    const better = order.side === 'buy' ? (a, b) => a > b : (a, b) => a < b;
    let i = side.findIndex((o) => better(order.price, o.price));
    if (i === -1) i = side.length;
    side.splice(i, 0, order);
    this.orders.set(order.id, order);
  }

  #remove(order, status) {
    const side = order.side === 'buy' ? this.bids : this.asks;
    const i = side.indexOf(order);
    if (i !== -1) side.splice(i, 1);
    this.orders.delete(order.id);
    order.status = status;
  }
}
