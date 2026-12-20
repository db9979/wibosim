// Bildmodell, Stufe 2 (imagegen.js, Art „Zeitung“): Aufträge je Ausgabe für Aufmacher und Nebengeschichten der Titelseite,
// keine doppelten Aufträge, vorhandene Bilder beim Neusetzen einer Ausgabe wiederverwendet, Verwerfen und Neu erzeugen durch
// die Spielleitung, Pflege nach 30 Tagen, Beschreibung ohne Überschriften und Texte, Schlüssel in keiner Antwort. Dazu der
// Wiborische Kurier (reMarkable): Foto des Aufmachers als Graustufen-JPEG im PDF, ohne Foto unverändert.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import '../test/tmpclean.js';
import { freePort } from '../test/freeport.js';
import { pdfText } from '../test/pdftext.js';
import { Store } from './store.js';
import { ImageGen } from './imagegen.js';
import { paperPlans, promptFor, realHit, sceneOf } from './imageprompt.js';
import { frontSpecs } from '../public/js/art/newsart.js';
import { planScene } from '../public/js/art/scene.js';
import * as P from './remarkable/pdf.js';
import { kurierModel } from './remarkable/kurier.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const jpeg = require('jpeg-js');

function photoPng(w = 1024, h = 576, hue = 200) {
  return new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="a" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,70%)"/><stop offset="1" stop-color="hsl(${hue + 40},40%,35%)"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#a)"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h * 0.12}" fill="#ffe9a8"/><rect x="${w * 0.1}" y="${h * 0.55}" width="${w * 0.3}" height="${h * 0.45}" fill="#3b4a5c"/></svg>`).render().asPng();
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
      calls.push({ url: req.url, auth: req.headers.authorization ?? null, body });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: photoPng(1024, 576, (hue += 37) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, gens: () => calls.filter((c) => c.url === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

const KEY = 'sk-zeitung-geheim-1234';
/** Ausgabe der Schlussglocke mit Aufmacher und drei Rubriken (zwei kommen auf die Titelseite) */
const issueOf = (id = '1-42', o = {}) => ({
  id, nr: 7, day: 42, kind: 'abend', ts: Date.now(), name: 'Die Schlussglocke', index: { value: 1234, change: 0.9 },
  lead: { kicker: 'Börse', title: 'Kornblumhafener Werft feiert Rekordauftrag', text: 'Die Werft in Kornblumhafen meldet den größten Auftrag ihrer Geschichte, der Leitindex steigt kräftig.' },
  politics: { kicker: 'Politik', title: 'Parlament in Wiborg beschließt Haushalt', text: 'Nach langer Debatte stimmte die Mehrheit für den Haushalt der Ministerin Ottilie Brandstetter.' },
  events: { kicker: 'Ereignis', title: 'Hochwasser am Lindenfluss', text: 'Pegel steigen, Straßen in Unterwiesel stehen unter Wasser.' },
  players: { kicker: 'Spieler', title: 'Neuer Spitzenreiter Bodo Blatt', text: 'Ein Depot zieht an allen vorbei.' },
  ...o,
});

function world(cfgOver = {}, model) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen2-')));
  const sent = [];
  const g = { store, news: [], stocks: new Map(), metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 60, bildTimeoutSec: 20, bildNews: true, bildZeitung: true, bildOrte: false, bildFirmen: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m) });
  g.imagegen = gen;
  return { g, gen, cfg, sent, store };
}

test('Pläne der Titelseite wie im Spiel: Aufmacher und zwei Nebengeschichten, Startwerte „Ausgabe|Teil“', () => {
  const x = issueOf();
  const specs = frontSpecs(x);
  assert.deepEqual(specs.map((s) => s.key), ['lead', 'politics', 'events']);
  assert.deepEqual(specs.map((s) => s.seed), ['1-42|lead', '1-42|politics', '1-42|events']);
  assert.equal(specs[0].category, 'boerse');
  assert.ok(specs[2].mood <= 0, 'Ereignisse nie freundlich');
  const plans = paperPlans(x, new Map());
  assert.equal(plans.length, 3);
  for (const p of plans) assert.ok(p.plan.cat && p.plan.motif);
  // deterministisch
  assert.deepEqual(paperPlans(issueOf(), new Map()).map((p) => p.plan), plans.map((p) => p.plan));
  // ohne Rubriken nur der Aufmacher
  assert.deepEqual(frontSpecs(issueOf('1-1', { politics: null, events: null, players: null })).map((s) => s.key), ['lead']);
});

test('Zeitung: je Ausgabe Aufträge für die Titelseite, keine doppelten, Foto am Artikel und Versand', async () => {
  const m = await mockModel();
  const w = world({}, m);
  const x = issueOf();
  w.g.press.issues.unshift(x);
  assert.equal(w.gen.onPaper(x), 3);
  assert.equal(w.gen.onPaper(x), 0, 'keine doppelten Aufträge in der Warteschlange');
  await w.gen.drain();
  assert.equal(m.gens().length, 3);
  for (const k of ['lead', 'politics', 'events']) {
    assert.match(x[k].gimg ?? '', /^[0-9a-f]{64}\.jpg$/, k);
    assert.ok(x[k].gtod, k);
  }
  assert.equal(x.players.gimg, undefined, 'nicht auf der Titelseite: kein Bild');
  const msgs = w.sent.filter((s) => s.type === 'paperImg');
  assert.deepEqual(msgs.map((s) => s.key).sort(), ['events', 'lead', 'politics']);
  assert.deepEqual({ ...msgs.find((s) => s.key === 'lead') }, { type: 'paperImg', id: '1-42', key: 'lead', gimg: x.lead.gimg, gtod: x.lead.gtod, gcap: x.lead.gcap });
  assert.ok(x.lead.gcap, 'Bildunterschrift zum Foto');
  assert.ok(w.gen.file(x.lead.gimg));
  // schon Bilder: kein neuer Auftrag
  assert.equal(w.gen.onPaper(x), 0);
  // Ausgabe neu gesetzt (gleiche Kennung, gleicher Inhalt, neues Objekt): vorhandene Bilder ohne neuen Auftrag
  const y = issueOf();
  w.g.press.issues.splice(0, 1, y);
  assert.equal(w.gen.onPaper(y), 0);
  await w.gen.drain();
  assert.equal(m.gens().length, 3, 'kein neuer Auftrag');
  assert.equal(y.lead.gimg, x.lead.gimg);
  // anderer Aufmacher (andere Szene) bekommt ein neues Bild
  const z = issueOf('1-42', { lead: { kicker: 'Energie', title: 'Windpark auf der Hochebene geht ans Netz', text: 'Neue Turbinen liefern Strom für die Region.' } });
  w.g.press.issues.splice(0, 1, z);
  assert.equal(w.gen.onPaper(z), 1);
  await w.gen.drain();
  assert.equal(m.gens().length, 4);
  assert.ok(z.lead.gimg && z.lead.gimg !== x.lead.gimg);
  // Galerie: Art „Zeitung“ mit Titel und „im Spiel“
  const v = w.gen.adminView();
  const row = v.gallery.find((r) => r.kind === 'zeitung' && r.ref === '1-42|lead' && r.current);
  assert.ok(row);
  assert.equal(row.kindLabel, 'Zeitung');
  assert.equal(row.title, z.lead.title);
  assert.equal(row.inList, true);
  // ausgeschaltet: keine Aufträge
  w.cfg.bildZeitung = false;
  assert.equal(w.gen.onPaper(issueOf('1-43')), 0);
  w.cfg.bildZeitung = true; w.cfg.bildOn = false;
  assert.equal(w.gen.onPaper(issueOf('1-44')), 0);
});

test('Zeitung: Beschreibung ohne Überschrift, Text, Namen; Prüfung auf echte Namen; Schlüssel nie in Antworten', async () => {
  const m = await mockModel();
  const w = world({}, m);
  const x = issueOf('2-9', { lead: { kicker: 'Unternehmen', title: 'Siemens und Lufthansa melden Rekord in Frankfurt', text: 'Bundesbank lobt Kornblumhafen.' } });
  w.g.press.issues.unshift(x);
  w.gen.onPaper(x);
  await w.gen.drain();
  const prompts = m.gens().map((c) => c.body.prompt);
  assert.equal(prompts.length, 3);
  const words = ['Siemens', 'Lufthansa', 'Frankfurt', 'Bundesbank', 'Kornblumhafen', 'Wiborg', 'Brandstetter', 'Lindenfluss', 'Unterwiesel', 'Haushalt', 'Hochwasser am', 'Rekord', 'Wiborien', 'Schlussglocke'];
  for (const p of prompts) {
    for (const wd of words) assert.ok(!p.toLowerCase().includes(wd.toLowerCase()), `„${wd}“ in der Beschreibung: ${p}`);
    for (const k of ['lead', 'politics', 'events']) { assert.ok(!p.includes(x[k].title)); assert.ok(!p.includes(x[k].text)); }
    assert.equal(realHit(p), null);
    assert.ok(!p.includes(KEY));
  }
  for (const c of m.gens()) assert.equal(c.auth, `Bearer ${KEY}`);
  // Beschreibung = Szenenplan wie im Spiel
  const plans = paperPlans(x, w.g.stocks);
  assert.deepEqual(prompts.map(sceneOf).sort(), plans.map((p) => sceneOf(promptFor(p.plan).prompt)).sort());
  const view = JSON.stringify(w.gen.adminView());
  assert.ok(!view.includes(KEY));
  assert.ok(!JSON.stringify(w.gen.diag()).includes(KEY));
  assert.ok(!JSON.stringify(w.sent).includes(KEY));
});

test('Zeitung: Verwerfen nimmt das Foto vom Artikel, Neu erzeugen ersetzt es, Pflege nach 30 Tagen', async () => {
  const m = await mockModel();
  const w = world({}, m);
  const x = issueOf('3-5');
  w.g.press.issues.unshift(x);
  w.gen.onPaper(x);
  await w.gen.drain();
  const first = x.lead.gimg;
  const row = w.gen.adminView().gallery.find((r) => r.ref === '3-5|lead');
  // neu erzeugen: neue Variante ersetzt die alte
  const r = await w.gen.adminAct({ name: 'Adele' }, row.id, 'regen');
  assert.equal(r.queued, true);
  await w.gen.drain();
  assert.ok(x.lead.gimg && x.lead.gimg !== first);
  assert.equal(w.gen.file(first), null, 'ersetztes Bild nicht mehr ausgeliefert');
  const cur = w.gen.adminView().gallery.find((q) => q.ref === '3-5|lead' && q.current);
  assert.equal(cur.variant, 1);
  // verwerfen
  w.sent.length = 0;
  await w.gen.adminAct({ name: 'Adele' }, cur.id, 'reject', 'Schrift im Bild');
  assert.equal(x.lead.gimg, undefined);
  assert.equal(x.lead.gtod, undefined);
  assert.deepEqual(w.sent, [{ type: 'paperImg', id: '3-5', key: 'lead', gimg: null }]);
  assert.equal(w.gen.file(cur.file), null);
  assert.ok(x.politics.gimg, 'andere Artikel behalten ihr Foto');
  // die Ausgabe wird neu gesetzt: das verworfene Bild wird nicht neu bestellt
  const n0 = m.gens().length;
  const y = issueOf('3-5');
  w.g.press.issues.splice(0, 1, y);
  assert.equal(w.gen.onPaper(y), 0);
  await w.gen.drain();
  assert.equal(m.gens().length, n0);
  assert.equal(y.lead.gimg, undefined);
  assert.ok(y.politics.gimg, 'übrige Bilder wiederverwendet');
  const audit = w.store.auditLog(10).map((q) => q.action);
  assert.ok(audit.includes('bildVerworfen') && audit.includes('bildNeu'));
  // Artikel nicht mehr in der Zeitung: kein Neu erzeugen
  const pol = w.gen.adminView().gallery.find((q) => q.ref === '3-5|politics' && q.current);
  w.g.press.issues.length = 0;
  await assert.rejects(() => w.gen.adminAct({ name: 'Adele' }, pol.id, 'regen'), /nicht mehr in der Zeitung/);
  // Pflege: nach 30 Tagen weg, der Artikel verliert sein Foto
  w.g.press.issues.push(y);
  w.gen.now = () => Date.now() + 31 * 86_400_000;
  assert.ok(w.gen.cleanup() >= 1);
  assert.equal(y.politics.gimg, undefined);
  assert.equal(y.events.gimg, undefined);
});

test('Zeitung: Press.publish bestellt die Bilder der Titelseite, sobald die Texte stehen', async () => {
  process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen2-data-'));
  const { Game } = await import('./game.js');
  const m = await mockModel();
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen2-g-'))), now: () => Date.now() });
  const cfg = { bildOn: true, bildFirmSzenen: false, bildUrl: m.url, bildModel: 'bildmodell-test', bildKey: '', bildSize: '1024x576', bildPerHour: 60, bildTimeoutSec: 20, bildNews: false, bildZeitung: true };
  const sent = [];
  g.imagegen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (x) => sent.push(x) });
  const issue = g.press.publish({ kind: 'vorab' });
  await g.press.ready;
  await new Promise((r) => setImmediate(r));
  await g.imagegen.drain();
  const keys = frontSpecs(issue).filter((s) => s.a?.title).map((s) => s.key);
  assert.ok(keys.length >= 1);
  assert.equal(m.gens().length, keys.length);
  for (const k of keys) assert.match(issue[k].gimg ?? '', /^[0-9a-f]{64}\.jpg$/, k);
  assert.equal(sent.filter((x) => x.type === 'paperImg').length, keys.length);
  // die Ausgabe des Spielstands trägt das Foto (überlebt Speichern und Laden)
  const snap = JSON.parse(JSON.stringify(g.press.snapshot()));
  assert.equal(snap.issues.find((x) => x.id === issue.id).lead.gimg, issue.lead.gimg);
});

// ---------------------------------------------------------------- Wiborischer Kurier
const baseModel = (lead) => ({
  kind: 'kurier', name: 'Wiborischer Kurier', edition: 'Morgenausgabe', player: 'Rita Remark', date: 'Donnerstag, 17. Dezember 2026', dateKey: '2026-12-17',
  day: 42, season: 1, stand: '07:30 Uhr', open: null, index: { value: 1234.5, change: 0.8, tag: 'Ind.' },
  lead, stories: [], more: [], articles: [{ kicker: 'Markt', title: 'Der Markt am Abend', text: 'Ein ruhiger Tag mit leichten Gewinnen. '.repeat(12) }],
  depot: null, watch: [], termine: null, why: null, tips: [], macro: null, coalition: null, phase: '',
});
const leadOf = (o = {}) => ({ plan: planScene({ seed: '1-42|lead', category: 'boerse', mood: 0.3, w: 320, h: 180 }), kicker: 'Die Schlussglocke · Aufmacher', title: 'Kornblumhafener Werft feiert Rekordauftrag', when: 'Mi 18:05', caption: 'Werft im Hafen', text: 'Die Werft meldet den größten Auftrag ihrer Geschichte. '.repeat(10), stock: null, ...o });
const images = (pdf) => (pdf.toString('latin1').match(/\/Subtype \/Image/g) ?? []).length;

test('Kurier: Foto des Aufmachers in Graustufen im PDF, ohne Foto wie bisher', { timeout: 60_000 }, async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const photo = Buffer.from(jpeg.encode({ data: Buffer.from(new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><rect width="960" height="540" fill="#4a7"/><circle cx="600" cy="200" r="90" fill="#fd8"/></svg>`).render().pixels), width: 960, height: 540 }, 82).data);
  for (const dev of P.DEVICE_IDS) {
    // ohne Foto und ohne gezeichnetes Bild (Szenenbilder im Test aus): kein Bild, kein leerer Rahmen
    const m0 = baseModel(leadOf());
    const r0 = await P.kurierPdf(m0, { dev, imgs: {} });
    assert.equal(images(r0.pdf), 0, `${dev}: ohne Foto kein Bild`);
    assert.ok(!pdfText(r0.pdf).join('\n').includes('KI-Bild'));
    // mit Foto: Bildrahmen wie beim gezeichneten Bild, Graustufen, Bildunterschrift „KI-Bild“
    const m1 = baseModel(leadOf({ photo: `${'a'.repeat(64)}.jpg` }));
    const [x] = P.kurierImages(m1, dev);
    assert.equal(x.key, 'lead');
    assert.equal(x.photo, m1.lead.photo);
    const gray = P.einkPhoto(photo, x.w, x.h);
    const d = jpeg.decode(gray, { useTArray: true });
    assert.ok(d.width <= Math.min(x.w, 960) && Math.abs(d.width / d.height - x.w / x.h) < 0.02, `${dev}: ${d.width}×${d.height}`);
    let maxDiff = 0, min = 255, max = 0;
    for (let i = 0; i < d.width * d.height; i++) {
      const [r, gg, b] = [d.data[i * 4], d.data[i * 4 + 1], d.data[i * 4 + 2]];
      maxDiff = Math.max(maxDiff, Math.abs(r - gg), Math.abs(gg - b));
      min = Math.min(min, r); max = Math.max(max, r);
    }
    assert.ok(maxDiff <= 8, `${dev}: Graustufen (Abweichung ${maxDiff})`);
    assert.ok(max - min > 200, `${dev}: Kontrast gestreckt (${min} … ${max})`);
    const r1 = await P.kurierPdf(m1, { dev, imgs: { lead: gray } });
    assert.equal(images(r1.pdf), 1, `${dev}: Foto eingebettet`);
    assert.match(pdfText(r1.pdf).join('\n'), /KI-Bild: Werft im Hafen/);
    // gleiche Seitenzahl wie mit gezeichnetem Bild im selben Rahmen
    const r2 = await P.kurierPdf(baseModel(leadOf()), { dev, imgs: { lead: gray } });
    assert.equal(r1.pages, r2.pages, dev);
    assert.ok(r1.pages >= r0.pages && r1.pages <= r0.pages + 1, `${dev}: ${r0.pages} → ${r1.pages}`);
  }
});

test('Kurier: Modell nimmt das Foto des Aufmachers aus der Zeitung', () => {
  const now = Date.now();
  const x = issueOf('1-42', { ts: now - 3_600_000 });
  x.lead.gimg = `${'b'.repeat(64)}.jpg`;
  const g = { cfg: { timezone: 'Europe/Berlin' }, news: [], stocks: new Map(), press: { issues: [x] }, market: { phase: 'closed' }, clock: { now: () => now } };
  const m = kurierModel(g, { name: 'Rita', positions: {}, watch: [] }, { now });
  assert.equal(m.lead?.photo, x.lead.gimg);
  assert.match(m.lead.text, /Kornblumhafen/);
  delete x.lead.gimg;
  assert.equal(kurierModel(g, { name: 'Rita', positions: {}, watch: [] }, { now }).lead?.photo, undefined);
  x.lead.gimg = '../../etc/passwd';
  assert.equal(kurierModel(g, { name: 'Rita', positions: {}, watch: [] }, { now }).lead?.photo, undefined, 'nur gültige Dateinamen');
});

test('Zeitung: Marktbericht behält das Börsenmotiv, unpassende Fotos der letzten 24 h werden ersetzt, Bildunterschrift passt', async () => {
  const m = await mockModel();
  const w = world({}, m);
  // Fall aus dem Spiel: Schlagzeile ohne Thema, im Text werden Branchen aufgezählt (Logistik) – das Foto zeigte Lkw
  const x = issueOf('1-50', { politics: null, events: null, players: null, lead: { kicker: 'Markt', title: 'Der WIBO-10 hebt ab', text: 'Der Leitindex legte kräftig zu. Gefragt waren vor allem Logistik & Transport sowie Lkw-Hersteller.' } });
  w.g.press.issues.unshift(x);
  const [{ plan }] = paperPlans(x, new Map());
  assert.equal(plan.cat, 'boerse', 'Marktbericht: Motiv der Szene bleibt');
  assert.equal(w.gen.onPaper(x), 1);
  await w.gen.drain();
  const first = x.lead.gimg;
  assert.ok(first);
  assert.ok(x.lead.gcap && !/lkw/i.test(x.lead.gcap), x.lead.gcap);
  assert.equal(w.gen.backfill().queued, 0, 'passendes Foto bleibt');
  // Foto aus der Zeit vor der Regel: Lkw statt Börse
  w.gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of a convoy of trucks on a motorway, outdoors. x' WHERE kind = 'zeitung' AND ref = '1-50|lead'").run();
  const n = m.gens().length;
  assert.equal(w.gen.backfill().queued, 1, 'unpassendes Foto wird neu bestellt');
  await w.gen.drain();
  assert.equal(m.gens().length, n + 1);
  assert.notEqual(x.lead.gimg, first, 'neues Foto am Artikel');
  assert.equal(w.gen.backfill().queued, 0, 'danach nichts mehr');
  // ältere Ausgabe: bleibt, wie sie ist
  x.ts = Date.now() - 2 * 24 * 3_600_000;
  w.gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of a convoy of trucks. x' WHERE kind = 'zeitung' AND ref = '1-50|lead' AND status = 'ok'").run();
  assert.equal(w.gen.backfill().queued, 0);
});
