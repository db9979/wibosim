// Worker der Wiederherstellungsprobe (restoreprobe.js): öffnet die temporäre Kopie mit node:sqlite, prüft die
// Integrität, zählt die Kerntabellen und lädt den Spielstand probeweise – in einem eigenen Thread mit niedriger
// Priorität, damit der Spieltakt nicht auf die (synchronen) Datenbankaufrufe warten muss.
import os from 'node:os';
import { parentPort, workerData } from 'node:worker_threads';
import { inspectDb } from './restoreprobe.js';

// Unter Linux gilt die Priorität je Thread: nur dieser Worker wird zurückgestellt, nicht der Server
if (process.platform === 'linux') { try { os.setPriority(19); } catch { /* ohne Rechte: normale Priorität */ } }
try {
  parentPort.postMessage({ result: inspectDb(workerData.file) });
} catch (e) {
  parentPort.postMessage({ error: e?.message ?? String(e) });
}
