// Buchhaltung der Spielerfirmen, Kalibrierung der Stufe 5 (firmacc.js treasury5/close5/bankCap, accrules.XS_BANK,
// docs/FIRMA-BUCHHALTUNG.md Abschnitt 19): Erweiterung zuerst aus freier Kasse, dann Investitionskredit; Wachstum nur aus
// gebauten Erweiterungen, die Nettoschulden tragen; Kreditrahmen der Bank (höchstens das Ziel des Hebels „hoch“, Note nach
// der Erweiterung nicht schlechter als BB−). Umstieg eines gespeicherten Spielstands von Stufe 4b auf Stufe 5 beim Laden ohne Sprung.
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
const { COV } = await import('./firmrisk.js');
const { scoreNotch } = await import('./credit.js');
const { setUidSource } = await import('./util.js');
const { CHECKS } = await import('./invchecks.js');
const M = await import('./firmmodel.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmMaxPerSeason: 10 });
settings.news.enabled = false;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000 };
const realNow = Date.now;
const BANK0 = { ...R.XS_BANK };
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc6-'));
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}k`, password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { ...FOUND, capital: capital ?? 25_000, name, sector, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt } });
    out.push({ p, pf: g.firm.firmOf(p.id) });
  }
  return { g, firms: out, dir };
}
function done() { Object.assign(R.XS_BANK, BANK0); setUidSource(null); Date.now = realNow; settings.game.firmAcc = 0; settings.game.firmAcc4b = false; settings.game.firmScStage = 0; settings.game.firmIpoMinRevenue = 2; }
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
/** Invarianten an jedem Tag (wie firmacc5.test.js): Hauptbuch, keine Fehler in Haken, Kasse nicht negativ */
const daily = (g) => {
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.deepEqual(ACC.checkFirm(pf, s), [], `Tag ${g.day} ${pf.symbol}`);
    assert.equal(pf.acc?.err ?? 0, 0, `Tag ${g.day} ${pf.symbol}: Fehler in Haken`);
    if (pf.acc?.p5) assert.ok((pf.acc.bal.KASSE ?? 0) >= -1e-6, 'Kasse nicht negativ');
  }
};
const probe = (g, s) => ({ v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: scoreNotch(s), g: s.fund.g });
const same = (x, y, what) => {
  assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9, `${what}: Wert ${x.v} auf ${y.v}`);
  assert.equal(y.c, x.c, `${what}: Konsens`);
  assert.ok(Math.abs(y.bv - x.bv) <= 1e-9 * Math.max(1, Math.abs(x.bv)), `${what}: Buchwert je Aktie`);
  assert.ok(Math.abs(y.n - x.n) <= 1e-12, `${what}: Note`);
  assert.equal(y.g, x.g, `${what}: Wachstum`);
};
const ebitdaYr = (s) => (s.fund.bs.ebitdaQ ?? []).reduce((t, x) => t + x, 0);

test('Spielstand auf Stufe 4b mit Stufe 5 laden: jede Firma umgestellt, Wert, Konsens, Buchwert, Note und Wachstum unverändert', async () => {
  const { g, firms, dir } = await setup(4, [['Kiesel Werke', 'industry', 'niedrig'], ['Moorfeld Bau', 'consumer', 'mittel', 40_000], ['Ulmenhof Pharma', 'pharma', 'hoch', 50_000]], { sc: 2, b4: true });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  day(g, Math.max(1, g.firm.stockOf(firms[0].pf).fund.nextEarningsDay - g.day - 3), daily);   // mitten im Quartal
  for (const pf of g.firm.active()) assert.ok(pf.acc?.p4?.b && !pf.acc.p5, `${pf.symbol}: Stufe 4b`);
  g.flush(true);
  // derselbe Stand, einmal mit Stufe 4 (4b) und einmal mit Stufe 5 geladen (wie ein Neustart nach dem Wechsel der Vorgabe)
  settings.game.firmAcc = 4;
  const gA = new Game({ store: new Store(dir), now: () => clock.t });
  const ref = new Map(gA.firm.active().map((pf) => [pf.id, probe(gA, gA.firm.stockOf(pf))]));
  assert.ok(gA.firm.active().every((pf) => pf.acc?.p4?.b && !pf.acc.p5), 'Stufe 4b bleibt mit Vorgabe 4');
  settings.game.firmAcc = 5;
  const gB = new Game({ store: new Store(dir), now: () => clock.t });
  assert.equal(gB.firm.active().length, 3);
  for (const pf of gB.firm.active()) {
    const s = gB.firm.stockOf(pf);
    assert.ok(pf.acc.p5, `${pf.symbol} beim Laden auf Stufe 5 (${pf.acc.e5fail?.why ?? ''})`);
    same(ref.get(pf.id), probe(gB, s), `${pf.symbol} beim Laden`);
    assert.equal(ACC.gAdj(gB.firm, pf, pf.levers), 0, 'Wachstum aus Investitionen startet beim Aufschlag des Hebels');
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  assert.ok(gB.firm.log.some((e) => /Stufe 5: .* umgestellt/.test(e.text)), 'Meldung an die Spielleitung');
  // danach läuft Stufe 5 ohne Fehler und ohne Rückfall weiter
  day(gB, 2 * qd(), daily);
  for (const pf of gB.firm.active()) assert.ok(pf.acc.p5 && !pf.acc.e5fail, `${pf.symbol} bleibt auf Stufe 5`);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(gB, null, 'Test');
  done();
});

test('Erweiterung zuerst aus freier Kasse, Wachstum nur aus Erweiterungen, die Nettoschulden tragen, Kreditrahmen der Bank', async () => {
  const { g, firms } = await setup(5, [['Lindgrund Technik', 'tech', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000], ['Sandbach Logistik', 'logistics', 'hoch', 30_000]], { seed: 7 });
  day(g, 4 * qd() + 2, daily);
  let fromCash = 0, withLoan = 0;
  for (const { pf } of firms) {
    const s = g.firm.stockOf(pf);
    assert.ok(pf.acc.p5, `${pf.symbol}: Stufe 5`);
    assert.notEqual(pf.status, 'closed', `${pf.symbol} nicht insolvent`);
    assert.equal(pf.bank?.breaches ?? 0, 0, `${pf.symbol}: Kreditauflagen eingehalten`);
    for (const h of pf.acc.p5.hist) {
      // Rangfolge der Finanzierung: Kredit nur für den Teil, den die freie Kasse nicht deckt
      assert.ok(h.loan >= 0 && h.loan <= h.x + 1, `${pf.symbol} ${h.label}: Kredit ${h.loan} bei Erweiterung ${h.x}`);
      if (h.x > 1) assert.ok(Math.abs(h.loan - Math.max(0, h.x - h.free)) <= 2, `${pf.symbol} ${h.label}: Kredit ${h.loan} = Erweiterung ${h.x} − freie Kasse ${h.free}`);
      if (h.x > 1 && h.loan === 0) fromCash++;
      if (h.loan > 0) withLoan++;
      // Wachstumsziel aus dem von Nettoschulden getragenen Erweiterungskapital
      if (h.kD == null) continue;
      assert.ok(h.kD >= 0 && h.kD <= h.k + 0.01, `${pf.symbol}: getragen ${h.kD} ≤ gebaut ${h.k}`);
      assert.ok(Math.abs(h.gT - R.giOf(h.kD)) < 2e-4, `${pf.symbol}: Ziel ${h.gT} bei ${h.kD}`);
    }
    assert.ok(pf.acc.p5.gI >= 0 && pf.acc.p5.gI <= R.GI_MAX, 'Wachstum im Rahmen');
    // Nettoschulden zum Abschluss höchstens bis zum Rahmen der Bank (kleine Abweichung durch das Quartal)
    const h0 = pf.acc.p5.hist[0], e = ebitdaYr(s);
    if (e > 0) assert.ok(h0.nd / e <= R.XS_BANK.lev + 0.5, `${pf.symbol}: Nettoschulden ${(h0.nd / e).toFixed(2)}-faches EBITDA`);
  }
  assert.ok(fromCash + withLoan > 0, 'investiert');
  // Ansicht: getragener Teil und Obergrenze des Hebels nach dem Rahmen der Bank
  const v = ACC.view(g.firm, firms[1].pf).liq;
  assert.ok(v.xsD != null && v.xsD <= v.xs + 1, 'Ansicht: von Nettoschulden getragen');
  assert.ok(Math.abs(v.debtBoost - R.giOf(Math.min(M.DEBT.hoch.levT, R.XS_BANK.lev))) < 1e-12 && v.debtBoost <= M.DEBT.hoch.boost, 'Hebel „hoch“: höchstens das Wachstum beim Rahmen der Bank');
  // Bank lehnt ab (Note läge über der Grenze): keine Erweiterung im nächsten Abschluss
  R.XS_BANK.n = -1;
  const hist0 = new Map(firms.map(({ pf }) => [pf.id, pf.acc.p5.hist[0]?.label]));
  try {
    day(g, qd(), daily);
    let weak = 0;
    for (const { pf } of firms) {
      const h = pf.acc.p5.hist[0];
      if (h.label === hist0.get(pf.id)) continue;
      assert.equal(h.x, 0, `${pf.symbol}: keine Erweiterung ohne Zusage der Bank`);
      if (h.weak) weak++;   // nur wer noch Spielraum bis zum Ziel hat, fragt die Bank
    }
    assert.ok(weak > 0, 'Bank lehnt ab');
  } finally { R.XS_BANK.n = BANK0.n; }
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});

test('Kreditrahmen der Bank liegt zwischen Vorwarnung und Grenze der Kreditauflagen; Kurve durch die Hebelpunkte (rein)', () => {
  assert.equal(R.XS_BANK.lev, M.DEBT.hoch.levT, 'Verschuldung: höchstens das Ziel des Hebels „hoch“');
  assert.ok(R.XS_BANK.lev > COV.warnLev && R.XS_BANK.lev < COV.lev, 'Verschuldung: zwischen Vorwarnung und Auflage');
  assert.ok(R.XS_BANK.n >= COV.warnN && R.XS_BANK.n < COV.warnN + 1, 'Note: gerundet höchstens die Vorwarnung (BB−)');
  assert.ok(R.XS_BANK.n + 1 < COV.n, 'Note: zwei Stufen Abstand zur Auflage');
  for (const k of ['niedrig', 'mittel', 'hoch']) assert.ok(Math.abs(R.giOf(M.DEBT[k].levT) - M.DEBT[k].boost) < 1e-12, k);
  assert.ok(R.giOf(R.XS_BANK.lev) <= M.DEBT.hoch.boost);
});
