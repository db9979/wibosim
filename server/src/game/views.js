// Ansichten für Client und Admin-Menü: Profil, Depot, Marktdaten je Takt (tickers/marketView), Kursverlauf,
// Unternehmensseite, eingestellte Werte, Termine, Morgenbriefing und Spielerliste. Nur lesen – kein Zustand ändern.
import { avgScore } from '../riskscore.js';
import { COMMODS } from '../mktai.js';
import { PHASE_LABELS, isTradingDate } from '../calendar.js';
import { SECTORS, MINISTRIES, INDEX_SYMBOLS } from '../world.js';
import { ASSET_CLASSES } from '../assets.js';
import { streakText, epsTTM, payoutNow } from '../fundamentals.js';
import { buildRange, rangeDays, warmDays } from '../chartrange.js';
import { fineLevels } from '../finecandles.js';
import { packGrid } from '../../public/js/chartdraw.js';
import { ARCHETYPES } from '../bots.js';
import { publicOrder, COND_LABEL } from '../exchange.js';
import { indication, afterView, indexIndication, dayChangeShown, sessionChangePct, markView } from '../offex.js';
import { exposure } from '../accounts.js';
import { policyView } from '../politics.js';
import { levelOf, TIERS } from '../progress.js';
import { prefsOf as notifyPrefsOf } from '../notifyprefs.js';
import { ACHIEVEMENTS } from '../achievements.js';
import { cryptoView } from '../cryptocap.js';
import { fmt, fmtEps } from '../util.js';
import { kaufkraftView } from '../kaufkraft.js';
import { DAY, OPEN_CALL_MS } from './consts.js';

const EQ_HIST_SEND = 120;             // so viele Punkte Depotwert-Verlauf gehen mit dem Depot an den Client
/** Zahl für die Marktdaten runden (jeder Takt an alle Clients – lange Nachkommastellen kosten nur Bandbreite) */
const rd = (x, d) => (typeof x === 'number' && Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : x);

export function profile(g, p) {
  const lvl = levelOf(p.xp ?? 0);
  return {
    id: p.id, name: p.name, email: p.email, notify: p.notify, notifyPrefs: notifyPrefsOf(p), isAdmin: p.isAdmin, elo: Math.round(p.elo),
    battleStats: p.battleStats, achievements: p.achievements.map((id) => ({ id, ...ACHIEVEMENTS[id] })),
    allAchievements: Object.entries(ACHIEVEMENTS).map(([id, a]) => ({ id, ...a, unlocked: p.achievements.includes(id) })),
    joined: p.joined, seasonsPlayed: p.seasonsPlayed, bestReturn: p.bestReturn, compliance: p.compliance,
    xp: p.xp ?? 0, level: lvl, tier: TIERS[p.league?.tier ?? 0], league: p.league, novice: p.novice,
    unread: g.social.unread(p), recap: p.recap ?? null, mutedUntil: p.mutedUntil ?? 0,
    adminSetupOpen: !!g.setupCode,
    party: p.party ?? null, office: g.gov.officeOf(p.id),
    unl: g.unl?.view(p) ?? null,   // Freischaltungen (unlocks.js)
    career: g.career?.brief(p) ?? null,   // Karrierepunkte und Titel (career.js)
    rmPaired: !!g.rmPaired?.(p.id),   // reMarkable gekoppelt (Knopf „Auf reMarkable senden“ nur dann)
    einkDevices: g.eink?.mine?.(p.id)?.length ?? 0,   // gekoppelte Infomonitore (Spalte „Infomonitor“ in den Benachrichtigungen)
  };
}

export function portfolio(g, acc) {
  const res = g.ex.reserved(acc);
  const m = g.margin(acc);
  const fundValue = acc.owner ? 0 : g.clubs?.unitsValue(acc.id) ?? 0;   // Fondsanteile (nur Hauptdepot)
  const firmValue = acc.owner ? 0 : g.firm?.equityOf(acc.id) ?? 0;     // Gründerbeteiligung (Veränderung seit Saisonstart)
  // Depotwert mit dem Bewertungskurs (offex.js markPrice: abends Mitte des Market Makers) wie Ranglisten und Battles;
  // Kaufkraft, Leerverkaufsspielraum und Margin bleiben bei der vorsichtigeren Rechnung (game.margin)
  const ex = exposure(acc, g.priceOf);
  const eqAll = acc.cash + ex.long - ex.short + (m.derivValue ?? 0) + fundValue + firmValue;
  const positions = Object.entries(acc.positions).filter(([, pos]) => pos.qty !== 0).map(([sym, pos]) => {
    const s = g.stocks.get(sym);
    const mv = markView(g, s), px = mv?.price ?? s.last;
    return {
      symbol: sym, qty: pos.qty, avgCost: pos.avgCost, last: s.last, value: pos.qty * px,
      ...(mv ? { mark: mv.price, markKind: mv.kind } : {}),   // Bewertung weicht vom letzten Kurs ab (Abendkurs): Hinweis im Depot
      pnl: (px - pos.avgCost) * pos.qty, pnlPct: pos.avgCost ? (px / pos.avgCost - 1) * 100 * Math.sign(pos.qty) : 0,
      dayChange: dayChangeShown(s), short: pos.qty < 0,   // gleiche Basis und Rundung wie die Marktliste (offex.js)
      borrowRate: pos.qty < 0 ? g.ex.lendRate(s) : null,
      ...(g.splits.recent(sym) ? { split: g.splits.recent(sym) } : {}),
    };
  });
  const orders = [];
  for (const s of g.stocks.values()) {
    const queued = !g.ex.isContinuous(s);
    for (const o of s.book.openOrdersOf(acc.id)) orders.push({ ...publicOrder(o), status: queued ? 'queued' : o.status, bracket: !!o.meta?.bracket });
  }
  const cond = g.ex.condOrders.filter((c) => c.accountId === acc.id).map((c) => ({ ...c, trigger: g.ex.condTrigger(c), label: COND_LABEL[c.type] }));
  const start = acc.startCash ?? g.cfg.startCash;
  const isMain = !acc.owner;
  // „heute“: Hauptdepot gegen den Tagesbeginn bzw. – an Tagen ohne Handel – gegen den letzten Handelsschluss (progress.js)
  const db = isMain && g.prog?.dayBase ? g.prog.dayBase(acc) : { v: acc.dayStartEquity ?? start, since: 'open' };
  const dayStart = db.v;
  return {
    accountId: acc.id, kind: acc.kind ?? (isMain ? 'main' : 'battle'), rules: acc.rules ?? null, name: acc.name ?? acc.name,
    cash: acc.cash, available: m.buyingPower - res.cash, equity: eqAll, fundValue, firmValue, startCash: start,
    ...(acc.owner ? {} : (() => { const x = g.firm?.softOf?.(acc.id); return x ? { firmSoft: x } : {}; })()),   // Paket 10: Anteilswert mit verteilter Wertminderung
    returnPct: (eqAll / start - 1) * 100, realized: acc.realized, fees: acc.fees, trades: acc.trades ?? 0,
    dayPnL: eqAll - dayStart, dayPnLPct: (eqAll / Math.max(1, dayStart) - 1) * 100, daySince: db.since,
    longValue: ex.long, shortValue: ex.short, shortCapacity: m.shortCapacity, marginUsage: m.usage,
    locked: !!acc.locked, recalls: acc.recalls ?? [], borrowAccrued: acc.borrowAccrued ?? 0,
    positions, orders, cond, compliance: isMain ? acc.compliance : undefined,
    rank: isMain ? g.prog.rankOf(acc.id) : null, minTradesRanked: g.cfg.minTradesRanked,
    scoreAvg: isMain ? avgScore(acc.career?.seasons) ?? undefined : undefined,   // mittlere Wertung der letzten Saisons (riskscore.js)
    score: isMain ? g.prog.scoreOf?.(acc.id) ?? null : undefined,   // Wertungsrendite mit Aufschlüsselung (riskscore.js)
    watch: isMain ? acc.watch ?? [] : undefined, alerts: isMain ? acc.alerts ?? [] : undefined,
    derivs: g.derivs.positions(acc), derivValue: m.derivValue ?? 0, tax: g.tax.view(acc),
    interest: g.interest?.view(acc) ?? null,   // Zinsen auf dem Verrechnungskonto (interest.js)
    crypto: cryptoView(g, acc),   // Krypto-Grenze (cryptocap.js): Anteil, Spielraum
    kaufkraft: isMain ? kaufkraftView(g, acc, (eqAll / start - 1) * 100) : undefined,   // reale Rendite, Kaufkraftverlust des Bargelds (kaufkraft.js)
    // Depotwert-Verlauf (ein Punkt je Handelsschluss) für die Kurve im Depot – nur Hauptdepot, gekürzt und auf Euro gerundet
    eqHist: isMain ? (acc.eqHist ?? []).slice(-EQ_HIST_SEND).map((v) => Math.round(v)) : undefined,
  };
}

export function phaseView(g) {
  const st = g.phaseInfo ?? g.clock.state();
  const ph = g.market.phase;
  const after = g.afterHours();
  const endsAt = { preopen: st.openAt - OPEN_CALL_MS, opening: g.market.openUncrossAt || st.openAt, continuous: st.closeAt, closing: st.phaseEndsAt, closed: st.nextPreOpen }[ph];
  return {
    phase: ph, label: after ? (after === 'weekend' ? 'Wochenendhandel' : 'Abendhandel') : PHASE_LABELS[ph], endsAt: after ? st.afterEndsAt : endsAt,
    after, afterEndsAt: after ? st.afterEndsAt : null, randomEnd: ph === 'opening' || ph === 'closing',
    openAt: st.openAt, closeAt: st.closeAt, nextPreOpen: st.nextPreOpen, date: g.market.date,
    lastCloseAt: g.market.lastCloseAt || null, openedAt: g.market.openedAt || null,   // außerbörslicher Bereich im Tageschart
    timeMode: g.cfg.timeMode, turbo: g.clock.turbo, timezone: g.cfg.timezone, serverTime: g.clock.now(),
  };
}

/**
 * Kurs-Zusatz je Wert (offex.js): vorbörsliche Indikation (ind), außerbörslicher Kurs (ah). Mit außerbörslichem Kurs
 * bezieht sich change auf den offiziellen Schlusskurs, dayChange ist die Veränderung des Handelstags (Schluss ggü. Vortag).
 */
function offFields(g, s) {
  const out = {};
  const ind = indication(g, s);
  if (ind) out.ind = ind;
  const ah = afterView(s);
  if (ah) { out.ah = ah; out.change = rd(ah.change, 6); out.dayChange = rd(sessionChangePct(s), 6); }
  return out;
}

export function tickers(g) {
  return g.listed().map((s) => {
    const st = g.ex.status(s);
    if (s.kind !== 'stock') {
      const info = g.assets.info(s);
      return {
        symbol: s.symbol, name: s.name, kind: s.kind, sector: s.kind, last: s.last, prevClose: s.prevClose, open: s.open,
        change: rd((s.last / s.prevClose - 1) * 100, 6), high: s.high, low: s.low, volume: s.volume,
        bid: s.book.bestBid(), ask: s.book.bestAsk(), mcap: null, vol: rd(g.econ.volNow(s), 3), pe: null,
        divYield: s.kind === 'bond' ? rd(s.coupon / (info.cleanPrice > 0 ? info.cleanPrice : s.last), 5) : null, yield: rd(info.yield ?? null, 3), duration: rd(info.duration ?? null, 2),
        status: st, volaEndsAt: s.volaEndsAt || 0, indicative: s.indicative ?? null,
        htb: g.ex.lendUtil(s) > 0.9, borrowRate: rd(g.ex.lendRate(s), 4), earningsIn: null, exDivIn: s.kind === 'bond' ? info.nextCouponIn : null,
        allDay: !!s.allDay, noShort: !!s.noShort, close: s.close ?? null, eve: g.ex.eveningQuote(s),
        issuer: s.issuer ?? null, rating: s.issuer ? g.credit.ratingOf(s.issuer) : null,
        ...(s.matDay ? { matIn: info.matIn } : {}),   // feste Fälligkeit (mktbonds.js): Handelstage bis zur Rückzahlung
        ...(s.kind === 'etf' ? { nav: rd(info.nav, 3), ...(info.inav ? { inav: rd(info.inav, 3) } : {}), premium: rd(info.premium, 5), ter: info.ter, divYield: rd(info.distYield, 5), exDivIn: info.nextDistIn } : {}),
        ...offFields(g, s),
      };
    }
    const eps = epsTTM(s.fund);
    const corp = g.corp.offers.find((o) => o.target === s.symbol) ? 'offer' : g.merger.badge(s.symbol) ?? g.spinoff.badge(s.symbol) ?? (g.corp.trials.find((t) => t.symbol === s.symbol) ? 'trial' : null);
    return {
      kind: 'stock', corp,
      symbol: s.symbol, name: s.name, sector: s.sector, last: s.last, prevClose: s.prevClose, open: s.open,
      change: rd((s.last / s.prevClose - 1) * 100, 6), high: s.high, low: s.low, volume: s.volume,
      bid: s.book.bestBid(), ask: s.book.bestAsk(), mcap: Math.round(s.last * s.shares), vol: rd(g.econ.volNow(s), 3),
      pe: eps > 0 ? rd(s.last / eps, 2) : null, divYield: rd((s.fund.lastDividend * 4) / s.last, 5),
      status: st, volaEndsAt: s.volaEndsAt || 0, indicative: s.indicative ?? null,
      htb: g.ex.lendUtil(s) > 0.9, borrowRate: rd(g.ex.lendRate(s), 4),
      earningsIn: s.fund.nextEarningsDay - g.day, exDivIn: s.fund.exDivDay ? s.fund.exDivDay - g.day : null,
      ipoDay: s.ipo?.day ?? null, close: s.close ?? null, eve: g.ex.eveningQuote(s), rating: g.credit.ratingOf(s.symbol),
      seg: g.indices.segOf(s.symbol), turnover: Math.round(s.turnover ?? 0),
      ...(g.marks.of(s.symbol) ? { mark: g.marks.of(s.symbol) } : {}),
      ...(s.firm && g.firm?.badge(s.symbol) ? { founder: g.firm.badge(s.symbol).founder } : {}),
      ...offFields(g, s),
    };
  });
}

export function reportingSeason(g) {
  return g.listed().filter((s) => { if (s.kind !== 'stock') return false; const k = s.fund.nextEarningsDay - g.day; return k >= 0 && k <= 3; }).length >= 3;
}

/** Indikation des WIBO-10 vor der Eröffnung: {value, change} gegenüber dem Schlussstand oder null (offex.js) */
function indexInd(g) {
  const members = [...INDEX_SYMBOLS].map((x) => g.stocks.get(x)).filter((s) => s && s.kind === 'stock');
  const r = indexIndication(g, members);
  if (!r) return null;
  const v = g.index().value * r.factor;
  return { value: rd(v, 2), change: r.change };
}

/** Saisonthema (firmgrowth.js): jetziges und angekündigtes Thema, knapp für Kopfzeile und Termine */
function seasonTheme(g) {
  try {
    const t = g.firm?.growthTheme?.();
    const one = (x) => (x ? { title: x.title, text: x.text, sectors: x.sectors.map((s) => s.name) } : null);
    return t ? { now: one(t.now), next: one(t.next) } : null;
  } catch { return null; }
}

export function marketView(g) {
  return {
    day: g.day, ...g.phaseView(), index: { ...g.index(), ind: indexInd(g) }, indices: g.indices.view(), tickers: g.tickers(), macro: g.econ.publicMacro(),
    marketHaltLevel: g.ex.marketHaltLevel, season: { n: g.season.n, endsAt: g.season.endsAt, scenario: g.season.scenario ? { id: g.season.scenario.id, title: g.season.scenario.title, desc: g.season.scenario.desc } : null, theme: seasonTheme(g) },
    politics: { coalition: g.gov.coalition ? g.gov.coalition.parties.map((id) => g.gov.party(id)?.short) : [], rating: g.gov.budget.rating, electionAt: g.gov.election?.done ? null : g.gov.election?.at ?? null, noConfidence: !!g.gov.noConf },
    reportingSeason: g.reportingSeason(),
  };
}

/**
 * Kursverlauf eines Wertpapiers für einen Zeitraum (1T · 1W · 1M · 1Q · 1J · Max), siehe chartrange.js.
 * opt.fine (nur 1T): dazu die 5-Sekunden-Kerzen seit Handelsbeginn (finecandles.js) für den Zoom.
 * opt.warm (1W bis 1J): dazu bis zu WARM_BARS Kerzen vor dem Zeitraum als Vorlauf der Unterfenster (warm).
 */
export function chartRange(g, symbol, range = '1M', opt = {}) {
  const s = g.stocks.get(symbol);
  if (!s) throw new Error('Unbekanntes Wertpapier');
  const n = rangeDays(range, g.cfg);
  const warm = opt.warm === true && !!n;
  const stored = g.store.dailyBarsFrom(symbol, n === null ? 0 : Math.max(0, g.day - Math.max(n, 1) - 2 - (warm ? warmDays(n, g.cfg) : 0)));
  const out = { symbol, ...buildRange({ range, cfg: g.cfg, day: g.day, phase: g.market.phase, stock: s, stored, now: g.clock.now(), warm }) };
  if (n === 0) out.fineLevels = fineLevels(g.cfg.candleMs);
  if (n === 0 && opt.fine && g.fine) out.fine = g.fine.packed(symbol, out.since);
  if (opt.grid) out.grid = chartGrid(g, s);
  return out;
}

/** Tagesschlüsse, die der Browser höchstens als Raster für Trendlinien bekommt (chart mit grid: true) */
export const GRID_DAYS = 1000;

/**
 * Kerzenraster für Trendlinien in anderen Ansichten (chartdraw.js trendPath): Zeitpunkte der gespeicherten Tageskerzen
 * (die letzten GRID_DAYS), laufender Handelstag und die Minutenkerzen im Speicher – dieselben Daten, mit denen der Server
 * den Linienalarm prüft (chartdrawings.js). Verpackt als Abstände bzw. Läufe.
 */
export function chartGrid(g, s) {
  const rows = g.store.dailyBarsFrom(s.symbol, Math.max(0, g.day - GRID_DAYS));
  const phase = g.market?.phase;
  const live = (phase === 'continuous' || phase === 'closing') && !rows.some((b) => b.day === g.day);
  return packGrid(rows, s.candles ?? [], g.cfg.candleMs, live);
}

/**
 * Orderfluss des letzten abgeschlossenen Handelstags. Fehlt er (Welt neu aufgesetzt oder ein Neustart älterer Versionen
 * verlor ihn) und die Börse ist nach dem Schluss noch nicht in den nächsten Tag gegangen, steht der Fluss dieses Tags
 * noch in s.flow – dann zählt er (erst newDay setzt s.flow zurück). Sonst null.
 */
export function flowPrevOf(g, s) {
  if (s.flowPrev) return s.flowPrev;
  if (g.market?.phase !== 'closed' || !g.market?.lastCloseAt || !s.flow) return null;
  const sum = Object.values(s.flow).reduce((a, v) => a + (Number(v) || 0), 0) + (Number(s.playerFlow) || 0);
  return sum > 0 ? { ...s.flow, players: s.playerFlow ?? 0, day: g.day } : null;
}

export function company(g, symbol, pid = null) {
  const s = g.stocks.get(symbol);
  if (!s) throw new Error('Unbekanntes Wertpapier');
  if (s.delisted) return delistedView(g, s);
  if (s.kind !== 'stock') return instrument(g, s);
  const f = s.fund;
  const eps = epsTTM(f);
  const holders = [];
  let shortInterest = 0;
  for (const p of g.players.values()) {
    if (p.banned) continue;
    const q = p.positions[symbol]?.qty ?? 0;
    if (q > 0) holders.push({ name: p.name, qty: q, pct: (q / s.shares) * 100 });
    if (q < 0) shortInterest += -q;
  }
  holders.sort((a, b) => b.qty - a.qty);
  // Orderfluss nur vom Vortag (T+1) – kein Echtzeit-Signal
  const fp = flowPrevOf(g, s);
  const total = fp ? Object.entries(fp).filter(([k]) => k !== 'day').reduce((a, [, v]) => a + v, 0) : 0;
  return {
    symbol, name: s.name, sector: s.sector, sectorName: SECTORS[s.sector].name, mark: g.marks.of(symbol), desc: s.desc, founded: s.founded, hq: s.hq, employees: s.employees,
    story: g.story.view(symbol),
    last: s.last, prevClose: s.prevClose, shares: s.shares, mcap: s.last * s.shares, vol: g.econ.volNow(s), baseVol: s.vol, growth: f.g ?? s.growth,
    epsTTM: eps, pe: eps > 0 ? s.last / eps : null, sectorPe: SECTORS[s.sector].pe,
    payout: payoutNow(s), lastDividend: f.lastDividend, divYield: (f.lastDividend * 4) / s.last,
    pendingDividend: f.pendingDividend, exDivDay: f.exDivDay, exDivIn: f.exDivDay ? f.exDivDay - g.day : null,
    consensus: f.consensus, nextEarningsDay: f.nextEarningsDay, earningsIn: f.nextEarningsDay - g.day, day: g.day, quarters: f.quarters.slice(-8),
    analysts: f.analysts ? { buy: f.analysts.buy, hold: f.analysts.hold, sell: f.analysts.sell, target: f.analysts.target, low: f.analysts.low, high: f.analysts.high, ratings: f.analysts.ratings } : null,
    policy: policyView(g, f),
    holders: holders.slice(0, 10), shortInterest, lending: g.ex.lendInfo(s),
    flowPrev: fp ? {
      day: fp.day,
      bots: Object.fromEntries(Object.keys(ARCHETYPES).map((k) => [k, { ...ARCHETYPES[k], qty: fp[k] ?? 0, pct: total ? (fp[k] ?? 0) / total : 0 }])),
      players: { qty: fp.players ?? 0, pct: total ? (fp.players ?? 0) / total : 0 },
    } : null,
    status: g.ex.status(s), volaEndsAt: s.volaEndsAt || 0, indicative: s.indicative, lastAuction: s.lastAuction,
    news: g.news.filter((n) => n.symbol === symbol || n.affected?.includes(symbol) || n.sectors?.includes(s.sector)).slice(0, 15),
    dailyBars: g.store.dailyBars(symbol, 120),
    kind: 'stock', corporate: { ...g.corp.view(symbol, pid), spinoff: g.spinoff.view(symbol, pid), merger: g.merger.view(symbol, pid), products: g.npcProd?.view(symbol) ?? null, campaign: g.pAct?.stockView(symbol, pid) ?? null },
    oilSens: SECTORS[s.sector].oil, gasSens: s.gasSens ?? SECTORS[s.sector].gas ?? 0, fxSens: SECTORS[s.sector].fx,
    ministry: MINISTRIES.find((m) => m.sectors.includes(s.sector))?.name ?? null,
    seg: g.indices.segOf(symbol), liq: s.liq ?? 1, indexWeights: g.indices.weightsOf(symbol),
    structure: g.holdings.structure(s), stake: g.holdings.stakeView(pid, s),
    split: g.splits.view(symbol), chronicle: g.chronicle.view(symbol),
    mktDocs: g.mktai?.forSymbol(symbol) ?? [],
    npcPress: g.firmPress?.list(symbol) ?? [],   // Ad-hoc- und Pressemitteilungen der Firma (firmpress.js), Volltext über npcPress {id}   // Telefonkonferenz, Analystenkommentare, Hauptversammlung, Konzernereignisse (mktai.js)
    credit: g.credit.companyView(s), outlook: g.econ.outlookView()?.find((o) => o.sector === s.sector) ?? null,
    strategy: s.firm ? null : g.npcStrat?.view?.(s) ?? null,   // Strategie, Vorstand, Lebenszyklus (npcstrat.js)
    guidance: s.firm ? null : g.npcGuide?.view?.(s) ?? null,   // Jahresprognose, Glaubwürdigkeit, Investorentag (npcguide.js)
    desk: s.firm ? null : deskView(g, symbol, pid ? g.players.get(pid) ?? null : null),   // Telefonkonferenz, Directors' Dealings, Leerverkäufer (npccall/npcdeals/npcshort.js)
    ...(s.firm ? { firm: g.firm?.publicInfo(symbol, pid ? g.players.get(pid) ?? null : null) ?? null } : {}),
  };
}

/**
 * Telefonkonferenz (letzte zwei, Fragemöglichkeit), Directors' Dealings (Tabelle) und Leerverkäufer-Studien einer NPC-Aktie
 * (npccall.js, npcdeals.js, npcshort.js); p = Spieler oder null. full: alle Konferenzen im Archiv (Firmenporträt).
 */
export function deskView(g, symbol, p = null, { full = false } = {}) {
  const s = g.stocks.get(symbol);
  if (!s || s.kind !== 'stock' || s.firm) return null;
  const calls = g.npcCall?.companyView?.(s, p) ?? null;
  if (calls && full) calls.list = g.npcCall.forSymbol(symbol, 12);
  const shorts = g.npcShort?.forSymbol?.(symbol) ?? [];
  return { calls, deals: g.npcDeals?.view?.(symbol) ?? null, shorts, houses: shorts.length ? g.npcShort.housesView() : null };
}

/** Eingestellte Aktie/Anleihe (alter Link, Journal): Hinweis statt Handelsmaske */
function delistedView(g, s) {
  return {
    symbol: s.symbol, name: s.name, kind: s.kind, sector: s.sector ?? null, sectorName: SECTORS[s.sector]?.name ?? null, desc: s.desc ?? '',
    founded: s.founded ?? null, hq: s.hq ?? null, last: s.last, prevClose: s.prevClose, shares: s.shares ?? null, day: g.day,
    delisted: g.delist.info(s),
    news: g.news.filter((n) => n.symbol === s.symbol || n.affected?.includes(s.symbol)).slice(0, 10),
    dailyBars: g.store.dailyBars(s.symbol, 120),
    corporate: s.kind === 'stock' ? { history: g.corp.history.filter((h) => h.symbol === s.symbol).slice(0, 8) } : null,
    chronicle: g.chronicle.view(s.symbol), mark: g.marks.of(s.symbol) ?? null, story: g.story.view(s.symbol),
    npcPress: s.kind === 'stock' ? g.firmPress?.list(s.symbol) ?? [] : [],
  };
}

/**
 * „Ehemalige Firmen“: alle von der Börse genommenen Aktien (neueste zuerst) mit Grund, Abfindung, letztem Kurs,
 * Kurs beim Börsengang bzw. Ausgangskurs (beide splitbereinigt) und einer kleinen Verlaufslinie der letzten Tagesschlüsse.
 */
export function formerCompanies(g) {
  const list = [];
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock' || !s.delisted) continue;
    const d = g.delist.info(s);
    let bars = [];
    try { bars = g.store.dailyBars(s.symbol, 40); } catch { /* ohne Speicher */ }
    const ipo = s.ipo?.price ?? null;
    list.push({
      symbol: s.symbol, name: s.name, sector: s.sector, sectorName: SECTORS[s.sector]?.name ?? s.sector, mark: g.marks.of(s.symbol) ?? null,
      founded: s.founded ?? null, hq: s.hq ?? null, desc: s.desc ?? '',
      day: d.day, ts: d.ts, reason: d.reason, reasonText: d.reasonText, why: d.why, price: d.price, last: d.last, byName: d.byName,
      startPrice: ipo ?? s.price ?? null, startKind: ipo ? 'ipo' : 'start', ipoDay: s.ipo?.day ?? null,
      spark: bars.map((b) => b.c).filter((x) => Number.isFinite(x)),
      events: g.chronicle.count(s.symbol),
    });
  }
  list.sort((a, b) => (b.ts ?? 0) - (a.ts ?? 0) || (b.day ?? 0) - (a.day ?? 0));
  return { list, day: g.day };
}

/** Detailansicht für Anleihen, Rohstoffe, Devisen */
function instrument(g, s) {
  const holders = [];
  let shortInterest = 0;
  for (const p of g.players.values()) {
    if (p.banned) continue;
    const q = p.positions[s.symbol]?.qty ?? 0;
    if (q > 0) holders.push({ name: p.name, qty: q, pct: null });
    if (q < 0) shortInterest += -q;
  }
  holders.sort((a, b) => b.qty - a.qty);
  const fp = flowPrevOf(g, s);
  const total = fp ? Object.entries(fp).filter(([k]) => k !== 'day').reduce((a, [, v]) => a + v, 0) : 0;
  return {
    symbol: s.symbol, name: s.name, kind: s.kind, kindName: ASSET_CLASSES[s.kind], desc: s.desc, last: s.last, prevClose: s.prevClose, day: g.day,   // day: Texte „Orderfluss Vortag“ wie bei Aktien
    vol: g.econ.volNow(s), baseVol: s.vol, info: g.assets.info(s), curve: s.kind === 'bond' ? g.assets.curveView() : null,
    budget: s.kind === 'bond' ? { debt: g.gov.budget.debt, deficit: g.gov.budget.deficit, rating: g.gov.budget.rating, riskPremium: g.gov.riskPremium() } : null,
    foreignRate: s.kind === 'fx' ? g.assets.foreignRate : null, rate: g.macro.rate,
    gas: s.symbol === 'GAS' ? g.assets.gasInfo() : null, credit: s.issuer ? g.credit.bondView(s) : null,
    spot: g.assets.spot(s),   // Erdgas, Weizen: Spotpreis mit planbarem Saisonanteil (gehandelt wird der Terminkontrakt)
    wheat: s.symbol === 'WEIZ' ? g.assets.wheat.info() : null, fixedBond: s.matDay ? g.mktBonds.view(s) : null,   // Team Märkte
    mktDocs: COMMODS.includes(s.symbol) ? g.mktai?.list(['commod'], 1) ?? [] : [],   // Rohstoff- und Energiebericht der Woche (mktai.js)
    etf: s.kind === 'etf' ? g.etfs.detail(s) : null,
    holders: holders.slice(0, 10), shortInterest, lending: g.ex.lendInfo(s),
    flowPrev: fp ? {
      day: fp.day,
      bots: Object.fromEntries(Object.keys(ARCHETYPES).map((k) => [k, { ...ARCHETYPES[k], qty: fp[k] ?? 0, pct: total ? (fp[k] ?? 0) / total : 0 }])),
      players: { qty: fp.players ?? 0, pct: total ? (fp.players ?? 0) / total : 0 },
    } : null,
    status: g.ex.status(s), volaEndsAt: s.volaEndsAt || 0, indicative: s.indicative, lastAuction: s.lastAuction,
    news: g.news.filter((n) => n.symbol === s.symbol || n.affected?.includes(s.symbol)).slice(0, 15),
    dailyBars: g.store.dailyBars(s.symbol, 120),
  };
}

/**
 * Datum je Handelstag (für Achsen und Listen statt „Tag 123“): vergangene Tage aus den gespeicherten Tagesbalken,
 * Lücken rückwärts über den Börsenkalender, künftige Tage aus dem Kalender. Im Turbo-Modus gibt es keine Daten.
 * Zwischengespeichert je Handelstag und Phase.
 */
export function dayDates(g) {
  if (g.clock.turbo) return { dated: false, day: g.day, map: {} };
  const key = `${g.day}:${g.market.phase}`;
  if (g._dayDates?.key === key) return g._dayDates.v;
  const now = g.clock.now();
  const st = g.phaseInfo ?? g.clock.state(now);
  // geschlossen: die Uhr zeigt schon auf die nächste Sitzung, der Spieltag zählt erst zur Vorbörse hoch
  const off = g.market.phase === 'closed' && (!g.market.date || st.date !== g.market.date) ? 1 : 0;
  const map = {};
  try { for (const r of g.store.dayTimes()) if (r.day <= g.day) map[r.day] = r.ts; } catch { /* ohne Speicher */ }
  map[g.day] ??= now;
  for (let k = 1; k <= 400; k++) map[g.day + k] = g.clock.tradingDayStart(Math.max(0, k - off), now);
  // Lücken in der Vergangenheit: Handelstage rückwärts zählen (Wochenenden und Feiertage überspringen)
  for (let d = g.day - 1; d >= 0; d--) {
    if (map[d]) continue;
    let t = map[d + 1] - 86_400_000;
    for (let i = 0; i < 10; i++) { const x = new Date(t); if (isTradingDate(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate())) break; t -= 86_400_000; }
    map[d] = t;
  }
  const v = { dated: true, day: g.day, map };
  g._dayDates = { key, v };
  return v;
}

/**
 * Ereigniskalender: Zahlen, Ex-Tage, Konjunkturdaten, Zinsentscheid, Abstimmungsende, Saisonende.
 * opt (Kalender-Abo, calfeed.js): pastMs = wie weit zurück (Standard 1 h), aheadMs = wie weit voraus (Standard: alles),
 * limit = höchstens so viele Termine (Standard 60). Ohne opt unverändert wie im Spiel.
 */
export function calendar(g, p = null, opt = {}) {
  const now = g.clock.now();
  const cfg = g.cfg;
  const items = [];
  const st = g.phaseInfo ?? g.clock.state(now);
  // nach Handelsschluss zeigt die Uhr schon auf den nächsten Handelstag, der Spieltag zählt aber erst zur Vorbörse hoch
  const off = g.market.phase === 'closed' && g.market.date && st.date !== g.market.date ? 1 : 0;
  const at = (k) => g.clock.tradingDayStart(Math.max(0, k - off), now);
  for (const s of g.listed()) {
    if (s.kind === 'bond') {
      const kc = Math.max(0, cfg.quarterDays - (g.day - (s.asset?.couponStart ?? g.day)));
      items.push({ ts: at(kc), dayIn: kc, kind: 'exdiv', symbol: s.symbol, title: `${s.symbol} Kuponzahlung`, detail: `${fmt(s.coupon / 4)} € je 100 € Nennwert` });
    }
    if (s.kind !== 'stock') continue;
    const k = s.fund.nextEarningsDay - g.day;
    const streak = streakText(s.fund);
    if (k >= 0 && k <= cfg.quarterDays) items.push({ ts: at(k), dayIn: k, kind: 'earnings', symbol: s.symbol, title: `Quartalszahlen ${s.name}`, detail: `Konsens ${fmtEps(s.fund.consensus)} € je Aktie${streak ? ` · ${streak}` : ''}` });
    if (s.fund.exDivDay) {
      const kd = s.fund.exDivDay - g.day;
      items.push({ ts: at(kd), dayIn: kd, kind: 'exdiv', symbol: s.symbol, title: `${s.symbol} ex Dividende`, detail: `${fmt(s.fund.pendingDividend)} € je Aktie` });
    }
  }
  const km = cfg.macroEveryDays - (g.day % cfg.macroEveryDays);
  items.push({ ts: at(km), dayIn: km, kind: 'macro', title: 'Konjunkturdaten (Inflation, Wachstum, Arbeitslosigkeit)', detail: 'Statistikamt, zur Vorbörse' });
  items.push({ ts: at(km), dayIn: km, kind: 'macro', symbol: 'GAS', title: 'Gasspeicher-Bericht (Füllstand)', detail: 'Netzagentur Wiborien, zur Vorbörse' });
  const cbDay = g.econ.nextCbDay();
  const kc = cbDay - g.day;
  const hm = (t) => { const [h, m] = t.split(':').map(Number); return (h * 60 + m) * 60_000; };
  const cbOffset = g.clock.turbo ? cfg.dayMs * 0.5 : hm(cfg.openTime) - hm(cfg.preOpenTime) + (hm(cfg.closeTime) - hm(cfg.openTime)) * 0.6;
  const cbTs = kc === 0 && g.econ.cbAt ? g.econ.cbAt : at(kc) + cbOffset;
  const e = g.econ.cbExpect;
  items.push({ ts: cbTs, dayIn: kc, kind: 'cb', title: 'Zinsentscheid der Zentralbank', detail: e ? `Markt erwartet ${e.mean >= 0 ? '+' : ''}${Math.round(e.mean * 100)} Bp.` : '' });
  items.push(...g.pol.calendarItems());
  items.push(...g.corp.calendarItems(at));
  items.push(...g.spinoff.calendarItems(at), ...g.merger.calendarItems(at));
  items.push(...(g.distress?.calendarItems(at) ?? []));   // Zahlungsschwierigkeiten: Entscheidung der Gläubiger (npcdistress.js)
  items.push(...(g.npcProd?.calendarItems(at) ?? []));   // Produkttermine (npcproducts.js)
  items.push(...(g.npcGuide?.calendarItems(at) ?? []));   // Investorentage der Computerfirmen (npcguide.js)
  items.push(...(g.pAct?.calendarItems(at) ?? []));       // Antwort des Vorstands auf Aktionärskampagnen (playeractivist.js)
  items.push(...g.credit.calendarItems(at));
  items.push(...g.agm.calendarItems());
  items.push(...g.splits.calendarItems(at));
  if (cfg.macroEveryDays >= 2) {
    const half = Math.floor(cfg.macroEveryDays / 2);
    let ki = (half - (g.day % cfg.macroEveryDays) + cfg.macroEveryDays) % cfg.macroEveryDays;
    if (ki === 0 && g.market.phase !== 'closed') ki = cfg.macroEveryDays;
    items.push({ ts: at(ki), dayIn: ki, kind: 'macro', title: 'Frühindikatoren (Einkaufsmanagerindex, Klimaindex)', detail: 'zur Vorbörse' });
  }
  const el = g.gov.election;
  if (el && !el.done) items.push({ ts: el.at, kind: 'election', title: 'Parlamentswahl in Wiborien', detail: el.season === g.season.n ? `${Object.keys(el.votes).length} Spielerstimmen abgegeben` : `Wahlsaison ${el.season} – Stimmabgabe ab Saisonbeginn` });
  if (g.gov.noConf) items.push({ ts: g.gov.noConf.endsAt, kind: 'bill', title: 'Abstimmung über das Misstrauensvotum' });
  for (const l of g.pol.laws.filter((x) => !x.applied)) items.push({ ts: at(Math.max(0, l.inForceDay - g.day)), dayIn: l.inForceDay - g.day, kind: 'law', title: `Inkrafttreten: ${l.title}` });
  if (['preopen', 'opening'].includes(g.market.phase)) items.push({ ts: st.openAt, kind: 'auction', title: 'Eröffnungsauktion' });
  if (['preopen', 'opening', 'continuous'].includes(g.market.phase)) items.push({ ts: st.closeAt, kind: 'auction', title: 'Schlussauktion' });
  items.push({ ts: g.season.endsAt, kind: 'season', title: `Ende Saison ${g.season.n}` });
  try { items.push(...(g.firm?.growthCalendar?.() ?? [])); } catch { /* ohne Firmenmodul */ }   // Saisonthema (firmgrowth.js)
  if (p) {
    // eigene Optionsscheine: Fälligkeit (Barausgleich zum Schlusskurs)
    for (const acc of [p, ...[...g.battleAccounts.values()].filter((a) => a.owner === p.id)]) {
      for (const [id, pos] of Object.entries(acc.derivs ?? {})) {
        const d = g.derivs.products.get(id);
        if (!d || d.status !== 'active' || !d.expDay || !(pos.qty > 0)) continue;
        const k = d.expDay - g.day;
        items.push({ ts: at(k), dayIn: k, kind: 'expiry', symbol: d.u === 'WIBO10' ? undefined : d.u, title: `Fälligkeit ${g.derivs.name(d)}`, detail: `${pos.qty} Stück${acc !== p ? ' (Battle-Depot)' : ''} · Barausgleich zum Schlusskurs` });
      }
    }
  }
  items.sort((a, b) => a.ts - b.ts);
  const from = now - (opt.pastMs ?? 3_600_000), to = now + (opt.aheadMs ?? Infinity);
  return { items: capCalendar(items.filter((i) => i.ts >= from && i.ts <= to), opt.limit ?? 60), day: g.day, reportingSeason: g.reportingSeason(), now };
}

/** Termine, die auch eine gekappte Liste immer enthält (ferne Wahl, Saisonende) */
export const CAL_PINNED = new Set(['election', 'season']);

/**
 * Liste (nach Zeit sortiert) auf höchstens `limit` Termine kappen. Wichtige ferne Termine (CAL_PINNED) bleiben drin: Sie
 * ersetzen die spätesten übrigen Termine der Liste (vorher fiel z. B. die Wahl der nächsten Saison bei vielen Terminen
 * heraus). Reihenfolge bleibt zeitlich.
 */
export function capCalendar(items, limit = 60) {
  const n = Math.max(0, Math.floor(Number(limit) || 0));
  if (items.length <= n) return items;
  const head = items.slice(0, n);
  const late = items.slice(n).filter((i) => CAL_PINNED.has(i.kind) || i.pin);
  if (!late.length) return head;
  const keep = late.slice(0, n);
  let drop = keep.length;
  for (let k = head.length - 1; k >= 0 && drop > 0; k--) if (!CAL_PINNED.has(head[k].kind)) { head.splice(k, 1); drop--; }
  return [...head, ...keep].sort((a, b) => a.ts - b.ts).slice(0, n);
}

/** Morgenbriefing: Nachrichten seit Handelsschluss, Termine des Tages, Lage der eigenen Positionen */
export function briefing(g, p) {
  const since = g.market.lastCloseAt || Date.now() - DAY;
  const news = g.news.filter((n) => n.ts >= since).sort((a, b) => Math.abs(b.sentiment ?? 0) - Math.abs(a.sentiment ?? 0)).slice(0, 10);
  const cal = g.calendar(p);
  const today = cal.items.filter((i) => (i.dayIn ?? 0) <= 0 && i.ts < Date.now() + DAY);
  const holdings = p ? Object.entries(p.positions).filter(([, x]) => x.qty !== 0).map(([sym, x]) => {
    const s = g.stocks.get(sym);
    // vorbörslich: Indikation (offex.js), in der Eröffnungsauktion der indikative Auktionspreis
    const ind = indication(g, s);
    return { symbol: sym, qty: x.qty, last: s.last, prevClose: s.prevClose, indicative: ind?.price ?? s.indicative?.price ?? null, change: (s.last / s.prevClose - 1) * 100 };
  }) : [];
  // größte vorbörsliche Bewegungen (Indikation gegenüber dem stehenden Kurs), nur Aktien
  const indMoves = g.listed().filter((s) => s.kind === 'stock').map((s) => ({ s, i: indication(g, s) })).filter((x) => x.i && Math.abs(x.i.change) >= 0.3)
    .sort((a, b) => Math.abs(b.i.change) - Math.abs(a.i.change)).slice(0, 6)
    .map(({ s, i }) => ({ symbol: s.symbol, name: s.name, last: s.last, ind: i.price, change: i.change }));
  const ph = g.phaseView();
  return {
    phase: ph, phaseText: ph.label, news, today, holdings, macro: g.econ.publicMacro(),
    parliament: g.pol.view(p?.id), index: { ...g.index(), ind: indexInd(g) }, indMoves, reportingSeason: cal.reportingSeason,
    curve: g.assets.curveView(), assets: g.tickers().filter((t) => t.kind !== 'stock' && !t.issuer).map((t) => ({ symbol: t.symbol, name: t.name, kind: t.kind, last: t.last, change: t.change, yield: t.yield })),
    government: { coalition: g.gov.view().coalition, rating: g.gov.budget.rating, election: g.gov.election?.done ? null : g.gov.election?.at },
    scenario: g.season.scenario ?? null,
    polBrief: (() => { try { return g.pol.ai?.briefing?.() ?? null; } catch { return null; } })(),   // politische Lage, ohne Kursprognose (polai.js)
    ratingChanges: g.credit.history.filter((h) => h.ts >= since).slice(0, 8).map((h) => ({ ...h, name: g.stocks.get(h.symbol)?.name ?? h.symbol })),
  };
}

export function adminPlayers(g) {
  return [...g.players.values()].map((p) => ({
    id: p.id, name: p.name, email: p.email, isAdmin: p.isAdmin, banned: p.banned, joined: p.joined, lastSeen: p.lastSeen,
    equity: g.equity(p), trades: p.trades, elo: Math.round(p.elo), achievements: p.achievements.length, level: levelOf(p.xp ?? 0),
    shortValue: g.margin(p).short, compliance: p.compliance, locked: !!p.locked, firmEarly: !!p.firmEarly, mutedUntil: p.mutedUntil ?? 0, online: g.isOnline(p.id),
    unl: p.rival ? undefined : g.unl?.adminView(p) ?? null,   // Stufen: gesperrte und vorzeitig freigegebene Funktionen
    rival: p.rival ? { char: p.rival.char, active: !!p.rival.active } : undefined,
    career: p.rival ? undefined : g.career?.brief(p) ?? null,   // Karrierepunkte (career.js)
  }));
}
