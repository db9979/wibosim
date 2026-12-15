// Messlauf Vorgeschichte (docs/BALANCING.md, Abschnitt 62): „Börse neu aufsetzen“ (prehistory.js) mit festen Seeds und
// Jahresstimmungen, Einstellungen wie der Live-Server (Echtzeit, Standardwerte). Ausgewertet aus der Simulationsdatenbank:
//   WIBO-10: Jahresrendite, Tagesvola p. a., größter Rückschlag; Aktien (volles Jahr notiert): Median der Jahresvola,
//   Streuung der Jahresrenditen (log., zwischen den Aktien), Median des größten Rückschlags; Haushalt am Ende (Defizit,
//   Schuldenquote) und Mittel des Defizits über das Jahr; Leitzins, Inflation, Wachstum am Ende.
//
//   node scripts/vorjahr.mjs [--seeds 4] [--seed 1] [--moods ruhig,gemischt] [--jobs 3] [--limit 250] [--set '{"botImpactScale":0.2}'] [--json out.json]
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const quant = (a, q) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return NaN; const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
const median = (a) => quant(a, 0.5);
const maxDd = (v) => { let pk = -Infinity, dd = 0; for (const x of v) { pk = Math.max(pk, x); dd = Math.min(dd, x / pk - 1); } return dd; };

async function job(j) {
  process.env.TIME_MODE = 'realtime';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-vj-'));
  const { settings } = await import('../src/settings.js');
  const { runSimulation, simSettings } = await import('../src/prehistory.js');
  const { Store } = await import('../src/store.js');
  for (const [k, v] of Object.entries(j.overrides ?? {})) settings.game[k] = v;
  const { game, news } = simSettings(settings.game, settings.news);
  const dir = path.join(process.env.DATA_DIR, 'sim');
  fs.mkdirSync(dir);
  const now = Date.UTC(2027, 5, 15, 10, 0);
  const res = await runSimulation({ dir, cfg: game, news, seed: j.seed, mood: j.mood, now, limit: j.limit ?? null });
  const st = new Store(dir);
  const { meta } = st.load();
  const bars = st.allBars();
  st.close();
  const bySym = {};
  for (const b of bars) (bySym[b.symbol] ??= []).push(b);
  const vols = [], rets = [], dds = [];
  for (const [sym, sv] of Object.entries(meta.stocks ?? {})) {
    if (!sv?.fund || sv.asset) continue;   // nur Aktien (Bilanzdaten, kein Rohstoff-/Anleihestand)
    const b = bySym[sym] ?? [];
    if (b.length < res.days - 5) continue;   // Börsengänge im Jahr ausgelassen
    const r = [];
    for (let i = 1; i < b.length; i++) { const x = Math.log(b[i].c / b[i - 1].c); if (Number.isFinite(x) && Math.abs(x) < 0.4) r.push(x); }
    vols.push(sd(r) * Math.sqrt(252));
    rets.push(r.reduce((x, y) => x + y, 0) + Math.log(b[0].c / b[0].o));   // Splittage ausgelassen
    let c = 0; dds.push(maxDd(r.map((x) => Math.exp((c += x)))));
  }
  const w = res.preview.series.find((s) => s.id === 'WIBO10')?.points.map((p) => p[1]) ?? [];
  const wr = []; for (let i = 1; i < w.length; i++) wr.push(Math.log(w[i] / w[i - 1]));
  const hist = meta.gov?.budget?.history ?? [];
  const b = meta.gov?.budget ?? {};
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  return {
    seed: j.seed, mood: j.mood, days: res.days, ms: res.ms,
    idxRet: w.length ? w[w.length - 1] / w[0] - 1 : NaN, idxVol: sd(wr) * Math.sqrt(252), idxDd: maxDd(w),
    nStocks: vols.length, volMed: median(vols), retSd: sd(rets), retMed: median(rets), ddMed: median(dds),
    deficitEnd: b.deficit, debtEnd: b.debt, deficitMean: mean(hist.map((h) => h.deficit)), debtStart: hist[0]?.debt,
    rate: meta.macro?.rate, infl: meta.macro?.inflation, gdp: meta.macro?.gdp,
  };
}

if (process.env.VJ_JOB) {
  job(JSON.parse(process.env.VJ_JOB)).then((r) => { process.send(r); setTimeout(() => process.exit(0), 50); }).catch((e) => { console.error(e); process.exit(1); });
} else if (process.argv[1] === SELF) {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const seeds = Number(get('--seeds', 4)), seed0 = Number(get('--seed', 1));
  const moods = String(get('--moods', 'ruhig,gemischt')).split(',');
  const jobsN = Number(get('--jobs', 3));
  const overrides = JSON.parse(get('--set', '{}'));
  const limit = get('--limit') ? Number(get('--limit')) : null;
  const jobs = moods.flatMap((mood) => Array.from({ length: seeds }, (_, i) => ({ seed: seed0 + i, mood, overrides, limit })));
  const t0 = performance.now();
  const res = [];
  const queue = [...jobs];
  await Promise.all(Array.from({ length: jobsN }, async () => {
    while (queue.length) {
      const j = queue.shift();
      res.push(await new Promise((resolve) => {
        const c = fork(SELF, [], { env: { ...process.env, VJ_JOB: JSON.stringify(j) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        let got = null;
        c.on('message', (m) => { got = m; });
        c.on('exit', () => resolve(got ?? { ...j, failed: true }));
      }));
    }
  }));
  const p = (x, d = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)} %` : '–');
  const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '–');
  const cols = [['idxRet', p], ['idxVol', p], ['idxDd', p], ['volMed', p], ['retSd', p], ['retMed', p], ['ddMed', p], ['deficitMean', f], ['deficitEnd', f], ['debtEnd', f], ['rate', f], ['infl', f], ['gdp', f]];
  console.log(`Vorgeschichte, Seeds ${seed0}–${seed0 + seeds - 1}, Stimmungen ${moods.join(', ')}, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  console.log(['Lauf'.padEnd(14), ...cols.map(([k]) => k.padStart(11))].join(''));
  res.sort((x, y) => (x.mood + x.seed).localeCompare(y.mood + y.seed));
  for (const r of res) console.log([`${r.mood} ${r.seed}`.padEnd(14), ...cols.map(([k, fm]) => (r.failed ? 'Fehler' : fm(r[k])).padStart(11))].join(''));
  for (const mood of moods) {
    const rs = res.filter((r) => r.mood === mood && !r.failed);
    console.log([`Mittel ${mood}`.padEnd(14), ...cols.map(([k, fm]) => fm(mean(rs.map((r) => r[k]).filter(Number.isFinite))).padStart(11))].join(''));
  }
  const ok = res.filter((r) => !r.failed);
  console.log(`Streuung der WIBO-10-Jahresrendite über alle Läufe: ${p(sd(ok.map((r) => r.idxRet)))}`);
  const out = get('--json');
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1));
}
