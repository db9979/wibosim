// Offline-Texte, Gebiet A – Presse & Firmen-Nachrichten.
//   bausteine.js  Firmennamen, Zahlenformate, Branchen-Eigenheiten, Sprechweisen der Vorstände (Regeln des Gebiets)
//   zeitung.js    Meldungstexte (press.js onNews) und die Teile der Börsenzeitung „Die Schlussglocke“
//   firmen.js     Pressemitteilungen (firmpress.js), Analystenreaktionen (analystreact.js), Leerverkäufer-Studien (npcshort.js),
//                 Meldungen aus echten Nachrichten (npcrss.js)
//   konferenz.js  Telefonkonferenz (npccall.js) und Vorstandszeugnis (npcreview.js)
//   woche.js      Wochenzeitung „Firmen der Woche“ (firmweek.js)
//   geschichte.js Gründungsgeschichte der Firmen (story.js)
//   analyse.js    Einordnung einer Meldung ohne Sprachmodell (newsanalysis.js)
//   schlagzeilen.js Prüfsatz für die Nachrichtenbewertung (nur Tests, nicht geladen)
//   beispiele.js  Beispieldaten je Zweck (Prüfwerkzeug und Tests)
// Aufbau, Regel-Syntax, Tests und Zielwerte: docs/OFFLINE-TEXTE.md (Abschnitt Gebiet A).
import { REGELN } from './bausteine.js';
import { ZEITUNG } from './zeitung.js';
import { FIRMEN } from './firmen.js';
import { KONFERENZ } from './konferenz.js';
import { WOCHE } from './woche.js';
import { GESCHICHTE } from './geschichte.js';
import { ANALYSE } from './analyse.js';

export default {
  gebiet: 'A',
  name: 'Presse & Firmen-Nachrichten',
  zwecke: { ...ZEITUNG, ...FIRMEN, ...KONFERENZ, ...WOCHE, ...GESCHICHTE, ...ANALYSE },
  regeln: REGELN,
};
