// Worker für „Börse neu aufsetzen“ (prehistory.js): rechnet das Vorjahr auf einer eigenen Datenbank, ohne den
// laufenden Server zu blockieren. Date.now und Math.random werden nur in diesem Worker ersetzt.
import { parentPort, workerData } from 'node:worker_threads';
import { runSimulation } from './prehistory.js';

let last = 0;
try {
  const result = await runSimulation({
    ...workerData,
    onProgress: (progress) => {
      const t = performance.now();
      if (t - last < 250 && progress.done < progress.total) return;
      last = t;
      parentPort.postMessage({ type: 'progress', progress });
    },
  });
  parentPort.postMessage({ type: 'done', result });
} catch (e) {
  parentPort.postMessage({ type: 'error', message: e?.message ?? String(e) });
}
