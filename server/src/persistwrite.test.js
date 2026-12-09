// Schreiblast des Spielstands (Saison-Zeitraffer: Meta-Eintrag „stocks“ 1,9 MB, davon 1,6 MB Kerzen, bei jedem
// Speichern komplett neu → ~70 MB/min im Turbo). Jetzt: Kerzen je Wert in eigener Tabelle (nur Neues), Bilanzdaten
// im eigenen Eintrag (unverändert = nicht geschrieben), Meta-Speichern gedrosselt. Alte Datenbanken werden übernommen.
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
const { META_MIN_MS } = await import('./game/persist.js');
const { candleCap } = await import('./candlecap.js');
/** Kerzen je Wert im Speicher und in der Datenbank (Turbo: 10-Sekunden-Kerzen → 2.000) */
const CANDLE_KEEP = candleCap(settings.game.candleMs);
settings.news.enabled = false;

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-pw-g-'));
function newGame(dir = tmp()) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
/** Kerzen künstlich auffüllen (wie nach einer Stunde Turbo) */
function fillCandles(g, n = CANDLE_KEEP + 20) {
  for (const s of g.stocks.values()) {
    s.candles.length = 0;
    for (let i = 0; i < n; i++) s.candles.push({ t: 1_000_000 + i * 10_000, o: s.last, h: s.last * 1.01, l: s.last * 0.99, c: s.last, v: i + 1 });
  }
}
const rowLen = (st, key) => st.db.prepare('SELECT length(value) AS n FROM meta WHERE key = ?').get(key)?.n ?? 0;

test('Kerzen in eigener Tabelle, Bilanzdaten getrennt; Laden stellt alles wieder her', () => {
  const { g, dir } = newGame();
  fillCandles(g);
  const sym = [...g.stocks.values()].find((s) => s.kind === 'stock').symbol;
  const fund = JSON.stringify(g.stocks.get(sym).fund);
  g.flush(true);
  const st = g.store;
  const stocks = JSON.parse(st.db.prepare("SELECT value FROM meta WHERE key = 'stocks'").get().value);
  assert.equal(stocks[sym].candles, undefined, 'keine Kerzen im Meta-Eintrag');
  assert.equal(stocks[sym].fund, undefined, 'keine Bilanzdaten im Meta-Eintrag');
  assert.ok(rowLen(st, 'stockFund') > 0, 'Bilanzdaten im eigenen Eintrag');
  const n = st.db.prepare('SELECT COUNT(*) AS n FROM candles WHERE symbol = ?').get(sym).n;
  assert.equal(n, CANDLE_KEEP, 'die letzten CANDLE_KEEP Kerzen gespeichert');
  st.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  const s2 = g2.stocks.get(sym);
  assert.equal(s2.candles.length, CANDLE_KEEP);
  assert.equal(s2.candles.at(-1).v, CANDLE_KEEP + 20, 'jüngste Kerze');
  assert.equal(JSON.stringify(s2.fund), fund, 'Bilanzdaten unverändert');
  // Aufrufer von store.load() sehen weiter alles unter meta.stocks (Tests, Werkzeuge)
  const { meta } = g2.store.load();
  assert.equal(meta.stocks[sym].candles.length, CANDLE_KEEP);
  assert.ok(meta.stocks[sym].fund);
  assert.equal(meta.stockFund, undefined);
});

test('Laufendes Speichern schreibt nur neue bzw. geänderte Kerzen; ausgetauschte Liste (Split) komplett', () => {
  const { g } = newGame();
  fillCandles(g);
  g.flush(true);
  const st = g.store;
  let rows = 0;
  const orig = st.q.candleSet;
  st.q.candleSet = { run: (...a) => { rows++; return orig.run(...a); } };
  g.flush(true);
  assert.equal(rows, 0, 'unverändert: keine Kerze geschrieben');
  const s = [...g.stocks.values()].find((x) => x.kind === 'stock');
  s.candles.at(-1).c *= 1.01;
  s.candles.push({ t: s.candles.at(-1).t + 10_000, o: 1, h: 1, l: 1, c: 1, v: 1 });
  s.candles.shift();
  g.flush(true);
  assert.equal(rows, 2, 'geänderte letzte und neue Kerze');
  assert.equal(st.db.prepare('SELECT COUNT(*) AS n FROM candles WHERE symbol = ?').get(s.symbol).n, CANDLE_KEEP, 'Älteste gelöscht');
  rows = 0;
  s.candles = s.candles.map((c) => ({ ...c, o: c.o / 2, h: c.h / 2, l: c.l / 2, c: c.c / 2 }));   // wie splits.js
  g.flush(true);
  assert.equal(rows, CANDLE_KEEP, 'Split: alle Kerzen neu');
  const saved = st.load().meta.stocks[s.symbol].candles;
  assert.equal(saved.at(-1).c, s.candles.at(-1).c);
});

test('Meta-Speichern gedrosselt: geänderter Stand höchstens alle paar Sekunden, force sofort', () => {
  const { g } = newGame();
  g.flush(true);
  const writes = [];
  const w0 = g.store.write.bind(g.store);
  g.store.write = (w) => { writes.push(!!w.meta); return w0(w); };
  g.metaDirty = true;
  g.flush();
  assert.equal(writes.at(-1), false, 'direkt nach dem letzten Speichern: kein Meta');
  assert.equal(g.metaDirty, true, 'bleibt vorgemerkt');
  g.lastMetaAt -= META_MIN_MS;
  g.flush();
  assert.equal(writes.at(-1), true, 'nach der Mindestpause geschrieben');
  assert.equal(g.metaDirty, false);
  g.metaDirty = true;
  g.flush(true);
  assert.equal(writes.at(-1), true, 'force schreibt sofort');
});

test('Alte Datenbank (Kerzen und Bilanzdaten im Eintrag „stocks“): wird geladen und beim ersten Speichern umgestellt', () => {
  const { g, dir } = newGame();
  fillCandles(g, 120);
  const sym = [...g.stocks.values()].find((s) => s.kind === 'stock').symbol;
  // Stand wie vor der Umstellung: alles im Eintrag „stocks“, Tabelle candles leer, kein stockFund
  g.store.write({ meta: g.metaSnapshot() });
  g.store.db.exec("DELETE FROM candles; DELETE FROM meta WHERE key = 'stockFund'");
  g.store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  assert.equal(g2.stocks.get(sym).candles.length, 120, 'Kerzen aus dem alten Eintrag');
  assert.ok(g2.stocks.get(sym).fund?.quarters, 'Bilanzdaten aus dem alten Eintrag');
  g2.flush(true);
  const st = g2.store;
  assert.equal(st.db.prepare('SELECT COUNT(*) AS n FROM candles WHERE symbol = ?').get(sym).n, 120, 'in die Tabelle übernommen');
  assert.ok(!st.db.prepare("SELECT value FROM meta WHERE key = 'stocks'").get().value.includes('"candles"'), 'Eintrag „stocks“ ohne Kerzen');
  assert.ok(rowLen(st, 'stocks') < 0.5 * JSON.stringify(g2.metaSnapshot().stocks).length, 'Eintrag „stocks“ deutlich kleiner');
});

test('Neu aufgesetzte Welt (replaceMarket) bringt ihre Kerzen im Meta mit – alte Tabellenkerzen fallen weg', () => {
  const { g, dir } = newGame();
  fillCandles(g, 50);
  g.flush(true);
  const sym = [...g.stocks.values()].find((s) => s.kind === 'stock').symbol;
  const meta = g.metaSnapshot();
  meta.stocks[sym].candles = [{ t: 5, o: 1, h: 1, l: 1, c: 1, v: 1 }];
  g.store.replaceMarket({ meta, bars: [] });
  g.store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  assert.deepEqual(g2.stocks.get(sym).candles.map((c) => c.t), [5]);
});
