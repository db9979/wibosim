// Messläufe, die den Live-Betrieb nachstellen (scripts/abwaertsspirale.mjs), laufen mit NODE_ENV=test und setzen die
// Werte des Servers aus LIVE_DEFAULTS (scripts/cryptovol.mjs). Fehlte dort ein Wert, maß das Skript mit dem Testwert –
// so lief die Reproduktion der Abwärtsspirale bis 0.188 mit botImpactScale 1 statt 0,1 (docs/BALANCING.md, Abschnitt 63).
// Diese Prüfung lädt die Einstellungen einmal wie der Server (ohne NODE_ENV=test) und vergleicht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../test/tmpclean.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));

test('LIVE_DEFAULTS enthält alle Spielwerte, die unter NODE_ENV=test abweichen, mit dem Wert des Servers', async () => {
  const src = fs.readFileSync(path.join(DIR, 'settings.js'), 'utf8');
  const keys = [...src.matchAll(/^ {2}(\w+):\s*\[(?:num\('\w+', )?process\.env\.NODE_ENV === 'test' \?/gm)].map((m) => m[1]);
  assert.ok(keys.length >= 20, `Schlüssel gefunden: ${keys.length}`);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-livedef-'));
  const env = { PATH: process.env.PATH, HOME: process.env.HOME, DATA_DIR: dataDir, NODE_ENV: 'production', TIME_MODE: 'realtime' };
  const code = `const { settings } = await import(${JSON.stringify(new URL('./settings.js', import.meta.url).href)}); process.stdout.write(JSON.stringify(settings.game));`;
  const server = JSON.parse(execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e', code], { env, encoding: 'utf8' }));
  fs.rmSync(dataDir, { recursive: true, force: true });
  const { LIVE_DEFAULTS } = await import('../scripts/cryptovol.mjs');
  const game = keys.filter((k) => k in server);
  assert.ok(game.length >= 20);
  for (const k of game) assert.deepEqual(LIVE_DEFAULTS[k], server[k], `LIVE_DEFAULTS.${k} (Server ${server[k]})`);
});
