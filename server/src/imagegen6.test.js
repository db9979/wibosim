// Bildmodell, Firmensitze seit 0.219: nur noch ein Tagfoto je Firma und Zustand (Nachtfotos waren zu dunkel und zeigten, unabhängig
// erzeugt, ein anderes Gebäude), jede Firma mit eigenem Gebäude (imageprompt.js hqLook). Keine Nachtaufträge; alte Nachtfotos
// gelten als ersetzt (Bytes frei), stehen nicht mehr in himg und lassen sich nicht neu erzeugen; Tagfotos mit einer älteren
// Gebäudebeschreibung holt das Nachholen neu (geprüfte bleiben). Nie der Schlüssel in Antworten oder Rundrufen.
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
import { hqPrompt, hqLook, hqRef, sceneOf } from './imageprompt.js';
import { geoView } from './geo.js';
import { SECTORS } from './world.js';
import { firmKind } from '../public/js/art/v3/firma.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');

function photoPng(hue) {
  return new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="576"><rect width="1024" height="576" fill="hsl(${hue},40%,55%)"/><rect x="300" y="110" width="410" height="466" fill="#3b4a5c"/></svg>`).render().asPng();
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
      res.end(JSON.stringify({ data: [{ b64_json: photoPng((hue += 37) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, calls, gens: () => calls.filter((c) => c.url === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-firmensitz-tag-2468';
/** Spielwelt: eine notierte Computerfirma (Hochhaus) und eine Spielerfirma; ohne Ortsbilder */
function world(cfgOver = {}, model, store = null) {
  store ??= new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen6-')));
  const sent = [];
  const npc = { symbol: 'ALFA', kind: 'stock', name: 'Alfaweber Technik', sector: 'tech', price: 50, last: 50, shares: 1e8, employees: 7000, hq: 'Glanzburg', strat: { phase: 'reife' } };
  const pls = { symbol: 'PLAY', kind: 'stock', name: 'Spielfirma Blau', sector: 'logistics', price: 10, last: 10, shares: 1e6, employees: 80, firm: true };
  const pf = { symbol: 'PLAY', name: 'Spielfirma Blau', sector: 'logistics', status: 'listed', crisis: false, projects: [], growth: { long: [] }, sites: [] };
  const stocks = new Map([['ALFA', npc], ['PLAY', pls]]);
  const firm = { list: [pf], stockOf: (x) => stocks.get(x.symbol) };
  const g = { store, news: [], stocks, firm, metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 60, bildTimeoutSec: 20,
    bildNews: true, bildZeitung: true, bildFirmen: true, bildOrte: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m) });
  g.imagegen = gen;
  return { g, gen, cfg, sent, store };
}
const geoFirm = (g, sym) => geoView(g).firms.find((f) => f.sym === sym);
const rowsOf = (gen, ref) => gen.db.prepare("SELECT id, sha256, status, checkedBy, reason, prompt, bytes IS NOT NULL AS has FROM genimages WHERE kind = 'firmen' AND ref = ? ORDER BY id").all(ref);
const ALFA = { sym: 'ALFA', sector: 'tech', stage: 3 };

test('Firmensitze nur bei Tag: keine Nachtaufträge, himg ohne night, Beschreibung bei Tageslicht', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m);
  const r = gen.onGeo();
  assert.equal(r.queued, 2);
  await gen.drain();
  assert.equal(gen.onGeo().queued, 0, 'kein Nachtauftrag nach dem Tagfoto');
  assert.equal(gen.backfill().queued, 0);
  await gen.drain();
  assert.equal(m.gens().length, 2);
  for (const c of m.gens()) {
    assert.match(c.body.prompt, /in natural daylight/);
    assert.ok(!/\bnight\b|street lamps|lit warm/i.test(c.body.prompt), 'nie Nacht');
  }
  assert.equal(gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE ref LIKE '%|night'").get().n, 0);
  for (const sym of ['ALFA', 'PLAY']) assert.deepEqual(Object.keys(geoFirm(g, sym).himg), ['day', 'w']);
  assert.ok(sent.filter((x) => x.type === 'hqImg').every((x) => !('night' in x.himg)));
  assert.deepEqual(gen.status().firmen, { total: 2, withPhoto: 2 });
  for (const x of [geoView(g), gen.adminView(), gen.status(), sent, gen.diag()]) assert.ok(!JSON.stringify(x).includes(KEY), 'nie der Schlüssel');
});

test('alte Nachtfotos (vor 0.219): beim ersten Abgleich ersetzt, Bytes frei, nicht in himg, nicht neu erzeugbar', async () => {
  const m = await mockModel();
  const first = world({}, m);
  first.gen.onGeo();
  await first.gen.drain();
  // Nachtfotos wie vor 0.219 dazulegen (unabhängig erzeugt)
  const night = Buffer.from(first.gen.file(geoFirm(first.g, 'ALFA').himg.day));
  const ins = first.gen.db.prepare("INSERT INTO genimages (key, kind, ref, sha256, bytes, prompt, status, created, variant, tod) VALUES (?, 'firmen', ?, ?, ?, 'alt', 'ok', ?, 0, 'night')");
  for (const sym of ['ALFA', 'PLAY']) { const ref = hqRef(geoFirm(first.g, sym), 'night'); ins.run(`firmen|${ref}|0`, ref, 'e'.repeat(63) + (sym === 'ALFA' ? '1' : '2'), night, Date.now()); }
  // Neustart: neuer Bildmodell-Teil auf derselben Datenbank
  const { g, gen } = world({}, m, first.store);
  const r = gen.onGeo();
  assert.equal(r.queued, 0, 'keine Nachtaufträge');
  const rows = gen.db.prepare("SELECT status, reason, checkedBy, bytes IS NOT NULL AS has FROM genimages WHERE ref LIKE '%|night'").all();
  assert.equal(rows.length, 2);
  for (const x of rows) assert.deepEqual({ ...x }, { status: 'verworfen', reason: 'ersetzt', checkedBy: 'admin', has: 0 });
  assert.equal(gen.file(`${'e'.repeat(63)}1.jpg`), null);
  for (const sym of ['ALFA', 'PLAY']) assert.deepEqual(Object.keys(geoFirm(g, sym).himg), ['day', 'w']);
  const gal = gen.adminView(60, 'firmen').gallery;
  const n = gal.find((x) => x.ref.endsWith('|night'));
  assert.match(n.title, /Nachtfoto, nicht mehr im Spiel/);
  assert.equal(n.inList, false, 'kein „Neu erzeugen“');
  assert.equal(n.current, false);
  assert.ok(gal.filter((x) => x.ref.endsWith('|day')).every((x) => x.inList && x.current));
  await assert.rejects(gen.adminAct({ name: 'Admin' }, n.id, 'regen'), /Nachtfotos gibt es nicht mehr/);
  // alter Nachtauftrag in der Warteschlange (z. B. vor dem Neustart bestellt): fällt weg, ohne Anfrage
  const n0 = m.calls.length;
  const res = await gen.enqueue({ kind: 'firmen', ref: hqRef(ALFA, 'night') });
  assert.equal(res.ok, false);
  assert.equal(m.calls.length, n0);
});

test('Gebäude: Tagfoto mit älterer Beschreibung holt das Nachholen neu, geprüfte bleiben', async () => {
  const m = await mockModel();
  const { g, gen, cfg } = world({}, m);
  gen.onGeo();
  await gen.drain();
  cfg.bildNachholen = false;
  const before = geoFirm(g, 'ALFA').himg.day;
  // Beschreibung von früher: anderes Gebäude im ersten Satz (Glasblock in der Altstadt)
  const OLD = 'Press photo of the headquarters of a fictional company: a corporate high-rise headquarters of about thirty storeys, in a historic old town with half-timbered houses, in natural daylight. Rest.';
  gen.db.prepare("UPDATE genimages SET prompt = ? WHERE kind = 'firmen'").run(OLD);
  gen.db.prepare("UPDATE genimages SET checkedBy = 'admin' WHERE kind = 'firmen' AND ref = ?").run(hqRef(geoFirm(g, 'PLAY'), 'day'));
  assert.equal(gen.onGeo().queued, 0, 'ohne Nachholen nicht');
  cfg.bildNachholen = true;
  const r = gen.backfill();
  assert.equal(r.queued, 1, 'nur die ungeprüfte Computerfirma');
  assert.equal(r.firmen.refit, 1);
  const job = [gen.running, ...gen.queue].filter(Boolean)[0];
  assert.equal(job.ref, hqRef(ALFA, 'day'));
  assert.equal(job.prio, PRIO.nachholen);
  assert.equal(geoFirm(g, 'ALFA').himg.day, before, 'altes Foto sichtbar, bis das neue da ist');
  await gen.drain();
  const now = geoFirm(g, 'ALFA').himg.day;
  assert.notEqual(now, before);
  const rows = rowsOf(gen, hqRef(ALFA, 'day'));
  assert.equal(sceneOf(rows.find((x) => x.status === 'ok').prompt), sceneOf(hqPrompt(ALFA).prompt));
  assert.equal(rows.find((x) => `${x.sha256}.jpg` === before).reason, 'ersetzt');
  assert.equal(gen.backfill().queued, 0, 'danach nichts mehr');
  // knappes Budget: Nachbesserung nur aus dem Rest
  gen.db.prepare("UPDATE genimages SET prompt = ? WHERE kind = 'firmen' AND status = 'ok' AND ref = ?").run(OLD, hqRef(ALFA, 'day'));
  cfg.bildPerHour = 4;
  assert.equal(gen.backfill().queued, 0, 'Budget erschöpft (Reserve bleibt frei)');
});

test('Gebäude: Tagfoto mit leerer Schildtafel (vor 0.221.2) holt das Nachholen neu, das neue hat keine', async () => {
  const m = await mockModel();
  const { g, gen } = world({}, m);
  gen.onGeo();
  await gen.drain();
  const before = geoFirm(g, 'ALFA').himg.day;
  const ok = rowsOf(gen, hqRef(ALFA, 'day')).find((x) => x.status === 'ok');
  // gleiches Gebäude im ersten Satz, dahinter die alte Schildtafel
  gen.db.prepare("UPDATE genimages SET prompt = ? WHERE id = ?").run(`${sceneOf(ok.prompt)}. A blank deep blue sign panel next to the entrance with no lettering.`, ok.id);
  const r = gen.backfill();
  assert.equal(r.firmen.refit, 1);
  await gen.drain();
  assert.notEqual(geoFirm(g, 'ALFA').himg.day, before);
  const last = m.gens().at(-1).body.prompt;
  assert.ok(!/blank [^.]* sign panel/.test(last), 'keine leere Schildtafel');
  assert.match(last, /no signs, plaques or empty panels/);
  assert.equal(gen.backfill().queued, 0, 'danach nichts mehr');
});

// ---------------------------------------------------------------- Beschreibung: eigenes Gebäude je Firma
const SYMS = Array.from({ length: 20 }, (_, i) => `F${String.fromCharCode(65 + i)}${i * 7 % 10}X`);
const variants = (sym, sector, stage) => ['normal', 'krise', 'bau'].map((state) => ({ sym, sector, stage, crisis: state === 'krise', build: state === 'bau' }));

test('Gebäude: 20 Firmen derselben Bauform und Branche sehen deutlich verschieden aus', () => {
  for (const [sector, stage] of [['tech', 1], ['tech', 2], ['tech', 3], ['tech', 4], ['industry', 2], ['banks', 3], ['pharma', 0]]) {
    const looks = SYMS.map((s) => hqLook(s, sector, stage));
    const kind = firmKind({ stage, sector });
    const combos = new Set(looks.map((l) => `${l.style}|${l.material}|${l.fore}|${l.bg}`));
    const styles = new Set(looks.map((l) => l.style));
    const places = new Set(looks.map((l) => `${l.fore}|${l.bg}`));
    const cams = new Set(looks.map((l) => l.camera));
    assert.ok(combos.size >= 15, `${kind}: ${combos.size} Kombinationen`);
    assert.ok(styles.size >= 5, `${kind}: ${styles.size} Baustile`);
    assert.ok(places.size >= 6, `${kind}: ${places.size} Umgebungen`);
    assert.ok(cams.size >= 3, `${kind}: ${cams.size} Standpunkte`);
    assert.ok(new Set(looks.map((l) => l.building)).size >= 16, `${kind}: Gebäude`);
    // nicht mehr fast immer Altstadt mit Fachwerk
    assert.ok(looks.filter((l) => l.bg === 'altstadt').length <= 6, `${kind}: Altstadt zu oft`);
  }
});

test('Gebäude: alle Varianten einer Firma (normal, Krise, Baustelle, zweiter Versuch) teilen alle Merkmale', () => {
  for (const sym of SYMS.slice(0, 8)) for (const sector of Object.keys(SECTORS)) for (let stage = 0; stage <= 4; stage++) {
    const look = hqLook(sym, sector, stage);
    assert.deepEqual(hqLook(sym, sector, stage), look, 'fest');
    for (const f of variants(sym, sector, stage)) for (const variant of [0, 1]) {
      const p = hqPrompt(f, { variant }).prompt;
      for (const k of ['building', 'where', 'camera']) assert.ok(p.includes(look[k]), `${sym} ${sector} ${stage}: ${k}`);
      assert.ok(!/\.\s/.test(look.building + look.where + look.camera), 'kein Satzende im Gebäude (erster Satz = Gebäude)');
    }
    // erster Satz gleich für alle Fotos der Firma in dieser Stufe (auch Krise, Baustelle, zweiter Versuch)
    const day = sceneOf(hqPrompt({ sym, sector, stage }).prompt);
    assert.equal(sceneOf(hqPrompt({ sym, sector, stage, crisis: true }, { variant: 1 }).prompt), day);
    assert.ok(day.includes(look.building));
  }
});
