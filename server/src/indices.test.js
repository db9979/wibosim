// Aktienuniversum ab 0.25: Segmente (Leitindex/Mid/Small), Indizes mit Rebalancing, neue Branchen, Liquidität der
// Small Caps, Marktliste (Suche/Filter/Sortierung) und Migration alter Spielstände ohne die neuen Aktien.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-idx-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { COMPANIES, SECTORS, INDEX_SYMBOLS } = await import('./world.js');
const { cappedWeights, assignSegments, pickThree, INDEX_DEFS, MID_COUNT } = await import('./indices.js');
const { filterTickers, sortTickers, cleanFilter, filterActive, DEFAULT_FILTER } = await import('../public/js/marketfilter.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-idx-'))) {
  const clock = { t: Date.now() };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  return { g, clock, dir, store };
}
const step = ({ g, clock }, n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
const until = (ctx, pred, max = 600) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const near = (a, b, eps) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b} (±${eps})`);
const stocks = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock');

test('Universum: 60 fiktive Aktien, eindeutige Kürzel, jede Branche bekannt, neue Branchen besetzt', () => {
  assert.equal(COMPANIES.length, 60);
  assert.equal(new Set(COMPANIES.map((c) => c.symbol)).size, 60, 'Kürzel eindeutig');
  assert.equal(new Set(COMPANIES.map((c) => c.name)).size, 60, 'Namen eindeutig');
  for (const c of COMPANIES) {
    assert.ok(SECTORS[c.sector], `${c.symbol}: Branche ${c.sector} unbekannt`);
    assert.ok(/^[A-Z0-9]{3,5}$/.test(c.symbol), c.symbol);
    if (c.liq !== undefined) assert.ok(c.liq > 0.3 && c.liq <= 1, `${c.symbol}: Liquidität ${c.liq}`);
  }
  for (const k of Object.keys(SECTORS)) assert.ok(COMPANIES.some((c) => c.sector === k), `Branche ${k} ohne Aktie`);
  for (const k of ['realestate', 'utilities', 'telecom', 'logistics', 'media', 'materials', 'health']) assert.ok(SECTORS[k]?.name, k);
});

test('Gewichte mit Obergrenze: Summe 1, keiner über der Grenze, Reihenfolge bleibt', () => {
  const w = cappedWeights({ A: 900, B: 50, C: 30, D: 10, E: 10 }, 0.4);
  near(Object.values(w).reduce((a, b) => a + b, 0), 1, 1e-9);
  near(w.A, 0.4, 1e-9);
  assert.ok(w.B > w.C && w.C > w.D);
  near(w.D, w.E, 1e-12);
  // Grenze unter 1/n: gleichgewichtet
  const eq = cappedWeights({ A: 5, B: 1, C: 1 }, 0.1);
  for (const v of Object.values(eq)) near(v, 1 / 3, 1e-9);
  assert.deepEqual(cappedWeights({}, 0.1), {});
  // 30 Werte, 10 %: keine Überschreitung
  const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`S${i}`, (i + 1) ** 3]));
  const wm = cappedWeights(many, 0.1);
  near(Object.values(wm).reduce((a, b) => a + b, 0), 1, 1e-9);
  assert.ok(Math.max(...Object.values(wm)) <= 0.1 + 1e-9);
});

test('Segmente: Leitindex fest, Mid nach Börsenwert mit Puffer, Rest Small', () => {
  const list = [...INDEX_SYMBOLS].map((s) => ({ symbol: s, mcap: 1 })); // auch winzige Leitindexwerte bleiben „large“
  for (let i = 0; i < 30; i++) list.push({ symbol: `X${i}`, mcap: 1000 - i * 10 });
  const seg = assignSegments(list, {}, 20);
  for (const s of INDEX_SYMBOLS) assert.equal(seg[s], 'large');
  assert.equal(Object.values(seg).filter((x) => x === 'mid').length, 20);
  assert.equal(seg.X0, 'mid'); assert.equal(seg.X19, 'mid'); assert.equal(seg.X20, 'small');
  // Puffer: X19 (bisher Mid) bleibt trotz knapp kleinerem Börsenwert vor X20 (bisher Small, jetzt minimal größer)
  const l2 = list.map((x) => (x.symbol === 'X20' ? { ...x, mcap: 812 } : x));
  const s2 = assignSegments(l2, seg, 20);
  assert.equal(s2.X19, 'mid'); assert.equal(s2.X20, 'small');
  // deutlich größer: Aufstieg
  const l3 = list.map((x) => (x.symbol === 'X25' ? { ...x, mcap: 5000 } : x));
  const s3 = assignSegments(l3, seg, 20);
  assert.equal(s3.X25, 'mid'); assert.equal(s3.X19, 'small');
});

test('3 Aktien (Battle): je eine aus Leitindex, Mid und Small Caps, verschiedene Branchen', () => {
  const { g } = setup();
  for (let i = 0; i < 40; i++) {
    const syms = pickThree(stocks(g), (s) => g.indices.segOf(s));
    assert.equal(new Set(syms).size, 3);
    assert.deepEqual(syms.map((s) => g.indices.segOf(s)).sort(), ['large', 'mid', 'small']);
    assert.equal(new Set(syms.map((s) => g.stocks.get(s).sector)).size, 3, syms.join());
  }
});

test('Indizes: Startwerte, Segmentgrößen, Gewichte, Marktdaten und Detailansicht', () => {
  const { g } = setup();
  const seg = Object.fromEntries(stocks(g).map((s) => [s.symbol, g.indices.segOf(s.symbol)]));
  const count = (k) => Object.values(seg).filter((x) => x === k).length;
  assert.equal(count('large'), 10); assert.equal(count('mid'), MID_COUNT); assert.equal(count('small'), 30);
  const v = g.marketView();
  assert.deepEqual(v.indices.map((x) => x.id), INDEX_DEFS.map((d) => d.id));
  for (const x of v.indices) {
    assert.ok(x.name && Number.isFinite(x.value) && Number.isFinite(x.change), x.id);
    const d = INDEX_DEFS.find((y) => y.id === x.id);
    if (x.id !== 'WIBO10') near(x.value, d.base, d.base * 0.001);
  }
  // Ticker tragen Segment und Umsatz
  const bstx = v.tickers.find((t) => t.symbol === 'BSTX');
  assert.equal(bstx.seg, 'small');
  assert.ok(Number.isFinite(bstx.turnover));
  for (const id of ['WIBOMID', 'WIBOSMALL', 'WIBOALL', 'WIBO10']) {
    const d = g.indices.detail(id);
    near(d.members.reduce((a, m) => a + m.weight, 0), 1, 1e-6);
    const cap = INDEX_DEFS.find((x) => x.id === id).cap ?? 1;
    assert.ok(d.members.every((m) => m.weight <= cap + 1e-6), `${id}: Obergrenze`);
  }
  assert.equal(g.indices.detail('WIBOALL').members.length, 60);
  assert.throws(() => g.indices.detail('GIBTSNICHT'));
  // Unternehmensprofil: Segment und Indexgewichte
  const c = g.company('BSTX');
  assert.equal(c.seg, 'small');
  assert.ok(c.liq < 1);
  const iw = Object.fromEntries(c.indexWeights.map((x) => [x.id, x.weight]));
  assert.ok(iw.WIBOSMALL > 0 && iw.WIBOALL > 0 && !iw.WIBOMID && !iw.WIBO10, JSON.stringify(iw));
});

test('Rebalancing ist verkettet: Indexstand springt nicht, Auf-/Abstieg wird gemeldet', () => {
  const ctx = setup();
  const { g } = ctx;
  // kleinsten Mid-Wert „abstürzen“ und größten Small-Wert „steigen“ lassen
  const mids = stocks(g).filter((s) => g.indices.segOf(s.symbol) === 'mid').sort((a, b) => a.last * a.shares - b.last * b.shares);
  const smalls = stocks(g).filter((s) => g.indices.segOf(s.symbol) === 'small').sort((a, b) => b.last * b.shares - a.last * a.shares);
  const down = mids[0], up = smalls[0];
  const before = Object.fromEntries(INDEX_DEFS.map((d) => [d.id, g.indices.value(d.id)]));
  down.shares = Math.round(down.shares * 0.2);
  up.shares = Math.round(up.shares * 6);
  // Stückzahlen je Wert sind fest: die Aktienzahl ändert den Index bis zur Überprüfung nicht
  for (const id of ['WIBOMID', 'WIBOSMALL', 'WIBOALL']) near(g.indices.value(id), before[id], 1e-6);
  const r = g.indices.rebalance();
  assert.ok(r.ups.includes(up.symbol), `${up.symbol} steigt auf`);
  assert.ok(r.downs.includes(down.symbol), `${down.symbol} steigt ab`);
  assert.equal(g.indices.segOf(up.symbol), 'mid');
  assert.equal(g.indices.segOf(down.symbol), 'small');
  for (const id of ['WIBOMID', 'WIBOSMALL', 'WIBOALL']) near(g.indices.value(id), before[id], before[id] * 1e-9);
  assert.ok(g.news.some((n) => /Indexüberprüfung/.test(n.title)), 'Nachricht zur Indexüberprüfung');
  assert.equal(g.indices.detail('WIBOMID').members.length, MID_COUNT);
  // Index folgt den Kursen
  const m = g.indices.detail('WIBOSMALL').members[0];
  const s = g.stocks.get(m.symbol);
  const v0 = g.indices.value('WIBOSMALL');
  s.last *= 1.1;
  near(g.indices.value('WIBOSMALL') / v0 - 1, 0.1 * m.weight, 1e-6);
});

test('Rebalancing quartalsweise beim Handelsschluss, Verlauf wird gespeichert und übersteht Neustart', () => {
  const ctx = setup();
  const { g } = ctx;
  const q = g.cfg.quarterDays;
  const startDay = g.day;
  until(ctx, () => g.day >= startDay + q + 1, 200_000);
  assert.ok(g.indices.st.lastRebalanceDay > startDay, 'Überprüfung nach einem Quartal');
  assert.ok((g.indices.st.hist.WIBOALL ?? []).length >= q, 'Tagesschlüsse gespeichert');
  const vals = Object.fromEntries(INDEX_DEFS.map((d) => [d.id, g.indices.value(d.id)]));
  g.flush(true);
  const g2 = new Game({ store: new Store(ctx.dir), now: () => ctx.clock.t });
  for (const d of INDEX_DEFS) near(g2.indices.value(d.id), vals[d.id], vals[d.id] * 1e-6);
  assert.equal(g2.indices.st.lastRebalanceDay, g.indices.st.lastRebalanceDay);
  assert.equal(g2.indices.detail('WIBOALL').hist.length, g.indices.detail('WIBOALL').hist.length);
});

test('Small Caps: weniger liquide – breitere Spannen und dünnere Orderbücher als Leitindexwerte', () => {
  const ctx = setup();
  const { g } = ctx;
  until(ctx, () => g.market.phase === 'continuous', 2000);
  const rel = { large: [], small: [] };
  const depth = { large: [], small: [] };
  for (let i = 0; i < 120; i++) {
    step(ctx);
    if (g.market.phase !== 'continuous') continue;
    for (const s of stocks(g)) {
      const seg = g.indices.segOf(s.symbol);
      if (seg === 'mid' || s.halted) continue;
      const b = s.book.bestBid(), a = s.book.bestAsk();
      if (b > 0 && a > 0) rel[seg].push((a - b) / ((a + b) / 2));
      const dp = s.book.depth(3);
      const val = [...(dp.bids ?? []), ...(dp.asks ?? [])].reduce((x, l) => x + (l.qty ?? 0) * (l.price ?? 0), 0);
      if (val > 0) depth[seg].push(val);
    }
  }
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  assert.ok(rel.large.length > 100 && rel.small.length > 100, 'genug Quotes');
  assert.ok(med(rel.small) > med(rel.large) * 1.2, `Spanne Small ${med(rel.small)} vs. Large ${med(rel.large)}`);
  if (depth.small.length && depth.large.length) assert.ok(med(depth.small) < med(depth.large), 'Small Caps dünner');
});

test('Alter Spielstand (22 Aktien, ohne Indizes und neue Branchen): neue Aktien kommen dazu, Depot und Orders bleiben', async () => {
  const ctx = setup();
  const { g } = ctx;
  const a = (await g.register({ name: 'Altbestand', password: 'geheim123' })).player;
  until(ctx, () => g.market.phase === 'continuous', 2000);
  g.placeOrder(a, { symbol: 'RHBK', side: 'buy', type: 'market', qty: 50 });
  step(ctx, 3);
  const lim = g.placeOrder(a, { symbol: 'NVLT', side: 'buy', type: 'limit', qty: 10, price: Math.round(g.stocks.get('NVLT').last * 0.9 * 100) / 100 });
  assert.ok(lim.id);
  assert.equal(g.portfolio(a).orders.length, 1, 'Limit-Order offen');
  g.flush(true);
  const pf0 = g.portfolio(a);
  const cash0 = a.cash, pos0 = JSON.stringify(a.positions);
  // Spielstand „vor 0.25“ herstellen: keine neuen Aktien, keine Indizes, Branchenstimmung nur für die alten Branchen
  const OLD_SECTORS = ['auto', 'industry', 'energy', 'tech', 'pharma', 'banks', 'consumer', 'defense'];
  const newSyms = COMPANIES.filter((c) => c.profile).map((c) => c.symbol); // neu in 0.25 (mit eigenem Bilanzprofil)
  assert.equal(newSyms.length, 37, `${newSyms.length} neue Aktien`);
  const st = ctx.store;
  const meta = (k) => JSON.parse(st.db.prepare('SELECT value FROM meta WHERE key = ?').get(k)?.value ?? 'null');
  const ms = meta('stocks');
  if (ms) { for (const s of newSyms) delete ms[s]; st.db.prepare('UPDATE meta SET value = ? WHERE key = ?').run(JSON.stringify(ms), 'stocks'); }
  const mac = meta('macro');
  if (mac?.sectorMood) {
    for (const k of Object.keys(mac.sectorMood)) if (!OLD_SECTORS.includes(k)) delete mac.sectorMood[k];
    if (mac.moodAvg) for (const k of Object.keys(mac.moodAvg)) if (!OLD_SECTORS.includes(k)) delete mac.moodAvg[k];
    st.db.prepare('UPDATE meta SET value = ? WHERE key = ?').run(JSON.stringify(mac), 'macro');
  }
  st.db.prepare('DELETE FROM meta WHERE key = ?').run('indices');
  const g2 = new Game({ store: new Store(ctx.dir), now: () => ctx.clock.t });
  const a2 = g2.byName('Altbestand');
  assert.equal(a2.cash, cash0, 'Bargeld unverändert');
  assert.equal(JSON.stringify(a2.positions), pos0, 'Positionen unverändert');
  const pf2 = g2.portfolio(a2);
  assert.deepEqual(pf2.orders.map((o) => [o.id, o.symbol, o.qty, o.price]), pf0.orders.map((o) => [o.id, o.symbol, o.qty, o.price]), 'offene Orders unverändert');
  near(g2.equity(a2), g.equity(a), 1e-6);
  // neue Aktien da, mit Bilanz, Rating und Segment; Indizes neu aufgesetzt
  assert.equal(stocks(g2).length, 60);
  for (const s of newSyms) {
    const x = g2.stocks.get(s);
    assert.ok(x && x.last > 0 && x.fund, `${s} fehlt`);
    assert.ok(g2.credit.notch(s) !== undefined, `${s} ohne Rating`);
    assert.ok(['mid', 'small'].includes(g2.indices.segOf(s)), `${s} ohne Segment`);
  }
  for (const k of Object.keys(SECTORS)) assert.ok(Number.isFinite(g2.macro.sectorMood[k]), `Stimmung ${k}`);
  for (const d of INDEX_DEFS) assert.ok(g2.indices.value(d.id) > 0, d.id);
  near(g2.indices.value('WIBO10'), g.indices.value('WIBO10'), 1e-6);
  // weiterlaufen ohne Fehler, Handel mit neuer Small Cap möglich
  const ctx2 = { g: g2, clock: ctx.clock };
  step(ctx2, 20);
  until(ctx2, () => g2.market.phase === 'continuous', 5000);
  const o = g2.placeOrder(a2, { symbol: 'BSTX', side: 'buy', type: 'market', qty: 5 });
  assert.ok(o.id || o.ok !== false);
});

test('Marktliste: Suche (auch ohne Umlaute), Segment-/Branchen-/Merklistenfilter, Sortierung, gespeicherter Filter', () => {
  const list = [
    { symbol: 'NVLT', name: 'Novalith AG', kind: 'stock', seg: 'large', sector: 'tech', change: 1.2, turnover: 5e6, mcap: 9e9 },
    { symbol: 'WMNT', name: 'Wärmenetz Süd AG', kind: 'stock', seg: 'small', sector: 'utilities', change: -2.5, turnover: 2e5, mcap: 4e8 },
    { symbol: 'WBTK', name: 'Weitblick Telekom AG', kind: 'stock', seg: 'mid', sector: 'telecom', change: 0.4, turnover: 1e6, mcap: 3e9 },
    { symbol: 'GOLD', name: 'Gold', kind: 'commodity', change: 3, volume: 10, last: 2000 },
  ];
  const sectorName = (k) => ({ tech: 'Technologie', utilities: 'Versorger', telecom: 'Telekommunikation' })[k] ?? k;
  const f = (x, ctx = {}) => filterTickers(list, { ...DEFAULT_FILTER, ...x }, { sectorName, ...ctx }).map((t) => t.symbol);
  assert.deepEqual(f({}), ['NVLT', 'WMNT', 'WBTK', 'GOLD']);
  assert.deepEqual(f({ q: 'warmenetz' }), ['WMNT']);
  assert.deepEqual(f({ q: 'WÄRME süd' }), ['WMNT']);
  assert.deepEqual(f({ q: 'versorger' }), ['WMNT'], 'Suche nach Branche');
  assert.deepEqual(f({ q: 'wbtk' }), ['WBTK']);
  assert.deepEqual(f({ seg: 'small' }), ['WMNT']);
  assert.deepEqual(f({ seg: 'stocks' }), ['NVLT', 'WMNT', 'WBTK']);
  assert.deepEqual(f({ seg: 'other' }), ['GOLD']);
  assert.deepEqual(f({ sector: 'telecom' }), ['WBTK']);
  assert.deepEqual(f({ seg: 'watch' }, { watch: ['GOLD', 'NVLT'] }), ['NVLT', 'GOLD']);
  assert.deepEqual(f({ seg: 'watch' }, { watch: new Set() }), []);
  assert.deepEqual(f({ seg: 'held' }, { held: new Set(['WBTK', 'GOLD']) }), ['WBTK', 'GOLD'], 'Filter „Im Depot“');
  assert.deepEqual(f({ seg: 'held' }), []);
  const s = (k) => sortTickers(list, k).map((t) => t.symbol);
  assert.deepEqual(s('std'), ['NVLT', 'WMNT', 'WBTK', 'GOLD']);
  assert.deepEqual(s('chgDesc'), ['GOLD', 'NVLT', 'WBTK', 'WMNT']);
  assert.deepEqual(s('chgAsc'), ['WMNT', 'WBTK', 'NVLT', 'GOLD']);
  assert.deepEqual(s('name'), ['GOLD', 'NVLT', 'WMNT', 'WBTK']);
  assert.deepEqual(s('turnover'), ['NVLT', 'WBTK', 'WMNT', 'GOLD']);
  assert.deepEqual(s('mcap'), ['NVLT', 'WBTK', 'WMNT', 'GOLD']);
  assert.equal(filterActive(DEFAULT_FILTER), false);
  assert.equal(filterActive({ ...DEFAULT_FILTER, q: ' x ' }), true);
  assert.equal(filterActive({ ...DEFAULT_FILTER, sort: 'name' }), true);
  assert.deepEqual(cleanFilter(null), DEFAULT_FILTER);
  assert.deepEqual(cleanFilter({ seg: 'kaputt', sort: 'egal', q: 'x'.repeat(100), sector: 5 }), { q: 'x'.repeat(40), seg: 'all', sector: '', sort: 'std' });
});

test('Index-Kacheln: Tagesverlauf ab Vortagesschluss, begrenzt und je Handelstag neu', () => {
  const ctx = setup();
  const { g } = ctx;
  until(ctx, () => g.market.phase === 'continuous');
  const day = g.day;
  step(ctx, 30);
  const v = g.indices.view();
  for (const x of v) {
    assert.ok(Array.isArray(x.spark) && x.spark.length >= 2, `${x.id}: Verlauf vorhanden`);
    assert.ok(x.spark.length <= 49, `${x.id}: höchstens 48 Stützpunkte + Vortag`);
    near(x.spark[0], g.indices.value(x.id, 'prevClose'), 0.01);
    near(x.spark.at(-1), x.value, 0.01);
  }
  until(ctx, () => g.day > day && ['opening', 'continuous'].includes(g.market.phase), 2000);
  const w = g.indices.view().find((x) => x.id === 'WIBO10');
  assert.ok(w.spark.length <= 4, 'neuer Handelstag beginnt mit frischem Verlauf');
});
