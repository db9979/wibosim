// Cockpit von „Meine Firma“ und der Baustein „Entscheidung zum Vergleichen“ (public/js/firmcockpit.js, firmchoice.js):
// Reihenfolge der Möglichkeiten, Balken, keine erfundene Empfehlung, Dringlichkeit, Rechte, Satz und Diagramm zum Verlauf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankOpts, choiceHtml, anlassChoice, scChoice, clientChoice, crisisChoice, bankChoice, liqChoice, stageChoice, decisions, eur, nb } from '../public/js/firmchoice.js';
import { heroHtml, kpis4Html, decideHtml, flowSentence, flowChart, flowHtml, recentHtml, nextHtml, ownTitle, sparkHtml } from '../public/js/firmcockpit.js';

const Q = [{ label: 'Q1/1', revenue: 43.9, profit: 3e6, op: 3.4e6 }, { label: 'Q2/1', revenue: 52.7, profit: 4.1e6, op: 4.1e6 }, { label: 'Q3/1', revenue: 46.5, profit: -1.2e6, op: 3e6 }];
const firm = (o = {}) => ({
  symbol: 'TSTF', name: 'Testwerk Antriebe AG', sectorName: 'Industrie', hq: 'Kutterbrück', status: 'startup', employees: 120, isFounder: true, reports: 3, nextReportIn: 4,
  shares: 1e6, scale: 2000, mine: { shares: 6e5, value: 60_000, paid: 50_000 }, balance: { cash: 9e6, netDebt: -1e6 }, valuation: { bps: 10.4, fv: 12 }, rating: 'BBB', outlook: 'stabil', quarters: Q,
  info: { day: 100, cash: { now: 9e6, since: 8e6 }, monthly: { list: [{ cash: 7e6 }, { cash: 8e6 }] }, todo: [], recent: [], cal: [] }, ctl: { projects: [] }, ...o,
});
const OFFER = { id: 'd1', area: 'vertrieb', title: 'Anfrage: Musterbau', text: 'Fragt 3 Maschinen an.', rec: 'std', due: 102, left: 2, opts: [
  { id: 'std', label: 'Standard', short: '4 % Rabatt · 60 Tage', p: 0.6, ev: 45_000 }, { id: 'hart', label: 'Hart', short: 'ohne Rabatt', p: 0.4, ev: 40_000 },
  { id: 'nett', label: 'Entgegenkommend', short: '9 % Rabatt', p: 0.8, ev: 30_000 }, { id: 'a', label: 'A', short: 'a', p: 0.5, ev: 20_000 }, { id: 'b', label: 'B', short: 'b', p: 0.5, ev: 10_000 }] };
const ANLASS = { title: 'Günstige Gelegenheit', text: 'Ein Betrieb gibt auf.', dueAt: Date.now() + 3.6e6, options: [
  { id: 'gross', label: 'Alles', short: 'viel Einsatz', cost: 8e5, ev: 3e5, later: [{ p: 0.6, v: 1.7e6 }, { p: 0.4, v: 0 }] }, { id: 'nein', label: 'Verzichten', short: 'kein Risiko', cost: 0, ev: 0, def: true, later: [] }] };
const CRISIS = { title: 'Datenleck', text: 'x', due: 103, left: 3, options: [{ id: 'offen', label: 'Offen', short: 'teuer', cost: 1.6e6, exp: 1.7e6 }, { id: 'nichts', label: 'Abwarten', short: 'nichts', cost: 0, exp: 3.7e6, worst: true }] };
const go = (html) => [...html.matchAll(/data-opt="([^"]+)"/g)].map((m) => m[1]);

test('Rangfolge: Empfehlung, höchste Chance, höchster Ertrag vorn; der Rest aufklappbar, keine Möglichkeit geht verloren', () => {
  const c = scChoice(firm(), OFFER);
  const r = rankOpts(c.opts, c.rec);
  assert.deepEqual(r.top.map((o) => o.id), ['std', 'nett', 'hart']);
  assert.deepEqual(r.rest.map((o) => o.id), ['a', 'b']);
  assert.deepEqual([r.tags.get('nett'), r.tags.get('hart'), r.tags.get('std')], [['höchste Chance'], ['höchster Ertrag'], []]);
  const html = choiceHtml(c);
  assert.deepEqual(go(html).sort(), ['a', 'b', 'hart', 'nett', 'std']);
  assert.match(html, /Alle Angebote/);
  assert.equal((html.match(/class="btn fo-go"/g) ?? []).length, 1, 'genau ein hervorgehobener Knopf');
  assert.equal((choiceHtml(c, { lead: false }).match(/class="btn fo-go"/g) ?? []).length, 0, 'zweite Entscheidung ruhig');
  assert.equal((html.match(/Ohne Entscheidung/g) ?? []).length, 1, 'der Hinweis steht einmal');
  // Ertrag bei Abschluss = Erwartungswert / Chance
  assert.equal(Math.round(c.opts[0].val), 75_000);
});

test('Gleich gute Möglichkeiten teilen das Merkmal; gleiche Werte überall ergeben keins', () => {
  const o = (id, p) => ({ id, p });
  const a = rankOpts([o('x', 0.7), o('y', 0.92), o('z', 0.919)]);
  assert.deepEqual([...a.tags.values()], [[], ['höchste Chance'], ['höchste Chance']]);
  assert.deepEqual([...rankOpts([o('x', 0.5), o('y', 0.5)]).tags.values()], [[], []]);
  const off = rankOpts([{ id: 'x', p: 0.9, off: 'geht nicht' }, o('y', 0.5), o('z', 0.4)]);
  assert.deepEqual(off.tags.get('x'), [], 'Unmögliches bekommt kein Merkmal');
});

test('Vorstandsanlass: keine Empfehlung, Einsatz und schlechter Ausgang stehen da, sichere Antwort ohne Chance-Balken', () => {
  const c = anlassChoice(firm({ anlass: { cur: ANLASS } }));
  const html = choiceHtml(c);
  assert.doesNotMatch(html, /Empfehlung/);
  assert.match(html, /60 %/); assert.match(html, /Einsatz verloren/); assert.match(html, /gilt „Verzichten“/);
  assert.equal(c.opts[1].p, null);
  assert.deepEqual(rankOpts(c.opts).tags.get('nein'), ['ohne Risiko']);
  assert.deepEqual(rankOpts(c.opts).tags.get('gross'), ['im Mittel am besten']);
});

test('Krise, Bank, Liquidität, Großkunde und Projektstufe: alle Möglichkeiten mit der bisherigen Aktion', () => {
  const f = firm({ ctl: { projects: [], crisis: CRISIS }, risk: { talk: { left: 2, reasons: [], options: [{ id: 'plan', label: 'Sparplan', text: 'Kosten senken', cost: 1e6 }, { id: 'eigen', label: 'Nachschuss', text: 'zahlen', cost: 0, off: 'Geld fehlt' }] } },
    acc: { liq: { case: { left: 1, options: [{ id: 'um', label: 'Umschulden', text: 'Kredit', cost: 0 }] } } } });
  assert.match(choiceHtml(crisisChoice(f)), /data-act="firmCrisisOpt"[^>]*data-cost="1,6/);
  assert.match(choiceHtml(crisisChoice(f)), /gilt „Abwarten“/);
  assert.match(choiceHtml(bankChoice(f)), /data-opt="eigen" disabled[^>]*>Nicht möglich/);
  assert.match(choiceHtml(liqChoice(f)), /data-act="firmLiqOpt"/);
  const kl = clientChoice(f, { id: 'k1', name: 'Kunde', lossE: 2e5, renew: { p: { halten: 0.7, rabatt: 0.9, service: 0.9 }, rabatt: 0.01, rabattE: 5e4, service: 7e4, termQ: [2, 6] } });
  assert.deepEqual([...choiceHtml(kl).matchAll(/data-id="k1" data-choice="(\w+)"/g)].map((m) => m[1]), ['halten', 'rabatt', 'service']);
  const st = choiceHtml(stageChoice(f, { id: 'p1', pick: { options: [{ id: 'weiter', label: 'Weiter', short: 's', p: 0.8, cost: 1e6, days: 5 }, { id: 'stopp', label: 'Beenden', short: 's', spent: 2e6 }] } }));
  assert.match(st, /data-act="firmStageOpt"/); assert.match(st, /verloren/);
  assert.equal(clientChoice(f, { id: 'x' }), null);
});

test('Balken: reine Kosten füllen die Leiste, gemischte Vorzeichen bekommen die Nulllinie; nahe Beträge bleiben unterscheidbar', () => {
  const opt = (id, val) => ({ id, label: id, val });
  assert.doesNotMatch(choiceHtml({ act: 'x', opts: [opt('a', -1e6), opt('b', -2e6)] }), /fo-track mid/);
  assert.match(choiceHtml({ act: 'x', opts: [opt('a', -1e6), opt('b', 2e6)] }), /fo-track mid/);
  assert.deepEqual([eur(75_400), eur(-42_000), eur(5e4, true), eur(0)], ['75 Tsd. €', '−42 Tsd. €', '+50 Tsd. €', '±0 €']);
  assert.equal(nb('3 Mio. €'), '3\u00a0Mio.\u00a0€');
});

test('Texte vom Server werden maskiert', () => {
  const html = choiceHtml({ act: 'x', opts: [{ id: '"><b>', label: '<img src=x>', text: '<i>', data: { opt: '"><s>' } }], fall: '<u>' });
  assert.doesNotMatch(html, /<img|<i>|<s>|<u>/);
});

test('Jetzt entscheiden: Krise zuerst, dann nach Frist; Ideen zuletzt; nichts doppelt', () => {
  const f = firm({ ctl: { projects: [], crisis: CRISIS }, anlass: { cur: ANLASS }, depth: { sc: { dec: [OFFER] } } });
  f.info.todo = [{ id: 'crisis-1', level: 'warn', title: 'Krise', text: '', due: 103, area: 'geschaeft/lage', founder: true }, { id: 'proj', level: 'idea', title: 'Kein Projekt', text: '', area: 'geschaeft/projekte', founder: true },
    { id: 'tarif', level: 'warn', title: 'Tarifrunde', text: '', due: 105, area: 'personal/tarif', founder: true }, { id: 'sc-d1', level: 'hint', title: OFFER.title, text: '', due: 102, area: 'geschaeft/vertrieb' }];
  assert.deepEqual(decisions(f).map((x) => x.key), ['crisis', 'anlass', 'sc-d1', 'tarif', 'proj']);
  const html = decideHtml(f);
  assert.match(html, /role="alert"/);
  assert.deepEqual([...html.matchAll(/data-act="firmDecOpen" data-k="([^"]+)"/g)].map((m) => m[1]), ['anlass', 'sc-d1']);
  assert.match(html, /data-area="personal\/tarif"/);
  assert.match(decideHtml(f, 'sc-d1'), /<h2>Anfrage: Musterbau<\/h2>/);
  assert.match(decideHtml(f, 'gibtsnicht'), /<h2>Krise: Datenleck<\/h2>/, 'erledigte Auswahl fällt auf die dringlichste zurück');
});

test('Mitgründer: eigene Zuständigkeit zuerst, Entscheidungen des Gründers gesperrt und benannt', () => {
  const f = firm({ isFounder: false, ctl: { projects: [], crisis: CRISIS }, depth: { sc: { dec: [OFFER], mine: ['vertrieb'] } } });
  f.info.todo = [{ id: 'sc-d1', level: 'hint', title: OFFER.title, text: '', due: 102, area: 'geschaeft/vertrieb' }];
  assert.deepEqual(decisions(f).map((x) => [x.key, x.mine]), [['sc-d1', true], ['crisis', false]]);
  assert.doesNotMatch(choiceHtml(scChoice(f, OFFER)), / disabled/);
  assert.match(choiceHtml(crisisChoice(f)), / disabled/);
  assert.match(decideHtml(f, 'crisis'), /Entscheiden kann nur der Gründer/);
});

test('Ohne Entscheidung: ruhige Zeile mit dem nächsten Termin statt leerer Karte', () => {
  const html = decideHtml(firm());
  assert.match(html, /wartet keine Entscheidung/); assert.match(html, /in 4 Tagen/); assert.match(html, /id="firmNext"/);
});

test('Kopf: genau vier Kennzahlen; Anteilswert vor der Börse, Kurs danach; Name maskiert', () => {
  const n = (h) => (h.match(/class="ck-kpi"/g) ?? []).length;
  const a = kpis4Html(firm());
  assert.equal(n(a), 4); assert.match(a, /Anteilswert je Aktie/); assert.match(a, /\+20,0\s%/);
  const li = firm({ status: 'listed', listedInfo: { last: 11, ipoPrice: 10, mcap: 1e8 } });
  const b = kpis4Html(li, [8, 9, 10]);
  assert.equal(n(b), 4); assert.match(b, /Kurs je Aktie/); assert.match(b, /in 3 Tagen/); assert.match(kpis4Html(li), /seit Ausgabe/);
  const leer = kpis4Html(firm({ quarters: [], reports: 0 }));
  assert.match(leer, /noch offen/); assert.doesNotMatch(leer, /NaN|undefined|null/);
  assert.match(heroHtml(firm({ name: '<b>x' }), { status: ['nicht notiert', ''] }), /<h1>&lt;b&gt;x<\/h1>/);
  assert.equal(sparkHtml([1, 2], 'x'), '');
  assert.match(sparkHtml([5, 5, 5], 'x'), /polyline/);
});

test('Verlauf: ein Satz mit Zahl für Gewinn, Verlust, Wechsel und Start', () => {
  const s = (...p) => flowSentence(firm({ quarters: p.map((x, i) => ({ label: `Q${i + 1}/1`, profit: x, revenue: 10 })) }));
  assert.match(s(3e6), /^3,0 Mio\. € Gewinn in Q1\/1\.$/);
  assert.match(s(3e6, 4e6), /1,0 Mio\. € mehr als im Quartal davor/);
  assert.match(s(3e6, 3.01e6), /etwa so viel/);
  assert.match(s(3e6, -2e6), /^2,0 Mio\. € Verlust in Q2\/1, im Quartal davor waren es 3,0 Mio\. € Gewinn\.$/);
  assert.match(s(-3e6, -2e6), /Ergebnis ist 1,0 Mio\. € besser/);
  assert.match(s(), /ersten Quartalszahlen kommen in 4 Tagen/);
});

test('Diagramm: höchstens acht Quartale, Werte innerhalb der Fläche, am Anfang Platz für die nächsten', () => {
  const lang = flowChart(Array.from({ length: 11 }, (_, i) => ({ label: `Q${i}`, revenue: 10 + i, profit: (i - 5) * 1e6 })));
  assert.match(lang, /--n:8/); assert.doesNotMatch(lang, />folgt</);
  for (const m of lang.matchAll(/(?:top|left|height):(-?[\d.]+)%/g)) assert.ok(Number(m[1]) >= 0 && Number(m[1]) <= 100, m[0]);
  assert.deepEqual([...flowChart(Q).matchAll(/--h:([\d.]+)/g)].map((m) => Number(m[1])), [0.833, 1, 0.8824], 'Balken im Verhältnis zum größten Umsatz');
  assert.match(flowChart(Q.slice(0, 1)), /--n:4/); assert.match(flowChart(Q.slice(0, 1)), />folgt</);
  assert.equal(flowChart([]), '');
  assert.doesNotMatch(flowHtml(firm()), /NaN|undefined|null/);
  assert.doesNotMatch(flowHtml(firm({ quarters: [] })), /NaN|undefined|null/);
});

test('Meldungen und Termine: drei sichtbar, der Rest aufklappbar; eigener Firmenname fällt weg', () => {
  const name = 'Testwerk Antriebe AG';
  assert.equal(ownTitle(`Quartalszahlen Q4/1: ${name}`, name), 'Quartalszahlen Q4/1');
  assert.equal(ownTitle(`Tarifrunde ${name}: Forderung 2 %`, name), 'Tarifrunde: Forderung 2 %');
  assert.equal(ownTitle(`Krise: Kunde springt ab bei ${name}`, name), 'Krise: Kunde springt ab');
  assert.equal(ownTitle(`Rede zur Hauptversammlung von ${name}`, name), 'Rede zur Hauptversammlung');
  assert.equal(ownTitle(name, name), name);
  const f = firm();
  f.info.recent = Array.from({ length: 5 }, (_, i) => ({ day: 90 + i, title: `M${i}`, text: 't', tone: 'info', area: 'vorstand' }));
  f.info.cal = [{ day: 101, in: 1, kind: 'report', title: 'Quartalszahlen', detail: '' }];
  assert.match(recentHtml(f), /2 ältere/); assert.match(nextHtml(f), /morgen/); assert.doesNotMatch(nextHtml(f), /<details/);
  assert.match(nextHtml(firm()), /keine Fristen/);
});
