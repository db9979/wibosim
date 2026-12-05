import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const js = fs.readFileSync(new URL('../public/js/coach.js', import.meta.url), 'utf8');

test('Coach-Tagesnotiz: Kopf mit Datum und Wochentag statt nur Handelstag', () => {
  assert.match(js, /import \{ dayLbl \} from '\.\/days\.js'/);
  assert.match(js, /Tagesnotiz · \$\{noteWhen\(note, c\)\}/);
  assert.match(js, /dayLbl\(day, \{ wd: true \}\)/);
});

test('Coach-Tagesnotiz: ältere Notiz zeigt, wann sie geschrieben wurde', () => {
  assert.match(js, /note\.day === S\.market\?\.day/);
  assert.match(js, /Stand \$\{esc\(t\)\} Uhr/);
});
