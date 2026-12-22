// Firmensitz-Illustration (public/js/art/hq.js): je Startwert gleich, gültiges SVG, klein und schnell, große Vielfalt
// (mindestens 95 % verschiedene Merkmalskombinationen bei 1000 Firmen je Stufe), Stufe, Krise, Baustelle und Tageszeit
// sichtbar im Bild.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hq, hqTraits, hqStage, todOf, weatherOf, tierIdx, HQ_SECTORS, HQ_STAGES } from '../public/js/art/hq.js';

const balanced = (svg) => {
  const stack = [];
  for (const m of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (m[3] === '/') continue;
    if (m[1] === '/') { if (stack.pop() !== m[2]) return false; } else stack.push(m[2]);
  }
  return stack.length === 0;
};

test('deterministisch je Startwert und Parametern', () => {
  const o = { seed: 'firm-42', stage: 3, sector: 'tech', phase: 'continuous', weather: 'klar' };
  assert.equal(hq(o), hq({ ...o }));
  assert.equal(hq(o), hq({ ...o, w: undefined }));
  assert.notEqual(hq(o), hq({ ...o, seed: 'firm-43' }));
  assert.notEqual(hq(o), hq({ ...o, stage: 2 }));
  // Merkmale der Firma bleiben beim Wachsen gleich
  assert.equal(hqTraits('firm-42', 'tech').sig, hqTraits('firm-42', 'tech').sig);
  assert.match(hq({ ...o, stage: 1 }), new RegExp(`data-sig="${hqTraits('firm-42', 'tech').sig.replace(/\|/g, '\\|')}"`));
});

test('gültiges SVG, Beschreibung, Größe < 30 KB, Zeit < 20 ms je Bild (95. Perzentil) (alle Stufen und Branchen)', () => {
  const times = [];
  let big = 0;
  const phases = ['preopen', 'continuous', 'closing', 'closed'];
  const weathers = ['klar', 'wolkig', 'regen', 'schnee', 'nebel'];
  let i = 0;
  for (const sector of HQ_SECTORS) for (let stage = 0; stage < 5; stage++) for (const crisis of [false, true]) {
    i++;
    const o = { seed: `s${i}`, stage, sector, crisis, build: i % 3 === 0, phase: phases[i % 4], weather: weathers[i % 5], label: 'ABCD', name: 'Testfirma AG', logo: '<rect width="40" height="40" rx="9" fill="#345"/>' };
    const t0 = performance.now();
    const svg = hq({ ...o, seed: `t${i}` });
    times.push(performance.now() - t0);
    big = Math.max(big, svg.length);
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && svg.endsWith('</svg>'), sector);
    assert.ok(balanced(svg), `Tags geschlossen (${sector}, Stufe ${stage})`);
    assert.match(svg, /role="img" aria-label="Firmensitz Testfirma AG: /);
    assert.doesNotMatch(svg, /undefined|NaN|null/);
    const ids = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, 'IDs eindeutig');
    for (const m of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(m[1]), `Verweis ${m[1]}`);
  }
  assert.ok(big < 30_000, `größtes Bild ${big} Bytes`);
  // Median und 95. Perzentil (einzelne Ausreißer durch die Speicherbereinigung paralleler Tests zählen nicht)
  times.sort((a, b) => a - b);
  const p95 = times[Math.floor(times.length * 0.95)], med = times[Math.floor(times.length / 2)];
  assert.ok(med < 5 && p95 < 20, `Median ${med.toFixed(2)} ms, 95. Perzentil ${p95.toFixed(2)} ms`);
});

test('Vielfalt: ≥ 95 % verschiedene Kombinationen bei 1000 Firmen je Stufe', () => {
  for (let stage = 0; stage < 5; stage++) {
    const sigs = new Set(), svgs = new Set();
    for (let i = 0; i < 1000; i++) {
      const sector = HQ_SECTORS[i % HQ_SECTORS.length];
      const svg = hq({ seed: `firma-${i}`, stage, sector, phase: 'continuous', weather: 'klar' });
      sigs.add(`${sector}|${svg.match(/data-sig="([^"]+)"/)[1]}`);
      svgs.add(svg);
    }
    assert.ok(sigs.size >= 950, `Stufe ${stage}: ${sigs.size} von 1000 Merkmalskombinationen verschieden`);
    assert.equal(svgs.size, 1000, `Stufe ${stage}: alle Bilder verschieden`);
  }
});

test('Stufe, Krise, Baustelle, Tageszeit und Wetter im Bild', () => {
  const base = { seed: 'x1', sector: 'industry', phase: 'continuous', weather: 'klar' };
  assert.match(hq({ ...base, stage: 0 }), /Firmensitz Übernommener Betrieb/);
  assert.match(hq({ ...base, stage: 4 }), /Firmensitz Campus/);
  assert.match(hq({ ...base, stage: 2, crisis: true }), /hq-scaff/);
  assert.doesNotMatch(hq({ ...base, stage: 2 }), /hq-scaff/);
  assert.match(hq({ ...base, stage: 2, build: true }), /hq-crane/);
  assert.match(hq({ ...base, stage: 3, sector: 'energy' }), /hq-rotor/);
  assert.match(hq({ ...base, stage: 3, phase: 'closed' }), /#fffbe6/, 'Sterne in der Nacht');
  assert.match(hq({ ...base, stage: 3, weather: 'schnee' }), /<pattern id="[^"]+n\d+"/);
  assert.equal(todOf('preopen'), 'morgen');
  assert.equal(todOf('continuous'), 'tag');
  assert.equal(todOf('closed', 'evening'), 'abend');
  assert.equal(todOf('closed'), 'nacht');
  assert.equal(weatherOf('verschneit'), 'schnee');
  assert.equal(weatherOf('gewittrig'), 'regen');
  assert.equal(HQ_STAGES.length, 5);
});

test('Stufe aus Firmendaten', () => {
  assert.equal(hqStage({ tier: 0, player: true }), 0);
  // Paket 9: Stufe 0 folgt der Firmenstufe – auch notiert und mit mehreren hundert Beschäftigten (übernommener Betrieb)
  assert.equal(hqStage({ tier: 0, player: true, status: 'listed' }), 0);
  assert.equal(hqStage({ tier: 0, player: true, employees: 390 }), 0);
  assert.equal(hqStage({ employees: 390 }), 1, 'Computerfirma: ab Stufe 1 wie bisher');
  assert.equal(tierIdx('Kleiner Mittelstand'), 0);
  assert.equal(tierIdx('Kleinbetrieb'), 0, 'Name in Paket 8');
  assert.equal(tierIdx('Startup'), 0, 'Name bis Paket 8');
  assert.equal(hqStage({ tier: tierIdx('Mittelstand'), player: true }), 2);
  assert.equal(hqStage({ tier: tierIdx('Konzern'), player: true }), 3);
  assert.equal(hqStage({ tier: tierIdx('Indexkandidat'), player: true }), 4);
  assert.equal(hqStage({ employees: 800 }), 1);
  assert.equal(hqStage({ employees: 9000 }), 3);
  assert.equal(hqStage({ w10: true }), 4);
});
