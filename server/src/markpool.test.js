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
const { MarkPool } = await import('./markpool.js');
const { POOL_KEYS, POOL, POOL_SECTOR } = await import('../public/js/logopool.js');
const { SECTORS } = await import('./world.js');
const { markSvg, glossSvg, genMark, setLogoSource } = await import('../public/js/logos.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-marks-'));
/** Börsengang ankündigen und sofort notieren (Nachfrage erzwingen) */
function listIpo(g, sector, name) {
  const x = g.adminAction({ name: 'admin' }, 'ipo', { value: { sector, name } });
  const ipo = g.ipo.pending.find((i) => i.id === x.ipo);
  ipo.fair = ipo.hi * 3;
  g.macro.sentiment = 1;
  g.macro.sectorMood[sector] = 1;
  const day = g.day;
  g.day = ipo.closeDay;
  g.ipo.newDay();
  g.day = Math.max(day, g.day);
  return g.stocks.get(ipo.symbol);
}
/** Minimaler Spielersatz für reine Pool-Tests */
const fakeGame = (day = 1) => ({ day, cfg: { timeMode: 'turbo', seasonDays: 14, markLockDays: 0 }, stocks: new Map(), ipo: { pending: [] }, metaDirty: false });

test('Pool: je Branche 6–8 Marken, Schlüssel stabil, Farben je Branche, alle Branchen abgedeckt', () => {
  assert.deepEqual(Object.keys(POOL_KEYS).sort(), Object.keys(SECTORS).sort());
  let total = 0;
  for (const [sec, keys] of Object.entries(POOL_KEYS)) {
    assert.ok(keys.length >= 6 && keys.length <= 40, `${sec}: ${keys.length}`);
    keys.forEach((k, i) => { assert.equal(k, `p-${sec}-${i + 1}`); assert.equal(POOL_SECTOR[k], sec); assert.match(POOL[k][0], /^#[0-9A-F]{6}$/i); assert.ok(POOL[k][1].length > 40); });
    assert.equal(new Set(keys.map((k) => POOL[k][1])).size, keys.length, `${sec}: doppelte Bildmarke`);
    total += keys.length;
  }
  assert.ok(total >= 90, `insgesamt ${total}`);
});

test('Pool: keine Doppelvergabe, gleiche Marke bei erneutem assign, Generator bei leerem Pool', () => {
  const g = fakeGame();
  const mp = new MarkPool(g);
  const keys = POOL_KEYS.media;
  const got = keys.map((_, i) => mp.assign(`MDP${i}`, 'media'));
  assert.equal(new Set(got).size, keys.length, 'jede Marke höchstens einmal');
  assert.ok(got.every((k) => POOL_SECTOR[k] === 'media'), 'nur Marken der Branche');
  assert.equal(mp.assign('MDP0', 'media'), got[0], 'bereits zugeordnet → dieselbe');
  assert.equal(mp.assign('MDPX', 'media'), null, 'Pool leer → Generator');
  assert.equal(mp.of('MDPX'), null);
  // andere Branchen sind davon unberührt
  assert.equal(POOL_SECTOR[mp.assign('TELX', 'telecom')], 'telecom');
  // Generator: deterministisch, Branchenfarbe, Branchensymbol und Monogramm
  const a = genMark('MDPX', 'Mediaplex AG', 'media'), b = genMark('MDPX', 'Mediaplex AG', 'media');
  assert.deepEqual(a, b);
  assert.ok(keys.map((k) => POOL[k][0]).includes(a[0]), 'Farbe aus der Branchenfamilie');
  assert.match(a[1], />M<\/text>/);
  assert.match(markSvg('MDPX', 'Mediaplex AG', { sector: 'media', mark: null }), /scale\(\.29\)/, 'Branchensymbol in der Plakette');
  assert.notEqual(genMark('MDPX', 'Mediaplex AG', 'media')[1], genMark('MDPX', 'Mediaplex AG', 'tech')[1]);
});

test('Pool: Sperrzeit nach release, sofort frei bei Absage, Einstellung greift', () => {
  const g = fakeGame(10);
  const mp = new MarkPool(g);
  const all = POOL_KEYS.health.map((_, i) => mp.assign(`H${i}`, 'health'));
  const k = mp.release('H2');
  assert.equal(k, all[2]);
  assert.equal(mp.of('H2'), null);
  assert.equal(mp.assign('NEU1', 'health'), null, 'gesperrt – nicht sofort wieder vergeben');
  assert.equal(mp.view().pool.find((x) => x.key === k).status, 'locked');
  assert.equal(mp.view().pool.find((x) => x.key === k).until, 10 + 14);
  g.day = 23;
  assert.equal(mp.assign('NEU1', 'health'), null, 'einen Tag vor Ablauf noch gesperrt');
  g.day = 24;
  assert.equal(mp.assign('NEU1', 'health'), k, 'nach der Sperrzeit wieder frei');
  // eigene Sperrzeit aus den Einstellungen
  g.cfg.markLockDays = 3;
  mp.release('NEU1');
  assert.equal(mp.view().pool.find((x) => x.key === k).until, 27);
  // abgesagter Börsengang: sofort frei
  const k2 = mp.release('H0', { immediate: true });
  assert.equal(mp.assign('NEU2', 'health'), k2);
});

test('Börsengang: Marke passend zur Branche, im Ticker, bleibt nach Neustart; Admin weist um (mit Audit)', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const s = listIpo(g, 'energy', 'Sonnenhof Energie AG');
  assert.ok(s, 'notiert');
  const k = g.marks.of(s.symbol);
  assert.ok(k && POOL_SECTOR[k] === 'energy', `Marke ${k}`);
  assert.equal(g.tickers().find((t) => t.symbol === s.symbol).mark, k);
  assert.equal(g.company(s.symbol).mark, k);
  assert.equal(g.tickers().find((t) => t.symbol === 'NVLT').mark, undefined, 'feste Startfirmen behalten ihre Marke');
  assert.equal(g.marks.of('NVLT'), null);
  const s2 = listIpo(g, 'energy', 'Windpark Möwenhafen AG');
  assert.notEqual(g.marks.of(s2.symbol), k, 'zwei Firmen, zwei Marken');
  // Client: Pool-Marke über die Ticker-Quelle, Anleihen des Emittenten tragen dieselbe Marke
  const map = new Map(g.tickers().map((t) => [t.symbol, t]));
  setLogoSource((sym) => map.get(sym) ?? null);
  assert.equal(markSvg(s.symbol), markSvg('X', '', { mark: k }));
  assert.equal(markSvg(`${s.symbol}5`), markSvg(s.symbol), 'Anleihe trägt die Marke des Emittenten');
  assert.match(glossSvg(s.symbol, '', 'u'), /linearGradient/);
  setLogoSource(() => null);
  // Admin: andere freie Marke zuweisen
  const free = g.marks.free('energy');
  assert.ok(free.length);
  g.adminAction({ name: 'admin' }, 'mark', { value: { symbol: s.symbol, key: free[0] } });
  assert.equal(g.marks.of(s.symbol), free[0]);
  assert.ok(g.marks.isFree(k), 'alte Marke sofort frei');
  assert.ok(g.store.auditLog(20).some((a) => a.action === 'mark'), 'Audit-Eintrag');
  assert.throws(() => g.adminAction({ name: 'admin' }, 'mark', { value: { symbol: s.symbol, key: g.marks.of(s2.symbol) } }), /vergeben/);
  assert.throws(() => g.adminAction({ name: 'admin' }, 'mark', { value: { symbol: 'NVLT', key: k } }), /Börsenneulinge/);
  // Rückzug von der Börse: Sperrzeit läuft, Zustand übersteht den Neustart
  const k2 = g.marks.of(s2.symbol);
  g.marks.release(s2.symbol);
  const mark1 = g.marks.of(s.symbol);
  g.flush(true);
  g.store.close();
  const h = new Game({ store: new Store(d) });
  assert.equal(h.marks.of(s.symbol), mark1, 'Zuordnung nach Neustart');
  // (die Aktie selbst ist hier noch gelistet – sie bekommt beim Laden eine andere Marke, die gesperrte bleibt gesperrt)
  assert.notEqual(h.marks.of(s2.symbol), k2);
  assert.equal(h.marks.view().pool.find((x) => x.key === k2).status, 'locked', 'Sperre nach Neustart');
  assert.equal(h.tickers().find((t) => t.symbol === s.symbol).mark, mark1);
  h.store.close();
});

test('Migration: alte Spielstände – gelistete Neulinge ohne Marke bekommen einmalig eine', () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const s = listIpo(g, 'logistics', 'Hafenkontor AG');
  const t = listIpo(g, 'logistics', 'Kurierwerk AG');
  // Spielstand wie vor dem Logo-Pool: kein Eintrag „marks“
  g.marks = new MarkPool(g);
  g.flush(true);
  const meta = g.store.load().meta;
  assert.deepEqual(meta.marks.bySym, {});
  g.store.close();
  const h = new Game({ store: new Store(d) });
  const a = h.marks.of(s.symbol), b = h.marks.of(t.symbol);
  assert.ok(a && b && a !== b, `${a} / ${b}`);
  assert.equal(POOL_SECTOR[a], 'logistics');
  assert.equal(POOL_SECTOR[b], 'logistics');
  for (const c of ['NVLT', 'HLIO', 'FRHT', 'KRFT']) assert.equal(h.marks.of(c), null, `${c} bleibt handgezeichnet`);
  // ein zweites Laden ändert nichts mehr
  h.flush(true);
  h.store.close();
  const i = new Game({ store: new Store(d) });
  assert.equal(i.marks.of(s.symbol), a);
  assert.equal(i.marks.of(t.symbol), b);
  // von der Börse genommene Firma: Marke wird beim Laden freigegeben (mit Sperrzeit)
  i.stocks.get(t.symbol).delisted = { day: i.day, ts: Date.now(), reason: 'insolvency', price: 1 };
  i.marks.migrate();
  assert.equal(i.marks.of(t.symbol), null);
  assert.equal(i.marks.view().pool.find((x) => x.key === b).status, 'locked');
  i.store.close();
});
