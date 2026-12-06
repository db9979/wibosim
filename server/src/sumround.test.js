import test from 'node:test';
import assert from 'node:assert/strict';
const { roundParts, pollTable, factorDigits, outlookParts } = await import('../public/js/sumround.js');

const sum = (a) => Math.round(a.reduce((x, y) => x + y, 0) * 1000) / 1000;

test('roundParts: gerundete Teile ergeben die gerundete Summe', () => {
  assert.deepEqual(roundParts([33.333, 33.333, 33.334], 0), [33, 33, 34]);
  assert.equal(sum(roundParts([0.264, 0.261, 0.179, 0.171, 0.125], 3, 1)), 1);
  // Branchenausblick Industrie: Politik +2,26 · Konjunktur −1,94 · Zinsen +0,74 · Rest +0,54 = +1,6
  const r = roundParts([2.26, -1.94, 0.74, 0.54], 1, 1.6);
  assert.equal(sum(r), 1.6);
});

test('Umfrage: Parteien + Sonstige = 100 %, keine Mischung aus Umfrage und Projektion', () => {
  const parties = [
    { id: 'wvp', onBallot: true, projected: 0.25 }, { id: 'suw', onBallot: true, projected: 0.24 },
    { id: 'ga', onBallot: true, projected: 0.16 }, { id: 'bb', onBallot: true, projected: 0.12 },
    { id: 'lmp', onBallot: true, projected: 0.11 }, { id: 'bfw', onBallot: true, projected: 0.06 },
  ];
  // letzte Umfrage vor Aufnahme der neuen Partei (bfw fehlt) – früher: 112,8 %
  const last = { shares: { wvp: 0.264, suw: 0.261, ga: 0.171, bb: 0.128, lmp: 0.125 } };
  const t = pollTable(parties, last);
  assert.equal(t.fromPoll, false);
  assert.equal(sum([...t.rows.map((r) => r.v), t.rest]), 1);
  assert.equal(t.rows.find((r) => r.p.id === 'wvp').v, 0.25);
  // vollständige Umfrage über 100 % (alter Spielstand) wird normiert
  const t2 = pollTable(parties, { shares: { wvp: 0.3, suw: 0.3, ga: 0.2, bb: 0.15, lmp: 0.1, bfw: 0.1 } });
  assert.equal(t2.fromPoll, true);
  assert.equal(t2.rest, 0);
  assert.equal(sum(t2.rows.map((r) => r.v)), 1);
});

test('Markterwartung: Faktoren mit Nachkommastelle, wenn das Produkt der gerundeten Faktoren nicht passt', () => {
  assert.equal(factorDigits(0.892, [0.975, 0.915, 1]), 1);   // 98 % × 92 % × 100 % = 90 % ≠ 89 %
  assert.equal(factorDigits(0.9, [0.98, 0.92, 1]), 0);
});

test('Branchenausblick: Rest als „übrige Einflüsse“', () => {
  const p = outlookParts({ total: 1.6, reasons: [{ label: 'Politik', pp: 2.26 }, { label: 'Konjunktur', pp: -1.94, priced: true }, { label: 'Zinsen', pp: 0.74, priced: true }] });
  assert.equal(p.length, 4);
  assert.equal(p[3].label, 'übrige Einflüsse');
  assert.equal(outlookParts({ total: 1, reasons: [{ label: 'Politik', pp: 1 }] }).length, 1);
});
