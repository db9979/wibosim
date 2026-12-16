// Marktgesundheit (markthealth.js): Sammeln über einen echten Tageswechsel (Handelsstopp, Abstand, Lager, Speichern und
// Laden), Begrenzung auf HEALTH_KEEP Tage, alte Spielstände ohne Daten, Ampel-Logik. Die Admin-Route (nur für Admins)
// prüft diagnose.test.js am echten Server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import '../test/tmpclean.js';

process.env.NODE_ENV = 'test';
process.env.TIME_MODE = 'turbo';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mgh-'));
const { settings } = await import('./settings.js');
const { Store } = await import('./store.js');
const { Game } = await import('./game.js');
const { packedJson } = await import('./metapack.js');
const H = await import('./markthealth.js');
settings.news.enabled = false;
Object.assign(settings.game, { rivalsEnabled: false });

function world(dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wibosim-mgh-g-'))) {
  const clock = { t: Date.UTC(2026, 0, 5, 7, 0) };
  const store = new Store(dir);
  const g = new Game({ store, now: () => clock.t });
  const step = (n = 1) => { for (let i = 0; i < n; i++) { clock.t += 1000; g.tick(); } };
  return { g, store, dir, clock, step };
}
const untilPhase = (w, ph, max = 5000) => { for (let i = 0; i < max && w.g.market.phase !== ph; i++) w.step(); assert.equal(w.g.market.phase, ph); };

test('Tageswechsel: Handelsstopp je Klasse, Abstand, Lager und Kurssprünge landen in der Tageszeile, die einen Neustart übersteht', { timeout: 120_000 }, () => {
  const w = world();
  const { g } = w;
  untilPhase(w, 'continuous');
  const day = g.day;
  const stock = [...g.stocks.values()].find((s) => s.kind === 'stock' && !s.delisted && !s.allDay);
  const bond = [...g.stocks.values()].find((s) => s.kind === 'bond' && !s.delisted);
  g.ex.startVola(stock, 'Prüfung', 1, { kind: 'dynamisch' });
  g.ex.startVola(bond, 'Prüfung', 1, { kind: 'statisch' });
  g.ex.startVola(stock, 'Prüfung', 1, { kind: 'dynamisch' });   // läuft schon: kein zweiter Stopp
  assert.equal(g.health.cur.h[H.KLASSEN.indexOf('stock')], 1);
  assert.equal(g.health.cur.h[H.KLASSEN.indexOf('bond')], 1);
  // Lagerabschlag kippt in einer Minute (Zeitraffer: jeder Takt eine Probe): ein Sprung des Preisabschlags
  const other = [...g.stocks.values()].filter((s) => s.kind === 'commodity' && !s.delisted && !s.allDay && !s.volaEndsAt).sort((a, b) => b.vol - a.vol)[0];
  w.step();
  other.mmInv = 1e9;
  w.step();
  assert.ok(g.health.cur.sk[H.KLASSEN.indexOf('commodity')] >= 1, 'Sprung des Preisabschlags gezählt');
  // Tageswechsel
  for (let i = 0; i < 40000 && g.health.days.length === 0; i++) w.step();
  assert.equal(g.health.days.length, 1, 'eine Tageszeile');
  const r = g.health.days[0];
  assert.equal(r.d, day);
  // dazu können Stopps aus dem Handel der Bots kommen
  assert.ok(r.h[H.KLASSEN.indexOf('stock')] >= 1);
  assert.ok(r.h[H.KLASSEN.indexOf('bond')] >= 1);
  assert.ok(r.hs >= 2);
  assert.ok(r.gap[0] >= 0 && r.gap[2] >= r.gap[0], 'Abstand: Median und größter Wert');
  assert.ok(r.u[H.KLASSEN.indexOf('commodity')][1] > 0.99, 'Lager am Anschlag');
  assert.ok(Array.isArray(r.mmA));
  assert.equal(r.llm, null, 'ohne Sprachmodell keine Quote');
  // dieselbe Rechnung wie die Marktprüfung des Dauerlaufs (stockSample)
  const e = H.expand(r);
  assert.equal(e.stoppsEinzeln, r.h.reduce((a, b) => a + b, 0) - r.hm);
  assert.equal(e.stoppsJeKlasse.stock, r.h[0]);
  // Tageszähler neu, gespeichert, nach Neustart wieder da
  // im selben Takt kann nach dem Wechsel schon ein Stopp des neuen Tages fallen; entscheidend ist, dass neu gezählt wird
  const curSum = g.health.cur.h.reduce((a, b) => a + b, 0);
  assert.ok(curSum < r.h.reduce((a, b) => a + b, 0), `Tageszähler neu begonnen (${curSum})`);
  const saved = w.store.metaGet('mktHealth');
  assert.equal(saved.days.length, 1);
  g.flush(true);
  w.store.close();
  const w2 = world(w.dir);
  assert.equal(w2.g.health.days.length, 1);
  assert.deepEqual(w2.g.health.days[0].h, r.h);
  const v = w2.g.health.view();
  assert.equal(v.tage.length, 1);
  assert.equal(v.kennzahlen.find((k) => k.key === 'halts').wert, e.stoppsEinzeln);
  w2.store.close();
});

test('höchstens HEALTH_KEEP Tage, kleiner Meta-Eintrag', { timeout: 60_000 }, () => {
  const w = world();
  const { g } = w;
  for (let i = 0; i < H.HEALTH_KEEP + 15; i++) {
    g.day += 1;
    g.health.onHalt(g.stocks.values().next().value, null);
    g.health.dayClose(w.clock.t + i * 86_400_000);
  }
  assert.equal(g.health.days.length, H.HEALTH_KEEP);
  assert.equal(g.health.days.at(-1).d, g.day);
  assert.equal(g.health.days[0].d, g.day - H.HEALTH_KEEP + 1);
  // derselbe Tag noch einmal (zweiter Handelsschluss): ersetzt, verlängert nicht
  g.health.dayClose(w.clock.t);
  assert.equal(g.health.days.length, H.HEALTH_KEEP);
  const bytes = packedJson({ v: 1, days: g.health.days, cur: g.health.cur }).length;
  assert.ok(bytes < 40_000, `Meta-Eintrag ${bytes} Byte`);
  assert.equal(g.health.view().tage.length, H.HEALTH_VIEW_DAYS);
  w.store.close();
});

test('alter Spielstand ohne Daten und beschädigter Eintrag: leer, Ampel offen', { timeout: 60_000 }, () => {
  const w = world();
  const v = w.g.health.view();
  assert.deepEqual(v.tage, []);
  assert.equal(v.aufzeichnungAb, null);
  for (const k of v.kennzahlen) assert.equal(k.ampel, 'offen', k.key);
  w.store.metaPut('mktHealth', { days: 'kaputt', cur: { h: [1] } });
  w.g.flush(true);
  w.store.close();
  const w2 = world(w.dir);
  assert.deepEqual(w2.g.health.days, []);
  assert.equal(w2.g.health.cur.h.length, H.KLASSEN.length);
  w2.store.close();
});

test('Ampel: Schwellen, Mittel über sieben Tage, Lager als schlechtere von Auslastung und Aktienbestand, Ersatztexte', () => {
  const L = H.HEALTH_LIMITS;
  assert.equal(H.ampel(null, L.halts), 'offen');
  assert.equal(H.ampel(2, L.halts), 'gruen');
  assert.equal(H.ampel(2.01, L.halts), 'gelb');
  assert.equal(H.ampel(4, L.halts), 'gelb');
  assert.equal(H.ampel(4.5, L.halts), 'rot');
  assert.equal(H.ampel(0.12, L.abstand), 'gruen');
  assert.equal(H.ampel(0.2, L.abstand), 'gelb');
  assert.equal(H.ampel(0.31, L.abstand), 'rot');
  assert.equal(H.worse('gruen', 'gelb'), 'gelb');
  assert.equal(H.worse('rot', 'gelb'), 'rot');
  const n = H.KLASSEN.length;
  const row = (d, { h = 0, hm = 0, hw = 0, gap = 0.1, u = 0.2, mmMed = 0.001, mmMax = 0.01, jp = 0, sk = 0, llm = null } = {}) => ({
    d, s: 1, ts: d, h: [h, ...Array(n - 1).fill(0)], hm, hw, hs: h ? 1 : 0, u: H.KLASSEN.map(() => [u, u]), mmA: [mmMed, mmMax], gap: [gap, gap, gap * 2],
    jp: [jp, ...Array(n - 1).fill(0)], jpx: Array(n).fill(0), sk: [sk, ...Array(n - 1).fill(0)], skx: Array(n).fill(0), llm,
  });
  const by = (rows) => Object.fromEntries(H.kennzahlen(rows).map((k) => [k.key, k]));
  // sieben ruhige Tage nach drei unruhigen: nur die letzten sieben zählen
  let k = by([row(1, { h: 20 }), row(2, { h: 20 }), row(3, { h: 20 }), ...[4, 5, 6, 7, 8, 9, 10].map((d) => row(d, { h: 1 }))]);
  assert.equal(k.halts.wert, 1);
  assert.equal(k.halts.ampel, 'gruen');
  assert.equal(k.halts.reihe.length, 10);
  // marktweite Stopps zählen nicht als Einzelstopps, aber eigens
  k = by([row(1, { h: 120, hm: 118, hw: 1 })]);
  assert.equal(k.halts.wert, 2);
  assert.equal(k.marktweit.wert, 1);
  assert.equal(k.marktweit.ampel, 'gelb');
  // Abstand: letzter Tag
  k = by([row(1, { gap: 0.4 }), row(2, { gap: 0.12 })]);
  assert.equal(k.abstand.ampel, 'gruen');
  // Lager: Auslastung grün, Aktienbestand über der Dauerlauf-Grenze → gelb bzw. rot
  assert.equal(by([row(1)]).lager.ampel, 'gruen');
  assert.equal(by([row(1, { mmMed: 0.05 })]).lager.ampel, 'gelb');
  assert.equal(by([row(1, { mmMax: 0.5 })]).lager.ampel, 'rot');
  assert.equal(by([row(1, { u: 0.9 })]).lager.ampel, 'rot');
  // Sprünge
  assert.equal(by([row(1, { sk: 30 })]).skew.ampel, 'rot');
  assert.equal(by([row(1, { jp: 3 })]).spruenge.ampel, 'gruen');
  // Ersatztexte: Summe über die Tage, offen ohne Sprachmodell
  assert.equal(by([row(1)]).ersatz.ampel, 'offen');
  k = by([row(1, { llm: [90, 10] }), row(2, { llm: [50, 50] })]);
  assert.equal(k.ersatz.wert, 0.3);
  assert.equal(k.ersatz.ampel, 'gelb');
  assert.equal(by([row(1, { llm: [10, 90] })]).ersatz.ampel, 'rot');
  for (const x of H.kennzahlen([row(1)])) assert.ok(x.erklaerung && x.label && x.basis, x.key);
});
