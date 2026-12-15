import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-chron-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { Chronicle, MAX_PER, MAX_DELISTED, MAX_PRODUCT, kindOfTitle, shortTitle } = await import('./chronicle.js');
const { slimDelisted } = await import('./game/persist.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ch-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, dir, clock };
}

test('add: Eintrag mit Art, Titel, Tag; Dubletten werden übersprungen; neueste zuerst', () => {
  const { g } = setup();
  const n0 = g.chronicle.count('NVLT');
  const e = g.chronicle.add('NVLT', { kind: 'buyback', title: 'Aktienrückkauf über 3 % des Grundkapitals', text: 'Mehr dazu', data: { k: 0.03 } });
  assert.ok(e?.id);
  assert.equal(e.day, g.day);
  assert.equal(g.chronicle.add('NVLT', { kind: 'buyback', title: 'Aktienrückkauf über 3 % des Grundkapitals' }), null, 'Dublette');
  assert.equal(g.chronicle.add('NVLT', { kind: 'x', title: '' }), null, 'ohne Titel');
  assert.equal(g.chronicle.add('', { title: 'x' }), null, 'ohne Symbol');
  g.chronicle.add('NVLT', { kind: 'rating', title: 'Älter', ts: 1000, day: 0 });
  const list = g.chronicle.list('NVLT');
  assert.equal(list.length, n0 + 2);
  assert.equal(list[0].title, 'Aktienrückkauf über 3 % des Grundkapitals');
  assert.equal(list.at(-1).title, 'Älter', 'nach Zeit einsortiert');
});

test('Begrenzung: höchstens MAX_PER Einträge je Firma, die ältesten fallen weg', () => {
  const c = new Chronicle({ day: 5, clock: { now: () => 1e12 } }, null);
  for (let i = 0; i < MAX_PER + 25; i++) c.add('ABC', { kind: 'corporate', title: `Meldung ${i}`, ts: 1e12 + i });
  assert.equal(c.list('ABC').length, MAX_PER);
  assert.equal(c.list('ABC')[0].title, `Meldung ${MAX_PER + 24}`);
  assert.equal(c.list('ABC').at(-1).title, 'Meldung 25');
});

test('Module tragen ein und der Stand übersteht einen Neustart', async () => {
  const { g, dir, clock } = setup();
  const s = g.stocks.get('VOLT');
  g.corp.capitalIncrease(s, 0.1);
  g.corp.buyback(s, 0.02);
  g.agm.announce(s);
  g.delist.delist(g.stocks.get('ABST'), { reason: 'admin', why: 'Test' });
  const kinds = g.chronicle.list('VOLT').map((e) => e.kind);
  for (const k of ['capitalIncrease', 'buyback', 'agm']) assert.ok(kinds.includes(k), `${k} eingetragen`);
  assert.ok(g.chronicle.list('ABST').some((e) => e.kind === 'delist'));
  assert.ok(g.company('VOLT').chronicle.items.length >= 3, 'Aktienseite liefert die Chronik');
  assert.ok(g.company('ABST').chronicle.items.some((e) => e.kind === 'delist'), 'auch für eingestellte Aktien');
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => clock.t });
  assert.deepEqual(g2.chronicle.list('VOLT').map((e) => e.id), g.chronicle.list('VOLT').map((e) => e.id));
  assert.ok(g2.chronicle.list('ABST').some((e) => e.kind === 'delist'));
  // „Ehemalige Firmen“
  const f = g2.formerCompanies();
  const x = f.list.find((y) => y.symbol === 'ABST');
  assert.ok(x, 'ABST in der Liste ehemaliger Firmen');
  assert.equal(x.reason, 'admin');
  assert.ok(x.startPrice > 0);
});

test('Rückfüllen für alte Spielstände: Ratinghistorie, Börsengang, Meldungen, Rückzug – einmalig', async () => {
  const { g, dir, clock } = setup();
  const s = g.stocks.get('RADL');
  s.fund.cr.hist = [{ day: 3, ts: 3000, from: 'BB', to: 'B+', kind: 'down', reason: 'Quartalszahlen' }];
  g.corp.history.unshift({ ts: 2000, day: 2, symbol: 'RADL', title: 'Radler Mobility SE beschließt Kapitalerhöhung: 10 % neue Aktien zu 14,00 € (Abschlag 8 %)' });
  g.delist.delist(g.stocks.get('ABST'), { reason: 'admin', why: 'Test' });
  // wie ein alter Spielstand: Chronik leer, Version 0
  g.chronicle.by = {}; g.chronicle.v = 0;
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => clock.t });
  const radl = g2.chronicle.list('RADL');
  assert.ok(radl.some((e) => e.kind === 'rating' && /BB → B\+/.test(e.title)), 'Rating aus der Historie');
  assert.ok(radl.some((e) => e.kind === 'capitalIncrease' && /Kapitalerhöhung/.test(e.title)), 'Meldung als Kapitalerhöhung erkannt');
  assert.ok(g2.chronicle.list('ABST').some((e) => e.kind === 'delist'), 'Rückzug');
  assert.equal(g2.chronicle.v, 1);
  const n = g2.chronicle.count('RADL');
  assert.equal(g2.chronicle.backfill(), 0, 'kein zweites Rückfüllen');
  assert.equal(g2.chronicle.count('RADL'), n);
});

test('Hilfen: Art aus dem Titel, kurzer Titel', () => {
  assert.equal(kindOfTitle('X kündigt Aktienrückkauf über 3 % an'), 'buyback');
  assert.equal(kindOfTitle('Übernahmeangebot: A bietet 10 €'), 'takeover');
  assert.equal(kindOfTitle('Irgendwas'), 'corporate');
  assert.equal(shortTitle('Übernahme gescheitert: Wettbewerbsamt untersagt'), 'Übernahme gescheitert');
});

test('Meta-Stand begrenzt: Produkte je Firma, eingestellte Firmen und eingestellte Aktien werden gekürzt', () => {
  const { g } = setup();
  const live = g.listed().find((s) => s.kind === 'stock'), dead = g.listed().filter((s) => s.kind === 'stock')[1];
  for (let i = 0; i < MAX_PRODUCT + 5; i++) g.chronicle.add(live.symbol, { kind: 'product', title: `Produkt ${i}`, day: i, ts: 1000 + i });
  for (let i = 0; i < MAX_DELISTED + 5; i++) g.chronicle.add(dead.symbol, { kind: 'agm', title: `Hauptversammlung ${i}`, day: i, ts: 1000 + i });
  dead.delisted = { day: g.day, ts: 0, reason: 'test', price: dead.last };
  dead.tape = [{ p: 1 }, { p: 2 }];
  dead.fund.bsHist = [{ q: 1 }, { q: 2 }, { q: 3 }];
  g.chronicle.prunedDay = null;
  const snap = g.metaSnapshot();
  assert.equal(g.chronicle.by[live.symbol].filter((e) => e.kind === 'product').length, MAX_PRODUCT);
  assert.equal(g.chronicle.by[live.symbol][0].title, `Produkt ${MAX_PRODUCT + 4}`, 'die neuesten bleiben');
  assert.equal(snap.chronicle.by[dead.symbol].length, MAX_DELISTED);
  assert.deepEqual(snap.stocks[dead.symbol].tape ?? [], []);
  assert.equal(dead.fund.bsHist.length, 0);
  assert.equal(snap.stocks[dead.symbol].strat, undefined);
  slimDelisted(dead);   // mehrfach aufrufbar
  assert.equal(dead.fund.bsHist.length, 0);
});
