// Härtung: Eingabeprüfung, Geheimnisse, Prototype-Pollution, Buchhaltungsfehler (Regressionstests)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sec-'));
process.env.LLM_API_KEY = 'sk-geheim-aus-env';
process.env.SMTP_PASS = 'smtp-geheim-aus-env';
const { settings, updateSettings, publicSettings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-s-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toContinuous = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous');
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('Einstellungen: Geheimnisse nie im Klartext (Werte und Vorgaben), maskiert = unverändert', () => {
  updateSettings({ news: { llmKey: 'sk-neu-123' }, smtp: { pass: 'pw-neu' } });
  const pub = JSON.stringify(publicSettings());
  for (const secret of ['sk-neu-123', 'pw-neu', 'sk-geheim-aus-env', 'smtp-geheim-aus-env']) assert.ok(!pub.includes(secret), `${secret} darf nicht ausgeliefert werden`);
  assert.equal(publicSettings().values.news.llmKey, '••••••');
  assert.equal(publicSettings().schema.news.llmKey.default, '••••••');
  updateSettings({ news: { llmKey: '••••••' } });
  assert.equal(settings.news.llmKey, 'sk-neu-123', 'Maske lässt den Wert unverändert');
  updateSettings({ news: { llmKey: '' } });
  assert.equal(publicSettings().values.news.llmKey, '');
});

test('Einstellungen: Sprachmodell-Endpunkt, Feeds und Links nur http(s); Aufzählungen ohne Prototyp-Schlüssel', () => {
  for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'gopher://x', 'ftp://host/v1', 'http://user:pw@host/v1', 'http//kaputt']) {
    assert.throws(() => updateSettings({ news: { llmUrl: bad } }), /Format ungültig|http/, bad);
  }
  updateSettings({ news: { llmUrl: 'http://192.168.178.30:11434/v1' } });
  assert.equal(settings.news.llmUrl, 'http://192.168.178.30:11434/v1');
  updateSettings({ news: { llmUrl: '' } });
  assert.throws(() => updateSettings({ news: { feeds: ['https://example.org/rss', 'file:///etc/passwd'] } }), /http/);
  assert.throws(() => updateSettings({ smtp: { baseUrl: 'javascript:alert(1)' } }), /http/);
  for (const v of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.throws(() => updateSettings({ game: { timeMode: v } }), /ungültiger Wert/, v);
    assert.throws(() => updateSettings({ game: { scenario: v } }), /ungültiger Wert/, v);
  }
  const before = JSON.stringify(settings);
  const r = updateSettings(JSON.parse('{"game": {"__proto__": {"polluted": 1}, "constructor": {"x": 1}}}'));
  assert.deepEqual(r.changed, []);
  assert.equal(JSON.stringify(settings), before);
  assert.equal(({}).polluted, undefined);
});

test('Bracket: Auslöser müssen endlich und marktnah sein (Infinity würde nach dem Neustart als null sofort auslösen)', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Bracket');
  toContinuous(ctx);
  const last = g.stocks.get('RHBK').last;
  for (const b of [{ tpTrigger: 'Infinity' }, { tpTrigger: 1e300 }, { stopTrigger: last * 0.001 }, { stopTrigger: '-Infinity' }]) {
    assert.throws(() => g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 5, bracket: b }), /Bracket/, JSON.stringify(b));
  }
  assert.equal(g.ex.condOrders.length, 0);
  assert.equal(a.positions.RHBK, undefined, 'abgelehnte Order wurde nicht ausgeführt');
  g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 5, bracket: { stopTrigger: last * 0.9, tpTrigger: last * 1.1 } });
  assert.equal(g.ex.condOrders.length, 2);
});
