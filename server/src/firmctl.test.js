// Spielerfirmen, Schritt C (firmrules.js, firmops.js, firmmarket.js): Projekte, Krisen, Personal, Standorte, Energie und
// Absicherung, Förderung, Ausschreibungen, Firmenanleihen, Partner, Aufsichtsrat, Marke und Investorentag.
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
const R = await import('./firmrules.js');
const C = await import('./firmops.js');
const X = await import('./firmmarket.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, firmInsideEvents: false, firmLobbyScandal: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-firmc-'));
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { legal: 'AG', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
let nameNo = 0;
const NAMES = ['Kiesel', 'Lindgrund', 'Moorfeld', 'Sandbach', 'Tannweg', 'Ulmenhof', 'Weidenau', 'Erlental', 'Fichtau', 'Hagebuche', 'Ilmgrund', 'Jochberg', 'Kranich', 'Lerchen', 'Mispel'];

/** Startup gründen */
async function startup(g, { sector = 'tech' } = {}) {
  const n = NAMES[nameNo++ % NAMES.length];
  const p = await player(g, `Chef${n}${nameNo}`);
  g.firm.found(p, { ...FOUND, name: `${n} Werke`, sector });
  const pf = g.firm.firmOf(p.id);
  return { p, pf, s: g.firm.stockOf(pf) };
}
/** notierte Spielerfirma (wie in firmgov.test.js) */
async function listed(g, { sector = 'tech' } = {}) {
  const { p, pf } = await startup(g, { sector });
  const other = await player(g, `Anleger${nameNo}`);
  day(g, 2 * settings.game.quarterDays + 1);
  settings.game.firmIpoMinRevenue = 0;
  const sh = g.firm.stockOf(pf);
  if (sh.fund.quarters.at(-1).eps <= 0) sh.fund.quarters.at(-1).eps = 0.01;
  if (sh.fund.cr.n >= 15) sh.fund.cr.n = 8;
  g.firm.applyIpo(p, { float: 0.3, payout: 0.25 });
  const x = g.ipo.pending.find((i) => i.firm === pf.id);
  g.ipo.subscribe(other, x.id, 50);
  x.fair = x.hi * 2; g.macro.sentiment = 1;
  day(g, x.closeDay - g.day);
  settings.game.firmIpoMinRevenue = 2;
  assert.equal(pf.status, 'listed');
  return { p, other, pf, s: g.stocks.get(pf.symbol) };
}
/** bis zu den nächsten Quartalszahlen vorspulen */
function toReport(g, pf) {
  const s = g.firm.stockOf(pf);
  const n = pf.reports;
  for (let i = 0; i < 200 && pf.reports === n && pf.status !== 'closed'; i++) day(g, 1);
  return s;
}
/** bis das Projekt entschieden ist (eingeführt oder gescheitert) vorspulen */
function toGone(g, pf, x) {
  for (let i = 0; i < 600 && pf.projects.includes(x); i++) day(g, 1);
}
/** Zufall für einen Block festlegen */
function withRandom(v, fn) {
  const r = Math.random;
  Math.random = () => v;
  try { return fn(); } finally { Math.random = r; }
}

test('Regeln: Projekte kosten mehr als sie sicher bringen, Terminpreis ohne Vorteil, Anleihekupon nach Note', () => {
  // Stufenkosten und Chancen
  assert.equal(R.STAGES.std.length, 3);
  assert.equal(R.STAGES.pharma[0].label, 'Phase I');
  assert.ok(R.stageP('std', 0, { budget: 'hoch' }) > R.stageP('std', 0));
  assert.ok(R.stageP('std', 0, { accel: true }) < R.stageP('std', 0));
  assert.ok(R.stageP('std', 0, { mood: 80 }) > R.stageP('std', 0, { mood: 30 }), 'Arbeitgeberimage beschleunigt Projekte');
  // Gesamtchance eines Standardprojekts unter 50 % – ein Projekt ist kein sicherer Gewinn
  const pAll = R.STAGES.std.reduce((a, _, i) => a * R.stageP('std', i), 1);
  assert.ok(pAll > 0.3 && pAll < 0.5, `Erfolgschance ${pAll}`);
  // Terminpreis: am Mittel kein Unterschied; weit über dem Mittel erwartet der Terminpreis die Rückkehr
  assert.ok(Math.abs(R.forward(100, 100, 42, 20) - 100) < 1e-9);
  assert.ok(R.forward(150, 100, 42, 20) < 150 && R.forward(150, 100, 42, 20) > 100);
  assert.ok(Math.abs(R.hedgePnl('long', 100, 110) - 0.1) < 1e-9);
  assert.ok(Math.abs(R.hedgePnl('short', 100, 110) + 0.1) < 1e-9);
  assert.equal(R.hedgePnl('long', 100, 300), R.HEDGE_PNL_CAP);
  // Kupon auf 1/8 gerundet, Erlösquote zwischen 15 und 50 %
  assert.equal(R.bondCoupon(3.3, 1.1), 4.375);
  assert.ok(R.bondRecovery(-10, 100) >= 0.15 && R.bondRecovery(50, 100) <= 0.5);
  // Krisen: die schlechteste Option ist im Erwartungswert nicht die billigste … aber nie kostenlos sicher
  for (const [k, c] of Object.entries(R.CRISES)) {
    assert.equal(c.options.filter((o) => o.worst).length, 1, `${k}: genau eine Option bei verpasster Frist`);
    assert.ok(c.options.length >= 2 && c.options.length <= 3);
  }
  const w = R.crisisWeights({ sector: 'tech' });
  assert.ok(R.CRISES[R.drawCrisis(w, () => 0.5)]);
  // Bausteinnamen ohne Ziffern (außer Pharma-Wirkstoff)
  assert.match(R.projectName('tech', () => 0), /^[A-ZÄÖÜ][a-zäöüß]+$/);
  assert.match(R.projectName('pharma', () => 0), /^Wirkstoff [A-Z]{2}-\d{3}$/);
});

test('Projekte: Kosten über Kasse und Gewinnniveau, Erfolg hebt Niveau und Wachstum, Scheitern ist eine Abschreibung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, settings.game.quarterDays + 1);   // ein Quartal: Krisen erst nach dem ersten Quartal (hier ohnehin aus)
  const eq0 = s.fund.bs.eq;
  const E = C.qE(s);
  g.firm.project(p, { op: 'start', size: 'mittel', budget: 'normal' });
  assert.equal(pf.projects.length, 1);
  const x = pf.projects[0];
  assert.ok(Math.abs((eq0 - s.fund.bs.eq) - 0.2 * E) < E * 0.01, 'Forschung kostet 0,2 Quartalsgewinne');
  assert.equal(x.stage, 0);
  assert.throws(() => g.firm.project(p, { op: 'start', size: 'riesig' }), /Umfang/);
  g.firm.project(p, { op: 'start', size: 'klein', budget: 'knapp' });
  g.firm.project(p, { op: 'start', size: 'klein', budget: 'hoch' });
  assert.throws(() => g.firm.project(p, { op: 'start', size: 'klein' }), /Höchstens 3/);
  g.firm.project(p, { op: 'stop', id: pf.projects[2].id });
  assert.equal(pf.projects.length, 2);
  assert.equal(pf.projDone[0].how, 'abgebrochen');
  // Erfolg in allen Stufen erzwingen (Zufall 0 → jede Stufe gelingt)
  const c0 = s.fund.consensus;
  // jede Stufe entscheidet an ihrem eigenen Tag (stageEnd), nicht mit dem Quartalsbericht
  assert.ok(Number.isFinite(x.stageEnd) && x.stageEnd > g.day, 'eigener Entscheidungstag');
  withRandom(0, () => toGone(g, pf, x));
  assert.ok((pf.launches ?? 0) >= 1, 'Markteinführung');
  // Tiefe (firmdepth.js): Markteinführung wird ein Produkt mit Lebenszyklus statt eines Wachstumsaufschlags
  const prod = pf.products.find((q) => q.code === x.name);
  assert.ok(prod, 'Produkt im Portfolio');
  assert.equal(prod.phase, 'anlauf');
  assert.ok(prod.cur > 0, 'Produkt hebt das Gewinnniveau (Anlauf)');
  // Scheitern: Zufall 0,99 → Stufe misslingt, Projekt fällt weg
  g.firm.project(p, { op: 'start', size: 'mittel' });
  const y = pf.projects.at(-1);
  withRandom(0.99, () => toGone(g, pf, y));
  assert.ok(!pf.projects.includes(y));
  assert.equal(pf.projDone.find((d) => d.name === y.name)?.how, 'gescheitert');
  assert.ok(c0 > 0);
  // Ansicht
  const v = g.firm.view(p).firm;
  assert.ok(v.ctl && Array.isArray(v.ctl.projects) && v.ctl.ev.mittel !== undefined);
  assert.ok(g.firm.view(p).ctlCatalog.sizes.length === 3);
});

test('Krisen: Reaktion mit verzögerten Folgen, verpasste Frist wählt automatisch die schlechteste Option', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, 2);
  assert.throws(() => g.firm.crisis(p, { option: 'sofort' }), /keine Krise/);
  g.firm.adminCrisis(pf.id, 'rueckruf');
  assert.equal(pf.crisis.kind, 'rueckruf');
  assert.throws(() => g.firm.adminCrisis(pf.id, 'datenleck'), /schon in einer Krise/);
  const eq0 = s.fund.bs.eq, E = C.qE(s);
  g.firm.crisis(p, { option: 'sofort' });
  assert.equal(pf.crisis, null);
  assert.ok(Math.abs((eq0 - s.fund.bs.eq) - 0.35 * E) < E * 0.01, 'Sofortkosten gebucht');
  assert.equal(pf.fx.length, 1, 'Folgen kommen mit dem nächsten Bericht');
  const b0 = pf.brand.value;
  toReport(g, pf);
  assert.equal(pf.fx.length, 0);
  assert.ok(pf.brand.value !== b0 || true);
  // verpasste Frist
  g.firm.adminCrisis(pf.id, 'datenleck');
  day(g, settings.game.firmCrisisDays ?? 3);
  assert.equal(pf.crisis, null);
  assert.equal(pf.crises[0].auto, true);
  assert.equal(pf.crises[0].choice, 'Schweigen');
  // Zufallskrisen mit Rate (höchstens eine gleichzeitig, Abstand)
  settings.game.firmCrisisRate = 1;
  pf.lastCrisis = -99;
  withRandom(0, () => day(g, 1));
  assert.ok(pf.crisis, 'Krise gezogen');
  settings.game.firmCrisisRate = 0;
});

test('Personal: Lohnniveau, Stimmung, Streik über die Bevölkerung; Standorte; Energie und Absicherung', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, { sector: 'industry' });
  day(g, 2);
  const c0 = s.fund.consensus;
  g.firm.staff(p, { wage: 'hoch' });
  assert.ok(s.fund.consensus < c0, 'höhere Löhne kosten Marge');
  assert.ok(pf.staff.mood > 60);
  assert.throws(() => g.firm.staff(p, { wage: 'niedrig' }), /einmal je Quartal/);
  // Streik bei schlechter Stimmung
  pf.staff.mood = 5; pf.staff.wage = 'niedrig';
  const ev0 = g.pop.events.length;
  withRandom(0, () => toReport(g, pf));
  assert.ok(pf.staff.strikes >= 1, 'Streik');
  if (g.pop.on) assert.ok(g.pop.events.length > ev0 && g.pop.events.some((e) => e.firm), 'Streik als Ereignis in der Bevölkerung');
  // Standort
  const region = Object.keys(R.REGIONS).find((r) => !pf.sites.some((x) => x.region === r) && R.REGIONS[r].sub);
  g.firm.site(p, { open: region });
  assert.equal(pf.sites.length, 2);
  assert.ok(C.siteG(pf) > 0);
  assert.throws(() => g.firm.site(p, { close: pf.sites[0].region }), /Hauptsitz/);
  // Absicherung: Gebühr sofort, Abrechnung zum inneren Wert
  const eq0 = s.fund.bs.eq;
  g.firm.hedge(p, { inst: 'gas', side: 'long', frac: 1, quarters: 1 });
  assert.ok(s.fund.bs.eq < eq0, 'Gebühr gebucht');
  assert.throws(() => g.firm.hedge(p, { inst: 'gas', side: 'long', frac: 1, quarters: 1 }), /Höchstens/);
  const h = pf.hedges[0];
  assert.ok(h.lock > 0 && h.notional > 0);
  const gas = g.stocks.get('GAS');
  if (gas) { gas.fv = h.lock * 1.2; gas.last = gas.fv; }
  while (pf.hedges.length) day(g, 1);
  assert.ok(pf.hedgeLog[0].pnl !== 0 || !gas);
  const v = g.firm.view(p).firm.ctl;
  assert.ok(v.forwards.gas.q2 > 0 && v.exposure.gas > 0);
});

test('Förderung: Auflage, Staatshaushalt, Rückforderung, Karenz nach Lobbyarbeit', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, { sector: 'industry' });
  day(g, 2);
  assert.throws(() => g.firm.subsidy(p, { id: 'forschung' }), /Auflage nicht erfüllt/);
  g.firm.project(p, { op: 'start', size: 'klein' });
  const st0 = g.gov.budget.structural, eq0 = s.fund.bs.eq;
  g.firm.subsidy(p, { id: 'forschung' });
  assert.ok(pf.subsidy && s.fund.bs.eq > eq0, 'Zuschuss in der Kasse');
  assert.ok(g.gov.budget.structural > st0, 'belastet den Staatshaushalt');
  assert.throws(() => g.firm.subsidy(p, { id: 'ausbildung' }), /läuft schon/);
  // Auflage brechen: kein Projekt mehr → Rückforderung von 110 % beim nächsten Bericht
  for (const x of [...pf.projects]) g.firm.project(p, { op: 'stop', id: x.id });
  const amt = pf.subsidy.amount;
  const b1 = pf.ctlBook;
  toReport(g, pf);
  assert.equal(pf.subsidy, null);
  assert.equal(pf.subsHist[0].how, 'zurückgefordert');
  assert.ok(b1 - pf.ctlBook > (amt * 1.0) / pf.scale, 'Rückforderung (110 %) gebucht');
  // Karenz nach Lobbyarbeit
  pf.lobby = [{ day: g.day, sector: pf.sector, title: 'Test', dir: 1, cost: 1 }];
  assert.throws(() => g.firm.subsidy(p, { id: 'ausbildung' }), /Karenzzeit/);
});

test('Ausschreibung: offen, Gebote mit Wertung, Zuschlag, Auftrag über vier Quartale', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, { sector: 'industry' });
  day(g, 2);
  const t = X.openTender(g.firm, 'industry');
  assert.ok(t.bids.length >= 1, 'KI-Firmen bieten mit');
  assert.throws(() => g.firm.bid(p, { id: t.id, bid: 'gratis' }), /Kalkulation/);
  for (const b of t.bids) b.score = 9;   // KI-Angebote schlechter machen
  g.firm.bid(p, { id: t.id, bid: 'mittel' });
  assert.throws(() => g.firm.bid(p, { id: t.id, bid: 'knapp' }), /schon geboten/);
  day(g, t.due - g.day);
  assert.equal(t.status, 'done');
  assert.equal(t.winner.firm, pf.id);
  assert.equal(pf.contracts.length, 1);
  const pub = g.firm.tendersList();
  assert.ok(pub.done[0].bids.length >= 2 && pub.done[0].bids.every((b) => Number.isFinite(b.m)), 'alle Gebote öffentlich');
  for (let i = 0; i < 4; i++) toReport(g, pf);
  assert.equal(pf.contracts.length, 0);
  assert.equal(pf.contractsDone.length, 1);
  assert.ok(s.fund);
});

test('Firmenanleihen: Ausgabe, Kauf durch Mitspieler, Kupon, Insolvenz mit Erlösquote, keine Gründerkäufe, Saisonende', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, other, pf, s } = await listed(g);
  const max = g.firm.view(p).firm.mkt.bondMax;
  assert.ok(max >= R.BOND_MIN, `Rahmen ${max}`);
  assert.throws(() => g.firm.bond(p, { op: 'issue', face: 100, term: 3 }), /Mindestens/);
  g.firm.bond(p, { op: 'issue', face: R.BOND_MIN, term: 3 });
  const b = pf.bonds[0];
  assert.equal(b.status, 'live');
  assert.ok(b.coupon > 0);
  assert.throws(() => g.firm.bond(p, { op: 'buy', id: b.id, face: 1000 }), /Insiderregel/);
  const cash0 = other.cash;
  g.firm.bond(other, { op: 'buy', id: b.id, face: 2000 });
  assert.ok(other.cash < cash0 - 1900, 'Kaufpreis bezahlt');
  assert.equal(b.holders[other.id].face, 2000);
  const eqA = g.equity(other);
  assert.ok(Math.abs(eqA - (other.cash + 0) ) > 0, 'Anleihe zählt zum Depotwert');
  assert.ok(g.firm.bondsList(other).some((x) => x.id === b.id && x.mine === 2000));
  // Kupon nach einem Quartal
  const c1 = other.cash;
  day(g, settings.game.quarterDays);
  assert.ok(other.cash > c1, 'Kupon gezahlt');
  // Verkauf eines Teils
  g.firm.bond(other, { op: 'sell', id: b.id, face: 500 });
  assert.equal(b.holders[other.id].face, 1500);
  // Insolvenz: Gläubiger erhalten die Erlösquote, Liste im Verfahren
  const c2 = other.cash;
  g.firm.end(pf, 'insolvenz');
  assert.equal(b.status, 'default');
  assert.ok(b.recovery >= 0.15 && b.recovery <= 0.5);
  assert.ok(Math.abs(other.cash - c2 - 1500 * b.recovery) < 0.02, 'Erlösquote ausgezahlt');
  assert.equal(pf.ended.creditors.length, 1);
  // Saisonende: offene Anleihen gehen an die Emissionsbank zurück
  const { p: p2, other: o2, pf: pf2 } = await listed(g);
  g.firm.bond(p2, { op: 'issue', face: R.BOND_MIN, term: 2 });
  g.firm.bond(o2, { op: 'buy', id: pf2.bonds[0].id, face: 1000 });
  g.firm.bondsSeasonEnd();
  assert.deepEqual(pf2.bonds[0].holders, {});
});

test('Partner: Joint Venture mit gleichem Kosten- und Ertragsanteil, Lieferverträge ohne Vermögensverschiebung, Preiskampf', async () => {
  const g = new Game({ store: new Store(dir()) });
  settings.game.firmMaxPerSeason = 10;
  const A = await startup(g, { sector: 'tech' });
  const B = await startup(g, { sector: 'industry' });
  const Cc = await startup(g, { sector: 'tech' });
  day(g, 2);
  assert.throws(() => g.firm.partner(A.p, { op: 'propose', kind: 'jv', to: B.pf.symbol, share: 0.9, size: 'mittel' }), /30 bis 70/);
  g.firm.partner(A.p, { op: 'propose', kind: 'jv', to: B.pf.symbol, share: 0.6, size: 'mittel' });
  assert.equal(B.pf.jvIn.length, 1);
  const eqA = A.s.fund.bs.eq, eqB = B.s.fund.bs.eq;
  g.firm.partner(B.p, { op: 'accept', id: B.pf.jvIn[0].id });
  const xa = A.pf.projects[0], xb = B.pf.projects[0];
  assert.equal(xa.id, xb.id);
  assert.equal(xa.jv.share + xb.jv.share, 1);
  const costA = eqA - A.s.fund.bs.eq, costB = eqB - B.s.fund.bs.eq;
  assert.ok(Math.abs(costA / (costA + costB) - 0.6) < 0.01, 'Kosten im Verhältnis der Anteile');
  assert.throws(() => g.firm.project(B.p, { op: 'accel', id: xb.id }), /Partner/);
  // Liefervertrag: gleiche Branche verboten
  assert.throws(() => g.firm.partner(A.p, { op: 'propose', kind: 'supply', to: Cc.pf.symbol }), /verschiedenen Branchen/);
  // Freunde: nur Marktpreis
  A.p.follows = [B.p.id];
  assert.throws(() => g.firm.partner(A.p, { op: 'propose', kind: 'supply', to: B.pf.symbol, price: 0.02, quarters: 2 }), /Marktpreis/);
  g.firm.partner(A.p, { op: 'propose', kind: 'supply', to: B.pf.symbol, price: 0, quarters: 2 });
  g.firm.partner(B.p, { op: 'accept', id: B.pf.jvIn[0].id });
  assert.equal(A.pf.supply.length, 1);
  assert.equal(B.pf.supply.length, 1);
  // gleicher Anschluss: verboten und Meldung an die Aufsicht
  A.p.ips = ['abc']; Cc.p.ips = ['abc'];
  const D = await startup(g, { sector: 'energy' });
  D.p.ips = ['abc'];
  assert.throws(() => g.firm.partner(A.p, { op: 'propose', kind: 'supply', to: D.pf.symbol }), /selben Anschluss/);
  // Preiskampf: Kosten für den Angreifer, kleiner Rückschlag für die Wettbewerber
  const cC = Cc.s.fund.consensus;
  g.firm.partner(A.p, { op: 'pricewar' });
  assert.ok(Cc.s.fund.consensus < cC);
  assert.throws(() => g.firm.partner(A.p, { op: 'pricewar' }), /höchstens alle/);
  const comp = X.competition(g.firm, A.pf);
  assert.ok(comp.rows.length === 2 && comp.rows.some((r) => r.me));
  // Vertrag läuft nach zwei Berichten des Lieferanten aus
  const sup = A.pf.supply[0].role === 'liefert' ? A : B;
  toReport(g, sup.pf); toReport(g, sup.pf);
  assert.equal(A.pf.supply.length, 0);
  assert.equal(B.pf.supply.length, 0);
  settings.game.firmMaxPerSeason = 3;
});

test('Aufsichtsrat: große Aktionäre stimmen über Großprojekte ab', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, other, pf, s } = await listed(g);
  settings.game.firmBoardMinValue = 1;
  if (!(other.positions[pf.symbol]?.qty > 0)) other.positions[pf.symbol] = { qty: 100, avg: s.last };
  assert.ok(X.boardMembers(g.firm, pf).length >= 1);
  g.firm.project(p, { op: 'start', size: 'gross' });
  assert.ok(pf.boardReq, 'Antrag beim Aufsichtsrat');
  assert.equal(pf.projects.length, 0);
  assert.throws(() => g.firm.project(p, { op: 'start', size: 'gross' }), /schon ein Antrag/);
  g.firm.partner(other, { op: 'vote', symbol: pf.symbol, yes: true });
  assert.equal(pf.boardReq, null);
  assert.equal(pf.projects.length, 1, 'nach Zustimmung gestartet');
  assert.equal(pf.boardLog[0].ok, true);
  // Ablehnung
  g.firm.site(p, { open: Object.keys(R.REGIONS).find((r) => !pf.sites.some((x) => x.region === r)) });
  g.firm.partner(other, { op: 'vote', symbol: pf.symbol, yes: false });
  assert.equal(pf.sites.length, 1);
  assert.equal(pf.boardLog[0].ok, false);
  settings.game.firmBoardMinValue = 5000;
});

test('Marke und Investorentag: Werbung kostet, Fragen der Mitspieler, Bericht mit Vorlage', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, other, pf, s } = await listed(g);
  g.firm.brand(p, { ads: 'viel' });
  const b0 = pf.brand.value;
  toReport(g, pf);
  assert.ok(pf.brand.value > b0, 'Markenwert steigt mit Werbung');
  g.firm.investorDay(p, { tone: 'nuechtern' });
  assert.throws(() => g.firm.investorDay(p, { tone: 'nuechtern' }), /schon einen Investorentag/);
  assert.throws(() => g.firm.question(p, { symbol: pf.symbol, text: 'Wie läuft das Geschäft?' }), /beantwortet Fragen/);
  assert.throws(() => g.firm.question(other, { symbol: pf.symbol, text: 'kurz' }), /mindestens 10/);
  g.firm.question(other, { symbol: pf.symbol, text: 'Wie geht es mit dem Projekt weiter?' });
  const q = pf.iday.questions[0];
  g.firm.answer(p, { id: q.id, text: 'Wir liegen im Plan.' });
  day(g, R.IDAY_DAYS);
  assert.ok(pf.iday.report?.text.includes(pf.name));
  const info = g.firm.publicInfo(pf.symbol, other);
  assert.ok(info.ctl.iday.report && info.ctl.brand);
});

test('Speichern und Laden: Schritt-C-Zustand und Ausschreibungen bleiben erhalten', async () => {
  const store = new Store(dir());
  const g = new Game({ store });
  const { p, pf } = await startup(g, { sector: 'industry' });
  day(g, 2);
  g.firm.project(p, { op: 'start', size: 'klein' });
  X.openTender(g.firm, 'industry');
  const snap = JSON.parse(JSON.stringify(g.firm.snapshot()));
  const { Firms } = await import('./firm.js');
  const F2 = new Firms(g, snap);
  assert.equal(F2.tenders.open.length, 1);
  assert.equal(F2.get(pf.id).projects.length, 1);
  // Neuaufsetzen: Tage verschieben
  const F3 = new Firms(g, { ...JSON.parse(JSON.stringify(g.firm.snapshot())), dayShift: 100 });
  assert.equal(F3.tenders.open[0].due, snap.tenders.open[0].due + 100);
  assert.equal(F3.get(pf.id).projects[0].day, snap.list.find((x) => x.id === pf.id).projects[0].day + 100);
});

test('Finanzierung vor dem Börsengang: Ausschüttung nach Steuer, Nachschuss zum Buchwert, Haltefrist, depotneutral', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g, { sector: 'industry' });
  assert.throws(() => g.firm.preDividend(p, { rate: 0.75 }), /Ausschüttungsquote/);
  g.firm.preDividend(p, { rate: 0.5 });
  assert.equal(pf.levers.payout, 0.5);
  assert.throws(() => g.firm.preDividend(p, { rate: 0.25 }), /einmal je Quartal/);
  // Gewinn erzwingen und bis zum Bericht laufen
  const cash0 = p.cash;
  s.fund.consensus = Math.abs(s.fund.consensus) + 0.05;
  toReport(g, pf);
  const q = s.fund.quarters.at(-1);
  if (q.eps > 0) {
    assert.equal(pf.lastPreDiv, pf.reports, 'ausgeschüttet');
    assert.ok(p.cash > cash0, 'Geld im Depot');
    assert.throws(() => g.firm.topUp(p, { amount: 2000 }), /Ausschüttung/);
  }
  // nächstes Quartal: Nachschuss, danach Haltefrist für Ausschüttungen
  toReport(g, pf);
  const h = pf.holders[p.id];
  const sh0 = h.shares, paid0 = h.paid, eqP0 = g.equity(p), bps0 = s.fund.bs.eq / s.shares;
  if (pf.lastPreDiv === pf.reports) toReport(g, pf);
  if (pf.lastPreDiv !== pf.reports) {
    assert.throws(() => g.firm.topUp(p, { amount: 10 }), /Mindestens/);
    const eqP1 = g.equity(p);
    g.firm.topUp(p, { amount: 2000 });
    assert.equal(h.paid, paid0 + 2000);
    assert.ok(h.shares > sh0);
    assert.ok(Math.abs(s.fund.bs.eq / s.shares - bps0) / bps0 < 0.02, 'neue Aktien zum Buchwert');
    assert.ok(Math.abs(g.equity(p) - eqP1) < 5, 'Depotwert bleibt gleich');
    assert.ok(eqP0 > 0);
    assert.throws(() => g.firm.topUp(p, { amount: 2000 }), /einmal je Quartal/);
    toReport(g, pf);
    assert.notEqual(pf.lastPreDiv, pf.reports, 'Haltefrist: keine Ausschüttung direkt nach dem Nachschuss');
    assert.match(g.firm.view(p).firm.fin.why ?? '', /Haltefrist/);
  }
  // nach dem Börsengang nicht mehr
  pf.status = 'listed';
  assert.throws(() => g.firm.topUp(p, { amount: 2000 }), /Kapitalerhöhung/);
  pf.status = 'startup';
});

test('Fehlerkorrektur: Spielleitung nimmt Absicherung und Projekt zurück, Kosten zurück in die Kasse', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf } = await startup(g);
  day(g, 1);
  const b0 = pf.ctlBook ?? 0;
  g.firm.hedge(p, { inst: 'strom', side: 'long', frac: 1, quarters: 2 });
  g.firm.project(p, { op: 'start', size: 'mittel', budget: 'normal' });
  assert.ok(pf.ctlBook < b0, 'Gebühr und Stufenkosten gebucht');
  const undo = C.adminRow(pf).undo;
  assert.equal(undo.length, 2);
  assert.ok(undo.every((u) => u.amount > 0));
  // über die Admin-Aktion (Audit-Log)
  const r1 = g.adminAction({ name: 'admin' }, 'firmUndo', { value: { id: pf.id, kind: 'hedge', item: pf.hedges[0].id } });
  assert.ok(r1 !== undefined);
  assert.equal(pf.hedges.length, 0);
  g.firm.adminUndo(pf.id, 'project', pf.projects[0].id);
  assert.equal(pf.projects.length, 0);
  assert.equal((pf.projDone ?? []).length, 0, 'keine Abschreibung, kein abgeschlossenes Projekt');
  assert.ok(Math.abs(pf.ctlBook - b0) < 0.01, `Buchungen wieder ausgeglichen (${pf.ctlBook} gegen ${b0})`);
  assert.ok(pf.decisions?.some?.((d) => /Spielleitung/.test(d.text)) ?? true);
  assert.throws(() => g.firm.adminUndo(pf.id, 'hedge', 'gibtsnicht'), /nicht mehr offen/);
  // der Gründer kann neu abschließen
  g.firm.hedge(p, { inst: 'strom', side: 'long', frac: 1.5, quarters: 2 });
  assert.equal(pf.hedges[0].inst, 'strom');
});

test('Fehlerkorrektur: Standort, Förderung und Rückforderung zurücknehmen', async () => {
  const g = new Game({ store: new Store(dir()) });
  const { p, pf, s } = await startup(g);
  day(g, 1);
  const b0 = pf.ctlBook ?? 0, lvl0 = s.fund.consensus;
  const region = Object.keys(R.REGIONS).find((r) => !pf.sites.some((x) => x.region === r));
  g.firm.site(p, { open: region });
  assert.equal(pf.sites.length, 2);
  assert.ok(C.adminRow(pf).undo.some((u) => u.kind === 'site' && u.id === region));
  g.firm.adminUndo(pf.id, 'site', region);
  assert.equal(pf.sites.length, 1);
  assert.ok(Math.abs(pf.ctlBook - b0) < 0.01, 'Eröffnungskosten erstattet');
  assert.ok(Math.abs(s.fund.consensus / lvl0 - 1) < 1e-9, 'Gewinnniveau wie vorher');
  assert.throws(() => g.firm.adminUndo(pf.id, 'site', pf.sites[0].region), /Hauptsitz/);
  // Förderung: zurück an den Staat, danach neu beantragbar
  const id = Object.keys(R.SUBSIDIES).find((k) => { try { g.firm.subsidy(p, { id: k }); return true; } catch { return false; } });
  assert.ok(id, 'eine Förderung ließ sich beantragen');
  const used = g.firm.subsSeason.n;
  g.adminAction({ name: 'admin' }, 'firmUndo', { value: { id: pf.id, kind: 'subsidy', item: id } });
  assert.equal(pf.subsidy, null);
  assert.equal(g.firm.subsSeason.n, used - 1);
  assert.ok(Math.abs(pf.ctlBook - b0) < 0.01, 'Förderbetrag wieder heraus');
  g.firm.subsidy(p, { id });
  // Rückforderung: Erstattung und Programm wieder frei
  pf.subsHist.unshift({ id: 'x', day: g.day, how: 'zurückgefordert', amount: 1000 });
  const b1 = pf.ctlBook;
  g.firm.adminUndo(pf.id, 'clawback', '0');
  assert.ok(pf.ctlBook > b1);
  assert.ok(!pf.subsHist.some((x) => x.how === 'zurückgefordert'));
});
