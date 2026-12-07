// „Feeds prüfen“ und Feed-Leser gegen einen lokalen Testserver (keine echten Nachrichtenseiten):
// RSS, Atom, Fehlerseiten, Zeitüberschreitung, Katalog und gestaffeltes Abrufen
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-feeds-'));
const { checkFeeds, parseFeed, USER_AGENT } = await import('./news.js');
const { FEED_CATALOG, RECOMMENDED_FEEDS, feedInfo, interleaveByHost, CUSTOM_WEIGHT } = await import('./feeds.js');

const TITLES = ['US-Notenbank senkt überraschend den Leitzins', 'Containerstau vor chinesischen Häfen verschärft sich', 'Stadtfest lockt tausende Besucher an'];
const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Testquelle</title>${TITLES.map((t, i) => `<item><title><![CDATA[${t}]]></title><link>http://x.test/${i}</link><description>&lt;p&gt;Kurztext&lt;/p&gt;</description></item>`).join('')}</channel></rss>`;
const atom = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atomquelle</title>${TITLES.map((t, i) => `<entry><title>${t}</title><link href="http://x.test/a${i}"/><summary>Text</summary></entry>`).join('')}</feed>`;

let agents = [];
const srv = http.createServer((req, res) => {
  agents.push(req.headers['user-agent']);
  if (req.url === '/rss') { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end(rss); }
  else if (req.url === '/atom') { res.writeHead(200, { 'content-type': 'application/atom+xml' }); res.end(atom); }
  else if (req.url === '/html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><html><body>Startseite</body></html>'); }
  else if (req.url === '/slow') { setTimeout(() => { res.writeHead(200); res.end(rss); }, 1500); }
  else { res.writeHead(404); res.end('nicht da'); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const B = `http://127.0.0.1:${srv.address().port}`;

test('Feeds prüfen: Status, Anzahl, erkannter Anteil, Beispiele; Fehlerarten; höflicher User-Agent ohne persönliche Daten', async () => {
  agents = [];
  const { results } = await checkFeeds([`${B}/rss`, `${B}/atom`, `${B}/html`, `${B}/weg`, `${B}/slow`], { timeoutMs: 500 });
  const by = Object.fromEntries(results.map((r) => [r.url.slice(B.length), r]));
  assert.equal(by['/rss'].status, 'ok');
  assert.equal(by['/rss'].count, 3);
  assert.equal(by['/rss'].source, 'Testquelle');
  assert.ok(by['/rss'].recognized >= 2 && by['/rss'].share > 0.5, `erkannt ${by['/rss'].recognized}`);
  assert.equal(by['/rss'].samples[0].relevant, true, 'erkannte Beispiele zuerst');
  assert.ok(by['/rss'].samples.length <= 5);
  assert.equal(by['/atom'].status, 'ok');
  assert.equal(by['/atom'].count, 3);
  assert.equal(by['/html'].status, 'nofeed');
  assert.equal(by['/weg'].status, 'http');
  assert.equal(by['/weg'].http, 404);
  assert.equal(by['/slow'].status, 'timeout');
  assert.equal(by['/rss'].weight, CUSTOM_WEIGHT, 'eigener Feed bekommt das Standardgewicht');
  assert.ok(agents.every((a) => a === USER_AGENT));
  assert.doesNotMatch(USER_AGENT, /@|https?:/, 'keine Kontaktdaten im User-Agent');
  // zweite Prüfung kurz danach: aus dem Zwischenspeicher, kein neuer Abruf
  agents = [];
  const again = await checkFeeds([`${B}/rss`]);
  assert.equal(again.cached, 1);
  assert.equal(agents.length, 0);
});

test('Feed-Leser: Text ohne HTML, Kurztext begrenzt, Atom-Links', () => {
  const f = parseFeed(rss, 'http://x.test/feed');
  assert.equal(f.items[0].title, TITLES[0]);
  assert.equal(f.items[0].desc.includes('<'), false);
  const a = parseFeed(atom, 'http://x.test/atom');
  assert.equal(a.items[1].link, 'http://x.test/a1');
});

test('Katalog: Kategorien, Gewichte 0,5–1, 8–10 empfohlene Feeds, eindeutige Adressen; Abruf nach Hosts verschränkt', () => {
  const urls = FEED_CATALOG.map((f) => f.url);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(RECOMMENDED_FEEDS.length >= 8 && RECOMMENDED_FEEDS.length <= 10, `${RECOMMENDED_FEEDS.length} empfohlen`);
  for (const f of FEED_CATALOG) {
    assert.ok(f.weight >= 0.5 && f.weight <= 1, f.id);
    assert.match(f.url, /^https:\/\//, f.id);
    assert.ok(f.name && f.cat, f.id);
  }
  assert.equal(feedInfo(FEED_CATALOG[0].url.replace('https://', 'HTTPS://')).name, FEED_CATALOG[0].name);
  const order = interleaveByHost(FEED_CATALOG.map((f) => f.url));
  assert.equal(order.length, urls.length);
  const host = (u) => new URL(u).hostname;
  let same = 0;
  for (let i = 1; i < order.length; i++) if (host(order[i]) === host(order[i - 1])) same++;
  assert.ok(same <= 3, `${same}× derselbe Server direkt hintereinander`);
});

test.after(() => srv.close());
