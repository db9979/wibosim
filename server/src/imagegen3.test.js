// Bildmodell, Nachholen (imagegen.js backfill): Meldungen und Zeitungsartikel, die noch das gezeichnete Bild zeigen, bekommen
// nach und nach ein Foto, sobald das Bildmodell erreichbar ist – mit kleinstem Vorrang, aus dem Rest des Stundenbudgets,
// ohne von der Spielleitung verworfene Bilder und mit Pause nach Fehlern.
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
import { ImageGen, PRIO, BACKFILL_RETRY_MS } from './imagegen.js';
import { promptFor, MOTIF_EN, BG_EN, TOD_EN, DARK_RE } from './imageprompt.js';
import { TODS } from '../public/js/art/scene.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');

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
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen3-')));
  const sent = [];
  const g = { store, news: [], stocks: new Map(), metaDirty: false, press: { issues: [] } };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'bildmodell-test', bildKey: KEY, bildSize: '1024x576', bildPerHour: 60, bildTimeoutSec: 20, bildNews: true, bildZeitung: true, bildOrte: false, ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m) });
  g.imagegen = gen;
  return { g, gen, cfg, sent, store };
}

const newsOf = (id, title) => ({ id, ts: Date.now(), title, text: 'Im Hafen von Kornblumhafen wird gefeiert.', category: 'wirtschaft' });

test('Nachholen: alte Meldungen und Zeitungsartikel ohne Foto bekommen eins, nichts doppelt', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m);
  g.news.push(newsOf('n2', 'Werft in Kornblumhafen meldet Rekord'), newsOf('n1', 'Neue Brücke über den Lindenfluss'));
  g.press.issues.push(issueOf('1-40'));
  const r = gen.backfill();
  assert.equal(r.open, 5, '2 Meldungen + 3 Artikel');
  assert.equal(r.queued, 5);
  assert.ok(gen.queue.every((j) => j.prio === PRIO.nachholen) || gen.running, 'kleinster Vorrang');
  await gen.drain();
  assert.equal(m.gens().length, 5);
  assert.ok(g.news.every((n) => /^[0-9a-f]{64}\.jpg$/.test(n.gimg)));
  assert.ok(sent.some((x) => x.type === 'newsImg') && sent.some((x) => x.type === 'paperImg'));
  const again = gen.backfill();
  assert.deepEqual([again.open, again.queued], [0, 0], 'alles hat ein Foto');
  assert.equal(gen.status().backfill.open, 0);
});

test('Nachholen: neue Meldung hat Vorrang, ein Viertel des Stundenbudgets bleibt frei', async () => {
  const m = await mockModel();
  const { g, gen } = world({ bildPerHour: 4 }, m);
  for (let i = 0; i < 6; i++) g.news.push(newsOf(`a${i}`, `Meldung Nummer ${i} aus Wiborg`));
  const r = gen.backfill();
  assert.equal(r.open, 6);
  assert.equal(r.queued, 3, '4 je Stunde, eins bleibt frei');
  g.news.unshift(newsOf('neu', 'Frische Meldung aus Silberau'));
  gen.onNews(g.news[0]);
  const order = [gen.running, ...gen.queue.sort((a, b) => a.prio - b.prio || a.seq - b.seq)].filter(Boolean).map((j) => j.ref);
  assert.equal(order[1], 'neu', 'neue Meldung vor den nachgeholten');
  await gen.drain();
  assert.ok(g.news[0].gimg, 'neue Meldung hat ihr Foto');
});

test('Nachholen: nicht bei Bildmodell aus oder Schalter aus (außer „Jetzt nachholen“), nicht nach Verwerfen, Pause nach Fehler', async () => {
  const m = await mockModel();
  const { g, gen, cfg } = world({ bildNachholen: false }, m);
  g.news.push(newsOf('x1', 'Markthalle in Wiborg eröffnet'));
  assert.equal(gen.backfill().queued, 0, 'Schalter aus');
  assert.equal(gen.backfill({ force: true }).queued, 1, 'Knopf geht trotzdem');
  await gen.drain();
  const id = gen.adminView().gallery.find((x) => x.ref === 'x1').id;
  gen.adminAct({ name: 'Admin' }, id, 'reject', '');
  assert.equal(g.news[0].gimg ?? null, null);
  cfg.bildNachholen = true;
  assert.deepEqual(gen.backfill(), { queued: 0, open: 0 }, 'verworfen: kein neuer Auftrag');
  // Fehler: Eintrag „fehler“ von gerade eben → Pause
  g.news.push(newsOf('x2', 'Fähre nach Kornblumhafen fährt wieder'));
  gen.db.prepare("INSERT INTO genimages (key, kind, ref, prompt, status, reason, created, variant) VALUES ('news|x2|0', 'news', 'x2', 'p', 'fehler', 'HTTP 500', ?, 0)").run(Date.now());
  const r = gen.backfill();
  assert.deepEqual([r.open, r.queued], [1, 0], 'Pause nach Fehler');
  gen.now = () => Date.now() + BACKFILL_RETRY_MS + 1000;
  assert.equal(gen.backfill().queued, 1, 'nach der Pause wieder');
  await gen.drain();
  cfg.bildOn = false;
  g.news.push(newsOf('x3', 'Bahnhof in Silberau renoviert'));
  assert.equal(gen.backfill().queued, 0, 'Bildmodell aus');
});

test('Nachholen: vorhandenes Foto ohne Verweis wird sofort angehängt, ohne neue Anfrage', async () => {
  const m = await mockModel();
  const { g, gen } = world({}, m);
  g.news.push(newsOf('y1', 'Neues Museum in Wiborg'));
  gen.backfill();
  await gen.drain();
  const file = g.news[0].gimg;
  delete g.news[0].gimg;
  const n = m.gens().length;
  const r = gen.backfill();
  assert.equal(r.queued, 0);
  assert.equal(g.news[0].gimg, file);
  assert.equal(m.gens().length, n);
});

test('Doppelte Meldung (gleiche Überschrift) übernimmt das vorhandene Foto ohne Anfrage; Verwerfen nimmt es beiden', async () => {
  const m = await mockModel();
  const { g, gen, sent } = world({}, m);
  const a = newsOf('d1', 'Konflikt im Ausland verunsichert die Börse Wiboriens');
  g.news.push(a);
  gen.onNews(a);
  await gen.drain();
  assert.ok(a.gimg);
  const n = m.gens().length;
  const b = newsOf('d2', '  Konflikt im Ausland verunsichert die Börse Wiboriens ');
  g.news.unshift(b);
  assert.equal(gen.onNews(b), false, 'kein neuer Auftrag');
  assert.equal(b.gimg, a.gimg);
  assert.equal(m.gens().length, n);
  assert.ok(sent.some((x) => x.type === 'newsImg' && x.id === 'd2' && x.gimg === a.gimg));
  const id = gen.adminView().gallery.find((x) => x.ref === 'd1' && x.status === 'ok').id;
  gen.adminAct({ name: 'Admin' }, id, 'reject', 'Test');
  assert.equal(a.gimg ?? null, null);
  assert.equal(b.gimg ?? null, null, 'Kopie verliert das Foto auch');
});

test('Beschreibung physikalisch und räumlich stimmig: Innenräume ohne Landschaft, Tresor und Rechenzentrum ohne Fenster, kein Wetter drinnen', () => {
  const weather = /in falling snow|in thick fog|in the rain|during a thunderstorm/;
  for (const ref of Object.keys(MOTIF_EN)) {
    const [cat, motif] = ref.split(':');
    for (const bg of Object.keys(BG_EN)) for (const tod of Object.keys(TOD_EN)) {
      const r = promptFor({ cat, motif, bg, tod, framing: 'wide', mood: 0 });
      const scene = r.prompt.split('. ')[0];
      if (/inside a|plain neutral background/.test(scene)) {
        assert.doesNotMatch(scene, /outdoors|coast|hill|moor|forest|dunes|vineyard|skyline|harbor/, `${ref} ${bg}`);
        assert.equal(TODS[r.tod]?.wx ?? null, null, `${ref} ${tod}: kein Wetter über einem Innenraum oder einer Nahaufnahme`);
      }
      if (/windowless/.test(scene)) assert.doesNotMatch(scene, /through (the |large )?windows|outside the windows|glass/, ref);
      if (weather.test(scene)) assert.match(scene, /outdoors/, ref);
    }
  }
  // die gemeldeten Fälle
  const dc = promptFor({ cat: 'technik', motif: 'rechenzentrum', bg: 'moor', tod: 'snow', framing: 'wide', mood: 0 }).prompt;
  assert.match(dc, /windowless/); assert.doesNotMatch(dc.split('. ')[0], /snow|moor/);
  const vault = promptFor({ cat: 'boerse', motif: 'tresor', bg: 'skyline', tod: 'day', framing: 'wide', mood: 0 }).prompt;
  assert.match(vault, /no windows/); assert.doesNotMatch(vault.split('. ')[0], /skyline|large windows/);
  // Motive mit eigener Umgebung: Schiffe auf Reede nie im Moor, Weinlese nie im Schnee; Fotos seit 0.219 immer bei Tageslicht
  assert.doesNotMatch(promptFor({ cat: 'krise', motif: 'reede', bg: 'moor', tod: 'day' }).prompt, /moorland/);
  assert.notEqual(promptFor({ cat: 'agrar', motif: 'weinlese', bg: 'weinberge', tod: 'snow' }).tod, 'snow');
  assert.equal(promptFor({ cat: 'proteste', motif: 'mahnwache', bg: 'altstadt', tod: 'night' }).tod, 'day');
  // leere Szenen ohne Menschen
  assert.match(promptFor({ cat: 'krise', motif: 'riss', bg: 'skyline', tod: 'day' }).prompt, /No people in the scene/);
});

test('Nachziehen: Foto mit unpassendem Motiv (ältere Bildwahl) wird neu erzeugt, geprüfte und alte Meldungen bleiben', async () => {
  const m = await mockModel();
  const { g, gen } = world({}, m);
  g.news.push(newsOf('s1', 'Solaranlagen in den Nachbarländern so gefragt wie nie'), newsOf('s2', 'Kakao und Kaffee in Wiborien immer teurer'));
  gen.backfill();
  await gen.drain();
  assert.match(gen.db.prepare("SELECT prompt FROM genimages WHERE ref = 's1' AND status = 'ok'").get().prompt, /solar park/);
  assert.deepEqual([gen.backfill().refit ?? 0], [0], 'passende Fotos bleiben');
  // Bildwahl vor 0.216: Staudamm zur Solarmeldung, Weizenfeld zum Kaffee (von der Spielleitung geprüft)
  gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of a hydroelectric dam with water rushing from the spillway, outdoors in a mountain valley. x' WHERE ref = 's1'").run();
  gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of a wheat field with a tractor working, outdoors. x', checkedBy = 'admin' WHERE ref = 's2'").run();
  const old = g.news[0].gimg, other = g.news[1].gimg, n = m.gens().length;
  const r = gen.backfill();
  assert.equal(r.refit, 1, 'nur die ungeprüfte');
  await gen.drain();
  assert.equal(m.gens().length, n + 1);
  assert.notEqual(g.news[0].gimg, old, 'neues Foto');
  assert.equal(g.news[1].gimg, other, 'geprüftes Foto bleibt');
  assert.equal(gen.backfill().refit ?? 0, 0, 'danach nichts mehr');
  // ältere Meldung: bleibt, wie sie ist
  g.news[0].ts = Date.now() - 2 * 24 * 3_600_000;
  gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of a hydroelectric dam. x' WHERE ref = 's1' AND status = 'ok'").run();
  assert.equal(gen.backfill().refit ?? 0, 0);
});

test('Nachziehen: Nachtfoto einer jungen Meldung (vor 0.219) wird bei Tag neu erzeugt, geprüfte und alte Meldungen bleiben', async () => {
  const m = await mockModel();
  const { g, gen } = world({}, m);
  g.news.push(newsOf('n1', 'Solaranlagen in den Nachbarländern so gefragt wie nie'), newsOf('n2', 'Kakao und Kaffee in Wiborien immer teurer'), newsOf('n3', 'Neue Werkshalle für Autoteile eröffnet'));
  gen.backfill();
  await gen.drain();
  for (const r of gen.db.prepare("SELECT prompt, tod FROM genimages WHERE kind = 'news'").all()) {
    assert.ok(!DARK_RE.test(r.prompt), 'neue Fotos immer bei Tag');
    assert.ok(!['night', 'dusk', 'dawn'].includes(r.tod));
  }
  // Fotos von früher: n1 bei Nacht (Tageszeit), n2 mit Nachtwörtern, aber von der Spielleitung geprüft, n3 bei Nacht, aber alt
  gen.db.prepare("UPDATE genimages SET tod = 'night' WHERE ref IN ('n1', 'n3')").run();
  gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of coffee sacks, outdoors in a city, at night with street lights and lit windows, wide-angle shot. x', checkedBy = 'admin' WHERE ref = 'n2'").run();
  g.news[2].ts = Date.now() - 2 * 24 * 3_600_000;
  const before = g.news.map((n) => n.gimg), n0 = m.gens().length;
  const r = gen.backfill();
  assert.equal(r.refit, 1, 'nur die junge, ungeprüfte Meldung');
  await gen.drain();
  assert.equal(m.gens().length, n0 + 1);
  assert.notEqual(g.news[0].gimg, before[0], 'neues Foto');
  assert.ok(!['night', 'dusk', 'dawn'].includes(g.news[0].gtod), 'gtod bei Tag');
  assert.ok(!DARK_RE.test(m.gens().at(-1).body.prompt.split('.')[0]), 'Beschreibung bei Tag');
  assert.deepEqual(g.news.slice(1).map((n) => n.gimg), before.slice(1), 'geprüftes und altes Foto bleiben');
  assert.equal(gen.backfill().refit ?? 0, 0, 'danach nichts mehr');
});

test('Beschreibung: Fotos immer bei Tageslicht – keine Nacht, Dämmerung oder Abendlicht bei keiner Tageszeit des Plans', () => {
  for (const ref of Object.keys(MOTIF_EN)) {
    const [cat, motif] = ref.split(':');
    for (const tod of Object.keys(TOD_EN)) for (const bg of ['altstadt', 'hafen', 'felder']) {
      const r = promptFor({ cat, motif, bg, tod, framing: 'wide', mood: 0 });
      assert.ok(!DARK_RE.test(r.prompt), `${ref} ${tod}: ${r.prompt.match(DARK_RE)?.[0]}`);
      assert.ok(!/\bnight\b|\bdusk\b|\bdawn\b|evening/i.test(r.prompt.split('. ')[0]), `${ref} ${tod}`);
      assert.ok(!['night', 'dusk', 'dawn'].includes(r.tod), `${ref} ${tod}: gtod ${r.tod}`);
    }
  }
});
