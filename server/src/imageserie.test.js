// Bildserie der Spielerfirmen und Produktbilder (imageserie.js, imagefirm.js) und große Fassung der Firmenbilder
// (imageconv.js): feste Merkmale je Firma, nur Wörterbuchtext, Produktart passend zum Produkt und je Produkt verschieden,
// Größen ohne Hochrechnen, Ausweichen bei abgelehnter Größe, alte Fotos bleiben und werden ersetzt, Pflege, alte Datenbank.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import '../test/tmpclean.js';
import { freePort } from '../test/freeport.js';
import { Store } from './store.js';
import { ImageGen } from './imagegen.js';
import { convert, convertAsync, shrink, OUT_W, OUT_H } from './imageconv.js';
import { realHit, SUFFIX, DARK_RE, hqPrompt } from './imageprompt.js';
import { FS_SECTOR } from './imagefirm.js';
import { SERIES, PRODUCTS, LOOKS, colorWord, firmLook, serieRef, serieParse, seriePrompt, prodRef, prodParse, prodPrompt, prodRefs, prodKindOf } from './imageserie.js';
import { projectName } from './firmrules.js';
import { inspectImage } from './images.js';
import { SECTORS } from './world.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const png = (w = 1664, h = 928, hue = 200) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="hsl(${hue},35%,55%)"/><circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 5}" fill="#3b4a5c"/></svg>`).render().asPng();

const servers = [];
/** Schein-Endpunkt; opt.refuse(size): HTTP-Status zum Ablehnen, opt.size: feste Bildgröße, sonst die angefragte */
async function mockModel(opt = {}) {
  const port = await freePort(), calls = [];
  let hue = 0;
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(parts).toString() || 'null');
      calls.push(body);
      const no = opt.refuse?.(body.size);
      if (no) { res.writeHead(no); res.end('size not supported'); return; }
      const [w, h] = opt.size ?? body.size.split('x').map(Number);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: png(w, h, (hue += 31) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, calls };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const PRODS = [
  { id: 'a1b2c3', name: 'Siemens Superzahn', code: 'Zahngetriebe', named: true, desc: 'geheimer Spielertext' },
  { id: 'd4e5f6', name: 'Stahlroboter', code: 'Stahlroboter' },
  { id: '0a0b0c', name: 'Hebelgetriebe', code: 'Hebelgetriebe' },
];
function world(cfgOver = {}, model = null, now = () => Date.now(), dir = null) {
  const store = new Store(dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-serie-'))), sent = [];
  const x = { symbol: 'KORN', name: 'Tesla Kornfeld Werke', sector: 'industry', status: 'startup', desc: 'Spielertext', hq: 'Wiborg', crisis: false, projects: [], growth: { tier: 1, long: [] }, sites: [], products: structuredClone(PRODS) };
  const stocks = new Map([['KORN', { symbol: 'KORN', kind: 'stock', name: x.name, sector: x.sector, price: 10, last: 10, shares: 1e6, employees: 80, firm: true, hq: x.hq }],
    ['NPCA', { symbol: 'NPCA', kind: 'stock', name: 'Talbrück Energie', sector: 'energy', price: 10, last: 10, shares: 1e6, employees: 900, hq: 'Wiborg' }]]);
  const g = { store, news: [], stocks, firm: { list: [x], stockOf: (y) => stocks.get(y.symbol) }, metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: 'sk-serie-geheim', bildSize: '1024x576', bildFirmSize: '1664x928', bildPerHour: 600, bildTimeoutSec: 20,
    bildNews: false, bildZeitung: false, bildFirmen: false, bildOrte: false, bildPersonen: false, bildSzenen: false, bildMotive: false, bildFirmSzenen: true, bildFirmSzenenAnteil: 100, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m), now });
  g.imagegen = gen;
  return { g, gen, cfg, sent, x, store };
}
const clean = (p, what) => {
  assert.ok(p && !p.neutral, `${what}: eigene Beschreibung`);
  assert.equal(realHit(p.prompt), null, `${what}: kein echter Name`);
  const own = p.prompt.replace(SUFFIX, '');
  assert.ok(p.prompt.endsWith(SUFFIX) && p.prompt.length < 2300, `${what}: ${p.prompt.length} Zeichen`);
  assert.ok(!DARK_RE.test(own) && !/\b(rain|snow|fog|storm|thunder|night)\b/i.test(own), `${what}: Tag, kein Wetter`);
  assert.ok(!/undefined|null|\$\{|[äöüßÄÖÜ]/.test(own), `${what}: vollständig und englisch`);
};

test('Serie: Merkmale der Firma in allen Bildern gleich, zwischen Firmen verschieden, nur Wörterbuchtext', () => {
  const syms = ['KORN', 'HANS', 'MUEL', 'WERF', 'TALB', 'OSTA', 'LIND', 'BERG'];
  for (const sector of Object.keys(FS_SECTOR)) for (const sym of syms) for (let st = 0; st < 5; st++) for (const m of SERIES) {
    const ref = serieRef(sym, st, m);
    assert.deepEqual(serieParse(ref), { sym, stage: st, motif: m });
    clean(seriePrompt(ref, { sym, sector }), ref);
  }
  const f = { sym: 'KORN', sector: 'industry', stage: 2, name: 'Siemens Kornfeld', desc: 'Spielertext', mark: null }, L = firmLook(f);
  assert.deepEqual(firmLook(f), L, 'stabil');
  const all = SERIES.map((m) => seriePrompt(serieRef('KORN', 2, m), f).prompt);
  for (const p of all) {
    for (const k of ['brand', 'inner', 'light', 'tone', 'cam']) assert.ok(p.includes(L[k]), `${k}: ${L[k]}`);
    assert.ok(!/Siemens|Kornfeld|KORN|Spielertext/.test(p), 'kein Name, kein Kürzel, kein Spielertext');
  }
  assert.equal(new Set(all).size, SERIES.length);
  const hq = hqPrompt({ ...f, look: L }).prompt;
  assert.ok(hq.includes(L.brand) && hq.includes(L.tone), 'Gebäude in derselben Farbe und Stimmung');
  assert.ok(new Set(syms.map((sym) => JSON.stringify(firmLook({ sym, sector: 'industry', stage: 2 })))).size >= 7, 'Firmen unterscheiden sich');
  assert.equal(seriePrompt(serieRef('HANS', 2, 'halle'), f), null, 'fremde Kennung');
  for (const bad of ['firmserie|KORN|5|halle', 'firmserie|KORN|1|hv', 'firmserie|K RN|1|halle', '']) assert.equal(serieParse(bad), null);
  // Farbe der Bildmarke in Worten
  assert.deepEqual(['#1d4ed8', '#c2410c', '#15803d', '#6b7280', '#7f1d1d', 'rot'].map(colorWord), ['deep blue', 'burnt orange', 'forest green', 'silver grey', 'burgundy', null]);
});

test('Produktbilder: Art passt zum Produkt, jedes Produkt der Firma sieht anders aus, Name nur zur Auswahl', () => {
  for (const [sector, kinds] of Object.entries(PRODUCTS)) for (const [kind, [label, , pics]] of Object.entries(kinds)) {
    assert.ok(label && pics.length === 3);
    for (let l = 0; l < LOOKS; l++) clean(prodPrompt(prodRef('KORN', sector, kind, l, 'a1'), { sym: 'KORN', sector }), `${sector}.${kind}.${l}`);
  }
  for (const k of Object.keys(SECTORS)) assert.ok(PRODUCTS[k], `Branche ${k}`);
  // jeder Projektname, den das Spiel vergibt, führt zu einer Art (Pharma: Wirkstoffkürzel, Art aus der Kennung)
  let i = 0;
  const rnd = () => ((i = (i * 7919 + 104729) % 1000003) / 1000003);
  for (const k of Object.keys(PRODUCTS)) if (k !== 'pharma') for (let n = 0; n < 60; n++) { const name = projectName(k, rnd); assert.ok(prodKindOf(k, name), `${k}: ${name}`); }
  const cases = [['industry', 'Zahnroboter', 'roboter'], ['industry', 'Stahlgetriebe', 'getriebe'], ['energy', 'Glutspeicher', 'waerme'], ['energy', 'Stromspeicher', 'akku'], ['energy', 'Windkraftwerk', 'wind'], ['energy', 'Stromkraftwerk', 'kraftwerk'],
    ['auto', 'Voltladesäule', 'laden'], ['consumer', 'Frischbox', 'frisch'], ['consumer', 'Heimlinie', 'haushalt'], ['logistics', 'Hafendrohne', 'drohne'], ['media', 'Kanalapp', 'app'], ['tech', 'Novachip', 'chip'], ['banks', 'Kontozahlung', 'zahlung'], ['realestate', 'Giebelsiedlung', 'siedlung']];
  for (const [s, n, k] of cases) assert.equal(prodKindOf(s, n), k, n);
  const f = { sym: 'KORN', sector: 'industry' };
  const rs = prodRefs(f, PRODS), ps = rs.map((r) => prodParse(r.ref));
  assert.deepEqual(ps.map((p) => p.kind), ['getriebe', 'roboter', 'getriebe']);
  assert.notEqual(ps[0].look % 3, ps[2].look % 3, 'zwei Getriebe, zwei verschiedene Bilder');
  assert.ok(rs.every((r) => !/Siemens|Zahn|geheim/.test(prodPrompt(r.ref, f).prompt)));
  // vier gleiche Produkte: alle verschieden; vorhandene Fassung bleibt, wenn eins vom Markt geht
  const four = ['p1', 'p2', 'p3', 'p4'].map((id) => ({ id, name: 'Hebelgetriebe', code: 'Hebelgetriebe' })), r4 = prodRefs(f, four);
  assert.equal(new Set(r4.map((r) => prodPrompt(r.ref, f).prompt.split('. ')[0])).size, 4);
  assert.deepEqual(prodRefs(f, four.slice(1), r4.map((r) => r.ref)), r4.slice(1));
  // Pharma ohne Hinweis im Namen: verschiedene Arten
  const ph = prodRefs({ sym: 'KORN', sector: 'pharma' }, ['x1', 'x2', 'x3'].map((id) => ({ id, name: 'Wirkstoff WX-123', code: 'Wirkstoff WX-123' })));
  assert.equal(new Set(ph.map((r) => prodParse(r.ref).kind)).size, 3);
});

test('Umrechnen: breite, hohe und kleine Vorlagen; große Fassung nie hochgerechnet, kleine dazu', async () => {
  for (const [w, h, W, small] of [[1664, 928, 1600, true], [3000, 1000, 1600, true], [900, 1600, 900, false], [1024, 576, 1024, true], [1000, 1000, 1000, true], [1360, 768, 1360, true]]) {
    const r = await convertAsync(png(w, h), { big: true });
    assert.equal(r.w, W, `${w} × ${h}`);
    const i = inspectImage(r.jpg, { maxBytes: 5e6 });
    assert.deepEqual([i.w, i.h, i.mime], [W, Math.round((W * 9) / 16), 'image/jpeg']);
    assert.equal(!!r.small, small);
    if (small) { const s = inspectImage(r.small, { maxBytes: 5e6 }); assert.deepEqual([s.w, s.h], [800, 450]); assert.ok(r.small.length < r.jpg.length); }
  }
  await assert.rejects(convertAsync(png(512, 512), { big: true }), /zu klein \(512×512\)/);
  await assert.rejects(convertAsync(Buffer.from('kein Bild')), /./);
  const n = convert(png(1664, 928));
  assert.deepEqual([n.w, n.h, n.small], [OUT_W, OUT_H, undefined], 'übrige Arten wie bisher');
  // Verkleinern mittelt: Schachbrett wird gleichmäßig grau
  const px = Buffer.alloc(8 * 8 * 4, 255);
  for (let i = 0; i < 64; i++) if ((i + (i >> 3)) % 2) px.fill(0, i * 4, i * 4 + 3);
  assert.ok(shrink(px, 8, 8, 4, 4).every((v, i) => i % 4 === 3 || Math.abs(v - 127.5) <= 1));
});

test('Bestellen: große Größe, kleine Fassung ausgeliefert, Ansicht mit Serie und Produkten, nie Spielertext', async () => {
  const m = await mockModel(), { gen, sent } = world({}, m);
  gen.backfill(); await gen.drain();
  assert.equal(m.calls.length, 4 + 3 + 2, 'vier Serienbilder, drei Produkte, zwei gemeinsame');
  assert.ok(m.calls.every((c) => c.size === '1664x928' && !/Siemens|Tesla|Kornfeld|KORN|Zahn|Spielertext|geheim/.test(c.prompt)));
  const v = gen.fsc.view('KORN');
  assert.deepEqual(Object.keys(v.products), PRODS.map((p) => p.id));
  assert.deepEqual(Object.values(v.products).map((p) => p.label), ['Getriebe', 'Industrieroboter', 'Getriebe']);
  const files = Object.values(v.products).map((p) => v.map[p.refs[0]]);
  assert.equal(new Set(files).size, 3);
  for (const x of files) {
    assert.equal(v.w[x], 1600);
    assert.equal(inspectImage(gen.file(x).data ?? gen.file(x), { maxBytes: 5e6 }).w, 1600);
    const s = gen.file(x, { small: true });
    assert.equal(inspectImage(s.data ?? s, { maxBytes: 5e6 }).w, 800);
  }
  assert.ok(sent.filter((x) => x.type === 'firmSceneImg').every((x) => x.w === 1600));
  assert.equal(gen.fsc.view().map[serieRef('KORN', 2, 'halle')], undefined, 'Gesamtliste ohne die Bilder einzelner Firmen');
  // Verwerfen löscht beide Fassungen
  const row = gen.db.prepare("SELECT id, sha256 FROM genimages WHERE ref = ?").get(v.scenes.halle[0]);
  await gen.adminAct({ name: 'Admin' }, row.id, 'reject', 'Hände');
  assert.deepEqual({ ...gen.db.prepare('SELECT bytes, thumb FROM genimages WHERE id = ?').get(row.id) }, { bytes: null, thumb: null });
  assert.equal(gen.file(`${row.sha256}.jpg`, { small: true }), null);
});

test('Größe abgelehnt: Ausweichen auf die gewöhnliche, einen Tag lang, ohne Fehlerpause', async () => {
  let t = Date.UTC(2026, 11, 20, 9);
  const m = await mockModel({ refuse: (s) => (s === '1664x928' ? 400 : 0) }), { gen } = world({}, m, () => t);
  gen.backfill(); await gen.drain();
  assert.equal(m.calls.filter((c) => c.size === '1664x928').length, 1, 'nur ein vergeblicher Versuch');
  assert.equal(gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE status = 'ok' AND w = 1024").get().n, 9);
  assert.ok(gen.status().bigOffUntil > t && !gen.bigOn() && !gen.breakerOpen());
  t += 24 * 3_600_000 + 1;
  assert.ok(gen.bigOn());
  // Endpunkt ganz gestört: es lag nicht an der Größe
  const m2 = await mockModel({ refuse: () => 500 }), w2 = world({}, m2);
  w2.gen.backfill(); await w2.gen.drain();
  assert.equal(w2.gen.bigOff, 0);
});

test('Alte Datenbank: Spalten kommen dazu, alte Fotos bleiben gültig und werden zuletzt ersetzt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-serie-alt-'));
  { const w0 = world({}, null, Date.now, dir); w0.store.db?.close?.(); w0.store.close?.(); }
  const file = fs.readdirSync(dir).find((x) => /\.(db|sqlite)$/.test(x));
  const db = new DatabaseSync(path.join(dir, file));
  db.exec(`DROP TABLE genimages; CREATE TABLE genimages (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT, sha256 TEXT, bytes BLOB, prompt TEXT NOT NULL, status TEXT NOT NULL, checkedBy TEXT, reason TEXT, created INTEGER NOT NULL, ms INTEGER, variant INTEGER NOT NULL DEFAULT 0, tod TEXT)`);
  const ins = db.prepare("INSERT INTO genimages (key, kind, ref, sha256, bytes, prompt, status, created) VALUES ('k', ?, ?, ?, ?, ?, 'ok', 1)");
  const jpg = convert(png(1024, 576)).jpg;
  const hq = (f) => hqPrompt(f).prompt;
  ins.run('firmen', 'firma|NPCA|2|normal|day', 'b'.repeat(64), jpg, '');
  ins.run('firmszenen', 'firmszene|industry|2|halle|0', 'c'.repeat(64), jpg, '');
  ins.run('firmszenen', 'firmszene|industry|2|halle|1', 'd'.repeat(64), jpg, '');
  db.close();
  const m = await mockModel(), { gen } = world({ bildFirmen: true, bildNachholen: true, bildBackfill: true }, m, Date.now, dir);
  const v = gen.fsc.view('KORN');
  assert.match(v.map[v.scenes.halle.at(-1)] ?? '', /^[cd]{64}\.jpg$/, 'gemeinsames altes Foto gilt, bis das eigene da ist');
  assert.equal(v.w[v.map[v.scenes.halle.at(-1)]], undefined, 'Breite unbekannt');
  assert.ok(gen.file(`${'c'.repeat(64)}.jpg`, { small: true }), 'ohne kleine Fassung kommt das Foto selbst');
  gen.db.prepare("UPDATE genimages SET prompt = ? WHERE kind = 'firmen'").run(hq({ sym: 'NPCA', sector: 'energy', stage: Number(gen.db.prepare("SELECT ref FROM genimages WHERE kind = 'firmen'").get().ref.split('|')[2]) }));
  gen.backfill({ force: true }); await gen.drain();
  gen.backfill({ force: true }); await gen.drain();
  assert.ok(gen.fsc.view('KORN').map[serieRef('KORN', 2, 'halle')], 'eigenes Foto da');
  const npc = gen.db.prepare("SELECT ref, w, status FROM genimages WHERE kind = 'firmen' AND ref LIKE 'firma|NPCA|%' ORDER BY id DESC").all();
  assert.equal(npc[0].w, 1600, 'Firmensitz der Computerfirma groß');
  const n = m.calls.length;
  gen.backfill({ force: true }); await gen.drain();
  assert.equal(m.calls.length, n, 'danach Ruhe');
});

test('Pflege: Produkt vom Markt und geschlossene Firma: eigene Fotos gelöscht, gemeinsame bleiben', async () => {
  const m = await mockModel(), { g, gen, x } = world({}, m);
  gen.backfill(); await gen.drain();
  const n = () => gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'firmszenen'").get().n;
  assert.equal(n(), 9);
  x.products.shift(); gen.cleanup();
  assert.equal(n(), 8);
  // umbenannt in eine andere Art: das alte Foto gilt weiter, bis das neue da ist
  Object.assign(x.products[0], { name: 'Neue Pumpe', named: true });
  const p = gen.fsc.view('KORN').products[x.products[0].id];
  assert.equal(p.label, 'Pumpe'); assert.equal(p.refs.length, 2);
  gen.cleanup(); assert.equal(n(), 8);
  // Firma geschlossen, eine andere besteht weiter
  g.firm.list.push({ ...structuredClone(x), symbol: 'HANS', name: 'Hansen Bau', products: [] });
  g.stocks.set('HANS', { ...g.stocks.get('KORN'), symbol: 'HANS' });
  g.firm.list.shift(); gen.cleanup();
  assert.equal(n(), 2, 'nur die gemeinsamen');
});
