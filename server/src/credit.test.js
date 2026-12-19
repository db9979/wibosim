import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-credit-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { metrics, CORP_BONDS } = await import('./credit.js');
const { RATINGS, N_BBB_MINUS, isHighYield, spreadPp } = await import('./ratings.js');
const fundamentalsMod = await import('./fundamentals.js');
const { streakLen, streakPremium, streakLog, streakHit, bookPerShare } = fundamentalsMod;
const { computeOutlook } = await import('./outlook.js');
const { TREND_GDP, INFL_TARGET, NEUTRAL_RATE } = await import('./world.js');
settings.news.enabled = false;

const newGame = (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-credit-g-'))) => ({ g: new Game({ store: new Store(dir), now: () => Date.now() }), dir });
const stocks = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock');
const corpBonds = (g) => [...g.stocks.values()].filter((s) => s.kind === 'bond' && s.issuer && !s.matDay);   // ohne feste Fälligkeit (mktbonds.js)

test('Bilanz und Rating: jede Aktie hat Bilanz und Note, Branchenprofile sind plausibel', () => {
  const { g } = newGame();
  for (const s of stocks(g)) {
    const b = s.fund.bs, c = s.fund.cr;
    assert.ok(b && c, `${s.symbol}: Bilanz und Rating`);
    assert.ok(b.eq > 0, `${s.symbol}: Eigenkapital positiv`);
    assert.ok(c.n >= 0 && c.n < 21, `${s.symbol}: Note ${c.n}`);
    assert.ok(bookPerShare(s) > 0);
    const v = g.credit.companyView(s);
    assert.equal(v.rating, RATINGS[c.n]);
    assert.ok(Number.isFinite(v.pb) && v.pb > 0.2 && v.pb < 40, `${s.symbol}: KBV ${v.pb}`);
  }
  // Software kaum verschuldet, Versorger und Bau deutlich; Bank misst die Eigenkapitalquote
  const lev = (sym) => metrics(g.stocks.get(sym)).lev;
  const soft = stocks(g).filter((s) => s.sector === 'tech').map((s) => metrics(s).lev);
  assert.ok(Math.min(...soft) < 1, `Technologie gering verschuldet (${soft.map((x) => x.toFixed(1))})`);
  const energy = stocks(g).filter((s) => s.sector === 'energy').map((s) => lev(s.symbol));
  assert.ok(Math.max(...energy) > 2.5, `Versorger hoch verschuldet (${energy.map((x) => x.toFixed(1))})`);
  const bank = stocks(g).find((s) => s.fund.bs.bank);
  assert.ok(bank && metrics(bank).eqRatio > 0.03 && metrics(bank).eqRatio < 0.12, 'Bank mit Eigenkapitalquote');
  // Unternehmensanleihen: 6–10 Stück (ab 0.25 zwei mehr: Wohnwerk, Weitblick), davon 1–3 Hochzins
  const cb = corpBonds(g);
  assert.ok(cb.length >= 6 && cb.length <= 10, `${cb.length} Unternehmensanleihen`);
  const hy = cb.filter((b) => isHighYield(g.credit.notch(b.issuer)));
  assert.ok(hy.length >= 1 && hy.length <= 4, `${hy.length} Hochzinsanleihen`);
  assert.equal(cb.length, CORP_BONDS.length);
  for (const b of cb) {
    assert.ok(Math.abs(b.last - 100) < 12, `${b.symbol}: Startkurs nahe pari (${b.last})`);
    const t = g.tickers().find((x) => x.symbol === b.symbol);
    assert.equal(t.issuer, b.issuer);
    assert.equal(t.rating, g.credit.ratingOf(b.issuer));
  }
});

test('Bilanz: Gewinn minus Dividende ins Eigenkapital, Kapitalerhöhung, Rückkauf und Übernahme verändern die Bilanz', () => {
  const { g } = newGame();
  const s = g.stocks.get('NVLT') ?? stocks(g)[0];
  const b = s.fund.bs;
  const eq0 = b.eq;
  g.credit.onEarnings(s, { quarter: { eps: 1.5 }, dividend: 0.5 }, null);
  assert.ok(Math.abs(b.eq - (eq0 + 1.0 * s.shares)) < 1, 'Eigenkapital + (Gewinn − Dividende)');
  const eq1 = b.eq, cash1 = b.cash ?? 0, nd1 = b.nd ?? 0;
  g.credit.onCapitalIncrease(s, 2e8);
  assert.ok(Math.abs(b.eq - eq1 - 2e8) < 1, 'Kapitalerhöhung erhöht Eigenkapital');
  if (!b.bank) { assert.ok(b.cash > cash1, 'und die Kasse'); assert.ok(b.nd < nd1, 'Nettoschulden sinken'); }
  const eq2 = b.eq, nd2 = b.nd;
  g.credit.onBuyback(s, 1e8);
  assert.ok(Math.abs(b.eq - (eq2 - 1e8)) < 1, 'Rückkauf senkt Eigenkapital');
  if (!b.bank) assert.ok(b.nd > nd2, 'Rückkauf erhöht Nettoschulden');
  // Übernahme auf Kredit: Schulden des Käufers steigen, EBITDA des Ziels zählt mit
  const bidder = stocks(g).find((x) => !x.fund.bs.bank && x !== s);
  const target = stocks(g).find((x) => !x.fund.bs.bank && x !== s && x !== bidder);
  const m0 = metrics(bidder);
  g.credit.onAcquisition(bidder, target, target.last * 1.3);
  const m1 = metrics(bidder);
  assert.ok(m1.nd > m0.nd + target.last * target.shares, 'Nettoschulden steigen um den Kaufpreis');
  assert.ok(m1.ebitda > m0.ebitda, 'EBITDA des Ziels zählt beim Käufer');
  assert.ok(m1.lev > m0.lev, 'Verschuldungsgrad steigt');
  // schwache Bonität: keine zusätzliche Ausschüttung
  bidder.fund.cr.n = N_BBB_MINUS + 3;
  assert.equal(g.credit.payoutCapacity(bidder), 0);
});

test('Hohe Verschuldung macht den Gewinn zinsempfindlicher', () => {
  const { g } = newGame();
  const ctx = g.econ.ctx();
  const hi = stocks(g).filter((s) => !s.fund.bs.bank).sort((a, b) => metrics(b).lev - metrics(a).lev)[0];
  const v0 = g.econ.valueOf(hi, ctx);
  const keep = hi.fund.bs.nd;
  hi.fund.bs.nd = keep * 2 + metrics(hi).ebitda * 2;
  const sensHi = g.credit.companyView(hi).rateSens;
  hi.fund.bs.nd = keep;
  const sens0 = g.credit.companyView(hi).rateSens;
  assert.ok(sensHi < sens0 && sensHi < 0, `mehr Schulden → stärkere Zinswirkung (${sens0} → ${sensHi})`);
  // Leitzins rauf: hoch verschuldete Firma verliert mehr als ihr Kern
  const { rate } = g.macro;
  g.macro.rate = rate + 2;
  const v1 = g.econ.valueOf(hi, g.econ.ctx());
  g.macro.rate = rate;
  assert.ok(v1 < v0, 'Zinsanstieg senkt den Wert');
});

/** Quartalszahlen mit vorgegebener Überraschung erzwingen */
function forceEarnings(g, s, surprise) {
  g.day += 1;
  s.fund.nextEarningsDay = g.day;
  s.fund.pre = { surprise, drift: 0, cutF: 1 };
  s.fund.warningIssued = true;
  g.econ.newDay();
}

test('Gewinnserie: Aufgeld wächst mit der Serie, Serienbruch bringt einen eigenen Abschlag (als Ursache gebucht)', () => {
  const { g } = newGame();
  const s = g.stocks.get('NVLT') ?? stocks(g)[0];
  s.fund.streak = { yoy: 0, beat: 0, hit: 0 };
  for (let i = 0; i < 6; i++) forceEarnings(g, s, 0.05);
  const n = streakLen(s.fund);
  assert.ok(n >= 6, `Serie ${n}`);
  const prem = streakPremium(s.fund);
  assert.ok(prem > 0.02 && prem <= 0.05, `Aufgeld ${prem}`);
  assert.match(g.credit.companyView(s).streak.text, /Quartale in Folge/);
  const before = s.fair;
  const sl0 = streakLog(s.fund);
  // Vorjahresquartal hoch ansetzen: sonst kann ein starker Wachstumstrend trotz Enttäuschung noch „gesteigert“ melden (zufallsabhängig)
  if (s.fund.quarters.length >= 4) s.fund.quarters.at(-4).eps = Math.abs(s.fund.quarters.at(-4).eps) * 10 + 10;
  forceEarnings(g, s, -0.35);
  assert.ok(s.fund.streak.beat === 0 && s.fund.streak.yoy === 0, 'Serie gerissen');
  assert.ok(s.fund.streak.hit > 0.02, `Enttäuschungsabschlag ${s.fund.streak.hit}`);
  const drop = streakLog(s.fund) - sl0;
  assert.ok(drop < -0.04, `Aufgeld weg + Abschlag (${drop})`);
  assert.ok(s.fair < before, 'Kurs fällt');
  const causes = g.causes.view(s.symbol)[0]?.items ?? [];
  assert.ok(causes.some((c) => /Gewinnserie gerissen/.test(c.label) && c.pct < -3), `Ursache gebucht: ${JSON.stringify(causes.map((c) => c.label))}`);
  assert.ok(g.news.some((x) => x.symbol === s.symbol && /Gewinnserie nach \d+ Quartalen gerissen/.test(x.title)));
  // Abschlag klingt ab
  const hit = s.fund.streak.hit;
  for (let i = 0; i < 10; i++) { g.day += 1; g.econ.newDay(); }
  assert.ok(s.fund.streak.hit < hit * 0.9, 'Abschlag klingt ab');
  // längere Serie → größerer Abschlag
  assert.ok(streakHit(8) > streakHit(4) && streakHit(2) === 0);
});

test('Branchenausblick: Konjunktur, Zinsen und Stimmung wirken in die richtige Richtung, zinsabhängige Branchen stärker', () => {
  const macro = { published: { gdp: TREND_GDP, inflation: INFL_TARGET }, sectorMood: {}, moodAvg: {} };
  const base = computeOutlook({ macro, rateEff: NEUTRAL_RATE });
  for (const o of Object.values(base)) assert.ok(Math.abs(o.total) < 0.05, `${o.sector} neutral`);
  const boom = computeOutlook({ macro: { ...macro, published: { gdp: TREND_GDP + 2, inflation: INFL_TARGET } }, rateEff: NEUTRAL_RATE });
  assert.ok(boom.industry.total > 0.5 && boom.auto.total > 0.5, 'Aufschwung hebt zyklische Branchen');
  assert.ok(boom.industry.total > boom.pharma.total, 'Industrie zyklischer als Pharma');
  const hike = computeOutlook({ macro, rateEff: NEUTRAL_RATE + 2 });
  assert.ok(hike.industry.total < -0.5 && hike.energy.total < -0.5, 'Zinsanstieg trifft Bau und Versorger');
  assert.ok(hike.banks.total > 0, 'Banken profitieren von der Zinsmarge');
  assert.ok(Math.abs(hike.industry.total) > Math.abs(hike.tech.total), 'zinsabhängige Branchen stärker');
  assert.ok(hike.industry.reasons[0].label.startsWith('Zinsen'));
  const mood = computeOutlook({ macro: { ...macro, moodAvg: { defense: 0.5 } }, rateEff: NEUTRAL_RATE });
  assert.ok(mood.defense.total > 1);
  // im Spiel: Konjunkturdaten heben den Ausblick → innerer Wert steigt, Ursache gebucht
  const { g } = newGame();
  const ind = stocks(g).find((s) => s.sector === 'industry');
  const fv0 = g.econ.valueOf(ind, g.econ.ctx()), fair0 = ind.fair;
  g.macro.published = { ...(g.macro.published ?? {}), gdp: TREND_GDP + 2.5 };
  g.econ.updateOutlook('Test');
  assert.ok(g.econ.valueOf(ind, g.econ.ctx()) > fv0, 'innerer Wert steigt');
  assert.ok(ind.fair > fair0, 'fairer Kurs folgt');
  const causes = g.causes.view(ind.symbol)[0]?.items ?? [];
  assert.ok(causes.some((c) => /^Branchenausblick .*besser/.test(c.label)), JSON.stringify(causes));
  const view = g.econ.publicMacro().outlook;
  assert.ok(view.find((o) => o.sector === 'industry').total > 0.5);
  assert.ok(g.company(ind.symbol)?.outlook ?? true);
});

test('Ratingwanderung: mehr Schulden → Herabstufung mit Meldung und Kursreaktion; Länderobergrenze', () => {
  const { g } = newGame();
  const s = stocks(g).filter((x) => !x.fund.bs.bank).sort((a, b) => a.fund.cr.n - b.fund.cr.n)[3];
  const n0 = s.fund.cr.n;
  const fv0 = g.econ.valueOf(s, g.econ.ctx());
  const bond = corpBonds(g).find((b) => b.issuer === s.symbol);
  const m = metrics(s);
  s.fund.bs.nd = m.ebitda * 6.5; s.fund.bs.debt = s.fund.bs.nd + s.fund.bs.cash;
  for (let i = 0; i < 4; i++) g.credit.review(s, 'Test');
  const n1 = s.fund.cr.n;
  assert.ok(n1 >= n0 + 3, `Herabstufung ${RATINGS[n0]} → ${RATINGS[n1]}`);
  assert.ok(g.news.some((x) => String(x.id).startsWith('crate-') && x.symbol === s.symbol && /senkt das Rating/.test(x.title)));
  assert.ok(g.econ.valueOf(s, g.econ.ctx()) <= fv0 + 1e-9, 'Aktie nicht höher bewertet');
  assert.ok(g.credit.history.some((h) => h.symbol === s.symbol && h.kind === 'down'));
  assert.ok(s.fund.cr.hist.length >= 1);
  if (bond) assert.ok(g.credit.spread(bond) > spreadPp(n0) * 0.69, 'Aufschlag der Anleihe weiter');
  // Kalender: Überprüfung bei Ausblick ≠ stabil
  s.fund.cr.outlook = 'negativ';
  s.fund.nextEarningsDay = g.day + 3;
  assert.ok(g.calendar().items.some((i) => i.kind === 'rating' && i.symbol === s.symbol));
  // Schulden zurück: Hochstufung
  s.fund.bs.nd = 0; s.fund.bs.debt = s.fund.bs.cash;
  for (let i = 0; i < 6; i++) g.credit.review(s, 'Test');
  assert.ok(s.fund.cr.n < n1, 'Hochstufung nach Schuldenabbau');
  // Länderobergrenze: kein Unternehmen deutlich besser als der Staat
  g.gov.budget.rating = 'BBB';
  const best = stocks(g).sort((a, b) => a.fund.cr.n - b.fund.cr.n)[0];
  best.fund.cr.val = 0; best.fund.cr.n = 0;
  g.credit.review(best, 'Test');
  assert.ok(best.fund.cr.n >= 3, `Obergrenze durch Staatsrating (${RATINGS[best.fund.cr.n]})`);
});

test('Unternehmensanleihe: Kurs fällt bei steigenden Zinsen und bei Herabstufung, Stückzinsen wie bei WIB2', () => {
  const { g } = newGame();
  const b = corpBonds(g).find((x) => !isHighYield(g.credit.notch(x.issuer)));
  const s = g.stocks.get(b.issuer);
  const val = () => g.assets.value(b, g.econ.ctx());
  const v0 = val();
  const info0 = g.assets.info(b);
  const gov = g.assets.yieldAtT(b.maturity);
  assert.ok(Math.abs(info0.yield - (gov + g.credit.spread(b))) < 0.15, `Rendite = Staat + Aufschlag (${info0.yield} vs ${gov} + ${g.credit.spread(b)})`);
  assert.ok(Number.isFinite(info0.accrued) && info0.accrued >= 0, 'Stückzinsen');
  const { rate } = g.macro;
  g.macro.rate = rate + 1;
  const v1 = val();
  g.macro.rate = rate;
  assert.ok(v1 < v0 * 0.995, `Zins +1 Pp. → Kurs ${v0.toFixed(2)} → ${v1.toFixed(2)}`);
  const n0 = s.fund.cr.n;
  s.fund.cr.n = n0 + 4;
  const v2 = val();
  s.fund.cr.n = n0;
  assert.ok(v2 < v0 * 0.97, `Herabstufung um 4 Stufen → Kurs ${v0.toFixed(2)} → ${v2.toFixed(2)}`);
  // Market Maker: Hochzins breiter
  const hy = corpBonds(g).find((x) => isHighYield(g.credit.notch(x.issuer)));
  assert.ok(g.credit.mmWiden(hy) > g.credit.mmWiden(b));
  // Ansicht
  const c = g.company?.(b.symbol) ?? null;
  if (c) assert.ok(c.credit?.issuer === s.symbol, 'Detailansicht mit Emittent');
});

test('Ausfall: Anleihe zum Restwert abgerechnet, Orders gelöscht, Aktie bricht ein, Neuemission', async () => {
  const { g } = newGame();
  const b = corpBonds(g).find((x) => isHighYield(g.credit.notch(x.issuer))) ?? corpBonds(g)[0];
  const s = g.stocks.get(b.issuer);
  const p = (await g.register({ name: 'Gläubigerin', password: 'geheim123' })).player;
  const q = (await g.register({ name: 'Leerverkäufer', password: 'geheim123' })).player;
  p.positions[b.symbol] = { qty: 100, avgCost: 95 };
  q.positions[b.symbol] = { qty: -20, avgCost: 98 };
  const cashP = p.cash, cashQ = q.cash;
  const fv0 = g.econ.valueOf(s, g.econ.ctx());
  const shares0 = s.shares;
  const r = g.credit.default(s, 0.35);
  assert.equal(r.recovery, 0.35);
  assert.ok(!(p.positions[b.symbol]?.qty), 'Anleihe ausgebucht');
  assert.ok(!(q.positions[b.symbol]?.qty), 'Leerverkauf eingedeckt');
  assert.ok(Math.abs(p.cash - (cashP + 100 * 35)) < 0.01, `Restwert gutgeschrieben (${p.cash - cashP})`);
  assert.ok(Math.abs(q.cash - (cashQ - 20 * 35 - (q.tax?.paid ?? 0))) < 0.01, 'Leerverkäufer zahlt den Restwert (Gewinn: abzüglich Abgeltungsteuer)');
  assert.ok(g.news.some((x) => String(x.id).startsWith('default-') && x.symbol === s.symbol));
  assert.ok(s.shares > shares0 * 10, 'Gläubiger übernehmen die Mehrheit');
  assert.ok(g.econ.valueOf(s, g.econ.ctx()) < fv0 * 0.25, 'Aktie bricht ein');
  assert.ok(s.fund.cr.n >= 13 && s.fund.cr.n < 16, `neue Note ${RATINGS[s.fund.cr.n]}`);
  assert.equal(s.fund.cr.defaulted, g.day);
  assert.ok(Math.abs(b.last - 100) < 15, `Neuemission nahe pari (${b.last})`);
  assert.equal(g.credit.stats.defaults, 1);
  assert.ok(g.credit.bondView(b).lastDefault?.recovery === 0.35);
});

test('Alter Spielstand ohne Bilanzen und Ratings: wird beim Laden ergänzt, Werte bleiben stabil', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-credit-old-'));
  const { g } = newGame(dir);
  const fv = Object.fromEntries(stocks(g).map((s) => [s.symbol, s.fv]));
  g.flush(true);
  g.store.close();
  const store = new Store(dir);
  const { meta } = store.load();
  delete meta.credit;
  for (const sym of CORP_BONDS.map((x) => x.symbol)) delete meta.stocks[sym];
  for (const v of Object.values(meta.stocks)) if (v.fund) { delete v.fund.bs; delete v.fund.cr; delete v.fund.streak; }
  delete meta.macro.moodAvg;
  store.write({ meta });
  store.close();
  const g2 = new Game({ store: new Store(dir), now: () => Date.now() });
  for (const s of stocks(g2)) {
    assert.ok(s.fund.bs && s.fund.cr, `${s.symbol} ergänzt`);
    assert.ok(Math.abs(s.fv / fv[s.symbol] - 1) < 0.03, `${s.symbol}: innerer Wert stabil (${fv[s.symbol]} → ${s.fv})`);
  }
  assert.equal(corpBonds(g2).length, CORP_BONDS.length, 'Unternehmensanleihen ergänzt');
  g2.econ.newDay();
  for (let i = 0; i < 20; i++) g2.econ.step(1000, true);
  g2.flush(true);
  const saved = g2.store.load().meta;
  assert.ok(saved.credit, 'Ratingzustand gespeichert');
  assert.ok(Object.values(saved.stocks).some((v) => v.fund?.bs), 'Bilanz gespeichert');
});

test('Computerfirmen bitgleich mit Buchhaltung Stufe 2: Fortschreibung, Kennzahlen und Note unverändert, kein Spiegel', () => {
  const { effNd, effDebt, effCash } = fundamentalsMod;
  const { g } = newGame();
  const ops = (s) => {
    const ev = { quarter: { eps: s.fund.consensus * 1.03, surprise: 0.03, label: 'Q1/1' }, dividend: s.fund.consensus * 0.3 };
    g.credit.onEarnings(s, ev, g.econ.ctx());
    g.credit.onCapitalIncrease(s, 1e6);
    g.credit.onBuyback(s, 5e5);
    g.credit.onPayout(s, 2e5);
    g.credit.onWorkingCapital(s, 0);
    assert.equal(g.credit.syncFromLedger(s), false, `${s.symbol}: kein Spiegel`);
    const b = s.fund.bs;
    if (!b.bank) { assert.equal(effNd(b), b.nd); assert.equal(effDebt(b), b.debt); assert.equal(effCash(b), b.cash); }
    return JSON.stringify({ bs: b, m: metrics(s), n: g.credit.notch(s.symbol), fv: g.econ.fv(s), cap: g.credit.payoutCapacity(s) });
  };
  let n = 0;
  for (const s of stocks(g)) {
    const snap = JSON.stringify(s.fund);
    settings.game.firmAcc = 0;
    const a = ops(s);
    s.fund = JSON.parse(snap);
    settings.game.firmAcc = 2;
    const b = ops(s);
    s.fund = JSON.parse(snap);
    assert.equal(b, a, `${s.symbol} weicht ab`);
    n++;
  }
  settings.game.firmAcc = 0;
  assert.ok(n > 10);
});
