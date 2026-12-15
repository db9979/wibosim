// Tagesreihen des Diagnose-Exports: je Handelstag eine kompakte Zeile in der eigenen Tabelle diag_days (nicht im
// Meta-Schnappschuss, der bei jedem Speichern komplett geschrieben wird). Geschrieben einmal je Handelsschluss
// (diaglog.js dayClose), gelesen nur vom Export (diagsections.js: tagesreihen, kurzbefund, ziele). Inhalt je Zeile:
//   aktien  Symbol → [Schluss, innerer Wert, last/fv − 1, Market-Maker-Bestand, Volatilitätsunterbrechungen,
//                     Tagesrendite, realisierte Tagesschwankung (Intraday, %), Umsatz]   (Felder: AKTIEN_FELDER)
//   idx     WIBO-10 zum Schluss
//   news    Gruppe → {p, m, n, neg}: Summe der positiven/negativen Verschiebung des inneren Werts (causes.js, in
//           Prozentpunkten, über alle Aktien summiert), Zahl der Meldungen, davon negativ
//   makro   BIP, Inflation, Zins, Arbeitslosigkeit, Stimmung, Branchenstimmung, volX
//   kpi     Kennzahlen aus ziele (diagtargets.js) mit Saisonanteil – für „seit wann rot/gelb“ im Kurzbefund
// Dazu die Kennzahlen selbst (kpis) und die Hilfen für Saisonbeginn und Ist-Vola, die Export und Tagesreihe teilen.
import { BALANCE_TARGETS, rate } from './diagtargets.js';
import { newsCat } from '../public/js/newscat.js';

/** so viele Handelstage bleiben in diag_days (gut eine Saison Echtzeit-Kalender zweimal; je Zeile ≈ 5–8 KB) */
export const SERIES_KEEP = 200;
export const AKTIEN_FELDER = ['schluss', 'fv', 'abstandFv', 'mmBestand', 'halts', 'rendite', 'tagesVolaPct', 'umsatz'];
/** Gruppen der Nachrichtenbilanz (Rubrik aus public/js/newscat.js bzw. Ursache aus causes.js) */
export const NEWS_GROUPS = ['weltgeschehen', 'firmen', 'konjunktur', 'politik', 'rohstoffe', 'boerse', 'spielwelt', 'sonstige'];
const CAT_GROUP = { welt: 'weltgeschehen', unternehmen: 'firmen', rating: 'firmen', konjunktur: 'konjunktur', zentralbank: 'konjunktur', politik: 'politik', energie: 'rohstoffe', krypto: 'rohstoffe', boerse: 'boerse', redaktion: 'spielwelt', spielwelt: 'spielwelt' };
const CAUSE_GROUP = { unternehmen: 'firmen', konjunktur: 'konjunktur', rohstoffe: 'rohstoffe', nachrichten: 'sonstige', sonstige: 'sonstige' };

const DAY = 86_400_000;
const safe = (fn, fb = null) => { try { return fn(); } catch { return fb; } };
const sum = (arr) => arr.reduce((a, b) => a + (Number(b) || 0), 0);
const median = (arr) => { const a = arr.filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
export const rnd = (x, n = 2) => (Number.isFinite(x) ? Math.round(x * 10 ** n) / 10 ** n : null);

/** Gruppe einer Meldung für die Nachrichtenbilanz */
export const newsGroup = (n) => CAT_GROUP[newsCat(n)] ?? 'sonstige';
/** Gruppe einer Ursache ohne Meldung (Quartalszahlen, Zinsentscheid, Energielage …; causeGroup aus diaglog.js) */
export const causeBucket = (grp) => CAUSE_GROUP[grp] ?? 'sonstige';

// ---------------------------------------------------------------- Tabelle
const tables = new WeakSet();
function db(g) {
  const d = g.store?.db;
  if (!d || g.store.closed) return null;
  if (!tables.has(d)) {
    d.exec('CREATE TABLE IF NOT EXISTS diag_days (day INTEGER PRIMARY KEY, season INTEGER, ts INTEGER NOT NULL, data TEXT NOT NULL)');
    tables.add(d);
  }
  return d;
}

/** Zeile eines Handelstags schreiben (ersetzt einen vorhandenen Eintrag desselben Tags) und Altes kürzen */
export function saveDay(g, row, keep = SERIES_KEEP) {
  const d = db(g);
  if (!d) return false;
  d.prepare('INSERT OR REPLACE INTO diag_days (day, season, ts, data) VALUES (?, ?, ?, ?)').run(row.day, row.season ?? null, row.ts, JSON.stringify(row));
  d.prepare('DELETE FROM diag_days WHERE day <= ?').run(row.day - keep);
  return true;
}

/** Zeilen ab Handelstag fromDay (älteste zuerst) */
export function loadDays(g, fromDay = 0) {
  const d = db(g);
  if (!d) return [];
  return safe(() => d.prepare('SELECT data FROM diag_days WHERE day >= ? ORDER BY day').all(fromDay).map((r) => JSON.parse(r.data)), []) ?? [];
}

/** ältester gespeicherter Handelstag (null: noch nichts aufgezeichnet) */
export function firstDay(g) {
  const d = db(g);
  return d ? safe(() => d.prepare('SELECT MIN(day) AS d FROM diag_days').get()?.d ?? null) : null;
}

// ---------------------------------------------------------------- Saisonbeginn, Ist-Vola, Kennzahlen
/** Saisonbeginn in Handelstagen (erster Tagesbalken nach dem Saisonstart) und Schlusskurse davor – einmal je Kontext */
export function seasonBase(c) {
  if (c._base) return c._base;
  const g = c.g, d = g.store?.db;
  let startDay = null, closes = {};
  if (d) {
    startDay = safe(() => d.prepare('SELECT MIN(day) AS d FROM daily_bars WHERE ts >= ?').get(g.season.startedAt)?.d ?? null);
    if (startDay) for (const r of safe(() => d.prepare('SELECT symbol, c, o FROM daily_bars WHERE day = ?').all(startDay - 1), []) ?? []) closes[r.symbol] = r.c;
    if (startDay && !Object.keys(closes).length) for (const r of safe(() => d.prepare('SELECT symbol, o FROM daily_bars WHERE day = ?').all(startDay), []) ?? []) closes[r.symbol] = r.o;
  }
  c._base = { startDay: startDay ?? g.day, closes };
  return c._base;
}

/** realisierte Jahres-Vola je Symbol aus den letzten 60 Tagesschlüssen */
export function realizedVol(c) {
  if (c._vol) return c._vol;
  const g = c.g, d = g.store?.db, out = {};
  const perYear = Number(g.cfg.daysPerYear) || 252;
  const rows = d ? safe(() => d.prepare('SELECT symbol, day, c FROM daily_bars WHERE day > ? ORDER BY symbol, day').all(g.day - 61), []) : [];
  const by = {};
  for (const r of rows ?? []) (by[r.symbol] ??= []).push(r.c);
  for (const [sym, cs] of Object.entries(by)) {
    const lr = [];
    for (let i = 1; i < cs.length; i++) if (cs[i] > 0 && cs[i - 1] > 0) lr.push(Math.log(cs[i] / cs[i - 1]));
    if (lr.length < 5) continue;
    const m = sum(lr) / lr.length;
    out[sym] = Math.sqrt(sum(lr.map((x) => (x - m) ** 2)) / (lr.length - 1)) * Math.sqrt(perYear);
  }
  c._vol = out;
  return out;
}

/** Kennzahlen je Saison/Jahr sind in den ersten Wochen nur hochgerechnet: Wert zeigen, aber nicht bewerten */
export const EARLY_OPEN = new Set(['indexSeasonPct', 'defaultsPerYear', 'firmDecisionsPerSeason', 'firmCrisesPerSeason']);
/** Ampel einer Kennzahl mit Saisonanteil (früh: offen) */
export const rateAt = (key, v, seasonFrac) => (seasonFrac < 0.25 && EARLY_OPEN.has(key) ? 'offen' : rate(key, v));

/**
 * Kennzahlen gegen BALANCE_TARGETS (eine Rechnung für Export und Tagesreihe). c = {g, now}
 * @returns {{k: Record<string, number|null>, seasonFrac: number}}
 */
export function kpis(c) {
  const g = c.g, D = g.diag?.st ?? {};
  const rv = realizedVol(c);
  const ratios = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && rv[s.symbol] !== undefined && s.vol > 0).map((s) => rv[s.symbol] / s.vol);
  const base = seasonBase(c);
  const w10 = g.indices?.st?.hist?.WIBO10 ?? [];
  const startIdx = w10.filter(([d]) => d < base.startDay).pop()?.[1] ?? D.idxStart ?? null;
  const nowIdx = safe(() => g.index().value);
  const seasonFrac = Math.max(0.02, Math.min(1, (c.now - g.season.startedAt) / Math.max(1, g.season.endsAt - g.season.startedAt)));
  const recent = w10.slice(-31).map((x) => x[1]);
  const dr = []; for (let i = 1; i < recent.length; i++) if (recent[i - 1] > 0) dr.push(recent[i] / recent[i - 1] - 1);
  const sd = dr.length > 4 ? Math.sqrt(sum(dr.map((x) => (x - sum(dr) / dr.length) ** 2)) / (dr.length - 1)) * 100 : null;
  const credit = safe(() => g.credit.snapshot(), {}) ?? {};
  const defaults = (credit.defaults ?? []).filter((x) => (x.ts ?? x.at ?? 0) >= g.season.startedAt).length;
  const years = Math.max(1 / 52, (c.now - g.season.startedAt) / (365 * DAY));
  const days = Math.max(1, g.day - base.startDay + 1);
  const halts = D.cnt?.handel?.volaUnterbrechung ?? 0;
  const firms = (g.firm?.list ?? []).filter((pf) => pf.status !== 'closed' && !g.players.get(pf.owner)?.rival).length;
  const fc = D.cnt?.firma ?? {};
  const llmSt = safe(() => g.llm.status(), {}) ?? {};
  const llm = llmSt.configured ? llmSt.purposes ?? [] : [];   // ohne Modell ist jeder Text eine Vorlage – keine Rückfallquote
  const lt = llm.reduce((a, p) => ({ ok: a.ok + p.ok, f: a.f + p.failed + p.fallback }), { ok: 0, f: 0 });
  const careers = [...g.players.values()].filter((p) => !p.rival && p.career && (p.career.seasons ?? []).length && c.now - (p.lastSeen ?? 0) < 7 * DAY).map((p) => (p.career.points ?? 0) / Math.max(1, (p.career.seasons ?? []).length));
  const syms = Object.values(D.sym ?? {}).filter((x) => x.tot > 0).map((x) => (x.pl / x.tot) * 100);
  const ct = D.causeTot ?? {}, ctAll = sum(Object.values(ct));
  const k = {
    volRatio: ratios.length ? rnd(median(ratios), 3) : null,
    indexSeasonPct: startIdx && nowIdx ? rnd((nowIdx / startIdx - 1) * 100, 2) : null,
    indexDaySdPct: sd !== null ? rnd(sd, 3) : null,
    defaultsPerYear: rnd(defaults / years, 2),
    haltsPerDay: rnd(halts / days, 2),
    firmDecisionsPerSeason: firms ? rnd((((fc['entscheidung:spieler'] ?? 0) + (fc['zwischenbericht:spieler'] ?? 0) + (fc['krise:spieler'] ?? 0)) / firms) / seasonFrac, 2) : null,
    firmCrisesPerSeason: firms ? rnd(((fc['krise:spieler'] ?? 0) / firms) / seasonFrac, 2) : null,
    careerPointsSeason: careers.length ? rnd(median(careers), 1) : null,
    llmFallbackPct: lt.ok + lt.f ? rnd((lt.f / (lt.ok + lt.f)) * 100, 1) : null,
    tickMsMean: D.tick?.n ? rnd(D.tick.sum / D.tick.n, 1) : null,
    playerTop1Share: syms.length ? rnd(median(syms), 1) : null,
    newsMoveShare: ctAll ? rnd(((ct.nachrichten ?? 0) / ctAll) * 100, 1) : null,
  };
  return { k, seasonFrac };
}

/**
 * „Seit wann“ je Kennzahl aus der Tagesreihe: erster Tag der laufenden Strecke, in der die Kennzahl mindestens so
 * schlecht war wie heute (rot: rot; gelb: gelb oder rot). mindestens = die Strecke reicht bis an den Anfang der Aufzeichnung
 * und diese beginnt erst nach start (Saisonbeginn) – die Kennzahl kann also schon früher so schlecht gewesen sein.
 * @param {any[]} rows Zeilen aus diag_days (älteste zuerst)
 * @param {string} key
 * @param {'rot'|'gelb'} level
 * @param {number} [start] erster Tag, ab dem eine Aufzeichnung möglich war (ohne Angabe: unbekannt)
 */
export function sinceDay(rows, key, level, start = -Infinity) {
  const bad = (a) => (level === 'rot' ? a === 'rot' : a === 'rot' || a === 'gelb');
  let first = null, n = 0;
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]?.kpi;
    if (!r || !(key in (r.v ?? {}))) break;
    if (!bad(rateAt(key, r.v[key], r.sf ?? 1))) break;
    first = rows[i].day; n++;
  }
  return first === null ? null : { tag: first, tage: n, mindestens: n === rows.length && first > start };
}

// ---------------------------------------------------------------- Zeile eines Handelstags
/** realisierte Schwankung im Tagesverlauf (%): Wurzel der Summe quadrierter Log-Renditen zwischen den Kerzen ab since */
export function intradayVol(candles, since) {
  const cs = (candles ?? []).filter((x) => x && x.t > since && x.c > 0);
  if (cs.length < 3) return null;
  let q = 0;
  for (let i = 1; i < cs.length; i++) q += Math.log(cs[i].c / cs[i - 1].c) ** 2;
  return rnd(Math.sqrt(q) * 100, 3);
}

/**
 * Tageszeile bauen. cur: Zähler des Tags aus diaglog.js ({halts, nb, nn}); since: Zeitpunkt des vorigen Handelsschlusses.
 */
export function buildDayRow(g, cur, { now, since = 0, kpi = null } = {}) {
  const aktien = {};
  for (const s of g.stocks.values()) {
    if (s.delisted || s.kind !== 'stock') continue;
    const c = s.close > 0 ? s.close : s.last;
    aktien[s.symbol] = [
      rnd(c, 4), rnd(s.fv, 4), s.fv > 0 ? rnd(c / s.fv - 1, 4) : null, Math.round(s.mmInv ?? 0), cur.halts?.[s.symbol] ?? 0,
      s.prevClose > 0 ? rnd(c / s.prevClose - 1, 5) : null, intradayVol(s.candles, since), Math.round(s.turnover ?? 0),
    ];
  }
  const news = {};
  for (const grp of NEWS_GROUPS) {
    const b = cur.nb?.[grp], n = cur.nn?.[grp];
    if (!b && !n) continue;
    news[grp] = { p: rnd((b?.[0] ?? 0) * 100, 3), m: rnd((b?.[1] ?? 0) * 100, 3), n: n?.[0] ?? 0, neg: n?.[1] ?? 0 };
  }
  const m = g.macro ?? {}, pub = safe(() => g.econ.publicMacro(), {}) ?? {};
  const makro = {
    bip: rnd(pub.gdp ?? m.gdp, 3), inf: rnd(pub.inflation ?? m.inflation, 3), zins: rnd(m.rate, 3), al: rnd(pub.unemployment ?? m.unemployment, 3),
    st: rnd(m.sentiment, 3), volX: rnd(m.volX, 4),
    br: Object.fromEntries(Object.entries(m.sectorMood ?? {}).map(([k, v]) => [k, rnd(v, 3)])),
  };
  return { day: g.day, season: g.season?.n ?? null, ts: now, idx: rnd(safe(() => g.index().value), 2), aktien, news, makro, ...(kpi ? { kpi } : {}) };
}

/** Tagesreihen für den Export: je Aktie Spaltenlisten (Achse tage), Nachrichtenbilanz, Konjunktur, Kennzahlen */
export function seriesView(rows) {
  const tage = rows.map((r) => r.day);
  const aktien = {};
  rows.forEach((r, i) => {
    for (const [sym, v] of Object.entries(r.aktien ?? {})) {
      const a = (aktien[sym] ??= Object.fromEntries(AKTIEN_FELDER.map((f) => [f, new Array(rows.length).fill(null)])));
      AKTIEN_FELDER.forEach((f, j) => { a[f][i] = v[j] ?? null; });
    }
  });
  const nachrichten = rows.map((r) => {
    const g = r.news ?? {};
    const all = Object.values(g);
    const n = sum(all.map((x) => x.n)), neg = sum(all.map((x) => x.neg));
    return { tag: r.day, plus: rnd(sum(all.map((x) => x.p)), 3), minus: rnd(sum(all.map((x) => x.m)), 3), meldungen: n, anteilNegativ: n ? rnd(neg / n, 3) : null, gruppen: g };
  });
  const konjunktur = rows.map((r) => ({ tag: r.day, ...(r.makro ?? {}) }));
  const kennzahlen = rows.filter((r) => r.kpi).map((r) => ({ tag: r.day, saisonAnteil: r.kpi.sf, ...Object.fromEntries(Object.keys(BALANCE_TARGETS).map((k) => [k, r.kpi.v?.[k] ?? null])) }));
  return { tage, wibo10: rows.map((r) => r.idx ?? null), aktien, nachrichten, konjunktur, kennzahlen };
}
