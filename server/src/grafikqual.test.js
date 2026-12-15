// Qualitätsstandard der Nachrichtenbilder (docs/GRAFIK.md, Abschnitt „Qualitätsstandard“): Menschen sind nie
// durchsichtig (keine Deckkraft, kein Filter und keine Maske auf einer Figur oder ihren Vorfahren; jede Figur deckt den
// Hintergrund vollständig ab), stehen mit den Füßen auf dem Boden und werden nicht von einer Skulptur halb verdeckt.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Resvg } from '@resvg/resvg-js';
import { planScene, MOTIFS } from '../public/js/art/index.js';
import { renderV3, v3Supports, V3M } from '../public/js/art/v3/index.js';
import { scene as kitScene } from '../public/js/art/v3/kit.js';
import { body, dress, restPose, figKey } from '../public/js/art/v3/koerper.js';
import { relPath } from '../public/js/art/v3/pfad.js';

/** Deckkraft aus einem Attributtext (opacity bzw. fill-opacity), 1 wenn nicht gesetzt */
const op = (attrs, name) => { const m = attrs.match(new RegExp(`\\s${name}="([\\d.]+)"`)); return m ? Number(m[1]) : 1; };

/**
 * Geht die Elemente eines SVG durch und meldet jede markierte Figur (<g data-fig>), deren Vorfahren Deckkraft < 1,
 * einen Filter oder eine Maske tragen – das macht einen Körper durchscheinend oder unscharf.
 */
function figAncestors(svg) {
  const bad = [], stack = [];
  let n = 0;
  const re = /<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g;
  let m;
  while ((m = re.exec(svg))) {
    const [, close, tag, attrs, self] = m;
    if (close) { stack.pop(); continue; }
    if (tag === 'g' && attrs.includes('data-fig')) {
      n++;
      const why = stack.filter((a) => op(a, 'opacity') < 0.999 || /\sfilter="/.test(a) || /\smask="/.test(a));
      if (why.length) bad.push(why[0].slice(0, 120));
    }
    if (!self) stack.push(attrs);
  }
  return { n, bad };
}

const OUT = Object.entries(MOTIFS).flatMap(([cat, l]) => l.map((m) => `${cat}:${m.k}`));

test('Menschen sind nie durchsichtig: keine Deckkraft, kein Filter, keine Maske über einer Figur (alle Motive, Tag und Nacht)', () => {
  let figs = 0, scenes = 0;
  for (const ref of OUT) for (const tod of ['day', 'night', 'fog']) for (const detail of ['list', 'big']) {
    const [category, motif] = ref.split(':');
    const p = planScene({ seed: `q|${ref}|${tod}`, category, motif, tod, w: 320, h: 180, mood: 0.3 });
    if (!v3Supports(p)) continue;
    const mark = [];
    const svg = renderV3(p, { detail, label: false, mark });
    const { n, bad } = figAncestors(svg);
    assert.ok(n <= mark[0].figs.length, `${ref}: mehr Markierungen als gemeldete Figuren`);
    assert.deepEqual(bad, [], `${ref}/${tod}/${detail}: ${bad.length} Figuren unter Deckkraft/Filter/Maske, z. B. ${bad[0]}`);
    figs += n; scenes++;
  }
  assert.ok(scenes > 600 && figs > 6000, `zu wenig geprüft (${scenes} Szenen, ${figs} Figuren)`);
});

test('Menschen decken ab: ein Körper zeigt vor Schwarz und vor Weiß dieselben Pixel (alle Haltungen, Kleidung, Ansichten, Größen)', () => {
  const c = kitScene({ W: 900, H: 420, L: 3, seed: 'deck', hz: 200, f: 860, camY: 1.6, sun: [0.5, 0.7, -0.4], haze: '#ccd', hazeZ: 500 });
  c.side = 1;
  let x = 7;
  const r = () => (x = (x * 16807) % 2147483647) / 2147483647;
  r.pick = (a) => a[Math.floor(r() * a.length)]; r.chance = (q) => r() < q; r.range = (a, b) => a + r() * (b - a); r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.weighted = (l) => { const t = l.reduce((s, q) => s + q[1], 0); let v = r() * t; for (const [k, w] of l) { v -= w; if (v < 0) return k; } return l[0][0]; };
  const poses = ['haengen', 'gefaltet', 'huefte', 'verschraenkt', 'gehen', 'telefon', 'kopf', 'stirn', 'handy', 'handy2', 'zeigen', 'jubel', 'notiz', 'foto', 'arbeit', 'geste'];
  for (const h of [60, 160, 380]) for (const view of ['front', 'back']) {
    let s = '';
    poses.forEach((pose, i) => {
      const xx = 30 + (i % 8) * 110, yy = h > 200 ? 410 : 200 + Math.floor(i / 8) * 200;
      if (h > 200 && i % 8 !== i) return;
      s += body(c, xx, yy, h, { ...dress(r, i % 2 ? 'buero' : 'strasse'), view, pose, m: i % 2 ? -1 : 1, rim: '#fff' });
    });
    const svg = (bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 420" width="900" height="420"><rect width="900" height="420" fill="${bg}"/><defs>${c.defs.join('')}</defs>${s}</svg>`;
    const big = { fitTo: { mode: 'width', value: 2700 } }, a = new Resvg(svg('#000000'), big).render().pixels, b = new Resvg(svg('#ffffff'), big).render().pixels;
    // abgedeckt: Pixel weicht in einem der beiden Bilder vom Hintergrund ab; geprüft wird nur das Innere (alle vier
    // Nachbarn ebenfalls abgedeckt), Kantenglättung am Umriss zählt nicht
    const W = 2700, on = new Uint8Array(a.length / 4);
    for (let i = 0; i < on.length; i++) on[i] = a[4 * i] + a[4 * i + 1] + a[4 * i + 2] > 0 || b[4 * i] + b[4 * i + 1] + b[4 * i + 2] < 765 ? 1 : 0;
    let cover = 0, semi = 0;
    for (let i = W; i < on.length - W; i++) {
      if (!on[i] || !on[i - 1] || !on[i + 1] || !on[i - W] || !on[i + W]) continue;
      const d = Math.abs(a[4 * i] - b[4 * i]) + Math.abs(a[4 * i + 1] - b[4 * i + 1]) + Math.abs(a[4 * i + 2] - b[4 * i + 2]);
      cover++;
      if (d > 60) semi++;
    }
    // Kantenglättung und kleine Glanzlichter (Brillenglas) zählen mit; durchscheinende Kleidung läge weit darüber
    assert.ok(cover > 2000, `${h}/${view}: kaum Figuren gezeichnet`);
    assert.ok(semi / cover < 0.03, `${h}/${view}: ${(100 * semi / cover).toFixed(1)} % halbdurchsichtige Pixel`);
  }
});

test('Skulptur auf dem Börsenplatz: niemand steht halb verdeckt hinter Sockel und Tier', () => {
  let n = 0;
  for (const motif of ['stier', 'baer']) for (let i = 0; i < 24; i++) for (const framing of ['wide', 'close', 'low', 'high']) {
    const p = planScene({ seed: `sk${i}`, category: 'boerse', motif, framing, tod: i % 3 ? 'day' : 'night', w: 320, h: 180, mood: i % 2 ? 0.5 : -0.5 });
    const mark = [];
    renderV3(p, { detail: 'big', label: false, mark });
    const { figs, occ } = mark[0];
    assert.ok(occ.length === 1, 'Skulptur meldet ihren Umriss');
    const o = occ[0];
    for (const [x, y, h] of figs) {
      if (y >= o.base) continue;   // vor dem Sockel
      const w = h * 0.14;
      const hit = x + w > o.x0 && x - w < o.x1 && y > o.top;
      assert.ok(!hit, `${motif}/${i}/${framing}: Figur bei ${Math.round(x)},${Math.round(y)} (h ${Math.round(h)}) steht hinter der Skulptur`);
      n++;
    }
  }
  assert.ok(n > 1000, `nur ${n} Figuren`);
});

test('Füße auf dem Boden: jede gemeldete Figur, jedes Ding steht auf dem Boden der Kulisse (häufige Motive, mehrere Lagen)', () => {
  const refs = Object.keys(V3M);
  for (const ref of refs) for (const seed of ['f1', 'f2']) {
    const [category, motif] = ref.split(':');
    const p = planScene({ seed, category, motif, w: 320, h: 180 });
    if (!v3Supports(p)) continue;
    const feet = [];
    renderV3(p, { detail: 'list', label: false, feet });
    const bad = feet[0].bad;
    assert.deepEqual(bad.slice(0, 3), [], `${ref}/${seed}: schwebende Füße`);
  }
});

test('Animationsebene: jeder Keyframe-Name nur einmal (ein doppelter Name überschreibt still die erste Fassung) und keine ein- und ausgeblendeten Figurenkopien', async () => {
  const fs = await import('node:fs');
  const css = fs.readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');
  const names = [...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const dup = names.filter((x, i) => names.indexOf(x) !== i);
  assert.deepEqual(dup, [], `doppelte @keyframes: ${dup.join(', ')}`);
  const leben = fs.readFileSync(new URL('../public/js/art/v3/leben.js', import.meta.url), 'utf8');
  assert.ok(!/of\('walk'\)/.test(leben), 'keine gehende Figurenkopie über dem stehenden Bild');
});

// ------------------------------------------------------------------------ Licht wie im Foto: bekannte Mängel
/** mittlere Helligkeit (0…1) eines SVG, gerastert mit resvg (wie der E-Ink-Weg, ohne Foto-Nachbearbeitung) */
function meanLum(svg, w = 320) {
  const px = new Resvg(svg, { fitTo: { mode: 'width', value: w } }).render().pixels;
  let s = 0;
  for (let i = 0; i < px.length; i += 4) s += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  return s / (px.length / 4) / 255;
}

test('Innenräume nachts im Kunstlicht: Fertigungshalle, Plenarsaal und Handelssaal nicht viel dunkler als am Tag', () => {
  // vorher (0.179): Fertigungshalle nachts 59 % der Tageshelligkeit, Handelssaal 70 %; jetzt Deckenlicht wie am Tag
  for (const [cat, motif] of [['technik', 'roboter'], ['politik', 'plenarsaal'], ['boerse', 'parkett']]) for (const seed of ['a', 'b']) {
    const L = {};
    for (const tod of ['day', 'night']) L[tod] = meanLum(renderV3(planScene({ seed, category: cat, motif, tod, w: 320, h: 180 }), { detail: 'list', label: false }));
    assert.ok(L.night / L.day > 0.75, `${cat}:${motif}/${seed}: nachts ${(L.night / L.day * 100).toFixed(0)} % der Tageshelligkeit`);
    assert.ok(L.night > 0.33, `${cat}:${motif}/${seed}: nachts zu dunkel (${L.night.toFixed(2)})`);
  }
});

test('Inschriften von Staatskanzlei und Landgericht sind nachts hell auf angestrahltem Gebälk (lesbar), tagsüber dunkel eingetieft', () => {
  const lum = (hex) => { const v = parseInt(hex.slice(1), 16); return (0.2126 * (v >> 16) + 0.7152 * ((v >> 8) & 255) + 0.0722 * (v & 255)) / 255; };
  for (const [cat, motif, word] of [['politik', 'fahnen', 'STAATSKANZLEI'], ['krise', 'waage', 'LANDGERICHT']]) for (const framing of ['wide', 'close', 'low', 'high']) {
    for (const tod of ['night', 'dusk', 'storm', 'day']) {
      const svg = renderV3(planScene({ seed: 'schrift', category: cat, motif, tod, framing, w: 320, h: 180 }), { detail: 'big', label: false });
      const fills = [...svg.matchAll(new RegExp(`<text [^>]*fill="(#[0-9a-f]{6})"[^>]*>${word}<`, 'g'))].map((m) => m[1]);
      if (!fills.length) continue;   // zu klein zum Schreiben (weite Totale)
      const top = fills[fills.length - 1];
      if (tod === 'day') assert.ok(lum(top) < 0.4, `${word}/${framing}/Tag: Schrift nicht dunkel`);
      else {
        assert.ok(lum(top) > 0.7, `${word}/${framing}/${tod}: Schrift nicht hell (${top})`);
        assert.ok(fills.length >= 2 && lum(fills[0]) < 0.15, `${word}/${framing}/${tod}: Schrift ohne dunklen Schatten`);
      }
    }
  }
});

test('Tankstelle: der Preismast steht in jedem Ausschnitt ganz im Bild (Marke oben nicht abgeschnitten)', () => {
  let n = 0;
  for (const framing of ['wide', 'close', 'low', 'high']) for (let i = 0; i < 24; i++) for (const tod of ['day', 'night']) {
    const svg = renderV3(planScene({ seed: `mast${i}`, category: 'verkehr', motif: 'tankstelle', tod, framing, w: 320, h: 180 }), { detail: 'big', label: false });
    const tops = [...svg.matchAll(/<text x="[\d.]+" y="([\d.-]+)"[^>]*font-size="([\d.]+)"[^>]*>WIBOTANK</g)].map((m) => Number(m[1]) - Number(m[2]));
    assert.ok(tops.length >= 1, 'keine Marke im Bild');
    assert.ok(Math.min(...tops) >= 0, `mast${i}/${framing}/${tod}: Marke oben abgeschnitten (${Math.min(...tops).toFixed(0)} px)`);
    n++;
  }
  assert.equal(n, 192);
});

// ------------------------------------------------------------------------ Menschen glaubwürdig (Proportionen, Haltung)
/** Prüfkulisse wie oben (Vorlagen und Verläufe in c.defs) */
const testScene = () => { const c = kitScene({ W: 900, H: 420, L: 3, seed: 'prop', hz: 200, f: 860, camY: 1.6, sun: [0.5, 0.7, -0.4], haze: '#ccd', hazeZ: 500 }); c.side = 1; return c; };

test('Proportionen: Kopf etwa 1/7,5 der Körpergröße, Scheitel auf Körperhöhe (vorn, hinten, alle Größen mit Gesicht)', () => {
  const c = testScene();
  let n = 0;
  for (const h of [130, 220, 400, 640]) for (const view of ['front', 'back']) for (let i = 0; i < 6; i++) {
    const y = 600, svg = body(c, 100 + i * 37, y, h, { skin: '#c89070', hair: ['#2a1c14', '#b08a50', '#6a3a20'][i % 3], top: '#4a5568', kind: i % 2 ? 'sakko' : 'hemd', view });
    // Kopf: <g transform="translate(x cy)[rotate(…)]scale(±k k)">, Vorlagenmaß 100 (ab Radius 6 px)
    const m = svg.match(/<g transform="translate\(([\d.-]+) ([\d.-]+)\)(?:rotate\([^)]*\))?scale\(-?([\d.]+)/);
    assert.ok(m, `${h}/${view}: kein Kopf`);
    const cy = Number(m[2]), rad = Number(m[3]) * 100;
    assert.ok(Math.abs(2 * rad / h - 1 / 7.5) < 0.008, `${h}/${view}: Kopfhöhe ${(h / (2 * rad)).toFixed(2)} Köpfe statt 7,5`);
    assert.ok(Math.abs((y - (cy - rad)) / h - 1) < 0.03, `${h}/${view}: Scheitel bei ${((y - (cy - rad)) / h).toFixed(3)} h`);
    n++;
  }
  assert.equal(n, 48);
});

test('Haltungen: Stehende ohne Vorgabe sind verschieden (Hände hängend, in den Taschen, gefaltet, an der Hüfte; Standbein wechselt)', () => {
  const count = {}, stance = {};
  for (let i = 0; i < 400; i++) {
    const k = figKey(40 + i * 3.7, 300 + (i % 7) * 11, { skin: '#c89070', hair: '#2a1c14' });
    const p = restPose(k.var);
    count[p] = (count[p] ?? 0) + 1;
    stance[k.stance] = (stance[k.stance] ?? 0) + 1;
  }
  assert.deepEqual(Object.keys(count).sort(), ['gefaltet', 'haengen', 'huefte1', 'tasche', 'tasche1']);
  for (const [p, v] of Object.entries(count)) assert.ok(v > 20 && v < 190, `${p}: ${v} von 400`);
  assert.ok(stance['1'] > 60 && stance['-1'] > 60 && stance['0'] > 30, `Standbein: ${JSON.stringify(stance)}`);
  // im Bild: Hände in den Taschen fehlen, sonst sind beide zu sehen – in einer Reihe gleich gekleideter Menschen
  // schwankt die Zahl der sichtbaren Hände (Hautflächen außer dem Kopf)
  const c = testScene(), hands = new Set();
  for (let i = 0; i < 30; i++) hands.add(body(c, 30 + i * 29, 400, 300, { skin: '#c89070', hair: '#2a1c14', top: '#4a5568', kind: 'sakko', view: 'front' }).split('fill="#c89070"').length);
  assert.ok(hands.size >= 2, `nur ${hands.size} verschiedene Handbilder`);
});

test('Siegerehrung (Medaillen, Festhalle): Menschen stehen auf Boden bzw. Bühne, genug Figuren, keine Figur durchsichtig', () => {
  for (const motif of ['medaillen', 'festhalle']) for (const framing of ['wide', 'close', 'low', 'high']) for (const seed of ['e1', 'e2', 'e3']) {
    const p = planScene({ seed, category: 'sport', motif, framing, tod: seed === 'e2' ? 'night' : 'day', w: 320, h: 180 });
    assert.ok(v3Supports(p), `${motif}: Stufe 3`);
    const feet = [], mark = [];
    const svg = renderV3(p, { detail: 'big', label: false, feet, mark });
    assert.deepEqual(feet[0].bad.slice(0, 3), [], `${motif}/${framing}/${seed}: schwebende Füße`);
    assert.ok(mark[0].figs.length >= (motif === 'medaillen' ? 3 : 10), `${motif}/${framing}: nur ${mark[0].figs.length} Figuren`);
    assert.deepEqual(figAncestors(svg).bad, [], `${motif}/${framing}: Figur unter Deckkraft`);
  }
});

test('Bewegungsunschärfe: gehende Figuren melden ihre Hände und Füße (nur mit foto)', () => {
  let moves = 0;
  for (const [category, motif] of [['proteste', 'zug'], ['konsum', 'ladenzeile'], ['verkehr', 'bushaltestelle']]) for (const seed of ['b1', 'b2']) {
    const p = planScene({ seed, category, motif, tod: 'day', w: 320, h: 180 });
    if (!v3Supports(p)) continue;
    const info = {};
    renderV3(p, { detail: 'big', label: false, foto: info });
    assert.ok(Array.isArray(info.moves) && info.W === 1280, 'Bewegungsdaten im foto-Objekt');
    for (const mv of info.moves) assert.ok(mv.length === 5 && mv.every(Number.isFinite) && mv[2] > 0, `Eintrag ${mv}`);
    assert.ok(info.moves.length <= 48);
    moves += info.moves.length;
  }
  assert.ok(moves > 10, `nur ${moves} Bewegungen gemeldet`);
});

/** Pfad in absolute Endpunkte (je Befehl der Endpunkt) zerlegen – zum Vergleich zweier Schreibweisen */
function absPoints(d) {
  const N = { M: 2, L: 2, T: 2, H: 1, V: 1, Q: 4, S: 4, C: 6, A: 7, Z: 0 }, out = [];
  const tok = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g);
  let x = 0, y = 0, sx = 0, sy = 0, cmd = '', i = 0;
  while (i < tok.length) {
    if (/[a-zA-Z]/.test(tok[i])) { cmd = tok[i++]; if (/z/i.test(cmd)) { x = sx; y = sy; out.push([x, y]); continue; } }
    const U = cmd.toUpperCase(), rel = cmd !== U, k = N[U], v = tok.slice(i, i + k).map(Number); i += k;
    if (U === 'H') x = (rel ? x : 0) + v[0];
    else if (U === 'V') y = (rel ? y : 0) + v[0];
    else { x = (rel ? x : 0) + v[k - 2]; y = (rel ? y : 0) + v[k - 1]; }
    if (U === 'M') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; }
    out.push([x, y]);
  }
  return out;
}

test('relPath: kürzere Pfadschrift, gleiche Form (Endpunkte bis auf das Raster 0,1 gleich, auch über lange Pfade)', () => {
  let x = 11;
  const r = () => (x = (x * 16807) % 2147483647) / 2147483647, v = () => (r() * 600 - 100).toFixed(r() < 0.5 ? 0 : 2);
  let saved = 0, total = 0;
  for (let t = 0; t < 300; t++) {
    let d = `M${v()} ${v()}`;
    for (let k = 0; k < 30; k++) {
      const c = 'LQCAHVlqchvz'[Math.floor(r() * 12)];
      d += c === 'A' ? `A${(r() * 20).toFixed(1)} ${(r() * 20).toFixed(1)} 0 ${r() < 0.5 ? 1 : 0} 1 ${v()} ${v()}` : c === 'z' ? `z M${v()} ${v()}` : c + Array.from({ length: { L: 2, Q: 4, C: 6, H: 1, V: 1 }[c.toUpperCase()] }, v).join(' ');
    }
    const e = relPath(d), A = absPoints(d), B = absPoints(e);
    assert.equal(A.length, B.length, `Befehle: ${d} -> ${e}`);
    // Rundung je Schritt auf 0,1: Abweichung bleibt klein, weil relativ geschriebene Punkte vom gerundeten Vorgänger ausgehen
    for (let i = 0; i < A.length; i++) assert.ok(Math.abs(A[i][0] - B[i][0]) < 0.11 && Math.abs(A[i][1] - B[i][1]) < 0.11, `Punkt ${i}: ${A[i]} vs ${B[i]}`);
    saved += d.length - e.length; total += d.length;
  }
  assert.ok(saved / total > 0.1, `nur ${(100 * saved / total).toFixed(0)} % kürzer`);
  assert.equal(relPath('M1e3 2L3 4'), 'M1e3 2L3 4', 'unbekannte Schreibweise bleibt unverändert');
});
