// Varianz-Messung der Text-Werkstatt im Worker: misst die gewünschten Zwecke nacheinander mit denselben Bausteinen,
// Bewertungen und abgeschalteten Varianten wie im Spiel und meldet jedes Ergebnis einzeln (der Server blockiert nie).
import { parentPort, workerData } from 'node:worker_threads';
import { setWerk } from './index.js';
import { Werkstatt } from './werkstatt.js';
import { measurePurpose } from './messung.js';

const { ids = [], n = 200, layer = null } = workerData ?? {};
setWerk(new Werkstatt(layer ?? {}));
for (const id of ids) {
  let row = null;
  try { row = measurePurpose(id, n); } catch (e) { row = { id, n, fehler: String(e?.message ?? e).slice(0, 160) }; }
  if (row) parentPort.postMessage({ row });
}
parentPort.postMessage({ done: true });
