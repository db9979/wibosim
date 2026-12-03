// Trade-Journal & Kurshistorie in SQLite (eingebautes node:sqlite, keine Zusatzpakete).
// Geschrieben werden nur Ausführungen von Spielern und Tagesschlusskurse – schont die SD-Karte des Pi.
// Fällt auf einen Speicher im RAM zurück, falls node:sqlite nicht verfügbar ist.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './settings.js';

let db = null;
const mem = { fills: [], bars: [] };

try {
  const { DatabaseSync } = await import('node:sqlite');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  db = new DatabaseSync(path.join(DATA_DIR, 'wibosim.db'));
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS fills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts INTEGER NOT NULL, owner TEXT NOT NULL, account TEXT NOT NULL, season INTEGER NOT NULL,
      symbol TEXT NOT NULL, side TEXT NOT NULL, qty INTEGER NOT NULL, price REAL NOT NULL,
      fee REAL NOT NULL, realized REAL NOT NULL, kind TEXT NOT NULL DEFAULT 'trade'
    );
    CREATE INDEX IF NOT EXISTS fills_owner ON fills(owner, ts);
    CREATE TABLE IF NOT EXISTS daily_bars (
      symbol TEXT NOT NULL, day INTEGER NOT NULL, ts INTEGER NOT NULL,
      o REAL, h REAL, l REAL, c REAL, v INTEGER, PRIMARY KEY (symbol, day)
    );
  `);
  console.log('[db] SQLite aktiv');
} catch (e) {
  console.warn(`[db] SQLite nicht verfügbar (${e.message}) – Journal nur im Arbeitsspeicher`);
}

const insFill = db?.prepare('INSERT INTO fills (ts, owner, account, season, symbol, side, qty, price, fee, realized, kind) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
const insBar = db?.prepare('INSERT OR REPLACE INTO daily_bars (symbol, day, ts, o, h, l, c, v) VALUES (?,?,?,?,?,?,?,?)');

export const dbEnabled = !!db;

export function recordFill(f) {
  if (insFill) insFill.run(f.ts, f.owner, f.account, f.season, f.symbol, f.side, f.qty, f.price, f.fee, f.realized, f.kind ?? 'trade');
  else { mem.fills.push(f); if (mem.fills.length > 5000) mem.fills.shift(); }
}

export function recordBar(b) {
  if (insBar) insBar.run(b.symbol, b.day, b.ts, b.o, b.h, b.l, b.c, b.v);
  else { mem.bars.push(b); if (mem.bars.length > 5000) mem.bars.shift(); }
}

export function journal(owner, season, limit = 200) {
  if (db) {
    return db.prepare('SELECT ts, account, symbol, side, qty, price, fee, realized, kind FROM fills WHERE owner = ? AND season = ? ORDER BY id DESC LIMIT ?')
      .all(owner, season, limit);
  }
  return mem.fills.filter((f) => f.owner === owner && f.season === season).slice(-limit).reverse();
}

/** Kennzahlen fürs Journal: Trefferquote, Ø Gewinn/Verlust, bester/schlechtester Trade */
export function journalStats(owner, season) {
  const rows = db
    ? db.prepare("SELECT realized, symbol FROM fills WHERE owner = ? AND season = ? AND kind = 'trade' AND realized != 0 AND account NOT LIKE 'b:%'").all(owner, season)
    : mem.fills.filter((f) => f.owner === owner && f.season === season && f.kind === 'trade' && f.realized !== 0 && !f.account.startsWith('b:'));
  const closes = rows; // realized ≠ 0 nur bei (Teil-)Schließungen
  const wins = closes.filter((r) => r.realized > 0);
  const losses = closes.filter((r) => r.realized < 0);
  const sum = (a) => a.reduce((x, r) => x + r.realized, 0);
  const bySymbol = {};
  for (const r of closes) bySymbol[r.symbol] = (bySymbol[r.symbol] ?? 0) + r.realized;
  return {
    closedTrades: closes.length,
    winRate: closes.length ? wins.length / closes.length : 0,
    avgWin: wins.length ? sum(wins) / wins.length : 0,
    avgLoss: losses.length ? sum(losses) / losses.length : 0,
    best: closes.length ? Math.max(...closes.map((r) => r.realized)) : 0,
    worst: closes.length ? Math.min(...closes.map((r) => r.realized)) : 0,
    profitFactor: losses.length ? sum(wins) / Math.abs(sum(losses)) : null,
    bySymbol,
  };
}

export function dailyBars(symbol, limit = 120) {
  if (db) return db.prepare('SELECT day, ts, o, h, l, c, v FROM daily_bars WHERE symbol = ? ORDER BY day DESC LIMIT ?').all(symbol, limit).reverse();
  return mem.bars.filter((b) => b.symbol === symbol).slice(-limit);
}
