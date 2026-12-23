// Geführter Einstieg (onboarding.js): nur für neue Konten, Aufgaben über Spielereignisse und Depotzustand,
// Erfahrungspunkte und Abzeichen, überspringbar, endet nach der ersten Woche, Anzeige in „Mein Tag“.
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
const { ONB_TASKS, ONB_BONUS_XP, ONB_ACHIEVEMENT, ONB_XP_TOTAL } = await import('./onboarding.js');
const { ACHIEVEMENTS } = await import('./achievements.js');
const { hasIcon } = await import('../public/js/icons.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

async function setup() {
  Object.assign(settings.game, { onbEnabled: true, onbDays: 7, onbStaged: false });   // gestaffelt: eigener Test
  const sent = [];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-onb-'));
  const g = new Game({ store: new Store(dir), sendTo: (pid, m) => sent.push({ pid, ...m }) });
  const reg = async (name) => (await g.register({ name: `${name}${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  return { g, sent, reg, p: await reg('Neuling') };
}
const stocksBySector = (g) => {
  const out = new Map();
  for (const s of g.stocks.values()) if (s.kind === 'stock' && !out.has(s.sector)) out.set(s.sector, s);
  return [...out.values()];
};
const todoItem = (g, p) => g.todo.items(p).find((x) => x.area === 'onboarding');

test('Aufgaben, Abzeichen und Icons sind vollständig beschrieben', () => {
  assert.ok(ONB_TASKS.length >= 6);
  const ids = new Set();
  for (const t of ONB_TASKS) {
    assert.ok(!ids.has(t.id)); ids.add(t.id);
    assert.ok(t.title && t.text.length > 40, t.id);
    assert.ok(t.xp > 0 && t.xp <= 50, 'kleine Belohnung');
    assert.ok(hasIcon(t.icon), `Icon ${t.icon}`);
    assert.ok(t.target?.view || t.target?.act, t.id);
    assert.ok(t.kind || t.state, t.id);
  }
  for (const id of ['limit', 'stop', 'spread', 'paper', 'tip', 'coach']) assert.ok(ids.has(id), id);
  assert.ok(!ids.has('agm'), 'Hauptversammlung hängt vom Zufall ab – keine Einstiegsaufgabe mehr');
  for (const t of ONB_TASKS) assert.doesNotMatch(t.text, /nächste Auktion gesammelt|Trailing-Stop/, `${t.id}: veralteter Text`);
  assert.ok(ACHIEVEMENTS[ONB_ACHIEVEMENT]);
  assert.ok(hasIcon(ACHIEVEMENTS[ONB_ACHIEVEMENT].icon));
  assert.equal(ONB_XP_TOTAL, ONB_TASKS.reduce((a, t) => a + t.xp, 0) + ONB_BONUS_XP);
});

test('neue Spieler bekommen den Einstieg, bestehende und Rivalen nicht', async () => {
  const { g, p, reg } = await setup();
  assert.ok(p.onb);
  assert.equal(g.onb.active(p), true);
  const it = todoItem(g, p);
  assert.equal(it.group, 'start');
  assert.equal(it.onb.n, 0);
  assert.equal(it.onb.total, ONB_TASKS.length);
  assert.match(it.detail, /Als Nächstes: Kaufe deine ersten Aktien/);
  // „Dein erster Kauf“ und „Position absichern“ stehen schon im Einstieg – keine Doppelung in „Erste Schritte“
  const ids = g.todo.items(p).map((x) => x.id);
  assert.ok(!ids.includes('firstTrade'));

  // bestehender Spieler (vor der Funktion angelegt): kein p.onb, also nichts
  const old = await reg('Alter');
  delete old.onb;
  assert.equal(g.onb.active(old), false);
  assert.equal(todoItem(g, old), undefined);
  assert.ok(g.todo.items(old).some((x) => x.id === 'firstTrade'), 'alte Erste Schritte bleiben');
  assert.deepEqual(g.onb.view(old), { active: false });

  const r = g.createRival({ name: 'RivaleX', pw: 'x', rival: { char: 'x', active: true } });
  assert.equal(r.onb, undefined);

  settings.game.onbEnabled = false;
  const off = await reg('Ohne');
  assert.equal(off.onb, undefined);
  assert.equal(g.onb.active(p), false, 'abgeschaltet: auch laufende Einstiege ruhen');
  settings.game.onbEnabled = true;
});

test('Aufgaben werden über Spielereignisse erledigt und bringen Erfahrungspunkte', async () => {
  const { g, p, sent } = await setup();
  // ausgeloste Tages- und Wochenaufgaben weg: „Order vormerken“ gäbe für dieselbe Order eigene Punkte
  g.prog.quests(p);
  p.quests.daily = []; p.quests.weekly = []; p.quests.fresh = [];
  const xp0 = p.xp;
  // Limit-Order über das echte Orderticket
  const s = stocksBySector(g)[0];
  g.placeOrder(p, { symbol: s.symbol, side: 'buy', type: 'limit', qty: 1, price: Math.round(s.last * 0.9 * 100) / 100 });
  assert.ok(p.onb.done.limit, 'Limit-Order zählt');
  assert.equal(p.xp, xp0 + ONB_TASKS.find((t) => t.id === 'limit').xp);
  const msg = sent.find((m) => m.type === 'onb');
  assert.equal(msg.pid, p.id);
  assert.equal(msg.task.id, 'limit');
  assert.equal(msg.n, 1);
  assert.equal(msg.finished, false);
  // dieselbe Aufgabe zählt nur einmal
  const before = Object.keys(p.onb.done).length;
  g.onb.event(p, 'limit');
  assert.equal(Object.keys(p.onb.done).length, before, 'doppelt zählt nicht');

  g.prog.event(p, 'stop');
  g.prog.event(p, 'tip'); g.prog.event(p, 'tip');
  assert.ok(!p.onb.done.tip, 'erst nach 3 Tipps');
  assert.equal(g.onb.view(p).tasks.find((t) => t.id === 'tip').progress, 2);
  g.prog.event(p, 'tip');
  g.onb.event(p, 'paper');
  g.onb.event(p, 'coach');
  for (const id of ['stop', 'tip', 'paper', 'coach']) assert.ok(p.onb.done[id], id);
  assert.equal(todoItem(g, p).onb.n, 5);
});

test('Streuen über drei Branchen zählt aus dem Depot; alles erledigt gibt Bonus und Abzeichen', async () => {
  const { g, p, sent } = await setup();
  const [a, b, c] = stocksBySector(g);
  for (const id of ['limit', 'stop', 'paper', 'tip', 'tip', 'tip', 'coach']) g.onb.event(p, ONB_TASKS.find((t) => t.id === id).kind);
  p.positions[a.symbol] = { qty: 5, avgCost: a.last };
  p.positions[b.symbol] = { qty: 5, avgCost: b.last };
  g.onb.check(p);
  assert.ok(!p.onb.done.spread);
  assert.equal(g.onb.view(p).tasks.find((t) => t.id === 'spread').progress, 2);
  p.positions[c.symbol] = { qty: 5, avgCost: c.last };
  const xpBefore = p.xp;
  g.prog.event(p, 'trade');   // erster Kauf und gleichzeitig dritte Branche
  assert.ok(p.onb.done.buy && p.onb.done.spread);
  assert.ok(p.onb.doneAt, 'abgeschlossen');
  assert.ok(p.achievements.includes(ONB_ACHIEVEMENT), 'Abzeichen');
  const fin = sent.filter((m) => m.type === 'onb').at(-1);
  assert.equal(fin.finished, true);
  assert.equal(fin.bonusXp, ONB_BONUS_XP);
  const gained = ONB_TASKS.find((t) => t.id === 'buy').xp + ONB_TASKS.find((t) => t.id === 'spread').xp + ONB_BONUS_XP + 25;   // +25 je Erfolg (game.unlock)
  assert.equal(p.xp, xpBefore + gained);
  assert.equal(g.onb.active(p), false);
  assert.equal(todoItem(g, p), undefined, 'fertig: verschwindet aus „Mein Tag“');
  const v = g.onb.view(p);
  assert.equal(v.finished, true);
  assert.equal(v.xp, ONB_XP_TOTAL);
  assert.equal(p.cash, settings.game.startCash - 0, 'kein Spielgeld als Belohnung');
});

test('überspringen und Ablauf nach der ersten Woche', async () => {
  const { g, p, reg } = await setup();
  const v = g.onb.skip(p);
  assert.equal(v.active, false);
  assert.equal(v.skipped, true);
  assert.equal(todoItem(g, p), undefined);
  assert.throws(() => g.onb.skip(p), /beendet/);
  g.onb.event(p, 'paper');
  assert.ok(!p.onb.done.paper, 'übersprungen: zählt nicht mehr');

  const q = await reg('Spaet');
  // Frist in Handelstagen: Anmeldetag zählt nicht mit, danach onbDays Handelstage
  q.onb.day0 = g.day - 8;
  assert.equal(g.onb.active(q), false);
  settings.game.onbDays = 10;
  assert.equal(g.onb.active(q), true, 'Dauer einstellbar');
  settings.game.onbDays = 7;
  q.onb.day0 = g.day - 7;
  assert.equal(g.onb.active(q), true, 'letzter Handelstag zählt noch');
  assert.equal(g.onb.daysLeft(q), 0);
  // Stand von vor der Umstellung (ohne day0): nach 7 Kalendertagen abgelaufen, sonst volle Frist ab jetzt
  const old = await reg('Altstand');
  delete old.onb.day0; old.onb.at = Date.now() - 8 * 86_400_000;
  assert.equal(g.onb.active(old), false);
  const fresh = await reg('Altfrisch');
  delete fresh.onb.day0; fresh.onb.at = Date.now() - 2 * 86_400_000;
  assert.equal(g.onb.active(fresh), true);
  assert.equal(fresh.onb.day0, g.day);
});

test('Stand übersteht einen Neustart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-onb-r-'));
  Object.assign(settings.game, { onbEnabled: true, onbDays: 7, onbStaged: false });   // gestaffelt: eigener Test
  const g = new Game({ store: new Store(dir), sendTo: () => {} });
  const p = (await g.register({ name: 'Bleiber', password: 'geheim123' })).player;
  g.onb.event(p, 'paper');
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), sendTo: () => {} });
  const p2 = g2.byName('Bleiber');
  assert.ok(p2.onb?.done?.paper);
  assert.equal(g2.onb.active(p2), true);
});
