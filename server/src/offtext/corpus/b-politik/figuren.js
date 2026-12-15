// Gebiet B – Figuren und Stimmen der Bevölkerung: Gruppen mit Fällen, Verbände, Berufe, Szenen, Forderungen und die
// Sprechweise jeder Gruppe (Zitate je Anlass und Stimmung). Reine Daten und Regeln; die Zwecke stehen in volk.js,
// politik.js und buehne.js.
//
// Sprechweise (bewusst unterschiedlich):
//   arbeit  direkt, aus Schicht und Betrieb, „bei uns im Werk“, „die Kollegen“
//   rente   bedächtig, vergleicht mit früher, Enkel, Heizung, „ein Leben lang eingezahlt“
//   unter   nüchtern-rechnend, Auftragsbuch, Formulare, Lieferanten, Mitarbeiter
//   jung    locker, Miete, WG, Ausbildung, Zukunft, „ehrlich“, „echt“
//   land    bodenständig, Hof, Stall, Diesel, Bus, Wetter, „bei uns draußen“
import { nomen } from '../../de.js';
import { STAEDTE, DOERFER } from '../gemeinsam/index.js';

export const GRUPPEN_IDS = ['arbeit', 'rente', 'unter', 'jung', 'land'];

/** Wendungen je Gruppe: erste ist die feste Grundform, die übrigen sorgen für Abwechslung */
export const GRUPPE_NAMEN = {
  arbeit: [nomen('pl', 'Beschäftigten'), nomen('pl', 'Arbeitnehmerinnen und Arbeitnehmer', { dat: 'Arbeitnehmerinnen und Arbeitnehmern' }), nomen('pl', 'Angestellten und Arbeiter', { dat: 'Angestellten und Arbeitern', gen: 'Angestellten und Arbeiter' }), nomen('pl', 'Belegschaften', { dat: 'Belegschaften' })],
  rente: [nomen('pl', 'Rentnerinnen und Rentner', { dat: 'Rentnerinnen und Rentnern' }), nomen('pl', 'Älteren'), nomen('pl', 'Ruheständler', { dat: 'Ruheständlern' }), nomen('pl', 'Seniorinnen und Senioren')],
  unter: [nomen('pl', 'Selbstständigen und Unternehmen'), nomen('m', 'Mittelstand', { gen: 'Mittelstands' }), nomen('pl', 'Betriebe', { dat: 'Betrieben' }), nomen('pl', 'Unternehmerinnen und Unternehmer', { dat: 'Unternehmerinnen und Unternehmern' })],
  jung: [nomen('pl', 'jungen Leute', { gen: 'jungen Leute', dat: 'jungen Leuten' }), nomen('pl', 'Jüngeren'), nomen('pl', 'Studierenden und Auszubildenden'), nomen('f', 'junge Generation', { gen: 'jungen Generation', dat: 'jungen Generation', genA: 'der jungen Generation', datA: 'der jungen Generation' })],
  land: [nomen('f', 'Landbevölkerung'), nomen('pl', 'Menschen auf dem Land'), nomen('pl', 'Dörfer', { dat: 'Dörfern' }), nomen('pl', 'Landwirte und Pendler', { dat: 'Landwirten und Pendlern' })],
};
/** kurzer Name (wie population.js GROUPS[k].name) */
export const GRUPPE_KURZ = { arbeit: 'Beschäftigte', rente: 'Rentnerinnen & Rentner', unter: 'Selbstständige & Unternehmen', jung: 'Junge Leute & Studierende', land: 'Landbevölkerung' };

/** Verbände der Gruppen (wie popvoice.js) */
export const VERBAND = {
  arbeit: nomen('m', 'Gewerkschaftsbund Wiborien', { gen: 'Gewerkschaftsbundes Wiborien' }),
  rente: nomen('m', 'Seniorenverband Wiborien', { gen: 'Seniorenverbands Wiborien' }),
  unter: nomen('n', 'Mittelstandsforum Wiborien', { gen: 'Mittelstandsforums Wiborien' }),
  jung: nomen('n', 'Bündnis Zukunft Wiborien', { gen: 'Bündnisses Zukunft Wiborien' }),
  land: nomen('m', 'Landvolkverband Wiborien', { gen: 'Landvolkverbands Wiborien' }),
};

/** Berufe und Rollen: [Bezeichnung, weiblich?] */
export const ROLLEN = {
  arbeit: [['Schichtarbeiterin', true], ['Lagerist', false], ['Pflegekraft', true], ['Busfahrer', false], ['Maschinenführerin', true], ['Elektriker', false], ['Kassiererin', true], ['Paketbote', false],
    ['Krankenpfleger', false], ['Schweißer', false], ['Erzieherin', true], ['Lokführerin', true], ['Monteur', false], ['Verkäuferin in einer Bäckerei', true], ['Gabelstaplerfahrer', false],
    ['Verwaltungsangestellte', true], ['Straßenbahnfahrerin', true], ['Industriemechaniker', false], ['Köchin in einer Kantine', true], ['Werkzeugmacher', false], ['Altenpflegerin', true], ['Hafenarbeiter', false]],
  rente: [['Rentnerin', true], ['Rentner', false], ['ehemalige Lehrerin', true], ['Witwer', false], ['pensionierter Postbeamter', false], ['frühere Krankenschwester', true], ['ehemaliger Schlosser', false],
    ['Großmutter von vier Enkeln', true], ['ehemaliger Busfahrer', false], ['pensionierte Bibliothekarin', true], ['früherer Fährkapitän', false], ['ehemalige Schneiderin', true], ['Rentner und Kleingärtner', false], ['ehemalige Buchhalterin', true]],
  unter: [['Handwerksmeister', false], ['Gründerin', true], ['Bäckermeister', false], ['Mittelständlerin', true], ['Inhaberin eines Malerbetriebs', true], ['Tischlermeister', false], ['Gastwirtin', true], ['Spediteur', false],
    ['Inhaber eines Fahrradladens', false], ['Softwareunternehmerin', true], ['Friseurmeisterin', true], ['Elektromeister', false], ['Hotelier', false], ['Inhaberin einer Druckerei', true], ['Metzgermeister', false], ['Inhaberin eines Blumenladens', true]],
  jung: [['Studentin', true], ['Auszubildender', false], ['Berufseinsteiger', false], ['Schülerin', true], ['Auszubildende zur Mechatronikerin', true], ['Student der Informatik', false], ['Pflegeschülerin', true],
    ['junge Erzieherin', true], ['Lehramtsstudent', false], ['Volontärin', true], ['Doktorandin', true], ['Zimmerergeselle', false], ['Abiturientin', true], ['Bauzeichner in Ausbildung', false], ['Barista und Studentin', true]],
  land: [['Landwirt', false], ['Pendlerin', true], ['Bürgermeister eines Dorfes', false], ['Milchbäuerin', true], ['Winzer', false], ['Schäferin', true], ['Lohnunternehmer', false], ['Landfrau', true],
    ['Forstwirt', false], ['Inhaberin eines Dorfladens', true], ['Imker', false], ['Gemüsebäuerin', true], ['Pferdewirt', false], ['Landärztin', true], ['Schweinehalter', false]],
};
export const ORTE_GRUPPE = { arbeit: STAEDTE, rente: STAEDTE, unter: STAEDTE, jung: STAEDTE, land: DOERFER };

/** Forderungen bei Protesten (Akkusativ) */
export const FORDERUNGEN = {
  arbeit: ['einen vollen Inflationsausgleich bei den Löhnen', 'eine Beschäftigungsgarantie für die Werke', 'keine Kurzarbeit ohne Aufstockung', 'mehr Personal in den Schichten', 'feste Verträge statt Leiharbeit',
    'eine Entlastung bei den Pendelkosten', 'Mitsprache bei Verlagerungen', 'einen Schutzschirm für Zulieferer', 'bezahlbare Werkswohnungen', 'Zuschläge für Nachtschichten'],
  rente: ['eine außerplanmäßige Rentenerhöhung', 'einen Heizkostenzuschuss für Ältere', 'Schutz vor höheren Zuzahlungen bei Medikamenten', 'mehr Pflegeplätze in den Gemeinden', 'günstigere Fahrkarten für Senioren',
    'den Erhalt der Bankfilialen und Postschalter', 'eine Grundrente ohne Bürokratie', 'barrierefreie Bahnhöfe'],
  unter: ['Steuerstundungen für kleine Betriebe', 'weniger Berichtspflichten', 'schnellere Genehmigungen', 'verlässliche Energiepreise', 'einen Bürokratiestopp für zwei Jahre', 'eine Senkung der Abgaben auf Strom',
    'schnellere Zahlungen öffentlicher Auftraggeber', 'Hilfe bei der Suche nach Fachkräften', 'günstige Kredite für Investitionen'],
  jung: ['bezahlbare Wohnungen in den Städten', 'mehr Ausbildungsplätze', 'einen klaren Klimafahrplan', 'günstige Fahrkarten für Auszubildende', 'mehr Wohnheimplätze', 'ein höheres Ausbildungsgeld',
    'sanierte Schulen', 'eine Mietbremse für Erstwohnungen', 'schnelles Internet an allen Berufsschulen'],
  land: ['Entlastung beim Agrardiesel', 'eine höhere Pendlerpauschale', 'den Erhalt der Dorfschulen und Buslinien', 'faire Erzeugerpreise', 'weniger Auflagen für kleine Höfe', 'eine Landarztpraxis in jedem Amt',
    'den Ausbau der Landstraßen', 'schnelles Internet bis auf den letzten Hof'],
};

/**
 * Grund einer Stimmung (population.js view: reasons[].label) als Nomen mit Fällen. Unbekannte Gründe werden zur
 * „Entscheidung „…““ – sicher in allen Fällen.
 */
export function grundNomen(label) {
  const l = String(label ?? '');
  if (l.startsWith('Wirtschaftslage')) return nomen('f', 'Wirtschaftslage mit Jobs, Preisen und Wachstum');
  if (l.startsWith('Heizkosten')) return nomen('pl', 'Heizkosten');
  if (l.startsWith('Gesetz: ')) return nomen('n', `Gesetz „${l.slice(8)}“`, { gen: `Gesetzes „${l.slice(8)}“` });
  if (l.startsWith('Zugeständnis: ')) return nomen('n', `Zugeständnis der Regierung (${l.slice(14)})`, { gen: `Zugeständnisses der Regierung (${l.slice(14)})` });
  if (l === 'Lobby-Skandal') return nomen('m', 'Lobby-Skandal');
  if (l === 'Boykott') return nomen('m', 'Boykott');
  if (l === 'Streik in einer Spielerfirma') return nomen('m', 'Streik in einer Spielerfirma', { gen: 'Streiks in einer Spielerfirma' });
  return nomen('f', `Entscheidung „${l}“`);
}
/** Art des Grundes (für passende Zitate): wirtschaft | heizung | gesetz | zugestaendnis | skandal | allgemein */
export function grundArt(label) {
  const l = String(label ?? '');
  if (l.startsWith('Wirtschaftslage')) return 'wirtschaft';
  if (l.startsWith('Heizkosten')) return 'heizung';
  if (l.startsWith('Gesetz: ')) return 'gesetz';
  if (l.startsWith('Zugeständnis: ')) return 'zugestaendnis';
  if (/Skandal|Boykott|Streik/.test(l)) return 'skandal';
  return l ? 'gesetz' : 'allgemein';
}
/** Lage-Wort wie popvoice.js moodWord (50 = ausgeglichen) */
export const lageWort = (m) => (m >= 60 ? 'zufrieden' : m >= 55 ? 'eher zufrieden' : m >= 45 ? 'ausgeglichen' : m >= 35 ? 'eher unzufrieden' : m >= 25 ? 'unzufrieden' : 'sehr unzufrieden');
export const stimmungsKlasse = (m) => (m >= 55 ? 'pos' : m >= 45 ? 'mix' : 'neg');

// ====================================================================== Regeln: Stimmen der Gruppen
// Gemeinsame Regeln aller Zwecke in Gebiet B. Namen: zitat_<gruppe>_<neg|mix|pos>, stimme_<anlass>_<gruppe>,
// gesetz_<pos|neg>_<gruppe>, szene_<gruppe>.
export const REGELN = {
  // ------------------------------------------------------------ Alltagsszenen (Reportage)
  szene_arbeit: [
    '[Am Werkstor|Vor der Montagehalle|In der Kantine|An der Haltestelle vor dem Betrieb|Auf dem Parkplatz vor der Spätschicht] in {p.ort} [steht|wartet] {p.name}, {p.rolle}[, <tageszeitwort>|].',
    '{p.name} arbeitet als {p.rolle} in {p.ort}; [die Schicht beginnt gleich|die Schicht ist gerade vorbei|in der Pause bleibt kaum Zeit zum Reden|der Kaffee im Pappbecher ist schon kalt].',
    'In {p.ort} trifft man {p.name}, {p.rolle}, [zwischen zwei Schichten|auf dem Weg zur Arbeit|kurz vor Feierabend|beim Umziehen in der Werkstatt|an der Stechuhr].',
    '[Die Spätschicht|Die Frühschicht|Der Dienst] in {p.ort} [ist lang|zieht sich|war hart] – {p.name}, {p.rolle}, [lehnt am Spind|reibt sich die Hände warm|sitzt auf einer Bank vor dem Tor].',
  ],
  szene_rente: [
    '{p.name}, {p.rolle} aus {p.ort}, [sitzt am Küchentisch über den Rechnungen|füttert die Tauben im Stadtpark|wartet im Wartezimmer der Hausärztin|gießt die Geranien auf dem Balkon|steht in der Schlange vor dem Postschalter].',
    'Im Seniorentreff von {p.ort} [gibt es Kaffee und Kuchen|wird Karten gespielt|liegt die Tageszeitung aus]; {p.name}, {p.rolle}, [hört eine Weile zu|rückt die Brille zurecht|legt die Zeitung beiseite].',
    '[Auf dem Wochenmarkt|Im Supermarkt|An der Bushaltestelle|Vor der Apotheke] in {p.ort} trifft man {p.name}, {p.rolle}[, <tageszeitwort>|].',
    '{p.name} wohnt seit Jahrzehnten in {p.ort}; die {p.rolle} [kennt hier jeden|zeigt auf die Häuser von früher|erinnert sich an bessere Zeiten|erzählt gern von früher].',
  ],
  szene_unter: [
    '{p.name}, {p.rolle} in {p.ort}, [blättert im Auftragsbuch|telefoniert mit einem Lieferanten|steht zwischen Kartons im Lager|rechnet an der Ladentheke nach|räumt die Werkstatt auf].',
    'In {p.ort} [öffnet|schließt] {p.name} [<tageszeitwort>|gerade] [den Laden|die Werkstatt|den Betrieb]; die {p.rolle} [hat die Zahlen der Woche im Kopf|wirkt müde, aber entschlossen|hat wenig Zeit für ein Gespräch].',
    '{p.name} führt [seit vielen Jahren|in zweiter Generation|seit der Gründung] einen Betrieb in {p.ort} – [die Auftragslage ist das erste Thema|auf dem Schreibtisch stapeln sich Formulare|im Hof stehen die Lieferwagen].',
    '[Zwischen Kundengesprächen|Nach der Lohnabrechnung|Vor dem nächsten Termin] nimmt sich {p.name}, {p.rolle} aus {p.ort}, ein paar Minuten Zeit.',
  ],
  szene_jung: [
    '{p.name}, {p.rolle} aus {p.ort}, [sitzt mit dem Laptop im Café|kommt gerade aus der Berufsschule|wartet auf die Straßenbahn|teilt sich eine kleine Wohnung mit zwei Freunden|jobbt nebenher in einer Bar].',
    'In der Mensa von {p.ort} [ist es laut|wird diskutiert|gibt es heute Linsensuppe]; {p.name}, {p.rolle}, [schiebt das Tablett zur Seite|schaut kurz vom Handy auf|lacht kurz und wird dann ernst].',
    '{p.name} ist {p.rolle} in {p.ort} und [sucht seit Monaten eine bezahlbare Wohnung|pendelt jeden Tag mit dem Rad|hat gerade die Zwischenprüfung hinter sich|plant den Umzug in eine WG].',
    '[Auf den Stufen vor der Hochschule|Im Jugendzentrum|Vor der Ausbildungswerkstatt] in {p.ort} trifft man {p.name}, {p.rolle}[, <tageszeitwort>|].',
  ],
  szene_land: [
    'Auf dem Hof bei {p.ort} [ist {p.name} schon seit dem Morgengrauen unterwegs|steht {p.name} im Stalltor|repariert {p.name} einen Anhänger|lädt {p.name} Futtersäcke ab]; {p.name|vorname} ist {p.rolle}.',
    '{p.name}, {p.rolle} aus {p.ort}, [wartet an der Bushaltestelle, an der zweimal am Tag ein Bus hält|tankt den alten Kombi für die Fahrt in die Kreisstadt|schaut über die nassen Felder|steht vor dem geschlossenen Dorfladen].',
    'In {p.ort} [gibt es keine Bankfiliale mehr|fährt der Bus nur noch selten|riecht es nach frisch gemähtem Gras|ist die Dorfstraße still]; {p.name}, {p.rolle}, [kennt das nicht anders|hat sich daran gewöhnt|ärgert sich darüber jeden Tag].',
    '{p.name} bewirtschaftet [mit der Familie|seit Jahrzehnten|allein] [Felder|Wiesen|einen kleinen Hof] rund um {p.ort} – als {p.rolle} [ist der Tag lang|zählt jede Stunde Tageslicht|richtet sich alles nach dem Wetter].',
  ],

  // ------------------------------------------------------------ Zitate zur Lage (Reportage, Stimmungsbericht)
  zitat_arbeit_neg: [
    '[Ehrlich gesagt|Ich sag es, wie es ist|Bei uns in der Halle redet man über nichts anderes]: [die Preise ziehen an, der Lohn bleibt stehen|am Monatsende bleibt kaum etwas übrig|jeder fragt sich, wer als Nächstes gehen muss|wir halten den Laden am Laufen und werden vergessen]',
    '[Die Kollegen|Meine Kollegen|Wir in der Schicht] sind [sauer|müde|richtig wütend], [weil sich oben keiner für uns interessiert|weil das Geld nicht mehr reicht|weil die Sorgen jeden Tag größer werden]',
    '[Früher|Vor ein paar Jahren] hat man von einem Lohn eine Familie ernährt – [heute reicht es gerade so|heute rechnen wir jeden Einkauf durch|davon kann heute keine Rede mehr sein]',
    'Wenn [schon wieder über Kurzarbeit geredet wird|die Rechnung für den Strom kommt|der Chef von Einsparungen spricht], [schlafe ich schlecht|wird es still im Pausenraum|fragt man sich, wofür man das macht]',
  ],
  zitat_arbeit_mix: [
    '[Es geht so|Es könnte schlimmer sein|Man arbeitet und hofft]: [die Arbeit ist sicher, aber teurer wird alles|die Stimmung im Betrieb ist durchwachsen|man weiß nie so genau, was kommt]',
    '[Ein bisschen besser als letztes Jahr|Nicht gut, nicht schlecht] – [aber jubeln will hier keiner|wir schauen genau hin|das Vertrauen muss erst wachsen]',
    '[Die Auftragsbücher sind halbwegs voll|Überstunden gibt es wieder], [trotzdem bleibt ein ungutes Gefühl|nur das Geld reicht nicht weiter als vorher|das beruhigt ein wenig]',
  ],
  zitat_arbeit_pos: [
    '[Im Moment läuft es|Bei uns brummt es gerade|Endlich geht es mal aufwärts] – [die Schichten sind voll|es gibt wieder Prämien|das merkt man auch beim Einkaufen]',
    '[Ich bin ganz zufrieden|Man kann nicht klagen|Wir haben Glück gehabt], [der Job ist sicher|am Monatsende bleibt etwas übrig|die Kollegen sind besser gelaunt als lange nicht]',
    '[Das erste Mal seit Langem|Endlich] [planen wir wieder einen Urlaub|denkt keiner an Kündigungen|gibt es Neueinstellungen bei uns]',
  ],
  zitat_rente_neg: [
    '[Ich habe ein Leben lang eingezahlt|Wir haben dieses Land aufgebaut], [und jetzt drehe ich jeden Euro zweimal um|und jetzt reicht es hinten und vorne nicht|und nun fühlt man sich vergessen]',
    '[Die Heizung lasse ich nur noch im Wohnzimmer laufen|Beim Einkaufen lege ich vieles wieder zurück|Den Besuch bei den Enkeln überlege ich mir zweimal], [so weit ist es gekommen|das hätte ich nie gedacht|anders geht es nicht mehr]',
    '[Früher|Zu meiner Zeit] [hat man sich auf den Staat verlassen können|war die Rente sicher|konnte man sich im Alter etwas gönnen] – [heute muss man rechnen|davon ist wenig geblieben|das ist vorbei]',
    'Meine [Nachbarin|Schwester|Freundin aus dem Chor] sagt [dasselbe|es auch]: [Die Rente wächst langsamer als die Preise|wir Älteren zählen nicht mehr viel|man traut sich kaum noch in den Laden]',
  ],
  zitat_rente_mix: [
    '[Man kommt zurecht|Es reicht gerade so|Klagen will ich nicht], [aber große Sprünge sind nicht drin|nur sparsam muss man sein|wenn nichts Unvorhergesehenes kommt]',
    '[Ich habe schon schlimmere Zeiten erlebt|Wer so alt ist wie ich, bleibt gelassen] – [aber sorglos bin ich nicht|man schaut genauer hin als früher|die Enkel machen mir mehr Sorgen als ich mir selbst]',
    '[Mal ist es besser, mal schlechter|Es geht auf und ab], [das kennt man ja|daran gewöhnt man sich nie ganz]',
  ],
  zitat_rente_pos: [
    '[Es ist wieder etwas Luft im Portemonnaie|Endlich ist die Heizung kein Albtraum mehr|Ich kann den Enkeln wieder etwas zustecken], [und das tut gut|darüber freue ich mich|das merkt man im Alltag]',
    '[Ich bin zufrieden|Uns Älteren geht es im Moment ordentlich|Man fühlt sich wieder ernst genommen], [mehr will ich gar nicht|das war lange anders|hoffentlich bleibt es so]',
    '[Neulich habe ich mir wieder einen Ausflug gegönnt|Zum ersten Mal seit Langem war ich wieder im Café|Die Nachzahlung blieb diesmal aus] – [das sagt doch alles|so soll es sein]',
  ],
  zitat_unter_neg: [
    '[Jede Woche kommt ein neues Formular|Die Kosten laufen uns davon|Die Aufträge bleiben aus], [so stellt bei uns niemand mehr ein|so kann man nicht planen|und die Politik schaut zu]',
    '[Wir wollen arbeiten, nicht Formulare ausfüllen|Ich bin Unternehmerin, keine Sachbearbeiterin|Ich bin Handwerker, kein Buchhalter] – [das scheint oben niemand zu verstehen|so verlieren wir die Lust|irgendwann reicht es]',
    '[Unsere Lieferanten erhöhen ständig die Preise|Die Kunden halten ihr Geld zusammen|Die Bank wird vorsichtiger], [und wir sitzen dazwischen|da bleibt am Ende nichts hängen|das spüren wir sofort]',
    '[Wenn das so weitergeht|Noch ein Jahr wie dieses], [muss ich Leute entlassen|überlegen wir, den Betrieb zu verkleinern|denke ich ans Aufhören]',
  ],
  zitat_unter_mix: [
    '[Wir halten uns über Wasser|Das Geschäft läuft durchwachsen|Mal sind die Bücher voll, mal nicht], [von Aufbruch kann keine Rede sein|aber wir investieren nur das Nötigste|abwarten ist gerade die Devise]',
    '[Die Auftragslage ist ordentlich|Es gibt Anfragen], [aber die Kosten fressen viel auf|nur die Fachkräfte fehlen|die Unsicherheit bleibt]',
    '[Unterm Strich eine schwarze Null|Es reicht, um die Leute zu bezahlen] – [mehr aber auch nicht|große Pläne verschieben wir]',
  ],
  zitat_unter_pos: [
    '[Die Auftragsbücher sind voll|Es läuft richtig gut|Wir suchen sogar Leute], [jetzt können wir wieder investieren|endlich lohnt sich die Arbeit wieder|so macht Unternehmertum Spaß]',
    '[Weniger Papierkram, mehr Aufträge|Endlich verlässliche Bedingungen] – [so geht Wirtschaft|darauf haben wir lange gewartet|das merkt man sofort]',
    '[Wir haben gerade eine neue Maschine bestellt|Nächsten Monat stellen wir zwei Leute ein|Der Umbau der Werkstatt ist beschlossen], [das sagt eigentlich alles|vor einem Jahr undenkbar]',
  ],
  zitat_jung_neg: [
    '[Ehrlich|Echt jetzt], [die Miete frisst mein halbes Gehalt|für unsere Generation wird es immer schwerer|wir zahlen am Ende für alles], [und keiner hört zu|das nervt einfach|so plant man keine Zukunft]',
    '[Die Politik denkt nur bis zur nächsten Wahl|Für uns gibt es immer nur Versprechen|Wir sind die, die es später ausbaden] – [das ärgert mich|da wird man schon wütend|deshalb gehen viele auf die Straße]',
    '[Eine Wohnung finden|Einen festen Vertrag bekommen|Nach der Ausbildung übernommen werden] [ist heute fast Glückssache|wird jedes Jahr schwieriger|klingt für viele wie ein Traum]',
    '[Meine Freunde|Viele aus meinem Jahrgang|Die Hälfte meiner WG] [denken schon ans Wegziehen|jobben nebenher in zwei Stellen|wohnen noch bei den Eltern], [weil es anders nicht geht|und das ist kein Spaß]',
  ],
  zitat_jung_mix: [
    '[Es ist okay|Ich komme klar|Man schlägt sich durch], [aber locker ist anders|nur sparen ist schwierig|solange die Miete nicht wieder steigt]',
    '[Ein paar Dinge werden besser|Manches läuft], [anderes eher nicht|aber die großen Fragen bleiben offen|da ist noch viel Luft nach oben]',
    '[Ich bin hin- und hergerissen|Ganz ehrlich, schwer zu sagen] – [Chancen gibt es, aber auch viele Sorgen|mal überwiegt die Hoffnung, mal der Frust]',
  ],
  zitat_jung_pos: [
    '[Endlich passiert mal was für unsere Zukunft|Es gibt wieder Ausbildungsplätze|Ich habe eine Zusage bekommen], [das fühlt sich richtig gut an|damit hätte ich nicht gerechnet|jetzt kann ich planen]',
    '[Echt gute Nachrichten im Moment|Die Stimmung bei uns ist überraschend gut|Ich bin ziemlich optimistisch] – [so darf es weitergehen|das motiviert|das hat man selten]',
    '[In meinem Jahrgang haben fast alle einen Job gefunden|Die WG-Suche ging diesmal schnell|Mein Betrieb übernimmt mich], [das gibt Rückenwind|endlich mal]',
  ],
  zitat_land_neg: [
    '[Wer auf dem Land wohnt, zahlt drauf|Bei uns draußen kommt nichts an|Auf dem Dorf fühlt man sich abgehängt] – [wie immer|das war schon immer so, wird aber schlimmer|und in der Stadt merkt das keiner]',
    '[Diesel, Futter, Dünger|Heizöl, Strom, Versicherung] – [alles wird teurer, nur unsere Preise nicht|jede Rechnung tut weh|da bleibt nichts übrig]',
    '[Der Bus fährt zweimal am Tag|Die nächste Ärztin ist eine halbe Stunde entfernt|Der Dorfladen hat zugemacht], [und dann soll man noch aufs Auto verzichten|ohne Auto geht hier gar nichts|das ist unser Alltag]',
    '[Ohne Bauern bleiben die Regale leer|Wir arbeiten von früh bis spät], [aber gefragt werden wir nie|und trotzdem reicht es nicht|das sollte man in Wiborg nicht vergessen]',
  ],
  zitat_land_mix: [
    '[Es geht so|Man wurstelt sich durch|Das Wetter war gut, die Preise nicht], [wie jedes Jahr|klagen nützt ja nichts|wir machen weiter]',
    '[Die Ernte war ordentlich|Der Hof trägt sich], [aber die Kosten bleiben hoch|nur sicher fühlt man sich nicht|mehr ist nicht drin]',
    '[Auf dem Land ist man geduldig|Wir sind einiges gewohnt] – [aber irgendwann ist auch unsere Geduld zu Ende|doch der Ärger wächst langsam]',
  ],
  zitat_land_pos: [
    '[Endlich denkt mal jemand an die Dörfer|Für uns draußen hat sich etwas getan|Es geht aufwärts bei uns], [das merkt man gleich|das hat lange gedauert|darüber freut sich das ganze Dorf]',
    '[Die Erzeugerpreise stimmen wieder|Die Tankrechnung ist erträglich geworden|Der Bus fährt wieder öfter], [das hilft uns sehr|so lässt es sich arbeiten|man atmet auf]',
    '[Ich bin zufrieden|Wir können nicht klagen], [der Hof läuft|die Familie hat ihr Auskommen|und die Jungen wollen bleiben]',
  ],

  // ------------------------------------------------------------ Bürgerstimmen zu Konjunktur-Anlässen
  stimme_inflation_rente: [
    '[Beim Einkaufen|An der Kasse|Auf dem Wochenmarkt] [rechne ich inzwischen jeden Cent nach|lege ich die Hälfte wieder zurück|erschrecke ich jedes Mal]',
    'Meine Rente steigt [nicht so schnell wie|viel langsamer als|kaum halb so schnell wie] die Preise [im Laden|beim Bäcker|in der Apotheke][, das merkt man|, so einfach ist das|]',
    '[Butter|Kaffee|Brot] [kostet|ist] [inzwischen|schon wieder] [ein kleines Vermögen|viel teurer als im Frühjahr] – [wo soll das enden|ich kaufe weniger]',
  ],
  stimme_inflation_land: [
    '[Futter, Diesel, Dünger|Saatgut, Strom, Reparaturen] – alles wird teurer, [nur unsere Preise nicht|nur für unsere Milch gibt es nicht mehr]',
    '[Mit dem Kombi in die Kreisstadt|Jede Fahrt zum Einkaufen] kostet [inzwischen|mittlerweile] [richtig Geld|mehr als früher ein ganzer Wochenendausflug]',
    'Auf dem Hof [merken wir jede Preiserhöhung sofort|wird jetzt jede Anschaffung verschoben|bleibt am Ende des Jahres weniger übrig]',
  ],
  stimme_inflation_arbeit: [
    'Die Lohnerhöhung [vom letzten Jahr|aus der letzten Tarifrunde] ist [schon wieder aufgefressen|längst verpufft|nichts mehr wert]',
    '[Am Monatsende|Nach Miete und Einkauf] bleibt [kaum noch etwas übrig|nichts mehr für Rücklagen|weniger als je zuvor]',
    '[In der Schicht|In der Kantine|Unter Kollegen] reden alle nur noch über [die Preise|den Wocheneinkauf|die nächste Tarifrunde]',
  ],
  stimme_inflation_jung: [
    '[Die Miete und der Wocheneinkauf|Das Ticket und die Miete] fressen mein [Azubigehalt|Stipendium|bisschen Gehalt] auf',
    '[In der WG|Bei uns zuhause] wird jetzt [genau abgerechnet, wer was isst|nur noch einmal die Woche eingekauft|alles geteilt, was geht]',
    '[Ausgehen|Ein Konzert|Ein Kinoabend] ist [gerade nicht drin|zum Luxus geworden]',
  ],
  stimme_inflation_unter: [
    'Wir müssen die Preise anheben, [ob wir wollen oder nicht|sonst zahlen wir drauf|und die Kunden murren zu Recht]',
    '[Unsere Lieferanten|Die Großhändler] schicken [jede Woche|ständig] neue Preislisten[ – so kann man nicht kalkulieren|]',
    '[Die Kundschaft|Die Stammkunden] [kaufen vorsichtiger|fragen öfter nach Rabatt|bleiben öfter weg] als noch im Frühjahr',
  ],
  stimme_jobs_arbeit: [
    'Bei uns im [Werk|Betrieb|Lager] geht die Angst um, wer als Nächstes gehen muss',
    'Ich habe [viele|unzählige|etliche] Bewerbungen geschrieben und [nur Absagen bekommen|nichts gehört|kaum Antworten erhalten]',
    '[Die Leiharbeiter|Die Befristeten|Die Neuen] mussten zuerst gehen – [jetzt fragt sich jeder, wann es ihn trifft|wir anderen zittern]',
  ],
  stimme_jobs_jung: [
    'Nach der Ausbildung übernommen zu werden, ist [plötzlich keine Selbstverständlichkeit mehr|reine Glückssache geworden]',
    '[Mein Jahrgang|Die halbe Klasse] [sucht noch|hängt in der Warteschleife|schreibt Bewerbung um Bewerbung]',
    'Für Berufseinsteiger [gibt es gerade kaum Stellen|sind die Türen zu]',
  ],
  stimme_jobs_unter: [
    'Wir stellen erst wieder ein, wenn [die Aufträge zurückkommen|die Lage klarer ist]',
    '[Ich musste Leute entlassen|Zwei Stellen bleiben unbesetzt], [das tut weh|anders ging es nicht]',
    '[Die Banken|Die Kunden] [halten sich zurück|zögern], [also halten wir uns auch zurück|und wir spüren das zuerst]',
  ],
  stimme_jobs_rente: [
    'Ich mache mir Sorgen um [meine Enkel|die Kinder in der Nachbarschaft|meinen Sohn, der gerade sucht]',
    '[Mein Schwiegersohn|Meine Tochter] ist seit [Wochen|Monaten] ohne Arbeit – [das belastet die ganze Familie|das macht mir Kummer]',
  ],
  stimme_jobs_land: [
    'Im Dorf schließt schon [der zweite Betrieb|die nächste Werkstatt|das Sägewerk]',
    '[Die Jungen|Unsere Kinder] gehen weg, weil es hier [keine Arbeit gibt|nichts mehr zu tun gibt]',
  ],
  stimme_budget_rente: [
    'Hoffentlich wird jetzt nicht [ausgerechnet bei den Renten|wieder bei uns Älteren] gespart',
    '[Wenn der Staat sparen muss|Wenn das Geld knapp ist], trifft es [immer zuerst die Kleinen|uns Rentner zuerst]',
  ],
  stimme_budget_unter: [
    'Am Ende kommen wieder [höhere Abgaben|neue Steuern] – [das ahnt doch jeder|darauf wette ich]',
    '[Öffentliche Aufträge|Rechnungen an die Stadt] werden schon jetzt [später bezahlt|verschoben]',
  ],
  stimme_budget_jung: [
    'Die Schulden von heute zahlen [wir morgen ab|unsere Kinder]',
    '[Bei Schulen und Hochschulen|Bei der Bildung] wird zuerst gekürzt, [wie immer|das kennen wir schon]',
  ],
  stimme_budget_arbeit: [
    'Wer soll das alles bezahlen? [Wir natürlich|Die Leute mit normalem Lohn]',
    '[Bei uns in der Verwaltung|Im öffentlichen Dienst] [gilt schon ein Einstellungsstopp|wird über Kürzungen gemunkelt]',
  ],
  stimme_budget_land: [
    'Erst wird bei den Buslinien auf dem Land gekürzt, [darauf wette ich|da bin ich sicher]',
    '[Die Dorfstraße|Die Brücke am Ortsrand] wartet [seit Jahren|schon ewig] auf Geld – [das war es dann wohl|jetzt erst recht]',
  ],
  stimme_energy_land: [
    'Den Stall und das Haus zu heizen, kostet uns [ein Vermögen|mehr als die Futterrechnung]',
    'Mit dem Heizöl wird es diesen Winter [richtig eng|knapp]',
    '[Die Trocknung fürs Getreide|Die Melkanlage] läuft mit Strom – [die Rechnung ist ein Schock|da hilft kein Sparen]',
  ],
  stimme_energy_rente: [
    'Ich heize nur noch [ein Zimmer|das Wohnzimmer] und ziehe [eine zweite Strickjacke an|dicke Socken an]',
    'Die Nachzahlung für die Heizung [macht mir Angst|liegt seit Tagen ungeöffnet auf dem Tisch]',
  ],
  stimme_energy_arbeit: [
    'Wenn das Werk so viel für Energie zahlt, sind [unsere Jobs in Gefahr|die Schichten bald gestrichen]',
    '[Der Betriebsrat|Die Geschäftsführung] spricht schon von [Kurzarbeit|gedrosselten Öfen]',
  ],
  stimme_energy_jung: [
    'In der WG wird nur noch mit [Pullover|Decke und Tee] geheizt',
    '[Duschen|Waschen] ist bei uns [zum Rechenexempel geworden|jetzt streng eingeteilt]',
  ],
  stimme_energy_unter: [
    'Unsere Energierechnung hat sich [fast verdoppelt|mehr als verdoppelt]',
    '[Der Ofen in der Backstube|Die Kühlung im Laden] [kostet uns gerade die Marge|frisst den Gewinn auf]',
  ],
  stimme_protest_arbeit: [
    'Ich verstehe die Streikenden – [die Preise steigen für uns alle|ich würde selbst mitgehen]',
    '[Recht haben sie|Gut so], [irgendwann muss man laut werden|sonst ändert sich nichts]',
  ],
  stimme_protest_rente: [
    'Recht haben sie, auch wenn es für uns [unbequem ist|Umwege bedeutet]',
    '[Zu meiner Zeit|Früher] hat man auch [protestiert|gestreikt], [das gehört dazu|und es hat geholfen]',
  ],
  stimme_protest_unter: [
    'Ich verstehe den Ärger, aber so trifft es [wieder die Falschen|vor allem die kleinen Betriebe]',
    '[Jeder Streiktag|Jeder Tag Stillstand] kostet uns [Kunden|Umsatz], [das sollte man nicht vergessen|so ist das eben]',
  ],
  stimme_protest_jung: [
    'Gut, dass endlich jemand auf die Straße geht',
    '[Ich war selbst dabei|Wir sind mitgelaufen] – [die Stimmung war friedlich|es war richtig voll]',
  ],
  stimme_protest_land: [
    'Wer protestiert, wird wenigstens gehört',
    '[Wir mit den Traktoren|Wir Bauern] wissen, [wie das ist|dass man sonst übersehen wird]',
  ],

  // ------------------------------------------------------------ Reaktionen auf Gesetze (Bürgerstimmen, Frag das Volk)
  gesetz_pos_arbeit: [
    '[Endlich denkt mal jemand an die, die jeden Morgen zur Schicht gehen|Das sichert Jobs bei uns im Werk – gut so|Am Ende des Monats bleibt hoffentlich mehr übrig]',
    '[Das ist ein Schritt in die richtige Richtung|Darauf haben wir lange gewartet], [sagen auch die Kollegen|finden alle in meiner Schicht]',
    '[Wenn das so kommt|Sollte das durchgehen], [atmen wir im Betrieb auf|haben wir etwas mehr Sicherheit]',
  ],
  gesetz_neg_arbeit: [
    '[Wir zahlen wieder die Zeche, nicht die da oben|Bei uns im Betrieb wird schon von Kurzarbeit geredet|Die Preise steigen, der Lohn nicht]',
    '[Das trifft wieder die Kleinen|So etwas kostet am Ende Arbeitsplätze], [da bin ich sicher|das sieht man doch]',
    '[Wer hat sich das ausgedacht|Hat da einer mal mit uns geredet]? [Sicher keiner aus der Werkhalle|Bestimmt nicht]',
  ],
  gesetz_pos_rente: [
    '[Das hilft uns Älteren wirklich im Alltag|Endlich wieder etwas Luft bei den Ausgaben]',
    '[Darüber freue ich mich|Das ist anständig], [wir sind ja nicht mehr die Jüngsten|wenigstens denkt mal jemand an uns]',
  ],
  gesetz_neg_rente: [
    '[Von meiner Rente kann ich mir das bald nicht mehr leisten|Wir haben ein Leben lang eingezahlt – und jetzt das]',
    '[Wieder einmal|Schon wieder] trifft es [uns Ältere|die mit kleiner Rente] – [traurig|das ist bitter]',
  ],
  gesetz_pos_unter: [
    '[Weniger Papierkram, mehr Aufträge – so geht Wirtschaft|Jetzt können wir wieder investieren]',
    '[Das gibt uns Planungssicherheit|Endlich ein Signal an den Mittelstand], [das war überfällig|darauf kann man aufbauen]',
  ],
  gesetz_neg_unter: [
    '[So stellt bei uns niemand mehr ein|Noch eine Belastung – wir überlegen, den Betrieb zu verkleinern]',
    '[Wieder neue Auflagen|Wieder neue Kosten], [und keiner fragt, wer das erwirtschaften soll|und das in diesen Zeiten]',
  ],
  gesetz_pos_jung: [
    '[Endlich passiert mal was für unsere Zukunft|Das gibt uns beim Berufseinstieg eine Chance]',
    '[Das ist mal ein Zeichen|Echt gut], [dass auch an uns gedacht wird|das hätte ich nicht erwartet]',
  ],
  gesetz_neg_jung: [
    '[Für unsere Generation wird es immer schwerer|Die Politik denkt nur bis zur nächsten Wahl]',
    '[Am Ende|Später] zahlen [wir|die Jungen] die Rechnung – [mal wieder|wie immer]',
  ],
  gesetz_pos_land: [
    '[Das hilft uns auf dem Land, wo jeder aufs Auto angewiesen ist|Gut, dass man auch mal an die Dörfer denkt]',
    '[Darüber freut sich das ganze Dorf|Das kommt bei uns draußen gut an], [ehrlich gesagt|kann ich sagen]',
  ],
  gesetz_neg_land: [
    '[Wer auf dem Land wohnt, zahlt drauf – wie immer|Mit Diesel und Heizöl wird das unbezahlbar]',
    '[In der Stadt wird beschlossen|Im Parlament wird entschieden], [und wir draußen zahlen|und auf dem Hof merken wir es zuerst]',
  ],
};
