// Buchhaltung der Spielerfirmen, Paket 9 (firmacc.js viuFirm/impair6, accrules.VIU_RULE/viuOf, docs/FIRMA-BUCHHALTUNG.md
// Abschnitt 24): Nutzungswert im Werthaltigkeitstest des Firmenwerts – Barwert der erwarteten Gewinne über fünf Jahre ohne
// den Aufschlag der eigenen Prognose, gekürzt nach verfehlten Erwartungen, höchstens das 1,5-Fache des Werts der Firma.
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

async function setup(found, { seed = 4711, wm = true } = {}) {
  Math.random = rng(seed);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  Object.assign(settings.game, { firmAcc: 5, firmAcc4b: true, firmAcc6: true, firmAccWm: wm, firmScStage: 2 });
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-acc9-'))) });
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

test('Regel: Nutzungswert aus fünf Planjahren und Endwert zum üblichen KGV', () => {
  const close = (x, y, t = 1e-9) => assert.ok(Math.abs(x - y) <= t * Math.max(1, Math.abs(y)), `${x} statt ${y}`);
  close(R.viuOf({ E: 2, g: 0.03, pe: 15, gl: 0.03 }), 30);   // Wachstum wie langfristig: genau Gewinn × KGV
  assert.ok(R.viuOf({ E: 2, g: 0.05, pe: 15, gl: 0.03 }) > 30, 'mehr Wachstum in den Planjahren');
  assert.ok(R.viuOf({ E: 2, g: -0.04, pe: 15, gl: 0.03 }) < 30, 'Schrumpfen in den Planjahren');
  close(R.viuOf({ E: 2, g: 0.5, pe: 15, gl: 0.03 }), R.viuOf({ E: 2, g: R.VIU_RULE.gMax, pe: 15, gl: 0.03 }));   // Wachstum begrenzt
  assert.equal(R.viuOf({ E: 0, g: 0.03, pe: 15, gl: 0.03 }), 0);
  assert.equal(R.viuOf({ E: -3, g: 0.03, pe: 15, gl: 0.03 }), 0, 'Verlust: kein Nutzungswert');
  assert.equal(R.viuOf({ E: 2, g: 0.03, pe: 0, gl: 0.03 }), 0);
});

test('Nutzungswert der Firma: Prognose-Aufschlag zählt nicht, verfehlte Erwartungen und Verluste kürzen', () => {
  const stock = (o = {}) => ({ sector: 'industry', shares: 1e6, fund: { consensus: 1, gbias: 0, g: 0.03, quarters: [], ...o } });
  const v0 = ACC.viuFirm(stock()).v;
  assert.ok(v0 > 0);
  // geschönte Prognose: Konsens um den Aufschlag höher, der Nutzungswert bleibt
  assert.ok(Math.abs(ACC.viuFirm(stock({ consensus: 1.3, gbias: 0.3 })).v - v0) <= 1e-6 * v0, 'Prognose-Aufschlag zählt nicht');
  // Erwartung getroffen oder knapp verfehlt: keine Kürzung
  const met = [{ eps: 0.95, est: 1 }, { eps: 1, est: 1 }];
  assert.ok(Math.abs(ACC.viuFirm(stock({ quarters: met })).v - v0) <= 1e-6 * v0);
  // die Hälfte geliefert: Planung höchstens 25 % darüber
  const half = ACC.viuFirm(stock({ quarters: [{ eps: 0.5, est: 1 }, { eps: 0.5, est: 1 }] }));
  assert.ok(Math.abs(half.v - v0 * 0.5 * 1.25) <= 1e-6 * v0, `${half.v} statt ${v0 * 0.625}`);
  // Verluste: kein Nutzungswert
  assert.equal(ACC.viuFirm(stock({ quarters: [{ eps: -0.4, est: 1 }, { eps: -0.2, est: 1 }] })).v, 0);
  assert.equal(ACC.viuFirm(stock({ consensus: -1 })).v, 0);
});

test('Werthaltigkeitstest mit Nutzungswert: ein mäßiger Rückgang des Werts mindert den Firmenwert nicht, ohne Nutzungswert schon', async () => {
  const run = async (viu) => {
    settings.game.firmAccViu = viu;
    const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 21 });
    const k = [1];
    squeeze(g, k);
    const pf = firms[0].pf, a = pf.acc;
    day(g, 2, daily);
    k[0] = 0.75;   // Wert der Firma ein Viertel unter dem eigenen Ertragswert (Stimmung, nicht die Planung)
    for (let i = 0; i < 6 * qd() && a.p6.wt?.last?.why !== 'jahr'; i++) day(g, 1, daily);
    const t = a.p6.wt?.last;
    const v = ACC.view(g.firm, pf).wm;
    done();
    settings.game.firmAccViu = true;
    return { t, wm: a.p6.wm?.sum ?? 0, v };
  };
  const A = await run(true);
  assert.equal(A.t?.why, 'jahr', 'Test zum Jahresabschluss');
  assert.ok(A.t.viu > 0 && A.t.viu <= 1.5 * A.t.fv + 1, `Nutzungswert ${A.t.viu}, Wert ${A.t.fv}`);
  assert.ok(Math.max(A.t.fv, A.t.avg) < 0.95 * A.t.book, `Wert ${A.t.fv} / Mittel ${A.t.avg} unter dem Buchwert ${A.t.book}`);
  assert.ok(A.t.viu >= 0.95 * A.t.book, `Nutzungswert ${A.t.viu} trägt den Buchwert ${A.t.book}`);
  assert.equal(A.wm, 0, 'keine Wertminderung');
  assert.ok(A.v.viu && A.v.last.viu === A.t.viu, 'Ansicht zeigt den Nutzungswert');
  const B = await run(false);
  assert.equal(B.t?.why, 'jahr');
  assert.ok(B.wm > 0, 'ohne Nutzungswert abgeschrieben');
  assert.equal(B.v.viu, null);
});

test('Werthaltigkeitstest: eine Lücke nur zum Jahresabschluss wird zum Folgeabschluss nachgeprüft, nicht sofort abgeschrieben', async () => {
  settings.game.firmAccViu = false;
  const { g, firms } = await setup([['Kiesel Werke', 'industry', 'mittel', 40_000]], { seed: 21 });
  const k = [1.2];   // Reserve: der Wert nicht notierter Firmen schwankt (firmvalue.dayNoise), bis zum dritten Abschluss soll keine Lücke entstehen
  squeeze(g, k);
  const pf = firms[0].pf, a = pf.acc;
  // bis kurz vor den vierten Abschluss ohne Lücke, dann knapp zwei Drittel weniger Wert (das Mittel des Jahres sinkt erst damit
  // unter den Buchwert; zum Jahresabschluss zählt der Anlass „jahr“, nicht der Einbruch)
  for (let i = 0; i < 6 * qd() && (a.p6.wt?.h?.length ?? 0) < 3; i++) day(g, 1, daily);
  const h3 = a.p6.wt.h.at(-1);
  assert.ok(Math.max(h3.fv, h3.avg) >= (1 - R.WM_RULE.mat) * h3.book, `kein Abstand zum dritten Abschluss: ${JSON.stringify(h3)}`);
  k[0] = 0.35;
  for (let i = 0; i < 2 * qd() && a.p6.wt?.last?.why !== 'jahr'; i++) day(g, 1, daily);
  const t4 = a.p6.wt.last;
  assert.equal(t4?.why, 'jahr');
  assert.ok(Math.max(t4.fv, t4.avg) < (1 - R.WM_RULE.mat) * t4.book, `Lücke zum Jahresabschluss: ${JSON.stringify(t4)}`);
  assert.equal(t4.hold, true, 'vorgemerkt');
  assert.equal(a.p6.wm?.sum ?? 0, 0, 'noch keine Wertminderung');
  for (let i = 0; i < 2 * qd() && a.p6.wt?.last?.why === 'jahr'; i++) day(g, 1, daily);
  const t5 = a.p6.wt.last;
  done();
  settings.game.firmAccViu = true;
  assert.equal(t5?.why, 'folge', 'Nachprüfung zum Folgeabschluss');
  assert.ok(t5.wm > 0 && (a.p6.wm?.sum ?? 0) > 0, 'Lücke besteht weiter: Wertminderung');
});
