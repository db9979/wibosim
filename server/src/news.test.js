import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-news-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { SIM_TEMPLATES, simulatedNews } = await import('./news.js');
settings.news.enabled = false;

test('Simulierte Meldungen: Vorlagen sind je Branche und Thema ausgeglichen (keine Dauerdrift)', () => {
  // Vorzeichen: gleich viele gute wie schlechte Meldungen, je Branche auch
  const bySector = {};
  for (const [, s, sec] of SIM_TEMPLATES) bySector[sec ?? 'gesamt'] = (bySector[sec ?? 'gesamt'] ?? 0) + s;
  for (const [sec, sum] of Object.entries(bySector)) assert.equal(sum, 0, `Vorzeichen unausgeglichen: ${sec}`);

  // Wirkung: jede Vorlage einmal durch die echte Kurswirkung (Zufall fest auf die Mitte), Summe je Branche ≈ 0
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-news-g-'))), now: () => Date.now() });
  const stocks = [...g.stocks.values()];
  const sectors = [...new Set(stocks.filter((s) => s.kind === 'stock').map((s) => s.sector))];
  const keys = [...sectors, 'OEL', 'GOLD', 'USD'];
  const sum = Object.fromEntries(keys.map((k) => [k, 0])), abs = Object.fromEntries(keys.map((k) => [k, 0]));
  const rnd = Math.random;
  try {
    for (let i = 0; i < SIM_TEMPLATES.length; i++) {
      Math.random = () => 0.5;
      const n = simulatedNews(i);
      const f0 = new Map(stocks.map((s) => [s.symbol, s.fair]));
      const mood0 = { ...g.macro.sectorMood }, sent0 = g.macro.sentiment, sup0 = g.stocks.get('OEL').asset.supply;
      g.econ.newsImpact(n);
      const move = {};
      for (const sec of sectors) {
        const ss = stocks.filter((s) => s.kind === 'stock' && s.sector === sec);
        // Sofortsprung plus Branchenstimmung (treibt die Drift über den Tag)
        move[sec] = ss.reduce((a, s) => a + Math.log(s.fair / f0.get(s.symbol)), 0) / ss.length + (g.macro.sectorMood[sec] - mood0[sec]) * 0.02;
      }
      for (const sym of ['OEL', 'GOLD', 'USD']) move[sym] = Math.log(g.stocks.get(sym).fair / f0.get(sym));
      for (const k of keys) { sum[k] += move[k]; abs[k] += Math.abs(move[k]); }
      for (const s of stocks) s.fair = f0.get(s.symbol);
      Object.assign(g.macro.sectorMood, mood0); g.macro.sentiment = sent0; g.stocks.get('OEL').asset.supply = sup0;
    }
  } finally { Math.random = rnd; }
  for (const k of keys) {
    assert.ok(abs[k] > 0, `${k}: keine Vorlage bewegt den Wert`);
    assert.ok(Math.abs(sum[k]) <= 0.12 * abs[k], `${k}: Netto-Drift ${(sum[k] * 100).toFixed(2)} % bei ${(abs[k] * 100).toFixed(2)} % Gesamtbewegung`);
  }
  // jede Branche hat mindestens eine gute und eine schlechte eigene Meldung
  for (const sec of sectors) {
    const own = SIM_TEMPLATES.filter(([, , s]) => s === sec);
    assert.ok(own.some(([, v]) => v > 0) && own.some(([, v]) => v < 0), `Branche ${sec} einseitig`);
  }
});
