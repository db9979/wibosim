// Infomonitor: Seiten Berichtssaison, Orders & Risiko, Kampagne & HV live (eink/eventpages.js). Seitenliste, bedingte
// Anzeige mit Hinweis in der Vorschau, Rendern voll und leer (kein Inhalt über der Fußzeile, auch mit Band und QR-Code),
// stabiler Hash, eigene Werte zuerst, Abstände zu Limit, Auslöser und Knock-out-Schwelle, Margin-Auslastung, Ereignis-Sprung
// bei Knock-out-Nähe und hoher Margin (je Alarm und Tag einmal, Schwellen einstellbar).
import { test, after } from 'node:test';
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
const { Devices, DEFAULT_PAGES, PAGE_PACE } = await import('./eink/devices.js');
const { buildModel, withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES } = await import('./eink/pages.js');
const { pageVisible, visiblePages, rememberBase, QR_HASH, CONDITIONAL_PAGES, qrLink } = await import('./eink/livepages.js');
const ev = await import('./eink/eventpages.js');
const { EVENT_PAGE_IDS, riskPrefs, setRiskPrefs, riskAlarms, seasonVisible, campaignVisible, RISK_DEFAULT } = ev;
const { dayChangePct } = await import('./offex.js');
const { rasterize, W } = await import('./eink/render.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
// feste Zeit: Mittwoch, 10:30 Ortszeit (weit weg von Mitternacht); im Turbo zählt ohnehin der Spieltag
const NOW = Date.UTC(2026, 11, 9, 9, 30);
const BAND = { id: 'x', when: '10:12', tag: 'Ad-hoc', title: 'Ad-hoc: Großauftrag mit einer ausgesprochen langen Überschrift, die umbrechen muss', text: '', more: 2 };

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkevent-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), sendTo: () => {} });
  const p = (await g.register({ name: 'Annika', password: 'geheim123' })).player;
  const e = (await g.register({ name: 'Neuling', password: 'geheim123' })).player;
  p.inbox = []; e.inbox = [];
  const npc = g.listed().filter((s) => s.kind === 'stock' && !s.firm && s.fund);
  // ruhige Ausgangslage: keine Zahlen in der Nähe
  for (const s of npc) {
    s.fund.nextEarningsDay = g.day + 30;
    for (const q of s.fund.quarters ?? []) q.day = Math.min(q.day ?? -40, g.day - 30);
  }
  g.market.date = '';   // kein Versatz nach Handelsschluss
  rememberBase(p.id, 'https://wibosim.example.org');
  return { g, p, e, npc };
}
/** kein Inhalt zwischen Seiteninhalt und Fußzeile (y 727…748), links vom QR-Code */
function assertNoOverflow(svg, what) {
  const px = rasterize(svg);
  for (let y = 727; y < 749; y++) for (let x = 0; x < 380; x++) if (px[y * W + x] !== 3) assert.fail(`${what}: Inhalt bei x=${x}, y=${y}`);
}
const svgText = (svg) => svg.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&');

/** Berichtssaison: a hat heute berichtet (Depot), b gestern (Merkliste), c heute (fremd), d und e morgen (d im Depot) */
function season(g, p, npc) {
  const [a, b, c, d, e2] = npc;
  const rep = (s, day, sur) => { s.fund.quarters.push({ label: 'Q3/2026', eps: 1, est: 1, surprise: sur, day }); };
  rep(a, g.day, 0.062); rep(b, g.day - 1, -0.081); rep(c, g.day, 0.21);
  d.fund.nextEarningsDay = g.day + 1; e2.fund.nextEarningsDay = g.day + 1;
  p.positions = { [a.symbol]: { qty: 10, avgCost: a.last }, [d.symbol]: { qty: 5, avgCost: d.last } };
  p.watch = [b.symbol];
  a.fund.gd = { ...(a.fund.gd ?? {}), day: g.day, st: 'angehoben', lo: 1, hi: 2 };
  g.npcCall.calls.unshift({ id: `call-${a.symbol}-${g.day}`, sym: a.symbol, name: a.name, day: g.day, quarter: 'Q3/2026',
    parts: [{ role: 'intro' }, { role: 'a', tone: 'souveraen' }, { role: 'a', tone: 'ausweichend' }, { role: 'a', tone: 'souveraen' }] });
  return { a, b, c, d, e2 };
}
/** Kampagne des Spielers (Weg Vorstand) und ein Bieterkampf um einen gehaltenen Wert */
function campaigns(g, p, npc) {
  const [, , , , , s1, s2, bidA, bidB] = npc;
  g.pAct.list.push({ id: 'pact-t1', sym: s1.symbol, name: s1.name, pid: p.id, pname: p.name, who: p.name, clan: null, demand: 'umbau', from: 'wachstum',
    status: 'aktiv', route: 'vorstand', routeDay: g.day, day: g.day, pledges: {}, lockQty: 1, startQty: 0 });
  p.positions = { ...(p.positions ?? {}), [s2.symbol]: { qty: 40, avgCost: s2.last } };
  g.corp.offers.push({ id: 'o1', target: s2.symbol, bidder: bidA.symbol, price: 50, premium: 0.2, p: 0.6, startDay: g.day, endDay: g.day + 4, tenders: {},
    rival: { bidder: bidB.symbol, price: 54, premium: 0.3, p: 0.7, knight: true, tenders: { [p.id]: 10 }, day: g.day, raiseDay: g.day + 2 } });
  return { s1, s2, bidA, bidB };
}

test('Seitenliste: drei neue Seiten zuschaltbar, nicht ab Werk; Takt, QR-Ziele, Berichtssaison und Kampagne bedingt', () => {
  assert.deepEqual(EVENT_PAGE_IDS, ['berichtssaison', 'orders', 'kampagne']);
  for (const id of EVENT_PAGE_IDS) {
    assert.ok(PAGE_IDS.includes(id), id);
    assert.ok(OPTIONAL_PAGES.includes(id), `${id} zuschaltbar`);
    assert.ok(!DEFAULT_PAGES.includes(id), `${id} nicht ab Werk`);
    assert.ok(['live', 'mittel', 'ruhig'].includes(PAGE_PACE[id]), `${id} Takt`);
    assert.ok(QR_HASH[id], `${id} QR-Ziel`);
  }
  assert.equal(PAGE_PACE.orders, 'live');
  assert.ok(CONDITIONAL_PAGES.includes('berichtssaison') && CONDITIONAL_PAGES.includes('kampagne'));
  assert.ok(!CONDITIONAL_PAGES.includes('orders'), 'Orders & Risiko immer sichtbar');
});

test('Alle drei Seiten: voll und leer, mit Band und QR – passt über die Fußzeile, Hash stabil', async () => {
  const { g, p, e, npc } = await setup();
  season(g, p, npc);
  campaigns(g, p, npc);
  g.derivs.positions = (acc) => (acc === p ? [
    { id: 'WH01', name: 'Turbo Long Wiborische Indexgruppe mit sehr langem Namen 12.345', kind: 'long', dist: 0.018, ko: 12345, value: 900, pnlPct: -12.4 },
    { id: 'WH02', name: 'Call WIBO-10 13.000', kind: 'call', daysLeft: 12, value: 400, pnlPct: 5 },
    { id: 'WH03', name: 'Turbo Short Gold 2.100', kind: 'short', dist: 0.12, ko: 2100, value: 300, pnlPct: 2 },
  ] : []);
  // im Turbo dauert ein Spieltag eine Minute: Zeitpunkt kurz nach Beginn des Spieltags, damit +20 s im selben Tag bleiben
  const t0 = g.clock.tradingDayStart(0, NOW) + 5_000;
  for (const id of EVENT_PAGE_IDS) {
    for (const [who, what] of [[p, 'voll'], [e, 'leer']]) {
      const m = buildModel(g, who, id, { now: t0, index: 2, count: 5, battery: 80 });
      assert.ok(m.head, `${id} Kopf`);
      assertNoOverflow(pageSvg(m, '10:00'), `${id} ${what}`);
      const again = buildModel(g, who, id, { now: t0 + 20_000, index: 2, count: 5, battery: 80 });
      assert.deepEqual(again.data, m.data, `${id} ${what}: gleiche Daten → gleiches Modell`);
    }
    const q = withNotes(g, p, id, { now: t0, index: 2, count: 5, battery: 80 });
    assert.ok(q.foot.qr, `${id} QR`);
    q.band = BAND;
    assertNoOverflow(pageSvg(q, '10:00'), `${id} mit Band und QR`);
  }
});

test('Berichtssaison: nur in der Woche der Zahlen sichtbar, sonst Hinweis; eigene Werte zuerst und markiert', async () => {
  const { g, p, npc } = await setup();
  assert.equal(seasonVisible(g, NOW), false);
  assert.deepEqual(visiblePages(g, p, ['markt', 'berichtssaison']), ['markt']);
  const off = buildModel(g, p, 'berichtssaison', { now: NOW });
  assert.equal(off.data.active, false);
  assert.match(svgText(pageSvg(off, '10:00')), /Gerade keine Berichtssaison/, 'Hinweis in der Vorschau');
  const { a, b, c, d, e2 } = season(g, p, npc);
  assert.equal(seasonVisible(g, NOW), true);
  assert.ok(pageVisible(g, p, 'berichtssaison'));
  const m = buildModel(g, p, 'berichtssaison', { now: NOW }).data;
  assert.equal(m.active, true);
  assert.deepEqual(m.today.map((x) => x.sym), [a.symbol, c.symbol].sort((x, y) => (x === a.symbol ? -1 : y === a.symbol ? 1 : x.localeCompare(y))), 'heute: eigener Wert zuerst');
  assert.equal(m.today[0].own, 'Depot');
  assert.equal(m.nextLabel, 'Morgen');
  assert.equal(m.nextList[0].sym, d.symbol, 'morgen: Depotwert zuerst');
  assert.ok(m.nextList.some((x) => x.sym === e2.symbol));
  // Berichte: Depot, Merkliste, fremd
  assert.deepEqual(m.rows.map((r) => r.sym), [a.symbol, b.symbol, c.symbol]);
  assert.deepEqual(m.rows.map((r) => r.own), ['Depot', 'Merkliste', '']);
  const ra = m.rows[0];
  assert.equal(ra.sur, 6.2);
  assert.equal(ra.guide, 'angehoben');
  assert.equal(ra.tone, 'souverän', 'häufigster Ton der Antworten');
  assert.equal(ra.when, 'heute');
  assert.deepEqual(ra.react, { ch: Math.round(dayChangePct(a) * 10) / 10, pre: false });
  assert.equal(m.rows[1].sur, -8.1);
  assert.equal(m.rows[1].when, 'Vortag');
  assert.equal(m.rows[1].guide, null, 'Prognose nur, wenn am Berichtstag gesetzt');
  const txt = svgText(pageSvg(buildModel(g, p, 'berichtssaison', { now: NOW }), '10:00'));
  assert.match(txt, /Prognose angehoben/);
  assert.match(txt, /Ton souverän/);
  assert.match(txt, /DEPOT/);
  assert.match(txt, /MERKLISTE/);
  // nach der Saison wieder weg
  g.day += 6;
  assert.equal(seasonVisible(g, NOW), false);
});

test('Orders & Risiko: Abstand zu Limit, Auslöser und Knock-out-Schwelle, Margin-Auslastung, heute ausgeführt', async () => {
  const { g, p, e } = await setup();
  const stocks = g.listed().filter((s) => s.kind === 'stock' && s.last > 0);
  const [s1, s2, s3] = stocks;
  s1.book.openOrdersOf = (id) => (id === p.id ? [{ type: 'limit', side: 'buy', price: Math.round(s1.last * 0.95 * 100) / 100, qty: 20, filled: 5 }] : []);
  g.ex.condOrders.push({ accountId: p.id, owner: p.id, symbol: s2.symbol, type: 'stop', side: 'sell', qty: 7, trigger: Math.round(s2.last * 0.98 * 100) / 100, dir: 'below' });
  // Leerverkauf mit hoher Auslastung: usage = maint × short / equity
  const short = 200 * s3.last;
  const maint = g.cfg.maintMargin;
  p.positions = { [s3.symbol]: { qty: -200, avgCost: s3.last } };
  p.cash = short + (maint * short) / 0.85;
  const t0 = NOW - 3_600_000;
  g.store.fillsSince = (owner) => (owner === p.id ? [
    { ts: t0, account: p.id, symbol: s1.symbol, side: 'buy', qty: 10, price: 10, kind: 'trade' },
    { ts: t0 + 30_000, account: p.id, symbol: s1.symbol, side: 'buy', qty: 10, price: 12, kind: 'trade' },
    { ts: t0 + 600_000, account: p.id, symbol: s2.symbol, side: 'sell', qty: 3, price: 20, kind: 'trade' },
    { ts: t0 + 700_000, account: p.id, symbol: '-', side: 'fee', qty: 0, price: 0, kind: 'fine' },
  ] : []);
  // echte Hebelprodukte: ein Turbo aus dem Angebot des Emittenten
  const turbo = [...g.derivs.products.values()].find((x) => x.kind === 'long' && x.status === 'active');
  assert.ok(turbo, 'Turbo im Angebot');
  p.derivs = { [turbo.id]: { qty: 10, avgCost: 1 } };
  const dist = g.derivs.quote(turbo).dist;
  const d = buildModel(g, p, 'orders', { now: NOW }).data;
  // Orders: nächste zuerst (Stopp −2 % vor Limit −5 %)
  assert.equal(d.orders.length, 2);
  assert.equal(d.orders[0].sym, s2.symbol);
  assert.equal(d.orders[0].kind, 'Stop-Loss Verkauf');
  assert.equal(d.orders[0].dist, Math.round((g.ex.condTrigger(g.ex.condOrders.at(-1)) / s2.last - 1) * 1000) / 10);
  assert.equal(d.orders[1].kind, 'Limit Kauf');
  assert.equal(d.orders[1].qty, 15, 'offene Stückzahl');
  assert.equal(d.orders[1].dist, Math.round((d.orders[1].px / s1.last - 1) * 1000) / 10);
  assert.ok(d.orders[1].dist < -4 && d.orders[1].dist > -6);
  // Margin
  assert.equal(d.margin.pct, Math.round(g.margin(p).usage * 100));
  assert.ok(d.margin.pct >= 84 && d.margin.pct <= 86, `Margin ${d.margin.pct}`);
  assert.equal(d.margin.high, true);
  assert.equal(d.alarm.margin, true);
  // Turbo: Abstand in Prozent
  assert.equal(d.levers.length, 1);
  assert.equal(d.levers[0].dist, Math.round(dist * 1000) / 10);
  assert.equal(d.levers[0].turbo, true);
  // heute ausgeführt: Teilausführungen zusammen, neueste zuerst, ohne Gebühren
  assert.equal(d.fills.length, 2);
  assert.equal(d.fills[0].side, 'Verkauf');
  assert.deepEqual([d.fills[1].qty, d.fills[1].px], [20, 11]);
  const txt = svgText(pageSvg(buildModel(g, p, 'orders', { now: NOW }), '10:00'));
  assert.match(txt, /Margin 85 % ausgelastet|Margin 8\d % ausgelastet/);
  assert.match(txt, /Stop-Loss Verkauf/);
  // leer: Hinweise statt Zahlen
  const z = buildModel(g, e, 'orders', { now: NOW }).data;
  assert.equal(z.margin, null);
  assert.deepEqual([z.orders.length, z.fills.length, z.levers.length], [0, 0, 0]);
  assert.equal(z.alarm.margin, false);
});

test('Orders & Risiko: Schwellen einstellbar, Alarme je Tag; Fehlwerte abgelehnt', async () => {
  const { g, p } = await setup();
  assert.deepEqual(riskPrefs(p), RISK_DEFAULT);
  g.derivs.positions = (acc) => (acc === p ? [{ id: 'WH01', name: 'Turbo Long X', kind: 'long', dist: 0.025, ko: 10, value: 100, pnlPct: 0 }] : []);
  assert.deepEqual(riskAlarms(g, p).map((a) => a.kind), ['ko'], '2,5 % < 3 %');
  setRiskPrefs(g, p, { ko: 2 });
  assert.deepEqual(riskAlarms(g, p), [], '2,5 % > 2 %');
  assert.throws(() => setRiskPrefs(g, p, { ko: 4 }), /Knock-out/);
  assert.throws(() => setRiskPrefs(g, p, { margin: 99 }), /Margin/);
  assert.deepEqual(riskPrefs(p), { ko: 2, margin: 80 });
  setRiskPrefs(g, p, { ko: 3 });
  const k1 = riskAlarms(g, p)[0].key;
  g.day += 1;
  assert.notEqual(riskAlarms(g, p)[0].key, k1, 'neuer Tag, neuer Alarm');
});

test('Ereignis-Sprung: Knock-out nah und Margin hoch → Orders & Risiko, je Alarm einmal; ohne Seite oder abgeschaltet kein Sprung', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einkevent-'));
  dirs.push(dir);
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  const clk = { t: NOW };
  const dv = g.eink = new Devices({ game: g, firmware: { info: () => null }, now: () => clk.t });
  const p = (await g.register({ name: 'Prüferin', password: 'geheim123' })).player;
  p.inbox = [];
  const a = dv.start({ model: 'X3', fw: '1.4.0' });
  dv.pair(p, a.code);
  const { key } = dv.poll(a.id, a.secret);
  const d = dv.verify(key).device;
  dv.setPrefs(p, { night: 'aus', pages: ['markt', 'meldungen', 'orders'] });
  dv.report(d, { battery: '80', fw: '1.4.0', diag: 'ui=600' });
  let levers = [];
  g.derivs.positions = (acc) => (acc === p ? levers : []);
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '', 'ohne Alarm kein Sprung');
  levers = [{ id: 'WH01', name: 'Turbo Long X', kind: 'long', dist: 0.012, ko: 10, value: 100, pnlPct: -30 }];
  const j = dv.frame(d, p, { page: 1, wake: 'timer' });
  assert.equal(j.jump, 'e');
  assert.equal(j.pageId, 'orders');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '', 'nur einmal je Turbo und Tag');
  // Tastendruck (wake button) springt nie
  levers.push({ id: 'WH02', name: 'Turbo Short Y', kind: 'short', dist: 0.01, ko: 10, value: 100, pnlPct: -30 });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'button' }).jump, '');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).pageId, 'orders', 'zweiter Turbo: neuer Alarm');
  // Margin hoch
  const s = g.listed().find((x) => x.kind === 'stock' && x.last > 0);
  const short = 100 * s.last;
  p.positions = { [s.symbol]: { qty: -100, avgCost: s.last } };
  p.cash = short + (g.cfg.maintMargin * short) / 0.9;
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).pageId, 'orders', 'Margin 90 %');
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '');
  // Seite nicht eingeschaltet: kein Sprung
  g.day += 1;
  dv.setPrefs(p, { pages: ['markt', 'meldungen'] });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '');
  // abgeschaltet: kein Sprung
  g.day += 1;
  dv.setPrefs(p, { pages: ['markt', 'meldungen', 'orders'], ev: false });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).jump, '');
  dv.setPrefs(p, { ev: true });
  assert.equal(dv.frame(d, p, { page: 1, wake: 'timer' }).pageId, 'orders');
});

test('Kampagne & HV live: nur solange etwas läuft, sonst Hinweis; eigene Kampagne zuerst, Bieterkampf mit Gebot A gegen B', async () => {
  const { g, p, npc } = await setup();
  assert.equal(campaignVisible(g, p), false);
  assert.deepEqual(visiblePages(g, p, ['kampagne', 'markt']), ['markt']);
  const off = buildModel(g, p, 'kampagne', { now: NOW });
  assert.match(svgText(pageSvg(off, '10:00')), /Keine laufende Kampagne/);
  const { s1, s2 } = campaigns(g, p, npc);
  assert.equal(campaignVisible(g, p), true);
  assert.deepEqual(visiblePages(g, p, ['kampagne', 'markt']), ['kampagne', 'markt']);
  const d = buildModel(g, p, 'kampagne', { now: NOW }).data;
  assert.deepEqual(d.items.map((x) => x.type), ['kampagne', 'bieter'], 'eigene Kampagne zuerst');
  const c = d.items[0];
  assert.equal(c.sym, s1.symbol);
  assert.equal(c.role, 'Initiator');
  assert.equal(c.demand, 'Umbau');
  assert.equal(c.label, 'Antwort des Vorstands');
  assert.ok(Number.isFinite(c.pro) && Number.isFinite(c.contra));
  const b = d.items[1];
  assert.equal(b.sym, s2.symbol);
  assert.deepEqual([b.a.px, b.b.px], [50, 54]);
  assert.equal(b.lead, 'b', 'höheres Gegenangebot vorn');
  assert.equal(b.b.knight, true);
  assert.equal(b.mine, 'B', 'bei B angedient');
  assert.equal(b.days, 4);
  assert.equal(qrLink(p, 'kampagne', d), `https://wibosim.example.org/#firma/${s1.symbol}`);
  const txt = svgText(pageSvg(buildModel(g, p, 'kampagne', { now: NOW }), '10:00'));
  assert.match(txt, /Ende der Annahmefrist/i);
  assert.match(txt, /Dafür/);
  // fremde Kampagne ohne Beteiligung zählt nicht; Zusage schon
  g.pAct.list[0].pid = 'jemand';
  assert.equal(buildModel(g, p, 'kampagne', { now: NOW }).data.items.length, 1);
  g.pAct.list[0].pledges = { [p.id]: { side: 'contra', qty: 5 } };
  assert.equal(buildModel(g, p, 'kampagne', { now: NOW }).data.items.find((x) => x.type === 'kampagne')?.role, 'Gegenseite');
  // Bieterkampf um nicht gehaltene Werte zählt nicht
  g.pAct.list.length = 0;
  delete p.positions[s2.symbol];
  assert.equal(campaignVisible(g, p), false);
});

test('Fußzeile: viele Seiten ohne QR-Code – Seitenpunkte bzw. „k / n“ zwischen „Stand“ und dem Rand, Akku nur unter 30 %', async () => {
  const { g, p } = await setup();
  const { textWidth } = await import('./eink/fontmetrics.js');
  const { PX, RX } = await import('./eink/pages.js');
  const dots = (svg) => [...svg.matchAll(/<circle cx="([\d.]+)" cy="760"/g)].map((x) => Number(x[1]));
  const many = pageSvg(buildModel(g, p, 'orders', { now: NOW, index: 3, count: 24, battery: 80 }), '10:00');
  assert.equal(dots(many).length, 0, 'zu eng für lesbare Punkte');
  assert.match(many, />3 \/ 24</, 'stattdessen die Seitenzahl');
  assert.doesNotMatch(many, /Akku/, 'Akku über 30 % nicht angezeigt');
  const mid = pageSvg(buildModel(g, p, 'orders', { now: NOW, index: 2, count: 12, battery: 25 }), '10:00');
  const xs = dots(mid);
  assert.equal(xs.length, 12);
  assert.match(mid, /Akku 25 %/);
  const l = PX + textWidth('Stand 10:00', 20, { weight: 700 }), r = RX - textWidth('Akku 25 %', 20, { weight: 700 });
  assert.ok(Math.min(...xs) - 8 > l && Math.max(...xs) + 8 < r, `Punkte ${Math.min(...xs)}…${Math.max(...xs)} zwischen ${l} und ${r}`);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] >= 17, 'mindestens 17 Pixel Abstand');
  // wenige Seiten: mittig mit 26 Pixel Abstand
  const few = dots(pageSvg(buildModel(g, p, 'orders', { now: NOW, index: 1, count: 5, battery: 80 }), '10:00'));
  assert.equal(few.length, 5);
  assert.deepEqual(few.slice(1).map((x, i) => x - few[i]), [26, 26, 26, 26]);
});
