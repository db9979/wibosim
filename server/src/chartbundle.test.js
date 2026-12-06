// Tageschart (1T): bei vielen Kerzen im Bild zu 2- bzw. 5-Minuten-Kerzen bündeln (chartview.js bucketBars, bundleFor,
// pickRes mit Bündelstufen) und breitere Kerzenkörper (bodyWidth).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { bucketBars, bundleFor, bundleLevels, pickRes, bodyWidth, BUNDLE_MAX, RES_MIN, RES_UP } = await import('../public/js/chartview.js');

const M = 60_000;
const T0 = Date.UTC(2026, 11, 7, 9, 3);   // 09:03 – nicht auf einer 5-Minuten-Grenze

/** reproduzierbare Minutenkerzen mit Lücken (Minuten ohne Umsatz fehlen) */
function minuteBars(n, seed = 7) {
  let s = seed, px = 366;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = [];
  for (let i = 0; i < n; i++) {
    if (i % 17 === 11) continue;   // Lücke
    const o = px, c = o * (1 + (r() - 0.5) * 0.006);
    out.push({ t: T0 + i * M, o, h: Math.max(o, c) * (1 + r() * 0.002), l: Math.min(o, c) * (1 - r() * 0.002), c, v: Math.round(r() * 500) });
    px = c;
  }
  return out;
}

test('Bündeln: Eröffnung der ersten, Schluss der letzten, Hoch/Tief/Umsatz über alle Minuten der Gruppe', () => {
  const bars = minuteBars(130);
  for (const k of [2, 5]) {
    const ms = k * M, agg = bucketBars(bars, ms);
    // jede Gruppe beginnt auf einem Vielfachen der Kerzenlänge, aufsteigend, ohne leere Gruppen
    for (let i = 0; i < agg.length; i++) {
      assert.equal(agg[i].t % ms, 0);
      if (i) assert.ok(agg[i].t > agg[i - 1].t);
      const src = bars.filter((b) => b.t >= agg[i].t && b.t < agg[i].t + ms);
      assert.ok(src.length > 0 && src.length <= k);
      assert.equal(agg[i].o, src[0].o, 'Eröffnung = erste Minute');
      assert.equal(agg[i].c, src[src.length - 1].c, 'Schluss = letzte Minute');
      assert.equal(agg[i].h, Math.max(...src.map((b) => b.h)));
      assert.equal(agg[i].l, Math.min(...src.map((b) => b.l)));
      assert.equal(agg[i].v, src.reduce((a, b) => a + b.v, 0), 'Umsatz summiert');
    }
    // nichts geht verloren
    assert.equal(agg.reduce((a, b) => a + b.v, 0), bars.reduce((a, b) => a + b.v, 0));
    assert.equal(agg[0].o, bars[0].o);
    assert.equal(agg[agg.length - 1].c, bars[bars.length - 1].c);
  }
  // 09:03 und 09:04 gehören zur 2-Minuten-Kerze 09:02, 09:03 und 09:04 zur 5-Minuten-Kerze 09:00
  assert.equal(bucketBars(bars, 2 * M)[0].t, T0 - M);
  assert.equal(bucketBars(bars, 5 * M)[0].t, T0 - 3 * M);
  // Kerzen ohne Umsatzangabe zählen als 0; die Eingabe bleibt unverändert
  const two = [{ t: 0, o: 1, h: 2, l: 0.5, c: 1.5 }, { t: M, o: 1.5, h: 1.8, l: 1.2, c: 1.6, v: 3 }];
  const copy = JSON.parse(JSON.stringify(two));
  assert.deepEqual(bucketBars(two, 2 * M), [{ t: 0, o: 1, h: 2, l: 0.5, c: 1.6, v: 3 }]);
  assert.deepEqual(two, copy);
});

test('Bündelstufe für „Alles“: feinste Stufe mit höchstens 120 Kerzen', () => {
  assert.deepEqual(bundleLevels(M), [5 * M, 2 * M]);
  assert.equal(BUNDLE_MAX, 120);
  assert.equal(bundleFor(0, M), M);
  assert.equal(bundleFor(120, M), M);
  assert.equal(bundleFor(121, M), 2 * M);
  assert.equal(bundleFor(130, M), 2 * M, 'Spielerfall: 130 Minuten → 2-Minuten-Kerzen');
  assert.equal(bundleFor(240, M), 2 * M);
  assert.equal(bundleFor(241, M), 5 * M);
  assert.equal(bundleFor(1440, M), 5 * M, 'ganzer Krypto-Tag: 5 Minuten (288 Kerzen) – gröber wird nicht gebündelt');
});

test('Auflösung beim Zoomen: über 120 Kerzen gröber, beim Hineinzoomen wieder feiner (mit Abstand)', () => {
  const L = [5 * M, 2 * M, M, 30_000, 15_000, 5_000];
  const B = { base: M, max: BUNDLE_MAX };
  const pick = (cur, span, full = false) => pickRes(cur, L, span, () => true, RES_MIN, full, B);
  // Minutenkerzen
  assert.equal(pick(M, 100), M);
  assert.equal(pick(M, 120), M);
  assert.equal(pick(M, 130), 2 * M, '130 Minutenkerzen im Bild → 2 Minuten');
  assert.equal(pick(M, 300), 5 * M, 'sehr viele → gleich 5 Minuten');
  assert.equal(pick(M, RES_MIN), 30_000, 'Zoom-Anschlag: weiter wie bisher zu feinen Kerzen');
  // 2-Minuten-Kerzen: nach dem Wechsel stabil, feiner erst ab höchstens 120 / RES_UP Minutenkerzen
  assert.equal(pick(2 * M, 65), 2 * M, 'direkt nach dem Wechsel bleibt es');
  assert.equal(pick(2 * M, 50), 2 * M, '100 Minuten: noch im Abstand');
  assert.equal(pick(2 * M, Math.floor(BUNDLE_MAX / RES_UP / 2)), M, 'hineingezoomt → wieder Minuten');
  assert.equal(pick(2 * M, RES_MIN), M, 'am Anschlag der 2-Minuten-Stufe → Minuten');
  assert.equal(pick(2 * M, 121), 5 * M);
  // 5-Minuten-Kerzen
  assert.equal(pick(5 * M, 288, true), 5 * M, 'ganzer Tag');
  assert.equal(pick(5 * M, 40), 5 * M, '200 Minuten: bleibt (2-Minuten-Kerzen wären 100 > 92)');
  assert.equal(pick(5 * M, 30), 2 * M, '150 Minuten → 75 2-Minuten-Kerzen');
  assert.equal(pick(5 * M, RES_MIN), 2 * M, 'Anschlag der 5-Minuten-Stufe (100 Minuten) → 2 Minuten');
  assert.equal(pick(5 * M, 18), M, '90 Minuten → gleich Minutenkerzen');
  // nach jedem Wechsel sofort stabil (kein Hin und Her)
  for (const span of [121, 150, 200, 240, 241, 400, 1440]) {
    const a = pick(M, span), b = pick(a, (span * M) / a);
    assert.equal(b, a, `${span} Minuten: ${a / M} → ${b / M}`);
  }
  // feine Stufen unverändert: von 30 s zurück zu Minuten wie bisher
  assert.equal(pick(30_000, 2 * RES_MIN * RES_UP), M);
  // ohne Bündelstufen (Aufruf wie bisher) bleibt alles beim Alten
  assert.equal(pickRes(M, [M, 30_000], 500), M);
});

test('Kerzenkörper: rund drei Viertel des Platzes, mindestens 1 px Abstand', () => {
  for (const slot of [3, 4.6, 6, 8.5, 14, 20]) {
    const w = bodyWidth(slot);
    assert.ok(slot - w >= 1 - 1e-9, `Platz ${slot}: Abstand ${slot - w}`);
    if (slot >= 4) assert.ok(w / slot >= 0.7 - 1e-9 && w / slot <= 0.75 + 1e-9, `Platz ${slot}: ${w}`);
  }
  assert.equal(bodyWidth(1.5), 1, 'sehr schmal: mindestens 1 px');
  assert.equal(bodyWidth(60), 28, 'höchstens 28 px');
});

test('Einbindung: Handel bündelt im 1T und nennt „5-Min-Kerzen“ im Chart-Kopf', () => {
  const src = readFileSync(new URL('../public/js/trade.js', import.meta.url), 'utf8');
  assert.match(src, /bucketBars\(day, ms\)/, 'Minutenkerzen werden gebündelt');
  assert.match(src, /-Min`/, 'Hinweis „N-Min-Kerzen“');
  assert.match(src, /full: bundleFor\(/);
  const cc = readFileSync(new URL('../public/js/candlechart.js', import.meta.url), 'utf8');
  assert.match(cc, /bodyWidth\(slot \* k\)/);
  assert.match(cc, /max: R\.max/);
});
