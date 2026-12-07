// Wackel-Suche: lässt die Testsuite (oder einzelne Dateien) N-mal laufen und
// listet fehlgeschlagene Tests mit Häufigkeit auf.
//
//   node scripts/flaky.mjs [-n 8] [-o logs/] [-j 4] [dateien…]
//
// Ohne Dateien läuft die ganze Suite (src/**/*.test.js). Jeder Lauf bekommt
// ein eigenes TMPDIR, das danach gelöscht wird (viele Tests räumen ihre
// Temp-Verzeichnisse nicht auf). Mit -o wird je Lauf ein TAP-Log abgelegt.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
let runs = 8;
let outDir = null;
let conc = null;
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '-n') runs = Number(args[++i]);
  else if (args[i] === '-o') outDir = path.resolve(args[++i]);
  else if (args[i] === '-j') conc = Number(args[++i]);
  else files.push(args[i]);
}
if (!files.length) files.push('src/**/*.test.js');
if (outDir) fs.mkdirSync(outDir, { recursive: true });

function runOnce(n) {
  return new Promise((resolve) => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-flaky-'));
    const nodeArgs = ['--disable-warning=ExperimentalWarning', '--test', '--test-reporter=tap'];
    if (conc) nodeArgs.push(`--test-concurrency=${conc}`);
    const child = spawn(process.execPath, [...nodeArgs, ...files], {
      cwd: root,
      env: { ...process.env, TMPDIR: tmp },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => {
      fs.rmSync(tmp, { recursive: true, force: true });
      if (outDir) fs.writeFileSync(path.join(outDir, `lauf-${n}.tap`), out);
      resolve({ code, out });
    });
  });
}

// Liefert fehlgeschlagene Blatt-Tests als "datei:zeile › name".
function failures(tap) {
  const lines = tap.split('\n');
  const res = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^(\s*)not ok \d+ - (.*)$/.exec(lines[i]);
    if (!m) continue;
    let loc = '';
    let isParent = false;
    for (let j = i + 1; j < lines.length && j < i + 40; j++) {
      if (/^\s*(not )?ok \d+ - /.test(lines[j])) break;
      const l = /location: '(.*)'/.exec(lines[j]);
      if (l && !loc) loc = path.relative(root, l[1].replace(/:\d+$/, ''));
      if (/failureType: 'subtestsFailed'/.test(lines[j])) isParent = true;
    }
    if (!isParent) res.push(`${loc} › ${m[2]}`);
  }
  return res;
}

const count = new Map();
let bad = 0;
for (let n = 1; n <= runs; n++) {
  const t0 = Date.now();
  const { code, out } = await runOnce(n);
  const f = failures(out);
  const sum = /# pass (\d+)[\s\S]*?# fail (\d+)/.exec(out);
  if (code !== 0) bad++;
  for (const k of new Set(f)) count.set(k, (count.get(k) || 0) + 1);
  console.log(`Lauf ${n}/${runs}: exit ${code}, pass ${sum?.[1] ?? '?'}, fail ${sum?.[2] ?? '?'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const k of f) console.log(`  ✗ ${k}`);
}
console.log(`\n${runs - bad}/${runs} Läufe grün.`);
if (count.size) {
  console.log('Fehlgeschlagene Tests (Häufigkeit):');
  for (const [k, v] of [...count].sort((a, b) => b[1] - a[1])) console.log(`  ${v}× ${k}`);
}
process.exitCode = bad ? 1 : 0;
