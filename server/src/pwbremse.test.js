// Passwortwechsel gegen Durchprobieren gebremst, RSS-Weiterleitungen nicht ins Heimnetz (Gesamtprüfung, Code 6 und 9)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pwb-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { installAccount } = await import('./routes/account.js');
const { fetchPublic, privateAddress } = await import('./safefetch.js');
settings.news.enabled = false;

test('PUT /api/me: falsche alte Passwörter zählen wie beim Anmelden und sperren', async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pwb-g-'))) });
  const p = (await g.register({ name: 'Paul', password: 'geheim123' })).player;
  let msg = '', tries = 0;
  for (; tries < 30 && !/Zu viele Fehlversuche/.test(msg); tries++) await g.updateProfile(p, { password: 'neuesPasswort1', oldPassword: `falsch${tries}` }, '203.0.113.5').catch((e) => { msg = e.message; });
  assert.ok(tries < 15, `gesperrt nach ${tries} Versuchen`);
  await assert.rejects(g.updateProfile(p, { password: 'neuesPasswort1', oldPassword: 'geheim123' }, '203.0.113.5'), /Zu viele Fehlversuche/, 'auch das richtige erst nach der Wartezeit');
  assert.ok((await g.login('Paul', 'geheim123', '203.0.113.5')).token, 'Anmelden bleibt möglich');
  await g.updateProfile(p, { novice: true }, '203.0.113.5');   // andere Einstellungen bleiben frei
  // Route: Ratenbegrenzung nur beim Passwortwechsel
  const routes = {}, app = new Proxy({}, { get: (_, m) => (url, ...h) => { routes[`${String(m)} ${url}`] = h; } });
  let limited = 0;
  installAccount(app, { game: g, hub: { clients: new Map() }, limits: { authLimit: (a, b, n) => { limited++; n(); } }, actions: {} });
  const mw = routes['put /api/me'].at(-2);
  mw({ body: { novice: true } }, {}, () => {}); assert.equal(limited, 0);
  mw({ body: { password: 'x' } }, {}, () => {}); assert.equal(limited, 1);
  g.store.close();
});

test('Private Adressen, auch als IPv6', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '192.168.178.1', '172.20.0.4', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:192.168.1.1']) assert.equal(privateAddress(a), true, a);
  for (const a of ['93.184.216.34', '2606:2800:220:1::1', '172.32.0.1', '::ffff:93.184.216.34', 'beispiel.test']) assert.equal(privateAddress(a), false, a);
});

test('Feed-Abruf: Weiterleitung wird verfolgt, ins private Netz aber abgelehnt', async () => {
  let secret = 0;
  const inner = http.createServer((q, r) => { secret++; r.end('geheim'); });
  await new Promise((r) => inner.listen(0, '127.0.0.1', r));
  const to = { '/ok': '/ziel', '/heim': `http://127.0.0.1:${inner.address().port}/`, '/name': `http://localhost:${inner.address().port}/`, '/datei': 'file:///etc/passwd', '/kreis': '/kreis' };
  const srv = http.createServer((q, r) => { if (to[q.url]) { r.writeHead(302, { location: to[q.url] }); r.end(); } else r.end('feed'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const B = `http://127.0.0.1:${srv.address().port}`;
  assert.equal(await (await fetchPublic(`${B}/ok`)).text(), 'feed');
  await assert.rejects(fetchPublic(`${B}/heim`), /private Netz/);
  await assert.rejects(fetchPublic(`${B}/name`), /private Netz/);
  await assert.rejects(fetchPublic(`${B}/datei`), /nicht erlaubte/);
  await assert.rejects(fetchPublic(`${B}/kreis`), /zu viele/);
  assert.equal(secret, 0);
  srv.close(); inner.close(); srv.closeAllConnections(); inner.closeAllConnections();
});
