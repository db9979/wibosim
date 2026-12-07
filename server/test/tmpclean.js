// Temporäre Verzeichnisse der Tests aufräumen (nur Tests).
// Die Tests legen ihre Spielstände mit fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-…')) an und ließen sie liegen –
// nach einigen Hundert Läufen lagen Tausende /tmp/wibosim-* herum und die Platte lief voll. Wer dieses Modul importiert,
// bekommt alle Verzeichnisse, die dieser Prozess unter os.tmpdir() anlegt, beim Beenden des Prozesses wieder gelöscht.
// Nur im Hauptthread: ein Worker darf nicht beim eigenen Ende die Verzeichnisse des Tests löschen.
//   import '../test/tmpclean.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isMainThread } from 'node:worker_threads';

const KEY = Symbol.for('wibosim.tmpclean');
if (isMainThread && !globalThis[KEY]) {
  globalThis[KEY] = true;
  const root = path.resolve(os.tmpdir()) + path.sep;
  const made = new Set();
  const orig = fs.mkdtempSync;
  fs.mkdtempSync = function mkdtempSync(prefix, ...rest) {
    const dir = orig.call(this, prefix, ...rest);
    if (typeof dir === 'string' && path.resolve(dir).startsWith(root)) made.add(dir);
    return dir;
  };
  process.on('exit', () => {
    if (process.env.WIBOSIM_KEEP_TMP === '1') return;   // zum Nachsehen nach einem roten Test
    for (const d of made) { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 2 }); } catch { /* egal */ } }
  });
}
