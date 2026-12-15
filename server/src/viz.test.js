// Datengrafiken (public/js/viz/*) ohne Browser: Treemap-Flächen proportional und im Rahmen, „Weitere“ für kleine
// Kacheln, Farbskala lesbar; Halbrund mit richtiger Sitzzahl, Sitze im Halbkreis ohne Überlappung, Stimmenverteilung;
// Ring-Winkel summieren sich auf 360°; Depotverlauf: Rendite seit Start und Zuordnung der Trades zum Handelstag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { squarify, heatLayout, heatColor, textOn, contrast, HEAT, MORE } from '../public/js/viz/treemap.js';
import { hemiSeats, hemiOrder, splitVotes, majority, hemiSvg } from '../public/js/viz/hemicycle.js';
import { donutAngles, foldSegments, donutSvg } from '../public/js/viz/donut.js';
import { perfPoints, perfMarks, perfSvg, niceTicks } from '../public/js/viz/perf.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const inside = (r, R, eps = 1e-6) => r.x >= R.x - eps && r.y >= R.y - eps && r.x + r.w <= R.x + R.w + eps && r.y + r.h <= R.y + R.h + eps;

test('Squarify: Flächen proportional zu den Werten, alles im Rahmen, ohne Überlappung', () => {
  const vals = [500, 260, 180, 120, 90, 60, 33, 20, 9, 4, 1];
  const R = { x: 10, y: 5, w: 400, h: 300 };
  const rs = squarify(vals, R);
  const tot = vals.reduce((a, b) => a + b, 0);
  assert.equal(rs.length, vals.length);
  rs.forEach((r, i) => {
    assert.ok(inside(r, R), `Kachel ${i} im Rahmen`);
    assert.ok(near(r.w * r.h, (vals[i] / tot) * R.w * R.h, 1e-6), `Fläche ${i} proportional`);
  });
  assert.ok(near(rs.reduce((a, r) => a + r.w * r.h, 0), R.w * R.h));
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const a = rs[i], b = rs[j];
    const ov = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    assert.ok(ov < 1e-6, `Kacheln ${i}/${j} überlappen`);
  }
  // Reihenfolge der Eingabe bleibt erhalten, Nullen bekommen keine Fläche
  const z = squarify([0, 5, 0, 5], { x: 0, y: 0, w: 10, h: 10 });
  assert.equal(z[0].w * z[0].h, 0);
  assert.ok(near(z[1].w * z[1].h, 50));
  assert.deepEqual(squarify([], R), []);
});

test('Marktkarte: Branchenblöcke im Rahmen, Kacheln im Block, kleine Werte unter „Weitere“, Mindestgröße', () => {
  const secs = ['tech', 'banks', 'energy', 'pharma', 'auto'];
  const stocks = Array.from({ length: 48 }, (_, i) => ({ sym: `S${i}`, sector: secs[i % secs.length], v: 1e9 / (1 + i) ** 1.6 }));
  const W = 360, H = 440, minW = 46, minH = 32;
  const L = heatLayout(stocks, { w: W, h: H, minW, minH, gap: 2, head: 16 });
  const syms = new Set([...L.groups.flatMap((g) => g.tiles.map((t) => t.sym)), ...L.more]);
  assert.equal(syms.size, stocks.length, 'jede Aktie genau einmal (Kachel oder Weitere)');
  assert.ok(L.more.length > 0, 'kleine Werte gebündelt');
  const more = L.groups.find((g) => g.key === MORE);
  assert.ok(more && more.w * more.h >= minW * minH, 'Sammelkachel antippbar groß');
  for (const g of L.groups) {
    assert.ok(inside(g, { x: 0, y: 0, w: W, h: H }), `Block ${g.key} im Rahmen`);
    for (const t of g.tiles) {
      assert.ok(inside(t, g), `${t.sym} im Block ${g.key}`);
      assert.ok(t.w * t.h >= minW * minH * 0.55, `${t.sym} nicht winzig (${t.w.toFixed(0)}×${t.h.toFixed(0)})`);
    }
  }
  // Flächen innerhalb eines Blocks proportional zum Börsenwert
  const big = L.groups.filter((g) => g.key !== MORE).sort((a, b) => b.tiles.length - a.tiles.length)[0];
  const area = (t) => (t.w + 2) * (t.h + 2);
  const v = (s) => stocks.find((x) => x.sym === s).v;
  const [a, b] = big.tiles;
  assert.ok(Math.abs(area(a) / area(b) - v(a.sym) / v(b.sym)) / (v(a.sym) / v(b.sym)) < 0.25, 'Verhältnis der Flächen ≈ Verhältnis der Werte');
  // hard: keine Kachel unter der Mindestkante (Tippziel am Handy)
  const H2 = heatLayout(stocks, { w: 340, h: 400, minW: 46, minH: 34, hard: 32 });
  for (const g of H2.groups) for (const t of g.tiles) assert.ok(t.w >= 32 && t.h >= 32, `${t.sym} ${t.w.toFixed(1)}×${t.h.toFixed(1)}`);
  assert.equal(new Set([...H2.groups.flatMap((g) => g.tiles.map((t) => t.sym)), ...H2.more]).size, stocks.length);
  // ohne kleine Werte: kein „Weitere“
  const even = heatLayout(secs.map((s, i) => ({ sym: `E${i}`, sector: s, v: 100 })), { w: 400, h: 300 });
  assert.equal(even.more.length, 0);
  assert.ok(!even.groups.some((g) => g.key === MORE));
});

test('Farbskala: Vorzeichen getrennt, 0 grau, Schrift mit genug Kontrast in beiden Themen', () => {
  for (const th of ['dark', 'light']) {
    assert.equal(heatColor(0, th), HEAT[th].mid);
    assert.equal(heatColor(Number.NaN, th), HEAT[th].mid);
    assert.equal(heatColor(10, th), HEAT[th].pos[1]);
    assert.equal(heatColor(-10, th), HEAT[th].neg[1]);
    assert.notEqual(heatColor(1, th), heatColor(-1, th));
    for (const c of [-5, -2, -0.6, 0, 0.6, 2, 5]) {
      const bg = heatColor(c, th);
      assert.match(bg, /^#[0-9a-f]{6}$/);
      assert.ok(contrast(bg, textOn(bg)) >= 4.5, `${th} ${c} %: Kontrast ${contrast(bg, textOn(bg)).toFixed(2)}`);
    }
  }
});

test('Halbrund: Sitzzahl, Halbkreis, Reihenfolge links → rechts, Sitze überlappen nicht', () => {
  for (const n of [1, 7, 50, 200, 601]) {
    const { seats, r } = hemiSeats(n);
    assert.equal(seats.length, n);
    for (const s of seats) {
      const d = Math.hypot(s.x, s.y);
      assert.ok(s.y <= 1e-9 && d <= 1 + 1e-9 && d >= 0.39, `Sitz im Halbring (${s.x.toFixed(2)}, ${s.y.toFixed(2)})`);
    }
    for (let i = 1; i < seats.length; i++) assert.ok(seats[i].a <= seats[i - 1].a + 1e-12, 'nach Winkel sortiert');
    if (n >= 50) {
      let minD = Infinity;
      for (let i = 0; i < seats.length; i++) for (let j = i + 1; j < seats.length; j++) minD = Math.min(minD, Math.hypot(seats[i].x - seats[j].x, seats[i].y - seats[j].y));
      assert.ok(minD >= 2 * r, `Abstand ${minD.toFixed(4)} ≥ Durchmesser ${(2 * r).toFixed(4)}`);
    }
  }
  assert.deepEqual(hemiSeats(0).seats, []);
  assert.equal(majority(200), 101);
  assert.equal(majority(201), 101);
  const ord = hemiOrder([{ id: 'a', seats: 50, pos: { markt: 0.5 } }, { id: 'b', seats: 60, pos: { markt: -0.4 } }, { id: 'c', seats: 70, pos: { markt: 0.1 } }, { id: 'd', seats: 0 }], ['c', 'a']);
  assert.deepEqual(ord.map((p) => p.id), ['c', 'a', 'b'], 'Regierung zuerst, dann nach Marktposition');
  const svg = hemiSvg(ord.map((p) => ({ ...p, short: p.id.toUpperCase(), color: '#336699', gov: p.id !== 'b' })), { total: 180 });
  assert.equal((svg.match(/<use class="vz-seat/g) ?? []).length, 180, 'eine Figur je Sitz');
  assert.match(svg, /<symbol id="vzf-s"/, 'Figur als Symbol');
  assert.match(svg, /--sk:#[0-9a-f]{6}/, 'Hautton je Figur');
  assert.match(svg, /Mehrheit ab 91/);
});

test('Stimmen je Fraktion: Summe = Sitze, Ja zuerst', () => {
  for (const [n, y, a] of [[37, 0.62, 0], [12, 0.5, 0.25], [1, 0.49, 0], [80, 1, 0], [80, 0, 0.1]]) {
    const v = splitVotes(n, { yes: y, abstain: a });
    assert.equal(v.length, n);
    assert.ok(Math.abs(v.filter((x) => x === 'y').length - y * n) <= 1);
    const firstNo = v.indexOf('n');
    if (firstNo >= 0) assert.ok(!v.slice(firstNo).includes('y'), 'Ja-Sitze vor Nein-Sitzen');
  }
  const svg = hemiSvg([{ id: 'x', short: 'X', color: '#123456', seats: 10 }, { id: 'y', short: 'Y', color: '#654321', seats: 10 }], { total: 20, votes: { x: { yes: 1 }, y: { yes: 0.3 } } });
  assert.equal((svg.match(/vz-v-y/g) ?? []).length, 13);
  assert.equal((svg.match(/vz-v-n/g) ?? []).length, 7);
  assert.equal((svg.match(/class="vz-parc"/g) ?? []).length, 2, 'Parteibogen je Fraktion');
});

test('Ring: Winkel summieren sich auf 360°, „Weitere“ bündelt Kleines', () => {
  for (const vals of [[1], [3, 1, 1], [0.1, 0.2, 0.3, 99.4], [5, 0, 5]]) {
    const a = donutAngles(vals);
    const span = a.reduce((s, x) => s + (x.a1 - x.a0), 0);
    assert.ok(near(span, 360, 1e-9), `Summe ${span}`);
    assert.equal(a[0].a0, 0);
    a.forEach((x, i) => { if (i) assert.ok(near(x.a0, a[i - 1].a1, 1e-12)); });
    assert.ok(near(a.reduce((s, x) => s + x.f, 0), 1));
  }
  assert.ok(donutAngles([0, 0]).every((x) => x.a1 - x.a0 === 0));
  const segs = [{ k: 'a', v: 50 }, { k: 'b', v: 30 }, { k: 'c', v: 9 }, { k: 'd', v: 6 }, { k: 'e', v: 3 }, { k: 'cash', v: 2 }];
  const f = foldSegments(segs, 4, { keep: ['cash'] });
  assert.equal(f.length, 4);
  assert.deepEqual(f.map((s) => s.k), ['a', 'b', '_more', 'cash']);
  assert.equal(f.find((s) => s.k === '_more').v, 18);
  assert.equal(f.reduce((s, x) => s + x.v, 0), 100);
  const svg = donutSvg([{ k: 'a', label: 'A', v: 2, color: '#123456' }, { k: 'b', label: 'B', v: 1, color: 'var(--c)', cls: 'dpc-cash' }], { value: '1.000 €', sub: 'Depotwert' });
  assert.equal((svg.match(/class="vz-seg/g) ?? []).length, 2);
  assert.match(svg, /1\.000 €/);
});

test('Depotverlauf: Rendite seit Start, Trades am richtigen Handelstag, nur Hauptdepot', () => {
  const T = (d) => 1_000_000 + d * 1000;
  const series = [{ d: 9, e: 100_000, i: 1000, start: true }, { d: 10, e: 101_000, i: 990, t: T(10) }, { d: 11, e: 99_000, i: 1010, t: T(11) }, { d: 12, e: 102_000, i: 1020, t: T(12), now: true }];
  const pts = perfPoints(series);
  assert.equal(pts.length, 4);
  assert.equal(pts[0].dep, 0);
  assert.ok(near(pts[1].dep, 1));
  assert.ok(near(pts[3].idx, 2));
  const rows = [
    { ts: T(10) - 300, side: 'buy', symbol: 'AAA', qty: 10, price: 50, kind: 'trade', account: 'p1' },
    { ts: T(10) - 200, side: 'buy', symbol: 'BBB', qty: 5, price: 20, kind: 'auction', account: 'p1' },
    { ts: T(11) - 10, side: 'sell', symbol: 'AAA', qty: 4, price: 55, kind: 'trade', account: 'p1' },
    { ts: T(12) - 10, side: 'sell', symbol: 'AAA', qty: 6, price: 57, kind: 'trade', account: 'b:7' },   // Battle: nicht
    { ts: T(11) + 5, side: 'buy', symbol: 'CCC', qty: 1, price: 9, kind: 'trade', account: 'p1' },
    { ts: T(11) + 6, side: 'fee', symbol: 'CCC', qty: 0, price: 0, kind: 'fee', account: 'p1' },
    { ts: T(11) + 7, side: 'sell', symbol: 'ZZZ', qty: 1, price: 1, kind: 'dividend', account: 'p1' },
  ];
  const m = perfMarks(rows, pts);
  assert.deepEqual(m.map((x) => [x.i, x.side, x.n]), [[1, 'buy', 2], [2, 'sell', 1], [3, 'buy', 1]]);
  assert.equal(m[0].trades[0].symbol, 'AAA');
  // ohne Zeitstempel (ältere Spielstände): keine Marker statt falscher Tage
  assert.deepEqual(perfMarks(rows, perfPoints(series.map(({ t, ...x }) => x))), []);
  const g = perfSvg(pts, m, { w: 500, h: 180 });
  assert.equal((g.svg.match(/class="vz-mk vz-mk-buy"/g) ?? []).length, 2);
  assert.equal((g.svg.match(/class="vz-mk vz-mk-sell"/g) ?? []).length, 1);
  assert.equal(g.xs.length, 4);
  assert.ok(g.xs.every((x) => x >= 0 && x <= 500));
  assert.deepEqual(perfSvg(pts.slice(0, 1), [], {}).svg, '');
  const tk = niceTicks(-3.2, 7.9, 4);
  assert.ok(tk.includes(0) && tk.every((v, i) => !i || v > tk[i - 1]));
});
