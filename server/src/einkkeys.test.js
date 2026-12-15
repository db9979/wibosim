// Infomonitor ab Firmware 1.3.1: Tasten einmessen. Rohdaten in X-Keys/X-Diag (auch Abweichungen ohne erkannte Taste,
// USB/Light-Sleep), Bitte ums Einmessen (X-Config kc=1, verfällt), Ergebnis vom Gerät (POST /api/device/keycal) →
// Tastentabelle in X-Config kt=…, Zuordnung je Taste, Fern-Schwellen mit Prüfung, Zurücksetzen, Anzeige- und
// Diagnose-Daten. Einheit (Game + Devices, eink/keys.js) und echter Server.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Devices, configHeader, parseDiag, parseKeys, BATT_CRIT } = await import('./eink/devices.js');
const { normTable, autoFree, defaultActs, keyTabHeader, nextRev, KEYCAL_REQ_MS } = await import('./eink/keys.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkkeys-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  const clk = { t: Date.now() };
  const dv = g.eink = new Devices({ game: g, firmware: { info: () => null }, now: () => clk.t });
  const p = (await g.register({ name: 'Tasterin', password: 'geheim123' })).player;
  const a = dv.start({ model: 'X3', fw: '1.3.0' });
  const d = dv.byId.get(dv.pair(p, a.code).id);
  return { g, dv, d, p, clk };
}

test('keys.js: Vorgabe-Zuordnung, „frei ab“ wie die Firmware, Prüfung der Tabelle, kt-Kopfzeile', () => {
  const keys = [{ l: 2, mv: 1660 }, { l: 1, mv: 1980 }, { l: 1, mv: 5 }, { l: 2, mv: 4 }, { l: 1, mv: 2560 }, { l: 1, mv: 1110 }];
  assert.deepEqual(defaultActs(keys), ['N', 'P', 'N', 'P', 'N', 'P'], 'je Leiter aufsteigend abwechselnd Weiter/Zurück');
  // Ruhewert 2942 mV (gemessen am X3): Mitte zwischen oberstem Zentrum und Ruhewert; ohne Ruhewert oberstes + 250
  assert.deepEqual(autoFree(keys, [2942, 2940]), [2751, 2300]);
  assert.deepEqual(autoFree(keys, []), [2810, 1910]);
  assert.deepEqual(autoFree([{ l: 1, mv: 5 }], [2942, 2940]), [1473, 0], 'Leiter ohne Tasten: 0 = Standardgrenzen');
  const t = normTable(keys, { idle: [2942, 2940] });
  assert.deepEqual(t.keys.map((k) => `${k.l}${k.act}${k.mv}`), ['1N5', '1P1110', '1N1980', '1P2560', '2N4', '2P1660']);
  assert.deepEqual(t.free, [2751, 2300]);
  assert.equal(keyTabHeader({ rev: 7, ...t }), 'kt=7,2751,2300,1N5,1P1110,1N1980,1P2560,2N4,2P1660');
  assert.equal(keyTabHeader(null), '');
  assert.equal(keyTabHeader({ rev: 3, keys: [], free: [0, 0] }), 'kt=3,0,0', 'zurückgesetzt: nur Stand');
  assert.equal(nextRev(null), 1);
  assert.equal(nextRev({ rev: 65535 }), 1, 'Stand läuft über, nie 0');
  // Prüfung
  assert.throws(() => normTable('x'), /fehlt/);
  assert.throws(() => normTable(Array.from({ length: 7 }, (_, i) => ({ l: 1, mv: i * 400 }))), /Höchstens 6/);
  assert.throws(() => normTable([{ l: 3, mv: 5 }]), /Leiter/);
  assert.throws(() => normTable([{ l: 1, mv: 4000 }]), /Zentrum/);
  assert.throws(() => normTable([{ l: 1, mv: 12.5 }]), /Zentrum/);
  assert.throws(() => normTable([{ l: 1, mv: 1000 }, { l: 1, mv: 1050 }]), /näher als 100/);
  assert.doesNotThrow(() => normTable([{ l: 1, mv: 1000 }, { l: 2, mv: 1050 }]), 'verschiedene Leitern dürfen nah beieinander liegen');
  assert.throws(() => normTable([{ l: 1, mv: 5, act: 'Q' }]), /Wirkung/);
  assert.throws(() => normTable([{ l: 1, mv: 2560 }], { free: [2600, 0] }), /mindestens 2610/);
  assert.throws(() => normTable([], { free: [2000, 0] }), /mindestens 2320/, 'ohne Tasten über der obersten Standardstufe');
  assert.deepEqual(normTable([{ l: 1, mv: 2560 }], { free: [2700, 0] }).free, [2700, 0]);
});

test('Kopfzeilen 1.3.1: X-Keys mit Rohwerten/USB/Light-Sleep, alte Form bleibt lesbar; X-Diag mit Ruhewerten', () => {
  assert.deepEqual(parseKeys('N2942/5/3650/8/1/-1,-2950/2400/3660/3000/6/2,R100/2940/120/3650/4/0,P2000/2950'), [
    { k: 'N', l1: 2942, l2: 5, r1: 3650, r2: 8, usb: true, light: false, tab: false, ix: -1 },
    { k: '-', l1: 2950, l2: 2400, r1: 3660, r2: 3000, usb: false, light: true, tab: true, ix: 2 },
    { k: 'R', l1: 100, l2: 2940, r1: 120, r2: 3650, usb: false, light: false, tab: true, ix: 0 },
    { k: 'P', l1: 2000, l2: 2950 },
  ]);
  assert.equal(parseKeys(Array(20).fill('N1/2/3/4/0/-1').join(',')).length, 12, 'höchstens 12 je Abruf');
  assert.deepEqual(parseKeys('N1/2/3/4,N1/2/3/4/99/1'), [], 'unvollständig oder unsinnige Bits fallen weg');
  assert.deepEqual(parseDiag('i1=2942;i2=2938;r1=3650;r2=3644;f1=2692;f2=2688;kr=4;kn=6;kp=0;ls=0;us=1;r9=1'),
    { i1: 2942, i2: 2938, r1: 3650, r2: 3644, f1: 2692, f2: 2688, kr: 4, kn: 6, kp: 0, ls: 0, us: 1 });
});

test('Einmessen: Bitte → X-Config kc=1 (verfällt), Ergebnis vom Gerät → Tabelle kt, Abbruch löscht nur die Bitte', async () => {
  const { dv, d, p, clk } = await setup();
  assert.equal(configHeader(d, clk.t), `pu=0;pf=10;ss=0;bc=${BATT_CRIT};g=1`, 'ohne Tabelle und Bitte wie bisher');
  assert.throws(() => dv.setKeys({ id: 'fremd' }, d.id, { cal: true }), /nicht gefunden/);
  assert.throws(() => dv.setKeys(p, d.id, null), /fehlen/);
  assert.throws(() => dv.setKeys(p, d.id, { foo: 1 }), /Unbekannte/);
  let v = dv.setKeys(p, d.id, { cal: true });
  assert.equal(v.keys.calRequested, clk.t);
  assert.match(dv.frame(d, p, { page: 1 }).config, /;kc=1$/, 'Bitte geht mit dem nächsten Bild ans Gerät');
  clk.t += KEYCAL_REQ_MS + 1;
  assert.doesNotMatch(configHeader(d, clk.t), /kc=1/, 'verfällt nach einem Tag');
  assert.equal(dv.keysView(d).calRequested, null);
  dv.setKeys(p, d.id, { cal: true });
  v = dv.setKeys(p, d.id, { cal: false });
  assert.equal(v.keys.calRequested, null, 'zurückgenommen');

  // Abbruch am Gerät: Bitte weg, keine Tabelle
  dv.setKeys(p, d.id, { cal: true });
  assert.deepEqual(dv.saveKeyCal(d, { status: 'abbruch' }), { ok: true, rev: 0 });
  assert.equal(d.keyCalReq, null);
  assert.equal(d.keyTab, undefined);

  // Ergebnis: sechs Tasten, „frei ab“ vom Gerät
  dv.setKeys(p, d.id, { cal: true });
  const res = dv.saveKeyCal(d, {
    status: 'ok', fw: '1.3.1', free: [2751, 2300], idle: { m1: 2942, m2: 2940, r1: 3650, r2: 3648 },
    keys: [{ l: 2, mv: 4, raw: 6 }, { l: 1, mv: 5, raw: 7 }, { l: 1, mv: 1110, raw: 1400 }, { l: 1, mv: 1980, raw: 2500 }, { l: 1, mv: 2560, raw: 3300 }, { l: 2, mv: 1660, raw: 2100 }],
  });
  assert.deepEqual(res, { ok: true, rev: 1 });
  assert.equal(d.keyCalReq, null, 'Bitte erledigt');
  assert.match(configHeader(d, clk.t), /;kt=1,2751,2300,1N5,1P1110,1N1980,1P2560,2N4,2P1660$/);
  assert.equal(d.events.at(-1).kind, 'tasten');
  // unpassendes „frei ab“ vom Gerät: wird berechnet statt abgelehnt
  const r2 = dv.saveKeyCal(d, { status: 'ok', free: [10, 0], idle: { m1: 2942 }, keys: [{ l: 1, mv: 5 }, { l: 1, mv: 1110 }] });
  assert.equal(r2.rev, 2);
  assert.deepEqual(d.keyTab.free, [2026, 0]);
  // ungültige Tabelle: nicht gespeichert, Stand bleibt
  const bad = dv.saveKeyCal(d, { status: 'ok', keys: [{ l: 1, mv: 5 }, { l: 1, mv: 20 }] });
  assert.equal(bad.ok, false);
  assert.match(bad.error, /näher als/);
  assert.equal(d.keyTab.rev, 2);
});

test('Zuordnung je Taste, Fern-Schwellen und Zurücksetzen: geprüft, neuer Stand, Anzeige- und Diagnose-Daten', async () => {
  const { dv, d, p, clk } = await setup();
  assert.throws(() => dv.setKeys(p, d.id, { act: ['N'] }), /Noch keine/);
  assert.throws(() => dv.setKeys(p, d.id, { reset: true }), /keine Einmessung/);
  dv.saveKeyCal(d, { status: 'ok', idle: { m1: 2942, m2: 2940 }, keys: [{ l: 1, mv: 5 }, { l: 1, mv: 1110 }, { l: 2, mv: 4 }, { l: 2, mv: 1660 }] });
  assert.throws(() => dv.setKeys(p, d.id, { act: ['N', 'P'] }), /für 4 Tasten/);
  assert.throws(() => dv.setKeys(p, d.id, { act: ['N', 'P', 'Q', 'X'] }), /Wirkung/);
  assert.throws(() => dv.setKeys(p, d.id, { act: ['N', 'N', 'R', 'X'] }), /„Zurück“/, 'ohne Zurück-Taste abgelehnt');
  let v = dv.setKeys(p, d.id, { act: ['N', 'P', 'R', 'X'] });
  assert.equal(v.keys.tab.rev, 2);
  assert.deepEqual(v.keys.tab.keys.map((k) => k.act), ['N', 'P', 'R', 'X']);
  assert.match(configHeader(d, clk.t), /kt=2,\d+,\d+,1N5,1P1110,2R4,2X1660$/);
  v = dv.setKeys(p, d.id, { act: ['N', 'P', 'R', 'X'] });
  assert.equal(v.keys.tab.rev, 2, 'unverändert: kein neuer Stand');

  // Fern-Schwellen aus den Rohdaten
  assert.throws(() => dv.setKeys(p, d.id, { table: [{ l: 1, mv: 5 }, { l: 1, mv: 9999 }] }), /Zentrum/);
  assert.throws(() => dv.setKeys(p, d.id, { table: [{ l: 1, mv: 5 }, { l: 1, mv: 1110 }], free: [900, 0] }), /mindestens 1160/);
  dv.report(d, { diag: 'i1=2942;i2=2940;r1=3650;r2=3648;f1=2692;f2=2690;kr=2;kn=4;kp=0;ls=0;us=0', keys: '-2950/2700/3660/3400/0/-1' });
  v = dv.setKeys(p, d.id, { table: [{ l: 1, mv: 5 }, { l: 1, mv: 1110 }, { l: 1, mv: 1980 }, { l: 1, mv: 2560 }, { l: 2, mv: 4 }, { l: 2, mv: 1660 }], free: [0, 2500] });
  assert.equal(v.keys.tab.src, 'fern');
  assert.deepEqual(v.keys.tab.free, [2751, 2500], 'leer = Mitte zum Ruhewert aus X-Diag');
  assert.equal(v.keys.tab.rev, 3);
  assert.equal(v.keys.deviceRev, 2, 'Gerät hat noch Stand 2');
  assert.equal(d.events.at(-1).kind, 'tasten-fern');

  // Anzeige: Rohdaten-Tabelle, Ruhewerte
  assert.equal(v.diag.keys.at(-1).k, '-');
  assert.equal(v.diag.keys.at(-1).r2, 3400);
  assert.equal(v.diag.kv.r1, 3650);
  // Diagnose-Export: anonym, mit Zentren und Ruhewerten
  const x = dv.diagDevices().geraete[0];
  assert.equal(x.tastenTabelle.stand, 3);
  assert.deepEqual(x.tastenTabelle.zentren[0], { leiter: 1, mv: 5, roh: -1, wirkung: 'N', lage: null });
  assert.deepEqual(x.ruhewerte, { l1: 2942, l2: 2940, roh1: 3650, roh2: 3648, freiAb1: 2692, freiAb2: 2690, lightSleep: 0 });
  assert.equal(x.tasten.at(-1).r1, 3660);
  assert.equal(x.einmessenAngefordert, false);
  const s = JSON.stringify(dv.diagDevices());
  assert.ok(!s.includes(d.id) && !s.includes('Tasterin') && !s.includes(p.id), 'keine Geräte-ID, kein Spieler');

  // Zurücksetzen: leere Tabelle mit neuem Stand → Gerät nutzt die Standardgrenzen
  v = dv.setKeys(p, d.id, { reset: true });
  assert.equal(v.keys.tab.keys.length, 0);
  assert.match(configHeader(d, clk.t), /;kt=4,0,0$/);
  assert.throws(() => dv.setKeys(p, d.id, { reset: true }), /keine Einmessung/);
  // Selbsttest-Bericht mit Rohwerten: Abweichung ohne Taste wird gesammelt
  const n = d.keys.length;
  const r = dv.saveReport(d, { fw: '1.3.1', adc: { l1: 2940, l2: 2939, r1: 3650, r2: 3649, ir1: 3651, ir2: 3650, idle: 2692, f2: 2690, kn: 0, kr: 4, ls: 0, us: 1 }, keys: [{ k: '-', l1: 2950, l2: 2700, r1: 3660, r2: 3400, fl: 3, ix: -1 }, { k: 'Z', l1: 1, l2: 2 }] });
  assert.equal(r.adc.ir1, 3651);
  assert.equal(r.adc.us, true);
  assert.deepEqual(r.keys[0], { k: '-', l1: 2950, l2: 2700, r1: 3660, r2: 3400, usb: true, light: true, tab: false, ix: -1 });
  assert.equal(d.keys.length, n + 1, 'nur die Abweichung mit Rohwerten zählt, nicht die alte Form ohne Taste');
});

// ------------------------------------------------------------------ echter Server
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function startServer() {
  const port = 20_000 + Math.floor(Math.random() * 8000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkkeys-srv-'));
  dirs.push(dir);
  const src = path.dirname(fileURLToPath(import.meta.url));
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', UPDATE_CHECK: 'off', NEWS_FEEDS: 'http://127.0.0.1:9/feed', ADMIN_SETUP_CODE: 'einkkeys-setup', TRUST_PROXY: '' },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const s = { proc, base: `http://127.0.0.1:${port}`, err: '' };
  proc.stderr.on('data', (x) => { s.err += x.toString(); });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${s.base}/api/health`); if (r.ok) return s; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
}

test('Server: Tasten einmessen anstoßen, X-Config kc/kt, Ergebnis-Endpunkt, Zuordnung, Zurücksetzen', async (t) => {
  const S = await startServer();
  t.after(async () => {
    S.proc.kill('SIGTERM');
    await new Promise((r) => { if (S.proc.exitCode !== null) r(); else { S.proc.on('exit', r); setTimeout(r, 4000); } });
  });
  const req = async (url, { method = 'GET', body, headers = {} } = {}) => {
    const r = await fetch(S.base + url, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } });
    const buf = Buffer.from(await r.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buf.toString()); } catch { /* binär */ }
    return { status: r.status, headers: r.headers, json };
  };
  const bearer = (x) => ({ authorization: `Bearer ${x}` });
  const token = (await req('/api/register', { method: 'POST', body: { name: 'Messer', password: 'geheimgeheim1' } })).json.token;
  const st = await req('/api/device/pair/start', { method: 'POST', body: { model: 'Xteink X3', fw: '1.3.0' } });
  assert.equal((await req('/api/eink/pair', { method: 'POST', body: { code: st.json.code }, headers: bearer(token) })).status, 200);
  const key = (await req('/api/device/pair/poll', { method: 'POST', body: { id: st.json.id, secret: st.json.secret } })).json.key;
  const id = (await req('/api/eink', { headers: bearer(token) })).json.devices[0].id;
  const patch = (keys) => req(`/api/eink/devices/${id}`, { method: 'PATCH', body: { keys }, headers: bearer(token) });

  assert.equal((await req('/api/device/keycal', { method: 'POST', body: { status: 'ok' } })).status, 401, 'nur mit Geräteschlüssel');
  const on = await patch({ cal: true });
  assert.equal(on.status, 200);
  assert.ok(on.json.keys.calRequested);
  const h = { ...bearer(key), 'x-firmware': '1.3.1', 'x-diag': 'i1=2942;i2=2940;r1=3650;r2=3648;kr=0;kn=0;kp=0;ls=0;us=0', 'x-keys': '-2950/2600/3660/3300/0/-1' };
  const f1 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  assert.equal(f1.status, 200);
  assert.match(f1.headers.get('x-config'), /;kc=1$/);
  const cal = await req('/api/device/keycal', { method: 'POST', headers: bearer(key), body: { status: 'ok', idle: { m1: 2942, m2: 2940 }, keys: [{ l: 1, mv: 5, raw: 7 }, { l: 2, mv: 1660, raw: 2100 }] } });
  assert.deepEqual(cal.json, { ok: true, rev: 1 });
  const bad = await req('/api/device/keycal', { method: 'POST', headers: bearer(key), body: { status: 'ok', keys: [{ l: 9, mv: 5 }] } });
  assert.equal(bad.status, 200, 'ungültig: trotzdem 200, damit das Gerät nicht endlos wiederholt');
  assert.equal(bad.json.ok, false);
  assert.equal(bad.json.rev, 0);
  const f2 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  assert.match(f2.headers.get('x-config'), /;kt=1,1473,2300,1N5,2N1660$/);
  assert.doesNotMatch(f2.headers.get('x-config'), /kc=1/);
  const s = (await req('/api/eink', { headers: bearer(token) })).json.devices[0];
  assert.equal(s.keys.tab.keys.length, 2);
  assert.equal(s.diag.keys.at(-1).k, '-', 'Abweichung ohne Taste in der Diagnose');
  assert.equal((await patch({ act: ['N', 'X'] })).status, 400, 'ohne Zurück-Taste abgelehnt');
  assert.equal((await patch({ act: ['N', 'P'] })).json.keys.tab.rev, 2);
  assert.equal((await patch({ table: [{ l: 1, mv: 5 }, { l: 1, mv: 1110 }], free: [0, 0] })).json.keys.tab.rev, 3);
  assert.equal((await patch({ reset: true })).json.keys.tab.keys.length, 0);
  const f3 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  assert.match(f3.headers.get('x-config'), /;kt=4,0,0$/);
});
