// Icon-System und Logos: Icon-Namen aus Serverdaten sind im Client bekannt, keine Emojis in der Oberfläche,
// jede Firma und Anlageklasse hat eine eigene Bildmarke, Börsenneulinge bekommen ein stabiles Logo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasIcon, icon, ICON_NAMES } from '../public/js/icons.js';
import { hasMark, markSvg, genMark, logo } from '../public/js/logos.js';
import { ACHIEVEMENTS } from './achievements.js';
import { GROUPS as POP_GROUPS } from './population.js';
import { GROUPS as TODO_GROUPS } from './todo.js';
import { COMPANIES } from './world.js';
import { INSTRUMENTS } from './assets.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EMOJI = /\p{Extended_Pictographic}|️/u;

test('Icon-Namen aus Serverdaten sind im Client definiert', () => {
  for (const a of Object.values(ACHIEVEMENTS)) assert.ok(hasIcon(a.icon), `Erfolg ${a.title}: ${a.icon}`);
  for (const g of Object.values(POP_GROUPS)) assert.ok(hasIcon(g.icon), `Gruppe ${g.name}: ${g.icon}`);
  for (const g of Object.values(TODO_GROUPS)) assert.ok(hasIcon(g.icon), `Mein Tag ${g.label}: ${g.icon}`);
  // feste Icons der Einträge in todo.js und der HV-Tagesordnung
  for (const f of ['todo.js', 'agm.js']) {
    const src = fs.readFileSync(path.join(ROOT, 'src', f), 'utf8');
    for (const [, name] of src.matchAll(/icon: '([^']+)'/g)) assert.ok(hasIcon(name), `${f}: ${name}`);
  }
});

test('Keine Emojis in Oberfläche und UI-Daten (E-Mails ausgenommen)', () => {
  const files = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(js|html|css|json|svg)$/.test(f.name)) files.push(p); } };
  walk(path.join(ROOT, 'public'));
  // src/ samt Unterordnern (server/, routes/, game/), ohne Tests
  for (const f of fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })) if (f.endsWith('.js') && !f.endsWith('.test.js')) files.push(path.join(ROOT, 'src', f));
  for (const f of files) {
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*\/\//.test(line)) return;   // Kommentare
      assert.ok(!EMOJI.test(line), `${path.relative(ROOT, f)}:${i + 1} enthält ein Emoji`);
    });
  }
});

test('Icons: Inline-SVG mit currentColor, dekorativ oder mit Label', () => {
  assert.ok(ICON_NAMES.length >= 60);
  const s = icon('bell');
  assert.match(s, /^<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"/);
  assert.doesNotMatch(s, /style=/);
  assert.match(icon('bug', { label: 'Fehler <melden>' }), /role="img" aria-label="Fehler &lt;melden&gt;"/);
  assert.match(icon('gibtsnicht'), /<svg/);   // unbekannt → Rückfall statt Fehler
});

test('Logos: eigene Bildmarke für jede Firma und Anlageklasse, Generator für Börsenneulinge', () => {
  for (const c of COMPANIES) assert.ok(hasMark(c.symbol), `Logo fehlt: ${c.symbol}`);
  for (const i of INSTRUMENTS) assert.ok(hasMark(i.symbol), `Logo fehlt: ${i.symbol}`);
  assert.ok(hasMark('WIBO-10'));
  assert.ok(!hasMark('LUME'));
  assert.deepEqual(genMark('LUME', 'Lumenwerk AG'), genMark('LUME', 'Lumenwerk AG'));
  assert.match(markSvg('LUME', 'Lumenwerk AG'), />L<\/text>/);
  assert.notEqual(genMark('LUME')[0] + genMark('LUME')[1], genMark('DTLX')[0] + genMark('DTLX')[1]);
  assert.match(logo('NVLT', { size: 20 }), /<use href="#lg-NVLT"\/>/);
  assert.equal(logo(''), '');
});
