// Weitere Seiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   kurse        Kursbilder der größten Depotwerte und der Merkliste (Tag aus Minutenkerzen, 1 Woche/1 Monat aus Tagesbalken)
//   gross        Großanzeige: ein einziger Wert riesig (Depotwert oder ein Kürzel)
//   battle       Battle live – nur sichtbar, solange der Spieler in einem laufenden Battle ist (pageVisible)
//   abendhandel  Abend- und Wochenendhandel – nur sichtbar außerhalb der Börsenzeit (pageVisible)
// Dazu die Anzeige-Einstellungen je Spieler (p.eink.view: QR-Codes, Zeitraum und Füllung der Kursbilder, Großanzeige) und
// der QR-Code je Seite (Deep-Link mit Hash-Route ins Spiel).
//
// Grundsätze wie in pages.js: Das Modell enthält alles, was auf dem Bild steht, und ist bei unveränderten Daten gleich
// (Hash = ETag). Laufende Uhrzeiten und Countdowns stehen unter den Schlüsseln `clock` bzw. `countdown` – die wertet
// devices.js (material) nie als wesentliche Änderung; Countdowns sind höchstens minutengenau (über einer Stunde auf 10
// Minuten gerundet). Keine Kurse ohne Handel: außerhalb des Handels Schlusskurs, außerbörslicher Kurs (s.ah) oder
// vorbörsliche Indikation, jeweils gekennzeichnet (offex.js).
import { qrMatrix } from '../../public/js/qr.js';
import { textWidth, fit, wrap } from './fontmetrics.js';
import { indication, preMarket, afterView, dayChangePct, sessionChangePct } from '../offex.js';
import { weekVisible } from './morepages.js';
import {
  K, D, L, WH, PX, RX, CW, num, sgn, pct, eur, hm, wd, sameDay, when, LIVE_PHASES, r2, countdown, T, R, Ln, delta, bar, marketStatus,
} from './pages.js';

/** Seiten dieses Moduls (alle ab Werk aus) und die, die nur zeitweise erscheinen */
export const LIVE_PAGE_IDS = ['kurse', 'gross', 'battle', 'abendhandel'];
export const CONDITIONAL_PAGES = ['battle', 'abendhandel', 'chef', 'woche'];

const p2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);

// ---------------------------------------------------------------- Anzeige-Einstellungen (p.eink.view)
export const CHART_RANGES = { tag: 'Tag (Minutenkerzen)', woche: '1 Woche (Tagesschluss)', monat: '1 Monat (Tagesschluss)' };
/** Nachtbild in der Nachtruhe (eink/morepages.js): Tagesfazit (Vorgabe) oder Morgen-Briefing */
export const NIGHT_IMAGES = { fazit: 'Tagesfazit', briefing: 'Morgen-Briefing' };
/** Vorgaben: QR-Codes an, Kursbilder vom Tag mit gerasterter Fläche, Großanzeige = Depotwert, Nachtbild Tagesfazit, Urkunden an */
export function viewPrefs(p) {
  const v = p?.eink?.view ?? {};
  return {
    qr: v.qr !== false, fill: v.fill !== false, range: Object.hasOwn(CHART_RANGES, v.range) ? v.range : 'tag',
    big: typeof v.big === 'string' && /^[A-Z0-9.-]{1,16}$/.test(v.big) ? v.big : 'depot',
    night: Object.hasOwn(NIGHT_IMAGES, v.night) ? v.night : 'fazit', award: v.award !== false,
  };
}
/** Einstellungen ändern ({qr, fill, range, big, night, award}; fehlende bleiben) – big: 'depot' oder ein gelistetes Kürzel */
export function setViewPrefs(g, p, { qr, fill, range, big, night, award } = {}) {
  const next = { ...viewPrefs(p) };
  if (qr !== undefined) { if (typeof qr !== 'boolean') throw new Error('QR-Codes: an oder aus'); next.qr = qr; }
  if (fill !== undefined) { if (typeof fill !== 'boolean') throw new Error('Füllung: an oder aus'); next.fill = fill; }
  if (night !== undefined) { if (!Object.hasOwn(NIGHT_IMAGES, night)) throw new Error('Unbekanntes Nachtbild'); next.night = night; }
  if (award !== undefined) { if (typeof award !== 'boolean') throw new Error('Urkunde: an oder aus'); next.award = award; }
  if (range !== undefined) {
    if (!Object.hasOwn(CHART_RANGES, range)) throw new Error('Unbekannter Zeitraum für die Kursbilder');
    next.range = range;
  }
  if (big !== undefined && big !== null) {
    const b = String(big).trim();
    if (!b || b === 'depot') next.big = 'depot';
    else {
      const sym = b.toUpperCase();
      const s = /^[A-Z0-9.-]{1,16}$/.test(sym) ? g.stocks.get(sym) : null;
      if (!s || s.delisted) throw new Error(`Unbekanntes Kürzel „${b.slice(0, 16)}“`);
      next.big = sym;
    }
  }
  p.eink = { ...(p.eink ?? {}), view: next };
  g.markDirty?.(p);
  return viewPrefs(p);
}
/** Auswahl für die Großanzeige im Spiel: Depotwerte (nach Wert) und Merkliste, dazu das gewählte Kürzel */
export function viewChoices(g, p) {
  const ok = (sym) => { const s = g.stocks?.get(sym); return !!s && !s.delisted; };
  const val = (sym) => Math.abs((p.positions?.[sym]?.qty ?? 0) * (g.stocks.get(sym)?.last ?? 0));
  const depot = Object.entries(p.positions ?? {}).filter(([sym, x]) => x && x.qty !== 0 && ok(sym)).map(([sym]) => sym).sort((a, b) => val(b) - val(a));
  const cur = viewPrefs(p).big;
  const syms = [...new Set([...depot, ...(p.watch ?? []).filter(ok), ...(cur !== 'depot' && ok(cur) ? [cur] : [])])].slice(0, 40);
  return syms.map((sym) => ({ sym, name: String(g.stocks.get(sym)?.name ?? '').slice(0, 60), held: depot.includes(sym) }));
}
/** Zählung für den Diagnose-Export (diagsections.js, Abschnitt infomonitorAnsicht) – ohne Spieler und ohne Kürzel */
export function viewDiag(g) {
  const out = { spielerMitAuswahl: 0, qrAus: 0, flaecheAus: 0, zeitraum: { tag: 0, woche: 0, monat: 0 }, gross: { depot: 0, wert: 0 }, seiten: {} };
  for (const p of g.players?.values?.() ?? []) {
    if (!p?.eink) continue;
    if (p.eink.view) {
      out.spielerMitAuswahl++;
      const v = viewPrefs(p);
      if (!v.qr) out.qrAus++;
      if (!v.fill) out.flaecheAus++;
      out.zeitraum[v.range]++;
      out.gross[v.big === 'depot' ? 'depot' : 'wert']++;
    }
    for (const id of Array.isArray(p.eink.pages) ? p.eink.pages : []) if (LIVE_PAGE_IDS.includes(id)) out.seiten[id] = (out.seiten[id] ?? 0) + 1;
  }
  return out;
}

// ---------------------------------------------------------------- Sichtbarkeit
/**
 * Battle live nur im laufenden Battle, Abend- & Wochenendhandel nur außerhalb der Börsenzeit (geschlossen oder Vorbörse),
 * Chefbüro nur mit eigener Firma (Gründer oder Mitgründer), Wochenrückblick nur nach dem letzten Handelsschluss der Woche bis
 * zur nächsten Vorbörse (morepages.js weekVisible)
 */
export function pageVisible(g, p, id) {
  if (id === 'woche') return weekVisible(g);
  if (id === 'battle') { try { return !!g.bat?.active?.(p.id); } catch { return false; } }
  if (id === 'chef') { try { return !!g.firm?.firmOf?.(p.id); } catch { return false; } }
  if (id === 'abendhandel') return !LIVE_PHASES.includes(g.market?.phase);
  return true;
}
/** Eingeschaltete Seiten, die gerade erscheinen (Reihenfolge bleibt); nie leer */
export function visiblePages(g, p, pages) {
  const v = pages.filter((id) => pageVisible(g, p, id));
  return v.length ? v : [pages.find((id) => !CONDITIONAL_PAGES.includes(id)) ?? 'markt'];
}

// ---------------------------------------------------------------- QR-Code je Seite (Deep-Link ins Spiel)
/** Hash-Route je Seite (pwacore.js navTarget, app.js öffnet den Bereich beim Start) */
export const QR_HASH = {
  markt: 'markt', meldungen: 'news', firma: 'gruender', aufgaben: 'fortschritt', merkliste: 'handeln', briefing: 'heute', nacht: 'heute',
  abend: 'depot', benachrichtigungen: 'post', kurse: 'depot', gross: 'depot', battle: 'battles', abendhandel: 'handeln', bedienung: 'hilfe', gesten: 'hilfe',
  boersennews: 'news', chef: 'gruender', termine: 'termine', rangliste: 'fortschritt', depotdetail: 'depot', woche: 'depot', urkunde: 'fortschritt', heute: 'kompakt',
};
// Adresse des Spiels je Spieler: so, wie das Gerät den Server erreicht (Host seiner Anfrage, routes/eink.js) – nur im Speicher
const BASES = new Map();
const BASE_RE = /^https?:\/\/[A-Za-z0-9.:[\]-]{1,200}$/;
/** Adresse merken; weak = nur, wenn noch keine bekannt ist (Vorschau im Browser) */
export function rememberBase(pid, url, { weak = false } = {}) {
  const u = String(url ?? '').replace(/\/+$/, '');
  if (!pid || !BASE_RE.test(u) || (weak && BASES.has(pid))) return;
  if (BASES.get(pid) === u) return;
  BASES.delete(pid);
  BASES.set(pid, u);
  while (BASES.size > 5000) BASES.delete(BASES.keys().next().value);
}
/** Link des QR-Codes einer Seite oder null (abgeschaltet, Adresse unbekannt) */
export function qrLink(p, id, data) {
  if (!viewPrefs(p).qr) return null;
  const base = BASES.get(p.id);
  if (!base) return null;
  const h = id === 'gross' && data?.mode === 'wert' && data.sym ? `firma/${data.sym}` : QR_HASH[id] ?? 'heute';
  return `${base}/#${h}`;
}
const QR_CACHE = new Map();
/** QR-Code unten rechts (Modul 3 Pixel, ganzzahlig = scharfe Kanten): {svg, x, y, size} oder null */
export function qrBlock(url, right, bottom) {
  if (!url) return null;
  let m = QR_CACHE.get(url);
  if (m === undefined) {
    try { m = qrMatrix(url).modules; } catch { m = null; }
    QR_CACHE.set(url, m);
    while (QR_CACHE.size > 500) QR_CACHE.delete(QR_CACHE.keys().next().value);
  }
  if (!m) return null;
  const n = m.length, mod = 3, size = n * mod, x = right - size, y = bottom - size;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (m[r][c]) d += `M${x + c * mod} ${y + r * mod}h${mod}v${mod}h-${mod}z`;
  return { svg: `<path d="${d}" fill="${K}" shape-rendering="crispEdges"/>`, x, y, size };
}

// ---------------------------------------------------------------- Kursbild (Modell)
const SLOTS = 96;   // höchstens so viele Punkte je Kursbild (Bildbreite ≈ 400 Pixel)
function thin(line, max = SLOTS) {
  if (line.length <= max) return line;
  const step = Math.ceil(line.length / max);
  return line.filter((_, i) => i % step === 0 || i === line.length - 1);
}
function chartFinish(range, line, slots, first, ref) {
  const ok = line.filter(Number.isFinite);
  return {
    range, line: ok, slots: Math.max(slots, ok.length), first, ref: Number.isFinite(ref) && ref > 0 ? r2(ref) : null,
    hi: ok.length ? Math.max(...ok) : null, lo: ok.length ? Math.min(...ok) : null, last: ok.at(-1) ?? null,
  };
}
/**
 * Kursbild eines Werts. range 'tag': Minutenkerzen der (letzten) Börsensitzung auf festem Zeitraster (Eröffnung bis Schluss,
 * SLOTS Fächer – im Handel füllt sich das Bild von links), gestrichelt der Vortagesschluss. 'woche'/'monat': Tagesschlusskurse
 * (chartrange.js), gestrichelt der Schluss vor dem Zeitraum. Krypto (rund um die Uhr): die letzten 24 Stunden.
 * @returns {{range: string, line: number[], slots: number, first: number, ref: number|null, hi: number|null, lo: number|null, last: number|null}}
 */
export function chartOf(g, s, range = 'tag', live = LIVE_PHASES.includes(g.market?.phase)) {
  if (range === 'woche' || range === 'monat') {
    let bars = [], base = null;
    try { const r = g.chartRange(s.symbol, range === 'woche' ? '1W' : '1M'); bars = r.bars ?? []; base = r.base; } catch { bars = []; }
    const line = thin(bars.map((b) => r2(b.c)).filter(Number.isFinite));
    return chartFinish(range, line, line.length, 0, base);
  }
  if (s.allDay) {
    const all = (s.candles ?? []).filter((c) => Number.isFinite(c.c));
    const end = all.at(-1)?.t ?? 0;
    const line = thin(all.filter((c) => c.t >= end - 86_400_000).map((c) => r2(c.c)));
    return chartFinish('tag', line, line.length, 0, null);
  }
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  const from = g.market?.openedAt || 0;
  const to = live ? pv.closeAt || 0 : g.market?.lastCloseAt || 0;
  // Vortagesschluss: in der Vorbörse eines neuen Tags ist prevClose schon der Schluss der gezeigten Sitzung
  const ref = g.market?.phase === 'preopen' ? null : s.prevClose;
  if (!(from > 0 && to > from)) return chartFinish('tag', [], SLOTS, 0, ref);
  const cms = Number(g.cfg?.candleMs) || 60_000;
  const span = (to - from) / SLOTS;
  const vals = new Array(SLOTS).fill(null);
  for (const c of s.candles ?? []) {
    if (!Number.isFinite(c.c) || c.t < from - cms || c.t > to + 60_000) continue;
    vals[Math.max(0, Math.min(SLOTS - 1, Math.floor((c.t - from) / span)))] = c.c;
  }
  const first = vals.findIndex((v) => v !== null);
  if (first < 0) return chartFinish('tag', [], SLOTS, 0, ref);
  let last = SLOTS - 1;
  while (vals[last] === null) last--;
  for (let i = first + 1; i <= last; i++) if (vals[i] === null) vals[i] = vals[i - 1];   // Lücken: letzter Kurs bleibt
  return chartFinish('tag', vals.slice(first, last + 1).map(r2), SLOTS, first, ref);
}

// ---------------------------------------------------------------- Modelle
const isLive = (g) => LIVE_PHASES.includes(g.market?.phase);
const held = (p, sym) => { const q = p.positions?.[sym]?.qty ?? 0; return q > 0 ? 'Depot' : q < 0 ? 'Short' : ''; };
const okSym = (g, sym) => { const s = g.stocks?.get(sym); return !!s && !s.delisted; };
/** Depotwerte nach Wert (long und short) */
function depotSyms(g, p, filter = () => true) {
  const val = (sym) => Math.abs((p.positions?.[sym]?.qty ?? 0) * (g.stocks.get(sym)?.last ?? 0));
  return Object.entries(p.positions ?? {}).filter(([sym, x]) => x && x.qty !== 0 && okSym(g, sym) && filter(g.stocks.get(sym))).map(([sym]) => sym).sort((a, b) => val(b) - val(a));
}

export const KURSE_ROWS = 4;
/** Kurse: bis zu 4 Kursbilder – die größten Depotwerte (höchstens 2, wenn auch die Merkliste Werte hat) und die Merkliste */
function kurseModel(g, p, now) {
  const vp = viewPrefs(p);
  const live = isLive(g), pre = preMarket(g);
  const depot = depotSyms(g, p);
  const watch = (p.watch ?? []).filter((x) => okSym(g, x) && !depot.slice(0, 2).includes(x));
  const all = [...new Set([...depot, ...(p.watch ?? []).filter((x) => okSym(g, x))])];
  const pick = [...new Set([...depot.slice(0, watch.length ? 2 : KURSE_ROWS), ...watch, ...depot])].slice(0, KURSE_ROWS);
  const items = pick.map((sym) => {
    const s = g.stocks.get(sym);
    const ah = !live ? afterView(s) : null;
    const ind = pre ? indication(g, s) : null;
    return {
      sym, name: String(s.name ?? '').slice(0, 60), held: held(p, sym), unit: s.kind === 'bond' ? '' : '€',
      px: r2(s.last), ch: p2(dayChangePct(s)), tag: live || s.allDay ? '' : ah ? 'außerb.' : 'Schluss',
      close: ah ? r2(s.close) : null, ahAt: ah && Number.isFinite(ah.ts) ? `${ah.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} ${when(ah.ts, now, g.cfg.timezone)}` : '',
      ind: ind ? { px: r2(ind.price), ch: p2(ind.change) } : null,
      chart: chartOf(g, s, vp.range, live),
    };
  });
  const tz = g.cfg.timezone;
  const lc = g.market?.lastCloseAt;
  const span = vp.range === 'woche' ? '1 Woche' : vp.range === 'monat' ? '1 Monat'
    : live ? 'Heute' : Number.isFinite(lc) && lc > 0 ? `Handelstag ${wd(lc, tz)}` : 'Letzter Handelstag';
  return { range: vp.range, fill: vp.fill, live, span, status: marketStatus(g, now), total: all.length, items };
}

/** Großanzeige: Depotwert oder ein Kürzel, mit Tagesveränderung (Basis wie im Spiel: dayBase), Uhrzeit des Stands, Börsenstatus */
function bigModel(g, p, now) {
  const tz = g.cfg.timezone;
  const vp = viewPrefs(p);
  const live = isLive(g);
  const status = marketStatus(g, now);
  const s = vp.big !== 'depot' ? g.stocks.get(vp.big) : null;
  if (s && !s.delisted) {
    const ah = !live ? afterView(s) : null;
    const ind = preMarket(g) ? indication(g, s) : null;
    const lc = g.market?.lastCloseAt;
    const kind = s.allDay ? 'Kurs rund um die Uhr' : live ? 'Börsenkurs' : ah ? `außerbörslich (${ah.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'})` : 'Schlusskurs';
    const clock = s.allDay || live ? hm(now, tz) : ah && Number.isFinite(ah.ts) ? when(ah.ts, now, tz) : Number.isFinite(lc) && lc > 0 ? when(lc, now, tz) : '';
    return {
      mode: 'wert', sym: s.symbol, name: String(s.name ?? '').slice(0, 60), held: held(p, s.symbol), unit: s.kind === 'bond' ? '' : '€',
      px: r2(s.last), ch: p2(dayChangePct(s)), kind, clock, status, close: ah ? r2(s.close) : null,
      ind: ind ? { px: r2(ind.price), ch: p2(ind.change) } : null, chart: chartOf(g, s, 'tag', live),
    };
  }
  const pf = g.portfolio(p);
  const anyAh = !live && pf.positions.some((x) => afterView(g.stocks.get(x.symbol)));
  const top = pf.positions.slice().sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0];
  return {
    mode: 'depot', equity: Math.round(pf.equity), dayEur: Math.round(pf.dayPnL), dayPct: p2(pf.dayPnLPct), ret: p2(pf.returnPct),
    positions: pf.positions.length, top: top ? { sym: top.symbol, ch: p2(top.dayChange) } : null,
    kind: live ? 'mit Börsenkursen' : anyAh ? 'mit außerbörslichen Kursen' : 'zu Schlusskursen', clock: hm(now, tz), status,
    missing: vp.big !== 'depot' ? vp.big : null,
  };
}

/** Clan-Wochenziel „Feierabend“ (afterhours.js) oder null */
function clanGoal(g, p) {
  try {
    const c = g.after?.clanView?.(p);
    return c ? { name: String(c.name ?? '').slice(0, 40), pts: c.pts ?? 0, goal: c.goal ?? 0, done: !!c.done, mine: c.mine ?? 0 } : null;
  } catch { return null; }
}

/** Battle live: Stand, Rang, Abstand, Restzeit; dazu das Clan-Wochenziel */
function battleModel(g, p, now) {
  const tz = g.cfg.timezone;
  const clan = clanGoal(g, p);
  let bt = null;
  try { bt = g.bat?.active?.(p.id) ?? null; } catch { bt = null; }
  if (!bt) return { active: false, clan };
  const v = g.bat.view(bt, p.id);
  const meA = bt.a === p.id;
  const oppId = meA ? bt.b : bt.a;
  const opp = String((meA ? bt.bName : bt.aName) ?? g.players.get(oppId)?.name ?? 'Rivale').slice(0, 24);
  const mine = Math.round((meA ? v.aReturn : v.bReturn) * 10) / 10, theirs = Math.round((meA ? v.bReturn : v.aReturn) * 10) / 10;
  const lead = Math.round((mine - theirs) * 10) / 10;
  const end = Number.isFinite(v.endsAt) ? v.endsAt : null;
  let acct = null;
  try {
    const accId = bt.mode !== 'classic' ? (meA ? bt.aAcc : bt.bAcc) : null;
    const acc = accId ? g.battleAccounts?.get?.(accId) : null;
    if (acc) acct = Math.round(g.equity(acc));
  } catch { acct = null; }
  return {
    active: true, opp, mode: String(bt.modeName ?? 'Battle').slice(0, 40), tour: bt.tournament?.name ? String(bt.tournament.name).slice(0, 40) : '',
    points: !!bt.wkKind, mine, theirs, lead, rank: lead >= 0 ? 1 : 2, of: 2,
    countdown: end ? countdown(end - now) || 'gleich vorbei' : '', ends: end ? when(end, now, tz) : '',
    paused: bt.paused ? (Number.isFinite(bt.resumeAt) ? `Battle-Uhr ruht bis ${when(bt.resumeAt, now, tz)}` : 'Battle-Uhr ruht') : '',
    acct, clan,
  };
}

export const AH_ROWS = 5;
/** Abend- und Wochenendhandel: Market-Maker-Quote, außerbörsliche Kurse, Indikation zur Eröffnung, Countdown */
function afterModel(g, p, now) {
  const tz = g.cfg.timezone;
  const live = isLive(g);
  let pv = {};
  try { pv = g.phaseView?.() ?? {}; } catch { pv = {}; }
  const venue = live ? null : pv.after ?? null;
  const title = live ? marketStatus(g, now) : venue ? `${venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} bis ${hm(pv.afterEndsAt, tz)}` : 'Kein außerbörslicher Handel';
  const day = (ts) => (sameDay(ts, now, tz) ? '' : `${wd(ts, tz)} `);
  const preAt = g.market?.phase === 'closed' && Number.isFinite(pv.nextPreOpen) && pv.nextPreOpen > now ? pv.nextPreOpen : null;
  const openAt = !live && Number.isFinite(pv.openAt) && pv.openAt > now ? pv.openAt : null;
  const target = preAt ?? openAt;
  const next = live ? null : {
    text: [preAt ? `Vorbörse ${day(preAt)}${hm(preAt, tz)}` : '', openAt ? `Eröffnung ${preAt && sameDay(preAt, openAt, tz) ? '' : day(openAt)}${hm(openAt, tz)}` : ''].filter(Boolean).join(' · '),
    to: preAt ? 'bis zur Vorbörse' : 'bis zur Eröffnung', countdown: target ? countdown(target - now) : '',
  };
  const noCrypto = (s) => !s.allDay;
  const depot = depotSyms(g, p, noCrypto);
  const syms = [...new Set([...depot, ...(p.watch ?? []).filter((x) => okSym(g, x) && noCrypto(g.stocks.get(x)))])];
  const rows = live ? [] : syms.slice(0, AH_ROWS).map((sym) => {
    const s = g.stocks.get(sym);
    let q = null;
    try { q = g.ex.eveningQuote(s); } catch { q = null; }
    const ah = afterView(s);
    const ind = indication(g, s);
    return {
      sym, name: String(s.name ?? '').slice(0, 60), held: held(p, sym), unit: s.kind === 'bond' ? '' : '€',
      close: r2(s.close > 0 ? s.close : s.last), ch: p2(sessionChangePct(s)),
      bid: q ? r2(q.bid) : null, ask: q ? r2(q.ask) : null,
      ah: ah ? { px: r2(ah.price), ch: p2(ah.change), at: Number.isFinite(ah.ts) ? when(ah.ts, now, tz) : '' } : null,
      ind: ind ? { px: r2(ind.price), ch: p2(ind.change) } : null,
    };
  });
  return { live, venue, title, next, rows, more: live ? 0 : Math.max(0, syms.length - rows.length), total: syms.length, status: marketStatus(g, now) };
}

/** Modell einer Seite dieses Moduls */
export function liveModel(g, p, id, now) {
  return id === 'kurse' ? kurseModel(g, p, now) : id === 'gross' ? bigModel(g, p, now) : id === 'battle' ? battleModel(g, p, now) : afterModel(g, p, now);
}

// ---------------------------------------------------------------- SVG
const RASTER_ID = 'ek-raster';
/** Rastermuster für Flächen: einzelne schwarze Pixel im Abstand 4 (diagonal versetzt) – bleibt im 1-Bit-Bild erhalten */
const rasterDefs = () => `<defs><pattern id="${RASTER_ID}" width="4" height="4" patternUnits="userSpaceOnUse"><rect x="0" y="0" width="1" height="1" fill="${K}"/><rect x="2" y="2" width="1" height="1" fill="${K}"/></pattern></defs>`;

/** Markierung „DEPOT“/„SHORT“ (schwarzes Kästchen); liefert {svg, w} */
export function badge(x, yTop, text, size = 12) {
  if (!text) return { svg: '', w: 0 };
  const lbl = text.toUpperCase();
  const w = textWidth(lbl, size, { weight: 700 }) + 1.2 * lbl.length + 12;
  return { svg: `${R(x, yTop, w, size + 9, { fill: K, r: 4 })}${T(x + 6, yTop + size + 3, lbl, { size, w: 700, c: WH, ls: 1.2 })}`, w };
}
const money = (x, unit) => (Number.isFinite(x) ? `${num(x, 2)}${unit ? ` ${unit}` : ''}` : '–');

/**
 * Kursbild als scharfe 1-Bit-Linie (crispEdges) mit Achsenmarken rechts: Hoch oben, Tief unten, letzter Kurs (bzw. Schluss)
 * schwarz hinterlegt auf seiner Höhe; gestrichelt die Bezugslinie (Vortag bzw. Schluss vor dem Zeitraum); optional die
 * Fläche unter der Linie gerastert.
 */
function chartSvg(c, x, y, w, h, { fill = true, unit = '', lw = 3, labels = true, size = 16 } = {}) {
  const o = [];
  const lab = labels ? Math.max(84, Math.ceil(Math.max(textWidth(num(c.hi ?? 0, 2), size, { weight: 700 }), textWidth(num(c.lo ?? 0, 2), size, { weight: 700 })) + 22)) : 0;
  const cw = w - lab;
  if (c.line.length < 2) {
    o.push(Ln(x, y + h, x + cw, y + h, D, 1));
    o.push(T(x, y + h / 2 + 7, 'Noch kein Verlauf', { size: 17, c: D }));
    return o.join('');
  }
  const vals = c.ref !== null ? [...c.line, c.ref] : c.line;
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < Math.abs(hi) * 0.002 || hi === lo) { const e = Math.abs(hi) * 0.001 || 0.01; lo -= e; hi += e; }
  const Y = (v) => y + 4 + (1 - (v - lo) / (hi - lo)) * (h - 8);
  const X = (i) => x + ((c.first + i) / Math.max(1, c.slots - 1)) * cw;
  const pts = c.line.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
  if (fill) o.push(`${rasterDefs()}<path d="M${X(0).toFixed(1)} ${y + h} L${pts.join(' L')} L${X(c.line.length - 1).toFixed(1)} ${y + h} Z" fill="url(#${RASTER_ID})"/>`);
  o.push(Ln(x, y + h, x + cw, y + h, K, 1.5));
  if (c.ref !== null) o.push(`<line x1="${x}" y1="${Y(c.ref).toFixed(0)}" x2="${x + cw}" y2="${Y(c.ref).toFixed(0)}" stroke="${K}" stroke-width="2" stroke-dasharray="7 6" shape-rendering="crispEdges"/>`);
  o.push(`<polyline points="${pts.join(' ')}" fill="none" stroke="${K}" stroke-width="${lw}" stroke-linejoin="round" stroke-linecap="round" shape-rendering="crispEdges"/>`);
  if (!labels) return o.join('');
  // Achsenmarken: Hoch, Tief und letzter Kurs (Überdeckung vermeiden)
  const lx = x + cw + 8;
  const yHi = Y(c.hi), yLo = Y(c.lo), yLast = Y(c.last);
  const bh = size + 8;
  const boxY = Math.max(y - 2, Math.min(y + h - bh + 2, yLast - bh / 2));
  o.push(Ln(x + cw, yHi, x + cw + 5, yHi, K, 2), Ln(x + cw, yLo, x + cw + 5, yLo, K, 2));
  const hiY = Math.max(y + size - 2, yHi + size * 0.35), loY = Math.min(y + h + 4, yLo + size * 0.35);
  const clash = (ty) => ty > boxY - 2 && ty - size + 2 < boxY + bh + 2;
  if (!clash(hiY)) o.push(T(lx, hiY, num(c.hi, 2), { size, w: 600 }));
  if (!clash(loY) && c.lo !== c.hi) o.push(T(lx, loY, num(c.lo, 2), { size, w: 600 }));
  o.push(R(lx - 4, boxY, x + w - lx + 4, bh, { fill: K, r: 4 }));
  o.push(T(x + w - 4, boxY + bh - 6, num(c.last, 2), { size, w: 700, c: WH, a: 'end' }));
  return o.join('');
}

function emptyBox(y, title, lines, B) {
  const o = [];
  const ls = wrap(lines, 19, CW - 40, 5);
  const h = Math.min(B - y, 84 + ls.length * 26);
  o.push(R(PX + 1, y + 1, CW - 2, h, { stroke: D, sw: 2, r: 14 }));
  o.push(T(PX + 20, y + 48, fit(title, 26, CW - 40, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
  ls.forEach((l, i) => o.push(T(PX + 20, y + 84 + i * 26, l, { size: 19, c: D })));
  return o.join('');
}

function svgKurse(d, B) {
  const o = [];
  if (!d.items.length) {
    return emptyBox(96, 'Noch keine Werte', 'Hier erscheinen Kursbilder deiner größten Depotwerte und deiner Merkliste. Kaufe einen Wert oder merke ihn dir im Spiel unter Handel mit dem Stern.', B);
  }
  const legend = d.range === 'tag' ? `${d.span} · gestrichelt: Vortagesschluss` : `${d.span} · gestrichelt: Schluss davor`;
  const cnt = d.total > d.items.length ? `${d.items.length} von ${d.total}` : '';
  o.push(T(PX, 84, fit(legend, 16, CW - (cnt ? textWidth(cnt, 16, { weight: 600 }) + 16 : 0), { weight: 600 }), { size: 16, w: 600, c: D }));
  if (cnt) o.push(T(RX, 84, cnt, { size: 16, w: 600, c: D, a: 'end' }));
  const top = 96;
  const ph = Math.min(236, Math.floor((B - top) / d.items.length));
  d.items.forEach((it, i) => {
    const y = top + i * ph;
    o.push(Ln(PX, y, RX, y, K, 1.5));
    // Kopf: Kürzel, Markierung, Kurs; darunter Name und Veränderung
    const sw = textWidth(it.sym, 25, { weight: 700 });
    o.push(T(PX, y + 30, it.sym, { size: 25, w: 700 }));
    const price = money(it.px, it.unit);
    const pw = textWidth(price, 25, { weight: 700 });
    const bd = PX + sw + 10 + 70 < RX - pw - 16 ? badge(PX + sw + 10, y + 11, it.held) : { svg: '', w: 0 };
    o.push(bd.svg);
    o.push(T(RX, y + 30, price, { size: 25, w: 700, a: 'end' }));
    const dl = it.ch === null ? { svg: '', w: 0 } : delta(RX, y + 55, it.ch, pct(it.ch), 19, { a: 'end' });
    o.push(dl.svg);
    const tw = it.tag ? textWidth(it.tag, 15, { weight: 600 }) + 8 : 0;
    if (it.tag) o.push(T(RX - dl.w - 8, y + 55, it.tag, { size: 15, w: 600, c: D, a: 'end' }));
    o.push(T(PX, y + 55, fit(it.name, 17, CW - dl.w - tw - 24), { size: 17, c: D }));
    // außerhalb des Handels: Schluss neben dem außerbörslichen Kurs bzw. die vorbörsliche Indikation
    const parts = (withAt) => [
      it.close !== null ? `Schluss ${money(it.close, it.unit)}${withAt && it.ahAt ? ` · ${it.ahAt}` : ''}` : '',
      it.ind ? `Ind. ${money(it.ind.px, it.unit)} (${pct(it.ind.ch)})` : '',
    ].filter(Boolean).join(' · ');
    const sub = textWidth(parts(true), 16, { weight: 600 }) <= CW ? parts(true) : parts(false);
    const subH = sub ? 22 : 0;
    const cy = y + 66, chh = ph - 66 - 10 - subH;
    o.push(chartSvg(it.chart, PX, cy, CW, Math.max(30, chh), { fill: d.fill, unit: it.unit }));
    if (sub) o.push(T(PX, y + ph - 8, fit(sub, 16, CW, { weight: 600 }), { size: 16, w: 600 }));
  });
  return o.join('');
}

function svgGross(d, B) {
  const o = [];
  if (d.mode === 'depot') {
    o.push(T(PX, 100, 'DEPOTWERT', { size: 20, w: 600, c: D, ls: 1.6 }));
    if (d.missing) o.push(T(RX, 100, fit(`${d.missing} nicht verfügbar`, 16, 220), { size: 16, c: D, a: 'end' }));
  } else {
    const sw = textWidth(d.sym, 30, { weight: 700 });
    o.push(T(PX, 104, d.sym, { size: 30, w: 700 }));
    o.push(badge(PX + sw + 12, 82, d.held).svg);
    o.push(T(PX, 136, fit(d.name, 21, CW), { size: 21, c: D }));
  }
  // riesige Zahl (ganze Euro beim Depot, Kurs mit Cent beim Wert)
  const val = d.mode === 'depot' ? num(d.equity, 0) : num(d.px, 2);
  const unit = d.mode === 'depot' ? '€' : d.unit;
  let s = 156;
  const vw = (z) => textWidth(val, z, { family: 'Inter Display', weight: 700 }) + (unit ? 10 + textWidth(unit, z * 0.42, { family: 'Inter Display', weight: 700 }) : 0);
  while (s > 56 && vw(s) > CW) s -= 4;
  const by = 172 + Math.round(s * 0.74);
  o.push(T(PX - 4, by, val, { size: s, w: 700, fam: 'Inter Display' }));
  if (unit) o.push(T(PX - 4 + textWidth(val, s, { family: 'Inter Display', weight: 700 }) + 10, by, unit, { size: Math.round(s * 0.42), w: 700, fam: 'Inter Display' }));
  // Tagesveränderung
  const chv = d.mode === 'depot' ? d.dayPct : d.ch;
  let y = by + 76;
  o.push(chv === null ? T(PX, y, '–', { size: 52, w: 700 }) : delta(PX, y, chv, pct(chv), 52).svg);
  if (d.mode === 'depot') o.push(T(RX, y, `${sgn(d.dayEur, 0)} €`, { size: 32, w: 700, a: 'end' }));
  else o.push(T(RX, y, d.close !== null ? 'seit Schluss' : d.kind === 'Schlusskurs' ? 'Handelstag' : 'heute', { size: 22, c: D, a: 'end' }));
  y += 30;
  // Börsenstatus
  const bh = 58;
  o.push(R(PX, y, CW, bh, { fill: K, r: 12 }));
  o.push(T(PX + 18, y + 39, fit(d.status, 26, CW - 36, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, c: WH, fam: 'Inter Display' }));
  y += bh + 36;
  o.push(T(PX, y, fit(`${d.mode === 'depot' ? `Depot ${d.kind}` : d.kind}${d.clock ? ` · Stand ${d.clock}` : ''}`, 20, CW), { size: 20, c: D }));
  y += 32;
  if (d.mode === 'wert') {
    const sub = [d.close !== null ? `Schluss ${money(d.close, d.unit)}` : '', d.ind ? `Indikation ${money(d.ind.px, d.unit)} (${pct(d.ind.ch)})` : ''].filter(Boolean).join(' · ');
    if (sub) { o.push(T(PX, y, fit(sub, 20, CW, { weight: 700 }), { size: 20, w: 700 })); y += 32; }
    const ch = B - y - 12;
    if (ch >= 70) o.push(chartSvg(d.chart, PX, y + 4, CW, ch, { fill: true, unit: d.unit, size: 17 }));
  } else {
    o.push(Ln(PX, y, RX, y, D, 1));
    const rows = [['Seit Saisonstart', pct(d.ret)], ['Positionen', String(d.positions)]];
    if (d.top) rows.push([`Größte Position ${d.top.sym}`, pct(d.top.ch)]);
    for (const [k, v] of rows) {
      if (y + 40 > B) break;
      o.push(T(PX, y + 34, fit(k, 22, CW - 160), { size: 22 }));
      o.push(T(RX, y + 34, v, { size: 24, w: 700, a: 'end' }));
      y += 46;
      o.push(Ln(PX, y, RX, y, D, 1));
    }
  }
  return o.join('');
}

function svgBattle(d, B) {
  const o = [];
  let y;
  if (!d.active) {
    o.push(emptyBox(80, 'Kein laufendes Battle', 'Diese Seite erscheint auf dem Gerät nur, solange du in einem Battle bist. Fordere im Spiel unter Battles jemanden heraus.', B));
    y = 290;
  } else {
    const fmtv = (v) => (d.points ? `${sgn(v, 1)} Pkt.` : pct(v, 1));
    o.push(T(PX, 88, fit([d.mode, d.tour].filter(Boolean).join(' · ').toUpperCase(), 16, CW, { weight: 600 }), { size: 16, w: 600, c: D, ls: 1 }));
    o.push(T(PX, 124, fit(`Du gegen ${d.opp}`, 30, CW, { family: 'Inter Display', weight: 700 }), { size: 30, w: 700, fam: 'Inter Display' }));
    // Rang groß, rechts der Abstand
    o.push(T(PX - 4, 236, `${d.rank}.`, { size: 104, w: 700, fam: 'Inter Display' }));
    const rw = textWidth(`${d.rank}.`, 104, { family: 'Inter Display', weight: 700 });
    o.push(T(PX + rw + 8, 198, 'Platz', { size: 22, w: 600 }));
    o.push(T(PX + rw + 8, 228, `von ${d.of}${d.lead === 0 ? ' · gleichauf' : ''}`, { size: 20, c: D }));
    const gapTxt = `${num(Math.abs(d.lead), 1)} ${d.points ? 'Pkt.' : 'Punkte'}`;
    if (d.lead !== 0) {
      o.push(delta(RX, 198, d.lead, gapTxt, 28, { a: 'end' }).svg);
      o.push(T(RX, 228, fit(d.lead > 0 ? `vor ${d.opp}` : `hinter ${d.opp}`, 19, 200), { size: 19, c: D, a: 'end' }));
    }
    // Stand beider Seiten als Balken um die Nulllinie
    y = 268;
    const mx = Math.max(Math.abs(d.mine), Math.abs(d.theirs), d.points ? 10 : 1);
    const zx = PX + CW / 2, half = CW / 2 - 4;
    for (const [who, v, me] of [['Du', d.mine, true], [d.opp, d.theirs, false]]) {
      o.push(T(PX, y + 24, fit(who, 21, CW - 150, { weight: me ? 700 : 400 }), { size: 21, w: me ? 700 : 400 }));
      o.push(T(RX, y + 24, fmtv(v), { size: 23, w: 700, a: 'end' }));
      const len = Math.max(2, (Math.abs(v) / mx) * half);
      o.push(R(v >= 0 ? zx : zx - len, y + 34, len, 16, { fill: me ? K : WH, stroke: K, sw: me ? 0 : 2, r: 3 }));
      y += 62;
    }
    o.push(Ln(zx, 268 + 30, zx, y - 6, K, 2));
    // Restzeit
    y += 6;
    const bh = 78;
    o.push(R(PX, y, CW, bh, { fill: K, r: 12 }));
    o.push(T(PX + 18, y + 26, d.paused ? 'RESTZEIT · UHR RUHT' : 'RESTZEIT', { size: 15, w: 600, c: L, ls: 1.2 }));
    o.push(T(PX + 18, y + 62, fit(d.countdown ? d.countdown.replace(/^in /, 'noch ').replace(/ Tagen$/, ' Tage') : '–', 30, CW - 200, { family: 'Inter Display', weight: 700 }), { size: 30, w: 700, c: WH, fam: 'Inter Display' }));
    if (d.ends) o.push(T(RX - 18, y + 62, fit(`endet ${d.ends}`, 19, 180, { weight: 600 }), { size: 19, w: 600, c: L, a: 'end' }));
    y += bh + 12;
    if (d.paused) { o.push(T(PX, y + 18, fit(d.paused, 17, CW), { size: 17, c: D })); y += 26; }
    if (d.acct !== null) { o.push(T(PX, y + 22, fit(`Battle-Depot ${eur(d.acct)}`, 19, CW), { size: 19 })); y += 30; }
    y += 10;
  }
  // Clan-Wochenziel
  const c = d.clan;
  if (c && y + 90 <= B) {
    o.push(Ln(PX, y, RX, y, K, 2));
    y += 32;
    o.push(T(PX, y, fit(`Clan-Wochenziel · ${c.name}`, 19, CW - 130, { weight: 600 }), { size: 19, w: 600 }));
    o.push(T(RX, y, `${c.pts} / ${c.goal} Pkt.`, { size: 20, w: 700, a: 'end' }));
    o.push(bar(PX, y + 12, CW, 20, c.goal ? c.pts / c.goal : 0));
    o.push(T(PX, y + 58, fit(c.done ? 'Geschafft: +60 XP für alle im Clan' : `dein Beitrag ${c.mine} Pkt. · Tipp 2 · HV-Stimme 3 · Abendtrade 1`, 17, CW), { size: 17, c: D }));
  } else if (!c && !d.active && y + 60 <= B) {
    o.push(T(PX, y, 'Kein Clan – das Clan-Wochenziel erscheint hier,', { size: 17, c: D }));
    o.push(T(PX, y + 24, 'sobald du einem Clan beitrittst.', { size: 17, c: D }));
  }
  return o.join('');
}

function svgAbendhandel(d, B) {
  const o = [];
  let y = 70;
  const cd = d.next?.countdown ? `${d.next.countdown} ${d.next.to}` : '';
  const bh = d.next ? (cd ? 124 : 96) : 58;
  o.push(R(PX, y, CW, bh, { fill: K, r: 12 }));
  o.push(T(PX + 18, y + 38, fit(d.title, 26, CW - 36, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, c: WH, fam: 'Inter Display' }));
  if (d.next) {
    o.push(T(PX + 18, y + 72, fit(d.next.text, 19, CW - 36, { weight: 600 }), { size: 19, w: 600, c: L }));
    if (cd) o.push(T(PX + 18, y + 104, fit(cd, 21, CW - 36, { weight: 700 }), { size: 21, w: 700, c: WH }));
  }
  y += bh + 32;
  if (d.live) {
    o.push(...wrap('Die Börse ist offen. Diese Seite erscheint auf dem Gerät nach Börsenschluss und am Wochenende: mit den Kursen des Market Makers, außerbörslichen Kursen und der Indikation zur Eröffnung.', 19, CW, 6)
      .map((l, i) => T(PX, y + i * 27, l, { size: 19, c: D })));
    return o.join('');
  }
  o.push(T(PX, y, d.venue ? 'Deine Werte · Market Maker Geld / Brief' : 'Deine Werte · Indikation zur Eröffnung', { size: 17, w: 600, c: D }));
  if (d.more > 0) o.push(T(RX, y, `+${d.more} weitere`, { size: 15, c: D, a: 'end' }));
  y += 10;
  if (!d.rows.length) {
    o.push(Ln(PX, y, RX, y, D, 1));
    wrap('Noch nichts im Depot oder auf der Merkliste (Krypto handelt ohnehin rund um die Uhr).', 18, CW, 3).forEach((l, i) => o.push(T(PX, y + 32 + i * 25, l, { size: 18, c: D })));
    return o.join('');
  }
  const rh = 78;
  for (const it of d.rows) {
    if (y + rh > B) break;
    o.push(Ln(PX, y, RX, y, D, 1));
    const sw = textWidth(it.sym, 22, { weight: 700 });
    o.push(T(PX, y + 27, it.sym, { size: 22, w: 700 }));
    const main = it.ind ? `Ind. ${money(it.ind.px, it.unit)}` : `Schluss ${money(it.close, it.unit)}`;
    const mw = textWidth(main, 21, { weight: 700 });
    if (PX + sw + 90 < RX - mw - 12) o.push(badge(PX + sw + 10, y + 9, it.held, 11).svg);
    o.push(T(RX, y + 27, main, { size: 21, w: 700, a: 'end' }));
    // Zeile 2: außerbörslicher Kurs (sonst Name) und Veränderung der Indikation zum letzten Kurs
    const dl = it.ind && it.ind.ch !== null ? delta(RX, y + 51, it.ind.ch, pct(it.ind.ch), 18, { a: 'end' }) : { svg: '', w: 0 };
    o.push(dl.svg);
    const l2 = it.ah ? `${d.venue === 'weekend' ? 'Wochenendhandel' : 'Abendhandel'} ${money(it.ah.px, it.unit)} (${pct(it.ah.ch)})${it.ah.at ? ` · ${it.ah.at}` : ''}` : it.name;
    o.push(T(PX, y + 51, fit(l2, 16, CW - dl.w - 16, { weight: it.ah ? 600 : 400 }), { size: 16, w: it.ah ? 600 : 400, c: it.ah ? K : D }));
    // Zeile 3: Schluss mit Tagesveränderung, Quote des Market Makers
    const q = it.bid !== null ? `Geld ${num(it.bid, 2)} · Brief ${num(it.ask, 2)}` : d.venue ? 'keine Quote' : '';
    const qw = q ? textWidth(q, 16, { weight: 600 }) + 12 : 0;
    o.push(T(PX, y + 71, fit(`Schluss ${money(it.close, it.unit)} (${pct(it.ch)})`, 15, CW - qw), { size: 15, c: D }));
    if (q) o.push(T(RX, y + 71, q, { size: 16, w: 600, a: 'end' }));
    y += rh;
  }
  o.push(Ln(PX, y, RX, y, D, 1));
  if (y + 30 <= B) {
    wrap('Ind. = Indikation zur Eröffnung (Mitte des Market Makers). Außerbörsliche Kurse zählen nicht für Index und Stopps.', 15, d.venue ? CW : CW, 2)
      .forEach((l, i) => { if (y + 26 + i * 20 <= B) o.push(T(PX, y + 26 + i * 20, l, { size: 15, c: D })); });
  }
  return o.join('');
}

/** Rechte Kopfzeile je Seite */
export const LIVE_RIGHT = {
  kurse: (d) => d.status,
  gross: (d) => d.status,
  battle: (d) => (d.active ? `Platz ${d.rank} von ${d.of}` : 'kein Battle'),
  abendhandel: (d) => (d.venue === 'weekend' ? 'Wochenende' : d.venue ? 'Abend' : d.live ? 'Börse offen' : 'Börse zu'),
};
/** Inhalt je Seite; B = untere Kante des freien Bereichs (über dem QR-Code bzw. der Fußzeile) */
export const LIVE_BODY = { kurse: svgKurse, gross: svgGross, battle: svgBattle, abendhandel: svgAbendhandel };
