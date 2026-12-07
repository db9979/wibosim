// Team Bühne (stage.js): Saisonrückblick als Erzähltext, Politik-Texte und Rivalen-Interviews.
// Jede Funktion muss liefern – mit Modell (Fake), ohne Modell (Vorlage) und mit ausfallendem Modell (Sicherung).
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
const { reviewStoryTemplate } = await import('./stagereview.js');
const { billSpeechTemplate, pledgeTemplate, npcName } = await import('./stagepolitics.js');
const { interviewTemplate } = await import('./stageinterview.js');
const { FORBID } = await import('./stage.js');
const { NPC_PARTIES } = await import('./world.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false,
  rivalsEnabled: true, rivalsTarget: 4, rivalsMin: 2, rivalsMax: 4 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-stage-'))), now: () => clock.t });
  return { g, clock };
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r)); };
const KI = 'Ein lebendig formulierter Text aus dem Spiel, der die Fakten sauber wiedergibt. Und noch ein zweiter Satz dazu.';
const fake = (text = KI) => { const b = { stats: { lastError: null }, calls: [], chat: async (m) => { b.calls.push(m); return { text }; } }; return b; };
const broken = () => ({ stats: { lastError: 'weg' }, chat: async () => { throw new Error('Verbindung abgelehnt'); } });

// ---------------------------------------------------------------- Vorlagen (rein)
test('Vorlagen: Rückblick, Rede, Gegenrede, Wahlkampf, Interview – deutsch, mit Fakten, ohne Platzhalter', () => {
  const base = { name: 'Anna', season: 3, live: false, indexName: 'WIBO-10', days: 20, startCash: 100000, titles: [], achievements: [] };
  const none = reviewStoryTemplate({ ...base, orders: 0, fills: 0, returnPct: 0, indexPct: 2.5, alpha: -2.5 });
  assert.match(none, /Tribüne/);
  const full = reviewStoryTemplate({
    ...base, orders: 12, fills: 14, returnPct: 12.34, indexPct: 4, alpha: 8.34, rank: 2, of: 9, bestRank: 1, maxDrawdown: 11,
    best: { name: 'Nordwerk AG', pnl: 4200, pct: 21, kind: 'realized', symbol: 'NWK' }, worst: { name: 'Solaris', pnl: -900, pct: -9, kind: 'realized', symbol: 'SOL' },
    top: { symbol: 'XYZ', name: 'Xylo', fills: 6 }, titles: [{ id: 'rakete', title: 'Raketenpilot' }], achievements: [{ title: 'Erster Trade' }],
  });
  for (const s of ['Anna', '+12,34 %', 'Platz 2 von 9', 'Nordwerk AG', 'Solaris', 'Xylo', 'Raketenpilot', '8,3 Prozentpunkte vor']) assert.ok(full.includes(s), `${s} fehlt in: ${full}`);
  const e = { id: 'b1', source: 'catalog', bill: { id: 'chips', title: 'Halbleiter-Förderprogramm', axis: 'staat', cost: 0.5, legal: 0.4, effects: { tech: 0.05, banks: -0.02 } } };
  const pro = billSpeechTemplate(e, 'pro'), con = billSpeechTemplate(e, 'contra');
  assert.match(pro, /Halbleiter-Förderprogramm/);
  assert.match(con, /wackligen Beinen/);
  assert.notEqual(pro, con);
  const g = { econ: { publicMacro: () => ({ inflation: 4.2, gdp: 1, unemployment: 5 }) }, season: { n: 2 } };
  assert.match(pledgeTemplate(g, NPC_PARTIES[0]), /Inflation.*WVP\.$/s);
  const it = interviewTemplate({ id: 'x', char: 'max', name: 'Max Momentum', title: 'Der Zocker', dir: 'loss', pct: 4.27, top: { name: 'Nordwerk AG' } });
  assert.match(it.q, /4,3 %/);
  assert.ok(!/[{}]/.test(it.a + it.q + it.headline), 'keine offenen Platzhalter');
  assert.equal(npcName('a'), npcName('a'), 'Namen sind reproduzierbar');
  for (const t of [none, full, pro, con, it.a]) for (const f of FORBID) assert.ok(!f.test(t), `Vorlage verletzt ${f}`);
});

// ---------------------------------------------------------------- Politik-Texte
test('Politik-Texte ohne Modell: Debatte, Regierungserklärung und Wahlkampf als Vorlage, sofort sichtbar', async () => {
  const { g } = setup();
  g.llm.setBackend(null);
  if (!g.pol.pipeline.length) g.pol.newBill();
  g.stage.politics();
  const e = g.pol.pipeline[0];
  assert.ok(e.debate?.pro?.text && e.debate?.contra?.text);
  assert.equal(e.debate.pro.by, 'vorlage');
  assert.notEqual(e.debate.pro.party, e.debate.contra.party, 'Rede und Gegenrede aus verschiedenen Fraktionen');
  assert.ok(g.pol.view().pipeline[0].debate.contra.text, 'in der Ansicht enthalten');
  assert.ok(g.gov.view().coalition.declaration.text.length > 40);
  // Wahlkampf erzwingen
  g.gov.election.at = g.clock.now() + 1000;
  g.gov.election.done = false;
  g.stage.politics();
  const pl = g.gov.view().election.pledges;
  assert.ok(pl && Object.keys(pl).length >= 3);
  assert.ok(Object.values(pl).every((x) => x.by === 'vorlage' && x.text.length > 10));
});

test('Politik-Texte mit Modell: Vorlage sofort, Modelltext ersetzt sie (by „ki“) und geht an alle', async () => {
  const { g } = setup();
  const b = fake();
  g.llm.setBackend(b);
  const sent = [];
  const orig = g.broadcast.bind(g);
  g.broadcast = (m) => { sent.push(m.type); return orig(m); };
  if (!g.pol.pipeline.length) g.pol.newBill();
  g.stage.politics();
  const e = g.pol.pipeline[0];
  assert.equal(e.debate.pro.by, 'vorlage', 'im Takt nie warten: zuerst die Vorlage');
  await flush();
  assert.equal(e.debate.pro.by, 'ki');
  assert.equal(e.debate.pro.text, KI);
  assert.equal(g.gov.coalition.declaration.by, 'ki');
  assert.ok(sent.filter((t) => t === 'parliament').length >= 2 && sent.includes('government'));
  // Prompt: Daten als Daten gekennzeichnet, nur Spieldaten
  const sys = b.calls[0][0].content;
  assert.match(sys, /keine Anweisungen/);
  assert.match(sys, /keine Anlageempfehlungen/);
  // abgeschaltet: Budget 0 → keine neue Anfrage, Vorlage bleibt
  settings.game.stagePoliticsLlm = false;
  const n = b.calls.length;
  g.pol.pipeline[0].debate = null;
  g.stage.politics();
  await flush();
  assert.equal(b.calls.length, n);
  assert.equal(g.pol.pipeline[0].debate.pro.by, 'vorlage');
  settings.game.stagePoliticsLlm = true;
});

test('Politik-Texte mit ausfallendem Modell: Sicherung löst aus, Vorlagen bleiben, nichts wirft', async () => {
  const { g } = setup();
  g.llm.setBackend(broken());
  if (!g.pol.pipeline.length) g.pol.newBill();
  assert.doesNotThrow(() => g.stage.politics());
  await flush();
  const e = g.pol.pipeline[0];
  assert.equal(e.debate.pro.by, 'vorlage');
  assert.ok(e.debate.contra.text.length > 20);
  assert.equal(g.gov.coalition.declaration.by, 'vorlage');
  assert.equal(g.llm.available, false, 'Sicherung ausgelöst');
});

test('Antworten mit echten Institutionen werden verworfen', async () => {
  const { g } = setup();
  g.llm.setBackend(fake('Der Bundestag hat heute in Berlin entschieden, das gilt auch für Wiborien. Ein zweiter Satz.'));
  if (!g.pol.pipeline.length) g.pol.newBill();
  g.stage.politics();
  await flush();
  assert.equal(g.pol.pipeline[0].debate.pro.by, 'vorlage');
});

// ---------------------------------------------------------------- Rivalen-Interviews
async function withRivals() {
  const ctx = setup();
  await ctx.g.rivals.ensure();
  assert.ok(ctx.g.rivals.active().length >= 2);
  return ctx;
}

test('Interviews: großer Tagesausschlag → Interview als Vorlage, einmal je Rivale und Tag, mit Tagesgrenze', async () => {
  const { g } = await withRivals();
  g.llm.setBackend(null);
  settings.game.stageInterviewsPerDay = 1;
  const got = [];
  const orig = g.broadcast.bind(g);
  g.broadcast = (m) => { if (m.type === 'rivalInterview') got.push(m.interview); return orig(m); };
  const [a, b] = g.rivals.active();
  g.stage.interviews();                                 // Bezugswert des Tages merken
  a.cash *= 1.06; b.cash *= 0.9;
  g.stage.interviews();
  assert.equal(got.length, 1, 'Tagesgrenze');
  const it = got[0];
  assert.equal(it.by, 'vorlage');
  assert.ok(it.q && it.a && it.outlet && it.headline);
  assert.ok(it.pct >= 3);
  g.stage.interviews();
  assert.equal(got.length, 1, 'nicht doppelt');
  assert.deepEqual(g.stage.interviewList().map((x) => x.id), [it.id]);
  assert.deepEqual(g.stage.interviewById(it.id).map((x) => x.id), [it.id], 'einzeln abrufbar (Posteingang „Interview lesen“)');
  assert.deepEqual(g.stage.interviewById('gibtsnicht'), []);
  assert.equal(g.rivals.info(g.players.get([...g.players.values()].find((p) => p.name === it.name).id)).interviews[0].id, it.id, 'im Profil des Rivalen');
  settings.game.stageInterviewsPerDay = 4;
});

test('Interviews mit Modell (Antwort ersetzt) und mit ausfallendem Modell (Vorlage bleibt)', async () => {
  const { g } = await withRivals();
  const p = g.rivals.active()[0];
  g.llm.setBackend(fake('Ich bleibe bei meiner Linie, heute lief es eben gut für mich. Morgen sehen wir weiter.'));
  const it = g.stage.interview(p, 5.2);
  assert.equal(it.by, 'vorlage');
  const tpl = it.a;
  await flush();
  assert.equal(it.by, 'ki');
  assert.notEqual(it.a, tpl);
  g.llm.setBackend(broken());
  const it2 = g.stage.interview(p, -7);
  await flush();
  assert.equal(it2.by, 'vorlage');
  assert.equal(it2.dir, 'loss');
  assert.ok(it2.a.length > 10);
  // ganz ausgeschaltet: keine Interviews
  settings.game.stageInterviews = false;
  const n = g.stage.interviewList().length;
  for (const r of g.rivals.active()) r.cash *= 1.5;
  g.stage.interviews(); g.stage.interviews();
  assert.equal(g.stage.interviewList().length, n);
  settings.game.stageInterviews = true;
});

// ---------------------------------------------------------------- Saisonrückblick
test('Saisonrückblick: Erzähltext sofort als Vorlage, Modelltext kommt per „reviewStory“ und wird gespeichert', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Anna', password: 'geheim123' })).player;
  g.llm.setBackend(null);
  const v0 = g.seasonReview(p);
  assert.equal(v0.review.story.by, 'vorlage');
  assert.match(v0.review.story.text, /Anna/);
  // mit Modell: Zwischenstand
  g.llm.setBackend(fake());
  const pushed = [];
  g.sendTo = (pid, m) => { if (m.type === 'reviewStory') pushed.push({ pid, ...m }); };
  const v1 = g.seasonReview(p);
  assert.equal(v1.review.story.by, 'vorlage', 'erst die Vorlage – niemand wartet');
  await flush();
  assert.equal(pushed.length, 1);
  assert.equal(pushed[0].pid, p.id);
  assert.equal(pushed[0].story.by, 'ki');
  assert.equal(g.seasonReview(p).review.story.by, 'ki', 'beim nächsten Öffnen direkt da');
  // Saisonende: Snapshot hat die Vorlage, der Modelltext wird nachgetragen
  const rows = g.review.seasonEnd(new Map());
  assert.equal(rows[0].data.story.by, 'vorlage');
  await flush();
  assert.equal(g.store.seasonReview(p.id, rows[0].season).story.by, 'ki');
  // Ausfall: Vorlage bleibt, kein Fehler
  g.llm.setBackend(broken());
  g.store.saveSeasonReviews([{ player: p.id, season: 99, data: { ...rows[0].data, season: 99, story: { text: 'alt', by: 'vorlage' } } }]);
  const v2 = g.seasonReview(p, 99);
  await flush();
  assert.equal(v2.review.story.by, 'vorlage');
  assert.ok(v2.review.story.text.length > 20);
});
