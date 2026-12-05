// Regression Überlauf (Funde aus scripts/overflow-audit.mjs): Texte dürfen nicht über ihren Kasten laufen.
// Ohne Browser – geprüft wird, dass die Korrekturen in style.css bzw. trade.js vorhanden sind und zuletzt gelten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const css = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const trade = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
const last = (re) => [...css.matchAll(re)].at(-1)?.[0] ?? '';

test('Aktionärsstruktur: Wertspalte wächst mit dem Inhalt (Desktop und Handy)', () => {
  assert.match(last(/\.flow-row \{ grid-template-columns: 130px[^}]*\}/g), /minmax\(48px, max-content\)/);
  assert.match(css, /@media \(max-width: 760px\) \{ \.flow-row \{ grid-template-columns: [^}]*minmax\(44px, max-content\)/);
});

test('Kennzahlenleiste, Branchenausblick, Schilder und Kartentitel brechen um', () => {
  assert.match(css, /\.kv-row dd\.num \{ white-space: normal; \}/);
  assert.match(css, /\.ol-name \{ min-width: 0; overflow-wrap: anywhere; \}/);
  assert.match(css, /\.chip \{ max-width: 100%; overflow-wrap: anywhere; \}/);
  assert.match(css, /\.en-card \.chips \.chip \{ white-space: normal; \}/);
  // schlägt .card-h > span:first-child { white-space: nowrap }
  assert.match(css, /\.card-h > \.ch-t:first-child \{ flex: 0 1 auto; min-width: 0; white-space: normal; \}/);
});

test('Marktliste: lange Kurse werden kleiner gesetzt bzw. umbrochen', () => {
  assert.match(trade, /const pxLen = \(x\) =>/);
  assert.match(trade, /<td class="num \$\{flash\}\$\{pxLen\(t\.last\)\}">/);
  assert.match(css, /\.mlist td\.num\.ui-px-xl \{[^}]*overflow-wrap: anywhere/);
});

test('Prüfskript liegt bei', () => {
  assert.ok(existsSync(new URL('../scripts/overflow-audit.mjs', import.meta.url)));
});
