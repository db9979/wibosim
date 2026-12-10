// Anleger-Turnier in der Firmenwelt der Computerfirmen (Strategie, Aktivisten, Prognosen, Produkttermine), BALANCING.md
// Abschnitt 49. Zeitraffer-Uhr (60 s je Handelstag) mit Echtzeit-Kalender (Quartal 63, Saison 65 Handelstage), Rivalen
// ohne Sprachmodell, Standardwerte des Servers für Firmenzufall, Abspaltung, Fusion und Produkte. Anleger-Bots spielen je
// eine Strategie; Depots werden zu jedem Saisonende zurückgesetzt, gemessen wird die Rendite je Saison. Dazu eine
// Ereignisstudie (Gesamtrendite mit Dividende nach 1/5/10/20 Handelstagen gegen den gleichgewichteten Durchschnitt aller
// Computerfirmen; bis 0.122 nur Kurs).
// Aufruf (im Ordner server): node scripts/npcturnier.mjs --seasons 5 --seeds 8 --jobs 3 --json out.json [--set '{"k":v}']
// Auswertung: node scripts/npcturnier-auswertung.mjs out.json   (Laufzeit: etwa 4 min je Seed und Prozess ohne Last)
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const REPO = process.env.T_REPO ?? path.dirname(path.dirname(SELF));
const imp = (rel) => import(pathToFileURL(path.join(REPO, rel)).href);
// Anzahl Spieler je Strategie
const PLAN = { cash: 1, index: 1, gleich: 1, momentum: 1, random: 3, aktivist: 1, aktivist0: 1, wende: 1, wende_naiv: 1, prognose: 1, prognose_k: 1, produkt: 1, produkt_alle: 1 };
const SERVER_DEFAULTS = { fundIdioSd: 0.15, growthAccrual: true, smallCapImpact: 0.5, cryptoEventScale: 0.5, cryptoHypeCap: 0.12, cryptoHypeVol: 4, cryptoDriftSd: 0.2, creditDefaultScale: 1, splitProb: 0.3, delistInsolvencyProb: 0.15, spinoffEnabled: true, mergerEnabled: true, delistTakeover: true, panicDayDepth: 1, npcProducts: true };

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function runJob(job) {
  Math.random = mulberry32(job.seed * 7919 + 101);
  process.env.TIME_MODE = 'realtime';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcturnier-'));
  const clock = { t: job.t0 };
  Date.now = () => clock.t;
  const { settings } = await imp('src/settings.js');
  settings.news.enabled = false;
  const dayMs = 60_000, season = 65;
  Object.assign(settings.game, SERVER_DEFAULTS, {
    timeMode: 'turbo', dayMs, tickMs: 1000, candleMs: 2000, volAuctionSec: 3, billVoteMin: dayMs / 60_000 / 1.4, seasonDays: season,
    rivalsEnabled: true, rivalsLlm: false, rivalsChat: false, rivalsBattles: false, popLlm: false, ipoEnabled: true,
    legacyAiReview: false, netAiCouncil: false, firmLeagueLaud: false,
  });
  for (const [k, v] of Object.entries(job.overrides ?? {})) settings.game[k] = v;
  const { Store } = await imp('src/store.js');
  const { Game } = await imp('src/game.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  try { return await tour(job, g, clock, settings); } finally {
    try { store.close(); } catch { /* egal */ }
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  }
}

async function tour(job, g, clock, settings) {
  const cfg = settings.game;
  const players = [];
  let k = 0;
  for (const [strat, n] of Object.entries(PLAN)) for (let i = 0; i < n; i++) {
    const p = (await g.register({ name: `T${job.seed}${strat.replace(/_/g, '').slice(0, 9)}${i}${k++}`.slice(0, 20), password: 'geheim123' })).player;
    p.xp = 50_000; p.strat = strat; p.si = i;
    players.push(p);
  }
  const P = (s) => players.filter((p) => p.strat === s);
  const S = (sym) => g.stocks.get(sym);
  const npcSyms = () => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.last > 0 && !s.allDay).map((s) => s.symbol);
  const pos = (p, sym) => p.positions[sym]?.qty ?? 0;
  const eq = (p) => g.equity(p);
  const errors = {};
  const noteErr = (key, e) => { const m = `${key}: ${String(e?.message ?? e).slice(0, 70)}`; errors[m] = (errors[m] ?? 0) + 1; };
  const tradable = (sym) => { const s = S(sym); return s && !s.delisted && g.ex.status(s) === 'continuous'; };
  const order = (p, o) => { try { return g.placeOrder(p, o); } catch (e) { noteErr(p.strat, e); return null; } };
  const buy = (p, sym, eur) => { const s = S(sym); if (!tradable(sym)) return null; const q = Math.floor(Math.min(eur, p.cash * 0.97) / (s.last * 1.01)); return q >= 1 ? order(p, { symbol: sym, side: 'buy', type: 'market', qty: q }) : null; };
  const sell = (p, sym) => { const q = pos(p, sym); if (q > 0 && tradable(sym)) return order(p, { symbol: sym, side: 'sell', type: 'market', qty: q }); return null; };
  const held = (p) => Object.keys(p.positions).filter((sym) => pos(p, sym) > 0);

  // ---- Ereignisse mitschneiden
  const sig = { arUp: [], arDown: [] };   // Analystenreaktionen des Tages
  const counts = { act: 0, actVote: 0, actOk: 0, actFail: 0, raise: 0, cut: 0, arBuy: 0, arSell: 0, prodAnn: 0, prodOk: 0, prodFail: 0, niedergang: 0, wendeOk: 0, entries: {}, wins: {}, trades: {} };
  // Ereignisstudie: Überrendite gegen den Index nach 1, 5, 10, 20 Handelstagen ab der ersten Handelsgelegenheit
  const evs = [], evDone = [];
  const addEv = (type, sym) => { const s = g.stocks.get(sym); if (s && !s.delisted && !evs.some((e) => e.type === type && e.sym === sym && e.day0 === g.day)) evs.push({ type, sym, day0: g.day, px0: null, ix0: null, r: {} }); };
  const phases = {};
  const origAdd = g.addNews.bind(g);
  g.addNews = (n, apply = true) => {
    const r = origAdd(n, apply);
    try {
      const t = String(n?.title ?? '');
      if (n?.symbol && /erfindet sich neu/.test(t)) { phases.erneuerung = (phases.erneuerung ?? 0) + 1; addEv('erneuerung', n.symbol); }
      if (n?.symbol && /verliert an Boden/.test(t)) { phases.niedergang = (phases.niedergang ?? 0) + 1; addEv('niedergang', n.symbol); }
      if (n?.symbol && String(n.id ?? '').startsWith('act-') && !String(n.id).startsWith('act-e-') && !String(n.id).startsWith('act-x-')) addEv('aktivist', n.symbol);
      if (n?.symbol && String(n.id ?? '').startsWith('earn-')) addEv('zahlen', n.symbol);
      if (n?.symbol && String(n.id ?? '').startsWith('guide-u-')) addEv('prog_hoch', n.symbol);
      if (n?.symbol && String(n.id ?? '').startsWith('guide-d-')) addEv('prog_runter', n.symbol);
      if (n?.symbol && String(n.id ?? '').startsWith('act-e-')) addEv(/setzt sich durch/.test(t) ? 'aktivist_erfolg' : 'aktivist_fehl', n.symbol);
      if (n?.analyst && n.fp) {
        const it = g.firmPress?.items?.find((x) => x.id === n.fp);
        const ar = it?.ar;
        if (ar && n.symbol) {
          if (ar.rating === 'Kaufen' && ar.prevRating !== 'Kaufen') { sig.arUp.push(n.symbol); addEv('ar_kaufen', n.symbol); }
          if (ar.rating === 'Verkaufen' && ar.prevRating !== 'Verkaufen') { sig.arDown.push(n.symbol); addEv('ar_verkaufen', n.symbol); }
        }
      }
    } catch (e) { noteErr('ar', e); }
    return r;
  };
  // ---- Saisonende: Depotwert vor dem Zurücksetzen
  const seasons = [];
  const origEnd = g.endSeason.bind(g);
  let st = null;
  const freshState = () => ({ day0: g.day, idxBought: new Set(), entry: new Map(), expo: new Map(), days: 0, momDay: -1, idx0: g.index().value, lastPhase: new Map() });
  g.endSeason = () => {
    const rows = players.map((p) => ({ strat: p.strat, i: p.si, ret: eq(p) / cfg.startCash - 1, expo: (st.expo.get(p.id) ?? 0) / Math.max(1, st.days), trades: counts.trades[p.id] ?? 0 }));
    seasons.push({ n: g.season.n, idx: g.index().value / st.idx0 - 1, rows, days: st.days });
    const out = origEnd();
    st = freshState();
    return out;
  };
  st = freshState();

  // ---- Strategien, einmal je Handelstag zu Beginn des fortlaufenden Handels
  const enter = (p, sym, eur, meta = {}) => {
    const o = buy(p, sym, eur);
    if (o) { st.entry.set(`${p.id}|${sym}`, { day: g.day, px: S(sym).last, ...meta }); counts.trades[p.id] = (counts.trades[p.id] ?? 0) + 1; counts.entries[p.strat] = (counts.entries[p.strat] ?? 0) + 1; }
    return o;
  };
  const exit = (p, sym) => {
    const e = st.entry.get(`${p.id}|${sym}`);
    const o = sell(p, sym);
    if (o) {
      if (e) { const r = S(sym).last / e.px - 1; (counts.wins[p.strat] ??= []).push(Math.round(r * 1e4) / 1e4); }
      st.entry.delete(`${p.id}|${sym}`);
      counts.trades[p.id] = (counts.trades[p.id] ?? 0) + 1;
    }
    return o;
  };
  const SLOT = 0.25, MAXPOS = 4, STOP = -0.2;
  const slot = (p) => Math.min(p.cash * 0.97, eq(p) * SLOT);
  const stopOut = (p) => { for (const sym of held(p)) { const e = st.entry.get(`${p.id}|${sym}`); if (e && S(sym).last / e.px - 1 <= STOP) exit(p, sym); } };
  const closes = [];   // Schlusskurse je Tag (Trendfolger)
  let lastClosesDay = -1;

  // Gesamtrendite: ausgeschüttete Dividenden je Wert aufsummieren (sonst steckt der Ex-Abschlag am Tag nach den Zahlen in der
  // Ereignisstudie, im Mittel −0,7 %; BALANCING.md Abschnitt 54)
  const divCum = {};
  const origEx = g.ex.exDividend.bind(g.ex);
  g.ex.exDividend = (s, amount, label = 'Dividende') => { if (label !== 'Kupon' && s.kind === 'stock') divCum[s.symbol] = (divCum[s.symbol] ?? 0) + amount; return origEx(s, amount, label); };
  const tr = (x) => x.last + (divCum[x.symbol] ?? 0);
  const snapAll = () => Object.fromEntries([...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.firm && !x.delisted && x.last > 0).map((x) => [x.symbol, tr(x)]));
  const evStep = () => {
    const ix = g.index().value;
    for (const e of [...evs]) {
      const s = g.stocks.get(e.sym);
      if (!s || s.delisted) { evs.splice(evs.indexOf(e), 1); continue; }
      if (e.px0 == null) { e.px0 = tr(s); e.ix0 = ix; e.all0 = snapAll(); continue; }
      const d = g.day - e.day0;
      for (const h of [1, 5, 10, 20]) if (d >= h && e.r[h] == null) {
        // gegen den Durchschnitt aller Computerfirmen (gleichgewichtet), nicht gegen den kapitalgewichteten Index
        const rel = Object.entries(e.all0).map(([k, v]) => { const x = g.stocks.get(k); return x && !x.delisted && x.last > 0 ? tr(x) / v : null; }).filter((v) => v != null);
        const ew = rel.length ? rel.reduce((a, v) => a + v, 0) / rel.length : 1;
        e.r[h] = Math.round((tr(s) / e.px0 - ew) * 1e4) / 1e4;
      }
      if (e.r[20] != null) { evDone.push({ type: e.type, r: e.r }); evs.splice(evs.indexOf(e), 1); }
    }
  };
  const act = () => {
    const syms = npcSyms();
    if (syms.length) addEv('zufall', syms[(g.day * 7) % syms.length]);
    for (const x of g.npcProd?.pending ?? []) if (x.day - g.day === 5) addEv(x.p >= 0.7 ? 'produkt_hoch_5t' : 'produkt_5t', x.symbol);
    evStep();
    if (lastClosesDay !== g.day) { lastClosesDay = g.day; closes.push(Object.fromEntries(syms.map((s) => [s, S(s).prevClose ?? S(s).last]))); if (closes.length > 10) closes.shift(); }
    // Index / gleichgewichtet: einmal je Saison kaufen
    for (const p of [...P('index'), ...P('gleich')]) {
      if (st.idxBought.has(p.id)) continue;
      st.idxBought.add(p.id);
      const ws = syms.map((s) => [s, p.strat === 'index' ? S(s).last * (S(s).baseShares ?? S(s).shares) : 1]);
      const tot = ws.reduce((a, [, w]) => a + w, 0), cash = p.cash * 0.96;
      for (const [s, w] of ws) buy(p, s, cash * w / tot);
    }
    // Trendfolger: Top 3 nach 5-Tage-Rendite
    if (closes.length >= 6) {
      const last = closes.at(-1), prev = closes.at(-6);
      const top = syms.filter((s) => last[s] && prev[s]).map((s) => [s, last[s] / prev[s] - 1]).sort((a, b) => b[1] - a[1]).slice(0, 3).filter(([, r]) => r > 0).map(([s]) => s);
      for (const p of P('momentum')) {
        for (const s of held(p)) if (!top.includes(s)) exit(p, s);
        for (const s of top) if (pos(p, s) === 0) enter(p, s, Math.min(p.cash * 0.97, eq(p) * 0.32));
      }
    }
    // Zufall: etwa jeden zweiten Tag eine Änderung
    for (const p of P('random')) {
      if (Math.random() > 0.5) continue;
      const h = held(p);
      if (h.length && (h.length >= 4 || Math.random() < 0.4)) exit(p, h[Math.floor(Math.random() * h.length)]);
      else enter(p, syms[Math.floor(Math.random() * syms.length)], slot(p));
    }
    // (1) Aktivist-Mitläufer: Kampagne aktiv → kaufen, Gegenantrag mit Ja; verkaufen nach Erfolg/Scheitern oder Stopp
    const camps = g.npcAct?.list ?? [];
    for (const p of [...P('aktivist'), ...P('aktivist0')]) {
      stopOut(p);
      for (const s of held(p)) { const c = camps.find((x) => x.sym === s); if (!c || c.status !== 'aktiv') exit(p, s); }
      for (const c of camps) {
        if (c.status !== 'aktiv' || pos(p, c.sym) > 0 || held(p).length >= MAXPOS || st.entry.has(`${p.id}|${c.sym}|x`)) continue;
        if (enter(p, c.sym, slot(p))) { st.entry.set(`${p.id}|${c.sym}|x`, 1); if (p.strat === 'aktivist') counts.act++; }
      }
      if (p.strat !== 'aktivist') continue;
      for (const c of camps) {
        if (c.status !== 'aktiv' || !c.agm || !c.cmKey || pos(p, c.sym) <= 0) continue;
        const m = (g.agm?.open ?? []).find((x) => x.id === c.agm);
        if (!m || m.votes?.[p.id]?.choices?.[c.cmKey]) continue;
        try { g.agm.vote(p, m.id, { [c.cmKey]: 'yes' }); counts.actVote++; } catch (e) { noteErr('vote', e); }
      }
    }
    // (2) Wende-Wetter: Niedergang kaufen, halten bis Erneuerung (oder Phase verlassen) oder Stopp
    //     wende: nur Firmen mit sichtbarem Neuanfang (Umbau beschlossen/abgeschlossen oder neuer Vorstand seit Beginn des
    //     Niedergangs), die am längsten im Niedergang sind; wende_naiv: jede Firma im Niedergang, die frischeste zuerst
    const renewed = (st) => (st.kind === 'umbau' && (st.since ?? 0) >= (st.phaseSince ?? 0)) || (st.umbauDone ?? -1e9) >= (st.phaseSince ?? 0) || (st.ceo?.since ?? -1e9) >= (st.phaseSince ?? 0);
    for (const p of [...P('wende'), ...P('wende_naiv')]) {
      stopOut(p);
      for (const s of held(p)) {
        const ph = S(s)?.strat?.phase;
        if (ph !== 'niedergang') { if (ph === 'erneuerung' && p.strat === 'wende') counts.wendeOk++; exit(p, s); }
      }
      const smart = p.strat === 'wende';
      const cands = syms.filter((s) => S(s).strat?.phase === 'niedergang' && pos(p, s) === 0 && (!smart || renewed(S(s).strat)))
        .sort((a, b) => (smart ? -1 : 1) * ((S(b).strat.phaseSince ?? 0) - (S(a).strat.phaseSince ?? 0)));
      for (const s of cands) { if (held(p).length >= MAXPOS) break; if (enter(p, s, slot(p)) && smart) counts.niedergang++; }
    }
    // (3) Prognose-Händler: Anhebung oder Hochstufung auf „Kaufen“ → kaufen, 10 Handelstage halten; Senkung / „Verkaufen“ → raus
    //     Gegenläufer (prognose_k): kauft nach einer Senkung, hält 15 Handelstage
    const today = syms.filter((s) => S(s).fund?.gd?.day === g.day || S(s).fund?.gd?.day === g.day - 1);
    const raises = today.filter((s) => S(s).fund.gd.st === 'angehoben'), cuts = today.filter((s) => S(s).fund.gd.st === 'gesenkt');
    const arUp = [...new Set(sig.arUp.splice(0))], arDown = [...new Set(sig.arDown.splice(0))];
    for (const p of P('prognose')) {
      stopOut(p);
      for (const s of held(p)) { const e = st.entry.get(`${p.id}|${s}`); if (cuts.includes(s) || arDown.includes(s) || (e && g.day - e.day >= 10)) exit(p, s); }
      for (const s of [...raises, ...arUp]) {
        if (pos(p, s) > 0 || held(p).length >= MAXPOS || st.entry.has(`${p.id}|${s}|d${S(s).fund?.gd?.day}`)) continue;
        if (enter(p, s, slot(p))) { st.entry.set(`${p.id}|${s}|d${S(s).fund?.gd?.day}`, 1); if (raises.includes(s)) counts.raise++; else counts.arBuy++; }
      }
    }
    for (const p of P('prognose_k')) {
      stopOut(p);
      for (const s of held(p)) { const e = st.entry.get(`${p.id}|${s}`); if (e && g.day - e.day >= 15) exit(p, s); }
      for (const s of cuts) {
        if (pos(p, s) > 0 || held(p).length >= MAXPOS || st.entry.has(`${p.id}|${s}|d${S(s).fund?.gd?.day}`)) continue;
        if (enter(p, s, slot(p))) { st.entry.set(`${p.id}|${s}|d${S(s).fund?.gd?.day}`, 1); counts.cut++; }
      }
    }
    // (4) Produkt-Termin-Spieler: bis 5 Handelstage vor einem angekündigten Termin mit Chance ≥ 70 % kaufen, am Tag nach
    //     der Entscheidung verkaufen. produkt_alle: jeden Termin, ab Ankündigung
    const pend = g.npcProd?.pending ?? [];
    for (const p of [...P('produkt'), ...P('produkt_alle')]) {
      stopOut(p);
      for (const s of held(p)) if (!pend.some((x) => x.symbol === s)) exit(p, s);
      for (const x of pend) {
        const left = x.day - g.day;
        const ok = p.strat === 'produkt' ? x.p >= 0.7 && left >= 1 && left <= 5 : left >= 1;
        if (!ok || pos(p, x.symbol) > 0 || held(p).length >= MAXPOS || st.entry.has(`${p.id}|${x.id}`)) continue;
        if (enter(p, x.symbol, slot(p))) { st.entry.set(`${p.id}|${x.id}`, 1); if (p.strat === 'produkt') counts.prodAnn++; }
      }
    }
  };

  // ---- Takt
  const target = g.season.n + job.seasons;
  let lastDay = g.day, days = 0, ticks = 0, acted = false;
  while (g.season.n < target) {
    clock.t += cfg.tickMs;
    g.tick();
    g.ex.pendingTrades.length = 0;
    g.drainChanged();
    ticks++;
    if (ticks % 200 === 0) await new Promise((res) => setImmediate(res));
    if (g.day !== lastDay) {
      lastDay = g.day; days++; st.days++;
      for (const p of players) { const e = eq(p); st.expo.set(p.id, (st.expo.get(p.id) ?? 0) + (e > 0 ? 1 - p.cash / e : 0)); }
    }
    if (days > job.seasons * 80 + 40) { noteErr('timeout', new Error(`Saison ${g.season.n}`)); break; }
    if (g.market.phase === 'continuous') {
      if (!acted && g.phaseInfo && clock.t - g.phaseInfo.openAt >= 3000) { acted = true; try { act(); } catch (e) { noteErr('act', e); } }
    } else acted = false;
  }
  const npc = { act: g.npcAct?.counts ?? null, guide: g.npcGuide?.stats ?? null, prod: g.npcProd?.state?.stats ?? null, strat: g.npcStrat?.counts ?? null };
  return { seed: job.seed, days, ticks, seasons, counts: { ...counts, trades: undefined }, npc, errors, events: evDone, phases };
}

function runPool(jobs, n) {
  return new Promise((resolve) => {
    const results = [];
    let next = 0, running = 0;
    const launch = () => {
      if (next >= jobs.length && running === 0) return resolve(results);
      while (running < n && next < jobs.length) {
        const job = jobs[next++];
        running++;
        const t0 = Date.now();
        const child = fork(SELF, [], { env: { ...process.env, T_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        let got = false;
        child.on('message', (m) => { got = true; results.push(m); console.log(`  Seed ${m.seed} fertig: ${m.days} Handelstage, ${m.seasons.length} Saisons, ${((Date.now() - t0) / 1000).toFixed(0)} s`); });
        child.on('exit', (code) => { if (!got) console.error(`  Seed ${job.seed} fehlgeschlagen (Code ${code})`); running--; launch(); });
      }
    };
    launch();
  });
}

if (process.env.T_JOB) {
  const job = JSON.parse(process.env.T_JOB);
  const res = await runJob(job);
  process.send(res, () => process.exit(0));
} else {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const A = { seasons: Number(get('--seasons', 5)), seeds: Number(get('--seeds', 8)), seed0: Number(get('--seed0', 1)), jobs: Number(get('--jobs', 4)), json: get('--json', null), overrides: JSON.parse(get('--set', '{}')) };
  const MON = Date.UTC(2027, 0, 4, 6, 0);
  const jobs = Array.from({ length: A.seeds }, (_, i) => ({ seed: A.seed0 + i, t0: MON, seasons: A.seasons, overrides: A.overrides }));
  const t0 = Date.now();
  console.log(`Anleger-Turnier: ${jobs.length} Seeds × ${A.seasons} Saisons (${Object.keys(PLAN).join(', ')}) auf ${A.jobs} Prozessen …`);
  const raw = await runPool(jobs, A.jobs);
  console.log(`Gesamtdauer ${((Date.now() - t0) / 60000).toFixed(1)} min`);
  if (A.json) fs.writeFileSync(A.json, JSON.stringify({ A, raw }, null, 1));
}
