// Infomonitor-Seite „Heute“ (eink/widgetpage.js, BALANCING.md Abschnitt 52): nächste eigene Termine und Watchlist-
// Ereignisse – Seitenliste, Modell stabil, gerendertes Bild mit Terminen und Ereignissen, leere Seite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkw-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { DEFAULT_PAGES, PAGE_PACE } = await import('./eink/devices.js');
const { buildModel, withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES } = await import('./eink/pages.js');
const { QR_HASH, rememberBase } = await import('./eink/livepages.js');
const { rasterize, W } = await import('./eink/render.js');
const { WIDGET_PAGE } = await import('./eink/widgetpage.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

async function setup() {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkw-'))), sendTo: () => {} });
  const p = (await g.register({ name: 'Annika', password: 'geheim123' })).player;
  const e = (await g.register({ name: 'Neuling', password: 'geheim123' })).player;
  const syms = g.listed().filter((s) => s.kind === 'stock' && !s.firm && s.fund);
  p.positions = { [syms[0].symbol]: { qty: 10, avgCost: syms[0].last } };
  p.watch = syms.slice(1, 4).map((s) => s.symbol);
  // Termine nah: Quartalszahlen heute bzw. in ein paar Tagen
  syms[0].fund.nextEarningsDay = g.day;
  syms[1].fund.nextEarningsDay = g.day + 1;
  syms[2].fund.nextEarningsDay = g.day + 3;
  // Ereignis aus der Watchlist (wie watchalerts.js es ablegt)
  g.watchAlerts.per.set(p.id, { n: 1, keys: [], list: [{ sym: syms[1].symbol, kind: 'ceo', title: `Neuer Vorstandsvorsitz bei ${syms[1].name} mit einer ausgesprochen langen Überschrift, die umbrechen muss` }] });
  rememberBase(p.id, 'https://wibosim.example.org');
  return { g, p, e, syms };
}
function assertNoOverflow(svg, what) {
  const px = rasterize(svg);
  for (let y = 727; y < 749; y++) for (let x = 0; x < 380; x++) if (px[y * W + x] !== 3) assert.fail(`${what}: Inhalt bei x=${x}, y=${y}`);
}

test('Seitenliste: „Heute“ zuschaltbar, nicht ab Werk, Takt mittel, QR auf Heute kompakt', () => {
  assert.equal(WIDGET_PAGE, 'heute');
  assert.ok(PAGE_IDS.includes('heute'));
  assert.ok(OPTIONAL_PAGES.includes('heute'));
  assert.ok(!DEFAULT_PAGES.includes('heute'));
  assert.equal(PAGE_PACE.heute, 'mittel');
  assert.equal(QR_HASH.heute, 'kompakt');
});

test('Modell: nächste Termine (höchstens 3, nach Zeit) und Ereignisse; stabil ohne neue Daten', async () => {
  const { g, p, syms } = await setup();
  const now = Date.now();
  const m = buildModel(g, p, 'heute', { now, index: 1, count: 3 });
  assert.equal(m.head, 'Heute');
  const d = m.data;
  assert.equal(d.held, 1);
  assert.equal(d.watch, 3);
  assert.ok(d.dates.length >= 2 && d.dates.length <= 3, `Termine ${d.dates.length}`);
  assert.equal(d.dates[0].sym, syms[0].symbol, 'früheste zuerst');
  assert.equal(d.dates[0].big, 'Heute');
  assert.equal(d.dates[0].mark, 'Depot');
  // nach Wert suchen: je nach Zufallsverlauf kann ein weiterer Depot-Termin (z. B. Dividende) dazwischen stehen
  const w = d.dates.find((x) => x.sym === syms[1].symbol);
  assert.ok(w, 'Watchlist-Termin morgen');
  assert.equal(w.big, 'Morgen');
  assert.equal(w.mark, 'Watchlist');
  for (let i = 1; i < d.dates.length; i++) assert.ok((d.dates[i - 1].ts ?? 0) <= (d.dates[i].ts ?? 0), 'nach Zeit sortiert');
  assert.ok(d.events.some((x) => x.sym === syms[1].symbol && x.tag), 'Watchlist-Ereignis');
  const again = buildModel(g, p, 'heute', { now: now + 20_000, index: 1, count: 3 });
  assert.deepEqual(again.data, d, 'kein Sekundenzähler im Modell');
});

test('Bild: Abschnitte, Termine und Ereignisse stehen drin, nichts über der Fußzeile – auch leer und mit Band', async () => {
  const { g, p, e, syms } = await setup();
  const now = Date.now();
  const svg = pageSvg(buildModel(g, p, 'heute', { now, index: 1, count: 3, battery: 80 }), '10:00');
  assert.match(svg, /^<svg/);
  assert.match(svg, /NÄCHSTE TERMINE/);
  assert.match(svg, /WATCHLIST &amp; DEPOT/);
  assert.match(svg, /Quartalszahlen/);
  assert.ok(svg.includes(syms[0].symbol) && svg.includes(syms[1].symbol));
  assert.match(svg, />Heute</);
  assert.match(svg, />Morgen</);
  assertNoOverflow(svg, 'voll');
  const empty = pageSvg(buildModel(g, e, 'heute', { now, index: 1, count: 3 }), '10:00');
  assert.match(empty.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), /Noch keine Werte im Depot oder auf der Watchlist/, 'Hinweis (darf umbrechen)');
  assert.match(empty, /Keine neuen Ereignisse/);
  assertNoOverflow(empty, 'leer');
  // viele Ereignisse: es wird gekürzt, „+N weitere“
  const many = Array.from({ length: 12 }, (_, i) => ({ sym: syms[1 + (i % 3)].symbol, kind: 'phase', title: `Mitteilung Nummer ${i + 1} mit etwas längerem Text, der auf zwei Zeilen umbricht und weitergeht` }));
  g.watchAlerts.per.get(p.id).list = many;
  const q = withNotes(g, p, 'heute', { now, index: 1, count: 3, battery: 80 });
  q.band = { id: 'x', when: '10:12', tag: 'Ad-hoc', title: 'Ad-hoc: Großauftrag', text: '', more: 0 };
  const full = pageSvg(q, '10:00');
  assertNoOverflow(full, 'viele Ereignisse mit Band und QR');
  // Bild als Pixel: die Datumskachel (schwarz) ist da
  const px = rasterize(full);
  let dark = 0;
  for (let y = 90; y < 150; y++) for (let x = 30; x < 120; x++) if (px[y * W + x] === 0) dark++;
  assert.ok(dark > 1000, `Datumskachel schwarz (${dark})`);
});
