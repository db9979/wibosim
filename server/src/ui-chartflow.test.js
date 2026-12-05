// Kursfluss im Chart: Gleiten des laufenden Kurses (chartview.js), pulsierender Punkt und Rücksicht auf
// „Bewegung reduzieren“ bzw. Sichtbarkeit (Quelltext-Prüfungen für candlechart.js und style.css).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLIDE_MS, easeOut, glideAt, glideTo, monoCurve } from '../public/js/chartview.js';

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

// ---------------------------------------------------------------- Kleinigkeiten: geglättete Linie, Volumen der laufenden Kerze
const bez = (a, b, c, d, t) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };

test('Geglättete Linie: geht durch alle Punkte, schwingt nie über Hoch/Tief hinaus, x läuft vorwärts', () => {
  let seed = 3;
  const R = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  let worst = 0;
  for (let k = 0; k < 3000; k++) {
    const pts = [];
    let x = 0;
    const n = 2 + Math.floor(R() * 40);
    for (let i = 0; i < n; i++) {
      x += 0.2 + R() * 25;
      const prev = pts.at(-1)?.[1] ?? 50;
      pts.push([x, R() < 0.25 ? prev : R() < 0.1 ? prev + 80 * (R() - 0.5) : prev + 4 * (R() - 0.5)]);
    }
    const segs = monoCurve(pts);
    assert.equal(segs.length, n - 1);
    segs.forEach((c, i) => {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      assert.equal(c[4], x1); assert.equal(c[5], y1);
      const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
      let px = x0;
      for (let t = 0; t <= 1.0001; t += 0.01) {
        const y = bez(y0, c[1], c[3], y1, t), xx = bez(x0, c[0], c[2], x1, t);
        worst = Math.max(worst, lo - y, y - hi);
        assert.ok(xx >= px - 1e-9, 'x läuft rückwärts');
        px = xx;
      }
    });
  }
  assert.ok(worst <= 1e-9, `Überschwingen ${worst}`);
  // flache Stücke bleiben flach, an Wendepunkten waagerecht
  const flat = monoCurve([[0, 10], [10, 10], [20, 15], [30, 15]]);
  assert.equal(flat[0][1], 10); assert.equal(flat[0][3], 10);
  assert.equal(flat[2][1], 15); assert.equal(flat[2][3], 15);
  assert.deepEqual(monoCurve([[0, 1]]), []);
});

test('Linie/Fläche nutzen die monotone Kurve; Volumenbalken der laufenden Kerze hervorgehoben und gleitend', () => {
  const c = read('js/candlechart.js');
  assert.match(c, /for \(const c of monoCurve\(pts\)\) ctx\.bezierCurveTo\(/);
  assert.match(c, /ctx\.globalAlpha = o\.liveBar && g\.i \+ g\.k >= n \? 0\.55 : 0\.28;/);
  assert.match(c, /v: g\.v \}\);/, 'Volumen der laufenden Kerze kommt aus dem Gleiten');
});
