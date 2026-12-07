// Delta-Takt (Team Netz): Schlüsselbild + Folge von Deltas muss exakt die volle Kursliste ergeben – über Handelstage,
// Auktionen, Volatilitätsunterbrechung, Abendhandel, Krypto rund um die Uhr, Split, Börsengang und Börsenrückzug.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-net-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { MarketFeed, BookFeed, diff, tidyMarket } = await import('./netdelta.js');
const { applyPatch, MarketSync, MK_PROTO } = await import('../public/js/mkdelta.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, eveningTrading: true, agmEnabled: false });
settings.news.enabled = false;

const parse = (buf) => JSON.parse(buf.toString());

test('applyPatch(diff(a, b)) ergibt b – auch bei neuen/entfernten Schlüsseln, kürzeren/längeren Listen und Typwechseln', () => {
  const cases = [
    [{ a: 1, b: 'x', c: null }, { a: 2, b: 'x', d: true }],
    [{ l: [1, 2, 3] }, { l: [1, 2, 3, 4, 5] }],
    [{ l: [1, 2, 3] }, { l: [9] }],
    [{ l: [{ s: 'A', p: 1 }, { s: 'B', p: 2 }] }, { l: [{ s: 'B', p: 2 }] }],
    [{ o: { x: { y: { z: 1 } } } }, { o: { x: { y: { z: 2, w: [1] } } } }],
    [{ o: { k: 1 } }, { o: [1, 2] }],
    [{ o: [1, 2] }, { o: { 0: 1 } }],
    [{ o: { k: 1 } }, { o: null }],
    [{ o: null }, { o: { k: 1 } }],
    [{ o: { $odd: 1 } }, { o: { $odd: 2 } }],             // $-Schlüssel: Behälter wird ganz ersetzt
    [{ deep: { a: { b: { c: { d: { e: { f: 1 } } } } } } }, { deep: { a: { b: { c: { d: { e: { f: 2 } } } } } } }],
    [[1, 2], [1, 2, 3]],
    [{ x: { '1a': 1, last: 1 } }, { x: { '1a': 2, last: 1 } }],   // Ziffer am Anfang: Behälter ganz ersetzen
    [{ x: { last: 1 } }, { x: {} }],
    [{ t: [{ p: 1 }, { p: 2 }, { p: 3 }] }, { t: [{ p: 0 }, { p: 1 }, { p: 2 }] }],          // vorne eingefügt, hinten gekürzt
    [{ t: [{ p: 1 }] }, { t: [{ p: -1 }, { p: 0 }, { p: 1 }] }],
    [{ t: [{ p: 1 }, { p: 2 }] }, { t: [{ p: 0 }, { p: 1 }, { p: 9 }] }],                    // kein reines Einfügen
  ];
  for (const [a, b] of cases) {
    const a0 = JSON.parse(JSON.stringify(a));
    const d = diff(a, b);
    const out = d && d.$set ? b : applyPatch(a, d ?? {});
    assert.deepStrictEqual(out, b, JSON.stringify([a, b]));
    assert.deepStrictEqual(a, a0, 'Ausgangszustand bleibt unverändert');
  }
  assert.equal(diff({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), null, 'gleich → kein Patch');
  assert.deepStrictEqual(diff({ tape: [{ p: 1 }, { p: 2 }] }, { tape: [{ p: 3 }, { p: 1 }] }), { $p: { tape: { $u: [{ p: 3 }], $n: 2 } } }, 'neuer Umsatz: nur der neue Eintrag');
  assert.deepStrictEqual(diff({ t: [{ symbol: 'A', last: 1 }] }, { t: [{ symbol: 'A', last: 2 }] }), { $p: { t: { $p: { 0: { 0: 2 } } } } }, 'Kurzschlüssel: "0" = last');
});

test('Zufallsfolgen: Schlüsselbild + Deltas = voller Zustand', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const mutate = (v, depth = 0) => {
    if (Array.isArray(v)) {
      const out = v.map((x) => (rnd() < 0.3 ? mutate(x, depth + 1) : x));
      if (rnd() < 0.1) out.push(rnd() < 0.5 ? Math.round(rnd() * 100) : { n: rnd() });
      if (rnd() < 0.1 && out.length) out.splice(Math.floor(rnd() * out.length), 1);
      return out;
    }
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) if (rnd() > 0.05) out[k] = rnd() < 0.3 ? mutate(x, depth + 1) : x;
      if (rnd() < 0.1) out[`k${Math.floor(rnd() * 20)}`] = depth < 3 && rnd() < 0.5 ? { q: [1, 2] } : 'neu';
      return out;
    }
    return rnd() < 0.5 ? Math.round(rnd() * 1e4) / 100 : v === null ? 'x' : null;
  };
  const feed = new MarketFeed();
  const sync = new MarketSync();
  let view = { tickers: [{ symbol: 'A', last: 1, eve: null }, { symbol: 'B', last: 2, eve: { bid: 1 } }], macro: { sentiment: 0.1, sectorMood: { tech: 0.2 } }, day: 1 };
  feed.next(view);
  sync.key(parse(feed.key));
  for (let i = 0; i < 400; i++) {
    view = mutate(view);
    if (!view.macro || typeof view.macro !== 'object' || Array.isArray(view.macro)) view.macro = { sentiment: 0 };
    feed.next(view);
    const st = feed.deltaBuf ? sync.delta(parse(feed.deltaBuf)) : sync.key(parse(feed.key));
    assert.deepStrictEqual(st, JSON.parse(feed.json), `Schritt ${i}`);
  }
});

/** Spiel im Zeitraffer; prüft in jedem Takt Delta-Client und alten Client (volle Liste) gegeneinander */
function harness() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-netg-'))), now: () => clock.t });
  const feed = new MarketFeed();
  const sync = new MarketSync();
  const bfeed = new BookFeed('NVLT');
  const bsync = new MarketSync(null);
  const bookState = () => { const s = g.stocks.get('NVLT'); return { depth: s.book.depth(12), tape: s.tape.slice(0, 25), candle: s.candles[s.candles.length - 1] ?? null, indicative: s.indicative, status: g.ex.status(s) }; };
  const seen = { bookDelta: 0, bookKey: 0, bookSame: 0, phases: new Set(), status: new Set(), after: new Set(), symbols: new Set(), maxDelta: 0, key: 0, sumDelta: 0, n: 0 };
  const check = () => {
    feed.next(g.marketView());
    const full = parse(feed.key);                                        // das bekäme ein alter Client
    assert.equal(full.seq, feed.seq);
    const st = feed.deltaBuf ? sync.delta(parse(feed.deltaBuf)) : sync.key(full);
    assert.ok(st, `Delta ${feed.seq} angewendet`);
    assert.deepStrictEqual(st, full.market, `Takt ${feed.seq}: Delta-Zustand = volle Liste`);
    seen.phases.add(st.phase); seen.after.add(st.after);
    for (const t of st.tickers) { seen.status.add(t.status); seen.symbols.add(t.symbol); }
    if (feed.deltaBuf) { seen.maxDelta = Math.max(seen.maxDelta, feed.deltaBuf.length); seen.sumDelta += feed.deltaBuf.length; seen.n++; }
    seen.key = feed.key.length;
    // Orderbuch: nur bei Änderung; Delta + Stand = volle „book“-Nachricht
    bfeed.next(bookState());
    if (!bfeed.changed) { seen.bookSame++; return; }
    const bk = parse(bfeed.key);
    assert.equal(bk.type, 'book'); assert.equal(bk.symbol, 'NVLT');
    const bst = bfeed.deltaBuf && bsync.seq !== null ? bsync.delta(parse(bfeed.deltaBuf)) : bsync.key(bk);
    const { type: _t, symbol: _s, seq: _q, ...want } = bk;
    assert.deepStrictEqual(bst, want, `Orderbuch ${bfeed.seq}`);
    if (bfeed.deltaBuf) { seen.bookDelta += bfeed.deltaBuf.length; seen.bookKey += bk.length ?? bfeed.key.length; }
  };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); check(); } };
  const until = (pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(); assert.ok(pred(), 'Bedingung nicht erreicht'); };
  check();
  sync.key(parse(feed.key));
  return { g, clock, feed, sync, seen, step, until };
}

test('Spielverlauf: Delta-Takt = volle Liste über Auktionen, Vola-Unterbrechung, Abendhandel, Krypto, Split, Börsengang und Rückzug', async () => {
  const h = harness();
  const { g, seen } = h;
  const admin = (await g.register({ name: 'Netzleitung', password: 'geheim123' })).player;
  admin.isAdmin = true;
  const p = (await g.register({ name: 'Netzhandel', password: 'geheim123' })).player;
  h.until(() => g.market.phase === 'continuous');
  // Handel, Volatilitätsunterbrechung (Status-/Auktionswechsel)
  g.placeOrder(p, { symbol: 'NVLT', side: 'buy', type: 'market', qty: 50 });
  g.ex.startVola(g.stocks.get('KRMA'), 'Test');
  h.step(3);
  // Split zum nächsten Handelsbeginn, Börsengang (Admin), Börsenrückzug (Insolvenz)
  g.adminAction(admin, 'split', { value: { symbol: 'HNSA', ratio: '2:1' } });
  const x = g.adminAction(admin, 'ipo', { value: { sector: 'tech', name: 'Netzwerk AG' } });
  const ipo = g.ipo.pending.find((i) => i.id === x.ipo);
  h.step(5);
  const victim = g.stocks.get('ROBO') ? 'ROBO' : [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted && s.symbol !== 'NVLT').symbol;
  g.credit.default(g.stocks.get(victim), 0.3, { liquidate: true, why: 'Test Netz' });
  h.step(2);
  assert.ok(!h.sync.state.tickers.some((t) => t.symbol === victim), 'zurückgezogener Wert ist aus der Liste');
  // bis zum Abendhandel und in den nächsten Handelstag (Split wirksam, Börsengang notiert)
  h.until(() => g.afterHours() === 'evening');
  h.step(3);
  ipo.fair = ipo.hi * 2;
  g.macro.sentiment = 1;
  h.until(() => g.market.phase === 'continuous' && g.day >= ipo.closeDay + 1, 800);
  if (g.ipo.pending.includes(ipo) && ipo.status === 'signup') { g.day = ipo.closeDay; g.ipo.newDay(); h.step(1); }
  h.step(5);
  assert.ok(g.stocks.get('HNSA').splitF >= 2 || g.stocks.get('HNSA').split, 'Split wirksam');
  assert.equal(ipo.status, 'listed', 'Börsengang notiert');
  assert.ok(h.sync.state.tickers.some((t) => t.symbol === ipo.symbol), 'neuer Wert erscheint');
  for (const ph of ['continuous', 'closed']) assert.ok(seen.phases.has(ph), `Phase ${ph} durchlaufen`);
  assert.ok(seen.after.has('evening'), 'Abendhandel durchlaufen');
  assert.ok(seen.status.has('vola'), 'Volatilitätsunterbrechung gesehen');
  assert.ok(seen.symbols.has('WIBC'), 'Krypto in der Liste');
  assert.ok(seen.bookDelta < seen.bookKey * 0.6, `Orderbuch-Deltas ${seen.bookDelta} B statt ${seen.bookKey} B`);
  // Größe: ein Delta ist im Mittel nur ein Bruchteil der vollen Liste
  assert.ok(seen.sumDelta / seen.n < seen.key * 0.4, `Delta Ø ${Math.round(seen.sumDelta / seen.n)} B, volle Liste ${seen.key} B`);
});

test('Lücke: fehlendes Delta wird erkannt, Schlüsselbild stellt den Zustand wieder her', () => {
  const h = harness();
  h.step(3);
  h.feed.next(h.g.marketView());                       // dieses Delta „geht verloren“
  h.clock.t += 1000; h.g.tick();
  h.feed.next(h.g.marketView());
  assert.equal(h.sync.delta(parse(h.feed.deltaBuf)), null, 'Lücke erkannt');
  assert.equal(h.sync.delta(parse(h.feed.deltaBuf)), null, 'ohne Schlüsselbild keine weiteren Deltas');
  const st = h.sync.key(parse(h.feed.key));
  assert.deepStrictEqual(st, JSON.parse(h.feed.json));
  h.clock.t += 1000; h.g.tick();
  h.feed.next(h.g.marketView());
  assert.deepStrictEqual(h.sync.delta(parse(h.feed.deltaBuf)), JSON.parse(h.feed.json), 'danach wieder Deltas');
  // alter Client / volle Liste ohne seq: Deltas werden nicht angewendet
  const s2 = new MarketSync();
  s2.key({ market: JSON.parse(h.feed.json) });
  assert.equal(s2.delta({ seq: h.feed.seq + 1, d: {} }), null);
  assert.equal(MK_PROTO, 2);
});

test('Anzeige-Rundung: Stimmung, Branchenstimmung und Zinskurve auf 4 Stellen, sonst unverändert', () => {
  const v = { day: 3, tickers: [{ last: 1.23456789 }], macro: { sentiment: 0.0064849756, sectorMood: { tech: 0.00453948 }, curve: { points: [{ T: 0.25, y: 2.899150309 }], y2: 2.96897713, inverted: false }, rate: 2.5 } };
  const t = tidyMarket(v);
  assert.equal(t.macro.sentiment, 0.0065);
  assert.equal(t.macro.sectorMood.tech, 0.0045);
  assert.deepStrictEqual(t.macro.curve, { points: [{ T: 0.25, y: 2.8992 }], y2: 2.969, inverted: false });
  assert.equal(t.tickers[0].last, 1.23456789);
  assert.equal(t.macro.rate, 2.5);
  assert.equal(v.macro.sentiment, 0.0064849756, 'Original unverändert');
  assert.equal(tidyMarket({ day: 1 }).day, 1);
});
