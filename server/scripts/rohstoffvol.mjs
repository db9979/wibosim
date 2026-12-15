// Messlauf Rohstoffe, Devisen, Anleihen und Krypto (docs/BALANCING.md, Abschnitt 58): spielt mit künstlicher Uhr und
// festem Zufall einige Kalenderwochen im Echtzeit-Kalender durch (Handelszeit im Takt tickMs, sonst tickClosedMs wie der
// Server; Standardwerte des Servers, simulierte Ticker-Meldungen) und wertet die Tageskerzen aus:
//   - Volatilität p. a. aus den Tagesrenditen (Schluss zu Schluss, × √252), größte Tagesbewegung, größte 21-Tage-Bewegung,
//   - Eröffnungslücke (Eröffnung gegen Vortagesschluss): Median, p90, größte,
//   - Anteil roter Kerzen (Schluss unter Eröffnung) an Tagen mit Kursgewinn,
//   - Korrelation Lücke → Tagesverlauf (Eröffnung bis Schluss); stark negativ = die Lücke wird im Handel zurückgegeben,
//   - Tage mit (fast) keinem Umsatz.
// Optional laufen echte Meldungen mit einem Thema rund um die Uhr ein (--news gold:0.7:30 = alle 30 min eine Meldung
// „Goldpreis steigt …“ mit Thema gold +0,7, wie bei einer Goldhausse in den Feeds; mehrere Themen mit Komma) – das bildet den Befund vom Live-Server nach.
//
//   node scripts/rohstoffvol.mjs [--days 42] [--seed 1] [--seeds 1] [--par 2] [--news gold:0.7:30] [--set '{...}'] [--json datei] [--bars datei]
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_DEFAULTS } from './cryptovol.mjs';

const SELF = fileURLToPath(import.meta.url);
const DAY = 86_400_000;
export const COMMOD_SYMS = ['GOLD', 'WEIZ', 'USD', 'OEL', 'GAS', 'WIB2', 'WIB10', 'WIBC'];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NEWS_TITLES = {
  gold: ['Goldpreis steigt auf Rekordhoch', 'Gold klettert weiter', 'Goldpreis legt erneut zu', 'Gold steigt kräftig', 'Goldpreis zieht an', 'Gold auf neuem Höchststand'],
  usd: ['Dollar legt zu', 'Dollar steigt weiter', 'Dollar wird fester', 'US-Dollar klettert'],
  oil: ['Ölpreis steigt', 'Rohöl verteuert sich', 'Ölpreis zieht an'],
};

/**
 * Kennzahlen aus Tageskerzen [{o,h,l,c,v}] (aufsteigend, Vortagesschluss = c des vorigen Balkens)
 */
export function dailyStats(bars) {
  const r = [], gaps = [], intra = [], upDays = [];
  for (let i = 1; i < bars.length; i++) {
    const p = bars[i - 1], b = bars[i];
    if (!(p.c > 0 && b.c > 0 && b.o > 0)) continue;
    r.push(Math.log(b.c / p.c));
    gaps.push(Math.log(b.o / p.c));
    intra.push(Math.log(b.c / b.o));
    if (b.c > p.c) upDays.push(b.c < b.o ? 1 : 0);
  }
  const n = r.length;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / Math.max(1, a.length - 1)); };
  const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
  const corr = (a, b) => { const ma = mean(a), mb = mean(b); let sab = 0, sa = 0, sb = 0; for (let i = 0; i < a.length; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sa > 0 && sb > 0 ? sab / Math.sqrt(sa * sb) : NaN; };
  const ag = gaps.map(Math.abs);
  let m21 = 0;
  for (let i = 21; i < bars.length; i++) m21 = Math.max(m21, Math.abs(Math.log(bars[i].c / bars[i - 21].c)));
  const vols = bars.map((b) => b.v ?? 0).filter((v) => v >= 0), vMed = q(vols, 0.5);
  return {
    days: n,
    vol: sd(r) * Math.sqrt(252),
    volGap: sd(gaps) * Math.sqrt(252), volIntra: sd(intra) * Math.sqrt(252),
    maxDay: n ? Math.max(...r.map(Math.abs)) : NaN,
    max21: m21,
    total: bars.length > 1 ? Math.log(bars.at(-1).c / bars[0].c) : 0,
    gapMed: q(ag, 0.5), gapP90: q(ag, 0.9), gapMax: ag.length ? Math.max(...ag) : NaN,
    redUp: upDays.length ? mean(upDays) : NaN,
    corrGapIntra: corr(gaps, intra),
    lowVolDays: vols.filter((v) => v < vMed * 0.1).length,
  };
}

// ====================================================================== Kindprozess: ein Lauf
async function child(job) {
  Math.random = mulberry32(job.seed * 7919 + 17);
  process.env.TIME_MODE = 'realtime';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rvol-'));
  const clock = { t: job.t0 };
  Date.now = () => clock.t;
  const { settings } = await import('../src/settings.js');
  settings.news.enabled = false;
  for (const [k, v] of Object.entries(job.overrides ?? {})) settings.game[k] = v;
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const { simulatedNews } = await import('../src/news.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  store.dailyBackup = () => null;
  const bars = Object.fromEntries(job.syms.map((s) => [s, []]));
  const rec = store.recordBar.bind(store);
  store.recordBar = (b) => { if (bars[b.symbol]) bars[b.symbol].push({ day: b.day, ts: b.ts, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v }); return rec(b); };
  const g = new Game({ store, now: () => clock.t });
  const cfg = settings.game;
  const simEvery = settings.news.simulatedEveryMin * 60_000;
  const feeds = job.news ? job.news.split(',').map((x) => { const [topic, val, min] = x.split(':'); return { topic, val: Number(val), every: Number(min) * 60_000, k: 0, last: clock.t }; }) : [];
  let lastSim = clock.t;
  const end = job.t0 + job.days * DAY;
  // Faire Werte zum Schluss und zur Eröffnung (für die Zerlegung der Lücke)
  const fair = Object.fromEntries(job.syms.map((s) => [s, []]));
  let wasPhase = g.market.phase;
  while (clock.t < end) {
    const open = g.market.phase !== 'closed';
    clock.t += open ? cfg.tickMs : (cfg.tickClosedMs ?? 10_000);
    if (simEvery > 0 && clock.t - lastSim >= simEvery) { lastSim = clock.t; g.addNews(simulatedNews()); }
    for (const nw of feeds) {
      if (clock.t - nw.last < nw.every) continue;
      nw.last = clock.t;
      const list = NEWS_TITLES[nw.topic] ?? [`${nw.topic} steigt`];
      const title = `${list[nw.k % list.length]} (${++nw.k})`;
      g.addNews({ id: `rv-${nw.topic}-${clock.t}`, title, source: 'Testfeed', url: null, real: true, weight: 1, sentiment: 0, sectors: [], ts: clock.t,
        analysis: { by: 'regeln', topics: { [nw.topic]: nw.val }, sectorImpact: {}, strength: 0.5, reasons: [] } });
    }
    g.tick();
    g.ex.pendingTrades.length = 0;
    g.drainChanged();
    const ph = g.market.phase;
    if (ph !== wasPhase) {
      if (ph === 'closed' || (wasPhase === 'opening' && ph === 'continuous')) {
        for (const sym of job.syms) { const s = g.stocks.get(sym); if (s) fair[sym].push({ day: g.day, at: ph === 'closed' ? 'close' : 'open', fair: s.fair, fv: s.fv, last: s.last }); }
      }
      wasPhase = ph;
    }
  }
  const out = {};
  for (const sym of job.syms) {
    const s = g.stocks.get(sym);
    out[sym] = { ...dailyStats(bars[sym]), base: s?.vol ?? null };
  }
  process.send({ seed: job.seed, out, bars: job.keepBars ? bars : null, fair: job.keepBars ? fair : null });
  process.exit(0);
}

export async function runJobs(jobs, par) {
  const res = [];
  const run1 = (job) => new Promise((resolve) => {
    const c = fork(SELF, [], { env: { ...process.env, RVOL_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    let got = null;
    c.on('message', (m) => { got = m; });
    c.on('exit', () => resolve(got ?? { seed: job.seed, failed: true }));
  });
  for (let i = 0; i < jobs.length; i += par) res.push(...await Promise.all(jobs.slice(i, i + par).map(run1)));
  return res;
}

// ====================================================================== Hauptprozess
if (process.env.RVOL_JOB) await child(JSON.parse(process.env.RVOL_JOB));
else if (process.argv[1] === SELF) {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const days = Number(get('--days', 42)), seed0 = Number(get('--seed', 1)), seeds = Number(get('--seeds', 1)), par = Number(get('--par', 2));
  const syms = get('--syms', COMMOD_SYMS.join(',')).split(',');
  const overrides = { ...(a.includes('--test') ? {} : SERVER_DEFAULTS), ...JSON.parse(get('--set', '{}')) };
  const t0 = Date.UTC(2027, 0, 4, 0, 0) - 3_600_000;   // Montag 00:00 Berlin
  const barsFile = get('--bars', null);
  const jobs = Array.from({ length: seeds }, (_, i) => ({ seed: seed0 + i, days, syms, overrides, t0, news: get('--news', null), keepBars: !!barsFile }));
  const res = await runJobs(jobs, par);
  const pct = (x, d = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)} %` : '–');
  const ok = res.filter((r) => !r.failed);
  console.log(`Rohstoffe/Devisen: ${ok.length} Seeds × ${days} Kalendertage${jobs[0].news ? `, Meldungen ${jobs[0].news}` : ''}`);
  console.log('Wert   Vol p.a. (Lücke/Tag)   max Tag  max 21T  Lücke Median/p90/max      rot an Plustagen  Korr. Lücke→Tag  Tage ohne Umsatz');
  for (const sym of syms) {
    const xs = ok.map((r) => r.out[sym]).filter(Boolean);
    if (!xs.length) continue;
    const avg = (k) => xs.reduce((s, x) => s + (Number.isFinite(x[k]) ? x[k] : 0), 0) / xs.length;
    const mx = (k) => Math.max(...xs.map((x) => x[k]).filter(Number.isFinite));
    console.log(`${sym.padEnd(6)} ${pct(avg('vol')).padStart(7)} (${pct(avg('volGap'), 0)}/${pct(avg('volIntra'), 0)})   ${pct(mx('maxDay')).padStart(7)}  ${pct(mx('max21')).padStart(7)}  ${pct(avg('gapMed'), 2)} / ${pct(avg('gapP90'), 2)} / ${pct(mx('gapMax'), 2)}   ${pct(avg('redUp'), 0).padStart(6)}            ${avg('corrGapIntra').toFixed(2).padStart(6)}           ${xs.reduce((s, x) => s + x.lowVolDays, 0)}`);
  }
  if (a.includes('--json')) fs.writeFileSync(get('--json'), JSON.stringify(ok.map((r) => ({ seed: r.seed, out: r.out })), null, 1));
  if (barsFile) fs.writeFileSync(barsFile, JSON.stringify(ok.map((r) => ({ seed: r.seed, bars: r.bars, fair: r.fair }))));
}
