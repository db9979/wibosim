// Zweiter Rundgang durch den Handel: Chart 1M mit Fläche (kein Absturz), Preisschilder ohne Überlappung, Klartext bei
// abgelehnter bzw. nicht ausgeführter Order, gleiche Rundung der Tagesänderung, echtes Minus und kein „▼ −0,00 %“,
// Orderfluss Vortag (auch Fonds/ETF), ehrliche Texte für leere Umsätze, Kursraster-Stellen, Höhe des Aktienkopfs je Wert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hb2-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { afterView, dayChangeShown } = await import('./offex.js');
const { fmt, pctDe } = await import('./util.js');
const { levelNote, placeTags } = await import('../public/js/chartview.js');
const { klartextRows, klartextHtml, cryptoRoom, flowEmptyText, tapeEmptyText } = await import('../public/js/klartext.js');
const { num, eur, pct, chg, chgEur, int, signAt } = await import('../public/js/util.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000 });
settings.news.enabled = false;
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('Chart 1M/1Q/1J/Max: Beschriftung für jede Darstellung (Fläche stürzte mit „reading day“ ab)', () => {
  for (const style of ['candle', 'line', 'area', undefined, 'unbekannt']) {
    for (const level of ['day', 'week', 'month', 'quarter', 'year']) assert.ok(levelNote(style, level).length > 0, `${style}/${level}`);
  }
  assert.equal(levelNote('area', 'day'), 'Tagesschlusskurse', 'Fläche zeigt Schlusskurse wie die Linie');
  assert.equal(levelNote('candle', 'week'), 'Wochenkerzen (je 5 Handelstage)');
  assert.equal(levelNote('area', 'minute'), '', 'unbekannte Stufe: leer statt Fehler');
  const t = read('public/js/trade.js');
  assert.doesNotMatch(t, /LEVEL_NOTE\[style\]/, 'keine Tabelle nur für Kerzen und Linie mehr');
  assert.match(t, /levelNote\(style, cd\.level\)/);
});

test('Preisschilder: nachrangige werden versetzt oder weggelassen, der letzte Kurs bleibt', () => {
  const placed = placeTags([{ k: 'last', y: 100 }, { k: 'ind', y: 104 }, { k: 'prev', y: 30 }], { h: 18, lo: 0, hi: 200 });
  assert.equal(placed[0].y, 100, 'letzter Kurs an seinem Platz');
  const ind = placed.find((t) => t.k === 'ind');
  assert.ok(Math.abs(ind.y - 100) >= 19, `indikativ versetzt (${ind.y})`);
  assert.equal(ind.y, 119, 'zur Seite des eigenen Kurses');
  assert.equal(placed.find((t) => t.k === 'prev').y, 30, 'ohne Überlappung unverändert');
  // kein Platz: am oberen Rand eingeklemmt – das dritte Schild entfällt statt zu überdecken
  const tight = placeTags([{ k: 'a', y: 10 }, { k: 'b', y: 10 }, { k: 'c', y: 10 }], { h: 18, lo: 9, hi: 30 });
  assert.equal(tight.length, 2);
  for (let i = 0; i < tight.length; i++) for (let j = i + 1; j < tight.length; j++) assert.ok(Math.abs(tight[i].y - tight[j].y) >= 19);
  assert.deepEqual(placeTags([{ y: NaN }, { y: 5 }]).map((t) => t.y), [5]);
});

const T = { symbol: 'WIBC', name: 'WiboCoin', kind: 'crypto', status: 'continuous', bid: 411, ask: 412.78, last: 412 };
const base = { t: T, sym: 'WIBC', side: 'buy', type: 'limit', qty: 10, px: 412.78, notional: 4127.8, fee: 2.96, pos: 56, p: { available: 24267.68 }, cond: false };
const labels = (r) => r.rows.map((x) => x[0]);

test('Klartext: abgelehnte Order zeigt keine Ausführung, keine Kosten und keinen Bestand danach', () => {
  const ok = klartextRows(base);
  assert.equal(ok.state, 'ok');
  assert.deepEqual(labels(ok), ['Du kaufst', 'Ausführung', 'Kosten', 'Danach', 'Kaufkraft']);
  const r = klartextRows({ ...base, reject: 'Krypto-Grenze: erlaubt sind noch bis 6 Stück.' });
  assert.equal(r.state, 'reject');
  assert.deepEqual(labels(r), ['Du kaufst', 'Ausführung', 'Grund']);
  const h = klartextHtml(r);
  assert.match(h, /abgelehnt/);
  assert.doesNotMatch(h, /sofort|im Depot|Kosten/);
  assert.match(h, /class="klar-wrap"/, 'lange Zeilen brechen um');
  // Krypto-Grenze: gleiche Rechnung wie der Hinweis
  assert.equal(cryptoRoom(T, { crypto: { on: true, room: 2500 } }, 412.78), 6);
  assert.equal(cryptoRoom({ ...T, kind: 'stock' }, { crypto: { on: true, room: 2500 } }, 412.78), null);
});

test('Klartext Wochenendhandel: Limit unter dem Brief – nicht ausgeführt, ohne Kosten und Danach', () => {
  const t = { ...T, symbol: 'NVLT', kind: 'stock', status: 'closed', eve: { bid: 89.38, ask: 91.7, maxQty: 272, venue: 'weekend' } };
  const r = klartextRows({ ...base, t, sym: 'NVLT', px: 89.5, notional: 895, fee: 1.35, pos: 0, eve: { fills: false, price: null, quote: 91.7 } });
  assert.equal(r.state, 'nofill');
  assert.deepEqual(labels(r), ['Du kaufst', 'Ausführung', 'Ergebnis']);
  const h = klartextHtml(r);
  assert.match(h, /Brief <b class="num">91,70 €<\/b> über deinem Limit/);
  assert.doesNotMatch(h, /896|im Depot|danach<\/span>/);
  const f = klartextRows({ ...base, t, sym: 'NVLT', px: 91.7, notional: 917, fee: 1.36, pos: 0, eve: { fills: true, price: 91.7, quote: 91.7 } });
  assert.equal(f.state, 'ok');
  assert.match(klartextHtml(f), /sofort, ca\. <b class="num">91,70 €/);
});

test('Ticket: Ablehnungsgründe, Zusammenfassung und Orderbuch aus derselben Quote', () => {
  const t = read('public/js/trade.js');
  assert.match(t, /const reject = rejectReason\(/);
  assert.match(t, /klartext\(\{ t, type, qty, px, notional, fee, pos, p, cond, reject \}\)/);
  assert.match(t, /würde nicht ausgeführt/, 'Zusammenfassung im Wochenendhandel ohne „(sofort)“ bei Nicht-Ausführung');
  assert.match(t, /if \(ticker\(\)\?\.eve\) renderBook\(\)/, 'Market-Maker-Quote im Orderbuch mit jedem Markttakt');
  assert.match(read('public/style.css'), /\.klar-rows dd\.klar-wrap \{ white-space: normal/);
});

test('Kursraster: Spread, Limit und Auslöser mit den Stellen des Rasters', () => {
  const t = read('public/js/trade.js');
  assert.match(t, /num\(spread, tickDec\(bid\)\)/);
  assert.match(t, /parts\.push\(`Limit \$\{kurs\(o\.price\)\}/);
  assert.match(t, /parts\.push\(`Auslöser \$\{kurs\(o\.trigger\)\}/);
});

test('Aktienkopf, Orderbuch und Hinweise halten ihre Höhe nur je Wert (Schlüssel symbol, nicht sym)', () => {
  const t = read('public/js/trade.js');
  assert.doesNotMatch(t, /\bt\??\.sym[,}|]/, 'Ticker haben kein Feld sym – sonst gilt die Höhe von GAS auch für WIBC');
  assert.match(t, /keepHeight\(\$\('#sHead'\), `\$\{t\.symbol\}/);
});

test('Zahlenformat: echtes Minus, auf null gerundet ohne Vorzeichen und ohne Pfeil nach unten', () => {
  assert.equal(num(-737.9), '−737,90');
  assert.equal(eur(-2784.86), '−2.784,86 €');
  assert.equal(pct(-0.46), '−0,46 %');
  assert.equal(int(-25), '−25');
  assert.equal(num(-0.001), '0,00');
  assert.equal(pct(-0.004), '±0,00 %');
  assert.equal(pct(0.004), '±0,00 %');
  assert.equal(signAt(-0.004), 0);
  assert.equal(signAt(-0.004, 3), -1);
  const z = chg(-0.004);
  assert.match(z, /class="flat"/);
  assert.doesNotMatch(z, /▼|−|-\d/);
  assert.match(chg(-6.61), /class="down".*▼.*−6,61/);
  assert.match(chgEur(-0.001), /class="flat".*0,00/);
  assert.doesNotMatch(chgEur(-0.001), /−/);
  for (const s of [num(-1.5), eur(-3), pct(-2)]) assert.doesNotMatch(s, /-/, s);
  // Server-Texte
  assert.equal(fmt(-1234.5), '−1.234,50');
  assert.equal(fmt(-0.001), '0,00');
  assert.equal(pctDe(-6.61), '−6,61 %');
});

test('Tagesänderung: eine Rundung für Depot und Marktliste (+19,06 % statt +19,06/+19,07 %)', () => {
  const s = { last: 31.445, close: 26.41, prevClose: 27.16, ah: { venue: 'weekend', ts: 1 }, allDay: false };
  const list = afterView(s).change, depot = dayChangeShown(s);
  assert.equal(list, depot);
  assert.equal(pct(list), pct(depot));
  assert.equal(pct(depot), '+19,06 %', 'keine Doppelrundung über drei Nachkommastellen');
});

test('Orderfluss Vortag: Fonds/ETF mit Handelstag, nach dem Schluss aus dem Fluss des Tages', async () => {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-hb2-'))) });
  g.day = 5;
  const etf = g.company('EW10');
  assert.equal(etf.day, 5, 'Fonds/ETF nennen den Handelstag wie Aktien – sonst „Noch kein abgeschlossener Handelstag“');
  const s = g.stocks.get('NVLT');
  s.flowPrev = null;
  for (const k of Object.keys(s.flow)) s.flow[k] = 0;
  s.flow.mm = 600; s.flow.noise = 400; s.playerFlow = 0;
  g.market.phase = 'continuous';
  assert.equal(g.company('NVLT').flowPrev, null, 'während des Handels kein Echtzeit-Signal');
  g.market.phase = 'closed'; g.market.lastCloseAt = Date.now();
  const fp = g.company('NVLT').flowPrev;
  assert.ok(fp, 'nach dem Schluss: Fluss des abgeschlossenen Tags');
  assert.equal(fp.day, 5);
  assert.ok(Math.abs(fp.bots.mm.pct - 0.6) < 1e-9);
  s.flowPrev = { mm: 1, day: 4, players: 0 };
  assert.equal(g.company('NVLT').flowPrev.day, 4, 'gespeicherter Vortag hat Vorrang');
  assert.match(flowEmptyText(5), /kein Orderfluss erfasst/);
  assert.equal(flowEmptyText(1), 'Noch kein abgeschlossener Handelstag.');
  assert.equal(flowEmptyText(undefined), 'Noch kein abgeschlossener Handelstag.');
  assert.match(tapeEmptyText(235200), /Seit dem letzten Neustart keine Einzelumsätze erfasst – Volumen heute 235\.200 St\./);
  assert.equal(tapeEmptyText(0), 'Noch keine Umsätze');
});
