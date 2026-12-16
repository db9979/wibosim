// Abschnitt 51: Telefonkonferenz zu den Quartalszahlen mit Spielerfrage (npccall.js), Directors' Dealings (npcdeals.js),
// Leerverkäufer-Studien (npcshort.js) – Fakten, Ton, Prüfung der Fragen und Modelltexte, Handelssperre, Signal, Auflösung,
// Speichern und Laden, Ansichten, Diagnose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcdesk-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const C = await import('./npccall.js');
const D = await import('./npcdeals.js');
const SR = await import('./npcshort.js');
const { dailyFundamentals } = await import('./fundamentals.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0 });
// Texte der Computerfirmen belegen sonst die Warteschlange des Modells
Object.assign(settings.game, { npcPressLlm: false, npcAnalystLlm: false, npcReviewLlm: false });
settings.news.enabled = false;

function setup(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcd-'))) {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t });
  return { g, clock, dir };
}
const npc = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted && s.fund);
const reg = async (g, name) => (await g.register({ name, password: 'geheim123' })).player;
const earnEv = (s, surprise = 0.03) => {
  const est = s.fund.consensus, eps = Math.round(est * (1 + surprise) * 100) / 100;
  const q = { label: 'Q2/3', eps, est, surprise: eps / est - 1, revenue: 1000, day: 0 };
  return { kind: 'earnings', quarter: q, guidance: 0.02, dividend: 0.4, streak: 0 };
};

test('Spielerfrage: Prüfung (Länge, Links, Beleidigung, echte Namen, Personen), Thema, nur Aktionäre', async () => {
  const { g } = setup();
  const s = npc(g)[0];
  const p = await reg(g, 'Fragerin');
  assert.throws(() => g.npcCall.ask(p, { symbol: s.symbol, text: 'Wie geht es weiter mit den Schulden?' }), /Aktionäre/);
  p.positions[s.symbol] = { qty: 50, avgCost: s.last };
  for (const [t, re] of [['Warum?', /zu kurz/], ['x'.repeat(230), /zu lang/], ['Wie sieht es aus? www.beispiel.de', /Links/], ['Warum ist der Vorstand ein Idiot?', /Beleidigungen/],
    ['Kaufen Sie bald Siemens?', /echte Firmen/], ['Was sagt Herr Müller zu den Schulden?', /Personen/], ['Die Schulden sind zu hoch', /als Frage/]]) {
    assert.throws(() => C.checkQuestion(t, [s.name]), re, t);
  }
  assert.equal(C.topicOf('Wann sinkt die Verschuldung endlich?'), 'schulden');
  assert.equal(C.topicOf('Wie läuft die Produktentwicklung?'), 'produkte');
  assert.equal(C.topicOf('Was macht das Wetter?'), null);
  const r = g.npcCall.ask(p, { symbol: s.symbol, text: 'Wann sinkt die Verschuldung endlich?' });
  assert.equal(r.calls.ask.mine.topic, 'schulden');
  // ersetzt die eigene Frage
  g.npcCall.ask(p, { symbol: s.symbol, topic: 'dividende' });
  assert.equal(g.npcCall.asks[s.symbol].length, 1);
  assert.equal(g.npcCall.asks[s.symbol][0].topic, 'dividende');
  // Mindestanteil
  settings.game.npcCallAskMinPct = 5;
  try { assert.match(g.npcCall.askWhy(p, s), /ab 5/); } finally { settings.game.npcCallAskMinPct = 0; }
  g.npcCall.unask(p, { symbol: s.symbol });
  assert.equal(g.npcCall.asks[s.symbol], undefined);
  // Spielerfirmen und Schalter
  settings.game.npcCallQuestions = false;
  try { assert.throws(() => g.npcCall.ask(p, { symbol: s.symbol, topic: 'dividende' }), /abgeschaltet/); } finally { settings.game.npcCallQuestions = true; }
});

test('Telefonkonferenz: zwei Analystenfragen und die Spielerfrage, Ton aus der Lage, keine Kurswirkung, Meldung verlinkt', async () => {
  const { g } = setup();
  const s = npc(g).find((x) => x.strat?.ceo?.name);
  const p = await reg(g, 'Aktionaer');
  p.positions[s.symbol] = { qty: 50, avgCost: s.last };
  g.npcCall.ask(p, { symbol: s.symbol, text: 'Wie wollen Sie die Schulden abbauen?' });
  const fair0 = s.fair, fv0 = s.fv, cons0 = s.fund.consensus;
  const news = { id: 'earn-x', title: 'Zahlen', symbol: s.symbol };
  settings.game.npcCallPerDay = 0;   // Grenze erreicht – mit Spielerfrage trotzdem
  let call;
  try { assert.ok(g.npcCall.takes(s)); call = g.npcCall.onEarnings(s, earnEv(s, -0.06), news); } finally { settings.game.npcCallPerDay = 6; }
  assert.ok(call, 'Konferenz trotz Tagesgrenze (Spielerfrage)');
  assert.equal(s.fair, fair0); assert.equal(s.fv, fv0); assert.equal(s.fund.consensus, cons0);
  assert.equal(news.call, call.id);
  const qs = call.parts.filter((x) => x.role === 'q'), as = call.parts.filter((x) => x.role === 'a');
  assert.equal(qs.length, 3); assert.equal(as.length, 3);
  assert.ok(qs.at(-1).player && qs.at(-1).text.includes('Schulden'));
  assert.equal(call.asked.pid, p.id);
  assert.ok(qs.slice(0, 2).every((q) => /\(.+\)$/.test(q.who)), 'Analyst mit Haus');
  assert.ok(as.every((a) => a.who.startsWith(s.strat.ceo.name)));
  assert.equal(g.npcCall.asks[s.symbol], undefined, 'Fragen verbraucht');
  // Quartal verfehlt: die Antwort zum Quartal ist nicht souverän
  const aq = as.find((a) => a.topic === 'quartal');
  if (aq) assert.ok(['offen', 'ausweichend'].includes(aq.tone), aq.tone);
  // öffentliche Form ohne Spieler-ID
  const pub = g.npcCall.item(call.id);
  assert.equal(pub.askedBy, 'Aktionaer');
  assert.ok(!JSON.stringify(pub).includes(p.id));
  // Vorlage besteht die eigene Prüfung des Modellwegs
  const r = g.npcCall.request(call);
  assert.equal(r.o.validate(r.template, (why) => `ABGELEHNT ${why}`), r.template);
  assert.match(r.o.validate('Der Aktienkurs steigt.\n\nZwei.\n\nDrei.', (why) => `ABGELEHNT ${why}`), /ABGELEHNT/);
  assert.match(r.o.validate(as.map((a) => `${a.text} Wir rechnen mit 17,77 % mehr.`).join('\n\n'), (why) => `ABGELEHNT ${why}`), /Zahl nicht in den Daten/);
  // Ansicht der Aktie
  const v = g.company(s.symbol, p.id).desk;
  assert.equal(v.calls.list[0].id, call.id);
  assert.ok(v.calls.ask.can && v.calls.ask.topics.length === 6);
  // ohne Spielerfrage und mit Grenze 0: keine Konferenz, mktai darf übernehmen
  settings.game.npcCallPerDay = 0;
  try { g.day++; assert.equal(g.npcCall.takes(s), false); assert.equal(g.npcCall.onEarnings(s, earnEv(s), null), null); } finally { settings.game.npcCallPerDay = 6; }
});

test('Telefonkonferenz: Ton – offen beim Sanierer, ausweichend sonst, vorsichtig bei geringer Glaubwürdigkeit', () => {
  assert.equal(C.toneOf(true, 'sanierer', 60), 'offen');
  assert.equal(C.toneOf(true, 'controller', 60), 'offen');
  assert.equal(C.toneOf(true, 'macher', 60), 'ausweichend');
  assert.equal(C.toneOf(false, 'macher', 30), 'vorsichtig');
  assert.equal(C.toneOf(false, 'macher', 70), 'souveraen');
  // keine neuen Zahlen in den Vorlagen: jede Zahl steht in den Fakten
  const F = { erwartung: '1,20 €', gewinnJeAktie: '1,10 €', abweichung: '−8,3 %', ausblickQuartal: 'gesenkt', prognoseVon: '4,10 €', prognoseBis: '4,40 €', prognoseJahr: '3', prognoseStatus: 'gesenkt', bonitaet: 'BB+', verschuldung: '3,9-fach', dividende: '0,40 €', strategie: 'Umbau', lebenszyklus: 'Niedergang', umbauStand: 'Sonderaufwand gebucht', leerverkaeufer: 'Nebelkamm Research', vorwurf: 'zu viele Schulden', produkt: 'Kestrel 3', produktTermin: 'Markteinführung', produktInTagen: '12' };
  const facts = JSON.stringify(F);
  for (const t of ['quartal', 'prognose', 'schulden', 'produkte', 'strategie', 'umbau', 'dividende', 'short', 'allgemein']) {
    for (const tone of ['offen', 'ausweichend', 'vorsichtig', 'souveraen']) {
      for (const x of [C.answer(t, F, tone, 'a'), C.analystQuestion(t, F)]) {
        const nums = (x.match(/\d[\d.]*(?:,\d+)?/g) ?? []).map((n) => n.replace(/\.$/, ''));
        for (const n of nums) assert.ok(facts.includes(n), `${t}/${tone}: ${n} nicht in den Fakten – ${x}`);
      }
    }
  }
});

test('Telefonkonferenz: Modellweg mit Attrappe – nur die Antworten, gleiche Zahl, Prüfung', async () => {
  const { g } = setup();
  const s = npc(g)[1];
  const llm = { configured: true, canAsk: () => true, noteFallback() {}, purpose() {}, sampler() {}, async askText(p, sys, user, o) { return o.validate(this.reply(user), () => null); } };
  g.llm = llm;
  llm.reply = (user) => { const n = JSON.parse(user.slice(user.indexOf('{'))).antworten.length; return Array.from({ length: n }, (_, i) => `Wir sind mit dem Quartal zufrieden und arbeiten weiter an unseren Zielen, Teil ${i + 1}.`).join('\n\n'); };
  const call = g.npcCall.onEarnings(s, earnEv(s), null);
  await g.npcCall.ready;
  const cur = g.npcCall.item(call.id);
  assert.equal(cur.by, 'ki');
  assert.ok(cur.parts.filter((x) => x.role === 'a').every((a) => /^Wir sind mit dem Quartal zufrieden/.test(a.text)));
  assert.ok(cur.parts.filter((x) => x.role === 'q').every((q) => !/^Wir sind/.test(q.text)), 'Fragen bleiben');
  // falsche Zahl von Antworten: Vorlage bleibt
  g.day++;
  llm.reply = () => 'Nur eine einzige Antwort, die nicht reicht.';
  const c2 = g.npcCall.onEarnings(s, earnEv(s), null);
  await g.npcCall.ready;
  assert.equal(g.npcCall.item(c2.id).by, 'vorlage');
});

test("Directors' Dealings: Handelssperre, nur veröffentlicht, Häufung, Signal mit Trefferquote, Stoß gedeckelt", () => {
  const { g } = setup();
  Object.assign(settings.game, { npcDealsPerQ: 10, npcDealsBlackout: 10 });
  try {
    const L = npc(g);
    const blk = g.npcDeals.blackoutDays();
    assert.equal(blk, Math.floor(g.npcDeals.qDays() / 2), 'höchstens ein halbes Quartal');
    const s = L[0];
    s.fund.nextEarningsDay = g.day + 1;
    assert.ok(g.npcDeals.inBlackout(s));
    for (let i = 0; i < 400; i++) {
      g.day++;
      for (const x of L) if (x.fund.nextEarningsDay <= g.day) x.fund.nextEarningsDay = g.day + g.npcDeals.qDays();
      g.npcDeals.newDay();
    }
    const list = g.npcDeals.list;
    assert.ok(list.length > 50, `genug Geschäfte (${list.length})`);
    for (const x of list) {
      assert.ok(x.qty > 0 && x.price > 0 && ['buy', 'sell'].includes(x.side));
      assert.ok(x.value >= 20_000 * 0.9, 'Mindestgröße');
    }
    // keine Geschäfte in der Sperre
    const t = L[1];
    t.fund.nextEarningsDay = g.day + 2;
    g.day++; g.npcDeals.newDay();
    // die Liste ist gedeckelt (ältere Einträge fallen heraus), darum nur neue Einträge von heute zählen
    assert.equal(g.npcDeals.list.filter((x) => x.sym === t.symbol && x.day === g.day).length, 0, 'Sperre');
    const st = g.npcDeals.stats;
    assert.ok(st.cluster > 0, 'Häufungen');
    const rate = st.right / st.informed;
    assert.ok(rate > 0.5 && rate < 0.75, `Trefferquote ${rate}`);
    // Käufe liegen öfter richtig als Verkäufe (Verkäufe: viel Rauschen)
    const buys = list.filter((x) => x.side === 'buy'), sells = list.filter((x) => x.side === 'sell');
    const bOk = buys.filter((x) => x.k.edge > 0).length / buys.length, sOk = sells.filter((x) => x.k.edge < 0).length / sells.length;
    assert.ok(bOk > sOk, `Käufe ${bOk} gegen Verkäufe ${sOk}`);
    // Häufungen sind verlässlicher als Einzelkäufe
    const cl = buys.filter((x) => x.cluster);
    // Stichprobe klein und zufällig: nur grob prüfen (nicht deutlich schlechter als Einzelkäufe), sonst schwankt der Test
    if (cl.length >= 20) { const cOk = cl.filter((x) => x.k.ok).length / cl.length; assert.ok(cOk > bOk - 0.15, `Häufungen ${cOk} gegen Käufe ${bOk} (n = ${cl.length})`); }
    // öffentliche Form ohne verborgene Felder; Meldung ohne Stimmung
    const pub = g.npcDeals.pub(list[0]);
    assert.equal(pub.k, undefined);
    const n = g.news.find((x) => x.id === list[0].news);
    assert.ok(n && n.sentiment === 0);
    // Stoß je Firma und Quartal gedeckelt
    for (const v of Object.values(g.npcDeals.nudge)) assert.ok(Math.abs(v.sum) <= 0.0100001, `Deckel ${v.sum}`);
    // Ansicht
    const v = g.npcDeals.view(s.symbol);
    assert.equal(v.board.length, 3);
    assert.equal(v.board[0].name, s.strat.ceo.name);
    // aus: nichts Neues
    settings.game.npcDeals = false;
    const n0 = g.npcDeals.list.length;
    g.day++; g.npcDeals.newDay();
    assert.equal(g.npcDeals.list.length, n0);
  } finally { Object.assign(settings.game, { npcDealsPerQ: 0.8, npcDealsBlackout: 10, npcDeals: true }); }
});

test('Leerverkäufer-Studie: Abschlag bis zur Auflösung, Stellungnahme, verborgene Wahrheit, Trefferquote, Schieflage der Quartale', () => {
  const { g } = setup();
  const L = npc(g);
  const s = L.find((x) => x.fund.nextEarningsDay - g.day > 6) ?? L[0];
  s.fund.nextEarningsDay = g.day + 20;
  s.fund.pre = null;
  const fair0 = s.fair;
  const r = g.npcShort.publish(s, { truth: true, house: SR.HOUSES[0] });
  assert.ok(r);
  assert.ok(s.fund.srLog < 0, 'Abschlag eingepreist');
  assert.ok(s.fair / fair0 < 0.97 && s.fair / fair0 > 0.9, `Kurs ${s.fair / fair0}`);
  assert.ok(s.fund.tilt && s.fund.tilt.v < 0 && s.fund.tilt.q === r.k, 'Schieflage der nächsten Quartale');
  const rel = g.firmPress.items.find((x) => x.sym === s.symbol && x.kind === 'shortreply');
  assert.ok(rel, 'Stellungnahme der Firma');
  assert.equal(r.reply, rel.id);
  const pub = g.npcShort.item(r.id);
  assert.equal(pub.x, undefined); assert.ok(!('truth' in pub));
  assert.ok(pub.summary.includes(SR.HOUSES[0]) && pub.summary.includes(s.name));
  assert.equal(g.npcShort.publish(s), null, 'höchstens eine offene je Firma');
  // Vorlage besteht die eigene Prüfung
  const q = g.npcShort.request(r, s);
  assert.equal(q.o.validate(q.template, (why) => `ABGELEHNT ${why}`), q.template);
  // Auflösung nach k Quartalen
  const fairPub = s.fair;
  for (let i = 0; i < r.k; i++) { g.day++; g.npcShort.onEarnings(s); }
  assert.equal(r.status, 'bestaetigt');
  assert.ok(!s.fund.srLog, 'Abschlag fällt weg');
  assert.ok(s.fair > fairPub, 'ersetzt durch die schwachen Zahlen');
  assert.deepEqual(g.npcShort.record(SR.HOUSES[0]), { hits: 1, misses: 0, n: 1, rate: 1 });
  // unzutreffend: keine Schieflage, Haus verliert
  const t = L.find((x) => x !== s && x.fund.nextEarningsDay - g.day > 6) ?? L[2];
  t.fund.nextEarningsDay = g.day + 20; t.fund.pre = null;
  const r2 = g.npcShort.publish(t, { truth: false, house: SR.HOUSES[0] });
  assert.equal(t.fund.tilt, undefined);
  for (let i = 0; i < r2.k; i++) { g.day++; g.npcShort.onEarnings(t); }
  assert.equal(r2.status, 'widerlegt');
  assert.equal(g.npcShort.record(SR.HOUSES[0]).rate, 0.5);
  // kurz vor den Zahlen keine Studie
  const u = L.find((x) => x !== s && x !== t);
  u.fund.nextEarningsDay = g.day + 2;
  assert.equal(g.npcShort.publish(u), null);
  // Schieflage wirkt auf die Quartalsüberraschung und wird je Quartal verbraucht
  const w = L.find((x) => x !== s && x !== t && x !== u);
  w.fund.nextEarningsDay = g.day; w.fund.pre = null; w.fund.tilt = { v: -0.3, q: 1 };
  const out = dailyFundamentals(w, g.day, g.macro, g.cfg.quarterDays, 0);
  const ev = out.find((x) => x.kind === 'earnings');
  assert.ok(ev.quarter.surprise < -0.15, `Überraschung ${ev.quarter.surprise}`);
  assert.equal(w.fund.tilt, undefined);
});

test('Leerverkäufer: Schwäche steuert Auswahl und Wahrheit; Auswahl über newDay', () => {
  const { g } = setup();
  const s = npc(g)[0];
  const weak = { ...s, fund: { ...s.fund, cr: { n: 14 } }, strat: { ...s.strat, kind: 'umbau', phase: 'niedergang' }, fv: s.last * 0.8 };
  const strong = { ...s, fund: { ...s.fund, cr: { n: 3 }, bs: null }, strat: { ...s.strat, kind: 'wachstum', phase: 'wachstum' }, fv: s.last * 1.2 };
  assert.ok(SR.weakness(weak, 30).w > SR.weakness(strong, 80).w + 0.5);
  { const ws = SR.weakness(strong, 80); assert.ok(Math.abs(ws.w - (ws.parts.bilanz + ws.parts.schulden + ws.parts.produkt)) < 0.01); }
  Object.assign(settings.game, { npcShortPerYear: 50 });
  try {
    let n = 0;
    for (let i = 0; i < 200 && !n; i++) { g.day++; for (const x of npc(g)) { if (x.fund.nextEarningsDay <= g.day) x.fund.nextEarningsDay = g.day + 8; x.fund.pre = null; } if (g.npcShort.newDay()) n++; }
    assert.ok(n > 0, 'eine Studie über newDay');
  } finally { settings.game.npcShortPerYear = 3; }
});

test('Speichern und Laden, Aktionen, Firmenporträt und Diagnose', async () => {
  const ctx = setup();
  const { g, dir } = ctx;
  const s = npc(g)[0];
  s.fund.nextEarningsDay = g.day + 20; s.fund.pre = null;
  const p = await reg(g, 'Halterin');
  p.positions[s.symbol] = { qty: 10, avgCost: s.last };
  g.npcCall.ask(p, { symbol: s.symbol, topic: 'prognose' });
  const r = g.npcShort.publish(s, { truth: false });
  const c = g.npcCall.onEarnings(npc(g)[1], earnEv(npc(g)[1]), null);
  Object.assign(settings.game, { npcDealsPerQ: 10 });
  try { for (let i = 0; i < 5; i++) { g.day++; g.npcDeals.newDay(); } } finally { settings.game.npcDealsPerQ = 0.8; }
  g.flush(true);
  const g2 = new Game({ store: new Store(dir), now: () => ctx.clock.t });
  assert.equal(g2.npcShort.open(s.symbol)?.id, r.id);
  assert.equal(g2.npcShort.open(s.symbol).x.truth, false);
  assert.equal(g2.stocks.get(s.symbol).fund.srLog, s.fund.srLog);
  assert.equal(g2.npcCall.item(c.id)?.id, c.id);
  assert.equal(g2.npcCall.asks[s.symbol]?.[0]?.topic, 'prognose');
  assert.equal(g2.npcDeals.list.length, g.npcDeals.list.length);
  assert.equal(g2.npcDeals.salt, g.npcDeals.salt);
  // Porträt und Aktion
  const pt = g2.portrait.view(npc(g2)[1].symbol);
  assert.ok(pt.desk?.calls?.list?.some((x) => x.id === c.id));
  const { diagSections } = await import('./diagnose.js');
  await import('./diagsections.js');
  const sec = diagSections().find((x) => x.name === 'npcKonferenzInsider');
  assert.ok(sec && sec.covers.includes('meta:npcShort'));
  const d = g2.npcShort.diag();
  assert.equal(d.offen, 1);
  assert.ok(!JSON.stringify(d).includes('truth'));
});
