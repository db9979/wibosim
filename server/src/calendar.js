// @ts-check
// Börsenkalender & Spieluhr.
// - Echtzeit-Modi: echte Handelstage Mo–Fr (ohne Börsenfeiertage) in der Zeitzone der Börse,
//   Vorbörse → Eröffnungsauktion → fortlaufender Handel → Schlussauktion → geschlossen.
// - Turbo: ein „Handelstag“ dauert dayMs, ohne Nachtpause (für Tests, Events, LAN-Abende).

const DAY = 86_400_000;
/** @type {Map<string, Intl.DateTimeFormat>} */
const fmtCache = new Map();

/** Datum/Uhrzeit-Bestandteile in einer Zeitzone @param {number} ts @param {string} tz */
export function tzParts(ts, tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    fmtCache.set(tz, f);
  }
  /** @type {Record<string, number>} */
  const p = {};
  for (const x of f.formatToParts(new Date(ts))) if (x.type !== 'literal') p[x.type] = Number(x.value);
  return { y: p.year, m: p.month, d: p.day, hh: p.hour, mm: p.minute, ss: p.second };
}

/** Zeitstempel für eine lokale Uhrzeit in einer Zeitzone (berücksichtigt Sommerzeit) */
export function zonedTs(y, m, d, hh, mm, tz) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off = (t) => { const p = tzParts(t, tz); return Date.UTC(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss) - Math.floor(t / 1000) * 1000; };
  let ts = guess - off(guess);
  ts = guess - off(ts);
  return ts;
}

/** Ostersonntag (gregorianisch) */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(y, month - 1, day);
}

const holidayCache = new Map();
/** Börsenfeiertage (Xetra-Kalender): Neujahr, Karfreitag, Ostermontag, 1. Mai, 24.–26.12., 31.12. */
export function holidays(y) {
  if (holidayCache.has(y)) return holidayCache.get(y);
  const e = easter(y);
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const set = new Set([`${y}-01-01`, iso(e - 2 * DAY), iso(e + DAY), `${y}-05-01`, `${y}-12-24`, `${y}-12-25`, `${y}-12-26`, `${y}-12-31`]);
  holidayCache.set(y, set);
  return set;
}

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const parseHm = (s) => s.split(':').map(Number);

export function isTradingDate(y, m, d) {
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd !== 0 && wd !== 6 && !holidays(y).has(isoDate(y, m, d));
}

/** Nächster Handelstag nach (y,m,d) */
function nextDate(y, m, d) {
  let t = Date.UTC(y, m - 1, d) + DAY;
  for (;;) {
    const x = new Date(t);
    if (isTradingDate(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate())) return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() };
    t += DAY;
  }
}

export const PHASE_LABELS = {
  closed: 'Börse geschlossen', preopen: 'Vorbörse', opening: 'Eröffnungsauktion', continuous: 'Fortlaufender Handel',
  closing: 'Schlussauktion', vola: 'Volatilitätsunterbrechung',
};

export class Clock {
  /** @param {() => any} cfg liefert die Spiel-Einstellungen @param {() => number} [now] */
  constructor(cfg, now = Date.now) {
    this.cfg = cfg;
    this.now = now;
    this.turboEpoch = now();
    /** Tageslänge, mit der turboEpoch verankert ist (Änderung zur Laufzeit: Kalender läuft ohne Sprung weiter) */
    this.epochDayMs = Number(cfg().dayMs) || 0;
    /** zuletzt gesehener Turbo-Tag (Wechsel Echtzeit → Turbo: Zählung geht dort weiter, statt bei 0 neu) */
    this.lastIdx = null;
    this.wasTurbo = this.turbo;
  }

  get turbo() { return this.cfg().timeMode === 'turbo'; }

  /**
   * Turbo-Kalender stabil halten: Wird die Tageslänge zur Laufzeit geändert, bleibt der aktuelle Tag samt Anteil
   * erhalten (vorher sprang der Kalender, z. B. von Tag 4 auf Tag 60). Beim Umschalten auf Turbo beginnt der nächste
   * Tag nach dem zuletzt gesehenen statt eines Tags aus der Startzeit des Servers.
   */
  #syncTurbo() {
    if (!this.turbo) { this.wasTurbo = false; return; }
    const dayMs = Number(this.cfg().dayMs);
    if (!(dayMs > 0)) return;
    const now = this.now();
    if (!this.wasTurbo) {
      this.wasTurbo = true;
      if (this.lastIdx !== null) this.turboEpoch = now - (this.lastIdx + 1) * dayMs;
      this.epochDayMs = dayMs;
    } else if (this.epochDayMs !== dayMs) {
      const pos = this.epochDayMs > 0 ? (now - this.turboEpoch) / this.epochDayMs : 0;
      this.turboEpoch = now - pos * dayMs;
      this.epochDayMs = dayMs;
    }
    this.lastIdx = Math.floor((now - this.turboEpoch) / dayMs);
  }

  /** Zustand für den Spielstand (core.clock) */
  snapshot() {
    return { turboEpoch: this.turboEpoch, epochDayMs: this.epochDayMs, lastIdx: this.lastIdx, turbo: this.turbo };
  }

  /**
   * Gespeicherten Zustand übernehmen (beim Laden). Ältere Spielstände kennen nur turboEpoch. Wurde der Stand nicht im
   * Turbo gespeichert, zählt der Turbo-Kalender ab dem gespeicherten Tag weiter.
   * @param {{turboEpoch?: number, epochDayMs?: number, lastIdx?: number|null, turbo?: boolean}} sv
   */
  restore(sv) {
    if (!sv?.turboEpoch) return;
    if (Number.isFinite(sv.lastIdx)) this.lastIdx = sv.lastIdx;
    if (sv.turbo === false) { this.wasTurbo = false; this.#syncTurbo(); return; }
    this.turboEpoch = sv.turboEpoch;
    this.epochDayMs = Number(sv.epochDayMs) || Number(this.cfg().dayMs) || 0;
    this.wasTurbo = true;
    this.#syncTurbo();
  }

  /**
   * Aktueller Abschnitt laut Kalender.
   * @returns {{phase: "closed"|"preopen"|"continuous"|"closing", date: string, phaseEndsAt: number, openAt: number, closeAt: number, nextPreOpen: number, after?: "evening"|"weekend", afterEndsAt?: number}}
   */
  state(t = this.now()) {
    const c = this.cfg();
    this.#syncTurbo();
    if (this.turbo) {
      const idx = Math.floor((t - this.turboEpoch) / c.dayMs);
      const start = this.turboEpoch + idx * c.dayMs;
      const end = start + c.dayMs;
      // optionaler „Abend“ am Ende jedes Turbo-Tags (Abendhandel)
      const eve = c.eveningTrading ? Math.min(0.4, Math.max(0, c.turboEvening ?? 0)) : 0;
      const closeEnd = end - c.dayMs * eve;
      const openAt = start + Math.min(15_000, c.dayMs * 0.05);
      const closeAt = closeEnd - Math.min(20_000, c.dayMs * 0.05);
      if (t >= closeEnd) {
        return { phase: 'closed', after: 'evening', afterEndsAt: end, date: `T${idx + 1}`, phaseEndsAt: end, openAt: end + (openAt - start), closeAt: end + (closeAt - start), nextPreOpen: end };
      }
      const phase = t < openAt ? 'preopen' : t < closeAt ? 'continuous' : 'closing';
      return { phase, date: `T${idx}`, phaseEndsAt: phase === 'preopen' ? openAt : phase === 'continuous' ? closeAt : closeEnd, openAt, closeAt, nextPreOpen: end };
    }
    const tz = c.timezone;
    const p = tzParts(t, tz);
    const [ph, pm] = parseHm(c.preOpenTime); const [oh, om] = parseHm(c.openTime); const [ch, cm] = parseHm(c.closeTime);
    const at = (y, m, d, h, mi) => zonedTs(y, m, d, h, mi, tz);
    const nd = nextDate(p.y, p.m, p.d);
    const nextPre = at(nd.y, nd.m, nd.d, ph, pm);
    const now = p.hh * 60 + p.mm;
    const hm = (s) => { const [h, mi] = parseHm(s); return h * 60 + mi; };
    if (!isTradingDate(p.y, p.m, p.d)) {
      const ws = hm(c.weekendStart ?? '10:00'), we = hm(c.weekendEnd ?? '18:00');
      const after = c.weekendTrading && now >= ws && now < we ? { after: 'weekend', afterEndsAt: at(p.y, p.m, p.d, Math.floor(we / 60), we % 60) } : {};
      return { phase: 'closed', ...after, date: isoDate(nd.y, nd.m, nd.d), phaseEndsAt: nextPre, openAt: at(nd.y, nd.m, nd.d, oh, om), closeAt: at(nd.y, nd.m, nd.d, ch, cm), nextPreOpen: nextPre };
    }
    const pre = at(p.y, p.m, p.d, ph, pm), open = at(p.y, p.m, p.d, oh, om), close = at(p.y, p.m, p.d, ch, cm);
    const closeEnd = close + c.closeAuctionMin * 60_000;
    const today = isoDate(p.y, p.m, p.d);
    if (t < pre) return { phase: 'closed', date: today, phaseEndsAt: pre, openAt: open, closeAt: close, nextPreOpen: pre };
    if (t < open) return { phase: 'preopen', date: today, phaseEndsAt: open, openAt: open, closeAt: close, nextPreOpen: nextPre };
    if (t < close) return { phase: 'continuous', date: today, phaseEndsAt: close, openAt: open, closeAt: close, nextPreOpen: nextPre };
    if (t < closeEnd) return { phase: 'closing', date: today, phaseEndsAt: closeEnd, openAt: open, closeAt: close, nextPreOpen: nextPre };
    const [eh, em] = parseHm(c.eveningEnd ?? '22:00');
    const eveEnd = at(p.y, p.m, p.d, eh, em);
    const after = c.eveningTrading && t < eveEnd ? { after: 'evening', afterEndsAt: eveEnd } : {};
    return { phase: 'closed', ...after, date: isoDate(nd.y, nd.m, nd.d), phaseEndsAt: nextPre, openAt: at(nd.y, nd.m, nd.d, oh, om), closeAt: at(nd.y, nd.m, nd.d, ch, cm), nextPreOpen: nextPre };
  }

  /** Handelsfreier Kalendertag (Wochenende, Feiertag) in der Zeitzone der Börse; im Turbo nie */
  offDay(t = this.now()) {
    if (this.turbo) return false;
    const p = tzParts(t, this.cfg().timezone);
    return !isTradingDate(p.y, p.m, p.d);
  }

  /**
   * Zeitpunkt (Vorbörse) des Handelstags, der `k` Handelstage nach dem aktuellen liegt (k ≥ 0).
   * Für den Ereigniskalender („Zahlen am Do“).
   */
  tradingDayStart(k, t = this.now()) {
    const c = this.cfg();
    const st = this.state(t);   // gleicht den Turbo-Kalender ab (#syncTurbo)
    if (this.turbo) {
      const idx = Math.floor((t - this.turboEpoch) / c.dayMs);
      return this.turboEpoch + (idx + k) * c.dayMs;
    }
    const [ph, pm] = parseHm(c.preOpenTime);
    let [y, m, d] = st.date.split('-').map(Number);
    for (let i = 0; i < k; i++) ({ y, m, d } = nextDate(y, m, d));
    return zonedTs(y, m, d, ph, pm, c.timezone);
  }

  /** nächster Abendtermin (Standard 20:00 Ortszeit) zu oder nach t – für Abstimmungen am Abend; im Turbo unverändert */
  eveningSlot(t, hm = '20:00') {
    if (this.turbo) return t;
    const c = this.cfg();
    const p = tzParts(t, c.timezone);
    const [h, mi] = parseHm(hm);
    let cand = zonedTs(p.y, p.m, p.d, h, mi, c.timezone);
    if (cand < t) { const nd = nextDate(p.y, p.m, p.d); cand = zonedTs(nd.y, nd.m, nd.d, h, mi, c.timezone); }
    return cand;
  }

  /** Lokales Datum (YYYY-MM-DD) und Wochenschlüssel für Tages-/Wochenaufgaben */
  localDay(t = this.now()) {
    this.#syncTurbo();
    if (this.turbo) {
      const idx = Math.floor((t - this.turboEpoch) / this.cfg().dayMs);
      return { day: `T${idx}`, week: `W${Math.floor(idx / 5)}` };
    }
    const p = tzParts(t, this.cfg().timezone);
    const utc = Date.UTC(p.y, p.m - 1, p.d);
    const wd = (new Date(utc).getUTCDay() + 6) % 7; // Montag = 0
    const monday = new Date(utc - wd * DAY).toISOString().slice(0, 10);
    return { day: isoDate(p.y, p.m, p.d), week: monday };
  }

  /**
   * Spieltakt außerhalb des Handels (ms). Im Turbo höchstens ein Fünftel des Abendfensters (bzw. der Vorbörse): bei
   * kurzen Turbo-Tagen dauert der Abendhandel nur wenige Sekunden – mit dem festen Takt von 10 s fiel er sonst aus.
   */
  closedTickMs() {
    const c = this.cfg();
    const closed = Number(c.tickClosedMs) || 10_000;
    if (!this.turbo) return closed;
    const eve = c.eveningTrading ? Math.min(0.4, Math.max(0, c.turboEvening ?? 0)) : 0;
    const win = eve > 0 ? c.dayMs * eve : Math.min(15_000, c.dayMs * 0.05);   // ohne Abendhandel: Vorbörse
    return Math.max(Number(c.tickMs) || 1000, Math.min(closed, win / 5));
  }

  /** Anteil eines Handelstags, den ein Tick ausmacht (für Volatilität/Drift) */
  dayFraction(ms) {
    const c = this.cfg();
    if (this.turbo) return ms / c.dayMs;
    const [oh, om] = parseHm(c.openTime); const [ch, cm] = parseHm(c.closeTime);
    return ms / Math.max(3_600_000, ((ch * 60 + cm) - (oh * 60 + om)) * 60_000);
  }

  /** Kalendertage (für Leihgebühren): Echtzeit = echte Zeit, Turbo = Handelstage */
  calendarYears(ms) {
    return this.turbo ? ms / this.cfg().dayMs / 252 : ms / (365 * DAY);
  }
}
