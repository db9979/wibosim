// Energiedaten über die Schnittstellen: öffentliche Energie-Karte, Admin-Status, „Jetzt abrufen“, Einstellungen.
// Der Server holt die Daten von einem lokalen Testserver mit echten Beispielantworten (kein Netz).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { energyFixtureServer } from '../test/fixtures/energy/server.js';

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc, fx;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = async (url, opt = {}) => {
  const r = await fetch(BASE + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};

before(async () => {
  fx = await energyFixtureServer();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-energie-gw-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'energiecode', SMARD_BASE: fx.bases.smard, BNETZA_BASE: fx.bases.bnetza, GIE_API_KEY: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(async () => { proc?.kill('SIGTERM'); await fx?.close(); });

test('Energie: öffentliche Karte ohne Anmeldung, Admin-Routen geschützt, Abruf, Status und Einstellungen', async () => {
  const pub0 = await json('/api/energy');
  assert.equal(pub0.status, 200);
  assert.equal(pub0.body.index, 100, 'vor dem ersten Abruf neutral');
  assert.equal(pub0.body.active, false);

  const reg = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Energiewart', password: 'geheim123' }) });
  const auth = { authorization: `Bearer ${reg.body.token}` };
  assert.equal((await json('/api/admin/energy', { headers: auth })).status, 403);
  assert.equal((await json('/api/admin/energy/fetch', { method: 'POST', headers: auth })).status, 403);
  assert.equal((await json('/api/admin/energy')).status, 401);
  assert.equal((await json('/api/action/claimAdmin', { method: 'POST', body: JSON.stringify({ code: 'energiecode' }), headers: auth })).status, 200);

  const st = await json('/api/admin/energy', { headers: auth });
  assert.equal(st.status, 200);
  assert.ok(st.body.feed.sources.smard);
  const r = await json('/api/admin/energy/fetch', { method: 'POST', headers: auth });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const k of ['smard', 'gas', 'storage']) assert.equal(r.body.feed.sources[k].ok, true, `${k}: ${r.body.feed.sources[k].error}`);
  assert.ok(r.body.energy.power.load.now > 0);
  assert.ok(r.body.energy.gas.kw >= 1);
  assert.equal(typeof r.body.energy.zRaw.p, 'number');
  // gleich noch einmal: höchstens ein Abruf je Minute
  const again = await json('/api/admin/energy/fetch', { method: 'POST', headers: auth });
  assert.equal(again.status, 400);
  assert.match(again.body.error, /Minute/);

  const pub = await json('/api/energy');
  assert.ok(pub.body.power?.mix?.length >= 5, 'Strommix für die Karte');
  assert.ok(Array.isArray(pub.body.effects));
  assert.equal(JSON.stringify(pub.body).includes('GIE'), false);

  // Einstellungen: Gruppe „Energiedaten“ mit Standard „spürbar“, Änderungen werden geprüft
  const set = await json('/api/admin/settings', { headers: auth });
  assert.equal(set.body.values.energy.strength, 'spuerbar');
  assert.equal(set.body.schema.energy.strength.group, 'Energiedaten');
  const bad = await json('/api/admin/settings', { method: 'PUT', headers: auth, body: JSON.stringify({ energy: { intervalMin: 1 } }) });
  assert.equal(bad.status, 400);
  const off = await json('/api/admin/settings', { method: 'PUT', headers: auth, body: JSON.stringify({ energy: { enabled: false } }) });
  assert.equal(off.status, 200);
  const blocked = await json('/api/admin/energy/fetch', { method: 'POST', headers: auth });
  assert.equal(blocked.status, 400);
  assert.match(blocked.body.error, /abgeschaltet/);
  assert.equal((await json('/api/energy')).body.on, false);
});
