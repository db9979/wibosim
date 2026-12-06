// Abend-/Wochenendhandel: Wird eine Order beim Market Maker sofort ausgeführt – und zu welchem Preis? (reine Rechnung,
// ohne DOM; gleiche Regel wie der Server in exchange.js placeEvening: Kauf zum Brief, Verkauf zum Geld, ein Limit
// muss diesen Kurs erreichen, sonst wird die Order abgelehnt statt ausgeführt).

/**
 * @param {{bid:number, ask:number}} eve  Quote des Market Makers
 * @param {'buy'|'sell'} side
 * @param {string} type  'market' oder 'limit'
 * @param {number} [lim] Limit bei type 'limit'
 * @returns {{fills:boolean, price:number|null, quote:number|null}} price = Ausführungskurs (Quote), wenn ausgeführt
 */
export function eveFill(eve, side, type, lim) {
  const quote = side === 'buy' ? eve?.ask : eve?.bid;
  if (!(quote > 0)) return { fills: false, price: null, quote: null };
  if (type !== 'limit') return { fills: true, price: quote, quote };
  if (!(lim > 0)) return { fills: false, price: null, quote };
  const ok = side === 'buy' ? quote <= lim + 1e-9 : quote >= lim - 1e-9;
  return { fills: ok, price: ok ? quote : null, quote };
}
