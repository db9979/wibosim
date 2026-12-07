// Battles am Wochenende (Zeitraffer): Battle-Uhr pausiert ohne Handel, Krypto-Battle rund um die Uhr, Montags-Tipp und
// Wochenend-Portfolio mit Abgabe, Abgabeschluss, Wertung, Index-Bot, Rivalen und K.-o.-Turnier in einem Wochenend-Modus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wk-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { BATTLE_MODES, battleIntro } = await import('./battles.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wk-'))) {
  const clock = { t: Date.now() };
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: (id, m) => sent.push({ id, ...m }) });
  return { g, clock, dir, sent };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const player = async (g, name, elo = 1000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.elo = elo; return p; };
/** Börse „zu“ (ohne Abend-/Wochenendhandel) bzw. wieder offen – nur für die Battle-Uhr, ohne Phasenmaschine */
const closed = (g) => { g.market.phase = 'closed'; g.market.after = null; g.phaseInfo = { ...(g.phaseInfo ?? {}), after: null }; };

test('Battle-Uhr: ohne Handel pausiert, Ende verschiebt sich, Meldung an beide; Krypto läuft weiter', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const a = await player(g, 'Uhra'), b = await player(g, 'Uhrb');
  until(ctx, () => g.market.phase === 'continuous');
  g.bat.challenge(a, 'Uhrb', g.bat.durations()[1], 'arena');
  const bt = g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  assert.equal(bt.clock, 'market');
  assert.match(sent.find((m) => m.type === 'battle' && m.id === a.id).intro, /im Battle zählt nur dieses Depot/);
  const end0 = bt.endsAt;
  closed(g);
  bt.lastTick = Date.now() - 60_000;   // eine Minute ohne Handel
  g.bat.tick();
  assert.equal(bt.paused, true);
  assert.ok(bt.endsAt >= end0 + 59_000, 'Ende um die Pause verschoben');
  assert.ok(bt.pausedMs >= 59_000);
  assert.ok(sent.some((m) => m.type === 'battle' && m.update && m.battle.paused && m.id === b.id), 'Meldung „pausiert“');
  const v = g.bat.view(bt, a.id);
  assert.ok(v.remainMs > 0 && v.paused);
  assert.ok(g.bat.live().find((x) => x.id === bt.id).paused);
  // wieder offen: Uhr läuft, Ende bleibt verschoben
  g.market.phase = 'continuous';
  g.bat.tick();
  assert.equal(bt.paused, false);
  // ohne Einstellung: keine Pause
  g.cfg.battlePauseClosed = false;
  closed(g);
  const e1 = bt.endsAt;
  bt.lastTick = Date.now() - 60_000;
  g.bat.tick();
  assert.equal(bt.paused, false);
  assert.equal(bt.endsAt, e1);
  g.cfg.battlePauseClosed = true;
  g.bat.annul(bt, 'Test');

  // Krypto: nur rund um die Uhr gehandelte Werte, Uhr läuft durchgehend
  g.market.phase = 'continuous';
  g.bat.challenge(a, 'Uhrb', g.bat.durations()[1], 'crypto');
  const c = g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  assert.equal(c.clock, 'always');
  assert.ok(c.rules.symbols.includes('WIBC'));
  assert.throws(() => g.placeOrder(a, { symbol: 'NVLT', side: 'buy', type: 'market', qty: 1, account: 'battle' }), /Im Battle nur erlaubt/);
  closed(g);
  g.placeOrder(a, { symbol: 'WIBC', side: 'buy', type: 'market', qty: 5, account: 'battle' });
  assert.ok(g.battleAccounts.get(c.aAcc).positions.WIBC, 'WiboCoin auch bei geschlossener Börse');
  const ce = c.endsAt;
  c.lastTick = Date.now() - 60_000;
  g.bat.tick();
  assert.equal(c.paused, false);
  assert.equal(c.endsAt, ce);
  assert.match(battleIntro(c, 50_000), /rund um die Uhr/);
  g.bat.annul(c, 'Test');
});

test('Montags-Tipp: Abgabe bis Abgabeschluss, Wertung nach der Eröffnungsauktion, fehlender Tipp verliert', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Tippa'), b = await player(g, 'Tippb');
  until(ctx, () => g.market.phase === 'continuous');
  assert.ok(BATTLE_MODES.montip.weekend);
  g.bat.challenge(a, 'Tippb', 5, 'montip');
  assert.equal(g.bat.mine(b.id).invites[0].durationMin, 0, 'feste Dauer');
  const bt = g.bat.respond(b, g.bat.mine(b.id).invites[0].id, true);
  assert.equal(bt.wkKind, 'tip');
  assert.equal(bt.clock, 'fixed');
  assert.equal(bt.aAcc, undefined, 'kein Battle-Depot');
  const slot = g.bat.wk.slots[bt.wkSlot];
  assert.equal(slot.tip.length, 5);
  const sym = slot.tip[0];
  assert.throws(() => g.bat.wkEntry(a, { tip: { [sym]: slot.ref[sym] * 3 } }), /zwischen/);
  assert.throws(() => g.bat.wkEntry(a, { tip: {} }), /mindestens einen/);
  g.bat.wkEntry(a, { tip: Object.fromEntries(slot.tip.map((s) => [s, slot.ref[s]])) });
  const va = g.bat.mine(a.id).active.wk;
  assert.equal(Object.keys(va.mine.tip).length, 5);
  assert.equal(va.oppDone, false);
  assert.equal(g.bat.mine(b.id).active.wk.a, null, 'fremde Abgabe vor dem Schluss verborgen');
  const spec = g.bat.spectate('zuschauer', bt.id).wk;
  assert.ok(spec.mine === null && spec.a === null && spec.b === null, 'Zuschauer sehen vor dem Schluss keine Abgaben');
  // Abgabeschluss
  ctx.clock.t = slot.lockAt + 500;
  g.tick();
  assert.equal(slot.locked, true);
  assert.throws(() => g.bat.wkEntry(b, { tip: { [sym]: slot.ref[sym] } }), /Abgabeschluss/);
  assert.ok(g.bat.mine(b.id).active.wk.a.tip, 'nach dem Schluss sichtbar');
  // Eröffnung des Handelstags → Wertung
  until(ctx, () => bt.status === 'done', 60);
  assert.ok(slot.tipOpen[sym] > 0);
  assert.ok(bt.bReturn <= -9.99, 'kein Tipp = 10 % Abweichung');
  assert.ok(bt.aReturn > bt.bReturn);
  assert.equal(bt.winner, 'Tippa');
  assert.ok(bt.wkResult?.tip?.[0]?.open > 0, 'Kurse im Verlauf');
  assert.ok(a.elo > 1000 && b.elo < 1000, 'Elo wie bei jedem Battle');
});

test('Wochenend-Portfolio: Zielgewichte prüfen, Index-Bot hält den WIBO-10, Wertung zum Termin; Rivalen geben selbst ab', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Depota');
  until(ctx, () => g.market.phase === 'continuous');
  g.bat.queueJoin(a, 'wkpf', undefined, true);
  const bt = g.bat.active(a.id);
  assert.equal(bt.wkKind, 'pf');
  assert.throws(() => g.bat.wkEntry(a, { pf: { NVLT: 80, WIBC: 30 } }), /nur gelistete Aktien/);
  assert.throws(() => g.bat.wkEntry(a, { pf: { NVLT: 101 } }), /Gewicht/);
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.allDay).map((s) => s.symbol);
  assert.throws(() => g.bat.wkEntry(a, { pf: Object.fromEntries(syms.slice(0, 9).map((s) => [s, 5])) }), /Höchstens 8/);
  assert.throws(() => g.bat.wkEntry(a, { pf: { [syms[0]]: 60, [syms[1]]: 50 } }), /höchstens 100/);
  g.bat.wkEntry(a, { pf: { NVLT: 60 } });
  const slot = g.bat.wk.slots[bt.wkSlot];
  ctx.clock.t = slot.lockAt + 500;
  g.tick();
  assert.ok(slot.lockPx.NVLT > 0 && slot.idxLock > 0);
  // vor der Wertung: laufende Rendite aus aktuellen Kursen; Kurs NVLT +10 %, Index unverändert
  g.stocks.get('NVLT').last = slot.lockPx.NVLT * 1.1;
  assert.ok(Math.abs(g.bat.view(bt, a.id).aReturn - 6) < 0.01, '60 % × 10 % = 6 %');
  until(ctx, () => bt.status === 'done', 60);
  assert.ok(slot.pfPx && slot.idxEval > 0, 'Kurse zum Wertungstermin festgehalten');
  const want = 60 * (slot.pfPx.NVLT / slot.lockPx.NVLT - 1);
  assert.ok(Math.abs(bt.aReturn - want) < 0.001);
  assert.ok(Math.abs(bt.bReturn - 100 * (slot.idxEval / slot.idxLock - 1)) < 0.001, 'Index-Bot = WIBO-10');
  assert.equal(bt.winner, Math.abs(bt.aReturn - bt.bReturn) < 0.01 ? null : bt.aReturn > bt.bReturn ? 'Depota' : bt.bName);

  // Rivale im Wochenend-Modus: gibt beim Start selbst ab
  const r = await player(g, 'Rivalo');
  r.rival = { char: 'max', mem: {} };
  g.bat.challenge(a, 'Rivalo', 0, 'montip');
  const bt2 = g.bat.respond(r, g.bat.mine(r.id).invites[0].id, true);
  const s2 = g.bat.wk.slots[bt2.wkSlot];
  assert.equal(Object.keys(s2.entries[r.id].tip).length, 5);
  assert.ok(s2.entries[r.id].auto);
});

test('Wochenend-Sonderturnier: Arten im Wechsel, Montags-Tipp-Turnier entscheidet alle Runden mit einer Abgabe', async () => {
  const ctx = setup();
  const { g } = ctx;
  assert.deepEqual([0, 1, 2].map((i) => { g.evt.weekendN = i; return g.evt.nextType(); }), ['crypto', 'montip', 'wkpf']);
  g.cfg.evtWeekendSet = 'classic';
  g.evt.weekendN = 0;
  assert.equal(g.evt.nextType(), 'smallcaps');
  g.cfg.evtWeekendSet = 'weekend';
  const ps = [];
  for (const [n, e] of [['Eins', 1400], ['Zwei', 1300], ['Drei', 1200], ['Vier', 1100]]) ps.push(await player(g, n, e));
  until(ctx, () => g.market.phase === 'continuous');
  const t = g.evt.createSpecial('montip', { signupEndsAt: Date.now() + 60_000, size: 4 });
  assert.equal(g.evt.view(null).types.montip.modeName, 'Montags-Tipp');
  for (const p of ps) g.tour.join(p, t.id);
  t.signupEndsAt = Date.now() - 1;
  step(ctx);
  assert.equal(t.status, 'running');
  const bts = g.bat.list.filter((x) => x.tournament?.id === t.id);
  assert.equal(bts.length, 2);
  const slot = g.bat.wk.slots[bts[0].wkSlot];
  assert.equal(bts[1].wkSlot, slot.key);
  // „Vier“ tippt den Schlusskurs, „Eins“ und „Zwei“ 40 % daneben, „Drei“ gar nicht (10 %) → Finale Vier gegen Drei
  g.bat.wkEntry(ps[3], { tip: Object.fromEntries(slot.tip.map((s) => [s, slot.ref[s]])) });
  g.bat.wkEntry(ps[0], { tip: Object.fromEntries(slot.tip.map((s) => [s, +(slot.ref[s] * 1.4).toFixed(2)])) });
  g.bat.wkEntry(ps[1], { tip: Object.fromEntries(slot.tip.map((s) => [s, +(slot.ref[s] * 0.6).toFixed(2)])) });
  ctx.clock.t = slot.lockAt + 500;
  g.tick();
  until(ctx, () => t.status === 'done', 120);
  assert.equal(t.winnerName, 'Vier', 'Finale am Handelstag mit derselben Abgabe sofort gewertet');
  assert.ok(ps[3].achievements.includes('evt_special_win'));
});
