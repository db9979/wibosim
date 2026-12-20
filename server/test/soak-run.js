// Langlauf-Simulation („Soak“): ein Spiel mit Spielern, Rivalen, Bots, Clan-Fonds, Battles, Börsengängen,
// Insolvenzen/Rückzügen, Übernahmen, Kapitalmaßnahmen, Abend-/Wochenendhandel, Hebelprodukten und Neustarts läuft
// im Zeitraffer über viele Handelstage. Nach jedem Takt (bzw. jedem Handelstag) werden die Invarianten aus
// simkit.js geprüft. Der Zufall der Engine (Math.random) wird für die Dauer des Laufs durch einen Zufallsgenerator
// mit festem Startwert ersetzt – ein Lauf ist damit über `seed` reproduzierbar.
//
// Ereignis-Auslöser: EVENTS (unten) – jede Ereignisart hat einen Namen, einen Takt (alle n Handelstage, zu einer
// Marktphase) und eine Aktion. Neue Konzernereignisse (Split, Abspaltung, Fusion) bekommen hier einen Eintrag und in
// simkit.CHECKS ggf. eigene Prüfungen.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { INDEX_SYMBOLS } from '../src/world.js';
import { setUidSource } from '../src/util.js';
import { rng, instrument, checkAll, accountsState, gameState, firstDiff, sameState } from './simkit.js';

process.env.NODE_ENV ??= 'test';
process.env.TIME_MODE ??= 'turbo';
process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-soak-'));

const { settings } = await import('../src/settings.js');
const { Store } = await import('../src/store.js');
const { Game } = await import('../src/game.js');
const { packedJson } = await import('../src/metapack.js');
const { stockSample, medianOf } = await import('../src/markthealth.js');

const DAY_MS = 60_000;
const MB = 1024 * 1024;

/** Einstellungen, unter denen alle Ereignisarten sicher vorkommen */
export function soakSettings() {
  Object.assign(settings.game, {
    dayMs: DAY_MS, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5,
    recallsEnabled: true, lendNotional: 200_000, seasonDays: 365, fundFeeRate: 0.02, cancelFee: 0.1,
    eveningTrading: true, weekendTrading: true, turboEvening: 0.2,
    rivalsEnabled: true, rivalsTarget: 0, rivalsMin: 3, rivalsMax: 3, rivalsLlm: false, rivalsActivity: 3, rivalsChat: false,
    ipoEnabled: true, ipoEveryDays: 3, ipoSignupDays: 1,
    delistInsolvency: true, delistInsolvencyProb: 1, delistTakeover: true, squeezeOutPct: 75, markLockDays: 3,
    corporateEvents: true, taxEnabled: true,
    npcProducts: true, npcProductsPerYear: 6,   // Produkte & Forschung (npcproducts.js): Termine laufen über Neustarts
    spinoffNoticeDays: 2, mergerDays: 3, mergerFailProb: 0.3,
    // Nachrichten zwischen Schluss und Eröffnung wie im Betrieb (in Tests sonst ohne Dämpfung und Deckel): Prüfung der Eröffnungslücke
    closedNewsImpact: 0.5, closedNewsCap: 0.03, openGapNewsCap: 0.06, newsBudget: true,
    firmScStage: 4, firmScPrices: true,   // Lieferkette Stufe 4 (Einkauf, Lager und Logistik, Vertrieb, Rollen und Handel) wie im Betrieb: Invarianten „Lieferkette“
    firmAcc: 5, firmAcc4b: true, firmAcc6: true,   // Buchhaltung der Spielerfirmen wie im Betrieb (Stufe 5 mit 4b: Zahlungsziele, Liquidität, Erweiterungen): Invarianten „Buchhaltung“
  });
  settings.news.enabled = false;
}

const r2 = (x) => Math.round(x * 100) / 100;

/** zufällige Order (alle Typen, Gültigkeiten, Iceberg, Bracket, OCO) */
export function randomOrder(g, R, clock, p) {
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const listed = [...g.stocks.values()].filter((s) => !s.delisted);
  const s = pick(listed);
  const side = R() < 0.5 ? 'buy' : 'sell';
  const type = pick(['limit', 'limit', 'limit', 'market', 'market', 'stop', 'stoplimit', 'takeprofit', 'trailing']);
  const qty = pick([1, 3, 10, 50, 200, 1000, 5000, Math.floor(R() * 400) + 1]);
  const px = r2(s.last * (1 + (R() - 0.5) * 0.08));
  const o = { symbol: s.symbol, side, type, qty, tif: pick(['day', 'day', 'gtc', 'ioc', 'fok', 'gtd']) };
  if (o.tif === 'gtd') o.expireAt = clock.t + 3 * 86_400_000;
  if (type === 'limit' || type === 'stoplimit') o.price = px;
  if (type === 'stop' || type === 'stoplimit') o.trigger = r2(s.last * (side === 'sell' ? 0.97 : 1.03));
  if (type === 'takeprofit') o.trigger = r2(s.last * (side === 'sell' ? 1.03 : 0.97));
  if (type === 'trailing') o.trailPct = pick([1, 2, 5]);
  if (type === 'limit' && R() < 0.15 && qty > 5) o.peak = Math.max(1, Math.floor(qty / 4));
  if ((type === 'limit' || type === 'market') && R() < 0.15) o.bracket = { stopTrigger: r2(s.last * (side === 'buy' ? 0.95 : 1.05)), tpTrigger: r2(s.last * (side === 'buy' ? 1.05 : 0.95)) };
  if (type === 'stop' && R() < 0.3) o.oco = { trigger: r2(s.last * (side === 'sell' ? 1.04 : 0.96)) };
  return o;
}

// ---------------------------------------------------------------------------------------------------------------
// Ereignis-Auslöser. every: alle n Handelstage (ab Tag `from`), phase: Marktphase, in der ausgelöst wird.
// run(ctx) liefert optional einen kurzen Text für das Protokoll.
// ---------------------------------------------------------------------------------------------------------------
const listedStocks = (g, filter = () => true) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && !s.allDay && filter(s));
/** Aktie, die Spieler halten (dann ist die Abwicklung aussagekräftig), sonst irgendeine */
function heldStock(ctx, filter = () => true) {
  const { g, R } = ctx;
  const held = listedStocks(g, (s) => filter(s) && g.allAccounts().some((a) => a.positions[s.symbol]));
  const pool = held.length ? held : listedStocks(g, filter);
  return pool.length ? pool[Math.floor(R() * pool.length)] : null;
}

// Nachrichtenflut zwischen Handelsschluss und Eröffnung: negative Meldungen über den echten Weg (g.addNews; echte Meldungen
// mit Wirkungsbudget und Folgemeldungen, simulierte ohne), mit Öl-, Gas-, Lieferketten- und Krisenthemen
const FLOOD = [
  { title: 'Angriff auf Tanker: Ölpreis schießt nach oben', topics: { oil: 0.95, risk: 0.7 }, sectors: ['logistics', 'consumer'] },
  { title: 'Gaslieferungen gestoppt – Versorger warnen vor Engpässen', topics: { gas: 0.95, risk: 0.5 }, sectors: ['industry', 'materials'] },
  { title: 'Containerstau: Lieferketten der Autoindustrie reißen', topics: { supply: 0.9 }, sectors: ['auto', 'industry'] },
  { title: 'Strafzölle auf Industriegüter verhängt', topics: { tariffs: 0.9 }, sectors: ['industry', 'auto'] },
  { title: 'Großbank in Schieflage', topics: { risk: 0.9 }, sectors: ['banks'] },
  { title: 'Chipmangel nach Werksbrand', topics: { supply: 0.85 }, sectors: ['tech', 'auto'] },
];
// Gegenstücke für den normalen Nachrichtenmix (opts.news = 'mix'): gute Meldungen mit genau umgekehrter Wirkung
const GOOD = [
  { title: 'Waffenruhe hält: Ölpreis gibt deutlich nach', topics: { oil: -0.95, risk: -0.7 }, sectors: ['logistics', 'consumer'] },
  { title: 'Neue Gasleitung in Betrieb – Versorger entspannt', topics: { gas: -0.95, risk: -0.5 }, sectors: ['industry', 'materials'] },
  { title: 'Häfen arbeiten Stau ab: Lieferketten wieder stabil', topics: { supply: -0.9 }, sectors: ['auto', 'industry'] },
  { title: 'Handelsabkommen senkt Zölle auf Industriegüter', topics: { tariffs: -0.9 }, sectors: ['industry', 'auto'] },
  { title: 'Bankenaufsicht: Kapitalpolster so hoch wie nie', topics: { risk: -0.9 }, sectors: ['banks'] },
  { title: 'Neues Chipwerk liefert früher als geplant', topics: { supply: -0.85 }, sectors: ['tech', 'auto'] },
];
/**
 * Nachrichten zwischen Handelsschluss und Eröffnung. Stressprobe (Standard, opts.news = 'flut'): nur schlechte Meldungen –
 * prüft Eröffnungslücke und Deckel, drückt den Index aber absichtlich. Normaler Mix (opts.news = 'mix'): je Meldung gut oder
 * schlecht zu gleichen Teilen, gleiche Stärke – für die harte Prüfung der Indexrendite (ein normaler Lauf soll nicht fallen).
 */
function floodNews(ctx, n) {
  const { g, R } = ctx;
  const mix = ctx.opts.news === 'mix';
  for (let i = 0; i < n; i++) {
    const good = mix && R() < 0.5, list = good ? GOOD : FLOOD, sign = good ? 1 : -1;
    const st = list[Math.floor(R() * list.length)];
    const real = R() < 0.5;
    g.addNews({ id: `flut-${g.day}-${g.market.phase}-${i}`, title: `${st.title} (${g.day}/${i})`, source: 'Prüflauf', real, weight: 1, sentiment: 0.9 * sign, sectors: st.sectors, ts: Date.now(),
      analysis: { strength: 0.9, topics: st.topics, sectorImpact: Object.fromEntries(st.sectors.map((x) => [x, 0.9 * sign])) } });
  }
  return `${n} Meldungen${mix ? ' (Mix)' : ''}`;
}

/**
 * Erzwungene Insolvenz bzw. Sanierung eines gesunden Werts: Im normalen Mix (opts.news = 'mix') nie ein Wert des WIBO-10 –
 * Abwicklung (Kurs 0) oder Kapitalschnitt eines Standardwerts kosten den Index auf einen Schlag 10–25 %. Das ist eine
 * Stressprobe, kein normaler Verlauf (geprüft im Standardlauf unter der Meldungsflut).
 */
const stressOk = (ctx, x) => ctx.opts.news !== 'mix' || !INDEX_SYMBOLS.has(x.symbol);

export const EVENTS = [
  { name: 'insolvenz', every: 4, from: 3, phase: 'continuous', run(ctx) {
    // Abwicklung (delistInsolvencyProb = 1) – die Listenaktie bleibt erhalten, wenn zu wenige übrig sind; nicht das Ziel
    // eines laufenden Übernahmeangebots (sonst prüft der Lauf je nach Zufall keinen Rückzug nach Übernahme)
    const s = heldStock(ctx, (x) => !ctx.g.corp.offers.some((o) => o.target === x.symbol) && stressOk(ctx, x));
    if (!s || listedStocks(ctx.g).length < 25) return null;
    const r = ctx.g.credit.default(s);
    return `${s.symbol} ${r?.delisted ? 'abgewickelt' : 'saniert'}`;
  } },
  { name: 'sanierung', every: 7, from: 5, phase: 'continuous', run(ctx) {
    const s = heldStock(ctx, (x) => stressOk(ctx, x));
    if (!s) return null;
    ctx.g.credit.default(s, null, { liquidate: false });
    return `${s.symbol} saniert`;
  } },
  { name: 'adminRueckzug', every: 6, from: 4, phase: 'continuous', run(ctx) {
    const s = heldStock(ctx, (x) => !!x.ipo || ctx.R() < 0.5);
    if (!s || listedStocks(ctx.g).length < 25) return null;
    ctx.g.adminAction(ctx.admin, 'delist', { value: { symbol: s.symbol, why: 'Prüflauf' } });
    return `${s.symbol} durch Admin eingestellt`;
  } },
  { name: 'uebernahme', every: 3, from: 1, phase: 'opening', run(ctx) {
    const { g } = ctx;
    if (g.corp.offers.length) return null;
    const o = g.corp.takeover();
    if (!o) return null;
    o.p = (ctx.report.events.uebernahme ?? 0) % 2 === 0 || ctx.R() < 0.8 ? 1 : 0;   // meist erfolgreich → Squeeze-out (jedes zweite sicher, unabhängig vom Zufallsstrom)
    o.accept = 0.95;
    return `Angebot ${o.bidder} → ${o.target}`;
  } },
  { name: 'kapitalerhoehung', every: 2, from: 1, phase: 'continuous', run(ctx) {
    const s = heldStock(ctx); if (!s) return null;
    ctx.g.corp.capitalIncrease(s); return s.symbol;
  } },
  { name: 'rueckkauf', every: 3, from: 2, phase: 'continuous', run(ctx) {
    const s = heldStock(ctx); if (!s) return null;
    ctx.g.corp.buyback(s); return s.symbol;
  } },
  { name: 'boersengang', every: 2, from: 1, phase: 'opening', run(ctx) {
    try { const x = ctx.g.ipo.announce({ source: 'admin' }); return x.symbol; } catch { return null; }
  } },
  { name: 'indexpruefung', every: 5, from: 3, phase: 'continuous', run(ctx) { ctx.g.indices.rebalance(); return 'rebalance'; } },
  { name: 'kursschock', every: 1, from: 1, phase: 'continuous', run(ctx) {
    const s = heldStock(ctx); if (!s) return null;
    s.fair *= ctx.R() < 0.5 ? 1.15 : 0.87; return s.symbol;
  } },
  { name: 'rueckruf', every: 4, from: 2, phase: 'continuous', run(ctx) { for (const s of ctx.g.stocks.values()) if (s.lend) s.lend.recalled = 0.5; return 'alle'; } },
  { name: 'battleEnde', every: 1, from: 1, phase: 'continuous', run(ctx) { for (const bt of ctx.g.bat.list) if (bt.status === 'running' && ctx.R() < 0.5) bt.endsAt = 0; return null; } },
  { name: 'nachschuss', every: 5, from: 2, phase: 'continuous', run(ctx) {
    const p = ctx.players[Math.floor(ctx.R() * ctx.players.length)];
    ctx.g.adminAction(ctx.admin, 'cash', { id: p.id, value: ctx.R() < 0.7 ? 5000 : -1000 }); return p.name;
  } },
  { name: 'depotReset', every: 9, from: 6, phase: 'continuous', run(ctx) {
    const p = ctx.players[ctx.players.length - 1];
    ctx.g.adminAction(ctx.admin, 'reset', { id: p.id }); return p.name;
  } },
  { name: 'split', every: 4, from: 2, phase: 'continuous', run(ctx) {
    // Admin „jetzt“ im fortlaufenden Handel: wirksam zum nächsten Handelsbeginn (Positionen aller Konten × Verhältnis)
    const s = heldStock(ctx, (x) => !ctx.g.splits.pendingOf(x.symbol) && !ctx.g.spinoff.busy(x));
    if (!s) return null;
    const ratio = ['2:1', '3:1', '5:1'][Math.floor(ctx.R() * 3)];
    ctx.g.adminAction(ctx.admin, 'split', { value: { symbol: s.symbol, ratio, mode: 'now' } });
    return `${s.symbol} ${ratio}`;
  } },
  { name: 'zusammenlegung', every: 5, from: 3, phase: 'continuous', run(ctx) {
    // Zusammenlegung: krumme Bestände → Spitzenausgleich in bar (long Gutschrift, short Belastung)
    const s = heldStock(ctx, (x) => !ctx.g.splits.pendingOf(x.symbol) && !ctx.g.spinoff.busy(x));
    if (!s) return null;
    ctx.g.adminAction(ctx.admin, 'split', { value: { symbol: s.symbol, ratio: '1:10', mode: 'announce', lead: 1 } });
    return `${s.symbol} 1:10`;
  } },
  { name: 'abspaltung', every: 3, from: 1, phase: 'continuous', run(ctx) {
    // Stichtag nach spinoffNoticeDays: Tochter in alle Depots (Bruchteile bar, Leerverkäufer bekommen einen Leerverkauf)
    const { g } = ctx;
    const s = heldStock(ctx, (x) => !g.spinoff.busy(x) && !g.splits.pendingOf(x.symbol) && x.last >= 3 && x.shares >= 2e7);
    if (!s) return null;
    const x = g.spinoff.announce({ symbol: s.symbol, source: 'admin' });
    return `${x.parent} → ${x.symbol} (${x.ratio}:1)`;
  } },
  { name: 'fusion', every: 4, from: 1, phase: 'continuous', run(ctx) {
    // Aktientausch: Hauptversammlung und Kartellprüfung können scheitern (mergerFailProb), sonst Umtausch und Rückzug des Ziels
    const { g } = ctx;
    const s = heldStock(ctx, (x) => !g.spinoff.busy(x) && !g.splits.pendingOf(x.symbol) && g.merger.buyers(x).length > 0);   // nur Ziele mit passendem Käufer
    if (!s) return null;
    const d = g.merger.announce({ target: s.symbol, source: 'admin' });
    // jede zweite Fusion gelingt sicher (Umtausch wird geprüft), die übrigen können scheitern – unabhängig vom Zufallsverlauf
    if ((ctx.report.events.fusion ?? 0) % 2 === 0) Object.assign(d, { pHv: 1, pK: 1, p: 1 });
    return `${d.buyer} übernimmt ${d.target} (${d.ratio})`;
  } },
  { name: 'squeezeOutSpieler', every: 5, from: 3, phase: 'continuous', run(ctx) {
    // Squeeze-out durch Spieler: kleinste freie Aktie, Paket bis 92 % als Andienung einbuchen (Gegenbuchung außerhalb,
    // Geld per Nachschuss), Pflichtangebot sofort beenden, Mindestfrist überspringen, Squeeze-out mit Bestätigung
    const { g } = ctx;
    const p = g.players.get(ctx.players[Math.max(1, ctx.players.length - 2)]?.id);
    if (!p || p.banned || listedStocks(g).length < 25) return null;
    const free = (s) => !g.corp.offers.some((o) => o.target === s.symbol || o.bidder === s.symbol) && !g.holdings.corpAction(s.symbol) && !(s.control && g.day <= s.control.untilDay);
    const s = listedStocks(g, free).sort((a, b) => a.last * a.shares - b.last * b.shares)[0];
    if (!s) return null;
    if ((p.positions[s.symbol]?.qty ?? 0) < 0) return null;   // Leerverkauf im Hauptdepot: nicht umbuchen
    const long = g.allAccounts().reduce((a, x) => a + Math.max(0, x.positions[s.symbol]?.qty ?? 0), 0);
    const have = Math.max(0, p.positions[s.symbol]?.qty ?? 0);
    const qty = Math.ceil(s.shares * 0.92) - have;
    if (qty <= 0 || long + qty > s.shares) return null;
    const cost = qty * s.last;
    if (cost > 40e9) return null;
    for (let left = cost * 1.01 + 1e5; left > 0; left -= 1e9) ctx.g.adminAction(ctx.admin, 'cash', { id: p.id, value: Math.min(1e9, Math.ceil(left)) });
    p.positions[s.symbol] ??= { qty: 0, avgCost: 0 };
    const pos = p.positions[s.symbol];
    pos.avgCost = (pos.qty * pos.avgCost + qty * s.last) / (pos.qty + qty);
    pos.qty += qty;
    p.cash -= cost;
    g.recordFill({ ts: g.clock.now(), owner: p.id, account: p.id, symbol: s.symbol, side: 'buy', qty, price: s.last, fee: 0, realized: 0, kind: 'tender' });
    g.markDirty(p);
    g.holdings.flush();
    const o = g.holdings.offerOf(p.id, s.symbol) ?? g.holdings.mandatory(p, s, ((have + qty) / s.shares) * 100);
    if (!o) return `${s.symbol}: kein Pflichtangebot`;
    g.holdings.settle(o);
    p.bids[s.symbol].day -= g.cfg.squeezeOutWaitDays ?? 2;
    const q = g.holdings.squeezeQuote(p.id, s.symbol);
    if (!q?.ok) return `${s.symbol}: kein Squeeze-out (${q?.why ?? '–'})`;
    g.holdings.squeezeOut(p, s.symbol, { ack: true });
    if (!s.delisted || s.delisted.reason !== 'squeeze') ctx.report.fail(`Squeeze-out ${s.symbol}: Aktie nicht eingestellt`);
    if (p.positions[s.symbol]) ctx.report.fail(`Squeeze-out ${s.symbol}: Hauptaktionär hält noch Aktien`);
    return `${s.symbol} durch ${p.name} (${Math.round(q.pct)} %, ${q.price} €)`;
  } },
  // Eröffnungslücke (opengap.js): Flut negativer Meldungen am Abend bzw. in der Eröffnungsauktion, dazu eine Lieferketten-Folge
  { name: 'nachrichtenflut', every: 1, from: 1, phase: 'closed', run(ctx) {
    if (ctx.opts.news === 'mix' && ctx.R() < 0.5) ctx.g.econ.cascade('tech', 0.1, 'Prüflauf: Chipschwemme');
    else ctx.g.econ.cascade('tech', -0.1, 'Prüflauf: Chipmangel');
    return floodNews(ctx, 25);
  } },
  { name: 'vorboersenflut', every: 2, from: 1, phase: 'opening', run(ctx) { return floodNews(ctx, 10); } },
  // Sonderereignisse (specialevents.js): Sonderturnier in einem Sondermodus mit zufälligen Teilnehmern, sofort gestartet
  { name: 'sonderturnier', every: 3, from: 1, phase: 'continuous', run(ctx) {
    const g = ctx.g;
    const type = ['smallcaps', 'nolever', 'sectorduel'][Math.floor(ctx.R() * 3)];
    const t = g.evt.createSpecial(type, { signupEndsAt: Date.now() + 60_000, durationMin: g.bat.durations()[0], size: ctx.R() < 0.5 ? 4 : 8 });
    for (const p of ctx.players) if (g.players.has(p.id) && ctx.R() < 0.6) { try { g.tour.join(p, t.id); } catch { /* voll */ } }
    g.tour.admin(ctx.admin, { op: 'start', id: t.id });
    return `${t.name} (${t.players.length} Spieler, ${t.status})`;
  } },
  // Saisonfinale-Woche einige Tage vor dem Saisonende (von Hand, die Prüf-Saison ist lang)
  { name: 'finalwoche', every: 0, at: (ctx) => (ctx.opts.seasonAt > 3 ? ctx.opts.seasonAt - 3 : 0), phase: 'continuous', run(ctx) {
    if (ctx.g.evt.finaleActive()) return null;
    ctx.g.adminAction(ctx.admin, 'evt', { value: { op: 'finaleStart' } });
    ctx.finaleSeason = ctx.g.season.n;
    return `Saison ${ctx.g.season.n}`;
  } },
  { name: 'saisonende', every: 0, at: (ctx) => ctx.opts.seasonAt, phase: 'closed', run(ctx) {
    ctx.g.adminAction(ctx.admin, 'endSeason'); ctx.seasonCheck = true;
    // Finalwoche gewertet (Ergebnis liegt vor, keine laufende Wertung mehr)
    if (ctx.finaleSeason && (!ctx.g.evt.finale?.final || ctx.g.evt.finaleActive())) ctx.report.fail(`Saisonende: Finalwoche der Saison ${ctx.finaleSeason} nicht gewertet`);
    return `Saison ${ctx.g.season.n}`;
  } },
];

// ---------------------------------------------------------------------------------------------------------------
// Prüfungen, die den Ablauf beobachten (Index-Sprünge, ETF-NAV, eingefrorene Kurse, Saisonende)
// ---------------------------------------------------------------------------------------------------------------
function watchStructural(g, report) {
  const near = (a, b, tol) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const idxVals = () => Object.fromEntries(Object.keys(g.indices.st.idx).concat('WIBO10').map((id) => [id, g.indices.value(id)]));
  const reb = g.indices.rebalance.bind(g.indices);
  g.indices.rebalance = (...a) => {
    const before = idxVals();
    const r = reb(...a);
    const after = idxVals();
    for (const [id, v] of Object.entries(before)) if (Number.isFinite(v) && !near(after[id], v, 1e-9)) report.fail(`Index ${id} springt bei der Überprüfung: ${v} → ${after[id]}`);
    report.count('indexUmbau');
    return r;
  };
  const od = g.indices.onDelist.bind(g.indices);
  g.indices.onDelist = (sym) => {
    const r = od(sym);
    for (const [id, v] of Object.entries(r.before)) if (Number.isFinite(v) && v > 0 && !near(r.after[id], v, 1e-9)) report.fail(`Index ${id} springt beim Rückzug von ${sym}: ${v} → ${r.after[id]}`);
    const now = idxVals();
    for (const [id, v] of Object.entries(r.after)) if (Number.isFinite(v) && !near(now[id], v, 1e-9)) report.fail(`Index ${id} nach dem Rückzug von ${sym} inkonsistent: ${v} ≠ ${now[id]}`);
    report.count('indexRueckzug');
    return r;
  };
  const ed = g.etfs.onDelist.bind(g.etfs);
  g.etfs.onDelist = (sym) => {
    const before = Object.fromEntries(g.etfs.list().map((e) => [e.symbol, g.etfs.nav(e)]));
    const r = ed(sym);
    for (const e of g.etfs.list()) if (!near(g.etfs.nav(e), before[e.symbol], 1e-9)) report.fail(`ETF ${e.symbol}: NAV springt beim Rückzug von ${sym}: ${before[e.symbol]} → ${g.etfs.nav(e)}`);
    return r;
  };
}

/**
 * Eröffnungslücke (einmal je Handelstag nach der Eröffnungsauktion): Der Anteil der Nachrichten (Meldungen der Schließzeit,
 * Vorbörse, Lieferketten zum Tagesbeginn) ist je Wert auf openGapNewsCap begrenzt (log.) – im WIBO-10 also höchstens
 * e^cap − 1 (6,2 % bei 6 %). Dazu muss der Merkzettel der Ursachen (causes.js) zum Deckel-Zähler passen: Nachrichtenwirkung,
 * die am Deckel vorbeiläuft, fiele dort auf.
 */
function checkOpenGap(ctx) {
  const { g, report } = ctx, rep = g.market.lastGap;
  if (g.market.phase !== 'continuous' || !rep || rep.day !== g.day || ctx.gapDay === g.day) return;
  ctx.gapDay = g.day;
  const cap = g.cfg.openGapNewsCap ?? 0, key = g.market.lastCloseAt || 0;
  report.count('eroeffnungsluecke');
  const st = (report.gap ??= { n: 0, maxGap: 0, maxNews: 0, limit: 0 });
  st.n++;
  st.limit = Math.expm1(cap) * 100;
  if (Math.abs(rep.gap) > Math.abs(st.maxGap)) st.maxGap = rep.gap;
  if (Math.abs(rep.cap.pct) > Math.abs(st.maxNews)) st.maxNews = rep.cap.pct;
  if (!(cap > 0)) return;
  for (const s of g.stocks.values()) {
    if (s.allDay || s.delisted || s.closedNews?.key !== key) continue;
    if (Math.abs(s.closedNews.sum) > cap + 1e-9) report.fail(`Eröffnung Tag ${g.day}: Nachrichtenanteil ${s.symbol} ${(s.closedNews.sum * 100).toFixed(2)} % über dem Deckel ±${cap * 100} %`);
  }
  const lim = Math.expm1(cap) * 100;
  if (Math.abs(rep.cap.pct) > lim + 0.01) report.fail(`Eröffnung Tag ${g.day}: WIBO-10-Lücke aus Nachrichten ${rep.cap.pct} % > ${lim.toFixed(2)} %`);
  const viaLedger = rep.parts.nachrichten + rep.parts.lieferketten;
  if (Math.abs(viaLedger - rep.cap.pct) > 0.5) report.fail(`Eröffnung Tag ${g.day}: Nachrichtenwirkung am Deckel vorbei (Ursachen ${viaLedger.toFixed(2)} %, Deckel-Zähler ${rep.cap.pct} %)`);
}

const EXTRA_CHECKS = [
  {
    name: 'Sondermodi eingehalten',
    run(g, L, where) {
      for (const bt of g.bat.list) {
        if (bt.status !== 'running' || !['smallcaps', 'nolever', 'sectorduel'].includes(bt.mode)) continue;
        for (const k of ['aAcc', 'bAcc']) {
          const acc = bt[k] && g.battleAccounts.get(bt[k]);
          if (!acc) continue;
          const syms = acc.rules?.symbols;
          for (const [sym, pos] of Object.entries(acc.positions)) {
            if (!pos.qty) continue;
            if (syms && !syms.includes(sym) && !g.stocks.get(sym)?.delisted) throw new Error(`${where}: ${bt.mode}-Battle ${bt.id}: Position in ${sym} außerhalb der erlaubten Werte`);
            if (acc.rules?.noShort && pos.qty < 0) throw new Error(`${where}: ${bt.mode}-Battle ${bt.id}: Leerverkauf in ${sym}`);
          }
          if (acc.rules?.noLever && Object.values(acc.derivs ?? {}).some((d) => d.qty > 0)) throw new Error(`${where}: Battle ohne Hebel ${bt.id} hält Hebelprodukte`);
        }
      }
    },
  },
  {
    name: 'eingestellte Kurse eingefroren',
    run(g, L, where) {
      for (const s of g.stocks.values()) if (s.delisted && s.last !== s.delisted.price) throw new Error(`${where}: Kurs der eingestellten Aktie ${s.symbol} bewegt sich (${s.delisted.price} → ${s.last})`);
    },
  },
];

/** nach dem Saisonende: alle Depots frisch */
function checkSeasonReset(g, where) {
  const c = g.cfg.startCash;
  for (const p of g.players.values()) {
    if (Math.abs(p.cash - c) > 1e-9) throw new Error(`${where}: ${p.name} startet nicht mit dem Startkapital (${p.cash})`);
    if (Object.keys(p.positions).length) throw new Error(`${where}: ${p.name} hat nach dem Saisonende noch Positionen`);
    if (Object.keys(p.derivs ?? {}).length) throw new Error(`${where}: ${p.name} hat nach dem Saisonende noch Hebelprodukte`);
    if (g.ex.ordersOf(p.id).length) throw new Error(`${where}: ${p.name} hat nach dem Saisonende noch Orders`);
  }
  for (const a of g.battleAccounts.values()) if (a.kind === 'fund' && (Math.abs(a.cash) > 0.005 || Object.keys(a.positions).length || a.totalUnits > 0)) throw new Error(`${where}: Fonds ${a.id} nach dem Saisonende nicht leer`);
}

// ---------------------------------------------------------------------------------------------------------------
// Marktprüfungen: Die Invarianten oben prüfen die Buchhaltung; ein Kursabsturz ohne Buchungsfehler fiel nicht auf
// (Live 12/2026: WIBO-10 −28 % in drei Wochen). Je Handelstag eine Probe (Index, Abstand zum inneren Wert, Bestand des
// Market Makers), Unterbrechungen gezählt; am Ende gegen großzügige Grenzen nach docs/BALANCING.md (diagtargets.js).
// Jahreswerte werden auf den Kalender des Laufs umgerechnet (Turbo: 32 Handelstage je Spieljahr). stufe 'warn' =
// WARNUNG, 'fail' = Verstoß mit Exit-Code 1 (nur grobe Ausreißer; MARKET_LIMITS.hard = false macht alles zur Warnung).
// ---------------------------------------------------------------------------------------------------------------
export const MARKET_LIMITS = {
  hard: true,
  // Stressprobe (opts.news = 'flut', Standard): Jeden Abend kommen 25 schlechte Meldungen, jeden zweiten Morgen 10 weitere und
  // eine Lieferkettenfolge – ein Teil davon ist dauerhaft (innerer Wert), der Index fällt also absichtlich. Die Indexrendite
  // ist dort nur ein Hinweis; hart geprüft wird sie im normalen Nachrichtenmix (opts.news = 'mix', scripts/soak.mjs --news mix,
  // src/soakmarkt.test.js). Der Abstand zum inneren Wert ist seit Abschnitt 63 (BALANCING.md) auch unter der Flut hart.
  soft: ['Indexrendite', 'Indexrendite (Fenster)'],
  // Index: erwartetes Wachstum 9–13 % je Spieljahr (BALANCING.md 22); Streuung aus 0,9 % Tagesschwankung bei 252 Tagen
  // (≈ 14 % p. a.). Warnung außerhalb Erwartung ± 3 σ, Verstoß außerhalb ± 5 σ – je Lauf und je Fenster von 15 Tagen
  idxDriftPa: 0.11, idxSigmaPa: 0.009 * Math.sqrt(252), idxWarnSigma: 3, idxFailSigma: 5, idxWindow: 15,
  // Tagesschwankung des WIBO-10, auf ein Jahr gerechnet (Ziel 0,4–1,3 %, gelb 0,2–2,0 % je Tag bei 252 Tagen)
  sdPaWarn: [0.002 * Math.sqrt(252), 0.02 * Math.sqrt(252)], sdPaFail: [0.0005 * Math.sqrt(252), 0.035 * Math.sqrt(252)],
  // Volatilitätsunterbrechungen je Handelstag (Ziel ≤ 1,5, gelb ≤ 4)
  haltsWarn: 4, haltsFail: 12,
  // Median von |Kurs ÷ innerer Wert − 1| über alle Aktien und Tage, und größter Tagesmedian
  misWarn: 0.15, misFail: 0.3,
  // Bestand des Market Makers ÷ Aktienzahl: Median der Aktien (größter Tageswert) und größter Einzelwert
  mmMedWarn: 0.02, mmMedFail: 0.08, mmMaxWarn: 0.1, mmMaxFail: 0.3,
};

/** Unterbrechungen zählen (auch nach Neustarts: jede neue Spielinstanz wird umwickelt) */
function watchMarket(g, mk) {
  const sv = g.ex.startVola.bind(g.ex);
  g.ex.startVola = (s, ...a) => {
    const was = s.volaEndsAt;
    const r = sv(s, ...a);
    if (!was && s.volaEndsAt) mk.halts++;
    return r;
  };
}

/** Probe eines Handelstags (beim Tageswechsel); dieselbe Rechnung zeigt die Admin-Karte „Marktgesundheit“ (src/markthealth.js) */
function sampleMarket(g, mk) {
  const { mis, mm } = stockSample(g);
  mk.days.push({ day: g.day, idx: g.index().value, halts: mk.halts - mk.haltsAt, misMed: medianOf(mis), mis, mmMed: medianOf(mm), mmMax: mm.length ? Math.max(...mm) : 0 });
  mk.haltsAt = mk.halts;
}

/**
 * Auswertung der Proben → {werte, befunde: [{name, stufe: 'ok'|'warn'|'fail', text}]}
 * @param {{days: any[], idx0: number}} mk
 * @param {{daysPerYear: number, limits?: typeof MARKET_LIMITS}} o
 */
export function marketChecks(mk, { daysPerYear, limits = MARKET_LIMITS }) {
  const L = limits, D = mk.days, out = [];
  const pct = (x, d = 1) => `${(x * 100).toFixed(d)} %`;
  const add = (name, stufe, text) => {
    // soft: unter der Stressprobe erwartet (nur Hinweis, keine Warnung); hard = false: alles höchstens Warnung
    if ((L.soft ?? []).includes(name) && stufe !== 'ok') { out.push({ name, stufe: 'hinweis', text: `${text} – unter der Meldungsflut erwartet (hart geprüft im normalen Mix)`, ...(stufe === 'fail' ? { grob: true } : {}) }); return; }
    const soft = stufe === 'fail' && !L.hard;
    out.push({ name, stufe: soft ? 'warn' : stufe, text: soft ? `${text} – GROBER AUSREISSER (nur Warnung)` : text, ...(soft ? { grob: true } : {}) });
  };
  const idx = [mk.idx0, ...D.map((d) => d.idx)].filter((x) => x > 0);
  // Indexrendite je Lauf und schlechtestes/bestes Fenster
  const band = (n) => { const t = n / daysPerYear; return { mu: L.idxDriftPa * t, sd: L.idxSigmaPa * Math.sqrt(t) }; };
  const judge = (r, n) => { const { mu, sd } = band(n); const z = (Math.log(1 + r) - mu) / sd; return { z, stufe: Math.abs(z) > L.idxFailSigma ? 'fail' : Math.abs(z) > L.idxWarnSigma ? 'warn' : 'ok', mu, sd }; };
  const werte = {};
  if (idx.length >= 3) {
    const n = idx.length - 1, r = idx[n] / idx[0] - 1, j = judge(r, n);
    werte.indexRendite = r;
    add('Indexrendite', j.stufe, `WIBO-10 über ${n} Handelstage ${pct(r)} (erwartet ${pct(Math.exp(j.mu) - 1)} ± ${pct(L.idxWarnSigma * j.sd, 0)}, z = ${j.z.toFixed(1)})`);
    const w = Math.min(L.idxWindow, n);
    if (w < n) {
      let worst = null;
      for (let i = 0; i + w < idx.length; i++) { const rr = idx[i + w] / idx[i] - 1, jj = judge(rr, w); if (!worst || Math.abs(jj.z) > Math.abs(worst.z)) worst = { ...jj, r: rr, from: D[i - 1]?.day ?? D[0].day - 1, to: D[i + w - 1].day }; }
      werte.indexFensterExtrem = worst.r;
      add('Indexrendite (Fenster)', worst.stufe, `stärkstes Fenster von ${w} Tagen (Tag ${worst.from}–${worst.to}): ${pct(worst.r)} (z = ${worst.z.toFixed(1)})`);
    }
    // Tagesschwankung, auf ein Jahr gerechnet
    const lr = []; for (let i = 1; i < idx.length; i++) lr.push(Math.log(idx[i] / idx[i - 1]));
    const m = lr.reduce((a, b) => a + b, 0) / lr.length;
    const sd = Math.sqrt(lr.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, lr.length - 1));
    const pa = sd * Math.sqrt(daysPerYear);
    werte.indexTagesSd = sd; werte.indexVolPa = pa;
    const st = pa < L.sdPaFail[0] || pa > L.sdPaFail[1] ? 'fail' : pa < L.sdPaWarn[0] || pa > L.sdPaWarn[1] ? 'warn' : 'ok';
    add('Index-Tagesschwankung', st, `WIBO-10 Tagesschwankung ${pct(sd, 2)} (${pct(pa, 0)} p. a.; Rahmen ${pct(L.sdPaWarn[0], 0)}–${pct(L.sdPaWarn[1], 0)} p. a.)`);
  }
  if (D.length) {
    const hpd = D.reduce((a, d) => a + d.halts, 0) / D.length, hmax = Math.max(...D.map((d) => d.halts));
    werte.haltsJeTag = hpd;
    add('Halts je Tag', hpd > L.haltsFail ? 'fail' : hpd > L.haltsWarn ? 'warn' : 'ok', `Volatilitätsunterbrechungen ${hpd.toFixed(2)} je Tag (höchstens ${hmax} an einem Tag; Rahmen ≤ ${L.haltsWarn})`);
    const all = medianOf(D.flatMap((d) => d.mis)), worst = Math.max(...D.map((d) => d.misMed ?? 0));
    werte.abstandFvMedian = all; werte.abstandFvTagMax = worst;
    add('Abstand zum inneren Wert', Math.max(all ?? 0, worst / 1.5) > L.misFail ? 'fail' : Math.max(all ?? 0, worst / 1.5) > L.misWarn ? 'warn' : 'ok', `Median |Kurs ÷ innerer Wert − 1| ${pct(all ?? 0)} (größter Tagesmedian ${pct(worst)}; Rahmen ≤ ${pct(L.misWarn, 0)})`);
    const med = Math.max(...D.map((d) => d.mmMed ?? 0)), top = Math.max(...D.map((d) => d.mmMax ?? 0));
    werte.mmMedianMax = med; werte.mmEinzelMax = top;
    const sm = med > L.mmMedFail || top > L.mmMaxFail ? 'fail' : med > L.mmMedWarn || top > L.mmMaxWarn ? 'warn' : 'ok';
    add('Market-Maker-Bestand', sm, `Bestand ÷ Aktienzahl: Median höchstens ${pct(med, 2)}, größter Einzelwert ${pct(top, 1)} (Rahmen ${pct(L.mmMedWarn, 0)} / ${pct(L.mmMaxWarn, 0)})`);
  }
  return { werte, befunde: out };
}

/**
 * Lauf starten. opts: days, seed, players, restartEvery (Handelstage), crashEvery, checkEvery ('tick'|'day'),
 * seasonAt (Handelstag für ein Saisonende, 0 = keins), metaWarnMb, log (Funktion), dir, market (false = ohne
 * Marktprüfungen), marketLimits (Grenzen überschreiben, siehe MARKET_LIMITS).
 * Liefert einen Bericht (Zähler, Geldflüsse, Größen, Fehler).
 */
export async function runSoak(opts = {}) {
  // Zufall und Uhr gehören dem Lauf (siehe soakBody) und werden auch bei einem Abbruch zurückgegeben
  const realRandom = Math.random, realNow = Date.now;
  try { return await soakBody(opts); } finally { Math.random = realRandom; Date.now = realNow; setUidSource(null); }
}

async function soakBody(opts) {
  const o = { days: 8, seed: 1, players: 8, news: 'flut', restartEvery: 3, crashEvery: 5, checkEvery: 'tick', seasonAt: 0, metaWarnMb: 4, actionsPerTick: 6, log: () => {}, ...opts };
  soakSettings();
  if (o.settings) Object.assign(settings.game, o.settings);
  Math.random = rng(o.seed * 7919 + 17);
  // Kennungen (uid: Orders, Meldungen, Spieler …) ebenfalls aus dem Startwert
  const idR = rng(o.seed * 104729 + 3);
  setUidSource((n) => Buffer.from(Array.from({ length: n }, () => Math.floor(idR() * 256))));
  const R = rng(o.seed);
  const pick = (arr) => arr[Math.floor(R() * arr.length)];
  const dir = o.dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-soak-g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  // Auch Date.now läuft auf der Uhr des Laufs: Die Drossel des Meta-Stands (persist.js, 5 s), das Wirkungsbudget der Nachrichten,
  // Zeitstempel und Fristen hingen sonst an der Wanduhr – je nach Rechnerlast fiel ein Absturz vor oder nach dem letzten
  // Meta-Stand, und derselbe Startwert lieferte andere Kurse (gemessen: Indexrendite über 20 Tage −42,7 % und −52,7 % bei Startwert 7).
  Date.now = () => clock.t;
  const report = {
    seed: o.seed, days: o.days, counts: {}, events: {}, errors: {}, fails: [], restarts: 0, crashes: 0, meta: [], warnings: [],
    count(k, n = 1) { this.counts[k] = (this.counts[k] ?? 0) + n; },
    fail(msg) { this.fails.push(msg); if (this.fails.length < 20) o.log(`FEHLER ${msg}`); },
  };
  let store = new Store(dir);
  let g = new Game({ store, now: () => clock.t });
  const players = [];
  for (let i = 0; i < o.players; i++) players.push((await g.register({ name: `Pruefer${i}`, password: 'geheim123' })).player);
  const admin = players[0];
  admin.isAdmin = true;
  let L = instrument(g);
  watchStructural(g, report);
  const mk = { days: [], halts: 0, haltsAt: 0, idx0: g.index().value };
  watchMarket(g, mk);
  await g.rivals.ensure();

  // Wochenende im Turbo-Modus: jeder 5. Abend gilt als Wochenendhandel (der Turbo-Kalender kennt keine Wochenenden)
  const weekend = (gg) => {
    const st = gg.clock.state.bind(gg.clock);
    gg.clock.state = (t) => { const x = st(t); if (x.after === 'evening' && (gg.day % 5) === 4) return { ...x, after: 'weekend' }; return x; };
  };
  weekend(g);

  // Clan mit Fonds (Gründer = Spieler 0) und drei Mitglieder
  const club = g.clubs.create(players[0], { name: 'Pruefclan', tag: 'PRF', open: true });
  for (const p of players.slice(1, 4)) g.clubs.join(p, club.id);
  g.clubs.openFund(players[0]);

  const tryDo = (label, fn) => {
    try { const r = fn(); report.count(`ok:${label}`); return r; } catch (e) {
      if (!(e instanceof Error) || /is not|undefined|null|NaN|Cannot|Infinity/.test(e.message)) throw e;
      const key = `${label}: ${String(e.message).replace(/[\d.,]+/g, '#').slice(0, 60)}`;
      report.errors[key] = (report.errors[key] ?? 0) + 1;
      return null;
    }
  };

  const ctx = { g, R, players, admin, opts: o, report, clock, seasonCheck: false };
  const fired = new Set();
  const startDay = g.day;
  let steps = 0, lastDay = g.day;
  const t0 = performance.now();

  const restart = (crash) => {
    const where = `${crash ? 'Absturz' : 'Neustart'} Tag ${g.day}`;
    let before;
    // Absturz zwischen zwei Takten: die Aktionen seit dem letzten Takt hat der nächste Takt gespeichert (flush ohne Meta)
    if (crash) { g.flush(); before = accountsState(g); }
    else { g.flush(true); before = gameState(g); }
    store.close();
    store = new Store(dir);
    g = new Game({ store, now: () => clock.t });
    const after = crash ? accountsState(g) : gameState(g);
    const d = crash ? firstDiff(before, after) : sameState(before, after);
    if (d) report.fail(`${where}: Zustand nach dem Laden weicht ab – ${d}`);
    L.attach(g);
    watchStructural(g, report);
    watchMarket(g, mk);
    weekend(g);
    for (let i = 0; i < players.length; i++) players[i] = g.players.get(players[i].id) ?? players[i];
    ctx.g = g; ctx.admin = g.players.get(admin.id);
    report[crash ? 'crashes' : 'restarts']++;
    checkAll(g, L, `nach ${where}`, EXTRA_CHECKS);
  };

  while (g.day < startDay + o.days) {
    clock.t += 1000;
    g.tick();
    steps++;
    if (o.checkEvery === 'tick') checkAll(g, L, `Schritt ${steps} (Tag ${g.day}, ${g.market.phase})`, EXTRA_CHECKS);
    if (ctx.seasonCheck) { checkSeasonReset(g, `Saisonende Tag ${g.day}`); ctx.seasonCheck = false; }
    checkOpenGap(ctx);

    // Ereignisse (je Tag und Phase einmal)
    const day = g.day - startDay;
    for (const ev of EVENTS) {
      const due = ev.every ? day >= (ev.from ?? 1) && (day - (ev.from ?? 1)) % ev.every === 0 : ev.at?.(ctx) && day === ev.at(ctx);
      if (!due || g.market.phase !== ev.phase) continue;
      const key = `${ev.name}@${g.day}`;
      if (fired.has(key)) continue;
      fired.add(key);
      const txt = tryDo(`ereignis ${ev.name}`, () => ev.run(ctx));
      if (txt) { report.events[ev.name] = (report.events[ev.name] ?? 0) + 1; o.log(`Tag ${g.day} ${ev.name}: ${txt}`); }
      if (ctx.seasonCheck) { checkSeasonReset(g, `Saisonende Tag ${g.day}`); ctx.seasonCheck = false; }
      checkAll(g, L, `nach ${ev.name} (Tag ${g.day})`, EXTRA_CHECKS);
    }

    // zufällige Spieleraktionen
    const after = g.afterHours();
    for (let k = 0; k < o.actionsPerTick; k++) {
      const p = pick(players);
      if (!g.players.has(p.id)) continue;
      const a = R();
      if (after) {
        // Abend-/Wochenendhandel: nur gegen den Market Maker
        if (a < 0.5) {
          const s = pick(listedStocks(g));
          if (s) tryDo(`order ${after}`, () => g.placeOrder(p, { symbol: s.symbol, side: R() < 0.5 ? 'buy' : 'sell', type: 'market', qty: pick([1, 5, 20, 80]), venue: 'evening', account: R() < 0.15 ? 'battle' : 'main' }));
        } else if (a < 0.6) tryDo('order', () => g.placeOrder(p, randomOrder(g, R, clock, p)));   // Orders für die Eröffnungsauktion sammeln
        continue;
      }
      if (a < 0.45) {
        const ord = randomOrder(g, R, clock, p);
        const r = R();
        ord.account = r < 0.12 ? 'battle' : r < 0.2 && p === players[0] ? 'fund' : 'main';
        tryDo('order', () => g.placeOrder(p, ord));
      } else if (a < 0.57) {
        const accs = [p, ...g.allAccounts().filter((x) => x.owner === p.id)];
        const ids = accs.flatMap((acc) => g.ex.ordersOf(acc.id).map((x) => x.id));
        if (ids.length) tryDo('cancel', () => g.cancelOrder(p, pick(ids)));
      } else if (a < 0.65) {
        // Hebelprodukte kaufen/verkaufen
        const owned = Object.entries(p.derivs ?? {});
        if (owned.length && R() < 0.4) { const [id, pos] = pick(owned); tryDo('deriv sell', () => g.placeDeriv(p, { id, side: 'sell', qty: Math.max(1, Math.floor(pos.qty * R())) })); } else {
          const prods = [...g.derivs.products.values()].filter((x) => x.status === 'active');
          if (prods.length) { const pr = pick(prods); tryDo('deriv buy', () => g.placeDeriv(p, { id: pr.id, side: 'buy', qty: pick([10, 50, 200]), ack: true, account: R() < 0.1 ? 'battle' : 'main' })); }
        }
      } else if (a < 0.69) {
        const s = pick(listedStocks(g));
        if (s) {
          if (R() < 0.5) tryDo('alarm', () => g.after.addAlert(p, { symbol: s.symbol, price: r2(s.last * (R() < 0.5 ? 1.05 : 0.95)) }));
          else if (!p.watch?.includes(s.symbol)) { p.watch = [...(p.watch ?? []), s.symbol].slice(-30); g.markDirty(p); }
        }
      } else if (a < 0.73) {
        const x = g.ipo.pending.find((i) => i.status === 'signup');
        if (x) tryDo('zeichnen', () => g.ipo.subscribe(p, x.id, pick([10, 100, 500])));
      } else if (a < 0.76) {
        tryDo('battle', () => g.bat.queueJoin(p, pick(['classic', 'arena', 'longonly', 'picks']), 5, true));
      } else if (a < 0.78) {
        if (g.clubs.clubOf(p.id)?.id === club.id) tryDo('invest', () => g.clubs.invest(p, pick([100, 500, 2500, 20_000])));
      } else if (a < 0.8) {
        // Abstimmungen im Clan-Fonds (clubs.js): beantragen (Mandat, große Order, Misstrauensvotum) und abstimmen
        const open = (g.clubs.get(club.id)?.votes ?? []).filter((v) => v.status === 'open');
        if (open.length && R() < 0.7) tryDo('fondsstimme', () => g.clubs.castVote(p, club.id, pick(open).id, R() < 0.55 ? 'yes' : 'no'));
        else {
          const sym = pick([...g.stocks.keys()]);
          tryDo('fondsantrag', () => g.clubs.proposeVote(p, club.id, pick([{ type: 'mandate', mandate: pick(['frei', 'dividende', 'wachstum', 'defensiv']) }, { type: 'trade', symbol: sym, side: R() < 0.6 ? 'buy' : 'sell', pct: pick([25, 40, 60]) }, { type: 'manager', candidate: g.players.get(pick(club.members)?.id)?.name ?? '-' }])));
        }
      } else if (a < 0.84) {
        if (g.clubs.fundAcc(club)?.units[p.id]) tryDo('redeem', () => g.clubs.redeem(p, club.id, R() < 0.3 ? 'all' : Math.round(R() * 30 * 1e4) / 1e4));
      } else if (a < 0.88) {
        const of = g.corp.offers[0];
        if (of) tryDo('tender', () => g.corp.tender(p, of.target, Math.floor(R() * Math.max(1, p.positions[of.target]?.qty ?? 0))));
      } else if (a < 0.92 && g.agm.open.length) {
        // Hauptversammlungen (agmsocial.js): Vollmacht, Gegenantrag, Stimmpakt mit Kaution, Gegenstimme im Pakt (Kaution verfällt)
        const held = g.agm.open.filter((x) => (p.positions[x.symbol]?.qty ?? 0) > 0);
        const m = pick(held.length ? held : g.agm.open);
        const own = Math.max(0, p.positions[m.symbol]?.qty ?? 0);
        const b = R();
        if (b < 0.2) tryDo('hv vollmacht', () => g.agm.proxy(p, { op: 'grant', id: m.id, to: R() < 0.5 ? { type: 'avw' } : { type: 'player', name: pick(players).name } }));
        else if (b < 0.3) tryDo('hv gegenantrag', () => { const v = g.agm.publicView(m, p); return g.agm.counter(p, { op: 'file', id: m.id, kind: v.cmKinds?.[0]?.k ?? 'entlastung', amount: v.divRange?.hi }); });
        else if (b < 0.6) {
          const x = g.agm.state.pacts.find((y) => y.agm === m.id && y.status === 'offen' && !y.members.some((z) => z.pid === p.id));
          const lead = x && players.find((q) => x.members.some((z) => z.pid === q.id && z.status === 'aktiv'));
          if (x && lead) tryDo('hv pakt', () => { g.agm.pact(lead, { op: 'invite', pact: x.id, name: p.name }); return g.agm.pact(p, { op: 'join', pact: x.id, qty: Math.max(1, Math.floor(own / 2)) }); });
          else tryDo('hv pakt', () => g.agm.pact(p, { op: 'create', id: m.id, item: m.items[0].key, choice: R() < 0.5 ? 'yes' : 'no', qty: Math.max(1, Math.floor(own / 2)) }));
        } else if (b < 0.85) tryDo('hv stimme', () => g.agm.vote(p, m.id, { [pick(m.items).key]: R() < 0.5 ? 'yes' : 'no' }, { ack: R() < 0.5 }));
        else {
          const x = g.agm.state.proxies.find((y) => y.from === p.id && y.status === 'aktiv');
          if (x) tryDo('hv widerruf', () => g.agm.proxy(p, { op: 'revoke', pid: x.id }));
        }
      }
    }
    if (o.checkEvery === 'tick') checkAll(g, L, `nach Aktionen Schritt ${steps}`, EXTRA_CHECKS);

    // Tageswechsel: Prüfung, Größe des Meta-Snapshots, Neustarts
    if (g.day !== lastDay) {
      lastDay = g.day;
      const d = g.day - startDay;
      if (o.checkEvery !== 'tick') checkAll(g, L, `Tag ${g.day}`, EXTRA_CHECKS);
      sampleMarket(g, mk);
      o.onDay?.(g);
      // gemessen wie gespeichert (flush: split – Kerzen stehen in der Tabelle candles, nicht im Meta-Stand; Store: Listen
      // gleichartiger Objekte spaltenweise, metapack.js)
      const size = packedJson(g.metaSnapshot({ split: true })).length;
      const maxPlayer = Math.max(...[...g.players.values()].map((p) => JSON.stringify(p).length));
      report.meta.push({ day: g.day, bytes: size, maxPlayer });
      if (size > o.metaWarnMb * MB) report.warnings.push(`Tag ${g.day}: Meta-Snapshot ${(size / MB).toFixed(2)} MB > ${o.metaWarnMb} MB`);
      o.log(`Tag ${g.day}: ${L.nFills} Buchungen, Meta ${(size / 1024).toFixed(0)} kB, größter Spieler ${(maxPlayer / 1024).toFixed(0)} kB, ${listedStocks(g).length} gelistete Aktien, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
      if (o.restartEvery && d > 0 && d % o.restartEvery === 0) restart(false);
      else if (o.crashEvery && d > 0 && d % o.crashEvery === 0) restart(true);
      await g.rivals.ensure();
    }
  }
  g.flush(true);
  restart(false);
  checkAll(g, L, 'Ende', EXTRA_CHECKS);
  // Größe des Meta-Snapshots nach Teilen (kB) – zeigt, was mit der Zeit wächst
  {
    const snap = g.metaSnapshot({ split: true });
    report.metaParts = Object.fromEntries(Object.entries(snap).map(([k, v]) => [k, Math.round(packedJson(v ?? null).length / 1024)]).sort((x, y) => y[1] - x[1]));
    const dead = Object.entries(snap.stocks).filter(([sym]) => g.stocks.get(sym)?.delisted).map(([sym, v]) => [sym, { ...v, fund: snap.stockFund?.[sym] }]);
    report.metaParts.delistedStocks = Math.round(packedJson(Object.fromEntries(dead)).length / 1024);
  }
  store.close();

  // Wachstum des Meta-Snapshots: zweite Hälfte gegen erste Hälfte
  const m = report.meta;
  if (m.length >= 6) {
    const h = Math.floor(m.length / 2);
    const avg = (a) => a.reduce((x, y) => x + y.bytes, 0) / a.length;
    report.metaGrowthPerDay = (avg(m.slice(h)) - avg(m.slice(0, h))) / h;
  }
  // Marktprüfungen (MARKET_LIMITS): Warnung bzw. Verstoß mit klarer Meldung
  if (o.market !== false) report.market = marketChecks(mk, { daysPerYear: Number(settings.game.daysPerYear) || 32, limits: { ...MARKET_LIMITS, ...(o.news === 'mix' ? { soft: [] } : {}), ...(o.marketLimits ?? {}) } });
  for (const b of report.market?.befunde ?? []) {
    if (b.stufe === 'hinweis') (report.notes ??= []).push(`MARKT ${b.name}: ${b.text}`);
    else if (b.stufe === 'warn') report.warnings.push(`MARKT ${b.name}: ${b.text}`);
    else if (b.stufe === 'fail') report.fail(`MARKT ${b.name} grob außerhalb des Rahmens: ${b.text}`);
  }
  report.steps = steps;
  report.fills = L.nFills;
  report.kinds = L.kinds;
  report.flows = Object.fromEntries(Object.entries(L.flows).map(([k, v]) => [k, r2(v)]));
  report.listed = listedStocks(g).length;
  report.delisted = g.delist.history.length;
  report.delistReasons = g.delist.history.reduce((a, h) => ({ ...a, [h.reason]: (a[h.reason] ?? 0) + 1 }), {});
  report.ipos = g.ipo.state.listed.length;
  report.rivals = g.rivals.all().length;
  report.seconds = (performance.now() - t0) / 1000;
  if (!o.keep) fs.rmSync(dir, { recursive: true, force: true });
  return report;
}
