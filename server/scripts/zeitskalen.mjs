// Messlauf Zeitskalen (docs/BALANCING.md, Abschnitt 61): wie schnell bewegen sich Konjunktur, Zinsen, Haushalt und Politik
// innerhalb einer Saison?
//
// Teil 1 – Makromodell (schnell, viele Saisons): world.stepMacro, releaseMacro und councilVote wie in economy.js (Makro je
//   Handelstag in vier Teilschritten, Konjunkturdaten alle 21, Zentralbank alle 30 Handelstage, Saison = 65 Handelstage),
//   Marktstimmung als kleines Rauschen, Außenwirtschaft neutral. Je Saison: Spanne von BIP-Wachstum, Arbeitslosigkeit und
//   Inflation (veröffentlicht), Zinsschritte, Anteil der Saisons mit Rezession und mit Rezessionsbeginn.
// Teil 2 – ganzes Spiel (Zeitraffer wie scripts/balance-years.mjs: Echtzeit-Kalender, Handelstag = 60 s, Saison =
//   65 Handelstage, Standardwerte des Servers; Abstimmungsdauer wie im Betrieb 2 Kalendertage ≈ 1,43 Handelstage):
//   dieselben Kennzahlen aus dem laufenden Spiel und zusätzlich Defizit- und Schuldenspanne je Saison, Gesetze in Kraft,
//   deren Haushaltswirkung und Wahlen je Saison.
//
//   node scripts/zeitskalen.mjs [--mc 400] [--seasons 4] [--seeds 3] [--jobs 3] [--no-game] [--json out.json]
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const SEASON = 65;          // Handelstage je Saison (91 Kalendertage)
const DPY = 252;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const quant = (a, q) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return NaN; const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
const f = (x, d = 2) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');
const span = (a) => { const v = a.filter(Number.isFinite); return v.length ? Math.max(...v) - Math.min(...v) : NaN; };

/** Kennzahlen je Saison aus Tagesreihen {gdp, u, infl, pgdp, pu, pinfl, rate, rec, deficit?, debt?} */
function seasonStats(days) {
  const out = [];
  // Abschnitte: im ganzen Spiel nach der echten Saisonnummer (die letzte, unvollständige Saison zählt nicht), sonst je 65 Tage
  const cuts = [];
  if (days[0]?.season != null) { for (let i = 1; i < days.length; i++) if (days[i].season !== days[i - 1].season) cuts.push(i); }
  else for (let i = SEASON; i <= days.length; i += SEASON) cuts.push(i);
  for (let c = 0, i = 0; c < cuts.length; i = cuts[c++]) {
    const d = days.slice(i, cuts[c]);
    if (d.length < 2) continue;
    let steps = 0, absMove = 0;
    for (let k = 1; k < d.length; k++) { const x = d[k].rate - d[k - 1].rate; if (Math.abs(x) > 1e-9) { steps++; absMove += Math.abs(x); } }
    let recStart = false;
    for (let k = 1; k < d.length; k++) if (d[k].rec && !d[k - 1].rec) recStart = true;
    if (i > 0 && d[0].rec && !days[i - 1].rec) recStart = true;
    out.push({
      gdp: span(d.map((x) => x.gdp)), pgdp: span(d.map((x) => x.pgdp)), pu: span(d.map((x) => x.pu)), u: span(d.map((x) => x.u)),
      pinfl: span(d.map((x) => x.pinfl)), steps, absMove, rec: d.some((x) => x.rec), recShare: d.filter((x) => x.rec).length / d.length, recStart,
      deficit: span(d.map((x) => x.deficit)), debt: span(d.map((x) => x.debt)), deficitMax: Math.max(...d.map((x) => x.deficit ?? -Infinity)),
      elections: d.at(-1).elections != null ? d.at(-1).elections - (i > 0 ? days[i - 1].elections : d[0].elections0 ?? 0) : null,
      laws: d.at(-1).laws != null ? d.at(-1).laws - (i > 0 ? days[i - 1].laws : 0) : null,
      cost: d.at(-1).cost != null ? d.at(-1).cost - (i > 0 ? days[i - 1].cost : 0) : null,
      deficitMean: mean(d.map((x) => x.deficit)), debtEnd: d.at(-1).debt,
    });
  }
  return out;
}

function report(label, S) {
  const row = (name, k, d = 2) => console.log(`  ${name.padEnd(46)} Median ${f(quant(S.map((s) => s[k]), 0.5), d).padStart(6)}   p10–p90 ${f(quant(S.map((s) => s[k]), 0.1), d)} – ${f(quant(S.map((s) => s[k]), 0.9), d)}`);
  console.log(`\n${label} (${S.length} Saisons):`);
  row('Spanne BIP-Wachstum (wahr, Pp.)', 'gdp');
  row('Spanne BIP-Wachstum (veröffentlicht, Pp.)', 'pgdp');
  row('Spanne Arbeitslosigkeit (wahr, Pp.)', 'u');
  row('Spanne Arbeitslosigkeit (veröffentlicht, Pp.)', 'pu');
  row('Spanne Inflation (veröffentlicht, Pp.)', 'pinfl');
  row('Zinsschritte je Saison', 'steps', 1);
  row('Zinsbewegung je Saison (Summe |Δ|, Pp.)', 'absMove');
  console.log(`  ${'Saisons mit Rezession / mit Rezessionsbeginn'.padEnd(46)} ${f(mean(S.map((s) => (s.rec ? 1 : 0))) * 100, 1)} % / ${f(mean(S.map((s) => (s.recStart ? 1 : 0))) * 100, 1)} %   Anteil Rezessionstage ${f(mean(S.map((s) => s.recShare)) * 100, 1)} %`);
  if (S.some((s) => Number.isFinite(s.deficit))) {
    row('Spanne Defizit (Pp. des BIP)', 'deficit');
    row('höchstes Defizit (% des BIP)', 'deficitMax');
    row('Spanne Schuldenquote (Pp.)', 'debt');
  }
  if (S.some((s) => s.elections != null)) {
    console.log(`  ${'Wahlen je Saison'.padEnd(46)} Ø ${f(mean(S.map((s) => s.elections)), 2)}  (Folge: ${S.map((s) => s.elections).join(' ')})`);
    row('Gesetze in Kraft je Saison', 'laws', 1);
    row('Haushaltswirkung neuer Gesetze je Saison (% BIP)', 'cost');
    row('mittleres Defizit je Saison (% BIP)', 'deficitMean');
    row('Schuldenquote am Saisonende (%)', 'debtEnd', 1);
  }
}

// ====================================================================== Teil 1: Makromodell
async function macroMc(nSeasons, seed) {
  Math.random = mulberry32(seed * 104729 + 3);
  process.env.NODE_ENV = 'test';
  const W = await import('../src/world.js');
  const { gauss } = await import('../src/util.js');
  const runs = 8, per = Math.ceil(nSeasons / runs);
  const all = [];
  for (let r = 0; r < runs; r++) {
    const m = W.createMacro();
    m.ext = { oil: 0, usd: 0, risk: 0 };
    const days = [];
    // Vorlauf: ein Spieljahr, damit der Start im Gleichgewicht nicht zählt
    for (let day = -DPY; day < per * SEASON; day++) {
      for (let k = 0; k < 4; k++) W.stepMacro(m, 1 / DPY / 4, 2 / DPY);
      m.sentiment = Math.max(-0.95, Math.min(0.95, m.sentiment + 0.05 * gauss()));
      if (((day % 21) + 21) % 21 === 0) W.releaseMacro(m);
      if (((day % 30) + 30) % 30 === 0) m.rate = Math.max(0, +(m.rate + W.councilVote(m).decision).toFixed(2));
      if (day >= 0) days.push({ gdp: m.gdp, u: m.unemployment, infl: m.inflation, pgdp: m.published.gdp, pu: m.published.unemployment, pinfl: m.published.inflation, rate: m.rate, rec: m.regime === 'recession' });
    }
    all.push(...seasonStats(days));
  }
  return all;
}

// ====================================================================== Teil 2: ganzes Spiel (Kindprozess)
async function gameJob(job) {
  Math.random = mulberry32(job.seed * 7919 + 17);
  process.env.TIME_MODE = 'realtime';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-zeit-'));
  const clock = { t: job.t0 };
  Date.now = () => clock.t;
  const { settings } = await import('../src/settings.js');
  settings.news.enabled = false;
  const dayMs = 60_000;
  const presetNewsMin = settings.news.simulatedEveryMin;
  Object.assign(settings.game, {
    timeMode: 'turbo', dayMs, tickMs: 1000, candleMs: 2000, volAuctionSec: 3, billVoteMin: (2880 / (1.4 * 1440)) * (dayMs / 60_000), seasonDays: SEASON, turboEvening: 0,
    npcProducts: true, spinoffEnabled: true, mergerEnabled: true, delistTakeover: true, splitProb: 0.3, creditDefaultScale: 1, fundIdioSd: 0.15, growthAccrual: true,
    rivalsLlm: false, rivalsChat: false, popLlm: false,
  });
  settings.news.simulatedEveryMin = presetNewsMin > 0 ? (dayMs / 60_000) / ((24 * 60 * 1.4) / presetNewsMin) : 0;
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const { simulatedNews } = await import('../src/news.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  try {
    const s0 = g.season.n, cap = (job.seasons + 1) * SEASON * 2;
    const days = [];
    let laws = 0;
    const origLog = g.log.bind(g);
    g.log = (kind, text, extra) => { if (kind === 'policy' && /^In Kraft getreten:/.test(String(text))) laws++; return origLog(kind, text, extra); };
    let cost = 0;   // Haushaltswirkung in Kraft getretener Gesetze und Zugeständnisse (Summe, % des BIP p. a.)
    const applyCost = g.gov.applyCost.bind(g.gov);
    g.gov.applyCost = (c, area) => { if (Number.isFinite(c)) cost += c; return applyCost(c, area); };
    const elections = () => (g.gov.history ?? []).filter((h) => h.kind === 'election').length;
    const e0 = elections();
    let lastDay = g.day, lastSim = clock.t, ticks = 0;
    const simEvery = settings.news.simulatedEveryMin * 60_000;
    while (g.season.n < s0 + job.seasons && days.length < cap) {
      clock.t += settings.game.tickMs;
      if (simEvery > 0 && clock.t - lastSim >= simEvery) { lastSim = clock.t; g.addNews(simulatedNews()); }
      g.tick();
      g.ex.pendingTrades.length = 0;
      g.drainChanged();
      if (++ticks % 200 === 0) await new Promise((res) => setImmediate(res));
      if (g.day !== lastDay) {
        lastDay = g.day;
        const m = g.macro, p = m.published ?? m, b = g.gov.budget;
        days.push({ gdp: m.gdp, u: m.unemployment, infl: m.inflation, pgdp: p.gdp, pu: p.unemployment, pinfl: p.inflation, rate: m.rate, rec: m.regime === 'recession',
          deficit: b.deficit, debt: b.debt, structural: b.structural, cost, elections: elections(), elections0: e0, laws, season: g.season.n });
      }
    }
    return { seed: job.seed, days };
  } finally {
    try { store.close(); } catch { /* egal */ }
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  }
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
        const child = fork(SELF, [], { env: { ...process.env, ZEIT_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        let got = false;
        child.on('message', (m) => { got = true; results.push(m); console.log(`  Spiel Seed ${m.seed} fertig`); });
        child.on('exit', (code) => { if (!got) console.error(`  Lauf Seed ${job.seed} fehlgeschlagen (Code ${code})`); running--; launch(); });
      }
    };
    launch();
  });
}

if (process.env.ZEIT_JOB) {
  const res = await gameJob(JSON.parse(process.env.ZEIT_JOB));
  process.send(res, () => process.exit(0));
} else {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const A = { mc: Number(get('--mc', 400)), seasons: Number(get('--seasons', 4)), seeds: Number(get('--seeds', 3)), jobs: Number(get('--jobs', 3)), game: !a.includes('--no-game'), json: get('--json', null) };
  const t0 = Date.now();
  const out = {};
  out.mc = await macroMc(A.mc, 1);
  report('Makromodell (world.js allein)', out.mc);
  if (A.game) {
    console.log(`\nGanzes Spiel: ${A.seeds} Läufe × ${A.seasons} Saisons auf ${A.jobs} Prozessen …`);
    const MON = Date.UTC(2027, 0, 4, 6, 0);
    const raw = await runPool(Array.from({ length: A.seeds }, (_, i) => ({ seed: 1 + i, t0: MON, seasons: A.seasons })), A.jobs);
    out.game = raw.flatMap((r) => seasonStats(r.days));
    report('Ganzes Spiel', out.game);
    for (const r of raw.sort((x, y) => x.seed - y.seed)) console.log(`  Seed ${r.seed}: Defizit ${r.days.filter((_, i) => i % 13 === 0).map((d) => f(d.deficit, 1)).join(' ')}`);
    // Haushalt gegen das Zielbild (Abschnitt 61/62): Defizit, das die Schuldenquote hält = Schuldenquote × nominales Wachstum
    const hold = (d) => (d.debt * (d.pgdp + d.pinfl)) / 100;
    const all = raw.flatMap((r) => r.days);
    const yrs = (n) => n / DPY;
    const drift = raw.map((r) => (r.days.at(-1).debt - r.days[0].debt) / yrs(r.days.length));
    console.log(`  Haushalt: mittleres Defizit ${f(mean(all.map((d) => d.deficit)))} %, haltendes Defizit ${f(mean(all.map(hold)))} %, strukturell ${f(mean(all.map((d) => d.structural)))} %, Schuldenquote ${raw.map((r) => `${f(r.days[0].debt, 1)}→${f(r.days.at(-1).debt, 1)}`).join(' ')} (Drift ${f(mean(drift))} Pp. je Spieljahr)`);
  }
  console.log(`\nDauer ${f((Date.now() - t0) / 60_000, 1)} min`);
  if (A.json) fs.writeFileSync(A.json, JSON.stringify(out, null, 1));
}
