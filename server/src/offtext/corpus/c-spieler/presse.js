// Gebiet C – Formulierungshilfe für Pressemitteilungen der Spielerfirmen (firminfo.js: pressDraft) ohne Sprachmodell.
// Entwurf aus Bausteinen passend zum Anlass (aus den Stichworten erkannt) und zu den Firmendaten (Name, Branche, Sitz).
// Ausgabe: erste Zeile Titel (5–80 Zeichen), nach einer Leerzeile der Text (20–280 Zeichen). Ohne Kennzahlen, ohne
// Prognosen und Empfehlungen (die Regeln für Pressemitteilungen prüft firminfo.js danach noch einmal).
import { dice, FIRMEN, orte } from './beispiele.js';

/** Anlass aus den Stichworten (erster Treffer zählt) */
export const ANLASS = [
  ['produkt', /produkt|neuheit|modell|version|marke|sortiment|launch|start|einf[uü]hr|vorgestellt|vorstell|serie|app\b|dienst/i],
  ['team', /team|mitarbeit|einstell|personal|kolleg|ausbild|azubi|nachwuchs|w[aä]chst|verst[aä]rk|neue[rn]? (chef|leiter|vorstand)/i],
  ['standort', /standort|labor|werk|halle|b[uü]ro|filiale|er[oö]ffn|neubau|umzug|zentrale|lager/i],
  ['partner', /partner|kooperation|zusammenarbeit|vertrag|auftrag|kunde|liefer|allianz/i],
  ['auszeichnung', /preis|auszeichnung|award|gewonnen|ehrung|zertifi|siegel|pr[aä]miert/i],
  ['veranstaltung', /tag der offenen|messe|veranstalt|fest|feier|jubil[aä]um|besuch|vortrag|konferenz|einladung/i],
  ['nachhaltig', /nachhaltig|klima|umwelt|gr[uü]n|solar|energie spar|recycl|co2|emission/i],
  ['forschung', /forsch|entwickl|patent|studie|prototyp|test|innovation/i],
];
export const anlassVon = (notes) => ANLASS.find(([, re]) => re.test(String(notes ?? '')))?.[0] ?? 'allgemein';

const A = (k, t) => ({ if: `a_${k}`, t });

export const PRESSE = {
  /**
   * Entwurf einer Pressemitteilung. Daten: {firma, branche, ort|null, anlass, stichworte (Text, gekürzt),
   * modus: stichworte|umformulieren, eigen: eigener Text (nur umformulieren), eigenTitel}
   */
  'firmpresseentwurf.bausteine': {
    label: 'Pressemitteilung: Entwurf aus Bausteinen', llm: 'firmpresseentwurf', len: [30, 380],
    check: { facts: (d) => JSON.stringify(d), forbid: [/ad[\s-]?hoc|gewinnwarnung|prognose|kursziel|kaufempfehlung|kaufen sie|jetzt kaufen/i] },
    vars: (d) => ({ [`a_${d.anlass}`]: true, um: d.modus === 'umformulieren', st: d.modus !== 'umformulieren', hatOrt: !!d.ort, hatTitel: !!d.eigenTitel }),
    rules: {
      text: [{ if: 'st', t: '<einstieg> <kern> <schluss>' }, { if: 'um', t: '<rahmen> {eigen}' }],
      neu: ['Neu', 'Aktuell', 'Neuigkeit', 'Meldung'],
      titel: [{ if: 'um', t: '<titelU>' }, { if: 'st', t: '<titelS>' }],
      titelS: [
        A('produkt', ['{firma} stellt Neues vor', '<neu> bei {firma}: [Produktstart|eine Neuheit|frische Ideen]', '{firma} [erweitert sein Angebot|bringt Neues auf den Markt]']),
        A('team', ['{firma} [wächst|verstärkt sein Team|baut das Team aus]', '<neu> bei {firma}: [Verstärkung im Team|neue Köpfe|das Team wächst]']),
        A('standort', ['{firma} [eröffnet neuen Standort|baut aus|zieht um]', '<neu> bei {firma}: [mehr Platz|ein neuer Standort|Ausbau vor Ort]']),
        A('partner', ['{firma} [gewinnt Partner|schließt Partnerschaft|kooperiert]', '<neu> bei {firma}: [eine Partnerschaft|Zusammenarbeit vereinbart|ein neuer Partner]']),
        A('auszeichnung', ['{firma} [ausgezeichnet|erhält Auszeichnung|freut sich über Preis]', '<neu> bei {firma}: [eine Auszeichnung|Anerkennung für das Team]']),
        A('veranstaltung', ['{firma} [lädt ein|öffnet die Türen|bittet zum Besuch]', '<neu> bei {firma}: [eine Einladung|Termin zum Vormerken]']),
        A('nachhaltig', ['{firma} [setzt auf Nachhaltigkeit|wird grüner|spart Ressourcen]', '<neu> bei {firma}: [ein Schritt für die Umwelt|nachhaltiger arbeiten]']),
        A('forschung', ['{firma} [meldet Fortschritt in der Entwicklung|forscht weiter|treibt Entwicklung voran]', '<neu> bei {firma}: [Fortschritt im Labor|ein Entwicklungsschritt]']),
        A('allgemein', ['{firma} [informiert|meldet sich zu Wort|berichtet]', '<neu> bei {firma}', 'Mitteilung von {firma}']),
      ],
      einstieg: [
        '[?hatOrt:{firma} aus {ort}][?!hatOrt:{firma}] [teilt mit|gibt bekannt|informiert]:', '[Heute|Diese Woche|Ab sofort] [gibt es Neuigkeiten von|meldet sich] {firma}[?hatOrt: aus {ort}]:',
        '{firma}[, ein Unternehmen der Branche {branche},|] [teilt mit|gibt bekannt]:',
      ],
      kern: [
        A('produkt', ['[Wir stellen|Das Unternehmen stellt] [etwas Neues|eine Neuheit] vor – {stichworte}.', '[Kurz gesagt|In Stichworten|Konkret|Der Anlass in Kürze] – {stichworte}.']),
        A('team', ['[Das Team wächst|Wir verstärken unser Team|Neue Kolleginnen und Kollegen kommen dazu] – {stichworte}.', '[Es geht um unser Team|Im Mittelpunkt stehen die Menschen] – {stichworte}.']),
        A('standort', ['[Wir bauen aus|Es gibt mehr Platz|Ein neuer Ort für unsere Arbeit] – {stichworte}.', '[Kurz gesagt|In Stichworten|Konkret|Der Anlass in Kürze] – {stichworte}.']),
        A('partner', ['[Gemeinsam geht mehr|Wir arbeiten künftig zusammen|Eine neue Partnerschaft beginnt] – {stichworte}.', '[Kurz gesagt|In Stichworten|Konkret|Der Anlass in Kürze] – {stichworte}.']),
        A('auszeichnung', ['[Wir freuen uns|Das Team freut sich] über [eine Anerkennung|eine Auszeichnung] – {stichworte}.', '[Kurz gesagt|In Stichworten|Konkret|Der Anlass in Kürze] – {stichworte}.']),
        A('veranstaltung', ['[Wir laden ein|Alle Interessierten sind willkommen|Die Türen stehen offen] – {stichworte}.', '[Kurz gesagt|In Stichworten|Konkret|Der Anlass in Kürze] – {stichworte}.']),
        A('nachhaltig', ['[Wir gehen einen Schritt für die Umwelt|Nachhaltigkeit ist uns wichtig|Wir arbeiten ressourcenschonender] – {stichworte}.', '[Kurz gesagt|In Stichworten|Konkret|Der Anlass in Kürze] – {stichworte}.']),
        A('forschung', ['[Unsere Entwicklung kommt voran|Im Labor geht es weiter|Wir forschen weiter] – {stichworte}.', '[Kurz gesagt|In Stichworten|Konkret|Der Anlass in Kürze] – {stichworte}.']),
        A('allgemein', ['[Es geht um Folgendes|Im Mittelpunkt steht ein Anliegen|Unser Thema heute] – {stichworte}.', '{stichworte|cap}.']),
      ],
      schluss: ['[Das Team von {firma}|{firma}|Die Belegschaft von {firma}] [freut sich auf|ist gespannt auf|bedankt sich für] [die nächsten Schritte|Ihre Rückmeldungen|das Echo|Ihr Interesse].', 'Mehr dazu [bald|in Kürze|demnächst] [hier|im Ticker|in der nächsten Mitteilung][ von {firma}|].', '[Danke an alle, die mitgemacht haben|Danke an unser Team|Danke für Ihr Interesse][ – Ihr {firma}|, sagt {firma}|].', '[So geht es weiter|Wir bleiben dran|Fortsetzung folgt][ bei {firma}|, verspricht {firma}|].'],
      titelU: [{ if: 'hatTitel', t: '{eigenTitel}' }, { if: '!hatTitel', t: ['{firma} [informiert|teilt mit|berichtet]', 'Mitteilung von {firma}', '<neu> bei {firma}'] }],
      rahmen: ['[?hatOrt:{firma} aus {ort}][?!hatOrt:{firma}] [teilt mit|gibt bekannt]:', '[Mitteilung von|Neues von] {firma}:', '{firma}[, Branche {branche},|] [informiert|meldet]:'],
    },
    beispiel(i) {
      const d = dice(i, 'presse'); const f = d.one(FIRMEN);
      const notes = d.one(['neues Labor eröffnet, Team wächst, Tag der offenen Tür', 'neue App für Kunden vorgestellt', 'Partnerschaft mit der Werft Nordhafen', 'Preis für gute Ausbildung gewonnen', 'Solaranlage auf dem Dach in Betrieb', 'Prototyp erfolgreich getestet', 'Sommerfest für die Nachbarschaft', 'wir sind umgezogen']);
      const um = d.r() < 0.3;
      return { firma: f.name, branche: f.branche, ort: d.r() < 0.6 ? d.one(orte) : null, anlass: anlassVon(notes), stichworte: notes, modus: um ? 'umformulieren' : 'stichworte',
        eigen: um ? 'Wir haben unser neues Lager eröffnet und freuen uns auf die Arbeit dort.' : '', eigenTitel: um && d.r() < 0.5 ? 'Neues Lager eröffnet' : '' };
    },
  },
};
