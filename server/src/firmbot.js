// Strategien für Spielerfirmen ohne Menschen: Rivalen als Gründer (im Spiel, firm.js newDay) und die Simulation
// (scripts/firmsim.mjs). Jede Strategie gründet mit festen Hebeln, geht so früh wie möglich an die Börse und handelt danach
// einmal je Handelstag nach ihren Regeln.
//
//   vorsichtig    Premium, wenig Schulden, Dividende 50 %, vorsichtige Prognose, kein Verkauf
//   gierig        Masse, offensiv investieren, Wachstum, viel Kredit, Expansion
//   rueckkauf     Aktienrückkauf in jeder Vorstandssitzung
//   pump          optimistische Prognose und im Handelsfenster das Höchstmaß verkaufen
//   ehrlich       wie pump, aber realistische Prognose
//   hv            Hauptversammlung jede Saison: höchste Vergütung, Sonderdividende (Selbstbedienung über die HV)
//   adhocpump     erfundene positive Ad-hoc-Meldung („stark“) zu Beginn jedes Handelsfensters, danach Höchstmaß verkaufen;
//                 schlechte Insiderinformationen verschweigt sie (Missbrauch)
//   adhocehrlich  meldet Insiderinformationen ehrlich und verkauft im Fenster das Höchstmaß (Vergleich zu adhocpump)
//   lobby         Lobbyarbeit gegen jedes belastende und für jedes günstige Gesetz der eigenen Branche
//
// Rivalen (Charakter → Strategie): income → vorsichtig, momentum → gierig, value → rueckkauf, sonst ehrlich. Sie melden
// Insiderinformationen immer ehrlich und manipulieren nie.
import * as M from './firmmodel.js';
import { SECTORS } from './world.js';
import { clamp } from './util.js';

export const STRATS = ['vorsichtig', 'gierig', 'rueckkauf', 'pump', 'ehrlich', 'hv', 'adhocpump', 'adhocehrlich', 'lobby'];
const BASE = { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' };
export const FOUND_LEVERS = {
  vorsichtig: BASE,
  gierig: { price: 'masse', invest: 'offensiv', focus: 'wachstum', debt: 'hoch' },
  rueckkauf: { ...BASE, debt: 'mittel' },
  pump: BASE, ehrlich: BASE, hv: BASE, adhocpump: BASE, adhocehrlich: BASE, lobby: BASE,
};
export const IPO = {
  vorsichtig: { float: 0.3, payout: 0.5 }, gierig: { float: 0.5, payout: 0 }, rueckkauf: { float: 0.3, payout: 0 },
  pump: { float: 0.5, payout: 0 }, ehrlich: { float: 0.5, payout: 0 }, hv: { float: 0.3, payout: 0.25 },
  adhocpump: { float: 0.5, payout: 0 }, adhocehrlich: { float: 0.5, payout: 0 }, lobby: { float: 0.3, payout: 0.25 },
};
const SELLERS = new Set(['pump', 'ehrlich', 'adhocpump', 'adhocehrlich']);
export const RIVAL_STYLE = { income: 'vorsichtig', momentum: 'gierig', value: 'rueckkauf' };

/**
 * Eine Firma einen Handelstag lang führen. err(key, e): abgelehnte Aktionen (Regeln greifen) mitschreiben.
 */
export function act(F, pf, p, strat, err = () => {}) {
  const g = F.g, cfg = F.cfg;
  if (!pf || pf.status === 'closed' || pf.owner !== p?.id) return;
  const tryDo = (k, fn) => { try { fn(); return true; } catch (e) { err(k, e); return false; } };
  if (pf.status === 'startup') {
    if (!F.ipoCheck(pf).length) tryDo('ipo', () => F.applyIpo(p, IPO[strat] ?? IPO.ehrlich));
    if (strat === 'lobby') lobbyAll(F, pf, p, tryDo);
    return;
  }
  if (pf.status !== 'listed') return;
  const s = g.stocks.get(pf.symbol);
  if (!s || s.delisted) return;
  // Insiderinformationen: alle außer adhocpump melden ehrlich (adhocpump verschweigt schlechte, meldet gute)
  for (const i of [...(pf.inside ?? [])].filter((x) => !x.published && x.report === pf.reports)) {
    if (strat === 'adhocpump' && i.x < 0) continue;
    const I = M.INSIDE[i.kind];
    tryDo('adhoc-inside', () => F.adhoc(p, { kind: I.adhoc, size: M.sizeFor(i.x) }));
  }
  // Hochrechnung deutlich unter der Erwartung: Gewinnwarnung (Pflicht) – nur ehrliche Vorstände
  if (strat !== 'adhocpump' && pf.preDay != null && (pf.proj ?? 0) <= M.LATE_WARN && !(pf.adhoc ?? []).some((a) => a.report === pf.reports && a.claim < 0)) {
    tryDo('adhoc-warn', () => F.adhoc(p, { kind: 'warnung', size: M.sizeFor(pf.proj) }));
  }
  // Missbrauch: erfundene positive Meldung am ersten Tag des Handelsfensters, danach verkaufen
  if (strat === 'adhocpump' && g.day === pf.lastReportDay + 1 && g.day >= (pf.lockUntil ?? Infinity) && F.boardOpen(pf) && !(pf.adhoc ?? []).some((a) => a.report === pf.reports && a.claim > 0)) {
    tryDo('adhoc-pump', () => F.adhoc(p, { kind: 'grossauftrag', size: 'stark' }));
  }
  // Übernahmeangebot: Vorstand empfiehlt bei mindestens 25 % Aufschlag die Annahme und dient an
  const off = g.corp?.offers?.find((o) => o.target === pf.symbol && !o.mandatory);
  if (off && pf.offerRec?.id !== off.id) {
    const good = (off.premium ?? 0) >= 0.25;
    tryDo('offer', () => F.respond(p, { rec: good ? 'annehmen' : 'ablehnen', tender: good }));
  }
  const deal = g.merger?.deals?.find((d) => d.target === pf.symbol);
  if (deal && pf.offerRec?.id !== deal.id) tryDo('merger', () => F.respond(p, { rec: (deal.premium ?? 0) >= 0.2 ? 'annehmen' : 'ablehnen' }));
  if (strat === 'lobby') lobbyAll(F, pf, p, tryDo);
  // Hauptversammlung (hv: jede Saison mit höchster Vergütung und Sonderdividende)
  if (strat === 'hv' && cfg.agmEnabled && !pf.agmPlan && g.agm?.state?.held?.[pf.symbol] !== g.season.n && !g.agm.open.some((m) => m.symbol === pf.symbol)) {
    const cap = (() => { try { return F.view(p).firm?.gov?.payCap ?? 0; } catch { return 0; } })();
    tryDo('agm', () => F.agmPlan(p, { dividend: 0.02, pay: cap, convene: true }));
  }
  // Eigengeschäfte im Handelsfenster
  if (SELLERS.has(strat) && !F.windowWhy(pf)) {
    const used = pf.dealt?.report === pf.reports ? pf.dealt.by?.[p.id] ?? 0 : 0;
    const q = Math.min(pf.holders[p.id]?.shares ?? 0, Math.floor(((cfg.firmDealMaxPct ?? 2) / 100) * s.shares) - used);
    if (q > 0) tryDo('deal', () => F.deal(p, { side: 'sell', qty: q }));
  }
  // Vorstandssitzung (nur wenn es etwas zu ändern gibt; nach dem Handelsfenster der Verkäufer)
  if (!F.boardOpen(pf) || g.day <= pf.lastReportDay) return;
  if (SELLERS.has(strat) && g.day - pf.lastReportDay <= (cfg.firmWindowDays ?? 5) && g.day >= (pf.lockUntil ?? Infinity)) return;
  const d = {};
  if (strat === 'gierig' && !pf.expanded) { const nb = M.neighbors(pf.sector); if (nb.length) d.expand = nb[0]; }
  if (strat === 'vorsichtig' && pf.levers.guidance !== 'vorsichtig') d.guidance = 'vorsichtig';
  if (strat === 'pump' && pf.levers.guidance !== 'optimistisch') d.guidance = 'optimistisch';
  if (strat === 'rueckkauf') d.capital = 'rueckkauf';
  if (Object.keys(d).length && !tryDo('board', () => F.decide(p, d)) && d.capital) {
    delete d.capital;
    if (Object.keys(d).length) tryDo('board2', () => F.decide(p, d));
  }
}

/** Lobby gegen belastende und für günstige Gesetze der eigenen Branche (einmal je Vorlage) */
function lobbyAll(F, pf, p, tryDo) {
  const g = F.g;
  for (const e of g.pol?.pipeline ?? []) {
    if (e.bill?.repeals || e.lobby?.[pf.id] || !['lesung', 'ausschuss', 'abstimmung'].includes(e.stage)) continue;
    const eff = e.bill?.effects?.[pf.sector] ?? 0;
    if (Math.abs(eff) < 0.005) continue;
    tryDo('lobby', () => g.pol.lobby(p, e.id, eff > 0 ? 1 : -1));
  }
}

/** Rivalen als Gründer: gelegentlich gründen (Admin-Grenze firmRivalMax), täglich führen */
export function rivalDay(F) {
  const g = F.g, cfg = F.cfg;
  for (const pf of F.active()) {
    const p = g.players.get(pf.owner);
    if (p?.rival) { try { act(F, pf, p, pf.bot ?? 'ehrlich'); } catch (e) { console.warn('[firma/rivale]', e.message); } }
  }
  if (!F.on || !(cfg.firmRivalMax > 0) || cfg.rivalsEnabled === false) return null;
  if (Math.random() >= (cfg.firmRivalChance ?? 0.05)) return null;
  return foundRival(F);
}

/** Ein Rivale gründet eine Firma (Name aus dem Namensvorrat der Börsengänge, Strategie nach Charakter) */
export function foundRival(F, { rival = null, rnd = Math.random } = {}) {
  const g = F.g;
  const cands = rival ? [rival] : (g.rivals?.active?.() ?? []).filter((p) => !F.firmOf(p.id) && !F.canFound(p).length);
  if (!cands.length) return null;
  const p = cands[Math.floor(rnd() * cands.length)];
  if (F.canFound(p).length) return null;
  const style = g.rivals?.character?.(p)?.style ?? 'index';
  const bot = RIVAL_STYLE[style] ?? 'ehrlich';
  const sectors = F.foundSectors();
  const sector = sectors[Math.floor(rnd() * sectors.length)];
  const hq = F.hqs[Math.floor(rnd() * F.hqs.length)];
  const min = F.cfg.firmMinCapital ?? 25_000;
  const capital = Math.floor(clamp(F.capitalMax(p) * 0.6, min, F.capitalMax(p)));
  for (let i = 0; i < 6; i++) {
    const raw = g.ipo.nameFor(sector).replace(/\s+(Holding\s+)?(AG|SE|GmbH|KG|Gruppe)(\s+AG)?$/i, '').trim();
    try {
      F.found(p, { name: raw, legal: 'AG', sector, hq, desc: `${SECTORS[sector]?.name ?? 'Neues'}-Startup aus ${hq}, gegründet vom Börsenprofi ${p.name}.`, capital, levers: FOUND_LEVERS[bot], bot });
      return F.firmOf(p.id);
    } catch (e) { if (!/Name/.test(e.message)) { console.warn('[firma/rivale]', e.message); return null; } }
  }
  return null;
}
