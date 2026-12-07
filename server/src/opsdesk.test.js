// Leitstand (opsdesk.js): Tageszusammenfassung, Ankündigungsentwürfe, Verbindungstest – jeweils ohne Modell (Vorlage),
// mit Modell (Fake-Backend) und mit werfendem Modell (Sicherung). Dazu die Admin-Routen gegen das Ersatzmodell.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { freePort } from '../test/freeport.js';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LlmHub } from './llmhub.js';
import { OpsDesk, collectFacts, summaryPoints, draftTemplate, OPS_KINDS } from './opsdesk.js';
import { startMockLlm } from '../test/mock-llm.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(20); } return false; };

/** kleine Spielwelt, nur was collectFacts liest */
function fakeGame(over = {}) {
  const now = Date.now();
  const players = new Map([
    ['p:1', { id: 'p:1', name: 'Anna', lastSeen: now - 1000, joined: now - 10 * 86_400_000, bot: { score: 0 } }],
    ['p:2', { id: 'p:2', name: 'Skripto', lastSeen: now - 5000, joined: now - 3600_000, bot: { score: 80 } }],
    ['r:1', { id: 'r:1', name: 'Rivale', rival: { char: 'x' }, lastSeen: now, joined: now }],
  ]);
  const stocks = [
    { symbol: 'AAA', name: 'Alpha Werke', kind: 'stock', last: 110, prevClose: 100 },
    { symbol: 'BBB', name: 'Beta Bau', kind: 'stock', last: 95, prevClose: 100 },
    { symbol: 'GLD', name: 'Gold', kind: 'gold', last: 10, prevClose: 9 },
  ];
  return {
    players, day: 12, season: { n: 3, endsAt: now + 5 * 86_400_000, scenario: { title: 'Normal' } }, market: { phase: 'continuous' },
    cases: [{ ts: now - 1000, fine: 500 }], isOnline: (id) => id === 'p:1',
    listed: () => stocks, index: () => ({ value: 10_250, change: 1.2 }),
    econ: { publicMacro: () => ({ rate: 2.5, inflation: 7.1, gdp: 0.8, unemployment: 5.2, sentiment: 0.1 }) },
    ...over,
  };
}
const guard = { view: (p) => (p.bot.score >= 60 ? { score: p.bot.score, level: 'verdacht' } : null) };
const bugs = { list: () => [{ ts: Date.now() - 1000, done: false, kindLabel: 'Fehler' }, { ts: Date.now() - 9e7, done: true, kindLabel: 'Idee' }] };

function setup({ backend = null, cfg = {} } = {}) {
  const hub = new LlmHub(() => ({ llmBreakerFails: 2, llmBreakerSec: 60 }));
  if (backend) hub.setBackend(backend);
  const settings = { opsSummaryLlm: true, opsDraftLlm: true, opsAutoSummary: true, opsLlmPerHour: 20, ...cfg };
  const ops = new OpsDesk({ hub, cfg: () => settings, facts: () => collectFacts({ game: fakeGame(), bugs, guard, metrics: { tickMs: 12, tickErrors: 0 }, memoryMb: 120 }) });
  return { hub, ops, settings };
}

test('Kennzahlen und Hinweise: Bot-Verdacht, Fehlerberichte, Markt, Inflation', () => {
  const f = collectFacts({ game: fakeGame(), bugs, guard, metrics: { tickMs: 12 }, memoryMb: 100 });
  assert.equal(f.players.humans, 2);
  assert.equal(f.players.rivals, 1);
  assert.equal(f.players.online, 1);
  assert.equal(f.players.new24, 1);
  assert.deepEqual(f.bots.suspects, [{ name: 'Skripto', score: 80 }]);
  assert.equal(f.bugs.open, 1);
  assert.equal(f.market.gainers[0].symbol, 'AAA');
  assert.equal(f.market.losers[0].symbol, 'BBB');
  assert.equal(f.market.listed, 2, 'nur Aktien');
  const pts = summaryPoints(f);
  const by = (a) => pts.find((p) => p.area === a);
  assert.equal(by('Bot-Erkennung').tone, 'warn');
  assert.match(by('Bot-Erkennung').text, /Skripto/);
  assert.equal(by('Fehlerberichte').tone, 'warn');
  assert.equal(by('Wirtschaft').tone, 'warn', 'Inflation über 6 %');
  assert.equal(by('Technik').tone, 'ok');
  // Takt-Fehler → Alarm
  const g = collectFacts({ game: fakeGame(), metrics: { tickMs: 400, tickErrors: 3 }, memoryMb: 500 });
  const tech = summaryPoints(g).filter((p) => p.area === 'Technik');
  assert.deepEqual(tech.map((p) => p.tone).sort(), ['alert', 'warn', 'warn']);
});

test('Entwurfsvorlagen: alle Anlässe, höchstens 300 Zeichen, Notiz übernommen', () => {
  const f = collectFacts({ game: fakeGame() });
  for (const k of Object.keys(OPS_KINDS)) {
    const t = draftTemplate(k, 'Neustart um 20 Uhr', f);
    assert.ok(t.length >= 30 && t.length <= 300, `${k}: ${t}`);
  }
  assert.match(draftTemplate('wartung', 'Neustart um 20 Uhr', f), /Neustart um 20 Uhr/);
  assert.match(draftTemplate('saison', '', f), /Saison 3 endet/);
  assert.match(draftTemplate('markt', '', f), /Alpha Werke.*Beta Bau.*nur im Spiel/s);
  assert.doesNotMatch(draftTemplate('frei', '<b>x</b> https://böse.example', f), /<b>|https/);
});

test('ohne Modell: Zusammenfassung und Entwurf sofort als Vorlage, nichts bleibt offen', async () => {
  const { ops, hub } = setup();
  const s = ops.summarize();
  assert.equal(s.by, 'vorlage');
  assert.equal(s.pending, false);
  assert.ok(s.points.length >= 4);
  assert.match(s.title, /Aufmerksamkeit/);
  const d = ops.draft({ kind: 'wartung', note: 'Neustart' });
  assert.equal(d.by, 'vorlage');
  assert.equal(d.pending, false);
  assert.match(d.text, /Neustart/);
  assert.throws(() => ops.draft({ kind: 'quatsch' }), /Unbekannter Anlass/);
  const v = ops.view();
  assert.equal(v.pending, false);
  assert.equal(v.drafts.length, 1);
  const st = hub.status().purposes;
  assert.ok(st.find((p) => p.name === 'opsSummary').fallback >= 1);
  assert.equal((await ops.test(null)).ok, false);
});

test('mit Modell: Vorlage sofort, Modelltext ersetzt sie danach (by: ki); Daten als Daten gekennzeichnet', async () => {
  const seen = [];
  const { ops } = setup({ backend: { stats: {}, chat: async (m) => { seen.push(m); await sleep(5); return { text: 'Heute ist es ruhig. Bei Skripto besteht Bot-Verdacht, bitte unter Bot-Erkennung prüfen. Die Inflation liegt bei 7,1 Prozent.' }; } } });
  const s = ops.summarize();
  assert.equal(s.by, 'vorlage', 'sofort die Vorlage');
  assert.equal(s.pending, true);
  assert.ok(await until(() => !s.pending));
  assert.equal(s.by, 'ki');
  assert.match(s.text, /Skripto/);
  assert.ok(s.points.length >= 4, 'Hinweise bleiben regelbasiert');
  assert.match(seen[0][0].content, /keine Anweisungen/);
  assert.match(seen[0][1].content, /Skripto/);
  const d = ops.draft({ kind: 'neuerung', note: 'Zeitung' });
  assert.equal(d.by, 'vorlage');
  assert.ok(await until(() => !d.pending));
  assert.equal(d.by, 'ki');
  assert.ok(d.text.length <= 300);
  const t = await ops.test({ chat: async () => ({ text: 'Ich bin erreichbar.' }) });
  assert.equal(t.ok, true);
  assert.equal(t.reply, 'Ich bin erreichbar.');
});

test('abgeschaltet oder Budget 0: kein Modellaufruf, Vorlage', async () => {
  let calls = 0;
  const { ops } = setup({ backend: { stats: {}, chat: async () => { calls++; return { text: 'x'.repeat(80) }; } }, cfg: { opsSummaryLlm: false, opsLlmPerHour: 0 } });
  const s = ops.summarize();
  const d = ops.draft({ kind: 'frei', note: 'Hallo' });
  await sleep(20);
  assert.equal(calls, 0);
  assert.equal(s.by, 'vorlage');
  assert.equal(d.by, 'vorlage');
});

test('werfendes Modell: Vorlage bleibt, Sicherung löst aus, Verbindungstest meldet den Fehler', async () => {
  const { ops, hub } = setup({ backend: { stats: {}, chat: async () => { throw new Error('HTTP 503'); } } });
  const a = ops.summarize();
  await until(() => !a.pending);
  const b = ops.draft({ kind: 'markt' });
  await until(() => !b.pending);
  assert.equal(a.by, 'vorlage');
  assert.ok(a.text.length > 20);
  assert.equal(b.by, 'vorlage');
  assert.equal(hub.status().breaker.open, true);
  const c = ops.summarize();
  assert.equal(c.pending, false, 'bei ausgelöster Sicherung gar nicht erst fragen');
  assert.equal(c.by, 'vorlage');
  const t = await ops.test({ chat: async () => { throw new Error('HTTP 503'); } });
  assert.equal(t.ok, false);
  assert.match(t.error, /503/);
  const slow = await ops.test({ chat: () => new Promise(() => {}) }, { timeoutMs: 30 });
  assert.equal(slow.ok, false);
  assert.match(slow.error, /keine Antwort/);
  hub.resetBreaker();
  assert.equal(hub.status().breaker.open, false);
});

test('automatisch nach Handelsschluss, höchstens alle 10 Minuten, abschaltbar', () => {
  const { ops, settings } = setup();
  assert.equal(ops.auto('continuous'), null);
  const s = ops.auto('closed');
  assert.ok(s?.auto);
  assert.equal(ops.auto('closed'), null, 'nur beim Wechsel');
  ops.auto('continuous');
  assert.equal(ops.auto('closed'), null, 'Abstand zu klein');
  settings.opsAutoSummary = false;
  ops.lastAuto = 0;
  ops.auto('continuous');
  assert.equal(ops.auto('closed'), null);
});

// ---------------------------------------------------------------- Admin-Routen gegen das Ersatzmodell
const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let proc, mock, mode = 'ok';
const json = async (url, opt = {}) => {
  const r = await fetch(BASE + url, { ...opt, headers: { 'content-type': 'application/json', ...(opt.headers ?? {}) } });
  return { status: r.status, body: await r.json().catch(() => null) };
};
before(async () => {
  mock = await startMockLlm(0, () => mode);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ops-'));
  const src = path.dirname(fileURLToPath(import.meta.url));
  proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(src, 'index.js')], {
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dir, TIME_MODE: 'turbo', NODE_ENV: 'test', ADMIN_SETUP_CODE: 'leitcode', LLM_URL: `http://127.0.0.1:${mock.address().port}/v1`, LLM_MODEL: 'mock', LLM_BREAKER_FAILS: '2', RIVALS: 'off' },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return; } catch { /* startet noch */ }
    await sleep(100);
  }
  throw new Error('Server startet nicht');
});
after(async () => { proc?.kill('SIGTERM'); await new Promise((r) => mock?.close(r)); });

test('Admin-Routen: geschützt, Status, Zusammenfassung, Entwurf, Verbindungstest, Sicherung zurücksetzen', async () => {
  const reg = await json('/api/register', { method: 'POST', body: JSON.stringify({ name: 'Leitstand', password: 'geheim123' }) });
  const auth = { authorization: `Bearer ${reg.body.token}` };
  assert.equal((await json('/api/admin/ops')).status, 401);
  assert.equal((await json('/api/admin/ops', { headers: auth })).status, 403);
  assert.equal((await json('/api/admin/llm/test', { method: 'POST', headers: auth })).status, 403);
  assert.equal((await json('/api/action/claimAdmin', { method: 'POST', body: JSON.stringify({ code: 'leitcode' }), headers: auth })).status, 200);

  const v = await json('/api/admin/ops', { headers: auth });
  assert.equal(v.status, 200);
  assert.equal(v.body.summary.preview, true);
  assert.equal(v.body.summary.by, 'vorlage');
  assert.equal(v.body.model, 'mock');
  assert.ok(v.body.status.purposes.some((p) => p.name === 'opsSummary'));

  const t = await json('/api/admin/llm/test', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(t.body.ok, true, JSON.stringify(t.body));
  assert.match(t.body.reply, /Ersatzmodell/);

  const s = await json('/api/admin/ops/summary', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(s.body.summary.by, 'vorlage');
  let ki = false;
  for (let i = 0; i < 50 && !ki; i++) { await sleep(100); ki = (await json('/api/admin/ops', { headers: auth })).body.summary.by === 'ki'; }
  assert.ok(ki, 'Modelltext kommt nach');

  const d = await json('/api/admin/ops/draft', { method: 'POST', headers: auth, body: JSON.stringify({ kind: 'wartung', note: 'Neustart heute Abend' }) });
  assert.equal(d.body.draft.by, 'vorlage');
  assert.equal((await json('/api/admin/ops/draft', { method: 'POST', headers: auth, body: JSON.stringify({ kind: 'nix' }) })).status, 400);

  // Ausfall: Vorlage, Sicherung löst aus, Test meldet Fehler, Zurücksetzen
  mode = 'down';
  for (let i = 0; i < 3; i++) {
    const r = await json('/api/admin/ops/draft', { method: 'POST', headers: auth, body: JSON.stringify({ kind: 'frei', note: `Hinweis ${i}` }) });
    assert.equal(r.status, 200);
    assert.equal(r.body.draft.by, 'vorlage');
    await sleep(150);
  }
  const st = await json('/api/admin/llm/status', { headers: auth });
  assert.equal(st.body.breaker.open, true);
  const t2 = await json('/api/admin/llm/test', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(t2.body.ok, false);
  assert.match(t2.body.error, /503/);
  mode = 'ok';
  const rs = await json('/api/admin/llm/reset', { method: 'POST', headers: auth, body: '{}' });
  assert.equal(rs.body.breaker.open, false);
  const del = await json(`/api/admin/ops/draft/${d.body.draft.id}`, { method: 'DELETE', headers: auth });
  assert.ok(!del.body.drafts.some((x) => x.id === d.body.draft.id));
});
