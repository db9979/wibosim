// Kursmodell der Rohstoffe, Devisen und Anleihen (docs/BALANCING.md, Abschnitt 56): Volatilität je Anlageklasse in
// realistischen Bändern, kleine Eröffnungslücken, kein Muster „Lücke nach oben, dann Rückfall im Handel“ – auch nicht bei
// einer Flut gleichgerichteter Meldungen rund um die Uhr (Goldhausse in den Feeds, Live-Befund Dezember 2026).
//
// Schnell und ohne Orderbuch: Der Test treibt nur das Kursmodell (economy.step, Tagesbeginn economy.newDay) mit künstlicher
// Uhr im Echtzeit-Kalender – Vorbörse, 8,5 h Handel in 10-min-Schritten, Abendhandel, Nacht – und misst am fairen Kurs, dem
// Kern des Marktpreises (Market Maker und Auktion quotieren um ihn). Feste Seeds, Bänder mit reichlich Abstand zu den Messwerten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rohkurs-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const { simulatedNews } = await import('./news.js');
const { SERVER_DEFAULTS } = await import('../scripts/cryptovol.mjs');
const { dailyStats } = await import('../scripts/rohstoffvol.mjs');
settings.news.enabled = false;
const TZ = settings.game.timezone;
export const SYMS = ['GOLD', 'USD', 'WEIZ', 'OEL', 'GAS', 'WIB2', 'WIB10'];
const MIN = 60_000, H = 60 * MIN;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GOLD_TITLES = ['Goldpreis steigt auf Rekordhoch', 'Gold klettert weiter', 'Goldpreis legt erneut zu', 'Gold steigt kräftig', 'Goldpreis zieht an'];

/**
 * days Handelstage (Montag bis Freitag, Wochenenden übersprungen) nur mit dem Kursmodell. Tageskerzen aus dem fairen
 * Kurs: o = nach der Vorbörse (Eröffnung), c = Handelsschluss. goldEvery: echte Gold-Meldung („Goldpreis steigt …“,
 * Thema gold +0,7) alle so viele Minuten, rund um die Uhr. Liefert {bars: {SYM: [{o,h,l,c,v}]}}.
 */
export function modelRun({ seed = 1, days = 50, goldEvery = 0 } = {}) {
  const saved = { ...settings.game }, realNow = Date.now, realRnd = Math.random;
  Object.assign(settings.game, SERVER_DEFAULTS);
  Math.random = mulberry32(seed * 7919 + 17);
  const clock = { t: zonedTs(2027, 1, 4, 7, 0, TZ) };   // Montag, 4. Januar 2027
  Date.now = () => clock.t;
  try {
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rohkurs-g-'))), now: () => clock.t });
    const bars = Object.fromEntries(SYMS.map((s) => [s, []]));
    let lastSim = clock.t, lastGold = clock.t, k = 0;
    const news = () => {
      if (clock.t - lastSim >= 240 * MIN) { lastSim = clock.t; g.addNews(simulatedNews()); }
      if (goldEvery > 0 && clock.t - lastGold >= goldEvery * MIN) {
        lastGold = clock.t;
        const title = `${GOLD_TITLES[k % GOLD_TITLES.length]} (${++k})`;
        g.addNews({ id: `gold-${clock.t}`, title, source: 'Testfeed', url: null, real: true, weight: 1, sentiment: 0, sectors: [], ts: clock.t,
          analysis: { by: 'regeln', topics: { gold: 0.7 }, sectorImpact: {}, strength: 0.5, reasons: [] } });
      }
    };
    /** Zeit bis `to` in Schritten von `step` ms vorrücken (Börse offen: open, Abendhandel: after) */
    const run = (to, step, open, after = null) => {
      while (clock.t < to) {
        const dt = Math.min(step, to - clock.t);
        clock.t += dt;
        news();
        g.econ.step(dt, open, after);
        g.econ.stepQuotes(dt);
      }
    };
    const date = new Date(Date.UTC(2027, 0, 4));
    for (let d = 0; d < days; d++) {
      while ([0, 6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() + 1);
      const [y, m, dd] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
      const at = (h, mi = 0) => zonedTs(y, m, dd, h, mi, TZ);
      run(at(7, 30), 30 * MIN, false);                         // Nacht (Rest)
      g.market.phase = 'preopen';
      if (d > 0) g.day++;
      g.econ.newDay();
      run(at(9, 0), 10 * MIN, false);                          // Vorbörse
      const open = Object.fromEntries(SYMS.map((s) => [s, g.stocks.get(s).fair]));
      const hi = { ...open }, lo = { ...open };
      g.market.phase = 'continuous';
      while (clock.t < at(17, 30)) {
        run(Math.min(at(17, 30), clock.t + 10 * MIN), 10 * MIN, true);
        for (const s of SYMS) { const f = g.stocks.get(s).fair; hi[s] = Math.max(hi[s], f); lo[s] = Math.min(lo[s], f); }
      }
      g.market.phase = 'closed';
      g.market.lastCloseAt = clock.t;
      for (const s of SYMS) bars[s].push({ day: g.day, o: open[s], h: hi[s], l: lo[s], c: g.stocks.get(s).fair, v: 1 });
      run(at(22, 0), 20 * MIN, false, 'evening');              // Abendhandel
      date.setUTCDate(date.getUTCDate() + 1);
      const next = new Date(date);
      while ([0, 6].includes(next.getUTCDay())) next.setUTCDate(next.getUTCDate() + 1);
      const weekend = next.getTime() - date.getTime() > 0;
      if (weekend) run(zonedTs(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), 0, 0, TZ), 60 * MIN, false, null);
    }
    return { bars };
  } finally {
    Date.now = realNow; Math.random = realRnd;
    Object.assign(settings.game, saved);
  }
}

/** Kennzahlen je Wert über mehrere Seeds (Mittel bzw. Maximum) */
function measure(opts, seeds) {
  const per = seeds.map((seed) => modelRun({ ...opts, seed }).bars);
  const out = {};
  for (const s of SYMS) {
    const xs = per.map((b) => dailyStats(b[s]));
    const avg = (k) => xs.reduce((a, x) => a + x[k], 0) / xs.length;
    out[s] = { vol: avg('vol'), gapMed: avg('gapMed'), gapP90: avg('gapP90'), gapMax: Math.max(...xs.map((x) => x.gapMax)), redUp: avg('redUp'), corr: avg('corrGapIntra'), max21: Math.max(...xs.map((x) => x.max21)) };
  }
  return out;
}

const pct = (x) => `${(x * 100).toFixed(2)} %`;
const report = (t, m) => { for (const [s, x] of Object.entries(m)) t.diagnostic(`${s}: Vol ${pct(x.vol)}, Lücke Median ${pct(x.gapMed)} p90 ${pct(x.gapP90)} max ${pct(x.gapMax)}, rot an Plustagen ${pct(x.redUp)}, Korr. Lücke→Tag ${x.corr.toFixed(2)}, max 21 T ${pct(x.max21)}`); };

test('Rohstoffe, Devisen, Anleihen: Volatilität je Klasse im Band, Eröffnungslücken klein', (t) => {
  const m = measure({ days: 50 }, [1, 2]);
  report(t, m);
  // Bänder p. a. aus Tagesrenditen (Ziel: Gold 12–18 %, Dollar 6–10 %, Weizen 20–30 %, Öl 25–40 %; Gas und Anleihen grob)
  const bands = { GOLD: [0.09, 0.21], USD: [0.04, 0.12], WEIZ: [0.12, 0.34], OEL: [0.2, 0.48], GAS: [0.3, 0.9], WIB2: [0.005, 0.05], WIB10: [0.02, 0.1] };
  for (const [s, [lo, hi]] of Object.entries(bands)) assert.ok(m[s].vol >= lo && m[s].vol <= hi, `${s}: Volatilität ${pct(m[s].vol)} außerhalb ${pct(lo)}–${pct(hi)}`);
  // Eröffnungslücken: typisch klein (Gold, Dollar, Anleihen deutlich unter 1 %)
  for (const [s, lim] of Object.entries({ GOLD: 0.006, USD: 0.004, WIB2: 0.002, WIB10: 0.004, WEIZ: 0.008, OEL: 0.012 })) {
    assert.ok(m[s].gapMed <= lim, `${s}: mittlere Lücke ${pct(m[s].gapMed)} > ${pct(lim)}`);
  }
  // kein systematischer Rückfall nach der Lücke (vorher bei Anleihen −0,4 … −0,8)
  for (const s of ['GOLD', 'USD', 'WIB2', 'WIB10']) assert.ok(m[s].corr > -0.35, `${s}: Lücke wird im Handel zurückgegeben (Korrelation ${m[s].corr.toFixed(2)})`);
});

test('Goldhausse in den Feeds (stündlich „Gold steigt“, rund um die Uhr): begrenzt, keine roten Kerzen im Aufwärtstrend', (t) => {
  const m = measure({ days: 30, goldEvery: 60 }, [3]);
  report(t, m);
  const x = m.GOLD;
  assert.ok(x.max21 < 0.14, `Gold bewegt sich in 21 Handelstagen um ${pct(x.max21)} (Meldungen gedeckelt: höchstens newsCap + Rauschen)`);
  assert.ok(x.vol < 0.24, `Gold-Volatilität ${pct(x.vol)} trotz Meldungsflut`);
  assert.ok(x.gapMed < 0.008, `Gold-Lücke Median ${pct(x.gapMed)}`);
  assert.ok(x.corr > -0.35, `Gold: Lücke wird im Handel zurückgegeben (Korrelation ${x.corr.toFixed(2)})`);
  assert.ok(x.redUp < 0.7, `Gold: ${pct(x.redUp)} der Plustage sind rote Kerzen`);
});

test('Tagesbalken: Umsatz eines verkürzten Handelstags (Neustart, Neuaufsetzen am Nachmittag) wird auf den vollen Tag hochgerechnet', async () => {
  const { barVolume, sessionShare } = await import('./game/day.js');
  const ses = { openAt: 9 * H, closeAt: 17.5 * H };
  const g = (openedAt, turbo = false) => ({ clock: { turbo }, market: { session: ses, openedAt } });
  // voller Tag: unverändert
  assert.ok(sessionShare(g(9 * H + 20_000), 17.5 * H) > 0.99);
  assert.equal(sessionShare(g(8 * H), 17.5 * H), 1);
  assert.equal(barVolume(g(9 * H + 20_000), 12_345, 17.5 * H), 12_345);
  // Handel erst ab 17:00 (rund 6 % des Tages): hochgerechnet, nicht mehr nahe null
  const late = g(17 * H);
  assert.ok(Math.abs(sessionShare(late, 17.5 * H) - 1 / 17) < 1e-9);
  assert.equal(barVolume(late, 1000, 17.5 * H), 17_000);
  // höchstens 20-fach, ab 90 % Handelszeit unverändert, Zeitraffer und alte Spielstände ohne Sitzungsangabe unverändert
  assert.equal(barVolume(g(17.49 * H), 1000, 17.5 * H), 20_000);
  assert.equal(barVolume(g(9.8 * H), 1000, 17.5 * H), 1000);
  assert.equal(barVolume(g(17 * H, true), 1000, 17.5 * H), 1000);
  assert.equal(barVolume({ clock: { turbo: false }, market: { openedAt: 17 * H } }, 1000, 17.5 * H), 1000);
  assert.equal(barVolume(late, 0, 17.5 * H), 0);
});
