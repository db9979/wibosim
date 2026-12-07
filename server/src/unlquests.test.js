// Tages- und Wochenaufgaben passen zu den Freischaltungen (progress.js + unlocks.js): neue Spieler bekommen keine
// Aufgaben für noch gesperrte Funktionen, vergebene ohne Fortschritt werden fair ersetzt, Bestandsspieler bleiben unberührt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-uq-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { QUESTS, questPool, questFair, questText } = await import('./progress.js');
const { UNL_BY_ID } = await import('../public/js/unlocks.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const all = [...QUESTS.daily, ...QUESTS.weekly];
const lockAll = (f) => !!f;

test('Tabelle: Aufgaben mit Funktion verweisen auf echte Freischaltungen', () => {
  for (const q of all) {
    if (q.feat) assert.ok(UNL_BY_ID[q.feat], `${q.id}: ${q.feat}`);
    if (q.alt) assert.ok(UNL_BY_ID[q.alt.feat] && q.alt.text, q.id);
  }
  assert.deepEqual(all.filter((q) => q.feat === 'battlebot').map((q) => q.id).sort(), ['w_battle', 'w_win']);
  // genug freie Aufgaben für drei je Liste
  assert.ok(questPool(QUESTS.daily, lockAll).length >= 3);
  assert.ok(questPool(QUESTS.weekly, lockAll).length >= 3);
});

test('questFair: nur unbegonnene Aufgaben gesperrter Funktionen werden ersetzt, ohne Doppelte', () => {
  const list = [{ id: 'w_battle', progress: 0, done: false }, { id: 'w_win', progress: 0, done: true }, { id: 'w_div', progress: 0, done: false }];
  assert.equal(questFair(list, QUESTS.weekly, lockAll, 'x'), true);
  assert.notEqual(list[0].id, 'w_battle', 'unbegonnen → ersetzt');
  assert.equal(list[1].id, 'w_win', 'erledigt bleibt');
  assert.equal(new Set(list.map((e) => e.id)).size, 3, 'keine Doppelten');
  assert.ok(!QUESTS.weekly.find((q) => q.id === list[0].id).feat);
  const started = [{ id: 'w_battle', progress: 1, done: false }];
  assert.equal(questFair(started, QUESTS.weekly, lockAll, 'x'), false, 'begonnen bleibt gültig');
  assert.equal(questFair([{ id: 'w_battle', progress: 0, done: false }], QUESTS.weekly, () => false, 'x'), false, 'frei: nichts zu tun');
  // deterministisch
  const a = [{ id: 'w_battle', progress: 0, done: false }], b = [{ id: 'w_battle', progress: 0, done: false }];
  questFair(a, QUESTS.weekly, lockAll, 's'); questFair(b, QUESTS.weekly, lockAll, 's');
  assert.equal(a[0].id, b[0].id);
});

test('questText: Stopp-Aufgabe ohne gesperrte Orderarten', () => {
  const d = QUESTS.daily.find((q) => q.id === 'd_stop');
  assert.match(questText(d, lockAll), /Stop-Loss ab$/);
  assert.match(questText(d, () => false), /Trailing-Stop oder OCO/);
});

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-uq-'));
  const g = new Game({ store: new Store(dir), sendTo: () => {} });
  const reg = async (name) => (await g.register({ name: `${name}${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  return { g, reg };
}

test('Neues Konto: keine Battle-Aufgaben, vergebene werden beim nächsten Durchlauf ersetzt', async () => {
  const { g, reg } = await setup();
  const p = await reg('Neu');
  assert.ok(g.unl.gated(p));
  // vergebene Wochenaufgabe einer gesperrten Funktion (z. B. vor der Freischalt-Regel vergeben)
  p.quests.weekly[0] = { id: 'w_battle', progress: 0, done: false };
  p.quests.chk = null;
  const q = g.prog.quests(p);
  for (const e of [...q.daily, ...q.weekly]) assert.ok(!e.feat, `${e.id} gehört zu einer gesperrten Funktion`);
  assert.equal(q.daily.find((e) => e.id === 'd_stop')?.text ?? 'Sichere eine Aktie aus deinem Depot mit einem Stop-Loss ab', 'Sichere eine Aktie aus deinem Depot mit einem Stop-Loss ab');
  // neue Woche: Auswahl ohne gesperrte Funktion
  const id = p.id;
  for (let i = 0; i < 25; i++) {   // andere Saat (Spielerkennung) → andere Auswahl
    p.id = `${id}-${i}`; p.quests.week = null; p.quests.day = null;
    const r = g.prog.quests(p);
    assert.ok(!r.weekly.some((e) => e.feat), `Auswahl ${i}`);
  }
  p.id = id;
});

test('Begonnene Battle-Aufgabe bleibt gültig; nach Freischaltung wieder im Pool', async () => {
  const { g, reg } = await setup();
  const p = await reg('Halb');
  p.quests.weekly[0] = { id: 'w_battle', progress: 1, done: false };
  p.quests.chk = null;
  assert.equal(g.prog.quests(p).weekly[0].id, 'w_battle');
  p.unl.got.battlebot = Date.now();   // freigeschaltet
  let seen = false;
  const id = p.id;
  for (let i = 0; i < 40 && !seen; i++) { p.id = `${id}-${i}`; p.quests.week = null; seen = g.prog.quests(p).weekly.some((e) => e.feat === 'battlebot'); }
  p.id = id;
  assert.ok(seen, 'Battle-Aufgaben kommen nach der Freischaltung wieder vor');
});

test('Bestandsspieler (ohne Stufen) bekommt unverändert alle Aufgaben und keinen Stufen-Stand angelegt', async () => {
  const { g, reg } = await setup();
  const p = await reg('Alt');
  delete p.unl;
  p.quests = null;
  const q = g.prog.quests(p);
  assert.equal(p.unl, undefined, 'Aufgaben legen keinen Stufen-Stand an');
  assert.equal(q.weekly.length, 3);
  const d = q.daily.find((e) => e.id === 'd_stop');
  if (d) assert.match(d.text, /Trailing-Stop/);
});
