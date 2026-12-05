// Kursfluss im Chart: Gleiten des laufenden Kurses (chartview.js), pulsierender Punkt und Rücksicht auf
// „Bewegung reduzieren“ bzw. Sichtbarkeit (Quelltext-Prüfungen für candlechart.js und style.css).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLIDE_MS, easeOut, glideAt, glideTo } from '../public/js/chartview.js';

const read = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url), 'utf8');
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test('Ease-out: beginnt bei 0, endet bei 1, steigt monoton und bremst zum Ende', () => {
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.equal(easeOut(-1), 0);
  assert.equal(easeOut(5), 1);
  assert.equal(easeOut(NaN), 1);
  let prev = 0;
  for (let i = 1; i <= 20; i++) { const e = easeOut(i / 20); assert.ok(e >= prev); prev = e; }
  assert.ok(easeOut(0.5) > 0.5, 'ease-out: in der ersten Hälfte schon mehr als die Hälfte');
  assert.ok(easeOut(0.1) - easeOut(0) > easeOut(1) - easeOut(0.9), 'am Anfang schneller als am Ende');
  assert.ok(GLIDE_MS >= 200 && GLIDE_MS <= 400);
});

test('Gleiten: von altem zu neuem Wert in GLIDE_MS, danach fertig', () => {
  const gl = { from: { c: 10, p: 10 }, to: { c: 11, p: 12 }, t0: 1000 };
  const a = glideAt(gl, 1000);
  assert.deepEqual(a.v, { c: 10, p: 10 });
  assert.equal(a.done, false);
  const m = glideAt(gl, 1000 + GLIDE_MS / 2);
  assert.ok(m.v.c > 10.5 && m.v.c < 11);
  assert.ok(m.v.p > 11 && m.v.p < 12);
  const e = glideAt(gl, 1000 + GLIDE_MS);
  assert.deepEqual(e.v, { c: 11, p: 12 });
  assert.equal(e.done, true);
  // ungültiger Startwert: sofort Ziel
  assert.equal(glideAt({ from: { c: NaN }, to: { c: 5 }, t0: 0 }, 0).v.c, 5);
});

test('Neues Ziel startet beim gezeigten Stand; neue Kerze ohne Gleiten, Kurs gleitet weiter', () => {
  const to1 = { c: 10, h: 10, l: 10, v: 5, p: 10 };
  const g1 = glideTo(null, to1, 1, 0);
  assert.deepEqual(glideAt(g1, 0).v, to1, 'ohne Vorgänger: kein Gleiten');
  const to2 = { c: 11, h: 11, l: 10, v: 8, p: 11 };
  const g2 = glideTo(g1, to2, 1, 1000);
  assert.deepEqual(g2.from, to1);
  // mitten im Gleiten neues Ziel: Start = gerade gezeigter Wert (kein Sprung)
  const mid = glideAt(g2, 1000 + GLIDE_MS / 3).v;
  const g3 = glideTo(g2, { c: 12, h: 12, l: 10, v: 9, p: 12 }, 1, 1000 + GLIDE_MS / 3);
  near(glideAt(g3, 1000 + GLIDE_MS / 3).v.c, mid.c);
  // neue Kerze (anderer Schlüssel): Kerzenwerte springen, der Kurs gleitet
  const g4 = glideTo(g3, { c: 13, h: 13, l: 13, v: 1, p: 13 }, 2, 1000 + GLIDE_MS / 3);
  assert.equal(g4.from.c, 13);
  assert.equal(g4.from.v, 1);
  near(g4.from.p, glideAt(g3, 1000 + GLIDE_MS / 3).v.p);
  assert.ok(g4.from.p < 13);
  // ohne Gleiten (reduzierte Bewegung, unsichtbar, anderer Wert)
  const g5 = glideTo(g4, { c: 20, h: 20, l: 20, v: 1, p: 20 }, 2, 2000, { jump: true });
  assert.deepEqual(glideAt(g5, 2000).v, { c: 20, h: 20, l: 20, v: 1, p: 20 });
});

test('Chart: Gleiten per requestAnimationFrame, Punkt per CSS, Bewegung reduzieren und Sichtbarkeit beachtet', () => {
  const c = read('js/candlechart.js');
  assert.match(c, /glideAt\(this\.gl, performance\.now\(\)\)/);
  assert.match(c, /prefers-reduced-motion: reduce/);
  assert.match(c, /const jump = !same \|\| reduced\(\) \|\| !this\.visible/);
  assert.match(c, /IntersectionObserver/);
  assert.match(c, /if \(!this\.visible\) \{ this\.dirty = true; return; \}/, 'weggescrollt: nicht zeichnen');
  assert.match(c, /if \(gv && !gv\.done\) this\.redraw\(\);/, 'nur während des Gleitens weitere Bilder');
  assert.match(c, /className = 'cc-pulse'/);
  const css = read('style.css');
  assert.match(css, /@keyframes cc-pulse/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.cc-pulse\.on::after \{ animation: none; \} \}/);
});
