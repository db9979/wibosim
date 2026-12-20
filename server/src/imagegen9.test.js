// Bildmodell, Stufe 5: Porträtfotos erfundener Figuren (imagegen.js Art „Personen“, imageperson.js). Je Person zuerst das
// ernste Foto (images/generations), dann freundlich und besorgt aus demselben Foto (images/edits, multipart mit Bild);
// Schlüsselpersonen der Spielerfirmen zuerst, nichts doppelt; kann der Dienst nicht bearbeiten, keine weitere Erzeugung und
// alle Stimmungen zeigen das ernste Foto; Beschreibung ohne Namen, ohne echte Namen, ohne Nacht, mit den Merkmalen der
// Zeichnung; Verwerfen und Neu erzeugen; Pflege; nie der Schlüssel.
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
import { realHit } from './imageprompt.js';
import { personsOf, personPrompt, editPrompt, personRef, personParse, colorWord, editUnsupported, PERSON_GONE_MS, EDIT_FAILS_MAX } from './imageperson.js';
import { portraitTraits, groupTraits } from '../public/js/art/people.js';
import { personId, exprOf, setPersonImgs, setPhotoGate, personPhotoFile, personPhotoImg } from '../public/js/art/personphoto.js';
import { pplPic } from '../public/js/art/pplui.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const png = (hue) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="hsl(${hue},30%,60%)"/><circle cx="512" cy="400" r="200" fill="#777"/><rect x="262" y="620" width="500" height="404" fill="#555"/></svg>`).render().asPng();

const servers = [];
/** Bildmodell zum Testen: generations (JSON) und edits (multipart); editStatus ≠ 200: Bearbeiten nicht unterstützt */
async function mockModel({ editStatus = 200 } = {}) {
  const port = await freePort();
  const calls = [];
  let hue = 0;
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(parts);
      const ct = String(req.headers['content-type'] ?? '');
      const call = { url: req.url, auth: req.headers.authorization ?? null, multipart: ct.startsWith('multipart/form-data') };
      if (call.multipart) {
        const t = raw.toString('latin1');
        const field = (n) => new RegExp(`name="${n}"\\r\\n\\r\\n([^\\r]*)`).exec(t)?.[1] ?? null;
        call.body = { model: field('model'), prompt: field('prompt'), size: field('size'), n: field('n'), response_format: field('response_format') };
        call.image = /name="image"; filename="[^"]+"\r\nContent-Type: image\/jpeg/i.test(t) && raw.includes(Buffer.from([0xff, 0xd8, 0xff]));
        call.png = /name="image"; filename="person\.png"\r\nContent-Type: image\/png/i.test(t) && raw.includes(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
      } else { try { call.body = JSON.parse(raw.toString() || 'null'); } catch { call.body = null; } }
      calls.push(call);
      if (req.url === '/v1/images/edits' && editStatus !== 200) { res.writeHead(editStatus, { 'content-type': 'application/json' }); res.end('{"error":"not supported"}'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: png((hue += 13) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, calls, gens: () => calls.filter((c) => c.url === '/v1/images/generations'), edits: () => calls.filter((c) => c.url === '/v1/images/edits') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-personen-geheim-2468';
const NAMES = ['Henrike Overbeck', 'Tobias Amsel', 'Gesa Quast', 'Konrad Brandtner', 'Ilka Sommerfeld', 'Arne Wendland', 'Petra Kerner'];
/** Spielwelt: Spielerfirma mit zwei Schlüsselpersonen, Computerfirma mit Vorstandschef, Regierung, Bürgerstimmen */
function world(cfgOver = {}, model, clock = { t: Date.UTC(2026, 11, 17, 10) }) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen9-')));
  const sent = [];
  const pf = { id: 'pf1', symbol: 'PLAY', name: 'Spielfirma Blau', sector: 'tech', status: 'listed', keys: [{ role: 'technik', name: NAMES[0] }, { role: 'finanzen', name: NAMES[1] }] };
  const stocks = new Map([['ALFA', { symbol: 'ALFA', kind: 'stock', name: 'Alfaweber Technik', sector: 'tech', price: 50, strat: { phase: 'reife', ceo: { name: NAMES[2] } } }],
    ['PLAY', { symbol: 'PLAY', kind: 'stock', name: 'Spielfirma Blau', firm: true }]]);
  const gov = { coalition: { head: NAMES[3], headPid: null }, ministers: [{ ministry: 'fin', name: NAMES[4] }, { ministry: 'wirt', pid: 'p9', name: 'Spielerin Mona' }] };
  const pop = { mood: { arbeit: 0 }, lastLaw: { voices: [{ group: 'rente', who: 'Rentnerin aus Talheim', text: 'Endlich tut sich etwas.' }] } };
  const players = new Map([['p9', { id: 'p9', name: 'Spielerin Mona' }]]);
  const g = { store, news: [], stocks, firm: { list: [pf], stockOf: (x) => stocks.get(x.symbol) }, gov, pop, players, metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 500, bildTimeoutSec: 20,
    bildNews: true, bildZeitung: true, bildFirmen: false, bildOrte: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m), now: () => clock.t });
  g.imagegen = gen;
  return { g, gen, cfg, sent, pf, pop, clock };
}
const jobs = (gen) => [gen.running, ...gen.queue].filter(Boolean).filter((j) => j.kind === 'personen').sort((a, b) => a.prio - b.prio || a.seq - b.seq);
const NIGHT = /\b(night|nighttime|dusk|evening|moon|moonlit|sunset|twilight|nocturnal|street ?lights?)\b/i;

test('Personen: wer dabei ist – Startwerte wie im Spiel, Spieler mit Avatar nie', () => {
  const { g } = world();
  const ps = personsOf(g);
  const seeds = ps.map((p) => p.seed);
  assert.deepEqual(seeds.slice(0, 2), [NAMES[0], NAMES[1]], 'Schlüsselpersonen der Spielerfirma zuerst');
  assert.ok(ps[0].player && ps[1].player && !ps[2].player);
  for (const s of [NAMES[2], NAMES[3], NAMES[4], 'Rentnerin aus Talheim|Endlich tut sich etwas.', 'arbeit||0', 'arbeit||1', 'arbeit||2']) assert.ok(seeds.includes(s), s);
  assert.ok(!seeds.includes('Spielerin Mona'), 'Spieler behält den Avatar');
  assert.equal(new Set(seeds).size, seeds.length, 'je Startwert einmal');
  // Merkmale wie die Zeichnung: gleicher Startwert, gleiche Rolle, gleicher Name (pplPic) bzw. groupTraits (moodFaces)
  assert.deepEqual(ps.find((p) => p.seed === NAMES[2]).traits, portraitTraits({ seed: NAMES[2], role: 'ceo', name: NAMES[2] }));
  const voice = ps.find((p) => p.kind === 'buerger' && p.name === 'Rentnerin aus Talheim');
  assert.deepEqual(voice.traits, portraitTraits({ seed: voice.seed, role: 'rente', name: 'Rentnerin aus Talheim' }));
  assert.equal(voice.traits.gender, 'f');
  assert.deepEqual(ps.find((p) => p.seed === 'arbeit||1').traits, groupTraits([0, 1, 2].map((i) => ({ seed: `arbeit||${i}`, role: 'arbeit' })))[1]);
  assert.deepEqual(personParse(personRef('a|b', 'besorgt')), { seed: 'a|b', expr: 'besorgt' });
  assert.equal(personParse('person|x|wild'), null);
});

test('Personen: ernst zuerst, Ausdrücke per Bearbeiten mit Bild, Spieler zuerst, nichts doppelt, nie der Schlüssel', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m);
  const persons = personsOf(g);
  const r = gen.backfill();
  assert.equal(r.personen.total, persons.length);
  const js = jobs(gen);
  assert.equal(js.length, persons.length, 'zuerst nur die ernsten Fotos');
  assert.ok(js.every((j) => personParse(j.ref).expr === 'ernst'));
  assert.deepEqual(js.slice(0, 2).map((j) => personParse(j.ref).seed), [NAMES[0], NAMES[1]]);
  assert.ok(js.slice(0, 2).every((j) => j.prio === PRIO.personen));
  assert.ok(js.slice(2).every((j) => j.prio === PRIO.nachholen), 'alle anderen mit dem Vorrang des Nachholens');
  assert.equal(gen.backfill().queued, 0, 'wartende Aufträge nicht doppelt');
  await gen.drain();
  assert.equal(m.gens().length, persons.length, 'je Person genau ein erzeugtes Foto');
  assert.equal(m.edits().length, persons.length * 2, 'zwei Ausdrücke je Person aus dem Bearbeiten');
  assert.ok(m.edits().every((c) => c.multipart && c.image && c.body.model === 'bildmodell-test' && c.body.response_format === 'b64_json' && c.body.n === '1'), 'Bearbeiten mit dem gespeicherten JPEG');
  assert.ok(m.calls.every((c) => c.body.size === '1024x1024'));
  // Reihenfolge: Spielerfirma mit allen drei Ausdrücken vor dem ersten Foto der übrigen Figuren
  const firstOther = m.calls.indexOf(m.gens()[2]);
  const playerEdits = m.calls.map((c, i) => [c, i]).filter(([c]) => c.url.endsWith('edits')).slice(0, 4).map(([, i]) => i);
  assert.ok(playerEdits.every((i) => i < firstOther), 'Ausdrücke der Spielerfirma vor den übrigen Figuren');
  assert.ok(/serious, neutral/.test(m.gens()[0].body.prompt));
  assert.ok(m.edits().some((c) => /friendly, natural smile/.test(c.body.prompt)) && m.edits().some((c) => /worried, concerned/.test(c.body.prompt)));
  // Beschreibung: keine Namen, keine echten Namen, keine Nacht
  const forbidden = [...NAMES, 'Spielfirma', 'Alfaweber', 'PLAY', 'ALFA', 'Talheim', 'Rentnerin', 'Wiborien', 'Wiborg'];
  for (const c of m.calls) {
    for (const w of forbidden) for (const part of w.split(' ')) assert.ok(!c.body.prompt.includes(part), `kein ${part} in der Beschreibung`);
    assert.equal(realHit(c.body.prompt), null);
    assert.ok(!NIGHT.test(c.body.prompt), 'keine Nacht');
    assert.ok(/daylight/.test(c.body.prompt));
  }
  // Zuordnung und Browser
  const view = gen.person.view();
  assert.equal(Object.keys(view).length, persons.length);
  for (const p of persons) {
    const e = view[personId(p.seed)];
    assert.ok(e, p.seed);
    assert.deepEqual(Object.keys(e).sort(), ['besorgt', 'ernst', 'freundlich']);
    assert.equal(new Set(Object.values(e)).size, 3);
    for (const f of Object.values(e)) assert.ok(gen.file(f), 'Datei ausgeliefert');
  }
  assert.ok(sent.some((x) => x.type === 'personImg' && x.id === personId(NAMES[0]) && x.img.freundlich));
  assert.deepEqual(gen.status().personen, { total: persons.length, withPhoto: persons.length, edits: true });
  assert.deepEqual([gen.backfill().queued, gen.backfill().personen.open], [0, 0], 'danach alles da');
  // Galerie: Rolle, Name, Ausdruck
  const gal = gen.adminView(200, 'personen').gallery;
  assert.equal(gal.length, persons.length * 3);
  assert.ok(gal.every((x) => x.kindLabel === 'Person' && x.inList && x.current));
  assert.equal(gal.find((x) => x.ref === personRef(NAMES[0], 'freundlich')).title, `Technikvorstand ${NAMES[0]} (Spielfirma Blau) · freundlich`);
  // Client: Ausdruck nach Stimmung, Rückfall auf ernst, kleine Plaketten zeichnen
  setPersonImgs(view);
  setPhotoGate(() => true);
  const e0 = view[personId(NAMES[2])];
  assert.equal(personPhotoFile(NAMES[2], 'smile'), e0.freundlich);
  assert.equal(personPhotoFile(NAMES[2], 'cheer'), e0.freundlich);
  assert.equal(personPhotoFile(NAMES[2], 'worried'), e0.besorgt);
  assert.equal(personPhotoFile(NAMES[2], 'serious'), e0.ernst);
  assert.equal(personPhotoFile(NAMES[2], 'neutral'), e0.ernst);
  assert.equal(personPhotoFile(NAMES[2], 80), e0.freundlich);
  assert.match(pplPic(NAMES[2], { size: 40, role: 'ceo', mood: 'worried' }), new RegExp(`<svg[\\s\\S]*<img class="ppl-ph ppl-ph-s" src="/img/gen/${e0.besorgt}"`), 'Foto über der Zeichnung');
  assert.equal(personPhotoImg(NAMES[2], 'smile', 20), '', 'unter 28 px bleibt die Zeichnung');
  setPhotoGate(() => false);
  assert.ok(!pplPic(NAMES[2], { size: 40, role: 'ceo' }).includes('<img'), 'Fotos aus: Zeichnung');
  setPersonImgs({});
  // nie der Schlüssel
  assert.ok(m.calls.every((c) => c.auth === `Bearer ${KEY}`));
  for (const s of [JSON.stringify(view), JSON.stringify(gen.adminView()), JSON.stringify(gen.status()), JSON.stringify(sent), JSON.stringify(gen.diag()), JSON.stringify(r)]) assert.ok(!s.includes(KEY), 'nie der Schlüssel');
});

test('Personen: Bearbeiten nicht unterstützt → keine weitere Erzeugung, alle Stimmungen zeigen das ernste Foto', async () => {
  const m = await mockModel({ editStatus: 404 });
  const { g, gen } = world({}, m);
  const persons = personsOf(g);
  gen.backfill();
  await gen.drain();
  assert.equal(m.gens().length, persons.length, 'nur die ernsten Fotos, kein zweites unabhängiges');
  assert.equal(m.edits().length, 1, 'einmal versucht, dann 24 Stunden gemerkt');
  assert.equal(gen.backfill().queued, 0);
  assert.equal(gen.status().personen.edits, false);
  assert.equal(gen.status().breaker.open, false, 'keine Sicherung');
  const view = gen.person.view();
  assert.ok(Object.values(view).every((e) => Object.keys(e).join() === 'ernst'));
  setPersonImgs(view);
  setPhotoGate(() => true);
  for (const mood of ['smile', 'worried', 'neutral', 'cheer']) assert.equal(personPhotoFile(NAMES[0], mood), view[personId(NAMES[0])].ernst);
  setPhotoGate(() => false);
  setPersonImgs({});
  assert.ok(editUnsupported(405) && editUnsupported(501) && editUnsupported(400) && !editUnsupported(401) && !editUnsupported(429) && !editUnsupported(500));
});

test('Personen: Verwerfen und Neu erzeugen (neues ernstes Foto leitet die Ausdrücke neu ab), Pflege', async () => {
  const m = await mockModel();
  const { g, gen, sent, pop, clock } = world({}, m);
  gen.backfill();
  await gen.drain();
  const id0 = personId(NAMES[0]);
  const before = gen.person.view()[id0];
  const gal = () => gen.adminView(200, 'personen').gallery;
  // einen Ausdruck verwerfen: fällt weg, wird nicht neu bestellt, die anderen bleiben
  const rowF = gal().find((x) => x.ref === personRef(NAMES[0], 'freundlich') && x.status === 'ok');
  await gen.adminAct({ name: 'Admin' }, rowF.id, 'reject', 'zu grell');
  assert.deepEqual(gen.person.view()[id0], { ernst: before.ernst, besorgt: before.besorgt });
  assert.deepEqual(sent.at(-1), { type: 'personImg', id: id0, img: { ernst: before.ernst, besorgt: before.besorgt } });
  assert.equal(gen.backfill().queued, 0, 'verworfen: nicht neu bestellt');
  // das ernste Foto neu erzeugen: alte Ausdrücke ungültig, beide neu aus dem neuen Foto
  const edits0 = m.edits().length, gens0 = m.gens().length;
  const rowE = gal().find((x) => x.ref === personRef(NAMES[0], 'ernst') && x.status === 'ok');
  const r = await gen.adminAct({ name: 'Admin' }, rowE.id, 'regen');
  assert.equal(r.queued, true);
  await gen.drain();
  assert.equal(m.gens().length, gens0 + 1);
  assert.equal(m.edits().length, edits0 + 2, 'freundlich (trotz früherem Verwerfen) und besorgt neu abgeleitet');
  const after1 = gen.person.view()[id0];
  assert.notEqual(after1.ernst, before.ernst);
  assert.ok(after1.freundlich && after1.besorgt && after1.besorgt !== before.besorgt);
  assert.equal(gen.file(before.ernst), null, 'altes Foto ersetzt');
  assert.equal(gen.file(before.besorgt), null, 'alter Ausdruck ersetzt');
  assert.equal(gen.backfill().queued, 0);
  // einen Ausdruck neu erzeugen
  const rowB = gal().find((x) => x.ref === personRef(NAMES[0], 'besorgt') && x.status === 'ok');
  await gen.adminAct({ name: 'Admin' }, rowB.id, 'regen');
  await gen.drain();
  assert.equal(m.edits().length, edits0 + 3);
  assert.notEqual(gen.person.view()[id0].besorgt, after1.besorgt);
  assert.equal(gen.person.view()[id0].ernst, after1.ernst);
  // das ernste Foto verwerfen: die Person zeigt wieder die Zeichnung, die Ausdrücke gehen mit, nichts neu bestellt
  const rowE2 = gal().find((x) => x.ref === personRef(NAMES[0], 'ernst') && x.status === 'ok');
  await gen.adminAct({ name: 'Admin' }, rowE2.id, 'reject');
  assert.equal(gen.person.view()[id0], undefined);
  assert.deepEqual(sent.at(-1), { type: 'personImg', id: id0, img: null });
  assert.equal(gen.backfill().queued, 0);
  assert.equal(gen.file(after1.freundlich), null);
  // Pflege: Bürgerstimme verschwindet aus dem Spiel → nach 30 Tagen ohne Nutzung gelöscht; feste Figuren bleiben
  const vseed = 'Rentnerin aus Talheim|Endlich tut sich etwas.';
  pop.lastLaw.voices = [];
  clock.t += 5 * 86_400_000;
  gen.cleanup();
  assert.ok(gen.person.view()[personId(vseed)], 'noch keine 30 Tage');
  clock.t += PERSON_GONE_MS;
  gen.cleanup();
  assert.equal(gen.person.view()[personId(vseed)], undefined, 'nach 30 Tagen gelöscht');
  assert.ok(gen.person.view()[personId(NAMES[2])], 'Vorstandschef bleibt');
  assert.ok(gen.person.view()[personId('arbeit||0')], 'Gesicht der Gruppe bleibt');
  assert.equal(gen.adminView(200, 'personen').gallery.filter((x) => personParse(x.ref)?.seed === vseed).length, 0);
});

test('Personen: Schalter aus → keine Aufträge, leere Karte', async () => {
  const m = await mockModel();
  const { gen } = world({ bildPersonen: false }, m);
  const r = gen.backfill();
  assert.equal(r.personen, undefined);
  assert.equal(jobs(gen).length, 0);
  assert.deepEqual(gen.person.view(), {});
  assert.equal(gen.status().personen, null);
});

test('Personen: Beschreibung aus den Merkmalen der Zeichnung, ohne Nacht, ohne echte Namen', () => {
  const base = portraitTraits({ seed: 'Probe', role: 'ceo' });
  const t = { ...base, gender: 'm', age: 2, hair: 'kurz', hairColor: 'rot', glasses: 'rund', beard: 'vollbart', top: 'blazerTie', cloth: '#26324a', acc: null, earrings: null };
  const { prompt } = personPrompt(t, 'ceo');
  for (const w of ['man in their mid-fifties', 'round glasses', 'a full beard', 'short red hair', 'navy blue business suit', 'office corridor', 'head and shoulders', 'No text', 'no name tag', 'no flags']) assert.ok(prompt.includes(w), w);
  const f = personPrompt({ ...base, gender: 'f', age: 0, hair: 'hijab', glasses: null, beard: null, earrings: 'ring', top: 'cardigan', cloth: '#3f6b4a' }, 'rente').prompt;
  for (const w of ['woman in their mid-twenties', 'plain hijab', 'small hoop earrings', 'green cardigan', 'town street']) assert.ok(f.includes(w), w);
  assert.ok(!/glasses|beard/.test(f));
  assert.ok(personPrompt(t, 'minister').prompt.includes('government building'));
  assert.ok(personPrompt(t, 'arbeit').prompt.includes('factory yard'));
  assert.notEqual(personPrompt(t, 'ceo', { variant: 1 }).prompt, prompt);
  assert.match(editPrompt('besorgt'), /^Same person, same face/);
  assert.equal(colorWord('#26324a'), 'navy blue');
  assert.equal(colorWord('#1d1714'), 'charcoal');
  // viele Figuren aller Rollen: nie echte Namen, nie Nacht, immer erwachsen, kein Platzhalter undefined
  const roles = ['ceo', 'finanzen', 'technik', 'vertrieb', 'politik', 'minister', 'journalist', 'arbeit', 'rente', 'unter', 'jung', 'land', 'buerger'];
  for (let i = 0; i < 400; i++) {
    const role = roles[i % roles.length];
    const p = personPrompt(portraitTraits({ seed: `figur-${i}`, role }), role).prompt;
    assert.equal(realHit(p), null, p);
    assert.ok(!NIGHT.test(p), p);
    assert.ok(!/undefined|null|NaN/.test(p), p);
    assert.ok(!/\b(child|kid|teen|boy|girl)\b/i.test(p), p);
  }
  assert.equal(exprOf('smile'), 'freundlich');
  assert.equal(exprOf(10), 'besorgt');
  assert.equal(exprOf('serious'), 'ernst');
});

test('Personen: Serverfehler beim Bearbeiten lösen nie die Sicherung aus, einmal schlank wiederholt, nach drei Fehlern aus', async () => {
  const m = await mockModel({ editStatus: 500 });
  const { g, gen } = world({ bildEditModel: 'bearbeiten-test' }, m);
  const persons = personsOf(g);
  gen.backfill();
  await gen.drain();
  for (let i = 0; i < 4; i++) { gen.backfill(); await gen.drain(); }
  assert.equal(m.gens().length, persons.length, 'alle ernsten Fotos trotz kaputtem Bearbeiten');
  assert.equal(gen.status().breaker.open, false, 'keine Sicherung');
  const ed = m.edits();
  assert.equal(ed.length, EDIT_FAILS_MAX * 2, 'je Auftrag einmal voll, einmal schlank; nach drei Fehlern aus');
  assert.equal(ed[0].body.model, 'bearbeiten-test', 'eigenes Bildmodell für Bearbeitung');
  assert.equal(ed[0].body.size, '1024x1024');
  assert.equal(ed[1].body.size, null, 'schlanke Wiederholung ohne Zusatzfelder');
  assert.equal(ed[1].body.response_format, null);
  assert.ok(ed[1].png && !ed[0].png, 'schlanke Wiederholung schickt das Foto als PNG');
  assert.equal(gen.status().personen.edits, false);
  assert.ok(Object.values(gen.person.view()).every((e) => Object.keys(e).join() === 'ernst'));
});
