// Buchhaltung der Spielerfirmen, Stufe 4b (firmacc.js, accrules.js, docs/FIRMA-BUCHHALTUNG.md „Umsetzung E4b“): Vorräte aus
// Einkauf und Verbrauch, Absorber mit Preis- und Mengenwirkung und Auslastungsgrenze, Anlaufkurve der Erweiterungen,
// Stückpreise mit dem Kostenindex, Segmente (Ausland, Töchter, Großkunden, Lieferungen an Partner) als eigene Linien,
// Patente im Material je Einheit. Umschalten ohne Sprung mit Rückfall und Meldung, Rückweg auf Stufe 4 und 3,
// Computerfirmen bitgleich.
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
const R = await import('./accrules.js');
const C = await import('./firmops.js');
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

async function setup(stage, found, { seed = 4711, b4 = false, sc = 0 } = {}) {
  Math.random = rng(seed);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  settings.game.firmAcc = stage;
  settings.game.firmAcc4b = b4;
  settings.game.firmScStage = sc;
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc4b-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}b`, password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { ...FOUND, capital: capital ?? 25_000, name, sector, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt } });
    out.push({ p, pf: g.firm.firmOf(p.id) });
  }
  return { g, firms: out };
}
function done() { setUidSource(null); Date.now = realNow; settings.game.firmAcc = 0; settings.game.firmAcc4b = false; settings.game.firmScStage = 0; settings.game.firmIpoMinRevenue = 2; }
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
const expE = (s) => (s.fund.consensus / (1 + (s.fund.gbias ?? 0))) * s.shares;
/** Invarianten an jedem Tag: Hauptbuch, Plan = Konsens, Eigenkapital der Aktie ohne offenes Tagesergebnis, Vorräte ≥ 0 */
const daily = (g) => {
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.deepEqual(ACC.checkFirm(pf, s), [], `Tag ${g.day} ${pf.symbol}`);
    assert.equal(pf.acc?.err ?? 0, 0, `Tag ${g.day} ${pf.symbol}: Fehler in Haken`);
    if (pf.acc?.p3) {
      const ni = R.planGuv(pf.acc.drv).ni;
      assert.ok(Math.abs(ni - expE(s)) <= 1e-6 * Math.max(1, Math.abs(ni)), `Tag ${g.day} ${pf.symbol}: Plan ${ni} ≠ Konsens ${expE(s)}`);
    }
    if (pf.acc?.p4) {
      const bl = ACC.balance(pf.acc);
      assert.ok(Math.abs(s.fund.bs.eq - (bl.eq - ACC.clearNet(pf.acc))) <= 1e-6 * Math.max(1, Math.abs(bl.eq)), 'Eigenkapital der Aktie ohne offenes Tagesergebnis');
    }
    if (pf.acc?.p4?.b) assert.ok((pf.acc.bal.UV_VOR ?? 0) >= -1e-6, `Tag ${g.day} ${pf.symbol}: Vorräte ${pf.acc.bal.UV_VOR}`);
  }
};
const probe = (g, s) => ({ v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: scoreNotch(s) });
const same = (x, y, what) => {
  assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9, `${what}: Wert ${x.v} auf ${y.v}`);
  assert.equal(y.c, x.c, `${what}: Konsens`);
  assert.ok(Math.abs(y.bv - x.bv) <= 1e-9 * Math.max(1, Math.abs(x.bv)), `${what}: Buchwert je Aktie`);
  assert.ok(Math.abs(y.n - x.n) <= 1e-12, `${what}: Note`);
};

test('Preis- und Mengenwirkung (rein): Absorber teilt die Lücke, Auslastungsgrenze, Preisband, Ergebnis genau', () => {
  const mk = () => R.restructure4(R.calibrate({ E: 1e6, m: 0.08, afa: 2e5, zins: 5e4, matK: 0.45, need: 0.06, logK: 0.05, persK: 0.25, wage: 60_000, pBase: 100 }).drv, {}).drv;
  // gleiche Ergebnisänderung: halbe Menge, halber Preis
  const a = mk(), b = mk();
  const ni1 = 1.2e6;
  R.solveD(a, ni1);
  const r = R.solveDP(b, ni1);
  assert.ok(Math.abs(R.planGuv(b).ni - ni1) <= 1e-6 * ni1, 'Plan = Ziel');
  assert.ok(r.d > 0 && r.p > 0, 'Menge und Preis steigen');
  assert.ok(b.d - 1 < (a.d - 1) * 0.6, `Mengenwirkung kleiner (${b.d} gegen ${a.d})`);
  assert.ok(R.planGuv(b).U < R.planGuv(a).U, 'weniger Umsatzwachstum als über die Menge allein');
  // Auslastungsgrenze: d steigt nicht über D_CAP, der Preis nimmt den Rest (im Band)
  const c = mk();
  R.solveDP(c, 3e6);
  assert.ok(c.d <= R.D_CAP + 1e-12, `d ${c.d}`);
  assert.ok(Math.abs(R.planGuv(c).ni - 3e6) <= 1e-6 * 3e6);
  assert.ok(c.lines.base.P <= R.P_BAND[1] * c.lines.base.Pref + 1e-9 || c.d > R.D_CAP - 1e-12, 'Preisband oder Menge über der Grenze');
  // großer Einbruch: Preis höchstens bis zum Band, darunter Menge, unter D_MIN Leerkosten
  const e = mk();
  R.solveDP(e, -5e6);
  assert.ok(e.lines.base.P >= R.P_BAND[0] * e.lines.base.Pref - 1e-9 && e.d >= R.D_MIN - 1e-12);
  assert.ok(Math.abs(R.planGuv(e).ni - -5e6) <= 1e-6 * 5e6);
  // Rückführung der Auslastung: gleiches Ergebnis vor Steuern, d näher an 1, weniger Umsatz
  const f = mk();
  f.d = 1.3;
  const p0 = R.planGuv(f);
  const dd = R.revertD(f);
  assert.ok(dd < 0 && f.d < 1.3 && f.d > 1, `d ${f.d}`);
  assert.ok(Math.abs(R.planGuv(f).ebt - p0.ebt) <= 1e-6 * Math.abs(p0.ebt), 'Ergebnis gleich');
  assert.ok(R.planGuv(f).U < p0.U, 'Umsatz sinkt');
});

test('Segmente, Lieferungen an Partner und Kostenindex der Stückpreise (rein)', () => {
  const drv = R.restructure4(R.calibrate({ E: 1e6, m: 0.08, afa: 2e5, zins: 5e4, matK: 0.45, need: 0.06, logK: 0.05, persK: 0.25, wage: 60_000, pBase: 100 }).drv, {}).drv;
  const e0 = R.planGuv(drv).ebt;
  assert.equal(R.segShift(drv, 'ausland', 1e5), 1e5);
  assert.ok(drv.lines.ausland && drv.lines.ausland.name === 'Ausland' && drv.lines.ausland.P === drv.lines.base.P);
  assert.ok(Math.abs(R.planGuv(drv).ebt - e0 - 1e5) <= 1e-6, 'Deckungsbeitrag der Linie');
  // Rückgang über die Linie hinaus: Rest in die Menge des Stammgeschäfts, Linie entfällt
  const Q0 = drv.lines.base.Q;
  R.segShift(drv, 'ausland', -3e5);
  assert.ok(!drv.lines.ausland && drv.lines.base.Q < Q0);
  assert.ok(Math.abs(R.planGuv(drv).ebt - e0 + 2e5) <= 1e-6);
  // Lieferungen an Partner: Umsatz aus der Menge des Stammgeschäfts herausgelöst, Ergebnis gleich
  const e1 = R.planGuv(drv).ebt, U1 = R.planGuv(drv).U;
  const dE = R.setCarve(drv, 'b2b', 5e6);
  assert.ok(Math.abs(dE) <= 1e-6 * Math.abs(e1) && Math.abs(R.planGuv(drv).U - U1) <= 1e-6 * U1, 'kein Zusatzgeschäft');
  assert.ok(Math.abs(R.planGuv(drv).byLine.b2b - 5e6) <= 1e-6 * 5e6);
  R.setCarve(drv, 'b2b', 0);
  assert.ok(!drv.lines.b2b && Math.abs(R.planGuv(drv).U - U1) <= 1e-6 * U1);
  // Kostenindex: Preise und Stückkosten aller Linien steigen mit, Bezugspreis mit
  drv.lines.base.Pref = drv.lines.base.P;
  const P0 = drv.lines.base.P, k0 = drv.lines.base.kmat;
  R.indexUnits(drv, 1.01);
  assert.ok(Math.abs(drv.lines.base.P / P0 - 1.01) < 1e-12 && Math.abs(drv.lines.base.kmat / k0 - 1.01) < 1e-12 && Math.abs(drv.lines.base.Pref / P0 - 1.01) < 1e-12);
  // Segmentlinien bleiben beim Neusetzen der Produkte nur auf Stufe 4b stehen
  R.segShift(drv, 'kunden', 5e4);
  const x = JSON.parse(JSON.stringify(drv));
  R.setProdLines(x, [], { keepSeg: true });
  assert.ok(x.lines.kunden);
  R.setProdLines(x, []);
  assert.ok(!x.lines.kunden);
});

test('Umschalten von 4 auf 4b ohne Sprung, Vorräte aus Einkauf und Verbrauch, Abschlüsse, Rückweg auf 4 und 3', async () => {
  const { g, firms } = await setup(4, [['Kiesel Werke', 'industry', 'niedrig'], ['Moorfeld Bau', 'consumer', 'mittel', 40_000], ['Ulmenhof Pharma', 'pharma', 'niedrig', 50_000]], { sc: 2 });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  day(g, Math.max(1, g.firm.stockOf(firms[0].pf).fund.nextEarningsDay - g.day - 4), daily);   // mitten im Quartal
  const before = new Map();
  for (const pf of g.firm.active()) before.set(pf.id, { pr: probe(g, g.firm.stockOf(pf)), inv: pf.acc.bal.UV_VOR ?? 0 });
  const notes0 = g.firm.log.length;
  settings.game.firmAcc4b = true;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = before.get(pf.id);
    assert.ok(pf.acc.p4?.b, `${pf.symbol} auf Stufe 4b (${pf.acc.e4bfail?.why ?? ''})`);
    same(x.pr, probe(g, s), pf.symbol);
    assert.equal(pf.acc.bal.UV_VOR ?? 0, x.inv, 'beim Umstellen nichts gebucht');
    assert.equal(pf.acc.p4.b.invT, Math.max(0, x.inv), 'Zielbestand = heutiger Bestand');
    assert.equal(pf.acc.drv.lines.base.Pref, pf.acc.drv.lines.base.P, 'Bezugspreis');
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  assert.ok(g.firm.log.slice(0, g.firm.log.length - notes0).some((e) => /Stufe 4b: .* umgestellt/.test(e.text)), 'Meldung an die Spielleitung');
  // ein Tag: Einkauf an Vorräte, Verbrauch aus dem Lager; Kasse und Eigenkapital der Aktie unberührt
  const pf0 = firms[0].pf, s0 = g.firm.stockOf(pf0);
  const mat0 = pf0.acc.q.rows['MAT|markt|op'] ?? 0;
  day(g, 1, daily);
  const t = pf0.acc.p4.today;
  assert.ok(t.inv && t.inv.out > 0 && t.inv.in >= 0, 'Zugang und Abgang');
  assert.ok(Math.abs((pf0.acc.q.rows['MAT|markt|op'] ?? 0) - mat0 - t.inv.out) <= 1, 'Verbrauch = Material des Tages');
  assert.ok(Math.abs(pf0.acc.p4.b.mv - (pf0.acc.p4.b.q.in - pf0.acc.p4.b.q.out)) <= 1e-6 * Math.max(1, pf0.acc.p4.b.q.in), 'Bewegung = Zugang − Abgang');
  assert.ok(!Object.keys(pf0.acc.q.rows).some((k) => k.startsWith('KASSE|markt|')), 'Einkäufe ohne Kasse');
  assert.ok((pf0.acc.bal.VB_ABR ?? 0) < 0 && Number.isFinite(s0.fund.bs.cash), 'Einkäufe als Verbindlichkeit des Quartals');
  // vier Quartale: Invarianten an jedem Tag; Abschluss rechnet Einkäufe ab, Vorräte bleiben stehen
  day(g, 4 * qd(), daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    const reps = pf.acc.hist.filter((r) => r.s4 && r.inv);
    assert.ok(reps.length >= 3, `${pf.symbol}: Abschlüsse auf Stufe 4b`);
    for (const r of reps) {
      const q = s.fund.quarters.find((x) => x.label === r.label);
      assert.ok(Math.abs(r.adj - q.eps * s.shares) <= Math.max(2, 1e-6 * Math.abs(r.adj)), 'bereinigtes Ergebnis = q.eps × Aktien');
      assert.ok(!r.bilanz.items.UV_ABR && !r.bilanz.items.VB_ABR, 'Tagesbuchungen abgerechnet');
      assert.ok(Math.abs(r.bilanz.aktiva - r.bilanz.passiva) < 1, 'Aktiva = Passiva');
      assert.ok(r.inv.out > 0 && r.inv.stock >= 0, 'Vorräte bewegt');
    }
    assert.ok(Math.abs(pf.acc.p4.b.mv - pf.acc.p4.b.q.in + pf.acc.p4.b.q.out) <= 1e-6 * Math.max(1, pf.acc.p4.b.q.in), 'Bewegung seit dem Abschluss');
    // Vorräte folgen dem Ziel (Glättung über INV_TAU Tage)
    const T = ACC.view(g.firm, pf).drivers.b4.inv.T, V = pf.acc.bal.UV_VOR ?? 0;
    assert.ok(Math.abs(V - T) <= 0.35 * Math.max(T, 1) + 1, `${pf.symbol}: Vorräte ${V} gegen Ziel ${T}`);
    assert.ok(pf.acc.drv.d <= Math.max(R.D_CAP, 1) + 1e-9, `${pf.symbol}: d ${pf.acc.drv.d}`);
  }
  // Ansicht: Vorräte, Preis und Auslastung
  const v = ACC.view(g.firm, pf0);
  assert.ok(v.drivers.b4 && v.drivers.b4.inv.stock >= 0 && v.drivers.b4.px > 0 && v.drivers.b4.inv.hist.length >= 1, 'Ansicht Stufe 4b');
  // Rückweg auf Stufe 4: Bewegungen des Quartals zurück, Segmente in die Menge, nichts springt
  const x4 = new Map();
  for (const pf of g.firm.active()) x4.set(pf.id, probe(g, g.firm.stockOf(pf)));
  settings.game.firmAcc4b = false;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.ok(pf.acc.p4 && !pf.acc.p4.b, `${pf.symbol}: Stufe 4`);
    same(x4.get(pf.id), probe(g, s), `${pf.symbol} zurück auf 4`);
    assert.ok(!Object.keys(pf.acc.drv.lines).some((id) => R.SEG[id]), 'keine Segmentlinien');
    assert.ok(Math.abs(R.planGuv(pf.acc.drv).ni - expE(s)) <= 1e-6 * Math.max(1, Math.abs(expE(s))));
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  day(g, qd(), daily);
  // wieder 4b, dann direkt zurück auf Stufe 3 (nimmt 4b mit zurück)
  settings.game.firmAcc4b = true;
  ACC.ensureAll(g.firm);
  day(g, 3, daily);
  const x3 = new Map();
  for (const pf of g.firm.active()) { assert.ok(pf.acc.p4.b); x3.set(pf.id, probe(g, g.firm.stockOf(pf))); }
  settings.game.firmAcc = 3;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.ok(!pf.acc.p4 && pf.acc.p3, `${pf.symbol}: Stufe 3`);
    assert.ok(Math.abs(ACC.clearNet(pf.acc)) < 1e-6, 'keine offenen Tagesbuchungen');
    same(x3.get(pf.id), probe(g, s), `${pf.symbol} zurück auf 3`);
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  day(g, qd(), daily);
  done();
});

// Ohne Gegenangebote (bidWar): Ob und wer mitbietet, entscheidet hrand über die Kennung des Angebots (corporate.js). Kennungen
// kommen hier aus einem gemeinsamen Zähler, den auch die Buchhaltung weiterdreht – im Spiel sind sie ohnehin zufällig.
test('Computerfirmen bitgleich: Stufe 0 und Stufe 4b mit Startups und Lieferkette ändern keine Computerfirma', async () => {
  const run = async (stage, b4) => {
    const { g } = await setup(stage, [['Tannweg Energie', 'energy', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], { seed: 99, b4, sc: 2 });
    day(g, 3 * qd(), stage === 4 ? daily : null);
    const out = {};
    for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    const firms = g.firm.active().map((pf) => ({ b: !!pf.acc?.p4?.b }));
    done();
    return { out, firms };
  };
  settings.game.bidWar = false;
  let A, B;
  try { A = await run(0, false); B = await run(4, true); } finally { settings.game.bidWar = true; }
  assert.ok(Object.keys(A.out).length > 10);
  for (const k of Object.keys(A.out)) assert.equal(B.out[k], A.out[k], `${k} weicht ab`);
  assert.ok(B.firms.every((x) => x.b), 'Startups auf Stufe 4b');
});

test('Segmente aus Entscheidungen, Patente im Material, Partner-Lieferungen, Anlaufkurve der Erweiterungen', async () => {
  const { g, firms } = await setup(4, [['Lindgrund Technik', 'tech', 'netcash', 60_000]], { seed: 7, b4: true });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  day(g, 3, daily);
  const { pf } = firms[0];
  const s = g.firm.stockOf(pf), f = s.fund, a = pf.acc;
  assert.ok(a.p4?.b, 'Stufe 4b');
  // Ausland: Gewinnniveau +2 % über eine Entscheidung wird eine eigene Linie, Plan = Konsens
  const Q0 = a.drv.lines.base.Q;
  C.mut(g.firm, pf, s, () => C.level(s, 0.02), 'ausland');
  ACC.sync4(g.firm, pf, s);
  assert.ok(a.drv.lines.ausland?.Q > 0, 'Linie Ausland');
  assert.ok(Math.abs(a.drv.lines.base.Q - Q0) <= 1e-9 * Q0, 'Stammgeschäft unverändert');
  assert.ok(Math.abs(a.p3.gap) <= 1e-6 * Math.abs(a.plan.ni));
  // Patent: Verbesserung senkt das Material je Einheit
  const k0 = a.drv.lines.base.kmat;
  C.mut(g.firm, pf, s, () => C.level(s, 0.01), 'patente');
  ACC.sync4(g.firm, pf, s);
  assert.ok(a.drv.lines.base.kmat < k0, 'Material je Einheit sinkt');
  assert.ok(Math.abs(a.p3.gap) <= 1e-6 * Math.abs(a.plan.ni));
  // Lieferungen an andere Spielerfirmen: Linie aus der Menge, Auf-/Abschlag als Abweichung im Erlös der Partner-Lieferungen
  g.firm.sc ??= {};
  const V = 0.05 * a.plan.U;
  g.firm.sc.b2b = [...(g.firm.sc.b2b ?? []), { id: 'x1', sup: pf.id, buy: 'nix', kind: 'ware', in: 'chips', share: 0.1, price: 0.02, left: 2, q: 2, day: g.day, V, al: { n: 0, a: 0 }, sum: { fee: 0, pen: 0 } }];
  const U0 = R.planGuv(a.drv).U;
  ACC.sync4(g.firm, pf, s);
  assert.ok(a.drv.lines.b2b?.Q > 0 && Math.abs(R.planGuv(a.drv).byLine.b2b - V) <= 1e-6 * V, `Linie Partner ${R.planGuv(a.drv).byLine.b2b} gegen ${V}`);
  assert.ok(Math.abs(R.planGuv(a.drv).U / U0 - 1) < 0.02, 'kein Zusatzgeschäft');
  const c0 = f.consensus, e0 = a.q.rows['ERL.b2b|vertrieb|abw'] ?? 0;
  assert.ok(C.acc4b(g.firm, pf, s));
  C.mut(g.firm, pf, s, () => C.bookRun(g.firm, pf, s, 5e4, { konto: 'ERL.b2b' }), 'vertrieb');
  assert.equal(f.consensus, c0);
  assert.ok(Math.abs((a.q.rows['ERL.b2b|vertrieb|abw'] ?? 0) - e0 + 5e4) <= 1e-6, 'Erlös der Partner-Lieferungen');
  g.firm.sc.b2b = g.firm.sc.b2b.filter((c) => c.id !== 'x1');
  ACC.sync4(g.firm, pf, s);
  assert.ok(!a.drv.lines.b2b, 'Vertrag beendet');
  // Anlaufkurve: Erweiterung (Kredit und Investition) wirkt über RAMP_Q Quartale auf die Kapazität
  const Qb = a.drv.lines.base.Q;
  ACC.onLever(g.firm, pf, s, 3);
  ACC.sync4(g.firm, pf, s);
  const ramp = a.p4.b.ramp.reduce((t, r) => t + r.e, 0);
  if (ramp > 0) {
    assert.ok(Math.abs(a.drv.lines.base.Q - Qb) <= 1e-9 * Qb, 'Kapazität noch nicht erhöht');
    assert.ok(Math.abs(a.p3.gap) <= 1e-6 * Math.abs(a.plan.ni), 'Absorber trägt die Lücke');
    day(g, f.nextEarningsDay - g.day, daily);
    assert.ok(a.drv.lines.base.Q > Qb, 'erster Teil der Kapazität');
    assert.ok(a.p4.b.ramp.every((r) => r.n < R.RAMP_Q) || a.p4.b.ramp.length > 1, 'Anlauf läuft');
  }
  day(g, qd(), daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});

test('Rückfall: springt beim Umstellen auf 4b etwas, bleibt die Firma auf Stufe 4 und die Spielleitung bekommt eine Meldung', async () => {
  const { g, firms } = await setup(4, [['Erlental Pflege', 'health', 'niedrig']], { seed: 31 });
  day(g, qd() + 2, daily);
  const { pf } = firms[0];
  const s = g.firm.stockOf(pf);
  const c0 = s.fund.consensus, drv0 = JSON.stringify(pf.acc.drv);
  const fv = g.econ.fv.bind(g.econ);
  let n = 0;
  g.econ.fv = (x) => fv(x) * (x === s ? 1 + 0.01 * n++ : 1);
  settings.game.firmAcc4b = true;
  ACC.ensureAll(g.firm);
  g.econ.fv = fv;
  assert.ok(pf.acc.p4 && !pf.acc.p4.b && pf.acc.e4bfail?.why, 'auf Stufe 4 geblieben');
  assert.match(pf.acc.e4bfail.why, /innerer Wert/);
  assert.ok(g.firm.log.some((e) => /Stufe 4b: .* bleibt auf Stufe 4/.test(e.text)), 'Meldung');
  assert.equal(s.fund.consensus, c0);
  assert.equal(JSON.stringify(pf.acc.drv), drv0, 'Treiber unverändert');
  day(g, qd(), daily);
  assert.ok(!pf.acc.p4.b);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});
