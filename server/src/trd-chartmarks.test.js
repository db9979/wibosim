// Eigene Trades im Kurschart: Zuordnung zu Balken, Order-Linien, Textfassung (chartmarks.js) und die Server-Abfrage
// „myTrades“ (tradeoverlay.js: gespeicherte und noch nicht geschriebene Ausführungen).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { barIndexAt, tradeMarks, orderLevels, levelsKey, overlayText } from '../public/js/chartmarks.js';
import { shapeTrades, accountKind, MAX_TRADES } from './tradeoverlay.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { myTrades } = await import('./tradeoverlay.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

test('Zuordnung: Minutenbalken [t, nächster t), Tagesbalken bis zum Schluss (ts), laufender Tag', () => {
  const mins = [{ t: 1000 }, { t: 2000 }, { t: 3000 }];
  assert.equal(barIndexAt(mins, 999, { minute: true }), -1);
  assert.equal(barIndexAt(mins, 1000, { minute: true }), 0);
  assert.equal(barIndexAt(mins, 2999, { minute: true }), 1);
  assert.equal(barIndexAt(mins, 3500, { minute: true }), 2);
  assert.equal(barIndexAt(mins, 9000, { minute: true }), -1, 'weit nach dem letzten Balken');
  const days = [{ day: 1, ts: 100 }, { day: 2, ts: 200 }, { day: 3, ts: 300, live: true }];
  assert.equal(barIndexAt(days, 150), 1, 'Trade am Tag 2 (vor dessen Schluss)');
  assert.equal(barIndexAt(days, 100), 0);
  assert.equal(barIndexAt(days, 350), 2, 'nach dem letzten Schluss: laufender Tag');
  assert.equal(barIndexAt(days, -500), -1, 'lange vor dem Zeitraum');
  const weeks = [{ day: 1, ts: 100, tsTo: 500 }, { day: 6, ts: 600, tsTo: 1000 }];
  assert.equal(barIndexAt(weeks, 550), 1, 'zusammengefasste Balken: bis tsTo');
});

test('Markierungen je Balken: Käufe/Verkäufe zusammengefasst, Tooltip, Textfassung', () => {
  const bars = [{ t: 0 }, { t: 60 }, { t: 120 }];
  const trades = [
    { ts: 10, side: 'buy', qty: 10, price: 10, acc: 'main' },
    { ts: 20, side: 'buy', qty: 30, price: 12, acc: 'battle' },
    { ts: 130, side: 'sell', qty: 5, price: 15, acc: 'main' },
  ];
  const m = tradeMarks(trades, bars, { minute: true });
  assert.equal(m.length, 2);
  assert.equal(m[0].i, 0); assert.equal(m[0].buy.qty, 40); assert.equal(m[0].buy.n, 2);
  assert.ok(Math.abs(m[0].buy.px - 11.5) < 1e-9, 'Durchschnittskurs');
  assert.deepEqual(m[0].tip, ['Dein Kauf: 10 × 10,00 €', 'Dein Kauf: 30 × 12,00 € (Battle)']);
  assert.equal(m[1].sell.qty, 5);
  const levels = orderLevels([
    { acc: 'main', p: { orders: [{ symbol: 'A', side: 'buy', price: 9.5, qty: 10, filled: 4 }, { symbol: 'B', side: 'buy', price: 1, qty: 1 }],
      cond: [{ symbol: 'A', side: 'sell', type: 'stop', trigger: 8, qty: 40, label: 'Stop-Loss' }, { symbol: 'A', side: 'sell', type: 'takeprofit', trigger: 20, qty: 40 }] } },
    { acc: 'battle', p: { cond: [{ symbol: 'A', side: 'sell', type: 'trailing', trigger: 11, trailPct: 0.05, qty: 30 }] } },
    { acc: 'fund', p: null },
  ], 'A');
  assert.deepEqual(levels.map((l) => [l.kind, l.p]), [['tp', 20], ['stop', 11], ['limit', 9.5], ['stop', 8]]);
  assert.equal(levels[2].tip, 'Limit-Kauf 6 St. 9,50 €');
  assert.equal(levels[1].tip, 'Trailing-Stop 30 St. ab 11,00 € (5 %) · Battle');
  assert.notEqual(levelsKey(levels), levelsKey(levels.slice(1)));
  assert.equal(overlayText(m, levels.slice(3)), 'Deine Trades im Zeitraum: 2 Käufe, 1 Verkauf. Aktive Orders: Stop-Loss 8,00 Euro.');
  assert.equal(overlayText([], []), '');
});

test('Server: myTrades liefert nur Kauf/Verkauf des Werts (gespeichert + ausstehend), aufsteigend und gekürzt', async () => {
  assert.equal(accountKind('b:1'), 'battle'); assert.equal(accountKind('f:x'), 'fund'); assert.equal(accountKind('u1'), 'main');
  const many = Array.from({ length: MAX_TRADES + 5 }, (_, i) => ({ ts: i, side: 'buy', qty: 1, price: 1, account: 'u' }));
  const sh = shapeTrades(many);
  assert.equal(sh.length, MAX_TRADES); assert.equal(sh[0].ts, 5);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mt-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now() });
  const p = (await g.register({ name: 'Chartleserin', password: 'geheim123' })).player;
  const base = { owner: p.id, account: p.id, symbol: 'NRDW', fee: 1, realized: 0, kind: 'trade' };
  g.recordFill({ ...base, ts: 1000, side: 'buy', qty: 10, price: 20 });
  g.recordFill({ ...base, ts: 1100, side: 'fee', qty: 0, price: 0 });
  g.recordFill({ ...base, ts: 1200, side: 'buy', qty: 3, price: 21, symbol: 'VOLT' });
  g.flush(true);
  g.recordFill({ ...base, ts: 2000, side: 'sell', qty: 4, price: 22, account: 'b:xy' });
  const r = myTrades(g, p, 'NRDW');
  assert.deepEqual(r, [{ ts: 1000, side: 'buy', qty: 10, price: 20, acc: 'main' }, { ts: 2000, side: 'sell', qty: 4, price: 22, acc: 'battle' }]);
  assert.throws(() => myTrades(g, p, 'XXXX'), /Unbekannt/);
});

test('Client: Markierungen abschaltbar, sparsam (Schlüssel), Textalternative, Laden nach eigener Ausführung', () => {
  const tr = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(tr, /store\.get\('trdChartMarks', true\)/);
  assert.match(tr, /data-act="trdMarks"/);
  assert.match(tr, /if \(key !== ovl\.key\)/, 'nur bei Änderung neu berechnen');
  assert.match(tr, /const full = ovText && t \? `\$\{txt\}\. \$\{ovText\}` : txt;/);
  assert.match(tr, /on\('fill', \(m\) => \{ if \(m\.symbol === myTr\.sym\)/);
  const ch = readFileSync(new URL('../public/js/candlechart.js', import.meta.url), 'utf8');
  assert.match(ch, /marks \[\{i \(Index in bars\)/);
  const idx = readFileSync(new URL('./server/actions.js', import.meta.url), 'utf8');
  assert.match(idx, /READ_ONLY\.add\('myTrades'\)/);
});
