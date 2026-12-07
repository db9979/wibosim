// Eröffnungslücke (docs/BALANCING.md, Nachtrag 0.114.1): ein ganzes Wochenende im Echtzeit-Kalender – Freitagsschluss,
// Abend, Nacht, Samstag, Sonntag, Vorbörse, Montagseröffnung – mit einer Flut negativer echter Meldungen über g.addNews
// (Wirkungsbudget newsbudget.js, Folgemeldungen), Lieferketten-Folgen und Öl-/Gas-Angebotsschocks. Geprüft: Nachrichtenanteil
// je Wert höchstens openGapNewsCap, WIBO-10-Lücke deutlich unter den −10 % des Live-Vorfalls, Stimmung nicht am Anschlag,
// Zerlegung und Hinweis an die Spielleitung (opengap.js).
import '../test/tmpclean.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gap-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const { INDEX_SYMBOLS } = await import('./world.js');
const { openGapReport, onOpenGap, gapGroup } = await import('./opengap.js');
settings.news.enabled = false;
const TZ = settings.game.timezone;

/** Werte wie im Betrieb (in Tests sind Dämpfung und Deckel sonst aus) */
const LIVE = { closedNewsImpact: 0.5, closedNewsCap: 0.03, openGapNewsCap: 0.06, weekendFxVol: 0, newsBudget: true, tickClosedMs: 60_000, openGapWarnPct: 5 };
/**
 * Schwelle für die WIBO-10-Lücke im Szenario: Der Nachrichtendeckel erlaubt je Wert höchstens 6 % (log.), im Index also
 * höchstens e^0,06 − 1 ≈ 6,2 %, wenn jeder Standardwert am Deckel steht. Dazu kommt, was an einem normalen Montag ohnehin
 * passiert (Quartalszahlen, Ausblick, Zinserwartung, Auktion, Orderfluss; im Zeitraffer |Lücke| p99 rund 3 %, aber nicht in
 * dieselbe Richtung wie alle Meldungen) – 7,5 % lässt dafür gut einen Prozentpunkt Luft und liegt klar unter den −10 % live.
 */
const GAP_MAX = 7.5;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Flut negativer Meldungen: Öl, Gas, Lieferketten, Zölle, Krise, Zinsen – jede Geschichte aus mehreren Quellen
const STORIES = [
  { title: 'Angriff auf Tanker im Golf: Ölpreis schießt nach oben', topics: { oil: 0.95, risk: 0.7 }, sectors: ['logistics', 'consumer'], sentiment: -0.8 },
  { title: 'Gaslieferungen nach Europa gestoppt – Versorger warnen vor Engpässen', topics: { gas: 0.95, risk: 0.5 }, sectors: ['industry', 'materials'], sentiment: -0.85 },
  { title: 'Containerstau in Asien: Lieferketten der Autoindustrie reißen', topics: { supply: 0.9 }, sectors: ['auto', 'industry'], sentiment: -0.8 },
  { title: 'USA verhängen Strafzölle von 40 Prozent auf Industriegüter', topics: { tariffs: 0.9, growth: -0.4 }, sectors: ['industry', 'auto'], sentiment: -0.85 },
  { title: 'Erdbeben legt Halbleiterwerke in Taiwan still – Chipmangel droht', topics: { supply: 0.85 }, sectors: ['tech', 'auto'], sentiment: -0.9 },
  { title: 'Großbank in Schieflage: Kunden ziehen Milliarden ab', topics: { risk: 0.9 }, sectors: ['banks'], sentiment: -0.95 },
  { title: 'Inflation springt auf 6 Prozent – Notenbank kündigt Zinserhöhung an', topics: { inflation: 0.8, rates: 0.8 }, sectors: ['realestate', 'consumer'], sentiment: -0.7 },
  { title: 'Exporte Chinas brechen um 15 Prozent ein', topics: { growth: -0.8 }, sectors: ['industry', 'materials'], sentiment: -0.8 },
  { title: 'Eskalation im Nahen Osten: Ölfelder unter Beschuss', topics: { oil: 1, risk: 0.9 }, sectors: ['logistics', 'auto'], sentiment: -0.9 },
  { title: 'Pipeline-Explosion: Gaspreis verdoppelt sich binnen Stunden', topics: { gas: 1, supply: 0.5 }, sectors: ['materials', 'industry'], sentiment: -0.9 },
];
const SOURCES = ['Agentur A', 'Agentur B', 'Zeitung C', 'Sender D', 'Portal E'];
let nNews = 0;
function flood(g, R) {
  const st = STORIES[Math.floor(R() * STORIES.length)];
  const src = SOURCES[Math.floor(R() * SOURCES.length)];
  const k = nNews++;
  g.addNews({
    id: `flut-${k}`, title: R() < 0.5 ? st.title : `${st.title} (${k})`, source: src, real: true, weight: 0.8 + 0.2 * R(),
    sentiment: st.sentiment, sectors: st.sectors, ts: Date.now(),
    analysis: { by: 'regeln', strength: 0.85 + 0.15 * R(), topics: st.topics, sectorImpact: Object.fromEntries(st.sectors.map((x) => [x, -0.9])) },
  });
}

test('Wochenende mit Nachrichtenflut: Montagseröffnung im Deckel, WIBO-10-Lücke deutlich unter 10 %, Stimmung nicht am Anschlag', async () => {
  const realNow = Date.now, realRnd = Math.random, saved = { ...settings.game };
  try {
    Math.random = mulberry32(7);
    const R = mulberry32(11);
    const clock = { t: zonedTs(2027, 1, 8, 17, 20, TZ) };   // Freitag, kurz vor der Schlussauktion
    Date.now = () => clock.t;
    Object.assign(settings.game, LIVE);
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gap-g-'))), now: () => clock.t });
    const admin = (await g.register({ name: 'Leitung', password: 'geheim123' })).player;
    admin.isAdmin = true;
    const notes = [];
    const notify = g.notify.bind(g);
    g.notify = (id, n) => { notes.push({ id, ...n }); return notify(id, n); };
    const step = () => {
      const ph = g.market.phase;
      clock.t += ph === 'continuous' || ph === 'closing' || ph === 'opening' ? 1000 : ph === 'preopen' ? 10_000 : 300_000;
      g.tick();
      g.ex.pendingTrades.length = 0;
      g.drainChanged();
    };
    // Freitag bis zum Schluss
    while (g.market.phase !== 'continuous') step();
    while (g.market.phase !== 'closed') step();
    const closeAt = g.market.lastCloseAt;
    assert.ok(closeAt > 0, 'Freitagsschluss gesetzt');
    const idxClose = g.index().value;
    const mood0 = { sentiment: g.macro.sentiment, sectors: { ...g.macro.sectorMood } };
    // Lieferketten: ein Zahlenschock bei den Chipherstellern läuft Montag früh bei Autobauern und Industrie auf
    g.econ.cascade('tech', -0.12, 'Gewinnwarnung Chipbranche');
    g.econ.cascade('energy', -0.1, 'Gasmangel');
    const oil0 = g.stocks.get('OEL').asset?.supply ?? 0;
    // Abend, Nacht, Samstag, Sonntag: alle 20 Minuten eine Meldung; Vorbörse Montag: jede Minute
    let next = clock.t, maxNeg = 0;
    while (g.market.phase !== 'continuous') {
      step();
      const pre = g.market.phase === 'preopen' || g.market.phase === 'opening';
      if (clock.t >= next) { flood(g, R); next = clock.t + (pre ? 60_000 : 20 * 60_000); }
      maxNeg = Math.min(maxNeg, g.macro.sentiment);
    }
    const rep = g.market.lastGap;
    assert.ok(rep && rep.day === g.day, 'Bericht der Montagseröffnung liegt vor');
    assert.ok(nNews > 180, `Flut: ${nNews} Meldungen`);

    // 1. Nachrichtenanteil je Wert höchstens openGapNewsCap (log.), auch über Lieferketten und Vorbörse
    let atClosedCap = 0, maxAbs = 0;
    for (const s of g.stocks.values()) {
      if (s.allDay || s.delisted || s.closedNews?.key !== closeAt) continue;
      assert.ok(Math.abs(s.closedNews.sum) <= LIVE.openGapNewsCap + 1e-9, `${s.symbol}: Nachrichtenanteil ${s.closedNews.sum}`);
      assert.ok(Math.abs(s.closedNews.closed) <= LIVE.closedNewsCap + 1e-9, `${s.symbol}: Anteil der handelsfreien Zeit ${s.closedNews.closed}`);
      if (Math.abs(s.closedNews.closed) >= LIVE.closedNewsCap - 1e-4) atClosedCap++;
      maxAbs = Math.max(maxAbs, Math.abs(s.closedNews.sum));
    }
    assert.ok(atClosedCap > 20, `die Flut schöpft den Deckel der handelsfreien Zeit bei vielen Werten aus (${atClosedCap})`);
    assert.ok(maxAbs > LIVE.closedNewsCap + 0.005, `Vorbörse und Lieferketten kommen hinzu (${maxAbs})`);
    assert.ok(Math.abs(rep.cap.pct) <= Math.expm1(LIVE.openGapNewsCap) * 100 + 0.01, `Nachrichtenanteil im Index ${rep.cap.pct} %`);
    // Öl-Angebotsschocks zählen zum Deckel: das Angebot verschiebt sich nicht beliebig
    assert.ok(Math.abs((g.stocks.get('OEL').asset?.supply ?? 0) - oil0) < 0.1, 'Ölangebot nur begrenzt verschoben');

    // 2. WIBO-10-Lücke gegen den Freitagsschluss
    const gap = rep.gap;
    console.log(`# Szenario: ${nNews} Meldungen, WIBO-10 ${idxClose.toFixed(1)} → Lücke ${gap} %, Zerlegung ${JSON.stringify(rep.parts)}, Deckel ${JSON.stringify(rep.cap)}, Stimmung min ${maxNeg.toFixed(2)}`);
    assert.ok(gap < 0, 'negative Meldungen drücken den Index');
    assert.ok(gap > -GAP_MAX, `WIBO-10-Eröffnungslücke ${gap} % (Schwelle −${GAP_MAX} %)`);
    // Zerlegung: Gruppen summieren sich zur Lücke, Nachrichten dominieren, stärkste Meldungen genannt
    const sum = Object.values(rep.parts).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - gap) < 0.05, `Zerlegung vollständig (${sum} vs. ${gap})`);
    assert.ok(rep.parts.nachrichten < 0 && rep.parts.nachrichten + rep.parts.lieferketten < -1, 'Nachrichten und Lieferketten tragen die Lücke');
    assert.ok(rep.parts.lieferketten < 0, 'Lieferketten-Folge der Chipbranche erkannt');
    // jede Nachrichten- und Lieferkettenwirkung lief durch den Deckel: Merkzettel und Deckel-Zähler stimmen überein
    assert.ok(Math.abs(rep.parts.nachrichten + rep.parts.lieferketten - rep.cap.pct) < 0.25, `Nachrichten am Deckel vorbei? ${JSON.stringify(rep.parts)} / ${rep.cap.pct}`);
    // was nicht aus Nachrichten kommt, bleibt im Rahmen eines gewöhnlichen Montags (kein neuer Kanal am Deckel vorbei)
    assert.ok(Math.abs(gap - rep.cap.pct) < 2.5, `Lücke ohne Nachrichtenanteil ${gap - rep.cap.pct} %`);
    assert.ok(rep.top.length === 5 && rep.top.every((x) => x.pct < 0 && x.title.length > 5), 'Top-5 Meldungen der Schließzeit');

    // 3. Stimmung nicht am Anschlag
    assert.ok(maxNeg > -0.95, `Börsenstimmung ${maxNeg}`);
    for (const [k, v] of Object.entries(g.macro.sectorMood)) assert.ok(v > -0.99 || mood0.sectors[k] <= -0.6, `Branchenstimmung ${k} ${v}`);

    // 4. Hinweis an die Spielleitung nur über der Schwelle (5 %)
    const warn = notes.filter((n) => n.id === admin.id && /Eröffnungslücke/.test(n.title));
    if (Math.abs(gap) >= LIVE.openGapWarnPct) {
      assert.equal(warn.length, 1);
      assert.match(warn[0].text, /Nachrichten .* Lieferketten .* Rohstoffe .* Quartalszahlen/);
      assert.ok(g.events.some((e) => /Eröffnung deutlich schwächer/.test(e.text)), 'Marktereignis für die Spieler');
    } else assert.equal(warn.length, 0, 'unter der Schwelle kein Hinweis');
  } finally {
    Date.now = realNow; Math.random = realRnd;
    Object.assign(settings.game, saved);
  }
});

test('Hinweis an die Spielleitung: Schwelle, Zerlegung, stärkste Meldungen, Protokoll und Marktereignis', async () => {
  const saved = { ...settings.game };
  try {
    Object.assign(settings.game, LIVE);
    const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gap-h-'))), now: () => Date.now() });
    const admin = (await g.register({ name: 'Wache', password: 'geheim123' })).player;
    admin.isAdmin = true;
    const notes = [];
    g.notify = (id, n) => { notes.push({ id, ...n }); };
    g.market.phase = 'closed';
    g.market.lastCloseAt = 12345;
    const members = [...INDEX_SYMBOLS].map((x) => g.stocks.get(x));
    for (const s of members) s.prevClose = s.last;
    for (let i = 0; i < 12; i++) {
      g.addNews({ id: `w-${i}`, title: `Schwere Krise Nummer ${i} erschüttert die Märkte`, source: 'Test', real: false, sentiment: -0.9, sectors: ['tech', 'banks'], ts: Date.now() });
    }
    const ledger = g.causes.gapLedger();
    assert.ok(Object.keys(ledger).length >= 10, 'Merkzettel der Schließzeit gefüllt');
    // Eröffnung: alle Standardwerte 8 % tiefer
    g.market.phase = 'continuous';
    for (const s of members) s.last = s.prevClose * 0.92;
    g.cfg.openGapWarnPct = 50;
    let rep = openGapReport(g);
    assert.ok(Math.abs(rep.gap + 8) < 0.01, `Lücke ${rep.gap}`);
    assert.ok(rep.parts.nachrichten < 0 && rep.top.length === 5);
    onOpenGap(g);
    assert.equal(notes.length, 0, 'unter der Schwelle still');
    assert.equal(g.causes.state.gap, null, 'Merkzettel nach der Eröffnung geleert');
    // nächste Schließzeit: neuer Merkzettel, Schwelle 5 %
    g.market.phase = 'closed';
    g.market.lastCloseAt = 23456;
    for (let i = 20; i < 26; i++) g.addNews({ id: `w-${i}`, title: `Weitere Krise ${i}`, source: 'Test', real: false, sentiment: -0.9, sectors: ['tech'], ts: Date.now() });
    g.market.phase = 'continuous';
    g.cfg.openGapWarnPct = 5;
    rep = onOpenGap(g);
    assert.equal(rep.warned, true);
    assert.equal(notes.length, 1);
    assert.equal(notes[0].kind, 'admin');
    assert.match(notes[0].title, /Eröffnungslücke WIBO-10: −8,00 %/);
    assert.match(notes[0].text, /Schwelle ±5 %/);
    assert.match(notes[0].text, /Stärkste Meldungen der Schließzeit: 1\. „Weitere Krise/);
    assert.match(notes[0].text, /Rest \(Auktion/);
    assert.ok(g.events.some((e) => e.kind === 'market' && /^Eröffnung deutlich schwächer: WIBO-10 −8,00 %/.test(e.text)));
    assert.ok(g.store.auditLog(5).some((x) => x.action === 'openGap' && x.actor === 'Marktwache'));
    assert.deepEqual(g.market.lastGap, rep, 'Bericht für die Diagnose abgelegt');
    // Gruppen der Ursachen
    assert.equal(gapGroup('Nachricht: X'), 'nachrichten');
    assert.equal(gapGroup('Lieferkette: Zahlen QBIT'), 'lieferketten');
    assert.equal(gapGroup('Rohstoffe: Angebot Rohöl verschoben'), 'rohstoffe');
    assert.equal(gapGroup('Erdgas: Heizsaison & Gasspeicher'), 'rohstoffe');
    assert.equal(gapGroup('Quartalszahlen & Unternehmensdaten'), 'fundamentaldaten');
    assert.equal(gapGroup('Gewinnserie gerissen (nach 4 Quartalen)'), 'fundamentaldaten');
    assert.equal(gapGroup('Konjunkturdaten & Zinserwartung'), 'konjunktur');
    assert.equal(gapGroup('Zinssignal der Zentralbank'), 'konjunktur');
  } finally {
    Object.assign(settings.game, saved);
  }
});

test('Nachrichtendeckel der Schließzeit übersteht einen Neustart', () => {
  const saved = { ...settings.game };
  try {
    Object.assign(settings.game, LIVE);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-gap-r-'));
    let store = new Store(dir);
    let g = new Game({ store, now: () => Date.now() });
    g.market.phase = 'closed';
    g.market.lastCloseAt = 777;
    for (let i = 0; i < 60; i++) g.econ.newsImpact({ id: `r-${i}`, title: `Krise ${i}`, source: 'T', real: false, sentiment: -0.9, sectors: ['auto'], ts: Date.now() });
    const s = [...g.stocks.values()].find((x) => x.sector === 'auto' && !x.allDay);
    const before = s.closedNews.sum;
    assert.ok(before <= -0.029, `Deckel der handelsfreien Zeit erreicht (${before})`);
    g.flush(true);
    store.close();
    store = new Store(dir);
    g = new Game({ store, now: () => Date.now() });
    const s2 = g.stocks.get(s.symbol);
    assert.deepEqual(s2.closedNews, { key: 777, sum: before, closed: s.closedNews.closed });
    const f0 = s2.fair;
    g.market.phase = 'closed';
    for (let i = 0; i < 20; i++) g.econ.newsImpact({ id: `r2-${i}`, title: `Krise ${i}`, source: 'T', real: false, sentiment: -0.9, sectors: ['auto'], ts: Date.now() });
    assert.ok(Math.log(s2.fair / f0) > -1e-9, 'nach dem Neustart kein neuer Spielraum in derselben Schließzeit');
    store.close();
  } finally {
    Object.assign(settings.game, saved);
  }
});
