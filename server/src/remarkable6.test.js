// reMarkable, Schritt 5: Analystenmappe mit Ankreuzseite (Merkliste, Kursalarm, „morgen in die Ordermappe“) im
// einheitlichen Raster – gesendet nach WiBoSim/Mappen, dort abgeholt, Kreuze → Vorschläge → Bestätigung im Spiel über die
// normalen Spielfunktionen (Merkliste, Kursalarm), fremde Spieler können nicht bestätigen; Vormerkung für die nächste
// Ordermappe. Dazu der Wochenbericht mit „Deine Woche in Notizen“ (Tagebuchseiten der Woche, nur wenn es welche gibt)
// und die Wochenansicht des Tagebuchs im Spiel (public/js/rmweek.js). Ende zu Ende mit dem Ersatzprogramm für rmapi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pdfText } from '../test/pdftext.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm5-'));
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
const D = await import('./remarkable/docs.js');
const M = await import('./remarkable/mappen.js');
const N = await import('./remarkable/wochennotizen.js');
const W = await import('../public/js/rmweek.js');
const Y = await import('../test/rmsynth.js');

settings.news.enabled = false;
Object.assign(settings.game, { firmInsideEvents: false });
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm5t-'));
const envFor = () => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'),
});
const fakeFetch = () => async () => new Response(TOKEN, { status: 200 });
const berlin = (y, m, d, hh, mm) => Date.UTC(y, m - 1, d, hh - 1, mm);   // Dezember: UTC+1
const cfg = { openTime: '09:00', closeTime: '17:30', timezone: 'Europe/Berlin' };
const cloudFile = (env) => `${env.RMAPI_FAKE_LOG}.cloud.json`;
const cloud = (env) => { try { return JSON.parse(fs.readFileSync(cloudFile(env), 'utf8')).docs; } catch { return []; } };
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
async function world(t0 = berlin(2026, 12, 16, 11, 0)) {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: t0 };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted).map((s) => s.symbol);
  a.watch = syms.slice(3, 6);
  a.positions[syms[0]] = { qty: 40, avgCost: g.stocks.get(syms[0]).last };
  return { g, store, a, syms, clock };
}
const mrow = (o = {}) => ({ kind: 'analyse', id: 'AM-ABCDE', title: 'Analystenmappe', player: 'Rita', created: 'Mi 16.12.2026', createdKey: '2026-12-16', valid: 'Fr 18.12.2026', expires: Infinity, symbol: 'KRMA',
  rows: [{ key: 'r0', type: 'mappe', symbol: 'KRMA', name: 'Kormoran Werke', ref: 20, watched: false, held: 0, level: { dir: 'above', price: 23.5, src: 'ziel' }, ...o }] });

// ================================================================ Raster der Ankreuzseite
test('Analystenmappe: Ankreuzseite im einheitlichen Raster, innerhalb der Seite, Merkliste je nach Lage, Marke wahlweise', () => {
  for (const dev of ['move', 'pro', 'rm2']) {
    const G = F.geometry(dev);
    for (const m of [mrow(), mrow({ watched: true, level: null })]) {
      const lay = F.formLayout(m, dev);
      assert.equal(lay.v, F.LAYOUT_V);
      assert.equal(lay.pages, 1);
      const opts = lay.groups.flatMap((g) => g.opts);
      const cols = Array.from({ length: G.n }, (_, i) => Math.round((G.x0 + i * G.cw) * 10) / 10);
      for (const o of opts) {
        assert.ok(o.w === lay.b && o.h === lay.b && lay.b === (dev === 'move' ? 13 : 18.4), `${dev}: Kästchengröße wie alle Formulare`);
        assert.ok(cols.includes(o.x), `${dev}: ${o.v} bei x = ${o.x} nicht im Raster`);
        assert.ok(o.x >= G.M && o.x + o.w <= G.W - G.M && o.y >= G.M + G.head1 - 1 && o.y + o.h <= G.H - G.M - G.formFoot, `${dev}: ${o.v} innerhalb der Seite`);
        assert.equal(o.p, 0);
      }
      for (let i = 0; i < opts.length; i++) for (let j = i + 1; j < opts.length; j++) {
        const a = opts[i], b = opts[j];
        assert.ok(Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h)) >= 3, `${dev}: Abstand ${a.v}/${b.v}`);
      }
      const keys = lay.groups.map((g) => g.key);
      assert.deepEqual(keys, ['r0.watch', 'r0.up', 'r0.down', ...(m.rows[0].level ? ['r0.lvl'] : []), 'r0.order']);
      assert.equal(lay.groups[0].opts[0].v, m.rows[0].watched ? 'remove' : 'add');
      assert.match(lay.groups[0].opts[0].l, m.rows[0].watched ? /von der Merkliste/ : /auf die Merkliste/);
      assert.deepEqual(lay.groups[1].opts.map((o) => o.v), ['5', '10']);
    }
  }
  // verschieben: Lage zeigt danach auf die letzte Seite des Dokuments; erneutes Verschieben rechnet von der Ankreuzseite
  const lay = F.formLayout(mrow(), 'move');
  const s5 = F.shiftLayout(lay, 5);
  assert.deepEqual([s5.p0, s5.pages, F.checkPages(s5)], [5, 6, 1]);
  assert.ok(s5.groups.every((g) => g.opts.every((o) => o.p === 5)) && s5.blocks.every((b) => b.p === 5));
  assert.deepEqual(F.shiftLayout(s5, 3).groups[0].opts[0].p, 3);
  assert.ok(lay.groups[0].opts[0].p === 0, 'Ausgangslage unverändert');
  // Marke: Eurobetrag aus dem Fazit, sonst Kursziel; zu nah oder zu weit weg: keine
  assert.deepEqual(F.mappeLevel({ head: { last: 20 }, fazit: 'Dividende 0,45 € je Quartal; Widerstand bei 23,40 €.', analysts: { target: 25 } }), { dir: 'above', price: 23.4, src: 'fazit' });
  assert.deepEqual(F.mappeLevel({ head: { last: 20 }, fazit: 'ohne Beträge', analysts: { target: 17 } }), { dir: 'below', price: 17, src: 'ziel' });
  assert.equal(F.mappeLevel({ head: { last: 20 }, fazit: '', analysts: { target: 20.1 } }), null);
  assert.match('AM-7K3QX', F.FORM_ID_RE);
  assert.ok(S.OWN_RE.mappe.test('Analystenmappe KRMA 2026-12-16 AM-7K3QX') && S.OWN_RE.mappe.test('Analystenmappe KRMA 2026-12-16'));
  assert.deepEqual(['Analystenmappe ZZ 2026-12-09 AM-AAAAA', 'Analystenmappe AA 2026-12-01'].sort(S.byStamp), ['Analystenmappe AA 2026-12-01', 'Analystenmappe ZZ 2026-12-09 AM-AAAAA']);
});

test('Analystenmappe als PDF: letzte Seite zum Ankreuzen mit Formular-ID, ID auch in Kopf und Fußzeile (alle Geräte)', async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const { g, a, syms, store } = await world();
  const mp = D.mappeModel(g, syms[1], a);
  for (const dev of ['move', 'pro', 'rm2']) {
    const plain = await M.mappePdf(mp, { dev });
    const fm = F.mappeFormModel(g, a, mp, { id: 'AM-PQRST' });
    const r = await M.mappePdf({ ...mp, form: { model: fm, layout: F.formLayout(fm, dev) } }, { dev });
    assert.equal(r.pages, plain.pages + 1, `${dev}: eine Seite mehr`);
    const pages = pdfText(r.pdf);
    assert.match(pages[0], /Formular AM-PQRST/, `${dev}: Titelseite`);
    assert.ok(pages.slice(0, -1).every((x) => /Formular AM-PQRST/.test(x)), `${dev}: Fußzeile jeder Seite`);
    assert.match(pages.at(-1), /Zum Ankreuzen/);
    for (const re of [/auf die Merkliste setzen/, /steigt um 5 %/, /fällt um 10 %/, /morgen in die Ordermappe aufnehmen/, /Formular AM-PQRST/]) assert.match(pages.at(-1), re, dev);
  }
  // auf der Merkliste: „von der Merkliste“
  const w = F.mappeFormModel(g, a, D.mappeModel(g, syms[3], a));
  assert.equal(w.rows[0].watched, true);
  assert.equal(F.formLayout(w, 'move').groups[0].opts[0].v, 'remove');
  store.close?.();
});

// ================================================================ Ende zu Ende
test('Analystenmappe: senden nach Mappen, abholen, Kreuze → Vorschläge → Bestätigung über Merkliste und Kursalarm; fremde Spieler nicht; Vormerkung für die Ordermappe', { timeout: 180_000 }, async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const { g, store, a, syms, clock } = await world();
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, inlinePdf: true });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { formulare: { on: false }, hv: { on: false } });
  const sym = syms[1];
  assert.ok(!a.watch.includes(sym));
  rm.send(a, { kind: 'mappe', symbol: sym });
  await rm.drain();
  const f = [...rm.forms.values()].find((x) => x.kind === 'analyse' && x.pid === a.id);
  assert.ok(f, 'Formular zur Mappe angelegt');
  assert.equal(f.state, 'offen');
  assert.equal(f.dir, 'Mappen');
  assert.match(f.name, new RegExp(`^Analystenmappe ${sym.replace('.', '\\.')} 2026-12-16 AM-[A-HJ-NP-Z2-9]{5}$`));
  assert.ok(S.OWN_RE.mappe.test(f.name));
  assert.ok(cloud(env).some((d) => d.path === `/WiBoSim/Mappen/${f.name}`), 'im Ordner Mappen');
  // gespeicherte Lage zeigt auf die letzte Seite der Mappe
  assert.ok(f.layout.p0 >= 2 && f.layout.pages === f.layout.p0 + 1, JSON.stringify([f.layout.p0, f.layout.pages]));
  assert.ok(f.layout.groups.every((gr) => gr.opts.every((o) => o.p === f.layout.p0)));
  assert.ok(f.mappe && !f.mappe.price.raw, 'Modell der Mappe gespeichert (ohne Rohdaten)');
  assert.ok(JSON.stringify(f).length < 200_000, `Datensatz klein: ${JSON.stringify(f).length}`);
  // neuer Satz aus dem gespeicherten Modell ergibt dieselbe Seitenzahl (neuer Versuch)
  const again = await rm.render(a, 'mappe', 'move', rm.refKey(sym), sym, f);
  assert.equal(again.pages, f.layout.pages);
  assert.equal(again.name, f.name);
  // Abholen ohne Kreuze: kein Vorschlag
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  assert.equal(f.proposals.length, 0);
  // ankreuzen: auf die Merkliste, steigt um 5 %, fällt um 5 und 10 % (unklar), Ordermappe; Notizen auf anderen Seiten stören nicht
  const notes = [{ p: 0, pts: [[30, 200], [120, 210], [160, 260]] }, { p: 1, pts: [[200, 300], [230, 330]] }];
  annotate(env, `/WiBoSim/Mappen/${f.name}`, Y.synthRmdoc({ layout: f.layout, extra: notes, marks: [{ key: 'r0.watch', v: 'add' }, { key: 'r0.up', v: '5', kind: 'check' }, { key: 'r0.down', v: '5' }, { key: 'r0.down', v: '10' }, { key: 'r0.order', v: 'ja', kind: 'big' }] }));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  const v = rm.backView(a);
  const props = v.proposals.filter((x) => x.form === f.id);
  const by = (row) => props.find((x) => x.row === `r0.${row}`);
  assert.deepEqual(props.map((x) => x.row).sort(), ['r0.down', 'r0.order', 'r0.up', 'r0.watch']);
  assert.deepEqual([by('watch').status, by('up').status, by('down').status, by('order').status], ['offen', 'offen', 'unklar', 'offen']);
  assert.deepEqual(by('down').open[0].cands.sort(), ['10', '5']);
  assert.match(by('up').text, new RegExp(`Kursalarm ${sym.replace('.', '\\.')}: steigt um 5 %`));
  const last = g.stocks.get(sym).last;
  assert.equal(by('up').live.alarm, Math.round(last * 1.05 * 100) / 100);
  assert.ok(rm.stats.vorschlaege >= 4);
  // fremder Spieler: nicht gefunden, nichts geändert
  const b = (await g.register({ name: 'Bruno Fremd', password: 'GeheimesPasswort98!' })).player;
  for (const pr of props) assert.throws(() => rm.confirm(b, pr.id), (e) => e.status === 404);
  assert.throws(() => rm.reject(b, by('watch').id), (e) => e.status === 404);
  assert.ok(!(b.watch ?? []).includes(sym) && !(b.alerts ?? []).length && !a.watch.includes(sym));
  // bestätigen: Merkliste über die normale Spielfunktion
  rm.confirm(a, by('watch').id);
  assert.ok(a.watch.includes(sym));
  assert.throws(() => rm.confirm(a, by('watch').id), (e) => e.status === 409, 'nur einmal');
  // Kursalarm: steigt um 5 % vom aktuellen Kurs, Notiz aus der Mappe
  const n0 = (a.alerts ?? []).length;
  rm.confirm(a, by('up').id);
  const al = a.alerts.at(-1);
  assert.equal(a.alerts.length, n0 + 1);
  assert.deepEqual([al.symbol, al.price, al.dir], [sym, Math.round(last * 1.05 * 100) / 100, 'above']);
  assert.match(al.note ?? '', /Analystenmappe/);
  // unklar: ohne Angabe nicht, mit Wahl ja
  assert.throws(() => rm.confirm(a, by('down').id), (e) => e.status === 400);
  assert.throws(() => rm.confirm(a, by('down').id, { pct: '7' }), (e) => e.status === 400);
  rm.confirm(a, by('down').id, { pct: '10' });
  assert.deepEqual([a.alerts.at(-1).price, a.alerts.at(-1).dir], [Math.round(last * 0.9 * 100) / 100, 'below']);
  // gleiche Prüfungen wie im Spiel: Alarm zu weit weg wird abgelehnt, Vorschlag bleibt offen
  const far = { id: `${f.id}.r0.x.1`, type: 'kursalarm', values: { symbol: sym, dir: 'up', pct: 60 }, open: [] };
  assert.throws(() => V.execute(g, a, far), /50 %/);
  // Vormerken: nächste Ordermappe nimmt die Aktie zuerst auf, danach ist die Vormerkung erledigt
  rm.confirm(a, by('order').id);
  assert.deepEqual(rm.recs.get(a.id).omInclude.map((x) => x.s), [sym]);
  a.watch = a.watch.filter((x) => x !== sym);
  rm.sendForm(a, 'ordermappe');
  const om = [...rm.forms.values()].find((x) => x.kind === 'ordermappe' && x.pid === a.id);
  assert.deepEqual([om.model.rows[0].symbol, om.model.rows[0].pick], [sym, true]);
  assert.equal(rm.recs.get(a.id).omInclude.length, 0);
  await rm.drain();
  // Verfall: Mappe ohne offene Vorschläge verfällt still (kein Hinweis)
  const told = [];
  const notify = g.notify.bind(g);
  g.notify = (pid, n) => { told.push(n.title); return notify(pid, n); };
  clock.t = f.expires + 60_000;
  rm.tick(clock.t);
  assert.equal(f.state, 'verfallen');
  assert.ok(!told.some((x) => /Analystenmappe/.test(x)), told.join(' | '));
  assert.ok(told.some((x) => /Ordermappe/.test(x)), 'die Ordermappe meldet ihren Verfall wie bisher');
  assert.ok(!JSON.stringify([rm.backView(a), rm.adminView()]).includes(TOKEN.slice(-20)));
  await rm.drain();   // Verfall stößt das Wegräumen an: erst abarbeiten, dann schließen
  store.close?.();
});

// ================================================================ Wochenbericht mit Tagebuch
function diaryPage(rm, pid, date, doc, page, now) {
  const gd = F.diaryGuides('move');
  const pts = Array.from({ length: 40 }, (_, i) => [40 + i * 4, 120 + Math.sin(i / 3) * 12 + page * 30]);
  const d = R.readDoc(Y.synthRmdoc({ layout: { W: gd.W, pages: 1, groups: [] }, extra: [{ p: 0, pts }, { p: 0, pts: pts.map(([x, y]) => [x, y + 60]) }] }));
  const c = R.diaryMapping(d.pages[0], { pdfW: gd.W, dev: 'move' });
  const svg = R.pageSvg(d.pages[0].lines, { w: gd.W, h: gd.H, c, guides: gd, title: date });
  rm.q.dPut.run(`${pid}:TG-TESTS:${date}-${page}`, pid, date, JSON.stringify({ doc, page, label: date, hash: `${date}${page}`, svg, w: Math.round(gd.W), h: Math.round(gd.H), first: now, changed: now }), now);
}

test('Wochenbericht: „Deine Woche in Notizen“ mit den Tagebuchseiten der Woche, ohne Seiten nichts; Wochenansicht', { timeout: 120_000 }, async (t) => {
  if (!(await P.pdfReady())) { t.skip('pdfkit nicht installiert'); return; }
  const sat = berlin(2026, 12, 19, 9, 0);
  const { g, store, a } = await world(sat);
  const b = (await g.register({ name: 'Bruno Leer', password: 'GeheimesPasswort98!' })).player;
  const rm = new S.Remarkable(g, { store, env: envFor(), fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, inlinePdf: true });
  diaryPage(rm, a.id, '2026-12-14', 'WiBoSim Tagebuch 2026-12-14', 1, sat);
  diaryPage(rm, a.id, '2026-12-16', 'WiBoSim Tagebuch 2026-12-14', 3, sat);
  diaryPage(rm, a.id, '2026-12-16', 'Ideen', 1, sat);
  diaryPage(rm, a.id, '2026-12-09', 'WiBoSim Tagebuch 2026-12-07', 3, sat);   // Vorwoche
  // Woche als Daten (auch fürs Spiel)
  const wk = rm.diary(a, { week: '2026-12-17' });
  assert.deepEqual([wk.week.from, wk.week.to, wk.week.kw, wk.today], ['2026-12-14', '2026-12-20', 51, '2026-12-19']);
  assert.deepEqual(wk.pages.map((x) => [x.date, x.doc, x.page]), [['2026-12-14', 'WiBoSim Tagebuch 2026-12-14', 1], ['2026-12-16', 'Ideen', 1], ['2026-12-16', 'WiBoSim Tagebuch 2026-12-14', 3]]);
  assert.deepEqual(wk.weeks.map((x) => [x.from, x.n]), [['2026-12-07', 1], ['2026-12-14', 3]]);
  assert.equal(rm.diary(b, { week: '2026-12-17' }).pages.length, 0, 'nur eigene Seiten');
  for (const dev of ['move', 'pro']) {
    const with_ = await rm.render(a, 'wochenbericht', dev);
    const without = await rm.render(b, 'wochenbericht', dev);
    assert.equal(with_.name, 'Wochenbericht 2026-12-19');
    const tw = pdfText(with_.pdf), to = pdfText(without.pdf);
    assert.ok(with_.pages >= without.pages + 3, `${dev}: je Tagebuchseite eine Seite (${with_.pages} gegen ${without.pages})`);
    const all = tw.join('\n');
    for (const re of [/Deine Woche in Notizen/, /Montag, 14\. Dezember/, /Mittwoch, 16\. Dezember/, /Ideen · Seite 1/]) assert.match(all, re, dev);
    assert.ok(!/9\. Dezember/.test(tw.slice(without.pages).join('\n')), `${dev}: Vorwoche nicht dabei`);
    assert.ok(!/Deine Woche in Notizen/.test(to.join('\n')), `${dev}: ohne Seiten kein Teil`);
  }
  // SVG wird nur gelesen, nicht vertraut
  const st = N.svgStrokes('<svg viewBox="0 0 100 200"><line x1="1" y1="2" x2="3" y2="4"/><path d="M1 1L5 5" stroke="#ff0000" stroke-width="99"/><path d="M1 1 Z url(x)" stroke="red"/><text>x</text></svg>');
  assert.deepEqual([st.w, st.h, st.lines.length, st.paths.length, st.paths[0].sw], [100, 200, 1, 1, 14]);
  assert.equal(N.weekRange('2027-01-01').kw, 53);
  assert.equal(N.weekRange('2026-02-30'), null);
  store.close?.();
});

test('Wochenansicht im Spiel: Seiten je Tag, Blättern über Wochen ohne Seiten, nicht in die Zukunft', () => {
  const pg = (date, doc, page) => ({ date, doc, page, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', label: '' });
  const d = {
    week: { from: '2026-12-14', to: '2026-12-20', kw: 51, year: 2026, label: '14. bis 20. Dezember 2026' }, today: '2026-12-19',
    pages: [pg('2026-12-16', 'Ideen', 1), pg('2026-12-14', 'Tagebuch', 1), pg('2026-12-16', 'Tagebuch', 3)],
    weeks: [{ from: '2026-11-23', kw: 48, year: 2026, n: 2 }, { from: '2026-12-14', kw: 51, year: 2026, n: 3 }],
  };
  assert.equal(W.weekStart('2026-12-19'), '2026-12-14');
  assert.equal(W.shiftWeek('2026-12-16', -1), '2026-12-07');
  assert.deepEqual(W.groupDays(d.pages).map((x) => [x.label, x.pages.length]), [['Montag, 14. Dezember', 1], ['Mittwoch, 16. Dezember', 2]]);
  assert.equal(W.neighbour(d, -1, d.today), '2026-11-23', 'springt über Wochen ohne Seiten');
  assert.equal(W.neighbour(d, 1, d.today), null, 'nicht in die Zukunft');
  const html = W.weekHtml(d, d.today);
  assert.match(html, /KW 51 · 14\. bis 20\. Dezember 2026/);
  assert.ok(html.indexOf('Montag, 14. Dezember') < html.indexOf('Mittwoch, 16. Dezember'), 'Tage aufsteigend');
  assert.match(html, /data-week="2026-11-23"[^>]*>‹ Vorige/);
  assert.match(html, /data-week=""\s+disabled aria-label="Nächste Woche"/);
  assert.match(html, /KW 48 <span class="muted">\(2\)<\/span>/);
  assert.equal((html.match(/<img /g) ?? []).length, 3);
  assert.match(W.weekHtml({ ...d, pages: [] }, d.today), /keine Tagebuchseiten/);
  assert.match(W.weekHtml(null), /Lade/);
  // Dialog bindet die Wochenansicht ein
  const src = fs.readFileSync(path.join(SRC, '..', 'public', 'js', 'rmback.js'), 'utf8');
  assert.match(src, /import \{ weekHtml \} from '\.\/rmweek\.js'/);
  assert.match(src, /tagebuch\?woche=/);
});
