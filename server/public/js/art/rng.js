// Zufall mit Startwert für die Illustrationen: gleicher Startwert, gleiches Bild – auf jedem Gerät.
// Hash aus einer Zeichenkette (cyrb53-artig, 32 Bit), Generator sfc32 (schnell, gute Verteilung).

/** 32-Bit-Hash einer Zeichenkette (oder Zahl) */
export function hash(s) {
  const str = String(s ?? '');
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

/**
 * Zufallsgenerator mit Startwert (Zeichenkette oder Zahl).
 * r() → [0, 1); r.int(a, b) ganzzahlig inkl. b; r.range(a, b); r.pick(liste); r.chance(p); r.fork(name) unabhängiger Zweig.
 */
export function rng(seed) {
  const h = hash(seed);
  let a = h, b = hash(`${seed}|b`), c = hash(`${seed}|c`), d = 1;
  const next = () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (a + b | 0) + d | 0;
    d = d + 1 | 0;
    a = b ^ (b >>> 9);
    b = c + (c << 3) | 0;
    c = (c << 21) | (c >>> 11);
    c = c + t | 0;
    return (t >>> 0) / 4294967296;
  };
  for (let i = 0; i < 12; i++) next();
  const r = () => next();
  r.seed = String(seed);
  r.range = (lo, hi) => lo + (hi - lo) * next();
  r.int = (lo, hi) => lo + Math.floor((hi - lo + 1) * next());
  r.pick = (list) => list[Math.floor(next() * list.length)];
  r.chance = (p) => next() < p;
  r.sign = () => (next() < 0.5 ? -1 : 1);
  /** gewichtete Auswahl: [[wert, gewicht], …] */
  r.weighted = (pairs) => {
    let tot = 0;
    for (const [, w] of pairs) tot += w;
    let x = next() * tot;
    for (const [v, w] of pairs) { x -= w; if (x < 0) return v; }
    return pairs[pairs.length - 1][0];
  };
  r.shuffle = (list) => { const o = [...list]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  r.fork = (name) => rng(`${seed}/${name}`);
  return r;
}
