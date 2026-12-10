// Infomonitor ab Firmware 1.3.0: Selbsttest-Bericht (SSID nur gehasht), Kennwerte und Tastendrücke bei jedem Abruf,
// Meldung am Gerät erledigen (auch im Posteingang gelesen), Akku-Warnung als Benachrichtigung (einmal, mit Rückstellung),
// Rückfall nach misslungenem Update (X-Rollback und alte Firmware ohne Kopf), Geräte-Einstellungen (X-Config, X-Note),
// Diagnose-Abschnitt ohne persönliche Daten. Einheit (Game + Devices) und echter Server.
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
const { routeFor } = await import('./notifyprefs.js');
const { kindCat } = await import('../public/js/notifycore.js');
const { Devices, OPT_DEFAULT, configHeader, parseDiag, parseKeys, BATT_CRIT, REPORT_MAX } = await import('./eink/devices.js');
const { markDone, noteState } = await import('./eink/notes.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

/** Spiel mit Uhr, ein Spieler mit gekoppeltem Gerät; Benachrichtigungen werden mitgeschrieben */
async function setup(fwVersion = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkdiag-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  const clk = { t: Date.now() };
  const fw = { v: fwVersion, info() { return this.v ? { version: this.v } : null; } };
  const dv = g.eink = new Devices({ game: g, firmware: fw, now: () => clk.t });
  const p = (await g.register({ name: 'Prüferin', password: 'geheim123' })).player;
  p.inbox = [];
  const a = dv.start({ model: 'X3', fw: '1.2.3' });
  const d = dv.byId.get(dv.pair(p, a.code).id);
  const sent = [];
  const orig = g.social.notify.bind(g.social);
  g.social.notify = (pid, n) => { sent.push({ pid, ...n }); return orig(pid, n); };
  return { g, dv, d, p, clk, fw, sent };
}

test('Kopfzeilen: X-Diag und X-Keys werden begrenzt gelesen, X-Config aus den Geräte-Einstellungen', () => {
  assert.deepEqual(parseDiag('mv=4012;ma=-35;tc=251;i1=3290;xx=7;hk=abc;ch=1;wm=99999999'), { mv: 4012, ma: -35, tc: 251, i1: 3290, ch: 1, wm: 600_000 });
  assert.deepEqual(parseDiag(''), {});
  assert.deepEqual(parseKeys('N1110/2950,P2010/2951,E3300/1200,Q1/2,N99999/1'), [
    { k: 'N', l1: 1110, l2: 2950 }, { k: 'P', l1: 2010, l2: 2951 }, { k: 'E', l1: 3300, l2: 1200 }]);
  assert.equal(configHeader({}), `pu=0;pf=10;ss=0;bc=${BATT_CRIT};g=1`, 'Vorgabe: Teilaktualisierung aus, Diashow aus, Graustufen erlaubt');
  assert.equal(OPT_DEFAULT.partial, false);
  assert.equal(OPT_DEFAULT.lowBatt, 15);
  assert.equal(OPT_DEFAULT.slideMin, 2);
  assert.equal(OPT_DEFAULT.fullEvery, 10);
});

test('Geräte-Einstellungen: prüfen, speichern, als X-Config ans Gerät, Diashow nur mit Minuten', async () => {
  const { dv, d, p } = await setup();
  assert.throws(() => dv.setOpt(p, d.id, null), /fehlen/);
  assert.throws(() => dv.setOpt(p, d.id, { fullEvery: 0 }), /Volles Bild/);
  assert.throws(() => dv.setOpt(p, d.id, { fullEvery: 2.5 }), /Volles Bild/);
  assert.throws(() => dv.setOpt(p, d.id, { slideMin: 999 }));
  assert.throws(() => dv.setOpt(p, d.id, { lowBatt: 99 }));
  assert.throws(() => dv.setOpt({ id: 'fremd' }, d.id, { partial: true }), 'nur eigene Geräte');
  const v = dv.setOpt(p, d.id, { partial: true, fullEvery: 5, slide: true, slideMin: 10, gray: false, lowBatt: 20 });
  assert.deepEqual(v.opt, { partial: true, fullEvery: 5, slide: true, slideMin: 10, lowBatt: 20, gray: false, fullMin: 30, upd: 'nachts', labels: 'wach' });
  assert.equal(configHeader(d), `pu=1;pf=5;ss=10;bc=${BATT_CRIT};g=0`);
  dv.setOpt(p, d.id, { slide: false });
  assert.match(configHeader(d), /ss=0/, 'Diashow aus: ss=0');
  const f = dv.frame(d, p, { page: 1 });
  assert.equal(f.config, configHeader(d), 'jedes Bild trägt die Einstellungen');
});

test('Selbsttest-Bericht: feste Felder, Zahlen begrenzt, SSID nur gehasht, höchstens REPORT_MAX', async () => {
  const { dv, d, p } = await setup();
  const r = dv.saveReport(d, {
    reason: 'selftest', fw: '1.3.0', wake: 'timer', evil: 'x'.repeat(5000),
    adc: { l1: 3301, l2: 3299, key: 'N', i1: 3300, i2: 3298, idle: 3100, b1: [1300, 2300, 3000], b2: 1800 },
    keys: [{ k: 'N', l1: 1110, l2: 3290 }, { k: 'P', l1: 2010, l2: 3291 }, { k: 'Z', l1: 1, l2: 2 }],
    bat: { ok: true, soc: 64, mv: 3912, ma: -42, avg: -40, tc: 231, chg: false },
    wifi: { ssid: 'Zuhause-Müller', rssi: -58, ch: 6 },
    mem: { heap: 140_000, heapMin: 90_000, appFree: 400_000 }, t: { wifi: 2100, fetch: 900, draw: 4200, awake: 9000 },
  });
  assert.equal(r.fw, '1.3.0');
  assert.equal(r.bat.soc, 64);
  assert.equal(r.adc.key, 'N');
  assert.equal(r.keys[2].k, '-', 'unbekannte Taste');
  assert.match(r.wifi.ssidHash, /^[0-9a-f]{8}$/);
  assert.equal(r.evil, undefined, 'fremde Felder fallen weg');
  const raw = JSON.stringify(d);
  assert.ok(!raw.includes('Zuhause-Müller'), 'SSID nie im Klartext gespeichert');
  assert.ok(!JSON.stringify(dv.diagDevices()).includes('Zuhause'), 'Diagnose-Export ohne SSID-Hinweis');
  assert.ok(!JSON.stringify(dv.diagDevices()).includes(d.id), 'Diagnose-Export ohne Geräte-ID');
  assert.equal(d.keys.length, 2, 'gemessene Tasten für das Einmessen gesammelt');
  for (let i = 0; i < REPORT_MAX + 3; i++) dv.saveReport(d, { fw: '1.3.0' });
  assert.equal(d.reports.length, REPORT_MAX);
  const view = dv.view(d);
  assert.equal(view.diag.reports.length, 3, 'Ansicht: die letzten drei');
  // Kennwerte und Tastendrücke bei jedem Abruf
  dv.report(d, { battery: '70', fw: '1.3.0', diag: 'mv=3950;ma=-20;i1=3300;i2=3299;wm=1800', keys: 'N1105/3300,P2005/3301' });
  assert.equal(d.kv.mv, 3950);
  assert.equal(d.keys.at(-1).k, 'P');
  assert.equal(dv.diagDevices().tastenJeTaste.N.n, 2);
});

test('Meldung am Gerät erledigt: gilt auch im Posteingang als gelesen, Band zeigt die nächste', async () => {
  const { g, dv, d, p, clk } = await setup();
  dv.setPrefs(p, { night: 'aus' });
  g.notify(p.id, { kind: 'margin', title: 'Margin Call', text: 'Bitte nachschießen' });
  g.notify(p.id, { kind: 'alert', title: 'Kursalarm ABC', text: 'über 12 €' });
  const f = dv.frame(d, p, { page: 1 });
  assert.ok(f.note, 'X-Note: ID der Meldung im Band');
  const shown = p.einkNotes.find((n) => n.id === f.note);
  assert.equal(shown.title, 'Kursalarm ABC');
  const r = markDone(g, p, f.note, clk.t);
  assert.deepEqual(r, { ok: true, id: f.note, inbox: true });
  assert.equal(p.inbox.find((i) => i.id === shown.ref).read, true, 'im Posteingang gelesen');
  assert.ok(!noteState(p, clk.t).open.some((n) => n.id === f.note), 'nicht mehr offen');
  const f2 = dv.frame(d, p, { page: 1, etag: f.etag });
  assert.notEqual(f2.note, f.note, 'Band zeigt die nächste Meldung');
  // ohne ID: die neueste offene; danach nichts mehr offen
  assert.equal(markDone(g, p, '', clk.t).ok, true);
  assert.equal(markDone(g, p, 'gibtsnicht', clk.t).ok, false);
});

test('Akku-Warnung: einmal je Entladung an der Schwelle, nicht beim Laden, abschaltbar; eigenes Thema mit Push', async () => {
  const { g, dv, d, p, sent } = await setup();
  assert.equal(kindCat('einkbatt'), 'einkdev');
  const rt = routeFor(g, p, { kind: 'einkbatt' });
  assert.equal(rt.push, true, 'Push standardmäßig an');
  assert.equal(rt.inbox, true);
  const batt = () => sent.filter((s) => s.kind === 'einkbatt');
  dv.report(d, { battery: '40', fw: '1.3.0' });
  dv.report(d, { battery: '16', fw: '1.3.0' });
  assert.equal(batt().length, 0);
  dv.report(d, { battery: '15', fw: '1.3.0' });
  assert.equal(batt().length, 1, 'an der Schwelle (15 %)');
  assert.equal(batt()[0].pid, p.id);
  assert.match(batt()[0].title, /Akku 15 %/);
  dv.report(d, { battery: '12', fw: '1.3.0' });
  dv.report(d, { battery: '17', fw: '1.3.0' });
  assert.equal(batt().length, 1, 'nur einmal, Schwankung stellt nicht zurück');
  dv.report(d, { battery: '25', fw: '1.3.0' });
  dv.report(d, { battery: '14', fw: '1.3.0', diag: 'ch=1' });
  assert.equal(batt().length, 1, 'lädt gerade: keine Warnung');
  dv.report(d, { battery: '14', fw: '1.3.0', diag: 'ch=0' });
  assert.equal(batt().length, 2, 'nach dem Aufladen wieder scharf');
  assert.ok(p.inbox.some((i) => i.kind === 'einkbatt'), 'im Posteingang');
  dv.setOpt(p, d.id, { lowBatt: 0 });
  dv.report(d, { battery: '60', fw: '1.3.0' });
  dv.report(d, { battery: '3', fw: '1.3.0' });
  assert.equal(batt().length, 2, 'Warnung aus');
});

test('Update misslungen: Rückfall per X-Rollback, alte Firmware ohne Kopf, kein neues Angebot, erneut freigeben', async () => {
  const { dv, d, p, fw, sent } = await setup('1.3.0');
  dv.setOpt(p, d.id, { upd: 'sofort' });   // ab 1.4.0: Update-Fenster (ab Werk nachts) – hier ohne Fenster
  dv.report(d, { battery: '80', fw: '1.2.3' });
  assert.equal(dv.frame(d, p, { page: 1 }).firmware, '1.3.0', 'Update angeboten');
  // Weg 1: Firmware 1.2.3 kennt kein X-Rollback – meldet sich nach dem Ausliefern zweimal mit der alten Version
  dv.otaServed(d, '1.3.0');
  dv.report(d, { battery: '80', fw: '1.2.3' });
  assert.equal(d.ota.fails, 1);
  assert.equal(dv.frame(d, p, { page: 1 }).firmware, '1.3.0', 'einmal misslungen: noch einmal versuchen');
  dv.otaServed(d, '1.3.0');
  dv.report(d, { battery: '80', fw: '1.2.3' });
  assert.equal(d.ota.blocked, true);
  assert.equal(dv.frame(d, p, { page: 1 }).firmware, null, 'nicht noch einmal anbieten');
  assert.equal(dv.updateState(d).state, 'fehlgeschlagen');
  assert.equal(sent.filter((s) => s.kind === 'einkfw').length, 1, 'Meldung im Spiel');
  dv.retryOta(p, d.id);
  assert.equal(dv.frame(d, p, { page: 1 }).firmware, '1.3.0', 'erneut freigegeben');

  // Weg 2: neuere Firmware (≥ 1.3.0) fällt selbst zurück und meldet X-Rollback
  fw.v = '1.3.1';
  dv.report(d, { battery: '80', fw: '1.3.0' });
  dv.otaServed(d, '1.3.1');
  dv.report(d, { battery: '80', fw: '1.3.0', rollback: '1.3.1' });
  assert.equal(d.ota.rb, true);
  assert.equal(dv.updateState(d).state, 'zurückgefallen');
  assert.equal(dv.frame(d, p, { page: 1 }).firmware, null);
  dv.report(d, { battery: '80', fw: '1.3.0', rollback: '1.3.1' });
  const fwMsgs = sent.filter((s) => s.kind === 'einkfw');
  assert.equal(fwMsgs.length, 2, 'Rückfall nur einmal gemeldet');
  assert.match(fwMsgs[1].text, /zurückgefallen/);
  assert.ok(d.events.some((e) => e.kind === 'rueckfall' && e.v === '1.3.1'));
  assert.equal(dv.view(d).diag.ota.rollback, true);
  // Update gelingt später: Sperre fällt
  fw.v = '1.3.2';
  dv.otaServed(d, '1.3.2');
  dv.report(d, { battery: '80', fw: '1.3.2' });
  assert.equal(d.ota, null);
});

// ------------------------------------------------------------------ echter Server
const SETUP = 'einkdiag-setup-code';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function startServer() {
  const port = 20_000 + Math.floor(Math.random() * 8000);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkdiag-srv-'));
  dirs.push(dir);
  const src = path.dirname(fileURLToPath(import.meta.url));
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', UPDATE_CHECK: 'off', NEWS_FEEDS: 'http://127.0.0.1:9/feed', ADMIN_SETUP_CODE: SETUP, TRUST_PROXY: '' },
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

test('Server: Bericht, Kennwerte, X-Config/X-Note, Meldung erledigen, Einstellungen, Diagnose', async (t) => {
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
  const reg = await req('/api/register', { method: 'POST', body: { name: 'Messerin', password: 'geheimgeheim1' } });
  const token = reg.json.token;
  const st = await req('/api/device/pair/start', { method: 'POST', body: { model: 'Xteink X3', fw: '1.2.3' } });
  assert.equal((await req('/api/eink/pair', { method: 'POST', body: { code: st.json.code }, headers: bearer(token) })).status, 200);
  const key = (await req('/api/device/pair/poll', { method: 'POST', body: { id: st.json.id, secret: st.json.secret } })).json.key;
  assert.equal((await req('/api/eink/prefs', { method: 'PUT', body: { night: 'aus' }, headers: bearer(token) })).status, 200);

  // ohne Schlüssel kein Bericht
  assert.equal((await req('/api/device/report', { method: 'POST', body: { fw: '1.3.0' } })).status, 401);
  const rep = await req('/api/device/report', { method: 'POST', headers: bearer(key), body: { reason: 'selftest', fw: '1.3.0', wifi: { ssid: 'GeheimesNetz', rssi: -60 }, bat: { ok: true, soc: 55, mv: 3870, ma: -30, tc: 225 }, keys: [{ k: 'N', l1: 1100, l2: 3300 }] } });
  assert.equal(rep.status, 200, JSON.stringify(rep.json));
  assert.equal(rep.json.ok, true);
  assert.equal(rep.headers.get('cache-control'), 'no-store');

  // Abruf mit Kennwerten; Antwort trägt X-Config
  const h = { ...bearer(key), 'x-battery': '55', 'x-rssi': '-60', 'x-firmware': '1.3.0', 'x-diag': 'mv=3870;ma=-30;i1=3300;i2=3299', 'x-keys': 'P2000/3300' };
  const f1 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  assert.equal(f1.status, 200);
  assert.equal(f1.headers.get('x-config'), `pu=0;pf=10;ss=0;bc=${BATT_CRIT};g=1`);
  assert.equal(f1.headers.get('x-note'), null, 'ohne Meldung kein X-Note');

  // Einstellungen im Spiel → X-Config beim nächsten Abruf
  const bad = await req(`/api/eink/devices/${st.json.id}`, { method: 'PATCH', headers: bearer(token), body: { opt: { fullEvery: 0 } } });
  assert.equal(bad.status, 400);
  const ok = await req(`/api/eink/devices/${st.json.id}`, { method: 'PATCH', headers: bearer(token), body: { opt: { partial: true, slide: true } } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const f2 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  assert.equal(f2.headers.get('x-config'), `pu=1;pf=10;ss=2;bc=${BATT_CRIT};g=1`);

  // Diagnose im Spiel: Bericht ohne SSID, Kennwerte, Tasten
  const state = await req('/api/eink', { headers: bearer(token) });
  const dev = state.json.devices[0];
  assert.equal(dev.opt.partial, true);
  assert.equal(dev.diag.reports.length, 1);
  assert.equal(dev.diag.kv.mv, 3870);
  assert.ok(dev.diag.keys.some((k) => k.k === 'P' && k.l1 === 2000));
  assert.ok(!JSON.stringify(state.json).includes('GeheimesNetz'), 'SSID nie im Klartext');

  // Meldung erledigen: noch keine offen → 404
  const none = await req('/api/device/note/done', { method: 'POST', headers: bearer(key), body: { id: 'x' } });
  assert.equal(none.status, 404);
  // Spielleitung bucht Geld nach → Meldung „Nachschuss gutgeschrieben“ (Posteingang und Gerät)
  assert.equal((await req('/api/action/claimAdmin', { method: 'POST', body: { code: SETUP }, headers: bearer(token) })).status, 200);
  const cash = await req('/api/admin/action', { method: 'POST', headers: bearer(token), body: { action: 'cash', id: reg.json.profile.id, value: 1000 } });
  assert.equal(cash.status, 200, JSON.stringify(cash.json));
  const f3 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  const note = f3.headers.get('x-note');
  assert.ok(note, 'X-Note: Meldung im Band');
  const before = (await req('/api/action/inbox', { method: 'POST', headers: bearer(token), body: {} })).json.inbox;
  const item = before.items.find((x) => x.kind === 'admin');
  assert.equal(item.read, false);
  const done = await req('/api/device/note/done', { method: 'POST', headers: bearer(key), body: { id: note } });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.deepEqual(done.json, { ok: true, id: note, inbox: true });
  const afterBox = (await req('/api/action/inbox', { method: 'POST', headers: bearer(token), body: {} })).json.inbox;
  assert.equal(afterBox.items.find((x) => x.id === item.id).read, true, 'im Posteingang gelesen');
  const f4 = await req('/api/device/frame?page=1&fmt=bw', { headers: h });
  assert.equal(f4.headers.get('x-note'), null, 'Band leer');
  assert.ok(!S.err.includes('TypeError'), S.err);
});
