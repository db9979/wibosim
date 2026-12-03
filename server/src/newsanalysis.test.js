import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { analyze, tokenize, fingerprint, similarity, LlmAnalyzer, validate } from './newsanalysis.js';

test('Nachrichten: ganze Wörter statt Teilwörter', () => {
  const r = analyze('Gast im Restaurant: Unfall auf der A7');
  assert.equal(r.sentiment, 0);
  assert.deepEqual(r.sectors, []);
  assert.equal(r.relevant, false);
  assert.deepEqual(analyze('Fußball: Bayern gewinnt gegen Dortmund').topics, {});
});

test('Nachrichten: Komposita und Bindestriche', () => {
  assert.deepEqual(tokenize('E-Auto-Absatz'), ['eautoabsatz']);
  assert.ok(analyze('Stahlwerke drosseln Produktion').sectors.includes('industry'));
  assert.ok(analyze('USA verhängen Strafzölle auf Autos').topics.tariffs > 0);
});

test('Nachrichten: Themen mit Richtung', () => {
  assert.ok(analyze('Ölpreis steigt kräftig').topics.oil > 0);
  assert.ok(analyze('OPEC erhöht Fördermenge – Ölpreis gibt nach').topics.oil < 0, 'mehr Förderung = billigeres Öl');
  assert.ok(analyze('Ölkartell: Förderkürzung beschlossen').topics.oil > 0);
  assert.ok(analyze('EZB senkt Leitzins').topics.rates < 0);
  assert.ok(analyze('Fed erhöht Zinsen').topics.usd > 0, 'US-Zinsen stärken den Dollar');
  assert.ok(analyze('Euro steigt deutlich zum Dollar').topics.usd < 0);
  assert.equal(analyze('Bund investiert 5 Milliarden Euro in Schienen').topics.usd, undefined, 'Euro als Betrag ist kein Wechselkurs');
  const a = analyze('Arbeitslosigkeit sinkt'), b = analyze('Arbeitslosigkeit steigt deutlich');
  assert.ok(a.topics.labor > 0 && a.sentiment > 0);
  assert.ok(b.topics.labor < 0 && b.sentiment < 0);
});

test('Nachrichten: Verneinung und Verstärker', () => {
  assert.ok(analyze('Keine Rezession in Sicht').sentiment > 0);
  assert.ok(analyze('Rezession droht').sentiment < 0);
  const strong = analyze('Inflation steigt drastisch'), weak = analyze('Inflation steigt leicht');
  assert.ok(strong.topics.inflation > weak.topics.inflation);
});

test('Nachrichten: Krisen – Rüstung und Gold gegen den Markt', () => {
  const r = analyze('Krieg eskaliert: Raketenangriffe auf Hafenstadt, Nato in Alarmbereitschaft');
  assert.ok(r.topics.risk > 0 && r.sentiment < 0);
  assert.ok(r.sectorImpact.defense > 0);
  const p = analyze('Waffenruhe vereinbart');
  assert.ok(p.topics.risk < 0 && p.sentiment > 0);
});

test('Nachrichten: Folgemeldungen erkennen', () => {
  const s = similarity(fingerprint('EZB senkt Leitzins um 0,25 Punkte'), fingerprint('Leitzins: EZB senkt um 0,25 Prozentpunkte'));
  assert.ok(s >= 0.45);
  assert.ok(similarity(fingerprint('EZB senkt Leitzins'), fingerprint('Autobauer drosseln Produktion')) < 0.2);
});

test('Nachrichten: Antwort des Sprachmodells wird streng geprüft', () => {
  assert.equal(validate(null), null);
  assert.equal(validate({ sentiment: 'viel' }), null);
  const v = validate({ relevant: true, sentiment: 3, sectors: ['tech', 'mond', 'banks'], topics: { oil: -5, quatsch: 1 }, strength: 2, reason: '<b>x</b>' });
  assert.equal(v.sentiment, 1);
  assert.deepEqual(v.sectors, ['tech', 'banks']);
  assert.deepEqual(v.topics, { oil: -1 });
  assert.equal(v.strength, 1);
  assert.ok(!v.reasons[0].includes('<'));
  assert.equal(validate({ relevant: false, sentiment: 0.8, topics: { oil: 1 } }).sentiment, 0);
});

test('Nachrichten: Sprachmodell über OpenAI-kompatiblen Endpunkt, Rückfall bei Fehlern', async () => {
  let calls = 0;
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      calls++;
      const j = JSON.parse(body);
      assert.equal(j.model, 'testmodell');
      if (req.headers.authorization !== 'Bearer geheim') { res.writeHead(401); res.end(); return; }
      const content = '<think>hm</think>Hier: {"relevant":true,"sentiment":-0.6,"sectors":["energy"],"topics":{"oil":0.9},"strength":0.8,"reason":"Angebot knapper"}';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content } }] }));
    });
  });
  await new Promise((r) => srv.listen(0, r));
  const url = `http://127.0.0.1:${srv.address().port}/v1`;
  try {
    const ok = new LlmAnalyzer({ url, model: 'testmodell', apiKey: 'geheim' });
    const r = await ok.analyze('Ölkartell kürzt Förderung');
    assert.equal(r.by, 'llm');
    assert.equal(r.topics.oil, 0.9);
    assert.deepEqual(r.sectors, ['energy']);
    const bad = new LlmAnalyzer({ url, model: 'testmodell', apiKey: 'falsch' });
    assert.equal(await bad.analyze('x'), null);
    assert.equal(bad.stats.failed, 1);
    const down = new LlmAnalyzer({ url: 'http://127.0.0.1:1/v1', model: 'testmodell', timeoutMs: 2000 });
    assert.equal(await down.analyze('x'), null);
  } finally { srv.close(); }
  assert.ok(calls >= 2);
});
