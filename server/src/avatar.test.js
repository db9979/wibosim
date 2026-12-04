// Erzeugte Spieler-Avatare (public/js/avatar.js): deterministisch, Initialen, Abzeichen, Escaping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avatar, initials, avatarHue } from '../public/js/avatar.js';
import { setRivals, player } from '../public/js/util.js';

test('Initialen aus Spielernamen', () => {
  assert.equal(initials('Anna'), 'A');
  assert.equal(initials('Dagmar Wolf'), 'DW');
  assert.equal(initials('gustav_k'), 'GK');
  assert.equal(initials('FrauHolle'), 'FH');
  assert.equal(initials('ölprinz'), 'Ö');
  assert.equal(initials(''), '?');
  assert.equal(initials(null), '?');
});

test('gleicher Name → gleiches Bild, andere Namen → meist andere Farbe', () => {
  assert.equal(avatar('Bernd'), avatar('Bernd'));
  assert.equal(avatarHue('Bernd'), avatarHue('bernd'));
  const hues = new Set(['Anna', 'Bernd', 'Clara', 'Dagmar', 'Emil', 'Frieda', 'Gustav', 'Hanna'].map(avatarHue));
  assert.ok(hues.size >= 6);
});

test('Größe, Klasse, Abzeichen und Escaping', () => {
  const svg = avatar('<x>"', { size: 40, cls: 'big', badge: 'agent' });
  assert.match(svg, /width="40"/);
  assert.match(svg, /class="avatar big av-agent"/);
  assert.match(svg, /aria-hidden="true"/);
  assert.doesNotMatch(svg, /<x>/);
  assert.doesNotMatch(avatar('Anna'), /av-badge/);
  setRivals(['Robo']);
  assert.match(avatar('Robo'), /av-bot/);
  assert.doesNotMatch(avatar('Robo', { badge: null }), /av-badge/);
  setRivals([]);
});

test('player(): Avatar nur auf Wunsch', () => {
  assert.doesNotMatch(player('Anna'), /avatar/);
  assert.match(player('Anna', { av: 22 }), /class="plink has-av".*<svg class="avatar"[^>]*width="22"/s);
  assert.equal(player(''), '–');
});
