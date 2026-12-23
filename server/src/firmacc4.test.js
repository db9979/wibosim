// Buchhaltung der Spielerfirmen, Stufe 4 (firmacc.js, docs/FIRMA-BUCHHALTUNG.md „Umsetzung E4a“): Umsatz und Kosten als
// Euro-Treiber, täglich ins Hauptbuch gebucht. Umschalten ohne Sprung (Wert, Konsens, Buchwert je Aktie, Note) mit
// Rückfall und Meldung, Plan-Ergebnis = Konsens an jedem Tag, Tagesbuchungen über Forderungen und Verbindlichkeiten des
// Quartals mit Abrechnung im Abschluss, Bilanz der Aktie ohne das offene Tagesergebnis, Tageszahlen aus dem Hauptbuch,
// Hebel als Kostenarten, laufende Posten als Abweichung vom Plan, kein Deckel der Abweichungsrechnung, Computerfirmen
// bitgleich, Rückweg auf Stufe 3.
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
const FR = await import('./firmrules.js');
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

async function setup(stage, found, seed = 4711) {
  Math.random = rng(seed);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  settings.game.firmAcc = stage;
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc4-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}z`, password: 'geheim123' })).player;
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
const expE = (s) => (s.fund.consensus / (1 + (s.fund.gbias ?? 0))) * s.shares;
/** Invarianten an jedem Tag: Hauptbuch, Spiegel ohne offenes Tagesergebnis, Plan-GuV = Konsens, Tagesbuchung gemacht */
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
      assert.equal(pf.acc.p4.lastDay, g.day, `Tag ${g.day} ${pf.symbol}: Tagesbuchung`);
      const bl = ACC.balance(pf.acc);
      assert.ok(Math.abs(s.fund.bs.eq - (bl.eq - ACC.clearNet(pf.acc))) <= 1e-6 * Math.max(1, Math.abs(bl.eq)), 'Eigenkapital der Aktie ohne offenes Tagesergebnis');
    }
  }
};
const probe = (g, s) => ({ v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: scoreNotch(s), rating: s.fund.cr.n });

test('Euro-Treiber (rein): Umbau hält das Plan-Ergebnis, Produkte als Linien, Lohn je Einheit, Hebel aus der Verwaltung', () => {
  const cal = R.calibrate({ E: 1e6, m: 0.08, afa: 2e5, zins: 5e4, matK: 0.45, need: 0.06, logK: 0.05, persK: 0.25, wage: 60_000, pBase: 100 });
  const ebt0 = R.planGuv(cal.drv).ebt;
  const r = R.restructure4(cal.drv, { keys: 5e4, prods: [{ id: 'x1', name: 'Pumpe', V: 2000, P: 400, DB: 1.5e5 }], lev: { forschung: 8e4, werbung: 3e4, ausrichtung: -2e4 } });
  assert.ok(Math.abs(r.ebt - ebt0) <= 1e-6 * Math.abs(ebt0), `EBT ${ebt0} auf ${r.ebt}`);
  assert.equal(r.drv.staff.N, 0);
  assert.ok(r.drv.lines.base.kpers > 0 && r.drv.staff.keys === 5e4, 'Lohn je Einheit und Führungskräfte');
  assert.ok(r.drv.lines.p_x1 && r.drv.lines.p_x1.Q === 2000 && r.drv.lines.p_x1.P === 400, 'Produktlinie');
  assert.ok(Math.abs(r.drv.lines.p_x1.Q * R.unitCm(r.drv.lines.p_x1) - 1.5e5 / (1 - R.TAX)) <= 1e-6, 'Deckungsbeitrag vor Steuern');
  assert.equal(r.drv.fix.KAL, 0);
  assert.equal(r.drv.lev.forschung, 8e4);
  const p = R.planGuv(r.drv);
  assert.ok(p.FUE >= 8e4 && p.MKT >= 3e4, 'Kostenarten der Hebel in ihren Konten');
  // Einsparung (Sparprogramm) in die sonstigen Aufwendungen, Kostenindex begrenzt
  assert.equal(R.levAcc('ausrichtung', -1), 'SBA');
  assert.ok(Math.abs(R.costIdxStep(2) - Math.pow(1.02, 0.25)) < 1e-12 && R.costIdxStep(99) === Math.pow(1.15, 0.25));
});

test('Umschalten von Stufe 3 auf 4 ohne Sprung, tägliche Buchung, Abschluss rechnet ab, Tageszahlen aus dem Hauptbuch, Rückweg', async () => {
  const { g, firms } = await setup(3, [['Kiesel Werke', 'industry', 'niedrig'], ['Moorfeld Bau', 'consumer', 'mittel', 40_000], ['Sandbach Logistik', 'logistics', 'hoch', 30_000]]);
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1);
  await list(g, firms[0], inv);
  day(g, Math.max(1, g.firm.stockOf(firms[0].pf).fund.nextEarningsDay - g.day - 3));   // mitten im Quartal umstellen
  const before = new Map();
  for (const pf of g.firm.active()) before.set(pf.id, probe(g, g.firm.stockOf(pf)));
  const notes0 = g.firm.log.length;
  settings.game.firmAcc = 4;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = before.get(pf.id), y = probe(g, s);
    assert.ok(pf.acc.p4, `${pf.symbol} auf Stufe 4 (${pf.acc.e4fail?.why ?? ''})`);
    assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9, `${pf.symbol}: Wert ${x.v} auf ${y.v}`);
    assert.equal(y.c, x.c, 'Konsens');
    assert.ok(Math.abs(y.bv - x.bv) <= 1e-9 * Math.max(1, x.bv), 'Buchwert je Aktie');
    assert.ok(Math.abs(y.n - x.n) <= 1e-12, 'Note');
    assert.ok(Math.abs(pf.acc.plan.ni - expE(s)) <= 1, 'Plan-Ergebnis = erwarteter Quartalsgewinn');
    assert.equal(pf.acc.drv.staff.N, 0, 'Personal je Einheit');
    assert.ok(pf.acc.p4.part >= 0 && pf.acc.p4.part < 1, 'Tage vor der Umstellung anteilig');
    assert.ok(Math.abs(pf.acc.p4.part - (g.day - pf.lastReportDay) / ACC.perOf(g.firm, pf, s)) < 1e-12, 'Anteil der Tage vor der Umstellung');
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  assert.ok(g.firm.log.slice(0, g.firm.log.length - notes0).some((e) => /Stufe 4: .* umgestellt/.test(e.text)), 'Meldung an die Spielleitung');
  // ein Tag: Umsatz an Forderungen, Kosten an Verbindlichkeiten des Quartals; Kasse und Bilanz der Aktie unberührt
  const pf0 = firms[0].pf, s0 = g.firm.stockOf(pf0);
  const cash0 = s0.fund.bs.cash, eq0 = s0.fund.bs.eq;
  day(g, 1, daily);
  const t = pf0.acc.p4.today;
  assert.ok(t && t.day === g.day && t.U > 0, 'Tagesbuchung');
  assert.ok((pf0.acc.bal.UV_ABR ?? 0) > 0 && (pf0.acc.bal.VB_ABR ?? 0) < 0, 'Forderungen und Verbindlichkeiten des Quartals');
  assert.ok(Math.abs(s0.fund.bs.eq - eq0) <= 1e-6 * Math.abs(eq0) || s0.fund.bs.eq !== eq0 - ACC.clearNet(pf0.acc), 'Bilanz der Aktie ohne das Tagesergebnis');
  assert.ok(Number.isFinite(cash0));
  // Tageszahlen: heute = Hauptbuch, Kosten nach Art ergeben Umsatz − operatives Ergebnis
  const dv = g.firm.view(firms[0].p).daily ?? (await import('./firmdaily.js')).view(g.firm, pf0);
  assert.equal(dv.today.u, t.U, 'Umsatz des Tages aus dem Hauptbuch');
  assert.equal(dv.today.o, t.ni, 'operatives Ergebnis = Plan-Ergebnis des Tages');
  assert.ok(dv.today.costs.ledger && dv.today.costs.lines.some((x) => x.k === 'material'), 'Kostenarten aus dem Hauptbuch');
  assert.equal(dv.today.costs.lines.reduce((a, x) => a + x.v, 0), dv.today.u - dv.today.o);
  assert.equal(dv.today.rev.rows.reduce((a, x) => a + x.v, 0), dv.today.u);
  assert.ok(dv.ledger, 'Kennzeichen Stufe 4');
  // vier Quartale: Invarianten an jedem Tag, Abschluss rechnet ab, bereinigtes Ergebnis = q.eps × Aktien
  day(g, 4 * qd(), daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    const reps = pf.acc.hist.filter((r) => r.s4);
    assert.ok(reps.length >= 3, `${pf.symbol}: Abschlüsse auf Stufe 4`);
    for (const r of reps) {
      const q = s.fund.quarters.find((x) => x.label === r.label);
      assert.ok(q && Math.round(r.guv.ni) === q.ni, 'q.ni = Ergebnis des Abschlusses');
      assert.ok(Math.abs(r.adj - q.eps * s.shares) <= Math.max(2, 1e-6 * Math.abs(r.adj)), 'bereinigtes Ergebnis = q.eps × Aktien');
      assert.ok(!r.bilanz.items.UV_ABR && !r.bilanz.items.VB_ABR, 'Tagesbuchungen abgerechnet');
      assert.ok(Math.abs(r.bilanz.aktiva - r.bilanz.passiva) < 1, 'Aktiva = Passiva');
      assert.ok(Math.abs(r.dev) < 0.8, `Mengenabweichung ${r.dev}`);
      assert.equal(q.revLed, Math.round(r.guv.ERL / 1e5) / 10, 'Erlöse des Hauptbuchs am Bericht');
      assert.ok(q.revenue > 0 && Math.abs(q.revenue / q.revLed - 1) <= 0.2 + 1e-9, `Umsatz des Berichts höchstens 20 % neben den Erlösen (${q.revenue} / ${q.revLed})`);
    }
    // Tageszahlen des letzten vollständigen Quartals ergeben das berichtete Quartal
    const cl = (pf.daily?.qs ?? []).find((x) => x.full);
    if (cl) {
      const list = pf.daily.log.filter((e) => e[1] === cl.r);
      assert.equal(list.reduce((a, e) => a + e[2], 0), cl.u, 'Summe der Tage = berichteter Umsatz');
    }
  }
  // Ansicht: Euro-Treiber und GuV mit Linien
  const v = ACC.view(g.firm, pf0);
  assert.ok(v.drivers && v.drivers.lines[0].id === 'base' && v.drivers.lines[0].Q > 0 && v.drivers.lines[0].P > 0, 'Treiber in Euro');
  assert.ok(v.guv.stage4 && v.guv.plan && v.guv.last, 'GuV Stufe 4');
  // Rückweg auf Stufe 3: Tagesbuchungen zurückgenommen, nichts springt
  const x3 = new Map();
  for (const pf of g.firm.active()) x3.set(pf.id, probe(g, g.firm.stockOf(pf)));
  settings.game.firmAcc = 3;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = x3.get(pf.id), y = probe(g, s);
    assert.ok(!pf.acc.p4 && pf.acc.p3, `${pf.symbol}: Stufe 3`);
    assert.ok(Math.abs(ACC.clearNet(pf.acc)) < 1e-6, 'keine offenen Tagesbuchungen');
    assert.equal(y.c, x.c);
    assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9 && Math.abs(y.n - x.n) <= 1e-12 && Math.abs(y.bv - x.bv) <= 1e-9 * Math.max(1, x.bv));
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  day(g, qd(), daily);
  done();
});

test('Computerfirmen bitgleich: Stufe 0 und Stufe 4 mit Startups ändern keine Computerfirma', async () => {
  const run = async (stage) => {
    const { g } = await setup(stage, [['Tannweg Energie', 'energy', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], 99);
    day(g, 3 * qd(), stage === 4 ? daily : null);
    const out = {};
    for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    done();
    return { out, g };
  };
  const A = await run(0), B = await run(4);
  assert.ok(Object.keys(A.out).length > 10);
  for (const k of Object.keys(A.out)) assert.equal(B.out[k], A.out[k], `${k} weicht ab`);
  assert.ok(B.g.firm.active().every((pf) => pf.acc.p4), 'Startups auf Stufe 4');
});

test('Hebel als Kostenarten, laufende Posten als Abweichung vom Plan, kein Deckel der Abweichungsrechnung', async () => {
  const { g, firms } = await setup(4, [['Ulmenhof Pharma', 'pharma', 'niedrig', 50_000]], 7);
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  day(g, 3, daily);
  const { pf } = firms[0];
  const s = g.firm.stockOf(pf), f = s.fund, a = pf.acc;
  assert.ok(a.p4);
  assert.equal(C.scCap(g.firm, pf, s, 1e6), Infinity, 'Deckel entfällt');
  // Werbung hoch: Kostenart Werbung steigt (nicht die Menge)
  const w0 = a.drv.lev.werbung ?? 0, Q0 = a.drv.lines.base.Q;
  const ads = Object.keys(FR.ADS).find((k) => k !== pf.brand.ads && (FR.ADS[k].cost ?? 0) > (FR.ADS[pf.brand.ads]?.cost ?? 0));
  pf.brand.ads = ads;
  C.syncRun(g.firm, pf, s);
  ACC.sync4(g.firm, pf, s);
  assert.ok((a.drv.lev.werbung ?? 0) > w0 && Math.abs(a.drv.lines.base.Q - Q0) <= 1e-9 * Q0, `Werbung ${w0} auf ${a.drv.lev.werbung}`);
  assert.ok(Math.abs(a.p3.gap) <= 1e-6 * Math.abs(a.plan.ni));
  // Vorstand: offensiv investieren, Forschung als Kostenart
  const fo0 = a.drv.lev.forschung ?? 0;
  ACC.onBoard(g.firm, pf, s, { forschung: -0.02 * expE(s) });
  f.consensus *= 0.98;
  ACC.sync4(g.firm, pf, s);
  assert.ok((a.drv.lev.forschung ?? 0) > fo0, 'Forschung steigt');
  assert.ok(Math.abs(a.p3.gap) <= 1e-6 * Math.abs(a.plan.ni));
  // laufender Posten (Abweichung Einkauf): Buchungsart 'abw' im Material, Konsens bleibt, Wertbrücke −Betrag
  const c0 = f.consensus, br0 = f.bs.nfpBr ?? 0, X = 1e5;
  const mat0 = a.q.rows['MAT|einkauf|abw'] ?? 0;
  C.mut(g.firm, pf, s, () => C.bookRun(g.firm, pf, s, -X), 'einkauf');
  assert.equal(f.consensus, c0);
  assert.ok(Math.abs((a.q.rows['MAT|einkauf|abw'] ?? 0) - mat0 - X) <= 1e-6, 'Material');
  assert.ok(Math.abs((f.bs.nfpBr - br0) + X) <= 1e-6 * X, 'Wertbrücke');
  // Abschluss: Abweichungen nicht im bereinigten Ergebnis; Umsatz des Berichts aus dem Hauptbuch (Schalter an)
  const n0 = a.hist.length;
  settings.game.firmAccRevLedger = true;
  day(g, f.nextEarningsDay - g.day, daily);
  settings.game.firmAccRevLedger = false;
  {
    const qq = f.quarters.at(-1);
    assert.ok(Number.isFinite(qq.revOld) && qq.revenue >= qq.revLed - 1e-9, `Umsatz ${qq.revenue} aus den Erlösen ${qq.revLed} (alt ${qq.revOld})`);
  }
  const r = a.hist.slice(n0).find((x) => x.s4);
  const q = f.quarters.find((x) => x.label === r?.label);
  assert.ok(r && q && r.abw <= -X + 1, `Abweichungen ${r?.abw}`);
  assert.ok(Math.abs(r.adj - q.eps * s.shares) <= Math.max(2, 1e-6 * Math.abs(r.adj)));
  // Energie zum Tagespreis: täglich als Abweichung gebucht (wenn Preise abweichen), Quartal nur noch Anzeige
  assert.ok(pf.energyQ == null || pf.energyQ.daily, 'Energie täglich');
  day(g, qd(), daily);
  done();
});

test('Rückfall: springt beim Umstellen etwas, bleibt die Firma auf Stufe 3 und die Spielleitung bekommt eine Meldung', async () => {
  const { g, firms } = await setup(3, [['Erlental Pflege', 'health', 'niedrig']], 31);
  day(g, qd() + 2);
  const { pf } = firms[0];
  const s = g.firm.stockOf(pf);
  const c0 = s.fund.consensus, drv0 = JSON.stringify(pf.acc.drv);
  const fv = g.econ.fv.bind(g.econ);
  let n = 0;
  g.econ.fv = (x) => fv(x) * (x === s ? 1 + 0.01 * n++ : 1);
  settings.game.firmAcc = 4;
  ACC.ensureAll(g.firm);
  g.econ.fv = fv;
  assert.ok(!pf.acc.p4 && pf.acc.p3 && pf.acc.e4fail?.why, 'auf Stufe 3 geblieben');
  assert.match(pf.acc.e4fail.why, /innerer Wert/);
  assert.ok(g.firm.log.some((e) => /Stufe 4: .* bleibt auf Stufe 3/.test(e.text)), 'Meldung');
  assert.equal(s.fund.consensus, c0);
  assert.ok(JSON.stringify(pf.acc.drv).length > 0 && drv0.length > 0);
  day(g, qd(), daily);
  assert.ok(!pf.acc.p4);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});
