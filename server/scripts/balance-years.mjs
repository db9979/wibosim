// Langfrist-Balancing über mehrere Spieljahre: spielt die Wirtschaft des Echtzeit-Kalenders (Spieljahr 252 Handelstage,
// Quartal 63, Zentralbank alle 30 Tage; seit 0.88 der einzige Spielmodus) mit Zeitraffer-Uhr (ein Handelstag = 60 s, wie `balance.mjs --only fast`) und allen
// Konzernereignissen mit den Standardwerten des Servers (Börsengänge, Insolvenz/Rückzug, Squeeze-out, Split und
// Zusammenlegung, Abspaltung, Fusion, Übernahmen, Kapitalmaßnahmen, Ratings) und mit Rivalen (ohne Sprachmodell).
//
// Ausgewertet je Spieljahr: WIBO-10 und Einzelaktien (Rendite inkl. Dividenden, Volatilität, Ausreißer,
// Pennystocks, Kurse über der Split-Schwelle), Häufigkeit der Konzernereignisse, Zahl gelisteter Aktien, Makro,
// Rivalen je Saison gegenüber dem Index, Spannen/Umsatz der Market Maker und typische Spielerstrategien
// (rechnerisch auf Tagesschluss- und Eröffnungskursen mit gemessener halber Spanne und Gebühren als Kosten).
//
// Aufruf (im Ordner server):
//   node scripts/balance-years.mjs                        3 Spieljahre × 4 Seeds (~3 min auf 4 Kernen)
//   node scripts/balance-years.mjs --years 2 --seeds 6 --jobs 4 --json out.json
//   node scripts/balance-years.mjs --set '{"splitProb":0.1}'   Spieleinstellungen überschreiben
//   node scripts/balance-years.mjs --mode hybrid --years 1 --seeds 8   Voreinstellungen eines internen Kalenders (hybrid | turbo;
//     Standard realtime) – nur noch für Vergleiche mit älteren Messreihen: Spieljahr, Quartal, Zentralbank, Rückkehr zum inneren Wert, Market Impact, Meldungsdichte und Saisonlänge
//     (Turbo 20, Echtzeit 65 Handelstage); die Uhr bleibt im Zeitraffer (Handelstag = 60 s, `--day-ms`).
// Ergebnisse: docs/BALANCING.md, Abschnitte 14, 15, 18 und 22.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
// Saisonlänge in Handelstagen je Zeitmodus (Hybrid: 28 Kalendertage, Echtzeit: 91 Kalendertage, Turbo: Einstellung 20)
const SEASON_LEN = { hybrid: 20, realtime: 65, turbo: 20 };

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const quant = (a, q) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
const f = (x, d = 1) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const pct = (x, d = 1) => (Number.isFinite(x) ? `${x >= 0 ? '+' : ''}${f(x * 100, d)} %` : '–');

// ====================================================================== Kindprozess: ein Lauf
async function runJob(job) {
  Math.random = mulberry32(job.seed * 7919 + 17);
  const mode = job.mode ?? 'realtime';
  process.env.TIME_MODE = mode;
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-baly-'));
  const clock = { t: job.t0 };
  Date.now = () => clock.t;
  const { settings } = await import('../src/settings.js');
  settings.news.enabled = false;
  const dayMs = job.dayMs ?? 60_000;
  const presetNewsMin = settings.news.simulatedEveryMin;
  // Kalendertage je Handelstag im Modus: Hybrid/Echtzeit laufen rund um die Uhr (≈ 1,4 Kalendertage je Handelstag),
  // der Turbo-Server hat 15-min-Handelstage (Voreinstellung dayMs); Abstimmungen und Ticker-Meldungen werden umgerechnet.
  const turbo = mode === 'turbo';
  const presetDayMin = turbo ? 15 : 24 * 60 * 1.4;
  Object.assign(settings.game, {
    timeMode: 'turbo', dayMs, tickMs: 1000, candleMs: 2000, volAuctionSec: 3,
    billVoteMin: turbo ? (5 / 15) * (dayMs / 60_000) : dayMs / 60_000 / 1.4, seasonDays: SEASON_LEN[mode],   // Turbo: Handelstage
    turboEvening: turbo ? 0.15 : 0,
    // Standardwerte des laufenden Servers (NODE_ENV=test schaltet sie sonst ab)
    npcProducts: true,   // Produkte & Forschung (npcproducts.js); echte Meldungen gibt es hier nicht
    spinoffEnabled: true, mergerEnabled: true, delistTakeover: true, delistInsolvencyProb: 0.15, splitProb: 0.3, creditDefaultScale: 1, fundIdioSd: 0.15, growthAccrual: true, smallCapImpact: 0.5, cryptoEventScale: 0.5, cryptoHypeCap: 0.12, cryptoHypeVol: 4, cryptoDriftSd: 0.2, cryptoImpactScale: 0.45, cryptoSpreadScale: 0.5, panicDayDepth: 1,
    rivalsLlm: false, rivalsChat: false, popLlm: false,
  });
  settings.news.simulatedEveryMin = presetNewsMin > 0 ? (dayMs / 60_000) / (presetDayMin / presetNewsMin) : 0;
  for (const [k, v] of Object.entries(job.overrides ?? {})) settings.game[k] = v;
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const { simulatedNews } = await import('../src/news.js');
  const { INDEX_SYMBOLS } = await import('../src/world.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  try { return await yearsJob(job, g, clock, { simulatedNews, settings, INDEX_SYMBOLS }); } finally {
    try { store.close(); } catch { /* egal */ }
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  }
}

async function yearsJob(job, g, clock, { simulatedNews, settings, INDEX_SYMBOLS }) {
  const cfg = settings.game;
  const dpy = cfg.daysPerYear;
  const totalDays = Math.round(job.years * dpy);
  const ev = [];                                       // { day, kind, sub }
  const note = (kind, sub = '') => ev.push({ day: g.day, kind, sub });
  // ---- Ereignisse mitschneiden (Methoden umwickeln)
  const wrap = (obj, name, fn) => { const o = obj[name].bind(obj); obj[name] = (...a) => { const r = o(...a); try { fn(r, ...a); } catch { /* nur Messung */ } return r; }; };
  wrap(g.delist, 'delist', (r, s, o = {}) => note('delist', o.reason ?? 'admin'));
  wrap(g.ipo, 'listStock', () => note('ipo'));
  wrap(g.splits, 'apply', (r, s, o = {}) => note((o.num / (o.den ?? 1)) < 1 ? 'reverse' : 'split', `${s.symbol}@${f(s.last * (o.num / (o.den ?? 1)), 0)}`));
  wrap(g.spinoff, 'execute', () => note('spinoff'));
  wrap(g.merger, 'complete', () => note('merger'));
  const origAdd = g.addNews.bind(g);
  g.addNews = (n, apply = true) => {
    const id = String(n.id ?? ''), t = n.title ?? '';
    if (id.startsWith('earn-') && n.symbol) note('earn', n.symbol);
    else if (id.startsWith('warn-') && n.symbol) note('warn', n.symbol);
    else if (id.startsWith('crate-')) note(t.includes(' hebt ') ? 'ratingUp' : 'ratingDown');
    else if (id.startsWith('default-')) note('default');
    else if (id.startsWith('strat-')) note('npcStrat');      // NPC-Strategiewechsel (npcstrat.js)
    else if (id.startsWith('ceo-')) note('npcCeo');          // Vorstandswechsel
    else if (id.startsWith('phase-')) note('npcPhase');      // Wechsel im Lebenszyklus
    else if (id.startsWith('kasse-')) note('npcKasse');      // Kassensturz
    else if (id.startsWith('peer-')) note('npcPeer');        // Branchenwettbewerb (npcguide.js)
    else if (id.startsWith('guide-u-')) note('guideUp');     // Jahresprognose angehoben
    else if (id.startsWith('guide-d-')) note('guideDown');   // Jahresprognose gesenkt
    else if (id.startsWith('invday-')) note('invDay');       // Investorentag
    else if (id.startsWith('merger-') && !/^merger-[vfd]-/.test(id)) note('mergerAnn');
    else if (id.startsWith('merger-f-')) note('mergerFail');
    else if (id.startsWith('npcp-')) note(id.endsWith('-r') ? 'prodResult' : /-(win|loss|recall|hit)$/.test(id) ? 'prodSurprise' : 'prodAnn');
    else if (id.startsWith('corp-')) {
      if (t.includes('Kapitalerhöhung')) note('capInc');
      else if (t.includes('Aktienrückkauf')) note('buyback');
      else if (t.startsWith('Übernahmeangebot')) { note('offer'); if (t.includes('feindliches Angebot')) note('offerHostile'); }
      else if (t.startsWith('Übernahme vollzogen')) note('takeoverDone');
      else if (t.startsWith('Übernahme gescheitert')) note('takeoverFail');
      else if (t.startsWith('Gegenangebot:')) note('bidWar');               // Bieterkampf (corporate.js, Abschnitt 50)
      else if (t.startsWith('Bieterkampf um')) note('bidRaise');
      else if (t.startsWith('Bieterkampf entschieden')) note('bidWarDone');
    }
    return origAdd(n, apply);
  };

  // ---- Tagesreihen
  const days = [];          // je Handelstag: { day, idx, nListed, penny, over400, rate, infl, u, gdp, px:{sym:[open, close, prevClose]} }
  const spreads = { w10: [], mid: [], small: [] };
  const volEur = { w10: [], mid: [], small: [] };
  const seg = (s) => (INDEX_SYMBOLS.has(s.symbol) ? 'w10' : g.indices?.st?.seg?.[s.symbol] === 'mid' ? 'mid' : 'small');
  const opens = {};
  let idxOpen = null, idxLow = Infinity;
  const rivalSeason = [];   // { season, rival, ret, idxRet }
  let seasonStart = null;
  const seasonSnap = () => ({ n: g.season.n, idx: g.index().value, eq: Object.fromEntries([...g.players.values()].filter((p) => p.rival?.active).map((p) => [p.id, g.equity(p)])) });
  let lastDay = g.day, lastSim = clock.t, ticks = 0;
  const simEvery = settings.news.simulatedEveryMin * 60_000;
  const listedStocks = () => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted);
  while (days.length < totalDays) {
    clock.t += cfg.tickMs;
    if (simEvery > 0 && clock.t - lastSim >= simEvery) { lastSim = clock.t; g.addNews(simulatedNews()); }
    // Rivalen: Saisonende vor dem Zurücksetzen festhalten
    const nBefore = g.season.n;
    if (seasonStart && clock.t >= g.season.endsAt - 1000 && !seasonStart.done) {
      const idx = g.index().value;
      for (const p of g.players.values()) if (p.rival?.active && seasonStart.eq[p.id]) rivalSeason.push({ season: nBefore, rival: p.rival.char, ret: g.equity(p) / seasonStart.eq[p.id] - 1, idxRet: idx / seasonStart.idx - 1 });
      seasonStart.done = true;
    }
    g.tick();
    g.ex.pendingTrades.length = 0;
    g.drainChanged();
    ticks++;
    if (ticks % 200 === 0) await new Promise((res) => setImmediate(res));   // Rivalen legen Konten asynchron an
    if (g.season.n !== nBefore || (!seasonStart && g.market.phase === 'continuous')) seasonStart = seasonSnap();
    if (g.market.phase === 'continuous') {
      if (idxOpen === null) { idxOpen = g.index().value; for (const s of listedStocks()) opens[s.symbol] = s.last * (s.splitF ?? 1); }
      idxLow = Math.min(idxLow, g.index().value);
      if (ticks % 5 === 0) for (const s of listedStocks()) {
        const b = s.book.bestBid(), a = s.book.bestAsk();
        if (b && a) spreads[seg(s)].push((a - b) / ((a + b) / 2));
      }
    }
    if (g.day !== lastDay) {
      // neuer Handelstag: prevClose = Schluss von gestern (dividenden- und splitbereinigt). Eröffnung und Schluss werden mit
      // dem kumulierten Splitfaktor (s.splitF) auf die Startaktien umgerechnet – sonst erschiene eine Zusammenlegung 1:10
      // als Kurssprung um +900 % (Strategien, Tagesbewegung)
      lastDay = g.day;
      if (idxOpen === null) continue;
      const m = g.macro;
      const px = {};
      for (const s of g.stocks.values()) {
        if (s.kind !== 'stock') continue;
        if (s.delisted && s.delisted.day < g.day - 1) continue;
        px[s.symbol] = { o: opens[s.symbol] ?? null, c: (s.delisted ? s.delisted.price : s.prevClose) * (s.splitF ?? 1), seg: seg(s), vol: s.vol, del: s.delisted ? s.delisted.reason : null, w10: INDEX_SYMBOLS.has(s.symbol), mc: s.prevClose * s.shares };
      }
      const L = listedStocks();
      for (const s of L) volEur[seg(s)].push((s.turnoverAvg ?? 0));
      days.push({
        day: g.day - 1, idx: g.index().value, idxOpen, idxLow, nListed: L.length,
        notch: mean(L.map((s) => s.fund?.cr?.n).filter((n) => Number.isFinite(n) && n < 21)), hy: L.filter((s) => (s.fund?.cr?.n ?? 0) >= 10).length, bLow: L.filter((s) => (s.fund?.cr?.n ?? 0) >= 13).length,
        penny: L.filter((s) => s.prevClose < 5).length, sub1: L.filter((s) => s.prevClose < 1).length, over400: L.filter((s) => s.prevClose > cfg.splitThreshold).length,
        rate: m.rate, infl: m.inflation, u: m.unemployment, gdp: m.gdp, px,
        npc: L.reduce((o, s) => { if (s.strat?.phase) { o.ph[s.strat.phase] = (o.ph[s.strat.phase] ?? 0) + 1; o.k[s.strat.kind] = (o.k[s.strat.kind] ?? 0) + 1; } return o; }, { ph: {}, k: {} }),
      });
      idxOpen = null; idxLow = Infinity;
      for (const k of Object.keys(opens)) delete opens[k];
    }
  }
  return {
    seed: job.seed, years: job.years, dpy, ticks, days, ev, rivalSeason, mode: job.mode ?? 'realtime', seasonLen: SEASON_LEN[job.mode ?? 'realtime'],
    spreads: Object.fromEntries(Object.entries(spreads).map(([k, a]) => [k, { med: quant(a, 0.5), p90: quant(a, 0.9) }])),
    volEur: Object.fromEntries(Object.entries(volEur).map(([k, a]) => [k, quant(a, 0.5)])),
    cost: { fee: cfg.feeRate, fixed: cfg.fixedFee, borrow: cfg.borrowBase },
  };
}

// ====================================================================== Auswertung
function analyse(r) {
  const D = r.days, dpy = r.dpy;
  const years = [];
  for (let y = 0; y * dpy < D.length; y++) years.push(D.slice(y * dpy, (y + 1) * dpy));
  // Tagesrenditen je Aktie: Schluss / Vortagesschluss (prevClose ist um Dividende und Split bereinigt)
  const stockYears = [];      // { sym, y, ret, vol, seg }
  const dailyAbs = [];
  const prevC = {};
  const series = {};          // sym -> [{d, r, o, c}]
  for (const d of D) {
    for (const [sym, p] of Object.entries(d.px)) {
      (series[sym] ??= []).push({ day: d.day, c: p.c, o: p.o, seg: p.seg, del: p.del });
    }
  }
  // Renditen aus aufeinanderfolgenden Tagen: c_t / prevClose_t, prevClose_t steht im nächsten Eintrag nicht direkt –
  // wir nutzen deshalb c_t / c_{t-1} und korrigieren Splits über das Verhältnis zum Eröffnungskurs nicht; Split-Tage
  // erkennen wir an den Ereignissen und lassen sie aus.
  const splitDays = new Set(r.ev.filter((e) => e.kind === 'split' || e.kind === 'reverse').map((e) => `${e.sub.split('@')[0]}:${e.day}`));
  const rets = {};
  for (const [sym, arr] of Object.entries(series)) {
    rets[sym] = [];
    for (let i = 1; i < arr.length; i++) {
      if (splitDays.has(`${sym}:${arr[i].day}`) || splitDays.has(`${sym}:${arr[i].day + 1}`) || splitDays.has(`${sym}:${arr[i].day - 1}`)) continue;
      if (!(arr[i - 1].c > 0)) continue;
      const lr = Math.log(Math.max(1e-4, arr[i].c) / arr[i - 1].c);
      rets[sym].push({ day: arr[i].day, lr, seg: arr[i].seg });
      dailyAbs.push(Math.abs(lr));
    }
  }
  years.forEach((Y, yi) => {
    const d0 = Y[0].day, d1 = Y.at(-1).day;
    for (const [sym, a] of Object.entries(rets)) {
      const part = a.filter((x) => x.day > d0 && x.day <= d1);
      if (part.length < Y.length * 0.8) continue;   // nur Aktien, die (fast) das ganze Jahr gelistet waren
      const lr = part.reduce((s, x) => s + x.lr, 0);
      stockYears.push({ sym, y: yi, ret: Math.exp(lr) - 1, vol: sd(part.map((x) => x.lr)) * Math.sqrt(dpy), seg: part[0].seg });
    }
  });
  const idxYears = years.map((Y, yi) => {
    const prev = yi === 0 ? Y[0].idx : years[yi - 1].at(-1).idx;
    const lrs = Y.map((d, i) => Math.log(d.idx / (i === 0 ? prev : Y[i - 1].idx))).slice(yi === 0 ? 1 : 0);
    return { ret: Y.at(-1).idx / prev - 1, vol: sd(lrs) * Math.sqrt(dpy), dailySd: sd(lrs) };
  });
  const evYear = (kind, sub) => years.map((Y) => r.ev.filter((e) => e.kind === kind && (!sub || e.sub === sub) && e.day >= Y[0].day && e.day <= Y.at(-1).day + 1).length);
  // ---- Strategien (je Saison à 20 Handelstage, Kosten: halbe Spanne + Gebühr je Seite)
  const costSide = (sg) => (r.spreads[sg]?.med ?? 0.002) / 2 + r.cost.fee;
  const SL = r.seasonLen ?? 20;
  const seasons = [];
  for (let i = 0; i + SL <= D.length; i += SL) seasons.push(D.slice(i, i + SL + (i + SL < D.length ? 1 : 0)));
  const strat = { buyhold: [], momentum: [], daytrade: [], dayMomentum: [], short: [], turboL5: [], turboS5: [], lev5daily: [] };
  const c10 = costSide('w10');
  for (const S of seasons) {
    const i0 = S[0].idx, i1 = S.at(-1).idx;
    strat.buyhold.push(i1 / i0 * (1 - c10) ** 2 - 1);
    strat.short.push((1 - (i1 / i0 - 1)) * (1 - c10) ** 2 - 1 - r.cost.borrow * SL / 252);
    // Turbo 5x: Knock-out bei −20 % (Tagestief), Finanzierung Leitzins + 2 % p. a. auf den Basiswert
    const fin = (S[0].rate / 100 + 0.02) * SL / dpy;
    const ko = S.slice(1).some((d) => d.idxLow <= i0 * 0.8);
    strat.turboL5.push(ko ? -1 : Math.max(-1, 5 * (i1 / i0 - 1) - 5 * fin - 0.01));
    const koS = S.slice(1).some((d) => d.idx >= i0 * 1.2);
    strat.turboS5.push(koS ? -1 : Math.max(-1, -5 * (i1 / i0 - 1) - 5 * fin * 0.5 - 0.01));
    // Hebel 5x täglich neu (Faktor): Tagesrendite × 5, Kosten je Tag 2 × 0,5 % Spanne des Scheins
    let v = 1; for (let k = 1; k < S.length; k++) v *= Math.max(0, 1 + 5 * (S[k].idx / S[k - 1].idx - 1) - 0.002);
    strat.lev5daily.push(v - 1);
    // Trendfolger: täglich Top 3 nach 5-Tage-Rendite (alle gelisteten Aktien), Wechsel kostet je Seite
    let m = 1, held = [];
    for (let k = 5; k < S.length; k++) {
      const prev = S[k - 1], back = S[k - 5];
      const cand = Object.keys(prev.px).filter((s) => back.px[s]?.c > 0 && prev.px[s]?.c > 0 && S[k].px[s]?.c > 0 && !prev.px[s].del);
      // Rendite heute für die gehaltenen Titel
      if (held.length) m *= mean(held.map((s) => (S[k].px[s]?.c ?? 0) / prev.px[s].c));
      const top = cand.sort((a, b) => prev.px[b].c / back.px[b].c - prev.px[a].c / back.px[a].c).slice(0, 3);
      const changed = top.filter((s) => !held.includes(s)).length;
      m *= 1 - (2 * changed / 3) * mean(top.map((s) => costSide(prev.px[s].seg)));
      held = top;
    }
    strat.momentum.push(m - 1);
    // Daytrading: Eröffnung kaufen, Schluss verkaufen (Indexwerte, zufällige Richtung = reines Kostenrisiko);
    // „Tagesmomentum“: Werte mit dem höchsten Eröffnungssprung kaufen
    let dt = 1, dm = 1;
    for (let k = 1; k < S.length; k++) {
      const today = S[k], prev = S[k - 1];
      const syms = Object.keys(today.px).filter((s) => today.px[s].w10 && today.px[s].o > 0 && today.px[s].c > 0);
      if (!syms.length) continue;
      dt *= mean(syms.map((s) => today.px[s].c / today.px[s].o)) * (1 - 2 * c10);
      const gap = Object.keys(today.px).filter((s) => today.px[s].o > 0 && prev.px[s]?.c > 0 && today.px[s].c > 0 && !today.px[s].del)
        .sort((a, b) => today.px[b].o / prev.px[b].c - today.px[a].o / prev.px[a].c).slice(0, 3);
      if (gap.length) dm *= mean(gap.map((s) => today.px[s].c / today.px[s].o)) * (1 - 2 * mean(gap.map((s) => costSide(today.px[s].seg))));
    }
    strat.daytrade.push(dt - 1);
    strat.dayMomentum.push(dm - 1);
  }
  // Index je Saison (SL Handelstage ab dem ersten Schluss), größter Indextag
  const idxSeasons = seasons.map((S) => S.at(-1).idx / S[0].idx - 1);
  // Tagessprünge je Aktie (Schluss zu Schluss, dividenden- und splitbereinigt): Anteil der Eröffnungslücke, Zahlentage,
  // größter Sprung je Aktie und Saison; Größenklasse nach Börsenwert am Vortag (Drittel aller gelisteten Aktien)
  const earnDay = new Set(r.ev.filter((e) => e.kind === 'earn' || e.kind === 'warn').map((e) => `${e.sub}:${e.day}`));
  const jumps = [];             // { sym, day, r, gap, terc, seg, earn }
  for (let k = 1; k < D.length; k++) {
    const prev = D[k - 1], cur = D[k];
    const mcs = Object.values(prev.px).filter((p) => !p.del && p.mc > 0).map((p) => p.mc).sort((a, b) => a - b);
    const t1 = quant(mcs, 1 / 3), t2 = quant(mcs, 2 / 3);
    for (const [sym, p] of Object.entries(cur.px)) {
      const q = prev.px[sym];
      if (!q || p.del || q.del || !(q.c > 0) || !(p.c > 0)) continue;
      if (splitDays.has(`${sym}:${cur.day}`) || splitDays.has(`${sym}:${cur.day + 1}`) || splitDays.has(`${sym}:${cur.day - 1}`)) continue;
      const ret = p.c / q.c - 1;
      const gap = p.o > 0 ? p.o / q.c - 1 : 0;
      jumps.push({ sym, day: cur.day, r: ret, gap, seg: p.seg, terc: q.mc <= t1 ? 0 : q.mc <= t2 ? 1 : 2, earn: earnDay.has(`${sym}:${cur.day}`) || earnDay.has(`${sym}:${cur.day + 1}`) });
    }
  }
  const maxPerSeason = [];      // { terc, max }
  for (let i = 0; i < seasons.length; i++) {
    const d0 = seasons[i][0].day, d1 = seasons[i].at(-1).day;
    const by = {};
    for (const j of jumps) if (j.day > d0 && j.day <= d1) { const b = (by[j.sym] ??= { terc: j.terc, max: 0 }); b.max = Math.max(b.max, Math.abs(j.r)); }
    for (const b of Object.values(by)) maxPerSeason.push(b);
  }
  // Ausreißer: Aktien, die im Lauf unter 1 € oder über 1.000 € (unbereinigt) kommen; Pfad min/max bereinigt
  const extremes = [];
  for (const [sym, a] of Object.entries(rets)) {
    let c = 0, mn = 0, mx = 0; for (const x of a) { c += x.lr; mn = Math.min(mn, c); mx = Math.max(mx, c); }
    extremes.push({ sym, total: Math.exp(c) - 1, min: Math.exp(mn), max: Math.exp(mx), days: a.length });
  }
  return {
    seed: r.seed, mode: r.mode, seasonLen: SL, years: years.length, idxYears, idxSeasons, stockYears, strat, extremes,
    jumpStats: jumpStats(jumps, D.length), maxPerSeason,
    ev: Object.fromEntries(['ipo', 'split', 'reverse', 'spinoff', 'merger', 'mergerAnn', 'mergerFail', 'offer', 'offerHostile', 'takeoverDone', 'takeoverFail', 'bidWar', 'bidRaise', 'bidWarDone', 'prodAnn', 'prodResult', 'prodSurprise', 'capInc', 'buyback', 'ratingUp', 'ratingDown', 'default', 'npcStrat', 'npcCeo', 'npcPhase', 'npcKasse', 'npcPeer', 'guideUp', 'guideDown', 'invDay'].map((k) => [k, evYear(k)])),
    npc: years.map((Y) => Y.at(-1).npc ?? null),
    delist: Object.fromEntries(['insolvency', 'takeover', 'merger', 'admin'].map((k) => [k, evYear('delist', k)])),
    listed: years.map((Y) => ({ start: Y[0].nListed, end: Y.at(-1).nListed, min: Math.min(...Y.map((d) => d.nListed)), max: Math.max(...Y.map((d) => d.nListed)), penny: mean(Y.map((d) => d.penny)), notch: Y.at(-1).notch, hy: Y.at(-1).hy, bLow: Y.at(-1).bLow, notch0: D[0].notch, sub1: mean(Y.map((d) => d.sub1)), over400: mean(Y.map((d) => d.over400)) })),
    macro: years.map((Y) => ({ rate: [Math.min(...Y.map((d) => d.rate)), Math.max(...Y.map((d) => d.rate))], infl: [Math.min(...Y.map((d) => d.infl)), Math.max(...Y.map((d) => d.infl))], u: [Math.min(...Y.map((d) => d.u)), Math.max(...Y.map((d) => d.u))], gdp: [Math.min(...Y.map((d) => d.gdp)), Math.max(...Y.map((d) => d.gdp))] })),
    rivals: r.rivalSeason, spreads: r.spreads, volEur: r.volEur, splitsAt: r.ev.filter((e) => e.kind === 'split' || e.kind === 'reverse').map((e) => `${e.kind === 'split' ? 'S' : 'Z'} ${e.sub}`),
    dailyAbsP99: quant(dailyAbs, 0.99), dailyAbsMax: Math.max(...dailyAbs),
  };
}

/** Tagessprünge zusammenfassen: Zahl über 12 / 15 % je 100 Aktientage, Anteil mit Eröffnungslücke und Zahlen, je Größendrittel */
function jumpStats(jumps, nDays) {
  const out = {};
  for (const [k, sel] of [['alle', () => true], ['klein', (j) => j.terc === 0], ['mittel', (j) => j.terc === 1], ['groß', (j) => j.terc === 2]]) {
    const a = jumps.filter(sel);
    const big = a.filter((j) => Math.abs(j.r) > 0.12);
    out[k] = {
      n: a.length, nDays, over12: big.length, over15: a.filter((j) => Math.abs(j.r) > 0.15).length,
      gapShare: big.length ? big.filter((j) => Math.abs(j.gap) >= 0.5 * Math.abs(j.r)).length / big.length : NaN,
      earnShare: big.length ? big.filter((j) => j.earn).length / big.length : NaN,
      absMean: mean(a.map((j) => Math.abs(j.r))), p99: quant(a.map((j) => Math.abs(j.r)), 0.99),
      earnAbs: mean(a.filter((j) => j.earn).map((j) => Math.abs(j.r))), earnGapAbs: mean(a.filter((j) => j.earn).map((j) => Math.abs(j.gap))),
      max: a.length ? Math.max(...a.map((j) => Math.abs(j.r))) : NaN,
    };
  }
  return out;
}

function report(all, A) {
  const Y = all.reduce((a, r) => a + r.years, 0);
  console.log(`\n=== ${all.length} Läufe, ${Y} Spieljahre (je ${A.years} Jahre) ===\n`);
  const iy = all.flatMap((r) => r.idxYears);
  console.log(`WIBO-10 Jahresrendite Ø ${pct(mean(iy.map((x) => x.ret)))}  Median ${pct(quant(iy.map((x) => x.ret), 0.5))}  Spanne ${pct(Math.min(...iy.map((x) => x.ret)))} … ${pct(Math.max(...iy.map((x) => x.ret)))}  Vola (×√${all[0]?.dpy ?? 252}) Ø ${pct(mean(iy.map((x) => x.vol)))}  Tages-SD ${pct(mean(iy.map((x) => x.dailySd)), 2)}`);
  const sy = all.flatMap((r) => r.stockYears);
  for (const sg of ['w10', 'mid', 'small']) {
    const a = sy.filter((x) => x.seg === sg);
    console.log(`Aktien ${sg.padEnd(5)} n=${a.length}  Rendite p10/Median/p90 ${pct(quant(a.map((x) => x.ret), 0.1))} / ${pct(quant(a.map((x) => x.ret), 0.5))} / ${pct(quant(a.map((x) => x.ret), 0.9))}  Ø ${pct(mean(a.map((x) => x.ret)))}  Vola Median ${pct(quant(a.map((x) => x.vol), 0.5))}  p90 ${pct(quant(a.map((x) => x.vol), 0.9))}  < −50 %: ${a.filter((x) => x.ret < -0.5).length}  > +100 %: ${a.filter((x) => x.ret > 1).length}`);
  }
  console.log(`Tagesbewegung |log| p99 ${pct(mean(all.map((r) => r.dailyAbsP99)))}  max ${pct(Math.max(...all.map((r) => r.dailyAbsMax)))}`);
  const isn = all.flatMap((r) => r.idxSeasons);
  console.log(`\nWIBO-10 je Saison (${all[0].seasonLen} Handelstage, Modus ${all[0].mode}): Ø ${pct(mean(isn))}  Median ${pct(quant(isn, 0.5))}  SD ${pct(sd(isn))}  Spanne ${pct(Math.min(...isn))} … ${pct(Math.max(...isn))}  P(Verlust) ${f(isn.filter((x) => x < 0).length / isn.length * 100, 0)} %  (n=${isn.length})`);
  console.log(`  je Lauf, erste Saison: ${all.map((r) => pct(r.idxSeasons[0] ?? NaN)).join(' ')}`);
  console.log('Tagessprünge (Schluss zu Schluss, Aktien nach Börsenwert-Drittel):');
  for (const k of ['alle', 'klein', 'mittel', 'groß']) {
    const J = all.map((r) => r.jumpStats[k]);
    const n = J.reduce((a, x) => a + x.n, 0), o12 = J.reduce((a, x) => a + x.over12, 0), o15 = J.reduce((a, x) => a + x.over15, 0);
    const days = all.reduce((a, r) => a + r.jumpStats[k].nDays, 0);
    console.log(`  ${k.padEnd(7)} |Δ| Ø ${pct(mean(J.map((x) => x.absMean)), 2)}  p99 ${pct(mean(J.map((x) => x.p99)))}  Zahlentag |Δ| ${pct(mean(J.map((x) => x.earnAbs)), 2)} (Lücke ${pct(mean(J.map((x) => x.earnGapAbs)), 2)})  > 12 %: ${o12} (${f(o12 / days * 44, 1)} je 44 Tage)  > 15 %: ${o15}  je 1.000 Aktientage ${f(o12 / n * 1000, 1)} / ${f(o15 / n * 1000, 1)}  davon Lücke ${f(mean(J.map((x) => x.gapShare)) * 100, 0)} %, Zahlen ${f(mean(J.map((x) => x.earnShare)) * 100, 0)} %  max ${pct(Math.max(...J.map((x) => x.max)))}`);
  }
  const mps = all.flatMap((r) => r.maxPerSeason);
  for (const [k, t] of [['klein', 0], ['mittel', 1], ['groß', 2]]) {
    const a = mps.filter((x) => x.terc === t).map((x) => x.max);
    console.log(`  größter Tagessprung je Aktie und Saison, ${k.padEnd(6)}: Median ${pct(quant(a, 0.5))}  p90 ${pct(quant(a, 0.9))}  Anteil < 15 %: ${f(a.filter((x) => x < 0.15).length / a.length * 100, 0)} %`);
  }
  const ex = all.flatMap((r) => r.extremes);
  console.log(`Aktienpfade (bereinigt, gesamter Lauf): min < 0,2× Start: ${ex.filter((x) => x.min < 0.2).length}, max > 5× Start: ${ex.filter((x) => x.max > 5).length}, von ${ex.length}`);
  const perYear = (arr) => mean(arr.flatMap((x) => x));
  console.log('\nEreignisse je Spieljahr (Ø, Min–Max über Läufe/Jahre):');
  const evRow = (lbl, get) => { const v = all.flatMap(get); console.log(`  ${lbl.padEnd(32)} ${f(mean(v), 1).padStart(6)}   (${Math.min(...v)}–${Math.max(...v)})`); };
  const L = { ipo: 'Börsengänge', split: 'Splits', reverse: 'Zusammenlegungen', spinoff: 'Abspaltungen (vollzogen)', mergerAnn: 'Fusionen angekündigt', merger: 'Fusionen vollzogen', mergerFail: 'Fusionen gescheitert', offer: 'Übernahmeangebote', offerHostile: 'davon feindlich', prodAnn: 'Produkttermine angekündigt', prodResult: 'Produkttermine aufgelöst', prodSurprise: 'Produkt-Überraschungen', takeoverDone: 'Übernahmen vollzogen', takeoverFail: 'Übernahmen gescheitert', bidWar: 'Gegenangebote (Bieterkampf)', bidRaise: 'Nachbesserungen', bidWarDone: 'Bieterkämpfe mit Sieger', capInc: 'Kapitalerhöhungen', buyback: 'Aktienrückkäufe', ratingUp: 'Rating hoch', ratingDown: 'Rating runter', default: 'Firmenausfälle (Insolvenz)', npcStrat: 'NPC-Strategiewechsel', npcCeo: 'NPC-Vorstandswechsel', npcPhase: 'NPC-Lebenszyklus-Wechsel', npcKasse: 'NPC-Kassensturz', npcPeer: 'Branchenwettbewerb (Meldungen)', guideUp: 'Jahresprognose angehoben', guideDown: 'Jahresprognose gesenkt', invDay: 'Investorentage' };
  for (const [k, lbl] of Object.entries(L)) evRow(lbl, (r) => r.ev[k]);
  for (const k of ['insolvency', 'takeover', 'merger', 'admin']) evRow(`Rückzug: ${k}`, (r) => r.delist[k]);
  evRow('Rückzüge gesamt', (r) => r.delist.insolvency.map((_, i) => r.delist.insolvency[i] + r.delist.takeover[i] + r.delist.merger[i] + r.delist.admin[i]));
  // NPC-Strategien (npcstrat.js): Verteilung am Jahresende, Ø über Läufe und Jahre
  const npcRows = all.flatMap((r) => r.npc ?? []).filter(Boolean);
  if (npcRows.length) {
    const avg = (key) => { const o = {}; for (const x of npcRows) for (const [k, v] of Object.entries(x[key])) o[k] = (o[k] ?? 0) + v / npcRows.length; return Object.entries(o).map(([k, v]) => `${k} ${f(v, 1)}`).join(', '); };
    console.log(`  NPC-Phasen am Jahresende (Ø)       ${avg('ph')}`);
    console.log(`  NPC-Strategien am Jahresende (Ø)   ${avg('k')}`);
  }
  console.log('\nGelistete Aktien (Jahresende je Lauf):');
  for (const r of all) console.log(`  Seed ${r.seed}: ${r.listed.map((l) => `${l.end} (${l.min}–${l.max})`).join(' → ')}   Pennystocks <5 € Ø ${r.listed.map((l) => f(l.penny, 1)).join('/')}, <1 € Ø ${r.listed.map((l) => f(l.sub1, 1)).join('/')}, >Split-Schwelle Ø ${r.listed.map((l) => f(l.over400, 1)).join('/')}`);
  console.log(`  Splits/Zusammenlegungen: ${all.map((r) => r.splitsAt.join(', ') || '–').join(' | ')}`);
  console.log('\nRatings (Ø Note 0 = AAA … 20 = C, Start → Jahresende; Hochzins ≥ BB+ / ≥ B+ am Jahresende):');
  for (const r of all) console.log(`  Seed ${r.seed}: ${f(r.listed[0].notch0, 2)} → ${r.listed.map((l) => f(l.notch, 2)).join(' → ')}   Hochzins ${r.listed.map((l) => `${l.hy}/${l.bLow}`).join(' → ')}`);
  const dN = all.flatMap((r) => r.listed.map((l, i) => l.notch - (i ? r.listed[i - 1].notch : r.listed[0].notch0)));
  console.log(`  Änderung der Ø-Note je Jahr: Ø ${f(mean(dN), 2)}  (${f(Math.min(...dN), 2)} … ${f(Math.max(...dN), 2)})`);
  console.log('\nMakro je Spieljahr (Spanne über alle Läufe):');
  const mm = all.flatMap((r) => r.macro);
  for (const k of ['rate', 'infl', 'u', 'gdp']) console.log(`  ${k.padEnd(5)} ${f(Math.min(...mm.map((x) => x[k][0])), 2)} … ${f(Math.max(...mm.map((x) => x[k][1])), 2)}  (Median Jahresmax ${f(quant(mm.map((x) => x[k][1]), 0.5), 2)}, Jahresmin ${f(quant(mm.map((x) => x[k][0]), 0.5), 2)})`);
  console.log('\nRivalen je Saison (Rendite − Indexrendite):');
  const rv = all.flatMap((r) => r.rivals);
  const chars = [...new Set(rv.map((x) => x.rival))];
  for (const c of chars) { const a = rv.filter((x) => x.rival === c); console.log(`  ${c.padEnd(8)} n=${String(a.length).padStart(3)}  Ø ${pct(mean(a.map((x) => x.ret)))}  vs Index ${pct(mean(a.map((x) => x.ret - x.idxRet)))}  SD ${pct(sd(a.map((x) => x.ret)))}`); }
  console.log('\nLiquidität (Spanne Median / p90 in bp, Umsatz/Tag Median):');
  for (const sg of ['w10', 'mid', 'small']) console.log(`  ${sg.padEnd(5)} ${f(mean(all.map((r) => r.spreads[sg].med)) * 1e4, 0)} / ${f(mean(all.map((r) => r.spreads[sg].p90)) * 1e4, 0)} bp   ${f(mean(all.map((r) => r.volEur[sg])) / 1e6, 2)} Mio. €`);
  console.log(`\nStrategien je Saison (${all[0].seasonLen} Handelstage), nach Kosten:`);
  const SN = { buyhold: 'Kaufen & Halten WIBO-10', momentum: 'Trendfolger Top 3 (5 Tage)', daytrade: 'Daytrading Indexwerte (Eröffnung→Schluss)', dayMomentum: 'Daytrading Eröffnungssprung Top 3', short: 'Leerverkauf Index', turboL5: 'Turbo Long 5× (halten)', turboS5: 'Turbo Short 5× (halten)', lev5daily: 'Faktor 5× (täglich neu)' };
  for (const [k, lbl] of Object.entries(SN)) {
    const a = all.flatMap((r) => r.strat[k]);
    const sr = mean(a) / sd(a);
    console.log(`  ${lbl.padEnd(44)} Ø ${pct(mean(a)).padStart(8)}  Median ${pct(quant(a, 0.5)).padStart(8)}  SD ${pct(sd(a)).padStart(8)}  P(Verlust) ${f(a.filter((x) => x < 0).length / a.length * 100, 0).padStart(3)} %  Ø/SD ${f(sr, 2)}  (n=${a.length})`);
  }
}

// ====================================================================== Hauptprozess
function runPool(jobs, n) {
  return new Promise((resolve) => {
    const results = [];
    let next = 0, running = 0;
    const launch = () => {
      if (next >= jobs.length && running === 0) return resolve(results);
      while (running < n && next < jobs.length) {
        const job = jobs[next++];
        running++;
        const child = fork(SELF, [], { env: { ...process.env, BAL_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        let got = false;
        child.on('message', (m) => { got = true; results.push(m); console.log(`  Seed ${m.seed} fertig (${m.ticks.toLocaleString('de-DE')} Takte)`); });
        child.on('exit', (code) => { if (!got) console.error(`  Lauf Seed ${job.seed} fehlgeschlagen (Code ${code})`); running--; launch(); });
      }
    };
    launch();
  });
}

if (process.env.BAL_JOB) {
  const job = JSON.parse(process.env.BAL_JOB);
  const res = await runJob(job);
  process.send(res, () => process.exit(0));
} else {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const A = { mode: get('--mode', 'realtime'), dayMs: Number(get('--day-ms', 60_000)), years: Number(get('--years', 3)), seeds: Number(get('--seeds', 4)), seed0: Number(get('--seed0', 1)), jobs: Number(get('--jobs', Math.max(1, os.cpus().length))), json: get('--json', null), overrides: JSON.parse(get('--set', '{}')) };
  const MON = Date.UTC(2027, 0, 4, 6, 0);
  if (!SEASON_LEN[A.mode]) throw new Error(`--mode ${A.mode}: hybrid, turbo oder realtime`);
  const jobs = Array.from({ length: A.seeds }, (_, i) => ({ seed: A.seed0 + i, t0: MON, years: A.years, overrides: A.overrides, mode: A.mode, dayMs: A.dayMs }));
  const t0 = Date.now();
  console.log(`Langfrist-Balancing (${A.mode}): ${jobs.length} Läufe × ${A.years} Spieljahre auf ${A.jobs} Prozessen …`);
  const raw = await runPool(jobs, A.jobs);
  const res = raw.map(analyse);
  report(res, A);
  console.log(`\nGesamtdauer ${f((Date.now() - t0) / 60_000, 1)} min`);
  if (A.json) fs.writeFileSync(A.json, JSON.stringify(res, null, 1));
}
