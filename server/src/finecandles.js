// Feine Kerzen für den Tageschart (Zoom bis 5 Sekunden): je Wertpapier ein Ringpuffer mit 5-Sekunden-Kerzen der
// letzten Stunde Handel. Nur im Speicher (nicht in der Datenbank, nach einem Neustart leer) und speichersparend als
// Float64Array (6 Zahlen je Kerze, 720 Kerzen ≈ 35 KB je gehandeltem Wert). Gröbere Stufen (15 s, 30 s) bildet der
// Client aus den 5-Sekunden-Kerzen. Quelle sind dieselben echten Umsätze wie für die Minutenkerzen (exchange.js);
// Anzeige-Zwischenkurse (displayticks.js) fließen nicht ein.

/** Länge der feinsten Kerze */
export const FINE_MS = 5000;
/** Umfang des Puffers: so viele Kerzen mit Umsatz (bei durchgehendem Handel die letzte Stunde) */
export const FINE_WINDOW_MS = 60 * 60_000;
/** Mögliche feine Stufen (Client: Zoom); nur die, die kürzer als die Kerzenlänge des Profils sind und darin aufgehen */
export const FINE_LEVELS = [30_000, 15_000, 5_000];

/** Feine Stufen für eine Kerzenlänge (candleMs), von grob nach fein */
export const fineLevels = (candleMs) => FINE_LEVELS.filter((ms) => ms < candleMs && candleMs % ms === 0 && ms % FINE_MS === 0);

const F = 6;   // t, o, h, l, c, v

export class FineCandles {
  /** @param {{ms?: number, windowMs?: number}} [o] */
  constructor({ ms = FINE_MS, windowMs = FINE_WINDOW_MS } = {}) {
    this.ms = ms;
    this.cap = Math.max(1, Math.ceil(windowMs / ms));
    /** @type {Map<string, {a: Float64Array, head: number, n: number}>} */
    this.rings = new Map();
  }

  /** Umsatz eintragen (Zeit ts, Kurs px, Stückzahl qty) */
  add(sym, ts, px, qty) {
    if (!(px > 0) || !Number.isFinite(ts)) return;
    const t = Math.floor(ts / this.ms) * this.ms;
    let r = this.rings.get(sym);
    if (!r) { r = { a: new Float64Array(this.cap * F), head: 0, n: 0 }; this.rings.set(sym, r); }
    const a = r.a;
    let prevC = px;
    if (r.n) {
      const j = ((r.head + r.n - 1) % this.cap) * F;
      // gleiche Kerze – oder die Uhr lief zurück (Vorlauf, Tests): in die letzte Kerze
      if (t <= a[j]) { a[j + 2] = Math.max(a[j + 2], px); a[j + 3] = Math.min(a[j + 3], px); a[j + 4] = px; a[j + 5] += qty; return; }
      prevC = a[j + 4];
    }
    let k;
    if (r.n < this.cap) { k = (r.head + r.n) % this.cap; r.n++; } else { k = r.head; r.head = (r.head + 1) % this.cap; }
    const j = k * F;
    // wie die Minutenkerzen: Eröffnung = voriger Schluss, Hoch/Tief schließen ihn ein
    a[j] = t; a[j + 1] = prevC; a[j + 2] = Math.max(px, prevC); a[j + 3] = Math.min(px, prevC); a[j + 4] = px; a[j + 5] = qty;
  }

  /** Kerze an Position i (0 = älteste) als Objekt */
  #at(r, i) {
    const j = ((r.head + i) % this.cap) * F, a = r.a;
    return { t: a[j], o: a[j + 1], h: a[j + 2], l: a[j + 3], c: a[j + 4], v: a[j + 5] };
  }

  /** Alle Kerzen ab Zeit since (aufsteigend) */
  list(sym, since = 0) {
    const r = this.rings.get(sym);
    if (!r) return [];
    const out = [];
    for (let i = 0; i < r.n; i++) { const c = this.#at(r, i); if (c.t >= since) out.push(c); }
    return out;
  }

  /** Neueste Kerze oder null */
  last(sym) {
    const r = this.rings.get(sym);
    return r?.n ? this.#at(r, r.n - 1) : null;
  }

  /** Verlauf verwerfen (Aktiensplit, Delisting) */
  clear(sym) { this.rings.delete(sym); }

  /**
   * Kompakt für den Client: {ms, t0, rows: [[k, o, h, l, c, v], …]} mit t = t0 + k × ms – spart die langen Zeitstempel.
   * @param {string} sym @param {number} [since]
   */
  packed(sym, since = 0) {
    const bars = this.list(sym, since);
    const t0 = bars[0]?.t ?? 0;
    return { ms: this.ms, t0, rows: bars.map((b) => [Math.round((b.t - t0) / this.ms), b.o, b.h, b.l, b.c, b.v]) };
  }

  /** Belegter Speicher in Bytes (für /metrics bzw. den Lasttest) */
  bytes() { let b = 0; for (const r of this.rings.values()) b += r.a.byteLength; return b; }
}
