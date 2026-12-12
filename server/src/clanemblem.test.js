// Clan-Wappen: strenge Prüfung (nur bekannte Kennungen, kleine Eingabe, Kontrastregel), Standardwappen je Startwert
// (gleich bei gleicher Eingabe, große Vielfalt), Zeichnen ohne fremde Inhalte und Speichern mit dem Spielstand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';
import {
  EMB_SHAPES, EMB_PATTERNS, EMB_COLORS, EMB_SYMBOLS, EMB_BORDERS, normEmblem, defaultEmblem, emblemSvg, emblemKey,
  contrast, fieldOk, symbolOk, SYMBOL_MIN,
} from '../public/js/art/emblem.js';
import { clanEmblem, parseEmblemInput } from './clanemblem.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-emb-'));

const OK = { s: 'heater', p: 'geteilt', c1: 'rot', c2: 'silber', m: 'stier', mc: 'schwarz', b: 'band' };

test('Baukasten: genug Formen, Muster, Farben und Zeichen', () => {
  assert.ok(EMB_SHAPES.length >= 12, `${EMB_SHAPES.length} Formen`);
  assert.ok(EMB_PATTERNS.length >= 15, `${EMB_PATTERNS.length} Muster`);
  assert.ok(EMB_COLORS.length >= 16, `${EMB_COLORS.length} Farben`);
  assert.ok(EMB_SYMBOLS.length >= 50, `${EMB_SYMBOLS.length} Zeichen`);
  assert.ok(EMB_BORDERS.some((b) => b.id === 'band'));
  for (const list of [EMB_SHAPES, EMB_PATTERNS, EMB_COLORS, EMB_SYMBOLS]) assert.equal(new Set(list.map((x) => x.id)).size, list.length);
});

test('Prüfung: bekannte Kennungen gehen durch, alles andere wird abgelehnt', () => {
  assert.deepEqual(normEmblem(OK), OK);
  assert.equal(normEmblem({ ...OK, b: undefined }).b, 'ohne');
  assert.throws(() => normEmblem(null), /ungültig/);
  assert.throws(() => normEmblem([OK]), /ungültig/);
  assert.throws(() => normEmblem('<svg onload="x()">'), /ungültig/);
  assert.throws(() => normEmblem({ ...OK, s: 'pentagramm' }), /unbekannte Schildform/);
  assert.throws(() => normEmblem({ ...OK, p: '__proto__' }), /unbekannte Teilung/);
  assert.throws(() => normEmblem({ ...OK, m: 'toString' }), /unbekannte Zeichen/);
  assert.throws(() => normEmblem({ ...OK, c1: '#ff0000' }), /unbekannte Feldfarbe/);
  assert.throws(() => normEmblem({ ...OK, svg: '<path/>' }), /zu viele Angaben/);
  assert.throws(() => normEmblem({ s: 'heater', svg: '<path/>' }), /unbekannte Angabe/);
  assert.throws(() => normEmblem({ ...OK, m: 'x'.repeat(5000) }), /ungültig/);
  assert.throws(() => normEmblem({ ...OK, mc: 7 }), /ungültig/);
  const { m, ...noSym } = OK;
  assert.throws(() => normEmblem(noSym), /Zeichen fehlt/);
  // zu große Eingabe schon vor der Feldprüfung
  assert.throws(() => parseEmblemInput({ ...OK, s: 'a'.repeat(400) }), /zu viele Angaben/);
  assert.deepEqual(parseEmblemInput(null), { emblem: null });
  assert.deepEqual(parseEmblemInput(OK).emblem, OK);
});

test('Kontrastregel: Feldfarben unterscheidbar, Zeichen hebt sich von seinem Untergrund ab', () => {
  assert.throws(() => normEmblem({ ...OK, c2: 'rot' }), /Feldfarben/);
  assert.throws(() => normEmblem({ ...OK, c1: 'gold', c2: 'sand' }), /Feldfarben/);
  assert.throws(() => normEmblem({ ...OK, p: 'voll', c1: 'silber', mc: 'creme' }), /Zeichen hebt sich/);
  assert.ok(contrast('schwarz', 'silber') > 10);
  assert.ok(fieldOk('voll', 'rot', 'rot'));
  assert.ok(symbolOk('pfahl', 'gold', 'schwarz', 'silber'));
  assert.ok(!symbolOk('pfahl', 'schwarz', 'silber', 'gold'));
});

test('Standardwappen: gleich je Startwert, ≥ 95 % verschieden über 1000 Clans, immer regelkonform', () => {
  assert.deepEqual(defaultEmblem('abcd'), defaultEmblem('abcd'));
  assert.notDeepEqual(defaultEmblem('abcd'), defaultEmblem('abce'));
  const combos = new Set(), symbols = new Set(), shapes = new Set();
  for (let i = 0; i < 1000; i++) {
    const e = defaultEmblem(`clan${i}`);
    assert.deepEqual(normEmblem(e), e);
    const under = EMB_PATTERNS.find((p) => p.id === e.p).under;
    if (under.includes('A')) assert.ok(contrast(e.mc, e.c1) >= SYMBOL_MIN);
    if (under.includes('B')) assert.ok(contrast(e.mc, e.c2) >= SYMBOL_MIN);
    combos.add([e.s, e.p, e.c1, e.c2, e.m].join('|'));
    symbols.add(e.m); shapes.add(e.s);
  }
  assert.ok(combos.size >= 950, `nur ${combos.size} verschiedene Wappen`);
  assert.equal(symbols.size, EMB_SYMBOLS.length);
  assert.equal(shapes.size, EMB_SHAPES.length);
  assert.equal(clanEmblem({ id: 'q1' }).s, defaultEmblem('q1').s);
  assert.deepEqual(clanEmblem({ id: 'q1', emblem: OK }), OK);
  assert.deepEqual(clanEmblem({ id: 'q1', emblem: { s: 'kaputt' } }), defaultEmblem('q1'));
});

test('Zeichnen: nur eigene Bausteine, Kürzel maskiert, jedes Zeichen und Muster ergibt ein SVG', () => {
  const svg = emblemSvg(OK, { size: 96, tag: '<b>', label: 'Wappen' });
  assert.match(svg, /^<svg class="emb"/);
  assert.ok(!svg.includes('<b>') && svg.includes('&lt;b&gt;'));
  for (const s of EMB_SYMBOLS) assert.match(emblemSvg({ ...OK, m: s.id }, { size: 40 }), new RegExp(`emb-m-${s.id}`));
  for (const p of EMB_PATTERNS) {
    const mc = EMB_COLORS.find((c) => symbolOk(p.id, 'tanne', 'gold', c.id))?.id;
    assert.ok(mc, `keine Zeichenfarbe für ${p.id}`);
    assert.ok(!emblemSvg({ ...OK, p: p.id, c1: 'tanne', c2: 'gold', mc }).includes('NaN'));
  }
  assert.equal(emblemKey(OK), 'heater.geteilt.rot.silber.stier.schwarz.band');
});

test('Speichern: Wappen des Clans übersteht Neustart, Zurücksetzen nimmt das Standardwappen, nur die Leitung darf', async () => {
  const { settings } = await import('./settings.js');
  const { Store } = await import('./store.js');
  const { Game } = await import('./game.js');
  Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
  settings.news.enabled = false;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-emb-g-'));
  let store = new Store(dir);
  const g = new Game({ store, now: () => Date.now(), sendTo: () => {} });
  const a = (await g.register({ name: 'Wappnerin', password: 'geheim123' })).player;
  const b = (await g.register({ name: 'Mitläufer', password: 'geheim123' })).player;
  const club = g.clubs.create(a, { name: 'Wappenrunde', tag: 'WAP' });
  g.clubs.join(b, club.id);
  assert.deepEqual(g.clubs.view(a).club.emblem, defaultEmblem(club.id));
  assert.equal(g.clubs.view(a).club.emblemCustom, false);
  assert.throws(() => g.clubs.setEmblem(b, OK), /Nur der Gründer/);
  assert.throws(() => g.clubs.setEmblem(a, { ...OK, m: 'unbekannt' }), /unbekannte Zeichen/);
  g.clubs.setEmblem(a, OK);
  assert.deepEqual(g.clubs.list().results[0].emblem, OK);
  const marks = g.clubs.marks();
  assert.equal(marks.p.Mitläufer, club.id);
  assert.equal(marks.c[club.id].t, 'WAP');
  g.flush(true);
  store.close();
  store = new Store(dir);
  const g2 = new Game({ store, now: () => Date.now(), sendTo: () => {} });
  assert.deepEqual(g2.clubs.get(club.id).emblem, OK);
  const a2 = g2.players.get(a.id);
  g2.clubs.setEmblem(a2, null);
  assert.equal(g2.clubs.get(club.id).emblem, undefined);
  assert.deepEqual(g2.clubs.view(a2).club.emblem, defaultEmblem(club.id));
  g2.flush(true);
  store.close();
});
