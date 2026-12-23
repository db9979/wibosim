// Eine Zahl je Größe (firmzahl.js, Expertenrunde „Meine Firma“ Paket 1): Kopf, Quartalszahlen, Gewinnbrücke und GuV zeigen
// für dasselbe Quartal dieselbe Zahl (berichtet, bereinigt, Sondereffekte); eine Kopfzahl der Mitarbeitenden in Kopf,
// Team, Gehältern, Euro-Treibern und öffentlicher Ansicht; keine rohen Kennungen als Umsatzlinie; Produkttext passend
// zum Namen; eine Formel für die Verwässerung in Anzeige und Beschluss.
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
const Z = await import('./firmzahl.js');
const M = await import('./firmmodel.js');
const { prodArt } = await import('./offtext/corpus/d-firma/betrieb.js');
const { setUidSource } = await import('./util.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0, firmMaxPerSeason: 10 });
settings.news.enabled = false;

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const realNow = Date.now;
const clock = { t: 0 };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 60_000; g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };

test('quarterFig: berichtet = GuV mit Hauptbuch, sonst bereinigt plus Buchungen; Sondereffekte = berichtet − bereinigt', () => {
  const a = Z.quarterFig({ ni: 2_387_500, sp: -3_072_280, revenue: 32.2, revLed: 34.6 }, 2_914_286);
  assert.equal(a.rep, 2_387_500);
  assert.equal(a.adj, 2_914_286);
  assert.equal(a.sp, a.rep - a.adj);
  assert.equal(a.bk, -3_072_280);
  assert.equal(a.ledger, true);
  assert.deepEqual([a.rev, a.revLed], [32.2, 34.6]);
  const b = Z.quarterFig({ sp: -100_000, revenue: 5 }, 1_000_000);
  assert.equal(b.ledger, false);
  assert.equal(b.rep, 900_000);
  assert.equal(b.sp, -100_000);
});

test('bridgeView: vom berichteten Ergebnis zum berichteten Ergebnis, die Teile ergeben genau die Veränderung', () => {
  const qs = new Map([['Q4/1', { label: 'Q4/1', ni: 2_228_094 }], ['Q1/2', { label: 'Q1/2', ni: 2_387_500 }]]);
  const x = {
    label: 'Q1/2', prevLabel: 'Q4/1', from: 2_822_786, to: -157_994, op: 2_914_286, prevOp: 2_914_286, special: -3_072_280, prevSpecial: -91_500,
    bk: { krisen: -2_331_420, partner: -349_740, kunden: -50_000 }, prevBk: { partner: -91_500 },
    rows: [{ k: 'markt', label: 'Grundgeschäft und Markt', v: 9157 }, { k: 'krisen', label: 'Krisen', v: -2_331_420 }, { k: 'partner', label: 'Lieferverträge und Joint Ventures', v: -258_240 }, { k: 'kunden', label: 'Großkunden', v: -57_648 }],
  };
  const v = Z.bridgeView(x, qs, { krisen: 'Krisen', partner: 'Lieferverträge und Joint Ventures', kunden: 'Großkunden' });
  assert.equal(v.ledger, true);
  assert.equal(v.from, 2_228_094);
  assert.equal(v.to, 2_387_500);
  assert.equal(v.from + v.rows.reduce((a, r) => a + r.v, 0), v.to, 'Teile ergeben die Veränderung');
  assert.equal(v.special, v.to - x.op, 'Sondereffekte = berichtet − bereinigt');
  assert.equal(v.prevSpecial, v.from - x.prevOp);
  // Buchungen der Steuerung stehen getrennt, mit Bezeichnung (nie der Schlüssel)
  assert.equal(v.book, -3_072_280);
  assert.deepEqual(v.bookRows.map((r) => r.label), ['Krisen', 'Lieferverträge und Joint Ventures', 'Großkunden']);
  // die Zeilen des bereinigten Ergebnisses enthalten keine Buchungen mehr: Krisen fallen weg, Großkunden nur der Gewinnniveau-Teil
  assert.equal(v.rows.find((r) => r.k === 'krisen'), undefined);
  assert.equal(v.rows.find((r) => r.k === 'kunden').v, -7648);
  // ohne Hauptbuch bleibt die Brücke, wie sie war
  const old = Z.bridgeView(x, new Map(), {});
  assert.equal(old.ledger, false);
  assert.equal(old.to, -157_994);
  // öffentlich grob: Grundgeschäft (bereinigt) und Sondereffekte, dieselben Endpunkte
  const c = Z.coarseView(v);
  assert.deepEqual([c.from, c.to], [v.from, v.to]);
  assert.equal(c.from + c.rows.reduce((a, r) => a + r.v, 0), c.to);
});

test('lineLabel und prodArt: keine rohen Kennungen, Produktart passend zum Namen', () => {
  const pf = { products: [{ id: 'a1', name: 'Stahlgetriebe' }], prodOld: [{ id: 'b2', name: 'Altgerät' }] };
  assert.equal(Z.lineLabel(pf, 'p_a1', 'p_a1'), 'Produkt Stahlgetriebe');
  assert.equal(Z.lineLabel(pf, 'p_b2', 'p_b2'), 'Produkt Altgerät');
  assert.equal(Z.lineLabel(pf, 'p_zz', 'p_zz'), 'Früheres Produkt');
  assert.equal(Z.lineLabel(pf, 'base', 'Stammgeschäft'), 'Stammgeschäft');
  const ind = ['m:Industrieroboter', 'n:Getriebe', 'f:Fertigungsanlage', 'f:Pumpe'];
  assert.equal(prodArt('Stahlgetriebe', ind), 'n:Getriebe');
  assert.equal(prodArt('Stahlroboter', ind), 'm:Industrieroboter');
  assert.equal(prodArt('Fadensensor', ind), 'n:Produkt');
});

test('Verwässerung: eine Formel für Anzeige und Beschluss (10 % neue Aktien: rein rechnerisch −9,1 %)', () => {
  const x = M.capIncreaseFx(0.1, { shares: 1_000_000, price: 10 });
  assert.equal(x.plain, -0.0909);
  assert.equal(x.factor, (1 + 0.1 * (1 - M.CI_DISC)) / 1.1);
  assert.equal(x.dil, Math.round((x.factor - 1) * 1e4) / 1e4);
  assert.equal(x.proceeds, Math.round(1_000_000 * 0.1 * 10 * (1 - M.CI_DISC)));
  assert.ok(x.dil < 0 && x.dil > x.plain, 'die Gewinnerwartung sinkt weniger als rein rechnerisch');
});

test('Spielerfirma Stufe 4: Kopf, Quartalszahlen, Gewinnbrücke und GuV gleich; eine Kopfzahl; Kapitalerhöhung wie angezeigt', async () => {
  Math.random = rng(4242);
  clock.t = Date.UTC(2026, 0, 5, 6, 0, 0);
  Date.now = () => clock.t;
  let u = 0;
  setUidSource((n) => { const b = Buffer.alloc(n); for (let i = 0; i < n; i++) b[i] = (u++ * 37 + 11) & 255; return b; });
  settings.game.firmAcc = 4;
  try {
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-zahl-'))) });
    const p = (await g.register({ name: 'Zahlwerk', password: 'geheim123' })).player;
    p.xp = 5000; p.cash = 500_000;
    g.firm.found(p, { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen Antriebe und Steuerungen für Maschinen in Wiborien.', capital: 40_000, name: 'Zahlwerk Antriebe', sector: 'industry', levers: { price: 'masse', invest: 'normal', focus: 'ausgewogen', debt: 'mittel' } });
    const pf = g.firm.firmOf(p.id);
    const qd = settings.game.quarterDays;
    day(g, qd + 1);
    try { g.firm.project(p, { op: 'start', size: 'klein' }); } catch { /* Budget: egal */ }
    day(g, 2 * qd);
    const f = g.firm.view(p).firm;
    assert.ok(f.quarters.length >= 2, 'mindestens zwei Berichte');
    const a = f.quarters.at(-1);
    assert.equal(a.ledger, true, 'Stufe 4 berichtet aus dem Hauptbuch');
    // Kopf (profit) = GuV berichtet; bereinigt = GuV bereinigt; Sondereffekte = Differenz
    assert.equal(f.acc.guv.last.label, a.label);
    assert.equal(a.profit, f.acc.guv.last.g.ni);
    assert.equal(a.op, f.acc.guv.last.adj);
    assert.equal(a.spx, a.profit - a.op);
    // Gewinnbrücke endet beim Kopf und beginnt beim Vorquartal
    const b = f.info.bridge[0];
    assert.equal(b.label, a.label);
    assert.equal(b.to, a.profit);
    assert.equal(b.from, f.quarters.at(-2).profit);
    assert.equal(b.special, a.spx);
    assert.equal(b.from + b.rows.reduce((t, r) => t + r.v, 0), b.to);
    // Umsatz: Bericht und Hauptbuch je mit eigenem Begriff
    assert.equal(a.revLed, Math.round(f.acc.guv.last.g.ERL / 1e5) / 10);
    // eine Kopfzahl
    const N = f.acc.drivers.pers.N;
    assert.ok(N > 0);
    assert.equal(f.employees, N);
    assert.equal(f.ctl.staff.employees, N);
    assert.equal(f.depth.pay.staff.employees, N);
    assert.equal(f.depth.pay.staff.lohnEst, false, 'Lohnsumme aus dem Hauptbuch, keine Schätzung');
    assert.equal(g.firm.publicInfo(pf.symbol, null).head.employees, N);
    // keine rohen Kennungen als Umsatzlinie
    for (const l of f.acc.guv.s4?.lines ?? []) assert.ok(!/^p_/.test(l.label), l.label);
    // Kapitalerhöhung: Vorschau (Vorstandssitzung) und Beschluss mit derselben Formel
    const s = g.firm.stockOf(pf);
    const fx = M.capIncreaseFx(M.CI_K, { shares: s.shares, price: s.last });
    const c0 = s.fund.consensus;
    g.firm.capIncrease(pf, s, M.CI_K);
    assert.ok(Math.abs(s.fund.consensus - Math.round(c0 * fx.factor * 1e4) / 1e4) < 1e-9, 'Konsens je Aktie wie angezeigt');
  } finally {
    setUidSource(null); Date.now = realNow; settings.game.firmAcc = 0;
  }
});
