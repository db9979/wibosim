// Lieferkette der Spielerfirmen, Stufe 0 (firmsc.js, firmdepth.js, firmops.js) – docs/LIEFERKETTE.md Abschnitt 11:
// Migration ohne Sprung, gleiche Folge des Gewinnniveaus mit und ohne Stufe 0, fester Zufall ohne Math.random,
// Preisklasse bei der Markteinführung und beim Relaunch, Nachfolger, Entscheidungen mit Frist, Autopilot und
// Überlastungsschutz, Einmalanteile, Ansichten (vertraulich und öffentlich).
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
const R = await import('./firmrules.js');
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');
const SC = await import('./firmsc.js');
const SR = await import('./scrules.js');
const { scInside } = await import('./firminside.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;
// Produktmechanik ab null: ohne Startprodukte der Gründung (eigene Tests in firmstart.test.js)
settings.game.firmStartProducts = 0;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmsc-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen robuste Antriebsteile für Landmaschinen in Wiborien.', capital: 25_000, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Birkfeld', 'Dornau', 'Eschental', 'Fohlenweg', 'Grauwacke', 'Holderbach', 'Immengrund', 'Kalmus', 'Lindau', 'Mergel'];
async function startup(g, { sector = 'industry', price = 'masse' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Chefin${n}${no}`);
  g.firm.found(p, { ...FOUND, levers: { ...FOUND.levers, price }, name: `${n} Technik`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}
/** Math.random wirft während fn – die Lieferkette würfelt nur mit festem Zufall */
function noRandom(fn) {
  const r = Math.random;
  Math.random = () => { throw new Error('Math.random in der Lieferkette'); };
  try { return fn(); } finally { Math.random = r; }
}
const STAGE0 = ['cls', 'bill', 'store', 'q', 'qOld', 'succ', 'pred', 'u', 'V', 'DB', 'Vprev'];
const strip = (p) => { for (const k of STAGE0) delete p[k]; return p; };

test('Migration ohne Sprung: Stückrechnung an alten Produkten ändert weder Konsens noch Kasse, Bilanz oder Wirkung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  C.ensure(pf); D.ensure(pf, g.firm);
  D.launch(g.firm, pf, s, { name: 'Pressenwerk', kind: 'std', size: 'mittel' }, 0.06);
  D.launch(g.firm, pf, s, { name: 'Greiferarm', kind: 'std', size: 'klein' }, 0.03);
  toReport(g, pf);
  // Spielstand von vor Stufe 0: ohne Stückrechnung und ohne pf.sc
  for (const p of pf.products) strip(p);
  delete pf.sc;
  const before = { c: s.fund.consensus, eq: s.fund.bs.eq, nd: s.fund.bs.nd, book: pf.ctlBook, cur: pf.products.map((p) => p.cur), bridge: JSON.stringify(pf.bridge) };
  noRandom(() => D.ensure(pf, g.firm));
  SC.ensure(g.firm, pf);
  assert.equal(s.fund.consensus, before.c, 'Konsens bitgleich');
  assert.equal(s.fund.bs.eq, before.eq, 'Eigenkapital bitgleich');
  assert.equal(s.fund.bs.nd, before.nd, 'Nettoschulden bitgleich');
  assert.equal(pf.ctlBook, before.book, 'keine Buchung');
  assert.deepEqual(pf.products.map((p) => p.cur), before.cur, 'Wirkung je Produkt bitgleich');
  assert.equal(JSON.stringify(pf.bridge), before.bridge, 'Gewinnbrücke unverändert');
  for (const p of pf.products) {
    assert.ok(p.u && p.bill.length >= 2 && SR.CLASSES[p.cls] && SR.STORES[p.store], 'Stückrechnung angelegt');
    assert.equal(p.cls, 'mittel', 'Massenpreis → mittel');
    assert.equal(p.q, 60);
    assert.ok(p.qOld, 'zählt nicht für die Zufriedenheit');
    // aktuelle Wirkung = Absatz × Stückbeitrag ÷ E0
    assert.ok(Math.abs(p.V * (p.u.P - p.u.k) - p.cur * p.u.E0) <= 0.01 * (p.u.P - p.u.k) + 1e-6 * p.u.E0);
  }
  assert.equal(SR.qualityInput(pf.products), 0, 'Migration verschiebt die Zufriedenheit nicht');
  // ein zweites ensure ändert nichts mehr
  const snap = JSON.stringify(pf.products);
  D.ensure(pf, g.firm);
  assert.equal(JSON.stringify(pf.products), snap);
  // ganz alte Stände (Produkte nur in projDone) ziehen ebenfalls ohne Buchung nach
  const old = { reports: 6, sector: 'industry', projDone: [{ name: 'Altpresse', kind: 'std', how: 'erfolgreich eingeführt', day: g.day - 3 * settings.game.quarterDays }] };
  D.ensure(old, g.firm);
  assert.equal(old.products[0].cur, R.PROJ_GAIN.std);
});

test('Ohne Drift: 12 Quartale mit und ohne Stufe 0 ergeben dieselbe Folge des Gewinnniveaus (Preise aus)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g, { sector: 'consumer', price: 'premium' });
  day(g, settings.game.quarterDays + 1);
  C.ensure(pf); D.ensure(pf, g.firm);
  D.launch(g.firm, pf, s, { name: 'Morgenkorn', kind: 'std', size: 'mittel' }, 0.05);
  D.launch(g.firm, pf, s, { name: 'Abendbrot', kind: 'std', size: 'gross' }, 0.07);
  const F = g.firm;
  const clone = (strip0) => {
    const q = structuredClone(pf);
    if (strip0) { for (const p of q.products) { strip(p); delete p.carry; } delete q.sc; }
    return { pf: q, s: { ...s, fund: structuredClone(s.fund) } };
  };
  const a = clone(true), b = clone(false);
  const seqA = [], seqB = [];
  const seed = F.sc;
  for (let i = 0; i < 12; i++) {
    a.pf.reports++; b.pf.reports++;
    F.sc = undefined;   // ohne Stufe 0: wie das Spiel vor der Lieferkette
    D.quarterProducts(F, a.pf, a.s);
    F.sc = seed;
    D.quarterProducts(F, b.pf, b.s);
    seqA.push(a.s.fund.consensus); seqB.push(b.s.fund.consensus);
  }
  F.sc = seed;
  assert.deepEqual(seqB, seqA, 'Gewinnniveau auf das Bit gleich');
  assert.deepEqual(b.pf.products.map((p) => p.cur), a.pf.products.map((p) => p.cur));
  // Abweichungsrechnung bleibt bei ausgeschalteten Preisen leer
  SC.quarter(F, pf, s);
  const h = pf.sc.hist.at(-1);
  assert.deepEqual(h.ab, { einkauf: 0, logistik: 0, vertrieb: 0 });
});

test('Fester Zufall: gleiche Firma und gleicher Seed ergeben dieselbe Stückliste und Qualität, kein Math.random', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g, { sector: 'auto' });
  day(g, 3);
  C.ensure(pf); D.ensure(pf, g.firm);
  const mk = () => ({ id: 'x1', name: 'Test', peak: 0.05, cur: 0, r0: pf.reports });
  const p1 = noRandom(() => SC.ensureProduct(g.firm, pf, s, mk(), { launch: true, project: { trail: [{ sig: 'stark', mode: 'plan' }], budget: 'normal' } }));
  const p2 = noRandom(() => SC.ensureProduct(g.firm, pf, s, mk(), { launch: true, project: { trail: [{ sig: 'stark', mode: 'plan' }], budget: 'normal' } }));
  assert.deepEqual(p1.bill, p2.bill);
  assert.equal(p1.q, p2.q);
  assert.equal(SC.scRand(g.firm, pf, 'a', 1), SC.scRand(g.firm, pf, 'a', 1));
  assert.notEqual(SC.scRand(g.firm, pf, 'a', 1), SC.scRand(g.firm, pf, 'a', 2));
  // Takt ohne Math.random
  noRandom(() => { SC.day(g.firm, pf); SC.dayAll(g.firm); SC.quarter(g.firm, pf, s); g.scIndex.day(g.day + 1); });
  // Seed bleibt über Speichern und Laden
  assert.equal(g.firm.snapshot().sc.seed, g.firm.sc.seed);
});

test('Preisklasse: Wahl vor der Markteinführung, Vorgabe aus dem Preishebel, Wechsel nur mit Relaunch', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, { sector: 'industry', price: 'premium' });
  day(g, settings.game.quarterDays + 1);
  C.ensure(pf); D.ensure(pf, g.firm);
  // Projekt bis zur Entscheidung vor der letzten Stufe treiben
  g.firm.project(p, { op: 'start', size: 'klein', budget: 'normal' });
  const x = pf.projects[0];
  const r = Math.random;
  Math.random = () => 0.01;   // jede Stufe gelingt
  try {
    for (let i = 0; i < 400 && pf.projects.includes(x) && !(x.pick && x.stage === R.STAGES.std.length - 1); i++) {
      day(g, 1);
      if (x.pick && x.stage < R.STAGES.std.length - 1) g.firm.project(p, { op: 'stage', id: x.id, choice: 'gruendlich' });
    }
  } finally { Math.random = r; }
  assert.ok(x.pick && x.stage === R.STAGES.std.length - 1, 'Entscheidung vor der Markteinführung');
  const pv = g.firm.view(p).firm.ctl.projects.find((y) => y.id === x.id).pick;
  assert.equal(pv.cls.def, 'hochwertig', 'Vorgabe aus dem Preishebel premium');
  assert.equal(pv.cls.options.length, 3);
  assert.throws(() => g.firm.project(p, { op: 'stage', id: x.id, choice: 'plan', cls: 'luxus' }), /Preisklasse/);
  for (const bad of ['__proto__', 'constructor', 'toString']) assert.throws(() => g.firm.project(p, { op: 'stage', id: x.id, choice: 'plan', cls: bad }), /Preisklasse/, bad);
  assert.equal(x.cls, undefined, 'abgelehnte Wahl setzt keine Klasse');
  g.firm.project(p, { op: 'stage', id: x.id, choice: 'plan', cls: 'guenstig' });
  Math.random = () => 0.01;
  try { for (let i = 0; i < 400 && pf.projects.includes(x); i++) day(g, 1); } finally { Math.random = r; }
  const prod = pf.products.find((y) => y.code === x.name || y.name === x.name);
  assert.ok(prod, 'Produkt eingeführt');
  assert.equal(prod.cls, 'guenstig');
  assert.ok(!prod.qOld && prod.q > 0, 'Qualität aus der Projektführung');
  const u0 = SR.unitOf('industry', false);
  assert.ok(Math.abs(prod.u.P - u0.P0 * 0.75) < 1e-9, 'günstig: 75 % des Einheitspreises');
  assert.ok(Math.abs(prod.u.Vpk * (prod.u.P - prod.u.k) - prod.peak * prod.u.E0) < 1e-6 * prod.u.E0, 'Höchstwirkung unverändert');
  // Ansicht: Stückrechnung und Stückliste für die Gründergruppe, öffentlich nur Klasse und Lagerart
  const v = g.firm.view(p).firm.depth.products.find((y) => y.id === prod.id);
  assert.equal(v.clsLabel, 'günstig');
  assert.ok(v.bill.length >= 2 && v.bill.every((b) => b.label));
  assert.ok(v.unit && v.P > v.k && Number.isFinite(v.V) && Number.isFinite(v.DB));
  assert.equal(v.claim, 40);
  const pub = g.firm.publicInfo(pf.symbol, null).depth.products.find((y) => y.name === prod.name);
  assert.equal(pub.cls, 'günstig');
  assert.equal(pub.store, 'sperrig');
  assert.ok(pub.q === undefined && pub.P === undefined && pub.k === undefined, 'keine Stückkosten, keine Qualität öffentlich');
  // Relaunch mit neuer Klasse: Menge und Marge neu, Gewinnniveau (Startup: Kasse) unverändert bis auf die Kosten
  prod.r0 = pf.reports - R.PROD_MATURE;   // in die Reife setzen
  prod.phase = 'reife';
  const c0 = s.fund.consensus, db0 = prod.DB;
  g.firm.product(p, { op: 'care', id: prod.id, cls: 'hochwertig', over: true });
  assert.equal(prod.cls, 'hochwertig');
  assert.equal(s.fund.consensus, c0, 'Klassenwechsel ändert das Gewinnniveau nicht');
  assert.equal(prod.DB, db0, 'Deckungsbeitrag gleich');
  assert.throws(() => g.firm.product(p, { op: 'care', id: prod.id, cls: 'luxus' }), /Preisklasse|gepflegt/);
  assert.throws(() => g.firm.product(p, { op: 'care', id: prod.id, cls: '__proto__' }), /Preisklasse|gepflegt/);
  assert.equal(prod.cls, 'hochwertig');
  assert.ok(Number.isFinite(prod.u.P) && Number.isFinite(prod.V) && Number.isFinite(prod.DB));
});

test('Nachfolger: Vorgänger fällt auf den Rest und wird ausgemustert, Kundenübernahme läuft aus, Qualität erbt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, { sector: 'tech' });
  day(g, settings.game.quarterDays + 1);
  C.ensure(pf); D.ensure(pf, g.firm);
  const old = D.launch(g.firm, pf, s, { name: 'Datenwerk', kind: 'std', size: 'mittel' }, 0.05);
  old.q = 80; old.qOld = false;
  // noch jung: kein Nachfolger möglich
  assert.throws(() => g.firm.project(p, { op: 'start', size: 'klein', budget: 'normal', succOf: old.id }), /Nachfolger/);
  old.r0 = pf.reports - R.PROD_MATURE;   // letzte Quartale der Reife
  D.quarterProducts(g.firm, pf, s);
  assert.equal(old.phase, 'reife');
  assert.deepEqual(D.view(g.firm, pf, p).succCands.map((x) => x.id), [old.id]);
  g.firm.project(p, { op: 'start', size: 'klein', budget: 'normal', succOf: old.id });
  const x = pf.projects.at(-1);
  assert.equal(x.succOf, old.id);
  assert.deepEqual(SC.succCands(pf), [], 'je Produkt nur ein Nachfolger');
  // Markteinführung direkt (wie firmops.launch für das eigene Produkt)
  const c0 = s.fund.consensus;
  const curOld = old.cur;
  const nu = D.launch(g.firm, pf, s, { ...x, name: 'Datenwerk Zwei' }, 0.04, { succOf: old.id });
  assert.ok(!pf.products.includes(old), 'Vorgänger ausgemustert');
  assert.match(pf.prodOld[0].how, /abgelöst durch Datenwerk Zwei/);
  assert.equal(nu.pred, old.id);
  assert.ok(nu.carry?.t0 > 0, 'Kundenübernahme');
  const K = settings.game.firmScSuccCarry ?? 0.5;
  const expT0 = K * (1 - R.PROD_RESIDUAL) * old.peak;
  assert.ok(Math.abs(nu.carry.t0 - expT0) < 1e-6);
  // Gewinnniveau: Vorgänger runter auf den Rest, Nachfolger Anlauf + Übernahme
  const exp = c0 * ((1 + R.PROD_RESIDUAL * old.peak) / (1 + curOld)) * (1 + 0.04 * R.prodCurve(0).w + nu.carry.t0);
  assert.ok(Math.abs(s.fund.consensus / exp - 1) < 1e-5, `${s.fund.consensus} ≠ ${exp}`);
  // Qualität erbt 30 % des Abstands (80 → +6)
  assert.ok(nu.q >= SR.Q_MIN && nu.q <= SR.Q_MAX);
  const v = D.view(g.firm, pf, p).products.find((y) => y.id === nu.id);
  assert.equal(v.predName, 'Datenwerk');
  // die Übernahme läuft in vier Quartalen aus
  for (let i = 0; i < 4; i++) { pf.reports++; D.quarterProducts(g.firm, pf, s); }
  assert.ok(Math.abs(nu.cur - nu.peak * R.prodCurve(4).w) < 1e-6, 'nach vier Quartalen nur noch die eigene Kurve');
});

test('Nachfolger: Kundenübernahme im Maß des Verlusts – geschrumpfte Firma bekommt nicht mehr zurück, als sie aufgibt', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g, { sector: 'industry' });
  day(g, settings.game.quarterDays + 1);
  C.ensure(pf); D.ensure(pf, g.firm);
  const old = D.launch(g.firm, pf, s, { name: 'Presse Eins', kind: 'std', size: 'mittel' }, 0.05);
  old.r0 = pf.reports - R.PROD_MATURE;
  D.quarterProducts(g.firm, pf, s);
  // seit dem Start des Vorgängers ist der Gewinn auf ein Zehntel gefallen (E0 alt = zehnfach)
  old.u.E0 *= 10;
  const c0 = s.fund.consensus, curOld = old.cur;
  const nu = D.launch(g.firm, pf, s, { name: 'Presse Zwei', kind: 'std', size: 'mittel' }, 0.05, { succOf: old.id });
  const K = settings.game.firmScSuccCarry ?? 0.5;
  assert.ok(Math.abs(nu.carry.t0 - K * (1 - R.PROD_RESIDUAL) * old.peak) < 1e-9, 'Übernahme unabhängig von E0');
  assert.ok(nu.carry.t0 < curOld - R.PROD_RESIDUAL * old.peak, 'Übernahme kleiner als der Verlust des Vorgängers');
  const exp = c0 * ((1 + R.PROD_RESIDUAL * old.peak) / (1 + curOld)) * (1 + 0.05 * R.prodCurve(0).w + nu.carry.t0);
  assert.ok(Math.abs(s.fund.consensus / exp - 1) < 1e-9);
});

test('Speichern und Laden: pf.sc, Stückrechnung und Einkaufsindizes (meta:scIndex) bleiben gleich', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const { pf, s } = await startup(g, { sector: 'auto' });
  day(g, settings.game.quarterDays + 1);
  C.ensure(pf); D.ensure(pf, g.firm);
  D.launch(g.firm, pf, s, { name: 'Antrieb Eins', kind: 'std', size: 'mittel', cls: 'hochwertig', trail: [{ sig: 'stark', mode: 'gruendlich' }] }, 0.05);
  SC.registerKind('testart', { apply: () => {} });
  SC.addDecision(g.firm, pf, s, { area: 'einkauf', kind: 'testart', title: 'Test', text: '…', opts: [{ id: 'a', label: 'A' }], rec: 'a' });
  // Indizes einige Tage mit Bewegung (Preise an), damit der Zustand nicht trivial ist
  const keep = settings.game.firmScPrices;
  settings.game.firmScPrices = true;
  try { for (let i = 1; i <= 30; i++) g.scIndex.day(g.day + i); } finally { settings.game.firmScPrices = keep; }
  const ix = JSON.stringify(g.scIndex.snapshot());
  assert.ok(Object.values(g.scIndex.st.own).some((v) => v !== 0), 'Indizes bewegt');
  const sc = JSON.stringify(pf.sc), prods = JSON.stringify(pf.products), seed = g.firm.sc.seed;
  g.flush(true);
  const g2 = new Game({ store: new Store(d) });
  const pf2 = g2.firm.get(pf.id);
  assert.equal(JSON.stringify(g2.scIndex.snapshot()), ix, 'meta:scIndex bitgleich');
  assert.equal(g2.firm.sc.seed, seed, 'Salz des festen Zufalls');
  assert.equal(JSON.stringify(pf2.sc), sc, 'pf.sc bitgleich');
  assert.equal(JSON.stringify(pf2.products), prods, 'Produkte mit Stückrechnung bitgleich');
  // fester Zufall nach dem Laden: dieselben Zahlen
  assert.equal(SC.scRand(g2.firm, pf2, 'x', 1), SC.scRand(g.firm, pf, 'x', 1));
});

test('Entscheidungen: Frist mit Empfehlung, Ruhemodus, Überlastungsschutz mit Vorrang, Aktion, Mein Tag, Tage verschieben', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, { sector: 'materials' });
  day(g, 2);
  const F = g.firm;
  const got = [];
  SC.registerKind('testart', { apply: (F2, pf2, s2, d, o, by) => got.push([d.id, o.id, by]) });
  SC.registerKind('ausfall', { apply: (F2, pf2, s2, d, o, by) => got.push([d.id, o.id, by]) });
  const mk = (kind = 'testart', area = 'einkauf') => ({ area, kind, title: `Testfall ${kind}`, text: '…', opts: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], rec: 'b' });
  const d1 = SC.addDecision(F, pf, s, mk());
  assert.equal(pf.sc.dec.length, 1);
  assert.equal(d1.rec, 'b');
  assert.equal(d1.due, g.day + settings.game.firmScDays);
  // Mein Tag: Eintrag für den Gründer
  const { todoProviders } = await import('./todo.js');
  assert.ok(todoProviders().includes('firmsc'));
  // Spieler entscheidet
  F.scDecide(p, { id: d1.id, opt: 'a' });
  assert.deepEqual(got.at(-1), [d1.id, 'a', p.id]);
  assert.throws(() => F.scDecide(p, { id: d1.id, opt: 'a' }), /nicht mehr/);
  // Frist verstrichen: Empfehlung, by auto
  const d2 = SC.addDecision(F, pf, s, mk());
  const shift = 7;
  SC.shiftDays(pf, shift);
  assert.equal(pf.sc.dec[0].due, d2.due, 'gleiches Objekt verschoben');
  assert.equal(d2.due, g.day + settings.game.firmScDays + shift);
  SC.shiftDays(pf, -shift);
  g.day = d2.due + 1;
  SC.day(F, pf);
  assert.equal(pf.sc.dec.length, 0);
  assert.deepEqual(got.at(-1), [d2.id, 'b', 'auto']);
  // Überlastungsschutz: höchstens firmScTodoMax sichtbar, wichtigere verdrängen
  F.sc.week = {};
  const max = settings.game.firmScTodoMax;
  for (let i = 0; i < max; i++) SC.addDecision(F, pf, s, mk());
  assert.equal(pf.sc.dec.length, max);
  const extra = SC.addDecision(F, pf, s, mk());
  assert.equal(extra.by, 'auto', 'darüber entscheidet der Autopilot sofort');
  assert.equal(pf.sc.dec.length, max);
  const urgent = SC.addDecision(F, pf, s, mk('ausfall'));
  assert.ok(pf.sc.dec.includes(urgent), 'Ausfall hat Vorrang');
  assert.equal(urgent.due, g.day + settings.game.firmScEventDays, 'kurze Frist bei Ausfällen');
  assert.equal(pf.sc.dec.length, max);
  const mine = () => g.todo.items(p).filter((it) => it.area === 'firmsc');
  assert.equal(mine().length, max, 'Mein Tag: so viele Einträge wie offen');
  assert.ok(mine().some((it) => it.id === `firm-sc-${urgent.id}` && it.group === 'urgent'));
  // Spielleitung senkt die Höchstzahl: Mein Tag zeigt trotzdem nur so viele (der Ausfall zuerst)
  const keepMax = settings.game.firmScTodoMax;
  settings.game.firmScTodoMax = 1;
  try { assert.deepEqual(mine().map((it) => it.id), [`firm-sc-${urgent.id}`]); } finally { settings.game.firmScTodoMax = keepMax; }
  // Wochendeckel
  pf.sc.dec = [];
  F.sc.week = { [pf.id]: { w: Math.floor(g.day / 5), n: settings.game.firmScWeekMax } };
  assert.equal(SC.addDecision(F, pf, s, mk()).by, 'auto', 'Wochendeckel');
  // Ruhemodus: sofort Autopilot, keine Einträge
  F.sc.week = {};
  F.scAuto(p, { area: 'einkauf', mode: 'ruhe' });
  assert.equal(SC.addDecision(F, pf, s, mk()).by, 'auto');
  assert.equal(pf.sc.dec.length, 0);
  assert.throws(() => F.scAuto(p, { area: 'lager', mode: 'ruhe' }), /Bereich/);
  F.scAuto(p, { area: 'einkauf', mode: 'vorschlag' });
  // Wochenzusammenfassung nach fünf Tagen
  pf.sc.quiet.since = g.day - 5;
  const n0 = pf.sc.quiet.n;
  assert.ok(n0 > 0);
  SC.dayAll(F);
  assert.equal(pf.sc.quiet.n, 0);
  // Ansicht
  SC.addDecision(F, pf, s, mk());
  const v = F.view(p).firm.depth.sc;
  assert.equal(v.dec.length, 1);
  assert.equal(v.auto.einkauf, 'vorschlag');
  assert.ok(v.log.some((l) => /Autopilot/.test(l.text)));
});

test('Einmalanteil: wesentliches Ereignis wirkt bis zum Bericht und ist danach wieder aus dem Gewinnniveau', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g, { sector: 'energy' });
  day(g, 2);
  SC.ensure(g.firm, pf);
  // Startup: unwesentlich für die Ad-hoc-Pflicht, der Aufrufer bucht in der Kasse
  assert.equal(scInside(g.firm, pf, s, -0.08, 'lieferproblem', 'Test', 'einkauf').level, false);
  // notiert und wesentlich (Insiderereignisse aus: direkt ins Gewinnniveau), einmalig
  pf.status = 'listed';
  const c0 = s.fund.consensus;
  try {
    assert.equal(scInside(g.firm, pf, s, -0.02, 'lieferproblem', 'klein', 'einkauf').level, false, 'unter der Schwelle');
    const r = scInside(g.firm, pf, s, -0.08, 'lieferproblem', 'Zwei Wochen Ausfall', 'einkauf', { oneOff: true });
    assert.equal(r.level, true);
    assert.ok(Math.abs(s.fund.consensus / c0 - 0.92) < 1e-9);
    SC.quarter(g.firm, pf, s);
    assert.ok(Math.abs(s.fund.consensus / c0 - 0.92) < 1e-9, 'im selben Quartal bleibt es');
    pf.reports++;
    SC.quarter(g.firm, pf, s);
    assert.ok(Math.abs(s.fund.consensus / c0 - 1) < 1e-9, 'nach dem Bericht wieder heraus');
    assert.equal(pf.sc.oneOff.length, 0);
  } finally { pf.status = 'startup'; }
});

test('Brücke, Budget, Einstellungen und Diagnose der Lieferkette', async () => {
  const I = await import('./firminfo.js');
  const P = await import('./firmplay.js');
  const { SCHEMA } = await import('./settings.js');
  for (const k of ['einkauf', 'logistik', 'vertrieb']) assert.ok(I.BRIDGE.some(([b]) => b === k), `Brücke ${k}`);
  assert.equal(I.BRIDGE.at(-1)[0], 'sonst');
  assert.ok(P.BUDGET_KINDS.einkauf && P.BUDGET_KINDS.logistik);
  for (const k of ['firmScStage', 'firmScPrices', 'firmScSuccCarry', 'firmScQualityK', 'firmScDays', 'firmScEventDays', 'firmScTodoMax', 'firmScWeekMax', 'firmScAdhocK']) assert.ok(SCHEMA.game[k], `Einstellung ${k}`);
  assert.equal(settings.game.firmScPrices, false, 'Stufe 0: Preise aus');
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g, { sector: 'pharma' });
  day(g, settings.game.quarterDays + 1);
  D.launch(g.firm, pf, s, { name: 'Linderol', kind: 'pharma', size: 'mittel', trail: [] }, 0.1);
  const { diag } = SC;
  const d = diag(g.firm);
  assert.equal(d.produkte, 1);
  assert.ok(d.klassen.mittel === 1 && Object.keys(d.lagerarten).length === 1);
  assert.ok(R.depthCatalog().sc.classes.length === 3);
  const row = D.adminRow(g.firm, pf);
  assert.equal(row.sc.products[0].cls, 'mittel');
  assert.ok(g.scIndex && g.scIndex.view().list.length > 10);
});
