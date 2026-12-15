// Legislatur über zwei Saisons (government.js TERM_SEASONS, docs/BALANCING.md Abschnitt 61): Wahl nur in jeder zweiten
// Saison, Halbzeitbilanz dazwischen, Übergang bestehender Welten, Neuwahl per Admin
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
const { TERM_SEASONS, Government } = await import('./government.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-leg-')));
  const g = new Game({ store, now: () => clock.t });
  return { g, clock };
}
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
/** Wahl regulär abhalten: Uhr über den Wahltermin, Regierungstakt */
function holdElection({ g, clock }) {
  g.gov.view();
  clock.t = Math.max(clock.t, g.gov.election.at + 1);
  g.gov.tick();
}
/** Saisonwechsel wie am Handelsschluss nach Saisonende */
function nextSeason({ g, clock }) {
  clock.t = Math.max(clock.t, g.season.endsAt + 1);
  Date.now = () => clock.t;
  g.endSeason();
  g.day++;
  g.gov.newDay();
}

test('Legislatur: zwei Saisons, Wahl nur in jeder zweiten Saison', async () => {
  assert.equal(TERM_SEASONS, 2);
  const ctx = setup();
  const { g } = ctx;
  const realNow = Date.now;
  try {
    const p = await player(g, 'Waehlerin');
    const v1 = g.gov.view(p).election;
    assert.equal(v1.season, g.season.n, 'neue Welt: erste Saison ist Wahlsaison');
    assert.equal(v1.open, true);
    assert.ok(v1.at > g.season.startedAt && v1.at < g.season.endsAt, 'Wahl in der Saison');
    g.gov.vote(p, 'wvp');
    holdElection(ctx);
    assert.ok(g.gov.election.done);
    const elections = () => g.gov.history.filter((h) => h.kind === 'election').length;
    assert.equal(elections(), 1);
    const after = g.gov.view(p).election;
    assert.equal(after.next.season, g.season.n + 2, 'nächste Wahl in zwei Saisons');
    assert.ok(after.next.at > g.season.endsAt);

    // Saison ohne Wahl: nächste Wahl angekündigt, Stimmabgabe gesperrt, kein Wahlkampf, Halbzeitbilanz
    const s1 = g.season.n;
    nextSeason(ctx);
    const e2 = g.gov.view(p).election;
    assert.equal(e2.season, s1 + 2);
    assert.equal(e2.done, false);
    assert.equal(e2.open, false);
    assert.ok(e2.at > g.season.endsAt, 'Termin liegt in der nächsten Saison');
    assert.throws(() => g.gov.vote(p, 'wvp'), /ab Beginn der Wahlsaison/);
    assert.equal(g.gov.inCampaign(), false);
    assert.ok(g.news.some((n) => /^Halbzeit/.test(n.title)), 'Halbzeitbilanz als Meldung');
    assert.ok(g.gov.coalition.midterm?.season === g.season.n);
    assert.equal(g.gov.coalition.agenda.length, 3, 'Koalitionsvertrag wieder mit drei Vorhaben');
    const cal = g.calendar(null, { limit: 10_000 }).items.find((i) => i.kind === 'election');
    assert.ok(cal && /Wahlsaison/.test(cal.detail), 'Termin im Kalender');
    for (const lim of [undefined, 5]) {
      const kinds = g.calendar(null, lim ? { limit: lim } : {}).items.map((i) => i.kind);
      assert.ok(kinds.includes('election') && kinds.includes('season'), `ferne Wahl und Saisonende auch in gekappter Liste (${lim ?? 60})`);
    }
    // Zeit vergeht in der Saison ohne Wahl: keine Wahl
    ctx.clock.t = g.season.endsAt - 1000;
    g.gov.tick();
    assert.equal(elections(), 1);

    // Wahlsaison: Termin in dieser Saison, Stimmabgabe offen, Halbzeitbilanz nicht noch einmal
    const mt = g.news.filter((n) => /^Halbzeit/.test(n.title)).length;
    nextSeason(ctx);
    const e3 = g.gov.view(p).election;
    assert.equal(e3.season, g.season.n);
    assert.equal(e3.open, true);
    assert.ok(e3.at > g.season.startedAt && e3.at < g.season.endsAt, 'Termin nachgeführt');
    g.gov.vote(p, 'suw');
    holdElection(ctx);
    assert.equal(elections(), 2);
    assert.equal(g.news.filter((n) => /^Halbzeit/.test(n.title)).length, mt);
  } finally { Date.now = realNow; }
});

test('Legislatur: laufende Welten wechseln ohne Bruch (Wahl dieser Saison legt den Rhythmus fest)', () => {
  const { g, clock } = setup();
  // Stand vor der Umstellung: Wahl der laufenden Saison schon vorbei, kein Rhythmus gespeichert
  const snap = g.gov.snapshot();
  delete snap.termAnchor;
  snap.election = { season: g.season.n, at: clock.t - 1000, votes: {}, done: true };
  const gv = new Government(g, JSON.parse(JSON.stringify(snap)));
  g.gov = gv;
  const v = gv.view().election;
  assert.equal(v.done, true, 'Wahl dieser Saison bleibt vorbei');
  assert.equal(gv.termAnchor, g.season.n);
  assert.equal(v.next.season, g.season.n + 2, 'die Legislatur läuft noch eine Saison weiter');

  // noch offene Wahl der laufenden Saison bleibt mit allen Stimmen erhalten
  const snap2 = g.gov.snapshot();
  delete snap2.termAnchor;
  snap2.election = { season: g.season.n, at: clock.t + 60_000, votes: { x: 'wvp' }, done: false };
  const gv2 = new Government(g, JSON.parse(JSON.stringify(snap2)));
  g.gov = gv2;
  const v2 = gv2.view().election;
  assert.equal(v2.open, true);
  assert.equal(v2.voters, 1);
  assert.equal(gv2.election.season, g.season.n);
});

test('Legislatur: Neuwahl in der Saison ohne Wahl beginnt eine neue Legislatur', async () => {
  const ctx = setup();
  const { g } = ctx;
  const realNow = Date.now;
  try {
    holdElection(ctx);
    nextSeason(ctx);
    assert.equal(g.gov.view().election.open, false);
    g.gov.holdNow();
    assert.equal(g.gov.termAnchor, g.season.n);
    const v = g.gov.view().election;
    assert.equal(v.done, true);
    assert.equal(v.next.season, g.season.n + 2);
  } finally { Date.now = realNow; }
});
