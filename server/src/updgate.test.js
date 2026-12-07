// Team Betrieb 2: Update-Fenster (updgate.js) – Fensterlogik, dringende Versionen, Hinweis an Spieler,
// Admin-Anforderungen, Sicherung vor dem Update mit eigener Rotation und die Endpunkte im laufenden Server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import fs from 'node:fs';
import '../test/tmpclean.js';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { UpdGate, hm, inWindow, minutesUntil, isUrgent, cleanPending, opsAllowed, localMinutes } from './updgate.js';
import { updInfo } from './updinfo.js';
import { Store } from './store.js';

const TZ = 'Europe/Berlin';
const at = (s) => Date.parse(s);   // ISO mit Offset
const cfg0 = { updFrom: '03:00', updTo: '05:00', updQuiet: true, updImmediate: false, updUrgent: true, updNoticeMin: 5, updHealthSec: 120, updKeep: 5 };
function mkGate(o = {}) {
  const meta = new Map();
  const store = { metaGet: (k) => meta.get(k) ?? null, metaPut: (k, v) => meta.set(k, JSON.parse(JSON.stringify(v))), audit() {}, backupList: () => [], backup: (l) => `wibosim-${l}.db` };
  const sent = [], alerts = [];
  const env = { now: at('2026-12-07T14:00:00+01:00'), quiet: false, online: 2, busy: null, cfg: { ...cfg0 } };
  const g = new UpdGate({
    store, cfg: () => env.cfg, tz: () => TZ, quiet: () => env.quiet, online: () => env.online, busy: () => env.busy,
    broadcast: (m) => sent.push(m), alert: (m) => alerts.push(m), version: { version: '0.62.0', build: 'ededdd0' }, now: () => env.now, ...o,
  });
  return { g, env, sent, alerts, store, meta };
}
const PEND = { pending: { build: 'bbbbbbb1111', image: 'sha256:neu', version: '0.63.0', urgent: [] } };

test('Fensterlogik: Uhrzeiten, über Mitternacht, Zeitzone', () => {
  assert.equal(hm('03:00'), 180); assert.equal(hm('24:00'), 1440); assert.equal(hm('3:7'), null); assert.equal(hm('25:00'), null);
  assert.equal(inWindow(200, 180, 300), true); assert.equal(inWindow(300, 180, 300), false); assert.equal(inWindow(179, 180, 300), false);
  assert.equal(inWindow(1400, 1380, 60), true); assert.equal(inWindow(30, 1380, 60), true); assert.equal(inWindow(61, 1380, 60), false);
  assert.equal(inWindow(100, 180, 180), false, 'gleiche Zeiten = kein Fenster');
  assert.equal(minutesUntil(170, 180), 10); assert.equal(minutesUntil(190, 180), 1430);
  assert.equal(localMinutes(at('2026-12-07T03:10:00+01:00'), TZ), 190);
  assert.equal(localMinutes(at('2026-07-07T03:10:00+02:00'), TZ), 190, 'Sommerzeit');
});

test('Dringend: nur Einträge mit urgent: true, die neuer sind als die laufende Version', () => {
  assert.equal(isUrgent({ urgent: ['0.63.0'] }, '0.62.0'), true);
  assert.equal(isUrgent({ urgent: ['0.62.0', '0.50.1'] }, '0.62.0'), false);
  assert.equal(isUrgent({ urgent: ['kaputt'] }, '0.1.0'), false);
  const info = updInfo([{ version: '0.64.0', urgent: true }, { version: '0.63.0' }, { version: '0.62.1', urgent: true }]);
  assert.deepEqual(info.urgent, ['0.64.0', '0.62.1']);
  assert.match(info.version, /^\d+\.\d+\.\d+$/);
  assert.equal(cleanPending({ build: 'nicht hex!', image: 'a b' }), null);
  assert.deepEqual(cleanPending({ build: 'ABCDEF0123', image: 'sha256:x', version: '1.2.3', urgent: ['1.2.3', '<x>'] }), { build: 'ABCDEF0', image: 'sha256:x', version: '1.2.3', urgent: ['1.2.3'] });
});

test('Außerhalb des Fensters wartet die Version; im Fenster mit Hinweis an die Spieler', () => {
  const { g, env, sent } = mkGate();
  let r = g.poll(PEND);
  assert.equal(r.ok, false);
  assert.match(r.reason, /wartet auf das Update-Fenster \(ab 03:00 Uhr\)/);
  assert.equal(g.view().pending.version, '0.63.0');
  assert.equal(g.view().plan.at, at('2026-12-08T03:00:00+01:00'));
  // 02:56: rechtzeitig angekündigt (5 Minuten vorher)
  env.now = at('2026-12-08T02:56:00+01:00');
  assert.equal(g.minute(), true);
  assert.equal(sent.at(-1).type, 'updSoon');
  assert.match(sent.at(-1).text, /^Kurzes Update um 03:00 Uhr – das Spiel ist etwa 1 Minute nicht erreichbar/);
  assert.equal(g.minute(), false, 'nur einmal ankündigen');
  assert.equal(g.soon().at, at('2026-12-08T03:00:00+01:00'));
  r = g.poll(PEND);
  assert.equal(r.ok, false);
  env.now = at('2026-12-08T03:01:00+01:00');
  r = g.poll(PEND);
  assert.equal(r.ok, true);
  assert.equal(r.reason, 'fenster');
  // Rückmeldung nach dem Neustart
  g.report({ event: 'installed', text: 'Version 0.63.0 eingespielt' });
  assert.equal(g.view().pending, null);
  assert.equal(g.soon(), null);
});

test('Im Fenster ohne Vorankündigung: erst Hinweis, nach N Minuten frei; niemand online: sofort', () => {
  const { g, env, sent } = mkGate();
  env.now = at('2026-12-08T03:30:00+01:00');
  let r = g.poll(PEND);
  assert.equal(r.ok, false);
  assert.match(r.reason, /Spieler benachrichtigt, Update in 5 Minuten/);
  assert.match(sent.at(-1).text, /um 03:35 Uhr/);
  env.now += 5 * 60_000;
  assert.equal(g.poll(PEND).ok, true);
  const b = mkGate();
  b.env.now = at('2026-12-08T03:30:00+01:00'); b.env.online = 0;
  assert.equal(b.g.poll(PEND).ok, true);
  assert.equal(b.sent.length, 0);
});

test('Ruhige Zeit, sofort, dringend, Jetzt-Knopf, beschäftigt', () => {
  const q = mkGate(); q.env.quiet = true; q.env.online = 0;
  assert.equal(q.g.poll(PEND).reason, 'ruhig');
  q.env.cfg.updQuiet = false;
  assert.equal(q.g.poll(PEND).ok, false);

  const i = mkGate(); i.env.cfg.updImmediate = true;
  assert.deepEqual([i.g.poll(PEND).ok, i.g.poll(PEND).reason], [true, 'sofort']);

  const u = mkGate();
  const urgent = { pending: { ...PEND.pending, urgent: ['0.63.0'] } };
  assert.deepEqual([u.g.poll(urgent).ok, u.g.poll(urgent).reason], [true, 'dringend']);
  assert.equal(u.g.view().pending.urgentNow, true);
  u.env.cfg.updUrgent = false;
  assert.equal(u.g.poll(urgent).ok, false);

  const n = mkGate();
  assert.throws(() => n.g.requestNow('Anna'), /Es wartet keine neue Version/);
  n.g.poll(PEND);
  n.g.requestNow('Anna');
  assert.deepEqual([n.g.poll(PEND).ok, n.g.poll(PEND).reason], [true, 'admin']);
  n.env.now += 31 * 60_000;
  n.g.minute();
  assert.equal(n.g.poll(PEND).ok, false, '„Jetzt einspielen“ verfällt nach 30 Minuten');

  const b = mkGate(); b.env.cfg.updImmediate = true; b.env.busy = 'Börse wird neu aufgesetzt';
  assert.match(b.g.poll(PEND).reason, /beschäftigt/);
});

test('Hinweis wird zurückgenommen, wenn die ruhige Zeit endet (Battle beginnt)', () => {
  const { g, env, sent } = mkGate();
  env.quiet = true;
  assert.equal(g.poll(PEND).ok, false);
  assert.ok(g.soon());
  env.quiet = false;
  assert.equal(g.poll(PEND).ok, false);
  assert.equal(g.soon(), null);
  assert.deepEqual(sent.at(-1), { type: 'updSoon', at: null });
});

test('Zurücksetzen: einmal an das Skript übergeben; Meldung an die Spielleitung bei Rückfall', () => {
  const { g, alerts } = mkGate();
  g.requestRollback('Anna', true);
  let r = g.poll({ pending: null });
  assert.equal(r.rollback, 'data');
  assert.equal(r.ok, false);
  r = g.poll({ pending: null });
  assert.equal(r.rollback, '');
  g.report({ event: 'rollback', text: 'Version 0.63.0 wurde nicht gesund' });
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].title, 'Update zurückgesetzt');
  g.report({ event: 'info', text: 'nur Info' });
  assert.equal(alerts.length, 1);
  assert.throws(() => g.report({ event: 'rm -rf' }), /Unbekanntes Ereignis/);
  assert.deepEqual(g.view().log.slice(0, 3).map((l) => l.event), ['info', 'rollback', 'rollback-req']);
});

test('Neustart mit der wartenden Version gilt als eingespielt', () => {
  const a = mkGate();
  a.g.poll({ pending: { build: 'eeeeeee9999', image: 'sha256:x', version: '0.63.0' } });
  const b = new UpdGate({ store: a.store, cfg: () => cfg0, tz: () => TZ, quiet: () => false, online: () => 0, version: { version: '0.63.0', build: 'eeeeeee' } });
  assert.equal(b.view().pending, null);
  assert.equal(b.view().log[0].event, 'installed');
});

test('Nur aus dem Container: localhost ohne Proxy-Kopf oder mit OPS_TOKEN', () => {
  const req = (ip, h = {}) => ({ socket: { remoteAddress: ip }, headers: h });
  assert.equal(opsAllowed(req('127.0.0.1'), ''), true);
  assert.equal(opsAllowed(req('::ffff:127.0.0.1'), ''), true);
  assert.equal(opsAllowed(req('172.18.0.1'), ''), false);
  assert.equal(opsAllowed(req('127.0.0.1', { 'x-forwarded-for': '1.2.3.4' }), ''), false);
  assert.equal(opsAllowed(req('172.18.0.1', { 'x-ops-token': 'a'.repeat(20) }), 'a'.repeat(20)), true);
  assert.equal(opsAllowed(req('172.18.0.1', { 'x-ops-token': 'kurz' }), 'kurz'), false, 'zu kurze Token gelten nicht');
});

test('Sicherungen vor Updates: eigene Rotation, die täglichen bleiben unberührt', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-updbk-'));
  const store = new Store(dir);
  try {
    store.updKeep = 2;
    for (let i = 0; i < 3; i++) store.backup(`2026-12-0${i + 1}`);
    for (let i = 0; i < 4; i++) store.backup(`vor-update-2026-12-05-0${i}-00`);
    const names = store.backups();
    assert.equal(names.filter((f) => f.includes('vor-update')).length, 2);
    assert.equal(names.filter((f) => /wibosim-2026-12-0\d\.db/.test(f)).length, 3);
  } finally { store.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- im laufenden Server
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc, dir;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const json = async (url, opt = {}) => {
  const r = await fetch(BASE + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-upd-srv-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'updcode', NEWS_FEEDS: 'http://127.0.0.1:9/feed', UPDATE_CHECK: 'off', OPS_TOKEN: '' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${BASE}/healthz`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => { proc?.kill('SIGTERM'); });

test('Server: Skript-Endpunkte, Sicherung vor dem Update, Admin-Ansicht und Anforderungen', async () => {
  // von „außen“ (über einen Proxy) gesperrt
  assert.equal((await json('/api/ops/update-ok', { method: 'POST', headers: { 'x-forwarded-for': '8.8.8.8' }, body: '{}' })).status, 403);
  const r = await json('/api/ops/update-ok', { method: 'POST', body: JSON.stringify(PEND) });
  assert.equal(r.status, 200);
  assert.equal(typeof r.body.ok, 'boolean');
  assert.equal(r.body.healthSec, 120);
  const p = await json('/api/ops/prepare', { method: 'POST', body: '{}' });
  assert.equal(p.status, 200);
  assert.match(p.body.backup, /^wibosim-vor-update-.*-auf-0\.63\.0\.db$/);
  assert.ok(fs.existsSync(path.join(dir, 'backups', p.body.backup)));

  const a = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Updchefin', password: 'geheim123' }) });
  const h = { authorization: `Bearer ${a.body.token}` };
  assert.equal((await json('/api/admin/upd', { headers: h })).status, 403);
  assert.equal((await json('/api/action/claimAdmin', { method: 'POST', body: JSON.stringify({ code: 'updcode' }), headers: h })).status, 200);
  const v = await json('/api/admin/upd', { headers: h });
  assert.equal(v.status, 200);
  assert.equal(v.body.pending.version, '0.63.0');
  assert.equal(v.body.backups.length, 1);
  assert.equal(v.body.window.from, '03:00');
  assert.equal((await json('/api/admin/upd/rollback', { method: 'POST', headers: h, body: JSON.stringify({ confirm: 'ja' }) })).status, 400);
  const rb = await json('/api/admin/upd/rollback', { method: 'POST', headers: h, body: JSON.stringify({ confirm: 'ZURÜCK', data: false }) });
  assert.equal(rb.body.rollback.data, false);
  const now = await json('/api/admin/upd/now', { method: 'POST', headers: h, body: '{}' });
  assert.equal(now.body.force.by, 'Updchefin');
  const r2 = await json('/api/ops/update-ok', { method: 'POST', body: JSON.stringify(PEND) });
  assert.equal(r2.body.rollback, 'code');
  const r3 = await json('/api/ops/update-ok', { method: 'POST', body: JSON.stringify(PEND) });
  assert.deepEqual([r3.body.ok, r3.body.reason], [true, 'admin']);
  assert.equal((await json('/api/ops/report', { method: 'POST', body: JSON.stringify({ event: 'rollback', text: 'Test' }) })).status, 200);
  // Ausfall-Meldung im Posteingang der Admins
  const al = await json('/api/admin/sysalerts', { headers: h });
  assert.ok(al.body.log.some((l) => l.key === 'update'));
});
