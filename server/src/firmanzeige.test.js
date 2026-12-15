// Meine Firma und Hilfe: Anzeige-Befunde aus dem Rundgang – Branchen-Anzeigenamen (Expansion), vollständiger Geldfluss
// der Kasse, ehrliche Bezugsgröße der Absicherung (Mindestgröße), Glossar ohne leere Begriffe, Versionsdialog ohne Kürzung.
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
const R = await import('./firmrules.js');
const I = await import('./firminfo.js');
const { cashRowsHtml } = await import('../public/js/firmfmt.js');
const { TERMS } = await import('../public/js/helptext.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const PUB = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'public');
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
async function startup(sector) {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fa-'))) });
  const p = (await g.register({ name: `Chef${sector}`, password: 'geheim123' })).player;
  p.xp = 3000;
  g.firm.found(p, { ...FOUND, name: 'Kiesel Werke', sector });
  const pf = g.firm.firmOf(p.id);
  return { g, p, pf, s: g.firm.stockOf(pf) };
}

test('Expansion: Nachbarbranchen mit Anzeigenamen, auch ohne Gründungsprofil (energy → Energie)', async () => {
  const { g, p } = await startup('materials');
  const f = g.firm.view(p).firm;
  assert.ok(f.neighbors.includes('energy'));
  assert.equal(f.sectorNames.energy, 'Energie');
  for (const k of f.neighbors) assert.ok(f.sectorNames[k] && f.sectorNames[k] !== k, `Anzeigename für ${k}`);
});

test('Absicherung: Bezugsgröße aus der Mindestgröße wird gekennzeichnet (Öl bei Chemie 0 % der Energiekosten)', async () => {
  assert.equal(R.ENERGY.materials.oel, 0);
  assert.equal(R.exposureIsMin('materials', 'oel'), true);
  assert.equal(R.exposureIsMin('materials', 'gas'), false);
  assert.ok(R.exposure('materials', 'oel') > 0, 'Mindestgröße bleibt absicherbar');
  const { g, p } = await startup('materials');
  const c = g.firm.view(p).firm.ctl;
  assert.deepEqual(c.exposureMin, ['oel']);
});

test('Kasse: Geldfluss vollständig – Posten plus nicht zugeordneter Rest ergeben die Veränderung', async () => {
  const { g, p, pf, s } = await startup('materials');
  g.firm.project(p, { op: 'start', size: 'klein' });
  g.firm.subsidy(p, { id: 'effizienz' });
  let c = I.cashView(pf, s);
  assert.deepEqual(c.rows.map((r) => r.k).sort(), ['foerderung', 'projekte']);
  assert.equal(c.rest, 0, 'alles einer Ursache zugeordnet');
  assert.equal(c.since + c.rows.reduce((a, r) => a + r.v, 0) + c.rest, c.now);
  // gemerkte Posten verloren (älterer Stand): der Rest schließt die Lücke, statt sie zu verschweigen
  delete pf.cashFlow.items.projekte;
  c = I.cashView(pf, s);
  assert.ok(c.rest < 0);
  assert.equal(c.since + c.rows.reduce((a, r) => a + r.v, 0) + c.rest, c.now);
  const html = cashRowsHtml(c, 0);
  assert.match(html, /Seit der Gründung/);
  assert.match(html, /Förderung/);
  assert.match(html, /keiner Ursache zugeordnet/);
  assert.match(html, /Kasse heute/);
  assert.match(cashRowsHtml({ since: 1e6, now: 1e6, rows: [], rest: 0 }, 2), /Seit dem letzten Bericht keine Buchungen/);
});

test('Förderung: laufendes Programm steht nicht noch einmal als Angebot (Anzeige filtert nach id)', async () => {
  const { g, p } = await startup('materials');
  g.firm.subsidy(p, { id: 'effizienz' });
  const m = g.firm.view(p).firm.mkt;
  assert.equal(m.subsidy.id, 'effizienz');
  assert.ok(m.programs.some((x) => x.id === 'effizienz'), 'Server liefert alle Programme; firmctl.js blendet das laufende aus');
  const src = fs.readFileSync(path.join(PUB, 'js', 'firmctl.js'), 'utf8');
  assert.match(src, /m\.programs\.filter\(\(x\) => x\.id !== m\.subsidy\?\.id\)/);
});

test('Glossar: jeder Begriff hat einen Kurztext (sonst stünde er in „Begriffe A–Z“ leer)', () => {
  const ui = fs.readFileSync(path.join(PUB, 'js', 'glossary.js'), 'utf8');
  const gl = ui.slice(ui.indexOf('export const GLOSSARY'), ui.indexOf('\n};', ui.indexOf('export const GLOSSARY')));
  const inGlossary = (k) => new RegExp(`\\n\\s*(?:'${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'|${/^[\wÄÖÜäöüß]+$/.test(k) ? k : '\\0'}):`).test(gl);
  const empty = Object.entries(TERMS).filter(([k, v]) => !v.short && !inGlossary(k)).map(([k]) => k);
  assert.deepEqual(empty, []);
  for (const k of ['Abgeltungsteuer', 'ETF', 'Meldeschwelle', 'NAV', 'Pflichtangebot', 'Sparerpauschbetrag', 'Streubesitz', 'Teilfreistellung', 'TER', 'Verlustverrechnungstopf']) {
    assert.ok(TERMS[k]?.short, `Kurztext für ${k}`);
  }
});

test('Versionsdialog: Einträge werden nicht mehr nach drei Zeilen mit „…“ gekürzt', () => {
  const css = fs.readFileSync(path.join(PUB, 'style.css'), 'utf8');
  assert.doesNotMatch(css, /\.wn-t\s*\{[^}]*line-clamp/);
});
