// Team App: Service Worker wird mit den richtigen Kopfzeilen ausgeliefert (vor staticZip), Manifest gültig, Meta-Tags
// für iOS, Routen /api/push/*, Verhalten des Service Workers (Push → Benachrichtigung, Klick → App/Deep-Link, keine
// App-Dateien im Zwischenspeicher) und die Geräteerkennung im Client (pwacore.js).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { pwaStatic } from './webpush.js';
import { mountPush } from './routes/push.js';
import { staticZip } from './staticzip.js';
import { fakePushService } from '../test/fakepush.js';
import { iosInfo, iosPushOk, deviceState, navTarget, keyBytes, iosBrowser } from '../public/js/pwacore.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const read = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8');

// ---------------------------------------------------------------- kleiner Server wie in index.js
const fp = await fakePushService();
const players = new Map();
const mk = (id, name, extra = {}) => { const p = { id, name, inbox: [], ...extra }; players.set(id, p); return p; };
const anna = mk('p1', 'Anna', { isAdmin: true });
const bernd = mk('p2', 'Bernd');
const game = { players, markDirty() {}, social: { unread: (p) => p.inbox.length } };
const settings = { game: { pushEnabled: true, pushPerHour: 12, pushSubject: '' }, smtp: { baseUrl: 'https://wibosim.example' } };
const app = express();
app.use(express.json());
app.use(pwaStatic(PUBLIC));
app.use(staticZip(PUBLIC));
app.use(express.static(PUBLIC));
const auth = (req, res, next) => { const p = players.get(req.get('authorization')?.slice(7)); if (!p) return res.status(401).json({ error: 'Nicht angemeldet' }); req.player = p; next(); };
const admin = (req, res, next) => auth(req, res, () => (req.player.isAdmin ? next() : res.status(403).json({ error: 'Nur für Admins' })));
const wrap = (fn) => async (req, res) => { try { res.json((await fn(req)) ?? { ok: true }); } catch (e) { res.status(400).json({ error: e.message }); } };
const prevExtra = process.env.PUSH_EXTRA_HOSTS;
process.env.PUSH_EXTRA_HOSTS = fp.host;
const push = mountPush({ app, auth, admin, wrap, game, settings, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pwa-')), limit: (q, s, n) => n(), visible: () => false });
process.env.PUSH_EXTRA_HOSTS = prevExtra ?? '';
const server = app.listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => { server.close(); fp.close(); });
const call = (p, { method = 'GET', body, who, headers = {} } = {}) => fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(who ? { authorization: `Bearer ${who.id}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });

test('Service Worker: eigene Route mit Service-Worker-Allowed und no-cache – auch mit Brotli-Anfrage (vor staticZip), ETag/304', async () => {
  const r = await call('/sw.js', { headers: { 'accept-encoding': 'br, gzip' } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('service-worker-allowed'), '/');
  assert.equal(r.headers.get('cache-control'), 'no-cache');
  assert.match(r.headers.get('content-type'), /^text\/javascript/);
  assert.equal(r.headers.get('content-encoding'), null, 'nicht über staticZip');
  const body = await r.text();
  assert.equal(body, read('sw.js'));
  const r2 = await call('/sw.js', { headers: { 'if-none-match': r.headers.get('etag') } });
  assert.equal(r2.status, 304);
  const h = await call('/sw.js', { method: 'HEAD' });
  assert.equal(h.headers.get('service-worker-allowed'), '/');
  const m = await call('/manifest.json', { headers: { 'accept-encoding': 'br' } });
  assert.match(m.headers.get('content-type'), /^application\/manifest\+json/);
  assert.equal(m.headers.get('cache-control'), 'no-cache');
  const o = await call('/offline.html');
  assert.equal(o.status, 200);
  assert.match(await o.text(), /Keine Verbindung/);
});

test('Manifest gültig: id, scope, start_url mit Kennung, standalone, Symbole vorhanden, Kurzbefehle im Bereich', () => {
  const m = JSON.parse(read('manifest.json'));
  for (const k of ['id', 'name', 'short_name', 'start_url', 'scope', 'display', 'background_color', 'theme_color', 'icons', 'lang']) assert.ok(m[k], k);
  assert.equal(m.scope, '/');
  assert.equal(m.display, 'standalone');
  assert.match(m.start_url, /^\/\?quelle=app/);
  assert.ok(m.short_name.length <= 12, 'kurzer Name passt unter das Symbol');
  const sizes = new Set(m.icons.map((i) => i.sizes));
  assert.ok(sizes.has('192x192') && sizes.has('512x512'));
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(PUBLIC, i.src)), i.src);
  const names = m.shortcuts.map((s) => s.name);
  for (const n of ['Handel', 'Depot', 'Posteingang']) assert.ok(names.includes(n), n);
  for (const s of m.shortcuts) {
    assert.ok(new URL(s.url, 'https://x.example').pathname.startsWith(m.scope), s.url);
    assert.ok(navTarget(s.url, 'https://x.example'), `Kurzbefehl führt in einen Bereich: ${s.url}`);
    for (const i of s.icons ?? []) assert.ok(fs.existsSync(path.join(PUBLIC, i.src)));
  }
  assert.ok(fs.existsSync(path.join(PUBLIC, 'apple-touch-icon.png')));
});

test('index.html: Meta-Tags für iOS/Android, viewport-fit=cover, Manifest, pwa.js und pwa.css eingebunden', () => {
  const h = read('index.html');
  assert.match(h, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(h, /<meta name="mobile-web-app-capable" content="yes">/);
  assert.match(h, /<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">/);
  assert.match(h, /<meta name="apple-mobile-web-app-title" content="WiBoSim">/);
  assert.match(h, /viewport-fit=cover/);
  assert.match(h, /<link rel="manifest" href="manifest.json">/);
  assert.match(h, /<script type="module" src="js\/pwa.js"><\/script>/);
  assert.match(h, /<link rel="stylesheet" href="pwa.css">/);
  // Kopf und untere Leiste berücksichtigen die Safe-Area (Notch, Home-Leiste)
  const css = read('style.css');
  assert.match(css, /header\.top \{[^}]*var\(--safe-t\)/);
  assert.match(css, /\.bnav \{[^}]*var\(--safe-b\)/);
});

test('Routen: Schlüssel, Abo, Liste, Test-Push an den Prüf-Dienst, Abmelden; ohne Anmeldung 401; Admin-Karte', async () => {
  const k = await (await call('/api/push/key')).json();
  assert.equal(k.enabled, true);
  assert.equal(keyBytes(k.key).length, 65);
  assert.equal((await call('/api/push/subscribe', { method: 'POST', body: {} })).status, 401);
  const dev = fp.device();
  const s = await call('/api/push/subscribe', { method: 'POST', who: bernd, body: { subscription: dev.subscription }, headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36', origin: 'https://wibosim.example' } });
  const sj = await s.json();
  assert.equal(s.status, 200, JSON.stringify(sj));
  assert.equal(sj.devices[0].label, 'Android · Chrome');
  assert.equal(sj.devices[0].id, sj.id);
  const bad = await call('/api/push/subscribe', { method: 'POST', who: bernd, body: { subscription: { ...dev.subscription, endpoint: 'https://10.0.0.1/x' } } });
  assert.equal(bad.status, 400);
  const before = fp.messages.length;
  const t = await (await call('/api/push/test', { method: 'POST', who: bernd, body: {} })).json();
  assert.equal(t.sent, 1);
  assert.equal(fp.messages.length, before + 1);
  assert.equal(fp.messages.at(-1).claims.sub, 'https://wibosim.example');
  const ad = await call('/api/admin/push', { who: bernd });
  assert.equal(ad.status, 403);
  const v = await (await call('/api/admin/push', { who: anna })).json();
  assert.equal(v.subs, 1);
  assert.equal(v.sent, 1);
  const at = await call('/api/admin/push/test', { method: 'POST', who: anna });
  assert.equal(at.status, 400, 'Admin ohne eigenes Gerät');
  const u = await (await call('/api/push/unsubscribe', { method: 'POST', who: bernd, body: { endpoint: dev.endpoint } })).json();
  assert.deepEqual(u.devices, []);
  assert.equal(push.view().subs, 0);
});

// ---------------------------------------------------------------- Service Worker im Sandkasten
function loadSw({ clients = [] } = {}) {
  const L = {};
  const shown = [], opened = [], posted = [], badges = [], cached = [], deleted = [];
  const self = {
    location: { origin: 'https://wibosim.example' },
    addEventListener: (t, fn) => { L[t] = fn; },
    skipWaiting: async () => { L.skipped = true; },
    registration: { showNotification: async (title, opt) => { shown.push({ title, opt }); } },
    navigator: { setAppBadge: async (n) => badges.push(n), clearAppBadge: async () => badges.push(0) },
    clients: {
      claim: async () => { L.claimed = true; },
      matchAll: async () => clients.map((c) => ({ ...c, postMessage: (m) => posted.push({ url: c.url, m }), focus: async () => { c.focused = true; } })),
      openWindow: async (u) => { opened.push(u); },
    },
  };
  const caches = {
    open: async (n) => ({ addAll: async (list) => cached.push(n, ...list) }),
    keys: async () => ['wibo-offline-0', 'wibo-offline-1'],
    delete: async (k) => { deleted.push(k); },
    match: async (u) => ({ offline: u }),
  };
  vm.runInNewContext(read('sw.js'), { self, caches, URL, Response: class { constructor(b, o) { this.b = b; this.o = o; } }, fetch: async () => { throw new Error('offline'); }, console });
  const fire = async (type, ev = {}) => { const jobs = []; L[type]({ ...ev, waitUntil: (p) => jobs.push(p), respondWith: (p) => jobs.push(p.then((r) => { ev.response = r; })) }); await Promise.all(jobs); return ev; };
  return { L, fire, shown, opened, posted, badges, cached, deleted };
}

test('Service Worker: Installieren cacht nur Offline-Seite und Symbole, Aktivieren räumt alte Caches und übernimmt sofort', async () => {
  const sw = loadSw();
  await sw.fire('install');
  assert.ok(sw.L.skipped, 'skipWaiting');
  assert.deepEqual(sw.cached.slice(1).sort(), ['/favicon.svg', '/icon-192.png', '/offline.html']);
  assert.equal(sw.cached.some((u) => /\.(js|css)$/.test(u) || u === '/'), false, 'keine App-Dateien');
  await sw.fire('activate');
  assert.ok(sw.L.claimed, 'clients.claim');
  assert.deepEqual(sw.deleted, ['wibo-offline-0']);
  // fetch: nur Navigation wird angefasst (offline → Offline-Seite), alles andere geht vorbei
  const js = await sw.fire('fetch', { request: { mode: 'cors', method: 'GET', url: 'https://wibosim.example/app.js' } });
  assert.equal(js.response, undefined);
  const navi = await sw.fire('fetch', { request: { mode: 'navigate', method: 'GET', url: 'https://wibosim.example/' } });
  assert.deepEqual(navi.response, { offline: '/offline.html' });
});

test('Service Worker: Push zeigt Benachrichtigung mit Deep-Link und setzt die Zahl am Symbol; fremde Adressen werden zur Startseite', async () => {
  const sw = loadSw();
  await sw.fire('push', { data: { json: () => ({ t: 'Kursalarm NVLT', b: 'über 150 €', u: '/#firma/NVLT', tag: 'wibo-alert', n: 3, ts: 1 }) } });
  assert.equal(sw.shown[0].title, 'Kursalarm NVLT');
  assert.equal(sw.shown[0].opt.body, 'über 150 €');
  assert.equal(sw.shown[0].opt.tag, 'wibo-alert');
  assert.equal(sw.shown[0].opt.data.url, 'https://wibosim.example/#firma/NVLT');
  assert.deepEqual(sw.badges, [3]);
  await sw.fire('push', { data: { json: () => ({ t: 'X', u: 'https://boese.example/', n: 0 }) } });
  assert.equal(sw.shown[1].opt.data.url, 'https://wibosim.example/');
  assert.deepEqual(sw.badges, [3, 0]);
  await sw.fire('push', { data: { json: () => { throw new Error('kein JSON'); }, text: () => 'Hallo' } });
  assert.equal(sw.shown[2].title, 'WiBoSim');
});

test('Service Worker: Klick fokussiert die offene App und schickt den Deep-Link, sonst neues Fenster', async () => {
  const win = { url: 'https://wibosim.example/#markt' };
  const sw = loadSw({ clients: [{ url: 'https://wibosim.example/admin' }, win] });
  const note = { data: { url: 'https://wibosim.example/#depot' }, close() { this.closed = true; } };
  await sw.fire('notificationclick', { notification: note });
  assert.ok(note.closed);
  assert.deepEqual(JSON.parse(JSON.stringify(sw.posted)), [{ url: win.url, m: { type: 'wibo-nav', url: 'https://wibosim.example/#depot' } }]);
  assert.deepEqual(sw.opened, []);
  const sw2 = loadSw({ clients: [{ url: 'https://wibosim.example/admin' }] });
  await sw2.fire('notificationclick', { notification: { data: { url: 'https://wibosim.example/#post' }, close() {} } });
  assert.deepEqual(sw2.opened, ['https://wibosim.example/#post']);
});

test('Client-Erkennung: iOS-Version, iPadOS, Push erst ab 16.4, Zustand des Abschnitts, Deep-Links', () => {
  const ip = (v) => `Mozilla/5.0 (iPhone; CPU iPhone OS ${v} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1`;
  assert.deepEqual(iosInfo(ip('17_4_1')), { major: 17, minor: 4, ipad: false });
  assert.equal(iosPushOk(iosInfo(ip('16_4'))), true);
  assert.equal(iosPushOk(iosInfo(ip('16_3'))), false);
  const ipados = iosInfo('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15', { platform: 'MacIntel', maxTouchPoints: 5 });
  assert.equal(ipados.major, 17);
  assert.equal(ipados.ipad, true);
  assert.equal(iosInfo('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', { maxTouchPoints: 0 }), null, 'Mac ist kein iPad');
  assert.equal(iosInfo('Mozilla/5.0 (Linux; Android 14) Chrome/131'), null);
  assert.equal(iosBrowser('… CriOS/131 …'), 'Chrome');
  const base = { ios: null, standalone: false, sw: true, push: true, notif: true, perm: 'default', subscribed: false, server: true };
  assert.equal(deviceState(base), 'off');
  assert.equal(deviceState({ ...base, perm: 'granted', subscribed: true }), 'on');
  assert.equal(deviceState({ ...base, perm: 'denied' }), 'denied');
  assert.equal(deviceState({ ...base, push: false }), 'unsupported');
  assert.equal(deviceState({ ...base, server: false }), 'server-off');
  assert.equal(deviceState({ ...base, ios: { major: 17, minor: 4 } }), 'ios-install', 'iOS-Safari ohne Home-Bildschirm');
  assert.equal(deviceState({ ...base, ios: { major: 17, minor: 4 }, standalone: true }), 'off');
  assert.equal(deviceState({ ...base, ios: { major: 15, minor: 0 }, standalone: true }), 'ios-old');
  assert.deepEqual(navTarget('/#depot', 'https://w.example'), { view: 'depot' });
  assert.deepEqual(navTarget('https://w.example/#firma/NVLT', 'https://w.example'), { symbol: 'NVLT' });
  assert.equal(navTarget('https://andere.example/#depot', 'https://w.example'), null);
  assert.equal(navTarget('/#firma/<x>', 'https://w.example'), null);
  assert.equal(navTarget('/#gibtsnicht', 'https://w.example'), null);
});

test('Einhängepunkte: Abschnitt in den Benachrichtigungen, Admin-Karte, Push-Wege, Hilfe-Kapitel', async () => {
  const np = read('js/notifyprefs.js');
  assert.match(np, /pushDeviceHtml\(\)/);
  assert.match(read('js/adminmod.js'), /pushAdminHtml\(\)/);
  assert.match(read('js/adminsettings.js'), /'Push-Benachrichtigungen' \/\* Team App \*\//);
  // Server: pwaStatic vor staticZip (routes/base.js), Routen in routes/push.js vor finishApp (index.js)
  const SRC = path.join(PUBLIC, '..', 'src');
  const base = fs.readFileSync(path.join(SRC, 'routes', 'base.js'), 'utf8');
  assert.ok(base.indexOf('app.use(pwaStatic(PUBLIC))') > 0 && base.indexOf('app.use(pwaStatic(PUBLIC))') < base.indexOf('app.use(staticZip(PUBLIC'));
  const idx = fs.readFileSync(path.join(SRC, 'index.js'), 'utf8');
  assert.ok(idx.indexOf('installPush(app, ctx)') > 0 && idx.indexOf('installPush(app, ctx)') < idx.indexOf('finishApp(app, ctx)'));
  const { MANUAL, TERMS, chapterText } = await import('../public/js/helptext.js');
  const ch = MANUAL.find((c) => c.id === 'app');
  assert.ok(ch && /Zum Home-Bildschirm/.test(chapterText(ch)));
  assert.ok(TERMS['Push-Benachrichtigung'] && TERMS['Home-Bildschirm-App']);
  const social = fs.readFileSync(path.join(PUBLIC, '..', 'src', 'social.js'), 'utf8');
  assert.match(social, /if \(ch\.push\) \{ try \{ this\.g\.webPush\?\.notice\(p, item, ch\)/);
  for (const f of ['sw.js', 'js/pwa.js', 'js/pwacore.js', 'js/adminpush.js', 'offline.html', 'pwa.css']) assert.doesNotMatch(read(f), /\p{Extended_Pictographic}/u, `keine Emojis in ${f}`);
});
