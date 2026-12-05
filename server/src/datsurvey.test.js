// Team Daten: Umfrage am Saisonende – einmal je Saison und Spieler, Antworten ohne Kontobezug, Freitext-Filter,
// Auswertung, CSV und Aufbewahrung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Survey, moderate, questions } from './survey.js';

const CFG = {
  timezone: 'Europe/Berlin', datSurvey: true, datSurveyKeepDays: 365,
  datSurveyQ1: 'Spaß?', datSurveyQ1Opts: ['Handel', 'Politik'], datSurveyQ2: 'Genervt?', datSurveyQ2Opts: ['Nichts', 'Zu kompliziert'], datSurveyQ3: 'Note?',
};
function mk(cfg = {}) {
  const clock = { t: Date.UTC(2026, 4, 3, 12) };
  const db = new DatabaseSync(':memory:');
  const meta = {};
  const c = { ...CFG, ...cfg };
  const s = new Survey({ db, cfg: () => c, now: () => clock.t, metaGet: (k) => meta[k], metaPut: (k, v) => { meta[k] = v; } });
  const reviews = new Set(['p:a|4', 'p:b|4', 'p:a|3']);
  const ctx = { current: 5, hasReview: (pid, n) => reviews.has(`${pid}|${n}`) };
  return { s, db, clock, c, ctx, meta };
}
const A = { id: 'p:a', name: 'Annegret' }, B = { id: 'p:b', name: 'Bertram' }, C = { id: 'p:c', name: 'Clemens' };

test('Umfrage nur für die zuletzt beendete Saison, nur wer mitgespielt hat, einmal je Saison', () => {
  const { s, ctx } = mk();
  assert.equal(s.view(A, 4, ctx).open, true);
  assert.equal(s.view(A, 3, ctx).open, false, 'ältere Saison');
  assert.equal(s.view(A, 5, ctx).open, false, 'laufende Saison');
  assert.equal(s.view(C, 4, ctx).reason, 'nicht-dabei');
  assert.equal(s.view({ ...A, rival: true }, 4, ctx).open, false);
  s.answer(A, 4, { fun: 'Handel', rating: 4 }, ctx);
  assert.equal(s.view(A, 4, ctx).reason, 'erledigt');
  assert.throws(() => s.answer(A, 4, { fun: 'Politik' }, ctx), /schon teilgenommen/);
  assert.throws(() => s.answer(B, 4, {}, ctx), /mindestens eine Frage/);
  assert.equal(s.view(B, 4, ctx).open, true, 'leere Antwort zählt nicht als Teilnahme');
  s.answer(B, 4, { annoy: 'Zu kompliziert', annoyText: 'Das Orderbuch verwirrt mich' }, ctx);
  assert.equal(s.admin(4).n, 2);
});

test('Antworten ohne Kontobezug: keine Spieler-ID, kein Name, kein genauer Zeitpunkt; Teilnahme nur als Hash', () => {
  const { s, db, ctx } = mk();
  s.answer(A, 4, { fun: 'Handel', funText: 'Mir hat alles gefallen', rating: 5 }, ctx);
  const ans = db.prepare('SELECT * FROM survey_answers').all();
  const done = db.prepare('SELECT * FROM survey_done').all();
  const dump = JSON.stringify([ans, done]);
  for (const x of ['p:a', 'Annegret']) assert.ok(!dump.includes(x), x);
  assert.match(ans[0].day, /^\d{4}-\d{2}$/, 'nur Monat');
  assert.deepEqual(Object.keys(ans[0]).sort(), ['annoy', 'annoy_text', 'day', 'flagged', 'fun', 'fun_text', 'hidden', 'id', 'rating', 'season'].sort());
  assert.match(done[0].hash, /^[0-9a-f]{64}$/);
  assert.deepEqual(Object.keys(done[0]).sort(), ['hash', 'season'], 'keine gemeinsame Spalte außer der Saison');
  // ungültige Auswahl und Note werden verworfen
  s.answer(B, 4, { fun: 'Erfunden', rating: 9, funText: 'ok so' }, ctx);
  const b = db.prepare('SELECT fun, rating FROM survey_answers ORDER BY id DESC LIMIT 1').get();
  assert.equal(b.fun, null); assert.equal(b.rating, null);
});

test('Freitexte: Kontaktdaten unkenntlich, Wortfilter markiert, Admin sieht markierte erst auf Wunsch', () => {
  assert.equal(moderate('Schreib mir: max.muster@example.org oder www.example.org/x, Tel. 0171 2345678').text,
    'Schreib mir: [E-Mail entfernt] oder [Link entfernt] Tel. [Nummer entfernt]');
  assert.equal(moderate('Du Idiot').flagged, true);
  assert.equal(moderate('Die Politik ist idiotensicher erklärt').flagged, true, 'Wortanfang reicht');
  assert.equal(moderate('Alles prima').flagged, false);
  assert.equal(moderate('x'.repeat(1000)).text.length, 400);
  const { s, ctx } = mk();
  s.answer(A, 4, { annoyText: 'Der Admin ist ein Idiot' }, ctx);
  s.answer(B, 4, { funText: 'Battles mit Freunden' }, ctx);
  let v = s.admin(4);
  assert.equal(v.flagged, 1);
  assert.equal(v.texts.find((t) => t.flagged).text, null);
  assert.equal(v.texts.find((t) => !t.flagged).text, 'Battles mit Freunden');
  v = s.admin(4, { showFlagged: true });
  assert.match(v.texts.find((t) => t.flagged).text, /Idiot/);
  const id = v.texts.find((t) => !t.flagged).id;
  s.setHidden(id, true);
  assert.equal(s.admin(4).texts.find((t) => t.id === id).text, null);
  s.remove(id);
  assert.equal(s.admin(4).n, 1);
});

test('Auswertung und CSV: Verteilung, Durchschnittsnote, Formel-Einschleusung entschärft', () => {
  const { s, ctx } = mk();
  s.answer(A, 4, { fun: 'Handel', rating: 5, funText: '=SUMME(A1)' }, ctx);
  s.answer(B, 4, { fun: 'Handel', annoy: 'Nichts', rating: 3, annoyText: 'Text; mit "Zeichen"' }, ctx);
  const v = s.admin(4);
  assert.deepEqual(v.dist.fun, { Handel: 2 });
  assert.equal(v.ratingAvg, 4);
  const csv = s.csv(4);
  assert.ok(csv.startsWith('﻿Saison;Monat;'));
  assert.ok(csv.includes(`"'=SUMME(A1)"`), 'Formel entschärft');
  assert.ok(csv.includes('"Text; mit ""Zeichen"""'));
  assert.equal(csv.trim().split('\r\n').length, 3);
});

test('Fragen aus den Einstellungen; Abschalten und Aufbewahrung', () => {
  const { s, db, clock, c, ctx, meta } = mk();
  assert.ok(meta.datSurveySecret, 'Geheimnis gespeichert');
  assert.deepEqual(questions(c).map((q) => q.id), ['fun', 'annoy', 'rating']);
  assert.deepEqual(questions({ ...c, datSurveyQ2: '' }).map((q) => q.id), ['fun', 'rating']);
  s.answer(A, 4, { fun: 'Handel' }, ctx);
  c.datSurvey = false;
  assert.equal(s.view(B, 4, ctx).open, false);
  c.datSurvey = true;
  clock.t += 400 * 86_400_000;
  assert.ok(s.purge(6) >= 2, 'alte Antworten und nicht mehr benötigte Hashes gelöscht');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM survey_answers').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM survey_done').get().n, 0);
});
