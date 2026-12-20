// Orderbuch-Schieflage (reine Rechnung, ohne DOM): Verhältnis von Kauf- zu Verkaufsvolumen in der Nähe der Mitte.
// Gezählt wird das Volumen der Gebote im Band ±pct % um die Mitte aus bestem Geld und Brief. −1 = nur Verkaufsorders,
// +1 = nur Kauforders, 0 = ausgeglichen. Eine Schieflage zeigt, wo gerade mehr Orders warten – nicht, wohin der Kurs geht.

/**
 * @param {{bids?: {price: number, qty: number}[], asks?: {price: number, qty: number}[]}} depth
 * @param {{pct?: number}} [o] Bandbreite in Prozent um die Mitte (Standard 1 %)
 * @returns {{ok: boolean, imb: number, bid: number, ask: number, mid: number, pct: number, lo: number, hi: number}}
 */
export function bookImbalance(depth, { pct = 1 } = {}) {
  const bids = (depth?.bids ?? []).filter((l) => l?.price > 0 && l?.qty > 0);
  const asks = (depth?.asks ?? []).filter((l) => l?.price > 0 && l?.qty > 0);
  const p = Math.max(0.05, Math.min(20, Number(pct) || 1));
  const none = { ok: false, imb: 0, bid: 0, ask: 0, mid: NaN, pct: p, lo: NaN, hi: NaN };
  if (!bids.length || !asks.length) return none;
  const bb = Math.max(...bids.map((l) => l.price)), ba = Math.min(...asks.map((l) => l.price));
  const mid = (bb + ba) / 2;
  const lo = mid * (1 - p / 100), hi = mid * (1 + p / 100);
  let bid = 0, ask = 0;
  for (const l of bids) if (l.price >= lo - 1e-9) bid += l.qty;
  for (const l of asks) if (l.price <= hi + 1e-9) ask += l.qty;
  if (bid + ask <= 0) return { ...none, mid, lo, hi };
  return { ok: true, imb: (bid - ask) / (bid + ask), bid, ask, mid, pct: p, lo, hi };
}

/** Einordnung in Worten (ab ±0,2 deutlich, ab ±0,5 stark) */
export function skewWord(imb) {
  const a = Math.abs(imb);
  if (!Number.isFinite(imb) || a < 0.2) return 'ausgeglichen';
  return `${a >= 0.5 ? 'starkes ' : ''}${imb > 0 ? 'Übergewicht Kauf' : 'Übergewicht Verkauf'}`;
}

/** Verlauf je Balken: zu jedem Balken der letzte Messwert bis zu seinem Ende (samples aufsteigend {t, imb}) */
export function skewSeries(bars, samples, barMs) {
  const out = new Array(bars.length).fill(NaN);
  if (!samples?.length) return out;
  let j = 0, cur = NaN;
  for (let i = 0; i < bars.length; i++) {
    const t = bars[i].t ?? bars[i].ts;
    const end = i + 1 < bars.length ? (bars[i + 1].t ?? bars[i + 1].ts) : t + (barMs || 60_000);
    while (j < samples.length && samples[j].t < end) { cur = samples[j].imb; j++; }
    if (samples[0].t < end && j > 0) out[i] = cur;
  }
  return out;
}

export const SKEW_HELP = 'Orderbuch-Schieflage: Wie viel Stück warten in der Nähe des aktuellen Kurses auf der Kaufseite (Geld) im Vergleich zur Verkaufsseite (Brief)? Gezählt werden alle Orders bis zu der gewählten Spanne um die Mitte. Ein Übergewicht zeigt nur, wo gerade mehr Interesse liegt – Orders können jederzeit gelöscht werden, und große Käufer zeigen sich oft gar nicht. Kein Kauf- oder Verkaufssignal.';
