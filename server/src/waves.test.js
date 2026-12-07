// Keine periodischen Kurswellen aus Trendfolgern und Market Impact (docs/BALANCING.md, Abschnitt 8).
// Früher schwang WIBC nachts mit ~36 min Periode und ±5 %, tagsüber dünne Werte (WIBC, GOLD, BRAU …) mit ~25 min.
// Maß: Autokorrelation der Abweichung log(Kurs / fairer Wert) im Minutenraster. Eine Welle der Periode P zeigt bei
// P/2 einen tief negativen Wert (vorher −0,7 … −0,9), ohne Welle bleibt sie nahe null oder positiv.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'hybrid';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wav-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
settings.news.enabled = false;
const TZ = settings.game.timezone;
const realNow = Date.now;

function acf(x, lag) {
  const m = x.reduce((a, b) => a + b, 0) / x.length;
  let num = 0, den = 0;
  for (let i = 0; i < x.length; i++) { den += (x[i] - m) ** 2; if (i + lag < x.length) num += (x[i] - m) * (x[i + lag] - m); }
  return num / den;
}

/** Läuft von t0 an `hours` Stunden im Takt tickMs und liefert je Symbol den kleinsten ACF-Wert über 8–25 min Abstand */
function run(t0, hours, tickMs, syms, phase) {
  const clock = { t: t0 };
  Date.now = () => clock.t;      // Kerzen und Orderzeitstempel folgen der Spieluhr (sonst fehlen die Minutenkerzen der Trendfolger)
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-wav-'))), now: () => clock.t });
  const dev = Object.fromEntries(syms.map((s) => [s, []]));
  let nextMin = 0;
  for (const end = t0 + hours * 3_600_000; clock.t < end;) {
    clock.t += tickMs;
    g.tick();
    if (g.market.phase !== phase || clock.t < nextMin) continue;
    nextMin = clock.t + 60_000;
    for (const sym of syms) { const s = g.stocks.get(sym); dev[sym].push(Math.log(s.last / s.fair)); }
  }
  return Object.fromEntries(syms.map((sym) => {
    const x = dev[sym];
    assert.ok(x.length > hours * 40, `${sym}: zu wenige Minutenwerte (${x.length})`);
    let min = 1;
    for (let L = 8; L <= 25; L++) min = Math.min(min, acf(x, L));
    return [sym, min];
  }));
}

test('Keine Kurswellen: WIBC nachts (Börse zu, 10-s-Takt) und dünne Werte in der Handelszeit', (t) => {
  t.after(() => { Date.now = realNow; });
  const night = run(zonedTs(2026, 12, 2, 23, 0, TZ), 5, settings.game.tickClosedMs, ['WIBC'], 'closed');
  const day = run(zonedTs(2026, 12, 3, 8, 55, TZ), 3, settings.game.tickMs, ['WIBC', 'GOLD', 'BRAU'], 'continuous');
  const all = { ...Object.fromEntries(Object.entries(night).map(([k, v]) => [`${k} nachts`, v])), ...day };
  t.diagnostic(Object.entries(all).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · '));
  // einzelne 3-h-Reihen streuen (ohne Welle etwa −0,5 … +0,5), deshalb zusätzlich das Mittel; mit Welle alle unter −0,5
  const vals = Object.values(all), avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  assert.ok(avg > -0.45, `Autokorrelation bei halber Periode im Mittel ${avg.toFixed(2)} – die Kurse schwingen periodisch`);
  for (const [k, v] of Object.entries(all)) assert.ok(v > -0.65, `${k}: Autokorrelation ${v.toFixed(2)} bei halber Periode – der Kurs schwingt periodisch`);
});
