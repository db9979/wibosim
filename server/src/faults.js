// Fehler im laufenden Betrieb, die das Spiel nicht anhalten: gescheiterte Nebenmodule im Takt, nicht endliche Zahlen
// (NaN, Infinity) vor dem Setzen von Kursen oder Geld, ausgesonderte Buchungen. Alles landet im Server-Protokoll und zählt
// als Taktfehler (/metrics, Betriebs-Alarm in sysalerts.js); dieselbe Meldung höchstens einmal je Minute.
const REPEAT_MS = 60_000;
const KEEP = 200;

export class Faults {
  constructor() {
    this.count = 0;                 // seit dem letzten take()
    /** @type {Map<string, {ts: number, n: number, sum: number}>} */ this.seen = new Map();
  }

  /** Fehler melden: key bestimmt, was als „dieselbe Meldung“ gilt */
  report(key, text) {
    this.count++;
    const now = Date.now(), s = this.seen.get(key);
    if (s && now - s.ts < REPEAT_MS && now >= s.ts) { s.n++; s.sum++; return; }
    console.error(`[${key}] ${text}${s?.n ? ` (zuvor ${s.n} weitere gleiche Meldungen)` : ''}`);
    this.seen.delete(key); this.seen.set(key, { ts: now, n: 0, sum: (s?.sum ?? 0) + 1 });
    if (this.seen.size > KEEP) this.seen.delete(this.seen.keys().next().value);
  }

  /** Nebenmodul im Takt: Ein Fehler darin hält weder Handel noch Speichern noch die übrigen Module auf */
  run(key, fn) {
    try { return fn(); } catch (e) { this.report(key, e?.stack?.split('\n').slice(0, 3).join(' | ') ?? String(e)); return undefined; }
  }

  /** Übersicht für den Diagnose-Export: Meldung → Anzahl seit dem Start */
  view() { return Object.fromEntries([...this.seen].map(([k, s]) => [k, s.sum])); }

  /** Anzahl seit dem letzten Abruf (server/tick.js zählt sie zu den Taktfehlern) */
  take() { const n = this.count; this.count = 0; return n; }
}

/** v, wenn endlich, sonst der Ersatzwert */
export const finiteOr = (v, alt) => (Number.isFinite(v) ? v : alt);

const NUM = ['ts', 'season', 'qty', 'price', 'fee', 'realized'], TXT = ['owner', 'account', 'symbol', 'side'];
/** Was an einer Buchung fehlt oder keine Zahl ist (null = in Ordnung) – solche Zeilen lehnt die Datenbank ab */
export function fillFault(f) {
  for (const k of NUM) if (!Number.isFinite(f?.[k])) return `${k} = ${f?.[k]}`;
  for (const k of TXT) if (typeof f[k] !== 'string' || !f[k]) return `${k} = ${f[k]}`;
  return null;
}
