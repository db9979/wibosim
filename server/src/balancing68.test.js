// Balancing-Paket D (docs/BALANCING.md 68): wanderndes Preisniveau, Anteilswert nicht notierter Firmen, Zeichnungsgrenze,
// Voraussetzung für die eigene Firma, Klickaufgaben. Wertung: riskscore.test.js, Insolvenzen: npcdistress.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-b68-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { gasSeason, LEVEL_FREE, PERM_DRIFT } = await import('./assets.js');
const MV = await import('./firmvalue.js');
const { QUESTS, CLICK_MAX, pickDaily, questFair } = await import('./progress.js');
const { riskParamsFor } = await import('./riskscore.js');
const { unlMigrate, UNL_TABLE_VERSION } = await import('./unlschema.js');
const { UNL_BY_ID, unlReq, unlMet } = await import('../public/js/unlocks.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
settings.news.enabled = false;
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-b68-'));
const newGame = (d = dir()) => new Game({ store: new Store(d) });
const player = async (g, name, xp = 3000) => { const p = (await g.register({ name, password: 'geheim123' })).player; p.xp = xp; return p; };
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const FOUND = { name: 'Nordlicht Werke', legal: 'AG', sector: 'tech', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 25_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };
const COMM = ['OEL', 'GAS', 'GOLD', 'WEIZ', 'USD', 'WIBC'];

/** ohne Zufall: gauss() = 0 (cos(2π · 0,25)) */
function calm(fn) { const r = Math.random; Math.random = () => 0.25; try { return fn(); } finally { Math.random = r; } }

test('B1: Abweichungen bleiben überwiegend im Preis – kein fester Mittelwert, den man kennen könnte', () => {
  const g = newGame(), a = g.assets;
  for (const sym of COMM) {
    const s = g.stocks.get(sym);
    Object.assign(s.asset, { lvl: 0, drift: -0.4 });
    s.fv = g.econ.valueOf(s, g.econ.ctx());
    calm(() => { for (let i = 0; i < 600; i++) a.stepOne(s, 1); });
    assert.ok(Math.abs(s.asset.drift) < 1e-3, 'vorübergehender Teil abgebaut');
    const back = 1 - s.asset.lvl / -0.4, keep = sym === 'USD' ? 0.6 : PERM_DRIFT;
    assert.ok(1 - back >= keep - 0.01, `${sym}: nur ${(back * 100).toFixed(0)} % der Abweichung laufen zurück`);
  }
});

test('B1: planbare Saison bewegt den Kurs nicht; der Spotpreis zeigt sie', () => {
  const g = newGame(), s = g.stocks.get('GAS'), st = g.assets.gasState(), Y = g.cfg.daysPerYear;
  const at = (ph) => { st.day = 1 + Math.round((((ph - 0.25) % 1) + 1) % 1 * Y); st.gap = 0; s.fv = g.econ.valueOf(s, g.econ.ctx()); return s.fv; };
  assert.ok(Math.abs(at(0.04) / at(0.54) - 1) < 0.005, 'Winter gleich Sommer');
  at(0.04);
  assert.ok(Math.abs(g.assets.spot(s).spot / s.last - Math.exp(gasSeason(g.assets.gasPhase()))) < 1e-9);
  assert.equal(g.assets.spot(g.stocks.get('OEL')), null);
});

test('B1: jenseits der Leitplanke zieht es das Niveau zurück, darunter nicht', () => {
  const g = newGame(), s = g.stocks.get('WIBC');
  const run = (lvl) => { Object.assign(s.asset, { lvl, drift: 0, hype: 0 }); calm(() => { for (let i = 0; i < 252; i++) g.assets.stepOne(s, 1); }); return s.asset.lvl; };
  assert.equal(run(LEVEL_FREE.WIBC * 0.9), LEVEL_FREE.WIBC * 0.9);
  for (const sign of [1, -1]) { const x = Math.abs(run(sign * (LEVEL_FREE.WIBC + 1))); assert.ok(x < LEVEL_FREE.WIBC + 0.1 && x > LEVEL_FREE.WIBC, `${x}`); }
});

test('B1: älterer Spielstand ohne Niveau – kein Preissprung beim Laden, Wirkung auf die Wirtschaft unverändert', () => {
  const d = dir(), g = newGame(d);
  day(g, 40);
  g.flush(true); g.store.close();
  const store = new Store(d), { meta } = store.load();
  // Stand vor 0.259: ohne Niveau, Gas und Weizen mit Saison im Kurs
  for (const k of COMM) delete meta.stocks[k].asset.lvl;
  store.write({ meta }); store.close();
  const old = Object.fromEntries(COMM.map((k) => [k, { last: meta.stocks[k].last, fair: meta.stocks[k].fair }]));
  const g2 = newGame(d);
  for (const k of COMM) {
    const s = g2.stocks.get(k);
    assert.ok(Number.isFinite(s.asset.lvl), `${k}: Niveau angelegt`);
    assert.equal(s.last, old[k].last, `${k}: Kurs`);
    assert.ok(Math.abs(s.fair / old[k].fair - 1) < 1e-9, `${k}: fairer Kurs`);
  }
  assert.equal(g2.assets.migrateLevel(), 0, 'nur einmal');
});

test('B2: Gründung, Nachschuss und Mitgründer verändern niemandes Wert; Auflösen bringt nie mehr als den Anteilswert', async () => {
  const g = newGame(), p = await player(g, 'Gruenderin'), o = await player(g, 'Mitgruenderin');
  const eq0 = g.equity(p);
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id);
  assert.ok(pf.mv?.d > 0.5 && pf.mv.d < 2, `Abgleich ${pf.mv?.d}`);
  assert.ok(Math.abs(g.equity(p) - eq0) < 1);
  day(g, 30);
  const e1 = g.equity(p), v1 = g.firm.stakeValue(pf, p.id);
  g.firm.topUp(p, { amount: 5000 });
  assert.ok(Math.abs(g.firm.stakeValue(pf, p.id) - v1 - 5000) < 2, 'Nachschuss zählt mit seinem Betrag');
  assert.ok(Math.abs(g.equity(p) - e1) < 2, 'Depotwert gleich');
  p.follows = [o.id];
  g.firm.invite(p, 'Mitgruenderin');
  const v2 = g.firm.stakeValue(pf, p.id), eo = g.equity(o);
  g.firm.join(o, pf.id, 10_000);
  assert.ok(Math.abs(g.firm.stakeValue(pf, p.id) - v2) < 2 && Math.abs(g.equity(o) - eo) < 2, 'Einstieg neutral');
  // Auflösen: auch wenn der Marktwert weit über dem Buchwert liegt, nie über Buchwert; liegt er darunter, nur der Marktwert
  const s = g.firm.stockOf(pf);
  for (const x of [0.8, -1.6]) {
    s.fund.nLog = (s.fund.nLog ?? 0) + x;
    const t = MV.stakeTotal(g.firm, pf, s, true), c = MV.closeTotal(g.firm, pf, s);
    assert.ok(c <= s.fund.bs.eq + 1 && c <= t + 1, 'kein Gewinn durch Auflösen');
  }
});

test('B2: Kreis aus Nachschuss und erneutem Nachschuss schafft keinen Marktwert, der erst beim Börsengang zählt', async () => {
  const g = newGame(), p = await player(g, 'Kreisler');
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id), s = g.firm.stockOf(pf);
  const scale = pf.scale;
  day(g, 1);
  const V1 = MV.marketOf(g.firm, s, true);
  g.firm.topUp(p, { amount: 10_000 });
  const V2 = MV.marketOf(g.firm, s, true);
  assert.ok(V2 - V1 <= 10_000 * scale * 1.02, `Marktwert +${((V2 - V1) / scale).toFixed(0)} für 10.000 €`);
});

test('B2: der Anteilswert schwankt täglich mit dem Markt, auch ohne neue Zahlen', async () => {
  const g = newGame(), p = await player(g, 'Schwankung');
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id), v = [];
  for (let i = 0; i < 25; i++) { for (const s of g.stocks.values()) if (s.kind === 'stock' && !s.firm && s.fund) s.fund.nLog = (s.fund.nLog ?? 0) + (i % 2 ? 0.01 : -0.01); day(g, 1); v.push(g.firm.stakeValue(pf, p.id)); }
  const r = v.slice(1).map((x, i) => Math.log(x / v[i])), sd = Math.sqrt(r.reduce((a, x) => a + x * x, 0) / r.length);
  assert.ok(sd > 0.003, `Tagesschwankung ${(sd * 100).toFixed(2)} %`);
});

test('B2: älterer Spielstand ohne Abgleich – Anteilswert nach dem Laden unverändert der Buchwert', async () => {
  const d = dir(), g = newGame(d), p = await player(g, 'Altbestand');
  settings.game.firmMarketValue = false;   // Regel bis 0.258
  g.firm.found(p, FOUND);
  day(g, 90);
  const pf = g.firm.firmOf(p.id), v0 = g.firm.stakeValue(pf, p.id), e0 = g.equity(p);
  assert.equal(pf.mv, undefined);
  g.flush(true); g.store.close();
  settings.game.firmMarketValue = true;
  const g2 = newGame(d), pf2 = g2.firm.get(pf.id), p2 = g2.players.get(p.id);
  assert.ok(pf2.mv?.d > 0, 'Abgleich angelegt');
  assert.ok(Math.abs(g2.firm.stakeValue(pf2, p.id) / v0 - 1) < 1e-6, 'Anteilswert ohne Sprung');
  assert.ok(Math.abs(g2.equity(p2) - e0) < 1, 'Depotwert ohne Sprung');
});

test('B3: laufende Saison eines älteren Spielstands rechnet mit alten Werten, die nächste mit den eingestellten', () => {
  const cfg = { scoreRiskK: 3, scoreFreeVol: 1.25 };
  assert.deepEqual(riskParamsFor(cfg, false), { k: 2, freeDaily: 0.02 });
  assert.deepEqual(riskParamsFor(cfg, true), { k: 3, freeDaily: 0.0125 });
});

test('B5: höchstens 10 % des Depotwerts je Person, über alle offenen Zeichnungen zusammen; laufende Zeichnungen bleiben', async () => {
  const g = newGame(), p = await player(g, 'Zeichner');
  const ids = ['tech', 'health'].map((sector, i) => g.adminAction({ name: 'admin' }, 'ipo', { value: { sector, name: `Probewerk ${i ? 'Zwei' : 'Eins'} AG` } }).ipo);
  const [a, b] = ids.map((id) => g.ipo.pending.find((x) => x.id === id));
  const max = g.equity(p) * 0.1, nA = Math.floor((max * 0.7) / a.hi);
  g.ipo.subscribe(p, a.id, nA);
  assert.throws(() => g.ipo.subscribe(p, a.id, Math.ceil(max / a.hi) + 1), /höchstens 10,00 % deines Depotwerts/);
  assert.throws(() => g.ipo.subscribe(p, b.id, Math.ceil((max * 0.4) / b.hi) + 1), /schon in anderen Zeichnungen/);
  g.ipo.subscribe(p, b.id, Math.floor((max * 0.25) / b.hi));
  const v = g.ipo.view(p).pending.find((x) => x.id === b.id);
  assert.ok(v.cap.pct === 10 && v.cap.used > 0 && v.cap.free < max, 'Dialog kennt die Grenze');
  // Zeichnung von vor der Regel (zu groß): bleibt, darf kleiner werden, aber nicht wachsen
  a.orders[p.id] = nA * 3;
  assert.equal(g.ipo.view(p).pending.find((x) => x.id === a.id).mine, nA * 3);
  g.ipo.subscribe(p, a.id, nA * 2);
  assert.equal(a.orders[p.id], nA * 2);
  assert.throws(() => g.ipo.subscribe(p, a.id, nA * 2 + 1), /höchstens/);
});

test('B6: eigene Firma erst nach 10 Trades und 10 Handelstagen; Freigeschaltetes bleibt, bewusst Geändertes auch', async () => {
  const f = UNL_BY_ID.firm, r = unlReq(f, {});
  assert.deepEqual([r.level, r.trades, r.days], [8, 10, 10]);
  assert.deepEqual(unlMet(r, { level: 9, trades: 4, days: 3 }).miss, { trades: 6, days: 7 });
  const def = { unlFirmTrades: 10, unlFirmDays: 10 };
  const alt = { unlTable: 3, unlFirmTrades: 0, unlFirmDays: 0 };
  assert.deepEqual(unlMigrate(alt, def).sort(), ['unlFirmDays', 'unlFirmTrades']);
  assert.deepEqual([alt.unlFirmTrades, alt.unlFirmDays, alt.unlTable], [10, 10, UNL_TABLE_VERSION]);
  const own = { unlTable: 3, unlFirmTrades: 0, unlFirmDays: 5 };
  unlMigrate(own, def);
  assert.equal(own.unlFirmDays, 5);
  Object.assign(settings.game, def);
  try {
    const g = newGame(), p = await player(g, 'Neuling', 4000), q = await player(g, 'Freigeschaltet', 4000);
    assert.match(g.firm.canFound(p).join(' '), /10 Trades/);
    q.unl.got.firm = Date.now();
    assert.doesNotMatch(g.firm.canFound(q).join(' '), /Trades/);
  } finally { settings.game.unlFirmTrades = 0; settings.game.unlFirmDays = 0; }
});

test('B6: höchstens eine reine Klickaufgabe je Tag, auch beim Ersetzen unmachbarer Aufgaben', () => {
  const clicks = QUESTS.daily.filter((q) => q.click).map((q) => q.id).sort();
  assert.deepEqual(clicks, ['d_alert', 'd_comment', 'd_company', 'd_paper']);
  let with1 = 0;
  for (let i = 0; i < 500; i++) {
    const l = pickDaily(QUESTS.daily, 3, `2027-01-${i}|p${i}`);
    assert.equal(l.length, 3);
    const n = l.filter((q) => q.click).length;
    assert.ok(n <= CLICK_MAX); with1 += n;
  }
  assert.ok(with1 > 150, 'Klickaufgaben kommen weiter vor');
  const e = [{ id: 'd_paper', progress: 0, done: false }, { id: 'd_auction', progress: 0, done: false }, { id: 'd_trade3', progress: 0, done: false }];
  questFair(e, QUESTS.daily, () => false, 'x', (d) => !d.need?.includes('open'));
  assert.ok(e.filter((x) => clicks.includes(x.id)).length <= 1, JSON.stringify(e));
});

test('B1: einseitiger Nachrichtenfluss zieht das Preisniveau nicht dauerhaft weg, eine einzelne Meldung bleibt weitgehend', async () => {
  const { keepFlow } = await import('./assets.js');
  const run = (days, x) => { const a = {}; let sum = 0; for (let i = 0; i < days; i++) for (let k = 0; k < 10; k++) sum += keepFlow(a, 'f', x(i) / 10, 0.1); return sum; };
  const one = run(20, (i) => (i < 10 ? 0.01 : 0));
  assert.ok(one > 0.06 && one < 0.085, `einzelne Meldung über 10 %: ${one}`);
  const y1 = run(252, () => -0.0016), y5 = run(5 * 252, () => -0.0016);
  assert.ok(y5 > -0.26 && y5 - y1 > -0.08, `einseitig: nach 1 Jahr ${y1}, nach 5 Jahren ${y5} (ohne Ausgleich −1,7)`);
});

test('B10: Umsatzzuschlag erst jenseits des 10-Fachen des Depotwerts am Tag, einmal gemeldet, am nächsten Tag von vorn', async () => {
  const g = newGame(), p = await player(g, 'Umschlag'), s = g.stocks.get('STHL') ?? [...g.stocks.values()].find((x) => x.kind === 'stock');
  const { turnoverFree: free, turnoverFee: rate } = settings.game;
  assert.equal(free, 10); assert.ok(rate > 0);
  const eq = g.equity(p), ex = g.ex;
  assert.equal(ex.turnoverOver(p, 0.99 * free * eq), 0, 'normaler Handel zahlt nichts extra');
  assert.ok(Math.abs(ex.turnoverOver(p, free * eq + 1000) - 1000) < 1e-6, 'nur der Teil über der Grenze');
  // echter Weg: gleiche Order vor und nach der Grenze
  g.market.phase = 'continuous'; g.market.open = true;
  const q = 10, fee = () => { const f0 = p.fees ?? 0, n0 = p.dayStats?.turn ?? 0; g.placeOrder(p, { symbol: s.symbol, side: 'buy', type: 'market', qty: q, account: 'main' }); return { f: p.fees - f0, n: p.dayStats.turn - n0 }; };
  for (let i = 0; i < 5 && !(s.book.bestAsk() > 0); i++) g.econ.newDay();
  if (!(s.book.bestAsk() > 0)) s.book.submit({ ownerId: 'bot:mm', side: 'sell', type: 'limit', price: s.last, qty: 10_000 }, Date.now());
  const a = fee();
  assert.ok(a.n > 0 && Math.abs(a.f - (a.n * settings.game.feeRate + settings.game.fixedFee)) < 0.02, `ohne Zuschlag ${JSON.stringify(a)}`);
  p.dayStats.turn = free * p.dayStats.base;
  const notes = [], orig = g.notify.bind(g); g.notify = (id, n) => { notes.push(n.title); return orig(id, n); };
  const b = fee(), c = fee();
  for (const x of [b, c]) assert.ok(Math.abs(x.f - (x.n * (settings.game.feeRate + rate) + settings.game.fixedFee)) < 0.02, `mit Zuschlag ${JSON.stringify(x)}`);
  assert.equal(notes.filter((t) => /Umsatz/.test(t)).length, 1, 'eine Meldung am Tag');
  g.day += 1;
  assert.equal(ex.turnoverOver(p, 1000), 0, 'neuer Handelstag');
});
