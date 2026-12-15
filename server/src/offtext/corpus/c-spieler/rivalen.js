// Gebiet C – Rivalen: Sätze der acht Rivalen-Figuren (rivals.js CHARACTERS) im Ton ihres Charakters.
//   stageInterview.frage / .antwort  Interview nach großem Tagesgewinn oder -verlust (stage.js, stageinterview.js)
//   rivalen.kommentar               Kommentar zum eigenen Handel (rivals.js #say)
//   rivalen.spruch                  Spruch nach dem Battle an den Gegner (rivals.js onBattleEnd)
//   rivalen.vorlage                 Satz beim Mitzeichnen einer Gesetzesvorlage (rivals.js, Politik)
//   rivalen.lagebild                Lagebild der Figur ohne Sprachmodell (rivalmind.js lagebild)
//   rivalen.abstimmung              Begründung der Abstimmung als Debattenbeitrag (rivalmind.js decideVote)
// Die Figuren sprechen nur über ihr eigenes Depot und ihre eigene Haltung, nie als Rat an andere: keine Kauf- oder
// Verkaufsaufforderung, kein Kursziel, keine Vorhersage (forbid.js). Alle Personen und Medien sind erfunden.
import { dice, FIRMEN, BRANCHEN, spieler, MODI, nf, sp, eur } from './beispiele.js';
import { RIVALEN } from './figuren.js';
import { FORBID } from './forbid.js';

/**
 * Verbotsmuster, die wörtliche Zitate („…“) auslassen: Titel von Vorlagen und Meldungen stehen unverändert im Text
 * („Strategische Ölreserve aufstocken“) und sind keine Empfehlung der Figur – alles außerhalb der Anführungszeichen
 * wird weiter geprüft.
 */
class OhneZitat extends RegExp {
  static strip(s) { return String(s ?? '').replace(/„[^“]*“/g, '„“'); }
  [Symbol.match](s) { return super[Symbol.match](OhneZitat.strip(s)); }
  test(s) { return super.test(OhneZitat.strip(s)); }
}
const FORBID_Z = FORBID.map((re) => new OhneZitat(re.source, re.flags));

const J = (x) => JSON.stringify(x);
const OUTLETS = ['Parkettfunk Wiborien', 'Börsenmagazin Kurswechsel', 'Wiborischer Wirtschaftskanal', 'Tagesblatt Handelsplatz'];
const NAMEN = { max: 'Max Momentum', doris: 'Doris Dividende', nina: 'Nina Newsflash', kurt: 'Kurt Kontra', rita: 'Rita Rohstoff', stefan: 'Stefan Strippe', viktor: 'Viktor Value', ingrid: 'Ingrid Index' };
const charVars = (c) => Object.fromEntries(RIVALEN.map((k) => [`c_${k}`, (RIVALEN.includes(c) ? c : 'ingrid') === k]));

// ==================================================================== Interview: Frage
const FRAGE = {
  text: [{ if: 'gain', t: ['<qGain>'] }, { if: '!gain', t: ['<qLoss>'] }],
  anrede: ['{name}', '{name}, Sie sind heute Gesprächsstoff am Parkett', '{name}, schön, dass Sie Zeit haben', '{name}, danke für das Gespräch', '{name}, eine Frage vorweg', '{name}, ganz direkt gefragt'],
  gPlus: ['Plus {pct} an einem Tag', '{pct} Tagesgewinn', 'heute {pct} im Plus', 'ein Tag mit {pct} mehr im Depot', 'Ihr Depot legt heute {pct} zu', 'ein Sprung um {pct} an einem Tag', '{pct} Zuwachs bis zum Nachmittag'],
  gMinus: ['Minus {pct} an einem Tag', '{pct} Tagesverlust', 'heute {pct} im Minus', 'ein Tag mit {pct} weniger im Depot', 'Ihr Depot verliert heute {pct}', 'ein Rückgang um {pct} an einem Tag', '{pct} weniger bis zum Nachmittag'],
  topG: [{ if: 'top', t: [', vor allem dank {top}', ' – und {top} spielt dabei eine große Rolle', ', getragen von {top}', ''] }, { if: '!top', t: ['', ' – und das fast ohne große Einzelposition'] }],
  topL: [{ if: 'top', t: [', vor allem wegen {top}', ' – und {top} ist mittendrin', ', und {top} zieht kräftig mit', ''] }, { if: '!top', t: ['', ' – und das ohne große Einzelposition'] }],
  fragG: ['was ist Ihr Geheimnis', 'wie haben Sie das gemacht', 'wie fühlt sich das an', 'was steckt dahinter', 'ist das Glück oder Können', 'ist das Strategie oder Zufall', 'feiern Sie schon', 'haben Sie damit gerechnet', 'wie erklären Sie das unseren Leserinnen und Lesern'],
  fragL: ['wie geht es Ihnen', 'was ist schiefgelaufen', 'wie erklären Sie das', 'wie reagieren Sie', 'zweifeln Sie an Ihrem Stil', 'ist das Zeit für einen Strategiewechsel', 'schlafen Sie heute ruhig', 'was lernen Sie daraus', 'bleiben Sie Ihrem Stil treu'],
  qGain: ['<anrede>: <gPlus><topG> – <fragG>?', '<anrede> – <gPlus><topG>: <fragG>?'],
  qLoss: ['<anrede>: <gMinus><topL> – <fragL>?', '<anrede> – <gMinus><topL>: <fragL>?'],
};

// ==================================================================== Interview: Antwort (je Figur, Gewinn/Verlust)
const ANTWORT = {
  text: ['<a1>; <a2>.', '<a1> – <a2>.'],
  pos: [{ if: 'top', t: ['{top}', 'meine Position in {top}', 'mein Anteil an {top}'] }, { if: '!top', t: ['mein Depot', 'meine Aufstellung', 'meine Strategie'] }],
  a1: [
    { if: 'c_max & gain', t: [
      '[Wer zögert, verliert|Tempo ist alles|Der Trend war mein Freund|Mut zahlt sich aus] – [<pos> hat geliefert|ich war bei <pos> früh dabei|<pos> lief genau in meine Richtung]',
      '[Satte {pct} an einem Tag|Plus {pct}|Heute {pct} mehr]: [Das ist mein Spiel|So mag ich die Börse|Genau dafür stehe ich morgens auf], und [<pos> war der Motor|<pos> hat den Unterschied gemacht|ohne <pos> wäre es weniger gewesen]',
    ] },
    { if: 'c_max & !gain', t: [
      '[Hohes Risiko, hohe Ausschläge|Wer laut spielt, fällt auch mal laut|Das gehört zu meinem Stil] – [heute hat mich <pos> erwischt|<pos> lief gegen mich|{pct} weniger, das tut kurz weh]',
      '[Heute {pct} Minus|Ein Tag mit {pct} weniger|Minus {pct}]: [Passiert|Abgehakt|Kurz ärgern, dann weiter], [<pos> war heute nicht mein Freund|bei <pos> lag ich daneben|<pos> hat mir die Bilanz verhagelt]',
    ] },
    { if: 'c_doris & gain', t: [
      '[Geduld zahlt sich aus|Ich freue mich, aber ich bleibe ruhig|Solide Arbeit trägt Früchte] – [<pos> ist kein Strohfeuer|<pos> war eine ruhige Wahl|bei <pos> habe ich nichts überstürzt]',
      '[Ein Tag mit {pct} mehr ist schön|Ein Plus von {pct} nehme ich gern|Heute {pct} mehr, wie erfreulich], [aber wichtiger sind mir die laufenden Dividenden|doch ich messe in Jahren, nicht in Tagen|und trotzdem bleibt meine Reserve unangetastet]',
    ] },
    { if: 'c_doris & !gain', t: [
      '[Ein schlechter Tag ist noch keine schlechte Anlage|Schwankungen gehören dazu|Ich gerate nicht in Panik] – [{pct} weniger lassen mich ruhig schlafen|<pos> bleibt, wie es ist|meine Reserve ist da, die Nerven auch]',
      '[Minus {pct}|Heute {pct} weniger|Ein Tag mit {pct} Minus], [das ist ärgerlich|das notiere ich mir|das gehört zum Geschäft], [aber hektisch werde ich deswegen nicht|doch meine Dividendenwerte zahlen weiter|und morgen ist auch noch ein Tag]',
    ] },
    { if: 'c_nina & gain', t: [
      '[Meldung gelesen, gehandelt, fertig|Information ist alles|Wer zuerst liest, hat mehr vom Tag] – [bei <pos> war ich schneller als die anderen|<pos> war mein schnellster Treffer|heute hatte ich die Nachricht zuerst]',
      '[Heute {pct} Plus|Satte {pct} an einem Tag|Ein Plus von {pct}]: [Das war Lesegeschwindigkeit|Das war ein schneller Daumen|Das waren die Eilmeldungen von heute], [und <pos> hat es mir gedankt|<pos> passte genau ins Bild|der Rest war Timing]',
    ] },
    { if: 'c_nina & !gain', t: [
      '[Die Nachrichtenlage hat sich gedreht|Heute war ich einmal zu schnell|Die Meldung hielt nicht, was sie versprach] – [und ich stand bei <pos> auf der falschen Seite|<pos> hat es mir gezeigt|{pct} weniger sind die Quittung]',
      '[Minus {pct}|Heute {pct} weniger|Ein Tag mit {pct} Minus]: [Passiert, wenn man schnell ist|Das ist der Preis für Tempo|Gehört zu meinem Stil], [und <pos> war heute der Haken|<pos> hat mich ausgebremst|morgen kommen neue Meldungen]',
    ] },
    { if: 'c_kurt & gain', t: [
      '[Alle sind weggelaufen, ich bin geblieben|Die Herde lag wieder falsch|Gegen den Strom ist mein Strom] – [<pos> war mein Beweis|<pos> hat mir recht gegeben|{pct} mehr sprechen für sich]',
      '[Heute {pct} Plus|Ein Plus von {pct}|Satte {pct} an einem Tag]: [Ich habe nur gegen die Stimmung gehalten|Ich habe mich nicht von der Menge treiben lassen|Ich war wieder einmal auf der anderen Seite], [und <pos> hat es bestätigt|<pos> war der Lohn|bei <pos> sieht man es]',
    ] },
    { if: 'c_kurt & !gain', t: [
      '[Der Markt bleibt länger irrational, als man denkt|Gegen den Strom schwimmen kostet manchmal Kraft|Die Herde hatte heute die Oberhand] – [<pos> hat mich {pct} gekostet|bei <pos> halte ich trotzdem dagegen|aufgeben werde ich nicht]',
      '[Minus {pct}|Heute {pct} weniger|Ein Tag mit {pct} Minus]: [Das nehme ich in Kauf|Das ist der Preis meiner Haltung|Ich bleibe bei meiner Sicht], [auch wenn <pos> heute gegen mich lief|<pos> ändert daran nichts|die Menge irrt auch mal lange]',
    ] },
    { if: 'c_rita & gain', t: [
      '[Das große Bild stimmt|Makro schlägt Rauschen|Zinsen, Inflation, Rohstoffe – mein Modell lag richtig] – [<pos> passte genau hinein|{pct} sind die Bestätigung|bei <pos> sieht man es heute]',
      '[Heute {pct} Plus|Ein Plus von {pct}|Satte {pct} an einem Tag]: [Das ist kein Zufall, das ist Konjunktur|Das kommt vom Blick auf die großen Linien|Das zeigt, dass meine Annahmen tragen], [und <pos> war der Baustein dazu|<pos> spiegelt das wider|der Rest folgt den Daten]',
    ] },
    { if: 'c_rita & !gain', t: [
      '[Kurzfristig regiert der Zufall|Die Daten waren heute gegen mich|Ein Tag ist kein Konjunkturzyklus] – [<pos> hat {pct} gekostet|bei <pos> prüfe ich meine Annahmen|mein Bild der Wirtschaft hat sich nicht geändert]',
      '[Minus {pct}|Heute {pct} weniger|Ein Tag mit {pct} Minus]: [Ich prüfe meine Annahmen – in Ruhe|Das notiere ich im Modell|Kein Grund, das große Bild zu verwerfen], [auch wenn <pos> heute schwach war|<pos> war heute der Ausreißer|die Zinsen bleiben mein Kompass]',
    ] },
    { if: 'c_stefan & gain', t: [
      '[Politik bewegt Märkte|Wer das Parlament liest, liest die Kurse|Gute Vorbereitung zahlt sich aus] – [<pos> hat davon profitiert|bei <pos> war ich vorbereitet|{pct} sind das Ergebnis]',
      '[Heute {pct} Plus|Ein Plus von {pct}|Satte {pct} an einem Tag]: [Gute Beziehungen und gute Vorbereitung|Ich verfolge jede Lesung|Ich sitze nah an den Entscheidungen] – [mehr verrate ich nicht|<pos> spricht für sich|den Rest dürfen Sie sich denken]',
    ] },
    { if: 'c_stefan & !gain', t: [
      '[Auch in der Politik verliert man mal eine Abstimmung|Gegenwind aus dem Parlament|Heute lief die Debatte anders als gedacht] – [<pos> hat das zu spüren bekommen|{pct} weniger sind die Quittung|ich bleibe am Ball]',
      '[Minus {pct}|Heute {pct} weniger|Ein Tag mit {pct} Minus]: [Die nächste Lesung kommt bestimmt|Mehrheiten ändern sich|Politik ist ein langes Spiel], [und <pos> bleibt Teil meines Plans|<pos> war heute nur Kollateralschaden|ich arbeite schon an der nächsten Vorlage]',
    ] },
    { if: 'c_viktor & gain', t: [
      '[Bewertung schlägt Bauchgefühl|Geduld und eine saubere Rechnung|Ich halte nur, was unter Wert war] – [<pos> war zu billig, jetzt sieht es auch der Markt|<pos> hat aufgeholt|{pct} sind die Belohnung]',
      '[Heute {pct} Plus|Ein Plus von {pct}|Satte {pct} an einem Tag]: [Das ist Rechnen, nicht Raten|Das ist der Lohn der Geduld|Das Kurs-Gewinn-Verhältnis hat gesprochen], [<pos> zeigt es heute deutlich|und <pos> war der Kern|der Rest ist Wartezeit]',
    ] },
    { if: 'c_viktor & !gain', t: [
      '[Kurzfristig ist die Börse eine Abstimmungsmaschine|Billig kann noch billiger werden|Ein Tag ändert keinen inneren Wert] – [<pos> bleibt für mich, was es war|ich rechne nach und warte|{pct} weniger ändern meine Rechnung nicht]',
      '[Minus {pct}|Heute {pct} weniger|Ein Tag mit {pct} Minus]: [Langfristig zählt der Wert|Ich rechne lieber zweimal|Ungeduld ist der teuerste Fehler], [auch bei <pos>|gerade bei <pos>|und das gilt für <pos> genauso]',
    ] },
    { if: 'c_ingrid & gain', t: [
      '[Ich habe heute gar nichts gemacht|Breit gestreut, ruhig geschlafen|Nichts tun ist meine Strategie] – [der Markt hat den Rest erledigt|{pct} kamen ganz von allein|<pos> ist nur ein Teil davon]',
      '[Heute {pct} Plus|Ein Plus von {pct}|Satte {pct} an einem Tag]: [Das war der ganze Markt, nicht ich|Ich habe nicht einmal hingesehen|Dafür musste ich nichts tun], [und <pos> lief einfach mit|so funktioniert Streuung|morgen schaue ich vielleicht wieder hin]',
    ] },
    { if: 'c_ingrid & !gain', t: [
      '[Der ganze Markt fällt, mein Depot fällt mit|Langfristig gewinnt der Markt, heute ist kurzfristig|Schwankungen sind der Eintrittspreis] – [{pct} weniger, na und|<pos> gehört dazu|ich schaue morgen wieder hin, vielleicht]',
      '[Minus {pct}|Heute {pct} weniger|Ein Tag mit {pct} Minus]: [Da tue ich, was ich immer tue: nichts|Ich bleibe gelassen|Das gleicht sich über die Jahre aus], [auch <pos> ändert daran nichts|<pos> inklusive|und mein Tee wird trotzdem warm]',
    ] },
  ],
  a2: [
    { if: 'gain', t: ['[mein Stil bleibt, wie er ist|ich bleibe bei meiner Linie|am Ansatz ändere ich nichts|ich mache weiter wie bisher|abheben werde ich nicht|ich bleibe auf dem Teppich], [denn|ganz einfach:|mein Motto:|wie immer:] <ichGain>', '<ichGain>[ – das bleibt mein Motto| – daran ändert auch {pct} nichts| – so einfach ist das|, mehr steckt nicht dahinter]'] },
    { if: '!gain', t: ['[mein Stil bleibt, wie er ist|ich bleibe bei meiner Linie|am Ansatz ändere ich nichts|ich mache weiter wie bisher|umwerfen lasse ich mich nicht|ich bleibe gelassen], [denn|ganz einfach:|mein Motto:|wie immer:] <ichLoss>', '<ichLoss>[ – das bleibt mein Motto| – daran ändern auch {pct} nichts| – so einfach ist das|, mehr gibt es nicht zu sagen]'] },
  ],
  ichGain: [
    { if: 'c_max', t: ['Tempo und Mut', 'wer stillsteht, verliert', 'nur noch eine Spur lauter', 'Applaus nehme ich mit'] },
    { if: 'c_doris', t: ['Qualität und Geduld', 'die Porzellankiste bleibt heil', 'langsam, aber sicher', 'ohne Hektik'] },
    { if: 'c_nina', t: ['lesen, entscheiden, handeln', 'die nächste Eilmeldung wartet schon', 'schnell bleiben', 'Nachrichten zuerst'] },
    { if: 'c_kurt', t: ['gegen die Herde', 'die Menge darf gern weiter laufen', 'ich höre auf mich, nicht auf die anderen', 'Widerspruch ist mein Handwerk'] },
    { if: 'c_rita', t: ['das große Bild zählt', 'Zinsen zuerst', 'das Modell entscheidet', 'Daten statt Stimmung'] },
    { if: 'c_stefan', t: ['das Parlament im Blick', 'gute Vorbereitung', 'Politik ist mein Werkzeug', 'die nächste Debatte kommt'] },
    { if: 'c_viktor', t: ['rechnen statt raten', 'der Wert zählt', 'Geduld ist mein Vorteil', 'erst die Bilanz, dann der Rest'] },
    { if: 'c_ingrid', t: ['breit gestreut', 'Ruhe im Depot', 'möglichst wenig tun', 'der Markt arbeitet für mich'] },
  ],
  ichLoss: [
    { if: 'c_max', t: ['ein Rückschlag bremst mich nicht', 'wer nicht wagt, gewinnt auch nicht', 'das hole ich mir zurück', 'Risiko ist mein Revier'] },
    { if: 'c_doris', t: ['Panik ist kein Plan', 'die Reserve hält', 'gute Werte bleiben gute Werte', 'ich verliere nicht die Ruhe'] },
    { if: 'c_nina', t: ['die nächste Meldung kommt bestimmt', 'Tempo hat seinen Preis', 'aus Fehlern lerne ich schnell', 'ich lese einfach weiter'] },
    { if: 'c_kurt', t: ['recht behalten dauert manchmal', 'ich halte dagegen', 'die Herde irrt nicht ewig', 'aufgeben ist nicht mein Stil'] },
    { if: 'c_rita', t: ['ich prüfe meine Annahmen in Ruhe', 'Rauschen ist kein Signal', 'die Konjunktur denkt in Quartalen', 'das Modell bekommt ein Update, kein neues Fundament'] },
    { if: 'c_stefan', t: ['die nächste Lesung kommt', 'Mehrheiten sind beweglich', 'ich bleibe am Ball', 'Politik vergisst schnell'] },
    { if: 'c_viktor', t: ['der innere Wert ändert sich nicht über Nacht', 'ich rechne nach und warte', 'Geduld ist billiger als Hektik', 'die Bilanz zählt, nicht der Tag'] },
    { if: 'c_ingrid', t: ['nichts tun bleibt die Strategie', 'langfristig zählt anderes', 'ich schaue in einem Jahr wieder hin', 'Gelassenheit kostet nichts'] },
  ],
};

// ==================================================================== Kommentar zum eigenen Handel
const KOMM = {
  text: ['<k1>.'],
  k1: [
    { if: 'c_max & buy', t: ['{s} läuft[, und ich bin dabei|, ich springe auf|, also rein] – [der Trend ist mein Freund|wer zögert, verliert|volle Fahrt voraus|Tempo zählt]', '[Rein in {s}|{s} ist jetzt in meinem Depot|Position in {s} eröffnet] – [der Trend zeigt nach oben, und ich fahre mit|Tempo zählt|ich mag, was ich sehe|wer zögert, verliert]'] },
    { if: 'c_max & sell', t: ['{s} verliert an Schwung[, also raus und weiter|, Position geschlossen|, ich bin weg] – [der nächste Trend wartet|kein Platz für Sentimentalitäten|Tempo zählt]', '[Gewinne laufen lassen, aber nicht bei {s}|Bei {s} ist die Luft raus|{s} lahmt] – [Position zu|ich bin draußen|weiter zum nächsten Trend]'] },
    { if: 'c_max & short', t: ['{s} geht runter, und ich [verdiene mit|bin auf der anderen Seite|wette mit Absicht dagegen] – [Leerverkauf läuft|Short offen|ab geht es]', '[Der Trend bei {s} zeigt nach unten|{s} hat keinen Zug mehr|Bei {s} kippt die Stimmung] – [Leerverkauf eröffnet|ich bin short|Short gesetzt]'] },
    { if: 'c_doris & buy', t: ['{s} [zahlt verlässlich Dividende|ist ein ruhiger Wert|passt in meine Sammlung] – [ein Stück mehr für mein Depot|ich habe ein paar Anteile dazugenommen|meine Position wächst behutsam]', '[Ruhig bleiben, Qualität sammeln|Langsam, aber sicher|Ohne Hektik]: [{s} liegt jetzt etwas schwerer in meinem Depot|ein paar Anteile {s} mehr|{s} bekommt einen Platz mehr]'] },
    { if: 'c_doris & !buy', t: ['Bei {s} [nehme ich einen Teil des Gewinns mit|reduziere ich behutsam|trenne ich mich von einem Teil] – [Vorsicht ist die Mutter der Porzellankiste|man muss nicht alles ausreizen|die Reserve freut sich|ganz ohne Hektik]'] },
    { if: 'c_nina & buy', t: ['[?n:„{n}“ – das passt zu {s}][?!n:Neue Meldungslage bei {s}], [ich bin dabei|Position offen|schneller als die anderen]', '[Eilmeldung gelesen|Meldung auf dem Schirm|Nachricht verarbeitet], [{s} ist jetzt in meinem Depot|Position in {s} eröffnet|bei {s} bin ich drin][, bevor die anderen aufwachen| – Tempo ist alles|]'] },
    { if: 'c_nina & sell', t: ['[?n:„{n}“ – das schadet {s}][?!n:Die Nachrichtenlage bei {s} dreht], [also raus|Position zu|ich bin draußen]', '[Schlechte Nachrichten für {s}|Die Meldungen zu {s} kippen|{s} rutscht in die falschen Schlagzeilen] – [ich bin auf der anderen Seite|Position geschlossen|ich ziehe weiter]'] },
    { if: 'c_nina & short', t: ['[?n:„{n}“ – {s} bekommt Gegenwind][?!n:Die Nachrichtenlage bei {s} dreht], [Leerverkauf läuft|Short offen|ich bin dagegen positioniert]'] },
    { if: 'c_kurt & buy', t: ['[Alle wollen {s} loswerden|Bei {s} herrscht Panik|Die Herde flieht aus {s}], [dann nehme ich sie|genau meine Lieblingszeit|also halte ich dagegen] – [Übertreibung|Position eröffnet|wie immer gegen den Strom]'] },
    { if: 'c_kurt & sell', t: ['{s} [ist wieder normal bewertet|hat sich beruhigt|ist zurück auf Normalmaß] – [danke, Herde|Position geschlossen|mein Job ist erledigt]'] },
    { if: 'c_kurt & short', t: ['{s} [ist heiß gelaufen|glüht vor Euphorie|wird von der Menge gefeiert] – [ich halte dagegen|zu viel Jubel für meinen Geschmack|Short gesetzt]'] },
    { if: 'c_rita & buy', t: ['[Die Makrolage spricht für {s}|Zinsen und Konjunktur passen zu {s}|Mein Modell sieht {s} im Rückenwind] – [Position aufgebaut|ich bin dabei|{s} kommt ins Depot]'] },
    { if: 'c_rita & sell', t: ['Bei {s} [hat sich das Bild gedreht|passt das große Bild nicht mehr|sprechen die Daten anders] – [reduziert|Position verkleinert|ich gehe auf Abstand]'] },
    { if: 'c_rita & short', t: ['[{s} ist aus Makrosicht zu teuer|Das große Bild spricht gegen {s}|Zinsen und Konjunktur arbeiten gegen {s}] – [Short gesetzt|ich halte dagegen|Leerverkauf eröffnet]'] },
    { if: 'c_stefan & buy', t: ['[Das Parlament hat {s} im Blick|Die Gesetzgebung spielt {s} in die Hände|Politisch passt {s}] – [ich bin vorbereitet|Position aufgebaut|{s} ist jetzt in meinem Depot]'] },
    { if: 'c_stefan & sell', t: ['Bei {s} [weht politisch Gegenwind|kippt die Mehrheit|wird die Debatte rau] – [Position geschlossen|ich gehe raus|reduziert]'] },
    { if: 'c_stefan & short', t: ['[Das neue Gesetz trifft {s}|Die Debatte im Parlament geht gegen {s}|Politisch hat {s} schlechte Karten] – [ich halte dagegen|Short gesetzt|Leerverkauf eröffnet]'] },
    { if: 'c_viktor & buy', t: ['{s} [notiert für meine Rechnung zu günstig|liegt unter meinem fairen Wert|ist nach meiner Bewertung billig] – [Position aufgebaut|Geduld wird belohnt|ich nehme mir Zeit]'] },
    { if: 'c_viktor & sell', t: ['{s} [hat meinen fairen Wert erreicht|ist für meine Rechnung ausgereizt|ist jetzt voll bewertet] – [Position geschlossen|Rechnung aufgegangen|ich ziehe weiter]'] },
    { if: 'c_viktor & short', t: ['{s} [ist nach meiner Rechnung klar überbewertet|kostet mehr, als die Bilanz hergibt|ist zu teuer für das, was sie verdient] – [Short gesetzt|ich halte dagegen|Leerverkauf eröffnet]'] },
    { if: 'c_ingrid & buy', t: ['[Breit streuen, ruhig schlafen|Ein bisschen vom ganzen Markt|Nichts Besonderes, nur Streuung] – [{s} ist nachgefüllt|bei {s} habe ich nachgelegt|{s} gehört eben dazu]'] },
    { if: 'c_ingrid & !buy', t: ['[Kleines Rebalancing bei {s}|Bei {s} ziehe ich die Gewichtung gerade|{s} war etwas übergewichtet] – [mehr passiert hier nicht|weiter im Ruhemodus|zurück zum Nichtstun]'] },
  ],
};

// ==================================================================== Spruch nach dem Battle
const SPRUCH = {
  text: ['<sp1>'],
  sp1: [
    { if: 'c_max & won', t: ['[Zu langsam, {gegner}|{gegner}, das war zu zahm|Mehr Risiko, {gegner}]! [Nächstes Mal mehr wagen|Ich habe Tempo gemacht|{rMine} gegen {rTheirs} – so sieht Mut aus].', '{rMine} gegen {rTheirs} – [danke für das Duell|gut gespielt|starke Gegenwehr], {gegner}, [aber heute gehörte die Bühne mir|aber Tempo hat gewonnen|doch ich war schneller].'] },
    { if: 'c_max & !won', t: ['[Glück gehabt, {gegner}|Respekt, {gegner}|Stark gespielt, {gegner}] – [Revanche?|der Markt war heute gegen mich|nächstes Mal drehe ich auf].', '{rMine} gegen {rTheirs} – [das hole ich mir zurück|zu viel riskiert, zu wenig bekommen|heute warst du besser], {gegner}[. Revanche?|].'] },
    { if: 'c_doris & won', t: ['[Langsam, aber sicher|Ruhe gewinnt|Ohne Hektik] – [danke für das faire Duell, {gegner}|gut gespielt, {gegner}|schön war es, {gegner}] ({rMine} gegen {rTheirs}).'] },
    { if: 'c_doris & !won', t: ['[Hektik ist nichts für mich|Heute war ich zu vorsichtig|Glückwunsch, {gegner}] – [gut gespielt|verdient gewonnen|ein faires Duell] ({rMine} gegen {rTheirs})[, {gegner}|].'] },
    { if: 'c_nina & won', t: ['[Information ist alles|Schnell gelesen, schnell gewonnen|Die Meldungen waren auf meiner Seite], {gegner} – [{rMine} gegen {rTheirs}|danke fürs Duell|gern wieder].'] },
    { if: 'c_nina & !won', t: ['[[Die Nachrichtenlage war heute zäh|Heute war ich zu schnell] – [{rMine} gegen {rTheirs}|gut gespielt|nächstes Mal lese ich gründlicher][, {gegner}|]|Glückwunsch, {gegner} – [{rMine} gegen {rTheirs}|gut gespielt|nächstes Mal lese ich gründlicher]].'] },
    { if: 'c_kurt & won', t: ['[Gegen den Strom zu schwimmen zahlt sich aus|Die Herde hat wieder verloren|Widerspruch gewinnt], {gegner} – [{rMine} gegen {rTheirs}|danke für das Duell|nichts für ungut].'] },
    { if: 'c_kurt & !won', t: ['[[Der Markt bleibt länger irrational, als man denkt|Heute hatte die Herde recht] – [{rMine} gegen {rTheirs}|gut gespielt|ich bleibe trotzdem bei meiner Sicht][, {gegner}|]|Glückwunsch, {gegner} – [{rMine} gegen {rTheirs}|gut gespielt|ich bleibe trotzdem bei meiner Sicht]].'] },
    { if: 'c_rita & won', t: ['[Das große Bild schlägt das Rauschen|Makro gewinnt|Die Daten waren auf meiner Seite], {gegner} – [{rMine} gegen {rTheirs}|danke für das Duell|gut gespielt].'] },
    { if: 'c_rita & !won', t: ['[[Kurzfristig regiert der Zufall|Heute hat das Rauschen gewonnen] – [{rMine} gegen {rTheirs}|ich prüfe meine Annahmen|gut gespielt][, {gegner}|]|Glückwunsch, {gegner} – [{rMine} gegen {rTheirs}|ich prüfe meine Annahmen|gut gespielt]].'] },
    { if: 'c_stefan & won', t: ['[Gute Vorbereitung zahlt sich aus|Mehrheit gewonnen|Das war Strategie], {gegner} – [{rMine} gegen {rTheirs}|danke für das Duell|gern wieder im Plenum der Börse].'] },
    { if: 'c_stefan & !won', t: ['[[Auch in der Politik verliert man mal eine Abstimmung|Heute fehlte mir die Mehrheit] – [{rMine} gegen {rTheirs}|gut gespielt|die nächste Runde kommt][, {gegner}|]|Glückwunsch, {gegner} – [{rMine} gegen {rTheirs}|gut gespielt|die nächste Runde kommt]].'] },
    { if: 'c_viktor & won', t: ['[Bewertung schlägt Bauchgefühl|Gerechnet und gewonnen|Geduld zahlt sich aus], {gegner} – [{rMine} gegen {rTheirs}|danke für das Duell|faires Spiel].'] },
    { if: 'c_viktor & !won', t: ['[[Kurzfristig ist die Börse eine Abstimmungsmaschine|Heute hat der Tag gewonnen, nicht der Wert] – [{rMine} gegen {rTheirs}|gut gespielt|ich rechne nach][, {gegner}|]|Glückwunsch, {gegner} – [{rMine} gegen {rTheirs}|gut gespielt|ich rechne nach]].'] },
    { if: 'c_ingrid & won', t: ['[Nichts tun ist manchmal die beste Strategie|Gestreut und gewonnen|Ich habe kaum etwas gemacht], {gegner} – [{rMine} gegen {rTheirs}|danke für das Duell|nimm es gelassen].'] },
    { if: 'c_ingrid & !won', t: ['[[Langfristig gewinnt der Markt|Heute warst du schneller] – [{rMine} gegen {rTheirs}|gut gespielt|ich nehme es gelassen][, {gegner}|]|Glückwunsch, {gegner} – [{rMine} gegen {rTheirs}|gut gespielt|ich nehme es gelassen]].'] },
  ],
};

// ==================================================================== Vorlage mitzeichnen
const VORLAGE = {
  text: ['<v1>.'],
  v1: [
    { if: 'c_stefan', t: ['[„{titel}“ ist gut für Wiborien|„{titel}“ ist eine Vorlage nach meinem Geschmack|Mit „{titel}“ kommt Wiborien voran] – [und für die Börse|und für alle, die an der Börse aktiv sind|und für das Parkett][, bitte mitzeichnen|, ich habe unterschrieben – wer folgt|, meine Unterschrift steht schon]'] },
    { if: '!c_stefan', t: [
      '[„{titel}“ ist eine sinnvolle Vorlage|„{titel}“ ist vernünftig|„{titel}“ passt zu meiner Haltung] – [unterschrieben|ich zeichne mit|meine Unterschrift steht][, <vGrund>|]',
      '[Ich habe „{titel}“ mitgezeichnet|Meine Unterschrift für „{titel}“|„{titel}“ bekommt meine Unterstützung schon jetzt|Für „{titel}“ setze ich gern meinen Namen] – <vGrund>[, die Richtung stimmt|, gut für Wiborien|]',
    ] },
  ],
  vGrund: [
    { if: 'c_max', t: ['weniger Bremsen, mehr Tempo', 'endlich kommt Bewegung rein', 'mutig, so mag ich das', 'wer zögert, verliert auch im Parlament'] },
    { if: 'c_doris', t: ['solide und maßvoll', 'ohne Hektik durchdacht', 'vernünftig und verlässlich', 'eine ruhige Hand für Wiborien'] },
    { if: 'c_nina', t: ['klare Regeln, klare Meldungen', 'das wird gute Schlagzeilen geben', 'schnell umsetzbar', 'genau die richtige Nachricht zur richtigen Zeit'] },
    { if: 'c_kurt', t: ['auch wenn die Mehrheit noch zögert', 'gerade weil viele dagegen sind', 'gegen den Strom, wie immer', 'die Herde wird es noch merken'] },
    { if: 'c_rita', t: ['gut für das große Bild', 'passt zu Zinsen und Konjunktur', 'makroökonomisch stimmig', 'die Daten sprechen dafür'] },
    { if: 'c_viktor', t: ['eine Rechnung, die aufgeht', 'Kosten und Nutzen stimmen', 'nüchtern gerechnet vernünftig', 'der Wert stimmt'] },
    { if: 'c_ingrid', t: ['vernünftig und unaufgeregt', 'breit gedacht', 'nichts Aufregendes, aber richtig', 'gut für alle, nicht nur für wenige'] },
    { if: 'c_stefan', t: ['gut für das Land'] },
  ],
};

// ==================================================================== Lagebild (rivalmind.js, ohne Sprachmodell)
// Ein bis zwei Sätze aus Sicht der Figur über den Markt des Tages: Leitindex, Branchen, Konjunktur, Anlagen, Meldung,
// Gesetzgebung, eigenes Depot. Jede Figur schaut auf ihr Thema (Max: Trend, Doris: Zins und Reserve, Nina: Meldung,
// Kurt: Stimmung der Menge, Rita: Makro, Stefan: Parlament, Viktor: Bewertung, Ingrid: ganzer Markt).
const LAGE_TAIL = [
  { if: 'c_max', t: ['Tempo zählt', 'wer zögert, verliert', 'ich schaue, wo es läuft', 'Stillstand ist nichts für mich', 'ich bleibe beweglich', 'da will ich Bewegung sehen'] },
  { if: 'c_doris', t: ['kein Grund zur Eile', 'ich bleibe gelassen', 'Qualität vor Tempo', 'langsam, aber sicher', 'meine Reserve bleibt, wo sie ist', 'ich rechne in Jahren'] },
  { if: 'c_nina', t: ['ich lese weiter', 'der nächste Ticker kommt bestimmt', 'Augen auf den Schirm', 'Information ist alles', 'schnell bleiben ist alles', 'die nächste Meldung wartet schon'] },
  { if: 'c_kurt', t: ['mir ist die Menge zu einig', 'die Herde irrt öfter, als sie denkt', 'ich höre auf mich, nicht auf die anderen', 'Widerspruch ist mein Handwerk', 'ich schaue andersherum', 'wo alle hinschauen, schaue ich weg'] },
  { if: 'c_rita', t: ['das große Bild zählt', 'Daten statt Stimmung', 'das Modell entscheidet', 'Zinsen zuerst', 'ich prüfe meine Annahmen', 'Konjunktur denkt in Quartalen'] },
  { if: 'c_stefan', t: ['das Parlament hat das letzte Wort', 'Politik bewegt Märkte', 'ich bin vorbereitet', 'mehr verrate ich nicht', 'die nächste Lesung kommt', 'Mehrheiten sind beweglich'] },
  { if: 'c_viktor', t: ['ich rechne nach', 'der Wert zählt, nicht der Tag', 'Geduld ist billiger als Hektik', 'erst die Bilanz, dann der Rest', 'rechnen statt raten', 'Kurse schwanken, Bilanzen weniger'] },
  { if: 'c_ingrid', t: ['mir doch egal', 'ich tue weiter nichts', 'Streuung erledigt den Rest', 'Ruhe im Depot', 'der Markt arbeitet für mich', 'ich schaue nächste Woche wieder hin'] },
];
const LAGE = {
  text: ['<kern>.', { w: 2, t: '<kern>. <zweit>' }, '<zweit> <kern>.'],
  kern: [
    // ---- Max Momentum: Trend und Tempo
    { if: 'c_max & auf', t: [
      '[Tempo|Rückenwind|Zug|Schwung] auf dem Parkett: [der WIBO-10|der Leitindex] [steht bei|notiert bei|liegt bei] {fx.iw} Punkten, {fx.ic} – [genau mein Wetter|da ist Musik drin|so mag ich den Markt|da bleibe ich am Gas]',
      '[?best:{best.name} [zieht|rennt|prescht] mit {fx.bc} [davon|nach vorn|vorneweg], ][der Leitindex|der WIBO-10] [macht|schafft|holt] {fx.ic} – [wer jetzt bremst, verpasst die Fahrt|das ist mein Revier|Trend ist Trend|ich fahre mit]',
    ] },
    { if: 'c_max & ab', t: [
      '[Bremsspuren beim WIBO-10|Rückwärtsgang auf dem Parkett|Der Leitindex rutscht|Gegenwind am Parkett]: {fx.ic} auf {fx.iw} Punkte – [Zeit für schnelle Reflexe|ich drehe mich mit dem Wind|wer stur bleibt, zahlt drauf|jetzt zählt Tempo in die andere Richtung]',
      '[?worst:{worst.name} [sackt|rauscht|fällt] um {fx.wa} ab, ][der WIBO-10|der Leitindex] [liegt bei|steht bei] {fx.ic} – [der Trend hat gedreht, ich auch|Sentimentalität kann ich mir nicht leisten|kein Grund, stehen zu bleiben|ich spiele das Tempo andersherum]',
    ] },
    { if: 'c_max & ruhig', t: [
      '[Zu zahm|Viel zu ruhig|Schnarchtag|Stillstand]: [der WIBO-10|der Leitindex] [steht bei|liegt bei] {fx.iw} Punkten ({fx.ic}) – [ich warte auf den nächsten Ausbruch|da schlafen mir die Finger ein|so kommt keiner voran|wo bleibt der Trend]',
      '[Nur|Gerade mal|Magere] {fx.ic} beim [Leitindex|WIBO-10][?best:, immerhin {best.name} mit {fx.bc}] – [da regt sich wenigstens etwas|mehr Bewegung, bitte|ich suche, wo es läuft|das reicht mir nicht]',
    ] },
    // ---- Doris Dividende: Zins, Inflation, Reserve
    { if: 'c_doris & makro', t: [
      '[Leitzins {fx.zins}, Inflation {fx.infl}|Bei einem Leitzins von {fx.zins} und {fx.infl} Inflation|Mit {fx.zins} Leitzins im Rücken und {fx.infl} Teuerung] – [ich halte meine Reserve beisammen|meine Dividendenwerte bleiben, wo sie sind|kein Grund für Hektik|ich sortiere in Ruhe|die Anleihen in meinem Depot tun ihren Dienst]',
    ] },
    { if: 'c_doris & auf', t: ['[Der WIBO-10 legt {fx.ia} zu|Ein Plus von {fx.ia} beim Leitindex|{fx.ic} beim WIBO-10, {fx.iw} Punkte] – [schön, aber ich bleibe ruhig|erfreulich, doch ich messe in Jahren|das freut mich, ändert aber meinen Plan nicht|ich nehme es dankend und bleibe bei meiner Linie]'] },
    { if: 'c_doris & ab', t: ['[Der WIBO-10 gibt {fx.ia} nach|{fx.ia} weniger beim Leitindex|Ein Minus von {fx.ia} beim WIBO-10] – [Schwankungen gehören dazu|meine Reserve ist da, die Nerven auch|Panik ist kein Plan|gute Werte bleiben gute Werte]'] },
    { if: 'c_doris & ruhig', t: ['[Ruhiger Tag|Gemächlicher Handel|Ein stiller Tag]: [der WIBO-10|der Leitindex] [steht bei|liegt bei] {fx.iw} Punkten ({fx.ic}) – [genau mein Tempo|so mag ich die Börse|da kann man in Ruhe nachrechnen|die Porzellankiste bleibt heil]'] },
    { if: 'c_doris & inflHoch & makro', w: 2, t: ['[Die Inflation liegt mit {fx.infl} über dem Ziel von {fx.ziel}|{fx.infl} Inflation bei einem Ziel von {fx.ziel}|Mit {fx.infl} ist die Teuerung über dem Ziel von {fx.ziel}] – [da achte ich besonders auf Qualität|verlässliche Ausschüttungen sind mir jetzt doppelt lieb|meine Porzellankiste bleibt gut gepolstert|ich halte die Reserve beisammen]'] },
    // ---- Nina Newsflash: die Meldung des Tages
    { if: 'c_nina & meldung', w: 3, t: [
      '„{meldung}“ – [das ist heute die Meldung|darum dreht sich mein Tag|das lese ich zuerst|daran hängt heute alles|das steht ganz oben auf meinem Schirm][, der WIBO-10 steht bei {fx.ic}|, Leitindex {fx.ic}|, und der Markt macht {fx.ic}|]',
      '[Meine Eilmeldung des Tages|Ganz oben auf meinem Schirm|Erste Zeile im Ticker|Schlagzeile Nummer eins]: „{meldung}“[ – der Markt reagiert mit {fx.ic}| – und der WIBO-10 macht {fx.ic}| – {fx.iw} Punkte beim Leitindex|]',
    ] },
    { if: 'c_nina & !meldung', t: ['[Dünne Nachrichtenlage|Wenig Neues im Ticker|Funkstille in den Eilmeldungen|Kaum Schlagzeilen] – [der WIBO-10 steht bei {fx.iw} Punkten ({fx.ic})|der Leitindex liegt bei {fx.ic}|der WIBO-10 macht {fx.ic}], [ich warte auf die nächste Schlagzeile|ich halte die Augen offen|der nächste Knall kommt bestimmt|ich lese trotzdem alles]'] },
    { if: 'c_nina & best & worst', t: ['[Gewinner des Tages|Liebling der Schlagzeilen|Vorn im Ticker]: {best.name} mit {fx.bc}, [Verlierer|hinten] {worst.name} mit {fx.wc} – [ich lese weiter|Tempo bleibt alles|jetzt zählt, wer zuerst reagiert|die Meldungen dazu kommen noch]'] },
    // ---- Kurt Kontra: die Stimmung der Menge
    { if: 'c_kurt & auf', t: ['[Alle jubeln|Überall Feierlaune|Die Herde ist euphorisch|Die Menge feiert]: [der WIBO-10 macht|der Leitindex macht|Leitindex] {fx.ic}[?best:, {best.name} sogar {fx.bc}] – [mir ist das zu laut|genau dann werde ich vorsichtig|ich schaue auf die andere Seite|so viel Einigkeit macht mich misstrauisch]'] },
    { if: 'c_kurt & ab', t: ['[Die Herde flieht|Überall Angst|Panik in der Menge|Alle rennen zum Ausgang]: [der WIBO-10 macht|der Leitindex macht|Leitindex] {fx.ic}[?worst:, {worst.name} sogar {fx.wc}] – [genau meine Lieblingszeit|da werde ich neugierig|da wird es für mich interessant|wenn alle rennen, bleibe ich stehen]'] },
    { if: 'c_kurt & ruhig', t: ['[Keiner traut sich|Alle warten ab|Langeweile in der Herde|Die Menge döst]: [der WIBO-10 steht bei|der Leitindex steht bei] {fx.iw} Punkten ({fx.ic}) – [ich schaue, wo die Menge zu sicher ist|irgendwo übertreibt immer jemand|mein Moment kommt, wenn alle rennen|ruhige Herden werden schnell nervös]'] },
    { if: 'c_kurt & best & worst', t: ['[Gefeiert wird|Die Menge liebt|Alle reden über] {best.name} ({fx.bc}), [gemieden wird|niemand will|links liegen bleibt] {worst.name} ({fx.wc}) – [ich höre auf mich, nicht auf die anderen|genau deshalb schaue ich andersherum|Widerspruch ist mein Handwerk|die Herde hat ihre Lieblinge, ich nicht]'] },
    // ---- Rita Rohstoff: Makro und Anlagen
    { if: 'c_rita & !makro', t: ['[Ohne frische Konjunkturdaten|Bis neue Daten kommen] [schaue ich auf den WIBO-10: {fx.ic} bei {fx.iw} Punkten|bleibt mir der Leitindex mit {fx.ic}] – [ich warte auf das große Bild|Rauschen ist kein Signal|das Modell braucht Futter]'] },
    { if: 'c_rita & makro', w: 2, t: [
      '[Das große Bild|Mein Makrobild|Die Lage in Zahlen|Makro kompakt]: Leitzins {fx.zins}, Inflation {fx.infl} bei {fx.ziel} Ziel, Wachstum {fx.bip}[ – <ritaUrteil>|]',
      '[Arbeitslosigkeit {fx.alo}, Wachstum {fx.bip}|Mit {fx.bip} Wachstum und {fx.alo} Arbeitslosigkeit|Wachstum {fx.bip}, Arbeitslosigkeit {fx.alo}] – [die Konjunktur denkt in Quartalen, nicht in Tagen|Daten statt Stimmung|der WIBO-10 mit {fx.ic} ist da nur Rauschen|<ritaUrteil>]',
    ] },
    { if: 'c_rita & anl', w: 2, t: ['[{anl.name} bewegt sich um {fx.ac}|Abseits der Aktien fällt {anl.name} mit {fx.ac} auf|{anl.name} {fx.ac}, WIBO-10 {fx.ic}|Bei den Anlagen sticht {anl.name} mit {fx.ac} heraus] – [das passt in mein Modell|das notiere ich im Modell|Rauschen oder Signal, das prüfe ich|<ritaUrteil>]'] },
    // ---- Stefan Strippe: das Parlament
    { if: 'c_stefan & vorlage', w: 3, t: [
      '„{vl.titel}“ [liegt im Parlament|steht auf der Tagesordnung|ist in Arbeit|geht durchs Verfahren][, Chance auf Annahme {fx.chance}|, ich zähle {fx.chance} Chance|] – [ich bin vorbereitet|Politik bewegt Märkte|ich verfolge jede Lesung|mehr verrate ich nicht]',
      '[Mein Blick geht ins Parlament|Im Parlament spielt die Musik|Das Plenum ist mein Ticker|Ich schaue ins Plenum]: „{vl.titel}“ mit {fx.chance} Chance[ – die Börse wird es merken| – der WIBO-10 mit {fx.ic} ahnt noch nichts| – ich bin vorbereitet|]',
    ] },
    { if: 'c_stefan & !vorlage', t: ['[Im Parlament ist es still|Keine Vorlage auf dem Tisch|Die Abgeordneten machen Pause|Funkstille im Plenum] – [der WIBO-10 steht bei {fx.iw} Punkten ({fx.ic})|der Leitindex liegt bei {fx.ic}|der Markt macht {fx.ic}], [ich nutze die Zeit für Gespräche|die nächste Vorlage kommt bestimmt|ich arbeite schon an der nächsten|Ruhe vor der nächsten Debatte]'] },
    // ---- Viktor Value: Bewertung
    { if: 'c_viktor & worst', t: ['{worst.name} [gibt {fx.wa} nach|verliert {fx.wa}|rutscht um {fx.wa} ab][, der WIBO-10 {fx.ic}|] – [ich rechne nach, ob das schon billig ist|günstiger heißt noch nicht billig|jetzt wird es für meine Rechnung interessant|ich vergleiche Kurs und Bilanz]'] },
    { if: 'c_viktor & best', t: ['{best.name} [legt {fx.ba} zu|steigt um {fx.ba}|zieht um {fx.ba} an][, der WIBO-10 {fx.ic}|] – [teurer heißt nicht wertvoller|ich rechne lieber zweimal|die Bewertung läuft dem Wert manchmal davon|Begeisterung ist keine Bilanz]'] },
    { if: 'c_viktor', t: [
      '[WIBO-10 {fx.ic} bei {fx.iw} Punkten|Leitindex {fx.ic}|Der WIBO-10 steht bei {fx.iw} Punkten] – [ein Tag ändert keinen inneren Wert|Kurse schwanken, Bilanzen weniger|ich halte mich an die Rechnung, nicht an den Tag|Geduld ist mein Vorteil]',
      { if: 'makro', t: 'Bei {fx.zins} Leitzins [muss jede Bewertung ihre Rendite erst verdienen|rechne ich mit spitzem Stift|zählt jeder Euro Gewinn doppelt|schaue ich genau auf das Kurs-Gewinn-Verhältnis]' },
    ] },
    // ---- Ingrid Index: der ganze Markt
    { if: 'c_ingrid', w: 2, t: ['[Der WIBO-10 steht bei {fx.iw} Punkten ({fx.ic})|Der ganze Markt macht heute {fx.ic}|Leitindex {fx.ic}|{fx.ic} beim WIBO-10] – [mein Depot schwimmt mit|ich habe nichts zu tun|na und|ich trinke meinen Tee|das gleicht sich über die Jahre aus]'] },
    { if: 'c_ingrid & best & worst', w: 2, t: [
      '[Ob {best.name} mit {fx.bc} vorn liegt oder {worst.name} mit {fx.wc} hinten|{best.name} {fx.bc}, {worst.name} {fx.wc}|Vorn {best.name}, hinten {worst.name}] – [mir ist das ziemlich egal|ich habe von allem ein bisschen|das gleicht sich aus|Hauptsache breit gestreut]',
    ] },
    { if: 'c_ingrid & pos', t: ['[Ich halte {depot.n} {depot.n|num:Position:Positionen}|{depot.n} {depot.n|num:Position:Positionen}, breit gestreut|Mein Depot: {depot.n} {depot.n|num:Wert:Werte}] – [heute wieder nichts zu tun|der Markt arbeitet für mich|Streuung erledigt den Rest|ich schaue in einem Monat wieder hin]'] },
  ],
  ritaUrteil: [
    { if: 'inflHoch', t: ['die Notenbank hat noch Arbeit', 'die Teuerung bleibt das Thema', 'die Zinsen bleiben mein Kompass'] },
    { if: '!inflHoch', t: ['die Teuerung ist im Griff', 'das Bild ist stimmig', 'die Zinsen bleiben mein Kompass'] },
    { if: 'bipSchwach', t: ['die Konjunktur lahmt', 'das Wachstum ist dünn'] },
  ],
  zweit: [
    { if: 'best & worst', t: '[Vorn|An der Spitze|Ganz oben] {best.name} mit {fx.bc}, [hinten|am Ende|ganz unten] {worst.name} mit {fx.wc} – <tail>.' },
    { if: 'anl & !c_rita', t: '[Abseits der Aktien|Bei den Anlagen|Nebenbei] [steht|liegt] {anl.name} bei {fx.ac} – <tail>.' },
    { if: '!c_doris & !c_rita & makro', t: '[Leitzins {fx.zins}, Inflation {fx.infl}|Der Leitzins liegt bei {fx.zins}, die Inflation bei {fx.infl}|Zins {fx.zins}, Teuerung {fx.infl}] – <tail>.' },
    { if: 'meldung & !c_nina', w: 2, t: '[In den Nachrichten|Im Ticker|Auf allen Kanälen|Gesprächsthema]: „{meldung}“ – <tail>.' },
    { if: 'vorlage & !c_stefan', w: 2, t: '[Im Parlament|Im Plenum|In der Gesetzgebung] [liegt|steht] „{vl.titel}“ mit {fx.chance} Chance – <tail>.' },
    { if: 'pos & !c_ingrid', w: 2, t: '[Größte Position bei mir|Mein dickster Brocken|Am schwersten wiegt bei mir|Ganz vorn in meinem Depot]: {pos.name} mit {fx.panteil}[?pos.short: (short)] – <tail>.' },
    { if: 'bar', t: '[Bei mir liegt gerade alles in bar|Mein Depot ist gerade reines Bargeld|Ich sitze komplett auf Bargeld] – <tail>.' },
  ],
  tail: LAGE_TAIL,
};

// ==================================================================== Begründung der Abstimmung (rivalmind.js decideVote)
// Ein bis zwei Sätze als Debattenbeitrag: Ja oder Nein, Grund (eigenes Depot in betroffenen Branchen oder Haltung zur
// politischen Achse der Vorlage), dazu ein Fakt der Vorlage (Gewinnwirkung, Haushalt, Rechtsrisiko, Chance) im Ton der Figur.
const ABST_TAIL = [
  { if: 'c_max', t: ['wer zögert, verliert auch im Parlament', 'Tempo, bitte', 'so einfach ist das', 'ich mag klare Ansagen'] },
  { if: 'c_doris', t: ['ganz ohne Hektik entschieden', 'Vorsicht ist die Mutter der Porzellankiste', 'mit ruhiger Hand', 'solide geht vor'] },
  { if: 'c_nina', t: ['das wird Schlagzeilen geben', 'ich habe alle Meldungen dazu gelesen', 'schnell entschieden, gut informiert', 'die Nachrichtenlage ist eindeutig'] },
  { if: 'c_kurt', t: ['auch wenn die Mehrheit anders denkt', 'die Herde darf gern anders stimmen', 'gegen den Strom, wie immer', 'Widerspruch gehört dazu'] },
  { if: 'c_rita', t: ['das große Bild entscheidet', 'die Daten sprechen dafür', 'makroökonomisch gedacht', 'Zinsen und Konjunktur im Blick'] },
  { if: 'c_stefan', t: ['ich habe die Lesungen genau verfolgt', 'Politik ist ein langes Spiel', 'die Mehrheit steht noch nicht', 'gut vorbereitet, wie immer'] },
  { if: 'c_viktor', t: ['nüchtern gerechnet', 'Kosten und Nutzen sind abgewogen', 'erst rechnen, dann abstimmen', 'die Rechnung ist eindeutig'] },
  { if: 'c_ingrid', t: ['ganz unaufgeregt', 'ohne großes Theater', 'mehr gibt es dazu nicht zu sagen', 'und dann zurück zum Nichtstun'] },
];
const ABST = {
  text: ['<a1>', { w: 2, t: '<a1> <a2>' }, '<a2> <a1>'],
  a1: [
    { if: 'ja', t: ['<jaAuf> – <grund>[, <tail>|].', '<grund>: <jaAuf>[ – <tail>|].'] },
    { if: '!ja', t: ['<neinAuf> – <grund>[, <tail>|].', '<grund>: <neinAuf>[ – <tail>|].'] },
  ],
  jaAuf: ['Ja zu „{titel}“', 'Meine Stimme für „{titel}“', 'Ich stimme für „{titel}“', '„{titel}“ bekommt mein Ja', 'Für „{titel}“ hebe ich die Hand', 'Mein Ja für „{titel}“ steht'],
  neinAuf: ['Nein zu „{titel}“', 'Meine Stimme gegen „{titel}“', 'Ich stimme gegen „{titel}“', '„{titel}“ bekommt mein Nein', 'Gegen „{titel}“ stimme ich', 'Mein Nein zu „{titel}“ steht'],
  grund: [
    { if: 'depot & ja', t: ['[für meine Position|für mein Engagement|für meine {dep.betrag}] in {dep.name} [ist das gut|bringt das Rückenwind|zahlt sich das aus]', 'meine Position in {dep.name} ({dep.betrag}) [hat davon etwas|bekommt Rückenwind|profitiert davon]', 'ich habe {dep.betrag} in {dep.name}[, und das hilft dort|, und dazu passt die Vorlage]'] },
    { if: 'depot & !ja', t: ['[für meine Position|für mein Engagement|für meine {dep.betrag}] in {dep.name} [wäre das schlecht|wäre das Gegenwind|ginge das nach hinten los]', 'meine Position in {dep.name} ({dep.betrag}) [hätte das Nachsehen|bekäme Gegenwind|würde darunter leiden]', 'ich habe {dep.betrag} in {dep.name}[, und dort würde das schaden|, und dazu passt die Vorlage nicht]'] },
    { if: 'haltung & ja', t: ['[das passt zu meiner Haltung bei|das entspricht meiner Linie bei|so sehe ich das auch beim Thema] {achseWort}', '[bei|beim Thema] {achseWort} [geht das in die richtige Richtung|stimmt die Richtung|ziehen wir am selben Strang]'] },
    { if: 'haltung & !ja', t: ['[das passt nicht zu meiner Haltung bei|das widerspricht meiner Linie bei|so sehe ich das nicht beim Thema] {achseWort}', '[bei|beim Thema] {achseWort} [geht das in die falsche Richtung|stimmt die Richtung nicht|ziehe ich am anderen Ende]'] },
  ],
  a2: [
    { if: 'wirk', t: ['[Die Gewinnwirkung für {w1.name} liegt bei {fx.w1}|Für {w1.name} steht eine Gewinnwirkung von {fx.w1} im Raum|{w1.name}: {fx.w1} Gewinnwirkung][?w2:, für {w2.name} {fx.w2}] – <tail2>.'] },
    { if: 'teuer', t: ['[Billig ist die Vorlage nicht|Die Vorlage kostet den Haushalt einiges|Für die Staatskasse wird die Vorlage teuer] – <tail2>.'] },
    { if: 'einnahme', t: ['[Dem Haushalt bringt die Vorlage Geld|Die Staatskasse nimmt mit der Vorlage ein|Für den Haushalt ist die Vorlage ein Plus] – <tail2>.'] },
    { if: 'rechtlich', t: ['[Rechtlich steht die Vorlage auf wackligen Beinen|Das Verfassungsgericht könnte noch mitreden|Rechtlich ist sie nicht ohne Risiko] – <tail2>.'] },
    { t: ['[Die Chance auf Annahme liegt bei {fx.chance}|Ich zähle {fx.chance} Chance auf eine Mehrheit|Mit {fx.chance} Chance ist noch alles offen][?partei:, die {partei} entscheidet mit|] – <tail2>.'] },
  ],
  tail: ABST_TAIL,
  tail2: [
    { if: 'c_max', t: ['mich interessiert vor allem das Tempo', 'Hauptsache, es geht voran', 'Zaudern bringt nichts'] },
    { if: 'c_doris', t: ['solide muss es sein', 'ich wäge in Ruhe ab', 'Maß halten ist mir wichtig'] },
    { if: 'c_nina', t: ['die Meldungen dazu habe ich alle gelesen', 'das steht morgen in jeder Zeitung', 'ich bleibe an der Nachrichtenlage dran'] },
    { if: 'c_kurt', t: ['die Mehrheit sieht das vielleicht anders', 'mir ist die Stimmung im Saal egal', 'ich bleibe bei meiner Sicht'] },
    { if: 'c_rita', t: ['das gehört ins große Bild', 'die Konjunktur wird es zeigen', 'das Modell sagt dasselbe'] },
    { if: 'c_stefan', t: ['ich kenne die Mehrheiten', 'die Fraktionen wissen, wo ich stehe', 'die nächste Lesung entscheidet'] },
    { if: 'c_viktor', t: ['am Ende zählt die Rechnung', 'Kosten und Nutzen müssen stimmen', 'ich rechne es gern vor'] },
    { if: 'c_ingrid', t: ['mehr muss man dazu nicht wissen', 'ich bleibe gelassen', 'das gleicht sich über die Jahre aus'] },
  ],
};

const VORLAGEN = ['Gesetz zur Stärkung des Mittelstands', 'Börsenumsatzsteuer', 'Hafenausbaugesetz', 'Gesetz über saubere Energie', 'Steuerentlastung für Familien', 'Digitalgesetz', 'Gesetz zur Bahnreform', 'Bürokratieabbaugesetz', 'Förderprogramm Industrie', 'Sonderabgabe Banken', 'Klimaschutzauflagen Energie', 'Grüne Investitionsoffensive'];
const bsp = (salt, f) => (i) => { const d = dice(i, salt); return f(d); };

export const RIVALEN_ZWECKE = {
  /** Interviewfrage. Daten: {dir: gain|loss, pct („4,2 %“), name, outlet, top (Firmenname)|null} */
  'stageInterview.frage': {
    label: 'Rivalen-Interview: Frage', llm: 'stageInterview', len: [20, 220],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ gain: d.dir === 'gain', top: d.top ?? null }),
    rules: FRAGE,
    beispiel: bsp('iq', (d) => { const c = d.one(RIVALEN); return { dir: d.r() < 0.5 ? 'gain' : 'loss', pct: `${nf(d.num(3, 12, 1), 1)} %`, name: NAMEN[c], outlet: d.one(OUTLETS), top: d.r() < 0.85 ? d.one(FIRMEN).name : null }; }),
  },
  /** Interviewantwort im Ton der Figur. Daten: {char, dir, pct, name, top|null} */
  'stageInterview.antwort': {
    label: 'Rivalen-Interview: Antwort', llm: 'stageInterview', len: [40, 360],
    check: { facts: (d) => J(d), forbid: [FORBID[1]] },
    vars: (d) => ({ ...charVars(d.char), gain: d.dir === 'gain', top: d.top ?? null }),
    rules: ANTWORT,
    beispiel: bsp('ia', (d) => { const c = d.one(RIVALEN); return { char: c, dir: d.r() < 0.5 ? 'gain' : 'loss', pct: `${nf(d.num(3, 12, 1), 1)} %`, name: NAMEN[c], top: d.r() < 0.85 ? d.one(FIRMEN).name : null }; }),
  },
  /** Kommentar zum eigenen Handel. Daten: {char, art: buy|sell|short, s (Firmenname), n (Schlagzeile)|null} */
  'rivalen.kommentar': {
    label: 'Rivalen: Kommentar zum eigenen Handel', llm: 'rivalSay', len: [20, 260],
    check: { facts: (d) => J(d), forbid: [FORBID[1]] },
    vars: (d) => ({ ...charVars(d.char), buy: d.art === 'buy', sell: d.art === 'sell', short: d.art === 'short', n: d.n ?? null }),
    rules: KOMM,
    beispiel: bsp('rk', (d) => { const c = d.one(RIVALEN); return { char: c, art: d.one(['buy', 'buy', 'sell', 'short']), s: d.one(FIRMEN).name, n: c === 'nina' && d.r() < 0.8 ? d.one(['Auftragsbücher gut gefüllt', 'Werk steht still', 'Neue Großkundin gewonnen', 'Prüfung durch die Aufsicht', 'Rekordquartal gemeldet']) : null }; }),
  },
  /** Spruch nach dem Battle an den Gegner. Daten: {char, won, gegner, rMine („+1,20 %“), rTheirs, modus} */
  'rivalen.spruch': {
    label: 'Rivalen: Spruch nach dem Battle', llm: 'rivalSay', len: [15, 220],
    check: { facts: (d) => J(d), forbid: FORBID },
    vars: (d) => ({ ...charVars(d.char), won: !!d.won }),
    rules: SPRUCH,
    beispiel: bsp('rs', (d) => { const c = d.one(RIVALEN); const a = d.num(-6, 9, 2), b = d.num(-6, 9, 2); const won = d.r() < 0.5; return { char: c, won, gegner: spieler(d), rMine: sp(won ? Math.max(a, b) : Math.min(a, b), 2), rTheirs: sp(won ? Math.min(a, b) : Math.max(a, b), 2), modus: d.one(MODI) }; }),
  },
  /** Satz beim Mitzeichnen einer Gesetzesvorlage. Daten: {char, titel} */
  'rivalen.vorlage': {
    label: 'Rivalen: Vorlage mitzeichnen', llm: 'rivalSay', len: [15, 220],
    check: { facts: (d) => J(d), forbid: FORBID_Z },
    vars: (d) => charVars(d.char),
    rules: VORLAGE,
    beispiel: bsp('rv', (d) => ({ char: d.one(RIVALEN), titel: d.one(['Gesetz zur Stärkung des Mittelstands', 'Börsenumsatzsteuer', 'Hafenausbaugesetz', 'Gesetz über saubere Energie', 'Steuerentlastung für Familien', 'Digitalgesetz', 'Gesetz zur Bahnreform', 'Bürokratieabbaugesetz']) })),
  },

  /**
   * Lagebild der Figur (ein bis zwei Sätze) aus öffentlichen Daten. Daten: {char, idx: {wert, chg}, best/worst: {name
   * (Branche), chg}|null, zins, infl, ziel, bip, alo (alle in %), anlage: {name, chg}|null, meldung|null,
   * vorlage: {titel, chance (0–100)}|null, depot: {n, top: {name, long, anteil (0–100)}|null}}
   */
  'rivalen.lagebild': {
    label: 'Rivalen: Lagebild', len: [40, 280],
    check: { facts: (d, v) => `${J(d)} ${J(v.fx)} WIBO-10`, forbid: FORBID_Z },
    vars: (d) => {
      const c = Number(d.idx?.chg) || 0;
      const pc = (x, k = 1) => (Number.isFinite(Number(x)) ? `${nf(Number(x), k)} %` : '');
      const top = d.depot?.top ?? null;
      return {
        ...charVars(d.char), auf: c >= 0.3, ab: c <= -0.3, ruhig: Math.abs(c) < 0.3,
        best: d.best ?? null, worst: d.worst && d.worst.name !== d.best?.name ? d.worst : null, anl: d.anlage ?? null, meldung: d.meldung ?? null, vl: d.vorlage ?? null, vorlage: !!d.vorlage,
        pos: top ? { name: top.name, short: !top.long } : null, bar: !!d.depot && !d.depot.n, depot: { n: d.depot?.n ?? 0 },
        makro: [d.zins, d.infl, d.ziel, d.bip, d.alo].every((x) => x != null && Number.isFinite(Number(x))),
        inflHoch: Number(d.infl) > Number(d.ziel) + 0.8, bipSchwach: Number(d.bip) < 0.5,
        fx: {
          iw: Math.round(Number(d.idx?.wert) || 0).toLocaleString('de-DE'), ic: sp(c, 1), ia: pc(Math.abs(c)),
          bc: d.best ? sp(d.best.chg, 1) : '', ba: d.best ? pc(Math.abs(d.best.chg)) : '', wc: d.worst ? sp(d.worst.chg, 1) : '', wa: d.worst ? pc(Math.abs(d.worst.chg)) : '',
          ac: d.anlage ? sp(d.anlage.chg, 1) : '', zins: pc(d.zins, 2), infl: pc(d.infl), ziel: pc(d.ziel, 0), bip: pc(d.bip), alo: pc(d.alo),
          chance: d.vorlage ? `${Math.round(d.vorlage.chance)} %` : '', panteil: top ? `${Math.round(top.anteil)} % des Depots` : '',
        },
      };
    },
    rules: LAGE,
    beispiel: bsp('rl', (d) => {
      const [a, b] = d.some(BRANCHEN, 2);
      const chg = d.one([d.num(-2.5, -0.3, 2), d.num(-0.29, 0.29, 2), d.num(0.3, 2.5, 2)]);
      const n = d.r() < 0.15 ? 0 : d.int(1, 9);
      return {
        char: d.one(RIVALEN), idx: { wert: d.num(8000, 14000, 0), chg },
        best: d.r() < 0.9 ? { name: a.name, chg: d.num(0.1, 3.5, 2) } : null, worst: d.r() < 0.9 ? { name: b.name, chg: -d.num(0.1, 3.5, 2) } : null,
        zins: d.num(0.5, 6, 2), infl: d.num(0.5, 7, 1), ziel: 2, bip: d.num(-1.5, 3.5, 1), alo: d.num(3, 9, 1),
        anlage: d.r() < 0.7 ? { name: d.one(['Rohöl', 'Erdgas', 'Gold', 'der WiboCoin', 'der Dollar', 'die zehnjährige Staatsanleihe']), chg: d.one([-1, 1]) * d.num(0.2, 6, 2) } : null,
        meldung: d.r() < 0.6 ? `${d.one(FIRMEN).name}: ${d.one(['Auftragsbücher gut gefüllt', 'Werk steht still', 'neue Großkundin gewonnen', 'Prüfung durch die Aufsicht', 'Rekordquartal gemeldet', 'Vorstand tritt zurück', 'Streik im Hauptwerk'])}` : null,
        vorlage: d.r() < 0.5 ? { titel: d.one(VORLAGEN), chance: d.int(15, 90) } : null,
        depot: { n, top: n ? { name: d.one(FIRMEN).name, long: d.r() < 0.8, anteil: d.int(5, 40) } : null },
      };
    }),
  },
  /**
   * Begründung der Abstimmung als Debattenbeitrag. Daten: {char, ja, titel, achse (markt|staat|oeko), grund (depot|haltung),
   * wirkung: [{name (Branche), chg (Gewinnwirkung in %)}], depot: {name (Branche), long, betrag („12.000 €“)}|null,
   * kosten (Haushalt: > 0 kostet, < 0 bringt ein), rechtlich (bool), chance (0–100), partei (Kürzel)|null}
   */
  'rivalen.abstimmung': {
    label: 'Rivalen: Begründung der Abstimmung', len: [30, 280],
    check: { facts: (d, v) => `${J(d)} ${J(v.fx)}`, forbid: FORBID_Z },
    vars: (d) => {
      const w = (d.wirkung ?? []).filter((x) => x && Number.isFinite(Number(x.chg)));
      return {
        ...charVars(d.char), ja: !!d.ja, depot: d.grund === 'depot' && !!d.depot, haltung: !(d.grund === 'depot' && d.depot),
        dep: d.depot ?? null, achseWort: { markt: 'Markt und Wettbewerb', staat: 'Staat und Haushalt', oeko: 'Umwelt und Klima' }[d.achse] ?? 'Wirtschaft',
        wirk: !!w.length, w1: w[0] ?? null, w2: w[1] ?? null, teuer: Number(d.kosten) >= 0.2, einnahme: Number(d.kosten) < 0, rechtlich: !!d.rechtlich, partei: d.partei ?? null,
        fx: { w1: w[0] ? sp(w[0].chg, 1) : '', w2: w[1] ? sp(w[1].chg, 1) : '', chance: `${Math.round(Number(d.chance) || 0)} %` },
      };
    },
    rules: ABST,
    beispiel: bsp('ra', (d) => {
      const secs = d.some(BRANCHEN, d.int(0, 2));
      const grund = d.r() < 0.5 ? 'depot' : 'haltung';
      return {
        char: d.one(RIVALEN), ja: d.r() < 0.55, titel: d.one(VORLAGEN), achse: d.one(['markt', 'staat', 'oeko']), grund,
        wirkung: secs.map((x) => ({ name: x.name, chg: d.one([-1, 1]) * d.num(1.5, 5, 1) })),
        depot: grund === 'depot' ? { name: (secs[0] ?? d.one(BRANCHEN)).name, long: d.r() < 0.8, betrag: eur(d.int(20, 400) * 100) } : null,
        kosten: d.one([-0.3, -0.05, 0, 0.25, 0.35]), rechtlich: d.r() < 0.25, chance: d.int(10, 90), partei: d.r() < 0.6 ? d.one(['WVP', 'SUW', 'GA', 'BB', 'LMP', 'BFW']) : null,
      };
    }),
  },
};
