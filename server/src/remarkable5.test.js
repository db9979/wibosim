// reMarkable, Schritt 5: Beschlussbogen (BB-…) und Tageszahlen in der Vorstandsmappe. Raster und Seite je Gerät, Kreuze
// aus rmsynth → Vorschlag → Bestätigung im Spiel → Hebel über denselben Weg wie die Oberfläche (firm.decide, firm.staff,
// firm.brand); scheitert eine Prüfung, bleibt der Vorschlag offen; kein Zugang ohne Gründer; Bogen mit der
// Vorstandsmappe und auf Wunsch täglich mit den Formularen – Ende zu Ende mit dem Ersatzprogramm für rmapi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const B = await import('./remarkable/beschluss.js');
const D = await import('./remarkable/docs.js');
const MP = await import('./remarkable/mappen.js');
const P = await import('./remarkable/pdf.js');
const FM = await import('./firmmodel.js');
const FR = await import('./firmrules.js');
const Y = await import('../test/rmsynth.js');
const { pdfText } = await import('../test/pdftext.js');

settings.news.enabled = false;
Object.assign(settings.game, { firmInsideEvents: false, rivalsEnabled: false, ipoEveryDays: 0, firmLobbyScandal: 0 });
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm5t-'));
const envFor = () => ({
  PATH: `${path.dirname(process.execPath)}:${process.env.PATH ?? '/usr/bin:/bin'}`,
  WIBOSIM_SECRET_KEY: KEY, RMAPI_BIN: FAKE, RMAPI_FAKE_LOG: path.join(fs.mkdtempSync(path.join(TMP, 'log-')), 'calls.log'),
});
const fakeFetch = () => async () => new Response(TOKEN, { status: 200 });
const tinyPdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
const stub = async (p, kind, dev, key) => ({ pdf: tinyPdf, name: S.docName[kind](key) });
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
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };

/** Spiel mit einer Spielerfirma nach dem ersten Quartalsbericht (Vorstand tagt wieder, Tageszahlen liegen vor) */
async function firmWorld(t0 = berlin(2026, 12, 16, 11, 0)) {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: t0 };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  a.xp = 3000; a.cash += 150_000;
  g.firm.found(a, { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'offensiv', focus: 'wachstum', debt: 'niedrig' }, name: 'Kiesel Werke', sector: 'tech' });
  const pf = g.firm.firmOf(a.id);
  for (let i = 0; i < 200 && pf.reports < 1; i++) day(g);
  day(g, 3);
  return { g, store, a, pf, clock };
}
const rowOf = (m, lever) => m.rows.find((r) => r.lever === lever);

// ================================================================ Stufen und Raster
test('Stufen des Bogens = Stufen des Spiels (firmmodel/firmrules)', () => {
  const keys = (id) => B.LEVERS.find((l) => l.id === id).opts.map(([v]) => v).sort();
  assert.deepEqual(keys('price'), Object.keys(FM.PRICE).sort());
  assert.deepEqual(keys('invest'), Object.keys(FM.INVEST).sort());
  assert.deepEqual(keys('focus'), Object.keys(FM.FOCUS).sort());
  assert.deepEqual(keys('debt'), Object.keys(FM.DEBT).sort());
  assert.deepEqual(keys('guidance'), Object.keys(FM.GUIDE).sort());
  assert.deepEqual(keys('payout').map(Number).sort(), [...FM.PAYOUTS].sort());
  assert.deepEqual(keys('wage'), Object.keys(FR.WAGES).sort());
  assert.deepEqual(keys('ads'), Object.keys(FR.ADS).sort());
  for (const [k, [lev]] of Object.entries(B.HINT_LEVER)) assert.ok(B.LEVERS.some((l) => l.id === lev), k);
});

test('Beschlussbogen: nur änderbare Hebel, „jetzt“ und „empfohlen“, Kästchen im Raster und auf der Seite (Move, Paper Pro, rM2)', async () => {
  const { g, store, a, pf } = await firmWorld();
  pf.staff.mood = 80; g.firm.staff(a, { wage: 'hoch' });   // Lohn über Tarif bei guter Stimmung: Empfehlung „Tarif“
  pf.staff.changed = -1;                                   // Lohnniveau in diesem Quartal noch frei (wie vor der Änderung)
  const m = F.formModel(g, a, 'beschluss', { id: 'BB-7K3QX', now: g.clock.now() });
  assert.match(m.id, F.FORM_ID_RE);
  assert.equal(m.title, 'Beschlussbogen');
  assert.ok(m.confidential, 'vertraulich');
  // nicht notiert: keine Dividende, Prognose und Kapitalmaßnahme; Vorstand tagt: alle vier Hebel der Sitzung; dazu
  // Absicherung (Technik: Dollar und Strom) und Verantwortung (remarkable8.test.js)
  assert.deepEqual(m.rows.map((r) => r.lever), ['price', 'invest', 'focus', 'debt', 'wage', 'ads', 'hedge', 'hedge', 'umbau', 'bericht']);
  assert.equal(rowOf(m, 'invest').cur, 'offensiv');
  for (const r of m.rows) assert.ok(r.options.some((o) => o.v === r.cur), `${r.lever}: jetziger Wert unter den Stufen`);
  // Empfehlungen aus den Tageszahlen tragen Wirkung und weichen vom jetzigen Wert ab
  const recs = m.rows.filter((r) => r.rec);
  for (const r of recs) assert.ok(r.rec.v !== r.cur && r.rec.effect, JSON.stringify(r.rec));
  assert.ok(g.firm.view(a).firm.daily.hints.some((h) => h.k === 'lohn'), 'Hinweis „Lohn über Tarif“');
  assert.equal(rowOf(m, 'wage').rec?.v, 'markt', 'empfohlen: Tarif');
  for (const dev of ['move', 'pro', 'rm2']) {
    const G = F.geometry(dev);
    const lay = F.formLayout(m, dev);
    assert.equal(lay.v, F.LAYOUT_V);
    const opts = lay.groups.flatMap((x) => x.opts);
    assert.ok(opts.every((o) => o.w === lay.b && o.h === lay.b), `${dev}: gleich große Kästchen`);
    const cols = Array.from({ length: G.n }, (_, i) => Math.round((G.x0 + i * G.cw) * 10) / 10);
    for (const o of opts) {
      assert.ok(cols.includes(o.x), `${dev}: ${o.v} bei x = ${o.x} nicht im Raster`);
      assert.ok(o.x >= G.M && o.x + o.w <= G.W - G.M + 0.1, `${dev}: ${o.v} waagerecht auf der Seite`);
      assert.ok(o.y >= G.head1 - 0.1 && o.y + o.h <= G.H - G.formFoot, `${dev}: ${o.v} senkrecht auf der Seite (y = ${o.y})`);
      assert.ok(o.p < lay.pages);
    }
    // je Hebel eine Gruppe „rN.v“, die Stufen in Reihenfolge; Abstand der Kästchen mindestens 4 pt
    assert.deepEqual(lay.groups.map((x) => x.key), m.rows.map((r) => `${r.key}.v`));
    for (const p of new Set(opts.map((o) => o.p))) {
      const on = opts.filter((o) => o.p === p);
      for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
        const x = on[i], y = on[j];
        const gx = Math.max(y.x - (x.x + x.w), x.x - (y.x + y.w)), gy = Math.max(y.y - (x.y + x.h), x.y - (y.y + y.h));
        assert.ok(Math.max(gx, gy) >= 4, `${dev}: Abstand ${x.v}/${y.v}`);
      }
    }
    // Marken „jetzt“ (je Hebel genau eine, unter dem jetzigen Wert) und „empfohlen“
    const cur = lay.caps.filter((c) => c.tag === 'cur'), rec = lay.caps.filter((c) => c.tag === 'rec');
    assert.equal(cur.length, m.rows.length, dev);
    assert.equal(rec.length, recs.length, dev);
    for (const r of m.rows) {
      const box = lay.groups.find((x) => x.key === `${r.key}.v`).opts.find((o) => o.v === r.cur);
      assert.ok(cur.some((c) => c.x === box.x && c.p === box.p && c.y > box.y + box.h && c.y < box.y + box.h + 6 * G.s), `${dev}: „jetzt“ unter ${r.lever}`);
    }
    for (const c of lay.caps) assert.ok(c.x >= G.M && c.x < G.W - G.M && c.y < G.H - G.formFoot, `${dev}: Marke auf der Seite`);
    // mit Absicherung und Verantwortung (remarkable8.test.js): höchstens zwei Seiten
    if (dev === 'move' || dev === 'pro') assert.ok(lay.pages <= 2, `${dev}: höchstens zwei Seiten`);
  }
  if (await P.pdfReady()) {
    for (const dev of ['move', 'pro']) {
      const r = await F.formPdf({ ...m, layout: F.formLayout(m, dev) }, { dev });
      const txt = pdfText(r.pdf).join('\n');
      assert.match(txt, /Beschlussbogen/);
      assert.match(txt, /vertraulich/i);
      assert.match(txt, /jetzt/);
      assert.match(txt, /BB-7K3QX/);
      if (recs.length) assert.match(txt, /empfohlen/);
    }
  }
  store.close?.();
});

// ================================================================ Tageszahlen in der Vorstandsmappe
test('Vorstandsmappe enthält die Seite „Tageszahlen“ (heute, 30 Tage, Plan, Branche, Gegensteuern, Hochrechnung)', async () => {
  const { g, store, a } = await firmWorld();
  const vm = D.vorstandModel(g, a);
  assert.ok(vm.daily, 'Tageszahlen im Modell');
  assert.ok(vm.daily.hist.length > 0 && vm.daily.hist.length <= 30);
  assert.ok(Number.isFinite(vm.daily.today.income) && Number.isFinite(vm.daily.today.cost));
  if (!(await P.pdfReady())) { store.close?.(); return; }
  for (const dev of ['move', 'pro']) {
    const r = await MP.DRAW.vorstand(vm, { dev });
    const txt = pdfText(r.pdf).join('\n');
    assert.match(txt, /Tageszahlen/, dev);
    assert.match(txt, /Heute in Zahlen/i, dev);
    assert.match(txt, /Verlauf der letzten \d+ Handelstage/i, dev);
    assert.match(txt, /Gegen den Plan/i, dev);
    assert.match(txt, /Hochrechnung/i, dev);
    assert.match(txt, /nur für die Gründergruppe/, dev);
  }
  // nicht Beteiligte bekommen keine Vorstandsmappe (und damit keine Tageszahlen)
  const b = (await g.register({ name: 'Otto Ohnefirma', password: 'GeheimesPasswort99!' })).player;
  assert.throws(() => D.vorstandModel(g, b), (e) => e.status === 404);
  store.close?.();
});

// ================================================================ Ende zu Ende
test('Kreuze → Vorschläge → Bestätigung → Hebel über firm.decide/staff/brand; gescheiterte Prüfung bleibt offen mit Grund', { timeout: 120_000 }, async () => {
  const { g, store, a, pf } = await firmWorld();
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { formulare: { on: false }, hv: { on: false }, prospekt: { on: false } });
  assert.equal(rm.view(a).founder, true);
  assert.ok(rm.backView(a).kinds.some((k) => k.id === 'beschluss'), 'Art für den Gründer sichtbar');
  // zwei Bögen derselben Sitzung (der zweite soll beim Bestätigen an „einmal je Quartal“ scheitern)
  rm.sendForm(a, 'beschluss');
  await rm.drain();
  rm.sendForm(a, 'beschluss');
  await rm.drain();
  const forms = [...rm.forms.values()].filter((f) => f.pid === a.id && f.kind === 'beschluss').sort((x, y) => x.created - y.created || x.id.localeCompare(y.id));
  assert.equal(forms.length, 2);
  for (const f of forms) {
    assert.equal(f.state, 'offen');
    assert.equal(f.dir, 'Formulare');
    assert.match(f.name, /^Beschlussbogen \d{4}-\d{2}-\d{2} BB-[A-Z2-9]{5}$/);
    assert.ok(cloud(env).some((d) => d.path === `/WiBoSim/Formulare/${f.name}`));
  }
  const [f1, f2] = forms;
  const k1 = (lev) => `${rowOf(f1.model, lev).key}.v`, k2 = (lev) => `${rowOf(f2.model, lev).key}.v`;
  // Bogen 1: Preis bleibt (Kreuz bei „jetzt“), Forschung „normal“, Lohn „unter Tarif“; Werbung leer
  const wageBefore = pf.staff?.wage ?? 'markt';
  assert.equal(wageBefore, 'markt');
  annotate(env, `/WiBoSim/Formulare/${f1.name}`, Y.synthRmdoc({ layout: f1.layout, marks: [{ key: k1('price'), v: 'premium' }, { key: k1('invest'), v: 'normal', kind: 'big' }, { key: k1('wage'), v: 'niedrig' }] }));
  // Bogen 2: Ausrichtung „Sparen“
  annotate(env, `/WiBoSim/Formulare/${f2.name}`, Y.synthRmdoc({ layout: f2.layout, marks: [{ key: k2('focus'), v: 'effizienz' }] }));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  const props = () => rm.backView(a).proposals.filter((x) => x.type === 'beschluss');
  const board1 = props().find((x) => x.form === f1.id && x.values.group === 'board');
  const staff1 = props().find((x) => x.form === f1.id && x.values.group === 'staff');
  const board2 = props().find((x) => x.form === f2.id && x.values.group === 'board');
  assert.ok(board1 && staff1 && board2, JSON.stringify(props().map((x) => [x.form, x.values.group])));
  assert.ok(!props().some((x) => x.values.group === 'brand'), 'nichts angekreuzt: kein Vorschlag');
  assert.deepEqual(board1.values.changes, { invest: 'normal' });
  assert.deepEqual(board1.values.keep, ['price']);
  assert.equal(board1.status, 'offen');
  assert.ok(!board1.live.err, board1.live.err);
  assert.match(board1.text, /Forschung und Investitionen: normal/);
  // ohne Bestätigung passiert nichts
  assert.equal(pf.levers.invest, 'offensiv');
  assert.equal(pf.staff?.wage ?? 'markt', wageBefore);
  // Bestätigung: derselbe Weg wie die Aktion firmDecide (firm.decide) – Vorstand tagt danach in diesem Quartal nicht mehr
  const seen = [];
  const decide = g.firm.decide.bind(g.firm), staff = g.firm.staff.bind(g.firm);
  g.firm.decide = (p, d) => { seen.push(['decide', p.id, d]); return decide(p, d); };
  g.firm.staff = (p, o) => { seen.push(['staff', p.id, o]); return staff(p, o); };
  const r1 = rm.confirm(a, board1.id);
  assert.match(r1.text, /^Beschlossen: Forschung und Investitionen „normal“/);
  assert.equal(pf.levers.invest, 'normal');
  assert.equal(pf.levers.price, 'premium');
  assert.equal(g.firm.boardOpen(pf), false);
  assert.deepEqual(seen[0], ['decide', a.id, { invest: 'normal' }]);
  assert.equal(props().find((x) => x.id === board1.id).status, 'bestaetigt');
  // Bogen 2: die Prüfung der Sitzung schlägt fehl → Vorschlag bleibt offen, Grund steht dran, nichts geändert
  assert.match(props().find((x) => x.id === board2.id).live.err, /schon entschieden/);
  assert.throws(() => rm.confirm(a, board2.id), /schon entschieden/);
  const b2 = props().find((x) => x.id === board2.id);
  assert.equal(b2.status, 'offen');
  assert.match(b2.note, /^Nicht ausgeführt: Der Vorstand hat in diesem Quartal schon entschieden/);
  assert.equal(pf.levers.focus, 'wachstum');
  // Lohn: firm.staff wie die Aktion firmStaff
  assert.deepEqual(staff1.values.changes, { wage: 'niedrig' });
  rm.confirm(a, staff1.id);
  assert.equal(pf.staff.wage, 'niedrig');
  assert.deepEqual(seen.at(-1), ['staff', a.id, { wage: 'niedrig' }]);
  // Admin- und Spieleransicht ohne Geheimnisse
  assert.ok(!JSON.stringify([rm.backView(a), rm.adminView(), rm.view(a)]).includes(TOKEN.slice(-20)));
  await rm.drain();
  store.close?.();
});

test('Kein Zugang ohne Gründer: ohne Firma und als Mitgründer weder Bogen noch Bestätigung', { timeout: 120_000 }, async () => {
  const { g, store, a, pf } = await firmWorld();
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  const b = (await g.register({ name: 'Otto Ohnefirma', password: 'GeheimesPasswort99!' })).player;
  const c = (await g.register({ name: 'Mia Mitgruenderin', password: 'GeheimesPasswort99!' })).player;
  pf.holders[c.id] = { name: c.name, role: 'cofounder', shares: 10, paid: 5000, base: 0, day: g.day };
  assert.equal(g.firm.firmOf(c.id)?.id, pf.id, 'Mitgründerin gehört zur Gründergruppe');
  for (const p of [b, c]) {
    assert.throws(() => F.formModel(g, p, 'beschluss'), (e) => e.status === 404, p.name);
    await rm.pair(p, 'abcd2345');
    assert.equal(rm.view(p).founder, false);
    assert.ok(!rm.backView(p).kinds.some((k) => k.id === 'beschluss'), `${p.name}: Art nicht sichtbar`);
    assert.throws(() => rm.sendForm(p, 'beschluss'), (e) => e.status === 404);
  }
  assert.throws(() => B.beschlussModel(g, c), /nur der Gründer/);
  // Vorschlag des Gründers: andere finden ihn nicht; direkte Ausführung scheitert an der Prüfung
  await rm.pair(a, 'abcd2345');
  rm.sendForm(a, 'beschluss');
  await rm.drain();
  const f = [...rm.forms.values()].find((x) => x.pid === a.id && x.kind === 'beschluss');
  const adsRow = rowOf(f.model, 'ads');
  const target = adsRow.options.find((o) => o.v !== adsRow.cur).v;
  annotate(env, `/WiBoSim/Formulare/${f.name}`, Y.synthRmdoc({ layout: f.layout, marks: [{ key: `${adsRow.key}.v`, v: target }] }));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  const pr = rm.backView(a).proposals.find((x) => x.type === 'beschluss');
  assert.ok(pr);
  for (const p of [b, c]) {
    assert.throws(() => rm.confirm(p, pr.id), (e) => e.status === 404, p.name);
    assert.ok(!rm.backView(p).proposals.length);
    assert.throws(() => V.execute(g, p, pr), (e) => e.status === 403 || /Gründer|Firma/.test(e.message), p.name);
    assert.match(V.live(g, p, pr).err, /Gründergruppe|Gründer/);
  }
  assert.equal(pf.brand?.ads ?? adsRow.cur, adsRow.cur, 'ohne Bestätigung unverändert');
  rm.confirm(a, pr.id);
  assert.equal(pf.brand.ads, target, 'Gründer: über firm.brand gesetzt');
  await rm.drain();
  store.close?.();
});

// ================================================================ Versand
test('Mit der Vorstandsmappe kommt der Bogen nach Formulare; täglich nur mit eingeschalteter Einstellung', { timeout: 120_000 }, async () => {
  const { g, store, a, pf, clock } = await firmWorld(berlin(2026, 12, 16, 12, 0));
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { hv: { on: false }, prospekt: { on: false }, formulare: { on: false } });
  assert.equal(rm.view(a).prefs.beschluss.on, false, 'Vorgabe: aus');
  const mine = () => [...rm.forms.values()].filter((f) => f.pid === a.id && f.kind === 'beschluss');
  // Vorstandsmappe: Bogen im selben Auftrag
  rm.enqueue(a.id, 'vorstand', { key: rm.refKey(pf.symbol, clock.t), ref: pf.symbol });
  await rm.drain();
  const paths = () => cloud(env).map((d) => d.path);
  assert.ok(paths().some((p) => /^\/WiBoSim\/Mappen\/Vorstandsmappe /.test(p)), paths().join(', '));
  assert.equal(mine().length, 1);
  const m1 = mine()[0];
  assert.ok(m1.withMappe && m1.state === 'offen' && m1.dir === 'Formulare');
  assert.ok(paths().includes(`/WiBoSim/Formulare/${m1.name}`));
  // Donnerstag 08:30: Einstellung aus → kein Formular-Auftrag
  clock.t = berlin(2026, 12, 17, 8, 30);
  rm.tick(clock.t);
  assert.equal([...(rm.busy ? [rm.busy] : []), ...rm.queue].filter((j) => j.kind === 'formulare').length, 0, 'aus: nichts');
  await rm.drain();
  assert.equal(mine().length, 1);
  // Einstellung an (nur der Bogen, die übrigen Formulare bleiben aus)
  rm.setPrefs(a, { beschluss: { on: true } });
  assert.equal(rm.view(a).prefs.beschluss.on, true);
  assert.equal(rm.view(a).prefs.formulare.on, false);
  clock.t = berlin(2026, 12, 18, 8, 30);
  rm.tick(clock.t);
  await rm.drain();
  const daily = mine().filter((f) => f.auto);
  assert.equal(daily.length, 1, 'täglich: ein Bogen');
  assert.equal(daily[0].state, 'offen');
  assert.ok(![...rm.forms.values()].some((f) => f.pid === a.id && f.auto && f.kind !== 'beschluss'), 'übrige Formulare des Tages bleiben aus');
  // der ältere Bogen (mit der Mappe) gilt als erledigt und ist vom Gerät entfernt (Vorgabe „entfernen“), die Mappe bleibt
  assert.equal(m1.state, 'erledigt');
  assert.equal(m1.dir, null);
  assert.ok(!paths().some((p) => p.endsWith(m1.name)), paths().join(', '));
  assert.ok(paths().some((p) => /^\/WiBoSim\/Mappen\/Vorstandsmappe /.test(p)), 'Vorstandsmappe bleibt');
  // Wochenende: nichts
  rm.tick(berlin(2026, 12, 19, 8, 30));
  assert.equal(rm.queue.filter((j) => j.kind === 'formulare').length, 0);
  // Einstellungen: nur boolesch
  assert.equal(S.cleanPrefs({ beschluss: { on: 'nein' } }, rm.view(a).prefs).beschluss.on, true);
  assert.equal(S.cleanPrefs({ beschluss: { on: false } }, rm.view(a).prefs).beschluss.on, false);
  await rm.drain();
  store.close?.();
});
