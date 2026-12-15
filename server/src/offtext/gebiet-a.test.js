// Gebiet A (Presse & Firmen-Nachrichten): alle Zwecke liefern gültige Texte; Varianz-Zielwerte mit fester Beispielmenge;
// Pflichten einzelner Zwecke; Nachrichtenbewertung ohne Sprachmodell gegen den handgeschriebenen Prüfsatz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { strukturOk, strukturZiel, strukturText } from './struktur.js';
import { analyze, einordnung } from '../newsanalysis.js';
import { scoreHeadline, offlineVerdict, checkLlmVerdict } from '../npcrss.js';
import { SECTORS } from '../world.js';
import { pruefe, MELDUNGEN, FIRMEN, KONTROLLE, KONTROLLE_FIRMEN } from './corpus/a-presse/schlagzeilen.js';
import { lesefehler, wortfolgeDoppelt, strichDoppelt } from './check.js';
import { FILTERS, feinschliff } from './de.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const A = [...REGISTRY].filter(([, r]) => r.area.gebiet === 'A').map(([id]) => id);

const PFLICHT = ['pressNews', 'pressPaper.aufmacher', 'pressPaper.aufmacherFirma', 'pressPaper.markt', 'pressPaper.kommentar', 'pressPaper.wochenkommentar',
  'pressPaper.woche', 'pressPaper.sonntag', 'pressPaper.feiertag', 'pressPaper.morgen', 'pressPaper.ruhig', 'firmPress.pm', 'firmPress.adhoc', 'analystReact',
  'npcShort.studie', 'npcRss.warnung', 'npcCall.eroeffnung', 'npcCall.frage', 'npcCall.antwort', 'npcReview', 'firmWeek.geschichte', 'firmWeek.aufmacher',
  'firmWeek.kommentar', 'story.gruendung', 'newsAnalyse.einordnung', 'pressPaper.politik', 'pressPaper.parkett', 'pressPaper.turniere', 'npcRssCheck.gegenprobe'];

test('Gebiet A: alle Zwecke registriert und mit Beispiel-Daten', () => {
  for (const id of PFLICHT) assert.ok(A.includes(id), `${id} fehlt`);
  for (const id of A) assert.equal(typeof REGISTRY.get(id).def.beispiel, 'function', id);
});

test('Gebiet A: jeder Zweck liefert gültige Texte (feste Startwerte, keine offenen Platzhalter, keine Prüfungsfehler)', () => {
  const ot = new OffText();
  for (const id of A) {
    const r = checkPurpose(id, 40, { ot, t0: T0, show: 40 });
    assert.equal(r.ausfall, 0, `${id}: Ausfall`);
    assert.equal(r.pruefung, 0, `${id}: Prüfung ${JSON.stringify(r.issueEx)}`);
    assert.equal(r.inFolge, 0, `${id}: Satz in zwei Texten hintereinander`);
    for (const s of r.samples) {
      assert.ok(!/[{}<>[\]]|undefined|NaN|null/.test(s.text), `${id}: ${s.text}`);
      assert.ok(!/^\d/.test(s.text), `${id}: beginnt mit einer Zahl: ${s.text}`);
    }
  }
});

test('Gebiet A: Varianz- und Satzbau-Zielwerte (300 Beispiele je Zweck)', () => {
  for (const id of A) {
    const r = checkPurpose(id, 300, { ot: new OffText(), t0: T0 });
    assert.ok(r.distinct >= ZIEL.distinct, `${id}: nur ${(r.distinct * 100).toFixed(1)} % verschiedene Sätze`);
    assert.equal(r.inFolge, 0, id);
    assert.ok(strukturOk(r.struktur, strukturZiel(id)), `${id}: Satzbau – ${strukturText(r.struktur)}`);
  }
});

test('Gebiet A: besondere Pflichten einzelner Zwecke', () => {
  const ot = new OffText();
  const bsp = (id, i) => REGISTRY.get(id).def.beispiel(i);
  for (let i = 0; i < 12; i++) {
    const pm = ot.render('firmPress.pm', bsp('firmPress.pm', i), { day: i, now: T0 });
    assert.equal(pm.text.split(/\n\s*\n/).length, 4, `Pressemitteilung mit vier Absätzen: ${pm.text}`);
    const d = bsp('analystReact', i);
    const ar = ot.render('analystReact', d, { day: i, now: T0 });
    assert.ok(ar.text.includes(d.house) && ar.text.includes(`„${d.rating}“`), ar.text);
    assert.match(ar.text, /Kursziel/);
    const an = ot.render('npcCall.antwort', bsp('npcCall.antwort', i), { day: i, now: T0 });
    assert.ok(!/Aktienkurs|Kursziel|Kursentwicklung/.test(an.text), `Vorstand spricht nicht über den Kurs: ${an.text}`);
    const rv = bsp('npcReview', i);
    const zr = ot.render('npcReview', rv, { day: i, now: T0 });
    assert.ok(zr.text.includes(`Note ${rv.grade}`) && zr.text.includes(rv.gradeLabel), zr.text);
  }
  const g = ot.render('story.gruendung', bsp('story.gruendung', 1), { day: 1, now: T0 });
  assert.ok(g.text.length > 200);
  // Einordnung: ein Satz, keine Ziffern, höchstens 120 Zeichen
  for (let i = 0; i < 30; i++) {
    const e = ot.render('newsAnalyse.einordnung', bsp('newsAnalyse.einordnung', i), { day: i, now: T0 });
    assert.ok(e.text.length <= 120 && !/\d/.test(e.text) && /\.$/.test(e.text), e.text);
  }
});

test('Zeitungsrubriken offline: Politik, Vom Parkett, Turniere – Fakten aus den Daten, Abwechslung', () => {
  const ot = new OffText();
  const pol = { woche: false, meldungen: [], gesamt: 200,
    beschluesse: [{ titel: 'Gesetz zur Stärkung der Häfen', angenommen: true, ja: 61, inKraft: 14 }, { titel: 'Reform der Netzentgelte', angenommen: false, ja: 44, grund: 'abgelehnt im Parlament' }],
    laufend: [{ titel: 'Pflegereform', stufe: 'Ausschussberatung' }], regierungschef: 'Mara Lindqvist', minister: [{ name: 'Jonas', amt: 'Finanzministerium' }],
    koalition: [{ name: 'Wiborische Volkspartei', short: 'WVP', sitze: 72 }, { name: 'Sozialunion Wiborien', short: 'SUW', sitze: 41 }], opposition: { name: 'Grüne Allianz', short: 'GA', sitze: 38 } };
  const park = { woche: false, sieger: [{ name: 'Aurelia', rivale: false, pct: 4.21 }, { name: 'Rita', rivale: true, pct: 2.79 }], spitze: { name: 'Bruno', rivale: false, pct: 18.4, neu: true }, clan: { name: 'Die Eulen', pct: 3.1 } };
  const tur = { sieger: [{ turnier: 'Herbstpokal', modus: 'Ohne Hebel', name: 'Greta', zweiter: 'Ole' }], angekuendigt: { turnier: 'Nebenwerte-Pokal', modus: 'Nur Nebenwerte', belegt: 3, plaetze: 8 } };
  const seen = { politik: new Set(), parkett: new Set(), turniere: new Set() };
  for (let i = 0; i < 12; i++) {
    const c = { key: `r${i}`, day: i, now: T0 + i * 3_600_000 };
    const p = ot.render('pressPaper.politik', pol, c).text;
    assert.match(p, /„Gesetz zur Stärkung der Häfen“/); assert.match(p, /Netzentgelte/);
    assert.ok((p.match(/\d+(?:,\d+)?/g) ?? []).every((n) => ['61', '44', '14', '72', '41', '113', '38', '200'].includes(n)), `fremde Zahl: ${p}`);
    const k = ot.render('pressPaper.parkett', park, c).text;
    assert.match(k, /Aurelia/); assert.match(k, /Bruno/); assert.match(k, /4,21/);
    const t = ot.render('pressPaper.turniere', tur, c).text;
    assert.match(t, /Greta/); assert.match(t, /Herbstpokal/); assert.match(t, /3 von 8/);
    for (const x of [p, k, t]) assert.ok(!/[{}<>[\]]|undefined|NaN|null/.test(x), x);
    seen.politik.add(p.split('.')[0]); seen.parkett.add(k.split('.')[0]); seen.turniere.add(t.split('.')[0]);
  }
  for (const [r, set] of Object.entries(seen)) assert.ok(set.size >= 8, `${r}: nur ${set.size} verschiedene erste Sätze`);
});

test('Firmenmeldungen: Gegenprobe ohne Sprachmodell – Antwortform wie das Modell, Begründung nennt Art und Folge', () => {
  const sicher = 'Autobauer ruft 200.000 Fahrzeuge wegen Bremsproblemen zurück';
  const c = scoreHeadline(sicher);
  assert.equal(c.band, 'sicher');
  const v = offlineVerdict(sicher, c);
  assert.deepEqual(checkLlmVerdict({ firmEvent: v.firmEvent, kind: v.kind, sign: v.sign, confidence: v.confidence, sector: v.sector }, Object.keys(SECTORS)),
    { firmEvent: true, kind: 'recall', sign: -1, confidence: c.score, sector: v.sector });
  assert.equal(v.by, 'offline');
  assert.match(v.why, /Rückruf/);
  assert.match(v.why, /reicht|genügt|zählt|darf|Regelwert/);
  assert.ok(v.why.includes(`${Math.round(c.score * 100)} %`), v.why);
  const unsicher = ['Insider: Konzern erwägt Übernahme eines Konkurrenten', 'Könnte der Chipkonzern bald einen Großauftrag bekommen?'].map((t) => [t, scoreHeadline(t)]).find(([, x]) => x.band === 'unsicher');
  assert.ok(unsicher, 'unsicherer Testfall');
  const u = offlineVerdict(unsicher[0], unsicher[1]);
  assert.equal(u.firmEvent, false);
  assert.equal(u.kind, null);
  assert.match(u.why, /Modell|zweite[nr]? Stufe|Regeln/);
  assert.match(u.why, /keine Meldung|nicht|Verdacht|unsicher/);
  assert.equal(offlineVerdict('Wetter am Wochenende: Sonne im Süden'), null, 'ohne Regeltreffer keine Gegenprobe');
  const ot = new OffText();
  const ws = new Set();
  for (let i = 0; i < 10; i++) ws.add(ot.render('npcRssCheck.gegenprobe', { kind: 'recall', art: 'Rückruf', band: 'sicher', pct: 80, plus: true, minus: [], richtung: 'schlecht', branche: 'Automobil', folge: 'zaehlt' }, { key: `g${i}` }).text);
  assert.ok(ws.size >= 8, `nur ${ws.size} verschiedene Begründungen`);
});

test('Nachrichtenbewertung: Einordnung als erster Grund, nur bei relevanten Meldungen, fest je Schlagzeile', () => {
  const a = analyze('Ölpreis steigt nach Förderkürzung der Exportländer');
  assert.match(a.reasons[0], /Öl/);
  assert.ok(!/\d/.test(a.reasons[0]));
  assert.equal(analyze('Ölpreis steigt nach Förderkürzung der Exportländer').reasons[0], a.reasons[0]);
  assert.match(analyze('Notenbank senkt Leitzins überraschend').reasons[0], /Zins|Kredit/);
  assert.match(analyze('Chinas Wirtschaft wächst langsamer').reasons[0], /Wiborien|hierzulande/);   // Auslandsthema, abgeschwächt
  assert.deepEqual(analyze('Stadtfest lockt Tausende Besucher an').reasons, []);
  assert.equal(typeof einordnung({ sentiment: 0.3, topics: {}, sectors: ['auto'], home: 1 }, 'x'), 'string');
});

test('Nachrichtenbewertung ohne Sprachmodell: Übereinstimmung mit dem handgeschriebenen Prüfsatz', () => {
  assert.ok(MELDUNGEN.length + FIRMEN.length >= 150, 'mindestens 150 Schlagzeilen');
  const r = pruefe({ analyze, score: scoreHeadline });
  // Stand bei Einführung des Prüfsatzes (vor den Regeländerungen): Meldungen 79,1 %, Firmen 87,0 %, gesamt 81,2 %
  assert.ok(r.meldungen.quote >= 0.97, `Meldungen ${r.meldungen.quote}: ${r.fehler.join(' | ')}`);
  assert.ok(r.firmen.quote >= 0.95, `Firmen ${r.firmen.quote}: ${r.fehler.join(' | ')}`);
  for (const [k, q] of Object.entries(r.meldungen.felder)) assert.ok(q >= 0.95, `${k} ${q}`);
  // Kontrollsatz (nicht zum Abstimmen benutzt): vorher 74,3 %, nachher 80 %
  const k = pruefe({ analyze, score: scoreHeadline, meldungen: KONTROLLE, firmen: KONTROLLE_FIRMEN });
  assert.ok(k.gesamt >= 0.75, `Kontrolle ${k.gesamt}: ${k.fehler.join(' | ')}`);
});

// ---------------------------------------------------------------- Lektorat: Lesefehler (check.js lesefehler)
test('Gebiet A: keine Lesefehler (Schrägstrich-Formen, Bindestrich-Minus, Eins mit Mehrzahl, doppelte Wortfolgen, zwei Gedankenstriche)', () => {
  const ot = new OffText();
  for (const id of A) {
    const r = checkPurpose(id, 40, { ot, t0: T0, show: 40 });
    for (const s of r.samples) {
      assert.equal(lesefehler(s.text), null, `${id}: ${s.text}`);
      if (s.title) assert.equal(lesefehler(s.title), null, `${id} (Titel): ${s.title}`);
    }
  }
});

test('Lesefehler-Prüfung: Treffer und Nicht-Treffer', () => {
  for (const t of ['Regierungschef/in ist Anna Berg.', 'Der Gewinn lag bei -0,20 € je Aktie.', 'Offen sind 1 Warnungen.', 'Es gibt 1 Fehlschlägen.',
    'Davon sind 1 Spieler gerade online.', 'Im Browser traten 0 Fehlerarten auf.', 'Das Geschäft mit 3 Vereine wuchs.', 'Sie wechselt zu der Kiesel AG.',
    'Der Gewinn betrug bei 3 Mio. €.', 'Der Umbau kostet viel Geld und schlägt zu Buche.', 'Der Gewinn lag bei drei Millionen aus.', 'Sonderposten machten −0 Mio. € aus.',
    'Der Index stieg auf 6.500 Punkte – getragen von Banken – und das Parkett jubelt – wie immer.',
    'Wir legen mit den nächsten Zahlen Rechenschaft ab. Sie sagt: Wir legen mit den nächsten Zahlen Rechenschaft ab.']) assert.ok(lesefehler(t), t);
  for (const t of ['An der Spitze der Regierung steht Anna Berg.', 'Der Verlust lag bei 0,20 € je Aktie.', 'Offen ist eine Warnung.', 'Ein Spieler ist gerade online.',
    'Das Geschäft mit Vereinen wuchs.', 'Sie wechselt zur Kiesel AG.', 'Der Gewinn betrug 3 Mio. €.', 'Der Umbau schlägt mit 2 Mio. € zu Buche.',
    'Der Rat berät über Exportregeln und – auf Wunsch von Malin13 – über die Arbeit der Ämter.', 'Der Index stieg – getragen von Banken.']) assert.equal(lesefehler(t), null, t);
  assert.equal(wortfolgeDoppelt('eins zwei drei vier fünf sechs und eins zwei drei vier fünf sechs'), 'eins zwei drei vier fünf sechs');
  assert.ok(strichDoppelt('A – b – c.'));
  assert.equal(strichDoppelt('A – b. C – d.'), null);
});

test('Grammatik-Helfer: stueck, datpl, ordnom, Initialen im Feinschliff', () => {
  assert.equal(FILTERS.stueck(1, 'Warnung', 'Warnungen', 'eine'), 'eine Warnung');
  assert.equal(FILTERS.stueck(3, 'Warnung', 'Warnungen', 'eine'), '3 Warnungen');
  assert.equal(FILTERS.stueck(1, 'Wechsel', 'Wechseln', 'einem'), 'einem Wechsel');
  assert.equal(FILTERS.stueck(1, 'weiterer Punkt', 'weitere Punkte'), 'ein weiterer Punkt');
  assert.equal(FILTERS.datpl('Vereine'), 'Vereinen');
  assert.equal(FILTERS.datpl('Haushalte auf dem Land'), 'Haushalten auf dem Land');
  assert.equal(FILTERS.datpl('junge Familien'), 'jungen Familien');
  assert.equal(FILTERS.ordnom(3), 'dritte');
  assert.equal(FILTERS.ordnom(6), 'sechste');
  assert.equal(feinschliff('Das sagt Anna G. erläuterte das.'), 'Das sagt Anna G. erläuterte das.');
  assert.equal(feinschliff('gut. weiter so.'), 'Gut. Weiter so.');
});
