// Startprodukte der Gründung (firmdepth.starters): 2–3 Produkte aus dem Stammgeschäft, Konsens bei der Gründung
// bitgleich, fester Zufall, Plan-Kurve (ohne Entscheidung kein Gewinn und kein Verlust über 20 Quartale), Relaunch und
// Nachfolger gegenüber dem Plan, Speichern und Laden, Startbonus des ersten Projekts.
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
const SR = await import('./scrules.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmstart-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Ahornhof', 'Brachfeld', 'Distelau', 'Espenweg', 'Farnbach', 'Ginsterhof', 'Hollerau', 'Kerbelweg', 'Lupinenfeld', 'Mohnau', 'Nesselgrund', 'Quendel'];
async function startup(g, { sector = 'tech', capital = 25_000, price = 'premium' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Chef${n}${no}`);
  p.cash = Math.max(p.cash, capital * 3);
  g.firm.found(p, { ...FOUND, capital, levers: { ...FOUND.levers, price }, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
/** Quartal nur für die Produkte (ohne übrigen Takt): Bericht hochzählen, Kurve nachführen */
function quarterOnly(g, pf, s) { pf.reports++; D.quarterProducts(g.firm, pf, s); }
const sig = (pf) => pf.products.map((x) => [x.name, x.phase, x.cls, x.q, x.peak, x.cur, pf.reports - x.r0]);

test('Gründung: 2–3 Startprodukte in verschiedenen Phasen und Preisklassen, Qualität um die Mitte', async () => {
  const g = new Game({ store: new Store(dir()) });
  const small = await startup(g, { capital: 25_000 });
  assert.equal(small.pf.products.length, 2, 'Mindestkapital: zwei Produkte');
  const big = await startup(g, { capital: 60_000 });
  assert.equal(big.pf.products.length, 3, 'ab zweifachem Mindestkapital: drei Produkte');
  const ph = await startup(g, { capital: 60_000, sector: 'pharma' });
  assert.equal(ph.pf.products.length, 2, 'Pharma: zwei Produkte');
  for (const { pf } of [small, big, ph]) {
    const phases = pf.products.map((x) => x.phase);
    assert.deepEqual(phases, ['reife', 'wachstum', 'anlauf'].slice(0, pf.products.length));
    assert.equal(new Set(pf.products.map((x) => x.cls)).size, pf.products.length, 'je Produkt eine Preisklasse');
    assert.equal(pf.products[0].cls, SR.defaultCls(pf.levers.price), 'erste Klasse passt zur Preispolitik');
    assert.equal(new Set(pf.products.map((x) => x.name.toLowerCase())).size, pf.products.length, 'Namen eindeutig');
    for (const x of pf.products) {
      assert.ok(x.plan && x.off === 0 && x.size === 'klein');
      assert.equal(x.peak, Math.round(R.PROD_PEAK[x.kind] * R.PROJ_SIZE.klein.gain * 1e4) / 1e4);
      assert.ok(x.q >= 40 && x.q <= 80 && !x.qOld, `Qualität ${x.q}`);
      assert.ok(x.u && x.bill?.length >= 2, 'Stückrechnung angelegt');
      assert.ok(x.day < g.day - (settings.game.quarterDays ?? 8), 'keine frische Markteinführung');
    }
    // Ansicht: Startprodukte markiert, Reiter „Produkte“ zeigt sie normal
    const v = D.view(g.firm, pf, null);
    assert.equal(v.products.length, pf.products.length);
    assert.ok(v.products.every((x) => x.start));
  }
  // zählen nicht für Sättigung und Meilensteine
  assert.equal(C.activeProducts(big.pf), 0);
  D.checkMiles(g.firm, big.pf);
  assert.ok(!big.pf.miles.produkt && !big.pf.miles.portfolio, 'keine geschenkten Meilensteine');
});

test('Konsens, Bilanz und Kasse bei der Gründung bitgleich; fester Zufall je Firma', async () => {
  const g = new Game({ store: new Store(dir()) });
  const keep = settings.game.firmStartProducts;
  settings.game.firmStartProducts = 0;
  let pf, s;
  try { ({ pf, s } = await startup(g, { capital: 60_000 })); } finally { settings.game.firmStartProducts = keep; }
  assert.equal(pf.products.length, 0, 'abgeschaltet: keine Startprodukte');
  const before = JSON.stringify({ f: s.fund, book: pf.ctlBook ?? 0 });
  const a = D.starters(g.firm, pf, s, { capital: 60_000 });
  assert.equal(a.length, 3);
  assert.equal(JSON.stringify({ f: s.fund, book: pf.ctlBook ?? 0 }), before, 'Konsens, Bilanz und Kasse bitgleich');
  const first = sig(pf);
  // noch einmal mit derselben Firma: dieselben Produkte
  pf.products = [];
  D.starters(g.firm, pf, s, { capital: 60_000 });
  assert.deepEqual(sig(pf), first, 'fester Zufall aus der Firmen-ID');
  assert.equal(D.starters(g.firm, pf, s, { capital: 60_000 }).length, 0, 'nur bei einer Firma ohne Produkte');
});

test('Plan-Kurve: 20 Quartale ohne Entscheidung ändern das Gewinnniveau nicht (Abweichung < 0,5 %)', async () => {
  const g = new Game({ store: new Store(dir()) });
  for (const sector of ['tech', 'pharma']) {
    const { pf, s } = await startup(g, { capital: 60_000, sector });
    const c0 = s.fund.consensus;
    const path = [];
    for (let q = 0; q < 20; q++) { quarterOnly(g, pf, s); path.push(s.fund.consensus / c0); }
    const mean = path.reduce((a, b) => a + b, 0) / path.length;
    assert.ok(Math.abs(mean - 1) < 0.005, `${sector}: Mittel über 20 Quartale ${mean}`);
    assert.ok(path.every((x) => Math.abs(x - 1) < 1e-9), `${sector}: ohne Entscheidung bleibt das Gewinnniveau (${path.map((x) => x.toFixed(6)).join(' ')})`);
    assert.equal(pf.products.length, 0, `${sector}: alle Startprodukte nach 20 Quartalen ausgelaufen`);
    assert.ok(pf.prodOld.every((x) => /ausgelaufen/.test(x.how)));
  }
});

test('Relaunch und Nachfolger wirken gegenüber dem Plan; Höchstzahl mustert ohne Verlust aus', async () => {
  const g = new Game({ store: new Store(dir()) });
  // Relaunch: das Reife-Produkt bleibt länger in der Reife – Gewinn über dem Plan, Kosten aus der Kasse
  {
    const { p, pf, s } = await startup(g, { capital: 60_000 });
    const x = pf.products[0];
    const c0 = s.fund.consensus;
    g.firm.product(p, { op: 'care', id: x.id, approved: true });
    const c1 = s.fund.consensus;   // Kosten (Startup: Kasse, Gewinnniveau nur über die Buchung)
    let sum = 0;
    for (let q = 0; q < 12; q++) { quarterOnly(g, pf, s); sum += s.fund.consensus / c1 - 1; }
    assert.ok(sum > 0.05, `Relaunch bringt Gewinn über dem Plan (Summe ${sum} Quartalsgewinne)`);
    assert.ok(Math.abs(s.fund.consensus / c1 - 1) < 1e-9, 'am Ende wieder auf dem Plan (Rest wie geplant)');
    assert.ok(c1 <= c0);
  }
  // Nachfolger: der Vorgänger wird ausgemustert ohne Verlust, keine Kundenübernahme; der neue wirkt mit seinem Anlauf
  {
    const { pf, s } = await startup(g, { capital: 60_000 });
    C.ensure(pf);
    const pred = pf.products[0];
    const c0 = s.fund.consensus;
    const np = D.launch(g.firm, pf, s, { name: 'Nachfolger Eins', kind: 'std', size: 'mittel', cls: 'mittel' }, 0.05, { succOf: pred.id });
    assert.ok(!pf.products.includes(pred) && pf.prodOld[0].how.startsWith('abgelöst'));
    assert.ok(!np.carry, 'keine Kundenübernahme vom Startprodukt');
    assert.ok(Math.abs(s.fund.consensus / c0 - (1 + np.cur)) < 1e-9, 'nur der Anlauf des Nachfolgers wirkt');
  }
  // Höchstzahl: zwei neue Produkte verdrängen das älteste Startprodukt – ohne Verlust
  {
    const { pf, s } = await startup(g, { capital: 60_000 });
    C.ensure(pf);
    const c0 = s.fund.consensus;
    const a = D.launch(g.firm, pf, s, { name: 'Neu Eins', kind: 'std', size: 'mittel' }, 0.05);
    const b = D.launch(g.firm, pf, s, { name: 'Neu Zwei', kind: 'std', size: 'mittel' }, 0.05);
    assert.equal(pf.products.length, R.PROD_MAX);
    assert.ok(/Platz für neue Produkte/.test(pf.prodOld[0].how));
    assert.ok(Math.abs(s.fund.consensus / c0 - (1 + a.cur) * (1 + b.cur)) < 1e-9);
  }
});

test('Speichern und Laden: Plan-Kurve bleibt, danach weiter neutral', async () => {
  const d = dir();
  const g = new Game({ store: new Store(d) });
  const { pf, s } = await startup(g, { capital: 60_000 });
  quarterOnly(g, pf, s); quarterOnly(g, pf, s);
  const prods = JSON.stringify(pf.products);
  const c = s.fund.consensus;
  g.flush(true);
  const g2 = new Game({ store: new Store(d) });
  const pf2 = g2.firm.get(pf.id);
  const s2 = g2.firm.stockOf(pf2);
  D.ensure(pf2, g2.firm);
  assert.equal(JSON.stringify(pf2.products), prods, 'Produkte mit plan und off bitgleich');
  assert.equal(s2.fund.consensus, c);
  for (let q = 0; q < 6; q++) quarterOnly(g2, pf2, s2);
  assert.ok(Math.abs(s2.fund.consensus / c - 1) < 1e-9);
});

test('Startbonus: das erste Projekt einer neuen Firma läuft je Stufe kürzer, das zweite normal', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g, { capital: 60_000 });
  C.ensure(pf);
  assert.equal(pf.firstProj, true);
  const r = Math.random;
  Math.random = () => 0.5;   // ohne Zufall auf die Laufzeit
  try {
    const x = C.startProject(g.firm, pf, s, { size: 'mittel', budget: 'normal' });
    const y = C.startProject(g.firm, pf, s, { size: 'mittel', budget: 'normal' });
    const qd = settings.game.quarterDays ?? 8;
    const base = R.stageDays('std', 0, { qd, rnd: () => 0.5 });
    assert.equal(x.fast, R.FIRST_PROJ_T);
    assert.equal(x.stageEnd - x.stageStart, Math.max(R.STAGE_MIN_DAYS, Math.round(base * R.FIRST_PROJ_T)));
    assert.ok(!y.fast);
    assert.equal(y.stageEnd - y.stageStart, base);
    assert.equal(pf.firstProj, false);
  } finally { Math.random = r; }
});

test('Bestehende Firmen (vor den Startprodukten): einmalig 2–3 Startprodukte dazu, ohne Sprung im Gewinnniveau', async () => {
  const g = new Game({ store: new Store(dir()) });
  const oldMax = settings.game.firmMaxPerSeason;
  settings.game.firmMaxPerSeason = 20;
  try {
  // ohne Produkte (wie eine Gründung vor 0.227)
  const a = await startup(g, { capital: 60_000 });
  a.pf.products = []; delete a.pf.startFill;
  // mit einem eigenen Produkt
  const b = await startup(g);
  const own = { ...b.pf.products[0], id: 'own1', name: 'Eigenbau', code: 'Eigenbau' };
  delete own.plan; own.off = 0;
  b.pf.products = [own]; delete b.pf.startFill;
  // schon mit vier Produkten
  const c = await startup(g);
  c.pf.products = [0, 1, 2, 3].map((i) => ({ ...c.pf.products[0], id: `v${i}`, name: `Voll${i}`, code: `Voll${i}`, plan: undefined }));
  delete c.pf.startFill;
  const before = [a, b, c].map(({ s }) => [s.fund.consensus, s.fund.bs.eq]);
  const got = [a, b, c].map(({ pf, s }) => D.fillStarters(g.firm, pf, s));
  assert.equal(got[0].length, 3, 'ohne Produkte: drei (genug Kapital)');
  assert.equal(a.pf.products.length, 3);
  assert.equal(got[1].length, 2, 'ein eigenes, Mindestkapital: zwei Startprodukte dazu (wie eine Neugründung)');
  assert.ok(b.pf.products.some((x) => x.name === 'Eigenbau') && b.pf.products.length === 3, 'eigenes Produkt bleibt');
  assert.equal(b.pf.products.filter((x) => x.plan).length, 2);
  assert.equal(got[2].length, 0, 'volle Firma: nichts');
  assert.equal(c.pf.products.length, 4);
  [a, b, c].forEach(({ s }, i) => assert.deepEqual([s.fund.consensus, s.fund.bs.eq], before[i], 'Gewinnniveau und Kasse unverändert'));
  for (const { pf } of [a, b, c]) assert.equal(pf.startFill, 1);
  // nur einmal
  assert.equal(D.fillStarters(g.firm, a.pf, a.s).length, 0);
  a.pf.products.pop();
  assert.equal(D.fillStarters(g.firm, a.pf, a.s).length, 0, 'später ausgelaufene Produkte werden nicht nachgefüllt');
  // über den Tagestakt: auch eine Firma ohne Merker wird aufgefüllt
  const d = await startup(g);
  d.pf.products = []; delete d.pf.startFill;
  day(g, 1);
  assert.ok(d.pf.products.length >= 2 && d.pf.products.every((x) => x.plan), 'Tagestakt füllt auf');
  // neue Gründungen tragen den Merker gleich
  const e = await startup(g);
  assert.equal(e.pf.startFill, 1);
  } finally { settings.game.firmMaxPerSeason = oldMax; }
});

test('Bestehende Firma: Öffnen richtet Startprodukte und Lieferkette sofort ein (nicht erst zur nächsten Vorbörse)', async () => {
  const g = new Game({ store: new Store(dir()) });
  const oldMax = settings.game.firmMaxPerSeason, oldSt = settings.game.firmScStage;
  settings.game.firmMaxPerSeason = 20;
  try {
    settings.game.firmScStage = 3;
    const a = await startup(g, { capital: 60_000 });
    a.pf.products = []; delete a.pf.startFill; delete a.pf.sc;
    const before = [a.s.fund.consensus, a.s.fund.bs.eq];
    const v = g.firm.view(a.p);
    assert.ok(v, 'Ansicht');
    assert.equal(a.pf.products.length, 3, 'Startprodukte sofort da');
    assert.ok(Array.isArray(a.pf.sc?.sup) && a.pf.sc.sup.length > 0, 'Lieferanten sofort da');
    assert.ok(a.pf.sc.lplan && a.pf.sc.sales, 'Logistik und Vertrieb eingerichtet');
    assert.deepEqual([a.s.fund.consensus, a.s.fund.bs.eq], before, 'Gewinnniveau und Kasse unverändert');
    const sup = JSON.stringify(a.pf.sc.sup);
    g.firm.view(a.p);
    assert.equal(JSON.stringify(a.pf.sc.sup), sup, 'zweites Öffnen ändert nichts');
    assert.equal(a.pf.products.length, 3);
  } finally { settings.game.firmMaxPerSeason = oldMax; settings.game.firmScStage = oldSt; }
});

test('Altfirma mit Mindestkapital und drei eigenen Produkten: Startprodukte nur bis zur Höchstzahl', async () => {
  const g = new Game({ store: new Store(dir()) });
  const oldMax = settings.game.firmMaxPerSeason;
  settings.game.firmMaxPerSeason = 20;
  try {
    const a = await startup(g, { capital: 25_000 });
    a.pf.products = [0, 1, 2].map((i) => ({ ...a.pf.products[0], id: `e${i}`, name: `Eigen${i}`, code: `Eigen${i}`, plan: undefined }));
    delete a.pf.startFill;
    const got = D.fillStarters(g.firm, a.pf, a.s);
    assert.equal(got.length, 1, 'eine Lücke bis zur Höchstzahl');
    assert.equal(a.pf.products.length, R.PROD_MAX);
    // Großes Kapital, ohne eigene Produkte: drei
    const b = await startup(g, { capital: 60_000 });
    b.pf.products = []; delete b.pf.startFill;
    assert.equal(D.fillStarters(g.firm, b.pf, b.s).length, 3);
  } finally { settings.game.firmMaxPerSeason = oldMax; }
});
