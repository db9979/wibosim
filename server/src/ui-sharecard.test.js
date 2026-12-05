// Regression: Die Teilen-Karte (PNG) des Saisonrückblicks enthält den Erzähltext – gekürzt, ohne über den Rand zu laufen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyLines } from '../public/js/sharetext.js';

const m = (s) => s.length * 10;   // 10 px je Zeichen

test('storyLines: kurzer Text bleibt vollständig', () => {
  assert.deepEqual(storyLines('Eine starke Saison.', m, 400, 4), ['Eine starke Saison.']);
  assert.deepEqual(storyLines('', m, 400, 4), []);
});

test('storyLines: Umbruch nach Breite, keine Zeile zu breit', () => {
  const t = 'Du hast in dieser Saison mutig gehandelt und den Leitindex deutlich hinter dir gelassen. Dein bester Trade war ein Volltreffer.';
  const out = storyLines(t, m, 300, 6);
  assert.ok(out.length > 1);
  for (const l of out) assert.ok(m(l) <= 300, l);
  assert.equal(out.join(' '), t);
});

test('storyLines: langer Text wird am Satzende gekürzt', () => {
  const t = 'Erster Satz ist kurz. Zweiter Satz ist auch nicht lang. Dritter Satz zieht sich lange hin und würde die Karte sprengen, wenn man ihn ganz zeigt.';
  const out = storyLines(t, m, 250, 3);
  assert.ok(out.length <= 3);
  assert.match(out.at(-1), /\.$/);
  for (const l of out) assert.ok(m(l) <= 250, l);
});

test('storyLines: ohne passendes Satzende endet die letzte Zeile mit „…“', () => {
  const t = Array.from({ length: 80 }, (_, i) => `wort${i}`).join(' ');
  const out = storyLines(t, m, 200, 3);
  assert.equal(out.length, 3);
  assert.match(out[2], / …$/);
  for (const l of out) assert.ok(m(l) <= 200, l);
});

test('storyLines: überlange Einzelwörter werden abgeschnitten statt überzulaufen', () => {
  const out = storyLines('A'.repeat(100), m, 200, 2);
  assert.ok(out.length >= 1);
  for (const l of out) assert.ok(m(l) <= 200, l);
});
