// Weitere Seiten des E-Ink-Infomonitors (eink/pages.js zeichnet Rahmen, Band und Fußzeile):
//   berichtssaison  Berichtssaison – nur in der Woche der Quartalszahlen der Computerfirmen (seasonVisible): wer heute und
//                   am nächsten Handelstag berichtet, danach je Bericht Überraschung, Kursreaktion, Jahresprognose
//                   (npcguide.js) und Ton der Telefonkonferenz (npccall.js); Depot- und Merklistenwerte zuerst
//   orders          Orders & Risiko: offene Orders mit Abstand zu Limit bzw. Auslöser, heute ausgeführte Orders,
//                   Margin-Auslastung als Balken, Hebelprodukte mit Abstand zur Knock-out-Schwelle. Knock-out-Nähe und
//                   hohe Margin-Auslastung lösen den Ereignis-Sprung aus (riskAlarms, eink/devices.js #eventJump);
//                   Schwellen je Spieler unter p.eink.risk (riskPrefs)
//   kampagne        Kampagne & HV live – nur solange etwas läuft (campaignVisible): eigene Aktionärskampagne bzw. eine,
//                   der man sich angeschlossen oder entgegengestellt hat (playeractivist.js), und Bieterkämpfe um
//                   gehaltene Werte (corporate.js)
//
// Grundsätze wie in pages.js und morepages.js: nur Spieldaten aus Wiborien; das Modell enthält alles, was auf dem Bild
// steht, und bleibt bei unveränderten Daten gleich (Hash = ETag). Prozente sind auf eine Nachkommastelle gerundet, laufende
// Countdowns stehen unter `countdown` (devices.js material wertet sie nie als wesentliche Änderung). Fehlt ein Wert, fällt
// das Element weg.
import { tzParts, zonedTs } from '../calendar.js';
import { textWidth, fit, wrap } from './fontmetrics.js';
import { indication, dayChangePct } from '../offex.js';
import { COND_LABEL } from '../exchange.js';
import { warOdds } from '../corporate.js';
import { DEMANDS } from '../playeractivist.js';
import { TONE_LABEL } from '../npccall.js';
import { badge } from './livepages.js';
import { K, D, L, WH, PX, RX, CW, num, pct, eur, hm, wd, sameDay, when, countdown, T, R, Ln, bar, headPair, lh } from './pages.js';
import { minFont, effSize } from './textstyle.js';

/** wählbare Seiten dieses Moduls (alle zuschaltbar, ab Werk aus) */
export const EVENT_PAGE_IDS = ['berichtssaison', 'orders', 'kampagne'];
/** davon nur zeitweise sichtbar (livepages.js pageVisible) */
export const EVENT_CONDITIONAL = ['berichtssaison', 'kampagne'];
export const EVENT_HEAD = { berichtssaison: 'Berichtssaison', orders: 'Orders & Risiko', kampagne: 'Kampagne & HV' };
export const CONTENT_BOTTOM = 724;

const DAY = 86_400_000;
const r1 = (x) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);
const r2 = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const isNpc = (s) => !!s && s.kind === 'stock' && !s.firm && !s.delisted && !!s.fund;
/** Depot (long/short) bzw. Merkliste – sonst '' */
function ownOf(p, sym) {
  const q = p.positions?.[sym]?.qty ?? 0;
  if (q > 0) return 'Depot';
  if (q < 0) return 'Short';
  return (p.watch ?? []).includes(sym) ? 'Merkliste' : '';
}
/** Nach Handelsschluss zeigt die Uhr schon auf den nächsten Handelstag, der Spieltag zählt erst zur Vorbörse hoch (wie views.js calendar) */
function dayOff(g, now) {
  let st = null;
  try { st = g.phaseInfo ?? g.clock.state(now); } catch { st = null; }
  return g.market?.phase === 'closed' && g.market?.date && st?.date && st.date !== g.market.date ? 1 : 0;
}
/** Zeitpunkt des Handelstags g.day + k (Vorbörse) */
function dayTs(g, k, now, off = dayOff(g, now)) {
  try { return g.clock.tradingDayStart(Math.max(0, k - off), now); } catch { return null; }
}
/** „Heute“, „Morgen“ oder Wochentag für einen künftigen Handelstag g.day + k */
function dayLabel(g, k, now, off) {
  const ahead = k - off;
  if (ahead <= 0) return 'Heute';
  if (g.clock?.turbo) return ahead === 1 ? 'Morgen' : `in ${ahead} Handelstagen`;
  const ts = dayTs(g, k, now, off);
  const tz = g.cfg.timezone;
  if (!Number.isFinite(ts)) return ahead === 1 ? 'Morgen' : `in ${ahead} Handelstagen`;
  if (sameDay(ts, now, tz)) return 'Heute';
  if (sameDay(ts, now + DAY, tz)) return 'Morgen';
  const q = tzParts(ts, tz);
  return `${wd(ts, tz)} ${q.d}.${q.m}.`;
}
/** Beginn des heutigen Tags (Ortszeit) bzw. im Turbo des laufenden Spieltags */
function todayStart(g, now) {
  if (g.clock?.turbo) { try { return g.clock.tradingDayStart(0, now); } catch { return now - (Number(g.cfg.dayMs) || DAY); } }
  const q = tzParts(now, g.cfg.timezone);
  return zonedTs(q.y, q.m, q.d, 0, 0, g.cfg.timezone);
}
/** kleine Überschrift über einem Abschnitt */
const secHead = (o, y, text, right = '') => headPair(o, y, text, right);
/** Rahmen-Hinweis ohne Daten (Überschrift, Erklärtext) */
function emptyBox(o, y, B, title, text) {
  const ls = wrap(text, 18, CW - 40, 6);
  const h = Math.min(B - y, 76 + ls.length * lh(18, 24));
  o.push(R(PX + 1, y + 1, CW - 2, h, { stroke: D, sw: 2, r: 14 }));
  o.push(T(PX + 20, y + 46, fit(title, 26, CW - 40, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
  ls.forEach((l, i) => { if (y + 80 + i * 24 < y + h - 6) o.push(T(PX + 20, y + 80 + i * lh(18, 24), l, { size: 18, c: D })); });
  return y + h;
}
/** Hinweiszeile „+N weitere“ */
function moreLine(o, y, n, what = 'weitere') {
  if (n > 0) o.push(T(PX, y, `+${num(n, 0)} ${what}`, { size: 15, w: 600, c: D }));
}

// ================================================================ Berichtssaison
/** Handelstage rund um heute, in denen Berichte zur Saison zählen (Firmen berichten gestaffelt über eine Woche) */
const SEASON_SPAN = 4;
export const SEASON_ROWS = 8;
const CHIPS_MAX = 12;
/** Berichte und Termine der Computerfirmen rund um heute: {reported: [{s, q, rel}], upcoming: [{s, k}], off} */
function seasonScan(g, now) {
  const off = dayOff(g, now);
  const reported = [], upcoming = [];
  for (const s of g.listed?.() ?? []) {
    if (!isNpc(s)) continue;
    const q = s.fund.quarters?.at?.(-1);
    if (q && Number.isFinite(q.day)) { const rel = g.day - q.day + off; if (rel >= 0 && rel <= SEASON_SPAN) reported.push({ s, q, rel }); }
    const k = s.fund.nextEarningsDay - g.day;
    if (Number.isFinite(k) && k - off >= 0 && k - off <= SEASON_SPAN) upcoming.push({ s, k });
  }
  return { reported, upcoming, off };
}
/**
 * Berichtssaison sichtbar: mindestens drei Computerfirmen berichten in den Handelstagen um heute (±4), und heute oder am
 * nächsten Handelstag berichtet eine bzw. am letzten Handelstag hat eine berichtet – also vom Vortag der ersten bis zum
 * Tag nach den letzten Zahlen der Saison.
 */
export function seasonVisible(g, now = g.clock?.now?.() ?? Date.now()) {
  try {
    const { reported, upcoming, off } = seasonScan(g, now);
    if (reported.length + upcoming.length < 3) return false;
    return reported.some((x) => x.rel <= 1) || upcoming.some((x) => x.k - off <= 1);
  } catch { return false; }
}
/** Ton der Telefonkonferenz: häufigster Ton der Antworten (Gleichstand: der erste) */
function callTone(g, sym, day) {
  const c = (g.npcCall?.calls ?? []).find((x) => x.sym === sym && x.day === day);
  if (!c) return null;
  const n = new Map();
  for (const x of c.parts ?? []) if (x.role === 'a' && x.tone) n.set(x.tone, (n.get(x.tone) ?? 0) + 1);
  let best = null;
  for (const [t, k] of n) if (!best || k > best[1]) best = [t, k];
  return best ? TONE_LABEL[best[0]] ?? best[0] : null;
}
/** Kursreaktion auf die Zahlen: am Berichtstag die Tagesveränderung (vor der Eröffnung die Indikation), sonst Schluss zu Schluss */
function reaction(g, s, q) {
  if (q.day === g.day) {
    const ph = g.market?.phase;
    if (ph === 'preopen' || ph === 'opening') { const ind = indication(g, s); return ind ? { ch: r1(ind.change), pre: true } : null; }
    return { ch: r1(dayChangePct(s)), pre: false };
  }
  try {
    const bars = g.store?.dailyBarsFrom?.(s.symbol, q.day - 1) ?? [];
    const a = bars.find((b) => b.day === q.day - 1), b = bars.find((x) => x.day === q.day);
    if (a?.c > 0 && b?.c > 0) return { ch: r1((b.c / a.c - 1) * 100), pre: false };
  } catch { /* ohne Speicher */ }
  return null;
}
/** Jahresprognose zum Bericht: angehoben, gesenkt, bestätigt oder neu (nur wenn sie am Berichtstag gesetzt wurde) */
function guideOf(s, q) {
  const gd = s.fund?.gd;
  return gd && gd.day === q.day && gd.st ? String(gd.st) : null;
}
const relText = (rel) => (rel <= 0 ? 'heute' : rel === 1 ? 'Vortag' : `vor ${rel} Tagen`);

function seasonModel(g, p, now) {
  const { reported, upcoming, off } = seasonScan(g, now);
  const active = seasonVisible(g, now);
  const ownRank = (sym) => { const o = ownOf(p, sym); return o === 'Depot' || o === 'Short' ? 0 : o === 'Merkliste' ? 1 : 2; };
  const chip = (s) => ({ sym: s.symbol, own: ownOf(p, s.symbol) });
  const chipSort = (a, b) => ownRank(a.sym) - ownRank(b.sym) || a.sym.localeCompare(b.sym);
  if (!active) {
    // nächste Saison: frühester Zahlentermin der Computerfirmen
    let next = null;
    for (const s of g.listed?.() ?? []) if (isNpc(s) && Number.isFinite(s.fund.nextEarningsDay) && s.fund.nextEarningsDay > g.day && (next === null || s.fund.nextEarningsDay < next)) next = s.fund.nextEarningsDay;
    return { active: false, next: next === null ? '' : dayLabel(g, next - g.day, now, off) };
  }
  // heute: schon berichtet (seit der Vorbörse) und noch ausstehend; nächster Handelstag
  const todayList = [...reported.filter((x) => x.rel === 0).map((x) => x.s), ...upcoming.filter((x) => x.k - off <= 0).map((x) => x.s)].map(chip).sort(chipSort);
  const nextK = upcoming.filter((x) => x.k - off >= 1).reduce((m, x) => Math.min(m, x.k), Infinity);
  const nextList = Number.isFinite(nextK) ? upcoming.filter((x) => x.k === nextK).map((x) => chip(x.s)).sort(chipSort) : [];
  const rows = reported.map(({ s, q, rel }) => ({
    sym: s.symbol, name: String(s.name ?? '').slice(0, 60), own: ownOf(p, s.symbol), when: relText(rel), rel, q: String(q.label ?? ''),
    sur: r1((Number(q.surprise) || 0) * 100), react: reaction(g, s, q), guide: guideOf(s, q), tone: callTone(g, s.symbol, q.day),
  })).sort((a, b) => ownRank(a.sym) - ownRank(b.sym) || a.rel - b.rel || Math.abs(b.sur) - Math.abs(a.sur) || a.sym.localeCompare(b.sym));
  const quarter = rows.map((x) => x.q).find(Boolean) ?? '';
  return {
    active: true, quarter, done: reported.length, open: upcoming.length,
    today: todayList.slice(0, CHIPS_MAX), todayMore: Math.max(0, todayList.length - CHIPS_MAX),
    nextLabel: Number.isFinite(nextK) ? dayLabel(g, nextK, now, off) : '', nextList: nextList.slice(0, CHIPS_MAX), nextMore: Math.max(0, nextList.length - CHIPS_MAX),
    rows: rows.slice(0, SEASON_ROWS).map(({ rel, q, ...x }) => x), more: Math.max(0, rows.length - SEASON_ROWS),
  };
}

/** Kürzel als Chips (eigene schwarz hinterlegt), höchstens zwei Zeilen; liefert y unter den Chips */
function chips(o, y, list, more) {
  const h = 28, gap = 8;
  let x = PX, row = 0, shown = 0;
  for (const c of list) {
    const label = c.sym;
    const w = textWidth(label, 16, { weight: 700 }) + 18;
    if (x + w > RX - 70 && x > PX) { if (row === 1) break; row++; x = PX; }
    const yy = y + row * (h + gap);
    o.push(R(x + 1, yy + 1, w - 2, h - 2, c.own ? { fill: K, r: 6 } : { stroke: K, sw: 2, r: 6 }));
    o.push(T(x + w / 2, yy + 20, label, { size: 16, w: 700, c: c.own ? WH : K, a: 'middle' }));
    x += w + gap;
    shown++;
  }
  const rest = list.length - shown + more;
  if (rest > 0) o.push(T(x + 2, y + row * (h + gap) + 20, `+${rest}`, { size: 16, w: 700, c: D }));
  return y + (row + 1) * (h + gap);
}

const berichte = (n) => `${num(n, 0)} ${n === 1 ? 'Bericht' : 'Berichte'}`;
function svgSeason(d, B) {
  const o = [];
  if (!d.active) {
    emptyBox(o, 80, B, 'Gerade keine Berichtssaison', `Diese Seite erscheint auf dem Gerät nur in der Woche, in der die Computerfirmen ihre Quartalszahlen vorlegen.${d.next ? ` Nächste Zahlen: ${d.next}.` : ''}`);
    return o.join('');
  }
  let y = 84;
  secHead(o, y, 'Heute', d.today.length ? berichte(d.today.length + d.todayMore) : '');
  y += 10;
  if (d.today.length) y = chips(o, y, d.today, d.todayMore);
  else { o.push(T(PX, y + 22, 'Heute berichtet niemand.', { size: 17, c: D })); y += 36; }
  y += 18;
  secHead(o, y, d.nextLabel || 'Nächster Handelstag', d.nextList.length ? berichte(d.nextList.length + d.nextMore) : '');
  y += 10;
  if (d.nextList.length) y = chips(o, y, d.nextList, d.nextMore);
  else { o.push(T(PX, y + 22, 'Danach keine weiteren Zahlen in dieser Saison.', { size: 17, c: D })); y += 36; }
  y += 18;
  secHead(o, y, `Berichte${d.quarter ? ` ${d.quarter}` : ''}`, 'Überraschung');
  y += 8;
  if (!d.rows.length) { o.push(T(PX, y + 26, 'Noch keine Zahlen in dieser Saison.', { size: 17, c: D })); return o.join(''); }
  const mf = minFont();
  const rh = Math.max(60, 2 * mf + 24), b1 = mf + 9, b2 = rh - 10;
  let shown = 0;
  for (const r of d.rows) {
    if (y + rh > B - (d.rows.length - shown + d.more > 1 ? 22 : 0)) break;
    o.push(Ln(PX, y, RX, y, L, 1));
    const sur = pct(r.sur, 1);
    const sw = textWidth(sur, 21, { weight: 700 });
    o.push(T(RX, y + b1, sur, { size: 21, w: 700, a: 'end' }));
    let x = PX;
    o.push(T(x, y + b1, r.sym, { size: 19, w: 700 }));
    x += textWidth(r.sym, 19, { weight: 700 }) + 10;
    if (r.own) { const b = badge(x, y + b1 - effSize(11) - 1, r.own, 11); o.push(b.svg); x += b.w + 8; }
    if (mf < 20 && RX - sw - 14 - x > 40) o.push(T(x, y + b1, fit(r.name, 16, RX - sw - 14 - x, {}), { size: 16, c: D }));
    // „Kurs ±0,0 %“ (etwa außerhalb der Handelszeit am Berichtstag) sagt nichts – weglassen
    const parts = [r.react && r.react.ch !== 0 ? `Kurs ${pct(r.react.ch, 1)}${r.react.pre ? ' (Ind.)' : ''}` : '', r.guide ? `Prognose ${r.guide}` : '', r.tone ? `Ton ${r.tone}` : ''].filter(Boolean);
    const ww = textWidth(r.when, 15) + 12;
    // passt nicht alles, fällt das Letzte weg (Ton, dann Prognose) statt mitten im Wort zu enden
    while (parts.length > 1 && textWidth(parts.join(' · '), 16) > CW - ww) parts.pop();
    o.push(T(PX, y + b2, fit(parts.join(' · ') || 'keine Angaben', 16, CW - ww), { size: 16, c: K }));
    o.push(T(RX, y + b2, r.when, { size: 15, c: D, a: 'end' }));
    y += rh;
    shown++;
  }
  moreLine(o, y + 18, d.rows.length - shown + d.more);
  return o.join('');
}

// ================================================================ Orders & Risiko
/** Schwellen für den Ereignis-Sprung: Knock-out-Nähe in Prozent, Margin-Auslastung in Prozent */
export const RISK_DEFAULT = Object.freeze({ ko: 3, margin: 80 });
export const RISK_KO_CHOICES = [1, 2, 3, 5, 8];
export const RISK_MARGIN_CHOICES = [60, 70, 80, 90];
export function riskPrefs(p) {
  const r = p?.eink?.risk ?? {};
  return { ko: RISK_KO_CHOICES.includes(r.ko) ? r.ko : RISK_DEFAULT.ko, margin: RISK_MARGIN_CHOICES.includes(r.margin) ? r.margin : RISK_DEFAULT.margin };
}
/** Schwellen ändern ({ko, margin}; fehlende bleiben) */
export function setRiskPrefs(g, p, { ko, margin } = {}) {
  const next = { ...riskPrefs(p) };
  if (ko !== undefined) { const v = Number(ko); if (!RISK_KO_CHOICES.includes(v)) throw new Error('Knock-out-Nähe: unbekannter Wert'); next.ko = v; }
  if (margin !== undefined) { const v = Number(margin); if (!RISK_MARGIN_CHOICES.includes(v)) throw new Error('Margin-Auslastung: unbekannter Wert'); next.margin = v; }
  p.eink = { ...(p.eink ?? {}), risk: next };
  g.markDirty?.(p);
  return riskPrefs(p);
}
/** Hauptdepot und eigene Battle-Depots */
function accountsOf(g, p) {
  const out = [p];
  try { for (const a of g.battleAccounts?.values?.() ?? []) if (a?.owner === p.id) out.push(a); } catch { /* ohne Battles */ }
  return out;
}
/** Turbos mit Abstand zur Schwelle (Prozent) und Optionsscheine, größte Position zuerst */
function leversOf(g, p) {
  const out = [];
  if (!g.derivs) return out;
  for (const acc of accountsOf(g, p)) {
    let list = [];
    try { list = g.derivs.positions(acc); } catch { list = []; }
    for (const x of list) {
      const turbo = x.kind === 'long' || x.kind === 'short';
      out.push({
        id: x.id, name: String(x.name ?? x.id).slice(0, 60), turbo, battle: acc !== p,
        dist: turbo && Number.isFinite(x.dist) ? r1(x.dist * 100) : null, ko: turbo ? r2(x.ko) : null,
        days: !turbo && Number.isFinite(x.daysLeft) ? x.daysLeft : null, value: Math.round(x.value ?? 0), pnl: Number.isFinite(x.pnlPct) ? Math.round(x.pnlPct) : null,
      });
    }
  }
  return out.sort((a, b) => b.value - a.value || a.id.localeCompare(b.id));
}
/** Margin-Auslastung des Hauptdepots in Prozent (≥ 100 = Margin Call) oder null ohne Leerverkäufe */
function marginOf(g, p) {
  let m = null;
  try { m = g.margin(p); } catch { m = null; }
  if (!m || !(m.short > 0)) return null;
  return { pct: Math.round((m.usage ?? 0) * 100), short: Math.round(m.short), room: Math.round(m.shortCapacity ?? 0) };
}
/**
 * Risiko-Alarme für den Ereignis-Sprung: Turbos näher an der Knock-out-Schwelle als ko %, Margin-Auslastung ab margin %.
 * Kennungen enthalten den Handelstag – je Produkt bzw. Margin also höchstens ein Sprung am Tag.
 */
export function riskAlarms(g, p) {
  const pr = riskPrefs(p);
  const out = [];
  for (const x of leversOf(g, p)) if (x.turbo && x.dist !== null && x.dist < pr.ko) out.push({ key: `ko:${x.id}:${g.day}`, kind: 'ko', name: x.name });
  const m = marginOf(g, p);
  if (m && m.pct >= pr.margin) out.push({ key: `mg:${g.day}`, kind: 'margin' });
  return out;
}
const SIDE = { buy: 'Kauf', sell: 'Verkauf' };
export const ORDER_ROWS = 5, FILL_ROWS = 4, LEVER_ROWS = 4;
/** offene Orders: Orderbuch und bedingte Orders mit Abstand des Kurses zu Limit bzw. Auslöser (Prozent, nächste zuerst) */
function openOrders(g, p) {
  const out = [];
  for (const s of g.stocks?.values?.() ?? []) {
    let list = [];
    try { list = s.book?.openOrdersOf?.(p.id) ?? []; } catch { list = []; }
    for (const o of list) {
      const px = o.type === 'limit' && o.price > 0 ? o.price : null;
      out.push({ sym: s.symbol, kind: `${px ? 'Limit' : 'Markt'} ${SIDE[o.side] ?? ''}`.trim(), qty: Math.max(0, (o.qty ?? 0) - (o.filled ?? 0)), px: r2(px), dist: px && s.last > 0 ? r1((px / s.last - 1) * 100) : null });
    }
  }
  for (const c of g.ex?.condOrders ?? []) {
    if (c.accountId !== p.id) continue;
    const s = g.stocks.get(c.symbol);
    let trig = null;
    try { trig = g.ex.condTrigger(c); } catch { trig = c.trigger ?? null; }
    out.push({ sym: c.symbol, kind: `${COND_LABEL[c.type] ?? 'Bedingt'} ${SIDE[c.side] ?? ''}`.trim(), qty: c.qty ?? 0, px: r2(trig), dist: trig > 0 && s?.last > 0 ? r1((trig / s.last - 1) * 100) : null });
  }
  return out.sort((a, b) => (a.dist === null) - (b.dist === null) || Math.abs(a.dist ?? 0) - Math.abs(b.dist ?? 0) || a.sym.localeCompare(b.sym));
}
/** heute ausgeführte Orders (Teilausführungen einer Order zusammengefasst), neueste zuerst */
function fillsToday(g, p, now) {
  let fills = [];
  try { fills = g.store?.fillsSince?.(p.id, todayStart(g, now)) ?? []; } catch { fills = []; }
  const tz = g.cfg.timezone;
  const out = [];
  for (const f of fills) {
    if ((f.side !== 'buy' && f.side !== 'sell') || !['trade', 'deriv'].includes(f.kind ?? 'trade') || String(f.account).startsWith('f:')) continue;
    const last = out.at(-1);
    if (last && last.key === `${f.account}|${f.symbol}|${f.side}` && f.ts - last.ts <= 120_000) { last.cost += f.qty * f.price; last.qty += f.qty; last.ts = f.ts; continue; }
    out.push({ key: `${f.account}|${f.symbol}|${f.side}`, ts: f.ts, sym: f.symbol, side: f.side, qty: f.qty, cost: f.qty * f.price, deriv: f.kind === 'deriv', battle: f.account !== p.id });
  }
  return out.reverse().map((x) => ({
    at: hm(x.ts, tz), side: SIDE[x.side], qty: x.qty, px: r2(x.qty > 0 ? x.cost / x.qty : null), battle: x.battle,
    sym: x.deriv ? String(g.derivs?.products?.get?.(x.sym) ? g.derivs.name(g.derivs.products.get(x.sym)) : x.sym).slice(0, 60) : x.sym,
  }));
}
function ordersModel(g, p, now) {
  const pr = riskPrefs(p);
  const orders = openOrders(g, p), fills = fillsToday(g, p, now), levers = leversOf(g, p);
  const margin = marginOf(g, p);
  const near = levers.filter((x) => x.turbo && x.dist !== null && x.dist < pr.ko).sort((a, b) => a.dist - b.dist);
  // nahe Turbos zuerst, dann nach Wert
  const lv = [...near, ...levers.filter((x) => !near.includes(x))];
  return {
    thr: pr, alarm: { ko: near.slice(0, 2).map((x) => ({ name: x.name, dist: x.dist })), koMore: Math.max(0, near.length - 2), margin: !!margin && margin.pct >= pr.margin },
    margin: margin ? { ...margin, high: margin.pct >= pr.margin } : null,
    levers: lv.slice(0, LEVER_ROWS).map((x) => { const { id, value, ...rest } = x; return { ...rest, near: near.includes(x) }; }), leversMore: Math.max(0, lv.length - LEVER_ROWS),
    orders: orders.slice(0, ORDER_ROWS), ordersMore: Math.max(0, orders.length - ORDER_ROWS),
    fills: fills.slice(0, FILL_ROWS), fillsMore: Math.max(0, fills.length - FILL_ROWS),
  };
}
const ordersRight = (d) => (d.alarm.ko.length || d.alarm.margin ? 'Achtung' : `${num(d.orders.length + d.ordersMore, 0)} offen`);

function svgOrders(d, B) {
  const o = [];
  let y = 66;
  // Warnkasten: Knock-out nah, Margin hoch
  const warn = [
    ...d.alarm.ko.map((x) => `Knock-out nah (${num(x.dist, 1)} %): ${x.name}`),
    ...(d.alarm.koMore ? [`und ${d.alarm.koMore} weitere Turbos unter ${num(d.thr.ko, 0)} %`] : []),
    ...(d.alarm.margin && d.margin ? [`Margin ${num(d.margin.pct, 0)} % ausgelastet – ab 100 % Margin Call`] : []),
  ];
  if (warn.length) {
    const h = 20 + warn.length * 26;
    o.push(R(PX, y, CW, h, { fill: K, r: 10 }));
    warn.forEach((t, i) => o.push(T(PX + 14, y + 30 + i * 26, fit(t, 18, CW - 28, { weight: 700 }), { size: 18, w: 700, c: WH })));
    y += h + 12;
  }
  // Margin
  y += 18;
  secHead(o, y, 'Margin', d.margin ? `Warnung ab ${num(d.thr.margin, 0)} %` : '');
  if (d.margin) {
    o.push(T(RX, y + 34, `${num(d.margin.pct, 0)} %`, { size: 24, w: 700, a: 'end' }));
    o.push(bar(PX, y + 14, CW - 90, 24, d.margin.pct / 100));
    // Marke an der Warnschwelle
    const mx = PX + 3 + (CW - 96) * Math.min(1, d.thr.margin / 100);
    o.push(Ln(mx.toFixed(1), y + 8, mx.toFixed(1), y + 44, K, 2));
    o.push(T(PX, y + 64, fit(`Leerverkauft ${eur(d.margin.short)} · Spielraum ${eur(d.margin.room)}`, 16, CW), { size: 16, c: D }));
    y += 76;
  } else { o.push(T(PX, y + 28, 'Keine Leerverkäufe – die Margin ist nicht in Gebrauch.', { size: 17, c: D })); y += 40; }
  // Hebelprodukte
  y += 18;
  secHead(o, y, 'Hebelprodukte', d.levers.length ? `Knock-out-Warnung unter ${num(d.thr.ko, 0)} %` : '');
  y += 6;
  if (!d.levers.length) { o.push(T(PX, y + 24, 'Keine Optionsscheine oder Turbos im Depot.', { size: 17, c: D })); y += 34; }
  for (const x of d.levers) {
    if (y + 34 > B - 60) break;
    const right = x.turbo ? (x.dist !== null ? `KO ${num(x.dist, 1)} %` : 'KO –') : x.days !== null ? `fällig in ${num(x.days, 0)} T.` : '';
    const rw = textWidth(right, 18, { weight: 700 }) + (x.near ? 16 : 0);
    if (x.near) o.push(R(RX - rw - 2, y + 7, rw + 4, 28, { fill: K, r: 6 }));
    o.push(T(x.near ? RX - 8 : RX, y + 27, right, { size: 18, w: 700, c: x.near ? WH : K, a: 'end' }));
    const pnl = Number.isFinite(x.pnl) ? ` · ${pct(x.pnl, 0)}` : '';
    o.push(T(PX, y + 27, fit(`${x.name}${x.battle ? ' (Battle)' : ''}${pnl}`, 17, CW - rw - 14, { weight: 600 }), { size: 17, w: 600 }));
    y += 34;
  }
  if (d.leversMore) { moreLine(o, y + 16, d.leversMore); y += 22; }
  // offene Orders
  y += 22;
  secHead(o, y, 'Offene Orders', d.orders.length ? 'Abstand zum Kurs' : '');
  y += 6;
  if (!d.orders.length) { o.push(T(PX, y + 24, 'Keine offenen Orders.', { size: 17, c: D })); y += 34; }
  let shown = 0;
  for (const x of d.orders) {
    if (y + 32 > B - 56) break;
    const right = x.dist !== null ? pct(x.dist, 1) : 'zur Eröffnung';
    const rw = textWidth(right, 18, { weight: 700 });
    o.push(T(RX, y + 25, right, { size: 18, w: 700, a: 'end' }));
    o.push(T(PX, y + 25, fit(`${x.sym} · ${x.kind} ${num(x.qty, 0)}${x.px ? ` zu ${num(x.px, 2)} €` : ''}`, 17, CW - rw - 14), { size: 17 }));
    y += 32;
    shown++;
  }
  if (d.orders.length - shown + d.ordersMore > 0) { moreLine(o, y + 16, d.orders.length - shown + d.ordersMore); y += 22; }
  // heute ausgeführt
  if (y + 60 <= B) {
    y += 22;
    secHead(o, y, 'Heute ausgeführt');
    y += 4;
    if (!d.fills.length) o.push(T(PX, y + 24, 'Heute noch keine Ausführung.', { size: 17, c: D }));
    let n = 0;
    for (const x of d.fills) {
      if (y + 30 > B) break;
      o.push(T(PX, y + 24, fit(`${x.at} ${x.side} ${num(x.qty, 0)} × ${x.sym}${x.px ? ` zu ${num(x.px, 2)} €` : ''}${x.battle ? ' (Battle)' : ''}`, 17, CW), { size: 17 }));
      y += 28;
      n++;
    }
    const rest = d.fills.length - n + d.fillsMore;
    if (rest > 0 && y + 20 <= B) moreLine(o, y + 18, rest);
  }
  return o.join('');
}

// ================================================================ Kampagne & HV
export const CAMPAIGN_ITEMS = 2;
const boardDays = (g) => { const v = Number(g.cfg?.pActBoardDays); return Math.round(Math.min(250, Math.max(1, Number.isFinite(v) ? v : 20))); };
/** Rolle des Spielers in einer Kampagne oder '' */
function campaignRole(g, p, c) {
  if (c.pid === p.id) return 'Initiator';
  if (c.clan) { try { if (g.clubs?.clubOf?.(p.id)?.id === c.clan.id) return 'Clan'; } catch { /* ohne Clan */ } }
  const pl = c.pledges?.[p.id];
  return pl ? (pl.side === 'pro' ? 'Unterstützer' : 'Gegenseite') : '';
}
/** laufende Kampagnen mit Beteiligung des Spielers und Bieterkämpfe um gehaltene Werte (nur die Kennung, für die Sichtbarkeit) */
function campaignRefs(g, p) {
  const out = [];
  for (const c of g.pAct?.list ?? []) if (c?.status === 'aktiv' && campaignRole(g, p, c)) out.push({ type: 'kampagne', c });
  for (const o of g.corp?.offers ?? []) if (o?.rival && !o.mandatory && !o.partial && (p.positions?.[o.target]?.qty ?? 0) > 0) out.push({ type: 'bieter', o });
  return out;
}
export function campaignVisible(g, p) {
  try { return campaignRefs(g, p).length > 0; } catch { return false; }
}
function campaignItem(g, p, c, now) {
  const tz = g.cfg.timezone;
  const s = g.stocks.get(c.sym);
  let sup = null;
  try { sup = s ? g.pAct.support(c, s) : null; } catch { sup = null; }
  let at = null, stage = '', label = '';
  const m = c.agm ? (g.agm?.open ?? []).find((x) => x.id === c.agm) : null;
  if (c.route === 'hv') {
    if (m && Number.isFinite(m.endsAt)) {
      at = m.endsAt; label = 'Hauptversammlung';
      stage = !m.cut && Number.isFinite(m.cutAt) && m.cutAt > now ? `Gegenantrag steht · Stichtag ${when(m.cutAt, now, tz)}` : 'Gegenantrag steht · Unterstützer stimmen mit';
    } else { label = 'Hauptversammlung'; stage = 'Gegenantrag mit der Einladung zur Hauptversammlung'; }
  } else {
    const k = Math.max(0, (c.routeDay ?? c.day) + boardDays(g) - g.day);
    at = dayTs(g, k, now); label = 'Antwort des Vorstands';
    stage = `Der Vorstand antwortet in ${num(k, 0)} Handelstagen`;
  }
  return {
    type: 'kampagne', sym: c.sym, name: String(c.name ?? s?.name ?? c.sym).slice(0, 60), demand: DEMANDS[c.demand]?.label ?? String(c.demand),
    role: campaignRole(g, p, c), by: String(c.who ?? '').slice(0, 40),
    pro: sup ? r1(sup.pro * 100) : null, contra: sup ? r1(sup.contra * 100) : null, score: sup ? Math.round(sup.score * 100) : null, n: sup?.n ?? 0,
    full: r1(Math.min(100, Math.max(1, Number(g.cfg?.pActFullPct) || 10))),
    label, stage, ends: Number.isFinite(at) ? when(at, now, tz) : '', countdown: Number.isFinite(at) && at > now ? countdown(at - now) : '',
  };
}
function bidItem(g, p, o, now) {
  const tz = g.cfg.timezone;
  const t = g.stocks.get(o.target), a = g.stocks.get(o.bidder), b = g.stocks.get(o.rival.bidder);
  const w = warOdds(o);
  const at = dayTs(g, o.endDay - g.day, now);
  const mine = o.tenders?.[p.id] ? 'A' : o.rival.tenders?.[p.id] ? 'B' : '';
  return {
    type: 'bieter', sym: o.target, name: String(t?.name ?? o.target).slice(0, 60), qty: Math.max(0, p.positions?.[o.target]?.qty ?? 0), last: r2(t?.last),
    a: { name: String(a?.name ?? o.bidder).slice(0, 40), px: r2(o.price), chance: Math.round(w.a * 100) },
    b: { name: String(b?.name ?? o.rival.bidder).slice(0, 40), px: r2(o.rival.price), chance: Math.round(w.b * 100), knight: !!o.rival.knight },
    lead: w.lead, mine, raised: !!o.raised,
    ends: Number.isFinite(at) ? when(at, now, tz) : '', countdown: Number.isFinite(at) && at > now ? countdown(at - now) : '', days: Math.max(0, o.endDay - g.day),
  };
}
function campaignModel(g, p, now) {
  const refs = campaignRefs(g, p);
  const items = refs.map((r) => (r.type === 'kampagne' ? campaignItem(g, p, r.c, now) : bidItem(g, p, r.o, now)));
  // eigene Kampagne zuerst, dann Bieterkämpfe nach Frist, dann Kampagnen mit Zusage
  const rank = (x) => (x.type === 'kampagne' && (x.role === 'Initiator' || x.role === 'Clan') ? 0 : x.type === 'bieter' ? 1 : 2);
  items.sort((x, y) => rank(x) - rank(y) || (x.days ?? 0) - (y.days ?? 0) || x.sym.localeCompare(y.sym));
  return { active: items.length > 0, items: items.slice(0, CAMPAIGN_ITEMS), more: Math.max(0, items.length - CAMPAIGN_ITEMS) };
}
/** schwarzer Kasten mit Frist links und Zeitpunkt rechts */
function deadlineBox(o, y, label, cd, ends) {
  const h = 66;
  o.push(R(PX, y, CW, h, { fill: K, r: 12 }));
  o.push(T(PX + 16, y + 24, label.toUpperCase(), { size: 14, w: 600, c: L, ls: 1.2 }));
  o.push(T(PX + 16, y + 54, fit(cd ? cd.replace(/^in /, 'noch ').replace(/ Tagen$/, ' Tage') : 'Termin offen', 26, CW - 200, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, c: WH, fam: 'Inter Display' }));
  if (ends) o.push(T(RX - 16, y + 54, fit(ends, 19, 170, { weight: 600 }), { size: 19, w: 600, c: L, a: 'end' }));
  return y + h;
}
function svgCampaignItem(o, x, y) {
  o.push(T(PX, y + 16, fit(`Kampagne · ${x.demand}${x.role ? ` · du: ${x.role}` : ''}`.toUpperCase(), 14, CW, { weight: 700 }), { size: 14, w: 700, c: D, ls: 1.2 }));
  o.push(T(PX, y + 48, fit(`${x.name} (${x.sym})`, 26, CW, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
  o.push(T(PX, y + 74, fit(`von ${x.by}${x.n ? ` · ${num(x.n, 0)} ${x.n === 1 ? 'Zusage' : 'Zusagen'}` : ''}`, 17, CW), { size: 17, c: D }));
  y += 88;
  // Stimmenstand: dafür und dagegen in Prozent der Aktien; Maßstab: volle Wirkung ab full %
  const mx = Math.max(x.full, x.pro ?? 0, x.contra ?? 0);
  for (const [lbl, v, me] of [['Dafür', x.pro, true], ['Dagegen', x.contra, false]]) {
    o.push(T(PX, y + 20, lbl, { size: 18, w: me ? 700 : 400 }));
    o.push(T(RX, y + 20, v === null ? '–' : `${num(v, 1)} %`, { size: 19, w: 700, a: 'end' }));
    const w = Math.max(2, ((v ?? 0) / mx) * (CW - 190));
    o.push(R(PX + 100, y + 6, CW - 190, 18, { stroke: D, sw: 1.5, r: 4 }));
    o.push(R(PX + 100, y + 6, w, 18, { fill: me ? K : D, r: 4 }));
    y += 32;
  }
  o.push(T(PX, y + 18, fit(`${x.stage}${x.score !== null ? ` · Rückhalt ${num(x.score, 0)} %` : ''}`, 16, CW), { size: 16, c: D }));
  y += 30;
  return deadlineBox(o, y, x.label, x.countdown, x.ends);
}
function svgBidItem(o, x, y) {
  o.push(T(PX, y + 16, fit(`Bieterkampf · ${x.sym}${x.qty ? ` · du hältst ${num(x.qty, 0)}` : ''}`.toUpperCase(), 14, CW, { weight: 700 }), { size: 14, w: 700, c: D, ls: 1.2 }));
  o.push(T(PX, y + 48, fit(x.name, 26, CW, { family: 'Inter Display', weight: 700 }), { size: 26, w: 700, fam: 'Inter Display' }));
  y += 62;
  for (const [k, b] of [['A', x.a], ['B', x.b]]) {
    const lead = x.lead === k.toLowerCase();
    const h = 44;
    o.push(R(PX + 1, y + 1, CW - 2, h - 2, lead ? { fill: K, r: 8 } : { stroke: K, sw: 2, r: 8 }));
    const c = lead ? WH : K;
    const right = `${num(b.px, 2)} € · ${num(b.chance, 0)} %`;
    const rw = textWidth(right, 19, { weight: 700 });
    o.push(T(RX - 12, y + 29, right, { size: 19, w: 700, c, a: 'end' }));
    const tag = `${k}${x.mine === k ? ' (angedient)' : ''}${b.knight ? ' · weißer Ritter' : ''}`;
    o.push(T(PX + 12, y + 29, fit(`${tag}: ${b.name}`, 18, CW - rw - 36, { weight: 600 }), { size: 18, w: 600, c }));
    y += h + 6;
  }
  o.push(T(PX, y + 18, fit(`Kurs ${num(x.last, 2)} € · Gebot und Erfolgschance${x.raised ? ' · A hat nachgebessert' : ''}`, 16, CW), { size: 16, c: D }));
  y += 28;
  return deadlineBox(o, y, 'Ende der Annahmefrist', x.countdown, x.ends);
}
function svgCampaign(d, B) {
  const o = [];
  if (!d.active) {
    emptyBox(o, 80, B, 'Keine laufende Kampagne', 'Diese Seite erscheint auf dem Gerät nur, solange deine Aktionärskampagne läuft (oder eine, der du dich angeschlossen hast) oder um einen Wert in deinem Depot ein Bieterkampf geführt wird.');
    return o.join('');
  }
  let y = 70;
  for (const [i, x] of d.items.entries()) {
    if (i > 0) { o.push(Ln(PX, y + 10, RX, y + 10, K, 2)); y += 22; }
    const need = x.type === 'kampagne' ? 290 : 250;
    if (y + need > B) { moreLine(o, y + 14, d.items.length - i + d.more); return o.join(''); }
    y = x.type === 'kampagne' ? svgCampaignItem(o, x, y) : svgBidItem(o, x, y);
  }
  if (d.more) moreLine(o, Math.min(B - 4, y + 24), d.more);
  return o.join('');
}

// ================================================================ Einbindung (pages.js)
export function eventModel(g, p, id, now) {
  if (id === 'berichtssaison') return seasonModel(g, p, now);
  if (id === 'orders') return ordersModel(g, p, now);
  return campaignModel(g, p, now);
}
/** Orders & Risiko ohne Inhalt: keine offenen Orders, keine Ausführung heute, keine Hebelprodukte, keine Margin (leere Seite überspringen) */
export function ordersEmpty(g, p, now) {
  try { return !openOrders(g, p).length && !fillsToday(g, p, now).length && !leversOf(g, p).length && !marginOf(g, p); } catch { return false; }
}
/** bedingte Seiten dieses Moduls (livepages.js pageVisible) */
export function eventVisible(g, p, id) {
  if (id === 'berichtssaison') return seasonVisible(g);
  if (id === 'kampagne') return campaignVisible(g, p);
  return true;
}
export const EVENT_RIGHT = {
  berichtssaison: (d) => (d.active ? `${num(d.done, 0)} berichtet · ${num(d.open, 0)} offen` : 'keine Saison'),
  orders: ordersRight,
  kampagne: (d) => (d.active ? `${num(d.items.length + d.more, 0)} laufend` : 'nichts läuft'),
};
export const EVENT_BODY = {
  berichtssaison: (d, B) => svgSeason(d, Math.min(B, CONTENT_BOTTOM)),
  orders: (d, B) => svgOrders(d, Math.min(B, CONTENT_BOTTOM)),
  kampagne: (d, B) => svgCampaign(d, Math.min(B, CONTENT_BOTTOM)),
};
