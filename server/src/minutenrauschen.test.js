// Minutenrauschen der Aktien (docs/BALANCING.md, Abschnitt 62): Kursimpuls der Bots 0,1 statt 0,35; ein gespeicherter alter
// Standard weicht dem neuen, eigene Werte bleiben
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SETTINGS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'settings.js');

/** settings.js in einem eigenen Prozess (Betrieb, nicht Test) mit gespeicherter Datei laden */
function loadWith(saved) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mr-'));
  try {
    if (saved) fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(saved));
    const out = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--input-type=module', '-e',
      `const { settings } = await import(${JSON.stringify(new URL(`file://${SETTINGS}`).href)}); console.log(JSON.stringify({ b: settings.game.botImpactScale, h: settings.game.mmInvHalfLifeDays }));`],
    { env: { ...process.env, NODE_ENV: 'production', DATA_DIR: dir, TIME_MODE: 'realtime' }, encoding: 'utf8' });
    return JSON.parse(out.trim().split('\n').at(-1));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

test('Betrieb: Kursimpuls der Bots 0,1, Abbau des Market-Maker-Bestands mit Halbwertszeit 0,5 Handelstagen', () => {
  assert.deepEqual(loadWith(null), { b: 0.1, h: 0.5 });
});

test('gespeicherter alter Standard 0,35 weicht dem neuen, ein eigener Wert bleibt', () => {
  assert.equal(loadWith({ game: { botImpactScale: 0.35 } }).b, 0.1);
  assert.equal(loadWith({ game: { botImpactScale: 0.2 } }).b, 0.2);
  assert.equal(loadWith({ game: { botImpactScale: 1 } }).b, 1);
});
