// Ereignisstudie Quartalszahlen der Computerfirmen (BALANCING.md Abschnitt 54): Kurs gegen den gleichgewichteten
// Durchschnitt aller Computerfirmen vor und nach dem Zahlentag, als Kursrendite und als Gesamtrendite (mit Dividende),
// dazu der innere Wert. Aufgeteilt nach Überraschung, Prognose, Phase, Strategie, Analystenreaktion, Ton der Konferenz,
// Directors' Dealings. Zeitraffer-Uhr (60 s je Handelstag) mit Echtzeit-Kalender wie das Anleger-Turnier (Abschnitt 49),
// ohne Anleger-Bots.
// Aufruf (im Ordner server): node scripts/zahlendrift.mjs --days 320 --seeds 8 --jobs 4 [--comp] [--json out.json] [--set '{"k":v}']
//   --comp: zusätzlich Zerlegung des inneren Werts (Konsens, KGV, eingelaufenes Wachstum, Serie, Prognose, Dividende …)
//   Auswertung einer gespeicherten Datei: node scripts/zahlendrift.mjs --load out.json
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SELF = fileURLToPath(import.meta.url);
const REPO = process.env.T_REPO ?? path.dirname(path.dirname(SELF));
const imp = (rel) => import(pathToFileURL(path.join(REPO, rel)).href);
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
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-zahlendrift-'));
  const clock = { t: job.t0 };
  Date.now = () => clock.t;
  const { settings } = await imp('src/settings.js');
  settings.news.enabled = false;
  const dayMs = 60_000;
  Object.assign(settings.game, SERVER_DEFAULTS, {
    timeMode: 'turbo', dayMs, tickMs: 1000, candleMs: 2000, volAuctionSec: 3, billVoteMin: dayMs / 60_000 / 1.4, seasonDays: 65,
    rivalsEnabled: true, rivalsLlm: false, rivalsChat: false, rivalsBattles: false, popLlm: false, ipoEnabled: true,
    legacyAiReview: false, netAiCouncil: false, firmLeagueLaud: false,
  });
  for (const [k, v] of Object.entries(job.overrides ?? {})) settings.game[k] = v;
  const { Store } = await imp('src/store.js');
  const { Game } = await imp('src/game.js');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  try { return await study(job, g, clock, settings); } finally {
    try { store.close(); } catch { /* egal */ }
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  }
}

async function study(job, g, clock, settings) {
  const cfg = settings.game;
  const isNpc = (s) => s.kind === 'stock' && !s.firm && !s.delisted && s.last > 0 && !s.allDay;
  const npcs = () => [...g.stocks.values()].filter(isNpc);
  // je Handelstag: O (Kurs kurz nach Eröffnung), C (Schluss des fortlaufenden Handels), F (innerer Wert zum Schluss), D (Dividende ex)
  const days = {};
  const dayRec = (d) => (days[d] ??= { O: {}, C: {}, F: {}, D: {}, K: {}, S: {} });
  const fm = await imp('src/fundamentals.js');
  // Zerlegung des inneren Werts (log.): Konsens, KGV, Wachstumsanteil, Buchwert-Anker, Serie, Bonität, Prognose, Studie, Dividende, Rest
  const comps = (s) => {
    const ctx = g.econ.ctx(), f = s.fund;
    const core0 = fm.coreValue(s, ctx);
    const acc = ctx.growthAccrual ? fm.growthAccrual(f, ctx.day, ctx.quarterDays) : 1;
    const core = core0 * acc;
    const fvf = fm.fundamentalValue(s, ctx);
    const adiv = fm.accruedDividend(s, ctx.day, ctx.quarterDays);
    const L = Math.log;
    return { cons: L(Math.max(1e-6, f.consensus)), pe: L(fm.valuationPe(s, ctx.rateEff)), acc: L(acc), core: L(core0), book: L(fm.bookAnchor(s, core)), streak: fm.streakLog(f), credit: -fm.creditLog(f), gd: f.gdLog ?? 0, sr: f.srLog ?? 0, risk: -(f.credLog ?? 0) - (f.riskLog ?? 0), adiv: adiv / Math.max(1e-6, fvf), adj: L(s.fv / fvf), g: f.g ?? 0, beat: f.beat ?? 0, cyc: f.cyc ?? 0, step: fm.reportStep(f.g ?? 0, f.gT) };
  };
  const origEx = g.ex.exDividend.bind(g.ex);
  g.ex.exDividend = (s, amount, label = 'Dividende') => {
    if (label !== 'Kupon' && s.kind === 'stock') { const r = dayRec(g.day); r.D[s.symbol] = (r.D[s.symbol] ?? 0) + amount; }
    return origEx(s, amount, label);
  };
  const events = [];
  const warned = new Map();
  const origAdd = g.addNews.bind(g);
  g.addNews = (n, apply = true) => {
    const r = origAdd(n, apply);
    try {
      const id = String(n?.id ?? '');
      const s = n?.symbol ? g.stocks.get(n.symbol) : null;
      if (s && !s.firm && id.startsWith('warn-')) warned.set(s.symbol, g.day);
      if (s && !s.firm && id.startsWith('earn-')) {
        const q = s.fund.quarters.at(-1);
        const t = String(n.title ?? '');
        events.push({
          sym: s.symbol, day: g.day, surprise: q.surprise, charge: q.charge ?? 0,
          ausblick: /Ausblick angehoben/.test(t) ? 'angehoben' : /Ausblick gesenkt/.test(t) ? 'gesenkt' : 'bestätigt',
          div: q.dps ?? 0, phase: s.strat?.phase ?? null, kind: s.strat?.kind ?? null, warned: warned.get(s.symbol) >= g.day - 5,
          broke: /gerissen/.test(t),
        });
      }
      if (s && n.analyst && n.fp) {
        const it = g.firmPress?.items?.find((x) => x.id === n.fp);
        const ev = events.findLast((e) => e.sym === s.symbol && e.day === g.day);
        if (ev && it?.ar) ev.ar = it.ar.chgPct > 0 ? 'hoch' : it.ar.chgPct < 0 ? 'runter' : 'gleich';
      }
    } catch { /* egal */ }
    return r;
  };
  const enrich = () => {
    for (const ev of events) {
      if (ev.done || g.day < ev.day) continue;
      const s = g.stocks.get(ev.sym);
      ev.done = true;
      if (!s) continue;
      const gd = s.fund?.gd;
      ev.gd = gd && gd.day === ev.day ? gd.st ?? null : null;
      const call = (g.npcCall?.calls ?? []).find((x) => x.sym === ev.sym && x.day === ev.day);
      if (call) {
        const tones = call.parts.filter((p) => p.tone).map((p) => p.tone);
        ev.tone = tones.includes('ausweichend') ? 'ausweichend' : tones.includes('vorsichtig') ? 'vorsichtig' : tones.includes('offen') ? 'offen' : 'souveraen';
      }
    }
    // Directors' Dealings in den 5 Tagen nach dem Zahlentag
    for (const ev of events) {
      if (ev.dd !== undefined || g.day < ev.day + 6) continue;
      const xs = (g.npcDeals?.list ?? []).filter((x) => x.sym === ev.sym && x.day > ev.day && x.day <= ev.day + 5);
      ev.dd = xs.some((x) => x.side === 'buy') ? 'kauf' : xs.length ? 'verkauf' : 'keine';
    }
  };

  let lastDay = g.day, ticks = 0, opened = false, wasCont = false;
  const end = g.day + job.days;
  while (g.day < end) {
    clock.t += cfg.tickMs;
    g.tick();
    g.ex.pendingTrades.length = 0;
    g.drainChanged();
    ticks++;
    if (ticks % 200 === 0) await new Promise((res) => setImmediate(res));
    if (g.day !== lastDay) { lastDay = g.day; opened = false; }
    const cont = g.market.phase === 'continuous';
    if (cont) {
      const r = dayRec(g.day);
      if (!opened && g.phaseInfo && clock.t - g.phaseInfo.openAt >= 3000) {
        opened = true;
        for (const s of npcs()) r.O[s.symbol] = s.last;
        enrich();
      }
      for (const s of npcs()) { r.C[s.symbol] = s.last; r.F[s.symbol] = s.fv; r.S[s.symbol] = s.splitF ?? 1; }
    }
    if (wasCont && !cont && job.comp) { const r = dayRec(g.day); for (const s of npcs()) { try { r.K[s.symbol] = comps(s); } catch { /* egal */ } } }
    wasCont = cont;
  }
  return { seed: job.seed, days, events: events.map(({ done, ...e }) => e) };
}

// ---------------------------------------------------------------- Auswertung
const HOR = [
  ['−5..−1', -6, -1, 'C', 'C'], ['−1', -2, -1, 'C', 'C'],
  ['0 Eröffnung', -1, 0, 'C', 'O'], ['0 Schluss', -1, 0, 'C', 'C'],
  ['+1', 0, 1, 'C', 'C'], ['+2', 0, 2, 'C', 'C'], ['+5', 0, 5, 'C', 'C'], ['+10', 0, 10, 'C', 'C'], ['+20', 0, 20, 'C', 'C'],
];
/**
 * Überrendite eines Werts zwischen zwei Zeitpunkten gegen den gleichgewichteten Durchschnitt (split-bereinigt über s.splitF);
 * mode: price | total (mit Dividende) | log | fv (innerer Wert mit Dividende) | k:<Teil> (Änderung eines Teils des inneren Werts, log.)
 */
function excess(res, ev, a, b, pa, pb, mode) {
  const da = res.days[ev.day + a], db = res.days[ev.day + b];
  if (!da || !db) return null;
  const ck = mode.startsWith('k:') ? mode.slice(2) : null;
  if (ck) {
    const d = (sym) => { const x = da.K?.[sym]?.[ck], y = db.K?.[sym]?.[ck]; return Number.isFinite(x) && Number.isFinite(y) ? y - x : null; };
    const own = d(ev.sym);
    if (own == null) return null;
    const all = Object.keys(da.K ?? {}).map(d).filter((v) => v != null && Math.abs(v) < 1);
    return all.length < 5 ? null : own - all.reduce((s, v) => s + v, 0) / all.length;
  }
  const sf = (rec, sym) => rec.S?.[sym] ?? 1;
  const at = (rec, sym, p) => (mode === 'fv' ? rec.F[sym] : rec[p][sym]) * sf(rec, sym);
  const divSum = (sym) => {
    if (mode !== 'total' && mode !== 'fv') return 0;
    let x = 0;
    for (let d = ev.day + a + 1; d <= ev.day + b; d++) { const r = res.days[d]; x += (r?.D?.[sym] ?? 0) * (r ? sf(r, sym) : 1); }
    return x;
  };
  const ret = (sym) => {
    const x0 = at(da, sym, pa), x1 = at(db, sym, pb);
    if (!(x0 > 0) || !(x1 > 0)) return null;
    const r = (x1 + divSum(sym)) / x0;
    return mode === 'log' ? Math.log(r) : r - 1;
  };
  const own = ret(ev.sym);
  if (own == null || Math.abs(own) > 1.5) return null;
  const all = Object.keys(da.C).map(ret).filter((v) => v != null && Math.abs(v) < 1.5);
  if (all.length < 5) return null;
  return own - all.reduce((s, v) => s + v, 0) / all.length;
}
const stat = (xs) => {
  const n = xs.length;
  if (!n) return { n: 0, m: NaN, se: NaN };
  const m = xs.reduce((a, v) => a + v, 0) / n;
  const sd = Math.sqrt(xs.reduce((a, v) => a + (v - m) ** 2, 0) / Math.max(1, n - 1));
  return { n, m, se: sd / Math.sqrt(n) };
};
const pc = (x, se) => (Number.isFinite(x) ? `${x >= 0 ? '+' : '−'}${Math.abs(x * 100).toFixed(2)}${se != null ? ` ±${(se * 100).toFixed(2)}` : ''}` : '–');

function report(raw) {
  const evs = raw.flatMap((res) => res.events.map((ev) => ({ ev, res })));
  console.log(`\nQuartalszahlen der Computerfirmen: ${evs.length} Ereignisse aus ${raw.length} Seeds`);
  const table = (title, mode, groups) => {
    console.log(`\n${title}`);
    console.log(['Gruppe'.padEnd(26), 'n'.padStart(5), ...HOR.map(([h]) => h.padStart(14))].join(' '));
    for (const [name, filt] of groups) {
      const sel = evs.filter(({ ev }) => filt(ev));
      const cells = HOR.map(([, a, b, pa, pb]) => { const st = stat(sel.map(({ ev, res }) => excess(res, ev, a, b, pa, pb, mode)).filter((v) => v != null)); return pc(st.m, st.se).padStart(14); });
      console.log([name.padEnd(26).slice(0, 26), String(sel.length).padStart(5), ...cells].join(' '));
    }
  };
  const all = [['alle', () => true]];
  table('Kursrendite gegen den Durchschnitt (%, ± Standardfehler)', 'price', all);
  table('Gesamtrendite mit Dividende (%)', 'total', all);
  table('Log-Kursrendite (%)', 'log', all);
  table('innerer Wert mit Dividende (%)', 'fv', all);
  const groups = [
    ['alle', () => true],
    ['Überraschung > +3 %', (e) => e.surprise > 0.03], ['Überraschung 0..+3 %', (e) => e.surprise > 0 && e.surprise <= 0.03],
    ['Überraschung −3..0 %', (e) => e.surprise <= 0 && e.surprise > -0.03], ['Überraschung < −3 %', (e) => e.surprise <= -0.03],
    ['mit Gewinnwarnung', (e) => e.warned], ['Serie gerissen', (e) => e.broke], ['Sonderaufwand', (e) => e.charge < 0],
    ['Ausblick angehoben', (e) => e.ausblick === 'angehoben'], ['Ausblick gesenkt', (e) => e.ausblick === 'gesenkt'],
    ['Prognose angehoben', (e) => e.gd === 'angehoben'], ['Prognose gesenkt', (e) => e.gd === 'gesenkt'], ['Prognose bestätigt', (e) => e.gd === 'bestätigt'], ['Prognose neu', (e) => e.gd === 'neu'],
    ['mit Dividende', (e) => e.div > 0], ['ohne Dividende', (e) => !(e.div > 0)],
    ...['start', 'wachstum', 'reife', 'niedergang', 'erneuerung', 'krise'].map((p) => [`Phase ${p}`, (e) => e.phase === p]),
    ...['wachstum', 'zukauf', 'umbau', 'sparen', 'dividende'].map((k) => [`Strategie ${k}`, (e) => e.kind === k]),
    ['Analyst Ziel hoch', (e) => e.ar === 'hoch'], ['Analyst Ziel runter', (e) => e.ar === 'runter'], ['ohne Analystenreaktion', (e) => !e.ar],
    ...['souveraen', 'offen', 'vorsichtig', 'ausweichend'].map((t) => [`Konferenz ${t}`, (e) => e.tone === t]), ['ohne Konferenz', (e) => !e.tone],
    ['Dealings Kauf (+1..+5)', (e) => e.dd === 'kauf'], ['Dealings Verkauf (+1..+5)', (e) => e.dd === 'verkauf'], ['keine Dealings', (e) => e.dd === 'keine'],
  ];
  if (raw.some((r) => Object.values(r.days).some((d) => d.K && Object.keys(d.K).length))) {
    console.log('\nZerlegung des inneren Werts (Änderung gegen den Durchschnitt, log. %, nur „alle“)');
    for (const k of ['cons', 'pe', 'acc', 'core', 'book', 'streak', 'credit', 'gd', 'sr', 'risk', 'adiv', 'adj', 'g']) table(k, `k:${k}`, all);
  }
  table('Gesamtrendite mit Dividende nach Gruppen (%)', 'total', groups);
  table('Kursrendite nach Überraschung (%)', 'price', groups.slice(0, 5));
  const su = stat(evs.map(({ ev }) => ev.surprise));
  console.log(`\nÜberraschung: Mittel ${pc(su.m, su.se)} %, Anteil positiv ${((evs.filter(({ ev }) => ev.surprise > 0).length / Math.max(1, evs.length)) * 100).toFixed(0)} %`);
  const dv = stat(evs.map(({ ev, res }) => { const p = res.days[ev.day]?.C?.[ev.sym]; return p > 0 ? (ev.div ?? 0) / p : null; }).filter((v) => v != null));
  console.log(`Dividende je Zahlentag / Kurs: Mittel ${pc(dv.m)} % (Ex-Tag = Zahlentag + 1)`);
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
        child.on('message', (m) => { got = true; results.push(m); console.log(`  Seed ${m.seed} fertig: ${m.events.length} Zahlentermine, ${((Date.now() - t0) / 1000).toFixed(0)} s`); });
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
  if (get('--load', null)) report(JSON.parse(fs.readFileSync(get('--load'), 'utf8')).raw);
  else {
    const A = { days: Number(get('--days', 300)), seeds: Number(get('--seeds', 6)), seed0: Number(get('--seed0', 1)), jobs: Number(get('--jobs', 3)), json: get('--json', null), comp: a.includes('--comp'), overrides: JSON.parse(get('--set', '{}')) };
    const MON = Date.UTC(2027, 0, 4, 6, 0);
    const jobs = Array.from({ length: A.seeds }, (_, i) => ({ seed: A.seed0 + i, t0: MON, days: A.days, comp: A.comp, overrides: A.overrides }));
    const t0 = Date.now();
    console.log(`Ereignisstudie Quartalszahlen: ${jobs.length} Seeds × ${A.days} Handelstage auf ${A.jobs} Prozessen …`);
    const raw = await runPool(jobs, A.jobs);
    console.log(`Gesamtdauer ${((Date.now() - t0) / 60000).toFixed(1)} min`);
    if (A.json) fs.writeFileSync(A.json, JSON.stringify({ A, raw }));
    report(raw);
  }
}
