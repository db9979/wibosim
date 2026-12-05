// Automatische Wiederherstellungsprobe (Team Wache): Eine Sicherung ist erst etwas wert, wenn sie sich auch
// zurückspielen lässt. Einmal je Woche (einstellbar) wird darum die neueste Kopie außer Haus (sonst die neueste lokale
// Sicherung) in einen temporären Ordner kopiert und dort geprüft – der laufende Server und seine Datenbank werden nie
// berührt:
//  1. Prüfsumme: Kopie außer Haus gegen ihre „.sha256“-Datei, lokale Sicherung gegen die Prüfsumme der Quelle
//  2. mit node:sqlite öffnen, `PRAGMA integrity_check`
//  3. Kerntabellen zählen (Spieler, Depots, Orders, Journal, Tagesbalken …)
//  4. Spielstand probeweise laden: alle Einträge so lesen wie beim Serverstart (Store.load) und auf Plausibilität
//     prüfen (Spielzustand vorhanden, Spieler mit Kennung und Name, Depots gehören zu Spielern)
//  5. temporären Ordner löschen
// Schritte 2–4 laufen in einem Worker-Thread mit niedriger Priorität, damit der Spieltakt nicht wartet; gestartet
// wird nur bei geschlossener Börse und wenn sonst nichts an den Dateien arbeitet (Sicherung, Datenpflege, Kopie).
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { DatabaseSync } from 'node:sqlite';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import crypto from 'node:crypto';
import { Store } from './store.js';
import { sha256File, diskSpace } from './backupsync.js';

const META_KEY = 'sysRestoreProbe';
const DAY = 86_400_000;
/** gezählte Tabellen und ihre Anzeige */
export const PROBE_TABLES = { players: 'Spieler', accounts: 'Depots (Battle/Fonds)', orders: 'Orders', fills: 'Journal', daily_bars: 'Tagesbalken', audit: 'Audit-Log', meta: 'Spielzustand' };

/**
 * Datenbankdatei prüfen (synchron – läuft im Worker): Integrität, Tabellen zählen, Spielstand probeweise laden.
 * @returns {{integrity: string, counts: Record<string, number>, game: {day: number|null, season: number|null, humans: number, rivals: number, stocks: number}, problems: string[]}}
 */
export function inspectDb(file) {
  const db = new DatabaseSync(file);
  try {
    const rows = db.prepare('PRAGMA integrity_check').all().map((r) => String(Object.values(r)[0]));
    const integrity = rows.length === 1 && rows[0] === 'ok' ? 'ok' : rows.slice(0, 5).join('; ');
    const problems = [];
    if (integrity !== 'ok') problems.push(`Integritätsprüfung: ${integrity}`);
    const have = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    const counts = {};
    for (const t of Object.keys(PROBE_TABLES)) {
      if (!have.has(t)) { problems.push(`Tabelle ${t} fehlt`); continue; }
      counts[t] = Number(db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n);
    }
    const game = { day: null, season: null, humans: 0, rivals: 0, stocks: 0 };
    if (!problems.length) {
      // genau wie beim Serverstart lesen (jede Zeile JSON) – nur ohne den Spielstand zu übernehmen
      let data;
      try { data = Store.prototype.load.call({ db }); } catch (e) { problems.push(`Spielstand nicht lesbar: ${e.message}`); }
      if (data) {
        const core = data.meta.core;
        if (counts.players > 0 && !core) problems.push('Spielzustand (core) fehlt');
        game.day = Number.isFinite(core?.day) ? core.day : null;
        game.season = Number.isFinite(core?.season?.n) ? core.season.n : null;
        game.stocks = Object.keys(data.meta.stocks ?? {}).length;
        const ids = new Set();
        for (const p of data.players) {
          if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') { problems.push('Spieler ohne Kennung oder Name'); break; }
          ids.add(p.id);
          if (p.rival) game.rivals++; else game.humans++;
        }
        const orphans = data.accounts.filter((a) => a?.owner && !ids.has(a.owner)).length;
        if (orphans) problems.push(`${orphans} Depots ohne Spieler`);
        if (counts.players > 0 && core && !(game.day > 0)) problems.push('Handelstag im Spielzustand ungültig');
      }
    }
    return { integrity, counts, game, problems };
  } finally {
    db.close();
  }
}

/** Datei kopieren und dabei die Prüfsumme bilden (Stream, blockiert den Server nicht) */
async function copyWithHash(src, dest) {
  const h = crypto.createHash('sha256');
  const hasher = new Transform({ transform(chunk, _e, cb) { h.update(chunk); cb(null, chunk); } });
  await pipeline(fs.createReadStream(src), hasher, fs.createWriteStream(dest));
  return h.digest('hex');
}

export class RestoreProbe {
  /**
   * @param {{store: any, backupSync: any, cfg: () => any, dataDir: string, quiet?: () => boolean, now?: () => number, useWorker?: boolean}} o
   *   cfg: Einstellungen „Datenpflege“ (sysProbeEnabled, sysProbeEveryDays); quiet: Börse geschlossen?
   */
  constructor({ store, backupSync, cfg, dataDir, quiet = () => true, now = () => Date.now(), useWorker = true }) {
    Object.assign(this, { store, backupSync, cfg, dataDir, quiet, now, useWorker });
    this.running = null;
    this.state = this.#load();
  }

  #load() {
    let st = null;
    try { st = this.store.metaGet?.(META_KEY) ?? null; } catch { /* egal */ }
    return { last: null, lastOk: null, history: [], ...(st ?? {}) };
  }
  #save() { try { this.store.metaPut?.(META_KEY, this.state); } catch (e) { console.warn('[wiederherstellungsprobe]', e.message); } }
  reload() { this.state = this.#load(); }

  /** Welche Sicherung wird geprüft? Neueste Kopie außer Haus, sonst neueste lokale Sicherung */
  source() {
    const dir = this.backupSync?.target ?? null;
    const ext = dir ? this.backupSync.copies(dir)[0] : null;
    if (ext) return { kind: 'extern', name: ext.name, file: path.join(dir, ext.name), size: ext.size, ts: ext.ts, sha256: ext.sha256 };
    const loc = this.store.backupList?.()[0];
    if (loc) return { kind: 'lokal', name: loc.name, file: this.store.backupPath(loc.name), size: loc.size, ts: loc.ts, sha256: null };
    return null;
  }

  /** Ist eine Probe fällig? (nach einem Fehlschlag spätestens nach einem Tag erneut) */
  due(now = this.now()) {
    const c = this.cfg();
    if (!c.sysProbeEnabled || !(c.sysProbeEveryDays > 0)) return false;
    const l = this.state.last;
    const every = (l && !l.ok ? Math.min(1, c.sysProbeEveryDays) : c.sysProbeEveryDays) * DAY;
    return !l || now - l.ts >= every;
  }

  /** Läuft gerade etwas anderes an den Dateien? */
  busy() { return !!(this.running || this.store.busy || this.backupSync?.running); }

  /** vom Server regelmäßig aufgerufen: nur bei geschlossener Börse und wenn nichts anderes läuft */
  maybeRun() {
    if (!this.due() || this.busy() || !this.quiet() || !this.source()) return null;
    return this.run().catch((e) => console.warn('[wiederherstellungsprobe]', e.message));
  }

  /** Probe starten (by: Admin-Name bei „Jetzt prüfen“); läuft schon eine, wird deren Ergebnis geliefert */
  run({ by = null } = {}) {
    if (this.running) return this.running;
    this.running = this.#run(by).finally(() => { this.running = null; });
    return this.running;
  }

  async #run(by) {
    const t0 = Date.now();
    const rec = { ts: this.now(), by, ok: false, steps: {} };
    let tmp = null;
    try {
      const src = this.source();
      if (!src) throw new Error('Noch keine Sicherung vorhanden');
      Object.assign(rec, { source: src.kind, file: src.name, size: src.size, fileTs: src.ts });
      if (src.kind === 'extern' && !src.sha256) throw new Error(`Zur Kopie ${src.name} fehlt die Prüfsummendatei (.sha256)`);
      const space = diskSpace(this.dataDir);
      if (space && space.free < src.size * 1.5 + 50e6) throw new Error(`Zu wenig Platz für die Probe (${Math.round(space.free / 1e6)} MB frei)`);
      // temporärer Ordner im Datenverzeichnis (nicht /tmp: auf dem Pi oft im Arbeitsspeicher)
      tmp = await fsp.mkdtemp(path.join(this.dataDir, '.probe-'));
      const copy = path.join(tmp, 'probe.db');
      let t = Date.now();
      const want = src.sha256 ?? await sha256File(src.file);
      const got = await copyWithHash(src.file, copy);
      rec.steps.copyMs = Date.now() - t;
      rec.sha256 = got;
      if (got !== want) throw new Error(src.kind === 'extern' ? 'Prüfsumme stimmt nicht – die Kopie außer Haus ist beschädigt' : 'Prüfsumme der Kopie stimmt nicht mit der Sicherung überein');
      rec.steps.checksum = true;
      t = Date.now();
      const r = this.useWorker ? await this.#inWorker(copy) : inspectDb(copy);
      rec.steps.checkMs = Date.now() - t;
      Object.assign(rec, { integrity: r.integrity, counts: r.counts, game: r.game });
      if (r.problems.length) throw new Error(r.problems.slice(0, 3).join(' · '));
      rec.ok = true;
    } catch (e) {
      rec.error = String(e.message ?? e).slice(0, 300);
    } finally {
      if (tmp) await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
    rec.ms = Date.now() - t0;
    this.state.last = rec;
    if (rec.ok) this.state.lastOk = rec;
    this.state.history = [rec, ...this.state.history].slice(0, 8);
    this.#save();
    try {
      this.store.audit?.(by ?? 'Wiederherstellungsprobe', 'restoreProbe', rec.ok
        ? { file: rec.file, source: rec.source, players: rec.counts?.players, day: rec.game?.day, ms: rec.ms }
        : { file: rec.file ?? null, error: rec.error });
    } catch { /* egal */ }
    if (!rec.ok) console.warn(`[wiederherstellungsprobe] ${rec.error}`);
    return rec;
  }

  /** Prüfung im Worker (eigener Thread, niedrige Priorität); nach 10 Minuten abgebrochen */
  #inWorker(file) {
    return new Promise((resolve, reject) => {
      const w = new Worker(new URL('./restoreprobe-worker.js', import.meta.url), { workerData: { file } });
      const timer = setTimeout(() => { w.terminate(); reject(new Error('Prüfung dauert zu lange (über 10 Minuten) – abgebrochen')); }, 600_000);
      w.once('message', (m) => { clearTimeout(timer); if (m.error) reject(new Error(m.error)); else resolve(m.result); w.terminate(); });
      w.once('error', (e) => { clearTimeout(timer); reject(e); });
      w.once('exit', (code) => { clearTimeout(timer); if (code !== 0 && code !== 1) reject(new Error(`Prüfung abgebrochen (Code ${code})`)); });
    });
  }

  /** Warnungen für Admin-Übersicht und Ausfall-Meldung: [{level, text}] */
  warnings(now = this.now()) {
    const c = this.cfg(), out = [];
    if (!c.sysProbeEnabled) return out;
    const l = this.state.last;
    if (l && !l.ok) out.push({ level: 'bad', text: `Wiederherstellungsprobe fehlgeschlagen: ${l.error}` });
    const ok = this.state.lastOk;
    if ((!l || l.ok) && c.sysProbeEveryDays > 0 && ok && now - ok.ts > (c.sysProbeEveryDays * 2 + 1) * DAY) {
      out.push({ level: 'warn', text: `Letzte erfolgreiche Wiederherstellungsprobe ist älter als ${c.sysProbeEveryDays * 2 + 1} Tage` });
    }
    return out;
  }

  view() {
    const c = this.cfg();
    const due = this.due();
    return {
      enabled: !!c.sysProbeEnabled, everyDays: c.sysProbeEveryDays, running: !!this.running,
      last: this.state.last, lastOk: this.state.lastOk, history: this.state.history.map(({ steps, counts, game, ...h }) => h),
      next: !c.sysProbeEnabled ? null : due ? 'bei nächster Ruhezeit' : (this.state.last?.ts ?? this.now()) + (this.state.last && !this.state.last.ok ? Math.min(1, c.sysProbeEveryDays) : c.sysProbeEveryDays) * DAY,
      source: (() => { try { const s = this.source(); return s ? { kind: s.kind, name: s.name } : null; } catch { return null; } })(),
      warnings: this.warnings(),
    };
  }
}
