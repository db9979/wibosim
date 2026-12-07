// Alte Speicherstände: unbekannte Abschnitte und Schlüssel in settings.json (z. B. entfernte Einstellungen)
// werden beim Laden still übergangen; bekannte gültige Werte gelten weiter, ungültige fallen auf den Standard zurück.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../test/tmpclean.js';
import os from 'node:os';
import path from 'node:path';

test('settings.json mit unbekannten Schlüsseln lädt ohne Fehler', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibo-set-'));
  fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify({
    game: { gibtsNichtMehr: 42, startCash: 123456, tickMs: 'kaputt' },
    alterAbschnitt: { x: 1 },
    upkeep: { entfernt: true },
  }));
  process.env.DATA_DIR = dir;
  const { settings, SCHEMA, publicSettings } = await import('./settings.js');
  assert.equal(settings.game.startCash, 123456);
  assert.equal(typeof settings.game.tickMs, 'number', 'ungültiger Wert → Standard');
  assert.ok(!('gibtsNichtMehr' in settings.game));
  assert.ok(!('entfernt' in settings.upkeep));
  assert.ok(!('alterAbschnitt' in settings));
  for (const section of Object.keys(SCHEMA)) assert.deepEqual(Object.keys(settings[section]).sort(), Object.keys(SCHEMA[section]).sort());
  assert.ok(publicSettings());
  fs.rmSync(dir, { recursive: true, force: true });
});
