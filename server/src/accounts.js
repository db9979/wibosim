// Kontoführung: Positionen (long & short), Durchschnittskurse, realisierte G/V, Margin.
// Ein „Konto“ ist entweder das Hauptdepot eines Spielers (das Spielerobjekt selbst)
// oder ein Battle-Depot. Beide haben: cash, positions{sym:{qty,avgCost}}, realized, fees, trades.

/** Bucht eine Ausführung. signedQty > 0 = Kauf, < 0 = Verkauf. Gibt die realisierte Brutto-G/V (vor Gebühren) zurück; 0 beim Eröffnen. */
export function applyFill(acc, symbol, signedQty, price, fee) {
  // vor der ersten Änderung: Eine Zahl, die keine ist, machte Bargeld und Bestand dauerhaft unbrauchbar
  if (!Number.isFinite(signedQty) || !Number.isFinite(price) || !Number.isFinite(fee)) throw new Error(`Buchung ${symbol} abgelehnt: Stück ${signedQty}, Preis ${price}, Gebühr ${fee}`);
  const pos = (acc.positions[symbol] ??= { qty: 0, avgCost: 0 });
  let realized = 0;
  if (pos.qty === 0 || Math.sign(pos.qty) === Math.sign(signedQty)) {
    // Position eröffnen/aufstocken (long oder short)
    const q = Math.abs(pos.qty); const dq = Math.abs(signedQty);
    pos.avgCost = (q * pos.avgCost + dq * price) / (q + dq);
  } else {
    // Position reduzieren, schließen oder drehen
    const closeQty = Math.min(Math.abs(pos.qty), Math.abs(signedQty));
    realized = closeQty * (price - pos.avgCost) * Math.sign(pos.qty);
    if (Math.abs(signedQty) > Math.abs(pos.qty)) pos.avgCost = price; // Seitenwechsel
  }
  pos.qty += signedQty;
  if (pos.qty === 0) delete acc.positions[symbol];
  acc.cash -= signedQty * price + fee;
  acc.fees = (acc.fees ?? 0) + fee;
  acc.realized = (acc.realized ?? 0) + realized - fee;
  acc.trades = (acc.trades ?? 0) + 1;
  return realized;
}

export function exposure(acc, priceOf) {
  let long = 0; let short = 0;
  for (const [sym, pos] of Object.entries(acc.positions)) {
    const v = pos.qty * priceOf(sym, pos.qty);   // Margin: Kurs je Richtung (game.marginPriceOf)
    if (v > 0) long += v; else short -= v;
  }
  return { long, short };
}

export function equityOf(acc, priceOf) {
  const { long, short } = exposure(acc, priceOf);
  return acc.cash + long - short;
}

/**
 * Margin-Kennzahlen.
 * - Leerverkaufserlöse liegen als Sicherheit fest und stehen nicht für Käufe zur Verfügung.
 * - Initial Margin: Eigenkapital ≥ initialMargin × Short-Exposure (nach der neuen Order).
 * - Maintenance Margin: fällt das Eigenkapital unter maintMargin × Short-Exposure → Zwangsglattstellung.
 */
export function marginInfo(acc, priceOf, { initialMargin, maintMargin }) {
  const { long, short } = exposure(acc, priceOf);
  const equity = acc.cash + long - short;
  return {
    equity, long, short,
    buyingPower: acc.cash - short,                       // Cash abzüglich gebundener Short-Erlöse
    shortCapacity: Math.max(0, equity / initialMargin - short), // wie viel € noch leerverkauft werden darf
    usage: short > 0 ? (maintMargin * short) / Math.max(1e-9, equity) : 0, // ≥ 1 → Margin Call
  };
}
