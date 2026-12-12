// Wiborien-Fassung echter Meldungen (wibonews.js): Übertragungstabelle, Prüfung, Spiel, Persistenz, Client
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const W = await import('./wibonews.js');
const { analyze } = await import('./newsanalysis.js');
const { kiIssue, REAL, REAL_PARTIES } = await import('./kicheck.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, recallsEnabled: false });
settings.news.enabled = false;

// [Originalschlagzeile, erwartete Behandlung]: wirtschaft = übertragen, lage = verallgemeinerte Lagemeldung, still = unsichtbar
const TABLE = [
  // Wirtschaft und Märkte
  ["EZB senkt den Leitzins um 0,25 Prozentpunkte", "wirtschaft"],
  ["Fed erhöht Leitzins erneut", "wirtschaft"],
  ["Ölpreis steigt auf höchsten Stand seit einem Jahr", "wirtschaft"],
  ["Ölpreis fällt deutlich nach Lagerdaten", "wirtschaft"],
  ["Opec+ beschließt höhere Fördermengen", "wirtschaft"],
  ["Gaspreis klettert auf Rekordhoch", "wirtschaft"],
  ["Gasspeicher in Deutschland fast voll", "still"],
  ["Inflation in Deutschland steigt auf 3,1 Prozent", "wirtschaft"],
  ["Inflationsrate im Euroraum sinkt überraschend", "wirtschaft"],
  ["Arbeitslosigkeit in Deutschland steigt über drei Millionen", "wirtschaft"],
  ["US-Arbeitsmarkt schafft mehr Stellen als erwartet", "wirtschaft"],
  ["Ifo-Geschäftsklima hellt sich überraschend auf", "wirtschaft"],
  ["Deutsche Wirtschaft schrumpft im dritten Quartal", "wirtschaft"],
  ["Chinas Exporte brechen ein", "wirtschaft"],
  ["Trump kündigt Strafzölle auf Stahl an", "wirtschaft"],
  ["EU und USA einigen sich im Zollstreit", "wirtschaft"],
  ["Dollar legt kräftig zu", "wirtschaft"],
  ["Goldpreis erreicht Rekordhoch", "wirtschaft"],
  ["Bitcoin fällt unter 60.000 Dollar", "wirtschaft"],
  ["Volkswagen streicht Tausende Stellen", "wirtschaft"],
  ["Siemens hebt Prognose an", "wirtschaft"],
  ["BASF senkt Gewinnprognose", "wirtschaft"],
  ["Lufthansa-Streik legt Flugverkehr lahm", "wirtschaft"],
  ["Verdi ruft zu Warnstreiks im Einzelhandel auf", "still"],
  ["Immobilienpreise sinken weiter", "still"],
  ["Bauzinsen steigen wieder", "wirtschaft"],
  ["Einzelhandel meldet Umsatzplus im Weihnachtsgeschäft", "still"],
  ["Chipkrise: Autobauer drosseln Produktion", "wirtschaft"],
  ["Lieferengpässe bei Halbleitern verschärfen sich", "wirtschaft"],
  ["Bundesregierung beschließt Strompreisbremse für Industrie", "still"],
  ["Bundestag beschließt Haushalt 2026", "still"],
  ["Pharmakonzern Bayer erhält Zulassung für neues Medikament", "wirtschaft"],
  ["Deutsche Bank meldet Rekordgewinn", "wirtschaft"],
  ["Tesla verkauft weniger Autos", "still"],
  ["Nvidia übertrifft Erwartungen deutlich", "wirtschaft"],
  ["Rüstungskonzern Rheinmetall erhält Milliardenauftrag", "wirtschaft"],
  ["Versorger Eon erhöht Strompreise", "wirtschaft"],
  ["Telekom gewinnt Millionen neue Kunden", "still"],
  ["Hapag-Lloyd meldet Einbruch bei Frachtraten", "wirtschaft"],
  ["Japans Notenbank erhöht Zinsen", "wirtschaft"],
  ["Kupferpreis steigt auf Rekord", "wirtschaft"],
  ["Dax schließt mit kräftigem Plus", "wirtschaft"],
  ["Wall Street: Dow Jones bricht ein", "still"],
  ["IWF senkt Prognose für Weltwirtschaft", "wirtschaft"],
  ["Konsumklima trübt sich weiter ein", "wirtschaft"],
  ["Mindestlohn steigt auf 14,60 Euro", "still"],
  ["Zalando enttäuscht mit Quartalszahlen", "wirtschaft"],
  ["Exporte aus Deutschland steigen unerwartet stark", "wirtschaft"],
  ["Frankreichs Wirtschaft wächst schneller als erwartet", "wirtschaft"],
  ["Preise für Lebensmittel steigen wieder", "still"],
  // Politik
  ["DGB kündigt konkreten Widerstand gegen AfD", "still"],
  ["CDU gewinnt Landtagswahl in Sachsen", "still"],
  ["SPD-Parteitag wählt neue Doppelspitze", "still"],
  ["Grüne fordern Tempolimit auf Autobahnen", "still"],
  ["Umfrage: AfD legt weiter zu", "still"],
  ["Koalition streitet über Bürgergeld", "still"],
  ["Merz trifft Macron in Paris", "still"],
  ["Bundespräsident Steinmeier besucht Kenia", "still"],
  ["Demonstration gegen Rechtsextremismus in Berlin", "still"],
  ["Opposition kritisiert Asylpolitik der Regierung", "still"],
  ["Kanzler kündigt Steuersenkung für Unternehmen an", "still"],
  // Unglücke
  ["1.000 Verletzte bei Explosion in Serbien", "still"],
  ["Zugunglück in Bayern: mehrere Tote", "still"],
  ["Erdbeben in Japan: Tsunami-Warnung ausgegeben", "lage"],
  ["Hochwasser in Österreich: Tausende evakuiert", "lage"],
  ["Großbrand in Chemiewerk in Ludwigshafen", "still"],
  ["Flugzeugabsturz in Brasilien: 60 Tote", "still"],
  ["Waldbrände in Kalifornien zerstören Tausende Häuser", "still"],
  ["Hurrikan trifft Florida – Ölförderung im Golf gestoppt", "lage"],
  ["Schiffsunglück im Suezkanal blockiert Welthandel", "lage"],
  ["Lawine in den Alpen: drei Skifahrer tot", "still"],
  // Krieg und Gewalt
  ["Russland greift Kiew mit Drohnen an", "lage"],
  ["Israel startet Bodenoffensive im Gazastreifen", "lage"],
  ["Waffenruhe im Nahen Osten vereinbart", "lage"],
  ["Huthi-Angriffe auf Schiffe im Roten Meer treiben Frachtraten", "lage"],
  ["Nato erhöht Verteidigungsausgaben deutlich", "still"],
  ["Raketenangriff auf Ölraffinerie lässt Ölpreis steigen", "lage"],
  ["Terroranschlag in Paris: mehrere Tote", "lage"],
  // Verbrechen
  ["Messerangriff in Solingen: Täter festgenommen", "still"],
  ["Razzia bei Deutscher Bank wegen Geldwäsche", "still"],
  ["Mordprozess in Hamburg beginnt", "still"],
  ["Betrugsskandal: Ermittlungen gegen Wirecard-Manager", "still"],
  ["Polizei nimmt Clan-Mitglieder fest", "still"],
  // Sport
  ["Bayern München gewinnt gegen Dortmund", "still"],
  ["Deutschland scheitert im WM-Achtelfinale", "still"],
  ["Formel 1: Verstappen gewinnt in Monaco", "still"],
  ["Olympia 2036: Berlin bewirbt sich", "still"],
  ["Bundesliga: Leverkusen bleibt Tabellenführer", "still"],
  ["Tennis: Zverev erreicht Finale in Wimbledon", "still"],
  ["DFB trennt sich von Bundestrainer", "still"],
  // Kultur und Prominente
  ["Taylor Swift startet Europa-Tour in Hamburg", "still"],
  ["Oscar für deutschen Film über den Ersten Weltkrieg", "still"],
  ["Papst Franziskus ruft zu Frieden auf", "still"],
];

/** groß geschriebene Wörter des Originals, die in der Fassung stehen und nicht auf der Positivliste sind */
function leaks(fassung, orig) {
  const words = fassung.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  return W.capitalWords(orig).filter((w) => !W.ALLOW.has(w.toLowerCase()) && words.some((x) => x === w.toLowerCase() || (w.length >= 4 && x.startsWith(w.toLowerCase()))));
}

test('Übertragungstabelle: mindestens 80 Schlagzeilen, Behandlung wie erwartet, ohne Sprachmodell deterministisch', () => {
  assert.ok(TABLE.length >= 80, `${TABLE.length} Schlagzeilen`);
  const kinds = { wirtschaft: 0, lage: 0, still: 0 };
  for (const [orig, want] of TABLE) {
    const r = W.wiboFor(orig);
    assert.equal(r.kind, want, `${orig} → ${r.kind} (${r.why})`);
    kinds[r.kind]++;
    assert.deepEqual(W.wiboFor(orig), r, `deterministisch: ${orig}`);
    if (want === 'still') { assert.equal(r.title, undefined, orig); continue; }
    assert.ok(r.title.length >= W.MIN_LEN && r.title.length <= W.MAX_LEN, `Länge: ${r.title}`);
    assert.deepEqual(leaks(r.title, orig), [], `Originalwort in der Fassung: ${orig} → ${r.title}`);
    assert.equal(kiIssue(r.title, { real: [...REAL, REAL_PARTIES] }), null, `echte Namen: ${r.title}`);
    assert.equal(W.wiboIssue(r.title, orig), null, `Prüfung: ${orig} → ${r.title}`);
    assert.ok(!/\d/.test(r.title), `keine Zahlen: ${r.title}`);
    assert.ok([W.SOURCE_HOME, W.SOURCE_ABROAD].includes(r.source));
    if (want === 'lage') assert.match(r.title, /Ausland/, `Lagemeldung nur im Ausland: ${r.title}`);
  }
  // jede Behandlung kommt vor
  for (const k of Object.keys(kinds)) assert.ok(kinds[k] >= 5, `${k}: ${kinds[k]}`);
});

test('Regeln: Sport, Kultur, Folgemeldung und Unglück im Inland bleiben unsichtbar; Politik nur mit Wirtschaftsthema', () => {
  assert.equal(W.classify('Bundesliga: Ölpreis-Sponsor steigt beim Meister ein').kind, 'still');
  assert.equal(W.classify('Ölpreis steigt kräftig', null, { followUp: true }).kind, 'still');
  // Unglück mit Marktwirkung im Inland (am Wortlaut erkannt) → unsichtbar, im Ausland → Lagemeldung
  const home = W.classify('Explosion in Chemiewerk in Deutschland – Ölpreis steigt');
  assert.equal(home.kind, 'still', home.why);
  const abroad = W.classify('Explosion in Raffinerie in Texas – Ölpreis steigt');
  assert.equal(abroad.kind, 'lage');
  assert.match(W.ruleVersion(abroad, 'Explosion in Raffinerie in Texas – Ölpreis steigt').title, /Unglück im Ausland/);
  // Folgemeldung: auch eine Wirtschaftsmeldung wird nicht doppelt gezeigt
  assert.equal(W.wiboFor('EZB senkt den Leitzins', null, { followUp: true }).kind, 'still');
});

test('Vorlagen: Region und Richtung bestimmen die Fassung, Wiederholungen werden gemieden', () => {
  const a = W.wiboFor('EZB senkt den Leitzins');
  assert.match(a.title, /Währungsraum/);
  assert.match(W.wiboFor('Japans Notenbank erhöht die Zinsen').title, /Fernost/);
  assert.match(W.wiboFor('Opec kürzt die Fördermenge').title, /Petrolia-Kartell/);
  assert.match(W.wiboFor('Trump droht mit Strafzöllen auf Autos').title, /Übersee-Union/);
  assert.match(W.wiboFor('Arbeitslosigkeit in Deutschland steigt').title, /Wiborien/);
  assert.equal(W.wiboFor('Arbeitslosigkeit in Deutschland steigt').source, W.SOURCE_HOME);
  assert.equal(W.wiboFor('Chinas Exporte brechen ein').source, W.SOURCE_ABROAD);
  // Wiederholungsschutz: zuletzt gezeigte Fassung wird übersprungen, solange es Alternativen gibt
  const c = W.classify('Ölpreis steigt kräftig');
  const first = W.ruleVersion(c, 'Ölpreis steigt kräftig').title;
  const second = W.ruleVersion(c, 'Ölpreis steigt kräftig', { avoid: new Set([first]) }).title;
  assert.notEqual(first, second);
});

test('Prüfung der Fassung (Sprachmodell): Namen aus dem Original, echte Welt, Zahlen, Länge, Sprache', () => {
  const orig = 'EZB-Chefin Lagarde: Zinsen sinken im Juni';
  assert.equal(W.wiboIssue('Zinssenkung im Währungsraum: Kredite in Wiborien werden billiger', orig), null);
  assert.match(W.wiboIssue('Lagarde kündigt Zinssenkung in Wiborien an', orig), /Original/);
  assert.match(W.wiboIssue('Zentralbank folgt der EZB: Zinsen in Wiborien sinken', orig), /EZB|Original|verboten/);
  assert.match(W.wiboIssue('Zinsen sinken – Exporteure in Deutschland jubeln', 'Zinsen sinken'), /verboten/);
  assert.match(W.wiboIssue('Siemens-Werk in Wiborg schließt', 'Siemens schließt Werk in Görlitz'), /Original|verboten/);
  assert.match(W.wiboIssue('Zinsen in Wiborien sinken um 2 Prozent', orig), /Ziffer/);
  assert.match(W.wiboIssue('Zu kurz', orig), /kurz/);
  assert.match(W.wiboIssue('Die Zinsen in Wiborien sinken. '.repeat(6), orig), /lang/);
  assert.ok(W.wiboIssue('The central bank cuts rates and our investors are happy with the outlook', orig));
  // Wortanfang zählt: „Görlitzer“ verrät „Görlitz“
  assert.match(W.wiboIssue('Görlitzer Fabriken in Wiborien unter Druck', 'Siemens schließt Werk in Görlitz'), /Original/);
});

test('Begründungen für Spieler: keine Zitate aus dem Original, Regionen wie im Spiel', () => {
  const a = analyze('EZB senkt Leitzins');
  const r = W.publicReasons(a.reasons, 'EZB senkt Leitzins');
  assert.ok(r.length >= 1);
  for (const x of r) { assert.ok(!/„|ezb/i.test(x), x); }
  assert.deepEqual(W.publicReasons(['Investition im Ausland (USA): für Wiborien kaum Wirkung'], 'x'), ['Investition im Ausland (Übersee): für Wiborien kaum Wirkung']);
  assert.deepEqual(W.publicReasons(['„siemens … streicht“ −'], 'Siemens streicht Stellen'), []);
  assert.deepEqual(W.publicReasons(['Siemens belastet die Industrie'], 'Siemens streicht Stellen'), []);
});

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-w-'))) {
  const clock = { t: Date.now() };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const real = (id, title, extra = {}) => {
  const a = analyze(title);
  return { id, title, source: 'tagesschau – Wirtschaft', url: /^https?:/.test(id) ? id : `https://example.org/${id}`, real: true, weight: 1, sentiment: a.sentiment, sectors: a.sectors, ts: Date.now(), analysis: a, ...extra };
};

test('Spiel: Spieler bekommen nur die Fassung – kein Original, kein Link, eigene Kennung; Admin sieht beides', () => {
  const { g } = setup();
  const sent = [];
  g.broadcast = (m) => sent.push(m);
  const o0 = g.stocks.get('OEL').fair;
  g.addNews(real('https://example.org/artikel-1', 'Opec kürzt überraschend die Fördermenge'));
  const n = g.news[0];
  assert.ok(n.wibo, 'Fassung gesetzt');
  assert.match(n.id, /^rw-/);
  assert.equal(n.url, null);
  assert.match(n.title, /Petrolia-Kartell/);
  assert.equal(n.source, W.SOURCE_ABROAD === n.source ? W.SOURCE_ABROAD : W.SOURCE_HOME);
  assert.ok(g.stocks.get('OEL').fair > o0, 'Kurswirkung wie bisher');
  const wire = JSON.stringify([g.news, sent, g.marketView?.()]);
  for (const bad of ['Opec', 'Fördermenge', 'example.org', 'artikel-1', 'tagesschau']) assert.ok(!wire.includes(bad), `${bad} beim Client`);
  // Kursursache trägt die Fassung
  const causes = JSON.stringify(g.causes.snapshot());
  assert.ok(!causes.includes('Opec'), 'Ursache ohne Original');
  assert.ok(causes.includes(n.title.slice(0, 30)));
  // Admin: Original und Fassung nebeneinander
  const adm = g.wibo.adminView();
  assert.equal(adm.items[0].title, 'Opec kürzt überraschend die Fördermenge');
  assert.equal(adm.items[0].url, 'https://example.org/artikel-1');
  assert.equal(adm.items[0].wibo, n.title);
  // dieselbe Meldung ein zweites Mal: wird erkannt
  g.addNews(real('https://example.org/artikel-1', 'Opec kürzt überraschend die Fördermenge'));
  assert.equal(g.news.filter((x) => x.wibo).length, 1);
});

test('Spiel: unsichtbare Meldungen wirken auf die Kurse, erscheinen aber nirgends als Text', () => {
  const { g } = setup();
  const sent = [];
  g.broadcast = (m) => sent.push(m);
  const before = g.news.length;
  const n = real('k1', 'Zugunglück in Bayern: Ölpreis steigt nach Sperrung der Raffinerie');
  g.addNews(n);
  assert.equal(g.news.length, before, `nicht in der Liste: ${JSON.stringify(g.news[0]?.title)} ${g.news[0]?.real}`);
  assert.ok(!sent.some((m) => m.type === 'news'), 'nicht gesendet');
  assert.ok(n.affected?.length, 'aber Kurswirkung');
  const causes = JSON.stringify(g.causes.snapshot());
  assert.ok(causes.includes(W.STILL_LABEL) && !causes.includes('Bayern'));
  assert.equal(g.wibo.adminView().items[0].kind, 'still');
  // Sport und Politik ohne Wirtschaftsbezug: auch keine Meldung
  g.addNews(real('k2', 'DGB kündigt konkreten Widerstand gegen AfD'));
  g.addNews(real('k3', 'Bundesliga: Leverkusen bleibt Tabellenführer'));
  assert.equal(g.news.length, before);
});

test('Sprachmodell: geprüfte Fassung wird übernommen, verworfene fällt auf die Vorlage zurück', async () => {
  const { g } = setup();
  const replies = ['Zinswende im Währungsraum: Wiborgs Bauherren atmen auf', 'EZB-Zinssenkung hilft Wiborien'];
  g.llm.canAsk = () => true;
  g.llm.askText = async (purpose, system, user, o) => { assert.equal(purpose, W.PURPOSE); assert.ok(!/ChatGPT|Claude|GPT/.test(system)); const t = replies.shift(); return o.validate(t, () => null) ?? null; };
  await g.wibo.submit(real('m1', 'EZB senkt den Leitzins'));
  assert.equal(g.news[0].wibo.by, 'llm');
  assert.equal(g.news[0].title, 'Zinswende im Währungsraum: Wiborgs Bauherren atmen auf');
  await g.wibo.submit(real('m2', 'EZB senkt den Leitzins erneut deutlich – Banken unter Druck', { analysis: { ...analyze('EZB senkt den Leitzins erneut deutlich – Banken unter Druck') } }));
  const n2 = g.news.find((x) => x.id === W.wiboId('m2'));
  if (n2) { assert.equal(n2.wibo.by, 'regel'); assert.ok(!/EZB/.test(n2.title)); }
  assert.ok(g.wibo.stats.verworfen >= 1, 'Antwort mit EZB verworfen');
  // erster Abruf (quiet): kein Sprachmodell
  let asked = 0;
  g.llm.askText = async () => { asked++; return null; };
  await g.wibo.submit(real('m3', 'Ölpreis fällt deutlich', { quiet: true }));
  assert.equal(asked, 0);
});

test('Persistenz: gespeicherte echte Meldungen werden beim Laden umgeschrieben oder ausgeblendet', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wm-'));
  const a = setup(dir);
  // Spielstand wie vor der Umstellung: echte Schlagzeilen, Link und Kursursache mit dem Original
  const old = [
    { id: 'https://example.org/a', title: 'Trump droht mit Strafzöllen auf deutsche Autos', source: 'SPIEGEL – Wirtschaft', url: 'https://example.org/a', real: true, weight: 1, sentiment: -0.4, sectors: ['auto'], ts: Date.now(), analysis: { ...analyze('Trump droht mit Strafzöllen auf deutsche Autos') } },
    { id: 'https://example.org/b', title: 'Bayern München gewinnt gegen Dortmund', source: 'ZDFheute', url: 'https://example.org/b', real: true, weight: 1, sentiment: 0, sectors: [], ts: Date.now(), analysis: { topics: {}, reasons: [] } },
    { id: 'sim-1', title: 'Maschinenbau: Auftragseingang überraschend stark gestiegen', source: 'WiBo-Ticker (simuliert)', url: null, real: false, sentiment: 0.5, sectors: ['industry'], ts: Date.now() },
  ];
  a.g.news = [...old.map((x) => ({ ...x })), ...a.g.news.filter((x) => !x.real)];
  const sym = [...a.g.stocks.keys()][0];
  a.g.causes.state.bySym[sym] = [{ day: a.g.day, items: { 'Nachricht: Trump droht mit Strafzöllen auf deutsche Autos': { lr: 0.01, ts: Date.now(), n: 1 } } }];
  a.g.wibo.log = [];
  a.g.flush(true);
  a.store.close?.();
  const b = setup(dir);
  const wire = JSON.stringify(b.g.news);
  for (const bad of ['Trump', 'Bayern München', 'example.org', 'SPIEGEL', 'ZDFheute']) assert.ok(!wire.includes(bad), `${bad} nach dem Laden`);
  const n = b.g.news.find((x) => x.wibo);
  assert.ok(n, 'umgeschrieben');
  assert.match(n.id, /^rw-/);
  assert.ok(b.g.news.some((x) => x.id === 'sim-1'), 'Spielwelt-Meldungen bleiben');
  const causes = JSON.stringify(b.g.causes.snapshot());
  assert.ok(!causes.includes('Trump'), 'Kursursache umbenannt');
  assert.ok(b.g.wibo.adminView().items.some((x) => x.title.startsWith('Trump')), 'Original für den Admin');
});

test('Client: Laufband lässt Wiborien-Fassungen mitlaufen, Originale nie; Regionen ohne echte Länder', () => {
  const src = fs.readFileSync(new URL('../public/js/newsticker.js', import.meta.url), 'utf8');
  assert.match(src, /filter\(\(n\) => n\?\.title && \(!n\.real \|\| n\.wibo\)\)/);
  const trade = fs.readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(trade, /const REGION_NAMES = \{[^}]*usa: 'Übersee'/);
  assert.ok(!/usa: 'USA'/.test(trade.match(/const REGION_NAMES = \{[^}]*\}/)[0]));
});
