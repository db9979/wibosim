// Orders gehen auf das Konto, das das Orderticket gezeigt hat (accountId) – nie still in ein anderes Depot.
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

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc-'))), now: () => clock.t });
  return { g, clock };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const toContinuous = (ctx) => { for (let i = 0; i < 400 && ctx.g.market.phase !== 'continuous'; i++) step(ctx); assert.equal(ctx.g.market.phase, 'continuous'); };
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const buy = (acc, extra = {}) => ({ symbol: 'NVLT', side: 'buy', type: 'market', qty: 3, account: acc, ...extra });

test('Konto im Ticket: Battle beendet oder neues Battle → Ablehnung statt Hauptdepot', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Kontoa');
  const b = await player(g, 'Kontob');
  const c = await player(g, 'Kontoc');
  toContinuous(ctx);
  g.bat.challenge(a, 'Kontob', g.bat.durations()[0], 'arena');
  const bt = g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  const pinned = bt.aAcc;
  // Passende Konto-ID: Order geht ins Battle-Depot
  g.placeOrder(a, buy('battle', { accountId: pinned }));
  assert.ok(g.battleAccounts.get(pinned).positions.NVLT, 'Kauf im Battle-Depot');
  assert.equal(a.positions.NVLT, undefined, 'Hauptdepot unberührt');
  // Hauptdepot mit seiner eigenen ID: in Ordnung; mit der Battle-ID: abgelehnt
  g.placeOrder(a, buy('main', { accountId: a.id }));
  assert.equal(a.positions.NVLT.qty, 3);
  assert.throws(() => g.placeOrder(a, buy('main', { accountId: pinned })), /nicht mehr aktuell/);

  // Battle endet, während das Ticket noch offen ist
  bt.endsAt = Date.now() - 1;
  step(ctx);
  assert.equal(bt.status, 'done');
  const before = a.positions.NVLT.qty;
  assert.throws(() => g.placeOrder(a, buy('battle', { accountId: pinned })), /Battle ist beendet.*auch nicht im Hauptdepot/);
  assert.throws(() => g.placeOrder(a, buy('battle')), /Kein aktives Battle-Depot/, 'ohne Konto-ID: bisherige Meldung');
  assert.throws(() => g.placeOrder(a, buy('battle', { accountId: pinned, venue: 'evening' })), /Battle ist beendet/);
  assert.equal(a.positions.NVLT.qty, before, 'kein stiller Kauf im Hauptdepot');

  // Inzwischen läuft ein neues Battle: das alte Ticket darf nicht ins neue Battle-Depot buchen
  g.bat.challenge(a, 'Kontoc', g.bat.durations()[0], 'arena');
  const bt2 = g.bat.respond(c, g.bat.mine(c.id).invites[0].id, true);
  assert.notEqual(bt2.aAcc, pinned);
  assert.throws(() => g.placeOrder(a, buy('battle', { accountId: pinned })), /beendeten Battle/);
  assert.equal(Object.keys(g.battleAccounts.get(bt2.aAcc).positions).length, 0, 'neues Battle-Depot unberührt');
  g.placeOrder(a, buy('battle', { accountId: bt2.aAcc }));
  assert.ok(g.battleAccounts.get(bt2.aAcc).positions.NVLT);
});
