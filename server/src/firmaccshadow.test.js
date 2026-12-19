// Schattenbuchhaltung der Spielerfirmen (firmacc.js, Stufe 1): Eröffnung sprungfrei, parallele Buchungen ohne Wirkung –
// Kurse, Konsens und Bilanzen (auch aller Computerfirmen) bitgleich mit firmAcc = 0 –, Eigenkapital des Hauptbuchs gleich
// bs.eq über mehrere Quartale, Invarianten, Anleihen mit Erlös, Dividende, Rückkauf, Diagnose und Admin-Ansicht.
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
const { setUidSource } = await import('./util.js');
const { CHECKS } = await import('./invchecks.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmMaxPerSeason: 10 });
settings.news.enabled = false;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000 };
const day = (g, n = 1, each = null) => { for (let i = 0; i < n; i++) { clock.t += 60_000; g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); each?.(g); } };

/** Zustand, der von der Buchhaltung unberührt bleiben muss: alle Aktien (Kurs, innerer Wert, Fundamentaldaten mit Bilanz) */
function stateOf(g) {
  const out = {};
  for (const s of [...g.stocks.values(), ...g.firm.shadows()]) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, shares: s.shares, fund: s.fund ?? null });
  for (const pf of g.firm.list) out[`pf:${pf.symbol}`] = JSON.stringify({ reports: pf.reports, ctlBook: pf.ctlBook ?? 0, cash: pf.cashFlow ?? null, status: pf.status });
  return out;
}

/**
 * Gleicher Lauf mit fester Zufallsfolge: zwei Startups, eines geht an die Börse (Dividende, Anleihe, Rückkauf), dazu
 * Förderung, Projekt und Nachschuss. each(g) läuft nach jedem Handelstag.
 */
const realNow = Date.now;
const clock = { t: 0 };
async function run(stage, each = null) {
  Math.random = rng(4711);
  const t0 = Date.UTC(2026, 0, 5, 6, 0, 0);
  clock.t = t0;
  Date.now = () => clock.t;   // feste Uhr (rückt je Handelstag vor): gleiche Zeitstempel in beiden Läufen
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  settings.game.firmAcc = stage;
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc-'))) });
  const reg = async (name) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = 5000; p.cash = 500_000; return p; };
  const a = await reg('Buchhalterin'), b = await reg('Kassenwart'), inv = await reg('Zeichnerin');
  g.firm.found(a, { ...FOUND, name: 'Kiesel Werke', sector: 'industry', levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } });
  g.firm.found(b, { ...FOUND, name: 'Moorfeld Bau', sector: 'consumer', capital: 40_000, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'mittel' } });
  const pa = g.firm.firmOf(a.id), pb = g.firm.firmOf(b.id);
  try { g.firm.subsidy(a, { id: 'effizienz' }); } catch { /* nicht verfügbar */ }
  try { g.firm.project(a, { op: 'start', size: 'klein' }); } catch { /* nicht möglich */ }
  day(g, settings.game.quarterDays + 1, each);
  try { g.firm.topUp(b, { amount: 2000 }); } catch { /* nicht möglich */ }
  day(g, settings.game.quarterDays, each);
  // Börsengang der ersten Firma (wie firmctl.test.js)
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pa);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(a, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pa.id);
  g.ipo.subscribe(inv, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day, each);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pa.status, 'listed');
  pa.levers.payout = 0.5; g.stocks.get(pa.symbol).payout = 0.5;
  try { g.firm.bond(a, { op: 'issue', face: 5000, term: 2, approved: true }); } catch (e) { console.log('Anleihe', e.message); }
  day(g, settings.game.quarterDays * 2, each);
  try { g.firm.actLever(pa, g.stocks.get(pa.symbol), 'buyback'); } catch (e) { console.log('Rückkauf', e.message); }
  day(g, settings.game.quarterDays * 2, each);
  setUidSource(null);
  Date.now = realNow;
  return { g, pa, pb };
}

test('Schattenbuchhaltung ohne Wirkung: Kurse, Konsens und Bilanzen aller Aktien bitgleich mit firmAcc = 0; EK = bs.eq an jedem Tag', async () => {
  const A = await run(0);
  const stA = stateOf(A.g);
  assert.equal(A.pa.acc, undefined, 'ohne Stufe kein Hauptbuch');
  let checked = 0;
  const B = await run(1, (g) => {
    for (const pf of g.firm.active()) {
      const iss = ACC.checkFirm(pf, g.firm.stockOf(pf));
      assert.deepEqual(iss, [], `Tag ${g.day} ${pf.symbol}`);
      checked++;
    }
  });
  const stB = stateOf(B.g);
  assert.deepEqual(Object.keys(stB).sort(), Object.keys(stA).sort());
  for (const k of Object.keys(stA)) assert.equal(stB[k], stA[k], `${k} weicht ab`);
  assert.ok(checked > 50);
  for (const pf of [B.pa, B.pb]) {
    const s = B.g.firm.stockOf(pf);
    if (pf.status === 'closed') continue;
    assert.ok(pf.acc && pf.acc.v === 1, `${pf.symbol}: Hauptbuch`);
    assert.equal(pf.acc.err ?? 0, 0, `${pf.symbol}: Fehler in Haken`);
    assert.ok(pf.acc.hist.length >= 4, `${pf.symbol}: Quartalsberichte ${pf.acc.hist.length}`);
    assert.ok(Math.abs(ACC.equity(pf.acc) - s.fund.bs.eq) <= Math.max(1, 1e-6 * s.fund.bs.eq), `${pf.symbol}: EK`);
    for (const r of pf.acc.hist) {
      const kf = r.kf;
      assert.ok(Math.abs(kf.direct.lfd + kf.direct.inv + kf.direct.fin - kf.dKasse) < 1, 'Kapitalfluss = ΔKasse');
      for (const c of ['lfd', 'inv', 'fin']) assert.ok(Math.abs(kf.direct[c] - kf.indirect[c]) < 1, `direkt = indirekt (${c})`);
      assert.ok(Math.abs(r.bilanz.aktiva - r.bilanz.passiva) < 1, 'Aktiva = Passiva');
      if (r.target !== undefined) assert.ok(Math.abs(r.guv.ni - r.target) <= Math.max(1, 1e-6 * Math.abs(r.target)), `Ergebnis trifft das Ziel (${r.guv.ni} / ${r.target})`);
    }
    // Journal verdichtet
    assert.ok(pf.acc.recent.length <= ACC.RECENT_MAX && pf.acc.hist.length <= ACC.HIST_MAX);
    assert.ok(JSON.stringify(pf.acc).length < 40_000, `${pf.symbol}: Hauptbuch ${JSON.stringify(pf.acc).length} Bytes`);
  }
  // notierte Firma: Anleihe mit Erlös im Hauptbuch (heute ohne Erlös), Dividende erklärt und gezahlt, Rückkauf
  const rows = B.pa.acc.hist.flatMap((r) => Object.keys(r.bridge?.kasse ?? {}));
  if ((B.pa.bonds ?? []).length) assert.ok(rows.includes('anleihe'), 'Anleihe im Kapitalfluss');
  assert.ok(rows.includes('dividende') || (B.g.stocks.get(B.pa.symbol)?.fund?.quarters ?? []).every((q) => !(q.dps > 0)), 'Dividende gezahlt');
  // Invarianten-Prüfung der Prüf-Simulation (invchecks) ist aktiv und grün
  const chk = CHECKS.find((c) => c.name === 'Schattenbuchhaltung der Spielerfirmen');
  assert.ok(chk);
  chk.run(B.g, null, 'Test');
  // Admin-Ansicht und Diagnose
  const av = B.g.firm.adminView();
  const row = av.firms.find((f) => f.id === B.pa.id);
  assert.ok(row.acc && row.acc.cmp.eq[0] === row.acc.cmp.eq[1] && row.acc.issues.length === 0);
  const d = ACC.diag(B.g.firm);
  assert.equal(d.stufe, 1);
  assert.ok(d.firmen.some((f) => f.offen && f.abgleich.cash));
  settings.game.firmAcc = 0;
});

test('Eröffnung sprungfrei: nachträglich eingeschaltet ändert nichts außer dem Hauptbuch; Eröffnungsbilanz wie heute', async () => {
  const A = await run(0);
  const before = stateOf(A.g);
  settings.game.firmAcc = 1;
  const n = ACC.ensureAll(A.g.firm);
  assert.ok(n >= 1);
  assert.deepEqual(stateOf(A.g), before);
  for (const pf of A.g.firm.active()) {
    const s = A.g.firm.stockOf(pf), b = s.fund.bs, acc = pf.acc;
    assert.ok(acc, pf.symbol);
    const bl = ACC.balance(acc);
    assert.ok(Math.abs(bl.eq - b.eq) < 1, 'EK');
    if (!b.bank) {
      assert.ok(Math.abs(bl.cash - b.cash) < 1, 'Kasse');
      assert.ok(Math.abs(bl.debt - b.debt) < 1, 'Schulden');
      const live = (pf.bonds ?? []).filter((x) => x.status === 'live').reduce((t, x) => t + x.face * pf.scale, 0);
      assert.ok(Math.abs(-(acc.bal.FK_ANL ?? 0) - Math.min(live, b.debt)) < 1, 'Anleihen umgegliedert');
    }
    assert.deepEqual(ACC.checkFirm(pf, s), []);
    assert.ok(acc.open.life >= 12 && acc.open.life <= 80);
  }
  // Neustart: Hauptbuch bleibt erhalten, Laden eröffnet nicht neu
  const opened = A.pa.acc.opened;
  A.g.flush(true);
  const g2 = new Game({ store: A.g.store });
  const pf2 = g2.firm.get(A.pa.id);
  assert.equal(pf2.acc.opened, opened);
  assert.ok(pf2.acc.hist.length === A.pa.acc.hist.length);
  assert.deepEqual(ACC.checkFirm(pf2, g2.firm.stockOf(pf2)), []);
  settings.game.firmAcc = 0;
});
