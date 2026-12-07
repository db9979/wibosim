// MCP-Schnittstelle für KI-Agenten: Protokoll (initialize, tools/list, tools/call), Schlüssel und Umfang, Abwehr
// (ungültige/widerrufene Schlüssel, Sitzungstoken, fremde Origin, gesperrte Spieler, Rate-Limit, abgeschaltet),
// Handeln über dieselbe Pipeline wie im Spiel und das Kennzeichen „Agent“. Teil 1 gegen einen echten Server-Prozess,
// Teil 2 im Prozess (Wartungsmodus, Bot-Erkennung), weil sich die Wartung von außen nicht gezielt auslösen lässt.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const json = async (url, { method = 'POST', body, token, headers = {} } = {}) => {
  const r = await fetch(BASE + url, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: r.status, body: await r.json().catch(() => null) };
};

/** schlanker MCP-Client (Streamable HTTP, JSON-Antworten) */
function client(key, { origin } = {}) {
  let sid = null, id = 0;
  const c = {
    get sid() { return sid; },
    async raw(msg, extra = {}) {
      const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: `Bearer ${key}` } : {}), ...(origin ? { origin } : {}), ...(sid ? { 'mcp-session-id': sid, 'mcp-protocol-version': '2025-06-18' } : {}), ...extra };
      const r = await fetch(`${BASE}/mcp`, { method: 'POST', headers, body: typeof msg === 'string' ? msg : JSON.stringify(msg) });
      if (r.headers.get('mcp-session-id')) sid = r.headers.get('mcp-session-id');
      const t = await r.text();
      return { status: r.status, headers: r.headers, body: t ? JSON.parse(t) : null };
    },
    rpc: (method, params) => c.raw({ jsonrpc: '2.0', id: ++id, method, params }),
    notify: (method, params) => c.raw({ jsonrpc: '2.0', method, params }),
    async init() {
      const r = await c.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
      if (r.status === 200) await c.notify('notifications/initialized', {});
      return r;
    },
    call: (name, args = {}) => c.rpc('tools/call', { name, arguments: args }),
  };
  return c;
}
const text = (r) => r.body?.result?.content?.[0]?.text ?? '';

let admin, adminTok, tradeKey, readKey;
const register = async (name) => {
  const r = await json('/api/register', { body: { name, password: 'geheim123' } });
  assert.equal(r.status, 200, r.body?.error);
  return { token: r.body.token, id: r.body.profile.id, name };
};
const makeKey = async (token, scope, name = `Test ${scope}`) => {
  const r = await json('/api/keys', { token, body: { name, scope } });
  assert.equal(r.status, 200, r.body?.error);
  return r.body;
};
const setGame = (game) => json('/api/admin/settings', { method: 'PUT', token: adminTok, body: { game } });

before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mcp-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'mcpcode', NEWS_FEEDS: 'http://127.0.0.1:9/x', UPDATE_CHECK: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 150; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) break; } catch { /* startet noch */ }
    await sleep(100);
  }
  admin = await register('McpAdmin');
  adminTok = admin.token;
  assert.equal((await json('/api/action/claimAdmin', { token: adminTok, body: { code: 'mcpcode' } })).status, 200);
  tradeKey = (await makeKey(adminTok, 'trade')).key;
  readKey = (await makeKey(adminTok, 'read')).key;
});
after(() => proc?.kill('SIGTERM'));

test('Schlüssel: Klartext nur einmal, Form wbs_…, Liste ohne Hash, höchstens fünf', async () => {
  assert.match(tradeKey, /^wbs_[A-Za-z0-9_-]{40}$/);
  const list = await json('/api/keys', { method: 'GET', token: adminTok });
  assert.equal(list.status, 200);
  assert.equal(list.body.keys.length, 2);
  const raw = JSON.stringify(list.body);
  assert.ok(!raw.includes(tradeKey) && !raw.includes(readKey), 'Liste enthält keinen Klartext');
  assert.ok(!/"hash"/.test(raw), 'Liste enthält keinen Hash');
  for (let i = 0; i < 3; i++) await makeKey(adminTok, 'read', `Extra ${i}`);
  const sixth = await json('/api/keys', { token: adminTok, body: { name: 'Zu viel', scope: 'read' } });
  assert.equal(sixth.status, 400);
  assert.match(sixth.body.error, /Höchstens 5/);
  const now = await json('/api/keys', { method: 'GET', token: adminTok });
  for (const k of now.body.keys.filter((x) => x.name.startsWith('Extra'))) assert.equal((await json(`/api/keys/${k.id}`, { method: 'DELETE', token: adminTok })).status, 200);
  const bad = await json('/api/keys', { token: adminTok, body: { name: 'x', scope: 'admin' } });
  assert.equal(bad.status, 400);
});

test('Protokoll: initialize → tools/list → mehrere Lesewerkzeuge', async () => {
  const c = client(tradeKey);
  const init = await c.init();
  assert.equal(init.status, 200);
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.ok(init.body.result.capabilities.tools);
  assert.equal(init.body.result.serverInfo.name, 'wibosim');
  assert.ok(c.sid, 'Mcp-Session-Id gesetzt');
  assert.equal((await c.rpc('ping', {})).body.result && true, true);
  const list = await c.rpc('tools/list', {});
  const names = list.body.result.tools.map((t) => t.name);
  for (const n of ['market_overview', 'list_instruments', 'get_quote', 'get_company', 'get_chart', 'get_news', 'get_portfolio', 'list_orders', 'get_leaderboard', 'get_calendar', 'get_profile', 'place_order', 'cancel_order']) assert.ok(names.includes(n), n);
  for (const t of list.body.result.tools) { assert.equal(t.inputSchema.type, 'object'); assert.ok(t.description.length > 20); }

  const mo = await c.call('market_overview');
  assert.equal(mo.body.result.isError, false);
  assert.match(text(mo), /Handelstag \d+/);
  assert.ok(Array.isArray(mo.body.result.structuredContent.indices));
  const q = await c.call('get_quote', { symbol: 'nvlt' });
  assert.equal(q.body.result.isError, false);
  assert.match(text(q), /Limitspanne/);
  const lr = q.body.result.structuredContent.limitRange;
  assert.ok(lr.min < lr.max);
  const co = await c.call('get_company', { symbol: 'NVLT' });
  assert.match(text(co), /KGV/);
  assert.ok(Array.isArray(co.body.result.structuredContent.bsHist));
  const etf = await c.call('get_company', { symbol: 'EW10' });
  assert.ok(etf.body.result.structuredContent.members.length > 0, 'ETF mit Bestandteilen');
  const li = await c.call('list_instruments', { etf: true });
  assert.ok(li.body.result.structuredContent.items.every((x) => x.kind === 'etf'));
  const pf = await c.call('get_portfolio');
  assert.match(text(pf), /Depotwert/);
  assert.equal(pf.body.result.structuredContent.cash, 100_000);
  for (const [n, a] of [['get_chart', { symbol: 'NVLT', range: '1W' }], ['get_news', { limit: 3 }], ['get_leaderboard', {}], ['get_calendar', { limit: 5 }], ['get_profile', {}], ['list_orders', {}]]) {
    const r = await c.call(n, a);
    assert.equal(r.status, 200, n);
    assert.equal(r.body.result.isError, false, `${n}: ${text(r)}`);
  }
  // Fehler kommen als isError mit deutscher Meldung, unbekanntes Werkzeug als JSON-RPC-Fehler
  const unk = await c.call('get_quote', { symbol: 'XXXX' });
  assert.equal(unk.body.result.isError, true);
  assert.match(text(unk), /Unbekanntes Wertpapier/);
  const inval = await c.call('get_chart', { symbol: 'NVLT', range: '5J' });
  assert.equal(inval.body.result.isError, true);
  assert.match(text(inval), /Ungültige Eingabe/);
  const nt = await c.call('gibt_es_nicht');
  assert.equal(nt.body.error.code, -32602);
  const nm = await c.rpc('resources/list', {});
  assert.equal(nm.body.error.code, -32601);
});

test('Sitzung: ohne Mcp-Session-Id 400, DELETE beendet, danach 404; GET 405', async () => {
  const c = client(tradeKey);
  const noSess = await c.rpc('tools/list', {});
  assert.equal(noSess.status, 400);
  await c.init();
  const del = await fetch(`${BASE}/mcp`, { method: 'DELETE', headers: { authorization: `Bearer ${tradeKey}`, 'mcp-session-id': c.sid } });
  assert.equal(del.status, 204);
  assert.equal((await c.rpc('tools/list', {})).status, 404);
  const g = await fetch(`${BASE}/mcp`, { headers: { authorization: `Bearer ${tradeKey}` } });
  assert.equal(g.status, 405);
  const broken = await c.raw('{kaputt');
  assert.equal(broken.status, 400);
  assert.equal(broken.body.error.code, -32700);
  assert.ok(!JSON.stringify(broken.body).includes('at '), 'kein Stacktrace');
});

test('Handeln mit Schlüssel „Lesen + Handeln“: Order platzieren, sehen, streichen; Protokoll und Kennzeichen „Agent“', async () => {
  const c = client(tradeKey);
  await c.init();
  const q = (await c.call('get_quote', { symbol: 'NVLT' })).body.result.structuredContent;
  const limit = Math.round(q.last * 0.9 * 100) / 100;
  const r = await c.call('place_order', { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 3, limit, client_id: 'mcp-test-0001' });
  assert.equal(r.body.result.isError, false, text(r));
  const id = r.body.result.structuredContent.order.id;
  assert.ok(id);
  // gleiche client_id → keine zweite Order (Dedup wie im Spiel)
  const again = await c.call('place_order', { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 3, limit, client_id: 'mcp-test-0001' });
  assert.equal(again.body.result.structuredContent.order.duplicate, true);
  const lo = await c.call('list_orders');
  assert.equal(lo.body.result.structuredContent.orders.filter((o) => o.id === id).length, 1);
  assert.equal(lo.body.result.structuredContent.orders.length, 1);
  // Regeln des Spiels gelten: Limit außerhalb ±20 %
  const far = await c.call('place_order', { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 1, limit: Math.round(q.last * 0.5 * 100) / 100 });
  assert.equal(far.body.result.isError, true);
  assert.match(text(far), /20 %/);
  const cover = await c.call('place_order', { symbol: 'NVLT', side: 'cover', type: 'market', qty: 1 });
  assert.equal(cover.body.result.isError, true);
  assert.match(text(cover), /Keine Leerverkaufsposition/);
  const cx = await c.call('cancel_order', { order_id: id });
  assert.equal(cx.body.result.isError, false, text(cx));
  assert.equal((await c.call('list_orders')).body.result.structuredContent.orders.length, 0);
  const cx2 = await c.call('cancel_order', { order_id: id });
  assert.equal(cx2.body.result.isError, true);
  assert.match(text(cx2), /nicht gefunden/);
  // Audit-Einträge für jede Order über MCP
  const audit = await json('/api/admin/audit', { method: 'GET', token: adminTok });
  const acts = audit.body.map((a) => a.action);
  assert.ok(acts.includes('mcpOrder') && acts.includes('mcpCancel') && acts.includes('mcpKeyCreate') && acts.includes('mcpKeyRevoke'));
  // Kennzeichen „Agent“ (die Rangliste selbst frischt der Spieltakt auf – geprüft im Prozess-Test unten)
  const ak = await json('/api/admin/keys', { method: 'GET', token: adminTok });
  const mine = ak.body.list.find((k) => k.scope === 'trade');
  assert.ok(mine.orders >= 2 && mine.calls > 0 && mine.agent === true);
});

test('Schlüssel „Nur lesen“: keine Handelswerkzeuge, Order wird abgelehnt', async () => {
  const c = client(readKey);
  await c.init();
  const names = (await c.rpc('tools/list', {})).body.result.tools.map((t) => t.name);
  assert.ok(!names.includes('place_order') && !names.includes('cancel_order'));
  const r = await c.call('place_order', { symbol: 'NVLT', side: 'buy', type: 'market', qty: 1 });
  assert.equal(r.body.result.isError, true);
  assert.match(text(r), /nur lesen/);
  assert.equal((await c.call('get_portfolio')).body.result.isError, false);
});

test('Zugang: ungültiger, widerrufener Schlüssel und Sitzungstoken → 401; gesperrter Spieler → 403', async () => {
  assert.equal((await client('wbs_' + 'A'.repeat(40)).init()).status, 401);
  assert.equal((await client('irgendwas').init()).status, 401);
  assert.equal((await client(null).init()).status, 401);
  const r401 = await client(adminTok).init();
  assert.equal(r401.status, 401, 'normales Sitzungstoken gilt an /mcp nicht');
  assert.equal(r401.body.error.code, -32001);
  // widerrufen: auch laufende Sitzungen enden
  const tmp = await makeKey(adminTok, 'read', 'Wegwerf');
  const c = client(tmp.key);
  assert.equal((await c.init()).status, 200);
  assert.equal((await json(`/api/keys/${tmp.created.id}`, { method: 'DELETE', token: adminTok })).status, 200);
  assert.equal((await c.rpc('tools/list', {})).status, 401);
  assert.equal((await client(tmp.key).init()).status, 401);
  // gesperrter Spieler
  const b = await register('McpGesperrt');
  const bk = await makeKey(b.token, 'trade');
  assert.equal((await client(bk.key).init()).status, 200);
  assert.equal((await json('/api/admin/action', { token: adminTok, body: { action: 'ban', id: b.id } })).status, 200);
  const banned = await client(bk.key).init();
  assert.equal(banned.status, 403);
  assert.match(banned.body.error.message, /gesperrt/);
});

test('Origin: fremde Herkunft abgelehnt, freigegebene erlaubt (CORS)', async () => {
  const evil = await client(tradeKey, { origin: 'http://evil.example' }).init();
  assert.equal(evil.status, 403);
  const pre = await fetch(`${BASE}/mcp`, { method: 'OPTIONS', headers: { origin: 'http://evil.example' } });
  assert.equal(pre.status, 403);
  assert.equal((await setGame({ mcpOrigins: ['http://inspector.example'] })).status, 200);
  const ok = await client(tradeKey, { origin: 'http://inspector.example' }).init();
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://inspector.example');
  assert.match(ok.headers.get('access-control-expose-headers'), /Mcp-Session-Id/);
  assert.equal((await setGame({ mcpOrigins: [] })).status, 200);
});

test('Rate-Limit je Schlüssel → 429; Handeln abgeschaltet → abgelehnt; MCP abgeschaltet → 404', async () => {
  assert.equal((await setGame({ mcpRateLimit: 5 })).status, 200);
  const c = client(tradeKey);
  await c.init();
  let r = null;
  for (let i = 0; i < 8; i++) { r = await c.rpc('ping', {}); if (r.status !== 200) break; }
  assert.equal(r.status, 429);
  assert.equal(r.body.error.code, -32002);
  assert.match(r.body.error.message, /höchstens 5/);
  assert.equal((await setGame({ mcpRateLimit: 60, mcpTrade: false })).status, 200);
  const t = client(tradeKey);
  assert.equal((await t.init()).status, 200);
  assert.ok(!(await t.rpc('tools/list', {})).body.result.tools.some((x) => x.name === 'place_order'));
  const o = await t.call('place_order', { symbol: 'NVLT', side: 'buy', type: 'market', qty: 1 });
  assert.equal(o.body.result.isError, true);
  assert.match(text(o), /abgeschaltet/);
  const mk = await json('/api/keys', { token: adminTok, body: { name: 'Handel aus', scope: 'trade' } });
  assert.equal(mk.status, 400);
  assert.match(mk.body.error, /abgeschaltet/);
  assert.equal((await setGame({ mcpTrade: true, mcpEnabled: false })).status, 200);
  const off = await client(readKey).init();
  assert.equal(off.status, 404);
  assert.equal((await setGame({ mcpEnabled: true })).status, 200);
  assert.equal((await client(readKey).init()).status, 200);
});

// ---------------------------------------------------------------- im Prozess: Wartung und Bot-Erkennung
test('Im Prozess: Wartungsmodus lehnt Orders ab; Bot-Erkennung verlangt über MCP keine Menschen-Bestätigung', async () => {
  process.env.NODE_ENV = 'test';
  process.env.TIME_MODE = 'turbo';
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mcpi-'));
  const { settings } = await import('./settings.js');
  const { Store } = await import('./store.js');
  const { Game } = await import('./game.js');
  const { ApiKeys } = await import('./apikeys.js');
  const { McpServer } = await import('./mcp.js');
  const { BotGuard } = await import('./botguard.js');
  Object.assign(settings.game, { botDetect: true, botAction: 'pruefen', botThreshold: 10, mcpEnabled: true, mcpTrade: true, mcpRateLimit: 100, mcpOrderLimit: 50 });
  settings.news.enabled = false;
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mcpj-')));
  const game = new Game({ store });
  const keys = new ApiKeys(store);
  const guard = new BotGuard({ cfg: () => settings.game });
  const { player: p } = await game.register({ name: 'Inproz', password: 'geheim123' });
  const { key } = keys.create(p, { name: 'Agent', scope: 'trade' });
  const audits = [];
  // dieselbe Reihenfolge wie runAction in index.js: Bot-Erkennung (als Agent), dann die Aktion des Spiels
  const mcp = new McpServer({
    game, keys, cfg: () => settings.game, version: 'test', allowed: () => true, audit: (...a) => audits.push(a),
    run: (pl, name, m) => { guard.action(pl, name, m, { agent: true }); return name === 'order' ? { order: game.placeOrder(pl, { ...m, type: m.orderType }) } : (game.cancelOrder(pl, m.orderId), {}); },
  });
  const call = (body, sid) => new Promise((resolve) => {
    const headers = { authorization: `Bearer ${key}`, ...(sid ? { 'mcp-session-id': sid } : {}) };
    const res = { code: 200, h: {}, status(c) { this.code = c; return this; }, set(k, v) { if (typeof k === 'object') Object.assign(this.h, k); else this.h[k.toLowerCase()] = v; return this; }, json(b) { resolve({ status: this.code, body: b, h: this.h }); }, end() { resolve({ status: this.code, body: null, h: this.h }); } };
    mcp.handle({ method: 'POST', body, get: (n) => headers[n.toLowerCase()] }, res);
  });
  const init = await call({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
  assert.equal(init.body.result.protocolVersion, '2025-03-26');
  const sid = init.h['mcp-session-id'];
  const px = Math.round(game.stocks.get('NVLT').last * 0.9 * 100) / 100;
  const order = (id) => call({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'place_order', arguments: { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 1, limit: px } } }, sid);

  game.maintenance = { text: 'Die Börse wird gerade neu aufgesetzt – bitte gleich noch einmal.', since: Date.now() };
  const m = await order(2);
  assert.equal(m.body.result.isError, true);
  assert.match(m.body.result.content[0].text, /neu aufgesetzt/);
  assert.equal(game.portfolio(p).orders.length, 0);
  assert.equal(audits.at(-1)[1], 'mcpOrder');
  assert.equal(audits.at(-1)[2].ok, false);
  game.maintenance = null;

  // Spieler steht unter Bot-Verdacht mit Maßnahme „Menschen-Bestätigung“: im Browser würde er geprüft, über MCP nicht
  guard.signal(p, 'webdriver', 'Test'); guard.signal(p, 'noOrigin', 'Test');
  assert.equal(p.bot.level, 'verdacht');
  assert.throws(() => guard.action(p, 'order', {}), (e) => !!e.humanCheck, 'normaler Weg verlangt die Bestätigung');
  const before = p.bot.score;
  const ok = await order(3);
  assert.equal(ok.body.result.isError, false, ok.body.result.content[0].text);
  for (let i = 0; i < 12; i++) await order(10 + i);
  assert.ok(p.bot.score <= before, 'MCP-Orders bringen keine Bot-Punkte');
  assert.equal(guard.agentView(p.id).n, 14, 'getrennt gezählt (auch die in der Wartung abgelehnte)');
  // gleiche JSON-RPC-id in derselben Sitzung → Antwort wiederholt, keine zweite Order
  const n = game.portfolio(p).orders.length;
  await order(3);
  assert.equal(game.portfolio(p).orders.length, n);
  // Maßnahme „Handel pausieren“ gilt auch für Agenten
  settings.game.botAction = 'pausieren';
  const paused = await order(99);
  assert.equal(paused.body.result.isError, true);
  assert.match(paused.body.result.content[0].text, /pausiert/);
  settings.game.botAction = 'pruefen';
  assert.equal(p.mcpSeason, game.season.n, 'Agent-Kennzeichen für die Saison');
  assert.ok(game.prog.refresh() && game.prog.rows.find((r) => r.id === p.id).agent);
});
