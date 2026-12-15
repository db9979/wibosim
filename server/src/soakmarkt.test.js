// Marktprüfung im normalen Nachrichtenmix: Der Dauerlauf (test/soak-run.js) schickt sonst jeden Abend eine Flut negativer
// Meldungen; dort ist die Indexrendite nur ein Hinweis. Hier kommen gute und schlechte Meldungen gleich oft – dann muss
// der Index im Rahmen bleiben (hart, auch Indexrendite) und darf nicht systematisch fallen. Der Lauf ist deterministisch
// (Zufall und Uhr gehören dem Lauf), ein fester Startwert liefert immer dasselbe Ergebnis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-soakm-'));
const { runSoak } = await import('../test/soak-run.js');

const run = (seed) => runSoak({ days: 10, seed, players: 6, news: 'mix', checkEvery: 'day', restartEvery: 4, crashEvery: 7, actionsPerTick: 4 });

test('Dauerlauf im normalen Nachrichtenmix: Marktprüfungen hart, Index fällt nicht systematisch, reproduzierbar', { timeout: 600_000 }, async () => {
  const lr = [];
  let last = null;
  for (const seed of [1, 2, 3, 4]) {
    last = await run(seed);
    assert.deepEqual(last.fails, [], last.fails.join('\n'));
    const bad = last.market.befunde.filter((b) => b.stufe === 'fail' || b.stufe === 'hinweis');
    assert.deepEqual(bad, [], JSON.stringify(bad));
    lr.push(Math.log(1 + last.market.werte.indexRendite));
  }
  // Erwartung über 10 Spieltage (Turbo, 32 Tage je Spieljahr) etwa +3 %; ein einzelner Lauf streut um rund 8 %, das Mittel
  // aus vier Läufen um rund 4 %. Gemessen (BALANCING.md 63.5): −0,4 / +24,6 / +5,7 / +3,4 %, Seeds 1–8 im Mittel +4,0 %.
  const mean = lr.reduce((a, b) => a + b, 0) / lr.length;
  assert.ok(mean > -0.05, `mittlere Indexrendite ${(100 * (Math.exp(mean) - 1)).toFixed(1)} % (${lr.map((r) => (100 * (Math.exp(r) - 1)).toFixed(1)).join(' / ')})`);
  // derselbe Startwert, dasselbe Ergebnis (direkt hintereinander: einige Zähler auf Modulebene überdauern einen Lauf)
  const again = await run(4);
  assert.equal(again.market.werte.indexRendite, last.market.werte.indexRendite);
  assert.deepEqual(again.market.werte, last.market.werte);
});
