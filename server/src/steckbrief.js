// Firmen-Steckbrief (BALANCING.md Abschnitt 52): eine kompakte Karte je NPC-Firma aus dem, was andere Module schon
// führen – Lebenszyklus und Strategie (npcstrat.js), Vorstand mit letzter Note des Vorstandszeugnisses (npcreview.js)
// und Glaubwürdigkeit (npcguide.js), Stufe eines laufenden Umbaus (s.strat.ub), aktiver Aktivist (npcactivist.js),
// Jahresprognose mit letzter Änderung (npcguide.js) und die nächsten drei Termine (Quartalszahlen, Hauptversammlung,
// Produkttermin, Investorentag).
//
// Dazu „Heute kompakt“ (todayWidget): die nächsten drei Termine der eigenen Werte (Depot und Watchlist) und die
// jüngsten Ereignisse dieser Werte – für die kompakte Ansicht der App (Home-Bildschirm-Kurzbefehl), den Infomonitor
// (Ereignisse unter den Terminen, eink/morepages.js) und die Taby-Brücke.
//
// Grundsätze: nur lesen, keine Spielwirkung, kein Zufall. Billig: je Karte nur Felder der Aktie und kleine Listen (kein
// Durchlauf durch den ganzen Kalender); die Aktion nimmt höchstens CARDS_MAX Kürzel. Fehlt ein Modul, fällt das Feld weg
// (optionale Verkettung), damit ein Teil ohne die anderen weiterläuft.
import { tzParts } from './calendar.js';
import { r2 } from './util.js';

export const CARDS_MAX = 40;
export const DATES_MAX = 3;
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const DATE_LABEL = { earnings: 'Quartalszahlen', agm: 'Hauptversammlung', product: 'Produkttermin', invday: 'Investorentag', exdiv: 'Dividende' };
/** Stufen des Umbaus (npcstrat.js #umbauView) */
export const UB_STAGES = ['angekündigt', 'Sonderaufwand gebucht', 'erste Wirkung', 'Ergebnis'];
const UB_MID = { plan: 'im Plan', gemischt: 'gemischt', hinter: 'hinter Plan' };
const PHASE_LABEL = { jung: 'jung', wachstum: 'Wachstum', reif: 'reif', niedergang: 'Niedergang', erneuerung: 'Erneuerung' };
const KIND_LABEL = { wachstum: 'Wachstum', sparen: 'Sparkurs', zukauf: 'Zukäufe', dividende: 'Dividende', umbau: 'Umbau' };
const GRADES = { 1: 'sehr gut', 2: 'gut', 3: 'befriedigend', 4: 'ausreichend', 5: 'mangelhaft', 6: 'ungenügend' };
const credLabel = (x) => (x >= 70 ? 'hoch' : x >= 45 ? 'mittel' : 'gering');
const isNpc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.fund && !!s.strat?.kind;
const on = (g) => g?.cfg?.factCards !== false;

/** Umrechnung Handelstag → Zeitpunkt (wie der Kalender: nach Handelsschluss zählt der Spieltag erst zur Vorbörse hoch) */
export function dayClock(g, now = g.clock?.now?.() ?? Date.now()) {
  let off = 0;
  try {
    const st = g.phaseInfo ?? g.clock.state(now);
    off = g.market?.phase === 'closed' && g.market.date && st.date !== g.market.date ? 1 : 0;
  } catch { off = 0; }
  const memo = new Map();
  return (k) => {
    const kk = Math.max(0, k - off);
    if (!memo.has(kk)) { let t = null; try { t = g.clock.tradingDayStart(kk, now); } catch { t = null; } memo.set(kk, t); }
    return memo.get(kk);
  };
}

/** „Mo 14.12.“ (Zeitzone der Börse); im Turbo „Tag 123“ */
export function whenLabel(g, ts, day = null) {
  if (g.clock?.turbo || !Number.isFinite(ts)) return Number.isFinite(day) ? `Tag ${day}` : '';
  const p = tzParts(ts, g.cfg?.timezone || 'Europe/Berlin');
  return `${WD[new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay()]} ${p.d}.${p.m}.`;
}

/** nächste Termine einer Aktie (aufsteigend), höchstens max – Zeitpunkt ts, Handelstag day (falls bekannt), Abstand in Handelstagen */
export function nextDates(g, s, { at = dayClock(g), max = DATES_MAX, kinds = null } = {}) {
  const out = [];
  const add = (kind, day, ts, extra = {}) => {
    if (kinds && !kinds.includes(kind)) return;
    if (!Number.isFinite(ts)) return;
    out.push({ kind, label: DATE_LABEL[kind], day: Number.isFinite(day) ? day : null, dayIn: Number.isFinite(day) ? day - g.day : null, ts, when: whenLabel(g, ts, day), ...extra });
  };
  const f = s.fund ?? {};
  const k = f.nextEarningsDay - g.day;
  if (Number.isFinite(k) && k >= 0) add('earnings', f.nextEarningsDay, at(k));
  try {
    for (const m of g.agm?.open ?? []) if (m.symbol === s.symbol && Number.isFinite(m.endsAt)) add('agm', null, m.endsAt);
  } catch { /* ohne Hauptversammlungen */ }
  try {
    for (const x of g.npcProd?.pending ?? []) if (x.symbol === s.symbol && x.day >= g.day) add('product', x.day, at(x.day - g.day), { name: String(x.name ?? '').slice(0, 60), p: Number.isFinite(x.p) ? r2(x.p) : null });
  } catch { /* ohne Produkte */ }
  if (Number.isFinite(f.inv?.next) && f.inv.next >= g.day && g.cfg?.npcInvDay !== false) add('invday', f.inv.next, at(f.inv.next - g.day));
  if (Number.isFinite(f.exDivDay) && f.exDivDay >= g.day && kinds?.includes('exdiv')) add('exdiv', f.exDivDay, at(f.exDivDay - g.day));
  out.sort((a, b) => a.ts - b.ts || a.kind.localeCompare(b.kind));
  return out.slice(0, max);
}

/** Umbau: Stufe 1..4 und Stand (nur laufend oder bis zwei Quartale nach dem Ergebnis) */
function umbauOf(g, st) {
  const ub = st?.ub;
  if (!ub) return null;
  const q = Math.max(2, Number(g.cfg?.quarterDays) || 63);
  const live = ub.resDay == null && (st.pend ?? []).some((x) => x.umbau && x.day >= ub.start);
  if (!live && !(ub.resDay != null && g.day - ub.resDay <= 2 * q)) return null;
  const stage = ub.resDay != null ? 4 : ub.midDay != null ? 3 : ub.chargeDay != null ? 2 : 1;
  const next = stage === 1 ? ub.chargeExp : stage === 2 ? ub.midExp : stage === 3 ? ub.resExp : null;
  return {
    stage, of: 4, label: UB_STAGES[stage - 1], mid: UB_MID[ub.mid] ?? null, done: ub.resDay != null,
    ok: ub.resDay != null ? ub.eff >= 0 : null, nextDay: Number.isFinite(next) ? next : null, start: ub.start,
  };
}

/** Jahresprognose mit der letzten Änderung (je Aktie, wie gerade gehandelt) */
function guidanceOf(s) {
  const gd = s.fund?.gd;
  if (!gd) return null;
  const k = Number.isFinite(s?.splitF) && s.splitF > 0 ? s.splitF : 1;   // wie npcguide.js sfOf
  const h = gd.hist ?? [];
  const last = h.find((x) => x.st === 'angehoben' || x.st === 'gesenkt') ?? null;
  const prev = last ? h[h.indexOf(last) + 1] ?? null : null;
  return {
    year: gd.y ?? null, lo: r2(gd.lo / k), hi: r2(gd.hi / k), status: gd.st ?? null, day: gd.day ?? null,
    change: last ? { day: last.day, dir: last.st === 'angehoben' ? 'up' : 'down', lo: r2(last.lo / k), hi: r2(last.hi / k), ...(prev ? { fromLo: r2(prev.lo / k), fromHi: r2(prev.hi / k) } : {}) } : null,
  };
}

/** Karte für eine NPC-Firma (null für Spielerfirmen, Anleihen, Rohstoffe, eingestellte Werte) */
export function factCard(g, s, { at = dayClock(g) } = {}) {
  if (!isNpc(s)) return null;
  const st = s.strat;
  const yd = Math.max(8, Number(g.cfg?.daysPerYear) || 252);
  const ceo = st.ceo ?? null;
  let rev = null;
  try { rev = g.npcRev?.view?.(s.symbol) ?? null; } catch { rev = null; }
  const grade = rev && Number.isFinite(rev.grade) ? { grade: rev.grade, label: rev.gradeLabel ?? GRADES[rev.grade], season: rev.season ?? null, ceo: rev.ceo ?? null, own: !!ceo?.name && rev.ceo === ceo.name } : null;
  const cr = s.fund?.cred && (!ceo?.name || s.fund.cred.ceo === ceo.name) ? { score: s.fund.cred.score, label: credLabel(s.fund.cred.score) } : null;
  let act = null;
  try {
    const v = g.npcAct?.view?.(s.symbol) ?? null;
    if (v && v.status === 'aktiv') act = { fund: v.fund, stakePct: v.stakePct, demand: v.demandLabel, since: v.since, route: v.route, text: v.statusText };
  } catch { act = null; }
  return {
    symbol: s.symbol, name: s.name, sector: s.sector,
    phase: { key: st.phase, label: PHASE_LABEL[st.phase] ?? st.phase, since: st.phaseSince ?? null },
    strategy: { key: st.kind, label: KIND_LABEL[st.kind] ?? st.kind, since: st.since ?? null, uncertain: !!st.unc },
    ceo: ceo?.name ? { name: ceo.name, since: ceo.since ?? null, years: Math.max(0, Math.round(((g.day - (ceo.since ?? g.day)) / yd) * 10) / 10), grade, cred: cr } : null,
    umbau: umbauOf(g, st),
    activist: act,
    guidance: guidanceOf(s),
    dates: nextDates(g, s, { at }),
    day: g.day,
  };
}

/** Karten für eine Liste von Kürzeln (Watchlist, Popover): unbekannte und Nicht-NPC-Werte als null */
export function factCards(g, symbols) {
  const list = [...new Set((Array.isArray(symbols) ? symbols : []).map((x) => String(x ?? '').toUpperCase().slice(0, 16)).filter(Boolean))].slice(0, CARDS_MAX);
  const at = dayClock(g);
  const cards = {};
  for (const sym of list) {
    try { cards[sym] = on(g) ? factCard(g, g.stocks.get(sym), { at }) : null; } catch (e) { console.warn('[steckbrief]', e.message); cards[sym] = null; }
  }
  return { day: g.day, on: on(g), cards };
}

// ================================================================ Heute kompakt
/** Art des Ereignisses → kurze Marke */
const EV_TAG = { strategy: 'Strategie', ceo: 'Vorstand', phase: 'Phase', guidance: 'Prognose', activist: 'Aktivist', product: 'Produkt', press: 'Mitteilung', review: 'Zeugnis', umbau: 'Umbau' };

/** jüngste Firmenereignisse zu den Werten (Mitteilungen der Firmen, Watchlist-Alarme des Tages), neueste zuerst */
export function watchEvents(g, p, { syms = null, max = 6 } = {}) {
  const mine = syms ?? new Set([...Object.entries(p?.positions ?? {}).filter(([, x]) => x?.qty).map(([k]) => k), ...(p?.watch ?? [])]);
  const out = [], seen = new Set();
  const push = (e) => { const k = `${e.symbol}|${e.title}`; if (seen.has(k)) return; seen.add(k); out.push(e); };
  // Watchlist-Alarme des laufenden Handelstags (watchalerts.js), auch die gesammelten
  try {
    const st = g.watchAlerts?.per?.get?.(p?.id);
    for (const x of [...(st?.list ?? [])].reverse()) if (x?.sym && mine.has(x.sym)) push({ symbol: x.sym, kind: x.kind, tag: EV_TAG[x.kind] ?? 'Ereignis', title: String(x.title ?? '').slice(0, 140), day: g.day, ts: null });
  } catch { /* ohne Alarme */ }
  // Mitteilungen der Firmen (firmpress.js): je Wert die letzten
  try {
    const rel = [];
    for (const sym of mine) for (const r of g.firmPress?.list?.(sym, 4) ?? []) rel.push({ sym, r });
    rel.sort((a, b) => (b.r.ts ?? 0) - (a.r.ts ?? 0) || (b.r.day ?? 0) - (a.r.day ?? 0));
    for (const { sym, r } of rel) {
      const kind = ['strategy', 'ceo', 'phase', 'guidance', 'activist'].includes(r.kind) ? r.kind : String(r.kind ?? '').startsWith('umbau') ? 'umbau' : 'press';
      push({ symbol: sym, kind, tag: EV_TAG[kind] ?? 'Mitteilung', title: String(r.title ?? '').slice(0, 140), day: r.day ?? null, ts: r.ts ?? null });
    }
  } catch { /* ohne Mitteilungen */ }
  return out.slice(0, max);
}

/** Heute kompakt: die nächsten Termine eigener Werte und die jüngsten Ereignisse (App, Infomonitor, Taby) */
export function todayWidget(g, p, { dates = DATES_MAX, events = 6 } = {}) {
  const held = new Set(Object.entries(p?.positions ?? {}).filter(([, x]) => x?.qty).map(([k]) => k));
  const watch = new Set((p?.watch ?? []).filter((x) => typeof x === 'string'));
  const mine = new Set([...held, ...watch]);
  const at = dayClock(g);
  const now = g.clock?.now?.() ?? Date.now();
  const all = [];
  for (const sym of mine) {
    const s = g.stocks.get(sym);
    if (!s || s.kind !== 'stock' || s.delisted || !s.fund) continue;
    for (const d of nextDates(g, s, { at, max: 4, kinds: ['earnings', 'agm', 'product', 'invday', 'exdiv'] })) {
      if (d.ts < now - 30 * 60_000) continue;
      all.push({ ...d, symbol: sym, name: s.name, mark: held.has(sym) ? 'Depot' : 'Watchlist' });
    }
  }
  all.sort((a, b) => a.ts - b.ts || a.symbol.localeCompare(b.symbol));
  const evs = watchEvents(g, p, { syms: mine, max: events }).map((e) => ({ ...e, name: g.stocks.get(e.symbol)?.name ?? e.symbol, mark: held.has(e.symbol) ? 'Depot' : 'Watchlist' }));
  return { day: g.day, when: whenLabel(g, now, g.day), held: held.size, watch: watch.size, dates: all.slice(0, dates), events: evs };
}

/** Aktionen (server/actions.js): Karten für eine Liste von Kürzeln, Heute kompakt (nur lesen) */
export function factActions(game, need) {
  return {
    factCards: (p, m) => ({ facts: factCards(game, Array.isArray(m?.symbols) ? m.symbols : [m?.symbol]) }),
    todayWidget: (p) => ({ widget: todayWidget(game, need(p)) }),
  };
}
export const FACT_READ = ['factCards', 'todayWidget'];
