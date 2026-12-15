// Karte von Wiborien: Geografie stabil und stimmig (Regionen wie im Spiel, Städte in ihren Regionen, Pfaddaten
// unverändert), Zuordnung der Firmensitze fest, Ansicht „geo“ vollständig, Kartenbild gültig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const G = await import('../public/js/art/geopaths.js');
const { REGIONS, REGION_IDS, ORTE, DOERFER, regionOfHq, regionOfLabel, regionMood, regionVotes, hashStr } = await import('../public/js/art/geodata.js');
const { wiboMapSvg, wiboMapHtml, placeFirms, LAYERS, clampView, viewBoxOf, lodOf, regionView, ZOOM_MAX } = await import('../public/js/art/map.js');
const { settings } = await import('./settings.js');
const { REGIONS: SITE_REGIONS } = await import('./firmrules.js');
const { REGIONEN } = await import('./offtext/corpus/gemeinsam/lokal.js');
const { GROUPS } = await import('./population.js');
const { COMPANIES } = await import('./world.js');
Object.assign(settings.game, { rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };

test('Regionen wie im Spiel (Standorte der Spielerfirmen, Orte der Offline-Texte)', () => {
  assert.deepEqual(REGION_IDS, Object.keys(SITE_REGIONS));
  for (const k of REGION_IDS) {
    assert.equal(REGIONS[k].label, SITE_REGIONS[k].label, k);
    assert.deepEqual(ORTE[k], REGIONEN[k].orte, k);
    assert.equal(REGIONS[k].klima, REGIONEN[k].klima, k);
    const s = Object.values(REGIONS[k].mix).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(s - 1) < 1e-9, `Mischung ${k} summiert sich zu 1`);
    assert.deepEqual(Object.keys(REGIONS[k].mix).sort(), Object.keys(GROUPS).sort());
    assert.equal(regionOfLabel(SITE_REGIONS[k].label), k);
  }
});

test('Pfaddaten: erzeugt aus festem Startwert, Generator liefert dieselbe Datei', () => {
  const file = path.join(ROOT, 'public', 'js', 'art', 'geopaths.js');
  const before = fs.readFileSync(file, 'utf8');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wibo-geogen-'));
  try {
    // Generator in eine Kopie schreiben lassen: Skript mit umgebogenem Ziel ausführen
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'geogen.mjs'), 'utf8').replace("const OUT = path.join(ROOT, 'public', 'js', 'art', 'geopaths.js');", `const OUT = ${JSON.stringify(path.join(tmp, 'geopaths.js'))};`);
    fs.writeFileSync(path.join(tmp, 'gen.mjs'), src);
    const r = spawnSync(process.execPath, [path.join(tmp, 'gen.mjs')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(path.join(tmp, 'geopaths.js'), 'utf8'), before, 'geopaths.js passt nicht zum Generator (node scripts/geogen.mjs)');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.ok(before.length < 60_000, 'Pfaddaten klein');
  assert.equal(hashStr(G.OUTLINE_D) > 0, true);
});

test('Geometrie: Städte, Beschriftungen und Firmenplätze liegen in ihrer Region; Regionen getrennt', () => {
  for (const c of G.CITIES) assert.ok(inside([c.x, c.y], G.REGION_POLY[c.region]), `${c.name} in ${c.region}`);
  for (const c of G.CITIES) assert.ok(ORTE[c.region].includes(c.name), `${c.name} ist ein Ort der Region`);
  for (const k of REGION_IDS) {
    assert.ok(inside(G.LABEL_AT[k], G.REGION_POLY[k]), `Beschriftung ${k}`);
    assert.ok(G.SLOTS[k].length >= 25, `genug Firmenplätze in ${k}`);
    for (const p of G.SLOTS[k]) {
      assert.ok(inside(p, G.REGION_POLY[k]), `Platz in ${k}`);
      for (const o of REGION_IDS) if (o !== k) assert.ok(!inside(p, G.REGION_POLY[o]), `Platz von ${k} nicht in ${o}`);
    }
    assert.match(G.REGION_D[k], /^M[\d. L]+Z$/);
  }
  assert.ok(G.CITIES.some((c) => c.size === 3 && c.name === 'Wiborg'), 'Hauptstadt');
});

test('Dörfer der gezoomten Karte: in ihrer Region, eindeutig, nicht auf Städten', () => {
  const names = new Set([...G.CITIES.map((c) => c.name)]);
  for (const d of DOERFER) {
    assert.ok(inside([d.x, d.y], G.REGION_POLY[d.region]), `${d.name} in ${d.region}`);
    assert.ok(!names.has(d.name), `${d.name} doppelt`);
    names.add(d.name);
    assert.ok(d.lod === 2 || d.lod === 3);
    for (const c of G.CITIES) assert.ok(Math.hypot(c.x - d.x, c.y - d.y) > 30, `${d.name} zu nah an ${c.name}`);
  }
  // alle Orte der Offline-Texte stehen auf der Karte (als Stadt oder als Ort ab Zoomstufe 2)
  for (const k of REGION_IDS) for (const o of ORTE[k]) assert.ok(names.has(o), `${o} fehlt auf der Karte`);
});

test('Zoom: Ausschnitt begrenzt, viewBox, Detailstufen, Gegenskalierung im SVG', () => {
  assert.equal(viewBoxOf(null), '0 0 1000 760');
  assert.deepEqual(clampView({ z: 0.3, cx: -50, cy: 9999 }), { z: 1, cx: 500, cy: 380 });
  const v = clampView({ z: 9, cx: 0, cy: 0 });
  assert.equal(v.z, ZOOM_MAX);
  assert.equal(viewBoxOf(v), '0 0 250 190', 'am Rand bleibt der Ausschnitt in der Karte');
  assert.equal(viewBoxOf({ z: 2, cx: 500, cy: 380 }), '250 190 500 380');
  assert.deepEqual([lodOf(1), lodOf(2), lodOf(3.5)], [1, 2, 3]);
  const r = regionView('oberwald', 2);
  assert.equal(r.z, 2);
  const svg = wiboMapSvg({ firms: [] }, { id: 'z', layer: 'firmen', view: { z: 3, cx: 500, cy: 380 } });
  assert.match(svg, /viewBox="333\.33 253\.33 333\.33 253\.33"/);
  assert.match(svg, /class="map-svg zoomable l2 l3"/);
  assert.match(svg, /--iz:0\.333/);
  assert.match(svg, /class="map-city vil mk lod3"/);
  assert.match(svg, /class="map-rd minor lod2"/);
  assert.match(svg, /class="map-rd mw"/);
  const html = wiboMapHtml({ firms: [], mood: Object.fromEntries(REGION_IDS.map((k, i) => [k, 40 + i])) }, { id: 'h', layers: ['stimmung'] }, {});
  assert.match(html, /<wibo-karte class="map-frame" data-map="h" tabindex="0"/);
  for (const z of ['in', 'out', 'reset']) assert.match(html, new RegExp(`data-zoom="${z}" aria-label="[^"]+"`));
  assert.equal((html.match(/class="map-rk/g) ?? []).length, 6, 'Übersicht mit allen Regionen');
  assert.match(html, /data-reg="rotenmoor" aria-label="Rotenmoor-Ebene: 45/);
  assert.doesNotMatch(html, /map-panel/);
});

test('Firmensitz → Region: fest, Orte aus Wiborien direkt, alle Regionen belegt', () => {
  assert.equal(regionOfHq('Talheim', 'banks'), 'talheim');
  assert.equal(regionOfHq('Nordhafen', 'tech'), 'nordhafen');
  assert.equal(regionOfHq('Sankt Algis'), 'oberwald');
  const a = COMPANIES.map((c) => regionOfHq(c.hq, c.sector));
  assert.deepEqual(a, COMPANIES.map((c) => regionOfHq(c.hq, c.sector)), 'deterministisch');
  for (const k of REGION_IDS) assert.ok(a.includes(k), `Region ${k} hat Firmen`);
});

test('Stimmung und Wahl je Region', () => {
  const groups = Object.entries(GROUPS).map(([id, g]) => ({ id, share: g.share, mood: id === 'land' ? 20 : id === 'jung' ? 80 : 50 }));
  const m = regionMood(groups);
  assert.ok(m.rotenmoor < m.wiborg, 'Landbevölkerung unzufrieden → Rotenmoor schlechter als die Hauptstadt');
  for (const v of Object.values(m)) assert.ok(v >= 0 && v <= 100);
  const shares = { wvp: 0.3, suw: 0.25, ga: 0.15, bb: 0.12, lmp: 0.1 };
  const aff = Object.fromEntries(Object.entries(GROUPS).map(([k, g]) => [k, g.parties]));
  const r = regionVotes(shares, aff);
  for (const k of REGION_IDS) assert.ok(Math.abs(Object.values(r[k]).reduce((a, b) => a + b, 0) - 0.92) < 0.01, `Summe wie im Land (${k})`);
  assert.ok(r.rotenmoor.bb > r.wiborg.bb, 'Bauernpartei stärker auf dem Land');
  assert.ok(r.wiborg.ga > r.rotenmoor.ga, 'Junge Partei stärker in der Hauptstadt');
});

test('Kartenbild: gültiges SVG je Ebene, Regionen bedienbar, kompakter Lageplan', () => {
  const firms = COMPANIES.slice(0, 40).map((c, i) => ({ sym: c.symbol, name: c.name, sector: c.sector, mcap: c.price * c.shares, region: regionOfHq(c.hq, c.sector), player: i === 3, status: 'startup' }));
  const data = { firms, mood: Object.fromEntries(REGION_IDS.map((k, i) => [k, 30 + i * 8])), protests: { kesselbach: [{ kind: 'strike', title: 'Warnstreik', day: 1 }] },
    election: { source: 'umfrage', national: { a: 0.6, b: 0.4 }, regions: Object.fromEntries(REGION_IDS.map((k) => [k, { a: 0.55, b: 0.45 }])), parties: [{ id: 'a', short: 'A', color: '#cc3333' }, { id: 'b', short: 'B', color: '#3355cc' }] },
    energy: { index: 104, regions: Object.fromEntries(REGION_IDS.map((k) => [k, { cost: 1, energy: 1 }])) }, weather: Object.fromEntries(REGION_IDS.map((k) => [k, { art: 'regnerisch', adj: 'verregnet', temp: 4 }])) };
  const placed = placeFirms(firms);
  assert.equal(new Set(placed.map((f) => `${f.x},${f.y}`)).size, placed.length, 'keine zwei Firmen auf demselben Platz');
  for (const l of Object.keys(LAYERS)) {
    const svg = wiboMapSvg(data, { id: 't', layer: l });
    assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
    assert.equal((svg.match(/<svg/g) ?? []).length, (svg.match(/<\/svg>/g) ?? []).length);
    assert.equal((svg.match(/class="map-reg/g) ?? []).length, 6);
    assert.equal((svg.match(/tabindex="0"/g) ?? []).length, 6, 'Regionen per Tastatur erreichbar');
    assert.doesNotMatch(svg, /undefined|NaN/);
    assert.ok(svg.length < 80_000, `Karte klein (${l}: ${svg.length})`);
  }
  assert.match(wiboMapSvg(data, { layer: 'firmen' }), /data-act="firmPub" data-sym="/);
  assert.match(wiboMapSvg(data, { layer: 'stimmung' }), /map-protest/);
  const html = wiboMapHtml(data, { id: 'x', layers: ['wahl', 'firmen'] }, { layer: 'firmen', sel: 'kesselbach' });
  assert.match(html, /aria-pressed="true">Firmensitze/);
  assert.match(html, /map-panel open/);
  assert.match(html, /Kesselbacher Industriegürtel/);
  const loc = wiboMapSvg(data, { compact: true, sites: ['nordhafen', 'talheim'] });
  assert.match(loc, /role="img"/);
  assert.doesNotMatch(loc, /tabindex/);
  assert.equal((loc.match(/class="map-pin"/g) ?? []).length, 2);
});

test('Ansicht „geo“ aus einem frischen Spiel', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibo-geo-'));
  try {
    const { Store } = await import('./store.js');
    const { Game } = await import('./game.js');
    const { geoView } = await import('./geo.js');
    const g = new Game({ store: new Store(dir) });
    const t0 = performance.now();
    const v = geoView(g);
    assert.ok(performance.now() - t0 < 200, 'schnell');
    assert.ok(v.firms.length >= 40);
    for (const f of v.firms) { assert.ok(REGIONS[f.region], f.sym); assert.ok(f.stage >= 0 && f.stage <= 4); assert.ok(Number.isFinite(f.mcap)); }
    assert.ok(v.election?.regions?.wiborg, 'Wahl je Region');
    assert.ok(v.weather?.oberwald?.art, 'Wetter je Region');
    assert.deepEqual(Object.keys(v.energy.regions), REGION_IDS);
    assert.deepEqual(geoView(g).firms, v.firms, 'gleiche Daten, gleiche Ansicht');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
