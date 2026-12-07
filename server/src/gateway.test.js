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

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = async (url, opt = {}) => {
  const r = await fetch(BASE + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
function connect(headers = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers });
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    ws.on('open', () => resolve({ ws, msgs }));
    ws.on('error', reject);
    ws.on('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
  });
}
const waitFor = async (msgs, pred, ms = 3000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const m = msgs.find(pred); if (m) return m; await sleep(20); }
  throw new Error('Nachricht nicht erhalten');
};

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gw-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'testcode' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => proc?.kill('SIGTERM'));

test('REST: Registrierung, Anmeldung, Schutz der Admin-API', async () => {
  const r = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Gateway', password: 'geheim123' }) });
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  const bad = await json('/api/login', { method: 'POST', body: JSON.stringify({ name: 'Gateway', password: 'nein' }) });
  assert.equal(bad.status, 400);
  const adm = await json('/api/admin/overview', { headers: { authorization: `Bearer ${r.body.token}` } });
  assert.equal(adm.status, 403);
  const claim = await json('/api/action/claimAdmin', { method: 'POST', body: JSON.stringify({ code: 'testcode' }), headers: { authorization: `Bearer ${r.body.token}` } });
  assert.equal(claim.status, 200);
  const adm2 = await json('/api/admin/overview', { headers: { authorization: `Bearer ${r.body.token}` } });
  assert.equal(adm2.status, 200);
  const m = await fetch(`${BASE}/metrics`).then((x) => x.text());
  assert.match(m, /wibosim_players 1/);
});

test('WebSocket: kaputte Nachrichten bringen den Server nicht zu Fall', async () => {
  const { ws, msgs } = await connect();
  await waitFor(msgs, (m) => m.type === 'hello');
  for (const raw of ['null', '[]', '"x"', '{"type":1}', '{', '{"type":"order"}', '{"type":"__proto__"}', '{"type":"constructor"}', JSON.stringify({ type: 'x'.repeat(100) })]) ws.send(raw);
  ws.send(JSON.stringify({ type: 'leaderboard', reqId: 7 }));
  const rep = await waitFor(msgs, (m) => m.type === 'reply' && m.reqId === 7);
  assert.equal(rep.ok, true);
  const unk = msgs.find((m) => m.type === 'reply' && m.ok === false);
  assert.ok(unk, 'unbekannte Befehle werden abgelehnt');
  ws.close();
  const h = await fetch(`${BASE}/api/health`);
  assert.equal(h.status, 200);
  assert.equal((await h.json()).busy, null, 'kein Neuaufsetzen aktiv → Update darf laufen');
});

test('WebSocket: zu große Nachricht trennt die Verbindung, Flut wird gebremst', async () => {
  const a = await connect();
  const closed = new Promise((r) => a.ws.on('close', r));
  a.ws.send('x'.repeat(20_000));
  await closed;
  const b = await connect();
  for (let i = 0; i < 100; i++) b.ws.send(JSON.stringify({ type: 'leaderboard', reqId: i }));
  await waitFor(b.msgs, (m) => m.type === 'error' && /langsamer/.test(m.error));
  b.ws.close();
});

test('WebSocket: fremde Herkunft (Origin) wird abgewiesen', async () => {
  await assert.rejects(connect({ origin: 'https://boese.example' }), /HTTP 401|HTTP 403|Unexpected/);
  const ok = await connect({ origin: `http://127.0.0.1:${PORT}` });
  ok.ws.close();
});

test('WebSocket: Anmeldung, Order und Antwort', async () => {
  const r = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Trader', password: 'geheim123' }) });
  // erfahrener Spieler: alle Funktionen sofort frei (Stufen, unlocks.js) – die Tests unten nutzen Trailing-Stops
  await json('/api/action/unlOptOut', { method: 'POST', body: '{"confirm":true}', headers: { authorization: `Bearer ${r.body.token}` } });
  const { ws, msgs } = await connect();
  ws.send(JSON.stringify({ type: 'auth', token: r.body.token, reqId: 1 }));
  const auth = await waitFor(msgs, (m) => m.reqId === 1);
  assert.equal(auth.ok, true);
  assert.equal(auth.profile.name, 'Trader');
  ws.send(JSON.stringify({ type: 'order', symbol: 'RHBK', side: 'buy', orderType: 'limit', qty: 1, price: 1, reqId: 2 }));
  const o = await waitFor(msgs, (m) => m.reqId === 2);
  assert.equal(o.ok, false, 'Limit zu weit vom Kurs');
  assert.match(o.error, /20 %/);
  ws.close();
});

test('Admin-Endpunkte (inkl. Nachrichtentest mit ausgehendem Aufruf) nur für Admins', async () => {
  const r = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Kein Admin', password: 'geheim123' }) });
  const h = { authorization: `Bearer ${r.body.token}` };
  for (const [method, url] of [['POST', '/api/admin/newstest'], ['GET', '/api/admin/settings'], ['PUT', '/api/admin/settings'], ['GET', '/api/admin/audit'],
    ['POST', '/api/admin/action'], ['POST', '/api/admin/testmail'], ['POST', '/api/admin/updatecheck'], ['GET', '/api/admin/overview']]) {
    const body = method === 'GET' ? undefined : JSON.stringify({ title: 'EZB erhöht Leitzins' });
    assert.equal((await json(url, { method, body })).status, 401, `${method} ${url} ohne Anmeldung`);
    assert.equal((await json(url, { method, body, headers: h })).status, 403, `${method} ${url} ohne Adminrechte`);
  }
});

test('Prototyp-Schlüssel werden abgewiesen (WebSocket und REST)', async () => {
  const bad = '{"type":"order","symbol":"RHBK","side":"buy","qty":1,"__proto__":{"x":1},"reqId":5}';
  const { ws, msgs } = await connect();
  ws.send(bad);
  ws.send('{"type":"clans","q":{"constructor":{"prototype":{}}},"reqId":6}');
  const a = await waitFor(msgs, (m) => m.reqId === 5);
  const b = await waitFor(msgs, (m) => m.reqId === 6);
  assert.equal(a.ok, false); assert.match(a.error, /Ungültige Anfrage/);
  assert.equal(b.ok, false);
  ws.close();
  const r = await json('/api/action/clans', { method: 'POST', body: '{"__proto__":{"admin":true}}' });
  assert.equal(r.status, 400);
  assert.equal(({}).admin, undefined);
});

test('Doppelt gesendete Anfrage (gleiche reqId) wird nur einmal ausgeführt; Ratenbegrenzung je Spieler über alle Verbindungen', async () => {
  const r = await json('/api/login', { method: 'POST', body: JSON.stringify({ name: 'Trader', password: 'geheim123' }) });
  const conns = [await connect(), await connect(), await connect()];
  for (const [i, c] of conns.entries()) {
    c.ws.send(JSON.stringify({ type: 'auth', token: r.body.token, reqId: `a${i}` }));
    assert.equal((await waitFor(c.msgs, (m) => m.reqId === `a${i}`)).ok, true);
  }
  const { ws, msgs } = conns[0];
  const before = (await json('/api/action/portfolio', { method: 'POST', body: '{}', headers: { authorization: `Bearer ${r.body.token}` } })).body.portfolio.cond.length;
  const order = JSON.stringify({ type: 'order', symbol: 'RHBK', side: 'sell', orderType: 'trailing', trailPct: 5, qty: 1, reqId: 'dup-1' });
  ws.send(order); ws.send(order);
  await waitFor(msgs, (m) => m.reqId === 'dup-1');
  await sleep(200);
  const replies = msgs.filter((m) => m.reqId === 'dup-1');
  assert.equal(replies.length, 2, 'beide erhalten eine Antwort');
  assert.deepEqual(replies[0], replies[1], 'gleiche Antwort');
  const after = (await json('/api/action/portfolio', { method: 'POST', body: '{}', headers: { authorization: `Bearer ${r.body.token}` } })).body.portfolio.cond.length;
  assert.equal(replies[0].ok, true, replies[0].error);
  assert.equal(after - before, 1, 'nur einmal ausgeführt');
  // drei Verbindungen je 35 Nachrichten (unter dem Limit je Verbindung) → Limit je Spieler greift
  for (const c of conns) for (let i = 0; i < 35; i++) c.ws.send(JSON.stringify({ type: 'quests', reqId: `q${i}` }));
  const end = Date.now() + 3000;
  while (Date.now() < end && !conns.some((c) => c.msgs.some((m) => m.type === 'error' && /langsamer/.test(m.error)))) await sleep(20);
  assert.ok(conns.some((c) => c.msgs.some((m) => m.type === 'error' && /langsamer/.test(m.error))), 'Limit je Spieler greift');
  for (const c of conns) c.ws.close();
});

test('Order mit clientId nach Verbindungsabbruch erneut gesendet: keine zweite Order, gleiche Antwort', async () => {
  await sleep(3000);   // Ratenbegrenzung je Spieler aus dem vorigen Test abklingen lassen
  const r = await json('/api/login', { method: 'POST', body: JSON.stringify({ name: 'Trader', password: 'geheim123' }) });
  const auth = async () => {
    const c = await connect();
    c.ws.send(JSON.stringify({ type: 'auth', token: r.body.token, reqId: 'auth' }));
    assert.equal((await waitFor(c.msgs, (m) => m.reqId === 'auth')).ok, true);
    return c;
  };
  const count = async () => (await json('/api/action/portfolio', { method: 'POST', body: '{}', headers: { authorization: `Bearer ${r.body.token}` } })).body.portfolio.cond.length;
  const before = await count();
  const order = { type: 'order', symbol: 'RHBK', side: 'sell', orderType: 'trailing', trailPct: 7, qty: 1, clientId: 'cid-reconnect-0001' };
  const a = await auth();
  a.ws.send(JSON.stringify({ ...order, reqId: 1 }));
  const first = await waitFor(a.msgs, (m) => m.reqId === 1);
  assert.equal(first.ok, true, first.error);
  a.ws.close();
  // neue Verbindung, neue reqId (der Client hat die Antwort „nicht gesehen“)
  const b = await auth();
  b.ws.send(JSON.stringify({ ...order, reqId: 1 }));
  const again = await waitFor(b.msgs, (m) => m.reqId === 1);
  assert.equal(again.ok, true);
  assert.equal(again.order.id, first.order.id);
  assert.equal(again.order.duplicate, true);
  // auch per REST erkannt
  const rest = await json('/api/action/order', { method: 'POST', body: JSON.stringify(order), headers: { authorization: `Bearer ${r.body.token}` } });
  assert.equal(rest.body.order.id, first.order.id);
  assert.equal(await count() - before, 1, 'nur einmal angelegt');
  b.ws.close();
});

test('Bot-Erkennung: Skript-Client ohne Browser wird markiert, um Bestätigung gebeten und im Admin-Menü gelistet', async () => {
  const r = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Skriptie', password: 'geheim123' }) });
  const { ws, msgs } = await connect();
  ws.send(JSON.stringify({ type: 'auth', token: r.body.token, reqId: 1 }));
  await waitFor(msgs, (m) => m.reqId === 1);
  let check = null;
  for (let i = 0; i < 12 && !check; i++) {
    ws.send(JSON.stringify({ type: 'cancel', orderId: 'x', reqId: 100 + i }));
    const rep = await waitFor(msgs, (m) => m.reqId === 100 + i);
    if (rep.humanCheck) check = rep;
  }
  assert.ok(check, 'Menschen-Bestätigung verlangt');
  assert.match(check.error, /bestätige/);
  // per Skript „geklickt“ besteht nicht
  ws.send(JSON.stringify({ type: 'humanCheck', nonce: check.humanCheck, ms: 3, trusted: false, reqId: 200 }));
  const hc = await waitFor(msgs, (m) => m.reqId === 200);
  assert.equal(hc.passed, false);
  ws.close();
  const login = await json('/api/login', { method: 'POST', body: JSON.stringify({ name: 'Gateway', password: 'geheim123' }) });
  const list = await json('/api/admin/bots', { headers: { authorization: `Bearer ${login.body.token}` } });
  assert.equal(list.status, 200);
  const me = list.body.list.find((b) => b.name === 'Skriptie');
  assert.ok(me && me.level === 'verdacht', 'im Admin-Menü als Verdacht gelistet');
  const ok = await json(`/api/admin/bots/${encodeURIComponent(me.id)}`, { method: 'POST', body: JSON.stringify({ action: 'botOk' }), headers: { authorization: `Bearer ${login.body.token}` } });
  assert.equal(ok.status, 200);
});

test('WebSocket: Kursverlauf für einen Zeitraum (chart)', async () => {
  const { ws, msgs } = await connect();
  await waitFor(msgs, (m) => m.type === 'hello');
  ws.send(JSON.stringify({ type: 'chart', symbol: 'NVLT', range: '1M', reqId: 41 }));
  const r = await waitFor(msgs, (m) => m.type === 'reply' && m.reqId === 41);
  assert.equal(r.ok, true, r.error);
  const c = r.chart;
  assert.equal(c.symbol, 'NVLT');
  assert.equal(c.range, '1M');
  assert.equal(c.days, 5, 'Turbo: 32 Tage/Jahr → 1M = 5 Tage');
  assert.ok(['day', 'minute'].includes(c.level));
  assert.ok(Array.isArray(c.bars));
  assert.ok('from' in c && 'to' in c && 'wantFrom' in c);
  ws.send(JSON.stringify({ type: 'chart', symbol: 'NVLT', range: '1T', reqId: 42 }));
  const t = await waitFor(msgs, (m) => m.type === 'reply' && m.reqId === 42);
  assert.equal(t.chart.level, 'minute');
  ws.send(JSON.stringify({ type: 'chart', symbol: 'NVLT', range: '10J', reqId: 43 }));
  const bad = await waitFor(msgs, (m) => m.type === 'reply' && m.reqId === 43);
  assert.equal(bad.ok, false);
  assert.match(bad.error, /Zeitraum/);
  ws.close();
});
