// Chance-Risiko-Planer (reine Rechnung, ohne DOM): Einstieg, Stop und Ziel ergeben das Chance-Risiko-Verhältnis
// (R-Vielfaches: Gewinn bis zum Ziel in Einheiten des Risikos bis zum Stop) und – über das Risikobudget in Prozent des
// Depots – die Stückzahl (possize.js rechnet Gebühren, Kaufkraft und Leerverkaufsgrenzen ein).
import { positionSize } from './possize.js';

/**
 * @param {object} o
 * @param {number} o.entry   Einstieg (€ je Stück)
 * @param {number} o.stop    Stop (€): unter dem Einstieg = Kauf (Long), darüber = Leerverkauf (Short)
 * @param {number} [o.target] Ziel (€): auf der Gewinnseite des Einstiegs
 * @param {number} [o.riskPct] Risikobudget in % des Depotwerts
 * @param {number} [o.equity]  Depotwert
 * Weitere Felder (available, shortCapacity, pos, noShort, fees, maxQty) gehen an positionSize.
 * @returns {{ok: boolean, why?: string, side: 'buy'|'sell'|null, r: number, riskPerShare: number, rewardPerShare: number,
 *   qty: number, riskEur: number, rewardEur: number, needWin: number, stopPct: number, capped: string|null, budget: number}}
 */
export function riskPlan(o) {
  const entry = Number(o.entry), stop = Number(o.stop), target = Number(o.target);
  const base = { ok: false, side: null, r: NaN, riskPerShare: NaN, rewardPerShare: NaN, qty: 0, riskEur: 0, rewardEur: 0, needWin: NaN, stopPct: NaN, capped: null, budget: 0 };
  if (!(entry > 0)) return { ...base, why: 'Einstieg fehlt' };
  if (!(stop > 0)) return { ...base, why: 'Stop fehlt' };
  if (stop === entry) return { ...base, why: 'Stop liegt auf dem Einstieg' };
  const side = stop < entry ? 'buy' : 'sell';
  const riskPerShare = Math.abs(entry - stop);
  const stopPct = (riskPerShare / entry) * 100;
  const out = { ...base, side, riskPerShare, stopPct };
  if (Number.isFinite(target) && target > 0) {
    const reward = side === 'buy' ? target - entry : entry - target;
    if (reward <= 0) return { ...out, why: side === 'buy' ? 'Ziel muss über dem Einstieg liegen' : 'Ziel muss unter dem Einstieg liegen' };
    out.rewardPerShare = reward;
    out.r = reward / riskPerShare;
    out.needWin = 1 / (1 + out.r);   // Trefferquote, ab der sich der Plan auf Dauer trägt (ohne Gebühren)
  }
  if (stopPct >= 100) return { ...out, why: 'Stop zu weit entfernt' };
  const ps = positionSize({ price: entry, stopPct, side, riskPct: o.riskPct, equity: o.equity, riskEur: o.riskEur,
    available: o.available, shortCapacity: o.shortCapacity, pos: o.pos, noShort: o.noShort, fees: o.fees, maxQty: o.maxQty });
  out.budget = ps.budget;
  out.capped = ps.capped;
  if (!ps.ok) return { ...out, why: ps.why };
  out.qty = ps.qty;
  out.riskEur = ps.risk;
  out.rewardEur = Number.isFinite(out.rewardPerShare) ? ps.qty * out.rewardPerShare : 0;
  out.ok = true;
  return out;
}

/** Text zum R-Vielfachen („1 : 2,5“) */
export const rText = (r) => (Number.isFinite(r) ? `1 : ${String(Math.round(r * 10) / 10).replace('.', ',')}` : '–');

/** Startwerte für den Planer aus dem letzten Kurs: Stop 3 % darunter, Ziel 6 % darüber (Long) */
export function planDefaults(last, side = 'buy') {
  if (!(last > 0)) return null;
  const r2 = (x) => Math.round(x * 100) / 100;
  return side === 'sell' ? { entry: r2(last), stop: r2(last * 1.03), target: r2(last * 0.94) } : { entry: r2(last), stop: r2(last * 0.97), target: r2(last * 1.06) };
}
