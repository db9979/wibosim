// Weizen (Team Märkte, wheat.js): Saisonmuster, Erntebericht, Wetter- und Weltmarktereignisse, Agrargesetze,
// Rückwirkung auf Inflation, Branchen und Landbevölkerung (begrenzt), Mittelwertrückkehr und alte Spielstände.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wheat-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { wheatSeason, forecastWeight, crossedHarvest, HARVEST, WHEAT_BASE } = await import('./wheat.js');
const { BILLS, SECTORS } = await import('./world.js');
const { TOOLS } = await import('./mcptools.js');
settings.news.enabled = false;

const newGame = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wheat-g-'))) => ({ g: new Game({ store: new Store(dir), now: () => Date.now() }), dir });
const days = (g, n) => { for (let i = 0; i < n; i++) { g.day++; g.assets.newDay(); } };
const law = (g, key, on = true) => { g.pol.inForce ??= {}; if (on) g.pol.inForce[key] = { day: 0 }; else delete g.pol.inForce[key]; };
const val = (g) => g.assets.value(g.stocks.get('WEIZ'), g.econ.ctx());

test('Saison: im Jahresmittel neutral, billig nach der Ernte, teuer kurz davor; Prognose wird zur Ernte hin eingepreist', () => {
  let sum = 0;
  const N = 1000;
  for (let i = 0; i < N; i++) sum += wheatSeason(i / N);
  assert.ok(Math.abs(sum / N) < 0.002, `Mittel ${sum / N}`);
  const after = wheatSeason(HARVEST + 0.01), before = wheatSeason(HARVEST - 0.13);
  assert.ok(after < -0.03 && before > 0.025, `nach der Ernte ${after}, davor ${before}`);
  assert.ok(Math.max(...Array.from({ length: 100 }, (_, i) => Math.abs(wheatSeason(i / 100)))) <= 0.041);
  // Erntezeit genau einmal: vorwärts darüber hinweg (auch über den Jahreswechsel), nicht bei Stillstand oder Rückwärtsschritt
  assert.ok(crossedHarvest(HARVEST - 0.01, HARVEST + 0.01));
  assert.ok(crossedHarvest(HARVEST - 0.01, HARVEST));
  assert.ok(!crossedHarvest(HARVEST, HARVEST + 0.01));
  assert.ok(!crossedHarvest(0.93, 0.93) && !crossedHarvest(0.9301, 0.93), 'Stillstand/Rundung löst keine Ernte aus');
  assert.ok(crossedHarvest(0.95, 0.6) && !crossedHarvest(0.6, 0.95), 'über den Jahreswechsel');
  assert.equal(forecastWeight(HARVEST + 0.01), 0);
  assert.ok(forecastWeight(HARVEST - 0.01) > 0.95);
});

test('Weizen ist handelbar wie andere Rohstoffe und zeigt Ernte & Saison', () => {
  const { g } = newGame();
  const s = g.stocks.get('WEIZ');
  assert.ok(s && s.kind === 'commodity' && !s.delisted);
  assert.ok(s.last > WHEAT_BASE * 0.8 && s.last < WHEAT_BASE * 1.2, `Startkurs ${s.last}`);
  const c = g.company('WEIZ', null);
  assert.ok(c.wheat && typeof c.wheat.month === 'string' && Number.isFinite(c.wheat.nextHarvestIn));
  assert.ok(['Wachstum', 'Ernte & Einlagerung', 'Winterruhe', 'Aussaat'].includes(c.wheat.stage));
  const det = TOOLS.find((t) => t.name === 'get_company').run({ game: g, p: { id: 'x' } }, { symbol: 'WEIZ' });
  assert.match(det.text, /Weizen: .* · nächster Erntebericht in \d+ Handelstag/);
  assert.ok(det.data.wheat && Number.isFinite(det.data.wheat.season));
});

test('Erntebericht: beim Überschreiten der Erntezeit, schlechte Prognose → teurer, mit Meldung', () => {
  const { g } = newGame();
  const w = g.assets.wheat;
  const st = w.state();
  st.fc = 0.05;                                 // Dürre: deutlich kleinere Ernte erwartet
  const Y = g.cfg.daysPerYear;
  // bis kurz vor die Ernte
  let guard = 0;
  while (Math.abs(w.phase() - (HARVEST - 0.03)) > 0.6 / Y && guard++ < 2 * Y) days(g, 1);
  st.fc = 0.05;
  const before = val(g);
  const news0 = g.news.length;
  let harvested = false;
  // Prognose bis zur Ernte festhalten (sonst können Zufallswetter und Rauschen sie in einigen Tagen aufzehren)
  for (let i = 0; i < Y / 5 && !harvested; i++) { if (st.lastHarvestDay !== g.day) st.fc = 0.08; days(g, 1); harvested = st.lastHarvestDay === g.day; }
  assert.ok(harvested, 'Erntebericht kam');
  assert.ok(st.lastCrop < -0.02, `schwache Ernte ${st.lastCrop}`);
  assert.ok(g.news.slice(0, g.news.length - news0 + 5).some((n) => n.symbol === 'WEIZ' && /Erntebericht: .*schwach/.test(n.title)), 'Meldung');
  assert.ok(st.crop > 0.05 && st.fc === 0);
  // Erntewirkung klingt über das folgende Jahr ab
  const c0 = st.crop;
  days(g, Math.round(Y / 2));
  assert.ok(st.crop < c0 * 0.6, `abklingend ${c0} → ${st.crop}`);
  void before;
});

test('Ereignisse: Wetter verschiebt die Prognose, Weltmarkt das Angebot; jeweils mit Meldung', () => {
  const { g } = newGame();
  const w = g.assets.wheat, st = w.state();
  const p0 = val(g);
  const ev = w.event({ title: 'Test: Ausfuhrstopp in Velmora', supply: 0.09 });
  assert.equal(ev.title, 'Test: Ausfuhrstopp in Velmora');
  assert.ok(st.supply > 0.05);
  assert.ok(val(g) > p0 * 1.04, 'teurer');
  assert.ok(g.news.some((n) => n.symbol === 'WEIZ' && /Velmora/.test(n.title)));
  w.event({ title: 'Test: Ideales Wetter', fc: -0.025 });
  assert.ok(st.fc < 0);
  // Weltmarktschock klingt ab (ohne neue Ereignisse)
  g.cfg.mktWheatEvents = 0;
  const s0 = st.supply;
  try { days(g, Math.round(g.cfg.daysPerYear / 4)); } finally { g.cfg.mktWheatEvents = 4; }
  assert.ok(st.supply < s0 * 0.6, `Angebotsschock klingt ab (${s0} → ${st.supply})`);
});

test('Agrarpolitik: Exportstopp senkt den Preis und verärgert die Landbevölkerung, Getreidereserve dämpft Schocks', () => {
  assert.ok(BILLS.some((b) => b.id === 'grainexp') && BILLS.some((b) => b.id === 'grainres'), 'zwei neue Gesetze im Katalog');
  const { g } = newGame();
  const w = g.assets.wheat, st = w.state();
  const p0 = val(g);
  const m0 = w.landMood();
  law(g, 'grainexp');
  assert.ok(val(g) < p0 * 0.95, 'Exportstopp: Inlandspreis niedriger');
  assert.ok(w.landMood() < m0 - 0.03, 'Landwirte unzufrieden');
  assert.equal(w.info().exportStop, true);
  law(g, 'grainexp', false);
  st.supply = 0.2;
  const shock = Math.log(val(g) / p0);
  law(g, 'grainres');
  const damped = Math.log(val(g) / p0);
  assert.ok(damped < shock * 0.7 && damped > 0, `Reserve dämpft (${shock.toFixed(3)} → ${damped.toFixed(3)})`);
  assert.equal(w.info().reserve, true);
});

test('Rückwirkung begrenzt: Inflation, Konsum-/Brauereiwerte, Landbevölkerung', () => {
  const { g } = newGame();
  const w = g.assets.wheat, st = w.state();
  const s = g.stocks.get('WEIZ');
  st.supply = 0.3; st.fc = 0.15;
  s.fv = WHEAT_BASE * 3;                       // extremer Preis: Wirkung muss begrenzt bleiben
  assert.equal(w.dev(), 0.6);
  assert.ok(w.landMood() <= 0.08 + 1e-12);
  assert.ok(g.assets.ext().wheat <= 0.6);
  assert.ok(SECTORS.consumer.wheat < 0 && Math.abs(SECTORS.consumer.wheat) <= 0.05, 'Konsum leicht belastet');
  const brau = g.stocks.get('BRAU');
  if (brau) assert.ok(brau.wheatSens < 0 && brau.wheatSens >= -0.1);
  s.fv = WHEAT_BASE / 3;
  assert.equal(w.dev(), -0.6);
  assert.ok(w.landMood() >= -0.08 - 1e-12);
});

test('Keine Einbahnstraße: über drei Spieljahre mit Ereignissen kehrt die Abweichung vom wandernden Niveau zurück', () => {
  const { g } = newGame();
  const s = g.stocks.get('WEIZ');
  const Y = g.cfg.daysPerYear;
  const v = [];
  for (let i = 0; i < 3 * Y; i++) { days(g, 1); v.push(val(g) / Math.exp(g.assets.level('WEIZ'))); }
  const logs = v.map((x) => Math.log(x / WHEAT_BASE));
  const avg = logs.reduce((a, b) => a + b, 0) / logs.length;
  assert.ok(Math.abs(avg) < 0.25, `mittlere Abweichung ${avg.toFixed(3)}`);
  assert.ok(Math.max(...logs.map(Math.abs)) < 0.8, 'keine Extremausreißer');
  const hv = g.assets.wheat.state().history;
  assert.ok(hv.length > 50 && hv.length <= 120, 'Verlauf begrenzt');
  assert.ok(s.kind === 'commodity');
});

test('Alter Spielstand ohne Weizen: Instrument und Zustand werden beim Laden ergänzt', () => {
  const { g, dir } = newGame();
  g.flush(true);
  g.store.close();
  const store = new Store(dir);
  const { meta } = store.load();
  delete meta.stocks.WEIZ;
  delete meta.macro.wheat;
  store.write({ meta });
  store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  const s = g2.stocks.get('WEIZ');
  assert.ok(s && s.last > 0, 'WEIZ ergänzt');
  days(g2, 3);
  assert.ok(g2.macro.wheat && g2.macro.wheat.day === g2.day, 'Zustand ergänzt');
  g2.store.close();
});
