// Region und Übertragung auf Wiborien (newsanalysis.js toHome): Auslandsmeldungen wirken abgeschwächt, Weltmarktpreise
// und Zölle gegen Europa voll, US-Zinsen über den Dollar. Schlagzeilen selbst formuliert bzw. echten nachempfunden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, validate, detectRegion, normRegion, REGION_TRANSFER } from './newsanalysis.js';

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
    assert.equal(v.regionBy, o.region === 'usa' || o.region === 'USA' ? 'llm' : 'wort');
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
