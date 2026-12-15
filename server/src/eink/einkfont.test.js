// Zeichen außerhalb der mitgelieferten Schriften werden lesbar ersetzt statt als Lücke gezeichnet
import test from 'node:test';
import assert from 'node:assert/strict';
import { foldGlyphs } from './fontmetrics.js';

test('foldGlyphs: fehlende Zeichen lesbar ersetzen, bekannte unverändert', () => {
  assert.equal(foldGlyphs('Nora Aydın'), 'Nora Aydin');
  assert.equal(foldGlyphs('Müller Straße – „Test“ 12,5 % €'), 'Müller Straße – „Test“ 12,5 % €');
  assert.equal(foldGlyphs('<text x="1">Aydın</text>'), '<text x="1">Aydin</text>');
  assert.equal(foldGlyphs('ABC'), 'ABC');
});
