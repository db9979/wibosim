// Euro-Werte in der Firmenansicht (nur Anzeige): Gewinnniveau in € (levelE), Wirkung der Vorstandshebel in €
// (boardFx, gleiche Formeln wie decide), eine Umsatzquelle für alle Reiter (revenueOf), Kassenbrücke mit
// Kredit getrennt von Investitionen, Umsatz auf 0,1 Mio. genau, Amortisation über zehn Jahre „rechnet sich nicht“.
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
const C = await import('./firmops.js');
const D = await import('./firmdepth.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmeuro-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let no = 0;
const NAMES = ['Birkengrund', 'Kressenau', 'Lerchenfeld', 'Rautenbach', 'Salbeihof', 'Thymianweg'];
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[no++ % NAMES.length];
  const p = await player(g, `Chef${n}${no}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
function toReport(g, pf) {
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
}

test('Ansicht: Gewinnniveau in € (levelE = qE) und Vorstandswirkung nur für den Gründer', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  const v = g.firm.view(p).firm;
  assert.equal(v.levelE, Math.round(C.qE(s)));
  assert.ok(v.levelE > 0);
  const fx = v.board.fx;
  assert.ok(fx && fx.E === v.levelE, 'Gründer sieht die Wirkung in €');
  assert.equal(fx.fx['price:premium'].lvl, 0, 'unveränderter Hebel: keine Wirkung');
  assert.equal(fx.fx['price:premium'].once, 0);
  assert.ok(fx.fx['price:masse'].once < 0, 'Umbau kostet einmalig');
  for (const k of Object.keys(fx.fx)) for (const x of Object.values(fx.fx[k])) assert.ok(Number.isFinite(x), `${k}: endliche Werte`);
  const q = await player(g, 'Zaungast');
  const o = g.firm.view(q).firms?.find?.((x) => x.id === pf.id);
  assert.ok(!o || !o.board?.fx, 'Fremde sehen keine Vorstandswirkung');
});

test('Vorstand: angekündigte Kreditaufnahme in € entspricht der Bilanz nach dem Beschluss', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  toReport(g, pf);
  const b = s.fund.bs;
  assert.ok(b && !b.bank);
  const before = b.debt;
  const o = g.firm.boardFx(pf).fx['debt:hoch'];
  assert.ok(Number.isFinite(o.credit) && Number.isFinite(o.int) && Number.isFinite(o.debtAfter));
  g.firm.decide(p, { debt: 'hoch' });
  assert.ok(Math.abs(s.fund.bs.debt - o.debtAfter) <= 1, `Schulden ${s.fund.bs.debt} statt ${o.debtAfter}`);
  assert.ok(Math.abs(s.fund.bs.debt - before - o.credit) <= 1, 'Kreditaufnahme wie angekündigt');
  assert.equal(o.int, Math.round((o.credit * (b.kd ?? 0.035)) / 4), 'Zinsen je Quartal');
});

test('Umsatz: eine Quelle – letztes Quartal und Summe der letzten vier Quartale, ohne Zahlen erwartet', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { pf, s } = await startup(g);
  const saved = s.fund.quarters;
  s.fund.quarters = [];
  const e = C.revenueOf(s);
  assert.equal(e.n, 0);
  assert.ok(e.est && e.q > 0 && e.year === e.q * 4, 'ohne Zahlen: erwartet, × 4');
  s.fund.quarters = [{ revenue: 1.2 }, { revenue: 1.4 }];
  const h = C.revenueOf(s);
  assert.deepEqual(h, { q: 1_400_000, year: 5_200_000, n: 2, est: true }, 'zwei Quartale: hochgerechnet');
  s.fund.quarters = [{ revenue: 9 }, { revenue: 1 }, { revenue: 1.5 }, { revenue: 2 }, { revenue: 2.5 }];
  assert.deepEqual(C.revenueOf(s), { q: 2_500_000, year: 7_000_000, n: 4, est: false }, 'nur die letzten vier');
  s.fund.quarters = saved;
  toReport(g, pf);
  for (const q of s.fund.quarters) assert.equal(Math.round(q.revenue * 10) / 10, q.revenue, 'Umsatz auf 0,1 Mio. genau');
});

test('Kassenbrücke: Kreditaufnahme getrennt vom Rest, Anfang + Posten + Kredit + Investitionen = Stand', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  toReport(g, pf);
  toReport(g, pf);
  const c = g.firm.view(p).firm.info.cash;
  assert.ok(c && Number.isFinite(c.rest));
  if (c.since != null && Number.isFinite(c.credit)) {
    assert.equal(c.credit + c.invest, c.rest, 'Rest = Kredit + Investitionen');
    assert.equal(c.since + c.rows.reduce((a, r) => a + r.v, 0) + c.credit + c.invest, c.now);
  }
  const k = pf.cashFlow;
  assert.ok(Number.isFinite(k.debt0), 'Schuldenstand zum Anfang gemerkt');
});

test('Produkte und Personal: Beitrag in €, Bewerber rechnen sich höchstens über zehn Jahre, Wirkung in €', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  const E = C.qE(s);
  const v = D.view(g.firm, pf, p);
  for (const x of v.products) {
    assert.ok(Number.isFinite(x.eur) && Number.isFinite(x.eurPeak));
    assert.ok(Math.abs(x.eurPeak - Math.round(x.peak * (pf.products.find((y) => y.id === x.id).u?.E0 ?? E))) <= 1);
  }
  for (const c of v.cands ?? []) {
    if (c.payback != null) assert.ok(c.payback <= 40 && !c.noPay);
    else assert.equal(c.noPay, true);
    if (c.role !== 'technik') assert.match(c.effect, /Gewinn \+.+ je Quartal/);
  }
  if (v.pay?.staff?.employees) assert.equal(v.pay.staff.lohnQ, Math.round(v.pay.staff.employees * v.pay.staff.lohnKopf + Math.max(0, v.pay.staff.extra ?? 0)));
});
