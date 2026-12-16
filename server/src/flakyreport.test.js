// Wöchentlicher Volllauf: Bericht über wacklige Tests (scripts/flakyreport.mjs) und Aufbau von weekly.yml.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tapFailures, smokeErrors, soakErrors, collect, report } from '../scripts/flakyreport.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = path.join(ROOT, 'server', 'scripts', 'flakyreport.mjs');

/** TAP-Ausgabe von node --test mit einem roten Blatt-Test unter einer Gruppe und einem grünen Test */
const tap = (fail, at = '/home/runner/work/WiBoSim/WiBoSim/server') => `TAP version 13
# Subtest: Gruppe
    # Subtest: rechnet richtig
    ${fail ? 'not ok' : 'ok'} 1 - rechnet richtig
      ---
      duration_ms: 1.2
      location: '${at}/src/rechnen.test.js:10:5'
      failureType: 'testCodeFailure'
      ...
    1..1
${fail ? 'not ok' : 'ok'} 1 - Gruppe
  ---
  duration_ms: 2
  location: '${at}/src/rechnen.test.js:8:1'
  ${fail ? "failureType: 'subtestsFailed'" : ''}
  ...
# Subtest: immer grün
ok 2 - immer grün
  ---
  location: '${at}/src/rechnen.test.js:20:1'
  ...
1..2
# tests 2
# pass ${fail ? 1 : 2}
# fail ${fail ? 1 : 0}
`;

test('TAP: nur rote Blatt-Tests, Ort unabhängig vom Rechner', () => {
  assert.deepEqual(tapFailures(tap(true)), ['src/rechnen.test.js:10 › rechnet richtig']);
  assert.deepEqual(tapFailures(tap(true, path.join(ROOT, 'server'))), ['src/rechnen.test.js:10 › rechnet richtig']);
  assert.deepEqual(tapFailures(tap(false)), []);
});

test('Smoketest- und Simulations-Ausgabe: Fehlermeldungen herausgelesen', () => {
  const smoke = '[smoke] desk: alles gut\n\n2 Fehler:\n  [phone/feier] ruhige Einblendung fehlt\n  [desk/grafik/marktkarte] ragt über den Bildschirm\n[smoke] FEHLGESCHLAGEN\n';
  assert.deepEqual(smokeErrors(smoke), ['[phone/feier] ruhige Einblendung fehlt', '[desk/grafik/marktkarte] ragt über den Bildschirm']);
  assert.deepEqual(smokeErrors('[smoke] alles in Ordnung\n'), []);
  assert.deepEqual(soakErrors('Tag 3 ok\n\nINVARIANTE VERLETZT (Seed 7): Bargeld negativ\n'), ['INVARIANTE VERLETZT (Seed 7): Bargeld negativ']);
});

test('Bericht: wackelig (manchmal rot) von immer rot getrennt, je Gruppe gezählt', () => {
  const runs = [
    { kind: 'test', label: 'Teil 1/4', rep: 1, code: 1, fails: ['src/a.test.js:3 › wackelt'] },
    { kind: 'test', label: 'Teil 1/4', rep: 2, code: 0, fails: [] },
    { kind: 'test', label: 'Teil 1/4', rep: 3, code: 0, fails: [] },
    { kind: 'test', label: 'Teil 2/4', rep: 1, code: 1, fails: ['src/b.test.js:9 › kaputt'] },
    { kind: 'test', label: 'Teil 2/4', rep: 2, code: 1, fails: ['src/b.test.js:9 › kaputt'] },
    { kind: 'test', label: 'Teil 2/4', rep: 3, code: 1, fails: ['src/b.test.js:9 › kaputt'] },
    // gleiche Meldung mit anderen Zahlen zählt zusammen
    { kind: 'smoke', label: 'Smoketest', rep: 1, code: 1, fails: ['[desk/x] Titelseite läuft seitlich über (412 > 400 px)'] },
    { kind: 'smoke', label: 'Smoketest', rep: 2, code: 1, fails: ['[desk/x] Titelseite läuft seitlich über (415 > 400 px)'] },
    { kind: 'smoke', label: 'Smoketest', rep: 3, code: 0, fails: [] },
    { kind: 'soak', label: 'Seed 7', rep: 1, code: 137, fails: [] },
  ];
  const r = report(runs);
  assert.equal(r.red, 7);
  assert.equal(r.flaky, 2);    // wackelt (1 von 3), Titelseite (2 von 3)
  assert.equal(r.broken, 2);   // kaputt (3 von 3), Seed 7 ohne Einzelfehler (1 von 1)
  assert.match(r.md, /\| Testsuite \| 6 \| 2 \| 4 \|/);
  assert.match(r.md, /\| wackelig \| Testsuite \| Teil 1\/4 \| 1 von 3 \| src\/a\.test\.js:3 › wackelt \|/);
  assert.match(r.md, /\| immer rot \| Testsuite \| Teil 2\/4 \| 3 von 3 \| src\/b\.test\.js:9 › kaputt \|/);
  assert.match(r.md, /\| wackelig \| Smoketest \| Smoketest \| 2 von 3 \| \[desk\/x\] Titelseite/);
  assert.match(r.md, /Prüf-Simulation \| Seed 7 \| 1 von 1 \| Lauf rot ohne erkennbaren Einzelfehler .*Exit-Code 137/);
  // wacklige zuerst
  assert.ok(r.md.indexOf('| wackelig |') < r.md.indexOf('| immer rot |'));
  const green = report(runs.filter((x) => x.code === 0));
  assert.equal(green.red, 0);
  assert.match(green.md, /Alle Wiederholungen grün/);
  assert.match(report([]).md, /Keine Ergebnisse/);
});

test('Skript: liest den Ordner der heruntergeladenen Ergebnisse, --fail nur bei roten Läufen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-flakyreport-'));
  try {
    const put = (name, meta, log) => { fs.mkdirSync(path.join(dir, name)); fs.writeFileSync(path.join(dir, name, 'meta.json'), JSON.stringify(meta)); fs.writeFileSync(path.join(dir, name, 'out.log'), log); };
    put('lauf-test-1-1', { kind: 'test', label: 'Teil 1/4', rep: 1, code: 1 }, tap(true));
    put('lauf-test-1-2', { kind: 'test', label: 'Teil 1/4', rep: 2, code: 0 }, tap(false));
    fs.mkdirSync(path.join(dir, 'ohne-meta'));
    const runs = collect(dir);
    assert.equal(runs.length, 2);
    assert.deepEqual(runs[0].fails, ['src/rechnen.test.js:10 › rechnet richtig']);
    const r = spawnSync(process.execPath, [SCRIPT, dir, '--fail'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stdout, /\| wackelig \| Testsuite \| Teil 1\/4 \| 1 von 2 \| src\/rechnen\.test\.js:10 › rechnet richtig \|/);
    fs.rmSync(path.join(dir, 'lauf-test-1-1'), { recursive: true });
    assert.equal(spawnSync(process.execPath, [SCRIPT, dir, '--fail'], { encoding: 'utf8' }).status, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('weekly.yml: geplant und von Hand, 4 Teile × 3 Wiederholungen, Smoke und Soak, Bericht, kein Image', () => {
  const y = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'weekly.yml'), 'utf8');
  assert.match(y, /^on:\n {2}schedule:\n {4}- cron: '[\d ]+\* \* 0'/m, 'sonntags');
  assert.match(y, /^ {2}workflow_dispatch:/m);
  assert.doesNotMatch(y, /^ {2}(push|pull_request):/m, 'läuft nicht bei jedem Push');
  assert.match(y, /shard: \[1, 2, 3, 4\]/);
  assert.match(y, /rep: \[1, 2, 3\]/);
  assert.match(y, /--test-reporter=tap --test-shard=\$\{\{ matrix\.shard \}\}\/4 "src\/\*\*\/\*\.test\.js"/);
  assert.match(y, /node scripts\/smoke\.mjs/);
  assert.match(y, /node scripts\/soak\.mjs --days 20 --seed \$\{\{ matrix\.seed \}\}/);
  assert.match(y, /seed: \[7, \d+\]/);
  assert.match(y, /needs: \[test, smoke, soak\]\n {4}if: always\(\)/);
  assert.match(y, /scripts\/flakyreport\.mjs \.\.\/ergebnisse --fail \| tee -a "\$GITHUB_STEP_SUMMARY"/);
  assert.doesNotMatch(y, /docker\/|packages: write|ghcr\.io|build-push/, 'kein Image, kein Deploy');
  for (const [, ref, rest] of y.matchAll(/uses:\s*(\S+)(.*)$/gm)) {
    assert.match(ref, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, `${ref} ist nicht auf einen Commit festgelegt`);
    assert.match(rest, /# v\d+\.\d+\.\d+/);
  }
});
