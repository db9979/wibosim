// Beenden des Servers (server/lifecycle.js): Saison-Zeitraffer fand Speicher-Zeitgeber, die nach store.close() noch
// schrieben (Firmengeschichte, Porträt), und Intervalle (Wache u. a.), die weiterliefen. Jetzt: Takt und Zeitgeber
// anhalten, verzögerte Speicherungen sofort schreiben, erst dann die Datenbank schließen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
const { installShutdown, every, track, timers } = await import('./server/lifecycle.js');
const { Store } = await import('./store.js');
const { KiSaver } = await import('./kisave.js');

test('Beenden: Takt und Zeitgeber vor dem Schließen angehalten, Geschichte/Porträt sofort gespeichert', async () => {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-life-')));
  const order = [];
  const saver = (key) => {
    const s = new KiSaver({ store, key, snapshot: () => ({ key, closedAtSave: !!store.closed }), delayMs: 60_000 });
    s.mark();   // verzögert vorgemerkt – der Zeitgeber käme erst nach dem Beenden
    return s;
  };
  const story = { saver: saver('story') }, portrait = { saver: saver('portrait') };
  let ran = 0;
  every(5, 'test', () => { ran++; });
  const raw = track(setInterval(() => { ran++; }, 5));
  const game = {
    story, portrait, broadcast: () => {}, flush: () => order.push(`flush:${store.closed ? 'zu' : 'offen'}`),
  };
  const ctx = { game, store, keys: { flush: () => order.push('keys') }, net: { stop: () => order.push('net.stop') } };
  const exit = process.exit;
  let code = null;
  process.exit = (c) => { code = c; };
  const listeners = ['SIGINT', 'SIGTERM', 'uncaughtException', 'unhandledRejection'].map((ev) => [ev, process.listeners(ev).slice()]);
  try {
    const shutdown = installShutdown(ctx);
    shutdown(0);
    assert.equal(order[0], 'net.stop', 'Takt zuerst angehalten');
    assert.deepEqual(order.slice(1), ['keys', 'flush:offen']);
    assert.equal(store.closed, true);
    assert.equal(timers.size, 0, 'alle vorgemerkten Zeitgeber angehalten');
    const before = ran;
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(ran, before, 'Intervalle laufen nicht weiter');
    // gespeichert, solange die Datenbank offen war
    const st2 = new Store(store.dir);
    assert.deepEqual(st2.metaGet('story'), { key: 'story', closedAtSave: false });
    assert.deepEqual(st2.metaGet('portrait'), { key: 'portrait', closedAtSave: false });
    st2.close();
    // späteres Vormerken nach dem Schließen schreibt nichts und wirft nicht
    story.saver.mark();
    assert.equal(story.saver.saveNow(), false);
    await new Promise((r) => setTimeout(r, 350));
    assert.equal(code, 0);
  } finally {
    process.exit = exit;
    clearInterval(raw);
    for (const [ev, ls] of listeners) { process.removeAllListeners(ev); for (const l of ls) process.on(ev, l); }
  }
});
