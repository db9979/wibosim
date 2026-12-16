// Firmensitz als Szene der Stufe 3 (art/v3/firma.js): jede Stufe und Branchenart zeichnet ohne Fehler, Figuren stehen
// auf dem Boden, der Aufbau ist je Firma fest (Tageszeit und Wetter ändern nur das Licht), Krise und Baustelle sind
// sichtbar.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderV3, v3Supports } from '../public/js/art/v3/index.js';
import { firmPlan, firmKind, FIRM_STAGES } from '../public/js/art/v3/firma.js';

const base = { seed: 'F7', w: 320, h: 180, brand: '#2f6fb0', logo: 'circle', label: 'NOVA' };
const cases = [
  ...[0, 1, 2, 3, 4].map((stage) => ({ stage, sector: 'tech' })),
  { stage: 2, sector: 'industry' },
  { stage: 3, sector: 'banks' },
  { stage: 2, sector: 'media', crisis: true },
  { stage: 1, sector: 'consumer', build: true },
];

test('Firmensitz: alle Arten zeichnen sauber, Figuren stehen auf dem Boden', () => {
  const kinds = new Set();
  for (const cs of cases) {
    for (const [tod, weather] of [['tag', 'klar'], ['nacht', 'klar'], ['tag', 'regen'], ['morgen', 'schnee']]) {
      const p = firmPlan({ ...base, ...cs, tod, weather });
      assert.ok(v3Supports(p), `${cs.stage}/${cs.sector}`);
      kinds.add(firmKind(cs));
      const feet = [];
      const svg = renderV3(p, { detail: 'big', feet, label: false });
      assert.ok(svg.startsWith('<svg'), 'SVG');
      assert.doesNotMatch(svg, /NaN|undefined|Infinity/, `${cs.stage}/${cs.sector}/${tod}`);
      assert.deepEqual(feet[0].bad, [], `${cs.stage}/${cs.sector}/${tod}: schwebende Figuren`);
    }
  }
  assert.ok(kinds.size >= 6, `Arten: ${[...kinds]}`);
  assert.equal(FIRM_STAGES.length, 5);
});

test('Firmensitz: Aufbau je Firma fest, Tageszeit wechselt nur das Licht', () => {
  const a = firmPlan({ ...base, stage: 2, sector: 'tech', tod: 'tag', weather: 'klar' });
  const b = firmPlan({ ...base, stage: 2, sector: 'tech', tod: 'nacht', weather: 'klar' });
  assert.equal(a.key, b.key);
  assert.equal(a.bg, b.bg);
  assert.equal(renderV3(a, { detail: 'list' }), renderV3(firmPlan({ ...base, stage: 2, sector: 'tech', tod: 'tag', weather: 'klar' }), { detail: 'list' }));
  assert.notEqual(renderV3(a, { detail: 'list' }), renderV3(b, { detail: 'list' }));
  const other = firmPlan({ ...base, seed: 'Q3', stage: 2, sector: 'tech', tod: 'tag', weather: 'klar' });
  assert.notEqual(other.key, a.key);
});

test('Firmensitz: Krise und Baustelle ändern das Bild', () => {
  const o = { ...base, stage: 2, sector: 'tech', tod: 'tag', weather: 'klar' };
  const plain = renderV3(firmPlan(o), { detail: 'list' });
  const crisis = renderV3(firmPlan({ ...o, crisis: true }), { detail: 'list' });
  const build = firmPlan({ ...o, build: true });
  assert.notEqual(plain, crisis);
  assert.notEqual(firmPlan(o).key, build.key);
  assert.match(renderV3(build, { detail: 'big' }), /ERWEITERUNG/);
});
