// Befunde der Sicherheitsprüfung am echten Server: Proxy-Warnung und Grenzen ohne TRUST_PROXY (H2, M2), Login-Bremse
// hinter einem vertrauten Proxy (H2), anonyme WebSocket-Verbindungen (M2), /metrics nur lokal (Hinweis), Kopfzeilen
// (CSP, Permissions-Policy), Schlüssel beim Passwortwechsel (L1), LLM-Schlüssel nur an die gespeicherte Adresse (L2),
// Fehlerberichte ohne Anmeldung (L3) und Einrichtungscode (L5).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { sameUrl } from './routes/admin.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OPS = 'ops-token-fuer-tests-123';
const SETUP = 'sec-einrichtung-xyz';

/** eigener Server; stderr wird mitgeschnitten */
async function startServer(env) {
  const port = await freePort();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-secfix-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(port), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', UPDATE_CHECK: 'off', NEWS_FEEDS: 'http://127.0.0.1:9/feed', ADMIN_SETUP_CODE: SETUP, OPS_TOKEN: OPS, TRUST_PROXY: '', ...env },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  const s = { proc, port, base: `http://127.0.0.1:${port}`, err: '' };
  proc.stderr.on('data', (d) => { s.err += d.toString(); });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${s.base}/api/health`); if (r.ok) return s; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
}
const call = async (s, url, opt = {}) => {
  const r = await fetch(s.base + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers ?? {}) } });
  const text = await r.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* kein JSON */ }
  return { status: r.status, body, text, headers: r.headers };
};
const post = (s, url, body, headers = {}) => call(s, url, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers });
const bearer = (t) => ({ authorization: `Bearer ${t}` });
function wsOpen(s, headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${s.port}/ws`, { headers });
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    ws.on('open', () => resolve({ ws, msgs }));
    ws.on('error', reject);
    ws.on('unexpected-response', (_req, res) => reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })));
  });
}
const ask = async (c, type, data = {}) => {
  const reqId = Math.random();
  c.ws.send(JSON.stringify({ type, reqId, ...data }));
  const end = Date.now() + 3000;
  while (Date.now() < end) { const m = c.msgs.find((x) => x.type === 'reply' && x.reqId === reqId); if (m) return m; await sleep(15); }
  throw new Error('keine Antwort');
};
const closedCode = (ws) => new Promise((resolve) => { if (ws.readyState === WebSocket.CLOSED) resolve(null); else ws.on('close', (code) => resolve(code)); });

// Server A: ohne vertrauten Proxy (wie hinter Caddy ohne TRUST_PROXY bzw. von außen mit gefälschtem Kopf)
// Server B: TRUST_PROXY=loopback (wie hinter Caddy mit richtig gesetztem TRUST_PROXY)
let A, B, llm;
const llmSeen = [];
before(async () => {
  // nachgebildeter LLM-Endpunkt: merkt sich die Authorization-Kopfzeile je Pfad
  llm = http.createServer((req, res) => { llmSeen.push({ url: req.url, auth: req.headers.authorization ?? null }); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ data: [{ id: 'modell-a' }] })); });
  await new Promise((r) => llm.listen(0, '127.0.0.1', r));
  const lp = llm.address().port;
  [A, B] = await Promise.all([
    startServer({ WS_MAX_PER_IP: '4', WS_MAX_ANON: '50', WS_MAX_ANON_PER_IP: '3', WS_ANON_IDLE_MS: '2000', LLM_URL: `http://127.0.0.1:${lp}/gespeichert/v1`, LLM_API_KEY: 'gespeicherter-schluessel' }),
    startServer({ TRUST_PROXY: 'loopback' }),
  ]);
});
after(() => { A?.proc.kill('SIGTERM'); B?.proc.kill('SIGTERM'); llm?.close(); });

test('H2: Anfragen über einen nicht vertrauten Proxy erzeugen eine deutliche Warnung im Protokoll', async () => {
  await call(A, '/api/version', { headers: { 'x-forwarded-for': '198.51.100.20' } });
  await sleep(100);
  assert.match(A.err, /WARNUNG: Anfragen kommen über einen Proxy .*TRUST_PROXY/);
  assert.doesNotMatch(B.err, /WARNUNG: Anfragen kommen über einen Proxy/, 'mit TRUST_PROXY keine Warnung');
});

test('H2: hinter vertrautem Proxy – Fehlversuche einer Adresse bremsen nicht den Spieler an einer anderen', async () => {
  const reg = await post(B, '/api/register', { name: 'Clara', password: 'geheimgeheim1' }, { 'x-forwarded-for': '192.0.2.1' });
  assert.equal(reg.status, 200);
  // drei Fehlversuche lösen die Bremse aus (1 s ab dem 3., auth.js); weitere Versuche während der Bremse zählen nicht und
  // verlängern sie nicht – mit zehn Versuchen lief die Sekunde unter Last schon vor der Prüfung ab
  for (let i = 0; i < 3; i++) await post(B, '/api/login', { name: 'Clara', password: `falsch${i}` }, { 'x-forwarded-for': '203.0.113.66' });
  const blocked = await post(B, '/api/login', { name: 'Clara', password: 'geheimgeheim1' }, { 'x-forwarded-for': '203.0.113.66' });
  assert.match(blocked.body.error, /Zu viele Fehlversuche/, 'Angreifer-Adresse ist gebremst');
  const ok = await post(B, '/api/login', { name: 'Clara', password: 'geheimgeheim1' }, { 'x-forwarded-for': '198.51.100.7' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.ok(ok.body.token);
  // Ratenbegrenzung je Adresse: eine fremde Adresse, die ins Limit läuft, hält andere nicht auf
  for (let i = 0; i < 22; i++) await post(B, '/api/login', { name: `gibtsnicht${i}`, password: 'x' }, { 'x-forwarded-for': '203.0.113.99' });
  const other = await post(B, '/api/login', { name: 'Clara', password: 'geheimgeheim1' }, { 'x-forwarded-for': '198.51.100.8' });
  assert.equal(other.status, 200);
});

test('M2: Grenze je Adresse gilt ohne TRUST_PROXY auch mit selbst gesetztem X-Forwarded-For; anonyme Verbindungen getrennt begrenzt', async () => {
  // Konto vorher anlegen: die anonyme Verbindung soll nicht während der Registrierung in die Leerlauf-Grenze laufen
  const reg = await post(A, '/api/register', { name: 'Wsler', password: 'geheimgeheim1' });
  const conns = [];
  for (let i = 0; i < 3; i++) conns.push(await wsOpen(A, { 'x-forwarded-for': `1.2.3.${i}` }));
  await assert.rejects(wsOpen(A, { 'x-forwarded-for': '9.9.9.9' }), (e) => e.status === 429, '4. anonyme Verbindung abgewiesen');
  // angemeldet zählt nicht mehr als anonym – aber weiter zur Grenze je Adresse
  assert.equal((await ask(conns[0], 'auth', { token: reg.body.token })).ok, true);
  conns.push(await wsOpen(A, { 'x-forwarded-for': '5.6.7.8' }));
  await assert.rejects(wsOpen(A, { 'x-forwarded-for': '10.0.0.1, 8.8.8.8' }), (e) => e.status === 429, 'Grenze je Adresse (4) greift trotz X-Forwarded-For');
  for (const c of conns) c.ws.close();
  await sleep(150);
});

test('M2: nicht angemeldete Verbindungen werden nach WS_ANON_IDLE_MS geschlossen (4003), angemeldete nicht', async () => {
  // Konto vorher anlegen; gemessen wird ab dem Öffnen der anonymen Verbindung (nicht erst nach Registrierung und Anmeldung)
  const reg = await post(A, '/api/register', { name: 'Bleiber', password: 'geheimgeheim1' });
  const t0 = Date.now();
  const anon = await wsOpen(A);
  const authed = await wsOpen(A);
  assert.equal((await ask(authed, 'auth', { token: reg.body.token })).ok, true);
  assert.equal(await closedCode(anon.ws), 4003);
  assert.ok(Date.now() - t0 >= 1500, 'erst nach der Leerlauf-Grenze geschlossen');
  await sleep(500);
  assert.equal(authed.ws.readyState, WebSocket.OPEN);
  authed.ws.close();
  await sleep(100);
});

test('Hinweis: /metrics und /api/players/online nur lokal oder mit OPS_TOKEN', async () => {
  assert.equal((await call(A, '/metrics')).status, 200, 'aus dem Container (127.0.0.1)');
  assert.equal((await call(A, '/metrics', { headers: { 'x-forwarded-for': '203.0.113.5' } })).status, 403, 'über einen Proxy: gesperrt');
  assert.equal((await call(A, '/metrics', { headers: { 'x-forwarded-for': '203.0.113.5', 'x-ops-token': OPS } })).status, 200);
  assert.equal((await call(A, '/metrics', { headers: { 'x-forwarded-for': '203.0.113.5', ...bearer(OPS) } })).status, 200);
  assert.equal((await call(A, '/api/players/online', { headers: { 'x-forwarded-for': '203.0.113.5' } })).status, 403);
  assert.equal((await call(A, '/api/players/online')).status, 200);
  assert.equal((await call(A, '/api/health', { headers: { 'x-forwarded-for': '203.0.113.5' } })).status, 200, '/api/health bleibt offen');
});

test('Hinweis: CSP mit connect-src nur zum eigenen Host, form-action, Permissions-Policy', async () => {
  const r = await call(A, '/');
  const csp = r.headers.get('content-security-policy');
  assert.match(csp, new RegExp(`connect-src 'self' ws://127\\.0\\.0\\.1:${A.port} wss://127\\.0\\.0\\.1:${A.port} http://127\\.0\\.0\\.1:\\* http://localhost:\\*;`));
  assert.doesNotMatch(csp, /connect-src[^;]* ws: /, 'kein beliebiges ws:');
  assert.match(csp, /form-action 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(r.headers.get('permissions-policy'), /camera=\(\), microphone=\(\), geolocation=\(\)/);
});

test('L1: Passwortwechsel widerruft KI-Schlüssel (Standard) – auf Wunsch bleiben sie', async () => {
  const reg = await post(A, '/api/register', { name: 'Agentin', password: 'geheimgeheim1' });
  const t = reg.body.token;
  const k = await post(A, '/api/keys', { name: 'Mein Agent', scope: 'read' }, bearer(t));
  assert.equal(k.status, 200, JSON.stringify(k.body));
  const mcp = (key) => post(A, '/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }, { ...bearer(key), accept: 'application/json, text/event-stream' });
  assert.equal((await mcp(k.body.key)).status, 200);
  const ch = await call(A, '/api/me', { method: 'PUT', headers: bearer(t), body: JSON.stringify({ password: 'neuesPasswort1', oldPassword: 'geheimgeheim1' }) });
  assert.equal(ch.status, 200);
  assert.equal(ch.body.revokedKeys, 1);
  assert.equal((await call(A, '/api/keys', { headers: bearer(ch.body.token) })).body.keys.length, 0);
  assert.equal((await mcp(k.body.key)).status, 401, 'widerrufener Schlüssel gilt nicht mehr');
  // revokeKeys: false → Schlüssel bleibt
  const k2 = await post(A, '/api/keys', { name: 'Behalten', scope: 'read' }, bearer(ch.body.token));
  const ch2 = await call(A, '/api/me', { method: 'PUT', headers: bearer(ch.body.token), body: JSON.stringify({ password: 'drittesPasswort1', oldPassword: 'neuesPasswort1', revokeKeys: false }) });
  assert.equal(ch2.body.revokedKeys, 0);
  assert.equal((await mcp(k2.body.key)).status, 200);
});

test('L2: gespeicherter LLM-Schlüssel geht nur an die gespeicherte Adresse', async () => {
  assert.equal(sameUrl('http://a.example/v1/', 'HTTP://A.example/v1'), true);
  assert.equal(sameUrl('http://a.example/v1', 'http://a.example:8080/v1'), false);
  assert.equal(sameUrl('http://a.example/v1', 'kaputt'), false);
  const reg = await post(A, '/api/register', { name: 'Chefin', password: 'geheimgeheim1' });
  const t = reg.body.token;
  assert.equal((await post(A, '/api/action/claimAdmin', { code: SETUP }, bearer(t))).status, 200);
  const lp = llm.address().port;
  llmSeen.length = 0;
  const other = await post(A, '/api/admin/llm/models', { url: `http://127.0.0.1:${lp}/fremd/v1`, key: '••••••' }, bearer(t));
  assert.equal(other.status, 200, JSON.stringify(other.body));
  assert.ok(llmSeen.some((x) => x.url.startsWith('/fremd/')));
  assert.ok(llmSeen.every((x) => !x.url.startsWith('/fremd/') || x.auth === null), 'fremde Adresse bekommt keinen gespeicherten Schlüssel');
  llmSeen.length = 0;
  await post(A, '/api/admin/llm/models', { url: `http://127.0.0.1:${lp}/fremd/v1`, key: 'eingetippt' }, bearer(t));
  assert.equal(llmSeen.find((x) => x.url.startsWith('/fremd/'))?.auth, 'Bearer eingetippt', 'eingetippter Schlüssel darf mit');
  llmSeen.length = 0;
  await post(A, '/api/admin/llm/models', { key: '••••••' }, bearer(t));
  assert.equal(llmSeen.find((x) => x.url.startsWith('/gespeichert/'))?.auth, 'Bearer gespeicherter-schluessel', 'gespeicherte Adresse: gespeicherter Schlüssel');
});

test('L3: Fehlerberichte – Ratenbegrenzung vor dem Body-Parser, anonym ohne Screenshot und kleiner Body', async () => {
  const shot = `data:image/png;base64,${'A'.repeat(1000)}`;
  const xff = (ip) => ({ 'x-forwarded-for': ip });
  const r = await post(B, '/api/bugreport', { text: 'Anonymer Bericht mit Screenshot', screenshot: shot }, xff('203.0.113.70'));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const big = await post(B, '/api/bugreport', { text: 'Zu groß ohne Anmeldung', screenshot: `data:image/png;base64,${'A'.repeat(400_000)}` }, xff('203.0.113.71'));
  assert.equal(big.status, 413, 'ohne Anmeldung kein großer Body');
  const reg = await post(B, '/api/register', { name: 'Melder', password: 'geheimgeheim1' }, xff('192.0.2.77'));
  const okBig = await post(B, '/api/bugreport', { text: 'Angemeldet mit großem Screenshot', screenshot: `data:image/png;base64,${'A'.repeat(400_000)}` }, { ...xff('203.0.113.72'), ...bearer(reg.body.token) });
  assert.equal(okBig.status, 200, 'angemeldet weiter mit Screenshot');
  // 6 je Stunde und Adresse – die siebte Anfrage wird abgewiesen, bevor ihr Body gelesen wird (kaputtes JSON → 429, nicht 400)
  for (let i = 0; i < 6; i++) await post(B, '/api/bugreport', '{kaputt', xff('203.0.113.80'));
  const seventh = await post(B, '/api/bugreport', '{kaputt', xff('203.0.113.80'));
  assert.equal(seventh.status, 429);
  // Admin-Sicht: anonymer Bericht ohne Screenshot
  const reg2 = await post(B, '/api/register', { name: 'Leitung', password: 'geheimgeheim1' }, xff('192.0.2.78'));
  await post(B, '/api/action/claimAdmin', { code: SETUP }, bearer(reg2.body.token));
  const list = (await call(B, '/api/admin/bugs', { headers: bearer(reg2.body.token) })).body.list;
  const anon = list.find((x) => x.text === 'Anonymer Bericht mit Screenshot');
  assert.equal(anon.screenshot, false);
  assert.equal(list.find((x) => x.text === 'Angemeldet mit großem Screenshot').screenshot, true);
});

test('L5: /api/invite/:code meldet den Einrichtungscode nicht als gültig', async () => {
  const s = await startServer({ ADMIN_SETUP_CODE: 'frischer-code-123' });
  try {
    assert.equal((await call(s, '/api/info')).body.invites.setupOpen, true, 'Einrichtungscode ist aktiv');
    const r = await call(s, '/api/invite/frischer-code-123');
    assert.equal(r.body.ok, false);
    assert.equal(r.body.error, (await call(s, '/api/invite/GIBTSNICHT')).body.error, 'gleiche Antwort wie ein unbekannter Code');
    // registrieren mit dem Code klappt weiter
    const reg = await post(s, '/api/register', { name: 'Erste', password: 'geheimgeheim1', invite: 'frischer-code-123' });
    assert.equal(reg.body.profile?.isAdmin, true, JSON.stringify(reg.body).slice(0, 200));
  } finally { s.proc.kill('SIGTERM'); }
});
