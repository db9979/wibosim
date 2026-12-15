// Tagesreihen des Diagnose-Exports (diagseries.js, diaglog.js, diagsections.js): Tageszeile je Handelsschluss in diag_days,
// Nachrichtenbilanz nach Gruppen aus causes.js, wählbarer Zeitraum, Kurzbefund mit „seit wann“, Versionsverlauf,
// Sicherungsstatus mit Grund, Marktprüfungen des Langlaufs (test/soak-run.js marketChecks).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-diagser-'));
process.env.DATA_DIR ??= path.join(TMP, 'data');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { buildDiagnose } = await import('./diagnose.js');
const { backupStatus } = await import('./diagsections.js');
const { checkReport } = await import('./diagreport.js');
const S = await import('./diagseries.js');
const { marketChecks, MARKET_LIMITS } = await import('../test/soak-run.js');
settings.news.enabled = false;
Object.assign(settings.game, { rivalsEnabled: false });
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

async function world(days = 3) {
  const dir = fs.mkdtempSync(path.join(TMP, 'g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const p = (await g.register({ name: 'Testerin', password: 'geheim123' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  const d0 = g.day;
  let i = 0;
  while (g.day < d0 + days) {
    clock.t += 1000; g.tick(); i++;
    if (i % 50 === 0) { try { g.placeOrder(p, { symbol: syms[i % syms.length], side: 'buy', type: 'market', qty: 2 }); } catch { /* Phase */ } }
    if (i === 120) {
      // eine Firmenmeldung mit Kurswirkung und eine Volatilitätsunterbrechung
      const s = g.stocks.get(syms[0]);
      g.addNews({ id: `corp-test-${i}`, title: 'Gewinnwarnung beim Testwert', source: 'Unternehmensmeldung', real: false, sentiment: -0.8, sectors: [s.sector], symbol: s.symbol, ts: clock.t, analysis: { strength: 0.9 } });
      g.ex.startVola(g.stocks.get(syms[1]), 'Test');
    }
  }
  return { g, store, dir, clock, syms };
}

test('Tageszeile je Handelsschluss: Aktien, Nachrichtenbilanz, Konjunktur, Kennzahlen; Zeitraum und Kurzbefund im Export', { timeout: 180_000 }, async () => {
  const { g, store, syms } = await world(3);
  const rows = S.loadDays(g, 0);
  assert.ok(rows.length >= 2, `zu wenige Tageszeilen: ${rows.length}`);
  const r = rows[0];
  const a = r.aktien[syms[0]];
  assert.equal(a.length, S.AKTIEN_FELDER.length);
  assert.ok(a[0] > 0 && a[1] > 0, 'Schluss und innerer Wert');
  assert.ok(Math.abs(a[2] - (a[0] / a[1] - 1)) < 1e-3, 'Abstand last/fv − 1');
  // mindestens die erzwungene Unterbrechung; der simulierte Handel kann selbst eine weitere auslösen
  assert.ok(r.aktien[syms[1]][4] >= 1, `Unterbrechung am Wert gezählt: ${r.aktien[syms[1]][4]}`);
  assert.ok(r.news.firmen?.n >= 1 && r.news.firmen.neg >= 1, `Firmenmeldung gezählt: ${JSON.stringify(r.news)}`);
  assert.ok(r.news.firmen.m < 0, 'negative Kurswirkung der Meldung in der Bilanz');
  for (const k of ['bip', 'inf', 'zins', 'al', 'st', 'volX', 'br']) assert.ok(k in r.makro, `Konjunktur ${k}`);
  assert.ok(r.kpi && 'indexDaySdPct' in r.kpi.v && r.kpi.sf > 0, 'Kennzahlen mitgeschrieben');
  assert.ok(JSON.stringify(r).length < 12_000, 'Tageszeile kompakt');

  const { data } = buildDiagnose({ g, ctx: { store }, settings, zeitraum: '7' });
  const keys = Object.keys(data);
  assert.ok(keys.indexOf('kurzbefund') < keys.indexOf('meta'), 'Kurzbefund steht oben');
  assert.equal(data.zeitraum.wahl, '7');
  assert.ok(['rot', 'gelb', 'gruen'].includes(data.kurzbefund.ampel));
  const T = data.tagesreihen;
  assert.equal(T.tage.length, rows.length);
  assert.equal(T.aktien[syms[0]].schluss.length, T.tage.length);
  assert.ok(T.nachrichten[0].meldungen >= 1 && T.nachrichten[0].anteilNegativ > 0);
  assert.ok(T.konjunktur.length === T.tage.length && T.kennzahlen.length === T.tage.length);
  assert.ok(data.versionen.starts.length >= 1, 'Versionsverlauf');
  assert.deepEqual(data.fehler, []);
  // kürzerer Zeitraum: nur die letzten Tage
  g.day += 20;   // nur für die Auswahl: Zeilen liegen dann vor dem 7-Tage-Fenster
  const { data: d7 } = buildDiagnose({ g, ctx: { store }, settings, zeitraum: '7' });
  assert.equal(d7.tagesreihen.tage.length, 0);
  assert.equal(d7.verlauf.tage.length, 0);
  const { data: ds } = buildDiagnose({ g, ctx: { store }, settings, zeitraum: 'saison' });
  assert.equal(ds.tagesreihen.tage.length, rows.length, 'ganze Saison');
  g.day -= 20;
  store.close();
});

test('seit wann: laufende Strecke rot bzw. gelb aus der Tagesreihe; Prüfbericht nennt den Tag', () => {
  const row = (day, v) => ({ day, kpi: { v: { haltsPerDay: v }, sf: 1 } });
  const rows = [row(10, 1), row(11, 5), row(12, 20), row(13, 3), row(14, 30), row(15, 40)];
  assert.deepEqual(S.sinceDay(rows, 'haltsPerDay', 'rot'), { tag: 14, tage: 2, mindestens: false });
  assert.deepEqual(S.sinceDay(rows, 'haltsPerDay', 'gelb'), { tag: 11, tage: 5, mindestens: false });
  assert.deepEqual(S.sinceDay(rows.slice(4), 'haltsPerDay', 'rot'), { tag: 14, tage: 2, mindestens: true });
  // Aufzeichnung beginnt am Saisonbeginn: „seit Tag 14“ ist genau, nicht nur „spätestens“
  assert.deepEqual(S.sinceDay(rows.slice(4), 'haltsPerDay', 'rot', 14), { tag: 14, tage: 2, mindestens: false });
  assert.equal(S.sinceDay([row(1, 0.5)], 'haltsPerDay', 'rot'), null);
  const d = { ziele: { kennzahlen: { haltsPerDay: { wert: 40, ampel: 'rot' } } }, kurzbefund: { rot: [{ kennzahl: 'haltsPerDay', seitTag: 14, seitMindestens: false }], gelb: [] } };
  assert.match(checkReport(d).text, /Volatilitätsunterbrechungen.*seit Tag 14/);
});

test('Gruppen der Nachrichtenbilanz und Ansicht der Tagesreihe', () => {
  assert.equal(S.newsGroup({ real: true, source: 'Tagesschau' }), 'weltgeschehen');
  assert.equal(S.newsGroup({ source: 'Zentralbank', id: 'cb-1' }), 'konjunktur');
  assert.equal(S.newsGroup({ source: 'Rohstoffmärkte', symbol: 'GAS' }), 'rohstoffe');
  assert.equal(S.newsGroup({ source: 'Unternehmensmeldung', symbol: 'X' }), 'firmen');
  assert.equal(S.causeBucket('unternehmen'), 'firmen');
  const v = S.seriesView([
    { day: 5, idx: 100, aktien: { A: [10, 11, -0.09, 5, 0, 0.01, 1.2, 1000] }, news: { firmen: { p: 0.5, m: -1.5, n: 4, neg: 3 } }, makro: { bip: 1 } },
    { day: 6, idx: 99, aktien: { A: [9, 11, -0.18, 9, 2, -0.1, 3, 2000], B: [1, 1, 0, 0, 0, 0, 0, 0] }, news: {}, makro: { bip: 0.9 } },
  ]);
  assert.deepEqual(v.tage, [5, 6]);
  assert.deepEqual(v.aktien.A.mmBestand, [5, 9]);
  assert.deepEqual(v.aktien.B.schluss, [null, 1]);
  assert.equal(v.nachrichten[0].minus, -1.5);
  assert.equal(v.nachrichten[0].anteilNegativ, 0.75);
  assert.equal(S.intradayVol([{ t: 1, c: 100 }, { t: 2, c: 101 }, { t: 3, c: 100 }], 0) > 1, true);
});

test('Sicherungsstatus: letzter Lauf je Art mit Ergebnis und Grund, ohne Pfade', () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'b-'));
  const store = new Store(dir);
  let st = backupStatus(store, null, settings);
  assert.equal(st.taeglich.letzter, null);
  assert.match(st.taeglich.grund, /noch nie gelaufen/);
  assert.match(st.ausserHaus.grund, /nicht eingerichtet/);
  // täglicher Lauf überlebt einen Neustart (gespeichert)
  store.lastDaily = { ts: 1, name: 'wibosim-2026-01-05.db', ok: false, ms: 5, error: 'Platte voll in /mnt/geheim/name' };
  store.metaPut('sysDailyBackup', store.lastDaily);
  store.lastDaily = null;
  st = backupStatus(store, null, settings);
  assert.equal(st.taeglich.letzter.ok, false);
  assert.equal(st.taeglich.quelle, 'gespeichert (früherer Serverlauf)');
  assert.match(st.taeglich.grund, /fehlgeschlagen: Platte voll in \[Pfad\]/);
  // außer Haus: Zielordner leer → nicht eingerichtet; gesetzt, aber nicht erreichbar → Grund ohne Pfad
  const sync = { state: { last: null, history: [] }, cfg: () => ({ sysBackupDir: '' }), problem: () => 'Zielordner /mnt/nas/x nicht erreichbar', sameDisk: () => false };
  st = backupStatus(store, sync, { upkeep: { sysBackupDir: '' } });
  assert.equal(st.ausserHaus.eingerichtet, false);
  assert.match(st.ausserHaus.grund, /kein Zielordner/);
  st = backupStatus(store, sync, { upkeep: { sysBackupDir: '/mnt/nas/x' } });
  assert.equal(st.ausserHaus.eingerichtet, true);
  assert.match(st.ausserHaus.grund, /kein Lauf möglich: Zielordner \[Pfad\] nicht erreichbar/);
  assert.ok(!JSON.stringify(st).includes('/mnt/'), 'keine Pfade');
  store.close();
});

test('Versionsverlauf: ein Eintrag je Prozessstart, gleiche Version zählt Starts', async () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'v-'));
  let store = new Store(dir);
  new Game({ store });
  store.close();
  store = new Store(dir);
  const g = new Game({ store });   // gleicher Prozess (Wiederherstellung, Neuladen): kein zweiter Start
  const v = g.diag.versions();
  assert.equal(v.starts.length, 1);
  assert.equal(v.list.length, 1);
  assert.ok(v.list[0].version && 'day' in v.list[0]);
  store.close();
});

test('Marktprüfungen des Langlaufs: im Rahmen grün, Absturz und Halts-Flut fallen auf', () => {
  const day = (i, idx, extra = {}) => ({ day: i, idx, halts: 0, misMed: 0.04, mis: [0.03, 0.04, 0.05], mmMed: 0.001, mmMax: 0.01, ...extra });
  let v = 10000;
  const calm = { idx0: v, days: Array.from({ length: 20 }, (_, i) => day(i + 1, (v *= 1 + (i % 2 ? 0.01 : -0.006)))) };
  const ok = marketChecks(calm, { daysPerYear: 32 });
  assert.deepEqual(ok.befunde.filter((b) => b.stufe !== 'ok').map((b) => b.text), []);
  v = 10000;
  const crash = { idx0: v, days: Array.from({ length: 20 }, (_, i) => day(i + 1, (v *= 0.97), { halts: 20 })) };
  const bad = marketChecks(crash, { daysPerYear: 252 });
  const st = Object.fromEntries(bad.befunde.map((b) => [b.name, b.stufe]));
  assert.equal(st['Halts je Tag'], 'fail');
  // Indexrendite unter der Meldungsflut (MARKET_LIMITS.soft) nur ein Hinweis, als grober Ausreißer gekennzeichnet; im normalen
  // Nachrichtenmix (soft leer) ein Verstoß
  assert.equal(st.Indexrendite, 'hinweis');
  assert.ok(bad.befunde.find((b) => b.name === 'Indexrendite').grob);
  assert.match(bad.befunde.find((b) => b.name === 'Indexrendite').text, /Meldungsflut/);
  const hard = marketChecks(crash, { daysPerYear: 252, limits: { ...MARKET_LIMITS, soft: [] } });
  assert.equal(hard.befunde.find((b) => b.name === 'Indexrendite').stufe, 'fail');
  // Abstand zum inneren Wert: seit Abschnitt 63 auch unter der Flut hart
  const far = { idx0: 10000, days: Array.from({ length: 20 }, (_, i) => day(i + 1, 10000, { misMed: 0.35, mis: [0.3, 0.35, 0.4] })) };
  assert.equal(marketChecks(far, { daysPerYear: 32 }).befunde.find((b) => b.name === 'Abstand zum inneren Wert').stufe, 'fail');
  const soft = marketChecks(crash, { daysPerYear: 252, limits: { ...MARKET_LIMITS, hard: false } });
  assert.ok(soft.befunde.every((b) => b.stufe !== 'fail'), 'nur Warnungen, wenn hard aus');
});
