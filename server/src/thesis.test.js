import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-thesis-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { thesisScore, basketVol, expectedMove, fileThesis, thesisView, thesisWindow, thesisAdjust, THESIS_CONV, THESIS_MIN, THESIS_MAX } = await import('./thesis.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;

const newGame = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-th-'))) => new Game({ store: new Store(dir) });
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const stocks = (g, n) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && s.last > 0).slice(0, n).map((s) => s.symbol);

test('Wertung: ehrliche Regel, Überzeugung skaliert Gewinn und Verlust, Raten lohnt nicht, gegen den Index nur halb', () => {
  const exp = 0.1;
  const pts = (dir, conv, ret, idxRet = 0) => thesisScore({ dir, conv, ret, idxRet, exp }).pts;
  // Treffer mit erwarteter Bewegung (m = 1): niedrig < mittel < hoch
  assert.ok(pts('up', 'niedrig', 0.1) < pts('up', 'mittel', 0.1));
  assert.ok(pts('up', 'mittel', 0.1) < pts('up', 'hoch', 0.1));
  // Fehlschlag: hoch kostet am meisten
  assert.ok(pts('up', 'hoch', -0.1) < pts('up', 'mittel', -0.1));
  assert.ok(pts('up', 'mittel', -0.1) < pts('up', 'niedrig', -0.1));
  assert.ok(pts('up', 'niedrig', -0.1) < 0);
  // Grenzen
  for (const r of [-1, -0.5, 0.5, 2]) for (const c of Object.keys(THESIS_CONV)) {
    const p = pts('up', c, r);
    assert.ok(p >= THESIS_MIN && p <= THESIS_MAX, `${c} ${r}: ${p}`);
  }
  // „fällt“ getroffen; „schlägt WIBO-10“ misst gegen den Index
  assert.ok(pts('down', 'mittel', -0.1) > 0);
  assert.ok(pts('beat', 'mittel', 0.05, 0.12) < 0, 'gestiegen, aber schwächer als der Index');
  assert.ok(pts('beat', 'mittel', -0.02, -0.12) > 0, 'gefallen, aber besser als der Index');
  // gestiegen, aber schwächer als der Index: nur halbe Punkte
  const full = thesisScore({ dir: 'up', conv: 'hoch', ret: 0.1, idxRet: 0, exp });
  const weak = thesisScore({ dir: 'up', conv: 'hoch', ret: 0.1, idxRet: 0.2, exp });
  assert.equal(weak.weak, true);
  assert.ok(weak.pts < full.pts && weak.pts > 0);
  // Raten (Trefferchance 50 %) mit gleich großer Bewegung: Erwartungswert ≤ 0 in jeder Stufe, „hoch“ am schlechtesten
  const ev = (c) => (pts('up', c, 0.1) + pts('up', c, -0.1)) / 2;
  for (const c of Object.keys(THESIS_CONV)) assert.ok(ev(c) <= 0, `${c}: ${ev(c)}`);
  assert.ok(ev('hoch') < ev('niedrig'));
  // wer zu 80 % richtig liegt, fährt mit „hoch“ am besten
  const ev80 = (c) => 0.8 * pts('up', c, 0.1) + 0.2 * pts('up', c, -0.1);
  assert.ok(ev80('hoch') > ev80('mittel') && ev80('mittel') > ev80('niedrig'));
  // große Bewegung zählt mehr (risikobereinigt): doppelte erwartete Bewegung → mehr Punkte
  assert.ok(pts('up', 'mittel', 0.2) > pts('up', 'mittel', 0.1));
  // Korbschwankung: Streuung senkt die Schwankung; „schlägt“ misst die Abweichung vom Index
  assert.ok(basketVol([0.3, 0.3, 0.3]) < 0.3);
  assert.ok(expectedMove({ dir: 'beat', basket: 0.3, index: 0.2, years: 0.25 }) < expectedMove({ dir: 'up', basket: 0.3, index: 0.2, years: 0.25 }));
});

test('Abgabe: Fenster, Prüfungen, Sperre, öffentlich ab Saisonmitte, Kapitalmaßnahme passt den Ausgangskurs an', async () => {
  const g = newGame();
  const a = await reg(g, 'Thea'), b = await reg(g, 'Bruno');
  const [s1, s2, s3, s4] = stocks(g, 4);
  assert.equal(thesisWindow(g).open, true);
  assert.throws(() => fileThesis(g, a, { symbols: [s1], dir: 'quer', conv: 'mittel' }), /Richtung/);
  assert.throws(() => fileThesis(g, a, { symbols: [s1], dir: 'up', conv: 'riesig' }), /Überzeugung/);
  assert.throws(() => fileThesis(g, a, { symbols: [s1, s2, s3, s4], dir: 'up', conv: 'mittel' }), /Höchstens 3/);
  assert.throws(() => fileThesis(g, a, { symbols: [], dir: 'up', conv: 'mittel' }), /bis zu drei/);
  const etf = [...g.stocks.values()].find((s) => s.kind !== 'stock');
  if (etf) assert.throws(() => fileThesis(g, a, { symbols: [etf.symbol], dir: 'up', conv: 'mittel' }), /nur notierte Aktien/);
  const v = fileThesis(g, a, { symbols: [s1, s2], dir: 'up', conv: 'hoch' });
  assert.equal(v.cur.conv, 'hoch');
  assert.deepEqual(v.cur.picks, [s1, s2]);
  assert.ok(v.cur.exp > 0);
  assert.throws(() => fileThesis(g, a, { symbols: [s3], dir: 'down', conv: 'niedrig' }), /gesperrt/);
  // Branche
  const sec = thesisView(g, b, b).sectors[0];
  assert.ok(sec, 'mindestens eine Branche wählbar');
  const vb = fileThesis(g, b, { sector: sec.key, dir: 'beat', conv: 'niedrig' });
  assert.ok(Object.keys(b.thesis.base).length >= 2);
  assert.match(vb.cur.label, /Branche .* schlägt den WIBO-10/);
  // fremd: vor der Saisonmitte verborgen, danach sichtbar
  g.season.startedAt = Date.now() - 1000; g.season.endsAt = Date.now() + 1e9;
  const hid = thesisView(g, a, b);
  assert.equal(hid.hidden, true);
  assert.equal(hid.cur, null);
  g.season.startedAt = Date.now() - 1e9; g.season.endsAt = Date.now() + 1000;
  const shown = thesisView(g, a, b);
  assert.equal(shown.cur.conv, 'hoch');
  assert.equal(shown.cur.live, undefined, 'fremd: ohne Zwischenstand');
  assert.ok(g.social.publicProfile('Thea', b).career.thesis.cur, 'im Profil öffentlich');
  // Abgabefenster abgelaufen
  const c = await reg(g, 'Cora');
  settings.game.thesisDays = 0;
  try {
    assert.equal(thesisWindow(g).open, false);
    assert.throws(() => fileThesis(g, c, { symbols: [s1], dir: 'up', conv: 'mittel' }), /nur in den ersten \d+ Handelstagen/);
  } finally { settings.game.thesisDays = 5; }
  // Split 1:2 → Ausgangskurs halbiert
  const b0 = a.thesis.base[s1];
  thesisAdjust(g, s1, (x) => x / 2);
  assert.equal(a.thesis.base[s1], b0 / 2);
  // ausgeschaltet
  settings.game.thesisOn = false;
  try { assert.throws(() => fileThesis(g, c, { symbols: [s1], dir: 'up', conv: 'mittel' }), /ausgeschaltet/); } finally { settings.game.thesisOn = true; }
});

test('Saisonende: Baustein „Saisonthese“ in der Karriere, kein Geld; Titel nach zwei vollen Treffern nacheinander', async () => {
  const g = newGame();
  const a = await reg(g, 'Vera'), b = await reg(g, 'Wim');
  const [s1] = stocks(g, 1);
  const start = g.cfg.startCash;
  for (let k = 0; k < 2; k++) {
    a.trades = 10; b.trades = 10;
    a.cash = start * 1.1; b.cash = start * 1.05;
    fileThesis(g, a, { symbols: [s1], dir: 'up', conv: 'hoch' });
    fileThesis(g, b, { symbols: [s1], dir: 'down', conv: 'hoch' });
    // Kurs seit Abgabe deutlich gestiegen, Index unverändert
    a.thesis.base[s1] = g.stocks.get(s1).last / 1.25;
    b.thesis.base[s1] = g.stocks.get(s1).last / 1.25;
    a.thesis.idx0 = g.index().value; b.thesis.idx0 = g.index().value;
    const n = g.season.n;
    const preview = g.career.view(a).preview;
    assert.ok(preview.parts.some((p) => p.id === 'these' && p.pts > 0), 'Zwischenstand enthält die These');
    g.endSeason();
    const ea = a.career.seasons.find((e) => e.n === n), eb = b.career.seasons.find((e) => e.n === n);
    const pa = ea.parts.find((p) => p.id === 'these'), pb = eb.parts.find((p) => p.id === 'these');
    assert.ok(pa.pts > 0, `Treffer: ${pa.pts}`);
    assert.ok(pb.pts < 0, `Fehlschlag kostet: ${pb.pts}`);
    assert.match(pa.why, /getroffen/);
    assert.equal(a.career.theses.at(-1).hit, true);
    assert.equal(a.cash, start, 'kein Geld');
    assert.equal(!!a.career.thesisTitle, k === 1, k === 0 ? 'nach einem Treffer noch kein Titel' : 'Titel nach zwei Treffern');
  }
  assert.equal(!!b.career.thesisTitle, false);
  assert.ok(thesisView(g, a, b).title);
  assert.ok((a.inbox ?? []).some((x) => /Vordenker/.test(`${x.title} ${x.text}`)), 'Benachrichtigung zum Titel');
});
