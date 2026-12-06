// Messlauf Wochenende (docs/BALANCING.md, Abschnitt 30): spielt mit künstlicher Uhr und festem Zufall je Seed ein
// Wochenende im Echtzeit-Kalender durch (Freitag 07:00 bis Montag 10:00; Handelszeit im 2-s-Takt, sonst 10 s wie der
// Server; Standardwerte des Servers, simulierte Ticker-Meldungen) und misst je Wert gegenüber dem Freitagsschluss:
//   - Spanne der Market-Maker-Mitte bzw. Indikation über das Wochenende (Rohstoffe, Devisen),
//   - Eröffnungslücke am Montag,
//   - WiboCoin: Freitagsschluss bis Montag 09:00, größte Abweichung dazwischen, größte Minutenkerze.
// Optional handelt ein Testspieler im Abend-/Wochenendhandel (--flow: Orders je Stunde und Wert, --dir buy|sell|mix).
//
//   node scripts/weekendvol.mjs [--seeds 8] [--seed 1] [--no-events] [--flow 0] [--dir mix] [--set '{"weekendDamp":0}'] [--json datei]
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_DEFAULTS } from './cryptovol.mjs';

const SELF = fileURLToPath(import.meta.url);
export const WEEKEND_SYMS = ['OEL', 'GAS', 'GOLD', 'WEIZ', 'USD', 'WIBC'];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Ein Wochenende. Liefert je Wert {lo, hi, end, gap} (Anteile gegenüber dem Freitagsschluss) und für WIBC zusätzlich
 * {bar}: größte Bewegung einer Minutenkerze (Hoch/Tief bzw. Eröffnung/Schluss). Wird auch von weekendvol.test.js genutzt.
 */
export async function runWeekend({ seed = 1, overrides = {}, events = true, flow = 0, dir = 'mix', syms = WEEKEND_SYMS, Game, Store, settings, zonedTs, simulatedNews }) {
  const realNow = Date.now, realRnd = Math.random;
  const saved = { ...settings.game }, savedNews = { ...settings.news };
  try {
    Math.random = mulberry32(seed * 7919 + 17);
    Object.assign(settings.game, SERVER_DEFAULTS, overrides);
    if (!events) settings.game.weekendCrypto = false;
    settings.news.enabled = false;
    const cfg = settings.game, TZ = cfg.timezone;
    const clock = { t: zonedTs(2027, 1, 8, 7, 0, TZ) };   // Freitag, 8. Januar 2027
    Date.now = () => clock.t;
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wkv-g-'))), now: () => clock.t });
    let trader = null;
    if (flow > 0) {
      trader = (await g.register({ name: 'Wochenendhaendler', password: 'geheim123' })).player;
      trader.cash = 5e7;
    }
    const simEvery = (settings.news.simulatedEveryMin ?? 240) * 60_000;
    const end = zonedTs(2027, 1, 11, 10, 0, TZ);
    const monOpen = zonedTs(2027, 1, 11, 9, 0, TZ);
    let lastSim = clock.t, c0 = null, wasOpen = false;
    const res = Object.fromEntries(syms.map((s) => [s, { lo: 0, hi: 0, end: 0, gap: 0, bar: 0, lastLo: 0, lastHi: 0 }]));
    const bars = new Map();
    while (clock.t < end) {
      const dt = g.market.phase !== 'closed' ? cfg.tickMs : cfg.tickClosedMs;
      clock.t += dt;
      if (simEvery > 0 && clock.t - lastSim >= simEvery && (events || g.market.phase !== 'closed')) { lastSim = clock.t; g.addNews(simulatedNews()); }
      if (trader && g.afterHours() && c0) {
        for (const sym of syms) {
          const s = g.stocks.get(sym);
          if (s.allDay || Math.random() >= (flow * dt) / 3_600_000) continue;
          const side = dir === 'mix' ? (Math.random() < 0.5 ? 'buy' : 'sell') : dir;
          const q = g.ex.eveningQuote(s);
          if (!q) continue;
          try { g.placeOrder(trader, { symbol: sym, side, qty: Math.max(1, Math.floor(q.maxQty * 0.8)), type: 'market', venue: 'evening' }); } catch { /* Kaufkraft, Grenzen */ }
        }
      }
      g.tick();
      g.ex.pendingTrades.length = 0;
      g.drainChanged();
      if (g.market.phase === 'continuous') wasOpen = true;
      if (wasOpen && !c0 && g.market.phase === 'closed') {
        c0 = Object.fromEntries(syms.map((sym) => { const s = g.stocks.get(sym); return [sym, s.allDay ? s.last : s.close]; }));
      }
      if (!c0) continue;
      const s = g.stocks.get('WIBC');
      const c = s?.candles.at(-1);
      if (c && clock.t < monOpen) bars.set(c.t, { ...c });
      if (clock.t < monOpen) {
        for (const sym of syms) {
          const x = g.stocks.get(sym), r = res[sym];
          const px = x.allDay ? x.last : (g.ex.eveningQuote(x)?.mid ?? x.fair * Math.exp(x.imp ?? 0));
          const m = px / c0[sym] - 1;
          r.lo = Math.min(r.lo, m); r.hi = Math.max(r.hi, m); r.end = m;
          const l = x.last / c0[sym] - 1;
          r.lastLo = Math.min(r.lastLo, l); r.lastHi = Math.max(r.lastHi, l);
        }
      } else if (g.market.phase === 'continuous' && !res[syms[0]].gapDone) {
        for (const sym of syms) { const x = g.stocks.get(sym); res[sym].gap = (x.allDay ? x.last : x.open) / c0[sym] - 1; }
        res[syms[0]].gapDone = true;
      }
    }
    for (const b of bars.values()) res.WIBC && (res.WIBC.bar = Math.max(res.WIBC.bar, b.h / b.l - 1, Math.abs(b.c / b.o - 1)));
    return res;
  } finally {
    Date.now = realNow; Math.random = realRnd;
    Object.assign(settings.game, saved); Object.assign(settings.news, savedNews);
  }
}

async function child(job) {
  process.env.TIME_MODE = 'realtime';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wkv-'));
  const { settings } = await import('../src/settings.js');
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const { zonedTs } = await import('../src/calendar.js');
  const { simulatedNews } = await import('../src/news.js');
  const out = await runWeekend({ ...job, Game, Store, settings, zonedTs, simulatedNews });
  process.send({ seed: job.seed, out });
  process.exit(0);
}

if (process.env.WKV_JOB) await child(JSON.parse(process.env.WKV_JOB));
else if (process.argv[1] === SELF) {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const seeds = Number(get('--seeds', 8)), seed0 = Number(get('--seed', 1)), par = Number(get('--par', Math.max(1, os.cpus().length - 1)));
  const base = { overrides: JSON.parse(get('--set', '{}')), events: !a.includes('--no-events'), flow: Number(get('--flow', 0)), dir: get('--dir', 'mix') };
  const jobs = Array.from({ length: seeds }, (_, i) => ({ ...base, seed: seed0 + i }));
  const res = [];
  const run1 = (job) => new Promise((resolve) => {
    const c = fork(SELF, [], { env: { ...process.env, WKV_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    let got = null;
    c.on('message', (m) => { got = m; });
    c.on('exit', () => resolve(got ?? { seed: job.seed, failed: true }));
  });
  for (let i = 0; i < jobs.length; i += par) res.push(...await Promise.all(jobs.slice(i, i + par).map(run1)));
  const ok = res.filter((r) => !r.failed);
  const pct = (x) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)} %`;
  const q = (arr, p) => { const s = [...arr].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  console.log(`Wochenende Freitag → Montag, ${ok.length} Seeds (${res.length - ok.length} fehlgeschlagen), Ereignisse ${base.events ? 'an' : 'aus'}, Spielerfluss ${base.flow}/h (${base.dir})`);
  for (const sym of WEEKEND_SYMS) {
    const span = ok.map((r) => Math.max(Math.abs(r.out[sym].lo), Math.abs(r.out[sym].hi)));
    const ends = ok.map((r) => r.out[sym].end), gaps = ok.map((r) => r.out[sym].gap);
    const lastSpan = ok.map((r) => Math.max(Math.abs(r.out[sym].lastLo), Math.abs(r.out[sym].lastHi)));
    console.log(`${sym.padEnd(5)} größte Abweichung Median ${pct(q(span, 0.5))} p90 ${pct(q(span, 0.9))} max ${pct(Math.max(...span))} · Kurs (Abschlüsse) max ${pct(Math.max(...lastSpan))} · Ende ${pct(Math.min(...ends))} … ${pct(Math.max(...ends))} · Montag-Eröffnung ${pct(Math.min(...gaps))} … ${pct(Math.max(...gaps))}${sym === 'WIBC' ? ` · größte Minutenkerze ${pct(Math.max(...ok.map((r) => r.out.WIBC.bar)))}` : ''}`);
  }
  if (a.includes('--json')) fs.writeFileSync(get('--json'), JSON.stringify(res, null, 1));
}
