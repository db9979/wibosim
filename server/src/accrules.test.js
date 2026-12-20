// Buchhaltung der Spielerfirmen, Regeln (accrules.js): Kontenrahmen, Steuern mit Verlustvortrag, Plan-GuV, Kalibrierung
// aller Branchen × Verschuldungsprofile × Kapital, Eröffnungsbilanz, Beispiel Industrie (docs/FIRMA-BUCHHALTUNG.md 6).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './accrules.js';
import { BRIDGE } from './firminfo.js';
import { TAX as CREDIT_TAX, initBalance } from './credit.js';
import { DEBT } from './firmmodel.js';
import { baseMargin } from './margins.js';
import { SECTORS } from './world.js';

const near = (a, b, rel = 1e-9, what = '') => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${what}: ${a} ≠ ${b}`);

test('Kontenrahmen: Gruppen, Klassen, Ursachen der Gewinnbrücke, Steuersatz wie credit.js', () => {
  assert.equal(R.TAX, CREDIT_TAX);
  for (const [k, a] of Object.entries(R.ACCOUNTS)) {
    assert.ok(['aktiva', 'passiva', 'ertrag', 'aufwand'].includes(a.grp), k);
    if (k !== 'KASSE') assert.ok(R.CF.includes(a.cf), `${k}: Klasse`);
    assert.ok(a.label && !/\p{Extended_Pictographic}/u.test(a.label));
  }
  assert.ok(R.isAccount('ERL.base') && R.isAccount('ERL.ausland.nordland') && !R.isAccount('ERL.') && !R.isAccount('FOO'));
  assert.ok(R.isPL('ERL.staat') && R.isPL('AFA') && !R.isPL('KASSE') && R.isEK('EK_GRL') && !R.isEK('FK_BANK'));
  for (const [k] of BRIDGE) assert.ok(R.WHY.has(k), `Ursache ${k} fehlt in WHY`);
  for (const k of Object.values(R.COST_ACCOUNT)) assert.equal(R.account(k).grp, 'aufwand', k);
  for (const k of Object.values(R.INCOME_ACCOUNT)) assert.equal(R.account(k).grp, 'ertrag', k);
  assert.equal(R.val('KASSE', 5), 5); assert.equal(R.val('EK_GRL', -5), 5); assert.equal(R.val('ERL.base', -7), 7); assert.equal(R.val('MAT', 3), 3);
  for (const sec of Object.keys(SECTORS)) assert.ok(R.BRANCH[sec], `Branchenwert ${sec}`);
});

test('Steuern mit Verlustvortrag: taxOf und Umkehrung ebtFor', () => {
  assert.deepEqual(R.taxOf(100, 0), { tax: 25, lossCf: 0 });
  assert.deepEqual(R.taxOf(-40, 10), { tax: 0, lossCf: 50 });
  assert.deepEqual(R.taxOf(30, 50), { tax: 0, lossCf: 20 });
  const t = R.taxOf(80, 50); near(t.tax, 7.5); assert.equal(t.lossCf, 0);
  for (const cf of [0, 5, 50, 1e6]) for (const ni of [-1e5, -3, 0, 2, 40, 49.9, 50, 51, 1e7]) {
    const ebt = R.ebtFor(ni, cf);
    const x = R.taxOf(ebt, cf);
    near(ebt - x.tax, ni, 1e-12, `ni ${ni} cf ${cf}`);
  }
  // Verlustvortrag über mehrere Quartale
  let cf = 0, paid = 0;
  for (const ebt of [-100, 30, 50, 40, -10, 60]) { const x = R.taxOf(ebt, cf); cf = x.lossCf; paid += x.tax; }
  near(paid, 0.25 * (30 + 50 + 40 + 60 - 110));
  near(cf, 0);
});

test('Plan-GuV ist reine Funktion der Treiber, Nachfrage d skaliert das Stammgeschäft', () => {
  const drv = { d: 1, lines: { base: { Q: 1000, P: 100, kmat: 40, ken: 5, klog: 3 }, p1: { Q: 50, P: 200, kmat: 80, ken: 0, klog: 0 } }, staff: { N: 1, wage: 60_000, regionK: 1 }, fix: { KAL: 5000, MKT: 1000 }, afa: 2000, zins: 500 };
  const a = R.planGuv(drv), b = R.planGuv(JSON.parse(JSON.stringify(drv)));
  assert.deepEqual(a, b);
  near(a.U, 110_000); near(a.PERS, 15_000); near(a.ebt, 110_000 - 40_000 - 4000 - 5000 - 3000 - 15_000 - 6000 - 2000 - 500);
  near(a.ni, a.ebt * 0.75);
  const c = R.planGuv({ ...drv, d: 1.1 });
  near(c.U - a.U, 0.1 * 100_000);
  assert.equal(R.planGuv({ ...drv, d: 0 }).tax, 0, 'Verlust ohne Steuer');
});

/** Bilanz wie bei einer Spielerfirma: Startbilanz aus credit.initBalance, Gründung oder eingeschwungen */
function firmCase(sector, debt, capital, phase) {
  const shares = Math.round((capital * 2000) / 10);
  const s = { symbol: `T${sector.slice(0, 3).toUpperCase()}`, sector, shares, vol: 0.35, kind: 'stock' };
  const real = capital * 2000;
  const roe = 0.12;
  const E = (real * roe) / 4 * (phase === 'start' ? 0.6 : 1);
  const f = { consensus: E / shares, quarters: [{ eps: E / shares }] };
  initBalance(s, f);
  const b = f.bs;
  if (!b.bank) {
    if (phase === 'start') { b.eq = real; b.cash = real * 0.6; b.debt = 0; b.nd = -b.cash; }
    else {
      b.eq = real * 1.3;
      const ebitda = (E * 4) * 1.8;
      b.nd = DEBT[debt].levT * ebitda;
      b.cash = Math.max(b.cashK * ebitda, -b.nd + 0.05 * ebitda, 0);
      b.debt = Math.max(0, b.nd + b.cash);
    }
  } else { b.eq = real; b.assets = real / b.eqT; }
  return { s, b, E, shares };
}

test('Kalibrierung aller Branchen × Verschuldung × Kapital: Plan-NI = E, Quoten im Band, KAL ≥ 8 %, Personal, Nutzungsdauer', () => {
  let n = 0;
  for (const sector of Object.keys(R.BRANCH)) for (const debt of Object.keys(DEBT)) for (const capital of [25_000, 250_000, 5_000_000]) for (const phase of ['start', 'lauf']) {
    const { s, b, E, shares } = firmCase(sector, debt, capital, phase);
    const m = baseMargin(s);
    const op = R.openingPlan({ E, m, sector, shares, paidIn: b.eq, bonds: 0, bs: b });
    const { cal, life, afa } = op;
    const w = `${sector}/${debt}/${capital}/${phase}`;
    // Probe: Plan-GuV trifft E
    near(cal.plan.ni, E, 1e-9, `${w} Plan-NI`);
    near(R.planGuv(cal.drv).ni, E, 1e-9, `${w} Plan-NI neu gerechnet`);
    // Quoten im Band
    const sh = cal.share;
    assert.ok(sh.KAL >= R.KAL_MIN - 1e-9 && sh.KAL <= 0.75, `${w}: KAL-Anteil ${sh.KAL}`);
    for (const k of ['MAT', 'ENER', 'LOG', 'PERS']) assert.ok(sh[k] >= 0 && sh[k] <= 0.7, `${w}: ${k}-Anteil ${sh[k]}`);
    assert.ok(cal.C >= R.C_MIN * cal.U - 1e-6 && cal.C < cal.U, `${w}: Kosten ${cal.C} bei Umsatz ${cal.U}`);
    assert.ok(cal.mEff > 0 && cal.mEff <= 0.6, `${w}: Marge ${cal.mEff}`);
    // Mitarbeitende plausibel: mindestens einer, Umsatz je Kopf und Jahr 40 Tsd. bis 6 Mio. €
    assert.ok(cal.N >= 1, `${w}: ${cal.N} Mitarbeitende`);
    const perHead = (cal.U * 4) / cal.N;
    assert.ok(perHead >= 40_000 && perHead <= 6e6, `${w}: Umsatz je Kopf ${Math.round(perHead)}`);
    // Nutzungsdauer und Eröffnungsbilanz
    assert.ok(life >= R.LIFE_MIN && life <= R.LIFE_MAX, `${w}: Nutzungsdauer ${life}`);
    if (!b.bank) near((op.bal.AV_SACH ?? 0) / afa, life, 1e-9, `${w}: AV/AfA`);
    const tot = Object.values(op.bal).reduce((a, x) => a + x, 0);
    assert.ok(Math.abs(tot) < 1e-6 * Math.max(1, b.eq), `${w}: Eröffnung Summe ${tot}`);
    near(-(op.bal.EK_GEZ ?? 0) - (op.bal.EK_KRL ?? 0) - (op.bal.EK_GRL ?? 0), b.eq, 1e-9, `${w}: EK`);
    if (!b.bank) { near(op.bal.KASSE ?? 0, b.cash, 1e-9, `${w}: Kasse`); near(-(op.bal.FK_BANK ?? 0) - (op.bal.FK_ANL ?? 0), b.debt, 1e-9, `${w}: Schulden`); }
    assert.ok((op.bal.AV_SACH ?? 0) > 0, `${w}: Sachanlagen`);
    n++;
  }
  assert.equal(n, Object.keys(R.BRANCH).length * 4 * 3 * 2);
});

test('Beispiel Industrie nachgerechnet (E 1 Mio. €, Marge 8 %, Zinsen 0,1 Mio., AfA 0,4 Mio.)', () => {
  const sp = R.sectorParams('industry', { region: 'talheim' });
  assert.equal(sp.persK, 0.26); assert.equal(sp.wage, 68_000); assert.equal(sp.matK, 0.55); assert.equal(sp.need, 0.1); assert.equal(sp.logK, 0.06);
  const cal = R.calibrate({ E: 1e6, m: 0.08, zins: 1e5, afa: 4e5, ...sp, energyK: 1, regionK: 1 });
  // 1. Umsatz 12,5 Mio.; 2. EBT 1,333 Mio., EBIT 1,433 Mio.; 4. Kosten vor AfA 10,667 Mio.
  near(cal.U, 12.5e6);
  const C = 12.5e6 - (1e6 / 0.75 + 1e5) - 4e5;
  near(cal.C, C);
  // 5. Anteile 0,55 + 0,10 + 0,06 + 0,26 = 0,97 > 0,92 → je × 0,92/0,97, KAL genau 8 %
  const f = 0.92 / 0.97;
  near(cal.share.MAT, 0.55 * f); near(cal.share.PERS, 0.26 * f); near(cal.share.KAL, 0.08, 1e-9);
  // 6. Mitarbeitende = Personal × 4 / Lohn
  near(cal.N, (C * 0.26 * f * 4) / 68_000);
  assert.ok(Math.abs(cal.N - 154.6) < 0.5, `rund 155 Mitarbeitende (${cal.N})`);
  // 7. Menge des Stammgeschäfts aus dem Stückpreis (Maschine 42.000 €)
  near(cal.drv.lines.base.Q, 12.5e6 / 42000);
  // 9. Probe
  near(cal.plan.ni, 1e6, 1e-12);
  near(cal.plan.MAT, C * 0.55 * f); near(cal.plan.ebitda, 12.5e6 - C);
});

test('Eröffnungsbilanz: Anleihen umgegliedert, Kasse und Nettofinanzposition unverändert, Sachanlagen als Saldo', () => {
  const { bal, info } = R.openingBalance({ eq: 100, cash: 30, debt: 50, bonds: 20, wc: { inv: 10, ar: 15, ap: 5 }, shares: 40, paidIn: 70 });
  assert.equal(bal.KASSE, 30); assert.equal(bal.FK_ANL, -20); assert.equal(bal.FK_BANK, -30);
  assert.equal(bal.EK_GEZ, -40); assert.equal(bal.EK_KRL, -30); assert.equal(bal.EK_GRL, -30);
  assert.equal(bal.AV_SACH, 100 + 50 - 30 - 10 - 15 + 5);
  assert.equal(info.avGap, 0);
  assert.equal(Object.values(bal).reduce((a, x) => a + x, 0), 0);
  // zu wenig Bilanzsumme für Umlaufvermögen: Mindestbestand an Anlagen über Verbindlichkeiten
  const x = R.openingBalance({ eq: 10, cash: 9, debt: 0, wc: { inv: 5, ar: 5, ap: 0 }, shares: 1 });
  assert.ok(x.info.avGap > 0 && x.bal.AV_SACH > 0);
  assert.ok(Math.abs(Object.values(x.bal).reduce((a, v) => a + v, 0)) < 1e-12);
  // Bank: vereinfachte Bankbilanz
  const b = R.openingBalance({ bank: true, eq: 10, assets: 200, shares: 1 });
  assert.equal(b.bal.BK_EINL, -190);
  assert.ok(Math.abs(Object.values(b.bal).reduce((a, v) => a + v, 0)) < 1e-9);
});
