// Haltefrist und andere „eine Saison“-Fristen zählen Handelstage, nicht Kalendertage (Gesamtprüfung, Realität B1)
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hf-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { MarkPool } = await import('./markpool.js');
const { POOL } = await import('../public/js/logopool.js');
const { seasonTradingDays } = await import('./game/consts.js');
settings.news.enabled = false;

test('Saison in Handelstagen: 91 Kalendertage = 63, im Zeitraffer unverändert', () => {
  assert.equal(seasonTradingDays({ timeMode: 'realtime', seasonDays: 91 }), 63);
  assert.equal(seasonTradingDays({ timeMode: 'turbo', seasonDays: 20 }), 20);
  assert.equal(seasonTradingDays({}), 0);
});

test('Laufende Haltefristen: zu lange werden gekürzt und gemeldet, kürzere bleiben', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hf-g-'));
  const mk = () => new Game({ store: new Store(dir) });
  const old = { rt: settings.game.timeMode, sd: settings.game.seasonDays };
  settings.game.seasonDays = 91; settings.game.timeMode = 'realtime';
  try {
    let g = mk();
    assert.equal(g.firm.lockDays(), 63); assert.equal(g.marks.lockDays, 63);
    const ids = [];
    for (const n of ['Anna', 'Berta', 'Carla']) {
      const p = (await g.register({ name: n, password: 'geheim123' })).player; p.xp = 3000;
      g.firm.found(p, { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' }, name: `${n} Werke`, sector: 'tech' });
      const pf = g.firm.firmOf(p.id); ids.push(pf.id);
      const s = g.firm.stockOf(pf);
      pf.status = 'listed'; pf.ipoDay = 100; Object.assign(s, { kind: 'stock', delisted: false }); g.stocks.set(s.symbol, s);
    }
    g.day = 140;
    const lock = (gg) => ids.map((id) => gg.firm.get(id).lockUntil);
    ids.forEach((id, i) => { g.firm.get(id).lockUntil = [191, 150, 163][i]; });
    const key = Object.keys(POOL)[0], mark = g.marks.snapshot();
    const { v, ...before } = { ...mark, locked: { [key]: 191 } };
    assert.equal(v, 2);
    const pool = new MarkPool(g, before);
    assert.equal(pool.locked[key], 163); assert.equal(new MarkPool(g, pool.snapshot()).locked[key], 163, 'nur einmal');
    // wie beim Laden eines älteren Stands
    const st = JSON.parse(JSON.stringify(g.firm.snapshot()));
    const { Firms } = await import('./firm.js');
    g.firm = new Firms(g, st);
    assert.deepEqual(lock(g), [163, 150, 163]);
    g.firm.newDay();
    const note = (n) => (g.byName(n).inbox ?? []).filter((x) => /Haltefrist verkürzt/.test(x.title));
    assert.equal(note('Anna').length, 1); assert.match(note('Anna')[0].text, /63 Handelstage.*Handelstag 163/); assert.equal(note('Berta').length, 0);
    assert.deepEqual(lock({ firm: new Firms(g, JSON.parse(JSON.stringify(g.firm.snapshot()))) }), [163, 150, 163]);
    g.store.close();
  } finally { settings.game.timeMode = old.rt; settings.game.seasonDays = old.sd; }
});
