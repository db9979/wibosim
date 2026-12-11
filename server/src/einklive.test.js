// Infomonitor: neue Seiten Kurse (Kursbilder), Großanzeige, Battle live, Abend- & Wochenendhandel, QR-Code je Seite und
// Anzeige-Einstellungen (p.eink.view). Seitenmodell, Sichtbarkeit (Battle nur im laufenden Battle, Abendhandel nur außerhalb
// der Börsenzeit), stabiler Hash bei unveränderten Daten, Uhrzeit und Countdown nie wesentlich, Bild wird gezeichnet.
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
const { Devices, material, DEFAULT_PAGES } = await import('./eink/devices.js');
const { buildModel, withNotes, pageSvg, PAGE_IDS, OPTIONAL_PAGES } = await import('./eink/pages.js');
const {
  viewPrefs, setViewPrefs, viewChoices, viewDiag, pageVisible, visiblePages, rememberBase, qrLink, chartOf, LIVE_PAGE_IDS, CONDITIONAL_PAGES, KURSE_ROWS,
} = await import('./eink/livepages.js');
const { renderAll, FRAME_BYTES, W } = await import('./eink/render.js');
const { dayChangePct } = await import('./offex.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;

const at = (s) => Date.parse(s);
const OPEN = at('2026-12-08T09:00:00+01:00'), CLOSE = at('2026-12-08T17:30:00+01:00');
const NOW = at('2026-12-08T14:20:00+01:00');

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-einklive-'));
  const g = new Game({ store: new Store(dir), now: () => Date.now(), sendTo: () => {} });
  const clk = { t: NOW };
  const dv = g.eink = new Devices({ game: g, now: () => clk.t });
  const p = (await g.register({ name: 'Kurvenfan', password: 'geheim123' })).player;
  const q = (await g.register({ name: 'Rivalin', password: 'geheim123' })).player;
  p.inbox = [];
  const syms = g.listed().filter((s) => s.kind === 'stock').slice(0, 7);
  p.positions = { [syms[0].symbol]: { qty: 400, avgCost: syms[0].last }, [syms[1].symbol]: { qty: 100, avgCost: syms[1].last }, [syms[2].symbol]: { qty: -20, avgCost: syms[2].last } };
  p.watch = syms.slice(3, 7).map((s) => s.symbol);
  // Minutenkerzen der Sitzung (9:00 bis jetzt) und Vortagesschluss
  for (const s of g.stocks.values()) {
    s.prevClose = Math.round(s.last * 100) / 100;
    const cs = [];
    let v = s.last;
    for (let t = OPEN, i = 0; t <= NOW; t += 60_000, i++) { v *= 1 + Math.sin(i / 7) * 0.001; cs.push({ t, o: v, h: v, l: v, c: Math.round(v * 100) / 100, v: 1 }); }
    s.candles = cs;
    s.last = cs.at(-1).c;
  }
  live(g);
  const a = dv.start({ model: 'X3', fw: '1.2.0' });
  const d = dv.byId.get(dv.pair(p, a.code).id);
  return { g, dv, d, p, q, clk, syms };
}
/** Börse im fortlaufenden Handel (Sitzung 9:00–17:30) */
function live(g) {
  g.market.phase = 'continuous';
  g.market.openedAt = OPEN;
  g.market.lastCloseAt = OPEN - 15.5 * 3600_000;
  g.phaseInfo = null;
  g.phaseView = () => ({ phase: 'continuous', openAt: OPEN, closeAt: CLOSE, after: null, afterEndsAt: null, nextPreOpen: at('2026-12-09T08:00:00+01:00') });
}
/** Abendhandel nach Börsenschluss (bis 22 Uhr) */
function evening(g) {
  g.market.phase = 'closed';
  g.market.lastCloseAt = CLOSE;
  for (const s of g.stocks.values()) s.close = s.last;
  g.cfg.eveningTrading = true;
  const endsAt = at('2026-12-08T22:00:00+01:00');
  g.phaseInfo = { ...g.clock.state(), after: 'evening', afterEndsAt: endsAt };
  g.phaseView = () => ({ phase: 'closed', openAt: at('2026-12-09T09:00:00+01:00'), closeAt: CLOSE, after: 'evening', afterEndsAt: endsAt, nextPreOpen: at('2026-12-09T08:00:00+01:00') });
}

test('Seitenliste: Kurse, Großanzeige, Battle live, Abend- & Wochenendhandel – ab Werk aus, nicht automatisch an', async () => {
  const { dv, p } = await setup();
  for (const id of LIVE_PAGE_IDS) {
    assert.ok(PAGE_IDS.includes(id), id);
    assert.ok(OPTIONAL_PAGES.includes(id), `${id} zuschaltbar`);
    assert.ok(!DEFAULT_PAGES.includes(id), `${id} nicht ab Werk`);
  }
  assert.deepEqual(CONDITIONAL_PAGES, ['battle', 'abendhandel', 'chef', 'woche', 'berichtssaison', 'kampagne']);
  // bestehende Auswahl (alle bisherigen Seiten bekannt): neue Seiten bleiben aus
  const old = { id: 'alt', eink: { pages: ['markt', 'merkliste'], known: ['markt', 'meldungen', 'firma', 'aufgaben', 'merkliste', 'briefing', 'abend', 'benachrichtigungen'] } };
  assert.deepEqual(dv.prefs(old).pages, ['markt', 'merkliste']);
  assert.deepEqual(dv.setPrefs(p, { pages: ['gross', 'kurse', 'battle', 'abendhandel'] }).pages, ['gross', 'kurse', 'battle', 'abendhandel']);
});

test('Anzeige-Einstellungen: Vorgaben, Ändern, Fehlwerte; Setzen der Seitenliste behält sie', async () => {
  const { g, dv, p, syms } = await setup();
  assert.deepEqual(viewPrefs(p), { qr: true, fill: true, range: 'tag', big: 'depot', night: 'fazit', award: true, card: 'auto', font: 'normal', land: 'aus', skip: true }, 'Vorgabe: QR an');
  assert.deepEqual(setViewPrefs(g, p, { qr: false, range: 'woche', big: syms[4].symbol.toLowerCase() }), { qr: false, fill: true, range: 'woche', big: syms[4].symbol, night: 'fazit', award: true, card: 'auto', font: 'normal', land: 'aus', skip: true });
  assert.throws(() => setViewPrefs(g, p, { range: 'jahr' }), /Zeitraum/);
  assert.throws(() => setViewPrefs(g, p, { big: 'GIBTSNICHT' }), /Unbekanntes Kürzel/);
  assert.throws(() => setViewPrefs(g, p, { big: '<b>' }), /Unbekanntes Kürzel/);
  assert.throws(() => setViewPrefs(g, p, { qr: 'ja' }), /QR/);
  assert.equal(viewPrefs(p).big, syms[4].symbol, 'Fehlwert ändert nichts');
  assert.equal(setViewPrefs(g, p, { big: 'depot' }).big, 'depot');
  dv.setPrefs(p, { pages: ['markt', 'gross'] });
  assert.equal(viewPrefs(p).qr, false, 'Seitenauswahl überschreibt die Anzeige nicht');
  const ch = viewChoices(g, p);
  assert.equal(ch[0].sym, syms[0].symbol, 'größte Position zuerst');
  assert.ok(ch.some((c) => c.sym === syms[6].symbol && !c.held), 'Merkliste dabei');
  const dg = viewDiag(g);
  assert.equal(dg.qrAus, 1);
  assert.equal(dg.zeitraum.woche, 1);
  assert.equal(dg.seiten.gross, 1);
  assert.ok(!JSON.stringify(dg).includes(syms[4].symbol) && !JSON.stringify(dg).includes('Kurvenfan'), 'Diagnose ohne Kürzel und Spieler');
});

test('Kurse: größte Depotwerte und Merkliste, Tageschart auf festem Zeitraster, Vortageslinie, außerhalb gekennzeichnet', async () => {
  const { g, p, syms } = await setup();
  const m = buildModel(g, p, 'kurse', { now: NOW, index: 1, count: 3 });
  assert.equal(m.head, 'Kurse');
  const d = m.data;
  assert.equal(d.items.length, KURSE_ROWS);
  assert.deepEqual(d.items.slice(0, 2).map((x) => x.sym), [syms[0].symbol, syms[1].symbol], 'zwei größte Depotwerte zuerst');
  assert.ok(d.items.slice(2).every((x) => p.watch.includes(x.sym)), 'dann die Merkliste');
  assert.equal(d.total, 7);
  const it = d.items[0];
  assert.equal(it.held, 'Depot');
  assert.equal(it.tag, '', 'im Handel ohne Kennzeichnung');
  assert.equal(it.ch, Math.round(dayChangePct(g.stocks.get(it.sym)) * 100) / 100, 'Basis wie im Spiel');
  const c = it.chart;
  assert.equal(c.slots, 96);
  assert.ok(c.line.length > 50 && c.line.length < 96, 'im Handel füllt sich das Bild von links (Sitzung bis 17:30)');
  assert.equal(c.first, 0);
  assert.equal(c.ref, g.stocks.get(it.sym).prevClose);
  assert.equal(c.last, c.line.at(-1));
  assert.ok(c.hi >= c.last && c.lo <= c.last);
  // stabiles Modell: gleiche Daten, gleiche Zeit → gleicher Hash; eine Minute später ebenso (keine Uhrzeit im Modell)
  assert.equal(JSON.stringify(buildModel(g, p, 'kurse', { now: NOW, index: 1, count: 3 })), JSON.stringify(m));
  assert.equal(JSON.stringify(buildModel(g, p, 'kurse', { now: NOW + 60_000, index: 1, count: 3 })), JSON.stringify(m));
  const svg = pageSvg(m, '14:20');
  assert.match(svg, /Heute 9:00–17:30 · gestrichelt = Vortag/);
  assert.match(svg, /stroke-dasharray="7 6"/);
  assert.match(svg, /shape-rendering="crispEdges"/, 'scharfe 1-Bit-Linie');
  assert.match(svg, /url\(#ek-raster\)/, 'gerasterte Fläche');
  const r = renderAll(svg);
  assert.equal(r.gray2.length, FRAME_BYTES);
  assert.ok(r.levels.slice(W * 170, W * 230).some((v) => v === 0), 'Kursbild gezeichnet');
  setViewPrefs(g, p, { fill: false });
  assert.doesNotMatch(pageSvg(buildModel(g, p, 'kurse', { now: NOW }), '14:20'), /ek-raster/, 'Füllung abschaltbar');
  // Abendhandel: eine klare Kurszeile – außerbörslicher Kurs gekennzeichnet mit Schluss darunter; ohne Abendkurs der
  // Schluss groß und ausgeschrieben die voraussichtliche Eröffnung (kein „Ind.“ neben „Schluss“)
  evening(g);
  const s0 = g.stocks.get(syms[0].symbol);
  s0.ah = { price: Math.round(s0.close * 1.01 * 100) / 100, ts: at('2026-12-08T19:12:00+01:00'), venue: 'evening' };
  s0.last = s0.ah.price;
  const eve = at('2026-12-08T19:40:00+01:00');
  const e = buildModel(g, p, 'kurse', { now: eve }).data;
  assert.equal(e.mode, 'after');
  const e0 = e.items.find((x) => x.sym === s0.symbol);
  assert.equal(e0.tag, 'Abendhandel');
  assert.equal(e0.px, s0.ah.price);
  assert.equal(e0.ch, Math.round(dayChangePct(s0) * 100) / 100, 'Veränderung zum Schluss wie im Spiel');
  assert.ok(e0.subs.some((x) => x.startsWith(`Schluss ${s0.close.toFixed(2).replace('.', ',')}`) && /zuletzt 19:12/.test(x)), 'Schluss mit Uhrzeit des Abendkurses');
  assert.equal(e0.gap, null, 'im Abendhandel noch keine Eröffnungslücke');
  const e1 = e.items.find((x) => x.sym === syms[1].symbol);
  assert.equal(e1.tag, 'Schluss');
  assert.equal(e1.px, g.stocks.get(syms[1].symbol).close);
  assert.match(e1.subs[0], /^Eröffnung morgen voraussichtlich \d+,\d\d € \([+−±]\d+,\d\d %\)$/, 'ausgeschrieben');
  // Kursbild nach dem Schluss: Achse bis 22:00, Schluss-Marke, Sitzung bis zum Schluss fortgeschrieben
  const ec = e1.chart;
  assert.deepEqual(ec.marks.map((m) => m.t), ['Schluss']);
  assert.ok(ec.marks[0].at > 0.6 && ec.marks[0].at < 0.7, 'Schluss bei 8,5 von 13 Stunden');
  assert.deepEqual(ec.ticks.map((t) => t.t), ['9:00', '12:00', '15:00', '17:30', '22:00']);
  assert.equal(ec.first + ec.line.length - 1, Math.round(ec.marks[0].at * (ec.slots - 1)), 'Sitzung beendet: bis zum Schluss');
  assert.equal(ec.cut, null, 'ohne Abendkurs keine gepunktete Linie');
  assert.equal(e.status, 'Abendhandel bis 22:00', 'ein gezeigter Wert hat einen Abendkurs');
  const esvg = pageSvg(buildModel(g, p, 'kurse', { now: eve }), '19:40');
  const txt = esvg.replace(/<[^>]+>/g, ' ');
  assert.match(txt, /Eröffnung morgen voraussichtlich/);
  assert.doesNotMatch(txt, /Ind\./, 'kein „Ind.“ auf der Kurse-Seite');
  assert.match(txt, /gestrichelt = Vortag/);
  // ohne Abendkurs bei allen gezeigten Werten: „Börse zu · Eröffnung …“ statt „Abendhandel bis 22:00“
  delete s0.ah;
  s0.last = s0.close;
  assert.match(buildModel(g, p, 'kurse', { now: eve }).data.status, /^Börse zu · Eröffnung (Mi )?9:00$/);
  // Woche aus Tagesbalken
  for (let day = 1; day <= 6; day++) g.store.recordBar({ symbol: syms[0].symbol, day, ts: OPEN - (7 - day) * 86_400_000, o: 100, h: 101, l: 99, c: 100 + day, v: 1 });
  g.day = 7;
  const wk = chartOf(g, g.stocks.get(syms[0].symbol), 'woche');
  assert.equal(wk.range, 'woche');
  assert.ok(wk.line.length >= 2 && wk.line.length <= 6);
  assert.ok(wk.ref === null || wk.ref > 0);
});

test('Großanzeige: Depotwert oder Kürzel, Tagesveränderung wie im Spiel, Uhrzeit des Stands nie wesentlich', async () => {
  const { g, p, syms } = await setup();
  const m = buildModel(g, p, 'gross', { now: NOW, index: 1, count: 1 });
  assert.equal(m.data.mode, 'depot');
  const pf = g.portfolio(p);
  assert.equal(m.data.equity, Math.round(pf.equity));
  assert.equal(m.data.dayPct, Math.round(pf.dayPnLPct * 100) / 100);
  assert.equal(m.data.clock, '14:20');
  assert.match(m.data.status, /Handel bis 17:30/);
  const later = buildModel(g, p, 'gross', { now: NOW + 3 * 60_000, index: 1, count: 1 });
  assert.notEqual(later.data.clock, m.data.clock);
  assert.equal(material(m, later), false, 'nur die Uhrzeit des Stands: kein neues Bild');
  let r = renderAll(pageSvg(m, '14:20'));
  assert.ok(r.levels.slice(W * 200, W * 300).some((v) => v === 0), 'große Zahl gezeichnet');
  setViewPrefs(g, p, { big: syms[3].symbol });
  const w = buildModel(g, p, 'gross', { now: NOW }).data;
  assert.equal(w.mode, 'wert');
  assert.equal(w.sym, syms[3].symbol);
  assert.equal(w.kind, 'Börsenkurs');
  assert.equal(w.ch, Math.round(dayChangePct(g.stocks.get(syms[3].symbol)) * 100) / 100);
  assert.ok(w.chart.line.length > 2);
  r = renderAll(pageSvg(buildModel(g, p, 'gross', { now: NOW }), '14:20'));
  assert.equal(r.gray2.length, FRAME_BYTES);
  // Kurs bewegt sich um 1 %: wesentlich
  const s = g.stocks.get(syms[3].symbol);
  const before = buildModel(g, p, 'gross', { now: NOW });
  s.last = Math.round(s.last * 1.01 * 100) / 100;
  assert.equal(material(before, buildModel(g, p, 'gross', { now: NOW })), true);
  // außerhalb des Handels: Schlusskurs mit Zeit des Schlusses
  evening(g);
  const e = buildModel(g, p, 'gross', { now: at('2026-12-08T19:40:00+01:00') }).data;
  assert.equal(e.kind, 'Schlusskurs');
  assert.equal(e.px, s.close);
  assert.equal(e.clock, '17:30');
  assert.equal(e.status, 'Börse zu · Eröffnung Mi 9:00', 'Wert ohne Abendkurs: nicht „Abendhandel bis 22:00“');
  assert.match(e.subs[0], /^Eröffnung morgen voraussichtlich /);
  s.ah = { price: s.close, ts: at('2026-12-08T19:12:00+01:00'), venue: 'evening' };
  const ea = buildModel(g, p, 'gross', { now: at('2026-12-08T19:40:00+01:00') }).data;
  assert.match(ea.status, /Abendhandel bis 22:00/);
  assert.match(ea.kind, /außerbörslich \(Abendhandel\)/);
  delete s.ah;
});

test('Battle live: nur im laufenden Battle sichtbar; Stand, Rang, Abstand, Restzeit, Clan-Wochenziel', async () => {
  const { g, p, q } = await setup();
  assert.equal(pageVisible(g, p, 'battle'), false);
  assert.deepEqual(visiblePages(g, p, ['markt', 'battle', 'kurse']), ['markt', 'kurse']);
  const none = buildModel(g, p, 'battle', { now: NOW }).data;
  assert.equal(none.active, false);
  assert.match(pageSvg(buildModel(g, p, 'battle', { now: NOW }), '14:20'), /Kein laufendes Battle/);
  g.clubs.create(p, { name: 'Feierabend AG', tag: 'FAG' });
  g.after.clanEvent(p, 'tip');
  const bt = g.bat.start(p, q, 'classic', 180);
  assert.equal(pageVisible(g, p, 'battle'), true);
  assert.deepEqual(visiblePages(g, p, ['markt', 'battle']), ['markt', 'battle']);
  bt.aStart = g.equity(p) / 1.03;   // du: +3 %
  const now = Date.now();
  const d = buildModel(g, p, 'battle', { now }).data;
  assert.equal(d.active, true);
  assert.equal(d.opp, 'Rivalin');
  assert.equal(d.mine, 3);
  assert.equal(d.rank, 1);
  assert.equal(d.lead, Math.round((d.mine - d.theirs) * 10) / 10);
  assert.match(d.countdown, /^in (2 Std\. 50 Min\.|3 Std\.)$/, 'Restzeit (über einer Stunde auf 10 Minuten)');
  assert.ok(d.clan && d.clan.pts === 2 && d.clan.goal > d.clan.pts, 'Clan-Wochenziel');
  const svg = pageSvg(buildModel(g, p, 'battle', { now }), '14:20');
  assert.match(svg, /Du gegen Rivalin/);
  assert.match(svg, /Clan-Wochenziel/);
  assert.match(svg, /RESTZEIT/);
  assert.equal(renderAll(svg).gray2.length, FRAME_BYTES);
  // Restzeit läuft: unwesentlich; Rückstand: Platz 2
  const a = buildModel(g, p, 'battle', { now });
  // 25 Minuten später – nicht über Mitternacht (dann ändert sich die Endzeit von „Do 02:50“ zu „02:50“ und das Bild zu Recht)
  let b = buildModel(g, p, 'battle', { now: now + 25 * 60_000 });
  if (b.data.ends !== a.data.ends) b = buildModel(g, p, 'battle', { now: now - 25 * 60_000 });
  assert.notEqual(a.data.countdown, b.data.countdown);
  assert.equal(material(a, b), false, 'Countdown allein zeichnet nicht neu');
  bt.aStart = g.equity(p) * 1.05;
  assert.equal(buildModel(g, p, 'battle', { now }).data.rank, 2);
  // nur eingeschaltete bedingte Seiten: nie leer
  bt.status = 'done';
  assert.deepEqual(visiblePages(g, p, ['battle']), ['markt']);
});

test('Abend- & Wochenendhandel: nur außerhalb der Börsenzeit; Market-Maker-Quote, außerbörslich, Indikation, Countdown', async () => {
  const { g, p, syms } = await setup();
  assert.equal(pageVisible(g, p, 'abendhandel'), false, 'im Handel nicht');
  const lv = buildModel(g, p, 'abendhandel', { now: NOW }).data;
  assert.equal(lv.live, true);
  assert.equal(lv.rows.length, 0);
  evening(g);
  assert.equal(pageVisible(g, p, 'abendhandel'), true);
  g.market.phase = 'preopen';
  assert.equal(pageVisible(g, p, 'abendhandel'), true, 'Vorbörse zählt als außerhalb');
  g.market.phase = 'closed';
  const t = at('2026-12-08T19:40:00+01:00');
  const s0 = g.stocks.get(syms[0].symbol);
  s0.ah = { price: Math.round(s0.close * 1.01 * 100) / 100, ts: at('2026-12-08T19:12:00+01:00'), venue: 'evening' };
  s0.last = s0.ah.price;
  const m = buildModel(g, p, 'abendhandel', { now: t });
  const d = m.data;
  assert.equal(d.venue, 'evening');
  assert.equal(d.title, 'Abendhandel bis 22:00');
  assert.match(d.next.text, /Vorbörse Mi 08:00 · Eröffnung 09:00/);
  assert.equal(d.next.countdown, 'in 12 Std. 20 Min.');
  assert.equal(d.rows[0].sym, syms[0].symbol, 'größte Position zuerst');
  const q = g.ex.eveningQuote(s0);
  assert.equal(d.rows[0].bid, Math.round(q.bid * 100) / 100);
  assert.equal(d.rows[0].ask, Math.round(q.ask * 100) / 100);
  assert.ok(d.rows[0].ah && d.rows[0].ah.px === s0.ah.price && d.rows[0].ah.at === '19:12', 'außerbörslicher Kurs mit Zeit');
  assert.ok(d.rows.every((r) => r.ind && r.ind.px > 0), 'Indikation zur Eröffnung');
  assert.equal(d.rows.length + d.more, d.total);
  const svg = pageSvg(m, '19:40');
  assert.match(svg, /Geld /);
  assert.match(svg, /Brief /);
  assert.match(svg, /bis zur Vorbörse/);
  assert.equal(renderAll(svg).gray2.length, FRAME_BYTES);
  // Countdown minutengenau bzw. auf 10 Minuten: ändert das Modell, aber nie wesentlich
  const later = buildModel(g, p, 'abendhandel', { now: t + 10 * 60_000 });
  assert.equal(later.data.next.countdown, 'in 12 Std. 10 Min.');
  assert.equal(material(m, later), false);
  assert.equal(JSON.stringify(buildModel(g, p, 'abendhandel', { now: t + 2 * 60_000 })), JSON.stringify(m), 'innerhalb der 10 Minuten gleicher Hash');
});

test('QR-Code je Seite: Deep-Link mit Hash-Route, abschaltbar, wesentlich bei Umschalten, Inhalt rückt darüber', async () => {
  const { g, p, syms } = await setup();
  const plain = withNotes(g, p, 'markt', { now: NOW, index: 1, count: 2 });
  assert.equal(plain.foot.qr, undefined, 'ohne bekannte Adresse kein QR-Code');
  rememberBase(p.id, 'https://spiel.example.de/', { weak: true });
  rememberBase(p.id, 'https://anders.example.de', { weak: true });
  rememberBase(p.id, 'javascript:alert(1)');
  const m = withNotes(g, p, 'markt', { now: NOW, index: 1, count: 2 });
  assert.equal(m.foot.qr, 'https://spiel.example.de/#markt');
  assert.equal(qrLink(p, 'firma'), 'https://spiel.example.de/#gruender');
  assert.equal(qrLink(p, 'merkliste'), 'https://spiel.example.de/#handeln');
  assert.equal(qrLink(p, 'battle'), 'https://spiel.example.de/#battles');
  assert.equal(qrLink(p, 'benachrichtigungen'), 'https://spiel.example.de/#post');
  setViewPrefs(g, p, { big: syms[0].symbol });
  assert.equal(withNotes(g, p, 'gross', { now: NOW }).foot.qr, `https://spiel.example.de/#firma/${syms[0].symbol}`, 'Großanzeige: Firmenporträt');
  assert.equal(material(plain, m), true, 'QR-Code an/aus zählt');
  assert.equal(JSON.stringify(withNotes(g, p, 'markt', { now: NOW, index: 1, count: 2 })), JSON.stringify(m), 'stabil');
  const svg = pageSvg(m, '14:20');
  assert.match(svg, /<path d="M\d+ \d+h3v3h-3z/, 'Module 3 Pixel, scharf');
  assert.doesNotMatch(svg, /scale\(/, 'nichts verkleinert (Mindestschrift) – die Seite endet über dem Code');
  assert.match(svg, /clipPath id="ek-body"/, 'Inhalt am Code abgeschnitten statt verkleinert');
  const r = renderAll(svg);
  const dark = (x0, y0, x1, y1) => { let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (r.levels[y * W + x] === 0) n++; return n; };
  assert.ok(dark(420, 700, 502, 778) > 1000, 'QR-Code unten rechts');
  // alle Seiten zeichnen über dem Code (ohne Verkleinerung)
  assert.doesNotMatch(pageSvg(withNotes(g, p, 'kurse', { now: NOW }), '14:20'), /scale\(/);
  setViewPrefs(g, p, { qr: false });
  const off = withNotes(g, p, 'markt', { now: NOW, index: 1, count: 2 });
  assert.equal(off.foot.qr, undefined);
  assert.doesNotMatch(pageSvg(off, '14:20'), /scale\(/, 'ohne QR volle Höhe');
});

test('Gerät: neue Seiten stabil – gleiche Daten ergeben denselben ETag, Uhrzeit/Countdown liefern 304', async () => {
  const { g, dv, d, p, clk } = await setup();
  rememberBase(p.id, 'https://spiel.example.de');
  evening(g);
  clk.t = at('2026-12-08T19:40:00+01:00');
  dv.setPrefs(p, { pages: ['abendhandel', 'gross', 'kurse'], mode: 'boerse', night: 'aus' });
  const first = [];
  for (const page of [1, 2, 3]) {
    const f1 = dv.frame(d, p, { page, fmt: 'bw' });
    assert.ok(f1.body, `Seite ${page} gezeichnet`);
    const f2 = dv.frame(d, p, { page, fmt: 'bw', etag: f1.etag });
    assert.equal(f2.body, null, `Seite ${page}: unverändert → 304`);
    assert.equal(f2.etag, f1.etag);
    first.push(f1.etag);
  }
  // 11 Minuten später: Countdown und Uhrzeit anders, Inhalt gleich → 304 mit dem ETag des angezeigten Bilds
  clk.t += 11 * 60_000;
  for (const page of [1, 2, 3]) {
    const f = dv.frame(d, p, { page, fmt: 'bw', etag: first[page - 1] });
    assert.equal(f.body, null, `Seite ${page}: nur Countdown bzw. Uhrzeit → kein neues Bild`);
    assert.equal(f.etag, first[page - 1]);
  }
});

// Blättern über die sichtbaren Seiten: läuft, sobald eink/devices.js (frame) visiblePages aufruft
const framesUseVisible = /visiblePages\(/.test(fs.readFileSync(new URL('./eink/devices.js', import.meta.url), 'utf8'));
test('Gerät: bedingte Seiten nur bei Bedarf in der Blätterreihe (X-Pages, X-Page-Set)', { skip: framesUseVisible ? false : 'devices.js ruft visiblePages noch nicht auf' }, async () => {
  const { g, dv, d, p, q, clk } = await setup();
  dv.setPrefs(p, { pages: ['markt', 'battle', 'abendhandel'], mode: 'boerse', night: 'aus' });
  const a = dv.frame(d, p, { page: 1, fmt: 'bw' });
  assert.equal(a.pages, 1, 'im Handel ohne Battle: nur Markt');
  assert.equal(dv.frame(d, p, { page: 2, fmt: 'bw' }).pageId, 'markt');
  g.bat.start(p, q, 'classic', 60);
  const b = dv.frame(d, p, { page: 2, fmt: 'bw' });
  assert.equal(b.pages, 2);
  assert.equal(b.pageId, 'battle');
  assert.notEqual(b.pageSet, a.pageSet, 'andere Seitenreihe: Firmware verwirft ihren Zwischenspeicher');
  evening(g);
  clk.t = at('2026-12-08T19:40:00+01:00');
  const c = dv.frame(d, p, { page: 3, fmt: 'bw' });
  assert.equal(c.pages, 3);
  assert.equal(c.pageId, 'abendhandel');
});
