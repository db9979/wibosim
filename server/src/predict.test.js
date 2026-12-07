import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, predictEnabled: true });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tip-'));
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };

test('Tippspiel: Fragen nach Handelsschluss, Sperre zur Vorbörse, Auflösung mit Punkten und Serie', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = (await g.register({ name: 'Orakel', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Pechvogel', password: 'geheim123' })).player;
  for (let i = 0; i < 200 && !g.afterHours(); i++) step(ctx);
  const v = g.predict.view(a);
  assert.ok(v.open.length >= 3, 'Fragen angelegt');
  const idx = v.open.find((q) => q.kind === 'index_open');
  const sec = v.open.find((q) => q.kind === 'sector');
  assert.ok(idx && sec && v.open.some((q) => q.kind === 'wibc'));
  assert.throws(() => g.predict.tip(a, idx.id, 'quer'), /Ungültig/);
  g.predict.tip(a, idx.id, 'up');
  g.predict.tip(b, idx.id, 'down');
  g.predict.tip(a, sec.id, 'tech');
  assert.equal(g.predict.view(a).open.find((q) => q.id === idx.id).mine, 'up');
  // bis zur Eröffnung
  for (let i = 0; i < 200 && g.market.phase !== 'continuous'; i++) step(ctx);
  assert.throws(() => g.predict.tip(a, sec.id, 'banks'), /geschlossen/);
  const q = g.predict.qs.find((x) => x.id === idx.id);
  assert.equal(q.status, 'done');
  const winner = q.correct === 'up' ? a : b, loser = winner === a ? b : a;
  assert.equal(g.predict.state.scores[winner.id].pts, 10);
  assert.equal(g.predict.state.scores[loser.id].pts, 0);
  assert.ok(winner.xp >= 10);
  // Branchenfrage wird zum Handelsschluss aufgelöst
  for (let i = 0; i < 200 && !g.afterHours(); i++) step(ctx);
  const sq = g.predict.qs.find((x) => x.id === sec.id);
  assert.equal(sq.status, 'done');
  assert.ok(Object.hasOwn(settings.game, 'predictEnabled'));
  assert.ok(sq.detail);
  const board = g.predict.view(a).board;
  assert.ok(board.length >= 1 && board[0].pts >= board.at(-1).pts);
  // Neustart: Tipps und Punkte bleiben
  const pts = g.predict.state.scores[winner.id].pts;
  g.flush(true);
  g.store.close();
  const g2 = new Game({ store: new Store(ctx.dir), now: () => ctx.clock.t });
  assert.equal(g2.predict.state.scores[winner.id].pts, pts);
  assert.ok(g2.predict.qs.length > 0);
});
