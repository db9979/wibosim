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
  // Bezug je Spieler: Indikation beim Tipp; beide haben zur selben Zeit getippt
  assert.ok(q.refs[a.id] > 0 && q.refs[b.id] > 0);
  const winner = q.won.includes(a.id) ? a : b, loser = winner === a ? b : a;
  assert.equal(q.won.length, 1);
  // Sicherheit „normal“ (Standard): Treffer +7,5, Fehltipp −12,5 (quadratische Regel)
  assert.equal(g.predict.state.scores[winner.id].pts, 7.5);
  assert.equal(g.predict.state.scores[loser.id].pts, -12.5);
  assert.equal(winner.xp - loser.xp, 3, 'Treffer: 3 XP mehr als ein Fehltipp');
  assert.equal(g.predict.view(loser).done.find((x) => x.id === idx.id).got, -12.5);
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

const { tipPoints, confProb, CONF, PTS } = await import('./predict.js');

test('Tippspiel-Punkte: Einsatz nach Sicherheit, ehrliche Regel, raten kostet, Markt folgen bringt fast nichts', () => {
  // ja/nein ohne Vorwissen: vorsichtig +3,6/−4,4, normal +7,5/−12,5, sicher +9,6/−22,4
  assert.deepEqual(CONF.map((c) => [tipPoints({ kind: 'index_open', n: 2, lvl: c.lvl, hit: true }), tipPoints({ kind: 'index_open', n: 2, lvl: c.lvl, hit: false })]), [[3.6, -4.4], [7.5, -12.5], [9.6, -22.4]]);
  // ehrlich: Bei wahrer Trefferchance p ist die Stufe am besten, deren Wahrscheinlichkeit p am nächsten liegt
  const ev = (p, lvl, x) => p * tipPoints({ ...x, lvl, hit: true }) + (1 - p) * tipPoints({ ...x, lvl, hit: false });
  const bin = { kind: 'index_open', n: 2 };
  for (const [p, best] of [[0.6, 1], [0.75, 2], [0.92, 3]]) {
    const evs = CONF.map((c) => ev(p, c.lvl, bin));
    assert.equal(evs.indexOf(Math.max(...evs)) + 1, best, `p = ${p}`);
  }
  // raten kostet im Mittel Punkte – auf jeder Stufe, auch bei der Branchenfrage mit vielen Antworten
  for (const c of CONF) {
    assert.ok(ev(0.5, c.lvl, bin) <= 0);
    assert.ok(ev(1 / 9, c.lvl, { kind: 'sector', n: 9 }) < 0);
  }
  // Zinsfrage: wer der Markterwartung (90 % „halten“) folgt, bekommt kaum etwas und riskiert viel
  const follow = { kind: 'cb', n: 3, b: 0.9 };
  assert.ok(tipPoints({ ...follow, lvl: 3, hit: true }) <= 1);
  assert.ok(tipPoints({ ...follow, lvl: 3, hit: false }) <= -5);
  // Abweichung von der Erwartung lohnt bei Treffer deutlich
  assert.ok(tipPoints({ kind: 'cb', n: 3, b: 0.08, lvl: 2, hit: true }) >= PTS.cb);
  assert.ok(confProb(0.5, 3) > confProb(0.5, 1));
});

test('Tippspiel: Sicherheit wählen, Tagesrunde ab Eröffnung, Indexfrage misst gegen die Indikation beim Tipp', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = (await g.register({ name: 'Mittag', password: 'geheim123' })).player;
  // bis zur Eröffnung: Tagesrunde „Schließt der WIBO-10 morgen höher?“, Tipps bis Handelsschluss
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) step(ctx);
  const v = g.predict.view(a);
  const dq = v.open.find((q) => q.kind === 'index_close');
  assert.ok(dq, 'Tagesfrage angelegt');
  assert.equal(dq.round, 'day');
  const st = g.clock.state();
  assert.equal(dq.lockAt, st.closeAt);
  assert.equal(dq.options[0].pay.length, 3, 'Einsatz je Sicherheit sichtbar');
  assert.throws(() => g.predict.tip(a, dq.id, 'up', 7), /Sicherheit/);
  g.predict.tip(a, dq.id, 'up', 3);
  assert.equal(g.predict.view(a).open.find((q) => q.id === dq.id).mineLvl, 3);
  // Handelsschluss: Bezug festgehalten, Frage gesperrt
  for (let i = 0; i < 400 && !g.afterHours(); i++) step(ctx);
  const q = g.predict.qs.find((x) => x.id === dq.id);
  assert.equal(q.status, 'locked');
  assert.ok(Number.isFinite(q.ref));
  assert.throws(() => g.predict.tip(a, dq.id, 'down'), /geschlossen/);
  // Abendrunde: Indexfrage, Bezug ist die vorbörsliche Indikation beim Tipp
  const io = g.predict.view(a).open.find((x) => x.kind === 'index_open');
  assert.ok(io && /Indikation/.test(io.text));
  g.predict.tip(a, io.id, 'down', 1);
  const raw = g.predict.qs.find((x) => x.id === io.id);
  assert.ok(Math.abs(raw.refs[a.id] / g.predict.indexRef() - 1) < 1e-9);
  assert.match(g.predict.view(a).open.find((x) => x.id === io.id).text, /bei deinem Tipp/);
  // nächster Handelsschluss: Tagesfrage aufgelöst, Punkte nach Sicherheit „sicher“
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) step(ctx);
  for (let i = 0; i < 400 && !g.afterHours(); i++) step(ctx);
  assert.equal(q.status, 'done');
  assert.equal(q.got[a.id], q.correct === 'up' ? 9.6 : -22.4);
  // eine Tagesrunde je Handelstag
  assert.equal(g.predict.qs.filter((x) => x.kind === 'index_close' && x.day === q.day).length, 1);
});
