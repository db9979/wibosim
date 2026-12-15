// Reproduktion der Abwärtsspirale des Live-Servers (docs/BALANCING.md, Abschnitt 62): echter Kalender, echte Meldungen mit
// dem Grundton der deutschsprachigen Feeds, Wirkungsbudget aktiv. Zwei Nachrichtenlagen:
//   --stream live (Standard): Lasten je Kanal wie im Budget-Fenster der Live-Diagnose 0.182.0 (Börsenstimmung −4,9/+3,1
//     je Tag, Branchen z. B. Konsum −2,5/+0,6, Auto −2,0/+0,6, Technik −1,8/+3,1; Themen Zinsen, Wachstum, Arbeitsmarkt,
//     Krisenangst), jede Meldung eine eigene Geschichte mit Einschätzung wie vom Sprachmodell (Branchenwirkung ±0,7).
//   --stream stories: selbst formulierte Geschichten (scripts/newsstories.mjs), `--bad` Anteil schlechter, jede aus vielen
//     Quellen, Auswertung durch das Regelwerk. Optional Startzustand wie auf dem Live-Server (--start live:
// Börsenstimmung −0,58, Branchenstimmung wie in der Diagnose, Kurse je Branche um den Median der Live-Abweichung unter dem
// inneren Wert). Gemessen je Handelstag: WIBO-10, Median Kurs/innerer Wert − 1, Unterbrechungen, Stimmung.
//
//   node scripts/abwaertsspirale.mjs [--days 21] [--seeds 2] [--seed 1] [--stream live|stories] [--bad 0.75] [--stories 8] [--start live|neutral]
//                                    [--set '{"misSd":0.08}'] [--tick 10000] [--dump datei]   (--dump: Unterbrechungen mit Einzelheiten als JSON)
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
const pctl = (a, p) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(p * s.length))] : NaN; };
const median = (a) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return NaN; const i = (s.length - 1) / 2; return (s[Math.floor(i)] + s[Math.ceil(i)]) / 2; };

// Live-Diagnose 0.182.0 (gerundet): Branchenstimmung und Median von Kurs/innerer Wert − 1 je Branche
const LIVE_MOOD = { tech: -0.55, energy: 0.01, auto: -0.83, banks: -0.05, pharma: 0.07, consumer: -0.98, industry: -0.64, defense: 0.99, realestate: -0.43, utilities: -0.12, telecom: -0.05, logistics: -0.44, media: -0.11, materials: -0.32, health: -0.05 };
const LIVE_GAP = { tech: -0.31, energy: -0.1, auto: -0.35, banks: -0.2, pharma: -0.24, consumer: -0.31, industry: -0.36, defense: 0.24, telecom: -0.14, realestate: -0.22, utilities: -0.17, logistics: -0.17, materials: -0.27, health: -0.15, media: -0.19 };

/** Nachrichtenlage: je Tag `stories` Geschichten, schlecht mit Wahrscheinlichkeit `bad`, jede von mehreren Quellen gemeldet */
function feed(seed, t0, days, { stories, bad }, STORIES, SOURCES, NOISE, analyze) {
  const r = mulberry32(seed * 131 + 5);
  const sign = new Map(STORIES.map((s) => [s.id, Math.sign(analyze(s.variants[0]).sentiment ?? 0)]));
  const good = STORIES.filter((s) => sign.get(s.id) > 0), worse = STORIES.filter((s) => sign.get(s.id) < 0);
  const items = [];
  let id = 0;
  for (let d = 0; d < days; d++) {
    for (let k = 0; k < stories; k++) {
      const pool = r() < bad ? worse : good;
      const st = pool[Math.floor(r() * pool.length)];
      const at = t0 + d * DAY + r() * DAY;
      SOURCES.forEach((s, si) => {
        if (r() < s.cover) items.push({ ts: at + r() * 3 * H, src: si, title: st.variants[Math.floor(r() * st.variants.length)], key: `f${seed}-${id++}` });
      });
    }
    SOURCES.forEach((s, si) => {
      for (let k = 0; k < s.noise; k++) items.push({ ts: t0 + d * DAY + r() * DAY, src: si, title: NOISE[Math.floor(r() * NOISE.length)], key: `f${seed}-${id++}` });
    });
  }
  return { items: items.sort((a, b) => a.ts - b.ts), nGood: good.length, nBad: worse.length };
}

// Live-Diagnose 0.182.0, Budget-Fenster (6 h) × 4: Lasten je Tag und Richtung (Branchen und Themen)
const LIVE_SEC = { '-': { consumer: 2.47, auto: 1.97, tech: 1.8, realestate: 0.99, industry: 0.75, energy: 0.43 }, '+': { tech: 3.06, banks: 0.87, auto: 0.63, consumer: 0.6, health: 0.48, defense: 0.15 } };
const LIVE_TOPIC = { '-': { p: 0.55, w: { labor: [-1, 0.86], rates: [-1, 0.67], growth: [-1, 0.65], risk: [1, 0.55] } }, '+': { p: 0.29, w: { growth: [1, 0.27], supply: [1, 0.27], gas: [1, 0.18], gold: [1, 0.17] } } };
const pickW = (r, w) => { const e = Object.entries(w); let x = r() * e.reduce((a, [, v]) => a + (Array.isArray(v) ? v[1] : v), 0); for (const [k, v] of e) { x -= Array.isArray(v) ? v[1] : v; if (x <= 0) return k; } return e.at(-1)[0]; };
/** Nachrichtenlage wie live: je Tag ≈ 15 schlechte und 10 gute Meldungen (Last je Meldung ≈ 0,32 auf die Börsenstimmung) */
function liveFeed(seed, t0, days, { bad = 0.61, perDay = 25 } = {}) {
  const r = mulberry32(seed * 977 + 11);
  const syl = ['ka', 'lo', 'mi', 'ru', 'te', 'sa', 'no', 'vi', 'pe', 'du', 'ra', 'bo', 'li', 'fe', 'gu', 'ze'];
  const word = () => Array.from({ length: 4 }, () => syl[Math.floor(r() * syl.length)]).join('');
  const items = [];
  let id = 0;
  for (let d = 0; d < days; d++) {
    for (let k = 0; k < perDay; k++) {
      const sg = r() < bad ? '-' : '+', sign = sg === '-' ? -1 : 1;
      const sec = pickW(r, LIVE_SEC[sg]);
      const topics = {};
      if (r() < LIVE_TOPIC[sg].p) { const tp = pickW(r, LIVE_TOPIC[sg].w); topics[tp] = LIVE_TOPIC[sg].w[tp][0] * 0.4; }
      items.push({ ts: t0 + d * DAY + r() * DAY, key: `l${seed}-${id++}`, title: `${word()} ${word()} ${word()} ${word()} ${word()}`,
        sentiment: sign * (0.2 + 0.4 * r()), sectors: [sec], analysis: { by: 'llm', strength: 0.6, sectorImpact: { [sec]: sign * 0.7 }, topics, reasons: [], relevant: true } });
    }
  }
  return items.sort((a, b) => a.ts - b.ts);
}

// ====================================================================== Kindprozess
async function job(J) {
  Math.random = mulberry32(J.seed * 7919 + 3);
  const clock = { t: 0 };
  Date.now = () => clock.t;
  process.env.TIME_MODE = 'realtime';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-spirale-'));
  const { settings } = await import('../src/settings.js');
  // Werte des Servers (LIVE_DEFAULTS): bis 0.188 fehlte hier botImpactScale – gemessen wurde mit dem Testwert 1 statt 0,1
  const { LIVE_DEFAULTS } = await import('./cryptovol.mjs');
  settings.news.enabled = false;
  Object.assign(settings.game, LIVE_DEFAULTS, { npcProducts: true, rivalsLlm: false, rivalsChat: false, popLlm: false, turboEvening: 0, openGapNewsCap: 0.06, newsBudget: true, weekendStockVol: 0.15 });
  for (const [k, v] of Object.entries(J.set ?? {})) settings.game[k] = v;
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const { zonedTs } = await import('../src/calendar.js');
  const { analyze } = await import('../src/newsanalysis.js');
  const { newsItem, simulatedNews } = await import('../src/news.js');
  const { INDEX_SYMBOLS } = await import('../src/world.js');
  const { STORIES, SOURCES, NOISE } = await import('./newsstories.mjs');
  const cfg = settings.game, TZ = cfg.timezone;
  // Freitag 18:00: Startzustand übers Wochenende, Messung ab Montag
  clock.t = zonedTs(2027, 1, 1, 18, 0, TZ);
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  let halts = 0;
  // Unterbrechungen aller Werte mit Art (statischer/dynamischer Korridor, marktweit), Anlageklasse, Auslöser und ob kurz vorher
  // eine Neubewertung (Nachricht, Zahlen, Schock: shiftFair ≥ 1 %) den fairen Kurs verschoben hat
  const haltLog = [];
  const bigShift = new Map();
  const sf = g.econ.shiftFair.bind(g.econ);
  g.econ.shiftFair = (s, f) => { if (Math.abs(Math.log(f)) >= 0.01) bigShift.set(s.symbol, { t: clock.t, f }); return sf(s, f); };
  const sv = g.ex.startVola.bind(g.ex);
  g.ex.startVola = (s, reason, mult, info) => {
    if (!s.volaEndsAt && !s.delisted) {
      if (s.kind === 'stock') halts++;
      const sh = bigShift.get(s.symbol);
      haltLog.push({ day: g.day, kind: s.kind, sym: s.symbol, why: info?.kind ?? 'sonst', bot: info?.bot ?? '-', news: !!sh && clock.t - sh.t <= 5 * 60_000,
        dev: info?.px && info?.last ? info.px / info.last - 1 : null, devRef: info?.px && info?.ref ? info.px / info.ref - 1 : null, streak: s.volaStreak ?? 0,
        devMid: info?.px && info?.mid ? info.px / info.mid - 1 : null,
        ...(J.dump ? { t: clock.t, imp: s.imp, qd: s.qd, hDay: s.hDay, hx: s.hx, volMkt: g.econ.volMkt(), fairLast: s.fair / s.last - 1, ask: s.book.bestAsk(), bid: s.book.bestBid(), last: s.last, fair: s.fair, nAsk: s.book.asks.length, nBid: s.book.bids.length } : {}) });
    }
    return sv(s, reason, mult, info);
  };
  // Minutenrenditen je Anlageklasse (letzter Kurs je Handelsminute) und Sprünge des Lagerabschlags des Market Makers
  const { mmSkew } = await import('../src/bots.js');
  const minRet = {}, minRetMid = {}, symRet = {}, skewJump = {}, prevMin = new Map(), prevSkew = new Map();
  let lastMinute = null;
  const stocks = () => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted);
  if (J.start === 'live') {
    g.macro.sentiment = -0.58;
    g.macro.gdp = -0.5;
    for (const [k, v] of Object.entries(LIVE_MOOD)) if (k in g.macro.sectorMood) g.macro.sectorMood[k] = v;
    for (const s of stocks()) {
      const gap = LIVE_GAP[s.sector] ?? -0.2;
      const f = Math.exp(gap) * (s.fv > 0 ? s.fv : s.fair) / s.fair;
      g.econ.shiftFair(s, f);
      // Live-Zustand: Kurs liegt schon dort (kein Sprung zur Eröffnung)
      for (const k of ['last', 'prevClose', 'close', 'open']) if (s[k] > 0) s[k] *= f;
      s.qd = 0;
    }
  }
  const live = J.stream !== 'stories';
  const fd = live ? { items: liveFeed(J.seed, clock.t, J.days + 1, J.bad >= 0 && J.stream === 'live' && J.badSet ? { bad: J.bad } : {}) } : feed(J.seed, clock.t, J.days + 1, J, STORIES, SOURCES, NOISE, analyze);
  let fi = 0;
  const simEvery = (settings.news.simulatedEveryMin ?? 240) * 60_000;
  let lastSim = clock.t, n = 0;
  const tickT = J.tick ?? cfg.tickMs, tickC = cfg.tickClosedMs;
  const end = clock.t + J.days * DAY;
  const days = [];
  let prevPhase = g.market.phase, h0 = 0;
  const snap = () => {
    const gaps = stocks().map((s) => (s.fv > 0 ? s.last / s.fv - 1 : NaN));
    const moods = Object.values(g.macro.sectorMood);
    // Zerlegung: fairer Kurs gegen inneren Wert × e^Fehlbewertung (Ziel der Rückkehr) und letzter Kurs gegen fairen Kurs
    const fairGap = median(stocks().map((s) => Math.log(s.fair / (s.fv * Math.exp(s.mis ?? 0)))));
    const lastGap = median(stocks().map((s) => Math.log(s.last / s.fair)));
    return { day: g.day, idx: g.index().value, gapMed: median(gaps), gapAbs: median(gaps.map(Math.abs)), fairGap, lastGap, gapMin: Math.min(...gaps.filter(Number.isFinite)), gapMax: Math.max(...gaps.filter(Number.isFinite)),
      sent: g.macro.sentiment, moodMean: mean(moods), moodMin: Math.min(...moods), moodMax: Math.max(...moods), halts: halts - h0,
      mmInvMed: median(stocks().map((s) => s.mmInv ?? 0)), hDayMed: median(stocks().map((s) => s.hDay ?? 1)), hDayP90: pctl(stocks().map((s) => s.hDay ?? 1), 0.9),
      hxP90: pctl(stocks().map((s) => Math.exp(s.hx ?? 0)), 0.9), volMkt: g.econ.volMkt?.() ?? 1,
      spread: Object.fromEntries(['stock', 'bond', 'commodity', 'fx', 'etf'].map((k) => [k, median([...g.stocks.values()].filter((s) => s.kind === k && !s.delisted).map((s) => { const a = s.book.bestAsk(), b = s.book.bestBid(); return a && b ? (a - b) / ((a + b) / 2) : NaN; }))])),
      vRatio: median(stocks().map((s) => (s.hDay ?? 1) * Math.exp(s.hx ?? 0) * (g.econ.volMkt?.() ?? 1))) };
  };
  const start = snap();
  while (clock.t < end) {
    clock.t += g.market.phase !== 'closed' ? tickT : tickC;
    while (fi < fd.items.length && fd.items[fi].ts <= clock.t) {
      const it = fd.items[fi++];
      try {
        if (live) g.addNews({ id: it.key, title: it.title, source: 'Wirtschaft', url: null, real: true, weight: 1, sentiment: it.sentiment, sectors: it.sectors, ts: clock.t, analysis: it.analysis });
        else { const src = SOURCES[it.src]; g.addNews(newsItem({ key: it.key, title: it.title, link: null }, analyze(it.title), { name: src.name, weight: src.weight }, false)); }
      } catch (e) { /* egal */ }
    }
    if (simEvery > 0 && clock.t - lastSim >= simEvery) { lastSim = clock.t; g.addNews(simulatedNews()); }
    g.tick(); g.ex.pendingTrades.length = 0; g.drainChanged();
    const minute = Math.floor(clock.t / 60_000);
    if (g.market.phase === 'continuous' && minute !== lastMinute) {
      lastMinute = minute;
      for (const s of g.stocks.values()) {
        if (s.delisted || !(s.last > 0) || s.allDay) continue;
        const p = prevMin.get(s.symbol);
        // nur innerhalb desselben Handelstags (keine Eröffnungslücke) und ohne laufende Unterbrechung
        // Mitte des Buchs (Geld/Brief): ohne das Springen des letzten Preises zwischen Geld und Brief
        const a = s.book.bestAsk(), b = s.book.bestBid(), mid = a && b ? (a + b) / 2 : null;
        if (p && p.day === g.day && !s.volaEndsAt && !p.halt) {
          const r = Math.log(s.last / p.px);
          (minRet[s.kind] ??= []).push(r);
          (symRet[s.symbol] ??= []).push(r);
          if (mid && p.mid) (minRetMid[s.kind] ??= []).push(Math.log(mid / p.mid));
        }
        prevMin.set(s.symbol, { px: s.last, mid, day: g.day, halt: !!s.volaEndsAt });
        const k = mmSkew(s), q = prevSkew.get(s.symbol);
        if (q != null && q.day === g.day) (skewJump[s.kind] ??= []).push(Math.abs(k - q.k));
        prevSkew.set(s.symbol, { k, day: g.day });
      }
    }
    if (++n % 500 === 0) await new Promise((r) => setImmediate(r));
    const ph = g.market.phase;
    if (prevPhase === 'continuous' && ph !== 'continuous') { days.push(snap()); h0 = halts; }
    prevPhase = ph;
  }
  try { store.close(); } catch { /* egal */ }
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  // Minutenrenditen je Klasse: Standardabweichung, 99,9-%-Quantil und die fünf größten Beträge; Lagerabschlag: größte Sprünge
  const q = (a, p) => { const x = a.map(Math.abs).sort((u, v) => u - v); return x.length ? x[Math.min(x.length - 1, Math.floor(p * x.length))] : NaN; };
  const minStats = Object.fromEntries(Object.entries(minRet).map(([k, a]) => [k, { n: a.length, sd: sd(a), p999: q(a, 0.999), top: a.map(Math.abs).sort((u, v) => v - u).slice(0, 5) }]));
  const midStats = Object.fromEntries(Object.entries(minRetMid).map(([k, a]) => [k, { n: a.length, sd: sd(a), p999: q(a, 0.999), top: a.map(Math.abs).sort((u, v) => v - u).slice(0, 5) }]));
  const symTop = Object.entries(symRet).map(([sym, a]) => { const s = g.stocks.get(sym); const ak = s.book.bestAsk(), bk = s.book.bestBid();
    return { sym, kind: s.kind, sd: sd(a), max: a.reduce((u, v) => Math.max(u, Math.abs(v)), 0), vol: s.vol, liq: s.liq ?? 1, spread: ak && bk ? (ak - bk) / ((ak + bk) / 2) : null, px: s.last }; })
    .sort((x, y) => y.sd - x.sd).slice(0, 12);
  const skewStats = Object.fromEntries(Object.entries(skewJump).map(([k, a]) => [k, { p99: q(a, 0.99), max: a.reduce((u, v) => Math.max(u, v), 0) }]));
  const mmInv = Object.fromEntries(['stock', 'commodity', 'fx', 'bond'].map((k) => [k, median([...g.stocks.values()].filter((s) => s.kind === k && !s.delisted && s.shares > 0).map((s) => Math.abs(s.mmInv ?? 0) / s.shares))]));
  if (J.dump) fs.writeFileSync(`${J.dump}-${J.seed}.json`, JSON.stringify(haltLog));
  return { seed: J.seed, start, days, w10: [...INDEX_SYMBOLS].length, tone: g.newsBudget?.view(clock.t)?.tone ?? {}, haltLog, minStats, midStats, symTop, skewStats, mmInv };
}

if (process.env.SPIRALE_JOB) {
  job(JSON.parse(process.env.SPIRALE_JOB)).then((r) => { process.send(r); setTimeout(() => process.exit(0), 50); })
    .catch((e) => { console.error(e); process.send({ failed: String(e?.stack ?? e) }); setTimeout(() => process.exit(1), 50); });
} else {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const seeds = Number(get('--seeds', 2)), seed0 = Number(get('--seed', 1));
  const base = { stream: get('--stream', 'live'), badSet: a.includes('--bad'), days: Number(get('--days', 21)), bad: Number(get('--bad', 0.75)), stories: Number(get('--stories', 8)), start: get('--start', 'live'),
    set: JSON.parse(get('--set', '{}')), tick: Number(get('--tick', 10_000)), dump: get('--dump', null), verbose: a.includes('--verbose') };
  const t0 = performance.now();
  const res = await Promise.all(Array.from({ length: seeds }, (_, i) => new Promise((resolve) => {
    const c = fork(SELF, [], { env: { ...process.env, SPIRALE_JOB: JSON.stringify({ ...base, seed: seed0 + i }) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
    let got = null;
    c.on('message', (m) => { got = m; });
    c.on('exit', () => resolve(got ?? { failed: 'kein Ergebnis' }));
  })));
  const pc = (x, d = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)} %` : '–');
  console.log(`Abwärtsspirale: ${base.days} Kalendertage, Start ${base.start}, Nachrichtenlage ${base.stream === 'stories' ? `Geschichten (schlecht ${pc(base.bad, 0)}, ${base.stories} je Tag)` : `wie live${base.badSet ? ` (schlecht ${pc(base.bad, 0)})` : ''}`}, set ${JSON.stringify(base.set)}, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  const agg = { ret: [], vol: [], hpd: [], gap0: [], gap1: [], sent: [], mood: [], vr: [], all: [], gapAbs: [], minMax: {}, minP: {}, minSd: {}, midMax: {}, midP: {}, midSd: {}, skew: {} };
  for (const r of res) {
    if (r.failed) { console.log(`Seed ? fehlgeschlagen: ${r.failed}`); continue; }
    const D = r.days, idx = [r.start.idx, ...D.map((d) => d.idx)];
    const lr = idx.slice(1).map((x, i) => Math.log(x / idx[i]));
    const ret = idx.at(-1) / idx[0] - 1, vol = sd(lr), hpd = mean(D.map((d) => d.halts));
    console.log(`Seed ${r.seed}: WIBO-10 ${idx[0].toFixed(0)} → ${idx.at(-1).toFixed(0)} (${pc(ret)}), Tagesvola ${pc(vol, 2)}, Unterbrechungen/Tag ${hpd.toFixed(1)}, ` +
      `Median Kurs/innerer Wert − 1 ${pc(r.start.gapMed)} → ${pc(D.at(-1).gapMed)} (min ${pc(D.at(-1).gapMin)}, max ${pc(D.at(-1).gapMax)}), Stimmung ${r.start.sent.toFixed(2)} → ${D.at(-1).sent.toFixed(2)}, ` +
      `Branchen Ø ${D.at(-1).moodMean.toFixed(2)} [${D.at(-1).moodMin.toFixed(2)}…${D.at(-1).moodMax.toFixed(2)}], MM-Bestand Median ${D.at(-1).mmInvMed.toFixed(0)}`);
    console.log(`   je Tag Index: ${D.map((d) => d.idx.toFixed(0)).join(' ')}`);
    console.log(`   je Tag fair/Ziel: ${D.map((d) => (d.fairGap * 100).toFixed(1)).join(' ')} · Kurs/fair: ${D.map((d) => (d.lastGap * 100).toFixed(1)).join(' ')}`);
    console.log(`   je Tag Abweichung: ${D.map((d) => (d.gapMed * 100).toFixed(0)).join(' ')} · Stimmung: ${D.map((d) => d.sent.toFixed(2)).join(' ')} · Halts: ${D.map((d) => d.halts).join(' ')}`);
    console.log(`   je Tag hDay Median/p90: ${D.map((d) => `${d.hDayMed.toFixed(1)}/${d.hDayP90.toFixed(1)}`).join(' ')} · e^hx p90: ${D.map((d) => d.hxP90.toFixed(1)).join(' ')} · Markt-Vola: ${D.map((d) => d.volMkt.toFixed(2)).join(' ')}`);
    console.log(`   Spanne Geld/Brief (Median je Klasse, Tagesende): ${Object.keys(D.at(-1).spread).map((k) => `${k} ${pc(median(D.map((d) => d.spread[k])), 2)}`).join(', ')}`);
    console.log(`   Grundton am Ende: ${JSON.stringify(r.tone)}`);
    // Unterbrechungen aller Werte: je Klasse, Art, Auslöser, mit/ohne Neubewertung kurz vorher
    const H = r.haltLog, nD = D.length;
    const by = (f) => Object.entries(H.reduce((a, h) => ({ ...a, [f(h)]: (a[f(h)] ?? 0) + 1 }), {})).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(v / nD).toFixed(2)}`).join(', ');
    console.log(`   Unterbrechungen alle Werte/Tag ${(H.length / nD).toFixed(2)} · Klasse: ${by((h) => h.kind)} · Art: ${by((h) => h.why)} · Auslöser: ${by((h) => h.bot)} · Neubewertung ≤ 5 min vorher: ${by((h) => (h.news ? 'ja' : 'nein'))} · Folge: ${by((h) => (h.streak ? 'ja' : 'nein'))}`);
    console.log(`   Minutenrenditen (Std. / 99,9 % / größte): ${Object.entries(r.minStats).map(([k, m]) => `${k} ${pc(m.sd, 3)} / ${pc(m.p999, 2)} / ${m.top.map((x) => (x * 100).toFixed(2)).join(' ')}`).join(' · ')}`);
    console.log(`   Minutenrenditen der Mitte (Std. / 99,9 % / größte): ${Object.entries(r.midStats).map(([k, m]) => `${k} ${pc(m.sd, 3)} / ${pc(m.p999, 2)} / ${m.top.map((x) => (x * 100).toFixed(2)).join(' ')}`).join(' · ')}`);
    if (base.verbose) console.log(`   unruhigste Werte (Minuten, letzter Preis): ${r.symTop.map((x) => `${x.sym}(${x.kind}) Std ${pc(x.sd, 3)} max ${pc(x.max, 2)} vol ${x.vol} liq ${x.liq} Spanne ${pc(x.spread, 2)} Kurs ${x.px}`).join(' · ')}`);
    console.log(`   Lagerabschlag, Sprung je Minute (99 % / größter): ${Object.entries(r.skewStats).map(([k, m]) => `${k} ${pc(m.p99, 3)} / ${pc(m.max, 3)}`).join(' · ')} · MM-Bestand ÷ Stückzahl (Median): ${Object.entries(r.mmInv).map(([k, v]) => `${k} ${pc(v, 3)}`).join(', ')}`);
    agg.all.push(H.length / nD); agg.gapAbs.push(median(D.map((d) => d.gapAbs)));
    for (const [k, m] of Object.entries(r.midStats)) { (agg.midMax[k] ??= []).push(m.top[0]); (agg.midP[k] ??= []).push(m.p999); (agg.midSd[k] ??= []).push(m.sd); }
    for (const [k, m] of Object.entries(r.minStats)) { (agg.minMax[k] ??= []).push(m.top[0]); (agg.minP[k] ??= []).push(m.p999); (agg.minSd[k] ??= []).push(m.sd); }
    for (const [k, m] of Object.entries(r.skewStats)) (agg.skew[k] ??= []).push(m.max);
    agg.ret.push(ret); agg.vol.push(vol); agg.hpd.push(hpd); agg.gap0.push(r.start.gapMed); agg.gap1.push(D.at(-1).gapMed); agg.sent.push(D.at(-1).sent); agg.mood.push(D.at(-1).moodMean); agg.vr.push(mean(D.map((d) => d.vRatio)));
  }
  console.log(`Mittel: Rendite ${pc(mean(agg.ret))}, Tagesvola ${pc(mean(agg.vol), 2)}, Unterbrechungen/Tag ${mean(agg.hpd).toFixed(1)}, Abweichung ${pc(mean(agg.gap0))} → ${pc(mean(agg.gap1))}, ` +
    `Stimmung Ende ${mean(agg.sent).toFixed(2)}, Branchen Ø ${mean(agg.mood).toFixed(2)}, Vola-Faktor ${mean(agg.vr).toFixed(2)}`);
  console.log(`Mittel: Unterbrechungen alle Werte/Tag ${mean(agg.all).toFixed(2)}, Median |Kurs/innerer Wert − 1| ${pc(mean(agg.gapAbs))}`);
  console.log(`Mittel Minutenrenditen je Klasse (Std. / 99,9 % / größte): ${Object.keys(agg.minMax).map((k) => `${k} ${pc(mean(agg.minSd[k]), 3)} / ${pc(mean(agg.minP[k]), 2)} / ${pc(Math.max(...agg.minMax[k]), 2)}`).join(' · ')}`);
  console.log(`Mittel Minutenrenditen der Mitte (Std. / 99,9 % / größte): ${Object.keys(agg.midMax).map((k) => `${k} ${pc(mean(agg.midSd[k]), 3)} / ${pc(mean(agg.midP[k]), 2)} / ${pc(Math.max(...agg.midMax[k]), 2)}`).join(' · ')}`);
  console.log(`Größter Sprung des Lagerabschlags je Minute: ${Object.entries(agg.skew).map(([k, a]) => `${k} ${pc(Math.max(...a), 3)}`).join(' · ')}`);
}
