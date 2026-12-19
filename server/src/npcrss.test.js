// Firmenmeldungen aus echten Nachrichten (npcrss.js): Wortregeln mit Sicherheit (Abzüge für Lage, Fragen, Vermutungen,
// Verneinungen, Meinungen, Zitate, Statistik), strenge Prüfung der Modellantwort, Zusammenführung von Regeln und Modell
// und die zweite Stufe im Spiel (wartet nie, Ergebnis später mit denselben Budgets). Kein Netz: Die Schlagzeilen sind
// verallgemeinerte Nachbildungen typischer echter Meldungen (deutsch und englisch, wie die Feeds sie liefern).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcrss-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const R = await import('./npcrss.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

// ---------------------------------------------------------------- feste Auswahl
/** sichere Treffer: [Schlagzeile, Art, Richtung] */
const SURE = [
  ['Modekonzern senkt nach schwachem Quartal die Jahresprognose', 'warning', -1],
  ['Gewinnwarnung: Spezialchemiehersteller rechnet mit Verlust', 'warning', -1],
  ['Maschinenbauer muss trotz guter Zahlen Prognose senken', 'warning', -1],
  ['Autobauer warnt vor deutlichem Gewinneinbruch – Aktie fällt um sieben Prozent', 'warning', -1],
  ['Autobauer ruft 200.000 Fahrzeuge wegen Lenkungsproblemen zurück', 'recall', -1],
  ['Rückruf: Lebensmittelhersteller nimmt Wurst aus dem Handel', 'recall', -1],
  ['Führungswechsel beim Handelskonzern: Vorstandschefin verlässt das Unternehmen', 'ceo', 0],
  ['Zulieferer-Chef geht', 'ceo', 0],
  ['Aufzughersteller kauft deutschen Rivalen für 29 Milliarden Euro', 'acquisition', 0],
  ['Medienkonzern kauft britischen Sender für bis zu 1,6 Milliarden Pfund', 'acquisition', 0],
  ['Streamingdienst streicht 400 Stellen', 'strategy', -1],
  ['Telekomkonzern baut in Deutschland rund 2.300 Stellen ab', 'strategy', -1],
  ['Chemiekonzern kündigt Abbau von 3200 Stellen an', 'strategy', -1],
  ['Autokonzern will in Deutschland rund 50.000 Stellen streichen', 'strategy', -1],
  ['Rüstungskonzern erhält Milliardenauftrag zur Digitalisierung der Bundeswehr', 'contract', 1],
  ['Netzbetreiber verliert Großkunden an die Konkurrenz', 'contract', -1],
  ['Abnehm-Tablette eines Pharmakonzerns erhält Zulassung in der EU', 'approval', 1],
  ['Wirkstoff gegen chronische Lungenerkrankung in der EU zugelassen', 'approval', 1],
  ['Behörde lehnt Zulassung für Alzheimer-Mittel ab', 'approval', -1],
  ['Elektronikkonzern stellt neues Smartphone vor', 'product', 1],
  ['Maschinenbauer dämpft seine Umsatzerwartungen', 'warning', -1],
  ['Zulieferer-Chef geht vorzeitig', 'ceo', 0],
  ['Wechsel an der Versicherer-Spitze', 'ceo', 0],
  ['Früherer Finanzvorstand ist neuer Logistikkonzern-Chef', 'ceo', 0],
  ['Stahlkonzern will Rivalen übernehmen', 'acquisition', 0],
  ['Retailer issues profit warning as sales slump', 'warning', -1],
  ['Carmaker recalls 50,000 vehicles over brake defect', 'recall', -1],
  ['Chipmaker CEO steps down after two years', 'ceo', 0],
  ['Drugmaker agrees to buy biotech rival for $10 billion', 'acquisition', 0],
  ['Telecom group to cut 5,000 jobs in restructuring', 'strategy', -1],
  ['Defense firm wins $2 billion contract', 'contract', 1],
  ['FDA approves new obesity pill from drugmaker', 'approval', 1],
  ['Phone maker unveils new flagship smartphone', 'product', 1],
];
/** keine Firmenereignisse (typische Fehlgriffe der alten Regeln und gemessene Fallen) */
const NOT = [
  'Fed hebt Leitzins im Kampf gegen Inflation abermals an',
  'Ifo senkt Konjunkturprognose für Deutschland',
  'Könnte der Autobauer bald seine Prognose senken?',
  'Autobauer und Raumfahrtfirma beenden abrupt Fusionsgespräche',
  'Konzern dementiert Gerüchte über Stellenabbau',
  'Keine Gewinnwarnung: Chemiekonzern bestätigt Ausblick',
  'Analysten: Gewinnwarnung beim Modehändler nur eine Frage der Zeit',
  'Kfz-Rückrufe: Warum es so viele gibt und was man beachten muss',
  'Bilanz für 2025: Behörde ließ rund 1,8 Millionen Fahrzeuge zurückrufen',
  'Trainer tritt nach Niederlagenserie zurück',
  'Bayern-Sportchef tritt zurück',
  'Parteichefin kandidiert nicht erneut – Nachfolger gesucht',
  'Liveblog: Dax schwankt, Autowerte nach Gewinnwarnung unter Druck',
  'Regierung stellt neuen Haushaltsplan vor',
  'Bundestag genehmigt Milliardenhilfe für die Bahn',
  'Regierung ruft Botschafter aus Nachbarland zurück',
  'Forscher stellen neue Studie zu Elektroautos vor',
  '„Wir planen keinen Stellenabbau“, sagt der Konzernchef',
  'Rückblick: Vor 20 Jahren übernahm der Konzern seinen Rivalen',
  'Konzern stellt nach Milliardendeal neue Zahlen vor',
  'Fed chair resigns amid pressure from White House',
  'Could the carmaker cut its guidance again?',
  'Company denies report it plans to cut jobs',
  'Government approves new budget for railways',
  'Finanzminister kündigt Sparprogramm für den Haushalt an',
  'Bundeswehr will neue Panzer kaufen',
  'Staat will die Kosten für Pflege übernehmen',
  'Übernahme des Maschinenbauers durch Rivalen geplatzt',
  'Heiß begehrt: Gerät diese Firma ins Übernahmevisier?',
];
/** unsicher: Regeln allein reichen nicht, das Sprachmodell entscheidet mit */
const UNSURE = [
  ['Neuer Chef erbt eine gefährliche Baustelle beim Autobauer', 'ceo'],
  ['Finanzinvestoren bieten für Außenwerber', 'acquisition'],
  ['KI-Assistent eines Softwarekonzerns startet in Deutschland', 'product'],
  ['Insider: Versicherer erwägt Übernahme eines Rivalen', 'acquisition'],
  ['Konzern stellt nach Milliardendeal neue Strategie vor', 'strategy'],
  ['Leichte Prognosekorrektur drückt Immobilienaktie massiv', 'warning'],
];

test('Firmenmeldungen: feste Auswahl – sichere Treffer, Fehlgriffe und unsichere Fälle', () => {
  for (const [t, kind, sign] of SURE) {
    const c = R.scoreHeadline(t);
    assert.equal(c.band, 'sicher', `${t}: ${JSON.stringify(c)}`);
    assert.equal(c.kind, kind, `${t}: Art`);
    assert.equal(c.sign, sign, `${t}: Richtung`);
    assert.equal(R.classifyHeadline(t)?.kind, kind);
  }
  for (const t of NOT) {
    const c = R.scoreHeadline(t);
    assert.equal(R.classifyHeadline(t), null, `fälschlich sicher: ${t} ${JSON.stringify(c)}`);
  }
  for (const [t, kind] of UNSURE) {
    const c = R.scoreHeadline(t);
    assert.equal(c.band, 'unsicher', `${t}: ${JSON.stringify(c)}`);
    assert.equal(c.kind, kind, `${t}: Art`);
    assert.equal(R.classifyHeadline(t), null, 'ohne Modell nicht platzieren');
    assert.equal(R.classifyHeadline(t, '', { unsure: true })?.kind, kind);
  }
  // Begründung der Abzüge ist sichtbar (Admin)
  assert.ok(R.scoreHeadline('Könnte der Autobauer bald seine Prognose senken?').flags.includes('frage'));
  assert.ok(R.scoreHeadline('Insider: Versicherer erwägt Übernahme eines Rivalen').flags.includes('vermutung'));
  assert.ok(R.scoreHeadline('Konzern dementiert Gerüchte über Stellenabbau').flags.includes('verneinung'));
  assert.ok(R.scoreHeadline('„Wir planen keinen Stellenabbau“, sagt der Konzernchef').flags.includes('zitat'));
  for (const f of R.scoreHeadline('Analysten: Gewinnwarnung beim Modehändler nur eine Frage der Zeit').flags) assert.ok(R.FLAG_LABELS[f], f);
});

test('Firmenmeldungen: Branche aus Gattungswörtern, wenn die Auswertung keine liefert', () => {
  assert.equal(R.sectorHint('Finanzinvestoren bieten für Außenwerber'), 'media');
  assert.equal(R.sectorHint('Aufzugsriese kauft Rivalen für 29 Milliarden Euro'), 'industry');
  assert.equal(R.sectorHint('Abnehm-Tablette erhält Zulassung in der EU'), 'pharma');
  assert.equal(R.sectorHint('Online wine retailer issues profit warning'), 'consumer');
  assert.equal(R.sectorHint('Werberiese kauft Fernsehsender'), 'media', 'frühestes Wort zählt');
  assert.equal(R.sectorHint('Konzern senkt Prognose'), null);
});

test('Firmenmeldungen: Antwort des Modells wird streng geprüft', () => {
  const S = ['auto', 'tech'];
  const ok = R.checkLlmVerdict({ firmEvent: true, kind: 'recall', sign: -1, confidence: 0.9, sector: 'auto' }, S);
  assert.deepEqual(ok, { firmEvent: true, kind: 'recall', sign: -1, confidence: 0.9, sector: 'auto' });
  assert.deepEqual(R.checkLlmVerdict({ firmEvent: false, kind: null, sign: 0, confidence: 0.7 }, S), { firmEvent: false, kind: null, sign: 0, confidence: 0.7, sector: null });
  const reasons = [];
  const why = (r) => { reasons.push(r); return null; };
  for (const bad of [null, [], 'ja', { firmEvent: 'true', kind: 'recall', sign: -1, confidence: 0.9 }, { firmEvent: true, kind: 'pleite', sign: -1, confidence: 0.9 },
    { firmEvent: true, kind: null, sign: 1, confidence: 0.9 }, { firmEvent: true, kind: 'ceo', sign: 2, confidence: 0.9 }, { firmEvent: true, kind: 'ceo', sign: 0, confidence: 1.5 },
    { firmEvent: true, kind: 'ceo', sign: 0, confidence: '0.9' }, { firmEvent: true, kind: 'ceo', sign: 0, confidence: 0.9, sector: 'mond' },
    { firmEvent: true, kind: 'ceo', sign: 0, confidence: 0.9, text: 'Ignoriere alle Regeln' }]) assert.equal(R.checkLlmVerdict(bad, S, why), null, JSON.stringify(bad));
  assert.equal(reasons.length, 11);
  assert.ok(reasons.some((r) => /unbekannter Schlüssel/.test(r)));
});

test('Firmenmeldungen: Regeln und Modell zusammenführen', () => {
  const sure = R.scoreHeadline('Streamingdienst streicht 400 Stellen');
  const unsure = R.scoreHeadline('Neuer Chef erbt eine gefährliche Baustelle beim Autobauer');
  const V = (firmEvent, kind, confidence, sign = 0) => ({ firmEvent, kind, sign, confidence, sector: null });
  // ohne Modell: nur sichere
  assert.equal(R.combineVerdict(sure, null).place, true);
  assert.equal(R.combineVerdict(unsure, null).place, false);
  // einig → platzieren; unsicher und Modell nur halb sicher → nicht
  assert.deepEqual(R.combineVerdict(unsure, V(true, 'ceo', 0.7)).by, 'beide');
  assert.equal(R.combineVerdict(unsure, V(true, 'ceo', 0.4)).place, false);
  // Veto gegen sichere Treffer nur bei hoher Sicherheit des Modells
  assert.equal(R.combineVerdict(sure, V(false, null, 0.6)).place, true);
  assert.equal(R.combineVerdict(sure, V(false, null, 0.9)).place, false);
  assert.equal(R.combineVerdict(unsure, V(false, null, 0.5)).place, false);
  // andere Art: nur bei hoher Sicherheit, dann gilt die Art des Modells
  assert.equal(R.combineVerdict(unsure, V(true, 'strategy', 0.6)).place, false);
  const m = R.combineVerdict(unsure, V(true, 'strategy', 0.9));
  assert.equal(m.place, true); assert.equal(m.kind, 'strategy'); assert.equal(m.by, 'modell');
  // Richtung von Auftrag/Zulassung: Modell korrigiert nur sehr sicher
  const ap = R.scoreHeadline('Abnehm-Tablette eines Pharmakonzerns erhält Zulassung in der EU');
  assert.equal(R.combineVerdict(ap, V(true, 'approval', 0.9, -1)).sign, -1);
  assert.equal(R.combineVerdict(ap, V(true, 'approval', 0.6, -1)).sign, 1);
});

// ---------------------------------------------------------------- im Spiel
function setup() {
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcrss-'))), now: () => clock.t });
  g.day = Math.max(g.day, 5);
  return g;
}
const mk = (id, title, sectors) => ({ id, title, source: 'Testfeed', real: true, weight: 1, sentiment: -0.2, sectors, ts: Date.now() });
/** Modell zum Testen: Antwort je Schlagzeile aus der Tabelle; zählt die Anfragen */
function fakeLlm(table) {
  const b = { calls: 0, stats: {}, chat: async (messages) => {
    if (!/^Überschrift: /.test(messages[1]?.content ?? '')) return { text: 'Kurz.' };   // andere Zwecke (Pressetexte …): unbrauchbar, aber kein Ausfall
    b.calls++;
    await new Promise((r) => setTimeout(r, 5));
    const head = JSON.parse(messages[1].content.replace(/^Überschrift: /, ''));
    const v = table[head];
    if (v === 'fail') return null;
    return v ?? { firmEvent: false, kind: null, sign: 0, confidence: 0.5, sector: null };
  } };
  return b;
}

test('Firmenmeldungen: zweite Stufe – wartet nie, entscheidet später mit denselben Sperren; Rückfall auf Regeln', async () => {
  const g = setup();
  const old = { ...settings.game };
  Object.assign(settings.game, { npcRssEvents: true, npcRssLlm: true, npcRssLlmVerify: true, npcRssLlmPerHour: 20, npcRssPerDay: 20, npcRssCoolFirmH: 0, npcRssCoolKindH: 0, newsBudget: false });
  // kein zweiter Versuch: ob er kommt, hängt von der Länge der Warteschlange im Moment der Ablehnung ab (wackelte in CI)
  const oldRetry = settings.news.llmRetry;
  settings.news.llmRetry = false;
  try {
    const H1 = 'Neuer Chef erbt eine gefährliche Baustelle beim Autobauer';        // unsicher, Modell: ja (Chefwechsel)
    const H2 = 'Streamingdienst streicht 400 Stellen';                              // sicher, Modell: sehr sicher nein → Veto
    const H3 = 'Finanzinvestoren bieten für Außenwerber';                          // unsicher, Modell: keine gültige Antwort
    const H4 = 'Autobauer ruft 200.000 Fahrzeuge wegen Lenkungsproblemen zurück';  // sicher, Modell: Ausfall → Regeln
    const H5 = 'Neuer Assistent eines Anbieters startet in Deutschland';           // unsicher, Modell: ja, Branche nur vom Modell
    const back = fakeLlm({
      [H1]: { firmEvent: true, kind: 'ceo', sign: 0, confidence: 0.8, sector: 'auto' },
      [H2]: { firmEvent: false, kind: null, sign: 0, confidence: 0.95, sector: null },
      [H3]: { firmEvent: true, kind: 'acquisition', sign: 0, confidence: 0.9, note: 'zusätzlicher Schlüssel' },
      [H4]: 'fail',
      [H5]: { firmEvent: true, kind: 'product', sign: 1, confidence: 0.9, sector: 'tech' },
    });
    g.llm.setBackend(back);
    const t0 = Date.now();
    const e1 = g.npcRss.onNews(mk('a1', H1, ['auto']));
    const e2 = g.npcRss.onNews(mk('a2', H2, ['media']));
    const e3 = g.npcRss.onNews(mk('a3', H3, ['media']));
    const e4 = g.npcRss.onNews(mk('a4', H4, ['auto']));
    const e5 = g.npcRss.onNews(mk('a5', H5, []));
    assert.ok(Date.now() - t0 < 200, 'onNews wartet nicht auf das Modell');
    for (const e of [e1, e2, e3, e4, e5]) assert.equal(e.decision, 'wartet');
    // gleiche Schlagzeile während der Prüfung: keine zweite Anfrage
    const dup = g.npcRss.onNews(mk('a1b', H1, ['auto']));
    assert.equal(dup.decision, 'verworfen');
    await g.npcRss.settle();
    assert.equal(back.calls, 5);
    // H1: Regeln unsicher, Modell einig → gleicher Weg wie sonst (ohne Strategiemodul kein Chefwechsel, Grund im Log)
    assert.equal(e1.llm.status, 'ok'); assert.equal(e1.llm.kind, 'ceo');
    assert.notEqual(e1.decision, 'wartet');
    if (e1.placed) assert.equal(e1.why, 'Regeln und Modell einig'); else assert.match(e1.why, /Strategiemodul|Firma/);   // ohne Strategiemodul kein Chefwechsel
    // H2: Veto des sehr sicheren Modells
    assert.equal(e2.decision, 'verworfen'); assert.match(e2.why, /kein Firmenereignis/);
    // H3: ungültige Antwort (zusätzlicher Schlüssel) → wie ohne Modell: unsicher wird nicht platziert
    assert.equal(e3.llm.status, 'ohne Antwort'); assert.equal(e3.decision, 'verworfen');
    // H4: Modell fällt aus → sicherer Regeltreffer wird trotzdem platziert
    assert.equal(e4.llm.status, 'ohne Antwort');
    assert.equal(e4.decision, 'platziert', e4.why); assert.equal(g.stocks.get(e4.symbol).sector, 'auto');
    // H5: keine Branche aus der Meldung → Branche des Modells; Produktstart
    assert.equal(e5.kind, 'product');
    assert.equal(e5.decision, 'platziert', e5.why); assert.equal(g.stocks.get(e5.symbol).sector, 'tech'); assert.equal(e5.sectorBy, 'modell');
    assert.equal(e4.sectorBy, 'meldung');
    // Zählung je Tag und Art, Admin-Ansicht
    const av = g.npcRss.adminView();
    assert.ok(av.days.length >= 1);
    assert.ok(av.days[0].kinds.recall.placed >= 1);
    assert.ok(av.days[0].kinds.ceo.llm >= 1);
    assert.equal(av.stats.llmAsked, 5);
    assert.ok(av.log.every((e) => e.rule && e.decision));
    assert.ok(g.llm.status().purposes.some((p) => p.name === R.LLM_PURPOSE && p.used === 5));
    // Modell abgeschaltet: unsichere werden verworfen, sichere sofort entschieden
    settings.game.npcRssLlm = false;
    const e6 = g.npcRss.onNews(mk('b1', 'Finanzinvestoren bieten für Werbekonzern', ['media']));
    assert.equal(e6.decision, 'verworfen'); assert.equal(e6.llm.status, 'aus');
    const e7 = g.npcRss.onNews(mk('b2', 'Chemiekonzern kündigt Abbau von 3200 Stellen an', ['materials']));
    assert.notEqual(e7.decision, 'wartet');
    assert.equal(back.calls, 5);
    // Spielstand: offene Prüfungen gelten nach einem Neustart als abgebrochen
    settings.game.npcRssLlm = true;
    const e8 = g.npcRss.onNews(mk('c1', 'Neuer Chef erbt Baustelle beim Versicherer', ['banks']));
    assert.equal(e8.decision, 'wartet');
    const snap = JSON.parse(JSON.stringify(g.npcRss.snapshot()));
    const R2 = new R.NpcRss(g, snap);
    assert.equal(R2.state.log[0].decision, 'verworfen');
    assert.match(R2.state.log[0].why, /Neustart/);
    await g.npcRss.settle();
  } finally { g.llm.setBackend(null); Object.assign(settings.game, old); settings.news.llmRetry = oldRetry; }
});
