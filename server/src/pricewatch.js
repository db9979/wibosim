// Kurs-Wächter: Bei geschlossener Börse darf sich der Kurs (s.last) nur durch einen Abschluss ändern (Abend-/Wochenendhandel,
// exchange.js #settle) oder durch eine Kapitalmaßnahme (Dividendenabschlag, Split, Abspaltung, Neuemission). Im Betrieb
// sanken am Wochenende trotzdem viele Kurse ohne jeden Handel. Der Wächter hängt sich nur bei geschlossener Börse an
// s.last (im Handel kostet er nichts), merkt sich jede andere Änderung mit der Code-Stelle und schreibt sie ins Server-Log
// und in die Diagnose-Zählung („kurswaechter“). So findet sich die Ursache beim nächsten Abend oder Wochenende.
// Nichts wird korrigiert – der Wächter beobachtet nur.

/** erlaubte Wege (Abschluss, Kapitalmaßnahmen, Anlage/Neuemission eines Werts, Spielerfirmen) */
const ALLOWED = /#settle|exDividend|splits\.js|spinoff\.js|mktbonds\.js|delist\.js|firm\.js|firmmarket\.js|makeStock/;
const KEEP = 50;

export class PriceWatch {
  constructor(g) {
    this.g = g;
    this.armed = new Set();   // Kürzel mit Accessor
    this.hits = [];           // jüngste Funde (neueste zuerst)
    this.seen = new Set();    // Code-Stellen, die schon ins Log geschrieben wurden (je Stelle einmal je Lauf)
  }

  /** je Takt: bei geschlossener Börse anhängen, sonst lösen */
  tick() {
    const closed = this.g.market?.phase === 'closed';
    if (closed) { for (const s of this.g.stocks.values()) if (!s.allDay && !this.armed.has(s.symbol)) this.#arm(s); }
    else if (this.armed.size) this.disarm();
  }

  #arm(s) {
    let v = s.last;
    const self = this;
    Object.defineProperty(s, 'last', {
      configurable: true, enumerable: true,
      get() { return v; },
      set(x) {
        if (x !== v && Number.isFinite(x) && Number.isFinite(v)) self.#check(s, v, x);
        v = x;
      },
    });
    this.armed.add(s.symbol);
  }

  /** wieder normale Eigenschaft (Wert bleibt) */
  disarm() {
    for (const sym of this.armed) {
      const s = this.g.stocks.get(sym);
      if (!s) continue;
      const v = s.last;
      Object.defineProperty(s, 'last', { value: v, writable: true, configurable: true, enumerable: true });
    }
    this.armed.clear();
  }

  #check(s, from, to) {
    const stack = String(new Error().stack ?? '').split('\n').slice(3, 9).map((l) => l.trim());
    if (stack.some((l) => ALLOWED.test(l))) return;
    const where = stack.slice(0, 4).map((l) => l.replace(/^at\s+/, '').replace(/\(?(?:file:\/\/)?[^()]*\/(src\/[^():]+:\d+):\d+\)?/, '($1)')).join(' ← ');
    const hit = { ts: this.g.clock?.now?.() ?? Date.now(), symbol: s.symbol, from, to, where, after: this.g.market?.after ?? null };
    this.hits.unshift(hit);
    if (this.hits.length > KEEP) this.hits.pop();
    try { this.g.diag?.count('kurswaechter', where.slice(0, 160)); } catch { /* Diagnose optional */ }
    if (!this.seen.has(where)) {
      this.seen.add(where);
      console.warn(`[kurswächter] ${s.symbol} ${from} → ${to} ohne Handel bei geschlossener Börse: ${where}`);
    }
  }

  /** für Admin/Diagnose: jüngste Funde */
  view() { return { armed: this.armed.size, hits: this.hits.slice(0, KEEP) }; }
}
