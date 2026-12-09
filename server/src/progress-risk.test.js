// Saisonwertung nach Wertungsrendite (riskscore.js): Rangliste, Liga, Saisonende, Umstellung bestehender Spielstände.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-risk-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Progress } = await import('./progress.js');
const { portfolio } = await import('./game/views.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false });
settings.news.enabled = false;

const newGame = () => new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-risk-g-'))) });
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
/** Spieler mit Saisonverlauf: ruhig steigend bzw. wild schwankend, Depotwert = letzter Schluss */
function shape(g, p, rets) {
  let v = g.cfg.startCash;
  p.eqHist = rets.map((r) => Math.round((v *= 1 + r) * 100) / 100);
  p.cash = p.eqHist.at(-1);
  p.trades = 10;
}
const calm = Array.from({ length: 30 }, () => 0.003);                     // ≈ +9,4 %
const wild = Array.from({ length: 30 }, (_, i) => (i % 2 ? 0.2 : -0.15)); // ≈ +17 %, Tagesausschläge ±15–20 %

test('Rangliste und Liga nach Wertungsrendite; Rendite und Wertung getrennt sichtbar', async () => {
  const g = newGame();
  for (const p of g.players.values()) p.trades = 0;
  const a = await reg(g, 'Ruhig'), b = await reg(g, 'Zocker');
  shape(g, a, calm); shape(g, b, wild);
  const bd = g.prog.refresh();
  assert.equal(bd.risk.on, true, 'neue Spielwelt: Wertung gilt sofort');
  assert.equal(bd.risk.k, 2);
  const rows = bd.equity.filter((r) => ['Ruhig', 'Zocker'].includes(r.name));
  assert.deepEqual(rows.map((r) => r.name), ['Ruhig', 'Zocker'], 'ruhiges Depot vor dem Zocker');
  const z = rows[1];
  assert.ok(z.returnPct > rows[0].returnPct, 'Zocker hat mehr Rendite');
  assert.ok(z.scorePct < z.returnPct && z.penaltyPct > 0);
  assert.equal(rows[0].scorePct, Math.round(rows[0].returnPct * 100) / 100);
  assert.equal(g.prog.rankOf(a.id).rank < g.prog.rankOf(b.id).rank, true);
  // eigene Aufschlüsselung
  const sc = g.prog.scoreOf(b.id);
  assert.ok(sc.volPct > sc.freePct && sc.days === 30);
  // Liga: gleiche Sortierung, beide Spalten
  a.league = { tier: 0, group: 1 }; b.league = { tier: 0, group: 1 };
  g.prog.refresh();
  const lg = g.prog.league(a);
  assert.equal(lg.risk, true);
  const names = lg.table.map((r) => r.name).filter((n) => ['Ruhig', 'Zocker'].includes(n));
  assert.deepEqual(names, ['Ruhig', 'Zocker']);
  assert.ok(Number.isFinite(lg.table.find((r) => r.name === 'Zocker').scorePct));
  // Depot-Ansicht trägt die Aufschlüsselung
  assert.equal(portfolio(g, a).score.scorePct, g.prog.scoreOf(a.id).scorePct);
  // Saisonende: Rückblick mit Wertung, Ruhmeshalle mit beiden Werten
  const n = g.season.n;
  g.endSeason();
  const h = g.prog.hallOfFame.find((x) => x.season === n);
  assert.equal(h.top[0].name, 'Ruhig');
  assert.ok(Number.isFinite(h.top[0].scorePct));
  assert.equal(a.career.seasons.at(-1).rank, 1);
  assert.ok(Number.isFinite(a.career.seasons.at(-1).scorePct));
  // Snapshot hält fest, ab wann gewertet wird
  assert.equal(g.prog.snapshot().riskFrom, n);
});

test('Bestehender Spielstand: Wertungsrendite erst ab der nächsten Saison', async () => {
  const g = newGame();
  for (const p of g.players.values()) p.trades = 0;
  const a = await reg(g, 'Alt1'), b = await reg(g, 'Alt2');
  shape(g, a, calm); shape(g, b, wild);
  const n = g.season.n;
  const prog = new Progress(g, { hallOfFame: [] });   // Spielstand von vor der Umstellung (ohne riskFrom)
  g.prog = prog;
  const bd = prog.refresh();
  assert.equal(prog.riskFrom, n + 1);
  assert.equal(bd.risk.on, false);
  const rows = bd.equity.filter((r) => ['Alt1', 'Alt2'].includes(r.name));
  assert.deepEqual(rows.map((r) => r.name), ['Alt2', 'Alt1'], 'diese Saison noch nach Rendite');
  assert.ok(Number.isFinite(rows[0].scorePct), 'Wertung trotzdem sichtbar');
  // gespeichert und wieder geladen: bleibt bei der nächsten Saison
  const again = new Progress(g, prog.snapshot());
  assert.equal(again.riskFrom, n + 1);
  // Einstellung 0: reine Rendite
  g.cfg.scoreRiskK = 0;
  try {
    g.prog = again; again.riskFrom = n;
    const r2 = again.refresh().equity.filter((r) => ['Alt1', 'Alt2'].includes(r.name));
    assert.deepEqual(r2.map((r) => r.name), ['Alt2', 'Alt1']);
  } finally { g.cfg.scoreRiskK = 2; }
});
