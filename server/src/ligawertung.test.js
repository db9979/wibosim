// Liga: Nur gewertete Spieler steigen auf oder ab (Gesamtprüfung, Balancing B4)
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-liga-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false });
settings.news.enabled = false;

/** Gruppe in Silber: `active` Spieler mit fallender Rendite von +3 % abwärts, `idle` Konten ohne Trade */
async function group(active, idle) {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-liga-g-'))) });
  const A = [], I = [];
  for (let i = 0; i < active + idle; i++) {
    const p = (await g.register({ name: `Spieler${i}`, password: 'geheim123' })).player;
    p.league = { tier: 1, group: 1 };
    if (i < active) { p.trades = g.cfg.minTradesRanked; p.cash = g.cfg.startCash * (1.03 - i * 0.01); p.eqHist = []; A.push(p); } else { p.trades = i % g.cfg.minTradesRanked; I.push(p); }
  }
  g.prog.refresh();
  return { g, A, I };
}

test('12 Aktive, 8 Untätige in einer Verlustsaison: Auf- und Abstieg nur unter den Aktiven', async () => {
  const { g, A, I } = await group(12, 8);
  const l = g.prog.league(I[0]);
  assert.equal(l.rated, 12); assert.equal(l.promote, 5); assert.equal(l.relegate, 5);
  assert.deepEqual(l.table.slice(0, 12).map((r) => r.pos), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.ok(l.table.slice(12).every((r) => r.pos === null && r.idle), 'Untätige unter der Tabelle, ohne Platz');
  const rc = g.prog.seasonEnd();
  assert.deepEqual(A.map((p) => p.league.tier), [2, 2, 2, 2, 2, 1, 1, 0, 0, 0, 0, 0]);
  for (const p of I) { assert.equal(p.league.tier, 1, 'Stufe bleibt'); assert.equal(rc.get(p.id).leaguePos, null); assert.equal(rc.get(p.id).leagueChange, 'Klassenerhalt'); }
  assert.equal(rc.get(A[2].id).leaguePos, 3); assert.equal(rc.get(A[2].id).leagueN, 12);
  g.store.close();
});

test('Zu wenige gewertete Spieler: niemand steigt auf oder ab, auch wenn die Gruppe groß ist', async () => {
  const { g, A, I } = await group(5, 7);
  assert.equal(g.prog.league(A[0]).promote, 0);
  g.prog.seasonEnd();
  assert.ok([...A, ...I].every((p) => p.league.tier === 1));
  assert.equal(g.career.preview(I[0])?.season ?? g.season.n, g.season.n, 'Karriere-Vorschau ohne Ligaplatz');
  g.store.close();
});
