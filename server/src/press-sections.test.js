import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-press-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { politicsFacts, playersFacts } = await import('./press.js');
const { paperMailContent } = await import('./papermail.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pr-'))) {
  const sent = [];
  const g = new Game({ store: new Store(dir), broadcast: (m) => sent.push(m) });
  return { g, dir, sent };
}

async function ranked(g, name, eq) {
  const p = (await g.register({ name, password: 'geheim123' })).player;
  p.trades = 10;
  p.cash = eq; p.dayStartEquity = g.cfg.startCash;
  return p;
}

test('Zeitung: Teil „Vom Parkett“ mit Tagessieger, Spitze und Wechsel an der Spitze', async () => {
  const { g } = setup();
  for (const p of [...g.players.values()]) p.trades = 0;   // Rivalen o. Ä. nicht in der Wertung
  const a = await ranked(g, 'Aurelia', g.cfg.startCash * 1.08);
  await ranked(g, 'Bruno', g.cfg.startCash * 1.02);
  const issue = g.press.publish({ kind: 'vorab' });
  assert.ok(issue.players, 'Spielerteil vorhanden');
  assert.match(issue.players.text, /Aurelia/);
  assert.match(issue.players.text, /Spitze|Platz eins|Führung|vorn/);
  assert.equal(issue.leaderId, a.id);
  await g.press.ready;
  // anderer Tag, neue Spitze
  g.day += 1;
  const b = [...g.players.values()].find((p) => p.name === 'Bruno');
  b.cash = g.cfg.startCash * 1.2;
  // gleichmäßig gestiegen: ohne Schwankungsabzug der Wertungsrendite (riskscore.js)
  b.eqHist = Array.from({ length: 8 }, (_, i) => g.cfg.startCash * (1 + 0.2 * (i + 1) / 8));
  const next = g.press.publish({ kind: 'vorab' });
  // Wortlaut aus dem Offline-Bestand (pressPaper.parkett): Bruno und der Wechsel an der Spitze stehen immer drin
  assert.match(next.players.text, /Bruno/);
  assert.match(next.players.text, /neu|Wechsel|übernimmt|erobert|holt sich|Nummer eins/i);
  await g.press.ready;
  const mail = paperMailContent(next, b);
  assert.ok(JSON.stringify(mail).includes('Vom Parkett'), 'auch in der E-Mail');
});

test('Zeitung: kein Spielerteil mit weniger als zwei Spielern in der Wertung', () => {
  const { g } = setup();
  for (const p of [...g.players.values()]) p.trades = 0;
  assert.equal(playersFacts(g), null);
  const issue = g.press.publish({ kind: 'vorab' });
  assert.equal(issue.players, null);
});

test('Zeitung: Politik nennt Beschlüsse, laufende Vorlagen und Spieler im Kabinett', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Ministerin Mara', password: 'geheim123' })).player;
  const now = g.clock.now();
  g.pol.history.unshift({ id: 'x1', billId: 'b1', title: 'Gesetz zur Stärkung der Häfen', passed: true, ts: now, proposer: 'Mara' });
  g.pol.pipeline.push({ id: 'x2', bill: { id: 'b2', title: 'Reform der Netzentgelte', effects: {} }, stage: 'ausschuss', votes: {} });
  g.gov.ministers.push({ ministry: g.gov.ministers[0]?.ministry ?? 'finanzen', partyId: null, pid: p.id, name: p.name });
  const f = politicsFacts(g, now - 1000);
  assert.deepEqual(f.beschluesse[0], { titel: 'Gesetz zur Stärkung der Häfen', angenommen: true, vorlage: 'Mara' });
  assert.equal(f.laufend.at(-1).stufe, 'Ausschussberatung');
  assert.equal(f.minister.at(-1).name, 'Ministerin Mara');
  const issue = g.press.publish({ kind: 'vorab' });
  // Wortlaut aus dem Offline-Bestand (pressPaper.politik): Titel, Antragsteller, Vorlage in Arbeit und Kabinett stehen immer drin
  assert.match(issue.politics.text, /„Gesetz zur Stärkung der Häfen“/);
  assert.match(issue.politics.text, /Mara[^n]/);
  assert.match(issue.politics.text, /Reform der Netzentgelte/);
  assert.match(issue.politics.text, /Ministerin Mara/);
  await g.press.ready;
});
