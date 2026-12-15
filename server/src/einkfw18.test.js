// Infomonitor ab Firmware 1.8.0: Zwischenspeicher für 20 Plätze (X-Cap p20), Gültigkeit je Seite (X-Cap ttl: X-Ttl und
// 11. Feld im Sammelabruf/Abruf mit Bild), nur Geändertes im Abruf mit Bild (ETag je Seite), Rastern erst bei Bedarf –
// und Firmware 1.7.0 bekommt alles wie bisher.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const dev = await import('./eink/devices.js');
const { Devices, parseHave, parseDiag, cacheSlots, subBatchMax, copyTtl, BATCH_MAX, CACHE_SLOTS_P20, SUB_BATCH_P20, TTL_MIN_S, TTL_MAX_S, STATIC_PAGES } = dev;
const { capsOf, unpackBits, deltaApply, PLANE } = await import('./eink/codec.js');
const { PAGE_IDS } = await import('./eink/pages.js');
const { setViewPrefs } = await import('./eink/livepages.js');
const { default: express } = await import('express');
const { installEink } = await import('./routes/eink.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
const servers = [];
after(() => {
  for (const s of servers) s.close();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});
const T0 = Date.UTC(2026, 11, 9, 9, 35);   // Mi 10:35 in Berlin
const CAP17 = 'act,rle,delta,clk,fast,bundle,spi';
const CAP18 = `${CAP17},ttl,p20`;

async function setup({ fw = '1.8.0', many = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkfw18-'));
  dirs.push(dir);
  const clk = { t: T0 };
  const g = new Game({ store: new Store(dir), now: () => clk.t, sendTo: () => {} });
  const dv = g.eink = new Devices({ game: g, firmware: { info: () => null }, now: () => clk.t });
  const p = (await g.register({ name: 'Prüferin', password: 'geheim123' })).player;
  const a = dv.start({ model: 'X3', fw });
  dv.pair(p, a.code);
  const key = dv.poll(a.id, a.secret).key;
  const d = dv.verify(key).device;
  dv.report(d, { battery: '80', fw });
  if (many) {
    setViewPrefs(g, p, { skip: false });   // leere Seiten zeigen: so sind sicher mehr als 12 Seiten sichtbar
    dv.setPrefs(p, { night: 'aus', pages: PAGE_IDS.slice(0, 20) });
  } else dv.setPrefs(p, { night: 'aus', pages: ['markt', 'meldungen', 'begriff'] });
  return { g, dv, d, p, clk, key };
}

/** Zeilen einer Sammelantwort bzw. eines Abrufs mit Bild (z=1: 10 Felder, mit ttl=1: 11) */
function parseParts(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const nl = buf.indexOf(10, i);
    assert.ok(nl > i, 'Kopfzeile');
    const f = buf.subarray(i, nl).toString('latin1').split(' ');
    const n = Number(f[2]);
    const [page, sub] = f[0].split('.').map(Number);
    out.push({ page, sub: sub || 0, status: Number(f[1]), len: n, etag: f[3], id: f[4], fields: f.length, ttl: f[10], body: buf.subarray(nl + 1, nl + 1 + n) });
    i = nl + 1 + n;
  }
  assert.equal(i, buf.length, 'Länge stimmt genau');
  return out;
}

test('Kennungen und Grenzen: ttl/p20 in X-Cap, 20 Plätze nur für 1.8.0, X-Have bis Platz 20', async () => {
  const c = capsOf(CAP18);
  assert.equal(c.ttl, true);
  assert.equal(c.p20, true);
  assert.equal(capsOf(CAP17).ttl, undefined, 'nur angekündigt');
  assert.equal(cacheSlots({ fw: '1.7.0' }, CAP17), BATCH_MAX);
  assert.equal(cacheSlots({ fw: '1.7.0' }, 'p20'), CACHE_SLOTS_P20, 'eigene Builds über X-Cap');
  assert.equal(cacheSlots({ fw: '1.8.0' }, ''), CACHE_SLOTS_P20);
  assert.equal(subBatchMax({ fw: '1.8.0' }), SUB_BATCH_P20);
  assert.ok(subBatchMax({ fw: '1.7.0' }) < SUB_BATCH_P20);
  const h = parseHave('2="a-bw-cw",13="b-bw-cw",20.3="c-bw-cw",21="d-bw-cw",0="e"');
  assert.equal(h.get(13), '"b-bw-cw"');
  assert.equal(h.get('20.3'), '"c-bw-cw"');
  assert.equal(h.has(21), false, 'über 20 nie');
  assert.equal(h.has(0), false);
  // lange Liste (20 Seiten und Unterseiten) wird nicht abgeschnitten
  const long = Array.from({ length: 20 }, (_, i) => `${i + 1}="${'x'.repeat(30)}-bw-cw"`).join(',') + ',' + Array.from({ length: 5 }, (_, k) => `20.${k + 1}="${'y'.repeat(30)}-bw-cw"`).join(',');
  assert.ok(long.length > 1000);
  const hl = parseHave(long);
  assert.equal(hl.size, 25);
});

test('X-Diag: neue Kennwerte (SD-Karte, Flash, Seitenwechsel ohne/mit WLAN), 20 Plätze, lange Kopfzeile', () => {
  const base = Array.from({ length: 60 }, (_, i) => `xx${i}=1`).join(';');   // unbekannte Schlüssel davor (lange Kopfzeile)
  const d = parseDiag(`${base};cv=17;cs=60;sk=1;sn=12;sm=180;fk=640;cb=15400;cw=95;ol=40;on=3;sk2=9`);
  assert.deepEqual({ cv: d.cv, cs: d.cs, sk: d.sk, sn: d.sn, sm: d.sm, fk: d.fk, cb: d.cb, cw: d.cw, ol: d.ol, on: d.on }, { cv: 17, cs: 60, sk: 1, sn: 12, sm: 180, fk: 640, cb: 15400, cw: 95, ol: 40, on: 3 });
  assert.equal(parseDiag('sk=9').sk, 4, 'begrenzt');
});

test('Gültigkeit je Seite (copyTtl): statische Seiten bis nach Mitternacht, sonst 2 × Takt in Grenzen', () => {
  const tz = 'Europe/Berlin';
  const now = Date.UTC(2026, 11, 9, 21, 0);   // 22:00 in Berlin
  for (const id of STATIC_PAGES) assert.equal(copyTtl(id, 300, { now, tz }), 2 * 3600 + 60, id);
  assert.equal(copyTtl('begriff', 300, { now: Date.UTC(2026, 11, 9, 22, 58), tz }), TTL_MIN_S, 'kurz vor Mitternacht mindestens TTL_MIN_S');
  assert.equal(copyTtl('markt', 300, { now, tz }), 600);
  assert.equal(copyTtl('markt', 120, { now, tz }), TTL_MIN_S, 'nie unter 10 Minuten');
  assert.equal(copyTtl('meldungen', 900, { now, tz }), 1800);
  assert.equal(copyTtl('markt', 86_400, { now, tz }), TTL_MAX_S, 'nie über die Obergrenze');
});

test('Abruf mit Bild für 1.8.0: alle 20 Plätze, ttl je Teil, nur Geändertes mit Bild', async () => {
  const { dv, d, p, clk } = await setup({ many: true });
  const r = await dv.bundle(d, p, { page: 1, fmt: 'bw', wake: 'timer', subs: true, cap: CAP18 });
  assert.ok(r.pages > BATCH_MAX, `mehr als 12 sichtbare Seiten (${r.pages})`);
  assert.equal(dv.state(p).cachePages, CACHE_SLOTS_P20, 'Hinweis im Spiel: 20 Plätze');
  assert.equal(dv.view(d).cacheSlots, CACHE_SLOTS_P20);
  const own = r.parts.filter((x) => x.sub === 0).map((x) => x.page).sort((a, b) => a - b);
  assert.deepEqual(own, Array.from({ length: Math.min(r.pages, CACHE_SLOTS_P20) }, (_, i) => i + 1), 'alle Plätze bis 20');
  assert.ok(r.parts.every((x) => Number.isFinite(x.ttl) && x.ttl >= TTL_MIN_S), 'Gültigkeit je Teil');
  assert.ok(Number.isFinite(r.frame.ttl), 'auch die angezeigte Seite');
  assert.ok(r.parts.filter((x) => x.sub > 0).length <= SUB_BATCH_P20);
  // Unterseiten auch hinter Platz 12 möglich (Zahl je Seite kommt mit)
  assert.ok(r.parts.filter((x) => x.sub === 0 && x.page > BATCH_MAX).every((x) => Number.isFinite(x.subs)));

  // zweiter Abruf mit allen ETags: alles 304, kein Bild
  const have = new Map();
  for (const x of r.parts) if (x.page !== 1 || x.sub) have.set(x.sub ? `${x.page}.${x.sub}` : x.page, x.etag);
  const r2 = await dv.bundle(d, p, { page: 1, fmt: 'bw', wake: 'timer', subs: true, etag: r.parts[0].etag, have, cap: CAP18 });
  assert.ok(r2.parts.every((x) => x.status === 304 && !x.body), JSON.stringify(r2.parts.filter((x) => x.status !== 304).map((x) => `${x.page}.${x.sub}`)));

  // nach einiger Zeit (Akku gefallen = Fußzeile anders): nur die geänderten Seiten mit Bild, als Differenz zur Kopie
  const base = new Map(r.parts.filter((x) => x.sub === 0 && x.body).map((x) => [x.page, unpackBits(x.body, PLANE)]));
  clk.t += 7 * 60_000;
  dv.report(d, { battery: '25', fw: '1.8.0' });
  const r3 = await dv.bundle(d, p, { page: 1, fmt: 'bw', wake: 'timer', subs: true, etag: r.parts[0].etag, have, cap: CAP18 });
  const changed = r3.parts.filter((x) => x.status === 200);
  assert.ok(changed.length > 0, 'etwas hat sich geändert');
  for (const x of changed.filter((y) => y.sub === 0 && y.enc === 'delta' && base.has(y.page))) {
    const plain = dv.frame(d, p, { page: x.page, fmt: 'bw', wake: 'button', prefetch: true });
    assert.ok(deltaApply(base.get(x.page), x.body).equals(plain.body), `Differenz von Seite ${x.page} ergibt das neue Bild`);
  }
  assert.ok(r3.parts.filter((x) => x.status === 304).every((x) => !x.body));
});

test('Rastern erst bei Bedarf: hat das Gerät alle Seiten, rendert der Server nach einem Leeren des Bildspeichers nichts', async () => {
  const { dv, d, p } = await setup({ many: true });
  const r = await dv.bundle(d, p, { page: 1, fmt: 'bw', wake: 'timer', cap: CAP18 });
  const have = new Map(r.parts.filter((x) => x.page !== 1).map((x) => [x.page, x.etag]));
  dv.cache.clear();   // wie nach einem Neustart bzw. verdrängt
  dv.sent.clear();
  const before = dv.stats.renders;
  const r2 = await dv.bundle(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: r.parts[0].etag, have, cap: CAP18 });
  assert.ok(r2.parts.every((x) => x.status === 304), 'alles unverändert');
  assert.equal(dv.stats.renders, before, 'kein Rastern für unveränderte Seiten');
  // braucht jemand das Bild, wird es gerastert
  const f = dv.frame(d, p, { page: 2, fmt: 'bw', wake: 'button', prefetch: true });
  assert.equal(f.body.length, PLANE);
  assert.equal(dv.stats.renders, before + 1);
});

test('Firmware 1.7.0 unverändert: 12 Plätze, keine ttl, keine X-Ttl', async () => {
  const { dv, d, p } = await setup({ fw: '1.7.0', many: true });
  const r = await dv.bundle(d, p, { page: 1, fmt: 'bw', wake: 'timer', subs: true, cap: CAP17 });
  assert.ok(r.pages > BATCH_MAX);
  assert.equal(Math.max(...r.parts.map((x) => x.page)), BATCH_MAX, 'nur die ersten 12 Plätze');
  assert.ok(r.parts.every((x) => x.ttl === undefined));
  assert.equal(r.frame.ttl, undefined);
  const f13 = dv.frame(d, p, { page: 13, fmt: 'bw', wake: 'button', cap: CAP17 });
  assert.equal(f13.subs, 0, 'hinter Platz 12 keine Unterseiten');
  assert.equal(dv.state(p).cachePages, BATCH_MAX, 'Hinweis im Spiel wie bisher');
});

test('HTTP: X-Ttl und 11. Feld nur mit ttl=1; 1.7.0 bekommt 10 Felder', async () => {
  const { g, dv, key } = await setup();
  const pass = (q, r, n) => n();
  const app = express();
  const ctx = { game: g, auth: pass, admin: pass, rateLimit: () => pass, every: () => ({ unref() {} }), store: { audit() {} }, limits: { apiLimit: pass } };
  const devs = installEink(app, ctx);
  for (const [k, v] of dv.byId) devs.byId.set(k, v);
  const srv = await new Promise((res) => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  servers.push(srv);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const h = { authorization: `Bearer ${key}`, 'x-firmware': '1.8.0', 'x-battery': '80', 'x-cap': CAP18, 'x-wake': 'timer' };
  const r = await fetch(`${base}/api/device/bundle?page=3&subs=1&acts=1&z=1&ttl=1&fmt=bw&rot=cw`, { headers: h });
  assert.equal(r.status, 200);
  const parts = parseParts(Buffer.from(await r.arrayBuffer()));
  assert.ok(parts.every((x) => x.fields === 11), 'elf Felder');
  assert.equal(parts[0].page, 3);
  assert.equal(parts[0].id, 'begriff');
  assert.equal(r.headers.get('x-ttl'), parts[0].ttl, 'X-Ttl = Feld der angezeigten Seite');
  // bis kurz nach Mitternacht (Spielzeitzone); in den letzten Minuten vor Mitternacht greift das Minimum von 600 s
  assert.ok(Number(parts[0].ttl) >= 600, 'Begriff des Tages gilt mindestens bis kurz nach Mitternacht');
  assert.equal(parts.find((x) => x.id === 'markt').ttl, '600', 'Markt: 2 × 5 Minuten im Handel');
  // ohne ttl=1: zehn Felder wie bisher (Kopfzeile X-Ttl kommt trotzdem, ältere Firmware ignoriert sie)
  const r2 = await fetch(`${base}/api/device/bundle?page=1&subs=1&acts=1&z=1&fmt=bw&rot=cw`, { headers: h });
  assert.ok(parseParts(Buffer.from(await r2.arrayBuffer())).every((x) => x.fields === 10));
  // 1.7.0: weder X-Ttl noch 11. Feld, auch wenn ttl=1 in der Anfrage stünde
  const o = await fetch(`${base}/api/device/bundle?page=1&subs=1&acts=1&z=1&ttl=1&fmt=bw&rot=cw`, { headers: { ...h, 'x-firmware': '1.7.0', 'x-cap': CAP17 } });
  assert.equal(o.headers.get('x-ttl'), null);
  assert.ok(parseParts(Buffer.from(await o.arrayBuffer())).every((x) => x.fields === 11 ? x.ttl === '-' : x.fields === 10));
  const f = await fetch(`${base}/api/device/frame?page=1&fmt=bw&rot=cw`, { headers: { ...h, 'x-firmware': '1.7.0', 'x-cap': CAP17 } });
  assert.equal(f.headers.get('x-ttl'), null);
  await f.arrayBuffer();
});
