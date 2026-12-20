// Bildmodell (imagegen.js): Auftrag → Bild gespeichert und ausgeliefert (b64 und Adresse), fremde Adresse abgelehnt,
// Zeitlimit und Serverfehler → Sicherung und kein Bild, Stundenbudget, ungültige und zu große Dateien, Prüfmodell mit
// einem zweiten Versuch, Verwerfen durch die Spielleitung, Beschreibung ohne Originalschlagzeile und ohne Namen der echten
// Welt, Schlüssel in keiner Admin-Antwort, keinem Protokoll und keinem Diagnose-Export. Das Bildmodell ist ein Testserver.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import '../test/tmpclean.js';
import { freePort } from '../test/freeport.js';
import { Store } from './store.js';
import { ImageGen, toJpeg, parseCheck, BREAKER_FAILS, OUT_W, OUT_H } from './imagegen.js';
import { promptFor, newsPlanFor, realHit, MOTIF_EN, SUFFIX } from './imageprompt.js';
import { inspectImage } from './images.js';

const require = createRequire(import.meta.url);
const { Resvg } = require('@resvg/resvg-js');
const SRC = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Testbild als PNG (wie ein Foto: Verlauf und Formen) */
function photoPng(w = 1024, h = 576, hue = 200) {
  return new Resvg(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="a" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,70%)"/><stop offset="1" stop-color="hsl(${hue + 40},40%,35%)"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#a)"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h * 0.12}" fill="#ffe9a8"/><rect x="${w * 0.1}" y="${h * 0.55}" width="${w * 0.3}" height="${h * 0.45}" fill="#3b4a5c"/></svg>`).render().asPng();
}

// ---------------------------------------------------------------- Testserver „Bildmodell“
const servers = [];
async function mockModel(handler) {
  const port = await freePort();
  const calls = [];
  const srv = http.createServer((req, res) => {
    const parts = [];
    req.on('data', (c) => parts.push(c));
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(Buffer.concat(parts).toString() || 'null'); } catch { /* egal */ }
      const call = { method: req.method, url: req.url, auth: req.headers.authorization ?? null, body };
      calls.push(call);
      handler(call, res, port);
    });
  });
  await new Promise((r) => srv.listen(port, '127.0.0.1', r));
  servers.push(srv);
  return { url: `http://127.0.0.1:${port}/v1`, port, calls, gens: () => calls.filter((c) => c.url === '/v1/images/generations'), checks: () => calls.filter((c) => c.url === '/v1/chat/completions') };
}
after(() => { for (const s of servers) { s.closeAllConnections?.(); s.close(); } });
const json = (res, obj, status = 200) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
const b64ok = (call, res) => json(res, { created: 1, data: [{ b64_json: photoPng().toString('base64') }] });

// ---------------------------------------------------------------- Welt im Kleinen
function world(cfgOver = {}, model) {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen-')));
  const sent = [];
  const g = { store, news: [], stocks: new Map(), metaDirty: false };
  const cfg = { bildOn: true, bildFirmSzenen: false, bildNachtVon: 0, bildNachtBis: 0, bildUrl: model?.url ?? '', bildModel: 'qwen-image-2.1', bildKey: 'sk-test-geheim-4711', bildSize: '1024x576', bildPerHour: 30, bildTimeoutSec: 20, bildNews: true, bildCheckModel: '', bildCheckUrl: '', ...cfgOver };
  const gen = new ImageGen({ game: g, cfg: () => cfg, broadcast: (m) => sent.push(m) });
  g.imagegen = gen;
  return { g, gen, cfg, sent, store };
}
let nid = 0;
const item = (o = {}) => ({ id: `sim-${++nid}`, title: `Werk in Wiborien nimmt Betrieb auf (${nid})`, source: 'Wirtschaftsdienst Wiborien', ts: Date.now(), sentiment: 0.3, sectors: ['industry'], ...o });
async function addAndWait(w, n) {
  w.g.news.unshift(n);
  w.gen.onNews(n);
  await w.gen.drain();
  return n;
}

test('Umrechnung: PNG → JPEG 960 × 540, ungültige Dateien abgelehnt; Antwort des Prüfmodells', () => {
  const j = toJpeg(photoPng(1024, 1024));
  const info = inspectImage(j, { maxBytes: 2_000_000 });
  assert.equal(info.mime, 'image/jpeg');
  assert.deepEqual([info.w, info.h], [OUT_W, OUT_H]);
  assert.throws(() => toJpeg(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), /Nur PNG, JPEG oder WebP/);
  assert.throws(() => toJpeg(Buffer.alloc(13 * 1024 * 1024, 1)), /zu groß/);
  assert.throws(() => toJpeg(photoPng(32, 32)), /außerhalb/);
  assert.equal(parseCheck('{"text":false,"logo":false,"flag":false,"realPerson":false,"violence":false,"implausible":false}').ok, true);
  assert.equal(parseCheck('<think>hm</think>```json\n{"text":true,"logo":false,"flag":false,"realPerson":false,"violence":false,"implausible":false}\n```').ok, false);
  assert.match(parseCheck('{"text":true,"logo":false,"flag":true,"realPerson":false,"violence":false,"implausible":false}').reason, /Schrift, Flagge/);
  assert.match(parseCheck('{"text":false,"logo":false,"flag":false,"realPerson":false,"violence":false,"implausible":true}').reason, /räumlich unstimmig/);
  assert.equal(parseCheck('{"text":false,"logo":false,"flag":false,"realPerson":false,"violence":false}').ok, false, 'ohne Plausibilität unvollständig');
  assert.equal(parseCheck('Alles gut').ok, false);
  assert.equal(parseCheck('{"text":false}').ok, false);
});

test('Auftrag mit b64_json: Bild gespeichert, an der Meldung, versandt und ausgeliefert', async () => {
  const m = await mockModel(b64ok);
  const w = world({}, m);
  const n = await addAndWait(w, item());
  assert.match(n.gimg, /^[0-9a-f]{64}\.jpg$/);
  assert.ok(n.gtod);
  assert.equal(w.g.metaDirty, true);
  const msg = w.sent.find((x) => x.type === 'newsImg');
  assert.deepEqual({ ...msg }, { type: 'newsImg', id: n.id, gimg: n.gimg, gtod: n.gtod, gcap: n.gcap ?? null });
  const g0 = m.gens()[0];
  assert.equal(g0.auth, 'Bearer sk-test-geheim-4711');
  assert.equal(g0.body.model, 'qwen-image-2.1');
  assert.equal(g0.body.size, '1024x576');
  assert.equal(g0.body.n, 1);
  assert.equal(g0.body.response_format, 'b64_json');
  assert.ok(g0.body.prompt.endsWith(SUFFIX));
  const data = w.gen.file(n.gimg);
  assert.ok(data);
  assert.equal(inspectImage(data, { maxBytes: 2_000_000 }).w, 960);
  assert.equal(w.gen.file('../../etc/passwd'), null);
  // schon ein Bild: kein zweiter Auftrag
  assert.equal(w.gen.onNews(n), false);
  const v = w.gen.adminView();
  assert.equal(v.gallery[0].status, 'ok');
  assert.equal(v.gallery[0].current, true);
  assert.equal(v.status.stats.ok, 1);
  // ausgeschaltet: kein Auftrag
  w.cfg.bildOn = false;
  assert.equal(w.gen.onNews(item()), false);
  w.cfg.bildOn = true; w.cfg.bildNews = false;
  assert.equal(w.gen.onNews(item()), false);
});

test('Auftrag mit Bildadresse: nur vom selben Rechner wie der Endpunkt', async () => {
  const png = photoPng();
  let foreign = false;
  const m = await mockModel((call, res, port) => {
    if (call.url === '/files/bild.png') { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png); return; }
    const host = foreign ? `http://localhost:${port}` : `http://127.0.0.1:${port}`;
    json(res, { data: [{ url: `${host}/files/bild.png` }] });
  });
  const w = world({}, m);
  const n = await addAndWait(w, item());
  assert.match(n.gimg ?? '', /\.jpg$/);
  assert.ok(m.calls.some((c) => c.url === '/files/bild.png' && c.auth === 'Bearer sk-test-geheim-4711'));
  foreign = true;
  const before = m.calls.filter((c) => c.url === '/files/bild.png').length;
  const n2 = await addAndWait(w, item());
  assert.equal(n2.gimg, undefined);
  assert.equal(m.calls.filter((c) => c.url === '/files/bild.png').length, before, 'fremde Adresse nicht abgerufen');
  assert.match(w.gen.adminView().gallery[0].reason, /fremden Rechners/);
  assert.equal(w.gen.status().breaker.fails, 0, 'ungültige Antwort löst die Sicherung nicht aus');
});

test('Serverfehler und Zeitlimit: Sicherung löst aus, kein Bild, danach keine Anfragen bis zum Ablauf', async () => {
  let mode = '500';
  const m = await mockModel((call, res) => {
    if (mode === '500') return json(res, { error: 'kaputt' }, 500);
    if (mode === 'slow') { setTimeout(() => { try { b64ok(call, res); } catch { /* Verbindung zu */ } }, 2500); return; }
    b64ok(call, res);
  });
  let t = Date.now();
  const w = world({ bildTimeoutSec: 1 }, m);
  w.gen.now = () => t;
  mode = 'slow';
  const n0 = await addAndWait(w, item());
  assert.equal(n0.gimg, undefined);
  assert.match(w.gen.status().stats.lastError, /Zeitlimit/);
  mode = '500';
  for (let i = 1; i < BREAKER_FAILS; i++) assert.equal((await addAndWait(w, item())).gimg, undefined);
  assert.equal(w.gen.status().breaker.open, true);
  assert.match(w.gen.status().stats.lastError, /HTTP 500/);
  const calls = m.gens().length;
  mode = 'ok';
  const n4 = await addAndWait(w, item());
  assert.equal(n4.gimg, undefined, 'bei ausgelöster Sicherung kein Bild');
  assert.equal(m.gens().length, calls, 'bei ausgelöster Sicherung keine Anfrage');
  assert.equal(w.gen.status().stats.breaker, 1);
  t += 61_000;   // Sperrzeit abgelaufen: nächster Versuch
  const n5 = await addAndWait(w, item());
  assert.match(n5.gimg ?? '', /\.jpg$/);
  assert.equal(w.gen.status().breaker.open, false);
  assert.ok(!w.sent.some((x) => x.type === 'newsImg' && x.id === n4.id));
  assert.ok(!JSON.stringify(w.gen.status()).includes('sk-test-geheim-4711'));
});

test('Stundenbudget: höchstens so viele Anfragen je Stunde', async () => {
  const m = await mockModel(b64ok);
  const w = world({ bildPerHour: 2 }, m);
  const list = [item(), item(), item()];
  for (const n of list) { w.g.news.unshift(n); w.gen.onNews(n); }
  await w.gen.drain();
  assert.equal(m.gens().length, 2);
  assert.equal(list.filter((n) => n.gimg).length, 2);
  assert.equal(w.gen.status().stats.budget, 1);
  assert.equal(w.gen.status().usedHour, 2);
});

test('Ungültige und zu große Dateien vom Modell: verworfen, gezeichnetes Bild bleibt', async () => {
  let mode = 'junk';
  const m = await mockModel((call, res) => {
    if (mode === 'junk') return json(res, { data: [{ b64_json: Buffer.from('<html><script>x</script></html>').toString('base64') }] });
    if (mode === 'big') return json(res, { data: [{ b64_json: Buffer.alloc(13 * 1024 * 1024, 7).toString('base64') }] });
    if (mode === 'none') return json(res, { data: [] });
    return json(res, { data: [{ b64_json: zlib.deflateSync(Buffer.alloc(100)).toString('base64') }] });
  });
  const w = world({}, m);
  for (const k of ['junk', 'big', 'none', 'bad']) {
    mode = k;
    const n = await addAndWait(w, item());
    assert.equal(n.gimg, undefined, k);
  }
  const v = w.gen.adminView();
  assert.equal(v.gallery.length, 4);
  assert.ok(v.gallery.every((r) => r.status === 'fehler' && !r.file));
  assert.match(v.gallery.find((r) => /zu groß/.test(r.reason))?.reason ?? '', /zu groß/);
});

test('Prüfmodell: Schrift erkannt → verworfen, ein zweiter Versuch, dann gezeichnetes Bild; sauberes Bild → gespeichert', async () => {
  let verdict = { text: true, logo: false, flag: false, realPerson: false, violence: false, implausible: false };
  const m = await mockModel((call, res) => {
    if (call.url === '/v1/chat/completions') return json(res, { choices: [{ message: { content: JSON.stringify(verdict) } }] });
    b64ok(call, res);
  });
  const w = world({ bildCheckModel: 'qwen-vl' }, m);
  const n = await addAndWait(w, item());
  assert.equal(n.gimg, undefined);
  assert.equal(m.gens().length, 2, 'ein zweiter Versuch');
  assert.equal(m.checks().length, 2);
  assert.notEqual(m.gens()[0].body.prompt, m.gens()[1].body.prompt, 'zweiter Versuch mit anderer Bildaufteilung');
  const ch = m.checks()[0].body;
  assert.equal(ch.model, 'qwen-vl');
  assert.match(ch.messages[1].content[1].image_url.url, /^data:image\/jpeg;base64,/);
  const v = w.gen.adminView();
  assert.deepEqual(v.gallery.map((r) => [r.status, r.checkedBy]), [['verworfen', 'auto'], ['verworfen', 'auto']]);
  assert.match(v.gallery[0].reason, /Schrift/);
  assert.equal(w.gen.status().stats.rejected, 2);
  assert.equal(w.gen.file(`${'0'.repeat(64)}.jpg`), null);
  // unlesbare Antwort ebenfalls verworfen
  verdict = 'kein json';
  assert.equal((await addAndWait(w, item())).gimg, undefined);
  verdict = { text: false, logo: false, flag: false, realPerson: false, violence: false, implausible: false };
  const ok = await addAndWait(w, item());
  assert.match(ok.gimg ?? '', /\.jpg$/);
  assert.equal(w.gen.adminView().gallery[0].checkedBy, 'auto');
});

test('Spielleitung verwirft: Meldung ohne Foto, Versand gimg null, Datei nicht mehr ausgeliefert; neu erzeugen', async () => {
  let hue = 10;
  const m = await mockModel((call, res) => json(res, { data: [{ b64_json: photoPng(1024, 576, hue += 30).toString('base64') }] }));
  const w = world({}, m);
  const n = await addAndWait(w, item());
  const file = n.gimg;
  const row = w.gen.adminView().gallery[0];
  await w.gen.adminAct({ name: 'Adele' }, row.id, 'regen');
  await w.gen.drain();
  assert.notEqual(n.gimg, file, 'neues Bild an der Meldung');
  assert.equal(w.gen.file(file), null, 'ersetztes Bild nicht mehr ausgeliefert');
  assert.equal(m.gens().length, 2);
  const cur = w.gen.adminView().gallery[0];
  assert.equal(cur.current, true);
  assert.equal(cur.variant, 1);
  w.sent.length = 0;
  await w.gen.adminAct({ name: 'Adele' }, cur.id, 'reject', 'Schrift im Bild');
  assert.equal(n.gimg, undefined);
  assert.equal(n.gtod, undefined);
  assert.deepEqual(w.sent, [{ type: 'newsImg', id: n.id, gimg: null }]);
  assert.equal(w.gen.file(`${cur.file}`), null);
  const after = w.gen.adminView().gallery[0];
  assert.deepEqual([after.status, after.checkedBy, after.reason, after.file], ['verworfen', 'admin', 'Schrift im Bild', null]);
  await assert.rejects(() => w.gen.adminAct({ name: 'Adele' }, cur.id, 'reject'), /schon verworfen/);
  const audit = w.store.auditLog(10).map((r) => r.action);
  assert.ok(audit.includes('bildVerworfen') && audit.includes('bildNeu'));
  // Pflege: alte Bilder weg, Meldung verliert ein verschwundenes Bild
  const n2 = await addAndWait(w, item());
  assert.ok(n2.gimg);
  w.gen.now = () => Date.now() + 31 * 86_400_000;
  assert.ok(w.gen.cleanup() >= 1);
  assert.equal(n2.gimg, undefined);
});

test('Beschreibung: nie die Originalschlagzeile des Feeds, nie Namen der echten Welt', async () => {
  // alle Motive mit allen Umgebungen und Tageszeiten bestehen die Prüfung auf echte Namen
  for (const ref of Object.keys(MOTIF_EN)) {
    const [cat, motif] = ref.split(':');
    for (const tod of ['day', 'night', 'rain', 'snow']) {
      const r = promptFor({ cat, motif, tod, bg: 'bankenviertel', framing: 'low', mood: -0.5 });
      assert.equal(realHit(r.prompt), null, `${ref} ${tod}`);
      assert.equal(r.neutral, false);
    }
  }
  // echte Meldung durch das Spiel (wibonews.js schreibt sie um); das Bildmodell bekommt nur Wörter aus dem Szenenplan
  process.env.DATA_DIR ??= fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen-data-'));
  const { Game } = await import('./game.js');
  const { analyze } = await import('./newsanalysis.js');
  const m = await mockModel(b64ok);
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gen-g-'))), now: () => Date.now() });
  const cfg = { bildOn: true, bildFirmSzenen: false, bildUrl: m.url, bildModel: 'qwen-image-2.1', bildKey: '', bildSize: '1024x576', bildPerHour: 30, bildTimeoutSec: 20, bildNews: true };
  g.imagegen = new ImageGen({ game: g, cfg: () => cfg, broadcast: () => {} });
  const titles = ['Siemens-Chef Roland Busch kündigt Stellenabbau in Erlangen an', 'Lufthansa streicht wegen Streik Hunderte Flüge in Frankfurt', 'Bundesbank: Inflation in Deutschland sinkt deutlich'];
  for (const [i, title] of titles.entries()) {
    const a = analyze(title);
    g.addNews({ id: `https://example.org/z${i}`, title, source: 'tagesschau – Wirtschaft', url: `https://example.org/z${i}`, real: true, weight: 1, sentiment: a.sentiment, sectors: a.sectors, ts: Date.now(), analysis: a });
  }
  g.addNews({ id: 'sim-x1', title: 'Rotenmoor Stahl AG meldet Rekordauftrag aus Nordhafen', source: 'Wirtschaftsdienst Wiborien', ts: Date.now(), sentiment: 0.5, sectors: ['industry'] });
  await g.imagegen.drain();
  const prompts = m.gens().map((c) => c.body.prompt);
  assert.ok(g.news.some((n) => n.real && n.gimg), 'eine echte Meldung (Wiborien-Fassung) bekam ein Bild');
  assert.ok(prompts.length >= 2);
  const words = ['Siemens', 'Busch', 'Erlangen', 'Lufthansa', 'Frankfurt', 'Bundesbank', 'Deutschland', 'Inflation', 'Rotenmoor', 'Nordhafen', 'Wiborien', 'Stahl AG', 'Rekordauftrag', 'tagesschau', 'example.org'];
  for (const p of prompts) {
    for (const wd of words) assert.ok(!p.toLowerCase().includes(wd.toLowerCase()), `„${wd}“ in der Beschreibung: ${p}`);
    assert.equal(realHit(p), null);
    for (const n of g.news) assert.ok(!p.includes(n.title));
  }
  for (const n of g.news) if (n.gimg) assert.match(n.gimg, /^[0-9a-f]{64}\.jpg$/);
  // Speichern und Laden: gimg bleibt an der Meldung
  const withImg = g.news.find((n) => n.gimg);
  assert.ok(withImg);
  const snap = JSON.parse(JSON.stringify(g.metaSnapshot({ split: true })));
  assert.equal(snap.core.news.find((n) => n.id === withImg.id)?.gimg, withImg.gimg);
  // Plan wie im Spiel (Variante 0) – auch ohne Werte
  assert.ok(newsPlanFor({ id: 'x', title: 'Hochwasser' }, null).motif);
});

test('Server: Schlüssel in keiner Admin-Antwort, keinem Protokoll, keinem Diagnose-Export; Testbild und Auslieferung', { timeout: 90_000 }, async () => {
  const KEY = 'sk-Bildmodell-Geheim-98765';
  const m = await mockModel(b64ok);
  const PORT = await freePort();
  const BASE = `http://127.0.0.1:${PORT}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gens-'));
  let log = '';
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(SRC, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'testcode', UPDATE_CHECK: 'off', NEWS: 'off',
      IMAGE_LLM_URL: m.url, IMAGE_LLM_KEY: KEY, IMAGE_LLM_MODEL: 'qwen-image-2.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', (d) => { log += d; });
  proc.stderr.on('data', (d) => { log += d; });
  try {
    let up = false;
    for (let i = 0; i < 150 && !up; i++) { try { up = (await fetch(`${BASE}/api/health`)).ok; } catch { /* startet */ } if (!up) await sleep(100); }
    assert.ok(up, 'Server startet');
    const call = async (url, { method = 'GET', body, token } = {}) => {
      const r = await fetch(BASE + url, { method, headers: { origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const buf = Buffer.from(await r.arrayBuffer());
      return { status: r.status, buf, text: buf.toString('utf8'), headers: r.headers };
    };
    const reg = JSON.parse((await call('/api/register', { method: 'POST', body: { name: 'Adele', password: 'geheim123' } })).text);
    const token = reg.token;
    assert.equal((await call('/api/action/claimAdmin', { method: 'POST', token, body: { code: 'testcode' } })).status, 200);
    const seen = [];
    const set = await call('/api/admin/settings', { token });
    assert.equal(set.status, 200);
    seen.push(set.text);
    const sv = JSON.parse(set.text);
    assert.equal(sv.values.news.bildOn, true);
    assert.equal(sv.values.news.bildKey, '••••••');
    assert.equal(sv.schema.news.bildKey.group, 'Bildmodell');
    // Testbild
    const t = await call('/api/admin/imagegen/test', { method: 'POST', token, body: {} });
    seen.push(t.text);
    const tr = JSON.parse(t.text);
    assert.equal(tr.ok, true, t.text);
    assert.ok(Number.isFinite(tr.ms));
    assert.equal(m.gens().at(-1).auth, `Bearer ${KEY}`, 'Schlüssel geht ans Bildmodell');
    const img = await call(`/img/gen/${tr.file}`);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('content-type'), 'image/jpeg');
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
    assert.equal((await call(`/img/gen/${'a'.repeat(64)}.jpg`)).status, 404);
    assert.equal((await call('/api/admin/imagegen')).status, 401);
    const view = await call('/api/admin/imagegen', { token });
    seen.push(view.text);
    const vv = JSON.parse(view.text);
    assert.equal(vv.gallery[0].kind, 'test');
    assert.equal(vv.status.configured, true);
    // Einstellungen speichern mit maskiertem Schlüssel: Schlüssel bleibt
    const put = await call('/api/admin/settings', { method: 'PUT', token, body: { news: { bildKey: '••••••', bildPerHour: 12 } } });
    seen.push(put.text);
    assert.equal(put.status, 200);
    await call('/api/admin/imagegen/test', { method: 'POST', token, body: {} });
    assert.equal(m.gens().at(-1).auth, `Bearer ${KEY}`);
    const diag = await call('/api/admin/diagnose', { token });
    assert.equal(diag.status, 200);
    const dj = zlib.gunzipSync(diag.buf).toString('utf8');
    seen.push(dj);
    assert.match(dj, /bildmodell/);
    const kurz = await call('/api/admin/diagnose?format=kurz', { token });
    seen.push(kurz.text);
    for (const s of seen) assert.ok(!s.includes(KEY), 'Schlüssel in einer Antwort');
    assert.ok(!dj.includes(m.url), 'Endpunkt nicht im Diagnose-Export');
    await sleep(200);
    assert.ok(!log.includes(KEY), 'Schlüssel im Protokoll');
    const settingsFile = fs.readFileSync(path.join(dir, 'settings.json'), 'utf8');
    assert.ok(JSON.parse(settingsFile).news.bildPerHour === 12);
  } finally {
    proc.kill();
    await new Promise((r) => proc.once('exit', r));
  }
});
