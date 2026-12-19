// Karte: Stadtnamen weichen einander, den Orten und den Regionsnamen samt Wert der Ebene aus (fest, ohne Zufall).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cityLabels, regionLabelZones } from '../public/js/art/map.js';
import { CITIES } from '../public/js/art/geopaths.js';

const overlap = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

test('Kartenbeschriftung: keine Überdeckung zwischen Stadtnamen, Orten und Regionsnamen', () => {
  const L = cityLabels();
  assert.equal(L.size, CITIES.length);
  const boxes = CITIES.map((c) => ({ c, b: L.get(c.name) }));
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i].b, boxes[j].b), `${boxes[i].c.name} / ${boxes[j].c.name}`);
    for (const z of regionLabelZones()) assert.ok(!overlap(boxes[i].b, z), `${boxes[i].c.name} / Region ${z.k}`);
    for (const o of CITIES) if (o !== boxes[i].c) assert.ok(!overlap(boxes[i].b, { x0: o.x - 4, x1: o.x + 4, y0: o.y - 4, y1: o.y + 4 }), `${boxes[i].c.name} über ${o.name}`);
  }
});

test('Kartenbeschriftung: fest (gleiche Lage bei jedem Aufruf, Seite aus rechts/links/darunter/darüber)', () => {
  const a = JSON.stringify([...cityLabels()]);
  assert.equal(JSON.stringify([...cityLabels()]), a);
  for (const b of cityLabels().values()) assert.ok(['', 'end', 'middle'].includes(b.anchor));
});
