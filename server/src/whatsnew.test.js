// Team Betrieb 2: „Was ist neu“ gebündelt (whatsnew.js) und Test-Instanz (testinst.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../test/tmpclean.js';
import os from 'node:os';
import path from 'node:path';
import { bundle, whatsNewFor } from './whatsnew.js';
import { seedTestData } from './testinst.js';
import { CHANGELOG } from './changelog.js';

const CL = [
  { version: '0.5.0', date: '2026-12-05', title: 'Fünf', items: [{ type: 'neu', text: 'Neues Ding' }, { type: 'fix', text: 'Fehler weg' }, { type: 'neu', text: 'Admin: Knopf für die Spielleitung' }] },
  { version: '0.4.1', date: '2026-12-04', title: 'Vier eins', items: [{ type: 'besser', text: 'Schneller' }] },
  { version: '0.4.0', date: '2026-12-03', title: 'Vier', items: [{ type: 'neu', text: 'Alt-Neu' }] },
];
const DAY = 86_400_000;

test('Bündel: seit der gesehenen Version, gruppiert, ohne Admin-Zeilen', () => {
  const b = bundle('0.4.0', '0.5.0', CL);
  assert.deepEqual(b.versions.map((v) => v.version), ['0.5.0', '0.4.1']);
  assert.deepEqual(b.groups.neu.map((i) => i.text), ['Neues Ding']);
  assert.deepEqual(b.groups.besser.map((i) => i.text), ['Schneller']);
  assert.deepEqual(b.groups.fix.map((i) => [i.text, i.version]), [['Fehler weg', '0.5.0']]);
  assert.equal(b.total, 3);
  // echter Changelog: keine Zeile beginnt mit „Admin“
  const all = bundle('0.0.0', CHANGELOG[0].version);
  assert.ok(all.total > 8);
  for (const g of Object.values(all.groups)) for (const i of g) assert.doesNotMatch(i.text, /^Admin/);
});

test('Spieler: einmal zeigen, danach nicht mehr; neue Spieler nie; ältere Konten über die Browser-Version', () => {
  const now = Date.parse('2026-12-05T12:00:00Z');
  const o = { now, current: '0.5.0', changelog: CL };
  // bekannter Spieler mit gesehener Version
  const p = { joined: now - 30 * DAY, whatsNewSeen: '0.4.0' };
  let r = whatsNewFor(p, null, o);
  assert.equal(r.show, true);
  assert.equal(r.total, 3);
  assert.equal(p.whatsNewSeen, '0.5.0');
  r = whatsNewFor(p, '0.1.0', o);
  assert.equal(r.show, false, 'nur einmal; der Browser-Wert zählt nicht, wenn der Server einen hat');
  // neuer Spieler (erste Anmeldung): nichts zeigen, aber merken
  const n = { joined: now - 60_000 };
  r = whatsNewFor(n, '0.4.0', o);
  assert.deepEqual([r.show, r.reason, n.whatsNewSeen], [false, 'neu', '0.5.0']);
  // älteres Konto, erstmals mit dieser Funktion: Version aus dem Browser
  const old = { joined: now - 90 * DAY };
  r = whatsNewFor(old, '0.4.1', o);
  assert.equal(r.show, true);
  assert.equal(r.total, 2);
  // älteres Konto ohne Browser-Wert (neues Gerät): nichts zeigen
  const old2 = { joined: now - 90 * DAY };
  assert.equal(whatsNewFor(old2, null, o).show, false);
  // nur Admin-Zeilen neu → nichts zeigen
  const adm = { joined: now - 30 * DAY, whatsNewSeen: '0.4.1' };
  assert.equal(whatsNewFor(adm, null, { ...o, changelog: [{ version: '0.5.0', items: [{ type: 'neu', text: 'Admin: nur intern' }] }, ...CL.slice(1)] }).show, false);
  // ungültige Werte aus dem Browser werden ignoriert
  assert.equal(whatsNewFor({ joined: now - 90 * DAY }, '<script>', o).show, false);
});

test('Test-Instanz: neueste Live-Sicherung als Spielstand kopieren, nur beim ersten Start oder auf Wunsch', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-testinst-'));
  const live = path.join(root, 'live'), data = path.join(root, 'data');
  fs.mkdirSync(path.join(live, 'backups'), { recursive: true });
  const put = (f, s, t) => { const p = path.join(live, 'backups', f); fs.writeFileSync(p, s); fs.utimesSync(p, t, t); };
  put('wibosim-2026-12-03.db', 'alt', 1000);
  put('wibosim-vor-update-2026-12-05-02-00.db', 'neu', 3000);
  put('notizen.txt', 'x', 5000);
  fs.writeFileSync(path.join(live, 'settings.json'), '{"game":{}}');
  fs.writeFileSync(path.join(live, 'wibosim.db'), 'LIVE – nie direkt kopieren');
  const log = () => {};
  let r = seedTestData({ dataDir: data, liveDir: live, log });
  assert.equal(r.copied, 'wibosim-vor-update-2026-12-05-02-00.db');
  assert.equal(fs.readFileSync(path.join(data, 'wibosim.db'), 'utf8'), 'neu');
  assert.ok(fs.existsSync(path.join(data, 'settings.json')));
  fs.writeFileSync(path.join(data, 'wibosim.db'), 'gespielt');
  fs.writeFileSync(path.join(data, 'wibosim.db-wal'), 'wal');
  r = seedTestData({ dataDir: data, liveDir: live, log });
  assert.equal(r.copied, null, 'vorhandener Test-Spielstand bleibt');
  fs.writeFileSync(path.join(data, '.neu-kopieren'), '');
  r = seedTestData({ dataDir: data, liveDir: live, log });
  assert.equal(r.reason, 'neu kopiert');
  assert.equal(fs.readFileSync(path.join(data, 'wibosim.db'), 'utf8'), 'neu');
  assert.ok(!fs.existsSync(path.join(data, 'wibosim.db-wal')), 'altes WAL entfernt');
  assert.ok(!fs.existsSync(path.join(data, '.neu-kopieren')));
  assert.equal(seedTestData({ dataDir: path.join(root, 'd2'), liveDir: path.join(root, 'fehlt'), log }).reason, 'keine Sicherung');
  fs.rmSync(root, { recursive: true, force: true });
});
