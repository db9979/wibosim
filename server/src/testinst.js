// Team Betrieb 2: Test-Instanz auf dem Pi (docker compose --profile test, Dienst „wibosim-test“).
// Wird als ERSTES in index.js geladen – noch bevor settings.js die Einstellungen liest und der Store die Datenbank öffnet.
// Nur mit WIBOSIM_TEST=1: Liegt im eigenen Datenverzeichnis noch keine Datenbank (oder die Datei „.neu-kopieren“),
// wird die neueste Sicherung der Live-Instanz als Spielstand kopiert, dazu settings.json. Die Live-Daten sind nur
// lesend eingebunden; kopiert wird immer eine fertige Sicherung (VACUUM INTO), nie die laufende Datenbank.
// Mails, Push-Benachrichtigungen, Taby, reMarkable, Sicherung außer Haus und Update-Hinweis sind in der Test-Instanz aus.
import fs from 'node:fs';
import path from 'node:path';

export const TEST = process.env.WIBOSIM_TEST === '1';

/**
 * Neueste Sicherung aus src (Ordner mit wibosim-*.db) als Spielstand nach dataDir kopieren.
 * @returns {{copied: string|null, reason: string}}
 */
export function seedTestData({ dataDir, liveDir, force = false, log = console.log }) {
  const db = path.join(dataDir, 'wibosim.db');
  const marker = path.join(dataDir, '.neu-kopieren');
  fs.mkdirSync(dataDir, { recursive: true });
  const again = force || fs.existsSync(marker);
  if (fs.existsSync(db) && !again) return { copied: null, reason: 'vorhanden' };
  const bdir = path.join(liveDir, 'backups');
  let list = [];
  try {
    list = fs.readdirSync(bdir).filter((f) => /^wibosim-[A-Za-z0-9_.-]+\.db$/.test(f))
      .map((f) => ({ f, t: fs.statSync(path.join(bdir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  } catch { /* kein Live-Ordner */ }
  if (!list.length) { log(`[testinstanz] keine Sicherung unter ${bdir} – starte mit ${fs.existsSync(db) ? 'vorhandenem' : 'leerem'} Spielstand`); return { copied: null, reason: 'keine Sicherung' }; }
  const src = path.join(bdir, list[0].f);
  const tmp = `${db}.kopie`;
  fs.copyFileSync(src, tmp);
  for (const ext of ['', '-wal', '-shm']) fs.rmSync(db + ext, { force: true });
  fs.renameSync(tmp, db);
  const set = path.join(liveDir, 'settings.json');
  if (fs.existsSync(set)) fs.copyFileSync(set, path.join(dataDir, 'settings.json'));
  fs.rmSync(marker, { force: true });
  log(`[testinstanz] Spielstand aus der Sicherung ${list[0].f} kopiert`);
  return { copied: list[0].f, reason: again ? 'neu kopiert' : 'erster Start' };
}

/** Einstellungen der kopierten Live-Instanz entschärfen (nur im Speicher; die Live-Daten bleiben unberührt) */
export function applyTestMode(settings) {
  if (!TEST) return;
  settings.upkeep.sysBackupDir = '';   // nie in den NAS-Ordner der Live-Instanz kopieren
  settings.upkeep.updImmediate = false;
  if (settings.game) settings.game.remarkable = false;   // keine doppelten Ausgaben auf die reMarkables der Spieler
}

if (TEST) {
  try {
    seedTestData({ dataDir: process.env.DATA_DIR ?? path.resolve('data'), liveDir: process.env.TEST_LIVE_DIR ?? '/live', force: process.env.TEST_RESEED === '1' });
  } catch (e) { console.error('[testinstanz] Kopieren fehlgeschlagen:', e.message); }
  console.log('[testinstanz] TESTINSTANZ: Mails, Push, Taby, reMarkable und Sicherung außer Haus sind abgeschaltet');
}
