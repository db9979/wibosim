import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const acc = fs.readFileSync(new URL('../public/js/account.js', import.meta.url), 'utf8');
const trade = fs.readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');

test('Profil: zwei Spalten, KI-Agenten und Taby zum Aufklappen (standardmäßig zu)', () => {
  assert.match(acc, /class="set-cols"/);
  assert.match(acc, /<details class="set-more" id="sMoreTaby"><summary>Taby \(Mac\)/);
  assert.match(acc, /<details class="set-more" id="sMoreAgents">/);
  assert.doesNotMatch(acc, /<details class="set-more"[^>]* open/);
  assert.match(acc, /cls: 'modal-set'/);
});

test('Leihe: Auslastungsbalken steht neben dem Prozentwert', () => {
  assert.match(trade, /<dd class="lend-util"><span>\$\{frac\(l\.util, 0\)\}<\/span>\$\{meter\(/);
  assert.doesNotMatch(trade, /<\/dl>\s*\$\{meter\(l\.util/);
});
