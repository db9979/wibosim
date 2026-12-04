// Button-Rückmeldung (public/js/btnstate.js) ohne Browser: Zuordnung Klick → Anfrage, busy/✓/✗, Referenzzählung, Grenzfälle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createButtonState, OK_MS, ERR_MS } from '../public/js/btnstate.js';

function fakeEl() {
  const cls = new Set();
  const attrs = new Map();
  return {
    disabled: false, isConnected: true,
    classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), contains: (c) => cls.has(c) },
    setAttribute: (k, v) => attrs.set(k, String(v)), removeAttribute: (k) => attrs.delete(k), getAttribute: (k) => attrs.get(k) ?? null,
    has: (c) => cls.has(c),
  };
}
function env(extra = {}) {
  let t = 0;
  const timers = new Map();
  let seq = 0;
  const bs = createButtonState({
    now: () => t,
    setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: t + ms }); return id; },
    clearTimer: (id) => timers.delete(id),
    ...extra,
  });
  const advance = (ms) => { t += ms; for (const [id, x] of [...timers]) if (x.at <= t) { timers.delete(id); x.fn(); } };
  return { bs, advance, timers };
}

test('Klick bindet nur Anfragen, die gleich danach starten', () => {
  const { bs, advance } = env();
  const b = fakeEl();
  assert.equal(bs.claim(), null, 'ohne Klick keine Bindung');
  bs.arm(b);
  assert.equal(bs.claim(), b);
  advance(30);
  assert.equal(bs.claim(), b, 'mehrere Anfragen innerhalb des Fensters');
  advance(40);
  assert.equal(bs.claim(), null, 'nach ~50 ms nicht mehr');
  bs.arm(b); bs.arm(null);
  assert.equal(bs.claim(), null, 'Navigation hebt die Bindung auf');
});

test('busy → ✓ → alter Zustand', () => {
  const { bs, advance, timers } = env();
  const b = fakeEl();
  const h = bs.begin(b);
  assert.equal(b.disabled, true);
  assert.equal(b.getAttribute('aria-busy'), 'true');
  assert.ok(b.has('is-busy'));
  h.end('ok');
  assert.equal(b.disabled, false);
  assert.equal(b.getAttribute('aria-busy'), null);
  assert.ok(!b.has('is-busy'));
  assert.ok(b.has('is-ok'));
  advance(OK_MS - 1);
  assert.ok(b.has('is-ok'));
  advance(1);
  assert.ok(!b.has('is-ok'), 'nach ca. 900 ms zurück');
  assert.equal(timers.size, 0);
  h.end('err');
  assert.ok(!b.has('is-err'), 'zweites end() ohne Wirkung');
});

test('Fehler: ✗ etwas länger; ein vorher gesperrter Button bleibt gesperrt', () => {
  const { bs, advance } = env();
  const b = fakeEl();
  b.disabled = true;
  bs.begin(b).end('err');
  assert.equal(b.disabled, true);
  assert.ok(b.has('is-err'));
  advance(ERR_MS);
  assert.ok(!b.has('is-err'));
});

test('Referenzzählung: erst die letzte Antwort beendet busy, ein Fehler gewinnt', () => {
  const { bs } = env();
  const b = fakeEl();
  const h1 = bs.begin(b), h2 = bs.begin(b);
  assert.equal(bs.busyCount(b), 2);
  h1.end('err');
  assert.equal(b.disabled, true, 'noch eine Anfrage offen');
  assert.ok(b.has('is-busy'));
  h2.end('ok');
  assert.equal(b.disabled, false);
  assert.ok(b.has('is-err'), 'Gesamtergebnis: Fehler');
  assert.ok(!b.has('is-ok'));
});

test('Neuer Klick während ✓ startet sauber neu; Zeitüberschreitung zeigt kein ✓', () => {
  const { bs, timers } = env();
  const b = fakeEl();
  bs.begin(b).end('ok');
  const h = bs.begin(b);
  assert.ok(!b.has('is-ok'), 'Bestätigung weg, sobald wieder busy');
  assert.equal(timers.size, 0);
  h.end('timeout');
  assert.ok(!b.has('is-ok') && !b.has('is-err') && !b.has('is-busy'));
  assert.equal(b.disabled, false, 'Button wieder normal');
});

test('Button inzwischen aus dem DOM entfernt: kein Fehler, Rückmeldung am neu gerenderten Ersatz', () => {
  const repl = fakeEl();
  let found = null;
  const { bs } = env({ find: () => found });
  const b = fakeEl();
  const h = bs.begin(b);
  b.isConnected = false;
  assert.doesNotThrow(() => h.end('ok'));
  found = repl;
  const b2 = fakeEl();
  const h2 = bs.begin(b2);
  b2.isConnected = false;
  h2.end('ok');
  assert.ok(repl.has('is-ok'), 'Ersatz zeigt ✓');
  // entfernt und kein Ersatz: nur aufräumen
  found = null;
  const b3 = fakeEl();
  const h3 = bs.begin(b3);
  b3.isConnected = false;
  assert.doesNotThrow(() => h3.end('err'));
  assert.ok(!b3.has('is-busy') && !b3.has('is-err'));
  assert.equal(bs.begin(null), null, 'ohne Button keine Rückmeldung');
});

test('Neu gerenderte Liste: Spinner und ✓ wandern auf den Ersatz-Button', () => {
  let repl = null;
  const { bs, advance } = env({ find: () => repl });
  const b = fakeEl();
  const h = bs.begin(b);
  b.isConnected = false;
  repl = fakeEl();
  bs.refresh();
  assert.ok(repl.has('is-busy') && repl.disabled, 'Ersatz zeigt den Spinner');
  h.end('ok');
  assert.ok(repl.has('is-ok') && !repl.has('is-busy') && !repl.disabled);
  // nach der Bestätigung noch einmal neu gerendert
  const r2 = fakeEl();
  repl.isConnected = false;
  repl = r2;
  bs.refresh();
  assert.ok(r2.has('is-ok'), '✓ bleibt sichtbar');
  advance(OK_MS);
  assert.ok(!r2.has('is-ok'));
  assert.equal(bs.hasActive(), false);
});
