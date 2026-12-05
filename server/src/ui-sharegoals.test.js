// Saisonziele im Rückblick-Bild („Als Bild speichern“): je Ziel eine kurze Zeile mit erreicht/nicht erreicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { goalShareLines } from '../public/js/sharetext.js';

test('Saisonende: erreicht / nicht erreicht und Kopfzeile mit Trefferzahl', () => {
  const g = goalShareLines({ final: true, hits: 1, list: [
    { id: 'beat', title: 'Den Index schlagen', state: 'ok' },
    { id: 'calm', title: 'Ruhige Hand', state: 'failed' },
    { id: 'clean', title: 'Ohne Hebel', state: 'open' },
  ] });
  assert.equal(g.head, 'Saisonziele: 1 von 3 erreicht');
  assert.deepEqual(g.lines.map((l) => [l.status, l.tone]), [['erreicht', 'ok'], ['nicht erreicht', 'bad'], ['nicht erreicht', 'bad']]);
  assert.equal(g.lines[0].title, 'Den Index schlagen');
});

test('Zwischenstand: auf Kurs / offen / nicht erreicht', () => {
  const g = goalShareLines({ final: false, list: [{ title: 'A', state: 'ok' }, { title: 'B', state: 'open' }, { title: 'C', state: 'failed' }] });
  assert.equal(g.head, 'Saisonziele · Zwischenstand');
  assert.deepEqual(g.lines.map((l) => l.status), ['auf Kurs', 'offen', 'nicht erreicht']);
});

test('Ohne Ziele keine Zeilen; höchstens drei Zeilen', () => {
  assert.equal(goalShareLines(null), null);
  assert.equal(goalShareLines({ list: [] }), null);
  const many = goalShareLines({ final: true, list: Array.from({ length: 5 }, (_, i) => ({ title: `Z${i}`, state: 'ok' })) });
  assert.equal(many.lines.length, 3);
  assert.equal(many.head, 'Saisonziele: 5 von 5 erreicht');
});

test('Teilen-Karte zeichnet die Ziele (seasonreview.js)', () => {
  const src = fs.readFileSync(new URL('../public/js/seasonreview.js', import.meta.url), 'utf8');
  assert.match(src, /goalShareLines\(r\.goals\)/);
  assert.match(src, /goals\.lines\.forEach/);
});
