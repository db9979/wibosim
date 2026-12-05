// Team Betrieb 2: Kurzinfo über ein Image für scripts/auto-update.sh – läuft IM NEUEN Image, bevor es eingespielt wird:
//   docker run --rm --entrypoint node ghcr.io/db9979/wibosim:latest src/updinfo.js
// Ausgabe (eine Zeile JSON): {"version":"0.63.0","urgent":["0.63.0"]}
// urgent = Versionen, deren Changelog-Eintrag als dringend markiert ist (Feld `urgent: true`). Ob davon eine neuer ist
// als die laufende Version, entscheidet der laufende Server (updgate.js, isUrgent).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CHANGELOG } from './changelog.js';

export function updInfo(changelog = CHANGELOG, pkgFile = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json')) {
  let version = null;
  try { version = JSON.parse(fs.readFileSync(pkgFile, 'utf8')).version ?? null; } catch { /* egal */ }
  return { version, urgent: changelog.filter((e) => e?.urgent === true).map((e) => e.version).slice(0, 50) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.stdout.write(`${JSON.stringify(updInfo())}\n`);
