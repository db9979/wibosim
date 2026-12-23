// Stylesheet: Eine Klasse soll ihre Grundregel an einer Stelle haben. Steht dieselbe Regel „.name { … }“ weit entfernt noch
// einmal, überschreibt die spätere die frühere unbemerkt (so rutschte das Symbol der runden Abzeichen aus der Mitte).
// Ergänzungen gehören zur vorhandenen Regel, Sonderfälle bekommen einen Bereich davor („#v-depot .name“).
// BESTAND: was es bei Einführung des Tests schon gab. Die Liste darf kürzer werden, nicht länger.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const DIR = new URL('../public/', import.meta.url);
const FAR = 300;   // Zeilen: bis hierhin gilt es als dieselbe Stelle
const BESTAND = new Set(`
  ach ballot-btn battle-card bdg bracket cel chip down dp-eq empty-art flash-down flash-up flat flow-row gl ib-row ic
  ico idx-chip ill level-box logo modal more-grid more-item nav-pop-extra nav-pop-item ol-name phase poll-row pr-arch
  pr-archive pr-fw-grid pr-movers pr-paper px-big q-count q-foot q-top recap tier tip-pay toast-x zt-front`.split(/\s+/).filter(Boolean));

/** Grundregeln außerhalb von @media & Co.: [Klasse, Zeile] für jeden Selektor, der nur aus einer Klasse besteht */
function baseRules(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\/|"(?:[^"\\\n]|\\.)*"|url\([^)]*\)/g, (t) => t.replace(/[^\n]/g, ' '));
  const out = [];
  let depth = 0, from = 0, line = 1;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (c === '\n') line++;
    else if (c === '{') {
      if (depth === 0) for (const sel of src.slice(from, i).split(',')) { const m = /^\s*\.([a-zA-Z_][\w-]*)\s*$/.exec(sel); if (m) out.push([m[1], line]); }
      depth++; from = i + 1;
    } else if (c === '}') { depth--; from = i + 1; } else if (c === ';') from = i + 1;
  }
  assert.equal(depth, 0, 'Klammern gehen auf');
  return out;
}
/** Klassen mit Grundregeln, die mehr als FAR Zeilen auseinanderliegen: Klasse → Fundstellen */
function farDuplicates(files) {
  const at = new Map();
  let base = 0;
  for (const [name, css] of files) {   // verschiedene Dateien zählen immer als weit entfernt
    for (const [cls, line] of baseRules(css)) { if (!at.has(cls)) at.set(cls, []); at.get(cls).push({ pos: base + line, at: `${name}:${line}` }); }
    base += css.split('\n').length + FAR + 1;
  }
  return new Map([...at].filter(([, l]) => l.some((x, i) => i && x.pos - l[i - 1].pos > FAR)).map(([c, l]) => [c, l.map((x) => x.at)]));
}

test('Stylesheet: keine neue Klasse mit Grundregeln an weit entfernten Stellen', (t) => {
  const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.css')).sort().map((f) => [f, fs.readFileSync(new URL(f, DIR), 'utf8')]);
  const dup = farDuplicates(files);
  const neu = [...dup].filter(([c]) => !BESTAND.has(c)).map(([c, l]) => `.${c}: ${l.join(', ')}`);
  assert.deepEqual(neu, [], `Grundregel doppelt – mit der vorhandenen zusammenlegen oder den Bereich davor schreiben:\n${neu.join('\n')}`);
  const weg = [...BESTAND].filter((c) => !dup.has(c));
  if (weg.length) t.diagnostic(`nicht mehr doppelt, bitte aus BESTAND streichen: ${weg.join(' ')}`);
});

test('Stylesheet: der Prüflauf erkennt weit entfernte Dopplungen und lässt nahe, bedingte und eingegrenzte zu', () => {
  const gap = '\n'.repeat(FAR + 5);
  assert.deepEqual([...farDuplicates([['a.css', `.x { top: 0 }${gap}.y, .x { left: 0 }`]]).keys()], ['x']);
  assert.equal(farDuplicates([['a.css', `.x { top: 0 }\n.x { left: 0 }`]]).size, 0);
  assert.equal(farDuplicates([['a.css', `.x { top: 0 }${gap}@media (max-width: 1px) { .x { left: 0 } }${gap}#v .x, .x:hover, .x .z { left: 0 } /* .x { } */`]]).size, 0);
  assert.deepEqual([...farDuplicates([['a.css', '.x { top: 0 }'], ['b.css', '.x { left: 0 }']]).keys()], ['x']);
});
