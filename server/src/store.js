// Persistenz in SQLite (eingebautes node:sqlite) – die einzige „Wahrheit“ für Spieler, Depots, Orders,
// Sitzungen, Journal, Kommentare und Audit-Log. Pro Spieltakt wird höchstens EINE Transaktion geschrieben,
// die Fills, geänderte Depots und Orders gemeinsam enthält (konsistent nach Absturz, schont die SD-Karte).
// Nach Börsenschluss wird eine Sicherung erstellt (7 Generationen).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Worker } from 'node:worker_threads';
import { candleCap } from './candlecap.js';
import { packedJson, unpackRows } from './metapack.js';

/** Sicherung in einem eigenen Thread (eigene Leseverbindung, VACUUM INTO): blockiert den Spieltakt nicht */
const BACKUP_WORKER = `
const { DatabaseSync } = require('node:sqlite');
const { workerData, parentPort } = require('node:worker_threads');
const t0 = Date.now();
try {
  const db = new DatabaseSync(workerData.file, { readOnly: true });
  try { db.exec("VACUUM INTO '" + workerData.target.replace(/'/g, "''") + "'"); } finally { db.close(); }
  parentPort.postMessage({ ok: true, ms: Date.now() - t0 });
} catch (e) { parentPort.postMessage({ ok: false, error: e.message }); }
`;

/** Tägliche Sicherung höchstens so oft neu schreiben (Turbo: viele Handelstage am selben Kalendertag) */
let dailySeq = 0;
export const DAILY_BACKUP_MIN_AGE_MS = 3_600_000;

const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA synchronous = NORMAL;
  PRAGMA journal_size_limit = 16777216; -- WAL-Datei nach einem Checkpoint auf höchstens 16 MB kürzen (wächst sonst nach großen Transaktionen nie zurück)
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS accounts (id TEXT PRIMARY KEY, owner TEXT NOT NULL, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, account TEXT NOT NULL, data TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS orders_account ON orders(account);
  CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, player TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL);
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
  CREATE TABLE IF NOT EXISTS comments (id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT NOT NULL, ts INTEGER NOT NULL,
    player TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS comments_target ON comments(target, id);
  CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, detail TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS api_keys (id TEXT PRIMARY KEY, player TEXT NOT NULL, hash TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
    scope TEXT NOT NULL, prefix TEXT NOT NULL, created INTEGER NOT NULL, last_used INTEGER, calls INTEGER NOT NULL DEFAULT 0,
    orders INTEGER NOT NULL DEFAULT 0, season_used INTEGER, revoked INTEGER);
  CREATE INDEX IF NOT EXISTS api_keys_player ON api_keys(player);
  CREATE TABLE IF NOT EXISTS energy_cache (key TEXT PRIMARY KEY, ts INTEGER NOT NULL, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS dms (id INTEGER PRIMARY KEY AUTOINCREMENT, conv TEXT NOT NULL, ts INTEGER NOT NULL,
    sender TEXT NOT NULL, recipient TEXT NOT NULL, text TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS dms_conv ON dms(conv, id);
  CREATE INDEX IF NOT EXISTS dms_sender ON dms(sender, ts);
  CREATE INDEX IF NOT EXISTS dms_recipient ON dms(recipient, id);
  CREATE TABLE IF NOT EXISTS dm_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, msg INTEGER NOT NULL,
    reporter TEXT NOT NULL, reason TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, outcome TEXT);
  -- Intraday-Kerzen je Wert (früher im Meta-Eintrag „stocks“, bei jedem Speichern komplett neu geschrieben)
  CREATE TABLE IF NOT EXISTS candles (symbol TEXT NOT NULL, t INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (symbol, t));
  CREATE TABLE IF NOT EXISTS season_reviews (player TEXT NOT NULL, season INTEGER NOT NULL, ts INTEGER NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (player, season));
  -- Zeichnungen im Kurschart je Spieler und Wert (chartdrawings.js): Trendlinien, Linien, Zonen, Fibonacci, Linienalarme
  CREATE TABLE IF NOT EXISTS chart_drawings (player TEXT NOT NULL, symbol TEXT NOT NULL, ts INTEGER NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (player, symbol));
  -- Eigene Bilder (images.js): Avatare und Firmenlogos, geprüft und neu kodiert im Browser, mit Freigabe durch die Spielleitung
  CREATE TABLE IF NOT EXISTS images (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, owner TEXT NOT NULL, target TEXT,
    sha256 TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, bytes BLOB, status TEXT NOT NULL, reason TEXT,
    created INTEGER NOT NULL, reviewed INTEGER, reviewedBy TEXT);
  CREATE INDEX IF NOT EXISTS images_owner ON images(owner, kind);
  CREATE INDEX IF NOT EXISTS images_sha ON images(sha256);
  CREATE TABLE IF NOT EXISTS image_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, image INTEGER NOT NULL,
    reporter TEXT NOT NULL, reason TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);
  -- Bildmodell (imagegen.js): Fotos zu Meldungen, Zeitung und Firmensitzen als JPEG 960 × 540, Firmenbilder bis
  -- 1600 × 900 (w: Breite, NULL bei Fotos vor dieser Fassung) mit kleiner Fassung (thumb); verworfene ohne Bytes, nach 30 Tagen
  -- gelöscht (Firmensitze erst, wenn die Firma von der Börse geht oder schließt)
  CREATE TABLE IF NOT EXISTS genimages (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT,
    sha256 TEXT, bytes BLOB, prompt TEXT NOT NULL, status TEXT NOT NULL, checkedBy TEXT, reason TEXT, created INTEGER NOT NULL,
    ms INTEGER, variant INTEGER NOT NULL DEFAULT 0, tod TEXT, w INTEGER, thumb BLOB);
  CREATE INDEX IF NOT EXISTS genimages_sha ON genimages(sha256);
  -- E-Ink-Infomonitore (eink/devices.js): gekoppelte Geräte; Geräte-Geheimnis und Lese-Schlüssel nur als SHA-256-Hash
  CREATE TABLE IF NOT EXISTS eink_devices (id TEXT PRIMARY KEY, player TEXT, data TEXT NOT NULL);
`;

/** später hinzugekommene Spalten in älteren Datenbanken nachtragen (ohne Neuschreiben der Tabelle) */
function addColumns(db) {
  const has = new Set(db.prepare('PRAGMA table_info(genimages)').all().map((x) => x.name));
  for (const [k, type] of [['w', 'INTEGER'], ['thumb', 'BLOB']]) if (!has.has(k)) db.exec(`ALTER TABLE genimages ADD COLUMN ${k} ${type}`);
}

/** Kerzen je Wert aus der eigenen Tabelle (leer bzw. fehlend bei alten Spielständen: dann gelten die Kerzen im Meta) */
function loadCandles(db) {
  const out = {};
  let rows = [];
  try { rows = db.prepare('SELECT symbol, data FROM candles ORDER BY symbol, t').all(); } catch { /* ältere Sicherung ohne Tabelle */ }
  for (const r of rows) (out[r.symbol] ??= []).push(JSON.parse(r.data));
  return out;
}

/** Namensteil der Sicherung vor dem Neuaufsetzen der Börse (eigene Rotation) */
export const PROTECTED = 'vor-neuaufsetzen';

export class Store {
  /** @param {string} dir Datenverzeichnis */
  constructor(dir, { backups = 7 } = {}) {
    this.dir = dir;
    this.file = path.join(dir, 'wibosim.db');
    this.backupDir = path.join(dir, 'backups');
    this.keep = backups;
    /** laufende Arbeit an der Datei ('backup' | 'restore' | 'upkeep') – die Datenpflege wartet, solange etwas läuft */
    this.busy = null;
    /** zuletzt geschriebener Inhalt je Meta-Schlüssel: unveränderte Einträge nicht erneut schreiben (schont die SD-Karte) */
    this.metaWritten = new Map();
    /** Kerzen: zuletzt geschriebener Stand je Wert ({ ref: Array, t: letzte Kerzenzeit, last: JSON der letzten Kerze }) */
    this.candlesWritten = new Map();
    fs.mkdirSync(this.backupDir, { recursive: true });
    this.db = this.#open();
    this.#prepare();
  }

  #open() {
    const tryOpen = () => {
      const db = new DatabaseSync(this.file);
      const ok = db.prepare('PRAGMA quick_check').get();
      if (Object.values(ok ?? {})[0] !== 'ok') { db.close(); throw new Error('Integritätsprüfung fehlgeschlagen'); }
      db.exec(SCHEMA);
      addColumns(db);
      return db;
    };
    try {
      return tryOpen();
    } catch (e) {
      // Datenbank defekt → beiseitelegen und neueste Sicherung verwenden. Nie stillschweigend überschreiben.
      const latest = this.backups()[0];
      const broken = `${this.file}.defekt-${Date.now()}`;
      if (fs.existsSync(this.file)) fs.renameSync(this.file, broken);
      for (const ext of ['-wal', '-shm']) if (fs.existsSync(this.file + ext)) fs.renameSync(this.file + ext, broken + ext);
      console.error(`[store] Datenbank nicht lesbar (${e.message}) → beiseitegelegt als ${path.basename(broken)}`);
      if (latest) {
        fs.copyFileSync(path.join(this.backupDir, latest), this.file);
        console.error(`[store] Sicherung ${latest} wiederhergestellt`);
      }
      return tryOpen();
    }
  }

  #prepare() {
    const d = this.db;
    this.q = {
      metaSet: d.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)'),
      playerSet: d.prepare('INSERT OR REPLACE INTO players (id, name, data) VALUES (?, ?, ?)'),
      playerDel: d.prepare('DELETE FROM players WHERE id = ?'),
      accSet: d.prepare('INSERT OR REPLACE INTO accounts (id, owner, data) VALUES (?, ?, ?)'),
      accDel: d.prepare('DELETE FROM accounts WHERE id = ?'),
      ordersDelAcc: d.prepare('DELETE FROM orders WHERE account = ?'),
      orderSet: d.prepare('INSERT OR REPLACE INTO orders (id, account, data) VALUES (?, ?, ?)'),
      sessSet: d.prepare('INSERT OR REPLACE INTO sessions (hash, player, created, expires) VALUES (?, ?, ?, ?)'),
      sessDel: d.prepare('DELETE FROM sessions WHERE hash = ?'),
      sessDelPlayer: d.prepare('DELETE FROM sessions WHERE player = ?'),
      sessExpire: d.prepare('DELETE FROM sessions WHERE expires < ?'),
      fill: d.prepare('INSERT INTO fills (ts, owner, account, season, symbol, side, qty, price, fee, realized, kind) VALUES (?,?,?,?,?,?,?,?,?,?,?)'),
      bar: d.prepare('INSERT OR REPLACE INTO daily_bars (symbol, day, ts, o, h, l, c, v) VALUES (?,?,?,?,?,?,?,?)'),
      // Aktiensplit (splits.js): Tagesbalken vor dem Split rückwirkend bereinigen (Preise ÷ f, Volumen × f)
      barScale: d.prepare('UPDATE daily_bars SET o = o / ?, h = h / ?, l = l / ?, c = c / ?, v = CAST(ROUND(v * ?) AS INTEGER) WHERE symbol = ? AND ts <= ?'),
      comment: d.prepare('INSERT INTO comments (target, ts, player, name, text) VALUES (?,?,?,?,?)'),
      audit: d.prepare('INSERT INTO audit (ts, actor, action, detail) VALUES (?,?,?,?)'),
      keyIns: d.prepare('INSERT INTO api_keys (id, player, hash, name, scope, prefix, created) VALUES (?,?,?,?,?,?,?)'),
      keyUse: d.prepare('UPDATE api_keys SET last_used = ?, calls = ?, orders = ?, season_used = ? WHERE id = ?'),
      keyRevoke: d.prepare('UPDATE api_keys SET revoked = ? WHERE id = ?'),
      keyDelPlayer: d.prepare('DELETE FROM api_keys WHERE player = ?'),
      reviewSet: d.prepare('INSERT OR REPLACE INTO season_reviews (player, season, ts, data) VALUES (?,?,?,?)'),
      reviewDelPlayer: d.prepare('DELETE FROM season_reviews WHERE player = ?'),
      drawDelPlayer: d.prepare('DELETE FROM chart_drawings WHERE player = ?'),
      candleSet: d.prepare('INSERT OR REPLACE INTO candles (symbol, t, data) VALUES (?, ?, ?)'),
      candleDelSym: d.prepare('DELETE FROM candles WHERE symbol = ?'),
      candlePrune: d.prepare('DELETE FROM candles WHERE symbol = ? AND t < ?'),
    };
  }

  isEmpty() { return !this.db.prepare('SELECT 1 FROM players LIMIT 1').get() && !this.db.prepare('SELECT 1 FROM meta LIMIT 1').get(); }

  /** Alles laden (beim Start) */
  load() {
    const parse = (rows) => rows.map((r) => JSON.parse(r.data));
    const meta = {};
    // Meta-Einträge stehen kompakt (metapack.js: Listen gleichartiger Objekte spaltenweise); ältere ungepackte lädt unpackRows unverändert
    for (const r of this.db.prepare('SELECT key, value FROM meta').all()) meta[r.key] = unpackRows(JSON.parse(r.value));
    // Laufend gespeichert stehen Bilanzdaten („stockFund“) und Kerzen (Tabelle candles) getrennt vom Eintrag „stocks“
    // (schont die SD-Karte). Hier wieder zusammengeführt: Aufrufer sehen wie früher alles unter meta.stocks. Ältere
    // Spielstände und neu aufgesetzte Welten tragen beides noch im Eintrag „stocks“ – das hat Vorrang.
    const candles = loadCandles(this.db);   // nicht als private Methode: die Wiederherstellungsprobe ruft load mit eigener Verbindung
    const fund = meta.stockFund;
    delete meta.stockFund;
    for (const [sym, sv] of Object.entries(meta.stocks ?? {})) {
      if (!sv || typeof sv !== 'object') continue;
      if (sv.fund === undefined && fund && sym in fund) sv.fund = fund[sym];
      if (sv.candles === undefined) sv.candles = candles[sym] ?? [];
    }
    return {
      meta,
      candles,
      players: parse(this.db.prepare('SELECT data FROM players').all()),
      accounts: parse(this.db.prepare('SELECT data FROM accounts').all()),
      orders: parse(this.db.prepare('SELECT data FROM orders').all()),
      sessions: this.db.prepare('SELECT hash, player, created, expires FROM sessions WHERE expires > ?').all(Date.now()),
    };
  }

  /** Geladene Kerzenliste als „bereits gespeichert“ merken (das erste Speichern schreibt dann nur Neues) */
  adoptCandles(symbol, list) {
    const last = list[list.length - 1];
    this.candlesWritten.set(symbol, { ref: list, t: last?.t ?? -Infinity, last: last ? JSON.stringify(last) : '' });
  }

  /**
   * Kerzen eines Werts schreiben: nur neue bzw. die zuletzt geänderte Kerze; ältere als die letzten `keep` löschen.
   * Eine ausgetauschte Liste (Split, Abspaltung, Datenpflege) wird komplett neu geschrieben.
   */
  #writeCandles(symbol, list, keep) {
    const q = this.q, prev = this.candlesWritten.get(symbol);
    const tail = list.length > keep ? list.slice(-keep) : list;
    const last = tail[tail.length - 1];
    const lastStr = last ? JSON.stringify(last) : '';
    if (prev && prev.ref === list) {
      if (prev.t === (last?.t ?? -Infinity) && prev.last === lastStr) return null;
      for (const c of tail) if (c.t >= prev.t) q.candleSet.run(symbol, c.t, c === last ? lastStr : JSON.stringify(c));
      if (tail.length && list.length > keep) q.candlePrune.run(symbol, tail[0].t);
    } else {
      q.candleDelSym.run(symbol);
      for (const c of tail) q.candleSet.run(symbol, c.t, JSON.stringify(c));
    }
    return { ref: list, t: last?.t ?? -Infinity, last: lastStr };
  }

  /**
   * Eine Transaktion pro Takt.
   * @param {{meta?: Record<string, any>, barScales?: {symbol: string, ts: number, f: number, vf?: number}[], players?: any[], deletedPlayers?: string[], accounts?: any[], deletedAccounts?: string[],
   *   orders?: Map<string, any[]>, fills?: any[], sessions?: any[], deletedSessions?: string[], deletedSessionsOf?: string[],
   *   candles?: [string, any[]][], candleKeep?: number}} w
   */
  write(w) {
    const q = this.q;
    this.db.exec('BEGIN');
    try {
      const metaNow = [];
      for (const [k, v] of Object.entries(w.meta ?? {})) {
        const str = packedJson(v);
        if (this.metaWritten.get(k) === str) continue;
        q.metaSet.run(k, str);
        metaNow.push([k, str]);
      }
      for (const p of w.players ?? []) q.playerSet.run(p.id, p.name, JSON.stringify(p));
      for (const id of w.deletedPlayers ?? []) { q.playerDel.run(id); q.ordersDelAcc.run(id); q.sessDelPlayer.run(id); q.keyDelPlayer.run(id); q.reviewDelPlayer.run(id); q.drawDelPlayer.run(id); }
      for (const a of w.accounts ?? []) q.accSet.run(a.id, a.owner, JSON.stringify(a));
      for (const id of w.deletedAccounts ?? []) { q.accDel.run(id); q.ordersDelAcc.run(id); }
      for (const [acc, list] of w.orders ?? []) {
        q.ordersDelAcc.run(acc);
        for (const o of list) q.orderSet.run(String(o.id), acc, JSON.stringify(o));
      }
      for (const b of w.barScales ?? []) q.barScale.run(b.f, b.f, b.f, b.f, b.vf ?? b.f, b.symbol, b.ts);   // vf: Volumenfaktor (Abspaltung: 1)
      for (const f of w.fills ?? []) q.fill.run(f.ts, f.owner, f.account, f.season, f.symbol, f.side, f.qty, f.price, f.fee, f.realized, f.kind ?? 'trade');
      for (const s of w.sessions ?? []) q.sessSet.run(s.hash, s.player, s.created, s.expires);
      for (const h of w.deletedSessions ?? []) q.sessDel.run(h);
      for (const pid of w.deletedSessionsOf ?? []) q.sessDelPlayer.run(pid);
      const candlesNow = [];
      for (const [sym, list] of w.candles ?? []) { const st = this.#writeCandles(sym, list, w.candleKeep ?? candleCap(60_000)); if (st) candlesNow.push([sym, st]); }
      this.db.exec('COMMIT');
      for (const [k, str] of metaNow) this.metaWritten.set(k, str);
      for (const [sym, st] of candlesNow) this.candlesWritten.set(sym, st);
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Meta-Eintrag direkt schreiben bzw. lesen (eigene kleine Zustände, z. B. Datenpflege) */
  metaPut(key, value) { const str = packedJson(value); this.q.metaSet.run(key, str); this.metaWritten.set(key, str); }
  metaGet(key) { const r = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key); return r ? unpackRows(JSON.parse(r.value)) : null; }

  expireSessions() { this.q.sessExpire.run(Date.now()); }

  recordBar(b) { this.q.bar.run(b.symbol, b.day, b.ts, b.o, b.h, b.l, b.c, b.v); }

  dailyBars(symbol, limit = 120) {
    return this.db.prepare('SELECT day, ts, o, h, l, c, v FROM daily_bars WHERE symbol = ? ORDER BY day DESC LIMIT ?').all(symbol, limit).reverse();
  }

  /** Zeitpunkt je Handelstag (erster gespeicherter Tagesbalken) – für Datumsachsen */
  dayTimes() { return this.db.prepare('SELECT day, MIN(ts) AS ts FROM daily_bars GROUP BY day').all(); }

  /** Tagesbalken ab einem Handelstag (für Zeiträume, ohne Mengenbegrenzung) */
  dailyBarsFrom(symbol, fromDay = 0) {
    return this.db.prepare('SELECT day, ts, o, h, l, c, v FROM daily_bars WHERE symbol = ? AND day >= ? ORDER BY day').all(symbol, fromDay);
  }

  journal(owner, season, limit = 200) {
    return this.db.prepare('SELECT ts, account, symbol, side, qty, price, fee, realized, kind FROM fills WHERE owner = ? AND season = ? ORDER BY id DESC LIMIT ?').all(owner, season, limit);
  }

  /** alle Ausführungen eines Spielers in einer Saison, aufsteigend (Saisonrückblick) */
  seasonFills(owner, season) {
    return this.db.prepare('SELECT ts, account, symbol, side, qty, price, fee, realized, kind FROM fills WHERE owner = ? AND season = ? ORDER BY id').all(owner, season);
  }

  /** Saisonrückblicke speichern: rows [{player, season, data}] in einer Transaktion */
  saveSeasonReviews(rows) {
    this.db.exec('BEGIN');
    try {
      const ts = Date.now();
      for (const r of rows) this.q.reviewSet.run(r.player, r.season, ts, JSON.stringify(r.data));
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }

  seasonReview(player, season) {
    const r = this.db.prepare('SELECT data FROM season_reviews WHERE player = ? AND season = ?').get(player, season);
    return r ? JSON.parse(r.data) : null;
  }

  /** frühere Saisons eines Spielers (neueste zuerst) mit Kurzangaben für die Auswahl */
  seasonReviewList(player) {
    return this.db.prepare('SELECT season, ts, data FROM season_reviews WHERE player = ? ORDER BY season DESC LIMIT 100').all(player).map((r) => {
      const d = JSON.parse(r.data);
      return { season: r.season, ts: r.ts, returnPct: d.returnPct, rank: d.rank, of: d.of };
    });
  }

  /** Verkäufe einer Aktie (alle Konten) ab einem Zeitpunkt – für den Erfolg „Rettungsboot“ (achievements.js) */
  sellsSince(symbol, ts) {
    return this.db.prepare("SELECT ts, owner, account, symbol, side, qty, price, realized, kind FROM fills WHERE symbol = ? AND side = 'sell' AND kind = 'trade' AND ts >= ? ORDER BY id").all(symbol, ts);
  }

  /** Schlusszeitpunkt eines Handelstags (erster gespeicherter Tagesbalken) oder null */
  dayCloseTs(day) { return this.db.prepare('SELECT MIN(ts) AS ts FROM daily_bars WHERE day = ?').get(day)?.ts ?? null; }

  fillsSince(owner, ts) {
    return this.db.prepare('SELECT ts, account, symbol, side, qty, price, fee, realized, kind FROM fills WHERE owner = ? AND ts >= ? ORDER BY id').all(owner, ts);
  }

  /** Kennzahlen fürs Journal: Trefferquote, Ø Gewinn/Verlust, bester/schlechtester Trade */
  journalStats(owner, season) {
    const closes = this.db.prepare("SELECT realized, symbol FROM fills WHERE owner = ? AND season = ? AND kind = 'trade' AND realized != 0 AND account NOT LIKE 'b:%' AND account NOT LIKE 'f:%'").all(owner, season);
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

  addComment(c) { return Number(this.q.comment.run(c.target, c.ts, c.player, c.name, c.text).lastInsertRowid); }
  comments(target, limit = 50) {
    return this.db.prepare('SELECT id, ts, player, name, text FROM comments WHERE target = ? AND deleted = 0 ORDER BY id DESC LIMIT ?').all(target, limit);
  }
  recentComments(limit = 100) {
    return this.db.prepare('SELECT id, target, ts, player, name, text FROM comments WHERE deleted = 0 ORDER BY id DESC LIMIT ?').all(limit);
  }
  deleteComment(id) { this.db.prepare('UPDATE comments SET deleted = 1 WHERE id = ?').run(Number(id)); }

  // Nachrichten zwischen Spielern (messages.js). conv = beide Spieler-IDs sortiert, mit „|“ verbunden.
  addDm(m) { return Number(this.db.prepare('INSERT INTO dms (conv, ts, sender, recipient, text) VALUES (?,?,?,?,?)').run(m.conv, m.ts, m.sender, m.recipient, m.text).lastInsertRowid); }
  dm(id) { return this.db.prepare('SELECT id, conv, ts, sender, recipient, text, deleted FROM dms WHERE id = ?').get(Number(id)) ?? null; }
  /** Nachrichten einer Unterhaltung (neueste zuletzt), nur nach `after` */
  dmThread(conv, after = 0, limit = 200) {
    return this.db.prepare('SELECT id, ts, sender, recipient, text FROM dms WHERE conv = ? AND id > ? AND deleted = 0 ORDER BY id DESC LIMIT ?').all(conv, Number(after) || 0, limit).reverse();
  }
  /** Je Unterhaltung des Spielers: letzte Nachricht */
  dmConvs(pid, limit = 100) {
    return this.db.prepare(`SELECT d.id, d.conv, d.ts, d.sender, d.recipient, d.text FROM dms d JOIN (
      SELECT conv, MAX(id) AS mid FROM dms WHERE (sender = ? OR recipient = ?) AND deleted = 0 GROUP BY conv) x ON d.id = x.mid ORDER BY d.id DESC LIMIT ?`).all(pid, pid, limit);
  }
  /** Ungelesene eingehende Nachrichten je Unterhaltung (id > gelesen bis) */
  dmIncoming(pid, conv, after) {
    return this.db.prepare('SELECT COUNT(*) AS n FROM dms WHERE conv = ? AND recipient = ? AND id > ? AND deleted = 0').get(conv, pid, Number(after) || 0).n;
  }
  dmCountSince(sender, ts) { return this.db.prepare('SELECT COUNT(*) AS n FROM dms WHERE sender = ? AND ts >= ?').get(sender, ts).n; }
  dmConvsStartedSince(sender, ts) {
    return this.db.prepare('SELECT COUNT(*) AS n FROM (SELECT conv, MIN(id) AS first FROM dms GROUP BY conv) f JOIN dms d ON d.id = f.first WHERE d.sender = ? AND d.ts >= ?').get(sender, ts).n;
  }
  /** Hat `from` in dieser Unterhaltung je geschrieben? (zählt als Zustimmung zu Antworten) */
  dmHasSent(conv, from) { return !!this.db.prepare('SELECT 1 FROM dms WHERE conv = ? AND sender = ? LIMIT 1').get(conv, from); }
  deleteDm(id) { this.db.prepare('UPDATE dms SET deleted = 1 WHERE id = ?').run(Number(id)); }
  addDmReport(r) { return Number(this.db.prepare('INSERT INTO dm_reports (ts, msg, reporter, reason) VALUES (?,?,?,?)').run(r.ts, r.msg, r.reporter, r.reason).lastInsertRowid); }
  dmReported(msg, reporter) { return !!this.db.prepare('SELECT 1 FROM dm_reports WHERE msg = ? AND reporter = ?').get(Number(msg), reporter); }
  dmReports(open = true, limit = 100) {
    return this.db.prepare(`SELECT r.id, r.ts, r.msg, r.reporter, r.reason, r.done, r.outcome, d.conv, d.ts AS msgTs, d.sender, d.recipient, d.text, d.deleted
      FROM dm_reports r LEFT JOIN dms d ON d.id = r.msg WHERE r.done = ? ORDER BY r.id DESC LIMIT ?`).all(open ? 0 : 1, limit);
  }
  dmReport(id) { return this.db.prepare('SELECT id, msg, reporter, done FROM dm_reports WHERE id = ?').get(Number(id)) ?? null; }
  closeDmReport(id, outcome) { this.db.prepare('UPDATE dm_reports SET done = 1, outcome = ? WHERE id = ?').run(String(outcome), Number(id)); }
  /** Kontext für die Prüfung: Nachrichten rund um eine gemeldete */
  dmContext(conv, id, n = 6) {
    const before = this.db.prepare('SELECT id, ts, sender, text, deleted FROM dms WHERE conv = ? AND id <= ? ORDER BY id DESC LIMIT ?').all(conv, Number(id), n).reverse();
    const after = this.db.prepare('SELECT id, ts, sender, text, deleted FROM dms WHERE conv = ? AND id > ? ORDER BY id LIMIT 2').all(conv, Number(id));
    return [...before, ...after];
  }

  // Zugangsschlüssel für KI-Agenten (MCP, apikeys.js): gespeichert wird nur der SHA-256-Hash, nie der Schlüssel selbst
  apiKeys() {
    return this.db.prepare('SELECT id, player, hash, name, scope, prefix, created, last_used, calls, orders, season_used, revoked FROM api_keys').all()
      .map((r) => ({ id: r.id, player: r.player, hash: r.hash, name: r.name, scope: r.scope, prefix: r.prefix, created: r.created,
        lastUsed: r.last_used ?? null, calls: r.calls, orders: r.orders, seasonUsed: r.season_used ?? null, revoked: r.revoked ?? null }));
  }
  apiKeyInsert(k) { this.q.keyIns.run(k.id, k.player, k.hash, k.name, k.scope, k.prefix, k.created); }
  apiKeyUsage(k) { this.q.keyUse.run(k.lastUsed, k.calls, k.orders, k.seasonUsed, k.id); }
  apiKeyRevoke(id, ts) { this.q.keyRevoke.run(ts, id); }
  /** widerrufene Schlüssel nach einer Frist endgültig entfernen */
  apiKeyPurge(before) { this.db.prepare('DELETE FROM api_keys WHERE revoked IS NOT NULL AND revoked < ?').run(before); }

  // Zwischenspeicher der Energiedaten (energydata.js): Jahresdateien früherer Jahre und letzter guter Stand
  // ---------------------------------------------------------------- Zeichnungen im Kurschart (chartdrawings.js)
  drawingsGet(pid, sym) { return this.db.prepare('SELECT data FROM chart_drawings WHERE player = ? AND symbol = ?').get(String(pid), String(sym))?.data ?? null; }
  /** data = JSON-Text oder null (löschen) */
  drawingsSet(pid, sym, data) {
    if (data === null) this.db.prepare('DELETE FROM chart_drawings WHERE player = ? AND symbol = ?').run(String(pid), String(sym));
    else this.db.prepare('INSERT OR REPLACE INTO chart_drawings (player, symbol, ts, data) VALUES (?, ?, ?, ?)').run(String(pid), String(sym), Date.now(), String(data));
  }
  drawingsSymbols(pid) { return this.db.prepare('SELECT COUNT(*) AS n FROM chart_drawings WHERE player = ?').get(String(pid)).n; }
  /** Zeilen mit scharfem Linienalarm (Start: Alarme in den Speicher) */
  drawingsArmed() { return this.db.prepare(`SELECT player, symbol, data FROM chart_drawings WHERE data LIKE '%"st":"armed"%'`).all(); }
  drawingsOfSymbol(sym) { return this.db.prepare('SELECT player, data FROM chart_drawings WHERE symbol = ?').all(String(sym)); }
  drawingsDelPlayer(pid) { this.db.prepare('DELETE FROM chart_drawings WHERE player = ?').run(String(pid)); }

  energyGet(key) { return this.db.prepare('SELECT body FROM energy_cache WHERE key = ?').get(String(key))?.body ?? null; }
  energySet(key, body) { this.db.prepare('INSERT OR REPLACE INTO energy_cache (key, ts, body) VALUES (?, ?, ?)').run(String(key), Date.now(), String(body)); }

  audit(actor, action, detail) { this.q.audit.run(Date.now(), actor, action, typeof detail === 'string' ? detail : JSON.stringify(detail)); }
  auditLog(limit = 200) { return this.db.prepare('SELECT ts, actor, action, detail FROM audit ORDER BY id DESC LIMIT ?').all(limit); }

  /** Sicherungen, neueste zuerst (nach Änderungszeit – „manuell-…“ sortiert alphabetisch hinter jedes Datum) */
  backups() {
    try {
      return fs.readdirSync(this.backupDir).filter((f) => f.endsWith('.db'))
        .map((f) => ({ f, t: fs.statSync(path.join(this.backupDir, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t || (a.f < b.f ? 1 : -1)).map((x) => x.f);
    } catch { return []; }
  }

  /**
   * Konsistente Sicherung (VACUUM INTO) mit Rotation. Sicherungen vor dem Neuaufsetzen der Börse (Name enthält
   * „vor-neuaufsetzen“) zählen nicht zur täglichen Rotation – von ihnen bleiben die letzten drei; ebenso Sicherungen vor
   * Updates („vor-update“, die letzten updKeep).
   */
  backup(label = new Date().toISOString().slice(0, 10)) {
    // Nur die tägliche Sicherung (Label = Datum) ersetzt eine gleichnamige Datei. Alle anderen bekommen bei gleichem Namen
    // einen Zusatz – sonst überschrieb z. B. „vor-wiederherstellen-<Minute>“ beim Rückgängigmachen in derselben Minute
    // genau die Sicherung, die gerade zurückgespielt werden sollte.
    let name = `wibosim-${label}.db`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(label)) for (let i = 2; fs.existsSync(path.join(this.backupDir, name)); i++) name = `wibosim-${label}-${i}.db`;
    const target = path.join(this.backupDir, name);
    if (fs.existsSync(target)) fs.rmSync(target);
    const prevBusy = this.busy;   // eine laufende tägliche Sicherung im Thread bleibt „beschäftigt“
    this.busy = 'backup';
    try { this.db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`); } finally { this.busy = prevBusy; }
    this.#rotate();
    return name;
  }

  #rotate() {
    const all = this.backups();
    // eigene Rotation: vor dem Neuaufsetzen (3) und vor Updates (updgate.js, Einstellung updKeep)
    const groups = [[PROTECTED, 3], ['vor-update', this.updKeep ?? 5]];
    const kept = (f) => groups.some(([t]) => f.includes(t));
    for (const old of [...all.filter((f) => !kept(f)).slice(this.keep), ...groups.flatMap(([t, n]) => all.filter((f) => f.includes(t)).slice(n))]) fs.rmSync(path.join(this.backupDir, old), { force: true });
  }

  /**
   * Tägliche Sicherung nach Handelsschluss – außerhalb des Spieltakts in einem eigenen Thread. Übersprungen, wenn die
   * heutige Sicherung schon existiert und jünger als DAILY_BACKUP_MIN_AGE_MS ist (im Turbo schloss früher jeder
   * Handelstag mit einer neuen Sicherung, bis zu 300 ms Stillstand). Ergebnis in this.lastDaily, Fehler im Server-Log.
   * @returns {Promise<{skipped?: boolean, name?: string, ms?: number, error?: string}>}
   */
  dailyBackup(label = new Date().toISOString().slice(0, 10), { now = performance.timeOrigin + performance.now() } = {}) {   // Wanduhr wie mtime (Simulationen verstellen Date.now)
    const name = `wibosim-${label}.db`;
    // Simulationen und Messskripte schalten Sicherungen mit „store.backup = () => null“ ab – das gilt auch hier
    if (this.backup !== Store.prototype.backup) return Promise.resolve({ skipped: true, name });
    const target = path.join(this.backupDir, name);
    try {
      if (now - fs.statSync(target).mtimeMs < DAILY_BACKUP_MIN_AGE_MS) return Promise.resolve({ skipped: true, name });
    } catch { /* noch keine Sicherung von heute */ }
    if (this.busy) { this.lastDailySkip = { ts: Date.now(), error: `Datenbank beschäftigt (${this.busy})` }; return Promise.resolve({ skipped: true, name, error: this.lastDailySkip.error }); }
    if (this.dailyRunning) return Promise.resolve({ skipped: true, name, error: 'Sicherung läuft bereits' });
    // eigene Zwischendatei je Aufruf: ein zweiter Store auf demselben Verzeichnis (Neustart, Prüflauf) löscht sie nicht
    const tmp = `${target}.${process.pid}-${++dailySeq}.tmp`;
    this.busy = 'backup';
    const done = (res) => {
      this.busy = this.busy === 'backup' ? null : this.busy;
      this.dailyRunning = null;
      // Datenverzeichnis inzwischen entfernt (Prüfläufe räumen auf, bevor der Takt die Antwort des Threads abholt): still verwerfen
      if (!fs.existsSync(this.dir)) return { name, skipped: true, error: 'Datenverzeichnis entfernt' };
      if (res.ok) {
        try {
          fs.renameSync(tmp, target);
          this.#rotate();
          // Reste abgebrochener Sicherungen (Server während der Sicherung beendet) nach einer Stunde aufräumen
          for (const f of fs.readdirSync(this.backupDir)) {
            if (!f.endsWith('.tmp')) continue;
            const ft = path.join(this.backupDir, f);
            try { if (now - fs.statSync(ft).mtimeMs > DAILY_BACKUP_MIN_AGE_MS) fs.rmSync(ft, { force: true }); } catch { /* schon weg */ }
          }
        } catch (e) { res = { ok: false, error: e.message }; }
      }
      if (!res.ok) { fs.rmSync(tmp, { force: true }); console.error(`[backup] Tägliche Sicherung fehlgeschlagen: ${res.error}`); }
      this.lastDaily = { ts: Date.now(), name, ok: !!res.ok, ms: res.ms ?? null, error: res.ok ? null : res.error };
      // übersteht einen Neustart (Diagnose-Export „betrieb.sicherung“: letzter Lauf mit Ergebnis und Fehler)
      try { this.metaPut('sysDailyBackup', this.lastDaily); } catch { /* nur Anzeige */ }
      return { name, ms: res.ms, ...(res.ok ? {} : { error: res.error }) };
    };
    this.dailyRunning = new Promise((resolve) => {
      let w;
      try { w = new Worker(BACKUP_WORKER, { eval: true, workerData: { file: this.file, target: tmp } }); } catch (e) { resolve(done({ ok: false, error: e.message })); return; }
      w.unref();   // Beenden des Servers wartet nicht auf die Sicherung (unfertige .tmp-Datei wird nie verwendet)
      let fin = false;
      const end = (r) => { if (!fin) { fin = true; resolve(done(r)); } };
      w.once('message', end);
      w.once('error', (e) => end({ ok: false, error: e.message }));
      w.once('exit', (code) => end({ ok: false, error: `Sicherungs-Thread beendet (${code})` }));
    });
    return this.dailyRunning;
  }

  /** Sicherungen mit Größe und Zeitpunkt (Admin-Menü) */
  backupList() {
    return this.backups().map((f) => {
      try { const st = fs.statSync(path.join(this.backupDir, f)); return { name: f, size: st.size, ts: st.mtimeMs }; } catch { return null; }
    }).filter(Boolean);
  }

  /** Pfad einer vorhandenen Sicherung – nur Dateinamen aus der Liste (kein Pfad von außen) */
  backupPath(name) {
    const n = String(name ?? '');
    if (!/^wibosim-[A-Za-z0-9_.-]+\.db$/.test(n) || !this.backups().includes(n)) throw new Error('Sicherung nicht gefunden');
    return path.join(this.backupDir, n);
  }

  /**
   * Sicherung als aktuellen Spielstand einsetzen: Datenbank schließen, Datei ersetzen, neu öffnen.
   * Danach muss der Spielstand neu geladen werden (Game.reload).
   */
  restore(name) {
    const src = this.backupPath(name);
    const tmp = `${this.file}.restore`;
    fs.copyFileSync(src, tmp);
    const probe = new DatabaseSync(tmp);
    try {
      const ok = probe.prepare('PRAGMA quick_check').get();
      if (Object.values(ok ?? {})[0] !== 'ok') throw new Error('Sicherung ist beschädigt');
    } finally { probe.close(); }
    this.db.close();
    for (const ext of ['-wal', '-shm']) fs.rmSync(this.file + ext, { force: true });
    fs.renameSync(tmp, this.file);
    this.db = this.#open();
    this.#prepare();
    this.metaWritten.clear();
    this.candlesWritten.clear();
  }

  /**
   * Marktdaten eines neu aufgesetzten Spielstands übernehmen (prehistory.js), in EINER Transaktion: Meta-Einträge
   * ersetzen, alle Tagesbalken durch die simulierten ersetzen, offene Orders löschen.
   * @param {{meta: Record<string, any>, bars: {symbol: string, day: number, ts: number, o: number, h: number, l: number, c: number, v: number}[]}} w
   */
  replaceMarket({ meta, bars }) {
    const q = this.q;
    this.db.exec('BEGIN');
    try {
      this.metaWritten.clear();
      this.candlesWritten.clear();
      for (const [k, v] of Object.entries(meta)) q.metaSet.run(k, packedJson(v));
      this.db.exec('DELETE FROM candles');   // die neue Welt bringt ihre Kerzen im Meta-Eintrag „stocks“ mit
      this.db.exec('DELETE FROM daily_bars');
      for (const b of bars) q.bar.run(b.symbol, b.day, b.ts, b.o, b.h, b.l, b.c, b.v);
      this.db.exec('DELETE FROM orders');
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** alle Tagesbalken (zum Übernehmen aus der Simulationsdatenbank) */
  allBars() { return this.db.prepare('SELECT symbol, day, ts, o, h, l, c, v FROM daily_bars ORDER BY symbol, day').all(); }

  close() { this.closed = true; try { this.db.close(); } catch { /* egal */ } }
}
