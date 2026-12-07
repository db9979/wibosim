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

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, agmEnabled: true });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hv-'));
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };

test('Hauptversammlung: Aktionäre stimmen ab, geeinte Spieler überstimmen die Fonds, Beschlüsse wirken', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('NRDW');
  const a = (await g.register({ name: 'Aktionärin', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Zaungast', password: 'geheim123' })).player;
  a.positions.NRDW = { qty: 4000, avgCost: s.last };
  g.agm.state.meetings = [];   // automatisch angesetzte HVs aus dem Weg räumen
  const m = g.agm.announce(s);
  assert.equal(m.status, 'open');
  assert.ok(m.items.length >= 2);
  // Fondshaltung auf den Mittelwert festlegen – in seltenen Ausreißern (Fonds > 83 % einig) siegen sonst die Fonds
  for (const it of m.items) it.inst = it.advice === 'yes' ? 0.66 : 0.36;
  assert.ok(m.endsAt > ctx.clock.t);
  assert.ok(g.calendar().items?.some?.((i) => i.kind === 'agm') ?? true);
  assert.throws(() => g.agm.vote(b, m.id, { [m.items[0].key]: 'yes' }), /Aktionäre/);
  assert.throws(() => g.agm.announce(s), /bereits/);
  // a stimmt bei allem gegen die Empfehlung
  const choices = Object.fromEntries(m.items.map((it) => [it.key, it.advice === 'yes' ? 'no' : 'yes']));
  const v = g.agm.vote(a, m.id, choices);
  assert.deepEqual(v.mine, choices);
  assert.equal(v.myQty, 4000);
  const cash0 = a.cash;
  const div = m.items.find((it) => it.key === 'dividend');
  // bis zum Ende laufen lassen
  for (let i = 0; i < 400 && g.agm.open.some((x) => x.id === m.id); i++) step(ctx);
  assert.ok(!g.agm.open.some((x) => x.id === m.id), 'Versammlung beendet');
  const h = g.agm.state.history.find((x) => x.id === m.id) ?? g.agm.state.history[0];
  assert.equal(h.symbol, 'NRDW');
  for (const r of h.results) assert.equal(r.ok ? 'yes' : 'no', choices[r.key], `${r.key}: geeinte Spieler (4000 Stimmen) schlagen die gespaltenen Fonds (6000)`);
  if (div && choices.dividend === 'yes') assert.ok(a.cash >= cash0 + 4000 * div.amount - 0.01, 'Sonderdividende gezahlt');
  assert.ok(g.news.some((n) => n.title.startsWith('Hauptversammlung')));
});

test('Hauptversammlung: Stimmen zählen nur mit Bestand bis zum Ende; Planung je Saison', async () => {
  const ctx = setup();
  const { g } = ctx;
  step(ctx, 2);
  const s = g.stocks.get('HNSA');
  const p = (await g.register({ name: 'Wechsler', password: 'geheim123' })).player;
  p.positions.HNSA = { qty: 10_000, avgCost: s.last };
  g.agm.state.meetings = [];
  const m = g.agm.announce(s);
  g.agm.vote(p, m.id, Object.fromEntries(m.items.map((it) => [it.key, it.advice === 'yes' ? 'no' : 'yes'])));
  p.positions.HNSA.qty = 0;   // verkauft → Stimmen verfallen
  for (let i = 0; i < 400 && g.agm.open.some((x) => x.id === m.id); i++) step(ctx);
  const h = g.agm.state.history.find((x) => x.id === m.id) ?? g.agm.state.history[0];
  assert.equal(h.playerVotes, 0);
  for (const r of h.results) assert.equal(r.players.yes + r.players.no, 0);
  // Planung: über mehrere Tage werden Hauptversammlungen einberufen, je Aktie höchstens einmal je Saison
  for (let i = 0; i < 60 * 6; i++) step(ctx);
  const held = Object.keys(g.agm.state.held);
  assert.ok(held.length >= 6, `einige HVs geplant (${held.length})`);
  const all = [...g.agm.state.history.map((x) => x.symbol), ...g.agm.open.map((x) => x.symbol)];
  assert.equal(new Set(all).size, all.length, 'keine Aktie doppelt');
});
