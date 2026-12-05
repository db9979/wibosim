// Regression: Mausrad über breiten Tabellen bzw. inneren Listen darf das Scrollen der Seite nicht blockieren.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('waagerecht scrollende Tabellen geben das senkrechte Mausrad an die Seite weiter', () => {
  assert.match(css, /\n\.scroll-x \{ overscroll-behavior-y: auto; \}/);
});

test('mit Maus (pointer: fine) geben innere Listen das Rad am Ende an die Seite weiter', () => {
  assert.match(css, /@media \(pointer: fine\) \{ \.scroll, \.scroll-y, \.bracket \{ overscroll-behavior-y: auto; \} \}/);
});
