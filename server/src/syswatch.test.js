// Team Wache im laufenden Server: /healthz, Wiederherstellungsprobe, Ausfall-Meldung (Testknopf, Taby-Weg über den
// Browser des Admins), Mehrfachkonten über Anmeldung und Geräte-Kennung.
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
let proc, dir;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = async (url, opt = {}) => {
  const r = await fetch(BASE + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
function connect() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { origin: BASE } });
    const msgs = [];
    ws.on('message', (d) => msgs.push(JSON.parse(d.toString())));
    ws.on('open', () => resolve({ ws, msgs }));
    ws.on('error', reject);
  });
}
const waitFor = async (msgs, pred, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { const m = msgs.find(pred); if (m) return m; await sleep(20); }
  throw new Error('Nachricht nicht erhalten');
};

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wache-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'wachcode', NEWS_FEEDS: 'http://127.0.0.1:9/feed', UPDATE_CHECK: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${BASE}/healthz`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => proc?.kill('SIGTERM'));

test('/healthz: kurz, ohne Anmeldung, nicht zwischengespeichert', async () => {
  const r = await fetch(`${BASE}/healthz`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), 'ok\n');
  assert.equal(r.headers.get('cache-control'), 'no-store');
});

test('Wache: Probe, Ausfall-Meldung und Mehrfachkonten im Admin', async () => {
  const a = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Wachchefin', password: 'geheim123' }) });
  const b = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Zweitkonto', password: 'geheim123' }) });
  const h = { authorization: `Bearer ${a.body.token}` };
  const hb = { authorization: `Bearer ${b.body.token}` };
  // nur für Admins
  for (const [m, u] of [['POST', '/api/admin/restoreprobe/run'], ['GET', '/api/admin/sysalerts'], ['POST', '/api/admin/sysalerts/test'], ['GET', '/api/admin/multi'], ['POST', '/api/admin/multi/mark']]) {
    assert.equal((await json(u, { method: m, headers: hb, body: m === 'POST' ? '{}' : undefined })).status, 403, `${m} ${u}`);
  }
  assert.equal((await json('/api/action/claimAdmin', { method: 'POST', body: JSON.stringify({ code: 'wachcode' }), headers: h })).status, 200);

  // Wiederherstellungsprobe auf einer frischen Sicherung
  // zweimal: die erste Aktion schreibt den Spielstand erst nach der Sicherung (flush), die zweite enthält ihn
  for (let i = 0; i < 2; i++) assert.equal((await json('/api/admin/action', { method: 'POST', headers: h, body: JSON.stringify({ action: 'backup' }) })).status, 200);
  const pr = await json('/api/admin/restoreprobe/run', { method: 'POST', headers: h });
  assert.equal(pr.status, 200);
  assert.equal(pr.body.run.ok, true, pr.body.run.error);
  assert.equal(pr.body.run.source, 'lokal');
  assert.equal(pr.body.run.integrity, 'ok');
  assert.ok(pr.body.run.counts.players >= 2);
  assert.equal(pr.body.view.probe.last.ok, true);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('.probe-')), []);

  // Admin und Zweitkonto verbinden sich aus demselben Browser (gleiche Geräte-Kennung)
  const ca = await connect(), cb = await connect();
  ca.ws.send(JSON.stringify({ type: 'auth', token: a.body.token, reqId: 1 }));
  cb.ws.send(JSON.stringify({ type: 'auth', token: b.body.token, reqId: 1 }));
  await waitFor(ca.msgs, (m) => m.reqId === 1 && m.ok);
  await waitFor(cb.msgs, (m) => m.reqId === 1 && m.ok);
  ca.ws.send(JSON.stringify({ type: 'clientEnv', wd: false, dev: 'geraet0123456789', reqId: 2 }));
  cb.ws.send(JSON.stringify({ type: 'clientEnv', wd: false, dev: 'geraet0123456789', reqId: 2 }));
  await waitFor(ca.msgs, (m) => m.reqId === 2);
  await waitFor(cb.msgs, (m) => m.reqId === 2);

  // Testmeldung: Posteingang, E-Mail (nicht eingerichtet) und Taby-Weg über den Browser des Admins
  const t = await json('/api/admin/sysalerts/test', { method: 'POST', headers: h });
  assert.equal(t.status, 200);
  assert.equal(t.body.result.mail, 'nicht eingerichtet');
  assert.match(t.body.result.taby, /1 Admin-Browser/);
  const sa = await waitFor(ca.msgs, (m) => m.type === 'sysAlert');
  assert.equal(sa.kind, 'test');
  assert.match(sa.title, /Testmeldung/);
  assert.equal(cb.msgs.some((m) => m.type === 'sysAlert'), false, 'nur Admins');
  assert.equal(t.body.view.log[0].kind, 'test');
  const st = await json('/api/admin/sysalerts', { headers: h });
  assert.equal(st.body.enabled, true);
  assert.deepEqual(st.body.active, []);

  const mu = await json('/api/admin/multi', { headers: h });
  assert.equal(mu.status, 200);
  const p = mu.body.pairs.find((x) => [x.a.name, x.b.name].sort().join() === 'Wachchefin,Zweitkonto');
  assert.ok(p, JSON.stringify(mu.body));
  assert.ok(p.score >= 75);
  assert.deepEqual(p.signals.map((s) => s.k).sort(), ['device', 'ip']);
  const mk = await json('/api/admin/multi/mark', { method: 'POST', headers: h, body: JSON.stringify({ key: p.key, mark: 'gesehen' }) });
  assert.equal(mk.status, 200);
  assert.equal(mk.body.pairs.find((x) => x.key === p.key).mark.mark, 'gesehen');
  const audit = await json('/api/admin/audit', { headers: h });
  for (const act of ['restoreProbe', 'sysAlertTest', 'multiMark']) assert.ok(audit.body.some((x) => x.action === act), act);
  // Kennungen nie im Klartext gespeichert
  ca.ws.close(); cb.ws.close();
});
