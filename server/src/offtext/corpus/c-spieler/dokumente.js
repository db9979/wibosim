// Gebiet C – Dokumente der Märkte (mktai.js): Pressekonferenz der Zentralbank, Protokoll der Zinssitzung, Telefonkonferenz,
// Analystenkommentar, Hauptversammlung, Konzernereignis, Rohstoffbericht, Bescheid der Börsenaufsicht.
// Daten: die Fakten der Vorlage (fertig formatierte Zahlen wie „2,50 %“, damit die Zahlenprüfung greift) plus wenige
// Merkmale ohne Zahl (Richtung, Lage). Ausgabe: ein Absatz („\n\n“) je offenem Abschnitt der Vorlage, gleiche Reihenfolge.
import { person, reiheBeispiel } from '../gemeinsam/index.js';
import { reihenFakten } from '../../de.js';

/** Zahl aus einem formatierten Wert („3,2 %“, „1.234,50 €“) */
const wert = (x) => Number(String(x ?? '').replace(/[^\d,−-]/g, '').replace('−', '-').replace(',', '.'));
import { dice, FIRMEN, BRANCHEN, HAEUSER } from './beispiele.js';
import { FORBID } from './forbid.js';
import { mitKontext } from '../../kontext.js';   // Kontext kx: Notenbank-Beobachter, Rohstoffreporter, Rückbezüge

const J = (x) => JSON.stringify(x);
const pct = (x, d = 1) => `${Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
const sgn = (x, d = 1) => `${x > 0 ? '+' : x < 0 ? '−' : '±'}${pct(Math.abs(x), d)}`;
const eu = (x) => `${Number(x).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const MEDIEN = ['Börsenzeitung', 'Wirtschaftsfunk Wiborien', 'Rundschau am Abend', 'Wiborger Tagblatt', 'Hafenkurier', 'Nordwiborische Nachrichten', 'Finanzwoche', 'Kanal Drei Wirtschaft', 'Talheimer Anzeiger'];
const lage = (x, ref, tol = 0.3) => (x > ref + tol ? 'ueber' : x < ref - tol ? 'unter' : 'nahe');

/** gemeinsame Bausteine der Dokumente (viele kleine Auswahlstellen je Satz) */
const DOKREGELN = {
  presse: ['Frau Präsidentin', 'Frau Präsidentin, eine Frage', 'Guten Tag, Frau Präsidentin', 'Danke, Frau Präsidentin', 'Frau Präsidentin, kurz nachgefragt', 'Präsidentin'],
  wir: ['Wir', 'Der Rat', 'Der Zentralbankrat', 'Das Gremium', 'Die Zentralbank'],
  daten: ['anhand der Daten', 'streng nach Datenlage', 'nach den neuesten Zahlen', 'auf Grundlage der veröffentlichten Daten', 'je nach Datenlage', 'mit Blick auf die jeweils neuesten Daten'],
  festlegen: ['auf künftige Schritte legen wir uns heute nicht fest', 'eine Vorfestlegung für die nächste Sitzung gibt es nicht', 'wie es weitergeht, entscheiden wir in der nächsten Sitzung', 'Versprechen für die Zukunft geben wir heute nicht ab', 'einen festen Pfad gibt es nicht', 'über weitere Schritte reden wir, wenn neue Daten vorliegen', 'was als Nächstes kommt, lassen wir bewusst offen'],
  auftrag: ['unser Auftrag bleibt die Preisstabilität', 'an erster Stelle steht für uns die Stabilität der Preise', 'Maßstab bleibt für uns die Preisstabilität', 'die Stabilität des Geldwerts hat für uns Vorrang', 'unser Mandat ist und bleibt die Preisstabilität', 'wir messen uns zuerst an stabilen Preisen'],
  frageEin: ['Eine Frage', 'Kurz nachgefragt', 'Dazu eine Frage', 'Meine Frage', 'Eine Nachfrage', 'Eine kurze Frage'],
  danke: ['Danke für die Frage:', 'Gern, also:', 'Eine berechtigte Frage, und die Antwort ist klar:', 'Das beantworte ich gern:', 'Gute Frage, kurz gesagt:', 'Dazu ganz offen:', 'Kurz zur Einordnung:', 'Zur Abstimmung selbst:'],
  vorstand: ['Der Vorstand', 'Das Management', 'Die Unternehmensführung', 'Die Konzernspitze', 'Die Firmenleitung'],
  vorstandK: ['der Vorstand', 'das Management', 'die Unternehmensführung', 'die Konzernspitze', 'die Firmenleitung', 'die Geschäftsführung'],
  kostenK: ['wir arbeiten an den Kosten', 'an den Kosten arbeiten wir', 'wir senken die Kosten', 'die Kosten nehmen wir uns vor', 'wir sparen, wo es geht', 'wir gehen an die Kostenbasis'],
  redaktion: ['Die Redaktion', 'Die Börsenzeitung', 'Unsere Wirtschaftsredaktion', 'Die Zeitung', 'Die Marktredaktion'],
  // nach Komma mit Umstellung („…, sagt der Finanzvorstand“): keine trennbaren Verben wie „stellt … klar“
  sagt: ['sagt', 'betont', 'erklärt', 'unterstreicht', 'ergänzt', 'versichert'],
  sagtsie: ['sagte sie', 'betonte sie', 'erklärte die Präsidentin', 'so die Präsidentin', 'fügte sie hinzu', 'unterstrich sie', 'so die Antwort'],
  offen: ['ganz offen', 'offen gesagt', 'ehrlich gesagt', 'ohne Umschweife', 'klar gesagt', 'nüchtern betrachtet'],
  zahlen: ['die Zahlen', 'die Daten', 'die Fakten', 'die Statistik', 'die neuesten Werte'],
  eben: ['eben', 'schlicht', 'nun einmal', 'einfach', 'letztlich'],
  zunaechst: ['zunächst', 'vorerst', 'fürs Erste', 'bis auf Weiteres', 'erst einmal'],
  etwas: ['etwas', 'ein wenig', 'spürbar', 'leicht', 'moderat'],
  saal: ['Aus dem Saal', 'Am Saalmikrofon', 'Von der Tribüne', 'Aus den hinteren Reihen', 'Am zweiten Mikrofon', 'Aus dem Publikum'],
  // nach <saal> („Von der Tribüne“) steht kein Subjekt: Wendungen ohne Subjekt, das folgt nach dem Doppelpunkt
  fragtnach: ['kommt die nächste Frage', 'folgt eine Nachfrage', 'meldet sich jemand zu Wort', 'kommt eine weitere Wortmeldung', 'geht es weiter'],
  prax: ['Ein Privataktionär', 'Eine Privataktionärin', 'Ein Kleinaktionär', 'Eine Kleinaktionärin', 'Ein langjähriger Aktionär', 'Eine langjährige Aktionärin'],
  wirklich: ['wirklich', 'tatsächlich', 'ernsthaft', 'allen Ernstes', 'im Ernst'],
  pruefte: ['prüfte', 'untersuchte', 'durchleuchtete', 'analysierte', 'kontrollierte'],
  geschaefte: ['Geschäfte', 'Aufträge', 'Orders', 'Transaktionen', 'Handelsaktivitäten'],
  handelsdaten: ['der Handelsdaten', 'der Orderbücher', 'der Börsenaufzeichnungen', 'der Auftragsdaten', 'der Kursprotokolle', 'der Handelsprotokolle'],
  bestaetigt: ['bestätigte', 'erhärtete', 'stützte', 'belegte', 'untermauerte'],
  // Maßstab samt Marktpreis: nach „mit“ steht der Marktpreis im Dativ (<marktpreis:dat>)
  massstab: ['Maßgeblich war <marktpreis>', 'Als Maßstab diente <marktpreis>', 'Verglichen wurde mit <marktpreis:dat>', 'Entscheidend war <marktpreis>', 'Den Vergleich lieferte <marktpreis>', 'Bezugspunkt war <marktpreis>'],
  massstabK: ['maßgeblich war <marktpreis>', 'als Maßstab diente <marktpreis>', 'verglichen wurde mit <marktpreis:dat>', 'entscheidend war <marktpreis>', 'den Vergleich lieferte <marktpreis>', 'Bezugspunkt war <marktpreis>'],
  marktpreis: ['der öffentliche Marktpreis', 'der allgemein sichtbare Marktpreis', 'der Börsenkurs', 'der öffentlich gestellte Kurs', 'der Kurs am offenen Markt'],
  zeitpunkt: ['zum Zeitpunkt der Geschäfte', 'im Moment der Geschäfte', 'zur fraglichen Zeit', 'zum Zeitpunkt der Aufträge', 'in jenem Augenblick'],
  strenger: ['wiederholte Verstöße werden strenger geahndet', 'im Wiederholungsfall drohen härtere Strafen', 'bei weiteren Verstößen wird es teurer', 'ein zweiter Fall würde deutlich schärfer bestraft', 'die Aufsicht behält das Konto im Blick', 'weitere Auffälligkeiten würden strenger verfolgt'],
  behoerdeSagt: ['Die Behörde verhängt', 'Die Aufsicht verhängt', 'Verhängt wird', 'Die Entscheidung lautet', 'Die Aufsicht entscheidet auf', 'Festgesetzt wird'],
  woche: ['in dieser Woche', 'in der abgelaufenen Woche', 'binnen einer Woche', 'auf Wochensicht', 'seit dem letzten Bericht', 'innerhalb von fünf Handelstagen'],
  zuletzt: ['zuletzt', 'am Ende', 'zum Wochenschluss', 'am Freitag', 'zum Schluss'],
  notierte: ['notierte', 'stand', 'lag', 'schloss', 'endete'],
  // Verb und Zeitangabe zusammen: keine Doppelungen wie „schloss zum Schluss“ oder „endete am Ende“
  notiert_zuletzt: ['notierte zuletzt', 'stand zuletzt', 'lag zuletzt', 'notierte am Ende', 'stand am Ende der Woche', 'lag zum Wochenschluss',
    'notierte zum Wochenschluss', 'stand am Freitag', 'schloss am Freitag', 'endete zuletzt', 'schloss die Woche'],
  bericht: ['Der Bericht', 'Der Wochenbericht', 'Die Übersicht', 'Unsere Auswertung', 'Der Rohstoffbericht'],
  ruhig: ['ruhig', 'unaufgeregt', 'gemächlich', 'träge', 'still'],
  analysten: ['Die Analysten', 'Das Haus', 'Die Studie', 'Die Experten des Hauses', 'Das Research-Team', 'Die Autoren der Studie'],
  verweisen: ['verweisen auf', 'nennen als Grund', 'stützen sich auf', 'begründen das mit', 'führen an'],
  studie: ['In der Studie heißt es', 'Wörtlich heißt es', 'Die Begründung', 'Zur Begründung', 'Im Kommentar steht'],
  quartalwort: ['im Quartal', 'im Berichtsquartal', 'in den drei Monaten', 'im abgelaufenen Quartal'],
  quartalwortG: ['Im Quartal', 'Im Berichtsquartal', 'In den drei Monaten', 'Im abgelaufenen Quartal'],
  verdient: ['verdient', 'erwirtschaftet', 'erzielt', 'als Gewinn ausgewiesen'],
  gruss: ['Guten Tag und willkommen', 'Herzlich willkommen', 'Guten Tag', 'Willkommen, meine Damen und Herren', 'Danke, dass Sie sich zugeschaltet haben', 'Schön, dass Sie dabei sind'],
  telefon: ['zur Telefonkonferenz', 'zu unserem Gespräch über die Quartalszahlen', 'zur Konferenz über das Quartal', 'zur Analystenkonferenz', 'zum Quartalsgespräch'],
  ueberraschtK: ['was hat den Ausschlag gegeben', 'woher kommt das Plus', 'was lief besser als gedacht', 'was war der Treiber', 'wie nachhaltig ist das', 'was steckt dahinter', 'wiederholt sich das'],
  verfehltK: ['was ist schiefgelaufen', 'woran lag es', 'was hat gefehlt', 'wo genau hakt es', 'wie erklären Sie das', 'was war der Grund', 'wann drehen Sie das'],
  ueberrascht: ['Was hat den Ausschlag gegeben', 'Woher kommt das Plus', 'Was lief besser als gedacht', 'Was war der Treiber', 'Wie nachhaltig ist das', 'Was steckt dahinter'],
  verfehlt: ['Was ist schiefgelaufen', 'Woran lag es', 'Was hat gefehlt', 'Wo genau hakt es', 'Wie erklären Sie das', 'Was war der Grund'],
};

export const MAERKTE_DOKS = {
  // ==================================================================== Pressekonferenz der Zentralbank (7 Abschnitte)
  mktZentralbank: {
    label: 'Pressekonferenz der Zentralbank', llm: 'mktZentralbank', len: [300, 2600],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars(d, h) {
      const j1 = person(h, 'j1'), j2 = person(h, 'j2'), j3 = person(h, 'j3');
      const m = h.pick(MEDIEN, 'm1'); const m2 = h.pick(MEDIEN.filter((x) => x !== m), 'm2'); const m3 = h.pick(MEDIEN.filter((x) => x !== m && x !== m2), 'm3');
      return {
        j1: { ...j1, medium: m }, j2: { ...j2, medium: m2 }, j3: { ...j3, medium: m3 },
        // nach „mit“ steht der Dativ: „mit −25 Basispunkten“
        markterwartungD: String(d.markterwartung ?? '').replace(/Basispunkte$/, 'Basispunkten'),
        hoch: d.dec > 0, runter: d.dec < 0, gleich: !d.dec, ueberrascht: d.ueberraschung !== 'wie erwartet',
        mehr: (d.wolltenMehr ?? 0) > 0, weniger: (d.wolltenWeniger ?? 0) > 0, einig: !d.wolltenMehr && !d.wolltenWeniger,
        einMehr: d.wolltenMehr === 1, einWeniger: d.wolltenWeniger === 1,
        iu: d.inflLage === 'ueber', iun: d.inflLage === 'unter', in: d.inflLage === 'nahe',
        gu: d.gdpLage === 'ueber', gun: d.gdpLage === 'unter', gn: d.gdpLage === 'nahe', alHoch: !!d.alHoch,
        // Zahlen erzählen: Teuerung im Verhältnis zum Ziel, Rekord/Serie aus der Reihe der Veröffentlichungen
        inflF: d.reihen?.inflation ? reihenFakten(d.reihen.inflation) : null,
        zielFaktor: wert(d.inflationsziel) > 0 ? wert(d.inflation) / wert(d.inflationsziel) : null,
        inflFakt: (() => { const f = d.reihen?.inflation ? reihenFakten(d.reihen.inflation) : null; return !!f && (f.hochTage >= 4 || f.tiefTage >= 4 || Math.abs(f.serie) >= 3); })(),
        zielWeit: (() => { const z = wert(d.inflationsziel) > 0 ? wert(d.inflation) / wert(d.inflationsziel) : 0; return z >= 1.6 || (z > 0 && z <= 0.6); })(),
      };
    },
    /** Veröffentlichte Teuerung der letzten Monate (world.js releaseMacro → macro.history) */
    reihen: (g) => { const h = g.macro?.history ?? []; return h.length >= 4 ? { inflation: h.slice(-24).map((x) => x.inflation) } : null; },
    rules: {
      ...DOKREGELN,
      text: ['<erklaerung>\n\n<frage1>\n\n<antwort1>\n\n<frage2>\n\n<antwort2>\n\n<frage3>\n\n<antwort3>'],
      schritt: [
        { if: 'gleich', t: ['[belässt|lässt] den Leitzins [unverändert|wie bisher|erneut|ein weiteres Mal] bei {leitzins}', 'hält den Leitzins [unverändert|wie bisher|erneut|stabil] bei {leitzins}'] },
        { if: 'hoch', t: ['hebt den Leitzins [von {vorher} |]auf {leitzins} an', 'erhöht den Leitzins auf {leitzins}[, nach {vorher} bisher| von zuvor {vorher}|]', 'beschließt eine {schritt}[; der Leitzins steigt auf {leitzins}|, der Leitzins liegt damit bei {leitzins}]'] },
        { if: 'runter', t: ['senkt den Leitzins [von {vorher} |]auf {leitzins}', 'nimmt den Leitzins auf {leitzins} zurück[, nach {vorher} bisher| von zuvor {vorher}|]', 'beschließt eine {schritt}[; der Leitzins sinkt auf {leitzins}|, der Leitzins liegt damit bei {leitzins}]'] },
      ],
      inflsatz: [
        { if: 'iu', t: ['Die Inflation liegt mit {inflation} [über unserem Ziel|oberhalb unseres Ziels|weiter über der Marke|noch über dem Zielwert] von {inflationsziel}', 'Mit {inflation} [ist die Teuerung|liegt der Preisauftrieb|bleibt die Inflation] [noch|weiterhin|nach wie vor|<derzeit>] über [dem Ziel|unserer Zielmarke|dem Zielwert] von {inflationsziel}'] },
        { if: 'iun', t: ['Die Inflation liegt mit {inflation} [unter unserem Ziel|unterhalb unseres Ziels|unter der Marke|noch unter dem Zielwert] von {inflationsziel}', 'Mit {inflation} [bleibt die Teuerung|liegt der Preisauftrieb|bleibt die Inflation] [weiterhin|nach wie vor|<derzeit>] unter [dem Ziel|unserer Zielmarke|dem Zielwert] von {inflationsziel}'] },
        { if: 'in', t: ['Die Inflation liegt mit {inflation} [nahe|in der Nähe von|dicht bei|nicht weit von] unserem Ziel von {inflationsziel}', 'Mit {inflation} [ist die Teuerung|liegt der Preisauftrieb|bleibt die Inflation] [nah am|in Reichweite des|dicht am|nicht weit vom] Ziel von {inflationsziel}'] },
      ],
      gdpsatz: [
        { if: 'gu', t: ['die Wirtschaft wächst mit {wachstum} [schneller als ihr Trend|über ihrem Trend|kräftiger als im langjährigen Mittel|zügiger als im Trend] von {trendwachstum}', 'das Wachstum von {wachstum} [übertrifft den|liegt über dem|überholt den] Trend von {trendwachstum}[ <deutlich>|]'] },
        { if: 'gun', t: ['die Wirtschaft wächst mit {wachstum} [langsamer als ihr Trend|unter ihrem Trend|schwächer als im langjährigen Mittel|gemächlicher als im Trend] von {trendwachstum}', 'das Wachstum von {wachstum} [liegt|bleibt][ <deutlich>|] unter dem Trend von {trendwachstum}'] },
        { if: 'gn', t: ['die Wirtschaft wächst mit {wachstum} [etwa im Trend|ungefähr im Trend|in der Nähe ihres Trends|im Rahmen ihres Trends] von {trendwachstum}', 'das Wachstum von {wachstum} [entspricht etwa dem|liegt nahe am|bewegt sich um den] Trend von {trendwachstum}'] },
      ],
      eroeffnung: ['Guten Tag', 'Meine Damen und Herren', 'Willkommen zur Pressekonferenz', 'Herzlich willkommen', 'Guten Tag zusammen', 'Danke für Ihr Kommen'],
      vorweg: ['ich fasse zusammen', 'zunächst die Entscheidung', 'das Wichtigste vorweg', 'kurz zum Beschluss', 'die Nachricht des Tages', 'zum Ergebnis der Sitzung'],
      inflfakt: [
        { if: 'inflF.hochTage>=4', t: ['[So hoch wie jetzt war die Teuerung zuletzt vor {inflF.hochTage} Veröffentlichungen|Höher lag die Inflation seit {inflF.hochTage} Veröffentlichungen nicht|Einen höheren Wert hatten wir zuletzt vor {inflF.hochTage} Veröffentlichungen|Das ist der höchste Inflationswert seit {inflF.hochTage} Veröffentlichungen|Die Teuerung steht so hoch wie seit {inflF.hochTage} Veröffentlichungen nicht mehr|Über {inflF.hochTage} Veröffentlichungen hinweg lag die Inflation niedriger als heute].'] },
        { if: 'inflF.tiefTage>=4', t: ['[So niedrig wie jetzt war die Teuerung zuletzt vor {inflF.tiefTage} Veröffentlichungen|Tiefer lag die Inflation seit {inflF.tiefTage} Veröffentlichungen nicht|Einen niedrigeren Wert hatten wir zuletzt vor {inflF.tiefTage} Veröffentlichungen|Das ist der tiefste Inflationswert seit {inflF.tiefTage} Veröffentlichungen|Die Teuerung steht so tief wie seit {inflF.tiefTage} Veröffentlichungen nicht mehr|Über {inflF.tiefTage} Veröffentlichungen hinweg lag die Inflation höher als heute].'] },
        { if: 'inflF.serie>=3 & inflF.hochTage<4', t: ['Die Teuerung ist zum {inflF.serie|ordnung} Mal in Folge gestiegen.'] },
        { if: 'inflF.serie<=-3 & inflF.tiefTage<4', t: ['Die Teuerung ist zum {inflF.serie|abs|ordnung} Mal in Folge gesunken.'] },
      ],
      zielsatz: [
        { if: 'zielFaktor>=1.6', t: ['Die Teuerung ist {zielFaktor|faktor:so hoch} wie unser Inflationsziel.', 'Gemessen an der Zielmarke ist die Inflation {zielFaktor|faktor:so hoch}.', '[Im Vergleich zu unserem Ziel|Verglichen mit dem Inflationsziel|Am Ziel des Rates gemessen] liegt die Teuerung [damit|derzeit|heute] {zielFaktor|faktor:so hoch}.', 'Unser Inflationsziel [verfehlen wir deutlich|ist weit entfernt|liegt in einiger Ferne]: Die Teuerung ist {zielFaktor|faktor:so hoch}.'] },
        { if: 'zielFaktor<=0.6', t: ['Die Teuerung erreicht {zielFaktor|faktor:so viel} wie unser Inflationsziel.', 'Gemessen an der Zielmarke ist die Inflation {zielFaktor|faktor:so hoch}.'] },
      ],
      erklaerung: [
        '<eroeffnung>, <vorweg>: Der Zentralbankrat <schritt>.[?inflFakt: <inflfakt>] <inflsatz>, <gdpsatz>; [wir [entscheiden|bleiben dabei und entscheiden|urteilen]|[der Rat|das Gremium|der Zentralbankrat] [entscheidet|bleibt dabei und entscheidet|urteilt]] [weiter|auch künftig|wie bisher] von Sitzung zu Sitzung <daten>.',
        '<eroeffnung>, <vorweg>: Der Zentralbankrat <schritt>.[?zielWeit: <zielsatz>] [Den Ausschlag gaben die Daten|Grundlage sind die jüngsten Zahlen|Maßgeblich war die Lage|Die Begründung liegt in den Zahlen]: <inflsatz>, <gdpsatz> – [wir prüfen|der Rat prüft|das Gremium prüft] [weiter|auch künftig|wie bisher] jede Sitzung neu, <daten>.',
        'Der Zentralbankrat <schritt> – [das ist die Nachricht des Tages|so lautet der Beschluss|das ist das Ergebnis der Sitzung].[?inflFakt: <inflfakt>] <inflsatz>, <gdpsatz>; [wir entscheiden|der Rat entscheidet] [weiter|auch künftig] von Sitzung zu Sitzung <daten>.',
        '[Zum Beschluss|Zur Entscheidung|Zum Ergebnis unserer Sitzung]: Der Zentralbankrat <schritt>.[?zielWeit: <zielsatz>] [Die Gründe|Zur Begründung|Der Hintergrund]: <inflsatz>, <gdpsatz>.',
        '[Ich komme gleich zur Sache|Ohne lange Vorrede|Gleich zum Kern]: Der Zentralbankrat <schritt>.[?inflFakt: <inflfakt>] <inflsatz>, <gdpsatz> – [der Rat entscheidet|wir entscheiden] [weiter|wie bisher] von Sitzung zu Sitzung <daten>.',
        '[Wir haben beraten|Der Rat hat getagt|Die Sitzung ist beendet], [und das Ergebnis ist klar|das Ergebnis vorweg]: Der Zentralbankrat <schritt>.[?zielWeit: <zielsatz>] [Maßgeblich waren die Daten|Den Ausschlag gaben die Zahlen]: <inflsatz>, <gdpsatz>.',
        '[Die Zahlen zuerst|Erst die Lage, dann der Beschluss]: <inflsatz>, <gdpsatz>. [Deshalb|Vor diesem Hintergrund|Darum] der Beschluss: Der Zentralbankrat <schritt>.[?inflFakt: <inflfakt>] [Wir entscheiden|Der Rat entscheidet] [weiter|auch künftig] von Sitzung zu Sitzung <daten>.',
        '[Der Rat hat entschieden|Die Entscheidung ist gefallen|Der Beschluss steht]: Der Zentralbankrat <schritt>.[?inflFakt: <inflfakt>] <inflsatz>, <gdpsatz> – [wir prüfen|der Rat prüft] [weiter|auch künftig] jede Sitzung neu, <daten>.',
      ],
      warum: ['warum hat der Rat anders entschieden', 'was hat den Rat bewogen, anders zu entscheiden', 'warum diese Überraschung', 'wie erklären Sie die Abweichung', 'weshalb sind Sie davon abgewichen', 'was sprach gegen die Erwartung'],
      umstritten: ['war sie im Rat trotzdem umstritten', 'gab es im Rat Gegenstimmen', 'wie einig war sich der Rat', 'gab es dennoch Streit am Tisch', 'wie knapp war die Abstimmung', 'gab es abweichende Stimmen'],
      frage1: [
        { if: 'ueberrascht', t: ['{j1.name}, {j1.medium}: <presse>, die Märkte [hatten mit {markterwartungD} gerechnet|rechneten mit {markterwartungD}|erwarteten {markterwartung}|setzten auf {markterwartung}] – <warum>?', '<frageEin> von {j1.name} ({j1.medium}): [[Die Markterwartung lag bei|An den Märkten rechnete man mit] {markterwartungD}|[Erwartet waren|Eingepreist waren] {markterwartung}] – <warum>?'] },
        { if: '!ueberrascht', t: ['{j1.name}, {j1.medium}: <presse>, die Entscheidung kam [wie erwartet|so wie vorhergesagt|ohne Überraschung|exakt wie eingepreist] – <umstritten>?', '<frageEin> von {j1.name} ({j1.medium}): [Die Märkte lagen richtig|Das war erwartet worden|Niemand war überrascht|Die Erwartung hat sich erfüllt] – <umstritten>?'] },
      ],
      stimmen: [
        { if: 'einig', t: ['Alle {ratsmitglieder} Mitglieder haben [diesen Schritt|die Entscheidung|den Beschluss] [mitgetragen|unterstützt|befürwortet|getragen]', 'Die Entscheidung fiel [einstimmig|ohne Gegenstimme|geschlossen], alle {ratsmitglieder} Mitglieder [waren dafür|stimmten zu|trugen sie mit]'] },
        { if: '!einig', t: ['Von {ratsmitglieder} Mitgliedern haben {stimmenFuerEntscheidung} [genau diesen Schritt|diese Entscheidung|den Beschluss] [befürwortet|mitgetragen|unterstützt][?einMehr:, eines hätte mehr gewollt][?mehr & !einMehr:, {wolltenMehr} hätten mehr gewollt][?einWeniger:, eines weniger][?weniger & !einWeniger:, {wolltenWeniger} weniger]', '[Im Rat|Am Tisch|In der Abstimmung] [stimmten|waren] {stimmenFuerEntscheidung} von {ratsmitglieder} Mitgliedern [für diesen Schritt|dafür|für den Beschluss][?einMehr:; ein Mitglied hätte gern mehr getan][?mehr & !einMehr:; {wolltenMehr} hätten gern mehr getan][?einWeniger:; ein Mitglied hätte weniger getan][?weniger & !einWeniger:; {wolltenWeniger} hätten weniger getan]'] },
      ],
      ausschlag: ['Den Ausschlag gaben', 'Entscheidend waren', 'Maßgeblich waren', 'Am Ende zählten', 'Gewogen haben vor allem', 'Den Kurs bestimmten'],
      grundlage: ['die Preisentwicklung und die Auslastung der Wirtschaft', 'die Teuerung und die Lage der Wirtschaft', 'die Preise und die Konjunktur', 'Inflation und Wachstum', 'der Preisauftrieb und die Konjunktur'],
      antwort1: [
        '<danke> <stimmen>; [den Ausschlag gaben|entscheidend waren|maßgeblich waren|am Ende zählten|den Kurs bestimmten] <grundlage>[?ueberrascht:, nicht die Erwartungen an den Märkten].',
        '<stimmen>, <sagtsie>; [den Ausschlag gaben|entscheidend waren|maßgeblich waren|am Ende zählten|gewogen haben vor allem] [für uns|im Rat|am Ende|bei {leitzins}] <grundlage>[?ueberrascht: – nicht die Wetten am Markt].',
      ],
      frage2: [
        // Kontext: die Notenbank-Beobachterin bzw. der -Reporter der Schlussglocke fragt, gern mit Rückbezug auf die letzte Entscheidung
        { if: 'kx.autor & kx.bezug', w: 3, t: ['{kx.autor.name}, Die Schlussglocke: [Noch einmal zurück zu|Mit Blick auf das Echo nach] {kx.bezug.dat} {kx.bezug.wann} – [was bedeutet|was heißt] [der heutige Beschluss|die heutige Entscheidung] [konkret|ganz praktisch] für [Sparer und Kreditnehmer|Haushalte mit Ersparnissen oder Krediten]?'] },
        { if: 'kx.autor & !kx.bezug', w: 1, t: ['[Hier vorn|Am Fenster|In der zweiten Reihe|Ja, hier|Von der Seite]: {kx.autor.name}, Die Schlussglocke – <kx_zb_frage>: [Was bedeutet|Was ändert|Was heißt] [der Beschluss|die Entscheidung|der heutige Schritt] [für Sparer und Kreditnehmer|für Ersparnisse und Kredite|für Haushalte mit Sparbuch oder Darlehen|für Leute mit Erspartem oder Schulden]?'] },
        '{j2.name} ({j2.medium}) – <frageEin>: [Was bedeutet|Was heißt|Was ändert] [die Entscheidung|der heutige Beschluss|das|der Schritt] [konkret|ganz praktisch|im Alltag] für [Sparer und Kreditnehmer|Haushalte mit Ersparnissen oder Krediten|Menschen mit Sparbuch oder Kredit]?', '[Hier vorn|Ja, bitte|Hier in der Mitte|Am Fenster]: {j2.name}, {j2.medium} – [viele Zuschauer|unsere Hörer|unsere Leser|viele Menschen] [fragen sich|wollen wissen|möchten wissen], was [der Beschluss|die Entscheidung|der Schritt] für [Sparer und Kreditnehmer|Ersparnisse und Kredite|ihr Erspartes und ihre Kredite] bedeutet.',
      ],
      // Einleitung der Frage nach der Haltung der Figur (Stilmarken wirken nur am Anfang einer Regel-Alternative)
      kx_zb_frage: ['@ironisch Sie werden die Frage ahnen', '@ironisch die Frage, auf die Sie sicher schon warten', '@trocken eine kurze Frage', '@trocken nur eine Frage', 'eine Frage aus Sicht der Leser', 'eine Frage für unsere Leser', '@skeptisch eine Frage, die Sie nicht überraschen wird', '@begeistert eine Frage, die viele umtreibt'],
      kredit: ['Neue Kredite werden', 'Darlehen werden', 'Neue Darlehen werden', 'Frisches Geld von der Bank wird', 'Baukredite werden'],
      spar: ['Ersparnisse bringen', 'das Ersparte bringt', 'Spareinlagen bringen', 'Guthaben bringen', 'Tagesgeld und Sparbuch bringen'],
      antwort2: [
        { if: 'hoch', t: ['<kredit> <etwas> teurer, <spar> <etwas> mehr[, <sagtsie>|] – [genau das soll|damit wollen wir|das soll|mit {leitzins} soll] den Preisauftrieb [bremsen|dämpfen|eindämmen][, <auftrag>|].', '[Für Kreditnehmer|Bei neuen Krediten|Für alle, die Geld leihen] wird es [mit {leitzins} |]<etwas> teurer, [für Sparer|auf Spareinlagen|beim Sparen] gibt es <etwas> mehr – [das ist gewollt|das ist beabsichtigt|so soll es sein], denn die Nachfrage soll sich [abkühlen|beruhigen|mäßigen][, <sagtsie>|].'] },
        { if: 'runter', t: ['<kredit> <etwas> günstiger, <spar> <etwas> weniger[, <sagtsie>|] – [das soll|damit wollen wir|so wollen wir|mit {leitzins} wollen wir] Investitionen und Konsum [stützen|anschieben|beleben|anregen][, ohne die Preise aus dem Blick zu verlieren|].', '[Für Kreditnehmer|Bei neuen Krediten|Für alle, die Geld leihen] wird es [mit {leitzins} |]<etwas> günstiger, [für Sparer|auf Spareinlagen|beim Sparen] gibt es <etwas> weniger – [das ist gewollt|das ist beabsichtigt|so soll es sein], denn Firmen und Haushalte sollen [wieder mehr investieren|leichter an Geld kommen|mutiger planen][, <sagtsie>|].'] },
        { if: 'gleich', t: ['Für Sparer und Kreditnehmer [ändert sich|bleibt] mit dieser Entscheidung <zunaechst> [nichts|alles beim Alten] – [die Bedingungen bleiben|Kredite und Zinsen bleiben|die Konditionen bleiben] [bei {leitzins} Leitzins|mit {leitzins}|] [so, wie sie sind|auf dem bisherigen Stand|stabil][, <sagtsie>|].', '[Zunächst|Vorerst|Fürs Erste|Bis auf Weiteres] [ändert sich|bewegt sich] für Sparer und Kreditnehmer [nichts|wenig|kaum etwas], <sagtsie>; [wer einen Kredit plant|wer spart|wer gerade finanziert], [kann mit den heutigen Bedingungen rechnen|muss nicht umdenken|plant mit den bisherigen Zinsen][ – der Leitzins bleibt bei {leitzins}|, solange der Leitzins bei {leitzins} liegt|].'] },
      ],
      frage3: ['{j3.name}, {j3.medium}: [Wie beurteilen Sie|Wie sehen Sie|Wie bewerten Sie] [den Arbeitsmarkt|die Lage am Arbeitsmarkt|die Beschäftigung|die Arbeitslosigkeit] [<derzeit>|in diesen Wochen]?', '[Zum Schluss|Eine letzte Frage|Noch eine Frage|Abschließend] von {j3.name} ({j3.medium}): [Wie steht es um|Wie bewerten Sie] [den Arbeitsmarkt|die Arbeitslosigkeit|die Beschäftigung] [<derzeit>|in diesen Wochen]?'],
      antwort3: [
        { if: 'alHoch', t: ['Die Arbeitslosigkeit liegt bei {arbeitslosigkeit}, [das beobachten wir mit Sorge|das sehen wir mit Sorge|das bereitet uns Sorgen|das nehmen wir ernst] – [aber|doch] <auftrag>, und <festlegen>.', '[Mit|Bei] {arbeitslosigkeit} Arbeitslosigkeit [ist die Lage angespannt|gibt es keinen Grund zur Entwarnung|ist der Arbeitsmarkt unter Druck], <sagtsie>; <auftrag>, und <festlegen>.'] },
        { if: '!alHoch', t: ['Die Arbeitslosigkeit liegt bei {arbeitslosigkeit}, der Arbeitsmarkt ist [robust|stabil|in guter Verfassung|aufnahmefähig] – [und|doch] <auftrag>, und <festlegen>.', '[Mit|Bei] {arbeitslosigkeit} Arbeitslosigkeit [steht der Arbeitsmarkt solide da|ist der Arbeitsmarkt stabil|gibt es wenig Grund zur Sorge], <sagtsie>; <auftrag>, und <festlegen>.'] },
      ],
    },
    beispiel: mitKontext('mktZentralbank', (i) => {
      const d = dice(i, 'cb');
      const dec = d.one([-0.5, -0.25, 0, 0, 0.25, 0.5]); const rate = d.num(0.5, 6, 2); const exp = d.one([dec, dec, 0, 0.25, -0.25]);
      const n = 7; const mehr = d.int(0, 2); const weniger = d.int(0, 2 - mehr); const infl = d.num(0, 7); const gdp = d.num(-2, 4);
      return {
        leitzins: pct(rate, 2), vorher: pct(rate - dec, 2), schritt: dec === 0 ? 'unverändert' : `${dec > 0 ? 'Anhebung' : 'Senkung'} um ${Math.abs(dec * 100)} Basispunkte`,
        markterwartung: `${exp > 0 ? '+' : exp < 0 ? '−' : '±'}${Math.abs(exp * 100)} Basispunkte`, ueberraschung: exp === dec ? 'wie erwartet' : dec > exp ? 'straffer als erwartet' : 'lockerer als erwartet',
        inflation: pct(infl), inflationsziel: pct(2), wachstum: pct(gdp), trendwachstum: pct(1.5), arbeitslosigkeit: pct(d.num(3, 10)),
        ratsmitglieder: n, stimmenFuerEntscheidung: n - mehr - weniger, wolltenMehr: mehr, wolltenWeniger: weniger,
        dec, inflLage: lage(infl, 2), gdpLage: lage(gdp, 1.5), alHoch: d.r() < 0.4,
        ...(d.r() < 0.7 ? { reihen: { inflation: reiheBeispiel(d.r, Number(infl.toFixed(1)), d.num(-15, 15), 12, 8).map((x) => Math.round(x * 10) / 10) } } : {}),
      };
    }),
  },

  // ==================================================================== Protokoll der Zinssitzung (3 Abschnitte)
  mktProtokoll: {
    label: 'Protokoll der Zinssitzung', llm: 'mktProtokoll', len: [150, 1400],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ iu: d.inflLage === 'ueber', iun: d.inflLage === 'unter', in: d.inflLage === 'nahe', gu: d.gdpLage === 'ueber', gun: d.gdpLage === 'unter', gn: d.gdpLage === 'nahe',
      mehr: (d.wolltenMehr ?? 0) > 0, weniger: (d.wolltenWeniger ?? 0) > 0, einMehr: d.wolltenMehr === 1, einWeniger: d.wolltenWeniger === 1, auf: d.lean > 0, ab: d.lean < 0, offen: !d.lean }),
    rules: {
      ...DOKREGELN,
      mitglieder: ['Die Mitglieder', 'Die Ratsmitglieder', 'Die Mitglieder des Rats', 'Die Teilnehmer der Sitzung', 'Die Anwesenden'],
      stellten: ['stellten fest', 'hielten fest', 'waren sich einig', 'kamen überein', 'stellten übereinstimmend fest', 'konstatierten'],
      ilage: [{ if: 'iu', t: ['über', 'oberhalb', 'weiter über', 'noch über', 'spürbar über'] }, { if: 'iun', t: ['unter', 'unterhalb', 'weiter unter', 'noch unter', 'spürbar unter'] }, { if: 'in', t: ['nahe', 'in der Nähe', 'dicht bei', 'nicht weit von', 'knapp bei'] }],
      glage: [{ if: 'gu', t: ['als kräftig', 'als lebhaft', 'als stark', 'als überdurchschnittlich', 'als robust'] }, { if: 'gun', t: ['als schwach', 'als verhalten', 'als mäßig', 'als unterdurchschnittlich', 'als matt'] }, { if: 'gn', t: ['als solide', 'als ordentlich', 'als stabil', 'als im Rahmen', 'als normal'] }],
      eingeschaetzt: ['eingeschätzt', 'beurteilt', 'bewertet', 'eingestuft', 'gesehen'],
      zuBeginn: ['Zu Beginn der Sitzung', 'Zum Auftakt', 'Eingangs', 'Im ersten Teil der Beratung', 'Gleich zu Anfang', 'Zunächst'],
      laut: ['laut Protokoll', 'so das Protokoll', 'wie das Protokoll festhält', 'nach dem Wortlaut des Protokolls', 'heißt es im Protokoll'],
      text: ['<lage>\n\n<diskussion>\n\n<ausblick>'],
      lage: [
        '<mitglieder> <stellten>, dass die Inflation mit {inflation} <ilage> dem Ziel von {inflationsziel} lag. Das Wachstum von {wachstum} wurde [<laut> |]<glage> <eingeschaetzt>[, gemessen am Trend von {trendwachstum}| – der Trend liegt bei {trendwachstum}|].',
        '<zuBeginn> [ging es um die Lage|stand die Lage im Mittelpunkt|wurde die Lage besprochen|sprach der Rat über die Lage]: Mit {inflation} lag die Inflation <ilage> dem Ziel von {inflationsziel}, das Wachstum von {wachstum} galt <glage>[ (Trend {trendwachstum})|].',
        '[In der Lagebeurteilung|Bei der Bestandsaufnahme|Im ersten Teil|Zur Lage] [hielt der Rat fest|wurde festgehalten|notierte das Gremium], dass die Teuerung mit {inflation} <ilage> der Zielmarke von {inflationsziel} lag; die Wirtschaft wurde mit {wachstum} Wachstum <glage> <eingeschaetzt>.',
      ],
      trugen: ['trugen', 'unterstützten', 'stützten', 'befürworteten'],
      straffer: ['sprach sich für eine straffere Haltung aus', 'hätte strenger entschieden', 'plädierte für mehr', 'warb für einen größeren Schritt', 'hielt mehr für nötig'],
      lockerer: ['hätte eine lockerere Haltung bevorzugt', 'warb für Zurückhaltung', 'hätte weniger getan', 'mahnte zur Vorsicht', 'hielt weniger für angemessen'],
      strafferPl: ['sprachen sich für eine straffere Haltung aus', 'hätten strenger entschieden', 'plädierten für mehr', 'warben für einen größeren Schritt', 'hielten mehr für nötig'],
      lockererPl: ['hätten eine lockerere Haltung bevorzugt', 'warben für Zurückhaltung', 'hätten weniger getan', 'mahnten zur Vorsicht', 'hielten weniger für angemessen'],
      einig: ['Gegenstimmen gab es keine', 'eine Gegenstimme gab es nicht', 'der Rat war sich einig', 'abweichende Meinungen wurden nicht zu Protokoll gegeben', 'Einwände gab es nicht', 'das Votum war einstimmig'],
      diskussion: [
        '[In der Aussprache|In der Diskussion|Bei der Abstimmung|Am Ende der Beratung|Im Ergebnis] <trugen> {stimmenFuerEntscheidung} von {ratsmitglieder} Mitgliedern die Entscheidung ({schritt})[ mit|][?!mehr & !weniger:; <einig>][?einMehr:; ein Mitglied <straffer>][?mehr & !einMehr:; {wolltenMehr} Mitglieder <strafferPl>][?einWeniger:, ein Mitglied <lockerer>][?weniger & !einWeniger:, {wolltenWeniger} Mitglieder <lockererPl>].',
        '[Für den Beschluss|Für die Entscheidung|Für den Schritt] ({schritt}) [stimmten|votierten|waren] {stimmenFuerEntscheidung} von {ratsmitglieder} Mitgliedern[, <laut>|][?!mehr & !weniger: – <einig>][?einMehr: – ein Mitglied <straffer>][?mehr & !einMehr: – {wolltenMehr} Mitglieder <strafferPl>][?einWeniger:, ein Mitglied <lockerer>][?weniger & !einWeniger:, {wolltenWeniger} Mitglieder <lockererPl>].',
      ],
      einige: ['Einige', 'Mehrere', 'Manche', 'Etliche', 'Verschiedene'],
      blickK: [' mit Blick auf die kommenden Wochen', ' für die nächsten Monate', ' beim Ausblick', ' nach dieser Sitzung'],
      blick: ['Beim Ausblick', 'Mit Blick nach vorn', 'Für die kommenden Wochen', 'Zum Ausblick', 'Was die nächsten Monate angeht', 'Im Schlussteil'],
      ausblick: [
        { if: 'auf', t: ['<einige> Mitglieder sahen [bei {inflation} Inflation |]das Risiko, dass der Preisauftrieb [hartnäckiger|zäher|länger anhaltend|beharrlicher] ausfällt; weitere Schritte [wollten sie nicht ausschließen|hielten sie für möglich|schlossen sie nicht aus|blieben für sie auf dem Tisch][, <laut>|].', '<blick> [überwog die Sorge|herrschte Sorge|dominierte die Sorge] vor [hartnäckiger|anhaltender|zäher|beharrlicher] Teuerung; [eine weitere Straffung|ein weiterer Schritt|eine weitere Anhebung] [blieb ausdrücklich möglich|wurde nicht ausgeschlossen|stand im Raum].'] },
        { if: 'ab', t: ['<einige> Mitglieder betonten, die Abkühlung der Wirtschaft[ bei {wachstum} Wachstum|] [genau|aufmerksam|sorgfältig|wachsam] zu beobachten; der Rat sei bereit, [bei Bedarf|wenn nötig|im Notfall] gegenzusteuern[, <laut>|].', '<blick> [rückte|stand|trat] die [schwächere|nachlassende|lahmende|abkühlende] Konjunktur in den Vordergrund; [eine Lockerung|ein Gegensteuern|eine Senkung] [blieb möglich|wurde nicht ausgeschlossen|stand im Raum].'] },
        { if: 'offen', t: ['[Der Rat|Das Gremium|Der Zentralbankrat|Die Mehrheit im Rat] sah [keinen Anlass|keinen Grund|keine Notwendigkeit][ bei {inflation} Inflation|<blickK>|], sich auf [eine Richtung|den nächsten Schritt|einen Kurs|eine Linie] festzulegen; entschieden werde [in der nächsten Sitzung|beim nächsten Treffen|wie immer nach Datenlage|erst mit neuen Zahlen][, <laut>|].', '<blick> [legte sich niemand fest|blieb die Richtung offen|gab es keine Festlegung]; [die nächsten Daten|die kommenden Zahlen|neue Statistiken] sollen [den Ausschlag geben|entscheiden|die Richtung weisen][, <laut>|].'] },
      ],
    },
    beispiel(i) {
      const { kx, ...b } = MAERKTE_DOKS.mktZentralbank.beispiel(i + 7000);   // ohne Kontext der Pressekonferenz
      const d = dice(i, 'min');
      const n = d.one([-1, 0, 1]);
      return { ...b, erwartungNaechsteSitzung: `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n * 25)} Basispunkte`, lean: n };
    },
  },

  // ==================================================================== Telefonkonferenz zu Quartalszahlen (5 Abschnitte)
  mktTelefonkonferenz: {
    label: 'Telefonkonferenz zu den Quartalszahlen', llm: 'mktTelefonkonferenz', len: [200, 1800],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ beat: !!d.beat, miss: !d.beat, h0: d.analysehaeuser?.[0] ?? 'Ein Analysehaus', h1: d.analysehaeuser?.[1] ?? 'Ein weiteres Analysehaus', vj: !!d.gewinnVorjahr, um: !!d.umsatz, div: !!d.dividende,
      an: d.ausblick === 'angehoben', ge: d.ausblick === 'gesenkt', be: d.ausblick === 'bestätigt' }),
    rules: {
      ...DOKREGELN,
      text: ['<vorstand1>\n\n<frage1>\n\n<antwort1>\n\n<frage2>\n\n<antwort2>'],
      ausblickwort: [{ if: 'an', t: ['angehoben', 'nach oben angepasst', 'erhöht', 'heraufgesetzt'] }, { if: 'ge', t: ['gesenkt', 'nach unten angepasst', 'zurückgenommen', 'gekappt'] }, { if: 'be', t: ['bestätigt', 'unverändert gelassen', 'beibehalten', 'bekräftigt'] }],
      umsatzk: ['der Umsatz [lag bei|erreichte|betrug|kam auf] {umsatz}', 'bei einem Umsatz von {umsatz}', 'umgesetzt [wurden|haben wir] {umsatz}', 'der Erlös [lag bei|betrug] {umsatz}'],
      umsatzsatz: ['Der Umsatz [lag bei|erreichte|betrug] {umsatz}.', 'Beim Umsatz [stehen|kamen wir auf|meldet {firma}] {umsatz}.', '[Umgesetzt haben wir|Der Erlös lag bei] {umsatz}.'],
      vorstand1: [
        '<gruss> <telefon> von {firma}. [Im Quartal|Im Berichtsquartal|Im abgelaufenen Quartal|In den drei Monaten] {quartal} haben wir je Aktie {gewinnJeAktie} <verdient>[?vj:, nach {gewinnVorjahr} im Vorjahresquartal][?um:, <umsatzk>]; den Ausblick für [das kommende Quartal|die nächsten drei Monate|das nächste Quartal] haben wir <ausblickwort>.',
        '<gruss>, [ich beginne mit den Zahlen|zu den Zahlen|zunächst das Wichtigste|vorweg die Eckdaten]: {firma} hat <quartalwort> {quartal} {gewinnJeAktie} je Aktie <verdient>[?vj: – im Vorjahresquartal waren es {gewinnVorjahr}][?um:; <umsatzk>]; [unseren Ausblick|die Prognose für das nächste Quartal|den Ausblick] haben wir <ausblickwort>.',
        'Gewinn je Aktie <quartalwort> {quartal}: {gewinnJeAktie} – [mit dieser Zahl|damit] [beginnt|eröffnet] {firma} die Konferenz[?vj: – im Vorjahresquartal waren es {gewinnVorjahr}][?um:; <umsatzk>]. Den Ausblick für das nächste Quartal haben wir <ausblickwort>.',
        '[Wir fangen|Fangen wir] [gleich|direkt] mit den Zahlen an: <quartalwortG> {quartal} hat {firma} {gewinnJeAktie} je Aktie <verdient>[?vj:, nach {gewinnVorjahr} im Vorjahresquartal][?um:; <umsatzk>]. Der Ausblick für das kommende Quartal ist <ausblickwort>.',
        '[Das Wichtigste vorweg|Vorweg die Eckdaten|Zuerst die Eckdaten]: {firma} hat <quartalwort> {quartal} je Aktie {gewinnJeAktie} <verdient>[?vj: (Vorjahresquartal: {gewinnVorjahr})][?um:; <umsatzk>], und den Ausblick haben wir <ausblickwort>.',
        '[Bevor wir zu Ihren Fragen kommen|Vor der Fragerunde], [die Zahlen|ein kurzer Überblick] von {firma}: <quartalwortG> {quartal} [standen|stehen] {gewinnJeAktie} je Aktie zu Buche[?vj:, nach {gewinnVorjahr} ein Jahr zuvor][?um:; <umsatzk>]. Den Ausblick haben wir <ausblickwort>.',
        '[Danke fürs Einwählen|Danke für Ihre Zeit] – {firma} legt die Zahlen für {quartal} vor: {gewinnJeAktie} je Aktie[?vj:, nach {gewinnVorjahr} im Vorjahresquartal][?um:; <umsatzk>]. [Den Ausblick|Unsere Prognose für das nächste Quartal] haben wir <ausblickwort>.',
        'Der Ausblick [ist|wurde] <ausblickwort> – [dazu gleich mehr|das vorweg]. <quartalwortG> {quartal} hat {firma} {gewinnJeAktie} je Aktie <verdient>[?vj:, im Vorjahresquartal waren es {gewinnVorjahr}][?um:; <umsatzk>].',
      ],
      hausfrage: ['{h0}, eine Frage', 'Hier {h0}', '{h0} am Apparat', 'Eine Frage von {h0}', '{h0}, danke für das Wort', 'Danke, hier spricht {h0}', 'Zuerst {h0}', 'Die erste Frage kommt von {h0}', 'Am Apparat ist {h0}', 'Wir hören {h0}'],
      frage1: [
        { if: 'beat', t: ['<hausfrage>: Sie lagen {abweichung} über der Erwartung von {erwartung} – <ueberraschtK>?', '<hausfrage> – [Glückwunsch zu|Respekt für|stark:] {abweichung} über [der Erwartung|dem Konsens|den Schätzungen] von {erwartung} – <ueberraschtK>?'] },
        { if: 'miss', t: ['<hausfrage>: Sie haben die Erwartung von {erwartung} um {abweichung} verfehlt – <verfehltK>?', '<hausfrage>: {abweichung} [gegenüber der Erwartung|gegenüber dem Konsens|gegenüber den Schätzungen] von {erwartung} – <verfehltK>?'] },
      ],
      kern: ['Das Kerngeschäft', 'Unser Stammgeschäft', 'Das Hauptgeschäft', 'Das laufende Geschäft', 'Das operative Geschäft'],
      einmalig: ['einen Teil davon sehen wir als einmalig an', 'nicht alles davon wiederholt sich', 'einen Teil rechnen wir nicht dauerhaft ein', 'ein Stück davon war Sondereffekt', 'manches davon war Rückenwind von außen', 'darauf ruhen wir uns aber nicht aus'],
      kosten: ['Wir arbeiten an den Kosten', 'An den Kosten arbeiten wir', 'Wir senken die Kosten', 'Die Kosten nehmen wir uns vor', 'Wir sparen, wo es geht'],
      antwort1: [
        { if: 'beat', t: ['[Ganz offen|Offen gesagt|Ehrlich gesagt|Nüchtern betrachtet|Klar gesagt]: <kern> in der Branche {branche} [lief|entwickelte sich] besser als [geplant|erwartet|gedacht] – <einmalig>[, <sagt> [der Finanzvorstand|die Finanzvorständin]|].', '<kern> in der Branche {branche} [lief|trug|zog] [besser als geplant|mehr bei als geplant|stärker als gedacht], <sagt> [der Finanzvorstand|die Finanzvorständin]; <einmalig>[ bei {firma}|, auch bei {firma}|].'] },
        { if: 'miss', t: ['[Ganz offen|Offen gesagt|Ehrlich gesagt|Nüchtern betrachtet|Klar gesagt]: Das Umfeld in der Branche {branche} war [schwieriger|zäher|rauer] als [geplant|erwartet|gedacht]; <kostenK> und [berichten|informieren] [im nächsten Quartal|beim nächsten Termin|in drei Monaten] über die Fortschritte[ bei {firma}| von {firma}|].', 'Die Branche {branche} [hat uns gebremst|war zäher als geplant|hat uns Gegenwind beschert], <sagt> [der Finanzvorstand|die Finanzvorständin] von {firma}; <kostenK>[ – Rechenschaft gibt es im nächsten Quartal| – im nächsten Quartal berichten wir| – {quartal} soll die Ausnahme bleiben|].'] },
      ],
      haus2: ['{h1}', 'Noch eine Frage von {h1}', 'Eine Frage von {h1}', 'Hier {h1}', '{h1} zum Schluss', 'Zum Schluss {h1}', 'Die letzte Frage stellt {h1}', 'Weiter geht es mit {h1}', 'Jetzt {h1}', 'Als Nächstes {h1}'],
      frage2: [
        { if: 'div', t: ['<haus2>: [Wie geht es mit der Ausschüttung weiter|Bleibt es bei der Dividende|Wie sicher ist die Ausschüttung|Was planen Sie bei der Dividende|Wie verlässlich ist die Dividende][ nach {quartal}| bei {firma}| von {firma}|, gerade nach diesem Quartal]?'] },
        { if: '!div', t: ['<haus2>: [Wie belastbar ist Ihr Ausblick|Wie verlässlich ist die Prognose|Worauf stützt sich der Ausblick|Wie sicher sind Sie beim Ausblick|Was steckt hinter dem Ausblick][ nach {quartal}| für {firma}| in der Branche {branche}|, gerade nach diesem Quartal]?'] },
      ],
      antwort2: [
        { if: 'div', t: ['[{firma} schüttet {dividende} je Aktie aus und hält|Bei {firma} gibt es {dividende} je Aktie, und wir halten|Für {quartal} zahlt {firma} {dividende} je Aktie und hält] an der [Ausschüttungspolitik|Dividendenlinie|bisherigen Linie] fest[, <sagt> [der Finanzvorstand|die Finanzvorständin]|; daran ändert das Quartal nichts|].', '[Die Dividende von {firma} beträgt|Ausgeschüttet werden bei {firma}|Für die Aktionäre von {firma} gibt es|Nach {quartal} zahlt {firma}] {dividende} je Aktie; [an der Ausschüttungspolitik ändert sich nichts|unsere Linie bei der Ausschüttung bleibt|die Ausschüttungspolitik gilt weiter|die Dividende bleibt ein fester Teil unserer Linie][, <sagt> [der Finanzvorstand|die Finanzvorständin]|].'] },
        { if: '!div', t: ['Wir haben den Ausblick <ausblickwort> und [orientieren uns an der Lage|richten uns nach der Lage|schauen auf die Lage] in der Branche {branche} – [zum Aktienkurs von {firma} äußern wir uns nicht|den Kurs kommentieren wir nicht|zum Kurs sagen wir nichts|den Kurs überlassen wir dem Markt][, <sagt> [der Finanzvorstand|die Finanzvorständin]|, wie immer|].', '[Der Ausblick ist|Unsere Prognose ist|Die Planung ist] <ausblickwort>, [Grundlage ist|maßgeblich ist|Basis ist] die Lage in der Branche {branche}; [zum Kurs von {firma} sagen wir nichts|den Aktienkurs kommentieren wir nicht|den Kurs überlassen wir dem Markt|über den Kurs entscheiden andere][, <sagt> [der Finanzvorstand|die Finanzvorständin]|, wie üblich|].'] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'call'); const f = d.one(FIRMEN); const hs = d.some(HAEUSER, 2); const eps = d.num(0.2, 4, 2); const sur = d.num(-0.2, 0.2, 3);
      const vj = d.r() < 0.6, um = d.r() < 0.6, div = d.r() < 0.4;
      return {
        firma: f.name, kuerzel: f.symbol, branche: f.branche, quartal: `Q${d.int(1, 4)}/${d.int(2024, 2027)}`, gewinnJeAktie: eu(eps), erwartung: eu(eps / (1 + sur)),
        abweichung: sgn(sur * 100), ausblick: d.one(['angehoben', 'gesenkt', 'bestätigt']), ...(um ? { umsatz: `${d.int(100, 9000).toLocaleString('de-DE')} Mio. €` } : {}),
        ...(vj ? { vorjahresquartal: 'Q1/2025', gewinnVorjahr: eu(d.num(0.2, 4, 2)) } : {}), ...(div ? { dividende: eu(d.num(0.1, 3, 2)) } : {}), analysehaeuser: hs, beat: sur >= 0,
      };
    },
  },

  // ==================================================================== Analystenkommentar (2 Abschnitte)
  mktAnalysten: {
    label: 'Analystenkommentar', llm: 'mktAnalysten', len: [100, 900],
    check: { facts: (d) => J(d), forbid: [FORBID[1]] },
    // Stimmung der Branche: gedrückt ist für eine Heraufstufung ein Risiko, freundlich ein Rückenwind (kein „Risiko“)
    vars: (d) => ({ up: !!d.up, down: !d.up, [`g_${d.grund}`]: true, brGut: d.stimmungBranche === 'freundlich', brSchlecht: d.stimmungBranche === 'gedrückt' }),
    rules: {
      ...DOKREGELN,
      text: ['<schritt>\n\n<risiko>'],
      richtungwort: [{ if: 'up', t: ['herauf', 'nach oben'] }, { if: 'down', t: ['herab', 'nach unten'] }],
      grund: [
        { if: 'g_billig', t: ['der im Branchenvergleich günstigen Bewertung (KGV {kgv} gegenüber {branchenKgv} in der Branche)', 'einem KGV von {kgv}, das unter dem Branchenwert von {branchenKgv} liegt'] },
        { if: 'g_ueber', t: ['der zuletzt übertroffenen Erwartung ({abweichungZuletzt} im Quartal {quartal})', 'den starken Zahlen im Quartal {quartal} ({abweichungZuletzt} gegenüber der Erwartung)'] },
        { if: 'g_wachstum', t: ['dem erwarteten Gewinnwachstum von {wachstum}', 'einem erwarteten Gewinnwachstum von {wachstum}'] },
        { if: 'g_teuer', t: ['der inzwischen hohen Bewertung (KGV {kgv} gegenüber {branchenKgv} in der Branche)', 'einem KGV von {kgv}, das über dem Branchenwert von {branchenKgv} liegt'] },
        { if: 'g_verfehlt', t: ['der zuletzt verfehlten Erwartung ({abweichungZuletzt} im Quartal {quartal})', 'den enttäuschenden Zahlen im Quartal {quartal} ({abweichungZuletzt} gegenüber der Erwartung)'] },
        { if: 'g_eingepreist', t: ['dem bei {kurs} schon weitgehend eingepreisten Ausblick', 'einem Kurs von {kurs}, der den Ausblick bereits weitgehend abbildet'] },
      ],
      schritt: [
        '{haus} stuft {firma} von „{vorher}“ auf „{neu}“ <richtungwort>; [das Haus begründet den Schritt mit|begründet wird der Schritt mit|die Analysten argumentieren mit|{haus} untermauert das mit|die Studie rechtfertigt das mit] <grund>[, [so die Studie|heißt es dort|schreibt das Haus|so {haus}|heißt es im Kommentar]|].',
        '[Neue Einstufung|Neues Votum|Neue Einschätzung] von {haus}: {firma} [steht jetzt auf|kommt auf|erhält] „{neu}“ statt „{vorher}“ – [die Analysten argumentieren mit|begründet wird das mit|die Studie rechtfertigt das mit|das Haus untermauert das mit] <grund>[, [so die Studie|heißt es dort|schreibt das Haus|so {haus}|heißt es im Kommentar]|].',
        '[Bei|Für] {firma} [ändert|dreht] {haus} [die Einstufung|das Votum] von „{vorher}“ auf „{neu}“; [begründet wird das vor allem mit|die Analysten argumentieren vor allem mit|das Haus begründet das mit] <grund>[, [so die Studie|heißt es dort|schreibt das Haus|so {haus}|heißt es im Kommentar]|].',
      ],
      risiko: [
        { if: 'up & !brGut', t: [
          'Als [Risiko|größtes Risiko|Unsicherheit] für {firma} [nennt|sieht|benennt] {haus} [die Stimmung|die Laune der Anleger] in der Branche {branche}, die <derzeit> {stimmungBranche} [ist|wirkt|ausfällt].',
          '[Vorsicht mahnt die Studie|Zurückhaltung empfiehlt die Studie] [nur|allein|vor allem] mit Blick auf die Branche {branche}: Die Stimmung dort [gilt als|ist] {stimmungBranche}.',
          '[Ein Risiko bleibt|Unsicher bleibt] die Branche {branche}, [deren Stimmung|wo die Stimmung] <derzeit> {stimmungBranche} [ist|wirkt][?brSchlecht: – [ein Rückschlag dort träfe auch {firma}|davon kann sich {firma} nicht ganz lösen]|].',
        ] },
        { if: 'up & brGut', t: [
          '[Rückenwind|Zusätzlichen Schub] [sieht|erwartet] {haus} aus der Branche {branche}, wo die Stimmung <derzeit> freundlich ist; [ein Risiko bleibe|als Risiko gilt|offen bleibt] [die hohe Erwartung der Anleger|die Frage, wie lange die gute Laune hält|ein Stimmungsumschwung in der Branche].',
          'Das Umfeld spielt mit: In der Branche {branche} ist die Stimmung <derzeit> freundlich[, [so die Studie|heißt es dort|schreibt das Haus]|]; [kippt sie, wäre auch {firma} betroffen|ein Umschwung dort wäre das größte Risiko|zu viel Vorschusslorbeer gilt als Risiko].',
          '[Ein Risiko sieht {haus} vor allem darin|Vorsichtig bleibt {haus} nur in einem Punkt], dass die <derzeit> freundliche Stimmung in der Branche {branche} [schon viel vorwegnimmt|nicht ewig hält|schnell drehen kann].',
        ] },
        { if: 'down', t: ['[[Wieder positiver|Freundlicher|Zuversichtlicher] würde [das Haus|{haus}]|[Wieder positiver|Zuversichtlicher] würden die Analysten], wenn {firma} [im nächsten Quartal|bei den nächsten Zahlen|beim nächsten Bericht] die Erwartungen [klar|deutlich|spürbar] übertrifft; die Stimmung in der Branche {branche} [gilt als|ist|wirkt] <derzeit> {stimmungBranche}.', '[Umdenken würde|Neu bewerten würde|Die Einstufung überprüfen würde] {haus} [bei klar besseren Zahlen von {firma}|erst nach überzeugenden Zahlen von {firma}|wenn {firma} positiv überrascht]; in der Branche {branche} ist die Stimmung <derzeit> {stimmungBranche}[, [so die Studie|heißt es dort|schreibt das Haus]|].', '[Die Sicht auf {firma} ändern könnten [deutlich bessere Zahlen im nächsten Quartal|überraschend starke Quartalszahlen]|Ein Gegenargument zur Einstufung von {firma} wäre [ein klarer Gewinnsprung|ein deutlich besseres Quartal]|Für eine bessere Note bräuchte {firma} [deutlich bessere Zahlen im nächsten Quartal|überraschend starke Quartalszahlen|einen klaren Gewinnsprung]] – [zumal|gerade weil|während] die Branche {branche} <derzeit> als {stimmungBranche} [gilt|eingeschätzt wird].'] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'an'); const f = d.one(FIRMEN); const up = d.r() < 0.5;
      const pairs = up ? [['Verkaufen', 'Halten'], ['Halten', 'Kaufen'], ['Verkaufen', 'Kaufen']] : [['Kaufen', 'Halten'], ['Halten', 'Verkaufen'], ['Kaufen', 'Verkaufen']];
      const [vorher, neu] = d.one(pairs);
      return { haus: d.one(HAEUSER), firma: f.name, vorher, neu, kurs: eu(d.num(5, 400, 2)), kgv: pct(d.num(6, 30)).replace(' %', ''), branchenKgv: String(d.int(8, 25)), quartal: `Q${d.int(1, 4)}/2026`, abweichungZuletzt: sgn(d.num(-15, 15)),
        wachstum: pct(d.num(-3, 12)), branche: f.branche, stimmungBranche: d.one(['freundlich', 'gedrückt', 'ausgeglichen']), up, grund: d.one(up ? ['billig', 'ueber', 'wachstum'] : ['teuer', 'verfehlt', 'eingepreist']) };
    },
  },

  // ==================================================================== Hauptversammlung (5 offene Abschnitte, Ergebnis fest)
  mktHauptversammlung: {
    label: 'Hauptversammlung', llm: 'mktHauptversammlung', len: [200, 1800],
    check: { facts: (d) => J(d), forbid: [FORBID[1]] },
    vars(d, h) {
      const tops = (d.punkte ?? []).map((x) => `„${x.titel}“`);
      const a = person(h, 'aktionaer');
      return { tops, eins: tops.length === 1, top1: tops[0] ?? '', [`k1_${d.k1 ?? 'dividend'}`]: true, [`k2_${d.k2 ?? 'rat'}`]: true, a, club: 'Schutzgemeinschaft der Kleinanleger Wiboriens' };
    },
    rules: {
      ...DOKREGELN,
      text: ['<rede>\n\n<frageA>\n\n<antwortA>\n\n<frageB>\n\n<antwortB>'],
      anrede: ['Sehr geehrte Aktionärinnen und Aktionäre', 'Liebe Aktionärinnen und Aktionäre', 'Meine sehr geehrten Damen und Herren', 'Verehrte Anteilseignerinnen und Anteilseigner', 'Liebe Mitinhaberinnen und Mitinhaber'],
      rede: [
        '<anrede>, [heute geht es um|auf der Tagesordnung steht|zur Abstimmung kommt] [?eins:{top1}][?!eins:{tops|liste}] – [wir haben gute Gründe dafür|die Gründe erläutern wir gern|dahinter steht ein klarer Plan für {firma}|das bringt {firma} voran], [und wir bitten Sie um Zustimmung|und der Vorstand wirbt um Ihre Stimme|deshalb bitten wir um Ihr Ja|und wir hoffen auf eine breite Mehrheit].',
        '<anrede>, [?eins:ein Punkt liegt][?!eins:mehrere Punkte liegen] Ihnen heute vor, [?eins:{top1}][?!eins:{tops|liste}] – [aus Sicht des Vorstands|nach unserer Überzeugung|nach Auffassung von Vorstand und Aufsicht] [stärkt das {firma}|hilft das {firma} auf Dauer|ist das der richtige Schritt für {firma}|dient das allen Aktionären von {firma}].',
        '<anrede>, wir legen Ihnen heute [?eins:einen Punkt zur Abstimmung vor, {top1}][?!eins:{tops|liste} zur Abstimmung vor] – [wir sind überzeugt|der Vorstand ist überzeugt|wir halten es für richtig|wir sind sicher], dass dies [dem Unternehmen|der Firma|unserem Haus] {firma} [langfristig dient|auf Dauer nützt|guttut|hilft].',
        '<anrede>, [schön, dass Sie da sind|danke für Ihr Kommen|willkommen in der Stadthalle|willkommen zur Hauptversammlung von {firma}|willkommen bei {firma}] – [auf der Tagesordnung steht|zur Abstimmung steht|heute entscheiden Sie über] [?eins:{top1}][?!eins:{tops|liste}]. [Der Vorstand wirbt um Ihre Zustimmung|Wir bitten um Ihre Zustimmung|Wir hoffen auf Ihre Zustimmung], weil [es|das] {firma} [langfristig hilft|auf Dauer stärkt|voranbringt].',
      ],
      wer: ['für die {club}', 'von der {club}', 'im Namen der {club}', 'als Sprecherin der {club}', 'als Vertreter der {club}'],
      kritisch: ['Eine kritische Frage', 'Eine deutliche Frage', 'Eine unbequeme Frage', 'Klare Worte', 'Eine direkte Frage'],
      frageA: [
        { if: 'k1_pay', t: ['{a.name} <wer>: Warum soll der Vorstand mehr verdienen, während wir Aktionäre auf jeden Euro schauen?', '<kritisch> <wer>, {a.name}: [Wie rechtfertigen Sie|Wie begründen Sie|Wie erklären Sie] höhere Bezüge für den Vorstand, [wenn|während] die Aktionäre [sparen müssen|jeden Euro umdrehen]?'] },
        { if: 'k1_capital', t: ['{a.name} <wer>: Die Kapitalerhöhung verwässert unsere Anteile an {firma} – [warum jetzt|warum gerade jetzt|was zwingt Sie dazu]?', '<kritisch> <wer>, {a.name}: [Neue Aktien schmälern|Die Kapitalerhöhung schmälert|Frische Aktien verwässern] unseren Anteil – [warum gerade jetzt|was ist der Grund|wozu das Ganze]?'] },
        { if: 'k1_buyback', t: ['{a.name} <wer>: Warum kaufen Sie Aktien zurück, statt in das Geschäft zu investieren?', '<kritisch> <wer>, {a.name}: Ist [der Rückkauf eigener Aktien|ein Aktienrückkauf|der geplante Rückkauf] <wirklich> [die beste Verwendung des Geldes|klüger als Investitionen in das Geschäft|der richtige Weg]?'] },
        { if: 'k1_dividend', t: ['{a.name} <wer>: Ist die Sonderdividende ein Zeichen von Stärke oder fehlen Ideen für Investitionen?', '<kritisch> <wer>, {a.name}: [Schön für uns, aber|Sonderdividende hin oder her –|Bei allem Dank:] [fehlen dem Vorstand die Ideen|investieren Sie genug in die Zukunft|wo bleiben die Investitionen]?'] },
      ],
      chef: ['antwortet der Vorstandsvorsitz', 'sagt die Vorstandschefin', 'entgegnet der Vorstandschef', 'erwidert der Vorstand', 'so die Antwort vom Podium'],
      antwortA: [
        { if: 'k1_pay', t: ['Das neue Vergütungssystem knüpft einen größeren Teil an langfristige Ziele, <chef>; [gute Leute kosten Geld, aber nur gute Arbeit wird belohnt|bezahlt wird nur, was langfristig Wert schafft|wer die Ziele verfehlt, verdient weniger][ – auch bei {firma}|, das gilt für den ganzen Vorstand|].', '[Mehr als die Hälfte|Ein großer Teil|Der größere Teil] der Vergütung [bei {firma}|im Vorstand|der Vorstände] hängt künftig an langfristigen Zielen – [wer sie verfehlt, verdient weniger|Leistung wird belohnt, Fehlschläge nicht|das ist fair für beide Seiten], <chef>.'] },
        { if: 'k1_capital', t: ['[Wir brauchen den Spielraum für Investitionen|{firma} braucht Spielraum für Investitionen|Ohne frisches Kapital kann {firma} nicht investieren], <chef>; [wer mitzieht, behält seinen Anteil|Bezugsrechte schützen Ihren Anteil|Ihr Bezugsrecht sichert Ihren Anteil]; der Preis der neuen Aktien orientiert sich am Markt.', '[Das Geld fließt in Investitionen|Mit dem Geld finanziert {firma} Wachstum|Das Kapital ist für neue Projekte], und [über Bezugsrechte|mit dem Bezugsrecht|mit Ihren Bezugsrechten] können Sie Ihren Anteil [halten|sichern|behalten], <chef>.'] },
        { if: 'k1_buyback', t: ['Beides schließt sich nicht aus, <chef>: [Die Ermächtigung ist ein Werkzeug|Der Rückkauf ist eine Möglichkeit|Die Erlaubnis zum Rückkauf ist eine Option], [das|die] {firma} nur [nutzt|einsetzt|zieht], wenn [genug Mittel übrig sind|das Geschäft versorgt ist|nach den Investitionen Geld bleibt].', '[Wir investieren zuerst|Investitionen haben Vorrang|Das Geschäft geht vor]; [zurückgekauft wird nur|Rückkäufe gibt es nur|ein Rückkauf kommt nur infrage], wenn danach [Mittel übrig sind|genug Geld bleibt|Spielraum besteht], <chef>.'] },
        { if: 'k1_dividend', t: ['Wir schütten aus, was [wir|{firma}] für das laufende Geschäft nicht [brauchen|braucht], <chef> – [die laufenden Investitionen sind davon nicht berührt|an den Investitionen sparen wir dafür nicht|kein Projekt muss dafür warten].', '[Ausgeschüttet wird nur|Die Sonderdividende kommt nur aus dem Geld|Verteilt wird nur], was das Geschäft nicht braucht; [Investitionen kürzen wir dafür nicht|an den Investitionen ändert das nichts|alle Projekte laufen weiter], <chef>.'] },
      ],
      frageB: [
        { if: 'k2_pay', t: ['<saal> <fragtnach>: <prax> [will wissen, warum der Vorstand mehr bekommen soll|fragt, woher die höhere Vergütung kommt|zweifelt an der neuen Vergütung].'] },
        { if: 'k2_capital', t: ['<saal> <fragtnach>: <prax> [will wissen, warum die Firma frisches Kapital braucht|fragt, ob die Kapitalerhöhung wirklich sein muss|sorgt sich um die Verwässerung].'] },
        { if: 'k2_buyback', t: ['<saal> <fragtnach>: <prax> [will wissen, was der Rückkauf bringt|fragt, warum zurückgekauft statt investiert wird|zweifelt am Rückkauf].'] },
        { if: 'k2_dividend', t: ['<saal> <fragtnach>: <prax> [will wissen, ob die Sonderdividende wiederkommt|fragt, ob die Sonderzahlung nachhaltig ist|freut sich, fragt aber nach der Zukunft].'] },
        { if: 'k2_rat', t: ['<saal> <fragtnach>: <prax> [will wissen, was der Vorstand zur Stellungnahme der {berater} sagt|fragt nach der Haltung zur {berater}|verweist auf die Einschätzung der {berater}].'] },
      ],
      antwortB: [
        { if: 'k2_pay', t: ['Gute Arbeit [soll|muss] sich lohnen, schlechte nicht, <chef> – [genau das regle das neue System|daran messe sich die Vergütung|so sei das System gebaut][ bei {firma}|, auch künftig|].', 'Langfristige Ziele [bestimmen|entscheiden über] den größten Teil der Bezüge, <chef>; [kurzfristige Erfolge zählten weniger|wer verfehle, bekomme weniger|Glück allein werde nicht bezahlt][ bei {firma}|].', '[Die Vergütung folgt langfristigen Zielen|Bezahlt wird für dauerhafte Ergebnisse|Die Bezüge hängen an langfristigen Zielen], <chef> – [ohne gute Leute keine guten Zahlen|gute Führung habe ihren Preis|wer liefere, werde bezahlt][ bei {firma}|, auch bei {firma}|].'] },
        { if: 'k2_capital', t: ['Ohne frisches Geld [ginge|liefe] das Wachstum von {firma} [langsamer|nur halb so schnell|mühsamer], <chef>; [mit dem Bezugsrecht bleibe Ihr Anteil erhalten|wer mitziehe, behalte seinen Anteil|Bezugsrechte schützten vor Verwässerung].', '[Neue Projekte|Neue Anlagen|Größere Vorhaben] [brauchen|kosten] Kapital, <chef> – [Bezugsrechte schützten Ihren Anteil|Ihr Anteil bleibe mit dem Bezugsrecht gesichert|wer mitziehe, verliere nichts][, <auch>|].', '[Wir investieren in neue Anlagen|Wir wollen wachsen|Wir bauen das Geschäft aus] und [brauchen dafür Spielraum|finanzieren das solide|wollen dafür nicht zu viele Schulden], <chef>; [Ihr Bezugsrecht schütze Ihren Anteil|wer mitziehe, werde nicht verwässert|mit den Bezugsrechten bleibe Ihr Anteil an {firma} erhalten][, <auch>|].'] },
        { if: 'k2_buyback', t: ['Erst das Geschäft, dann der Rückkauf, <chef> – [so sei die Reihenfolge|daran ändere die Ermächtigung nichts|so halte es {firma} seit Jahren][, und so bleibe es|].', 'Zurückgekauft werde nur, wenn [Geld übrig sei|nach den Investitionen etwas bleibe|die Kasse es hergebe], <chef>; [Investitionen gingen vor|das Geschäft habe Vorrang|kein Projekt müsse warten].', '[Der Rückkauf ist eine Option|Die Ermächtigung ist ein Werkzeug|Der Rückkauf ist eine Möglichkeit], [keine Pflicht|kein Muss|kein Automatismus], <chef> – [Investitionen gingen vor|zuerst komme das Geschäft|das Geschäft von {firma} habe Vorrang][ und bleibe es|, wie immer|].'] },
        { if: 'k2_dividend', t: ['Verlässlich bleibe die reguläre Dividende, <chef> – [die Sonderzahlung sei eine Ausnahme|eine Sonderzahlung gebe es nur bei Überschüssen|mehr könne man nicht versprechen][, <auch>|].', 'Nur wenn Mittel übrig seien, gebe es eine Sonderzahlung, <chef>; [Maßstab bleibe die normale Dividende|darauf könne man nicht jedes Jahr bauen|planbar sei die reguläre Ausschüttung von {firma}].', '[Eine Sonderdividende ist|Sonderzahlungen sind|Eine Sonderausschüttung ist] [die Ausnahme|kein Dauerzustand|etwas Besonderes], <chef> – [sie komme nur, wenn Mittel übrig seien|die normale Dividende bleibe der Maßstab|verlässlich sei die reguläre Dividende von {firma}][, <auch>|].'] },
        { if: 'k2_rat', t: ['Die Stellungnahme der {berater} [kennen wir|haben wir gelesen|haben wir genau studiert], <chef>; [unsere Gründe stehen in der Einladung|wir haben jeden Punkt begründet|die Begründung liegt Ihnen vor] – [entscheiden müssten am Ende Sie|das letzte Wort hätten die Aktionäre von {firma}|abstimmen werde die Versammlung][, wie immer|, und das sei gut so|].', '[Unterschiedliche Sichtweisen|Abweichende Meinungen|Andere Einschätzungen] gehören dazu, <chef> – [wir haben unsere Vorschläge begründet|die Begründung liegt Ihnen vor|unsere Argumente kennen Sie]; [abstimmen müssten Sie|entscheiden werde die Versammlung|das Votum liege bei Ihnen][ als Eigentümer von {firma}|].', 'Wir nehmen [die Stellungnahme|die Einschätzung|die Hinweise] ernst und haben unsere Vorschläge [ausführlich|sorgfältig|genau] begründet, <chef> – [entscheiden müssten am Ende Sie|die Entscheidung liege bei Ihnen|das letzte Wort hätten die Aktionäre von {firma}][, wie immer|, und das sei gut so|].'] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'agm'); const f = d.one(FIRMEN);
      const T = { pay: 'Vergütungssystem des Vorstands', capital: 'Kapitalerhöhung', buyback: 'Ermächtigung zum Aktienrückkauf', dividend: 'Sonderdividende' };
      const ks = d.some(Object.keys(T), d.int(1, 3));
      const punkte = ks.map((k) => ({ titel: T[k], ergebnis: d.r() < 0.7 ? 'angenommen' : 'abgelehnt', zustimmung: pct(d.num(30, 98)), empfehlung: d.r() < 0.6 ? 'Zustimmung' : 'Ablehnung' }));
      return { firma: f.name, kuerzel: f.symbol, berater: 'Stimmrechtsberatung Brennecke & Oltrup', punkte, gegenDieEmpfehlung: d.int(0, 1), k1: ks[0], k2: ks[1] ?? null };
    },
  },

  // ==================================================================== Konzernereignis (2 Abschnitte)
  mktKonzern: {
    label: 'Konzernereignis: Mitteilung und Einordnung', llm: 'mktKonzern', len: [120, 1100],
    // die Meldung steht wörtlich im Text („sucht Wachstum durch Zukauf“): Wortlaut der Firma, keine Empfehlung des Bestands
    check: { facts: (d) => J(d), forbid: FORBID, zitat: (d) => [d.meldung] },
    vars: (d) => ({ meld: String(d.meldung ?? '').replace(/[.\s]+$/, ''), wer: d.issuer ?? d.firma, doppelt: !!(d.issuer ?? d.firma) && String(d.meldung ?? '').startsWith(d.issuer ?? d.firma), [`k_${d.kind}`]: true, auf: !!d.aufschlag, zus: d.art === 'Zusammenlegung' }),
    rules: {
      ...DOKREGELN,
      text: ['<mitteilung>\n\n<einordnung>'],
      schrittwort: ['ein wichtiger Schritt', 'ein entscheidender Schritt', 'ein großer Schritt', 'ein Meilenstein', 'ein logischer Schritt', 'eine klare Weichenstellung'],
      entwicklung: ['für die weitere Entwicklung des Unternehmens', 'für die Zukunft der Firma', 'für das Wachstum der nächsten Jahre', 'für die Aktionäre und die Belegschaft', 'für die Strategie des Hauses'],
      mitteilung: [
        { if: '!doppelt', t: [
          '{wer} teilt mit: {meld}; <vorstandK> sieht darin <schrittwort:akk> <entwicklung>.',
          '[In einer Mitteilung|Per Pflichtmitteilung|Am Morgen|Nach Börsenschluss|Am Vormittag] [gab|gibt] {wer} bekannt: {meld} – <vorstandK> spricht von <schrittwort:dat> <entwicklung>.',
          '{wer} [meldet|verkündet|bestätigt]: {meld}; [es sei|das sei] <schrittwort> <entwicklung>, [heißt es|so die Mitteilung|teilt die Pressestelle mit|sagt <vorstandK>].',
        ] },
        // Meldung beginnt schon mit dem Firmennamen: kein „X meldet: X …“
        { if: 'doppelt', t: [
          '[Pflichtmitteilung|Neu aus dem Unternehmen|Frisch gemeldet|Offiziell mitgeteilt]: {meld}; <vorstandK> sieht darin <schrittwort:akk> <entwicklung>.',
          '[In einer Mitteilung|Per Pflichtmitteilung|Am Morgen|Nach Börsenschluss|Am Vormittag] [kam die Nachricht|wurde es offiziell]: {meld} – <vorstandK> spricht von <schrittwort:dat> <entwicklung>.',
          '[Offiziell bestätigt|Jetzt amtlich|Neu gemeldet]: {meld}; [es sei|das sei] <schrittwort> <entwicklung>, [heißt es|so die Mitteilung|teilt die Pressestelle mit|sagt <vorstandK>].',
        ] },
      ],
      meint: ['ordnet ein', 'meint', 'kommentiert', 'schreibt', 'hält fest', 'erklärt'],
      ein: ['<redaktion> <meint>:', '[Zur Einordnung|Einordnung|Was das heißt|Unser Blick darauf|Kurz erklärt]:'],
      einordnung: [
        { if: 'k_takeover', t: ['<ein> Für die Aktionäre von {firma} liegt das Angebot [?auf:mit einem Aufschlag von {aufschlag} ]über dem letzten Kurs – [ob es gelingt, hängt von der Annahmequote und möglichen Auflagen ab|offen sind Annahmequote und mögliche Auflagen|entscheidend werden Annahmequote und Auflagen]; [Bieter zahlen oft einen Aufschlag, den ihr eigener Kurs zu spüren bekommt|der Aufschlag belastet häufig den Kurs des Bieters|für den Bieter {partner} ist der Aufschlag eine Last].', '<ein> Das Angebot [von {partner}|des Bieters {partner}|] liegt [?auf:mit {aufschlag} ]über dem letzten Kurs von {firma} – [entscheidend wird die Annahmequote|offen sind Annahmequote und Auflagen|spannend wird die Annahmequote]; [Bieter spüren den Aufschlag oft im eigenen Kurs|für den Bieter ist der Aufschlag eine Last|der Bieter zahlt den Aufschlag nicht nebenbei].'] },
        { if: 'k_merger', t: ['<ein> Ein Aktientausch: Wer {firma} hält, wird bei Vollzug Aktionär von {partner}; [bis dahin müssen die Hauptversammlung und gegebenenfalls das Wettbewerbsamt zustimmen|zustimmen müssen noch Hauptversammlung und Wettbewerbsamt|noch fehlen die Zustimmung der Hauptversammlung und des Wettbewerbsamts] – [scheitert die Fusion, fällt der Aufschlag weg|platzt der Deal, ist der Aufschlag weg|ohne Vollzug kein Aufschlag].', '<ein> [Aus Aktien von {firma} werden|Wer {firma} hält, bekommt|Aktionäre von {firma} tauschen in] bei Vollzug Aktien von {partner} – [zustimmen müssen noch|offen sind noch|ausstehend sind] Hauptversammlung und Wettbewerbsamt; [platzt der Deal|scheitert die Fusion|kippt das Vorhaben], ist der Aufschlag weg.'] },
        { if: 'k_mergerDone', t: ['<ein> Mit dem Vollzug ist {partner} in {firma} aufgegangen – [für die Aktionäre zählt nun|jetzt zählt|nun kommt es darauf an|spannend wird], ob die [versprochenen|angekündigten|erhofften] [Vorteile|Einsparungen|Synergien] [in den nächsten Quartalen|bald|im kommenden Jahr] [sichtbar werden|in den Zahlen von {firma} auftauchen|bei {firma} ankommen].', '<ein> {partner} [gehört jetzt zu|ist jetzt Teil von|ist aufgegangen in] {firma}; [jetzt muss sich zeigen|die nächsten Quartale zeigen|bald wird sichtbar], ob [die versprochenen Vorteile kommen|die Fusion hält, was sie verspricht|sich der Zusammenschluss rechnet].'] },
        { if: 'k_spinoff', t: ['<ein> Aktionäre von {firma} bekommen die Aktien der neuen Gesellschaft ins Depot – [klarere Strukturen werden an der Börse oft honoriert|übersichtliche Konzerne kommen oft gut an|klare Strukturen gefallen der Börse oft], [die neue Firma muss sich aber erst bewähren|der Neuling muss aber erst liefern|bewähren muss sich die Abspaltung aber erst].', '<ein> [Die neuen Aktien landen|Die Aktien der Abspaltung landen|Neue Papiere kommen] [automatisch|ohne Zutun|von selbst] ins Depot der Aktionäre von {firma}; [klarere Strukturen gefallen der Börse oft|übersichtliche Konzerne kommen oft gut an|Fokus wird an der Börse oft belohnt], [bewähren muss sich die neue Firma aber erst|der Neuling muss aber erst liefern|der Beweis steht noch aus].'] },
        { if: 'k_split & !zus', t: ['<ein> Am Wert der Beteiligung ändert ein Split nichts – nur Stückzahl und Kurs je Aktie passen sich an; [ein niedrigerer Kurs je Aktie macht kleine Orders leichter|kleine Orders werden einfacher|für kleine Beträge wird es handlicher][ – gerade bei {firma}|, sagen Händler|].', '<ein> [Mehr Aktien, niedrigerer Kurs|Mehr Stücke zu kleinerem Preis|Mehr Stück, kleinerer Kurs] – der Wert [der Beteiligung|im Depot|des Anteils] bleibt gleich; [kleine Orders werden einfacher|für kleine Beträge wird es handlicher|das macht die Aktie greifbarer][ – für Anleger von {firma}|, gerade bei {firma}| für Neulinge bei {firma}].'] },
        { if: 'k_split & zus', t: ['<ein> Am Wert der Beteiligung ändert eine Zusammenlegung nichts – nur Stückzahl und Kurs je Aktie passen sich an; [Zusammenlegungen folgen meist auf lange Kursschwächen|oft steht eine lange Kursschwäche dahinter|meist geht eine lange Durststrecke voraus][ – so auch bei {firma}|, sagen Händler|].', '<ein> [Weniger Aktien, höherer Kurs|Weniger Stücke zu höherem Preis|Weniger Stück, höherer Kurs] – der Wert [der Beteiligung|im Depot|des Anteils] bleibt gleich; [solche Schritte folgen meist auf lange Schwächephasen|oft steht eine lange Kursschwäche dahinter|ein Zeichen für schwierige Jahre][ bei {firma}|, sagen Händler|].'] },
        { if: '!k_takeover & !k_merger & !k_mergerDone & !k_spinoff & !k_split', t: ['<redaktion> gibt die Meldung [ohne eigene Bewertung|unkommentiert|ohne Einordnung] wieder.'] },
      ],
    },
    beispiel(i) {
      const d = dice(i, 'corp'); const [a, b] = d.some(FIRMEN, 2); const kind = d.one(['takeover', 'merger', 'mergerDone', 'spinoff', 'split']);
      const art = kind === 'split' ? d.one(['Aktiensplit', 'Zusammenlegung']) : { takeover: 'Übernahmeangebot', merger: 'Fusion', mergerDone: 'Fusion vollzogen', spinoff: 'Abspaltung' }[kind];
      const meld = { takeover: `${b.name} bietet für alle Aktien von ${a.name}`, merger: `${a.name} und ${b.name} wollen fusionieren`, mergerDone: `Die Fusion von ${a.name} und ${b.name} ist vollzogen`, spinoff: `${a.name} spaltet einen Geschäftsbereich ab`, split: `${a.name} ändert die Zahl der Aktien` }[kind];
      return { art, meldung: `${meld}.`, firma: a.name, ...(kind.startsWith('merger') || kind === 'takeover' ? { partner: b.name } : {}), ...(kind === 'takeover' && d.r() < 0.7 ? { aufschlag: pct(d.int(10, 45), 0) } : {}), branche: a.branche, kind, issuer: kind === 'takeover' ? b.name : a.name };
    },
  },

  // ==================================================================== Rohstoff- und Energiebericht (2–4 Abschnitte)
  mktRohstoffe: {
    label: 'Rohstoff- und Energiebericht der Woche', llm: 'mktRohstoffe', len: [100, 1600],
    check: { facts: (d) => J(d), forbid: FORBID },
    /** Schlusskurse der Rohstoffe aus dem Spielstand (Tageskerzen) */
    reihen: (g) => Object.fromEntries(['OEL', 'GAS', 'WEIZ', 'WIBC'].map((s) => [s, (g.stocks?.get(s)?.candles ?? []).slice(-60).map((c) => c.c)]).filter(([, r]) => r.length >= 5)),
    vars(d) {
      const fk = (s) => {
        const f = d.reihen?.[s]?.length >= 5 ? reihenFakten(d.reihen[s]) : null;
        return f && (f.hochTage >= 8 || f.tiefTage >= 8 || Math.abs(f.serie) >= 4) ? f : null;
      };
      // Wer den Preis zu spüren bekommt (Nominativ, Dativ) – für den zweiten Satz über den Spitzenreiter der Woche
      const WER = { OEL: ['Fluglinien und Logistiker', 'Fluglinien und Logistikern', 'Kerosin und Diesel'], GAS: ['Versorger und Industrie', 'Versorgern und Industrie', 'Wärme und Strom'],
        WEIZ: ['Mühlen und Bäcker', 'Mühlen und Bäckern', 'Mehl und Brot'], WIBC: ['Krypto-Anleger', 'Krypto-Anlegern', 'das Krypto-Depot'] };
      const it = (s) => (d[s] && Number.isFinite(d.chg?.[s]) ? { ...d[s], betrag: String(d[s].woche ?? '').replace(/^[+−-]\s*/, ''), up: d.chg[s] > 2, down: d.chg[s] < -2, flat: Math.abs(d.chg[s]) <= 2, f: fk(s), wer: WER[s][0], werDat: WER[s][1], was: WER[s][2] } : null);
      // größte Bewegung unter den Rohstoffen; der WiboCoin (Kryptowährung) führt den Bericht nur an, wenn kein Rohstoff dabei ist
      const syms = ['OEL', 'GAS', 'WEIZ'].filter((s) => d[s] && Number.isFinite(d.chg?.[s]));
      const topSym = syms.sort((a, b) => Math.abs(d.chg[b]) - Math.abs(d.chg[a]))[0] ?? (d.WIBC && Number.isFinite(d.chg?.WIBC) ? 'WIBC' : null);
      // der Spitzenreiter steht schon im Überblick: sein eigener Satz weiter unten nennt die Zahlen nicht noch einmal (top: true)
      const mark = (x, s) => (x && s === topSym ? { ...x, top: true } : x);
      return { oel: mark(it('OEL'), 'OEL'), gas: mark(it('GAS'), 'GAS'), weiz: mark(it('WEIZ'), 'WEIZ'), coin: mark(it('WIBC'), 'WIBC'), top: topSym ? { ...d[topSym], up: d.chg[topSym] >= 0, roh: topSym !== 'WIBC', betrag: String(d[topSym].woche ?? '').replace(/^[+−-]\s*/, '') } : null, ow: !!(d.OEL || d.WEIZ), news: d.meldungen?.[0] ?? null, ow2: !!(d.OEL && d.WEIZ) };
    },
    rules: {
      ...DOKREGELN,
      text: [
        '<ueberblick>\n\n<energie>[?ow:\n\n<oelweizen>][?coin & !coin.top:\n\n<coinsatz>][?coin.f:[?50: <rohfakt@coin>]]',
        // Kontext: Rückbezug auf Energiemeldungen, Haltung und Bildwelt des Rohstoffreporters
        { if: 'kx.autor | kx.bezug', w: 2, t: '<ueberblick>[?kx.bezug: <kx_bezug>]\n\n<energie>[?ow:\n\n<oelweizen>][?coin & !coin.top:\n\n<coinsatz>][?coin.f:[?50: <rohfakt@coin>]][?kx.autor:\n\n<kx_haltung>]' },
      ],
      ueberblick: [
        { if: 'top & top.up', t: [
          '[Teurer wurde vor allem|Kräftig zugelegt hat|Nach oben ging es vor allem für|Den größten Sprung machte] {top.name}: {top.woche} <woche>[, [Schluss|zuletzt|am Ende] bei {top.preis}| auf {top.preis}][?news:; [im Hintergrund stand|dazu passte|Händler verwiesen auf] die Meldung {news|zitat}].',
          '{top.name} [führt die Liste der Woche an|steht ganz oben im Wochenvergleich|setzt sich <woche> an die Spitze]: [ein Plus von|ein Aufschlag von] {top.betrag} [auf|bis] {top.preis}[?news: – [für Gesprächsstoff sorgte|viel diskutiert wurde] die Meldung {news|zitat}].',
        ] },
        { if: 'top & !top.up', t: [
          '[Günstiger wurde vor allem|Deutlich nachgegeben hat|Abwärts ging es vor allem für|Den stärksten Rückgang verzeichnete] {top.name}: {top.woche} <woche>[, [Schluss|zuletzt|am Ende] bei {top.preis}| auf {top.preis}][?news:; [im Hintergrund stand|dazu passte|Händler verwiesen auf] die Meldung {news|zitat}].',
          '{top.name} [führt die Verliererliste der Woche an|steht im Wochenvergleich ganz unten|rutscht <woche> ans Ende der Liste]: [ein Minus von|ein Abschlag von] {top.betrag} [auf|bis] {top.preis}[?news: – [für Gesprächsstoff sorgte|viel diskutiert wurde] die Meldung {news|zitat}].',
        ] },
        { if: 'top', t: ['Die [stärkste|größte|auffälligste] Bewegung <woche> zeigte {top.name}: {top.woche} auf {top.preis}[?news:; [für Gesprächsstoff sorgte|Gesprächsthema war|viel diskutiert wurde|auf dem Parkett sprach man über|Händler beschäftigte] [<woche>|vor allem|außerdem] die Meldung {news|zitat}].', '[Am meisten bewegte sich|Herausragend war|Im Mittelpunkt stand|Vorn im Bericht steht] <woche> {top.name} mit {top.woche}, <zuletzt> [bei|zu] {top.preis}[?news: – [Gesprächsthema war|viel diskutiert wurde|für Gesprächsstoff sorgte|Händler beschäftigte] [<woche>|vor allem|außerdem] die Meldung {news|zitat}].', '[?top.roh:[Wer auf die Rohstoffe schaut, sieht vor allem {top.name}|Beim Blick auf die Rohstoffe fällt sofort {top.name} auf|Auf dem Rohstoffzettel sticht {top.name} heraus|Wer den Rohstoffzettel liest, bemerkt zuerst {top.name}]][?!top.roh:[Ohne frische Rohstoffkurse richtet sich der Blick auf {top.name}|Mangels Rohstoffkursen steht {top.name} vorn]]: {top.woche} <woche>, Schluss bei {top.preis}[?news:; [daneben beschäftigte die Händler|hinzu kam|für Gesprächsstoff sorgte] [<woche>|vor allem|außerdem] die Meldung {news|zitat}].'] },
        { if: '!top', t: ['[Eine [ruhige|unaufgeregte|ereignisarme|stille] Woche an den Rohstoffmärkten|An den Rohstoffmärkten war es <woche> [ruhig|still|unaufgeregt]][; große Ausschläge blieben aus|; nennenswerte Bewegungen fehlten|, <rohZus>|].'] },
      ],
      lagewort: ['die Lage gilt als {strom.lage}', 'die Versorgung gilt als {strom.lage}', 'die Netzbetreiber nennen die Lage {strom.lage}', 'die Lage beschreiben Händler als {strom.lage}', 'die Stromlage ist {strom.lage}', 'die Netze melden eine {strom.lage}e Lage', 'im Stromnetz ist die Lage {strom.lage}', 'die Stromversorgung wirkt {strom.lage}', 'für die Versorger ist die Lage {strom.lage}', 'beim Netzbetreiber heißt die Lage {strom.lage}'],
      indexwort: ['Der Energieindex Wiborien steht bei {strom.energieindex}', 'Der Energieindex Wiborien liegt bei {strom.energieindex}', 'Beim Energieindex Wiborien stehen {strom.energieindex} Punkte', 'Der Energieindex Wiborien zeigt {strom.energieindex}', 'Auf {strom.energieindex} steht der Energieindex Wiborien', 'Der Energieindex Wiborien kommt <woche> auf {strom.energieindex} Punkte', 'Mit {strom.energieindex} Punkten schließt der Energieindex Wiborien <woche>', 'Für den Energieindex Wiborien weist die Übersicht {strom.energieindex} Punkte aus', 'Der Energieindex Wiborien, Maßstab für Strom und Wärme, steht bei {strom.energieindex}', 'Zum Wochenschluss meldet der Energieindex Wiborien {strom.energieindex} Punkte'],
      stromwort: ['Strom kostete <zuletzt> {strom.strompreis}', 'die Megawattstunde Strom kostete <zuletzt> {strom.strompreis}', 'für Strom wurden <zuletzt> {strom.strompreis} fällig', 'Strom wurde <zuletzt> zu {strom.strompreis} gehandelt', 'der Strompreis lag <zuletzt> bei {strom.strompreis}'],
      energie: [
        '[?strom:<indexwort> – <lagewort>[, <rohZus>|]][?strom.strompreis:; <stromwort>][?strom:.][?!strom:[Aktuelle|Neue|Frische|Verlässliche] Stromdaten [liegen <woche> nicht vor|fehlen <woche>|gibt es <woche> nicht][ – der Energieindex folgt im nächsten Bericht|; der Netzbetreiber liefert später nach|, der Bericht bleibt beim Strom deshalb kurz|, die Übersicht wird ergänzt|].][?gas & !gas.top: <gassatz>][?gas.top: <topnach@gas>]',
      ],
      gassatz: [
        { if: 'gas.up', t: ['Erdgas [zog um {gas.betrag} an|verteuerte sich um {gas.betrag}|legte um {gas.betrag} zu] und <notiert_zuletzt> bei {gas.preis}[, <rohZus>|][ – Versorger und Industrie spüren das|].', '[Beim Erdgas|Am Gasmarkt|Für Erdgas] ging es <woche> [nach oben|aufwärts|bergauf] ({gas.woche}, [Schluss|zuletzt|Wochenschluss] {gas.preis})[, <rohZus>|].'] },
        { if: 'gas.down', t: ['Erdgas [gab um {gas.betrag} nach|verbilligte sich um {gas.betrag}|verlor {gas.betrag}] und <notiert_zuletzt> bei {gas.preis}[, <rohZus>|][ – Versorger und Industrie atmen auf|].', '[Beim Erdgas|Am Gasmarkt|Für Erdgas] ging es <woche> [nach unten|abwärts|bergab] ({gas.woche}, [Schluss|zuletzt|Wochenschluss] {gas.preis})[, <rohZus>|].'] },
        { if: 'gas.flat', t: ['Erdgas [bewegte sich nur wenig|schwankte nur leicht|veränderte sich nur leicht] <woche> ({gas.woche}) und <notiert_zuletzt> bei {gas.preis}[, <rohZus>|].', '[Beim Erdgas|Am Gasmarkt|Für Erdgas] [blieb es <ruhig>|tat sich wenig|war es <ruhig>] <woche> ({gas.woche}, [Schluss|zuletzt|Wochenschluss] {gas.preis})[, <rohZus>|].'] },
      ],
      oelweizen: ['[?oel & !oel.top:<oelsatz>][?oel.top:<topnach@oel>][?oel.f:[?60: <rohfakt@oel>]][?ow2: ][?weiz & !weiz.top:<weizsatz>][?weiz.top:<topnach@weiz>][?weiz.f:[?60: <rohfakt@weiz>]]'],
      // Spitzenreiter der Woche, zweite Erwähnung: Folgen statt Zahlen
      topnach: [
        { if: 'x.up', t: [
          '[Den Anstieg|Den Preissprung|Das Plus|Den Aufschlag] [spüren vor allem|merken zuerst|bekommen vor allem|zahlen am Ende] {x.wer}[, <rohZus>|, <topaus>|].',
          '[Bei {x.werDat}|Für {x.wer}] [ist|wird] der teurere Einkauf [das Thema der Woche|ein Thema in den Planungen|schon Gesprächsstoff|zur Rechenaufgabe][, <rohZus>|, <topaus>|].',
          '{x.wer} [rechnen deshalb neu|kalkulieren schon neu|schauen genau auf die nächsten Tage|prüfen ihre Einkaufspläne][, <rohZus>|, <topaus>|].',
          '[Teurer werden damit auch|Das schlägt durch auf|Mittelbar betrifft das] {x.was}[ – {x.wer} [rechnen nach|merken es zuerst]|][, <topaus>|].',
          '[Ob der Anstieg hält|Ob das Plus Bestand hat|Wie lange der höhere Preis bleibt], [beschäftigt vor allem {x.wer}|ist die Frage für {x.wer}|wollen {x.wer} bald wissen][, <topaus>|].',
        ] },
        { if: 'x.down', t: [
          '[Den Rückgang|Den Preisrutsch|Das Minus|Den Abschlag] [spüren vor allem|merken zuerst|begrüßen vor allem|nehmen gern mit] {x.wer}[, <rohZus>|, <topaus>|].',
          '[Bei {x.werDat}|Für {x.wer}] ist der günstigere Einkauf [eine willkommene Entlastung|ein Lichtblick der Woche|eine gute Nachricht|ein kleiner Vorteil][, <rohZus>|, <topaus>|].',
          '{x.wer} [atmen etwas auf|rechnen mit Entlastung|hoffen, dass es so bleibt|planen wieder etwas freier][, <rohZus>|, <topaus>|].',
          '[Günstiger werden damit auch|Das entlastet mittelbar|Spürbar wird das bei] {x.was}[ – {x.wer} [freut das|merken es zuerst]|][, <topaus>|].',
          '[Ob der Rückgang hält|Ob das Minus Bestand hat|Wie lange der niedrigere Preis bleibt], [beschäftigt vor allem {x.wer}|ist die Frage für {x.wer}|wollen {x.wer} bald wissen][, <topaus>|].',
        ] },
        { if: 'x.flat', t: [
          '{x.wer} [können entspannt planen|rechnen mit stabilen Preisen|haben eine ruhige Woche hinter sich|bleiben gelassen][, <rohZus>|, <topaus>|].',
          '[Bei {x.werDat}|Für {x.wer}] [bleibt es ruhig|ändert sich wenig|gibt es keinen Grund zur Eile][, <rohZus>|, <topaus>|].',
        ] },
      ],
      topaus: ['zumindest bis zum nächsten Bericht', 'auch wenn eine Woche noch keinen Trend macht', 'solange der Preis nicht wieder dreht', 'so der Eindruck am Terminmarkt',
        'und das nicht zum ersten Mal in diesem Jahr', 'mit Blick auf die kommenden Wochen', 'wobei Wochenwerte oft schwanken'],
      rf_vor: [{ w: 2, t: '' }, 'Damit gilt:', 'Unterm Strich:', 'Zum Wochenschluss heißt das:', 'Ein Blick in die Kursreihe zeigt:', 'Für die Statistik:', 'Bemerkenswert:', 'Auffällig:'],
      rf_nach: [{ w: 2, t: '' }, ', <rohZus>', ' – ein Wert, den der Handel genau beobachtet', ' – das fällt in der Statistik auf', ' – eine Marke, über die am Terminmarkt gesprochen wird', ' – so steht es in den Kurslisten'],
      // Zahlen erzählen aus der Kursreihe (Schlusskurse der Handelstage): Hoch/Tief seit …, Serie
      rohfakt: ['<rf_vor> <rohfakt1><rf_nach>.'],
      rohfakt1: [
        { if: 'x.f.hochTage>=8', t: ['[so teuer war {x.name} zuletzt vor {x.f.hochTage|tage}|{x.name} kostet so viel wie seit {x.f.hochTage|tage} nicht mehr|für {x.name} ist das der höchste Preis seit {x.f.hochTage|tage}|einen höheren Preis für {x.name} gab es zuletzt vor {x.f.hochTage|tage}|{x.name} steht so hoch wie seit {x.f.hochTage|tage} nicht]'] },
        { if: 'x.f.tiefTage>=8', t: ['[so günstig war {x.name} zuletzt vor {x.f.tiefTage|tage}|{x.name} kostet so wenig wie seit {x.f.tiefTage|tage} nicht mehr|für {x.name} ist das der niedrigste Preis seit {x.f.tiefTage|tage}|einen tieferen Preis für {x.name} gab es zuletzt vor {x.f.tiefTage|tage}|{x.name} steht so tief wie seit {x.f.tiefTage|tage} nicht]'] },
        { if: 'x.f.serie>=4 & x.f.hochTage<8', t: ['{x.name} [legte zum {x.f.serie|ordnung} Mal in Folge zu|stieg den {x.f.serie|ordnung} Handelstag in Folge|schloss zum {x.f.serie|ordnung} Mal hintereinander höher]'] },
        { if: 'x.f.serie<=-4 & x.f.tiefTage<8', t: ['{x.name} [gab zum {x.f.serie|abs|ordnung} Mal in Folge nach|fiel den {x.f.serie|abs|ordnung} Handelstag in Folge|schloss zum {x.f.serie|abs|ordnung} Mal hintereinander tiefer]'] },
      ],
      rohZus: ['wie Händler berichten', 'so die Händler', 'meldet der Handel', 'heißt es am Terminmarkt', 'nach Angaben aus dem Handel', 'wie es auf dem Parkett heißt'],
      oelsatz: [
        { if: 'oel.up', t: ['Rohöl [zog um {oel.betrag} an|stieg um {oel.betrag}|legte um {oel.betrag} zu] und <notiert_zuletzt> bei {oel.preis}[, <rohZus>|].', '[Rohöl verteuerte sich|Rohöl wurde teurer|Beim Rohöl ging es aufwärts|Am Ölmarkt zogen die Preise an] <woche> ({oel.woche}, [zuletzt|Schluss|Wochenschluss] {oel.preis})[, <rohZus>|][ – ein Thema für Raffinerien und Fluglinien| – Logistiker rechnen nach| – Chemiefirmen spüren das|].'] },
        { if: 'oel.down', t: ['Rohöl [gab um {oel.betrag} nach|fiel um {oel.betrag}|verlor {oel.betrag}] und <notiert_zuletzt> bei {oel.preis}[, <rohZus>|].', '[Rohöl verbilligte sich|Rohöl wurde günstiger|Beim Rohöl ging es abwärts|Am Ölmarkt gaben die Preise nach] <woche> ({oel.woche}, [zuletzt|Schluss|Wochenschluss] {oel.preis})[, <rohZus>|][ – Fluglinien und Logistiker atmen auf| – ein Thema für Raffinerien| – Chemiefirmen spüren das|].'] },
        { if: 'oel.flat', t: ['Rohöl [bewegte sich nur wenig|schwankte nur leicht|veränderte sich nur leicht] <woche> ({oel.woche}) und <notiert_zuletzt> bei {oel.preis}[, <rohZus>|].', '[Beim Rohöl|Am Ölmarkt|Für Rohöl] [blieb es <ruhig>|tat sich wenig|war es <ruhig>] <woche> ({oel.woche}, [zuletzt|Schluss|Wochenschluss] {oel.preis})[, <rohZus>|].'] },
      ],
      weizsatz: [
        { if: 'weiz.up', t: ['Weizen [zog um {weiz.betrag} an|stieg um {weiz.betrag}|legte um {weiz.betrag} zu] [auf|und kostet nun|und steht bei] {weiz.preis} je Tonne[ <woche>|][, wie Händler berichten|; die Ernte bestimmt den Takt|, ein Thema für Mühlen und Bäcker|].', '[Weizen verteuerte sich|Weizen wurde teurer|Beim Weizen ging es aufwärts|Am Getreidemarkt zogen die Preise an] <woche>: {weiz.preis} je Tonne ({weiz.woche})[ – Mühlen und Bäcker spüren das|; die Ernte bestimmt den Takt|, wie Händler berichten|, ein Thema für Lebensmittelfirmen|].'] },
        { if: 'weiz.down', t: ['Weizen [gab um {weiz.betrag} nach|fiel um {weiz.betrag}|verlor {weiz.betrag}] [auf|und kostet nun|und steht bei] {weiz.preis} je Tonne[ <woche>|][, wie Händler berichten|; die Ernte bestimmt den Takt|, ein Thema für Mühlen und Bäcker|].', '[Weizen verbilligte sich|Weizen wurde günstiger|Beim Weizen ging es abwärts|Am Getreidemarkt gaben die Preise nach] <woche>: {weiz.preis} je Tonne ({weiz.woche})[ – Mühlen und Bäcker atmen auf|; die Ernte bestimmt den Takt|, wie Händler berichten|, ein Thema für Lebensmittelfirmen|].'] },
        { if: 'weiz.flat', t: ['Weizen [bewegte sich nur wenig|schwankte nur leicht|veränderte sich nur leicht] <woche> ({weiz.woche}) und [kostet|steht bei|notiert bei] {weiz.preis} je Tonne[, wie Händler berichten|; die Ernte bestimmt den Takt|, ein ruhiger Markt|].', '[Beim Weizen|Am Getreidemarkt|Für Weizen] [blieb es <ruhig>|tat sich wenig|war es <ruhig>] <woche>: {weiz.preis} je Tonne ({weiz.woche})[, wie Händler berichten|; die Ernte bestimmt den Takt|].'] },
      ],
      coinwer: ['Der WiboCoin, der als einziger Wert rund um die Uhr gehandelt wird,', 'Der WiboCoin, der auch nachts und am Wochenende handelt,', 'Der WiboCoin, für den es keinen Handelsschluss gibt,', 'Der WiboCoin als Wert ohne Börsenschluss', 'Der rund um die Uhr gehandelte WiboCoin'],
      coinsatz: [
        '<coinwer> [?coin.up:[legte um {coin.betrag} zu|stieg um {coin.betrag}|zog um {coin.betrag} an]][?coin.down:[gab um {coin.betrag} nach|fiel um {coin.betrag}|verlor {coin.betrag}]][?coin.flat:[bewegte sich nur wenig|schwankte nur leicht|veränderte sich nur leicht] ({coin.woche})] und <notiert_zuletzt> bei {coin.preis}[, <rohZus>|].',
        '[Beim WiboCoin|Im Kryptohandel|Bei der Kryptowährung WiboCoin] [ging es|lief es] [?coin.up:[nach oben|aufwärts|bergauf]][?coin.down:[nach unten|abwärts|bergab]][?coin.flat:[seitwärts|kaum voran|ruhig]]: {coin.woche} <woche>, <zuletzt> {coin.preis}[ – <rohZus>|][, auch nachts und am Wochenende|].',
      ],
    },
    beispiel: mitKontext('mktRohstoffe', (i) => {
      const d = dice(i, 'com'); const out = { chg: {} };
      for (const [s, name] of [['OEL', 'Rohöl'], ['GAS', 'Erdgas'], ['WEIZ', 'Weizen'], ['WIBC', 'WiboCoin']]) {
        if (d.r() < 0.25) continue;
        const c = d.num(-9, 9); const p = d.num(5, 900, 2); out.chg[s] = c; out[s] = { name, preis: eu(p), woche: sgn(c) };
        if (d.r() < 0.7) (out.reihen ??= {})[s] = reiheBeispiel(d.r, p, c / 5, 30, 2);
      }
      if (d.r() < 0.7) out.strom = { energieindex: pct(d.num(60, 140)).replace(' %', ''), lage: d.one(['entspannt', 'angespannt', 'normal']), ...(d.r() < 0.6 ? { strompreis: `${pct(d.num(40, 300)).replace(' %', '')} €/MWh` } : {}) };
      if (d.r() < 0.4) out.meldungen = [d.one(['Wartungsarbeiten an der Pipeline Nordhafen', 'gute Ernteaussichten im Süden', 'ein Kälteeinbruch zum Wochenende'])];
      return out;
    }),
  },

  // ==================================================================== Bescheid der Börsenaufsicht (3 Abschnitte)
  mktAufsicht: {
    label: 'Bescheid der Börsenaufsicht', llm: 'mktAufsicht', len: [120, 1100],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ bussgeld: /Bußgeld/.test(d.massnahme ?? '') }),
    rules: {
      ...DOKREGELN,
      text: ['<sachverhalt>\n\n<ergebnis>\n\n<entscheidung>'],
      anlassK: ['Anlass war der Verdacht', 'im Raum stand der Verdacht', 'geprüft wurde der Verdacht', 'der Vorwurf lautete', 'den Anstoß gab der Verdacht'],
      anlass: ['Anlass war der Verdacht', 'Im Raum stand der Verdacht', 'Geprüft wurde der Verdacht', 'Ausgangspunkt war der Verdacht', 'Der Vorwurf lautete', 'Den Anstoß gab der Verdacht'],
      hinweis: ['nach Hinweisen aus der Handelsüberwachung', 'nach einer Meldung der Börse', 'auf Grundlage eigener Auswertungen', 'nach auffälligen Kursausschlägen', 'nach einer Routinekontrolle', 'nach Hinweisen anderer Marktteilnehmer'],
      sachverhalt: [
        'Die {behoerde} <pruefte> im Verfahren {aktenzeichen} [<hinweis> |]die <geschaefte> von {betroffen|dat} – <anlassK>: {verstoss}.',
        '[Im Verfahren|Unter dem Aktenzeichen|In der Sache] {aktenzeichen} <pruefte> die {behoerde} <hinweis> die <geschaefte> von {betroffen|dat} – <anlassK>: {verstoss}.',
        '<anlass> des Verfahrens {aktenzeichen}: {verstoss} – die {behoerde} <pruefte> [daraufhin|deshalb|in der Folge] <hinweis> die <geschaefte> von {betroffen|dat}.',
        '<hinweisG> <pruefte> die {behoerde} im Verfahren {aktenzeichen} die <geschaefte> von {betroffen|dat} – <anlassK>: {verstoss}.',
        'Gegenstand des Verfahrens {aktenzeichen} [sind|waren] die <geschaefte> von {betroffen|dat}; <anlassK>: {verstoss}. [Geführt|Bearbeitet] wird es von der {behoerde}.',
        '{verstoss} – [diesem Verdacht|diesem Vorwurf] ging die {behoerde} im Verfahren {aktenzeichen} nach und <pruefte> <hinweis> die <geschaefte> von {betroffen|dat}.',
        '[Ins Visier der Aufsicht geriet|Auf dem Prüftisch der Aufsicht lag|Geprüft wurde] {betroffen|nom}: Die {behoerde} <pruefte> im Verfahren {aktenzeichen} die <geschaefte> – <anlassK>: {verstoss}.',
        '[Aktenzeichen|Verfahren] {aktenzeichen}, [betroffen|im Fokus]: {betroffen|nom}. Die {behoerde} <pruefte> <hinweis> die <geschaefte> – <anlassK>: {verstoss}.',
      ],
      hinweisG: ['Nach Hinweisen aus der Handelsüberwachung', 'Nach einer Meldung der Börse', 'Auf Grundlage eigener Auswertungen', 'Nach auffälligen Kursausschlägen', 'Nach einer Routinekontrolle', 'Nach Hinweisen anderer Marktteilnehmer'],
      hinweisEnde: ['heißt es im Bescheid', 'so die Behörde', 'teilt die Pressestelle mit', 'steht im Bescheid', 'so der Wortlaut'],
      nach: ['Nach Auswertung', 'Nach Prüfung', 'Nach Abgleich', 'Nach Durchsicht', 'Nach Analyse'],
      ergebnis: [
        'Die [Auswertung|Analyse|Prüfung|Durchsicht] <handelsdaten> <bestaetigt> den Verdacht[ gegen {betroffen|akk}| im Verfahren {aktenzeichen}| auf {verstoss}|]; <massstabK> <zeitpunkt>.',
        '<nach> <handelsdaten> [[hat sich der Verdacht gegen {betroffen|akk} bestätigt|steht der Verstoß fest]|[gibt es keinen Zweifel mehr|ist der Fall klar][ im Verfahren {aktenzeichen}|]]; <massstabK> <zeitpunkt>.',
        '<massstab> <zeitpunkt>: [Gemessen daran|Im Vergleich dazu|Davon ausgehend] [bestätigte sich der Verdacht|stand der Verstoß fest|war der Befund eindeutig] [nach Auswertung|nach Prüfung|nach Abgleich|nach Durchsicht] <handelsdaten>[ im Fall {betroffen|gen}| im Verfahren {aktenzeichen}|].',
      ],
      entscheidung: [
        '<behoerdeSagt>[ gegen {betroffen|akk}| im Verfahren {aktenzeichen}|]: {massnahme}; <strenger>[, <hinweisEnde>|].',
        '[Entscheidung der {behoerde}|Ergebnis im Verfahren {aktenzeichen}|Folge für {betroffen|akk}|Am Ende des Verfahrens {aktenzeichen} steht]: {massnahme} – [die Behörde weist darauf hin|die Aufsicht betont|ausdrücklich gilt|die Aufsicht stellt klar]: <strenger>[, <hinweisEnde>|].',
        '[?bussgeld:[Als Sanktion|Zur Ahndung|Als Strafe] [verhängt|erlässt|beschließt] die {behoerde} [gegen {betroffen|akk}|im Verfahren {aktenzeichen}|in diesem Fall]: {massnahme}][?!bussgeld:[Die {behoerde} belässt es diesmal bei einer Maßnahme|Es bleibt diesmal bei einer Maßnahme|Die Aufsicht wählt die mildere Form]: {massnahme}] – <strenger>[, <hinweisEnde>|].',
      ],
    },
    beispiel(i) {
      const d = dice(i, 'baf'); const named = d.r() < 0.6; const f = d.one(FIRMEN);
      return { aktenzeichen: `WBF-${d.int(2025, 2027)}-${d.int(100, 999)}`, behoerde: 'Börsenaufsicht WiBaFin',
        verstoss: d.one(['Scheinaufträge zur Kursbeeinflussung', 'Handel mit Insiderwissen', 'Vermögensverschiebung über abgesprochene Geschäfte', 'Absprachen zwischen Konten', 'Geschäfte weit abseits des Marktpreises']),
        betroffen: named ? d.one([`${f.name}`, `Spieler ${d.int(10, 99)}`, 'der Fonds Hafenkapital']) : d.one(['ein Marktteilnehmer', 'ein Mitglied einer Gründergruppe']),
        massnahme: named ? `Bußgeld ${eu(d.int(500, 90000)).replace(',00', '')}` : 'Verwarnung' };
    },
  },
};

/** Datenmerkmale aus den Rohwerten (für mktai.js) */
export const lageVon = lage;
