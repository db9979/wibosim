// Lieferkette, reine Regeln (scrules.js) und Einkaufsindizes (scindex.js) – docs/LIEFERKETTE.md Abschnitt 11.1:
// Branchenkatalog vollständig, Stückrechnung ergibt genau die bisherige Höchstwirkung, Preisklassen ändern den
// Erwartungswert nicht, Indizes ohne Drift (Sprünge im Mittel 0, Terminpreis = Mittel der Pfade), Qualität im Mittel 60.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SECTORS } from './world.js';
import * as SR from './scrules.js';
import { ScIndex } from './scindex.js';
import { hrand } from './npcproducts.js';

const near = (a, b, eps, what) => assert.ok(Math.abs(a - b) <= eps, `${what}: ${a} ≠ ${b} (±${eps})`);
/** fester Zufall für Stichproben (kein Math.random) */
const uOf = (...k) => (slot) => hrand('test', ...k, slot);
function normal(...k) {
  const u1 = hrand('n1', ...k) + 1e-12, u2 = hrand('n2', ...k);
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

test('Katalog: alle Branchen, Anteile summieren zu 1, Stücklisten mit 2–3 Positionen, via nur bei Energie und Agrar', () => {
  assert.deepEqual(Object.keys(SR.SECTOR_SC).sort(), Object.keys(SECTORS).sort(), 'jede Branche aus world.js hat einen Eintrag');
  for (const [sec, sc] of Object.entries(SR.SECTOR_SC)) {
    near(Object.values(sc.inputs).reduce((a, b) => a + b, 0), 1, 1e-9, `Anteile ${sec}`);
    for (const id of Object.keys(sc.inputs)) assert.ok(SR.INDICES[id], `${sec}: Index ${id} unbekannt`);
    assert.ok(sc.small[2] > 0 && sc.large[2] >= sc.small[2], `${sec}: Einheitspreise`);
    assert.ok(sc.matK > 0 && sc.matK < 1, `${sec}: Materialanteil`);
    for (let i = 0; i < 200; i++) {
      const bill = SR.pickBill(sec, uOf(sec, i));
      const n = Object.keys(sc.inputs).length;
      if (sc.fixed) assert.equal(bill.length, n, `${sec}: feste Stückliste mit allen Positionen`);
      else assert.ok(bill.length >= 2 && bill.length <= 3, `${sec}: ${bill.length} Positionen`);
      near(bill.reduce((a, b) => a + b.share, 0), 1, 1e-9, `${sec}: Stückliste summiert`);
      const top = Object.entries(sc.inputs).sort((a, b) => b[1] - a[1])[0][0];
      assert.equal(bill[0].in, top, `${sec}: größtes Vorprodukt immer dabei`);
      assert.equal(new Set(bill.map((b) => b.in)).size, bill.length, `${sec}: keine Position doppelt`);
      for (const b of bill) assert.equal(b.via, SR.INDICES[b.in].via ?? null);
      assert.ok(SR.STORES[SR.storeOf(sec, bill, i % 2 === 0)], `${sec}: Lagerart`);
    }
  }
  for (const [id, x] of Object.entries(SR.INDICES)) if (x.via) assert.ok(['agrar', 'strom', 'gas', 'oel'].includes(id), `via nur bei Energie und Agrar: ${id}`);
  // Beispiele aus der Tabelle 3.2
  assert.equal(SR.storeOf('consumer', [{ in: 'agrar', share: 1 }]), 'verderblich');
  assert.equal(SR.storeOf('tech', [], false), 'digital');
  assert.equal(SR.storeOf('tech', [], true), 'normal');
  assert.equal(SR.storeOf('industry', []), 'sperrig');
  assert.equal(SR.storeOf('banks', []), 'digital');
});

test('Stückrechnung: Vpk · (P − k) = peak · E0 in allen Klassen und Einheiten, t(age) = peak · w', () => {
  for (const sec of Object.keys(SR.SECTOR_SC)) for (const cls of Object.keys(SR.CLASSES)) for (const big of [false, true]) {
    const peak = 0.05, E0 = 3_250_000;
    const u = SR.calcUnit({ sector: sec, cls, big, peak, E0 });
    near(u.Vpk * (u.P - u.k), peak * E0, 1e-6 * E0, `${sec}/${cls}/${big}`);
    near((u.P - u.k) / u.P, SR.CLASSES[cls].m, 1e-12, 'Stückmarge');
    for (const w of [0.4, 0.55, 0.75, 1, 0.25]) near(SR.dbOf(u, peak * w) / E0, peak * w, 1e-12, 't = DB / E0');
    near(SR.volumeOf(u, peak), u.Vpk, 1e-9 * u.Vpk, 'Absatz in der Reife');
  }
  // Preisklasse: gleicher Beitrag, andere Zerlegung (günstig = mehr Menge, hochwertig = weniger)
  const a = SR.calcUnit({ sector: 'industry', cls: 'guenstig', peak: 0.05, E0: 1e6 });
  const b = SR.calcUnit({ sector: 'industry', cls: 'hochwertig', peak: 0.05, E0: 1e6 });
  assert.ok(a.Vpk > b.Vpk, 'günstig verkauft mehr Stück');
  near(a.Vpk * (a.P - a.k), b.Vpk * (b.P - b.k), 1e-6, 'gleicher Deckungsbeitrag');
  assert.equal(SR.defaultCls('premium'), 'hochwertig');
  assert.equal(SR.defaultCls('masse'), 'mittel');
  assert.ok(SR.passOn('hochwertig', 1) <= 0.8 && SR.passOn('guenstig', 0.5) === 0.25);
});

test('Qualität: im Mittel 60 bei Standardwahl, Eingang für die Zufriedenheit im Mittel 0 in jeder Preisklasse', () => {
  const sig = ['stark', 'ordentlich', 'schwach'];
  const w = [0.3, 0.45, 0.25];
  const draw = (u) => { let x = u; for (let i = 0; i < 3; i++) { x -= w[i]; if (x <= 0) return sig[i]; } return 'ordentlich'; };
  let sum = 0;
  const N = 40_000;
  const per = { guenstig: 0, mittel: 0, hochwertig: 0 };
  for (let i = 0; i < N; i++) {
    const q = SR.qualityOf({ sigs: [draw(hrand('s1', i)), draw(hrand('s2', i))], modes: ['plan', 'plan'], z: normal('q', i) });
    sum += q;
    for (const cls of Object.keys(per)) per[cls] += SR.qualityInput([{ q, cls, cur: 0.04 }], 0.15);
  }
  near(sum / N, 60, 0.15, 'mittlere Qualität');
  for (const [cls, v] of Object.entries(per)) near(v / N, 0, 0.06, `Zufriedenheit im Mittel (${cls})`);
  // Führung wirkt: gründlich, hohes Budget, starker Technikvorstand heben die Qualität
  assert.ok(SR.qualityOf({ modes: ['gruendlich', 'gruendlich'], budget: 'hoch', tech: 3 }) > SR.qualityOf({ modes: ['zuegig', 'zuegig'], budget: 'knapp', tech: 1 }));
  assert.equal(SR.qualityOf({ z: 99 }), SR.Q_MAX);
  // Produkte von vor Stufe 0 zählen nicht; ohne neue Produkte genau 0
  assert.equal(SR.qualityInput([{ q: 60, cls: 'hochwertig', cur: 0.05, qOld: true }]), 0);
  assert.equal(SR.qualityInput([]), 0);
  // Abschlag unter dem Anspruch, gekappt
  assert.ok(SR.qualityInput([{ q: 45, cls: 'hochwertig', cur: 0.05 }]) < SR.qualityInput([{ q: 45, cls: 'guenstig', cur: 0.05 }]));
  assert.ok(SR.qualityInput([{ q: 20, cls: 'hochwertig', cur: 0.05 }]) >= -6);
  assert.equal(SR.inheritQ(60, 80), 66);
});

test('Nachfolger: Übernahme läuft in vier Quartalen aus, Autopilot-Empfehlung im Rahmen', () => {
  assert.equal(SR.carryFade(0), 1);
  assert.equal(SR.carryFade(2), 0.5);
  assert.equal(SR.carryFade(4), 0);
  near(SR.carryT({ predW: 1, residual: 0.25, predPeak: 0.05, predE0: 2e6, succE0: 2e6, K: 0.5 }), 0.5 * 0.75 * 0.05, 1e-12, 'Übernahme');
  assert.equal(SR.carryT({ predW: 0.25, residual: 0.25, predPeak: 0.05 }), 0);
  // gleiches Maß wie der Verlust des Vorgängers: geschrumpfte oder gewachsene Firma ändert die Übernahme nicht
  near(SR.carryT({ predW: 1, residual: 0.25, predPeak: 0.05, predE0: 2e6, succE0: 1e4, K: 0.5 }), 0.5 * 0.75 * 0.05, 1e-12, 'ohne E0-Verhältnis');
  assert.equal(SR.carryT({ predW: NaN, residual: 0.25, predPeak: 0.05 }), 0, 'kein NaN');
  // Preisklasse: nur eigene Schlüssel (keine Prototyp-Namen aus Anfragen)
  for (const bad of ['__proto__', 'constructor', 'toString', 'luxus', '', null, undefined, 1]) assert.equal(SR.isCls(bad), false, String(bad));
  for (const ok of Object.keys(SR.CLASSES)) assert.ok(SR.isCls(ok));
  const u = SR.calcUnit({ sector: 'industry', cls: '__proto__', peak: 0.05, E0: 1e6 });
  assert.ok(Number.isFinite(u.P) && Number.isFinite(u.Vpk), 'unbekannte Klasse rechnet als mittel');
  assert.ok(Number.isFinite(SR.qualityInput([{ q: 70, cls: 'constructor', cur: 0.05 }])));
  assert.equal(SR.autoRec({ opts: [{ id: 'a' }, { id: 'b' }], rec: 'b' }), 'b');
  assert.equal(SR.autoRec({ opts: [{ id: 'a' }, { id: 'b' }], rec: 'x' }), 'a');
  assert.equal(SR.autoRec({ opts: [] }), null);
  assert.ok(SR.prioOf('ausfall') < SR.prioOf('vertragsende') && SR.prioOf('vertragsende') < SR.prioOf('angebot'));
});

test('Einkaufsindizes: Sprünge im Mittel 0, Terminpreis = Mittel vieler Pfade, im Rahmen, aus = flach', () => {
  for (const k of SR.DYN_INDICES) {
    const p = SR.INDICES[k];
    near(p.pUp * p.up, p.pDn * p.dn, 1e-12, `Sprünge ${k}`);
  }
  // aus (Stufe 0): alle Indizes bleiben bei 0
  const flat = new ScIndex({ cfg: { firmScPrices: false, quarterDays: 21 }, day: 1, season: { n: 1 } });
  for (let d = 1; d < 50; d++) flat.day(d);
  for (const x of flat.view().list) if (x.x != null) assert.equal(x.x, 0, `${x.id} flach`);
  // an: Terminpreis in h Tagen = Mittel der simulierten Pfade (±1 %), Werte endlich und im Rahmen
  const g = { cfg: { firmScPrices: true, quarterDays: 21 }, day: 0, season: { n: 1 } };
  const H = 30, N = 1500;
  const start = new ScIndex(g, { seed: 11 });
  for (let d = 1; d <= 40; d++) start.day(d);
  const fwd = Object.fromEntries(SR.DYN_INDICES.map((k) => [k, start.forward(k, H)]));
  const mean = Object.fromEntries(SR.DYN_INDICES.map((k) => [k, 0]));
  for (let i = 0; i < N; i++) {
    const ix = new ScIndex(g, structuredClone({ ...start.snapshot(), seed: 1000 + i }));
    for (let d = 41; d <= 40 + H; d++) ix.step(d, 21);
    for (const k of SR.DYN_INDICES) {
      const p = SR.INDICES[k];
      mean[k] += 1 + ix.raw(k) + (p.couple ? p.couple.k * ix.raw(p.couple.to) : 0);
      const x = ix.x(k);
      assert.ok(Number.isFinite(x) && x >= SR.X_MIN && x <= SR.X_MAX, `${k}: ${x}`);
    }
  }
  for (const k of SR.DYN_INDICES) near(mean[k] / N, fwd[k], 0.01, `Terminpreis ${k}`);
  // Netzentgelte: eine Stufe je Saison, höchstens ±4 %
  assert.ok(Math.abs(start.x('netz')) <= 0.04 + 1e-9);
  assert.equal(start.x('agrar'), null, 'Agrar nur Anzeige');
  // langer Lauf ohne Drift: Mittel über viele Tage und Indizes nahe 0
  const long = new ScIndex(g, { seed: 5 });
  let s = 0, n = 0;
  for (let d = 1; d <= 6000; d++) { long.day(d); for (const k of SR.DYN_INDICES) { s += long.raw(k); n++; } }
  near(s / n, 0, 0.03, 'Indizes im Mittel');
});
