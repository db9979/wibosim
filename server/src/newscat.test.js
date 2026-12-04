// Rubriken der Nachrichtenliste, Branchen-Symbole und Parteiwappen (Client-Bausteine ohne DOM)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsCat, NEWS_CATS } from '../public/js/newscat.js';
import { hasSectorIcon, sectorIcon, sectorHue } from '../public/js/sectoricons.js';
import { partyMarkSvg, partyMark } from '../public/js/partymark.js';
import { hasIcon } from '../public/js/icons.js';
import { SECTORS } from './world.js';

test('Nachrichten: Rubrik aus Quelle, Kennung und Symbol', () => {
  assert.equal(newsCat({ real: true, source: 'Tagesschau' }), 'welt');
  assert.equal(newsCat({ real: false, source: 'Parlament von Wiborien', id: 'bill-1' }), 'politik');
  assert.equal(newsCat({ real: false, source: 'Wahlleitung Wiborien', id: 'wahl-1' }), 'politik');
  assert.equal(newsCat({ real: false, source: 'Zentralbank', id: 'cb-1' }), 'zentralbank');
  assert.equal(newsCat({ real: false, source: 'Ratingagentur Meridian', symbol: 'NVLT' }), 'rating');
  assert.equal(newsCat({ real: false, source: 'Wirtschaftsredaktion', id: 'chain-1' }), 'konjunktur');
  assert.equal(newsCat({ real: false, source: 'Rohstoffmärkte', symbol: 'GAS' }), 'energie');
  assert.equal(newsCat({ real: false, source: 'Kryptomarkt', symbol: 'WIBC' }), 'krypto');
  assert.equal(newsCat({ real: false, source: 'Unternehmensmeldung', symbol: 'NVLT' }), 'unternehmen');
  assert.equal(newsCat({ real: false, source: 'Börse Wiborien', id: 'idx-1' }), 'boerse');
  assert.equal(newsCat({ real: false, source: 'Redaktion (Admin)', id: 'admin-1' }), 'redaktion');
  assert.equal(newsCat({ real: false, source: 'WiBo-Ticker (simuliert)', id: 'sim-1' }), 'spielwelt');
  assert.equal(newsCat(null), 'spielwelt');
  for (const c of Object.values(NEWS_CATS)) assert.ok(hasIcon(c.icon), c.icon);
});

test('Branchen: jede Branche hat ein Symbol und eine Farbe', () => {
  for (const k of Object.keys(SECTORS)) {
    assert.ok(hasSectorIcon(k), `Symbol fehlt: ${k}`);
    assert.match(sectorHue(k), /^#[0-9a-f]{6}$/);
    assert.match(sectorIcon(k), /^<svg class="ico sec-ico/);
  }
  assert.match(sectorIcon('gibtsnicht'), /<svg/);
});

test('Parteiwappen: Kürzel escaped, Farbe geprüft, Mini-Variante mit Anfangsbuchstabe', () => {
  const s = partyMarkSvg('A<B', '#123456', 'x');
  assert.match(s, />A&lt;B<\/text>/);
  assert.match(partyMarkSvg('WVP', 'rot', 'y'), /#888888/);
  assert.match(partyMarkSvg('WVP', '#1d4ed8', 'z', true), />W<\/text>/);
  assert.match(partyMark({ short: 'WVP', color: '#1d4ed8' }, { size: 30 }), /<use href="#pm-WVP-1d4ed8"\/>/);
  assert.equal(partyMark(null), '');
});
