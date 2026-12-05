// Kursraster (Tick-Größe) nach Preis – eine Tabelle für Server (Orderbuch, Matching, Market Maker, Rivalen, Stopps)
// und Client (Orderticket, Anzeige). Angelehnt an die Preisstufen echter Börsen, aber mit eigenen, einfachen Werten:
// günstige Aktien bewegen sich in feineren Schritten, damit ein Cent nicht gleich ein Viertelprozent ist.
// Die Grenzen (10 €, 50 €) liegen auf allen Rastern; jedes alte Cent-Limit liegt auch auf dem neuen Raster
// (das Raster wird nirgends gröber als 0,01 €) – gespeicherte Orders und Kurse bleiben gültig.
// Hebelprodukte (derivatives.js) haben ihr eigenes Raster von 0,001 €.

/** [Preis bis unter, Schrittweite, Nachkommastellen] – aufsteigend */
export const TICK_TABLE = [
  [10, 0.001, 3],
  [50, 0.005, 3],
  [Infinity, 0.01, 2],
];
/** kleinste Schrittweite (= kleinster erlaubter Kurs) */
export const MIN_TICK = TICK_TABLE[0][1];

const row = (p) => { for (const r of TICK_TABLE) if (p < r[0]) return r; return TICK_TABLE[TICK_TABLE.length - 1]; };

/** Schrittweite für einen Kurs */
export const tickOf = (p) => row(Math.abs(Number(p)) || 0)[1];
/** Nachkommastellen für einen Kurs (passend zur Schrittweite) */
export const tickDec = (p) => row(Math.abs(Number(p)) || 0)[2];

const fix = (x, d) => Number(x.toFixed(d));

/** Auf das nächste Rasterpreis runden (an den Grenzen landet man genau auf 10 bzw. 50, die auf beiden Rastern liegen) */
export function roundTick(p) {
  const x = Number(p);
  if (!Number.isFinite(x)) return x;
  const [, t, d] = row(Math.abs(x));
  return fix(Math.round(x / t) * t, d);
}

/** Abrunden bzw. Aufrunden aufs Raster (z. B. erlaubte Limit-Spanne nach innen) */
export function floorTick(p) {
  const x = Number(p);
  const [, t, d] = row(Math.abs(x));
  return fix(Math.floor(x / t + 1e-7) * t, d);
}
export function ceilTick(p) {
  const x = Number(p);
  const [, t, d] = row(Math.abs(x));
  return fix(Math.ceil(x / t - 1e-7) * t, d);
}

/** Liegt der Kurs auf dem Raster? (Gleitkomma-Reste zählen nicht) */
export function onTick(p) {
  const x = Number(p);
  if (!Number.isFinite(x) || x <= 0) return false;
  const t = tickOf(x), q = x / t;
  return Math.abs(q - Math.round(q)) < 1e-6;
}

/** Nächster Rasterpreis darüber (dir = 1) bzw. darunter (dir = −1) */
export function stepTick(p, dir = 1) {
  const r = roundTick(p);
  if (dir > 0) return roundTick(r + tickOf(r));
  const down = roundTick(r - tickOf(r - 1e-9));
  return Math.max(MIN_TICK, down);
}

/** Schrittweite als Text, z. B. „0,005 €“ */
export function tickText(p) {
  const t = tickOf(p);
  return `${String(t).replace('.', ',')} €`;
}

/** Preisstufe als Text, z. B. „Kurse von 10 bis unter 50 €“ */
export function tickBandText(p) {
  const x = Math.abs(Number(p)) || 0;
  let lo = 0;
  for (const [hi] of TICK_TABLE) {
    if (x < hi) return hi === Infinity ? `Kurse ab ${lo} €` : lo ? `Kurse von ${lo} bis unter ${hi} €` : `Kurse unter ${hi} €`;
    lo = hi;
  }
  return '';
}

/** Fehlermeldung für ein Limit außerhalb des Rasters (Server und Client gleich) */
export const tickError = (p, what = 'Limit') => `${what} passt nicht zum Kursraster: Schrittweite ${tickText(p)} (${tickBandText(p)})`;

/** Kurs mit passenden Nachkommastellen als Zeichenkette mit Komma (für Eingabefelder) */
export const tickInput = (p) => roundTick(p).toFixed(tickDec(roundTick(p))).replace('.', ',');
