// Gesetze: ein geltendes Gesetz wird nicht erneut beschlossen (keine gestapelte Wirkung), Aufhebung nimmt die Wirkung zurück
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
const { BILLS } = await import('./world.js');
const { Politics } = await import('./politics.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pol-')), t0 = Date.now()) {
  const clock = { t: t0 };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}

/** Vorlage durch alle Stufen treiben (sichere Mehrheit, Länderkammer stimmt zu) */
function pass(g, bill) {
  g.pol.pipeline = [];
  g.pol.newBill();
  const e = g.pol.pipeline[0];
  if (bill) e.bill = structuredClone(bill);
  e.bill.legal = 0;
  for (let i = 0; i < 8 && g.pol.pipeline.includes(e); i++) {
    e.stageEndsAt = 0; e.baseline = 0.99; e.chamberP = 1;
    g.pol.tick();
  }
  assert.ok(!g.pol.pipeline.includes(e), 'Verfahren abgeschlossen');
  return e;
}
const policyLog = (g, sym) => g.stocks.get(sym).fund.policy.reduce((a, p) => a + p.log, 0);
const chips = BILLS.find((b) => b.id === 'chips');

test('Gesetze: geltendes Gesetz kommt nicht erneut, nur als Aufhebung – auch nach einem Neustart', () => {
  const ctx = setup();
  const { g } = ctx;
  const e = pass(g, chips);
  assert.equal(g.pol.history[0].billId, 'chips');
  assert.ok(g.pol.history[0].passed);
  assert.ok(g.pol.inForceKey('chips'), 'Gesetz gilt');
  const log1 = policyLog(g, 'NVLT');
  assert.ok(log1 > 0, 'Wirkung gebucht');
  assert.ok(e);

  // Viele neue Vorlagen: „chips“ kommt nie wieder, die Aufhebung schon
  // Aufhebungen sind absichtlich selten – Thema in den Nachrichten macht sie wahrscheinlich genug für den Test
  g.pol.salience.chips = 2;
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    g.pol.pipeline = [];
    g.pol.history = g.pol.history.slice(0, 1);   // keine Sperre durch „kürzlich behandelt“
    g.pol.newBill();
    seen.add(g.pol.pipeline[0]?.bill.id);
  }
  assert.ok(!seen.has('chips'), 'geltendes Gesetz wird nicht erneut vorgelegt');
  assert.ok(seen.has('repeal:chips'), 'Aufhebung wird vorgelegt');

  // Ein Doppelbeschluss (z. B. aus einem alten Spielstand im Verfahren) bleibt ohne Wirkung
  const dup = pass(g, chips);
  assert.ok(dup);
  assert.equal(g.pol.history[0].passed, false);
  assert.match(g.pol.history[0].reason, /gegenstandslos/);
  assert.ok(Math.abs(policyLog(g, 'NVLT') - log1) < 1e-12, 'Wirkung nicht doppelt');

  // Neustart: Register bleibt erhalten
  g.flush(true);
  const g2 = new Game({ store: new Store(ctx.dir), now: () => ctx.clock.t });
  assert.ok(g2.pol.inForceKey('chips'), 'gilt nach dem Neustart weiter');
  for (let i = 0; i < 100; i++) {
    g2.pol.pipeline = []; g2.pol.history = [];
    g2.pol.newBill();
    assert.notEqual(g2.pol.pipeline[0]?.bill.id, 'chips');
  }

  // Aufhebung nimmt die gebuchte Wirkung exakt zurück, danach kann das Gesetz wieder kommen
  const before = policyLog(g2, 'NVLT');
  pass(g2, { ...structuredClone(chips), id: 'repeal:chips', repeals: 'chips', axisSign: -1, title: 'Aufhebung: Halbleiter', effects: { tech: -0.05, industry: -0.02 } });
  assert.ok(!g2.pol.inForceKey('chips'), 'nach der Aufhebung gilt es nicht mehr');
  assert.ok(Math.abs(policyLog(g2, 'NVLT') - (before - log1)) < 1e-9, 'Aufhebung kehrt die Wirkung je Aktie genau um');
});

test('Gesetze: gleichartige Spielervorlage zu einem geltenden Gesetz wird abgewiesen', async () => {
  const { g } = setup();
  const ps = [];
  for (let i = 0; i < 3; i++) ps.push((await g.register({ name: `Abgeordnete${i}`, password: 'geheim123' })).player);
  g.gov.found(ps[0], { name: 'Gesetzespartei', short: 'GSP' });
  const id = g.gov.parties[0].id;
  for (const p of ps.slice(1)) g.gov.join(p, id);
  g.pol.propose(ps[0], { template: 'foerder', sector: 'auto' });
  assert.throws(() => g.pol.propose(ps[1], { template: 'foerder', sector: 'auto' }), /gleichartige/);
  const x = g.pol.proposals[0];
  g.pol.cosign(ps[1], x.id); g.pol.cosign(ps[2], x.id);
  pass(g, null);
  assert.ok(g.pol.inForceKey('pp:foerder:auto'));
  assert.throws(() => g.pol.propose(ps[1], { template: 'foerder', sector: 'auto' }), /gilt bereits/);
  assert.doesNotThrow(() => g.pol.propose(ps[1], { template: 'foerder', sector: 'tech' }));
});

test('Gesetze: alter Spielstand ohne Register – beschlossene Vorlagen gelten als in Kraft (einmal)', () => {
  const { g } = setup();
  const pol = new Politics(g, { history: [
    { billId: 'h2', passed: true, ts: 3 }, { billId: 'h2', passed: true, ts: 2 }, { billId: 'vat', passed: false, ts: 1 },
    { billId: 'repeal:banktax', passed: true, ts: 5 }, { billId: 'banktax', passed: true, ts: 4 },
  ].sort((a, b) => b.ts - a.ts) });
  assert.deepEqual(Object.keys(pol.inForce).sort(), ['h2']);
});

test('Interessenregister: Antragsteller, der selbst abstimmt, steht nur einmal darin', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Antragstellerin', password: 'geheim123' })).player;
  g.pol.pipeline = [];
  g.pol.newBill();
  const e = g.pol.pipeline[0];
  e.stage = 'abstimmung'; e.proposer = p.name; e.proposerId = p.id;
  e.votes[p.id] = { yes: true, ts: Date.now(), name: p.name, conflict: 35, mp: false };
  e.votes['p:andere'] = { yes: false, ts: Date.now(), name: 'Andere', conflict: 25, mp: false };
  const reg = g.pol.view(p.id).register;
  assert.equal(reg.filter((r) => r.name === p.name).length, 1, JSON.stringify(reg));
  const me = reg.find((r) => r.name === p.name);
  assert.ok(me.proposer && me.pct === 35);
  assert.ok(reg.some((r) => r.name === 'Andere' && !r.proposer));
});
