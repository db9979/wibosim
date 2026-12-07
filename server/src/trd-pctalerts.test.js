// Kursalarme in Prozent: „±X % seit Kauf“ (einmalig) und „Tagesbewegung über X %“ (einmal je Handelstag),
// serverseitig geprüft wie die €-Alarme und über dieselbe Hinweis-Prüfung (Kategorie Kursalarme) gemeldet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { makePctAlert, pctAlertHit, alertLabel, pctAlertText, parsePct, isPctAlert } from '../public/js/pctalertcore.js';
import { SEND_CAT, routeFor } from './notifyprefs.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pa-'));
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: (pid, m) => { sent.push(m); } });
  g.market.phase = 'continuous';   // Kursalarme der Börsenwerte greifen nur im Börsenhandel (offex.js)
  return { g, sent };
}
const check = (g) => { g.tickCount = 0; g.after.tick(1000); };

test('Regeln: Prozentwert, Arten, Richtung, Beschriftung', () => {
  assert.equal(parsePct('2,5'), 2.5);
  assert.throws(() => parsePct('0,2'), /zwischen/);
  assert.throws(() => parsePct('80'), /zwischen/);
  assert.deepEqual(makePctAlert({ mode: 'day', pct: 3 }), { mode: 'day', pct: 3 });
  assert.throws(() => makePctAlert({ mode: 'cost', pct: 5 }, null), /Position/);
  assert.deepEqual(makePctAlert({ mode: 'cost', pct: 5, dir: 'x' }, { qty: 3, avgCost: 10 }), { mode: 'cost', pct: 5, dir: 'both' });
  assert.throws(() => makePctAlert({ mode: 'foo', pct: 5 }), /Alarmart/);
  assert.equal(alertLabel({ mode: 'cost', pct: 5, dir: 'both' }), '±5 % seit Kauf');
  assert.equal(alertLabel({ mode: 'cost', pct: 2.5, dir: 'below' }), '−2,5 % seit Kauf');
  assert.equal(alertLabel({ mode: 'day', pct: 3 }), 'Tagesbewegung über 3 %');
  assert.equal(alertLabel({ price: 12.5, dir: 'above' }), '≥ 12,50 €');
  assert.ok(!isPctAlert({ price: 1, dir: 'above' }));
});

test('Auslösen: seit Kauf (Richtung, ohne Position wartend) und Tagesbewegung (einmal je Tag)', () => {
  const cost = { mode: 'cost', pct: 5, dir: 'above' };
  const pos = { qty: 10, avgCost: 100 };
  assert.equal(pctAlertHit(cost, { last: 104.9 }, pos, 1), null);
  const h = pctAlertHit(cost, { last: 105 }, pos, 1);
  assert.equal(h.dir, 'above'); assert.equal(h.target, 105);
  assert.equal(pctAlertHit(cost, { last: 80 }, pos, 1), null, 'nur steigend');
  assert.equal(pctAlertHit({ ...cost, dir: 'both' }, { last: 94 }, pos, 1).dir, 'below');
  assert.equal(pctAlertHit({ ...cost, dir: 'both' }, { last: 94 }, { qty: 0, avgCost: 100 }, 1), null, 'ohne Position wartet er');
  const day = { mode: 'day', pct: 3 };
  assert.equal(pctAlertHit(day, { last: 102, prevClose: 100 }, null, 7), null);
  assert.equal(pctAlertHit(day, { last: 96.9, prevClose: 100 }, null, 7).dir, 'below');
  assert.equal(pctAlertHit({ ...day, firedDay: 7 }, { last: 90, prevClose: 100 }, null, 7), null, 'heute schon gemeldet');
  assert.ok(pctAlertHit({ ...day, firedDay: 7 }, { last: 90, prevClose: 100 }, null, 8), 'am nächsten Tag wieder');
  const txt = pctAlertText(cost, { symbol: 'X', name: 'Xfirma', last: 105 }, h, { short: true });
  assert.match(txt.title, /\+5,00 % seit Kauf/);
  assert.match(txt.text, /Short-Position liegt damit im Verlust/);
});

test('Spiel: Alarm seit Kauf löst einmal aus und wird gelöscht, Meldung als Kursalarm', async () => {
  const { g, sent } = setup();
  const p = (await g.register({ name: 'Prozentina', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  assert.throws(() => g.after.addAlert(p, { symbol: 'NRDW', mode: 'cost', pct: 5 }), /Position/);
  p.positions.NRDW = { qty: 10, avgCost: s.last };
  g.after.addAlert(p, { symbol: 'NRDW', mode: 'cost', pct: 5, dir: 'both', note: 'nachziehen' });
  assert.equal(p.alerts[0].mode, 'cost');
  assert.equal(p.alerts[0].price, undefined);
  check(g);
  assert.equal(p.alerts.length, 1, 'noch nicht ausgelöst');
  s.last *= 0.94;
  check(g);
  assert.equal(p.alerts.length, 0, 'ausgelöst und gelöscht');
  const m = sent.find((x) => x.type === 'alert');
  assert.ok(m, 'Live-Hinweis gesendet');
  assert.equal(m.dir, 'below'); assert.equal(m.mode, 'cost'); assert.equal(m.note, 'nachziehen');
  assert.ok(m.ch && typeof m.ch === 'object', 'Wege aus der zentralen Hinweis-Prüfung');
  assert.equal(SEND_CAT.alert, 'alert');
  assert.deepEqual(m.ch, routeFor(g, p, { cat: 'alert' }));
  assert.match(p.alertHits.at(-1).text, /seit|Einstand/);
  // „Mein Tag“ zeigt den Text des Prozent-Alarms
  const todo = readFileSync(new URL('./todo.js', import.meta.url), 'utf8');
  assert.match(todo, /detail: a\.text \?\?/);
});

test('Spiel: Tagesbewegung meldet sich nur einmal je Handelstag und bleibt bestehen; ändern und löschen', async () => {
  const { g, sent } = setup();
  const p = (await g.register({ name: 'Tagesbeweger', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  g.after.addAlert(p, { symbol: 'NRDW', mode: 'day', pct: 3 });
  s.prevClose = s.last;
  s.last = s.prevClose * 1.04;
  check(g);
  check(g);
  assert.equal(sent.filter((x) => x.type === 'alert').length, 1, 'nur einmal am Tag');
  assert.equal(p.alerts.length, 1, 'bleibt bestehen');
  assert.equal(p.alerts[0].firedDay, g.day);
  g.day += 1;
  check(g);
  assert.equal(sent.filter((x) => x.type === 'alert').length, 2, 'am nächsten Tag wieder');
  g.after.editAlert(p, { id: p.alerts[0].id, pct: '6' });
  assert.equal(p.alerts[0].pct, 6);
  assert.equal(p.alerts[0].firedDay, undefined, 'neue Schwelle darf heute melden');
  assert.throws(() => g.after.editAlert(p, { id: p.alerts[0].id, pct: 99 }), /zwischen/);
  g.after.delAlert(p, p.alerts[0].id);
  assert.equal(p.alerts.length, 0);
});

test('Aktiensplit/Umstellung lassen Prozent-Alarme unverändert (kein €-Kurs)', () => {
  const split = readFileSync(new URL('./splits.js', import.meta.url), 'utf8');
  const corp = readFileSync(new URL('./corpaction.js', import.meta.url), 'utf8');
  assert.match(split, /a\.symbol === sym && a\.price\)/);
  assert.match(corp, /if \(a\.price\) a\.price = r2\(a\.price \* f\)/);
});

test('Client: Alarm-Dialog bietet Kurs, seit Kauf und Tagesbewegung; Plan zeigt Prozent-Alarme', () => {
  const al = readFileSync(new URL('../public/js/alerts.js', import.meta.url), 'utf8');
  assert.match(al, /data-almode="price"/);
  assert.match(al, /data-almode="cost"/);
  assert.match(al, /data-almode="day"/);
  assert.match(al, /request\('alertAdd', \{ symbol, mode, pct:/);
  const info = readFileSync(new URL('../public/js/info.js', import.meta.url), 'utf8');
  assert.match(info, /isPctAlert\(a\) \? esc\(alertLabel\(a\)\)/);
  const idx = readFileSync(new URL('./server/actions.js', import.meta.url), 'utf8');
  assert.match(idx, /mode: m\.mode, pct: m\.pct, dir: m\.dir/);
});
