import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-career-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { seasonPoints, careerWeights, careerRank, trophyOf, avgPercentile, yearOf, yearSpan, CAREER_RANKS, seasonChangeText } = await import('./career.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

const newGame = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-car-'))) => ({ g: new Game({ store: new Store(dir) }), dir });
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const base = { ranked: true, rank: 5, of: 20, percentile: 80, trades: 12, tierIndex: 1, leaguePos: 3, leagueN: 11, leagueChange: 'Klassenerhalt', returnPct: 8, indexPct: 2, goalsHit: 1, goalsN: 2, battleWins: 2, tourWins: 0, firmRank: null, firmMiles: 0 };

test('Punkteberechnung: Bausteine mit Begründung, Gewichte, Deckel', () => {
  const r = seasonPoints(base);
  const by = Object.fromEntries(r.parts.map((p) => [p.id, p]));
  assert.equal(by.rank.pts, 32, 'Perzentil 80 → 32');
  assert.equal(by.play.pts, 5);
  assert.equal(by.league.pts, 4 + 8, 'Silber (4) + Platz 3 von 11 (8)');
  assert.equal(by.alpha.pts, 6 + 5, '+6 Pp. gegen den Index, Plus am Ende');
  assert.equal(by.goals.pts, 6);
  assert.equal(by.battle.pts, 4);
  assert.equal(by.firm.pts, 0);
  assert.match(by.rank.why, /Platz 5 von 20/);
  assert.match(by.firm.why, /Keine eigene Firma/);
  assert.equal(r.raw, 32 + 5 + 12 + 11 + 6 + 4);
  assert.equal(r.total, r.raw);
  assert.equal(r.capped, false);
  // Sieger mit allem: Deckel greift
  const top = seasonPoints({ ...base, rank: 1, percentile: 100, tierIndex: 4, leaguePos: 1, leagueChange: 'Aufstieg', returnPct: 60, indexPct: 0, goalsHit: 3, goalsN: 3, battleWins: 9, tourWins: 3, firmRank: 1, firmOf: 4, firmName: 'Testwerk AG', firmMiles: 6 });
  assert.ok(top.raw > 150);
  assert.equal(top.total, 150);
  assert.equal(top.capped, true);
  assert.equal(top.parts.find((p) => p.id === 'battle').pts, 20, 'Battles und Turniere zusammen höchstens 20');
  assert.equal(top.parts.find((p) => p.id === 'firm').pts, 20);
  // Gewichte und eigener Deckel
  const w = careerWeights({ careerCap: 40, careerWRank: 200, careerWFirm: 0 });
  const r2 = seasonPoints({ ...base, firmRank: 1, firmOf: 3, firmName: 'X' }, w);
  assert.equal(r2.parts.find((p) => p.id === 'rank').pts, 64);
  assert.equal(r2.parts.find((p) => p.id === 'firm').pts, 0);
  assert.equal(r2.total, 40);
  // nicht gewertet und nicht gehandelt: nur Ziele/Battles/Firma
  const none = seasonPoints({ ranked: false, trades: 0, goalsHit: 0, battleWins: 1 });
  assert.equal(none.total, 2);
  assert.match(none.parts.find((p) => p.id === 'rank').why, /nicht gehandelt/);
  // Rendite gegen den Index in beide Richtungen: Rückstand kostet je Prozentpunkt 1, höchstens 10
  assert.equal(seasonPoints({ ...base, returnPct: -12, indexPct: 3 }).parts.find((p) => p.id === 'alpha').pts, -10);
  assert.equal(seasonPoints({ ...base, returnPct: -1, indexPct: 3 }).parts.find((p) => p.id === 'alpha').pts, -4);
  assert.match(seasonPoints({ ...base, returnPct: -12, indexPct: 3 }).parts.find((p) => p.id === 'alpha').why, /Abzug höchstens 10/);
  // Plus am Ende gleicht einen kleinen Rückstand teilweise aus: +2 % bei Index +4 % → −2 + 5
  assert.equal(seasonPoints({ ...base, returnPct: 2, indexPct: 4 }).parts.find((p) => p.id === 'alpha').pts, 3);
  // eine Saison ist nie negativ
  const bad = seasonPoints({ ranked: false, trades: 3, returnPct: -40, indexPct: 2 });
  assert.equal(bad.parts.find((p) => p.id === 'alpha').pts, -10);
  assert.equal(bad.total, 0);
});

test('Karriererang, Trophäe, Ø-Perzentil, Karrierejahr', () => {
  assert.equal(careerRank(0).title, 'Praktikant');
  assert.equal(careerRank(49).i, 0);
  assert.equal(careerRank(50).title, 'Junior-Händler');
  assert.equal(careerRank(99999).title, 'Börsenlegende');
  assert.equal(careerRank(99999).next, null);
  assert.ok(Math.abs(careerRank(85).progress - 0.5) < 1e-9);
  assert.equal(CAREER_RANKS.length, 9);
  assert.deepEqual(trophyOf({ rank: 2, pts: 10 }), { kind: 'podest', metal: 'silber', label: 'Platz 2 der Gesamtwertung' });
  assert.equal(trophyOf({ rank: 9, pts: 95, leagueChange: 'Aufstieg', newTier: 'Gold' }).label, 'Aufstieg in die Liga Gold');
  assert.equal(trophyOf({ rank: 9, pts: 65, returnPct: 9, indexPct: 1, percentile: 50 }).kind, 'index');
  assert.equal(trophyOf({ rank: null, pts: 4 }), null);
  assert.equal(avgPercentile([{ n: 1, percentile: 10 }, { n: 2, percentile: 50 }, { n: 3, percentile: 60 }, { n: 4, percentile: null }, { n: 5, percentile: 70 }, { n: 6, percentile: 80 }]), 65);
  assert.equal(yearOf(1), 1); assert.equal(yearOf(4), 1); assert.equal(yearOf(5), 2);
  assert.deepEqual(yearSpan(2), { from: 5, to: 8 });
});

test('Migration: Bestandsspieler aus gespeicherten Rückblicken, letztem Rückblick und Altdaten', async () => {
  const { g, dir } = newGame();
  const a = await reg(g, 'Altmeister');
  const b = await reg(g, 'Bestandsbernd');
  const c = await reg(g, 'Neuling');
  g.season.n = 6;
  // Altmeister: fünf Saisons gespielt, zwei gespeicherte Rückblicke
  a.seasonsPlayed = 6; a.bestReturn = 30;
  g.store.saveSeasonReviews([
    { player: a.id, season: 4, data: { season: 4, rank: 1, of: 10, percentile: 100, returnPct: 22, indexPct: 4, tier: 'Silber', leagueChange: 'Aufstieg', newTier: 'Gold', trades: 30, best: { name: 'Nordlicht', symbol: 'NVLT', pnl: 900, pct: 12 } } },
    { player: a.id, season: 5, data: { season: 5, rank: 7, of: 10, percentile: 40, returnPct: -3, indexPct: 1, tier: 'Gold', leagueChange: 'Klassenerhalt', trades: 9, goals: { final: true, hits: 1, list: [{}, {}] } } },
  ]);
  // Bestandsbernd: nur der letzte Rückblick (p.recap), insgesamt drei Saisons
  b.seasonsPlayed = 4; b.bestReturn = 12;
  b.recap = { season: 5, rank: 3, of: 10, percentile: 80, returnPct: 12, tier: 'Bronze', leagueChange: 'Aufstieg', newTier: 'Silber', trades: 8 };
  for (const p of [a, b, c]) delete p.career;
  g.flush(true);
  // neu laden: migrateAll zieht nach
  const { g: g2 } = newGame(dir);
  const A = g2.byName('Altmeister').career, B = g2.byName('Bestandsbernd').career, C = g2.byName('Neuling').career;
  assert.ok(A && B && C);
  assert.deepEqual(A.seasons.map((e) => e.n), [null, 4, 5]);
  const legacy = A.seasons[0];
  assert.equal(legacy.legacy, 3);
  assert.equal(legacy.pts, 30, 'drei Saisons ohne Rückblick je 10, kein Zusatz (es gibt Rückblicke)');
  const s4 = A.seasons[1];
  assert.equal(s4.est, true);
  assert.equal(s4.trophy.kind, 'podest');
  assert.equal(s4.best.symbol, 'NVLT');
  assert.ok(s4.parts.find((p) => p.id === 'league').why.includes('Altdaten'));
  assert.equal(A.points, A.seasons.reduce((x, e) => x + e.pts, 0));
  assert.deepEqual(B.seasons.map((e) => e.n), [null, 5]);
  assert.equal(B.seasons[0].legacy, 2);
  assert.equal(B.seasons[1].parts.find((p) => p.id === 'alpha').why.includes('nicht verfügbar'), true);
  assert.equal(C.points, 0);
  assert.equal(C.seasons.length, 0);
  // ohne jeden Rückblick: beste Saisonrendite als kleiner Zusatz
  const p = await reg(g2, 'Ohnerueck');
  delete p.career; p.seasonsPlayed = 3; p.bestReturn = 55;
  assert.equal(g2.career.ensure(p).points, 2 * 10 + 20);
});

test('Saisonwechsel: Punkte, Archiv, Benachrichtigung, Depot-Reset bleibt fair, Hinweis vor Saisonende', async () => {
  const { g } = newGame();
  const a = await reg(g, 'Anke'), b = await reg(g, 'Bodo'), c = await reg(g, 'Cleo');
  const start = g.cfg.startCash;
  // Ranglisten: genug Trades, unterschiedliche Depotwerte
  a.trades = 10; a.cash = start * 1.2;
  b.trades = 10; b.cash = start * 1.05;
  c.trades = 1; c.cash = start * 0.9;
  // Saisonverlauf: gleichmäßig gestiegen (die Wertungsrendite zieht bei ruhigem Verlauf nichts ab)
  const ramp = (to, n = 20) => Array.from({ length: n }, (_, i) => start * (1 + (to - 1) * (i + 1) / n));
  a.eqHist = ramp(1.2); b.eqHist = ramp(1.05);
  a.battleStats.w = 3;
  const n = g.season.n;
  // Hinweis vor Saisonende: einmal je Saison
  g.season.endsAt = Date.now() + 60_000;
  assert.ok(g.career.hintLeft() >= 1);
  assert.equal(g.career.dayClose(), true);
  assert.equal(g.career.dayClose(), false, 'nur einmal je Saison');
  assert.ok(g.todo.view(a).items.some((i) => i.id === `career-season-${n}` && i.target.tab === 'career'));
  assert.match(seasonChangeText(g, a), /Zurückgesetzt wird nur das Depot/);
  assert.match(seasonChangeText({ ...g, cfg: g.cfg, firm: { firmOf: () => ({ id: 'f1' }) } }, a), /Deine Firma und deine Gründerbeteiligung bleiben/);
  g.endSeason();
  assert.equal(g.season.n, n + 1);
  const A = a.career;
  assert.equal(A.seasons.length, 1);
  const e = A.seasons[0];
  assert.equal(e.n, n);
  assert.equal(e.rank, 1);
  assert.equal(e.trophy.kind, 'podest');
  assert.equal(e.trophy.metal, 'gold');
  assert.ok(e.parts.find((p) => p.id === 'battle').pts >= 6, 'drei Battle-Siege in der Saison');
  assert.equal(A.points, e.pts);
  assert.deepEqual(A.bs0, a.battleStats, 'Battle-Stand für die nächste Saison gemerkt');
  assert.ok(Number.isFinite(e.indexPct), 'Indexvergleich aus dem Rückblick');
  // Rückblick der Saison trägt die Karriere, Benachrichtigung nennt die Punkte
  assert.equal(a.recap.career.pts, e.pts);
  const saved = g.store.seasonReview(a.id, n);
  assert.equal(saved.career.pts, e.pts);
  assert.ok(saved.career.parts.length >= 6);
  const inbox = (a.inbox ?? []).map((x) => x.text ?? '').join(' | ');
  assert.match(inbox, /Karrierepunkte/);
  // nur Prestige: alle starten wieder mit dem Startkapital
  for (const p of [a, b, c]) assert.equal(p.cash, start);
  // Cleo: gehandelt, aber nicht gewertet → Eintrag ohne Platz
  assert.equal(c.career.seasons[0].rank, null);
  // Liga-Platz in der Gruppe aus der Wertung
  assert.ok(e.parts.find((p) => p.id === 'league').why.includes('Platz'));
  // ewige Rangliste und öffentliche Ansicht
  const bd = g.career.board(a);
  assert.equal(bd.eternal[0].name, 'Anke');
  assert.equal(bd.me.eternal.rank, 1);
  const pub = g.social.publicProfile('Anke', b).career;
  assert.equal(pub.points, A.points);
  assert.equal(pub.archive[0].n, n);
  assert.equal(pub.details, undefined, 'Details nur in der eigenen Ansicht');
  const own = g.career.view(a);
  assert.ok(own.details[n].parts.length >= 6);
  assert.ok(own.preview && Number.isFinite(own.preview.pts), 'Zwischenstand der laufenden Saison');
});

test('Jahreswertung: Jahresmeister nach vier Saisons in die Ruhmeshalle, Rahmen und Titel', async () => {
  const { g } = newGame();
  const a = await reg(g, 'Jana'), b = await reg(g, 'Jost');
  const start = g.cfg.startCash;
  g.season.n = 1;
  for (let i = 0; i < 4; i++) {
    a.trades = 10; a.cash = start * 1.05;
    b.trades = 10; b.cash = start * 1.02;
    g.endSeason();
  }
  assert.equal(g.season.n, 5);
  const h = g.career.hall[0];
  assert.equal(h.year, 1);
  assert.equal(h.top[0].name, 'Jana');
  assert.deepEqual(a.career.yearWins, [1]);
  assert.ok(g.prog.leaderboard().yearHall.some((x) => x.year === 1), 'Ruhmeshalle in der Rangliste');
  assert.ok(g.news.some((x) => String(x.id) === 'career-year-1'));
  const y = g.career.yearStandings(1);
  assert.equal(y.done, 4);
  assert.equal(y.rows[0].pts, a.career.seasons.filter((e) => e.n <= 4).reduce((x, e) => x + e.pts, 0));
  // Kosmetik: Siegerkranz und Meisterrahmen frei, Legendenrahmen nicht
  const v = g.career.setStyle(a, { frame: 'meister', title: 'meister' });
  assert.equal(v.frame, 'meister');
  assert.equal(v.title, 'Jahresmeister');
  assert.equal(g.career.frames().Jana, 'meister');
  assert.throws(() => g.career.setStyle(a, { frame: 'legende' }), /noch nicht freigeschaltet/);
  assert.throws(() => g.career.setStyle(b, { title: 'meister' }), /noch nicht freigeschaltet/);
  assert.throws(() => g.career.setStyle(b, { title: 'r8' }), /noch nicht freigeschaltet/);
  g.career.setStyle(a, { frame: null });
  assert.equal(g.career.frames().Jana, undefined);
  // neues Jahr: Jahreswertung beginnt leer
  assert.equal(g.career.yearStandings().rows.length, 0);
});

test('MCP: get_career liest die eigene und eine fremde Karriere', async () => {
  const { TOOL_MAP } = await import('./mcptools.js');
  const { g } = newGame();
  const a = await reg(g, 'Mika'), b = await reg(g, 'Nele');
  a.trades = 10; a.cash = g.cfg.startCash * 1.1;
  g.endSeason();
  const t = TOOL_MAP.get('get_career');
  assert.equal(t.annotations.readOnlyHint, true);
  const own = t.run({ game: g, p: a }, {});
  assert.match(own.text, /Karrierepunkte/);
  assert.match(own.text, /So kamen die Punkte/);
  assert.equal(own.data.points, a.career.points);
  const other = t.run({ game: g, p: b }, { name: 'Mika' });
  assert.ok(!/So kamen die Punkte/.test(other.text), 'fremd: ohne Bausteine');
  assert.throws(() => t.run({ game: g, p: b }, { name: 'Niemand' }), /nicht gefunden/);
});

test('Spielleitung: Punkte mit Grund korrigieren, Audit-Protokoll, keine Karriere für Rivalen', async () => {
  const { g } = newGame();
  const admin = await reg(g, 'Leitung');
  admin.isAdmin = true;
  const p = await reg(g, 'Korri');
  assert.throws(() => g.adminAction(admin, 'careerAdjust', { id: p.id, value: { delta: 10, why: '' } }), /Grund/);
  assert.throws(() => g.adminAction(admin, 'careerAdjust', { id: p.id, value: { delta: 0, why: 'Test' } }), /ganze Zahl/);
  const d = g.adminAction(admin, 'careerAdjust', { id: p.id, value: { delta: 25, why: 'Turniersieg nicht gezählt' } });
  assert.equal(d.after, 25);
  assert.equal(p.career.points, 25);
  g.adminAction(admin, 'careerAdjust', { id: p.id, value: { delta: -40, why: 'Doppelt gebucht' } });
  assert.equal(p.career.points, 0, 'nie unter null');
  const log = g.store.auditLog(10).filter((x) => x.action === 'careerAdjust');
  assert.equal(log.length, 2);
  assert.match(log[1].detail, /Turniersieg nicht gezählt/);
  const av = g.career.adminView(p);
  assert.equal(av.adj.length, 2);
  assert.equal(av.adj[0].why, 'Doppelt gebucht');
  assert.equal(g.adminPlayers().find((x) => x.name === 'Korri').career.points, 0);
  const fake = { id: 'r1', name: 'Rivale', rival: { active: true }, battleStats: { w: 0, l: 0, d: 0 } };
  assert.equal(g.career.ensure(fake), null);
  assert.equal(fake.career, undefined);
});
