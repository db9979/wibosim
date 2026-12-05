// Werkstatt: sparsames Speichern kleiner KI-Zustände (Coach-Notizen und -Antworten, Leitstand) als eigener
// Meta-Eintrag in der Datenbank. Geschrieben wird nur nach einer Änderung und gebündelt (Verzögerung), damit der
// Raspberry Pi nicht bei jeder Antwort schreibt; saveNow() schreibt sofort (Herunterfahren, Handelsschluss).

export class KiSaver {
  /**
   * @param {object} o store (metaGet/metaPut), key (Meta-Schlüssel), snapshot () => Daten, delayMs,
   *   alive () => boolean (false: Modul wurde ersetzt, z. B. nach Wiederherstellen einer Sicherung – nicht mehr schreiben)
   */
  constructor({ store, key, snapshot, delayMs = 5000, alive = () => true }) {
    Object.assign(this, { store, key, snapshot, delayMs, alive });
    this.dirty = false;
    this.timer = null;
  }

  /** gespeicherten Stand lesen (null, wenn es keinen gibt oder die Datenbank fehlt) */
  load() {
    try { return this.store?.metaGet?.(this.key) ?? null; } catch { return null; }
  }

  /** Änderung vormerken; geschrieben wird gebündelt nach delayMs */
  mark() {
    this.dirty = true;
    if (this.timer || !this.store?.metaPut) return;
    this.timer = setTimeout(() => { this.timer = null; this.saveNow(); }, this.delayMs);
    this.timer.unref?.();
  }

  saveNow() {
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    if (!this.dirty || !this.store?.metaPut || this.store.closed) return false;   // nach dem Schließen nichts mehr schreiben
    if (!this.alive()) { this.dirty = false; return false; }
    this.dirty = false;
    try { this.store.metaPut(this.key, this.snapshot()); return true; } catch (e) { console.warn(`[${this.key}] speichern`, e.message); return false; }
  }
}
