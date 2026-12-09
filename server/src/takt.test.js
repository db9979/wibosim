// Takt und Einstieg (docs/BALANCING.md „Takt und Einstieg“): Freischaltungen je Handelstag, gestaffelter Einstieg,
// Tagesaufgaben nach Börsenphase, Sammelmeldungen, Hauptversammlung bis zur Vorbörse, Entscheidungskarten,
// „Plan für Montag“, erste Order bis zur Ausführung und ruhige erste Ausführung.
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
const { zonedTs } = await import('./calendar.js');
const { QUESTS, questOk } = await import('./progress.js');
const { Bundler } = await import('./bundle.js');
const { UNL_FEATURES } = await import('../public/js/unlocks.js');
const { NOTIF_CATS } = await import('../public/js/notifycore.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false });
settings.news.enabled = false;
const TZ = settings.game.timezone;

async function setup() {
  Object.assign(settings.game, { timeMode: 'turbo', onbEnabled: true, onbStaged: true, onbDays: 5, unlPerDay: 1 });
  const sent = [];
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-takt-'))), now: () => clock.t, sendTo: (pid, m) => sent.push({ pid, ...m }) });
  const reg = async (name) => (await g.register({ name: `${name}${Math.floor(Math.random() * 1e6)}`, password: 'geheim123' })).player;
  return { g, sent, clock, reg };
}
/** Spieluhr auf Ortszeit der Börse stellen und Echtzeit einschalten */
function realtime(g, clock, y, m, d, hh, mm) {
  settings.game.timeMode = 'realtime';
  clock.t = zonedTs(y, m, d, hh, mm, TZ);
  g.phaseInfo = null;
}
const stock = (g, i = 0) => [...g.stocks.values()].filter((s) => s.kind === 'stock' && !s.delisted && s.last > 5)[i];

test('Freischaltungen: höchstens eine je Handelstag, der Rest wartet mit Hinweis', async () => {
  const { g, reg } = await setup();
  const p = await reg('Schnell');
  p.xp = 1e6; p.trades = 200;
  p.unl.d0 = g.day - 30;
  const first = g.unl.refresh(p);
  assert.equal(first.length, 1, 'eine Funktion am ersten Tag');
  assert.deepEqual(g.unl.refresh(p), [], 'am selben Tag keine weitere');
  const next = UNL_FEATURES.find((f) => !p.unl.got[f.id]);
  assert.deepEqual(g.unl.lockOf(p, next.id).miss, { wait: 1 }, 'erfüllt, aber für morgen vorgemerkt');
  g.day += 1;
  assert.equal(g.unl.refresh(p).length, 1, 'nächster Handelstag: die nächste');
  // Tage-Bedingungen sind gestreckt (etwa eine Handelswoche bis zu den großen Funktionen)
  const days = Object.fromEntries(UNL_FEATURES.map((f) => [f.id, f.days]));
  assert.ok(days.battles >= 3 && days.politics >= 5 && days.derivs >= 7, JSON.stringify(days));
});

test('Sonntags-Registrierung: Montag zählt als erster Handelstag', async () => {
  const { g, reg } = await setup();
  g.market.phase = 'closed';
  const p = await reg('Sonntag');
  const d = g.day;
  assert.equal(g.unl.daysIn(p), 0);
  assert.equal(g.onb.dayNo(p), 1);
  g.day = d + 1; g.market.phase = 'continuous';   // Montag während des Handels
  assert.equal(g.unl.daysIn(p), 0, 'Montag läuft noch');
  assert.equal(g.onb.dayNo(p), 1, 'Montag ist Tag 1');
  g.market.phase = 'closed';                        // nach der Schlussauktion
  assert.equal(g.unl.daysIn(p), 1);
  assert.equal(g.onb.dayNo(p), 2);
});

test('Einstieg gestaffelt: spätere Aufgaben werden vorgemerkt und an ihrem Tag gutgeschrieben', async () => {
  const { g, reg } = await setup();
  g.market.phase = 'closed';
  const p = await reg('Staffel');
  const d = g.day;
  g.onb.event(p, 'stop');                         // Tag 2
  assert.ok(!p.onb.done.stop, 'noch nicht dran');
  assert.ok(p.onb.early.stop, 'vorgemerkt');
  const v = g.onb.view(p);
  assert.equal(v.dayNo, 1);
  assert.ok(v.tasks.find((t) => t.id === 'stop').later, 'als später markiert');
  assert.ok(!v.tasks.find((t) => t.id === 'buy').later, 'Kauf ist Tag 1');
  g.day = d + 1;                                    // Abend des ersten Handelstags → Tag 2
  g.onb.check(p);
  assert.ok(p.onb.done.stop, 'an Tag 2 gutgeschrieben');
  assert.ok(!p.onb.early?.stop);
});

test('Tagesaufgaben nach Börsenphase: abends keine Orderbuch-Aufgaben, am Wochenende Vormerken', async () => {
  const { g } = await setup();
  const fake = { g: { clock: { turbo: false }, cfg: { ...settings.game, timezone: TZ, eveningTrading: true } } };
  const dayLeft = g.prog.dayLeft.bind(fake);
  const morning = dayLeft(zonedTs(2027, 3, 3, 10, 0, TZ));     // Mittwoch
  const late = dayLeft(zonedTs(2027, 3, 3, 17, 10, TZ));
  const eve = dayLeft(zonedTs(2027, 3, 3, 19, 0, TZ));
  const night = dayLeft(zonedTs(2027, 3, 3, 23, 0, TZ));
  const sat = dayLeft(zonedTs(2027, 3, 6, 11, 0, TZ));
  assert.deepEqual([morning.slot, eve.slot, night.slot, sat.slot], ['a', 'b', 'c', 'w']);
  assert.ok(morning.book && morning.trade);
  assert.ok(!late.book && late.auction, '17:10: kein Orderbuch mehr, Schlussauktion noch');
  assert.ok(!eve.book && eve.trade && eve.evening, 'Abendhandel');
  assert.ok(!night.trade && !night.evening);
  const env = (left) => ({ open: true, left, cfg: settings.game, held: true, paper: true, tipsOpen: 0 });
  const def = (id) => QUESTS.daily.find((q) => q.id === id);
  assert.equal(questOk(def('d_maker'), env(morning)), true);
  assert.equal(questOk(def('d_maker'), env(eve)), false, 'Maker-Order abends nicht machbar');
  assert.equal(questOk(def('d_evening'), env(eve)), true);
  assert.equal(questOk(def('d_evening'), env(night)), false);
  assert.ok(def('d_plan'), 'Vormerken als Aufgabe');
});

test('Sammelmeldungen: Eröffnung und Schluss bündeln, eine Meldung kommt unverändert', async () => {
  const { g, clock, reg, sent } = await setup();
  const p = await reg('Bündel');
  const b = g.bundle;
  realtime(g, clock, 2027, 3, 1, 9, 1);              // Montag 09:01
  assert.equal(b.window()?.label, 'Eröffnungsauktion');
  clock.t = zonedTs(2027, 3, 1, 12, 0, TZ);
  assert.equal(b.window(), null, 'mittags kein Fenster');
  clock.t = zonedTs(2027, 3, 1, 17, 36, TZ);
  assert.equal(b.window()?.label, 'Handelsschluss');
  clock.t = zonedTs(2027, 3, 6, 9, 1, TZ);
  assert.equal(b.window(), null, 'Samstag nicht');
  // Schwall: 3 Auktions-Ausführungen und zwei Erfolge
  clock.t = zonedTs(2027, 3, 1, 9, 0, TZ);
  const ch = { toast: true, push: true, inbox: true };
  for (const s of ['AAA', 'BBB', 'CCC']) assert.equal(b.live(p.id, { type: 'fill', auction: true, symbol: s }).bundled, true);
  assert.equal(b.live(p.id, { type: 'fill', auction: false, symbol: 'DDD' }), null, 'eigener Handel nicht');
  assert.equal(b.live(p.id, { type: 'fill', auction: true, symbol: 'EEE', first: true }), null, 'erste Ausführung nicht');
  const r = b.notice(p, { kind: 'achievement' }, { title: 'Erfolg' }, ch);
  assert.equal(r.push, false); assert.equal(r.inbox, true, 'Posteingang bleibt');
  b.notice(p, { kind: 'achievement' }, { title: 'Erfolg 2' }, ch);
  assert.equal(b.notice(p, { kind: 'margin' }, {}, ch), null, 'Pflichtmeldung nicht');
  sent.length = 0;
  clock.t = zonedTs(2027, 3, 1, 9, 4, TZ);
  b.tick();
  const dig = sent.filter((m) => m.pid === p.id && m.type === 'notice' && m.item.kind === 'digest');
  assert.equal(dig.length, 1);
  assert.match(dig[0].item.title, /Eröffnungsauktion: 5 Meldungen/);
  assert.match(dig[0].item.text, /3 Ausführungen \(AAA, BBB, CCC\).*2 neue Erfolge/);
  // nur eine Meldung: unverändert
  clock.t = zonedTs(2027, 3, 1, 17, 31, TZ);
  b.notice(p, { kind: 'paper' }, { kind: 'paper', title: 'Zeitung' }, ch);
  sent.length = 0;
  clock.t = zonedTs(2027, 3, 1, 17, 40, TZ);
  b.tick();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].item.kind, 'paper');
  // abschaltbar
  settings.game.bundleBursts = false;
  clock.t = zonedTs(2027, 3, 1, 9, 1, TZ);
  assert.equal(b.window(), null);
  settings.game.bundleBursts = true;
  assert.equal(Bundler.text({ parts: { quest: 2, unlock: 1 }, fills: new Set() }), 'Freischaltung · 2 Aufgaben geschafft'.replace('Freischaltung', '1 Freischaltung'));
  settings.game.timeMode = 'turbo';
});

test('Push für Erfolge und Fortschritt ist standardmäßig aus', () => {
  const cat = NOTIF_CATS.find((c) => c.k === 'achievement');
  assert.equal(cat.def.push, false);
  assert.notEqual(cat.def.inbox, false, 'im Posteingang bleiben sie');
});

test('Hauptversammlung bleibt bis zur Vorbörse des nächsten Handelstags offen', async () => {
  const { g, clock } = await setup();
  realtime(g, clock, 2027, 3, 2, 10, 0);             // Dienstag 10:00
  const m = g.agm.announce(stock(g));
  assert.equal(m.endsAt, zonedTs(2027, 3, 3, 8, 0, TZ), 'Mittwoch 08:00 statt Dienstag 22:00');
  settings.game.timeMode = 'turbo';
});

test('Erste Order: vorgemerkt gilt bis zur Ausführung; erste Ausführung kommt einzeln und ruhig', async () => {
  const { g, reg, sent, clock } = await setup();
  const p = await reg('Erstorder');
  const s = stock(g);
  const ph = g.market.phase;
  g.market.phase = 'closed';
  g.placeOrder(p, { symbol: s.symbol, side: 'buy', type: 'limit', qty: 2, price: Math.round(s.last * 1.05 * 100) / 100, tif: 'day' });
  const open = s.book.openOrdersOf(p.id);
  assert.ok(open.length, 'Order liegt im Buch');
  assert.equal(open[0].tif, 'gtc', 'vorgemerkte erste Order: bis Ausführung');
  assert.ok(p.onb.firstOrder, 'erste Order gemerkt');
  g.market.phase = ph;
  // erste Ausführung: Hinweis ohne Bündelung, Live-Nachricht mit first
  for (let i = 0; i < 40 && g.market.phase !== 'continuous'; i++) { clock.t += 1000; g.tick(); }
  for (let i = 0; i < 5; i++) { clock.t += 1000; g.tick(); }
  const q = await reg('Erstkauf');
  sent.length = 0;
  g.placeOrder(q, { symbol: s.symbol, side: 'buy', type: 'market', qty: 1 });
  const fill = sent.find((m) => m.pid === q.id && m.type === 'fill');
  assert.ok(q.trades > 0, 'ausgeführt');
  assert.ok(fill?.first, 'erste Ausführung markiert');
  const n = sent.find((m) => m.pid === q.id && m.type === 'notice' && /erste Order/.test(m.item?.title ?? ''))?.item
    ?? (q.inbox ?? []).find((x) => /erste Order/.test(x.title ?? ''));
  assert.ok(n, 'eigene Rückmeldung');
});

test('Entscheidungskarte zu Zahlen eigener Werte: Frist, Kontext, Ticket-Vorbelegung, Rückmeldung', async () => {
  const { g, reg } = await setup();
  const p = await reg('Halter');
  const s = stock(g);
  p.positions[s.symbol] = { qty: 40, avgCost: s.last * 0.9 };
  s.fund.nextEarningsDay = g.day + 1;
  s.fund.analysts = { ...(s.fund.analysts ?? {}), target: s.last * 1.2 };
  const it = g.todo.items(p).find((x) => x.id === `dec-${s.symbol}-${g.day}`);
  assert.ok(it, 'Karte erscheint');
  assert.equal(it.group, 'today');
  assert.ok(it.deadline > g.clock.now(), 'mit Frist');
  assert.match(it.title, /halten, nachkaufen oder absichern/);
  assert.match(it.detail, /Quartalszahlen.*Kursziel der Analysten.*\+20 %.*40 Stück/);
  assert.deepEqual(it.decide.map((d) => d.k), ['hold', 'buy', 'hedge']);
  // Absichern: Stop-Loss für die ganze Position vorbelegt
  const r = g.todo.decide(p, it.id, 'hedge');
  assert.deepEqual({ side: r.prefill.side, type: r.prefill.type, qty: r.prefill.qty, symbol: r.prefill.symbol }, { side: 'sell', type: 'stop', qty: 40, symbol: s.symbol });
  assert.ok(!g.todo.items(p).some((x) => x.id === it.id), 'entschieden: Karte weg');
  assert.ok(g.todo.items(p).some((x) => x.id === `earn-${s.symbol}-${g.day + 1}` && x.group === 'watch'), 'Hinweis bleibt im Blick');
  assert.throws(() => g.todo.decide(p, it.id, 'hold'), /schon gefallen/);
  // nächster Handelstag: Rückmeldung
  g.day += 1;
  const fb = g.todo.items(p).find((x) => x.id === `decfb-${it.id}`);
  assert.ok(fb, 'Rückmeldung');
  assert.match(fb.title, /Absichern/);
  assert.match(fb.detail, /Kurs seitdem/);
  // Rivalen und Leerverkäufe: keine Karte
  const q = await reg('Leer');
  q.positions[s.symbol] = { qty: -10, avgCost: s.last };
  g.day -= 1;
  assert.ok(!g.todo.items(q).some((x) => x.decide));
});

test('Plan für Montag: nur an handelsfreien Tagen, Notizen mit Rückmeldung nach der Eröffnung', async () => {
  const { g, clock, reg } = await setup();
  const p = await reg('Planer');
  const s = stock(g), w = stock(g, 1);
  p.positions[s.symbol] = { qty: 10, avgCost: s.last };
  p.watch = [w.symbol];
  realtime(g, clock, 2027, 3, 6, 11, 0);             // Samstag
  const it = g.todo.items(p).find((x) => x.area === 'plan');
  assert.ok(it, 'Plan-Karte am Samstag');
  assert.equal(it.title, 'Plan für Montag');
  assert.equal(it.group, 'today', 'ohne Plan: heute fällig');
  assert.deepEqual(it.plan.rows.map((r) => r.symbol), [w.symbol, s.symbol], 'Watchlist, dann Depot');
  assert.throws(() => g.todo.plan(p, 'x'), /Notizen fehlen/);
  const r = g.todo.plan(p, [{ symbol: w.symbol, act: 'buy', text: 'Kauf unter Freitagsschluss' }, { symbol: 'FREMD', act: 'buy' }, { symbol: s.symbol, act: '', text: '' }]);
  assert.equal(r.plan.notes.length, 1, 'nur Werte aus Watchlist und Depot, leere Zeilen nicht');
  assert.equal(r.plan.for, g.day + 1);
  assert.equal(g.todo.items(p).find((x) => x.area === 'plan').group, 'watch', 'mit Plan: im Blick');
  // Montag nach der Eröffnung
  clock.t = zonedTs(2027, 3, 8, 9, 30, TZ);
  g.day += 1; g.market.phase = 'continuous';
  const fb = g.todo.items(p).find((x) => x.id === `planfb-${g.day}`);
  assert.ok(fb, 'Rückmeldung am Montag');
  assert.match(fb.detail, new RegExp(`${w.symbol} \\(kaufen\\)`));
  clock.t = zonedTs(2027, 3, 8, 12, 0, TZ);
  assert.throws(() => g.todo.plan(p, []), /handelsfreien/);
  settings.game.timeMode = 'turbo';
});
