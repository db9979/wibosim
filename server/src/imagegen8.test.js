// Bildmodell, Stufe 6: Szenen der Bevölkerung (imagegen.js Art „Szenen“, imagescene.js, public/js/art/scenespec.js). Je
// Kombination aus Ort, Thema, Gruppe, Größe und Jahreszeit (Protest) bzw. Art, Jahreszeit und Fassung (Alltag) ein Auftrag,
// der laufende Protest zuerst; dieselbe Kombination nutzt das vorhandene Foto ohne neue Anfrage; Verwerfen und Neu erzeugen;
// Beschreibung ohne Schrift, ohne Nacht und Regen, ohne Namen; Budget und Reserve; nie der Schlüssel.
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
import { ImageGen, PRIO, KEEP_NEWS_MS } from './imagegen.js';
import { realHit } from './imageprompt.js';
import { scenePrompt, SIZE_EN, kopfPlan, SIGNS_OLD } from './imagescene.js';
import { promptFor } from './imageprompt.js';
import { protestScene, alltagScene, sceneParse, sceneTitle, sizesFor, protestRef, alltagRef, SCENE_SEASONS, ALLTAG_KINDS, ALLTAG_VARIANTS,
  PROTEST_PLACES, SCENE_TOPICS, SCENE_GROUPS, SCENE_SIZES, KOPF_MOTIFS, KOPF_BGS, kopfRef, kopfBg } from '../public/js/art/scenespec.js';
import { crowd, slogansFor, streetScene } from '../public/js/art/crowd.js';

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
      res.end(JSON.stringify({ data: [{ b64_json: photoPng(1024, 576, (hue += 7) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, gens: () => calls.filter((c) => c.url === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-szenenbild-geheim-2468';
const T0 = Date.UTC(2026, 6, 15, 12, 0, 0);   // Mitte Juli, Mittag (UTC): Sommer, kein Nachtlauf
const TITLE_R = 'Großdemonstration der Rentnerverbände vor dem Parlament in Wiborg';
const TITLE_A = 'Warnstreiks in der Branche Industrie: Gewerkschaften legen Werke lahm';
/** Spielwelt: Bevölkerung mit laufendem Rentnerprotest, älterem Streik und schlecht gestimmten Beschäftigten; andere Arten aus */
function world(cfgOver = {}, model, { popOn = true } = {}) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen8-')));
  const sent = [];
  const pop = {
    on: popOn,
    mood: { arbeit: -0.6, rente: -0.2, unter: 0.2, jung: 0.1, land: 0.3 },
    events: [
      { id: 'pr1', kind: 'protest', group: 'rente', title: TITLE_R, day: 100 },
      { id: 'boom1', kind: 'boom', group: null, title: 'Aufbruchstimmung', day: 99 },
      { id: 'st1', kind: 'strike', group: 'arbeit', sector: 'industry', title: TITLE_A, day: 95, outcome: { kind: 'einigung' } },
      { id: 'alt1', kind: 'protest', group: 'jung', title: 'Zehntausende Schüler und Studierende demonstrieren für ihre Zukunft', day: 60 },
    ],
  };
  let now = T0;
  const g = { store, news: [], stocks: new Map(), firm: { list: [], stockOf: () => null }, metaDirty: false, press: { issues: [] }, day: 100, pop };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 200, bildTimeoutSec: 20,
    bildNews: false, bildZeitung: false, bildFirmen: false, bildOrte: false, bildPersonen: false, bildMotive: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m), now: () => now, tz: () => 'UTC' });
  g.imagegen = gen;
  return { g, gen, cfg, sent, pop, setNow: (t) => { now = t; } };
}
const groupsOf = (pop) => SCENE_GROUPS.map((k) => ({ id: k, mood: Math.round(50 + 50 * pop.mood[k]) }));
const jobsOf = (gen) => [gen.running, ...gen.queue].filter(Boolean).filter((j) => j.kind === 'szenen').sort((a, b) => a.prio - b.prio || a.seq - b.seq);
const BAD_WORDS = /\b(night|nighttime|rain|rainy|raining|drizzle|storm|thunder\w*|dusk|dawn|evening|sunset|twilight|dark|fog|foggy|puddles?|umbrellas? open)\b/i;
const TEXT_ASK = /\b(slogans?|reading|that says?|saying|with the words?|written|inscription|captioned|lettered)\b/i;

test('Szenen: je Kombination ein Auftrag, laufender Protest und Alltag des Tages zuerst, nichts doppelt', async () => {
  const m = await mockModel();
  const { gen, sent, pop } = world({}, m);
  const groups = groupsOf(pop);
  const cur = protestScene(pop.events[0], groups, 6), today = alltagScene(100, 6);
  assert.equal(cur.season, 'sommer');
  const r = gen.backfill();
  assert.ok(r.szenen, 'Szenen im Ergebnis des Nachholens');
  const jobs = jobsOf(gen);
  assert.equal(jobs.length, r.szenen.queued);
  assert.equal(jobs[0].ref, cur.ref, 'laufender Protest zuerst');
  assert.equal(jobs[0].prio, PRIO.szenen);
  assert.equal(jobs[1].ref, today.ref, 'dann die Alltagsszene des Tages');
  assert.equal(jobs[1].prio, PRIO.szenen);
  assert.ok(jobs.slice(2).every((j) => j.prio === PRIO.nachholen), 'Vorrat mit dem Vorrang des Nachholens');
  assert.equal(new Set(jobs.map((j) => j.ref)).size, jobs.length, 'jede Kombination nur einmal');
  assert.ok(jobs.every((j) => sceneParse(j.ref)), 'nur gültige Kennungen');
  // ganze Wunschliste (die Warteschlange fasst nicht alles auf einmal)
  const all = gen.scn.wanted().map((w) => ({ ref: w.ref }));
  assert.equal(new Set(all.map((x) => x.ref)).size, all.length);
  assert.equal(all.filter((x) => sceneParse(x.ref).type === 'kopf').length, 20, 'Kopfbild „Mein Tag“: 4 Motive × 5 Kulissen');
  // Alltag: 3 Arten × 4 Jahreszeiten × 2 Fassungen, aktuelle Jahreszeit vor den anderen
  const alltag = all.filter((j) => sceneParse(j.ref).type === 'alltag');
  assert.equal(alltag.length, ALLTAG_KINDS.length * SCENE_SEASONS.length * ALLTAG_VARIANTS.length);
  const firstOther = alltag.findIndex((j) => sceneParse(j.ref).season !== 'sommer');
  assert.ok(alltag.slice(0, firstOther).every((j) => sceneParse(j.ref).season === 'sommer') && firstOther === 6, 'Sommer zuerst');
  // Streik der letzten zehn Tage (auch mit Ausgang) ja, Protest vor 40 Tagen nein; Beschäftigte mit Stimmung 20: wahrscheinliche Streiks vorab
  const strike = protestScene(pop.events[2], groups, 6);
  assert.ok(jobs.some((j) => j.ref === strike.ref), 'Streik der letzten Tage');
  assert.equal(sceneParse(strike.ref).topic, 'lohn');
  assert.ok(!all.some((j) => sceneParse(j.ref).group === 'jung'), 'alter Protest und gut gestimmte Gruppen nicht');
  for (const place of ['werk', 'strasse', 'platz']) for (const size of sizesFor('arbeit', 20)) assert.ok(all.some((j) => j.ref === protestRef({ place, topic: 'lohn', group: 'arbeit', size, season: 'sommer' })), `Vorrat ${place}/${size}`);
  assert.equal(gen.backfill().queued, 0, 'wartende Aufträge nicht doppelt');
  assert.ok(gen.queue.length <= 40, 'nicht mehr als die Warteschlange fasst');
  await gen.drain();
  let total = jobs.length;
  for (let q; (q = gen.backfill().queued); ) { total += q; await gen.drain(); }
  assert.equal(total, all.length, 'am Ende jede gewünschte Kombination');
  const gens = m.gens();
  assert.equal(gens.length, total, 'eine Anfrage je Kombination');
  const nonKopf = gens.filter((c) => !c.body.prompt.startsWith('Press photo of'));
  assert.equal(new Set(nonKopf.map((c) => c.body.prompt)).size, nonKopf.length, 'jede Szene mit eigener Beschreibung');
  const names = ['Wiborg', 'Wiborien', 'Rentnerverb', 'Gewerkschaft', 'Industrie', 'Branche', 'Zukunft', 'Studierende', ...slogansFor(TITLE_R, 'rente'), ...slogansFor(TITLE_A, 'arbeit')];
  for (const c of gens) {
    const p = c.body.prompt;
    assert.equal(realHit(p), null, 'keine echten Namen');
    assert.ok(!BAD_WORDS.test(p), `kein Nacht- oder Regenwort: ${p.match(BAD_WORDS)?.[0]}`);
    assert.ok(!TEXT_ASK.test(p), `keine Bitte um lesbare Schrift: ${p.match(TEXT_ASK)?.[0]}`);
    assert.match(p, /natural daylight/);
    assert.match(p, /No text, no letters/);
    for (const w of names) assert.ok(!p.toLowerCase().includes(w.toLowerCase()), `kein ${w}`);
    if (/^Documentary press photo of (a small rally|a demonstration|a large demonstration)/.test(p)) {
      assert.match(p, /no placards, boards or banners/);
      assert.match(p, /plain coloured cloth flags/);
      assert.ok(!p.includes(SIGNS_OLD), 'keine leeren Tafeln');
      assert.match(p, /no police violence/);
      assert.match(p, /no injuries/);
      assert.match(p, /no flags of real countries/);
    }
  }
  const again = gen.backfill();
  assert.deepEqual([again.szenen.queued, again.szenen.open, again.szenen.withPhoto], [0, 0, total], 'danach alles da');
  const v = gen.scn.view();
  assert.equal(v.on, true);
  assert.match(v.map[cur.ref], /^[0-9a-f]{64}\.jpg$/);
  assert.match(v.map[today.ref], /^[0-9a-f]{64}\.jpg$/);
  assert.ok(gen.file(v.map[cur.ref]), 'Datei ausgeliefert');
  assert.ok(sent.some((x) => x.type === 'sceneImg' && x.ref === cur.ref && x.file === v.map[cur.ref]), 'Rundruf sceneImg');
  assert.deepEqual(gen.status().szenen, { total, withPhoto: total });
  const gal = gen.adminView(200, 'szenen').gallery;
  assert.equal(gal.length, total);
  assert.ok(gal.every((x) => x.kind === 'szenen' && x.kindLabel === 'Szene' && x.current && x.inList));
  assert.equal(gal.find((x) => x.ref === cur.ref).title, sceneTitle(cur.ref));
  assert.match(sceneTitle(cur.ref), /^Großdemonstration (vor dem Parlament|auf dem Platz): Rentner, Thema Renten \(Sommer\)$/);
  assert.match(sceneTitle(today.ref), /^Alltag: (Wochenmarkt|Straßencafé|Stadtpark) im Sommer \(Fassung [12]\)$/);
  // der Schlüssel geht nur als Bearer ans Modell, nie in Antworten
  assert.ok(gens.every((c) => c.auth === `Bearer ${KEY}`));
  for (const s of [JSON.stringify(v), JSON.stringify(gen.adminView()), JSON.stringify(gen.status()), JSON.stringify(sent), JSON.stringify(gen.diag()), JSON.stringify(r)]) assert.ok(!s.includes(KEY), 'nie der Schlüssel');
  // Pflege: Szenenfotos bleiben (keine 30 Tage)
  gen.cleanup();
  assert.ok(gen.file(v.map[cur.ref]), 'nach der Pflege noch da');
});

test('Szenen: dieselbe Kombination nutzt das vorhandene Foto, ohne neue Anfrage; auch nach Neustart und nach 30 Tagen', async () => {
  const m = await mockModel();
  const { g, gen, cfg, sent, pop } = world({ bildNachholen: false }, m);
  const r = gen.backfill();
  assert.equal(r.szenen.queued, 2, 'ohne Nachholen nur laufender Protest und Alltag des Tages');
  await gen.drain();
  assert.equal(m.gens().length, 2);
  const groups = groupsOf(pop);
  const first = protestScene(pop.events[0], groups, 6);
  // neuer Protest (andere ID), gleiche Kombination: kein Auftrag, gleiches Foto
  let id = null;
  for (let i = 0; i < 500 && !id; i++) if (protestScene({ ...pop.events[0], id: `neu${i}` }, groups, 6).ref === first.ref) id = `neu${i}`;
  assert.ok(id, 'ID mit gleicher Kombination gefunden');
  pop.events.unshift({ id, kind: 'protest', group: 'rente', title: 'Rentnerinnen und Rentner gehen erneut auf die Straße', day: 101 });
  g.day = 101;
  const r2 = gen.backfill();
  const today = alltagScene(101, 6);
  assert.equal(r2.szenen.queued, gen.scn.view().map[today.ref] ? 0 : 1, 'höchstens die Alltagsszene des neuen Tages');
  assert.ok(!jobsOf(gen).some((j) => j.ref === first.ref), 'kein neuer Auftrag für dieselbe Kombination');
  await gen.drain();
  const file = gen.scn.view().map[first.ref];
  assert.match(file, /^[0-9a-f]{64}\.jpg$/);
  // Neustart: neuer Dienst auf derselben Datenbank kennt die Fotos ohne Anfrage
  const n0 = m.gens().length;
  const gen2 = new ImageGen({ game: g, cfg: () => cfg, broadcast: (x) => sent.push(x), now: () => T0 + KEEP_NEWS_MS + 86_400_000, tz: () => 'UTC' });
  g.imagegen = gen2;
  assert.equal(gen2.scn.view().map[first.ref], file);
  gen2.cleanup();
  assert.equal(gen2.scn.view().map[first.ref], file, 'kein Löschen nach 30 Tagen');
  assert.ok(gen2.file(file));
  assert.equal(m.gens().length, n0);
});

test('Szenen: alte Protestfotos mit leeren Plakaten werden nach dem Neustart ersetzt, von Hand verworfene nicht', async () => {
  const m = await mockModel();
  const { g, gen, cfg, sent, pop } = world({ bildNachholen: false }, m);
  gen.backfill();
  await gen.drain();
  const ref = protestScene(pop.events[0], groupsOf(pop), 6).ref;
  assert.ok(gen.scn.view().map[ref]);
  // Foto aus der Zeit vor 0.221.2: Beschreibung mit leeren Plakaten
  gen.db.prepare("UPDATE genimages SET prompt = prompt || ? WHERE kind = 'szenen' AND ref = ? AND status = 'ok'").run(` Their signs, ${SIGNS_OLD} or show only abstract shapes.`, ref);
  const n0 = m.gens().length;
  const gen2 = new ImageGen({ game: g, cfg: () => cfg, broadcast: (x) => sent.push(x), now: () => T0, tz: () => 'UTC' });
  g.imagegen = gen2;
  assert.equal(gen2.scn.view().map[ref], undefined, 'altes Foto nicht mehr in Gebrauch');
  const r = gen2.backfill();
  assert.ok(r.szenen.queued >= 1, 'neues Foto bestellt');
  await gen2.drain();
  assert.ok(m.gens().length > n0);
  assert.ok(gen2.scn.view().map[ref], 'neues Foto da');
  assert.ok(!m.gens().slice(n0).some((c) => c.body.prompt.includes(SIGNS_OLD)), 'ohne leere Plakate');
});

test('Szenen: Verwerfen nimmt das Foto aus dem Spiel, kein neuer Auftrag; Neu erzeugen ersetzt es', async () => {
  const m = await mockModel();
  const { gen, sent, pop } = world({ bildNachholen: false }, m);
  gen.backfill();
  await gen.drain();
  const ref = protestScene(pop.events[0], groupsOf(pop), 6).ref;
  const row = gen.adminView(60, 'szenen').gallery.find((x) => x.ref === ref);
  await gen.adminAct({ name: 'Admin' }, row.id, 'reject', 'Schrift auf einem Schild');
  assert.equal(gen.scn.view().map[ref], undefined);
  assert.deepEqual(sent.at(-1), { type: 'sceneImg', ref, file: null });
  assert.equal(gen.file(row.file), null, 'Datei weg');
  assert.equal(gen.backfill().szenen.queued, 0, 'verworfen: kein neuer Auftrag');
  const rr = await gen.adminAct({ name: 'Admin' }, row.id, 'regen');
  assert.equal(rr.queued, true);
  await gen.drain();
  const nf = gen.scn.view().map[ref];
  assert.match(nf, /^[0-9a-f]{64}\.jpg$/);
  assert.notEqual(nf, row.file);
  assert.ok(sent.some((x) => x.type === 'sceneImg' && x.ref === ref && x.file === nf));
  assert.match(m.gens().at(-1).body.prompt, /Alternative composition number \d, different camera position/);
  // ein früheres Foto derselben Kennung gilt als ersetzt
  const rows = gen.adminView(60, 'szenen').gallery.filter((x) => x.ref === ref);
  assert.equal(rows.filter((x) => x.status === 'ok').length, 1);
  await assert.rejects(gen.adminAct({ name: 'Admin' }, row.id, 'reject'), /schon verworfen/);
});

test('Szenen: Schalter aus, Bevölkerung aus, Stundenbudget mit Reserve', async () => {
  const m = await mockModel();
  const off = world({ bildSzenen: false }, m);
  assert.equal(off.gen.backfill().queued, 0);
  assert.deepEqual(off.gen.scn.view(), { on: false, map: {} });
  assert.deepEqual(off.gen.status().szenen, { total: 0, withPhoto: 0 });
  const noPop = world({}, m, { popOn: false });
  const np = noPop.gen.backfill();
  assert.equal(np.queued, 20, 'ohne Bevölkerung nur das Kopfbild „Mein Tag“');
  assert.ok(jobsOf(noPop.gen).every((j) => sceneParse(j.ref).type === 'kopf'));
  noPop.gen.stop();
  // Stundenbudget 8: laufender Protest und Alltag aus dem ganzen Budget, der Vorrat nur bis zur Reserve (ein Viertel frei)
  const b = world({ bildPerHour: 8 }, m);
  const r = b.gen.backfill();
  assert.equal(r.szenen.queued, 8 - Math.ceil(8 * 0.25), 'nur bis zur Reserve');
  assert.equal(jobsOf(b.gen).filter((j) => j.prio === PRIO.szenen).length, 2);
  b.gen.stop();
});

test('Szenen: Kennung passt zur gezeichneten Szene (Ort, Gruppe, Jahreszeit) und ist stabil', () => {
  const PLACE_LABEL = { parlament: 'vor dem Parlament', werk: 'vor dem Werkstor', land: 'auf dem Land', strasse: 'auf der Straße', platz: 'auf dem Platz' };
  for (let i = 0; i < 40; i++) {
    const group = SCENE_GROUPS[i % SCENE_GROUPS.length];
    const e = { id: `x${i}`, kind: 'protest', group, title: `Protest ${i}` };
    const sc = protestScene(e, [{ id: group, mood: 30 }], i % 12);
    assert.deepEqual(protestScene(e, [{ id: group, mood: 30 }], i % 12), sc, 'stabil');
    const svg = crowd({ seed: e.id, topic: e.title, group, n: sc.n });
    assert.ok(svg.includes(`Protest ${PLACE_LABEL[sc.place]}`), `Ort ${sc.place} wie in der Zeichnung`);
    assert.equal(sceneParse(sc.ref).group, group);
  }
  for (let d = 0; d < 30; d++) {
    const a = alltagScene(d, 0);
    assert.equal(a.season, 'winter');
    const svg = streetScene({ seed: a.seed, season: a.season, hour: 12 });
    const K = { markt: 'Wochenmarkt', cafe: 'Straßencafé', park: 'Stadtpark' };
    assert.ok(svg.includes(`${K[a.kind]} im Winter`), `Art ${a.kind} wie in der Zeichnung`);
  }
  // alle Kombinationen: Beschreibung ohne Treffer echter Namen, ohne Nacht- und Regenwörter, Größe passt
  for (const place of PROTEST_PLACES) for (const topic of SCENE_TOPICS) for (const group of SCENE_GROUPS) for (const size of SCENE_SIZES) for (const season of SCENE_SEASONS) {
    const p = scenePrompt(protestRef({ place, topic, group, size, season }));
    assert.equal(p.neutral, false);
    assert.equal(p.tod, 'day');
    assert.ok(!BAD_WORDS.test(p.prompt) && !TEXT_ASK.test(p.prompt));
    assert.ok(p.prompt.includes(SIZE_EN[size]));
  }
  for (const kind of ALLTAG_KINDS) for (const season of SCENE_SEASONS) for (const v of ALLTAG_VARIANTS) {
    const p = scenePrompt(alltagRef({ kind, season, v }));
    assert.equal(p.neutral, false);
    assert.ok(!BAD_WORDS.test(p.prompt) && !TEXT_ASK.test(p.prompt));
    assert.match(p.prompt, /without any lettering/);
  }
  assert.equal(scenePrompt('szene|protest|mond|lohn|arbeit|klein|sommer'), null, 'unbekannte Kennung');
  assert.deepEqual(sizesFor('rente', 50), ['gross']);
  assert.deepEqual(sizesFor('arbeit', 20), ['mittel', 'gross']);
  assert.deepEqual(sizesFor('unter', 50), ['klein']);
});

test('Szenen: Kopfbild „Mein Tag“ – 20 Kennungen, Beschreibung wie das Nachrichtenfoto des Motivs, immer bei Tag, Wiederverwendung', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m, { popOn: false });
  const r = gen.backfill();
  const jobs = jobsOf(gen);
  assert.equal(r.szenen.total, 20);
  assert.equal(jobs.length, 20);
  assert.deepEqual(new Set(jobs.map((j) => j.ref)), new Set(KOPF_MOTIFS.flatMap((mo) => KOPF_BGS.map((bg) => kopfRef(mo, bg)))));
  assert.ok(jobs.slice(0, 4).every((j) => sceneParse(j.ref).bg === kopfBg(100)), 'Kulisse des Tages zuerst');
  assert.ok(jobs.every((j) => j.prio === PRIO.nachholen));
  await gen.drain();
  for (const mo of KOPF_MOTIFS) for (const bg of KOPF_BGS) {
    const p = scenePrompt(kopfRef(mo, bg));
    assert.equal(p.tod, 'day');
    assert.equal(p.prompt, promptFor(kopfPlan(mo, bg)).prompt, 'wie das Foto einer Meldung zum Motiv');
    assert.ok(!BAD_WORDS.test(p.prompt), `kein Nacht- oder Regenwort (${mo}/${bg}): ${p.prompt.match(BAD_WORDS)?.[0]}`);
    assert.equal(realHit(p.prompt), null);
    assert.equal(kopfPlan(mo, bg).motif, mo);
  }
  assert.match(scenePrompt(kopfRef('stier', 'bankenviertel')).prompt, /bull/);
  assert.match(scenePrompt(kopfRef('baer', 'skyline')).prompt, /bear/);
  const v = gen.scn.view().map;
  assert.equal(Object.keys(v).length, 20);
  assert.ok(sent.some((x) => x.type === 'sceneImg' && x.ref === kopfRef('glocke', 'kanal') && x.file === v[kopfRef('glocke', 'kanal')]));
  assert.equal(sceneTitle(kopfRef('laufschrift', 'altstadt')), 'Kopfbild „Mein Tag“: Kurstafel, Kulisse Altstadt');
  // anderer Handelstag: dieselben Fotos, keine neue Anfrage
  const n0 = m.gens().length;
  g.day = 101;
  assert.equal(gen.backfill().queued, 0);
  assert.equal(m.gens().length, n0);
  assert.equal(sceneParse('szene|kopf|einhorn|kanal'), null);
});
