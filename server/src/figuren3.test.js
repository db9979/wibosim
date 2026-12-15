// Figuren in den Szenen (public/js/art/v3/kopf.js, figur.js): Köpfe mit Frisur und Gesicht, Händler am Tisch auf
// Bürostühlen mit verschiedenen Haltungen; gültig, deterministisch, vielfältig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { head3, headStyle, SKIN3, HAIR3 } from '../public/js/art/v3/kopf.js';
import { planScene } from '../public/js/art/index.js';
import { renderV3, v3Supports } from '../public/js/art/v3/index.js';

const wrap = (s) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${s}</svg>`;

test('Köpfe: alle Frisuren von vorn, von hinten und halb gedreht gültig, ohne Fehlwerte', () => {
  for (const style of ['kurz', 'lang', 'dutt', 'zopf', 'glatze', 'locken', 'schulter', 'seite']) for (const back of [false, true]) for (const rad of [2, 4, 8]) {
    const s = head3(50, 50, rad, { skin: SKIN3[3], hair: HAIR3[1], style, back, turn: back ? 1 : 0, dir: -1, lit: 1 });
    assert.equal(XMLValidator.validate(wrap(s)), true, `${style}/${back}/${rad}`);
    assert.doesNotMatch(s, /NaN|undefined|Infinity/);
  }
  // Gesicht erst ab etwa 3,5 px Kopfradius (Ohren sind seit 0.185.0 ein Pfad, die eine Ellipse ist der Kopf)
  assert.equal((head3(0, 0, 2.5, { skin: SKIN3[0], hair: HAIR3[0] }).match(/<ellipse/g) ?? []).length, 1, 'nur Kopfform, kein Gesicht');
  assert.ok((head3(0, 0, 6, { skin: SKIN3[0], hair: HAIR3[0] }).match(/<ellipse/g) ?? []).length >= 4, 'Augen');
});

test('Köpfe: Frisuren gut gemischt und deterministisch', () => {
  const n = new Map();
  let grey = 0;
  for (let i = 0; i < 2000; i++) { const h = headStyle(`k${i}`); n.set(h.style, (n.get(h.style) ?? 0) + 1); if (h.grey) grey++; }
  assert.equal(n.size, 8);
  for (const [k, v] of n) assert.ok(v > 60, `${k}: ${v}`);
  assert.ok(grey > 150 && grey < 450);
  assert.deepEqual(headStyle('x'), headStyle('x'));
  assert.ok(SKIN3.length >= 12 && HAIR3.length >= 10);
});

test('Handelssaal: Händler auf Bürostühlen, deterministisch und gültig', () => {
  let done = 0;
  for (let v = 0; v < 80 && done < 3; v++) {
    const p = planScene({ seed: `hs${v}`, category: 'boerse', motif: v % 2 ? 'parkett' : 'kerzen', tod: 'day', w: 320, h: 180, mood: 0.2 });
    if (!v3Supports(p) || !['parkett', 'kerzen'].includes(p.motif)) continue;
    const a = renderV3(p, { detail: 'big', idp: 'hs' });
    assert.equal(a, renderV3(p, { detail: 'big', idp: 'hs' }));
    assert.equal(XMLValidator.validate(a), true);
    assert.doesNotMatch(a, /NaN|undefined/);
    // Fußkreuz der Bürostühle: Rollen als kleine dunkle Kreise
    assert.ok((a.match(/fill="#15171c"/g) ?? []).length >= 8, 'Bürostühle mit Rollen');
    done++;
  }
  assert.ok(done >= 2, 'Handelssaal wird gezeichnet');
});
