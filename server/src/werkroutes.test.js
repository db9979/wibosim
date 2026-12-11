// Text-Werkstatt am echten Server: Admin-Routen nur für Admins, Eingabeprüfung (Regel-Syntax, Längen, Zweck),
// Vorschau, eigene Variante, Abschalten, Export/Import, Auswertung und die Bewertung durch Spieler.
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
  const headers = { origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) };
  const r = await fetch(BASE + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await r.json(); } catch { /* leer */ }
  return { status: r.status, body: json };
};

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-werkr-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'testcode', UPDATE_CHECK: 'off', ENERGY: 'off', LLM_URL: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => proc?.kill());

test('Werkstatt-Routen: nur Admins, Eingabeprüfung, Vorschau, Varianten, Export/Import, Spielerbewertung', { timeout: 60_000 }, async () => {
  const ta = (await call('/api/register', { method: 'POST', body: { name: 'Adele', password: 'geheim123' } })).body.token;
  assert.equal((await call('/api/action/claimAdmin', { method: 'POST', token: ta, body: { code: 'testcode' } })).status, 200);
  const tb = (await call('/api/register', { method: 'POST', body: { name: 'Bodo', password: 'geheim123' } })).body.token;

  // nur Admins
  for (const [m, u, body] of [['GET', '/api/admin/werkstatt'], ['GET', '/api/admin/werkstatt/zweck/popWeek'], ['POST', '/api/admin/werkstatt/variante', { zweck: 'popWeek', t: 'x' }],
    ['POST', '/api/admin/werkstatt/aus', { key: 'popWeek/text#0' }], ['GET', '/api/admin/werkstatt/export'], ['POST', '/api/admin/werkstatt/import', { daten: {} }],
    ['GET', '/api/admin/werkstatt/auswertung'], ['POST', '/api/admin/werkstatt/varianz', {}], ['POST', '/api/admin/werkstatt/kandidat/x', { aktion: 'weg' }]]) {
    assert.equal((await call(u, { method: m, body })).status, 401, `${m} ${u} ohne Anmeldung`);
    assert.equal((await call(u, { method: m, body, token: tb })).status, 403, `${m} ${u} als Spieler`);
  }

  const ov = await call('/api/admin/werkstatt', { token: ta });
  assert.equal(ov.status, 200);
  assert.ok(ov.body.zwecke.some((z) => z.id === 'popWeek' && z.gebiet === 'b'));
  assert.equal(ov.body.einstellungen.schatten, false, 'Schattenmodus standardmäßig aus');
  assert.equal((await call('/api/admin/werkstatt/zweck/gibts%20nicht!', { token: ta })).status, 400);
  const det = await call('/api/admin/werkstatt/zweck/popWeek', { token: ta });
  assert.equal(det.status, 200);
  assert.ok(det.body.regeln.find((r) => r.name === 'text').varianten.length >= 2);

  // Eingabeprüfung
  const bad = async (body) => (await call('/api/admin/werkstatt/variante', { method: 'POST', token: ta, body })).body.error;
  assert.match(await bad({ zweck: 'popWeek', regel: 'text', t: 'Offen [a|b' }), /Syntaxfehler/);
  assert.match(await bad({ zweck: 'popWeek', regel: 'text', t: 'x'.repeat(700) }), /zu lang/);
  assert.match(await bad({ zweck: 'popWeek', regel: '../../x', t: 'Gut.' }), /Regelname/);
  assert.match(await bad({ zweck: 'popWeek', regel: 'text', t: '' }), /Text fehlt/);
  assert.match(await bad({ zweck: 'nix', regel: 'text', t: 'Gut so, sagen alle.' }), /Unbekannter Zweck/);
  const pvBad = await call('/api/admin/werkstatt/zweck/popWeek/vorschau', { method: 'POST', token: ta, body: { t: '{offen', regel: 'lernbar' } });
  assert.equal(pvBad.status, 400);
  assert.match(pvBad.body.error, /Syntaxfehler/);

  // Vorschau und eigene Variante
  const pv = await call('/api/admin/werkstatt/zweck/popWeek/vorschau', { method: 'POST', token: ta, body: { n: 3, t: '[Insgesamt|Alles in allem] bleibt das Bild der Gruppen gemischt.', regel: 'lernbar' } });
  assert.equal(pv.status, 200, JSON.stringify(pv.body));
  assert.equal(pv.body.texte.length, 3);
  assert.equal(pv.body.baustein.proben[0].pruefung, null);
  const add = await call('/api/admin/werkstatt/variante', { method: 'POST', token: ta, body: { zweck: 'popWeek', regel: 'lernbar', t: '[Insgesamt|Alles in allem] bleibt das Bild der Gruppen gemischt.' } });
  assert.equal(add.status, 200, JSON.stringify(add.body));
  assert.equal(add.body.detail.eigene.length, 1);
  assert.equal((await call('/api/admin/werkstatt/aus', { method: 'POST', token: ta, body: { key: 'popWeek/text#0', aus: true } })).body.aus, true);
  assert.equal((await call('/api/admin/werkstatt/aus', { method: 'POST', token: ta, body: { key: 'x'.repeat(300) } })).status, 400);
  assert.equal((await call('/api/admin/werkstatt/kandidat/gibtsnicht', { method: 'POST', token: ta, body: { aktion: 'frei' } })).status, 400);
  assert.match((await call('/api/admin/werkstatt/kandidat/x', { method: 'POST', token: ta, body: { aktion: 'loeschen' } })).body.error, /frei/);

  // Bewertung durch Spieler: eine Stimme je Text, ohne Anmeldung nicht
  // Vorschau ohne Baustein: diese Texte haben eine Spur und lassen sich bewerten
  const pv2 = await call('/api/admin/werkstatt/zweck/popWeek/vorschau', { method: 'POST', token: ta, body: { n: 2 } });
  const text = pv2.body.texte.find((x) => x.text)?.text;
  assert.ok(text);
  assert.equal((await call('/api/texte/bewertung', { method: 'POST', body: { text, gut: true } })).status, 401);
  const v1 = await call('/api/texte/bewertung', { method: 'POST', token: tb, body: { text, gut: true } });
  assert.equal(v1.status, 200, JSON.stringify(v1.body));
  const v2 = await call('/api/texte/bewertung', { method: 'POST', token: tb, body: { text, gut: false } });
  assert.match(v2.body.error, /schon bewertet/);
  assert.match((await call('/api/texte/bewertung', { method: 'POST', token: tb, body: { text: 'kurz', gut: true } })).body.error, /Text fehlt/);
  assert.equal((await call('/api/admin/werkstatt/bewertung', { method: 'POST', token: ta, body: { text, gut: false } })).status, 200);
  assert.equal((await call('/api/info')).body.offRate, true);

  // Export und Import
  const ex = await call('/api/admin/werkstatt/export', { token: ta });
  assert.equal(ex.body.format, 'wibosim-offtext-werkstatt');
  assert.equal(ex.body.bausteine.length, 1);
  const im = await call('/api/admin/werkstatt/import', { method: 'POST', token: ta, body: { daten: ex.body, ersetzen: true } });
  assert.equal(im.status, 200, JSON.stringify(im.body));
  assert.equal(im.body.neu, 1);
  assert.match((await call('/api/admin/werkstatt/import', { method: 'POST', token: ta, body: { daten: { format: 'x' } } })).body.error, /Keine Werkstatt-Datei/);

  const rep = await call('/api/admin/werkstatt/auswertung?tage=3', { token: ta });
  assert.equal(rep.status, 200);
  assert.equal(rep.body.tage, 3);
  assert.equal(rep.body.modus, 'mit-sprachmodell');
});
