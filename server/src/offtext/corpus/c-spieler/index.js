// Offline-Texte, Gebiet C – Spieler, Coach, Erlebnis, Märkte, Rivalen.
//   figuren.js    gemeinsame Bausteine (Firmen mit Fall, Richtungen, kleine Wortfelder)
//   maerkte.js    Marktbericht je Börsenphase (Eröffnung, Mittag, Schluss, Abendhandel, Wochenende)
//   dokumente.js  Dokumente der Märkte: Zentralbank, Protokoll, Telefonkonferenz, Analysten, Hauptversammlung,
//                 Konzernereignis, Rohstoffe, Börsenaufsicht
//   coach.js      Börsencoach (Tagesnotiz in Tonlagen), Hilfe-Chat (Antwort aus der Hilfe, ehrliche Absage)
//   hilfe.js      Suche im Handbuch/Glossar/Hilfe (BM25, deutsche Normalisierung, Synonyme), Auszug, Spielstand
//   tagebuch.js   Handelstagebuch: Erklärung der Trade-Auswertung
//   presse.js     Entwurf einer Pressemitteilung der Spielerfirma (ohne Modell oder als dessen Rückfall)
//   forbid.js     Muster gegen Empfehlungen, Kursziele, Prognosen
//   beispiele.js  Beispieldaten je Zweck (Prüfwerkzeug und Tests)
//   erlebnis.js, wettkampf.js, rivalen.js: noch leer (Rückkehr, Spielertexte, Bühne, Rivalen – Stand in der Doku)
// Aufbau, Regel-Syntax, Tests und Zielwerte: docs/OFFLINE-TEXTE.md (Vorbild: ../b-politik/).
import { REGELN } from './figuren.js';
import { MAERKTE } from './maerkte.js';
import { COACH } from './coach.js';
import { ERLEBNIS } from './erlebnis.js';
import { WETTKAMPF } from './wettkampf.js';
import { RIVALEN_ZWECKE } from './rivalen.js';
import { TAGEBUCH } from './tagebuch.js';
import { PRESSE } from './presse.js';

export default {
  gebiet: 'C',
  name: 'Spieler, Coach, Erlebnis, Märkte, Rivalen',
  /** Zweck-Id → Definition {label, llm?, len, vars, rules, felder?, check?, beispiel} */
  zwecke: { ...MAERKTE, ...COACH, ...ERLEBNIS, ...WETTKAMPF, ...RIVALEN_ZWECKE, ...TAGEBUCH, ...PRESSE },
  /** Regeln, die alle Zwecke dieses Gebiets nutzen dürfen */
  regeln: REGELN,
};
