// reMarkable, Schritt 8: Beschlussbogen mit Kapitalmaßnahme, Absicherung (Energie, Rohstoffe, Dollar) und Verantwortung
// (Umbau, Nachhaltigkeitsbericht). Zeilen nur, wenn der Spieler den Hebel jetzt ändern darf (notiert, Grenzen der
// Absicherung, Rating eingeschaltet, Umbau/Bericht noch nicht in diesem Quartal); Kreuze aus rmsynth → Vorschlag →
// Bestätigung im Spiel → derselbe Weg wie die Oberfläche (firm.decide, firm.hedge, firm.esg); Verwerfen ändert nichts;
// fremde Spieler 404; scheitert eine Prüfung, bleibt der Vorschlag offen mit dem Wortlaut des Spiels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm8-'));
const SRC = path.dirname(fileURLToPath(import.meta.url));
const FAKE = path.join(SRC, '..', 'test', 'fake-rmapi.mjs');
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const S = await import('./remarkable/service.js');
const F = await import('./remarkable/formulare.js');
const B = await import('./remarkable/beschluss.js');
const P = await import('./remarkable/pdf.js');
const FM = await import('./firmmodel.js');
const FR = await import('./firmrules.js');
const ESG = await import('./firmesg.js');
const Y = await import('../test/rmsynth.js');
const { pdfText } = await import('../test/pdftext.js');

settings.news.enabled = false;
Object.assign(settings.game, { firmInsideEvents: false, rivalsEnabled: false, ipoEveryDays: 0, firmLobbyScandal: 0 });
const KEY = 'k'.repeat(16) + 'Schluessel-fuer-Tests-0123456789';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.eyJkZXZpY2UiOiJ0ZXN0LWdlcmFldCJ9.GEHEIM-geraete-token-0123456789abcdef';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rm8t-'));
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
function annotate(env, docPath, buf) {
  const dir = `${env.RMAPI_FAKE_LOG}.docs`;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${path.basename(docPath)}.rmdoc`), buf);
  const c = JSON.parse(fs.readFileSync(cloudFile(env), 'utf8'));
  const d = c.docs.find((x) => x.path === docPath);
  assert.ok(d, `${docPath} liegt nicht in der Cloud`);
  d.v = (d.v ?? 1) + 1;
  d.t = (d.t ?? Date.now()) + 1000;
  fs.writeFileSync(cloudFile(env), JSON.stringify(c));
}
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };

/** Spiel mit einer Spielerfirma nach dem ersten Quartalsbericht (Startup) */
async function startupWorld({ sector = 'tech', t0 = berlin(2026, 12, 16, 11, 0) } = {}) {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: t0 };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  a.xp = 3000; a.cash += 150_000;
  g.firm.found(a, { ...FOUND, name: 'Kiesel Werke', sector });
  const pf = g.firm.firmOf(a.id);
  for (let i = 0; i < 200 && pf.reports < 1; i++) day(g);
  day(g, 3);
  return { g, store, a, pf, clock };
}
/** notierte Spielerfirma (wie firmctl.test.js), danach bis die Vorstandssitzung wieder offen ist */
async function listedWorld({ sector = 'tech' } = {}) {
  const store = new Store(fs.mkdtempSync(path.join(TMP, 'g-')));
  const clock = { t: berlin(2026, 12, 16, 11, 0) };
  const g = new Game({ store, now: () => clock.t });
  const a = (await g.register({ name: 'Rita Remark', password: 'GeheimesPasswort99!' })).player;
  a.xp = 3000; a.cash += 150_000;
  const other = (await g.register({ name: 'Anton Anleger', password: 'GeheimesPasswort99!' })).player;
  other.xp = 3000;
  g.firm.found(a, { ...FOUND, name: 'Lindgrund Werke', sector });
  const pf = g.firm.firmOf(a.id);
  day(g, 2 * settings.game.quarterDays + 1);
  const minRev = settings.game.firmIpoMinRevenue;
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(a, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = minRev;
  assert.equal(pf.status, 'listed');
  for (let i = 0; i < 200 && !g.firm.boardOpen(pf); i++) day(g);
  assert.ok(g.firm.boardOpen(pf), 'Vorstand tagt');
  return { g, store, a, other, pf, clock };
}
const model = (g, p) => F.formModel(g, p, 'beschluss', { id: 'BB-7K3QX', now: g.clock.now() });
const levers = (m) => m.rows.map((r) => r.lever);
const rowOf = (m, lever, inst) => m.rows.find((r) => r.lever === lever && (!inst || r.inst === inst));
const optsOf = (r) => r.options.map((o) => o.v);
/** offene Absicherung direkt an der Firma (wie nach firm.hedge, ohne Buchung) */
const openHedge = (g, pf, inst, frac) => pf.hedges.push({ id: `t${pf.hedges.length}`, inst, side: 'long', frac, notional: 1000, lock: 1, day: g.day, due: g.day + 40, fee: 0 });

// ================================================================ Stufen = Spiel
test('Stufen und Schlüssel des Bogens = Spiel (firmmodel CAPITAL, firmrules HEDGE/HEDGE_FEE, firmesg umbau/bericht)', () => {
  const keys = (id) => B.LEVERS.find((l) => l.id === id).opts.map(([v]) => v);
  assert.deepEqual(keys('capital').sort(), Object.keys(FM.CAPITAL).sort());
  assert.equal(B.LEVERS.find((l) => l.id === 'capital').none, 'keine');
  assert.deepEqual(Object.keys(B.HEDGE_LABEL).sort(), Object.keys(FR.HEDGE).sort());
  for (const [k, l] of Object.entries(B.HEDGE_LABEL)) assert.equal(l, FR.HEDGE[k].label, k);
  assert.equal(B.HEDGE_FEE, FR.HEDGE_FEE);
  assert.ok(B.HEDGE_QUARTERS >= 1 && B.HEDGE_QUARTERS <= FR.HEDGE_MAX_Q);
  for (const v of keys('hedge').filter((x) => x !== 'keine')) assert.ok(Number(v) > 0 && Number(v) <= 2, v);
  assert.deepEqual(keys('umbau').filter((x) => x !== 'keine').sort(), Object.keys(ESG.ESG.umbau).sort());
  assert.deepEqual(keys('bericht').filter((x) => x !== 'keine').sort(), ['offensiv', 'sachlich']);
  for (const [k, list] of Object.entries(B.HINT_MORE)) for (const [lev] of list) assert.ok(B.LEVERS.some((l) => l.id === lev), k);
  assert.equal(B.HINT_LEVER.energie[0], 'hedge');
});

// ================================================================ Zeilen nur, wenn erlaubt
test('Zeilen nur, wenn erlaubt: Kapital nur notiert, Absicherung nach Bezugsgröße und Grenzen, Verantwortung nur mit Rating', async () => {
  const { g, store, a, pf } = await startupWorld({ sector: 'auto' });
  let m = model(g, a);
  // Startup: keine Kapitalmaßnahme; Absicherung: Instrumente mit eigenem Bedarf, größte Bezugsgröße zuerst, höchstens 2
  assert.ok(!levers(m).includes('capital'));
  const ctl = g.firm.view(a).firm.ctl;
  const want = Object.keys(FR.HEDGE).filter((k) => !FR.exposureIsMin(pf.sector, k)).sort((x, y) => ctl.exposure[y] - ctl.exposure[x]).slice(0, 2);
  assert.ok(want.length === 2 && Object.keys(FR.HEDGE).filter((k) => !FR.exposureIsMin(pf.sector, k)).length > 2, 'Autobau: mehr als zwei Instrumente');
  assert.deepEqual(m.rows.filter((r) => r.lever === 'hedge').map((r) => r.inst), want);
  const h0 = rowOf(m, 'hedge', want[0]);
  assert.deepEqual(optsOf(h0), ['keine', '0.25', '0.5', '1']);
  assert.equal(h0.cur, 'keine');
  assert.match(h0.head, /Energie und Rohstoffe absichern/);
  assert.match(h0.sub, /^Bezugsgröße \(100 %\): .*\nGebühr für 2 Quartale: 25 % [\d.]+ € · 50 % [\d.]+ € · 100 % [\d.]+ €$/);
  assert.doesNotMatch(h0.sub, /etwa/, 'genaue Gebühr, nicht „etwa“');
  // genau der Betrag, den firm.hedge bucht (dieselbe Rechnung wie firmops hedgeQuote)
  const fee100 = Number(h0.sub.match(/100 % ([\d.]+) €$/)[1].replace(/\./g, ''));
  assert.equal(fee100, B.hedgeFee(ctl, want[0], 1));
  assert.deepEqual(levers(m).slice(-2), ['umbau', 'bericht']);
  assert.match(rowOf(m, 'umbau').sub, /kleiner etwa .*großer etwa/);
  // Grenze je Instrument (offene Absicherungen zählen mit): nur passende Stufen, ohne passende Stufe keine Zeile
  openHedge(g, pf, want[0], 0.6);
  m = model(g, a);
  assert.deepEqual(optsOf(rowOf(m, 'hedge', want[0])), ['keine', '0.25', '0.5']);
  assert.match(rowOf(m, 'hedge', want[0]).curLabel, /60 % abgesichert/);
  openHedge(g, pf, want[0], 0.8);
  m = model(g, a);
  assert.ok(!rowOf(m, 'hedge', want[0]), 'Grenze erreicht: Zeile fehlt');
  assert.deepEqual(m.rows.filter((r) => r.lever === 'hedge').map((r) => r.inst).length, 2, 'das nächste Instrument rückt nach');
  // sechs offene Absicherungen: keine Zeile
  for (let i = pf.hedges.length; i < 6; i++) openHedge(g, pf, 'oel', 0.1);
  m = model(g, a);
  assert.ok(!levers(m).includes('hedge'));
  pf.hedges = [];
  // Umbau in diesem Quartal schon: keine Zeile; Bericht auch: keine Verantwortung
  ESG.ensure(pf, g.firm);
  pf.esg.umbauQ = pf.reports;
  m = model(g, a);
  assert.deepEqual(levers(m).filter((l) => l === 'umbau' || l === 'bericht'), ['bericht']);
  assert.ok(rowOf(m, 'bericht').head, 'Kopf rückt zum Bericht');
  pf.esg.reportQ = pf.reports;
  m = model(g, a);
  assert.ok(!levers(m).some((l) => l === 'umbau' || l === 'bericht'));
  pf.esg.umbauQ = -1; pf.esg.reportQ = -1;
  // Rating abgeschaltet: keine Verantwortung; Steuerung abgeschaltet: auch keine Absicherung
  settings.game.firmEsg = false;
  try {
    m = model(g, a);
    assert.ok(!levers(m).some((l) => l === 'umbau' || l === 'bericht'));
    assert.ok(levers(m).includes('hedge'));
  } finally { settings.game.firmEsg = true; }
  settings.game.firmCtlEnabled = false;
  try {
    m = model(g, a);
    assert.ok(!levers(m).some((l) => ['hedge', 'umbau', 'bericht', 'wage', 'ads'].includes(l)));
  } finally { settings.game.firmCtlEnabled = true; }
  // Empfehlung „Energie“: Absicherung des Energie-Instruments, kleiner Umbau mit Wirkung
  const daily = { hints: [{ k: 'energie', lvl: 'hint', gain: 12_000, title: 'Energiepreise über normal' }] };
  const view = g.firm.view.bind(g.firm);
  g.firm.view = (p) => { const v = view(p); v.firm.daily = daily; return v; };
  try {
    m = model(g, a);
    const energy = m.rows.find((r) => r.lever === 'hedge' && r.inst !== 'usd');
    assert.equal(energy.rec?.v, '0.5');
    assert.match(energy.rec.effect, /Terminpreis/);
    assert.ok(m.rows.filter((r) => r.lever === 'hedge' && r.rec).length === 1, 'nur eine Absicherung empfohlen');
    assert.equal(rowOf(m, 'umbau').rec?.v, 'klein');
    assert.match(rowOf(m, 'umbau').rec.effect, /je Quartal/);
  } finally { g.firm.view = view; }
  // Seiten: Move und Paper Pro mit allen Zeilen, Kästchen auf der Seite
  for (const dev of ['move', 'pro', 'rm2']) {
    const G = F.geometry(dev), lay = F.formLayout(m, dev);
    assert.deepEqual(lay.groups.map((x) => x.key), m.rows.map((r) => `${r.key}.v`));
    for (const o of lay.groups.flatMap((x) => x.opts)) assert.ok(o.p < lay.pages && o.y + o.h <= G.H - G.formFoot && o.x + o.w <= G.W - G.M + 0.1, `${dev}: ${o.v}`);
    assert.ok(lay.pages <= 2, `${dev}: ${lay.pages} Seiten`);
  }
  store.close?.();
});

test('Seitenzahl: notierte Firma mit allen Teilen und Empfehlungen höchstens zwei Seiten am Move (Lage = PDF), Inhalt vollständig', { timeout: 180_000 }, async () => {
  const { g, store, a } = await listedWorld({ sector: 'auto' });
  const daily = { hints: [{ k: 'energie', lvl: 'hint', gain: 12_000, title: 'Energiepreise über normal' }, { k: 'forschung', lvl: 'hint', gain: 30_000, title: 'Forschung zu knapp' }, { k: 'werbung', lvl: 'hint', gain: 8_000, title: 'Werbung lohnt nicht' }] };
  const view = g.firm.view.bind(g.firm);
  g.firm.view = (p) => { const v = view(p); v.firm.daily = daily; return v; };
  try {
    const m = model(g, a);
    // alle Teile: Vorstandssitzung mit Dividende, Prognose und Kapital, Lohn, Werbung, zwei Absicherungen, Umbau, Bericht
    assert.deepEqual(levers(m), ['price', 'invest', 'focus', 'debt', 'payout', 'guidance', 'capital', 'wage', 'ads', 'hedge', 'hedge', 'umbau', 'bericht']);
    for (const dev of ['move', 'pro', 'rm2']) {
      const G = F.geometry(dev), lay = F.formLayout(m, dev);
      assert.ok(lay.pages <= 2, `${dev}: ${lay.pages} Seiten`);
      for (const o of lay.groups.flatMap((x) => x.opts)) assert.ok(o.p < lay.pages && o.y + o.h <= G.H - G.formFoot && o.x + o.w <= G.W - G.M + 0.1, `${dev}: ${o.v}`);
      // Kästchen einer Zeile überlappen sich nicht, Beschriftung hat Platz bis zum nächsten Kästchen
      for (const gr of lay.groups) {
        const xs = gr.opts.filter((o) => o.y === gr.opts[0].y).map((o) => o.x);
        for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= G.b + G.tg + 18, `${dev} ${gr.key}: Abstand ${xs[i] - xs[i - 1]}`);
      }
      // vier Stufen (Kredit, Dividende, Absicherung) in einer Zeile
      for (const lev of ['debt', 'payout']) {
        const gr = lay.groups.find((x) => x.key === `${rowOf(m, lev).key}.v`);
        assert.equal(new Set(gr.opts.map((o) => o.y)).size, 1, `${dev}: ${lev} einzeilig`);
      }
    }
    if (await P.pdfReady()) {
      const r = await F.formPdf({ ...m, layout: F.formLayout(m, 'move') }, { dev: 'move' });
      assert.ok(r.pages <= 2, `PDF ${r.pages} Seiten`);
      const txt = pdfText(r.pdf).join('\n');
      for (const re of [/Vorstandssitzung · alle Kreuze zusammen ein Beschluss je Quartal/, /Verschuldungsziel/, /Dividendenquote/, /Kapitalmaßnahme/, /Lohnniveau/, /Werbebudget/,
        /Bezugsgröße \(100 %\)/, /Gebühr für 2 Quartale: 25 % [\d.]+ € · 50 % [\d.]+ € · 100 % [\d.]+ €/, /Empfohlen: 50 %/, /Nachhaltigkeitsbericht/]) assert.match(txt, re);
    }
  } finally { g.firm.view = view; }
  store.close?.();
});

test('Kapitalmaßnahme: nur notiert und mit offener Vorstandssitzung, Kreuz → firm.decide mit capital', { timeout: 180_000 }, async () => {
  const { g, store, a, other, pf } = await listedWorld();
  const m = model(g, a);
  const cap = rowOf(m, 'capital');
  assert.ok(cap, 'notiert: Kapitalmaßnahme');
  assert.deepEqual(optsOf(cap), ['keine', 'rueckkauf', 'kapitalerhoehung']);
  assert.equal(cap.cur, 'keine');
  assert.equal(cap.group, 'board');
  assert.ok(levers(m).includes('payout') && levers(m).includes('guidance'));
  // Vorschlag: Kapital gehört zum einen Beschluss der Sitzung
  const props = B.buildLevers(m, { [`${cap.key}.v`]: { state: 'ok', value: 'kapitalerhoehung' }, [`${rowOf(m, 'price').key}.v`]: { state: 'ok', value: pf.levers.price } });
  assert.equal(props.length, 1);
  assert.equal(props[0].values.group, 'board');
  assert.deepEqual(props[0].values.changes, { capital: 'kapitalerhoehung' });
  // nur „keine“ angekreuzt: kein Vorschlag
  assert.equal(B.buildLevers(m, { [`${cap.key}.v`]: { state: 'ok', value: 'keine' } }).length, 0);
  // fremder Spieler: kein Bogen, keine Ausführung
  assert.throws(() => model(g, other), (e) => e.status === 404);
  assert.throws(() => B.executeLever(g, other, props[0]), (e) => e.status === 403);
  const s = g.firm.stockOf(pf);
  const shares = s.shares;
  const seen = [];
  const decide = g.firm.decide.bind(g.firm);
  g.firm.decide = (p, d) => { seen.push(d); return decide(p, d); };
  const r = B.executeLever(g, a, props[0]);
  assert.deepEqual(seen, [{ capital: 'kapitalerhoehung' }]);
  assert.match(r.text, /Kapitalmaßnahme „Kapitalerhöhung“/);
  assert.ok(s.shares > shares, 'neue Aktien ausgegeben');
  assert.equal(g.firm.boardOpen(pf), false);
  // danach: keine Zeilen der Sitzung mehr; die Ausführung scheitert mit dem Wortlaut des Spiels
  assert.ok(!levers(model(g, a)).includes('capital'));
  assert.throws(() => B.executeLever(g, a, props[0]), /schon entschieden/);
  store.close?.();
});

// ================================================================ Ende zu Ende
test('Kreuze → Vorschläge → Bestätigung: Absicherung über firm.hedge, Umbau und Bericht über firm.esg; Verwerfen, fremde Spieler, gescheiterte Prüfung', { timeout: 180_000 }, async () => {
  const { g, store, a, pf } = await startupWorld();
  const env = envFor();
  const rm = new S.Remarkable(g, { store, env, fetch: fakeFetch(), cfg: () => cfg, playerGapMs: 0, render: stub });
  await rm.pair(a, 'abcd2345');
  rm.setPrefs(a, { formulare: { on: false }, hv: { on: false }, prospekt: { on: false } });
  const b = (await g.register({ name: 'Otto Ohnefirma', password: 'GeheimesPasswort99!' })).player;
  await rm.pair(b, 'abcd2345');
  // zwei Bögen: der erste wird bestätigt, der zweite scheitert an den Grenzen bzw. „einmal je Quartal“
  rm.sendForm(a, 'beschluss');
  await rm.drain();
  rm.sendForm(a, 'beschluss');
  await rm.drain();
  const forms = [...rm.forms.values()].filter((f) => f.pid === a.id && f.kind === 'beschluss').sort((x, y) => x.created - y.created || x.id.localeCompare(y.id));
  assert.equal(forms.length, 2);
  const [f1, f2] = forms;
  const hedgeRows = f1.model.rows.filter((r) => r.lever === 'hedge');
  assert.deepEqual(hedgeRows.map((r) => r.inst), ['usd', 'strom'], 'Technik: Dollar vor Strom');
  const k = (f, lev, inst) => `${rowOf(f.model, lev, inst).key}.v`;
  // Bogen 1: Strom 100 %, Dollar „keine“ (bleibt), Umbau klein, Bericht sachlich
  annotate(env, `/WiBoSim/Formulare/${f1.name}`, Y.synthRmdoc({ layout: f1.layout, marks: [
    { key: k(f1, 'hedge', 'strom'), v: '1' }, { key: k(f1, 'hedge', 'usd'), v: 'keine' }, { key: k(f1, 'umbau'), v: 'klein' }, { key: k(f1, 'bericht'), v: 'sachlich' },
  ] }));
  // Bogen 2: Strom 100 % (passt nach Bogen 1 nicht mehr: 100 % + 100 % > 150 %), Dollar 25 % (wird verworfen), Umbau groß
  annotate(env, `/WiBoSim/Formulare/${f2.name}`, Y.synthRmdoc({ layout: f2.layout, marks: [
    { key: k(f2, 'hedge', 'strom'), v: '1' }, { key: k(f2, 'hedge', 'usd'), v: '0.25' }, { key: k(f2, 'umbau'), v: 'gross' },
  ] }));
  rm.enqueue(a.id, 'abholen', { free: true });
  await rm.drain();
  const props = () => rm.backView(a).proposals.filter((x) => x.type === 'beschluss');
  const find = (f, group, inst) => props().find((x) => x.form === f.id && x.values.group === group && (!inst || x.values.inst === inst));
  const hS1 = find(f1, 'hedge', 'strom'), esg1 = find(f1, 'esg');
  const hS2 = find(f2, 'hedge', 'strom'), hU2 = find(f2, 'hedge', 'usd'), esg2 = find(f2, 'esg');
  assert.ok(hS1 && esg1 && hS2 && hU2 && esg2, JSON.stringify(props().map((x) => [x.form, x.values.group, x.values.inst])));
  assert.ok(!find(f1, 'hedge', 'usd'), 'nur „keine“ angekreuzt: kein Vorschlag');
  assert.deepEqual(hS1.values.changes, { hedge: '1' });
  assert.deepEqual(esg1.values.changes, { umbau: 'klein', bericht: 'sachlich' }, 'Umbau und Bericht: ein Vorschlag');
  assert.match(hS1.text, /^Absicherung [A-Z0-9]+: Strom absichern: 100 %$/);
  assert.ok(hS1.live.warn.some((w) => /Bankgebühr [\d.]+ €/.test(w)));
  assert.equal(hS1.live.exact, true);
  assert.equal(hS1.live.costLabel, 'Bankgebühr');
  // zwei Bögen zusammen: Strom 100 % + 100 % > 150 % – der spätere Vorschlag wird schon vor der Bestätigung abgelehnt
  assert.equal(hS2.live.err, 'Strom: zusammen mit 100 % aus einem früheren, noch offenen Vorschlag wären es 200 % – höchstens 150 % der Bezugsgröße. Passen würden noch 25 % oder 50 %. Bitte einen der Vorschläge verwerfen.');
  assert.equal(hU2.live.err, '', 'anderes Instrument: passt');
  // ohne Bestätigung passiert nichts
  assert.equal(pf.hedges.length, 0);
  assert.equal(pf.esg?.umbauQ ?? -1, -1);
  // fremder Spieler: nicht gefunden
  assert.throws(() => rm.confirm(b, hS1.id), (e) => e.status === 404);
  assert.throws(() => rm.reject(b, hS1.id), (e) => e.status === 404);
  // Bestätigung: derselbe Weg wie die Aktionen firmHedge und firmEsg
  const seen = [];
  const hedge = g.firm.hedge.bind(g.firm), esg = g.firm.esg.bind(g.firm);
  g.firm.hedge = (p, o) => { seen.push(['hedge', p.id, o]); return hedge(p, o); };
  g.firm.esg = (p, o) => { seen.push(['esg', p.id, o]); return esg(p, o); };
  const cash0 = g.firm.stockOf(pf).fund.bs?.cash;
  const feeShown = hS1.live.cost;
  const r1 = rm.confirm(a, hS1.id);
  assert.match(r1.text, /^Beschlossen: Strom absichern „100 %“/);
  assert.deepEqual(seen[0], ['hedge', a.id, { inst: 'strom', side: 'long', frac: 1, quarters: 2 }]);
  assert.equal(pf.hedges.length, 1);
  assert.equal(pf.hedges[0].inst, 'strom');
  assert.equal(pf.hedges[0].frac, 1);
  assert.equal(pf.hedges[0].side, 'long');
  assert.equal(pf.hedges[0].due - pf.hedges[0].day, 2 * (settings.game.quarterDays ?? 21), 'Laufzeit 2 Quartale');
  assert.ok(pf.hedges[0].fee > 0, 'Gebühr gebucht');
  assert.equal(pf.hedges[0].fee, feeShown, 'gezeigte Gebühr = gebuchte Gebühr');
  if (Number.isFinite(cash0)) assert.ok(g.firm.stockOf(pf).fund.bs.cash <= cash0);
  rm.confirm(a, esg1.id);
  assert.deepEqual(seen.slice(1).map((x) => x[2]), [{ op: 'umbau', size: 'klein', over: false }, { op: 'bericht', tone: 'sachlich' }]);
  assert.equal(pf.esg.umbauQ, pf.reports, 'Umbau gebucht');
  assert.equal(pf.esg.reportQ, pf.reports, 'Bericht veröffentlicht');
  assert.ok(pf.esg.pay.some((x) => x.label === 'kleiner Umbau'));
  // Verwerfen: nichts geändert
  rm.reject(a, hU2.id);
  assert.equal(props().find((x) => x.id === hU2.id).status, 'verworfen');
  assert.ok(!pf.hedges.some((h) => h.inst === 'usd'));
  // Bogen 2: Grenze je Instrument und „ein Umbau je Quartal“ – Wortlaut des Spiels, Vorschlag bleibt offen
  assert.match(props().find((x) => x.id === hS2.id).live.err, /^Strom: höchstens 150 % der Bezugsgröße – offen sind schon 100 %, mit 100 % wären es 200 %\. Passen würden noch 25 % oder 50 %/);
  assert.throws(() => rm.confirm(a, hS2.id), /Höchstens 150 % der Bezugsgröße je Instrument \(offen: 100 %\)/);
  assert.equal(props().find((x) => x.id === hS2.id).status, 'offen');
  assert.match(props().find((x) => x.id === hS2.id).note, /^Nicht ausgeführt: Höchstens 150 %/);
  assert.equal(pf.hedges.length, 1);
  assert.throws(() => rm.confirm(a, esg2.id), /Höchstens ein Umbau je Quartal/);
  assert.equal(props().find((x) => x.id === esg2.id).status, 'offen');
  assert.equal(pf.esg.pay.length, 1, 'kein zweiter Umbau');
  // nach den Grenzen: ein neuer Bogen bietet Strom nur noch bis 50 % (100 % offen), Umbau und Bericht nicht mehr
  const m = model(g, a);
  assert.deepEqual(optsOf(rowOf(m, 'hedge', 'strom')), ['keine', '0.25', '0.5']);
  assert.match(rowOf(m, 'hedge', 'strom').curLabel, /100 % abgesichert/);
  assert.ok(!levers(m).includes('umbau') && !levers(m).includes('bericht'));
  assert.ok(!JSON.stringify([rm.backView(a), rm.adminView(), rm.view(a)]).includes(TOKEN.slice(-20)));
  await rm.drain();
  store.close?.();
});

test('Satz: Absicherung und Verantwortung im PDF (Gebühr, Kopf, „keine“), höchstens zwei Seiten am Move', async () => {
  if (!(await P.pdfReady())) return;
  const { g, store, a } = await startupWorld();
  const m = model(g, a);
  const r = await F.formPdf({ ...m, layout: F.formLayout(m, 'move') }, { dev: 'move' });
  assert.ok(r.pages <= 2, `${r.pages} Seiten`);
  const txt = pdfText(r.pdf).join('\n');
  for (const re of [/Energie und Rohstoffe absichern/, /Strom absichern/, /US-Dollar absichern/, /Gebühr für 2 Quartale/, /Nachhaltiger Umbau/, /Nachhaltigkeitsbericht/, /keine/, /vertraulich/i]) assert.match(txt, re);
  store.close?.();
});

test('Absicherung: genaue Gebühr und Summe mehrerer Vorschläge gegen die Grenzen (je Instrument, sechs offene)', () => {
  const ctl = { exposure: { strom: 1_000_000, gas: 400_000 }, hedgeMaxK: 1.5, hedgeFee: 0.012, hedgeFeeK: 0.91, hedgeOpenMax: 6, hedges: [] };
  const v = (inst, frac) => ({ inst, changes: { hedge: String(frac) } });
  // 1,2 % × 2 Quartale × 50 % × 1.000.000 € × 0,91 = 10.920 €
  const ok = B.hedgeCheck(ctl, v('strom', 0.5));
  assert.equal(ok.fee, 10_920);
  assert.equal(ok.err, '');
  assert.match(ok.warn[0], /^Bankgebühr 10\.920 € \(1,2 % des Nennwerts 500\.000 € je Quartal, 2 Quartale, mit Finanzvorstand 9 % günstiger\)/);
  // frühere Vorschläge zählen mit: 1 + 1 > 1,5, anderes Instrument stört nicht
  assert.match(B.hedgeCheck(ctl, v('strom', 1), [v('strom', 1)]).err, /zusammen mit 100 % .* wären es 200 % – höchstens 150 %.*Passen würden noch 25 % oder 50 %/);
  assert.equal(B.hedgeCheck(ctl, v('strom', 0.5), [v('strom', 1)]).err, '');
  assert.equal(B.hedgeCheck(ctl, v('gas', 1), [v('strom', 1)]).err, '');
  // sechs offene: keine weitere; fünf offene + ein früherer Vorschlag: der spätere geht nicht mehr
  const five = { ...ctl, hedges: Array.from({ length: 5 }, () => ({ inst: 'gas', frac: 0.1 })) };
  assert.equal(B.hedgeCheck(five, v('strom', 0.25)).err, '');
  assert.match(B.hedgeCheck(five, v('strom', 0.25), [v('gas', 0.25)]).err, /^Zusammen mit einem früheren, noch offenen Vorschlag wären es mehr als 6 offene Absicherungen/);
  const six = { ...ctl, hedges: Array.from({ length: 6 }, () => ({ inst: 'gas', frac: 0.1 })) };
  assert.match(B.hedgeCheck(six, v('strom', 0.25)).err, /^Es sind schon 6 Absicherungen offen/);
  // Bogen: bei fünf offenen nur noch eine Absicherungszeile
  assert.equal(B.hedgeFee(ctl, 'gas', 1), Math.round(0.012 * 2 * 400_000 * 0.91));
});
