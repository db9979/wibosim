// Diagnose-Export (diagnose.js, diagsections.js, diaglog.js, diagreport.js, routes/diag.js): Anonymisierung mit
// Testdaten, die Namen, E-Mails, Passwörter, Tokens, IP-Adressen und Nachrichtentexte enthalten; Invarianten live;
// Größe; Abdeckung aller Zustandsbereiche (Register oder ausdrücklich ausgenommen); Tagesverlauf; Prüfbericht und
// scripts/diagnose.mjs; am echten Server: nur für Admins, gzip mit Dateinamen, Kurzfassung, Audit, Browser-Fehler.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
const SRC = path.dirname(fileURLToPath(import.meta.url));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-diag-'));
process.env.DATA_DIR ??= path.join(TMP, 'data');
const { settings, SCHEMA } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { buildDiagnose, gzipExport, readExport, uncoveredAreas, coveredAreas, DIAG_EXCLUDED, exportName, Anon } = await import('./diagnose.js');
await import('./diagsections.js');
const { checkReport, compareReport, shortText } = await import('./diagreport.js');
const { runLiveChecks } = await import('./invchecks.js');
const { hookServerLog } = await import('./bugreport.js');
settings.news.enabled = false;
Object.assign(settings.game, { rivalsEnabled: false });

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

after(() => {
  proc?.kill();
  fs.rmSync(TMP, { recursive: true, force: true });
});

/** Spiel mit sensiblen Testdaten */
async function world() {
  const dir = fs.mkdtempSync(path.join(TMP, 'g-'));
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const secrets = {
    names: ['Hilde Sonnenschein', 'Bertram Quellwasser'], emails: ['hilde.sonnenschein@example.org', 'bq@mailbox.test'],
    password: 'GeheimesPasswort99!', ip: '203.0.113.77', ipv6: '2001:db8:85a3:0:0:8a2e:370:7334', dm: 'Treffen wir uns morgen am Bahnhof Kleinstadt um acht',
    token: 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4', push: 'https://push.example.net/wpush/v2/gAAAAABk_geheim_endpunkt',
  };
  const a = (await g.register({ name: secrets.names[0], password: secrets.password, email: secrets.emails[0] })).player;
  const b = (await g.register({ name: secrets.names[1], password: secrets.password, email: secrets.emails[1] })).player;
  a.isAdmin = true;
  g.noteIp(a, secrets.ip); g.noteIp(b, secrets.ipv6);
  a.push = [{ endpoint: secrets.push, keys: { p256dh: 'x', auth: 'y' } }];
  g.social?.follow?.(a, b.name);
  try { a.dmPolicy = 'all'; b.dmPolicy = 'all'; g.msgs.send(a, { to: b.name, text: secrets.dm }); } catch { /* Richtlinie */ }
  try { g.clubs.create(a, { name: `Club ${secrets.names[0]}`, tag: 'HSO', open: true }); } catch { /* Stufe */ }
  // Namen in Texten, die im Export landen können: Ereignisprotokoll, Server-Protokoll, Browser-Fehler, Aufsichtsfall
  hookServerLog();
  console.warn(`[test] Anmeldung ${secrets.names[0]} <${secrets.emails[0]}> von ${secrets.ip} Bearer ${secrets.token} password=${secrets.password}`);
  g.diag.clientError(`TypeError bei ${secrets.names[1]}: ${secrets.emails[1]}`, `/js/app.js:12:3?token=${secrets.token}`);
  g.diag.onAction('order', new Error(`Order von ${secrets.names[0]} abgelehnt: zu wenig Geld (12.345 €)`));
  // etwas Handel und zwei Handelstage
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  for (let i = 0; i < 900; i++) {
    clock.t += 1000; g.tick();
    if (i % 40 === 0) { try { g.placeOrder(i % 80 ? a : b, { symbol: syms[i % syms.length], side: 'buy', type: 'market', qty: 3 }); } catch { /* Phase */ } }
  }
  // erst nach dem Handel, sonst verdrängen viele Ereignisse den Eintrag aus den letzten 60 im Export
  g.log('margin', `Margin Call: 10 Stück Short-Positionen von ${secrets.names[1]} zwangsweise eingedeckt`);
  return { g, store, dir, secrets, clock, a, b };
}

test('Anonymisierung: keine Namen, E-Mails, Passwörter, Tokens, IPs, Push-Abos oder Nachrichtentexte im Export', { timeout: 120_000 }, async () => {
  const { g, store, secrets } = await world();
  const { data } = buildDiagnose({ g, ctx: { store }, settings });
  const txt = JSON.stringify(data);
  for (const s of [...secrets.names, ...secrets.emails, secrets.password, secrets.ip, secrets.ipv6, secrets.dm, secrets.token, secrets.push, 'Sonnenschein', 'Quellwasser']) {
    const at = txt.indexOf(s);
    assert.ok(at < 0, `Export enthält „${s}“: …${txt.slice(Math.max(0, at - 160), at + 60)}…`);
  }
  assert.ok(!/"pw"|"email"|"ips"|"inviteCode"/.test(txt), 'personenbezogene Felder im Export');
  assert.ok(!/@example\.org|@mailbox\.test/.test(txt));
  // Spieler als Kürzel, Ersatz im Text sichtbar
  assert.ok(data.spieler.liste.every((r) => /^S\d{2,3}$/.test(r.id)), 'Spieler-Kürzel');
  assert.match(txt, /Short-Positionen von S0[12]/);
  assert.ok(data.betrieb.protokoll.letzte.some((l) => /\[E-Mail\]|\[IP\]|\[Token\]/.test(l.text)), 'Server-Protokoll bereinigt, aber vorhanden');
  assert.ok(Object.keys(data.betrieb.clientFehler).length >= 1);
  assert.ok(Object.keys(data.handel.aktionen.order.gruende).length >= 1);
  // Geheimnisse der Einstellungen nur als gesetzt/leer
  assert.ok(Object.values(data.einstellungen.geheimnisse).every((v) => v === 'gesetzt' || v === 'leer'));
  assert.equal(data.fehler.length, 0, JSON.stringify(data.fehler));
  store.close?.();
});

test('Anonymisierung: Uhrzeiten, Versionen und Kürzel bleiben, IPs und E-Mails nicht', () => {
  const anon = new Anon({ players: new Map(), clubs: null, firm: null });
  assert.equal(anon.text('Auktion bis ca. 12:30:45, Version 0.89.2'), 'Auktion bis ca. 12:30:45, Version 0.89.2');
  assert.equal(anon.text('von 10.0.0.12 und ::1 und fe80::1ff:fe23:4567:890a'), 'von [IP] und [IP] und [IP]');
  assert.equal(anon.text('an x.y@z.de'), 'an [E-Mail]');
});

test('Invarianten live: in Ordnung auf frischem Stand, Befund bei kaputtem Kurs; Größe und Prüfbericht', { timeout: 120_000 }, async () => {
  const { g, store } = await world();
  const ok = runLiveChecks(g);
  assert.equal(ok.ok, true, JSON.stringify(ok.checks.filter((c) => c.ok === false)));
  assert.ok(ok.checks.some((c) => c.ok === null && /Hauptbuch/.test(c.skipped)), 'Hauptbuch-Prüfungen als übersprungen gekennzeichnet');
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock');
  const keep = s.last;
  s.last = Number.NaN;
  const bad = runLiveChecks(g);
  assert.equal(bad.ok, false);
  assert.ok(bad.checks.some((c) => c.ok === false && /Kurse/.test(c.name)));
  s.last = keep;

  const { data } = buildDiagnose({ g, ctx: { store }, settings });
  const gz = gzipExport(data);
  assert.ok(gz.length < 5 * 1024 * 1024, `Export zu groß: ${gz.length}`);
  assert.deepEqual(readExport(gz).meta.version, data.meta.version);
  assert.equal(data.invarianten.ok, true);
  for (const k of ['meta', 'einstellungen', 'invarianten', 'maerkte', 'konjunktur', 'geldstroeme', 'handel', 'hebel', 'kursursachen', 'spieler', 'firmen', 'rivalen', 'nachrichten', 'ki', 'betrieb', 'missbrauch', 'spielerlebnis', 'eingriffe', 'verlauf', 'zeitreihen', 'ziele']) assert.ok(k in data, `Abschnitt ${k} fehlt`);
  assert.ok(data.maerkte.werte.length > 20);
  assert.ok(data.verlauf.tage.length >= 1, 'Tagesschnappschuss nach Handelsschluss');
  assert.ok(data.ziele.kennzahlen.volRatio && data.ziele.ziele.indexSeasonPct.ok[0] === 3);
  assert.match(exportName('0.89.2', Date.UTC(2026, 11, 6)), /^wibosim-diagnose-0\.89\.2-2026-12-06\.json\.gz$/);

  const r = checkReport(data);
  assert.match(r.text, /WiBoSim-Prüfbericht/);
  assert.match(r.text, /\[GRÜN\] Invarianten/);
  assert.ok(Buffer.byteLength(shortText(data)) <= 15_000);
  assert.match(compareReport(data, data), /Vergleich/);

  // Entwickler-Werkzeug auf einer Datei (und Vergleich zweier Dateien)
  const f = path.join(TMP, 'export.json.gz');
  fs.writeFileSync(f, gz);
  const run = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(SRC, '..', 'scripts', 'diagnose.mjs'), f], { encoding: 'utf8' });
  assert.match(run.stdout, /Prüfbericht/);
  assert.match(run.stdout, /Invarianten/);
  const cmp = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(SRC, '..', 'scripts', 'diagnose.mjs'), f, f], { encoding: 'utf8' });
  assert.match(cmp.stdout, /Vergleich:/);
  store.close?.();
});

test('Tagesverlauf: Schnappschuss je Handelstag wird gespeichert und nach dem Laden wieder gelesen', { timeout: 120_000 }, async () => {
  const { g, store, dir } = await world();
  const n = g.diag.hist.length;
  assert.ok(n >= 1);
  assert.ok(JSON.stringify(g.diag.hist[0]).length < 6000, 'Tagesschnappschuss klein');
  g.flush(true);
  store.close?.();
  const s2 = new Store(dir);
  const g2 = new Game({ store: s2 });
  assert.equal(g2.diag.hist.length, n);
  assert.ok(g2.diag.st.cnt.ereignis, 'Zähler überstehen einen Neustart');
  s2.close?.();
});

/** alle gespeicherten Zustandsbereiche: Meta-Schnappschuss, Kern, Tabellen, eigene Meta-Einträge, Spielerfelder, Module, Einstellungen */
async function stateAreas() {
  const { g, store } = await world();
  const areas = [];
  const meta = g.metaSnapshot({ split: true });
  for (const k of Object.keys(meta)) areas.push(`meta:${k}`);
  for (const k of Object.keys(meta.core)) areas.push(`core:${k}`);
  for (const r of store.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()) areas.push(`table:${r.name}`);
  for (const r of store.db.prepare('SELECT key FROM meta').all()) if (!(r.key in meta)) areas.push(`kv:${r.key}`);   // Einträge des Meta-Schnappschusses stehen schon als meta:
  const files = fs.readdirSync(SRC, { recursive: true }).filter((f) => String(f).endsWith('.js') && !String(f).endsWith('.test.js')).map((f) => fs.readFileSync(path.join(SRC, String(f)), 'utf8'));
  for (const t of files) {
    for (const m of t.matchAll(/CREATE TABLE IF NOT EXISTS ([a-z_]+)/g)) areas.push(`table:${m[1]}`);
    for (const m of t.matchAll(/(?:META_KEY|META|SAVE_KEY) = '([A-Za-z]+)'/g)) areas.push(`kv:${m[1]}`);
    for (const m of t.matchAll(/meta(?:Put|Get)\??\.?\('([A-Za-z]+)'/g)) areas.push(`kv:${m[1]}`);
    for (const m of t.matchAll(/new KiSaver\(\{[^}]*?key: '([A-Za-z]+)'/g)) areas.push(`kv:${m[1]}`);
  }
  const p = [...g.players.values()][0];
  for (const k of Object.keys(p)) areas.push(`player:${k}`);
  for (const [k, v] of Object.entries(g)) {
    if (!v || typeof v !== 'object' || [Object, Array, Map, Set].includes(v.constructor)) continue;
    areas.push(`modul:${k}`);
  }
  for (const k of Object.keys(SCHEMA)) areas.push(`settings:${k}`);
  store.close?.();
  return [...new Set(areas)];
}

test('Abdeckung: jeder gespeicherte Zustandsbereich ist exportiert oder ausdrücklich ausgenommen', { timeout: 120_000 }, async () => {
  const areas = await stateAreas();
  assert.ok(areas.length > 120, `zu wenige Bereiche gefunden (${areas.length})`);
  for (const must of ['meta:firm', 'table:fills', 'kv:diagHist', 'player:pw', 'modul:econ', 'settings:news']) assert.ok(areas.includes(must), `${must} nicht gefunden`);
  const missing = uncoveredAreas(areas);
  assert.deepEqual(missing, [], `Neue Zustandsbereiche ohne Diagnose-Abschnitt: ${missing.join(', ')} – in src/diagsections.js einem Abschnitt zuordnen (covers) oder mit Begründung ausnehmen (excludeDiagnose)`);
  // ein neuer, nicht eingeordneter Bereich fällt auf
  assert.deepEqual(uncoveredAreas([...areas, 'meta:neuesFeld']), ['meta:neuesFeld']);
  // personenbezogene Felder sind ausgenommen, nicht exportiert
  const cov = coveredAreas();
  for (const f of ['player:pw', 'player:email', 'player:ips', 'player:name', 'table:dms', 'table:sessions']) {
    assert.ok(!cov.has(f) && /personenbezogen/.test(DIAG_EXCLUDED[f]), `${f} muss als personenbezogen ausgenommen sein`);
  }
});

// ---------------------------------------------------------------- echter Server
before(async () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'srv-'));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(SRC, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'diagcode', UPDATE_CHECK: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});

const call = async (url, { method = 'GET', body, token } = {}) => {
  const headers = { origin: BASE, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) };
  const r = await fetch(BASE + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, headers: r.headers, buf: Buffer.from(await r.arrayBuffer()) };
};

test('Server: Diagnose nur für Admins, gzip mit Dateinamen, Kurzfassung, Audit, Browser-Fehler', { timeout: 60_000 }, async () => {
  assert.equal((await call('/api/admin/diagnose')).status, 401);
  const reg = async (name) => JSON.parse((await call('/api/register', { method: 'POST', body: { name, password: 'geheim123', email: `${name.toLowerCase()}@example.org` } })).buf).token;
  const ta = await reg('Adelheid'), tb = await reg('Bodo');
  assert.equal((await call('/api/action/claimAdmin', { method: 'POST', token: ta, body: { code: 'diagcode' } })).status, 200);
  assert.equal((await call('/api/admin/diagnose', { token: tb })).status, 403);
  assert.equal((await call('/api/clienterr', { method: 'POST', token: tb, body: { msg: 'TypeError: x is undefined bei Bodo', where: '/js/app.js:1:2?a=b' } })).status, 200);
  // Marktgesundheit (markthealth.js): nur für Admins
  assert.equal((await call('/api/admin/markthealth')).status, 401);
  assert.equal((await call('/api/admin/markthealth', { token: tb })).status, 403);
  const mh = await call('/api/admin/markthealth', { token: ta });
  assert.equal(mh.status, 200);
  const mhv = JSON.parse(mh.buf);
  assert.deepEqual(mhv.kennzahlen.map((k) => k.key), ['halts', 'marktweit', 'abstand', 'lager', 'spruenge', 'skew', 'ersatz']);
  assert.ok(mhv.heute && Array.isArray(mhv.tage));
  const r = await call('/api/admin/diagnose', { token: ta });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'application/gzip');
  assert.match(r.headers.get('content-disposition'), /attachment; filename="wibosim-diagnose-[\d.]+-\d{4}-\d{2}-\d{2}\.json\.gz"/);
  const data = JSON.parse(zlib.gunzipSync(r.buf).toString());
  assert.equal(data.format, 'wibosim-diagnose');
  assert.ok(Array.isArray(data.marktgesundheit?.kennzahlen), 'Marktgesundheit im Export');
  const txt = JSON.stringify(data);
  for (const s of ['Adelheid', 'Bodo', 'adelheid@example.org', 'geheim123', ta, tb]) assert.ok(!txt.includes(s), `Export enthält ${s}`);
  assert.ok(Object.keys(data.betrieb.clientFehler).some((k) => /TypeError/.test(k)));
  assert.ok(data.betrieb.http.some((h) => /\/api\/register/.test(h.route)), 'Antwortzeiten je Endpunkt');
  const k = await call('/api/admin/diagnose?format=kurz', { token: ta });
  assert.equal(k.status, 200);
  assert.ok(k.buf.length <= 15_000);
  assert.match(k.buf.toString(), /Prüfbericht/);
  const audit = JSON.parse((await call('/api/admin/audit', { token: ta })).buf);
  assert.ok(audit.filter((x) => x.action === 'diagnose').length >= 2, 'Export auditiert');
});
