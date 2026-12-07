// Region und Übertragung auf Wiborien (newsanalysis.js toHome): Auslandsmeldungen wirken abgeschwächt, Weltmarktpreise
// und Zölle gegen Europa voll, US-Zinsen über den Dollar. Schlagzeilen selbst formuliert bzw. echten nachempfunden.
import '../test/tmpclean.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, validate, detectRegion, resolveRegion, normRegion, REGION_TRANSFER } from './newsanalysis.js';

const TSMC = 'TSMC investiert weitere 100 Milliarden Dollar in den USA';
// Antwort eines Sprachmodells, das die Meldung aus Sicht des US-Markts bewertet (so im Spiel beobachtet)
const TSMC_LLM = { relevant: true, sentiment: 0.5, sectors: ['tech'], sectorImpact: { tech: 0.6 }, topics: { growth: 0.5 }, strength: 0.6,
  reason: 'Massive US-Investition signalisiert Vertrauen in US-Markt und stärkt Tech-Sektor.' };
const SMALL = 0.1;

test('Region: Schlagworte erkennen die Herkunft', () => {
  assert.equal(detectRegion(TSMC).region, 'usa');
  assert.equal(detectRegion('EZB senkt Leitzins').region, 'europa');
  assert.equal(detectRegion('Bundesregierung beschließt Konjunkturpaket').region, 'inland');
  assert.equal(detectRegion('USA verhängen Zölle auf EU-Autos').region, 'europa', 'Zölle gegen Europa betreffen Wiborien direkt');
  assert.equal(detectRegion('Handelskrieg zwischen USA und China eskaliert').region, 'welt');
  assert.equal(detectRegion('Peking stützt die Wirtschaft').region, 'asien');
  assert.deepEqual(detectRegion('Apple meldet Rekordumsatz'), { region: 'inland', by: 'standard' }, 'ohne Hinweis: wie bisher volle Wirkung');
  assert.equal(detectRegion('Chipfabrik geplant', 'Der Konzern baut in Arizona').region, 'usa', 'Anrisstext, wenn die Überschrift nichts verrät');
  assert.equal(normRegion('USA'), 'usa');
  assert.equal(normRegion('china/asien'), 'asien');
  assert.equal(normRegion('global'), 'welt');
  assert.equal(normRegion('Deutschland'), 'inland');
  assert.equal(normRegion('mond'), null);
  assert.ok(REGION_TRANSFER.inland === 1 && REGION_TRANSFER.usa < REGION_TRANSFER.welt && REGION_TRANSFER.welt < REGION_TRANSFER.europa);
});

test('Region: US-Investition (TSMC) ist für Wiborien kein Aufschwung – Regelwerk', () => {
  const a = analyze(TSMC);
  assert.equal(a.region, 'usa');
  assert.ok(Math.abs(a.topics.growth ?? 0) < SMALL, JSON.stringify(a.topics));
  assert.ok(a.sentiment <= 0.05, `Stimmung ${a.sentiment}`);
  assert.ok(a.home < 1);
  assert.ok(a.reasons.some((r) => /Standortkonkurrenz/.test(r)));
});

test('Region: US-Investition (TSMC) – Sprachmodell ohne und mit Region', () => {
  for (const o of [TSMC_LLM, { ...TSMC_LLM, region: 'usa' }, { ...TSMC_LLM, region: 'USA', homeEffect: 0.3 }, { ...TSMC_LLM, region: 'quatsch' }]) {
    const v = validate(o, { title: TSMC });
    assert.equal(v.region, 'usa', JSON.stringify(o));
    assert.ok(Math.abs(v.topics.growth ?? 0) < SMALL, `keine heimische Konjunkturwirkung: ${JSON.stringify(v.topics)}`);
    assert.ok(v.sentiment <= 0.05, `Stimmung ${v.sentiment}`);
    assert.ok(Math.abs(v.sectorImpact.tech) <= 0.05, `Tech in Wiborien etwa neutral: ${v.sectorImpact.tech}`);
    assert.equal(v.regionBy, 'wort', 'Schlagwort in der Überschrift geht der Modellregion vor');
  }
  // ohne Überschrift (ältere Aufrufer): unverändert
  const raw = validate(TSMC_LLM);
  assert.equal(raw.sentiment, 0.5);
  assert.equal(raw.topics.growth, 0.5);
});

test('Region: EZB senkt Leitzins – Zinsen voll (Euro-Raum)', () => {
  const a = analyze('EZB senkt Leitzins');
  assert.ok(['inland', 'europa'].includes(a.region));
  assert.equal(a.topics.rates, -0.7, 'wie vor der Regionslogik');
  assert.equal(a.home, 1);
  const v = validate({ relevant: true, sentiment: 0.4, topics: { rates: -0.6 }, region: 'europa' }, { title: 'EZB senkt Leitzins' });
  assert.equal(v.topics.rates, -0.6);
  assert.equal(v.sentiment, 0.4);
});

test('Region: USA verhängen Zölle auf EU-Autos – Zölle voll, Autobranche negativ', () => {
  const a = analyze('USA verhängen Zölle auf EU-Autos');
  assert.equal(a.topics.tariffs, 0.7);
  assert.ok(a.sectors.includes('auto'));
  assert.ok((a.sectorImpact.auto ?? a.sentiment) < 0);
  assert.ok(a.sentiment < 0);
  // auch wenn das Modell die Meldung als US-Meldung einordnet
  const v = validate({ relevant: true, sentiment: -0.5, sectors: ['auto'], sectorImpact: { auto: -0.7 }, topics: { tariffs: 0.8 }, region: 'usa' }, { title: 'USA verhängen Zölle auf EU-Autos' });
  assert.equal(v.topics.tariffs, 0.8);
  assert.equal(v.sentiment, -0.5);
  assert.ok(v.sectorImpact.auto < 0);
  // Zölle zwischen Dritten: halb
  assert.ok(analyze('USA verhängen Strafzölle auf Autos').topics.tariffs < 0.7);
});

test('Region: Fed erhöht Zinsen – wirkt über den Dollar', () => {
  const a = analyze('Fed erhöht Zinsen');
  assert.equal(a.region, 'usa');
  assert.ok(a.topics.usd >= 0.3, JSON.stringify(a.topics));
  assert.ok((a.topics.rates ?? 0) < 0.3, 'heimische Zinsen kaum');
  const v = validate({ relevant: true, sentiment: -0.4, topics: { rates: 0.7 } }, { title: 'Fed erhöht Zinsen' });
  assert.ok(v.topics.usd > 0.3 && (v.topics.rates ?? 0) < 0.3, JSON.stringify(v.topics));
});

test('Region: Konjunkturpaket der Bundesregierung wirkt im Inland voll', () => {
  for (const t of ['Bundesregierung beschließt Konjunkturpaket', 'Deutschland: Konjunkturpaket soll die Wirtschaft stützen']) {
    const a = analyze(t);
    assert.equal(a.region, 'inland', t);
    assert.equal(a.home, 1);
    assert.ok(a.topics.growth >= 0.5, JSON.stringify(a.topics));
  }
  // dieselbe Meldung aus Peking: schwach (Weltkonjunktur)
  const p = analyze('Konjunkturpaket: Peking stützt die Wirtschaft mit Milliarden');
  assert.equal(p.region, 'asien');
  assert.ok(p.topics.growth > 0 && p.topics.growth < 0.4, JSON.stringify(p.topics));
});

test('Region: Weltmarktpreise wirken unabhängig vom Ort voll', () => {
  const a = analyze('Ölpreis steigt nach US-Sanktionen gegen Iran');
  assert.equal(a.region, 'usa');
  assert.ok(a.topics.oil >= 0.6);
  assert.equal(a.home, 1);
  const j = analyze('US-Arbeitsmarkt legt kräftig zu');
  assert.ok(j.topics.labor > 0 && j.topics.labor <= 0.4, JSON.stringify(j.topics));
});

test('Region: Nahost, Afrika, Amerika und Ozeanien sind Ausland; Parteien und Länder Inland (0.114.4)', () => {
  const r = (t) => detectRegion(t).region;
  assert.equal(r('Israel meldet Tötung des Hamas-Militärchefs im Gazastreifen'), 'welt');
  assert.equal(r('Führt die Inflation im Iran zu einer Ernährungskrise?'), 'welt');
  assert.equal(r('Gedenken an Terroranschlag vom Bondi Beach'), 'welt');
  assert.equal(r('Mark Carney erhält Internationalen Karlspreis 2027'), 'welt');
  assert.equal(r('Kallas kritisiert Trump und Kushner wegen Putin'), 'europa');
  assert.equal(r('Russisches Atominstitut: Tote nach Störfall'), 'europa');
  assert.equal(r('Sachsen-Anhalt: CDU schickt eigene Kandidatin ins Rennen'), 'inland');
  assert.equal(r('Parteitag der Grünen: Jetzt vor allem die Demokratie verteidigen'), 'inland');
  assert.equal(r('Steinmeier setzt auf Vertrauensbildung im Nahen Osten'), 'inland', 'Inland vor Ausland');
});

// ------------------------------------------------------------ Herkunft der Region: Schlagwort > Modell > Quelle > Inland
test('Region: Reihenfolge Überschrift > Anrisstext > Sprachmodell > Quelle > Inland', () => {
  assert.deepEqual(resolveRegion({ title: 'Peking stützt die Wirtschaft', desc: 'Auch Washington reagiert', llm: 'europa', source: 'inland' }), { region: 'asien', by: 'wort' }, 'Überschrift zuerst');
  assert.deepEqual(resolveRegion({ title: 'Konzern baut Werk', desc: 'Der Standort liegt in Texas', llm: 'asien', source: 'welt' }), { region: 'usa', by: 'wort' }, 'Anrisstext vor Modell');
  assert.deepEqual(resolveRegion({ title: 'Apple meldet Rekordumsatz', llm: 'USA', source: 'inland' }), { region: 'usa', by: 'llm' }, 'Modell vor Quelle');
  assert.deepEqual(resolveRegion({ title: 'Apple meldet Rekordumsatz', llm: 'quatsch', source: 'welt' }), { region: 'welt', by: 'quelle' }, 'unbrauchbare Modellregion → Quelle');
  assert.deepEqual(resolveRegion({ title: 'Apple meldet Rekordumsatz', source: 'unbekannt' }), { region: 'inland', by: 'standard' });
  assert.deepEqual(resolveRegion({ title: 'Apple meldet Rekordumsatz' }), { region: 'inland', by: 'standard' });
});

test('Region: Standardregion der Quelle im Regelwerk und beim Sprachmodell', () => {
  const t = 'Chipkonzern meldet Rekordumsatz';
  const a = analyze(t, '', { source: 'welt' });
  assert.equal(a.region, 'welt');
  assert.equal(a.regionBy, 'quelle');
  assert.equal(analyze(t).regionBy, 'standard', 'ohne Quelle wie bisher');
  assert.equal(analyze('Bundesregierung beschließt Konjunkturpaket', '', { source: 'welt' }).regionBy, 'wort', 'Schlagwort vor Quelle');
  // Modell ohne Region: Quelle greift; Modell mit Region: Modell vor Quelle
  const o = { relevant: true, sentiment: 0.5, sectors: ['tech'], topics: { growth: 0.5 }, strength: 0.6 };
  const q = validate(o, { title: t, source: 'usa' });
  assert.equal(q.region, 'usa');
  assert.equal(q.regionBy, 'quelle');
  assert.ok(q.topics.growth < 0.5, 'Auslandsquelle schwächt ab');
  const m = validate({ ...o, region: 'asien' }, { title: t, source: 'inland' });
  assert.equal(m.region, 'asien');
  assert.equal(m.regionBy, 'llm');
  // Schlagwort schlägt Modell: „Zölle auf EU-Autos“ bleibt Europa, auch wenn das Modell „usa“ sagt
  assert.equal(validate({ ...o, region: 'usa' }, { title: 'USA verhängen Zölle auf EU-Autos' }).regionBy, 'wort');
});

test('Region: Sprachmodell bekommt die Quelle nur als Rückfall, ohne zusätzlichen Aufruf', async () => {
  const { NewsFeed } = await import('./news.js');
  const calls = [];
  const llm = { analyze: async (title, desc, opts) => { calls.push({ title, opts }); return validate({ relevant: true, sentiment: 0.3, sectors: [], topics: {} }, { title, desc, source: opts?.source }); } };
  const feed = new NewsFeed({ feeds: [], onNews: () => {}, llm });
  const r = await feed.evaluate('Chipkonzern meldet Rekordumsatz', '', true, 'europa');
  assert.equal(calls.length, 1, 'genau ein Modellaufruf je Meldung');
  assert.deepEqual(calls[0].opts, { source: 'europa' });
  assert.deepEqual([r.region, r.regionBy], ['europa', 'quelle']);
  const rules = await feed.evaluate('Chipkonzern meldet Rekordumsatz', '', false, 'welt');
  assert.equal(calls.length, 1, 'ohne Modell bleibt es regelbasiert');
  assert.deepEqual([rules.region, rules.regionBy], ['welt', 'quelle']);
});

test('Region: Fehltreffer kurzer und doppeldeutiger Wörter', () => {
  const r = (t) => detectRegion(t);
  // Abkürzungen nur in Großschreibung
  assert.equal(r('Un-Wort des Jahres gekürt').by, 'standard', '„Un-“ ist nicht die UN');
  assert.equal(r('UN warnen vor Hungersnot').region, 'welt');
  assert.equal(r('UN-Sicherheitsrat berät über Sanktionen').region, 'welt');
  assert.equal(r('EU-Kommission plant Zölle').region, 'europa');
  assert.equal(r('Brüssel und die EU ringen um Haushalt').region, 'europa');
  assert.equal(r('US-Notenbank senkt Zins').region, 'usa');
  assert.equal(r('US-Börsen schließen fester').region, 'usa');
  // „US-Dollar“ als Währungsangabe ist keine Ortsangabe
  assert.equal(r('Goldpreis steigt über 4000 US-Dollar').by, 'standard');
  assert.equal(r('Bitcoin fällt unter 90.000 US Dollar').by, 'standard');
  // Ems: der Fluss, nicht die Ems-Chemie (Schweiz)
  assert.equal(r('Ems-Chemie steigert Umsatz').by, 'standard');
  assert.equal(r('Meyer Werft an der Ems braucht neue Aufträge').region, 'inland');
  assert.equal(r('Bad Ems: Kurbad sucht Investor').region, 'inland');
  // ganze Wörter: „Peru“ nicht in „Perugia“, „Sachsen“ und „Niedersachsen“ getrennt
  assert.equal(r('Perugia verliert Pokalspiel').by, 'standard');
  assert.equal(r('Peru: Kupferminen bestreikt').region, 'welt');
  assert.equal(r('Niedersachsen beschließt Haushalt').region, 'inland');
  // Bundesländer und Staaten mit Bindestrich (Muster werden wie der Text zerlegt)
  assert.equal(r('Baden-Württemberg fördert Batteriefabrik').region, 'inland');
  assert.equal(r('Nordrhein-Westfalen investiert in Schienen').region, 'inland');
  assert.equal(r('Schleswig-Holstein baut Windkraft aus').region, 'inland');
  assert.equal(r('Saudi-Arabien erhöht Förderung').region, 'welt');
  // Trumpf (Maschinenbauer) ist nicht Trump; Trumps Zölle schon
  assert.equal(r('Trumpf streicht Stellen').by, 'standard');
  assert.equal(r('Trumps Zölle treffen Japan').region, 'welt');
  // „grün“ als Eigenschaft ist keine Partei
  assert.equal(r('Grüne Anleihen gefragt wie nie').by, 'standard');
  assert.equal(r('Investoren setzen auf grünen Wasserstoff').by, 'standard');
  assert.equal(r('Grüne fordern höhere Erbschaftsteuer').region, 'inland');
  assert.equal(r('Streit bei den Grünen über Haushalt').region, 'inland');
});

test('Region: „Zölle auf EU-Autos“ wirkt weiter voll (Europa-Bezug über Großschreibung)', () => {
  const a = analyze('USA verhängen Zölle auf EU-Autos');
  assert.equal(a.region, 'europa');
  assert.equal(a.topics.tariffs, 0.7);
  assert.ok(analyze('Fed: US-Notenbank erhöht Zinsen').topics.usd > 0, 'US-Notenbank wirkt über den Dollar');
});

// ------------------------------------------------------------ Standardregion je Quelle (feeds.js, Einstellungen)
test('Quelle: Katalog trägt Standardregionen, eigene Feeds über die Einstellungen', async () => {
  const { FEED_CATALOG, FEED_REGIONS, feedInfo, cleanFeedRegions } = await import('./feeds.js');
  for (const f of FEED_CATALOG) assert.ok(f.region === null || Object.hasOwn(FEED_REGIONS, f.region), `${f.id}: ${f.region}`);
  assert.deepEqual(Object.keys(FEED_REGIONS).sort(), Object.keys(REGION_TRANSFER).sort());
  const by = (id) => FEED_CATALOG.find((f) => f.id === id).region;
  assert.equal(by('ts-ausland'), 'welt');
  assert.equal(by('dw-wirtschaft'), 'welt');
  assert.equal(by('bundesbank'), 'inland');
  assert.equal(by('destatis'), 'inland');
  assert.equal(by('heise'), 'inland');
  assert.equal(by('orf-news'), 'europa');
  // Katalog über die Adresse (ohne www., mit Schrägstrich); eigene Feeds mit und ohne Zuordnung
  assert.equal(feedInfo('https://tagesschau.de/ausland/index~rss2.xml/').region, 'welt');
  const own = 'https://example.org/rss';
  assert.equal(feedInfo(own).region, null);
  assert.equal(feedInfo(own, { [own]: 'asien' }).region, 'asien');
  assert.equal(feedInfo(own, { [own]: 'mond' }).region, null, 'unbekannte Region wird ignoriert');
  // Validierung
  assert.deepEqual(cleanFeedRegions(null), {});
  assert.deepEqual(cleanFeedRegions({ 'https://b.example/rss': 'usa', 'https://a.example/rss': 'welt', 'https://c.example/rss': '' }),
    { 'https://a.example/rss': 'welt', 'https://b.example/rss': 'usa' }, 'sortiert, leer = keine');
  assert.throws(() => cleanFeedRegions(['usa']), /Zuordnung/);
  assert.throws(() => cleanFeedRegions({ 'https://a.example/rss': 'mond' }), /unbekannte Region/);
  assert.throws(() => cleanFeedRegions({ 'ftp://a.example/rss': 'usa' }, { isUrl: (u) => /^https?:/.test(u) }), /http/);
  assert.throws(() => cleanFeedRegions(Object.fromEntries([0, 1, 2].map((i) => [`https://x${i}.example/`, 'welt'])), { maxItems: 2 }), /höchstens 2/);
});

test('Quelle: Einstellung news.feedRegions wird geprüft und gespeichert', async () => {
  const os = await import('node:os'), fs = await import('node:fs'), path = await import('node:path');
  process.env.NODE_ENV = 'test';
  process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-region-'));
  const { settings, updateSettings, publicSettings } = await import('./settings.js');
  assert.deepEqual(settings.news.feedRegions, {});
  const own = 'https://example.org/feed.xml';
  updateSettings({ news: { feedRegions: { [own]: 'welt' } } });
  assert.deepEqual(settings.news.feedRegions, { [own]: 'welt' });
  assert.throws(() => updateSettings({ news: { feedRegions: { [own]: 'mars' } } }), /unbekannte Region/);
  assert.throws(() => updateSettings({ news: { feedRegions: { 'javascript:alert(1)': 'welt' } } }), /http/);
  assert.deepEqual(settings.news.feedRegions, { [own]: 'welt' }, 'ungültige Änderung lässt den Wert stehen');
  const p = publicSettings();
  assert.equal(p.schema.news.feedRegions.type, 'map');
  assert.deepEqual(Object.keys(p.feeds.regions).sort(), Object.keys(REGION_TRANSFER).sort());
  assert.ok(p.feeds.catalog.every((f) => 'region' in f));
  updateSettings({ news: { feedRegions: {} } });
  assert.deepEqual(settings.news.feedRegions, {});
});
