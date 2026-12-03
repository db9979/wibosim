// Balancing-Simulation ohne Netzwerk: läuft N Turbo-Handelstage im Zeitraffer und zeigt Index,
// Leitzins und das Verhältnis Kurs/Fundamentalwert je Aktie.  Aufruf: npm run sim -- 40
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.TIME_MODE = 'turbo';
process.env.NODE_ENV = 'test';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sim-'));
const { settings } = await import('../src/settings.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;
const { Store } = await import('../src/store.js');
const { Game } = await import('../src/game.js');

let t = Date.now();
const g = new Game({ store: new Store(process.env.DATA_DIR), now: () => t });
const days = Number(process.argv[2] ?? 20);
let lastDay = g.day;
const t0 = performance.now();
for (let i = 0; i < days * 60; i++) {
  t += 1000;
  g.tick();
  if (g.day !== lastDay) {
    lastDay = g.day;
    const r = [...g.stocks.values()].map((s) => `${s.symbol} ${(s.last / s.fv).toFixed(2)}`).join('  ');
    console.log(`Tag ${String(g.day).padStart(3)}  WIBO-10 ${g.index().value.toFixed(0).padStart(6)}  Zins ${g.macro.rate.toFixed(2)}  ${r}`);
  }
}
console.log(`\n${((performance.now() - t0) / (days * 60)).toFixed(2)} ms pro Takt`);
fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
