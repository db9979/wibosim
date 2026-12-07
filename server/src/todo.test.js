// „Mein Tag“: Einträge entstehen aus dem Spielstand, verschwinden nach Erledigung, Ausblenden gilt bis zum nächsten Handelstag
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
const { GROUP_ORDER, registerTodo, todoProviders } = await import('./todo.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-todo-'))), now: () => clock.t });
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
  step(3);
  return { g, clock, step };
}
const ids = (v) => v.items.map((x) => x.id);
const byId = (v, id) => v.items.find((x) => x.id === id);

/** laufende Parlamentsabstimmung herstellen */
function openVote(g) {
  g.pol.pipeline = [];
  g.pol.newBill();
  const e = g.pol.pipeline[0];
  e.stage = 'abstimmung';
  e.endsAt = e.stageEndsAt = g.clock.now() + 600_000;
  e.secretFrom = e.endsAt - 60_000;
  e.votes = {};
  return e;
}

test('Mein Tag: Bereiche sind registriert, Einträge entstehen und verschwinden nach Erledigung', async () => {
  const { g } = setup();
  for (const a of ['margin', 'recalls', 'takeover', 'parliament', 'agm', 'ipo', 'predict', 'battles', 'tournaments', 'clans', 'quests', 'achievements', 'recap', 'holdings', 'alerts', 'orders', 'strikes', 'start']) {
    assert.ok(todoProviders().includes(a), `Bereich ${a} registriert`);
  }
  const p = (await g.register({ name: 'Tagesplanerin', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Herausforderer', password: 'geheim123' })).player;

  // Parlament
  const e = openVote(g);
  let v = g.todo.view(p);
  const bill = byId(v, `bill-${e.id}`);
  assert.ok(bill, 'offene Abstimmung erscheint');
  assert.equal(bill.group, 'today');
  assert.equal(bill.deadline, e.endsAt);
  assert.deepEqual(bill.target, { view: 'parlament', tab: 'gesetz', anchor: 'plVote' });
  assert.equal(v.views.parlament, 1, 'Zähler am Menüpunkt Politik');
  g.pol.vote(p, e.id, true);
  assert.ok(!byId(g.todo.view(p), `bill-${e.id}`), 'nach der Stimme verschwunden');

  // Tippspiel
  g.predict.qs.push({ id: 'q-test', kind: 'index_open', day: g.day + 1, lockAt: g.clock.now() + 300_000, status: 'open', answers: {}, createdAt: g.clock.now(), text: 'Höher?', options: [['up', 'Höher'], ['down', 'Tiefer']] });
  v = g.todo.view(p);
  assert.equal(byId(v, 'tips')?.count, 1);
  g.predict.tip(p, 'q-test', 'up');
  assert.ok(!byId(g.todo.view(p), 'tips'), 'getippt → weg');

  // Hauptversammlung nur für Aktionäre
  const s = g.stocks.get('NRDW');
  g.agm.state.meetings = [];
  const m = g.agm.announce(s);
  assert.ok(!byId(g.todo.view(p), `agm-${m.id}`), 'ohne Aktien keine HV');
  p.positions.NRDW = { qty: 50, avgCost: s.last };
  assert.equal(byId(g.todo.view(p), `agm-${m.id}`)?.target.anchor, 'agmCard');
  g.agm.vote(p, m.id, { [m.items[0].key]: 'yes' });
  assert.ok(!byId(g.todo.view(p), `agm-${m.id}`), 'abgestimmt → weg');

  // Börsengang
  const x = g.adminAction({ name: 'admin' }, 'ipo', { value: { sector: 'tech', name: 'Planwerk AG' } });
  assert.ok(byId(g.todo.view(p), `ipo-${x.ipo}`), 'Zeichnungsfrist erscheint');
  g.ipo.subscribe(p, x.ipo, 10);
  assert.ok(!byId(g.todo.view(p), `ipo-${x.ipo}`), 'gezeichnet → weg');

  // Battle-Einladung
  const inv = g.bat.challenge(b, p.name, 5, 'classic');
  assert.equal(byId(g.todo.view(p), `binv-${inv.id}`)?.group, 'today');
  g.bat.respond(p, inv.id, false);
  assert.ok(!byId(g.todo.view(p), `binv-${inv.id}`), 'abgelehnt → weg');

  // Margin und Rückruf: Sofort handeln
  p.positions.NVLT = { qty: -100000, avgCost: g.stocks.get('NVLT').last };
  p.recalls = [{ symbol: 'NVLT', targetShort: 10, deadline: g.clock.now() + 60_000 }];
  v = g.todo.view(p);
  assert.equal(byId(v, `margin-${p.id}`)?.group, 'urgent');
  assert.equal(byId(v, `recall-${p.id}-NVLT`)?.target.symbol, 'NVLT');
  assert.equal(v.items[0].group, 'urgent', 'Dringendes steht oben');
  delete p.positions.NVLT;
  assert.ok(!g.todo.view(p).items.some((i) => i.group === 'urgent'), 'Short geschlossen → nichts Dringendes mehr');
});

test('Mein Tag: Abholen quittiert Aufgaben, Erfolge und Saisonrückblick', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Sammlerin', password: 'geheim123' })).player;
  g.prog.quests(p);
  const q = p.quests.daily[0];
  g.prog.event(p, g.prog.quests(p).daily[0].kind, 100);
  assert.ok(q.done || p.quests.daily.some((x) => x.done), 'Aufgabe erledigt');
  g.unlock(p, 'first_trade');
  p.recap = { season: 1, returnPct: 4.2, rank: 3, of: 10 };
  let v = g.todo.view(p);
  const qi = byId(v, 'quests');
  assert.ok(qi?.claim && qi.group === 'claim');
  assert.match(byId(v, 'achievements').title, /Erster Trade/);
  assert.equal(byId(v, 'recap').target.act, 'recap');
  const xp = p.xp;
  const r = g.todo.claim(p, 'quests');
  assert.ok(r.claimed.xp > 0 && p.xp === xp, 'XP waren schon gutgeschrieben – Abholen quittiert nur');
  assert.ok(!byId(r, 'quests'));
  g.todo.claim(p, 'achievements');
  g.todo.claim(p, 'recap');
  v = g.todo.view(p);
  assert.ok(!v.items.some((i) => i.group === 'claim'), 'nichts mehr abzuholen');
  assert.throws(() => g.todo.claim(p, 'recap'), /Schon erledigt/);
});

test('Mein Tag: Ausblenden gilt pro Spieler bis zum nächsten Handelstag', async () => {
  const { g, step } = setup();
  const p = (await g.register({ name: 'Ausblenderin', password: 'geheim123' })).player;
  const o = (await g.register({ name: 'Andere', password: 'geheim123' })).player;
  const e = openVote(g);
  const id = `bill-${e.id}`;
  const v = g.todo.hide(p, id);
  assert.ok(!ids(v).includes(id), 'ausgeblendet');
  assert.equal(v.hidden, 1);
  assert.ok(ids(g.todo.view(o)).includes(id), 'andere Spieler sehen den Eintrag weiter');
  assert.throws(() => g.todo.hide(p, 'gibt-es-nicht'), /nicht gefunden/);
  // nächster Handelstag: Ausblendung endet
  const day = g.day;
  for (let i = 0; i < 200 && g.day === day; i++) step();
  assert.ok(g.day > day, 'neuer Handelstag');
  const e2 = openVote(g);
  e2.id = e.id;   // gleiche Vorlage noch offen
  assert.ok(ids(g.todo.view(p)).includes(id), 'am nächsten Handelstag wieder sichtbar');
  // Einblenden
  g.todo.hide(p, id);
  assert.ok(ids(g.todo.unhide(p)).includes(id));
});

test('Mein Tag: Gruppenreihenfolge, Zähler und Push nur bei Änderung', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Ordnerin', password: 'geheim123' })).player;
  registerTodo('test-reihenfolge', (gg, pl) => (pl.id === p.id ? [
    { id: 't-start', group: 'start', title: 'S', target: { view: 'markt' } },
    { id: 't-watch', group: 'watch', title: 'W', target: { view: 'depot' } },
    { id: 't-claim', group: 'claim', title: 'C', target: { view: 'fortschritt' } },
    { id: 't-today2', group: 'today', title: 'T2', deadline: g.clock.now() + 5000, target: { view: 'termine' } },
    { id: 't-today1', group: 'today', title: 'T1', deadline: g.clock.now() + 1000, target: { view: 'termine' } },
    { id: 't-urgent', group: 'urgent', title: 'U', target: { view: 'depot' } },
    { id: 't-bad', group: 'quatsch', title: 'X' },
  ] : []));
  try {
    const v = g.todo.view(p);
    const mine = v.items.filter((i) => i.area === 'test-reihenfolge');
    assert.deepEqual(mine.map((i) => i.id), ['t-urgent', 't-today1', 't-today2', 't-claim', 't-watch', 't-start'], 'nach Dringlichkeit, innerhalb nach Frist');
    const groups = v.items.map((i) => GROUP_ORDER.indexOf(i.group));
    assert.deepEqual(groups, [...groups].sort((a, b) => a - b), 'alle Einträge nach Gruppen sortiert');
    assert.equal(v.views.termine, 2);
    assert.equal(v.views.depot, 1, 'Im Blick zählt nicht');
    assert.equal(v.total, v.items.filter((i) => ['urgent', 'today', 'claim'].includes(i.group)).length);
    // Push: erster Abgleich liefert den Stand, danach nur bei Änderung
    const online = new Set([p.id]);
    assert.ok(g.todo.diff(online, true).has(p.id));
    assert.equal(g.todo.diff(online, true).size, 0, 'unverändert → nichts senden');
    g.todo.hide(p, 't-watch');
    assert.equal(g.todo.diff(online, false).get(p.id)?.hidden, 1, 'berührt und geändert → senden');
    assert.equal(g.todo.diff(online, false).size, 0, 'nicht berührt → nicht neu berechnet');
  } finally { registerTodo('test-reihenfolge', () => []); }
});
