// Kein Kurs ohne Handel (offex.js): Kurs steht ohne Handel, vorbörsliche Indikation, Eröffnungslücke über die Auktion,
// Stops / Knock-outs / Kursalarme erst zur Eröffnung, außerbörsliche Abendkurse mit Bezug auf den offiziellen Schluss,
// Index nur mit Börsenkursen, Krypto unberührt.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-offex-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { indication, exLast } = await import('./offex.js');
const { INDEX_SYMBOLS } = await import('./world.js');

// Turbo mit Abend (letztes Viertel jedes Tags): die geschlossene Zeit ist dort Abendhandel. „Nacht“ ohne jeden Handel
// stellen die Tests her, indem sie den Abendhandel abschalten (afterHours() → null bei geschlossener Börse).
Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, eveningTrading: true,
  agmEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

// Fester Zufall je Test: Market Maker, Bots und Nachrichten laufen mit Math.random. Ohne festen Startwert erreichte
// der Kurs im Lauf des Tags gelegentlich schon den Stop (−5 %) bzw. die Knock-out-Schwelle (−3 %) oder die Vorbörse
// verschob die Eröffnung – die Tests schlugen dann zufällig fehl (in etwa jedem 15. Lauf, unter Last häufiger bemerkt).
const RANDOM = Math.random;
function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
afterEach(() => { Math.random = RANDOM; });
let seedNo = 0;
function setup() {
  Math.random = mulberry32(0x0ffe + seedNo++);
  const clock = { t: Date.now() };
  const sent = [];
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-ox-'))), now: () => clock.t, sendTo: (pid, m) => sent.push({ pid, ...m }) });
  return { g, clock, sent };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toOpen = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous' && !ctx.g.stocks.get(SYM).volaEndsAt);
const toClosed = (ctx) => until(ctx, () => ctx.g.market.phase === 'closed' && ctx.g.market.lastCloseAt > 0);
const night = (g, on) => { g.cfg.eveningTrading = !on; };
const tk = (g, sym) => g.tickers().find((t) => t.symbol === sym);
const SYM = 'NVLT';

test('Nacht: Kurs steht, Nachrichten laufen in die Indikation; Eröffnungsauktion macht sie zum Kurs; Krypto unberührt', async () => {
  const ctx = setup();
  const { g } = ctx;
  toOpen(ctx);
  toClosed(ctx);
  night(g, true);
  try {
    step(ctx);
    assert.equal(g.afterHours(), null, 'kein Abendhandel – Nacht');
    const s = g.stocks.get(SYM);
    const last0 = s.last, close0 = s.close;
    assert.equal(last0, close0, 'Kurs = Schlusskurs');
    const idx0 = g.index().value;
    s.fair *= 1.08;   // z. B. eine sehr gute Nachricht in der Nacht (deutlich mehr als die üblichen Bewegungen bis zur Eröffnung)
    step(ctx, 4);
    assert.equal(s.last, last0, 'ohne Handel bleibt der Kurs stehen');
    assert.equal(g.index().value, idx0, 'Index bewegt sich nachts nicht');
    const t = tk(g, SYM);
    assert.ok(t.ind, 'Indikation in der Kursliste');
    assert.ok(t.ind.change > 5 && t.ind.change < 11, `Indikation ${t.ind.change} %`);
    assert.equal(t.ind.price, indication(g, s).price);
    assert.equal(t.change, Math.round((s.last / s.prevClose - 1) * 1e8) / 1e6, 'Tagesveränderung unverändert (Schluss ggü. Vortag)');
    if (INDEX_SYMBOLS.has(SYM)) assert.ok(g.marketView().index.ind.change > 0, 'Index-Indikation');
    const br = g.briefing(null);
    assert.ok(br.indMoves.some((x) => x.symbol === SYM), 'Marktbriefing nennt die Indikation');
    // Krypto handelt rund um die Uhr: keine Indikation
    assert.equal(tk(g, 'WIBC').ind, undefined);
    const ind = t.ind.price;
    // Mitte des Market Makers im Moment der Eröffnungsauktion (danach läuft der faire Wert weiter)
    let mid = null;
    const onOpen = g.ex.onOpen.bind(g.ex);
    g.ex.onOpen = () => { mid = s.fair * Math.exp(s.imp ?? 0); onOpen(); };
    toOpen(ctx);
    g.ex.onOpen = onOpen;   // die ganze handelsfreie Zeit ohne Abendhandel: der faire Wert ändert sich bis zur Auktion nicht mehr
    night(g, false);
    // Vorbörse (Zahlen, Dividenden des neuen Tags) kann den Wert noch verschieben – die Eröffnung folgt dem Stand zur Auktion
    assert.ok(s.open / close0 - 1 > 0.01, `Lücke zur Eröffnung ${s.open} ggü. Schluss ${close0} (Indikation ${ind})`);
    assert.ok(mid && Math.abs(s.open / mid - 1) < 0.01, `Eröffnung ${s.open} = Mitte des Market Makers zur Auktion (${mid})`);
    assert.equal(s.prevClose, close0, 'Bezug des neuen Tags ist der offizielle Schluss');
    assert.equal(tk(g, SYM).ind, undefined, 'im Handel keine Indikation');
  } finally { night(g, false); }
});

test('Abendhandel: Kurs nur mit Abschluss, außerbörslich gekennzeichnet, Veränderung ggü. Schluss, Index mit Schlusskurs', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = (await g.register({ name: 'Abendkurs', password: 'geheim123' })).player;
  toOpen(ctx);
  toClosed(ctx);
  step(ctx);
  assert.equal(g.afterHours(), 'evening');
  const s = g.stocks.get(SYM);
  const close = s.close;
  s.fair *= 1.03;   // Quote des Market Makers zieht mit
  step(ctx, 3);
  assert.equal(s.last, close, 'Quote bewegt sich, der Kurs ohne Abschluss nicht');
  let t = tk(g, SYM);
  assert.equal(t.ah, undefined, 'noch kein außerbörslicher Kurs');
  assert.ok(t.ind && t.ind.price === t.eve.bid + (t.eve.ask - t.eve.bid) / 2 || Math.abs(t.ind.price - (t.eve.bid + t.eve.ask) / 2) < 0.02, 'Indikation = Mitte des Market Makers');
  const idx0 = g.index().value;
  const r = g.placeOrder(p, { symbol: SYM, side: 'buy', qty: 10, type: 'market', venue: 'evening' });
  assert.equal(s.last, r.price, 'Kurs = Preis des Abschlusses');
  t = tk(g, SYM);
  assert.ok(t.ah, 'außerbörslich gekennzeichnet');
  assert.equal(t.ah.venue, 'evening');
  assert.equal(t.ah.close, close, 'offizieller Schluss bleibt sichtbar');
  assert.ok(Math.abs(t.change - (r.price / close - 1) * 100) < 1e-3, 'Veränderung ggü. offiziellem Schluss');
  assert.ok(Math.abs(t.dayChange - (close / s.prevClose - 1) * 100) < 1e-3, 'Tagesveränderung des Handelstags');
  assert.equal(exLast(s), close);
  assert.equal(g.index().value, idx0, 'Index rechnet mit dem Schlusskurs');
  step(ctx, 3);
  assert.equal(s.last, r.price, 'Abendkurs bleibt bis zum nächsten Abschluss');
  toOpen(ctx);
  assert.equal(s.ah, null, 'mit der Eröffnung wieder börslich');
  assert.equal(s.prevClose, close);
});

test('Stop-Loss greift erst zur Eröffnung, mit Eröffnungskurs und sichtbarer Lücke', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const p = (await g.register({ name: 'Stopper', password: 'geheim123' })).player;
  toOpen(ctx);
  const s = g.stocks.get(SYM);
  g.placeOrder(p, { symbol: SYM, side: 'buy', qty: 40, type: 'market' });
  assert.equal(p.positions[SYM].qty, 40);
  toClosed(ctx);
  // Stop erst nach Handelsschluss (5 % unter dem Schluss): im laufenden Handel könnte der Kurs ihn sonst schon erreichen
  const trig = Math.round(s.close * 0.95 * 100) / 100;
  g.placeOrder(p, { symbol: SYM, side: 'sell', type: 'stop', qty: 40, trigger: trig });
  night(g, true);
  try {
    s.fair *= 0.85;   // Gewinnwarnung über Nacht
    step(ctx, 4);
    assert.equal(g.ex.condOrders.filter((c) => c.symbol === SYM).length, 1, 'nachts kein Auslösen');
    assert.ok(tk(g, SYM).ind.price < trig, 'Indikation unter dem Auslöser');
    sent.length = 0;
    toOpen(ctx);
    step(ctx);
  } finally { night(g, false); }
  assert.equal(g.ex.condOrders.filter((c) => c.symbol === SYM).length, 0, 'zur Eröffnung ausgelöst');
  const m = sent.find((x) => x.type === 'condTriggered');
  assert.ok(m?.gap, 'Meldung mit Lücke');
  assert.match(m.text, /zur Eröffnung/);
  assert.match(m.text, /Lücke −\d/, 'Minuszeichen');
  assert.ok(m.gap.open < trig && m.gap.pct < -5, `Lücke ${m.gap.pct} %`);
  assert.equal(m.gap.open, s.open, 'Eröffnungskurs');
  const f = sent.find((x) => x.type === 'fill' && x.symbol === SYM && x.side === 'sell');
  assert.ok(f?.gap, 'Ausführungsmeldung trägt die Lücke');
  assert.ok(p.inbox?.some?.((n) => /zur Eröffnung/.test(n.title ?? '')) ?? true);
});

test('Stop nach Volatilitätsunterbrechung zur Eröffnung: erste fortlaufende Prüfung zählt als Eröffnung', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const p = (await g.register({ name: 'Unterbrochen', password: 'geheim123' })).player;
  toOpen(ctx);
  const s = g.stocks.get(SYM);
  g.placeOrder(p, { symbol: SYM, side: 'buy', qty: 40, type: 'market' });
  toClosed(ctx);
  const trig = Math.round(s.close * 0.95 * 100) / 100;   // nach Handelsschluss, wie oben
  g.placeOrder(p, { symbol: SYM, side: 'sell', type: 'stop', qty: 40, trigger: trig });
  night(g, true);
  const onOpen = g.ex.onOpen.bind(g.ex);
  g.ex.onOpen = () => { onOpen(); s.volaEndsAt = g.clock.now() + 3_600_000; };   // Wert bleibt nach der Auktion unterbrochen
  try {
    s.fair *= 0.85;
    step(ctx, 4);
    sent.length = 0;
    until(ctx, () => g.market.phase === 'continuous');
    step(ctx, 2);
    assert.ok(g.ex.openPending?.has(SYM), 'Eröffnungsprüfung steht noch aus');
    assert.equal(g.ex.condOrders.filter((c) => c.symbol === SYM).length, 1, 'während der Unterbrechung kein Auslösen');
    s.volaEndsAt = null;
    step(ctx);
  } finally { night(g, false); g.ex.onOpen = onOpen; }
  const m = sent.find((x) => x.type === 'condTriggered');
  assert.ok(m?.gap, 'auch nach der Unterbrechung mit Eröffnungslücke gemeldet');
  assert.match(m.text, /zur Eröffnung/);
  assert.equal(g.ex.openPending, null, 'Eröffnungsprüfung erledigt');
});

test('Knock-out und Kursalarm erst zur Eröffnung (nicht auf Abendkurse), Lücke in der Meldung', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const p = (await g.register({ name: 'Hebler', password: 'geheim123' })).player;
  toOpen(ctx);
  const s = g.stocks.get(SYM);
  g.derivs.issue({ warrants: false });
  const longs = [...g.derivs.products.values()].filter((x) => x.status === 'active' && x.u === SYM && x.kind === 'long' && x.strike < s.last * 0.92)   // Abstand: im restlichen Handelstag nicht schon erreicht
    .sort((a, b) => b.strike - a.strike);
  assert.ok(longs.length, 'Turbo Long vorhanden');
  const ko = longs[0];
  g.placeDeriv(p, { id: ko.id, side: 'buy', qty: 10, ack: true });
  const alarm = Math.round(ko.strike * 1.01 * 100) / 100;
  g.after.addAlert(p, { symbol: SYM, price: alarm });
  toClosed(ctx);
  step(ctx);
  assert.equal(g.afterHours(), 'evening');
  // außerbörslicher Kurs unter Schwelle und Alarm: löst nichts aus
  s.last = Math.round(ko.strike * 0.98 * 100) / 100;
  s.ah = { venue: 'evening', ts: g.clock.now() };
  s.tape.unshift({ symbol: SYM, price: s.last, qty: 1, ts: g.clock.now() + 1, evening: true });
  step(ctx, 6);
  assert.equal(ko.status, 'active', 'kein Knock-out auf Abendkurse');
  assert.equal(p.alerts.length, 1, 'kein Alarm auf Abendkurse');
  // Nacht ohne Abendhandel: Meldung drückt den fairen Wert unter die Schwelle – Knock-out erst mit dem Eröffnungskurs
  // (im Abendhandel gälte die Mitte des Market Makers, siehe Test unten)
  night(g, true);
  s.fair = ko.strike * 0.9;   // Eröffnung deutlich unter der Schwelle
  s.imp = 0;
  s.eveImp = 0;
  step(ctx, 2);
  assert.equal(ko.status, 'active', 'nachts kein Knock-out ohne Handel');
  sent.length = 0;
  toOpen(ctx);
  night(g, false);
  assert.equal(ko.status, 'ko', 'Knock-out zur Eröffnung');
  const m = sent.find((x) => x.type === 'derivKO' && x.id === ko.id);
  assert.ok(m && m.gap < 0, 'Lücke in der Knock-out-Meldung');
  assert.equal(m.spot, s.open, 'mit dem Eröffnungskurs');
  assert.equal(p.alerts.length, 0, 'Kursalarm zur Eröffnung ausgelöst');
  const a = sent.find((x) => x.type === 'alert' && x.symbol === SYM);
  assert.ok(a, 'Alarm gesendet');
  assert.equal(a.price, s.open);
});

test('Abendhandel: Hebelprodukte an der Mitte des Market Makers bepreist, Knock-out an dieser Mitte (nicht an einzelnen Abendabschlüssen)', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const p = (await g.register({ name: 'Abendhebel', password: 'geheim123' })).player;
  toOpen(ctx);
  const s = g.stocks.get(SYM);
  g.derivs.issue({ warrants: false });
  const longs = [...g.derivs.products.values()].filter((x) => x.status === 'active' && x.u === SYM && x.kind === 'long' && x.strike < s.last * 0.92).sort((a, b) => b.strike - a.strike);
  const ko = longs[0];
  g.placeDeriv(p, { id: ko.id, side: 'buy', qty: 10, ack: true });
  const call = [...g.derivs.products.values()].find((x) => x.status === 'active' && x.u === SYM && x.kind === 'call');
  toClosed(ctx);
  step(ctx);
  assert.equal(g.afterHours(), 'evening');
  // Meldung im Abendhandel: Indikation und Abendquote ziehen mit – der Schein auch (früher: stand auf dem Schlusskurs)
  const c0 = g.derivs.quote(call), last0 = s.last;
  g.econ.shiftFair(s, 1.03);
  const c1 = g.derivs.quote(call);
  assert.equal(s.last, last0, 'Kurs steht ohne Handel');
  assert.ok(Math.abs(c1.spot / indication(g, s).price - 1) < 0.002, 'Scheinkurs rechnet mit der Indikation/Abendquote');
  assert.ok(c1.ask > c0.ask * 1.05, `Call verteuert sich mit der Meldung (${c0.ask} → ${c1.ask})`);
  assert.equal(g.derivs.view(call).spotSrc, 'evening', 'Ansicht nennt die Quelle des Basiswertkurses');
  // Abendabschluss unter der Schwelle löst nichts aus, die Mitte des Market Makers unter der Schwelle schon
  s.last = Math.round(ko.strike * 0.98 * 100) / 100;
  s.tape.unshift({ symbol: SYM, price: s.last, qty: 1, ts: g.clock.now() + 1, evening: true });
  step(ctx);
  assert.equal(ko.status, 'active', 'einzelner Abendkurs löst keinen Knock-out aus');
  sent.length = 0;
  s.fair = ko.strike * 0.97; s.imp = 0; s.eveImp = 0; s.qd = 0;
  step(ctx);
  assert.equal(ko.status, 'ko', 'Knock-out an der Mitte des Market Makers im Abendhandel');
  const m = sent.find((x) => x.type === 'derivKO' && x.id === ko.id);
  assert.ok(m && m.venue === 'evening', 'Meldung nennt den Abendhandel');
  assert.ok(p.inbox.some((i) => i.title.includes('Knock-out') && /Abendhandel/.test(i.text)), 'Benachrichtigung erklärt den Kurs');
});

test('Krypto bleibt rund um die Uhr: Kurs bewegt sich bei geschlossener Börse, keine Indikation, kein außerbörslich', async () => {
  const ctx = setup();
  const { g } = ctx;
  toOpen(ctx);
  toClosed(ctx);
  night(g, true);
  try {
    const c = g.stocks.get('WIBC');
    const seen = new Set([c.last]);
    for (let i = 0; i < 12; i++) { step(ctx); seen.add(c.last); }
    assert.ok(seen.size > 1, 'Krypto handelt weiter');
    const t = tk(g, 'WIBC');
    assert.equal(t.ind, undefined);
    assert.equal(t.ah, undefined);
    assert.equal(indication(g, c), null);
  } finally { night(g, false); }
});
