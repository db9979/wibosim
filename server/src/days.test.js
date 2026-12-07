// Handelstag → Datum (für Achsen und Listen statt „Tag 123“)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-days-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
settings.news.enabled = false;

test('Handelstage als Datum: Turbo ohne Daten, sonst lückenlos, aufsteigend und nur an Börsentagen', () => {
  const t = Date.parse('2026-12-02T11:00:00Z'); // Mittwoch
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-days-'))), now: () => t });
  assert.equal(g.dayDates().dated, false);
  const mode = settings.game.timeMode;
  try {
    Object.assign(settings.game, { timeMode: 'hybrid', timezone: 'Europe/Berlin' });
    g.day = 30;
    Object.assign(g.market, { phase: 'continuous', date: '2026-12-02' });
    g.phaseInfo = null;
    g._dayDates = null;
    const d = g.dayDates();
    assert.equal(d.dated, true);
    assert.equal(d.map[30], t, 'heute = jetzt');
    for (let k = 0; k < 60; k++) {
      assert.ok(d.map[k] < d.map[k + 1], `Tag ${k} vor Tag ${k + 1}`);
      const wd = new Date(d.map[k]).getUTCDay();
      assert.ok(wd !== 0 && wd !== 6, `Tag ${k} fällt nicht aufs Wochenende`);
    }
    assert.equal(new Date(d.map[29]).getUTCDay(), 2, 'Vortag ist der Dienstag');
    assert.ok(new Date(d.map[33]).getUTCDay() === 1, 'drei Handelstage nach Mittwoch ist Montag');
  } finally { settings.game.timeMode = mode; }
});
