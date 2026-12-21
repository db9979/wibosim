// Börsencoach ohne Sprachmodell (Gebiet C): Themenerkennung freier Fragen, Varianz und Satzanfänge der Zwecke
// coachFrage.<thema> und coachTipp.<art>, Beispiel-Daten mit wechselnden Zahlen, keine Empfehlungen oder Prognosen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGISTRY, OffText } from './index.js';
import { checkPurpose, ZIEL } from '../../scripts/offtext-check.mjs';
import { coachThemen, regelFrage, faltung } from './corpus/c-spieler/coachthemen.js';
import { COACH_PRUEFFRAGEN, COACH_OHNE_THEMA } from './corpus/c-spieler/coach-fragen.js';
import { FRAGE_THEMEN } from './corpus/c-spieler/coachfrage.js';
import { TIPP_ARTEN } from './corpus/c-spieler/coachtipp.js';
import { FORBID } from './corpus/c-spieler/forbid.js';

const T0 = Date.UTC(2026, 2, 2, 7);
const FRAGE = [...REGISTRY.keys()].filter((id) => id.startsWith('coachFrage.'));
const TIPP = [...REGISTRY.keys()].filter((id) => id.startsWith('coachTipp.'));

test('Coach: mindestens 20 Themen für freie Fragen, alle Hinweisarten mit eigenem Zweck', () => {
  assert.ok(FRAGE_THEMEN.length >= 20, `nur ${FRAGE_THEMEN.length} Themen`);
  assert.ok(FRAGE.includes('coachFrage.allgemein'));
  for (const t of FRAGE_THEMEN) assert.ok(FRAGE.includes(`coachFrage.${t}`), t);
  for (const a of ['start', 'stopp', 'klumpen', 'branche', 'wenige', 'hebel', 'short', 'gebuehren', 'absicherung', 'verlust', 'trefferquote', 'gut', 'bargeld', 'kaufkraft', 'ok']) {
    assert.ok(TIPP_ARTEN.includes(a), a);
  }
});

test('Coach: Themenerkennung über umgangssprachliche Fragen mit Tippfehlern (≥ 60 Fragen, ≥ 90 % Treffer)', () => {
  assert.ok(COACH_PRUEFFRAGEN.length >= 60);
  const miss = [];
  for (const [q, t] of COACH_PRUEFFRAGEN) if (coachThemen(q)[0] !== t) miss.push(`${q} → ${coachThemen(q).join(',') || '–'} (erwartet ${t})`);
  const quote = 1 - miss.length / COACH_PRUEFFRAGEN.length;
  assert.ok(quote >= 0.9, `Trefferquote ${(quote * 100).toFixed(0)} %: ${miss.join('; ')}`);
  for (const q of COACH_OHNE_THEMA) assert.deepEqual(coachThemen(q), [], q);
});

test('Coach: Umlaute, Schreibweisen, mehrere Themen und Regelfragen', () => {
  assert.equal(faltung('Gebühren größer?'), 'gebuehren groesser?');
  assert.deepEqual(coachThemen('Gebühren'), coachThemen('gebuehren'));
  assert.deepEqual(coachThemen('gebuhren'), ['gebuehren']);
  assert.deepEqual(coachThemen('Wie läuft mein Battle und wo stehe ich in der Rangliste?'), ['battle', 'rangliste']);
  assert.ok(coachThemen('Was kosten Dividenden an Steuern, und wie hoch sind die Gebühren?').length <= 2, 'höchstens zwei Themen');
  assert.deepEqual(coachThemen('Warum ist meine Aktie heute gefallen?'), ['kurs'], 'Kursfrage schlägt „Verlust“/„Order“');
  assert.deepEqual(coachThemen('steuern und freibetrag'), ['steuer'], '„teuer“ in „Steuern“ ist kein Gebührenthema');
  assert.equal(regelFrage('Was ist ein ETF?'), true);
  assert.equal(regelFrage('Wie funktioniert eine Anleihe'), true);
  assert.equal(regelFrage('Was ist mit meinem ETF los?'), false);
  assert.equal(regelFrage('Wie hoch sind meine Gebühren?'), false);
});

test('Coach: Varianz und Satzanfänge je Zweck (500 Beispiele: ≥ 90 % verschiedene Sätze, Anfang ≤ 30 %)', () => {
  for (const id of [...FRAGE, ...TIPP]) {
    const r = checkPurpose(id, 500, { ot: new OffText(), t0: T0 });
    assert.ok(r.distinct >= ZIEL.distinct, `${id}: nur ${(r.distinct * 100).toFixed(1)} % verschiedene Sätze`);
    assert.equal(r.inFolge, 0, `${id}: Satz in zwei Texten hintereinander`);
    assert.equal(r.ausfall, 0, `${id}: Ausfall ${r.ausfall}`);
    assert.equal(r.pruefung, 0, `${id}: Prüfung ${JSON.stringify(r.issueEx)}`);
    assert.ok(r.anfang <= ZIEL.anfang, `${id}: Satzanfang wiederholt sich in ${(r.anfang * 100).toFixed(0)} % der Texte`);
  }
});

test('Coach: Beispiel-Daten wechseln (Zahlen und Namen je Beispiel verschieden)', () => {
  for (const id of [...FRAGE, ...TIPP]) {
    const { def } = REGISTRY.get(id);
    const seen = new Set(Array.from({ length: 20 }, (_, i) => JSON.stringify(def.beispiel(i))));
    assert.ok(seen.size >= 15, `${id}: nur ${seen.size} verschiedene Beispiele`);
  }
});

test('Coach: keine Kauf- oder Verkaufsempfehlung, keine Kursprognose', () => {
  const ot = new OffText();
  for (const id of [...FRAGE, ...TIPP]) {
    const { def } = REGISTRY.get(id);
    for (let i = 0; i < 150; i++) {
      const r = ot.render(id, def.beispiel(i), { day: i, now: T0, memo: false });
      assert.ok(r?.text, `${id} #${i}`);
      for (const t of [r.text, r.title, r.kurz].filter(Boolean)) for (const re of FORBID) assert.ok(!re.test(t), `${id} #${i}: ${t.match(re)?.[0]} in „${t}“`);
    }
  }
});

test('Coach-Hinweise: gleiche Daten und gleicher Startwert ergeben denselben Text (kein Flackern)', () => {
  const ot = new OffText();
  for (const id of TIPP) {
    const d = REGISTRY.get(id).def.beispiel(7);
    const a = ot.render(id, d, { seed: 'p1|12|x', memo: false });
    const b = ot.render(id, d, { seed: 'p1|12|x', memo: false });
    assert.deepEqual(a, b, id);
    const c = Array.from({ length: 8 }, (_, i) => ot.render(id, d, { seed: `p1|${13 + i}|x`, memo: false }).text);
    assert.ok(new Set(c).size >= 4, `${id}: an anderen Tagen kaum andere Fassungen`);
  }
});
