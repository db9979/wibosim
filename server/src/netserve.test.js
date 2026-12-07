// Team Netz: komprimierte statische Dateien, WAL-Grenze der Datenbank und der Delta-Takt am echten Server
// (Aushandeln, Schlüsselbild bei Verbindung/Anforderung/Rückkehr aus dem Hintergrund, alter Client mit voller Liste).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import WebSocket from 'ws';
import { staticZip, pickEncoding } from './staticzip.js';
import { Store } from './store.js';
import { MarketSync, MK_PROTO } from '../public/js/mkdelta.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = (port, p, headers = {}) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port, path: p, headers }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
  }).on('error', reject);
});

test('Accept-Encoding: Brotli vor gzip, q=0 schließt aus', () => {
  assert.equal(pickEncoding('gzip, deflate, br'), 'br');
  assert.equal(pickEncoding('gzip;q=1.0, br;q=0'), 'gzip');
  assert.equal(pickEncoding('identity'), null);
  assert.equal(pickEncoding(undefined), null);
});

test('Statische Dateien: einmal gepackt, ETag/304, kleine und unbekannte Dateien unverändert, kein Ausbruch aus dem Ordner', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-zip-')));
  const big = `// Testskript\n${'export const x = "Börse Wiborien";\n'.repeat(200)}`;
  fs.writeFileSync(path.join(dir, 'app.js'), big);
  fs.writeFileSync(path.join(dir, 'index.html'), `<!doctype html><title>WiBoSim</title>${'<p>Kurse</p>'.repeat(200)}`);
  fs.writeFileSync(path.join(dir, 'tiny.js'), 'export {};\n');
  fs.writeFileSync(path.join(dir, 'bild.png'), Buffer.alloc(4000, 1));
  const app = express();
  const zip = staticZip(dir);
  app.use(zip);
  app.use(express.static(dir));
  const srv = app.listen(0);
  const port = srv.address().port;
  try {
    // erster Abruf: noch ungepackt (gepackt wird im Hintergrund, nie im Request)
    const first = await get(port, '/app.js', { 'accept-encoding': 'gzip, br' });
    assert.equal(first.status, 200);
    assert.equal(first.headers['content-encoding'], undefined);
    assert.equal(first.body.toString(), big);
    await get(port, '/', { 'accept-encoding': 'gzip' });
    await zip.idle();
    const br = await get(port, '/app.js', { 'accept-encoding': 'gzip, br' });
    assert.equal(br.status, 200);
    assert.equal(br.headers['content-encoding'], 'br');
    assert.match(br.headers['content-type'], /javascript/);
    assert.equal(br.headers['cache-control'], 'no-cache');
    assert.equal(br.headers.vary, 'Accept-Encoding');
    assert.equal(zlib.brotliDecompressSync(br.body).toString(), big);
    assert.ok(br.body.length < big.length / 5, `gepackt ${br.body.length} von ${big.length} Bytes`);
    const again = await get(port, '/app.js', { 'accept-encoding': 'br', 'if-none-match': br.headers.etag });
    assert.equal(again.status, 304);
    const gz = await get(port, '/app.js', { 'accept-encoding': 'gzip' });
    assert.equal(gz.headers['content-encoding'], 'gzip');
    assert.equal(zlib.gunzipSync(gz.body).toString(), big);
    assert.notEqual(gz.headers.etag, br.headers.etag, 'ETag je Kodierung');
    const root = await get(port, '/', { 'accept-encoding': 'gzip' });
    assert.match(zlib.gunzipSync(root.body).toString(), /WiBoSim/);
    const plain = await get(port, '/app.js');
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.equal(plain.body.toString(), big);
    const tiny = await get(port, '/tiny.js', { 'accept-encoding': 'br' });
    assert.equal(tiny.headers['content-encoding'], undefined, 'kleine Datei ungepackt');
    const png = await get(port, '/bild.png', { 'accept-encoding': 'br' });
    assert.equal(png.headers['content-encoding'], undefined, 'Bilder ungepackt');
    const esc = await get(port, '/..%2f..%2fetc%2fpasswd.js', { 'accept-encoding': 'br' });
    assert.notEqual(esc.status, 200);
    // geänderte Datei: neuer Inhalt, neuer ETag
    await sleep(15);
    fs.writeFileSync(path.join(dir, 'app.js'), `${big}// neu\n`);
    const changed = await get(port, '/app.js', { 'accept-encoding': 'br', 'if-none-match': br.headers.etag });
    assert.equal(changed.status, 200);
    assert.match(changed.body.toString(), /\/\/ neu/, 'veraltetes Paket wird nicht ausgeliefert');
    await zip.idle();
    const changed2 = await get(port, '/app.js', { 'accept-encoding': 'br' });
    assert.equal(changed2.headers['content-encoding'], 'br');
    assert.match(zlib.brotliDecompressSync(changed2.body).toString(), /\/\/ neu/);
    assert.equal(zip.stats.packed, 6, 'app.js zweimal, index.html einmal (je Brotli + gzip)');
  } finally { srv.close(); }
});

test('Statische Dateien: Pfadvarianten erzeugen höchstens einen Eintrag, nie Packen im Request (H1)', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-zip2-')));
  fs.mkdirSync(path.join(dir, 'js'));
  const css = `.a { color: red; }\n${'.b { margin: 0 auto; padding: 1px 2px; }\n'.repeat(300)}`;
  fs.writeFileSync(path.join(dir, 'style.css'), css);
  fs.writeFileSync(path.join(dir, 'js', 'm.js'), `export const m = 1;\n${'// Kommentar\n'.repeat(200)}`);
  const app = express();
  const zip = staticZip(dir, { maxEntries: 1 });
  app.use(zip);
  app.use(express.static(dir));
  const srv = app.listen(0);
  const port = srv.address().port;
  // synchrone Kompression im Request wäre ein Treffer: die Sync-Varianten dürfen gar nicht aufgerufen werden
  const orig = { br: zlib.brotliCompressSync, gz: zlib.gzipSync };
  let syncCalls = 0;
  zlib.brotliCompressSync = (...a) => { syncCalls++; return orig.br(...a); };
  zlib.gzipSync = (...a) => { syncCalls++; return orig.gz(...a); };
  try {
    const variants = ['/style.css', '//style.css', '///style.css', `/${'/'.repeat(40)}style.css`, '/./style.css', '/%2Fstyle.css', '/js/../style.css', '/STYLE.css'];
    for (let i = 0; i < 3; i++) for (const v of variants) await get(port, v, { 'accept-encoding': 'br' });
    await zip.idle();
    assert.equal(zip.size(), 1, 'nur style.css selbst');
    assert.equal(zip.stats.packed, 2, 'genau einmal gepackt (Brotli + gzip)');
    assert.equal(syncCalls, 0, 'keine synchrone Kompression');
    const ok = await get(port, '/style.css', { 'accept-encoding': 'br' });
    assert.equal(ok.headers['content-encoding'], 'br');
    assert.equal(zlib.brotliDecompressSync(ok.body).toString(), css);
    const dbl = await get(port, '//style.css', { 'accept-encoding': 'br' });
    assert.equal(dbl.headers['content-encoding'], undefined, 'Doppelschrägstrich geht ungepackt an express.static');
    // Grenze der Einträge: ein zweites Paket verdrängt das erste
    await get(port, '/js/m.js', { 'accept-encoding': 'gzip' });
    await zip.idle();
    assert.equal(zip.size(), 1);
  } finally { zlib.brotliCompressSync = orig.br; zlib.gzipSync = orig.gz; srv.close(); }
});

test('Statische Dateien: Vorpacken beim Start im Hintergrund', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-zip3-')));
  fs.writeFileSync(path.join(dir, 'a.js'), 'x'.repeat(5000));
  fs.writeFileSync(path.join(dir, '.geheim.js'), 'x'.repeat(5000));
  fs.writeFileSync(path.join(dir, 'b.png'), Buffer.alloc(5000));
  const zip = staticZip(dir, { prewarm: true });
  await zip.idle();
  assert.equal(zip.size(), 1);
});

test('Datenbank: WAL-Datei wird nach dem Checkpoint begrenzt', () => {
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wal-')));
  assert.equal(st.db.prepare('PRAGMA journal_size_limit').get().journal_size_limit, 16_777_216);
  assert.equal(st.db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
  st.close();
});

// ------------------------------------------------------------------ echter Server
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc;
before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-netsrv-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', TICK_MS: '250', TICK_CLOSED_MS: '1000', NODE_ENV: 'test', NET_KEY_EVERY: '0', NET_BG_EVERY: '4' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => proc?.kill('SIGTERM'));

function client() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    const msgs = [];
    let seq = 1;
    const replies = new Map();
    ws.on('message', (d) => { const m = JSON.parse(d.toString()); if (m.type === 'reply') replies.get(m.reqId)?.({ ...m, at: msgs.length }); else msgs.push(m); });
    const req = (type, data = {}) => new Promise((r) => { const id = seq++; replies.set(id, r); ws.send(JSON.stringify({ ...data, type, reqId: id })); });
    ws.on('open', () => resolve({ ws, msgs, req }));
    ws.on('error', reject);
  });
}
const until = async (pred, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return; await sleep(20); } throw new Error('Bedingung nicht erreicht'); };

test('Delta-Takt am Server: Aushandeln → Schlüsselbild, danach Deltas; Lücke → Schlüsselbild; alter Client bleibt bei der vollen Liste', { timeout: 30_000 }, async () => {
  const neu = await client();
  const alt = await client();
  await until(() => neu.msgs.some((m) => m.type === 'hello'));
  const r = await neu.req('net', { v: MK_PROTO, hidden: false });
  assert.equal(r.ok, true);
  assert.equal(r.v, MK_PROTO);
  await until(() => neu.msgs.filter((m) => m.type === 'mkd').length >= 6, 15_000);
  const head = neu.msgs.slice(0, r.at), tail = neu.msgs.slice(r.at);
  const key0 = head.filter((m) => m.type === 'market').at(-1);
  assert.ok(key0 && typeof key0.seq === 'number', 'Schlüsselbild mit Sequenznummer vor der Antwort');
  assert.equal(tail.filter((m) => m.type === 'market').length, 0, 'danach keine vollen Listen mehr');
  const sync = new MarketSync();
  sync.key(key0);
  let applied = 0;
  for (const m of tail) if (m.type === 'mkd') { assert.ok(sync.delta(m), `Delta ${m.seq} lückenlos`); applied++; }
  assert.ok(applied >= 5);
  // Orderbuch: nach dem Aushandeln höchstens ein Schlüsselbild, danach nur Deltas, die lückenlos passen
  assert.ok(tail.filter((m) => m.type === 'book').length <= 1, 'Orderbuch: höchstens ein Schlüsselbild');
  const bs = new MarketSync(null);
  for (const m of neu.msgs) {
    if (m.type === 'book' && typeof m.seq === 'number') bs.key(m);
    else if (m.type === 'bkd' && bs.seq !== null && neu.msgs.indexOf(m) >= r.at) assert.ok(bs.delta(m), `Orderbuch-Delta ${m.seq}`);
  }
  // Vergleich mit einem frisch angeforderten Schlüsselbild derselben Sequenznummer
  for (let tries = 0; tries < 10; tries++) {
    neu.msgs.length = 0;
    const seqNow = sync.seq;
    await neu.req('net', { key: true });
    const key = neu.msgs.find((m) => m.type === 'market');
    const before = neu.msgs.filter((m) => m.type === 'mkd' && m.seq <= (key?.seq ?? 0));
    for (const m of before) sync.delta(m);
    if (key && key.seq === sync.seq) { assert.deepStrictEqual(sync.state, key.market, 'Delta-Zustand = Schlüsselbild'); break; }
    if (tries === 9) assert.fail(`kein passendes Schlüsselbild (seq ${seqNow})`);
  }
  // alter Client: nur volle Listen, keine Deltas
  await until(() => alt.msgs.filter((m) => m.type === 'market').length >= 3, 15_000);
  assert.equal(alt.msgs.filter((m) => m.type === 'mkd').length, 0);
  assert.ok(Array.isArray(alt.msgs.filter((m) => m.type === 'market').at(-1).market.tickers));
  neu.ws.close(); alt.ws.close();
});

test('Tab im Hintergrund: seltener Marktdaten (Schlüsselbilder), beim Zurückkehren sofort ein Schlüsselbild', { timeout: 30_000 }, async () => {
  const c = await client();
  const fg = await client();                                           // zählt die Takte (alter Client: jede Runde eine volle Liste)
  await c.req('net', { v: MK_PROTO, hidden: true });
  c.msgs.length = 0; fg.msgs.length = 0;
  await until(() => fg.msgs.filter((m) => m.type === 'market').length >= 9, 20_000);
  const bg = c.msgs.filter((m) => m.type === 'market' || m.type === 'mkd');
  assert.ok(bg.length >= 1 && bg.length <= 4, `${bg.length} Marktnachrichten im Hintergrund bei 9 Takten`);
  assert.ok(bg.every((m) => m.type === 'market'), 'im Hintergrund nur Schlüsselbilder');
  assert.equal(c.msgs.filter((m) => m.type === 'book').length, 0, 'kein Orderbuch im Hintergrund');
  c.msgs.length = 0;
  await c.req('net', { hidden: false });
  assert.equal(c.msgs.find((m) => m.type === 'market' || m.type === 'mkd')?.type, 'market', 'Schlüsselbild sofort beim Zurückkehren');
  await until(() => c.msgs.filter((m) => m.type === 'mkd').length >= 2, 15_000);
  c.ws.close(); fg.ws.close();
});
