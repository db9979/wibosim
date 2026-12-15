// Infomonitor-Lesbarkeit: Jede Seite (auch Folgeseiten, Querformat, mit Meldungsband) in jeder Schriftgröße, für einen leeren
// und einen vollen Spieler. Kein Text kleiner als das Minimum der Einstellung (Normal 17 px), kein kleiner Text in Grau,
// kleiner Text ohne Kantenglättung auf ganzen Pixeln, Querformat ohne Gerätefelder, Schriftgröße im Hash (ETag).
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
const { withNotes, buildModel, pageSvg, fieldsOf, PAGE_IDS, OPTIONAL_PAGES, WATCH_ROWS, NIGHT_PAGE } = await import('./eink/pages.js');
const { LEVELS } = await import('./eink/render.js');
const { setViewPrefs, viewPrefs, rememberBase, FONT_CHOICES, LAND_CHOICES } = await import('./eink/livepages.js');
const { DEPOT_ROWS, AWARD_PAGE } = await import('./eink/morepages.js');
const { LAND_PAGES } = await import('./eink/landpages.js');
const { FONT_SIZES, SMALL } = await import('./eink/textstyle.js');
const subs = await import('./eink/subpages.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const BAND = { id: 'x', when: '10:12', tag: 'Ad-hoc', title: 'Ad-hoc: Großauftrag mit einer ausgesprochen langen Überschrift, die umbrechen muss', text: '', more: 2 };
const [, D, L] = LEVELS;
const CTX = { index: 1, count: 3, battery: 20 };

async function setup() {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkschrift-'))), sendTo: () => {} });
  const full = (await g.register({ name: 'Annika', password: 'geheim123' })).player;
  const empty = (await g.register({ name: 'Neuling', password: 'geheim123' })).player;
  const syms = g.listed().filter((s) => s.kind === 'stock');
  full.xp = 3000; full.trades = 20; full.inbox = []; empty.inbox = []; empty.trades = 0;
  full.positions = {};
  let cost = 0;
  syms.slice(0, 15).forEach((s, i) => { const qty = 10 + i * 5; full.positions[s.symbol] = { qty, avgCost: s.last * (1 + ((i % 3) - 1) * 0.05) }; cost += qty * s.last; });
  full.cash = 108_000 - cost;
  full.watch = syms.slice(15, 25).map((s) => s.symbol);
  g.prog.refresh();
  rememberBase(full.id, 'https://wibosim.example.org');
  return { g, full, empty };
}

/** alle <text>-Elemente einer SVG: Größe, Füllung, Kantenglättung, Lage */
function texts(svg) {
  return [...svg.matchAll(/<text ([^>]*)>([^<]*)<\/text>/g)].map(([, a, s]) => ({
    size: Number(/font-size="([\d.]+)"/.exec(a)?.[1]),
    fill: /fill="([^"]+)"/.exec(a)?.[1] ?? null,
    crisp: /text-rendering="optimizeSpeed"/.test(a),
    x: Number(/ x="([-\d.]+)"/.exec(' ' + a)?.[1]),
    y: Number(/ y="([-\d.]+)"/.exec(' ' + a)?.[1]),
    s,
  }));
}
function check(svg, min, what) {
  const all = texts(svg);
  assert.ok(all.length > 0, `${what}: kein Text`);
  for (const t of all) {
    assert.ok(t.size >= min, `${what}: „${t.s}“ in ${t.size} px (Minimum ${min})`);
    if (t.size < SMALL) {
      assert.ok(t.fill !== L && t.fill !== D, `${what}: kleiner Text „${t.s}“ in Grau ${t.fill}`);
      assert.ok(t.crisp, `${what}: kleiner Text „${t.s}“ mit Kantenglättung`);
      assert.ok(Number.isInteger(t.x) && Number.isInteger(t.y), `${what}: kleiner Text „${t.s}“ nicht auf ganzen Pixeln`);
    }
    assert.notEqual(t.fill, L, `${what}: Text „${t.s}“ in Hellgrau`);
  }
}
/** jede Seite samt Folge- und Unterseiten, mit und ohne Band */
function sweep(g, p, min, label) {
  let n = 0;
  for (const id of [...new Set([...PAGE_IDS, ...OPTIONAL_PAGES])]) {
    const m = withNotes(g, p, id, CTX);
    check(pageSvg(m, '10:12'), min, `${label} ${id}`);
    check(pageSvg({ ...m, band: BAND }, '10:12'), min, `${label} ${id}+Band`);
    n++;
    const k = subs.subCount(p, m);
    for (let i = 1; i <= k; i++) {
      const sm = subs.subModel(g, p, m, i, CTX);
      if (!sm) continue;
      check(subs.subSvg(sm, '10:12', pageSvg), min, `${label} ${id}~${i}`);
      n++;
    }
  }
  for (const night of ['fazit', 'briefing']) {
    setViewPrefs(g, p, { night });
    check(pageSvg(withNotes(g, p, NIGHT_PAGE, { rest: 'Nachtruhe bis 7:00', count: 0 }), '23:30'), min, `${label} Nachtbild ${night}`);
  }
  check(pageSvg(buildModel(g, p, AWARD_PAGE, {}), '10:00'), min, `${label} Urkunde`);
  return n + 3;
}

test('Schriftgrößen: Auswahl, Minimum 17/20/24 px, ungültige Werte abgelehnt', async () => {
  const { g, full } = await setup();
  assert.deepEqual(Object.keys(FONT_CHOICES), ['normal', 'gross', 'sehrgross']);
  assert.deepEqual(Object.keys(LAND_CHOICES), ['aus', 'links', 'rechts']);
  assert.equal(FONT_SIZES.normal.min, 17);
  assert.equal(FONT_SIZES.gross.min, 20);
  assert.equal(FONT_SIZES.sehrgross.min, 24);
  assert.equal(viewPrefs(full).font, 'normal');
  assert.equal(viewPrefs(full).land, 'aus');
  assert.equal(viewPrefs(full).skip, true);
  assert.throws(() => setViewPrefs(g, full, { font: 'riesig' }), /Schriftgröße/);
  assert.throws(() => setViewPrefs(g, full, { land: 'oben' }), /Querformat/);
  assert.throws(() => setViewPrefs(g, full, { skip: 'ja' }), /Leere Seiten/);
  setViewPrefs(g, full, { font: 'gross', land: 'links', skip: false });
  assert.deepEqual([viewPrefs(full).font, viewPrefs(full).land, viewPrefs(full).skip], ['gross', 'links', false]);
  assert.equal(DEPOT_ROWS, 6);
  assert.equal(WATCH_ROWS, 6);
});

for (const font of Object.keys(FONT_SIZES)) {
  test(`Mindestschrift ${FONT_SIZES[font].min} px (${font}): alle Seiten, leerer und voller Spieler, mit Band, ohne grauen Kleintext`, async () => {
    const { g, full, empty } = await setup();
    for (const p of [full, empty]) setViewPrefs(g, p, { font, skip: false });
    const n = sweep(g, full, FONT_SIZES[font].min, `voll/${font}`) + sweep(g, empty, FONT_SIZES[font].min, `leer/${font}`);
    assert.ok(n > 50, `zu wenige Seiten geprüft (${n})`);
  });
}

test('Querformat (Tasten links/rechts, jede Schriftgröße): gedrehtes Bild, keine Gerätefelder, Mindestschrift', async () => {
  const { g, full, empty } = await setup();
  for (const land of ['links', 'rechts']) {
    for (const font of Object.keys(FONT_SIZES)) {
      for (const p of [full, empty]) {
        setViewPrefs(g, p, { font, land, skip: false });
        for (const id of LAND_PAGES) {
          const m = withNotes(g, p, id, CTX);
          assert.equal(m.land, land, `${id}: Querformat im Modell`);
          const svg = pageSvg(m, '10:12');
          assert.match(svg, /rotate\((-90|90)\)/, `${id}: gedreht`);
          assert.match(svg, /^<svg[^>]*width="528" height="792"/, `${id}: Bildformat bleibt Hochformat`);
          check(svg, FONT_SIZES[font].min, `quer ${land}/${font} ${id}`);
          assert.deepEqual(fieldsOf(m, Date.now(), 0).map((f) => [f.k, f.w]), [['ns', 0]], `${id}: kein Zustandsfeld, keine Uhr-Felder`);
          for (let i = 1; i <= subs.subCount(p, m); i++) {
            const sm = subs.subModel(g, p, m, i, CTX);
            if (sm) check(subs.subSvg(sm, '10:12', pageSvg), FONT_SIZES[font].min, `quer ${land}/${font} ${id}~${i}`);
          }
        }
        // andere Seiten bleiben im Hochformat
        assert.equal(withNotes(g, p, 'markt', CTX).land, undefined);
      }
    }
  }
});

test('Folgeseiten statt „+N weitere“: Depot im Detail und Merkliste, große Schrift mit weniger Zeilen', async () => {
  const { g, full } = await setup();
  const d = buildModel(g, full, 'depotdetail', CTX).data;
  assert.equal(d.rows.length, DEPOT_ROWS);
  assert.deepEqual(d.part, { k: 1, n: 3 });
  const w = buildModel(g, full, 'merkliste', CTX).data;
  assert.equal(w.items.length, WATCH_ROWS);
  assert.deepEqual(w.part, { k: 1, n: 2 });
  const svg = pageSvg(buildModel(g, full, 'depotdetail', CTX), '10:12');
  assert.match(svg, /Seite 2 von 3/);
  assert.doesNotMatch(svg, /weitere Positionen/);
  // Folgeseite 2 und 3 über die Weiter-Taste (Unterseiten)
  const m = withNotes(g, full, 'depotdetail', CTX);
  const parts = [];
  for (let i = 1; i <= subs.subCount(full, m); i++) { const sm = subs.subModel(g, full, m, i, CTX); if (sm?.data?.part) parts.push(sm.data.part.k); }
  assert.deepEqual(parts, [2, 3]);
  const seen = new Set(d.rows.map((x) => x.sym));
  for (let i = 1; i <= subs.subCount(full, m); i++) for (const x of subs.subModel(g, full, m, i, CTX)?.data?.rows ?? []) seen.add(x.sym);
  assert.equal(seen.size, 15, 'jede Position auf genau einer Seite');
  setViewPrefs(g, full, { font: 'sehrgross' });
  assert.ok(buildModel(g, full, 'depotdetail', CTX).data.rows.length < DEPOT_ROWS, 'sehr groß: weniger Zeilen');
});

test('Schriftgröße gehört zum Seitenmodell: Wechsel ändert den Hash (ETag)', async () => {
  const { g, full } = await setup();
  const hash = (id) => JSON.stringify(buildModel(g, full, id, CTX));
  const before = Object.fromEntries(['markt', 'depotdetail', 'merkliste', 'termine'].map((id) => [id, hash(id)]));
  setViewPrefs(g, full, { font: 'gross' });
  for (const id of Object.keys(before)) assert.notEqual(hash(id), before[id], `${id}: Hash unverändert`);
  setViewPrefs(g, full, { font: 'normal' });
  for (const id of Object.keys(before)) assert.equal(hash(id), before[id], `${id}: zurück auf Normal = gleicher Hash`);
  setViewPrefs(g, full, { land: 'rechts' });
  assert.notEqual(hash('depotdetail'), before.depotdetail, 'Querformat ändert den Hash');
});

test('Fußzeile: Stand hervorgehoben, Akku nur unter 30 %, kein Verkleinern', async () => {
  const { g, full } = await setup();
  const svg = (battery) => pageSvg(withNotes(g, full, 'markt', { ...CTX, battery }), '10:12');
  const lo = svg(20), hi = svg(80);
  assert.match(lo, /font-size="20" font-weight="700"[^>]*>Stand 10:12</);
  assert.match(lo, /Akku 20 %/);
  assert.doesNotMatch(hi, /Akku/);
  assert.doesNotMatch(hi, /scale\(/, 'Inhalt wird nicht verkleinert');
});
