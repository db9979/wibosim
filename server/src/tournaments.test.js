import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-tour-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { seedOrder, roundName } = await import('./tournaments.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-t-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const player = async (g, name, elo) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.elo = elo; return p; };
const admin = async (g) => { const a = await player(g, 'Spielleitung', 1000); a.isAdmin = true; return a; };
const endRunning = (ctx, t) => {
  for (const m of t.rounds[t.round]) if (m.status === 'running') ctx.g.bat.list.find((b) => b.id === m.battleId).endsAt = Date.now() - 1;
  step(ctx, 2);
};

test('Setzliste: Standard-Bracket und Rundennamen', () => {
  assert.deepEqual(seedOrder(4), [1, 4, 2, 3]);
  assert.deepEqual(seedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.equal(seedOrder(16).length, 16);
  assert.equal(roundName(2, 3), 'Finale');
  assert.equal(roundName(0, 3), 'Viertelfinale');
});

test('Turnier: Anmeldung, Elo-Setzliste mit Freilosen, Gleichstand nach Setzplatz, Sieger mit Erfolg, XP und Ruhmeshalle', async () => {
  const ctx = setup();
  const { g } = ctx;
  const adm = await admin(g);
  const ps = [];
  for (const [n, e] of [['Eins', 1400], ['Zwei', 1300], ['Drei', 1200], ['Vier', 1100], ['Fünf', 1000], ['Sechs', 900]]) ps.push(await player(g, n, e));
  assert.throws(() => g.adminAction(adm, 'tournament', { value: { op: 'create', name: 'Pokal', size: 5, mode: 'classic', durationMin: 5, signupMin: 10 } }), /Größe/);
  const det = g.adminAction(adm, 'tournament', { value: { op: 'create', name: 'Herbstpokal', size: 8, mode: 'classic', durationMin: g.bat.durations()[0], signupMin: 10 } });
  const t = g.tour.get(det.id);
  for (const p of ps) g.tour.join(p, t.id);
  assert.throws(() => g.tour.join(ps[0], t.id), /bereits angemeldet/);
  g.tour.leave(ps[5], t.id);                        // Abmelden vor Anmeldeschluss
  assert.equal(t.players.length, 5);
  t.signupEndsAt = Date.now() - 1;
  step(ctx);
  assert.equal(t.status, 'running');
  assert.equal(t.totalRounds, 3);                   // 5 Spieler → 8er-Bracket
  assert.deepEqual(t.seeds.map((s) => s.name), ['Eins', 'Zwei', 'Drei', 'Vier', 'Fünf']);
  const r0 = t.rounds[0];
  assert.equal(r0.filter((m) => m.note === 'Freilos').length, 3, 'Setzplätze 1–3 haben Freilose');
  const live = r0.find((m) => m.status === 'running');
  assert.deepEqual([live.aName, live.bName], ['Vier', 'Fünf']);
  assert.throws(() => g.tour.leave(ps[0], t.id), /Abmelden/);
  assert.ok(g.bat.live().some((l) => l.tournament === 'Herbstpokal'), 'Turnier-Battles erscheinen bei „Live zuschauen“');
  assert.ok(ps[3].inbox.some((i) => i.kind === 'tournament' && /Viertelfinale/.test(i.title)));
  // Klassisch ohne Trades: Gleichstand (0 %) → der besser Gesetzte (Vier) kommt weiter
  endRunning(ctx, t);
  assert.equal(r0.find((m) => m.aName === 'Vier').winnerName, 'Vier');
  assert.match(r0.find((m) => m.aName === 'Vier').note, /Gleichstand/);
  assert.equal(t.round, 1);
  // Halbfinale: Eins–Vier, Zwei–Drei; Zwei gewinnt per Rendite (mehr Bargeld → höhere Rendite)
  const zwei = g.bat.active(ps[1].id);
  assert.ok(zwei, 'Halbfinale läuft');
  ps[1].cash += 1000;
  endRunning(ctx, t);
  assert.deepEqual(t.rounds[1].map((m) => m.winnerName), ['Eins', 'Zwei']);
  assert.equal(t.round, 2);
  ps[1].cash += 5000;
  const xp0 = ps[1].xp;
  endRunning(ctx, t);
  assert.equal(t.status, 'done');
  assert.equal(t.winnerName, 'Zwei');
  assert.equal(t.runnerUpName, 'Eins');
  assert.ok(ps[1].achievements.includes('tournament_win'));
  assert.ok(ps[1].xp >= xp0 + settings.game.tournamentWinXp);
  assert.equal(g.tour.hall[0].winner, 'Zwei');
  assert.equal(g.prog.refresh().tournamentHall[0].winner, 'Zwei');
  assert.ok(ps[4].inbox.some((i) => i.kind === 'tournament' && /beendet/.test(i.title)));
  // Posteingang in Du-Form: Freilos erklärt, Aus mit Gegner und Platz, Gleichstand nach Setzplatz, Sieger und Finalist
  const tt = (p) => p.inbox.filter((i) => i.kind === 'tournament').map((i) => `${i.title} | ${i.text}`);
  assert.ok(tt(ps[0]).some((x) => x.startsWith('Freilos – weiter ins Halbfinale · Herbstpokal | Diese Runde hattest du ein Freilos und stehst direkt im Halbfinale.')), tt(ps[0]).join('\n'));
  assert.ok(tt(ps[4]).some((x) => /^Aus im Viertelfinale · Herbstpokal \| Gleichstand mit Vier .*Vier war besser gesetzt und kommt weiter\. Platz 5 von 5\.$/.test(x)), tt(ps[4]).join('\n'));
  assert.ok(tt(ps[2]).some((x) => /^Aus im Halbfinale · Herbstpokal \| Im Halbfinale fehlten dir gegen Zwei [\d,]+ Punkte \(.*\)\. Platz 3–4 von 5\.$/.test(x)), tt(ps[2]).join('\n'));
  assert.ok(tt(ps[1]).some((x) => x.startsWith('Turniersieg! · Herbstpokal | Du hast das Turnier gewonnen – im Finale gegen Eins.')));
  assert.ok(tt(ps[0]).some((x) => x.startsWith('Platz 2 · Herbstpokal | Turniersieg für Zwei.')));
  for (const p of ps) for (const x of tt(p)) assert.doesNotMatch(x, /ausgeschieden|-\d|\d\.\d\d %/, x);
  assert.equal(g.tour.view(ps[1]).list[0].rounds.length, 3);
});

test('Turnier: wer beim Rundenstart noch in einem Battle ist, auf den wird eine Rundendauer gewartet, dann kampflos; Annullierung durch Sperre', async () => {
  const ctx = setup();
  const { g } = ctx;
  const adm = await admin(g);
  const a = await player(g, 'Anna', 1300), b = await player(g, 'Ben', 1200), c = await player(g, 'Cleo', 1100), d = await player(g, 'Dirk', 1000);
  const t = g.tour.create(adm, { name: 'Blitzturnier', size: 4, mode: 'arena', durationMin: g.bat.durations()[0], signupMin: 5 });
  for (const p of [a, b, c, d]) g.tour.join(p, t.id);
  g.bat.queueJoin(a, 'arena', g.bat.durations()[0], true);        // Anna spielt schon gegen den Index-Bot
  assert.ok(g.bat.active(a.id)?.bot);
  t.signupEndsAt = Date.now() - 1;
  step(ctx);
  const m1 = t.rounds[0][0];                                       // Anna (1) – Dirk (4)
  assert.equal(m1.status, 'pending', 'Paarung wartet, statt sofort kampflos auszugehen');
  assert.match(m1.note, /Wartet/);
  m1.waitSince -= g.bat.durations()[0] * 60_000;                   // eine Rundendauer gewartet
  step(ctx);
  assert.equal(m1.winnerName, 'Dirk');
  assert.match(m1.note, /anderen Battle/);
  const m2 = t.rounds[0][1];                                       // Ben (2) – Cleo (3)
  assert.equal(m2.status, 'running');
  g.adminAction(adm, 'ban', { id: c.id });                         // Cleo gesperrt → Ben kommt weiter
  step(ctx);
  assert.equal(m2.winnerName, 'Ben');
  assert.equal(t.round, 1);
  assert.equal(t.rounds[1][0].status, 'running');                  // Finale Dirk – Ben
  g.tour.cancel(t, 'Test');
  assert.equal(t.status, 'cancelled');
  assert.equal(g.bat.active(b.id), undefined, 'laufendes Turnier-Battle wird annulliert');
});

test('Turnier: Zustand übersteht einen Neustart und läuft weiter; Wochenturnier wird automatisch angelegt', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const ps = [];
  for (const [n, e] of [['Nord', 1200], ['Süd', 1100], ['Ost', 1000], ['West', 900]]) ps.push(await player(g, n, e));
  const t = g.tour.create(null, { name: 'Dauerturnier', size: 4, mode: 'classic', durationMin: g.bat.durations()[0], signupMin: 5 });
  for (const p of ps) g.tour.join(p, t.id);
  t.signupEndsAt = Date.now() - 1;
  step(ctx);
  assert.equal(t.rounds[0].filter((m) => m.status === 'running').length, 2);
  g.flush(true);
  ctx.store.close();
  const ctx2 = setup(dir, ctx.clock.t);
  const t2 = ctx2.g.tour.get(t.id);
  assert.equal(t2.status, 'running');
  assert.equal(t2.rounds[0][0].status, 'running');
  ps[0].id && (ctx2.g.players.get(ps[0].id).cash += 500);
  ps[1].id && (ctx2.g.players.get(ps[1].id).cash += 500);
  endRunning(ctx2, t2);
  assert.deepEqual(t2.rounds[0].map((m) => m.winnerName), ['Nord', 'Süd']);
  assert.equal(t2.round, 1);

  settings.game.tournamentWeekly = true;
  step(ctx2);
  settings.game.tournamentWeekly = false;
  const auto = ctx2.g.tour.list.find((x) => x.auto);
  assert.ok(auto, 'Wochenturnier angelegt');
  assert.equal(auto.status, 'signup');
  assert.ok(ctx2.g.bat.durations().includes(auto.durationMin));
});

test('Turnier: Spieler im laufenden Turnier für Einladungen und Warteschlange gesperrt; wartende Paarung startet, sobald der Gegner frei ist', async () => {
  const ctx = setup();
  const { g } = ctx;
  const adm = await admin(g);
  const a = await player(g, 'Ada', 1300), b = await player(g, 'Bea', 1200), c = await player(g, 'Cem', 1100), d = await player(g, 'Dan', 1000), e = await player(g, 'Eli', 900);
  const dur = g.bat.durations()[0];
  const t = g.tour.create(adm, { name: 'Sperrturnier', size: 4, mode: 'arena', durationMin: dur, signupMin: 5 });
  for (const p of [a, b, c, d]) g.tour.join(p, t.id);
  g.bat.queueJoin(a, 'arena', dur, true);                          // Ada spielt vor Turnierstart noch gegen den Bot
  t.signupEndsAt = Date.now() - 1;
  step(ctx);
  assert.equal(g.tour.engaged(a.id)?.id, t.id);
  // gesperrt: Herausforderung (beide Richtungen), Annehmen, Warteschlange
  // Dan wartet auf Ada (Paarung verschoben) – ist also im Turnier, aber in keinem Battle
  assert.equal(g.bat.active(d.id), undefined);
  assert.throws(() => g.bat.challenge(d, 'Eli', dur, 'arena'), /Turnier „Sperrturnier“/);
  assert.throws(() => g.bat.challenge(e, 'Dan', dur, 'arena'), /Dan spielt gerade im Turnier/);
  assert.throws(() => g.bat.queueJoin(d, 'arena', dur), /Du spielst gerade im Turnier/);
  // Einladung von vor dem Turnier: Annehmen ist gesperrt
  g.tour.cancel(t, 'Test');
  assert.equal(g.tour.engaged(d.id), null, 'nach dem Turnier wieder frei');
  const f = await player(g, 'Fey', 950);
  const inv = g.bat.challenge(f, 'Bea', dur, 'arena');
  g.bat.queueJoin(e, 'arena', dur, true);                          // Eli im Bot-Battle → Bea wartet im neuen Turnier
  const t2 = g.tour.create(adm, { name: 'Zweites', size: 4, mode: 'arena', durationMin: dur, signupMin: 5 });
  for (const p of [b, c, d, e]) g.tour.join(p, t2.id);
  t2.signupEndsAt = Date.now() - 1;
  step(ctx);
  assert.throws(() => g.bat.respond(b, inv.id, true), /Du spielst gerade im Turnier/);
});

test('Turnier: wartende Paarung startet nach dem anderen Battle; beide verhindert → der besser Gesetzte, nie ohne Sieger', async () => {
  const ctx = setup();
  const { g } = ctx;
  const adm = await admin(g);
  const a = await player(g, 'Ina', 1300), b = await player(g, 'Jan', 1200), c = await player(g, 'Kai', 1100), d = await player(g, 'Lea', 1000);
  const dur = g.bat.durations()[0];
  const t = g.tour.create(adm, { name: 'Warteturnier', size: 4, mode: 'arena', durationMin: dur, signupMin: 5 });
  for (const p of [a, b, c, d]) g.tour.join(p, t.id);
  g.bat.queueJoin(a, 'arena', dur, true);                          // Ina (1) noch im Bot-Battle
  g.bat.queueJoin(c, 'arena', dur, true);                          // Kai (3) ebenso
  t.signupEndsAt = Date.now() - 1;
  step(ctx);
  const [m1, m2] = t.rounds[0];                                    // Ina – Lea, Jan – Kai
  assert.equal(m1.status, 'pending');
  assert.equal(m2.status, 'pending');
  // Inas Bot-Battle endet → Spiel beginnt (nicht kampflos)
  g.bat.active(a.id).endsAt = Date.now() - 1;
  step(ctx, 2);
  assert.equal(m1.status, 'running', 'startet, sobald Ina frei ist');
  assert.equal(m1.note, '');
  // Jan zusätzlich verhindert (Bot-Battle direkt gestartet) und Frist abgelaufen: der besser Gesetzte (Jan, 2) kommt weiter
  g.bat.start(b, { id: 'bot:index', name: 'Index', elo: 1000, bot: true }, 'arena', dur);
  m2.waitSince -= dur * 60_000;
  step(ctx);
  assert.equal(m2.status, 'done');
  assert.equal(m2.winnerName, 'Jan');
  assert.match(m2.note, /besser Gesetzte/);
});

test('Sonderturnier ohne Sieger kommt nicht in die Ruhmeshalle', async () => {
  const { g } = setup();
  const n = g.evt.hall.length;
  g.evt.onTournamentEnd({ id: 'x', name: 'Leer', mode: 'smallcaps', seeds: [], winner: null, winnerName: null });
  assert.equal(g.evt.hall.length, n);
});
