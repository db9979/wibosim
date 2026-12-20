// Buchhaltung der Spielerfirmen, Paket 6 (firmacc.js openFounding/activate6/treasury5/onIpo, accrules.BRANCH,
// docs/FIRMA-BUCHHALTUNG.md Abschnitt 21): plausible Größenordnungen der Bilanz. Gründung als Übernahme eines
// Mittelständlers (Sachanlagen in der Größe der Branche, Mindestkasse, Rest Geschäfts- oder Firmenwert ohne planmäßige
// Abschreibung), Personal und Energie im Band der Branche, Erlös des Börsengangs bleibt Kasse, Umstieg bestehender Firmen
// ohne Sprung (Wert, Konsens, Buchwert je Aktie, Note), Rückweg, Computerfirmen bitgleich.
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

async function setup(p6, found, { seed = 4711, sc = 2 } = {}) {
  Math.random = rng(seed);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  settings.game.firmAcc = 5;
  settings.game.firmAcc4b = true;
  settings.game.firmAcc6 = p6;
  settings.game.firmScStage = sc;
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc6-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}g`, password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { ...FOUND, capital: capital ?? 25_000, name, sector, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt } });
    out.push({ p, pf: g.firm.firmOf(p.id) });
  }
  return { g, firms: out };
}
function done() { setUidSource(null); Date.now = realNow; settings.game.firmAcc = 0; settings.game.firmAcc4b = false; settings.game.firmAcc6 = false; settings.game.firmScStage = 0; settings.game.firmIpoMinRevenue = 2; }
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
    assert.ok((pf.acc.bal.KASSE ?? 0) >= -1e-6, 'Kasse nicht negativ');
  }
};
const probe = (g, s) => ({ v: g.econ.fv(s), c: s.fund.consensus, bv: s.fund.bs.eq / s.shares, n: scoreNotch(s) });
const same = (x, y, what) => {
  assert.ok(Math.abs(y.v / x.v - 1) <= 1e-9, `${what}: Wert ${x.v} auf ${y.v}`);
  assert.equal(y.c, x.c, `${what}: Konsens`);
  assert.ok(Math.abs(y.bv - x.bv) <= 1e-9 * Math.max(1, Math.abs(x.bv)), `${what}: Buchwert je Aktie`);
  assert.ok(Math.abs(y.n - x.n) <= 1e-12, `${what}: Note`);
};
const afaOf = (a) => a.anl.reduce((t, y) => t + (y.book > 0 ? Math.min(y.book, y.rate ?? y.cost / y.life) : 0), 0);
const GW = (a) => a.anl.filter((x) => x.keep);

test('Regeln: Gründungsinvestition nach Sachanlagen der Branche, Mindestkasse, Rest Firmenwert; Bänder', () => {
  const U = 40e6, C = 34e6;
  const fi = R.foundingInvest({ eq: 30e6, nwc: 4e6, U, C, sector: 'industry' });
  const br = R.BRANCH.industry;
  assert.ok(Math.abs(fi.av - R.mid(br.avK) * U) < 1, 'Sachanlagen = Mitte des Bands × Umsatz');
  assert.ok(Math.abs(fi.cashMin - (br.cashMin * C) / 365) < 1, 'Mindestkasse in Tagen der Kosten');
  assert.ok(Math.abs(fi.av + fi.gw + fi.cashMin + 4e6 - 30e6) < 1, 'Eigenkapital = Anlagen + Firmenwert + Mindestkasse + Umlaufvermögen');
  // wenig Eigenkapital: kein Firmenwert, Sachanlagen kleiner
  const lo = R.foundingInvest({ eq: 10e6, nwc: 4e6, U, C, sector: 'industry' });
  assert.equal(lo.gw, 0);
  assert.ok(lo.av < R.mid(br.avK) * U && lo.av > 0);
  // alte Form (Zahl) unverändert: kein Firmenwert
  assert.equal(R.foundingInvest(30e6, 4e6).gw ?? 0, 0);
  for (const [sec, b] of Object.entries(R.BRANCH)) {
    for (const k of ['avK', 'capexK', 'energyK', 'persK', 'eqK']) assert.ok(Array.isArray(b[k]) && b[k][0] <= b[k][1], `${sec}.${k}`);
    assert.ok(b.cashMin >= 0, `${sec}.cashMin`);
  }
  assert.equal(R.bandOf('industry', 'persK', 0.3), 'im');
  assert.equal(R.bandOf('industry', 'persK', 0.1), 'unter');
  assert.equal(R.bandOf('industry', 'persK', 0.5), 'ueber');
});

test('Gründung als Übernahme: Größenordnungen je Branche im Band, Firmenwert ohne Abschreibung, Mindestkasse', async () => {
  const SECT = [['Kiesel Werke', 'industry', 'niedrig', 50_000], ['Lindgrund Software', 'tech', 'niedrig', 50_000], ['Moorfeld Waren', 'consumer', 'mittel', 50_000],
    ['Sandkuhl Logistik', 'logistics', 'mittel', 50_000], ['Ulmenhof Pharma', 'pharma', 'niedrig', 50_000], ['Weidenau Stoffe', 'materials', 'mittel', 50_000]];
  const { g, firms } = await setup(true, SECT, { seed: 7 });
  for (const { pf } of firms) {
    const a = pf.acc, br = R.BRANCH[pf.sector];
    assert.ok(a.p6 && a.p6.from === 'gruendung' && a.open?.takeover, `${pf.symbol}: Paket 6 ab Gründung`);
    const p = R.planGuv(a.drv), U = p.U * 4;
    const av = (a.bal.AV_SACH ?? 0) / U;
    assert.ok(av >= br.avK[0] - 1e-9 && av <= br.avK[1] + 1e-9, `${pf.symbol} ${pf.sector}: Sachanlagen ${av.toFixed(3)} je Umsatz im Band ${br.avK}`);
    const pers = (p.PERS * 4) / U, ener = (p.ENER * 4) / U;
    assert.ok(pers >= br.persK[0] * 0.9 && pers <= br.persK[1] * 1.1, `${pf.symbol}: Personal ${pers.toFixed(3)} im Band ${br.persK}`);
    assert.ok(ener >= br.energyK[0] * 0.9 && ener <= br.energyK[1] * 1.1, `${pf.symbol}: Energie ${ener.toFixed(4)} im Band ${br.energyK}`);
    const gw = GW(a);
    assert.ok(gw.length === 1 && gw[0].konto === 'AV_IMM' && gw[0].rate === 0, `${pf.symbol}: ein Firmenwert, Rate 0`);
    assert.ok(Math.abs((a.open.gw ?? 0) - gw[0].book) < 1, 'Firmenwert in der Eröffnung');
    assert.ok((a.bal.KASSE ?? 0) >= ACC.view(g.firm, pf).liq.p6.minCash * 0.95, `${pf.symbol}: Kasse etwa die Mindestkasse`);
    assert.deepEqual(ACC.checkFirm(pf, g.firm.stockOf(pf)), []);
  }
  const gw0 = new Map(firms.map(({ pf }) => [pf.id, GW(pf.acc)[0].book]));
  day(g, 2 * qd() + 2, daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  for (const { pf } of firms) {
    const a = pf.acc, br = R.BRANCH[pf.sector];
    assert.ok(Math.abs(GW(a)[0].book - gw0.get(pf.id)) < 1, `${pf.symbol}: Firmenwert nicht abgeschrieben`);
    const m = ACC.magOf(a);
    assert.ok(m && m.from >= 2, 'Größenordnungen aus den Berichten');
    const row = (id) => m.rows.find((r) => r.id === id);
    assert.equal(row('persK').band, 'im', `${pf.symbol}: Personal wie die Branche (${row('persK').v})`);
    assert.ok(row('avK').v <= br.avK[1] * 1.25, `${pf.symbol}: Sachanlagen ${row('avK').v} nicht aufgebläht`);
    assert.ok(m.cashDays >= br.cashMin * 0.8, `${pf.symbol}: Kasse ${m.cashDays} Tage gegen ${br.cashMin}`);
    const r = a.hist.at(-1);
    assert.ok(Number.isFinite(r.afaS) && r.afaS >= 0 && Number.isFinite(r.capS), 'Abschreibung und Investition auf Sachanlagen im Bericht');
  }
  done();
});

test('Börsengang: Erlös bleibt als Reserve in der Kasse und bezahlt keine Erweiterung', async () => {
  const { g, firms } = await setup(true, [['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 11 });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  const k0 = firms[0].pf.acc.bal.KASSE ?? 0;
  await list(g, firms[0], inv);
  const a = firms[0].pf.acc;
  assert.ok(a.p6.ipo && a.p6.ipo.proceeds > 0, 'Erlös vermerkt');
  assert.ok(a.p6.res > 0 && a.p6.res <= a.p6.ipo.proceeds + 1, 'Reserve aus dem Erlös');
  assert.ok((a.bal.KASSE ?? 0) > k0, 'Kasse gestiegen');
  const av0 = a.bal.AV_SACH ?? 0, U = (a.plan?.U ?? 0) * 4;
  day(g, qd() + 1, daily);
  assert.ok((a.bal.AV_SACH ?? 0) <= Math.max(av0 * 1.3, R.BRANCH.industry.avK[1] * U * 1.3), `Sachanlagen ${a.bal.AV_SACH} nach dem Börsengang nicht aus der Reserve aufgebläht (${av0})`);
  const v = ACC.view(g.firm, firms[0].pf).liq.p6;
  assert.ok(v.minCash > 0 && v.res >= 0 && v.minDays === R.BRANCH.industry.cashMin, 'Ansicht: Mindestkasse und Reserve');
  done();
});

test('Dividende aus Kreditlinie: Anteil, den die Linie tragen müsste', async () => {
  const { g, firms } = await setup(true, [['Kiesel Werke', 'industry', 'niedrig', 30_000]], { seed: 5 });
  day(g, qd() + 2, daily);
  const pf = firms[0].pf, a = pf.acc;
  const free = Math.max(0, (a.bal.KASSE ?? 0) - ACC.view(g.firm, pf).liq.p6.minCash);
  assert.equal(ACC.divRcfOf(pf, free * 0.5), 0, 'aus freier Kasse: keine Warnung');
  const x = ACC.divRcfOf(pf, free + 1e6);
  assert.ok(Math.abs(x - 1e6) <= 2, `über der freien Kasse: ${x}`);
  ACC.declareDividend(a, free + 2e6, { day: g.day });
  const v = ACC.view(g.firm, pf).liq.p6;
  assert.ok(v.div && Math.abs(v.div.rcf - 2e6) <= 2, 'erklärte Dividende über der freien Kasse');
  ACC.onExDiv(g.firm, pf);
  assert.ok(a.p6.divRcf && Math.abs(a.p6.divRcf.rcf - 2e6) <= 2, 'gezahlte Dividende aus der Linie vermerkt');
  assert.deepEqual(ACC.checkFirm(pf, g.firm.stockOf(pf)), []);
  done();
});

test('Umstieg bestehender Firmen ohne Sprung (Wert, Konsens, Buchwert, Note, Abschreibung), Rückweg', async () => {
  const { g, firms } = await setup(false, [['Kiesel Werke', 'industry', 'niedrig', 50_000], ['Lindgrund Software', 'tech', 'mittel', 50_000], ['Tannweg Energie', 'energy', 'hoch', 40_000]], { seed: 13 });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  day(g, 2 * qd() + 1, daily);
  await list(g, firms[0], inv);
  day(g, Math.max(1, g.firm.stockOf(firms[0].pf).fund.nextEarningsDay - g.day - 4), daily);
  for (const { pf } of firms) assert.ok(pf.acc.p5 && !pf.acc.p6, `${pf.symbol}: Stufe 5 ohne Paket 6`);
  const before = new Map();
  for (const pf of g.firm.active()) before.set(pf.id, { pr: probe(g, g.firm.stockOf(pf)), afa: afaOf(pf.acc), av: pf.acc.bal.AV_SACH ?? 0, cash: pf.acc.bal.KASSE ?? 0 });
  settings.game.firmAcc6 = true;
  ACC.ensureAll(g.firm);
  let moved = 0;
  for (const pf of g.firm.active()) {
    const s = g.firm.stockOf(pf), x = before.get(pf.id), a = pf.acc;
    assert.ok(a.p6 && a.p6.from === 'umstellung' && !a.e6fail, `${pf.symbol}: umgestellt (${a.e6fail?.why ?? ''})`);
    same(x.pr, probe(g, s), pf.symbol);
    assert.ok(Math.abs(afaOf(a) - x.afa) <= 1e-6 * Math.max(1, x.afa), `${pf.symbol}: Abschreibung unverändert`);
    assert.equal(a.bal.KASSE ?? 0, x.cash, 'Kasse unberührt');
    const hi = R.BRANCH[pf.sector].avK[1] * (a.plan.U * 4);
    assert.ok((a.bal.AV_SACH ?? 0) <= Math.max(hi, x.av) + 1, 'Sachanlagen höchstens bis zum Band');
    if (x.av > hi + 1) { moved++; assert.ok(Math.abs((a.bal.AV_SACH ?? 0) - hi) < 1, `${pf.symbol}: Überhang umgegliedert`); }
    assert.deepEqual(ACC.checkFirm(pf, s), []);
  }
  assert.ok(moved >= 1, 'mindestens eine Firma hatte Sachanlagen über dem Band');
  assert.ok(g.firm.log.some((e) => /Paket 6: .* umgestellt/.test(e.text)), 'Meldung an die Spielleitung');
  day(g, qd() + 2, daily);
  CHECKS.find((c) => c.name === 'Buchhaltung der Spielerfirmen').run(g, null, 'Test');
  // Rückweg: nichts springt
  const back = new Map();
  for (const pf of g.firm.active()) back.set(pf.id, probe(g, g.firm.stockOf(pf)));
  settings.game.firmAcc6 = false;
  ACC.ensureAll(g.firm);
  for (const pf of g.firm.active()) {
    assert.ok(!pf.acc.p6 && pf.acc.e6?.back != null, `${pf.symbol}: Paket 6 zurückgenommen`);
    same(back.get(pf.id), probe(g, g.firm.stockOf(pf)), `${pf.symbol} zurück`);
  }
  day(g, qd(), daily);
  done();
});

test('Computerfirmen bitgleich: Paket 6 aus und an ändert keine Computerfirma', async () => {
  const run = async (p6) => {
    const { g } = await setup(p6, [['Tannweg Energie', 'energy', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], { seed: 99 });
    day(g, 3 * qd(), daily);
    const out = {};
    for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    const firms = g.firm.active().map((pf) => ({ p6: !!pf.acc?.p6 }));
    done();
    return { out, firms };
  };
  const A = await run(false), B = await run(true);
  assert.ok(Object.keys(A.out).length > 10);
  for (const k of Object.keys(A.out)) assert.equal(B.out[k], A.out[k], `${k} weicht ab`);
  assert.ok(B.firms.every((x) => x.p6) && A.firms.every((x) => !x.p6), 'Paket 6 nur im zweiten Lauf');
});
