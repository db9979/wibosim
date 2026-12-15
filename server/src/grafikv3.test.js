// Renderer der Stufe 3 (public/js/art/v3/): Bodenkontakt aller Dinge über viele Pläne (umgebaute Kulissen ×
// Tageszeiten × Wetter × Seeds × Detailstufe), Selbsttest der Prüfung (ein schwebendes Ding wird erkannt), Weiche zum
// alten Renderer, Determinismus, gültiges SVG mit eindeutigen Kennungen, Größen- und Zeitbudget, Merkdaten für die
// Wetter-Animation (Regenwinkel passend zum Wind, Blitz-Merkpunkt gegen doppelte Blitze).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { XMLValidator } from 'fast-xml-parser';
import { planScene, TOD_KEYS, CATEGORIES, MOTIFS } from '../public/js/art/index.js';
import { renderV3, v3Supports, V3_BGS, V3_SKIP, V3M } from '../public/js/art/v3/index.js';
import { scene as kitScene, REAL } from '../public/js/art/v3/kit.js';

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

test('Stufe 3: Weiche – nicht umgebaute Kulissen und Motive mit eigener Umgebung ohne 3D-Anlage bleiben beim alten Renderer', () => {
  let ok = 0, no = 0;
  for (const cat of CATEGORIES) for (const m of MOTIFS[cat]) {
    const p = planScene({ seed: 'weiche', category: cat, motif: m.k, bg: 'skyline', tod: 'day', w: 320, h: 180 });
    // Motive mit eigener Umgebung (Kai, Vorfeld, Fahrbahn …) nur, wenn Stufe 3 sie als 3D-Anlage kennt (anlagen.js)
    const want = (m.ground !== false || !!V3M[`${cat}:${m.k}`]?.own) && !V3_SKIP.has(`${cat}:${m.k}`);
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

// 3D-Hauptmotive (motive.js, moebel.js, anlagen.js, wetter.js): jedes Motiv in mehreren Tageszeiten, Ausschnitten
// und beiden Detailstufen; Bodenkontakt (0 Verstöße) und Größenprüfung (nichts übergroß relativ zu den Menschen)
const TODS3 = ['day', 'night', 'rain', 'dusk', 'snow', 'fog', 'overcast', 'storm', 'dawn'];
const FRAMES = ['wide', 'close', 'low', 'high'];
let SWEEP3 = null;
function sweep3() {
  if (SWEEP3) return SWEEP3;
  const out = { motifs: 0, plans: 0, feet: 0, bad: [], big: [], sizes: 0, oversize: [], missing: [], invalid: [] };
  Object.keys(V3M).forEach((ref, i) => {
    const [cat, k] = ref.split(':'), m = MOTIFS[cat]?.find((x) => x.k === k);
    if (!m) { out.missing.push(ref); return; }
    out.motifs++;
    for (let j = 0; j < 3; j++) {
      const tod = TODS3[(i + j * 3) % TODS3.length], framing = FRAMES[(i + j) % FRAMES.length];
      const bgs = m.only ?? V3_BGS;
      let p = null;
      for (let v = 0; v < bgs.length * 2 && !p; v++) {
        const q = planScene({ seed: `m3-${ref}-${j}-${v}`, category: cat, motif: k, tod, framing, bg: bgs[(i + j + v) % bgs.length], w: 320, h: 180 });
        if (q.cat === cat && q.motif === k && v3Supports(q)) p = q;
      }
      if (!p) { out.missing.push(`${ref}/${tod}`); continue; }
      out.plans++;
      for (const detail of ['list', 'big']) {
        const feet = [], sizes = [];
        const svg = renderV3(p, { detail, feet, sizes, label: false });
        if (detail === 'big') out.big.push({ raw: svg.length, what: `${ref}/${p.bg}/${p.tod}/${p.framing}` });
        // gültiges SVG, Kennungen eindeutig, keine Platzhalter
        const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((x) => x[1]);
        if (XMLValidator.validate(svg) !== true || new Set(ids).size !== ids.length || svg.includes('§')) out.invalid.push(`${ref}/${p.bg}/${p.tod}/${detail}`);
        out.feet += feet[0].n;
        for (const b of feet[0].bad) out.bad.push(`${ref}/${p.bg}/${p.tod}/${detail}: ${b.name} dy=${b.dy}`);
        out.sizes += sizes[0].n;
        for (const b of sizes[0].bad) out.oversize.push(`${ref}/${p.bg}/${p.tod}: ${b.name} ${b.m} m (${b.lim.join('–')})`);
      }
    }
  });
  SWEEP3 = out;
  return out;
}

test('Stufe 3: 3D-Hauptmotive – Bodenkontakt aller neuen Motive (Bauten, Anlagen, Möbel, Wetterszenen), 0 Verstöße', () => {
  const s = sweep3();
  assert.deepEqual(s.missing, [], 'Motive ohne Stufe-3-Plan');
  assert.ok(s.motifs >= 50, `nur ${s.motifs} 3D-Motive`);
  assert.ok(s.feet > s.plans * 10, `zu wenige Fußpunkte: ${s.feet}`);
  assert.deepEqual(s.bad.slice(0, 10), [], `${s.bad.length} Verstöße`);
  assert.deepEqual(s.invalid.slice(0, 10), [], 'ungültiges SVG oder doppelte Kennung');
});

// Schiffe nur über Wasser: alle Kulissen × alle Ausschnitte (mit wechselnden Tageszeiten und Seeds) und alle 3D-Motive
// auf allen ihren Kulissen × allen Ausschnitten; jeder gemeldete Schiffsgrundriss muss ganz auf Wasser liegen
test('Stufe 3: Schiffe und Boote liegen nur auf Wasser (Kulissen und 3D-Motive × alle Ausschnitte)', () => {
  const FR = ['wide', 'close', 'low', 'high'], TD = ['day', 'snow', 'night', 'rain', 'dusk', 'fog'];
  let plans = 0, ships = 0;
  const bad = [];
  const check = (p, what) => {
    plans++;
    const out = [];
    renderV3(p, { detail: 'big', ships: out, label: false });
    ships += out[0].n;
    for (const b of out[0].bad) bad.push(`${what}: ${b.name} x ${b.x0}…${b.x1} z ${b.z0}…${b.z1} (${b.dry} Punkte auf Land)`);
  };
  V3_BGS.forEach((bg, i) => FR.forEach((framing, j) => { for (let s = 0; s < 2; s++) {
    const tod = TD[(i + j + s) % TD.length];
    for (let v = 0; v < 30; v++) {
      const p = planScene({ seed: `sh-${bg}-${framing}-${s}-${v}`, category: CATEGORIES[(i * 3 + j + s + v) % CATEGORIES.length], tod, framing, bg, w: 320, h: 180 });
      if (v3Supports(p) && p.bg === bg) { check(p, `${bg}/${p.cat}:${p.motif}/${tod}/${framing}`); break; }
    }
  } }));
  Object.keys(V3M).forEach((ref, i) => {
    const [cat, k] = ref.split(':'), m = MOTIFS[cat]?.find((x) => x.k === k);
    if (!m || V3M[ref].room) return;
    const bgs = m.only ?? V3_BGS;
    FR.forEach((framing, j) => { for (let v = 0; v < bgs.length; v++) {
      const q = planScene({ seed: `shm-${ref}-${framing}-${v}`, category: cat, motif: k, tod: TD[(i + j + v) % TD.length], framing, bg: bgs[(i + j + v) % bgs.length], w: 320, h: 180 });
      if (q.cat === cat && q.motif === k && v3Supports(q)) check(q, `${ref}/${q.bg}/${q.tod}/${framing}`);
    } });
  });
  assert.ok(plans > 400, `zu wenige Pläne: ${plans}`);
  assert.ok(ships > 150, `zu wenige Schiffe geprüft: ${ships}`);
  assert.deepEqual(bad.slice(0, 10), [], `${bad.length} Schiffe auf Land`);
});

test('Stufe 3: Selbsttest – die Schiffsprüfung erkennt ein Schiff auf Land', () => {
  const c = kitScene({ W: 1280, H: 720, L: 3, seed: 'schiff', hz: 300, f: 860, camY: 4, sun: [0.5, 0.7, -0.4], haze: '#ccd', hazeZ: 500 });
  c.water = (X, Z) => Z >= 40;
  c.ship('Frachter', -20, 20, 50, 70);
  c.ship('Boot', 5, 9, 30, 31.5);
  const r = c.checkShips();
  assert.equal(r.n, 2);
  assert.deepEqual(r.bad.map((b) => b.name), ['Boot']);
});

test('Stufe 3: Größenprüfung – nichts ist relativ zu den Menschen im Bild übergroß (Mensch 1,75 m, Einkaufswagen 1 m, Tür 2,1 m, Auto 1,5 m)', () => {
  const s = sweep3();
  assert.ok(s.sizes > s.plans * 3, `zu wenige Größenmeldungen: ${s.sizes}`);
  assert.deepEqual(s.oversize.slice(0, 10), [], `${s.oversize.length} Größenfehler`);
  // Selbsttest: ein Einkaufswagen so hoch wie ein Mensch, eine Tür mit 4 m und ein zu kleines Auto werden erkannt
  const c = kitScene({ W: 1280, H: 720, L: 3, seed: 'gross', hz: 400, f: 860, camY: 1.6, sun: [0.5, 0.7, -0.4], haze: '#ccd', hazeZ: 500 });
  c.dim('Mensch', 0, 0, 10, 1.75); c.dim('Mensch', 2, 0, 14, 1.7);
  c.dim('Einkaufswagen', 1, 0, 10, 1.0);
  c.dim('Einkaufswagen', -1, 0, 12, 1.7);
  c.dim('Tür', 3, 0, 20, 4.0);
  c.dim('Auto', -3, 0, 18, 0.9);
  const rep = c.checkSizes();
  assert.equal(rep.n, 6);
  assert.deepEqual(rep.bad.map((b) => b.name), ['Einkaufswagen', 'Tür', 'Auto']);
  // relativ: sind alle Menschen doppelt so groß gezeichnet, fällt ein normaler Einkaufswagen als zu klein auf
  const d = kitScene({ W: 1280, H: 720, L: 3, seed: 'rel', hz: 400, f: 860, camY: 1.6, sun: [0.5, 0.7, -0.4], haze: '#ccd', hazeZ: 500 });
  d.dim('Mensch', 0, 0, 10, 3.5); d.dim('Einkaufswagen', 1, 0, 10, 1.0);
  assert.deepEqual(d.checkSizes().bad.map((b) => b.name), ['Einkaufswagen']);
  for (const k of ['Mensch', 'Einkaufswagen', 'Tür', 'Auto']) assert.ok(REAL[k][0] < REAL[k][1]);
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

test('Stufe 3: Größenbudget im schwersten Fall – Demonstration am Kanal (Menschenmenge, Speicherzeilen, Spiegelung) × Tageszeiten × Ausschnitte', () => {
  for (const tod of TOD_KEYS) for (const framing of ['wide', 'close', 'low', 'high']) for (const seed of ['r2c', 'kanal-1']) {
    const p = planScene({ seed, category: 'proteste', motif: 'demo', bg: 'kanal', tod, framing, w: 320, h: 180, mood: 0.3 });
    assert.equal(p.bg, 'kanal');
    for (const d of ['list', 'big']) {
      const svg = renderV3(p, { detail: d, idp: 'k' });
      assert.ok(svg.length < BUDGET[d].max, `${d}: ${svg.length} B bei ${tod}/${framing}/${seed}`);
      const gz = zlib.gzipSync(svg).length;
      assert.ok(gz < BUDGET[d].gz, `${d}: ${gz} B gzip bei ${tod}/${framing}/${seed}`);
    }
  }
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

// ------------------------------------------------------------------------ Licht wie im Foto (Plan-Schritt 3)
test('Licht: Kontaktschatten mit weichem Hof, Schlagschatten mit Halbschatten, Verdeckung am Wandfuß', async () => {
  const { contact, castBox, aoFoot, faceLight } = await import('../public/js/art/v3/core.js');
  const p = planScene({ seed: 'licht', category: 'boerse', motif: 'bankfassade', tod: 'day', bg: 'bankenviertel', framing: 'wide', w: 320, h: 180 });
  const c = kitScene({ W: 1280, H: 720, L: 3, seed: 'licht', hz: 400, f: 900, camY: 3, sun: [0.5, 0.6, -0.4], haze: '#cddcea', hazeZ: 560, idp: 't' });
  Object.assign(c, { T: { skyCol: '#9cc4e8', sky: ['#3d7cc2', '#d6e6f1'] }, shA: 0.34, shadowV: [-0.8, 0.6], shCol: '#1c2448', side: 1, aoK: 0.9, skyK: 0.1, rimK: 0.6, rimCol: '#fff8ea', ground: () => 0 });
  // Kontaktschatten: ein radialer Verlauf, der dunkel beginnt und in mehreren Stufen weich ausläuft (kein harter Rand)
  const k = contact(c, 0, 0, 20, 1, 0.6, 0.4);
  assert.match(k, /<ellipse [^>]*fill="url\(#t\w+\)"/);
  const stops = (id) => (c.defs.join('').match(new RegExp(`id="${id}"[^]*?</(?:radial|linear)Gradient>`))[0].match(/<stop/g) ?? []).length;
  assert.ok(stops(k.match(/url\(#(t\w+)\)/)[1]) >= 4, 'Kontaktschatten ohne weichen Hof');
  // langer Schlagschatten: Verlauf vom Fuß (deckend) zur Spitze (heller); kurzer: einfarbig
  assert.match(castBox(c, -1, 1, 20, 21, 12), /fill="url\(#t\w+\)"/);
  assert.match(castBox(c, -1, 1, 20, 21, 0.2), new RegExp(`fill="${c.shCol}"`));
  assert.equal(castBox({ ...c, shA: 0 }, -1, 1, 20, 21, 12), '', 'bei bedecktem Himmel kein Schlagschatten');
  // Wandfuß: Streifen vor der Wand, nach vorn auslaufend; ohne Verdeckung (aoK 0) nichts
  assert.match(aoFoot(c, -5, 5, 20, 0, 0.4, 1.2), /<path d="M[^"]+" fill="url\(#t\w+\)"/);
  assert.equal(aoFoot({ ...c, aoK: 0 }, -5, 5, 20), '');
  // Fläche: Himmelslicht oben und Verdeckung am Fuß nur, wenn sie auf dem Boden steht; Gegenlichtkante bei rimK
  const F = c.face([-6, 0, 20], [1, 0, 0]);
  const onGround = faceLight(c, 'front', F, 12, 14, 20, true), lifted = faceLight(c, 'front', F, 12, 14, 20, false);
  const lastStop = (s) => { const id = s.match(/url\(#(t\w+)\)/)[1]; return c.defs.join('').match(new RegExp(`id="${id}"[^]*?</linearGradient>`))[0].match(/<stop[^>]*>/g).pop(); };
  assert.match(lastStop(onGround), /stop-color="#0a0f1e"/, 'Fuß der Wand nicht abgedunkelt');
  assert.doesNotMatch(lastStop(lifted), /#0a0f1e/, 'schwebende Fläche bekommt keine Bodenverdeckung');
  assert.match(onGround, /stroke="[^"]+"[^>]*stroke-linecap="round"/, 'keine Gegenlichtkante');
  assert.doesNotMatch(faceLight({ ...c, rimK: 0 }, 'front', F, 12, 14, 20), /stroke=/, 'bei bedecktem Himmel keine Lichtkante');
  assert.equal(faceLight(c, 'front', c.face([0, 0, 200], [1, 0, 0]), 1, 1, 200), '', 'kleine Flächen bleiben unberührt');
  assert.ok(p);
});

/** Zeichenkontext mit Licht wie in renderV3 (ohne zu zeichnen) */
async function lightCtx(tod, o = {}) {
  const core = await import('../public/js/art/v3/core.js');
  const { rng } = await import('../public/js/art/rng.js');
  const p = planScene({ seed: o.seed ?? 'licht', category: 'firmen', motif: 'glasturm', tod, bg: 'skyline', framing: o.framing ?? 'wide', w: 320, h: 180 });
  const S = core.setup(p, rng(`${p.key}|v3`).fork('licht'));
  const c = kitScene({ W: 1280, H: 720, L: 3, seed: 'k', hz: S.hz, f: S.cam.f, camY: S.cam.camY, sun: S.sun, sunCol: S.T.sunCol, skyCol: S.T.skyCol, amb: S.T.amb, haze: S.T.haze, hazeZ: S.T.hazeZ, idp: 'h' });
  core.enrich(c, S, p, !!o.lite);
  return { c, core, T: S.T };
}

test('Licht je Tageszeit: Gegenlicht in der Dämmerung, keine Lichtkante bei bedecktem Himmel, Verdeckung bei Wolken am stärksten', async () => {
  const L = {};
  for (const tod of TOD_KEYS) L[tod] = (await lightCtx(tod)).c;
  assert.ok(L.dusk.rimK > 0.8 && L.dawn.rimK > 0.8, 'tiefe Sonne hinter der Szene: kräftige Gegenlichtkante');
  assert.ok(L.day.rimK > 0 && L.day.rimK < 0.5, 'Tag: Sonne im Rücken, schwache Kante');
  for (const tod of ['overcast', 'rain', 'storm', 'snow', 'fog']) {
    assert.equal(L[tod].rimK, 0, `${tod}: keine Lichtkante`);
    assert.ok(L[tod].aoK > L.day.aoK, `${tod}: Verdeckung kräftiger als bei Sonne`);
  }
  assert.equal(L.night.skyK, 0, 'nachts kein Himmelslicht');
  assert.ok(L.night.rimK > 0 && L.night.rimK < 0.5, 'nachts nur schwaches Kantenlicht (Laternen)');
});

test('Himmel: Dunst am Horizont im Verlauf, Sonnenscheibe mit Streulicht, Mond mit Hof, Wolken mit dunklerer Unterseite', async () => {
  // Dämmerung (Sonne steht im Bild): Verlauf mit zusätzlichen Dunst-Stufen, Hof, Band am Horizont, Scheibe mit hellem Kern
  let seen = 0;
  for (const seed of ['a', 'b', 'c', 'd', 'e', 'f']) {
    const { c, core, T } = await lightCtx('dusk', { seed });
    const sky = core.skyLayer(c), defs = c.defs.join('');
    const first = defs.match(/<linearGradient[^>]*>(.*?)<\/linearGradient>/)[1];
    assert.ok((first.match(/<stop/g) ?? []).length >= T.sky.length + 2, 'kein Dunst im Himmelsverlauf');
    if (c.sunScreen[1] < c.hz && c.sunScreen[0] > -200 && c.sunScreen[0] < 1480) {
      seen++;
      assert.match(defs, /#fffdf4/, 'Sonnenscheibe ohne hellen Kern');
      assert.ok((sky.match(/<rect /g) ?? []).length >= 3, 'Streulicht fehlt (Hof und Band am Horizont)');
    }
  }
  assert.ok(seen >= 2, 'Prüfung hat keine Sonne im Bild gesehen');
  // Nacht: Mond mit weitem Hof
  const n = await lightCtx('night');
  assert.match(n.core.skyLayer(n.c), /<circle [^>]*r="170"/);
  // Wolken: jede Haufenwolke hat eine Unterseite im Schattenton (Verlauf zu cloudSh), auf die Wolkenform beschnitten
  const d = await lightCtx('day', { seed: 'wolke' });
  const cl = d.core.cloudLayer(d.c);
  assert.match(cl, /clip-path="url\(#h\w+\)"/);
  assert.ok(d.c.defs.join('').includes(`stop-color="${d.T.cloudSh}"`), 'Wolkenunterseite fehlt');
});

test('Licht: E-Ink-Weg ohne Foto-Nachbearbeitung unverändert nutzbar (Listenbild, deterministisch, gültig)', () => {
  for (const tod of ['day', 'dusk', 'night', 'rain', 'snow', 'fog']) {
    const p = planScene({ seed: 'eink', category: 'politik', motif: 'fahnen', tod, w: 320, h: 180 });
    const a = renderV3(p, { detail: 'list', idp: 'e', label: false }), b = renderV3(p, { detail: 'list', idp: 'e', label: false });
    assert.equal(a, b);
    assert.equal(XMLValidator.validate(a), true, tod);
    // keine gemischten Weichzeichner (feComposite) in der Schattenebene: resvg rastert das nicht sicher
    assert.doesNotMatch(a, /feComposite[^>]*arithmetic/);
  }
});

// ------------------------------------------------------------------------------------------------ Materialien
test('Material: Bodenstruktur als eine Kachel je Szene (Größenstufen per href), deterministisch, ohne Filter; nachts gedämpft', async () => {
  const M = await import('../public/js/art/v3/material.js');
  const run = async (tod) => {
    const { c } = await lightCtx(tod);
    const s = M.groundTex(c, 'asphalt', 2, 80) + M.groundTex(c, 'asphalt', 3, 40);
    return { c, s, defs: c.defs.join('') };
  };
  const a = await run('day'), b = await run('day');
  assert.ok(a.s.length > 0, 'Asphalt hat Struktur');
  assert.equal(a.s + a.defs, b.s + b.defs, 'deterministisch');
  assert.equal((a.defs.match(/<pattern id="h\w+" width="60" height="60"/g) ?? []).length, 1, 'eine Grundkachel, mehrfach genutzt');
  assert.match(a.defs, /<pattern id="h\w+" href="#h\w+" patternTransform="scale\(/, 'Bänder verweisen auf die Kachel');
  for (const [, ref] of (a.s + a.defs).matchAll(/(?:url\(#|href="#)([^)"]+)/g)) assert.ok(a.defs.includes(`id="${ref}"`), `Verweis ins Leere: ${ref}`);
  assert.doesNotMatch(a.defs, /<filter|feTurbulence|feComposite/);
  // nachts schwächer (Deckkraft der Bänder)
  const k = (s) => Math.max(...[...s.matchAll(/opacity="([\d.]+)"/g)].map((m) => +m[1]), 0);
  const nt = await run('night');
  assert.ok(nt.s.length > 0 && k(nt.s) > 0 && k(nt.s) < 0.7, 'nachts gedämpft');
});

test('Material: Wetter – nass dunkler mit Lichtbahnen, Schnee deckt waagerechte Flächen, Wände bleiben', async () => {
  const M = await import('../public/js/art/v3/material.js');
  const { lum } = await import('../public/js/art/color.js').catch(() => ({}));
  const L = (h) => (lum ? lum(h) : parseInt(h.slice(1, 3), 16) + parseInt(h.slice(3, 5), 16) + parseInt(h.slice(5, 7), 16));
  const day = (await lightCtx('day')).c, rain = (await lightCtx('rain')).c, snow = (await lightCtx('snow')).c;
  assert.ok(L(M.mat(rain, 'asphalt', { up: true })) < L(M.mat(day, 'asphalt', { up: true })), 'nasser Asphalt dunkler');
  assert.ok(L(M.mat(snow, 'beton', { up: true })) > L(M.mat(day, 'beton', { up: true })), 'Schnee auf dem Boden');
  assert.equal(M.mat(snow, 'ziegel'), M.mat(day, 'ziegel'), 'Wand ohne Schnee');
  for (const c of [day, rain]) c.lights.push([640, 500, 560, '#ffd9a0']);
  assert.equal(M.wetSheen(day, day.hz, 720), '', 'trocken kein Glanz');
  assert.match(M.wetSheen(rain, rain.hz, 720), /<rect/, 'nass: Lichtbahn unter der Laterne');
  // Fahrbahn: im Schnee dunkle Spuren (Matsch), trocken dunkle Reifenspuren
  assert.match(M.roadWear(snow, 3, 30, [6]), /#6a717c|fill="url|fill="#/);
});

test('Material: E-Ink-Listenbild mit Asphalt, Ziegel, Glas und Wasser rastert in resvg (Auftrag wie am Gerät), ohne Rauschfilter', async () => {
  const { runJob } = await import('./eink/scenejob.js');
  for (const [motif, category, bg] of [['ladenzeile', 'konsum', 'altstadt'], ['glasturm', 'firmen', 'skyline'], ['hafen', 'handel', 'kanal']]) {
    for (const tod of ['day', 'rain', 'snow', 'night']) {
      const p = planScene({ seed: 'mat', category, motif, tod, bg, w: 320, h: 180 });
      if (!v3Supports(p)) continue;
      const svg = renderV3(p, { detail: 'list', idp: 'e', label: false });
      assert.doesNotMatch(svg, /feTurbulence|feComposite[^>]*arithmetic/, `${motif} ${tod}`);
      if (tod === 'day' && motif !== 'hafen') assert.match(svg, /<pattern id="e\w+" href="#e\w+"/, `${motif}: Materialmuster`);
      const out = await runJob({ plan: p, w: 200, h: 120, mode: 'bw' });
      assert.ok(out.data.length > 0, `${motif} ${tod}: E-Ink-Bild`);
    }
  }
});

test('Porträt auf der Leinwand (Führungswechsel) im Kopfstil der Figuren: großer schattierter Kopf aus Vorlagen, kein flaches Porträt', () => {
  let n = 0;
  for (const framing of ['wide', 'close', 'low', 'high']) for (const tod of ['day', 'night']) {
    const p = planScene({ seed: `ceo-${framing}`, category: 'firmen', motif: 'chefwechsel', tod, framing, w: 320, h: 180 });
    if (!v3Supports(p)) continue;
    const svg = renderV3(p, { detail: 'big', label: false });
    // Köpfe: <g transform="translate(x y)…scale(±k k)" fill="Haut" color="Haar"><use …/></g>; Radius = k · 100
    const r = [...svg.matchAll(/<g transform="translate\([\d.-]+ [\d.-]+\)(?:rotate\([^)]*\))?scale\(-?([\d.]+)[^"]*" fill="#[0-9a-f]{6}" color="#[0-9a-f]{6}"><use /g)].map((m) => Number(m[1]) * 100);
    assert.ok(r.length && Math.max(...r) >= 16, `${framing}/${tod}: kein großer Kopf auf der Leinwand (größter Radius ${Math.max(0, ...r).toFixed(1)})`);
    n++;
  }
  assert.ok(n >= 6, `nur ${n} Bilder geprüft`);
});
