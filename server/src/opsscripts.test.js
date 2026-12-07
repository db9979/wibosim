// Team Betrieb 2: scripts/auto-update.sh und scripts/rollback.sh mit Attrappen (docker, curl, git, sleep im PATH).
// Geprüft wird die Ablauflogik: Warten auf das Update-Fenster, Sicherung vor dem Update, Gesundheitsprüfung,
// Zurücksetzen (automatisch und auf Wunsch der Spielleitung), Rückfall ohne erreichbares Spiel, Sperre gegen Doppelstart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../test/tmpclean.js';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const LATEST = 'sha256:neu1111', CUR = 'sha256:alt0000';

const FAKE_DOCKER = `#!/usr/bin/env bash
F="$FAKE"
echo "docker $* |TAG=\${WIBOSIM_TAG:-}" >> "$F/calls"
last="\${@: -1}"
build_of() { case "$1" in ${LATEST}) echo bbbbbbb1111111;; ${CUR}) echo aaaaaaa0000000;; *) echo ccccccc2222222;; esac; }
case "$1" in
  compose)
    case "$2" in
      pull) exit "$(cat "$F/pull_rc" 2>/dev/null || echo 0)" ;;
      up) if [ "\${WIBOSIM_TAG:-}" = vorher ]; then cat "$F/vorher_id" > "$F/running"; else cat "$F/latest_id" > "$F/running"; fi; exit 0 ;;
      stop) exit 0 ;;
      run) echo restore >> "$F/restored"; exit 0 ;;
      exec) exit 0 ;;
    esac ;;
  image)
    case "$2" in
      inspect)
        case "$last" in *:latest) id=$(cat "$F/latest_id");; *:vorher) id=$(cat "$F/vorher_id" 2>/dev/null || true);; *) id="";; esac
        [ -n "$id" ] || exit 1
        case "$*" in *Config.Env*) echo "WIBOSIM_VERSION=$(build_of "$id")";; *'{{.Id}}'*) echo "$id";; esac
        exit 0 ;;
      prune|ls) exit 0 ;;
    esac ;;
  inspect)
    run=$(cat "$F/running" 2>/dev/null || true)
    [ -n "$run" ] || exit 1
    case "$*" in *'{{.Image}}'*) echo "$run";; *State.Running*) echo true;; *Config.Env*) echo "WIBOSIM_VERSION=$(build_of "$run")";; esac
    exit 0 ;;
  tag) echo "$2" > "$F/vorher_id"; exit 0 ;;
  run) cat "$F/info" 2>/dev/null || echo '{}'; exit 0 ;;
  exec)
    [ -f "$F/exec_fail" ] && exit 1
    case "$*" in
      *wget*)
        name=$(basename "$last")
        body=""; prev=""
        for a in "$@"; do [ "$prev" = "--post-data" ] && body=$a; prev=$a; done
        echo "ops $name $body" >> "$F/ops"
        [ -f "$F/resp_$name" ] || exit 1
        cat "$F/resp_$name"; exit 0 ;;
      *node*) exit "$(cat "$F/node_rc" 2>/dev/null || echo 1)" ;;
    esac ;;
esac
exit 0
`;
const FAKE_CURL = `#!/usr/bin/env bash
F="$FAKE"
last="\${@: -1}"
case "$last" in
  */healthz) run=$(cat "$F/running" 2>/dev/null || true); grep -qx "$run" "$F/healthy" 2>/dev/null && { echo ok; exit 0; }; exit 22 ;;
  */api/health) echo '{"ok":true,"busy":null}'; exit 0 ;;
esac
exit 1
`;

function setup({ resp = {}, healthy = [LATEST, CUR], info = '{"version":"0.63.0","urgent":[]}', vorher = null, extra = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-upd-'));
  const fake = path.join(dir, 'fake'), bin = path.join(fake, 'bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(dir, 'proj', 'scripts'), { recursive: true });
  for (const f of ['auto-update.sh', 'rollback.sh', 'lib-update.sh']) fs.copyFileSync(path.join(ROOT, 'scripts', f), path.join(dir, 'proj', 'scripts', f));
  const w = (f, s, mode) => fs.writeFileSync(path.join(fake, f), s, mode ? { mode } : undefined);
  fs.writeFileSync(path.join(bin, 'docker'), FAKE_DOCKER, { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'curl'), FAKE_CURL, { mode: 0o755 });
  for (const c of ['git', 'sleep']) fs.writeFileSync(path.join(bin, c), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  w('latest_id', LATEST); w('running', CUR); w('healthy', `${healthy.join('\n')}\n`); w('info', info);
  if (vorher) w('vorher_id', vorher);
  for (const [k, v] of Object.entries(resp)) w(`resp_${k}`, v);
  for (const [k, v] of Object.entries(extra)) w(k, v);
  return { dir, fake, proj: path.join(dir, 'proj') };
}
function run(t, script = 'auto-update.sh', args = []) {
  const r = spawnSync('bash', [path.join(t.proj, 'scripts', script), ...args], {
    env: { ...process.env, PATH: `${path.join(t.fake, 'bin')}:${process.env.PATH}`, FAKE: t.fake }, encoding: 'utf8', timeout: 20_000,
  });
  const read = (f) => { try { return fs.readFileSync(path.join(t.fake, f), 'utf8'); } catch { return ''; } };
  const proj = (f) => { try { return fs.readFileSync(path.join(t.proj, f), 'utf8'); } catch { return ''; } };
  return { ...r, calls: read('calls'), ops: read('ops'), running: read('running').trim(), restored: read('restored'), log: proj('autoupdate.log'), proj };
}
const ok = (o) => JSON.stringify({ ok: true, rollback: '', healthSec: 30, keep: 5, reason: 'fenster', ...o });
const BK = JSON.stringify({ backup: 'wibosim-vor-update-2026-12-05-02-00-auf-0.63.0.db' });

test('Update-Fenster: neue Version wartet, kein Neustart, einmal protokolliert', () => {
  const t = setup({ resp: { 'update-ok': ok({ ok: false, reason: 'wartet auf das Update-Fenster (ab 03:00 Uhr)' }) } });
  const r = run(t);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(r.calls, /compose up/);
  assert.match(r.log, /Neue Version 0\.63\.0 wartet: wartet auf das Update-Fenster \(ab 03:00 Uhr\)/);
  // Abfrage enthält Build, Image und Kurzinfo aus dem neuen Image
  assert.match(r.ops, /update-ok \{"pending":\{"build":"bbbbbbb1111111","image":"sha256:neu1111","version":"0.63.0","urgent":\[\]\}\}/);
  const r2 = run(t);
  assert.equal(r2.log.split('\n').filter((l) => l.includes('wartet')).length, 1, 'nicht bei jedem Lauf erneut protokollieren');
  assert.equal((r2.calls.match(/docker run /g) ?? []).length, 1, 'Kurzinfo je Image nur einmal aus dem Image lesen');
});

test('Freigabe: Sicherung, Neustart, gesund, Rückmeldung „installed“', () => {
  const t = setup({ resp: { 'update-ok': ok(), prepare: BK, report: '{"ok":true}' } });
  const r = run(t);
  assert.equal(r.status, 0, r.stderr + r.log);
  assert.equal(r.running, LATEST);
  const order = r.ops.split('\n').filter(Boolean).map((l) => l.split(' ')[1]);
  assert.deepEqual(order, ['update-ok', 'prepare', 'report']);
  assert.match(r.ops, /report \{"event":"installed"/);
  assert.match(r.calls, /docker tag sha256:alt0000 ghcr.io\/db9979\/wibosim:vorher/);
  assert.equal(r.proj('.autoupdate-backup').trim(), 'wibosim-vor-update-2026-12-05-02-00-auf-0.63.0.db');
  assert.equal(r.proj('.last-version').trim(), 'sha-aaaaaaa');
  assert.match(r.log, /Update erfolgreich/);
  // die Sicherung kommt VOR dem Neustart
  assert.ok(r.calls.indexOf('/api/ops/prepare') < r.calls.indexOf('compose up'));
});

test('Nicht gesund: zurück auf die vorige Version, Meldung „rollback“, kaputte Version übersprungen', () => {
  const t = setup({ resp: { 'update-ok': ok(), prepare: BK, report: '{"ok":true}' }, healthy: [CUR] });
  const r = run(t);
  assert.equal(r.status, 1);
  assert.equal(r.running, CUR);
  assert.match(r.calls, /compose up -d --no-build wibosim \|TAG=vorher/);
  assert.match(r.ops, /report \{"event":"rollback"/);
  assert.equal(r.proj('.autoupdate-skip').trim(), LATEST);
  assert.equal(r.restored, '', 'Spielstand nur zurückspielen, wenn auch die vorige Version nicht gesund wird');
  // nächster Lauf: übersprungene Version gilt nicht als wartend
  const r2 = run(t);
  assert.equal(r2.status, 0);
  assert.match(r2.ops.split('\n').filter(Boolean).at(-1), /update-ok \{"pending":null\}/);
});

test('Beide nicht gesund: Sicherung von vor dem Update zurückspielen', () => {
  const t = setup({ resp: { 'update-ok': ok(), prepare: BK, report: '{"ok":true}' }, healthy: ['niemand'] });
  const r = run(t);
  assert.equal(r.status, 1);
  assert.equal(r.restored.trim(), 'restore');
  assert.match(r.calls, /compose run --rm --no-deps --entrypoint sh wibosim -c .*wibosim-vor-update-2026-12-05-02-00-auf-0\.63\.0\.db/);
  assert.match(r.log, /bitte von Hand prüfen/);
});

test('Sicherung schlägt fehl: kein Update, Meldung nur einmal', () => {
  const t = setup({ resp: { 'update-ok': ok(), prepare: '{}', report: '{"ok":true}' }, extra: { node_rc: '1' } });
  const r = run(t);
  assert.equal(r.status, 1);
  assert.doesNotMatch(r.calls, /compose up/);
  assert.match(r.ops, /report \{"event":"failed"/);
  run(t);
  assert.equal((fs.readFileSync(path.join(t.fake, 'ops'), 'utf8').match(/"failed"/g) ?? []).length, 1);
});

test('Rückfall: Spiel nicht erreichbar bzw. alt → sofort einspielen, Sicherung per VACUUM INTO im Container', () => {
  const t = setup({ extra: { node_rc: '0' } });   // keine resp_*-Dateien: /api/ops/* gibt es nicht (alte Version)
  const r = run(t);
  assert.equal(r.status, 0, r.log);
  assert.equal(r.running, LATEST);
  assert.match(r.calls, /docker exec wibosim node -e .*VACUUM INTO/);
  assert.match(r.proj('.autoupdate-backup'), /^wibosim-vor-update-\d{4}-\d\d-\d\d-\d\d-\d\d\.db/);
});

test('Zurücksetzen auf Wunsch der Spielleitung (nur Programm bzw. mit Spielstand)', () => {
  // Ausgangslage: die neueste Version läuft schon (vorher = die alte)
  const t = setup({ resp: { 'update-ok': ok({ ok: false, rollback: 'code' }), report: '{"ok":true}' }, extra: { running: LATEST }, vorher: CUR });
  const r = run(t);
  assert.equal(r.status, 0, r.log);
  assert.equal(r.running, CUR);
  assert.match(r.calls, /compose up -d --no-build wibosim \|TAG=vorher/);
  assert.equal(r.proj('.autoupdate-skip').trim(), LATEST, 'die zurückgenommene Version nicht gleich wieder einspielen');
  assert.match(r.ops, /report \{"event":"info","text":"Auf Wunsch zurückgesetzt/);

  const t2 = setup({ resp: { 'update-ok': ok({ ok: false, rollback: 'data' }), report: '{"ok":true}' }, extra: { running: LATEST }, vorher: CUR });
  fs.writeFileSync(path.join(t2.proj, '.autoupdate-backup'), 'wibosim-vor-update-x.db\n');
  const r2 = run(t2);
  assert.equal(r2.status, 0, r2.log);
  assert.equal(r2.restored.trim(), 'restore');
  assert.match(r2.calls, /compose run .*wibosim-vor-update-x\.db.* \|TAG=vorher/);
});

test('Sperre: zweiter Lauf beendet sich sofort, solange der erste läuft', async () => {
  const t = setup({ resp: { 'update-ok': ok({ ok: false }) } });
  const lock = path.join(t.proj, '.autoupdate.lock');
  const holder = spawn('flock', [lock, 'sleep', '10'], { stdio: 'ignore' });
  // warten, bis der Halter die Sperre wirklich hat (feste 300 ms sind unter Last nicht sicher)
  for (let i = 0; i < 200 && spawnSync('flock', ['-n', lock, 'true']).status === 0; i++) await new Promise((r) => setTimeout(r, 25));
  const r = run(t);
  holder.kill();
  assert.equal(r.status, 0);
  assert.equal(r.calls, '', 'kein docker-Aufruf, solange gesperrt');
});

test('Feste Version in .env: kein Update; rollback.sh fragt nach und bricht ohne Terminal ab', () => {
  const t = setup({ resp: { 'update-ok': ok() } });
  fs.writeFileSync(path.join(t.proj, '.env'), 'WIBOSIM_TAG=sha-abc1234\n');
  const r = run(t);
  assert.equal(r.status, 0);
  assert.equal(r.calls, '');
  const t2 = setup({ vorher: CUR });
  const r2 = run(t2, 'rollback.sh', ['--vorher']);
  assert.equal(r2.status, 1);
  assert.match(r2.stderr, /Rückfrage nicht möglich/);
  assert.doesNotMatch(r2.calls, /compose up/);
  fs.writeFileSync(path.join(t2.fake, 'running'), LATEST);
  const r3 = run(t2, 'rollback.sh', ['--vorher', '-y']);
  assert.equal(r3.status, 0, r3.stdout + r3.stderr);
  assert.equal(r3.running, CUR);
});
