// Menschen-Grafik (public/js/art/people.js, crowd.js): Porträts und Szenen sind bei gleichem Startwert gleich,
// gültiges SVG, klein und schnell genug, sehr vielfältig; Losungen ohne Platzhalter; Barometer beschriftet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { XMLValidator } from 'fast-xml-parser';
import { portrait, portraitTraits, moodOf, guessGender, HAIRSTYLE_IDS, MOODS } from '../public/js/art/people.js';
import { crowd, streetScene, moodGauge, moodFaces, slogansFor } from '../public/js/art/crowd.js';

const valid = (svg) => XMLValidator.validate(svg) === true;

test('Porträt: gleicher Startwert, gleiches Bild; anderer Startwert, anderes Bild', () => {
  const a = portrait({ seed: 'Anna Berger', mood: 'smile', size: 120, role: 'ceo' });
  assert.equal(a, portrait({ seed: 'Anna Berger', mood: 'smile', size: 120, role: 'ceo' }));
  assert.notEqual(a, portrait({ seed: 'Jonas Weber', mood: 'smile', size: 120, role: 'ceo' }));
  // Ausdruck ändert nur das Gesicht, nicht die Person
  assert.deepEqual(portraitTraits({ seed: 'x1' }), portraitTraits({ seed: 'x1' }));
  assert.notEqual(portrait({ seed: 'x1', mood: 'cheer', size: 64 }), portrait({ seed: 'x1', mood: 'worried', size: 64 }));
});

test('Porträt: gültiges SVG, Beschriftung, Größenstufen, unter 8 KB', () => {
  let max = 0;
  for (let i = 0; i < 600; i++) {
    for (const size of [32, 64, 160]) {
      const s = portrait({ seed: `v${i}`, mood: MOODS[i % 5], size, role: ['ceo', 'arbeit', 'rente', 'jung', 'land', 'technik'][i % 6], name: i % 7 ? undefined : `Person ${i}` });
      assert.ok(valid(s), `ungültiges SVG für v${i}/${size}`);
      assert.doesNotMatch(s, /NaN|undefined|Infinity/);
      max = Math.max(max, s.length);
    }
  }
  assert.ok(max < 8192, `größtes Porträt ${max} Bytes`);
  const named = portrait({ seed: 'n', name: 'Mira <Ost>', size: 40 });
  assert.match(named, /role="img" aria-label="Porträt von Mira &lt;Ost&gt;"/);
  assert.match(portrait({ seed: 'n', size: 40 }), /aria-hidden="true"/);
  assert.match(portrait({ seed: 'n', size: 32 }), /ppl-d0/);
  assert.match(portrait({ seed: 'n', size: 160 }), /ppl-d2/);
});

test('Porträt: unter 3 ms je Bild', () => {
  const t0 = performance.now();
  for (let i = 0; i < 2000; i++) portrait({ seed: `t${i}`, mood: MOODS[i % 5], size: i % 2 ? 160 : 40 });
  const per = (performance.now() - t0) / 2000;
  assert.ok(per < 3, `${per.toFixed(2)} ms je Porträt`);
});

test('Porträt: mindestens 97 % verschiedene Merkmalskombinationen bei 5000 Startwerten, alle Frisuren kommen vor', () => {
  const seen = new Set(), hair = new Set(), skin = new Set();
  for (let i = 0; i < 5000; i++) {
    const t = portraitTraits({ seed: `seed-${i}`, role: ['buerger', 'ceo', 'arbeit', 'rente', 'jung', 'land', 'politik'][i % 7] });
    seen.add([t.face, t.skin, t.hair, t.hairColor, t.eyes, t.brows, t.nose, t.glasses, t.beard, t.top, t.cloth, t.bg, t.earrings, t.acc].join('|'));
    hair.add(t.hair); skin.add(t.skin);
  }
  assert.ok(seen.size / 5000 >= 0.97, `nur ${seen.size} von 5000 verschieden`);
  assert.ok(HAIRSTYLE_IDS.length >= 30);
  for (const h of HAIRSTYLE_IDS) assert.ok(hair.has(h), `Frisur ${h} kommt nie vor`);
  assert.equal(skin.size, 12);
});

test('Stimmung und Vorname', () => {
  assert.equal(moodOf(10), 'worried');
  assert.equal(moodOf(50), 'neutral');
  assert.equal(moodOf(90), 'cheer');
  assert.equal(moodOf('jubel'), 'cheer');
  assert.equal(moodOf('gibtsnicht'), 'neutral');
  assert.equal(guessGender('Anna Berger'), 'f');
  assert.equal(guessGender('Jonas Weber'), 'm');
  assert.equal(guessGender('Rentnerin aus Nordhafen'), 'f');
  assert.equal(guessGender('Pflegekraft aus Nordhafen'), null);
  // kein Bart bei weiblich gelesenen Vornamen
  for (let i = 0; i < 200; i++) assert.equal(portraitTraits({ seed: `f${i}`, name: 'Greta Lund' }).beard, null);
});

test('Szenen: gleich bei gleichem Startwert, gültig, unter 40 KB, Dichte nach Teilnehmerzahl', () => {
  const groups = ['arbeit', 'rente', 'jung', 'land', 'unter'];
  for (let i = 0; i < 40; i++) {
    const o = { seed: `p${i}`, group: groups[i % 5], topic: 'Großdemonstration vor dem Parlament', n: [80, 900, 9000, 90000][i % 4] };
    const s = crowd(o);
    assert.equal(s, crowd(o));
    assert.ok(valid(s), `ungültige Szene p${i}`);
    assert.ok(s.length < 40 * 1024, `Szene p${i}: ${s.length} Bytes`);
    assert.match(s, /role="img" aria-label="Illustration: Protest/);
    assert.doesNotMatch(s, /NaN|undefined/);
  }
  const few = crowd({ seed: 'd', group: 'rente', n: 60, place: 'platz' }), many = crowd({ seed: 'd', group: 'rente', n: 80000, place: 'platz' });
  assert.ok((many.match(/<use href="#[^"]*b"/g) ?? []).length > (few.match(/<use href="#[^"]*b"/g) ?? []).length * 1.5);
  for (const place of ['platz', 'strasse', 'parlament', 'werk', 'land']) assert.ok(valid(crowd({ seed: place, place })));
  for (const kind of ['markt', 'cafe', 'park']) for (const season of ['fruehling', 'sommer', 'herbst', 'winter']) for (const hour of [7, 12, 19, 23]) {
    const s = streetScene({ seed: `${kind}${season}`, kind, season, hour });
    assert.ok(valid(s) && s.length < 40 * 1024, `${kind}/${season}/${hour}`);
  }
});

test('Losungen: kurz, deutsch, ohne Platzhalter', () => {
  const topics = ['Warnstreiks in der Branche Industrie: Gewerkschaften legen Werke lahm', 'Großdemonstration der Rentnerverbände vor dem Parlament in Wiborg',
    'Bauernproteste: Traktorkolonnen blockieren Autobahnen', 'Zehntausende Schüler und Studierende demonstrieren für ihre Zukunft', '', 'Mieten und Energiepreise'];
  for (const g of [null, 'arbeit', 'rente', 'unter', 'jung', 'land']) for (const t of topics) {
    const list = slogansFor(t, g);
    assert.ok(list.length >= 4);
    for (const s of list) {
      assert.doesNotMatch(s, /[{}$<>[\]]|undefined|null|NaN|TODO|xxx/i, s);
      assert.ok(s.length >= 4 && s.length <= 28, s);
    }
  }
  const svg = crowd({ seed: 'slog', topic: topics[0], n: 50000 });
  for (const m of svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)) assert.doesNotMatch(m[1], /[{}$]|undefined/);
});

test('Barometer und Gesichterreihe', () => {
  const g = moodGauge(62, 3);
  assert.ok(valid(g));
  assert.match(g, /aria-label="Stimmungsbarometer: 62 von 100, gut, Tendenz steigend um 3 Punkte"/);
  assert.match(moodGauge(20, -5), /fallend um 5/);
  assert.match(moodGauge(150, 0), />100</);
  const f = moodFaces({ group: 'rente', mood: 20, n: 3 });
  assert.equal((f.match(/<svg/g) ?? []).length, 3);
  assert.match(f, /überwiegend besorgt/);
});
