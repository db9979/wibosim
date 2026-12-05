// Taby-Anbindung: Brücke (Python, gegen eine Taby-Nachbildung) und Client-Logik ohne Browser
// (MCP-Ablauf, Argumente nach Schema, Dubletten, Drosselung, Zeitzonen, Texte für Erinnerungen und Tagebuch).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  McpClient, TabyError, normPair, normUrl, fitArgs, resultData, animationList, pickAnimations, createThrottle, createSentSet,
  isoInZone, zoneOf, alertReminder, koNear, koNearReminder, marginReminder, pickDates, dateReminder, journalNote, TOOLS,
} from '../public/js/tabycore.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const hasPython = spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0;

test('Brücke: Python-Tests gegen Mock-Taby', { skip: hasPython ? false : 'python3 nicht vorhanden' }, () => {
  const r = spawnSync('python3', ['-B', '-m', 'unittest', 'discover', '-s', path.join(ROOT, 'test', 'taby')], { encoding: 'utf8', timeout: 120_000, env: { ...process.env, TABY_TOKEN: '' } });
  assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
  assert.match(r.stderr, /OK/);
});

test('Brücke: Erlaubnisliste stimmt mit dem Client überein, keine Geheimnisse im Skript', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'tools', 'taby-bridge.py'), 'utf8');
  const block = src.match(/ALLOWED_TOOLS = frozenset\(\{([\s\S]*?)\}\)/)[1];
  const names = [...block.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(names, [...TOOLS].sort());
  for (const bad of ['delete', 'block', 'focus']) assert.ok(!names.some((n) => n.includes(bad)), bad);
  assert.doesNotMatch(src, /Bearer [A-Za-z0-9]{12,}/);
});

test('CSP erlaubt Verbindungen zur lokalen Brücke', async () => {
  const { cspFor } = await import('./routes/base.js');
  assert.match(cspFor('wibosim.fritz.box'), /connect-src 'self' ws:\/\/wibosim\.fritz\.box wss:\/\/wibosim\.fritz\.box http:\/\/127\.0\.0\.1:\* http:\/\/localhost:\*/);
});

// ---------------------------------------------------------------- MCP-Client mit nachgebildeter Brücke
function fakeBridge({ expireAfter = Infinity, toolError = false } = {}) {
  const log = [];
  let sid = null, n = 0, calls = 0;
  const res = (status, j, h = {}) => ({ status, headers: { get: (k) => h[k.toLowerCase()] ?? null }, json: async () => { if (j === undefined) throw new Error('leer'); return j; } });
  const fetch = async (url, o) => {
    const body = o.body ? JSON.parse(o.body) : null;
    log.push({ url, method: o.method, headers: o.headers, body });
    if (o.headers['X-Wibo-Pair'] !== 'ABCD2345') return res(401, { error: { code: -32004, message: 'Kopplungscode fehlt oder ist falsch.' } });
    if (url.endsWith('/status')) return res(200, { ok: true, bridge: '1.0.0', taby: { connected: true, version: '9' } });
    if (body.method === 'initialize') { sid = `s${++n}`; return res(200, { jsonrpc: '2.0', id: body.id, result: { serverInfo: { name: 'Taby', version: '9' } } }, { 'mcp-session-id': sid }); }
    if (o.headers['Mcp-Session-Id'] !== sid) return res(404, { jsonrpc: '2.0', id: body.id, error: { message: 'Taby-Sitzung abgelaufen' } });
    if (body.method === 'notifications/initialized') return res(202, { ok: true });
    if (body.method === 'tools/list') return res(200, { jsonrpc: '2.0', id: body.id, result: { tools: [{ name: 'reminders_create', inputSchema: { properties: { title: {}, notes: {}, due_at: {} } } }] } });
    if (body.method === 'tools/call') {
      if (body.params.name === 'focus_start') return res(403, { jsonrpc: '2.0', id: body.id, error: { code: -32001, message: 'Werkzeug „focus_start“ ist für WiBoSim nicht freigegeben.' } });
      if (++calls > expireAfter) { sid = 'weg'; expireAfter = Infinity; return res(404, { jsonrpc: '2.0', id: body.id, error: { message: 'Taby-Sitzung abgelaufen' } }); }
      return res(200, { jsonrpc: '2.0', id: body.id, result: toolError ? { isError: true, content: [{ type: 'text', text: 'Liste voll' }] } : { content: [{ type: 'text', text: '{"ok":true}' }] } });
    }
    return res(500, undefined);
  };
  return { fetch, log };
}

test('McpClient: initialize, initialized, tools/call mit Sitzung', async () => {
  const b = fakeBridge();
  const c = new McpClient({ url: 'http://127.0.0.1:43128/', pair: 'abcd-2345', fetch: b.fetch });
  const r = await c.call('reminders_create', { title: 'x' });
  assert.deepEqual(resultData(r), { ok: true });
  assert.deepEqual(b.log.map((l) => l.body?.method), ['initialize', 'notifications/initialized', 'tools/call']);
  assert.equal(b.log[0].url, 'http://127.0.0.1:43128/mcp');
  assert.equal(b.log[0].body.params.protocolVersion, '2025-06-18');
  assert.equal(b.log[1].body.id, undefined);
  assert.equal(b.log[2].headers['Mcp-Session-Id'], 's1');
  assert.equal(b.log[2].headers['MCP-Protocol-Version'], '2025-06-18');
  await c.call('reminders_create', { title: 'y' });
  assert.equal(b.log.filter((l) => l.body?.method === 'initialize').length, 1, 'Sitzung wird wiederverwendet');
  assert.equal((await c.status()).taby.connected, true);
});

test('McpClient: parallele Aufrufe bauen nur eine Sitzung auf', async () => {
  const b = fakeBridge();
  const c = new McpClient({ url: 'http://127.0.0.1:43128', pair: 'ABCD2345', fetch: b.fetch });
  await Promise.all([c.call('a'), c.call('b'), c.call('c')]);
  assert.equal(b.log.filter((l) => l.body?.method === 'initialize').length, 1);
});

test('McpClient: abgelaufene Sitzung → einmal neu verbinden', async () => {
  const b = fakeBridge({ expireAfter: 1 });
  const c = new McpClient({ url: 'http://127.0.0.1:43128', pair: 'ABCD2345', fetch: b.fetch });
  await c.call('x');
  await c.call('y');
  assert.equal(b.log.filter((l) => l.body?.method === 'initialize').length, 2);
  assert.equal(c.sid, 's2');
});

test('McpClient: Fehler werden verständlich', async () => {
  const wrong = new McpClient({ url: 'http://127.0.0.1:43128', pair: 'FALSCH99', fetch: fakeBridge().fetch });
  await assert.rejects(wrong.call('x'), (e) => e instanceof TabyError && e.kind === 'pair' && /Kopplungscode/.test(e.message));
  const c = new McpClient({ url: 'http://127.0.0.1:43128', pair: 'ABCD2345', fetch: fakeBridge().fetch });
  await assert.rejects(c.call('focus_start'), (e) => e.kind === 'forbidden' && /nicht freigegeben/.test(e.message));
  const t = new McpClient({ url: 'http://127.0.0.1:43128', pair: 'ABCD2345', fetch: fakeBridge({ toolError: true }).fetch });
  await assert.rejects(t.call('reminders_create'), /Liste voll/);
  const down = new McpClient({ url: 'http://127.0.0.1:43128', pair: 'ABCD2345', fetch: async () => { throw new TypeError('Failed to fetch'); } });
  await assert.rejects(down.call('x'), (e) => e.kind === 'bridge' && /Brücke nicht erreichbar/.test(e.message));
});

test('Adresse und Kopplungscode', () => {
  assert.equal(normPair(' abcd-2345 '), 'ABCD2345');
  assert.equal(normUrl('http://127.0.0.1:43128/mcp'), 'http://127.0.0.1:43128');
  assert.equal(normUrl('http://localhost:9000'), 'http://localhost:9000');
  assert.equal(normUrl(''), 'http://127.0.0.1:43128');
  assert.equal(normUrl('https://evil.example:43128'), null);
  assert.equal(normUrl('http://192.168.1.2:43128'), null);
  assert.equal(normUrl('javascript:alert(1)'), null);
});

test('fitArgs: Werte auf das Eingabeschema abbilden', () => {
  assert.deepEqual(fitArgs({ properties: { title: {}, notes: {}, due_at: {} } }, { title: 'T', text: 'X', due: 'D' }), { title: 'T', notes: 'X', due_at: 'D' });
  assert.deepEqual(fitArgs({ properties: { name: {}, body: {} } }, { title: 'T', text: 'X', due: undefined }), { name: 'T', body: 'X' });
  assert.deepEqual(fitArgs({ properties: { animation_id: {} } }, { id: 'a1' }), { animation_id: 'a1' });
  assert.deepEqual(fitArgs({ properties: { id: {} } }, { id: 'a1' }), { id: 'a1' });
  assert.deepEqual(fitArgs(null, { title: 'T', due: '' }), { title: 'T' });
  assert.deepEqual(fitArgs({ properties: { title: {}, content: {} }, required: ['title', 'content'] }, { title: 'T' }), { title: 'T', content: 'T' });
});

test('Animationen: Liste vereinheitlichen und passende auswählen', () => {
  const list = animationList({ animations: [{ id: 'w', name: 'Winken' }, { id: 'c', name: 'Konfetti', description: 'Feier' }, { id: 's', name: 'Traurig' }, { id: 't', name: 'Pokal' }] });
  assert.equal(list.length, 4);
  assert.deepEqual(pickAnimations(list), { fill: 'c', ko: 's', rank: 't' });
  assert.deepEqual(pickAnimations(animationList(['blink', 'spin'])), { fill: 'blink', ko: 'blink', rank: 'blink' });
  assert.deepEqual(animationList('kaputt'), []);
});

test('Drosselung: höchstens eine Animation je 20 s', () => {
  let t = 0;
  const gate = createThrottle(20_000, () => t);
  assert.equal(gate(), true);
  t = 5_000; assert.equal(gate(), false);
  t = 19_999; assert.equal(gate(), false);
  t = 20_000; assert.equal(gate(), true);
});

test('Dubletten: gesendete Kennungen werden gemerkt und begrenzt', () => {
  let saved = null;
  const s = createSentSet(() => ['a'], (v) => { saved = v; }, 3);
  assert.equal(s.has('a'), true);
  assert.equal(s.add('a'), false);
  assert.equal(s.add('b'), true);
  s.add('c'); s.add('d');
  assert.deepEqual(saved, ['b', 'c', 'd']);
  assert.equal(s.has('a'), false);
  const again = createSentSet(() => saved, () => {});
  assert.equal(again.has('d'), true);
  assert.equal(createSentSet(() => { throw new Error('x'); }, () => {}).size(), 0);
});

test('Zeitzone: ISO-Zeit mit Versatz', () => {
  const ts = Date.UTC(2026, 11, 4, 8, 0, 0);   // Winterzeit
  assert.equal(isoInZone(ts, 'Europe/Berlin'), '2026-12-04T09:00:00+01:00');
  assert.equal(isoInZone(Date.UTC(2026, 6, 1, 8, 0), 'Europe/Berlin'), '2026-07-01T10:00:00+02:00');
  assert.equal(isoInZone(ts, 'America/New_York'), '2026-12-04T03:00:00-05:00');
  assert.match(isoInZone(ts, 'Quatsch/Zone'), /^2026-12-04T\d\d:00:00[+-]\d\d:\d\d$/);
  assert.equal(zoneOf({ timezone: 'Europe/Berlin' }), 'Europe/Berlin');
  assert.equal(zoneOf({ time_zone: 'Asia/Tokyo' }), 'Asia/Tokyo');
  assert.equal(zoneOf({ timezone: 'Mond/Basis' }), null);
  assert.equal(zoneOf('text'), null);
});

test('Kursalarm, Knock-out-Nähe und Margin: knappe deutsche Texte mit Kürzel und Kurs', () => {
  const a = alertReminder({ symbol: 'NVLT', price: 143.2, target: 142.5, dir: 'above' });
  assert.match(a.title, /NVLT ≥ 142,50 € – jetzt 143,20 €/);
  assert.match(a.text, /gestiegen/);
  const p = { derivs: [{ id: 'T1', kind: 'long', u: 'NVLT', name: 'Turbo Long NVLT 130', ko: 130.75, dist: 0.021, qty: 50 }, { id: 'T2', kind: 'long', dist: 0.2, qty: 1 }, { id: 'C1', kind: 'call', dist: 0.01, qty: 1 }] };
  const near = koNear(p);
  assert.deepEqual(near.map((d) => d.id), ['T1']);
  const k = koNearReminder(near[0], '3-12');
  assert.equal(k.id, 'konear:T1:3-12');
  assert.match(k.title, /NVLT nahe Knock-out \(2,1 %\)/);
  assert.match(k.text, /130,75/);
  const m = marginReminder({ usage: 0.87 }, '3-12');
  assert.match(m.title, /87 %/);
  assert.equal(m.id, marginReminder({ usage: 0.83 }, '3-12').id, 'gleiche Stufe → keine zweite Erinnerung');
  assert.match(marginReminder({ text: 'Zwangsglattstellung' }, '3-12', true).title, /Margin Call/);
});

test('Börsentermine: nur eigene Werte, Dubletten-Schlüssel, Zeit in Taby-Zone', () => {
  const now = Date.UTC(2026, 11, 4, 8, 0);
  const H = 3_600_000;
  const cal = { items: [
    { ts: now + 20 * H, dayIn: 1, kind: 'earnings', symbol: 'NVLT', title: 'Quartalszahlen Novalith', detail: 'Konsens 2,10 €' },
    { ts: now + 20 * H, dayIn: 1, kind: 'earnings', symbol: 'FREMD', title: 'Quartalszahlen Fremd' },
    { ts: now + 5 * H, kind: 'agm', symbol: 'BRAU', title: 'Hauptversammlung Brauerei' },
    { ts: now + 30 * H, dayIn: 2, kind: 'expiry', title: 'Fälligkeit Call WIBO 10' },
    { ts: now - H, kind: 'earnings', symbol: 'NVLT', title: 'vorbei' },
    { ts: now + 10 * 86_400_000, kind: 'earnings', symbol: 'NVLT', title: 'zu weit' },
    { ts: now + 2 * H, kind: 'macro', title: 'Konjunktur' },
  ] };
  const items = pickDates(cal, { symbols: new Set(['NVLT', 'BRAU']), now, horizonMs: 4 * 86_400_000 });
  assert.deepEqual(items.map((i) => i.kind), ['agm', 'earnings', 'expiry']);
  assert.equal(new Set(items.map((i) => i.key)).size, 3);
  assert.equal(pickDates(cal, { symbols: new Set(['NVLT', 'BRAU']), now, horizonMs: 4 * 86_400_000 })[1].key, items[1].key, 'Schlüssel stabil');
  const agm = dateReminder(items[0], { tz: 'Europe/Berlin', now });
  assert.equal(agm.due, isoInZone(now + 5 * H - 30 * 60_000, 'Europe/Berlin'));
  assert.match(agm.title, /HV BRAU/);
  assert.match(agm.text, /Termin: Fr 04\.12\. 14:00\./, 'Uhrzeit in der Zeitzone von Taby');
  const earn = dateReminder(items[1], { tz: 'Europe/Berlin', now, skew: 60_000 });
  assert.equal(earn.at, now + 20 * H - 60_000 - 15 * 60_000, 'Serverzeit → Gerätezeit, 15 Minuten vorher');
  assert.match(earn.text, /Konsens 2,10 €.*in 1 Handelstag\)/);
  const soon = dateReminder({ ...items[0], ts: now + 10_000 }, { now });
  assert.equal(soon.at, now + 60_000, 'nie in der Vergangenheit');
  assert.match(dateReminder(items[1], { now, turbo: true }).text, /Turbo-Modus/);
});

test('Börsentagebuch: Markdown mit Kennzahlen, Positionen, Rang und Orders', () => {
  const p = { equity: 102345.5, dayPnL: 1234.5, dayPnLPct: 1.22, returnPct: 2.35, rank: { rank: 5, of: 40 },
    positions: [{ symbol: 'NVLT', qty: 10, dayChange: 4.2, pnl: 300 }, { symbol: 'BRAU', qty: -5, short: true, dayChange: -2.5, pnl: -40 }, { symbol: 'GOLD', qty: 1, dayChange: 0.3, pnl: 1 }] };
  const fills = [{ ts: Date.UTC(2026, 11, 4, 9, 15), side: 'buy', qty: 10, symbol: 'NVLT', price: 142.5 }, { ts: Date.UTC(2026, 11, 4, 14, 0), side: 'sell', qty: 5, symbol: 'BRAU', price: 20, realized: -12 }];
  const n = journalNote({ player: 'Testspieler', day: 42, season: 3, portfolio: p, fills, date: Date.UTC(2026, 11, 4, 18), turbo: true });
  assert.equal(n.title, 'WiBoSim Börsentagebuch – Tag 42');
  assert.match(n.text, /^# Börsentagebuch – Handelstag 42 \(Saison 3\)/);
  assert.match(n.text, /\| Depotwert \| 102\.345,50 € \|/);
  assert.match(n.text, /\| Tages-G\/V \| \+1\.234,50 € \(\+1,22 %\) \|/);
  assert.match(n.text, /\| Rang \| 5 von 40 \|/);
  assert.match(n.text, /Beste: \*\*NVLT\*\* \+4,20 %/);
  assert.match(n.text, /Schlechteste: \*\*BRAU\*\* −2,50 % heute · 5 Stück \(short\)/);
  assert.match(n.text, /## Orders des Tages \(2\)/);
  assert.match(n.text, /Kauf 10 NVLT zu 142,50 €/);
  assert.match(n.text, /realisiert −12,00 €/);
  assert.doesNotMatch(n.text, /\u00a0/);
  const empty = journalNote({ player: 'X', day: 1, portfolio: { equity: 1e5, positions: [] } });
  assert.match(empty.text, /Keine offenen Positionen/);
  assert.match(empty.text, /noch nicht gewertet/);
  assert.match(empty.text, /Heute keine Ausführungen/);
});

test('Taby: echte Schemas und Antworten (reminders_create, notes_create, animations_play, Verpackung)', async () => {
  const core = await import('../public/js/tabycore.js');
  const rem = { type: 'object', properties: { subject: { type: 'string', minLength: 1, maxLength: 300 }, taskId: { type: 'string' },
    remindAt: { type: 'object', properties: { localDate: { type: 'string' }, localTime: { type: 'string' }, timeZone: { type: 'string' }, offset: { type: 'string' } }, required: ['localDate', 'localTime', 'timeZone'] },
    animationId: { type: 'string', enum: ['drink_water'] }, alarm: { type: 'boolean' } }, required: [], additionalProperties: false };
  const r = core.fitArgs(rem, { title: 'WiBoSim: VOLT ≥ 90,00 €', text: 'Kursalarm ausgelöst.', due: '2026-12-04T19:15:00+01:00', tz: 'Europe/Berlin' });
  assert.deepEqual(r, { subject: 'WiBoSim: VOLT ≥ 90,00 € – Kursalarm ausgelöst.', remindAt: { localDate: '2026-12-04', localTime: '19:15', timeZone: 'Europe/Berlin' } });
  assert.ok(core.fitArgs(rem, { title: 'x'.repeat(280), text: 'y'.repeat(100) }).subject.length <= 300);
  const notes = { type: 'object', properties: { body: { type: 'string', maxLength: 100000 }, picture: { type: 'string' } }, required: ['body'], additionalProperties: false };
  assert.deepEqual(core.fitArgs(notes, { title: 'Börsentagebuch Tag 3', text: 'Depot 100.000 €' }), { body: '# Börsentagebuch Tag 3\n\nDepot 100.000 €' });
  const play = { type: 'object', properties: { animationId: { type: 'string', enum: ['trophy'] }, target: { default: 'both', type: 'string' }, durationSeconds: { default: 8, type: 'integer' } }, required: ['animationId', 'target', 'durationSeconds'] };
  assert.deepEqual(core.fitArgs(play, { id: 'trophy' }), { animationId: 'trophy', target: 'both', durationSeconds: 8 });
  // Verpackung {status, data}
  const wrap = (data) => ({ structuredContent: { status: 'success', data }, content: [{ type: 'text', text: JSON.stringify({ status: 'success', data }) }] });
  const list = core.animationList(core.resultData(wrap({ animationIds: ['trophy', 'thumbs_up', 'disappointed', 'idle_01_loop'], targets: ['both'] })));
  assert.equal(list.length, 4);
  assert.equal(list[0].name, 'Pokal');
  assert.deepEqual(core.pickAnimations(list), { fill: 'thumbs_up', ko: 'disappointed', rank: 'trophy' });
  assert.equal(core.zoneOf(core.resultData(wrap({ now: '2026-12-04T18:06:15.036Z', localDate: '2026-12-04', timeZone: 'Europe/Berlin', weekStartsOn: 1 }))), 'Europe/Berlin');
  const dev = core.resultData(wrap({ physical: { enabled: true, connection: 'connected', deviceName: 'Taby' } }));
  assert.equal(dev.physical.connection, 'connected');
});
