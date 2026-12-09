// Kalender-Abo (iCal): Format nach RFC 5545 (CRLF, Faltung, Maskierung, stabile UIDs), Filter, keine privaten Angaben,
// Schlüssel erzeugen/erneuern/beenden und der Feed am echten Server (ohne Sitzung, HEAD, 304, 404).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { freePort } from '../test/freeport.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cal-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const C = await import('./calfeed.js');

settings.news.enabled = false;

/** ICS lesen: Zeilen entfalten, Komponenten und Eigenschaften (Name, Parameter, Wert) */
function parseIcs(text) {
  assert.ok(text.endsWith('\r\n'), 'endet mit CRLF');
  assert.ok(!/[^\r]\n/.test(text), 'nur CRLF als Zeilenende');
  const raw = text.slice(0, -2).split('\r\n');
  for (const l of raw) assert.ok(Buffer.byteLength(l) <= 75, `Zeile länger als 75 Oktette: ${l}`);
  const lines = [];
  for (const l of raw) { if (l.startsWith(' ') || l.startsWith('\t')) lines[lines.length - 1] += l.slice(1); else lines.push(l); }
  const root = { name: 'ROOT', props: [], children: [] };
  const stack = [root];
  for (const l of lines) {
    const m = /^([A-Z0-9-]+)((?:;[^:]*)?):(.*)$/.exec(l);
    assert.ok(m, `ungültige Zeile: ${l}`);
    const [, name, params, value] = m;
    if (name === 'BEGIN') { const c = { name: value, props: [], children: [] }; stack.at(-1).children.push(c); stack.push(c); continue; }
    if (name === 'END') { assert.equal(stack.pop().name, value, 'BEGIN/END passen'); continue; }
    stack.at(-1).props.push({ name, params, value });
  }
  assert.equal(stack.length, 1, 'alle Komponenten geschlossen');
  assert.equal(root.children.length, 1);
  return root.children[0];
}
const prop = (c, n) => c.props.find((p) => p.name === n)?.value;
/** TEXT-Wert zurückverwandeln */
const unescape = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

test('Bausteine: Maskierung, Faltung an 75 Oktetten ohne zerteilte Umlaute, UTC-Zeit', () => {
  assert.equal(C.icsEscape('a,b;c\\d\ne\r\nf'), 'a\\,b\\;c\\\\d\\ne\\nf');
  const long = `SUMMARY:${'Ä'.repeat(100)}`;
  const f = C.foldLine(long);
  const parts = f.split('\r\n');
  assert.ok(parts.length > 2);
  for (const p of parts) assert.ok(Buffer.byteLength(p) <= 75);
  for (const p of parts.slice(1)) assert.ok(p.startsWith(' '));
  assert.equal(parts.map((p, i) => (i ? p.slice(1) : p)).join(''), long);
  assert.equal(C.icsDate(Date.UTC(2026, 11, 9, 14, 30, 5)), '20261209T143005Z');
  assert.equal(C.foldLine('kurz'), 'kurz');
});

test('buildIcs: gültiger Kalender, Kopf, VEVENT mit allen Pflichtfeldern, Erinnerung nur für wichtige Termine', () => {
  const t = Date.UTC(2026, 11, 10, 9, 0);
  const items = [
    { ts: t, kind: 'earnings', symbol: 'NOVA', title: 'Quartalszahlen Novalith Systems AG', detail: 'Konsens 1,20 € je Aktie; Serie: 3, „gut“\\x', url: 'https://x.example/firma/NOVA' },
    { ts: t + 60_000, kind: 'macro', title: 'Konjunkturdaten (Inflation, Wachstum, Arbeitslosigkeit)', detail: 'Statistikamt' },
    { ts: t + 120_000, kind: 'corporate', symbol: 'NOVA', title: 'Sehr langer Titel '.repeat(8), detail: '' },
  ];
  const txt = C.buildIcs(items, { stamp: t - 900_000, tz: 'Europe/Berlin', alarm: 30 });
  const cal = parseIcs(txt);
  assert.equal(cal.name, 'VCALENDAR');
  assert.equal(prop(cal, 'VERSION'), '2.0');
  assert.ok(prop(cal, 'PRODID'));
  assert.equal(prop(cal, 'X-WR-CALNAME'), 'WiBoSim Termine');
  assert.equal(prop(cal, 'X-WR-TIMEZONE'), 'Europe/Berlin');
  assert.equal(prop(cal, 'X-PUBLISHED-TTL'), 'PT1H');
  assert.ok(cal.props.some((p) => p.name === 'REFRESH-INTERVAL' && p.params === ';VALUE=DURATION' && p.value === 'PT1H'));
  const ev = cal.children.filter((c) => c.name === 'VEVENT');
  assert.equal(ev.length, 3);
  for (const e of ev) {
    for (const n of ['UID', 'DTSTAMP', 'DTSTART', 'DTEND', 'SUMMARY']) assert.ok(prop(e, n), `${n} fehlt`);
    assert.match(prop(e, 'DTSTART'), /^\d{8}T\d{6}Z$/);
    assert.ok(prop(e, 'DTEND') > prop(e, 'DTSTART'));
    assert.ok(unescape(prop(e, 'SUMMARY')).startsWith('WiBoSim: '));
  }
  assert.equal(prop(ev[0], 'DTSTART'), '20261210T090000Z');
  assert.equal(prop(ev[0], 'DTEND'), '20261210T093000Z');
  assert.equal(unescape(prop(ev[0], 'SUMMARY')), 'WiBoSim: Quartalszahlen Novalith Systems AG');
  const d = unescape(prop(ev[0], 'DESCRIPTION'));
  assert.ok(d.includes('Konsens 1,20 € je Aktie; Serie: 3, „gut“\\x'), 'Maskierung umkehrbar');
  assert.ok(d.includes('https://x.example/firma/NOVA'));
  assert.equal(prop(ev[0], 'URL'), 'https://x.example/firma/NOVA');
  assert.equal(prop(ev[0], 'CATEGORIES'), 'WiBoSim,Quartalszahlen');
  // Erinnerung: Quartalszahlen ja, Konjunkturdaten (Routine) nein
  assert.equal(ev[0].children[0]?.name, 'VALARM');
  assert.equal(prop(ev[0].children[0], 'TRIGGER'), '-PT30M');
  assert.equal(ev[1].children.length, 0);
  const withRoutine = parseIcs(C.buildIcs(items, { stamp: t, tz: 'Europe/Berlin', alarm: 15, routine: true }));
  assert.equal(withRoutine.children.filter((c) => c.name === 'VEVENT')[1].children[0]?.name, 'VALARM');
  // ohne Alarm keine VALARM
  assert.ok(!C.buildIcs(items, { stamp: t, tz: 'Europe/Berlin' }).includes('VALARM'));
});

test('UID: stabil bei geänderten Details und Zahlen im Titel, verschieden je Art/Wert/Tag, Doppelte eindeutig', () => {
  const t = Date.UTC(2026, 11, 10, 9, 0);
  const a = { ts: t, kind: 'earnings', symbol: 'NOVA', title: 'Quartalszahlen Novalith', detail: 'Konsens 1,20 €' };
  const tz = 'Europe/Berlin';
  assert.equal(C.uidFor(a, tz), C.uidFor({ ...a, ts: t + 3_600_000, detail: 'Konsens 1,30 €' }, tz));
  assert.equal(C.uidFor({ ...a, kind: 'cb', title: 'Erwartet +25 Bp.' }, tz), C.uidFor({ ...a, kind: 'cb', title: 'Erwartet +50 Bp.' }, tz));
  assert.notEqual(C.uidFor(a, tz), C.uidFor({ ...a, symbol: 'ANDR' }, tz));
  assert.notEqual(C.uidFor(a, tz), C.uidFor({ ...a, kind: 'agm' }, tz));
  assert.notEqual(C.uidFor(a, tz), C.uidFor({ ...a, ts: t + 86_400_000 }, tz));
  // Datum in der Zeitzone des Spiels: 23:30 UTC ist in Berlin schon der nächste Tag
  assert.match(C.uidFor({ ...a, ts: Date.UTC(2026, 11, 10, 23, 30) }, tz), /-20261211-/);
  const cal = parseIcs(C.buildIcs([a, { ...a, ts: t + 1000 }], { stamp: t, tz }));
  const uids = cal.children.map((e) => prop(e, 'UID'));
  assert.equal(new Set(uids).size, 2);
});

test('Filter: Parameter lesen und als Adresse schreiben', () => {
  const f = C.parseFilters({ nur: 'depot,watchlist,quatsch', arten: 'zahlen,hv,gibtsnicht', alarm: '30', routine: '1' });
  assert.deepEqual([...f.nur], ['depot', 'watchlist']);
  assert.deepEqual([...f.arten], ['zahlen', 'hv']);
  assert.equal(f.alarm, 30);
  assert.equal(f.routine, true);
  const d = C.parseFilters({});
  assert.ok(!d.arten.has('auktion') && d.arten.has('zahlen') && d.arten.has('sonstige'));
  assert.equal(d.alarm, 0);
  assert.equal(C.parseFilters({ alarm: '-5' }).alarm, 0);
  assert.equal(C.parseFilters({ alarm: 'abc' }).alarm, 0);
  assert.equal(C.parseFilters({ alarm: '99999' }).alarm, 2880);
  assert.equal(C.filterQuery(d), '');
  assert.equal(C.filterQuery(f), 'nur=depot,watchlist&arten=zahlen,hv&alarm=30&routine=1');
  assert.deepEqual([...C.parseFilters({ arten: '' }).arten], []);
});

function world() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-calw-'));
  const store = new Store(dir);
  const g = new Game({ store });
  return { g, store };
}

test('Feed im Spiel: Zeitfenster, Filter nach Depot/Watchlist/Arten, keine Stückzahlen und Kontostände, Schlüssel', async () => {
  const { g, store } = world();
  const p = (await g.register({ name: 'Kalla', password: 'geheim123' })).player;
  const q = (await g.register({ name: 'Quirin', password: 'geheim123' })).player;
  const cf = new C.CalFeed(g, { secret: Buffer.alloc(32, 7), tz: () => 'Europe/Berlin' });
  assert.equal(cf.tokenOf(p), null);
  assert.equal(cf.find('wbc_' + 'A'.repeat(43)), null);
  const tok = cf.create(p);
  assert.match(tok, C.KEY_RE);
  assert.equal(cf.find(tok), p);
  assert.equal(cf.tokenOf(p), tok, 'Adresse wieder anzeigbar');
  assert.ok(!JSON.stringify(p).includes(tok), 'Schlüssel nicht im Spielerdatensatz');
  // im Spiel weiter höchstens 60 Termine, im Feed mehr möglich
  assert.ok(g.calendar(p).items.length <= 60);
  const stocks = g.listed().filter((s) => s.kind === 'stock');
  const [s1, s2] = stocks;
  p.positions[s1.symbol] = { qty: 37, avg: 12.34 };
  p.watch = [s2.symbol];
  p.cash = 987654.32;
  const all = C.feedItems(g, p, C.parseFilters({}), 'https://spiel.example');
  assert.ok(all.length > 0 && all.length <= C.MAX_ITEMS);
  const now = Date.now();
  for (const i of all) assert.ok(i.ts >= now - C.PAST_MS - 5000 && i.ts <= now + C.AHEAD_MS + 5000);
  assert.ok(!all.some((i) => i.kind === 'auction'), 'Auktionen nur auf Wunsch');
  const earn = all.find((i) => i.kind === 'earnings');
  assert.ok(earn);
  assert.equal(earn.url, `https://spiel.example/firma/${earn.symbol}`);
  const macro = all.find((i) => i.kind === 'macro' && !i.symbol);
  assert.equal(macro.url, 'https://spiel.example/#termine');
  // nur Depot: Termine mit Kürzel nur zu s1, Termine ohne Kürzel bleiben
  const dep = C.feedItems(g, p, C.parseFilters({ nur: 'depot' }), '');
  assert.ok(dep.filter((i) => i.symbol).every((i) => i.symbol === s1.symbol));
  assert.ok(dep.some((i) => i.symbol === s1.symbol));
  assert.ok(dep.some((i) => !i.symbol));
  const wl = C.feedItems(g, p, C.parseFilters({ nur: 'watchlist' }), '');
  assert.ok(wl.filter((i) => i.symbol).every((i) => i.symbol === s2.symbol));
  const both = C.feedItems(g, p, C.parseFilters({ nur: 'depot,watchlist' }), '');
  assert.ok(both.filter((i) => i.symbol).every((i) => [s1.symbol, s2.symbol].includes(i.symbol)));
  // Arten
  const onlyEarn = C.feedItems(g, p, C.parseFilters({ arten: 'zahlen' }), '');
  assert.ok(onlyEarn.length > 0 && onlyEarn.every((i) => i.kind === 'earnings'));
  const cbOnly = C.feedItems(g, p, C.parseFilters({ arten: 'zins' }), '');
  assert.ok(cbOnly.every((i) => i.kind === 'cb'));
  // eigener Optionsschein: nur Produktname, keine Stückzahl
  const fakeId = 'test-schein';
  g.derivs.products.set(fakeId, { id: fakeId, status: 'active', expDay: g.day + 2, u: s1.symbol, type: 'call', strike: 10, ratio: 0.1 });
  const realName = g.derivs.name;
  g.derivs.name = () => 'Call auf Testwert 10';
  p.derivs = { [fakeId]: { qty: 4321 } };
  try {
    const r = cf.feed(p, { arten: 'faellig,zahlen' }, 'https://spiel.example');
    const txt = r.body;
    parseIcs(txt);
    assert.ok(txt.includes('Fälligkeit Call auf Testwert 10'));
    assert.ok(!txt.includes('4321') && !txt.includes('4.321'), 'keine Stückzahl');
    assert.ok(!txt.includes('987') && !txt.includes('37 Stück') && !txt.includes('12,34'), 'kein Kontostand, keine Bestände');
    assert.ok(!txt.includes(tok), 'Schlüssel steht nicht im Feed');
  } finally { g.derivs.name = realName; g.derivs.products.delete(fakeId); delete p.derivs; }
  // Zwischenspeicher je Filter
  const a1 = cf.feed(p, {}, 'https://spiel.example');
  const a2 = cf.feed(p, {}, 'https://spiel.example');
  assert.equal(a1, a2);
  assert.ok(p.calFeed.used > 0);
  // neuer Schlüssel: alter ungültig; anderer Spieler hat einen anderen
  const tok2 = cf.create(p);
  assert.notEqual(tok2, tok);
  assert.equal(cf.find(tok), null);
  assert.equal(cf.find(tok2), p);
  const tq = cf.create(q);
  assert.notEqual(tq, tok2);
  assert.equal(cf.find(tq), q);
  // gesperrt bzw. gelöscht: nichts
  q.banned = true;
  assert.equal(cf.find(tq), null);
  q.banned = false;
  g.players.delete(q.id);
  assert.equal(cf.find(tq), null);
  // beenden
  assert.equal(cf.revoke(p), true);
  assert.equal(cf.find(tok2), null);
  assert.equal(cf.view(p).active, false);
  assert.equal(cf.view(p).token, null);
  // Kennzahlen ohne Schlüssel
  const dg = JSON.stringify(cf.diag());
  assert.ok(!dg.includes('wbc_'));
  // Ratenbegrenzung je Schlüssel
  const cf2 = new C.CalFeed(g, { secret: Buffer.alloc(32, 1) });
  for (let i = 0; i < C.TOKEN_MAX; i++) assert.ok(cf2.allow('x'));
  assert.equal(cf2.allow('x'), false);
  assert.ok(cf2.allow('y'));
  store.close?.();
});

// ================================================================ am echten Server
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const call = async (url, { method = 'GET', body, token, headers = {} } = {}) => {
  const h = { origin: BASE, ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) };
  const r = await fetch(BASE + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* ICS */ }
  return { status: r.status, text, body: json, headers: r.headers };
};

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-calr-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'testcode', UPDATE_CHECK: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(() => proc?.kill());

test('Server: Schlüssel im Profil, Feed ohne Sitzung, HEAD, 304, neuer Schlüssel, Abo beenden, 404', { timeout: 30_000 }, async () => {
  const a = await call('/api/register', { method: 'POST', body: { name: 'Kalina', password: 'geheim123' } });
  const ta = a.body.token;
  assert.equal((await call('/api/calfeed')).status, 401);
  let v = (await call('/api/calfeed', { token: ta })).body;
  assert.equal(v.enabled, true);
  assert.equal(v.active, false);
  assert.ok(v.groups.zahlen && v.defaults.includes('zahlen'));
  v = (await call('/api/calfeed', { method: 'POST', token: ta })).body;
  assert.equal(v.active, true);
  assert.match(v.token, /^wbc_[A-Za-z0-9_-]{43}$/);
  const url = `/cal/${v.token}.ics`;
  const r = await call(url);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/calendar; charset=utf-8/);
  assert.match(r.headers.get('cache-control'), /max-age=900/);
  assert.ok(r.headers.get('etag'));
  assert.ok(r.headers.get('last-modified'));
  const cal = parseIcs(r.text);
  assert.ok(cal.children.length > 0, 'Termine vorhanden');
  assert.ok(cal.children.every((e) => (prop(e, 'URL') ?? '').startsWith(BASE)));
  // HEAD und bedingter Abruf
  const h = await fetch(BASE + url, { method: 'HEAD' });
  assert.equal(h.status, 200);
  assert.match(h.headers.get('content-type'), /text\/calendar/);
  // bedingt (node:http – fetch hängt bei If-None-Match selbst „Cache-Control: no-cache“ an)
  const nm = await new Promise((ok, fail) => http.get(BASE + url, { headers: { 'if-none-match': r.headers.get('etag') } }, (res) => { res.resume(); ok(res.statusCode); }).on('error', fail));
  assert.equal(nm, 304);
  // Filter in der Adresse
  const f = await call(`${url}?arten=zahlen&alarm=30`);
  const fc = parseIcs(f.text);
  assert.ok(fc.children.every((e) => prop(e, 'CATEGORIES') === 'WiBoSim,Quartalszahlen'));
  assert.ok(fc.children.every((e) => e.children[0]?.name === 'VALARM'));
  // unbekannt, kaputt: 404 ohne Einzelheiten
  for (const bad of ['/cal/wbc_' + 'A'.repeat(43) + '.ics', '/cal/quatsch.ics', `/cal/${v.token}`, `/cal/${v.token}.ics.ics`]) {
    const x = await call(bad);
    assert.equal(x.status, 404, bad);
    assert.equal(x.text, 'Nicht gefunden');
  }
  // neuer Schlüssel: alte Adresse ungültig
  const v2 = (await call('/api/calfeed', { method: 'POST', token: ta })).body;
  assert.notEqual(v2.token, v.token);
  assert.equal((await call(url)).status, 404);
  assert.equal((await call(`/cal/${v2.token}.ics`)).status, 200);
  // Abo beenden
  const v3 = (await call('/api/calfeed', { method: 'DELETE', token: ta })).body;
  assert.equal(v3.active, false);
  assert.equal((await call(`/cal/${v2.token}.ics`)).status, 404);
});
