// Börsenaufsicht (WiBaFin – Wirtschafts- und Börsenaufsicht des Spiels).
// Erkennt typische Manipulationen zwischen Spielern und meldet Befunde an die Engine,
// die daraufhin verwarnt, Bußgelder verhängt oder Battles annulliert.

const WINDOW = 10 * 60_000;

export const VIOLATIONS = {
  offmarket: 'Geschäft weit abseits des Marktpreises zwischen Spielern (Vermögensverschiebung)',
  pairing:   'Auffällig häufiger Handel zwischen denselben Spielern (abgesprochene Geschäfte)',
  battle:    'Handel mit dem eigenen Battle-Gegner (Battle-Manipulation)',
  spoofing:  'Große Orders, die kurz nach dem Einstellen wieder gelöscht werden (Spoofing)',
};

export class Regulator {
  constructor() {
    this.pairTrades = new Map(); // "a|b" -> [ts]
    this.cancels = new Map();    // ownerId -> [ts]
  }

  /**
   * Prüft ein Geschäft, an dem auf beiden Seiten Spieler beteiligt sind.
   * @returns Array von { owner, kind, detail }
   */
  checkTrade({ buyerOwner, sellerOwner, price, qty, refPrice, battleOpponents }) {
    const out = [];
    if (!buyerOwner || !sellerOwner || buyerOwner === sellerOwner) return out;
    const dev = Math.abs(price / refPrice - 1);
    const notional = price * qty;
    if (dev > 0.03 && notional > 2_000) {
      const detail = `${qty} Stück zu ${price.toFixed(2)} € (${(dev * 100).toFixed(1)} % vom Markt)`;
      out.push({ owner: buyerOwner, kind: 'offmarket', detail }, { owner: sellerOwner, kind: 'offmarket', detail });
    }
    const key = [buyerOwner, sellerOwner].sort().join('|');
    const now = Date.now();
    const list = (this.pairTrades.get(key) ?? []).filter((t) => now - t < WINDOW);
    list.push(now);
    this.pairTrades.set(key, list);
    if (list.length === 8) { // einmal pro Häufung melden
      const detail = `${list.length} Geschäfte miteinander in 10 Minuten`;
      out.push({ owner: buyerOwner, kind: 'pairing', detail }, { owner: sellerOwner, kind: 'pairing', detail });
    }
    if (battleOpponents) {
      const detail = `Geschäft mit Battle-Gegner: ${qty} Stück zu ${price.toFixed(2)} €`;
      out.push({ owner: buyerOwner, kind: 'battle', detail }, { owner: sellerOwner, kind: 'battle', detail });
    }
    return out;
  }

  /** Storno einer Order: große Orders, die nach < 5 s gelöscht werden, zählen als Spoofing-Indiz. */
  checkCancel({ owner, order, avgVolumePerTrade }) {
    if (!owner) return [];
    const age = Date.now() - order.ts;
    const rest = order.qty - order.filled;
    if (age > 5_000 || rest < Math.max(500, avgVolumePerTrade * 10)) return [];
    const now = Date.now();
    const list = (this.cancels.get(owner) ?? []).filter((t) => now - t < 5 * 60_000);
    list.push(now);
    this.cancels.set(owner, list);
    return list.length === 6 ? [{ owner, kind: 'spoofing', detail: `${list.length} große Orders innerhalb von Sekunden gelöscht` }] : [];
  }

  cleanup() {
    const now = Date.now();
    for (const [k, v] of this.pairTrades) if (!v.some((t) => now - t < WINDOW)) this.pairTrades.delete(k);
    for (const [k, v] of this.cancels) if (!v.some((t) => now - t < 5 * 60_000)) this.cancels.delete(k);
  }
}
