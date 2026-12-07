// Rivalen im Battle handeln auch im Abend-/Wochenendhandel (Market Maker) – sonst stand ein Wochenend-Battle
// zweier KI-Rivalen bei ±0,00 %. Ohne Battle bleiben sie außerhalb des fortlaufenden Handels ruhig.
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

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: true, rivalsTarget: 4, rivalsMin: 2, rivalsMax: 4, rivalsInLeagues: false,
  rivalsActivity: 5, eveningTrading: true, turboEvening: 0.6, agmEnabled: false, ipoEveryDays: 0, evtWeekendTour: false });
settings.news.enabled = false;

test('Rivalen: im Battle-Depot auch im Abendhandel, sonst nur im fortlaufenden Handel', async () => {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ra-'))), now: () => clock.t });
  const step = async (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); if (i % 15 === 1) await new Promise((r) => setImmediate(r)); } await g.rivals.ensure(); };
  await step(2);
  for (let i = 0; i < 300 && g.afterHours() !== 'evening'; i++) await step();
  assert.equal(g.afterHours(), 'evening');
  const [x, y, idle] = g.rivals.active();
  for (const p of [x, y]) { const bt = g.bat.active(p.id); if (bt) g.bat.cancel?.(bt.id); }
  assert.ok(!g.bat.active(x.id) && !g.bat.active(y.id), 'beide frei');
  const bt = g.bat.start(x, y, 'arena', Math.max(...g.bat.durations()));
  const idleOrders = idle.seasonOrders ?? 0;
  for (let i = 0; i < 40 && g.afterHours() === 'evening'; i++) await step();
  const accs = [bt.aAcc, bt.bAcc].map((id) => g.battleAccounts.get(id));
  const n = accs.reduce((a, acc) => a + (acc.seasonOrders ?? 0), 0);
  assert.ok(n > 0, 'Rivalen handeln im Battle-Depot über den Market Maker');
  if (!g.bat.active(idle.id)) assert.equal(idle.seasonOrders ?? 0, idleOrders, 'ohne Battle kein Abendhandel');
});
