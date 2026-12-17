// Foto passend zur Meldung (imageprompt.js fotoMotif/fitPlan): Das Motiv folgt dem Thema der Spielmeldung (Schlagzeile, dann
// Meldungstext), nicht dem Zufall der gezeichneten Szene. Fälle aus dem Live-Betrieb, bei denen das Foto nicht passte.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fotoMotif, fitPlan, newsPlanFor, promptFor, MOTIF_EN, FOTO_RULES, realHit } from './imageprompt.js';

const CASES = [
  ['Erneut gute Nachrichten: Solaranlagen in den Nachbarländern so gefragt wie nie', 'energie:solar'],
  ['Neue Sorgen: Kakao und Kaffee in Wiborien immer teurer', 'foto:kaffee'],
  ['Halbleiterabsatz in Fernost bricht ein und belastet Wiborien', 'technik:chip'],
  ['Bahnlogistik in Wiborien profitiert von neuen Impulsen', 'foto:bahn'],
  ['Telekombranche in Wiborien meldet starke Zahlen', 'foto:telekom'],
  ['Weiter Grund zur Zuversicht: Rückenwind für Elektroautos in Wiborien', 'foto:ekauto'],
  ['Softwarekonzerne in den Nachbarländern bauen Stellen ab', 'foto:stellenabbau'],
  ['Keine Entwarnung: Hacker legen Systeme bei einer großen Fluggesellschaft lahm', 'foto:cyber'],
  ['Konflikt im Ausland: Rüstungswerte gefragt', 'foto:ruestung'],
  ['Konflikt im Ausland: Anleger in Wiborien suchen sichere Häfen', 'foto:gold'],
  ['Erneut schlechte Nachrichten: In Wiborien kaufen die Kunden weniger Autos', 'foto:autohaus'],
  ['Erneut schlechte Nachrichten: Hauspreise in Wiborien fallen weiter', 'foto:immobilien'],
  ['Steigende Inflation in den Nachbarländern belastet Wiborier Haushalte', 'foto:supermarkt'],
  ['Arbeitsmarkt in Wiborien schwächelt – Jobmotor stottert', 'politik:jobboerse'],
  ['Zinssenkung im Währungsraum stützt die Kurse an der Börse Wiborien', 'boerse:zinsentscheid'],
  ['Abermals Gegenwind: Anleger im Währungsraum verlangen mehr Zinsen', 'firmen:bankturm'],
  ['Konflikt im Ausland treibt den Ölpreis', 'energie:oelpumpe'],
  ['Insolvenzwelle in den Nachbarländern erfasst die Unternehmen', 'firmen:insolvenz'],
];

test('Thema der Meldung bestimmt das Motiv des Fotos', () => {
  for (const [t, m] of CASES) assert.equal(fotoMotif(t), m, t);
  // ohne erkennbares Thema: Motiv der Szene bleibt
  assert.equal(fotoMotif('Stimmung in Wiborien hellt sich auf'), null);
  // Schlagzeile vor Text: der Text darf ein Thema nur liefern, wenn die Schlagzeile keins hat
  assert.equal(fotoMotif('Telekombranche meldet starke Zahlen', 'Auch die Autobauer profitieren.'), 'foto:telekom');
  assert.equal(fotoMotif('Betriebe in Kesselbach blicken nach vorn', 'Die Solarbranche erwartet volle Auftragsbücher.'), 'foto:fabrik');
});

test('Regeln zeigen nur auf vorhandene Motive mit fester Beschreibung ohne Schrift und echte Namen', () => {
  for (const [, m] of FOTO_RULES) assert.ok(MOTIF_EN[m], m);
  for (const [k, v] of Object.entries(MOTIF_EN)) {
    assert.equal(realHit(v), null, k);
    if (k.startsWith('foto:')) assert.doesNotMatch(v, /\b(text|logo|lettering(?! )|letters|brand)\b/i, k);
  }
});

test('Plan der Meldung: Motiv vom Thema, Umgebung passt zum Motiv, kein Spielertext in der Beschreibung', () => {
  const n = { id: 'rw-x1', title: 'Bahnlogistik in Wiborien profitiert von neuen Impulsen', real: true, sentiment: 0.2, sectors: ['logistics'], press: { text: 'Die Güterbahnen fahren voll.' } };
  const plan = newsPlanFor(n);
  assert.equal(`${plan.cat}:${plan.motif}`, 'foto:bahn');
  const p = promptFor(plan).prompt;
  assert.match(p, /freight train/);
  assert.doesNotMatch(p, /coastline|Wiborien|Bahnlogistik|Güterbahnen/);
  // fitPlan lässt Umgebung, Tageszeit und Stimmung stehen
  const base = { cat: 'boerse', motif: 'kerzen', bg: 'felder', tod: 'dusk', mood: 0.3 };
  assert.deepEqual(fitPlan(base, 'Solaranlagen gefragt'), { ...base, cat: 'energie', motif: 'solar' });
  assert.equal(fitPlan(base, 'Stimmung hellt sich auf'), base);
});
