// Nur eine Regenebene: Bilder der Stufe 3, die in der App gerastert werden, tragen keinen gezeichneten Niederschlag
// (renderV3(p, { wx: false })), sonst stünden die Striche still unter dem fallenden Regen der Animationsebene. Ohne den
// Schalter (andere Verwendungen) bleibt der Regen im Bild. Die stille Ersatzebene (stillWxHtml) zeigt Regen und Schnee,
// solange keine Animation läuft; eine Animationsebene mit Niederschlag wird erkannt (fxHasPrecip), damit sie die stille
// ausblendet. Der alte Renderer markiert seinen Niederschlag als Gruppe .wst (wird bei laufender Animation ausgeblendet).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { planScene, renderScene, MOTIFS } from '../public/js/art/index.js';
import { renderV3, v3Supports } from '../public/js/art/v3/index.js';
import { weatherFxHtml, stillWxHtml, fxHasPrecip } from '../public/js/art/parts/weatherfx.js';

/** ein von Stufe 3 gezeichneter Plan mit Tageszeit tod (draußen oder im Innenraum) */
function planFor(tod, room = false) {
  const rooms = Object.entries(MOTIFS).flatMap(([cat, l]) => l.filter((m) => m.room).map((m) => [cat, m.k]));
  for (let v = 0; v < 80; v++) {
    const o = room ? { category: rooms[v % rooms.length][0], motif: rooms[v % rooms.length][1], bg: 'skyline' } : { category: ['firmen', 'konsum', 'bau', 'verkehr'][v % 4], bg: ['vorstadt', 'skyline', 'felder', 'hafen'][v % 4] };
    const p = planScene({ seed: `regen${room ? 'r' : ''}${v}`, tod, w: 320, h: 180, ...o });
    if (v3Supports(p) && p.tod === tod) return p;
  }
  return null;
}
// Regenmuster der Stufe 3 (core.js rainLayer: Kachel 427 × 360)
const rainPat = /<pattern id="[^"]+" width="427" height="360"/;

test('Regen: mit wx false kein Regenmuster im Bild, ohne Schalter schon; Nässe bleibt', () => {
  for (const tod of ['rain', 'storm']) {
    const p = planFor(tod);
    assert.ok(p, tod);
    for (const detail of ['list', 'big']) {
      const fxA = {}, fxB = {};
      const a = renderV3(p, { detail, idp: 'a', label: false, fx: fxA });
      const b = renderV3(p, { detail, idp: 'a', label: false, fx: fxB, wx: false });
      assert.match(a, rainPat, `${tod}/${detail}: gezeichneter Regen ohne Schalter`);
      assert.doesNotMatch(b, rainPat, `${tod}/${detail}: kein gezeichneter Regen mit wx false`);
      assert.ok(b.length > a.length * 0.8, 'sonst dasselbe Bild');
      assert.equal(fxA.still, false);
      assert.equal(fxB.still, true);
      assert.equal(fxB.wx, tod);
      // stille Ersatzebene nur für Bilder ohne gezeichneten Niederschlag
      assert.equal(stillWxHtml(fxA), '');
      const st = stillWxHtml(fxB);
      assert.match(st, /class="wst"/);
      assert.match(st, /wfx-rn/);
      assert.match(st, /data-inj/);
      // laufende Animation mit fallendem Regen erkennbar (blendet die stille aus), beide Stufen
      for (const level of [1, 2]) assert.ok(fxHasPrecip(weatherFxHtml(fxB, { level })), `Animation Stufe ${level} mit Regen`);
    }
  }
});

test('Schnee: mit wx false keine Flocken im Bild, stille Ersatzebene mit Flocken', () => {
  const p = planFor('snow');
  assert.ok(p);
  const fxA = {}, fxB = {};
  const a = renderV3(p, { detail: 'big', idp: 'a', label: false, fx: fxA });
  const b = renderV3(p, { detail: 'big', idp: 'a', label: false, fx: fxB, wx: false });
  // Flocken: zwei Gruppen weißer Punkte (runde Strichenden) über dem ganzen Bild
  const flakes = /<g fill="none" stroke="#fff" stroke-linecap="round"/;
  assert.match(a, flakes);
  assert.doesNotMatch(b, flakes);
  assert.match(stillWxHtml(fxB), /wfx-sf/);
  assert.ok(fxHasPrecip(weatherFxHtml(fxB, { level: 1 })));
});

test('Innenraum: Regen in den Fenstern der Rückwand nur in einer Ebene', () => {
  const p = planFor('rain', true);
  assert.ok(p);
  const fxA = {}, fxB = {};
  const a = renderV3(p, { detail: 'big', idp: 'a', label: false, fx: fxA });
  const b = renderV3(p, { detail: 'big', idp: 'a', label: false, fx: fxB, wx: false });
  const panes = (fxB.hooks ?? []).filter((h) => h.t === 'pane');
  if (!panes.length) return;   // fensterloser Raum
  // Fensterregen (innen.js weatherOutside): ohne Niederschlag im Bild nur noch in den Seitenfenstern (ohne Merkpunkt)
  assert.notEqual(a, b, 'Fensterregen der Rückwand fehlt im Bild ohne Niederschlag');
  const st = stillWxHtml(fxB);
  assert.equal((st.match(/wfx-pn/g) ?? []).length, Math.min(4, panes.length), 'je Fenster ein stiller Regenschleier');
  // volle Stufe: Regen fällt in den Fenstern (blendet den stillen aus); dezent bleibt der stille stehen
  assert.ok(fxHasPrecip(weatherFxHtml(fxB, { level: 2 })), 'Lebensebene mit Regen im Fenster');
  assert.equal(fxHasPrecip(weatherFxHtml(fxB, { level: 1 })), false);
});

test('kein Niederschlag: keine stille Ebene, Animation ohne Regen wird nicht als Niederschlag erkannt', () => {
  const p = planFor('day');
  const fx = {};
  renderV3(p, { detail: 'list', idp: 'a', label: false, fx, wx: false });
  assert.equal(stillWxHtml(fx), '');
  assert.equal(fxHasPrecip(weatherFxHtml(fx, { level: 2 })), false);
  assert.equal(fxHasPrecip(''), false);
});

test('alter Renderer: Niederschlag als ausblendbare Gruppe .wst', () => {
  for (const tod of ['rain', 'storm', 'snow']) {
    const p = planScene({ seed: `alt-${tod}`, category: 'generic', tod, w: 320, h: 180 });
    if (p.tod !== tod) continue;
    assert.match(renderScene(p, { idp: 'x', label: false }), /<g class="wst">/, tod);
  }
  assert.doesNotMatch(renderScene(planScene({ seed: 'alt-tag', category: 'generic', tod: 'day', w: 320, h: 180 }), { idp: 'x', label: false }), /class="wst"/);
});

test('App: Raster ohne Niederschlag unter eigenem Schlüssel, Film-Grundbild ebenso, CSS blendet still aus', () => {
  const root = new URL('../public/', import.meta.url);
  const ill = fs.readFileSync(new URL('js/art/ill.js', root), 'utf8');
  assert.match(ill, /renderV3\(p, \{ detail[^;\n]*wx: false/);
  assert.doesNotMatch(ill, /v3Order\(`\$\{k\}\|\$\{detail\}`/, 'Rasterschlüssel mit Kennung der Fassung ohne Niederschlag');
  assert.match(fs.readFileSync(new URL('js/art/v3/filmraster.js', root), 'utf8'), /renderV3\(p, \{ detail[^;\n]*wx: false/);
  assert.match(fs.readFileSync(new URL('js/fx/wxanim.js', root), 'utf8'), /classList\.toggle\('wfx-wx', fxHasPrecip\(html\)\)/);
  const css = fs.readFileSync(new URL('style.css', root), 'utf8');
  assert.match(css, /\.ill\.wfx-wx > \.wst, \.ill\.wfx-wx svg \.wst \{ display: none; \}/);
  assert.match(css, /\.wst i \{[^}]*animation: none/);
});
