// Sicherungen mit gleichem Namen: nur die tägliche (Datum) wird ersetzt, alle anderen bekommen einen Zusatz.
// Vorher überschrieb „vor-wiederherstellen-<Minute>“ beim Rückgängigmachen in derselben Minute genau die Datei,
// die zurückgespielt werden sollte (gefunden bei der Rücksicherungsübung).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
const { Store } = await import('./store.js');

test('Sicherung: gleiche Bezeichnung überschreibt nicht, außer der täglichen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-bk-'));
  const s = new Store(dir);
  s.metaSet?.('probe', 1);
  const a = s.backup('vor-wiederherstellen-2026-12-05-12-30');
  const b = s.backup('vor-wiederherstellen-2026-12-05-12-30');
  assert.equal(a, 'wibosim-vor-wiederherstellen-2026-12-05-12-30.db');
  assert.equal(b, 'wibosim-vor-wiederherstellen-2026-12-05-12-30-2.db');
  assert.ok(s.backups().includes(a) && s.backups().includes(b));
  assert.equal(s.backup('2026-12-05'), 'wibosim-2026-12-05.db');
  assert.equal(s.backup('2026-12-05'), 'wibosim-2026-12-05.db', 'tägliche Sicherung ersetzt sich selbst');
  // Rückgängig-Fall: die zurückzuspielende Datei bleibt unverändert, während davor gesichert wird
  const before = fs.statSync(path.join(s.backupDir, a)).mtimeMs;
  const c = s.backup('vor-wiederherstellen-2026-12-05-12-30');
  assert.notEqual(c, a);
  assert.equal(fs.statSync(path.join(s.backupDir, a)).mtimeMs, before);
  s.restore(a);
});
