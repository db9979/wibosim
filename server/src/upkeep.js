// Datenpflege für lange Laufzeit (Raspberry Pi, SD-Karte): einmal täglich zu ruhiger Zeit – Börse geschlossen, keine
// Sicherung und kein Neuaufsetzen in Arbeit – werden alte Daten ausgedünnt und die Datenbank verdichtet.
//
// Was wächst (gemessen mit einer Turbo-Simulation, siehe Bericht zur Version): fast nur die Tagesbalken (ein Balken je
// Wertpapier und Handelstag, rund 100 je Tag), das Journal (Fills), Audit-Log, Kommentare und Nachrichten. Der
// Spielzustand (Meta-JSON) ist in den Modulen bereits gekappt (Meldungen, Ereignisse, Rating-, Bilanz-, Index-,
// Politik- und Bevölkerungsverläufe) und wächst nur mit neuen Börsengängen.
//
// Schritte (alle einzeln abschaltbar, Einstellungen → Datenpflege):
//  – Tagesbalken älter als N Handelstage → Wochenbalken (Blöcke von 5 Handelstagen wie in chartrange.js; die
//    Wochenansicht bleibt dadurch exakt gleich). Untergrenze 420 Handelstage: Jahreschart, Indexverlauf (400 Tage)
//    und Meldeschwellen lesen nur jüngere Balken.
//  – Kursverlauf eingestellter Aktien nach einer Frist komplett auf Wochenwerte, Minutenkerzen weg.
//  – Audit-Log, endgültig gelöschte Kommentare/Nachrichten, erledigte Meldungen nach Alter; private Nachrichten nur,
//    wenn eingestellt.
//  – Journal: nur Rivalen (älter als N Saisons) und Konten, die es nicht mehr gibt. Journale, Steuer, Ranglisten
//    und Erfolge der Spieler werden NIE gelöscht.
//  – Platz zurückgeben: PRAGMA incremental_vacuum (nach der ersten Umstellung auf auto_vacuum = INCREMENTAL, die ein
//    einmaliges VACUUM braucht); ein vollständiges VACUUM höchstens alle N Tage und nur bei viel freiem Platz.
import fs from 'node:fs';
import { settings } from './settings.js';
import { tzParts } from './calendar.js';
import { WEEK_DAYS } from './chartrange.js';

export const MIN_BARS_DAYS = 420;        // jüngere Tagesbalken werden nie verdichtet
const VACUUM_FREE_SHARE = 0.2;           // vollständiges VACUUM nur, wenn so viel der Datei frei ist …
const VACUUM_FREE_MIN = 4 * 1024 * 1024; // … und mindestens so viele Bytes
const DAY = 86_400_000;

const blockOf = (day) => Math.floor((day - 1) / WEEK_DAYS);

export class Upkeep {
  /** @param {import('./game.js').Game} g */
  constructor(g) {
    this.g = g;
    this.running = false;
    this.state = this.#load();
  }
  get cfg() { return settings.upkeep; }
  get store() { return this.g.store; }

  #load() {
    let st = null;
    try { st = this.store.metaGet?.('upkeep') ?? null; } catch { /* egal */ }
    return { lastRun: null, lastDate: null, lastDay: null, lastVacuumAt: 0, compacted: [], ...(st ?? {}) };
  }
  #save() { try { this.store.metaPut?.('upkeep', this.state); } catch (e) { console.warn('[datenpflege]', e.message); } }

  /** Nach dem Wiederherstellen/Neuaufsetzen: Zustand neu aus der Datenbank lesen */
  reload() { this.state = this.#load(); }

  /** Warum gerade nicht? (null = jetzt möglich). manual: von Hand auch bei offener Börse */
  blocked(manual = false) {
    const g = this.g;
    if (this.running) return 'Datenpflege läuft bereits';
    if (this.store.busy) return `Datenbank ist beschäftigt (${this.store.busy === 'backup' ? 'Sicherung' : this.store.busy})`;
    if (g.maintenance) return 'Wartung (Neuaufsetzen) läuft';
    if (!manual && g.market?.phase !== 'closed') return 'Börse ist geöffnet';
    return null;
  }

  /** Ist der tägliche Lauf fällig? Echtzeit: ab der eingestellten Stunde einmal je Kalendertag; Turbo: einmal je Handelstag */
  due(now = this.g.clock.now()) {
    if (!this.cfg.enabled) return false;
    if (this.g.clock.turbo) return this.state.lastDay !== this.g.day;
    const p = tzParts(now, this.g.cfg.timezone);
    const date = `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
    return this.state.lastDate !== date && p.hh >= this.cfg.hour;
  }

  /** vom Server regelmäßig aufgerufen; läuft nur, wenn fällig und nichts dagegen spricht */
  maybeRun(now = this.g.clock.now()) {
    if (!this.due(now) || this.blocked()) return null;
    if (this.g.market?.after) return null;    // Abend- oder Wochenendhandel: lieber später
    return this.run({ now });
  }

  /**
   * Ein Lauf. opts: {now, by: Admin-Name (manuell), force: auch freien Platz zurückgeben, wenn wenig frei ist}
   * @returns {{ts, ms, removed: Record<string, number>, vacuum: string|null, sizeBefore: number, sizeAfter: number, by: string|null}}
   */
  run({ now = this.g.clock.now(), by = null, force = false } = {}) {
    const why = this.blocked(!!by);
    if (why) throw new Error(why);
    const g = this.g, cfg = this.cfg, db = this.store.db;
    this.running = true;
    this.store.busy = 'upkeep';
    const t0 = Date.now();
    const sizeBefore = this.size().total;
    const removed = {};
    const add = (k, n) => { if (n) removed[k] = (removed[k] ?? 0) + n; };
    let vacuum = null;
    try {
      g.flush?.(true);                          // alles Ausstehende zuerst schreiben
      // ---- Tagesbalken: alte Tage → Wochenbalken
      if (cfg.barsWeeklyDays > 0) {
        const keep = Math.max(MIN_BARS_DAYS, cfg.barsWeeklyDays);
        const cutoff = blockOf(g.day - keep) * WEEK_DAYS + 1;     // erster Tag des Blocks, der noch Tagesbalken behält
        if (cutoff > 1) for (const { symbol } of db.prepare('SELECT DISTINCT symbol FROM daily_bars WHERE day < ?').all(cutoff)) add('Tagesbalken', this.compactBars(symbol, cutoff));
      }
      // ---- eingestellte Aktien: Kursverlauf komplett auf Wochenwerte, Minutenkerzen weg
      if (cfg.delistedWeeklyDays > 0) {
        for (const s of g.stocks.values()) {
          const key = `${s.symbol}@${s.delisted?.ts ?? 0}`;
          if (!s.delisted || g.day - s.delisted.day < cfg.delistedWeeklyDays || this.state.compacted.includes(key)) continue;
          add('Tagesbalken eingestellter Aktien', this.compactBars(s.symbol, Infinity));
          if (s.candles?.length) { add('Minutenkerzen eingestellter Aktien', s.candles.length); s.candles = []; g.metaDirty = true; }
          this.state.compacted = [...this.state.compacted, key].slice(-500);
        }
      }
      // ---- Protokolle, gelöschte Inhalte, Meldungen, Nachrichten
      const older = (days) => now - days * DAY;
      const del = (label, sql, ...args) => add(label, Number(db.prepare(sql).run(...args).changes ?? 0));
      if (cfg.auditDays > 0) del('Audit-Log', 'DELETE FROM audit WHERE ts < ?', older(cfg.auditDays));
      if (cfg.deletedDays > 0) {
        del('gelöschte Kommentare', 'DELETE FROM comments WHERE deleted = 1 AND ts < ?', older(cfg.deletedDays));
        // gemeldete Nachrichten bleiben, solange die Meldung offen ist
        del('gelöschte Nachrichten', 'DELETE FROM dms WHERE deleted = 1 AND ts < ? AND id NOT IN (SELECT msg FROM dm_reports WHERE done = 0)', older(cfg.deletedDays));
      }
      if (cfg.reportsDays > 0) del('erledigte Meldungen', 'DELETE FROM dm_reports WHERE done = 1 AND ts < ?', older(cfg.reportsDays));
      if (cfg.dmDays > 0) del('private Nachrichten', 'DELETE FROM dms WHERE ts < ? AND id NOT IN (SELECT msg FROM dm_reports WHERE done = 0)', older(cfg.dmDays));
      // ---- Journal: nur Rivalen und Konten, die es nicht mehr gibt
      const owners = db.prepare('SELECT DISTINCT owner FROM fills').all().map((r) => r.owner);
      if (cfg.rivalFillSeasons > 0) {
        const minSeason = g.season.n - cfg.rivalFillSeasons + 1;
        for (const o of owners) if (g.players.get(o)?.rival) del('Journal der Rivalen', 'DELETE FROM fills WHERE owner = ? AND season < ?', o, minSeason);
      }
      if (cfg.orphanFills) for (const o of owners) if (!g.players.has(o)) del('Journal gelöschter Konten', 'DELETE FROM fills WHERE owner = ?', o);
      // ---- Platz zurückgeben
      vacuum = this.#vacuum(now, force);
    } finally {
      this.store.busy = null;
      this.running = false;
    }
    const sizeAfter = this.size().total;
    const p = tzParts(now, g.cfg.timezone);
    const rec = { ts: now, day: g.day, ms: Date.now() - t0, removed, vacuum, sizeBefore, sizeAfter, by };
    Object.assign(this.state, { lastRun: rec, lastDay: g.day, lastDate: `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` });
    this.#save();
    try { this.store.audit(by ?? 'Datenpflege', 'upkeep', { removed, vacuum, mb: Math.round(sizeAfter / 1e5) / 10, ms: rec.ms }); } catch { /* egal */ }
    return rec;
  }

  /**
   * Tagesbalken eines Symbols vor `cutoff` zu Blöcken von WEEK_DAYS Handelstagen zusammenfassen (Tag/Zeit des
   * ersten Tags, Eröffnung des ersten, Hoch/Tief über alle, Schluss des letzten, Umsatz summiert). Idempotent.
   * @returns {number} entfernte Zeilen
   */
  compactBars(symbol, cutoff) {
    const db = this.store.db;
    const rows = db.prepare('SELECT day, ts, o, h, l, c, v FROM daily_bars WHERE symbol = ? AND day < ? ORDER BY day').all(symbol, Number.isFinite(cutoff) ? cutoff : 2 ** 31);
    const blocks = new Map();
    for (const r of rows) { const k = blockOf(r.day); (blocks.get(k) ?? blocks.set(k, []).get(k)).push(r); }
    let n = 0;
    const ins = db.prepare('INSERT OR REPLACE INTO daily_bars (symbol, day, ts, o, h, l, c, v) VALUES (?,?,?,?,?,?,?,?)');
    const rm = db.prepare('DELETE FROM daily_bars WHERE symbol = ? AND day = ?');
    db.exec('BEGIN');
    try {
      for (const list of blocks.values()) {
        if (list.length < 2) continue;
        const a = list[0], z = list[list.length - 1];
        for (const r of list.slice(1)) rm.run(symbol, r.day);
        ins.run(symbol, a.day, a.ts, a.o, Math.max(...list.map((r) => r.h)), Math.min(...list.map((r) => r.l)), z.c, list.reduce((x, r) => x + (r.v ?? 0), 0));
        n += list.length - 1;
      }
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    return n;
  }

  #vacuum(now, force) {
    const db = this.store.db;
    const pragma = (q) => Object.values(db.prepare(`PRAGMA ${q}`).get() ?? {})[0];
    const page = pragma('page_size'), pages = pragma('page_count'), free = pragma('freelist_count');
    const mode = pragma('auto_vacuum');    // 0 = aus, 1 = voll, 2 = schrittweise
    const cfg = this.cfg;
    const dueFull = cfg.vacuumDays > 0 && now - (this.state.lastVacuumAt ?? 0) >= cfg.vacuumDays * DAY;
    const much = free * page >= VACUUM_FREE_MIN && free >= pages * VACUUM_FREE_SHARE;
    let did = null;
    if (mode !== 2 && cfg.vacuumDays > 0 && (dueFull || force)) {
      // einmalige Umstellung: danach gibt incremental_vacuum frei gewordene Seiten täglich ohne Neuschreiben zurück
      db.exec('PRAGMA auto_vacuum = INCREMENTAL');
      db.exec('VACUUM');
      this.state.lastVacuumAt = now;
      did = 'vacuum';
    } else if (mode === 2 && dueFull && much) {
      db.exec('VACUUM');
      this.state.lastVacuumAt = now;
      did = 'vacuum';
    } else if (mode === 2 && free > 0) {
      db.exec('PRAGMA incremental_vacuum');
      did = 'incremental';
    }
    if (did) { try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch { /* egal */ } }
    return did;
  }

  /** Dateigrößen (Datenbank, WAL, Sicherungen) in Bytes */
  size() {
    const st = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
    const db = st(this.store.file), wal = st(`${this.store.file}-wal`);
    let backups = 0;
    try { for (const b of this.store.backupList()) backups += b.size; } catch { /* egal */ }
    return { db, wal, backups, total: db + wal };
  }

  /** Admin-Ansicht: Größe, größte Tabellen, letzter Lauf */
  view() {
    const db = this.store.db;
    const pragma = (q) => Object.values(db.prepare(`PRAGMA ${q}`).get() ?? {})[0];
    let tables = [];
    try {
      const owner = new Map(db.prepare("SELECT name, tbl_name FROM sqlite_master WHERE type IN ('table', 'index')").all().map((r) => [r.name, r.tbl_name]));
      const by = new Map();
      for (const r of db.prepare('SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name').all()) {
        const t = owner.get(r.name) ?? r.name;
        by.set(t, (by.get(t) ?? 0) + Number(r.bytes));
      }
      tables = [...by.entries()].filter(([t]) => !t.startsWith('sqlite_')).map(([name, bytes]) => ({ name, bytes, rows: db.prepare(`SELECT COUNT(*) AS n FROM "${name.replace(/"/g, '""')}"`).get().n }));
    } catch {
      // ohne dbstat: nur Zeilen zählen
      tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(({ name }) => ({ name, bytes: null, rows: db.prepare(`SELECT COUNT(*) AS n FROM "${name.replace(/"/g, '""')}"`).get().n }));
    }
    tables.sort((a, b) => (b.bytes ?? b.rows) - (a.bytes ?? a.rows) || b.rows - a.rows);   // gleich groß (je eine Seite): mehr Zeilen zuerst
    const meta = db.prepare('SELECT key, length(value) AS bytes FROM meta ORDER BY bytes DESC LIMIT 6').all();
    return {
      enabled: !!this.cfg.enabled, size: this.size(), pageSize: pragma('page_size'), pages: pragma('page_count'), freePages: pragma('freelist_count'),
      autoVacuum: ['aus', 'voll', 'schrittweise'][pragma('auto_vacuum')] ?? '?', tables: tables.slice(0, 10), meta,
      lastRun: this.state.lastRun, lastVacuumAt: this.state.lastVacuumAt || null, blocked: this.blocked(), hour: this.cfg.hour, turbo: !!this.g.clock.turbo,
    };
  }
}
