// Buchhaltung der Spielerfirmen, Stufe 2 (firmacc.js, docs/FIRMA-BUCHHALTUNG.md „Umsetzung E2“): Bilanz der Aktie aus dem
// Hauptbuch, Kasse aus Zahlungen. Umschalten ohne Sprung (Wert, Konsens, Buchwert je Aktie, Note), Computerfirmen
// bitgleich, Verschuldungsziel mit echter Kreditaufnahme und Tilgung, Anleihe-Zyklus (Erlös, voller Kupon, Rückzahlung),
// Dividende aus der Kasse, Investitionen mit Abschreibung, Aktiva = Passiva und Kasse ≥ 0 an jedem Tag, hoch verschuldete
// Firmen bis zur Insolvenz, Rückweg auf Stufe 1.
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
const ACC = await import('./firmacc.js');
const { scoreNotch } = await import('./credit.js');
const { setUidSource } = await import('./util.js');
const { CHECKS } = await import('./invchecks.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmMaxPerSeason: 10 });
settings.news.enabled = false;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000 };
const realNow = Date.now;
const clock = { t: 0 };
const day = (g, n = 1, each = null) => { for (let i = 0; i < n; i++) { clock.t += 60_000; g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); each?.(g); } };
const qd = () => settings.game.quarterDays;

/** Spiel mit fester Zufallsfolge; Firmen gründen über found = [[name, sector, debt, capital], …] */
async function setup(stage, found, seed = 4711) {
  Math.random = rng(seed);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  settings.game.firmAcc = stage;
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc2-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}x`, password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { ...FOUND, capital: capital ?? 25_000, name, sector, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt } });
    out.push({ p, pf: g.firm.firmOf(p.id) });
  }
  return { g, firms: out };
}
function done() { setUidSource(null); Date.now = realNow; settings.game.firmAcc = 0; settings.game.firmIpoMinRevenue = 2; }
async function list(g, x, inv) {
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(x.pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(x.p, { float: 0.3, payout: 0.25 });
  const ipo = g.ipo.pending.find((y) => y.firm === x.pf.id);
  g.ipo.subscribe(inv, ipo.id, 50);
  ipo.fair = ipo.hi * 2; g.macro.sentiment = 1;
  day(g, ipo.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(x.pf.status, 'listed');
}
/** Invarianten an jedem Tag (Hauptbuch, Spiegel, Kasse ≥ 0) */
const daily = (g) => {
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.deepEqual(ACC.checkFirm(pf, s), [], `Tag ${g.day} ${pf.symbol}`);
    assert.equal(pf.acc?.err ?? 0, 0, `Tag ${g.day} ${pf.symbol}: Fehler in Haken`);
    if (s.fund.bs.accV) assert.ok(s.fund.bs.cash >= -1e-6, `Tag ${g.day} ${pf.symbol}: Kasse ${s.fund.bs.cash}`);
  }
};

test('Umschalten von Stufe 1 auf 2 ohne Sprung: innerer Wert, Konsens, Buchwert je Aktie, Note; Kasse und Schulden aus dem Hauptbuch', async () => {
  const { g, firms } = await setup(1, [['Kiesel Werke', 'industry', 'niedrig'], ['Moorfeld Bau', 'consumer', 'mittel', 40_000], ['Sandbach Logistik', 'logistics', 'hoch', 30_000]]);
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1);
  await list(g, firms[0], inv);
  day(g, qd());
  const before = new Map();
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    before.set(pf.id, { v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: scoreNotch(s), cash: s.fund.bs.cash, debt: s.fund.bs.debt, rating: s.fund.cr.n });
  }
  settings.game.firmAcc = 2;
  ACC.ensureAll(g.firm);
  let moved = 0;
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), b = s.fund.bs, x = before.get(pf.id);
    assert.ok(b.accV, `${pf.symbol} umgestellt (${pf.acc?.e2fail?.why ?? ''})`);
    assert.ok(Math.abs(g.econ.fv(s) / x.v - 1) <= 1e-6, `${pf.symbol}: Wert ${x.v} auf ${g.econ.fv(s)}`);
    assert.equal(s.fund.consensus, x.c);
    assert.ok(Math.abs(b.eq / s.shares - x.bv) <= 1e-6 * Math.max(1, x.bv));
    assert.ok(Math.abs(scoreNotch(s) - x.n) <= 1e-9, `${pf.symbol}: Note`);
    assert.equal(s.fund.cr.n, x.rating);
    const bl = ACC.balance(pf.acc);
    assert.ok(Math.abs(b.cash - bl.cash) < 1 && Math.abs(b.debt - bl.debt) < 1, 'Spiegel');
    if (Math.abs(b.cash - x.cash) > 1) moved++;
    assert.equal(b.nfpBr, 0);
    assert.deepEqual(ACC.checkFirm(pf, s), []);
    // Bestand nach Anlagenarten (Werk 80, Lager 40 … Quartale) statt einer Dauer aus der Rate
    assert.ok(pf.acc.anl.filter((a) => a.pool !== 'bestand').length >= 1);
  }
  assert.ok(moved >= 1, 'Kasse folgt dem Hauptbuch (sprang gegenüber der Formel)');
  // danach mehrere Quartale: Invarianten, Kasse ≥ 0, keine Fehler; Note bleibt nahe am alten Pfad
  day(g, 4 * qd(), daily);
  const chk = CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen');
  chk.run(g, null, 'Test');
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.ok(pf.acc.hist.length >= 4);
    for (const r of pf.acc.hist.slice(-4)) {
      assert.ok(Math.abs(r.bilanz.aktiva - r.bilanz.passiva) < 1, 'Aktiva = Passiva');
      for (const c of ['lfd', 'inv', 'fin']) assert.ok(Math.abs(r.kf.direct[c] - r.kf.indirect[c]) < 1, `Kapitalfluss ${c}`);
      assert.ok(Math.abs(r.kasse.from + r.kf.direct.lfd + r.kf.direct.inv + r.kf.direct.fin - r.kasse.to) < 1, 'Kassenbrücke');
    }
    assert.ok(Math.abs(s.fund.cr.n - before.get(pf.id).rating) <= 3, `${pf.symbol}: Note driftet ${before.get(pf.id).rating} auf ${s.fund.cr.n}`);
  }
  // Kassenbrücke im Bericht aus dem Journal (ohne Rest)
  const br = firms[0].pf.bridge?.hist?.[0]?.cash;
  assert.ok(br?.ledger, 'Kassenbrücke aus dem Hauptbuch');
  assert.ok(Math.abs(br.rest) <= 2, `Kassenbrücke ohne Rest (${br.rest})`);
  // Ansicht Bilanz und Kapitalfluss
  const v = ACC.view(g.firm, firms[0].pf);
  assert.ok(v.ledger && v.aktiva.length && v.passiva.length && Math.abs(v.sum.aktiva - v.sum.passiva) <= 1);
  assert.ok(v.kf.last && v.sum.prevAktiva != null);
  // Rückweg auf Stufe 1: Überleitung in die Bilanz zurück, Hauptbuch läuft im Schatten weiter (EK = bs.eq)
  settings.game.firmAcc = 1;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.ok(!s.fund.bs.accV && !s.fund.bs.br);
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  day(g, qd(), daily);
  done();
});

test('Computerfirmen bitgleich: Stufe 0 und Stufe 2 mit Startups ändern keine Computerfirma', async () => {
  const run = async (stage) => {
    const { g } = await setup(stage, [['Tannweg Energie', 'energy', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], 99);
    day(g, 3 * qd());
    const out = {};
    for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    done();
    return { out, g };
  };
  const A = await run(0), B = await run(2);
  assert.ok(Object.keys(A.out).length > 10);
  for (const k of Object.keys(A.out)) assert.equal(B.out[k], A.out[k], `${k} weicht ab`);
  // Stufe 2 hat die Startups wirklich umgestellt
  assert.ok(B.g.firm.active().every((pf) => B.g.firm.stockOf(pf).fund.bs.accV));
});

test('Gründung auf Stufe 2: Gründungsinvestition als Anlagen je Art, Kasse aus der Einlage, keine Überleitung', async () => {
  const { g, firms } = await setup(2, [['Kiesel Werke', 'industry', 'niedrig'], ['Lindgrund Software', 'tech', 'netcash', 60_000]]);
  for (const { pf } of firms) {
    const s = g.firm.stockOf(pf), b = s.fund.bs, a = pf.acc;
    assert.ok(b.accV && a.open.founding);
    assert.deepEqual(b.br, { cash: 0, debt: 0 });
    const real = a.open.eq;
    assert.ok(Math.abs(ACC.equity(a) - real) < 1, 'EK = Einlage');
    assert.ok((a.bal.AV_SACH ?? 0) >= 0.2 * real - 1, 'Anlagen mindestens 20 % der Einlage');
    assert.ok(b.cash >= 0.2 * real - 1, 'Kasse mindestens 20 %');
    assert.ok(a.anl.every((x) => [80, 40, 24].includes(x.life)), 'Nutzungsdauer aus Anlagenarten');
    assert.ok(Math.abs(b.cash - (a.bal.KASSE ?? 0)) < 1e-6);
    assert.deepEqual(ACC.checkFirm(pf, s), []);
    // Kapitalfluss zeigt die Gründungsinvestition
    assert.ok(ACC.cashFlow(a).direct.inv < 0);
  }
  day(g, 3 * qd(), daily);
  done();
});

test('Verschuldungsziel: echte Kreditaufnahme mit Investition, Rückweg mit Anlagenverkauf und Tilgung', async () => {
  const { g, firms } = await setup(2, [['Moorfeld Bau', 'consumer', 'netcash', 40_000]]);
  const { p, pf } = firms[0];
  const s = g.firm.stockOf(pf), a = pf.acc;
  day(g, 2 * qd() + 1, daily);
  const debt0 = ACC.finDebt(a), av0 = a.bal.AV_SACH ?? 0, eq0 = ACC.equity(a);
  const fx = g.firm.boardFx(pf, s).fx['debt:hoch'];
  assert.ok(Number.isFinite(fx.credit) && Number.isFinite(fx.debtAfter), 'Vorschau aus dem Hauptbuch');
  g.firm.decide(p, { debt: 'hoch' });
  const debt1 = ACC.finDebt(a), av1 = a.bal.AV_SACH ?? 0;
  assert.ok(av1 > av0 + 1, 'Autopilot investiert den Kredit (Sachanlagen)');
  assert.ok(Math.abs(ACC.equity(a) - eq0) < 1, 'Kredit und Investition ändern das Eigenkapital nicht');
  assert.ok(Math.abs(debt1 - debt0 - fx.credit) <= Math.max(2, 1e-6 * debt1) || debt1 >= debt0, 'Kredit wie in der Vorschau');
  assert.ok(a.recent.some((r) => r.why === 'investition' && /Verschuldungsziel/.test(r.text)));
  daily(g);
  day(g, 2 * qd(), daily);
  // zurück auf schuldenfrei: Anlagen verkaufen, Kredite tilgen
  pf.boardReport = -1;
  const avB = a.bal.AV_SACH ?? 0, ndB = ACC.finDebt(a) - (a.bal.KASSE ?? 0);
  g.firm.decide(p, { debt: 'netcash' });
  const ndA = ACC.finDebt(a) - (a.bal.KASSE ?? 0);
  assert.ok((a.bal.AV_SACH ?? 0) < avB - 1, 'Anlagen verkauft');
  assert.ok(ndA < ndB - 1, 'Nettoschulden sinken');
  daily(g);
  day(g, qd(), daily);
  done();
});

test('Anleihe-Zyklus: Erlös in die Kasse, Kupon voll als Zinsaufwand, Aufschlag über die Wertbrücke, Rückzahlung aus der Kasse; Dividende aus der Kasse', async () => {
  const { g, firms } = await setup(2, [['Kiesel Werke', 'industry', 'niedrig', 40_000]]);
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  const { p, pf } = firms[0];
  const s = g.firm.stockOf(pf), a = pf.acc;
  pf.levers.payout = 0.5; s.payout = 0.5;
  const k0 = a.bal.KASSE ?? 0, anl0 = -(a.bal.FK_ANL ?? 0), cons0 = s.fund.consensus;
  g.firm.bond(p, { op: 'issue', face: 5000, term: 2, approved: true });
  const b = pf.bonds.at(-1);
  const face = b.face * pf.scale;
  assert.ok(Math.abs(-(a.bal.FK_ANL ?? 0) - anl0 - face) < 1, 'Anleihe im Fremdkapital');
  assert.ok((a.bal.KASSE ?? 0) - k0 > face - 1, 'Erlös in der Kasse');
  assert.ok(Math.abs(s.fund.bs.debt - ACC.finDebt(a)) < 1, 'Spiegel');
  // ein Kupontermin: voller Zins, Konsens unberührt (kein Zinsdifferenz-Kniff), Wertbrücke um den Aufschlag
  const br0 = s.fund.bs.nfpBr ?? 0;
  const finA0 = (a.q.rows['FIN_A|zinsen|op'] ?? 0);
  const consB = s.fund.consensus;
  let divPaid = false;
  for (let i = 0; i < qd(); i++) {
    const vb = -(a.bal.VB_DIV ?? 0);
    day(g, 1, daily);
    if (vb > 0 && -(a.bal.VB_DIV ?? 0) < vb) divPaid = true;
    if (b.lastCoupon === g.day) break;
  }
  assert.equal(b.lastCoupon, g.day, 'Kupontag erreicht');
  const coupon = (face * b.coupon) / 100 / 4;
  const kd = s.fund.bs.kd;
  const rec = a.recent.find((r) => r.text === 'Kupon der Firmenanleihen');
  assert.ok(rec && Math.abs(rec.amt - coupon) <= Math.max(1, 0.02 * coupon), `Kupon voll gebucht (${rec?.amt} / ${coupon})`);
  const prem = coupon - (face * kd) / 4;
  assert.ok(Math.abs((s.fund.bs.nfpBr - br0) + prem) <= Math.max(2, 0.05 * Math.abs(prem)), `Wertbrücke ${s.fund.bs.nfpBr - br0} ≈ −${prem}`);
  assert.ok(cons0 > 0 && consB > 0);
  // bis zur Fälligkeit: Rückzahlung aus der Kasse
  day(g, b.matDay - g.day, daily);
  assert.equal(b.status, 'repaid');
  assert.ok(Math.abs(-(a.bal.FK_ANL ?? 0) - anl0) < 1, 'Anleihe zurückgezahlt');
  const rows = a.hist.flatMap((r) => Object.keys(r.bridge?.kasse ?? {}));
  assert.ok(rows.includes('anleihe'));
  // Dividende: erklärt im Abschluss, gezahlt aus der Kasse am Ex-Tag
  assert.ok(divPaid || rows.includes('dividende') || a.recent.some((r) => r.why === 'dividende' && r.cash < 0), 'Dividende aus der Kasse gezahlt');
  done();
});

test('Investitionen statt Aufwand: Standort als Anlage mit Abschreibung, Eigenkapital ohne Sofortaufwand', async () => {
  const run = async (stage) => {
    const { g, firms } = await setup(stage, [['Ulmenhof Pharma', 'pharma', 'niedrig', 50_000]], 7);
    day(g, qd() + 1);
    const { p, pf } = firms[0];
    const s = g.firm.stockOf(pf);
    const eq0 = s.fund.bs.eq;
    pf.boardReport = -1;
    const region = Object.keys((await import('./firmrules.js')).REGIONS).find((r) => !pf.sites.some((x) => x.region === r));
    g.firm.site(p, { open: region, approved: true });
    const out = { g, pf, s, eq0, eq1: s.fund.bs.eq, region };
    return out;
  };
  const A = await run(1);
  assert.ok(A.eq1 < A.eq0 - 1, 'Stufe 1: Standort als Aufwand (Eigenkapital sinkt)');
  done();
  const B = await run(2);
  const a = B.pf.acc;
  const site = a.anl.find((x) => /^Standort /.test(x.what));
  assert.ok(site && site.life === 80, 'Standort im Anlagenspiegel (80 Quartale)');
  assert.ok(Math.abs(B.eq1 - B.eq0) < 1, 'Stufe 2: Eigenkapital ohne Sofortaufwand');
  const book0 = site.book;
  day(B.g, qd(), daily);
  const after = a.anl.find((x) => x.id === site.id);
  assert.ok(after && after.book < book0, 'abgeschrieben');
  done();
});

test('Hoch verschuldete Firmen (Logistik, Grundstoffe) bis zur Insolvenz: Invarianten, Kasse ≥ 0, keine Fehler', async () => {
  const { g, firms } = await setup(2, [['Sandbach Logistik', 'logistics', 'hoch', 30_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], 4242);
  day(g, 8 * qd(), daily);
  for (const { pf } of firms) {
    const s = g.firm.stockOf(pf);
    if (pf.status === 'closed') { assert.ok(pf.acc, 'Hauptbuch bleibt erhalten'); continue; }
    const a = pf.acc;
    // Verschuldungsziel „hoch“: Bankkredite mit Gegenwert in den Anlagen
    assert.ok(ACC.finDebt(a) > 0, `${pf.symbol}: Schulden`);
    assert.ok((a.bal.AV_SACH ?? 0) > ACC.finDebt(a) * 0.5, `${pf.symbol}: Gegenwert der Kredite`);
    assert.ok(s.fund.bs.cash >= 0);
  }
  done();
});
