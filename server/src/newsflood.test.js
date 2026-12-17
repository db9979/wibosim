// Meldungsflut und Doppelmeldungen (news.js, wibonews.js, game.addNews): Neustarts fluten die Liste nicht mehr, der erste
// Abruf bewegt keine Kurse (auch nicht über die Anreicherung), gleiche Schlagzeilen werden zum Nachtrag, und je Stunde
// erscheinen höchstens settings.game.newsShowPerHour echte Meldungen ohne deutliche Wirkung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-flood-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { analyze } = await import('./newsanalysis.js');
const { NewsFeed, PRIME_MAX_PER_FEED } = await import('./news.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const store = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-fl-')));
  return new Game({ store, now: () => Date.now() });
}
const real = (id, title, extra = {}) => {
  const a = analyze(title);
  return { id, title, source: 'Testquelle', url: `https://example.org/${id}`, real: true, weight: 1, sentiment: a.sentiment, sectors: a.sectors, ts: Date.now(), analysis: a, ...extra };
};
const fairs = (g) => Object.fromEntries([...g.stocks.values()].map((s) => [s.symbol, s.fair]));

test('Erster Abruf (quiet): keine Kurswirkung, auch keine Anreicherung bei klarem Unterthema', () => {
  const g = setup();
  const f0 = fairs(g);
  const n = real('q1', 'Ryanair streicht Flüge im Winter', { sentiment: 0, quiet: true, analysis: { topics: {}, reasons: [], relevant: false } });
  g.addNews(n);
  assert.equal(n.sentiment, 0, 'ohne Stimmungswirkung');
  assert.ok(!n.affected?.length, 'keine betroffenen Werte');
  assert.ok(!n.analysis.damp, 'nicht durchs Wirkungsbudget');
  assert.ok(!n.analysis.enriched, 'nicht angereichert');
  assert.deepEqual(fairs(g), f0, 'kein innerer Wert bewegt');
  // dieselbe Meldung später regulär: wirkt (Gegenprobe)
  const m = real('q2', 'Ryanair streicht Flüge im Winter', { sentiment: 0, analysis: { topics: {}, reasons: [], relevant: false } });
  setup().addNews(m);   // eigene Welt: sonst gilt sie als Folgemeldung derselben Geschichte
  assert.ok(m.sentiment < 0, 'regulär angereichert');
});

test('Gleiche Schlagzeile binnen Stunden: Nachtrag an der ersten Meldung statt zweiter Meldung', () => {
  const g = setup();
  g.addNews(real('a1', 'Opec kürzt überraschend die Fördermenge'));
  const first = g.news.find((x) => x.real);
  assert.ok(first?.wibo, 'erste Meldung übertragen');
  const count = g.news.filter((x) => x.real).length;
  // andere Lage, aber das Sprachmodell liefert dieselbe Zeile
  g.addNews(real('a2', 'Chipkonzern meldet Rekordumsatz', { wiboDraft: first.title }));
  assert.equal(g.news.filter((x) => x.real).length, count, 'keine zweite Meldung');
  const log = g.wibo.adminView().items[0];
  assert.equal(log.kind, 'still');
  assert.equal(log.merged, first.title);
  assert.equal(first.wibo.n, 2, 'als weiterer Bericht gezählt');
});

test('Meldungsgrenze je Stunde: darüber nur noch Meldungen mit deutlicher Wirkung', () => {
  const g = setup();
  const keep = settings.game.newsShowPerHour;
  settings.game.newsShowPerHour = 2;
  try {
    const titles = ['Ryanair streicht Flüge im Winter', 'Autobauer melden schwachen Absatz', 'Reedereien klagen über Frachtraten', 'Stahlkocher drosseln die Produktion', 'Telekomkonzern baut Netz aus'];
    titles.forEach((t, i) => g.addNews(real(`c${i}`, t, { quiet: true })));
    assert.equal(g.news.filter((x) => x.real).length, 2, 'nur zwei sichtbar');
    assert.ok(g.wibo.adminView().items.some((x) => x.why === 'Meldungsgrenze je Stunde erreicht'));
    assert.ok((g.wibo.stats.gedrosselt ?? 0) >= 1);
    // deutliche Wirkung: erscheint trotzdem
    const big = real('c9', 'Zentralbank senkt überraschend den Leitzins kräftig');
    g.addNews(big);
    assert.ok(g.news.some((x) => x.id === big.id), `deutliche Meldung sichtbar (${big.title})`);
  } finally { settings.game.newsShowPerHour = keep; }
});

test('Feeds: erster Abruf zeigt je Feed höchstens wenige junge Meldungen, ältere gelten als gesehen', async () => {
  const now = Date.now();
  const item = (i, ageH) => `<item><title>Meldung Nummer ${i} zur Konjunktur</title><link>https://example.org/m${i}</link><pubDate>${new Date(now - ageH * 3_600_000).toUTCString()}</pubDate></item>`;
  let items = [item(1, 0.2), item(2, 0.5), item(3, 1), item(4, 1.5), item(5, 2), item(6, 5), item(7, 8), item(8, 30)];
  const srv = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end(`<?xml version="1.0"?><rss version="2.0"><channel><title>Testfeed</title>${items.join('')}</channel></rss>`); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/feed.xml`;
  const got = [];
  try {
    const f = new NewsFeed({ feeds: [url], onNews: (n) => got.push(n) });
    await f.pollOne(url);
    assert.equal(got.length, PRIME_MAX_PER_FEED, 'höchstens drei beim ersten Abruf');
    assert.ok(got.every((n) => n.quiet), 'nur angezeigt');
    assert.deepEqual(got.map((n) => n.title), ['Meldung Nummer 1 zur Konjunktur', 'Meldung Nummer 2 zur Konjunktur', 'Meldung Nummer 3 zur Konjunktur']);
    await f.pollOne(url);
    assert.equal(got.length, PRIME_MAX_PER_FEED, 'die übrigen gelten als gesehen');
    items = [item(9, 0), ...items];
    await f.pollOne(url);
    assert.equal(got.length, PRIME_MAX_PER_FEED + 1, 'neue Meldung danach regulär');
    assert.ok(!got.at(-1).quiet);
  } finally { srv.close(); }
});
