// Hauptversammlung einer Spielerfirma findet am angekündigten Tag statt (Gesamtprüfung, GUI 2)
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test'; process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hvt-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const I = await import('./firminfo.js');
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, seasonDays: 60, quarterDays: 21 });
settings.news.enabled = false;
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };

async function setup() {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hvt-g-'))) });
  const p = (await g.register({ name: 'Chefin', password: 'geheim123' })).player; p.xp = 3000;
  g.firm.found(p, { ...FOUND, name: 'Kiesel Werke', sector: 'tech' });
  const pf = g.firm.firmOf(p.id), s = g.firm.stockOf(pf);
  pf.status = 'listed'; pf.ipoDay = g.day; s.kind = 'stock'; s.delisted = false;
  g.stocks.set(s.symbol, s);
  return { g, pf, s };
}
const day = (g) => { g.day += 1; g.agm.newDay(); };

test('Einladung genau am angesetzten Tag, auch wenn alle Plätze belegt sind', async () => {
  const { g, pf, s } = await setup();
  g.agm.newDay();
  const due = pf.agmDue;
  assert.ok(due > g.day);
  while (g.day < due - 1) day(g);
  // alle Plätze mit fremden Versammlungen belegt
  g.agm.state.meetings = g.agm.state.meetings.filter((m) => m.status !== 'open');
  const other = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.firm).slice(0, g.cfg.agmMaxOpen);
  for (const x of other) g.agm.announce(x);
  assert.ok(!g.agm.open.some((m) => m.symbol === s.symbol), 'nicht vorher');
  day(g);
  assert.ok(g.agm.open.some((m) => m.symbol === s.symbol), 'am angekündigten Tag einberufen');
  assert.equal(g.day, due);
});

test('Termin nach dem Saisonende gilt weiter; ein verpasster Termin wird am nächsten Tag nachgeholt', async () => {
  const { g, pf, s } = await setup();
  g.agm.newDay();
  const due = pf.agmDue;
  g.season.n += 1;   // neue Saison vor dem Termin
  g.agm.newDay();
  assert.equal(pf.agmDue, due, 'nicht neu angesetzt');
  g.day = due + 11;   // älterer Spielstand: Termin lange vorbei
  const cal = I.calendar(g.firm, pf, s).find((x) => x.kind === 'agm');
  assert.ok(cal && cal.in < 0); assert.match(cal.detail, /vorbei/);
  g.agm.newDay();
  assert.ok(g.agm.open.some((m) => m.symbol === s.symbol));
});
