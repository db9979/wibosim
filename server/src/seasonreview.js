// Saisonrückblick: persönliche Rückblick-Karte je Spieler – Rendite gegen den Leitindex WIBO-10, Endplatz und
// Ranglisten-Verlauf, bester Trade und größter Fehlgriff, meistgehandelte Aktie, Orders, Steuern, Gebühren,
// Dividenden, Erfolge der Saison und ein paar augenzwinkernde Titel.
//
// Ablauf: Zu jedem Handelsschluss merkt sich das Modul den Indexstand (global) und je Spieler Depotwert und Rang
// (p.seasonTrack). Beim Saisonwechsel – nach der Wertung, bevor die Depots zurückgesetzt werden – entsteht je Spieler
// ein Snapshot, der in der Tabelle season_reviews liegt (übersteht Neustarts, auch frühere Saisons abrufbar).
// Die laufende Saison wird auf Anfrage live als „Zwischenstand“ berechnet.
//
// Bester Trade / größter Fehlgriff: Kandidaten sind (a) jede schließende Ausführung aus dem Journal mit realisiertem
// Ergebnis nach Gebühren (Teilausführungen derselben Order werden zusammengefasst) und (b) jede zum Saisonende noch
// offene Position, bewertet zum letzten Kurs gegen den Einstand (ohne fiktive Verkaufsgebühr). (b) gehört dazu, weil
// das Depot zum Saisonende auf das Startkapital zurückgesetzt wird: Der Buchgewinn einer gehaltenen Position zählte in
// der Endwertung genauso wie ein realisierter – sonst käme ein „Kaufen und Liegenlassen“-Volltreffer nie vor.
import { ACHIEVEMENTS } from './achievements.js';
import { reviewStoryTemplate } from './stagereview.js';

const TRACK_MAX = 400;
const TRADE_KINDS = new Set(['trade', 'auction', 'evening', 'tender', 'default']);
const isDeriv = (k) => String(k ?? '').startsWith('deriv');
const r2 = (x) => Math.round(x * 100) / 100;
export const INDEX_NAME = 'WIBO-10';

/**
 * Titel mit Augenzwinkern – deterministisch aus den Kennzahlen, höchstens drei, nach Vorrang sortiert.
 * Jeder Eintrag: [id, Titel, Beschreibung, Icon, Bedingung(k)]
 */
const TITLES = [
  ['zuschauer', 'Logenplatz', 'Die ganze Saison von der Tribüne verfolgt – kein einziger Trade, aber auch kein einziger Fehler.', 'eye', (k) => k.orders === 0 && k.fills === 0],
  ['rakete', 'Raketenpilot', 'Mehr als ein Viertel Rendite in einer Saison. Bitte anschnallen.', 'rocket', (k) => k.returnPct >= 25],
  ['strom', 'Gegen den Strom', 'Der Markt fiel, dein Depot stieg. Manche nennen es Glück, du nennst es Plan.', 'exchange', (k) => k.returnPct > 0 && k.indexPct < 0],
  ['bezwinger', 'Indexbezwinger', `Mindestens fünf Prozentpunkte vor dem ${INDEX_NAME} – der Leitindex schaut zu dir auf.`, 'trophy', (k) => k.fills > 0 && k.returnPct - k.indexPct >= 5],
  ['daytrader', 'Daytrader', 'Im Schnitt fünf Orders und mehr pro Handelstag. Die Maus braucht Urlaub.', 'bolt', (k) => k.orders >= 100 || (k.days > 0 && k.orders / k.days >= 5)],
  ['ruhig', 'Ruhige Hand', 'Wenige Orders, kein Plus verschenkt: Abwarten ist auch eine Strategie.', 'hourglass', (k) => k.orders > 0 && k.orders <= Math.max(4, k.days * 0.3) && k.returnPct >= 0],
  ['dividende', 'Dividendenjäger', 'Ausschüttungen eingesammelt wie andere Leute Briefmarken.', 'dividend', (k) => k.divCount >= 5 || k.dividends >= k.startCash * 0.01],
  ['treffsicher', 'Scharfschütze', 'Mindestens zwei von drei Verkäufen mit Gewinn. Ziel erfasst.', 'target', (k) => k.closed >= 5 && k.winRate >= 0.66],
  ['baer', 'Bärenflüsterer', 'Mit Leerverkäufen Geld verdient – fallende Kurse sind auch Kurse.', 'chart-down', (k) => k.shortWins >= 2],
  ['hebel', 'Hebelkünstler', 'Optionsscheine und Turbos gehören zu deinem Werkzeugkasten.', 'flame', (k) => k.derivFills >= 5],
  ['stehauf', 'Stehaufmännchen', 'Zwischendurch tief im Minus, am Ende trotzdem im Plus. Respekt.', 'refresh', (k) => k.maxDrawdown >= 10 && k.returnPct > 0],
  ['treue', 'Treue Seele', 'Mehr als die Hälfte deines Umsatzes in einer einzigen Aktie. Man kennt sich.', 'pin', (k) => k.topShare >= 0.5 && k.fills >= 6],
  ['fiskus', 'Liebling des Finanzamts', 'Ordentlich Abgeltungsteuer gezahlt – der Staatshaushalt von Wiborien dankt.', 'bank', (k) => k.taxes >= k.startCash * 0.01],
  ['gebuehren', 'Förderer der Börse', 'Mit deinen Gebühren hat die Börse ihre Kaffeemaschine finanziert.', 'ticket', (k) => k.fees >= k.startCash * 0.01],
  ['spiegel', 'Indexspiegel', `Fast genau wie der ${INDEX_NAME}. Ein ETF hätte es auch getan – aber nicht so stilvoll.`, 'scales', (k) => k.fills > 0 && Math.abs(k.returnPct - k.indexPct) < 1],
  ['lehrgeld', 'Lehrgeld bezahlt', 'Diese Saison war teuer, die nächste wird klüger. Garantiert.', 'bandage', (k) => k.returnPct <= -10],
  ['solide', 'Solide Saison', 'Keine Kapriolen, keine Katastrophen – der Inbegriff der Seriosität.', 'shield-check', () => true],
];

/** Titel aus Kennzahlen (rein, testbar) */
export function pickTitles(k) {
  const out = [];
  for (const [id, title, text, icon, cond] of TITLES) {
    if (out.length >= 3) break;
    if (id === 'solide' && out.length) break;
    try { if (cond(k)) out.push({ id, title, text, icon }); } catch { /* fehlende Kennzahl: Titel gilt nicht */ }
  }
  return out;
}

/** Größter Rückgang vom Höchststand in Prozent aus einer Werte-Reihe */
export function maxDrawdown(values) {
  let peak = -Infinity, dd = 0;
  for (const v of values) { if (!(v > 0)) continue; peak = Math.max(peak, v); dd = Math.max(dd, (1 - v / peak) * 100); }
  return dd;
}

/**
 * Kennzahlen aus den Ausführungen eines Spielers (nur Hauptdepot) und seinen offenen Positionen (rein, testbar).
 * @param {any[]} fills Journal der Saison (aufsteigend)
 * @param {{account: string, positions?: Record<string, {qty:number, avgCost:number}>, priceOf: (s:string)=>number|undefined,
 *   nameOf: (s:string)=>string, deriv?: (id:string)=>({name:string, u:string}|null)}} ctx
 */
export function tradeFigures(fills, ctx) {
  const mine = fills.filter((f) => f.account === ctx.account);
  const candidates = [];
  let fees = 0, dividends = 0, divCount = 0, taxFills = 0, closed = 0, wins = 0, shortWins = 0, derivFills = 0, tradeFills = 0;
  const turnover = new Map();
  let group = null;
  const flush = () => { if (group) candidates.push(group); group = null; };
  for (const f of mine) {
    if (f.kind !== 'tax') fees += Number(f.fee) || 0;
    if (f.kind === 'dividend' || f.kind === 'coupon') { dividends += Number(f.realized) || 0; divCount++; continue; }
    if (f.kind === 'tax') { taxFills -= Number(f.realized) || 0; continue; }
    const deriv = isDeriv(f.kind);
    if (!TRADE_KINDS.has(f.kind) && !deriv) continue;
    if (deriv) derivFills++; else tradeFills++;
    const d = deriv ? ctx.deriv?.(f.symbol) : null;
    const sym = deriv ? d?.u ?? f.symbol : f.symbol;
    if (!deriv) {
      const t = turnover.get(sym) ?? { n: 0, v: 0 };
      t.n++; t.v += f.qty * f.price;
      turnover.set(sym, t);
    }
    const pnl = Number(f.realized) || 0;
    if (!pnl) continue;
    closed++;
    if (pnl > 0) wins++;
    if (pnl > 0 && f.side === 'buy' && !deriv) shortWins++;
    // Teilausführungen derselben Order: gleiche Seite, gleicher Wert, kurz hintereinander
    if (group && group.key === `${f.symbol}|${f.side}` && f.ts - group.ts <= 120_000) {
      group.pnl += pnl; group.qty += f.qty; group.basis += basisOf(f); group.ts = f.ts;
      continue;
    }
    flush();
    group = {
      key: `${f.symbol}|${f.side}`, kind: 'realized', symbol: sym, name: deriv ? d?.name ?? f.symbol : ctx.nameOf(sym),
      deriv: deriv || undefined, side: f.side, qty: f.qty, pnl, basis: basisOf(f), ts: f.ts, price: f.price,
    };
  }
  flush();
  for (const [sym, pos] of Object.entries(ctx.positions ?? {})) {
    const px = ctx.priceOf(sym);
    if (!pos?.qty || !(px > 0) || !(pos.avgCost > 0)) continue;
    const pnl = pos.qty * (px - pos.avgCost);
    candidates.push({ kind: 'open', symbol: sym, name: ctx.nameOf(sym), side: pos.qty > 0 ? 'long' : 'short', qty: Math.abs(pos.qty), pnl, basis: Math.abs(pos.qty) * pos.avgCost, price: px, avgCost: pos.avgCost });
  }
  const clean = (c) => c && {
    kind: c.kind, symbol: c.symbol, name: c.name, side: c.side, qty: c.qty, pnl: r2(c.pnl),
    pct: c.basis > 0 ? r2((c.pnl / c.basis) * 100) : null, ts: c.ts ?? null, ...(c.deriv ? { deriv: true } : {}),
  };
  const sorted = candidates.filter((c) => Math.abs(c.pnl) >= 0.005).sort((a, b) => b.pnl - a.pnl);
  const best = sorted[0]?.pnl > 0 ? sorted[0] : null;
  const worst = sorted.at(-1)?.pnl < 0 ? sorted.at(-1) : null;
  const totalTurn = [...turnover.values()].reduce((a, t) => a + t.v, 0);
  const topE = [...turnover.entries()].sort((a, b) => b[1].n - a[1].n || b[1].v - a[1].v)[0];
  const top = topE ? { symbol: topE[0], name: ctx.nameOf(topE[0]), fills: topE[1].n, turnover: r2(topE[1].v), share: totalTurn > 0 ? r2(topE[1].v / totalTurn) : 0 } : null;
  return {
    best: clean(best), worst: clean(worst), top, fees: r2(fees), dividends: r2(dividends), divCount, taxFills: r2(taxFills),
    closed, wins, winRate: closed ? wins / closed : 0, shortWins, derivFills, fills: tradeFills + derivFills, turnover: r2(totalTurn),
  };
}

/** Einstand aus einer schließenden Ausführung zurückrechnen (realized = Menge · (Kurs − Einstand) · Richtung − Gebühr) */
function basisOf(f) {
  const gross = (Number(f.realized) || 0) + (Number(f.fee) || 0);
  const dir = f.side === 'buy' ? -1 : 1;   // Kauf schließt einen Short, Verkauf einen Long
  const avg = f.price - dir * gross / Math.max(1, f.qty);
  return avg > 0 ? avg * f.qty : 0;
}

export class SeasonReview {
  constructor(g, saved) {
    this.g = g;
    // Indexverlauf der laufenden Saison: Stand zum Saisonstart und je Handelsschluss
    this.state = { n: saved?.n ?? g.season?.n ?? 1, d0: saved?.d0 ?? null, i0: saved?.i0 ?? null, pts: saved?.pts ?? [] };
  }
  snapshot() { return this.state; }

  #idx() { try { return this.g.index().value; } catch { return null; } }

  /** neue Saison beginnt (nach dem Zurücksetzen der Depots) */
  onSeasonStart() {
    this.state = { n: this.g.season.n, d0: this.g.day, i0: this.#idx(), pts: [] };
    this.g.metaDirty = true;
  }

  #ensureSeason() {
    if (this.state.n !== this.g.season.n) this.onSeasonStart();
  }

  /** zu jedem Handelsschluss (nach der Ranglisten-Auffrischung): Index, Depotwert und Rang merken */
  dayClose() {
    const g = this.g;
    this.#ensureSeason();
    const v = this.#idx();
    if (v === null) return;
    // ohne Stand zum Saisonstart (ältere Spielstände): Vortagesschluss statt dieses Schlusses – sonst stünde der Index im
    // Rückblick bis zum nächsten Handelstag bei ±0 %, obwohl er am ersten Tag schon gelaufen ist
    if (this.state.i0 === null) {
      let prev = v;
      try { const ch = g.index().change; if (Number.isFinite(ch) && ch > -100) prev = v / (1 + ch / 100); } catch { /* egal */ }
      this.state.i0 = r2(prev); this.state.d0 = g.day;
    }
    const last = this.state.pts.at(-1);
    if (last?.d === g.day) last.v = v; else this.state.pts.push({ d: g.day, v: r2(v) });
    if (this.state.pts.length > TRACK_MAX) this.state.pts.shift();
    g.metaDirty = true;
    for (const p of g.players.values()) {
      if (p.banned || p.rival) continue;
      if (p.seasonTrack?.n !== g.season.n) p.seasonTrack = { n: g.season.n, pts: [] };
      const pts = p.seasonTrack.pts;
      const pt = { d: g.day, e: r2(g.equity(p)), r: g.prog.rankOf(p.id)?.rank ?? null };
      if (pts.at(-1)?.d === g.day) pts[pts.length - 1] = pt; else pts.push(pt);
      if (pts.length > TRACK_MAX) pts.shift();
      g.markDirty(p);
    }
  }

  /** Indexstand an/vor einem Handelstag (für die Grundlinie später eingestiegener Spieler) */
  #idxBefore(day) {
    let v = this.state.i0;
    for (const x of this.state.pts) { if (x.d >= day) break; v = x.v; }
    return v;
  }

  /**
   * Rückblick eines Spielers für die laufende Saison berechnen.
   * @param {any} p Spieler @param {{recap?: any, live?: boolean}} [opt] recap: Wertung aus progress.seasonEnd
   */
  build(p, { recap = null, live = true } = {}) {
    const g = this.g, cfg = g.cfg;
    this.#ensureSeason();
    const n = g.season.n;
    const startCash = cfg.startCash;
    const equity = g.equity(p);
    let fills = [];
    try { fills = g.store.seasonFills(p.id, n); } catch { /* keine Datenbank */ }
    fills = [...fills, ...g.pendingFills.filter((f) => f.owner === p.id && f.season === n)];
    const fig = tradeFigures(fills, {
      account: p.id, positions: p.positions, priceOf: (s) => g.stocks.get(s)?.last,
      nameOf: (s) => g.stocks.get(s)?.name ?? s,
      deriv: (id) => { const x = g.derivs?.products?.get(id); return x ? { name: g.derivs.name(x), u: x.u } : null; },
    });
    // Verlauf: Startpunkt, Tagesschlüsse, bei Bedarf der aktuelle Stand
    const track = p.seasonTrack?.n === n ? p.seasonTrack.pts : [];
    const idxNow = this.#idx();
    const firstDay = track[0]?.d ?? g.day;
    const i0 = track.length && track[0].d > (this.state.d0 ?? 0) + 1 ? this.#idxBefore(firstDay) : this.state.i0;
    const idxAt = new Map(this.state.pts.map((x) => [x.d, x.v]));
    const series = [{ d: (track[0]?.d ?? g.day) - 1, e: startCash, i: i0 ?? idxNow, r: null, start: true }];
    for (const t of track) series.push({ d: t.d, e: t.e, i: idxAt.get(t.d) ?? null, r: t.r });
    const lastD = track.at(-1)?.d;
    if (lastD !== g.day || g.market?.phase !== 'closed') series.push({ d: g.day, e: r2(equity), i: idxNow, r: recap?.rank ?? g.prog.rankOf(p.id)?.rank ?? null, now: true });
    else series[series.length - 1].e = r2(equity);
    const base = series[0].i;
    const lastI = series.at(-1).i ?? idxNow;
    const indexPct = base > 0 && lastI > 0 ? (lastI / base - 1) * 100 : 0;
    const returnPct = (equity / startCash - 1) * 100;
    const ranks = series.map((x) => x.r).filter((r) => r);
    const r = recap ?? (() => { const x = g.prog.rankOf(p.id); return x ? { rank: x.rank, of: x.of } : {}; })();
    const orders = p.seasonOrders ?? 0;
    const days = Math.max(1, series.length - 1);
    const taxes = r2(p.tax?.paid ?? fig.taxFills);
    const ach = (p.seasonAch?.n === n ? p.seasonAch.ids : []).filter((id) => ACHIEVEMENTS[id]).map((id) => ({ id, ...ACHIEVEMENTS[id] }));
    const k = {
      orders, fills: fig.fills, days, returnPct, indexPct, startCash, dividends: fig.dividends, divCount: fig.divCount,
      closed: fig.closed, winRate: fig.winRate, shortWins: fig.shortWins, derivFills: fig.derivFills,
      maxDrawdown: maxDrawdown(series.map((x) => x.e)), topShare: fig.top?.share ?? 0, taxes, fees: fig.fees,
    };
    return {
      v: 1, season: n, live, ts: Date.now(), name: p.name, scenario: g.season.scenario?.title ?? null,
      startedAt: g.season.startedAt, endsAt: g.season.endsAt,
      startCash, equity: r2(equity), returnPct: r2(returnPct), indexName: INDEX_NAME, indexPct: r2(indexPct), alpha: r2(returnPct - indexPct),
      rank: r.rank ?? null, of: r.of ?? g.prog.ranks?.size ?? 0, percentile: r.percentile ?? (r.rank && r.of ? Math.round((1 - (r.rank - 1) / Math.max(1, r.of)) * 100) : null),
      bestRank: ranks.length ? Math.min(...ranks) : null, tier: recap?.tier ?? null, newTier: recap?.newTier ?? null, leagueChange: recap?.leagueChange ?? null,
      minTrades: cfg.minTradesRanked, trades: p.trades ?? 0,
      series: series.map((x) => ({ d: x.d, e: Math.round(x.e), i: x.i === null || x.i === undefined ? null : r2(x.i), r: x.r, ...(x.now ? { now: true } : {}) })),
      best: fig.best, worst: fig.worst, top: fig.top, orders, fills: fig.fills, closed: fig.closed, winRate: r2(fig.winRate),
      fees: fig.fees, taxes, dividends: fig.dividends, divCount: fig.divCount, turnover: fig.turnover, maxDrawdown: r2(k.maxDrawdown), days,
      achievements: ach, titles: pickTitles(k),
      goals: g.exp?.goals?.reviewPart?.(p, n) ?? null,   // Saisonziele (seasongoals.js)
    };
  }

  /** Saisonende (nach Wertung, vor dem Zurücksetzen): Snapshots aller Spieler speichern */
  seasonEnd(recaps) {
    const g = this.g;
    const rows = [];
    for (const p of g.players.values()) {
      if (p.banned || p.rival) continue;
      try {
        const data = this.build(p, { recap: recaps.get(p.id) ?? null, live: false });
        data.story = { text: reviewStoryTemplate(data), by: 'vorlage' };   // Erzähltext (stage.js tauscht ihn ggf. aus)
        rows.push({ player: p.id, season: g.season.n, data });
      }
      catch (e) { console.warn('[saisonrückblick]', p.name, e.message); }
    }
    try { g.store.saveSeasonReviews(rows); } catch (e) { console.warn('[saisonrückblick] speichern', e.message); }
    try { g.stage?.seasonEnd(rows); } catch (e) { console.warn('[saisonrückblick] erzähltext', e.message); }
    return rows;
  }

  /** Abfrage: season fehlt oder = laufende Saison → Zwischenstand, sonst gespeicherter Snapshot */
  view(p, season) {
    const g = this.g;
    const cur = g.season.n;
    let list = [];
    try { list = g.store.seasonReviewList(p.id); } catch { /* keine Datenbank */ }
    const n = season === undefined || season === null || season === '' ? cur : Math.trunc(Number(season));
    let review = null;
    if (n === cur) review = this.build(p, { live: true });
    else if (Number.isFinite(n)) { try { review = g.store.seasonReview(p.id, n); } catch { review = null; } }
    if (!review) throw new Error('Für diese Saison gibt es keinen Rückblick.');
    // Karriere: laufende Saison mit voraussichtlichen Punkten (gespeicherte Snapshots tragen data.career)
    if (n === cur && !review.career) { try { review.career = g.career?.preview(p, review) ?? null; if (review.career) review.career.live = true; } catch { /* egal */ } }
    // Erzähltext: sofort Vorlage (oder gespeicherter Text), das Sprachmodell liefert ggf. per „reviewStory“ nach
    try { g.stage?.attachStory(p, review); } catch (e) { review.story ??= { text: reviewStoryTemplate(review), by: 'vorlage' }; }
    return { review, current: cur, seasons: list };
  }
}
