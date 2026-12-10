// Gebiet C – gemeinsame Bausteine: Firmennamen mit Fall, Richtungswörter, kleine Wortfelder (Regeln für alle Zwecke des
// Gebiets). Reine Daten und Regeln; die Zwecke stehen in maerkte.js, coach.js, erlebnis.js, wettkampf.js, rivalen.js,
// tagebuch.js und presse.js.
//
// Abwechslung entsteht vor allem durch viele kleine Auswahlstellen je Satz: Jede Regel unten ist eine eigene Stelle mit
// Gedächtnis, ein Satz aus fünf solchen Stellen hat schnell einige tausend Fassungen (Prüfwerkzeug: Satzvielfalt).
//
// Tonlagen des Coaches (coach.js):
//   aufmunternd  nach Verlusten oder für Einsteiger: ermutigen, kleine nächste Schritte, nie beschönigen
//   nuechtern    Normalfall: Zahlen, Einordnung, ein Punkt zum Beobachten
//   warnend      Klumpen, Hebel, Margin, Knock-out: deutlich, konkret, ohne Panik
//   lobend       gute Bilanz: anerkennen, auf Risiken achten
import { firma as firmaNomen } from '../../de.js';

/** Firma als Nomen mit Fall (Rechtsform → Artikel, sonst „das Unternehmen …“) */
export const firma = (name) => firmaNomen(name);

/** Richtung einer Veränderung in Prozent: auf / ab / seitwärts, mit Stärke */
export function richtung(x, flat = 0.15, strong = 1.5) {
  const v = Number(x) || 0;
  return { up: v > flat, down: v < -flat, flat: Math.abs(v) <= flat, stark: Math.abs(v) >= strong, chg: v };
}

/** Rivalen: Charakter-Schlüssel (rivals.js CHARACTERS) */
export const RIVALEN = ['max', 'doris', 'nina', 'kurt', 'rita', 'stefan', 'viktor', 'ingrid'];

export const REGELN = {
  // ---- Zeit
  gestern: ['am Vortag', 'zum Vortagesschluss', 'im Vergleich zum Vortag', 'gegenüber dem Vorabend', 'gegenüber dem letzten Schlusskurs'],
  derzeit: ['derzeit', 'aktuell', 'im Moment', 'zurzeit', 'gerade', 'momentan'],
  heute: ['heute', 'an diesem Tag', 'an diesem Handelstag', 'im heutigen Handel'],
  // ---- Grad
  deutlich: ['deutlich', 'klar', 'spürbar', 'merklich', 'kräftig'],
  leicht: ['leicht', 'etwas', 'ein wenig', 'geringfügig', 'moderat'],
  etwa: ['etwa', 'rund', 'ungefähr', 'gut', 'knapp'],
  vorallem: ['vor allem', 'besonders', 'in erster Linie', 'allen voran', 'vor allen Dingen'],
  auch: ['auch', 'ebenfalls', 'zudem', 'außerdem'],
  // ---- Satzanschlüsse
  dazu: ['Dazu', 'Zudem', 'Außerdem', 'Daneben', 'Hinzu kommt:', 'Überdies'],
  aber: ['Allerdings', 'Doch', 'Aber', 'Gleichwohl', 'Trotzdem'],
  kurz: ['Kurz gesagt:', 'Unterm Strich:', 'Zusammengefasst:', 'Auf den Punkt gebracht:', 'Knapp formuliert:'],
  wichtig: ['wichtig', 'entscheidend', 'maßgeblich', 'ausschlaggebend'],
  // ---- Markt
  steigt: ['steigt', 'legt zu', 'zieht an', 'gewinnt', 'klettert'],
  faellt: ['fällt', 'gibt nach', 'verliert', 'rutscht ab', 'sinkt'],
  anleger: ['Anleger', 'Marktteilnehmer', 'Händler', 'Investoren', 'Börsianer'],
  // ---- nur Spiel
  nurspiel: ['Das gilt nur für das Spiel', 'Alles bezieht sich nur auf das Spiel', 'Gemeint ist nur das Spiel', 'Das ist eine Einordnung im Spiel, keine Anlageberatung', 'Alles hier gilt nur im Spiel'],
};
