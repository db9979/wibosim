// Wirkungsbudget: dieselbe Geschichte aus vielen Quellen wirkt nur einmal voll, und je Thema/Branche sättigt die
// Wirkung über ein gleitendes Fenster. Mehr Quellen dürfen nicht mehr Volatilität erzeugen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-budget-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { analyze } = await import('./newsanalysis.js');
const { newsItem } = await import('./news.js');
const { NewsBudget, storyKey, sameStory, echoFactor, saturate, BUDGET, toneFactor, TONE_SOFT } = await import('./newsbudget.js');
const { STORIES, SOURCES, schedule } = await import('../scripts/newsstories.mjs');
settings.news.enabled = false;

const asNews = (title, source = 'Test', weight = 1, id = Math.random()) => newsItem({ key: `t-${id}`, title, link: null }, analyze(title), { name: source, weight }, false);
const key = (title) => { const n = asNews(title); return storyKey(n); };

test('Geschichten bündeln: Formulierungen derselben Geschichte ja, Gegenrichtung und fremde Geschichten nein', (t) => {
  let same = 0, sameN = 0, cross = 0, crossN = 0, opposite = 0;
  const keys = STORIES.map((s) => s.variants.map(key));
  for (let i = 0; i < STORIES.length; i++) {
    const v = keys[i];
    for (let a = 0; a < v.length; a++) for (let b = a + 1; b < v.length; b++) { sameN++; if (sameStory(v[a], v[b])) same++; }
    for (let j = i + 1; j < STORIES.length; j++) {
      // Paare: gerade/ungerade Nachbarn sind Gegengeschichten (fed-cut ↔ fed-hike …)
      const pair = Math.floor(i / 2) === Math.floor(j / 2);
      for (const x of v) for (const y of keys[j]) {
        const m = sameStory(x, y);
        if (pair) { if (m) opposite++; } else { crossN++; if (m) cross++; }
      }
    }
  }
  t.diagnostic(`gleiche Geschichte erkannt: ${same}/${sameN} · fremde zusammengelegt: ${cross}/${crossN} · Gegengeschichte: ${opposite}`);
  assert.ok(same / sameN >= 0.7, `nur ${same}/${sameN} Formulierungen derselben Geschichte erkannt`);
  assert.equal(opposite, 0, 'Gegengeschichte (andere Richtung) als dieselbe Geschichte gezählt');
  assert.ok(cross / crossN <= 0.03, `${cross}/${crossN} fremde Geschichten zusammengelegt`);
});

test('Folgemeldungen: 20 Wiederholungen wirken zusammen höchstens wie 1,75 Meldungen', () => {
  let s = 0;
  for (let k = 0; k <= 20; k++) s += echoFactor(k);
  assert.ok(s <= 1.75 + 1e-9, `Summe ${s}`);
  assert.equal(echoFactor(0), 1);
  assert.equal(echoFactor(1), 0.3);
});

test('Budget: bis zur Kniestelle voll, darüber sättigend; Gegenrichtung hat eigenes Budget', () => {
  const b = new NewsBudget();
  const t = Date.UTC(2027, 0, 4, 10);
  assert.equal(b.take({ 'topic:oil': 0.5 }, t)['topic:oil'], 1);
  let eff = 0.5;
  for (let i = 0; i < 40; i++) eff += b.take({ 'topic:oil': 0.5 }, t + i * 60_000)['topic:oil'] * 0.5;
  assert.ok(eff <= BUDGET.topic.cap + 1e-9, `wirksame Last ${eff} über der Obergrenze`);
  assert.ok(eff >= BUDGET.topic.knee, 'Budget zu knapp');
  assert.equal(b.take({ 'topic:oil': -0.5 }, t + 3_600_000)['topic:oil'], 1, 'Gegenmeldung gedämpft');
  // nach dem Fenster wieder frisch
  assert.equal(b.take({ 'topic:oil': 0.5 }, t + 7 * 3_600_000)['topic:oil'], 1);
  assert.equal(saturate(10, { knee: 1, cap: 2 }) < 2, true);
});

test('Grundton (Abschnitt 62): Dauerton 3 : 1 summiert sich nicht auf, neue Lage und Gegenmeldung wirken voll', (t) => {
  const t0 = Date.UTC(2027, 0, 4, 0);
  // 20 Tage lang je Tag 9 schlechte und 3 gute Meldungen (Last 0,5) gleichmäßig über den Tag
  const run = (toneHalfLifeMs) => {
    const b = new NewsBudget(toneHalfLifeMs === undefined ? {} : { toneHalfLifeMs });
    let net = 0;
    for (let i = 0; i < 20 * 12; i++) {
      const x = i % 4 === 3 ? 0.5 : -0.5;
      net += b.take({ mood: x }, t0 + i * 2 * 3_600_000).mood * x;
    }
    return { b, net };
  };
  const off = run(0), on = run();
  t.diagnostic(`wirksame Nettolast nach 20 Tagen: ohne Grundton ${off.net.toFixed(1)}, mit ${on.net.toFixed(1)}`);
  assert.ok(off.net < -40, `Messung ohne Dauerton? ${off.net}`);
  assert.ok(on.net > 0.3 * off.net, `Dauerton summiert sich weiter auf: ${on.net.toFixed(1)} gegenüber ${off.net.toFixed(1)}`);
  // Gegenmeldung wirkt voll, eine neue Lage auf frischem Budget bis zur Sättigungsgrenze ebenfalls
  const tEnd = t0 + 20 * 24 * 3_600_000;
  assert.equal(on.b.take({ mood: 0.5 }, tEnd).mood, 1);
  const fresh = new NewsBudget();
  let eff = 0;
  for (let i = 0; i < 6; i++) eff += fresh.take({ 'sector:tech': -0.15 }, t0 + i * 60_000)['sector:tech'] * 0.15;
  assert.ok(Math.abs(eff - 0.9) < 1e-9, `neue Lage gedämpft: ${eff}`);
  assert.equal(toneFactor(-5, 3), 1);
  assert.equal(toneFactor(3, 3), 1);
  assert.ok(Math.abs(toneFactor(3 + TONE_SOFT, 3) - 0.5) < 1e-9);
  // Gedächtnis klingt ab: nach 8 Wochen ohne Meldungen wieder voll
  assert.equal(on.b.take({ mood: -0.5 }, tEnd + 56 * 24 * 3_600_000).mood, 1);
});

/** Spiel mit festem Zufall; liefert Summe |Sprung des fairen Werts| (Indexwerte Ø + Öl/Gas/Gold) über alle Meldungen */
function impulse(items, { budget }) {
  settings.game.newsBudget = budget;
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-budget-g-'))), now: () => Date.now() });
  const stocks = [...g.stocks.values()].filter((s) => s.kind === 'stock');
  const assets = ['OEL', 'GAS', 'GOLD'].map((k) => g.stocks.get(k));
  const rnd = Math.random, now = Date.now;
  let sum = 0;
  try {
    Math.random = () => 0.5;
    for (const it of items) {
      Date.now = () => it.ts;
      const f0 = stocks.map((s) => s.fair), a0 = assets.map((s) => s.fair);
      g.addNews(asNews(it.title, it.source, it.weight, it.key));
      sum += stocks.reduce((a, s, i) => a + Math.abs(Math.log(s.fair / f0[i])), 0) / stocks.length;
      sum += assets.reduce((a, s, i) => a + Math.abs(Math.log(s.fair / a0[i])), 0);
    }
  } finally { Math.random = rnd; Date.now = now; settings.game.newsBudget = true; }
  return sum;
}

test('Dieselbe Geschichte aus 15 Quellen wirkt höchstens doppelt so stark wie aus einer', (t) => {
  const t0 = Date.UTC(2027, 0, 4, 10);
  const v = STORIES.find((s) => s.id === 'opec-cut').variants;
  const one = impulse([{ ts: t0, title: v[0], source: 'A', weight: 1, key: 'x0' }], { budget: true });
  const many = impulse(SOURCES.map((s, i) => ({ ts: t0 + i * 120_000, title: v[i % v.length], source: s.name, weight: 1, key: `x${i}` })), { budget: true });
  t.diagnostic(`15 Quellen: ${(many / one).toFixed(2)}× der Einzelmeldung`);
  assert.ok(one > 0);
  assert.ok(many <= 2 * one, `15 Quellen: ${(many / one).toFixed(2)}× der Einzelmeldung`);
});

test('Gleiche Nachrichtenlage über 3 und 15 Quellen: Gesamtimpuls in derselben Größenordnung', (t) => {
  const t0 = Date.UTC(2027, 0, 4, 0);
  const all = schedule(3, t0, 2).map((x) => ({ ...x, source: SOURCES[x.src].name, weight: SOURCES[x.src].weight }));
  const few = all.filter((x) => x.src < 3);
  const on3 = impulse(few, { budget: true }), on15 = impulse(all, { budget: true });
  const off3 = impulse(few, { budget: false }), off15 = impulse(all, { budget: false });
  const rOn = on15 / on3, rOff = off15 / off3;
  t.diagnostic(`Impuls (Summe |Δ ln fair|): ohne Budget 3 Quellen ${(off3 * 100).toFixed(1)} %, 15 Quellen ${(off15 * 100).toFixed(1)} % (${rOff.toFixed(2)}×) · mit Budget ${(on3 * 100).toFixed(1)} %, ${(on15 * 100).toFixed(1)} % (${rOn.toFixed(2)}×)`);
  assert.ok(rOn <= 1.8, `mit Budget: 15 Quellen = ${rOn.toFixed(2)}× von 3 Quellen`);
  assert.ok(rOn < rOff, `Budget wirkt nicht (${rOn.toFixed(2)} gegenüber ${rOff.toFixed(2)} ohne)`);
  assert.ok(on3 >= 0.75 * off3, `3 Quellen verlieren zu viel Wirkung (${(on3 / off3 * 100).toFixed(0)} %)`);
});
