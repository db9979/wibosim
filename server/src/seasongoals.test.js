import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-goals-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { GOALS, trackFill } = await import('./seasongoals.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;
const DAY = 86_400_000;

function setup() {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sg-'))) });
  return { g };
}
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const stocksBySector = (g) => { const m = new Map(); for (const s of g.stocks.values()) if (s.kind === 'stock' && !s.delisted && !m.has(s.sector)) m.set(s.sector, s); return [...m.values()]; };
const fill = (p, s, side, qty, realized = 0, kind = 'trade', ts = Date.now()) => ({ ts, owner: p.id, account: p.id, symbol: s.symbol ?? s, side, qty, price: s.last ?? 10, fee: 1, realized, kind });

test('Saisonziele wählen: höchstens zwei, nur bis Tag X, gültige Ziele', async () => {
  const { g } = setup();
  const p = await reg(g, 'Zora');
  assert.throws(() => g.exp.goals.pick(p, []), /mindestens ein Ziel/);
  assert.throws(() => g.exp.goals.pick(p, ['index', 'sectors', 'hitrate']), /Höchstens 2/);
  const v = g.exp.goals.pick(p, ['index', 'quatsch', 'sectors']);
  assert.deepEqual(v.picked, ['index', 'sectors']);
  assert.equal(v.progress.length, 2);
  assert.ok(g.todo.view(p).items.some((i) => i.id === 'goal-sectors' && i.target.act === 'seasonGoals'));
  // nach Tag X: keine Änderung mehr
  g.season.startedAt = Date.now() - 10 * DAY;
  assert.equal(g.exp.goals.canPick(), false);
  assert.throws(() => g.exp.goals.pick(p, ['hitrate']), /bis Tag 7/);
  // Spieler ohne Auswahl: in „Mein Tag“ der Hinweis zum Wählen – nur im Zeitfenster
  const q = await reg(g, 'Quentin');
  assert.ok(!g.todo.view(q).items.some((i) => i.id.startsWith('goals-pick')));
  g.season.startedAt = Date.now();
  assert.ok(g.todo.view(q).items.some((i) => i.id === `goals-pick-${g.season.n}` && i.group === 'today'));
});

test('Zähler: Branchen, Hebel, Leerverkauf, Trefferquote (Teilausführungen = ein Trade)', async () => {
  const { g } = setup();
  const p = await reg(g, 'Theo');
  const secs = stocksBySector(g);
  assert.ok(secs.length >= 4);
  // schon vor der Wahl gehandelt: wird beim Wählen aus dem Journal nachgerechnet
  g.recordFill(fill(p, secs[0], 'buy', 5));
  g.exp.goals.pick(p, ['sectors', 'nolever']);
  for (const s of secs.slice(1, 4)) g.recordFill(fill(p, s, 'buy', 5));
  const pr = g.exp.goals.progress(p);
  assert.equal(pr.find((x) => x.id === 'sectors').state, 'ok');
  assert.equal(pr.find((x) => x.id === 'nolever').state, 'open', 'noch keine fünf Trades');
  // Battle-Depot zählt nicht
  g.recordFill({ ...fill(p, 'TURBO1', 'buy', 1, 0, 'deriv'), account: 'b:xyz' });
  assert.equal(p.seasonGoals.track.lever, false);
  g.recordFill(fill(p, 'TURBO1', 'buy', 1, 0, 'deriv'));
  assert.equal(g.exp.goals.progress(p).find((x) => x.id === 'nolever').state, 'failed');
  // reine Zählfunktion
  const t = { sec: [], lever: false, short: false, closed: 0, wins: 0, lk: null, lt: 0 };
  trackFill(t, { kind: 'trade', side: 'sell', symbol: 'A', realized: 10, ts: 1000 }, { pos: 0 });
  trackFill(t, { kind: 'trade', side: 'sell', symbol: 'A', realized: 5, ts: 2000 }, { pos: 0 });   // Teilausführung
  trackFill(t, { kind: 'trade', side: 'sell', symbol: 'B', realized: -3, ts: 3000 }, { pos: -5 });   // Leerverkauf eröffnet
  assert.deepEqual([t.closed, t.wins, t.short], [2, 1, true]);
  const k = { returnPct: 0, indexPct: 0, dd: 0, sectors: 0, lever: false, short: false, closed: 25, wins: 14, trades: 30, final: true };
  assert.equal(GOALS.hitrate.check(k).state, 'ok');
  assert.equal(GOALS.hitrate.check({ ...k, wins: 12 }).state, 'open');
  assert.equal(GOALS.drawdown.check({ ...k, dd: 16 }).state, 'failed');
  assert.equal(GOALS.drawdown.check({ ...k, dd: 12 }).state, 'ok');
  assert.equal(GOALS.index.check({ ...k, returnPct: 5, indexPct: 2 }).state, 'ok');
  assert.equal(GOALS.index.check({ ...k, returnPct: 5, indexPct: 2, trades: 2 }).state, 'open');
});

test('Saisonende: Auswertung, Erfahrung und Abzeichen, Ergebnis im Saisonrückblick', async () => {
  const { g } = setup();
  const p = await reg(g, 'Ulla');
  const secs = stocksBySector(g);
  g.exp.goals.pick(p, ['sectors', 'nolever']);
  for (const s of secs.slice(0, 4)) { g.recordFill(fill(p, s, 'buy', 5)); p.trades = (p.trades ?? 0) + 2; }
  // laufender Rückblick zeigt den Fortschritt
  const live = g.review.build(p);
  assert.equal(live.goals.final, false);
  assert.equal(live.goals.list.length, 2);
  const xp0 = p.xp ?? 0;
  for (const x of [...g.players.values()]) x.trades = Math.max(x.trades ?? 0, 0);
  const n = g.season.n;
  g.endSeason();
  assert.equal(g.season.n, n + 1);
  assert.equal(p.seasonGoals.n, n);
  assert.deepEqual(p.seasonGoals.result.map((x) => x.state), ['ok', 'ok']);
  assert.ok(p.achievements.includes('goal_first') && p.achievements.includes('goal_double'));
  assert.ok((p.xp ?? 0) >= xp0 + 2 * (settings.game.expGoalXp ?? 150));
  assert.ok(p.inbox.some((i) => /Saisonziele: 2 von 2/.test(i.title)));
  // gespeicherter Rückblick der alten Saison enthält das Ergebnis
  const rv = g.review.view(p, n).review;
  assert.equal(rv.goals.final, true);
  assert.equal(rv.goals.hits, 2);
  // neue Saison: wieder wählbar, alte Ziele zählen nicht mehr in „Mein Tag“
  assert.ok(g.todo.view(p).items.some((i) => i.id === `goals-pick-${g.season.n}`));
  assert.equal(g.exp.goals.view(p).picked.length, 0);
});

test('Saisonziele abgeschaltet: keine Einträge, Wählen verweigert', async () => {
  const { g } = setup();
  const p = await reg(g, 'Vera');
  settings.game.expGoals = false;
  try {
    assert.throws(() => g.exp.goals.pick(p, ['index']), /abgeschaltet/);
    assert.ok(!g.todo.view(p).items.some((i) => i.id.startsWith('goal')));
  } finally { settings.game.expGoals = true; }
});
