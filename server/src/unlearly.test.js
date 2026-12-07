// Stufen: Admin schaltet einzelne Funktionen vorzeitig frei (z. B. Krypto vor Stufe 4) und nimmt die eigene Freigabe zurück.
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
const { adminAction } = await import('./game/admin.js');
const { adminPlayers } = await import('./game/views.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, unlAllOpen: false });
settings.news.enabled = false;

test('Admin gibt Krypto vorzeitig frei und nimmt es zurück', async () => {
  const sent = [];
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-unle-'))), sendTo: (pid, m) => sent.push({ pid, ...m }) });
  const p = (await g.register({ name: `Neu${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  const admin = { id: 'adm', name: 'Admin' };
  assert.ok(g.unl.lockOf(p, 'commodity'), 'neues Konto: Rohstoffe/Krypto gesperrt');
  const row = () => adminPlayers(g).find((x) => x.id === p.id);
  assert.ok(row().unl.locked.includes('commodity'));

  adminAction(g, admin, 'unlGrant', { id: p.id, value: ['commodity'] });
  assert.equal(g.unl.lockOf(p, 'commodity'), null, 'nach Freigabe frei');
  assert.ok(g.unl.lockOf(p, 'derivs'), 'andere Funktionen bleiben gesperrt');
  assert.deepEqual(row().unl.early, ['commodity']);
  assert.ok(sent.some((m) => m.pid === p.id && m.type === 'unlock' && m.ids.includes('commodity')), 'Spieler bekommt Hinweis');

  adminAction(g, admin, 'unlRevoke', { id: p.id, value: ['commodity'] });
  assert.ok(g.unl.lockOf(p, 'commodity'), 'Rücknahme sperrt wieder');
  assert.deepEqual(row().unl.early, []);

  assert.throws(() => adminAction(g, admin, 'unlGrant', { id: p.id, value: ['gibtsnicht'] }), /Unbekannte Funktion/);
});

test('Bestandsspieler: keine Stufen, nichts zu tun', async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-unle-'))), sendTo: () => {} });
  const p = (await g.register({ name: `Alt${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  delete p.unl;   // Bestandsspieler
  assert.equal(g.unl.adminView(p), null);
  const r = g.unl.adminGrant(p, ['commodity']);
  assert.deepEqual(r, { granted: [], revoked: [] });
});
