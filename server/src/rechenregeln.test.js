// Gesamtprüfung, Paket B (docs/BALANCING.md 67): Zufallsreihenfolge, Dividenden bis zum Verfall, genauer Gewinn je Aktie,
// Tippspiel, Sharpe, RSI, laufende Rendite, Prototyp-Signal, Elo gegen den Index-Bot, erklärte Bewegung, Umsatzband,
// Beschäftigte der Computerfirmen, Obergrenze der Note, Mehrheit bei Fusionen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rr-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { shuffled } = await import('./util.js');
const { sharpeOf, SHARPE_VOL_MIN } = await import('./progress.js');
const { rsiOf } = await import('./mstats.js');
const chart = await import('../public/js/chartosc.js');
const { explainedShare } = await import('./marketwhy.js');
const { STAGE_SIGNAL } = await import('./firmrules.js');
const { BOT_ELO } = await import('./battles.js');
const { revBand, REV_BAND } = await import('./accrules.js');
const CR = await import('./credit.js');
const M = await import('./margins.js');
const { COMPANIES, OLD_DESC } = await import('./world.js');
const { EARN_BASE, WARN_BASE, TIP_XP, tipPoints } = await import('./predict.js');
const { initFundamentals, dailyFundamentals } = await import('./fundamentals.js');
const { MERGER_MAJ } = await import('./merger.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, recallsEnabled: false, creditDefaultScale: 0 });
settings.news.enabled = false;

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-rr-'));
const mk = (d = dir()) => new Game({ store: new Store(d) });
const near = (a, b, eps, m = '') => assert.ok(Math.abs(a - b) <= eps, `${m} ${a} ≉ ${b} (±${eps})`);
function rng(seed) { let a = seed | 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const withRandom = (fn, r) => { const o = Math.random; Math.random = r; try { return fn(); } finally { Math.random = o; } };

test('M8: Zufallsreihenfolge – jedes Element steht an jeder Stelle gleich oft', () => {
  const r = rng(3), n = 5, N = 40_000, c = Array.from({ length: n }, () => Array(n).fill(0));
  const src = [0, 1, 2, 3, 4];
  for (let i = 0; i < N; i++) shuffled(src, r).forEach((x, k) => { c[x][k]++; });
  assert.deepEqual(src, [0, 1, 2, 3, 4], 'Vorlage bleibt unberührt');
  for (const row of c) for (const x of row) near(x / N, 1 / n, 0.01, 'Anteil');   // sort(() => Math.random() − 0,5) liegt bis 0,08 daneben
});

test('M3: Dividenden bis zum Verfall – gezählt werden echte Ex-Tage', () => {
  const g = mk(), s = g.stocks.get('VITA'), f = s.fund, qd = g.cfg.quarterDays;
  Object.assign(f, { pendingDividend: 0, exDivDay: null, lastDividend: 0.5, nextEarningsDay: g.day + 5 });   // Ex-Tag in 6 Tagen
  assert.equal(g.derivs.divUntil('VITA', 5), 0, 'Verfall vor dem Ex-Tag: keine Dividende');
  assert.equal(g.derivs.divUntil('VITA', 6), 0.5);
  assert.equal(g.derivs.divUntil('VITA', 5 + qd), 0.5);
  assert.equal(g.derivs.divUntil('VITA', 6 + qd), 1);
  Object.assign(f, { pendingDividend: 0.6, exDivDay: g.day + 1, nextEarningsDay: g.day + qd });
  near(g.derivs.divUntil('VITA', 1), 0.6, 1e-9, 'angekündigte Dividende');
  near(g.derivs.divUntil('VITA', qd + 1), 1.2, 1e-9);
});

test('M5: Gewinn je Aktie – billige Aktien rechnen so genau wie teure, kleine Kapitalmaßnahmen wirken', () => {
  const macro = mk().macro, qd = settings.game.quarterDays;
  const run = (k) => withRandom(() => {
    const c = COMPANIES.find((x) => x.symbol === 'NRLN');
    const s = { ...c, kind: 'stock', price: c.price * k, last: c.price * k, fair: c.price * k, shares: 1e9 / k };
    s.fund = initFundamentals(s, 0, 0);
    for (let d = 1; d <= 6 * qd; d++) dailyFundamentals(s, d, macro, qd);
    return { c: s.fund.consensus / k, q: s.fund.quarters.map((x) => x.eps / k) };
  }, rng(5));
  const a = run(1), b = run(1000);
  a.q.forEach((x, i) => near(x / b.q[i], 1, 0.01, 'Gewinn je Aktie'));       // auf Cent gerundet bis zu 8 % daneben
  near(a.c / b.c, 1, 0.01, 'Konsens');
  const g = mk(), s = g.stocks.get('NRLN');
  s.fund.consensus = 0.06;
  withRandom(() => g.corp.capitalIncrease(s, 0.06), () => 0.5);       // Abschlag 8,5 %: Verwässerung je Aktie 0,48 %
  near(s.fund.consensus, 0.0597, 1e-9, 'Kapitalerhöhung von 6 % senkt den Konsens');
});

test('M6/M7/B8: Tippspiel – Zahlenfrage gegen die Ausgangslage, Warnung zählt beim Tipp, XP je Tipp und Treffer', async () => {
  const g = mk();
  const p = (await g.register({ name: 'Zahlenfuchs', password: 'geheim123' })).player;
  // immer „Ja“ bei der gemessenen Quote: im Mittel kein Gewinn, auf keiner Stufe
  for (const lvl of [1, 2, 3]) {
    const x = { kind: 'earnings', n: 2, b: EARN_BASE, lvl };
    assert.ok(EARN_BASE * tipPoints({ ...x, hit: true }) + (1 - EARN_BASE) * tipPoints({ ...x, hit: false }) <= 0);
  }
  const s = g.stocks.get('VITA');
  assert.deepEqual(g.predict.earnBase('VITA'), { yes: EARN_BASE, no: 1 - EARN_BASE });
  const q = { id: 'q1', kind: 'earnings', status: 'open', v: 2, day: g.day + 1, lockAt: g.clock.now() + 1e6, symbol: 'VITA', text: 'Test', options: [['yes', 'Ja'], ['no', 'Nein']], answers: {} };
  g.predict.qs.push(q);
  s.fund.warningIssued = true;
  const pay = g.predict.publicQ(q, p).options.find((o) => o.key === 'no').pay;
  assert.ok(pay.every((x) => x.win <= 0.2), 'nach der Warnung bringt „Nein“ fast nichts');
  g.predict.tip(p, 'q1', 'no', 3);
  s.fund.warningIssued = false;
  near(q.bases[p.id].yes, WARN_BASE, 1e-9, 'Stand beim Tipp zählt');
  assert.equal(TIP_XP, 3);
  // vor der Umstellung angelegte Frage: ganze Punkte, gegen eins von zwei
  const alt = { ...q, id: 'q0', v: undefined, answers: {}, bases: undefined };
  assert.deepEqual(g.predict.publicQ(alt, p).options[0].pay.map((x) => [x.win, x.lose]), [[4, -4], [8, -12], [10, -22]]);
});

test('M4: Sharpe – Überrendite, Mindestschwankung, Mindestzahl; laufende Saison behält die alte Regel', async () => {
  assert.equal(sharpeOf(Array(19).fill(0.001), { min: 20 }), null, 'zu wenige Tage');
  const cash = Array.from({ length: 30 }, (_, i) => 1e-6 + (i % 2) * 1e-7);
  assert.ok(sharpeOf(cash, { min: 20, perYear: 252 }) < 0.02, 'fast nur Bargeld: Wert nahe 0 statt riesig');
  near(sharpeOf(Array.from({ length: 40 }, (_, i) => 0.001 + (i % 2 ? 0.01 : -0.01)), { perYear: 252 }), 0.001 * Math.sqrt(252) / (0.01 * Math.sqrt(40 / 39)), 1e-6);
  assert.equal(SHARPE_VOL_MIN, 0.02);
  const d = dir(), g = mk(d);
  assert.equal(g.prog.rules2On(), true, 'neues Spiel: sofort');
  const p = (await g.register({ name: 'Altbestand', password: 'geheim123' })).player;
  p.trades = 5; g.markDirty(p);
  g.prog.rules2From = undefined;   // Spielstand von vor der Regel
  g.flush(true); g.store.close();
  const g2 = mk(d);
  assert.equal(g2.prog.rules2On(), false, 'laufende Saison zu Ende wie begonnen');
  assert.equal(g2.prog.rules2From, g2.season.n + 1);
  // Clan mit einem einzigen gewerteten Mitglied behält seinen Rang bis zum Saisonwechsel
  const p2 = g2.players.get(p.id);
  p2.trades = settings.game.minTradesRanked;
  g2.clubs.clubs.set('solo', { id: 'solo', name: 'Alleingang', tag: 'SOL', open: true, founder: p.id, members: [{ id: p.id }] });
  g2.prog.refresh();
  assert.equal(g2.clubs.ranking().find((c) => c.id === 'solo').rank, 1);
  assert.equal(g2.prog.sharpeMin(), 5);
  g2.season.n += 1;
  assert.equal(g2.prog.rules2On(), true, 'ab der nächsten Saison');
  assert.equal(g2.clubs.ranking().find((c) => c.id === 'solo').rank, undefined, 'dann erst ab drei gewerteten Mitgliedern');
});

test('M9: RSI der Listen ist der RSI des Charts (Wilder)', () => {
  const r = rng(9), c = [100];
  for (let i = 0; i < 160; i++) c.push(c.at(-1) * (1 + (r() - 0.48) * 0.04));
  near(rsiOf(c), chart.rsiOf(c.map((x) => ({ c: x })), 14).at(-1), 0.051);
  assert.equal(rsiOf(c.slice(0, 10)), null);
});

test('M10: laufende Rendite einer Anleihe mit gleichbleibender Laufzeit = Kupon ÷ Kurs', () => {
  const g = mk(), b = [...g.stocks.values()].find((s) => s.kind === 'bond' && !s.matDay);
  b.last = 80;
  const i = g.assets.info(b);
  near(i.current, b.coupon / i.cleanPrice * 100, 1e-9);
  assert.ok(i.yield > i.current, 'die Marktrendite rechnet die nie eintretende Rückzahlung zu 100 € mit');
});

test('M12: Zwischenergebnisse der Entwicklung sind im Mittel neutral', () => {
  near(Object.values(STAGE_SIGNAL).reduce((a, x) => a + x.w * x.dp, 0), 0, 1e-9);
});

test('M13: Index-Bot hat fest 1.000 Elo', async () => {
  const g = mk();
  const p = (await g.register({ name: 'Duellant', password: 'geheim123' })).player;
  p.elo = 1400;
  g.bat.queueJoin(p, 'arena', 5, true);
  const bt = g.bat.active(p.id);
  assert.equal(bt.botElo, BOT_ELO);
  assert.equal(BOT_ELO, 1000);
  bt.botIndex = g.index().value * 2;   // Bot halbiert sich: sicherer Sieg
  bt.endsAt = 0;
  withRandom(() => g.bat.tick(), () => 0.5);
  if (bt.status === 'done') near(p.elo - 1400, bt.winner === p.name ? 16 * (1 - 1 / (1 + 10 ** (-400 / 400))) : 16 * (bt.winner ? 0 : 0.5) - 16 / (1 + 10 ** (-1)), 0.05, 'Elo gegen 1.000');
});

test('Marktanalyse: Erklärt ist nur, was die Bewegung trägt', () => {
  assert.equal(explainedShare({ nachrichten: 6 }, 6), 1);
  const x = explainedShare({ nachrichten: 10, handel: -4 }, 6);
  assert.ok(x < 0.75 && x > 0.6, `Ereignisse +10, Kurs +6: ${x}`);
  assert.equal(explainedShare({ nachrichten: 3, handel: -9 }, -6), 0, 'gegenläufig');
});

test('P1/E10: Umsatz laut Bericht höchstens 20 % neben den gebuchten Erlösen', () => {
  for (const [rev, led] of [[68.3, 31.2], [21.5, 10.4], [5, 31.2], [33, 31.2], [0.4, 0.1], [7.77, 0.3]]) {
    const x = revBand(rev, led);
    assert.ok(x >= led * (1 - REV_BAND) - 1e-9 && x <= led * (1 + REV_BAND) + 1e-9, `${rev} / ${led} → ${x}`);
  }
  assert.equal(revBand(33, 31.2), 33, 'im Band unverändert');
  assert.equal(revBand(12, 0), 12, 'ohne Erlöse unverändert');
});

test('P2/P3: Beschäftigte passen zum Umsatz, Verlust-Texte nur bei Verlust; alter Spielstand springt nicht', () => {
  const d = dir(), g = mk(d);
  const hi = { banks: 3.5e6, energy: 7e6, realestate: 4e6, logistics: 3e6, utilities: 2e6 };
  for (const s of g.stocks.values()) {
    if (s.kind !== 'stock' || !COMPANIES.some((c) => c.symbol === s.symbol)) continue;
    const q = s.fund.quarters.slice(-4), rev = q.reduce((a, x) => a + x.revenue, 0) * 1e6 / s.employees;
    assert.ok(rev > 3e4 && rev < (hi[s.sector] ?? 2.2e6), `${s.symbol}: ${Math.round(rev / 1e3)} Tsd. € je Kopf`);
    if (/noch mit Verlust/.test(s.desc)) assert.ok(q.reduce((a, x) => a + x.eps, 0) < 0, `${s.symbol}: Text nennt Verlust`);
  }
  // Umsatz nach alter Marge und alter Kurztext im Spielstand
  const s = g.stocks.get('RADL'), k = M.baseMargin(s, { model: true }) / M.baseMargin(s);
  assert.ok(k < 0.5);
  delete s.fund.revM;
  const neu = s.fund.quarters.map((q) => q.revenue);
  for (const q of s.fund.quarters) q.revenue = Math.round(q.revenue / k * 10) / 10;
  if (g.story?.by?.RADL) g.story.by.RADL.short = OLD_DESC.RADL;
  const all = (x) => Object.fromEntries([...x.stocks.values()].filter((y) => y.kind === 'stock').map((y) => [y.symbol, [y.last, y.fair, y.fund.consensus, x.econ.fv(y)]]));
  const before = all(g);
  g.story?.saver?.mark?.();
  g.flush(true); g.store.close();
  const g2 = mk(d), after = all(g2);
  for (const [sym, a] of Object.entries(before)) a.forEach((x, i) => near(after[sym][i] / x, 1, 1e-6, `${sym} ${['Kurs', 'fairer Kurs', 'Konsens', 'innerer Wert'][i]}`));
  g2.stocks.get('RADL').fund.quarters.forEach((q, i) => near(q.revenue / neu[i], 1, 0.01, 'Umsatz umgerechnet'));
  assert.ok(!/Verlust/.test(g2.story.short('RADL')), g2.story.short('RADL'));
  assert.equal(M.upgradeRevenue(g2.stocks.get('RADL')), false, 'nur einmal');
});

const firm = (ebitda, over = {}) => {
  const s = { firm: 'x', symbol: 'TST', sector: 'realestate', shares: 1e6, vol: 0.2, fund: { consensus: 1, quarters: [], cr: { n: 2, val: 2 }, bs: { eq: ebitda * 8, nd: -ebitda, debt: 0, cash: ebitda, kd: 0.035, ebitdaQ: Array(4).fill(ebitda / 4), niQ: Array(4).fill(ebitda / 8), adj: 0, ...over } } };
  return s;
};
test('P4: Note kleiner Spielerfirmen höchstens BBB+, alte Noten bleiben, Computerfirmen unberührt', () => {
  assert.equal(CR.scoreNotch(firm(20e6)), 7);
  const mid = CR.sizeFloor(firm(150e6));
  assert.ok(mid > 3 && mid < 4.5, `150 Mio. €: ${mid}`);
  assert.equal(CR.sizeFloor(firm(600e6)), 0);
  const npc = firm(20e6); delete npc.firm;
  assert.ok(CR.scoreNotch(npc) < 5, 'Computerfirma ohne Obergrenze');
  // Bestandsschutz: AA bleibt AA, folgt nur nach unten und entfällt an der Grenze
  const a = firm(20e6);
  CR.keepSizeCap(a);
  assert.equal(a.fund.bs.szCap, 2);
  assert.ok(Math.abs(CR.scoreNotch(a) - Math.max(2, CR.scoreNotch(npc))) < 1e-9, 'Kennzahlen zählen weiter');
  a.fund.cr.n = 4; CR.sizeRatchet(a);
  assert.equal(CR.sizeFloor(a), 4);
  a.fund.cr.n = 8; CR.sizeRatchet(a);
  assert.equal(a.fund.bs.szCap, undefined);
  CR.keepSizeCap(a);
  assert.equal(CR.sizeFloor(a), 7, 'kein zweites Mal');
  const neu = firm(20e6, { szV: 1 });
  CR.keepSizeCap(neu);
  assert.equal(CR.sizeFloor(neu), 7, 'neue Firma ohne Bestandsschutz');
});

test('Fusion: drei Viertel der Stimmen, angekündigte Fusionen noch mit einfacher Mehrheit', async () => {
  const { mergerVote } = await import('./firmgov.js');
  assert.equal(MERGER_MAJ, 0.75);
  const pf = { offerRec: { id: 'd', rec: 'ablehnen' } };
  const F = { g: { stocks: new Map([['Z', { shares: 100 }]]) }, bySymbol: () => pf, groupShares: () => 30 };
  const vote = (d) => withRandom(() => mergerVote(F, { target: 'Z', id: 'd', premium: 0.2, ...d }), () => 0.99);
  assert.equal(vote({ maj: MERGER_MAJ }), false, 'Sperrminorität: 30 % dagegen verhindern die Fusion');
  pf.offerRec.rec = 'annehmen';
  assert.equal(vote({ maj: MERGER_MAJ }), true);
  assert.equal(withRandom(() => mergerVote(F, { target: 'Z', id: 'd', premium: 0.2 }), () => 0.5), true, 'alte Fusion: 55 % des Streubesitzes und die Gründer genügen');
  const g = mk();
  const d = g.merger.announce({});
  assert.equal(d.maj, MERGER_MAJ);
  assert.equal(g.merger.view?.(d.target)?.maj ?? MERGER_MAJ, MERGER_MAJ);
});
