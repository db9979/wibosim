// Offline-Texte, Gebiet B – Politik & Volk (Vorbild für die übrigen Gebiete).
//   figuren.js   Gruppen, Verbände, Berufe, Szenen, Forderungen, Sprechweisen (Regeln für alle Zwecke des Gebiets)
//   volk.js      Stimmungsbericht, Reportage, Bürgerstimmen, Proteste, Umfrage-Kommentar, Frag das Volk, Gesetzesreaktionen
//   politik.js   Ausschussbericht, Wahlprogramme, TV-Duell und Wahlkampf, Koalition, Bürgerfragen, Briefing, Enthüllungen
//   buehne.js    Debattenreden, Regierungserklärung, Wahlkampfaussagen, Misstrauensvotum (stage.js / stagepolitics.js)
//   parteien.js  Artikel der Parteinamen, Rhetorik je Ausrichtung (wert_/wir_/hieb_/schlusswort_<stil>)
//   briefe.js    Leserbriefe: Begründung der Vorauswahl (letters.js)
//   beispiele.js Beispieldaten je Zweck (Prüfwerkzeug und Tests)
import { REGELN } from './figuren.js';
import { PARTEI_REGELN } from './parteien.js';
import { VOLK } from './volk.js';
import { POLITIK } from './politik.js';
import { BUEHNE } from './buehne.js';
import { BRIEFE } from './briefe.js';

export default {
  gebiet: 'B',
  name: 'Politik & Volk',
  zwecke: { ...VOLK, ...POLITIK, ...BUEHNE, ...BRIEFE },
  regeln: { ...REGELN, ...PARTEI_REGELN },
};
