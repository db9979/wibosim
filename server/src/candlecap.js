// Wie viele Minutenkerzen je Wert im Speicher (s.candles) und in der Datenbank (Tabelle candles) bleiben.
//
// Genug für den ganzen Handelstag samt Abendhandel und Wochenendhandel (Fr 9:00 bis So 18:00 sind höchstens rund 1.750
// Minuten mit Abschlüssen) und für die letzten 24 Stunden der Werte, die rund um die Uhr handeln (WiboCoin: 1.440
// Minuten). Früher waren es 500 im Speicher und 300 in der Datenbank: Nach einem Neustart am Nachmittag fehlte im
// Tageschart der Vormittag, und „24 Stunden“ WiboCoin zeigten höchstens 8 Stunden.
// Die Zahl folgt der Kerzenlänge (candleMs), mit festen Grenzen: Im Turbo (10-Sekunden-Kerzen) wären 30 Stunden sonst
// über 10.000 Kerzen je Wert.

const HOUR = 3_600_000;
/** Zeitraum, den die Kerzen abdecken sollen */
export const CANDLE_SPAN_MS = 30 * HOUR;
export const CANDLE_MIN = 500;
export const CANDLE_MAX = 2000;

/** Höchstzahl Kerzen je Wert (Speicher und Datenbank) für eine Kerzenlänge in ms – 1.800 bei Minutenkerzen */
export function candleCap(candleMs) {
  const ms = Number(candleMs) > 0 ? Number(candleMs) : 60_000;
  return Math.min(CANDLE_MAX, Math.max(CANDLE_MIN, Math.ceil(CANDLE_SPAN_MS / ms)));
}

/** höchstens so viele Kerzen gehen beim Abonnieren eines Werts an den Browser (Tageschart samt Abendhandel bzw. 24 h) */
export const CLIENT_CANDLES = 1500;

/**
 * Kerzen für den Browser (subscribe, candles): wie früher mindestens die letzten 500, dazu alles seit der Eröffnung
 * der gezeigten Sitzung bzw. seit dem Schluss davor (außerbörslicher Bereich im Tageschart; Krypto: die letzten 24
 * Stunden) – höchstens CLIENT_CANDLES. So bleibt die Antwort begrenzt, auch wenn der Speicher mehr hält.
 */
export function clientCandles(g, s) {
  const cs = s?.candles ?? [];
  if (cs.length <= CANDLE_MIN) return cs;
  const ms = Number(g?.cfg?.candleMs) || 60_000;
  const m = g?.market ?? {};
  const since = s.allDay ? (cs.at(-1)?.t ?? 0) - 24 * HOUR : Math.min(m.openedAt || Infinity, m.lastCloseAt || Infinity) - ms;
  let i = cs.length - CANDLE_MIN;
  while (i > 0 && cs[i - 1].t >= since) i--;
  return cs.slice(Math.max(i, cs.length - CLIENT_CANDLES));
}
