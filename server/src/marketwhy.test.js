// Marktanalyse (marketwhy.js): Zerlegung der Indexbewegung, Ampel, Konzentration, Empfehlungen, Datenschutz der
// Spielerfassung und die Offline-Texte (marktAnalyse, marktWarum).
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
const MW = await import('./marketwhy.js');
const { offRender } = await import('./offtext/index.js');
const { textIssue } = await import('./offtext/check.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const CFG = { ...MW.MW_DEFAULTS };

test('Indexbeiträge: Gewicht × Veränderung, Summe = Indexbewegung, Punkte aus dem Vortagesstand', () => {
  const m = [
    { symbol: 'AAA', prevClose: 100, last: 110, baseShares: 3 },   // Gewicht 300/600 = 0,5 → +10 % → +5 Pp.
    { symbol: 'BBB', prevClose: 50, last: 45, baseShares: 4 },     // 200/600 → −10 % → −3,33 Pp.
    { symbol: 'CCC', prevClose: 20, last: 20, baseShares: 5 },     // 100/600 → 0
  ];
  const r = MW.indexContrib(m, 12_000);
  assert.ok(Math.abs(r.move - (5 - 10 / 3)) < 1e-9);
  assert.ok(Math.abs(r.points - r.move / 100 * 12_000) < 1e-9);
  assert.equal(r.rows[0].symbol, 'AAA', 'nach Betrag des Beitrags sortiert');
  assert.ok(Math.abs(r.rows.reduce((a, x) => a + x.contrib, 0) - r.move) < 1e-9);
  assert.ok(Math.abs(r.rows.reduce((a, x) => a + x.share, 0) - 1) < 1e-9, 'Anteile summieren sich zu 1');
  // Kurse wie game.index(): Laspeyres-Verhältnis ergibt dieselbe Veränderung
  const idx = (m.reduce((a, s) => a + s.last * s.baseShares, 0) / m.reduce((a, s) => a + s.prevClose * s.baseShares, 0) - 1) * 100;
  assert.ok(Math.abs(idx - r.move) < 1e-9);
});

test('Zerlegung je Wert: Ereignisse gegen Tagesveränderung, Rest ist Handel/Orderfluss', () => {
  const d = MW.decompose(6, { 'Nachricht: Hafen meldet Rekord': { lr: Math.log(1.04) }, 'Zinsentscheid der Zentralbank': { lr: Math.log(1.01) } });
  assert.equal(d.causes.length, 2);
  assert.equal(d.causes[0].group, 'nachrichten');
  assert.equal(d.causes[1].group, 'zentralbank');
  assert.ok(Math.abs(d.causes[0].pct - 4) < 1e-9);
  assert.ok(Math.abs((1 + d.eventPct / 100) * (1 + d.rest / 100) - 1.06) < 1e-9, 'Ereignisse und Rest ergeben multiplikativ die Bewegung');
  assert.ok(d.explained > 0.8 && d.explained < 0.9);
  assert.equal(d.events, 2);
  // gegenläufige Ereignisse erklären nichts, ruhige Werte gelten als erklärt
  assert.equal(MW.decompose(5, { 'Gesetz beschlossen: X': { lr: Math.log(0.98) } }).explained, 0);
  assert.equal(MW.decompose(0.01, {}).explained, 1);
  // Szenario: Label „Szenario: …“ und Szenario-Meldungen der Saison
  assert.equal(MW.mwGroup('Szenario: Ölkrise'), 'szenario');
  assert.equal(MW.mwGroup('Nachricht: Ölpreis explodiert', new Set(['Ölpreis explodiert'])), 'szenario');
  assert.equal(MW.mwGroup('Abstimmung: Mietpreisbremse'), 'politik');
});

test('Ampel: grün erklärt oder ruhig, gelb unter 50 % erklärt, rot bei Aktie über 10 % ohne Ereignis', () => {
  assert.deepEqual(MW.marketAmpel({ move: 1.2, explained: 0, reds: [] }, CFG), { level: 'gruen', big: false, why: 'ruhig' });
  assert.deepEqual(MW.marketAmpel({ move: -4, explained: 0.8, reds: [] }, CFG), { level: 'gruen', big: true, why: 'erklaert' });
  assert.deepEqual(MW.marketAmpel({ move: 4, explained: 0.3, reds: [] }, CFG), { level: 'gelb', big: true, why: 'unerklaert' });
  assert.equal(MW.marketAmpel({ move: 0.5, explained: 1, reds: [{ symbol: 'X' }] }, CFG).level, 'rot');
  // Schwellen aus der Konfiguration
  assert.equal(MW.marketAmpel({ move: 4, explained: 0.3, reds: [] }, { ...CFG, mwExplainedPct: 25 }).level, 'gruen');
  assert.equal(MW.marketAmpel({ move: 4, explained: 0.3, reds: [] }, { ...CFG, mwIndexPct: 5 }).level, 'gruen');
  // je Wert
  assert.equal(MW.stockAmpel(12, MW.decompose(12, {}), CFG), 'rot');
  assert.equal(MW.stockAmpel(12, MW.decompose(12, { 'Nachricht: Kleinigkeit': { lr: Math.log(1.002) } }), CFG), 'gelb', 'ein Ereignis verhindert Rot, erklärt aber zu wenig');
  assert.equal(MW.stockAmpel(9, MW.decompose(9, {}), CFG), 'gelb');
  assert.equal(MW.stockAmpel(4, MW.decompose(4, {}), CFG), 'gruen');
  assert.equal(MW.stockAmpel(12, MW.decompose(12, { 'Quartalszahlen & Unternehmensdaten': { lr: Math.log(1.1) } }), CFG), 'gruen');
});

test('Faktormodell: Marktschwung und Branche aus öffentlichen Kursen, Orderfluss bleibt Rest, Rot nur bei Einzelbewegung', () => {
  // Alle Werte fallen gleichmäßig nach Beta: fast alles ist Marktschwung, kaum Einzelbewegung
  const xs = [['A', 'bank', 1], ['B', 'bank', 1.2], ['C', 'tech', 0.8], ['D', 'tech', 1.1], ['E', 'energie', 0.9], ['F', 'energie', 1]]
    .map(([symbol, sector, beta]) => ({ symbol, sector, beta, rest: beta * Math.log(0.97) }));
  const f = MW.factorSplit(xs);
  assert.ok(Math.abs(f.M + 3) < 1e-9, 'Marktfaktor wird aus den Kursen geschätzt');
  for (const x of f.per.values()) { assert.ok(Math.abs(x.idio) < 1e-9); assert.ok(Math.abs(x.branche) < 1e-9); }
  // Eine Branche steigt zusätzlich: Branchenanteil positiv, Bankwerte mit Branchenbewegung
  const ys = xs.map((x) => ({ ...x, rest: x.rest + (x.sector === 'bank' ? Math.log(1.05) : 0) }));
  const g = MW.factorSplit(ys);
  assert.ok(g.sec.bank > 1, 'Branchenbewegung erkannt');
  assert.ok(g.per.get('A').branche > 1 && Math.abs(g.per.get('C').branche) < g.per.get('A').branche);
  // zu wenige Werte: kein Marktfaktor
  assert.equal(MW.factorSplit(xs.slice(0, 3)).M, 0);
  // Orderfluss-Ursachen (exchange.js) bleiben im Rest und gelten nicht als Erklärung
  assert.equal(MW.mwGroup('Orderfluss: große Aufträge (dauerhafter Teil des Kursimpulses)'), 'handel');
  const d = MW.decompose(5, { 'Orderfluss: große Aufträge (dauerhafter Teil des Kursimpulses)': { lr: Math.log(1.04) } });
  assert.equal(d.events, 0);
  assert.equal(d.explained, 0);
  // Rot nur, wenn der Wert sich selbst stark bewegt (nicht bei einem allgemeinen Marktschwung)
  assert.equal(MW.stockAmpel(12, MW.decompose(12, {}), CFG, 11), 'rot');
  assert.notEqual(MW.stockAmpel(12, MW.decompose(12, {}), CFG, 2), 'rot');
  // Unruhige oder ruhige Phase aus der Tagesreihe des Leitindex
  const calm = Array.from({ length: 50 }, (_, i) => ({ day: i, ch: i % 2 ? 1 : -1 }));
  const hot = [...calm, ...Array.from({ length: 10 }, (_, i) => ({ day: 50 + i, ch: i % 2 ? 3 : -3 }))];
  assert.equal(MW.volRegime(hot, 3).level, 'unruhig');
  const quiet = [...calm, ...Array.from({ length: 10 }, (_, i) => ({ day: 50 + i, ch: i % 2 ? 0.2 : -0.2 }))];
  assert.equal(MW.volRegime(quiet, 0.1).level, 'ruhig');
  assert.equal(MW.volRegime(calm.slice(0, 10), 1).level, 'normal', 'zu kurze Reihe');
});

test('Konzentration: Konto über 35 % des Kauf- oder Verkaufsvolumens markiert, erst ab Mindestumsatz', () => {
  const sym = { n: 10, tot: 100_000, acc: { p1: { b: 40_000, s: 0, k: 'spieler' }, p2: { b: 5_000, s: 30_000, k: 'rivale' }, p3: { b: 1_000, s: 1_000, k: 'spieler' } } };
  const r = MW.concentration(sym, CFG);
  assert.equal(r[0].id, 'p1');
  assert.ok(Math.abs(r[0].buy - 0.4) < 1e-9);
  assert.equal(r[0].flagged, true);
  assert.equal(r.find((x) => x.id === 'p2').flagged, false, '30 % liegt unter der Grenze');
  assert.equal(r.find((x) => x.id === 'p3').flagged, false);
  assert.equal(MW.concentration({ ...sym, tot: 10_000 }, CFG)[0].flagged, false, 'zu wenig Umsatz');
  assert.equal(MW.concentration({ ...sym, n: 2 }, CFG)[0].flagged, false, 'zu wenige Abschlüsse');
  assert.equal(MW.concentration(sym, { ...CFG, mwConcPct: 45 })[0].flagged, false, 'Grenze einstellbar');
});

/** fertige Analyse für die Empfehlungen (Form wie MarketWhy.#compute) */
function fake({ change = 4, explained = 0.8, level = 'gruen', big = true, drivers, reds = [], conc = [], stocks = [], scenario = null } = {}) {
  return { index: { name: 'WIBO-10', value: 10_400, change, points: change * 100 }, explained, ampel: { level, big, why: '' }, scenario,
    drivers: drivers ?? [{ group: 'nachrichten', label: 'Meldungen', contrib: change * explained, share: explained, top: 'Hafen meldet Rekord' }, { group: 'handel', label: 'Handel/Orderfluss', contrib: change * (1 - explained), share: 1 - explained }],
    reds, conc, stocks, contrib: [], cfg: {} };
}

test('Empfehlungen: keine Aktion, Szenario wirkt wie geplant, Durchsage, Aufsicht, Balancing mit Parameter', () => {
  const calm = MW.recommend(fake({ change: 0.8, big: false }), CFG);
  assert.deepEqual(calm.map((r) => r.kind), ['ok']);
  assert.match(calm[0].title, /Keine Aktion nötig – ruhiger Markt/);
  const scn = MW.recommend(fake({ scenario: 'Ölkrise', drivers: [{ group: 'szenario', label: 'Szenario', contrib: 3.5, share: 0.9 }, { group: 'handel', label: 'Handel/Orderfluss', contrib: 0.5, share: 0.1 }] }), CFG);
  assert.equal(scn[0].kind, 'ok');
  assert.match(scn[0].title, /Szenario „Ölkrise“ wirkt wie geplant/);
  const ds = scn.find((r) => r.kind === 'durchsage');
  assert.ok(ds && ds.note.length <= 110 && /Szenario „Ölkrise“/.test(ds.note), 'Durchsage mit Ursachen als Stichpunkten');
  // gelb: Balancing nennt den Parameter der führenden Gruppe (hier Orderfluss → Kursimpuls je Markttiefe)
  const y = MW.recommend(fake({ level: 'gelb', explained: 0.2, drivers: [{ group: 'handel', label: 'Handel/Orderfluss', contrib: 3.2, share: 0.8 }, { group: 'nachrichten', label: 'Meldungen', contrib: 0.8, share: 0.2 }] }), CFG);
  const bal = y.find((r) => r.kind === 'balancing');
  assert.equal(bal.param.key, 'impactPerDepth');
  assert.equal(bal.param.cat, 'market');
  assert.ok(!y.some((r) => r.kind === 'ok'));
  // rot und Konzentration: Aufsicht zuerst, mit Konto
  const red = MW.recommend(fake({ level: 'rot', reds: [{ symbol: 'NRDW', name: 'Nordwerft', change: 14 }], stocks: [{ symbol: 'NRDW', name: 'Nordwerft', change: 14, ampel: 'rot' }],
    conc: [{ symbol: 'NRDW', stockName: 'Nordwerft', id: 'p1', name: 'Zockerin', buy: 0.6, sell: 0, flagged: true }, { symbol: 'KSLR', stockName: 'Kessler', id: 'p2', name: 'Händler7', buy: 0, sell: 0.5, flagged: true }] }), CFG);
  assert.equal(red[0].kind, 'aufsicht');
  assert.equal(red[0].account, 'p1');
  assert.equal(red[0].reason, 'ohneEreignis');
  assert.equal(red.filter((r) => r.kind === 'aufsicht').length, 2, 'zweites Konto mit Konzentration');
  assert.ok(red.some((r) => r.kind === 'balancing'));
});

function setup() {
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mw-'))), now: () => clock.t });
  g.market.phase = 'continuous';
  g.market.openedAt = clock.t - 3600_000;
  return { g, clock };
}

test('Spiel: Ursachen aus dem Tagesfenster, Rot ohne Ereignis, Konzentration, Spielerfassung ohne Konten', async () => {
  const { g } = setup();
  assert.ok(g.mwhy, 'Marktanalyse im Spiel');
  const p = (await g.register({ name: 'Grossorder', password: 'geheim123' })).player;
  const q = (await g.register({ name: 'Kleinanlegerin', password: 'geheim123' })).player;
  const syms = [...g.stocks.values()].filter((s) => s.kind === 'stock' && s.prevClose > 0);
  const [a, b] = syms;
  // a: Meldung erklärt +5 %; b: +14 % ohne Ereignis → rot
  g.causes.with('Nachricht: Großauftrag für Schienenfahrzeuge', () => g.causes.record(a, 1.05));
  a.last = a.prevClose * 1.05;
  b.last = b.prevClose * 1.14;
  // Umsatz: ein Konto stellt fast das ganze Kaufvolumen in b
  const t = (qty, buyerId, sellerId) => ({ qty, price: b.last, buyerId, sellerId, ts: Date.now(), aggressor: 'buy' });
  for (let i = 0; i < 5; i++) g.mwhy.onTrade(b, t(100, p.id, 'bot:mm:' + b.symbol), p, null);
  g.mwhy.onTrade(b, t(10, q.id, 'bot:x'), q, null);
  const full = g.mwhy.analysis({ force: true });
  const sa = full.stocks.find((x) => x.symbol === a.symbol);
  assert.ok(sa && sa.causes[0].label.includes('Großauftrag'), 'Ursache aus dem Fenster seit dem letzten Schluss');
  assert.ok(sa.explained > 0.95);
  assert.equal(full.ampel.level, 'rot');
  assert.ok(full.reds.some((r) => r.symbol === b.symbol));
  const c = full.conc.find((x) => x.symbol === b.symbol && x.id === p.id);
  assert.ok(c && c.flagged && c.name === 'Grossorder');
  assert.ok(full.recs.some((r) => r.kind === 'aufsicht' && r.symbol === b.symbol && r.account === p.id));
  assert.ok(full.who.all.spieler > 0 && full.who.all.mm > 0);
  // Admin sieht Namen, Spieler nicht
  const adm = g.mwhy.view('admin');
  assert.ok(JSON.stringify(adm).includes('Grossorder'));
  const pv = g.mwhy.view('spieler');
  const js = JSON.stringify(pv);
  for (const bad of ['Grossorder', 'Kleinanlegerin', p.id, q.id]) assert.ok(!js.includes(bad), `Spielerfassung ohne ${bad}`);
  assert.equal(pv.conc, undefined);
  assert.ok(!/"(fair|fairValue|volX|intrinsic|mktZ)"/.test(js), 'Spielerfassung ohne inneren Wert oder Marktvola');
  assert.ok(pv.regime && ['ruhig', 'normal', 'unruhig'].includes(pv.regime.level));
  for (const x of pv.stocks) assert.ok(Number.isFinite(x.markt ?? 0) && Number.isFinite(x.idio ?? 0));
  assert.equal(pv.recs, undefined);
  assert.equal(pv.cases, undefined);
  assert.ok(pv.text?.text?.length > 40, 'Offline-Text für Spieler');
  assert.ok(!/Grossorder/.test(adm.text.text), 'auch der Admin-Text nennt keine Konten');
  // Prüffall: intern, doppelt verhindert, erledigen
  const cs = g.mwhy.addCase({ symbol: b.symbol, account: p.id, reason: 'konzentration' }, 'Admin');
  assert.equal(cs.status, 'offen');
  assert.throws(() => g.mwhy.addCase({ symbol: b.symbol, account: p.id }, 'Admin'), /schon/);
  assert.equal(g.mwhy.closeCase(cs.id, 'Admin').status, 'erledigt');
  assert.equal(p.fines ?? 0, 0, 'kein Bußgeld');
  // Kurzfassung für den Leitstand
  const br = g.mwhy.brief();
  assert.equal(br.ampel, 'rot');
  assert.ok(br.line.includes(b.name));
});

test('Offline-Texte: marktAnalyse und marktWarum aus echten Analysedaten, ohne Empfehlung und ohne Platzhalter', () => {
  const a = fake({ change: -4.2, explained: 0.35, level: 'gelb' });
  Object.assign(a, { day: 12, phase: 'continuous', contrib: [{ symbol: 'NRDW', name: 'Nordwerft', change: -9, contrib: -2.1, share: 0.5 }, { symbol: 'KSLR', name: 'Kessler', change: -4, contrib: -0.9, share: 0.2 }],
    stocks: [], reds: [], conc: [{ symbol: 'KSLR', stockName: 'Kessler', id: 'p1', name: 'Geheimname', buy: 0.5, sell: 0, flagged: true }], cfg: { explainedPct: 50 } });
  for (const [aud, id] of [['admin', 'marktAnalyse'], ['spieler', 'marktWarum']]) {
    const d = MW.textData(a, aud);
    assert.equal(d.grundGruppe, 'nachrichten');
    assert.equal(d.grundMeldung, 'Hafen meldet Rekord');
    if (aud === 'spieler') assert.equal(d.konz, undefined, 'Spieler: keine Konzentration');
    for (let i = 0; i < 12; i++) {
      const r = offRender(null, id, d, { memo: false, seed: `t${i}` });
      assert.ok(r?.text, `${id} liefert Text`);
      assert.equal(textIssue(r.text, { min: 60 }), null, r.text);
      assert.ok(r.text.includes('Nordwerft'), r.text);
      assert.ok(!r.text.includes('Geheimname'), 'kein Kontoname');
      assert.ok(!/\bkauf(en|t)\b|\bempfehl/i.test(r.text), r.text);
    }
  }
});

test('Offline-Texte: Meldung mit „Kursziel“ oder „kauft“ im Titel ist ein Zitat, kein Ausfall', () => {
  const a = fake({ change: -4.2, explained: 0.35, level: 'gelb' });
  Object.assign(a, { day: 12, phase: 'continuous', contrib: [{ symbol: 'NRDW', name: 'Nordwerft', change: -9, contrib: -2.1, share: 0.5 }], stocks: [], reds: [], conc: [], cfg: { explainedPct: 50 } });
  a.drivers[0].top = 'Moorland Analytics hebt Kursziel für Nordwerft – Großaktionär kauft zu';
  for (const [aud, id] of [['admin', 'marktAnalyse'], ['spieler', 'marktWarum']]) {
    const d = MW.textData(a, aud);
    assert.match(d.grundMeldung, /Kursziel/);
    let n = 0;
    for (let i = 0; i < 30; i++) { const r = offRender(null, id, d, { memo: false, seed: `z${i}` }); assert.ok(r?.text, `${id}: kein Ausfall`); if (r.text.includes('Kursziel')) n++; }
    assert.ok(n > 0, `${id}: die Meldung wird zitiert`);
  }
});

test('Sprachmodell-Texte: Einstieg je Lage vorgegeben, übliche erste Wörter verboten – Stub-Modell unter 30 % gleiche Eröffnung', async () => {
  const { eroeffnung } = await import('./offtext/messung.js');
  const { REGISTRY } = await import('./offtext/index.js');
  // Stub-Modell: hält sich an die Vorgabe – je Vorgabe ein eigenes Anfangswort, danach das erste passende Datum (Name des
  // stärksten Werts, Anlass); ohne Vorgabe begann es wie das echte Modell fast immer mit „Die Ampel steht …“ / „Der WIBO-10 …“
  const WORT = new Map([...MW.MW_EINSTIEGE.spieler, ...MW.MW_EINSTIEGE.admin].map((h, i) => [h, `Vorgabe${String.fromCharCode(65 + i)}`]));
  const stub = (d, h) => (h ? `${WORT.get(h)} ${d.werte?.[0]?.name ?? d.grund ?? 'Markt'} bewegt den Markt.` : `Die Ampel steht auf ${d.ampel}.`);
  for (const [aud, id] of [['spieler', 'marktWarum'], ['admin', 'marktAnalyse']]) {
    const def = REGISTRY.get(id).def;
    const opens = []; let rep = 0; const hints = new Map(); const alt = []; let repAlt = 0;
    for (let i = 0; i < 500; i++) {
      const d = { ...def.beispiel(i), tag: Math.floor(i / 6), phase: ['pre', 'continuous', 'close'][i % 3] };
      const h = MW.mwEinstieg(d, aud);
      assert.equal(MW.mwEinstieg(d, aud), h, 'gleiche Lage, gleiche Vorgabe');
      hints.set(h, (hints.get(h) ?? 0) + 1);
      const o = eroeffnung(stub(d, h));
      if (opens.slice(-20).includes(o)) rep++;
      opens.push(o);
      const o0 = eroeffnung(stub(d, null));
      if (alt.slice(-20).includes(o0)) repAlt++;
      alt.push(o0);
    }
    assert.equal(hints.size, MW.MW_EINSTIEGE[aud].length, 'alle Vorgaben kommen vor');
    assert.ok(Math.max(...hints.values()) / 500 < 0.3, `keine Vorgabe über 30 %: ${JSON.stringify([...hints.values()])}`);
    // Fenster 20 wie die Textstatistik (eroeffnungWdh): vorher fast immer gleich, mit Vorgabe deutlich unter 30 %
    assert.ok(repAlt / 500 > 0.9, `${id} ohne Vorgabe: ${repAlt / 500}`);
    assert.ok(rep / 500 < 0.3, `${id} mit Vorgabe: ${rep / 500}`);
  }
  // Prompt (über den Probelauf der Werkstatt): Vorgabe, Verbot, keine Ampel-Pflicht am Anfang
  const { g } = setup();
  for (const k of ['marktAnalyse', 'marktWarum']) {
    const s = g.llm.samplers.get(k)?.();
    assert.ok(s?.system, k);
    assert.match(s.system, /Einstieg: Beginne den ersten Satz mit /);
    assert.match(s.system, /Beginne nicht mit „Der WIBO-10“/);
    assert.ok(!/Beginne mit der Ampel/.test(s.system));
  }
});
