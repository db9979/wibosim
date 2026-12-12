// Mini-Kurven (Sparklines) für Listen wie die Depot-Positionen: die letzten Tagesschlüsse je Wert in einer Antwort.
// Nur lesend (Aktion „sparks“, READ_ONLY); höchstens MAX_SYMS Werte und MAX_DAYS Tage je Anfrage.

export const MAX_SYMS = 40;
export const MAX_DAYS = 30;

/**
 * @param {{stocks: Map<string, any>, store: {dailyBars: (s: string, n: number) => {c: number}[]}}} g
 * @param {unknown} symbols Liste der Kürzel  @param {unknown} days Anzahl Tage (Standard 10)
 * @returns {{days: number, closes: Record<string, number[]>}}
 */
export function sparkCloses(g, symbols, days = 10) {
  const n = Math.max(2, Math.min(MAX_DAYS, Math.round(Number(days)) || 10));
  const list = [...new Set((Array.isArray(symbols) ? symbols : []).map((s) => String(s ?? '').slice(0, 16)))].filter((s) => g.stocks.has(s)).slice(0, MAX_SYMS);
  const closes = {};
  for (const sym of list) {
    let rows = [];
    try { rows = g.store.dailyBars(sym, n); } catch { rows = []; }
    closes[sym] = rows.map((r) => r.c).filter((c) => Number.isFinite(c) && c > 0).map((c) => Math.round(c * 10000) / 10000);
  }
  return { days: n, closes };
}
