// Buchhaltung der Spielerfirmen, Paket 7 (firmacc.js impair6/resRelease, accrules.WM_RULE/impairOf, docs/FIRMA-BUCHHALTUNG.md
// Abschnitt 22): Werthaltigkeitstest des Firmenwerts aus der Übernahme (einmal je Geschäftsjahr und bei Anlass, nie eine
// Zuschreibung, kostet kein Geld und keine Steuer, Gewinnbrücke) und Freigabe der Reserve aus dem Börsengang.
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
const { bridgeView } = await import('./firmzahl.js');
const { setUidSource } = await import('./util.js');
const M = await import('./firmmodel.js');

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

async function setup(found, { seed = 4711, wm = true } = {}) {
  Math.random = rng(seed);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  Object.assign(settings.game, { firmAcc: 5, firmAcc4b: true, firmAcc6: true, firmAccWm: wm, firmScStage: 2 });
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc8-'))) });
  const out = [];
  for (const [i, [name, sector, debt, capital]] of found.entries()) {
    const p = (await g.register({ name: `Gruender${i}w`, password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { ...FOUND, capital: capital ?? 25_000, name, sector, levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt } });
    out.push({ p, pf: g.firm.firmOf(p.id) });
  }
  return { g, firms: out };
}
function done() { setUidSource(null); Date.now = realNow; Object.assign(settings.game, { firmAcc: 0, firmAcc4b: false, firmAcc6: false, firmAccWm: true, firmScStage: 0, firmIpoMinRevenue: 2 }); }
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

test('Regel: Abschreibung nur über der Wesentlichkeit, höchstens der Firmenwert, nie negativ', () => {
  assert.equal(R.impairOf({ book: 100, rec: 98, gw: 50 }), 0, 'unter der Wesentlichkeit');
  assert.equal(R.impairOf({ book: 100, rec: 80, gw: 50 }), 20);
  assert.equal(R.impairOf({ book: 100, rec: 20, gw: 50 }), 50, 'höchstens der Firmenwert');
  assert.equal(R.impairOf({ book: 100, rec: -30, gw: 500 }), 100, 'erzielbarer Betrag nie unter null');
  assert.equal(R.impairOf({ book: 100, rec: 150, gw: 50 }), 0, 'keine Zuschreibung');
  assert.equal(R.impairOf({ book: 100, rec: 50, gw: 0 }), 0, 'ohne Firmenwert nichts');
  assert.equal(R.impairOf({ book: -5, rec: 1, gw: 10 }), 0);
});

test('Werthaltigkeitstest: Einbruch des Werts schreibt den Firmenwert ab – ohne Geld und ohne Steuer, mit Brücke', async () => {
  // gleicher Lauf mit und ohne Test bis zum ersten Abschluss mit Wertminderung: Kasse und Steuern dort gleich
  const run = async (wm, stopAt = null) => {
    const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 21, wm });
    const k = [1];
    squeeze(g, k);
    const pf = firms[0].pf, s = g.firm.stockOf(pf), a = pf.acc;
    day(g, qd() + 1, daily);
    const gw0 = ACC.gwOf(a);
    k[0] = 0.25;   // Wert der Firma fällt auf ein Viertel
    for (let i = 0; i < 2 * qd(); i++) {
      day(g, 1, daily);
      if (stopAt != null ? g.day >= stopAt : a.p6.wm) break;
    }
    return { g, pf, s, a, gw0, day: g.day, cash: a.bal.KASSE ?? 0, lossCf: a.tax.lossCf };
  };
  const B = await run(true);
  const { a, s, gw0, pf } = B;
  assert.ok(gw0 > 0, 'Firmenwert aus der Übernahme');
  assert.ok(a.p6.wm?.sum > 1, 'Wertminderung gebucht');
  const h = a.p6.wm.hist[0];
  assert.ok(['wert', 'jahr', 'verluste'].includes(h.why), h.why);
  assert.ok(Math.abs(h.x - Math.min(h.gw, h.book - Math.max(0, h.rec))) <= 2, `Betrag ${h.x}: Buchwert ${h.book} über erzielbarem Betrag ${h.rec}`);
  assert.ok(Math.abs(ACC.gwOf(a) - (gw0 - a.p6.wm.sum)) <= 2, 'Firmenwert im Anlagenspiegel gemindert');
  const v = ACC.view(B.g.firm, pf);
  assert.ok(v.wm && v.wm.sum === a.p6.wm.sum && v.wm.hist.length >= 1, 'Ansicht: Werthaltigkeitstest');
  // Quartal mit der Wertminderung: eigene Zeile der Gewinnbrücke (berichtetes Ergebnis)
  const q = s.fund.quarters.at(-1);
  assert.ok(Math.abs((q.wm ?? 0) - h.x) <= 1, 'Quartal trägt die Wertminderung');
  const br = bridgeView(pf.bridge.hist[0], new Map(s.fund.quarters.map((x) => [x.label, x])));
  assert.ok(br.rows.some((r) => r.k === 'wertminderung' && Math.abs(r.v + h.x) <= 1), JSON.stringify(br.rows));
  // Paket 8: Lobbykosten am Eigenkapital vor der Wertminderung (der Rahmen der Kreditlinie folgt dem gebuchten Eigenkapital)
  const bs = s.fund.bs;
  assert.ok(Math.abs((bs.wmAdd ?? 0) - a.p6.wm.sum) <= 2, 'Wertminderung an der Bilanz vermerkt');
  assert.ok(Math.abs(M.lobbyCostOf(bs) - M.LOBBY_COST * Math.max(0, bs.eq + bs.wmAdd)) <= 1e-6);
  assert.ok(M.lobbyCostOf(bs) > M.LOBBY_COST * Math.max(0, bs.eq), 'Lobbyarbeit wird durch die Abschreibung nicht billiger');
  assert.equal(M.lobbyCostOf({ eq: 1e6 }), M.LOBBY_COST * 1e6, 'ohne Wertminderung wie bisher');
  assert.equal(M.lobbyCostOf({ eq: -5 }), 0);
  done();
  const A = await run(false, B.day);
  assert.ok(!A.a.p6.wm, 'ohne Schalter keine Wertminderung');
  done();
  assert.equal(A.day, B.day);
  assert.ok(Math.abs(A.cash - B.cash) <= 1, `Kasse ${A.cash} / ${B.cash}: die Buchung kostet kein Geld`);
  assert.ok(Math.abs(A.lossCf - B.lossCf) <= 1, `Verlustvortrag ${A.lossCf} / ${B.lossCf}: keine Steuerwirkung`);
});

test('Keine Zuschreibung: Erholung des Werts lässt den geminderten Firmenwert stehen', async () => {
  const { g, firms } = await setup([['Weidenau Stoffe', 'materials', 'mittel', 35_000]], { seed: 8 });
  const k = [1];
  squeeze(g, k);
  const a = firms[0].pf.acc;
  day(g, qd() + 1, daily);
  k[0] = 0.2;
  day(g, 2 * qd(), daily);
  assert.ok(a.p6.wm?.sum > 0, 'abgeschrieben');
  const gw1 = ACC.gwOf(a);
  k[0] = 3;
  day(g, 4 * qd(), daily);
  assert.ok(ACC.gwOf(a) <= gw1 + 1e-6, `Firmenwert ${ACC.gwOf(a)} nicht über ${gw1}`);
  assert.ok(a.p6.wt?.last, 'weiter getestet');
  done();
});

test('Computerfirmen bitgleich: Werthaltigkeitstest aus und an', async () => {
  const run = async (wm) => {
    const { g } = await setup([['Tannweg Energie', 'energy', 'mittel', 60_000], ['Weidenau Stoffe', 'materials', 'hoch', 35_000]], { seed: 99, wm });
    day(g, 5 * qd(), daily);
    const out = {};
    for (const s of g.stocks.values()) if (!s.firm) out[s.symbol] = JSON.stringify({ last: s.last, fv: s.fv ?? null, fund: s.fund ?? null });
    done();
    return out;
  };
  const A = await run(false), B = await run(true);
  assert.ok(Object.keys(A).length > 10);
  for (const k of Object.keys(A)) assert.equal(B[k], A[k], `${k} weicht ab`);
});

test('Reserve aus dem Börsengang freigeben: Anteile, Ansicht, nur Gründer, nicht umkehrbar', async () => {
  const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 11 });
  const inv = (await g.register({ name: 'Zeichnerin', password: 'geheim123' })).player; inv.cash = 5_000_000;
  const x = firms[0], a = x.pf.acc;
  assert.throws(() => g.firm.resRelease(x.p, { share: 1 }), /Börsengang/);
  day(g, 2 * qd() + 1, daily);
  await list(g, x, inv);
  const res0 = a.p6.res, cash0 = a.bal.KASSE ?? 0;
  assert.ok(res0 > 0, 'Reserve aus dem Erlös');
  const v0 = ACC.view(g.firm, x.pf).liq.p6;
  assert.ok(v0.canRel && v0.relShares.includes(0.5) && !v0.rel);
  assert.throws(() => g.firm.resRelease(x.p, { share: 0.3 }), /Anteil/);
  assert.throws(() => g.firm.resRelease(inv, { share: 1 }));
  g.firm.resRelease(x.p, { share: 0.5 });
  assert.ok(Math.abs(a.p6.res - (res0 - Math.round(res0 * 0.5))) <= 1, 'Hälfte freigegeben');
  assert.equal(a.bal.KASSE ?? 0, cash0, 'Kasse unverändert – nur die Bindung fällt weg');
  const v1 = ACC.view(g.firm, x.pf).liq.p6;
  assert.ok(Math.abs(v1.over - v0.over - Math.round(res0 * 0.5)) <= 2, 'frei über Mindestkasse und Reserve');
  assert.ok(v1.rel?.sum > 0 && v1.rel.log.length === 1);
  assert.ok(x.pf.decisions.some((d) => /Reserve aus dem Börsengang freigegeben/.test(d.text)), 'Beschluss vermerkt');
  g.firm.resRelease(x.p, { share: 1 });
  assert.equal(a.p6.res, 0);
  assert.throws(() => g.firm.resRelease(x.p, { share: 1 }), /keine Reserve/);
  day(g, qd() + 1, daily);
  assert.equal(a.p6.res, 0, 'nicht umkehrbar');
  done();
});
