// Börse neu aufsetzen (mit Vorgeschichte): Die Engine rechnet die letzten zwölf Monate im Zeitraffer durch – auf den
// echten Handelstagen mit Feiertagen (calendar.js), mit Konjunktur, Zentralbank, Quartalszahlen, Dividenden,
// Hauptversammlungen, Börsengängen, Gesetzen und einer Wahl. Danach startet das Spiel am heutigen Tag mit dieser Lage.
//
// Ablauf (Admin-Menü → Spielsteuerung → „Neu aufsetzen“):
//  1. Start (Bestätigungstext „NEU AUFSETZEN“): Wartung an (keine Aufträge), Simulation in einem worker_thread auf
//     einer eigenen, temporären Datenbank – der laufende Server rechnet weiter.
//  2. Vorschau: Jahresverlauf der Indizes und die wichtigsten Ereignisse → „Übernehmen“ oder „Neu würfeln“.
//  3. Übernehmen: Sicherung (backups/wibosim-vor-neuaufsetzen-….db), Depots auf Startkapital (wie Saisonstart, aber
//     ohne Wertung der abgebrochenen Saison), Marktdaten aus der Simulation in die Datenbank, Spielstand neu laden,
//     alle Clients laden neu.
//
// Uhr: Die Simulation läuft NICHT im Turbo, sondern mit einer künstlichen Echtzeit-Uhr (Date.now im Worker), die vom
// Datum vor einem Jahr Tag für Tag über die Phasengrenzen eines Handelstags springt. So tragen alle Zeitstempel
// (Tagesbalken, Kerzen, Nachrichten, Ratings, Wahltermin, Börsengänge, Hauptversammlungen …) echte Kalenderdaten,
// und der Live-Server läuft danach ohne Umrechnung weiter. Die ersten Tage laufen grob (wenige Takte je Tag), die
// letzten Tage voll im Minutentakt (Intraday-Kerzen für 1T).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { settings, TIME_PRESETS } from './settings.js';
import { zonedTs, tzParts, isTradingDate, isoDate } from './calendar.js';
import { Store, PROTECTED } from './store.js';
import { Game } from './game.js';
import { SCENARIOS, YEAR_MOODS, moodPhase, moodList, applyMoodStart, applyScenario, moodDrift } from './scenarios.js';
import { INDEX_DEFS } from './indices.js';
import { simulatedNews } from './news.js';
import { mergeStories } from './story.js';
import { gauss, fmt } from './util.js';
import { seasonMs } from './game/consts.js';

export const CONFIRM_TEXT = 'NEU AUFSETZEN';
export const COARSE_TICKS = 12;   // Takte im fortlaufenden Handel je grobem Tag
export const FULL_DAYS = 5;       // letzte Tage im Minutentakt
const DAY = 86_400_000;
const READY_TTL = 60 * 60_000;    // unbeantwortete Vorschau verfällt (Wartung endet)
export const MAINTENANCE_TEXT = 'Die Börse wird gerade neu aufgesetzt – der Handel ist kurz pausiert. Gleich geht es mit einem neuen Börsenjahr weiter.';

const hmOf = (s) => { const [h, m] = String(s).split(':').map(Number); return { h, m }; };
const pct = (x) => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x)).replace(/,00$/, '')} %`;
const pct1 = (x) => `${x >= 0 ? '+' : '−'}${Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;

/** deterministischer Zufall je Lauf (Neu würfeln = neuer Startwert) */
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Handelstage der Vorgeschichte: ab demselben Kalendertag vor einem Jahr bis gestern (Zeitzone der Börse),
 * ohne Wochenenden und Börsenfeiertage. limit: nur die letzten n Tage (Tests).
 * @returns {{y: number, m: number, d: number, iso: string}[]}
 */
export function planDays(now, tz, limit = null) {
  const t = tzParts(now, tz);
  const out = [];
  let u = Date.UTC(t.y - 1, t.m - 1, t.d);
  const end = Date.UTC(t.y, t.m - 1, t.d);
  for (; u < end; u += DAY) {
    const x = new Date(u);
    const y = x.getUTCFullYear(), m = x.getUTCMonth() + 1, d = x.getUTCDate();
    if (isTradingDate(y, m, d)) out.push({ y, m, d, iso: isoDate(y, m, d) });
  }
  return limit ? out.slice(-limit) : out;
}

/** Einstellungen für die Simulation: wie der Live-Server (Echtzeit); die interne Turbo-Uhr wird als Echtzeit gerechnet */
export function simSettings(game = settings.game, news = settings.news) {
  const g = { ...game };
  if (g.timeMode === 'turbo') Object.assign(g, { timeMode: 'realtime', ...TIME_PRESETS.realtime, tickClosedMs: 10_000 });
  return { game: g, news: { ...news } };
}

/**
 * Takte eines Handelstags (Zeitpunkte): Vorbörse, Aufruf, Eröffnung, fortlaufender Handel (n Takte), Schlussauktion,
 * Abend. full = Minutentakt.
 */
function dayTicks(p, cfg, full, coarse) {
  const tz = cfg.timezone;
  const at = (s, sec = 0) => { const { h, m } = hmOf(s); return zonedTs(p.y, p.m, p.d, h, m, tz) + sec * 1000; };
  const pre = at(cfg.preOpenTime, 1), open = at(cfg.openTime), close = at(cfg.closeTime);
  const closeEnd = close + cfg.closeAuctionMin * 60_000;
  const o = open + 31_000;
  const n = full ? Math.max(2, Math.floor((close - o) / 60_000)) : coarse;
  const cont = [];
  for (let k = 0; k < n; k++) cont.push(o + ((close - 1000 - o) * k) / (n - 1));
  return {
    pre: [pre, Math.max(pre + 1000, open - 9 * 60_000)], cont, close: [close + 1000, closeEnd - 1000, closeEnd + 30_000],
    evening: [at('20:00', 30), at(cfg.eveningEnd ?? '22:00', 60)], n, openAt: open, closeAt: close,
  };
}

/**
 * Simulation – läuft im Worker (eigene Isolate: Date.now und Math.random werden hier ersetzt).
 * @param {{dir: string, cfg: any, news: any, seed: number, mood: string, now: number, coarse?: number, full?: number, limit?: number|null,
 *   onProgress?: (p: {done: number, total: number, date: string}) => void}} o
 */
export async function runSimulation(o) {
  const t0 = performance.now();
  const rand = mulberry32(o.seed >>> 0);
  Math.random = rand;
  const coarse = o.coarse ?? COARSE_TICKS, fullN = o.full ?? FULL_DAYS;
  Object.assign(settings.game, o.cfg);
  Object.assign(settings.news, o.news, { enabled: false, llmEnabled: false });
  const days = planDays(o.now, settings.game.timezone, o.limit ?? null);
  if (days.length < 2) throw new Error('Zu wenige Handelstage');
  const tz = settings.game.timezone;
  const first = days[0], last = days[days.length - 1];
  const spanDays = (Date.UTC(last.y, last.m - 1, last.d) - Date.UTC(first.y, first.m - 1, first.d)) / DAY + 1;
  const stockLimit = Math.max(60, Math.min(settings.game.ipoMaxStocks - 3, 65));
  Object.assign(settings.game, {
    rivalsEnabled: false, rivalsLlm: false, popLlm: false, tournamentWeekly: false, predictEnabled: false,
    seasonDays: Math.max(1, Math.min(365, Math.ceil(spanDays / 4) + 1)),   // vier Abschnitte = vier Saisons mit Szenario (die vierte endet nach gestern)
    ipoEveryDays: Math.max(settings.game.ipoEveryDays, Math.round(days.length / 6)), ipoMaxStocks: stockLimit,
  });
  const clock = { t: zonedTs(first.y, first.m, first.d, 7, 0, tz) };
  Date.now = () => clock.t;

  const store = new Store(o.dir);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  g.maxTickDtMs = 16 * 3_600_000;   // große Zeitsprünge zwischen den wenigen Takten eines groben Tags
  g.flush = () => {};               // Meta erst am Ende schreiben (sonst kostet jeder Takt eine große Transaktion)

  // Ereignisse für die Vorschau mitschreiben
  const log = [];
  const origLog = g.log.bind(g);
  g.log = (kind, text, extra) => { log.push({ ts: clock.t, kind, text: String(text) }); origLog(kind, text, extra); };

  // Jahresstimmung: vier Abschnitte (Saisons) mit Szenario, genau eine Parlamentswahl (Frühsommer oder Herbst)
  const plan = [0, 1, 2, 3].map((k) => moodPhase(o.mood, k));
  const electionPhase = rand() < 0.5 ? 1 : 2;
  let phase = 0;
  const noElection = () => { g.gov.election = { season: g.season.n, at: g.season.startedAt, votes: {}, done: true }; };
  g.gov.termAnchor = g.season.n + electionPhase;   // Wahlsaison (Legislatur zwei Saisons, government.js TERM_SEASONS)
  if (phase !== electionPhase) noElection();
  try { applyMoodStart(g, o.mood); } catch (e) { console.warn('[vorjahr]', e.message); }
  if (plan[0] !== 'normal') applyScenario(g, plan[0]);
  const origEnd = g.endSeason.bind(g);
  g.endSeason = () => {
    phase++;
    settings.game.scenario = plan[Math.min(phase, plan.length - 1)];
    origEnd();
    if (phase !== electionPhase) noElection();
  };

  // Tagesbalken: Tageszeitpunkt merken, grobe Tage bekommen realistische Dochte (die wenigen Takte treffen Hoch und
  // Tief des Tages nur selten)
  const dayTs = new Map();
  let curFull = false;
  const recordBar = store.recordBar.bind(store);
  store.recordBar = (b) => {
    if (!dayTs.has(b.day)) dayTs.set(b.day, b.ts);
    if (!curFull) {
      const s = g.stocks.get(b.symbol);
      const sd = ((s?.vol ?? 0.25) / Math.sqrt(252)) * Math.sqrt(s?.hDay ?? 1) * 0.25;
      b = { ...b, h: Math.max(b.h, Math.max(b.o, b.c) * Math.exp(Math.abs(gauss()) * sd)), l: Math.min(b.l, Math.min(b.o, b.c) * Math.exp(-Math.abs(gauss()) * sd)) };
      b.h = Math.round(b.h * 100) / 100; b.l = Math.round(b.l * 100) / 100;
    }
    recordBar(b);
  };

  const simEvery = (settings.news.simulatedEveryMin || 240) * 60_000;
  let lastNews = clock.t;
  const tick = (t) => {
    if (t <= clock.t) return;
    clock.t = t;
    let k = 0;
    while (clock.t - lastNews >= simEvery && k++ < 2) { lastNews += simEvery; g.addNews(simulatedNews()); }
    if (clock.t - lastNews >= simEvery) lastNews = clock.t;
    g.tick();
  };
  /** Tage ohne Handel (Wochenende, Feiertag) zwischen zwei Handelstagen: Mittag und Abend */
  const quietDays = (fromUtc, toUtc) => {
    for (let u = fromUtc + DAY; u < toUtc; u += DAY) {
      const x = new Date(u);
      const y = x.getUTCFullYear(), m = x.getUTCMonth() + 1, d = x.getUTCDate();
      tick(zonedTs(y, m, d, 12, 0, tz)); tick(zonedTs(y, m, d, 20, 0, tz) + 30_000); tick(zonedTs(y, m, d, 22, 1, tz));
    }
  };

  const realTicks = (p) => { const x = dayTicks(p, settings.game, false, 2); return (x.closeAt - x.openAt) / settings.game.tickMs; };
  let fullFrom = null, fullScale = 1, ticks = 0;
  let prevUtc = null;
  for (let i = 0; i < days.length; i++) {
    const p = days[i];
    const utc = Date.UTC(p.y, p.m - 1, p.d);
    if (prevUtc !== null) quietDays(prevUtc, utc);
    prevUtc = utc;
    curFull = i >= days.length - fullN;
    const x = dayTicks(p, settings.game, curFull, coarse);
    if (curFull && fullFrom === null) { fullFrom = x.openAt; fullScale = realTicks(p) / x.n; }
    moodDrift(g, o.mood);
    for (const t of [...x.pre, ...x.cont]) { tick(t); ticks++; }
    // Umsatz auf einen vollen Handelstag hochrechnen (sonst hätten grobe Tage fast keinen Umsatz)
    const f = realTicks(p) / x.n;
    for (const s of g.stocks.values()) { s.volume = Math.round((s.volume ?? 0) * f); s.turnover = (s.turnover ?? 0) * f; }
    for (const t of [...x.close, ...x.evening]) { tick(t); ticks += 1; }
    o.onProgress?.({ done: i + 1, total: days.length, date: p.iso });
  }
  // Minutenkerzen der letzten Tage: Umsatz wie im Live-Betrieb
  if (fullFrom !== null) for (const s of g.stocks.values()) for (const c of s.candles) if (c.t >= fullFrom) c.v = Math.round((c.v ?? 0) * fullScale);

  const meta = g.metaSnapshot();
  if (g.story) meta.story = g.story.snapshot();   // Firmengeschichten der neuen Welt (Vorlagen, story.js)
  store.write({ meta });
  const preview = buildPreview(g, { log, dayTs, days, plan, mood: o.mood, electionPhase });
  const result = {
    preview, retro: retrospective(g, preview), endDate: last.iso, startDate: first.iso, days: days.length, seed: o.seed >>> 0, mood: o.mood,
    ticks, ms: Math.round(performance.now() - t0), players: g.players.size,
  };
  store.close();
  return result;
}

/** Vorschau: Jahresverlauf der Indizes, Kennzahlen, wichtigste Ereignisse */
function buildPreview(g, { log, dayTs, plan, mood }) {
  const hist = g.indices.st.hist ?? {};
  const series = INDEX_DEFS.map((d) => ({
    id: d.id, name: d.name,
    points: (hist[d.id] ?? []).filter(([day]) => dayTs.has(day)).map(([day, v]) => [dayTs.get(day), v]),
  })).filter((s) => s.points.length > 1);
  const w = series.find((s) => s.id === 'WIBO10');
  const vals = w ? w.points.map((p) => p[1]) : [];
  let peak = -Infinity, maxDd = 0;
  for (const v of vals) { peak = Math.max(peak, v); maxDd = Math.min(maxDd, v / peak - 1); }
  const moves = [];
  for (let i = 1; i < (w?.points.length ?? 0); i++) moves.push({ ts: w.points[i][0], chg: (w.points[i][1] / w.points[i - 1][1] - 1) * 100 });
  moves.sort((a, b) => a.chg - b.chg);

  // Aktien: Gewinner und Verlierer des Jahres (Börsengänge ab Erstnotiz)
  const perf = [];
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock') continue;
    const bars = g.store.dailyBarsFrom(s.symbol, 0);
    if (bars.length < 5) continue;
    perf.push({ symbol: s.symbol, name: s.name, chg: (bars[bars.length - 1].c / bars[0].o - 1) * 100, ipo: !!s.ipo });
  }
  perf.sort((a, b) => b.chg - a.chg);

  const ev = [];
  const add = (ts, kind, text) => { if (ts && text) ev.push({ ts, kind, text: String(text).slice(0, 220) }); };
  for (const e of log) {
    if (e.kind === 'policy' && /^Zentralbank (erhöht|senkt)/.test(e.text)) add(e.ts, 'cb', e.text.replace(/ \(.*$/, ''));
    else if (e.kind === 'policy' && /^In Kraft getreten:/.test(e.text)) add(e.ts, 'law', e.text.replace(/ \(Haushalt.*$/, ''));
    else if (e.kind === 'politics' && /Koalition aus|Misstrauensvotum/.test(e.text)) add(e.ts, 'politics', e.text.replace(/\. Koalitionsvertrag:.*$/, ''));
    else if (e.kind === 'season' && /^Szenario dieser Saison/.test(e.text) && !e.text.includes(SCENARIOS.normal.title)) add(e.ts, 'scenario', e.text.replace(/ – .*$/, ''));
    else if (e.kind === 'macro' && /Schock|Pipeline|Kältewelle|Lieferausfall|Rekord|Mehrjahres/i.test(e.text)) add(e.ts, 'macro', e.text);
    else if (e.kind === 'halt' && /Marktweit/i.test(e.text)) add(e.ts, 'halt', e.text);
  }
  for (const h of g.gov.history ?? []) if (h.kind === 'election') add(h.ts, 'election', h.text);
  for (const x of g.ipo.state.history ?? []) if (x.ts) add(x.ts, 'ipo', `Börsengang: ${x.name ?? x.symbol}${x.symbol ? ` (${x.symbol})` : ''}${x.price ? ` zu ${fmt(x.price)} €` : ''}${x.cancelled ? ' – abgesagt' : ''}`);
  for (const h of (g.corp.history ?? []).slice(0, 8)) add(h.ts, 'corporate', h.title);
  for (const m of moves.slice(0, 2)) if (m.chg < -1.5) add(m.ts, 'crash', `WIBO-10 ${pct(m.chg)} an einem Tag`);
  for (const m of moves.slice(-2)) if (m.chg > 1.5) add(m.ts, 'rally', `WIBO-10 ${pct(m.chg)} an einem Tag`);
  ev.sort((a, b) => a.ts - b.ts);
  // Wahl und Regierungsbildung melden oft denselben Text
  for (let i = ev.length - 1; i > 0; i--) if (ev.slice(Math.max(0, i - 3), i).some((x) => x.text.slice(0, 60) === ev[i].text.slice(0, 60))) ev.splice(i, 1);
  // höchstens 36 Einträge, Zinsentscheide und Gesetze zuerst kürzen
  const prio = { election: 0, scenario: 0, crash: 0, rally: 0, politics: 1, cb: 1, ipo: 2, law: 2, macro: 3, corporate: 3, halt: 2 };
  let events = ev;
  if (events.length > 36) events = [...ev].sort((a, b) => (prio[a.kind] ?? 3) - (prio[b.kind] ?? 3)).slice(0, 36).sort((a, b) => a.ts - b.ts);

  const quarters = [...g.stocks.values()].filter((s) => s.kind === 'stock').reduce((a, s) => a + (s.fund?.quarters?.length ?? 0), 0);
  const m = g.econ.publicMacro?.() ?? {};
  return {
    mood, moodTitle: YEAR_MOODS[mood]?.title ?? mood, phases: plan.map((id) => SCENARIOS[id]?.title ?? id),
    series, events,
    stats: {
      wiboStart: vals[0] ?? null, wiboEnd: vals[vals.length - 1] ?? null, wiboChg: vals.length ? (vals[vals.length - 1] / vals[0] - 1) * 100 : null,
      wiboHigh: vals.length ? Math.max(...vals) : null, wiboLow: vals.length ? Math.min(...vals) : null, maxDrawdown: maxDd * 100,
      rate: g.macro.rate, inflation: m.inflation ?? g.macro.inflation ?? null, gdp: m.gdp ?? g.macro.gdp ?? null,
      quarters, agms: g.agm.state.history?.length ?? 0, ipos: g.ipo.state.listed?.length ?? 0,
      laws: log.filter((e) => e.kind === 'policy' && /^In Kraft getreten:/.test(e.text)).length, elections: (g.gov.history ?? []).filter((h) => h.kind === 'election').length,
      cbMoves: log.filter((e) => e.kind === 'policy' && /^Zentralbank (erhöht|senkt)/.test(e.text)).length,
      cbMeetings: log.filter((e) => e.kind === 'policy' && /^Zentralbank /.test(e.text)).length,
      ratingChanges: g.credit.history?.length ?? 0, stocks: perf.length,
      best: perf.slice(0, 3), worst: perf.slice(-3).reverse(),
      coalition: g.gov.coalition ? g.gov.coalition.parties.map((id) => g.gov.party(id)?.short).filter(Boolean).join('/') : null,
    },
  };
}

/** Rückblick „Das Börsenjahr <Jahr>“ als Nachrichten (ohne Kurswirkung) */
function retrospective(g, pv) {
  const st = pv.stats;
  const year = new Date(Date.now()).getFullYear();
  const out = [];
  if (st.wiboEnd) {
    out.push(`Das Börsenjahr ${year}: WIBO-10 schließt bei ${Math.round(st.wiboEnd).toLocaleString('de-DE')} Punkten (${pct1(st.wiboChg)}), Jahreshoch ${Math.round(st.wiboHigh).toLocaleString('de-DE')}, größter Rückschlag ${pct1(st.maxDrawdown)}`);
  }
  out.push(`Rückblick ${year}: Leitzins zum Jahresende bei ${fmt(st.rate)} % – ${st.cbMoves ? `${st.cbMoves} Zinsschritt${st.cbMoves === 1 ? '' : 'e'} in ${st.cbMeetings} Sitzungen` : 'die Zentralbank hielt still'}`);
  if (st.elections) out.push(`Rückblick ${year}: Parlamentswahl in Wiborien${st.coalition ? ` – regiert wird von ${st.coalition}` : ''}; ${st.laws} Gesetz${st.laws === 1 ? '' : 'e'} in Kraft getreten`);
  if (st.best.length) out.push(`Rückblick ${year}: Gewinner des Jahres ${st.best.map((x) => `${x.name} (${pct1(x.chg)})`).join(', ')} – Verlierer ${st.worst.map((x) => `${x.name} (${pct1(x.chg)})`).join(', ')}`);
  out.push(`Rückblick ${year}: ${st.quarters} Quartalsberichte, ${st.agms} Hauptversammlungen, ${st.ipos} Börsengänge, ${st.ratingChanges} Ratingänderungen`);
  return out;
}

// ======================================================================= Steuerung im Server (Hauptthread)
/**
 * Steuerung im laufenden Server: startet den Worker, hält Fortschritt und Vorschau, übernimmt das Ergebnis.
 * Zustände: idle → running → ready → (applying →) idle; error bei Fehlern.
 */
export class Prehistory {
  /** @param {import('./game.js').Game} game @param {{onReload?: Function, workerUrl?: URL}} opt */
  constructor(game, { onReload, workerUrl } = {}) {
    this.game = game;
    this.onReload = onReload ?? (() => {});
    this.workerUrl = workerUrl ?? new URL('./prehistory-worker.js', import.meta.url);
    this.state = 'idle';
    this.progress = null;
    this.result = null;
    this.error = null;
    this.worker = null;
    this.dir = null;
    this.mood = 'gemischt';
    this.startedAt = 0;
    this.by = null;
    this.lastApplied = null;
    this.timer = null;
    this.waiters = [];
  }

  view() {
    return {
      state: this.state, progress: this.progress, error: this.error, mood: this.mood, moods: moodList(), by: this.by, startedAt: this.startedAt,
      result: this.result ? { ...this.result, retro: this.result.retro } : null, confirmText: CONFIRM_TEXT, maintenance: this.game.maintenance,
      plan: (() => { const d = planDays(Date.now(), settings.game.timezone); return { days: d.length, from: d[0]?.iso, to: d[d.length - 1]?.iso }; })(),
      lastApplied: this.lastApplied, coarseTicks: COARSE_TICKS, fullDays: FULL_DAYS,
    };
  }

  #check(confirm) {
    if (String(confirm ?? '').trim() !== CONFIRM_TEXT) throw new Error(`Bitte zur Bestätigung „${CONFIRM_TEXT}“ eintippen`);
  }

  #maintenance(on) {
    const g = this.game;
    g.maintenance = on ? { text: MAINTENANCE_TEXT, since: g.maintenance?.since ?? Date.now() } : null;
    g.broadcast({ type: 'maintenance', maintenance: g.maintenance });
  }

  /** auf das Ende der laufenden Simulation warten (Tests) */
  wait() { return this.state === 'running' ? new Promise((res) => this.waiters.push(res)) : Promise.resolve(this.view()); }
  #settle() { const w = this.waiters.splice(0); for (const f of w) f(this.view()); }

  /**
   * Simulation starten (oder neu würfeln). Bestätigungstext nötig. Optionen limit/coarse/full nur für Tests.
   * @param {{name: string}} actor
   */
  start(actor, { confirm, mood, seed, limit = null, coarse, full } = {}) {
    this.#check(confirm);
    if (this.state === 'applying') throw new Error('Die Übernahme läuft gerade');
    this.#stopWorker();
    this.#cleanDir();
    this.mood = Object.hasOwn(YEAR_MOODS, mood) ? mood : 'gemischt';
    this.state = 'running';
    this.error = null;
    this.result = null;
    this.by = actor?.name ?? null;
    this.startedAt = Date.now();
    this.dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-vorjahr-'));
    const days = planDays(Date.now(), settings.game.timezone, limit);
    this.progress = { done: 0, total: days.length, date: days[0]?.iso ?? null };
    // Kein Handelsstopp während Rechnung und Vorschau: das Spiel läuft weiter, pausiert wird nur beim Übernehmen
    const cfg = simSettings();
    const s = Number.isFinite(seed) ? seed >>> 0 : (Math.random() * 2 ** 32) >>> 0;
    const worker = new Worker(this.workerUrl, {
      workerData: { dir: this.dir, cfg: cfg.game, news: cfg.news, seed: s, mood: this.mood, now: Date.now(), limit, coarse, full },
      env: { ...process.env, DATA_DIR: this.dir, TIME_MODE: cfg.game.timeMode, NODE_ENV: 'test', NEWS_FEEDS: '' },
      resourceLimits: { maxOldGenerationSizeMb: 768 },
    });
    this.worker = worker;
    worker.on('message', (m) => {
      if (worker !== this.worker) return;
      if (m.type === 'progress') this.progress = m.progress;
      else if (m.type === 'done') {
        this.result = m.result;
        this.state = 'ready';
        this.worker = null;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => { if (this.state === 'ready') { this.discard(null, 'Vorschau verfallen'); } }, READY_TTL);
        this.timer.unref?.();
        this.#settle();
      } else if (m.type === 'error') this.#fail(m.message);
    });
    worker.on('error', (e) => { if (worker === this.worker) this.#fail(e.message); });
    worker.on('exit', (code) => { if (worker === this.worker && this.state === 'running') this.#fail(`Simulation beendet (Code ${code})`); });
    this.game.store.audit(actor?.name ?? 'System', 'prehistoryStart', { mood: this.mood, seed: s, days: days.length });
    return this.view();
  }

  #fail(msg) {
    this.state = 'error';
    this.error = String(msg ?? 'Fehler').slice(0, 300);
    this.worker = null;
    this.#cleanDir();
    this.#maintenance(false);
    console.warn('[vorjahr]', this.error);
    this.#settle();
  }

  #stopWorker() {
    const w = this.worker;
    this.worker = null;
    if (w) w.terminate().catch(() => {});
  }

  #cleanDir() {
    if (this.dir) { try { fs.rmSync(this.dir, { recursive: true, force: true }); } catch { /* egal */ } }
    this.dir = null;
  }

  /** Vorschau verwerfen bzw. laufende Simulation abbrechen – Wartung endet, das Spiel läuft unverändert weiter */
  discard(actor, reason = 'verworfen') {
    if (this.state === 'applying') throw new Error('Die Übernahme läuft gerade');
    this.#stopWorker();
    this.#cleanDir();
    clearTimeout(this.timer);
    const was = this.state;
    this.state = 'idle';
    this.result = null;
    this.progress = null;
    if (this.game.maintenance) this.#maintenance(false);
    if (was !== 'idle') this.game.store.audit(actor?.name ?? 'System', 'prehistoryDiscard', { reason });
    this.#settle();
    return this.view();
  }

  /**
   * Ergebnis übernehmen (synchron, damit kein Spieltakt dazwischenkommt).
   * @returns {{backup: string, day: number, season: number}}
   */
  apply(actor, { confirm, dissolveFirms = false } = {}) {
    this.#check(confirm);
    if (this.state !== 'ready' || !this.result || !this.dir) throw new Error('Keine fertige Vorschau zum Übernehmen');
    const g = this.game;
    const tz = settings.game.timezone;
    const plan = planDays(Date.now(), tz);
    if (plan[plan.length - 1]?.iso !== this.result.endDate) throw new Error('Die Vorschau ist veraltet (seitdem ist ein Handelstag vergangen) – bitte neu würfeln');
    this.state = 'applying';
    this.#maintenance(true);
    let backup;
    try {
      g.flush(true);
      backup = g.store.backup(`${PROTECTED}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}`);
    } catch (e) {
      this.state = 'ready';
      throw new Error(`Sicherung fehlgeschlagen – nichts geändert (${e.message})`);
    }
    // ab hier: Spielstand wird ersetzt
    const liveSeason = g.season.n;
    g.resetAccountsForRestart();
    g.flush(true);
    const live = g.metaSnapshot();
    const sim = new Store(this.dir);
    let simMeta, bars;
    try { simMeta = sim.load().meta; bars = sim.allBars(); } finally { sim.close(); }
    const now = Date.now();
    const meta = mergeMeta({ ...live, story: g.story?.snapshot?.() }, simMeta, { season: liveSeason + 1, now, seasonDays: settings.game.seasonDays, seasonLen: seasonMs(settings.game), retro: this.result.retro, actor: actor?.name, keepFirms: !dissolveFirms });
    g.store.replaceMarket({ meta, bars });
    g.reload();
    // Spielerfirmen: übernommen und neu bewertet – oder auf Wunsch der Spielleitung aufgelöst (Einlagen zurück)
    let firms = 0;
    try { firms = dissolveFirms ? g.firm?.dissolveAll?.() ?? 0 : g.firm?.afterRestart?.() ?? 0; } catch (e) { console.warn('[vorjahr/firmen]', e.message); }
    // Saisonrückblick und Wochenrückblick: Indexstand zum Saisonstart ist der Stand jetzt (nicht der erste Schluss danach
    // und nicht der Wochenbeginn der simulierten Welt) – sonst stünde der WIBO-10 im Rückblick bei ±0 %
    try { g.review.onSeasonStart(); } catch (e) { console.warn('[vorjahr/rückblick]', e.message); }
    // Merklisten: Werte, die es nach dem Neuaufsetzen nicht mehr gibt, entfernen
    for (const p of g.players.values()) {
      if (p.watch?.length) p.watch = p.watch.filter((s) => g.stocks.has(s));
      g.markDirty(p);
    }
    g.metaDirty = true;
    g.flush(true);
    const detail = { backup, mood: this.result.mood, seed: this.result.seed, days: this.result.days, from: this.result.startDate, to: this.result.endDate, season: g.season.n, wibo10: Math.round(g.index().value), firms, firmsDissolved: !!dissolveFirms };
    g.store.audit(actor?.name ?? 'System', 'prehistoryApply', detail);
    this.lastApplied = { ts: now, ...detail };
    this.#cleanDir();
    clearTimeout(this.timer);
    this.state = 'idle';
    this.result = null;
    this.progress = null;
    g.maintenance = null;
    try { this.onReload(); } catch (e) { console.warn('[vorjahr]', e.message); }
    g.broadcast({ type: 'reload', reason: 'prehistory', text: `Die Börse wurde neu aufgesetzt – Saison ${g.season.n} beginnt.` });
    this.#settle();
    return detail;
  }
}

/**
 * Meta zusammenführen: Markt, Wirtschaft, Politik und Unternehmen aus der Simulation; was Spielern gehört
 * (Clans, Rivalen, Ruhmeshalle, Battle-/Turnierhistorie, Spielerparteien, Analysten-Ruf, Tippspiel-Punkte) aus dem Live-Spiel.
 */
export function mergeMeta(live, sim, { season, now, seasonDays, seasonLen = seasonDays * DAY, retro = [], actor = null, keepFirms = true }) {
  const out = { ...sim };
  carryFirms(live, sim, out, { keepStocks: keepFirms });
  for (const k of ['bat', 'prog', 'clubs', 'tour', 'rivals']) if (live[k] !== undefined) out[k] = live[k];
  // die neue Welt beginnt mit einer Wahlsaison (Legislatur zwei Saisons, government.js TERM_SEASONS); Halbzeitbilanz der Vorwelt zählt nicht
  out.gov = { ...sim.gov, parties: live.gov?.parties ?? [], election: null, termAnchor: season, midterm: null };
  out.analyses = { ...(live.analyses ?? {}), list: (live.analyses?.list ?? []).map((a) => (a.status === 'open' ? { ...a, status: 'void' } : a)) };
  out.predict = { ...(live.predict ?? {}), questions: [] };
  out.after = { ...(live.after ?? {}), weekKey: sim.after?.weekKey ?? null, weekStartIndex: sim.after?.weekStartIndex ?? null, lastWeekly: sim.after?.lastWeekly ?? null };
  out.ex = { nextCondId: Math.max(live.ex?.nextCondId ?? 1, sim.ex?.nextCondId ?? 1), marketHaltLevel: 0 };
  // Firmengeschichten: Vorlagen der neuen Welt, vorhandene Geschichten gleichnamiger Firmen bleiben (story.js)
  if (live.story || sim.story) out.story = mergeStories(live.story, sim.story); else delete out.story;
  const sc = SCENARIOS.normal;
  const news = retro.map((title, i) => ({
    id: `vorjahr-${now}-${i}`, title, source: 'Jahresrückblick', url: null, real: false, sentiment: 0, sectors: [], ts: now - i,
    analysis: { by: 'regeln', topics: {}, sectorImpact: {}, strength: 0, reasons: [] },
  }));
  const ev = { kind: 'season', text: `Die Börse wurde neu aufgesetzt${actor ? ` (${actor})` : ''} – Saison ${season} beginnt, alle Depots starten mit Startkapital`, ts: now };
  out.core = {
    ...sim.core, season: { n: season, startedAt: now, endsAt: now + seasonLen, scenario: { id: 'normal', title: sc.title, desc: sc.desc, done: [] } },
    turboEpoch: live.core?.turboEpoch ?? now, news: [...news, ...(sim.core?.news ?? [])].slice(0, 60), events: [ev, ...(sim.core?.events ?? [])].slice(0, 100),
    cases: live.core?.cases ?? [],
  };
  return out;
}

/**
 * Spielerfirmen beim Neuaufsetzen mitnehmen (firm.js): Die Firmen gehören den Spielern, nicht der simulierten Welt.
 * Startups (Schattenaktie im Firmenstand) wandern immer mit; notierte Firmen samt Aktie (Stammdaten, Unternehmenszahlen,
 * Logo) nur mit keepStocks – sonst löst game.firm.dissolveAll() sie nach dem Neuladen auf. Handelstage werden auf den
 * neuen Kalender verschoben (out.firm.dayShift, firm.js); Kurse bewertet firm.afterRestart() neu.
 */
export function carryFirms(live, sim, out, { keepStocks = true } = {}) {
  const lf = live?.firm;
  if (!lf?.list?.length) return out;
  const shift = (sim.core?.day ?? 0) - (live.core?.day ?? 0);
  out.firm = { ...lf, seasonCount: { season: 0, n: 0 }, dayShift: shift };
  if (!keepStocks) return out;
  const taken = new Set([...Object.keys(sim.stocks ?? {}), ...(sim.ipo?.listed ?? []).map((x) => x.symbol)]);
  out.ipo = { ...(sim.ipo ?? {}), listed: [...(sim.ipo?.listed ?? [])] };
  out.stocks = { ...(sim.stocks ?? {}) };
  out.marks = { ...(sim.marks ?? {}), bySym: { ...(sim.marks?.bySym ?? {}) } };
  const usedMarks = new Set(Object.values(out.marks.bySym));
  const sh = (o, k) => { if (o && Number.isFinite(o[k])) o[k] += shift; };
  for (const pf of lf.list) {
    if (pf.status !== 'listed') continue;
    const def = (live.ipo?.listed ?? []).find((x) => x.symbol === pf.symbol);
    const st = live.stocks?.[pf.symbol];
    if (!def || !st || st.delisted || taken.has(pf.symbol)) continue;   // Kürzel in der neuen Welt vergeben: firm.afterRestart löst auf
    out.ipo.listed.push(def);
    const fund = st.fund ? JSON.parse(JSON.stringify(st.fund)) : null;
    if (fund) {
      for (const k of ['nextEarningsDay', 'divAccStart', 'exDivDay']) sh(fund, k);
      for (const q of fund.quarters ?? []) sh(q, 'day');
      for (const b of fund.bsHist ?? []) sh(b, 'day');
      if (fund.cr) { sh(fund.cr, 'since'); for (const h of fund.cr.hist ?? []) sh(h, 'day'); }
      fund.policy = [];        // Gesetze der alten Welt gelten nicht mehr
      fund.pre = null;
    }
    const { mmState, volaEndsAt, eveImp, qd, control, ...rest } = st;
    out.stocks[pf.symbol] = { ...rest, fund, candles: [] };
    const mk = live.marks?.bySym?.[pf.symbol];
    if (mk && !usedMarks.has(mk)) { out.marks.bySym[pf.symbol] = mk; usedMarks.add(mk); }
    taken.add(pf.symbol);
  }
  return out;
}
