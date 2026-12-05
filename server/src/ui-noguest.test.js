// Kein Zuschauen ohne Konto: die Startseite lässt sich nicht wegklicken, Einladungslinks öffnen direkt die Registrierung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');

test('Startseite: kein „nur zuschauen“, Escape schließt nicht', () => {
  const sp = read('js/splash.js');
  assert.doesNotMatch(sp, /nur zuschauen|spl-watch|wibo\.watch/i);
  assert.doesNotMatch(sp, /Escape[^\n]*hideSplash/);
  assert.doesNotMatch(read('style.css'), /\.spl-watch/);
  assert.doesNotMatch(read('js/account.js'), /ohne Anmeldung zuschauen/);
});

test('Einladungslink: Registrierung vorne, ohne Konto gleich die Startseite', () => {
  const sp = read('js/splash.js');
  assert.match(sp, /setMode\(opt\.invite \? 'register'/);
  assert.match(sp, /spl-inv/);
  assert.match(read('style.css'), /\.spl-inv \.spl-main \{ grid-template-areas: 'card' 'hero' 'more'; \}/);
  const app = read('app.js');
  assert.doesNotMatch(app, /afterPortrait\(\(\) => \{ if \(!getToken/);
  assert.match(app, /else if \(!getToken\(\)\) \{ store\.set\('visited', true\); showSplash\(\); \}/);
  assert.match(app, /if \(getToken\(\)\) portraitStart\(/);
});
