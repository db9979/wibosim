// Gebiet A (Presse & Firmen-Nachrichten): alle Zwecke liefern gültige Texte; Varianz-Zielwerte mit fester Beispielmenge;
// Pflichten einzelner Zwecke; Nachrichtenbewertung ohne Sprachmodell gegen den handgeschriebenen Prüfsatz
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { strukturOk, strukturZiel, strukturText } from './struktur.js';
import { analyze, einordnung } from '../newsanalysis.js';
import { scoreHeadline } from '../npcrss.js';
import { pruefe, MELDUNGEN, FIRMEN, KONTROLLE, KONTROLLE_FIRMEN } from './corpus/a-presse/schlagzeilen.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const A = [...REGISTRY].filter(([, r]) => r.area.gebiet === 'A').map(([id]) => id);

const PFLICHT = ['pressNews', 'pressPaper.aufmacher', 'pressPaper.aufmacherFirma', 'pressPaper.markt', 'pressPaper.kommentar', 'pressPaper.wochenkommentar',
  'pressPaper.woche', 'pressPaper.sonntag', 'pressPaper.feiertag', 'pressPaper.morgen', 'pressPaper.ruhig', 'firmPress.pm', 'firmPress.adhoc', 'analystReact',
  'npcShort.studie', 'npcRss.warnung', 'npcCall.eroeffnung', 'npcCall.frage', 'npcCall.antwort', 'npcReview', 'firmWeek.geschichte', 'firmWeek.aufmacher',
  'firmWeek.kommentar', 'story.gruendung', 'newsAnalyse.einordnung'];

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
