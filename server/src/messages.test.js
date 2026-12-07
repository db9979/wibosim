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

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dm-'));
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: (id, m) => sent.push([id, m]) });
  const reg = async (name) => (await g.register({ name, password: 'geheim123' })).player;
  const [a, b, c] = [await reg('Anna'), await reg('Bernd'), await reg('Clara')];
  g.msgs.lastSent.clear();
  return { g, a, b, c, sent };
}
const send = (g, p, to, text) => { g.msgs.lastSent.clear(); return g.msgs.send(p, { to, text }); };

test('Nachrichten: Voreinstellung Freunde & Clan, Antworten erlaubt, Einstellung alle/niemand', async () => {
  const { g, a, b, c, sent } = await setup();
  assert.equal(g.msgs.policy(b), 'friends');
  assert.throws(() => send(g, a, 'Bernd', 'Hallo'), /nur Nachrichten von Freunden/);
  g.social.follow(b, 'Anna');               // Bernd folgt Anna → Anna darf Bernd schreiben
  const r = send(g, a, 'Bernd', 'Hallo Bernd!\nWie läuft es?');
  assert.equal(r.msg.mine, true);
  assert.equal(r.msg.text, 'Hallo Bernd!\nWie läuft es?', 'Zeilenumbrüche bleiben');
  assert.ok(sent.some(([id, m]) => id === b.id && m.type === 'dm' && m.with === 'Anna' && !m.msg.mine));
  assert.equal(g.msgs.unread(b), 1);
  // Anna folgt Bernd nicht – trotzdem darf Bernd antworten, weil Anna die Unterhaltung begonnen hat
  send(g, b, 'Anna', 'Gut, danke');
  const t = g.msgs.thread(a, 'Bernd');
  assert.deepEqual(t.msgs.map((m) => [m.mine, m.text]), [[true, 'Hallo Bernd!\nWie läuft es?'], [false, 'Gut, danke']]);
  assert.equal(g.msgs.unread(a), 0, 'Lesen markiert als gelesen');
  // alle / niemand
  g.msgs.setPolicy(c, 'all');
  send(g, a, 'Clara', 'Hi Clara');
  g.msgs.setPolicy(c, 'none');
  assert.throws(() => send(g, b, 'Clara', 'Hallo'), /nimmt keine Nachrichten an/);
  assert.doesNotThrow(() => send(g, c, 'Anna', 'Antwort an Anna'), 'eigene Antworten gehen immer');
  assert.throws(() => g.msgs.setPolicy(c, 'jeder'), /Ungültige/);
});

test('Nachrichten: Clan zählt, Links verboten, leer verboten, Stummschaltung, Rivalen', async () => {
  const { g, a, b } = await setup();
  const club = g.clubs.create(a, { name: 'Bullen', tag: 'BUL', open: true });
  g.clubs.join(b, club.id ?? club.club?.id ?? [...g.clubs.clubs.keys()][0]);
  assert.ok(g.msgs.canWrite(a, b) && g.msgs.canWrite(b, a), 'Clanmitglieder dürfen sich schreiben');
  assert.throws(() => send(g, a, 'Bernd', 'Schau mal www.beispiel.de'), /Links/);
  assert.throws(() => send(g, a, 'Bernd', 'https://x.y'), /Links/);
  assert.throws(() => send(g, a, 'Bernd', '   '), /leer/);
  assert.throws(() => send(g, a, 'Anna', 'Ich'), /selbst/);
  assert.throws(() => send(g, a, 'Niemand', 'Hallo'), /gibt es nicht/);
  const long = send(g, a, 'Bernd', 'x'.repeat(1500));
  assert.equal(long.msg.text.length, 1000);
  a.mutedUntil = Date.now() + 60_000;
  assert.throws(() => send(g, a, 'Bernd', 'Hallo'), /stummgeschaltet/);
  a.mutedUntil = 0;
  b.rival = { char: 'x' };
  assert.throws(() => send(g, a, 'Bernd', 'Hallo'), /Rivalen/);
});

test('Nachrichten: Blockieren, Archiv, Stern, Löschen (nur für mich), Melden und Admin-Entscheidung', async () => {
  const { g, a, b } = await setup();
  g.msgs.setPolicy(b, 'all'); g.msgs.setPolicy(a, 'all');
  send(g, a, 'Bernd', 'Erste');
  send(g, a, 'Bernd', 'Zweite');
  let s = g.msgs.act(b, 'Anna', 'star');
  assert.equal(s.convs[0].star, true);
  s = g.msgs.act(b, ['Anna'], 'archive');
  assert.equal(s.convs[0].arch, true); assert.equal(s.unread, 0);
  send(g, a, 'Bernd', 'Dritte');
  assert.equal(g.msgs.list(b)[0].arch, false, 'neue Nachricht holt aus dem Archiv');
  // Melden
  const msgId = g.msgs.thread(b, 'Anna').msgs.at(-1).id;
  assert.throws(() => g.msgs.report(a, msgId), /nicht melden/, 'nur der Empfänger meldet');
  g.msgs.report(b, msgId, 'Beleidigung');
  assert.throws(() => g.msgs.report(b, msgId), /schon gemeldet/);
  const rep = g.msgs.adminReports(true);
  assert.equal(rep.length, 1);
  assert.equal(rep[0].sender, 'Anna');
  assert.ok(rep[0].context.some((c) => c.reported && c.text === 'Dritte'));
  g.msgs.adminResolve(rep[0].id, 'mute');
  assert.ok(a.mutedUntil > Date.now(), 'Absender stummgeschaltet');
  assert.ok(!g.msgs.thread(b, 'Anna').msgs.some((m) => m.text === 'Dritte'), 'Nachricht entfernt');
  assert.equal(g.msgs.adminReports(true).length, 0);
  assert.ok(b.inbox.some((i) => i.title === 'Deine Meldung wurde geprüft'));
  a.mutedUntil = 0;
  // Löschen nur für mich
  g.msgs.act(b, 'Anna', 'delete');
  assert.equal(g.msgs.list(b).length, 0);
  assert.equal(g.msgs.list(a).length, 1, 'beim anderen bleibt die Unterhaltung');
  // Blockieren
  g.msgs.block(b, 'Anna');
  assert.throws(() => send(g, a, 'Bernd', 'Hallo?'), /nimmt keine Nachrichten von dir an/);
  assert.throws(() => send(g, b, 'Anna', 'Hallo?'), /blockiert/);
  assert.deepEqual(g.msgs.summary(b).blocks, ['Anna']);
  g.msgs.unblock(b, 'Anna');
  assert.doesNotThrow(() => send(g, a, 'Bernd', 'Wieder da'));
  assert.equal(g.msgs.list(b).length, 1, 'nach dem Löschen erscheint nur Neues');
  assert.equal(g.msgs.thread(b, 'Anna').msgs.length, 1);
});

test('Nachrichten: höchstens 10 neue Unterhaltungen pro Tag', async () => {
  const { g, a } = await setup();
  for (let i = 0; i < 11; i++) { const p = (await g.register({ name: `Ziel${i}x`, password: 'geheim123' })).player; g.msgs.setPolicy(p, 'all'); }
  for (let i = 0; i < 10; i++) send(g, a, `Ziel${i}x`, 'Hallo');
  assert.throws(() => send(g, a, 'Ziel10x', 'Hallo'), /neue Unterhaltungen/);
  assert.doesNotThrow(() => send(g, a, 'Ziel0x', 'Nochmal'), 'bestehende Unterhaltung geht weiter');
});
