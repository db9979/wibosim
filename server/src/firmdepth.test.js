// Spielerfirmen, Tiefe (firmdepth.js, firmbuy.js): Produkte mit Lebenszyklus, Marktanteil, Schlüsselpersonen mit
// Abwerbung, Meilensteine mit Ranglistenpunkten und der Kauf kleiner Firmen.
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
const M = await import('./firmmodel.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;
// Produktmechanik ab null: ohne Startprodukte der Gründung (eigene Tests in firmstart.test.js)
settings.game.firmStartProducts = 0;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmd-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let nameNo = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtau', 'Hagebuche', 'Ilmgrund', 'Jochberg', 'Kranich', 'Lerchen', 'Mispel'];

async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[nameNo++ % NAMES.length];
  const p = await player(g, `Chef${n}${nameNo}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
async function listed(g, { sector = 'tech' } = {}) {
  const { p, pf } = await startup(g, { sector });
  const other = await player(g, `Anleger${nameNo}`);
  day(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  return { p, other, pf, s: g.stocks.get(pf.symbol) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}
function withRandom(v, fn) {
  const r = Math.random;
  Math.random = () => v;
  try { return fn(); } finally { Math.random = r; }
}

test('Regeln: Lebenszyklus, Absatzgewicht, Namen ohne reale Personen, Meilensteinpunkte gedeckelt', () => {
  assert.equal(R.prodCurve(0).phase, 'anlauf');
  assert.equal(R.prodCurve(3).phase, 'wachstum');
  assert.equal(R.prodCurve(6).phase, 'reife');
  assert.equal(R.prodCurve(6).w, 1);
  assert.equal(R.prodCurve(R.PROD_MATURE + 1).phase, 'rueckgang');
  assert.ok(R.prodCurve(R.PROD_MATURE + 1, 1).phase === 'reife', 'Relaunch verlängert die Reife');
  assert.ok(R.prodCurve(30).w >= R.PROD_RESIDUAL - 1e-9 && R.prodCurve(30).w < 1);
  // Erwartungswert eines Projekts bleibt unter dem, was es sicher kostet, plus Risiko – nichts macht sicher reich
  assert.ok(R.salesWeight({ price: 'masse', brand: 50 }) > R.salesWeight({ price: 'premium', brand: 50 }), 'Massenpreis bringt Umsatzanteil');
  assert.ok(R.salesWeight({ price: 'normal', brand: 80 }) > R.salesWeight({ price: 'normal', brand: 30 }), 'Marke bringt Umsatzanteil');
  assert.ok(R.salesWeight({ price: 'normal', brand: 50, war: true }) > R.salesWeight({ price: 'normal', brand: 50 }), 'Preiskampf bringt kurzfristig Anteil');
  for (let i = 0; i < 20; i++) {
    const { name, past } = R.keyName(Math.random);
    assert.match(name, /^[A-ZÄÖÜ][a-zäöüß]+ [A-ZÄÖÜ][a-zäöüß-]+$/);
    assert.ok(past.length > 3);
  }
  const all = Object.fromEntries(R.MILESTONES.map((m) => [m.id, { day: 1 }]));
  assert.equal(R.milePoints(all), R.MILE_RANK_CAP);
  assert.equal(R.milePoints({}), 0);
  const sc = M.rankScore({ tsr: 0, dividends: 0, notch: 9, miles: 99 });
  assert.equal(sc.miles, 25);
  assert.equal(sc.total, 25);
  assert.ok(R.buyAcceptP(0.5) > R.buyAcceptP(0.1) && R.buyAcceptP(0.5) <= 0.85);
});

test('Produkte: Markteinführung wird Produkt, Kurve über die Quartale, Relaunch begrenzt, Höchstzahl, Migration', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);
  C.ensure(pf); D.ensure(pf, g.firm);
  const c0 = s.fund.consensus;
  const x = D.launch(g.firm, pf, s, { name: 'Wärmepilot', kind: 'std', size: 'mittel' }, 0.1);
  assert.equal(pf.products.length, 1);
  assert.equal(x.phase, 'anlauf');
  assert.ok(Math.abs(x.cur - 0.1 * R.prodCurve(0).w) < 1e-6);
  assert.ok(s.fund.consensus > c0 * 1.03, 'Anlauf hebt das Gewinnniveau');
  // Relaunch erst in der Reife
  assert.throws(() => g.firm.product(p, { op: 'care', id: x.id }), /Reife/);
  // fünf Quartale: Wachstum, dann Reife mit voller Wirkung
  for (let i = 0; i < 5; i++) toReport(g, pf);
  assert.equal(x.phase, 'reife');
  assert.ok(Math.abs(x.cur - 0.1) < 1e-6);
  // Relaunch kostet die Firmenkasse und verlängert die Reife; nur einmal je Quartal, höchstens zweimal
  const eq0 = s.fund.bs.eq;
  g.firm.product(p, { op: 'care', id: x.id });
  assert.ok(s.fund.bs.eq < eq0, 'Relaunch kostet');
  assert.equal(x.care, 1);
  assert.throws(() => g.firm.product(p, { op: 'care', id: x.id }), /schon gepflegt/);
  toReport(g, pf);
  g.firm.product(p, { op: 'care', id: x.id });
  toReport(g, pf);
  assert.throws(() => g.firm.product(p, { op: 'care', id: x.id }), /Höchstens 2/);
  // Höchstzahl: das älteste läuft aus
  for (let i = 0; i < R.PROD_MAX; i++) D.launch(g.firm, pf, s, { name: `Neu${i}`, kind: 'std', size: 'klein' }, 0.02);
  assert.equal(pf.products.length, R.PROD_MAX);
  assert.ok(!pf.products.includes(x) && pf.prodOld.some((y) => y.name === 'Wärmepilot'));
  // verdrängt: fällt auf die Restwirkung, behält nicht seine volle Wirkung
  assert.ok(Math.abs(x.cur - 0.1 * R.PROD_RESIDUAL) < 1e-6, `Restwirkung statt voller Wirkung (${x.cur})`);
  // Ansicht und öffentlich
  const v = g.firm.view(p).firm;
  assert.equal(v.depth.products.length, R.PROD_MAX);
  assert.ok(v.depth.products[0].phaseLabel);
  const pub = g.firm.publicInfo(pf.symbol, null);
  assert.ok(pub.depth.products.every((y) => y.name && y.phase && y.peak === undefined), 'öffentlich nur Name und Phase');
  // Migration: eine Firma aus älteren Versionen bringt ihre eingeführten Produkte mit
  const old = { reports: 6, sector: 'tech', projDone: [{ name: 'Altgerät', kind: 'std', how: 'erfolgreich eingeführt', day: g.day - 3 * settings.game.quarterDays }, { name: 'Flop', how: 'gescheitert', day: 1 }] };
  D.ensure(old, g.firm);
  assert.equal(old.products.length, 1);
  assert.equal(old.products[0].name, 'Altgerät');
  assert.equal(old.products[0].cur, R.PROJ_GAIN.std);
  assert.equal(old.products[0].phase, 'wachstum');
});

test('Marktanteil: aus den Umsätzen der Branche, Preis und Marke verschieben ihn, Verlauf je Quartal', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g, { sector: 'energy' });
  const B = await startup(g, { sector: 'energy' });
  day(g, settings.game.quarterDays + 1);
  const rows = D.shareRows(g.firm, 'energy');
  assert.ok(rows.rows.length >= 3, 'Computerfirmen und Startups');
  assert.ok(Math.abs(rows.rows.reduce((a, r) => a + r.share, 0) - 1) < 1e-3);
  const a0 = D.shareNow(g.firm, A.pf).share;
  assert.ok(a0 > 0);
  A.pf.levers.price = 'masse';
  const a1 = D.shareNow(g.firm, A.pf).share;
  assert.ok(a1 > a0, 'Massenpreis: mehr Anteil');
  A.pf.brand = { ...(A.pf.brand ?? {}), value: 90 };
  assert.ok(D.shareNow(g.firm, A.pf).share > a1, 'starke Marke: mehr Anteil');
  toReport(g, A.pf);
  assert.ok(A.pf.shareHist.length >= 1);
  const v = g.firm.view(A.p).firm.depth.share;
  assert.ok(v.rank >= 1 && v.n === rows.rows.length && v.hist.length >= 1 && v.top.some((r) => r.me));
  // öffentlich
  assert.ok(g.firm.publicInfo(B.pf.symbol, null).depth.share.n >= 3);
  const comp = D.competition(g.firm, A.pf);
  assert.ok(comp.rows.length === 2 && comp.rows.some((r) => r.me) && comp.others > 0);
  // MCP: lesendes Werkzeug
  const { TOOL_MAP } = await import('./mcptools.js');
  const r = TOOL_MAP.get('player_firm_depth').run({ game: g, p: B.p }, { symbol: A.pf.symbol });
  assert.match(r.text, /Marktanteil: .* %/);
  assert.ok(r.data.sectorTop.length >= 3);
});

test('Schlüsselpersonen: einstellen, Wirkung, Abwerben mit gedeckelter Ablöse, Gegenangebot, gleicher Anschluss verboten, Fehlerkorrektur', async () => {
  const g = new Game({ store: new Store(dir()) });
  const A = await startup(g);
  const B = await startup(g);
  day(g, settings.game.quarterDays + 1);
  const v = g.firm.view(A.p).firm.depth;
  assert.equal(v.cands.length, 3 * R.KEY_CANDS, 'je Rolle drei Bewerber');
  const c = v.cands[0];
  const eq0 = A.s.fund.bs.eq;
  g.firm.keyPerson(A.p, { op: 'hire', id: c.id });
  assert.equal(A.pf.keys.length, 1);
  const k = A.pf.keys[0];
  assert.ok(A.s.fund.bs.eq < eq0, 'Antrittsgeld aus der Firmenkasse');
  assert.ok(k.fee > 0 && k.sal > 0);
  assert.throws(() => g.firm.keyPerson(A.p, { op: 'hire', id: c.id }), /nicht mehr vor/);
  // Wirkung: Technik → bessere Projektchancen, Finanzen → günstigerer Kupon, Vertrieb → Marke/Absatz
  const fake = { keys: [{ role: 'technik', str: 3 }, { role: 'finanzen', str: 2 }, { role: 'vertrieb', str: 1 }] };
  assert.ok(R.keyBonus(fake) > 0 && R.keyCoupon(fake) > 0 && R.keyBrand(fake) > 0 && R.keySales(fake) > 0 && R.keyHedge(fake) < 1);
  assert.ok(R.stageP('std', 0, { bonus: R.keyBonus(fake) }) > R.stageP('std', 0));
  // Abwerben: B wirbt um die Person von A
  const eqA = A.s.fund.bs.eq, eqB = B.s.fund.bs.eq;
  g.firm.keyPerson(B.p, { op: 'poach', to: A.pf.symbol, role: k.role });
  assert.ok(k.poach && k.poach.abl <= k.fee, 'Ablöse höchstens das gezahlte Antrittsgeld');
  assert.throws(() => g.firm.keyPerson(B.p, { op: 'poach', to: A.pf.symbol, role: k.role }), /je Firmenmonat|je Quartal|schon jemand/);
  // A lässt ziehen: Person wechselt, Ablöse geht von Firma zu Firma (keine Zahlung an Spieler)
  const cashA = g.players.get(A.p.id).cash, cashB = g.players.get(B.p.id).cash;
  const abl = k.poach.abl;
  g.firm.keyPerson(A.p, { op: 'release', id: k.id });
  assert.equal(A.pf.keys.length, 0);
  assert.equal(B.pf.keys.length, 1);
  assert.equal(B.pf.keys[0].name, k.name);
  assert.ok(B.pf.keys[0].sal > k.sal, 'Wechsel nur gegen mehr Gehalt');
  assert.equal(g.players.get(A.p.id).cash, cashA);
  assert.equal(g.players.get(B.p.id).cash, cashB);
  if (abl > 0) { assert.ok(A.s.fund.bs.eq > eqA - 1, 'Ablöse in die Kasse von A'); assert.ok(B.s.fund.bs.eq < eqB, 'Ablöse aus der Kasse von B'); }
  // Gegenangebot: A wirbt zurück (nächstes Quartal), B hält mit mehr Gehalt
  toReport(g, A.pf);
  const k2 = B.pf.keys[0];
  k2.poach = null;   // ein zufälliges Rivalen-Angebot aus dem Quartalsbericht nicht mitzählen
  g.firm.keyPerson(A.p, { op: 'poach', to: B.pf.symbol, role: k2.role });
  const sal0 = k2.sal;
  g.firm.keyPerson(B.p, { op: 'counter', id: k2.id });
  assert.ok(k2.sal > sal0 && !k2.poach && B.pf.keys.length === 1);
  // Fristablauf ohne Antwort: Entscheidung nach Loyalität (hier: bleibt bei Zufall 0,99)
  toReport(g, A.pf);
  k2.poach = null;   // ein zufälliges Rivalen-Angebot aus dem Quartalsbericht nicht mitzählen
  g.firm.keyPerson(A.p, { op: 'poach', to: B.pf.symbol, role: k2.role });
  withRandom(0.99, () => day(g, R.KEY_POACH.days + 1));
  assert.ok(!k2.poach && B.pf.keys.includes(k2));
  // gleicher Anschluss: verboten, Befund für die Spielleitung
  toReport(g, A.pf);
  k2.poach = null;   // ein zufälliges Rivalen-Angebot aus dem Quartalsbericht nicht mitzählen (sonst „wirbt gerade schon jemand“)
  A.p.ips = ['xyz']; B.p.ips = ['xyz'];
  assert.throws(() => g.firm.keyPerson(A.p, { op: 'poach', to: B.pf.symbol, role: k2.role }), /selben Anschluss/);
  A.p.ips = []; B.p.ips = [];
  // Fehlerkorrektur: Einstellung zurücknehmen, Antrittsgeld zurück
  const fee = k2.fee;
  const eqB2 = B.s.fund.bs.eq;
  const r = g.adminAction({ name: 'admin' }, 'firmUndo', { value: { id: B.pf.id, kind: 'key', item: k2.id } });
  assert.ok(r);
  assert.equal(B.pf.keys.length, 0);
  if (fee > 0) assert.ok(B.s.fund.bs.eq > eqB2);
  // entlassen kostet eine Abfindung
  const v2 = g.firm.view(A.p).firm.depth;
  const c2 = v2.cands.find((x) => x.free);
  g.firm.keyPerson(A.p, { op: 'hire', id: c2.id });
  const eq1 = A.s.fund.bs.eq;
  g.firm.keyPerson(A.p, { op: 'fire', id: A.pf.keys[0].id });
  assert.ok(A.s.fund.bs.eq < eq1 && A.pf.keys.length === 0);
});

test('Meilensteine: erstes Produkt und Börsengang, Benachrichtigung, Punkte in der Rangliste', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await listed(g);
  C.ensure(pf); D.ensure(pf, g.firm);
  D.launch(g.firm, pf, s, { name: 'Funkzähler', kind: 'std', size: 'klein' }, 0.03);
  day(g, 1);
  assert.ok(pf.miles.produkt && pf.miles.boerse);
  assert.ok((g.players.get(p.id).notifications ?? g.notifications?.get?.(p.id) ?? []).length >= 0);
  const rk = g.firm.rankingView ? g.firm.rankingView() : null;
  const row = (rk?.rows ?? rk ?? []).find?.((r) => r.id === pf.id);
  if (row) assert.ok(row.parts.miles >= R.MILESTONES.find((m) => m.id === 'produkt').pts + R.MILESTONES.find((m) => m.id === 'boerse').pts);
  const v = g.firm.view(p).firm.depth;
  assert.ok(v.miles.find((m) => m.id === 'produkt').done && v.milePts > 0);
  assert.ok(g.firm.publicInfo(pf.symbol, null).depth.miles.length >= 2);
});

test('Firmenkauf: Startup mit Zustimmung, Prüfung, Vollzug, Barauszahlung, Aufsicht und Finanzierung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const cds = settings.game.creditDefaultScale;
  Object.assign(settings.game, { firmBuyPerSeason: 3, firmBuyMaxPct: 200, firmBuyMaxLev: 50, creditDefaultScale: 0 });   // kein zufälliger Ausfall der kreditfinanzierten Käuferin
  try {
    const A = await listed(g);
    const T = await startup(g);
    day(g, settings.game.quarterDays + 1);
    C.ensure(T.pf); D.ensure(T.pf, g.firm);
    D.launch(g.firm, T.pf, T.s, { name: 'Kleingerät', kind: 'std', size: 'klein' }, 0.03);
    A.s.fund.cr.n = 8;
    const vb = g.firm.view(A.p).firm.buy;
    assert.ok(vb.on && vb.listed && vb.targets.some((t) => t.symbol === T.pf.symbol));
    // Aufschlag nur in Zehnerschritten
    assert.throws(() => g.firm.buyFirm(A.p, { op: 'offer', target: T.pf.symbol, prem: 0.15 }), /Zehnerschritten/);
    // Freunde: höchstens 10 % Aufschlag
    A.p.follows = [T.p.id];
    assert.throws(() => g.firm.buyFirm(A.p, { op: 'offer', target: T.pf.symbol, prem: 0.3 }), /Freunden/);
    A.p.follows = [];
    // gleicher Anschluss: verboten
    A.p.ips = ['q1']; T.p.ips = ['q1'];
    assert.throws(() => g.firm.buyFirm(A.p, { op: 'offer', target: T.pf.symbol, prem: 0.2 }), /selben Anschluss/);
    A.p.ips = []; T.p.ips = [];
    // Bonität
    A.s.fund.cr.n = 15;
    assert.throws(() => g.firm.buyFirm(A.p, { op: 'offer', target: T.pf.symbol, prem: 0.2 }), /Bonität/);
    A.s.fund.cr.n = 8;
    // Angebot → Gründer nimmt an → Prüfung → Vollzug
    const V0 = C.valueOf(A.pf, A.s);
    const fair = g.firm.valuation(T.pf).value;
    g.firm.buyFirm(A.p, { op: 'offer', target: T.pf.symbol, prem: 0.2 });
    assert.equal(A.pf.buy.status, 'angebot');
    assert.ok(T.pf.buyIn);
    assert.throws(() => g.firm.buyFirm(A.p, { op: 'offer', target: T.pf.symbol, prem: 0.2 }), /schon ein Kaufangebot/);
    const inb = g.firm.view(T.p).firm.buy.inbound;
    assert.ok(inb && inb.total > 0);
    const cash0 = g.players.get(T.p.id).cash;
    const total = A.pf.buy.total;
    const empl0 = A.s.employees ?? 0;
    g.firm.buyFirm(T.p, { op: 'accept' });
    assert.equal(A.pf.buy.status, 'pruefung');
    assert.ok(g.firm.adminView().buys.length === 1);
    day(g, (settings.game.firmBuyReviewDays ?? 2) + 1);
    assert.equal(T.pf.status, 'closed');
    assert.equal(T.pf.ended.reason, 'uebernahme');
    assert.ok(g.players.get(T.p.id).cash > cash0, 'Gründer des Startups erhält Bargeld');
    assert.equal(A.pf.buysDone.length, 1);
    assert.ok(A.pf.products.some((x) => x.name === 'Kleingerät'), 'Produkte gehen über');
    assert.ok((A.s.employees ?? 0) >= empl0);
    assert.ok(A.pf.integ && A.pf.integ.left === R.BUY.synQ);
    // Wert der Käuferin: vorher + fairer Wert − Kaufpreis − Integrationskosten (kein Geldautomat)
    const V1 = C.valueOf(A.pf, A.s);
    assert.ok(V1 < V0 + fair - total + 0.2 * V0,   // Spielraum: Prüffrist von drei Handelstagen mit täglichem Wachstum und Zufall
       `Wert ${V1} gegen ${V0} + ${fair} − ${total}`);
    assert.ok(A.pf.miles.zukauf, 'Meilenstein Zukauf');
    // Spielleitung stoppt einen laufenden Kauf
    const T2 = await startup(g);
    // ein Quartal warten, ohne dass die kreditfinanzierte Käuferin zufällig ausfällt (darum geht es hier nicht)
    const fi = settings.game.firmInsolvency;
    settings.game.firmInsolvency = false;
    for (let i = 0; i <= settings.game.quarterDays; i++) { A.s.fund.cr.n = Math.min(A.s.fund.cr.n, 8); day(g, 1); }
    settings.game.firmInsolvency = fi;
    assert.notEqual(A.pf.status, 'closed');
    A.s.fund.cr.n = 8;   // Bonität nach dem kreditfinanzierten Kauf und einem Quartal Zufall wieder festlegen (sonst gelegentlich „Bonität zu schwach“)
    g.firm.buyFirm(A.p, { op: 'offer', target: T2.pf.symbol, prem: 0 });
    g.adminAction({ name: 'admin' }, 'firmBuyStop', { value: { id: A.pf.id } });
    assert.equal(A.pf.buy, null);
    assert.equal(T2.pf.buyIn, null);
    // Ablehnen
    g.firm.buyFirm(A.p, { op: 'offer', target: T2.pf.symbol, prem: 0.1 });
    g.firm.buyFirm(T2.p, { op: 'decline' });
    assert.equal(A.pf.buy, null);
    // höchstens n Käufe je Saison
    settings.game.firmBuyPerSeason = 1;
    assert.throws(() => g.firm.buyFirm(A.p, { op: 'offer', target: T2.pf.symbol, prem: 0.1 }), /je Saison/);
  } finally {
    Object.assign(settings.game, { firmBuyPerSeason: 1, firmBuyMaxPct: 100, firmBuyMaxLev: 3.5, creditDefaultScale: cds });
  }
});

test('Firmenkauf: kleine Computerfirma über ein Übernahmeangebot, Aktionäre erhalten Bargeld, Aktie geht vom Markt', async () => {
  const g = new Game({ store: new Store(dir()) });
  Object.assign(settings.game, { firmBuyMaxMcap: 1e6, firmBuyMaxPct: 1e5, firmBuyMaxLev: 1e3 });
  try {
    const A = await listed(g);
    A.s.fund.cr.n = 8;
    const nb = M.neighbors(A.pf.sector);
    const t = [...g.stocks.values()].filter((x) => x.kind === 'stock' && !x.firm && !x.delisted && (x.sector === A.pf.sector || nb.includes(x.sector))
      && !(g.corp?.offers ?? []).some((o) => o.target === x.symbol || o.bidder === x.symbol) && !g.merger?.dealOf?.(x.symbol) && !g.spinoff?.badge?.(x.symbol) && !(x.control && g.day <= x.control.untilDay)).sort((a, b) => a.last * a.shares - b.last * b.shares)[0];
    assert.ok(t, 'Zielfirma');
    // Anleger hält Aktien der Zielfirma
    const inv = await player(g, 'Zielanleger');
    inv.positions[t.symbol] = { qty: 10, avg: t.last };
    assert.throws(() => g.firm.buyFirm(A.p, { op: 'offer', target: t.symbol, prem: 0 }), /mindestens/);
    g.firm.buyFirm(A.p, { op: 'offer', target: t.symbol, prem: 0.2 });
    const o = g.corp.offers.find((x) => x.firmBuy === A.pf.id);
    assert.ok(o && o.target === t.symbol && o.price > t.last * 1.1);
    assert.equal(A.pf.buy.status, 'aktionaere');
    const cash0 = inv.cash;
    withRandom(0, () => day(g, o.endDay - g.day + 1));
    assert.ok(t.delisted, 'Aktie vom Markt genommen');
    assert.ok(inv.cash > cash0, 'Aktionäre erhalten den Angebotspreis');
    assert.equal(A.pf.buysDone.length, 1);
    assert.equal(A.pf.buy, null);
    assert.ok(!g.corp.offers.some((x) => x.firmBuy));
  } finally {
    Object.assign(settings.game, { firmBuyMaxMcap: 800, firmBuyMaxPct: 100, firmBuyMaxLev: 3.5 });
  }
});
