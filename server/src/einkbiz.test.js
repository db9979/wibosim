// Infomonitor: Seiten Börsennachrichten (boersennews) und Chefbüro (chef). Seitenliste und Takt, Auswahl und Reihenfolge der
// Meldungen (eigene Werte zuerst, echte Feeds nur mit Wirkung und Region), Modelle mit leeren und vollen Daten, Chefbüro nur mit Firma sichtbar,
// stabiler Hash und kein Inhalt über der Fußzeile (auch mit Meldungsband und QR-Code).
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
const { material, DEFAULT_PAGES, PAGE_PACE } = await import('./eink/devices.js');
const { buildModel, withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES } = await import('./eink/pages.js');
const { subCount, subModel, subSvg } = await import('./eink/subpages.js');
const { decisions } = await import('../public/js/firmchoice.js');
const { visiblePages, pageVisible, rememberBase, QR_HASH, CONDITIONAL_PAGES } = await import('./eink/livepages.js');
const { BIZ_PAGE_IDS, marketRelevant } = await import('./eink/bizpages.js');
const { rasterize, W } = await import('./eink/render.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const H = 3_600_000;
const FOUND = { name: 'Nordlicht Werke', legal: 'AG', sector: 'tech', hq: 'Kutterbrück', desc: 'Wir bauen sparsame Steuerchips für Wärmepumpen in Wiborien.', capital: 40_000, levers: { price: 'premium', invest: 'normal', focus: 'ausgewogen', debt: 'niedrig' } };

async function setup() {
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkbiz-'))), sendTo: () => {} });
  const p = (await g.register({ name: 'Chefin', password: 'geheim123' })).player;
  const e = (await g.register({ name: 'Neuling', password: 'geheim123' })).player;
  p.xp = 3000; e.xp = 0; p.cash = 200_000;
  p.inbox = []; e.inbox = [];
  const syms = g.listed().filter((s) => s.kind === 'stock').slice(0, 8);
  p.positions = { [syms[0].symbol]: { qty: 100, avgCost: syms[0].last } };
  p.watch = [syms[1].symbol];
  return { g, p, e, syms };
}
const day = (g, n = 1) => { for (let i = 0; i < n; i++) { g.day += 1; g.econ.newDay(); g.ipo.newDay(); g.firm.newDay(); } };
const long = 'mit einer ausgesprochen langen Überschrift, die auf dem kleinen Bildschirm sicher umbrechen und gekürzt werden muss';
function fillNews(g, syms, now) {
  g.news = [
    { id: 'n-real', title: 'Echte Meldung aus einem Feed', source: 'Feed', real: true, sentiment: 0.9, sectors: [], ts: now - 0.5 * H, analysis: { region: 'usa', home: 0.35, topics: { growth: 0.4 } } },
    { id: 'n-real-leer', title: 'Echte Meldung ohne Wirkung', source: 'Feed', real: true, sentiment: 0.1, sectors: [], ts: now - 0.55 * H, analysis: { region: 'asien', home: 0.35, topics: {} } },
    { id: 'admin-1', title: 'Hinweis der Redaktion', source: 'Redaktion (Admin)', real: false, sentiment: 0, sectors: [], ts: now - 0.6 * H },
    { id: 'firm-x', title: 'Handelsregister: neue Firma eingetragen', source: 'Handelsregister', real: false, sentiment: 0, sectors: [], ts: now - 0.7 * H },
    { id: 'cb-1', title: `Zentralbank Wiborien hebt den Leitzins an ${long}`, source: 'Zentralbank', real: false, sentiment: -0.9, sectors: [], ts: now - 1 * H, analysis: { topics: { rates: 0.8 } } },
    { id: 'earn-w', title: `${syms[1].name} übertrifft Erwartungen ${long}`, source: 'Unternehmensmeldung', real: false, sentiment: 0.2, sectors: [syms[1].sector], symbol: syms[1].symbol, affected: [syms[1].symbol], ts: now - 2 * H },
    { id: 'corp-adhoc-1', title: `${syms[0].name}: Prognose angehoben ${long}`, source: 'Ad-hoc-Meldung', real: false, sentiment: 0.3, sectors: [syms[0].sector], symbol: syms[0].symbol, affected: [syms[0].symbol, syms[2].symbol, syms[3].symbol], ts: now - 3 * H },
    { id: 'old', title: 'Uralte Meldung', source: 'Statistikamt', real: false, sentiment: 0.5, sectors: [], ts: now - 30 * H },
    ...[4, 5, 6, 7].map((i) => ({ id: `warn-${i}`, title: `Gewinnwarnung: ${syms[i].name} ${long}`, source: 'Unternehmensmeldung', real: false, sentiment: -0.4, sectors: [syms[i].sector], symbol: syms[i].symbol, affected: [syms[i].symbol], ts: now - (4 + i) * H })),
  ];
}
/** kein Inhalt zwischen Seiteninhalt und Fußzeile (y 727…748), links vom QR-Code */
function assertNoOverflow(svg, what) {
  const px = rasterize(svg);
  for (let y = 727; y < 749; y++) for (let x = 0; x < 380; x++) if (px[y * W + x] !== 3) assert.fail(`${what}: Inhalt bei x=${x}, y=${y}`);
}

test('Seitenliste: Börsennachrichten und Chefbüro – zuschaltbar, Takt mittel, QR-Ziele', () => {
  for (const id of BIZ_PAGE_IDS) {
    assert.ok(PAGE_IDS.includes(id), id);
    assert.ok(OPTIONAL_PAGES.includes(id), `${id} zuschaltbar`);
    assert.ok(!DEFAULT_PAGES.includes(id), `${id} nicht ab Werk`);
    assert.equal(PAGE_PACE[id], 'mittel');
  }
  assert.equal(QR_HASH.boersennews, 'news');
  assert.equal(QR_HASH.chef, 'gruender');
  assert.ok(CONDITIONAL_PAGES.includes('chef'));
  assert.ok(!CONDITIONAL_PAGES.includes('boersennews'));
});

test('Börsennachrichten: leer – Marktlage, keine Meldungen, Bild passt', async () => {
  const { g, e } = await setup();
  g.news = [];
  const now = Date.now();
  const m = buildModel(g, e, 'boersennews', { now });
  assert.equal(m.head, 'Börsennachrichten');
  assert.deepEqual(m.data.items, []);
  assert.equal(m.data.total, 0);
  assert.equal(m.data.pos, 0);
  assert.equal(m.data.neg, 0);
  assert.ok(Number.isFinite(m.data.idx?.value));
  assertNoOverflow(pageSvg(m, '10:00'), 'leer');
});

test('Börsennachrichten: nur börsenrelevant, eigene Werte zuerst, dann Wirkung, Kürzel mit Reaktion', async () => {
  const { g, p, syms } = await setup();
  const now = new Date().setUTCHours(11, 0, 0, 0);   // feste Tageszeit: „Meldungen heute“ hängt sonst an der Uhrzeit des Testlaufs (kurz nach Mitternacht leer)
  fillNews(g, syms, now);
  assert.equal(marketRelevant(g, g.news[0]), true, 'echte Feeds mit Wirkung auf Wiborien');
  assert.equal(marketRelevant(g, g.news[1]), false, 'echte Feeds ohne spürbare Wirkung nicht');
  assert.equal(marketRelevant(g, g.news[2]), false, 'Redaktion nie');
  assert.equal(marketRelevant(g, g.news[3]), false, 'Handelsregister ohne Wirkung nicht');
  const d = buildModel(g, p, 'boersennews', { now }).data;
  assert.equal(d.total, 8, 'mit der echten Meldung mit Wirkung; ohne Feed ohne Wirkung, Redaktion, Register und ohne die Meldung von vor 30 Stunden');
  assert.equal(d.items[0].mark, 'Depot');
  assert.equal(d.items[0].tag, 'Ad-hoc');
  assert.equal(d.items[0].syms[0].sym, syms[0].symbol, 'Depotwert zuerst');
  assert.ok(d.items[0].syms.length <= 3);
  assert.ok(d.items[0].syms.every((x) => x.ch === null || Number.isFinite(x.ch)));
  assert.equal(d.items[1].mark, 'Merkliste');
  assert.equal(d.items[2].tag, 'Zinsen', 'danach die stärkste Wirkung');
  assert.match(d.items[2].effect, /Stimmung negativ \(stark\) · Zinsen steigen/);
  assert.ok(!d.items.some((x) => /Redaktion|Uralte|ohne Wirkung/.test(x.title)), 'Redaktion, Altes und echte Meldungen ohne Wirkung fallen weg');
  const real = d.items.find((x) => /Echte Meldung aus/.test(x.title));
  assert.ok(real, 'echte Meldung mit Wirkung erscheint');
  assert.equal(real.tag, 'Übersee');   // Regionen ohne echte Länder (wibonews.js)
  assert.match(real.effect, /Weltkonjunktur besser/);
  assert.match(real.effect, /Wirkung auf Wiborien 35 %/);
  assert.ok(d.pos >= 2 && d.neg >= 1);
  // Hash stabil: gleiche Daten, spätere Uhrzeit
  assert.equal(JSON.stringify(buildModel(g, p, 'boersennews', { now: now + 5 * 60_000 }).data), JSON.stringify(d));
  // Kursbewegung unter 0,1 Prozentpunkten ist unwesentlich, eine neue Meldung wesentlich
  const a = buildModel(g, p, 'boersennews', { now });
  const b = structuredClone(a);
  b.data.idx.change += 0.05;
  assert.equal(material(a, b), false);
  g.news.unshift({ id: 'neu', title: 'Neue Meldung zur Konjunktur', source: 'Statistikamt', real: false, sentiment: 0.4, sectors: [], ts: now });
  assert.equal(material(a, buildModel(g, p, 'boersennews', { now })), true);
});

test('Börsennachrichten: volle Seite ragt nicht über die Fußzeile – auch mit Band und QR-Code', async () => {
  const { g, p, syms } = await setup();
  const now = Date.now();
  fillNews(g, syms, now);
  const m = buildModel(g, p, 'boersennews', { now, index: 2, count: 9, battery: 80 });
  assertNoOverflow(pageSvg(m, '10:00'), 'voll');
  rememberBase(p.id, 'https://wibosim.example.org');
  const q = withNotes(g, p, 'boersennews', { now, index: 2, count: 9, battery: 80 });
  assert.ok(q.foot.qr?.endsWith('/#news'));
  q.band = { id: 'x', when: '10:12', tag: 'Ad-hoc', title: `Ad-hoc: Großauftrag ${long}`, text: '', more: 2 };
  assertNoOverflow(pageSvg(q, '10:00'), 'voll mit Band und QR');
});

test('Chefbüro: ohne Firma – Voraussetzung aus dem Spiel, auf dem Gerät ausgeblendet', async () => {
  const { g, e } = await setup();
  const d = buildModel(g, e, 'chef', {}).data;
  assert.equal(d.firm, null);
  assert.equal(d.none.level, 8, 'Gründen ab Stufe 8 (unlocks.js)');
  assert.match(d.none.cap, /Startkapital mindestens 25\.000 €/);
  assert.equal(pageVisible(g, e, 'chef'), false);
  assert.deepEqual(visiblePages(g, e, ['chef', 'markt']), ['markt']);
  assert.deepEqual(visiblePages(g, e, ['chef']), ['markt'], 'nie leer');
  assertNoOverflow(pageSvg(buildModel(g, e, 'chef', {}), '10:00'), 'ohne Firma');
});

test('Chefbüro: mit Firma – Kennzahlen nur aus dem Spiel, Projekte, Termine, sichtbar, kein Überlauf', async () => {
  const { g, p } = await setup();
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id);
  assert.equal(pageVisible(g, p, 'chef'), true);
  assert.deepEqual(visiblePages(g, p, ['chef', 'markt']), ['chef', 'markt']);
  // frisch gegründet: noch keine Quartalszahlen → kein Verlauf, das Ergebnis ist „noch offen“
  let f = buildModel(g, p, 'chef', {}).data.firm;
  assert.equal(f.name, pf.name);
  assert.equal(f.status, 'Start-up');
  assert.equal(f.role, 'Gründer');
  assert.deepEqual(f.quarters, []);
  assert.match(pageSvg(buildModel(g, p, 'chef', {}), '10:00'), /noch offen/);
  const q = Number(g.cfg.quarterDays) || 63;
  day(g, q);
  try { g.firm.project(p, { op: 'start', size: 'mittel', budget: 'normal' }); } catch { /* Projekte ggf. abgeschaltet */ }
  const m = buildModel(g, p, 'chef', { index: 1, count: 3, battery: 60 });
  f = m.data.firm;
  assert.ok(f.quarters.length >= 1 && f.quarters.at(-1).rev > 0, 'Umsatz der Quartalszahlen in €');
  assert.ok(Number.isFinite(f.quote.value) && Number.isFinite(f.quote.ret) && f.quote.own === 100);
  const svg = pageSvg(m, '10:00');
  for (const t of ['Dein Anteil im Depot', 'Ergebnis Q', 'Kasse', 'Firmenwert']) assert.ok(svg.includes(t), t);
  // Unterseiten: Termine & Projekte, Zahlen & Team
  assert.equal(subCount(p, m), 2);
  const [u1, u2] = [1, 2].map((k) => subModel(g, p, m, k, {}));
  assert.ok(u2.data.facts.length >= 4 && u2.data.facts.every((t) => t.v && t.v !== '–'), 'keine leeren Kennzahlen');
  for (const u of [u1, u2]) assertNoOverflow(subSvg(u, '10:00', pageSvg), `Unterseite ${u.data.t}`);
  if (pf.projects?.length) {
    assert.ok(u1.data.projects.length >= 1);
    assert.ok(u1.data.projects[0].frac >= 0 && u1.data.projects[0].frac <= 1);
  }
  assert.ok(f.dates.length + f.rest.length + (f.decide ? 1 : 0) >= 1, 'Termine aus „Meine Firma“');
  // dieselbe dringendste Entscheidung wie in der Übersicht der eigenen Firma
  const own = decisions(g.firm.view(p).firm);
  assert.equal(f.decide?.key, own[0]?.key);
  assert.equal(f.rest.length, Math.min(6, own.slice(1).filter((x) => x.level !== 'idea').length));
  assert.equal(JSON.stringify(buildModel(g, p, 'chef', { index: 1, count: 3, battery: 60 }).data), JSON.stringify(m.data), 'Hash stabil');
  assertNoOverflow(pageSvg(m, '10:00'), 'Firma');
  rememberBase(p.id, 'https://wibosim.example.org');
  const w = withNotes(g, p, 'chef', { index: 1, count: 3, battery: 60 });
  assert.ok(w.foot.qr?.endsWith('/#gruender'));
  w.band = { id: 'x', when: '10:12', tag: 'Frist', title: `Vorstandssitzung ${long}`, text: '', more: 0 };
  // Krise: Warnkasten
  try { g.firm.adminCrisis(pf.id); } catch { /* ohne Krisen */ }
  if (pf.crisis) {
    const k = withNotes(g, p, 'chef', { index: 1, count: 3, battery: 60 });
    const c = [k.data.firm.decide, ...k.data.firm.rest].find((x) => x.key === 'crisis');
    assert.match(c.title, /^Krise/);
    if (c === k.data.firm.decide) { assert.ok(c.opts.length >= 2); assert.match(c.fall, /^Ohne Entscheidung gilt „/); }
    assert.ok(!k.data.firm.dates.some((x) => /^Krisenfrist/.test(x.title)), 'nicht noch einmal unter den Terminen');
    k.band = w.band;
    assertNoOverflow(pageSvg(k, '10:00'), 'Firma in der Krise mit Band und QR');
  }
  assertNoOverflow(pageSvg(w, '10:00'), 'Firma mit Band und QR');
});

test('Chefbüro: was als Entscheidung dasteht, steht nicht noch einmal als Termin da (Tarifrunde)', async () => {
  const { g, p } = await setup();
  g.firm.found(p, FOUND);
  const pf = g.firm.firmOf(p.id), info = g.firm.chefInfo.bind(g.firm), view = g.firm.decideView.bind(g.firm);
  const due = g.day + 2;
  g.firm.chefInfo = (...a) => ({ ...info(...a), cal: [{ day: due, in: 2, kind: 'tarif', title: 'Tarifrunde: Angebot fällig' }, { day: due, in: 2, kind: 'report', title: 'Quartalszahlen' }] });
  g.firm.decideView = (...a) => ({ ...view(...a), info: { day: g.day, todo: [{ id: 'tarif-1', level: 'warn', title: 'Tarifrunde: Gewerkschaft fordert 5 %', text: 'Ohne Antwort entscheidet eine Zwangsschlichtung.', due, area: 'personal/tarif', founder: true }] } });
  const f = buildModel(g, p, 'chef', {}).data.firm;
  assert.equal(f.decide.key, 'tarif-1');
  assert.deepEqual(f.dates.map((x) => x.title), ['Quartalszahlen']);
  assert.ok(pf);
});

test('Bedienung auf zwei Seiten: Tasten und Gesten & Tipps enden über Fußzeile und QR-Code', () => {
  for (const id of ['bedienung', 'gesten']) {
    assert.ok(OPTIONAL_PAGES.includes(id) && PAGE_IDS.includes(id), `${id} zuschaltbar`);
    assert.equal(PAGE_PACE[id], 'ruhig');
    assert.equal(QR_HASH[id], 'hilfe');
    const m = { id, head: 'Bedienung', data: { v: 1 }, foot: { battery: 80, count: 7, index: 2, qr: 'https://example.invalid/#hilfe' } };
    const svg = pageSvg(m, '10:00');
    assertNoOverflow(svg, id);
    // frei bis zum QR-Code (dessen Oberkante liegt bei etwa y 695): links davon kein Inhalt ab y 680
    const px = rasterize(svg);
    for (let y = 680; y < 744; y++) for (let x = 0; x < 400; x++) if (px[y * W + x] !== 3) assert.fail(`${id}: Inhalt bei x=${x}, y=${y}`);
  }
});
