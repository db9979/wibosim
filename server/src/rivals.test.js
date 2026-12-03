import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { CHARACTERS, RIVAL_ORDER } = await import('./rivals.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: true, rivalsTarget: 8, rivalsMin: 2, rivalsMax: 8, rivalsInLeagues: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-r-'))), now: () => clock.t });
  return { g, clock };
}
const step = async ({ g, clock }, n = 1) => {
  for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); if (i % 15 === 1) await new Promise((r) => setImmediate(r)); }
  await g.rivals.ensure();
};
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('Rivalen: Auffüllen bis zur Teilnehmerzahl, pausieren bei mehr Menschen, nicht anmeldbar', async () => {
  const ctx = setup();
  const { g } = ctx;
  const humans = [await player(g, 'Anna'), await player(g, 'Ben')];
  await step(ctx, 2);
  assert.equal(g.rivals.active().length, 6, '8 Teilnehmer − 2 Menschen');
  assert.deepEqual(g.rivals.active().map((p) => p.rival.char).sort(), RIVAL_ORDER.slice(0, 6).sort());
  for (const r of g.rivals.active()) {
    assert.equal(r.cash, settings.game.startCash, 'gleiches Startkapital');
    assert.ok(r.name.startsWith(CHARACTERS[r.rival.char].name));
  }
  await assert.rejects(g.login('Max Momentum', 'irgendwas'), /falsch/);
  for (let i = 0; i < 5; i++) humans.push(await player(g, `Mensch${i}`));
  await step(ctx, 16);
  assert.equal(g.rivals.active().length, 2, 'Mindestzahl bleibt');
  assert.equal(g.rivals.all().length, 6, 'pausierte bleiben erhalten');
  // pausierte Rivalen erscheinen nicht in der Rangliste
  g.prog.refresh();
  assert.ok(!g.prog.rows.some((r) => r.name === g.rivals.all().find((p) => !p.rival.active).name));
});

test('Rivalen handeln über das Orderbuch, machen Politik und stehen „außer Konkurrenz“ in der Rangliste', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Anna');
  await step(ctx, 2500);
  const act = g.rivals.active();
  const traded = act.filter((p) => (p.trades ?? 0) > 0);
  assert.ok(traded.length >= 4, `mindestens 4 Rivalen handeln (${traded.map((p) => p.name)})`);
  for (const p of act) {
    assert.ok(Number.isFinite(g.equity(p)) && g.equity(p) > 0);
    if (!CHARACTERS[p.rival.char].short) for (const pos of Object.values(p.positions)) assert.ok(pos.qty >= 0, `${p.name} darf nicht short sein`);
  }
  assert.ok(act.filter((p) => p.party).length >= 4, 'Rivalen sind Parteimitglieder');
  // Rangliste: Kennzeichen, kein Rang, keine Liga
  const lb = g.prog.leaderboard();
  const rows = lb.equity.filter((r) => r.bot);
  assert.ok(rows.length > 0 && rows.every((r) => r.rank === null && r.outside));
  assert.ok(g.prog.league(a).table.every((r) => !r.bot));
  // Profil zeigt den Charakter
  const prof = g.social.publicProfile(act[0].name, a);
  assert.equal(prof.rival.char, act[0].rival.char);
  // In den Ligen mitspielen lassen
  settings.game.rivalsInLeagues = true;
  g.prog.refresh();
  assert.ok(g.prog.leaderboard().equity.filter((r) => r.bot).every((r) => r.rank > 0));
  settings.game.rivalsInLeagues = false;
});

test('Rivalen nehmen Battle-Einladungen an und ersetzen den Index-Bot in der Warteschlange', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = await player(g, 'Anna');
  const b = await player(g, 'Bert');
  await step(ctx, 2);
  const max = g.rivals.active().find((p) => p.rival.char === 'max');
  const old = Math.random;
  Math.random = () => 0.01;          // annehmen
  try {
    const inv = g.bat.challenge(a, max.name, g.bat.durations()[0], 'arena');
    inv.ts -= 60_000;               // Bedenkzeit vorbei
    await step(ctx, 3);
  } finally { Math.random = old; }
  const bt = g.bat.active(a.id);
  assert.ok(bt, 'Battle läuft');
  assert.equal(bt.b, max.id);
  // Warteschlange: nach der Wartezeit ein freier Rivale statt des Index-Bots
  g.bat.queueJoin(b, 'arena', g.bat.durations()[0]);
  g.bat.queue.get(b.id).ts -= 10 * 60_000;
  await step(ctx, 2);
  const bt2 = g.bat.active(b.id);
  assert.ok(bt2 && g.rivals.isRival(bt2.a === b.id ? bt2.b : bt2.a), 'Gegner ist ein Rivale');
});

test('Gelöschte Rivalen kommen nicht wieder; abschalten pausiert alle', async () => {
  const ctx = setup();
  const { g } = ctx;
  await step(ctx, 2);
  const doris = g.rivals.all().find((p) => p.rival.char === 'doris');
  const admin = await player(g, 'Chefin');
  admin.isAdmin = true;
  g.adminAction(admin, 'delete', { id: doris.id });
  await step(ctx, 16);
  assert.ok(!g.rivals.all().some((p) => p.rival.char === 'doris'));
  settings.game.rivalsEnabled = false;
  await step(ctx, 16);
  assert.equal(g.rivals.active().length, 0);
  settings.game.rivalsEnabled = true;
});
