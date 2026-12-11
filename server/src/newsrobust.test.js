// Nachrichtenbewertung robust: Tippfehler, Redewendungen, bloße Erwähnung von Krisen, Folgemeldungen und Einordnungssatz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-robust-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { analyze, einordnung, typoFix, TOPICS } = await import('./newsanalysis.js');
const { newsItem } = await import('./news.js');
settings.news.enabled = false;

const TANKER = 'Preis fällt kräftig: Tanker-Angriffe verlieren für Ölmarkt ihren Schrecken';
const TEASER = 'Trotz Irankrieg sinkt der Krisenaufschlag beim Öl.';

test('Tippfehler: falsch geschriebenes Signalwort dreht die Richtung nicht um', () => {
  const a = analyze(TANKER, TEASER), b = analyze(TANKER.replace('verlieren', 'verliehren'), TEASER);
  assert.ok(a.sentiment > 0 && b.sentiment > 0, `${a.sentiment} / ${b.sentiment}`);
  assert.equal(a.sentiment, b.sentiment);
  assert.deepEqual(a.topics, b.topics);
  assert.ok(a.topics.risk < 0 && a.topics.oil < 0);
  for (const [typo, word] of [['verliehren', 'verlieren'], ['verlieeren', 'verlieren'], ['verleiren', 'verlieren'], ['steiggen', 'steigen'],
    ['gesunkken', 'gesunken'], ['fälllt', 'fällt'], ['klettret', 'klettert'], ['zurückgegangn', 'zurückgegangen'], ['entspant', 'entspannt']]) {
    assert.equal(typoFix(typo), word, typo);
  }
  assert.ok(analyze('Ölpreis steiggt kräftig').topics.oil > 0);
  assert.ok(analyze('Inflation gesunkken').topics.inflation < 0);
});

test('Tippfehler: echte Wörter neben einem Signalwort bleiben, wie sie sind', () => {
  // je ein echtes Wort, das nur einen Buchstaben von einem Signal- oder Verneinungswort entfernt ist
  const near = ['verliehen', 'verliebt', 'gesungen', 'kleiner', 'denken', 'lenken', 'singen', 'linsen', 'gefühlt', 'gelehrt', 'locken', 'erfolgt',
    'stärke', 'straft', 'strafen', 'wachen', 'aufgeräumt', 'aufgesetzt', 'verdichtet', 'vernichtet', 'invertiert', 'aufgeben', 'gewinner', 'verlierer',
    'verlierern', 'gewonnen', 'belegung', 'werften', 'gebrannt', 'schießt', 'kürzeln', 'treibern', 'springer', 'gesunden', 'ausgefüllt', 'vermeiden',
    'können', 'einige', 'einzigen', 'abgewartet', 'billigen', 'drohne', 'drohnen', 'offenbart', 'schnecken', 'stürzt', 'stürzen', 'gesendet'];
  for (const w of near) assert.equal(typoFix(w), null, w);
  assert.equal(typoFix('verliren'), null, 'mehrdeutig (verlieren oder verloren): lieber nicht raten');
  // bekannte Wörter und Muster werden nie „korrigiert“
  for (const w of ['verlieren', 'steigt', 'ölpreis', 'krieg', 'tankerangriffe']) assert.equal(typoFix(w), null, w);
  assert.equal(analyze('Preis verliehen: Stiftung ehrt Forscherin').sentiment, 0);
  assert.ok(analyze('Die Ölpreise sind gefallen – Verbraucher zahlen kleiner Beträge').topics.oil < 0);
});

test('Redewendungen: Schrecken verlieren, Entwarnung, Beruhigung, Entspannung = weniger Krisenrisiko', () => {
  for (const t of ['Konflikt am Golf verliert seinen Schrecken', 'Angriffe auf Frachter haben ihren Schrecken verloren',
    'Entwarnung im Grenzkonflikt', 'Grenzkonflikt: Lage beruhigt sich', 'Spannungen im Südchinesischen Meer: Lage entspannt sich',
    'Konflikt um Taiwan: Kriegsangst lässt nach']) {
    const r = analyze(t);
    assert.ok((r.topics.risk ?? 0) < 0, `${t}: ${JSON.stringify(r.topics)}`);
    assert.ok(r.sentiment > 0, `${t}: ${r.sentiment}`);
  }
  // die Wendung gilt nur für Krisenthemen: „Ölpreis verliert seinen Schrecken“ ist kein Ölpreis-Rückgang durch die Wendung
  assert.equal(analyze('Beruhigung am Ölmarkt').topics.oil, undefined);
  // „Preis fällt“ gehört zum Preis, nicht zu den Angriffen
  const p = analyze('Preis fällt kräftig: Tanker-Angriffe im Roten Meer');
  assert.ok((p.topics.risk ?? 0) >= 0, JSON.stringify(p.topics));
  assert.ok(!p.reasons.some((r) => /Krisenrisiko ↓ \(„tankerangriffe … fällt/.test(r)), p.reasons.join(' | '));
  assert.ok(analyze('Krieg flaut ab').topics.risk < 0, 'Krieg + Richtungswort bleibt');
  assert.ok(analyze('Deeskalation im Nahen Osten beruhigt Anleger').topics.risk < 0, 'Entspannungswort kehrt Deeskalation nicht um');
});

test('Bloße Erwähnung: Krisenwort als Hintergrund treibt das Krisenrisiko nicht', () => {
  const a = analyze('Ölpreis sinkt', TEASER);
  assert.ok((a.topics.risk ?? 0) <= 0, JSON.stringify(a.topics));
  assert.ok(!a.reasons.some((r) => r.includes('irankrieg')), a.reasons.join(' | '));
  const b = analyze('Ölpreis steigt leicht', 'Der Irankrieg dauert an, Händler bleiben vorsichtig.');
  assert.equal(b.topics.risk, undefined, JSON.stringify(b.topics));
  const c = analyze('Trotz Krieg in Nahost: Dax klettert auf Rekordhoch');
  assert.ok((c.topics.risk ?? 0) <= 0 && c.sentiment > 0, JSON.stringify(c));
  // in der Überschrift mit Richtung zählt es weiter
  assert.ok(analyze('Krieg in Nahost eskaliert').topics.risk > 0);
  assert.ok(analyze('Raketenangriffe auf Öltanker im Golf').topics.risk > 0);
});

test('Keine widersprüchlichen Begründungen zu einem Thema in einer Meldung', () => {
  const titles = [[TANKER, TEASER], ['Konflikt eskaliert: Ölpreis steigt', 'Später beruhigt sich die Lage, die Waffenruhe hält.'],
    ['Waffenruhe hält – doch Angriffe gehen weiter', ''], ['Zölle steigen, Handelsabkommen in Sicht', 'Zollsenkung für Autos geplant.']];
  for (const [t, d] of titles) {
    const r = analyze(t, d);
    for (const k of Object.keys(TOPICS)) {
      const dirs = new Set(r.reasons.filter((x) => x.startsWith(`${TOPICS[k]} `)).map((x) => x.split(' ')[1]));
      assert.ok(dirs.size <= 1, `${t}: ${r.reasons.join(' | ')}`);
      if (dirs.size) assert.equal([...dirs][0], r.topics[k] > 0 ? '↑' : '↓', `${t}: Pfeil passt nicht zum Thema`);
    }
  }
});

test('Einordnungssatz: Branche nur, wenn bewegt, und in natürlicher Form', () => {
  const s = einordnung({ sentiment: -0.4, topics: { risk: 0.6 }, sectors: ['defense'], sectorImpact: { defense: 0.5 }, home: 1 }, 'x');
  assert.match(s, /Rüstungswerte/);
  assert.doesNotMatch(s, /die Branche/);
  // Branche ohne eigene Wirkung und ohne deutliche Stimmung: nicht nennen
  const t = einordnung({ sentiment: 0.02, topics: { gold: 0.3 }, sectors: ['defense'], sectorImpact: {}, home: 1 }, 'x');
  assert.doesNotMatch(t, /Rüstung|Verteidigung/);
  for (let i = 0; i < 40; i++) {
    const x = einordnung({ sentiment: 0.4, topics: {}, sectors: ['logistics'], home: 1 }, `t${i}`);
    assert.doesNotMatch(x, /die Branche/);
  }
});

// ------------------------------------------------------------ Folgemeldungen im Spiel
const item = (id, title, { sentiment = 0, topics = {}, sectors = [], sectorImpact = {}, strength = 0.7, region = 'welt', home = 1 } = {}) =>
  newsItem({ key: id, title, link: null }, { by: 'regeln', sentiment, topics, sectors, sectorImpact, strength, relevant: true, reasons: ['Testmeldung.'], region, regionBy: 'wort', home },
    { name: `Quelle ${id}`, weight: 1 }, false);

function game() {
  settings.game.newsBudget = true;
  return new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-robust-g-'))), now: () => Date.now() });
}
function moves(g, fn) {
  const before = new Map([...g.stocks.values()].map((s) => [s.symbol, s.fair]));
  fn();
  const out = {};
  for (const s of g.stocks.values()) { const d = Math.log(s.fair / before.get(s.symbol)); if (Math.abs(d) > 1e-9) out[s.symbol] = d; }
  return out;
}

test('Folgemeldung bewegt nie mehr Werte und nie stärker als die erste Meldung', () => {
  const g = game();
  const rnd = Math.random;
  try {
    Math.random = () => 0.5;
    const title = 'Tanker-Angriffe verlieren für Ölmarkt ihren Schrecken';
    const a = item('f1', title, { topics: { gold: 0.3 } });
    const m1 = moves(g, () => g.addNews(a));
    assert.deepEqual(a.affected, ['GOLD']);
    const b = item('f2', title, { sentiment: -0.6, topics: { gold: 0.5, risk: 0.7, oil: 0.4 }, sectors: ['defense', 'energy'], sectorImpact: { defense: 0.6, energy: 0.4 } });
    const m2 = moves(g, () => g.addNews(b));
    assert.equal(b.analysis.followUp, true);
    assert.ok(b.affected.every((s) => a.affected.includes(s)), `Folgemeldung bewegt ${b.affected.join(', ')}`);
    for (const [sym, d] of Object.entries(m2)) {
      assert.ok(m1[sym] !== undefined, `${sym} von der Folgemeldung neu bewegt`);
      assert.ok(Math.abs(d) <= Math.abs(m1[sym]) + 1e-12 && Math.sign(d) === Math.sign(m1[sym]), `${sym}: ${d} gegenüber ${m1[sym]}`);
    }
    assert.deepEqual(Object.keys(b.analysis.topics), ['gold'], 'keine neuen Themen durch die Folgemeldung');
    assert.deepEqual(b.sectors, []);
    assert.equal(b.analysis.region, 'welt');
    assert.equal(b.analysis.home, 1);
  } finally { Math.random = rnd; }
});

test('Folgemeldung: Richtung der Geschichte bleibt, klare Gegenmeldung schwach und gekennzeichnet', () => {
  const g = game();
  const rnd = Math.random;
  try {
    Math.random = () => 0.5;
    // schwache Gegenrichtung → Richtung der ersten Meldung
    const t1 = 'Rüstungskonzern Brandt erhält Großauftrag der Armee';
    const a = item('r1', t1, { sentiment: 0.4, topics: { risk: 0.5 }, sectors: ['defense'], sectorImpact: { defense: 0.6 }, region: 'inland' });
    g.addNews(a);
    const b = item('r2', t1, { sentiment: 0.1, topics: { risk: -0.15 }, sectors: ['defense'], sectorImpact: { defense: -0.3 }, strength: 0.4, region: 'inland' });
    g.addNews(b);
    assert.equal(b.analysis.followUp, true);
    assert.ok(!b.analysis.reframed);
    assert.ok(b.analysis.topics.risk > 0, JSON.stringify(b.analysis.topics));
    assert.ok(b.analysis.sectorImpact.defense > 0 && b.analysis.sectorImpact.defense <= 0.6);
    assert.ok(Math.abs(b.sentiment) <= Math.abs(a.sentiment));
    // klare, starke Gegenmeldung derselben Geschichte → gekennzeichnet, halb so stark, bewegt nur bekannte Werte
    const t2 = 'Notenbank Wiboriens: Lage an den Märkten weiter offen';
    const c = item('c1', t2, { sentiment: 0, topics: { risk: -0.15 }, region: 'inland' });
    g.addNews(c);
    const d = item('c2', t2, { sentiment: -0.6, topics: { risk: 0.6 }, strength: 0.8, region: 'inland' });
    g.addNews(d);
    assert.equal(d.analysis.followUp, true);
    assert.equal(d.analysis.reframed, true);
    assert.equal(d.sentiment, -0.3);
    assert.ok(d.affected.every((s) => (c.affected ?? []).includes(s)));
  } finally { Math.random = rnd; }
});

test('Einordnungssatz im Spiel nennt nur eine tatsächlich bewegte Branche', () => {
  const g = game();
  const rnd = Math.random;
  try {
    Math.random = () => 0.5;
    const r = analyze('Gold gefragt wie nie: Goldpreis steigt auf Rekordhoch');
    const n = newsItem({ key: 'e1', title: 'Gold gefragt wie nie: Goldpreis steigt auf Rekordhoch', link: null }, { ...r, sectors: ['defense'], sentiment: 0.02, lead: true,
      reasons: ['Gold ist gefragt – die Branche Verteidigung spürt das zuerst.', ...r.reasons.slice(1)] }, { name: 'Q', weight: 1 }, false);
    g.addNews(n);
    const moved = new Set(n.affected.map((s) => g.stocks.get(s)).filter((s) => s.kind === 'stock').map((s) => s.sector));
    assert.ok(!moved.has('defense'));
    assert.doesNotMatch(n.analysis.reasons[0], /Verteidigung|Rüstung|die Branche/);
  } finally { Math.random = rnd; }
});
