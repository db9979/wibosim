// Inhalte der Papier-Ausgaben für den reMarkable (pdf.js setzt sie): „Wiborischer Kurier“ (persönliche Morgenausgabe) und
// „Wochenplan“ (montags). Nur Daten, kein Satz. Wiederverwendet werden die Bausteine des Infomonitors (eink/*pages.js:
// Termine, Bilder des Tages, Schlussglocke), die Kursursachen (marketwhy.js) und der Coach (coach.js).
//
// Grundsätze:
//  - nur fiktive Spielinhalte: echte Feed-Meldungen (n.real) erscheinen weder als Text noch als Bild, auch nicht in den
//    Kursursachen;
//  - keine Geheimnisse und keine fremden Personendaten: nur der eigene Spielername, eigene Bestände;
//  - jede Quelle einzeln abgesichert (safe): fehlt ein Modul oder wirft es, erscheint die Ausgabe ohne diesen Teil.
import { buildModel } from '../eink/pages.js';
import { dayScenes } from '../eink/bildpages.js';
import { issuesOf, articlesOf } from '../eink/lesepages.js';
import { planOf, sceneCaption } from '../eink/sceneart.js';
import { indication } from '../offex.js';
import { tzParts, isTradingDate } from '../calendar.js';
import { battleItems } from '../calfeed.js';

const DAY = 86_400_000;
const LIVE = new Set(['opening', 'continuous', 'closing', 'vola']);
export const plain = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
export const clip = (s, n) => { const t = plain(s); return t.length > n ? `${t.slice(0, n - 1).replace(/\s+\S*$/, '')} …` : t; };
export const r2 = (x) => Math.round(x * 100) / 100;
export function safe(fn, dflt = null) { try { const v = fn(); return v === undefined ? dflt : v; } catch { return dflt; } }

export const WD_LONG = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const wdOf = (p) => new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
export const dateLong = (ts, tz) => { const p = tzParts(ts, tz); return `${WD_LONG[wdOf(p)]}, ${p.d}. ${MON[p.m - 1]} ${p.y}`; };
export const dateKey = (ts, tz) => { const p = tzParts(ts, tz); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
export const hm = (ts, tz) => { const p = tzParts(ts, tz); return `${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}`; };

/** Titel echter Feed-Meldungen (für den Ausschluss aus Kursursachen) */
export function realTitles(g) {
  const out = [];
  for (const n of g.news ?? []) if (n?.real === true && n.title) out.push(plain(n.title).slice(0, 60));
  return out;
}
export const mentionsReal = (text, reals) => { const t = String(text ?? ''); return reals.some((r) => r.length > 12 && t.includes(r.slice(0, 40))); };

/** Kurs, Veränderung und Kennzeichen eines Werts: im Handel aktuell, sonst vorbörsliche Indikation bzw. Schlusskurs */
export function quote(g, s, live) {
  let px = s.last, ch = s.prevClose > 0 ? (s.last / s.prevClose - 1) * 100 : null, tag = '';
  if (!live && !s.allDay) {
    const ind = safe(() => indication(g, s));
    if (ind) { px = ind.price; ch = ind.change; tag = 'Ind.'; }
    else { px = s.close > 0 ? s.close : s.last; ch = s.prevClose > 0 ? (px / s.prevClose - 1) * 100 : null; tag = 'Schluss'; }
  }
  return { px: r2(px), ch: Number.isFinite(ch) ? r2(ch) : null, tag };
}

/** Stimmung (−1 … 1) in Worten */
export function moodText(x) {
  if (!Number.isFinite(x)) return 'unbekannt';
  return x > 0.35 ? 'euphorisch' : x > 0.12 ? 'freundlich' : x > -0.12 ? 'abwartend' : x > -0.35 ? 'gedrückt' : 'ängstlich';
}

// ---------------------------------------------------------------- Kursursachen
/**
 * Kursursachen für die Ausgabe. Vor der Eröffnung zeigt die laufende Analyse noch nichts (der neue Handelstag hat keine
 * Bewegung): dann gilt der Schnappschuss vom letzten Handelsschluss (snap, vom Dienst gemerkt).
 */
export function whyOf(g, p, snap = null) {
  const reals = realTitles(g);
  const live = LIVE.has(g.market?.phase) || (g.market?.phase === 'closed' && (g.market?.lastCloseAt ?? 0) > (g.market?.openedAt ?? Infinity));
  let v = live ? safe(() => g.mwhy?.view?.('spieler', p)) : null;
  let from = 'heute';
  if (!v?.index && snap?.view) { v = snap.view; from = 'Vortag'; }
  if (!v?.index) return null;
  const held = new Set(Object.entries(p.positions ?? {}).filter(([, x]) => x?.qty).map(([s]) => s));
  const watch = new Set(p.watch ?? []);
  const per = new Map();
  for (const e of v.stocks ?? []) per.set(e.symbol, e);
  for (const e of v.mine ?? []) per.set(e.symbol, e);
  if (snap?.per && from === 'Vortag') for (const [sym, e] of Object.entries(snap.per)) if (held.has(sym) || watch.has(sym)) per.set(sym, e);
  const stocks = [...per.values()].filter((e) => e?.text && !mentionsReal(e.text, reals))
    .map((e) => ({ symbol: e.symbol, name: e.name, change: e.change, text: clip(e.text, 420), mine: held.has(e.symbol) ? 'Depot' : watch.has(e.symbol) ? 'Merkliste' : '' }))
    .sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || Math.abs(b.change) - Math.abs(a.change)).slice(0, 5);
  const text = v.text?.text && !mentionsReal(v.text.text, reals) ? clip(v.text.text, 700) : '';
  const contrib = (v.contrib ?? []).slice(0, 3).map((c) => ({ name: c.name, symbol: c.symbol, change: c.change, points: c.points }));
  return { from, index: { name: v.index.name, value: r2(v.index.value), change: r2(v.index.change), points: v.index.points }, ampel: v.ampel?.level ?? null, text, contrib, stocks };
}

/** Schnappschuss der Kursursachen nach Handelsschluss (für die Morgenausgabe): Marktsicht und Werte der Spieler */
export function whySnapshot(g, syms) {
  const view = safe(() => g.mwhy?.view?.('spieler', null));
  if (!view?.index) return null;
  const per = {};
  for (const sym of syms) {
    const e = safe(() => g.mwhy.stockWhy(sym, null));
    if (e?.text) per[sym] = { symbol: e.symbol, name: e.name, change: e.change, text: e.text };
  }
  return { day: g.day, at: Date.now(), view: { index: view.index, ampel: view.ampel, text: view.text, contrib: view.contrib, stocks: view.stocks }, per };
}

// ---------------------------------------------------------------- Morgenausgabe
/**
 * Modell des „Wiborischen Kuriers“.
 * @param {any} g Spiel @param {any} p Spieler @param {{now?: number, snap?: any}} [o]
 */
export function kurierModel(g, p, { now = g.clock?.now?.() ?? Date.now(), snap = null } = {}) {
  const tz = g.cfg?.timezone ?? 'Europe/Berlin';
  const phase = g.market?.phase;
  const live = LIVE.has(phase);
  const pv = safe(() => g.phaseView(), {}) ?? {};
  const reals = realTitles(g);

  // Bilder des Tages: Aufmacher der Schlussglocke und stärkste Meldungen aus Wiborien (nur fiktive)
  const scenes = safe(() => dayScenes(g, now), []) ?? [];
  const issue = safe(() => issuesOf(g).daily);
  const story = (x, i) => {
    const plan = planOf(x.ref);
    const sym = /· ([A-Z0-9]{2,6})$/.exec(x.kicker ?? '')?.[1] ?? null;
    const s = sym ? g.stocks?.get(sym) : null;
    const lead = i === 0 && issue?.lead?.title && plain(issue.lead.title).startsWith(plain(x.title).slice(0, 40));
    const q = s ? quote(g, s, live) : null;
    return {
      plan, kicker: plain(x.kicker), title: clip(x.title, 159), when: Number.isFinite(x.ts) ? `${WD[wdOf(tzParts(x.ts, tz))]} ${hm(x.ts, tz)}` : '',
      caption: plan ? clip(sceneCaption(plan), 160) : '',
      // Foto vom Bildmodell (imagegen.js) nur zum Aufmacher; pdf.js setzt es in Graustufen über den Text
      ...(i === 0 && x.gimg ? { photo: x.gimg } : {}),
      text: lead ? clip(issue.lead.text, 900) : '',
      stock: s ? { symbol: sym, name: s.name, ...q } : null,
    };
  };
  // Volatilitätsunterbrechungen sind Börsentechnik, keine Geschichte für die Zeitung
  const stories = scenes.filter((x) => !/^Volatilitätsunterbrechung\b/.test(plain(x.title ?? ''))).map(story);

  // weitere Meldungen (nur Wiborien), ohne die schon gezeigten
  const shown = new Set(stories.map((s) => s.title.slice(0, 60)));
  const held = new Set(Object.entries(p.positions ?? {}).filter(([, x]) => x?.qty).map(([s]) => s));
  const watch = new Set(p.watch ?? []);
  const more = (g.news ?? []).filter((n) => n && n.title && n.real !== true && !String(n.id ?? '').startsWith('halt-') && Number.isFinite(n.ts) && n.ts <= now + 60_000 && now - n.ts < DAY && !shown.has(clip(n.title, 160).slice(0, 60)))
    .map((n, i) => ({ n, i, s: Math.abs(Number(n.sentiment) || 0) + ((n.symbol && (held.has(n.symbol) || watch.has(n.symbol))) ? 1 : 0) + (/Ad-hoc/i.test(String(n.source ?? '')) ? 0.5 : 0) }))
    .sort((a, b) => b.s - a.s || b.n.ts - a.n.ts).slice(0, 9)
    .map(({ n }) => ({ when: hm(n.ts, tz), title: clip(n.title, 150), symbol: n.symbol ?? null, mine: n.symbol && held.has(n.symbol) ? 'Depot' : n.symbol && watch.has(n.symbol) ? 'Merkliste' : '' }));

  // Schlussglocke: weitere Artikel (Markt, Politik …) als Lesestoff
  const articles = issue ? (safe(() => articlesOf(issue), []) ?? []).slice(1).filter((a) => a.paras?.[0] && !mentionsReal(a.paras[0], reals)).slice(0, 3)
    .map((a) => ({ kicker: plain(a.kicker), title: clip(a.title, 140), text: clip(a.paras.join(' '), 1100) })) : [];

  // Depot
  const pf = safe(() => g.portfolio(p));
  const depot = pf ? {
    equity: Math.round(pf.equity), cash: Math.round(pf.cash), ret: r2(pf.returnPct), dayEur: Math.round(pf.dayPnL), dayPct: r2(pf.dayPnLPct),
    rank: pf.rank?.rank ?? null, rankOf: pf.rank?.of ?? null,
    rows: pf.positions.map((x) => {
      const s = g.stocks.get(x.symbol);
      const q = s ? quote(g, s, live) : { px: x.last, ch: x.dayChange, tag: '' };
      return { sym: x.symbol, name: clip(s?.name ?? x.symbol, 40), qty: x.qty, px: q.px, ch: q.ch ?? (Number.isFinite(x.dayChange) ? r2(x.dayChange) : null), tag: q.tag, value: Math.round(x.value), pnlPct: r2(x.pnlPct) };
    }).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 14),
  } : null;
  if (depot) depot.more = Math.max(0, (pf.positions?.length ?? 0) - depot.rows.length);
  const watchRows = [...watch].map((sym) => g.stocks?.get(sym)).filter((s) => s && !s.delisted).slice(0, 12)
    .map((s) => ({ sym: s.symbol, name: clip(s.name, 40), ...quote(g, s, live), held: held.has(s.symbol) }));

  // Leitindex und Eröffnung (wie das Morgen-Briefing des Infomonitors)
  const brief = safe(() => buildModel(g, p, 'briefing', { now }).data, {}) ?? {};
  // Termine: heute, morgen, diese Woche, später
  const termine = safe(() => buildModel(g, p, 'termine', { now }).data, null);
  // Kursursachen, Coach, Konjunktur
  const why = safe(() => whyOf(g, p, snap));
  const coachOn = safe(() => g.coach?.cfg?.coachEnabled !== false, false);
  const tips = coachOn ? (safe(() => g.coach.tips(p), []) ?? []).slice(0, 2).map((t) => ({ title: clip(t.title, 90), text: clip(t.text, 380) })) : [];
  const macro = safe(() => g.econ.publicMacro());
  const gov = safe(() => g.gov?.view?.()?.coalition, null);
  return {
    kind: 'kurier', name: 'Wiborischer Kurier', edition: 'Morgenausgabe', player: plain(p.name).slice(0, 40),
    date: dateLong(now, tz), dateKey: dateKey(now, tz), day: g.day, season: g.season?.n ?? null, stand: `${hm(now, tz)} Uhr`,
    open: brief.open ? { title: plain(brief.open.title), countdown: plain(brief.open.countdown) } : null,
    index: brief.idx ? { value: brief.idx.value, change: brief.idx.idxCh, tag: brief.idx.tag } : null,
    lead: stories[0] ?? null, stories: stories.slice(1, 5), more, articles,
    depot, watch: watchRows, termine, why, tips,
    macro: macro ? {
      rate: macro.rate, inflation: macro.inflation, gdp: macro.gdp, unemployment: macro.unemployment, consensus: macro.consensus ?? null,
      mood: moodText(macro.sentiment), sentiment: r2(macro.sentiment ?? 0),
    } : null,
    coalition: Array.isArray(gov) ? gov.map((x) => plain(x?.name ?? x)).filter(Boolean).slice(0, 4) : null,
    phase: plain(pv.label ?? ''),
  };
}

// ---------------------------------------------------------------- Wochenplan
export const KIND_LABEL = {
  earnings: 'Quartalszahlen', exdiv: 'Dividende', macro: 'Konjunktur', cb: 'Zinsentscheid', bill: 'Abstimmung', law: 'Gesetz', season: 'Saison',
  corporate: 'Unternehmen', election: 'Wahl', agm: 'Hauptversammlung', ipo: 'Börsengang', rating: 'Rating', split: 'Split', expiry: 'Fälligkeit', politics: 'Politik', battle: 'Battle',
};

/** Modell des Wochenplans: Termine Montag bis Sonntag der laufenden Woche, eigene Werte markiert, Notizfelder */
export function wochenplanModel(g, p, { now = g.clock?.now?.() ?? Date.now() } = {}) {
  const tz = g.cfg?.timezone ?? 'Europe/Berlin';
  const t = tzParts(now, tz);
  const wd = (wdOf(t) + 6) % 7;   // Montag = 0
  // Tagesanfang (Zeitzone des Spiels) über die Mittagszeit bestimmen: robust gegen Zeitumstellung
  const days = [];
  for (let k = 0; k < 7; k++) {
    const noon = now + (k - wd) * DAY + (12 - t.hh) * 3_600_000;
    const pp = tzParts(noon, tz);
    days.push({ key: dateKey(noon, tz), label: `${WD_LONG[wdOf(pp)]}, ${pp.d}. ${MON[pp.m - 1]}`, trading: isTradingDate(pp.y, pp.m, pp.d), items: [] });
  }
  const held = new Set(Object.entries(p.positions ?? {}).filter(([, x]) => x?.qty).map(([s]) => s));
  const watch = new Set(p.watch ?? []);
  const cal = safe(() => g.calendar(p, { pastMs: 7 * DAY, aheadMs: 8 * DAY, limit: 600 }).items, []) ?? [];
  const all = [...cal, ...battleItems(g, p)];
  for (const i of all) {
    if (!Number.isFinite(i.ts) || i.kind === 'auction') continue;
    const d = days.find((x) => x.key === dateKey(i.ts, tz));
    if (!d) continue;
    const mine = i.symbol && held.has(i.symbol) ? 'Depot' : i.symbol && watch.has(i.symbol) ? 'Merkliste' : i.kind === 'battle' || i.kind === 'expiry' ? 'eigen' : '';
    // Quartalszahlen und Dividenden fremder Werte nur, wenn wenig los ist (sonst wird der Plan unlesbar)
    if (!mine && ['earnings', 'exdiv', 'corporate', 'rating', 'agm', 'split'].includes(i.kind)) { d.other = (d.other ?? 0) + 1; continue; }
    d.items.push({ ts: i.ts, when: hm(i.ts, tz), kind: KIND_LABEL[i.kind] ?? 'Termin', title: clip(i.title, 110), detail: clip(i.detail ?? '', 90), mine });
  }
  for (const d of days) { d.items.sort((a, b) => a.ts - b.ts); d.items = d.items.slice(0, 9); }
  const p0 = tzParts(now - wd * DAY, tz), p6 = tzParts(now + (6 - wd) * DAY, tz);
  return {
    kind: 'wochenplan', name: 'Wochenplan', player: plain(p.name).slice(0, 40), dateKey: dateKey(now, tz),
    range: `${p0.d}. ${MON[p0.m - 1]} bis ${p6.d}. ${MON[p6.m - 1]} ${p6.y}`, week: isoWeek(p0), day: g.day, season: g.season?.n ?? null,
    seasonEnd: Number.isFinite(g.season?.endsAt) ? dateLong(g.season.endsAt, tz) : null, days,
  };
}

/** Kalenderwoche nach ISO 8601 */
export function isoWeek({ y, m, d }) {
  const t = new Date(Date.UTC(y, m - 1, d));
  const day = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - day + 3);
  const first = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((t - first) / DAY - 3 + ((first.getUTCDay() + 6) % 7)) / 7);
}
