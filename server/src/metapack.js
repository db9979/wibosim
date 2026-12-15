// Kompakte Form des Meta-Stands in der Datenbank (docs/BETRIEB.md, „Dauerlauf: Marktprüfungen und Größe des Meta-Stands“).
// Listen gleichartiger Objekte (Umsätze, Chronik, Hebelprodukte, Battles, Pressemitteilungen …) stehen spaltenweise: die
// Schlüssel einmal je Liste, je Eintrag nur die Werte. Verlustfrei – nach dem Entpacken steht derselbe JSON-Text da, mit
// derselben Reihenfolge der Schlüssel. Nichts wird gekürzt oder gerundet; der Meta-Stand einer Saison schrumpft so um rund
// ein Fünftel. Ältere Spielstände (ungepackt) lädt unpackRows unverändert.
//
// Form: { "$k$": [[Schlüssel …], …], "$r$": [[Werte …], …], "$t$": [Schlüssel …] } – bei einer einzigen Schlüsselfolge ohne,
// sonst mit führendem Index der Schlüsselfolge je Zeile. "$t$" (nur wenn vorhanden): Schlüssel, deren Werte in allen Einträgen
// Zeitstempel in Millisekunden sind; sie stehen ab dem zweiten Vorkommen als Abstand zum vorigen.

const K = '$k$', R = '$r$', T = '$t$';
/** ab so vielen Einträgen lohnt sich die Spaltenform */
export const PACK_MIN = 4;
const plain = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && typeof x.toJSON !== 'function';

/** Liste gleichartiger Objekte → Spaltenform (nur diese Ebene), sonst null */
function columns(v) {
  if (v.length < PACK_MIN || !v.every(plain)) return null;
  const sigs = [], idx = new Map(), rows = new Array(v.length);
  for (let n = 0; n < v.length; n++) {
    const o = v[n], keys = [];
    for (const k in o) if (Object.hasOwn(o, k) && o[k] !== undefined) keys.push(k);
    const sig = keys.join('\u0001');
    let i = idx.get(sig);
    if (i === undefined) {
      i = sigs.length;
      if (i > 1 + v.length / 4) return null;   // zu verschieden: lohnt nicht
      idx.set(sig, i); sigs.push(keys);
    }
    const row = new Array(keys.length + 1);
    row[0] = i;
    for (let j = 0; j < keys.length; j++) row[j + 1] = o[keys[j]];
    rows[n] = row;
  }
  // Zeitstempel (ganze Millisekunden): je Schlüssel als Abstand zum vorigen Eintrag – 1767596413000 wird zu 10000
  const ts = [];
  for (let i = 0; i < sigs.length; i++) {
    for (const k of sigs[i]) {
      if (ts.includes(k)) continue;
      let ok = true;
      for (const o of v) { const x = o[k]; if (x !== undefined && !isStamp(x)) { ok = false; break; } }
      if (ok) ts.push(k);
    }
  }
  if (ts.length) {
    const prev = new Map();
    for (let n = 0; n < rows.length; n++) {
      const row = rows[n], ks = sigs[row[0]];
      for (let j = 0; j < ks.length; j++) {
        if (!ts.includes(ks[j])) continue;
        const x = row[j + 1], p = prev.get(ks[j]);
        prev.set(ks[j], x);
        if (p !== undefined) row[j + 1] = x - p;
      }
    }
  }
  if (sigs.length === 1) for (let n = 0; n < rows.length; n++) rows[n].shift();
  return ts.length ? { [K]: sigs, [R]: rows, [T]: ts } : { [K]: sigs, [R]: rows };
}
/** Zeitstempel in Millisekunden (2001 bis 2286) */
const isStamp = (x) => Number.isSafeInteger(x) && x >= 1e12 && x < 1e13;

// als Replacer von JSON.stringify: verschachtelte Listen werden beim Schreiben der Zeilen ebenso gepackt
const replacer = (_k, v) => (Array.isArray(v) ? columns(v) ?? v : v);

/** Text, wie ein Meta-Eintrag gespeichert wird (Listen gleichartiger Objekte spaltenweise, rekursiv) */
export const packedJson = (v) => JSON.stringify(v, replacer);

/** Wert in Spaltenform (für Prüfungen; gespeichert wird packedJson) */
export const packRows = (v) => JSON.parse(packedJson(v));

/** Gegenstück zu packRows (nach JSON.parse); ungepackte Werte bleiben, wie sie sind (wird an Ort und Stelle umgebaut) */
export function unpackRows(v) {
  if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) v[i] = unpackRows(v[i]); return v; }
  if (v === null || typeof v !== 'object') return v;
  const keys = Object.keys(v);
  if ((keys.length === 2 || (keys.length === 3 && Array.isArray(v[T]))) && Array.isArray(v[K]) && Array.isArray(v[R])) {
    const sigs = v[K], one = sigs.length === 1, ts = new Set(v[T] ?? []), prev = new Map();
    return v[R].map((row) => {
      const ks = one ? sigs[0] : sigs[row[0]], off = one ? 0 : 1, o = {};
      for (let i = 0; i < ks.length; i++) {
        let x = row[i + off];
        if (ts.has(ks[i])) { const p = prev.get(ks[i]); if (p !== undefined) x += p; prev.set(ks[i], x); }
        o[ks[i]] = unpackRows(x);
      }
      return o;
    });
  }
  for (const k of keys) v[k] = unpackRows(v[k]);
  return v;
}
