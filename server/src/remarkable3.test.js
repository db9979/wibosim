// reMarkable, Schritt 3: Rückkanal vom Stift ins Spiel. Parser für das Format v6 (Vorlagen aus rmscene, MIT; Fuzz mit
// Zufallsbytes und Mutationen), sicheres ZIP-Lesen (Rücksprünge, Bomben, Anzahl, Größe, CRC), Abbildung der Koordinaten
// je Gerät, Erkennung (klar, leer, unklar, korrigiert), Vorschläge (nie ohne Bestätigung, keine doppelten, Verfall nach
// 3 Handelstagen), Tagebuch als SVG mit Datumssuche – Ende zu Ende mit dem Ersatzprogramm für rmapi (get liefert
// vorbereitete annotierte Dokumente). Token und Geheimnisse tauchen in keiner Ansicht auf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import zlib from 'node:zlib';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm3-'));
const SRC = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(SRC, '..', 'test', 'fake-rmapi.mjs');
const FIX = path.join(SRC, '..', 'test', 'fixtures', 'rmscene');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const S = await import('./remarkable/service.js');
const L = await import('./remarkable/rmlines.js');
const Z = await import('./remarkable/rmzip.js');
const R = await import('./remarkable/rueck.js');
const F = await import('./remarkable/formulare.js');
const V = await import('./remarkable/vorschlaege.js');
const { zipStore } = await import('./remarkable/epub.js');
const Y = await import('../test/rmsynth.js');

settings.news.enabled = false;
Object.assign(settings.game, { firmInsideEvents: false });
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm3t-'));
const envFor = () => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'),
});
const fakeFetch = () => async () => new Response(TOKEN, { status: 200 });
const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const stub = async (p, kind, dev, key) => ({ pdf: tinyPdf, name: S.docName[kind](key) });
const berlin = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 1, mm);   // Dezember: UTC+1

/** Ersatz-Cloud: Dokument auf dem „Gerät“ beschriften (get liefert es dann) und als geändert markieren */
function annotate(env, docPath, buf) {
  const dir = `${env.RMAPI_FAKE_LOG}.docs`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${path.basename(docPath)}.rmdoc`), buf);
  const file = `${env.RMAPI_FAKE_LOG}.cloud.json`;
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  let d = c.docs.find((x) => x.path === docPath);
  if (!d) { d = { path: docPath, type: 'DocumentType' }; c.docs.push(d); }
  d.v = (d.v ?? 1) + 1;
  d.t = (d.t ?? Date.now()) + 1000;
  fs.writeFileSync(file, JSON.stringify(c));
}
/** Formular senden und genau dieses zurückgeben (mehrere Formulare können denselben Zeitstempel haben) */
const sendNew = (rm, a, kind) => {
  const before = new Set(rm.forms.keys());
  rm.sendForm(a, kind);
  return [...rm.forms.values()].find((f) => !before.has(f.id));
};
const ensureFolder = (env, p) => {
  const file = `${env.RMAPI_FAKE_LOG}.cloud.json`;
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!c.docs.some((x) => x.path === p)) c.docs.push({ path: p, type: 'CollectionType' });
  fs.writeFileSync(file, JSON.stringify(c));
};

// ================================================================ Parser v6
const FIXTURES = {
  'Color_and_tool_v3.14.4.rm': { lines: 25, points: 1370, paper: [1620, 2160] },
  'Lines_v2.rm': { lines: 10, points: 469 },
  'More_color_highlight_shader_v3.15.4.2.rm': { lines: 23, points: 753 },
  'Normal_A_stroke_2_layers_v3.3.2.rm': { lines: 9, points: 223 },
  'Wikipedia_highlighted_p1.rm': { lines: 0, points: 0 },
  'test-crdt-ordering.rm': { lines: 0, points: 0, paper: [1404, 1872] },
};

test('Parser v6: Vorlagen aus rmscene (MIT) – gleiche Striche und Punkte wie die Referenz', () => {
  assert.match(fs.readFileSync(path.join(FIX, 'LICENSE'), 'utf8'), /MIT License/);
  for (const [name, exp] of Object.entries(FIXTURES)) {
    const r = L.parseLines(fs.readFileSync(path.join(FIX, name)));
    assert.equal(r.version, 6, name);
    assert.equal(r.lines.length, exp.lines, `${name}: Striche`);
    assert.equal(r.lines.reduce((a, l) => a + l.n, 0), exp.points, `${name}: Punkte`);
    if (exp.paper) assert.deepEqual(r.paper, exp.paper, `${name}: Papier`);
    for (const l of r.lines) { assert.equal(l.xy.length, 2 * l.n); assert.ok([...l.xy].every(Number.isFinite)); }
  }
  // Werkzeuge der Farb-Vorlage: Textmarker und Kugelschreiber erkannt
  const c = L.parseLines(fs.readFileSync(path.join(FIX, 'More_color_highlight_shader_v3.15.4.2.rm')));
  assert.ok(c.lines.some((l) => L.isHighlighter(l.tool)), 'Textmarker vorhanden');
});

test('Parser v6: eigene Dateien – Punkte v1 und v2, unbekannte Blöcke übersprungen, gelöschte Striche, Grenzen', () => {
  const pts = [[0, 10], [5, 20], [10, 30]];
  for (const pv of [1, 2]) {
    const buf = L.writeLines({ paper: [954, 1696], pointVersion: pv, lines: [{ tool: L.PEN.FINELINER_2, points: pts }, { deleted: true, points: [] }, { tool: L.PEN.ERASER, points: pts }], extra: [L.unknownBlock(0x31, 40), L.unknownBlock(0x77, 3)] });
    const r = L.parseLines(buf);
    assert.deepEqual(r.paper, [954, 1696]);
    assert.equal(r.lines.length, 2, `v${pv}: gelöschter Strich fehlt`);
    assert.deepEqual([...r.lines[0].xy], pts.flat());
    assert.ok(R.measure && L.isEraser(r.lines[1].tool));
    assert.equal(r.blocks, 9, 'unbekannte Blöcke gelesen und übersprungen');
    assert.equal(r.skipped, 0);
  }
  // Grabstein entfernt einen Strich
  const t = L.parseLines(L.writeLines({ lines: [{ points: pts }, { points: pts }], tombstones: [0] }));
  assert.equal(t.lines.length, 1);
  // falsche Version, kein Kopf
  assert.throws(() => L.parseLines(Buffer.from('reMarkable .lines file, version=5          ')), L.LinesError);
  assert.throws(() => L.parseLines(Buffer.from('kein reMarkable')), L.LinesError);
  // Grenzen: Punkte je Strich, Anzahl Striche
  const many = L.writeLines({ lines: [{ points: Array.from({ length: 300 }, (_, i) => [i, i]) }] });
  assert.throws(() => L.parseLines(many, { limits: { MAX_POINTS_LINE: 100 } }), L.LinesError);
  const lots = L.writeLines({ lines: Array.from({ length: 30 }, () => ({ points: pts })) });
  assert.throws(() => L.parseLines(lots, { limits: { MAX_LINES: 10 } }), L.LinesError);
  assert.throws(() => L.parseLines(Buffer.alloc(100), { limits: { MAX_BYTES: 50 } }), L.LinesError);
});

test('Parser v6: Fuzz – Zufallsbytes und Mutationen enden schnell, nur mit LinesError oder Ergebnis', () => {
  let x = 12345;
  const rnd = () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x7fffffff; };
  const bases = Object.keys(FIXTURES).map((n) => fs.readFileSync(path.join(FIX, n)));
  bases.push(L.writeLines({ lines: [{ points: [[1, 2], [3, 4]] }], extra: [L.unknownBlock()] }));
  const t0 = performance.now();
  let ok = 0, err = 0;
  const run = (buf) => {
    const t = performance.now();
    try { const r = L.parseLines(buf); assert.ok(Array.isArray(r.lines)); ok++; } catch (e) {
      assert.ok(e instanceof L.LinesError, `unerwarteter Fehler: ${e?.stack ?? e}`);
      err++;
    }
    assert.ok(performance.now() - t < 2500, 'Zeitlimit je Datei');
  };
  for (let i = 0; i < 1500; i++) {
    const n = Math.floor(rnd() * 3000);
    const b = Buffer.alloc(n);
    for (let k = 0; k < n; k++) b[k] = Math.floor(rnd() * 256);
    run(i % 2 ? Buffer.concat([Buffer.from(L.HEADER_V6, 'latin1'), b]) : b);
  }
  for (let i = 0; i < 2500; i++) {
    const src = bases[i % bases.length];
    const b = Buffer.from(src);
    const muts = 1 + Math.floor(rnd() * 8);
    for (let k = 0; k < muts; k++) {
      const at = 43 + Math.floor(rnd() * Math.max(1, b.length - 43));
      if (at < b.length) b[at] = rnd() < 0.3 ? 0xff : Math.floor(rnd() * 256);
    }
    run(rnd() < 0.3 ? b.subarray(0, Math.floor(rnd() * b.length)) : b);
  }
  assert.ok(ok > 100 && err > 100, `beide Ausgänge kommen vor (${ok}/${err})`);
  assert.ok(performance.now() - t0 < 60_000);
  // Fuzz durch readDoc (ZIP mit kaputten Seiten): Seite ohne Striche statt Absturz
  const lay = F.formLayout(orderModel(), 'move');
  const good = Y.synthRmdoc({ layout: lay, marks: [{ key: 'r0.side', v: 'buy' }] });
  for (let i = 0; i < 200; i++) {
    const b = Buffer.from(good);
    for (let k = 0; k < 4; k++) b[Math.floor(rnd() * b.length)] = Math.floor(rnd() * 256);
    try { R.readDoc(b); } catch (e) { assert.ok(['zip', 'doc'].includes(e.kind) || e instanceof Z.ZipError || e instanceof R.DocError, String(e?.stack ?? e)); }
  }
});

// ================================================================ ZIP
test('ZIP: Rücksprünge, absolute Pfade, Bombe, Anzahl, Größe, CRC, Verschlüsselung – abgelehnt', () => {
  for (const bad of ['../x', 'a/../../x', '/etc/passwd', 'C:/x', 'a\\b', 'a/./b', 'x\u0001', '']) assert.equal(Z.safeName(bad), false, bad);
  for (const good of ['abc.content', 'id/seite-0.rm', 'ordner/']) assert.equal(Z.safeName(good), true, good);
  assert.throws(() => Z.readZip(zipStore([{ name: '../boese.rm', data: 'x' }])), Z.ZipError);
  // Bombe: 30 MB Nullen, gepackt wenige KB
  const bomb = zipStore([{ name: 'a.rm', data: Buffer.alloc(30 * 1024 * 1024) }]);
  assert.ok(bomb.length < 100_000);
  assert.throws(() => Z.readZip(bomb), Z.ZipError);
  // Verhältnis auch unterhalb der Größe
  assert.throws(() => Z.readZip(zipStore([{ name: 'a.rm', data: Buffer.alloc(2 * 1024 * 1024) }]), { limits: { MAX_RATIO: 50 } }), Z.ZipError);
  // Summe
  const sum = zipStore(Array.from({ length: 5 }, (_, i) => ({ name: `f${i}`, data: Buffer.alloc(1000, i), store: true })));
  assert.throws(() => Z.readZip(sum, { limits: { MAX_TOTAL: 3000 } }), Z.ZipError);
  assert.equal(Z.readZip(sum).size, 5);
  // Anzahl
  const many = zipStore(Array.from({ length: 30 }, (_, i) => ({ name: `f${i}`, data: 'x', store: true })));
  assert.throws(() => Z.readZip(many, { limits: { MAX_ENTRIES: 20 } }), Z.ZipError);
  // Archiv zu groß
  assert.throws(() => Z.readZip(Buffer.alloc(200), { limits: { MAX_ZIP: 100 } }), Z.ZipError);
  assert.throws(() => Z.readZip(Buffer.from('kein zip')), Z.ZipError);
  // CRC falsch
  const crc = Buffer.from(zipStore([{ name: 'a.txt', data: 'Hallo Welt', store: true }]));
  crc[30 + 5 + 2] ^= 0xff;   // ein Byte der Daten
  assert.throws(() => Z.readZip(crc), Z.ZipError);
  // verschlüsselt (Bit 0 im zentralen Verzeichnis)
  const enc = Buffer.from(zipStore([{ name: 'a.txt', data: 'x', store: true }]));
  const cd = enc.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  enc.writeUInt16LE(1, cd + 8);
  enc.writeUInt16LE(1, 6);
  assert.throws(() => Z.readZip(enc), Z.ZipError);
  // Filter: nicht gewählte Einträge nicht entpackt, gültiges Deflate gelesen
  const mix = zipStore([{ name: 'a.rm', data: 'eins' }, { name: 'b.pdf', data: 'zwei' }]);
  const got = Z.readZip(mix, { filter: (n) => n.endsWith('.rm') });
  assert.deepEqual([...got.keys()], ['a.rm']);
  assert.equal(got.get('a.rm').toString(), 'eins');
  assert.ok(zlib.inflateRawSync);   // nur zlib, keine Bibliothek
});

// ================================================================ Koordinaten
function orderModel() {
  return { kind: 'ordermappe', id: 'OM-7K3QX', created: 0, expires: Infinity, rows: [
    { key: 'r0', type: 'order', symbol: 'KRMA', name: 'Karma AG', ref: 42, held: 40 },
    { key: 'r1', type: 'order', symbol: 'NVLT', name: 'Novalit', ref: 8.7, held: 0 },
    { key: 'r2', type: 'order', symbol: 'RHBK', name: 'Rheinbank', ref: 120, held: 3 },
  ] };
}

test('Koordinaten je Gerät: Raster, Hin- und Rückweg, Kästchen groß, mit Abstand und auf der Seite', () => {
  assert.equal(R.gridOf([954, 1696]), 'move');
  assert.equal(R.gridOf([1620, 2160]), 'pro');
  assert.equal(R.gridOf([1404, 1872]), 'rm2');
  assert.equal(R.gridOf([1000, 1000]), null);
  for (const dev of ['move', 'pro', 'rm2']) {
    const lay = F.formLayout(orderModel(), dev);
    const c = { pageW: lay.W, s: 72 / R.GRIDS[dev].dpi };
    // Mitte oben ist x = 0, y = 0; Hin- und Rückweg exakt
    assert.deepEqual(R.toPt(0, 0, c), [lay.W / 2, 0]);
    for (const [X, Y2] of [[0, 0], [lay.W, lay.H], [17.5, 300.25]]) {
      const [x, y] = R.fromPt(X, Y2, c);
      const [X2, Y3] = R.toPt(x, y, c);
      assert.ok(Math.abs(X2 - X) < 1e-9 && Math.abs(Y3 - Y2) < 1e-9);
    }
    // Seitenbreite in Einheiten passt zum Papier des Geräts (Bildschirm = Seite)
    assert.ok(Math.abs(lay.W / c.s - R.GRIDS[dev].paper[0]) / R.GRIDS[dev].paper[0] < 0.03, `${dev}: Breite`);
    const opts = lay.groups.flatMap((g) => g.opts);
    assert.ok(lay.b >= 12, `${dev}: Kästchen ${lay.b} pt`);
    assert.ok(opts.every((o) => o.w === lay.b && o.h === lay.b), `${dev}: alle Kästchen gleich groß`);
    for (const o of opts) assert.ok(o.x >= 10 && o.x + o.w <= lay.W - 10 && o.y >= 40 && o.y + o.h <= lay.H - 15, `${dev}: Kästchen auf der Seite`);
    // keine zwei Kästchen näher als 3 pt (Rand gegen Rand)
    for (const p of new Set(opts.map((o) => o.p))) {
      const on = opts.filter((o) => o.p === p);
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
        const a = on[i], b = on[j];
        const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)), gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
        assert.ok(Math.max(gx, gy) >= 3, `${dev}: Abstand ${a.v}/${b.v}`);
      }
    }
    // Kandidaten: Raster der Datei zuerst, dann die anderen
    assert.equal(R.candidates(R.GRIDS.pro.paper, dev)[0].grid, 'pro');
    assert.equal(R.candidates(null, dev)[0].grid, dev);
  }
});

test('Abbildung erkannt: jedes Gerät × jedes Raster, mit und ohne Papiergröße, leichte Skalierung', () => {
  const m = orderModel();
  for (const dev of ['move', 'pro', 'rm2']) {
    const lay = F.formLayout(m, dev);
    const marks = [{ key: 'r0.side', v: 'buy' }, Y.qtyMark('r0', 25), { key: 'r0.lim', v: '2', kind: 'check' }, { key: 'r1.side', v: 'sell' }, Y.qtyMark('r1', 1000)];
    for (const grid of ['move', 'pro', 'rm2']) {
      for (const [paper, f] of [[true, 1], [false, 1], [true, 1.01]]) {
        const ev = R.evaluate(R.readDoc(Y.synthRmdoc({ layout: lay, marks, grid, paper, f })), lay, { dev });
        const props = V.build(m, ev.decisions);
        const tag = `${dev}/${grid}/${paper ? 'P' : '-'}/${f}`;
        assert.equal(props.length, 2, tag);
        assert.deepEqual(props[0].values && [props[0].values.side, props[0].values.qty, props[0].values.limit, props[0].values.valid], ['buy', 25, '2', 'heute'], tag);
        assert.deepEqual([props[1].values.side, props[1].values.qty, props[1].values.limit], ['sell', 1000, 'markt'], tag);
        assert.equal(props[0].open.length + props[1].open.length, 0, tag);
        if (paper) assert.equal(ev.cal.grid, grid, tag);
      }
    }
  }
});

// ================================================================ Erkennung
test('Erkennung: klar, leer, unklar (zwei Kreuze, Kreuz am Rand), korrigiert (ausgemalt), Textmarker und Radierer zählen nicht', () => {
  const m = orderModel();
  const lay = F.formLayout(m, 'move');
  const ev = (marks, extra = []) => R.evaluate(R.readDoc(Y.synthRmdoc({ layout: lay, marks, extra })), lay, { dev: 'move' }).decisions;
  // klar
  let d = ev([{ key: 'r0.side', v: 'sell' }]);
  assert.deepEqual([d['r0.side'].state, d['r0.side'].value], ['ok', 'sell']);
  // leer
  assert.equal(d['r1.side'].state, 'leer');
  assert.equal(d['r0.lim'].state, 'leer');
  // Haken zählt wie ein Kreuz
  d = ev([{ key: 'r0.val', v: 'woche', kind: 'check' }]);
  assert.deepEqual([d['r0.val'].state, d['r0.val'].value], ['ok', 'woche']);
  // zwei Kreuze → unklar mit beiden Kandidaten
  d = ev([{ key: 'r0.side', v: 'buy' }, { key: 'r0.side', v: 'sell' }]);
  assert.equal(d['r0.side'].state, 'unklar');
  assert.deepEqual(d['r0.side'].cands.sort(), ['buy', 'sell']);
  assert.match(d['r0.side'].why, /mehrere/);
  // Kreuz auf dem Rand → unklar
  d = ev([{ key: 'r0.lim', v: '1', kind: 'edge' }]);
  assert.equal(d['r0.lim'].state, 'unklar');
  // ausgemalt = Korrektur: zählt nicht, das andere Kreuz gilt
  d = ev([{ key: 'r0.side', v: 'buy', kind: 'fill' }, { key: 'r0.side', v: 'sell' }]);
  assert.deepEqual([d['r0.side'].state, d['r0.side'].value, d['r0.side'].korr], ['ok', 'sell', ['buy']]);
  // nur ausgemalt → leer (mit Korrektur vermerkt)
  d = ev([{ key: 'r1.side', v: 'buy', kind: 'fill' }]);
  assert.deepEqual([d['r1.side'].state, d['r1.side'].korr], ['leer', ['buy']]);
  // winziger Strich → leer
  d = ev([{ key: 'r2.side', v: 'buy', kind: 'small' }]);
  assert.equal(d['r2.side'].state, 'leer');
  // Textmarker und Radierer über einem Kästchen: zählen nicht
  d = ev([{ key: 'r2.side', v: 'buy', tool: L.PEN.HIGHLIGHTER_2 }, { key: 'r2.side', v: 'sell', tool: L.PEN.ERASER }]);
  assert.equal(d['r2.side'].state, 'leer');
  // Stückzahl ohne Seite → offenes Feld; Menge unklar → Stückzahl offen
  const p = V.build(m, ev([Y.qtyMark('r0', 25), { key: 'r1.side', v: 'buy' }, { key: 'r1.qty', v: '5', kind: 'edge' }]));
  assert.deepEqual(p.find((x) => x.row === 'r0').open.map((o) => o.field), ['side']);
  assert.ok(p.find((x) => x.row === 'r1').open.some((o) => o.field === 'qty'));
});

test('Formulare: alle Arten mit Kopf-ID, Lage gespeichert, PDF mit Passermarken; Stimmzettel, Tipp-Bogen, Zeichnung erkannt', async () => {
  const { g, a } = await world();
  const synth = {
    zeichnung: { kind: 'zeichnung', id: 'ZS-ABCDE', rows: [{ key: 'r0', type: 'ipo', ipoId: 'ipo1', symbol: 'FJRD', name: 'Fjordwerk', lo: 10, hi: 12, offered: 1000, mine: 0, daysLeft: 2 }] },
    tippbogen: { kind: 'tippbogen', id: 'TB-ABCDE', rows: [{ key: 'r0', type: 'tip', qid: 'q1', text: 'Schließt der WIBO10 am Freitag über 9.500 Punkten?', options: [{ v: 'yes', l: 'Ja' }, { v: 'no', l: 'Nein' }] }] },
    stimmzettel: { kind: 'stimmzettel', id: 'SZ-ABCDE', rows: [{ key: 'r0', type: 'agm', agmId: 'hv1', symbol: 'KRMA', name: 'Karma AG', qty: 40, items: [{ key: 'div', n: 1, title: 'Dividende 1,20 € je Aktie' }, { key: 'board', n: 2, title: 'Entlastung des Vorstands' }] }] },
  };
  for (const kind of F.CHECK_KINDS) {
    let m;
    try { m = F.formModel(g, a, kind); } catch (e) {
      assert.equal(e.status, 404, `${kind}: verständlicher Hinweis statt leerem Formular`);
      m = { ...F.formModel(g, a, 'ordermappe'), ...synth[kind], title: F.FORM_KINDS[kind].title };
    }
    assert.match(m.id, F.FORM_ID_RE);
    assert.ok(F.formDocName(m).endsWith(m.id), 'ID im Dokumentnamen');
    const lay = F.formLayout(m, 'move');
    assert.ok(lay.pages >= 1);
    const { pdf } = await F.formPdf(m, { dev: 'move' });
    assert.ok(pdf.subarray(0, 5).toString() === '%PDF-' && pdf.length < 1_000_000, kind);
    // Kreuze in der jeweils ersten Option jeder Gruppe der ersten Zeile → Vorschlag ohne offene Teile (außer Stückzahl leer)
    if (!m.rows.length) continue;
    const row = m.rows[0].key;
    const marks = lay.groups.filter((gr) => gr.row === row).map((gr) => ({ key: gr.key, v: gr.opts[0].v }));
    const d = R.evaluate(R.readDoc(Y.synthRmdoc({ layout: lay, marks })), lay, { dev: 'move' }).decisions;
    const props = V.build(m, d);
    assert.equal(props.length, 1, kind);
    assert.equal(props[0].open.length, 0, `${kind}: ${JSON.stringify(props[0].open)}`);
  }
  const tm = F.formModel(g, a, 'tagebuch');
  assert.equal(tm.rows.length, F.DIARY_DAYS + 2);
  assert.ok((await F.tagebuchPdf(tm, { dev: 'move' })).pdf.length > 1000);
  // Gültigkeit: 3 Handelstage (Mi → Fr 23:59:59), über das Wochenende
  const wed = berlin(2026, 12, 16, 12, 0);
  assert.equal(new Date(F.tradingDeadline(wed, 'Europe/Berlin', 3)).toISOString(), '2026-12-18T22:59:59.000Z');
  const fri = berlin(2026, 12, 18, 12, 0);
  assert.ok(F.tradingDeadline(fri, 'Europe/Berlin', 3) > berlin(2026, 12, 22, 12, 0));
});

// ================================================================ Vorschläge
test('Vorschläge: idempotent, Änderung auf dem Gerät aktualisiert, nach Entscheidung neue Fassung, entfernte verworfen', () => {
  const m = orderModel();
  const lay = F.formLayout(m, 'move');
  const dec = (marks) => R.evaluate(R.readDoc(Y.synthRmdoc({ layout: lay, marks })), lay, { dev: 'move' }).decisions;
  const form = { id: m.id, proposals: [] };
  const d1 = dec([{ key: 'r0.side', v: 'buy' }, Y.qtyMark('r0', 5)]);
  assert.deepEqual(V.merge(form, V.build(m, d1), 1), { added: 1, changed: 0, dropped: 0 });
  assert.deepEqual(V.merge(form, V.build(m, d1), 2), { added: 0, changed: 0, dropped: 0 }, 'gleiche Kreuze: nichts Neues');
  assert.equal(form.proposals.length, 1);
  const d2 = dec([{ key: 'r0.side', v: 'buy' }, Y.qtyMark('r0', 10)]);
  assert.deepEqual(V.merge(form, V.build(m, d2), 3), { added: 0, changed: 1, dropped: 0 });
  assert.equal(form.proposals[0].values.qty, 10);
  assert.equal(form.proposals[0].id, `${m.id}.r0.1`);
  form.proposals[0].status = 'bestaetigt';
  const d3 = dec([{ key: 'r0.side', v: 'buy' }, Y.qtyMark('r0', 25)]);
  assert.deepEqual(V.merge(form, V.build(m, d3), 4), { added: 1, changed: 0, dropped: 0 });
  assert.equal(form.proposals[1].id, `${m.id}.r0.2`);
  assert.equal(V.merge(form, V.build(m, d3), 5).added, 0);
  assert.deepEqual(V.merge(form, [], 6), { added: 0, changed: 0, dropped: 1 });
  assert.equal(form.proposals[1].status, 'verworfen');
  assert.equal(form.proposals[0].status, 'bestaetigt', 'Entschiedenes bleibt');
  // Limitpreise: Kauf darunter, Verkauf darüber
  assert.ok(V.limitPrice(100, 'buy', '2') < 100 && V.limitPrice(100, 'sell', '2') > 100);
  // Angaben für unklare Teile nur aus der erlaubten Liste
  const pr = { type: 'order', values: { symbol: 'KRMA' }, open: [{ field: 'side', label: 'Kauf/Verkauf' }, { field: 'qty', label: 'Stückzahl' }] };
  assert.throws(() => V.resolve(pr, { side: 'buy' }), /Stückzahl/);
  assert.throws(() => V.resolve(pr, { side: 'hold', qty: 3 }), /Ungültige/);
  assert.throws(() => V.resolve(pr, { side: 'buy', qty: 1.5 }), /ganze Zahl/);
  assert.deepEqual(V.resolve(pr, { side: 'sell', qty: 3 }), { symbol: 'KRMA', side: 'sell', qty: 3 });
});

// ================================================================ Ende zu Ende
let W = null;
async function world() {
  if (W) return W;
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: berlin(2026, 12, 16, 11, 0) };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  a.watch = syms.slice(3, 6);
  a.positions[syms[0]] = { qty: 40, avgCost: g.stocks.get(syms[0]).last };
  W = { g, store, a, syms, clock };
  return W;
}

test('Ende zu Ende: Formular senden, auf dem Gerät ankreuzen, abholen → Vorschläge; erst Bestätigung handelt; doppelt abholen ohne Dubletten', { timeout: 120_000 }, async () => {
  const { g, store, a, clock } = await world();
  const cfg = { openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin' };
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  const logs = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(orig)) console[k] = (...x) => { logs.push(x.map(String).join(' ')); };
  const notes = [];
  const notify = g.notify.bind(g);
  g.notify = (pid, n) => { notes.push(n); return notify(pid, n); };
  let orders = 0;
  const place = g.placeOrder.bind(g);
  g.placeOrder = (...x) => { orders++; return place(...x); };
  try {
    assert.throws(() => rm.sendForm(a, 'ordermappe'), (e) => e.status === 409, 'erst koppeln');
    await rm.pair(a, 'abcd2345');
    assert.throws(() => rm.sendForm(a, 'gibtsnicht'), (e) => e.status === 400);
    const f = sendNew(rm, a, 'ordermappe');
    assert.equal(rm.backView(a).forms.find((x) => x.id === f.id).state, 'wartet');
    await rm.drain();
    const fr = rm.forms.get(f.id);
    assert.equal(fr.state, 'offen');
    const docPath = `/WiBoSim/Formulare/${fr.name}`;
    const cloud = JSON.parse(fs.readFileSync(`${env.RMAPI_FAKE_LOG}.cloud.json`, 'utf8')).docs.map((d) => d.path);
    assert.ok(cloud.includes(docPath), cloud.join(', '));
    // Zeilen: Depot zuerst, dann Merkliste
    assert.equal(fr.model.rows[0].held, 40);
    // ohne Änderung auf dem Gerät: Abholen findet nichts
    rm.fetchNow(a);
    assert.throws(() => rm.fetchNow(a), (e) => e.status === 429, 'gedrosselt');
    await rm.drain();
    assert.equal(rm.backView(a).proposals.length, 0);
    // auf dem Gerät: Kauf 25 Stück Limit 2 %, Verkauf (Depotwert) 1 Woche; dritte Zeile mit zwei Kreuzen
    const lay = fr.layout;
    const marks = [{ key: 'r0.side', v: 'sell' }, Y.qtyMark('r0', 10), { key: 'r0.val', v: 'woche' },
      { key: 'r1.side', v: 'buy' }, Y.qtyMark('r1', 25), { key: 'r1.lim', v: '2' },
      { key: 'r2.side', v: 'buy' }, { key: 'r2.side', v: 'sell' }, Y.qtyMark('r2', 5)];
    annotate(env, docPath, Y.synthRmdoc({ layout: lay, marks, grid: 'move' }));
    rm.enqueue(a.id, 'abholen', { free: true });
    await rm.drain();
    let v = rm.backView(a);
    assert.equal(v.proposals.length, 3, JSON.stringify(v.proposals.map((x) => x.text)));
    assert.equal(orders, 0, 'nichts ohne Bestätigung gehandelt');
    assert.equal(v.openCount, 3);
    const byRow = Object.fromEntries(v.proposals.map((x) => [x.row, x]));
    assert.equal(byRow.r0.status, 'offen');
    assert.equal(byRow.r2.status, 'unklar');
    assert.ok(byRow.r1.live.price > 0 && byRow.r1.live.cost > 0 && byRow.r1.live.limit < byRow.r1.live.price, 'Kurs, Kosten, Limit');
    assert.ok(notes.some((n) => /Vorschl/.test(n.title) && n.action?.rmBack), 'Posteingang mit Knopf');
    // noch einmal abholen (unverändert, dann gleich neu hochgeladen): keine Dubletten
    rm.enqueue(a.id, 'abholen', { free: true });
    await rm.drain();
    annotate(env, docPath, Y.synthRmdoc({ layout: lay, marks, grid: 'move' }));
    rm.enqueue(a.id, 'abholen', { free: true });
    await rm.drain();
    v = rm.backView(a);
    assert.equal(v.proposals.length, 3, 'keine doppelten Vorschläge');
    assert.ok(rm.stats.unveraendert >= 1);
    // unklarer Vorschlag: ohne Angabe abgelehnt, alle klaren bestätigen lässt ihn stehen
    assert.throws(() => rm.confirm(a, byRow.r2.id, {}), /wählen/);
    assert.equal(orders, 0);
    const all = rm.confirmAll(a);
    assert.equal(all.results.length, 2);
    assert.ok(all.results.every((x) => x.ok), JSON.stringify(all.results));
    assert.equal(orders, 2);
    assert.throws(() => rm.confirm(a, byRow.r0.id), (e) => e.status === 409, 'schon entschieden');
    rm.confirm(a, byRow.r2.id, { side: 'buy' });
    assert.equal(orders, 3);
    // Bestätigtes wird beim nächsten Abholen nicht erneut vorgeschlagen
    annotate(env, docPath, Y.synthRmdoc({ layout: lay, marks, grid: 'move' }));
    rm.enqueue(a.id, 'abholen', { free: true });
    await rm.drain();
    assert.equal(rm.backView(a).openCount, 0);
    assert.equal(orders, 3);
    // Verwerfen
    const f2 = sendNew(rm, a, 'ordermappe');
    await rm.drain();
    annotate(env, `/WiBoSim/Formulare/${f2.name}`, Y.synthRmdoc({ layout: f2.layout, marks: [{ key: 'r1.side', v: 'buy' }, Y.qtyMark('r1', 1)] }));
    rm.enqueue(a.id, 'abholen', { free: true });
    await rm.drain();
    const p2 = rm.backView(a).proposals.find((x) => x.form === f2.id);
    rm.reject(a, p2.id);
    assert.equal(rm.backView(a).proposals.find((x) => x.id === p2.id).status, 'verworfen');
    assert.equal(orders, 3);
    // fremder Spieler sieht und bestätigt nichts
    const b = (await g.register({ name: 'Bodo Fremd', password: 'GeheimesPasswort99!' })).player;
    assert.throws(() => rm.confirm(b, byRow.r1.id), (e) => e.status === 404);
    // Verfall nach 3 Handelstagen: Hinweis, Vorschläge hinfällig, Bestätigung abgelehnt
    const f3 = sendNew(rm, a, 'ordermappe');
    await rm.drain();
    annotate(env, `/WiBoSim/Formulare/${f3.name}`, Y.synthRmdoc({ layout: f3.layout, marks: [{ key: 'r1.side', v: 'buy' }, Y.qtyMark('r1', 5)] }));
    rm.enqueue(a.id, 'abholen', { free: true });
    await rm.drain();
    const p3 = rm.backView(a).proposals.find((x) => x.form === f3.id && x.status === 'offen');
    clock.t = f3.expires + 60_000;
    rm.tick(clock.t);
    assert.equal(rm.forms.get(f3.id).state, 'verfallen');
    assert.ok(notes.some((n) => /verfallen/.test(n.title) && /ausgeführt wurde nichts/.test(n.text)));
    assert.throws(() => rm.confirm(a, p3.id), (e) => e.status === 409);
    assert.equal(orders, 3);
    // zyklisch: ohne offenes Formular kein Abholen
    const calls = rm.stats.abgeholt;
    rm.tick(clock.t + 3_600_000);
    await rm.drain();
    assert.equal(rm.stats.abgeholt, calls);
    // Geheimnisse nirgends
    const all3 = JSON.stringify([rm.backView(a), rm.adminView(), rm.view(a), logs, rm.diary(a)]);
    assert.ok(!all3.includes(TOKEN.slice(-20)) && !all3.includes(KEY.slice(-16)), 'kein Token, kein Schlüssel');
    assert.ok(rm.adminView().formulare.verfallen >= 1);
  } finally {
    Object.assign(console, orig);
    g.notify = notify; g.placeOrder = place;
    clock.t = berlin(2026, 12, 16, 11, 0);
  }
});

test('Tagebuch: Vorlage und eigenes Notizbuch als SVG, Datumssuche, nur neue oder geänderte Seiten; Namen und Größe geprüft', { timeout: 120_000 }, async () => {
  const { g, store, a, clock } = await world();
  clock.t = berlin(2026, 12, 16, 11, 0);
  const cfg = { openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin' };
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  const f = sendNew(rm, a, 'tagebuch');
  assert.throws(() => rm.sendForm(a, 'tagebuch'), (e) => e.status === 409, 'Vorlage von heute schon unterwegs');
  await rm.drain();
  assert.equal(f.state, 'offen');
  // auf Seite 1 (erster Handelstag) und 3 schreiben
  const lay = { W: F.diaryGuides('move').W, pages: f.model.rows.length, groups: [] };
  const scribble = (y) => [[60, y], [120, y + 8], [180, y], [240, y + 10]];
  const doc = Y.synthRmdoc({ layout: lay, extra: [{ p: 0, pts: scribble(200) }, { p: 2, pts: scribble(300) }, { p: 2, pts: scribble(340) }] });
  annotate(env, `/WiBoSim/Tagebuch/${f.name}`, doc);
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  let d = rm.diary(a);
  assert.equal(d.pages.length, 2);
  for (const pg of d.pages) {
    assert.match(pg.svg, /^<svg[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
    assert.ok(!/<script|on\w+=|href=/i.test(pg.svg), 'SVG ohne Skript und Verweise');
    assert.match(pg.date, /^\d{4}-\d{2}-\d{2}$/);
  }
  const day = f.model.rows[0].date;
  assert.equal(rm.diary(a, { q: day }).pages.length, 1);
  assert.equal(rm.diary(a, { q: day.slice(0, 7) }).pages.length >= 1, true);
  assert.equal(rm.diary(a, { q: '1999-01' }).pages.length, 0);
  assert.equal(rm.diary(a, { q: "'; DROP TABLE x" }).q, '', 'Suche nur nach Datum');
  // unverändert erneut: keine neuen Seiten; eine Seite geändert: genau eine
  annotate(env, `/WiBoSim/Tagebuch/${f.name}`, doc);
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  assert.equal(rm.backView(a).fetch.last.pages, 0);
  annotate(env, `/WiBoSim/Tagebuch/${f.name}`, Y.synthRmdoc({ layout: lay, extra: [{ p: 0, pts: scribble(200) }, { p: 0, pts: scribble(260) }, { p: 2, pts: scribble(300) }, { p: 2, pts: scribble(340) }] }));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  assert.equal(rm.backView(a).fetch.last.pages, 1);
  // eigenes Notizbuch im Unterordner; Name mit Rücksprung wird nicht geholt
  ensureFolder(env, '/WiBoSim/Tagebuch');
  const nb = Y.synthRmdoc({ layout: { W: 400, pages: 1, groups: [] }, extra: [{ p: 0, pts: scribble(100) }], legacy: false });
  annotate(env, '/WiBoSim/Tagebuch/Notizen Dezember', nb);
  annotate(env, '/WiBoSim/Tagebuch/..', nb);
  annotate(env, '/WiBoSim/Tagebuch/<script>', nb);
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  d = rm.diary(a);
  assert.ok(d.pages.some((x) => x.doc === 'Notizen Dezember'));
  assert.ok(!d.pages.some((x) => /script|\.\./.test(x.doc)));
  // zu großes Dokument (über 20 MB): nicht gelesen, Fehler am Formular
  const f2 = sendNew(rm, a, 'ordermappe');
  await rm.drain();
  annotate(env, `/WiBoSim/Formulare/${f2.name}`, Buffer.alloc(21 * 1024 * 1024));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  assert.match(rm.forms.get(f2.id).err?.text ?? '', /zu groß/);
  // kaputtes Dokument: Fehler am Formular, kein Absturz
  annotate(env, `/WiBoSim/Formulare/${f2.name}`, Buffer.from('PK\x03\x04 kaputt'));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  assert.match(rm.forms.get(f2.id).err?.text ?? '', /nicht lesbar/);
  assert.equal(rm.backView(a).forms.find((x) => x.id === f2.id).state, 'offen');
  // Entkoppeln löscht Formulare und Tagebuch
  rm.unpair(a);
  assert.equal(rm.diary(a).pages.length, 0);
  assert.equal(rm.backView(a).forms.length, 0);
});

test('readDoc: Seitenreihenfolge (eingefügte Seite, altes Format), zu viele Seiten, Seitenliste kaputt', () => {
  const lay = F.formLayout(orderModel(), 'move');
  const ins = R.readDoc(Y.synthRmdoc({ layout: lay, marks: [{ key: 'r0.side', v: 'buy' }], insertBlank: true }));
  assert.deepEqual(ins.pages.map((p) => p.pdf), [0, null, ...Array.from({ length: lay.pages - 1 }, (_, i) => i + 1)]);
  const leg = R.readDoc(Y.synthRmdoc({ layout: lay, marks: [{ key: 'r0.side', v: 'buy' }], legacy: true }));
  assert.deepEqual(leg.pages.map((p) => p.pdf), Array.from({ length: lay.pages }, (_, i) => i));
  assert.equal(R.evaluate(leg, lay).decisions['r0.side'].value, 'buy');
  assert.throws(() => R.readDoc(Y.synthRmdoc({ layout: { ...lay, pages: 50 } }), { maxPages: 40 }), R.DocError);
  assert.throws(() => R.readDoc(zipStore([{ name: 'x.content', data: '{kaputt' }])), R.DocError);
  assert.throws(() => R.readDoc(zipStore([{ name: 'x.metadata', data: '{}' }])), R.DocError);
  // Seiten-ID mit Rücksprung wird ignoriert
  const evil = zipStore([{ name: 'x.content', data: JSON.stringify({ cPages: { pages: [{ id: '../../etc', idx: { value: 'ba' } }] } }) }]);
  assert.equal(R.readDoc(evil).pages.length, 0);
  // SVG: Größenlimit und Titel maskiert
  const svg = R.pageSvg([{ tool: 2, color: 0, n: 2, xy: new Float32Array([0, 0, 10, 10]), w: new Float32Array([2, 2]) }], { w: 300, h: 400, c: { pageW: 300, s: 0.3 }, title: '<b>&"' });
  assert.ok(!svg.includes('<b>'));
});
