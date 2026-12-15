// Minutenkerzen nach Neustart und Pause, Obergrenze für die Modellbewegung je Minute (docs/BALANCING.md, Abschnitt 30).
// Beobachtet: WiboCoin +13 % in einer einzigen Minutenkerze direkt nach einem Server-Neustart (2 Minuten Lücke im Chart).
// Ein sauberer Neustart allein bewegt nichts (erster Test). Kommt in den ersten Minuten aber eine Neubewertung – z. B.
// alte Meldungen eines Feeds, dessen erster Abruf nach dem Start scheiterte (news.js), die dann auf einen Schlag als neu
// galten –, sprang die Market-Maker-Quote sofort auf den neuen Wert: bei WiboCoin bis an den Hype-Deckel
// (e^0,12 − 1 = +12,7 %), genau die beobachtete Kerze. Jetzt läuft die Quote nach Neustart/Pause gleitend nach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import http from 'node:http';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'realtime';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-qglide-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { zonedTs } = await import('./calendar.js');
const { quoteFair } = await import('./offex.js');
const { NewsFeed } = await import('./news.js');
const { SERVER_DEFAULTS } = await import('../scripts/cryptovol.mjs');
settings.news.enabled = false;
const TZ = settings.game.timezone;

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Welt mit Standardwerten des Servers (überschreibbar), künstlicher Uhr und festem Zufall; ab Dienstag 01:00 (Börse zu) */
function world(over = {}, { seed = 5, start = zonedTs(2027, 1, 5, 1, 0, TZ) } = {}) {
  const saved = { ...settings.game }, realNow = Date.now, realRnd = Math.random;
  Object.assign(settings.game, SERVER_DEFAULTS, { firmThemes: false }, over);   // ohne Saisonthema: Kursverlauf wie bei Erzeugung der Grenzwerte
  Math.random = mulberry32(seed);
  const clock = { t: start };
  Date.now = () => clock.t;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-qglide-g-'));
  const w = { clock, dir, store: new Store(dir) };
  w.g = new Game({ store: w.store, now: () => clock.t });
  w.step = () => { clock.t += w.g.market.phase !== 'closed' ? settings.game.tickMs : settings.game.tickClosedMs; w.g.tick(); w.g.ex.pendingTrades.length = 0; w.g.drainChanged(); };
  w.run = (ms) => { const end = clock.t + ms; while (clock.t < end) w.step(); };
  w.restart = (gapMs) => { w.g.flush(true); w.store.close(); clock.t += gapMs; w.store = new Store(dir); w.g = new Game({ store: w.store, now: () => clock.t }); };
  w.done = () => { try { w.store.close(); } catch { /* schon zu */ } Object.assign(settings.game, saved); Date.now = realNow; Math.random = realRnd; };
  return w;
}

/** größte Bewegung einer Minutenkerze (Hoch/Tief bzw. Eröffnung/Schluss) ab Zeitpunkt t0 */
const maxBar = (s, t0) => Math.max(0, ...s.candles.filter((c) => c.t >= t0 - 60_000).map((c) => Math.max(c.h / c.l - 1, Math.abs(c.c / c.o - 1))));

test('Neustart mit 2 Minuten Lücke: Zustand gleich, keine Sprungkerze bei WiboCoin', () => {
  const w = world();
  try {
    w.run(20 * 60_000);
    const s0 = w.g.stocks.get('WIBC');
    const before = { fair: s0.fair, last: s0.last, imp: s0.imp, qd: s0.qd ?? 0, mid: s0.mmState?.mid };
    w.restart(2 * 60_000);
    const s = w.g.stocks.get('WIBC');
    assert.equal(s.fair, before.fair, 'fairer Kurs übersteht den Neustart');
    assert.equal(s.last, before.last);
    assert.ok(Math.abs((s.qd ?? 0) - before.qd) < 1e-6, 'Quote-Basis übersteht den Neustart');
    const t0 = w.clock.t;
    w.run(15 * 60_000);
    const m = maxBar(s, t0);
    assert.ok(m < 0.012, `größte Minutenkerze nach dem Neustart ${(m * 100).toFixed(2)} %`);
  } finally { w.done(); }
});

/** Neustart, danach im ersten Takt ein Hype-Schub wie zwei Krypto-Meldungen (2 × 0,06 = Hype-Deckel 0,12) */
function restartWithBurst(over) {
  const w = world(over);
  try {
    w.run(20 * 60_000);
    w.restart(2 * 60_000);
    w.step();
    const s = w.g.stocks.get('WIBC');
    const px0 = s.last, t0 = w.clock.t;
    w.g.assets.hype(s, 0.06);
    w.g.assets.hype(s, 0.06);
    const target = s.fair * Math.exp(s.imp ?? 0);
    const bars = [];
    for (let i = 0; i < 25; i++) { w.run(60_000); bars.push(s.last); }
    return { jump: target / px0 - 1, maxBar: maxBar(s, t0), end: s.last / (s.fair * Math.exp(s.imp ?? 0)) - 1, qd: s.qd ?? 0 };
  } finally { w.done(); }
}

test('Neustart mit Meldungsschub: ohne Übergang eine Sprungkerze, mit Übergang gleitend in einigen Minuten', () => {
  const off = restartWithBurst({ quoteGlideMin: 0 });
  assert.ok(off.jump > 0.11, `Schub ${(off.jump * 100).toFixed(1)} %`);
  // Ursache belegt: die Quote springt in einer Kerze (so wurde es live beobachtet)
  assert.ok(off.maxBar > 0.1, `ohne Übergang: größte Minutenkerze ${(off.maxBar * 100).toFixed(1)} %`);
  const on = restartWithBurst({});
  assert.ok(on.jump > 0.11);
  assert.ok(on.maxBar < 0.045, `mit Übergang: größte Minutenkerze ${(on.maxBar * 100).toFixed(1)} %`);
  assert.ok(Math.abs(on.end) < 0.02, `nach 25 Minuten am neuen Wert (Abstand ${(on.end * 100).toFixed(2)} %)`);
  assert.equal(on.qd, 0, 'Übergang abgeschlossen');
});

test('Pause des Spieltakts (90 s): Übergang startet; kurze Takte nicht', () => {
  const w = world();
  try {
    w.run(5 * 60_000);
    const s = w.g.stocks.get('WIBC');
    w.run(20 * 60_000);
    assert.ok(!w.g.econ.gliding(s), 'im normalen Takt kein Übergang');
    w.clock.t += 90_000;
    w.step();
    assert.ok(w.g.econ.gliding(s), 'nach der Pause gleitet die Quote');
    const q = quoteFair(s);
    w.g.econ.shiftFair(s, 1.08);
    assert.ok(Math.abs(quoteFair(s) / q - 1) < 1e-9, 'Neubewertung in der Übergangszeit wandert erst nach und nach in die Quote');
    w.run(60_000);
    assert.ok(quoteFair(s) / q - 1 > 0.01 && quoteFair(s) / q - 1 < 0.04, `nach einer Minute ein Teil (${((quoteFair(s) / q - 1) * 100).toFixed(2)} %)`);
  } finally { w.done(); }
});

test('Obergrenze je Minutenkerze: Modellsprung verteilt sich, Meldungen und echte Orders gehen voll durch', () => {
  const w = world({}, { start: zonedTs(2027, 1, 5, 9, 30, TZ) });
  try {
    w.run(20 * 60_000);   // Übergang nach dem Start ist vorbei
    const s = w.g.stocks.get('WIBC');
    assert.ok(!w.g.econ.gliding(s));
    const sig = w.g.econ.minuteSigma(s), cap = settings.game.quoteCapSigma * sig;
    assert.ok(cap > 0.005 && cap < 0.05, `Grenze ${(cap * 100).toFixed(2)} % je Minute`);
    // Modellanteil: so wie economy.#stepPrice einen Schritt des fairen Kurses bucht (fairer Kurs +10 %, Quote noch nicht)
    const x = Math.log(1.1);
    s.fair *= Math.exp(x); s.qd = (s.qd ?? 0) - x;
    const q0 = quoteFair(s), t0 = w.clock.t;
    const mids = [];
    for (let i = 0; i < 30; i++) { w.run(60_000); mids.push(quoteFair(s)); }
    const steps = mids.map((m, i) => Math.abs(Math.log(m / (i ? mids[i - 1] : q0))));
    assert.ok(Math.max(...steps.slice(0, 5)) <= 2 * cap + 0.003, `Quote je Minute höchstens die Grenze (größter Schritt ${(Math.max(...steps) * 100).toFixed(2)} %)`);
    assert.equal(s.qd, 0, 'nach einigen Minuten am Modellwert');
    assert.ok(maxBar(s, t0) < 2 * cap + 0.01, `größte Minutenkerze ${(maxBar(s, t0) * 100).toFixed(2)} %`);
    // Meldung (shiftFair) außerhalb des Übergangs: sofort in der Quote
    const before = quoteFair(s);
    w.g.econ.shiftFair(s, 1.05);
    assert.ok(Math.abs(quoteFair(s) / before - 1.05) < 1e-9, 'Neubewertung durch eine Meldung wird nicht gekappt');
    // Order im Buch: ausgeführt wird zum Preis im Buch, ihr Market Impact (imp) wirkt unverändert auf die Mitte
    w.step();
    const ask = s.book.bestAsk(), imp0 = s.imp ?? 0, q1 = quoteFair(s), n0 = s.tape.length ? s.tape[0] : null;
    w.g.ex.botOrder(s, 'noise', 'buy', 40);
    // die Order kann mehrere Stufen im Buch abräumen: die erste (günstigste) Ausführung liegt genau beim besten Brief
    const fresh = s.tape.slice(0, Math.max(0, s.tape.indexOf(n0) < 0 ? s.tape.length : s.tape.indexOf(n0)));
    const t = fresh.at(-1);
    assert.ok(t && Math.abs(t.price - ask) < 1e-9, `Ausführung zum Brief im Buch (${t?.price} / ${ask})`);
    assert.ok(fresh.every((x) => x.price >= ask - 1e-9), 'keine Ausführung unter dem Brief');
    assert.ok((s.imp ?? 0) > imp0, 'Market Impact der Order wirkt');
    assert.equal(quoteFair(s), q1, 'die Quote-Basis berührt die Ausführung nicht');
  } finally { w.done(); }
});

test('Feeds: scheitert der erste Abruf, bleiben die alten Meldungen beim nächsten ohne Kurswirkung', async () => {
  let fail = true;
  const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Testfeed</title>
    <item><title>Kryptowährungen: Bitcoin springt auf Rekordhoch, Anleger euphorisch</title><link>https://example.org/k1</link></item>
    <item><title>Zentralbank senkt überraschend den Leitzins</title><link>https://example.org/k2</link></item></channel></rss>`;
  const srv = http.createServer((req, res) => { if (fail) { res.writeHead(500); res.end(); } else { res.writeHead(200, { 'content-type': 'application/rss+xml' }); res.end(rss); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/feed.xml`;
  const got = [];
  const warn = console.warn;
  console.warn = () => {};
  try {
    const f = new NewsFeed({ feeds: [url], onNews: (n) => got.push(n) });
    await f.pollOne(url);   // Netz nach dem Start noch nicht bereit
    assert.equal(got.length, 0);
    fail = false;
    await f.pollOne(url);
    assert.equal(got.length, 2);
    for (const n of got) {
      assert.equal(n.sentiment, 0, `${n.title}: nur angezeigt`);
      assert.deepEqual(n.analysis.topics, {}, `${n.title}: ohne Themenwirkung`);
    }
  } finally { console.warn = warn; srv.close(); }
});
