// Kennzahlen für die Handelsansichten Liste, Terminal und Heatmap (Aktion „mstats“, nur lesend, ohne Anmeldung).
// Je Wert: Bezugskurse für „Woche“, „Monat“ und „Saison“ (die Veränderung rechnet der Client mit dem laufenden Kurs),
// der RSI über 14 Tagesschlüsse und ein verdichteter Tagesverlauf als Mini-Kurve. Bewusst eine Abfrage statt neuer
// Felder im Markt-Takt: Wer die Ansichten nicht nutzt, lädt nichts davon; am Handy kommt höchstens einmal je Minute
// eine kleine Antwort (Kurve als ganze Zahlen in Basispunkten zum Vortagesschluss).
// Was nur von gespeicherten Tagesbalken abhängt, wird je Handelstag einmal gerechnet; die Kurve höchstens alle 5 s.
import { WEEK_DAYS, rangeDays } from './chartrange.js';
import { rsiOf as oscRsi } from '../public/js/chartosc.js';

export const SPARK_PTS = 24;
export const RSI_N = 14;
/** Vorlauf des RSI in Tagesschlüssen (wie der Vorlauf im Kurschart, chartrange.js: bis zu 150 Kerzen) */
export const RSI_WARM = 150;

const r4 = (x) => (Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : null);

/**
 * RSI nach Wilder (geglättete Mittel) – dieselbe Rechnung wie im Kurschart (public/js/chartosc.js), 0–100; null bei zu
 * wenig Daten. Wilder glättet über den ganzen Vorlauf: RSI_WARM Schlüsse, danach ändert mehr Vorgeschichte nichts mehr.
 * @param {number[]} closes aufsteigend nach Zeit
 */
export function rsiOf(closes, n = RSI_N) {
  const v = oscRsi((closes ?? []).filter((x) => Number.isFinite(x) && x > 0).map((c) => ({ c })), n).at(-1);
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
}

/**
 * Bezugskurs zu einem Stichtag: Schluss des letzten Tagesbalkens bis einschließlich Tag `day`, sonst (Spiel jünger
 * als der Zeitraum) Eröffnung des ersten vorhandenen Balkens.
 * @param {{day: number, o: number, c: number}[]} bars aufsteigend
 */
export function baseAt(bars, day) {
  let r = null;
  for (const b of bars) { if (b.day <= day) r = b; else break; }
  if (r) return r.c;
  return bars.length ? bars[0].o : null;
}

/**
 * Tagesverlauf verdichten: n Stützpunkte (jeweils letzter Schluss im Zeitabschnitt) als Basispunkte zu `base`.
 * @param {{t: number, c: number}[]} candles aufsteigend @param {number} base Vortagesschluss
 */
export function sparkPoints(candles, base, n = SPARK_PTS) {
  const cs = (candles ?? []).filter((x) => Number.isFinite(x?.c) && x.c > 0);
  if (!cs.length || !(base > 0)) return [];
  const t0 = cs[0].t, t1 = cs[cs.length - 1].t;
  const span = Math.max(1, t1 - t0);
  const out = new Array(n).fill(null);
  for (const x of cs) out[Math.min(n - 1, Math.floor(((x.t - t0) / span) * n))] = x.c;
  // Lücken mit dem vorigen Wert füllen (vorne mit dem ersten)
  let last = cs[0].c;
  const bp = (v) => Math.round((v / base - 1) * 1e4);
  return out.map((v) => { if (v !== null) last = v; return bp(last); });
}

/** Erster Handelstag der laufenden Saison (aus den gespeicherten Tageszeiten) oder null */
function seasonDay(g) {
  const at = g.season?.startedAt;
  if (!at) return null;
  let rows = [];
  try { rows = g.store?.dayTimes?.() ?? []; } catch { rows = []; }
  let d = null;
  for (const r of rows) if (r.ts >= at && (d === null || r.day < d)) d = r.day;
  return d ?? g.day;   // Saison erst im laufenden Handelstag begonnen
}

/** Teil, der nur von den Tagesbalken abhängt: je Handelstag (und Saison) einmal */
function daily(g) {
  const key = `${g.day}|${g.season?.n ?? 0}|${g.listed().length}`;
  if (g._mstatsDay?.key === key) return g._mstatsDay;
  const M = rangeDays('1M', g.cfg ?? { daysPerYear: 240 });
  const sd = seasonDay(g);
  const dW = g.day - WEEK_DAYS, dM = g.day - M, dS = sd === null ? null : sd - 1;
  const need = Math.min(400, Math.max(M, RSI_WARM, sd === null ? 0 : g.day - sd + 1) + 3);
  const rows = {};
  let first = null;
  for (const s of g.listed()) {
    let bars = [];
    try { bars = g.store.dailyBars(s.symbol, need); } catch { bars = []; }
    bars = bars.filter((b) => b.day < g.day && Number.isFinite(b.c) && b.c > 0);   // laufender Tag kommt aus dem Kurs
    if (bars.length && (first === null || bars[0].day < first)) first = bars[0].day;
    rows[s.symbol] = { w: r4(baseAt(bars, dW)), m: r4(baseAt(bars, dM)), s: dS === null ? null : r4(baseAt(bars, dS)), closes: bars.slice(-RSI_WARM).map((b) => b.c), since: bars.length ? bars[bars.length - 1].ts ?? 0 : 0 };
  }
  // ab welchem Handelstag die Veränderung zählt (junges Spiel: erster vorhandener Tag)
  const from = (d) => (d === null ? null : first === null ? null : Math.max(d, first));
  g._mstatsDay = { key, rows, from: { w: from(dW), m: from(dM), s: dS === null ? null : from(dS) } };
  return g._mstatsDay;
}

/**
 * Antwort der Aktion „mstats“.
 * @param {any} g Spiel
 * @returns {{day: number, from: {w: number|null, m: number|null, s: number|null}, rows: Record<string, [number|null, number|null, number|null, number|null]>, sp: Record<string, number[]>}}
 */
export function marketStats(g) {
  const now = g.clock?.now?.() ?? Date.now();
  const slot = Math.floor(now / 5000);
  if (g._mstats && g._mstats.slot === slot && g._mstats.day === g.day) return g._mstats.out;
  const d = daily(g);
  const rows = {}, sp = {};
  for (const s of g.listed()) {
    const x = d.rows[s.symbol];
    const live = Number.isFinite(s.last) && s.last > 0 ? s.last : null;
    const rsi = x ? rsiOf(live ? [...x.closes, live] : x.closes) : null;
    rows[s.symbol] = [x?.w ?? null, x?.m ?? null, x?.s ?? null, rsi];
    const base = s.prevClose > 0 ? s.prevClose : null;
    // nur der laufende Handelstag wie im Tageschart (chartrange.js): Kerzen ab dem Zeitpunkt des letzten Tagesbalkens
    const since = x?.since ?? 0;
    const cs = s.candles ?? [];
    const today = cs.length > 900 ? cs.slice(-900) : cs;
    const pts = sparkPoints(since ? today.filter((c) => c.t >= since) : today, base);
    if (pts.length) sp[s.symbol] = pts;
  }
  const out = { day: g.day, from: d.from, rows, sp };
  g._mstats = { slot, day: g.day, out };
  return out;
}
