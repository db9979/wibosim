// Logo-Kennungen (public/js/logos.js): Die Kleinfassung eines Logos ist ein eigenes Symbol im gemeinsamen Sprite. Ihre
// Kennung darf keiner Kennung im Inneren der Großfassung gleichen (Verläufe, Schattenfilter, Masken), sonst trifft
// <use> den Filter statt des Logos und das kleine Logo bleibt leer, sobald die Großfassung zuerst gezeichnet wurde.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const L = await import('../public/js/logos.js');
const src = fs.readFileSync(new URL('../public/js/logos.js', import.meta.url), 'utf8');

test('Kleinfassung: Symbol-Kennung kollidiert mit keiner inneren Kennung der Großfassung', () => {
  const suf = src.match(/const id = idOf\(sym\) \+ \(small \? '([^']+)' : ''\);/)?.[1];
  assert.ok(suf, 'Suffix der Kleinfassung gefunden');
  assert.ok(L.MARK_SYMBOLS.length > 20);
  for (const s of L.MARK_SYMBOLS) {
    const u = `lg-${s}`;
    for (const o of [{}, { small: true }]) {
      const ids = [...L.glossSvg(s, '', u, o).matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
      assert.ok(!ids.includes(u + suf), `${s}: innere Kennung ${u + suf}`);
    }
    const inner = [...L.glossSvg(s, '', u + suf, { small: true }).matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(!inner.includes(u), `${s}: Kleinfassung enthält die Kennung der Großfassung`);
  }
});
