// Inhalte der weiteren Unterlagen für den reMarkable (Schritt 2; Satz in mappen.js): Abendbericht, Wochenbericht,
// Analystenmappe je Aktie, Börsenprospekt, Einladung zur Hauptversammlung und Vorstandsmappe der eigenen Firma. Nur Daten,
// kein Satz – die Modelle sind reine JSON-Objekte (gehen so an den PDF-Worker, pdfjob.js).
//
// Grundsätze wie beim Kurier (kurier.js): nur fiktive Spielinhalte (echte Feed-Meldungen nie, auch nicht in Kursursachen),
// keine Geheimnisse, von fremden Spielern höchstens Namen aus öffentlichen Ranglisten; jede Quelle einzeln abgesichert
// (safe) – fehlt ein Modul, erscheint die Unterlage ohne diesen Teil.
import { tzParts, isTradingDate } from '../calendar.js';
import { SECTORS } from '../world.js';
import { dayClock, whenLabel } from '../steckbrief.js';
import { HINT_LEVER } from './beschluss.js';
import { plain, clip, r2, safe, realTitles, mentionsReal, dateLong, dateKey, hm, KIND_LABEL, WD_LONG, MON, wdOf, quote, whyOf, moodText, isoWeek } from './kurier.js';

const DAY = 86_400_000;
const LIVE = new Set(['opening', 'continuous', 'closing', 'vola']);
const tzOf = (g) => g.cfg?.timezone ?? 'Europe/Berlin';
const nowOf = (g) => g.clock?.now?.() ?? Date.now();
const heldSet = (p) => new Set(Object.entries(p?.positions ?? {}).filter(([, x]) => x?.qty).map(([s]) => s));
const isLive = (g) => LIVE.has(g.market?.phase);
const dayCh = (s) => { const px = s.close > 0 && !LIVE.has(s.phase) ? s.close : s.last; return s.prevClose > 0 && px > 0 ? r2((px / s.prevClose - 1) * 100) : null; };
/** echte Feed-Meldungen (für den Ausschluss) als Menge von Kennungen */
const realIds = (g) => new Set((g.news ?? []).filter((n) => n?.real === true).map((n) => n.id));

/** Kopf jeder Unterlage */
function head(g, p, now) {
  return { player: plain(p?.name ?? '').slice(0, 40), date: dateLong(now, tzOf(g)), dateKey: dateKey(now, tzOf(g)), day: g.day, season: g.season?.n ?? null, stand: `${hm(now, tzOf(g))} Uhr` };
}

/** Durchschnittliche Tagesveränderung je Branche (nur notierte Aktien) */
export function sectorMoves(g) {
  const by = new Map();
  for (const s of g.stocks?.values?.() ?? []) {
    if (s.kind !== 'stock' || s.delisted) continue;
    const ch = dayCh(s);
    if (!Number.isFinite(ch)) continue;
    const b = by.get(s.sector) ?? { n: 0, sum: 0 };
    b.n++; b.sum += ch;
    by.set(s.sector, b);
  }
  return [...by.entries()].map(([k, b]) => ({ key: k, label: SECTORS[k]?.name ?? k, v: r2(b.sum / b.n), n: b.n })).sort((a, b) => b.v - a.v);
}

/** Termine an einem Tag (Zeitzone der Börse), eigene Werte zuerst */
function datesOn(g, p, key, max = 12) {
  const tz = tzOf(g);
  const held = heldSet(p), watch = new Set(p?.watch ?? []);
  const cal = safe(() => g.calendar(p, { pastMs: 0, aheadMs: 4 * DAY, limit: 400 }).items, []) ?? [];
  const list = cal.filter((i) => Number.isFinite(i.ts) && i.kind !== 'auction' && dateKey(i.ts, tz) === key).map((i) => ({
    ts: i.ts, when: hm(i.ts, tz), kind: KIND_LABEL[i.kind] ?? 'Termin', title: clip(i.title, 110), detail: clip(i.detail ?? '', 90),
    mine: i.symbol && held.has(i.symbol) ? 'Depot' : i.symbol && watch.has(i.symbol) ? 'Merkliste' : '',
  }));
  list.sort((a, b) => (b.mine ? 1 : 0) - (a.mine ? 1 : 0) || a.ts - b.ts);
  return { items: list.slice(0, max).sort((a, b) => a.ts - b.ts), more: Math.max(0, list.length - max) };
}

/** nächster Handelstag nach ts (Schlüssel und Bezeichnung) */
function nextTradingDay(ts, tz) {
  for (let k = 1; k < 10; k++) {
    const t = ts + k * DAY;
    const pp = tzParts(t, tz);
    if (isTradingDate(pp.y, pp.m, pp.d)) return { key: dateKey(t, tz), label: `${WD_LONG[wdOf(pp)]}, ${pp.d}. ${MON[pp.m - 1]}` };
  }
  return null;
}

// ================================================================ Abendbericht
/** Abendbericht nach Handelsschluss: Tagesbilanz des Depots, Orders, Index und Branchen, Kursursachen, Termine morgen */
export function abendModel(g, p, { now = nowOf(g) } = {}) {
  const tz = tzOf(g);
  const live = isLive(g);
  const pf = safe(() => g.portfolio(p));
  const rows = pf ? pf.positions.map((x) => {
    const s = g.stocks.get(x.symbol);
    const q = s ? quote(g, s, live) : { px: x.last, ch: x.dayChange };
    const ch = q.ch ?? (Number.isFinite(x.dayChange) ? r2(x.dayChange) : null);
    return { sym: x.symbol, name: clip(s?.name ?? x.symbol, 40), qty: x.qty, px: q.px, ch, value: Math.round(x.value), dayEur: Number.isFinite(ch) && x.value ? Math.round(x.value - x.value / (1 + ch / 100)) : null, pnlPct: r2(x.pnlPct) };
  }) : [];
  const withCh = rows.filter((r) => Number.isFinite(r.ch));
  const winners = [...withCh].filter((r) => r.ch > 0).sort((a, b) => b.ch - a.ch).slice(0, 4);
  const losers = [...withCh].filter((r) => r.ch < 0).sort((a, b) => a.ch - b.ch).slice(0, 4);
  // Orders des Tages (Ausführungen im Journal, heute nach der Zeitzone der Börse)
  const today = dateKey(now, tz);
  let fills = [];
  try { fills = g.store.journal(p.id, g.season.n, 120); } catch { fills = []; }
  fills = [...fills, ...(g.pendingFills ?? []).filter((f) => f.owner === p.id)];
  const orders = fills.filter((f) => Number.isFinite(f.ts) && dateKey(f.ts, tz) === today && (f.side === 'buy' || f.side === 'sell') && f.qty)
    .sort((a, b) => a.ts - b.ts).slice(-14)
    .map((f) => ({ when: hm(f.ts, tz), sym: f.symbol, name: clip(g.stocks.get(f.symbol)?.name ?? f.symbol, 40), side: f.side === 'buy' ? 'Kauf' : 'Verkauf', qty: Math.abs(f.qty), px: r2(f.price), realized: Number(f.realized) ? r2(f.realized) : null, venue: f.kind === 'evening' ? 'Abendhandel' : '' }));
  const open = safe(() => (g.ex.openOrders?.(p.id) ?? []).length, null);
  const why = safe(() => whyOf(g, p, null));
  const sectors = safe(() => sectorMoves(g), []) ?? [];
  const nxt = nextTradingDay(now, tz);
  const dates = nxt ? datesOn(g, p, nxt.key) : { items: [], more: 0 };
  const macro = safe(() => g.econ.publicMacro());
  return {
    kind: 'abend', name: 'Abendbericht', ...head(g, p, now),
    index: why?.index ?? safe(() => { const ix = g.index(); return { name: 'WIBO-10', value: r2(ix.value), change: r2(ix.change) }; }),
    depot: pf ? { equity: Math.round(pf.equity), cash: Math.round(pf.cash), dayEur: Math.round(pf.dayPnL), dayPct: r2(pf.dayPnLPct), ret: r2(pf.returnPct), rank: pf.rank?.rank ?? null, rankOf: pf.rank?.of ?? null, n: rows.length } : null,
    rows: [...rows].sort((a, b) => (b.ch ?? -999) - (a.ch ?? -999)).slice(0, 16), winners, losers, orders, openOrders: open,
    sectors, why, tomorrow: nxt ? { label: nxt.label, ...dates } : null,
    mood: macro ? moodText(macro.sentiment) : null,
  };
}

// ================================================================ Wochenbericht
/** Wochenbericht (samstags): Woche des Depots gegen den Index, Rangliste, beste und schlechteste Entscheidungen, Lernimpuls */
export function wochenberichtModel(g, p, { now = nowOf(g) } = {}) {
  const tz = tzOf(g);
  const t = tzParts(now, tz);
  const wd = (wdOf(t) + 6) % 7;
  const mon = tzParts(now - wd * DAY, tz), fri = tzParts(now + (4 - wd) * DAY, tz);
  const weekStartTs = now - wd * DAY - (t.hh * 3600_000 + t.mm * 60_000);
  // Handelstage der Woche bis heute
  let tdays = 0;
  for (let k = 0; k <= Math.min(wd, 4); k++) { const pp = tzParts(now - (wd - k) * DAY, tz); if (isTradingDate(pp.y, pp.m, pp.d)) tdays++; }
  tdays = Math.max(1, tdays);
  // Verlauf: Schlüsse des Depots (p.eqHist, je Handelsschluss) und des Leitindex (indices hist, je Handelsschluss)
  const eq = (p.eqHist ?? []).filter(Number.isFinite);
  const ix = (safe(() => g.indices.st.hist.WIBO10, []) ?? []).map((x) => x[1]).filter(Number.isFinite);
  const n = Math.min(eq.length, ix.length, tdays + 1);
  const rebase = (a) => (a.length && a[0] > 0 ? a.map((v, i) => [i, r2((v / a[0] - 1) * 100)]) : []);
  const weekEq = n >= 2 ? eq.slice(-n) : [], weekIx = n >= 2 ? ix.slice(-n) : [];
  const sn = Math.min(eq.length, ix.length, Math.max(2, g.cfg?.seasonDays ?? 28) + 1);
  const pf = safe(() => g.portfolio(p));
  // Depotlinie wie die Wochenzahl im Text: Beginn = Depotwert zum Wochenstart, Ende = Depotwert jetzt
  if (weekEq.length >= 2 && pf) {
    if (p.weekStartEquity > 0) weekEq[0] = p.weekStartEquity;
    weekEq[weekEq.length - 1] = g.equity(p);
  }
  const weekPct = pf ? r2((g.equity(p) / Math.max(1, p.weekStartEquity ?? g.cfg.startCash) - 1) * 100) : null;
  const ixWeek = weekIx.length >= 2 ? r2((weekIx.at(-1) / weekIx[0] - 1) * 100) : null;
  // Rangliste: Woche (öffentliche Wochenwertung) und Saison
  const board = safe(() => g.prog.leaderboard());
  const rowsAll = safe(() => g.prog.rows, []) ?? [];
  const ranked = rowsAll.filter((r) => r.ranked && !r.outside).sort((a, b) => b.weekPct - a.weekPct);
  const myWeek = ranked.findIndex((r) => r.id === p.id);
  const top = (board?.week ?? []).filter((r) => !r.bot).slice(0, 5).map((r) => ({ name: plain(r.name).slice(0, 30), pct: r2(r.weekPct), me: plain(r.name) === plain(p.name) }));
  // Entscheidungen der Woche (geschlossene Trades, tradejournal.js)
  const a = safe(() => g.tradeJournal.analysis(p));
  const dec = (a?.decisions ?? []).filter((x) => Number.isFinite(x.ts) && x.ts >= weekStartTs && !x.forced);
  const sorted = [...dec].sort((x, y) => y.pnl - x.pnl);
  const fmtDec = (x) => x && { name: clip(x.name, 40), sym: x.symbol, pnl: r2(x.pnl), pct: x.pct, qty: x.qty, side: x.side, when: `${WD_LONG[wdOf(tzParts(x.ts, tz))]} ${hm(x.ts, tz)}` };
  const best = sorted.filter((x) => x.pnl > 0).slice(0, 3).map(fmtDec);
  const worst = sorted.filter((x) => x.pnl < 0).reverse().slice(0, 3).map(fmtDec);
  // Werte im Depot: Wochenveränderung aus Tagesbalken
  const held = pf ? pf.positions.slice(0, 40) : [];
  const moves = [];
  for (const x of held) {
    const s = g.stocks.get(x.symbol);
    if (!s) continue;
    let bars = [];
    try { bars = g.store.dailyBars(x.symbol, tdays + 2).filter((b) => Number.isFinite(b.c)); } catch { bars = []; }
    const base = bars.length > tdays ? bars.at(-tdays - 1).c : bars[0]?.c;
    const last = s.last;
    if (base > 0 && last > 0) moves.push({ label: s.symbol, name: clip(s.name, 30), v: r2((last / base - 1) * 100), mark: true });
  }
  moves.sort((x, y) => y.v - x.v);
  // Lernimpuls: auffälliges Verhaltensmuster aus der Trade-Auswertung, sonst ein Coach-Hinweis
  const pat = (a?.patterns ?? []).find((x) => x.level === 'warn') ?? (a?.patterns ?? [])[0] ?? null;
  const coachOn = safe(() => g.coach?.cfg?.coachEnabled !== false, false);
  const tip = coachOn ? (safe(() => g.coach.tips(p), []) ?? [])[0] ?? null : null;
  const lesson = pat ? { title: clip(pat.title, 90), text: clip(pat.text ?? pat.detail ?? '', 520), from: 'Trade-Auswertung' }
    : tip ? { title: clip(tip.title, 90), text: clip(tip.text, 520), from: 'Coach' } : null;
  const tipMore = pat && tip ? { title: clip(tip.title, 90), text: clip(tip.text, 380) } : null;
  return {
    kind: 'wochenbericht', name: 'Wochenbericht', ...head(g, p, now),
    week: isoWeek(mon), range: `${mon.d}. ${MON[mon.m - 1]} bis ${fri.d}. ${MON[fri.m - 1]} ${fri.y}`, tradingDays: tdays,
    depot: pf ? { equity: Math.round(pf.equity), weekPct, weekEur: Math.round(g.equity(p) - (p.weekStartEquity ?? g.cfg.startCash)), ret: r2(pf.returnPct), rank: pf.rank?.rank ?? null, rankOf: pf.rank?.of ?? null } : null,
    index: { name: 'WIBO-10', week: ixWeek },
    chart: { depot: rebase(weekEq), index: rebase(weekIx) },
    longer: { depot: rebase(eq.slice(-sn)), index: rebase(ix.slice(-sn)), days: Math.max(0, sn - 1) },
    ranking: { weekRank: myWeek >= 0 ? myWeek + 1 : null, weekOf: ranked.length, top, minTrades: g.cfg?.minTradesRanked ?? null, trades: p.trades ?? 0 },
    trades: { closed: dec.length, wins: dec.filter((x) => x.pnl > 0).length, realized: r2(dec.reduce((s2, x) => s2 + x.pnl, 0)), best, worst },
    moves: moves.slice(0, 12), lesson, tip: tipMore,
  };
}

// ================================================================ Analystenmappe
/** Analystenmappe zu einer Aktie aus dem Firmenporträt (portrait.js) – Porträt, Bilanzverlauf, Kennzahlen, Chronik, Analysten, Kurs */
export function mappeModel(g, symbol, p = null, { now = nowOf(g) } = {}) {
  const sym = String(symbol ?? '').trim().toUpperCase().slice(0, 16);
  const s = g.stocks?.get(sym);
  if (!s || s.kind !== 'stock') throw Object.assign(new Error('Analystenmappen gibt es nur für Aktien'), { status: 400 });
  const pkg = g.portrait.view(sym);
  const reals = realTitles(g), rid = realIds(g);
  const st = pkg.story ?? null;
  const h = pkg.head;
  const pos = p?.positions?.[sym]?.qty ? { qty: p.positions[sym].qty, avg: r2(p.positions[sym].avgCost ?? 0), pnlPct: p.positions[sym].avgCost > 0 ? r2((h.last / p.positions[sym].avgCost - 1) * 100 * Math.sign(p.positions[sym].qty)) : null } : null;
  const an = s.fund?.analysts ?? null;
  const pr = pkg.price ?? {};
  // Kursverlauf auf 100 normiert (Aktie, Index, Branche), höchstens ein Spieljahr
  const yd = pr.yearDays ?? 84;
  const cut = (a) => (a ?? []).filter((x) => Number.isFinite(x[1])).slice(-yd - 1);
  const ser = cut(pr.series), from = ser[0]?.[0] ?? 0;
  const norm = (a) => { const b = (a ?? []).filter((x) => x[0] >= from && Number.isFinite(x[1])); return b.length && b[0][1] > 0 ? b.map((x) => [x[0], r2(x[1] / b[0][1] * 100)]) : []; };
  const news = (pkg.news ?? []).filter((x) => !rid.has(x.id) && !mentionsReal(x.title, reals)).slice(0, 6).map((x) => ({ title: clip(x.title, 160), when: Number.isFinite(x.ts) ? dateLong(x.ts, tzOf(g)) : '', sentiment: x.sentiment }));
  return {
    kind: 'mappe', name: 'Analystenmappe', ...head(g, p, now), symbol: sym,
    head: {
      name: plain(h.name), symbol: sym, sector: h.sectorName, hq: h.hq ?? null, founded: h.founded ?? null, employees: h.employees ?? null, index: h.index,
      last: h.last, change: h.change, mcap: h.mcap, shares: h.shares, rating: h.rating, outlook: h.outlook, listed: h.listed, founder: h.founder ? plain(h.founder) : null,
    },
    desc: clip(st?.short ?? h.desc ?? '', 700), model: clip(st?.model ?? '', 600), products: (st?.products ?? []).slice(0, 6).map((x) => clip(x, 120)),
    founding: clip(st?.founding ?? '', 900), milestones: (st?.milestones ?? []).slice(-8).map((m) => ({ year: m.year, text: clip(m.text, 160) })),
    chances: (st?.chances ?? []).map((x) => clip(x, 260)), risks: (st?.risks ?? []).map((x) => clip(x, 260)),
    quarters: (pkg.quarters ?? []).slice(-8).map((q) => ({ label: q.label, revenue: q.revenue, netIncome: q.netIncome, margin: q.margin, eps: q.eps, est: q.est, surprise: q.surprise === 0 ? 0 : q.surprise,   // -0 (aus Rundung) als 0, das Modell geht als JSON in den PDF-Worker
    div: q.div })),
    years: (pkg.years ?? []).map((y) => ({ label: y.label, revenue: y.revenue, netIncome: y.netIncome, margin: y.margin, eps: y.eps, div: y.div })),
    kpi: pkg.kpi ? { ...pkg.kpi } : null,
    chronicle: (pkg.chronicle?.items ?? []).filter((c) => !mentionsReal(`${c.title} ${c.text ?? ''}`, reals)).slice(0, 14).map((c) => ({ day: c.day ?? null, when: Number.isFinite(c.ts) && c.ts > 0 ? dateLong(c.ts, tzOf(g)) : (c.day ? `Tag ${c.day}` : ''), title: clip(c.title, 140), text: clip(c.text ?? '', 260) })),
    analysts: an ? { buy: an.buy, hold: an.hold, sell: an.sell, target: an.target, low: an.low, high: an.high, ratings: (an.ratings ?? []).map((r) => ({ firm: r.firm, rating: r.rating, target: r.target })) } : null,
    consensus: s.fund?.consensus ?? null,
    fazit: pkg.fazit?.text ? clip(pkg.fazit.text, 1100) : '',
    analyses: (pkg.analyses ?? []).filter((x) => !mentionsReal(x.text, reals)).slice(0, 3).map((x) => ({ dir: x.dir, text: clip(x.text, 300), status: x.status })),
    price: {
      stock: norm(ser), index: norm(pr.index), sector: norm(pr.sector), indexName: pr.indexName, days: ser.length ? ser.at(-1)[0] - ser[0][0] : 0,
      cmp: (pr.cmp ?? []).map((c) => ({ label: c.label, stock: c.stock, index: c.index, sector: c.sector })), year: pr.year ?? null, vola: pr.vola ?? null,
      raw: ser.map((x) => [x[0], x[1]]),
    },
    peers: (pkg.peers ?? []).slice(0, 6).map((x) => ({ symbol: x.symbol, name: clip(x.name, 60), pe: x.pe ?? null, perf: x.perf ?? x.q ?? null, mcap: x.mcap ?? null })),
    news, position: pos,
    nextEarnings: Number.isFinite(pkg.kpi?.nextEarningsIn) ? pkg.kpi.nextEarningsIn : null,
  };
}

// ================================================================ Börsenprospekt
/** Börsenprospekt zu einem laufenden Börsengang (ipo.js, story.js): Zeichnungsfrist, Spanne, Geschäftsmodell, Risiken */
export function prospektModel(g, ipoId, p = null, { now = nowOf(g) } = {}) {
  const x = (g.ipo?.pending ?? []).find((i) => i.id === ipoId) ?? (g.ipo?.pending ?? []).find((i) => i.symbol === ipoId);
  if (!x) throw Object.assign(new Error('Kein laufender Börsengang'), { status: 404 });
  const st = safe(() => g.story?.view?.(x.symbol)) ?? null;
  const at = safe(() => dayClock(g, now)) ?? null;
  const closeTs = at ? safe(() => at(Math.max(0, x.closeDay - g.day))) : null;
  const pr = x.prospectus ?? null;
  const risks = [...(st?.risks ?? [])];
  risks.push('Den inneren Wert des Unternehmens kennt niemand. Die ersten Kurse an der Börse können deutlich über oder unter dem Ausgabepreis liegen.');
  risks.push('Ist die Nachfrage zu gering, wird der Börsengang abgesagt; bei Überzeichnung wird nur anteilig zugeteilt.');
  if (x.firm) risks.push('Spielerfirma: Die Gründergruppe hält nach dem Börsengang die Mehrheit und unterliegt einer Haltefrist von einer Saison.');
  return {
    kind: 'prospekt', name: 'Börsenprospekt', ...head(g, p, now), id: x.id, symbol: x.symbol,
    company: { name: plain(x.name), symbol: x.symbol, sector: SECTORS[x.sector]?.name ?? x.sector, hq: x.hq ?? null, founded: x.founded ?? null, employees: x.employees ?? null },
    desc: clip(st?.short ?? x.desc ?? '', 700), model: clip(st?.model ?? '', 700), products: (st?.products ?? []).slice(0, 6).map((v) => clip(v, 120)),
    founding: clip(st?.founding ?? '', 900), milestones: (st?.milestones ?? []).slice(-6).map((m) => ({ year: m.year, text: clip(m.text, 160) })),
    chances: (st?.chances ?? []).map((v) => clip(v, 260)), risks: risks.map((v) => clip(v, 300)),
    offer: {
      lo: x.lo, hi: x.hi, offered: x.offered, totalShares: x.totalShares, float: x.totalShares ? r2(x.offered / x.totalShares * 100) : null,
      volLo: pr?.volLo ?? Math.round(x.lo * x.offered), volHi: pr?.volHi ?? Math.round(x.hi * x.offered),
      closeDay: x.closeDay, closeWhen: closeTs ? (g.clock?.turbo ? `Handelstag ${x.closeDay}` : dateLong(closeTs, tzOf(g))) : `Handelstag ${x.closeDay}`,
      daysLeft: Math.max(0, x.closeDay - g.day), growth: x.growth, payout: x.payout, subscribers: Object.keys(x.orders ?? {}).length,
      mine: p ? x.orders?.[p.id] ?? 0 : 0,
    },
    uses: (pr?.uses ?? []).map((u) => ({ label: clip(u.label, 80), text: clip(u.text, 200), pct: u.pct })),
    prospectusText: clip(pr?.text ?? '', 1400), facts: pr?.facts ? { equity: pr.facts.equity, cash: pr.facts.cash, debt: pr.facts.debt, rating: pr.facts.rating, quarters: (pr.facts.quarters ?? []).slice(-4) } : null,
    firm: !!x.firm,
  };
}

// ================================================================ Hauptversammlung
const CHOICE = { yes: 'Ja', no: 'Nein', abstain: 'Enthaltung' };
/** Einladung zur Hauptversammlung mit Tagesordnung und Abstimmungspunkten (agm.js) */
export function hvModel(g, meetingId, p = null, { now = nowOf(g) } = {}) {
  const m = (g.agm?.open ?? []).find((x) => x.id === meetingId) ?? (g.agm?.open ?? []).find((x) => x.symbol === meetingId);
  if (!m) throw Object.assign(new Error('Keine offene Hauptversammlung'), { status: 404 });
  const v = safe(() => g.agm.publicView(m, p)) ?? {};
  const s = g.stocks?.get(m.symbol);
  const tz = tzOf(g);
  const fmtTs = (ts) => (Number.isFinite(ts) ? (g.clock?.turbo ? 'zum Beginn des nächsten Handelstags' : `${dateLong(ts, tz)}, ${hm(ts, tz)} Uhr`) : '');
  return {
    kind: 'hv', name: 'Einladung zur Hauptversammlung', ...head(g, p, now), id: m.id, symbol: m.symbol,
    company: { name: plain(m.name), symbol: m.symbol, sector: SECTORS[s?.sector]?.name ?? '', last: s ? r2(s.last) : null, shares: s?.shares ?? null },
    endsAt: fmtTs(m.endsAt), cutAt: m.cutAt ? fmtTs(m.cutAt) : '', advisor: v.advisor ?? '', avw: safe(() => g.agm.view(p)?.avw, '') ?? '',
    items: (m.items ?? []).map((it, i) => ({
      n: i + 1, key: it.key, title: plain(it.title), desc: clip(it.desc ?? '', 420), advice: CHOICE[it.advice] ?? '', p: Number.isFinite(it.p) ? Math.round(it.p * 100) : null,
      avw: CHOICE[m.avw?.[it.key]?.choice] ?? '', avwWhy: clip(m.avw?.[it.key]?.why ?? '', 260), counter: !!it.counter,
      mine: CHOICE[m.votes?.[p?.id]?.choices?.[it.key]] ?? '',
    })),
    qty: p ? Math.max(0, p.positions?.[m.symbol]?.qty ?? 0) : 0, voters: v.voters ?? 0,
  };
}

// ================================================================ Vorstandsmappe
/** Vorstandsmappe der eigenen Spielerfirma (firm.js, firminfo.js): Quartals- bzw. Monatszahlen, Brücke, Kasse, Termine */
export function vorstandModel(g, p, { now = nowOf(g) } = {}) {
  const pf = safe(() => g.firm?.firmOf?.(p.id));
  if (!pf || pf.status === 'closed') throw Object.assign(new Error('Du führst gerade keine Firma'), { status: 404 });
  const v = g.firm.view(p)?.firm;
  if (!v) throw Object.assign(new Error('Du führst gerade keine Firma'), { status: 404 });
  const last = (pf.monthly ?? []).at(-1) ?? null;
  const br = v.info?.bridge?.[0] ?? null;
  const STATUS = { startup: 'Startup', ipo: 'Börsengang läuft', listed: 'börsennotiert' };
  return {
    kind: 'vorstand', name: 'Vorstandsmappe', ...head(g, p, now), symbol: v.symbol,
    firm: { name: plain(v.name), symbol: v.symbol, sector: v.sectorName, hq: v.hq, status: STATUS[v.status] ?? v.status, founder: plain(v.founder ?? ''), isFounder: !!v.isFounder, reports: v.reports, nextReportIn: v.nextReportIn, employees: v.employees, rating: v.rating, outlook: v.outlook, growth: v.growth },
    report: last ? { kind: last.kind === 'q' ? 'Quartalsbericht' : 'Zwischenstand', day: last.day, revenue: last.revenue, revQ: last.revQ, E: last.E, proj: last.proj, cash: last.cash, eq: last.eq, mood: last.mood, brand: last.brand } : null,
    monthly: (pf.monthly ?? []).slice(-6).map((x) => ({ kind: x.kind, day: x.day, revenue: x.revenue, E: x.E, cash: x.cash })),
    quarters: (v.quarters ?? []).map((q) => ({ label: q.label, revenue: q.revenue, op: q.op, sp: q.sp, profit: q.profit, eps: q.eps, est: q.est })),
    balance: v.balance ?? null,
    bridge: br ? { label: br.label, prevLabel: br.prevLabel, from: br.from, to: br.to, rows: (br.rows ?? []).map((r) => ({ label: r.label, v: r.v })), letter: clip(br.letter?.text ?? br.pubLetter?.text ?? (typeof br.letter === 'string' ? br.letter : ''), 900) } : null,
    cash: v.info?.cash ? { now: v.info.cash.now, since: v.info.cash.since, rows: (v.info.cash.rows ?? []).slice(0, 8) } : null,
    cal: (v.info?.cal ?? []).slice(0, 10).map((x) => ({ in: x.in, title: clip(x.title, 100), detail: clip(x.detail ?? '', 120), level: x.level })),
    todo: (v.info?.todo ?? []).slice(0, 8).map((x) => ({ title: clip(x.title, 110), detail: clip(x.detail ?? '', 160) })),
    holders: (v.holders ?? []).slice(0, 8).map((h) => ({ name: plain(h.name).slice(0, 30), role: h.role, pct: r2((h.pct ?? 0) * 100), me: !!h.me })),
    credibility: v.credibility ? { trust: v.credibility.trust, text: clip(v.credibility.text ?? '', 260) } : null,
    listed: v.listedInfo ? { last: r2(v.listedInfo.last), mcap: v.listedInfo.mcap, ipoPrice: v.listedInfo.ipoPrice } : null,
    decisions: (v.decisions ?? []).slice(0, 6).map((d) => ({ text: clip(d.text ?? '', 180), day: d.day ?? null })),
    key: last ? `${last.report}-${last.kind}-${last.day}` : `r${pf.reports}`,
    daily: safe(() => tagesModel(v.daily)) ?? null,
  };
}

// ================================================================ Vorstandsmappe: Tageszahlen (firmdaily.js view)
const fin = (x) => (Number.isFinite(x) ? Math.round(x) : null);
const ratio = (x) => (Number.isFinite(x) ? Math.round(x * 1e5) / 1e5 : null);
/**
 * Seite „Tageszahlen“ der Vorstandsmappe aus firmdaily.view (nur Gründergruppe; firm.js #detail liefert sie): heute nach
 * Herkunft und Art, 30 Tage Umsatz gegen Kosten, Plan und Branche, „Wo gegensteuern?“, Hochrechnung. Reines JSON.
 */
export function tagesModel(d) {
  if (!d?.today) return null;
  const t = d.today, q = d.quarter ?? {};
  const costOf = (x) => x.u - x.o + Math.max(0, -x.b), incomeOf = (x) => x.u + Math.max(0, x.b);
  const decDays = new Set((d.dec ?? []).map((x) => x.d));
  return {
    kindLabel: plain(d.kindLabel ?? 'Umsatz'), sectorName: plain(d.sectorName ?? ''), insider: !!d.insider, day: d.day,
    today: {
      d: t.d, fresh: !!t.fresh, income: fin(incomeOf(t)), cost: fin(costOf(t)), u: fin(t.u), o: fin(t.o), b: fin(t.b), res: fin(t.res), cash: fin(t.cash),
      rev: (t.rev?.rows ?? []).map((r) => ({ label: clip(r.label, 60), v: fin(r.v) })),
      of: (t.rev?.of ?? []).map((r) => ({ label: clip(r.label, 60), v: fin(r.v) })),
      costs: (t.costs?.lines ?? []).map((r) => ({ label: clip(r.label, 70), v: fin(r.v) })), costTotal: fin(t.costs?.total), bank: !!t.costs?.bank,
      k: (t.k ?? []).slice(0, 6).map((r) => ({ label: clip(r.label, 60), v: fin(r.v) })),
    },
    hist: (d.hist ?? []).slice(-30).map((x) => ({ d: x.d, income: fin(incomeOf(x)), cost: fin(costOf(x)), res: fin(x.o + x.b), fin: !!x.fin, rep: !!x.rep, dec: decDays.has(x.d) })),
    dec: (d.dec ?? []).slice(-6).map((x) => ({ d: x.d, text: clip(x.text ?? '', 140) })),
    quarter: {
      label: q.label ?? '', n: q.n ?? 0, per: q.per ?? 0, left: q.left ?? 0, u: fin(q.u), o: fin(q.o), b: fin(q.b), partial: !!q.partial, cons: fin(q.cons),
      plan: q.plan ? { uToDate: fin(q.plan.uToDate), oToDate: fin(q.plan.oToDate), u: fin(q.plan.u), o: fin(q.plan.o) } : null,
      proj: q.proj ? { u: fin(q.proj.u), o: fin(q.proj.o), b: fin(q.proj.b), res: fin(q.proj.res), known: ratio(q.proj.known), energy: fin(q.proj.energy) } : null,
    },
    prev: d.prev ? { label: d.prev.label, u: fin(d.prev.u), o: fin(d.prev.o), sp: fin(d.prev.sp), perDayU: fin(d.prev.perDay?.u), perDayO: fin(d.prev.perDay?.o) } : null,
    ratios: d.ratios ? { net: ratio(d.ratios.net), opex: ratio(d.ratios.opex), da: ratio(d.ratios.da), zins: ratio(d.ratios.zins) } : null,
    bench: d.bench ? { n: d.bench.n, net: ratio(d.bench.net), opex: ratio(d.bench.opex), da: ratio(d.bench.da), zins: ratio(d.bench.zins) } : null,
    hints: (d.hints ?? []).map((h) => ({ k: h.k, lvl: h.lvl, title: clip(h.title ?? '', 90), text: clip(h.text ?? '', 420), gain: fin(h.gain), sheet: !!HINT_LEVER[h.k] })),
  };
}

export { whenLabel };
