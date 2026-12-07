// Eigene Bilder am echten Server: Upload als Rohdaten, Auslieferung mit festem Typ und nosniff, Grenzen, Admin-Routen,
// Datenexport und Kontolöschung.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (url, { method = 'GET', body, token, raw } = {}) => {
  const headers = { origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}) };
  if (raw) headers['content-type'] = 'application/octet-stream'; else if (body) headers['content-type'] = 'application/json';
  const r = await fetch(BASE + url, { method, headers, body: raw ?? (body ? JSON.stringify(body) : undefined) });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null; try { json = JSON.parse(buf.toString()); } catch { /* Bild */ }
  return { status: r.status, body: json, buf, headers: r.headers };
};
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const chunk = (type, data = Buffer.alloc(0)) => { const t = Buffer.from(type, 'latin1'); return Buffer.concat([u32(data.length), t, data, u32(zlib.crc32(Buffer.concat([t, data])))]); };
function png(w, h, seed = 1) {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  let x = seed;
  for (let i = 0; i < raw.length; i++) { x = (x * 1103515245 + 12345) >>> 0; raw[i] = i % (w * 3 + 1) === 0 ? 0 : (x >>> 24) & 0x0f; }
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND')]);
}

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-imgr-'));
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

test('Upload, Auslieferung, Abweisungen, Moderation, Export und Löschung über die Routen', { timeout: 30_000 }, async () => {
  const a = await call('/api/register', { method: 'POST', body: { name: 'Adele', password: 'geheim123' } });
  const ta = a.body.token;
  assert.equal((await call('/api/action/claimAdmin', { method: 'POST', token: ta, body: { code: 'testcode' } })).status, 200);
  const b = await call('/api/register', { method: 'POST', body: { name: 'Bodo', password: 'geheim123' } });
  const tb = b.body.token;

  // nur angemeldet
  assert.equal((await call('/api/img/avatar', { method: 'POST', raw: png(256, 256) })).status, 401);
  // SVG, HTML als PNG ausgegeben, zu groß, falsche Größe, unbekannte Art
  const svg = await call('/api/img/avatar', { method: 'POST', token: tb, raw: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>') });
  assert.equal(svg.status, 400); assert.match(svg.body.error, /Nur PNG, JPEG oder WebP/);
  const fake = await call('/api/img/avatar', { method: 'POST', token: tb, raw: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('<html><script>alert(1)</script></html>')]) });
  assert.equal(fake.status, 400);
  const big = await call('/api/img/avatar', { method: 'POST', token: tb, raw: Buffer.alloc(150 * 1024, 1) });
  assert.equal(big.status, 413); assert.match(big.body.error, /höchstens 100 KB/);
  assert.match((await call('/api/img/avatar', { method: 'POST', token: tb, raw: png(64, 64) })).body.error, /256×256/);
  assert.equal((await call('/api/img/banner', { method: 'POST', token: tb, raw: png(256, 256) })).status, 400);
  assert.match((await call('/api/img/logo', { method: 'POST', token: tb, raw: png(128, 128) })).body.error, /Gründer/);

  // gültiger Avatar
  const up = await call('/api/img/avatar', { method: 'POST', token: tb, raw: png(256, 256, 3) });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  const file = up.body.avatar.ok.file;
  assert.match(file, /^[0-9a-f]{64}\.png$/);
  const img = await call(`/img/${file}`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  assert.match(img.headers.get('content-security-policy'), /default-src 'none'; sandbox/);
  assert.match(img.headers.get('cache-control'), /immutable/);
  assert.ok(img.buf.equals(png(256, 256, 3)));
  assert.equal((await call('/img/..%2F..%2Fwibosim.db')).status, 404);
  assert.equal((await call(`/img/${file.replace('.png', '.webp')}`)).status, 404, 'Endung muss zum Typ passen');
  // Wechselpause
  assert.match((await call('/api/img/avatar', { method: 'POST', token: tb, raw: png(256, 256, 4) })).body.error, /Bildwechsel erst wieder/);
  assert.equal((await call('/api/img/me', { token: tb })).body.avatar.ok.file, file);

  // melden und Moderation
  assert.equal((await call('/api/img/report', { method: 'POST', token: ta, body: { name: 'Bodo', reason: 'Test' } })).status, 200);
  assert.equal((await call('/api/admin/images?list=reported', { token: tb })).status, 403);
  const rep = await call('/api/admin/images?list=reported', { token: ta });
  assert.equal(rep.body.list.length, 1);
  assert.equal((await call(`/api/admin/images/${rep.body.list[0].id}`, { method: 'POST', token: ta, body: { op: 'dismiss' } })).status, 200);
  assert.equal((await call('/api/admin/images?list=reported', { token: ta })).body.list.length, 0);
  assert.equal((await call('/api/admin/images-ban', { method: 'POST', token: ta, body: { name: 'Bodo', ban: true } })).status, 200);
  assert.deepEqual((await call('/api/admin/images', { token: ta })).body.banned, ['Bodo']);

  // Export enthält das Bild, Kontolöschung entfernt es
  const ex = await call('/api/me/export', { token: tb });
  assert.equal(ex.body.bilder.length, 1);
  assert.equal((await call('/api/me/delete', { method: 'POST', token: tb, body: { password: 'geheim123', confirm: 'Bodo' } })).status, 200);
  assert.equal((await call(`/img/${file}`)).status, 404);
});
