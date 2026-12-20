// Bildmodell, Nachtlauf (imagegen.js nightActive, tick): zwischen bildNachtVon und bildNachtBis (Ortszeit des Spiels) holt das
// Nachholen fehlende Bilder ohne Stundengrenze und ohne Reserve nach, jede Minute, höchstens NIGHT_BATCH Aufträge zugleich.
// Außerhalb gilt das Stundenbudget; gleiche Stunden schalten den Nachtlauf ab; die Sicherung hält ihn an.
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
import { ImageGen, NIGHT_BATCH, BACKFILL_EVERY, PRIO } from './imagegen.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const png = (hue) => new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="576"><rect width="1024" height="576" fill="hsl(${hue},40%,55%)"/><rect x="300" y="110" width="410" height="466" fill="#3b4a5c"/></svg>`).render().asPng();

const servers = [];
async function mockModel({ status = 200 } = {}) {
  const port = await freePort();
  const calls = [];
  let hue = 0;
  const srv = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      calls.push(req.url);
      if (status !== 200) { res.writeHead(status, { 'content-type': 'application/json' }); res.end('{}'); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ data: [{ b64_json: png((hue += 29) % 360).toString('base64') }] }));
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, gens: () => calls.filter((c) => c === '/v1/images/generations') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });

// 02:30 bzw. 12:00 Uhr in Berlin (Winterzeit, UTC+1)
const NIGHT = Date.parse('2026-12-17T01:30:00Z'), NOON = Date.parse('2026-12-17T11:00:00Z');
const TITLES = ['Solaranlagen so gefragt wie nie', 'Kakao und Kaffee immer teurer', 'Neue Werkshalle für Autoteile', 'Hafen meldet Rekordumschlag',
  'Bank erhöht die Zinsen', 'Bahn baut neue Strecke', 'Chipfabrik stellt ein', 'Weinlese beginnt früher', 'Stromnetz wird ausgebaut', 'Versicherer zahlt Dividende'];
function world(cfgOver = {}, model, t = NIGHT) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen7-')));
  const g = { store, news: [], stocks: new Map(), firm: { list: [], stockOf: () => null }, metaDirty: false, press: { issues: [] } };
  g.news.push(...TITLES.map((title, i) => ({ id: `n${i}`, ts: t, title, text: 'Im Land wird gearbeitet.', category: 'wirtschaft' })));
  const cfg = { bildOn: true, bildFirmSzenen: false, bildUrl: model.url, bildModel: 'bildmodell-test', bildKey: '', bildSize: '1024x576', bildPerHour: 2, bildTimeoutSec: 20,
    bildNews: true, bildZeitung: true, bildFirmen: false, bildOrte: false, bildNachholen: true, bildNachtVon: 1, bildNachtBis: 4, ...cfgOver };
  const clock = { t };
  const gen = new ImageGen({ game: g, cfg: () => cfg, now: () => clock.t, tz: () => 'Europe/Berlin' });
  g.imagegen = gen;
  return { g, gen, cfg, clock };
}

test('Nachtlauf: Fenster in der Ortszeit des Spiels, über Mitternacht, gleich = aus', async () => {
  const m = await mockModel();
  const { gen, cfg } = world({}, m);
  assert.equal(gen.localHour(NIGHT), 2);
  assert.equal(gen.nightActive(NIGHT), true);
  assert.equal(gen.nightActive(NOON), false);
  assert.equal(gen.nightActive(Date.parse('2026-12-17T03:00:00Z')), false, '04:00 Uhr: vorbei');
  assert.equal(gen.nightActive(Date.parse('2026-12-17T00:00:00Z')), true, '01:00 Uhr: beginnt');
  cfg.bildNachtVon = 22; cfg.bildNachtBis = 3;
  assert.equal(gen.nightActive(Date.parse('2026-12-16T22:30:00Z')), true, '23:30 Uhr');
  assert.equal(gen.nightActive(NIGHT), true, '02:30 Uhr');
  assert.equal(gen.nightActive(NOON), false);
  cfg.bildNachtVon = 2; cfg.bildNachtBis = 2;
  assert.equal(gen.nightActive(NIGHT), false, 'gleich = aus');
  assert.deepEqual({ ...gen.status().night, lastStart: 0 }, { from: 2, to: 2, on: false, active: false, lastStart: 0, lastAt: 0, lastMade: 0 });
});

test('Nachtlauf: Stundenbudget gilt nicht, mehr als bildPerHour Fotos, Zählung des Laufs', async () => {
  const m = await mockModel();
  const { g, gen } = world({ bildPerHour: 2 }, m);
  const r = gen.tick();
  assert.equal(r.queued, TITLES.length, 'alle fehlenden auf einmal (unter NIGHT_BATCH)');
  assert.ok(TITLES.length <= NIGHT_BATCH);
  assert.ok([gen.running, ...gen.queue].filter(Boolean).every((j) => j.prio === PRIO.nachholen));
  await gen.drain();
  assert.equal(m.gens().length, TITLES.length, 'weit über bildPerHour = 2');
  assert.ok(g.news.every((n) => n.gimg));
  assert.equal(gen.stats.budget, 0);
  const st = gen.status();
  assert.equal(st.night.active, true);
  assert.equal(st.night.lastMade, TITLES.length);
  assert.equal(st.night.lastStart, NIGHT);
  // im Nachtlauf jede Minute: der nächste Takt läuft sofort
  assert.notEqual(gen.tick(), null);
});

test('Nachtlauf: höchstens NIGHT_BATCH Aufträge zugleich, der Rest im nächsten Takt', async () => {
  const m = await mockModel();
  const { g, gen } = world({}, m);
  for (let i = 0; i < NIGHT_BATCH + 5; i++) g.news.push({ id: `x${i}`, ts: NIGHT, title: `Meldung Nummer ${i} aus dem Land`, text: 'Text.', category: 'wirtschaft' });
  const r = gen.tick();
  assert.equal(r.queued, NIGHT_BATCH);
  await gen.drain();
  const r2 = gen.tick();
  assert.equal(r2.queued, TITLES.length + 5);
  await gen.drain();
  assert.ok(g.news.every((n) => n.gimg));
});

test('außerhalb des Nachtlaufs: Stundenbudget mit Reserve, Takt alle 5 Minuten', async () => {
  const m = await mockModel();
  const { g, gen, clock } = world({ bildPerHour: 4 }, m, NOON);
  assert.equal(gen.tick(), null, 'erst nach 5 Minuten');
  clock.t += BACKFILL_EVERY;
  const r = gen.tick();
  assert.equal(r.queued, 3, '4 je Stunde, ein Viertel Reserve');
  await gen.drain();
  assert.equal(m.gens().length, 3);
  clock.t += BACKFILL_EVERY;
  assert.equal(gen.tick().queued, 0, 'Budget für das Nachholen erschöpft');
  assert.equal(g.news.filter((n) => n.gimg).length, 3);
  assert.equal(gen.status().night.active, false);
  // Aufträge aus dem Nachtlauf, die nach dessen Ende noch warten, fallen wieder unter das Stundenbudget
  clock.t = Date.parse('2026-12-17T02:59:00Z');
  assert.ok(gen.tick().queued > 0);
  const waiting = gen.queue.length;
  clock.t = Date.parse('2026-12-17T03:00:30Z');
  await gen.drain();
  assert.ok(gen.stats.budget >= waiting - 1, 'nach 04:00 gilt das Budget wieder');
});

test('Nachtlauf aus (gleiche Stunden): auch nachts das Stundenbudget', async () => {
  const m = await mockModel();
  const { gen, clock } = world({ bildPerHour: 4, bildNachtVon: 3, bildNachtBis: 3 }, m);
  clock.t += BACKFILL_EVERY;
  assert.equal(gen.tick().queued, 3);
  await gen.drain();
  assert.equal(m.gens().length, 3);
});

test('Nachtlauf: die Sicherung hält ihn an, Fehlerpause gilt weiter', async () => {
  const m = await mockModel({ status: 500 });
  const { gen } = world({}, m);
  assert.equal(gen.tick().queued, TITLES.length);
  await gen.drain();
  assert.equal(m.gens().length, 3, 'nach drei Fehlern ausgelöst, Rest fällt weg');
  assert.equal(gen.breakerOpen(), true);
  assert.ok(gen.stats.breaker >= TITLES.length - 3);
  assert.equal(gen.tick().queued, 0, 'keine neuen Aufträge bei ausgelöster Sicherung');
  // Sicherung wieder zu: die fehlgeschlagenen warten ihre Pause ab, die übrigen kommen
  gen.breaker.until = 0;
  const r = gen.tick();
  assert.equal(r.queued, TITLES.length - 3);
  assert.equal(gen.status().night.lastMade, 0);
  gen.stop();
});

test('Nachtlauf: ältere Meldungen (bis 30 Tage) nach den heutigen Regeln neu, erst nach den fehlenden; tagsüber nicht', async () => {
  const m = await mockModel();
  const { g, gen, clock } = world({ bildPerHour: 100 }, m, NOON);
  gen.backfill({ force: true });
  await gen.drain();
  assert.ok(g.news.every((n) => n.gimg));
  // drei Tage alt: ein Nachtfoto und eines mit unpassendem Motiv, eines von der Spielleitung geprüft, eines älter als 30 Tage
  for (const n of g.news) n.ts = NOON - 3 * 24 * 3_600_000;
  g.news[9].ts = NOON - 31 * 24 * 3_600_000;
  gen.db.prepare("UPDATE genimages SET tod = 'night' WHERE ref IN ('n0', 'n9')").run();
  gen.db.prepare("UPDATE genimages SET prompt = 'Press photo of a hydroelectric dam with water rushing from the spillway. x' WHERE ref = 'n1'").run();
  gen.db.prepare("UPDATE genimages SET tod = 'night', checkedBy = 'admin' WHERE ref = 'n2'").run();
  assert.equal(gen.backfill().refit ?? 0, 0, 'tagsüber nur die letzten 24 Stunden');
  clock.t = NIGHT + 24 * 3_600_000;
  const old = g.news.map((n) => n.gimg);
  const r = gen.backfill();
  assert.equal(r.refit, 2, 'Nachtfoto und falsches Motiv, nicht das geprüfte, nicht das zu alte');
  await gen.drain();
  assert.notEqual(g.news[0].gimg, old[0]);
  assert.notEqual(g.news[1].gimg, old[1]);
  assert.equal(g.news[2].gimg, old[2]);
  assert.equal(g.news[9].gimg, old[9]);
  assert.equal(gen.backfill().refit ?? 0, 0, 'danach nichts mehr');
});
