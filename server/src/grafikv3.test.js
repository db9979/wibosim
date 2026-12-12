// Renderer der Stufe 3 (public/js/art/v3/): Bodenkontakt aller Dinge über viele Pläne (umgebaute Kulissen ×
// Tageszeiten × Wetter × Seeds × Detailstufe), Selbsttest der Prüfung (ein schwebendes Ding wird erkannt), Weiche zum
// alten Renderer, Determinismus, gültiges SVG mit eindeutigen Kennungen, Größen- und Zeitbudget, Merkdaten für die
// Wetter-Animation (Regenwinkel passend zum Wind, Blitz-Merkpunkt gegen doppelte Blitze).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { XMLValidator } from 'fast-xml-parser';
import { planScene, TOD_KEYS, CATEGORIES, MOTIFS } from '../public/js/art/index.js';
import { renderV3, v3Supports, V3_BGS, V3_SKIP } from '../public/js/art/v3/index.js';
import { scene as kitScene } from '../public/js/art/v3/kit.js';

const MOODS = [-0.6, 0, 0.6];
const ROOMS = Object.entries(MOTIFS).flatMap(([cat, l]) => l.filter((m) => m.room).map((m) => [cat, m.k]));

/** ein von Stufe 3 gezeichneter Plan für Kulisse bg, Tageszeit tod, Seed s (Motiv aus wechselnden Kategorien) */
function planFor(bg, tod, s) {
  for (let v = 0; v < 40; v++) {
    const o = bg === 'innen'
      ? { seed: `v3r${s}-${v}`, category: ROOMS[(s + v) % ROOMS.length][0], motif: ROOMS[(s + v) % ROOMS.length][1], tod, bg: V3_BGS[(s * 3 + v) % V3_BGS.length] }
      : { seed: `v3-${s}-${v}`, category: CATEGORIES[(s * 5 + v + tod.length) % CATEGORIES.length], tod, bg };
    const p = planScene({ ...o, w: 320, h: 180, mood: MOODS[s % 3] });
    if (v3Supports(p) && p.tod === tod) return p;
  }
  return null;
}

// Bodenkontakt: jede Kulisse (auch der Innenraum) in jeder Tageszeit (Wetter steckt in der Tageszeit: Regen, Gewitter,
// Schnee, Nebel), mehrere Seeds und beide Detailstufen; kein Fußpunkt darf mehr als 1 px über oder unter dem Boden sein
let SWEEP = null;
function sweep() {
  if (SWEEP) return SWEEP;
  const out = { plans: 0, feet: 0, bad: [], list: [], big: [], ms: [] };
  for (const bg of [...V3_BGS, 'innen']) for (const tod of TOD_KEYS) for (let s = 0; s < 3; s++) {
    const p = planFor(bg, tod, s);
    assert.ok(p, `kein Plan für ${bg}/${tod}/${s}`);
    out.plans++;
    for (const detail of ['list', 'big']) {
      const feet = [];
      const t0 = performance.now();
      const svg = renderV3(p, { detail, feet, label: false });
      out.ms.push(performance.now() - t0);
      assert.ok(svg, `${bg}/${tod}: kein Bild`);
      out[detail].push({ raw: svg.length, gz: zlib.gzipSync(svg).length, what: `${p.bg}/${p.cat}:${p.motif}/${tod}/${p.framing}` });
      out.feet += feet[0].n;
      for (const b of feet[0].bad) out.bad.push(`${p.bg}/${p.motif}/${tod}/${detail}: ${b.name} dy=${b.dy}`);
    }
  }
  SWEEP = out;
  return out;
}

test('Stufe 3: Bodenkontakt – 0 Verstöße über alle umgebauten Kulissen × Tageszeiten × Seeds × Detailstufen', () => {
  const s = sweep();
  assert.equal(s.plans, (V3_BGS.length + 1) * TOD_KEYS.length * 3);
  assert.ok(s.feet > s.plans * 20, `zu wenige geprüfte Fußpunkte: ${s.feet}`);
  assert.deepEqual(s.bad.slice(0, 10), [], `${s.bad.length} Verstöße`);
});

test('Stufe 3: Selbsttest – die Bodenprüfung erkennt ein schwebendes Ding', () => {
  const c = kitScene({ W: 1280, H: 720, L: 3, seed: 'schwebt', hz: 400, f: 860, camY: 3, sun: [0.5, 0.7, -0.4], haze: '#ccd', hazeZ: 500 });
  c.ground = (X) => (X > 10 ? 1.3 : 0); // Kai ab X = 10 m
  c.foot('steht', 0, 0, 20);
  c.foot('auf dem Kai', 12, 1.3, 20);
  c.foot('schwebt', 0, 0.5, 20);
  c.foot('im Kai versunken', 12, 0, 20);
  const rep = c.checkFeet(1);
  assert.equal(rep.n, 4);
  assert.deepEqual(rep.bad.map((b) => b.name), ['schwebt', 'im Kai versunken']);
  // im Spiegelmodus (Wasserspiegelung) gemeldete Fußpunkte zählen nicht
  c.mirror = 0; c.foot('Spiegelbild', 0, 3, 20); c.mirror = null;
  assert.equal(c.checkFeet(1).n, 4);
});

test('Stufe 3: Weiche – nicht umgebaute Kulissen, Motive mit eigener Umgebung und Himmelsbilder bleiben beim alten Renderer', () => {
  let ok = 0, no = 0;
  for (const cat of CATEGORIES) for (const m of MOTIFS[cat]) {
    const p = planScene({ seed: 'weiche', category: cat, motif: m.k, bg: 'skyline', tod: 'day', w: 320, h: 180 });
    const want = m.ground !== false && !V3_SKIP.has(`${cat}:${m.k}`);
    assert.equal(v3Supports(p), want, `${cat}:${m.k}`);
    if (!want) assert.equal(renderV3(p), null);
    want ? ok++ : no++;
  }
  assert.ok(ok > no * 3, `${ok} Stufe 3, ${no} alt`);
  // anderes Seitenverhältnis (Kacheln 1 : 1) und nicht umgebaute Kulisse: alter Renderer
  assert.equal(v3Supports(planScene({ seed: 'q', category: 'bau', motif: 'kran', bg: 'skyline', w: 200, h: 200 })), false);
  const bgs = new Set(V3_BGS);
  const fremd = planScene({ seed: 'q', category: 'bau', tod: 'day', bg: 'wueste', w: 320, h: 180 });
  if (!bgs.has(fremd.bg) && !MOTIFS[fremd.cat].find((x) => x.k === fremd.motif).room) assert.equal(v3Supports(fremd), false);
});

test('Stufe 3: deterministisch, gültiges SVG, eindeutige Kennungen mit Präfix, Listen- und Großbild aus demselben Plan', () => {
  for (const bg of [...V3_BGS, 'innen']) {
    const p = planFor(bg, 'dusk', 1);
    const a = renderV3(p, { detail: 'list', idp: 'aa' }), b = renderV3(p, { detail: 'list', idp: 'aa' });
    assert.equal(a, b, `${bg}: nicht deterministisch`);
    assert.equal(XMLValidator.validate(a), true, `${bg}: ungültiges SVG`);
    assert.ok(!a.includes('§'), `${bg}: Platzhalter übrig`);
    assert.match(a, /role="img" aria-label="[^"]{12,}"/);
    // alle Kennungen tragen das Präfix, jede kommt einmal vor, jeder Verweis zeigt auf eine vorhandene Kennung
    const ids = [...a.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${bg}: doppelte Kennung`);
    for (const id of ids) assert.ok(id.startsWith('aa'), `${bg}: Kennung ohne Präfix: ${id}`);
    for (const [, ref] of a.matchAll(/(?:url\(#|href="#)([^)"]+)/g)) assert.ok(ids.includes(ref), `${bg}: Verweis ins Leere: ${ref}`);
    // zwei Bilder auf einer Seite mit verschiedenen Präfixen teilen keine Kennung
    const c2 = renderV3(p, { detail: 'list', idp: 'bb' });
    const ids2 = new Set([...c2.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const id of ids) assert.ok(!ids2.has(id));
    // Großbild: derselbe Plan, dieselbe Bildbeschreibung, mehr Feinheit
    const big = renderV3(p, { detail: 'big', idp: 'aa' });
    assert.equal(big.match(/aria-label="([^"]*)"/)[1], a.match(/aria-label="([^"]*)"/)[1]);
    assert.equal(XMLValidator.validate(big), true);
  }
});

// Budgets (Begründung in docs/GRAFIK.md): das SVG der Stufe 3 geht nicht über das Netz und steht nicht im DOM, es
// wird im Browser einmal gezeichnet und als Rasterbild zwischengespeichert. Entscheidend sind Zeichenzeit und
// Speicher; die Textgröße begrenzt beides grob.
const BUDGET = { list: { max: 170_000, avg: 80_000, gz: 52_000 }, big: { max: 250_000, avg: 110_000, gz: 68_000 } };
test('Stufe 3: Größen- und Zeitbudget (Liste < 170 KB, Mittel < 80 KB; Großbild < 250 KB, Mittel < 110 KB)', () => {
  const s = sweep();
  for (const d of ['list', 'big']) {
    const worst = s[d].reduce((a, b) => (b.raw > a.raw ? b : a));
    assert.ok(worst.raw < BUDGET[d].max, `${d}: ${worst.raw} B bei ${worst.what}`);
    const wg = s[d].reduce((a, b) => (b.gz > a.gz ? b : a));
    assert.ok(wg.gz < BUDGET[d].gz, `${d}: ${wg.gz} B gzip bei ${wg.what}`);
    const avg = s[d].reduce((a, b) => a + b.raw, 0) / s[d].length;
    assert.ok(avg < BUDGET[d].avg, `${d}: Mittel ${Math.round(avg)} B`);
  }
  const ms = [...s.ms].sort((a, b) => a - b);
  assert.ok(ms[Math.floor(ms.length / 2)] < 25, `Median ${ms[Math.floor(ms.length / 2)].toFixed(1)} ms`);
});

test('Stufe 3: Merkdaten für die Wetter-Animation – Regen schräg mit dem Wind, Blitz-Merkpunkt bei Gewitter, Innenraum ohne Wetter', () => {
  let storms = 0;
  for (const bg of V3_BGS) for (const tod of ['rain', 'storm', 'snow']) {
    const p = planFor(bg, tod, 2);
    const fx = {};
    renderV3(p, { detail: 'list', fx });
    assert.equal(fx.v3, true);
    assert.equal(fx.room, false);
    if (tod !== 'snow') {
      assert.ok(Number.isFinite(fx.rainDeg));
      // Wind nach rechts (wind > 0) → Regen fällt nach rechts: CSS-Drehwinkel negativ
      if (Math.abs(fx.wind) > 0.05) assert.equal(Math.sign(fx.rainDeg), -Math.sign(fx.wind), `${bg}/${tod}`);
    } else assert.ok(Number.isFinite(fx.snowDeg));
    if (tod === 'storm') { storms++; assert.equal(fx.hooks.filter((h) => h.t === 'bolt').length, 1, `${bg}: Blitz-Merkpunkt`); }
    else assert.equal(fx.hooks.filter((h) => h.t === 'bolt').length, 0);
  }
  assert.equal(storms, V3_BGS.length);
  const p = planFor('innen', 'storm', 0), fx = {};
  const svg = renderV3(p, { detail: 'list', fx });
  assert.equal(fx.room, true);
  assert.equal(fx.hooks.filter((h) => h.t === 'bolt' || h.t === 'sun').length, 0);
  assert.ok(svg);
});
