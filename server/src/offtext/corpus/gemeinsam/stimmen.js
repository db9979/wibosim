// Gemeinsamer Bestand: wiederkehrende Figuren der Presse in Wiborien (Kolumnen, Marktberichte, Analyse, Notenbank,
// Politik, Lokales, Battles und Ligen). Alle Namen sind frei erfunden und bewusst ungewöhnlich gebaut, damit sie an
// keine reale Person erinnern; Zeitungen und Rubriken ebenso.
//
// Stilprofil je Figur:
//   haltung  skeptisch | begeistert | trocken | ironisch  → Stil-Marke an Alternativen (@skeptisch …) wird bevorzugt
//   satz     kurz | lang                                    → Marke @kurz bzw. @lang wird bevorzugt
//   bild     Bildfeld der Figur (Regel kx_bild in kontext-regeln.js): buehne, see, wetter, sport, uhrwerk, garten, werkstatt, schach
//   themen   Lieblingsthemen (nur als Hinweis für Autoren; die Regeln fragen kx.autor.thema)
//   marotten feste Wendungen der Figur: höchstens eine je Text, danach Sperrzeit (kontext.js MAROTTE_PAUSE)
//            – stehen am Satzende nach einem Gedankenstrich, klein beginnend, ohne Schlusspunkt
//   byline   Zeile für die Anzeige (Client: Kommentar der Zeitung)
// Nur anhängen, nicht umsortieren (die Rotation je Tag hängt an der Reihenfolge).

export const HALTUNGEN = ['skeptisch', 'begeistert', 'trocken', 'ironisch'];

export const FIGUREN = [
  // ---- Kolumne und Kommentar („Die Schlussglocke“)
  { id: 'valborn', name: 'Henrike Valborn', w: true, rolle: 'Kolumnistin', ressorts: ['kommentar'], haltung: 'ironisch', satz: 'lang', bild: 'buehne',
    themen: ['Übermut', 'Herdentrieb'], byline: 'Henrike Valborn, Kolumne „Logenplatz“',
    marotten: ['der Vorhang ist noch nicht gefallen', 'das Parkett klatscht, die Galerie pfeift', 'man reiche mir das Opernglas', 'Pause im zweiten Akt'] },
  { id: 'bruehwiese', name: 'Ottokar Brühwiese', w: false, rolle: 'Kommentator', ressorts: ['kommentar'], haltung: 'skeptisch', satz: 'lang', bild: 'see',
    themen: ['Schulden', 'Risiko'], byline: 'Ottokar Brühwiese, Kommentar',
    marotten: ['ich traue der Flaute nicht', 'das Barometer schweigt selten lange', 'wer die Segel zu früh setzt, holt sie hastig ein', 'Ruhe an Deck ist noch kein Hafen'] },
  { id: 'kornblum', name: 'Edda Kornblum', w: true, rolle: 'Kolumnistin', ressorts: ['kommentar'], haltung: 'trocken', satz: 'kurz', bild: 'garten',
    themen: ['Gebühren', 'Haushaltsbuch'], byline: 'Edda Kornblum, Kolumne „Kassensturz“',
    marotten: ['erst wiegen, dann ernten', 'Unkraut wächst auch im Depot', 'die Gießkanne ist kein Plan'] },
  // ---- Marktberichte
  { id: 'sprengelkamp', name: 'Jule Sprengelkamp', w: true, rolle: 'Marktreporterin', ressorts: ['markt'], haltung: 'begeistert', satz: 'kurz', bild: 'sport',
    themen: ['Tempo', 'Rekorde'], byline: 'Jule Sprengelkamp, vom Parkett',
    marotten: ['was für ein Ritt', 'Puls hoch, Kaffee kalt', 'die Kurstafel glüht'] },
  { id: 'ankerholt', name: 'Fiete Ankerholt', w: false, rolle: 'Marktreporter', ressorts: ['markt'], haltung: 'trocken', satz: 'kurz', bild: 'see',
    themen: ['Gezeiten', 'Umsätze'], byline: 'Fiete Ankerholt, Marktbericht',
    marotten: ['Ebbe kommt, Flut kommt', 'die Kurstafel kennt keine Feiertage', 'abgerechnet wird bei Schlussglocke'] },
  // ---- Analyse
  { id: 'grauwinkel', name: 'Selma Grauwinkel', w: true, rolle: 'Analystin', ressorts: ['analyse', 'markt'], haltung: 'trocken', satz: 'lang', bild: 'uhrwerk',
    themen: ['Bilanzen', 'Margen'], byline: 'Selma Grauwinkel, Analyse',
    marotten: ['die Zahl steht, die Deutung wackelt', 'ein Zahnrad greift ins nächste', 'die Bilanz flüstert, man muss nur hinhören'] },
  { id: 'querfurth', name: 'Bastian Querfurth', w: false, rolle: 'Analyst', ressorts: ['analyse', 'kommentar'], haltung: 'skeptisch', satz: 'kurz', bild: 'wetter',
    themen: ['Bewertung', 'Schulden'], byline: 'Bastian Querfurth, Analyse',
    marotten: ['hinter jedem Hoch zieht ein Tief auf', 'ich sehe Wolken, wo andere Sonne sehen', 'ein Regenschirm kostet wenig'] },
  // ---- Notenbank
  { id: 'zinngraf', name: 'Ilka Zinngraf', w: true, rolle: 'Notenbank-Beobachterin', ressorts: ['notenbank'], haltung: 'ironisch', satz: 'lang', bild: 'uhrwerk',
    themen: ['Leitzins', 'Inflation'], byline: 'Ilka Zinngraf, Notenbank-Beobachterin',
    marotten: ['die Zinsuhr tickt leiser, aber sie tickt', 'jedes Komma wird gewogen', 'zwischen den Zeilen steht der nächste Schritt'] },
  { id: 'eichhaber', name: 'Lorenz Eichhaber', w: false, rolle: 'Notenbank-Reporter', ressorts: ['notenbank'], haltung: 'trocken', satz: 'kurz', bild: 'schach',
    themen: ['Leitzins', 'Erwartungen'], byline: 'Lorenz Eichhaber, Zentralbank',
    marotten: ['Zug um Zug', 'der Rat denkt zwei Züge voraus', 'Bauernopfer gibt es auch beim Zins'] },
  // ---- Politik
  { id: 'haubentaler', name: 'Konrad Haubentaler', w: false, rolle: 'Parlamentskorrespondent', ressorts: ['politik'], haltung: 'ironisch', satz: 'lang', bild: 'schach',
    themen: ['Koalition', 'Ausschüsse'], byline: 'Konrad Haubentaler, aus dem Parlament',
    marotten: ['im Plenarsaal zählt jede Sitzreihe', 'auf dem Brett stehen mehr Figuren als Ideen', 'das Protokoll vergisst nichts'] },
  { id: 'austerfeld', name: 'Merle Austerfeld', w: true, rolle: 'Politikreporterin', ressorts: ['politik'], haltung: 'trocken', satz: 'kurz', bild: 'werkstatt',
    themen: ['Haushalt', 'Gesetze'], byline: 'Merle Austerfeld, Politik',
    marotten: ['der Entwurf liegt auf der Werkbank', 'gehobelt wird später', 'Schraube für Schraube'] },
  // ---- Lokales
  { id: 'brinkhege', name: 'Hauke Brinkhege', w: false, rolle: 'Lokalreporter', ressorts: ['lokal'], haltung: 'begeistert', satz: 'kurz', bild: 'garten',
    themen: ['Wochenmarkt', 'Vereine'], byline: 'Hauke Brinkhege, Lokales',
    marotten: ['so ist das bei uns', 'auf dem Wochenmarkt hört man alles zuerst', 'erst säen, dann reden'] },
  { id: 'moewenstedt', name: 'Gesa Möwenstedt', w: true, rolle: 'Lokalreporterin', ressorts: ['lokal'], haltung: 'ironisch', satz: 'lang', bild: 'see',
    themen: ['Hafen', 'Rathaus'], byline: 'Gesa Möwenstedt, Lokales',
    marotten: ['die Möwen haben es schon gewusst', 'am Kai redet man nicht um den heißen Brei', 'Gezeiten kann man nicht beschließen'] },
  // ---- Battles und Ligen
  { id: 'prasselmann', name: 'Rudi Prasselmann', w: false, rolle: 'Battle-Kommentator', ressorts: ['sport'], haltung: 'begeistert', satz: 'kurz', bild: 'sport',
    themen: ['Führungswechsel', 'Endspurt'], byline: 'Rudi Prasselmann, live',
    marotten: ['da brennt die Luft', 'Zuschauer auf den Sitzen, Depots auf der Kippe', 'Sekunden wie Kaugummi'] },
  { id: 'funkenberg', name: 'Nele Funkenberg', w: true, rolle: 'Ligakommentatorin', ressorts: ['sport', 'liga'], haltung: 'ironisch', satz: 'lang', bild: 'buehne',
    themen: ['Tabelle', 'Comeback'], byline: 'Nele Funkenberg, Ligabericht',
    marotten: ['die Tabelle hat ihren eigenen Humor', 'Applaus für den Mut, nicht für das Ergebnis', 'Hauptrolle wider Willen'] },
  // ---- Rohstoffe und Energie
  { id: 'torfmoeller', name: 'Ansgar Torfmöller', w: false, rolle: 'Rohstoffreporter', ressorts: ['rohstoffe'], haltung: 'skeptisch', satz: 'lang', bild: 'wetter',
    themen: ['Gas', 'Ernte'], byline: 'Ansgar Torfmöller, Rohstoffe',
    marotten: ['die Leitung ist so stark wie ihr schwächstes Ventil', 'der Winter schreibt die Rechnung', 'Vorräte sind die halbe Ruhe'] },
  // ---- Firmen
  { id: 'sandkuhl', name: 'Wiebke Sandkuhl', w: true, rolle: 'Firmenreporterin', ressorts: ['firmen', 'liga'], haltung: 'begeistert', satz: 'kurz', bild: 'werkstatt',
    themen: ['Gründer', 'Produkte'], byline: 'Wiebke Sandkuhl, Firmen',
    marotten: ['Werkbank vor Bühne', 'Späne fliegen, Pläne wachsen', 'aus Schrauben werden Erfolge'] },
  { id: 'kniephoff', name: 'Jasper Kniephoff', w: false, rolle: 'Wirtschaftsredakteur', ressorts: ['firmen'], haltung: 'skeptisch', satz: 'lang', bild: 'uhrwerk',
    themen: ['Bilanzen', 'Übernahmen'], byline: 'Jasper Kniephoff, Wirtschaft',
    marotten: ['ein Uhrwerk ohne Feder bleibt stehen', 'Rendite ist kein Charakterzug', 'große Pläne, kleine Fußnoten'] },
];

export const FIGUR = Object.fromEntries(FIGUREN.map((f) => [f.id, f]));
/** Figuren eines Ressorts (Reihenfolge wie oben) */
export const figurenFuer = (ressort) => FIGUREN.filter((f) => f.ressorts.includes(ressort));
