// reMarkable, Schritt 4: Formulare im einheitlichen Raster (gleich große Kästchen auf denselben Spalten, Stückzahl nur
// über feste Mengen und „alle“), Erkennung bei kleinen Kästchen (große Kreuze, Nachbarzeilen, Ausmalen), ältere
// gespeicherte Formulare mit Ziffernzeilen weiter auswertbar; Formulare des Tages mit der Morgenausgabe (eine Sendung,
// eigene Dokumente, Vortag nach Erledigt), Abholen zu festen Zeiten, Unterordner auf dem Gerät und einmalige Umstellung
// der flachen Ablage (rmapi mv, fehlertolerant) – Ende zu Ende mit dem Ersatzprogramm für rmapi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm4-'));
const SRC = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(SRC, '..', 'test', 'fake-rmapi.mjs');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const S = await import('./remarkable/service.js');
const R = await import('./remarkable/rueck.js');
const F = await import('./remarkable/formulare.js');
const V = await import('./remarkable/vorschlaege.js');
const P = await import('./remarkable/pdf.js');
const Y = await import('../test/rmsynth.js');

settings.news.enabled = false;
Object.assign(settings.game, { firmInsideEvents: false });
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm4t-'));
const envFor = (extra = {}) => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'), ...extra,
});
const fakeFetch = () => async () => new Response(TOKEN, { status: 200 });
const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const tinyZip = Buffer.from('PK\x03\x04 kleines Ersatz-EPUB', 'latin1');
const stub = async (p, kind, dev, key) => ({ pdf: kind === 'handbuch' ? tinyZip : tinyPdf, name: S.docName[kind](key) });
const berlin = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 1, mm);   // Dezember: UTC+1
const cfg = { openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin' };
const cloudFile = (env) => `${env.RMAPI_FAKE_LOG}.cloud.json`;
const cloud = (env) => { try { return JSON.parse(fs.readFileSync(cloudFile(env), 'utf8')).docs; } catch { return []; } };
const calls = (env) => { try { return fs.readFileSync(env.RMAPI_FAKE_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } };
/** Ersatz-Cloud: Dokument auf dem „Gerät“ beschriften (get liefert es dann) und als geändert markieren */
function annotate(env, docPath, buf) {
  const dir = `${env.RMAPI_FAKE_LOG}.docs`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${path.basename(docPath)}.rmdoc`), buf);
  const c = JSON.parse(fs.readFileSync(cloudFile(env), 'utf8'));
  const d = c.docs.find((x) => x.path === docPath);
  assert.ok(d, `${docPath} liegt nicht in der Cloud: ${c.docs.map((x) => x.path).join(', ')}`);
  d.v = (d.v ?? 1) + 1;
  d.t = (d.t ?? Date.now()) + 1000;
  fs.writeFileSync(cloudFile(env), JSON.stringify(c));
}
const model = (rows, kind = 'ordermappe') => ({ kind, id: 'OM-7K3QX', title: 'Ordermappe', created: 'x', createdKey: '2026-12-16', valid: 'y', expires: Infinity, player: 'Rita', rows });
const orders = (n, held = (i) => (i % 2 ? 0 : 40)) => Array.from({ length: n }, (_, i) => ({ key: `r${i}`, type: 'order', symbol: `S${i}`, name: `Wert ${i}`, ref: 10 + i, held: held(i) }));

async function world(t0 = berlin(2026, 12, 16, 8, 0)) {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: t0 };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock').map((s) => s.symbol);
  a.watch = syms.slice(3, 6);
  a.positions[syms[0]] = { qty: 40, avgCost: g.stocks.get(syms[0]).last };
  return { g, store, a, syms, clock };
}

// ================================================================ Raster
test('Raster: gleich große Kästchen auf denselben Spalten, feste Mengen statt Ziffern, 5 Werte je Seite auf dem Move', async () => {
  for (const dev of ['move', 'pro', 'rm2']) {
    const G = F.geometry(dev);
    const lay = F.formLayout(model(orders(10)), dev);
    assert.equal(lay.v, F.LAYOUT_V);
    const opts = lay.groups.flatMap((g) => g.opts);
    // alle Kästchen gleich groß, nur auf Spaltenanfängen des Rasters
    assert.ok(opts.every((o) => o.w === lay.b && o.h === lay.b), dev);
    const cols = Array.from({ length: G.n }, (_, i) => Math.round((G.x0 + i * G.cw) * 10) / 10);
    for (const o of opts) assert.ok(cols.includes(o.x), `${dev}: ${o.v} bei x = ${o.x} nicht im Raster`);
    // Kauf/Verkauf und heute/1 Woche in denselben Spalten; keine Ziffernzeilen mehr
    const side = lay.groups.find((g) => g.key === 'r0.side').opts.map((o) => o.x), val = lay.groups.find((g) => g.key === 'r0.val').opts.map((o) => o.x);
    assert.deepEqual(side, val, `${dev}: Kauf/Verkauf über heute/1 Woche`);
    assert.ok(!lay.groups.some((g) => /\.q\d$/.test(g.key)), 'keine Ziffernzeilen');
    // Mengen: 1 … 1000, „alle“ nur mit Depotbestand
    assert.deepEqual(lay.groups.find((g) => g.key === 'r0.qty').opts.map((o) => o.v), [...F.QTY_STEPS.map(String), 'alle']);
    assert.deepEqual(lay.groups.find((g) => g.key === 'r1.qty').opts.map((o) => o.v), F.QTY_STEPS.map(String));
    // Abstand Kästchen zu Kästchen in Zeilen mindestens 4 pt
    for (const p of new Set(opts.map((o) => o.p))) {
      const on = opts.filter((o) => o.p === p);
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
        const a = on[i], b = on[j];
        const gx = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w)), gy = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
        assert.ok(Math.max(gx, gy) >= 4, `${dev}: Abstand ${a.v}/${b.v}`);
      }
    }
    const perPage = {};
    for (const bl of lay.blocks) perPage[bl.p] = (perPage[bl.p] ?? 0) + 1;
    if (dev === 'move') {
      assert.equal(lay.b, 12);
      assert.deepEqual(perPage, { 0: 5, 1: 5 }, 'Move: 5 Werte je Seite');
    } else assert.ok(perPage[0] >= (dev === 'pro' ? 7 : 5), `${dev}: ${JSON.stringify(perPage)}`);
  }
  // Zeichnungsschein: feste Mengen und „streichen“ in einer Gruppe; Stimmzettel ohne Beschriftung neben den Kästchen
  const zs = F.formLayout({ kind: 'zeichnung', rows: [{ key: 'r0', type: 'ipo', symbol: 'X', name: 'X', lo: 1, hi: 2, daysLeft: 1 }] }, 'move');
  assert.deepEqual(zs.groups.map((g) => g.key), ['r0.qty']);
  assert.deepEqual(zs.groups[0].opts.at(-1).v, '0');
  const sz = F.formLayout({ kind: 'stimmzettel', rows: [{ key: 'r0', type: 'agm', symbol: 'X', name: 'X', qty: 1, items: [{ key: 'a', n: 1, title: 'Dividende' }] }] }, 'move');
  assert.ok(sz.groups[0].cap && sz.caps.length === 3);
  if (await P.pdfReady()) for (const dev of ['move', 'pro']) assert.equal((await F.formPdf(model(orders(10)), { dev })).pages, dev === 'move' ? 2 : 2);
});

// ================================================================ Erkennung kleiner Kästchen
test('Erkennung bei kleinen Kästchen: großes Kreuz stört die Nachbarzeile nicht, Ausmalen nach Bedeckung, mehrere Mengen unklar', () => {
  const m = model(orders(3, () => 40));
  for (const dev of ['move', 'pro']) {
    const lay = F.formLayout(m, dev);
    const ev = (marks) => R.evaluate(R.readDoc(Y.synthRmdoc({ layout: lay, marks, grid: dev })), lay, { dev }).decisions;
    // Kreuze 1,5-mal so groß wie das Kästchen in übereinanderliegenden Zeilen (Verkauf, 100, 1 Woche)
    let d = ev([{ key: 'r0.side', v: 'sell', kind: 'big' }, Y.qtyMark('r0', 100, { kind: 'big' }), { key: 'r0.val', v: 'woche', kind: 'big' }]);
    assert.deepEqual([d['r0.side'].value, d['r0.qty'].value, d['r0.val'].value], ['sell', '100', 'woche'], dev);
    assert.equal(d['r0.lim'].state, 'leer', `${dev}: Nachbar bleibt leer`);
    // nachgezogenes Kreuz (doppelt) ist kein Ausmalen; ausgemalt ist Korrektur
    d = ev([{ key: 'r1.side', v: 'buy' }, { key: 'r1.side', v: 'buy', off: [0.5, 0.5] }, { key: 'r1.side', v: 'buy', off: [-0.5, 0.3] }]);
    assert.deepEqual([d['r1.side'].state, d['r1.side'].value], ['ok', 'buy'], `${dev}: dreifach nachgezogen`);
    d = ev([{ key: 'r1.qty', v: '5', kind: 'fill' }, Y.qtyMark('r1', 10)]);
    assert.deepEqual([d['r1.qty'].value, d['r1.qty'].korr], ['10', ['5']]);
    // zwei Mengen → unklar mit beiden
    d = ev([{ key: 'r2.side', v: 'buy' }, Y.qtyMark('r2', 10), Y.qtyMark('r2', 25)]);
    assert.equal(d['r2.qty'].state, 'unklar');
    const pr = V.build(m, d).find((x) => x.row === 'r2');
    assert.match(pr.open.find((o) => o.field === 'qty').why, /mehrere Kreuze: (10, 25|25, 10)/);
  }
  // Boxzustand: Bedeckung entscheidet, nicht die Menge allein
  assert.equal(R.boxState({ inner: 60, box: 70, ring: 0, cov: 9 }, 13), 'x', 'dichtes Kreuz ist kein Ausmalen');
  assert.equal(R.boxState({ inner: 40, box: 45, ring: 2, cov: 15 }, 13), 'k');
  assert.equal(R.boxState({ inner: 40, box: 80, ring: 2 }, 13), 'k', 'ohne Bedeckung: frühere Regel');
});

test('„alle“: Verkauf des ganzen Bestands (beim Bestätigen), beim Kauf unklar; Zeichnung streichen über die Mengen', () => {
  const m = model(orders(1, () => 40));
  const lay = F.formLayout(m, 'move');
  const ev = (marks) => V.build(m, R.evaluate(R.readDoc(Y.synthRmdoc({ layout: lay, marks })), lay).decisions)[0];
  const sell = ev([{ key: 'r0.side', v: 'sell' }, Y.qtyMark('r0', 'alle')]);
  assert.deepEqual([sell.values.all, sell.values.qty, sell.open.length], [true, 40, 0]);
  assert.match(V.summary({ type: 'order', values: sell.values }), /^Verkauf alle \(40\) × S0/);
  const buy = ev([{ key: 'r0.side', v: 'buy' }, Y.qtyMark('r0', 'alle')]);
  assert.match(buy.open.find((o) => o.field === 'qty').why, /nur beim Verkauf/);
  // Angabe beim Bestätigen ersetzt „alle“
  assert.equal(V.resolve(buy, { qty: 7 }).qty, 7);
  assert.equal(V.resolve(buy, { qty: 7 }).all, undefined);
  // Ausführen: aktueller Bestand gilt
  const placed = [];
  const g = { stocks: new Map([['S0', { last: 10 }]]), placeOrder: (p, o) => { placed.push(o); return { status: 'open' }; }, clock: { now: () => 0 } };
  V.execute(g, { id: 'p', positions: { S0: { qty: 25 } } }, { id: 'x', type: 'order', values: sell.values, open: [] });
  assert.deepEqual([placed[0].side, placed[0].qty], ['sell', 25]);
  assert.throws(() => V.execute(g, { id: 'p', positions: {} }, { id: 'y', type: 'order', values: sell.values, open: [] }), /Kein Bestand/);
  // Zeichnungsschein: „streichen“ = 0 Stück, Menge = Zeichnung
  const zm = { kind: 'zeichnung', rows: [{ key: 'r0', type: 'ipo', ipoId: 'i1', symbol: 'X', name: 'X', lo: 1, hi: 2, daysLeft: 1 }] };
  const zl = F.formLayout(zm, 'move');
  const zb = (marks) => V.build(zm, R.evaluate(R.readDoc(Y.synthRmdoc({ layout: zl, marks })), zl).decisions)[0];
  assert.deepEqual([zb([Y.qtyMark('r0', 0)]).values.qty, zb([Y.qtyMark('r0', 250)]).values.qty], [0, 250]);
  assert.equal(zb([Y.qtyMark('r0', 0), Y.qtyMark('r0', 50)]).open[0].field, 'qty');
});

test('Ältere gespeicherte Formulare (Ziffernzeilen, Version 0.193) werden weiter ausgewertet und gesetzt', async () => {
  const fx = JSON.parse(fs.readFileSync(path.join(SRC, '..', 'test', 'fixtures', 'rmform-v1.json'), 'utf8'));
  assert.ok(fx.forms.length >= 4);
  for (const { dev, model: m, layout } of fx.forms) {
    assert.equal(layout.v, undefined, 'Fassung 1 ohne Kennung');
    assert.ok(layout.groups.some((g) => /\.q3$/.test(g.key)), 'Ziffernzeilen');
    const marks = m.kind === 'ordermappe'
      ? [{ key: 'r0.side', v: 'buy' }, ...Y.qtyMarks('r0', 1205), { key: 'r0.lim', v: '2' }, { key: 'r1.side', v: 'sell', kind: 'fill' }, { key: 'r1.side', v: 'buy' }, ...Y.qtyMarks('r1', 30)]
      : [...Y.qtyMarks('r0', 340)];
    const ev = R.evaluate(R.readDoc(Y.synthRmdoc({ layout, marks, grid: dev })), layout, { dev });
    const props = V.build(m, ev.decisions);
    if (m.kind === 'ordermappe') {
      assert.deepEqual(props.map((x) => [x.values.side, x.values.qty, x.open.length]), [['buy', 1205, 0], ['buy', 30, 0]], dev);
      assert.deepEqual(ev.decisions['r1.side'].korr, ['sell'], `${dev}: Korrektur auch bei großen Kästchen`);
    } else assert.equal(props[0].values.qty, 340, dev);
    if (await P.pdfReady()) {
      const r = await F.formPdf({ ...m, layout }, { dev });
      assert.equal(r.pages, layout.pages, `${dev}: ältere Lage setzbar (neuer Versuch nach einem Update)`);
    }
  }
});

// ================================================================ Formulare des Tages, Ordner, Abholen
test('Formulare des Tages: mit der Morgenausgabe, eigene Dokumente, eine Sendung; Vortag nach Erledigt, Vorschläge bleiben', { timeout: 120_000 }, async () => {
  const { g, store, a, clock } = await world();
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  assert.equal(rm.view(a).prefs.formulare.on, true, 'neue Kopplung: eingeschaltet');
  rm.setPrefs(a, { hv: { on: false }, prospekt: { on: false } });   // nur Morgenausgabe und Formulare in diesem Test
  // Mittwoch 08:30: Morgenausgabe und Formulare des Tages
  clock.t = berlin(2026, 12, 16, 8, 30);
  rm.tick(clock.t);
  assert.deepEqual([rm.busy?.kind, ...rm.queue.map((j) => j.kind)], ['kurier', 'formulare'], 'Morgenausgabe läuft, Formulare danach');
  assert.equal(rm.view(a).daily.used, 1, 'ein Durchgang = eine Sendung');
  await rm.drain();
  const mine = () => [...rm.forms.values()].filter((f) => f.pid === a.id);
  const day1 = mine().filter((f) => f.auto);
  assert.ok(day1.some((f) => f.kind === 'ordermappe'), 'Ordermappe dabei');
  assert.ok(day1.every((f) => f.state === 'offen' && f.dir === 'Formulare' && f.layout.v === F.LAYOUT_V));
  assert.ok(!day1.some((f) => f.kind === 'zeichnung') || g.ipo?.pending?.some((x) => x.status === 'signup'), 'Zeichnungsschein nur bei laufendem Börsengang');
  const paths = cloud(env).map((d) => d.path);
  for (const f of day1) assert.ok(paths.includes(`/WiBoSim/Formulare/${f.name}`), `${f.name} als eigenes Dokument`);
  assert.ok(paths.includes('/WiBoSim/Zeitung/Wiborischer Kurier 2026-12-16'));
  assert.equal(rm.recs.get(a.id).last.formulare, '2026-12-16');
  rm.tick(berlin(2026, 12, 16, 8, 31));
  assert.equal(rm.queue.filter((j) => j.kind === 'formulare').length, 0, 'einmal je Tag');
  // auf dem Gerät ankreuzen (Ordermappe vom Mittwoch)
  const om1 = day1.find((f) => f.kind === 'ordermappe');
  annotate(env, `/WiBoSim/Formulare/${om1.name}`, Y.synthRmdoc({ layout: om1.layout, marks: [{ key: 'r0.side', v: 'sell' }, Y.qtyMark('r0', 'alle')] }));
  // Donnerstag 08:30: erst abholen, dann neue Formulare, der Mittwoch wird vom Gerät entfernt (Vorgabe „entfernen“)
  clock.t = berlin(2026, 12, 17, 8, 30);
  rm.tick(clock.t);
  await rm.drain();
  assert.equal(om1.state, 'erledigt');
  assert.equal(om1.dir, null);
  assert.ok(om1.removedAt);
  const p2 = cloud(env).map((d) => d.path);
  assert.ok(!p2.includes(`/WiBoSim/Formulare/Erledigt/${om1.name}`) && !p2.includes(`/WiBoSim/Formulare/${om1.name}`), p2.join(', '));
  const v = rm.backView(a);
  const pr = v.proposals.find((x) => x.form === om1.id);
  assert.ok(pr && pr.live, 'Vorschlag vom Vortag erkannt und bestätigbar');
  assert.match(pr.text, /Verkauf alle \(40\)/);
  assert.ok(mine().some((f) => f.auto && f.kind === 'ordermappe' && f.model.createdKey === '2026-12-17' && f.state === 'offen'));
  rm.confirm(a, pr.id);
  assert.equal(rm.backView(a).proposals.find((x) => x.id === pr.id).status, 'bestaetigt');
  // Wochenende: nichts
  rm.tick(berlin(2026, 12, 19, 8, 30));
  assert.equal(rm.queue.filter((j) => j.kind === 'formulare').length, 0);
  // bestehende Kopplung ohne Einstellung: aus (niemand wird überrascht); einschalten über die Einstellungen
  delete rm.recs.get(a.id).prefs.formulare;
  assert.equal(rm.view(a).prefs.formulare.on, false);
  rm.setPrefs(a, { formulare: { on: true } });
  assert.equal(rm.view(a).prefs.formulare.on, true);
  assert.equal(rm.adminView().formulareTaeglich, 1);
  // Geheimnisse nirgends
  assert.ok(!JSON.stringify([rm.backView(a), rm.adminView(), rm.view(a)]).includes(TOKEN.slice(-20)));
  await rm.drain();
  store.close?.();
});

test('Abholen zu festen Zeiten an Handelstagen (vor der Eröffnung, mittags, vor Schluss), nicht doppelt', async () => {
  const { g, store, a } = await world();
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { formulare: { on: false }, kurier: { on: false }, wochenbericht: { on: false } });
  rm.pump = () => null;   // nur einreihen, nicht ausführen
  assert.deepEqual(rm.fetchSlots(), [8 * 60 + 50, 12 * 60, 17 * 60]);
  assert.deepEqual(rm.backView(a).auto.slots, ['08:50', '12:00', '17:00']);
  // ein offenes Formular, zuletzt vor einer Stunde abgeholt, Abstand des Takts gerade groß (2 Stunden)
  const f = { id: 'OM-ABCDE', pid: a.id, kind: 'ordermappe', name: 'Ordermappe 2026-12-16 OM-ABCDE', state: 'offen', dir: 'Formulare', created: 0, expires: berlin(2026, 12, 18, 23, 59), model: { id: 'OM-ABCDE', rows: [] }, layout: { pages: 1, groups: [] }, proposals: [] };
  rm.forms.set(f.id, f);
  const rec = rm.recs.get(a.id);
  const at = (hh, mm) => berlin(2026, 12, 16, hh, mm);
  rec.back = { gap: S.FETCH_MAX_MS, at: at(7, 55) };
  rm.tick(at(8, 49));
  assert.equal(rm.queue.length, 0, 'vor dem Termin nichts');
  rm.tick(at(8, 50));
  assert.deepEqual(rm.queue.map((j) => j.kind), ['abholen']);
  rm.tick(at(8, 51));
  assert.equal(rm.queue.length, 1, 'nicht doppelt eingereiht');
  rm.queue.length = 0;
  rec.back.at = at(8, 52);   // gerade abgeholt
  rm.tick(at(8, 55));
  assert.equal(rm.queue.length, 0);
  // mittags: kurz vorher (11:55) abgeholt → Termin entfällt; sonst fällig
  rec.back.at = at(11, 55);
  rm.tick(at(12, 0));
  assert.equal(rm.queue.length, 0, 'gerade erst abgeholt');
  rec.back.at = at(11, 0);
  rm.tick(at(12, 1));
  assert.equal(rm.queue.length, 1);
  rm.queue.length = 0;
  rec.back.at = at(16, 0);
  rm.tick(at(17, 0));
  assert.equal(rm.queue.length, 1, '30 Minuten vor Schluss');
  rm.queue.length = 0;
  // Samstag: keine festen Termine (nur der Takt)
  rec.back = { gap: S.FETCH_MAX_MS, at: berlin(2026, 12, 19, 11, 0) };
  rm.tick(berlin(2026, 12, 19, 12, 0));
  assert.equal(rm.queue.filter((j) => j.kind === 'abholen').length, 0);
  assert.deepEqual(rm.queue.map((j) => j.kind), ['aufraeumen'], 'Formular inzwischen verfallen: gleich wegräumen');
  assert.ok(rm.stats.abholTermine >= 3);
  store.close?.();
});

test('Ordner auf dem Gerät: einmalige Umstellung der flachen Ablage (mv), Formulare je Zustand, Abholen auch am alten Ort, fehlertolerant', { timeout: 120_000 }, async () => {
  const { g, store, a, clock } = await world(berlin(2026, 12, 16, 11, 0));
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { formulare: { on: false } });
  // Stand wie vor der Umstellung: ein offenes und ein verfallenes Formular flach in /WiBoSim, dazu Unterlagen und Fremdes
  const lay = F.formLayout(model(orders(2)), 'move');
  const mk = (id, state, day) => ({ id, pid: a.id, kind: 'ordermappe', name: `Ordermappe ${day} ${id}`, dev: 'move', state, created: 1, expires: berlin(2026, 12, 18, 23, 59), model: { ...model(orders(2)), id }, layout: lay, proposals: [] });
  const open = mk('OM-AAAAA', 'offen', '2026-12-16'), old = mk('OM-BBBBB', 'verfallen', '2026-12-10');
  rm.forms.set(open.id, open); rm.forms.set(old.id, old);
  const flat = ['Wiborischer Kurier 2026-12-15', 'Wochenplan 2026-KW51', 'Analystenmappe KRMA 2026-12-14', 'HV-Einladung KRMA 2026-12-11', 'WiBoSim Handbuch', open.name, old.name, 'WiBoSim Tagebuch 2026-12-01', 'Meine Notizen'];
  const docs = [{ path: '/WiBoSim', type: 'CollectionType' }, { path: '/WiBoSim/Tagebuch', type: 'CollectionType' }, ...flat.map((n) => ({ path: `/WiBoSim/${n}`, type: 'DocumentType', t: 1 }))];
  fs.writeFileSync(cloudFile(env), JSON.stringify({ docs }));
  // erster Auftrag: mv scheitert (Cloud gestört) → nichts verloren, Merker gesetzt, Abholen findet das offene Formular am alten Ort
  const envFail = { ...env, RMAPI_FAKE_MODE: 'mvfail' };
  rm.env = envFail;
  annotate(env, `/WiBoSim/${open.name}`, Y.synthRmdoc({ layout: lay, marks: [{ key: 'r0.side', v: 'buy' }, Y.qtyMark('r0', 50)] }));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  const rec = rm.recs.get(a.id);
  assert.deepEqual([rec.dirs.v, rec.dirs.moved, rec.dirs.failed], [1, 0, 8], JSON.stringify(rec.dirs));
  assert.equal(open.dir, '');
  assert.equal(rm.backView(a).proposals.filter((x) => x.form === open.id).length, 1, 'am alten Ort abgeholt');
  assert.ok(cloud(env).some((d) => d.path === `/WiBoSim/${open.name}`));
  // zweite Kopplung (neuer Merker): Umstellung klappt
  rm.env = env;
  delete rec.dirs;
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  const paths = cloud(env).map((d) => d.path);
  for (const p of ['/WiBoSim/Zeitung/Wiborischer Kurier 2026-12-15', '/WiBoSim/Zeitung/Wochenplan 2026-KW51', '/WiBoSim/Mappen/Analystenmappe KRMA 2026-12-14', '/WiBoSim/Mappen/HV-Einladung KRMA 2026-12-11',
    '/WiBoSim/Handbuch/WiBoSim Handbuch', `/WiBoSim/Formulare/${open.name}`, `/WiBoSim/Formulare/Erledigt/${old.name}`, '/WiBoSim/Tagebuch/WiBoSim Tagebuch 2026-12-01', '/WiBoSim/Meine Notizen']) assert.ok(paths.includes(p), `${p} fehlt: ${paths.join(', ')}`);
  assert.deepEqual([rec.dirs.moved, rec.dirs.failed], [8, 0]);
  assert.deepEqual([open.dir, old.dir], ['Formulare', 'Formulare/Erledigt']);
  // die Vorlage im Tagebuch-Ordner gilt nicht als eigenes Notizbuch
  assert.ok(!rm.diary(a).pages.some((x) => /^WiBoSim Tagebuch/.test(x.doc)));
  // kein zweites Mal umstellen
  const before = calls(env).filter((c) => c.args[0] === 'mv').length;
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  assert.equal(calls(env).filter((c) => c.args[0] === 'mv').length, before);
  // Abholen jetzt im Ordner Formulare: Änderung wird gefunden
  annotate(env, `/WiBoSim/Formulare/${open.name}`, Y.synthRmdoc({ layout: lay, marks: [{ key: 'r0.side', v: 'buy' }, Y.qtyMark('r0', 100)] }));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  assert.equal(rm.backView(a).proposals.find((x) => x.form === open.id && x.status === 'offen').values.qty, 100);
  // Verfall mit Einstellung „verschieben“: gleich ein eigener Auftrag nach Erledigt
  rm.setPrefs(a, { abgelaufen: { mode: 'verschieben' } });
  clock.t = open.expires + 60_000;
  rm.tick(clock.t);
  assert.equal(open.state, 'verfallen');
  assert.ok([rm.busy?.kind, ...rm.queue.map((j) => j.kind)].includes('aufraeumen'));
  await rm.drain();
  assert.equal(open.dir, 'Formulare/Erledigt');
  rm.send(a, { kind: 'handbuch' });
  await rm.drain();
  assert.equal(open.dir, 'Formulare/Erledigt');
  assert.ok(cloud(env).some((d) => d.path === `/WiBoSim/Formulare/Erledigt/${open.name}`));
  assert.ok(cloud(env).some((d) => d.path === '/WiBoSim/Handbuch/WiBoSim Handbuch'));
  assert.ok(rm.view(a).sorted);
  assert.equal(rm.adminView().ordnerUmgestellt, 1);
  store.close?.();
});
