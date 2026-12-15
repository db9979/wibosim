// Spielerfigur, Profilbanner, Liga-Rahmen und Vitrine (public/js/art/look.js, src/look.js), dazu die Seltenheiten der
// Abzeichen (Platin), die Logo-Familien mit Kleinfassung (logos.js) und die Pokal-Optionen (trophy.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_SLOTS, LOOK_KEYS, lookCode, lookDecode, normLook, lookFromSeed, lookLocked, safeLook, lookSvg, leagueFrameSvg, LEAGUE_FRAMES, bannerSvg, BANNER_IDS, lookList, SHOWCASE_MAX } from '../public/js/art/look.js';
import { setLook, lookView, lookOf, showcaseOf, looksMap, lookCodeOf } from './look.js';
import { achTier, achBadge, RARITIES, RARITY_LABEL } from '../public/js/art/badge.js';
import { trophySvg } from '../public/js/art/trophy.js';
import { logoFamily, logoBig, FAMILY_RX } from '../public/js/logos.js';
import { ACHIEVEMENTS } from './achievements.js';

const fakeGame = (players = []) => {
  const sent = [];
  return { players: new Map(players.map((p) => [p.id, p])), markDirty() {}, broadcast(m) { sent.push(m); }, sent };
};
const player = (o = {}) => ({ id: 'p1', name: 'Mara Feldkamp', xp: 0, achievements: [], ...o });
const firstLocked = (slot) => lookList(slot).find((it) => it.need);

test('Katalog: jeder Baustein hat Teile, Kodierung hin und zurück', () => {
  for (const [k, , list] of LOOK_SLOTS) assert.ok(list.length > 1, k);
  for (const name of ['Mara Feldkamp', 'Jonte Brask', 'x', 'Ödön Ülker']) {
    const l = lookFromSeed(name);
    assert.deepEqual(lookDecode(lookCode(l)), l);
    assert.deepEqual(Object.keys(l).sort(), [...LOOK_KEYS].sort());
  }
  assert.equal(lookCode(null), '');
  assert.equal(lookDecode(''), null);
});

test('normLook ersetzt Unbekanntes durch die Basis, Startfiguren sind frei', () => {
  const base = lookFromSeed('Mara Feldkamp');
  const n = normLook({ hair: 'gibtsnicht', acc: 42, top: 'trikot' }, base);
  assert.equal(n.hair, base.hair);
  assert.equal(n.top, 'trikot');
  for (const name of ['A', 'B', 'Clara', 'Dorian']) assert.deepEqual(lookLocked(lookFromSeed(name), { level: 1, ach: new Set() }), [], name);
});

test('Freischaltung: Stufe und Erfolg, gesperrte Teile werden beim Lesen ersetzt', () => {
  const crown = { ...lookFromSeed('Mara'), acc: 'krone' };
  assert.equal(lookLocked(crown, { level: 1, ach: new Set() }).length, 1);
  assert.deepEqual(lookLocked(crown, { level: 1, ach: new Set(['season_gold']) }), []);
  assert.notEqual(safeLook(crown, { level: 1, ach: new Set() }).acc, 'krone');
});

test('setLook: prüft Bausteine, Werte, Freischaltungen und Vitrine', () => {
  const p = player();
  const g = fakeGame([p]);
  assert.throws(() => setLook(g, p, { look: { foo: 'bar' } }), /unbekannter Baustein/);
  assert.throws(() => setLook(g, p, { look: { hair: '<svg>' } }), /unbekannte Wahl/);
  assert.throws(() => setLook(g, p, { look: { hair: 'x'.repeat(700) } }), /ungültig/);
  assert.throws(() => setLook(g, p, { look: ['a'] }), /ungültig/);
  const lk = firstLocked('acc');
  assert.throws(() => setLook(g, p, { look: { acc: lk.id } }), /noch nicht freigeschaltet/);
  assert.throws(() => setLook(g, p, { look: { acc: 'krone' } }), /noch nicht freigeschaltet/);
  const free = lookList('top').find((it) => !it.need && it.id !== lookFromSeed(p.name).top);
  const v = setLook(g, p, { look: { top: free.id } });
  assert.ok(v.look);
  assert.equal(g.sent.at(-1)?.type, 'look');
  assert.equal(g.sent.at(-1)?.code, lookCodeOf(p));
  // Krone mit Erfolg erlaubt
  p.achievements = ['season_gold', 'first_trade'];
  setLook(g, p, { look: { acc: 'krone' } });
  assert.equal(p.look.acc, 'krone');
  // Vitrine
  assert.throws(() => setLook(g, p, { show: ['millionaire'] }), /freigeschaltete/);
  assert.throws(() => setLook(g, p, { show: Array(SHOWCASE_MAX + 1).fill('first_trade') }), /höchstens/);
  setLook(g, p, { show: ['season_gold', 'season_gold'] });
  assert.deepEqual(showcaseOf(p), ['season_gold']);
  // Erfolg verloren (z. B. Rücksetzung) → Krone wird beim Lesen ersetzt, Vitrine gefiltert
  p.achievements = ['first_trade'];
  assert.notEqual(lookOf(p).acc, 'krone');
  assert.deepEqual(showcaseOf(p), []);
  // zurück zu den Initialen
  setLook(g, p, { look: null });
  assert.equal(p.look, null);
  assert.equal(lookOf(p), null);
});

test('Rückwärtskompatibel: alte Spielstände ohne Figur, Rivalen ohne Figur', () => {
  const old = { id: 'o', name: 'Alt Spieler', xp: 500, achievements: ['first_trade'] };
  const rival = { id: 'r', name: 'Rivale', rival: true, look: lookFromSeed('Rivale') };
  const g = fakeGame([old, rival]);
  assert.equal(lookOf(old), null);
  assert.equal(lookCodeOf(old), '');
  assert.deepEqual(looksMap(g), {});
  const v = lookView(old);
  assert.equal(v.look, null);
  assert.ok(v.suggest && v.level >= 1);
  assert.ok(Array.isArray(v.needs.acc) && v.needs.acc.every((x) => typeof x.need === 'string'));
  assert.throws(() => setLook(g, rival, { look: {} }), /Rivalen/);
  setLook(g, old, { look: {} });
  assert.deepEqual(Object.keys(looksMap(g)), ['Alt Spieler']);
});

test('Bilder: Figur, Liga-Rahmen und Banner sind gültiges SVG ohne Skript', () => {
  const svg = lookSvg(lookFromSeed('Mara'), { size: 64, label: 'Figur' });
  assert.match(svg, /^<svg[^>]*viewBox/);
  assert.match(lookSvg(lookFromSeed('Mara'), { zoom: 'gesicht' }), /viewBox="25 18 50 50"/);
  assert.equal(LEAGUE_FRAMES.length, 5);
  for (let t = 0; t < 5; t++) assert.match(leagueFrameSvg(t, { size: 132, uid: 't' }), /^<svg/);
  for (const id of BANNER_IDS) { const b = bannerSvg(id, { uid: id }); assert.match(b, /^<svg/); assert.doesNotMatch(b, /<script|on\w+=/i); }
});

test('Seltenheiten: Bronze bis Platin, Platin-Abzeichen mit Kennzeichen', () => {
  assert.deepEqual(RARITIES, ['bronze', 'silver', 'gold', 'platinum']);
  assert.equal(RARITY_LABEL.platinum, 'Platin');
  assert.equal(achTier('season_gold'), 'platinum');
  assert.equal(achTier('millionaire'), 'gold');
  for (const id of Object.keys(ACHIEVEMENTS)) assert.ok(RARITIES.includes(achTier(id)), id);
  const svg = achBadge({ id: 'season_gold', icon: 'medal-1', unlocked: true }, { size: 60, uid: 'x' });
  assert.match(svg, /data-tier="platinum"/);
});

test('Pokale: Metall und Gravur, Logos: Familie und Großansicht', () => {
  const t = trophySvg('x', { size: 40, place: 1, metal: 'platin', plate: '2026', label: 'Pokal' });
  assert.match(t, /data-metal="platin"/);
  assert.match(t, /2026/);
  assert.match(trophySvg('x', { size: 40, place: 2 }), /^<svg/);
  const fam = logoFamily('NVLT');
  assert.ok(Object.hasOwn(FAMILY_RX, fam));
  assert.equal(logoFamily('NVLT'), fam);   // stabil
  const big = logoBig('NVLT', { size: 96, name: 'Novalith Systems AG', label: 'Logo' });
  assert.match(big, /class="tlogo lgx lg-big"/);
  assert.match(big, /aria-label="Logo"/);
});
