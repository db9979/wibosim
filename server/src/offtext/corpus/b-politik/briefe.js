// Gebiet B – Leserbriefe: kurze Begründung, warum ein Brief für die Ausgabe vorgeschlagen wird (Admin-Ansicht).
import { dice } from './beispiele.js';

export const BRIEFE = {
  /** Daten: {stark: bool (klarer Bezug zum Spielgeschehen), lang: bool, themen: Anzahl erkannter Themen} */
  'expLetters.grund': {
    llm: 'expLetters', label: 'Leserbrief: Begründung der Vorauswahl', len: [12, 120],
    rules: {
      text: [
        { if: 'stark', t: ['[Klarer|Deutlicher|Direkter] Bezug zum Spielgeschehen[?lang:, gut ausgeführt|, knapp und treffend|]', '[Greift|Behandelt|Trifft] [mehrere aktuelle Themen|das Geschehen der Woche|aktuelle Themen aus dem Spiel][?lang: ausführlich|]', 'Nah am Spielgeschehen[?lang: und ausführlich begründet|, mit klarer Meinung|]'] },
        { if: '!stark', t: ['Passt zur Ausgabe', '[Ordentlich geschrieben|Sachlicher Ton|Gut lesbar][, passt zur Ausgabe|, als Ergänzung geeignet|]', '[Als Stimme aus dem Publikum|Als Ergänzung|Für die Leserbriefseite] geeignet'] },
      ],
    },
    beispiel: (i) => { const d = dice(i, 'lb'); return { stark: d.r() < 0.5, lang: d.r() < 0.5, themen: d.int(0, 3) }; },
  },
};
