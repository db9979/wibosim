// Absichern mit einem Klick (reine Rechenfunktionen, ohne DOM): Stop-Loss bzw. Trailing-Stop für eine bestehende
// Position – Long: Stop-Verkauf unter dem Kurs, Short: Stop-Kauf über dem Kurs, immer für die ganze Stückzahl.

export const PROTECT_PCTS = [5, 10, 15];
export const STOP_TYPES = ['stop', 'stoplimit', 'trailing'];

const floor2 = (x) => Math.floor(x * 100 + 1e-6) / 100;
const ceil2 = (x) => Math.ceil(x * 100 - 1e-6) / 100;

/**
 * Stop für eine Position planen.
 * @param {{qty: number, avgCost: number, last: number, pct: number, trailing?: boolean, fees?: {taker: number, fixed: number}}} o
 * @returns {null | {side: 'buy'|'sell', qty: number, type: 'stop'|'trailing', trigger: number, trailPct: number|null,
 *   pnl: number, pnlPct: number, fee: number, short: boolean}} pnl: Ergebnis ab Einstand bei Auslösung (inkl. Gebühr, negativ = Verlust)
 */
export function protectPlan({ qty, avgCost, last, pct, trailing = false, fees = null }) {
  if (!qty || !(last > 0) || !(pct > 0 && pct < 100)) return null;
  const short = qty < 0, n = Math.abs(qty);
  // auf Cent nach außen runden: der Auslöser liegt immer echt unter (Long) bzw. über (Short) dem Kurs
  const trigger = short ? ceil2(last * (1 + pct / 100)) : floor2(last * (1 - pct / 100));
  if (!(trigger > 0) || (short ? trigger <= last : trigger >= last)) return null;
  const fee = fees ? n * trigger * (fees.taker ?? 0) + (fees.fixed ?? 0) : 0;
  const pnl = avgCost > 0 ? (short ? avgCost - trigger : trigger - avgCost) * n - fee : NaN;
  const pnlPct = avgCost > 0 ? (trigger / avgCost - 1) * 100 * (short ? -1 : 1) : NaN;
  return { side: short ? 'buy' : 'sell', qty: n, type: trailing ? 'trailing' : 'stop', trigger, trailPct: trailing ? pct : null, pnl, pnlPct, fee, short };
}

/** Order für die vorhandene Schnittstelle („order“) aus dem Plan */
export function protectOrder(plan, symbol, account = 'main') {
  const o = { symbol, side: plan.side, orderType: plan.type, qty: plan.qty, account };
  if (plan.type === 'trailing') o.trailPct = plan.trailPct; else o.trigger = plan.trigger;
  return o;
}

/** alle Stops (Stop-Loss, Stop-Limit, Trailing) einer Position, engster zuerst */
export function stopsOf(cond, symbol, qty) {
  if (!qty) return [];
  const side = qty > 0 ? 'sell' : 'buy';
  const list = (cond ?? []).filter((c) => c.symbol === symbol && c.side === side && STOP_TYPES.includes(c.type));
  return list.sort((a, b) => (qty > 0 ? b.trigger - a.trigger : a.trigger - b.trigger));
}

/**
 * Bestehende Absicherung einer Position in den bedingten Orders des Depots finden.
 * @param {{symbol, side, type, id, trigger, trailPct?, oco?, qty}[]} cond  @param {string} symbol  @param {number} qty Positionsgröße (±)
 * @returns {null | {order: object, count: number, oco: boolean}}
 */
export function findStop(cond, symbol, qty) {
  if (!qty) return null;
  const side = qty > 0 ? 'sell' : 'buy';
  const list = (cond ?? []).filter((c) => c.symbol === symbol && c.side === side && STOP_TYPES.includes(c.type));
  if (!list.length) return null;
  // der engste Stop zuerst (Long: höchster Auslöser, Short: niedrigster)
  list.sort((a, b) => (qty > 0 ? b.trigger - a.trigger : a.trigger - b.trigger));
  const order = list[0];
  return { order, count: list.length, oco: !!order.oco };
}

/** Abstand eines Auslösers zum Kurs in Prozent (immer positiv, null bei fehlenden Daten) */
export function stopDistance(trigger, last) {
  return trigger > 0 && last > 0 ? Math.abs(trigger / last - 1) * 100 : null;
}
