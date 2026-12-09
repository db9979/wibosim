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
const { analysisPoints, expectedMove, minTarget } = await import('./analyses.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, analysisDays: 2 });
settings.news.enabled = false;

const TEXT = 'Bewertung günstig, Auftragsbestand wächst, Marge sollte steigen.';

test('Analyse-Punkte: Größe und Treffsicherheit, Malus bei Fehltreffern, Raten bringt nichts', () => {
  const move = 0.05;
  // Richtung: Treffer +4 … +10 nach Größe, Fehltreffer spiegelbildlich
  assert.equal(analysisPoints({ dir: 'up', rel: 0.001, start: 100, end: 100.1, move }).pts, 4);
  assert.equal(analysisPoints({ dir: 'up', rel: 0.05, start: 100, end: 105, move }).pts, 8);
  assert.equal(analysisPoints({ dir: 'up', rel: 0.2, start: 100, end: 120, move }).pts, 10);
  assert.equal(analysisPoints({ dir: 'up', rel: -0.05, start: 100, end: 95, move }).pts, -8);
  assert.equal(analysisPoints({ dir: 'down', rel: -0.05, start: 100, end: 95, move }).pts, 8);
  // Kursziel: erreicht nach Abstand, verfehlt −3
  const near = analysisPoints({ dir: 'up', rel: 0.06, start: 100, end: 106, target: 103, move });
  const far = analysisPoints({ dir: 'up', rel: 0.12, start: 100, end: 112, target: 110, move });
  assert.equal(near.targetHit, true);
  assert.ok(far.tgtPts > near.tgtPts, 'weites Ziel bringt mehr');
  assert.equal(analysisPoints({ dir: 'up', rel: 0.01, start: 100, end: 101, target: 110, move }).tgtPts, -3);
  // Likes höchstens 5
  assert.equal(analysisPoints({ dir: 'up', rel: 0.01, start: 100, end: 101, move, likes: 12 }).likePts, 5);
  // Raten (Richtung zufällig, symmetrische Bewegung) bringt im Mittel nichts
  let sum = 0;
  for (const rel of [-0.08, -0.04, -0.01, 0.01, 0.04, 0.08]) for (const dir of ['up', 'down']) sum += analysisPoints({ dir, rel, start: 100, end: 100 * (1 + rel), move }).pts;
  assert.equal(sum, 0);
  // erwartete Bewegung und Mindestabstand
  assert.ok(Math.abs(expectedMove(0.3, 5, 252) - 0.3 * Math.sqrt(5 / 252)) < 1e-12);
  assert.equal(minTarget(3, 0.02), 0.03);
  assert.equal(minTarget(3, 0.1), 0.05);
});

test('Analysen: Likes von Freunden und Clan zählen nicht, Erfahrung je Woche gedeckelt', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ana-'));
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
  const reg = async (name) => (await g.register({ name, password: 'geheim123' })).player;
  const a = await reg('Autorin'), fr = await reg('Freundin'), st = await reg('Fremder');
  a.follows = [fr.id];
  const s = g.stocks.get('HNSA');
  const x = g.analyses.post(a, { symbol: 'HNSA', dir: 'up', text: TEXT });
  g.analyses.like(fr, x.id);
  g.analyses.like(st, x.id);
  // Wochendeckel: nur noch 2 XP übrig
  g.cfg.analysisXpWeek = 60;
  const r0 = (g.analyses.state.rep[a.id] = { n: 0, hits: 0, pts: 0, targets: 0, xpWeek: g.clock.localDay().week, xpWk: 58 });
  const xp0 = a.xp ?? 0;
  const startDay = g.day;
  for (let i = 0; i < 2000 && g.day < startDay + 3; i++) step(5);
  const done = g.analyses.state.list.find((y) => y.id === x.id);
  assert.equal(done.status, 'done');
  assert.equal(done.likePts, 1, 'nur der Fremde zählt');
  const rep = g.analyses.state.rep[a.id];
  if (rep.xpWeek === r0.xpWeek) assert.ok(rep.xpWk <= 60, 'Erfahrung je Woche gedeckelt');
  else assert.ok(rep.xpWk <= Math.max(0, done.pts), 'neue Woche: Deckel neu');
  assert.ok((a.xp ?? 0) >= xp0);
  assert.equal(g.analyses.repOf(a.id).pts, done.pts);
  assert.ok(s.last > 0);
});
