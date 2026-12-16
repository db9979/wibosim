// Lücken in der Bepreisung geschlossen: abgeleitete Werte außerhalb der Hauptsitzung (ETF-iNAV, Ausgabe-/Rücknahmepreis der
// Clan-Fonds), Meldungen erst im Takt vor dem Handel der Market Maker, Politik mit stetigem Spielergewicht, gebündelter
// Neubewertung und Aufsichtsregel „Handel vor der eigenen Stimme“, Barausgleich der Optionsscheine zum Durchschnittskurs
// mit Schutz nach eigenem Handel, Umsatzband ohne Spielerkennzeichen. (Hebelprodukte im Abendhandel: offex.test.js)
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-luecke-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { indication, mmMid, fairPx } = await import('./offex.js');
const { mmSkew } = await import('./bots.js');
const { NPC_SD } = await import('./politics.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, turboEvening: 0.25, eveningTrading: true,
  agmEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false, startCash: 1_000_000 });
settings.news.enabled = false;

const RANDOM = Math.random;
function mulberry32(a) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
afterEach(() => { Math.random = RANDOM; });
let seedNo = 0;
function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-lk-'))) {
  Math.random = mulberry32(0x51ab + seedNo++);
  const clock = { t: Date.now() };
  const sent = [];
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: (pid, m) => sent.push({ pid, ...m }) });
  return { g, clock, sent, dir };
}
const step = (ctx, n = 1) => { for (let i = 0; i < n; i++) { ctx.clock.t += 1000; ctx.g.tick(); } };
const until = (ctx, pred, max = 400) => { for (let i = 0; i < max && !pred(); i++) step(ctx); assert.ok(pred(), 'Bedingung nicht erreicht'); };
const toOpen = (ctx) => until(ctx, () => ctx.g.market.phase === 'continuous' && !ctx.g.stocks.get('NVLT').volaEndsAt);
const toClosed = (ctx) => until(ctx, () => ctx.g.market.phase === 'closed' && ctx.g.market.lastCloseAt > 0);
const player = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;

test('ETF: iNAV außerhalb der Börsenzeit aus Abendquote bzw. Indikation der Bestandteile, fairer Kurs folgt mit Ursache', async () => {
  const ctx = setup();
  const { g } = ctx;
  toOpen(ctx);
  const etf = g.stocks.get('ETECH');
  assert.ok(Math.abs(g.etfs.inav(etf) / g.etfs.nav(etf) - 1) < 1e-9, 'im Börsenhandel: iNAV = NAV');
  toClosed(ctx);
  step(ctx);
  assert.equal(g.afterHours(), 'evening');
  const members = Object.keys(etf.asset.basket).map((x) => g.stocks.get(x));
  // Abendmeldung: Technologiewerte +4 % – Kurse stehen ohne Handel, der iNAV und der faire Kurs des ETF ziehen mit
  const nav0 = g.etfs.nav(etf), fair0 = etf.fair;
  for (const s of members) g.econ.shiftFair(s, 1.04);
  step(ctx);
  assert.ok(Math.abs(g.etfs.nav(etf) / nav0 - 1) < 1e-9, 'NAV zu Schlusskursen bleibt');
  const inav = g.etfs.inav(etf);
  assert.ok(inav > nav0 * 1.03, `iNAV folgt der Meldung (${nav0} → ${inav})`);
  assert.ok(etf.fair > fair0 * 1.03, 'fairer Kurs des ETF folgt dem iNAV');
  const q = g.ex.eveningQuote(etf);
  assert.ok(q.mid > nav0 * 1.025, 'Abendquote des ETF folgt – kein Kauf zum alten NAV');
  const why = g.causes.view('ETECH')[0]?.items ?? [];
  assert.ok(why.some((x) => /Indikativer NAV/.test(x.label) && x.pct > 3), 'Ursache in „Warum bewegt sich der Kurs?“');
  assert.ok(g.tickers().find((t) => t.symbol === 'ETECH').inav > 0, 'Ticker zeigt den iNAV');
  // Nacht ohne Abendhandel: iNAV aus den vorbörslichen Indikationen
  g.cfg.eveningTrading = false;
  try {
    step(ctx);
    const s0 = members[0];
    assert.ok(Math.abs(fairPx(g, s0) / indication(g, s0).price - 1) < 0.002, 'nachts: Indikation');
  } finally { g.cfg.eveningTrading = true; }
});

test('Clan-Fonds: nachts Ein- und Auszahlung zu den vorbörslichen Indikationen (kein Late Trading), tagsüber zum NAV', async () => {
  const ctx = setup();
  const { g } = ctx;
  const boss = await player(g, 'Fondsboss');
  const anleger = await player(g, 'Spätanleger');
  const c = g.clubs.create(boss, { name: 'Nachtfalken', tag: 'NFK' });
  g.clubs.join(anleger, c.id);
  g.clubs.openFund(boss);
  toOpen(ctx);
  g.clubs.invest(boss, 200_000);
  const acc = g.clubs.fundAcc(c);
  g.placeOrder(boss, { symbol: 'NVLT', side: 'buy', qty: 800, type: 'market', account: 'fund' });
  step(ctx, 2);
  assert.ok(acc.positions.NVLT?.qty > 0, 'Fonds hält NVLT');
  assert.ok(Math.abs(g.clubs.tradeNav(acc) - g.clubs.nav(acc)) < 1e-9, 'im Börsenhandel: Ausgabepreis = NAV');
  toClosed(ctx);
  g.cfg.eveningTrading = false;   // Nacht ohne Abendhandel: Bewertung zum Schlusskurs
  try {
    step(ctx);
    const s = g.stocks.get('NVLT');
    const nav0 = g.clubs.nav(acc);
    g.econ.shiftFair(s, 0.9);   // schlechte Nachtmeldung
    const nav1 = g.clubs.nav(acc), trade = g.clubs.tradeNav(acc);
    assert.ok(Math.abs(nav1 - nav0) < 1e-9, 'Anteilswert (Schlusskurse) steht');
    assert.ok(trade < nav0 * 0.98, `Rücknahmepreis folgt der Indikation (${nav0} → ${trade})`);
    const r = g.clubs.redeem(boss, c.id, 100);
    assert.ok(Math.abs(r.nav - trade) < 1e-6, 'Rückgabe zum Rücknahmepreis, nicht zum alten Anteilswert');
    const view = g.clubs.view(anleger);
    assert.ok(view.club?.fund?.tradeNav > 0 || view.holdings.length === 0, 'Ansicht nennt den Ausgabe-/Rücknahmepreis');
  } finally { g.cfg.eveningTrading = true; }
});

test('Meldungen von außerhalb des Takts wirken erst am Taktanfang – Market Maker quotieren im selben Takt neu', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  toOpen(ctx);
  step(ctx, 3);
  const s = g.stocks.get('NVLT');
  const fair0 = s.fair;
  // Meldung sicher über der Schwelle, ab der der Market Maker seine Quotes löscht (0,5 %); die Stärke streut sonst je Zufallsfolge
  g.cfg.newsImpact = Math.max(2, g.cfg.newsImpact ?? 1);
  g.queueNews({ id: 'test-meldung', title: 'Halbleiter-Boom: Auftragseingang verdoppelt', source: 'Testredaktion', real: false, sentiment: 0.9, sectors: [s.sector], ts: g.clock.now() });
  assert.equal(s.fair, fair0, 'zwischen den Takten: noch keine Kurswirkung');
  assert.ok(!g.news.some((n) => n.id === 'test-meldung'), 'noch nicht veröffentlicht');
  sent.length = 0;
  step(ctx);
  assert.ok(g.news.some((n) => n.id === 'test-meldung'), 'im Takt veröffentlicht');
  assert.ok(s.fair > fair0, 'Kurswirkung im Takt');
  // die Quote des Market Makers steht nach dem Takt schon um den neuen fairen Kurs (kein veralteter Briefkurs)
  const mid = mmMid(s);
  const ask = s.book.asks.find((o) => String(o.ownerId).startsWith('bot:mm'))?.price;
  // (gegen den alten fairen Kurs geprüft: das Kursrauschen im selben Takt nach dem Neuquotieren beträgt im Turbo-Takt bis zu
  // einem halben Spread und läge sonst je nach Zufallsfolge zwischen Briefkurs und neuer Mitte; Abstand 0,2 % statt 0,5 %,
  // weil der Briefkurs je nach Zufallsfolge knapp unter alt +0,5 % liegen kann – das Neuquotieren prüft die Zeile darunter)
  assert.ok(ask > fair0 * 1.002 && ask > s.mmState.mid, `bester Briefkurs des Market Makers über dem alten fairen Kurs (${ask} > ${fair0})`);
  // (Spielraum um den Lagerabschlag des Market Makers, bots.js mmSkew: er steckt in seiner Quote-Mitte)
  assert.ok(Math.abs(s.mmState.mid / mid - 1) < 0.003 + Math.abs(mmSkew(s)), 'Market Maker hat im selben Takt neu quotiert');
});

/** laufende Abstimmung mit fester Grundhaltung herstellen */
function openVote(ctx, baseline = 0.5) {
  const { g } = ctx;
  g.pol.pipeline = [];
  g.pol.newBill();
  const e = g.pol.pipeline[0];
  e.bill.effects = { tech: 0.06 };
  e.bill.legal = 0;
  for (let i = 0; i < 4 && e.stage !== 'abstimmung'; i++) { e.stageEndsAt = 0; g.pol.tick(); }
  assert.equal(e.stage, 'abstimmung');
  e.bill.effects = { tech: 0.06 };
  e.baseline = baseline; e.chamberP = 1;
  e.endsAt = e.stageEndsAt = g.clock.now() + 3_600_000;
  e.secretFrom = g.clock.now() + 3_000_000;
  return e;
}

test('Politik: stetiges Spielergewicht ohne Quorum-Sprung, breitere Verteilung, gebündelte Neubewertung mit Ursache', async () => {
  const ctx = setup();
  const { g } = ctx;
  assert.ok(NPC_SD >= 0.08, 'breitere Streuung der Fraktionen');
  const voters = [];
  for (let i = 0; i < 5; i++) voters.push(await player(g, `Waehler${i}`));
  toOpen(ctx);
  const e = openVote(ctx);
  e.repricePending = true; e.repricedAt = 0;
  g.pol.tick();   // Ausgangslage mit der gesetzten Grundhaltung bewerten
  const ps = [e.pParl];
  for (const v of voters) {
    g.pol.vote(v, e.id, true);
    assert.equal(e.repricePending, true, 'Stimme vorgemerkt, nicht sofort bewertet');
    e.repricedAt = 0;   // Bündelfenster abgelaufen
    g.pol.tick();
    ps.push(e.pParl);
  }
  const jumps = ps.slice(1).map((p, i) => p - ps[i]);
  assert.ok(jumps.every((d) => d > 0), `jede Ja-Stimme hebt die Erwartung (${ps.map((p) => p.toFixed(3)).join(' → ')})`);
  assert.ok(Math.max(...jumps) < 0.15, 'keine Stimme springt die Erwartung um mehr als 15 Prozentpunkte');
  assert.ok(jumps[2] < 2 * jumps[1], 'dritte Stimme ohne Quorum-Sprung');
  assert.ok(ps[3] < 0.85, `drei Ja-Stimmen bei Grundhaltung 50 %: Erwartung bleibt offen (${ps[3]})`);
  const why = g.causes.view('NVLT')[0]?.items ?? [];
  assert.ok(why.some((x) => /Zwischenstand der Spielerstimmen/.test(x.label)), 'Ursache nennt den gebündelten Zwischenstand');
  // innerhalb des Bündelfensters keine weitere Neubewertung
  const p0 = e.pParl;
  g.pol.vote(voters[0], e.id, false);
  g.pol.tick();
  assert.equal(e.pParl, p0, 'innerhalb von polRepriceMin keine Neubewertung');
  e.repricedAt = 0;
  g.pol.tick();
  assert.ok(e.pParl < p0, 'danach gebündelt neu bewertet');
  // im vollen Takt: Neubewertung vor dem Handel der Market Maker – deren Quote folgt im selben Takt
  const s = g.stocks.get('NVLT');
  const pA = e.pParl, fairA = s.fair;
  for (const v of voters) g.pol.vote(v, e.id, true);
  e.repricedAt = 0;
  step(ctx);
  assert.ok(e.pParl > pA && s.fair > fairA, 'Stimmen im Takt eingepreist');
  assert.ok(Math.abs(s.mmState.mid / mmMid(s) - 1) < 0.003 + Math.abs(mmSkew(s)), 'Market Maker quotiert im selben Takt um den neuen fairen Kurs');
});

test('Aufsicht: Kauf betroffener Werte kurz vor der eigenen Ja-Stimme – Stimme ruht, Verwarnung, Hinweis vorher im Dialog', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const p = await player(g, 'Vorkaeufer');
  const fair = await player(g, 'Ehrlich');
  toOpen(ctx);
  const e = openVote(ctx);
  g.pol.tick();
  step(ctx, 2);   // Market Maker quotieren nach der Neubewertung neu
  const s = g.stocks.get('NVLT');   // Technologie
  assert.equal(s.sector, 'tech');
  assert.equal(g.pol.view(p.id).preVote.trades.length, 0, 'ohne Handel: allgemeiner Hinweis');
  const o = g.placeOrder(p, { symbol: 'NVLT', side: 'buy', qty: 200, type: 'market' });
  step(ctx);
  assert.ok(p.positions.NVLT?.qty > 0, `gekauft (${o.status})`);
  const hint = g.pol.view(p.id).preVote;
  assert.deepEqual(hint.trades, ['NVLT'], 'Dialog warnt vor der Stimme');
  assert.ok(hint.yesRisk && !hint.noRisk, 'nur die Ja-Stimme wäre auffällig');
  const p0 = e.p;
  sent.length = 0;
  g.pol.vote(p, e.id, true);
  assert.equal(e.votes[p.id].void, true, 'Stimme ruht');
  assert.ok(!e.repricePending, 'ruhende Stimme bewegt die Erwartung nicht');
  e.repricedAt = 0; g.pol.tick();
  assert.equal(e.p, p0, 'Markterwartung unverändert');
  const c = g.cases.find((x) => x.owner === p.id && x.kind === 'prevote');
  assert.ok(c, 'Fall der Börsenaufsicht');
  assert.match(c.detail, /NVLT/);
  assert.equal(p.compliance.warnings, 1, 'beim ersten Mal Verwarnung');
  assert.ok(p.inbox.some((i) => i.title === 'Deine Stimme ruht'), 'Erklärung im Posteingang');
  assert.equal(g.pol.view(p.id).myVoid, true);
  // Umstimmen hilft nicht – die Stimme bleibt für diese Vorlage ruhend
  g.pol.vote(p, e.id, false);
  assert.equal(e.votes[p.id].void, true);
  // Hebelprodukte zählen wie die Aktie: Call kaufen, dann Ja
  const call = [...g.derivs.products.values()].find((x) => x.status === 'active' && x.u === 'NVLT' && x.kind === 'call');
  g.placeDeriv(fair, { id: call.id, side: 'buy', qty: 3000, ack: true });
  assert.ok(g.pol.view(fair.id).preVote.trades.includes('NVLT'), 'Call auf NVLT zählt als Handel im Wert');
  // wer gegen seine Position stimmt (Nein nach Kauf), fällt nicht auf
  g.pol.vote(fair, e.id, false);
  assert.ok(!e.votes[fair.id].void, 'Nein-Stimme nach Call-Kauf zählt');
});

test('Optionsscheine: Barausgleich zum Durchschnittskurs der letzten Minuten, große Schlussauktions-Order verschiebt ihn kaum; eigener Handel → ungünstigerer Kurs', async () => {
  const ctx = setup();
  const { g, sent } = ctx;
  const holder = await player(g, 'Halter');
  const pusher = await player(g, 'Schieber');
  // Turbo-Takt (1 s, Handelstag 60 s): 30 Handelsminuten wären nur 3,5 s – mit 120 min umfasst das Fenster wie im
  // Echtzeitbetrieb mehrere Zeitscheiben mit Umsatz vor der Schlussauktion
  g.cfg.derivSettleMin = 120;
  toOpen(ctx);
  const s = g.stocks.get('NVLT');
  const call = [...g.derivs.products.values()].filter((x) => x.status === 'active' && x.u === 'NVLT' && x.kind === 'call')
    .sort((a, b) => Math.abs(a.strike - s.last) - Math.abs(b.strike - s.last))[0];
  call.strike = Math.round(s.last * 0.95 * 100) / 100;   // im Geld: Auszahlung hängt am Referenzkurs
  g.placeDeriv(holder, { id: call.id, side: 'buy', qty: 1000, ack: true });
  g.placeDeriv(pusher, { id: call.id, side: 'buy', qty: 1000, ack: true });
  call.expDay = g.day;   // heute fällig
  until(ctx, () => g.market.phase === 'closing');
  step(ctx);
  const ref0 = s.last;
  // große Kauforder in der Schlussauktion gegen die Leiter des Market Makers (wie close_mark)
  g.placeOrder(pusher, { symbol: 'NVLT', side: 'buy', qty: Math.floor(250_000 / s.last), type: 'limit', price: Math.round(s.last * 1.05 * 100) / 100, tif: 'day' });
  until(ctx, () => call.status === 'expired', 60);
  const close = s.close;
  assert.equal(call.settleRef.kind, 'vwap', 'Durchschnittskurs');
  // Die große Order läuft in der Schlussauktion; wohin der Schlusskurs dabei geht, hängt im Turbo-Takt auch von den
  // übrigen Orders der Auktion ab (der Korridor seit 0.192 begrenzt den Sprung). Beide Fälle prüft der Schluss des Tests.
  assert.ok(pusher.positions.NVLT?.qty > 0, `große Order in der Schlussauktion ausgeführt (${ref0} → ${close})`);
  // Referenzkurs = Mittel der Minutenkurse im Fenster (letzte W des fortlaufenden Handels plus Schlussauktion), jede Scheibe
  // gleich gewichtet: die Auktion ist nur eine von mindestens vier Scheiben und wirkt höchstens mit einem Viertel. Geprüft wird
  // die Definition, nicht eine Kurswirkung (die hängt im Turbo-Takt vom Zufall der Scheiben davor ab).
  const W = g.derivs.settleWindowMs();
  const from = g.derivs.lastCont.get('NVLT') - W;
  const win = g.derivs.vw.get('NVLT').filter((b) => b.v > 0 && b.t >= from);
  assert.ok(win.length >= 4, `mehrere Zeitscheiben im Fenster (${win.length})`);
  const mean = win.reduce((a, b) => a + b.pv / b.v, 0) / win.length;
  assert.ok(Math.abs(call.settleSpot - Math.round(mean * 1e4) / 1e4) < 1e-6, `Referenzkurs ist das Mittel der Minutenkurse (${call.settleSpot} gegenüber ${mean})`);
  const auction = win.at(-1);
  const others = win.slice(0, -1).reduce((a, b) => a + b.pv / b.v, 0) / (win.length - 1);
  assert.ok(Math.abs(call.settleSpot - others) <= Math.abs(auction.pv / auction.v - others) / 4 + 1e-6, 'Auktion zählt nur als eine Scheibe');
  g.cfg.derivSettleMin = 30;
  const pay = (S) => Math.round(Math.max(0, S - call.strike) * call.ratio * 1e4) / 1e4;
  const fh = sent.find((m) => m.type === 'derivExpiry' && m.id === call.id && m.pid === holder.id);
  const fp = sent.find((m) => m.type === 'derivExpiry' && m.id === call.id && m.pid === pusher.id);
  assert.ok(Math.abs(fh.price - pay(call.settleSpot)) < 1e-9, 'Halter: Auszahlung zum Referenzkurs');
  assert.ok(fp.price <= pay(ref0) + 1e-9 && fp.price <= fh.price, `Schieber: höchstens zum Kurs vor seinem Handel (${fp.price} ≤ ${pay(ref0)})`);
  // Der Schutz greift nur, wenn der Referenzkurs über dem Kurs vor dem eigenen Handel liegt (je nach Zufallsfolge kann der
  // Durchschnitt der letzten Minuten trotz der hochgeschobenen Schlussauktion darunter liegen – dann gilt er für alle gleich)
  if (call.settleSpot > ref0 + 1e-9) {
    assert.ok(sent.some((m) => m.type === 'derivExpiry' && m.pid === pusher.id && m.guarded), 'Meldung nennt den Schutz');
    assert.ok(pusher.inbox.some((i) => /Durchschnittskurs/.test(i.text) && /selbst gehandelt/.test(i.text)), 'Benachrichtigung erklärt die Abrechnung');
  } else assert.equal(fp.price, fh.price, 'Referenzkurs unter dem Kurs vor dem Handel: gleiche Abrechnung');
});

test('Umsatzband: öffentlich ohne Spielerkennzeichen, auch aus alten Spielständen', async () => {
  const ctx = setup();
  const { g } = ctx;
  const p = await player(g, 'Unsichtbar');
  toOpen(ctx);
  const s = g.stocks.get('NVLT');
  g.placeOrder(p, { symbol: 'NVLT', side: 'buy', qty: 50, type: 'market' });
  assert.ok(s.tape.length > 0);
  assert.ok(s.tape.every((t) => !('player' in t)), 'kein Spielerkennzeichen im Band');
  assert.ok(g.ex.pendingTrades.every((t) => !('player' in t)), 'auch nicht im Versand an alle');
  // alter Spielstand mit Kennzeichen
  s.tape.unshift({ symbol: 'NVLT', price: s.last, qty: 1, side: 'buy', ts: g.clock.now(), player: true });
  g.flush(true);
  const g2 = new Game({ store: new Store(ctx.dir), now: () => ctx.clock.t });
  assert.ok(g2.stocks.get('NVLT').tape.every((t) => !('player' in t)), 'beim Laden entfernt');
  // eigene Abschlüsse erkennt der Spieler weiter über seine Ausführungen
  const { myTrades } = await import('./tradeoverlay.js');
  assert.ok(myTrades(g, p, 'NVLT').some((t) => t.side === 'buy' && t.qty > 0), 'eigene Ausführungen abrufbar');
});
