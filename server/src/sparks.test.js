import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sparkCloses, MAX_SYMS, MAX_DAYS } from './sparks.js';

const g = {
  stocks: new Map([['AAA', {}], ['BBB', {}]]),
  store: { dailyBars: (s, n) => Array.from({ length: Math.min(n, 50) }, (_, i) => ({ c: s === 'AAA' ? 10 + i : NaN })) },
};

test('Sparklines: nur bekannte Werte, Tage begrenzt, ungültige Kurse fallen weg', () => {
  const r = sparkCloses(g, ['AAA', 'BBB', 'XXX', 'AAA'], 5);
  assert.deepEqual(Object.keys(r.closes), ['AAA', 'BBB']);
  assert.deepEqual(r.closes.AAA, [10, 11, 12, 13, 14]);
  assert.deepEqual(r.closes.BBB, []);
  assert.equal(sparkCloses(g, ['AAA'], 999).closes.AAA.length, MAX_DAYS);
  assert.equal(sparkCloses(g, 'AAA').closes && Object.keys(sparkCloses(g, 'AAA').closes).length, 0);
  assert.ok(MAX_SYMS >= 20);
});

test('Aktion „sparks“ ist eingetragen und nur lesend', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('./server/actions.js', import.meta.url), 'utf8');
  assert.match(src, /sparks: \(p, m\) => \(\{ sparks: sparkCloses\(game, m\?\.symbols, m\?\.days\) \}\)/);
  assert.match(src, /READ_ONLY\.add\('sparks'\)/);
});
