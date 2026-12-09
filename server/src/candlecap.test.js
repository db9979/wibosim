// Minutenkerzen für den ganzen Handelstag (candlecap.js): Speicher und Datenbank halten Sitzung samt Abendhandel bzw.
// 24 Stunden Krypto; ein Neustart am Nachmittag behält den Vormittag; an den Browser geht eine begrenzte Auswahl.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cc-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { candleCap, clientCandles, CANDLE_MIN, CANDLE_MAX, CLIENT_CANDLES } = await import('./candlecap.js');
settings.news.enabled = false;
settings.game.candleMs = 60_000;   // Minutenkerzen wie im Echtbetrieb

const MIN = 60_000, H = 3_600_000;
const OPEN = Date.parse('2026-12-09T09:00:00+01:00');

test('Obergrenze folgt der Kerzenlänge: Minutenkerzen 1.800, Turbo begrenzt, nie unter 500', () => {
  assert.equal(candleCap(60_000), 1800);
  assert.ok(candleCap(60_000) >= 8.5 * 60 + 4.5 * 60 + 2 * 8 * 60, 'Sitzung, Abend und zwei Wochenendtage');
  assert.ok(candleCap(60_000) >= 24 * 60, '24 Stunden Krypto');
  assert.equal(candleCap(10_000), CANDLE_MAX, 'Turbo: nicht 10.800');
  assert.equal(candleCap(3_600_000), CANDLE_MIN);
  assert.equal(candleCap(undefined), 1800);
});

test('Neustart am Nachmittag: Vormittag und 24 Stunden WiboCoin bleiben erhalten', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cc-g-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now() });
  const stock = g.listed().find((s) => s.kind === 'stock');
  const coin = g.stocks.get('WIBC');
  // Vortag (Sitzung + Abend) und heute 9:00–15:00 in Minutenkerzen; WiboCoin 30 Stunden durchgehend
  const day = (from, to) => { const cs = []; for (let t = from; t <= to; t += MIN) cs.push({ t, o: 10, h: 10, l: 10, c: 10 + (t % 7), v: 1 }); return cs; };
  stock.candles = [...day(OPEN - 24 * H, OPEN - 24 * H + 13 * H), ...day(OPEN, OPEN + 6 * H)];
  coin.candles = day(OPEN + 6 * H - 30 * H, OPEN + 6 * H);
  g.market.openedAt = OPEN;
  g.flush(true);
  g.store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  const s2 = g2.stocks.get(stock.symbol);
  assert.ok(s2.candles.some((c) => c.t === OPEN), 'Eröffnung 9:00 noch da');
  assert.equal(s2.candles.filter((c) => c.t >= OPEN).length, 6 * 60 + 1, 'ganzer Vormittag und Mittag');
  const c2 = g2.stocks.get('WIBC').candles;
  assert.equal(c2.length, candleCap(60_000));
  assert.ok(c2.at(-1).t - c2[0].t >= 24 * H, 'WiboCoin: volle 24 Stunden');
  // laufendes Speichern hält die Datenbank bei der Obergrenze
  const n = g2.store.db.prepare('SELECT COUNT(*) AS n FROM candles WHERE symbol = ?').get('WIBC').n;
  assert.equal(n, candleCap(60_000));
  g2.store.close();
});

test('An den Browser: mindestens die letzten 500, die gezeigte Sitzung ganz, höchstens 1.500', () => {
  const mk = (n, from) => Array.from({ length: n }, (_, i) => ({ t: from + i * MIN, c: 1 }));
  const g = { cfg: { candleMs: MIN }, market: { openedAt: OPEN, lastCloseAt: OPEN + 8.5 * H } };
  assert.equal(clientCandles(g, { candles: mk(300, OPEN) }).length, 300, 'wenige: alle');
  // 3 Tage im Speicher, heute 9:00–21:00 → ab 9:00
  const cs = mk(1800, OPEN + 12 * H - 1799 * MIN);
  const out = clientCandles(g, { candles: cs });
  assert.equal(out[0].t, OPEN - MIN, 'ab Eröffnung (eine Kerze Spielraum)');
  assert.equal(out.at(-1), cs.at(-1));
  // im Handel: seit dem Schluss davor (außerbörslicher Bereich), aber höchstens CLIENT_CANDLES
  const gl = { cfg: { candleMs: MIN }, market: { openedAt: OPEN, lastCloseAt: OPEN - 15.5 * H } };
  assert.equal(clientCandles(gl, { candles: cs }).length, CLIENT_CANDLES);
  // Krypto: die letzten 24 Stunden
  const coin = clientCandles(g, { allDay: true, candles: cs });
  assert.equal(coin.length, CLIENT_CANDLES > 24 * 60 ? 24 * 60 + 1 : CLIENT_CANDLES);
});
