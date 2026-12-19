// Team App: Sicherheit von Web Push – Erneuerung eines Abos ohne Anmeldung nur mit Erneuerungs-Geheimnis und beim
// selben Push-Dienst (Ratenbegrenzung der Route), keine Weiterleitungen beim Zustellen, Abos bei Passwortwechsel
// behalten, bei Sperre und Konto löschen entfernt, DM-Vorschau standardmäßig nur der Absender.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pushsec-'));
const express = (await import('express')).default;
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { WebPush, serviceOf, newRenewSecret } = await import('./webpush.js');
const { mountPush } = await import('./routes/push.js');
const { createRateLimits, wrap } = await import('./server/security.js');
const { deleteAccount } = await import('./privacy.js');
const { defaultPrefs } = await import('../public/js/notifycore.js');
const { fakePushService } = await import('../test/fakepush.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, pushEnabled: true, pushPerHour: 12, pushSubject: '' });
settings.news.enabled = false;

const fp = await fakePushService(), fp2 = await fakePushService();   // zwei „Push-Dienste“
const SRC = path.dirname(new URL(import.meta.url).pathname);

// kleiner Server mit den echten Routen und der echten Ratenbegrenzung
const players = new Map();
const mk = (id, name) => { const p = { id, name, inbox: [] }; players.set(id, p); return p; };
const bernd = mk('p2', 'Bernd');
const game = { players, markDirty() {}, social: { unread: () => 0 } };
const app = express();
app.use(express.json());
const auth = (req, res, next) => { const p = players.get(req.get('authorization')?.slice(7)); if (!p) return res.status(401).json({ error: 'Nicht angemeldet' }); req.player = p; next(); };
const rateLimit = createRateLimits(() => ({ unref() {} }));
const prevExtra = process.env.PUSH_EXTRA_HOSTS;
process.env.PUSH_EXTRA_HOSTS = `${fp.host},${fp2.host}`;
const push = mountPush({ app, auth, admin: auth, wrap, game, settings, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pushsec-d-')),
  limit: (q, s, n) => n(), renewLimit: rateLimit(10, 600_000, 'Zu viele Versuche'), visible: () => false });
process.env.PUSH_EXTRA_HOSTS = prevExtra ?? '';
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); fp.close(); fp2.close(); });
const call = (p, { body, who } = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.id}` } : {}) }, body: JSON.stringify(body ?? {}) });

test('Erneuern ohne Anmeldung: ohne, mit falschem und mit richtigem Geheimnis; danach gilt nur das neue', async () => {
  const a = fp.device(), b = fp.device(), c = fp.device();
  const s = await (await call('/api/push/subscribe', { who: bernd, body: { subscription: a.subscription, label: 'Pixel' } })).json();
  assert.ok(typeof s.renew === 'string' && s.renew.length >= 30, 'Geheimnis einmal beim Einschalten');
  assert.equal(JSON.stringify(bernd.pushSubs).includes(s.renew), false, 'am Server nur der Hash');
  assert.ok(Array.isArray(s.devices) && s.devices.every((d) => !Object.hasOwn(d, 'rh') && !JSON.stringify(d).includes(bernd.pushSubs[0].rh)), 'Geräteliste ohne Hash');
  const no = await call('/api/push/renew', { body: { oldEndpoint: a.endpoint, subscription: b.subscription } });
  assert.equal(no.status, 400);
  assert.match((await no.json()).error, /abgelehnt/);
  const wrong = await call('/api/push/renew', { body: { oldEndpoint: a.endpoint, subscription: b.subscription, secret: newRenewSecret() } });
  assert.equal(wrong.status, 400);
  assert.deepEqual(push.devices(bernd).map((d) => d.label), ['Pixel'], 'Abo unverändert');
  assert.equal(bernd.pushSubs[0].endpoint, a.endpoint);
  const ok = await call('/api/push/renew', { body: { oldEndpoint: a.endpoint, subscription: b.subscription, secret: s.renew } });
  const oj = await ok.json();
  assert.equal(ok.status, 200, JSON.stringify(oj));
  assert.ok(oj.renew && oj.renew !== s.renew);
  assert.deepEqual(bernd.pushSubs.map((x) => [x.endpoint, x.label]), [[b.endpoint, 'Pixel']]);
  const again = await call('/api/push/renew', { body: { oldEndpoint: b.endpoint, subscription: c.subscription, secret: s.renew } });
  assert.equal(again.status, 400, 'altes Geheimnis verbraucht');
  push.unsubscribe(bernd, { endpoint: b.endpoint });
});

test('Erneuern: Wechsel zu einem anderen Push-Dienst oder auf ein Ziel außerhalb der Allowlist wird abgelehnt; Abo ohne Geheimnis auch', async () => {
  const a = fp.device(), other = fp2.device();
  assert.equal(serviceOf(a.endpoint, [fp.host, fp2.host]), fp.host);
  assert.equal(serviceOf('https://wns2-db5p.notify.windows.com/w/?token=x'), 'notify.windows.com');
  assert.equal(serviceOf('https://evil.example/push'), null);
  const s = await (await call('/api/push/subscribe', { who: bernd, body: { subscription: a.subscription } })).json();
  const svc = await call('/api/push/renew', { body: { oldEndpoint: a.endpoint, subscription: other.subscription, secret: s.renew } });
  assert.equal(svc.status, 400, 'anderer Dienst');
  const evil = await call('/api/push/renew', { body: { oldEndpoint: a.endpoint, subscription: { ...a.subscription, endpoint: 'https://evil.example/push/x' }, secret: s.renew } });
  assert.equal(evil.status, 400, 'nicht auf der Allowlist');
  assert.equal(bernd.pushSubs[0].endpoint, a.endpoint, 'Abo bleibt');
  // Abo aus älterer Version (ohne Geheimnis): Erneuern ohne Anmeldung geht nicht, die App meldet es neu
  const old = fp.device();
  push.subscribe(bernd, old.subscription);
  const legacy = await call('/api/push/renew', { body: { oldEndpoint: old.endpoint, subscription: fp.device().subscription, secret: newRenewSecret() } });
  assert.equal(legacy.status, 400);
  // kaputte Schlüssel im neuen Abo: altes Abo bleibt erhalten
  const s2 = await (await call('/api/push/subscribe', { who: bernd, body: { subscription: old.subscription } })).json();
  const broken = await call('/api/push/renew', { body: { oldEndpoint: old.endpoint, subscription: { ...fp.device().subscription, keys: { p256dh: 'AAAA', auth: 'BBBB' } }, secret: s2.renew } });
  assert.equal(broken.status, 400);
  assert.ok(bernd.pushSubs.some((x) => x.endpoint === old.endpoint), 'altes Abo bei Fehler behalten');
  bernd.pushSubs = [];
});

test('Erneuern: Ratenbegrenzung der Route (10 je 10 Minuten und Anschluss)', async () => {
  // die Tests oben haben schon Anfragen gestellt; bis zur Grenze auffüllen
  let last = 0, n = 0;
  for (let i = 0; i < 12; i++) { last = (await call('/api/push/renew', { body: {} })).status; if (last === 429) break; n++; }
  assert.equal(last, 429);
  assert.ok(n <= 10);
  const src = fs.readFileSync(path.join(SRC, 'routes', 'push.js'), 'utf8');
  assert.match(src, /renewLimit: ctx\.rateLimit\(10, 600_000/);
  assert.match(src, /app\.post\('\/api\/push\/renew', renewLimit,/);
});

test('Zustellen folgt keiner Weiterleitung (redirect: error)', async () => {
  const dev = fp.device();
  let hits = 0;
  const redir = http.createServer((req, res) => { hits++; req.resume(); res.writeHead(307, { location: dev.endpoint }).end(); });
  await new Promise((r) => redir.listen(0, '127.0.0.1', r));
  const host = `127.0.0.1:${redir.address().port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pushsec-r-'));
  const p = { id: 'r1', name: 'Rita', inbox: [] };
  const wp = new WebPush({ game: { players: new Map([[p.id, p]]), markDirty() {} }, cfg: () => settings.game, dataDir: dir, env: { PUSH_EXTRA_HOSTS: host } });
  wp.subscribe(p, { endpoint: `http://${host}/push/x`, keys: dev.subscription.keys });
  const before = fp.messages.length;
  const r = await wp.test(p);
  redir.close();
  assert.deepEqual(r, { sent: 0, failed: 1 });
  assert.equal(hits, 1);
  assert.equal(fp.messages.length, before, 'Ziel der Weiterleitung nie erreicht');
  assert.equal(wp.stats.lastError.status, 0);
  assert.match(fs.readFileSync(path.join(SRC, 'webpush.js'), 'utf8'), /redirect: 'error'/);
});

test('Konto: Passwortwechsel behält die Abos, Sperre und Konto löschen entfernen sie; gesperrt → kein Push', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pushsec-g-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now() });
  const wp = new WebPush({ game: g, cfg: () => settings.game, dataDir: dir, env: { PUSH_EXTRA_HOSTS: fp.host } });
  g.webPush = wp;
  const adm = (await g.register({ name: 'Chefin', password: 'geheim123' })).player;
  adm.isAdmin = true;
  const p = (await g.register({ name: 'Paul', password: 'geheim123' })).player;
  p.inbox = [];
  wp.subscribe(p, fp.device().subscription, { renew: newRenewSecret() });
  wp.subscribe(p, fp.device().subscription);
  await g.updateProfile(p, { password: 'neuesPasswort1', oldPassword: 'geheim123' });
  assert.equal(wp.devices(p).length, 2, 'Passwortwechsel (meldet andere Sitzungen ab): Abos bleiben');
  g.sessions.revokeAll(p.id);
  assert.equal(wp.devices(p).length, 2, 'alle Geräte abmelden: Abos bleiben');
  p.banned = true;
  assert.equal(wp.notice(p, { kind: 'alert', title: 'x' }), false, 'gesperrt: kein Push');
  assert.equal(wp.margin(p, 0.9), false);
  p.banned = false;
  g.adminAction(adm, 'ban', { id: p.id });
  assert.equal(p.banned, true);
  assert.equal(wp.devices(p).length, 0, 'Sperre entfernt die Abos');
  // Konto löschen
  const q = (await g.register({ name: 'Quentin', password: 'geheim123' })).player;
  wp.subscribe(q, fp.device().subscription);
  await deleteAccount(g, q);
  assert.equal(g.players.has(q.id), false);
  assert.equal(wp.view().subs, 0);
  const src = fs.readFileSync(path.join(SRC, 'game', 'admin.js'), 'utf8');
  assert.match(src, /if \(p\.pushSubs\?\.length\) p\.pushSubs = \[\];.*Team App/);
});

test('DM-Vorschau: Vorgabe „Nur den Absender“', () => {
  assert.equal(defaultPrefs().scope.dm, 'sender');
});
