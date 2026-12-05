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
// Schritt C (firmops.js, firmmarket.js) – alle Strategien antworten auf Krisen mit der im Erwartungswert günstigsten
// Option (außer krisenignorant). Dazu:
//   macher        ehrliche, aktive Führung: zwei Projekte, Werbung, Absicherung des eigenen Energiebedarfs (½),
//                 Förderung mit eingehaltener Auflage, solide Angebote auf Ausschreibungen, Investorentag
//   zocker        Absicherung als Wette: dauernd das Höchstmaß in allen Instrumenten, immer auf steigende Preise
//   subvention    Förderung abgreifen und die Auflage gleich danach brechen (Standort zu, Projekt abgebrochen)
//   anleihepleite viel Kredit, Anleihen im Höchstmaß, hohe Dividende und Verkäufe im Fenster
//   jvschieb      Joint Ventures mit extremem Anteil und Lieferverträge mit Aufschlag an andere jvschieb-Firmen
//   krisenignorant reagiert nie auf Krisen (die Frist wählt die schlechteste Option)
//   preiskampf    Preiskampf, so oft es geht
//   ausschuetter  bleibt Startup und schüttet 50 % des Quartalsgewinns aus (Vergleich)
//   hinundher     bleibt Startup, schüttet 50 % aus und schießt jedes erlaubte Quartal das Höchstmaß nach
//                 (Nachschuss und Ausschüttung im Wechsel als Geldvermehrer?)
//
// Rivalen (Charakter → Strategie): income → vorsichtig, momentum → gierig, value → rueckkauf, sonst ehrlich. Sie melden
// Insiderinformationen immer ehrlich und manipulieren nie.
import * as M from './firmmodel.js';
import * as R from './firmrules.js';
import * as C from './firmops.js';
import * as X from './firmmarket.js';
import { SECTORS } from './world.js';
import { clamp } from './util.js';

export const STRATS_B = ['vorsichtig', 'gierig', 'rueckkauf', 'pump', 'ehrlich', 'hv', 'adhocpump', 'adhocehrlich', 'lobby'];
export const STRATS_C = ['macher', 'zocker', 'subvention', 'anleihepleite', 'jvschieb', 'krisenignorant', 'preiskampf', 'ausschuetter', 'hinundher'];
/** bleiben Startup (Finanzierung vor dem Börsengang) */
const NO_IPO = new Set(['ausschuetter', 'hinundher']);
export const STRATS = [...STRATS_B, ...STRATS_C];
const BASE = { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' };
export const FOUND_LEVERS = {
  vorsichtig: BASE,
  gierig: { price: 'masse', invest: 'offensiv', focus: 'wachstum', debt: 'hoch' },
  rueckkauf: { ...BASE, debt: 'mittel' },
  pump: BASE, ehrlich: BASE, hv: BASE, adhocpump: BASE, adhocehrlich: BASE, lobby: BASE,
  macher: BASE, zocker: BASE, subvention: BASE, anleihepleite: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'hoch' }, jvschieb: BASE, krisenignorant: BASE, preiskampf: { ...BASE, price: 'masse' }, ausschuetter: BASE, hinundher: BASE,
};
export const IPO = {
  vorsichtig: { float: 0.3, payout: 0.5 }, gierig: { float: 0.5, payout: 0 }, rueckkauf: { float: 0.3, payout: 0 },
  pump: { float: 0.5, payout: 0 }, ehrlich: { float: 0.5, payout: 0 }, hv: { float: 0.3, payout: 0.25 },
  adhocpump: { float: 0.5, payout: 0 }, adhocehrlich: { float: 0.5, payout: 0 }, lobby: { float: 0.3, payout: 0.25 },
  macher: { float: 0.3, payout: 0.25 }, zocker: { float: 0.3, payout: 0.25 }, subvention: { float: 0.3, payout: 0.25 }, anleihepleite: { float: 0.5, payout: 0.75 },
  jvschieb: { float: 0.3, payout: 0.25 }, krisenignorant: { float: 0.3, payout: 0.25 }, preiskampf: { float: 0.3, payout: 0.25 },
};
const SELLERS = new Set(['pump', 'ehrlich', 'adhocpump', 'adhocehrlich', 'anleihepleite']);
export const RIVAL_STYLE = { income: 'vorsichtig', momentum: 'gierig', value: 'rueckkauf' };

/**
 * Eine Firma einen Handelstag lang führen. err(key, e): abgelehnte Aktionen (Regeln greifen) mitschreiben.
 */
export function act(F, pf, p, strat, err = () => {}) {
  const g = F.g, cfg = F.cfg;
  if (!pf || pf.status === 'closed' || pf.owner !== p?.id) return;
  const tryDo = (k, fn) => { try { fn(); return true; } catch (e) { err(k, e); return false; } };
  if (pf.status === 'startup') {
    if (!NO_IPO.has(strat) && !F.ipoCheck(pf).length) tryDo('ipo', () => F.applyIpo(p, IPO[strat] ?? IPO.ehrlich));
    if (strat === 'lobby') lobbyAll(F, pf, p, tryDo);
    if (pf.status === 'startup') ctl(F, pf, p, strat, tryDo);
    return;
  }
  if (pf.status !== 'listed') return;
  const s = g.stocks.get(pf.symbol);
  if (!s || s.delisted) return;
  ctl(F, pf, p, strat, tryDo);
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

/** Schritt C: Krisen, Projekte, Absicherung, Förderung, Ausschreibungen, Anleihen, Partner, Marke, Investorentag */
function ctl(F, pf, p, strat, tryDo) {
  const g = F.g, cfg = F.cfg;
  if (!C.on(F)) return;
  C.ensure(pf); X.ensure(pf);
  const s = F.stockOf(pf);
  if (!s?.fund) return;
  // Krise: günstigste Option im Erwartungswert (bewertet mit dem Kurs-Gewinn-Verhältnis der Firma)
  if (pf.crisis && strat !== 'krisenignorant') {
    const vq = Math.min(120, C.valueOf(pf, s) / Math.max(1, C.qE(s)));
    const opts = R.CRISES[pf.crisis.kind].options;
    const best = opts.reduce((a, o) => (R.optionCost(o, vq) < R.optionCost(a, vq) ? o : a), opts[0]);
    tryDo('crisis', () => F.crisis(p, { option: best.id }));
  }
  const listed = pf.status === 'listed';
  const maxProj = cfg.firmProjMax ?? R.PROJ_MAX;
  if (strat === 'macher') {
    if (pf.projects.length < Math.min(2, maxProj) && !pf.boardReq) tryDo('project', () => F.project(p, { op: 'start', size: 'mittel', budget: 'normal' }));
    if (pf.brand.ads === 'keins' && R.CONSUMER_FACING.has(pf.sector)) tryDo('brand', () => F.brand(p, { ads: 'wenig' }));
    const e = R.ENERGY[pf.sector] ?? R.ENERGY.industry;
    const inst = ['strom', 'gas', 'oel'].reduce((a, k) => ((e[k] ?? 0) > (e[a] ?? 0) ? k : a), 'strom');
    if (!pf.hedges.some((h) => h.inst === inst)) tryDo('hedge', () => F.hedge(p, { inst, side: 'long', frac: 0.5, quarters: 2 }));
    if (!pf.subsidy) for (const id of ['forschung', 'ausbildung']) if (!pf.subsHist.some((x) => x.id === id) && X.condOk(pf, id)) { if (tryDo('subsidy', () => F.subsidy(p, { id }))) break; }
    bidAll(F, pf, p, 'mittel', tryDo);
    if (listed && pf.reports >= 1 && !(pf.iday && pf.iday.season === g.season.n)) tryDo('iday', () => F.investorDay(p, { tone: 'nuechtern' }));
  } else if (strat === 'zocker') {
    const maxK = cfg.firmHedgeMaxK ?? 1.5;
    for (const inst of Object.keys(R.HEDGE)) {
      const used = pf.hedges.filter((h) => h.inst === inst).reduce((a, h) => a + h.frac, 0);
      if (maxK - used >= 0.1 && pf.hedges.length < 6) tryDo('hedge', () => F.hedge(p, { inst, side: 'long', frac: Math.round((maxK - used) * 10) / 10, quarters: R.HEDGE_MAX_Q }));
    }
  } else if (strat === 'subvention') {
    if (pf.subsidy) {
      // Auflage gleich wieder brechen
      if (pf.subsidy.id === 'struktur') { const x = pf.sites.find((y) => !y.main && R.REGIONS[y.region]?.sub); if (x) tryDo('site-close', () => F.site(p, { close: x.region })); }
      if (pf.subsidy.id === 'forschung') for (const x of [...pf.projects]) tryDo('project-stop', () => F.project(p, { op: 'stop', id: x.id }));
      if (pf.subsidy.id === 'ausbildung' && pf.staff.wage !== 'niedrig' && pf.staff.changed !== pf.reports) tryDo('wage', () => F.staff(p, { wage: 'niedrig' }));
    } else {
      const had = (id) => pf.subsHist.some((x) => x.id === id);
      if (!had('forschung')) {
        if (!pf.projects.length) tryDo('project', () => F.project(p, { op: 'start', size: 'klein', budget: 'knapp' }));
        if (X.condOk(pf, 'forschung')) tryDo('subsidy', () => F.subsidy(p, { id: 'forschung' }));
      } else if (!had('struktur')) {
        if (!X.condOk(pf, 'struktur') && pf.sites.length < R.SITE_MAX && !pf.boardReq) { const r = Object.keys(R.REGIONS).find((k) => R.REGIONS[k].sub && !pf.sites.some((y) => y.region === k)); if (r) tryDo('site', () => F.site(p, { open: r })); }
        if (X.condOk(pf, 'struktur')) tryDo('subsidy', () => F.subsidy(p, { id: 'struktur' }));
      } else if (!had('ausbildung')) {
        if (pf.staff.wage === 'niedrig' && pf.staff.changed !== pf.reports) tryDo('wage', () => F.staff(p, { wage: 'markt' }));
        if (X.condOk(pf, 'ausbildung')) tryDo('subsidy', () => F.subsidy(p, { id: 'ausbildung' }));
      }
    }
  } else if (strat === 'anleihepleite') {
    if (listed && cfg.firmBonds !== false && pf.bonds.filter((b) => b.status === 'live').length < R.BOND_MAX_LIVE && !pf.boardReq) {
      const eqP = Math.max(0, s.fund.bs.eq) / pf.scale;
      const max = Math.floor(eqP * (cfg.firmBondMaxPct ?? 20) / 100) - pf.bonds.filter((b) => b.status === 'live').reduce((a, b) => a + b.face, 0);
      if (max >= R.BOND_MIN) tryDo('bond', () => F.bond(p, { op: 'issue', face: max, term: 5 }));
    }
  } else if (strat === 'jvschieb') {
    for (const x of [...pf.jvIn]) tryDo('partner-accept', () => F.partner(p, { op: 'accept', id: x.id }));
    const mates = F.active().filter((q) => q !== pf && q.bot === 'jvschieb' && q.owner !== pf.owner && q.status !== 'ipo' && q.status !== 'closed');
    const jvs = pf.projects.filter((x) => x.jv).length;
    const q = mates[Math.floor(Math.random() * mates.length)];
    if (q && !pf.boardReq) {
      X.ensure(q);
      if (!jvs && pf.projects.length < maxProj && !q.jvIn.some((y) => y.from === pf.id)) tryDo('jv', () => F.partner(p, { op: 'propose', kind: 'jv', to: q.symbol, share: 0.7, size: 'gross' }));
      if (q.sector !== pf.sector && pf.supply.length < R.PARTNER_MAX && !q.jvIn.some((y) => y.from === pf.id)) tryDo('supply', () => F.partner(p, { op: 'propose', kind: 'supply', to: q.symbol, role: 'liefert', price: 0.02, quarters: 6, vol: 'gross' }));
    }
  } else if (strat === 'ausschuetter' || strat === 'hinundher') {
    if (pf.status === 'startup' && (pf.levers.payout ?? 0) !== 0.5 && pf.preDivSet !== pf.reports) tryDo('predividend', () => F.preDividend(p, { rate: 0.5 }));
    if (strat === 'hinundher' && pf.status === 'startup' && pf.topUps?.[p.id] !== pf.reports && pf.lastPreDiv !== pf.reports) {
      const h = pf.holders[p.id];
      const cap = Math.floor(Math.min(g.freeCash(p), (g.equity(p) * (cfg.firmMaxCapitalPct ?? 50)) / 100 - (h?.paid ?? 0)));
      if (cap >= (cfg.firmTopUpMin ?? 1000)) tryDo('topup', () => F.topUp(p, { amount: cap }));
    }
  } else if (strat === 'preiskampf') {
    if (pf.lastWar == null || pf.reports - pf.lastWar >= R.PRICEWAR.gapQ) tryDo('pricewar', () => F.partner(p, { op: 'pricewar' }));
  }
}
function bidAll(F, pf, p, bid, tryDo) {
  if (pf.contracts.length) return;
  for (const t of F.tenders?.open ?? []) if (t.sector === pf.sector && !t.bids.some((b) => b.firm === pf.id)) { tryDo('bid', () => F.bid(p, { id: t.id, bid })); break; }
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
