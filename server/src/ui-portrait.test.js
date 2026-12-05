// Firmenporträt im Client: Adresse #firma/SYM, Knopf „Firmenporträt“, SVG-Diagramme, Route und Druck-CSS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portraitSym, portraitUrl, portraitBtn, barsSvg, lineSvg, norm, SOURCE } from '../public/js/portraitcore.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('Adresse: #firma/SYM wird erkannt, alles andere nicht', () => {
  assert.equal(portraitSym('#firma/NVLT'), 'NVLT');
  assert.equal(portraitSym('firma/nvlt'), 'NVLT');
  assert.equal(portraitSym('#firma%2FQBIT'), 'QBIT');
  assert.equal(portraitSym('#markt'), null);
  assert.equal(portraitSym('#firma/'), null);
  assert.equal(portraitSym('#firma/<script>'), null);
  assert.equal(portraitSym('#firma/%E0%A4%A'), null, 'kaputte Kodierung wirft nicht');
  assert.equal(portraitUrl('nvlt', 'https://wibo.example'), 'https://wibo.example/firma/NVLT');
});

test('Knopf „Firmenporträt“: data-prt, Beschriftung, maskiert', () => {
  const b = portraitBtn('NVLT');
  assert.match(b, /data-prt="NVLT"/);
  assert.match(b, />Firmenporträt</);
  assert.match(b, /^<button type="button"/);
  assert.ok(!portraitBtn('"><img>').includes('"><img>'));
  assert.equal(SOURCE, 'WiBoSim – fiktive Börse Wiborien');
});

test('Diagramme: Balken mit negativen Werten, Linien, leere Daten', () => {
  const b = barsSvg([3, -1, null, 2], ['Q1', 'Q2', 'Q3', 'Q4'], (v) => String(v));
  assert.equal((b.match(/<rect/g) ?? []).length, 3);
  assert.match(b, /class="neg"/);
  assert.match(b, /class="last"/);
  assert.match(barsSvg([], []), /keine Daten/);
  const l = lineSvg([{ pts: [[1, 10], [2, 12], [3, 11]], cls: 'a', area: true }], { area: true, marks: [{ x: 2, y: 12, label: 'Hoch 12' }] });
  assert.match(l, /<path d="M/);
  assert.match(l, /prt-area/);
  assert.match(l, /Tag 1/);
  assert.match(l, /Hoch 12/);
  assert.match(lineSvg([{ pts: [[1, 10]] }]), /zu wenig Kursverlauf/);
  assert.deepEqual(norm([[1, 50], [2, 55], [3, 60]], 2), [[2, 100], [3, (60 / 55) * 100]]);
});

test('Knopf beim Wert, im Reiter „Unternehmen“ und bei eingestellten Werten', () => {
  const trade = read('public/js/trade.js');
  assert.match(trade, /kind === 'stock' \? `<div class="sh-prt">\$\{portraitBtn\(t\.symbol\)\}/, 'Kopf des Werts');
  assert.match(trade, /portraitBtn\(c\.symbol, \{[^}]*label: 'Firmenporträt öffnen'/, 'Reiter Unternehmen');
  assert.match(read('public/js/delisted.js'), /portraitBtn\(c\.symbol/, 'Hinweis zu eingestellten Werten');
});

test('Route und Verlauf: /firma/SYM, #firma/SYM, Zurück schließt, Drucken', () => {
  const app = read('public/app.js');
  assert.match(app, /initPortrait\(\)/);
  assert.match(app, /portraitStart\(`#\$\{startView\}`\)/);
  const idx = read('src/server/actions.js');
  assert.match(read('src/routes/invites.js'), /app\.get\('\/firma\/:sym'/);
  assert.match(idx, /READ_ONLY\.add\('portrait'\)/);
  assert.match(idx, /portrait: \(p, m\) => \(\{ portrait: game\.portrait\.view/);
  const js = read('public/js/portrait.js');
  assert.match(js, /history\.pushState\(state, '', `#firma\/\$\{sym\}`\)/);
  assert.match(js, /addEventListener\('popstate'/);
  assert.match(js, /window\.print\(\)/);
  assert.match(js, /Drucken \/ als PDF/);
  assert.match(js, /@top-left/);
});

test('Druck-CSS: nur das Porträt, helle Farben, keine Knöpfe, Umbrüche zwischen Abschnitten', () => {
  const css = read('public/style.css');
  const i = css.indexOf('/* ---------- Firmenporträt');
  assert.ok(i > 0, 'eigener Block am Ende');
  const block = css.slice(i);
  const print = block.slice(block.indexOf('@media print'));
  assert.match(print, /body\.prt-open > \*:not\(#prtPage\):not\(\.logo-sprite\) \{ display: none !important; \}/);
  assert.match(print, /--bg: #fff/);
  assert.match(print, /\.prt-bar, \.prt-page button/);
  assert.match(print, /break-inside: avoid/);
  assert.match(print, /color-scheme: light/);
});

test('Hilfe und Glossar: Eintrag „Firmenporträt“', async () => {
  const { CARD_HELP, TERMS } = await import('../public/js/helptext.js');
  assert.ok(CARD_HELP.portrait && CARD_HELP.portrait.match.includes('Firmenporträt'));
  assert.ok(TERMS['Firmenporträt']?.short);
});
