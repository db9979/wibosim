// Eigene Trades im Kurschart: Käufe und Verkäufe eines Spielers in einem Wert (laufende Saison, alle eigenen Depots).
// Liest die gespeicherten Ausführungen aus SQLite plus die noch nicht geschriebenen (g.pendingFills). Nur Handel
// (Kauf/Verkauf), keine Gebühren, Dividenden oder Steuerbuchungen. Höchstens MAX_TRADES, die jüngsten zuerst gekürzt.

export const MAX_TRADES = 200;
const SIDES = new Set(['buy', 'sell']);
const stmts = new WeakMap();   // Datenbank → vorbereitete Abfrage (einmal je Datenbank)

/** Konto-Kennung der Ausführung → 'main' | 'battle' | 'fund' */
export function accountKind(acc) {
  const a = String(acc ?? '');
  return a.startsWith('b:') ? 'battle' : a.startsWith('f:') ? 'fund' : 'main';
}

/** Zeilen auf das Nötige kürzen und aufsteigend sortieren */
export function shapeTrades(rows, max = MAX_TRADES) {
  return rows
    .filter((r) => SIDES.has(r.side) && r.qty > 0 && r.price > 0)
    .sort((a, b) => a.ts - b.ts)
    .slice(-max)
    .map((r) => ({ ts: r.ts, side: r.side, qty: r.qty, price: r.price, acc: accountKind(r.account) }));
}

/**
 * @param {any} g Spiel  @param {{id: string}} p Spieler  @param {string} symbol
 * @returns {{ts:number, side:'buy'|'sell', qty:number, price:number, acc:string}[]}
 */
export function myTrades(g, p, symbol) {
  const sym = String(symbol ?? '');
  if (!g.stocks.has(sym)) throw new Error('Unbekanntes Wertpapier');
  const season = g.season?.n ?? 1;
  let rows = [];
  const db = g.store?.db;
  if (db) {
    let st = stmts.get(db);
    if (!st) {
      st = db.prepare("SELECT ts, account, side, qty, price FROM fills WHERE owner = ? AND season = ? AND symbol = ? AND side IN ('buy', 'sell') ORDER BY id DESC LIMIT ?");
      stmts.set(db, st);
    }
    rows = st.all(p.id, season, sym, MAX_TRADES);
  }
  for (const f of g.pendingFills ?? []) if (f.owner === p.id && f.symbol === sym && (f.season ?? season) === season) rows.push(f);
  return shapeTrades(rows);
}
