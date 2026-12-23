// Auswahlwerte, die wie eingebaute Objekt-Eigenschaften heißen („constructor“), und das Speichern nach einem Fehler im Takt
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-badvalues-'));
process.env.DATA_DIR = TMP;
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { badValues } = await import('./server/security.js');
const { createActions } = await import('./server/actions.js');
settings.news.enabled = false;
const quiet = { broadcast() {}, sendTo() {}, isOnline: () => true, kick() {} };
const mkGame = (dir = fs.mkdtempSync(path.join(TMP, 'g-'))) => Object.assign(new Game({ store: new Store(dir), ...quiet }), { dir });
const addPlayer = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('badValues: eingebaute Namen auch verschachtelt und mit Leerzeichen, normaler Text bleibt erlaubt', () => {
  for (const v of ['constructor', ' toString ', '__proto__', 'valueOf']) {
    assert.equal(badValues({ kind: v }), true, v);
    assert.equal(badValues({ a: [{ b: [v] }] }), true, v);
  }
  for (const m of [{ kind: 'gewinn' }, { text: 'Der constructor ist kaputt' }, { qty: 5, a: null }, {}, null, undefined]) assert.equal(badValues(m), false);
});

test('Jede Aktion lehnt solche Werte ab, bevor sie etwas ändert', async () => {
  const g = mkGame();
  const p = await addPlayer(g, 'Alpha');
  const { ACTIONS, runAction } = createActions({ game: g, guard: { action() {} } });
  for (const name of Object.keys(ACTIONS)) {
    for (const via of ['ws', 'rest', 'mcp']) assert.throws(() => runAction(p, name, { kind: 'constructor' }, { via }), /Ungültige Eingabe/, name);
  }
});

test('Takt: scheitert ein Kernschritt, wird trotzdem gespeichert und der Fehler gemeldet', async () => {
  const g = mkGame();
  const p = await addPlayer(g, 'Alpha');
  g.ex.tick = () => { throw new Error('Testfehler'); };
  p.cash = 4711; g.markDirty(p);
  assert.throws(() => g.tick(), /Testfehler/);
  g.store.close();
  const g2 = mkGame(g.dir);
  assert.equal(g2.byName('Alpha').cash, 4711, 'nach dem Neustart noch da');
});

test('flush: scheitert das Zusammenstellen des Spielstands, bleiben offene Buchungen erhalten', async () => {
  const g = mkGame();
  g.flush(true);
  g.pendingFills.push({ ts: 1, season: 1, owner: 'a', account: 'a', symbol: 'NVLT', side: 'buy', qty: 1, price: 10, fee: 0, realized: 0 });
  const orig = g.metaSnapshot;
  g.metaSnapshot = () => { throw new Error('Testfehler'); };
  assert.throws(() => g.flush(true), /Testfehler/);
  assert.equal(g.pendingFills.length, 1);
  g.pendingFills.length = 0; g.metaSnapshot = orig;
});
