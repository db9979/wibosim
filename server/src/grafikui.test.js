// Symbolsatz, Navigation, Gewinn/Verlust-Farben und Kontrast (Grafik 8 und 12)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasIcon, icon, ICON_NAMES, NAV_ICONS } from '../public/js/icons.js';
import { schemes, check, parseColor } from '../scripts/contrast.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('Symbole: jeder feste Name im Client ist im Satz (keine Lücke, kein stiller Rückfall auf „info“)', () => {
  const files = ['public/app.js', ...fs.readdirSync(path.join(ROOT, 'public/js'), { recursive: true })
    .filter((f) => f.endsWith('.js') && !f.startsWith('art')).map((f) => `public/js/${f}`)];
  const missing = [];
  for (const f of files) for (const [, n] of read(f).matchAll(/\bicon\(\s*'([a-z0-9-]+)'/g)) if (!hasIcon(n)) missing.push(`${f}: ${n}`);
  assert.deepEqual(missing, []);
});

test('Symbole: einheitlich gezeichnet (Strich und Farbe nur aus dem Stil, Inhalt im 24er-Raster)', () => {
  for (const n of ICON_NAMES) {
    const s = icon(n);
    assert.doesNotMatch(s, /stroke-width|stroke="#|fill="#|style=/, `${n}: eigene Strichstärke oder Farbe`);
    for (const [, x] of s.matchAll(/\b(?:cx|cy|x|y)="(-?[\d.]+)"/g)) assert.ok(+x >= 0 && +x <= 24, `${n}: Koordinate ${x} außerhalb des Rasters`);
  }
});

test('Hauptnavigation: jede Ansicht hat ein eigenes, bekanntes Symbol; untere Leiste nutzt den Satz', () => {
  const html = read('public/index.html');
  const views = [...html.matchAll(/<button type="button" data-act="view" data-view="([a-z]+)">/g)].map((m) => m[1]);
  assert.ok(views.length >= 15);
  for (const v of views) assert.ok(NAV_ICONS[v] && hasIcon(NAV_ICONS[v]), `kein Symbol für ${v}`);
  // die zwölf Bereiche der Leiste sind unterscheidbar (keine doppelten Formen)
  const main = ['heute', 'markt', 'depot', 'termine', 'parlament', 'battles', 'clans', 'gruender', 'fortschritt', 'community', 'news', 'hilfe', 'mehr'];
  const shapes = main.map((v) => icon(NAV_ICONS[v]));
  assert.equal(new Set(shapes).size, main.length);
  // statisches HTML der unteren Leiste = Ausgabe von icon() (kein Aufblitzen alter Formen)
  for (const [, v, svg] of html.matchAll(/data-view="([a-z]+)">(<svg class="ico nav-ic"[^]*?<\/svg>)/g)) assert.equal(svg, icon(NAV_ICONS[v], { cls: 'nav-ic' }), `untere Leiste ${v}`);
  // keine bunten Bilder mehr in Navigation und „Mehr“
  const app = read('public/app.js');
  assert.doesNotMatch(app, /NAV_ART|more-art/);
  assert.doesNotMatch(read('public/js/support.js'), /more-art/);
});

test('Gewinn/Verlust: ein Farbsystem über Variablen, keine festen Grün-/Rottöne für Kursrichtungen', () => {
  const css = read('public/style.css');
  const s = schemes(css);
  for (const k of ['dunkel', 'hell']) {
    for (const v of ['--gain', '--loss', '--gain-fill', '--loss-fill', '--gain-soft', '--loss-soft']) assert.ok(s[k][v], `${k}: ${v} fehlt`);
    assert.equal(s[k]['--up'], 'var(--gain)');
    assert.equal(s[k]['--down'], 'var(--loss)');
    assert.equal(s[k]['--buy'], 'var(--gain-fill)');
    assert.equal(s[k]['--sell'], 'var(--loss-fill)');
  }
  // Kursrichtung im Börse-Look und Rückblick ohne feste Werte
  assert.doesNotMatch(css, /\.idx-chip:has\(\.(up|down)\) \{[^}]*rgba\(/);
  assert.doesNotMatch(css, /\.btn\.(buy|sell) \{ background: linear-gradient\(135deg, #/);
  assert.doesNotMatch(css, /\.recap-move\.up \{[^}]*rgba\(/);
  // Pfeil und Vorzeichen zusätzlich zur Farbe
  const util = read('public/js/util.js');
  assert.match(util, /export const chg = [^\n]*arrow\(g\)[^\n]*pct\(x, d\)/);
});

test('Kontrast: alle Hauptpaare erfüllen WCAG AA in Hell, Dunkel und Börse', () => {
  const css = read('public/style.css');
  for (const [k, vars] of Object.entries(schemes(css))) {
    const bad = check(vars).filter((x) => !x.ok).map((x) => `${x.fg} auf ${x.bg}: ${x.ratio}`);
    assert.deepEqual(bad, [], k);
  }
  assert.deepEqual(parseColor('color-mix(in srgb, #ff0000 50%, transparent)', {}), [255, 0, 0, 0.5]);
});

test('Börse-Look: Verlaufsknöpfe tragen weiße Schrift mit mindestens 4,5:1 auf jeder Stufe', () => {
  const css = read('public/style.css');
  const b = schemes(css).boerse;
  for (const k of ['--btn-grad-a', '--btn-grad-b', '--buy-grad-a', '--buy-grad-b', '--sell-grad-a', '--sell-grad-b']) {
    const r = check({ ...b, '--accent-fill': b[k] }).find((x) => x.bg === '--accent-fill');
    assert.ok(r.ratio >= 4.5, `${k}: ${r.ratio}`);
  }
});
