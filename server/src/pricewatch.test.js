// Kurs-Wächter (pricewatch.js): meldet Kursänderungen ohne Handel bei geschlossener Börse, lässt Abschlüsse und
// Dividendenabschläge durch und hängt sich im Handel wieder ab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pw-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, eveningTrading: true });
settings.news.enabled = false;

test('Kurs-Wächter: Änderung ohne Handel wird gemeldet, Abschluss und Dividende nicht; im Handel abgehängt', async () => {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pw2-'))), now: () => clock.t, sendTo: () => {} });
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
  for (let i = 0; i < 400 && !(g.market.phase === 'continuous'); i++) step();
  for (let i = 0; i < 400 && !(g.market.phase === 'closed' && g.market.lastCloseAt > 0); i++) step();
  step();
  assert.ok(g.pw.armed.size > 0, 'bei geschlossener Börse angehängt');
  const s = g.stocks.get('NVLT');
  const warn = console.warn; const logs = []; console.warn = (...a) => logs.push(a.join(' '));
  try {
    const was = s.last;
    s.last = Math.round(was * 0.9 * 100) / 100;   // Änderung ohne Handel
    assert.equal(s.last, Math.round(was * 0.9 * 100) / 100, 'Wert wird trotzdem gesetzt (nur beobachten)');
    assert.equal(g.pw.hits.length, 1);
    assert.equal(g.pw.hits[0].symbol, 'NVLT');
    assert.match(g.pw.hits[0].where, /pricewatch\.test\.js/);
    assert.ok(logs.some((l) => l.includes('[kurswächter] NVLT')), 'Server-Log');
    const n = g.pw.hits.length;
    g.ex.exDividend(s, 0.1, 'Test');
    assert.equal(g.pw.hits.length, n, 'Dividendenabschlag ist erlaubt');
    // Abschluss im Abendhandel (falls offen): erlaubt
    if (g.ex.eveningQuote(s)) {
      const p = (await g.register({ name: 'Wachtest', password: 'geheim123' })).player;
      g.ex.place(p, { symbol: 'NVLT', side: 'buy', type: 'market', qty: 1, venue: 'evening' });
      assert.equal(g.pw.hits.length, n, 'Abendhandel ist erlaubt');
    }
  } finally { console.warn = warn; }
  // Börse öffnet wieder: abgehängt, normale Eigenschaft mit gleichem Wert
  for (let i = 0; i < 400 && g.market.phase !== 'continuous'; i++) step();
  assert.equal(g.pw.armed.size, 0);
  const d = Object.getOwnPropertyDescriptor(s, 'last');
  assert.ok('value' in d && d.writable, 'wieder Datenfeld');
});
