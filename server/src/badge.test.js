// Erzeugte Abzeichen (public/js/art/badge.js): deterministisch je Startwert, gültiges SVG, große Vielfalt,
// gesperrte Silhouette ohne Farbe. Dazu die Zahlenformate der Zahlen-Animation (public/js/fx/motion.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badgeSvg, badgeParts, achBadge, achTier, MOTIF_IDS, PALETTES, SHAPES, MOTIFS } from '../public/js/art/badge.js';
import { parseNum, fmtLike } from '../public/js/fx/motion.js';
import { skyOf } from '../public/js/fx/sky.js';
import { ACHIEVEMENTS } from './achievements.js';

/** einfache Wohlgeformtheits-Prüfung (Tags paarweise, Attribute in Anführungszeichen, nichts außerhalb des Wurzelelements) */
function wellFormed(svg) {
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g;
  let pos = 0, m, roots = 0;
  while ((m = re.exec(svg))) {
    const between = svg.slice(pos, m.index);
    if (/[<>]/.test(between)) return `ungültiges Zeichen vor ${m[0]}: ${between.slice(0, 40)}`;
    if (!stack.length && between.trim()) return 'Text außerhalb des Wurzelelements';
    pos = re.lastIndex;
    const [, close, name, , self] = m;
    if (close) { if (stack.pop() !== name) return `</${name}> passt nicht`; } else if (!self) { if (!stack.length) roots++; stack.push(name); } else if (!stack.length) roots++;
  }
  if (svg.slice(pos).trim()) return 'Rest nach dem Wurzelelement';
  if (stack.length) return `nicht geschlossen: ${stack.join(',')}`;
  if (roots !== 1) return `${roots} Wurzelelemente`;
  return '';
}

test('Bibliothek: mindestens 40 Motive, 12 Paletten, 6 Formen', () => {
  assert.ok(MOTIF_IDS.length >= 40, `${MOTIF_IDS.length} Motive`);
  assert.ok(PALETTES.length >= 12);
  assert.ok(SHAPES.length >= 6);
  for (const k of ['bull', 'bear', 'chartUp', 'coin', 'scale', 'gavel', 'rocket', 'lighthouse', 'crown', 'handshake', 'factory', 'leaf', 'bolt']) assert.ok(MOTIFS[k], k);
});

test('gleicher Startwert → gleiches Bild, andere Startwerte → anderes Bild', () => {
  assert.equal(badgeSvg('erfolg:first_trade'), badgeSvg('erfolg:first_trade'));
  assert.equal(badgeSvg('x', { locked: true }), badgeSvg('x', { locked: true }));
  assert.notEqual(badgeSvg('a'), badgeSvg('b'));
  assert.deepEqual(badgeParts('abc'), badgeParts('abc'));
});

test('jedes Motiv und jede Form ergibt wohlgeformtes SVG (auch gesperrt und mit Zahl)', () => {
  for (const m of MOTIF_IDS) for (const locked of [false, true]) {
    const s = badgeSvg(`m-${m}`, { motif: m, locked });
    assert.equal(wellFormed(s), '', `${m}${locked ? ' gesperrt' : ''}`);
  }
  for (const sh of SHAPES) assert.equal(wellFormed(badgeSvg('f', { shape: sh.id })), '', sh.id);
  for (let i = 0; i < 300; i++) {
    const s = badgeSvg(`seed-${i}`);
    assert.equal(wellFormed(s), '', `seed-${i}`);
    assert.match(s, /^<svg class="bdg" viewBox="0 0 100 100" width="64" height="64" aria-hidden="true" focusable="false"/);
    assert.doesNotMatch(s, /NaN|undefined|null/);
  }
  const lv = badgeSvg('stufe:7', { label: '7', title: 'Stufe <7>' });
  assert.equal(wellFormed(lv), '');
  assert.match(lv, /role="img" aria-label="Stufe &lt;7&gt;"/);
  assert.match(lv, />7<\/text>/);
});

test('Vielfalt: mindestens 95 % von 500 Startwerten unterscheiden sich in Form, Motiv und Palette', () => {
  const combos = new Set();
  for (let i = 0; i < 500; i++) { const q = badgeParts(`seed-${i}`); combos.add(`${q.shape.id}|${q.motif}|${q.palette.id}`); }
  assert.ok(combos.size >= 475, `${combos.size} von 500 verschieden`);
  // alle Formen, Motive und Paletten kommen vor
  const parts = [...Array(500)].map((_, i) => badgeParts(`seed-${i}`));
  assert.equal(new Set(parts.map((q) => q.shape.id)).size, SHAPES.length);
  assert.equal(new Set(parts.map((q) => q.motif)).size, MOTIF_IDS.length);
  assert.equal(new Set(parts.map((q) => q.palette.id)).size, PALETTES.length);
});

test('Erfolge: jedes Abzeichen sieht anders aus, Motiv passt zum Symbol, Stufe nach Schwierigkeit', () => {
  const seen = new Set();
  for (const [id, a] of Object.entries(ACHIEVEMENTS)) {
    const s = achBadge({ id, ...a, unlocked: true });
    const key = s.match(/data-bdg="([^"]+)"/)[1];
    const q = badgeParts(`erfolg:${id}`, { hint: a.icon });
    seen.add(`${key}|${q.rim}|${q.pattern}|${achTier(id)}`);
  }
  assert.equal(seen.size, Object.keys(ACHIEVEMENTS).length);
  assert.match(achBadge({ id: 'short_profit', icon: 'bear', unlocked: true }), /\.bear\./);
  assert.equal(achTier('millionaire'), 'gold');
  assert.equal(achTier('battle_10'), 'silver');
  assert.equal(achTier('first_trade'), 'bronze');
  // gesperrt: graue Silhouette ohne Verläufe
  const l = achBadge({ id: 'millionaire', icon: 'moneybag', unlocked: false });
  assert.match(l, /bdg-locked/);
  assert.doesNotMatch(l, /Gradient|url\(#/);
});

test('mehrfach auf der Seite: eindeutige IDs über uid', () => {
  const a = badgeSvg('x', { uid: 'o1' }), b = badgeSvg('x', { uid: 'o2' });
  const ids = (s) => [...s.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids(a).length >= 3);
  assert.equal(ids(a).filter((x) => ids(b).includes(x)).length, 0);
});

test('Zahlen-Animation: deutsche Zahlen lesen und im selben Format schreiben', () => {
  const p = parseNum('12.345,67 €');
  assert.equal(p.v, 12345.67);
  assert.equal(fmtLike(9876.5, p), '9.876,50 €');
  assert.equal(fmtLike(-3.2, parseNum('▲ −1,25 %')), '▲ −3,20 %');
  assert.equal(fmtLike(-0.001, parseNum('0,00 %')), '0,00 %');
  assert.equal(fmtLike(1234, parseNum('10.000')), '1.234');
  assert.equal(fmtLike(12, parseNum('3 ')), '12 ');
  assert.equal(parseNum('–'), null);
});

test('Himmel der Kopfzeile je Marktphase', () => {
  const wed = Date.UTC(2026, 11, 9, 12), sat = Date.UTC(2026, 11, 12, 12);
  assert.equal(skyOf({ phase: 'preopen' }, wed), 'dawn');
  assert.equal(skyOf({ phase: 'opening' }, wed), 'dawn');
  assert.equal(skyOf({ phase: 'continuous' }, wed), 'day');
  assert.equal(skyOf({ phase: 'closing' }, wed), 'auction');
  assert.equal(skyOf({ phase: 'closed', after: 'evening' }, wed), 'dusk');
  assert.equal(skyOf({ phase: 'closed' }, wed), 'night');
  assert.equal(skyOf({ phase: 'closed', after: 'weekend' }, sat), 'weekend');
  assert.equal(skyOf({ phase: 'closed' }, sat), 'weekend');
  assert.equal(skyOf(null), '');
});
