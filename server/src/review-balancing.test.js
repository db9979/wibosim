// Regressionstests zum Langfrist-Balancing (docs/BALANCING.md, Abschnitt 14)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-revbal-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { analystAnchor, ANALYST_REVISE_DAYS } = await import('./economy.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, agmEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rb-'))), now: () => clock.t });
  return { g, clock };
}

test('Börsengänge: über der Ziel-Anzahl seltener, darunter häufiger, Ziel 0 = fester Abstand', () => {
  const { g } = setup();
  const keep = { ...settings.game };
  try {
    settings.game.ipoEveryDays = 20;
    const n = g.ipo.listedCount();
    settings.game.ipoTargetStocks = 0;
    assert.equal(g.ipo.everyDays(), 20);
    settings.game.ipoTargetStocks = n;
    assert.equal(g.ipo.everyDays(), 20, 'genau am Ziel: Grundabstand');
    settings.game.ipoTargetStocks = n - 2;
    assert.equal(g.ipo.everyDays(), 180, 'zwei über dem Ziel: neunfacher Abstand');
    settings.game.ipoTargetStocks = n + 3;
    assert.equal(g.ipo.everyDays(), 5, 'drei unter dem Ziel: ein Viertel');
  } finally { Object.assign(settings.game, keep); }
});

test('Standardwerte: Börsengang-Takt passt zur Rückzugsrate, Zielzahl unter der Höchstzahl', () => {
  // gemessen ≈ 2 Rückzüge je Spieljahr (84 Handelstage): Gleichgewicht knapp über dem Ziel, nicht an der Höchstzahl
  assert.ok(settings.game.ipoEveryDays >= 12 && settings.game.ipoEveryDays <= 42);
  assert.ok(settings.game.ipoTargetStocks < settings.game.ipoMaxStocks);
});

test('Analysten: Kursziel nur teilweise aus dem inneren Wert und gestaffelt revidiert', () => {
  assert.ok(ANALYST_REVISE_DAYS > 1);
  const s = { fv: 100, last: 81 };
  const a = analystAnchor(s);
  assert.ok(a > 81 && a < 90, `Anker zwischen Kurs und Wert, näher am Kurs: ${a}`);
  assert.equal(analystAnchor({ fv: 50, last: 0 }), 50);
  // ein Handelstag: nicht mehr alle Ziele neu
  const { g } = setup();
  const stocks = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.delisted);
  const before = new Map(stocks.map((x) => [x.symbol, x.fund.analysts]));
  const rnd = Math.random;
  let k = 0;
  Math.random = () => ((k = (k * 9301 + 49297) % 233280) / 233280);
  try { g.econ.newDay(); } finally { Math.random = rnd; }
  const changed = stocks.filter((x) => x.fund.analysts !== before.get(x.symbol)).length;
  assert.ok(changed > 0 && changed < stocks.length * 0.6, `revidiert: ${changed} von ${stocks.length}`);
});
