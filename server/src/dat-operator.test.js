// Regression: Betreiber-Angabe im Datenschutzhinweis – Komma trennt die Zeilen (wie im Admin angegeben).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { operatorLines } from './privacy.js';

test('Komma und Zeilenumbruch werden zu Zeilen, Leerraum und leere Teile fallen weg', () => {
  assert.equal(operatorLines('Erika Muster,Hauptstr. 1, 12345 Musterstadt'), 'Erika Muster\nHauptstr. 1\n12345 Musterstadt');
  assert.equal(operatorLines('A\nB,,C '), 'A\nB\nC');
  assert.equal(operatorLines(''), '');
});
