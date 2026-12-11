// Gemeinsame Bausteine aller Gebiete: Namen und Orte (namen.js), dazu Regeln, die überall passen.
// Regeln hier nur ergänzen, nie umbenennen (andere Gebiete verweisen darauf).
import { VORNAMEN_W, VORNAMEN_M, NACHNAMEN, STAEDTE, DOERFER, VIERTEL, ORTE } from './namen.js';
import { KONTEXT_REGELN } from './kontext-regeln.js';   // Kontext (kx): Einstiege, Serien, Rückbezüge, Figuren, Lokales, Persönliches

export { VORNAMEN_W, VORNAMEN_M, NACHNAMEN, STAEDTE, DOERFER, VIERTEL, ORTE };

/**
 * Fiktive Person für vars(): h ist die Hilfe aus offtext (h.pick mit Gedächtnis), key trennt die Auswahlstellen.
 * o: {weiblich: true|false|undefined (offen), orte: Liste}. Ergebnis {name, vorname, nachname, weiblich, ort}
 */
export function person(h, key = 'p', o = {}) {
  const w = o.weiblich ?? h.chance(0.5);
  const vorname = h.pick(w ? VORNAMEN_W : VORNAMEN_M, `${key}.v${w ? 'w' : 'm'}`);
  const nachname = h.pick(NACHNAMEN, `${key}.n`);
  const ort = h.pick(o.orte ?? STAEDTE, `${key}.o`);
  return { name: `${vorname} ${nachname}`, vorname, nachname, weiblich: w, ort };
}

export default {
  regeln: {
    ...KONTEXT_REGELN,
    /** Anschluss an den vorigen Satz */
    zudem: ['Zudem', 'Außerdem', 'Hinzu kommt:', 'Dazu kommt:', 'Daneben', 'Gleichzeitig', 'Zugleich', 'Überdies'],
    /** Gegensatz */
    dagegen: ['Dagegen', 'Ganz anders', 'Anders sieht es aus:', 'Umgekehrt', 'Auf der anderen Seite'],
    /** Tageszeit als Einstieg (offtext setzt tageszeit aus der Uhrzeit) */
    tageszeitwort: [
      { if: 'morgens', t: ['am Morgen', 'früh am Tag', 'am frühen Vormittag'] },
      { if: 'mittags', t: ['zur Mittagszeit', 'um die Mittagszeit', 'gegen Mittag'] },
      { if: 'nachmittags', t: ['am Nachmittag', 'am späten Nachmittag'] },
      { if: 'abends', t: ['am Abend', 'nach Feierabend', 'am frühen Abend'] },
      { if: 'nachts', t: ['spät in der Nacht', 'kurz vor Mitternacht'] },
      { if: '!tageszeit', t: ['an diesem Tag', 'in diesen Tagen'] },
    ],
  },
};
