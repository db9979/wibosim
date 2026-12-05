// Layout-Regression: Prozent-Schnellwahl für den Auslöser bleibt einzeilig (eigene Knopfreihe, kein Umbruch in „10 %“),
// „Meine Trades“ teilt sich am Handy die Zeile mit Tagesveränderung/Hoch/Tief.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const trade = fs.readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
const block = css.slice(css.indexOf('/* ---------- Feinschliff 2: Prozent-Schnellwahl'));

test('Auslöser-Knöpfe: eigene Reihe, geschütztes Leerzeichen, kein Zeilenumbruch', () => {
  assert.match(trade, /<span class="trig-btns">\$\{\[2, 5, 10, 15, 20\]/);
  assert.match(trade, /\$\{n\}&#8239;%<\/button>/, 'schmales geschütztes Leerzeichen zwischen Zahl und %');
  assert.match(trade, /aria-label="\$\{n\} Prozent"/);
  assert.match(block, /\.trig-tools \.trig-btns \{ grid-column: 1 \/ -1; display: grid; grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
  assert.match(block, /\.trig-tools \.trig-btns \.btn \{ white-space: nowrap;/);
});

test('„Meine Trades“ am Handy ohne eigene Zeile, Name bleibt für Vorleser vollständig', () => {
  assert.match(trade, /aria-label="Meine Trades" hidden><span class="tm-long">Meine <\/span>Trades<\/button>/);
  assert.match(block, /@media \(max-width: 760px\)[\s\S]*\.chart-bar \.chart-stats \{ flex: 1 1 calc\(100% - 96px\)/);
  assert.match(block, /\.chart-bar \.trd-marks-btn \.tm-long \{ display: none; \}/);
});
