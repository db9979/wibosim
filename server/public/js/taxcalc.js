// Abgeltungsteuer: reine Rechenregeln ohne DOM und ohne Spielzustand – Server (src/tax.js) und Orderticket rechnen gleich.
//
// Nach deutschem Vorbild, vereinfacht:
//  – 25 % Abgeltungsteuer plus 5,5 % Solidaritätszuschlag darauf (zusammen 26,375 %) auf realisierte Kursgewinne,
//    Dividenden, Ausschüttungen, Zinsen/Kupons und Gewinne aus Hebelprodukten.
//  – Zwei Verlusttöpfe: Verluste aus Aktien (auch Leerverkäufe) dürfen nur mit Aktiengewinnen verrechnet werden.
//    Alle übrigen Verluste (allgemeiner Topf) dürfen mit allen Erträgen verrechnet werden – auch mit Aktiengewinnen.
//  – Sparerpauschbetrag je Steuerjahr (= Saison) bleibt steuerfrei.
//  – Teilfreistellung: Bei Aktien-ETFs sind 30 % der Erträge (und Verluste) steuerfrei.
// Die Bank führt die Summen laufend: stock = Saldo aus Aktienverkäufen, other = Saldo aller übrigen Erträge.
// Die geschuldete Steuer ist eine Funktion dieser Summen; einbehalten wird immer nur der Unterschied zum bisher
// Gezahlten – spätere Verluste im selben Jahr führen so automatisch zu einer Erstattung.

export const SOLI = 0.055;
export const ETF_EXEMPT = 0.3;            // Teilfreistellung Aktienfonds
const c2 = (x) => Math.round(x * 100) / 100;

/** Steuersatz inkl. Solidaritätszuschlag (Standard 0,25 → 0,26375) */
export const fullRate = (rate = 0.25) => rate * (1 + SOLI);

/**
 * Töpfe und geschuldete Steuer aus den Jahressummen.
 * @param {{stock: number, other: number}} sums  @param {number} allowance  @param {number} rate (ohne Soli)
 */
export function taxState({ stock = 0, other = 0 } = {}, allowance = 1000, rate = 0.25) {
  const stockPos = Math.max(0, stock);
  const base = Math.max(0, stockPos + other);           // allgemeine Verluste mindern auch Aktiengewinne
  const taxable = Math.max(0, base - allowance);
  return {
    base, taxable,
    due: c2(taxable * fullRate(rate)),
    allowanceUsed: Math.min(allowance, base),
    allowanceLeft: Math.max(0, allowance - base),
    stockLossPot: Math.max(0, -stock),                    // nur mit künftigen Aktiengewinnen verrechenbar
    generalLossPot: Math.max(0, -(stockPos + other)),     // mit allen künftigen Erträgen verrechenbar
  };
}

/** Topf eines Ertrags: 'stock' (Aktienveräußerung) oder 'other'; ETF-Erträge mit Teilfreistellung */
export function bucketOf(kind, income) {
  if (income === 'dividend') return { pot: 'other', factor: kind === 'etf' ? 1 - ETF_EXEMPT : 1 };
  if (kind === 'stock') return { pot: 'stock', factor: 1 };
  if (kind === 'etf') return { pot: 'other', factor: 1 - ETF_EXEMPT };
  return { pot: 'other', factor: 1 };
}

/**
 * Steuerwirkung eines weiteren Ertrags (positiv = zusätzliche Steuer, negativ = Erstattung).
 * @param {{stock:number, other:number, paid:number}} t Stand des Steuerjahrs
 */
export function taxDelta(t, amount, { kind = 'stock', income = 'gain', allowance = 1000, rate = 0.25 } = {}) {
  const { pot, factor } = bucketOf(kind, income);
  const next = { stock: t.stock ?? 0, other: t.other ?? 0 };
  next[pot] += amount * factor;
  return c2(taxState(next, allowance, rate).due - (t.paid ?? 0));
}
