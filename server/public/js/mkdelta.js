// Delta-Takt (Team Netz): Änderungen der Marktdaten anwenden. Der Server (src/netdelta.js) schickt nach einem
// Schlüsselbild („market“ mit seq) nur noch, was sich seit dem vorigen Takt geändert hat („mkd“). Diese Datei hat
// keine Abhängigkeit vom Browser – der Server-Test prüft damit, dass Schlüsselbild + Deltas exakt die volle Liste ergeben.
//
// Format eines Patches P für einen Behälter (Objekt oder Liste):
//   P[k]    = neuer Wert (ersetzt)          P.$p[k] = Patch für den Unterbehälter k
//   P.$x    = entfernte Schlüssel (Objekt)  P.$n    = neue Länge (Liste)
//   P.$u    = vorne eingefügte Einträge (Liste, z. B. neue Umsätze), danach ggf. $n (hinten abgeschnitten)
// In Objekten stehen häufige Feldnamen als Nummer (Index in MK_KEYS), z. B. "0" statt "last" – das halbiert die Deltas.
// Objekte, deren eigene Schlüssel mit einer Ziffer oder $ beginnen, ersetzt der Server immer ganz (keine Verwechslung).

/** Version des Delta-Protokolls (beim Verbindungsaufbau ausgehandelt). Bei jeder Änderung von MK_KEYS erhöhen! */
export const MK_PROTO = 2;

/** Kurzschlüssel: nur anhängen und dann MK_PROTO erhöhen (ältere Clients bekommen sonst die volle Liste) */
export const MK_KEYS = ['last', 'change', 'volume', 'turnover', 'divYield', 'mcap', 'bid', 'ask', 'vol', 'pe', 'high', 'low',
  'premium', 'nav', 'yield', 'duration', 'value', 'spark', 'status', 'volaEndsAt', 'indicative', 'eve', 'open', 'prevClose',
  'close', 'borrowRate', 'htb', 'earningsIn', 'exDivIn', 'corp', 'rating', 'serverTime', 'sentiment', 'endsAt', 'phase', 'label'];
const keyOf = (k) => (k.charCodeAt(0) <= 57 && k.charCodeAt(0) >= 48 ? MK_KEYS[+k] ?? k : k);

/**
 * Patch auf einen Zustand anwenden – liefert einen neuen Zustand, der alte bleibt unverändert
 * (unveränderte Teilobjekte werden geteilt).
 * @param {any} a @param {any} p
 */
export function applyPatch(a, p) {
  if (!p || typeof p !== 'object' || !a || typeof a !== 'object') return a;
  const arr = Array.isArray(a);
  const out = arr ? (Array.isArray(p.$u) ? p.$u.concat(a) : a.slice()) : { ...a };
  if (arr && typeof p.$n === 'number') out.length = p.$n;
  const key = arr ? (k) => k : keyOf;
  for (const k of Object.keys(p)) if (k[0] !== '$') out[key(k)] = p[k];
  if (p.$p) for (const k of Object.keys(p.$p)) { const kk = key(k); out[kk] = applyPatch(out[kk], p.$p[k]); }
  if (!arr && Array.isArray(p.$x)) for (const k of p.$x) delete out[k];
  return out;
}

/**
 * Empfangsseite des Delta-Takts: hält den letzten vollständigen Marktzustand und die Sequenznummer.
 * key(m) bei einem Schlüsselbild, delta(m) bei einer Änderung; liefert den neuen vollständigen Zustand oder null,
 * wenn ein Takt fehlt (dann ein Schlüsselbild anfordern).
 */
export class MarketSync {
  /** @param {string} [field] Feld der Nutzdaten im Schlüsselbild (Markt: „market“; ohne: die Nachricht ohne type/symbol/seq) */
  constructor(field = 'market') { this.field = field; this.state = null; this.seq = null; this.symbol = null; }
  /** @param {any} m */
  key(m) {
    if (this.field) this.state = m[this.field];
    else { const { type: _t, symbol: _s, seq: _q, ...rest } = m; this.state = rest; }
    this.symbol = m.symbol ?? null;
    this.seq = typeof m.seq === 'number' ? m.seq : null;
    return this.state;
  }
  /** @param {{seq: number, d: any}} m */
  delta(m) {
    if (this.state === null || this.seq === null || m.seq !== this.seq + 1 || (m.symbol ?? null) !== this.symbol) { this.seq = null; return null; }
    this.state = applyPatch(this.state, m.d);
    this.seq = m.seq;
    return this.state;
  }
  reset() { this.state = null; this.seq = null; }
}
