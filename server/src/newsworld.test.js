// Regelwerk für Weltgeschehen: Notenbanken, Zölle, Opec, Lieferketten, Exportkontrollen, Kriege, Wahlen,
// Konjunkturdaten der USA/Chinas, Rohstoffe, Ernte, Unwetter, Cyberangriffe, Pandemie – mit falschen Freunden
// und Verneinungen. Alle Schlagzeilen sind selbst formuliert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze } from './newsanalysis.js';

// [Schlagzeile, erwartete Themen { thema: +1 | -1 }, erwartete Branchen (optional)]
export const WORLD_HITS = [
  ['Fed senkt Leitzins um einen Viertelpunkt', { rates: -1, usd: -1 }],
  ['US-Notenbank erhöht die Zinsen überraschend', { rates: 1, usd: 1 }],
  ['Bank of Japan hebt Zinsen erstmals seit Jahren an', { rates: 1 }],
  ['Schweizerische Nationalbank senkt den Leitzins', { rates: -1 }],
  ['Chinesische Zentralbank lockert die Geldpolitik', { rates: -1 }],
  ['USA verhängen Strafzölle auf Stahl aus der EU', { tariffs: 1 }],
  ['China kündigt Gegenzölle auf US-Agrarprodukte an', { tariffs: 1 }],
  ['Zollpause: USA setzen neue Zölle für 90 Tage aus', { tariffs: -1 }],
  ['Handelsstreit zwischen Brüssel und Washington beigelegt', { tariffs: -1 }],
  ['Opec+ einigt sich auf höhere Fördermengen', { oil: -1 }],
  ['Saudi-Arabien drosselt die Ölförderung', { oil: 1 }],
  ['Opec-Staaten kürzen Ölförderung deutlich', { oil: 1 }],
  ['Opec weitet die Rohölproduktion aus', { oil: -1 }],
  ['Ölembargo gegen Förderland verschärft', { oil: 1 }],
  ['Angriffe im Roten Meer: Reedereien meiden den Suezkanal', { supply: 1 }],
  ['Containerfrachtraten steigen kräftig', { supply: 1 }],
  ['Lieferengpässe bei Chips entspannen sich', { supply: -1 }],
  ['Kein Ende der Lieferengpässe in Sicht', { supply: 1 }],
  ['Hafenstreik legt Containerverkehr lahm', { supply: 1 }],
  ['USA verschärfen Exportkontrollen für Halbleiter', { tariffs: 1 }, ['tech']],
  ['Exportverbot für Hochleistungschips nach China', { tariffs: 1 }, ['tech']],
  ['Waffenruhe in Osteuropa hält', { risk: -1 }],
  ['Waffenruhe gebrochen: Kämpfe flammen wieder auf', { risk: 1 }],
  ['Raketenangriffe auf Hafenstadt – Konflikt eskaliert', { risk: 1 }],
  ['Truppenaufmarsch an der Grenze schürt Kriegsangst', { risk: 1 }],
  ['Präsidentschaftswahl in den USA: Anleger nervös', { risk: 1 }],
  ['Regierungskrise in Paris: Koalition zerbricht', { risk: 1 }],
  ['US-Wirtschaft rutscht in die Rezession', { growth: -1 }],
  ['Chinas Exporte brechen ein', { growth: -1 }],
  ['Weltwirtschaft wächst stärker als erwartet', { growth: 1 }],
  ['US-Arbeitsmarkt legt kräftig zu', { labor: 1 }],
  ['Konjunkturpaket: Peking stützt die Wirtschaft mit Milliarden', { growth: 1 }],
  ['Kupferpreis klettert auf Rekordhoch', { inflation: 1 }],
  ['Dürre in Südamerika: Weizenpreise steigen', { inflation: 1 }],
  ['Missernte treibt die Lebensmittelpreise', { inflation: 1 }],
  ['Rekordernte drückt die Getreidepreise', { inflation: -1 }],
  ['Hurrikan verwüstet Küstenregion – Milliardenschäden', { growth: -1 }],
  ['Hochwasser legt Industrie im Süden lahm', { growth: -1 }],
  ['Cyberangriff legt Verwaltung und Häfen lahm', { risk: 1 }],
  ['Gesundheitsnotstand wegen neuer Virusvariante ausgerufen', { risk: 1 }],
  ['Pandemie: Neue Lockdowns in Asien', { risk: 1, growth: -1 }],
];

// [Schlagzeile, Themen, die NICHT (oder nicht in dieser Richtung) erkannt werden dürfen]
export const WORLD_MISSES = [
  ['Zollstock-Hersteller feiert Firmenjubiläum', { tariffs: 0 }],
  ['Kupferstich-Ausstellung im Stadtmuseum eröffnet', { inflation: 0 }],
  ['Weizenbier-Brauerei gewinnt Preis', { inflation: 0 }],
  ['Flutlicht fällt im Stadion aus', { growth: 0 }],
  ['Charmeoffensive des Bürgermeisters im Rathaus', { risk: 0 }],
  ['Keine Rezession in den USA erwartet', { growth: -1 }],
  ['Fed lässt Leitzins unverändert', { rates: 0 }],
  ['Opec tagt in Wien', { oil: 0 }],
  ['Federführend bei der Reform: Ministerium legt Entwurf vor', { rates: 0 }],
  ['Wahlkampf: Kandidaten diskutieren über Schulen', { risk: 0 }],
  ['Ernte im Weinberg beginnt', { inflation: 0 }],
  ['Dürrenmatt-Festspiele eröffnen die Saison', { inflation: 0 }],
  ['Keine Lieferengpässe mehr bei Halbleitern', { supply: 1 }],
  ['Hafenrundfahrt wird zum Publikumsmagneten', { supply: 0 }],
  ['Pandemie-Museum zeigt Masken aus drei Jahrhunderten', { growth: -1 }],
];

/** Erfüllt die Auswertung die Erwartung? (für Test und Trefferquote im Bericht) */
export function checkHit(title, want, sectors = []) {
  const a = analyze(title);
  for (const [k, sgn] of Object.entries(want)) if (Math.sign(a.topics[k] ?? 0) !== sgn) return { ok: false, a };
  for (const s of sectors) if (!a.sectors.includes(s)) return { ok: false, a };
  return { ok: true, a };
}
/** Nicht-Treffer: 0 = Thema darf gar nicht auftauchen, ±1 = Thema darf nicht in diese Richtung zeigen */
export function checkMiss(title, forbid) {
  const a = analyze(title);
  for (const [k, sgn] of Object.entries(forbid)) {
    const v = Math.sign(a.topics[k] ?? 0);
    if (sgn === 0 ? v !== 0 : v === sgn) return { ok: false, a };
  }
  return { ok: true, a };
}

test('Weltgeschehen: Treffer (Notenbanken, Zölle, Opec, Lieferketten, Kriege, Wahlen, Rohstoffe, Unwetter, Pandemie)', () => {
  const bad = [];
  for (const [t, want, sec] of WORLD_HITS) {
    const r = checkHit(t, want, sec);
    if (!r.ok) bad.push(`${t} → ${JSON.stringify(r.a.topics)} ${r.a.sectors.join(',')}`);
  }
  assert.deepEqual(bad, [], `nicht erkannt:\n${bad.join('\n')}`);
});

test('Weltgeschehen: falsche Freunde und Verneinungen', () => {
  const bad = [];
  for (const [t, forbid] of WORLD_MISSES) {
    const r = checkMiss(t, forbid);
    if (!r.ok) bad.push(`${t} → ${JSON.stringify(r.a.topics)}`);
  }
  assert.deepEqual(bad, [], `fälschlich erkannt:\n${bad.join('\n')}`);
});

test('Weltgeschehen: Routinemeldungen ohne Börsenbezug bleiben irrelevant', () => {
  for (const t of ['Kupferstich-Ausstellung im Stadtmuseum eröffnet', 'Weizenbier-Brauerei gewinnt Preis', 'Flutlicht fällt im Stadion aus', 'Hafenrundfahrt wird zum Publikumsmagneten']) {
    const a = analyze(t);
    assert.equal(a.relevant, false, `${t}: ${JSON.stringify(a)}`);
  }
});
