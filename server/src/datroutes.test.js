// Team Daten: Routen am echten Server – Statistik-Meldung, Admin-Auswertung, Datenschutzhinweis, Export, Selbstlöschung.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (url, { method = 'GET', body, token } = {}) => {
  const r = await fetch(BASE + url, { method, headers: { 'content-type': 'application/json', origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* HTML */ }
  return { status: r.status, body: json, text, headers: r.headers };
};

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-datr-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'testcode', UPDATE_CHECK: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => proc?.kill());

test('Statistik, Datenschutzhinweis, Export und Konto löschen über die Routen', { timeout: 30_000 }, async () => {
  const a = await call('/api/register', { method: 'POST', body: { name: 'Adele', password: 'geheim123' } });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  const ta = a.body.token;
  assert.equal((await call('/api/action/claimAdmin', { method: 'POST', token: ta, body: { code: 'testcode' } })).status, 200);
  const b = await call('/api/register', { method: 'POST', body: { name: 'Bodo', password: 'geheim123' } });
  const tb = b.body.token;

  // Meldung des Clients und gezählte Aktion
  assert.deepEqual((await call('/api/usage', { method: 'POST', token: tb, body: { views: { depot: 2 }, dev: 'm' } })).body, { ok: true });
  assert.equal((await call('/api/usage', { method: 'POST', body: { views: { depot: 2 } } })).status, 401, 'nur angemeldet');
  assert.equal((await call('/api/action/paper', { method: 'POST', token: tb, body: {} })).status, 200);
  const u = await call('/api/admin/data/usage', { token: ta });
  assert.equal(u.status, 200);
  assert.ok(u.body.views.find((v) => v.name === 'depot').d30 >= 2);
  assert.ok(u.body.features.find((f) => f.name === 'paper').d30 >= 1);
  assert.equal(u.body.devices.sum.m, 1);
  assert.equal((await call('/api/admin/data/usage', { token: tb })).status, 403);

  // Datenschutzhinweis (öffentlich, HTML)
  const pol = await call('/datenschutz');
  assert.equal(pol.status, 200);
  assert.match(pol.headers.get('content-type'), /html/);
  assert.match(pol.text, /Datenschutzhinweis/);

  // Umfrage: in der ersten Saison noch nicht offen
  assert.equal((await call('/api/action/surveyView', { method: 'POST', token: tb, body: { season: 0 } })).body.survey.open, false);

  // Export
  const ex = await call('/api/me/export', { token: tb });
  assert.equal(ex.status, 200);
  assert.match(ex.headers.get('content-disposition'), /attachment; filename="wibosim-daten-Bodo\.json"/);
  assert.equal(ex.body.konto.name, 'Bodo');
  assert.equal(ex.body.konto.pw, undefined);

  // Löschen: falsches Passwort, falscher Name, dann richtig – danach ist das Token ungültig
  assert.match((await call('/api/me/delete', { method: 'POST', token: tb, body: { confirm: 'Bodo', password: 'falsch123' } })).body.error, /Passwort falsch/);
  assert.match((await call('/api/me/delete', { method: 'POST', token: tb, body: { confirm: 'bodo', password: 'geheim123' } })).body.error, /Spielernamen/);
  assert.deepEqual((await call('/api/me/delete', { method: 'POST', token: tb, body: { confirm: 'Bodo', password: 'geheim123' } })).body, { ok: true });
  assert.equal((await call('/api/me/export', { token: tb })).status, 401);
  assert.equal((await call('/api/login', { method: 'POST', body: { name: 'Bodo', password: 'geheim123' } })).status, 400);
  // Admin: Löschanfrage für ein nicht vorhandenes Konto
  assert.match((await call('/api/admin/data/delete', { method: 'POST', token: ta, body: { name: 'Bodo', confirm: 'Bodo' } })).body.error, /nicht gefunden/);
});
