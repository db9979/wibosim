// Prüfung „Sicherheit & Betrieb“ (Regressionstests): Fehlerantworten ohne Interna, Verbindungsgrenzen am WebSocket,
// Sitzungsende trennt WebSocket-Verbindungen, Login-Sperre je Adresse, Text-Eingaben nur als Text.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { Sessions, tokenHash } from './auth.js';

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
const PER_IP = 6;
let proc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (url, opt = {}) => {
  const r = await fetch(BASE + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers ?? {}) } });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, body, text };
};
function open() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    ws.on('open', () => resolve({ ws, msgs }));
    ws.on('error', reject);
    ws.on('unexpected-response', (_req, res) => reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })));
  });
}
/** Auf langsamen Rechnern (CI) gibt der Server einen Platz erst kurz nach dem Schließen frei – bis zu 3 s erneut versuchen */
async function openWhenFree() {
  const end = Date.now() + 3000;
  for (;;) {
    try { return await open(); } catch (e) { if (e.status !== 429 || Date.now() > end) throw e; await sleep(50); }
  }
}
/** Warten, bis alle Plätze wieder frei sind (eine Verbindung probeweise öffnen und schließen) */
async function waitFree() { const c = await openWhenFree(); c.ws.close(); await sleep(50); }
const ask = async (c, type, data = {}) => {
  const reqId = Math.random();
  c.ws.send(JSON.stringify({ type, reqId, ...data }));
  const end = Date.now() + 3000;
  while (Date.now() < end) { const m = c.msgs.find((x) => x.type === 'reply' && x.reqId === reqId); if (m) return m; await sleep(15); }
  throw new Error('keine Antwort');
};
const closed = (ws) => new Promise((resolve) => { if (ws.readyState === WebSocket.CLOSED) resolve(null); else ws.on('close', (code) => resolve(code)); });

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rs-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  // NODE_ENV absichtlich nicht „production“: auch dann darf keine Fehlerseite mit Stacktrace herausgehen
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', WS_MAX_PER_IP: String(PER_IP) },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => proc?.kill('SIGTERM'));

test('Kaputtes JSON und zu große Anfragen: kurze JSON-Antwort ohne Stacktrace oder Pfade', async () => {
  const bad = await call('/api/login', { method: 'POST', body: '{kaputt' });
  assert.equal(bad.status, 400);
  assert.deepEqual(bad.body, { error: 'Ungültiges JSON' });
  assert.ok(!/node_modules|at JSON\.parse|<pre>/.test(bad.text), 'keine Interna in der Antwort');
  const big = await call('/api/login', { method: 'POST', body: JSON.stringify({ name: 'x', password: 'p'.repeat(70_000) }) });
  assert.equal(big.status, 413);
  assert.deepEqual(big.body, { error: 'Anfrage zu groß' });
});

test('Programmfehler in einer Aktion: Spieler sieht „Interner Fehler“ statt der JavaScript-Meldung', async () => {
  const r = await call('/api/action/comments', { method: 'POST', body: JSON.stringify({ target: { toString: 1 } }) });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /Interner Fehler/);
  assert.ok(!/primitive|Cannot/.test(r.body.error));
  // Spielregel-Fehler bleiben im Wortlaut
  const rule = await call('/api/action/comments', { method: 'POST', body: JSON.stringify({ target: 'nichts:1' }) });
  assert.equal(rule.body.error, 'Ungültiges Kommentarziel');
});

test('WebSocket: höchstens WS_MAX_PER_IP Verbindungen je Anschluss, danach 429; frei gewordene Plätze sind wieder nutzbar', async () => {
  const conns = [];
  for (let i = 0; i < PER_IP; i++) conns.push(await open());
  await assert.rejects(open(), (e) => e.status === 429);
  conns.pop().ws.close();
  conns.push(await openWhenFree());
  for (const c of conns) c.ws.close();
  await waitFree();
});

test('Passwortwechsel: andere Geräte werden sofort getrennt, die eigene Sitzung läuft mit dem neuen Token weiter', async () => {
  const reg = await call('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Wechsler', password: 'geheim123' }) });
  assert.equal(reg.status, 200);
  const other = await call('/api/login', { method: 'POST', body: JSON.stringify({ name: 'Wechsler', password: 'geheim123' }) });
  const mine = await openWhenFree(), theirs = await openWhenFree();
  assert.equal((await ask(mine, 'auth', { token: reg.body.token })).ok, true);
  assert.equal((await ask(theirs, 'auth', { token: other.body.token })).ok, true);
  const gone = closed(theirs.ws);
  const ch = await call('/api/me', { method: 'PUT', headers: { authorization: `Bearer ${reg.body.token}` }, body: JSON.stringify({ password: 'neuesPasswort1', oldPassword: 'geheim123' }) });
  assert.equal(ch.status, 200);
  assert.ok(ch.body.token);
  assert.equal(await gone, 4002, 'Verbindung des anderen Geräts geschlossen');
  const me = await ask(mine, 'me');
  assert.equal(me.ok, true, 'eigene Verbindung bleibt angemeldet');
  assert.equal(me.profile.name, 'Wechsler');
  // neu verbinden: altes Token des anderen Geräts gilt nicht mehr, das neue schon
  const again = await openWhenFree();
  assert.equal((await ask(again, 'auth', { token: other.body.token })).ok, false);
  assert.equal((await ask(again, 'auth', { token: ch.body.token })).ok, true);
  mine.ws.close(); again.ws.close();
});

test('Login-Sperre: Fehlversuche von einer Adresse sperren nicht das Konto für alle anderen', () => {
  const s = new Sessions();
  for (let i = 0; i < 10; i++) s.failed('Admin', '203.0.113.9');
  assert.equal(s.locked('Admin', '203.0.113.9'), true, 'Angreifer-Adresse gesperrt');
  assert.equal(s.locked('Admin', '198.51.100.7'), false, 'Admin kommt von seiner Adresse weiter herein');
  // verteiltes Raten: nach 100 Fehlversuchen über viele Adressen ist der Name insgesamt gesperrt
  for (let i = 0; i < 100; i++) s.failed('Ziel', `10.0.${Math.floor(i / 5)}.${i % 5}`);
  assert.equal(s.locked('Ziel', '192.0.2.1'), true);
  // ohne Adresse (interne Aufrufe, Tests): wie bisher nach 10 Fehlversuchen
  for (let i = 0; i < 10; i++) s.failed('Intern');
  assert.equal(s.locked('Intern'), true);
});

test('Login-Bremse (H2): wachsende Wartezeit je Name + Adresse, harte Namenssperre nur bei vielen Adressen', () => {
  const s = new Sessions();
  s.failed('Clara', '203.0.113.66'); s.failed('Clara', '203.0.113.66');
  assert.equal(s.locked('Clara', '203.0.113.66'), false, 'zwei Vertipper bremsen nicht');
  s.failed('Clara', '203.0.113.66');
  const w3 = s.lockedFor('Clara', '203.0.113.66');
  assert.ok(w3 > 0 && w3 <= 1000, `3. Fehlversuch: ${w3} ms`);
  for (let i = 0; i < 7; i++) s.failed('Clara', '203.0.113.66');
  const w10 = s.lockedFor('Clara', '203.0.113.66');
  assert.ok(w10 > 60_000 && w10 <= 15 * 60_000, `10. Fehlversuch: ${w10} ms`);
  for (let i = 0; i < 20; i++) s.failed('Clara', '203.0.113.66');
  assert.ok(s.lockedFor('Clara', '203.0.113.66') <= 15 * 60_000, 'höchstens 15 Minuten');
  // 30 Fehlversuche von einer Adresse: andere Adressen bleiben frei
  assert.equal(s.locked('Clara', '198.51.100.7'), false);
  // viele Fehlversuche von wenigen Adressen: keine harte Namenssperre
  for (let i = 0; i < 150; i++) s.failed('Bernd', `198.18.0.${i % 3}`);
  assert.equal(s.locked('Bernd', '192.0.2.50'), false);
  // verteilt (≥ 10 Adressen, ≥ 100 Fehlversuche): Name gesperrt – außer für eine bekannte Adresse ohne eigene Fehlversuche
  s.succeeded('Anna', '192.0.2.10');
  for (let i = 0; i < 100; i++) s.failed('Anna', `10.9.${i % 20}.1`);
  assert.equal(s.locked('Anna', '192.0.2.99'), true, 'unbekannte Adresse gesperrt');
  assert.equal(s.locked('Anna', '192.0.2.10'), false, 'bekannte Adresse kommt herein');
  s.failed('Anna', '192.0.2.10');
  assert.equal(s.locked('Anna', '192.0.2.10'), true, 'mit eigenem Fehlversuch nicht mehr');
  // Erfolg löscht nur die eigene Bremse
  s.succeeded('Clara', '203.0.113.66');
  assert.equal(s.locked('Clara', '203.0.113.66'), false);
});

test('Sitzungen: has() erkennt beendete/abgelaufene Sitzungen, prune() räumt den Speicher', () => {
  const s = new Sessions([{ hash: 'alt', player: 'p:1', created: 0, expires: Date.now() - 1000 }]);
  const t = s.create('p:2');
  assert.equal(s.has(tokenHash(t)), true);
  assert.equal(s.has('alt'), false);
  s.prune();
  assert.equal(s.map.has('alt'), false);
  s.revoke(t);
  assert.equal(s.has(tokenHash(t)), false);
});

test('Kommentare und Nachrichten: Nicht-Text wird abgelehnt statt als „[object Object]“ gespeichert', async () => {
  const reg = await call('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Texter', password: 'geheim123' }) });
  const h = { authorization: `Bearer ${reg.body.token}` };
  const r = await call('/api/action/comment', { method: 'POST', headers: h, body: JSON.stringify({ target: 'bill:x1', text: { a: 1 } }) });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /zu kurz|bestätige/);
  const list = await call('/api/action/comments', { method: 'POST', body: JSON.stringify({ target: 'bill:x1' }) });
  assert.ok(!JSON.stringify(list.body).includes('[object Object]'));
});
