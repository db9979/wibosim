// Buchhaltung der Spielerfirmen, Hauptbuch (firmacc.js): Prüfungen der Buchungsfunktion, Σ = 0 und Aktiva = Passiva nach
// zufälligen (geseedeten) Buchungsfolgen, Kapitalfluss direkt = indirekt = Änderung der Kasse, Steuern mit
// Verlustvortrag im Abschluss, Anlagenspiegel, Treasury, Dividende, verdichtetes Journal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from './firmacc.js';
import * as R from './accrules.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// tol relativ zum Betrag, mindestens tol € absolut (Rundung bei Beträgen um 1e8 €)
const near = (a, b, tol = 1e-6, what = '') => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${what}: ${a} ≠ ${b}`);

function opened() {
  const acc = A.newAcc({ day: 0 });
  const { bal } = R.openingBalance({ eq: 50e6, cash: 30e6, debt: 10e6, bonds: 4e6, wc: { inv: 3e6, ar: 4e6, ap: 2e6 }, shares: 5e6, paidIn: 50e6 });
  A.openFrom(acc, bal, { life: 40, day: 0 });
  return acc;
}

test('Buchung: Prüfungen (Summe, Konten, Ursache, Klassen) ändern bei Fehlern nichts', () => {
  const acc = opened();
  const before = JSON.stringify(acc);
  assert.throws(() => A.post(acc, { why: 'sonst', cf: 'lfd', lines: [['KASSE', 10], ['SBA', -9]] }), /ausgeglichen/);
  assert.throws(() => A.post(acc, { why: 'sonst', cf: 'lfd', lines: [['KASSE', 10], ['XYZ', -10]] }), /Unbekanntes Konto/);
  assert.throws(() => A.post(acc, { why: 'gibtsnicht', cf: 'lfd', lines: [['KASSE', 10], ['SBE', -10]] }), /Ursache/);
  assert.throws(() => A.post(acc, { why: 'sonst', lines: [['KASSE', 10], ['SBE', -10]] }), /Kapitalflussklasse/);
  assert.throws(() => A.post(acc, { why: 'sonst', cf: 'lfd', lines: [['KASSE', 10], ['FK_BANK', -10]] }), /mischt/);
  assert.throws(() => A.post(acc, { why: 'sonst', lines: [['AV_SACH', 10], ['FK_BANK', -10]] }), /mischt/);
  assert.throws(() => A.post(acc, { why: 'sonst', cf: 'lfd', lines: [['KASSE', NaN], ['SBE', NaN]] }), /endlich/);
  assert.throws(() => A.post(acc, { why: 'abschluss', kind: 'abschluss', lines: [['KASSE', 1], ['EK_GRL', -1]] }), /GuV und Eigenkapital/);
  assert.throws(() => A.post(acc, { why: 'eroeffnung', kind: 'eroeffnung', lines: [['KASSE', 1], ['EK_GRL', -1]] }), /leeren/);
  assert.equal(JSON.stringify(acc), before);
  assert.deepEqual(A.check(acc), []);
});

/** eine zufällige, gültige Geschäftsvorfall-Folge */
function randomOps(acc, r, qn) {
  const amt = (s = 1e6) => Math.round(r() * s * 100) / 100 + 1;
  const n = 20 + Math.floor(r() * 30);
  for (let i = 0; i < n; i++) {
    const x = r();
    if (x < 0.2) A.cash(acc, 'ERL.base', amt(5e6), { why: 'markt', day: qn });
    else if (x < 0.35) A.cash(acc, ['MAT', 'PERS', 'ENER', 'LOG', 'SBA', 'MKT', 'FUE', 'STO', 'KAL'][Math.floor(r() * 9)], -amt(2e6), { why: 'sonst', day: qn });
    else if (x < 0.42) A.accrue(acc, 'UV_FORD', 'ERL.staat', amt(), { why: 'staat' });
    else if (x < 0.47) A.cash(acc, 'UV_FORD', Math.min(amt(), Math.max(0, acc.bal.UV_FORD ?? 0)), { why: 'vertrieb' });
    else if (x < 0.52) A.accrue(acc, 'UV_VOR', 'VB_LUL', amt(), { why: 'einkauf' });
    else if (x < 0.56) A.cash(acc, 'VB_LUL', -Math.min(amt(), Math.max(0, -(acc.bal.VB_LUL ?? 0))), { why: 'einkauf' });
    else if (x < 0.6) A.accrue(acc, 'MAT', 'UV_VOR', Math.min(amt(), Math.max(0, acc.bal.UV_VOR ?? 0)), { why: 'einkauf' });
    else if (x < 0.65) A.capex(acc, { what: 'Werk', cost: amt(3e6), life: 12 + Math.floor(r() * 60), fin: r() < 0.3 ? 'FK_INV' : 'KASSE', day: qn });
    else if (x < 0.68 && acc.anl.length > 1) A.dispose(acc, acc.anl[1 + Math.floor(r() * (acc.anl.length - 1))].id, amt(5e5));
    else if (x < 0.72) A.provision(acc, 'SBA', amt(5e5), { why: 'krisen' });
    else if (x < 0.74) A.release(acc, amt(5e5), { why: 'krisen' });
    else if (x < 0.77) A.post(acc, { why: 'kapital', kind: 'kapital', cf: 'fin', lines: [['KASSE', 1e6], ['EK_GEZ', -1e5], ['EK_KRL', -9e5]] });
    else if (x < 0.8) A.post(acc, { why: 'rueckkauf', kind: 'kapital', cf: 'fin', lines: [['EK_EIG', 5e5], ['KASSE', -5e5]] });
    else if (x < 0.83) A.cash(acc, 'FIN_A', -amt(2e5), { why: 'zinsen' });
    else if (x < 0.86) A.accrue(acc, 'FIN_A', 'VB_SONST', amt(2e5), { why: 'zinsen' });
    else if (x < 0.88) A.cash(acc, 'VB_SONST', -Math.min(amt(), Math.max(0, -(acc.bal.VB_SONST ?? 0))), { why: 'steuern' });
    else if (x < 0.91) A.sellAv(acc, (r() < 0.5 ? 1 : -1) * amt(5e5));
    else if (x < 0.94) A.capex(acc, { what: 'Zukauf (Geschäftswert)', konto: 'AV_IMM', cost: 2e6, life: 40, why: 'zukauf', day: qn });
    else A.cash(acc, 'SBE', amt(3e5), { why: 'foerderung' });
    A.treasury(acc, { minCash: 0, rcfMax: 20e6 });
  }
}

test('Zufällige Buchungsfolgen (geseedet): Σ = 0, Aktiva = Passiva, Kapitalfluss direkt = indirekt = ΔKasse, Invarianten', () => {
  for (const seed of [1, 7, 42, 99, 2026]) {
    const r = rng(seed);
    const acc = opened();
    for (let qn = 1; qn <= 8; qn++) {
      randomOps(acc, r, qn);
      const cf = A.cashFlow(acc);
      for (const c of R.CF) near(cf.direct[c], cf.indirect[c], 1e-3, `seed ${seed} q${qn} ${c}`);
      near(cf.sumDirect, cf.dKasse, 1e-3, 'Summe direkt'); near(cf.sumIndirect, cf.dKasse, 1e-3, 'Summe indirekt');
      A.depreciate(acc, { day: qn });
      assert.deepEqual(A.check(acc, { rcfMax: 20e6 }), [], `seed ${seed} q${qn} vor Abschluss`);
      const eq0 = A.equity(acc);
      const rep = A.closeQuarter(acc, { day: qn, label: `Q${qn}` });
      near(rep.kf.direct.lfd + rep.kf.direct.inv + rep.kf.direct.fin, rep.kf.dKasse, 1e-6, 'Bericht Kapitalfluss');
      near(rep.bilanz.aktiva, rep.bilanz.passiva, 1e-6, 'Bericht Bilanz');
      near(A.equity(acc), eq0 - (rep.guv.STEU ?? 0), 1e-9, 'Abschluss ändert das EK nur um die Steuer');
      assert.equal(A.result(acc), 0, 'GuV-Konten nach dem Abschluss leer');
      assert.deepEqual(A.check(acc, { rcfMax: 20e6 }), [], `seed ${seed} q${qn} nach Abschluss`);
      assert.ok(Math.abs(Object.values(acc.bal).reduce((a, x) => a + x, 0)) < 1e-6);
      const b = A.balance(acc);
      assert.ok(Math.abs(b.aktiva - b.passiva) < 1);
    }
    // verdichtetes Journal: begrenzte Länge
    assert.ok(acc.recent.length <= A.RECENT_MAX && acc.hist.length <= A.HIST_MAX && acc.anl.length <= A.ANL_MAX + 8);
    assert.ok(Object.keys(acc.q.rows).length < 200);
  }
});

test('Abschluss: Steuern mit Verlustvortrag, Ergebnisverwendung in die Gewinnrücklagen', () => {
  const acc = opened();
  const grl0 = -(acc.bal.EK_GRL ?? 0);
  // Quartal 1: Verlust 4 Mio. → keine Steuer, Verlustvortrag 4 Mio.
  A.cash(acc, 'ERL.base', 6e6, { why: 'markt' }); A.cash(acc, 'PERS', -10e6, { why: 'personal' });
  let rep = A.closeQuarter(acc, { day: 1 });
  assert.equal(rep.guv.STEU ?? 0, 0); assert.equal(rep.lossCf, 4e6); near(rep.guv.ni, -4e6);
  near(-(acc.bal.EK_GRL ?? 0), grl0 - 4e6);
  // Quartal 2: Gewinn 10 Mio. → Steuer auf 6 Mio. = 1,5 Mio.
  A.cash(acc, 'ERL.base', 10e6, { why: 'markt' });
  rep = A.closeQuarter(acc, { day: 2 });
  near(rep.guv.STEU, 1.5e6); assert.equal(rep.lossCf, 0); near(rep.guv.ni, 8.5e6);
  near(-(acc.bal.VB_SONST ?? 0), 1.5e6, 1e-9, 'Steuerschuld');
  near(-(acc.bal.EK_GRL ?? 0), grl0 - 4e6 + 8.5e6);
  // Ziel-Ergebnis treffen: ebtFor + Abschluss ergeben genau das gewünschte Nettoergebnis
  const target = 3.3e6, ebt = R.ebtFor(target, acc.tax.lossCf);
  A.cash(acc, 'ERL.base', ebt, { why: 'markt' });
  rep = A.closeQuarter(acc, { day: 3 });
  near(rep.guv.ni, target, 1e-12);
  assert.ok(acc.hist.length === 3 && acc.hist[0].day === 1);
});

test('Dividende, Treasury, Anlagenspiegel und Abgang', () => {
  const acc = opened();
  const eq0 = A.equity(acc);
  A.declareDividend(acc, 2e6);
  near(A.equity(acc), eq0 - 2e6); near(-(acc.bal.VB_DIV ?? 0), 2e6);
  A.payDividend(acc);
  assert.equal(acc.bal.VB_DIV ?? 0, 0);
  // Kasse leer räumen → Kreditlinie, darüber Bankkredit
  const k = acc.bal.KASSE;
  A.cash(acc, 'SBA', -(k + 5e6), { why: 'krisen' });
  A.treasury(acc, { minCash: 1e6, rcfMax: 4e6 });
  near(acc.bal.KASSE, 1e6); near(-acc.bal.FK_RCF, 4e6); near(-acc.bal.FK_BANK, 6e6 + 2e6);
  A.cash(acc, 'ERL.base', 3e6, { why: 'markt' });
  A.treasury(acc, { minCash: 1e6, rcfMax: 4e6 });
  near(-acc.bal.FK_RCF, 1e6, 1e-9, 'Linie teilweise zurück');
  // Anlagen: Investition, Abschreibung, Abgang mit Ergebnis
  const a = A.capex(acc, { what: 'Lager', cost: 1.2e6, life: 12, day: 1 });
  const before = acc.bal.AV_SACH;
  const plan = A.afaPlan(acc);
  const afa = A.depreciate(acc, { day: 1 });
  near(afa, plan); near(before - acc.bal.AV_SACH, afa);
  near(a.book, 1.1e6);
  const d = A.dispose(acc, a.id, 1.5e6);
  near(d.loss, -0.4e6, 1e-9, 'Abgangsgewinn als negative Abschreibung');
  assert.deepEqual(A.check(acc, { rcfMax: 4e6 }), []);
  assert.ok(A.check(acc, { rcfMax: 0.5e6 }).some((x) => /Kreditlinie/.test(x)));
  assert.ok(A.check(acc, { eqRef: A.equity(acc) + 1000 }).some((x) => /Eigenkapital/.test(x)));
});
