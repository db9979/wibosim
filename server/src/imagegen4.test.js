// Bildmodell, Stufe 3: Firmensitz-Fotos (imagegen.js Art „Firmensitze“, imageprompt.js hqPrompt). Je Firma ein Tagfoto zum
// aktuellen Zustand (seit 0.219 keine Nachtfotos), Spielerfirmen zuerst, nichts doppelt; ein Zustandswechsel bestellt ein neues
// Foto, die Rückkehr nutzt das gespeicherte ohne Anfrage; Verwerfen nimmt das Foto aus himg; geoView liefert himg; nie der
// Schlüssel. Beschreibung: kein Name, kein Kürzel, keine Region, kein Wetter, keine Nacht; Krise mit Gerüst, Baustelle mit
// Kran; feste Merkmale über alle Varianten gleich.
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
import { hqPrompt, hqLook, hqRef, hqParse, HQ_STYLES, HQ_SECTOR_EN, realHit } from './imageprompt.js';
import { geoView } from './geo.js';
import { SECTORS, COMPANIES } from './world.js';
import { REGIONS, ORTE } from '../public/js/art/geodata.js';
import { firmKind } from '../public/js/art/v3/firma.js';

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
      calls.push({ url: req.url, body });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: photoPng(1024, 576, (hue += 37) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, gens: () => calls.filter((c) => c.url === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-firmensitz-geheim-9876';
/** Spielwelt mit einer notierten Computerfirma (Hochhaus) und einer Spielerfirma */
function world(cfgOver = {}, model) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen4-')));
  const sent = [];
  const npc = { symbol: 'ALFA', kind: 'stock', name: 'Alfaweber Technik', sector: 'tech', price: 50, last: 50, shares: 1e8, employees: 7000, hq: 'Glanzburg', strat: { phase: 'reife' } };
  const pls = { symbol: 'PLAY', kind: 'stock', name: 'Spielfirma Blau', sector: 'logistics', price: 10, last: 10, shares: 1e6, employees: 80, firm: true };
  const pf = { symbol: 'PLAY', name: 'Spielfirma Blau', sector: 'logistics', status: 'listed', crisis: false, projects: [], growth: { long: [] }, sites: [] };
  const stocks = new Map([['ALFA', npc], ['PLAY', pls]]);
  const firm = { list: [pf], stockOf: (x) => stocks.get(x.symbol) };
  const g = { store, news: [], stocks, firm, metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 60, bildTimeoutSec: 20, bildNews: true, bildZeitung: true, bildFirmen: true, bildOrte: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m) });
  g.imagegen = gen;
  return { g, gen, cfg, sent, npc, pf, stocks };
}
const geoFirm = (g, sym) => geoView(g).firms.find((f) => f.sym === sym);

test('Firmensitze: ein Tagfoto je Firma, Spielerfirma vor Computerfirma, nichts doppelt', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m);
  const r = gen.onGeo();
  assert.equal(r.total, 2);
  assert.equal(r.queued, 2, 'ein Foto je Firma');
  const jobs = [gen.running, ...gen.queue].filter(Boolean).sort((a, b) => a.prio - b.prio || a.seq - b.seq);
  assert.deepEqual(jobs.map((j) => j.ref.split('|')[1]), ['PLAY', 'ALFA'], 'Spielerfirma zuerst');
  assert.equal(jobs[0].prio, PRIO.firmen);
  assert.equal(jobs[1].prio, PRIO.nachholen, 'Computerfirmen über den Vorrang des Nachholens');
  assert.ok(jobs.every((j) => hqParse(j.ref).tod === 'day'), 'nur Tagfotos');
  assert.equal(gen.onGeo().queued, 0, 'wartende Aufträge nicht doppelt');
  assert.equal(gen.backfill().queued, 0, 'Nachholen bestellt nichts doppelt');
  await gen.drain();
  assert.equal(m.gens().length, 2);
  assert.equal(new Set(m.gens().map((c) => c.body.prompt)).size, 2);
  for (const c of m.gens()) for (const w of ['ALFA', 'PLAY', 'Alfaweber', 'Spielfirma', 'Glanzburg']) assert.ok(!c.body.prompt.includes(w), `kein ${w}`);
  const r2 = gen.onGeo();
  assert.deepEqual([r2.queued, r2.open, r2.withPhoto], [0, 0, 2], 'danach alles da, keine neue Anfrage');
  const f = geoFirm(g, 'ALFA');
  assert.deepEqual(Object.keys(f.himg), ['day', 'w'], 'kein Nachtfoto');
  assert.match(f.himg.day, /^[0-9a-f]{64}\.jpg$/);
  assert.ok(gen.file(f.himg.day), 'Datei ausgeliefert');
  assert.ok(sent.some((x) => x.type === 'hqImg' && x.sym === 'PLAY' && x.himg.day), 'Rundruf hqImg');
  const st = gen.status();
  assert.deepEqual(st.firmen, { total: 2, withPhoto: 2 });
  const view = gen.adminView(60, 'firmen');
  assert.equal(view.gallery.length, 2);
  assert.ok(view.gallery.every((x) => x.kind === 'firmen' && x.kindLabel === 'Firmensitz' && x.current && x.inList));
  assert.equal(view.gallery.find((x) => x.ref.includes('ALFA')).title, 'Alfaweber Technik: Hochhaus');
  for (const s of [JSON.stringify(geoView(g)), JSON.stringify(gen.adminView()), JSON.stringify(st), JSON.stringify(sent), JSON.stringify(gen.diag())]) assert.ok(!s.includes(KEY), 'nie der Schlüssel');
});

test('Firmensitze: Zustandswechsel bestellt ein neues Foto, Rückkehr nutzt das alte ohne Anfrage', async () => {
  const m = await mockModel();
  const { g, gen, sent, npc } = world({}, m);
  gen.onGeo();
  await gen.drain();
  const before = { ...geoFirm(g, 'ALFA').himg };
  assert.ok(before.day && !before.night);
  // Krise: Zeichnung bis die neuen Fotos da sind
  npc.strat.phase = 'niedergang';
  assert.equal(geoFirm(g, 'ALFA').himg, undefined, 'Foto des alten Zustands gilt nicht mehr');
  const r = gen.onGeo();
  assert.equal(r.queued, 1);
  assert.deepEqual([gen.running, ...gen.queue].filter(Boolean).map((j) => j.ref), [hqRef({ sym: 'ALFA', stage: 3, crisis: true }, 'day')]);
  await gen.drain();
  assert.equal(m.gens().length, 3);
  assert.ok(/scaffolding/.test(m.gens().at(-1).body.prompt), 'Krise mit Gerüst');
  const krise = geoFirm(g, 'ALFA').himg;
  assert.ok(krise.day && krise.day !== before.day);
  // zurück: gespeicherte Fotos, keine Anfrage
  npc.strat.phase = 'reife';
  assert.deepEqual(geoFirm(g, 'ALFA').himg, before, 'sofort die alten Fotos');
  const n = sent.length;
  assert.equal(gen.onGeo().queued, 0);
  await gen.drain();
  assert.equal(m.gens().length, 3, 'keine neue Anfrage');
  assert.deepEqual(sent.slice(n).filter((x) => x.type === 'hqImg' && x.sym === 'ALFA').at(-1)?.himg, before, 'Rundruf mit den alten Fotos');
  // Baustelle (Spielerfirma mit Projekt): Kran
  g.firm.list[0].projects.push({ id: 'p1' });
  assert.equal(gen.onGeo().queued, 1);
  await gen.drain();
  assert.ok(/crane/.test(m.gens().at(-1).body.prompt), 'Baustelle mit Kran');
});

test('Firmensitze: Spielerfirma behält ihr Gebäude, bis das Foto zum neuen Zustand da ist; Computerfirmen nicht', async () => {
  const m = await mockModel();
  const { g, gen, cfg, npc, pf } = world({}, m);
  gen.onGeo(); await gen.drain();
  const own = geoFirm(g, 'PLAY').himg.day;
  gen.cfg = () => ({ ...cfg, bildPerHour: 0 });   // nichts Neues möglich
  pf.crisis = true; npc.strat.phase = 'niedergang';
  gen.onGeo();
  assert.equal(geoFirm(g, 'PLAY').himg.day, own, 'eigenes Gebäude bleibt');
  assert.equal(geoFirm(g, 'ALFA').himg?.day, undefined);
  assert.equal(gen.status().firmen.withPhoto, 0, 'gezählt wird nur das Foto zum Zustand');
  gen.cfg = () => cfg;
  gen.onGeo(); await gen.drain();
  const neu = geoFirm(g, 'PLAY').himg.day;
  assert.ok(neu && neu !== own, 'danach das passende');
  for (const x of [gen.status(), gen.firmImg?.() ?? {}]) assert.ok(!JSON.stringify(x).includes(KEY), 'Schlüssel nie in der Antwort');
});

test('Firmensitze: Verwerfen nimmt das Foto aus himg, ohne neu zu bestellen; Neu erzeugen ersetzt es', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m);
  gen.onGeo();
  await gen.drain();
  const f = geoFirm(g, 'ALFA');
  const row = gen.adminView(60, 'firmen').gallery.find((x) => x.file === f.himg.day);
  assert.ok(row);
  await gen.adminAct({ name: 'Admin' }, row.id, 'reject', 'Schrift im Bild');
  assert.equal(geoFirm(g, 'ALFA').himg, undefined);
  assert.deepEqual(sent.at(-1), { type: 'hqImg', sym: 'ALFA', himg: {} });
  assert.equal(gen.file(f.himg.day), null, 'Datei weg');
  assert.equal(gen.onGeo().queued, 0, 'verworfen: kein neuer Auftrag');
  const r = await gen.adminAct({ name: 'Admin' }, row.id, 'regen');
  assert.equal(r.queued, true);
  await gen.drain();
  const f3 = geoFirm(g, 'ALFA');
  assert.match(f3.himg.day, /^[0-9a-f]{64}\.jpg$/);
  assert.notEqual(f3.himg.day, f.himg.day);
  assert.ok(/Alternative composition/.test(m.gens().at(-1).body.prompt), 'andere Bildaufteilung');
});

test('Firmensitze: Budget mit Reserve, Schalter aus, Löschen nur bei Firmen, die es nicht mehr gibt', async () => {
  const m = await mockModel();
  const { g, gen, cfg, stocks } = world({ bildPerHour: 4 }, m);
  // 1 je Stunde, ein Viertel Reserve (aufgerundet 1): Spielerfirma darf 1, Computerfirma nichts aus dem Rest
  cfg.bildPerHour = 1;
  assert.equal(gen.onGeo().queued, 1);
  await gen.drain();
  cfg.bildPerHour = 60;
  gen.onGeo();
  await gen.drain();
  assert.equal(m.gens().length, 2);
  // Schalter aus: keine Fotos im Spiel, keine Aufträge
  cfg.bildFirmen = false;
  assert.equal(geoFirm(g, 'ALFA').himg, undefined);
  assert.equal(gen.onGeo().queued, 0);
  cfg.bildFirmen = true;
  // 30 Tage später bleiben die Fotos; von der Börse genommen → gelöscht
  gen.now = () => Date.now() + 40 * 86_400_000;
  gen.cleanup();
  assert.equal(gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'firmen' AND status = 'ok'").get().n, 2);
  stocks.get('ALFA').delisted = true;
  gen.cleanup();
  const refs = gen.db.prepare("SELECT ref FROM genimages WHERE kind = 'firmen'").all().map((r) => r.ref);
  assert.ok(refs.length === 1 && refs.every((x) => x.includes('|PLAY|')), 'nur noch die Spielerfirma');
});

// ---------------------------------------------------------------- Beschreibung
const SYMS = ['ALFA', 'NVLT', 'KRBH', 'X1', 'WIBO', 'NORD'];
const KINDS = ['garage', 'klein', 'buero', 'werk', 'turm', 'campus'];
const FORBIDDEN = [...Object.keys(REGIONS), ...Object.values(REGIONS).flatMap((r) => r.label.split(/\s+/)), ...Object.values(ORTE).flat(), ...COMPANIES.flatMap((c) => [c.name, c.symbol, c.hq].filter(Boolean))]
  .map((w) => String(w)).filter((w) => w.length >= 4);
const variants = (sym, sector, stage) => ['normal', 'krise', 'bau'].map((state) => ({ sym, sector, stage, crisis: state === 'krise', build: state === 'bau' }));

test('Firmensitz-Beschreibung: kein Name, Kürzel, keine Region, kein Wetter, keine echten Namen', () => {
  let n = 0;
  for (const sym of SYMS) for (const sector of Object.keys(SECTORS)) for (let stage = 0; stage <= 4; stage++) for (const f of variants(sym, sector, stage)) {
    const { prompt, ref, neutral } = hqPrompt(f);
    n++;
    assert.equal(neutral, false, `${ref} ohne Ersatz`);
    assert.equal(realHit(prompt), null, ref);
    assert.ok(!new RegExp(`\\b${sym}\\b`, 'i').test(prompt), `${ref}: kein Kürzel`);
    for (const w of FORBIDDEN) assert.ok(!prompt.toLowerCase().includes(w.toLowerCase()), `${ref}: ${w}`);
    assert.ok(!/\b(snow|rain|fog|storm)/i.test(prompt), `${ref}: kein Wetter`);
    assert.ok(!/\bnight|\bdusk|\bdawn|evening/i.test(prompt), `${ref}: nie Nacht`);
    assert.match(prompt, /in natural daylight/);
    assert.ok(!/blank [^.]* sign panel/.test(prompt), `${ref}: kein leeres Schildfeld`);
    assert.match(prompt, /no signs, plaques or empty panels/);
    assert.deepEqual(hqParse(ref), { sym, stage, state: f.crisis ? 'krise' : f.build ? 'bau' : 'normal', tod: 'day' });
    if (f.crisis) assert.match(prompt, /scaffolding/), assert.match(prompt, /dark/), assert.match(prompt, /empty/);
    if (f.build) assert.match(prompt, /crane/);
  }
  assert.ok(n > 1000);
  // auch mit tod 'night' (alte Aufrufe) ein Tagfoto
  assert.equal(hqPrompt({ sym: 'ALFA', sector: 'tech', stage: 3, tod: 'night' }).tod, 'day');
});

test('Firmensitz-Beschreibung: jede Bauform und Branche beschrieben, Merkmale über alle Varianten gleich', () => {
  const seen = new Set();
  for (const sector of Object.keys(SECTORS)) {
    assert.ok(HQ_SECTOR_EN[sector], `Branche ${sector}`);
    for (let stage = 0; stage <= 4; stage++) seen.add(firmKind({ stage, sector }));
  }
  assert.deepEqual([...seen].sort(), [...KINDS].sort());
  for (const k of KINDS) assert.ok(HQ_STYLES[k]?.length >= 6 && HQ_STYLES[k].every((x) => x.t.length > 20), `Bauform ${k}`);
  for (const sym of SYMS) for (const sector of ['tech', 'banks', 'industry']) for (let stage = 0; stage <= 4; stage++) {
    const look = hqLook(sym, sector, stage);
    const ps = variants(sym, sector, stage).map((f) => hqPrompt(f).prompt);
    for (const p of ps) {
      assert.ok(p.includes(look.building), 'gleiches Gebäude');
      assert.ok(p.includes(look.where), 'gleiche Umgebung');
      assert.ok(p.includes(look.camera), 'gleicher Standpunkt');
      assert.ok(p.includes(`details in ${look.brand}`), 'gleiche Firmenfarbe');
    }
    // Firmenfarbe hängt nur an der Firma, nicht an der Stufe
    assert.equal(look.brand, hqLook(sym, sector, 0).brand);
  }
  // Varianten unterscheiden sich
  const a = hqPrompt({ sym: 'ALFA', sector: 'tech', stage: 3, tod: 'day' }).prompt, b = hqPrompt({ sym: 'ALFA', sector: 'tech', stage: 3, tod: 'day' }, { variant: 1 }).prompt;
  assert.notEqual(a, b);
});
