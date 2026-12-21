// Inflation spürbar machen (#99, kaufkraft.js): Preisindex je Handelstag, Migration älterer Welten, reale Rendite
// (auch Deflation), Kaufkraftverlust des Bargelds (auch ohne Bargeld), Felder in Depot, Rangliste und MCP, Coach-Hinweis.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kk-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { portfolio } = await import('./game/views.js');
const { createMacro } = await import('./world.js');
const KK = await import('./kaufkraft.js');
const { cpiStep, advanceCpi, migrateCpi, cpiAt, realReturnPct, priceChangePct, cashLoss, cashLossAtRate, trackCash, cashDaysHint, CASH_SHARE } = KK;

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false });
settings.news.enabled = false;

const near = (a, b, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≠ ${b}`);
function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-kk-g-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

// ---------------------------------------------------------------- Rechnung
test('Tagesschritt: ein Spieljahr Handelstage ergibt genau die Jahresinflation; Rate begrenzt wie im Makromodell', () => {
  near(cpiStep(2, 32) ** 32, 1.02, 1e-12);
  near(cpiStep(2, 252) ** 252, 1.02, 1e-12);
  near(cpiStep(-1, 84) ** 84, 0.99, 1e-12, 'Deflation');
  assert.equal(cpiStep(0, 252), 1);
  near(cpiStep(50, 1), 1.12, 1e-12, 'höchstens 12 %');
  near(cpiStep(-9, 1), 0.98, 1e-12, 'höchstens −2 %');
  assert.equal(cpiStep(NaN, 252), 1, 'ungültige Rate: keine Veränderung');
  assert.ok(Number.isFinite(cpiStep(2, 0)), 'Spieljahr 0 fällt nicht um');
});

test('Preisindex fortschreiben: Verlauf bleibt knapp und reicht ein Spieljahr zurück', () => {
  const m = { inflation: 2 };
  migrateCpi(m, 0);
  assert.equal(m.cpi, 1);
  assert.deepEqual(m.cpiHist, [[0, 1]]);
  const dpy = 252;
  for (let d = 1; d <= 3 * dpy; d++) advanceCpi(m, d, dpy);
  near(m.cpi, 1.02 ** 3, 1e-9);
  assert.ok(m.cpiHist.length <= 60, `Verlauf zu lang: ${m.cpiHist.length}`);
  const ago = cpiAt(m, 3 * dpy - dpy);
  assert.ok(ago !== null, 'Stand vor einem Spieljahr vorhanden');
  near(m.cpi / ago, 1.02, 0.001, 'ein Jahr Preisanstieg');
  assert.equal(cpiAt(m, -5), null, 'vor dem Verlauf: nichts');
  // kurzes Spieljahr (Zeitraffer): eine Stichprobe je Tag, trotzdem begrenzt
  const t = { inflation: 3 };
  for (let d = 1; d <= 200; d++) advanceCpi(t, d, 32);
  assert.ok(t.cpiHist.length <= 40 && cpiAt(t, 200 - 32) > 0);
});

test('Migration des Makrozustands: fehlender oder kaputter Index beginnt bei 1, vorhandener bleibt', () => {
  const old = createMacro();
  delete old.cpi; delete old.cpiHist;
  migrateCpi(old, 17);
  assert.equal(old.cpi, 1);
  assert.deepEqual(old.cpiHist, [[17, 1]]);
  for (const bad of [0, -1, NaN, null, 'x']) {
    const m = { cpi: bad, cpiHist: [[1, 'x'], null, [2, 1.01]] };
    migrateCpi(m);
    assert.equal(m.cpi, 1, String(bad));
    assert.deepEqual(m.cpiHist, [[2, 1.01]], 'ungültige Stichproben fallen heraus');
  }
  const keep = { cpi: 1.0345, cpiHist: [[3, 1.0345]] };
  migrateCpi(keep, 9);
  assert.equal(keep.cpi, 1.0345);
  assert.deepEqual(keep.cpiHist, [[3, 1.0345]]);
  assert.equal(createMacro().cpi, 1, 'neue Welt');
});

test('Reale Rendite: Inflation, Deflation, ohne Preisänderung und ohne gültigen Index', () => {
  near(realReturnPct(5, 1, 1.02), (1.05 / 1.02 - 1) * 100, 1e-12);
  near(realReturnPct(0, 1, 1.03), (1 / 1.03 - 1) * 100, 1e-12, 'nominal null, real Verlust');
  near(realReturnPct(-10, 1, 1.02), (0.9 / 1.02 - 1) * 100, 1e-12);
  // Deflation: real besser als nominal
  near(realReturnPct(0, 1, 0.98), (1 / 0.98 - 1) * 100, 1e-12);
  assert.ok(realReturnPct(3, 1.05, 1.029) > 3);
  // gleicher Index: real = nominal; Bezug ist der Start, nicht 1
  near(realReturnPct(4.2, 1.07, 1.07), 4.2, 1e-12);
  near(realReturnPct(4, 1.03, 1.05), (1.04 / (1.05 / 1.03) - 1) * 100, 1e-12);
  for (const [s, n] of [[0, 1], [1, 0], [NaN, 1], [undefined, 1.1]]) assert.equal(realReturnPct(7, s, n), 7);
  assert.equal(realReturnPct(NaN, 1, 1.02), (1 / 1.02 - 1) * 100);
  near(priceChangePct(1, 1.02), 2, 1e-9);
  assert.equal(priceChangePct(0, 1.02), 0);
});

test('Kaufkraftverlust des Bargelds: Betrag, Deflation, kein und negatives Guthaben', () => {
  near(cashLoss(100_000, 1, 1.02), 100_000 * (1 - 1 / 1.02), 1e-6);
  assert.ok(cashLoss(100_000, 1, 0.98) < 0, 'Deflation: Kaufkraft gewonnen');
  assert.equal(cashLoss(0, 1, 1.05), 0);
  assert.equal(cashLoss(-5000, 1, 1.05), 0, 'ein Minus ist eine Schuld');
  assert.equal(cashLoss(1000, 0, 1.05), 0);
  near(cashLossAtRate(50_000, 2), 50_000 * (1 - 1 / 1.02), 1e-6);
  assert.equal(cashLossAtRate(0, 2), 0);
  assert.ok(cashLossAtRate(50_000, -1) < 0);
  assert.equal(cashDaysHint(252), 21);
  assert.equal(cashDaysHint(32), 5, 'mindestens fünf Handelsschlüsse');
});

// ---------------------------------------------------------------- im Spiel
test('Handelstage schreiben den Index fort (Tagesbeginn); neue Depots starten beim aktuellen Index', async () => {
  const ctx = setup();
  const { g, clock } = ctx;
  assert.equal(g.macro.cpi, 1);
  const a = await reg(g, 'Anfang');
  assert.equal(a.cpiStart, 1);
  assert.equal(a.cashDays, 0);
  const day0 = g.day;
  for (let idx = 1; idx <= 3; idx++) {
    clock.t = g.clock.turboEpoch + idx * settings.game.dayMs + 2000;
    for (let i = 0; i < 3; i++) { clock.t += 1000; g.tick(); }
  }
  assert.ok(g.day > day0, `Handelstag weiter (${day0} → ${g.day})`);
  assert.notEqual(g.macro.cpi, 1, 'Index bewegt sich mit der Inflation');
  assert.ok(g.macro.cpiHist.length >= 1 && g.macro.cpiHist.at(-1)[1] === g.macro.cpi);
  const b = await reg(g, 'Spaeter');
  assert.equal(b.cpiStart, g.macro.cpi, 'Einstieg: Bezug ist der Index beim Start');
  assert.equal(a.cpiStart, 1, 'bestehendes Depot behält seinen Bezug');
});

test('Depot: Felder der Kaufkraft (Hauptdepot), mit und ohne Bargeld; Battle-Depot ohne', async () => {
  const { g } = setup();
  const p = await reg(g, 'Kasse');
  g.macro.cpi = 1.03;
  g.macro.published.inflation = 2.5;
  p.cpiStart = 1;
  p.cash = g.cfg.startCash;
  const k = portfolio(g, p).kaufkraft;
  for (const f of ['cpi', 'cpiStart', 'priceChangePct', 'realReturnPct', 'inflationPct', 'cashLossStart', 'cashLossYear', 'yearBasis', 'yearPriceChangePct', 'cashDays', 'cashDaysHint']) assert.ok(f in k, f);
  near(k.priceChangePct, 3, 1e-9);
  const pf = portfolio(g, p);
  near(k.realReturnPct, ((1 + pf.returnPct / 100) / 1.03 - 1) * 100, 1e-9);
  near(k.cashLossStart, Math.round(g.cfg.startCash * (1 - 1 / 1.03) * 100) / 100, 0.011);
  assert.equal(k.yearBasis, 'rate', 'noch kein Spieljahr Verlauf');
  near(k.cashLossYear, Math.round(cashLossAtRate(g.cfg.startCash, 2.5) * 100) / 100, 0.011);
  assert.equal(k.inflationPct, 2.5);
  // ohne Bargeld: kein Verlust, reale Rendite trotzdem
  p.cash = 0;
  const z = portfolio(g, p).kaufkraft;
  assert.equal(z.cashLossStart, 0);
  assert.equal(z.cashLossYear, 0);
  assert.ok(Number.isFinite(z.realReturnPct));
  // Deflation: Gewinn an Kaufkraft (negativer Verlust), reale Rendite über der nominalen
  p.cash = g.cfg.startCash;
  g.macro.cpi = 0.99;
  const d = portfolio(g, p);
  assert.ok(d.kaufkraft.cashLossStart < 0);
  assert.ok(d.kaufkraft.realReturnPct > d.returnPct);
  // Verlauf über ein Spieljahr: Basis „hist“
  const dpy = g.cfg.daysPerYear;
  g.macro.cpi = 1.05;
  g.macro.cpiHist = [[g.day, 1.0], [g.day + dpy, 1.05]];
  g.day += dpy;
  const h = portfolio(g, p).kaufkraft;
  assert.equal(h.yearBasis, 'hist');
  near(h.yearPriceChangePct, 5, 1e-9);
  near(h.cashLossYear, Math.round(g.cfg.startCash * (1 - 1 / 1.05) * 100) / 100, 0.011);
  // Battle-Depot: keine Kaufkraft-Felder
  const acc = { id: 'b:test', owner: p.id, kind: 'battle', cash: 10_000, positions: {}, startCash: 10_000 };
  assert.equal(portfolio(g, acc).kaufkraft, undefined);
});

test('Rangliste: reale Rendite je Zeile und eigene Ansicht „Real“; Reihenfolge und Ränge der Gesamtwertung unverändert', async () => {
  const { g } = setup();
  for (const p of g.players.values()) p.trades = 0;
  const a = await reg(g, 'Frueh'), b = await reg(g, 'Spaet'), c = await reg(g, 'Mitte');
  const before = () => { const bd = g.prog.refresh(); return { order: bd.equity.map((r) => r.name), ranks: [a, b, c].map((p) => g.prog.rankOf(p.id)?.rank) }; };
  const S = g.cfg.startCash;
  a.cash = S * 1.05; b.cash = S * 1.04; c.cash = S * 1.02;
  for (const p of [a, b, c]) { p.trades = 10; p.cpiStart = 1; p.eqHist = [p.cash]; }
  g.macro.cpi = 1;
  const ref = before();   // ohne Preisänderung
  // Preise steigen; Spaet ist später eingestiegen (höherer Bezug) und liegt real vorn
  g.macro.cpi = 1.05;
  b.cpiStart = 1.03;
  const bd = g.prog.refresh();
  assert.deepEqual(bd.equity.map((r) => r.name), ref.order, 'Gesamtwertung: gleiche Reihenfolge');
  assert.deepEqual([a, b, c].map((p) => g.prog.rankOf(p.id)?.rank), ref.ranks, 'Ränge unverändert');
  const row = (list, n) => list.find((r) => r.name === n);
  near(row(bd.equity, 'Frueh').realPct, (row(bd.equity, 'Frueh').returnPct / 100 + 1) / 1.05 * 100 - 100, 1e-9);
  near(row(bd.equity, 'Spaet').realPct, ((1 + row(bd.equity, 'Spaet').returnPct / 100) / (1.05 / 1.03) - 1) * 100, 1e-9);
  assert.deepEqual(bd.real.map((r) => r.name).filter((n) => ['Frueh', 'Spaet', 'Mitte'].includes(n)), ['Spaet', 'Frueh', 'Mitte'], 'Ansicht „Real“ nach realer Rendite');
  for (const r of bd.real) assert.ok(!('id' in r) && !('latentTax' in r), 'nichts Privates');
  assert.equal(row(bd.real, 'Spaet').rank, row(bd.equity, 'Spaet').rank, 'Rang bleibt der der Gesamtwertung');
  assert.ok(bd.prices && Number.isFinite(bd.prices.seasonPct) && bd.prices.cpi === 1.05);
  // MCP-Rangliste trägt realPct
  const { TOOL_MAP } = await import('./mcptools.js');
  const out = TOOL_MAP.get('get_leaderboard').run({ game: g, p: a }, {});
  assert.ok(out.data.items.length >= 3 && out.data.items.every((x) => Number.isFinite(x.realPct)));
  const dp = TOOL_MAP.get('get_portfolio').run({ game: g, p: a }, {});
  assert.ok(dp.data.kaufkraft && Number.isFinite(dp.data.kaufkraft.realReturnPct) && /reale Rendite/.test(dp.text));
});

test('Coach-Hinweis Kaufkraft: Fassungen aus dem Offline-Korpus mit den eigenen Zahlen, wechselnd je Tag', async () => {
  const { g } = setup();
  const p = await reg(g, 'Zahlenfreund');
  p.cash = g.cfg.startCash;
  for (let i = 0; i < cashDaysHint(g.cfg.daysPerYear) + 2; i++) trackCash(g);
  g.macro.published.inflation = 3.5;
  g.macro.cpi = 1.02;
  p.cpiStart = 1;
  const de0 = (x) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 }).format(x);
  const texts = new Set(), kurz = new Set();
  const day0 = g.day;
  for (let d = 0; d < 8; d++) {
    g.day = day0 + d;
    const kt = g.coach.tips(p).find((t) => t.id === 'kaufkraft');
    assert.ok(kt, 'Hinweis da');
    const kk = portfolio(g, p).kaufkraft;
    assert.match(kt.text, /Kaufkraft/);
    assert.ok(kt.detail.includes(de0(kk.cashLossYear)), `Verlust im Jahr in der Erklärung: ${kt.detail}`);
    assert.ok(kt.detail.includes(de0(p.cash)), 'Bargeld in der Erklärung');
    assert.doesNotMatch(`${kt.title} ${kt.text} ${kt.detail}`, /[\u{1F300}-\u{1FAFF}\u{2190}-\u{21FF}]/u);
    assert.deepEqual(g.coach.tips(p).find((t) => t.id === 'kaufkraft'), kt, 'gleicher Tag: gleicher Text (kein Flackern)');
    texts.add(kt.detail); kurz.add(kt.text);
  }
  g.day = day0;
  assert.ok(texts.size >= 4, `nur ${texts.size} verschiedene Erklärungen`);
  assert.ok(kurz.size >= 2, 'Kurztext wechselt');
});

test('Saisonwechsel: Depots und Saison beziehen sich auf den Index zum Saisonstart', async () => {
  const { g } = setup();
  const p = await reg(g, 'Wechsel');
  g.macro.cpi = 1.042;
  g.endSeason();
  assert.equal(p.cpiStart, 1.042);
  assert.equal(g.season.cpiStart, 1.042);
  assert.equal(portfolio(g, p).kaufkraft.priceChangePct, 0);
  near(g.prog.refresh().prices.seasonPct, 0, 1e-12);
});

test('Migration bestehender Welten: Index 1 beim Laden, Depots und Saison mit Bezug 1; vorhandener Index übersteht den Neustart', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const p = await reg(g, 'Altbestand');
  delete g.macro.cpi; delete g.macro.cpiHist; delete g.season.cpiStart;
  delete p.cpiStart; delete p.cashDays;
  g.markDirty(p); g.metaDirty = true;
  g.flush(true);
  g.store.close?.();
  const g2 = new Game({ store: new Store(dir) });
  assert.equal(g2.macro.cpi, 1);
  assert.deepEqual(g2.macro.cpiHist, [[g2.day, 1]]);
  assert.equal(g2.season.cpiStart, 1);
  const p2 = g2.byName('Altbestand');
  assert.equal(p2.cpiStart, 1);
  assert.equal(p2.cashDays, 0);
  assert.equal(portfolio(g2, p2).kaufkraft.realReturnPct, portfolio(g2, p2).returnPct, 'direkt nach der Migration: real = nominal');
  // vorhandener Index bleibt erhalten
  g2.macro.cpi = 1.0123;
  g2.metaDirty = true;
  g2.flush(true);
  g2.store.close?.();
  const g3 = new Game({ store: new Store(dir) });
  assert.equal(g3.macro.cpi, 1.0123);
  assert.equal(g3.byName('Altbestand').cpiStart, 1);
  g3.store.close?.();
});

test('Bargeld-Tage zählen zum Schluss; Coach weist nach langer Bargeldphase ruhig auf die Kaufkraft hin', async () => {
  const { g } = setup();
  const p = await reg(g, 'Sparfuchs');
  p.cash = g.cfg.startCash;
  const hint = cashDaysHint(g.cfg.daysPerYear);
  for (let i = 0; i < hint; i++) trackCash(g);
  assert.equal(p.cashDays, hint);
  assert.ok(CASH_SHARE <= 1 && CASH_SHARE > 0);
  g.macro.published.inflation = 2.5;
  g.macro.cpi = 1.01;
  p.cpiStart = 1;
  const tips = g.coach.tips(p);
  const kt = tips.find((t) => t.id === 'kaufkraft');
  assert.ok(kt, `Hinweis fehlt: ${tips.map((t) => t.id).join(', ')}`);
  assert.equal(kt.level, 'hint', 'Hinweis, keine Warnung');
  assert.ok(!tips.some((t) => t.id === 'bargeld'), 'nicht doppelt mit dem Bargeld-Hinweis');
  assert.match(kt.text, /Kaufkraft/);
  assert.doesNotMatch(`${kt.title} ${kt.text} ${kt.detail}`, /[\u{1F300}-\u{1FAFF}\u{2190}-\u{21FF}]/u, 'keine Emojis oder Pfeile');
  // Deflation: kein Hinweis
  g.macro.published.inflation = -1;
  assert.ok(!g.coach.tips(p).some((t) => t.id === 'kaufkraft'));
  // investiert: Zähler fällt auf 0, Hinweis verschwindet
  g.macro.published.inflation = 2.5;
  const st = [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted);
  p.positions[st.symbol] = { qty: Math.floor(p.cash * 0.8 / st.last), avgCost: st.last };
  p.cash -= p.positions[st.symbol].qty * st.last;
  trackCash(g);
  assert.equal(p.cashDays, 0);
  assert.ok(!g.coach.tips(p).some((t) => t.id === 'kaufkraft'));
});
