// Infomonitor: Zusatzseiten (eink/zusatzpages.js) – Karte von Wiborien (Sitze der Depot- und Merklistenwerte, eigene Firma,
// Wetter je Region, Rückfall ohne Region), Saisonkurve (Depot gegen WIBO-10 und Nachbarn, bester Wert, größter Rückgang),
// Clan & Freunde (nur eigene Unterhaltungen, Blockieren und Stummschaltung, nichts gilt als gelesen, Unterseiten) und
// Begriff des Tages (fest je Tag und Spieler, Beispiel am eigenen Depot). Hoch- und Querformat, kein Inhalt über der Fußzeile.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkzusatz-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { DEFAULT_PAGES, PAGE_PACE } = await import('./eink/devices.js');
const { withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES, PAGES } = await import('./eink/pages.js');
const { subCount, subModel, subSvg, SUB_PAGES } = await import('./eink/subpages.js');
const { QR_HASH, rememberBase, setViewPrefs } = await import('./eink/livepages.js');
const { LAND_PAGES } = await import('./eink/landpages.js');
const { ZUSATZ_IDS, TERM_LIST, maxDrop } = await import('./eink/zusatzpages.js');
const { rasterize, W } = await import('./eink/render.js');
const { hashStr, REGION_IDS, REGIONS } = await import('../public/js/art/geodata.js');
const { TERMS } = await import('../public/js/helptext.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const CTX = { index: 1, count: 4, battery: 80 };
const model = (g, p, id) => withNotes(g, p, id, CTX);
const text = (svg) => svg.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
/** nichts zwischen Inhalt und Fußzeile (y 727…749) links neben dem QR-Code */
function assertNoOverflow(svg, what) {
  const px = rasterize(svg);
  for (let y = 727; y < 749; y++) for (let x = 0; x < 380; x++) if (px[y * W + x] !== 3) assert.fail(`${what}: Inhalt bei x=${x}, y=${y}`);
}

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkzusatz-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), sendTo: () => {} });
  const p = (await g.register({ name: 'Annika', password: 'geheim123' })).player;
  const others = [];
  for (const n of ['Bertram', 'Clara', 'Dario', 'Elif']) others.push((await g.register({ name: n, password: 'geheim123' })).player);
  const syms = g.listed().filter((s) => s.kind === 'stock' && !s.firm);
  p.positions = {};
  syms.slice(0, 4).forEach((s, i) => { p.positions[s.symbol] = { qty: 40 + i * 10, avgCost: s.last }; });
  p.watch = syms.slice(4, 7).map((s) => s.symbol);
  p.trades = 30; p.inbox = [];
  others.forEach((o, i) => { o.trades = 30; o.inbox = []; o.cash = 80_000 + i * 20_000; });
  g.prog.refresh();
  rememberBase(p.id, 'https://wibosim.example.org');
  return { g, p, others, syms };
}

test('Seitenliste: vier Zusatzseiten zuschaltbar, nicht ab Werk, mit Takt, QR-Ziel und Querformat', () => {
  for (const id of ZUSATZ_IDS) {
    assert.ok(PAGE_IDS.includes(id), id);
    assert.ok(PAGES.find((x) => x.id === id)?.title, `${id} mit Titel für die Seitenwahl`);
    assert.ok(OPTIONAL_PAGES.includes(id), `${id} zuschaltbar`);
    assert.ok(!DEFAULT_PAGES.includes(id), `${id} nicht ab Werk`);
    assert.ok(PAGE_PACE[id], `${id} mit Takt`);
    assert.ok(QR_HASH[id], `${id} mit QR-Ziel`);
    assert.ok(LAND_PAGES.includes(id), `${id} im Querformat`);
  }
  assert.equal(SUB_PAGES.freunde.def, true);
  assert.equal(SUB_PAGES.begriff.def, true);
});

test('Karte: Depot-, Merklisten- und eigene Sitze mit Lage, Wetter je Region, alle sechs Regionen; Hoch- und Querformat', async () => {
  const { g, p, syms } = await setup();
  const m = model(g, p, 'karte');
  const d = m.data;
  assert.equal(d.regions.length, REGION_IDS.length);
  assert.deepEqual(d.regions.map((r) => r.name), REGION_IDS.map((k) => REGIONS[k].short), 'Regionsnamen aus geodata.js');
  assert.ok(d.regions.every((r) => r.wx && typeof r.wx.art === 'string' && Number.isInteger(r.wx.temp)), 'Wetter des Tages je Region');
  const depot = Object.keys(p.positions);
  assert.deepEqual(d.marks.filter((x) => x.kind === 'depot').map((x) => x.sym).sort(), [...depot].sort());
  assert.deepEqual(d.marks.filter((x) => x.kind === 'watch').map((x) => x.sym).sort(), [...p.watch].sort());
  assert.ok(d.marks.every((x) => Number.isInteger(x.x) && Number.isInteger(x.y) && x.x > 0 && x.x < 1000 && x.y > 0 && x.y < 760), 'Lage in Kartenkoordinaten');
  assert.equal(d.regions.reduce((a, r) => a + r.syms.length, 0), d.marks.length, 'jeder Sitz in genau einer Region');
  assert.ok(d.marks.findIndex((x) => x.kind === 'watch') > d.marks.findIndex((x) => x.kind === 'depot'), 'Depot vor Merkliste (Beschriftung)');
  const svg = pageSvg(m, '10:00');
  const t = text(svg);
  for (const r of d.regions) assert.ok(t.includes(r.name), `Region ${r.name} im Bild`);
  assert.match(t, /Depot 4/);
  assertNoOverflow(svg, 'Karte');
  // Wert, der im Depot und auf der Merkliste steht: als Depot gezählt, nur einmal
  p.watch.push(depot[0]);
  assert.equal(model(g, p, 'karte').data.marks.filter((x) => x.sym === depot[0]).length, 1);
  assert.equal(model(g, p, 'karte').data.marks.find((x) => x.sym === depot[0]).kind, 'depot');
  // stabil: gleiches Modell bei gleichem Stand
  assert.deepEqual(model(g, p, 'karte').data, model(g, p, 'karte').data);
  // eigene Firma: Raute und Kürzel
  p.xp = 50_000; p.firmEarly = true; p.cash = 400_000;
  g.firm.found(p, { name: 'Nordlicht Werke', legal: 'AG', sector: 'tech', hq: g.firm.hqs[0], desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 40_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } });
  const own = g.firm.firmOf(p.id).symbol;
  const d2 = model(g, p, 'karte').data;
  assert.equal(d2.own?.sym, own);
  assert.equal(d2.marks[0].kind, 'own', 'eigene Firma zuerst');
  assert.match(text(pageSvg(model(g, p, 'karte'), '10:00')), new RegExp(`Firma ${own}`));
  // Querformat
  setViewPrefs(g, p, { land: 'links' });
  const lm = model(g, p, 'karte');
  assert.equal(lm.land, 'links');
  assert.match(text(pageSvg(lm, '10:00')), /Hauptstadtregion|Nordhafen/);
  // Sitz ohne bekannte Region: Beschriftungspunkt der Hauptstadtregion statt Fehler
  setViewPrefs(g, p, { land: 'aus' });
  const s0 = syms[0];
  const hq = s0.hq;
  s0.hq = 'Unbekannter Ort';
  assert.ok(model(g, p, 'karte').data.marks.some((x) => x.sym === s0.symbol), 'Sitz bleibt auf der Karte');
  s0.hq = hq;
});

test('Saisonkurve: Depot gegen WIBO-10 und Nachbarn, Platz, bester Wert, größter Rückgang; Querformat', async () => {
  const { g, p, others } = await setup();
  const start = g.cfg.startCash, N = 12;
  g.review.state = { n: g.season.n, d0: 0, i0: 1000, pts: Array.from({ length: N }, (_, i) => ({ d: i + 1, v: 1000 + i * 5 })) };
  const track = (f) => ({ n: g.season.n, pts: Array.from({ length: N }, (_, i) => ({ d: i + 1, e: start * f(i), r: null })) });
  p.seasonTrack = track((i) => (i === 5 ? 1.2 : 1 + i * 0.01));
  others.forEach((o, k) => { o.seasonTrack = track((i) => 1 + i * 0.004 * k); });
  g.day = N;
  g.prog.refresh();
  const m = model(g, p, 'saison');
  const d = m.data;
  const rk = g.prog.rankOf(p.id);
  assert.equal(d.rank, rk.rank);
  assert.equal(d.of, rk.of);
  const keys = d.lines.map((l) => l.key);
  assert.ok(keys.includes('me') && keys.includes('idx'), 'eigene Linie und WIBO-10');
  if (rk.rank > 1) assert.ok(keys.includes('above'), 'Spieler über mir');
  if (rk.rank < rk.of) assert.ok(keys.includes('below'), 'Spieler unter mir');
  const me = d.lines.find((l) => l.key === 'me');
  assert.equal(me.pts[0][1], start, 'Start beim Startkapital');
  assert.equal(d.lines.find((l) => l.key === 'idx').pts[0][1], start, 'WIBO-10 auf das Startkapital umgerechnet');
  assert.equal(d.best, Math.round(start * 1.2), 'bester Wert');
  assert.ok(d.drop < -10, `größter Rückgang nach dem Höchststand (${d.drop})`);
  assert.ok(d.lines.every((l) => l.pts.length <= 60 && l.pts.every(([t, v]) => Number.isInteger(t) && Number.isInteger(v))), 'gerundet und ausgedünnt');
  const svg = pageSvg(m, '10:00');
  const t = text(svg);
  assert.match(t, /WIBO-10/);
  assert.match(t, / Du /, 'Linien am Ende beschriftet (keine eigene Zeichenerklärung mehr)');
  assert.doesNotMatch(t, /Dein Depot/);
  assert.match(t, new RegExp(`Platz ${rk.rank} von ${rk.of}`));
  assert.ok(/stroke-dasharray/.test(svg), 'Linien nach Strichart');
  assertNoOverflow(svg, 'Saisonkurve');
  setViewPrefs(g, p, { land: 'rechts' });
  assert.match(text(pageSvg(model(g, p, 'saison'), '10:00')), /Bester Wert|BESTER WERT/i);
  // Neuling ohne Verlauf und Platz: Hinweis statt Fehler
  const e = (await g.register({ name: 'Neuling', password: 'geheim123' })).player;
  e.trades = 0;
  const em = model(g, e, 'saison');
  assert.equal(em.data.rank, null);
  assert.match(text(pageSvg(em, '10:00')), /bis zur Wertung/);
});

test('maxDrop: größter Rückgang vom bisherigen Höchststand', () => {
  assert.equal(maxDrop([100, 120, 90, 130]), -25);
  assert.equal(maxDrop([100, 101, 102]), 0);
  assert.equal(maxDrop([]), 0);
});

test('Clan & Freunde: eigene Pinnwand und Nachrichten, ohne Blockierte, Gesperrte und Stummgeschaltete; nichts gilt als gelesen', async () => {
  const { g, p, others } = await setup();
  const [b, c, dd, e] = others;
  let m = model(g, p, 'freunde');
  assert.equal(m.data.wall, null);
  assert.match(text(pageSvg(m, '10:00')), /Kein Clan/);
  assert.match(text(pageSvg(m, '10:00')), /Keine Nachrichten/);
  g.clubs.create(p, { name: 'Die Kursfüchse', tag: 'FUX' });
  const cid = g.clubs.clubOf(p.id).id;
  for (const o of [b, c]) g.clubs.join(o, cid);
  const now = Date.now();
  g.store.addComment({ target: `clan:${cid}`, ts: now - 3000, player: b.id, name: b.name, text: 'Heute stehen die Zinsen an.' });
  g.store.addComment({ target: `clan:${cid}`, ts: now - 2000, player: c.id, name: c.name, text: 'Wochenziel: zwei Prozent über dem Index!' });
  const conv = (x, y) => [x.id, y.id].sort().join('|');
  const dm = (from, to, t, ago) => g.store.addDm({ conv: conv(from, to), ts: now - ago, sender: from.id, recipient: to.id, text: t });
  dm(b, p, 'Hast du die Zahlen gesehen?', 5000);
  dm(dd, p, 'Lust auf ein Battle?', 4000);
  dm(b, c, 'Geheime Nachricht unter zwei anderen Spielern', 3000);
  m = model(g, p, 'freunde');
  const d = m.data;
  assert.equal(d.wall.tag, 'FUX');
  assert.deepEqual(d.wall.posts.map((x) => x.who), ['Clara', 'Bertram'], 'neueste zuerst');
  assert.deepEqual(d.dms.map((x) => x.with).sort(), ['Bertram', 'Dario']);
  assert.ok(d.dms.every((x) => x.unread), 'ungelesen markiert');
  const t = text(pageSvg(m, '10:00'));
  assert.match(t, /Heute stehen die Zinsen an/);
  assert.match(t, /Lust auf ein Battle/);
  assert.doesNotMatch(t, /Geheime Nachricht/, 'nur eigene Unterhaltungen');
  assertNoOverflow(pageSvg(m, '10:00'), 'Clan & Freunde');
  // nichts gilt durch die Anzeige als gelesen
  assert.equal(p.dm?.[b.id]?.read, undefined);
  assert.equal(g.msgs.unread(p), 2);
  // Unterseiten: Pinnwand, dann je Unterhaltung; auch dort nichts gelesen
  const n = subCount(p, m);
  assert.equal(n, 3);
  const s1 = subModel(g, p, m, 1, CTX);
  assert.equal(s1.data.kind, 'wall');
  const s2 = subModel(g, p, m, 2, CTX);
  assert.equal(s2.data.kind, 'dm');
  assert.match(text(subSvg(s2, '10:00', pageSvg)), /Nachrichten mit/i);
  assert.equal(g.msgs.unread(p), 2);
  // Blockieren, Stummschalten, Sperren, Archivieren
  p.blocks = [dd.id];
  c.mutedUntil = Date.now() + 3600_000;
  m = model(g, p, 'freunde');
  assert.deepEqual(m.data.dms.map((x) => x.with), ['Bertram'], 'blockiert: Unterhaltung fehlt');
  assert.deepEqual(m.data.wall.posts.map((x) => x.who), ['Bertram'], 'stummgeschaltet: Beitrag fehlt');
  b.banned = true;
  m = model(g, p, 'freunde');
  assert.equal(m.data.dms.length, 0, 'gesperrt: Unterhaltung fehlt');
  assert.equal(m.data.wall.posts.length, 0);
  b.banned = false; p.blocks = []; c.mutedUntil = 0;
  g.msgs.act(p, ['Dario'], 'archive');
  assert.deepEqual(model(g, p, 'freunde').data.dms.map((x) => x.with), ['Bertram'], 'archiviert: fehlt');
  // eigene Nachricht: „Du:“ vor dem Auszug
  dm(p, e, 'Bis morgen!', 1000);
  const dme = model(g, p, 'freunde').data.dms.find((x) => x.with === 'Elif');
  assert.equal(dme.mine, true);
  assert.equal(dme.unread, false);
  // Querformat
  setViewPrefs(g, p, { land: 'links' });
  assert.match(text(pageSvg(model(g, p, 'freunde'), '10:00')), /NACHRICHTEN/);
});

test('Begriff des Tages: fest je Tag und Spieler, Glossarbegriff, Beispiel am eigenen Depot, Unterseiten', async () => {
  const { g, p, others } = await setup();
  assert.ok(TERM_LIST.length >= 30, 'genug Begriffe im Glossar');
  assert.ok(TERM_LIST.every((t) => Object.hasOwn(TERMS, t)));
  const m1 = model(g, p, 'begriff');
  assert.ok(Object.hasOwn(TERMS, m1.data.term));
  assert.deepEqual(model(g, p, 'begriff').data, m1.data, 'gleicher Tag: gleicher Begriff');
  g.day += 1;
  assert.notEqual(model(g, p, 'begriff').data.term, m1.data.term, 'nächster Tag: anderer Begriff');
  // Tag wählen, an dem das KGV dran ist: Beispiel aus dem eigenen Depot
  const N = TERM_LIST.length, k = TERM_LIST.indexOf('KGV');
  assert.ok(k >= 0);
  g.day = (((k - (hashStr(`begriff|${p.id}`) % N)) % N) + N) % N + N;
  const sym = Object.keys(p.positions).find((s) => { const f = g.stocks.get(s).fund; return f?.quarters?.length >= 4 && f.quarters.slice(-4).reduce((a, q) => a + q.eps, 0) > 0; });
  const m = model(g, p, 'begriff');
  assert.equal(m.data.term, 'KGV');
  if (sym) {
    assert.equal(m.data.example.own, true, 'Beispiel am eigenen Depot');
    assert.match(m.data.example.text, /KGV/);
    assert.match(text(pageSvg(m, '10:00')), /AN DEINEM DEPOT/);
  }
  // ohne Depot: Beispiel aus dem Glossar
  const om = model(g, others[0], 'begriff');
  if (om.data.example) assert.equal(typeof om.data.example.text, 'string');
  const svg = pageSvg(m, '10:00');
  assert.match(text(svg), /KGV/);
  assertNoOverflow(svg, 'Begriff des Tages');
  // Unterseiten: ausführlich bzw. verwandte Begriffe
  const n = subCount(p, m);
  assert.ok(n >= 1 && n <= 3, `Unterseiten ${n}`);
  for (let i = 1; i <= n; i++) {
    const sm = subModel(g, p, m, i, CTX);
    assert.ok(sm && sm.data.own === 'begriff');
    assertNoOverflow(subSvg(sm, '10:00', pageSvg), `Begriff Unterseite ${i}`);
  }
  // abgeschaltete Unterseiten
  p.eink = { ...(p.eink ?? {}), subs: { begriff: false } };
  assert.equal(subCount(p, model(g, p, 'begriff')), 0);
  setViewPrefs(g, p, { land: 'rechts' });
  assert.match(text(pageSvg(model(g, p, 'begriff'), '10:00')), /KGV/);
});
