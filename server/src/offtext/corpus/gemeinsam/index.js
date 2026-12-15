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

const W_SET = new Set(VORNAMEN_W), M_SET = new Set(VORNAMEN_M);
/** Geschlecht einer Figur aus dem Vornamen (Namenslisten oben): true weiblich, false männlich, null unbekannt (Spielernamen) */
export function weiblichVon(name) {
  const v = String(name ?? '').trim().split(/\s+/)[0];
  return W_SET.has(v) ? true : M_SET.has(v) ? false : null;
}

/**
 * Beispiel-Zeitreihe für beispiel(i): n Werte, älteste zuerst, endet bei wert; der vorletzte Wert ergibt die Veränderung
 * aenderung (in %). r: Zufallsfunktion des Beispiels (0…1). Mal Trend, mal Seitwärts – damit Rekorde, Serien und Tiefs vorkommen.
 */
export function reiheBeispiel(r, wert, aenderung = 0, n = 30, vol = 1.2) {
  const out = [Number(wert)];
  let v = Number(wert) / (1 + (Number(aenderung) || 0) / 100);
  out.push(v);
  const trend = (r() - 0.5) * vol;
  for (let i = 2; i < n; i++) { v = v / (1 + (trend + (r() - 0.5) * 2 * vol) / 100); out.push(Math.round(v * 100) / 100); }
  return out.reverse();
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
