// Buchhaltung der Spielerfirmen, Stufe 3 (firmacc.js, docs/FIRMA-BUCHHALTUNG.md „Umsetzung E3“): GuV echt, Konsens aus
// der Plan-GuV. Umschalten ohne Sprung (Wert, Konsens, Buchwert je Aktie, Note) mit Rückfall und Meldung, Plan-Ergebnis =
// erwarteter Quartalsgewinn nach jedem Abgleich (Konsens-Absorber), Überleitung der Note schmilzt ohne Sprung der
// Notengrößen ab, bereinigtes Ergebnis q.eps und berichtetes q.ni, Investitionen der Steuerung nur über die Abschreibung,
// Einmalaufwand über die Wertbrücke, Computerfirmen bitgleich, Rückweg auf Stufe 2.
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
const { effNd, effDebt, effCash } = await import('./fundamentals.js');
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
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc3-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}y`, password: 'geheim123' })).player;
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
/** Invarianten an jedem Tag (Hauptbuch, Spiegel, Plan-GuV = Konsens nach dem Abgleich, Kasse ≥ 0) */
const daily = (g) => {
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.deepEqual(ACC.checkFirm(pf, s), [], `Tag ${g.day} ${pf.symbol}`);
    assert.equal(pf.acc?.err ?? 0, 0, `Tag ${g.day} ${pf.symbol}: Fehler in Haken`);
    if (s.fund.bs.accV) assert.ok(s.fund.bs.cash >= -1e-6, `Tag ${g.day} ${pf.symbol}: Kasse ${s.fund.bs.cash}`);
    if (pf.acc?.p3) {
      const ni = R.planGuv(pf.acc.drv).ni;
      assert.ok(Math.abs(ni - expE(s)) <= 1e-6 * Math.max(1, Math.abs(ni)), `Tag ${g.day} ${pf.symbol}: Plan ${ni} ≠ Konsens ${expE(s)}`);
    }
  }
};
const probe = (g, s) => ({ v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: scoreNotch(s), rating: s.fund.cr.n });

test('Umschalten von Stufe 2 auf 3 ohne Sprung, Plan-GuV = Konsens, Überleitung schmilzt ohne Sprung der Notengrößen ab, q.ni berichtet', async () => {
  const { g, firms } = await setup(1, [['Kiesel Werke', 'industry', 'niedrig'], ['Moorfeld Bau', 'consumer', 'mittel', 40_000], ['Sandbach Logistik', 'logistics', 'hoch', 30_000]]);
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1);
  await list(g, firms[0], inv);
  // Stufe 2 mit Überleitung (umgestellt im laufenden Spiel), ein Quartal laufen lassen
  settings.game.firmAcc = 2;
  ACC.ensureAll(g.firm);
  day(g, qd());
  const before = new Map();
  for (const pf of g.firm.active()) before.set(pf.id, probe(g, g.firm.stockOf(pf)));
  const notes0 = g.firm.log.length;
  settings.game.firmAcc = 3;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = before.get(pf.id), y = probe(g, s);
    assert.ok(pf.acc.p3, `${pf.symbol} auf Stufe 3 (${pf.acc.e3fail?.why ?? ''})`);
    assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9, `${pf.symbol}: Wert ${x.v} auf ${y.v}`);
    assert.equal(y.c, x.c, 'Konsens');
    assert.ok(Math.abs(y.bv - x.bv) <= 1e-9 * Math.max(1, x.bv), 'Buchwert je Aktie');
    assert.ok(Math.abs(y.n - x.n) <= 1e-12, 'Note');
    assert.ok(Math.abs(pf.acc.plan.ni - expE(s)) <= 1, 'Plan-Ergebnis = erwarteter Quartalsgewinn');
    assert.ok(pf.acc.plan.afa > 0 && Math.abs(pf.acc.drv.afa - ACC.afaPlan(pf.acc)) < 1e-6, 'Abschreibungen aus dem Anlagenspiegel');
    assert.ok(s.fund.bs.br, `${pf.symbol}: Überleitung aus der Umstellung`);
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  assert.ok(g.firm.log.slice(0, g.firm.log.length - notes0).some((e) => /Stufe 3: .* umgestellt/.test(e.text)), 'Meldung an die Spielleitung');
  // Abschmelzen direkt: ein Schritt hält Nettoschulden, Schulden und Kasse der Note fest und senkt die Überleitung um ein Viertel
  {
    const pf = firms[1].pf, s = g.firm.stockOf(pf), b = s.fund.bs;
    const snap = { acc: JSON.stringify(pf.acc), bs: JSON.stringify(b) };
    const e0 = { nd: effNd(b), debt: effDebt(b), cash: effCash(b) }, br0 = { ...b.br };
    ACC.phaseBr(g.firm, pf, s, g.day);
    ACC.mirror(pf, s);
    const tol = (x) => Math.max(1e-3, 1e-9 * Math.abs(x));
    assert.ok(Math.abs(effNd(b) - e0.nd) <= tol(e0.nd) && Math.abs(effDebt(b) - e0.debt) <= tol(e0.debt) && Math.abs(effCash(b) - e0.cash) <= tol(e0.cash), 'Notengrößen unverändert');
    assert.ok(Math.abs(b.br.debt - 0.75 * br0.debt) <= 1 && Math.abs(b.br.cash - 0.75 * br0.cash) <= Math.max(1, 0.3 * Math.abs(br0.cash)), `Überleitung ${JSON.stringify(br0)} auf ${JSON.stringify(b.br)}`);
    assert.deepEqual(ACC.check(pf.acc), []);
    // zurück auf den Stand vor dem Probeschritt (der Lauf soll das Abschmelzen selbst machen)
    Object.assign(pf.acc, JSON.parse(snap.acc));
    for (const k of Object.keys(b)) delete b[k];
    Object.assign(b, JSON.parse(snap.bs));
  }
  // sechs Quartale: Invarianten, Plan-GuV = Konsens an jedem Tag, Überleitung nach BR_Q Abschlüssen weg
  day(g, 6 * qd(), daily);
  const chk = CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen');
  chk.run(g, null, 'Test');
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.ok(!s.fund.bs.br, `${pf.symbol}: Überleitung abgeschmolzen (${JSON.stringify(s.fund.bs.br)})`);
    assert.ok(pf.acc.p3.brDone != null && !pf.acc.p3.brDrop, `${pf.symbol}: vollständig ohne Rest`);
    // berichtetes Ergebnis aus dem Journal, bereinigtes = Quartalsgewinn
    const qs = s.fund.quarters.filter((q) => Number.isFinite(q.ni));
    assert.ok(qs.length >= 4, `${pf.symbol}: q.ni an den Quartalen`);
    for (const r of pf.acc.hist.slice(-4)) {
      const q = s.fund.quarters.find((x) => x.label === r.label);
      assert.ok(q && Math.round(r.guv.ni) === q.ni, 'q.ni = Ergebnis des Abschlusses');
      assert.ok(Math.abs(r.adj - q.eps * s.shares) <= Math.max(2, 1e-6 * Math.abs(r.adj)), 'bereinigtes Ergebnis = q.eps × Aktien');
      assert.ok(Math.abs(r.bilanz.aktiva - r.bilanz.passiva) < 1, 'Aktiva = Passiva');
      // ohne Einmaleffekte und Verlustvortrag weicht das berichtete Ergebnis nur durch die Steuer auf Einmaleffekte ab
      if (!r.once && !(r.lossCf > 0) && r.adj > 0) assert.ok(Math.abs(r.guv.ni - r.adj) <= Math.max(2, 1e-6 * r.adj), `berichtet ${r.guv.ni} ≈ bereinigt ${r.adj}`);
    }
    assert.ok(Math.abs(s.fund.cr.n - before.get(pf.id).rating) <= 3, `${pf.symbol}: Note ${before.get(pf.id).rating} auf ${s.fund.cr.n}`);
  }
  // Ansicht: Karte „Gewinn- und Verlustrechnung“ mit Plan, letztem Quartal und Vorquartal
  const v = ACC.view(g.firm, firms[0].pf);
  assert.ok(v.guv?.stage3 && v.guv.plan && v.guv.last && v.guv.prev);
  assert.ok(Math.abs(v.guv.plan.ni - Math.round(expE(g.firm.stockOf(firms[0].pf)))) <= 2);
  const gl = v.guv.last.g;
  assert.ok(Math.abs(gl.ERL - gl.MAT - gl.PERS - gl.ENER - gl.LOG - gl.FUE - gl.MKT - gl.STO - gl.SBA - gl.KAL + gl.SBE - gl.ebitda) <= 12, 'EBITDA aus den Posten');
  assert.ok(Math.abs(gl.ebitda - gl.AFA + gl.FIN_E - gl.FIN_A - gl.STEU - gl.ni) <= 6, 'Ergebnis aus den Posten');
  // Rückweg auf Stufe 2: nichts springt, Plan-GuV nur noch Anzeige
  const x2 = new Map();
  for (const pf of g.firm.active()) x2.set(pf.id, probe(g, g.firm.stockOf(pf)));
  settings.game.firmAcc = 2;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = x2.get(pf.id), y = probe(g, s);
    assert.ok(!pf.acc.p3 && s.fund.bs.accV, `${pf.symbol}: Stufe 2`);
    assert.equal(y.c, x.c);
    assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9 && Math.abs(y.n - x.n) <= 1e-12);
  }
  day(g, qd(), daily);
  done();
});

test('Computerfirmen bitgleich: Stufe 0 und Stufe 3 mit Startups ändern keine Computerfirma', async () => {
  const run = async (stage) => {
    const { g } = await setup(stage, [['Tannweg Energie', 'energy', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], 99);
    day(g, 3 * qd(), stage === 3 ? daily : null);
    const out = {};
    for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    done();
    return { out, g };
  };
  const A = await run(0), B = await run(3);
  assert.ok(Object.keys(A.out).length > 10);
  for (const k of Object.keys(A.out)) assert.equal(B.out[k], A.out[k], `${k} weicht ab`);
  // Stufe 3 hat die Startups wirklich umgestellt (Gründung: ohne Überleitung)
  assert.ok(B.g.firm.active().every((pf) => B.g.firm.stockOf(pf).fund.bs.accV && pf.acc.p3));
});

test('Investitionen der Steuerung wirken nur über die Abschreibung, Einmalaufwand über die Wertbrücke, Abgang hebt den Plan wieder', async () => {
  const { g, firms } = await setup(3, [['Ulmenhof Pharma', 'pharma', 'niedrig', 50_000]], 7);
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  day(g, 3, daily);
  const { pf } = firms[0];
  const s = g.firm.stockOf(pf), f = s.fund, a = pf.acc;
  assert.ok(a.p3);
  // Standort eröffnen: Konsens sinkt genau um die Abschreibung (nach Steuer) plus die Margenwirkung des Standorts (level)
  const region = Object.keys((await import('./firmrules.js')).REGIONS).find((r) => !pf.sites.some((x) => x.region === r));
  const v0 = g.econ.fv(s), af0 = ACC.afaPlan(a), br0 = f.bs.nfpBr ?? 0;
  const old = (await import('./firmrules.js')).siteMargin(pf.sites).margin;
  C.syncRun(g.firm, pf, s);
  const c0b = f.consensus, run0 = pf.run?.sites ?? 0;
  C.openSite(g.firm, pf, s, region);
  const neu = (await import('./firmrules.js')).siteMargin(pf.sites).margin;
  const site = a.anl.find((x) => /^Standort /.test(x.what));
  assert.ok(site && site.life === 80);
  const dAfa = ACC.afaPlan(a) - af0;
  assert.ok(Math.abs(dAfa - site.cost / 80) <= 1e-6 * site.cost, 'Abschreibung des Standorts im Plan');
  const run1 = pf.run?.sites ?? 0;
  const want = (c0b + ((-dAfa * (1 - R.TAX)) / s.shares) * (1 + (f.gbias ?? 0))) * (neu / old) * ((1 - run1) / (1 - run0));
  assert.ok(Math.abs(f.consensus - want) <= 1e-9 * want, `Konsens ${f.consensus} statt ${want} (kein Faktor 1 + Betrag/Wert)`);
  assert.equal(f.bs.nfpBr ?? 0, br0, 'Investition ändert die Wertbrücke nicht');
  assert.ok(g.econ.fv(s) < v0, 'Wert sinkt über die Abschreibung');
  assert.equal(a.p3.ev[0].afa, Math.round(dAfa));
  // Einmalaufwand: Konsens bleibt, Wertbrücke und Wert sinken um den Betrag (je Aktie)
  const c1 = f.consensus, v1 = g.econ.fv(s), X = 2e6;
  C.mut(g.firm, pf, s, () => C.book(g.firm, pf, s, -X), 'krisen');
  assert.equal(f.consensus, c1, 'Einmalaufwand ändert den Konsens nicht');
  assert.ok(Math.abs((f.bs.nfpBr - br0) + X) <= 1e-6 * X, `Wertbrücke ${f.bs.nfpBr - br0}`);
  // Wert −Betrag je Aktie über die Wertbrücke; der Buchwert-Anker (Eigenkapital sinkt um den Aufwand) wirkt wie bisher mit
  const dv = g.econ.fv(s) - v1;
  assert.ok(Math.abs(dv + X / s.shares) <= 0.25 * (X / s.shares), `Wert ${dv} ≈ −${X / s.shares} je Aktie`);
  // Ertrag (z. B. Förderung): umgekehrt
  C.mut(g.firm, pf, s, () => C.book(g.firm, pf, s, X / 2), 'foerderung');
  assert.equal(f.consensus, c1);
  assert.ok(Math.abs((f.bs.nfpBr - br0) + X / 2) <= 1e-6 * X);
  // am nächsten Tag hat der Absorber nichts Fremdes gesehen: Plan = Konsens
  day(g, 1, daily);
  // Standort schließen: Abschreibung fällt aus dem Plan, Konsens steigt um sie (nach Steuer), Abgang nur im Bericht
  const c2 = f.consensus, af2 = ACC.afaPlan(a);
  const rate = a.anl.find((x) => x.id === site.id).rate;
  const ok = ACC.disposeAsset(g.firm, pf, s, site.what);
  assert.ok(ok);
  assert.ok(Math.abs(af2 - ACC.afaPlan(a) - rate) <= 1e-6 * rate);
  assert.ok(Math.abs(f.consensus - (c2 + ((rate * (1 - R.TAX)) / s.shares) * (1 + (f.gbias ?? 0)))) <= 1e-9 * c2);
  day(g, 1, daily);
  // Quartal abschließen: Einmaleffekte im berichteten Ergebnis, nicht im bereinigten
  const n0 = a.hist.length;
  day(g, f.nextEarningsDay - g.day, daily);
  const r = a.hist.slice(Math.max(0, n0 - 1)).find((x) => x.once < -X / 2 - 1), q = f.quarters.find((x) => x.label === r?.label);
  assert.ok(r && q, 'Quartal mit den Einmaleffekten');
  assert.ok(r.once < -X / 2 - 1, `Einmaleffekte ${r.once}`);
  assert.ok(Math.abs(r.adj - q.eps * s.shares) <= Math.max(2, 1e-6 * r.adj));
  assert.ok(q.ni < r.adj, `berichtet ${q.ni} unter bereinigt ${r.adj}`);
  done();
});

test('Rückfall: springt beim Umstellen etwas, bleibt die Firma auf Stufe 2 und die Spielleitung bekommt eine Meldung', async () => {
  const { g, firms } = await setup(2, [['Erlental Pflege', 'health', 'niedrig']], 31);
  day(g, qd() + 2);
  const { pf } = firms[0];
  const s = g.firm.stockOf(pf);
  const c0 = s.fund.consensus;
  const fv = g.econ.fv.bind(g.econ);
  let n = 0;
  g.econ.fv = (x) => fv(x) * (x === s ? 1 + 0.01 * n++ : 1);   // Wert „springt“ zwischen den Messpunkten
  settings.game.firmAcc = 3;
  ACC.ensureAll(g.firm);
  g.econ.fv = fv;
  assert.ok(!pf.acc.p3 && pf.acc.e3fail?.why, 'auf Stufe 2 geblieben');
  assert.match(pf.acc.e3fail.why, /innerer Wert/);
  assert.ok(g.firm.log.some((e) => /Stufe 3: .* bleibt auf Stufe 2/.test(e.text)), 'Meldung');
  assert.equal(s.fund.consensus, c0);
  // läuft auf Stufe 2 weiter (Invarianten), kein zweiter Versuch
  day(g, qd(), daily);
  assert.ok(!pf.acc.p3);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});

test('Konsens-Absorber: fremde Änderungen in die Nachfrage, Entscheidungen in die übrigen Betriebskosten; Treiber-Abgleich hält den Konsens', async () => {
  const { g, firms } = await setup(3, [['Kiesel Werke', 'industry', 'mittel', 40_000]], 5);
  day(g, qd() + 2, daily);
  const { pf } = firms[0];
  const s = g.firm.stockOf(pf), a = pf.acc;
  // fremde Änderung (+3 %): Nachfrage steigt, übrige Betriebskosten bleiben
  const d0 = a.drv.d, kal0 = a.drv.fix.KAL;
  s.fund.consensus *= 1.03;
  ACC.sync3(g.firm, pf, s);
  assert.ok(a.drv.d > d0 && Math.abs(a.drv.fix.KAL - kal0) < 1e-6, 'Nachfrage');
  assert.ok(Math.abs(a.p3.gap) <= 1e-6 * Math.abs(a.plan.ni));
  // Entscheidung über das Gewinnniveau (−2 %): übrige Betriebskosten steigen, Nachfrage bleibt
  const d1 = a.drv.d, kal1 = a.drv.fix.KAL;
  C.mut(g.firm, pf, s, () => C.level(s, -0.02), 'marke');
  ACC.sync3(g.firm, pf, s);
  assert.ok(Math.abs(a.drv.d - d1) <= 1e-9 && a.drv.fix.KAL > kal1, 'übrige Betriebskosten');
  // Kredit des Autopiloten (Verschuldungsziel): Zinsen und Abschreibungen im Plan, Konsens unverändert (Kapazität)
  const c0 = s.fund.consensus, Q0 = a.drv.lines.base.Q;
  ACC.onLever(g.firm, pf, s, 4);
  ACC.sync3(g.firm, pf, s);
  assert.equal(s.fund.consensus, c0, 'Konsens bleibt');
  assert.ok(a.drv.lines.base.Q > Q0 && a.drv.zins > 0, 'Kapazität deckt Abschreibung und Zinsen der Erweiterung');
  assert.ok(Math.abs(a.p3.gap) <= 1e-6 * Math.abs(a.plan.ni));
  day(g, 2 * qd(), daily);
  done();
});
