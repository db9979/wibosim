// Produkte & Forschung der Computerfirmen (npcproducts.js), Übernahmen aus der Lage (corporate.js, merger.js über
// npchooks.js) und Firmenmeldungen aus echten Nachrichten (npcrss.js). Kein Netz: echte Meldungen sind feste Beispiele.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcp-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const P = await import('./npcproducts.js');
const R = await import('./npcrss.js');
const Hk = await import('./npchooks.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-npcp-'))), now: () => clock.t });
  return { g, clock };
}
const npcStocks = (g) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.firm && !s.delisted);

// ---------------------------------------------------------------- Erkennung echter Schlagzeilen (feste Beispiele)
const SAMPLES = [
  ['Siemens senkt Prognose für das laufende Jahr', 'warning', -1],
  ['Chemiekonzern kassiert Jahresprognose', 'warning', -1],
  ['Gewinnwarnung: Modehändler rechnet mit Verlust', 'warning', -1],
  ['Autokonzern ruft 100.000 Fahrzeuge zurück', 'recall', -1],
  ['Rückruf: Hersteller nimmt Babynahrung aus dem Handel', 'recall', -1],
  ['VW-Chef tritt zurück', 'ceo', 0],
  ['Porsche: Konzernchef muss gehen', 'ceo', 0],
  ['Neue Vorstandschefin für den Versicherer', 'ceo', 0],
  ['Pharmakonzern übernimmt Biotechfirma für 40 Milliarden Dollar', 'acquisition', 0],
  ['Chipkonzern kauft Rivalen für 9 Milliarden Euro', 'acquisition', 0],
  ['Bayer streicht 5000 Stellen', 'strategy', -1],
  ['Konzernumbau: Industriekonzern spaltet sich auf', 'strategy', -1],
  ['Rheinmetall erhält Milliardenauftrag', 'contract', 1],
  ['Telekom verliert Großkunden an die Konkurrenz', 'contract', -1],
  ['Medikament von Novartis in der EU zugelassen', 'approval', 1],
  ['Behörde verweigert Zulassung für Alzheimer-Mittel des Konzerns', 'approval', -1],
  ['Apple stellt neues iPhone vor', 'product', 1],
  ['Mercedes bringt neues Elektroauto auf den Markt', 'product', 1],
];
const NOT_FIRM = [
  'Fed-Chef Powell tritt zurück', 'EZB senkt Prognose für das Wachstum', 'Regierung stellt Haushalt vor', 'Dax steigt deutlich',
  'Ölpreis steigt wegen Förderkürzung', 'Bundestag genehmigt Sondervermögen', 'Notenbankchefin tritt zurück', 'Forscher stellen neue Studie vor',
  'Inflation sinkt im November', 'Parteichef kündigt Rücktritt an',
];

test('Firmenmeldungen: Regeln erkennen Art und Richtung fester Schlagzeilen', () => {
  for (const [t, kind, sign] of SAMPLES) {
    const c = R.classifyHeadline(t);
    assert.ok(c, `nicht erkannt: ${t}`);
    assert.equal(c.kind, kind, `${t}: Art`);
    assert.equal(c.sign, sign, `${t}: Richtung`);
  }
  for (const t of NOT_FIRM) assert.equal(R.classifyHeadline(t), null, `fälschlich erkannt: ${t}`);
  assert.ok(R.mentionsFirmChef('Lufthansa-Chef geht'));
  assert.ok(!R.mentionsFirmChef('EZB-Chefin Lagarde'));
});

test('Hooks: neutrale Rückfälle ohne Strategiemodul, Schwächezahl und begrenzter Ausblick', () => {
  const { g } = setup();
  const s = npcStocks(g)[0];
  assert.equal(Hk.hasStrategyModule(), fs.existsSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'npcstrat.js')));
  if (!Hk.hasStrategyModule()) {
    assert.equal(Hk.stratOf(s), null);
    assert.equal(Hk.phaseOf(s), null);
    assert.equal(Hk.isAcquirer(s), false);
    assert.equal(Hk.requestStrategyChange(g, s, 'sparen', 'Test'), false);
    assert.equal(Hk.triggerCeoChange(g, s, 'Test'), false);
    // Rückfall-Ausblick: begrenzt auf ±SHOCK_MAX
    const g0 = s.fund.g;
    const d = Hk.addOutlookShock(g, s, { dg: 0.2, quarters: 4, reason: 'Test' });
    assert.ok(Math.abs(d - Hk.SHOCK_MAX) < 1e-9, `Schock ${d}`);
    assert.ok(Math.abs(s.fund.g - g0 - Hk.SHOCK_MAX) < 1e-9);
  }
  // Schwäche: drei verfehlte Quartale, schlechtes Rating → deutlich höher
  // fester Ausgangspunkt (der Startzustand hängt vom Zufall ab): gute Quartale, Note wie zum Start
  for (const q of s.fund.quarters.slice(-3)) q.surprise = 0.02;
  s.fund.cr.n = s.fund.cr.ref ?? 8;
  const w0 = Hk.weakness(s);
  for (const q of s.fund.quarters.slice(-3)) q.surprise = -0.05;
  s.fund.cr.n = Math.min(20, (s.fund.cr.ref ?? 8) + 4);
  assert.ok(Hk.weakness(s) > w0 + 0.2, `${w0} → ${Hk.weakness(s)}`);
  assert.match(Hk.targetWhy(s), /drei schwachen Quartalen/);
  // Spielerfirmen nie
  assert.equal(Hk.isTarget({ ...s, firm: 'x' }), 0);
});

test('Produkte: angekündigter Termin ist eingepreist, Ergebnis bewegt nur um die Überraschung, Erwartungswert null', () => {
  const { g } = setup();
  const s = npcStocks(g).find((x) => x.sector === 'auto');
  const fv0 = g.econ.fv(s);
  const x = g.npcProd.spawn(s, { kind: 'launch', key: 'test-1' });
  assert.equal(x.kind, 'launch');
  assert.ok(x.p > 0 && x.p < 1 && x.up > 0 && x.down > 0);
  // log. Erwartungswert null
  assert.ok(Math.abs(x.p * Math.log(1 + x.up) + (1 - x.p) * Math.log(1 - x.down)) < 1e-3);
  const fvA = g.econ.fv(s);
  assert.ok(Math.abs(fvA / fv0 - (x.p * (1 + x.up) + (1 - x.p) * (1 - x.down))) < 1e-6, 'Erwartung eingepreist');
  // Kalender, Wertpapierseite, Porträt, Chronik
  const at = (k) => k;
  assert.ok(g.npcProd.calendarItems(at).some((c) => c.symbol === s.symbol && /Markteinführung/.test(c.title)));
  assert.equal(g.npcProd.view(s.symbol).pending[0].name, x.name);
  assert.ok(g.chronicle.list(s.symbol).some((e) => e.kind === 'product'));
  assert.ok(g.news.some((n) => n.id === `npcp-${x.id}` && n.title.includes(x.name) && n.title.includes(s.name)));
  // Erfolg: Sprung = (1+up) / Erwartung
  g.npcProd.resolve(x, true);
  const fvB = g.econ.fv(s);
  const expJump = (1 + x.up) / (x.p * (1 + x.up) + (1 - x.p) * (1 - x.down));
  assert.ok(fvB / fvA > 1 && fvB / fvA < expJump * 1.05, `Sprung ${fvB / fvA} (Überraschung ${expJump})`);
  assert.equal(g.npcProd.pending.length, 0);
  assert.ok(g.npcProd.view(s.symbol).recent[0].ok);
});

test('Produkte: Häufigkeit, deterministischer Zufall ohne Math.random, Spielerfirmen ausgenommen, Strategie/Phase', () => {
  const { g } = setup();
  settings.game.npcProducts = true;
  try {
    const rnd = Math.random;
    let calls = 0;
    Math.random = () => { calls++; return rnd(); };
    const before = g.npcProd.state.stats.announced + g.npcProd.state.stats.surprise;
    const days = Math.round(settings.game.daysPerYear * 2);
    const firm = npcStocks(g)[1];
    firm.firm = 'spieler-x';
    let firmHits = 0;
    for (let d = 0; d < days; d++) {
      g.day++;
      const c0 = calls;
      // Nur die Ziehung (ohne Neubewertung/Nachrichten, die anderswo Zufall nutzen können) darf Math.random nicht anfassen
      for (const s of g.stocks.values()) if (g.npcProd.eligible(s)) P.hrand(g.npcProd.state.seed, g.day, s.symbol, 'go');
      assert.equal(calls, c0);
      g.npcProd.newDay();
      if (g.npcProd.state.history.some((h) => h.symbol === firm.symbol) || g.npcProd.pending.some((x) => x.symbol === firm.symbol)) firmHits++;
    }
    Math.random = rnd;
    const n = g.npcProd.state.stats.announced + g.npcProd.state.stats.surprise - before;
    const firms = npcStocks(g).length - 1;
    const perFirmYear = n / firms / 2;
    // Rate 1,5 je Firma und Jahr, gebremst durch Sperrfrist und laufende Termine
    assert.ok(perFirmYear > 0.6 && perFirmYear < 2.2, `je Firma und Jahr ${perFirmYear.toFixed(2)}`);
    assert.equal(firmHits, 0, 'Spielerfirma bekommt keine Produktereignisse');
  } finally { settings.game.npcProducts = false; }
  // Strategie/Phase: Faktoren
  assert.equal(P.STRAT_RATE.wachstum > 1 && P.STRAT_RATE.sparen < 1, true);
  assert.equal(P.PHASE_RATE.jung > P.PHASE_RATE.reif, true);
  assert.equal(P.rateFactor(npcStocks(g)[0]), Hk.hasStrategyModule() ? P.rateFactor(npcStocks(g)[0]) : 1);
});

test('Produkte: Namen und Texte frei erfunden und branchengerecht', () => {
  const { g } = setup();
  for (const s of npcStocks(g)) {
    const name = P.productName(g, s, `k|${s.symbol}`);
    assert.ok(name.length >= 3 && name.length <= 40, name);
    assert.equal(P.productName(g, s, `k|${s.symbol}`), name, 'deterministisch');
  }
  for (const [sec, sp] of Object.entries(P.SECTOR_PRODUCTS)) {
    for (const k of ['start', 'art', 'ok', 'fail', 'rnd', 'win', 'loss', 'recall']) assert.ok(typeof sp[k] === 'string' && sp[k].length > 3, `${sec}.${k}`);
    assert.ok(sp.recall.includes('{p}'), `${sec}.recall`);
    assert.ok(!sp.dec || sp.dec.length === 3);
  }
  assert.ok(P.zeroDown(0.7, 0.04) > 0.04 && P.zeroDown(0.7, 0.04) < 0.15);
});

test('Übernahmen aus der Lage: schwache Ziele und starke Käufer bevorzugt, Begründung und Haltung im Text', () => {
  const { g } = setup();
  const stocks = npcStocks(g);
  const draw = () => {
    const rnd = Math.random;
    let seed = 7;
    Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const hits = {};
    try {
      for (let i = 0; i < 400; i++) {
        const o = g.corp.takeover();
        if (!o) break;
        hits[o.target] = (hits[o.target] ?? 0) + 1;
        g.corp.offers = [];
      }
    } finally { Math.random = rnd; }
    return hits;
  };
  const weakT = stocks.find((s) => s.sector === 'consumer' && g.corp.bidders(s).length > 0) ?? stocks.find((s) => g.corp.bidders(s).length > 0);
  // Ausgangslage fest: solides Ziel (getroffene Quartale, Rating auf Referenz, Kurs am inneren Wert)
  for (const q of weakT.fund.quarters.slice(-3)) q.surprise = 0.02;
  weakT.fund.cr.n = weakT.fund.cr.ref ?? weakT.fund.cr.n;
  if (weakT.fv > 0) weakT.last = weakT.fv;
  const before = draw()[weakT.symbol] ?? 0;
  // das Ziel deutlich schwächen: drei verfehlte Quartale, Herabstufung
  for (const q of weakT.fund.quarters.slice(-3)) q.surprise = -0.06;
  weakT.fund.cr.n = Math.min(20, (weakT.fund.cr.ref ?? 8) + 4);
  const after = draw()[weakT.symbol] ?? 0;
  assert.ok(after > before * 1.8 && after >= 8, `schwaches Ziel ${weakT.symbol}: ${before} → ${after} von 400`);
  // Text: Begründung und Haltung
  const n = g.news.find((x) => x.title.startsWith('Übernahmeangebot:') && x.symbol === weakT.symbol);
  assert.ok(n, 'Meldung zum schwachen Ziel');
  assert.match(n.title, /schwachen Quartalen/);
  assert.match(n.title, /(begrüßt das Angebot|feindliches Angebot)/);
  // Käufergewicht: starke Bilanz schlägt hohe Schulden
  const t = weakT, bs = g.corp.bidders(t);
  if (bs.length >= 2) {
    const [a, b] = bs;
    const wa = g.corp.bidderWeight(a, t);
    const nd = a.fund.bs.nd;
    if (!a.fund.bs.bank) { a.fund.bs.nd = Math.abs(nd) * 10 + 1e10; assert.ok(g.corp.bidderWeight(a, t) < wa, 'Schulden senken das Käufergewicht'); a.fund.bs.nd = nd; }
    void b;
  }
});

test('Firmenmeldungen aus echten Nachrichten: genau eine fiktive Firma, kein echter Name im Spieltext, Sperren und Tageshöchstzahl', () => {
  const { g } = setup();
  settings.game.npcRssEvents = true;
  try {
    g.day = Math.max(g.day, 5);
    const news0 = g.news.length;
    const mk = (title, extra = {}) => ({ id: `rss-${title}`, title, source: 'Testfeed', real: true, weight: 1, sentiment: 0.3, sectors: [], ts: Date.now(), ...extra });
    // Produktstart eines echten Autobauers → fiktive Autofirma kündigt Markteinführung an
    g.addNews(mk('Mercedes bringt neues Elektroauto auf den Markt', { sectors: ['auto'] }), false);
    const e1 = g.npcRss.state.log[0];
    assert.equal(e1.kind, 'product');
    assert.ok(e1.placed, `nicht platziert: ${e1.why}`);
    const s1 = g.stocks.get(e1.symbol);
    assert.equal(s1.sector, 'auto');
    assert.ok(!s1.firm);
    const placedNews = g.news.slice(0, g.news.length - news0 + 1).filter((n) => !n.real);
    assert.ok(placedNews.length >= 1);
    for (const n of placedNews) assert.ok(!/mercedes/i.test(n.title), `echter Name im Spieltext: ${n.title}`);
    assert.equal(g.npcProd.pending.filter((x) => x.source === 'rss').length, 1, 'genau eine Firma');
    // dieselbe Geschichte noch einmal (Folgemeldung) → nicht platziert
    g.addNews(mk('Mercedes bringt neues Elektroauto auf den Markt – Analysten zufrieden', { id: 'rss-2', sectors: ['auto'], analysis: { followUp: true } }), false);
    // Rückruf: deterministisch, nicht dieselbe Firma (Sperrfrist)
    g.addNews(mk('Autokonzern ruft 100.000 Fahrzeuge zurück', { id: 'rss-3', sectors: ['auto'] }), false);
    const e3 = g.npcRss.state.log[0];
    assert.equal(e3.kind, 'recall');
    if (e3.placed) assert.notEqual(e3.symbol, e1.symbol, 'Sperrfrist je Firma');
    // Tageshöchstzahl (2)
    g.addNews(mk('Chemiekonzern kassiert Jahresprognose', { id: 'rss-4', sectors: ['materials'] }), false);
    const placedToday = g.npcRss.state.log.filter((e) => e.placed && e.day === g.day).length;
    assert.ok(placedToday <= settings.game.npcRssPerDay, `${placedToday} Platzierungen`);
    // Chefwechsel ohne Strategiemodul: nicht platziert, Grund im Admin-Log
    g.day++;
    g.addNews(mk('Porsche: Konzernchef muss gehen', { id: 'rss-5', sectors: ['auto'] }), false);
    const e5 = g.npcRss.state.log[0];
    assert.equal(e5.kind, 'ceo');
    if (!Hk.hasStrategyModule()) { assert.equal(e5.placed, null); assert.match(e5.why, /Strategiemodul/); }
    // Admin sieht Schlagzeile → Ereignis
    const av = g.npcRss.adminView();
    assert.ok(av.log.some((e) => e.headline.startsWith('Mercedes') && e.placed));
    // erste Abrufe eines Feeds (nur Anzeige) und simulierte Meldungen lösen nichts aus
    const n0 = g.npcRss.state.log.length;
    g.addNews(mk('Apple stellt neues iPhone vor', { id: 'rss-6', sectors: ['tech'], quiet: true }), false);
    g.addNews({ ...mk('Apple stellt neues iPhone vor', { id: 'rss-7', sectors: ['tech'] }), real: false }, false);
    assert.equal(g.npcRss.state.log.length, n0);
    // Spielstand: übersteht Speichern und Laden
    const snap = JSON.parse(JSON.stringify(g.npcRss.snapshot()));
    assert.equal(snap.log.length, g.npcRss.state.log.length);
  } finally { settings.game.npcRssEvents = false; }
});

test('Firmenmeldungen: Wirkungsbudget dämpft eine Flut aus einer Branche', () => {
  const { g } = setup();
  settings.game.npcRssEvents = true;
  const old = { perDay: settings.game.npcRssPerDay, cf: settings.game.npcRssCoolFirmH, ck: settings.game.npcRssCoolKindH };
  Object.assign(settings.game, { npcRssPerDay: 20, npcRssCoolFirmH: 0, npcRssCoolKindH: 0 });
  try {
    g.day = Math.max(g.day, 5);
    const heads = ['Panzerbauer erhält Milliardenauftrag aus Polen', 'Werftkonzern gewinnt Großauftrag für Fregatten', 'Radarhersteller bekommt Rahmenvertrag der Luftwaffe',
      'Munitionsfabrik ergattert Liefervertrag mit Norwegen', 'Drohnenkonzern erhält Zuschlag für Aufklärungssysteme', 'Satellitenfirma gewinnt Großauftrag der Raumfahrtagentur',
      'Rüstungskonzern bekommt Milliardenauftrag für Flugabwehr', 'Helikopterbauer erhält Auftrag über 40 Maschinen'];
    heads.forEach((title, i) => g.addNews({ id: `flut-${i}`, title, source: 'Testfeed', real: true, weight: 1, sentiment: 0.4, sectors: ['defense'], ts: Date.now() }, false));
    const placed = g.npcRss.state.log.filter((e) => e.placed).length;
    const budget = g.npcRss.state.log.filter((e) => /Wirkungsbudget/.test(e.why ?? '')).length;
    assert.ok(placed >= 1 && placed < 8, `platziert ${placed}`);
    assert.ok(budget >= 1, 'Budget hat gebremst');
  } finally { settings.game.npcRssEvents = false; Object.assign(settings.game, { npcRssPerDay: old.perDay, npcRssCoolFirmH: old.cf, npcRssCoolKindH: old.ck }); }
});
