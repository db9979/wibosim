// Zeichnungen im Kurschart (chartdrawings.js): Speichern je Spieler und Wert in der eigenen Tabelle, Grenzen,
// Linienalarme (Kreuzen nach oben/unten, einmalig, über die Hinweis-Wege der Kursalarme), Neuladen, Split, Löschen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { MAX_DRAW_SYMBOLS, MAX_LINE_ALERTS } from '../public/js/chartdraw.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-test-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { ChartDrawings } = await import('./chartdrawings.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-cd-'));
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: (pid, m) => { sent.push({ pid, ...m }); } });
  g.market.phase = 'continuous';
  return { g, sent, clock };
}
const hl = (id, p, dir = null) => ({ id, k: 'hline', a: { t: Date.now(), p }, ...(dir ? { al: { dir } } : {}) });

test('Speichern und Lesen je Spieler und Wert; fremde Spieler sehen nichts; ungültiges fällt weg', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player;
  const q = (await g.register({ name: 'Nachbar', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  const r = g.draw.save(p, 'nrdw', [hl('line01', s.last * 1.05), { id: 'zone01', k: 'rect', a: { t: 1e12, p: 10 }, b: { t: 1.1e12, p: 12 } }, { id: 'bad', k: 'hline' }]);
  assert.equal(r.symbol, 'NRDW');
  assert.equal(r.drawings.length, 2);
  assert.equal(g.draw.get(p, 'NRDW').drawings.length, 2);
  assert.equal(g.draw.get(q, 'NRDW').drawings.length, 0);
  assert.throws(() => g.draw.save(p, 'GIBTSNICHT', []), /Unbekanntes Wertpapier/);
  assert.throws(() => g.draw.save(p, 'NRDW', 'x'), /Ungültige/);
  g.draw.save(p, 'NRDW', []);
  assert.equal(g.store.drawingsSymbols(p.id), 0, 'leere Liste löscht die Zeile');
});

test('Grenzen: Werte je Spieler und scharfe Linienalarme', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Grenzgaenger', password: 'geheim123' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.last > 0 && !s.delisted).map((s) => s.symbol);
  const n = Math.min(syms.length, MAX_DRAW_SYMBOLS);
  for (let i = 0; i < n; i++) g.draw.save(p, syms[i], [hl(`h${String(i).padStart(4, '0')}`, 100)]);
  if (syms.length > MAX_DRAW_SYMBOLS) assert.throws(() => g.draw.save(p, syms[MAX_DRAW_SYMBOLS], [hl('hzzzz', 5)]), /höchstens/);
  // Alarme: höchstens MAX_LINE_ALERTS scharf über alle Werte
  const s = g.stocks.get(syms[0]);
  const list = Array.from({ length: MAX_LINE_ALERTS }, (_, i) => hl(`al${String(i).padStart(3, '0')}`, s.last * (1.1 + i / 100), 'up'));
  g.draw.save(p, syms[0], list);
  assert.equal(g.draw.armed.size, MAX_LINE_ALERTS);
  assert.throws(() => g.draw.save(p, syms[1], [hl('extra1', 50, 'down')]), /Linienalarme/);
  g.draw.save(p, syms[1], [hl('extra1', 50)]);   // ohne Alarm geht
});

test('Linienalarm: löst beim Kreuzen einmal aus, meldet als Kursalarm, bleibt als „ausgelöst“ gespeichert', async () => {
  const { g, sent } = setup();
  const p = (await g.register({ name: 'Wachposten', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  const start = s.last;
  g.draw.save(p, 'NRDW', [hl('upline', start * 1.02, 'up'), hl('dnline', start * 0.98, 'down')]);
  g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 0, 'noch nichts');
  s.last = start * 1.03;
  g.draw.check();
  const al = sent.filter((x) => x.type === 'alert');
  assert.equal(al.length, 1);
  assert.equal(al[0].line, true); assert.equal(al[0].dir, 'above');
  assert.ok(sent.some((x) => x.type === 'drawings' && x.symbol === 'NRDW'), 'Zeichnungen mit neuem Zustand gesendet');
  assert.ok(p.inbox?.some((n) => /Linienalarm NRDW/.test(n.title)), 'Posteingang wie ein Kursalarm');
  const saved = g.draw.get(p, 'NRDW').drawings;
  assert.equal(saved.find((d) => d.id === 'upline').al.st, 'fired');
  assert.equal(saved.find((d) => d.id === 'dnline').al.st, 'armed');
  s.last = start * 1.05; g.draw.check();
  s.last = start * 1.0; g.draw.check();
  s.last = start * 1.04; g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 1, 'einmalig');
  // Client schickt den alten Stand (armed) zurück: bleibt ausgelöst; mit arm wieder scharf
  g.draw.save(p, 'NRDW', saved.map((d) => ({ ...d, al: { dir: d.al.dir, st: 'armed' } })));
  assert.equal(g.draw.get(p, 'NRDW').drawings.find((d) => d.id === 'upline').al.st, 'fired');
  g.draw.save(p, 'NRDW', saved.map((d) => ({ ...d, al: { dir: d.al.dir, arm: d.id === 'upline' } })));
  assert.equal(g.draw.get(p, 'NRDW').drawings.find((d) => d.id === 'upline').al.st, 'armed');
  // Fall unter die untere Linie
  s.last = start * 0.97; g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert' && x.dir === 'below').length, 1);
});

test('Linienalarm: Börsenwert nicht bei geschlossener Börse, Lücke meldet sich zur Eröffnung; Trendlinie zeitlinear', async () => {
  const { g, sent, clock } = setup();
  const p = (await g.register({ name: 'Nachtwache', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  const start = s.last;
  g.draw.save(p, 'NRDW', [hl('gapln1', start * 1.02, 'up')]);
  g.market.phase = 'closed';
  s.last = start * 1.05;
  g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 0, 'Börse zu: kein Alarm');
  g.market.phase = 'continuous';
  g.draw.onOpen();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 1);
  assert.ok(p.inbox.some((n) => /zur Eröffnung/.test(n.title)));
  // Trendlinie: steigt um 1 € je Minute; der Kurs bleibt stehen, die Linie läuft durch ihn hindurch nach oben
  const now = clock.t;
  s.last = 100;
  g.draw.save(p, 'NRDW', [{ id: 'trend1', k: 'trend', a: { t: now - 60_000, p: 98 }, b: { t: now, p: 99 }, al: { dir: 'down' } }]);
  g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 1);
  clock.t = now + 120_000;   // Linie jetzt bei 101 -> Kurs 100 liegt darunter: von oben nach unten gekreuzt
  g.draw.check();
  assert.equal(sent.filter((x) => x.type === 'alert').length, 2);
});

test('Neuladen: scharfe Alarme aus der Tabelle, Split rechnet Kurse um, Löschen des Spielers räumt auf', async () => {
  const { g } = setup();
  const p = (await g.register({ name: 'Dauerhaft', password: 'geheim123' })).player;
  const s = g.stocks.get('NRDW');
  g.draw.save(p, 'NRDW', [hl('keep01', s.last * 1.1, 'up'), { id: 'fib001', k: 'fib', a: { t: 1e12, p: 80 }, b: { t: 1.1e12, p: 120 } }]);
  const again = new ChartDrawings(g);
  assert.equal(again.armed.size, 1, 'Alarm nach Neustart wieder scharf');
  g.draw.scale('NRDW', (x) => x / 2);
  const d = g.draw.get(p, 'NRDW').drawings;
  assert.equal(d.find((x) => x.id === 'fib001').a.p, 40);
  assert.ok(Math.abs(d.find((x) => x.id === 'keep01').a.p - (s.last * 1.1) / 2) < 1e-4);
  g.draw.dropPlayer(p.id);
  assert.equal(g.store.drawingsSymbols(p.id), 0);
  assert.equal(g.draw.armed.size, 0);
});

test('Aktionen und Doku: drawings (nur lesen) und drawingsSave', () => {
  const src = fs.readFileSync(new URL('./server/actions.js', import.meta.url), 'utf8');
  assert.match(src, /READ_ONLY\.add\('drawings'\)/);
  assert.match(src, /drawingsSave: \(p, m\) => game\.draw\.save\(need\(p\), m\.symbol, m\.drawings\)/);
  assert.match(fs.readFileSync(new URL('../../docs/API.md', import.meta.url), 'utf8'), /`drawingsSave/);
});
