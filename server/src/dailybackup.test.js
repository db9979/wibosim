// Tägliche Sicherung (Saison-Zeitraffer: VACUUM INTO lief synchron im Tagesabschluss, bis 295 ms Stillstand des Takts,
// im Turbo nach jedem Handelstag neu). Jetzt: eigener Thread, höchstens stündlich neu, Fehler sauber gemeldet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
const { Store, DAILY_BACKUP_MIN_AGE_MS } = await import('./store.js');

const newStore = () => new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dbk-')));

test('läuft im eigenen Thread: Aufruf kehrt sofort zurück, Datei entsteht danach und ist lesbar', async () => {
  const s = newStore();
  s.metaPut('probe', { x: 1 });
  const p = s.dailyBackup('2026-12-05');
  assert.equal(s.busy, 'backup', 'Datenpflege wartet währenddessen');
  assert.ok(!fs.existsSync(path.join(s.backupDir, 'wibosim-2026-12-05.db')), 'nicht synchron im Takt');
  s.metaPut('probe', { x: 2 });   // Schreiben läuft während der Sicherung weiter
  const r = await p;
  assert.equal(r.error, undefined);
  assert.equal(s.busy, null);
  const f = path.join(s.backupDir, 'wibosim-2026-12-05.db');
  assert.ok(fs.existsSync(f));
  const db = new DatabaseSync(f, { readOnly: true });
  assert.ok(db.prepare("SELECT value FROM meta WHERE key = 'probe'").get());
  db.close();
  assert.equal(s.lastDaily.ok, true);
  assert.ok(!fs.readdirSync(s.backupDir).some((x) => x.endsWith('.tmp')));
});

test('heutige Sicherung schon vorhanden und jung: übersprungen; älter: erneuert', async () => {
  const s = newStore();
  await s.dailyBackup('2026-12-06');
  const f = path.join(s.backupDir, 'wibosim-2026-12-06.db');
  const t1 = fs.statSync(f).mtimeMs;
  const r = await s.dailyBackup('2026-12-06');
  assert.equal(r.skipped, true);
  assert.equal(fs.statSync(f).mtimeMs, t1);
  const r2 = await s.dailyBackup('2026-12-06', { now: Date.now() + DAILY_BACKUP_MIN_AGE_MS + 1 });
  assert.ok(!r2.skipped && !r2.error);
});

test('Fehler: kein Absturz, Meldung im Log und im Status, keine halbe Datei', async () => {
  const s = newStore();
  fs.rmSync(s.backupDir, { recursive: true, force: true });   // Ziel fehlt
  const err = console.error; const logged = [];
  console.error = (...a) => logged.push(a.join(' '));
  let r;
  try { r = await s.dailyBackup('2026-12-07'); } finally { console.error = err; }
  assert.ok(r.error, 'Fehler gemeldet');
  assert.equal(s.lastDaily.ok, false);
  assert.ok(logged.some((x) => x.includes('Tägliche Sicherung fehlgeschlagen')));
  assert.equal(s.busy, null);
});

test('abgeschaltete Sicherung (store.backup = () => null, Simulationen) gilt auch hier', async () => {
  const s = newStore();
  s.backup = () => null;
  const r = await s.dailyBackup('2026-12-08');
  assert.equal(r.skipped, true);
  assert.equal(s.backups().length, 0);
});

test('zwei Stores auf demselben Verzeichnis (Neustart während der Sicherung): keine gegenseitig gelöschte Zwischendatei', async () => {
  const s1 = newStore();
  const s2 = new Store(s1.dir);
  const err = console.error, logs = [];
  console.error = (m) => logs.push(String(m));
  let r1, r2;
  try { [r1, r2] = await Promise.all([s1.dailyBackup('2026-12-09'), s2.dailyBackup('2026-12-09')]); } finally { console.error = err; }
  assert.equal(r1.error, undefined, r1.error);
  assert.equal(r2.error, undefined, r2.error);
  assert.deepEqual(logs.filter((l) => l.includes('[backup]')), []);
  assert.ok(fs.existsSync(path.join(s1.backupDir, 'wibosim-2026-12-09.db')));
  assert.ok(!fs.readdirSync(s1.backupDir).some((x) => x.endsWith('.tmp')));
  s2.close(); s1.close();
});
