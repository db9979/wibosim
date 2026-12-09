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
const { Clock } = await import('./calendar.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, analysesEnabled: true, analysisDays: 2, agmEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ah-'));
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  g.market.phase = 'continuous';   // Kursalarme der Börsenwerte greifen nur im Börsenhandel (offex.js)
  return { g, clock, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };

test('Feierabend: Watchlist, Kursalarm löst aus und wird entfernt, Plan für den nächsten Tag', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = (await g.register({ name: 'Planerin', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  assert.deepEqual(g.after.toggleWatch(p, 'NRDW').watch, ['NRDW']);
  assert.throws(() => g.after.toggleWatch(p, 'XXXX'), /Unbekannt/);
  assert.throws(() => g.after.addAlert(p, { symbol: 'NRDW', price: s.last * 2 }), /50 %/);
  g.after.addAlert(p, { symbol: 'NRDW', price: Math.round(s.last * 1.01 * 100) / 100 });
  g.after.addAlert(p, { symbol: 'NRDW', price: Math.round(s.last * 0.8 * 100) / 100 });
  assert.equal(p.alerts.length, 2);
  assert.equal(p.alerts[0].dir, 'above');
  s.last *= 1.05;   // Kurs springt über den Alarm
  g.tickCount = 0; g.after.tick(1000);
  assert.equal(p.alerts.length, 1, 'ausgelöster Alarm entfernt');
  const plan = g.after.plan(p);
  assert.equal(plan.watch[0].symbol, 'NRDW');
  assert.equal(plan.alerts.length, 1);
  assert.ok(Array.isArray(plan.orders) && Array.isArray(plan.events));
  g.after.delAlert(p, plan.alerts[0].id);
  assert.equal(p.alerts.length, 0);
});

test('Wochenrückblick nach dem letzten Handelstag der Woche', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = (await g.register({ name: 'Wochentrader', password: 'geheim123' })).player;
  p.trades = 3;
  for (let i = 0; i < 2000 && !p.weekRecap; i++) step(ctx, 5);
  assert.ok(p.weekRecap, 'Rückblick erstellt');
  assert.equal(p.weekRecap.rank, 1);
  assert.equal(typeof p.weekRecap.pct, 'number');
});

test('Analysen: Regeln, Likes, Auswertung nach Ablauf, Ruf', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = (await g.register({ name: 'Analystin', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Leser', password: 'geheim123' })).player;
  const s = g.stocks.get('HNSA');
  assert.throws(() => g.analyses.post(a, { symbol: 'HNSA', dir: 'up', text: 'zu kurz' }), /30 Zeichen/);
  assert.throws(() => g.analyses.post(a, { symbol: 'HNSA', dir: 'up', target: s.last * 0.9, text: 'Starke Zahlen erwartet, Auftragsbuch voll, Marge steigt.' }), /über/);
  // Kursziel 1 Cent über dem Kurs zählt nicht: Mindestabstand
  assert.throws(() => g.analyses.post(a, { symbol: 'HNSA', dir: 'up', target: s.last + 0.01, text: 'Starke Zahlen erwartet, Auftragsbuch voll, Marge steigt.' }), /mindestens/);
  const minPct = g.analyses.view('HNSA', a).minTargetPct;
  assert.ok(minPct >= 3);
  const x = g.analyses.post(a, { symbol: 'HNSA', dir: 'up', target: Math.round(s.last * (1 + minPct / 100 + 0.01) * 100) / 100, text: 'Starke Zahlen erwartet, Auftragsbuch voll, Marge steigt.' });
  assert.throws(() => g.analyses.post(a, { symbol: 'HNSA', dir: 'down', text: 'Doch lieber short, die Bewertung ist einfach zu hoch.' }), /bereits/);
  assert.throws(() => g.analyses.like(a, x.id), /Eigene/);
  assert.equal(g.analyses.like(b, x.id).likes, 1);
  const startDay = g.day;
  for (let i = 0; i < 1000 && g.day < startDay + 3; i++) step(ctx, 5);
  const done = g.analyses.state.list.find((y) => y.id === x.id);
  assert.equal(done.status, 'done');
  assert.equal(done.likePts, 1, 'Like eines Nicht-Freunds zählt');
  assert.equal(done.pts, done.dirPts + done.tgtPts + done.likePts);
  assert.ok(Math.abs(done.dirPts) >= 4, 'Richtung: Treffer oder Malus');
  assert.ok(Number.isFinite(done.idxRet), 'Aktie: gegen den WIBO-10 gemessen');
  const rep = g.analyses.repOf(a.id);
  assert.equal(rep.n, 1);
  assert.equal(g.analyses.board()[0].name, 'Analystin');
  const v = g.analyses.view('HNSA', b);
  assert.equal(v.list[0].liked, true);
});

test('Politik am Abend: Abstimmungen enden in Echtzeit um 20 Uhr', () => {
  const cfg = { ...settings.game, timeMode: 'realtime', timezone: 'Europe/Berlin' };
  const c = new Clock(() => cfg, () => Date.UTC(2026, 11, 2, 9, 0));
  const t = Date.UTC(2026, 11, 2, 9, 0);   // 10:00 Berlin
  assert.equal(c.eveningSlot(t), Date.UTC(2026, 11, 2, 19, 0));
  const late = Date.UTC(2026, 11, 2, 20, 30);   // 21:30 Berlin → nächster Tag 20 Uhr
  assert.equal(c.eveningSlot(late), Date.UTC(2026, 11, 3, 19, 0));
});

test('Kursalarm bearbeiten: Kurs, Richtung und Notiz ändern, Notiz in Meldung', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = (await g.register({ name: 'Alarmfreundin', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  const up = Math.round(s.last * 1.1 * 100) / 100;
  g.after.addAlert(p, { symbol: 'NRDW', price: up, note: '  Gewinne\nmitnehmen  ' });
  const a = p.alerts[0];
  assert.equal(a.note, 'Gewinne mitnehmen', 'Steuerzeichen und Leerraum bereinigt');
  assert.equal(a.dir, 'above');
  // Kurs unter den aktuellen Kurs → Richtung dreht sich, id bleibt
  const down = Math.round(s.last * 0.9 * 100) / 100;
  g.after.editAlert(p, { id: a.id, price: String(down).replace('.', ','), note: 'Nachkaufen' });
  assert.equal(p.alerts.length, 1);
  assert.equal(p.alerts[0].id, a.id);
  assert.equal(p.alerts[0].price, down);
  assert.equal(p.alerts[0].dir, 'below');
  assert.equal(p.alerts[0].note, 'Nachkaufen');
  // nur Notiz ändern, Kurs bleibt; leere Notiz entfernt sie
  g.after.editAlert(p, { id: a.id, note: 'x'.repeat(300) });
  assert.equal(p.alerts[0].price, down);
  assert.equal(p.alerts[0].note.length, 120);
  g.after.editAlert(p, { id: a.id, note: '' });
  assert.equal(p.alerts[0].note, undefined);
  // Regeln wie beim Anlegen
  assert.throws(() => g.after.editAlert(p, { id: a.id, price: s.last * 2 }), /50 %/);
  assert.throws(() => g.after.editAlert(p, { id: a.id, price: s.last }), /praktisch/);
  assert.throws(() => g.after.editAlert(p, { id: 'gibtsnicht', price: down }), /gibt es nicht mehr/);
  // Notiz erscheint in der Benachrichtigung beim Auslösen
  g.after.editAlert(p, { id: a.id, note: 'Jetzt nachkaufen' });
  const sent = [];
  const orig = g.sendTo.bind(g);
  g.sendTo = (id, m) => { if (m.type === 'alert') sent.push(m); return orig(id, m); };
  s.last = down * 0.99;
  g.tickCount = 0; g.after.tick(1000);
  assert.equal(p.alerts.length, 0);
  assert.equal(sent[0]?.note, 'Jetzt nachkaufen');
});
