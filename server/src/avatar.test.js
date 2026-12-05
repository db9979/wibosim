// Erzeugte Spieler-Avatare (public/js/avatar.js): deterministisch, Initialen, Abzeichen, Escaping.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avatar, initials, avatarHue, setAvatarImages } from '../public/js/avatar.js';
import { logo, markSvg, setLogoImages, logoImage } from '../public/js/logos.js';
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

test('eigene Bilder: Avatar als Bild mit fester Größe, lazy; Rückfall auf das erzeugte Bild', () => {
  const f = `${'ab'.repeat(32)}.webp`;
  setAvatarImages({ Anna: f, Evil: 'x.svg', '<b>': f });
  const a = avatar('Anna', { size: 30 });
  assert.match(a, /class="avatar av-img"/);
  assert.match(a, new RegExp(`<img src="/img/${f}" width="30" height="30" alt="" loading="lazy"`));
  assert.match(a, /style="width:30px;height:30px"/);
  assert.match(a, /aria-hidden="true"/);
  assert.match(avatar('Anna', { label: 'Profilbild' }), /role="img" aria-label="Profilbild"/);
  assert.match(avatar('Evil'), /^<svg/, 'ungültige Datei wird nicht übernommen');
  assert.match(avatar('Anna', { muted: true }), /^<svg/, 'gelöschtes Konto: erzeugtes Bild');
  assert.match(avatar('Anna', { badge: 'agent' }), /av-badge-svg/);
  assert.match(player('Anna', { av: 22 }), /has-av.*av-img/s);
  setAvatarImages({});
  assert.match(avatar('Anna'), /^<svg/);
});

test('eigene Firmenlogos: Bild statt Pool-Logo, eigenes Sprite-Symbol', () => {
  const f = `${'cd'.repeat(32)}.png`;
  setLogoImages({ FRDA: f });
  assert.equal(logoImage('FRDA'), f);
  assert.match(markSvg('FRDA', 'Frieda', { mark: null, sector: 'tech' }), new RegExp(`<image href="/img/${f}"`));
  assert.doesNotMatch(markSvg('NVLT'), /<image/, 'feste Marken bleiben');
  assert.match(logo('FRDA'), /href="#lg-icdcdcdcdcdcdcdcd"/);
  setLogoImages({});
  assert.doesNotMatch(markSvg('FRDA', 'Frieda', { mark: null, sector: 'tech' }), /<image/);
});
