import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const js = fs.readFileSync(new URL('../public/js/navfit.js', import.meta.url), 'utf8');

test('„Mehr“-Menü: Bilder der geklonten Einträge sind klein begrenzt', () => {
  assert.match(css, /\.nav-pop \.nav-art \{[^}]*width: 20px; height: 20px/);
  assert.match(css, /\.nav-pop \.nav-art \.art-sh \{ display: none; \}/);
});

test('„Mehr“-Menü: Klone bekommen eigene ids für die Farbverläufe', () => {
  assert.match(js, /_pop`/);
  assert.match(js, /url\(#\$\{nid\}\)/);
});
