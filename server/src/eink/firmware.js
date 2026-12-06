// Firmware des Infomonitors vom eigenen Server: Web-Flasher (Vollbild ab Adresse 0) und OTA-Update (nur App).
// Gesucht wird in FIRMWARE_DIR, <DATA_DIR>/firmware/xteink-x3 und server/firmware/xteink-x3 (Docker-Image, von der
// CI gebaut). Erwartet wird ein manifest.json, wie es firmware/xteink-x3/tools/pack.py schreibt:
//   { "name", "version", "chip": "ESP32-C3", "built", "full": {"file","size","sha256","offset":0}, "ota": {"file","size","sha256"} }
// Größe und Prüfsumme rechnet der Server beim Laden selbst nach (Datei passt nicht zum Manifest → wird nicht angeboten).
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const BUNDLED = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'firmware', 'xteink-x3');
const FILE_RE = /^[A-Za-z0-9._-]{1,80}\.bin$/;
export const VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;

/** Versionsvergleich „1.2.3“ (−1, 0, 1) */
export function cmpVersion(a, b) {
  const x = String(a ?? '').split('.').map(Number), y = String(b ?? '').split('.').map(Number);
  for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return Math.sign(d); }
  return 0;
}

export class Firmware {
  constructor({ dirs, dataDir } = {}) {
    this.dirs = dirs ?? [process.env.FIRMWARE_DIR, dataDir ? path.join(dataDir, 'firmware', 'xteink-x3') : null, BUNDLED].filter(Boolean);
    this.cur = null;
    this.stamp = '';
  }

  #load() {
    for (const dir of this.dirs) {
      const mf = path.join(dir, 'manifest.json');
      let st;
      try { st = fs.statSync(mf); } catch { continue; }
      const stamp = `${mf}:${st.mtimeMs}`;
      if (stamp === this.stamp) return this.cur;
      try {
        const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
        if (!VERSION_RE.test(String(m.version))) throw new Error('Version fehlt');
        const part = (x) => {
          if (!x || !FILE_RE.test(String(x.file))) return null;
          const buf = fs.readFileSync(path.join(dir, x.file));
          const sha = createHash('sha256').update(buf).digest('hex');
          if (x.sha256 && x.sha256 !== sha) throw new Error(`Prüfsumme von ${x.file} passt nicht zum Manifest`);
          return { file: x.file, size: buf.length, sha256: sha, offset: Number(x.offset) || 0, path: path.join(dir, x.file) };
        };
        this.cur = { name: String(m.name ?? 'WiBoSim Infomonitor'), version: m.version, chip: String(m.chip ?? 'ESP32-C3'), built: m.built ?? null, full: part(m.full), ota: part(m.ota), dir };
      } catch (e) {
        console.warn(`[infomonitor] Firmware in ${dir} nicht verwendbar: ${e.message}`);
        this.cur = null;
      }
      this.stamp = stamp;
      return this.cur;
    }
    this.cur = null;
    this.stamp = '';
    return null;
  }

  /** öffentliche Angaben (ohne Pfade) */
  info() {
    const c = this.#load();
    if (!c) return null;
    const pub = (x) => (x ? { file: x.file, size: x.size, sha256: x.sha256, offset: x.offset } : null);
    return { name: c.name, version: c.version, chip: c.chip, built: c.built, full: pub(c.full), ota: pub(c.ota) };
  }

  /** Datei nach Name (nur die im Manifest genannten) */
  file(name) {
    const c = this.#load();
    if (!c) return null;
    for (const x of [c.full, c.ota]) if (x && x.file === name) return x;
    return null;
  }
}
