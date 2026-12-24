// Weitere Seiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   termine      Termine: die nächsten Termine aus dem Spielkalender, gruppiert nach Heute / Morgen / Diese Woche –
//                Hauptversammlungen, Quartalszahlen und Dividenden zu Depot- und Merklistenwerten zuerst, dazu Ende des
//                Battles, Fristen der eigenen Firma, Saisonende, Wahl und Zinsentscheid
//   rangliste    Rangliste & Liga: Platz gesamt und in der Liga, die Nachbarn mit Abstand, Top 3, Clan, Saisonende (Datum)
//   depotdetail  Depot im Detail: alle Positionen mit Stückzahl, Einstand, Kurs, G/V und Gewichtung, Barbestand, Summe
//   woche        Wochenrückblick – nur nach dem letzten Handelsschluss der Woche bis zur nächsten Vorbörse (weekVisible)
// Dazu zwei Sonderbilder, die man nicht als Seite wählt:
//   fazit        Tagesfazit: Nachtbild (Bildschirmschoner der Nachtruhe), wählbar statt des Morgen-Briefings
//   urkunde      Urkunde bei Stufenaufstieg und Saisonende: einmal statt der angezeigten Seite (awardDue/awardShown,
//                eink/devices.js frame) – danach geht es normal weiter
//
// Grundsätze wie in pages.js, livepages.js und bizpages.js: nur Spieldaten aus Wiborien; das Modell enthält alles, was auf
// dem Bild steht, und bleibt bei unveränderten Daten gleich (Hash = ETag). Keine laufenden Countdowns: Termine tragen ihre
// feste Uhrzeit, das Saisonende ein Datum. Beträge, die am Depotwert hängen, stehen unter `eur` (unwesentlich unter 0,1 %
// des Depotwerts), Prozente unter `ch` bzw. `ret` (unwesentlich unter 0,1 Prozentpunkten; devices.js material). Fehlt ein
// Wert, fällt das Element weg.
import { tzParts, isTradingDate, zonedTs } from '../calendar.js';
import { textWidth, fit, wrap } from './fontmetrics.js';
import { levelOf } from '../progress.js';
import { analyzeTrades } from '../tradejournal.js';
import { watchEvents } from '../steckbrief.js';
import { badge, firstFit, outlineBadge, viewPrefs } from './livepages.js';
import { shadeDefs, areaPath, halo, shadeOf } from './shade.js';
import {
  K, D, L, WH, PX, RX, CW, num, sgn, pct, eur, hm, wd, sameDay, heldSet, LIVE_PHASES, T, R, Ln, delta, bar, rowsFor, partOf, headPair, lh,
} from './pages.js';
import { minFont, effSize } from './textstyle.js';

/** wählbare Seiten dieses Moduls (alle zuschaltbar) und die Sonderbilder */
export const MORE_PAGE_IDS = ['termine', 'rangliste', 'depotdetail', 'woche'];
export const FAZIT_PAGE = 'fazit';
export const AWARD_PAGE = 'urkunde';
export const MORE_HEAD = { termine: 'Termine', rangliste: 'Rangliste & Liga', depotdetail: 'Depot im Detail', woche: 'Wochenrückblick', fazit: 'Tagesfazit', urkunde: 'Urkunde' };

const HOUR = 3_600_000, DAY = 86_400_000;
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);
const plural = (n, one, many) => `${num(n, 0)} ${n === 1 ? one : many}`;
/** Kreis als Pfad (die Seitenpunkte der Fußzeile sind <circle> – Prüfungen erkennen daran ein Bild mit Seitenzählung) */
const disc = (cx, cy, r, fill = K, extra = '') => { const x = Number(cx), y = Number(cy), rr = Number(r); return `<path d="M${(x - rr).toFixed(1)} ${y.toFixed(1)}a${rr.toFixed(1)} ${rr.toFixed(1)} 0 1 0 ${(2 * rr).toFixed(1)} 0a${rr.toFixed(1)} ${rr.toFixed(1)} 0 1 0 ${(-2 * rr).toFixed(1)} 0Z" fill="${fill}"${extra}/>`; };
/** „Fr 19.12.“ */
const dateTxt = (ts, tz) => { const q = tzParts(ts, tz); return `${wd(ts, tz)} ${q.d}.${q.m}.`; };
/** „6. Dezember 2026“ */
const MONTHS = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const dateLong = (ts, tz) => { const q = tzParts(ts, tz); return `${q.d}. ${MONTHS[q.m - 1]} ${q.y}`; };
/** Kalendertag (Ortszeit des Spiels) bzw. im Turbo der Spieltag */
function dayIdx(g, ts) {
  const c = g.clock;
  if (c?.turbo) return Math.floor((ts - c.turboEpoch) / (Number(g.cfg.dayMs) || DAY));
  const q = tzParts(ts, g.cfg.timezone);
  return Math.round(Date.UTC(q.y, q.m - 1, q.d) / DAY);
}
/** Zählt die Wertungsrendite (Rendite minus Abzug für Schwankungen) statt der Rendite? */
const riskOn = (g) => { try { return !!g.prog.riskOn(); } catch { return false; } };
/** Spielerliste der Gesamtwertung in der Reihenfolge des Spiels: mit genug Trades, ohne Rivalen außer Konkurrenz (progress.js refresh) */
function competing(g) {
  try { g.prog.leaderboard(); } catch { /* Rangliste nicht verfügbar */ }
  return (g.prog?.rows ?? []).filter((r) => r.ranked && !r.outside).sort((a, b) => (riskOn(g) ? b.scorePct - a.scorePct : 0) || b.equity - a.equity);
}
/** Zeile mit Rang, Name und Wert rechts (Nachbarn, Top 3); me = schwarz hinterlegt */
function rankRow(o, y, h, { rank, name, right, me = false, sub = '' }) {
  const c = me ? WH : K;
  if (me) o.push(R(PX, y + 2, CW, h - 4, { fill: K, r: 8 }));
  else o.push(Ln(PX, y, RX, y, L, 1));
  const rs = rank ? `${rank}.` : '–';
  o.push(T(PX + 12 + 44, y + h / 2 + 6, rs, { size: 18, w: 700, c, a: 'end' }));
  const rw = right ? textWidth(right, 17, { weight: 700 }) + 16 : 0;
  const sw = sub ? textWidth(sub, 14) + 10 : 0;
  o.push(T(PX + 70, y + h / 2 + 6, fit(name, 18, CW - 82 - rw - sw, { weight: me ? 700 : 600 }), { size: 18, w: me ? 700 : 600, c }));
  if (sub) o.push(T(RX - 12 - rw, y + h / 2 + 6, sub, { size: 14, c: me ? L : D, a: 'end' }));
  if (right) o.push(T(RX - 12, y + h / 2 + 6, right, { size: 17, w: 700, c, a: 'end' }));
}
/** kleine Überschrift über einem Abschnitt */
const secHead = (o, y, text, right = '') => headPair(o, y, text, right);
/** Linie (Depotverlauf): Werte gleichmäßig über x, gestrichelte Bezugslinie ref, Punkt am Ende */
function lineSvg(o, vals, x, y, w, h, { ref = null, lw = 3, dots = false, shade = null } = {}) {
  if (vals.length < 2) return false;
  const all = ref !== null ? [...vals, ref] : vals;
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < Math.abs(hi) * 0.002 || hi === lo) { const e = Math.abs(hi) * 0.001 || 1; lo -= e; hi += e; }
  const Y = (v) => y + 6 + (1 - (v - lo) / (hi - lo)) * (h - 12);
  const X = (i) => x + 6 + (i / (vals.length - 1)) * (w - 12);
  const pts = vals.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
  // Fläche unter der Depotlinie hell (eink/shade.js: Raster bzw. Hellgrau, abschaltbar)
  if (shade) o.push(shadeDefs(shade), areaPath(pts, y + h, shade));
  if (ref !== null) o.push(Ln(x, Y(ref).toFixed(1), x + w, Y(ref).toFixed(1), D, 1.5, '5 6'));
  o.push(`${halo(pts, lw, shade)}<polyline points="${pts.join(' ')}" fill="none" stroke="${K}" stroke-width="${lw}" stroke-linejoin="round" stroke-linecap="round"/>`);
  if (dots) vals.forEach((v, i) => o.push(disc(X(i), Y(v), i === vals.length - 1 ? 5.5 : 3.5)));
  else o.push(disc(X(vals.length - 1), Y(vals.at(-1)), 5));
  return true;
}
/** Rahmen-Hinweis ohne Daten (Überschrift, Erklärtext) */
function emptyBox(o, y, B, title, text) {
  const ls = wrap(text, 18, CW - 40, 6);
  const h = Math.min(B - y, 76 + ls.length * lh(18, 24));
  o.push(R(PX + 1, y + 1, CW - 2, h, { stroke: D, sw: 2, r: 14 }));
  o.push(T(PX + 20, y + 46, fit(title, 26, CW - 40, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
  ls.forEach((l, i) => { if (y + 80 + i * 24 < y + h - 6) o.push(T(PX + 20, y + 80 + i * lh(18, 24), l, { size: 18, c: D })); });
  return y + h;
}

// ================================================================ Wochenkurve (Wochenrückblick, Tagesfazit)
/** Montag 0:00 der laufenden Woche (Ortszeit) bzw. im Turbo der erste Spieltag der Woche */
function weekStartTs(g, now) {
  const c = g.clock;
  if (c?.turbo) { const ms = Number(g.cfg.dayMs) || DAY; const idx = Math.floor((now - c.turboEpoch) / ms); return c.turboEpoch + (idx - (idx % 5)) * ms; }
  const [y, m, d] = c.localDay(now).week.split('-').map(Number);
  return zonedTs(y, m, d, 0, 0, g.cfg.timezone);
}
/** Handelsschlüsse dieser Woche bis jetzt (für den Depotverlauf: ein Punkt je Schluss) */
function closesThisWeek(g, now) {
  const c = g.clock;
  const last = g.market?.lastCloseAt;
  if (c?.turbo) return g.market?.phase === 'closed' ? (g.day % 5) + 1 : g.day % 5;
  if (!last) return 0;
  const ws = weekStartTs(g, now);
  if (last < ws) return 0;
  let n = 0;
  for (let t = ws; t <= last; t += DAY) { const q = tzParts(t + 12 * HOUR, g.cfg.timezone); if (isTradingDate(q.y, q.m, q.d)) n++; }
  return n;
}
/** Depotverlauf der Woche: Wochenbeginn, jeder Schluss und – außerhalb des Handels nur bei Änderung – der jetzige Stand */
function weekLine(g, p, now, equity) {
  const k = closesThisWeek(g, now);
  const hist = (p.eqHist ?? []).filter(Number.isFinite);
  const start = p.weekStartEquity ?? g.cfg.startCash;
  const pts = [start, ...(k > 0 ? hist.slice(-k) : [])].map((v) => Math.round(v));
  if (Number.isFinite(equity) && (Math.round(equity) !== pts.at(-1) || pts.length < 2)) pts.push(Math.round(equity));
  return pts.length >= 2 ? pts : [];
}

// ================================================================ Termine
const TAG = { earnings: 'Zahlen', exdiv: 'Dividende', agm: 'HV', split: 'Split', corporate: 'Firma', expiry: 'Fälligkeit', cb: 'Zinsen', election: 'Wahl', season: 'Saison', bill: 'Abstimmung', battle: 'Battle', firm: 'Firma' };
/** Termine zu eigenen Werten (nur Depot und Merkliste) und allgemeine Termine, die jeden betreffen */
// eigene Werte: auch Produkttermine und Investorentage (kind corporate, mit Kürzel) – früher nur auf der Seite „Heute“
const OWN_KINDS = new Set(['earnings', 'exdiv', 'agm', 'split', 'corporate']);
/** höchstens so viele Ereignisse zu eigenen Werten unter den Terminen (Watchlist-Alarme, Firmenmitteilungen) */
const TERM_EVENTS = 4;
const WORLD_KINDS = new Set(['cb', 'election', 'season', 'bill']);
export const TERM_GROUPS = ['Heute', 'Morgen', 'Diese Woche'];
const TERM_MAX = 8;

function termineModel(g, p, now) {
  const tz = g.cfg.timezone;
  const held = heldSet(g, p);
  const watch = new Set((p.watch ?? []).filter((x) => typeof x === 'string'));
  const raw = [];
  let cal = [];
  try { cal = g.calendar?.(p)?.items ?? []; } catch { cal = []; }
  for (const i of cal) {
    if (!Number.isFinite(i.ts) || i.ts < now - 30 * 60_000) continue;
    if (OWN_KINDS.has(i.kind)) {
      if (!i.symbol || !(held.has(i.symbol) || watch.has(i.symbol))) continue;
      raw.push({ ts: i.ts, title: i.title, kind: i.kind, mark: held.has(i.symbol) ? 'Depot' : 'Merkliste', ...(i.pin ? { pin: true, warn: true } : {}) });
    } else if (i.kind === 'expiry') raw.push({ ts: i.ts, title: i.title, kind: i.kind, mark: 'Depot' });   // eigene Optionsscheine
    else if (WORLD_KINDS.has(i.kind)) raw.push({ ts: i.ts, title: i.title, kind: i.kind, mark: '' });
  }
  // laufendes Battle: Ende
  try {
    const bt = g.bat?.active?.(p.id);
    if (bt) {
      const v = g.bat.view(bt, p.id);
      const opp = g.players.get(bt.a === p.id ? bt.b : bt.a)?.name ?? 'Rivale';
      if (Number.isFinite(v?.endsAt) && v.endsAt >= now) raw.push({ ts: v.endsAt, title: `Ende des Battles gegen ${String(opp).slice(0, 24)}`, kind: 'battle', mark: '' });
    }
  } catch { /* Battles nicht verfügbar */ }
  // Fristen der eigenen Firma (wie „Meine Firma“ und das Chefbüro: firm.chefInfo); Handelstage → Vorbörse des Tages
  try {
    const pf = g.firm?.firmOf?.(p.id);
    const s = pf ? g.firm.stockOf(pf) : null;
    const info = s?.fund ? g.firm.chefInfo(pf, p) : null;
    if (info) {
      const st = g.phaseInfo ?? g.clock.state(now);
      const off = g.market?.phase === 'closed' && g.market.date && st.date !== g.market.date ? 1 : 0;
      const at = (k) => g.clock.tradingDayStart(Math.max(0, k - off), now);
      const isFounder = pf.owner === p.id;
      const seen = new Set();
      const add = (k, title, warn) => {
        const t = String(title ?? '').slice(0, 90);
        if (!t || seen.has(t) || !Number.isFinite(k) || k < 0) return;
        seen.add(t);
        raw.push({ ts: at(k), title: t, kind: 'firm', mark: '', day: true, warn: !!warn });
      };
      for (const t of info.todo ?? []) if (t.level !== 'idea' && Number.isFinite(t.due) && (isFounder || t.founder === false)) add(t.due - g.day, `Frist: ${t.title}`, t.level === 'warn');
      for (const c of info.cal ?? []) if (c.kind !== 'project') add(c.in, c.title, c.level === 'warn');
    }
  } catch { /* Firma nicht verfügbar */ }
  const d0 = dayIdx(g, now);
  const groups = TERM_GROUPS.map((label) => ({ label, items: [], total: 0 }));
  const later = [];
  for (const x of raw) {
    const k = dayIdx(g, x.ts) - d0;
    if (k < 0) continue;
    const gi = k === 0 ? 0 : k === 1 ? 1 : k < 7 ? 2 : -1;
    if (gi < 0) { if (x.kind === 'season' || x.kind === 'election' || x.pin) later.push({ ts: x.ts, title: String(x.title).slice(0, 60), date: dateTxt(x.ts, tz) }); continue; }
    groups[gi].items.push(x);
  }
  for (const [gi, gr] of groups.entries()) {
    gr.total = gr.items.length;
    gr.items = gr.items.sort((a, b) => (a.mark ? 0 : 1) - (b.mark ? 0 : 1) || a.ts - b.ts || String(a.title).localeCompare(String(b.title))).slice(0, TERM_MAX)
      .map((x) => ({
        when: x.day ? (gi === 2 ? wd(x.ts, tz) : '') : gi === 2 ? `${wd(x.ts, tz)} ${hm(x.ts, tz)}` : hm(x.ts, tz),
        title: String(x.title).slice(0, 90), tag: TAG[x.kind] ?? '', mark: x.mark, ...(x.warn ? { warn: true } : {}),
      }));
  }
  later.sort((a, b) => a.ts - b.ts);
  // Neues zu den eigenen Werten (wie das Widget „Heute kompakt“: Watchlist-Alarme des Tages, Mitteilungen der Firmen)
  let events = [];
  try {
    events = watchEvents(g, p, { max: TERM_EVENTS }).map((e) => ({ tag: String(e.tag ?? ''), sym: String(e.symbol ?? ''), title: String(e.title ?? '').slice(0, 120), mark: held.has(e.symbol) ? 'Depot' : 'Merkliste' }));
  } catch { events = []; }
  return { day: dateTxt(now, tz), groups: groups.filter((x) => x.total), later: later.slice(0, 2).map(({ title, date }) => ({ title, date })), events };
}

function svgTermine(d, B) {
  const o = [];
  let y = 64;
  const laterH = d.later.length ? 14 + d.later.length * 26 : 0;
  if (!d.groups.length) {
    y = emptyBox(o, y + 6, Math.min(B - laterH, y + 240), 'Keine Termine', 'In den nächsten sieben Tagen stehen keine Termine an. Hier erscheinen Hauptversammlungen, Quartalszahlen und Dividenden deiner Depot- und Merklistenwerte, Zinsentscheide, Wahlen, das Ende deines Battles und Fristen deiner Firma.') + 20;
  }
  const rowH = Math.max(36, effSize(17) + 16);
  let shownAll = 0, totalAll = d.groups.reduce((a, gr) => a + gr.total, 0);
  for (const gr of d.groups) {
    if (y + 30 + rowH > B - laterH) break;
    y += 18;
    secHead(o, y, gr.label, plural(gr.total, 'Termin', 'Termine'));
    y += 10;
    const tw = gr.label === 'Diese Woche' ? Math.max(...gr.items.map((x) => textWidth(x.when, 17, { weight: 700 })), 0) + 14 : Math.max(64, ...gr.items.map((x) => textWidth(x.when, 17, { weight: 700 }) + 14));
    let n = 0;
    for (const it of gr.items) {
      const restAfter = totalAll - shownAll - 1;
      if (y + rowH + (restAfter > 0 ? 26 : 0) > B - laterH) break;
      o.push(Ln(PX, y, RX, y, n ? L : D, 1));
      const by = y + Math.round(rowH / 2 + effSize(17) * 0.36);
      let x = PX;
      if (it.warn) { o.push(R(PX, y + 9, 5, 18, { fill: K, r: 2 })); x += 11; }
      if (it.when) o.push(T(x, by, it.when, { size: 17, w: 700 }));
      x += tw;
      let rw = 0;
      if (it.mark) {
        const ob = outlineBadge(RX, y + Math.round((rowH - effSize(12) - 4) / 2), it.mark);
        o.push(ob.svg);
        rw = ob.w + 10;
      } else if (it.tag) {
        rw = textWidth(it.tag, 15) + 10;
        o.push(T(RX, by, it.tag, { size: 15, c: D, a: 'end' }));
      }
      o.push(T(x, by, fit(it.title, 17, RX - x - rw, { weight: it.mark ? 700 : 400 }), { size: 17, w: it.mark ? 700 : 400 }));
      y += rowH;
      n++;
      shownAll++;
    }
    o.push(Ln(PX, y, RX, y, D, 1));
    const rest = gr.total - n;
    if (rest > 0 && y + 26 <= B - laterH) { o.push(T(PX, y + 21, `+${rest} weitere ${rest === 1 ? 'Termin' : 'Termine'} (im Spiel unter Termine)`, { size: 15, c: D })); y += 26; }
    shownAll += gr.total - n;
    y += 6;
  }
  // Neues zu deinen Werten: einzeilig, nur wenn mindestens zwei Zeilen Platz haben (Termine gehen vor)
  const evH = Math.max(28, effSize(17) + 11);
  const evs = d.events ?? [];
  if (evs.length && y + 30 + 2 * evH <= B - laterH) {
    y += 22;
    secHead(o, y, 'Neu bei deinen Werten', '');
    y += 8;
    for (const e of evs) {
      if (y + evH > B - laterH) break;
      o.push(Ln(PX, y, RX, y, L, 1));
      const by = y + Math.round(evH / 2 + effSize(17) * 0.36);
      const sw = textWidth(e.sym, 17, { weight: 700 }) + 10;
      o.push(T(PX, by, e.sym, { size: 17, w: 700 }));
      o.push(T(PX + sw, by, fit(e.title, 17, CW - sw), { size: 17 }));
      y += evH;
    }
  }
  if (d.later.length && y + laterH <= B) {
    y = Math.max(y + 8, B - laterH + 4);
    for (const l of d.later) {
      const lbl = `Später: ${l.title}`;
      const dw = textWidth(l.date, 17, { weight: 700 }) + 14;
      o.push(T(PX, y + 18, fit(lbl, 17, CW - dw), { size: 17, c: D }));
      o.push(T(RX, y + 18, l.date, { size: 17, w: 700, a: 'end' }));
      y += 26;
    }
  }
  return o.join('');
}

// ================================================================ Rangliste & Liga
function rankModel(g, p, now) {
  const tz = g.cfg.timezone;
  const list = competing(g);
  const i = list.findIndex((r) => r.id === p.id);
  const me = i >= 0 ? list[i] : null;
  const score = riskOn(g), val = (r) => (score ? r.scorePct ?? r.returnPct : r.returnPct);
  const out = {
    season: g.season?.n ?? null, ends: Number.isFinite(g.season?.endsAt) ? dateTxt(g.season.endsAt, tz) : null, of: list.length,
    score, equity: me ? Math.round(me.equity) : null, ret: me ? r2(val(me)) : null, rank: me ? i + 1 : null,
    need: me ? 0 : Math.max(1, (Number(g.cfg.minTradesRanked) || 0) - (p.trades ?? 0)),
    above: null, below: null, top: [], league: null, clan: null,
  };
  if (me) {
    const nb = (r, k) => (r ? { rank: k + 1, name: String(r.name).slice(0, 24), ret: r2(val(r)), eur: Math.round(Math.abs(r.equity - me.equity)) } : null);
    out.above = nb(list[i - 1], i - 1);
    out.below = nb(list[i + 1], i + 1);
  }
  out.top = list.slice(0, 3).map((r, k) => ({ rank: k + 1, name: String(r.name).slice(0, 24), ret: r2(val(r)), ...(r.id === p.id ? { me: true } : {}) }));
  try {
    const lg = g.prog.league(p);
    const j = lg.table.findIndex((r) => r.me);
    if (j >= 0 && lg.table[j].pos) {   // ohne Mindestzahl an Trades kein Platz in der Liga
      const nb = (r) => (r?.pos ? { pos: r.pos, name: String(r.name).slice(0, 24), ret: r2(val(r)) } : null);
      out.league = {
        tier: lg.tier, group: lg.group ?? null, pos: lg.table[j].pos, n: lg.rated, promote: lg.promote ?? 0, relegate: lg.relegate ?? 0,
        mine: { ret: r2(val(lg.table[j])) }, above: nb(lg.table[j - 1]), below: nb(lg.table[j + 1]),
      };
    }
  } catch { out.league = null; }
  try {
    const c = g.clubs?.clubOf?.(p.id);
    if (c) {
      const rk = g.clubs.ranking(g.prog?.rows ?? []);
      const x = rk.find((r) => r.id === c.id);
      out.clan = { name: String(c.name).slice(0, 40), tag: c.tag ?? '', members: c.members?.length ?? 0, rank: x?.rank ?? null, of: rk.filter((r) => r.rank).length, ret: x && Number.isFinite(x.scorePct ?? x.returnPct) ? r2(x.scorePct ?? x.returnPct) : null };
    }
  } catch { out.clan = null; }
  return out;
}

function svgRang(d, B) {
  const o = [];
  let y = 64;
  // zwei Kacheln: Gesamtwertung und Liga
  const tw = (CW - 12) / 2, th = 112;
  const tile = (x, head, big, sub) => {
    o.push(R(x, y, tw, th, { fill: L, r: 12 }));
    o.push(T(x + 14, y + 24, fit(head.toUpperCase(), 13, tw - 28, { weight: 700 }), { size: 13, w: 700, ls: 1 }));
    o.push(T(x + 12, y + 70, fit(big, 40, tw - 24, { family: 'Inter Display', weight: 700 }), { size: 40, w: 700, fam: 'Inter Display' }));
    o.push(T(x + 14, y + 94, fit(sub, 16, tw - 28, { weight: 600 }), { size: 16, w: 600 }));
  };
  const sub = (list) => firstFit(list, 16, tw - 28);
  if (d.rank) tile(PX, 'Gesamtwertung', `Platz ${d.rank}`, sub([`von ${d.of} · ${d.score ? 'Wertung' : 'Saison'} ${pct(d.ret, 1)}`, `von ${d.of} · ${pct(d.ret, 1)}`, `von ${d.of}`]));
  else tile(PX, 'Gesamtwertung', 'Kein Platz', `noch ${plural(d.need, 'Trade', 'Trades')} bis dahin`);
  const lg = d.league;
  if (lg) tile(PX + tw + 12, `Liga ${lg.tier}`, `Platz ${lg.pos}`, sub([`von ${lg.n}${lg.group ? ` · Gr. ${lg.group}` : ''} · ${pct(lg.mine.ret, 1)}`, `von ${lg.n} · ${pct(lg.mine.ret, 1)}`, `von ${lg.n}`]));
  else tile(PX + tw + 12, 'Liga', '–', 'noch keine Gruppe');
  y += th + 12;
  // Liga-Zone (Aufstieg/Abstieg) als Zeile unter den Kacheln
  if (lg && (lg.promote || lg.relegate)) {
    const zone = lg.promote && lg.pos <= lg.promote ? `In der Aufstiegszone (Plätze 1–${lg.promote})`
      : lg.relegate && lg.pos > lg.n - lg.relegate ? `In der Abstiegszone (letzte ${lg.relegate} Plätze)`
        : lg.promote ? `Aufstieg bis Platz ${lg.promote}${lg.relegate ? ` · Abstieg ab Platz ${lg.n - lg.relegate + 1}` : ''}` : `Abstieg ab Platz ${lg.n - lg.relegate + 1}`;
    o.push(T(PX, y + 10, fit(zone, 16, CW, { weight: 600 }), { size: 16, w: 600, c: D }));
    y += 18;
  }
  const rowH = 36;
  // Umfeld gesamt: darüber, du, darunter – Abstand in Euro
  if (d.rank && y + 26 + 3 * rowH <= B) {
    y += 26;
    secHead(o, y, 'Dein Umfeld · gesamt', d.score ? 'Abstand Wertung' : 'Abstand Depotwert');
    const off = (r) => (d.score ? `${num(Math.abs(r.ret - d.ret), 2)} Pp.` : `${num(r.eur, 0)} €`);
    y += 8;
    if (d.above) rankRow(o, y, rowH, { rank: d.above.rank, name: d.above.name, right: `${off(d.above)} vor dir` }), (y += rowH);
    rankRow(o, y, rowH, { rank: d.rank, name: 'Du', right: d.score ? pct(d.ret, 2) : eur(d.equity), me: true }); y += rowH;
    if (d.below) rankRow(o, y, rowH, { rank: d.below.rank, name: d.below.name, right: `${off(d.below)} hinter dir` }), (y += rowH);
  }
  // Umfeld in der Liga – Abstand in Prozentpunkten der Saisonrendite
  if (lg && (lg.above || lg.below) && y + 26 + 3 * rowH <= B) {
    y += 26;
    secHead(o, y, 'Dein Umfeld · Liga', d.score ? 'Abstand Wertung' : 'Abstand Rendite');
    y += 8;
    const gap = (r) => num(Math.abs(r - lg.mine.ret), 2);
    if (lg.above) rankRow(o, y, rowH, { rank: lg.above.pos, name: lg.above.name, right: `${gap(lg.above.ret)} Pp. vor dir` }), (y += rowH);
    rankRow(o, y, rowH, { rank: lg.pos, name: 'Du', right: pct(lg.mine.ret, 2), me: true }); y += rowH;
    if (lg.below) rankRow(o, y, rowH, { rank: lg.below.pos, name: lg.below.name, right: `${gap(lg.below.ret)} Pp. hinter dir` }), (y += rowH);
  }
  // Top 3 der Gesamtwertung
  const topH = 32;
  if (d.top.length && y + 26 + d.top.length * topH <= B) {
    y += 26;
    secHead(o, y, 'Top 3 der Saison', d.score ? 'Wertungsrendite' : 'Saisonrendite');
    y += 8;
    for (const t of d.top) rankRow(o, y, topH, { rank: t.rank, name: t.me ? `${t.name} (du)` : t.name, right: pct(t.ret, 1), me: !!t.me }), (y += topH);
    o.push(Ln(PX, y, RX, y, L, 1));
  }
  // Clan-Wertung
  const c = d.clan;
  if (c && y + 70 <= B) {
    y += 14;
    o.push(R(PX + 1, y + 1, CW - 2, 52, { stroke: K, sw: 2, r: 10 }));
    const right = c.rank ? `Rang ${c.rank} von ${c.of}` : 'noch ohne Rang';
    const rw = textWidth(right, 18, { weight: 700 }) + 16;
    o.push(T(PX + 14, y + 22, fit(`Clan ${c.tag ? `[${c.tag}] ` : ''}${c.name}`, 17, CW - 28 - rw, { weight: 700 }), { size: 17, w: 700 }));
    o.push(T(PX + 14, y + 43, fit(c.ret !== null ? `Schnitt der Mitglieder ${pct(c.ret, 1)}` : `${plural(c.members, 'Mitglied', 'Mitglieder')}`, 15, CW - 28 - rw), { size: 15, c: D }));
    o.push(T(RX - 14, y + 33, right, { size: 18, w: 700, a: 'end' }));
    y += 56;
  }
  // Saisonende als Datum (kein Countdown)
  if (d.ends && y + 34 <= B) {
    y += 30;
    o.push(T(PX, y, `Saison ${d.season ?? ''} endet ${d.ends}`.replace('  ', ' '), { size: 17, w: 600 }));
  }
  return o.join('');
}

// ================================================================ Depot im Detail
/** Positionen je Seite (Groß und Sehr groß weniger, pages.js rowsFor); weitere auf Folgeseiten „2/3“ (subpages.js) */
export const DEPOT_ROWS = 6;
function depotModel(g, p, ctx = {}) {
  const pf = g.portfolio(p);
  const all = pf.positions.map((x) => {
    const s = g.stocks.get(x.symbol);
    return {
      sym: x.symbol, qty: x.qty, cost: r2(x.avgCost), px: r2(x.last), eur: Math.round(x.pnl), ch: r2(x.pnlPct),
      unit: s?.kind === 'bond' ? '' : '€', short: x.qty < 0, val: x.value,
    };
  }).sort((a, b) => Math.abs(b.val) - Math.abs(a.val) || a.sym.localeCompare(b.sym));
  const gross = all.reduce((a, x) => a + Math.abs(x.val), 0);
  const base = gross + Math.max(0, pf.cash);
  const per = rowsFor(DEPOT_ROWS, ctx.font);
  const pt = partOf(all, per, ctx.part);
  const rows = pt.list.map(({ val, ...x }) => ({ ...x, w: base > 0 ? Math.round((Math.abs(val) / base) * 100) / 100 : 0 }));
  const tail = pt.rest ? all.slice(all.length - pt.rest) : [];
  const extra = (pf.fundValue ?? 0) + (pf.firmValue ?? 0) + (pf.derivValue ?? 0);
  return {
    equity: Math.round(pf.equity), cash: Math.round(pf.cash), invest: Math.round(all.reduce((a, x) => a + x.val, 0)), ret: r2(pf.returnPct),
    extra: Math.abs(extra) >= 1 ? Math.round(extra) : null, total: all.length, rows, part: pt.part, from: (pt.part.k - 1) * per + 1,
    tail: tail.length ? { n: tail.length, eur: Math.round(tail.reduce((a, x) => a + x.val, 0)) } : null,
    live: LIVE_PHASES.includes(g.market?.phase),
  };
}

/**
 * Depot im Detail. Normal: je Position Kürzel und G/V in €, darunter Stück · Einstand → Kurs, Anteil am Depot und G/V in %.
 * Groß/Sehr groß: ohne Einstand und Anteil, größere Zahlen. Folgeseiten ohne den Summenkasten.
 */
function svgDepot(d, B) {
  const o = [];
  const big = minFont() >= 20;
  let y = 64;
  const first = !d.part || d.part.k === 1;
  if (first) {
    // Summen: Depotwert, Bar, Positionen, Saison
    const lines = [`Bar ${eur(d.cash)}`, ...(big ? [] : [`Positionen ${eur(d.invest)}`]), ...(d.extra !== null && !big ? [`Sonstige Werte ${eur(d.extra)}`] : []), `Saison ${pct(d.ret, 1)}`];
    const ly = minFont() + 6;
    const bh = Math.max(100, 20 + lines.length * ly);
    o.push(R(PX, y, CW, bh, { fill: L, r: 12 }));
    o.push(T(PX + 16, y + 26, 'Depotwert', { size: 17, w: 700 }));
    o.push(T(PX + 14, y + bh - 22, fit(eur(d.equity), 38, 250, { family: 'Inter Display', weight: 700 }), { size: 38, w: 700, fam: 'Inter Display' }));
    lines.forEach((l, i) => o.push(T(RX - 14, y + 8 + ly * (i + 1) - 4, fit(l, 17, 210, { weight: 600 }), { size: 17, w: 600, a: 'end' })));
    y += bh + 10;
  } else {
    y += 4;
  }
  if (!d.rows.length) {
    emptyBox(o, y + 6, Math.min(B, y + 200), 'Keine Positionen', 'Dein Depot besteht gerade nur aus Bargeld. Kaufst du Werte, stehen sie hier mit Stückzahl, Einstand, Kurs, Gewinn oder Verlust und ihrem Anteil am Depot – die größten zuerst.');
    return o.join('');
  }
  // Spaltenköpfe
  const AX = RX - 112;   // Anteil (rechtsbündig)
  y += 22;
  const last = (d.from ?? 1) + d.rows.length - 1;
  o.push(T(PX, y, d.part?.n > 1 ? `POSITIONEN ${d.from}–${last} VON ${d.total}` : big ? 'WERT · STÜCK · KURS' : 'WERT · STÜCK · EINSTAND → KURS', { size: 17, w: 700, ls: 0.4 }));
  if (!big && d.part?.n > 1) { /* Spaltenkopf Anteil entfällt neben der Seitenangabe */ } else if (!big) o.push(T(AX, y, 'ANTEIL', { size: 17, w: 700, ls: 0.4, a: 'end' }));
  o.push(T(RX, y, 'G/V', { size: 17, w: 700, ls: 0.4, a: 'end' }));
  y += 8;
  const rowH = big ? (minFont() >= 24 ? 78 : 70) : 62;
  const s1 = big ? (minFont() >= 24 ? 30 : 26) : 22, s2 = big ? minFont() : 18;
  let k = 0;
  for (const it of d.rows) {
    if (y + rowH > B) break;
    o.push(Ln(PX, y, RX, y, k ? L : D, k ? 1.5 : 2));
    const sw = textWidth(it.sym, s1, { weight: 700 });
    const b1 = y + s1 + 6, b2 = y + rowH - 10;
    o.push(T(PX, b1, it.sym, { size: s1, w: 700 }));
    if (it.short) o.push(badge(PX + sw + 8, b1 - effSize(12) - 1, 'Short').svg);
    const unit = it.unit ? ` ${it.unit}` : '';
    const qty = `${num(Math.abs(it.qty), 0)} Stk.`;
    const pos = big ? `${qty} · ${num(it.px, 2)}${unit}` : `${qty} · ${num(it.cost, 2)} → ${num(it.px, 2)}${unit}`;
    const dl = it.ch === null ? { svg: T(RX, b2, '–', { size: s2, a: 'end' }), w: textWidth('–', s2) } : delta(RX, b2, it.ch, pct(it.ch, 1), s2, { a: 'end', w: 700 });
    o.push(T(PX, b2, fit(pos, s2, (big ? RX - dl.w - 16 : AX - 60) - PX, { weight: 600 }), { size: s2, w: 600 }));
    if (!big) o.push(T(AX, b2, `${num(it.w * 100, 0)} %`, { size: s2, w: 600, a: 'end' }));
    o.push(T(RX, b1, `${sgn(it.eur, 0)} €`, { size: s1, w: 700, a: 'end' }));
    o.push(dl.svg);
    y += rowH;
    k++;
  }
  o.push(Ln(PX, y, RX, y, D, 2));
  if (y + 30 <= B) {
    let hint = '';
    if (d.part && d.part.k < d.part.n) hint = `Weiter-Taste: Seite ${d.part.k + 1} von ${d.part.n}`;
    else if (d.tail) hint = `+${d.tail.n} weitere ${d.tail.n === 1 ? 'Position' : 'Positionen'} · zusammen ${eur(d.tail.eur)}`;
    if (hint) o.push(T(PX, y + 28, fit(hint, 18, CW, { weight: 600 }), { size: 18, w: 600 }));
  }
  return o.join('');
}

// ================================================================ Wochenrückblick
/**
 * Sichtbar nach dem letzten Handelsschluss der Woche (meist Freitag) bis zur Vorbörse des nächsten Handelstags – gleiche
 * Regel wie der Wochenrückblick im Spiel (afterhours.js) und die Wochenrendite (progress.js #weekEnds).
 */
export function weekVisible(g) {
  const ph = g.market?.phase;
  if (ph !== 'closed') return false;
  const c = g.clock;
  if (!c) return false;
  if (c.turbo) return g.day % 5 === 4;
  const last = g.market?.lastCloseAt;
  if (!last) return false;
  let st;
  try { st = g.phaseInfo ?? c.state(); } catch { return false; }
  return Number.isFinite(st?.nextPreOpen) && c.localDay(last).week !== c.localDay(st.nextPreOpen + 60_000).week;
}

function weekModel(g, p, now) {
  const tz = g.cfg.timezone;
  const pf = g.portfolio(p);
  const turbo = !!g.clock?.turbo;
  const rc = p.weekRecap && Number.isFinite(p.weekRecap.ts) && now - p.weekRecap.ts < (turbo ? 5 * (Number(g.cfg.dayMs) || DAY) : 4 * DAY) ? p.weekRecap : null;
  const start = p.weekStartEquity ?? g.cfg.startCash;
  const ret = r2(rc ? rc.pct : (pf.equity / Math.max(1, start) - 1) * 100);
  let idx = rc && Number.isFinite(rc.index) ? rc.index : null;
  if (idx === null) { try { const i0 = g.after?.state?.weekStartIndex; if (i0 > 0) idx = (g.index().value / i0 - 1) * 100; } catch { idx = null; } }
  const since = weekStartTs(g, now);
  // beste und schwächste Werte im Depot: Kursveränderung über die Woche (Tagesschlüsse, chartrange.js)
  const vals = [];
  for (const [sym, x] of Object.entries(p.positions ?? {})) {
    const s = g.stocks?.get(sym);
    if (!x?.qty || !s || s.delisted) continue;
    let base = null;
    try { base = g.chartRange(sym, '1W')?.base ?? null; } catch { base = null; }
    if (base > 0 && s.last > 0) vals.push({ sym, name: String(s.name ?? '').slice(0, 40), ch: r2((s.last / base - 1) * 100) });
  }
  vals.sort((a, b) => b.ch - a.ch || a.sym.localeCompare(b.sym));
  // Trades der Woche: Käufe und Verkäufe (Teilausführungen einer Order zusammen), realisiertes Ergebnis, bester Trade
  let trades = null;
  try {
    const fills = (g.store?.fillsSince?.(p.id, since) ?? []).filter((f) => f.account === p.id && (f.side === 'buy' || f.side === 'sell') && (f.kind ?? 'trade') === 'trade');
    const orders = [];
    for (const f of fills) {
      const last = orders.at(-1);
      if (last && last.sym === f.symbol && last.side === f.side && f.ts - last.ts <= 120_000) { last.ts = f.ts; continue; }
      orders.push({ sym: f.symbol, side: f.side, ts: f.ts });
    }
    const a = analyzeTrades(fills, { account: p.id });
    trades = {
      buys: orders.filter((x) => x.side === 'buy').length, sells: orders.filter((x) => x.side === 'sell').length, closed: a.closed,
      eur: Math.round(a.realized ?? 0), best: a.best ? { sym: a.best.symbol, eur: Math.round(a.best.pnl) } : null,
    };
  } catch { trades = null; }
  // erreichte Erfolge (Posteingang bzw. Infomonitor-Meldungen der Woche)
  const ach = [];
  for (const it of [...(p.inbox ?? []), ...(p.einkNotes ?? [])]) {
    if (!it || !(it.ts >= since) || !(it.kind === 'achievement' || it.cat === 'achievement')) continue;
    const t = String(it.title ?? '').replace(/^(Neuer Erfolg|Urkunde):\s*/, '').slice(0, 60);
    if (t && !ach.includes(t)) ach.push(t);
  }
  // Platz wie in der Rangliste. Den Vergleich mit Montag gibt es nur, wenn der Depotwert zählt: Die Wertungsrendite von
  // Wochenbeginn kennt niemand mehr
  let rank = null;
  const list = competing(g);
  const i = list.findIndex((r) => r.id === p.id);
  if (i >= 0) {
    const ws = (r) => g.players.get(r.id)?.weekStartEquity ?? g.cfg.startCash;
    const startRank = [...list].sort((a, b) => ws(b) - ws(a)).findIndex((r) => r.id === p.id) + 1;
    rank = { now: i + 1, of: list.length, change: riskOn(g) ? null : startRank - (i + 1) };
  }
  const last = g.market?.lastCloseAt;
  return {
    label: turbo ? `Spielwoche ${Math.floor(g.day / 5) + 1}` : last ? `Woche bis ${dateTxt(last, tz)}` : 'diese Woche',
    ret, eur: Math.round(pf.equity - start), equity: Math.round(pf.equity), idx: r2(idx), line: weekLine(g, p, now, pf.equity), start: Math.round(start),
    best: vals[0] ?? null, worst: vals.length > 1 ? vals.at(-1) : null, held: vals.length,
    trades, ach: ach.slice(0, 4), achMore: Math.max(0, ach.length - 4), rank, weekRank: rc && Number.isFinite(rc.rank) ? { pos: rc.rank, of: rc.of } : null,
  };
}

function svgWoche(d, B) {
  const o = [];
  // Rendite der Woche gegen den WIBO-10
  o.push(T(PX, 90, 'Deine Woche', { size: 18, w: 600, c: D }));
  const big = pct(d.ret, 2);
  let bs = 62;
  const diffT = d.idx === null ? '' : Math.abs(r2(d.ret - d.idx)) < 0.005 ? 'gleichauf' : `${num(Math.abs(r2(d.ret - d.idx)), 2)} Pp. ${d.ret > d.idx ? 'besser' : 'schwächer'}`;
  const side = Math.max(190, textWidth(diffT, 16, { weight: 600 }) + 16);
  while (bs > 32 && textWidth(big, bs, { family: 'Inter Display', weight: 700 }) > CW - side) bs -= 4;
  o.push(T(PX - 2, 152, big, { size: bs, w: 700, fam: 'Inter Display' }));
  o.push(T(PX, 180, fit(`${sgn(d.eur, 0)} € · Depot ${eur(d.equity)}`, 17, CW - 190, { weight: 600 }), { size: 17, w: 600 }));
  if (d.idx !== null) {
    o.push(T(RX, 98, 'WIBO-10', { size: 15, w: 700, c: D, a: 'end' }));
    o.push(delta(RX, 128, d.idx, pct(d.idx, 2), 24, { a: 'end' }).svg);
    o.push(T(RX, 156, diffT, { size: 16, w: 600, a: 'end' }));
  }
  let y = 196;
  // Depotverlauf der Woche (gestrichelt: Wochenbeginn)
  const ch = 96;
  if (lineSvg(o, d.line, PX, y, CW, ch, { ref: d.start, lw: 3, dots: d.line.length <= 7, shade: shadeOf(d, null) })) {
    o.push(Ln(PX, y + ch, RX, y + ch, L, 2));
    const nowT = `jetzt ${eur(d.equity)}`;
    o.push(T(PX, y + ch + 18, firstFit([`Wochenbeginn ${eur(d.start)}`, `Montag ${eur(d.start)}`, eur(d.start)], 14, CW - textWidth(nowT, 14) - 14, 400), { size: 14, c: D }));
    o.push(T(RX, y + ch + 18, nowT, { size: 14, c: D, a: 'end' }));
    y += ch + 30;
  } else { o.push(T(PX, y + 30, 'Noch kein Verlauf in dieser Woche', { size: 17, c: D })); y += 50; }
  // beste und schwächste Werte
  if (d.best && y + 76 <= B) {
    const tw = d.worst ? (CW - 12) / 2 : CW;
    const card = (x, head, v) => {
      o.push(R(x, y, tw, 70, { fill: L, r: 10 }));
      o.push(T(x + 12, y + 20, fit(head, 13, tw - 24, { weight: 700 }), { size: 13, w: 700, ls: 0.6 }));
      const dl = delta(x + tw - 12, y + 52, v.ch, pct(v.ch, 1), 19, { a: 'end' });
      o.push(T(x + 12, y + 52, fit(v.sym, 20, tw - 36 - dl.w, { weight: 700 }), { size: 20, w: 700 }));
      o.push(dl.svg);
    };
    card(PX, d.worst ? 'BESTER WERT' : 'DEIN WERT', d.best);
    if (d.worst) card(PX + tw + 12, 'SCHWÄCHSTER WERT', d.worst);
    y += 82;
  }
  // Trades und Platz
  const t = d.trades;
  const stat = (x, w, head, big, sub) => {
    o.push(T(x, y + 18, fit(head.toUpperCase(), 13, w, { weight: 700 }), { size: 13, w: 700, ls: 0.6 }));
    o.push(T(x, y + 50, fit(big, 26, w, { weight: 700 }), { size: 26, w: 700 }));
    if (sub) o.push(T(x, y + 72, fit(sub, 15, w), { size: 15, c: D }));
  };
  if ((t || d.rank) && y + 82 <= B) {
    o.push(Ln(PX, y, RX, y, D, 1));
    y += 6;
    const half = (CW - 16) / 2;
    if (t) {
      const n = t.buys + t.sells;
      stat(PX, half, 'Trades der Woche', n ? `${t.buys} Kauf${t.buys === 1 ? '' : 'e'} · ${t.sells} Verk.` : 'keine', t.closed ? `realisiert ${sgn(t.eur, 0)} €${t.best ? ` · bester ${t.best.sym}` : ''}` : n ? 'nichts geschlossen' : 'nicht gehandelt');
    }
    if (d.rank) {
      const x = PX + half + 16;
      o.push(T(x, y + 18, fit('PLATZ GESAMT', 13, half, { weight: 700 }), { size: 13, w: 700, ls: 0.6 }));
      o.push(T(x, y + 50, `${d.rank.now}. von ${d.rank.of}`, { size: 26, w: 700 }));
      if (d.rank.change) o.push(delta(x, y + 72, d.rank.change, `${Math.abs(d.rank.change)} seit Montag`, 15, { w: 600 }).svg);
      else o.push(T(x, y + 72, fit(d.rank.change === null ? 'nach Wertungsrendite' : 'wie zu Wochenbeginn', 15, half), { size: 15, c: D }));
    }
    y += 84;
  }
  // Erfolge
  if (d.ach.length && y + 56 <= B) {
    o.push(Ln(PX, y, RX, y, D, 1));
    y += 24;
    secHead(o, y, 'Erreichte Erfolge', d.achMore ? `+${d.achMore} weitere` : '');
    y += 4;
    for (const a of d.ach) {
      if (y + 26 > B) break;
      o.push(disc(PX + 7, y + 17, 4));
      o.push(T(PX + 20, y + 23, fit(a, 17, CW - 20, { weight: 600 }), { size: 17, w: 600 }));
      y += 26;
    }
  } else if (d.weekRank && y + 34 <= B) {
    o.push(Ln(PX, y, RX, y, D, 1));
    o.push(T(PX, y + 26, `Wochenrangliste: Platz ${d.weekRank.pos} von ${d.weekRank.of}`, { size: 17, w: 600 }));
  }
  return o.join('');
}

// ================================================================ Tagesfazit (Nachtbild)
function fazitModel(g, p, now, rest) {
  const tz = g.cfg.timezone;
  const pf = g.portfolio(p);
  let idxCh = null;
  try { idxCh = r2(g.index().change); } catch { idxCh = null; }
  const tp = tzParts(now, tz);
  const today = !g.clock?.turbo && isTradingDate(tp.y, tp.m, tp.d) && g.market?.lastCloseAt && sameDay(g.market.lastCloseAt, now, tz);
  const pos = pf.positions.filter((x) => Number.isFinite(x.dayChange)).map((x) => ({ sym: x.symbol, ch: r2(x.dayChange) })).sort((a, b) => b.ch - a.ch || a.sym.localeCompare(b.sym));
  const dayPct = r2(pf.dayPnLPct);
  // eine Zeile Fazit: gegen den WIBO-10, dazu der stärkste Wert
  const parts = [];
  if (!pos.length) parts.push(Math.abs(pf.dayPnL) < 1 ? 'Ein ruhiger Tag ohne offene Positionen' : 'Ohne offene Positionen');
  else if (idxCh !== null) {
    const dd = dayPct - idxCh;
    parts.push(dd >= 0.05 ? `Besser als der WIBO-10 (${pct(idxCh)})` : dd <= -0.05 ? `Schwächer als der WIBO-10 (${pct(idxCh)})` : `Gleichauf mit dem WIBO-10 (${pct(idxCh)})`);
  }
  if (pos.length && pos[0].ch > 0) parts.push(`stärkster Wert ${pos[0].sym} ${pct(pos[0].ch, 1)}`);
  else if (pos.length > 0 && pos.at(-1).ch < 0) parts.push(`schwächster Wert ${pos.at(-1).sym} ${pct(pos.at(-1).ch, 1)}`);
  return {
    rest: rest ?? 'Nachtruhe', label: today ? dateTxt(now, tz) : 'Letzter Handelstag', since: pf.daySince === 'close' ? 'seit dem letzten Schluss' : 'heute',
    equity: Math.round(pf.equity), dayEur: Math.round(pf.dayPnL), dayPct, fazit: parts.join(' · '), line: weekLine(g, p, now, pf.equity), start: Math.round(p.weekStartEquity ?? g.cfg.startCash),
  };
}

/** Mondsichel (Vektor) */
const moon = (cx, cy, r) => disc(cx, cy, r) + disc(cx + r * 0.45, cy - r * 0.35, r * 0.85, WH);

function svgFazit(d, B) {
  const o = [];
  o.push(T(PX, 100, `Dein Depot · ${d.label}`, { size: 18, w: 600, c: D }));
  const big = eur(d.equity);
  let bs = 70;
  while (bs > 44 && textWidth(big, bs, { family: 'Inter Display', weight: 700 }) > CW) bs -= 4;
  o.push(T(PX - 3, 100 + bs + 6, big, { size: bs, w: 700, fam: 'Inter Display' }));
  let y = 100 + bs + 56;
  const dl = delta(PX, y, d.dayEur, `${sgn(d.dayEur, 0)} €`, 34, { w: 700 });
  o.push(dl.svg);
  const dp = delta(PX + dl.w + 22, y, d.dayPct, pct(d.dayPct), 26, { w: 600 });
  o.push(dp.svg);
  // der Bezug („heute“) nur, wenn neben Betrag und Prozent noch Platz ist; der Tag steht auch in der ersten Zeile
  if (dl.w + 22 + dp.w + 14 + textWidth(d.since, 17) <= CW) o.push(T(RX, y, d.since, { size: 17, c: D, a: 'end' }));
  y += 40;
  if (d.fazit) {
    const ls = wrap(d.fazit, 19, CW, 2, { weight: 600 });
    ls.forEach((l, i) => o.push(T(PX, y + i * lh(19, 25), l, { size: 19, w: 600 })));
    y += ls.length * lh(18, 25) + 18;
  }
  // Depotverlauf der Woche: ruhige, dünne Linie
  const ch = 150;
  if (y + ch + 30 <= B - 110) {
    o.push(T(PX, y, 'Depot diese Woche', { size: 15, w: 600, c: D }));
    if (lineSvg(o, d.line, PX, y + 10, CW, ch, { ref: d.start, lw: 2.5, dots: d.line.length <= 7, shade: shadeOf(d, null) })) o.push(Ln(PX, y + 10 + ch, RX, y + 10 + ch, L, 2));
    else o.push(T(PX, y + 70, 'Noch kein Verlauf in dieser Woche', { size: 17, c: D }));
    y += ch + 30;
  }
  // Nachtruhe
  const ny = Math.max(y + 20, B - 96);
  o.push(Ln(PX, ny, RX, ny, D, 1));
  o.push(moon(PX + 24, ny + 50, 20));
  o.push(T(PX + 62, ny + 46, fit(d.rest, 28, CW - 62, { family: 'Inter Display', weight: 700 }), { size: 28, w: 700, fam: 'Inter Display' }));
  o.push(T(PX + 62, ny + 74, 'Der Einschaltknopf weckt das Gerät jederzeit.', { size: 16, c: D }));
  return o.join('');
}

// ================================================================ Urkunde
/**
 * Urkunde fällig? Merkt sich je Spieler die zuletzt gesehene Stufe und Saison (p.eink.award {lvl, sn, q, last}); ein
 * Aufstieg bzw. eine gewertete Saison (p.recap mit Rang) legt eine Urkunde in die Warteschlange (höchstens 3). Beim ersten
 * Aufruf nur merken – alte Ereignisse lösen nichts aus. Abgeschaltet (Anzeige-Einstellung award) wird nur gemerkt.
 * @returns {object|null} die fällige Urkunde
 */
export function awardDue(g, p, now = Date.now()) {
  const e = (p.eink ??= {});
  const lvl = levelOf(p.xp ?? 0), sn = g.season?.n ?? 0;
  const a = e.award;
  if (!a || typeof a !== 'object' || !Number.isFinite(a.lvl)) { e.award = { lvl, sn, q: [] }; g.markDirty?.(p); return null; }
  const on = viewPrefs(p).award;
  const q = Array.isArray(a.q) ? a.q : (a.q = []);
  let dirty = false;
  if (lvl !== a.lvl) {
    if (lvl > a.lvl && on) q.push({ kind: 'stufe', level: lvl, at: now });
    a.lvl = lvl; dirty = true;
  }
  if (sn !== a.sn) {
    const rc = p.recap;
    if (on && rc && rc.season === a.sn && Number.isFinite(rc.rank)) q.push({ kind: 'saison', season: rc.season, rank: rc.rank, of: rc.of ?? null, tier: rc.tier ?? null, ret: r2(rc.returnPct), at: now });
    a.sn = sn; dirty = true;
  }
  if (!on && q.length) { q.length = 0; dirty = true; }
  if (q.length > 3) { q.splice(0, q.length - 3); dirty = true; }
  if (dirty) g.markDirty?.(p);
  return on ? q[0] ?? null : null;
}
/** Urkunde wurde ausgeliefert: aus der Warteschlange nehmen (als „zuletzt gezeigt“ für die Vorschau merken) */
export function awardShown(g, p) {
  const a = p.eink?.award;
  if (!a?.q?.length) return;
  a.last = a.q.shift();
  g.markDirty?.(p);
}

function awardModel(g, p, now) {
  const tz = g.cfg.timezone;
  const st = p.eink?.award;
  let a = st?.q?.[0] ?? st?.last ?? null;
  const sample = !a;
  if (!a) a = { kind: 'stufe', level: levelOf(p.xp ?? 0), at: now };   // Vorschau: so sähe die Urkunde zur jetzigen Stufe aus
  return {
    kind: a.kind === 'saison' ? 'saison' : 'stufe', name: String(p.name ?? '').slice(0, 30), level: a.level ?? null, season: a.season ?? null,
    rank: a.rank ?? null, of: a.of ?? null, tier: a.tier ?? null, ret: a.ret ?? null, date: dateLong(a.at, tz), ...(sample ? { sample: true } : {}),
  };
}

/** Fünfzackiger Stern */
function starPath(cx, cy, r, inner = 0.45) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * inner : r;
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function svgUrkunde(d, B) {
  const o = [];
  const top = 66, bot = B, x0 = PX - 6, x1 = RX + 6, w = x1 - x0, h = bot - top;
  // Rahmen: kräftig außen, fein innen, Ecken mit Rauten
  o.push(R(x0 + 2, top + 2, w - 4, h - 4, { stroke: K, sw: 4, r: 4 }));
  o.push(R(x0 + 12, top + 12, w - 24, h - 24, { stroke: D, sw: 1.5, r: 2 }));
  for (const [cx, cy] of [[x0 + 12, top + 12], [x1 - 12, top + 12], [x0 + 12, bot - 12], [x1 - 12, bot - 12]]) {
    o.push(`<path d="M${cx} ${cy - 9} L${cx + 9} ${cy} L${cx} ${cy + 9} L${cx - 9} ${cy} Z" fill="${K}"/>`);
  }
  const cx = 264;
  const sc = Math.min(1, (h - 40) / 600);   // mit Band oder QR-Code etwas gedrängter
  let y = top + 70 * sc;
  o.push(T(cx, y, 'URKUNDE', { size: 44, w: 700, fam: 'Inter Display', a: 'middle', ls: 8 }));
  y += 30 * sc;
  o.push(Ln(cx - 90, y, cx + 90, y, K, 2));
  y += 44 * sc;
  o.push(T(cx, y, 'WiBoSim ehrt', { size: 18, c: D, a: 'middle' }));
  y += 50 * sc;
  o.push(T(cx, y, fit(d.name, 36, w - 80, { family: 'Inter Display', weight: 700 }), { size: 36, w: 700, fam: 'Inter Display', a: 'middle' }));
  y += 40 * sc;
  const line = d.kind === 'saison' ? `für Platz ${d.rank}${d.of ? ` von ${d.of}` : ''} in Saison ${d.season}` : 'für den Aufstieg auf';
  o.push(T(cx, y, fit(line, 19, w - 80), { size: 19, c: D, a: 'middle' }));
  // Siegel: Stern mit Stufe bzw. Platz
  const sy = y + 110 * sc, sr = 82 * sc;
  o.push(disc(cx, sy, sr + 12, 'none', ` stroke="${K}" stroke-width="2"`));
  o.push(`<polygon points="${starPath(cx, sy, sr, 0.62)}" fill="${K}"/>`);
  o.push(disc(cx, sy, sr * 0.52, WH));
  const big = d.kind === 'saison' ? String(d.rank) : String(d.level);
  o.push(T(cx, sy + 15 * Math.max(0.8, sc), big, { size: Math.round(44 * Math.max(0.8, sc)), w: 700, fam: 'Inter Display', a: 'middle' }));
  y = sy + sr + 52 * sc;
  o.push(T(cx, y, d.kind === 'saison' ? `Saisonplatz ${d.rank}` : `Stufe ${d.level}`, { size: 30, w: 700, fam: 'Inter Display', a: 'middle' }));
  y += 32 * sc;
  const sub = d.kind === 'saison' ? [d.tier ? `Liga ${d.tier}` : '', Number.isFinite(d.ret) ? `Saisonrendite ${pct(d.ret, 1)}` : ''].filter(Boolean).join(' · ') : 'Neue Funktionen und Aufgaben warten im Spiel';
  if (sub) o.push(T(cx, y, fit(sub, 17, w - 80), { size: 17, c: D, a: 'middle' }));
  // Datum und Ort
  const fy = bot - 36;
  o.push(Ln(cx - 150, fy - 24, cx + 150, fy - 24, D, 1));
  o.push(T(cx, fy, `${d.date} · Börse Wiborien`, { size: 16, w: 600, a: 'middle' }));
  if (d.sample) o.push(T(cx, fy + 18, 'Vorschau', { size: 12, c: D, a: 'middle' }));
  return o.join('');
}

// ================================================================ Schnittstelle für pages.js
export function moreModel(g, p, id, now, ctx = {}) {
  if (id === 'termine') return termineModel(g, p, now);
  if (id === 'rangliste') return rankModel(g, p, now);
  if (id === 'depotdetail') return depotModel(g, p, ctx);
  if (id === 'woche') return weekModel(g, p, now);
  if (id === FAZIT_PAGE) return fazitModel(g, p, now, ctx.rest);
  return awardModel(g, p, now);
}
export const MORE_RIGHT = {
  termine: (d) => d.day,
  rangliste: (d) => (d.season ? `Saison ${d.season}` : ''),
  depotdetail: (d) => `${d.total} ${d.total === 1 ? 'Position' : 'Positionen'}${d.part?.n > 1 ? ` · ${d.part.k}/${d.part.n}` : ''}`,
  woche: (d) => d.label,
  fazit: (d) => d.rest,
  urkunde: (d) => d.date,
};
/** Inhalt je Seite; B = untere Kante des freien Bereichs, höchstens CONTENT_BOTTOM (Platz für den Update-Hinweis) */
export const CONTENT_BOTTOM = 724;
export const MORE_BODY = {
  termine: (d, B) => svgTermine(d, Math.min(B, CONTENT_BOTTOM)),
  rangliste: (d, B) => svgRang(d, Math.min(B, CONTENT_BOTTOM)),
  depotdetail: (d, B) => svgDepot(d, Math.min(B, CONTENT_BOTTOM)),
  woche: (d, B) => svgWoche(d, Math.min(B, CONTENT_BOTTOM)),
  fazit: (d, B) => svgFazit(d, Math.min(B, CONTENT_BOTTOM)),
  urkunde: (d, B) => svgUrkunde(d, Math.min(B, CONTENT_BOTTOM)),
};
/** Nachtbild je Anzeige-Einstellung (livepages.js viewPrefs night): Tagesfazit (Vorgabe) oder Morgen-Briefing */
export const nightPageOf = (p) => (viewPrefs(p).night === 'briefing' ? 'briefing' : FAZIT_PAGE);
/** Zählung für den Diagnose-Export: Nachtbild-Wahl, Urkunden aus, gezeigte Urkunden (ohne Spieler) */
export function moreDiag(g) {
  const out = { nachtbild: { fazit: 0, briefing: 0 }, urkundeAus: 0, urkundenOffen: 0, urkundenGezeigt: 0, seiten: {} };
  for (const p of g.players?.values?.() ?? []) {
    if (!p?.eink) continue;
    for (const id of Array.isArray(p.eink.pages) ? p.eink.pages : []) if (MORE_PAGE_IDS.includes(id)) out.seiten[id] = (out.seiten[id] ?? 0) + 1;
    const v = viewPrefs(p);
    out.nachtbild[v.night === 'briefing' ? 'briefing' : 'fazit']++;
    if (!v.award) out.urkundeAus++;
    out.urkundenOffen += p.eink.award?.q?.length ?? 0;
    if (p.eink.award?.last) out.urkundenGezeigt++;
  }
  return out;
}
