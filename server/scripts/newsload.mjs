// Messung Wirkungsbudget: dieselbe simulierte Nachrichtenlage über 3 bzw. 15 Quellen, mit und ohne Budget.
//
// Aufruf (im Ordner server):  node scripts/newsload.mjs [--tage 5] [--seeds 2] [--jobs 4]
//
// Jeden Kalendertag passieren 6 große Geschichten (aus scripts/newsstories.mjs, gute und schlechte paarweise).
// Jede Quelle bringt eine Geschichte mit ihrer Abdeckungsquote, 0–3 h verzögert und in eigener Formulierung,
// dazu Meldungen ohne Börsenbezug. Die drei ersten Quellen sind die bisherige Standardauswahl; die 15 Quellen
// enthalten dieselben Meldungen plus die der übrigen Quellen – also dieselbe Nachrichtenlage, nur breiter berichtet.
// Gemessen werden (Echtzeit-Hybrid, künstliche Uhr, gleicher Zufallsstartwert):
//   – Gesamtimpuls: Summe der Sprünge des fairen Werts durch echte Meldungen (Indexwerte Ø, Öl, Gas, Gold, 10-j. Anleihe)
//   – Index-Tagesschwankung: (Hoch − Tief) / Eröffnung je Handelstag und |Veränderung| von Schluss zu Schluss
// Ergebnisse: docs/BALANCING.md, Abschnitt „Wirkungsbudget für echte Nachrichten“.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCES, schedule } from './newsstories.mjs';

const SELF = fileURLToPath(import.meta.url);
const H = 3_600_000, DAY = 24 * H;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const f = (x, d = 2) => (Number.isFinite(x) ? x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) : '–');

async function runJob(job) {
  Math.random = mulberry32(job.seed * 7919 + 17);
  process.env.TIME_MODE = 'hybrid';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-nl-'));
  const clock = { t: job.t0 };
  Date.now = () => clock.t;
  const { settings } = await import('../src/settings.js');
  settings.news.enabled = false;
  settings.news.simulatedEveryMin = 0;
  settings.game.newsBudget = job.budget;
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const { analyze } = await import('../src/newsanalysis.js');
  const { newsItem } = await import('../src/news.js');
  const { INDEX_SYMBOLS } = await import('../src/world.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  try {
    const idx = [...g.stocks.values()].filter((s) => s.kind === 'stock' && INDEX_SYMBOLS.has(s.symbol));
    const assets = ['OEL', 'GAS', 'GOLD', 'WIB10'].map((k) => g.stocks.get(k));
    const imp = { idx: 0, assets: 0, news: 0, echo: 0, damp: [] };
    const orig = g.econ.newsImpact.bind(g.econ);
    g.econ.newsImpact = (n) => {
      if (!n.real) return orig(n);
      const f0 = idx.map((s) => s.fair), a0 = assets.map((s) => s.fair);
      const out = orig(n);
      imp.idx += idx.reduce((a, s, i) => a + Math.abs(Math.log(s.fair / f0[i])), 0) / idx.length;
      imp.assets += assets.reduce((a, s, i) => a + Math.abs(Math.log(s.fair / a0[i])), 0);
      imp.news++;
      if (n.analysis.followUp) imp.echo++;
      if (n.analysis.damp) imp.damp.push(n.analysis.damp.min);
      return out;
    };
    const items = schedule(job.seed, job.t0, job.days).filter((x) => x.src < job.sources);
    let next = 0;
    const end = job.t0 + job.days * DAY;
    const days = [];
    let cur = null;
    while (clock.t < end) {
      const open = g.market.phase !== 'closed';
      clock.t += open ? settings.game.tickMs : 30_000;
      while (next < items.length && items[next].ts <= clock.t) {
        const it = items[next++];
        const src = SOURCES[it.src];
        g.addNews(newsItem({ key: it.key, title: it.title, link: null }, analyze(it.title), { name: src.name, weight: src.weight }, false));
      }
      g.tick();
      g.ex.pendingTrades.length = 0;
      g.drainChanged();
      if (g.market.phase === 'continuous') {
        const v = g.index().value;
        if (!cur || cur.day !== g.day) { cur = { day: g.day, open: v, hi: v, lo: v, close: v }; days.push(cur); }
        cur.hi = Math.max(cur.hi, v); cur.lo = Math.min(cur.lo, v); cur.close = v;
      }
    }
    const range = days.map((d) => (d.hi - d.lo) / d.open);
    const cc = days.slice(1).map((d, i) => Math.abs(d.close / days[i].close - 1));
    return { ...job, impIdx: imp.idx, impAssets: imp.assets, news: imp.news, echo: imp.echo, items: items.length,
      relevant: items.filter((x) => x.story).length, damp: imp.damp.length ? mean(imp.damp) : 1, range: mean(range), cc: mean(cc), tradingDays: days.length };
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
        const child = fork(SELF, [], { env: { ...process.env, NL_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        child.on('message', (m) => results.push(m));
        child.on('exit', () => { running--; process.stdout.write('.'); launch(); });
      }
    };
    launch();
  });
}

async function main() {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? Number(a[i + 1]) : d; };
  const days = get('--tage', 5), seeds = get('--seeds', 2), jobsN = get('--jobs', Math.max(1, os.cpus().length));
  const MON = Date.UTC(2027, 0, 4, 0, 0);
  const configs = [
    { label: 'ohne echte Meldungen', sources: 0, budget: true },
    { label: '3 Quellen, ohne Budget (bisher)', sources: 3, budget: false },
    { label: '15 Quellen, ohne Budget', sources: 15, budget: false },
    { label: '3 Quellen, mit Budget', sources: 3, budget: true },
    { label: '15 Quellen, mit Budget', sources: 15, budget: true },
  ];
  const jobs = [];
  for (const c of configs) for (let s = 1; s <= seeds; s++) jobs.push({ ...c, seed: s, t0: MON, days });
  console.log(`Wirkungsbudget: ${jobs.length} Läufe à ${days} Kalendertage …`);
  const res = await runPool(jobs, jobsN);
  console.log('\n');
  const row = (...c) => console.log(c[0].padEnd(36) + c.slice(1).map((x) => String(x).padStart(12)).join(''));
  row('Konfiguration', 'Meldungen', 'Folgemeld.', 'Ø Dämpfung', 'Impuls Idx', 'Impuls Anl.', 'Idx Spanne', 'Idx |Δ| Tag');
  for (const c of configs) {
    const r = res.filter((x) => x.label === c.label);
    row(c.label, f(mean(r.map((x) => x.news)), 0), f(mean(r.map((x) => x.echo)), 0), `${f(mean(r.map((x) => x.damp)) * 100, 0)} %`,
      `${f(mean(r.map((x) => x.impIdx)) * 100)} %`, `${f(mean(r.map((x) => x.impAssets)) * 100)} %`, `${f(mean(r.map((x) => x.range)) * 100)} %`, `${f(mean(r.map((x) => x.cc)) * 100)} %`);
  }
  console.log('\nImpuls Idx: Summe der Sprünge des fairen Werts (Ø der Indexwerte) durch echte Meldungen über alle Tage.');
  console.log('Impuls Anl.: dasselbe für Öl, Gas, Gold und 10-j. Anleihe zusammen. Idx Spanne: (Hoch − Tief)/Eröffnung je Handelstag.');
}

if (process.env.NL_JOB) {
  const job = JSON.parse(process.env.NL_JOB);
  runJob(job).then((r) => { process.send(r); process.exit(0); }, (e) => { console.error(e); process.exit(1); });
} else main();
