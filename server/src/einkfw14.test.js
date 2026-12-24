// Infomonitor ab Firmware 1.4.0: Unterseiten (Kopfzeilen X-Sub/X-Subs, Sammelabruf mit subs=1), Schnellwahl (X-Fav),
// Tageszeit-Profile (X-Home-Page, Sprung beim Fensterwechsel), Ereignis-Sprung (je Ereignis einmal), Update-Fenster (sofort,
// nachts, am Netzteil, nie während der Bedienung, Spielleitung erzwingt) und WLANs aus dem Spiel (verschlüsselt, höchstens
// 24 h, gelöscht nach Bestätigung, nie in Ansichten für andere, Diagnose oder Export). Ältere Firmware sieht nichts davon.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { createDecipheriv } from 'node:crypto';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
delete process.env.EINK_WIFI_SECRET;
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const dev = await import('./eink/devices.js');
const { Devices, configHeader, parseHave, parseNets, profWindow, profPage, favPage, wifiWireKey, PROF_DEFAULT, WIFI_TTL_MS } = dev;
const { addNote } = await import('./eink/notes.js');
const { subsOn, subCount, SUB_MAX } = await import('./eink/subpages.js');
const { setViewPrefs } = await import('./eink/livepages.js');
await import('./diagsections.js');
const { buildDiagnose } = await import('./diagnose.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); delete process.env.EINK_WIFI_SECRET; });

/** Spiel mit Uhr, ein Spieler mit gekoppeltem Gerät (Lese-Schlüssel abgeholt) */
async function setup({ fw = '1.4.0', server = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkfw14-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  const clk = { t: Date.now() };
  const firmware = { v: server, info() { return this.v ? { version: this.v } : null; } };
  const dv = g.eink = new Devices({ game: g, firmware, now: () => clk.t });
  const p = (await g.register({ name: 'Prüferin', password: 'geheim123' })).player;
  p.inbox = [];
  const a = dv.start({ model: 'X3', fw });
  dv.pair(p, a.code);
  const { key } = dv.poll(a.id, a.secret);
  const d = dv.verify(key).device;
  dv.report(d, { battery: '80', fw });
  dv.setPrefs(p, { night: 'aus' });   // unabhängig von der Uhrzeit des Testlaufs (sonst käme abends das Nachtbild)
  setViewPrefs(g, p, { skip: false });   // feste Seitenzahl: leere Seiten (Merkliste) nicht überspringen
  const sent = [];
  const orig = g.social.notify.bind(g.social);
  g.social.notify = (pid, n) => { sent.push({ pid, ...n }); return orig(pid, n); };
  return { g, dv, d, p, clk, key, firmware, sent };
}
const syms = (g, n) => [...g.stocks.values()].filter((s) => !s.delisted && s.kind !== 'bond' && !s.allDay).slice(0, n).map((s) => s.symbol);

test('Unterseiten: Vorgaben, Kopfzeilen nur ab 1.4.0, eigene Bilder je Eintrag, Sammelabruf mit subs=1', async () => {
  const { g, dv, d, p } = await setup();
  assert.deepEqual(subsOn(p), { kurse: true, merkliste: false, boersennews: true, benachrichtigungen: true, zeitung: true, steckbrief: true, depotdetail: true, freunde: true, begriff: true, chef: true }, 'Merkliste ab Werk aus');
  p.watch = syms(g, 6);
  dv.setPrefs(p, { pages: ['markt', 'kurse', 'merkliste', 'benachrichtigungen'] });
  const o = dv.frame(d, p, { page: 2, fmt: 'bw' });
  assert.equal(o.pageId, 'kurse');
  assert.ok(o.subs >= 1 && o.subs <= SUB_MAX, `Kurse mit Einträgen (${o.subs})`);
  assert.equal(o.sub, 0);
  const s1 = dv.frame(d, p, { page: 2, sub: 1, fmt: 'bw' });
  assert.equal(s1.sub, 1);
  assert.equal(s1.pageId, 'kurse');
  assert.notEqual(s1.etag, o.etag, 'eigenes Bild je Eintrag');
  assert.ok(s1.body?.length > 0);
  assert.equal(dv.frame(d, p, { page: 2, sub: 9, fmt: 'bw' }).sub, 0, 'zu hohe Unterseite: Übersicht');
  assert.equal(dv.frame(d, p, { page: 3, fmt: 'bw' }).subs, 0, 'Merkliste: Unterseiten aus');
  dv.setPrefs(p, { subs: { merkliste: true } });
  assert.ok(dv.frame(d, p, { page: 3, fmt: 'bw' }).subs >= 1, 'im Spiel eingeschaltet');
  assert.throws(() => dv.setPrefs(p, { subs: { markt: true } }), /unbekannte Seite/);
  // Benachrichtigungen: je Meldung eine Seite
  addNote(g, p, { cat: 'admin', title: 'Wartung heute Abend', text: 'Kurz nicht erreichbar.' });
  addNote(g, p, { cat: 'admin', title: 'Neue Saison', text: 'Viel Erfolg!' });
  const nb = dv.frame(d, p, { page: 4, fmt: 'bw' });
  assert.equal(nb.subs, 2);
  assert.ok(dv.frame(d, p, { page: 4, sub: 2, fmt: 'bw' }).body);
  // Sammelabruf: ohne subs wie bisher (5 Felder), mit subs auch die Unterseiten (höchstens SUB_BATCH_MAX)
  const plain = await dv.frames(d, p, { fmt: 'bw', skip: 1 });
  assert.ok(plain.parts.every((x) => x.sub === 0));
  const withSubs = await dv.frames(d, p, { fmt: 'bw', skip: 2, subs: true });
  const subParts = withSubs.parts.filter((x) => x.sub > 0);
  assert.ok(subParts.length >= 2 && subParts.length <= 8);
  assert.equal(subParts[0].page, 2, 'zuerst die Unterseiten der angezeigten Seite');
  assert.ok(withSubs.parts.find((x) => x.page === 4 && x.sub === 0).subs === 2, 'Zeile der Seite nennt die Zahl der Unterseiten');
  // unverändert: ETag der Kopie (P.k) → 304
  const have = parseHave(subParts.map((x) => `${x.page}.${x.sub}=${x.etag}`).join(','));
  assert.equal(have.size, subParts.length);
  const again = await dv.frames(d, p, { fmt: 'bw', skip: 2, subs: true, have });
  assert.ok(again.parts.filter((x) => x.sub > 0).every((x) => x.status === 304));
  // ältere Firmware: keine neuen Felder
  dv.report(d, { fw: '1.3.2' });
  const old = dv.frame(d, p, { page: 2, sub: 1, fmt: 'bw' });
  assert.equal(old.sub, undefined);
  assert.equal(old.subs, undefined);
  assert.equal(old.pageId, 'kurse', 'Firmware 1.3.2: immer die Übersicht');
  assert.doesNotMatch(configHeader(d), /pm=/);
});

test('Schnellwahl und Tageszeit-Profile: Lieblingsseite, Fenster, Sprung nur ohne Bedienung und nur beim Wechsel', async () => {
  const { dv, d, p, g, clk } = await setup();
  dv.setPrefs(p, { pages: ['markt', 'meldungen', 'merkliste', 'gross'] });
  assert.equal(dv.frame(d, p, { page: 1 }).fav, 4, 'Vorgabe: Großanzeige');
  dv.setPrefs(p, { fav: 'meldungen' });
  assert.equal(dv.frame(d, p, { page: 1 }).fav, 2);
  assert.equal(favPage('auto', ['markt', 'firma']), 'markt', 'ohne Großanzeige Seite 1');
  assert.throws(() => dv.setPrefs(p, { fav: 'gibtsnicht' }));
  // Fenster
  const tz = g.cfg.timezone;
  const mon = zonedTs(2026, 3, 2, 8, 0, tz), sat = zonedTs(2026, 3, 7, 11, 0, tz);
  assert.equal(profWindow({ phase: 'closed', nextPreOpen: zonedTs(2026, 3, 2, 8, 45, tz) }, mon, tz), 'morning');
  assert.equal(profWindow({ phase: 'continuous' }, zonedTs(2026, 3, 2, 11, 0, tz), tz), 'trading');
  assert.equal(profWindow({ phase: 'closed', nextPreOpen: zonedTs(2026, 3, 3, 8, 45, tz) }, zonedTs(2026, 3, 2, 19, 0, tz), tz), 'evening');
  assert.equal(profWindow({ phase: 'closed' }, sat, tz), 'weekend');
  assert.equal(profWindow({ phase: 'closed' }, zonedTs(2026, 3, 2, 23, 30, tz), tz), null, 'nachts kein Profil');
  assert.equal(profPage(PROF_DEFAULT, 'weekend', ['markt', 'wochenrueckblick', 'abendhandel']), 'wochenrueckblick');
  assert.equal(profPage(PROF_DEFAULT, 'weekend', ['markt', 'abendhandel']), 'abendhandel');
  assert.equal(profPage(PROF_DEFAULT, 'morning', ['markt']), null, 'Seite aus: kein Sprung');
  // Sprung: jedes Fenster → Merkliste (Seite 3), ganztägig
  dv.setPrefs(p, { prof: { on: true, morning: 'merkliste', trading: 'merkliste', evening: 'merkliste', weekend: 'merkliste', from: 0, to: 24 } });
  const f0 = dv.frame(d, p, { page: 1, wake: 'timer' });
  assert.equal(f0.homePage, 3, 'Seite für „zurück nach …“');
  assert.equal(f0.jump, '', 'erstes Mal: nur merken');
  d.profWin = 'gestern';
  dv.report(d, { fw: '1.4.0', diag: 'ui=30' });
  const busy = dv.frame(d, p, { page: 1, wake: 'timer' });
  assert.equal(busy.page, 1, 'jemand bedient das Gerät: kein Sprung');
  d.profWin = 'gestern';
  clk.t += 1000;
  dv.report(d, { fw: '1.4.0', diag: 'ui=900' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).page, 1, 'nur planmäßig');
  const j = dv.frame(d, p, { page: 1, wake: 'timer' });
  assert.equal(j.page, 3);
  assert.equal(j.jump, 'p');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '', 'nur einmal je Wechsel');
  // „Seite halten“: erst nach 30 Minuten ohne Tastendruck
  dv.setPrefs(p, { home: 'nie' });
  d.profWin = 'gestern';
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '');
  d.profWin = 'gestern';
  dv.report(d, { fw: '1.4.0', diag: 'ui=2000' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, 'p');
  // ältere Firmware: kein Sprung, keine Kopfzeilen
  dv.report(d, { fw: '1.3.2', diag: 'ui=2000' });
  d.profWin = 'gestern';
  const old = dv.frame(d, p, { page: 1, wake: 'timer' });
  assert.equal(old.page, 1);
  assert.equal(old.jump, undefined);
});

test('Ereignis-Sprung: Order nie (seit 0.150.2), Margin → Benachrichtigungen, Kursalarm → Kurse mit Eintrag, Battle → Battle live; je Ereignis einmal, abschaltbar', async () => {
  const { dv, d, p, g } = await setup();
  const s = syms(g, 3);
  p.watch = s;
  dv.setPrefs(p, { pages: ['meldungen', 'markt', 'kurse', 'benachrichtigungen'] });
  dv.report(d, { fw: '1.4.0', diag: 'ui=600' });
  assert.equal(addNote(g, p, { cat: 'orders', title: 'Kauf ausgeführt: 10 × X' }), null, 'Orders nie auf dem Gerät');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '', 'keine Order-Meldung, kein Sprung');
  addNote(g, p, { cat: 'margin', title: 'Margin Call' });
  const a = dv.frame(d, p, { page: 1, wake: 'timer' });
  assert.equal(a.pageId, 'benachrichtigungen');
  assert.equal(a.jump, 'e');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '', 'nur einmal');
  // Kursalarm mit Kürzel: Kurse, Unterseite des Werts
  addNote(g, p, { cat: 'alert', title: `Kursalarm ${s[1]}`, extra: { sym: s[1] } });
  const b = dv.frame(d, p, { page: 1, wake: 'timer' });
  assert.equal(b.pageId, 'kurse');
  assert.ok(b.sub >= 1, 'Eintrag des Werts');
  // Ziel aus: Benachrichtigungen
  dv.setPrefs(p, { pages: ['meldungen', 'benachrichtigungen'] });
  addNote(g, p, { cat: 'margin', title: 'Depot gesperrt' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).pageId, 'benachrichtigungen');
  // Battle-Start
  dv.setPrefs(p, { pages: ['meldungen', 'battle', 'benachrichtigungen'] });
  g.bat.active = (pid) => (pid === p.id ? { id: 'b1', status: 'running' } : null);
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).pageId, 'battle');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '');
  // abgeschaltet, und kurz nach einem Tastendruck nie
  dv.setPrefs(p, { ev: false });
  addNote(g, p, { cat: 'margin', title: 'Noch eine Warnung' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '');
  dv.setPrefs(p, { ev: true });
  dv.report(d, { fw: '1.4.0', diag: 'ui=20' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '');
});

test('Update-Fenster: sofort/nachts/Netzteil, nie während der Bedienung, Spielleitung erzwingt', async () => {
  const { dv, d, p, g, clk } = await setup({ server: '1.5.0' });
  const tz = g.cfg.timezone;
  dv.setPrefs(p, { night: 'aus' });
  clk.t = zonedTs(2026, 3, 4, 14, 0, tz);
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=900' });
  assert.equal(d.opt?.upd ?? 'nachts', 'nachts', 'Vorgabe: nachts');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, null, 'tagsüber nicht');
  assert.equal(dv.updateState(d).state, 'geplant');
  assert.match(dv.updateState(d).foot, /nachts/);
  clk.t = zonedTs(2026, 3, 5, 3, 0, tz);
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=900' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, '1.5.0', 'ohne Nachtruhe 1–5 Uhr');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).firmware, null, 'nie nach Tastendruck');
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=60' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, null, 'nie kurz nach einem Tastendruck');
  // Nachtruhe 22–7: drin offen
  dv.setPrefs(p, { night: '22-7' });
  clk.t = zonedTs(2026, 3, 5, 22, 30, tz);
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=900' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, '1.5.0');
  // nur am Netzteil
  clk.t = zonedTs(2026, 3, 5, 14, 0, tz);
  dv.setOpt(p, d.id, { upd: 'netzteil' });
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=900;ch=0' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, null);
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).updNow, false, 'ohne „Sofort“ kein X-Update-Now');
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=900;ch=1' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, '1.5.0');
  // „Sofort“: beim nächsten Abruf, auch direkt nach einem Tastendruck und auf Firmware vor 1.4.0
  dv.setOpt(p, d.id, { upd: 'sofort' });
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=5;ch=0' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).firmware, '1.5.0', 'sofort auch nach Tastendruck');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).updNow, true, 'ab 1.4.3: X-Update-Now – Gerät installiert trotz Tastendruck');
  dv.report(d, { fw: '1.3.2', battery: '80' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).firmware, '1.5.0', 'sofort auch auf 1.3.2 nach Tastendruck');
  dv.report(d, { fw: '1.4.0', battery: '80' });
  // Spielleitung erzwingt (kritisches Update): ohne Fenster, aber weiter nie während der Bedienung
  dv.setOpt(p, d.id, { upd: 'nachts' });
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=900;ch=0' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, null);
  // Rückfall: wacht das Gerät nachts nie auf, kommt das Update nach 48 h Wartezeit auch tagsüber (planmäßig, ohne Bedienung)
  clk.t = zonedTs(2026, 3, 6, 15, 0, tz);
  dv.report(d, { fw: '1.4.0', battery: '80', diag: 'ui=900;ch=0' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).firmware, null, 'Rückfall nie nach Tastendruck');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, '1.5.0', 'nach 48 h Wartezeit auch tagsüber');
  dv.setOpt(p, d.id, { upd: 'netzteil' });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, null, '„nur am Netzteil“ ohne Rückfall');
  dv.setOpt(p, d.id, { upd: 'nachts' });
  clk.t = zonedTs(2026, 3, 5, 14, 0, tz);
  delete d.updWait;
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, null);
  dv.forceOta(d.id, true);
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).firmware, '1.5.0');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).firmware, null);
  assert.equal(dv.view(d).otaForced, true);
  assert.throws(() => dv.setOpt(p, d.id, { upd: 'gleich' }), /Update-Fenster/);
  // Testmuster der Teilaktualisierung: Bitte → X-Config pt=1, Ergebnis aus X-Diag
  dv.partialTest(p, d.id);
  assert.match(configHeader(d, clk.t), /;pm=30;pt=1$/);
  dv.report(d, { fw: '1.4.0', diag: 'pt=1;pd=640;fd=3100;pq=7' });
  assert.doesNotMatch(configHeader(d, clk.t), /pt=1/);
  assert.deepEqual({ pd: d.ptRes.pd, fd: d.ptRes.fd }, { pd: 640, fd: 3100 });
});

test('WLANs aus dem Spiel: verschlüsselt, Abholung nur mit dem Geräteschlüssel, gelöscht nach Bestätigung bzw. 24 h, nie in Ansichten oder Export', async () => {
  const { dv, d, p, g, key, clk, sent } = await setup();
  const PASS = 'Sehr-Geheim-1234', SSID = 'Buero-Netz';
  dv.report(d, { fw: '1.4.0', nets: 'Zuhause,Gast%2CWLAN' });
  assert.deepEqual(d.nets, ['Zuhause', 'Gast,WLAN']);
  assert.deepEqual(parseNets('A%ZZ,B'), ['B'], 'kaputte Kodierung fällt weg');
  assert.ok(dv.wifiState(d).ok);
  assert.equal(dv.wifiState(d).how, 'geraet', 'Schlüssel aus der Kopplung');
  assert.throws(() => dv.setWifi(p, d.id, { op: 'add', ssid: SSID, pass: 'kurz' }), /8–63/);
  assert.throws(() => dv.setWifi(p, d.id, { op: 'add', ssid: '', pass: PASS }), /WLAN-Name/);
  const v = dv.setWifi(p, d.id, { op: 'add', ssid: SSID, pass: PASS, prio: 1 });
  assert.equal(v.ops[0].state, 'wartet');
  const stored = JSON.stringify(d);
  assert.ok(!stored.includes(PASS), 'Passwort nie im Klartext gespeichert');
  assert.equal(d.wifi.ops[0].enc.v, 'd');
  const row = dv.db.prepare('SELECT data FROM eink_devices WHERE id = ?').get(d.id).data;
  assert.ok(!row.includes(PASS), 'auch nicht in der Datenbank');
  assert.equal(dv.frame(d, p, { page: 1 }).wifi, 1, 'X-Wifi: ein Auftrag wartet');
  // Ansichten: nirgends das Passwort; SSIDs nur in der eigenen Ansicht
  const views = { view: dv.view(d), admin: dv.adminList(), diag: dv.diag(), diagDevices: dv.diagDevices(), diagView: dv.diagView(d) };
  for (const [k, x] of Object.entries(views)) {
    const t = JSON.stringify(x);
    assert.ok(!t.includes(PASS), `${k}: kein Passwort`);
    assert.ok(!t.includes(SSID) && !t.includes('Zuhause'), `${k}: keine SSID`);
  }
  const own = JSON.stringify(dv.state(p));
  assert.ok(!own.includes(PASS) && !own.includes('"enc"'), 'eigene Ansicht ohne Passwort');
  assert.ok(own.includes(SSID) && own.includes('Zuhause'), 'eigene Ansicht mit SSIDs');
  const { data } = buildDiagnose({ g, ctx: { store: g.store }, settings });
  const exp = JSON.stringify(data);
  assert.ok(!exp.includes(PASS) && !exp.includes(SSID) && !exp.includes('Zuhause'), 'Diagnose-Export ohne WLAN-Daten');
  assert.ok(data.ausgenommen['table:eink_devices.wifi'], 'ausdrücklich ausgenommen');
  // fremder Schlüssel: nicht lesbar
  const bad = dv.wifiFetch(structuredClone(d), 'wbd_' + 'x'.repeat(40));
  assert.equal(bad.ops.length, 0);
  // Abholung: Übertragung mit dem Übertragungsschlüssel des Geräts
  const got = dv.wifiFetch(d, key);
  assert.equal(got.ops.length, 1);
  const o = got.ops[0];
  assert.equal(o.ssid, SSID);
  assert.ok(!JSON.stringify(got).includes(PASS), 'auch die Antwort trägt das Passwort nur verschlüsselt');
  const dec = createDecipheriv('aes-256-gcm', wifiWireKey(key), Buffer.from(o.iv, 'base64url'));
  dec.setAAD(Buffer.from(o.id));
  dec.setAuthTag(Buffer.from(o.tag, 'base64url'));
  assert.equal(Buffer.concat([dec.update(Buffer.from(o.ct, 'base64url')), dec.final()]).toString(), PASS);
  // Bestätigung: Passwort gelöscht, Ergebnis beim nächsten Aufwachen
  dv.wifiAck(d, { got: [o.id] });
  assert.equal(d.wifi.ops[0].enc, undefined);
  assert.equal(d.wifi.ops[0].state, 'abgeholt');
  assert.equal(dv.frame(d, p, { page: 1 }).wifi, 0);
  dv.wifiAck(d, { res: [{ id: o.id, ok: false, why: 'Passwort falsch' }] });
  assert.equal(d.wifi.ops[0].state, 'fehler');
  assert.ok(sent.some((x) => x.kind === 'einkfw' && /nicht übernommen/.test(x.title)), 'Spieler erfährt es');
  // Ablauf nach 24 h ohne Abholung
  dv.setWifi(p, d.id, { op: 'add', ssid: 'Ferien', pass: PASS });
  clk.t += WIFI_TTL_MS + 1000;
  dv.report(d, { fw: '1.4.0' });
  const exp2 = d.wifi.ops.find((x) => x.ssid === 'Ferien');
  assert.equal(exp2.state, 'abgelaufen');
  assert.equal(exp2.enc, undefined);
  assert.ok(!JSON.stringify(d).includes('"enc"'));
  // Entfernen und Priorität ohne Passwort; Abbrechen
  dv.setWifi(p, d.id, { op: 'del', ssid: 'Zuhause' });
  const pr = dv.setWifi(p, d.id, { op: 'prio', ssid: 'Gast,WLAN', prio: 1 });
  assert.ok(pr.ops.some((x) => x.op === 'prio'));
  dv.setWifi(p, d.id, { op: 'cancel', id: pr.ops[0].id });
  assert.equal(dv.wifiPending(d), 1);
  // Entfernen abgelehnt (letztes WLAN): Empfang und Ergebnis in derselben Rückmeldung – das Ergebnis zählt
  const del = d.wifi.ops.find((x) => x.op === 'del' && x.state === 'wartet');
  dv.wifiAck(d, { got: [del.id], res: [{ id: del.id, ok: false, why: 'letztes WLAN bleibt gespeichert' }] });
  assert.equal(del.state, 'fehler');
  assert.equal(del.why, 'letztes WLAN bleibt gespeichert');
  // neu gekoppelt: alte Aufträge verworfen
  dv.setWifi(p, d.id, { op: 'add', ssid: 'Neu', pass: PASS });
  dv.report(d, { fw: '1.3.2' });
  assert.match(dv.wifiState(d).why, /1\.4\.0/, 'ältere Firmware: Funktion aus, mit Hinweis');
  assert.throws(() => dv.setWifi(p, d.id, { op: 'add', ssid: 'X', pass: PASS }), /1\.4\.0/);
});

test('WLANs: ohne Geräteschlüssel nur mit Server-Geheimnis, sonst sauber aus', async () => {
  const { dv, d, p, key } = await setup();
  d.wpub = null;
  const save = dv.verify.bind(dv);
  dv.verify = () => ({ device: d, player: p });   // kein neuer Schlüssel in diesem Test
  assert.equal(dv.wifiState(d).ok, false);
  assert.match(dv.wifiState(d).why, /EINK_WIFI_SECRET/);
  process.env.EINK_WIFI_SECRET = 'ein-langes-server-geheimnis-fuer-tests';
  assert.equal(dv.wifiState(d).how, 'server');
  dv.setWifi(p, d.id, { op: 'add', ssid: 'Labor', pass: 'Labor-Pass-99' });
  assert.equal(d.wifi.ops[0].enc.v, 's');
  assert.ok(!JSON.stringify(d).includes('Labor-Pass-99'));
  assert.equal(dv.wifiFetch(d, key).ops.length, 1);
  delete process.env.EINK_WIFI_SECRET;
  dv.verify = save;
  assert.equal(subCount(p, null), 0);
});
