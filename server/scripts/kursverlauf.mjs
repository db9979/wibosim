// Messlauf Kursverlauf (docs/BALANCING.md, Abschnitt 60): stilisierte Fakten der Aktienkurse mit festem Zufall je Seed.
//
// Zeitraffer (--mode fast, Standard): Echtzeit-Presets (252 Handelstage, Quartal 63), Uhr im Zeitraffer (Handelstag = 60 s,
// Takt 1 s) wie scripts/balance-years.mjs, Standardwerte des Servers, simulierte Meldungen, alle Konzernereignisse.
// Ausgewertet aus Tagesschlüssen (Totalrendite, Splittage ausgelassen):
//   Volatilität (Median der Einzelwerte, WIBO-10), mittlere Paarkorrelation (gleiche/andere Branche), erster Eigenwert,
//   ACF(|r|) Lag 1/5/20 (Einzelwerte, Index), Leverage corr(r_t, |r_t+1|), Index-Schiefe und -Kurtosis, Varianzquotient VR(60)
//   der idiosynkratischen Rendite, Ø relative Varianz (hDay), planbarer Gewinn aus der Rückkehr zum inneren Wert
//   (Long-Short-Quintile nach log(innerer Wert/Kurs), nach log(Kursziel/Kurs) und 20-Tage-Umkehr; Sharpe p. a. vor Kosten),
//   Kennzahlen der Analystenziele (Streuung, Aufschlag, Anteil Kaufen, Trägheit, Anpassung an die Kursbewegung).
//
// Echtzeit (--mode real): echter Kalender, Handel im 2-s-Takt (--tick), sonst 10 s; nach einem groben Vorlauf über die
// Berichtssaison (--warm Kalendertage) Minutenreihen der Market-Maker-Mitte und des Umsatzes:
//   Eröffnungslücke (Varianzanteil, |Lücke| Werktag/Montag, Korrelation mit dem Tagesverlauf), Intraday-U-Form von
//   Volatilität und Umsatz (erste/letzte halbe Stunde gegenüber Mittag), realisierte Varianz aus Minutenrenditen gegenüber
//   der Tagesvarianz (Rauschen aus dem Kursimpuls der Bots), Mittel |imp|.
//
//   node scripts/kursverlauf.mjs [--mode fast|real] [--days 250] [--seeds 3] [--seed 1] [--jobs 3] [--set '{"volCore":0.5}'] [--json out.json]
//   node scripts/kursverlauf.mjs --mode real --days 7 --warm 12 --seeds 2
import { fork } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url);

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ====================================================================== Statistik
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
export const sd = (a) => { if (a.length < 2) return NaN; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
export const quant = (a, q) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return NaN; const i = (s.length - 1) * q; const lo = Math.floor(i); return s[lo] + (s[Math.min(s.length - 1, lo + 1)] - s[lo]) * (i - lo); };
export const median = (a) => quant(a, 0.5);
/** Lagerabschlag des Market Makers über alle Aktien am Ende eines Laufs: Mittel |Abschlag| und Anteil an der Grenze (0,4 %) */
function mmState(g, mmSkew) {
  const sk = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted).map((s) => Math.abs(mmSkew(s)));
  return { mmSkewMean: mean(sk), mmCapShare: sk.filter((x) => x >= 0.004 - 1e-9).length / Math.max(1, sk.length) };
}
export function corr(a, b) {
  const n = Math.min(a.length, b.length); let sa = 0, sb = 0, k = 0;
  for (let i = 0; i < n; i++) if (Number.isFinite(a[i]) && Number.isFinite(b[i])) { sa += a[i]; sb += b[i]; k++; }
  if (k < 3) return NaN;
  const ma = sa / k, mb = sb / k; let c = 0, va = 0, vb = 0;
  for (let i = 0; i < n; i++) if (Number.isFinite(a[i]) && Number.isFinite(b[i])) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; }
  return va > 0 && vb > 0 ? c / Math.sqrt(va * vb) : NaN;
}
const acf = (x, lag) => corr(x.slice(0, -lag), x.slice(lag));
function moments(x) {
  const v = x.filter(Number.isFinite), m = mean(v), s = sd(v);
  return { skew: mean(v.map((y) => ((y - m) / s) ** 3)), kurt: mean(v.map((y) => ((y - m) / s) ** 4)) };
}
/** Varianzquotient mit überlappenden Summen, erwartungstreu nach Lo/MacKinlay (bei unabhängigen Renditen 1 auch für kurze Reihen) */
function vr(x, q) {
  const v = x.filter(Number.isFinite), n = v.length;
  if (n < q * 3) return NaN;
  const m = mean(v), va = v.reduce((a, y) => a + (y - m) ** 2, 0) / (n - 1);
  let sc = 0;
  for (let i = 0; i + q <= n; i++) { let s = 0; for (let j = i; j < i + q; j++) s += v[j] - m; sc += s * s; }
  return sc / (q * (n - q + 1) * (1 - q / n)) / va;
}
/** erster Eigenwert der Korrelationsmatrix (Potenzmethode), Anteil an der Spur */
function firstEigenShare(R) {
  const n = R.length; let v = new Array(n).fill(1 / Math.sqrt(n)), lam = 0;
  for (let it = 0; it < 200; it++) {
    const w = R.map((row) => row.reduce((a, x, j) => a + x * v[j], 0));
    const nr = Math.sqrt(w.reduce((a, x) => a + x * x, 0));
    lam = nr; v = w.map((x) => x / nr);
  }
  return lam / n;
}
/** Long-Short-Quintile: Signal je Tag (höher = kaufen), Haltedauer h Tage, nicht überlappend; Sharpe p. a. und Überrendite des oberen Quintils */
function quintileLS(dates, sig, fwd, h = 5) {
  const ls = [], top = [];
  for (let t = 0; t + h < dates; t += h) {
    const xs = [];
    for (const k of Object.keys(sig)) {
      const s = sig[k][t], r = fwd[k]?.[t];
      if (Number.isFinite(s) && Number.isFinite(r)) xs.push([s, r]);
    }
    if (xs.length < 20) continue;
    xs.sort((a, b) => a[0] - b[0]);
    const q = Math.floor(xs.length / 5);
    const lo = mean(xs.slice(0, q).map((x) => x[1])), hi = mean(xs.slice(-q).map((x) => x[1])), all = mean(xs.map((x) => x[1]));
    ls.push(hi - lo); top.push(hi - all);
  }
  const ann = 252 / h;
  return { sharpe: (mean(ls) / sd(ls)) * Math.sqrt(ann), lsPa: mean(ls) * ann, topPa: mean(top) * ann, n: ls.length };
}

// ====================================================================== Kindprozess: Zeitraffer
async function setup(job, mode) {
  Math.random = mulberry32(job.seed * 7919 + 17);
  process.env.TIME_MODE = 'realtime';
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kv-'));
  const { settings } = await import('../src/settings.js');
  const { SERVER_DEFAULTS } = await import('./cryptovol.mjs');
  settings.news.enabled = false;
  const presetNewsMin = settings.news.simulatedEveryMin;
  // Standardwerte des laufenden Servers (NODE_ENV=test schaltet einige sonst ab)
  Object.assign(settings.game, SERVER_DEFAULTS, {
    npcProducts: true, rivalsLlm: false, rivalsChat: false, popLlm: false,
    turboEvening: 0, openGapNewsCap: 0.06,
  });
  // Kursverlauf (Abschnitt 60): Werte des Servers, die in Tests sonst neutral stehen (auf dem alten Stand wirkungslos)
  Object.assign(settings.game, { botImpactScale: 0.1, weekendStockVol: 0.15 });   // Abschnitt 62: 0,1 (vorher 0,35)
  if (mode === 'fast') {
    const dayMs = 60_000;
    Object.assign(settings.game, { timeMode: 'turbo', dayMs, tickMs: 1000, candleMs: 2000, volAuctionSec: 3, billVoteMin: dayMs / 60_000 / 1.4, seasonDays: 65 });
    settings.news.simulatedEveryMin = presetNewsMin > 0 ? (dayMs / 60_000) / ((24 * 60 * 1.4) / presetNewsMin) : 0;
  }
  for (const [k, v] of Object.entries(job.overrides ?? {})) settings.game[k] = v;
  if (job.noNews) settings.news.simulatedEveryMin = 0;
  const { Store } = await import('../src/store.js');
  const { Game } = await import('../src/game.js');
  const { simulatedNews } = await import('../src/news.js');
  const { INDEX_SYMBOLS } = await import('../src/world.js');
  const { zonedTs } = await import('../src/calendar.js');
  const { mmSkew } = await import('../src/bots.js');
  return { settings, Store, Game, simulatedNews, INDEX_SYMBOLS, zonedTs, mmSkew };
}

async function fastJob(job) {
  const clock = { t: Date.UTC(2027, 0, 4, 8, 0) };
  Date.now = () => clock.t;
  const { settings, Store, Game, simulatedNews, INDEX_SYMBOLS, mmSkew } = await setup(job, 'fast');
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  const cfg = settings.game;
  const simEvery = settings.news.simulatedEveryMin * 60_000;
  let lastSim = clock.t, lastDay = g.day, ticks = 0, opens = null, snap = null;
  const rows = [];   // je Handelstag: { idx, px: { sym: [open, close, adjPrevStart, fv, fair, target, hDay, splitF, mis, buy, disp] } }
  const meta = {}, dbg = {};
  let hSum = 0, hN = 0;
  while (rows.length < job.days) {
    clock.t += cfg.tickMs;
    if (simEvery > 0 && clock.t - lastSim >= simEvery) { lastSim = clock.t; g.addNews(simulatedNews()); }
    g.tick();
    g.ex.pendingTrades.length = 0;
    g.drainChanged();
    if (++ticks % 300 === 0) await new Promise((r) => setImmediate(r));
    if (g.market.phase === 'continuous') {
      if (!opens) { opens = {}; for (const s of g.stocks.values()) if (s.kind === 'stock' && !s.delisted) opens[s.symbol] = s.last; }
      snap = null;
    } else if (opens && !snap && g.market.phase !== 'continuous') {
      // Schluss des fortlaufenden Handels: innerer Wert, fairer Kurs und Kursziel
      snap = {};
      for (const s of g.stocks.values()) {
        if (s.kind !== 'stock' || s.delisted) continue;
        const a = s.fund?.analysts;
        const ts = a?.ratings?.map((r) => Math.log(r.target)).filter(Number.isFinite) ?? [];
        snap[s.symbol] = [s.prevClose, s.splitF ?? 1, s.fv, s.fair, a?.target ?? null, s.hDay ?? 1, s.mis ?? 0, a ? a.buy / 8 : null, ts.length > 2 ? sd(ts) : null];
        if (job.raw) {
          // Zerlegung des inneren Werts (nur Rohdaten für Diagnosen): Konsens, dauerhafte Teile, Ausblick, Erwartungen
          const f = s.fund ?? {}, ctx = g.econ.ctx();
          (dbg[s.symbol] ??= []).push([g.day, f.consensus, f.nLog ?? 0, f.rwLog ?? 0, f.evLog ?? 0, f.gdLog ?? 0, f.wLog ?? 0, ctx.outlook?.[s.sector] ?? 1, ctx.expect?.[s.sector] ?? 1, ctx.discRate, s.fair, s.fv, s.mis ?? 0]);
        }
        hSum += (s.hDay ?? 1) * (g.econ.volMkt?.() ?? 1); hN++;
      }
    }
    if (g.day !== lastDay) {
      lastDay = g.day;
      if (!opens || !snap) { opens = null; continue; }
      const px = {};
      for (const s of g.stocks.values()) {
        if (s.kind !== 'stock' || s.delisted || !snap[s.symbol]) continue;
        meta[s.symbol] ??= { sector: s.sector, w10: INDEX_SYMBOLS.has(s.symbol) };
        const [pc, sf, ...rest] = snap[s.symbol], sfNow = s.splitF ?? 1;
        px[s.symbol] = [(opens[s.symbol] ?? NaN) * sf, (s.close ?? s.last) * sfNow, pc * sf, ...rest, sf, sfNow];
      }
      rows.push({ idx: g.index().value, vx: g.macro.volX ?? null, px });
      opens = null; snap = null;
    }
  }
  const mm = mmState(g, mmSkew);
  try { store.close(); } catch { /* egal */ }
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  return { seed: job.seed, rows, meta, hMean: hSum / Math.max(1, hN), mm, ...(job.raw ? { dbg } : {}) };
}

/** Kennzahlen eines Zeitraffer-Laufs */
export function analyzeFast({ rows, meta, hMean, mm }) {
  const syms = Object.keys(meta);
  const D = rows.length;
  // Eintrag d: px = [Eröffnung, Schluss, Vortagesschluss (bereinigt um die Dividende von d), innerer Wert, fairer Kurs, Kursziel,
  // hDay, Fehlbewertung, Anteil Kaufen, Streuung der Ziele, Splitfaktor am Handelsende, Splitfaktor nach der Schlussauktion]
  const R = {}, G = {}, FV = {}, TG = {}, F5 = {}, P20 = {}, CL = {};
  for (const k of syms) {
    R[k] = new Array(D).fill(NaN); G[k] = new Array(D).fill(NaN); FV[k] = new Array(D).fill(NaN); TG[k] = new Array(D).fill(NaN); CL[k] = new Array(D).fill(NaN);
    for (let d = 1; d < D; d++) {
      const a = rows[d].px[k], b = rows[d - 1].px[k];
      if (!a || !b || a[10] !== a[11] || a[10] !== b[11]) continue;   // Split
      const r = Math.log(a[1] / a[2]);
      if (Number.isFinite(r) && Math.abs(r) < 0.5) { R[k][d] = r; G[k][d] = Math.log(a[0] / a[2]); }
      CL[k][d] = a[1];
      // innerer Wert und Kursziel stehen ohne Splitfaktor: gegen den unbereinigten Schluss rechnen
      const raw = a[1] / a[11];
      FV[k][d] = Math.log(a[3] / raw);
      if (a[5] > 0) TG[k][d] = Math.log(a[5] / raw);
    }
    // Vorwärtsrendite 5 Tage ab Schluss d und Rendite der letzten 20 Tage
    F5[k] = new Array(D).fill(NaN); P20[k] = new Array(D).fill(NaN);
    for (let d = 0; d < D; d++) {
      let s = 0, ok = true;
      for (let j = d + 1; j <= d + 5; j++) { if (j >= D || !Number.isFinite(R[k][j])) { ok = false; break; } s += R[k][j]; }
      if (ok) F5[k][d] = s;
      if (d >= 20) { let p = 0, ok2 = true; for (let j = d - 19; j <= d; j++) { if (!Number.isFinite(R[k][j])) { ok2 = false; break; } p += R[k][j]; } if (ok2) P20[k][d] = -p; }
    }
  }
  const idxR = rows.map((r, d) => (d ? Math.log(r.idx / rows[d - 1].idx) : NaN)).slice(1);
  const vols = syms.map((k) => sd(R[k].filter(Number.isFinite)) * Math.sqrt(252)).filter(Number.isFinite);
  // Wochenschwankung: nicht überlappende 5-Tage-Summen, annualisiert (Median der Einzelwerte, Index)
  const wk = (r) => { const o = []; for (let d = 1; d + 5 <= r.length; d += 5) { const x = r.slice(d, d + 5); if (x.every(Number.isFinite)) o.push(x.reduce((a, y) => a + y, 0)); } return o; };
  const wkVols = syms.map((k) => sd(wk(R[k])) * Math.sqrt(252 / 5)).filter(Number.isFinite);
  const idxWk = []; for (let d = 0; d + 5 <= idxR.length; d += 5) idxWk.push(idxR.slice(d, d + 5).reduce((a, y) => a + y, 0));
  // vollständige Reihen für Korrelationen
  const full = syms.filter((k) => R[k].slice(1).every(Number.isFinite));
  const n = full.length, Rm = [];
  for (let i = 0; i < n; i++) { Rm.push([]); for (let j = 0; j < n; j++) Rm[i].push(i === j ? 1 : (j < i ? Rm[j][i] : corr(R[full[i]].slice(1), R[full[j]].slice(1)))); }
  const same = [], other = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) (meta[full[i]].sector === meta[full[j]].sector ? same : other).push(Rm[i][j]);
  // Marktfaktor: gleichgewichtetes Mittel; idiosynkratisch = r − β·m
  const mk = [];
  for (let d = 1; d < D; d++) { const xs = syms.map((k) => R[k][d]).filter(Number.isFinite); mk.push(xs.length ? mean(xs) : NaN); }
  const vrIdio = [], vrRaw = [], acf1 = [], acf5 = [], acf20 = [], lev = [], r2 = [];
  for (const k of syms) {
    const r = R[k].slice(1);
    if (r.filter(Number.isFinite).length < 120) continue;
    const pairs = r.map((x, i) => [x, mk[i]]).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
    const mx = mean(pairs.map((p) => p[1])), my = mean(pairs.map((p) => p[0]));
    const b = pairs.reduce((a, p) => a + (p[1] - mx) * (p[0] - my), 0) / pairs.reduce((a, p) => a + (p[1] - mx) ** 2, 0);
    const res = r.map((x, i) => (Number.isFinite(x) && Number.isFinite(mk[i]) ? x - b * mk[i] : NaN));
    const cc = corr(r, mk); r2.push(cc * cc);
    vrIdio.push(vr(res, 60)); vrRaw.push(vr(r, 60));
    const ab = r.map((x) => (Number.isFinite(x) ? Math.abs(x) : NaN));
    acf1.push(acf(ab, 1)); acf5.push(acf(ab, 5)); acf20.push(acf(ab, 20));
    lev.push(corr(r.slice(0, -1), ab.slice(1)));
  }
  const iab = idxR.map(Math.abs);
  const im = moments(idxR);
  const sig = (M) => Object.fromEntries(syms.map((k) => [k, M[k]]));
  // Analysten: Trägheit (Anteil Tage mit unverändertem Ziel), Anpassung an die Kursbewegung über 20 Tage
  const tgtBeta = [], unchanged = [], buy = [], disp = [], prem = [];
  for (const k of syms) {
    const xs = [], ys = [];
    for (let d = 20; d < D; d++) {
      const a = rows[d].px[k], b = rows[d - 20].px[k];
      if (!a || !b || a[10] !== b[10] || !(a[5] > 0) || !(b[5] > 0)) continue;
      xs.push(Math.log(a[1] / b[1])); ys.push(Math.log((a[5] * a[11]) / (b[5] * b[11])));
    }
    if (xs.length > 50) { const mx = mean(xs), my = mean(ys); tgtBeta.push(xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / xs.reduce((a, x) => a + (x - mx) ** 2, 0)); }
    let same0 = 0, tot = 0;
    for (let d = 1; d < D; d++) { const a = rows[d].px[k], b = rows[d - 1].px[k]; if (a && b && a[5] > 0 && b[5] > 0) { tot++; if (a[5] === b[5]) same0++; } }
    if (tot) unchanged.push(same0 / tot);
    for (let d = 0; d < D; d++) { const a = rows[d].px[k]; if (a && Number.isFinite(a[8])) buy.push(a[8]); if (a && Number.isFinite(a[9])) disp.push(a[9]); if (a && a[5] > 0) prem.push(Math.log((a[5] * a[11]) / a[1])); }
  }
  // Herdenverhalten: mittlere Korrelation der Zielabstände log(Ziel/Kurs) zwischen den Häusern lässt sich aus den Tagesdaten
  // nicht ablesen – Ersatz: Anteil der Streuung, der allen Häusern gemeinsam ist, steckt in disp (Streuung der 8 Ziele).
  const gapsVar = [], intraVar = [];
  for (const k of syms) for (let d = 1; d < D; d++) if (Number.isFinite(G[k][d]) && Number.isFinite(R[k][d])) { gapsVar.push(G[k][d]); intraVar.push(R[k][d] - G[k][d]); }
  return {
    days: D, nStocks: syms.length, nFull: n,
    // Jahresrendite (Kurs, log.): WIBO-10 und Median der Aktien mit vollständiger Reihe; größter Rückschlag des WIBO-10
    idxRet: Math.log(rows[D - 1].idx / rows[0].idx), retMed: median(full.map((k) => R[k].slice(1).reduce((a, x) => a + x, 0))),
    idxDd: (() => { let pk = -Infinity, dd = 0; for (const r of rows) { pk = Math.max(pk, r.idx); dd = Math.min(dd, r.idx / pk - 1); } return dd; })(),
    volMed: median(vols), vol10: quant(vols, 0.1), vol90: quant(vols, 0.9), wkVolMed: median(wkVols), idxWkVol: sd(idxWk) * Math.sqrt(252 / 5),
    idxVol: sd(idxR) * Math.sqrt(252), idxSkew: im.skew, idxKurt: im.kurt,
    pairCorr: mean([...same, ...other]), pairSame: mean(same), pairOther: mean(other), eig1: n > 5 ? firstEigenShare(Rm) : NaN, r2Med: median(r2),
    acfAbs1: median(acf1), acfAbs5: median(acf5), acfAbs20: median(acf20), idxAcfAbs1: acf(iab, 1), idxAcfAbs5: acf(iab, 5),
    levStock: median(lev), levIdx: corr(idxR.slice(0, -1), iab.slice(1)), idxAcf1: acf(idxR, 1),
    vr60: mean(vrRaw.filter(Number.isFinite)), vr60Idio: mean(vrIdio.filter(Number.isFinite)), hMean,
    lsFv: quintileLS(D, sig(FV), F5), lsTarget: quintileLS(D, sig(TG), F5), rev20: quintileLS(D, sig(P20), F5),
    tgtBeta: median(tgtBeta), tgtUnchanged: median(unchanged), tgtBuy: mean(buy), tgtDisp: median(disp), tgtPrem: median(prem),
    gapShare: sd(gapsVar) ** 2 / (sd(gapsVar) ** 2 + sd(intraVar) ** 2), ...mm,
  };
}

// ====================================================================== Kindprozess: Echtzeit
async function realJob(job) {
  const clock = { t: 0 };
  Date.now = () => clock.t;
  const { settings, Store, Game, simulatedNews, zonedTs, mmSkew } = await setup(job, 'real');
  const cfg = settings.game, TZ = cfg.timezone;
  clock.t = zonedTs(2027, 1, 4, 7, 0, TZ);
  const store = new Store(process.env.DATA_DIR);
  store.backup = () => null;
  const g = new Game({ store, now: () => clock.t });
  const tickReal = job.tick ?? cfg.tickMs, closedReal = cfg.tickClosedMs;
  const simEvery = (settings.news.simulatedEveryMin ?? 240) * 60_000;
  let lastSim = clock.t, n = 0;
  const step = async (dt) => {
    clock.t += dt;
    if (simEvery > 0 && clock.t - lastSim >= simEvery) { lastSim = clock.t; g.addNews(simulatedNews()); }
    g.tick(); g.ex.pendingTrades.length = 0; g.drainChanged();
    if (++n % 500 === 0) await new Promise((r) => setImmediate(r));
  };
  if (job.warm > 0) {
    cfg.tickMs = 20_000; cfg.tickClosedMs = 60_000;
    const wEnd = clock.t + job.warm * 86_400_000;
    while (clock.t < wEnd) await step(g.market.phase !== 'closed' ? cfg.tickMs : cfg.tickClosedMs);
    cfg.tickMs = tickReal; cfg.tickClosedMs = closedReal;
  }
  const earnDays = new Set();   // "Tag:Symbol" mit Zahlen oder Gewinnwarnung
  const add = g.addNews.bind(g);
  g.addNews = (nw, apply = true) => { const id = String(nw.id ?? ''); if ((id.startsWith('earn-') || id.startsWith('warn-')) && nw.symbol) earnDays.add(`${g.day}:${nw.symbol}`); return add(nw, apply); };
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted).map((s) => s.symbol);
  const end = clock.t + job.days * 86_400_000;
  const days = [];   // { day, dow, open:{}, close:{}, prevClose:{}, mins: [{tau, mid:{}, vol:{}}] }
  let cur = null, curMin = -1, prevPhase = g.market.phase, impSum = 0, impN = 0;
  while (clock.t < end) {
    await step(g.market.phase !== 'closed' ? cfg.tickMs : cfg.tickClosedMs);
    const ph = g.market.phase;
    if (ph === 'continuous' && prevPhase !== 'continuous') {
      const st = g.clock.state();
      cur = { day: g.day, dow: new Date(clock.t).getUTCDay(), openAt: st.openAt, closeAt: st.closeAt, open: {}, prevClose: {}, close: {}, mins: [] };
      for (const k of syms) { const s = g.stocks.get(k); if (!s.delisted) { cur.open[k] = s.open ?? s.last; cur.prevClose[k] = s.prevClose; } }
      curMin = -1;
    }
    if (ph === 'continuous' && cur) {
      const m = Math.floor((clock.t - cur.openAt) / 60_000);
      if (m !== curMin) {
        curMin = m;
        const mid = {}, vol = {}, lst = {}, fr = {};
        for (const k of syms) {
          const s = g.stocks.get(k); if (s.delisted) continue;
          const b = s.book.bestBid(), a = s.book.bestAsk();
          mid[k] = b && a ? (a + b) / 2 : s.last; vol[k] = s.volume ?? 0; lst[k] = s.last; fr[k] = s.fair;
          impSum += Math.abs(s.imp ?? 0); impN++;
        }
        cur.mins.push({ tau: m, mid, vol, lst, fr });
      }
    }
    if (prevPhase !== 'closed' && ph === 'closed' && cur) {
      for (const k of syms) { const s = g.stocks.get(k); if (!s.delisted) cur.close[k] = s.close ?? s.last; }
      cur.earn = [...earnDays].filter((x) => x.startsWith(`${cur.day}:`)).map((x) => x.split(':')[1]);
      days.push(cur); cur = null;
    }
    prevPhase = ph;
  }
  const mm = mmState(g, mmSkew);
  try { store.close(); } catch { /* egal */ }
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
  return { seed: job.seed, days, syms, impMean: impSum / Math.max(1, impN), sessionMin: (cfg.closeTime && 510), mm };
}

/** Kennzahlen eines Echtzeit-Laufs */
export function analyzeReal({ days, syms, impMean, mm }) {
  const gaps = [], intra = [], gapsMon = [], gapsWk = [], rvRatio = [], minR = [], minByStock = {}, minLast = [], minNoise = [], minFair = [];
  const B = 17, absB = Array.from({ length: B }, () => []), volB = Array.from({ length: B }, () => []);   // 30-min-Abschnitte
  for (const d of days) {
    const earn = new Set(d.earn ?? []);
    for (const k of syms) {
      if (earn.has(k)) continue;
      const o = d.open[k], c = d.close[k], p = d.prevClose[k];
      if (!(o > 0 && c > 0 && p > 0)) continue;
      const gp = Math.log(o / p), it = Math.log(c / o);
      if (Math.abs(gp) > 0.3 || Math.abs(it) > 0.3) continue;
      gaps.push(gp); intra.push(it);
      (d.dow === 1 ? gapsMon : gapsWk).push(Math.abs(gp));
      // realisierte Varianz aus Minutenrenditen der Mitte gegenüber (Schluss/Eröffnung)²
      let rv = 0;
      for (let i = 1; i < d.mins.length; i++) {
        const a = d.mins[i - 1].mid[k], b = d.mins[i].mid[k];
        if (a > 0 && b > 0) {
          const r = Math.log(b / a); rv += r * r;
          minR.push(r); (minByStock[k] ??= []).push(r);
          const la = d.mins[i - 1].lst?.[k], lb = d.mins[i].lst?.[k];
          if (la > 0 && lb > 0) minLast.push(Math.log(lb / la));
          // Rauschen gegenüber dem Modellkurs: Minutenrendite der Mitte minus Minutenrendite des fairen Kurses
          const fa = d.mins[i - 1].fr?.[k], fb = d.mins[i].fr?.[k];
          if (fa > 0 && fb > 0) { minNoise.push(r - Math.log(fb / fa)); minFair.push(Math.log(fb / fa)); }
          const bk = Math.min(B - 1, Math.floor(d.mins[i].tau / 30));
          absB[bk].push(Math.abs(r));
          volB[bk].push(Math.max(0, (d.mins[i].vol[k] ?? 0) - (d.mins[i - 1].vol[k] ?? 0)));
        }
      }
      rvRatio.push(rv);
    }
  }
  const vg = sd(gaps) ** 2, vi = sd(intra) ** 2;
  const bm = absB.map(mean), vm = volB.map(mean);
  const mid = (arr) => mean(arr.slice(6, 10));   // 12:00–14:00
  return {
    nDays: days.length, gapShare: vg / (vg + vi), gapMedWk: median(gapsWk), gapMedMon: median(gapsMon), gapSd: Math.sqrt(vg), daySd: Math.sqrt(vg + vi),
    gapCorr: corr(gaps, intra),
    uVolOpen: bm[0] / mid(bm), uVolClose: bm[B - 1] / mid(bm), uAmtOpen: vm[0] / mid(vm), uAmtClose: vm[B - 1] / mid(vm),
    rvOverDay: mean(rvRatio) / (vi), impMean, absBuckets: bm, volBuckets: vm,
    // Minuten-Volatilität: Std. der 1-Minuten-Log-Renditen der Mitte im fortlaufenden Handel (gepoolt / Median je Aktie)
    // und der Wert, den die Tagesvarianz des Handels bei gleichmäßiger Verteilung hätte (√(Var Handel / Minuten je Tag))
    ...mm, minSd: sd(minR), minSdLast: sd(minLast), minSdFair: sd(minFair), minNoise: sd(minNoise), minSdMed: median(Object.values(minByStock).map(sd)), minSdIdeal: Math.sqrt(vi / Math.max(1, mean(days.map((d) => d.mins.length - 1)))),
  };
}

// ====================================================================== Hauptprozess
if (process.env.KV_JOB) {
  const job = JSON.parse(process.env.KV_JOB);
  const run = job.mode === 'real' ? realJob : fastJob;
  run(job).then((r) => { if (job.raw) fs.writeFileSync(path.join(job.raw, `${job.mode}-${job.seed}.json`), JSON.stringify(r)); process.send(job.mode === 'real' ? analyzeReal(r) : analyzeFast(r)); setTimeout(() => process.exit(0), 50); })
    .catch((e) => { console.error(e); process.exit(1); });
} else if (process.argv[1] === SELF) {
  const a = process.argv.slice(2);
  const get = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; };
  const mode = get('--mode', 'fast');
  const seeds = Number(get('--seeds', 3)), seed0 = Number(get('--seed', 1)), jobsN = Number(get('--jobs', Math.min(seeds, Math.max(1, os.cpus().length - 1))));
  const days = Number(get('--days', mode === 'real' ? 7 : 250));
  const overrides = JSON.parse(get('--set', '{}'));
  const jobs = Array.from({ length: seeds }, (_, i) => ({ mode, seed: seed0 + i, days, overrides, warm: Number(get('--warm', 12)), tick: get('--tick') ? Number(get('--tick')) : undefined, raw: get('--raw'), noNews: a.includes('--no-news') }));
  const t0 = performance.now();
  const res = [];
  const queue = [...jobs];
  await Promise.all(Array.from({ length: jobsN }, async () => {
    while (queue.length) {
      const job = queue.shift();
      res.push(await new Promise((resolve) => {
        const c = fork(SELF, [], { env: { ...process.env, KV_JOB: JSON.stringify(job) }, execArgv: ['--disable-warning=ExperimentalWarning'], stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
        let got = null;
        c.on('message', (m) => { got = { seed: job.seed, ...m }; });
        c.on('exit', () => resolve(got ?? { seed: job.seed, failed: true }));
      }));
    }
  }));
  res.sort((x, y) => x.seed - y.seed);
  const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '–');
  const p = (x, d = 1) => (Number.isFinite(x) ? `${(x * 100).toFixed(d)} %` : '–');
  const keys = mode === 'real'
    ? [['gapShare', p], ['gapMedWk', (x) => p(x, 2)], ['gapMedMon', (x) => p(x, 2)], ['gapCorr', f], ['uVolOpen', f], ['uVolClose', f], ['uAmtOpen', f], ['uAmtClose', f], ['rvOverDay', f], ['impMean', (x) => p(x, 3)], ['daySd', (x) => p(x, 2)], ['minSd', (x) => p(x, 3)], ['minSdMed', (x) => p(x, 3)], ['minSdIdeal', (x) => p(x, 3)], ['minSdLast', (x) => p(x, 3)], ['minSdFair', (x) => p(x, 3)], ['minNoise', (x) => p(x, 3)], ['mmSkewMean', (x) => p(x, 3)], ['mmCapShare', p]]
    : [['idxRet', p], ['retMed', p], ['idxDd', p], ['volMed', p], ['vol10', p], ['vol90', p], ['wkVolMed', p], ['idxVol', p], ['idxWkVol', p], ['idxSkew', f], ['idxKurt', f], ['pairCorr', f], ['pairSame', f], ['pairOther', f], ['eig1', p], ['r2Med', f],
      ['acfAbs1', f], ['acfAbs5', f], ['acfAbs20', f], ['idxAcfAbs1', f], ['idxAcfAbs5', f], ['levStock', f], ['levIdx', f], ['idxAcf1', f], ['vr60', f], ['vr60Idio', f], ['hMean', f],
      ['lsFv.sharpe', f], ['lsFv.lsPa', p], ['lsTarget.sharpe', f], ['lsTarget.topPa', p], ['rev20.sharpe', f], ['tgtBeta', f], ['tgtUnchanged', f], ['tgtBuy', f], ['tgtDisp', (x) => f(x, 3)], ['tgtPrem', p], ['gapShare', p], ['mmSkewMean', (x) => p(x, 3)], ['mmCapShare', p]];
  const val = (r, k) => k.split('.').reduce((o, x) => o?.[x], r);
  console.log(`Kursverlauf (${mode}), ${days} ${mode === 'real' ? 'Kalendertage' : 'Handelstage'}, Seeds ${jobs.map((j) => j.seed).join(', ')}, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  console.log(['Kennzahl'.padEnd(18), ...res.map((r) => `Seed ${r.seed}`.padStart(10)), 'Mittel'.padStart(10)].join(''));
  for (const [k, fm] of keys) {
    const xs = res.filter((r) => !r.failed).map((r) => val(r, k));
    console.log([k.padEnd(18), ...res.map((r) => (r.failed ? 'Fehler' : fm(val(r, k))).padStart(10)), fm(mean(xs.filter(Number.isFinite))).padStart(10)].join(''));
  }
  if (mode === 'real') for (const r of res) if (!r.failed) console.log(`Seed ${r.seed} |r| je 30 min: ${r.absBuckets.map((x) => (x * 1e4).toFixed(1)).join(' ')} · Umsatz: ${r.volBuckets.map((x) => x.toFixed(0)).join(' ')}`);
  const out = get('--json');
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1));
}
