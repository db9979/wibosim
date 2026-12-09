// Ereignisaufschlag der Hebelprodukte (derivatives.js, BALANCING.md Abschnitt 40): bekannte Termine des Basiswerts gehen
// als Kurssprung in die Volatilität ein, fallen nach dem Termin heraus (Vola-Crush) und stehen im Orderticket.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import '../test/tmpclean.js';
import path from 'node:path';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dvev-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { gapLoss, IDX } = await import('./derivatives.js');

Object.assign(settings.game, { dayMs: 60_000, tickMs: 1000, rivalsEnabled: false, ipoEveryDays: 0, agmEnabled: false, staticCorridor: 0.5, dynamicCorridor: 0.3, marketHaltPct: 0.5, recallsEnabled: false });
settings.news.enabled = false;

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-dve-'));
  const clock = { t: Date.now() };
  const g = new Game({ store: new Store(dir), now: () => clock.t, sendTo: () => {} });
  return { g, clock };
}
const prods = (g, u, kind) => [...g.derivs.products.values()].filter((x) => x.status === 'active' && x.u === u && x.kind === kind);
/** Call am Geld mit Laufzeit 1M auf u */
const atmCall = (g, u, tenor = '1M') => prods(g, u, 'call').filter((x) => x.tenor === tenor).sort((a, b) => Math.abs(a.strike - g.derivs.spot(u)) - Math.abs(b.strike - g.derivs.spot(u)))[0];
const fresh = (g) => { g.derivs.evCache = null; };   // Termine geändert: Zwischenspeicher verwerfen

test('Zahlen vor der Fälligkeit: höhere Volatilität, Aufschlag im Orderticket; Zahlen nach der Fälligkeit: kein Aufschlag', () => {
  const { g } = setup();
  const s = g.stocks.get('NVLT');
  const c = atmCall(g, 'NVLT');
  assert.ok(c && c.expDay - g.day >= 3, 'Call mit mindestens 3 Tagen Laufzeit');
  s.fund.nextEarningsDay = g.day + 2;
  s.fund.exDivDay = null;
  fresh(g);
  const q = g.derivs.quote(c), q0 = g.derivs.quote(c, { events: false });
  assert.ok(q.event, 'Ereignisaufschlag vorhanden');
  assert.equal(q.event.items[0].kind, 'earn');
  assert.equal(q.event.items[0].label, 'Quartalszahlen');
  assert.equal(q.event.items[0].jumpPct, 6);
  assert.ok(q.sigma > q0.sigma * 1.05, `Vola mit Termin ${q.sigma} > ohne ${q0.sigma}`);
  assert.ok(q.ask > q0.ask && q.bid > q0.bid, 'Geld und Brief höher');
  assert.ok(q.event.add > 0 && q.event.pct > 3, `Aufschlag ${q.event.pct} %`);
  // Ansicht fürs Orderticket
  const v = g.derivs.detail(c.id);
  assert.ok(v.event?.items?.length && v.event.pct > 0, 'Orderticket zeigt den Ereignisaufschlag');
  // Gesamtvarianz: σ²·T + (m · Sprung)²
  const T = g.derivs.daysLeft(c) / g.cfg.daysPerYear;
  const want = Math.sqrt(q0.sigma ** 2 + (1.2 * 0.06) ** 2 / T);
  assert.ok(Math.abs(q.sigma - want) < 1e-9, `${q.sigma} ≈ ${want}`);
  // Zahlen erst nach der Fälligkeit: kein Aufschlag
  s.fund.nextEarningsDay = c.expDay + 3;
  fresh(g);
  assert.equal(g.derivs.quote(c).event, null);
  // ausgeschaltet
  s.fund.nextEarningsDay = g.day + 2;
  g.cfg.derivEventOn = false;
  fresh(g);
  assert.equal(g.derivs.quote(c).event, null);
  g.cfg.derivEventOn = true;
});

test('Vola-Crush: Call kurz vor den Zahlen gekauft, Richtung richtig, trotzdem Verlust', () => {
  const { g } = setup();
  const s = g.stocks.get('NVLT');
  const c = atmCall(g, 'NVLT');
  s.fund.nextEarningsDay = g.day + 1;
  fresh(g);
  const S = g.derivs.spot('NVLT');
  const before = g.derivs.quote(c);
  assert.ok(before.event, 'Aufschlag vor den Zahlen');
  // Theta enthält den Crush: morgen ist der Termin vorbei
  assert.ok(before.theta < g.derivs.quote(c, { events: false }).theta, 'Zeitwertverlust bis morgen größer als ohne Termin');
  // Zahlen sind gemeldet (nächster Termin ein Quartal später, nach der Fälligkeit): Kurs +2 %, Laufzeit einen Tag kürzer
  s.fund.nextEarningsDay = c.expDay + 10;
  fresh(g);
  const after = g.derivs.quote(c, { spot: S * 1.02, days: g.derivs.daysLeft(c) - 1 });
  assert.equal(after.event, null, 'nach dem Termin kein Aufschlag mehr');
  assert.ok(after.bid < before.ask, `Geld danach ${after.bid} < gezahlter Brief ${before.ask}`);
  // ohne den Aufschlag hätte derselbe Kauf gewonnen
  const plain = g.derivs.quote(c, { events: false });
  assert.ok(after.bid > plain.ask, `ohne Ereignisaufschlag: ${after.bid} > ${plain.ask}`);
  // ein großer Sprung lohnt sich weiterhin
  assert.ok(g.derivs.quote(c, { spot: S * 1.12, days: g.derivs.daysLeft(c) - 1 }).bid > before.ask, 'großer Sprung: Gewinn');
});

test('Zahlentag fließt nicht in die laufende Schwankung ein', () => {
  const { g } = setup();
  const s = g.stocks.get('NVLT');
  const st = g.derivs.vol.NVLT;
  const v0 = st.v;
  st.last = s.close ?? s.last;
  s.close = st.last * 1.1;   // Sprung um 10 % zum Schluss
  s.fund.quarters.push({ label: 'T', eps: 1, est: 1, surprise: 0.1, day: g.day });
  g.derivs.onClose();
  assert.equal(st.v, v0, 'Varianz unverändert');
  assert.equal(st.last, s.close, 'Bezugskurs fortgeschrieben');
  // gewöhnlicher Tag: fortgeschrieben
  s.fund.quarters.at(-1).day = g.day - 5;
  s.close = st.last * 1.05;
  g.derivs.onClose();
  assert.ok(st.v > v0 * 0.92, 'Varianz fortgeschrieben');
});

test('Hauptversammlung, Parlamentsabstimmung, Ex-Tag und Zinsentscheid sind Termine', () => {
  const { g, clock } = setup();
  const s = g.stocks.get('NVLT');
  s.fund.nextEarningsDay = g.day + 200;
  s.fund.exDivDay = g.day + 1; s.fund.pendingDividend = 0.5;
  g.agm.state.meetings.push({ id: 'x1', symbol: 'NVLT', name: s.name, items: [], status: 'open', endsAt: clock.t + 30_000, votes: {} });
  g.pol.pipeline.push({ id: 'b1', stage: 'abstimmung', endsAt: clock.t + 20_000, p: 0.5, bill: { title: 'Testgesetz', effects: { [s.sector]: -0.06 } } });
  fresh(g);
  const kinds = g.derivs.events('NVLT').map((e) => e.kind).sort();
  assert.deepEqual(kinds, ['agm', 'bill', 'earn', 'exdiv'], 'alle bekannten Termine, auch spätere Zahlen');
  const bill = g.derivs.events('NVLT').find((e) => e.kind === 'bill');
  assert.ok(Math.abs(bill.jump - 0.03) < 1e-9, '|Wirkung| × √(p(1 − p)) = 6 % × 0,5');
  // andere Branche: keine Abstimmung
  const other = [...g.stocks.values()].find((x) => x.kind === 'stock' && x.sector !== s.sector && x.fund);
  other.fund.nextEarningsDay = g.day + 200; other.fund.exDivDay = null;
  assert.ok(!g.derivs.events(other.symbol).some((e) => e.kind === 'bill'));
  // WIBO-10: Zinsentscheid
  const ki = g.econ.nextCbDay() - g.day;
  const idx = g.derivs.events(IDX);
  if (ki > 0) assert.ok(idx.some((e) => e.kind === 'cb'), 'Zinsentscheid als Termin des WIBO-10');
  assert.ok(idx.every((e) => e.kind === 'cb'));
});

test('Turbos: Lückenaufschlag nur im Briefkurs, nur für nahe Termine', () => {
  const { g } = setup();
  const s = g.stocks.get('NVLT');
  s.fund.exDivDay = null;
  const t = prods(g, 'NVLT', 'long').map((x) => ({ x, q: g.derivs.quote(x, { events: false }) })).filter((o) => !o.q.ko).sort((a, b) => a.q.dist - b.q.dist)[0];
  assert.ok(t.q.dist < 0.15, 'Turbo mit kleinem Abstand');
  s.fund.nextEarningsDay = g.day + 1;
  fresh(g);
  const q = g.derivs.quote(t.x);
  assert.ok(q.event?.askOnly, 'Aufschlag im Brief');
  assert.equal(q.bid, t.q.bid, 'Geldkurs unverändert: Inhaber gewinnen nichts');
  assert.ok(q.ask > t.q.ask);
  // erwarteter Lückenverlust
  const add = gapLoss(t.q.dist, 1.2 * 0.06) * q.spot * t.x.ratio;
  assert.ok(Math.abs(q.ask - t.q.ask - add) < 0.002 + 1e-9, `${q.ask - t.q.ask} ≈ ${add}`);
  // Termin weiter weg: kein Aufschlag
  s.fund.nextEarningsDay = g.day + 5;
  fresh(g);
  assert.equal(g.derivs.quote(t.x).event, null);
  // Formel: weiter Abstand → kaum Lückenverlust
  assert.ok(gapLoss(0.5, 0.06) < 1e-12 && gapLoss(0, 0.06) > 0.02);
});
