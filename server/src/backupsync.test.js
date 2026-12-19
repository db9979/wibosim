import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import '../test/tmpclean.js';
import os from 'node:os';
import path from 'node:path';
import { Store } from './store.js';
import { BackupSync, validTarget, growthPerDay, sha256File, diskSpace } from './backupsync.js';

const tmp = (p) => fs.mkdtempSync(path.join(os.tmpdir(), `wibosim-${p}-`));
const baseCfg = { sysBackupDir: '', sysBackupKeep: 14, sysBackupSameDisk: true, sysBackupMaxAgeH: 48, sysWarnFreeMb: 0, sysWarnFreePct: 0, sysWarnGrowthMb: 20 };

function setup(over = {}) {
  const data = tmp('bs-data'), target = tmp('bs-nas');
  const store = new Store(data);
  const cfg = { ...baseCfg, sysBackupDir: target, ...over };
  const bs = new BackupSync({ store, cfg: () => cfg, dataDir: data, log: () => {} });
  return { data, target, store, cfg, bs };
}

test('Sicherung außer Haus: Kopie mit Prüfsumme, Sidecar im sha256sum-Format, danach nicht mehr fällig', async () => {
  const { target, store, bs } = setup();
  const name = store.backup('2026-12-01');
  assert.equal(bs.due(), true);
  const r = await bs.run({ by: 'Anna' });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.file, name);
  const copy = path.join(target, name);
  assert.ok(fs.existsSync(copy));
  assert.equal(await sha256File(copy), await sha256File(store.backupPath(name)));
  assert.equal(fs.readFileSync(`${copy}.sha256`, 'utf8'), `${r.sha256}  ${name}\n`);
  assert.deepEqual(fs.readdirSync(target).filter((f) => f.endsWith('.part')), []);
  assert.equal(bs.due(), false);
  assert.equal(bs.maybeRun(), null);
  // Zustand übersteht einen Neustart (Meta-Eintrag)
  const again = new BackupSync({ store, cfg: () => ({ ...baseCfg, sysBackupDir: target }), dataDir: store.dir ?? path.dirname(store.file) });
  assert.equal(again.state.lastOk.file, name);
  assert.ok(store.auditLog().some((a) => a.action === 'backupSync' && a.actor === 'Anna'));
  store.close();
});

test('Sicherung außer Haus: Aufbewahrung löscht nur die ältesten eigenen Kopien', async () => {
  const { target, store, bs, cfg } = setup({ sysBackupKeep: 2 });
  fs.writeFileSync(path.join(target, 'notizen.txt'), 'bleibt');
  for (const [i, d] of ['2026-12-01', '2026-12-02', '2026-12-03'].entries()) {
    store.backup(d);
    const f = store.backupPath(`wibosim-${d}.db`);
    const t = new Date(Date.UTC(2026, 11, 1 + i)).getTime() / 1000;
    fs.utimesSync(f, t, t);
    const r = await bs.run();
    assert.equal(r.ok, true, r.error);
    fs.utimesSync(path.join(target, `wibosim-${d}.db`), t, t);
  }
  const left = fs.readdirSync(target).sort();
  assert.deepEqual(left, ['notizen.txt', 'wibosim-2026-12-02.db', 'wibosim-2026-12-02.db.sha256', 'wibosim-2026-12-03.db', 'wibosim-2026-12-03.db.sha256']);
  assert.equal(cfg.sysBackupKeep, 2);
  store.close();
});

test('Sicherung außer Haus: beschädigte Kopie wird bei der Prüfung erkannt', async () => {
  const { target, store, bs } = setup();
  const name = store.backup('2026-12-04');
  assert.equal((await bs.run()).ok, true);
  assert.deepEqual(await bs.verify(), [{ name, ok: true }]);
  const fd = fs.openSync(path.join(target, name), 'r+');
  fs.writeSync(fd, Buffer.from('kaputt'), 0, 6, 200);
  fs.closeSync(fd);
  assert.deepEqual(await bs.verify(), [{ name, ok: false }]);
  store.close();
});

test('Sicherung außer Haus: fehlendes NAS und gleicher Datenträger werden nicht beschrieben, sondern gemeldet', async () => {
  const { target, store, bs, cfg } = setup();
  store.backup('2026-12-05');
  // NAS nicht eingehängt: Ordner fehlt
  cfg.sysBackupDir = path.join(target, 'fehlt');
  assert.match(bs.problem(), /nicht erreichbar/);
  const r = await bs.run();
  assert.equal(r.ok, false);
  assert.match(r.error, /eingehängt/);
  assert.ok(bs.warnings().some((w) => w.level === 'bad' && /fehlgeschlagen|nicht erreichbar/.test(w.text)));
  assert.equal(fs.existsSync(cfg.sysBackupDir), false);
  // leerer Einhängepunkt auf demselben Datenträger wie die Daten: ohne Freigabe kein Kopieren
  cfg.sysBackupDir = target;
  cfg.sysBackupSameDisk = false;
  assert.equal(bs.sameDisk(target), true);   // beide liegen im Temp-Ordner
  assert.match(bs.problem(), /demselben Datenträger/);
  assert.equal(bs.maybeRun(), null);
  assert.deepEqual(fs.readdirSync(target), []);
  // ohne Zielordner: keine Warnung zur Sicherung, kein Kopieren
  cfg.sysBackupDir = '';
  assert.equal(bs.due(), false);
  assert.equal(bs.warnings().length, 0);
  store.close();
});

test('Sicherung außer Haus: Zielordner nur absolut und ohne „..“', () => {
  assert.equal(validTarget(''), null);
  assert.equal(validTarget('/mnt/nas/wibosim'), '/mnt/nas/wibosim');
  assert.throws(() => validTarget('nas/wibosim'), /absoluten Pfad/);
  assert.throws(() => validTarget('/mnt/../etc'), /absoluten Pfad/);
});

test('Warnungen: wenig Speicher, starkes Wachstum, keine Kopie seit langem', () => {
  const { store, bs, cfg } = setup();
  assert.ok(diskSpace(os.tmpdir()).total > 0);
  cfg.sysWarnFreePct = 100;   // jede Platte gilt als zu voll
  assert.ok(bs.warnings().some((w) => /Wenig Speicher frei im Datenverzeichnis/.test(w.text)));
  cfg.sysWarnFreePct = 0;
  // Wachstum: Rückgänge (Verdichtung) zählen als 0
  assert.equal(growthPerDay([{ d: 'a', size: 0 }, { d: 'b', size: 10 }]), null);
  assert.equal(growthPerDay([{ d: 'a', size: 0 }, { d: 'b', size: 60 }, { d: 'c', size: 30 }, { d: 'd', size: 90 }]), 40);
  bs.state.sizes = [0, 1, 2, 3].map((i) => ({ d: `2026-12-0${i + 1}`, size: i * 30e6 }));
  assert.ok(bs.warnings().some((w) => /wächst stark: etwa 30\.0 MB/.test(w.text)));
  // eine lokale Sicherung, aber noch keine Kopie
  store.backup('2026-12-06');
  assert.ok(bs.warnings().some((w) => /Noch keine Kopie außer Haus/.test(w.text)));
  // Größenprobe je Kalendertag (gleicher Tag überschreibt)
  bs.state.sizes = [];
  bs.noteSize(Date.UTC(2026, 11, 6, 8));
  bs.noteSize(Date.UTC(2026, 11, 6, 20));
  bs.noteSize(Date.UTC(2026, 11, 7, 8));
  assert.deepEqual(bs.state.sizes.map((s) => s.d), ['2026-12-06', '2026-12-07']);
  const v = bs.view();
  assert.equal(v.dir, cfg.sysBackupDir);
  assert.ok(Array.isArray(v.warnings));
  store.close();
});

test('Sicherung außer Haus: ohne Zielordner ist „Jetzt kopieren“ kein Fehlschlag; alter Fehlschlag wird beim Laden verworfen', async () => {
  const { store, bs, cfg } = setup();
  store.backup('2026-12-07');
  cfg.sysBackupDir = '';
  const r = await bs.run({ by: 'Anna' });
  assert.equal(r.ok, false);
  assert.equal(r.notSetUp, true);
  assert.match(r.error, /nicht eingerichtet/);
  assert.equal(bs.state.last, null, 'nichts als Fehlschlag gespeichert');
  assert.equal(bs.view().hint, 'Kopie außer Haus nicht eingerichtet');
  // gespeicherter Zustand aus älteren Versionen
  bs.state.last = { ts: 1, ok: false, error: 'kein Zielordner eingestellt' };
  store.metaPut('sysBackupSync', bs.state);
  bs.reload();
  assert.equal(bs.state.last, null);
  store.close();
});
