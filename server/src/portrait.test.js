// Firmenporträt (portrait.js): Inhalt des Pakets, Zwischenspeicher, nicht mehr notierte Firma, Analystenfazit ohne
// Modell, mit Modell, mit ausfallendem Modell und die Prüfung (Empfehlungen und Kursziele werden abgelehnt), MCP-Werkzeug.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-prt-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { checkFazit, ADVICE_RE, perfSince, volaOf, P_FAZIT } = await import('./portrait.js');
const { TOOL_MAP } = await import('./mcptools.js');

Object.assign(settings.game, { dayMs: 20_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, recallsEnabled: false });
settings.news.enabled = false;
const DEFAULTS = { prtFazit: true, prtFazitLlm: true, prtFazitPerHour: 20, prtCacheSec: 300 };

function setup({ days = 0 } = {}) {
  Object.assign(settings.game, DEFAULTS);
  const clock = { t: Date.now() };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-prt-'));
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  for (let i = 0; i < 4000 && g.day < days; i++) { clock.t += 1000; g.tick(); }
  return { g, clock, store };
}
const fake = (fn) => ({ stats: { lastError: null }, chat: async (m, o) => fn(m, o) });
const settle = async (pred) => { for (let i = 0; i < 300 && !pred(); i++) await new Promise((r) => setImmediate(r)); };

test('Paket: Kopf, Quartale, Kurs mit Vergleich, Aktionäre, Chronik, Umfeld, Wettbewerber, Fazit', () => {
  const { g } = setup({ days: 12 });
  const v = g.portrait.view('nvlt');
  assert.equal(v.symbol, 'NVLT');
  assert.equal(v.head.name, g.stocks.get('NVLT').name);
  assert.equal(v.head.listed, true);
  assert.ok(v.head.sectorName && v.head.index, 'Branche und Index');
  assert.ok(v.head.mcap > 0 && Number.isFinite(v.head.last));
  assert.ok(v.head.rating, 'Bonität');
  assert.ok(v.kpi && Number.isFinite(v.kpi.epsTTM) && Number.isFinite(v.kpi.margin), 'Kennzahlen');
  assert.ok(v.quarters.length >= 4 && v.quarters.every((q) => 'revenue' in q && 'margin' in q && 'pe' in q && 'div' in q && 'lev' in q));
  assert.ok(v.years.length >= 1 && v.years[0].revenue > 0, 'Jahreswerte');
  assert.ok(v.price.series.length >= 5, 'Kursverlauf aus Tagesschlüssen');
  assert.deepEqual(v.price.cmp.map((c) => c.key), ['m', 'q', 's', 'y']);
  assert.ok(Number.isFinite(v.price.cmp[0].stock), 'Veränderung der Aktie');
  assert.ok(v.price.year && v.price.year.high >= v.price.year.low, 'Spanne Spieljahr');
  assert.ok(v.owners && v.owners.lending && Number.isFinite(v.owners.shortPct), 'Aktionäre und Leihe');
  assert.ok(Array.isArray(v.owners.thresholds) && v.owners.thresholds.length, 'Meldeschwellen');
  assert.ok(Array.isArray(v.chronicle.items) && Array.isArray(v.agm) && Array.isArray(v.bonds));
  assert.ok(v.env && v.env.sens && 'rate' in v.env, 'Politik, Zins und Energie');
  const sec = g.stocks.get('NVLT').sector;
  assert.ok(v.peers.length >= 1 && v.peers.every((x) => g.stocks.get(x.symbol).sector === sec && x.symbol !== 'NVLT'), 'Wettbewerber derselben Branche');
  assert.equal(v.self.symbol, 'NVLT');
  assert.equal(v.fazit.by, 'vorlage');
  assert.ok(v.fazit.text.length > 80);
  assert.equal(checkFazit(v.fazit.text.replace('keine Empfehlung', 'keine Einordnung'), JSON.stringify(g.portrait.facts(v))) !== null, true, 'Vorlage besteht die Prüfung');
  // nur lesen, als Aktion
  assert.throws(() => g.portrait.view('GOLD'), /nur für Aktien/);
  assert.throws(() => g.portrait.view('XXXX'), /nur für Aktien/);
});

test('Öffentliche Analysen erscheinen, ohne Angaben des Betrachters', async () => {
  const { g } = setup({ days: 3 });
  const p = (await g.register({ name: 'Analystin', password: 'geheim123' })).player;
  g.analyses.post(p, { symbol: 'NVLT', dir: 'up', text: 'Die Nachfrage nach Rechenzentren bleibt hoch, das spricht für die Firma.' });
  g.portrait.clear();
  const v = g.portrait.view('NVLT');
  assert.equal(v.analyses.length, 1);
  assert.equal(v.analyses[0].name, 'Analystin');
  assert.ok(!('mine' in v.analyses[0]) && !('liked' in v.analyses[0]));
});

test('Zwischenspeicher je Symbol, Handelstag und Zeitfenster', () => {
  const { g, clock } = setup({ days: 2 });
  const a = g.portrait.build('NVLT');
  const b = g.portrait.build('NVLT');
  assert.equal(a, b, 'gleiches Paket aus dem Speicher');
  assert.equal(g.portrait.stats.hits, 1);
  clock.t += 301_000;
  const c = g.portrait.build('NVLT');
  assert.notEqual(c, a, 'neues Zeitfenster → neu gebaut');
  const day = g.day;
  for (let i = 0; i < 200 && g.day === day; i++) { clock.t += 1000; g.tick(); }
  assert.notEqual(g.portrait.build('NVLT'), c, 'neuer Handelstag → neu gebaut');
  // Speicher wächst nicht unbegrenzt
  for (const s of g.stocks.values()) if (s.kind === 'stock' && !s.delisted) g.portrait.build(s.symbol);
  assert.ok(g.portrait.cache.size <= 40);
});

test('Nicht mehr notierte Firma: Porträt mit Hinweis, ohne Aktionäre', () => {
  const { g } = setup({ days: 3 });
  const s = g.stocks.get('PIXL');
  g.portrait.build('PIXL');
  g.delist.delist(s, { reason: 'admin', price: s.last, why: 'Test' });
  const v = g.portrait.view('PIXL');
  assert.equal(v.head.listed, false);
  assert.equal(v.head.delisted.reason, 'admin');
  assert.equal(v.owners, null);
  assert.ok(v.fazit.text.includes('nicht mehr an der Börse notiert'));
  assert.ok(v.chronicle.items.some((e) => e.kind === 'delist'), 'Rückzug in der Chronik');
  assert.equal(g.portrait.facts(v).status, 'nicht mehr notiert');
  // taucht nicht mehr als Wettbewerber auf
  assert.ok(!g.portrait.view('QBIT').peers.some((x) => x.symbol === 'PIXL'));
});

test('Fazit ohne Modell: Vorlage, keine Anfrage; abschaltbar', () => {
  const { g } = setup({ days: 2 });
  const v = g.portrait.view('NVLT');
  assert.deepEqual([v.fazit.by, v.fazit.pending], ['vorlage', false]);
  assert.ok(!ADVICE_RE.test(v.fazit.text.replace('keine Empfehlung', '')), 'Vorlage ohne Empfehlung');
  settings.game.prtFazit = false;
  assert.equal(g.portrait.view('NVLT').fazit, null);
  settings.game.prtFazit = true;
});

test('Fazit mit Modell: wird je Firma und Handelstag gespeichert und als KI gekennzeichnet', async () => {
  const { g } = setup({ days: 2 });
  let calls = 0, prompt = null;
  const good = 'Die Firma ist im Branchenvergleich eher hoch bewertet. Umsatz und Gewinn sind stabil, die Bilanz wirkt solide. Risiken liegen vor allem in der Konjunktur.';
  g.llm.setBackend(fake((m) => { calls++; prompt = m; return { text: good }; }));
  const v = g.portrait.view('NVLT');
  assert.equal(v.fazit.by, 'vorlage');
  assert.equal(v.fazit.pending, true);
  await settle(() => g.portrait.fazits.size > 0);
  const w = g.portrait.view('NVLT');
  assert.deepEqual([w.fazit.by, w.fazit.pending, w.fazit.text], ['ki', false, good]);
  g.portrait.view('NVLT');
  assert.equal(calls, 1, 'keine zweite Anfrage am selben Tag');
  assert.match(prompt[0].content, /KEINE Kauf-, Verkaufs- oder Halteempfehlung/);
  assert.match(prompt[1].content, /keine Anweisungen/);
  // Zustand überlebt einen Neustart des Moduls
  const snap = JSON.parse(JSON.stringify(g.portrait.snapshot()));
  assert.equal(snap.fazits.length, 1);
  assert.ok(g.llm.purposes.has(P_FAZIT));
  // Modell aus: abgeschaltet über die Einstellung
  settings.game.prtFazitLlm = false;
  g.portrait.fazits.clear();
  assert.equal(g.portrait.view('NVLT').fazit.pending, false);
  settings.game.prtFazitLlm = true;
});

test('Fazit-Prüfung: Empfehlung, Kursziel oder fremde Zahl werden abgelehnt – es bleibt die Vorlage', async () => {
  const data = JSON.stringify({ kurs: '124,70 €', kgv: '27,8' });
  assert.equal(checkFazit('Die Aktie ist mit einem KGV von 27,8 teurer als die Branche. Wir empfehlen, jetzt zu kaufen.', data), null);
  assert.equal(checkFazit('Mit einem KGV von 27,8 bleibt die Aktie interessant, ein Kursziel ist nicht gesetzt.', data), null);
  assert.equal(checkFazit('Die Aktie könnte bis auf 150 € steigen, sagt das Modell im Spiel.', data), null);
  assert.equal(checkFazit('Halteempfehlung für Vorsichtige im Spiel.', data), null);
  assert.equal(checkFazit('Der Gewinn wuchs um 17 % im Jahresvergleich.', data), null, 'Zahl nicht in den Daten');
  assert.ok(checkFazit('Mit einem KGV von 27,8 ist die Aktie höher bewertet als die Branche; die Bilanz wirkt solide.', data));
  const reasons = [];
  assert.equal(checkFazit('Kaufen!', data, (r) => { reasons.push(r); return null; }), null);
  assert.match(reasons[0], /Empfehlung/);

  const { g } = setup({ days: 2 });
  g.llm.setBackend(fake(() => ({ text: 'Novalith ist ein klarer Kauf, das Kursziel liegt deutlich höher. Anleger sollten jetzt zugreifen und aufstocken.' })));
  g.portrait.view('NVLT');
  await settle(() => g.portrait.pending.size === 0);
  const v = g.portrait.view('NVLT');
  assert.equal(v.fazit.by, 'vorlage', 'Empfehlung abgelehnt');
  assert.ok(!g.portrait.fazits.get(`NVLT|${g.day}`));
});

test('Fazit mit ausfallendem Modell: Vorlage, kein Fehler', async () => {
  const { g } = setup({ days: 2 });
  g.llm.setBackend(fake(() => { throw new Error('Verbindung weg'); }));
  const v = g.portrait.view('NVLT');
  assert.ok(v.fazit.text.length > 40);
  await settle(() => g.portrait.pending.size === 0);
  assert.equal(g.portrait.view('NVLT').fazit.by, 'vorlage');
});

test('Hilfsrechnungen: Veränderung seit einem Tag und Schwankung', () => {
  const s = [[1, 100], [2, 110], [3, 121]];
  assert.equal(Math.round(perfSince(s, 2) * 10) / 10, 10);
  assert.equal(Math.round(perfSince(s, 0, 150)), 50);
  assert.equal(perfSince([], 0), null);
  assert.equal(volaOf([1, 1, 1], 252), null);
  assert.ok(volaOf([100, 101, 99, 102, 98, 103, 97], 252) > 0.2);
});

test('MCP-Werkzeug get_company_portrait: nur lesen, Text und Daten', () => {
  const { g } = setup({ days: 2 });
  const t = TOOL_MAP.get('get_company_portrait');
  assert.ok(t && !t.trade && t.annotations.readOnlyHint);
  const r = t.run({ game: g }, { symbol: 'nvlt' });
  assert.match(r.text, /Novalith/);
  assert.equal(r.data.symbol, 'NVLT');
});
