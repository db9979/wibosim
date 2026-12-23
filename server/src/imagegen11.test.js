// Bildmodell, Paket 3 „Firmenbilder“: Art „Firmenszenen“ (imagefirm.js). Je Firma eine eigene
// Serie (Einzelheiten: imageserie.test.js), gemeinsam je Branche und Stufe nur Hauptversammlung, Spatenstich und
// Markteinführung; Aufträge ohne Doppel, „halle“ zuerst; Hauptversammlung nur notiert; Beschreibung nie mit
// Firmenname, Kürzel oder Spielertext, ohne echte Namen, ohne Nacht und Wetter; Anteil am Stundenbudget, im Nachtlauf ohne
// Grenze; Verwerfen ohne Neubestellung (das Spiel zeigt kein Foto), Neu erzeugen ersetzt; Ansicht mit Kennungen der Firma;
// Fotos bleiben in der Pflege; nie der Schlüssel.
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
import { ImageGen, PRIO, KIND_LABEL } from './imagegen.js';
import { realHit, SUFFIX, DARK_RE } from './imageprompt.js';
import { FirmSceneImages, FS_SECTOR, FS_MOTIFS, FS_VARIANTS, fsRef, fsParse, fsPrompt, fsVariant, fsTitle, allFsRefs } from './imagefirm.js';
import { SERIES, serieRef, serieParse } from './imageserie.js';
import { SECTORS } from './world.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const png = (hue) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="576"><rect width="1024" height="576" fill="hsl(${hue},35%,55%)"/><rect x="300" y="120" width="420" height="456" fill="#3b4a5c"/></svg>`).render().asPng();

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
      res.end(JSON.stringify({ data: [{ b64_json: png((hue += 29) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, gens: () => calls.filter((c) => c.url === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-firmenszenen-geheim-1357';
/** zwei Kürzel mit derselben Fassung (teilen sich die Fotos bei gleicher Branche und Stufe) */
function twins() {
  const c = ['SIEM', 'BMWX', 'TSLA', 'QQQA', 'ZWOB', 'KRUP', 'BOSC', 'MERC'];
  for (const a of c) for (const b of c) if (a < b && fsVariant(a) === fsVariant(b)) return [a, b];
  throw new Error('keine zwei Kürzel mit gleicher Fassung');
}
const [S1, S2] = twins();
/** Spielerfirmen mit Namen, die echte Marken und Orte enthalten (dürfen nie in die Beschreibung) */
const FIRMS = [
  { symbol: S1, name: 'Siemens Wiborg Maschinen AG', sector: 'industry', status: 'startup', tier: 1, desc: 'Wir bauen Getriebe wie Bosch in Deutschland', hq: 'Kesselbach' },
  { symbol: S2, name: 'Tesla Getriebe Nord', sector: 'industry', status: 'startup', tier: 1, desc: 'Getriebe aus Nordhafen für die Welt', hq: 'Nordhafen' },
  { symbol: 'NETZ', name: 'Google Netzwerk Wiborien', sector: 'tech', status: 'listed', tier: 0, desc: 'Software für Apple-Nutzer', hq: 'Wiborg' },
];
const BAD = ['Siemens', 'Tesla', 'Google', 'Apple', 'Bosch', 'Deutschland', 'Wiborg', 'Nordhafen', 'Kesselbach', 'Getriebe', 'Netzwerk', S1, S2, 'NETZ'];

function world(cfgOver = {}, model, now = () => Date.now()) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen11-')));
  const sent = [];
  const stocks = new Map(), list = [];
  for (const x of FIRMS) {
    stocks.set(x.symbol, { symbol: x.symbol, kind: 'stock', name: x.name, sector: x.sector, price: 10, last: 10, shares: 1e6, employees: 80, firm: true, desc: x.desc, hq: x.hq });
    list.push({ symbol: x.symbol, name: x.name, sector: x.sector, status: x.status, desc: x.desc, hq: x.hq, crisis: false, projects: [], growth: { tier: x.tier, long: [] }, sites: [] });
  }
  const firm = { list, stockOf: (x) => stocks.get(x.symbol) };
  const g = { store, news: [], stocks, firm, metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 600, bildTimeoutSec: 20,
    bildNews: false, bildZeitung: false, bildFirmen: false, bildOrte: false, bildPersonen: false, bildSzenen: false, bildMotive: false, bildFirmSzenen: true, bildFirmSzenenAnteil: 100, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m), now });
  g.imagegen = gen;
  return { g, gen, cfg, sent, list };
}
const jobs = (gen) => [gen.running, ...gen.queue].filter(Boolean);

test('Wörterbuch: jede Kennung hat eine Beschreibung ohne echte Namen, ohne Nacht und Wetter, Kennung stabil', () => {
  const refs = allFsRefs();
  assert.equal(refs.length, Object.keys(FS_SECTOR).length * 5 * FS_MOTIFS.length * FS_VARIANTS);
  for (const k of Object.keys(SECTORS)) assert.ok(FS_SECTOR[k], `Branche ${k} im Wörterbuch`);
  const seen = new Set();
  for (const ref of refs) {
    assert.deepEqual(fsRef(...Object.values(fsParse(ref))), ref, 'Kennung hin und zurück');
    const r = fsPrompt(ref);
    assert.ok(r && !r.neutral, `${ref}: eigene Beschreibung`);
    assert.equal(realHit(r.prompt), null, `${ref}: kein echter Name`);
    assert.equal(r.tod, 'day');
    assert.ok(!DARK_RE.test(r.prompt), `${ref}: keine Nacht`);
    assert.ok(!/\b(rain|snow|fog|storm|thunder|night)\b/i.test(r.prompt.replace(SUFFIX, '')), `${ref}: kein Wetter`);
    assert.ok(r.prompt.endsWith(SUFFIX));
    assert.ok(fsTitle(ref));
    seen.add(r.prompt);
    assert.match(fsPrompt(ref, { variant: 1 }).prompt, /Alternative composition number 2/);
  }
  assert.equal(seen.size, refs.length, 'jede Kennung eine eigene Beschreibung');
  // Menschen: natürlich und körperlich; Produktfoto ohne Menschen
  assert.match(fsPrompt(fsRef('industry', 2, 'belegschaft', 0)).prompt, /solid opaque bodies/);
  assert.match(fsPrompt(fsRef('industry', 2, 'produkt', 0)).prompt, /No people in the photo/);
  // Leitwarte und Reinraum ohne Fenster, Spatenstich draußen bei Tag
  assert.match(fsPrompt(fsRef('pharma', 3, 'halle', 0)).prompt, /windowless room/);
  assert.match(fsPrompt(fsRef('auto', 3, 'spatenstich', 1)).prompt, /outdoors in natural daylight/);
  // Größe wächst mit der Stufe
  assert.match(fsPrompt(fsRef('auto', 2, 'hv', 0)).prompt, /about three hundred shareholders/);
  assert.match(fsPrompt(fsRef('auto', 4, 'hv', 0)).prompt, /about two thousand shareholders/);
  for (const bad of ['firmszene|nope|1|halle|0', 'firmszene|tech|5|halle|0', 'firmszene|tech|1|kantine|0', `firmszene|tech|1|halle|${FS_VARIANTS}`, 'firma|tech|1|halle|0', '']) assert.equal(fsParse(bad), null, bad);
  assert.equal(fsPrompt('firmszene|tech|1|kantine|0'), null);
  for (const s of ['AAA', 'ZZZ', S1]) { assert.equal(fsVariant(s), fsVariant(s)); assert.ok(fsVariant(s) >= 0 && fsVariant(s) < FS_VARIANTS); }
  assert.equal(KIND_LABEL.firmszenen, 'Firmenbild');
  assert.ok(PRIO.firmszenen > PRIO.firmen && PRIO.firmszenen < PRIO.motive, 'Vorrang zwischen Firmensitzen und Motiven');
});

test('Aufträge: eigene Serie je Firma, seltene Anlässe geteilt, nichts doppelt, halle zuerst, ohne Spielertext', async () => {
  const m = await mockModel();
  const { gen, sent } = world({}, m);
  const fsc = gen.fsc;
  assert.ok(fsc instanceof FirmSceneImages);
  const w = fsc.wanted();
  const refs = w.map((x) => x.ref);
  assert.equal(new Set(refs).size, refs.length, 'keine Kennung doppelt');
  // je Firma vier eigene; zwei Industriefirmen gleicher Stufe und Fassung teilen Spatenstich und Markteinführung,
  // die notierte Technikfirma hat dazu die Hauptversammlung
  assert.equal(w.length, 3 * 4 + 2 + 3);
  assert.equal(refs.filter((r) => serieParse(r)).length, 12);
  const shared = w.filter((x) => x.syms.length === 2);
  assert.equal(shared.length, 2);
  assert.ok(shared.every((x) => x.syms.includes(S1) && x.syms.includes(S2)));
  assert.ok(!refs.some((r) => fsParse(r)?.sector === 'industry' && fsParse(r).motif === 'hv'), 'Hauptversammlung nur notiert');
  // Paket 9: Stufe 0 (Kleiner Mittelstand) zeigt immer Bild Stufe 0, auch notiert (bis Paket 8: notiert Stufe 1)
  assert.ok(refs.includes(fsRef('tech', 0, 'hv', fsVariant('NETZ'))));
  assert.deepEqual(refs.slice(0, 4).map((r) => serieParse(r).motif), ['halle', 'halle', 'halle', 'belegschaft'], 'erst die Halle aller Firmen');
  assert.equal(serieParse(refs[0]).stage, 2, 'Stufe aus der Firma (Wachstumsstufe 1 = Bürohaus bzw. Werk)');

  const r = gen.backfill();
  assert.equal(r.firmszenen.total, 17);
  assert.equal(r.firmszenen.queued, 17);
  const js = jobs(gen);
  assert.equal(new Set(js.map((j) => j.ref)).size, js.length, 'keine doppelten Aufträge');
  assert.ok(js.every((j) => j.kind === 'firmszenen' && j.prio === PRIO.firmszenen));
  assert.equal(gen.backfill().queued, 0, 'wartende Aufträge nicht doppelt');
  await gen.drain();
  assert.equal(m.gens().length, 17);
  for (const c of m.gens()) {
    for (const b of BAD) assert.ok(!c.body.prompt.includes(b), `kein „${b}“ in der Beschreibung`);
    assert.equal(realHit(c.body.prompt), null);
  }
  const r2 = gen.backfill();
  assert.deepEqual([r2.firmszenen.queued, r2.firmszenen.open, r2.firmszenen.withPhoto], [0, 0, 17], 'danach alles da');
  assert.equal(m.gens().length, 17, 'keine neue Anfrage');
  // Ansicht: Kennungen je Motiv der Firma und die Dateien
  const v = fsc.view(S1);
  assert.equal(v.on, true);
  assert.deepEqual(Object.keys(v.scenes), ['halle', 'vorstand', 'belegschaft', 'produkt', 'logistik', 'markteinfuehrung', 'spatenstich']);
  for (const [mo, rs] of Object.entries(v.scenes)) {
    if (mo === 'produkt') { assert.equal(v.map[rs[0]], undefined, 'gemeinsames Produktfoto wird nicht mehr bestellt'); continue; }
    assert.match(v.map[rs[0]], /^[0-9a-f]{64}\.jpg$/); assert.ok(gen.file(v.map[rs[0]]));
  }
  const v2 = fsc.view(S2);
  for (const mo of SERIES) assert.notEqual(v2.map[v2.scenes[mo][0]], v.map[v.scenes[mo][0]], 'eigene Bilder je Firma');
  assert.deepEqual(v2.scenes.spatenstich, v.scenes.spatenstich, 'seltene Anlässe gemeinsam');
  assert.ok(!JSON.stringify(v).includes(`firmserie|${S2}|`), 'nur Kennungen dieser Firma');
  assert.ok(fsc.view('NETZ').scenes.hv);
  assert.deepEqual(fsc.view('GIBTSNICHT').scenes, {});
  assert.ok(sent.some((x) => x.type === 'firmSceneImg' && x.ref === v.scenes.halle[0] && x.file === v.map[v.scenes.halle[0]] && x.w === 1024), 'Rundruf firmSceneImg');
  // Admin: Zähler, Übersicht, Galerie mit Filter
  assert.deepEqual(gen.status().firmszenen, { total: 17, withPhoto: 17 });
  const ov = gen.adminView().overview.find((x) => x.kind === 'firmszenen');
  assert.deepEqual([ov.label, ov.on, ov.total, ov.withPhoto, ov.note], ['Firmenbilder', true, 17, 17, 'vollständig']);
  const gal = gen.adminView(60, 'firmszenen').gallery;
  assert.equal(gal.length, 17);
  assert.ok(gal.every((x) => x.kind === 'firmszenen' && x.kindLabel === 'Firmenbild' && x.current && x.inList && /Stufe \d/.test(x.title)));
  assert.ok(gal.some((x) => x.title === 'Produktion bzw. Büro: Google Netzwerk Wiborien, Stufe 1'), gal.map((x) => x.title).join('; '));
  for (const s of [JSON.stringify(gen.adminView()), JSON.stringify(gen.status()), JSON.stringify(sent), JSON.stringify(gen.diag()), JSON.stringify(v)]) assert.ok(!s.includes(KEY), 'nie der Schlüssel');
  assert.ok(m.gens().every((c) => c.auth === `Bearer ${KEY}`));
  // neue Stufe einer Firma: nur deren neue Motive, die andere behält ihre Fotos
  const { list } = { list: gen.g.firm.list };
  list.find((x) => x.symbol === S2).growth.tier = 0;   // kleiner (Stufe 0, seit Paket 9 auch mit vielen Beschäftigten): neue Kennungen
  const r3 = gen.backfill();
  assert.equal(r3.firmszenen.queued, 6, 'nur die neue Stufe');
  const near = fsc.view(S2);
  assert.equal(near.scenes.halle[1], serieRef(S2, 2, 'halle'), 'bis das neue da ist: das eigene Foto der früheren Stufe');
  assert.ok(near.map[near.scenes.halle[1]]);
  const st2 = gen.fsc.firms().find((x) => x.sym === S2).stage;
  assert.ok(st2 === 0 && jobs(gen).every((j) => (fsParse(j.ref) ?? serieParse(j.ref)).stage === st2));
  await gen.drain();
  // Pflege: Fotos bleiben auch nach langer Zeit, nur die eigenen der früheren Stufe gehen, wenn das neue 30 Tage gilt
  gen.cleanup();
  assert.equal(Number(gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'firmszenen' AND status = 'ok'").get().n), 23);
  gen.db.prepare("UPDATE genimages SET created = 0 WHERE kind = 'firmszenen'").run();
  gen.cleanup();
  assert.equal(Number(gen.db.prepare("SELECT COUNT(*) AS n FROM genimages WHERE kind = 'firmszenen' AND status = 'ok'").get().n), 19);
});

test('Verwerfen: kein Foto im Spiel und keine Neubestellung; Neu erzeugen ersetzt', async () => {
  const m = await mockModel();
  const { gen, sent } = world({}, m);
  gen.backfill();
  await gen.drain();
  const v = gen.fsc.view(S1), ref = v.scenes.halle[0], file = v.map[ref];
  const row = gen.db.prepare("SELECT id FROM genimages WHERE kind = 'firmszenen' AND ref = ? AND status = 'ok'").get(ref);
  await gen.adminAct({ name: 'Admin' }, row.id, 'reject', 'Menschen unnatürlich');
  const v2 = gen.fsc.view(S1);
  assert.equal(v2.map[ref], undefined, 'verworfenes Foto nicht mehr in der Karte (Spiel zeigt nichts bzw. die Zeichnung)');
  assert.equal(v2.scenes.halle[0], ref, 'Kennung bleibt');
  assert.ok(sent.some((x) => x.type === 'firmSceneImg' && x.ref === ref && x.file === null), 'Rundruf ohne Datei');
  assert.equal(gen.file(file), null, 'Datei nicht mehr ausgeliefert');
  const n = m.gens().length;
  const r = gen.backfill();
  assert.equal(r.firmszenen.queued, 0, 'verworfen bleibt verworfen');
  assert.equal(r.firmszenen.withPhoto, r.firmszenen.total - 1);
  await gen.drain();
  assert.equal(m.gens().length, n);
  // Neu erzeugen: andere Fassung des Versuchs, neues Foto gilt
  const other = gen.db.prepare("SELECT id, ref, sha256 FROM genimages WHERE kind = 'firmszenen' AND status = 'ok' AND ref = ?").get(v.scenes.vorstand[0]);
  const res = await gen.adminAct({ name: 'Admin' }, other.id, 'regen');
  assert.ok(res.queued);
  await gen.drain();
  assert.equal(m.gens().length, n + 1);
  assert.match(m.gens().at(-1).body.prompt, /Alternative composition number 2/);
  const now = gen.fsc.view(S1).map[v.scenes.vorstand[0]];
  assert.ok(now && now !== `${other.sha256}.jpg`, 'neues Foto gilt');
  assert.equal(gen.db.prepare('SELECT status, reason FROM genimages WHERE id = ?').get(other.id).reason, 'ersetzt');
  await assert.rejects(gen.adminAct({ name: 'Admin' }, gen.db.prepare("INSERT INTO genimages (key, kind, ref, sha256, bytes, prompt, status, created, variant) VALUES ('x', 'firmszenen', 'firmszene|nope|1|halle|0', 'ab', NULL, 'p', 'ok', 0, 0)").run().lastInsertRowid, 'regen'), /Firmenbild unbekannt/);
});

test('Beschreibung geändert (Stufe 0 seit Paket 8: übernommener Betrieb statt Garage): altes Foto bleibt bis zum neuen', async () => {
  const m = await mockModel();
  const { gen } = world({}, m);
  gen.backfill();
  await gen.drain();
  const ref = gen.fsc.view(S1).scenes.halle[0], file = gen.fsc.view(S1).map[ref];
  // Foto aus der Zeit der alten Beschreibung (erster Satz anders)
  gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of a converted garage used as a start-up workspace: two young founders. Rest' WHERE kind = 'firmszenen' AND ref = ? AND status = 'ok'").run(ref);
  const n = m.gens().length;
  const r = gen.backfill();
  assert.equal(r.firmszenen.queued, 1, 'nur das veraltete Foto');
  assert.equal(gen.fsc.view(S1).map[ref], file, 'altes Foto bleibt sichtbar, bis das neue da ist');
  await gen.drain();
  assert.equal(m.gens().length, n + 1);
  assert.notEqual(gen.fsc.view(S1).map[ref], file, 'neues Foto gilt');
  assert.equal(gen.backfill().firmszenen.queued, 0, 'danach nichts mehr');
  // Stufe 0: Betrieb eines eingeführten Mittelständlers, keine Gründer in der Garage
  for (const sector of Object.keys(FS_SECTOR)) for (const [mo] of FS_MOTIFS) for (let v = 0; v < FS_VARIANTS; v++) {
    const pr = fsPrompt(fsRef(sector, 0, mo, v)).prompt;
    assert.ok(!/garage|founder|start-up|startup|young/i.test(pr), `${sector}/${mo}: ${pr.slice(0, 120)}`);
  }
  assert.match(fsPrompt(fsRef('industry', 0, 'halle', 0)).prompt, /established small/);
});

test('Budget: höchstens der Anteil am Stundenbudget, im Nachtlauf ohne Grenze; Schalter aus liefert nichts', async () => {
  // 10:00 Uhr Ortszeit (Europe/Berlin, Winter = UTC+1)
  let t = Date.UTC(2026, 11, 20, 9, 0, 0);
  const m = await mockModel();
  const { gen, cfg } = world({ bildPerHour: 20, bildFirmSzenenAnteil: 25 }, m, () => t);
  const r = gen.backfill();
  assert.equal(r.firmszenen.queued, 5, '25 % von 20');
  assert.equal(r.firmszenen.open, 17);
  await gen.drain();
  assert.equal(gen.backfill().firmszenen.queued, 0, 'in derselben Stunde nichts mehr');
  t += 3_600_000 + 1;
  assert.equal(gen.backfill().firmszenen.queued, 5, 'nächste Stunde wieder fünf');
  await gen.drain();
  // Nachtlauf (02:00 Ortszeit): ohne Anteilsgrenze bis NIGHT_BATCH
  cfg.bildNachtVon = 1; cfg.bildNachtBis = 4;
  t = Date.UTC(2026, 11, 21, 1, 0, 0);
  assert.ok(gen.nightActive());
  assert.equal(gen.backfill({ force: true }).firmszenen.queued, 7, 'der Rest auf einmal');
  await gen.drain();
  assert.equal(m.gens().length, 17);
  // Schalter aus: keine Aufträge, leere Ansicht, Übersicht „ausgeschaltet“
  cfg.bildFirmSzenen = false;
  assert.equal(gen.backfill({ force: true }).firmszenen, undefined);
  assert.deepEqual(gen.fsc.view(S1), { on: false, model: true, hq: false, map: {}, w: {}, scenes: {}, products: {} });
  assert.equal(gen.fsc.view().map && Object.keys(gen.fsc.view().map).length, 0);
  assert.equal(gen.adminView().overview.find((x) => x.kind === 'firmszenen').note, 'ausgeschaltet');
  assert.equal(gen.status().firmszenen, null);
});

test('Fehler: Pause vor dem nächsten Versuch, ohne Bildmodell nichts bestellt', async () => {
  const { gen } = world({ bildUrl: '' }, null);
  const r = gen.fsc.sync({ pl: 50 });
  assert.equal(r.queued, 0, 'ohne Endpunkt nichts');
  assert.equal(r.open, 17);
  // nach einem Fehler 6 Stunden Pause
  let t = Date.now();
  const m = await mockModel();
  const w = world({ bildUrl: m.url }, m, () => t);
  const ref = w.gen.fsc.wanted()[0].ref;
  w.gen.db.prepare("INSERT INTO genimages (key, kind, ref, sha256, bytes, prompt, status, created, variant) VALUES ('f', 'firmszenen', ?, NULL, NULL, 'p', 'fehler', ?, 0)").run(ref, t);
  w.gen.fsc.sync({ pl: 50 });
  assert.ok(!jobs(w.gen).some((j) => j.ref === ref), 'kurz nach einem Fehler nicht neu');
  await w.gen.drain();
  t += 6 * 3_600_000 + 1;
  w.gen.fsc.sync({ pl: 50 });
  assert.ok(jobs(w.gen).some((j) => j.ref === ref), 'nach der Pause wieder');
  await w.gen.drain();
});
