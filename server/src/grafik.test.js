// Illustrations-Engine (public/js/art/): Determinismus, gültiges SVG, Größen- und Zeitbudget, Vielfalt der
// Kombinationen, Wahrnehmungs-Hash gegen Beinahe-Dubletten und Abstandsregel in einer langen Nachrichtenfolge.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { Resvg } from '@resvg/resvg-js';
import { scene, planScene, renderScene, sceneLabel, TOD_KEYS, CATEGORIES, MOTIFS, BACKGROUNDS, PALETTES, rng, palette, parts, newsSpec, newsCategory, planFeed, comboOf, clash } from '../public/js/art/index.js';

const MOODS = [-0.6, 0, 0.6];

test('Grafik: Bestand – 16 Kategorien mit je mindestens 6 Motiven, 16+ Paletten, viele Hintergründe', () => {
  assert.equal(CATEGORIES.length, 16);
  for (const c of CATEGORIES) assert.ok(MOTIFS[c].length >= 6, `${c}: ${MOTIFS[c].length} Motive`);
  assert.ok(PALETTES.length >= 16);
  assert.ok(BACKGROUNDS.length >= 8);
  assert.equal(TOD_KEYS.length, 9);
  for (const k of ['sky', 'land', 'build', 'props', 'vehicles', 'people', 'weather']) assert.ok(Object.keys(parts[k]).length >= 3, k);
  const r1 = rng('x'), r2 = rng('x');
  for (let i = 0; i < 20; i++) assert.equal(r1(), r2());
  assert.deepEqual(palette(7), palette(7));
});

test('Grafik: deterministisch – gleiche Eingabe, gleiches Bild; anderer Seed, anderes Bild', () => {
  for (const category of CATEGORIES) {
    const o = { seed: `det-${category}`, category, mood: -0.3, w: 320, h: 180 };
    assert.equal(scene(o), scene(o));
    assert.deepEqual(planScene(o), planScene(o));
    assert.notEqual(scene(o), scene({ ...o, seed: `det-${category}-2` }));
  }
});

// Größenbudget: Seit die Bilder Licht, Schatten, Fensterreihen, Kleidung und Gesichtsrahmen tragen und große Formate in
// echter Auflösung gezeichnet werden (kein verkleinertes Koordinatensystem mehr), liegt ein Listenbild (320 × 180) im
// Mittel bei etwa 17 KB; nur Motive mit großen Menschenmengen erreichen gut 30 KB. Gzip drückt SVG auf etwa ein Viertel.
const MAX_LIST = 36_000, AVG_LIST = 24_000;
test('Grafik: jedes Motiv in jeder Tageszeit ist gültiges SVG mit Bildbeschreibung, < 36 KB', () => {
  let n = 0, max = 0;
  for (const category of CATEGORIES) {
    for (const m of MOTIFS[category]) {
      for (const tod of m.tods ?? TOD_KEYS) {
        const p = planScene({ seed: `v-${m.k}-${tod}`, category, motif: m.k, tod, mood: MOODS[n % 3], w: 320, h: 180 });
        assert.equal(p.motif, m.k);
        const svg = renderScene(p, { label: sceneLabel(p) });
        const v = XMLValidator.validate(svg);
        assert.equal(v, true, `${category}/${m.k}/${tod}: ${JSON.stringify(v.err ?? v)}`);
        assert.match(svg, /^<svg [^>]*viewBox="0 0 320 180"[^>]*role="img"[^>]*aria-label="Illustration: [^"]+"/);
        assert.ok(!svg.includes('§'), 'Platzhalter für IDs ersetzt');
        assert.ok(!/(https?:)?\/\/(?!www\.w3\.org)/.test(svg.replace(/xmlns="[^"]*"/g, '')), 'keine externen Verweise');
        max = Math.max(max, svg.length);
        assert.ok(svg.length < MAX_LIST, `${category}/${m.k}/${tod}: ${svg.length} Bytes`);
        n++;
      }
    }
  }
  assert.ok(n > 128 * 5, `${n} Kombinationen geprüft`);
  // Stichprobe tatsächlich rastern: resvg muss jedes Bild ohne Fehler zeichnen
  for (const category of CATEGORIES) new Resvg(scene({ seed: `r-${category}`, category, w: 160, h: 90 })).render();
});

test('Grafik: Größen- und Zeitbudget (Median < 3 ms, 95 % < 15 ms, Mittel < 24 KB)', () => {
  // Aufwärmen, damit der JIT-Compiler nicht mitgemessen wird
  for (let i = 0; i < 200; i++) scene({ seed: `warm-${i}`, category: CATEGORIES[i % 16] });
  const t = [], sz = [];
  // je Bild das Beste aus drei Läufen: parallel laufende Tests sollen das Budget nicht zufällig reißen
  for (let i = 0; i < 400; i++) {
    const o = { seed: `b-${i}`, category: CATEGORIES[i % 16], mood: MOODS[i % 3], w: 320, h: 180 };
    let best = Infinity, s = '';
    for (let k = 0; k < 3; k++) { const t0 = performance.now(); s = scene(o); best = Math.min(best, performance.now() - t0); }
    t.push(best);
    sz.push(s.length);
  }
  t.sort((a, b) => a - b);
  const q = (f) => t[Math.floor(f * (t.length - 1))];
  const avg = sz.reduce((a, b) => a + b, 0) / sz.length;
  assert.ok(q(0.5) < 3, `Median ${q(0.5).toFixed(2)} ms`);
  assert.ok(q(0.95) < 15, `95 % ${q(0.95).toFixed(2)} ms`);
  assert.ok(Math.max(...sz) < MAX_LIST, `größtes Bild ${Math.max(...sz)} Bytes`);
  assert.ok(avg < AVG_LIST, `Mittel ${avg.toFixed(0)} Bytes`);
});

test('Grafik: Vielfalt – 2000 Seeds je Kategorie ergeben ≥ 97 % verschiedene Kombinationen', () => {
  for (const category of CATEGORIES) {
    const set = new Set();
    for (let i = 0; i < 2000; i++) {
      const p = planScene({ seed: `n-${category}-${i}`, category, mood: MOODS[i % 3] });
      set.add(`${p.motif}|${p.bg}|${p.pal}|${p.tod}`);
    }
    assert.ok(set.size / 2000 >= 0.97, `${category}: ${(set.size / 20).toFixed(2)} %`);
  }
});

// Wahrnehmungs-Hash: Bild auf 64 px Breite rastern, auf 16 × 16 Felder mitteln (Luminanz), je Bild auf Mittelwert 0
// und Streuung 1 normieren (Nebel- und Nachtbilder werden so nicht allein wegen geringen Kontrasts gleich).
// Beinahe-Dublette: mittlere Abweichung je Feld unter PH_NEAR. Kalibriert an je zwei Zeichnungen derselben
// Kombination (gleiches Motiv, gleicher Hintergrund, gleiche Palette und Tageszeit, nur andere Details): Nur
// etwa 7 % solcher Paare liegen näher als 0,15 (Median 0,32) – darunter gilt ein Bild als praktisch gleich.
const PH_NEAR = 0.15;
function phash(svg) {
  const img = new Resvg(svg, { fitTo: { mode: 'width', value: 64 } }).render();
  const W = img.width, H = img.height, px = img.pixels, out = new Float64Array(256);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    out[Math.min(15, (y * 16 / H) | 0) * 16 + Math.min(15, (x * 16 / W) | 0)] += (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) / 255;
  }
  let m = 0;
  for (let k = 0; k < 256; k++) m += out[k];
  m /= 256;
  let sd = 0;
  for (let k = 0; k < 256; k++) sd += (out[k] - m) ** 2;
  sd = Math.sqrt(sd / 256) || 1;
  return out.map((v) => (v - m) / sd);
}
const phDist = (a, b) => { let d = 0; for (let k = 0; k < 256; k++) d += Math.abs(a[k] - b[k]); return d / 256; };

test('Grafik: Wahrnehmungs-Hash – insgesamt unter 2 % Beinahe-Dubletten (je Kategorie höchstens 5 %)', () => {
  const N = 45;
  let near = 0;
  for (const category of CATEGORIES) {
    const hs = [];
    for (let i = 0; i < N; i++) hs.push(phash(scene({ seed: `p-${category}-${i}`, category, mood: MOODS[i % 3], w: 320, h: 180, label: false })));
    let c = 0;
    for (let i = 0; i < N; i++) if (hs.some((h, j) => j !== i && phDist(hs[i], h) < PH_NEAR)) c++;
    assert.ok(c / N <= 0.05, `${category}: ${c} von ${N} Bildern haben einen Beinahe-Zwilling`);
    near += c;
  }
  const all = N * CATEGORIES.length;
  assert.ok(near / all < 0.02, `${near} von ${all} Bildern haben einen Beinahe-Zwilling`);
});

test('Grafik: Abstandsregel – 200 Meldungen in Folge ohne zu ähnliche Nachbarn, Gedächtnis hält Bilder stabil', () => {
  const cats = ['energie', 'politik', 'boerse', 'firmen', 'wetter'];
  // absichtlich gleichförmige Folge: wenige Kategorien, gleiche Stimmung – die Regel muss trotzdem greifen
  const items = Array.from({ length: 200 }, (_, i) => ({ id: `n${i}`, title: `Meldung ${i}`, sentiment: i % 7 === 0 ? -0.5 : 0.2 }));
  const spec = (n) => newsSpec(n, { category: cats[Number(n.id.slice(1)) % cats.length] });
  const memo = new Map();
  const plans = planFeed(items, { memo, window: 3, spec });
  assert.equal(plans.length, 200);
  for (let i = 1; i < plans.length; i++) {
    const a = comboOf(plans[i]);
    for (let j = Math.max(0, i - 3); j < i; j++) {
      const b = comboOf(plans[j]);
      assert.ok(!clash(a, b), `Meldung ${i} und ${j} zu ähnlich: ${JSON.stringify(a)} / ${JSON.stringify(b)}`);
      assert.ok(!(a.m === b.m && a.bg === b.bg && a.pal === b.pal), `gleiches Tripel bei ${i}/${j}`);
    }
  }
  // zweiter Durchlauf mit Gedächtnis: dieselben Bilder
  const again = planFeed(items, { memo, window: 3, spec });
  assert.deepEqual(again.map((p) => p.key), plans.map((p) => p.key));
  // eine einzelne Kategorie über 200 Meldungen
  const one = planFeed(items, { window: 3, spec: (n) => newsSpec(n, { category: 'sport' }) });
  for (let i = 1; i < one.length; i++) assert.ok(!clash(comboOf(one[i]), comboOf(one[i - 1])), `Sport ${i}`);
});

test('Grafik: Kategorie aus Meldung – Stichworte, Firmenmeldungen, Rückfall', () => {
  assert.equal(newsCategory({ id: 'a', title: 'Sturmtief bringt Unwetter über die Küste' }), 'wetter');
  assert.equal(newsCategory({ id: 'b', title: 'Parlament beschließt neues Haushaltsgesetz' }), 'politik');
  assert.equal(newsCategory({ id: 'c', title: 'Tausende demonstrieren vor dem Ministerium' }), 'proteste');
  assert.ok(CATEGORIES.includes(newsCategory({ id: 'd', title: 'Etwas ganz anderes' })));
  const firm = newsCategory({ id: 'e', title: 'Quartalszahlen über den Erwartungen', symbol: 'ABCD' }, { sector: 'tech' });
  assert.ok(['firmen', 'technik'].includes(firm), firm);
  const s = newsSpec({ id: 'x1', title: 'Hafen meldet Rekordumschlag', sentiment: 3 });
  assert.equal(s.mood, 1);
  assert.equal(s.category, 'handel');
});
