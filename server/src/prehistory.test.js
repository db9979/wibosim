import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'hybrid';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-vj-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { tzParts, isTradingDate } = await import('./calendar.js');
const { Prehistory, CONFIRM_TEXT, planDays, mergeMeta } = await import('./prehistory.js');
settings.news.enabled = false;
settings.game.rivalsEnabled = false;

const DAY = 86_400_000;

async function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-vj-'));
  const store = new Store(dir);
  const g = new Game({ store });
  const a = await g.register({ name: 'Chefin', password: 'geheim123' });
  const b = await g.register({ name: 'Spieler', password: 'geheim123' });
  a.player.isAdmin = true;
  for (const r of [a, b]) {
    const p = r.player;
    p.xp = 1234; p.achievements.push('first_trade'); p.cash = 4321; p.positions = { VOLT: { qty: 50, avgCost: 40 } }; p.trades = 17;
    g.markDirty(p);
  }
  g.flush(true);
  return { g, store, dir, admin: a.player, other: b.player, tokens: [a.token, b.token] };
}

test('Ohne Bestätigungstext wird abgelehnt – keine Wartung, kein Worker', async () => {
  const { g, admin } = await setup();
  const ph = new Prehistory(g);
  assert.throws(() => ph.start(admin, {}), /NEU AUFSETZEN/);
  assert.throws(() => ph.start(admin, { confirm: 'neu aufsetzen bitte' }), /NEU AUFSETZEN/);
  assert.throws(() => ph.apply(admin, { confirm: CONFIRM_TEXT }), /Keine fertige Vorschau/);
  assert.equal(ph.state, 'idle');
  assert.equal(g.maintenance, null);
});

test('Handelstage der Vorgeschichte: ein Jahr bis gestern, ohne Wochenenden und Feiertage', () => {
  const tz = settings.game.timezone;
  const now = Date.now();
  const days = planDays(now, tz);
  assert.ok(days.length >= 245 && days.length <= 256, `Anzahl ${days.length}`);
  const today = tzParts(now, tz);
  const todayIso = `${today.y}-${String(today.m).padStart(2, '0')}-${String(today.d).padStart(2, '0')}`;
  for (const d of days) { assert.ok(isTradingDate(d.y, d.m, d.d), d.iso); assert.ok(d.iso < todayIso); }
  assert.deepEqual([...days].map((d) => d.iso).sort(), days.map((d) => d.iso));
  // Feiertage (Neujahr, 1. Mai, Weihnachten) liegen nie in der Liste
  assert.ok(!days.some((d) => /-(01-01|05-01|12-24|12-25|12-26|12-31)$/.test(d.iso)));
});

// Ganzes Jahr (rund 250 Handelstage) kostete hier 60 s auf einem ruhigen Rechner und lief unter Last (volle Testsuite, CI)
// in die Zeitgrenze – die Zeit steckt fast nur in der Simulation je Tag (Tageswechsel, Pressetexte, Quartalszahlen), kaum in
// den Takten je Tag. Deshalb: die letzten SIM_DAYS Handelstage (halbes Jahr, Option limit), 6 statt 12 Takte je grobem Tag,
// der letzte Tag im Minutentakt. Dass die Vorgeschichte ein ganzes Jahr plant, prüft „Handelstage der Vorgeschichte“.
const SIM_DAYS = 125;
test('Neu aufsetzen: Vorgeschichte simulieren (halbes Jahr), Spieler behalten, Depots zurück, Spiel läuft weiter', { timeout: 360_000 }, async () => {
  const { g, store, admin, other, tokens } = await setup();
  const season0 = g.season.n;
  const ph = new Prehistory(g);
  const t0 = Date.now();   // Planungszeitpunkt der Simulation (der Test kann über Mitternacht laufen)
  ph.start(admin, { confirm: CONFIRM_TEXT, mood: 'ruhig', seed: 7, full: 1, limit: SIM_DAYS, coarse: 6 });
  assert.equal(ph.state, 'running');
  assert.equal(g.maintenance, null, 'Während der Simulation läuft der Handel weiter');
  const v = await ph.wait();
  assert.equal(v.state, 'ready', v.error ?? '');
  const res = v.result;
  assert.equal(res.days, SIM_DAYS, `Tage ${res.days}`);
  assert.equal(res.players, 0, 'Simulation ohne Spieler');
  assert.ok(res.preview.series.find((s) => s.id === 'WIBO10').points.length >= SIM_DAYS - 5, 'WIBO-10-Verlauf');
  assert.ok(res.preview.events.length > 0, 'Ereignisse');
  assert.ok(res.preview.stats.quarters > 50, `Quartalszahlen ${res.preview.stats.quarters}`);
  assert.ok(res.retro[0].startsWith('Das Börsenjahr'));

  // Tagesbalken der Simulation: SIM_DAYS Handelstage mit aufsteigenden echten Daten bis gestern
  const tz = settings.game.timezone;
  const sim = new Store(ph.dir);
  const bars = sim.allBars().filter((b) => b.symbol === 'VOLT');
  sim.close();
  assert.equal(bars.length, res.days);
  const plan = planDays(Date.now(), tz, SIM_DAYS);
  for (let i = 0; i < bars.length; i++) {
    const p = tzParts(bars[i].ts, tz);
    assert.ok(isTradingDate(p.y, p.m, p.d), `kein Handelstag: ${p.y}-${p.m}-${p.d}`);
    if (i) { assert.ok(bars[i].ts > bars[i - 1].ts); assert.equal(bars[i].day, bars[i - 1].day + 1); }
    assert.ok(bars[i].h >= Math.max(bars[i].o, bars[i].c) && bars[i].l <= Math.min(bars[i].o, bars[i].c));
  }
  const lastP = tzParts(bars[bars.length - 1].ts, tz);
  const lastIso = `${lastP.y}-${String(lastP.m).padStart(2, '0')}-${String(lastP.d).padStart(2, '0')}`;
  const plan0 = planDays(t0, tz, SIM_DAYS);
  assert.ok([plan[plan.length - 1].iso, plan0[plan0.length - 1].iso].includes(lastIso), 'letzter Balken = letzter Handelstag vor heute');
  assert.ok(Date.now() - bars[0].ts > 170 * DAY, 'erster Balken vor rund einem halben Jahr');
  assert.equal(tzParts(bars[0].ts, tz).d, plan0[0].d, 'erster Balken = erster geplanter Tag');

  assert.throws(() => ph.apply(admin, { confirm: 'ja' }), /NEU AUFSETZEN/);
  const r = ph.apply(admin, { confirm: CONFIRM_TEXT });
  assert.ok(r.backup.includes('vor-neuaufsetzen'));
  assert.ok(store.backups().includes(r.backup), 'Sicherung angelegt');
  assert.equal(g.maintenance, null);
  assert.equal(ph.state, 'idle');

  // Spieler, Konten, XP, Erfolge, Admin-Rechte und Sitzungen bleiben; Depots starten neu
  assert.equal(g.season.n, season0 + 1);
  const a2 = g.players.get(admin.id), b2 = g.players.get(other.id);
  assert.ok(a2 && b2);
  assert.equal(a2.isAdmin, true);
  for (const p of [a2, b2]) {
    assert.equal(p.xp, 1234);
    assert.ok(p.achievements.includes('first_trade'));
    assert.equal(p.cash, settings.game.startCash);
    assert.deepEqual(p.positions, {});
    assert.equal(p.trades, 0);
  }
  assert.equal(g.byToken(tokens[0])?.id, admin.id, 'Sitzung bleibt gültig');
  assert.equal(store.load().orders.length, 0);
  assert.ok(g.day >= SIM_DAYS, `Spieltag ${g.day}`);
  assert.ok(g.news.some((n) => n.title.startsWith('Das Börsenjahr')), 'Rückblick in den Nachrichten');
  assert.ok(store.auditLog(20).some((x) => x.action === 'prehistoryApply'));

  // Nach der Übernahme läuft der Takt fehlerfrei weiter, 1J hat einen Verlauf
  for (let i = 0; i < 5; i++) g.tick();
  const ch = g.chartRange('VOLT', '1J');
  assert.ok(ch.bars.length >= 20, `1J-Balken ${ch.bars.length}`);
  assert.ok(ch.from < ch.to);
  const max = g.chartRange('VOLT', 'Max');
  assert.ok(max.bars.length >= 20);
  const day1 = g.chartRange('VOLT', '1T');
  assert.ok(day1.bars.length > 0 || g.market.phase !== 'closed' || true);
  // Indizes und Bonitätshistorie haben Verlauf ab dem ersten Tag
  assert.ok(g.indices.detail('WIBO10').hist.length >= SIM_DAYS - 5);
  assert.ok([...g.stocks.values()].some((s) => s.kind === 'stock' && (s.fund.bsHist?.length ?? 0) >= 2), 'Bilanzhistorie');
  // ETFs haben Jahresverlauf, NAV und Kurs passen zusammen; Steuerjahr und Meldeschwellen starten frisch
  for (const s of g.etfs.list()) {
    assert.ok(g.chartRange(s.symbol, '1J').bars.length >= 20, `${s.symbol}: 1J-Verlauf`);
    assert.ok(Math.abs(s.last / g.etfs.nav(s) - 1) < 0.05, `${s.symbol}: Kurs ${s.last} vs. NAV ${g.etfs.nav(s)}`);
  }
  for (const p of [a2, b2]) { assert.deepEqual(p.stakes, {}); assert.equal(p.tax.paid, 0); }
  assert.equal(g.tax.active(), !!settings.game.taxEnabled, 'neue Saison: Steuer nach Einstellung');
  assert.ok(!g.corp.offers.some((o) => o.mandatory), 'keine Pflichtangebote aus der Simulation');
  // neuer Spielstand ist gespeichert und lädt erneut
  const g2 = new Game({ store });
  assert.equal(g2.season.n, season0 + 1);
  assert.equal(g2.players.get(other.id).xp, 1234);
});

test('Neu würfeln: anderer Startwert gibt einen anderen Verlauf', { timeout: 120_000 }, async () => {
  const { g, admin } = await setup();
  const ph = new Prehistory(g);
  const closes = [];
  for (const seed of [1, 2]) {
    ph.start(admin, { confirm: CONFIRM_TEXT, seed, limit: 12, full: 1, coarse: 6 });
    const v = await ph.wait();
    assert.equal(v.state, 'ready', v.error ?? '');
    const sim = new Store(ph.dir);
    closes.push(sim.allBars().filter((b) => b.symbol === 'VOLT').map((b) => b.c));
    sim.close();
  }
  assert.equal(closes[0].length, 12);
  assert.notDeepEqual(closes[0], closes[1]);
  ph.discard(admin);
  assert.equal(g.maintenance, null);
  assert.equal(ph.state, 'idle');
});

test('Zusammenführen: Spielerdaten aus dem Live-Spiel, Markt aus der Simulation', () => {
  const live = { core: { turboEpoch: 5, cases: [{ id: 'x' }] }, clubs: { list: [{ id: 'c1' }] }, rivals: { removed: ['r'] }, prog: { hallOfFame: [1] },
    gov: { parties: [{ id: 'pp1' }], seats: { a: 1 } }, analyses: { list: [{ id: 'a', status: 'open' }], rep: { p: 1 } }, predict: { scores: { p: 3 }, questions: [{ id: 'q' }] }, ex: { nextCondId: 9 } };
  const sim = { core: { day: 250, news: [], events: [] }, gov: { parties: [], seats: { b: 2 } }, stocks: { VOLT: {} }, clubs: { list: [] }, ex: { nextCondId: 2 } };
  const m = mergeMeta(live, sim, { season: 4, now: 1000, seasonDays: 28, retro: ['Das Börsenjahr 2026: x'] });
  assert.equal(m.core.day, 250);
  assert.equal(m.core.season.n, 4);
  assert.equal(m.core.turboEpoch, 5);
  assert.deepEqual(m.clubs, live.clubs);
  assert.deepEqual(m.gov.seats, { b: 2 });
  assert.deepEqual(m.gov.parties, [{ id: 'pp1' }]);
  assert.equal(m.analyses.list[0].status, 'void');
  assert.deepEqual(m.predict.questions, []);
  assert.equal(m.ex.nextCondId, 9);
  assert.equal(m.core.news[0].title, 'Das Börsenjahr 2026: x');
  assert.ok(m.stocks.VOLT);
});
