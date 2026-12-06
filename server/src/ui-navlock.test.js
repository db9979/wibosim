// Schloss in Navigation und „Mehr“-Kacheln (unlocks.js / unlockui.js) für komplett gesperrte Bereiche.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { UNL_FEATURES, unlNavLocks, unlReq } from '../public/js/unlocks.js';

const st = (open = {}) => ({ on: true, features: UNL_FEATURES.map((f) => ({ id: f.id, req: unlReq(f), open: !!open[f.id], miss: {} })) });

test('Gestuftes Konto: Battles (ab Schnell-Battle) und Clans mit „ab Stufe X“, Politik ohne Schloss (Abstimmen geht immer)', () => {
  const l = unlNavLocks(st());
  assert.deepEqual(Object.keys(l).sort(), ['battles', 'clans']);
  assert.equal(l.battles.text, 'ab Stufe 2');
  assert.equal(l.clans.text, 'ab Stufe 4');
  assert.equal(l.parlament, undefined);
});

test('Freigeschaltet, Bestandsspieler, alles frei oder abgemeldet: kein Schloss', () => {
  assert.deepEqual(Object.keys(unlNavLocks(st({ battlebot: true }))), ['clans']);
  assert.deepEqual(unlNavLocks({ ...st(), on: false }), {});
  assert.deepEqual(unlNavLocks(null), {});
  assert.deepEqual(unlNavLocks({ on: true }), {});
});

test('Admin-Schwelle wird übernommen', () => {
  const s = st();
  s.features.find((x) => x.id === 'battlebot').req.level = 4;
  assert.equal(unlNavLocks(s).battles.text, 'ab Stufe 4');
});

test('Browser: Schloss mit Tooltip und Vorlesetext, Bereich bleibt anklickbar; Kacheln zeigen die Stufe', () => {
  const src = fs.readFileSync(new URL('../public/js/unlockui.js', import.meta.url), 'utf8');
  assert.match(src, /#mainnav > button\[data-view\], #v-mehr \.more-item\[data-view\]/);
  assert.match(src, /Noch gesperrt – \$\{lk\.text\}\. Zuschauen geht schon\./);
  assert.match(src, /class="sr">, noch gesperrt/);
  assert.doesNotMatch(src.slice(src.indexOf('function paintNavLocks')), /disabled = true|\.disabled =/, 'nicht deaktivieren');
  assert.match(src, /new MutationObserver\(\(\) => paintNavLocks\(\)\)\.observe\(more/);
  const pol = fs.readFileSync(new URL('../public/js/politics.js', import.meta.url), 'utf8');
  assert.match(pol, /k === 'vorlagen' \? unlTabLockHtml\('politics'\)/);
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.more-item \.nav-lock\.nav-lock-tile \{/);
});
