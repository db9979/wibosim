// Bereinigung gespeicherter KI-Texte (kirepair.js): je Ablage Text rein → bereinigt raus; Spielertexte bleiben.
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
const R = await import('./kirepair.js');
const { billSpeechTemplate, debateNewsText } = await import('./stagepolitics.js');
const { reviewStoryTemplate } = await import('./stagereview.js');
const { CHARACTERS } = await import('./rivals.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, recallsEnabled: false });
settings.news.enabled = false;

// echte Texte aus dem Rundgang (S03, S11, S20, S07, Battle, S16)
const BAD = {
  s03: 'Solche Unsicherheit um den CEO ist genau der Grund, warum ich lieber breit gestreut in solide Werte投资eige. NVLT bleibe ich lieber aus demdepot bis die Affäre geklärt ist.',
  s11: 'EnergieOur long-Position profitiert direkt. 0.3 Haushaltskosten? Peanut. 57% Chance reicht – wir kick das Ding an.',
  s20: 'Der WIBO-10 litt unter der selling pressure, die Stimmung am Wiborer Markt trübte sich ein.',
  s07: 'Handelstag 4: Mit 72 Prozent Bargeldanteil hast du sehr viel reserves Kapital, das sicher dasteht.',
  duel: 'Schönes Du, gerne wieder!',
  s16: 'Eine solide Saison: db9979 liegt einstances dem Leitindex voraus. Der Einzigeintrag im Depot war Erdgas.',
};
const GOOD = 'Ein ruhiger Handelstag in Wiborien: Der Leitindex schloss kaum verändert, die Anleger warten auf neue Zahlen.';

let seq = 0;
async function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kirepair-'))), now: () => clock.t });
  for (let i = 0; i < 3; i++) { clock.t += 1000; g.tick(); }
  const human = (await g.register({ name: `Mensch${++seq}`, password: 'geheim123' })).player;
  const rival = (await g.register({ name: `Stefan Stripe${seq}`, password: 'geheim123' })).player;
  rival.rival = { char: 'stefan', active: true, mem: {} };
  return { g, human, rival };
}

test('Prüfung: die Beispieltexte aus dem Rundgang fallen alle durch', async () => {
  const { kiTextIssue } = await import('./kisprache.js');
  for (const [k, t] of Object.entries(BAD)) assert.ok(kiTextIssue(t), k);
  assert.equal(kiTextIssue(GOOD), null);
});

test('Kommentare: Rivalen-Kommentare mit Fehlern werden ausgeblendet, Spielerkommentare nie', async () => {
  const { g, human, rival } = await setup();
  const add = (p, text) => g.store.addComment({ target: 'stock:NVLT', ts: Date.now(), player: p.id, name: p.name, text });
  const rBad = add(rival, BAD.s03), rBill = add(rival, BAD.s11), rGood = add(rival, GOOD), hBad = add(human, BAD.s03);
  assert.equal(R.repairComments(g), 2);
  const left = g.store.comments('stock:NVLT', 50).map((c) => c.id);
  assert.ok(!left.includes(rBad) && !left.includes(rBill));
  assert.ok(left.includes(rGood), 'guter Rivalen-Kommentar bleibt');
  assert.ok(left.includes(hBad), 'Spielertext wird nie angefasst');
});

test('Posteingang: Battle-Spruch eines Rivalen → fester Spruch des Charakters; fremde Absender bleiben', async () => {
  const { g, human, rival } = await setup();
  human.inbox = [
    { id: 'a', kind: 'battle', title: `${rival.name} schreibt dir`, text: `„${BAD.duel}“ Du hast ${rival.name} geschlagen: +1,20 % zu −0,40 %.` },
    { id: 'b', kind: 'battle', title: `${rival.name} schreibt dir`, text: `„Gut gespielt, Glückwunsch!“ Du hast ${rival.name} geschlagen: +1,20 % zu −0,40 %.` },
    { id: 'c', kind: 'battle', title: `${rival.name}: „${BAD.duel}“`, text: 'Nachricht deines Battle-Gegners.' },
    { id: 'd', kind: 'battle', title: `${human.name} schreibt dir`, text: `„${BAD.duel}“ Du hast gewonnen.` },
  ];
  assert.equal(R.repairInbox(g), 2);
  const [a, b, c, d] = human.inbox;
  assert.equal(a.text, `„${CHARACTERS.stefan.say.battleLose[0]}“ Du hast ${rival.name} geschlagen: +1,20 % zu −0,40 %.`);
  assert.match(b.text, /Gut gespielt/);
  assert.equal(c.title, `${rival.name}: „Gutes Battle – gerne wieder!“`);
  assert.match(d.text, /Schönes Du/, 'kein Rivale als Absender → unverändert');
});

test('Politik: Debattenbeitrag mit Fehlern → Vorlage, Meldung zur Debatte neu', async () => {
  const { g } = await setup();
  g.stage.politics();
  const e = g.pol.pipeline.find((x) => x.debate);
  assert.ok(e, 'Debatte vorhanden');
  e.debate.pro.text = BAD.s11; e.debate.pro.by = 'ki';
  e.debate.contra.text = GOOD; e.debate.contra.by = 'ki';
  g.news.unshift({ id: `deb-${e.id}`, title: 'Debatte', press: { text: `x ${BAD.s11}`, by: 'ki' } });
  assert.equal(R.repairPolitics(g), 1);
  assert.equal(e.debate.pro.text, billSpeechTemplate(e, 'pro'));
  assert.equal(e.debate.pro.by, 'vorlage');
  assert.equal(e.debate.contra.text, GOOD, 'guter KI-Text bleibt');
  assert.deepEqual(g.news[0].press, { text: debateNewsText(e.debate), by: 'vorlage' });
});

test('Rivalen: Interview-Antwort → Vorlage, Lagebild-Notiz → leer', async () => {
  const { g, rival } = await setup();
  const it = g.stage.interview(rival, 5);
  const tpl = it.a;
  Object.assign(it, { a: BAD.s11, by: 'ki' });
  rival.rival.mem.view = { note: BAD.s20, mood: 0.2 };
  assert.equal(R.repairRivals(g), 2);
  assert.equal(it.a, tpl);
  assert.equal(it.by, 'vorlage');
  assert.equal(rival.rival.mem.view.note, null);
});

test('Meldungen (Firmen, Bürgerstimmen): Modelltext ausblenden, Vorlagen und Schlagzeile bleiben', async () => {
  const { g } = await setup();
  g.news.unshift({ id: 'popv-1', title: 'Bürgerstimmen', press: { text: BAD.s20, by: 'ki' } },
    { id: 'earn-1', title: 'Zahlen', press: { text: GOOD, by: 'ki' } }, { id: 'x', title: 'Vorlage', press: { text: BAD.s20, by: 'vorlage' } });
  assert.equal(R.repairNews(g), 1);
  assert.equal(g.news[0].press, undefined);
  assert.equal(g.news[0].title, 'Bürgerstimmen');
  assert.equal(g.news[1].press.text, GOOD);
  assert.equal(g.news[2].press.by, 'vorlage');
});

test('Zeitung: betroffene Teile → gemerkte bzw. neu gebaute Vorlage, optionale Teile entfallen', async () => {
  const { g } = await setup();
  const issue = g.press.publish({ kind: 'abend' });
  const marketTpl = issue.market.text, commentTpl = issue.comment.text;
  issue.market = { ...issue.market, text: BAD.s20, by: 'ki' };                          // alte Ausgabe: ohne gemerkte Vorlage
  issue.comment = { ...issue.comment, text: BAD.s11, by: 'ki', tpl: commentTpl };      // neue Ausgabe: Vorlage gemerkt
  issue.lead = { ...issue.lead, text: GOOD, by: 'ki' };
  issue.players = { title: 'Vom Parkett', text: BAD.s03, by: 'ki' };
  issue.by = 'ki';
  assert.equal(R.repairPaper(g), 3);
  assert.equal(issue.market.text, marketTpl);
  assert.equal(issue.comment.text, commentTpl);
  assert.equal(issue.comment.tpl, undefined);
  assert.equal(issue.players, null);
  assert.equal(issue.lead.text, GOOD);
  assert.equal(issue.by, 'ki', 'ein guter KI-Teil bleibt');
});

test('Coach: Tagesnotiz mit Fehler wird verworfen (nächste Notiz ist die Vorlage), Antwort entfernt', async () => {
  const { g, human } = await setup();
  g.coach.notes.set(human.id, { at: g.clock.now(), day: g.day, text: BAD.s07, by: 'ki', pending: false });
  g.coach.answers.set(human.id, [{ id: 'q1', ts: g.clock.now(), text: BAD.s20, by: 'ki' }, { id: 'q2', ts: g.clock.now(), text: GOOD, by: 'ki' }]);
  assert.equal(R.repairCoach(g), 2);
  assert.equal(g.coach.notes.has(human.id), false);
  assert.deepEqual(g.coach.answers.get(human.id).map((a) => a.id), ['q2']);
  assert.equal(g.coach.note(human).by, 'vorlage');
});

test('Saisonrückblick: gespeicherter Erzähltext → Vorlage (Tabelle und Zwischenstände)', async () => {
  const { g, human } = await setup();
  const data = { name: human.name, season: 1, live: false, orders: 3, fills: 5, returnPct: 3.45, alpha: 3.5, indexName: 'WIBO-10', indexPct: 0, rank: 1, of: 1, story: { text: BAD.s16, by: 'ki' } };
  g.store.saveSeasonReviews([{ player: human.id, season: 1, data }, { player: human.id, season: 2, data: { ...data, season: 2, story: { text: GOOD, by: 'ki' } } }]);
  g.stage.stories.set('x|2|live|3', { text: BAD.s16, by: 'ki' });
  assert.equal(R.repairReviews(g), 2);
  const d = g.store.seasonReview(human.id, 1);
  assert.deepEqual(d.story, { text: reviewStoryTemplate(d), by: 'vorlage' });
  assert.equal(g.store.seasonReview(human.id, 2).story.text, GOOD);
  assert.equal(g.stage.stories.size, 0);
});

test('Battles: Live-Kommentar und Bericht mit Fehlern entfallen', async () => {
  const { g } = await setup();
  const bt = { id: 'bt1', status: 'done', comments: [{ id: 'l1', text: BAD.s20, by: 'ki' }, { id: 'l2', text: GOOD, by: 'vorlage' }], report: { text: BAD.s11, by: 'ki' } };
  g.bat.list.unshift(bt);
  assert.equal(R.repairBattles(g), 2);
  assert.deepEqual(bt.comments.map((l) => l.id), ['l2']);
  assert.equal(bt.report, null);
});

test('Ereignisse: englisches Prozentformat → deutsch (echtes Minus, Komma, kein −0,00)', async () => {
  assert.equal(R.dePercent('Handelsschluss Tag 3: WIBO-10 8.157,00 (-6.17 %)'), 'Handelsschluss Tag 3: WIBO-10 8.157,00 (−6,17 %)');
  assert.equal(R.dePercent('Handelsschluss Tag 4: WIBO-10 8.157,00 (+0.00 %)'), 'Handelsschluss Tag 4: WIBO-10 8.157,00 (0,00 %)');
  assert.equal(R.dePercent('Battle beendet (Klassik): A (3.45 %) vs. B (-0.00 %) – Sieger: A'), 'Battle beendet (Klassik): A (+3,45 %) vs. B (0,00 %) – Sieger: A');
  assert.equal(R.dePercent('In Kraft getreten: Gesetz (Haushalt +0.30 % des BIP p. a.)'), 'In Kraft getreten: Gesetz (Haushalt +0,30 % des BIP p. a.)');
  assert.equal(R.dePercent('WIBO-10 8.157,59 (−0,50 %)'), 'WIBO-10 8.157,59 (−0,50 %)', 'neues Format bleibt');
  const { g } = await setup();
  g.events = [{ kind: 'market', text: 'Handelsschluss Tag 3: WIBO-10 8.157,00 (-6.17 %)' }, { kind: 'market', text: 'Handelsschluss Tag 5: WIBO-10 8.100,00 (−0,70 %)' }];
  assert.equal(R.repairEvents(g), 1);
  assert.equal(g.events[0].text, 'Handelsschluss Tag 3: WIBO-10 8.157,00 (−6,17 %)');
});

test('Reparatur läuft einmal (Merker g.repairs.kiTexts); neue Welt braucht sie nicht', async () => {
  const { g, rival } = await setup();
  assert.ok(g.repairs.kiTexts, 'neue Welt: Merker gesetzt');
  assert.equal(R.repairKiTexts(g), null);
  delete g.repairs.kiTexts;
  g.store.addComment({ target: 'stock:NVLT', ts: Date.now(), player: rival.id, name: rival.name, text: BAD.s03 });
  g.events.unshift({ kind: 'market', text: 'Handelsschluss Tag 1: WIBO-10 8.000,00 (0.00 %)' });
  const out = R.repairKiTexts(g);
  assert.equal(out.kommentare, 1);
  assert.equal(out.ereignisse, 1);
  assert.ok(g.repairs.kiTexts);
  assert.equal(R.repairKiTexts(g), null);
});
