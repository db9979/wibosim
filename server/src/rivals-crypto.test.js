// Rivalen im Krypto-Battle handeln je Charakter mit Krypto-Werten (die Aktien-Stile fanden dort nichts) und ohne
// Krypto-Grenze – sonst stand das Turnier „Krypto-Nacht“ der KI-Rivalen bei ±0,00 %.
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
const { cryptoRoom } = await import('./cryptocap.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: true, rivalsTarget: 8, rivalsMin: 8, rivalsMax: 8, rivalsInLeagues: false,
  rivalsActivity: 5, eveningTrading: true, turboEvening: 0.6, agmEnabled: false, ipoEveryDays: 0, evtWeekendTour: false });
settings.news.enabled = false;

const moved = (acc) => Math.abs(acc.cash - acc.startCash) > 0.01 || Object.values(acc.positions ?? {}).some((x) => x.qty);

test('Rivalen: jeder Charakter handelt im Krypto-Battle', async () => {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rc-'))), now: () => clock.t });
  const step = async (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); if (i % 15 === 1) await new Promise((r) => setImmediate(r)); } await g.rivals.ensure(); };
  await step(2);
  const act = g.rivals.active();
  for (const p of act) { const bt = g.bat.active(p.id); if (bt) g.bat.annul(bt, 'Test'); }
  const pairs = [];
  for (let i = 0; i + 1 < act.length; i += 2) pairs.push(g.bat.start(act[i], act[i + 1], 'crypto', Math.max(...g.bat.durations())));
  await step(240);
  const res = [];
  for (const bt of pairs) for (const [id, pid] of [[bt.aAcc, bt.a], [bt.bAcc, bt.b]]) {
    const acc = g.battleAccounts.get(id); const p = g.players.get(pid);
    res.push(`${p.rival.char}:${moved(acc) ? 1 : 0}`);   // Kasse oder Bestand verändert: mindestens ein Geschäft ausgeführt
  }
  for (const r of res) assert.ok(Number(r.split(':')[1]) > 0, `kein Handel: ${r}`);
  // Krypto-Battle-Depot: keine Krypto-Grenze (25 %), sonst wäre das Duell auf ein Viertel gedeckelt
  const acc0 = g.battleAccounts.get(pairs[0].aAcc);
  assert.equal(cryptoRoom(g, acc0).on, false, 'keine Grenze im Krypto-Battle');
});
