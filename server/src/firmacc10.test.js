// Buchhaltung der Spielerfirmen, Paket 10 (firmacc.softStake, accrules.WM_SOFT/softOf, firm.js #unitPrice,
// docs/FIRMA-BUCHHALTUNG.md Abschnitt 25): Anteilswert nicht notierter Firmen nach einer Wertminderung des Firmenwerts –
// über acht Quartalsabschlüsse verteilt, höchstens der Buchwert vor der Wertminderung; notierte Firmen und Computerfirmen
// unverändert.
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
const G = await import('./firmgov.js');
const { markPrice } = await import('./offex.js');
const { setUidSource } = await import('./util.js');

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

async function setup(found, { seed = 4711, soft = true, market = false } = {}) {   // market: marktnaher Anteilswert (firmvalue.js) – hier geht es um die Verteilung im Buchwert
  Math.random = rng(seed);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  Object.assign(settings.game, { firmAcc: 5, firmAcc4b: true, firmAcc6: true, firmAccWm: true, firmAccWmSoft: soft, firmMarketValue: market, firmScStage: 2 });
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc10-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}x`, password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { ...FOUND, capital: capital ?? 25_000, name, sector, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt } });
    out.push({ p, pf: g.firm.firmOf(p.id) });
  }
  return { g, firms: out };
}
function done() { setUidSource(null); Date.now = realNow; Object.assign(settings.game, { firmAcc: 0, firmAcc4b: false, firmAcc6: false, firmAccWm: true, firmAccWmSoft: true, firmMarketValue: true, firmScStage: 0, firmIpoMinRevenue: 2 }); }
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
const daily = (g) => {
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf);
    assert.deepEqual(ACC.checkFirm(pf, s), [], `Tag ${g.day} ${pf.symbol}`);
    assert.equal(pf.acc?.err ?? 0, 0, `Tag ${g.day} ${pf.symbol}: Fehler in Haken`);
  }
};
/** Wert der Spielerfirmen (econ.valueOf) mit Faktor k[0] – simuliert einen Einbruch der Bewertung */
function squeeze(g, k) {
  const orig = g.econ.valueOf.bind(g.econ);
  const mine = () => new Set(g.firm.active().map((pf) => g.firm.stockOf(pf)));
  g.econ.valueOf = (s, c) => { const v = orig(s, c); return mine().has(s) ? v * k[0] : v; };
}
/** Beteiligungswert zum Buchwert (ohne Verteilung) in Depot-€ */
const bookStake = (g, pf, pid) => { const s = g.firm.stockOf(pf); return (pf.holders[pid].shares * Math.max(0, s.fund.bs.eq) / s.shares) / pf.scale; };
/** bis zur ersten Wertminderung laufen; danach erholt sich der Wert (keine weitere Wertminderung, keine Zuschreibung) */
function untilImpaired(g, pf, k) {
  const a = pf.acc;
  for (let i = 0; i < 3 * qd() && !a.p6.wm; i++) day(g, 1, daily);
  assert.ok(a.p6.wm?.sum > 1, 'Wertminderung gebucht');
  k[0] = 1.6;
}

test('Regel: verteilter Teil der Wertminderung nimmt je Abschluss um ein Achtel ab', () => {
  assert.equal(R.WM_SOFT.q, 8);
  assert.equal(R.softOf([{ x: 80, n: 0 }]), 80);
  assert.equal(R.softOf([{ x: 80, n: 1 }]), 70);
  assert.equal(R.softOf([{ x: 80, n: 4 }]), 40);
  assert.equal(R.softOf([{ x: 80, n: 8 }]), 0);
  assert.equal(R.softOf([{ x: 80, n: 12 }]), 0, 'nie negativ');
  assert.equal(R.softOf([{ x: 80, n: 2 }, { x: 16, n: 0 }]), 76, 'mehrere Wertminderungen addieren sich');
  assert.equal(R.softOf(null), 0);
  assert.equal(R.softOf([{ x: -5, n: 0 }]), 0);
});

test('Nicht notiert: Wertminderung senkt den Anteilswert verteilt über acht Abschlüsse bis zum Buchwert', async () => {
  const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 21 });
  const k = [1];
  squeeze(g, k);
  const { p, pf } = firms[0], s = g.firm.stockOf(pf), a = pf.acc;
  day(g, qd() + 1, daily);
  k[0] = 0.25;
  let before = null;
  for (let i = 0; i < 3 * qd() && !a.p6.wm; i++) { before = { stake: g.firm.stakeValue(pf, p.id), book: bookStake(g, pf, p.id) }; day(g, 1, daily); }
  assert.ok(a.p6.wm?.sum > 1, 'Wertminderung gebucht');
  assert.equal(pf.status, 'startup');
  k[0] = 1.6;
  const x = a.p6.wm.hist[0].x;
  assert.equal(a.p6.soft?.length, 1, 'zur Verteilung vorgemerkt');
  assert.ok(Math.abs(a.p6.soft[0].x - x) <= 1 && a.p6.soft[0].n === 0);
  const stake1 = g.firm.stakeValue(pf, p.id), book1 = bookStake(g, pf, p.id);
  const xDep = (x * pf.holders[p.id].shares) / s.shares / pf.scale;
  assert.ok(book1 < before.book - 0.5 * xDep, `Buchwert fällt um die Wertminderung (${before.book} bis ${book1})`);
  assert.ok(before.stake - stake1 < 0.5 * (before.book - book1), `Anteilswert fällt deutlich weniger (${before.stake} bis ${stake1})`);
  assert.ok(Math.abs(stake1 - book1 - xDep) <= 0.05, 'direkt nach der Buchung zählt die ganze Wertminderung dazu');
  // höchstens der Buchwert vor der Wertminderung (bs.wmAdd)
  const ss = ACC.softStake(g.firm, pf, s);
  assert.ok(ss.add <= (s.fund.bs.wmAdd ?? 0) + 1e-6 && ss.value <= s.fund.bs.eq + s.fund.bs.wmAdd + 1e-6);
  assert.equal(ss.left, 8);
  // Ansichten: Bilanzkarte, Übersicht, Depot
  const v = ACC.view(g.firm, pf);
  assert.ok(v.wm.soft && v.wm.soft.add > 0 && v.wm.soft.left === 8 && !v.wm.listed, 'Karte Werthaltigkeitstest mit Anteilswert');
  const fv = g.firm.view(p).firm;
  assert.ok(fv.mine.soft && Math.abs(fv.mine.soft.add - ss.add) <= 1 && fv.mine.soft.ps > fv.mine.soft.bps, 'Übersicht: Anteilswert je Aktie über dem Buchwert');
  const port = g.portfolio(p);
  assert.ok(port.firmSoft && Math.abs(port.firmSoft.mine - xDep) <= 0.05 && port.firmSoft.name === pf.name, 'Depot: Hinweis mit eigenem Anteil');
  // je Abschluss ein Achtel weniger, nach acht Abschlüssen wieder der Buchwert
  const adds = [ss.add];
  let n0 = a.hist.length;
  for (let i = 0; i < 9 * qd() + 4 && adds.length < 9; i++) {
    day(g, 1, daily);
    if (a.hist.length > n0) { n0 = a.hist.length; adds.push(ACC.softStake(g.firm, pf, s)?.add ?? 0); }
  }
  assert.equal(adds.length, 9, `${adds.length} Abschlüsse`);
  assert.equal(a.p6.wm.hist.length, 1, 'keine weitere Wertminderung');
  for (let i = 1; i < 8; i++) assert.ok(Math.abs(adds[i] - x * (1 - i / 8)) <= 1, `Abschluss ${i}: ${adds[i]} statt ${x * (1 - i / 8)}`);
  assert.equal(adds[8], 0, 'nach acht Abschlüssen ganz durchgereicht');
  assert.ok(!a.p6.soft, 'Liste geleert');
  assert.ok(Math.abs(g.firm.stakeValue(pf, p.id) - bookStake(g, pf, p.id)) < 1e-9, 'Anteilswert = Buchwert');
  assert.equal(g.firm.view(p).firm.mine.soft, null);
  assert.equal(g.portfolio(p).firmSoft, undefined);
  done();
});

test('Einstieg und Nachschuss zum Anteilswert: niemand gewinnt auf Kosten der anderen', async () => {
  const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 21 });
  const k = [1];
  squeeze(g, k);
  const { p, pf } = firms[0];
  day(g, qd() + 1, daily);
  k[0] = 0.25;
  untilImpaired(g, pf, k);
  const u0 = g.firm.unitPrice(pf), v0 = g.firm.stakeValue(pf, p.id);
  assert.ok(ACC.softStake(g.firm, pf) && u0 > g.firm.stockOf(pf).fund.bs.eq / g.firm.stockOf(pf).shares, 'Anteilswert über Buchwert');
  // Nachschuss: der Gründer erhält Aktien zum Anteilswert, sein Wert steigt um den Betrag
  pf.lastPreDiv = -1;
  g.firm.topUp(p, { amount: 10_000 });
  assert.ok(Math.abs(g.firm.unitPrice(pf) - u0) / u0 < 1e-3, `Anteilswert je Aktie bleibt (${u0} bis ${g.firm.unitPrice(pf)})`);
  assert.ok(Math.abs(g.firm.stakeValue(pf, p.id) - v0 - 10_000) < 15, 'Nachschuss zählt mit seinem Betrag');
  // Mitgründer: steigt zum Anteilswert ein, sein Anteil ist so viel wert wie seine Einlage
  const o = (await g.register({ name: 'Mitgruenderin', password: 'geheim123' })).player;
  o.xp = 5000; o.cash = 400_000; p.follows = [o.id];
  g.firm.invite(p, o.name);
  const v1 = g.firm.stakeValue(pf, p.id);
  g.firm.join(o, pf.id, 20_000);
  assert.ok(Math.abs(g.firm.stakeValue(pf, o.id) - 20_000) < 15, `Einsteigerin ${g.firm.stakeValue(pf, o.id)}`);
  assert.ok(Math.abs(g.firm.stakeValue(pf, p.id) - v1) < 15, 'Gründer nicht verwässert');
  // Auflösung zahlt weiter den Buchwert (ohne den verteilten Teil)
  const book = bookStake(g, pf, p.id), cash = p.cash;
  g.firm.end(pf, 'aufgeloest');
  assert.ok(Math.abs(p.cash - cash - book * 0.95) < 1, `Auszahlung zum Buchwert ${p.cash - cash} / ${book * 0.95}`);
  done();
});

test('Notiert unverändert: Wertminderung nach dem Börsengang ohne Verteilung, Beteiligung zum Kurs', async () => {
  const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 11 });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  const x = firms[0], a = x.pf.acc;
  day(g, 2 * qd() + 1, daily);
  await list(g, x, inv);
  const k = [1];
  squeeze(g, k);
  k[0] = 0.25;
  for (let i = 0; i < 4 * qd() && !a.p6.wm; i++) day(g, 1, daily);
  assert.ok(a.p6.wm?.sum > 1, 'Wertminderung gebucht');
  assert.ok(!a.p6.soft, 'keine Verteilung bei notierten Firmen');
  assert.equal(ACC.softStake(g.firm, x.pf), null);
  const s = g.firm.stockOf(x.pf);
  assert.equal(g.firm.unitPrice(x.pf), G.cleanPrice(x.pf, s, markPrice(g, s)), 'Kurs ohne Prognose-Aufschlag wie bisher');
  assert.ok(Math.abs(g.firm.stakeValue(x.pf, x.p.id) - (x.pf.holders[x.p.id].shares * G.cleanPrice(x.pf, s, markPrice(g, s))) / x.pf.scale) < 1e-9);
  assert.equal(ACC.view(g.firm, x.pf).wm.soft, null);
  assert.equal(ACC.view(g.firm, x.pf).wm.listed, true);
  assert.equal(g.firm.view(x.p).firm.mine.soft, null);
  done();
});

test('Computerfirmen und Hauptbuch bitgleich mit und ohne Verteilung; nur der Anteilswert weicht ab', async () => {
  const run = async (soft) => {
    const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], { seed: 21, soft });
    const k = [1];
    squeeze(g, k);
    day(g, qd() + 1, daily);
    k[0] = 0.25;
    day(g, 2 * qd(), daily);
    k[0] = 1;
    day(g, 2 * qd(), daily);
    const npc = {};
    for (const s of g.stocks.values()) if (!s.firm) npc[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    const own = firms.map(({ p, pf }) => ({ eq: g.firm.stockOf(pf).fund.bs.eq, cash: pf.acc.bal.KASSE ?? 0, wm: pf.acc.p6.wm?.sum ?? 0, stake: g.firm.stakeValue(pf, p.id), book: bookStake(g, pf, p.id) }));
    done();
    return { npc, own };
  };
  const A = await run(false), B = await run(true);
  assert.ok(Object.keys(A.npc).length > 10);
  for (const key of Object.keys(A.npc)) assert.equal(B.npc[key], A.npc[key], `${key} weicht ab`);
  assert.ok(B.own.some((x) => x.wm > 0), 'mindestens eine Wertminderung');
  for (const [i, x] of A.own.entries()) {
    assert.equal(B.own[i].eq, x.eq, 'Eigenkapital gleich');
    assert.equal(B.own[i].cash, x.cash, 'Kasse gleich');
    assert.equal(B.own[i].wm, x.wm, 'Wertminderung gleich');
    assert.ok(Math.abs(x.stake - x.book) < 1e-9, 'ohne Verteilung: Buchwert');
    assert.ok(B.own[i].stake >= B.own[i].book - 1e-9, 'mit Verteilung nie unter dem Buchwert');
    if (x.wm > 0) assert.ok(B.own[i].stake > B.own[i].book, 'mit Verteilung darüber');
  }
});
