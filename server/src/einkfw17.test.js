// Infomonitor ab Firmware 1.7.0: schnelles Blättern und SPI-Takt in X-Config (ft, fn, fx, sp), Einstellungen im Spiel,
// Kopf X-Spi, X-Acts mit Zeichenart, Abruf mit Bild (GET /api/device/bundle) – und Firmware 1.6.0 bekommt alles wie bisher.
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
const { Devices, configHeader, optOf, parseActs, actText, parseSpi, parseDiag, FAST_DEFAULT } = dev;
const { capsOf, unpackBits, deltaApply, PLANE } = await import('./eink/codec.js');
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

async function setup({ fw = '1.7.0', battery = '80' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkfw17-'));
  dirs.push(dir);
  const clk = { t: T0 };
  const g = new Game({ store: new Store(dir), now: () => clk.t, sendTo: () => {} });
  const dv = g.eink = new Devices({ game: g, firmware: { info: () => null }, now: () => clk.t });
  const p = (await g.register({ name: 'Prüferin', password: 'geheim123' })).player;
  const a = dv.start({ model: 'X3', fw });
  dv.pair(p, a.code);
  const key = dv.poll(a.id, a.secret).key;
  const d = dv.verify(key).device;
  dv.report(d, { battery, fw });
  dv.setPrefs(p, { night: 'aus', pages: ['markt', 'meldungen', 'briefing'] });
  return { g, dv, d, p, clk, key };
}

/** Zeilen einer Sammelantwort bzw. eines Abrufs mit Bild (z=1: 10 Felder) */
function parseParts(buf) {
  const out = [];
  let i = 0;
  while (i < buf.length) {
    const nl = buf.indexOf(10, i);
    assert.ok(nl > i, 'Kopfzeile');
    const f = buf.subarray(i, nl).toString('latin1').split(' ');
    const n = Number(f[2]);
    const [page, sub] = f[0].split('.').map(Number);
    out.push({ page, sub: sub || 0, status: Number(f[1]), len: n, etag: f[3], id: f[4], subs: f[5], act: f[6], enc: f[7], crc: f[8], field: f[9], body: buf.subarray(nl + 1, nl + 1 + n) });
    i = nl + 1 + n;
  }
  assert.equal(i, buf.length, 'Länge stimmt genau');
  return out;
}

test('X-Config: ft/fn/fx/sp nur für 1.7.0 (oder X-Cap fast); 1.6.0 unverändert', async () => {
  const { dv, d, p } = await setup();
  assert.match(configHeader(d), /;ft=0;fn=6;fx=0;sp=20$/, 'Vorgaben: schnell aus (erst nach Prüfung am Gerät einschalten), volles Bild nach 6, SPI automatisch');
  assert.deepEqual({ fast: optOf(d).fast, fastEvery: optOf(d).fastEvery, fastSwap: optOf(d).fastSwap, spi: optOf(d).spi }, { ...FAST_DEFAULT });
  dv.setOpt(p, d.id, { fast: false, fastEvery: 10, fastSwap: true, spi: 'sicher' });
  assert.match(configHeader(d), /;ft=0;fn=10;fx=1;sp=10$/);
  assert.throws(() => dv.setOpt(p, d.id, { fastEvery: 7 }), /Abstand/);
  assert.throws(() => dv.setOpt(p, d.id, { spi: '40' }), /SPI/);
  const f = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button', cap: CAP17 });
  assert.equal(f.config, configHeader(d), 'jedes Bild trägt die Einstellungen');
  assert.equal(dv.view(d).fw17, true);
  assert.equal(dv.view(d).opt.spi, 'sicher');

  const o = await setup({ fw: '1.6.0' });
  assert.doesNotMatch(configHeader(o.d), /ft=|fn=|fx=|sp=/, '1.6.0 bekommt keine neuen Felder');
  assert.equal(o.dv.view(o.d).fw17, false);
  assert.equal(o.dv.view(o.d).opt.fast, undefined, 'Ansicht für 1.6.0 unverändert');
  assert.equal(o.dv.view(o.d).spi, null);
  // ein Gerät, das „fast“ ankündigt, bekommt die Felder auch bei unbekannter Version
  assert.match(configHeader(o.d, Date.now(), 'act,fast'), /;ft=0;fn=6;fx=0;sp=20$/);
  assert.deepEqual(capsOf(CAP17), { rle: true, delta: true, clk: true, fast: true, bundle: true, spi: true });
  assert.deepEqual(capsOf('act,rle'), { rle: true, delta: false, clk: false }, 'ohne neue Kennungen wie bisher');
});

test('X-Spi und neue Kennwerte: Takt und Rückfall merken, Ereignis einmal', async () => {
  assert.deepEqual(parseSpi('20'), { mhz: 20, why: '' });
  assert.deepEqual(parseSpi('10/k'), { mhz: 10, why: 'k' });
  assert.equal(parseSpi('10/x'), null);
  assert.equal(parseSpi('abc'), null);
  assert.equal(parseSpi('0'), null);
  const { dv, d } = await setup();
  dv.report(d, { battery: '80', fw: '1.7.0', spi: '20' });
  assert.equal(dv.view(d).spi.mhz, 20);
  assert.equal(d.events?.filter((e) => e.kind === 'spi').length ?? 0, 0);
  dv.report(d, { battery: '80', fw: '1.7.0', spi: '10/b' });
  dv.report(d, { battery: '80', fw: '1.7.0', spi: '10/b' });
  assert.equal(dv.view(d).spi.mhz, 10);
  assert.match(dv.view(d).spi.text, /BUSY/);
  assert.equal(d.events.filter((e) => e.kind === 'spi').length, 1, 'Rückfall nur einmal als Ereignis');
  const kv = parseDiag('sp=20;sq=12;sd=640;vh=5;vs=1;wo=2300;bu=1;hm=180;tx=21;bz=610;wk=2;zz=5');
  assert.deepEqual(kv, { sp: 20, sq: 12, sd: 640, vh: 5, vs: 1, wo: 2300, bu: 1, hm: 180, tx: 21, bz: 610, wk: 2 });
});

test('X-Acts: 7. Feld Zeichenart und Quelle V (Vorab-Puffer); 6 Felder wie bisher', () => {
  const a = parseActs('N/S/V/420/2942/5/s,P/S/F/900/-1/-1/v,N/S/U/10/1/1/-,N/S/F/3120/2942/5,N/S/F/1/1/1/x');
  assert.equal(a.length, 4, 'unbekannte Zeichenart fällt weg');
  assert.deepEqual(a[0], { a: 'N', how: 'S', src: 'V', ms: 420, l1: 2942, l2: 5, kind: 's' });
  assert.equal(actText(a[0]), 'Weiter, kurz – aus dem Vorab-Puffer in 0,4 s (schnell)');
  assert.equal(actText(a[1]), 'Zurück, kurz – aus dem Flash in 0,9 s (voll)');
  assert.equal(a[2].kind, undefined, '„-“ = keine Zeichenart');
  assert.deepEqual(a[3], { a: 'N', how: 'S', src: 'F', ms: 3120, l1: 2942, l2: 5 }, 'Firmware 1.6.0: 6 Felder');
});

test('Abruf mit Bild: angezeigte Seite zuerst, übrige Seiten wie der Sammelabruf; Nachtruhe nur die eine Seite', async () => {
  const { dv, d, p, clk } = await setup();
  const r = await dv.bundle(d, p, { page: 2, fmt: 'bw', wake: 'timer', subs: true, cap: CAP17 });
  assert.equal(r.frame.page, 2);
  assert.equal(r.parts[0].page, 2, 'angezeigte Seite zuerst');
  assert.equal(r.parts[0].status, 200);
  assert.equal(r.parts[0].enc, 'rle');
  assert.deepEqual(r.parts.filter((x) => x.sub === 0).map((x) => x.page).sort(), [1, 2, 3]);
  assert.equal(r.parts.filter((x) => x.page === 2 && x.sub === 0).length, 1, 'angezeigte Seite nur einmal');
  assert.equal(r.pageSet, r.frame.pageSet);
  // mit den ETags: alles 304
  const have = new Map(r.parts.filter((x) => x.sub === 0 && x.page !== 2).map((x) => [x.page, x.etag]));
  const r2 = await dv.bundle(d, p, { page: 2, fmt: 'bw', wake: 'timer', etag: r.parts[0].etag, have, cap: CAP17 });
  assert.ok(r2.parts.every((x) => x.status === 304 && !x.body), JSON.stringify(r2.parts.map((x) => x.status)));
  // Differenz der angezeigten Seite zur Kopie im Gerät
  const base = unpackBits(r.parts[0].body, PLANE);
  clk.t += 7 * 60_000;
  dv.report(d, { battery: '45', fw: '1.7.0' });
  const r3 = await dv.bundle(d, p, { page: 2, fmt: 'bw', wake: 'timer', etag: r.parts[0].etag, have, cap: CAP17 });
  const plain = dv.frame(d, p, { page: 2, fmt: 'bw', wake: 'timer' });
  assert.equal(r3.parts[0].enc, 'delta');
  assert.ok(deltaApply(base, r3.parts[0].body).equals(plain.body), 'Differenz ergibt das neue Bild');
  // Nachtruhe: nur die angezeigte Seite
  dv.setPrefs(p, { night: { from: 0, to: 23 } });
  const n = await dv.bundle(d, p, { page: 1, fmt: 'bw', wake: 'timer', cap: CAP17 });
  assert.equal(n.parts.length, 1);
  assert.ok(n.frame.rest > 0);
});

test('HTTP: GET /api/device/bundle mit allen Kopfzeilen, X-Spi landet beim Gerät; /frame für 1.6.0 unverändert', async () => {
  const { g, dv, d, key } = await setup();
  const pass = (q, r, n) => n();
  const app = express();
  const ctx = { game: g, auth: pass, admin: pass, rateLimit: () => pass, every: () => ({ unref() {} }), store: { audit() {} }, limits: { apiLimit: pass } };
  const devs = installEink(app, ctx);
  // installEink legt eine eigene Geräteverwaltung an: das gekoppelte Gerät übernehmen
  for (const [k, v] of dv.byId) devs.byId.set(k, v);
  const srv = await new Promise((res) => { const s = app.listen(0, '127.0.0.1', () => res(s)); });
  servers.push(srv);
  const base = `http://127.0.0.1:${srv.address().port}`;
  const v = devs.verify(key);
  if (!v.device) { srv.close(); assert.fail(`Schlüssel nicht gefunden: ${v.error}`); }
  const h = { authorization: `Bearer ${key}`, 'x-firmware': '1.7.0', 'x-battery': '80', 'x-cap': CAP17, 'x-spi': '10/k', 'x-wake': 'timer' };
  const r = await fetch(`${base}/api/device/bundle?page=1&subs=1&acts=1&z=1&fmt=bw&rot=cw`, { headers: h });
  assert.equal(r.status, 200);
  const buf = Buffer.from(await r.arrayBuffer());
  const parts = parseParts(buf);
  assert.equal(r.headers.get('x-page'), '1');
  assert.match(r.headers.get('x-config'), /;ft=0;fn=6;fx=0;sp=20$/);
  assert.ok(r.headers.get('etag'));
  assert.equal(r.headers.get('x-parts'), String(parts.length));
  assert.equal(parts[0].page, 1, 'angezeigte Seite zuerst');
  assert.equal(parts[0].etag, r.headers.get('etag'));
  assert.equal(parts[0].enc, 'rle');
  assert.ok(parts.length >= 3);
  assert.equal(v.device.spi.mhz, 10, 'X-Spi gemerkt');
  assert.equal(v.device.spi.why, 'k');
  // Firmware 1.6.0: Einzelabruf wie bisher, ohne neue Felder in X-Config
  const o = await fetch(`${base}/api/device/frame?page=1&fmt=bw&rot=cw`, { headers: { authorization: `Bearer ${key}`, 'x-firmware': '1.6.0', 'x-cap': 'act,rle,delta,clk' } });
  assert.equal(o.status, 200);
  assert.doesNotMatch(o.headers.get('x-config'), /ft=/);
  assert.equal(o.headers.get('x-enc'), 'rle');
  await o.arrayBuffer();
  // ohne Schlüssel nichts
  assert.equal((await fetch(`${base}/api/device/bundle?page=1`)).status, 401);
});
