// Team App: Web Push am Server – Abos speichern und entfernen (404/410), Grenze je Stunde, Ruhezeit, kein Push bei
// sichtbarem Tab, Weg „push“ aus → kein Versand, Deep-Links, Schlüssel im Datenverzeichnis, Datenexport und Löschung.
// Zugestellt wird an einen lokalen Prüf-Push-Dienst (test/fakepush.js), der das JWT prüft und die Nachricht entschlüsselt.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-push-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { WebPush, loadVapid, endpointOk, pushUrl, pushPayload, deviceLabel, pushPolicyLi, MAX_DEVICES, newRenewSecret } = await import('./webpush.js');
const { exportData, deleteAccount, policyHtml } = await import('./privacy.js');
const { b64u, unb64u, publicOf, newKeyPair } = await import('./webpushcrypto.js');
const { fakePushService } = await import('../test/fakepush.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const fp = await fakePushService();
after(() => fp.close());

async function setup({ visible = () => false, perHour = 12 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-push-g-'));
  const clock = { t: Date.UTC(2026, 5, 1, 10, 0) };          // Juni, 12:00 in Berlin
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  settings.game.pushEnabled = true;
  settings.game.pushPerHour = perHour;
  settings.game.pushSubject = '';
  const push = new WebPush({ game: g, cfg: () => settings.game, dataDir: dir, visible, now: () => clock.t, env: { PUSH_EXTRA_HOSTS: fp.host } });
  const send = push.send.bind(push);
  push.send = (...a) => { const r = send(...a); inflight.add(r); r.finally(() => inflight.delete(r)).catch(() => {}); return r; };
  g.webPush = push;
  const p = (await g.register({ name: `Pia${Math.random().toString(36).slice(2, 6)}`, password: 'geheim123' })).player;
  p.inbox = [];
  return { g, push, p, dir, clock };
}
/** auf alle laufenden Zustellungen warten – deterministisch statt fester 120 ms (unter Last kam die Zustellung zu spät) */
const inflight = new Set();
async function settle() {
  await new Promise((r) => setImmediate(r));
  while (inflight.size) await Promise.allSettled([...inflight]);
}

test('Abo speichern: Prüfung von Ziel und Schlüsseln, mehrere Geräte, höchstens MAX_DEVICES, gleiches Gerät ersetzt', async () => {
  const { push, p } = await setup();
  const d1 = fp.device(), d2 = fp.device();
  const id1 = push.subscribe(p, d1.subscription, { label: 'iPhone · Safari' });
  push.subscribe(p, d2.subscription);
  assert.equal(push.devices(p).length, 2);
  assert.equal(push.devices(p)[1].id, id1);
  assert.equal(push.devices(p)[1].label, 'iPhone · Safari');
  assert.equal(push.devices(p)[0].label, 'Gerät');
  assert.equal(JSON.stringify(push.devices(p)).includes('p256dh'), false, 'Geräteliste ohne Schlüssel');
  push.subscribe(p, d1.subscription, { label: 'iPhone neu' });
  assert.equal(push.devices(p).length, 2, 'gleiches Gerät ersetzt sich');
  for (let i = 0; i < MAX_DEVICES + 2; i++) push.subscribe(p, fp.device().subscription);
  assert.equal(push.devices(p).length, MAX_DEVICES);
  // ungültig
  const ok = fp.device().subscription;
  assert.throws(() => push.subscribe(p, { ...ok, endpoint: 'https://192.168.178.1/push/x' }), /Push-Dienst/);
  assert.throws(() => push.subscribe(p, { ...ok, endpoint: 'http://fcm.googleapis.com/fcm/send/x' }), /Push-Dienst/);
  assert.throws(() => push.subscribe(p, { ...ok, keys: { p256dh: b64u(Buffer.alloc(65, 4)), auth: ok.keys.auth } }), /Schlüssel/);
  assert.throws(() => push.subscribe(p, { ...ok, keys: { p256dh: ok.keys.p256dh, auth: 'kurz' } }), /Schlüssel/);
  assert.throws(() => push.subscribe(p, null), /Push-Dienst/);
});

test('Erlaubte Push-Dienste und Gerätebezeichnung', () => {
  for (const u of ['https://web.push.apple.com/abc', 'https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://wns2-db5p.notify.windows.com/w/?token=x'])
    assert.ok(endpointOk(u), u);
  for (const u of ['https://evil.example/apple.com', 'https://push.apple.com.evil.example/x', 'https://web.push.apple.com:8443/x', 'https://user:pw@fcm.googleapis.com/x', 'ftp://fcm.googleapis.com/x', 'http://127.0.0.1:9/x', 'kaputt'])
    assert.equal(endpointOk(u), false, u);
  assert.ok(endpointOk('http://127.0.0.1:9/x', ['127.0.0.1:9']), 'Prüf-Dienst nur ausdrücklich erlaubt');
  assert.equal(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1'), 'iPhone · Safari');
  assert.equal(deviceLabel('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'), 'Android · Chrome');
  assert.equal(deviceLabel(''), 'Gerät');
});

test('Gleiches Gerät, anderes Konto: Abo wandert zum neuen Konto', async () => {
  const { g, push, p } = await setup();
  const q = (await g.register({ name: 'Quentin', password: 'geheim123' })).player;
  const d = fp.device();
  push.subscribe(p, d.subscription);
  push.subscribe(q, d.subscription);
  assert.equal(push.devices(p).length, 0);
  assert.equal(push.devices(q).length, 1);
});

test('Zustellung: verschlüsselt, VAPID gültig, Inhalt kurz mit Deep-Link; 404 und 410 entfernen das Abo', async () => {
  const { g, push, p } = await setup();
  const ok = fp.device(), gone = fp.device(), missing = fp.device();
  fp.status.set(gone.id, 410);
  fp.status.set(missing.id, 404);
  for (const d of [ok, gone, missing]) push.subscribe(p, d.subscription);
  const before = fp.messages.length;
  g.notify(p.id, { kind: 'alert', title: 'Kursalarm NVLT', text: 'NVLT steigt über 150,00 €.', action: { symbol: 'NVLT' } });
  await settle();
  const got = fp.messages.slice(before);
  assert.equal(got.length, 1);
  const m = got[0];
  assert.equal(m.id, ok.id);
  assert.deepEqual({ t: m.json.t, b: m.json.b, u: m.json.u, tag: m.json.tag, n: m.json.n }, { t: 'Kursalarm NVLT', b: 'NVLT steigt über 150,00 €.', u: '/#firma/NVLT', tag: 'wibo-alert', n: 1 });
  assert.equal(m.claims.aud, `http://${fp.host}`);
  assert.equal(m.claims.sub, 'https://localhost', 'ohne Einstellung: neutraler Platzhalter, nie eine echte Adresse');
  assert.equal(m.k, push.publicKey);
  assert.equal(m.headers['content-encoding'], 'aes128gcm');
  assert.ok(Number(m.headers.ttl) > 0);
  assert.deepEqual(push.devices(p).map((d) => d.id), [push.devices(p).find((d) => d.lastOk)?.id], 'nur das erreichbare Gerät bleibt');
  assert.equal(push.stats.removed, 2);
  assert.equal(push.stats.sent, 1);
  assert.equal(push.stats.failed, 2);
  assert.equal(push.view().subs, 1);
});

test('Inhalt und Ziel: Bereiche je Meldungsart, keine Details bei Spielleitung/Aufsicht, gekürzt', () => {
  assert.equal(pushUrl({ kind: 'order' }), '/#depot');
  assert.equal(pushUrl({ kind: 'battle', action: { tab: 'battles' } }), '/#battles');
  assert.equal(pushUrl({ kind: 'politics' }), '/#parlament');
  assert.equal(pushUrl({ kind: 'corporate', action: { symbol: 'VOLT' } }), '/#firma/VOLT');
  assert.equal(pushUrl({ kind: 'corporate', action: { symbol: '<script>' } }), '/#post');
  assert.equal(pushUrl({ kind: 'welcome' }), '/#post');
  assert.equal(pushUrl({ kind: 'x', action: { tab: 'javascript:alert(1)' } }), '/#post');
  const pl = pushPayload({ kind: 'admin', title: 'Nachricht gemeldet', text: 'Anna hat eine Nachricht von Bernd gemeldet.' });
  assert.equal(pl.b, 'Details im Posteingang.');
  const long = pushPayload({ kind: 'paper', title: 'T'.repeat(200), text: 'x '.repeat(400) });
  assert.ok(long.t.length <= 80 && long.b.length <= 160);
  assert.ok(long.t.endsWith('…'));
});

test('Kein Push bei sichtbarem Tab (irgendein Gerät im Vordergrund) – der Hinweis kommt im Spiel', async () => {
  let vis = true;
  const { g, push, p } = await setup({ visible: (pid) => vis && pid === p.id });
  push.subscribe(p, fp.device().subscription);
  const before = fp.messages.length;
  g.notify(p.id, { kind: 'battle', title: 'Battle beendet', text: 'Gewonnen' });
  await settle();
  assert.equal(fp.messages.length, before);
  assert.equal(push.stats.skippedVisible, 1);
  assert.equal(p.inbox.length, 1, 'Posteingang bekommt die Meldung trotzdem');
  vis = false;                                   // Tab im Hintergrund bzw. App geschlossen
  g.notify(p.id, { kind: 'battle', title: 'Battle beendet', text: 'Gewonnen' });
  await settle();
  assert.equal(fp.messages.length, before + 1);
});

test('Weg „push“ in den Benachrichtigungs-Einstellungen abgeschaltet → kein Versand (Posteingang bleibt)', async () => {
  const { g, push, p } = await setup();
  push.subscribe(p, fp.device().subscription);
  g.updateProfile(p, { notifyPrefs: { c: { alert: { toast: true, inbox: true, push: false } } } });
  const before = fp.messages.length;
  g.notify(p.id, { kind: 'alert', title: 'Kursalarm', text: 'x', action: { symbol: 'NVLT' } });
  g.notify(p.id, { kind: 'paper', title: 'Neue Ausgabe', text: 'Vorgabe: Zeitung ohne Push' });
  await settle();
  assert.equal(fp.messages.length, before);
  assert.equal(p.inbox.length, 1, 'Kursalarm im Posteingang');
  // Push im Server ganz aus → auch nichts
  settings.game.pushEnabled = false;
  g.notify(p.id, { kind: 'battle', title: 'Battle', text: 'x' });
  await settle();
  assert.equal(fp.messages.length, before);
  assert.throws(() => push.subscribe(p, fp.device().subscription), /abgeschaltet/);
  settings.game.pushEnabled = true;
  // Test-Instanz pusht nie
  const t = new WebPush({ game: g, cfg: () => settings.game, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-push-t-')), env: { WIBOSIM_TEST: '1' } });
  assert.equal(t.enabled(), false);
});

test('Ruhezeit aus den Einstellungen: kein Push (Posteingang sammelt weiter); danach wieder', async () => {
  const { g, push, p, clock } = await setup();
  push.subscribe(p, fp.device().subscription);
  g.updateProfile(p, { notifyPrefs: { quiet: { on: true, from: '11:00', to: '13:00', tz: 'Europe/Berlin' } } });
  const before = fp.messages.length;
  g.notify(p.id, { kind: 'politics', title: 'Abstimmung', text: 'Gesetz angenommen' });   // 12:00 Berlin
  await settle();
  assert.equal(fp.messages.length, before);
  assert.equal(p.inbox.length, 1);
  clock.t += 90 * 60_000;                                                                   // 13:30
  g.notify(p.id, { kind: 'politics', title: 'Abstimmung', text: 'Gesetz angenommen' });
  await settle();
  assert.equal(fp.messages.length, before + 1);
});

test('Grenze je Stunde: weitere Meldungen nur im Posteingang, nach einer Stunde wieder Push', async () => {
  const { g, push, p, clock } = await setup({ perHour: 2 });
  push.subscribe(p, fp.device().subscription);
  const before = fp.messages.length;
  for (let i = 0; i < 4; i++) g.notify(p.id, { kind: 'clan', title: `Clan ${i}`, text: 'x' });
  await settle();
  assert.equal(fp.messages.length, before + 2);
  assert.equal(push.stats.skippedRate, 2);
  assert.equal(p.inbox.length, 4);
  clock.t += 3_600_001;
  g.notify(p.id, { kind: 'clan', title: 'Clan neu', text: 'x' });
  await settle();
  assert.equal(fp.messages.length, before + 3);
  settings.game.pushPerHour = 0;
  g.notify(p.id, { kind: 'clan', title: 'Clan aus', text: 'x' });
  await settle();
  assert.equal(fp.messages.length, before + 3, '0 = kein Push');
});

test('Test-Push: auch bei sichtbarem Tab, nur eigene Geräte, höchstens 5 in 10 Minuten; Abmelden eines Geräts', async () => {
  const { push, p } = await setup({ visible: () => true });
  assert.throws(() => push.test(p), /keinem Gerät/);
  const d = fp.device();
  const id = push.subscribe(p, d.subscription);
  const before = fp.messages.length;
  const r = await push.test(p, { id });
  assert.deepEqual(r, { sent: 1, failed: 0 });
  assert.equal(fp.messages.at(-1).json.t, 'WiBoSim: Test');
  for (let i = 0; i < 4; i++) await push.test(p);
  assert.throws(() => push.test(p), /warten/);
  assert.equal(fp.messages.length, before + 5);
  assert.equal(push.unsubscribe(p, { endpoint: d.endpoint }), 1);
  assert.equal(push.devices(p).length, 0);
});

test('Erneuertes Abo (pushsubscriptionchange): mit Geheimnis altes finden und ersetzen, neues Geheimnis', async () => {
  const { push, p } = await setup();
  const a = fp.device(), b = fp.device(), c = fp.device();
  const s1 = newRenewSecret();
  push.subscribe(p, a.subscription, { label: 'Pixel · Chrome', renew: s1 });
  assert.equal(JSON.stringify(p.pushSubs).includes(s1), false, 'Geheimnis nur als Hash gespeichert');
  const r = push.renew(a.endpoint, b.subscription, s1);
  assert.ok(r.renew && r.renew !== s1);
  assert.deepEqual(push.devices(p).map((d) => [d.id, d.label]), [[r.id, 'Pixel · Chrome']]);
  assert.throws(() => push.renew(b.endpoint, c.subscription, s1), /abgelehnt/, 'altes Geheimnis gilt nicht mehr');
  assert.equal(push.renew(b.endpoint, c.subscription, r.renew).id, push.devices(p)[0].id);
  assert.throws(() => push.renew('https://fcm.googleapis.com/fcm/send/unbekannt', b.subscription, r.renew), /abgelehnt/);
});

test('VAPID-Schlüssel: beim ersten Start im Datenverzeichnis erzeugt (nur Besitzer lesbar), danach gleich; Umgebung hat Vorrang', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-vapid-'));
  const a = loadVapid(dir, {});
  const st = fs.statSync(path.join(dir, 'vapid.json'));
  assert.equal(st.mode & 0o077, 0, 'nicht für andere lesbar');
  const b = loadVapid(dir, {});
  assert.equal(b64u(a.publicKey), b64u(b.publicKey));
  assert.equal(a.publicKey.length, 65);
  const k = newKeyPair();
  const e = loadVapid(dir, { VAPID_PRIVATE_KEY: b64u(k.privateKey), VAPID_PUBLIC_KEY: b64u(k.publicKey) });
  assert.equal(b64u(e.publicKey), b64u(publicOf(k.privateKey)));
  assert.equal(e.source, 'Umgebung');
  assert.throws(() => loadVapid(dir, { VAPID_PRIVATE_KEY: b64u(k.privateKey), VAPID_PUBLIC_KEY: b64u(newKeyPair().publicKey) }), /passt nicht/);
  // Kontakt: Einstellung → Umgebung → https-Adresse des Spiels → Platzhalter
  const g = { players: new Map(), markDirty() {} };
  const cfg = { pushSubject: '' };
  let base = 'http://192.168.178.21:8086';
  const w = new WebPush({ game: g, cfg: () => cfg, dataDir: dir, env: {}, baseUrl: () => base });
  assert.equal(w.subject(), 'https://localhost');
  base = 'https://wibosim.example/';
  assert.equal(w.subject(), 'https://wibosim.example');
  cfg.pushSubject = 'mailto:spielleitung@example.org';
  assert.equal(w.subject(), 'mailto:spielleitung@example.org');
  cfg.pushSubject = 'kein-kontakt';
  assert.equal(w.subject(), 'https://wibosim.example');
  assert.equal(String(unb64u(w.publicKey).length), '65');
});

test('Datenschutz: Abos im Datenexport, „Konto löschen“ entfernt sie (auch aus der Datenbank), Absatz im Hinweis', async () => {
  const { g, push, p } = await setup();
  const d = fp.device();
  push.subscribe(p, d.subscription, { label: 'iPad · Safari' });
  g.flush(true);
  const ex = exportData(g, p);
  assert.equal(ex.konto.pushSubs.length, 1);
  assert.equal(ex.konto.pushSubs[0].endpoint, d.endpoint);
  assert.equal(ex.konto.pushSubs[0].label, 'iPad · Safari');
  const inDb = () => g.store.db.prepare('SELECT COUNT(*) AS n FROM players WHERE data LIKE ?').get(`%${d.id}%`).n;
  assert.equal(inDb(), 1);
  deleteAccount(g, p, { by: null });
  assert.equal(g.players.has(p.id), false);
  assert.equal(inDb(), 0, 'Abo samt Konto aus der Datenbank verschwunden');
  assert.equal(push.view().subs, 0);
  const html = policyHtml({ game: settings.game, news: settings.news, smtp: settings.smtp, upkeep: settings.upkeep });
  assert.match(html, /Push-Benachrichtigungen/);
  assert.match(html, /verschlüsselt/);
  assert.equal(pushPolicyLi({ pushEnabled: false }), '');
});
