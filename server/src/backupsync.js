// Sicherungen außer Haus (Team Betrieb): Die tägliche Sicherung (store.backup, Ordner „backups“ im Datenverzeichnis)
// wird zusätzlich in einen einstellbaren Zielordner kopiert – z. B. ein eingehängtes NAS oder einen USB-Stick. Fällt die
// SD-Karte des Raspberry Pi aus, liegt der Spielstand dann noch woanders.
//
//  – Kopie mit Prüfsumme: erst als „.part“ schreiben (SHA-256 beim Schreiben), dann vom Ziel zurücklesen und vergleichen,
//    erst danach umbenennen. Daneben liegt „<name>.sha256“ im Format von sha256sum (prüfbar mit `sha256sum -c`).
//  – Aufbewahrung: die neuesten N Kopien im Ziel; andere Dateien im Ziel werden nie angefasst.
//  – Schutz vor dem häufigsten Fehler: Ist das NAS nicht eingehängt, ist der Einhängepunkt ein leerer Ordner auf der
//    SD-Karte. Liegt das Ziel auf demselben Datenträger wie die Daten, wird (einstellbar) nicht kopiert und gewarnt.
//  – Warnungen für das Admin-Menü: wenig freier Speicher (Datenverzeichnis/SD und Ziel), Datenbank wächst stark,
//    letzte Kopie zu alt oder fehlgeschlagen.
// Alles asynchron (Streams), damit der Spieltakt nicht wartet; es läuft höchstens eine Kopie gleichzeitig.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

const NAME_RE = /^wibosim-[A-Za-z0-9_.-]+\.db$/;
const META_KEY = 'sysBackupSync';
/** Hinweis, solange kein Zielordner eingestellt ist (kein Fehler, nur nicht eingerichtet) */
export const NOT_SET_UP = 'Kopie außer Haus nicht eingerichtet';
/** Frühere Versionen haben „kein Zielordner“ als fehlgeschlagenen Lauf gespeichert – das war nie eine Störung */
const OLD_NOT_SET_UP_RE = /^kein Zielordner eingestellt/;

/** Freier und gesamter Platz eines Ordners (Bytes); null, wenn nicht lesbar */
export function diskSpace(dir) {
  try {
    const s = fs.statfsSync(dir);
    return { free: s.bavail * s.bsize, total: s.blocks * s.bsize };
  } catch { return null; }
}

/** SHA-256 einer Datei (Stream) */
export async function sha256File(file) {
  const h = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), async function* (src) { for await (const chunk of src) h.update(chunk); });
  return h.digest('hex');
}

/** Zielordner prüfen: absolut, ohne „..“ (der Wert kommt aus dem Admin-Menü bzw. aus BACKUP_DIR) */
export function validTarget(dir) {
  const d = String(dir ?? '').trim();
  if (!d) return null;
  if (!path.isAbsolute(d) || d.split(/[\\/]/).includes('..') || d.includes('\0')) throw new Error('Zielordner: bitte einen absoluten Pfad ohne „..“ angeben (z. B. /mnt/nas/wibosim)');
  return path.resolve(d);
}

/**
 * Durchschnittliches Wachstum je Tag aus Größenproben [{d: 'YYYY-MM-DD', size}] (älteste zuerst); null bei zu wenig Daten.
 * Rückgänge (Datenpflege, VACUUM) zählen als 0, damit eine Verdichtung das Wachstum nicht kleinrechnet.
 */
export function growthPerDay(samples, days = 7) {
  const s = samples.slice(-(days + 1));
  if (s.length < 3) return null;
  let sum = 0;
  for (let i = 1; i < s.length; i++) sum += Math.max(0, s[i].size - s[i - 1].size);
  return sum / (s.length - 1);
}

export class BackupSync {
  /**
   * @param {{store: any, cfg: () => any, dataDir: string, now?: () => number, log?: (s: string) => void}} o
   *   cfg: Einstellungen „Datenpflege“ (sysBackupDir, sysBackupKeep, sysBackupSameDisk, sysBackupMaxAgeH, sysWarnFreeMb, sysWarnFreePct, sysWarnGrowthMb)
   */
  constructor({ store, cfg, dataDir, now = () => Date.now(), log = (s) => console.log(s) }) {
    Object.assign(this, { store, cfg, dataDir, now, log });
    this.running = null;   // Promise des laufenden Kopiervorgangs
    this.state = this.#load();
  }

  #load() {
    let st = null;
    try { st = this.store.metaGet?.(META_KEY) ?? null; } catch { /* egal */ }
    const out = { last: null, lastOk: null, history: [], sizes: [], ...(st ?? {}) };
    if (out.last && !out.last.ok && OLD_NOT_SET_UP_RE.test(String(out.last.error ?? ''))) out.last = null;
    return out;
  }
  #save() { try { this.store.metaPut?.(META_KEY, this.state); } catch (e) { console.warn('[sicherung-extern]', e.message); } }
  reload() { this.state = this.#load(); this.probe?.reload(); }

  get target() { try { return validTarget(this.cfg().sysBackupDir); } catch { return null; } }
  /** Ist überhaupt ein Zielordner eingestellt? Ohne Zielordner ist die Kopie außer Haus aus – kein Fehler. */
  get configured() { return !!String(this.cfg().sysBackupDir ?? '').trim(); }

  /** Warum kann gerade nicht kopiert werden? null = möglich */
  problem() {
    const raw = String(this.cfg().sysBackupDir ?? '').trim();
    if (!raw) return 'kein Zielordner eingestellt';
    let dir;
    try { dir = validTarget(raw); } catch (e) { return e.message; }
    let st;
    try { st = fs.statSync(dir); } catch { return `Zielordner ${dir} nicht erreichbar – ist das NAS bzw. der USB-Stick eingehängt?`; }
    if (!st.isDirectory()) return `${dir} ist kein Ordner`;
    try { fs.accessSync(dir, fs.constants.W_OK); } catch { return `Keine Schreibrechte in ${dir}`; }
    if (!this.cfg().sysBackupSameDisk && this.sameDisk(dir)) return `Zielordner ${dir} liegt auf demselben Datenträger wie die Spieldaten – NAS bzw. USB-Stick vermutlich nicht eingehängt`;
    return null;
  }

  /** Liegt dir auf demselben Gerät wie das Datenverzeichnis? */
  sameDisk(dir) {
    try { return fs.statSync(dir).dev === fs.statSync(this.dataDir).dev; } catch { return false; }
  }

  /** Neueste lokale Sicherung (Name, Größe, Zeit) */
  newestLocal() { return this.store.backupList?.()[0] ?? null; }

  /** Kopien im Ziel, neueste zuerst: {name, size, ts, sha256|null} */
  copies(dir = this.target) {
    if (!dir) return [];
    try {
      return fs.readdirSync(dir).filter((f) => NAME_RE.test(f)).map((f) => {
        const st = fs.statSync(path.join(dir, f));
        let sha = null;
        try { sha = fs.readFileSync(path.join(dir, `${f}.sha256`), 'utf8').trim().split(/\s+/)[0] || null; } catch { /* ohne Prüfsumme */ }
        return { name: f, size: st.size, ts: st.mtimeMs, sha256: sha };
      }).sort((a, b) => b.ts - a.ts || (a.name < b.name ? 1 : -1));
    } catch { return []; }
  }

  /** Ist die neueste lokale Sicherung schon draußen? (gleicher Name, gleiche Größe, nicht älter) */
  due() {
    const b = this.newestLocal();
    if (!b || !String(this.cfg().sysBackupDir ?? '').trim()) return false;
    const l = this.state.lastOk;
    return !(l && l.file === b.name && l.size === b.size && l.srcTs >= b.ts);
  }

  /** vom Server regelmäßig aufgerufen: Größe protokollieren und ggf. kopieren (nie zwei Kopien gleichzeitig) */
  maybeRun() {
    this.noteSize();
    if (this.running || !this.due() || this.problem()) return null;
    return this.run().catch((e) => console.warn('[sicherung-extern]', e.message));
  }

  /** einmal je Kalendertag die Datenbankgröße merken (für die Wachstumswarnung) */
  noteSize(now = this.now()) {
    const d = new Date(now).toISOString().slice(0, 10);
    const sizes = this.state.sizes;
    const size = this.dbSize();
    if (sizes.length && sizes[sizes.length - 1].d === d) { sizes[sizes.length - 1].size = size; return; }
    sizes.push({ d, size });
    while (sizes.length > 30) sizes.shift();
    this.#save();
  }

  dbSize() {
    const st = (f) => { try { return fs.statSync(f).size; } catch { return 0; } };
    const file = this.store.file ?? path.join(this.dataDir, 'wibosim.db');
    return st(file) + st(`${file}-wal`);
  }

  /**
   * Neueste lokale Sicherung kopieren, prüfen, rotieren. by: Admin-Name (manuell).
   * @returns {Promise<{ok: boolean, file?: string, size?: number, sha256?: string, ms: number, removed?: string[], error?: string}>}
   */
  run({ by = null } = {}) {
    if (this.running) return this.running;
    // nicht eingerichtet: nichts versuchen und nichts als Fehlschlag speichern (sonst meldet die Wache das als Störung)
    if (!this.configured) return Promise.resolve({ ok: false, notSetUp: true, error: `${NOT_SET_UP}: kein Zielordner eingestellt (Einstellungen → Datenpflege → Sicherung außer Haus)`, ms: 0 });
    this.running = this.#run(by).finally(() => { this.running = null; });
    return this.running;
  }

  async #run(by) {
    const t0 = Date.now();
    const rec = { ts: this.now(), by, ok: false };
    try {
      const why = this.problem();
      if (why) throw new Error(why);
      const dir = this.target;
      const b = this.newestLocal();
      if (!b) throw new Error('Noch keine lokale Sicherung vorhanden');
      const src = this.store.backupPath(b.name);
      const space = diskSpace(dir);
      if (space && space.free < b.size * 1.1) throw new Error(`Zu wenig Platz im Zielordner (${Math.round(space.free / 1e6)} MB frei, nötig ${Math.round(b.size / 1e6)} MB)`);
      const dest = path.join(dir, b.name);
      const part = path.join(dir, `.${b.name}.part`);
      // kopieren und dabei die Prüfsumme bilden
      const h = crypto.createHash('sha256');
      const hasher = new Transform({ transform(chunk, _e, cb) { h.update(chunk); cb(null, chunk); } });
      try {
        await pipeline(fs.createReadStream(src), hasher, fs.createWriteStream(part, { flush: true }));
        const sha = h.digest('hex');
        // vom Ziel zurücklesen: erkennt Schreibfehler auf NAS/USB
        const back = await sha256File(part);
        if (back !== sha) throw new Error('Prüfsumme der Kopie stimmt nicht – Zielordner prüfen');
        await fsp.rename(part, dest);
        await fsp.writeFile(path.join(dir, `${b.name}.sha256`), `${sha}  ${b.name}\n`);
        Object.assign(rec, { ok: true, file: b.name, size: b.size, srcTs: b.ts, sha256: sha });
      } finally {
        await fsp.rm(part, { force: true });
      }
      rec.removed = await this.rotate(dir);
    } catch (e) {
      rec.error = String(e.message ?? e).slice(0, 300);
    }
    rec.ms = Date.now() - t0;
    this.state.last = rec;
    if (rec.ok) this.state.lastOk = rec;
    this.state.history = [rec, ...this.state.history].slice(0, 10);
    this.#save();
    try { this.store.audit?.(by ?? 'Sicherung', 'backupSync', rec.ok ? { file: rec.file, mb: Math.round(rec.size / 1e5) / 10, ms: rec.ms } : { error: rec.error }); } catch { /* egal */ }
    if (!rec.ok) console.warn(`[sicherung-extern] ${rec.error}`);
    return rec;
  }

  /** Ältere Kopien über der Aufbewahrungszahl löschen (nur eigene Dateien: wibosim-*.db und deren .sha256) */
  async rotate(dir = this.target) {
    const keep = Math.max(1, Number(this.cfg().sysBackupKeep) || 1);
    const removed = [];
    for (const c of this.copies(dir).slice(keep)) {
      await fsp.rm(path.join(dir, c.name), { force: true });
      await fsp.rm(path.join(dir, `${c.name}.sha256`), { force: true });
      removed.push(c.name);
    }
    return removed;
  }

  /** Alle Kopien im Ziel gegen ihre Prüfsummen prüfen (liest jede Datei vollständig) */
  async verify() {
    const dir = this.target;
    const out = [];
    for (const c of this.copies(dir)) {
      let ok = null;
      if (c.sha256) { try { ok = (await sha256File(path.join(dir, c.name))) === c.sha256; } catch { ok = false; } }
      out.push({ name: c.name, ok });
    }
    return out;
  }

  /** Warnungen für das Admin-Menü: [{level: 'warn'|'bad', text}] */
  warnings(now = this.now()) {
    const c = this.cfg(), out = [];
    const low = (sp, what) => {
      if (!sp) return;
      const pct = sp.total ? (sp.free / sp.total) * 100 : 100;
      if (sp.free < c.sysWarnFreeMb * 1e6 || pct < c.sysWarnFreePct) {
        out.push({ level: sp.free < c.sysWarnFreeMb * 0.25e6 ? 'bad' : 'warn', text: `Wenig Speicher frei ${what}: ${sp.free >= 1e9 ? `${(sp.free / 1e9).toFixed(1).replace('.', ',')} GB` : `${Math.round(sp.free / 1e6)} MB`} (${pct.toFixed(0)} %)` });
      }
    };
    low(diskSpace(this.dataDir), 'im Datenverzeichnis (SD-Karte)');
    const g = growthPerDay(this.state.sizes);
    if (g != null && c.sysWarnGrowthMb > 0 && g > c.sysWarnGrowthMb * 1e6) out.push({ level: 'warn', text: `Datenbank wächst stark: etwa ${(g / 1e6).toFixed(1)} MB je Tag (Datenpflege prüfen)` });
    if (String(c.sysBackupDir ?? '').trim()) {
      const why = this.problem();
      if (why) out.push({ level: 'bad', text: `Sicherung außer Haus: ${why}` });
      else low(diskSpace(this.target), 'im Zielordner der Sicherung');
      const l = this.state.last;
      if (l && !l.ok && l.error !== why) out.push({ level: 'bad', text: `Letzte Kopie außer Haus fehlgeschlagen: ${l.error}` });
      const ok = this.state.lastOk;
      if (!why && c.sysBackupMaxAgeH > 0 && this.newestLocal() && (!ok || now - ok.ts > c.sysBackupMaxAgeH * 3_600_000)) {
        out.push({ level: 'warn', text: ok ? `Letzte erfolgreiche Kopie außer Haus ist älter als ${c.sysBackupMaxAgeH} Std.` : 'Noch keine Kopie außer Haus' });
      }
    }
    // Wiederherstellungsprobe (restoreprobe.js, Team Wache) hängt sich hier an
    if (this.probe) out.push(...this.probe.warnings(now));
    return out;
  }

  /** Status für das Admin-Menü */
  view() {
    const dir = this.target;
    const c = this.cfg();
    return {
      dir: String(c.sysBackupDir ?? '').trim() || null, keep: c.sysBackupKeep, problem: String(c.sysBackupDir ?? '').trim() ? this.problem() : null,
      hint: this.configured ? null : NOT_SET_UP,
      running: !!this.running, last: this.state.last, lastOk: this.state.lastOk, history: this.state.history,
      copies: this.copies(dir), local: this.newestLocal(), due: this.due(),
      disk: { data: diskSpace(this.dataDir), target: dir ? diskSpace(dir) : null, sameDisk: dir ? this.sameDisk(dir) : null },
      db: { size: this.dbSize(), growthPerDay: growthPerDay(this.state.sizes) },
      warnings: this.warnings(),
      probe: this.probe?.view() ?? null,
    };
  }
}

