// Zentralbank-Erwartung und Marktstimmung: plausible Richtung (Rundgang S22) und weiche Sättigung statt Kappung bei −100.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cbExpectation, councilVote, nudgeMood, MOOD_MAX } from './world.js';

test('Rezession, Inflation unter Ziel, gerade gesenkt: keine erwartete Anhebung', () => {
  const data = { inflation: 1.9, gdp: -0.5, unemployment: 5.9 };
  const m = { rate: 1.25, ...data, published: data };
  const e = cbExpectation(m, 2000);
  assert.ok((e.probs['0.25'] ?? 0) < 0.05, `P(+25) = ${e.probs['0.25']}`);
  // Monte-Carlo-Schätzung: höchstens Rauschen in der Größe einer seltenen Einzelanhebung (5 % · 25 Bp.)
  assert.ok(e.mean <= 0.0125, `Erwartung ${e.mean}`);
  for (let i = 0; i < 200; i++) assert.ok(councilVote(m).decision <= 0, 'Entscheid ohne Anhebung');
});

test('Großer Abstand zum neutralen Zins wird weiter abgebaut, Überhitzung bringt Anhebung', () => {
  const hot = { inflation: 4, gdp: 2.5, unemployment: 4.5 };
  const e = cbExpectation({ rate: 2, ...hot, published: hot }, 1000);
  assert.ok(e.mean > 0.2, `Anhebung erwartet (${e.mean})`);
  // Zins weit über neutral bei leichter Überhitzung: Senkung bleibt möglich
  const warm = { inflation: 2.1, gdp: 1.2, unemployment: 5.5 };
  const e2 = cbExpectation({ rate: 8, ...warm, published: warm }, 1000);
  assert.ok(e2.mean < -0.2, `Senkung erwartet (${e2.mean})`);
});

test('Marktstimmung: weiche Sättigung, nie −100, Gegenrichtung wirkt voll', () => {
  let x = 0;
  for (let i = 0; i < 500; i++) x = nudgeMood(x, -0.1);
  assert.ok(x >= -MOOD_MAX && x > -0.96, `Stimmung ${x}`);
  assert.ok(Math.round(x * 100) > -100);
  const up = nudgeMood(x, 0.1);
  assert.ok(Math.abs(up - x - 0.1) < 1e-9, 'gute Nachricht wirkt voll');
  assert.ok(Math.abs(nudgeMood(0, -0.1) + 0.1) < 1e-9, 'aus der Mitte voll');
  assert.equal(nudgeMood(-1, 0), -MOOD_MAX, 'alter Wert −1 wird auf die Grenze geholt');
});
