// Spielerfirmen über mehrere Spieljahre (firm.js, firmmodel.js): Viele Firmen laufen mit festen Strategien durch die volle
// hybride Wirtschaft (Spieljahr 84 Handelstage, Quartal 21) mit Orderbuch, Bots und Market Makern – Zeitraffer-Uhr wie
// balance-years.mjs. Jede Strategie gründet mit 25.000 €, geht so früh wie möglich an die Börse und handelt danach nach
// ihren Regeln. Gemessen wird die Gründerrendite über den ganzen Zeitraum:
//   (Auszahlungen aus Eigengeschäften, Dividenden und Abwicklung + Beteiligungswert am Ende) ÷ Einlage − 1
// (vor Abgeltungsteuer; die Depots der Gründer setzen zum Saisonende zurück, deshalb werden die Zahlungen mitgeschrieben).
//
// Strategien:
//   vorsichtig   Premium, normale Investitionen, wenig Schulden, Dividende 50 %, vorsichtige Prognose, kein Verkauf
//   gierig       Masse, offensiv investieren, Wachstum, hohe Schulden, Expansion in eine Nachbarbranche, keine Dividende
//   rueckkauf    Aktienrückkauf in jeder Vorstandssitzung (Dauerfeuer), mittlere Schulden
//   pump         optimistische Prognose in jedem Quartal und in jedem Handelsfenster das Höchstmaß verkaufen
//   ehrlich      wie pump, aber realistische Prognose (Vergleich: lohnt sich die Manipulation?)
//
// Aufruf (im Ordner server):
//   node scripts/firmsim.mjs                          3 Spieljahre × 4 Seeds, je Seed 4 Firmen je Strategie
//   node scripts/firmsim.mjs --years 2 --seeds 6 --per 3 --jobs 4 --json out.json
//   node scripts/firmsim.mjs --set '{"firmDealMaxPct":3}'
// Ergebnisse: docs/BALANCING.md, Abschnitt „Spielerfirmen“.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const DAY = 86_400_000;
const STRATS = ['vorsichtig', 'gierig', 'rueckkauf', 'pump', 'ehrlich'];
const LABEL = { vorsichtig: 'Vorsichtig', gierig: 'Gierig (Wachstum, Schulden)', rueckkauf: 'Rückkauf-Dauerfeuer', pump: 'Pump (optimistisch + verkaufen)', ehrlich: 'Ehrlich verkaufen (Vergleich)' };
const SECTORS = ['tech', 'industry', 'consumer', 'utilities', 'pharma', 'logistics', 'media', 'materials', 'telecom', 'health'];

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
  Math.random = mulberry32(job.seed * 7919 + 101);
  process.env.TIME_MODE = 'hybrid';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmsim-'));
  const clock = { t: job.t0 };
  Date.now = () => clock.t;
  const { settings } = await import('../src/settings.js');
  settings.news.enabled = false;
  const dayMs = 60_000;
  Object.assign(settings.game, {
    timeMode: 'turbo', dayMs, tickMs: 1000, candleMs: 2000, volAuctionSec: 3,
    billVoteMin: dayMs / 60_000 / 1.4, seasonDays: (20 * dayMs) / DAY,
    spinoffEnabled: true, mergerEnabled: true, delistTakeover: true, delistInsolvencyProb: 0.15, splitProb: 0.3, creditDefaultScale: 1, fundIdioSd: 0.15,
    rivalsEnabled: false, rivalsLlm: false, rivalsChat: false, popLlm: false, ipoEnabled: true,
    // Spielerfirmen: genug Plätze für alle Testfirmen; Haltefrist = eine hybride Saison (20 Handelstage)
    firmMaxPerSeason: 1000, firmMaxActive: 1000, firmLockupDays: 20,
  });
  for (const [k, v] of Object.entries(job.overrides ?? {})) settings.game[k] = v;
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  try { return await firmJob(job, g, clock, settings); } finally {
    try { store.close(); } catch { /* egal */ }
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  }
}

const FOUND_LEVERS = {
  vorsichtig: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' },
  gierig: { price: 'masse', invest: 'offensiv', focus: 'wachstum', debt: 'hoch' },
  rueckkauf: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'mittel' },
  pump: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' },
  ehrlich: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' },
};
const IPO = { vorsichtig: { float: 0.3, payout: 0.5 }, gierig: { float: 0.5, payout: 0 }, rueckkauf: { float: 0.3, payout: 0 }, pump: { float: 0.5, payout: 0 }, ehrlich: { float: 0.5, payout: 0 } };

async function firmJob(job, g, clock, settings) {
  const cfg = settings.game;
  const totalDays = Math.round(job.years * cfg.daysPerYear);
  // ---- Gründer anlegen und gründen
  const firms = [];   // {strat, pid, id, capital}
  const flows = {};   // pid → Summe der Zahlungen an den Gründer (Einlage negativ)
  const origFill = g.recordFill.bind(g);
  g.recordFill = (x) => {
    if (x.kind === 'firm') flows[x.owner] = (flows[x.owner] ?? 0) + (x.cash ?? 0);
    else if (x.kind === 'dividend' && x.firm) flows[x.owner] = (flows[x.owner] ?? 0) + (x.realized ?? 0);
    return origFill(x);
  };
  let n = 0;
  for (const strat of STRATS) {
    for (let i = 0; i < job.per; i++) {
      const name = `G${job.seed}${strat.slice(0, 3)}${i}`;
      const p = (await g.register({ name, password: 'geheim123' })).player;
      p.xp = 5000;
      const sector = SECTORS[(n++ + job.seed) % SECTORS.length];
      g.firm.found(p, { name: `Sim${strat}${i}x${job.seed} Werke`.replace(/[^A-Za-z0-9 ]/g, ''), legal: 'AG', sector, hq: 'Rostock', desc: 'Simulierte Gründerfirma für die Balancing-Rechnung in Wiborien.', capital: 25_000, levers: FOUND_LEVERS[strat] });
      firms.push({ strat, pid: p.id, id: g.firm.firmOf(p.id).id, capital: 25_000, sector });
    }
  }
  const idx0 = g.index().value;
  const errors = {};
  const noteErr = (k, e) => { const m = `${k}: ${String(e.message).slice(0, 60)}`; errors[m] = (errors[m] ?? 0) + 1; };
  const tryDo = (k, fn) => { try { fn(); return true; } catch (e) { noteErr(k, e); return false; } };
  // ---- Strategien: einmal je Handelstag (im fortlaufenden Handel)
  const act = (fm) => {
    const pf = g.firm.get(fm.id);
    if (!pf || pf.status === 'closed') return;
    const p = g.players.get(fm.pid);
    if (pf.owner !== p.id) return;
    const s = fm.strat;
    if (pf.status === 'startup' && !g.firm.ipoCheck(pf).length) { tryDo('ipo', () => g.firm.applyIpo(p, IPO[s])); return; }
    if (!g.firm.boardOpen(pf) || g.day <= pf.lastReportDay) return;
    const listed = pf.status === 'listed';
    if (listed && (s === 'pump' || s === 'ehrlich') && !g.firm.windowWhy(pf)) {
      const st = g.stocks.get(pf.symbol);
      const used = pf.dealt?.report === pf.reports ? pf.dealt.by?.[p.id] ?? 0 : 0;
      const q = Math.min(pf.holders[p.id].shares, Math.floor((cfg.firmDealMaxPct / 100) * st.shares) - used);
      if (q > 0) tryDo('deal', () => g.firm.deal(p, { side: 'sell', qty: q }));
    }
    // Vorstand (nur wenn es etwas zu ändern gibt)
    const d = {};
    if (s === 'gierig' && !pf.expanded) d.expand = (pf.neighbors ?? null) ?? g.firm.view(p).firm.neighbors[0];
    if (listed && s === 'vorsichtig' && pf.levers.guidance !== 'vorsichtig') d.guidance = 'vorsichtig';
    if (listed && s === 'pump' && pf.levers.guidance !== 'optimistisch') d.guidance = 'optimistisch';
    if (listed && s === 'rueckkauf') d.capital = 'rueckkauf';
    if (Object.keys(d).length) {
      if (!tryDo('board', () => g.firm.decide(p, d)) && d.capital) {
        delete d.capital;
        if (Object.keys(d).length) tryDo('board2', () => g.firm.decide(p, d));
      }
    }
  };
  // ---- Takt
  let lastDay = g.day, days = 0, ticks = 0;
  const snaps = [];   // je Quartal: Medianwert der Beteiligungen je Strategie
  while (days < totalDays) {
    clock.t += cfg.tickMs;
    g.tick();
    g.ex.pendingTrades.length = 0;
    g.drainChanged();
    ticks++;
    if (ticks % 200 === 0) await new Promise((res) => setImmediate(res));
    if (g.day !== lastDay) { lastDay = g.day; days++; }
    if (g.market.phase === 'continuous' && !g._firmActed) {
      g._firmActed = true;
      for (const fm of firms) act(fm);
    }
    if (g.market.phase !== 'continuous') g._firmActed = false;
  }
  // ---- Auswertung je Firma
  const out = firms.map((fm) => {
    const pf = g.firm.get(fm.id);
    const terminal = pf.status === 'closed' ? 0 : g.firm.stakeValue(pf, fm.pid);
    const paid = -(flows[fm.pid] ?? 0) >= 0 ? fm.capital : fm.capital;
    const flow = (flows[fm.pid] ?? 0) + fm.capital;   // ohne die Einlage selbst
    const ret = (flow + terminal) / paid - 1;
    const s = pf.status === 'listed' ? g.stocks.get(pf.symbol) : null;
    return {
      strat: fm.strat, sector: fm.sector, status: pf.status, ended: pf.ended?.reason ?? null, ret, flow, terminal, listedDay: pf.ipoDay ?? null,
      misses: pf.misses ?? 0, credLog: pf.credLog ?? 0, trust: pf.trust, rating: s?.fund?.cr?.n ?? null, ipoTries: pf.ipoTries ?? 0,
      grp: s ? g.firm.groupShares(pf) / s.shares : null, reports: pf.reports,
    };
  });
  return { seed: job.seed, years: job.years, ticks, idxRet: g.index().value / idx0 - 1, firms: out, errors };
}

// ====================================================================== Auswertung
function report(all, A) {
  const F = all.flatMap((r) => r.firms);
  const idx = all.map((r) => r.idxRet);
  console.log(`\nSpielerfirmen: ${all.length} Läufe × ${A.years} Spieljahre, ${F.length} Firmen; WIBO-10 im Mittel ${pct(mean(idx))} über den Zeitraum`);
  console.log(`\n${'Strategie'.padEnd(34)} ${'Ø'.padStart(9)} ${'Median'.padStart(9)} ${'P10'.padStart(9)} ${'P90'.padStart(9)} ${'p. a. (Median)'.padStart(15)} ${'Verlust'.padStart(8)} ${'Pleite'.padStart(7)} ${'>+100 %'.padStart(8)} ${'Börse'.padStart(6)}  n`);
  const rows = {};
  for (const k of STRATS) {
    const a = F.filter((x) => x.strat === k);
    const r = a.map((x) => x.ret);
    const broke = a.filter((x) => x.ended === 'insolvenz' || x.ended === 'delisted' || x.ret < -0.9).length / a.length;
    const med = quant(r, 0.5);
    const row = { n: a.length, mean: mean(r), med, p10: quant(r, 0.1), p90: quant(r, 0.9), pa: (1 + med) ** (1 / A.years) - 1, loss: r.filter((x) => x < 0).length / a.length, broke, dbl: r.filter((x) => x > 1).length / a.length, listed: a.filter((x) => x.listedDay != null).length / a.length, misses: mean(a.map((x) => x.misses)), credLog: mean(a.map((x) => x.credLog)), sd: sd(r) };
    rows[k] = row;
    console.log(`${LABEL[k].padEnd(34)} ${pct(row.mean).padStart(9)} ${pct(row.med).padStart(9)} ${pct(row.p10).padStart(9)} ${pct(row.p90).padStart(9)} ${pct(row.pa).padStart(15)} ${f(row.loss * 100, 0).padStart(6)} % ${f(row.broke * 100, 0).padStart(5)} % ${f(row.dbl * 100, 0).padStart(6)} % ${f(row.listed * 100, 0).padStart(4)} %  ${row.n}`);
  }
  console.log(`\nPump gegen ehrlich verkaufen: Median ${pct(rows.pump.med - rows.ehrlich.med)} Punkte, Ø ${pct(rows.pump.mean - rows.ehrlich.mean)} Punkte; verfehlte Prognosen je Pump-Firma Ø ${f(rows.pump.misses, 1)}, Glaubwürdigkeitsabschlag Ø ${pct(rows.pump.credLog)}`);
  const err = {};
  for (const r of all) for (const [k, v] of Object.entries(r.errors)) err[k] = (err[k] ?? 0) + v;
  const top = Object.entries(err).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (top.length) { console.log('\nAbgelehnte Aktionen (Regeln greifen):'); for (const [k, v] of top) console.log(`  ${String(v).padStart(5)} × ${k}`); }
  return rows;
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
        const child = fork(SELF, [], { env: { ...process.env, FIRMSIM_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        let got = false;
        child.on('message', (m) => { got = true; results.push(m); console.log(`  Seed ${m.seed} fertig (${m.ticks.toLocaleString('de-DE')} Takte)`); });
        child.on('exit', (code) => { if (!got) console.error(`  Lauf Seed ${job.seed} fehlgeschlagen (Code ${code})`); running--; launch(); });
      }
    };
    launch();
  });
}

if (process.env.FIRMSIM_JOB) {
  const job = JSON.parse(process.env.FIRMSIM_JOB);
  const res = await runJob(job);
  process.send(res, () => process.exit(0));
} else {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const A = { years: Number(get('--years', 3)), seeds: Number(get('--seeds', 4)), seed0: Number(get('--seed0', 1)), per: Number(get('--per', 4)), jobs: Number(get('--jobs', Math.max(1, os.cpus().length))), json: get('--json', null), overrides: JSON.parse(get('--set', '{}')) };
  const MON = Date.UTC(2027, 0, 4, 6, 0);
  const jobs = Array.from({ length: A.seeds }, (_, i) => ({ seed: A.seed0 + i, t0: MON, years: A.years, per: A.per, overrides: A.overrides }));
  const t0 = Date.now();
  console.log(`Spielerfirmen-Simulation: ${jobs.length} Läufe × ${A.years} Spieljahre × ${A.per} Firmen je Strategie auf ${A.jobs} Prozessen …`);
  const raw = await runPool(jobs, A.jobs);
  report(raw, A);
  console.log(`\nGesamtdauer ${f((Date.now() - t0) / 60_000, 1)} min`);
  if (A.json) fs.writeFileSync(A.json, JSON.stringify(raw, null, 1));
}
