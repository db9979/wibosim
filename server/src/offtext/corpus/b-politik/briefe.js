// Gebiet B – Leserbriefe: kurze Begründung, warum ein Brief für die Ausgabe vorgeschlagen wird (Admin-Ansicht).
// Die Begründung nennt die Art der Zuschrift (letters.js erkennt sie grob am Text), das Urteil und die erkannten Themen.
import { liste } from '../../de.js';
import { dice } from './beispiele.js';

/** Art der Zuschrift, wie letters.js sie erkennt */
export const BRIEF_TYPEN = ['frage', 'empoert', 'zahlen', 'persoenlich', 'lob', 'sachlich'];
/** Themen-Stichworte (ohne Artikel, für „Themen: …“), wie letters.js sie aus dem Brief liest */
export const BRIEF_THEMEN = ['Börse', 'Aktien', 'Leitindex', 'Depot', 'Dividenden', 'Zinsen', 'Parlament', 'Gesetze', 'Regierung', 'Ministerien', 'Steuern',
  'Zeitung', 'Schlussglocke', 'Firmen', 'Branchen', 'Saison', 'Rivalen', 'Clans', 'Turnier', 'Wiborien'];

export const BRIEFE = {
  /**
   * Daten: {stark: bool (klarer Bezug zum Spielgeschehen), lang: bool, themen?: [Stichwort] (siehe BRIEF_THEMEN),
   * typ?: frage|empoert|zahlen|persoenlich|lob|sachlich}
   */
  'expLetters.grund': {
    llm: 'expLetters', label: 'Leserbrief: Begründung der Vorauswahl', len: [12, 120],
    vars(d) {
      const th = Array.isArray(d.themen) ? d.themen.filter((x) => typeof x === 'string' && x).slice(0, 2) : [];
      return { typ: BRIEF_TYPEN.includes(d.typ) ? d.typ : 'sachlich', th: th.length ? liste(th) : null };
    },
    rules: {
      text: [
        '<kopf_{typ}> – <urteil>, <laenge>[?th:; Themen: {th}]',
        '[?th:{th}: ]<kopf_{typ}>, <laenge> – <urteil>',
        '<urteil>, <laenge>[?th: – Themen: {th}]',
      ],
      kopf_frage: ['Leserfrage', 'Fragender Brief', 'Brief mit konkreten Fragen', 'Neugierige Zuschrift', 'Nachfragender Brief', 'Zuschrift mit offenen Fragen'],
      kopf_empoert: ['Zorniger Brief', 'Empörte Zuschrift', 'Deutlicher Protest', 'Wütende Stimme aus dem Publikum', 'Brief mit spitzer Feder', 'Geharnischte Zuschrift'],
      kopf_zahlen: ['Brief mit eigenen Zahlen', 'Nachgerechnete Zuschrift', 'Zahlenfester Brief', 'Brief mit Rechenbeispiel', 'Zuschrift mit eigener Rechnung'],
      kopf_persoenlich: ['Persönlicher Erfahrungsbericht', 'Brief aus eigener Erfahrung', 'Zuschrift mit eigener Geschichte', 'Erlebnisbericht', 'Brief aus dem eigenen Alltag'],
      kopf_lob: ['Lobender Brief', 'Zustimmende Zuschrift', 'Brief mit Lob', 'Freundliche Rückmeldung', 'Wohlwollende Zuschrift'],
      kopf_sachlich: ['Sachlicher Brief', 'Nüchterne Zuschrift', 'Ruhig argumentierter Brief', 'Abgewogene Stimme', 'Besonnene Zuschrift'],
      urteil: [
        { if: 'stark', t: ['[klarer|deutlicher|direkter] Bezug zum Spielgeschehen', 'nah am Geschehen der Woche', 'trifft aktuelle Themen aus dem Spiel', 'passt genau zur Lage im Spiel', 'greift auf, was alle bewegt'] },
        { if: '!stark', t: ['passt zur Ausgabe', 'gut als Ergänzung', 'eine Stimme aus dem Publikum', 'lockert die Seite auf', 'ordentlich geschrieben', 'für die Leserbriefseite geeignet'] },
      ],
      laenge: [
        { if: 'lang', t: ['ausführlich begründet', 'gut ausgeführt', 'mit Argumenten', 'gründlich durchdacht', 'mit langem Atem'] },
        { if: '!lang', t: ['knapp und treffend', 'kurz und klar', 'auf den Punkt', 'in wenigen Zeilen', 'angenehm kurz'] },
      ],
    },
    beispiel: (i) => {
      const d = dice(i, 'lb');
      const themen = d.some(BRIEF_THEMEN, d.int(0, 3));
      return { stark: themen.length >= 2 || d.r() < 0.3, lang: d.r() < 0.5, themen, typ: d.one(BRIEF_TYPEN) };
    },
  },
};
