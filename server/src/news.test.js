import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-news-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { SIM_TEMPLATES, simulatedNews } = await import('./news.js');
settings.news.enabled = false;

test('Simulierte Meldungen: Vorlagen sind je Branche und Thema ausgeglichen (keine Dauerdrift)', () => {
  // Vorzeichen: gleich viele gute wie schlechte Meldungen, je Branche auch
  const bySector = {};
  for (const [, s, sec] of SIM_TEMPLATES) bySector[sec ?? 'gesamt'] = (bySector[sec ?? 'gesamt'] ?? 0) + s;
  for (const [sec, sum] of Object.entries(bySector)) assert.equal(sum, 0, `Vorzeichen unausgeglichen: ${sec}`);

  // Wirkung: jede Vorlage einmal durch die echte Kurswirkung (Zufall fest auf die Mitte), Summe je Branche ≈ 0
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-news-g-'))), now: () => Date.now() });
  const stocks = [...g.stocks.values()];
  const sectors = [...new Set(stocks.filter((s) => s.kind === 'stock').map((s) => s.sector))];
  const keys = [...sectors, 'OEL', 'GAS', 'GOLD', 'USD'];
  const sum = Object.fromEntries(keys.map((k) => [k, 0])), abs = Object.fromEntries(keys.map((k) => [k, 0]));
  const rnd = Math.random;
  try {
    for (let i = 0; i < SIM_TEMPLATES.length; i++) {
      Math.random = () => 0.5;
      const n = simulatedNews(i);
      const f0 = new Map(stocks.map((s) => [s.symbol, s.fair]));
      const mood0 = { ...g.macro.sectorMood }, sent0 = g.macro.sentiment, sup0 = g.stocks.get('OEL').asset.supply, gsup0 = g.stocks.get('GAS').asset.supply;
      g.econ.newsImpact(n);
      const move = {};
      for (const sec of sectors) {
        const ss = stocks.filter((s) => s.kind === 'stock' && s.sector === sec);
        // Sofortsprung plus Branchenstimmung (treibt die Drift über den Tag)
        move[sec] = ss.reduce((a, s) => a + Math.log(s.fair / f0.get(s.symbol)), 0) / ss.length + (g.macro.sectorMood[sec] - mood0[sec]) * 0.02;
      }
      for (const sym of ['OEL', 'GAS', 'GOLD', 'USD']) move[sym] = Math.log(g.stocks.get(sym).fair / f0.get(sym));
      for (const k of keys) { sum[k] += move[k]; abs[k] += Math.abs(move[k]); }
      for (const s of stocks) s.fair = f0.get(s.symbol);
      Object.assign(g.macro.sectorMood, mood0); g.macro.sentiment = sent0; g.stocks.get('OEL').asset.supply = sup0; g.stocks.get('GAS').asset.supply = gsup0;
    }
  } finally { Math.random = rnd; }
  for (const k of keys) {
    assert.ok(abs[k] > 0, `${k}: keine Vorlage bewegt den Wert`);
    assert.ok(Math.abs(sum[k]) <= 0.12 * abs[k], `${k}: Netto-Drift ${(sum[k] * 100).toFixed(2)} % bei ${(abs[k] * 100).toFixed(2)} % Gesamtbewegung`);
  }
  // jede Branche hat mindestens eine gute und eine schlechte eigene Meldung
  for (const sec of sectors) {
    const own = SIM_TEMPLATES.filter(([, , s]) => s === sec);
    assert.ok(own.some(([, v]) => v > 0) && own.some(([, v]) => v < 0), `Branche ${sec} einseitig`);
  }
});

test('Börsenschlagzeilen: Richtung, Stocken/Verpuffen und Krypto nur bei echtem Krypto-Bezug', async () => {
  const { analyze } = await import('./newsanalysis.js');
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-news-k-'))), now: () => Date.now() });
  const w = g.stocks.get('WIBC');
  const rnd = Math.random;
  let id = 0;
  /** Meldung einspielen; liefert Auswertung, Sprung des WiboCoin (log.) und die Ursachen-Buchung dafür */
  const run = (title, desc = '', analysis = null) => {
    const a = analysis ?? analyze(title, desc);
    const f0 = new Map([...g.stocks.values()].map((s) => [s.symbol, s.fair]));
    const sent0 = g.macro.sentiment, mood0 = { ...g.macro.sectorMood }, hype0 = w.asset.hype;
    g.causes.state.bySym = {};
    Math.random = () => 0.5;
    try { g.addNews({ id: `k${id++}`, title, source: 'Test', real: true, sentiment: a.sentiment, sectors: a.sectors, ts: Date.now(), analysis: a }); } finally { Math.random = rnd; }
    const wibc = Math.log(w.fair / f0.get('WIBC'));
    const booked = g.causes.view('WIBC')[0]?.items.find((x) => x.label.startsWith('Nachricht: '))?.pct ?? 0;   // Ursache trägt die Wiborien-Fassung (wibonews.js)
    for (const s of g.stocks.values()) s.fair = f0.get(s.symbol);
    g.macro.sentiment = sent0; Object.assign(g.macro.sectorMood, mood0); w.asset.hype = hype0;
    g.news = [];
    return { a, wibc, booked };
  };
  // [Schlagzeile, Vorzeichen der Börsenstimmung, Krypto-Thema erwartet]
  const cases = [
    ['Marktbericht: DAX-Erholung gerät ins Stocken', -1, false],
    ['DAX schließt im Minus', -1, false],
    ['Anleger greifen bei Tech-Aktien zu', 1, false],
    ['Ölpreis fällt deutlich', 1, false],
    ['Erholung an den Börsen verpufft', -1, false],
    ['Rally gerät ins Stocken', -1, false],
    ['Erholung am Aktienmarkt kommt zum Erliegen', -1, false],
    ['Zinsangst belastet Märkte', -1, false],
    ['Bitcoin bricht ein', 0, true],
    ['Kryptowährungen unter Druck', 0, true],
    ['Bitcoin steigt auf Rekordhoch', 0, true],
  ];
  for (const [title, sign, crypto] of cases) {
    const { a, wibc, booked } = run(title);
    if (sign) assert.equal(Math.sign(a.sentiment), sign, `${title}: Stimmung ${a.sentiment}`);
    assert.equal(a.topics.crypto !== undefined, crypto, `${title}: Krypto-Thema ${JSON.stringify(a.topics)}`);
    // Ursachen-Anzeige bucht genau den Sprung des inneren Werts
    assert.ok(Math.abs(booked - (Math.exp(wibc) - 1) * 100) < 0.01, `${title}: gebucht ${booked} %, Sprung ${(wibc * 100).toFixed(3)} %`);
    if (!crypto) {
      // reine Aktien-/Marktmeldung: WiboCoin höchstens schwach über die Stimmung, in dieselbe Richtung
      assert.ok(Math.abs(wibc) < 0.005, `${title}: WIBC ${(wibc * 100).toFixed(2)} %`);
      if (wibc) assert.equal(Math.sign(wibc), Math.sign(a.sentiment), `${title}: WIBC gegen die Stimmung`);
    } else {
      // echte Krypto-Meldung: spürbar, aber nicht mehr als einige Prozent; die Aktienbörse bleibt unberührt
      assert.ok(Math.abs(wibc) > 0.015 && Math.abs(wibc) <= 0.06, `${title}: WIBC ${(wibc * 100).toFixed(2)} %`);
      assert.equal(Math.sign(wibc), Math.sign(a.topics.crypto), `${title}: Richtung`);
      assert.equal(a.sentiment, 0, `${title}: keine Wirkung auf die Börsenstimmung`);
    }
  }
  // Marktbericht, der im Anrisstext nebenbei den Bitcoin erwähnt: kein Krypto-Thema
  const teaser = run('Marktbericht: DAX-Erholung gerät ins Stocken', 'Die Erholung am deutschen Aktienmarkt ist vorerst gestoppt. Der Bitcoin legt dagegen zu.');
  assert.equal(teaser.a.topics.crypto, undefined);
  assert.ok(Math.abs(teaser.wibc) < 0.005, `Anrisstext: WIBC ${(teaser.wibc * 100).toFixed(2)} %`);
  // auch wenn ein Sprachmodell dem Marktbericht ein Krypto-Thema zuschreibt, bleibt der Hype aus
  const llm = run('Marktbericht: DAX-Erholung gerät ins Stocken', '', { by: 'llm', sentiment: 0, sectors: [], topics: { crypto: 0.8 }, strength: 0.7, reasons: [] });
  assert.ok(Math.abs(llm.wibc) < 0.001, `Sprachmodell: WIBC ${(llm.wibc * 100).toFixed(2)} %`);
});

test('Nachricht ohne Krypto-Bezug ist nicht mit WIBC verknüpft (Wasserstoff, Gas, Konjunktur)', () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-news-h2-'))), now: () => Date.now() });
  const n = { id: 'h2', title: 'Drei Euro für saubere Energie: „Grüner Wasserstoff kann so günstig werden wie Erdgas“', source: 'Test', real: true,
    sentiment: 0.6, sectors: ['energy'], ts: Date.now(), analysis: { sentiment: 0.6, sectors: ['energy'], topics: { gas: -0.5, growth: 0.4 }, strength: 0.9, reasons: [] } };
  const rnd = Math.random;
  let aff;
  try { Math.random = () => 0.5; aff = g.econ.newsImpact(n); } finally { Math.random = rnd; }
  assert.ok(aff.includes('GAS'), 'Gas bleibt verknüpft');
  assert.ok(!aff.includes('WIBC'), `WIBC verknüpft: ${aff.join(', ')}`);
});

test('Feeds: Sammeltitel wie „Schlagzeilen“ werden nicht als Meldung übernommen', async () => {
  const { parseFeed, placeholderTitle } = await import('./news.js');
  const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>DW – Alle Nachrichten</title>
    <item><title>Schlagzeilen</title><link>https://example.org/a</link></item>
    <item><title>Nachrichten</title><link>https://example.org/c</link></item>
    <item><title>WEF: Millionen Jobs kommen hinzu, Weiterbildungslücke wächst</title><link>https://example.org/b</link></item></channel></rss>`;
  const r = parseFeed(xml);
  assert.deepEqual(r.items.map((x) => x.title), ['WEF: Millionen Jobs kommen hinzu, Weiterbildungslücke wächst']);
  assert.equal(placeholderTitle('Schlagzeilen:'), true);
  assert.equal(placeholderTitle('Schlagzeilen aus Berlin: Koalition einigt sich'), false);
});
