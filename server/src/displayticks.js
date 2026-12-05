// Zwischenkurse NUR für die Anzeige (Kursfluss im Chart): Zwischen zwei echten Spieltakten bekommt, wer einen Wert im
// Chart offen hat, etwa alle 0,5 s einen Anzeige-Zwischenstand. Er bewegt sich zufällig und mean-reverting um den
// echten letzten Kurs und bleibt immer innerhalb von Geld und Brief (auf dem Kursraster).
//
// Klare Trennung: Dieses Modul liest nur (Orderbuch, letzter Kurs, Handelsstatus) und schreibt nichts in den
// Spielstand. Es hat einen eigenen Zufallsgenerator (verbraucht nichts vom Zufall des Spiels). Orders, Ausführungen,
// Stopps, Kursalarme, Hebelprodukte, Rangliste und die Kurshistorie (Kerzen, Tagesbalken) sehen nur echte Kurse.
// Der Client zeigt den Zwischenstand nur im Kurschart; Kopfzeile, Orderticket und Depot bleiben beim echten Kurs.
import { roundTick } from './orderbook.js';

/** Rückkehr zum echten Kurs je Schritt (Anteil der Abweichung) */
export const DISP_REVERT = 0.35;
/** Schrittweite des Rauschens als Anteil der Geld-Brief-Spanne */
export const DISP_SIGMA = 0.22;

/** kleiner, schneller Zufallsgenerator (mulberry32) – unabhängig vom Zufall des Spiels */
export function rng(seed = 0x9e3779b9) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class DisplayTicks {
  /** @param {{rnd?: () => number}} [o] */
  constructor({ rnd = rng((Date.now() ^ 0x5bd1e995) >>> 0) } = {}) {
    this.rnd = rnd;
    /** je Wert: {last (echter Kurs, zu dem der Stand gehört), x (Abweichung)} */
    this.st = new Map();
  }

  #gauss() {
    let u = 0, v = 0;
    while (u === 0) u = this.rnd();
    while (v === 0) v = this.rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  /**
   * Nächster Anzeige-Zwischenstand eines Werts oder null (kein fortlaufender Handel, kein beidseitiges Orderbuch).
   * @param {{symbol: string, last: number, book: {bestBid(): number|null, bestAsk(): number|null}}} s
   * @param {string} status Handelsstatus (exchange.status)
   */
  next(s, status) {
    if (status !== 'continuous') { this.st.delete(s.symbol); return null; }
    const bid = s.book.bestBid(), ask = s.book.bestAsk();
    if (!(bid > 0) || !(ask > bid) || !(s.last > 0)) return null;
    let st = this.st.get(s.symbol);
    if (!st || st.last !== s.last) { st = { last: s.last, x: 0 }; this.st.set(s.symbol, st); }   // neuer echter Kurs: dort weiter
    const spread = ask - bid;
    const anchor = Math.min(ask, Math.max(bid, s.last));
    st.x = st.x * (1 - DISP_REVERT) + this.#gauss() * spread * DISP_SIGMA;
    // nie außerhalb von Geld/Brief: zuerst begrenzen, dann aufs Raster (Geld und Brief liegen selbst auf dem Raster)
    const p = roundTick(Math.min(ask, Math.max(bid, anchor + st.x)));
    return Math.min(ask, Math.max(bid, p));
  }

  /** Werte vergessen, die niemand mehr ansieht */
  keep(symbols) { for (const k of this.st.keys()) if (!symbols.has(k)) this.st.delete(k); }
}
