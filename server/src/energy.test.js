// Energielage aus echten Strom- und Gasdaten: Parser (echte Beispielantworten von SMARD und der Bundesnetzagentur als
// Fixture), saisonales Normal, Abruf mit Fehlerfällen und letztem gutem Stand, Wirkung mit Grenzen, Spielmeldungen.
// Kein Test geht ins Netz – die Daten kommen von einem lokalen Testserver (test/fixtures/energy).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-energie-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const E = await import('./energydata.js');
const { scores, targetsFor, approach, newsCandidates, freshness, STRENGTH, CAP, HARD_CAP, GAS_HARD_CAP, MAX_PER_DAY, CAUSE } = await import('./energy.js');
const { energyFixtureServer, FIXTURE_NOW, SMARD_FIXTURE, GAS_CSV, STORAGE_CSV } = await import('../test/fixtures/energy/server.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
Object.assign(settings.energy, { enabled: true, strength: 'spuerbar', news: true, newsGapHours: 12, historyYears: 3 });

const fx = await energyFixtureServer();
after(() => fx.close());
const H = 3_600_000, DAY = 24 * H;
const feed = (o = {}) => new E.EnergyFeed({ bases: fx.bases, now: () => FIXTURE_NOW, pauseMs: 0, timeoutMs: 800, cfg: () => ({ ...settings.energy, ...o }), ...o.feed });

test('Parser: SMARD-Index und Datenreihen, Gasverbrauch und Speicher (echte Beispielantworten)', () => {
  const idx = E.parseSmardIndex({ timestamps: SMARD_FIXTURE.index_day });
  assert.ok(idx.length >= 10 && idx.every((t, i) => !i || t > idx[i - 1]));
  const w = String(SMARD_FIXTURE.index_hour.at(-1));
  const s = E.parseSmardSeries({ series: SMARD_FIXTURE.hour['410'][w] });
  assert.ok(s.length > 50 && s.some(([, v]) => v === null), 'Zukunftsstunden sind null');
  assert.throws(() => E.parseSmardIndex({ timestamps: [1, 2] }), /Zeitstempel/);
  assert.throws(() => E.parseSmardSeries({ foo: 1 }), /Datenreihe fehlt/);
  assert.throws(() => E.parseSmardSeries({ series: [['x', 1]] }), /ohne gültige/);

  const gas = E.parseGasCsv(GAS_CSV);
  assert.deepEqual(Object.keys(gas.years).map(Number).sort(), [2024, 2025, 2026]);
  assert.equal(gas.years[2026][48], 4241);
  assert.equal(gas.years[2026][49], undefined, 'leere Zellen = noch keine Daten');
  assert.equal(gas.ref[1], 3933, 'Referenz 2018–2021');
  assert.throws(() => E.parseGasCsv('<html>Wartung</html>'), /zu wenige Zeilen/);
  assert.throws(() => E.parseGasCsv('a;b\n1;2\n3;4\n5;6\n7;8'), /Jahresspalten/);

  const st = E.parseStorageCsv(STORAGE_CSV);
  assert.equal(st.cols.length, 2);
  assert.equal(st.cols[1].startYear, 2026);
  assert.equal(E.deNum('66,74'), 66.74);
  assert.equal(E.deNum('3.733'), 3733);
  assert.equal(E.deNum(''), null);
  const now = E.computeStorage(st);
  assert.equal(now.date, '2026-12-02');
  assert.equal(now.now, 50.4);
  assert.equal(now.ref, 66.3);
  assert.equal(now.dev, -16);
  assert.throws(() => E.parseStorageCsv('.;Spalte\n1;2\n3;4\n5;6\n7;8'), /Spaltenkopf/);
  // AGSI+ (nur mit Schlüssel): Fehlermeldung ohne Schlüssel wird verständlich
  assert.throws(() => E.parseAgsi({ error: 'access denied', message: 'Invalid or missing API key', data: undefined }), /Invalid or missing API key/);
  assert.deepEqual(E.parseAgsi({ data: [{ gasDayStart: '2026-12-02', full: '50.92' }, { gasDayStart: 'x', full: '1' }] }), [{ date: '2026-12-02', full: 50.92 }]);
});

test('Saisonales Normal: dieselben Kalendertage früherer Jahre, Median über die Jahre, unvollständige Jahre zählen nicht', () => {
  const daily = new Map();
  const dates = ['2026-12-01', '2026-12-02', '2026-12-03'];
  for (const [y, v] of [[2023, 100], [2024, 130], [2025, 110]]) for (const d of dates) daily.set(`${y}${d.slice(4)}`, v);
  daily.delete('2023-12-01'); daily.delete('2023-12-02');     // 2023 zu lückenhaft
  const n = E.seasonalNormal(daily, dates, [2023, 2024, 2025]);
  assert.equal(n.years, 2);
  assert.equal(n.value, 120);
  assert.equal(E.seasonalNormal(daily, dates, [2020]).value, null);
  assert.equal(E.median([3, 1, 2]), 2);
  // Gas: Normal aus denselben Kalenderwochen der Vorjahre, ersatzweise Referenz 2018–2021
  const g = E.computeGas(E.parseGasCsv(GAS_CSV), { years: 3 });
  assert.equal(g.kw, 48);
  assert.equal(g.normal, (3740 + 3376) / 2);
  assert.equal(g.normalBy, 'vorjahre');
  assert.ok(Math.abs(g.dev - (4241 / 3558 - 1)) < 0.001);
  const ref = E.computeGas({ years: { 2026: { 5: 4000 } }, ref: { 5: 4000 } });
  assert.equal(ref.normalBy, 'referenz');
  assert.equal(ref.dev, 0);
});

test('Abruf: Kennzahlen aus den Beispieldaten, höfliche Kennung, Jahresdateien nur einmal', async () => {
  fx.hits = []; fx.agents.clear(); fx.fail = {};
  const f = feed();
  const st = await f.poll();
  assert.equal(st.error, null);
  for (const k of ['smard', 'gas', 'storage']) assert.equal(st.sources[k].ok, true, `${k}: ${st.sources[k].error}`);
  const P = f.data.power;
  assert.ok(P.load.now > 50_000 && P.load.now < 80_000, `Last ${P.load.now} MW`);
  assert.ok(P.load.normal > 50_000 && P.load.normal < 80_000);
  assert.ok(P.price.now > 100 && P.price.normal > 50 && P.price.normal < 250, `Preis ${P.price.now} / ${P.price.normal}`);
  assert.ok(P.ren.now > 0.2 && P.ren.now < 0.8 && P.ren.normal > 0.2 && P.ren.normal < 0.8);
  assert.ok(P.until <= FIXTURE_NOW, 'keine Zukunftswerte (Day-Ahead-Preise für morgen zählen nicht)');
  assert.ok(Math.abs(P.mix.reduce((a, m) => a + m.share, 0) - 1) < 0.01, 'Strommix summiert sich auf 100 %');
  assert.ok(P.days.length >= 5 && P.days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date)));
  assert.equal(f.data.gas.kw, 48);
  assert.equal(f.data.storage.now, 50.4);
  assert.deepEqual([...fx.agents], [E.USER_AGENT]);
  assert.doesNotMatch(E.USER_AGENT, /@|https?:/);
  const dayHits = fx.hits.filter((h) => h.includes('_day_')).length;
  assert.ok(dayHits > 0);
  fx.hits = [];
  await f.poll();
  assert.equal(fx.hits.filter((h) => h.includes('_day_')).length, 0, 'Jahresdateien früherer Jahre kommen aus dem Zwischenspeicher');
});

test('Fehlerfälle: Ausfall, Formatänderung, Zeitüberschreitung – letzter guter Stand bleibt, Status nennt den Fehler', async () => {
  fx.fail = {};
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-energie-db-')));
  const f = feed({ feed: { store } });
  await f.poll();
  const good = structuredClone(f.data);
  fx.fail = { smard: 500, gas: 'html', storage: 'slow' };
  const st = await f.poll();
  assert.equal(st.sources.smard.ok, false);
  assert.match(st.sources.smard.error, /HTTP 500/);
  assert.equal(st.sources.gas.ok, false);
  assert.match(st.sources.gas.error, /zu wenige Zeilen|Jahresspalten/);
  assert.equal(st.sources.storage.ok, false);
  assert.match(st.sources.storage.error, /Antwort|abgebrochen|Zeilen/);
  assert.match(st.error, /letzter guter Stand/);
  assert.deepEqual(f.data.power, good.power, 'Strom: letzter guter Stand');
  assert.deepEqual(f.data.gas, good.gas);
  // kaputtes JSON → Formatfehler statt Absturz
  fx.fail = { smard: 'garbage' };
  const st2 = await f.poll();
  assert.equal(st2.sources.smard.ok, false);
  assert.match(st2.sources.smard.error, /SMARD/);
  // Neustart ohne Netz: gespeicherter Stand wird geladen
  const closed = http.createServer();
  await new Promise((r) => closed.listen(0, '127.0.0.1', r));
  const dead = `http://127.0.0.1:${closed.address().port}/x`;
  await new Promise((r) => closed.close(r));
  const f2 = new E.EnergyFeed({ store, bases: { smard: dead, bnetza: dead }, pauseMs: 0, timeoutMs: 300, now: () => FIXTURE_NOW, cfg: () => settings.energy });
  assert.deepEqual(f2.loadCached().power, good.power);
  const st3 = await f2.poll();
  assert.equal(st3.sources.smard.ok, false);
  assert.match(st3.sources.smard.error, /Verbindung abgelehnt|ECONNREFUSED|keine Antwort/);
  assert.deepEqual(f2.data.power, good.power);
  // abgeschaltete Quellen werden nicht abgerufen
  fx.fail = {}; fx.hits = [];
  const f3 = feed({ power: false, storage: false });
  const st4 = await f3.poll();
  assert.equal(st4.sources.smard.ok, null);
  assert.ok(fx.hits.every((h) => h.includes('csv_export')), 'nur der Gasverbrauch wurde abgerufen');
  assert.equal(f3.data.power, undefined);
  store.close();
});

// Extreme Lage: alles weit über Normal
const extreme = (now) => ({
  power: { until: now, load: { now: 80000, normal: 60000, dev: 0.33 }, price: { now: 900, normal: 90, dev: 9 }, ren: { now: 0.1, normal: 0.5, dev: -40 }, mix: [], days: [] },
  gas: { until: now, now: 6000, normal: 3000, dev: 1 },
  storage: { until: now, now: 20, ref: 80, dev: -60 },
});

test('Wirkung: Komponenten begrenzt, Ziel je Wert begrenzt, höchstens 2 % je Handelstag, veraltete Daten neutral', () => {
  const now = Date.now();
  const sc = scores(extreme(now), now);
  for (const v of Object.values(sc.z)) assert.ok(Math.abs(v) <= 1.5);
  assert.ok(sc.index > 120 && sc.index <= 130, `Index ${sc.index}`);
  assert.equal(scores(null, now).index, 100);
  assert.equal(scores(null, now).active, false);
  // veraltet: Stromdaten älter als 6 Tage zählen nicht mehr
  const old = scores(extreme(now - 7 * DAY), now);
  assert.equal(old.z.p, 0);
  assert.equal(freshness(now - 4 * DAY, 3 * DAY, now) > 0 && freshness(now - 4 * DAY, 3 * DAY, now) < 1, true);
  const stocks = [{ kind: 'stock', symbol: 'CHMX', sector: 'materials' }, { kind: 'stock', symbol: 'HLIO', sector: 'energy' }, { kind: 'stock', symbol: 'X1', sector: 'industry' },
    { kind: 'stock', symbol: 'MEDX', sector: 'pharma' }, { kind: 'commodity', symbol: 'GAS' }, { kind: 'commodity', symbol: 'GOLD' }];
  for (const [name, m] of Object.entries(STRENGTH)) {
    const t = targetsFor(sc.z, stocks, m);
    for (const [sym, v] of Object.entries(t)) {
      const cap = sym === 'GAS' ? GAS_HARD_CAP : Math.min(CAP * m, HARD_CAP);
      assert.ok(Math.abs(v) <= cap + 1e-12, `${name} ${sym}: ${v}`);
    }
    assert.ok(t.CHMX < 0 && t.HLIO > 0 && t.GAS > 0, `${name}: Richtung`);
    assert.equal(t.MEDX, undefined, 'Pharma hängt nicht an der Energielage');
    assert.equal(t.GOLD, undefined);
  }
  assert.ok(Math.abs(targetsFor(sc.z, stocks, STRENGTH.spuerbar).CHMX) >= 0.04, 'spürbar: deutliche Wirkung bei extremer Lage');
  assert.deepEqual(targetsFor(sc.z, stocks, 0), {});
  // Annäherung: höchstens MAX_PER_DAY je Handelstag, auch bei großen Zeitsprüngen pro Tag
  const t = targetsFor(sc.z, stocks, STRENGTH.stark);
  let cur = {};
  cur = approach(cur, t, 1);
  for (const v of Object.values(cur)) assert.ok(Math.abs(v) <= MAX_PER_DAY + 1e-12);
  for (let i = 0; i < 40; i++) cur = approach(cur, t, 0.5);
  for (const [k, v] of Object.entries(t)) assert.ok(Math.abs(cur[k] - v) < 1e-3, `${k} erreicht das Ziel`);
  // zurück zu neutral (Daten weg oder abgeschaltet)
  for (let i = 0; i < 40; i++) cur = approach(cur, {}, 0.5);
  for (const v of Object.values(cur)) assert.ok(Math.abs(v) < 1e-3);
});

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-energie-g-'))), now: () => clock.t });
  return { g, clock };
}

test('Spiel: Energielage wirkt langsam über den inneren Wert (Ursache „Energielage“), ohne Daten neutral', () => {
  const { g } = setup();
  const chmx = g.stocks.get('CHMX'), hlio = g.stocks.get('HLIO'), gas = g.stocks.get('GAS'), medx = g.stocks.get('MEDX');
  // ohne Datenquelle (z. B. in der Vorjahres-Simulation): nichts passiert
  const f0 = chmx.fair;
  g.energy.tick(60_000, true);
  assert.equal(chmx.fair, f0);
  assert.deepEqual(g.energy.applied, {});
  assert.equal(g.energy.publicView().active, false);

  g.energyFeed = { data: extreme(Date.now()) };
  const before = { chmx: chmx.fair, hlio: hlio.fair, gas: gas.fair, medx: medx.fair };
  // außerhalb des fortlaufenden Handels bewegt sich nichts
  g.energy.tick(60_000, false);
  assert.equal(chmx.fair, before.chmx);
  // ein Handelstag (Turbo: 60 s) in kleinen Takten
  for (let i = 0; i < 60; i++) g.energy.tick(1000, true);
  const lr = (a, b) => Math.log(a / b);
  assert.ok(chmx.fair < before.chmx && hlio.fair > before.hlio && gas.fair > before.gas, 'Chemie fällt, Erzeuger und Gas steigen');
  assert.ok(Math.abs(lr(chmx.fair, before.chmx)) <= MAX_PER_DAY + 0.002, `CHMX ${lr(chmx.fair, before.chmx)} an einem Tag`);
  assert.equal(medx.fair, before.medx, 'Pharma unberührt');
  const causes = g.causes.view('CHMX').flatMap((d) => d.items.map((x) => x.label));
  assert.ok(causes.includes(CAUSE), `Ursache „Energielage“ (${causes.join(', ')})`);
  // viele Tage: Ziel erreicht, aber nie über der Grenze
  for (let i = 0; i < 600; i++) g.energy.tick(1000, true);
  const total = lr(chmx.fair, before.chmx);
  assert.ok(total < -0.03 && total >= -(CAP + 0.004), `CHMX gesamt ${total}`);
  assert.ok(Math.abs(g.energy.applied.CHMX) <= CAP + 1e-9);
  // Bevölkerung spürt die Energiekosten (begrenzt)
  const cp = g.energy.costPressure();
  assert.ok(cp > 0.5 && cp <= 1);
  // Daten weg → Wirkung baut sich langsam wieder ab
  g.energyFeed = { data: null };
  for (let i = 0; i < 60; i++) g.energy.tick(1000, true);
  assert.ok(Math.abs(g.energy.applied.CHMX ?? 0) < CAP && Math.abs(g.energy.applied.CHMX ?? 0) > CAP - MAX_PER_DAY - 0.003, 'kein Sprung zurück');
  // abgeschaltet: Ziel neutral
  settings.energy.enabled = false;
  assert.equal(g.energy.costPressure(), 0);
  settings.energy.enabled = true;
  // Zustand wird gespeichert
  const snap = g.metaSnapshot().energy;
  assert.ok(snap && typeof snap.applied === 'object' && Array.isArray(snap.hist));
});

test('Spielmeldungen: nur bei deutlichen Abweichungen, fiktive Institution, Mindestabstand, keine Kurssprünge', () => {
  const { g } = setup();
  const now = Date.now();
  const calm = { power: { until: now, load: { now: 60000, normal: 60000, dev: 0 }, price: { now: 100, normal: 100, dev: 0 }, ren: { now: 0.5, normal: 0.5, dev: 0 } }, gas: { until: now, dev: 0.02 }, storage: { until: now, dev: 1 } };
  assert.equal(g.energy.onData(calm), null);
  assert.equal(newsCandidates(calm, scores(calm, now), now).length, 0);
  const fair = g.stocks.get('CHMX').fair;
  const n = g.energy.onData(extreme(now));
  assert.ok(n, 'Meldung bei extremer Lage');
  assert.equal(n.source, 'Netzagentur Wiborien');
  assert.match(n.title, /Wiborien/);
  assert.doesNotMatch(n.title, /Bundesnetzagentur|SMARD|Deutschland|Trading Hub/);
  assert.equal(g.news[0].id, n.id);
  assert.equal(g.stocks.get('CHMX').fair, fair, 'die Meldung selbst bewegt keinen Kurs');
  assert.equal(g.energy.onData(extreme(now)), null, 'Mindestabstand');
  settings.energy.news = false;
  g.energy.news.at = 0;
  assert.equal(g.energy.onData(extreme(now)), null, 'abschaltbar');
  settings.energy.news = true;
  // alle Meldungstexte ohne echte Institutionen
  for (const c of newsCandidates(extreme(now), scores(extreme(now), now), now)) assert.doesNotMatch(c.title, /Bundesnetzagentur|SMARD|Trading Hub|AGSI/);
});
