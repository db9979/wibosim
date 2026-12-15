// Firmensitze in Wiborien (public/js/art/places.js) und die einmalige Umstellung alter Spielstände mit echten
// Städtenamen (placemigrate.js): Sitze der Computerfirmen, Gründungsauswahl, Region auf der Karte, Speichern und Laden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { COMPANIES } = await import('./world.js');
const { HQS } = await import('./firm.js');
const { SITZE, SITZ_LISTE, NEULING_SITZE } = await import('../public/js/art/places.js');
const { REGION_IDS, ORTE, regionOfHq } = await import('../public/js/art/geodata.js');
const { STAEDTE, DOERFER } = await import('./offtext/corpus/gemeinsam/namen.js');
const P = await import('./placemigrate.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-sitze-'));
const FOUND = { name: 'Moewenlicht Werke', legal: 'AG', sector: 'tech', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };

test('Sitze: jede Computerfirma sitzt in Wiborien, in der Region ihres Sitzes', () => {
  for (const r of Object.values(SITZE)) assert.ok(REGION_IDS.includes(r), r);
  for (const c of COMPANIES) {
    assert.ok(Object.hasOwn(SITZE, c.hq), `${c.symbol}: ${c.hq}`);
    assert.equal(regionOfHq(c.hq, c.sector), SITZE[c.hq], `${c.symbol}: Region auf der Karte`);
  }
  for (const s of NEULING_SITZE) assert.ok(Object.hasOwn(SITZE, s), s);
  assert.deepEqual(HQS, SITZ_LISTE, 'Gründungsauswahl = alle Sitze');
  assert.ok(HQS.length >= 50);
  // keine Doppelung mit den Orten der Karte und der Offline-Texte (außer dem Bankensitz Talheim)
  const andere = new Set([...Object.values(ORTE).flat(), ...STAEDTE, ...DOERFER]);
  assert.deepEqual(Object.keys(SITZE).filter((s) => andere.has(s)), ['Talheim']);
});

test('Zuordnung alt → neu: eindeutig, jeder neue Sitz ist wählbar, keine alten Namen in den Sitzen', () => {
  const neu = Object.values(P.ALT_ZU_NEU);
  assert.equal(new Set(neu).size, neu.length, 'jeder alte Sitz hat einen eigenen neuen');
  for (const n of neu) assert.ok(HQS.includes(n), n);
  for (const alt of Object.keys(P.ALT_ZU_NEU)) assert.ok(!HQS.includes(alt), alt);
  assert.equal(P.renameName('Satcom Alpen Defence AG'), 'Satcom Bergland Defence AG');
  assert.equal(P.renameName('Satcom Alpenblick AG'), 'Satcom Alpenblick AG', 'nur ganze Namensteile');
  assert.ok(P.hasOldPlace('Gegründet 1990 in Halle (Saale) von zwei Brüdern.'));
  assert.ok(!P.hasOldPlace('Neue Halle am Stadtrand, gutes Essen in der Kantine.'), 'gewöhnliche Wörter bleiben');
});

test('Alter Spielstand: Sitze, Namen und Geschichten werden beim Laden einmal umgestellt', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  assert.ok(g.repairs.places, 'neue Welt: Merker gesetzt');
  const p = (await g.register({ name: 'Altgruender', password: 'geheim123' })).player;
  p.xp = 3000;
  const { firm } = g.firm.found(p, FOUND);
  const pf = g.firm.get(firm.id);
  // Stand wie vor der Umstellung: echte Städte im Sitz, in der Aktiendefinition, in der Beschreibung des Rivalen-Startups
  pf.hq = 'Rostock';
  pf.shadow.def.hq = 'Rostock';
  pf.desc = 'Technologie-Startup aus Rostock, gegründet vom Börsenprofi Altgruender.';
  pf.shadow.def.desc = pf.desc;
  g.ipo.state.history.unshift({ symbol: 'ALTX', name: 'Batteriewerk Lausitz AG', hq: 'Kassel', sector: 'energy' });
  g.story.by[pf.symbol] = { ...g.story.by[pf.symbol], founding: 'Gegründet in Rostock von Altgruender.' };
  g.story.by.NVLT = { ...g.story.by.NVLT, founding: 'Die Firma wurde 2004 in Dresden gegründet.' };
  const keep = g.story.by.QBIT;
  g.story.saver.mark();
  g.story.saver.saveNow();
  delete g.repairs.places;
  g.flush(true);
  g.store.close?.();

  const g2 = new Game({ store: new Store(d) });
  assert.ok(g2.repairs.places, 'Merker nach der Umstellung');
  const pf2 = g2.firm.get(firm.id);
  assert.equal(pf2.hq, 'Kutterbrück');
  assert.equal(pf2.shadow.def.hq, 'Kutterbrück');
  assert.equal(pf2.desc, 'Technologie-Startup aus Kutterbrück, gegründet vom Börsenprofi Altgruender.');
  assert.ok(HQS.includes(pf2.hq), 'Sitz bleibt gültig');
  const h = g2.ipo.state.history.find((x) => x.symbol === 'ALTX');
  assert.equal(h.hq, 'Mittelweiden');
  assert.equal(h.name, 'Batteriewerk Moorland AG');
  assert.ok(!/Rostock/.test(JSON.stringify(g2.story.by[pf2.symbol])), 'Geschichte der Spielerfirma neu angelegt');
  assert.ok(!/Dresden/.test(JSON.stringify(g2.story.by.NVLT)), 'Geschichte der Computerfirma neu angelegt');
  assert.deepEqual(g2.story.by.QBIT?.founding, keep?.founding, 'unberührte Geschichten bleiben');

  // zweites Laden: nichts mehr zu tun; spätere Änderungen bleiben
  pf2.desc = 'Startup aus Rostock, gegründet.';
  assert.deepEqual(P.migratePlaces(g2), { changed: 0, stories: 0 });
  assert.equal(pf2.desc, 'Startup aus Rostock, gegründet.');
  g2.store.close?.();
});
