// Browser-Smoketest in der CI und Gesundheitsprüfung im Container (Team Wache): Struktur der Dateien prüfen.
// Der Smoketest selbst (scripts/smoke.mjs) braucht Chromium und läuft als eigener CI-Job, nicht in npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** Jobs der Workflow-Datei grob zerlegen (ohne YAML-Bibliothek): Name → Textblock */
function jobs(yml) {
  const body = yml.split(/^jobs:\s*$/m)[1] ?? '';
  const out = {};
  let cur = null;
  for (const line of body.split('\n')) {
    const m = /^ {2}([a-z][\w-]*):\s*$/.exec(line);
    if (m) { cur = m[1]; out[cur] = ''; continue; }
    if (cur) out[cur] += `${line}\n`;
  }
  return out;
}

test('CI: eigener Smoketest-Job neben „test“, Image erst nach beiden', () => {
  const j = jobs(read('.github/workflows/ci.yml'));
  assert.ok(j.test && j.smoke && j.image);
  assert.doesNotMatch(j.test, /playwright|smoke/i, 'der Unit-Test-Job bleibt unverändert schnell');
  assert.doesNotMatch(j.smoke, /^\s+needs:/m, 'läuft parallel');
  assert.match(j.smoke, /node scripts\/smoke\.mjs/);
  assert.match(j.smoke, /actions\/cache@v\d[\s\S]*ms-playwright/, 'Browser zwischengespeichert');
  assert.match(j.smoke, /playwright install --with-deps --only-shell chromium/);
  assert.match(j.smoke, /timeout-minutes: \d/);
  assert.match(j.image, /needs: \[test, smoke\]/);
});

test('Smoketest-Skript: gültiges JavaScript, startet eigenen Server, prüft pageerror und console.error', () => {
  const file = path.join(ROOT, 'server', 'scripts', 'smoke.mjs');
  const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const src = fs.readFileSync(file, 'utf8');
  assert.match(src, /TIME_MODE: 'turbo'/);
  assert.match(src, /page\.on\('pageerror'/);
  assert.match(src, /m\.type\(\) === 'error'/);
  assert.match(src, /iPhone 13/);
  assert.match(src, /oSubmit/);
  assert.match(src, /admin\.html/);
});

test('Container: Gesundheitsprüfung über /healthz in Image und docker-compose', () => {
  assert.match(read('Dockerfile'), /HEALTHCHECK[^\n]*\/healthz/);
  const dc = read('docker-compose.yml');
  assert.match(dc, /healthcheck:\s*\n\s+test: \["CMD", "wget", "-qO-", "http:\/\/127\.0\.0\.1:8086\/healthz"\]/);
  assert.match(read('docs/BETRIEB.md'), /\/healthz[\s\S]*crontab/);
});
