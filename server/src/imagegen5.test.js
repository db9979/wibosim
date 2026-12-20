// Bildmodell, Stufe 4: Ortsbilder (imagegen.js Art „Orte“, imageprompt.js regionPrompt/townPrompt). Je Region drei
// Tagesansichten (18 Aufträge), je Stadt mit Firmensitz ein Ortsbild, Städte der Spielerfirmen zuerst, nichts doppelt;
// Verwerfen nimmt das Foto aus places; geoView liefert places; Löschen nur für Städte ohne Firmensitz; nie der Schlüssel.
// Beschreibung: kein Name einer Region oder Stadt, keine echten Namen, kein Wetter; drei verschiedene Ansichten; Hafenwörter
// für Hafenstädte.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import '../test/tmpclean.js';
import { freePort } from '../test/freeport.js';
import { Store } from './store.js';
import { ImageGen, PRIO } from './imagegen.js';
import { regionPrompt, townPrompt, townType, placeParse, regionRef, townRef, ORT_VIEWS, REGION_EN, TOWN_EN, realHit } from './imageprompt.js';
import { geoView } from './geo.js';
import { COMPANIES } from './world.js';
import { REGIONS, REGION_IDS, ORTE, DOERFER } from '../public/js/art/geodata.js';
import { SITZE } from '../public/js/art/places.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');

function photoPng(w = 1024, h = 576, hue = 200) {
  return new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="hsl(${hue},40%,55%)"/><rect x="${w * 0.3}" y="${h * 0.2}" width="${w * 0.4}" height="${h * 0.8}" fill="#3b4a5c"/></svg>`).render().asPng();
}

const servers = [];
async function mockModel() {
  const port = await freePort();
  const calls = [];
  let hue = 0;
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(Buffer.concat(parts).toString() || 'null'); } catch { /* egal */ }
      calls.push({ url: req.url, body, auth: req.headers.authorization ?? null });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: photoPng(1024, 576, (hue += 11) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, gens: () => calls.filter((c) => c.url === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-ortsbild-geheim-1357';
/** Spielwelt: Computerfirmen in Glanzburg (zweimal) und Zechenfeld, eine Spielerfirma in Ankerstedt */
function world(cfgOver = {}, model) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen5-')));
  const sent = [];
  const npc = (symbol, name, hq, sector) => ({ symbol, kind: 'stock', name, sector, price: 50, last: 50, shares: 1e8, employees: 7000, hq, strat: { phase: 'reife' } });
  const pls = { symbol: 'PLAY', kind: 'stock', name: 'Spielfirma Blau', sector: 'logistics', price: 10, last: 10, shares: 1e6, employees: 80, firm: true };
  const pf = { symbol: 'PLAY', name: 'Spielfirma Blau', sector: 'logistics', status: 'listed', hq: 'Ankerstedt', crisis: false, projects: [], growth: { long: [] }, sites: [] };
  const stocks = new Map([['ALFA', npc('ALFA', 'Alfaweber Technik', 'Glanzburg', 'tech')], ['BETA', npc('BETA', 'Betamann Bank', 'Glanzburg', 'banks')],
    ['ZECH', npc('ZECH', 'Zechenwerke', 'Zechenfeld', 'materials')], ['PLAY', pls]]);
  const firm = { list: [pf], stockOf: (x) => stocks.get(x.symbol) };
  const g = { store, news: [], stocks, firm, metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 120, bildTimeoutSec: 20, bildNews: true, bildZeitung: true, bildFirmen: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m) });
  g.imagegen = gen;
  return { g, gen, cfg, sent, stocks, pf };
}
const jobsOf = (gen) => [gen.running, ...gen.queue].filter(Boolean).filter((j) => j.kind === 'orte').sort((a, b) => a.prio - b.prio || a.seq - b.seq);

test('Orte: 18 Regionsansichten und je Firmensitz-Stadt ein Bild, Spielerstadt zuerst, nichts doppelt', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m);
  const r = gen.backfill();
  assert.deepEqual([r.orte.total, r.orte.queued], [21, 21], '18 Regionsansichten und 3 Städte');
  const jobs = jobsOf(gen);
  assert.equal(jobs.length, 21);
  assert.equal(jobs[0].ref, townRef('Ankerstedt'), 'Stadt der Spielerfirma zuerst');
  assert.equal(jobs[0].prio, PRIO.orte);
  const regionJobs = jobs.filter((j) => placeParse(j.ref).type === 'region');
  assert.equal(regionJobs.length, 18);
  assert.deepEqual(new Set(regionJobs.map((j) => j.ref)), new Set(REGION_IDS.flatMap((k) => ORT_VIEWS.map((v) => regionRef(k, v)))));
  assert.ok(regionJobs.every((j) => j.prio === PRIO.orte));
  assert.deepEqual(jobs.filter((j) => placeParse(j.ref).type === 'town').map((j) => j.ref).sort(), [townRef('Ankerstedt'), townRef('Glanzburg'), townRef('Zechenfeld')].sort(), 'nur Städte mit Firmensitz, Glanzburg nur einmal');
  assert.equal(jobs.find((j) => j.ref === townRef('Zechenfeld')).prio, PRIO.nachholen, 'übrige Städte mit dem Vorrang des Nachholens');
  assert.equal(gen.backfill().queued, 0, 'wartende Aufträge nicht doppelt');
  assert.equal(gen.onPlaces().queued, 0);
  await gen.drain();
  assert.equal(m.gens().length, 21);
  assert.equal(new Set(m.gens().map((c) => c.body.prompt)).size, 21, 'jede Beschreibung anders');
  const names = ['Ankerstedt', 'Glanzburg', 'Zechenfeld', 'Alfaweber', 'Spielfirma', 'PLAY', 'ALFA', ...REGION_IDS.map((k) => REGIONS[k].short)];
  for (const c of m.gens()) for (const w of names) assert.ok(!c.body.prompt.toLowerCase().includes(w.toLowerCase()), `kein ${w}`);
  const again = gen.backfill();
  assert.deepEqual([again.orte.queued, again.orte.open, again.orte.withPhoto], [0, 0, 21], 'danach alles da');
  // geoView: nur vorhandene Fotos
  const v = geoView(g);
  for (const k of REGION_IDS) for (const view of ORT_VIEWS) assert.match(v.places.regions[k][view], /^[0-9a-f]{64}\.jpg$/);
  assert.deepEqual(Object.keys(v.places.towns).sort(), ['Ankerstedt', 'Glanzburg', 'Zechenfeld']);
  assert.ok(gen.file(v.places.towns.Ankerstedt), 'Datei ausgeliefert');
  assert.ok(sent.some((x) => x.type === 'placeImg' && x.town === 'Ankerstedt' && x.file === v.places.towns.Ankerstedt), 'Rundruf placeImg (Stadt)');
  assert.ok(sent.some((x) => x.type === 'placeImg' && x.region === 'nordhafen' && x.view === 'wirtschaft' && x.file), 'Rundruf placeImg (Region)');
  assert.deepEqual(gen.status().orte, { total: 21, withPhoto: 21 });
  const view = gen.adminView(60, 'orte');
  assert.equal(view.gallery.length, 21);
  assert.ok(view.gallery.every((x) => x.kind === 'orte' && x.kindLabel === 'Ort' && x.current && x.inList));
  assert.equal(view.gallery.find((x) => x.ref === regionRef('kesselbach', 'wirtschaft')).title, 'Kesselbach: Wirtschaft');
  assert.equal(view.gallery.find((x) => x.ref === townRef('Ankerstedt')).title, 'Ankerstedt (Nordhafen)');
  // der Schlüssel geht nur als Bearer ans Modell, nie in Antworten
  assert.ok(m.gens().every((c) => c.auth === `Bearer ${KEY}`));
  for (const s of [JSON.stringify(v), JSON.stringify(gen.adminView()), JSON.stringify(gen.status()), JSON.stringify(sent), JSON.stringify(gen.diag()), JSON.stringify(r)]) assert.ok(!s.includes(KEY), 'nie der Schlüssel');
});

test('Orte: Zuordnung nach Neustart aus genimages, Verwerfen nimmt das Foto, Neu erzeugen ersetzt es', async () => {
  const m = await mockModel();
  const { g, gen, sent, cfg } = world({}, m);
  gen.backfill();
  await gen.drain();
  // Neustart: neuer Dienst auf derselben Datenbank kennt die Fotos ohne Anfrage
  const gen2 = new ImageGen({ game: g, cfg: () => cfg, broadcast: (x) => sent.push(x) });
  g.imagegen = gen2;
  const before = geoView(g).places;
  assert.equal(Object.keys(before.regions).length, 6);
  assert.equal(gen2.backfill().queued, 0, 'nichts neu bestellt');
  const row = gen2.adminView(60, 'orte').gallery.find((x) => x.ref === regionRef('oberwald', 'ort'));
  await gen2.adminAct({ name: 'Admin' }, row.id, 'reject', 'Schrift im Bild');
  const after1 = geoView(g).places;
  assert.equal(after1.regions.oberwald.ort, undefined);
  assert.equal(after1.regions.oberwald.landschaft, before.regions.oberwald.landschaft);
  assert.deepEqual(sent.at(-1), { type: 'placeImg', region: 'oberwald', view: 'ort', file: null });
  assert.equal(gen2.file(row.file), null, 'Datei weg');
  assert.equal(gen2.backfill().queued, 0, 'verworfen: kein neuer Auftrag');
  const trow = gen2.adminView(60, 'orte').gallery.find((x) => x.ref === townRef('Glanzburg'));
  await gen2.adminAct({ name: 'Admin' }, trow.id, 'reject');
  assert.equal(geoView(g).places.towns.Glanzburg, undefined);
  assert.deepEqual(sent.at(-1), { type: 'placeImg', town: 'Glanzburg', file: null });
  const r = await gen2.adminAct({ name: 'Admin' }, row.id, 'regen');
  assert.equal(r.queued, true);
  await gen2.drain();
  const nf = geoView(g).places.regions.oberwald.ort;
  assert.match(nf, /^[0-9a-f]{64}\.jpg$/);
  assert.notEqual(nf, row.file);
  assert.ok(/Alternative composition/.test(m.gens().at(-1).body.prompt), 'andere Kameraposition');
});

test('Orte: Budget mit Reserve, Schalter aus, Löschen nur für Städte ohne Firmensitz, Regionen bleiben', async () => {
  const m = await mockModel();
  const { g, gen, cfg, stocks, pf } = world({ bildPerHour: 8 }, m);
  // 8 je Stunde, 2 Reserve: Spielerstadt aus dem ganzen Budget, Rest (8 - 2 = 6) für Regionen und übrige Städte
  const r = gen.backfill();
  assert.equal(r.orte.queued, 6);
  assert.equal(jobsOf(gen)[0].ref, townRef('Ankerstedt'));
  await gen.drain();
  // Nachholen aus: nur die Spielerstadt würde bestellt (hat schon ein Foto)
  cfg.bildPerHour = 200; cfg.bildNachholen = false;
  assert.equal(gen.backfill().queued, 0);
  cfg.bildNachholen = true;
  gen.backfill();
  await gen.drain();
  assert.equal(m.gens().length, 21);
  // Schalter aus: keine Ortsbilder im Spiel, keine Aufträge
  cfg.bildOrte = false;
  assert.deepEqual(geoView(g).places, { regions: {}, towns: {} });
  assert.equal(gen.backfill().orte, undefined);
  cfg.bildOrte = true;
  // nach 40 Tagen bleibt alles; ohne Firma in Zechenfeld geht nur dessen Ortsbild
  gen.now = () => Date.now() + 40 * 86_400_000;
  gen.cleanup();
  assert.equal(gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'orte' AND status = 'ok'").get().n, 21);
  stocks.get('ZECH').delisted = true;
  gen.cleanup();
  const refs = gen.db.prepare("SELECT ref FROM genimages WHERE kind = 'orte'").all().map((x) => x.ref);
  assert.ok(!refs.includes(townRef('Zechenfeld')));
  assert.equal(refs.filter((x) => x.startsWith('ort|region|')).length, 18, 'Regionen bleiben');
  assert.deepEqual(Object.keys(geoView(g).places.towns).sort(), ['Ankerstedt', 'Glanzburg']);
  // ohne geladene Firmen wird nichts gelöscht
  stocks.clear(); pf.status = 'closed';
  gen.cleanup();
  assert.ok(gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'orte' AND ref LIKE 'ort|stadt|%'").get().n >= 2);
});

// ---------------------------------------------------------------- Beschreibung
const FORBIDDEN = [...Object.keys(REGIONS), ...Object.values(REGIONS).flatMap((r) => r.label.split(/[\s()-]+/)), ...Object.values(ORTE).flat(), ...DOERFER.map((d) => d.name),
  ...Object.keys(SITZE), ...COMPANIES.flatMap((c) => [c.name, c.symbol, c.hq].filter(Boolean)), 'Wiborien']
  .map((w) => String(w)).filter((w) => w.length >= 4)
  .map((w) => [w, new RegExp(`(?<![\\p{L}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu')]);
const WEATHER = /\b(snow\w*|rain\w*|fog\w*|storm\w*|thunder\w*|overcast|cloud\w*|mist\w*|drizzle|sunny|sunshine|sunset|sunrise|dusk|dawn|night)\b/i;
function clean(prompt, what) {
  assert.equal(realHit(prompt), null, `${what}: keine echten Namen`);
  for (const [w, re] of FORBIDDEN) assert.ok(!re.test(prompt), `${what}: ${w}`);
  assert.ok(!WEATHER.test(prompt), `${what}: kein Wetter (${prompt.match(WEATHER)?.[0]})`);
  assert.match(prompt, /in natural daylight/);
  assert.match(prompt, /No text, no letters/);
}

test('Ortsbild-Beschreibung: Regionen ohne Namen und Wetter, drei verschiedene Ansichten', () => {
  for (const k of REGION_IDS) {
    assert.ok(REGION_EN[k], k);
    const ps = ORT_VIEWS.map((v) => regionPrompt(k, v));
    for (const [i, p] of ps.entries()) {
      clean(p.prompt, `${k}/${ORT_VIEWS[i]}`);
      assert.equal(p.neutral, false);
      assert.equal(p.tod, 'day');
      assert.deepEqual(placeParse(p.ref), { type: 'region', region: k, view: ORT_VIEWS[i] });
      const v1 = regionPrompt(k, ORT_VIEWS[i], { variant: 1 });
      clean(v1.prompt, `${k}/${ORT_VIEWS[i]}/1`);
      assert.notEqual(v1.prompt, p.prompt);
    }
    assert.equal(new Set(ps.map((p) => p.prompt.split('.')[0])).size, 3, `${k}: drei verschiedene Ansichten`);
  }
  // Wirtschaft passt zur Region
  assert.match(regionPrompt('nordhafen', 'wirtschaft').prompt, /harbour|seaport|shipyard/);
  assert.match(regionPrompt('kesselbach', 'wirtschaft').prompt, /steelworks/);
  assert.match(regionPrompt('kesselbach', 'wirtschaft').prompt, /chemical plant/);
  assert.match(regionPrompt('talheim', 'wirtschaft').prompt, /vineyards/);
  assert.match(regionPrompt('oberwald', 'wirtschaft').prompt, /hydroelectric dam/);
  assert.match(regionPrompt('rotenmoor', 'wirtschaft').prompt, /solar parks/);
  assert.match(regionPrompt('wiborg', 'wirtschaft').prompt, /government quarter.*financial district/);
});

test('Ortsbild-Beschreibung: jede Firmensitz-Stadt ohne Namen und Wetter, Charakter aus Region und Name', () => {
  for (const [town, region] of Object.entries(SITZE)) {
    const p = townPrompt(town);
    clean(p.prompt, town);
    assert.equal(p.neutral, false, town);
    assert.ok(TOWN_EN[p.type], `${town}: ${p.type}`);
    assert.deepEqual(placeParse(p.ref), { type: 'town', town });
    assert.equal(townPrompt(town).prompt, p.prompt, 'fest');
    if (region === 'oberwald') assert.match(p.prompt, /mountain/, `${town}: Bergland`);
    if (region === 'nordhafen') assert.match(p.prompt, /coast/, `${town}: Küste`);
  }
  // Hafenwörter für Hafenstädte
  for (const town of ['Sternmünde', 'Gezeitenkoog', 'Seewindhaven', 'Schleusenhafen', 'Laugenhafen']) assert.match(townPrompt(town).prompt, /harbour/, town);
  assert.equal(townType('Sternmünde', 'nordhafen'), 'seehafen');
  assert.equal(townType('Laugenhafen', 'kesselbach'), 'flusshafen');
  assert.equal(townType('Zechenfeld', 'kesselbach'), 'zeche');
  assert.equal(townType('Klöppelgrund', 'oberwald'), 'berg');
  assert.match(townPrompt('Zechenfeld').prompt, /mining/);
  assert.ok(!/harbour/.test(townPrompt('Klöppelgrund').prompt));
});
