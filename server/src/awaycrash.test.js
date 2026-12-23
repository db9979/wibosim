// „Während du weg warst“ nach einem Server-Absturz (away.js): Zwischenstand verbundener Spieler wird gespeichert und
// beim nächsten Start zum Abschied, wenn keiner gemerkt war.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-awc-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const H = 3_600_000;
const stock = (g) => [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted && s.last > 5);

test('Absturz: Zwischenstand wird beim Start zum Abschied, Rückkehr zeigt die Zusammenfassung', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-awc-'));
  const online = new Set();
  const g = new Game({ store: new Store(dir), sendTo: () => {}, isOnline: (pid) => online.has(pid) });
  const p = (await g.register({ name: 'Crashi', password: 'geheim123' })).player;
  const q = (await g.register({ name: 'Offline', password: 'geheim123' })).player;
  const s = stock(g);
  p.positions[s.symbol] = { qty: 20, avgCost: s.last };
  p.cash -= 20 * s.last;
  online.add(p.id);
  const t0 = Date.now() - 30 * H;
  assert.equal(g.exp.away.mark(t0), 1, 'nur verbundene Spieler');
  assert.ok(p.awayLive && !q.awayLive);
  assert.equal(p.awayLive.ts, t0);
  assert.ok(p.awayLive.pos.includes(s.symbol));
  g.flush(true);   // regelmäßiges Speichern
  g.store.close?.();

  // „Absturz“: kein Abschied gemerkt, neuer Start aus dem gespeicherten Stand
  const g2 = new Game({ store: new Store(dir), sendTo: () => {}, isOnline: () => false });
  const p2 = g2.players.get(p.id);
  assert.ok(p2.awaySnap, 'Abschied rekonstruiert');
  assert.equal(p2.awaySnap.ts, t0);
  assert.equal(p2.awaySnap.restored, true);
  assert.equal(p2.awayLive, undefined, 'Zwischenstand verbraucht');
  assert.equal(g2.players.get(q.id).awaySnap ?? null, null, 'nicht verbundene Spieler unberührt');
  g2.stocks.get(s.symbol).last *= 1.05;
  const v = g2.exp.away.arrive(p2);
  assert.ok(v, 'Zusammenfassung nach dem Absturz');
  assert.ok(v.depot.pct > 0);
  assert.ok(v.hours >= 29);
  g2.store.close?.();
});

test('Normaler Abschied hat Vorrang und löscht den Zwischenstand', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-awc-'));
  const online = new Set();
  const g = new Game({ store: new Store(dir), sendTo: () => {}, isOnline: (pid) => online.has(pid) });
  const p = (await g.register({ name: 'Leiser', password: 'geheim123' })).player;
  online.add(p.id);
  g.exp.away.mark(Date.now() - 20 * H);
  online.delete(p.id);
  const t1 = Date.now() - 10 * H;
  g.exp.away.leave(p.id, t1);
  assert.equal(p.awayLive, undefined);
  g.flush(true);
  g.store.close?.();
  const g2 = new Game({ store: new Store(dir), sendTo: () => {}, isOnline: () => false });
  assert.equal(g2.players.get(p.id).awaySnap.ts, t1, 'gemerkter Abschied bleibt');
  g2.store.close?.();
});

test('Abgeschaltet oder ohne Verbindungen: nichts zu tun; Takt ruft mark() nur selten', async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-awc-'))), sendTo: () => {} });
  const p = (await g.register({ name: 'Niemand', password: 'geheim123' })).player;
  assert.equal(g.exp.away.mark(), 0);
  assert.equal(p.awayLive, undefined);
  const src = fs.readFileSync(new URL('./game.js', import.meta.url), 'utf8');
  assert.match(src, /tickCount % 300 === 0\) this\.faults\.run\(.abwesenheit., \(\) => this\.exp\?\.away\?\.mark\(\)/);
  const was = settings.game.expAway;
  settings.game.expAway = false;
  const g2 = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-awc-'))), sendTo: () => {}, isOnline: () => true });
  await g2.register({ name: 'Aus', password: 'geheim123' });
  assert.equal(g2.exp.away.mark(), 0);
  settings.game.expAway = was;
});
