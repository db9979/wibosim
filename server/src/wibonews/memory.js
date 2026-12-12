// Gedächtnis der Wiborien-Fassung (wibonews.js): Welche Schlagzeilen und Satzbausteine wurden in den letzten Tagen benutzt
// (Wiederholungsschutz), und welche Lagen (Unterthema und Richtung) wurden in den letzten Stunden gemeldet (Sammel- und
// Folgemeldungen). Gespeichert im Spielstand (persist.js über WiboNews.snapshot), begrenzt auf MEM_MAX Einträge und MEM_WINDOW_MS.
// Deterministisch: Die Zeit kommt immer vom Aufrufer.

export const MEM_WINDOW_MS = 7 * 24 * 3_600_000;
export const MEM_MAX = 4000;
/** Sammelmeldung: dieselbe Lage innerhalb dieser Zeit wird der früheren Meldung angehängt */
export const CLUSTER_MS = 3 * 3_600_000;
/** Folgemeldung: dieselbe Lage innerhalb dieser Zeit (aber nach CLUSTER_MS) wird als Fortsetzung formuliert */
export const FOLLOW_MS = 24 * 3_600_000;
export const CASES_MAX = 200;
export const MEM_VERSION = 2;

/** FNV-1a (stabil), als kurze Zeichenkette */
export function hashKey(s) {
  let h = 0x811c9dc5;
  for (const ch of String(s ?? '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return (h >>> 0).toString(36);
}
/** Schlüssel einer Schlagzeile: ohne Groß-/Kleinschreibung und Satzzeichen (fast gleiche Schlagzeilen gelten als gleich) */
export const headKey = (t) => `h:${hashKey(String(t ?? '').toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim())}`;

export class SentenceMemory {
  /** saved: gespeicherter Stand ({v, e: [[key, ts, n]], c: [cases]}) oder null */
  constructor(saved = null) {
    this.e = new Map();
    this.cases = [];
    if (saved && Array.isArray(saved.e)) {
      for (const x of saved.e) if (Array.isArray(x) && typeof x[0] === 'string' && Number.isFinite(x[1])) this.e.set(x[0], { ts: x[1], n: Math.max(1, Number(x[2]) || 1) });
    }
    if (saved && Array.isArray(saved.c)) this.cases = saved.c.filter((c) => c && typeof c.key === 'string' && Number.isFinite(c.ts)).slice(0, CASES_MAX);
  }

  /** Strafpunkte eines Schlüssels: Gewicht × Häufigkeit (bis 3), halbiert nach einem Tag; 0 ohne Eintrag im Fenster */
  penalty(key, weight, now) {
    const x = this.e.get(key);
    if (!x || now - x.ts > MEM_WINDOW_MS) return 0;
    return weight * Math.min(3, x.n) * (now - x.ts <= 24 * 3_600_000 ? 1 : 0.5);
  }
  seen(key, now) { const x = this.e.get(key); return !!x && now - x.ts <= MEM_WINDOW_MS; }

  /** Schlüssel als benutzt merken */
  add(keys, now) {
    for (const k of keys) {
      const x = this.e.get(k);
      const fresh = x && now - x.ts <= MEM_WINDOW_MS;
      this.e.delete(k);   // ans Ende (Einfügereihenfolge = Alter)
      this.e.set(k, { ts: now, n: fresh ? x.n + 1 : 1 });
    }
    this.prune(now);
  }
  prune(now) {
    for (const [k, x] of this.e) { if (now - x.ts > MEM_WINDOW_MS) this.e.delete(k); else break; }
    while (this.e.size > MEM_MAX) this.e.delete(this.e.keys().next().value);
    this.cases = this.cases.filter((c) => now - c.ts <= FOLLOW_MS).slice(0, CASES_MAX);
  }

  /** frühere Meldung derselben Lage: {mode: 'merge'|'follow', case} oder null */
  related(key, now) {
    const c = this.cases.find((x) => x.key === key && now - x.ts <= FOLLOW_MS);
    if (!c) return null;
    return { mode: now - c.ts <= CLUSTER_MS ? 'merge' : 'follow', case: c };
  }
  /** neue gemeldete Lage merken (vorne) */
  noteCase(c) {
    this.cases = [c, ...this.cases.filter((x) => x.id !== c.id)].slice(0, CASES_MAX);
  }

  snapshot() { return { v: MEM_VERSION, e: [...this.e].map(([k, x]) => [k, x.ts, x.n]), c: this.cases }; }

  /**
   * Übernahme aus einem älteren Spielstand ohne Gedächtnis: die Schlagzeilen des Protokolls (log: [{wibo, ts}]) gelten als benutzt.
   */
  static migrate(saved, log = []) {
    if (saved && saved.v === MEM_VERSION) return new SentenceMemory(saved);
    const m = new SentenceMemory(null);
    const items = (log ?? []).filter((x) => x && typeof x.wibo === 'string' && Number.isFinite(x.ts)).sort((a, b) => a.ts - b.ts);
    for (const x of items) m.add([headKey(x.wibo)], x.ts);
    return m;
  }
}
