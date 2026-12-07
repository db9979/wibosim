import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { ruleImpact, validateImpact, validateVoices, Population, GROUPS } = await import('./population.js');
const { BILLS } = await import('./world.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, popEnabled: true, popProtests: true, popStrength: 1 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pop-'));
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const bill = (id) => BILLS.find((b) => b.id === id);

test('Bevölkerung: Gesetze treffen Gruppen nachvollziehbar (Regeln, Spielervorlagen, Aufhebungen)', () => {
  const mw = ruleImpact(bill('minwage'));
  assert.ok(mw.arbeit > 0.1 && mw.unter < -0.1, 'Mindestlohn: Beschäftigte dafür, Unternehmen dagegen');
  const co2 = ruleImpact(bill('co2'));
  assert.ok(co2.land < -0.1 && co2.jung > 0.05, 'CO₂-Preis: Land dagegen, Junge dafür');
  assert.ok(ruleImpact(bill('retire')).rente < -0.2, 'Rentenreform ärgert Rentner');
  // Spielervorlage ohne Tabelle: Abgabe auf eine Branche
  const levy = ruleImpact({ id: 'pp-x', axis: 'staat', cost: -0.3, effects: { industry: -0.05 }, macro: {} });
  assert.ok(levy.unter < 0 && levy.arbeit < 0.05, `Sonderabgabe: ${JSON.stringify(levy)}`);
  const green = ruleImpact({ id: 'pp-y', axis: 'oeko', cost: 0.35, effects: { energy: 0.035 }, macro: { gdp: 0.04 } });
  assert.ok(green.jung > 0.1, 'grüne Offensive gefällt den Jungen');
  for (const b of BILLS) for (const v of Object.values(ruleImpact(b))) assert.ok(Math.abs(v) <= 0.35);
  // Prüfung von Antworten des Sprachmodells
  assert.deepEqual(validateImpact({ groups: { arbeit: 5, rente: -0.1, boese: 1 }, reason: '<b>weil</b> https://x.y teuer' }).groups, { arbeit: 0.35, rente: -0.1 });
  assert.equal(validateImpact({ foo: 1 }), null);
  const v = validateVoices({ voices: [{ group: 'arbeit', who: 'Pflegekraft <script>', text: 'Das hilft uns wirklich sehr im Alltag.' }, { group: 'x', text: 'nein nein nein' }] });
  assert.equal(v.length, 1);
  assert.ok(!/[<>]/.test(v[0].who + v[0].text));
});

test('Bevölkerung: Stimmung folgt Gesetz und Wirtschaft, wirkt auf Umfragen und Konsumklima, Aufhebung spiegelt', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const pop = g.pop;
  assert.ok(pop instanceof Population);
  // Wirtschaft neutral halten, damit nur das Gesetz wirkt
  const pub = g.econ.macro.published ?? g.econ.macro;
  Object.assign(pub, { unemployment: 5.8, inflation: 2, gdp: (await import('./world.js')).TREND_GDP });
  for (const k of Object.keys(GROUPS)) pop.mood[k] = 0;
  pop.climate = 0;
  g.pop.onLaw(bill('minwage'));
  assert.ok(g.news.some((n) => n.source === 'Bürgerstimmen' && n.title.includes('Mindestlohn')), 'Bürgerstimmen als Meldung');
  assert.equal(pop.lastLaw.by, 'regeln');
  const startDay = g.day;
  for (let i = 0; i < 5; i++) { g.day = startDay + i + 1; pop.newDay(); }
  assert.ok(pop.mood.arbeit > 0.08, `Beschäftigte zufrieden: ${pop.mood.arbeit}`);
  assert.ok(pop.mood.unter < -0.08, `Unternehmen verärgert: ${pop.mood.unter}`);
  const v = pop.view();
  assert.equal(v.groups.length, 5);
  assert.ok(v.groups.find((x) => x.id === 'arbeit').reasons.some((r) => r.label.includes('Mindestlohn')));
  assert.ok(v.climateHist.length >= 5);
  // Umfragen: Regierungsparteien profitieren von zufriedenen Wählern
  g.gov.coalition = { parties: ['suw'], leader: 'suw', agenda: [] };
  for (const k of Object.keys(GROUPS)) pop.mood[k] = 0.6;
  assert.ok(pop.pollDrift('suw') > 0);
  for (const k of Object.keys(GROUPS)) pop.mood[k] = -0.6;
  assert.ok(pop.pollDrift('suw') < 0, 'unzufriedene Bevölkerung straft die Regierung ab');
  assert.ok(pop.pollDrift('bb') > 0, 'Opposition, die unzufriedene Gruppen anspricht, gewinnt');
  // Konsumklima: Stimmungseinbruch drückt Konsumwerte
  const cons = [...g.stocks.values()].find((s) => s.kind === 'stock' && s.sector === 'consumer');
  const tech = [...g.stocks.values()].find((s) => s.kind === 'stock' && s.sector === 'tech');
  for (const k of Object.keys(GROUPS)) pop.mood[k] = 0;
  pop.climate = 0;
  pop.impulses = [{ group: 'arbeit', amt: -0.9, label: 'Test', day: g.day }, { group: 'rente', amt: -0.9, label: 'Test', day: g.day }];
  settings.game.popProtests = false;
  const f0 = cons.fair, t0 = tech.fair;
  g.day++; pop.newDay();
  assert.ok(cons.fair < f0, 'Konsum leidet unter schlechter Stimmung');
  assert.equal(tech.fair, t0, 'Technologie unberührt');
  assert.ok(g.causes.view(cons.symbol).some((d) => d.items.some((x) => x.label.startsWith('Konsumklima'))));
  // Aufhebung: spiegelbildliche Reaktion
  pop.impulses = [];
  pop.onLaw({ id: 'repeal:minwage', repeals: 'minwage', title: 'Aufhebung: Anhebung des Mindestlohns', axis: 'staat', effects: {}, macro: {}, cost: 0 });
  const rep = pop.lastLaw.groups;
  assert.ok(rep.arbeit < -0.1 && rep.unter > 0.1, `Aufhebung spiegelt: ${JSON.stringify(rep)}`);
  settings.game.popProtests = true;
});

test('Bevölkerung: Proteste, Streiks mit Einigung und Zugeständnisse; Zustand übersteht Neustart', () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const pop = g.pop;
  const orig = Math.random;
  Math.random = () => 0.01;   // Proteste sicher auslösen
  try {
    for (const k of Object.keys(GROUPS)) pop.mood[k] = -0.95;
    pop.impulses = Object.keys(GROUPS).map((k) => ({ group: k, amt: -1, label: 'Test', day: g.day }));
    g.gov.coalition ??= { parties: ['wvp'], leader: 'wvp', agenda: [] };
    const deficit = g.gov.budget.structural;
    const ind = [...g.stocks.values()].filter((s) => s.kind === 'stock');
    const before = Object.fromEntries(ind.map((s) => [s.symbol, s.fair]));
    g.day++; pop.newDay();
    assert.ok(pop.events.some((e) => e.kind === 'strike'), 'Streik');
    assert.ok(pop.events.some((e) => e.kind === 'protest'), 'Protest');
    assert.ok(pop.strikes.filter((s) => !s.silent).length === 1);
    const sec = pop.strikes.find((s) => !s.silent).sector;
    assert.ok(ind.filter((s) => s.sector === sec).every((s) => s.fair < before[s.symbol]), 'Streik drückt die Branche');
    assert.ok(g.news.some((n) => n.source === 'Wiborien Aktuell' && /Warnstreik/.test(n.title)));
    // zweite Protestwelle → Zugeständnis
    g.day += 5; pop.newDay();
    assert.ok(pop.events.some((e) => e.kind === 'concession'), 'Regierung lenkt ein');
    assert.ok(g.gov.budget.structural > deficit, 'Zugeständnis kostet den Haushalt');
    // Streik endet spätestens nach drei Tagen mit Einigung
    for (let i = 0; i < 4; i++) { g.day++; pop.newDay(); }
    assert.ok(pop.events.some((e) => e.kind === 'strikeEnd'));
  } finally { Math.random = orig; }
  const snap = JSON.parse(JSON.stringify(pop.snapshot()));
  const again = new Population(g, snap);
  assert.deepEqual(again.mood, pop.mood);
  assert.equal(again.events.length, pop.events.length);
});

test('Bevölkerung: Sprachmodell verfeinert die Wirkung nur gemischt und begrenzt', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const pop = g.pop;
  settings.game.popLlm = true;
  pop.setLlm({ chat: async () => ({ groups: { arbeit: 0.3, rente: 0.3, unter: 0.3, jung: 0.3, land: 0.3 }, reason: 'Alle profitieren.', voices: [{ group: 'land', who: 'Landwirt aus Oberwald', text: 'Endlich hört uns mal jemand zu.' }] }) });
  const b = { id: 'pp-abc', key: 'pp:abgabe:banks', title: 'Sonderabgabe für Banken', axis: 'staat', cost: -0.3, effects: { banks: -0.05 }, macro: {} };
  const rule = ruleImpact(b);
  pop.onLaw(b);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(pop.lastLaw.by, 'llm');
  assert.equal(pop.lastLaw.reason, 'Alle profitieren.');
  assert.equal(pop.lastLaw.groups.unter, Math.round((0.5 * rule.unter + 0.15) * 100) / 100, 'Hälfte Regeln, Hälfte Sprachmodell');
  assert.ok(g.news.some((n) => n.source === 'Bürgerstimmen' && n.title.includes('Oberwald')));
  pop.setLlm(null);
});
