// Posteingang mit Inhalt: Faktenzeilen (social.cleanFacts), Textbau (inboxtext.fitText) und die wichtigsten Meldungsarten
// – Abstimmung im Parlament, Hauptversammlung, Aktiensplit, Börsengang-Zuteilung, Delisting, Rating und Insolvenz.
// Jede Meldung soll ohne Klick sagen: was passiert ist, mit welchem Ergebnis, was es für mich heißt.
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
const { BILLS } = await import('./world.js');
const { cleanFacts } = await import('./social.js');
const { fitText, TEXT_MAX, TITLE_MAX } = await import('./inboxtext.js');
const { agmResultMsg } = await import('./agm.js');
const { effectsTxt } = await import('./politics.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ibf-'))), now: () => clock.t });
  return { g, clock };
}
const player = async (g, name) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.inbox = []; return p; };
const facts = (m) => cleanFacts(m.facts) ?? [];   // gespeicherte Meldungen haben schon { k, v }, reine Textbauer liefern Listen
const fact = (m, k) => facts(m).find((f) => f.k === k)?.v;
const last = (p, kind, re = /./) => p.inbox.find((m) => m.kind === kind && re.test(m.title));
/** Grundregeln jeder Meldung: kurzer Titel, Text nicht abgeschnitten, kein englisches Minus vor Zahlen */
function wellFormed(m) {
  assert.ok(m, 'Meldung vorhanden');
  assert.ok(m.title.length <= TITLE_MAX, `Titel zu lang (${m.title.length}): ${m.title}`);
  assert.ok(m.text.length <= TEXT_MAX && /[.!)]$/.test(m.text), `Text vollständig: ${m.text}`);
  assert.ok(!/(^|\s)-\d/.test(`${m.text} ${facts(m).map((f) => f.v).join(' ')}`), 'echtes Minus statt Bindestrich');
}

test('Faktenzeilen: bereinigt, leere Zeilen fallen weg, höchstens acht; alte Meldungen ohne Fakten bleiben gültig', async () => {
  assert.equal(cleanFacts(undefined), null);
  assert.equal(cleanFacts([null, false, ['', 'x'], ['Leer', '']]), null);
  assert.deepEqual(cleanFacts([['Ergebnis', 'Ja 58 %', 'pos'], { k: 'Deine Stimme', v: 'Nein', tone: 'rot' }]), [{ k: 'Ergebnis', v: 'Ja 58 %', tone: 'pos' }, { k: 'Deine Stimme', v: 'Nein' }]);
  assert.equal(cleanFacts(Array.from({ length: 12 }, (_, i) => [`K${i}`, `V${i}`])).length, 8);
  assert.equal(cleanFacts([['Zeile\nmit Umbruch', 'a\u0007b']])[0].k, 'Zeile mit Umbruch');

  const { g } = setup();
  const p = await player(g, 'Faktenleser');
  g.notify(p.id, { kind: 'politics', title: 'Alt', text: 'Ohne Fakten.' });
  g.notify(p.id, { kind: 'politics', title: 'Neu', text: 'Mit Fakten.', facts: [['Ergebnis', 'angenommen'], 0 && ['nie', 'da']] });
  assert.equal(p.inbox[1].facts, undefined, 'ohne Fakten kein Feld');
  assert.deepEqual(p.inbox[0].facts, [{ k: 'Ergebnis', v: 'angenommen' }]);
  assert.equal(g.social.inbox(p).items.length, 2);
});

test('fitText: optionale Sätze fallen ganz weg statt mitten im Wort abgeschnitten zu werden', () => {
  assert.equal(fitText('Ergebnis.', '', 'Bedeutung.', null), 'Ergebnis. Bedeutung.');
  const long = 'x'.repeat(TEXT_MAX - 20);
  assert.equal(fitText(long, 'Dieser Satz ist zu lang für den Rest.', 'Kurz.'), `${long} Kurz.`);
  assert.equal(effectsTxt({ tech: 0.05, industry: -0.025 }), 'Technologie +5 %, Industrie −2,5 %');
});

test('Abstimmung im Parlament: Ergebnis, eigene Stimme, Erwartung, Wirkung, Depot und nächster Schritt; danach der endgültige Ausgang', async () => {
  const { g } = setup();
  const p = await player(g, 'Waehlerin');
  const q = await player(g, 'Gegenstimme');
  g.pol.pipeline = [];
  g.pol.newBill();
  const e = g.pol.pipeline[0];
  e.bill = structuredClone(BILLS.find((b) => b.id === 'chips'));
  e.bill.legal = 0;
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock' && (e.bill.effects[x.sector] ?? 0) > 0.01);
  p.positions[s.symbol] = { qty: 50, avgCost: s.last };
  for (let i = 0; i < 4 && e.stage !== 'abstimmung'; i++) { e.stageEndsAt = 0; g.pol.tick(); }
  assert.equal(e.stage, 'abstimmung');
  g.pol.vote(p, e.id, true);
  g.pol.vote(q, e.id, false);
  e.stageEndsAt = 0; e.baseline = 0.99; e.chamberP = 1;
  g.pol.tick();

  const m = last(p, 'politics', /^Abstimmung: angenommen/);
  wellFormed(m);
  assert.match(m.title, /^Abstimmung: angenommen mit \d+ % Ja$/);
  assert.match(m.text, /Du hast mit Ja gestimmt und richtig gelegen/);
  assert.match(m.text, /weiter in die Länderkammer/);
  assert.match(m.text, new RegExp(`Betrifft in deinem Depot: ${s.symbol}`));
  assert.match(fact(m, 'Ergebnis'), /^Ja \d+ % · Nein \d+ %$/);
  assert.equal(fact(m, 'Spielerstimmen').startsWith('1 Ja · 1 Nein'), true);
  assert.equal(fact(m, 'Deine Stimme'), 'Ja – richtig');
  assert.match(fact(m, 'Markterwartung'), /^Parlament \d+ %, ganzes Verfahren \d+ %/);
  assert.match(fact(m, 'Wirkung, falls in Kraft'), /Technologie \+/);
  assert.match(fact(m, 'Wie es weitergeht'), /Länderkammer/);
  assert.equal(m.action.polTab, 'gesetz');
  assert.equal(m.action.symbol, s.symbol);
  const mq = last(q, 'politics', /^Abstimmung/);
  assert.equal(fact(mq, 'Deine Stimme'), 'Nein – überstimmt');
  assert.match(mq.text, /wurdest überstimmt/);

  // Länderkammer stimmt zu: endgültiger Ausgang an alle, die abgestimmt haben
  for (let i = 0; i < 4 && g.pol.pipeline.includes(e); i++) { e.stageEndsAt = 0; g.pol.tick(); }
  const f = last(p, 'politics', /^Gesetz beschlossen/);
  wellFormed(f);
  assert.match(f.title, /gilt ab Tag \d+/);
  assert.match(f.text, /das Ergebnis gibt dir recht/);
  assert.match(fact(f, 'Ergebnis'), /in Kraft ab Handelstag \d+/);
  assert.match(fact(f, 'Wirkung auf Gewinne'), /Technologie/);
  assert.equal(fact(last(q, 'politics', /^Gesetz beschlossen/), 'Deine Stimme'), 'Nein – überstimmt');
});

test('Abstimmung abgelehnt: gescheitert, Antragsteller bekommt nur eine Meldung', async () => {
  const { g } = setup();
  const p = await player(g, 'Antragstellerin');
  g.pol.pipeline = [];
  g.pol.newBill();
  const e = g.pol.pipeline[0];
  for (let i = 0; i < 4 && e.stage !== 'abstimmung'; i++) { e.stageEndsAt = 0; g.pol.tick(); }
  e.proposerId = p.id; e.proposer = p.name;
  g.pol.vote(p, e.id, true);
  p.inbox = [];
  e.stageEndsAt = 0; e.baseline = 0.01;
  g.pol.tick();
  const pol = p.inbox.filter((x) => x.kind === 'politics');
  assert.equal(pol.length, 1, 'keine doppelte Meldung');
  wellFormed(pol[0]);
  assert.equal(pol[0].title, 'Deine Vorlage ist gescheitert');
  assert.match(pol[0].text, /im Parlament abgelehnt \(\d+ % Ja\)/);
  assert.equal(fact(pol[0], 'Deine Stimme'), 'Ja – überstimmt');
});

test('Hauptversammlung: Beschlüsse mit Zustimmung, eigene Stimme je Punkt, Sonderdividende für die eigenen Aktien', () => {
  const results = [
    { key: 'dividend', title: 'Sonderdividende', ok: true, share: 71.5, advice: 'yes' },
    { key: 'capital', title: 'Kapitalerhöhung', ok: false, share: 38, advice: 'yes' },
    { key: 'pay', title: 'Neues Vergütungssystem für den Vorstand', ok: true, share: 55, advice: 'no' },
  ];
  const m = agmResultMsg({ name: 'Nordwerk AG', symbol: 'NRDW', results, choices: { dividend: 'yes', capital: 'yes', pay: 'abstain' }, qty: 120, divPer: 0.85 });
  wellFormed(m);
  assert.equal(m.title, 'Hauptversammlung Nordwerk AG: Ergebnis');
  assert.match(m.text, /^Beschlossen: Sonderdividende, Neues Vergütungssystem für den Vorstand\. Abgelehnt: Kapitalerhöhung\./);
  assert.match(m.text, /1 von 2 Punkten, über die du abgestimmt hast/);
  assert.match(m.text, /Für deine 120 Aktien wurden 102,00 € Sonderdividende gutgeschrieben/);
  assert.match(m.text, /Gegen die Empfehlung der Stimmrechtsberatung: Kapitalerhöhung, Neues Vergütungssystem/);
  assert.equal(fact(m, 'Sonderdividende'), 'angenommen (71,5 % Ja) – du: Ja, wie gewünscht');
  assert.equal(fact(m, 'Kapitalerhöhung'), 'abgelehnt (38 % Ja) – du: Ja, überstimmt');
  assert.equal(fact(m, 'Neues Vergütungssystem für den Vorstand'), 'angenommen (55 % Ja) – du: Enthaltung');
  assert.equal(fact(m, 'Deine Sonderdividende'), '102,00 € (120 × 0,85 €)');
  assert.deepEqual([m.action.view, m.action.symbol], ['termine', 'NRDW']);
  // langer Name: kürzerer Titel
  const n = agmResultMsg({ name: 'Wiborische Versicherungs- und Rückversicherungsgesellschaft', symbol: 'WVRG', results, choices: {}, qty: 0 });
  assert.ok(n.title.length <= TITLE_MAX);
  assert.match(n.text, /Du hast dich bei allen Punkten enthalten/);
});

test('Aktiensplit: Ankündigung nennt künftige Stückzahl und Kurs, Vollzug Stückzahl vorher/nachher und Spitzenausgleich', async () => {
  const { g } = setup();
  const p = await player(g, 'Splitfan');
  const s = g.stocks.get('NRLN');
  p.positions[s.symbol] = { qty: 105, avgCost: s.last };
  g.splits.announce(s, { num: 2, den: 1, lead: 2 });
  const a = last(p, 'corporate', /angekündigt/);
  wellFormed(a);
  assert.match(a.text, /aus deinen 105 Aktien werden dann 210/);
  assert.equal(fact(a, 'Deine Stückzahl'), '105 → 210');
  assert.match(fact(a, 'Kurs danach etwa'), / € \(heute /);
  g.splits.st.pending = [];
  g.splits.apply(s, { num: 1, den: 10 });
  const m = last(p, 'corporate', /^Zusammenlegung/);
  wellFormed(m);
  assert.equal(fact(m, 'Deine Stückzahl'), `105 → 10, Einstand ${m.facts.find((f) => f.k === 'Deine Stückzahl').v.split('Einstand ')[1]}`);
  assert.match(fact(m, 'Spitzenausgleich'), /in bar gutgeschrieben$/);
  assert.match(fact(m, 'Kurs jetzt'), / €$/);
  assert.equal(m.action.symbol, s.symbol);
});

test('Börsengang: Zuteilung mit Preis, Kosten, Quote und Nachfrage; Absage nennt den Grund', async () => {
  const { g } = setup();
  const p = await player(g, 'Zeichner');
  const x = g.adminAction({ name: 'admin' }, 'ipo', { value: { sector: 'tech', name: 'Testwerk AG' } });
  const ipo = g.ipo.pending.find((i) => i.id === x.ipo);
  g.ipo.subscribe(p, ipo.id, 100);
  ipo.fair = ipo.hi * 2;
  g.macro.sentiment = 1;
  g.day = ipo.closeDay;
  g.ipo.newDay();
  const m = last(p, 'ipo', /^Zuteilung/);
  wellFormed(m);
  const got = p.positions[ipo.symbol].qty;
  assert.match(m.text, new RegExp(`Du hast ${got} von 100 gezeichneten Aktien`));
  assert.match(fact(m, 'Zuteilung'), new RegExp(`^${got} von 100 Aktien`));
  assert.match(fact(m, 'Ausgabepreis'), /Spanne/);
  assert.match(fact(m, 'Bezahlt'), /davon Gebühr/);
  assert.match(fact(m, 'Nachfrage'), /gezeichnet$/);
  assert.equal(m.action.symbol, ipo.symbol);

  const y = g.adminAction({ name: 'admin' }, 'ipo', { value: { sector: 'energy', name: 'Flaute AG' } });
  const ipo2 = g.ipo.pending.find((i) => i.id === y.ipo);
  g.ipo.subscribe(p, ipo2.id, 3);
  ipo2.fair = ipo2.lo * 0.2;
  g.macro.sentiment = -1;
  g.macro.sectorMood[ipo2.sector] = -3;
  g.day = ipo2.closeDay;
  g.ipo.newDay();
  const c = last(p, 'ipo', /abgesagt/);
  if (c) {   // Nachfrage ist zufällig – abgesagt wird nur unter 60 %
    wellFormed(c);
    assert.match(c.text, /^Zu wenig Nachfrage: Nur \d+ % /);
    assert.match(fact(c, 'Deine Zeichnung'), /^3 Aktien – entfällt$/);
  }
});

test('Delisting: Grund, Abfindung, Stückzahl mit Einstand, Gutschrift und Ergebnis', async () => {
  const { g } = setup();
  const p = await player(g, 'Abgefundene');
  const s = g.stocks.get('ABST');
  p.positions[s.symbol] = { qty: 40, avgCost: s.last * 1.5 };
  const px = Math.round(s.last * 100) / 100;
  g.delist.delist(s, { reason: 'admin', price: px, why: 'Test' });
  const m = last(p, 'corporate', /von der Börse genommen/);
  wellFormed(m);
  assert.match(m.text, /40 Stück zu .* € abgefunden/);
  assert.match(m.text, /Ergebnis −/);
  assert.match(fact(m, 'Grund'), /Test/);
  assert.match(fact(m, 'Stückzahl'), /^40, Einstand /);
  assert.match(fact(m, 'Dein Ergebnis'), /^−/);
  assert.equal(m.facts.find((f) => f.k === 'Dein Ergebnis').tone, 'neg');
});

test('Rating und Insolvenz: neue Note mit Begründung und eigenem Bestand; Insolvenz nennt die Verwässerung', async () => {
  const { g } = setup();
  const p = await player(g, 'Glaeubigerin');
  const s = [...g.stocks.values()].filter((x) => x.kind === 'stock' && x.fund?.cr && !x.fund.bs.bank).sort((a, b) => a.fund.cr.n - b.fund.cr.n)[3];
  p.positions[s.symbol] = { qty: 25, avgCost: s.last };
  const ebitda = (await import('./credit.js')).metrics(s).ebitda;
  s.fund.bs.nd = ebitda * 6.5; s.fund.bs.debt = s.fund.bs.nd + s.fund.bs.cash;
  // Ab CCC+ kann jede Überprüfung zufällig einen Ausfall auslösen (credit.js review, Math.random) – hier geht es um die
  // Ratingmeldung; der Ausfall kommt unten gezielt. Sonst stünde dort eine zweite Insolvenz (Abwicklung, anderer Restwert).
  g.credit.defaultProb = () => 0;
  for (let i = 0; i < 4; i++) g.credit.review(s, 'Test');
  delete g.credit.defaultProb;
  const r = last(p, 'corporate', /^Rating /);
  wellFormed(r);
  assert.match(r.text, /senkt die Bonitätsnote/);
  assert.match(r.text, /Du hältst 25 Aktien/);
  assert.match(fact(r, 'Neue Note'), /\(vorher /);
  assert.equal(fact(r, 'Anlass'), 'Test');
  assert.equal(fact(r, 'Dein Bestand'), '25 Aktien');

  g.credit.default(s, 0.3);
  const d = last(p, 'corporate', /^Insolvenz /);
  wellFormed(d);
  assert.match(d.text, /Deine 25 Aktien bleiben im Depot, stehen aber nur noch für 8 % des bisherigen Anteils/);
  assert.equal(fact(d, 'Gläubiger übernehmen'), '92 % der Aktien');
  assert.equal(fact(d, 'Anleihen'), 'abgewickelt zu 30 % des Nennwerts');
});

test('Wahl und Misstrauensvotum: Sitze, Abschneiden der eigenen Partei, neue Regierung, eigene Stimme', async () => {
  const { g, clock } = setup();
  const p = await player(g, 'Wahlvolk');
  g.gov.vote(p, 'wvp');
  g.gov.holdNow();
  const m = last(p, 'politics', /^Wahlergebnis/);
  wellFormed(m);
  assert.match(fact(m, 'Sitze'), /WVP \d+/);
  assert.match(fact(m, 'Deine Partei'), /^WVP: /);
  assert.match(m.text, /Deine Wahl WVP: /);
  assert.ok(fact(m, 'Regierung'));
  assert.match(fact(m, 'Marktreaktion'), /erwartet/);
  assert.equal(m.action.polTab, 'parteien');

  const alt = { parties: g.gov.coalition?.parties ?? ['wvp'], leader: g.gov.coalition?.leader ?? 'wvp' };
  g.gov.noConf = { id: 'y', alt, endsAt: clock.t + 1000, votes: {}, baseline: 0.01, approval: 0.3 };
  g.gov.voteNoConfidence(p, true);
  clock.t += 2000;
  g.gov.tick();
  const n = last(p, 'politics', /^Misstrauensvotum/);
  wellFormed(n);
  assert.match(n.title, /^Misstrauensvotum gescheitert: \d+ % Ja$/);
  assert.equal(fact(n, 'Deine Stimme'), 'Ja – überstimmt');
  assert.equal(fact(n, 'Regierung'), 'bleibt im Amt');
});
