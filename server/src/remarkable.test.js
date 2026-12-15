// reMarkable: Verschlüsselung der Zugangsdaten, Aufruf von rmapi (Ersatzprogramm test/fake-rmapi.mjs), Kopplung und
// Entkopplung, Token nie im Klartext (Datenbank, Protokoll, Diagnose, Admin-Ansicht), Warteschlange mit Wiederholung und
// „Kopplung abgelaufen“ im Posteingang, Zeitplan, PDF (gültig, durchsuchbarer Text, Größe), Battles im Kalender-Abo,
// Vorschau-Adresse nur einmal gültig – am echten Server ohne Netz zur reMarkable-Cloud (Anmeldedienst im Test nachgebaut).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import zlib from 'node:zlib';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { freePort } from '../test/freeport.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm-'));
const SRC = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(SRC, '..', 'test', 'fake-rmapi.mjs');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const SB = await import('./secretbox.js');
const RM = await import('./remarkable/rmapi.js');
const { Remarkable, defaultPrefs, cleanPrefs, docName, BACKOFF_MS } = await import('./remarkable/service.js');
const K = await import('./remarkable/kurier.js');
const P = await import('./remarkable/pdf.js');
const C = await import('./calfeed.js');
const { buildDiagnose } = await import('./diagnose.js');
await import('./diagsections.js');

settings.news.enabled = false;
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rmt-'));
const envFor = (extra = {}) => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'), ...extra,
});
const calls = (env) => { try { return fs.readFileSync(env.RMAPI_FAKE_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
const cloud = (env) => { try { return JSON.parse(fs.readFileSync(`${env.RMAPI_FAKE_LOG}.cloud.json`, 'utf8')).docs; } catch { return []; } };
/** Anmeldedienst der reMarkable-Cloud nachgebaut (fetch-Ersatz) */
const fakeFetch = (seen = []) => async (url, o) => {
  seen.push({ url, body: JSON.parse(o.body), headers: o.headers });
  const body = JSON.parse(o.body);
  if (body.code !== 'abcd2345') return new Response('invalid code', { status: 400 });
  return new Response(TOKEN, { status: 200 });
};
/** kleines gültiges PDF für Versandtests (die echte Ausgabe prüft ein eigener Test) */
const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

/** Konsole mitschneiden: darf das Token nie enthalten */
const logged = [];
for (const k of ['log', 'warn', 'error', 'info']) {
  const orig = console[k];
  console[k] = (...a) => { logged.push(a.map((x) => (x instanceof Error ? `${x.message}\n${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); return orig.apply(console, a); };
}

async function world(t0 = Date.UTC(2026, 11, 15, 7, 31)) {
  const dir = fs.mkdtempSync(path.join(TMP, 'g-'));
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!', email: 'rita@example.org' })).player;
  const b = (await g.register({ name: 'Bodo Blatt', password: 'GeheimesPasswort99!', email: 'bodo@example.org' })).player;
  return { g, store, a, b, clock, dir };
}

// ================================================================ Bausteine
test('secretbox: verschlüsselt mit Zweck und Besitzer, falscher Schlüssel/Besitzer ergibt nichts, ohne Schlüssel kein Klartext', () => {
  const env = { WIBOSIM_SECRET_KEY: KEY };
  assert.equal(SB.secretReady(env), true);
  assert.equal(SB.secretReady({ WIBOSIM_SECRET_KEY: 'zu-kurz' }), false);
  const box = SB.seal('remarkable', 'p1', TOKEN, env);
  assert.ok(!JSON.stringify(box).includes(TOKEN.slice(0, 20)));
  assert.equal(box.k, SB.keyId(env));
  assert.equal(SB.open('remarkable', 'p1', box, env), TOKEN);
  assert.equal(SB.open('remarkable', 'p2', box, env), null, 'anderer Besitzer');
  assert.equal(SB.open('anderes', 'p1', box, env), null, 'anderer Zweck');
  assert.equal(SB.open('remarkable', 'p1', box, { WIBOSIM_SECRET_KEY: `${KEY}x` }), null, 'anderer Schlüssel');
  assert.equal(SB.open('remarkable', 'p1', { ...box, ct: box.ct.slice(0, -2) + 'AA' }, env), null, 'verändert');
  assert.throws(() => SB.seal('remarkable', 'p1', TOKEN, {}), /nicht eingerichtet/);
  assert.notDeepEqual(SB.seal('remarkable', 'p1', TOKEN, env).iv, box.iv, 'jedes Mal neuer IV');
});

test('rmapi: Konfiguration, Einmalcode tauschen, Fehlertexte bereinigt', async () => {
  const conf = RM.configText({ devicetoken: TOKEN });
  assert.deepEqual(RM.parseConfig(conf), { devicetoken: TOKEN, usertoken: '' });
  const seen = [];
  assert.equal(await RM.exchangeCode(' ABCD2345 ', { fetch: fakeFetch(seen), env: {} }), TOKEN);
  assert.equal(seen[0].url, `${RM.DEFAULT_AUTH_HOST}/token/json/2/device/new`);
  assert.equal(seen[0].body.code, 'abcd2345');
  assert.equal(seen[0].body.deviceDesc, 'desktop-linux');
  assert.match(seen[0].body.deviceID, /^[0-9a-f-]{36}$/);
  assert.equal(seen[0].headers.authorization, 'Bearer');
  await assert.rejects(RM.exchangeCode('zzzz9999', { fetch: fakeFetch(), env: {} }), (e) => e.kind === 'code');
  await assert.rejects(RM.exchangeCode('kurz', { fetch: fakeFetch(), env: {} }), (e) => e.kind === 'code');
  await assert.rejects(RM.exchangeCode('abcd2345', { fetch: async () => { throw new TypeError('fetch failed'); }, env: {} }), (e) => e.kind === 'netz');
  await assert.rejects(RM.exchangeCode('abcd2345', { fetch: async () => new Response('<html>', { status: 200 }), env: {} }), (e) => e.kind === 'fehler');
  assert.equal(RM.authHost({ RMAPI_AUTH: 'http://127.0.0.1:9' }), 'http://127.0.0.1:9');
  const s = RM.scrub(`Error: token ${TOKEN} in /tmp/wibo-rm-abc/rmapi.conf`);
  assert.ok(!s.includes(TOKEN) && !s.includes('/tmp/'), s);
  assert.equal(RM.classify('Error: missing token, not asking, aborting'), 'abgelaufen');
  assert.equal(RM.classify('dial tcp: lookup x: no such host'), 'netz');
  assert.equal(RM.classify('', { killed: true }), 'zeit');
});

test('rmapi: Aufruf mit privatem Ordner (0700/0600), danach gelöscht; kein Server-Geheimnis in der Umgebung; Fehlerarten', async () => {
  const env = envFor();
  const base = fs.mkdtempSync(path.join(TMP, 'run-'));
  const r = await RM.runRmapi({ bin: FAKE, config: RM.configText({ devicetoken: TOKEN }), args: ['mkdir', '/WiBoSim'], env, tmpBase: base });
  assert.match(r.config, /usertoken: "fake-user-/, 'erneuerte Konfiguration zurück');
  const c = calls(env);
  assert.equal(c.length, 1);
  assert.deepEqual(c[0].flags, ['-ni']);
  assert.equal(c[0].hasDevice, true);
  assert.equal(c[0].confMode, '600');
  assert.equal(c[0].dirMode, '700');
  assert.equal(c[0].home, true, 'HOME im privaten Ordner');
  assert.deepEqual(c[0].leaked, [], 'WIBOSIM_SECRET_KEY nicht an rmapi');
  assert.deepEqual(fs.readdirSync(base), [], 'Arbeitsordner gelöscht');
  // abgelaufen: rmapi leert das Token und bricht ab
  await assert.rejects(RM.runRmapi({ bin: FAKE, config: RM.configText({ devicetoken: TOKEN }), args: ['ls', '/'], env: { ...env, RMAPI_FAKE_MODE: 'expired' }, tmpBase: base }),
    (e) => e.kind === 'abgelaufen' && !String(e.message + e.detail).includes(TOKEN));
  await assert.rejects(RM.runRmapi({ bin: FAKE, config: RM.configText({ devicetoken: TOKEN }), args: ['ls', '/'], env: { ...env, RMAPI_FAKE_MODE: 'netz' }, tmpBase: base }), (e) => e.kind === 'netz');
  await assert.rejects(RM.runRmapi({ bin: FAKE, config: RM.configText({ devicetoken: TOKEN }), args: ['ls', '/'], env: { ...env, RMAPI_FAKE_MODE: 'slow' }, timeoutMs: 600, tmpBase: base }), (e) => e.kind === 'zeit');
  await assert.rejects(RM.runRmapi({ bin: path.join(base, 'fehlt'), config: '', args: ['ls'], env, tmpBase: base }), (e) => e.kind === 'fehlt');
  assert.deepEqual(fs.readdirSync(base), [], 'auch nach Fehlern nichts liegen geblieben');
});

test('Einstellungen: Vorgaben (30 min vor Eröffnung), Prüfung', () => {
  const d = defaultPrefs({ openTime: '09:00' });
  assert.deepEqual(d.kurier, { on: true, time: '08:30' });
  assert.equal(d.keep, 7);
  assert.equal(d.dev, 'move');
  const x = cleanPrefs({ kurier: { on: false, time: '07:45' }, dev: 'rm2', keep: 3 }, d);
  assert.deepEqual([x.kurier.on, x.kurier.time, x.dev, x.keep, x.woche.on], [false, '07:45', 'rm2', 3, true]);
  assert.throws(() => cleanPrefs({ kurier: { time: '25:00' } }, d), /HH:MM/);
  assert.throws(() => cleanPrefs({ dev: 'kindle' }, d), /Gerät/);
  assert.throws(() => cleanPrefs({ keep: 0 }, d), /Aufbewahren/);
});

// ================================================================ Dienst
test('Kopplung, Versand mit Aufräumen, Token nie im Klartext (Datenbank, Ansicht, Admin, Diagnose, Protokoll), Entkopplung', async () => {
  const { g, store, a, dir } = await world();
  const env = envFor();
  const wdir = fs.mkdtempSync(path.join(TMP, 'w-'));
  const rm = new Remarkable(g, { store, env, fetch: fakeFetch(), playerGapMs: 0, tmpBase: wdir, render: async (p, kind, dev, key) => ({ pdf: tinyPdf, name: docName[kind](key) }) });
  assert.equal(rm.view(a).available, true);
  assert.equal(rm.view(a).paired, false);
  await assert.rejects(rm.pair(a, 'falsch99'), /ungültig/);
  const v = await rm.pair(a, 'ABCD2345');
  assert.equal(v.paired, true);
  assert.equal(v.state, 'ok');
  assert.equal(v.prefs.kurier.time, '08:30');
  // vorher 9 alte Ausgaben und ein fremdes Dokument in der „Cloud“
  const docs = [{ path: '/WiBoSim', type: 'CollectionType' }, { path: '/WiBoSim/Meine Notizen', type: 'DocumentType' }];
  for (let d = 1; d <= 9; d++) docs.push({ path: `/WiBoSim/Wiborischer Kurier 2026-12-0${d}`, type: 'DocumentType' });
  fs.writeFileSync(`${env.RMAPI_FAKE_LOG}.cloud.json`, JSON.stringify({ docs }));
  rm.test(a);
  assert.throws(() => rm.test(a), /Minute/, 'Testversand gedrosselt');
  await rm.drain();
  const c = calls(env);
  assert.deepEqual(c.map((x) => x.args[0]), ['mkdir', 'put', 'ls', 'rm', 'rm', 'rm']);
  assert.ok(c[1].args.includes('--force'));
  assert.ok(c.every((x) => x.flags.includes('-ni')));
  assert.deepEqual(c[2].flags, ['-ni', '-json']);
  assert.deepEqual(fs.readdirSync(wdir), [], 'privater Arbeitsordner nach dem Auftrag gelöscht');
  assert.equal(new Set(c.map((x) => x.args.join(' '))).size, c.length);
  const names = cloud(env).map((d) => d.path).sort();
  assert.ok(names.includes('/WiBoSim/Meine Notizen'), 'fremdes Dokument bleibt');
  assert.ok(names.includes('/WiBoSim/Wiborischer Kurier 2026-12-15'), 'neue Ausgabe da');
  assert.equal(names.filter((n) => n.startsWith('/WiBoSim/Wiborischer Kurier')).length, 7, 'nur die letzten 7');
  assert.ok(!names.includes('/WiBoSim/Wiborischer Kurier 2026-12-01'));
  const v2 = rm.view(a);
  assert.equal(v2.sent.test, true);
  assert.equal(v2.last.kurier, undefined, 'Testversand zählt nicht als Morgenausgabe');
  // kein Klartext: Datenbank (auch die Datei), Ansicht, Admin, Diagnose
  const row = store.db.prepare('SELECT data FROM remarkable WHERE player = ?').get(a.id);
  assert.ok(row && !row.data.includes(TOKEN) && !row.data.includes('fake-user-'), 'Datenbank nur verschlüsselt');
  const rec = JSON.parse(row.data);
  assert.match(SB.open('remarkable', a.id, rec.box, env), /usertoken: "fake-user-/, 'erneuertes Nutzer-Token verschlüsselt übernommen');
  store.db.exec('PRAGMA wal_checkpoint(FULL)');
  for (const f of fs.readdirSync(dir)) {
    const st = fs.statSync(path.join(dir, f));
    if (st.isFile()) assert.ok(!fs.readFileSync(path.join(dir, f)).includes(Buffer.from(TOKEN.slice(-30))), `Token im Klartext in ${f}`);
  }
  for (const x of [rm.view(a), rm.adminView(), rm.diag()]) assert.ok(!JSON.stringify(x).includes(TOKEN.slice(-30)) && !JSON.stringify(x).includes('"box"'));
  const ad = rm.adminView();
  assert.equal(ad.kopplungen, 1);
  assert.equal(ad.seitStart.versendet, 1);
  const { data } = buildDiagnose({ g, ctx: { store, remarkable: rm }, settings });
  const dj = JSON.stringify(data);
  assert.ok(dj.includes('"remarkable"') && !dj.includes(TOKEN.slice(-30)) && !dj.includes(rec.box.ct), 'Diagnose ohne Token');
  // Entkoppeln: Zeile weg, Aufträge weg
  rm.enqueue(a.id, 'woche');
  assert.equal(rm.unpair(a), true);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM remarkable').get().n, 0);
  assert.equal(rm.queue.length, 0);
  assert.equal(rm.view(a).paired, false);
  assert.throws(() => rm.test(a), /koppeln/);
  // neuer Dienst (Neustart) liest nichts Altes
  assert.equal(new Remarkable(g, { store, env }).recs.size, 0);
  assert.ok(!logged.join('\n').includes(TOKEN.slice(-30)), 'Token nie im Protokoll');
  store.close?.();
});

test('Warteschlange: Wiederholung mit Wartezeit, aufgeben; abgelaufene Kopplung meldet sich einmal im Posteingang', async () => {
  const { g, store, a, b } = await world();
  const env = envFor({ RMAPI_FAKE_MODE: 'netz' });
  const rm = new Remarkable(g, { store, env, fetch: fakeFetch(), playerGapMs: 0, tmpBase: fs.mkdtempSync(path.join(TMP, 'w-')), render: async (p, kind, dev, key) => ({ pdf: tinyPdf, name: docName[kind](key) }) });
  await rm.pair(a, 'abcd2345');
  await rm.pair(b, 'abcd2345');
  assert.equal(rm.enqueue(a.id, 'kurier'), true);
  assert.equal(rm.enqueue(a.id, 'kurier'), false, 'je Spieler und Art nur ein Auftrag');
  await rm.drain();
  assert.equal(rm.queue.length, 1, 'wartet auf neuen Versuch');
  assert.equal(rm.queue[0].tries, 1);
  assert.ok(rm.queue[0].notBefore - Date.now() > BACKOFF_MS[0] - 5000);
  assert.equal(rm.view(a).pending[0].tries, 1);
  await rm.drain();
  assert.equal(calls(env).length, 1, 'nicht vor Ablauf der Wartezeit');
  for (let i = 0; i < BACKOFF_MS.length; i++) { rm.queue[0].notBefore = 0; await rm.drain(); }
  assert.equal(rm.queue.length, 0, 'nach dem letzten Versuch aufgegeben');
  assert.equal(rm.stats.aufgegeben, 1);
  assert.equal(rm.view(a).state, 'fehler');
  assert.equal(rm.view(a).last.kurier, '2026-12-15', 'Termin gilt als erledigt');
  assert.equal(rm.view(a).lastError.kind, 'netz');
  // läuft wieder: Zustand ok
  env.RMAPI_FAKE_MODE = 'ok';
  rm.enqueue(a.id, 'woche');
  await rm.drain();
  assert.equal(rm.view(a).state, 'ok');
  // abgelaufen: Zustand, Posteingang (einmal), Aufträge des Spielers weg, andere Spieler unberührt
  env.RMAPI_FAKE_MODE = 'expired';
  const inbox0 = (a.inbox ?? []).length;
  rm.enqueue(a.id, 'kurier', { key: 'x1' });
  rm.enqueue(a.id, 'woche', { key: 'x2' });
  rm.enqueue(b.id, 'kurier', { key: 'x3' });
  await rm.pump();
  assert.equal(rm.view(a).state, 'abgelaufen');
  assert.equal(rm.queue.filter((j) => j.pid === a.id).length, 0);
  assert.equal(rm.queue.filter((j) => j.pid === b.id).length, 1);
  assert.equal(a.inbox.length, inbox0 + 1);
  assert.match(a.inbox[0].title, /Kopplung abgelaufen/);
  assert.ok(!a.inbox[0].text.includes(TOKEN.slice(-20)));
  rm.recs.get(a.id).state = 'abgelaufen';
  rm.enqueue(a.id, 'kurier', { key: 'x4' });
  await rm.drain();
  assert.equal(a.inbox.length, inbox0 + 1, 'nur einmal gemeldet');
  assert.throws(() => rm.test(a), /abgelaufen/);
  assert.equal(rm.adminView().abgelaufen, 2);
  // neu koppeln heilt
  env.RMAPI_FAKE_MODE = 'ok';
  await rm.pair(a, 'abcd2345');
  assert.equal(rm.view(a).state, 'ok');
  // Schlüssel gewechselt: Eintrag nicht mehr lesbar → wie abgelaufen
  const env2 = { ...env, WIBOSIM_SECRET_KEY: `${KEY}-neu` };
  const rm2 = new Remarkable(g, { store, env: env2, playerGapMs: 0, render: async () => ({ pdf: tinyPdf, name: 'x' }) });
  rm2.enqueue(a.id, 'kurier');
  await rm2.drain();
  assert.equal(rm2.view(a).state, 'abgelaufen');
  assert.ok(!logged.join('\n').includes(TOKEN.slice(-30)));
  store.close?.();
});

test('Zeitplan: Morgenausgabe an Handelstagen zur gewählten Zeit, Wochenplan montags, kein doppelter Versand, Nachholfenster', async () => {
  const { g, store, a } = await world();
  const env = envFor();
  const rm = new Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => ({ openTime: '09:00', timezone: 'Europe/Berlin' }), playerGapMs: 0, render: async (p, kind, dev, key) => ({ pdf: tinyPdf, name: docName[kind](key) }) });
  await rm.pair(a, 'abcd2345');
  const pend = () => [...(rm.busy ? [rm.busy] : []), ...rm.queue];
  const berlin = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 1, mm);   // Dezember: UTC+1
  rm.tick(berlin(2026, 12, 15, 8, 29));
  assert.equal(pend().length, 0, 'vor 08:30 nichts');
  rm.tick(berlin(2026, 12, 15, 8, 30));
  await rm.drain();
  assert.equal(rm.view(a).last.kurier, '2026-12-15');
  rm.tick(berlin(2026, 12, 15, 8, 45));
  assert.equal(pend().length, 0, 'nicht doppelt');
  rm.tick(berlin(2026, 12, 19, 8, 31));
  assert.equal(pend().length, 0, 'Samstag: kein Handelstag');
  rm.tick(berlin(2026, 12, 16, 12, 0));
  assert.equal(pend().length, 0, 'mehr als 3 h zu spät: ausgelassen');
  rm.tick(berlin(2026, 12, 21, 7, 0));   // Montag
  assert.deepEqual(pend().map((j) => [j.kind, j.key]), [['woche', '2026-KW52']]);
  await rm.drain();
  assert.ok(cloud(env).some((d) => d.path === '/WiBoSim/Wochenplan 2026-KW52'));
  rm.setPrefs(a, { kurier: { on: false } });
  rm.tick(berlin(2026, 12, 22, 8, 31));
  assert.equal(pend().length, 0, 'ausgeschaltet');
  assert.equal(rm.editionKey('woche', berlin(2026, 12, 30, 9, 0)), '2026-KW53');
  assert.equal(rm.editionKey('woche', berlin(2025, 12, 31, 9, 0)), '2026-KW01', 'ISO-Jahr');
  // gelöschtes Konto: Eintrag verschwindet
  g.players.delete(a.id);
  rm.tick(berlin(2026, 12, 23, 8, 31));
  assert.equal(rm.recs.size, 0);
  store.close?.();
});

// ================================================================ Ausgaben
/** Text aus einem PDF (pdfkit: Schriften mit ToUnicode, Inhalte FlateDecode, Text als Hex in TJ/Tj) */
function pdfText(buf) {
  const s = buf.toString('latin1');
  const objs = new Map();
  for (const m of s.matchAll(/(\d+) 0 obj\s*([\s\S]*?)endobj/g)) {
    let body = m[2], stream = null;
    const sm = /stream\r?\n/.exec(body);
    if (sm) {
      const dict = body.slice(0, sm.index);
      const len = Number(/\/Length (\d+)/.exec(dict)?.[1]);
      const start = m.index + m[0].indexOf(m[2]) + sm.index + sm[0].length;
      let raw = buf.subarray(start, start + len);
      if (/FlateDecode/.test(dict)) raw = zlib.inflateSync(raw);
      stream = raw.toString('latin1'); body = dict;
    }
    objs.set(m[1], { dict: body, stream });
  }
  const hex = (h) => { let o = ''; for (let i = 0; i < h.length; i += 4) o += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return o; };
  const cmap = (id) => {
    const t = objs.get(id)?.stream ?? '';
    const map = new Map();
    for (const b of t.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const x of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) map.set(parseInt(x[1], 16), hex(x[2]));
    for (const b of t.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
      for (const x of b[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(\[[^\]]*\]|<[0-9a-fA-F]+>)/g)) {
        const lo = parseInt(x[1], 16), hi = parseInt(x[2], 16);
        if (x[3].startsWith('[')) [...x[3].matchAll(/<([0-9a-fA-F]+)>/g)].forEach((y, i) => map.set(lo + i, hex(y[1])));
        else { const b0 = parseInt(x[3].slice(1, -1), 16); for (let c = lo; c <= hi; c++) map.set(c, String.fromCodePoint(b0 + c - lo)); }
      }
    }
    return map;
  };
  const pages = [];
  for (const [, o] of objs) {
    if (!/\/Type \/Page\b/.test(o.dict)) continue;
    let res = o.dict;
    const rr = /\/Resources (\d+) 0 R/.exec(res);
    if (rr) res = objs.get(rr[1]).dict;
    const fonts = {};
    for (const f of (/\/Font\s*<<([\s\S]*?)>>/.exec(res)?.[1] ?? '').matchAll(/\/([\w-]+) (\d+) 0 R/g)) {
      const tu = /\/ToUnicode (\d+) 0 R/.exec(objs.get(f[2])?.dict ?? '')?.[1];
      fonts[f[1]] = tu ? cmap(tu) : new Map();
    }
    let text = '', cur = null;
    const st = objs.get(/\/Contents (\d+) 0 R/.exec(o.dict)?.[1])?.stream ?? '';
    for (const t of st.matchAll(/\/([\w-]+) [\d.]+ Tf|\[([^\]]*)\] TJ|<([0-9a-fA-F]*)> Tj|(ET)/g)) {
      if (t[1]) cur = fonts[t[1]];
      else if (t[4]) text += '\n';
      else {
        const parts = t[2] !== undefined ? [...t[2].matchAll(/<([0-9a-fA-F]*)>|(-?[\d.]+)/g)] : [[null, t[3]]];
        for (const h of parts) {
          if (h[1] === undefined) { if (h[2] && Number(h[2]) < -200) text += ' '; continue; }
          for (let i = 0; i < h[1].length; i += 4) text += cur?.get(parseInt(h[1].slice(i, i + 4), 16)) ?? '?';
        }
      }
    }
    pages.push(text);
  }
  return pages;
}

test('Morgenausgabe als PDF: gültig, durchsuchbarer Text, Lesezeichen, unter 3 MB; alle Geräte; Wochenplan', { timeout: 120_000 }, async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const { g, store, a } = await world(Date.now() - 2 * 86_400_000);
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  a.watch = syms.slice(3, 7);
  for (let i = 0; i < 1200; i++) { g.clock.now(); g.tick(); if (i === 100) { try { g.placeOrder(a, { symbol: syms[0], side: 'buy', type: 'market', qty: 5 }); } catch { /* Markt zu */ } } }
  const m = K.kurierModel(g, a, { snap: K.whySnapshot(g, syms) });
  assert.equal(m.name, 'Wiborischer Kurier');
  assert.ok(m.depot && m.termine);
  // ohne Bilder (Szenenbilder im Test aus) und mit einem Testbild
  // Testbild (Farbverlauf) als JPEG wie aus der Bildpipeline
  const { colorJpeg } = await import('./eink/colorjob.js');
  const W = 400, H = 250, px = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { px[i * 4] = (i % W) * 255 / W; px[i * 4 + 1] = 120; px[i * 4 + 2] = Math.floor(i / W) * 255 / H; px[i * 4 + 3] = 255; }
  const jpg = colorJpeg(px, W, H, 80);
  assert.deepEqual([...jpg.subarray(0, 2)], [0xff, 0xd8]);
  for (const dev of P.DEVICE_IDS) {
    const imgs = {};
    if (jpg) for (const x of P.kurierImages(m, dev)) imgs[x.key] = jpg;
    const r = await P.kurierPdf(m, { dev, imgs });
    assert.equal(r.pdf.subarray(0, 5).toString(), '%PDF-', dev);
    assert.ok(r.pdf.subarray(-6).toString().includes('%%EOF'), dev);
    assert.ok(r.pdf.length < 3 * 1024 * 1024, `${dev}: ${r.pdf.length} Byte`);
    assert.ok(r.pages >= 2, dev);
    const pages = pdfText(r.pdf);
    assert.equal(pages.length, r.pages);
    const all = pages.join('\n');
    assert.match(all, /Wiborischer Kurier/);
    assert.match(all, /Dein Depot/);
    assert.match(all, /Termine/);
    assert.match(all, /Rita Remark/);
    assert.match(all, /Seite 2/);
    assert.ok(!all.includes('?'.repeat(3)), 'alle Zeichen zuordenbar');
    assert.ok(/\/Outlines/.test(r.pdf.toString('latin1')), 'Lesezeichen');
    const [w, h] = P.pageSize(dev);
    const mb = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(r.pdf.toString('latin1'));
    assert.ok(mb && Math.abs(mb[1] - w) < 0.01 && Math.abs(mb[2] - h) < 0.01, `${dev}: Seitengröße ${mb?.[1]}×${mb?.[2]}`);
  }
  const w = K.wochenplanModel(g, a);
  assert.equal(w.days.length, 7);
  const r = await P.wochenplanPdf(w, { dev: 'move' });
  assert.equal(r.pdf.subarray(0, 5).toString(), '%PDF-');
  assert.match(pdfText(r.pdf).join('\n'), /Wochenplan[\s\S]*Montag/);
  store.close?.();
});

test('Kalender-Abo: Wertung eigener Battles als Termin (Gruppe battle), gültiges iCal; Schlüssel widerrufbar', async () => {
  const { g, store, a, b } = await world(Date.now());
  const now = g.clock.now();
  g.bat.list.unshift({ id: 'bt1', a: a.id, b: b.id, aName: 'Rita Remark', bName: 'Bodo Blatt', modeName: 'Rendite', status: 'running', startedAt: now, endsAt: now + 3_600_000, durationMin: 60 });
  try {
    const items = C.battleItems(g, a);
    assert.equal(items.length, 1);
    assert.match(items[0].title, /Battle-Wertung gegen Bodo Blatt/);
    assert.equal(C.battleItems(g, { id: 'fremd' }).length, 0);
    const cf = new C.CalFeed(g, { secret: Buffer.alloc(32, 7) });
    const tok = cf.create(a);
    const body = cf.feed(a, { arten: 'battle' }, 'https://spiel.example').body;
    assert.match(body, /BEGIN:VCALENDAR\r\n/);
    assert.match(body, /SUMMARY:WiBoSim: Battle-Wertung gegen Bodo Blatt/);
    assert.match(body, /CATEGORIES:WiBoSim,Battle/);
    assert.match(body, /URL:https:\/\/spiel\.example\/#battles/);
    assert.ok(body.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
    assert.equal(body.match(/BEGIN:VEVENT/g)?.length, body.match(/END:VEVENT/g)?.length);
    const only = cf.feed(a, { arten: 'zahlen' }, '').body;
    assert.ok(!only.includes('Battle-Wertung'), 'Gruppe abwählbar');
    assert.ok(C.GROUPS.battle && C.DEFAULT_GROUPS.includes('battle'));
    // widerrufen, erneuern
    assert.equal(cf.find(tok), a);
    const tok2 = cf.create(a);
    assert.equal(cf.find(tok), null);
    assert.equal(cf.revoke(a), true);
    assert.equal(cf.find(tok2), null);
  } finally { g.bat.list.shift(); }
  store.close?.();
});

// ================================================================ am echten Server
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc, authSrv, out = '';
const AUTH_PORT = await freePort();
const SRV_ENV = envFor({ RMAPI_AUTH: `http://127.0.0.1:${AUTH_PORT}` });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (url, { method = 'GET', body, token } = {}) => {
  const h = { origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) };
  const r = await fetch(BASE + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null; try { json = JSON.parse(buf.toString()); } catch { /* PDF */ }
  return { status: r.status, buf, body: json, headers: r.headers };
};
let DATA;

before(async () => {
  authSrv = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      const j = JSON.parse(b || '{}');
      if (req.url !== '/token/json/2/device/new' || j.code !== 'abcd2345') { res.writeHead(400); res.end('bad'); return; }
      res.writeHead(200, { 'content-type': 'text/plain' }); res.end(TOKEN);
    });
  }).listen(AUTH_PORT, '127.0.0.1');
  DATA = fs.mkdtempSync(path.join(TMP, 'srv-'));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(SRC, 'index.js')], {
    env: { ...process.env, ...SRV_ENV, PORT: String(PORT), DATA_DIR: DATA, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'testcode', UPDATE_CHECK: 'off' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  proc.stdout.on('data', (d) => { out += d; });
  proc.stderr.on('data', (d) => { out += d; });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => { proc?.kill(); authSrv?.close(); });

test('Server: koppeln, Einstellungen, Testversand, Vorschau-Adresse nur einmal, entkoppeln; Token weder in Antworten noch Protokoll noch Datei', { timeout: 90_000 }, async () => {
  const reg = await call('/api/register', { method: 'POST', body: { name: 'Remo', password: 'geheim123' } });
  const tk = reg.body.token;
  assert.equal((await call('/api/remarkable')).status, 401);
  let v = (await call('/api/remarkable', { token: tk })).body;
  assert.equal(v.available, true, v.reason);
  assert.equal(v.paired, false);
  assert.equal(v.folder, 'WiBoSim');
  const bad = await call('/api/remarkable/pair', { method: 'POST', token: tk, body: { code: 'falsch99' } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /ungültig/);
  v = (await call('/api/remarkable/pair', { method: 'POST', token: tk, body: { code: 'abcd2345' } })).body;
  assert.equal(v.paired, true);
  v = (await call('/api/remarkable/prefs', { method: 'PUT', token: tk, body: { kurier: { time: '08:15' }, keep: 5, dev: 'move' } })).body;
  assert.equal(v.prefs.kurier.time, '08:15');
  assert.equal((await call('/api/remarkable/prefs', { method: 'PUT', token: tk, body: { dev: 'x' } })).status, 400);
  // Testversand läuft im Hintergrund
  v = (await call('/api/remarkable/test', { method: 'POST', token: tk })).body;
  for (let i = 0; i < 100 && !v.sent; i++) { await sleep(200); v = (await call('/api/remarkable', { token: tk })).body; }
  assert.ok(v.sent, `versendet (${JSON.stringify(v.lastError)})`);
  assert.ok(cloud(SRV_ENV).some((d) => /^\/WiBoSim\/Wiborischer Kurier \d{4}-\d\d-\d\d$/.test(d.path) && d.size > 1000));
  // Vorschau: einmalige Adresse
  const pv = (await call('/api/remarkable/preview', { method: 'POST', token: tk, body: { kind: 'kurier' } })).body;
  assert.match(pv.url, /^\/rm\/vorschau\/[A-Za-z0-9_-]{20,40}\.pdf$/);
  const pdf = await call(pv.url);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers.get('content-type'), 'application/pdf');
  assert.match(pdf.headers.get('content-disposition'), /^inline/);
  assert.equal(pdf.headers.get('content-security-policy'), null);
  assert.equal(pdf.buf.subarray(0, 5).toString(), '%PDF-');
  assert.equal((await call(pv.url)).status, 404, 'nur einmal');
  const pw = (await call('/api/remarkable/preview', { method: 'POST', token: tk, body: { kind: 'woche' } })).body;
  assert.equal((await call(pw.url)).buf.subarray(0, 5).toString(), '%PDF-');
  // Admin nur für Admins
  assert.equal((await call('/api/admin/remarkable', { token: tk })).status, 403);
  // nie das Token: Antworten, Datei, Protokoll
  const all = JSON.stringify(v) + JSON.stringify(pv);
  assert.ok(!all.includes(TOKEN.slice(-30)));
  await sleep(300);
  for (const f of fs.readdirSync(DATA, { recursive: true })) {
    const p = path.join(DATA, String(f));
    if (fs.statSync(p).isFile()) assert.ok(!fs.readFileSync(p).includes(Buffer.from(TOKEN.slice(-30))), `Token im Klartext in ${f}`);
  }
  // entkoppeln
  v = (await call('/api/remarkable', { method: 'DELETE', token: tk })).body;
  assert.equal(v.paired, false);
  assert.ok(!out.includes(TOKEN.slice(-30)), 'Token nie im Server-Protokoll');
  assert.ok(calls(SRV_ENV).every((c) => c.leaked.length === 0));
});
