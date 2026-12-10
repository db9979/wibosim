// Infomonitor ab Firmware 1.6.0: gepackte Bilder (PackBits, X-Enc rle), Differenzbilder (X-Enc delta, Grundlagen mit
// Speichergrenze), Uhr-Felder (X-Field), Takt bei schwachem Akku, Teilaktualisierung ab Werk, Tastenschilder am Rand samt
// Lage der Tasten – und ältere Firmware bekommt alles wie bisher. Feste Uhrzeiten.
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
const { Devices, configHeader, optOf, batterySecs, batteryStretch, tzOffsetS, material, BATT_STRETCH_MAX_S } = dev;
const codec = await import('./eink/codec.js');
const { packBits, unpackBits, deltaEncode, deltaApply, crcHex, capsOf, BaseStore, PLANE } = codec;
const { fieldsOf, fieldHeader } = await import('./eink/pages.js');
const kl = await import('./eink/keylabels.js');
const { normTable } = await import('./eink/keys.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const T0 = Date.UTC(2026, 11, 9, 9, 35);   // Mi 10:35 in Berlin
const CAP = 'act,rle,delta,clk';

async function setup({ fw = '1.6.0', battery = '80' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkfw16-'));
  dirs.push(dir);
  // Spieluhr an der festen Testuhr: mit Date.now() konnte zwischen zwei setup()-Aufrufen die Börsenphase wechseln
  // (Turbo-Tag 60 s) und damit der Takt – der Vergleich in „Takt bei schwachem Akku“ wackelte
  const clk = { t: T0 };
  const g = new Game({ store: new Store(dir), now: () => clk.t, sendTo: () => {} });
  const dv = g.eink = new Devices({ game: g, firmware: { info: () => null }, now: () => clk.t });
  const p = (await g.register({ name: 'Prüferin', password: 'geheim123' })).player;
  const a = dv.start({ model: 'X3', fw });
  dv.pair(p, a.code);
  const d = dv.verify(dv.poll(a.id, a.secret).key).device;
  dv.report(d, { battery, fw });
  dv.setPrefs(p, { night: 'aus', pages: ['markt', 'meldungen', 'briefing'] });
  return { g, dv, d, p, clk };
}
/** feste Pseudozufallsbytes (kein Math.random) */
function lcg(n, seed = 7) {
  const b = Buffer.alloc(n);
  let x = seed;
  for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) >>> 0; b[i] = x >>> 24; }
  return b;
}
const KEYS6 = [{ l: 2, mv: 500, pos: 'rl' }, { l: 2, mv: 1200, pos: 'rr' }, { l: 1, mv: 100, pos: 'b1' }, { l: 1, mv: 700, pos: 'b2' }, { l: 1, mv: 1300, pos: 'b3' }, { l: 1, mv: 1900, pos: 'b4' }];

test('PackBits: Rundweg für Grenzfälle, Zufall und echte Seiten; gepackt deutlich kleiner', async () => {
  for (const b of [Buffer.alloc(0), Buffer.from([1]), Buffer.from([2, 2]), Buffer.alloc(300, 0xff), lcg(1000), Buffer.concat([lcg(129), Buffer.alloc(200, 0), lcg(3)])]) {
    assert.ok(unpackBits(packBits(b), b.length).equals(b), `Rundweg (${b.length} Byte)`);
  }
  assert.ok(packBits(lcg(5000)).length <= 5000 + Math.ceil(5000 / 128), 'Zufall wächst höchstens um 1/128');
  assert.throws(() => unpackBits(Buffer.from([0x05, 1]), 6), /zu lang/);
  assert.throws(() => unpackBits(Buffer.from([0xfe, 1]), 6), /zu kurz/);
  const { dv, d, p } = await setup();
  let raw = 0, z = 0;
  for (const k of [1, 2, 3]) {
    const f = dv.frame(d, p, { page: k, fmt: 'bw', wake: 'button' });
    assert.equal(f.body.length, PLANE);
    const pk = packBits(f.body);
    assert.ok(unpackBits(pk, PLANE).equals(f.body));
    raw += f.body.length; z += pk.length;
  }
  assert.ok(z < raw * 0.5, `echte Seiten gepackt unter 50 % (${z} von ${raw} Byte)`);
});

test('Gerät mit X-Cap rle: gepackt, Prüfsumme über die entpackte Ebene, ETag wie ungepackt', async () => {
  const { dv, d, p } = await setup();
  const plain = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button' });
  const f = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button', cap: 'act,rle' });
  assert.equal(f.enc, 'rle');
  assert.equal(f.etag, plain.etag, 'ETag bezieht sich auf das ungepackte Bild');
  const out = unpackBits(f.body, PLANE);
  assert.ok(out.equals(plain.body));
  assert.equal(f.crc, crcHex(plain.body));
  assert.ok(f.body.length < PLANE / 2);
  assert.equal(f.field, undefined, 'ohne clk keine Felder');
  // Graustufen-Formate bleiben ungepackt
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'planes', wake: 'button', cap: CAP }).enc, undefined);
  assert.deepEqual(capsOf('act, rle;delta clk'), { rle: true, delta: true, clk: true });
  assert.equal(capsOf('delta').delta, false, 'delta nur zusammen mit rle');
});

test('Differenzbild: richtige Basis → delta, falsche Basis → volles Bild, Speichergrenze', async () => {
  const { dv, d, p, clk } = await setup();
  const f1 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button', cap: CAP });
  const base = unpackBits(f1.body, PLANE);
  clk.t += 7 * 60_000;
  dv.report(d, { battery: '45', fw: '1.6.0' });   // Akku in der Fußzeile ändert sich
  const plain = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button' });
  assert.notEqual(plain.etag, f1.etag);
  const f2 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button', cap: CAP, etag: f1.etag });
  assert.equal(f2.enc, 'delta');
  assert.equal(f2.base, f1.etag);
  assert.ok(f2.body.length < 4000, `Differenz klein (${f2.body.length} Byte)`);
  const out = deltaApply(base, f2.body);
  assert.ok(out.equals(plain.body), 'Differenz ergibt das neue Bild');
  assert.equal(crcHex(out), f2.crc);
  // Gerät hat eine andere Kopie (unbekannter ETag) → gepackt voll
  const f3 = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button', cap: CAP, etag: '"0000000000-bw-cw"' });
  assert.equal(f3.enc, 'rle');
  // falsche Basis am Gerät: Prüfsumme passt nicht → Firmware holt voll
  const wrong = deltaApply(Buffer.alloc(PLANE, 0xff), f2.body);
  assert.notEqual(crcHex(wrong), f2.crc);
  // Basis gleich dem Bild → 304 wie bisher
  assert.ok(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button', cap: CAP, etag: plain.etag }).body === null);
  // Speichergrenze: älteste Grundlage fällt heraus, Summe bleibt unter der Grenze
  const st = new BaseStore({ maxBytes: 3000, ttlMs: 60_000 });
  st.put('a', 'A', lcg(1000, 1), 0);
  st.put('b', 'B', lcg(1000, 2), 0);
  st.put('c', 'C', lcg(1000, 3), 0);
  assert.ok(st.bytes <= 3000);
  assert.equal(st.get('a', 'A', 1), null, 'älteste verdrängt');
  assert.ok(st.get('c', 'C', 1).equals(lcg(1000, 3)));
  assert.equal(st.get('c', 'X', 1), null, 'anderer ETag');
  assert.equal(st.get('c', 'C', 70_000), null, 'abgelaufen');
  const e = deltaEncode(Buffer.alloc(PLANE), Buffer.alloc(PLANE));
  assert.equal(e.length, 4, 'gleiche Ebene: nur Kopf, n = 0');
});

test('Uhr-Felder: Meldungen (Uhrzeit), Briefing (Countdown), Kopfzeile; nur mit clk', async () => {
  const { dv, d, p } = await setup();
  const off = tzOffsetS(T0, 'Europe/Berlin');
  assert.equal(off, 3600, 'Winterzeit');
  const f = dv.frame(d, p, { page: 2, fmt: 'bw', wake: 'button', cap: CAP });
  assert.equal(f.pageId, 'meldungen');
  assert.match(f.field, /^wh:392:26:110:22:2:2:-?\d+$/);
  assert.equal(f.now, Math.floor(T0 / 1000));
  const m = { id: 'briefing', foot: {}, data: { open: { countdown: 'in 35 Min.', at: T0 + 35 * 60_000 } } };
  const fl = fieldsOf(m, T0, 3600);
  assert.equal(fl.length, 1);
  assert.equal(fl[0].k, 'cd');
  assert.equal(fl[0].t, Math.floor((T0 + 35 * 60_000) / 1000));
  assert.equal(fl[0].f, 3, 'weiß auf Schwarz, rechtsbündig');
  assert.ok(fl[0].x + fl[0].w <= 528 && fl[0].y >= 70 && fl[0].y + fl[0].h <= 128, 'im schwarzen Kasten');
  assert.deepEqual(fieldsOf({ ...m, band: { id: 'x' } }, T0, 3600), [], 'mit Band keine Felder (Inhalt verkleinert)');
  assert.deepEqual(fieldsOf({ ...m, data: { open: { countdown: 'in 5 Min.', at: T0 - 1000 } } }, T0, 3600), [], 'Ziel vorbei');
  assert.equal(fieldHeader([{ k: 'wh', x: 1, y: 2, w: 3, h: 4, s: 2, f: 2, t: 3600 }, { k: 'cd', x: 5, y: 6, w: 7, h: 8, s: 2, f: 3, t: 9 }]), 'wh:1:2:3:4:2:2:3600+cd:5:6:7:8:2:3:9');
  assert.equal(dv.frame(d, p, { page: 2, fmt: 'bw', wake: 'button', cap: 'act' }).field, undefined);
});

test('Takt bei schwachem Akku: ab 1.6.0 unter 20 % doppelt, unter 10 % vierfach, am Netzteil normal', async () => {
  assert.equal(batteryStretch(50), 1);
  assert.equal(batteryStretch(19), 2);
  assert.equal(batteryStretch(9), 4);
  assert.equal(batteryStretch(9, true), 1, 'am Netzteil normal');
  assert.equal(batterySecs(600, 15), 1200);
  assert.equal(batterySecs(600, 5), 2400);
  assert.equal(batterySecs(3 * 3600, 5), BATT_STRETCH_MAX_S, 'gedeckelt');
  assert.equal(batterySecs(6 * 3600, 5), 6 * 3600, 'lange Takte bleiben');
  const a = await setup({ battery: '80' });
  const b = await setup({ battery: '15' });
  const c = await setup({ fw: '1.5.0', battery: '15' });
  const ra = a.dv.frame(a.d, a.p, { page: 1, fmt: 'bw', wake: 'timer' }).refresh;
  const rb = b.dv.frame(b.d, b.p, { page: 1, fmt: 'bw', wake: 'timer' }).refresh;
  const rc = c.dv.frame(c.d, c.p, { page: 1, fmt: 'bw', wake: 'timer' }).refresh;
  assert.equal(rb, batterySecs(ra, 15), `gestreckt (${ra} → ${rb} s)`);
  assert.equal(rc, ra, 'Firmware 1.5.0 wie bisher');
  assert.equal(b.dv.view(b.d).stretch, 2);
  assert.equal(c.dv.view(c.d).stretch, 1);
});

test('Teilaktualisierung ab Werk an für 1.6.0; selbst ausgeschaltet bleibt aus; 1.5.0 wie bisher', async () => {
  const { dv, d, p } = await setup();
  assert.match(configHeader(d), /^pu=1;/);
  dv.setOpt(p, d.id, { slide: true });
  assert.equal(optOf(d).partial, true, 'andere Einstellung ändert die Vorgabe nicht');
  assert.equal(d.opt.partialSet, undefined);
  dv.setOpt(p, d.id, { partial: false });
  assert.match(configHeader(d), /^pu=0;/);
  dv.setOpt(p, d.id, { gray: false });
  assert.equal(optOf(d).partial, false, 'bleibt aus');
  const o = await setup({ fw: '1.5.0' });
  assert.match(configHeader(o.d), /^pu=0;/);
  assert.equal(o.dv.view(o.d).opt.partial, false);
  assert.equal(o.dv.view(o.d).opt.partialSet, undefined, 'interne Kennung nicht in der Ansicht');
});

test('ältere Firmware: kein X-Enc, keine Felder, keine Schilder, Sammelabruf wie bisher', async () => {
  const { dv, d, p } = await setup({ fw: '1.5.0' });
  dv.saveKeyCal(d, { status: 'ok', keys: KEYS6, idle: { m1: 3000, m2: 3000 } });
  const f = dv.frame(d, p, { page: 3, fmt: 'bw', wake: 'button', cap: 'act' });
  assert.equal(f.body.length, PLANE);
  for (const k of ['enc', 'crc', 'base', 'field', 'now']) assert.equal(f[k], undefined, k);
  const t = dv.frame(d, p, { page: 3, fmt: 'bw', wake: 'timer', cap: 'act' });
  assert.equal(t.etag, f.etag, 'kein Unterschied zwischen Knopf und Wecker (keine Tastenhilfe)');
  const r = await dv.frames(d, p, { fmt: 'bw', cap: 'act' });
  assert.ok(r.parts.every((x) => !x.enc && !x.field && (!x.body || x.body.length === PLANE)));
});

test('Tastenschilder: Lage aus der Einmessung, Drehung, Hilfe nach dem Aufwecken, ohne Lage keine', async () => {
  // Lagen und Drehung
  assert.deepEqual(kl.placeOf('rl'), { side: 'left', a: 111, b: 238 });
  assert.equal(kl.placeOf('rl', { flip: true }).side, 'right');
  assert.equal(kl.placeOf('b1', { flip: true }).side, 'top');
  assert.equal(kl.placeOf('rl', { mirror: true }).side, 'right');
  assert.equal(kl.placeOf('b1', { mirror: true }).side, 'bottom');
  assert.ok(kl.placeOf('b1', { mirror: true }).a > 400);
  assert.deepEqual(kl.turnOf('cw', { turn: true, mirror: true }), { flip: false, mirror: false });
  assert.deepEqual(kl.turnOf('ccw', {}), { flip: true, mirror: false });
  assert.deepEqual(kl.turnOf('cw', { turn: false, mirror: true }), { flip: true, mirror: false });
  assert.deepEqual(kl.turnOf('cw', { turn: true, mirror: false }), { flip: false, mirror: true });
  assert.equal(kl.turnOf('none', {}), null, 'Querformat: keine Schilder');
  // Einmessung mit Lage
  assert.throws(() => normTable([{ l: 1, mv: 100, pos: 'xx' }]), /Unbekannte Lage/);
  assert.throws(() => normTable([{ l: 1, mv: 100, pos: 'b1' }, { l: 1, mv: 900, pos: 'b1' }]), /derselben Lage/);
  const { dv, d, p, clk } = await setup();
  dv.setPrefs(p, { pages: ['bedienung', 'markt'] });   // ruhige Seite: ändert sich nur durch die Schilder
  const before = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button' });
  dv.saveKeyCal(d, { status: 'ok', keys: KEYS6, idle: { m1: 3000, m2: 3000 } });
  assert.deepEqual(d.keyTab.keys.map((k) => k.pos), ['b1', 'b2', 'b3', 'b4', 'rl', 'rr']);
  assert.deepEqual(dv.view(d).keys.tab.keys.map((k) => k.pos).sort(), ['b1', 'b2', 'b3', 'b4', 'rl', 'rr']);
  clk.t += 1000;
  const btn = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button' });
  assert.notEqual(btn.etag, before.etag, 'nach dem Aufwecken mit Schildern');
  assert.ok(btn.body, 'neue Schilder kommen immer an');
  // planmäßig danach: ohne Schilder, aber nur Schilder geändert → kein neues Bild (304 mit dem ETag der Kopie)
  clk.t += 60_000;
  const tm = dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer', etag: btn.etag });
  assert.ok(tm.body === null, 'Schilder allein erzwingen kein Bild');
  assert.equal(tm.etag, btn.etag);
  // Einstellung „aus“: keine Schilder
  dv.setOpt(p, d.id, { labels: 'aus' });
  clk.t += 30_000;
  assert.equal(dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'button' }).etag, dv.frame(d, p, { page: 1, fmt: 'bw', wake: 'timer' }).etag);
  assert.throws(() => dv.setOpt(p, d.id, { labels: 'immer' }), /Tastenschilder/);
  // Liste der Schilder: Hilfe ohne Aktionen, mit Aktionen deren Texte
  const tab = { keys: [{ act: 'N', pos: 'rl' }, { act: 'P', pos: 'b2' }, { act: 'X', pos: 'b3' }] };
  const h = kl.keyLabels(tab, { help: true, turn: { flip: false, mirror: false } });
  assert.deepEqual(h.map((x) => x.t), ['Weiter', 'Zurück', 'Neu laden']);
  const s = kl.keyLabels(tab, { slots: { n: { label: 'dafür' }, p: { label: 'dagegen' }, e: { label: 'Enthaltung' } }, turn: { flip: false, mirror: false } });
  assert.deepEqual(s.map((x) => x.t), ['dafür', 'dagegen', 'Neu laden']);
  assert.match(s[1].s, /3 s: Enthaltung/);
  assert.equal(kl.keyLabels({ keys: [{ act: 'N' }] }, { help: true, turn: { flip: false } }), null, 'ohne Lage keine Schilder');
  assert.ok(kl.bottomLeft(h), 'Schild unten links: Zustandsfeld weicht');
  // Lage von Hand (ältere Einmessung)
  dv.setKeys(p, d.id, { pos: [null, 'b2', 'b3', 'b4', 'rl', 'rr'] });
  assert.equal(d.keyTab.keys[0].pos, undefined);
  assert.throws(() => dv.setKeys(p, d.id, { pos: ['rl', 'rl', null, null, null, null] }), /derselben Lage/);
  // material: Schilder allein sind unwesentlich
  const mA = { id: 'markt', head: 'x', foot: { index: 1, keys: [{ t: 'Weiter' }] }, data: {} };
  assert.equal(material(mA, { ...mA, foot: { index: 1, sleep: true } }), false);
  assert.equal(material({ ...mA, foot: { index: 1 } }, { ...mA, foot: { index: 1, sleep: true } }), true, 'ohne Schilder wie bisher');
});
