// Kursverlauf für einen Zeitraum (1T · 1W · 1M · 1Q · 1J · Max).
// Tagesbalken kommen dauerhaft aus SQLite (daily_bars), Minutenkerzen aus dem Speicher (s.candles, max. candlecap.js).
// Werden es mehr als MAX_BARS Balken, fassen wir serverseitig zu Wochen-, Monats-, Quartals- oder Jahreskerzen zusammen.

export const RANGES = ['1T', '1W', '1M', '1Q', '1J', 'Max'];
export const MAX_BARS = 150;
export const WEEK_DAYS = 5;
/** Vorlauf für die Unterfenster (RSI, MACD …): so viele Kerzen vor dem Zeitraum liefert buildRange mit warm: true */
export const WARM_BARS = 150;

/** Handelstage je Zeitraum (null = alles, 0 = heute als Minutenkerzen) */
export function rangeDays(range, cfg) {
  switch (range) {
    case '1T': return 0;
    case '1W': return WEEK_DAYS;
    case '1M': return Math.max(5, Math.round(cfg.daysPerYear / 12));
    case '1Q': return Math.max(1, Math.round(cfg.quarterDays));
    case '1J': return Math.max(1, Math.round(cfg.daysPerYear));
    case 'Max': return null;
    default: throw new Error('Unbekannter Zeitraum');
  }
}

/** Aggregationsstufen in Handelstagen je Balken – die erste, die ≤ MAX_BARS Balken ergibt, gewinnt */
export function levels(cfg) {
  const month = Math.max(5, Math.round(cfg.daysPerYear / 12));
  return [
    { level: 'day', days: 1 },
    { level: 'week', days: WEEK_DAYS },
    { level: 'month', days: month },
    { level: 'quarter', days: Math.max(month, Math.round(cfg.quarterDays)) },
    { level: 'year', days: Math.max(month, Math.round(cfg.daysPerYear)) },
  ];
}

/**
 * Tagesbalken zu Blöcken von `days` Handelstagen zusammenfassen. Die Blockgrenzen hängen nur an der
 * Tagesnummer (Tag 1–5, 6–10 …), damit ein laufender Block beim Fortschreiben stabil bleibt.
 * @param {{day:number, ts:number, o:number, h:number, l:number, c:number, v:number, live?: boolean}[]} bars aufsteigend
 */
export function aggregate(bars, days) {
  if (days <= 1) return bars.map((b) => ({ ...b }));
  const out = [];
  for (const b of bars) {
    const k = Math.floor((b.day - 1) / days);
    const cur = out[out.length - 1];
    if (cur && cur.k === k) {
      cur.h = Math.max(cur.h, b.h); cur.l = Math.min(cur.l, b.l); cur.c = b.c; cur.v += b.v ?? 0;
      cur.dayTo = b.day; cur.tsTo = b.ts; cur.n++;
      if (b.live) { cur.live = true; cur.vPrev = cur.v - (b.v ?? 0); }
    } else {
      out.push({ k, day: b.day, dayTo: b.day, ts: b.ts, tsTo: b.ts, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v ?? 0, n: 1, ...(b.live ? { live: true, vPrev: 0 } : {}) });
    }
  }
  return out.map(({ k, ...b }) => b);
}

/**
 * Zusätzliche Handelstage vor dem Zeitraum, die für den Vorlauf geladen werden müssen (n = Handelstage des Zeitraums).
 * 1T und Max: 0 (Minutenkerzen aus dem Speicher bzw. ohnehin alles).
 */
export function warmDays(n, cfg) {
  if (!n) return 0;
  const ls = levels(cfg);
  const l = ls.find((x) => n / x.days + 1 <= MAX_BARS) ?? ls[ls.length - 1];
  return (WARM_BARS + 2) * l.days;
}

/** Stufe so wählen, dass höchstens MAX_BARS Balken entstehen */
export function pickLevel(bars, cfg, max = MAX_BARS) {
  const ls = levels(cfg);
  for (const l of ls) {
    const agg = aggregate(bars, l.days);
    if (agg.length <= max) return { ...l, bars: agg };
  }
  const l = ls[ls.length - 1];
  return { ...l, bars: aggregate(bars, l.days).slice(-max) };
}

/** Minutenkerzen in feste Zeitraster von ms bündeln (Blockbeginn t, letzte Kerze te) */
function bucketCandles(candles, ms) {
  const out = [];
  for (const c of candles) {
    const t = Math.floor(c.t / ms) * ms;
    const cur = out[out.length - 1];
    if (cur && cur.t === t) { cur.h = Math.max(cur.h, c.h); cur.l = Math.min(cur.l, c.l); cur.c = c.c; cur.v += c.v ?? 0; cur.te = c.t; }
    else out.push({ t, te: c.t, o: c.o, h: c.h, l: c.l, c: c.c, v: c.v ?? 0 });
  }
  return out;
}

/** Minutenkerzen zu Blöcken zusammenfassen (feste Zeitraster, höchstens `max` Balken) */
export function aggregateCandles(candles, candleMs, max = MAX_BARS) {
  if (!candles.length) return { bars: [], mins: 0 };
  let k = 1;
  const steps = [1, 2, 3, 5, 6, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
  const fit = (n) => {
    let cnt = 0, last = null;
    for (const c of candles) { const b = Math.floor(c.t / (n * candleMs)); if (b !== last) { cnt++; last = b; } }
    return cnt;
  };
  for (const n of steps) { k = n; if (fit(n) <= max) break; }
  return { bars: bucketCandles(candles, k * candleMs).slice(-max), mins: k };
}

/**
 * Verlauf für einen Zeitraum berechnen.
 * @param {{range: string, cfg: any, day: number, phase: string, stock: any, stored: any[], now?: number, warm?: boolean}} a
 *   stored: alle gespeicherten Tagesbalken des Symbols ab (mindestens) dem Tag vor dem Zeitraum, aufsteigend (für warm
 *   ab warmDays() Tagen vor dem Zeitraum). warm: zusätzlich bis zu WARM_BARS Kerzen derselben Stufe vor dem Zeitraum
 *   (Vorlauf, damit RSI, MACD usw. auch in kurzen Ansichten eingeschwungen sind; gezeigt werden sie nicht).
 */
export function buildRange({ range, cfg, day, phase, stock: s, stored, now = Date.now(), warm = false }) {
  const n = rangeDays(range, cfg);
  const prevBar = (d) => { let r = null; for (const b of stored) if (b.day < d) r = b; return r; };
  const head = { range, days: n, day, dated: cfg.timeMode !== 'turbo', candleMs: cfg.candleMs };

  // ---- 1T: Minutenkerzen des aktuellen Handelstags (seit dem letzten Schluss vor heute)
  if (n === 0) {
    const pb = prevBar(day);
    const since = pb ? pb.ts : 0;
    const bars = (s.candles ?? []).filter((c) => c.t >= since);
    return { ...head, level: 'minute', unit: 1, since, from: day, to: day, wantFrom: day, partial: false, base: s.prevClose ?? pb?.c ?? bars[0]?.o ?? null, bars };
  }

  // laufender Handelstag als fortschreibbarer Balken (wird beim Schluss gespeichert)
  const live = (phase === 'continuous' || phase === 'closing') && !stored.some((b) => b.day === day) && Number.isFinite(s.last)
    ? { day, ts: now, o: s.open ?? s.last, h: Math.max(s.high ?? s.last, s.last), l: Math.min(s.low ?? s.last, s.last), c: s.last, v: s.volume ?? 0, live: true }
    : null;
  const all = live ? [...stored, live] : stored;
  const lastDay = all.length ? all[all.length - 1].day : day;
  const wantFrom = n === null ? (all[0]?.day ?? day) : lastDay - n + 1;   // kann vor Tag 1 liegen (Spiel jünger als der Zeitraum)
  const inRange = all.filter((b) => b.day >= wantFrom);
  const from = inRange[0]?.day ?? null;
  const before = from !== null ? prevBar(from) : null;
  const base = before?.c ?? inRange[0]?.o ?? null;
  const partial = n !== null && from !== null && from > wantFrom;

  // ---- 1W mit Minutenkerzen, wenn die Intraday-Historie den ganzen Zeitraum abdeckt (Turbo-Modus)
  if (range === '1W' && before && s.candles?.length && s.candles[0].t <= before.ts) {
    const cs = s.candles.filter((c) => c.t >= before.ts);
    if (cs.length) {
      const { bars, mins } = aggregateCandles(cs, cfg.candleMs);
      // Handelstag je Kerze zuordnen (Schlusszeitpunkte der gespeicherten Tage)
      const closes = inRange.filter((b) => !b.live);
      for (const b of bars) b.day = closes.find((x) => x.ts >= b.te)?.day ?? lastDay;
      if (live) bars[bars.length - 1].live = true;
      const pre = warm ? bucketCandles(s.candles.filter((c) => c.t < Math.floor(bars[0].t / (mins * cfg.candleMs)) * mins * cfg.candleMs), mins * cfg.candleMs).slice(-WARM_BARS) : null;
      return { ...head, level: 'minute', unit: mins, from, to: lastDay, wantFrom, partial: false, base, bars, live: !!live, ...(pre ? { warm: pre } : {}) };
    }
  }

  const pick = pickLevel(inRange, cfg);
  // Vorlauf: Tage vor dem Zeitraum in derselben Stufe gebündelt (Blockgrenzen wie oben an der Tagesnummer)
  const pre = warm && n !== null && from !== null ? aggregate(stored.filter((b) => b.day < from), pick.days).slice(-WARM_BARS) : null;
  return { ...head, level: pick.level, unit: pick.days, from, to: from === null ? null : lastDay, wantFrom, partial, base, bars: pick.bars, live: !!live, ...(pre ? { warm: pre } : {}) };
}
