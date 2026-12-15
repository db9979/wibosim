// Gebiet A – Beispieldaten für das Prüfwerkzeug (scripts/offtext-check.mjs) und die Tests: je Zweck eine Funktion
// beispiel(i) → Daten wie aus dem Spiel, deterministisch aus i. Firmen aus world.js (die Computerfirmen des Spiels),
// Analysehäuser und Vorstände erfunden.
import { rng, fnv } from '../../engine.js';
import { COMPANIES, SECTORS } from '../../../world.js';
import { VORNAMEN_W, VORNAMEN_M, NACHNAMEN } from '../gemeinsam/namen.js';

/** Würfel für Beispiel i: r() ∈ [0,1), int(a, b), one(liste), some(liste, n), num(a, b, d) */
export function wuerfel(i, salt = '') {
  const r = rng(fnv(`bspA|${salt}|${i}`));
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const one = (a) => a[Math.floor(r() * a.length)];
  const some = (a, n) => { const c = [...a]; const out = []; while (out.length < n && c.length) out.push(c.splice(Math.floor(r() * c.length), 1)[0]); return out; };
  const num = (a, b, d = 2) => Math.round((a + r() * (b - a)) * 10 ** d) / 10 ** d;
  return { r, int, one, some, num, chance: (p) => r() < p };
}

/** erfundene Analysehäuser (wie fundamentals.js; im Spiel kommt der Name aus den Daten) */
export const HAEUSER = ['Bergmann & Co.', 'Nordbank Research', 'Gipfelkapital', 'Hanse Securities', 'Talgrund Equity', 'Kesselstein Invest', 'Moorland Analytics', 'Uferstedt Capital'];
/** erfundene Leerverkäufer-Häuser (wie npcshort.js) */
export const SHORT_HAEUSER = ['Nebelkamm Research', 'Klippenblick Analytics', 'Schattenmoor Research', 'Sturmvogel Kapitalanalyse', 'Eisgang Research'];
export const STILE = ['sanierer', 'visionaer', 'stratege', 'finanzer', 'patriarch', 'macher'];
export const PRODUKTE = ['Nordlicht', 'Wellenbrecher', 'Kompass', 'Falke', 'Leuchtturm', 'Polarstern', 'Taktgeber', 'Feldlerche', 'Uferweg', 'Brückenschlag', 'Silberfaden', 'Morgenrot'];

/** Firma für Beispiel i: {name, symbol, sector, branche} */
export function firmaBsp(d) {
  const c = d.one(COMPANIES);
  return { name: c.name, symbol: c.symbol, sector: c.sector, branche: SECTORS[c.sector]?.name ?? c.sector, hq: c.hq, founded: c.founded, employees: c.employees };
}
/** Vorstand: {name, weiblich, stil} */
export function vorstandBsp(d) {
  const w = d.chance(0.5);
  return { name: `${d.one(w ? VORNAMEN_W : VORNAMEN_M)} ${d.one(NACHNAMEN)}`, weiblich: w, stil: d.one(STILE) };
}
