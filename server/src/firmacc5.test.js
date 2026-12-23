// Buchhaltung der Spielerfirmen, Stufe 5 (firmacc.js, accrules.js, docs/FIRMA-BUCHHALTUNG.md „Umsetzung E5“): echte
// Forderungen und Verbindlichkeiten mit Zahlungsziel, Kasse bewegt sich täglich, Liquiditätslücke mit Warnung, Frist,
// Antworten und Zahlungsunfähigkeit, Erweiterungsinvestition nach Kapazität, Wachstum aus Investitionen, Kreditrahmen für
// Zukäufe. Umschalten ohne Sprung mit Rückfall und Meldung, Rückweg auf Stufe 4b, Computerfirmen bitgleich.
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
const M = await import('./firmmodel.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmMaxPerSeason: 10 });
settings.news.enabled = false;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000 };
const realNow = Date.now;
const LIQ0 = { ...R.LIQ };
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
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc5-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}f`, password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { ...FOUND, capital: capital ?? 25_000, name, sector, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt } });
    out.push({ p, pf: g.firm.firmOf(p.id) });
  }
  return { g, firms: out };
}
function done() { Object.assign(R.LIQ, LIQ0); setUidSource(null); Date.now = realNow; settings.game.firmAcc = 0; settings.game.firmAcc4b = false; settings.game.firmScStage = 0; settings.game.firmIpoMinRevenue = 2; }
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
    if (pf.acc?.p5) {
      assert.ok((pf.acc.bal.UV_FORD ?? 0) >= -1e-6 && (pf.acc.bal.VB_LUL ?? 0) <= 1e-6, `Tag ${g.day} ${pf.symbol}: Forderungen/Verbindlichkeiten mit Vorzeichen`);
      assert.ok(!(pf.acc.bal.UV_ABR ?? 0) && !(pf.acc.bal.VB_ABR ?? 0), `Tag ${g.day} ${pf.symbol}: keine Quartalsabrechnung auf Stufe 5`);
      assert.ok((pf.acc.bal.KASSE ?? 0) >= -1e-6, 'Kasse nicht negativ');
    }
  }
};
const probe = (g, s) => ({ v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: scoreNotch(s) });
const same = (x, y, what) => {
  assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9, `${what}: Wert ${x.v} auf ${y.v}`);
  assert.equal(y.c, x.c, `${what}: Konsens`);
  assert.ok(Math.abs(y.bv - x.bv) <= 1e-9 * Math.max(1, Math.abs(x.bv)), `${what}: Buchwert je Aktie`);
  assert.ok(Math.abs(y.n - x.n) <= 1e-12, `${what}: Note`);
};


/** Liquidität sofort prüfen (wie im Tagestakt, ohne Zins) */
const liqTick = (g, pf) => ACC.liq5(g.firm, pf, g.firm.stockOf(pf), { quiet: true });
/** Kasse abziehen ohne Ergebnis (Anlage gekauft, über die Kreditlinie bezahlt): Eigenkapital bleibt, die Linie wird überzogen */
const drain = (g, pf, x) => {
  const a = pf.acc;
  ACC.capex(a, { what: 'Halle', cost: x, life: 40, why: 'investition', pool: 'test', day: g.day });
  ACC.treasury(a, { minCash: 0, rcfMax: Infinity, repay: false, day: g.day });
  ACC.mirror(pf, g.firm.stockOf(pf));
};

test('Umschalten von 4b auf 5 ohne Sprung, Forderungen und Verbindlichkeiten mit Zahlungsziel, Abschlüsse, Rückweg auf 4b', async () => {
  const { g, firms } = await setup(4, [['Kiesel Werke', 'industry', 'niedrig'], ['Moorfeld Bau', 'consumer', 'mittel', 40_000], ['Ulmenhof Pharma', 'pharma', 'hoch', 50_000]], { sc: 2, b4: true });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  day(g, Math.max(1, g.firm.stockOf(firms[0].pf).fund.nextEarningsDay - g.day - 4), daily);   // mitten im Quartal
  const before = new Map();
  for (const pf of g.firm.active()) before.set(pf.id, { pr: probe(g, g.firm.stockOf(pf)), g: g.firm.stockOf(pf).fund.g, open: ACC.clearNet(pf.acc), cash: pf.acc.bal.KASSE ?? 0, inv: pf.acc.bal.UV_VOR ?? 0, T: ACC.view(g.firm, pf).drivers?.b4?.inv?.T });
  const notes0 = g.firm.log.length;
  settings.game.firmAcc = 5;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = before.get(pf.id);
    assert.ok(pf.acc.p5, `${pf.symbol} auf Stufe 5 (${pf.acc.e5fail?.why ?? ''})`);
    same(x.pr, probe(g, s), pf.symbol);
    assert.equal(s.fund.g, x.g, 'Wachstum unverändert');
    assert.equal(ACC.gAdj(g.firm, pf, pf.levers), 0, 'Wachstum aus Investitionen startet beim Aufschlag des Hebels');
    assert.ok(Math.abs(ACC.clearNet(pf.acc) - x.open) <= 1e-6 * Math.max(1, Math.abs(x.open)), 'offenes Tagesergebnis gleich');
    assert.equal(pf.acc.bal.KASSE ?? 0, x.cash, 'Kasse unberührt');
    assert.ok(!(pf.acc.bal.UV_ABR ?? 0) && !(pf.acc.bal.VB_ABR ?? 0), 'Quartalsabrechnung umgegliedert');
    assert.ok(Math.abs(ACC.view(g.firm, pf).drivers.b4.inv.T - x.T) <= 1e-6 * Math.max(1, x.T), 'Zielbestand der Vorräte gleich');
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  assert.ok(g.firm.log.slice(0, g.firm.log.length - notes0).some((e) => /Stufe 5: .* umgestellt/.test(e.text)), 'Meldung an die Spielleitung');
  // ein Tag: Rechnungen an Forderungen und Verbindlichkeiten, Zahlungen bewegen die Kasse
  const pf0 = firms[0].pf, a0 = pf0.acc;
  const k0 = a0.bal.KASSE ?? 0, rcf0 = a0.bal.FK_RCF ?? 0;
  day(g, 1, daily);
  const t = a0.p4.today;
  assert.ok(t.pay && t.pay.in > 0 && t.pay.out > 0, 'Zahlungseingang und -ausgang');
  assert.ok(Object.keys(a0.q.rows).some((k) => k.startsWith('KASSE|markt|')), 'Kasse bewegt sich im Tagesgeschäft');
  assert.ok((a0.bal.KASSE ?? 0) !== k0 || (a0.bal.FK_RCF ?? 0) !== rcf0, 'Kasse oder Kreditlinie bewegt');
  // vier Quartale: Invarianten an jedem Tag, Abschlüsse mit Zahlungszielen und Investition nach Kapazität
  day(g, 4 * qd(), daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    const reps = pf.acc.hist.filter((r) => r.s5);
    assert.ok(reps.length >= 3, `${pf.symbol}: Abschlüsse auf Stufe 5`);
    for (const r of reps) {
      const q = s.fund.quarters.find((y) => y.label === r.label);
      assert.ok(Math.abs(r.adj - q.eps * s.shares) <= Math.max(2, 1e-6 * Math.abs(r.adj)), 'bereinigtes Ergebnis = q.eps × Aktien');
      assert.ok(Math.abs(r.bilanz.aktiva - r.bilanz.passiva) < 1, 'Aktiva = Passiva');
      assert.ok(r.s5.dso > 0 && r.s5.dso < 200 && r.s5.dpo >= 0 && r.s5.dpo < 200, `${pf.symbol}: Zahlungsziele ${r.s5.dso} / ${r.s5.dpo} Tage`);
      assert.ok(r.s5.coll > 0 && r.s5.pay > 0, 'Zahlungen im Quartal');
      assert.ok(r.s5.inv >= 0 && r.s5.inv <= r.s5.need + r.s5.x + 1 && r.s5.loan <= r.s5.x + 1, 'Investition = Bedarf plus Erweiterung, Kredit höchstens die Erweiterung');
    }
    assert.ok(Number.isFinite(pf.acc.p5.gI) && pf.acc.p5.gI >= 0 && pf.acc.p5.gI <= R.GI_MAX + 1e-9, `${pf.symbol}: Wachstum aus Investitionen ${pf.acc.p5.gI}`);
    // Wachstumsziel aus dem von Nettoschulden getragenen Erweiterungskapital je Jahres-EBITDA (Kurve durch die Hebelpunkte)
    const h0 = pf.acc.p5.hist[0];
    assert.ok(h0.gT <= R.GI_MAX + 1e-9 && (h0.kD == null || Math.abs(h0.gT - R.giOf(h0.kD)) < 2e-4), `${pf.symbol}: Ziel ${h0.gT} bei ${h0.kD}`);
    assert.ok(h0.xs >= 0 && h0.x >= 0 && h0.inv <= h0.need + h0.x + 1, 'Bedarf plus Erweiterung');
    const T = pf.acc.p5.T, F0 = pf.acc.bal.UV_FORD ?? 0;
    assert.ok(Math.abs(F0 - T.ford) <= 0.35 * Math.max(T.ford, 1) + 1, `${pf.symbol}: Forderungen ${F0} gegen Ziel ${T.ford}`);
  }
  // Ansicht: Liquidität
  const v = ACC.view(g.firm, pf0);
  assert.ok(v.liq && ['ok', 'knapp', 'luecke'].includes(v.liq.state) && v.liq.reserve >= 0 && v.liq.dso > 0, 'Ansicht Liquidität');
  assert.ok(v.liq.hist.length >= 1 && v.liq.case === null);
  // Rückweg auf Stufe 4b: nichts springt, offenes Ergebnis zurück in die Quartalsabrechnung
  const x4 = new Map();
  for (const pf of g.firm.active()) x4.set(pf.id, { pr: probe(g, g.firm.stockOf(pf)), open: ACC.clearNet(pf.acc) });
  settings.game.firmAcc = 4;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = x4.get(pf.id);
    assert.ok(pf.acc.p4?.b && !pf.acc.p5, `${pf.symbol}: Stufe 4b`);
    same(x.pr, probe(g, s), `${pf.symbol} zurück auf 4b`);
    assert.ok(Math.abs(ACC.clearNet(pf.acc) - x.open) <= 1e-6 * Math.max(1, Math.abs(x.open)), 'offenes Tagesergebnis gleich');
    assert.equal(ACC.gAdj(g.firm, pf, pf.levers), 0);
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  day(g, qd(), daily);
  // und wieder auf 5
  settings.game.firmAcc = 5;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) assert.ok(pf.acc.p5, `${pf.symbol}: wieder Stufe 5`);
  day(g, qd(), daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});

// Ohne Gegenangebote (bidWar): Ob und wer mitbietet, entscheidet hrand über die Kennung des Angebots (corporate.js). Kennungen
// kommen hier aus einem gemeinsamen Zähler, den auch die Buchhaltung weiterdreht – im Spiel sind sie ohnehin zufällig.
test('Computerfirmen bitgleich: Stufe 0 und Stufe 5 mit Startups und Lieferkette ändern keine Computerfirma', async () => {
  const run = async (stage) => {
    const { g } = await setup(stage, [['Tannweg Energie', 'energy', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], { seed: 99, sc: 2 });
    day(g, 3 * qd(), stage === 5 ? daily : null);
    const out = {};
    for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    const firms = g.firm.active().map((pf) => ({ p5: !!pf.acc?.p5 }));
    done();
    return { out, firms };
  };
  settings.game.bidWar = false;
  let A, B;
  try { A = await run(0); B = await run(5); } finally { settings.game.bidWar = true; }
  assert.ok(Object.keys(A.out).length > 10);
  for (const k of Object.keys(A.out)) assert.equal(B.out[k], A.out[k], `${k} weicht ab`);
  assert.ok(B.firms.every((x) => x.p5), 'Startups von Anfang an auf Stufe 5');
});

test('Liquiditätslücke: Warnung, Überziehungszins, Frist, Verlängerung und Abhilfe durch Umschulden', async () => {
  const { g, firms } = await setup(5, [['Birkenhain Logistik', 'industry', 'mittel', 40_000]], { seed: 21 });
  day(g, qd() + 3, daily);
  const { p, pf } = firms[0];
  const a = pf.acc;
  assert.ok(a.p5, 'Stufe 5');
  assert.equal(a.p5.liq.case, null);
  assert.throws(() => ACC.liqRespond(g.firm, p, { option: 'umschulden' }), /keine Zahlungsunfähigkeit/);
  // großer Verlust mit Zahlung: Kasse leer, Kreditlinie über den Rahmen gezogen
  const L0 = ACC.liqOf(a);
  drain(g, pf, L0.reserve + 0.3 * L0.max + 1e6);
  assert.ok(ACC.liqOf(a).gap > 1, 'Kreditlinie überzogen');
  const inbox0 = p.inbox?.length ?? 0;
  day(g, 1, daily);
  const lq = a.p5.liq;
  assert.ok(lq.case && lq.state === 'luecke', 'Fall läuft');
  assert.equal(lq.case.due, lq.case.day + R.LIQ.grace, 'Frist');
  assert.ok(Object.keys(a.q.rows).some((k) => k.startsWith('FIN_A|zinsen|abw')), 'Überziehungszins');
  assert.ok((p.inbox?.length ?? 0) > inbox0 || g.firm.log.some((e) => /Zahlungsunfähigkeit droht/.test(e.text)), 'Nachricht');
  const v = ACC.view(g.firm, pf).liq;
  assert.ok(v.case && v.case.left > 0 && v.case.options.some((o) => o.id === 'umschulden'), 'Ansicht mit Antworten');
  // Teilabhilfe kurz vor der Frist: Lücke mehr als halbiert, zur Frist einmal Verlängerung
  day(g, lq.case.due - g.day - 1, daily);
  const cure = ACC.liqOf(a).gap - 0.3 * lq.case.gap0;
  if (cure > 0) C.mut(g.firm, pf, g.firm.stockOf(pf), () => C.book(g.firm, pf, g.firm.stockOf(pf), cure), 'zinsen');
  day(g, 1, daily);
  assert.ok(lq.case ? lq.case.ext && lq.case.due === g.day + R.LIQ.ext : ACC.liqOf(a).gap <= 1, 'Frist einmal verlängert (oder Lücke geschlossen)');
  assert.notEqual(pf.status, 'closed');
  // Antwort des Spielers: umschulden (Lücke zur Sicherheit wieder öffnen)
  if (ACC.liqOf(a).gap < 1e5) drain(g, pf, 1e6);
  liqTick(g, pf);
  assert.ok(lq.case, 'Fall läuft');
  ACC.liqRespond(g.firm, p, { option: 'umschulden' });
  assert.ok(ACC.liqOf(a).gap <= 1, 'Lücke geschlossen');
  assert.equal(lq.case, null, 'Fall beendet');
  assert.ok(lq.log.some((x) => /Umschulden/.test(x.what)), 'Protokoll');
  assert.ok(Object.keys(a.q.rows).some((k) => k.startsWith('SBA|zinsen|')), 'Gebühr der Umschuldung');
  day(g, qd(), daily);
  assert.notEqual(pf.status, 'closed');
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});

test('Zahlungsunfähigkeit: ohne Abhilfe und ohne Umschuldung ist die Firma nach der Frist insolvent', async () => {
  const { g, firms } = await setup(5, [['Espenwinkel Handel', 'consumer', 'hoch', 30_000]], { seed: 5 });
  day(g, qd() + 3, daily);
  const { pf } = firms[0];
  const a = pf.acc;
  R.LIQ.levMax = -1; R.LIQ.sellK = 0;   // Bank lehnt ab, nichts zu verkaufen
  // ohne Kreditauflagen: die Kündigung der Bank (Verschuldungsziel gesenkt, Anlagen verkauft) schlösse die Lücke sonst
  // nebenbei – hier geht es nur um den Weg über die Zahlungsunfähigkeit
  settings.game.firmRisk = false;
  const L0 = ACC.liqOf(a);
  drain(g, pf, L0.reserve + 0.5 * L0.max + 1e6);
  day(g, 1, daily);
  assert.ok(a.p5.liq.case, 'Fall läuft');
  const due = a.p5.liq.case.due;
  day(g, due - g.day - 1, daily);
  assert.notEqual(pf.status, 'closed', 'vor der Frist nicht insolvent');
  day(g, 3);
  assert.ok(a.p5?.liq?.case?.dead || pf.status === 'closed', 'zahlungsunfähig festgestellt');
  assert.equal(pf.status, 'closed', 'insolvent nach der Frist');
  assert.match(pf.ended?.reason ?? '', /insol/i);
  delete settings.game.firmRisk;
  done();
});

test('Investition nach Kapazität und Wachstum aus Investitionen, Kreditrahmen für Zukäufe, Rückfall mit Meldung', async () => {
  const { g, firms } = await setup(4, [['Lindgrund Technik', 'tech', 'mittel', 60_000], ['Erlental Pflege', 'health', 'hoch']], { seed: 7, b4: true });
  day(g, qd() + 2, daily);
  // Rückfall: springt beim Umstellen etwas, bleibt die Firma auf 4b
  const pfB = firms[1].pf, sB = g.firm.stockOf(pfB);
  const fv = g.econ.fv.bind(g.econ);
  let n = 0;
  g.econ.fv = (x) => fv(x) * (x === sB ? 1 + 0.01 * n++ : 1);
  settings.game.firmAcc = 5;
  ACC.ensureAll(g.firm);
  g.econ.fv = fv;
  assert.ok(pfB.acc.p4?.b && !pfB.acc.p5 && pfB.acc.e5fail?.why, 'auf Stufe 4b geblieben');
  assert.ok(g.firm.log.some((e) => /Stufe 5: .* bleibt auf Stufe 4b/.test(e.text)), 'Meldung');
  assert.deepEqual(ACC.checkFirm(pfB, sB), []);
  const { pf } = firms[0];
  assert.ok(pf.acc.p5, 'Stufe 5');
  // Kreditrahmen: freie Spanne bis zum Verschuldungsziel (mindestens „mittel“) × EBITDA
  const room = ACC.creditRoom(g.firm, pf);
  assert.ok(room > 0, 'Kreditrahmen');
  assert.equal(ACC.creditRoom(g.firm, pfB), 0, 'ohne Stufe 5 kein Kreditrahmen');
  // Wachstum folgt den Investitionen; Hebel Verschuldung gibt nur noch den Rahmen
  const g0 = pf.acc.p5.gI;
  day(g, 3 * qd(), daily);
  const h = pf.acc.p5.hist;
  assert.ok(h.length >= 2 && h.every((x) => x.need >= 0 && x.inv >= 0));
  assert.ok(h.some((x) => x.inv > 0), 'investiert');
  for (const x of h) if (x.x > 1) assert.ok(Math.abs(x.loan - Math.max(0, x.x - x.free)) <= 2, 'Erweiterung zuerst aus freier Kasse, Rest über Investitionskredit');
  assert.ok(Math.abs(g0 - M.DEBT.mittel.boost) < 1e-12, 'Start beim Aufschlag des Hebels');
  // Wachstum folgt der von Nettoschulden getragenen Erweiterung (Abschnitt 19): Ziel aus der Kurve, je Abschluss ein Viertel
  for (const x of h) if (x.kD != null) assert.ok(x.kD <= x.k + 0.01 && Math.abs(x.gT - R.giOf(x.kD)) < 2e-4, `Ziel ${x.gT} bei ${x.kD}`);
  assert.ok(pf.acc.p5.gI >= 0 && pf.acc.p5.gI <= R.GI_MAX, `Wachstum ${pf.acc.p5.gI}`);
  const s = g.firm.stockOf(pf);
  const lev0 = pf.levers.debt;
  g.firm.setDebtLever(pf, s, 'hoch');
  assert.ok(Math.abs(ACC.gAdj(g.firm, pf, pf.levers) - (pf.acc.p5.gI - M.DEBT.hoch.boost)) < 1e-12, 'Hebel ändert das Wachstum nicht');
  g.firm.setDebtLever(pf, s, lev0);
  day(g, qd(), daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  done();
});

test('Kurve Wachstum aus Erweiterungskapital: genau die bisherigen Hebelpunkte, oben begrenzt (rein)', () => {
  for (const k of ['niedrig', 'mittel', 'hoch']) assert.ok(Math.abs(R.giOf(M.DEBT[k].levT) - M.DEBT[k].boost) < 1e-12, k);
  assert.equal(R.giOf(0), 0);
  assert.equal(R.giOf(-1), 0);
  assert.equal(R.giOf(100), R.GI_MAX);
  let prev = 0;
  for (let k = 0; k <= 8; k += 0.1) { const v = R.giOf(k); assert.ok(v >= prev - 1e-15 && v <= R.GI_MAX); prev = v; }
});
