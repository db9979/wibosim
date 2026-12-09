// Client-Prüfung: reine Hilfsfunktionen aus public/js/util.js (ohne Browser)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rowPlan, setText, nbUnits, escNb } from '../public/js/util.js';

const row = (k, head = `<tr data-sym="${k}"><td>${k}</td>`, tail = '<td>1</td><td>2</td>') => ({ k, head, tail });

test('rowPlan: ohne Vorgänger oder bei anderer Länge alles neu', () => {
  assert.equal(rowPlan(undefined, [row('A')]), null);
  assert.equal(rowPlan([row('A')], [row('A'), row('B')]), null);
});

test('rowPlan: nur Kurszellen geändert → nur diese Zeilen', () => {
  const prev = [row('A'), row('B'), row('C')];
  const next = [row('A'), row('B', undefined, '<td>9</td><td>2</td>'), row('C')];
  assert.deepEqual(rowPlan(prev, next), [1]);
  assert.deepEqual(rowPlan(prev, prev.map((r) => ({ ...r }))), []);
});

test('rowPlan: andere Reihenfolge, anderer Kopf (Auswahl, Merkliste, Hinweise) → alles neu', () => {
  const prev = [row('A'), row('B')];
  assert.equal(rowPlan(prev, [row('B'), row('A')]), null);
  assert.equal(rowPlan(prev, [row('A', '<tr class="sel" data-sym="A"><td>A</td>'), row('B')]), null);
});

test('rowPlan: Zeilen ohne Endzellen (Gruppenkopf, Hinweis) werden nie teilweise ersetzt', () => {
  const grp = { k: 'grp:x', head: '<tr class="grp"><th>X</th></tr>', tail: '' };
  assert.deepEqual(rowPlan([grp, row('A')], [{ ...grp }, row('A', undefined, '<td>3</td><td>2</td>')]), [1]);
  // Wechsel zwischen „mit“ und „ohne“ Endzellen unter gleichem Schlüssel: sicherheitshalber alles neu
  assert.equal(rowPlan([row('A')], [{ k: 'A', head: row('A').head, tail: '' }]), null);
});

test('setText: schreibt nur bei Änderung (kein unnötiges Layout jede Sekunde)', () => {
  let writes = 0;
  const el = { _t: 'a', get textContent() { return this._t; }, set textContent(v) { writes++; this._t = v; } };
  setText(el, 'a');
  assert.equal(writes, 0);
  setText(el, 'b');
  assert.equal(writes, 1);
  assert.equal(el.textContent, 'b');
  setText(null, 'x');   // fehlendes Element: kein Fehler
});

test('nbUnits/escNb: Zahl und Einheit bleiben zusammen (geschütztes Leerzeichen), sonst unverändert', () => {
  const NB = '\u00a0';
  assert.equal(nbUnits('Kursziel 12,50 € (+4,0 %)'), `Kursziel 12,50${NB}€ (+4,0${NB}%)`);
  assert.equal(nbUnits('in 3 Handelstagen, 2 Pp. und 5 Mio. €'), `in 3${NB}Handelstagen, 2${NB}Pp. und 5${NB}Mio.${NB}€`);
  assert.equal(nbUnits('Saison 3 Note 2'), 'Saison 3 Note 2', 'ohne Einheit nichts');
  assert.equal(nbUnits(null), '');
  assert.equal(escNb('<b>7 %</b>'), `&lt;b&gt;7${NB}%&lt;/b&gt;`);
});
