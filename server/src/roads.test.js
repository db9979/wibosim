// Straßennetz der Karte (public/js/art/roads.js): fest, zusammenhängend, kein Weg durch Meer oder See, Autobahnen von
// der Hauptstadt zu allen großen Städten, keine doppelten Strecken, Klassen und Detailstufen in der Karte (map.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roadNet, roadPaths, isWater, inLand } from '../public/js/art/roads.js';
import { wiboMapSvg, wiboMapHtml } from '../public/js/art/map.js';
import { CITIES } from '../public/js/art/geopaths.js';
import { DOERFER } from '../public/js/art/geodata.js';

const net = roadNet();
const at = (c, t) => {
  const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return { x: k.reduce((s, w, i) => s + w * c[i].x, 0), y: k.reduce((s, w, i) => s + w * c[i].y, 0) };
};

test('Straßennetz: Wasser und Land erkannt', () => {
  assert.ok(isWater(500, 60), 'Nordmeer');
  assert.ok(isWater(433, 615), 'See');
  assert.ok(!isWater(505, 420), 'Hauptstadt');
  assert.ok(inLand(505, 420) && !inLand(500, 60));
});

test('Straßennetz: alle Orte angebunden, ein zusammenhängendes Netz', () => {
  const adj = new Map();
  const link = (a, b) => { for (const [x, y] of [[a, b], [b, a]]) { if (!adj.has(x)) adj.set(x, new Set()); adj.get(x).add(y); } };
  for (const r of net.roads) link(r.a, r.b);
  // Einmündungen hängen an der Straße, auf der sie liegen
  const pos = (n) => net.nodes.find((x) => x.name === n) ?? (() => { const [x, y] = n.replace('Einmündung ', '').split(',').map(Number); return { x, y }; })();
  for (const r of net.roads) {
    if (!r.b.startsWith('Einmündung')) continue;
    const p = pos(r.b);
    const host = net.roads.find((h) => h !== r && h.pts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 0.2));
    assert.ok(host, `Einmündung ${r.b} liegt auf einer Straße`);
    assert.notEqual(host.cls, 'A', 'keine Einmündung in eine Autobahn');
    link(r.b, host.a);
  }
  const start = CITIES.find((c) => c.size === 3).name, seen = new Set([start]), todo = [start];
  while (todo.length) for (const n of adj.get(todo.pop()) ?? []) if (!seen.has(n)) { seen.add(n); todo.push(n); }
  for (const o of [...CITIES, ...DOERFER]) assert.ok(seen.has(o.name), `${o.name} ist an das Netz angebunden`);
});

test('Straßennetz: kein Abschnitt durch Meer oder See, Autobahnen zur Hauptstadt, keine Doppelstrecken', () => {
  for (const r of net.roads) {
    for (let i = 1; i < 40; i++) {
      const p = at(r.c, i / 40);
      assert.ok(!isWater(p.x, p.y), `${r.cls} ${r.a} – ${r.b} führt bei ${p.x.toFixed(0)},${p.y.toFixed(0)} durchs Wasser`);
    }
  }
  const cap = CITIES.find((c) => c.size === 3).name;
  for (const c of CITIES.filter((x) => x.size === 2)) {
    assert.ok(net.roads.some((r) => r.cls === 'A' && [r.a, r.b].includes(c.name) && [r.a, r.b].includes(cap)), `Autobahn ${cap} – ${c.name}`);
  }
  assert.ok(net.roads.filter((r) => r.cls === 'A' && r.b.startsWith('Grenze')).length >= 2, 'Autobahnen ins Nachbarland');
  const keys = net.roads.map((r) => [r.a, r.b].sort().join('|'));
  assert.equal(new Set(keys).size, keys.length, 'jede Strecke nur einmal');
  // kein Stern: mindestens ein Ring (mehr Strecken als für einen Baum nötig) und Einmündungen
  const cityNames = new Set(CITIES.map((c) => c.name));
  const main = net.roads.filter((r) => cityNames.has(r.a) && cityNames.has(r.b));
  assert.ok(main.length >= cityNames.size + 1, `Netz der Städte mit Ringen (${main.length} Strecken für ${cityNames.size} Städte)`);
  assert.ok(net.roads.some((r) => r.b.startsWith('Einmündung')), 'Einmündungen in vorhandene Straßen');
  for (const k of ['A', 'B', 'L', 'W']) assert.ok(net.roads.some((r) => r.cls === k), `Klasse ${k} vorhanden`);
});

test('Straßennetz: fest und in der Karte nach Klassen und Detailstufen', () => {
  assert.deepEqual(roadPaths(), roadPaths());
  const p = roadPaths();
  for (const d of Object.values(p)) assert.match(d, /^(M[\d. -]+C[\d. -]+)+$/);
  const big = wiboMapSvg({ firms: [] }, { id: 'r' });
  for (const c of ['a0', 'a1', 'b0', 'b1']) assert.match(big, new RegExp(`class="map-rd ${c}"`), `${c} auf der Grundkarte`);
  assert.match(big, /class="map-rd l0 lod2"/);
  assert.match(big, /class="map-rd w lod3"/);
  assert.equal((big.match(/<path class="map-rd/g) ?? []).length, 7, 'wenige zusammengefasste Pfade');
  assert.match(big, /<g class="map-roads" aria-hidden="true">/);
  const small = wiboMapSvg({ firms: [] }, { compact: true, sites: ['talheim'] });
  assert.match(small, /class="map-rd a1" d="M/, 'Autobahn auf dem kleinen Lageplan');
  assert.match(small, /class="map-rd b0" d="M/, 'Fernstraßen auf dem kleinen Lageplan');
  assert.doesNotMatch(small, /lod2|lod3/, 'keine Landstraßen und Wege auf dem kleinen Lageplan');
  assert.match(wiboMapHtml({ firms: [] }, { id: 'h' }), /map-rdleg[^>]*>.*Autobahn.*Fernstraße/);
});
