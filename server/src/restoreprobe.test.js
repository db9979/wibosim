import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../test/tmpclean.js';
import os from 'node:os';
import path from 'node:path';
import { Store } from './store.js';
import { BackupSync, sha256File } from './backupsync.js';
import { RestoreProbe, inspectDb } from './restoreprobe.js';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `wibosim-${p}-`));
const DAY = 86_400_000;

/** Datenverzeichnis mit einem kleinen Spielstand (zwei Spieler, Spielzustand) und einer Sicherung */
function setup({ target = true, cfg: over = {}, useWorker = false } = {}) {
  const data = tmp('rp-data'), nas = target ? tmp('rp-nas') : '';
  const store = new Store(data);
  store.write({
    meta: { core: { day: 42, season: { n: 3 } }, stocks: { NVLT: { last: 10 }, BRKW: { last: 20 } } },
    players: [{ id: 'p:a', name: 'Anna' }, { id: 'p:r', name: 'Rivale', rival: true }],
    accounts: [{ id: 'b:1:p:a', owner: 'p:a', positions: {} }],
  });
  const cfg = { sysBackupDir: nas, sysBackupKeep: 5, sysBackupSameDisk: true, sysBackupMaxAgeH: 48, sysWarnFreeMb: 0, sysWarnFreePct: 0, sysWarnGrowthMb: 0, sysProbeEnabled: true, sysProbeEveryDays: 7, ...over };
  const bs = new BackupSync({ store, cfg: () => cfg, dataDir: data, log: () => {} });
  let now = Date.UTC(2026, 11, 5, 3);
  let quiet = true;
  const probe = new RestoreProbe({ store, backupSync: bs, cfg: () => cfg, dataDir: data, now: () => now, quiet: () => quiet, useWorker });
  bs.probe = probe;
  return { data, nas, store, cfg, bs, probe, setNow: (t) => { now = t; }, getNow: () => now, setQuiet: (q) => { quiet = q; } };
}

test('Wiederherstellungsprobe: lokale Sicherung im Worker – Prüfsumme, Integrität, Zählung, Spielstand, aufgeräumt', async () => {
  const { data, store, probe, bs } = setup({ target: false, useWorker: true });
  store.backup('2026-12-04');
  const live = path.join(data, 'wibosim.db');
  const before = await sha256File(live);
  const r = await probe.run({ by: 'Anna' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.source, 'lokal');
  assert.equal(r.file, 'wibosim-2026-12-04.db');
  assert.equal(r.integrity, 'ok');
  assert.equal(r.steps.checksum, true);
  assert.equal(r.counts.players, 2);
  assert.equal(r.counts.accounts, 1);
  assert.deepEqual(r.game, { day: 42, season: 3, humans: 1, rivals: 1, stocks: 2 });
  // temporärer Ordner weg, laufende Datenbank unverändert
  assert.deepEqual(fs.readdirSync(data).filter((f) => f.startsWith('.probe-')), []);
  assert.equal(await sha256File(live), before);
  assert.ok(store.auditLog().some((a) => a.action === 'restoreProbe' && a.actor === 'Anna'));
  // Ergebnis übersteht einen Neustart, erscheint in der Karte „Sicherung außer Haus“
  const again = new RestoreProbe({ store, backupSync: bs, cfg: () => ({ sysProbeEnabled: true, sysProbeEveryDays: 7 }), dataDir: data });
  assert.equal(again.state.lastOk.file, 'wibosim-2026-12-04.db');
  assert.equal(bs.view().probe.last.ok, true);
  store.close();
});

test('Wiederherstellungsprobe: nimmt die neueste Kopie außer Haus und prüft sie gegen ihre .sha256-Datei', async () => {
  const { nas, store, bs, probe } = setup();
  store.backup('2026-12-04');
  assert.equal((await bs.run()).ok, true);
  const r = await probe.run();
  assert.equal(r.ok, true, r.error);
  assert.equal(r.source, 'extern');
  const want = fs.readFileSync(path.join(nas, `${r.file}.sha256`), 'utf8').split(/\s+/)[0];
  assert.equal(r.sha256, want);
  store.close();
});

test('Wiederherstellungsprobe: beschädigte Kopie außer Haus fällt durch und erzeugt eine Warnung', async () => {
  const { nas, store, bs, probe } = setup();
  store.backup('2026-12-04');
  const c = await bs.run();
  const f = path.join(nas, c.file);
  const buf = fs.readFileSync(f);
  buf[buf.length - 100] ^= 0xff;   // ein Bit gekippt
  fs.writeFileSync(f, buf);
  const r = await probe.run();
  assert.equal(r.ok, false);
  assert.match(r.error, /Prüfsumme/);
  assert.ok(bs.warnings().some((w) => w.level === 'bad' && /Wiederherstellungsprobe fehlgeschlagen/.test(w.text)));
  store.close();
});

test('Wiederherstellungsprobe: Datei mit passender Prüfsumme, aber kaputter Datenbank → Integrität/Laden schlägt fehl', async () => {
  const { nas, store, bs, probe } = setup();
  store.backup('2026-12-04');
  const c = await bs.run();
  const f = path.join(nas, c.file);
  fs.writeFileSync(f, Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(8192, 7)]));
  fs.writeFileSync(`${f}.sha256`, `${await sha256File(f)}  ${c.file}\n`);
  const r = await probe.run();
  assert.equal(r.ok, false);
  assert.ok(r.error.length > 0);
  store.close();
});

test('inspectDb: fehlender Spielzustand und verwaiste Depots werden bemängelt', () => {
  const dir = tmp('rp-insp');
  const s = new Store(dir);
  s.write({ players: [{ id: 'p:a', name: 'Anna' }], accounts: [{ id: 'b:x', owner: 'p:weg' }] });
  s.close();
  const r = inspectDb(path.join(dir, 'wibosim.db'));
  assert.equal(r.integrity, 'ok');
  assert.ok(r.problems.some((p) => /core/.test(p)));
  assert.ok(r.problems.some((p) => /ohne Spieler/.test(p)));
});

test('Wiederherstellungsprobe: fällig nur wöchentlich, nur bei Ruhe, nach Fehlschlag am nächsten Tag erneut', async () => {
  const { store, probe, setNow, getNow, setQuiet, cfg } = setup({ target: false });
  assert.equal(probe.maybeRun(), null, 'ohne Sicherung keine Probe');
  store.backup('2026-12-04');
  setQuiet(false);
  assert.equal(probe.maybeRun(), null, 'Börse offen: warten');
  setQuiet(true);
  store.busy = 'upkeep';
  assert.equal(probe.maybeRun(), null, 'Datenpflege läuft: warten');
  store.busy = null;
  const r = await probe.maybeRun();
  assert.equal(r.ok, true);
  assert.equal(probe.due(), false);
  setNow(getNow() + 6 * DAY);
  assert.equal(probe.due(), false);
  setNow(getNow() + DAY);
  assert.equal(probe.due(), true);
  probe.state.last = { ts: getNow(), ok: false, error: 'x' };
  setNow(getNow() + DAY - 1000);
  assert.equal(probe.due(), false);
  setNow(getNow() + 2000);
  assert.equal(probe.due(), true);
  cfg.sysProbeEnabled = false;
  assert.equal(probe.due(), false);
  assert.deepEqual(probe.warnings(), []);
  store.close();
});

test('Wiederherstellungsprobe: zu alte letzte erfolgreiche Probe wird gewarnt', () => {
  const { store, probe, getNow } = setup({ target: false });
  probe.state.last = probe.state.lastOk = { ts: getNow() - 16 * DAY, ok: true };
  assert.ok(probe.warnings().some((w) => w.level === 'warn' && /älter als 15 Tage/.test(w.text)));
  store.close();
});
