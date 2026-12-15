// Foto-Nachbearbeitung der Stufe-3-Bilder (public/js/art/v3/foto.js): renderV3 liefert mit o.foto den Umriss des Nahen
// (gültiges, schnelles SVG) und die Merkdaten für Tiefe und Licht; ohne o.foto bleibt das Bild unverändert (E-Ink-
// Infomonitor, Fallback). Parameter, Korn und Tiefengewichte sind deterministisch je Meldungsschlüssel. Ohne Canvas
// (Node) ist die Nachbearbeitung aus, das Spiel zeigt dann das heutige SVG.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { planScene } from '../public/js/art/index.js';
import { renderV3 } from '../public/js/art/v3/index.js';
import { FOTO, fotoParams, rowWeights, grainTile, brightPass, toneStops, fotoSize, fotoOk, fotoTime, fotoStats, GT } from '../public/js/art/v3/foto.js';

const CASES = [
  { seed: 'f1', category: 'firmen', bg: 'skyline', tod: 'day', framing: 'wide' },
  { seed: 'p2', category: 'proteste', bg: 'altstadt', tod: 'day', framing: 'close' },
  { seed: 'b4', category: 'boerse', bg: 'bankenviertel', tod: 'night' },
  { seed: 'v5', category: 'verkehr', bg: 'vorstadt', tod: 'rain' },
  { seed: 'i9', category: 'politik', motif: 'plenarsaal', tod: 'night' },
];
const plans = CASES.map((o) => planScene({ w: 320, h: 180, ...o }));
const GRAIN_SVG = 'baseFrequency="0.85"';   // Korn-Filter des SVG (kit.js grain)

test('renderV3 mit foto: Umriss des Nahen als gültiges SVG, Merkdaten für Tiefe und Licht', () => {
  for (const p of plans) {
    const fo = {};
    const svg = renderV3(p, { detail: 'big', label: false, foto: fo });
    assert.ok(svg, `${p.key}: Stufe 3 zeichnet`);
    assert.equal(XMLValidator.validate(fo.near), true, `${p.key}: Umriss ist gültiges XML`);
    assert.match(fo.near, /fill:#fff!important/);
    assert.ok(fo.near.length < svg.length, `${p.key}: Umriss kleiner als das Bild`);
    assert.ok(fo.Zf > 0 && fo.cut > fo.Zf && fo.f > 0 && fo.hz > 0, `${p.key}: Tiefe und Kamera`);
    assert.equal(fo.key, p.key);
    assert.equal(fo.tod, p.tod);
    assert.equal(fo.night, p.tod === 'night');
    // Vignette und Korn macht dann das Canvas
    assert.ok(!svg.includes(GRAIN_SVG), `${p.key}: kein SVG-Korn mit Nachbearbeitung`);
  }
});

test('renderV3 ohne foto unverändert (Fallback und E-Ink): gleiches SVG, mit Korn und Vignette', () => {
  for (const p of plans) {
    const a = renderV3(p, { detail: 'big', idp: 'v', label: false });
    const b = renderV3(p, { detail: 'big', idp: 'v', label: false, foto: null });
    assert.equal(a, b);
    assert.ok(a.includes(GRAIN_SVG), `${p.key}: SVG-Korn ohne Nachbearbeitung`);
    // das Bild mit foto unterscheidet sich nur im Nachspann (Vignette und Korn), nicht im Bildinhalt davor
    const c = renderV3(p, { detail: 'big', idp: 'v', label: false, foto: {} });
    assert.equal(a.slice(0, 2000), c.slice(0, 2000));
    assert.ok(c.length < a.length);
  }
});

test('Parameter deterministisch je Meldungsschlüssel, Tiefenunschärfe nur im Großbild, Glanz nachts und in der Dämmerung', () => {
  const info = (p) => { const fo = {}; renderV3(p, { detail: 'big', label: false, foto: fo }); return fo; };
  const I = plans.map(info);
  const a = fotoParams(I[1], 1280, 720, 'big'), b = fotoParams(info(plans[1]), 1280, 720, 'big');
  assert.deepEqual({ ...a, rowW: [...a.rowW] }, { ...b, rowW: [...b.rowW] }, 'gleicher Schlüssel → gleiche Parameter');
  assert.notEqual(fotoParams(I[0], 1280, 720).seed, fotoParams(I[1], 1280, 720).seed, 'anderer Schlüssel → anderes Korn');
  assert.ok(a.dofPx > 0, 'nahes Motiv: Hintergrund weich');
  assert.equal(fotoParams(I[1], 640, 360, 'list').dofPx, 0, 'Listenbild ohne Tiefenunschärfe');
  assert.equal(fotoParams(I[0], 1280, 720).bloom, 0, 'Tag: kein Glanz');
  assert.equal(fotoParams(I[2], 1280, 720).bloom, FOTO.bloomNight);
  assert.equal(fotoParams(I[3], 1280, 720).bloom, FOTO.bloomDusk, 'Regen: dezenter Glanz');
  assert.ok(fotoParams(I[2], 1280, 720).grain > fotoParams(I[0], 1280, 720).grain, 'nachts mehr Korn');
});

test('Tiefengewichte: über dem Horizont ganz weich, an der Schärfeebene scharf, dahinter zunehmend', () => {
  const info = { Zf: 12, hz: 400, f: 1000, camY: 1.6, standY: 0 };
  const w = rowWeights(info, 720);
  assert.equal(w[100], 1);
  // Zeile des Fußpunkts in der Schärfeebene: y = hz + f · camY / Zf
  const yf = Math.round(400 + (1000 * 1.6) / 12);
  assert.ok(w[yf] < 0.05, `Schärfeebene scharf (${w[yf]})`);
  const yb = Math.round(400 + (1000 * 1.6) / 40);   // 40 m: dahinter
  assert.ok(w[yb] > 0.5, `Hintergrund weich (${w[yb]})`);
  assert.ok(w[719] <= w[yb], 'Vordergrund weniger weich als Hintergrund');
  for (const v of w) assert.ok(v >= 0 && v <= 1);
});

test('Kornkachel deterministisch, je Schlüssel anders, grau um die Mitte', () => {
  const a = grainTile(12345), b = grainTile(12345), c = grainTile(54321);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
  assert.equal(a.length, GT * GT * 4);
  let sum = 0;
  for (let j = 0; j < a.length; j += 4) { assert.ok(a[j] === a[j + 1] && a[j] === a[j + 2] && a[j + 3] === 255); sum += a[j]; }
  const mean = sum / (GT * GT);
  assert.ok(Math.abs(mean - 128) < 3, `Mittel ${mean}`);
});

test('Lichterauszug, Tonwerte und Größen', () => {
  const px = new Uint8ClampedArray([255, 240, 200, 255, 60, 60, 60, 255]);
  brightPass(px);
  assert.ok(px[0] > 200 && px[2] < px[0], 'helles Licht bleibt, leicht warm');
  assert.equal(px[4] + px[5] + px[6], 0, 'dunkles fällt weg');
  // Tonwerte: Schwarz angehoben, Weiß gesenkt, zum Rand mehr Deckkraft (Vignette)
  const [mid, , edge] = toneStops(0.22);
  const y = (x, [, c, a]) => x * (1 - a) + a * c;
  assert.ok(Math.abs(y(0, mid) - FOTO.lift * 255) < 1);
  assert.ok(Math.abs(y(255, mid) - FOTO.white) < 1);
  assert.ok(y(255, edge) < y(255, mid) * 0.8);
  assert.deepEqual(fotoSize(1920, 'big'), { w: 1280, h: 720 });
  assert.deepEqual(fotoSize(960, 'list'), { w: 640, h: 360 });
  assert.deepEqual(fotoSize(320, 'list'), { w: 320, h: 180 });
});

test('Fallback: ohne Canvas aus; zu langsam → für die Sitzung aus', () => {
  assert.equal(fotoOk(), false, 'Node hat kein Canvas');
  fotoTime(FOTO.budgetMs + 1);
  assert.equal(fotoStats.off, '');
  fotoTime(FOTO.budgetMs + 1);
  assert.equal(fotoStats.off, 'langsam');
});
