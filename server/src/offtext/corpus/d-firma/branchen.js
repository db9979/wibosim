// Gebiet D – Branchen-Eigenheiten der Spielerfirmen: Produkte, Kundschaft, Arbeitsorte, Vorprodukte, Großkunden,
// Lieferanten, Berufe der Belegschaft und typische Sorgen je Branche (Schlüssel wie world.js SECTORS). Dazu fiktive
// Banken, Beratungen, Analysehäuser und Hilfen für vars(). Alle Namen sind erfunden; Listen nur anhängen (gespeicherte
// Auswahlen hängen an der Position).
import { nomen, firma } from '../../de.js';
import { SECTORS } from '../../../world.js';

/** 'm:Wort' → nomen('m', 'Wort') */
export const N = (s) => { const i = s.indexOf(':'); return nomen(s.slice(0, i), s.slice(i + 1)); };

/**
 * Je Branche: prod (Produktarten), kunden (für …, Plural), nutzen (was ein Produkt tut, 3. Person), ort (wo gearbeitet
 * wird), stoff (Vorprodukte), leute ([Beruf, weiblich]), kunde (Großkunden), lieferant (Zulieferer), sorge (typische
 * Sorge, 'g:Kern' für sorgeN), markt (Markt als Dativ-Wendung „auf dem …“), stolz (worauf die Branche stolz ist).
 */
export const BRANCHE = {
  tech: {
    prod: ['m:Sensorbaustein', 'f:Steuerplattform', 'f:Analysesoftware', 'n:Rechenmodul', 'm:Funkchip', 'f:Speicherlösung', 'n:Prüfwerkzeug', 'f:Bedienoberfläche'],
    kunden: ['Maschinenbauer', 'Stadtwerke', 'Handelsketten', 'Krankenhäuser', 'Logistiker', 'Handwerksbetriebe'],
    nutzen: ['erkennt Störungen, bevor sie teuer werden', 'spart Rechenzeit und Strom', 'bündelt Messdaten an einer Stelle', 'macht alte Anlagen ohne Umbau vernetzbar', 'hält Daten im eigenen Haus', 'verkürzt die Einrichtung neuer Geräte'],
    ort: ['im Entwicklerbüro', 'im Prüflabor', 'im Rechenzentrum', 'in der Platinenfertigung'],
    stoff: ['Halbleiter', 'Leiterplatten', 'Speicherbausteine', 'Gehäuseteile'],
    leute: [['Softwareentwicklerin', true], ['Prüfingenieur', false], ['Systembetreuerin', true], ['Teamleiter Entwicklung', false], ['Hardwareentwicklerin', true]],
    kunde: ['Brückner Maschinenbau', 'Stadtwerke Haselbrück', 'Kornfeld Handelsgruppe', 'Talheimer Klinikverbund', 'Nordhafen Containerdienst'],
    lieferant: ['Lindqvist Elektronik', 'Silberau Halbleiter', 'Krähenfurter Platinenwerk', 'Eschenried Bauteile'],
    sorge: ['pl:Lieferzeiten für Chips', 'm:Mangel an Entwicklern', 'f:Sicherheit der Kundendaten'],
    markt: ['Markt für Industriesoftware', 'Chipmarkt', 'Markt für vernetzte Geräte'],
    stolz: ['saubere Programmierung', 'kurze Entwicklungszeiten', 'zuverlässige Updates'],
  },
  energy: {
    prod: ['m:Batteriespeicher', 'n:Kleinkraftwerk', 'f:Wärmepumpe', 'n:Netzmodul', 'm:Windpark', 'f:Solaranlage', 'f:Ladeinfrastruktur'],
    kunden: ['Gemeinden', 'Wohnungsgenossenschaften', 'Gewerbegebiete', 'Landwirte', 'Stadtwerke'],
    nutzen: ['glättet Lastspitzen im Netz', 'speichert Sonnenstrom für den Abend', 'senkt die Heizkosten spürbar', 'liefert Strom auch bei Flaute', 'macht Höfe unabhängiger vom Netz'],
    ort: ['im Kraftwerk', 'auf der Baustelle des Windparks', 'in der Leitwarte', 'im Speicherwerk'],
    stoff: ['Batteriezellen', 'Rotorblätter', 'Wechselrichter', 'Kupferkabel'],
    leute: [['Anlagenfahrerin', true], ['Monteur', false], ['Netzplanerin', true], ['Schichtleiter Leitwarte', false]],
    kunde: ['Gemeindewerke Tannwiesen', 'Wohnbau Lindenhall', 'Agrargenossenschaft Rapsfelde', 'Gewerbepark Borkenfeld'],
    lieferant: ['Ostwind Metallbau', 'Kranichsee Zellenwerk', 'Salzkoog Kabel', 'Marschhaven Turbinen'],
    sorge: ['pl:Schwankungen beim Gaspreis', 'pl:Genehmigungsfristen', 'm:Netzanschluss'],
    markt: ['Strommarkt', 'Wärmemarkt', 'Markt für Speicher'],
    stolz: ['verlässliche Versorgung', 'saubere Erzeugung', 'kurze Bauzeiten'],
  },
  auto: {
    prod: ['m:Elektroantrieb', 'n:Fahrwerk', 'f:Ladesäule', 'n:Lieferfahrzeug', 'n:Assistenzsystem', 'f:Batteriesteuerung', 'm:Kleintransporter'],
    kunden: ['Flottenbetreiber', 'Autohäuser', 'Lieferdienste', 'Werkstätten', 'Fahrschulen'],
    nutzen: ['verlängert die Reichweite', 'senkt den Verbrauch im Stadtverkehr', 'lädt in der Mittagspause nach', 'hält auch auf schlechten Landstraßen', 'warnt rechtzeitig vor Verschleiß'],
    ort: ['am Band', 'im Presswerk', 'auf der Teststrecke', 'in der Lackiererei'],
    stoff: ['Stahlbleche', 'Batteriezellen', 'Reifen', 'Steuergeräte'],
    leute: [['Bandarbeiterin', true], ['Testfahrer', false], ['Qualitätsprüferin', true], ['Meister im Presswerk', false]],
    kunde: ['Flottendienst Wendelsfurt', 'Autohaus Kieselbach', 'Paketdienst Möwenhafen', 'Fahrschulverband Mittelland'],
    lieferant: ['Steinbach Gießerei', 'Gerlach Präzisionsteile', 'Rotenmoorer Reifenwerk', 'Falkenroda Federn'],
    sorge: ['m:Preis der Batteriezellen', 'f:Umstellung auf Elektroantrieb', 'f:Auslastung der Werke'],
    markt: ['Fahrzeugmarkt', 'Markt für Nutzfahrzeuge', 'Zuliefermarkt'],
    stolz: ['solide Verarbeitung', 'kurze Lieferzeiten', 'gute Werkstattnähe'],
  },
  banks: {
    prod: ['n:Firmenkonto', 'f:Zahlungsabwicklung', 'm:Ratenkredit', 'f:Kreditprüfung', 'n:Sparangebot', 'f:Bezahlkarte'],
    kunden: ['Handwerksbetriebe', 'junge Familien', 'Gründerinnen und Gründer', 'Vereine', 'Landwirte'],
    nutzen: ['entscheidet kleine Kredite am selben Tag', 'macht Überweisungen in Sekunden', 'zeigt alle Ausgaben übersichtlich', 'prüft Anträge ohne Papierberge'],
    ort: ['in der Filiale', 'im Kreditbüro', 'in der Zahlungsabwicklung', 'im Beratungszentrum'],
    stoff: ['Rechenzentrumsleistungen', 'Kartenrohlinge', 'Sicherheitsprüfungen'],
    leute: [['Kundenberaterin', true], ['Kreditanalyst', false], ['Filialleiterin', true], ['Kassierer', false]],
    kunde: ['Handwerkskammer Oberwald', 'Vereinsbund Wiborg', 'Landwirtschaftsverband Altmoor', 'Gründerzentrum Fernstedt'],
    lieferant: ['Rechenzentrum Grauwerder', 'Kartendruckerei Mühlhagen', 'Sicherheitsdienst Uferstedt'],
    sorge: ['f:Zinsmarge', 'pl:Kreditausfälle', 'f:Aufsicht'],
    markt: ['Kreditmarkt', 'Markt für Zahlungsdienste', 'Einlagenmarkt'],
    stolz: ['persönliche Beratung', 'schnelle Kreditentscheidungen', 'solide Kapitalausstattung'],
  },
  pharma: {
    prod: ['m:Wirkstoff', 'n:Medikament', 'm:Impfstoff', 'n:Schmerzmittel', 'f:Salbe', 'n:Nachahmerpräparat'],
    kunden: ['Apotheken', 'Kliniken', 'Hausarztpraxen', 'Pflegeheime'],
    nutzen: ['lindert Beschwerden schneller', 'muss seltener eingenommen werden', 'ist besser verträglich', 'kommt ohne Kühlkette aus'],
    ort: ['im Labor', 'in der Abfüllung', 'in der Qualitätskontrolle', 'in der klinischen Abteilung'],
    stoff: ['Ausgangsstoffe', 'Glasfläschchen', 'Laborchemikalien', 'Verpackungen'],
    leute: [['Laborantin', true], ['Studienarzt', false], ['Pharmazeutin', true], ['Leiter der Abfüllung', false]],
    kunde: ['Apothekenverbund Westerkamp', 'Klinikum Sankt Algis', 'Pflegewerk Eichental', 'Ärztenetz Rabensfeld'],
    lieferant: ['Morhaus Chemie', 'Glashütte Steinachen', 'Bergwiesen Feinchemie'],
    sorge: ['f:Zulassung', 'pl:Studienkosten', 'm:Preisdruck der Kassen'],
    markt: ['Arzneimittelmarkt', 'Markt für Nachahmerpräparate', 'Klinikmarkt'],
    stolz: ['gründliche Studien', 'saubere Labore', 'verträgliche Präparate'],
  },
  consumer: {
    prod: ['f:Eigenmarke', 'f:Haushaltslinie', 'n:Feinkostsortiment', 'f:Getränkeserie', 'f:Pflegeserie', 'n:Kochgeschirr'],
    kunden: ['Supermärkte', 'Drogerien', 'Versandhändler', 'Wochenmärkte', 'Kantinen'],
    nutzen: ['kommt ohne Plastik aus', 'hält länger frisch', 'ist für kleine Haushalte portioniert', 'schmeckt nach Hausmannskost'],
    ort: ['im Lager', 'an der Abfüllanlage', 'in der Versuchsküche', 'im Versand'],
    stoff: ['Verpackungen', 'Getreide', 'Zucker', 'Glas'],
    leute: [['Verkäuferin', true], ['Lagerarbeiter', false], ['Produktentwicklerin', true], ['Fahrer im Versand', false]],
    kunde: ['Kornfeld Handelsgruppe', 'Drogeriekette Sonnenhof', 'Versandhaus Auenthal', 'Kantinenwerk Wiborg'],
    lieferant: ['Hollmann Verpackungen', 'Mühle Hollerbrunn', 'Glaswerk Quellbrück', 'Molkerei Grünkoog'],
    sorge: ['f:Kaufzurückhaltung', 'pl:Preise im Einkauf|Preisen im Einkauf', 'f:Macht der Handelsketten'],
    markt: ['Lebensmittelmarkt', 'Markt für Haushaltswaren', 'Handel'],
    stolz: ['ehrliche Zutaten', 'faire Preise', 'treue Stammkundschaft'],
  },
  industry: {
    prod: ['m:Industrieroboter', 'n:Getriebe', 'f:Fertigungsanlage', 'f:Pumpe', 'n:Förderband', 'f:Werkzeugmaschine', 'm:Kompressor'],
    kunden: ['Autozulieferer', 'Lebensmittelbetriebe', 'Werften', 'Chemiewerke', 'Bauunternehmen'],
    nutzen: ['läuft auch im Dreischichtbetrieb ohne Pause', 'braucht ein Drittel weniger Strom', 'lässt sich in einer Nacht umrüsten', 'meldet Verschleiß, bevor etwas bricht'],
    ort: ['in der Montagehalle', 'an der Fräse', 'in der Härterei', 'im Prüfstand'],
    stoff: ['Stahl', 'Gussteile', 'Elektromotoren', 'Lager'],
    leute: [['Industriemechanikerin', true], ['Schweißer', false], ['Konstrukteurin', true], ['Schichtführer', false], ['Zerspanungsmechaniker', false]],
    kunde: ['Rheinstein Automobilzulieferer', 'Werft Marschhaven', 'Feldberg Lebensmittel', 'Bauunion Krähenfurt'],
    lieferant: ['Steinbach Gießerei', 'Gerlach Präzisionsteile', 'Ostwind Metallbau', 'Kesselbacher Stahlhandel'],
    sorge: ['m:Stahlpreis', 'pl:Energiekosten', 'm:Fachkräftemangel trotz voller Auftragsbücher'],
    markt: ['Maschinenbaumarkt', 'Markt für Anlagen', 'Industriemarkt'],
    stolz: ['Präzision', 'langlebige Maschinen', 'guten Kundendienst'],
  },
  defense: {
    prod: ['n:Radarsystem', 'n:Schutzfahrzeug', 'f:Funkausrüstung', 'n:Überwachungssystem', 'f:Schutzausrüstung'],
    kunden: ['Beschaffungsämter', 'Katastrophenschutz', 'Feuerwehren', 'Grenzschutz'],
    nutzen: ['bleibt auch bei Störungen funkbereit', 'erkennt Bewegungen auf weite Entfernung', 'schützt Einsatzkräfte besser', 'lässt sich im Feld reparieren'],
    ort: ['in der Montage', 'auf dem Erprobungsgelände', 'im gesicherten Labor', 'in der Instandsetzung'],
    stoff: ['Spezialstahl', 'Elektronik', 'Optiken', 'Funkmodule'],
    leute: [['Systemingenieurin', true], ['Prüfer', false], ['Elektronikerin', true], ['Werkstattleiter', false]],
    kunde: ['Beschaffungsamt Wiborien', 'Katastrophenschutz Mittelland', 'Feuerwehrverband Küste'],
    lieferant: ['Optikwerk Glockenstein', 'Spezialstahl Torfstedt', 'Funkbau Neustrand'],
    sorge: ['pl:Beschaffungsverfahren', 'pl:Exportregeln', 'f:Geheimhaltung'],
    markt: ['Beschaffungsmarkt', 'Markt für Schutzausrüstung'],
    stolz: ['Zuverlässigkeit', 'Verschwiegenheit', 'lange Wartungszusagen'],
  },
  realestate: {
    prod: ['n:Wohnquartier', 'f:Siedlung', 'n:Bürohaus', 'f:Seniorenwohnanlage', 'n:Holzhaus', 'n:Gewerbehof'],
    kunden: ['Familien', 'Studierende', 'Handwerksbetriebe', 'ältere Menschen', 'Pendler'],
    nutzen: ['bietet bezahlbare Mieten in Bahnhofsnähe', 'braucht kaum Heizenergie', 'verbindet Wohnen und Arbeiten', 'kommt mit wenig Fläche aus'],
    ort: ['auf der Baustelle', 'in der Hausverwaltung', 'im Planungsbüro', 'beim Hausmeisterdienst'],
    stoff: ['Holz', 'Beton', 'Dämmstoffe', 'Fenster'],
    leute: [['Hausverwalterin', true], ['Bauleiter', false], ['Architektin', true], ['Hausmeister', false]],
    kunde: ['Studierendenwerk Wiborg', 'Pflegewerk Eichental', 'Handwerkerhof Sandhorst', 'Pendlerverband Westerkamp'],
    lieferant: ['Holzbau Tannwiesen', 'Betonwerk Grauwerder', 'Fensterbau Silberau'],
    sorge: ['pl:Bauzinsen', 'pl:Baukosten', 'm:Leerstand'],
    markt: ['Wohnungsmarkt', 'Markt für Gewerbeflächen', 'Mietmarkt'],
    stolz: ['gepflegte Häuser', 'faire Mieten', 'kurze Wege für die Mieter'],
  },
  utilities: {
    prod: ['n:Wärmenetz', 'm:Stromzähler', 'f:Wasseraufbereitung', 'f:Leitwarte', 'n:Glasfasernetz', 'f:Kläranlage'],
    kunden: ['Gemeinden', 'Haushalte', 'Krankenhäuser', 'Schulen', 'Gewerbegebiete'],
    nutzen: ['senkt Wasserverluste im Netz', 'zeigt den Verbrauch jeden Tag', 'nutzt Abwärme aus der Industrie', 'hält auch bei Hochwasser durch'],
    ort: ['im Wasserwerk', 'in der Leitwarte', 'im Rohrnetz', 'im Heizwerk'],
    stoff: ['Rohre', 'Pumpen', 'Zähler', 'Filtermaterial'],
    leute: [['Netzmonteurin', true], ['Wassermeister', false], ['Leitwartenfahrerin', true], ['Rohrleger', false]],
    kunde: ['Gemeindewerke Tannwiesen', 'Kreiskrankenhaus Oberwald', 'Schulverband Schilfwangen am See', 'Gewerbepark Borkenfeld'],
    lieferant: ['Pumpenwerk Kieselbach', 'Rohrbau Falkenroda', 'Zählerbau Weidenau'],
    sorge: ['pl:Netzentgelte|Netzentgelten', 'n:Alter der Leitungen', 'f:Regulierung'],
    markt: ['Versorgungsmarkt', 'Wärmemarkt', 'Wassermarkt'],
    stolz: ['sichere Versorgung', 'saubere Netze', 'schnelle Störungsbehebung'],
  },
  telecom: {
    prod: ['m:Mobilfunktarif', 'n:Glasfaserangebot', 'f:Funkantenne', 'm:Router', 'n:Festnetzpaket', 'f:Firmenleitung'],
    kunden: ['Haushalte auf dem Land', 'Mittelständler', 'Schulen', 'Studierende', 'Arztpraxen'],
    nutzen: ['bringt schnelles Netz auch in entlegene Dörfer', 'kommt ohne lange Vertragsbindung aus', 'hält auch beim Stromausfall', 'bringt doppeltes Tempo ohne neue Kabel'],
    ort: ['im Netzbetrieb', 'auf dem Funkmast', 'im Kundendienst', 'beim Glasfaserausbau'],
    stoff: ['Glasfaser', 'Antennen', 'Router', 'Funkfrequenzen'],
    leute: [['Netztechnikerin', true], ['Kundenberater', false], ['Glasfaserspleißerin', true], ['Monteur', false]],
    kunde: ['Schulverband Schilfwangen am See', 'Ärztenetz Rabensfeld', 'Gemeindebund Ostergrund', 'Mittelstandsverband Talheim'],
    lieferant: ['Kabelwerk Salzkoog', 'Antennenbau Neustrand', 'Funkbau Glockenstein'],
    sorge: ['pl:Kosten des Netzausbaus', 'm:Preiskampf bei Tarifen', 'f:Frequenzvergabe'],
    markt: ['Mobilfunkmarkt', 'Markt für Breitband', 'Festnetzmarkt'],
    stolz: ['stabile Verbindungen', 'freundlichen Kundendienst', 'schnellen Ausbau'],
  },
  logistics: {
    prod: ['n:Lager', 'f:Lieferroute', 'm:Paketdienst', 'n:Kühllager', 'f:Frachtplattform', 'f:Lieferdrohne'],
    kunden: ['Versandhändler', 'Apotheken', 'Werkstätten', 'Supermärkte', 'Baustellen'],
    nutzen: ['liefert noch am selben Tag', 'bündelt Fahrten und spart Diesel', 'hält Ware lückenlos gekühlt', 'zeigt jede Sendung live an'],
    ort: ['im Umschlaglager', 'auf der Strecke', 'an der Rampe', 'in der Disposition'],
    stoff: ['Diesel', 'Paletten', 'Lastwagen', 'Kühlboxen'],
    leute: [['Disponentin', true], ['Lkw-Fahrer', false], ['Lagerleiterin', true], ['Staplerfahrer', false]],
    kunde: ['Versandhaus Auenthal', 'Brenner & Lahm Logistik', 'Apothekenverbund Westerkamp', 'Baumärkte Kessler'],
    lieferant: ['Tankdienst Altmoor', 'Palettenwerk Birkhorst', 'Nutzfahrzeuge Sandhorst'],
    sorge: ['m:Dieselpreis', 'm:Mangel an Fahrern', 'f:Maut'],
    markt: ['Frachtmarkt', 'Paketmarkt', 'Markt für Lagerflächen'],
    stolz: ['Pünktlichkeit', 'eine saubere Flotte', 'lückenlose Kühlketten'],
  },
  media: {
    prod: ['f:Serie', 'n:Hörbuchangebot', 'f:Nachrichten-App', 'n:Spiel', 'n:Magazin', 'n:Abendformat'],
    kunden: ['Familien', 'Pendler', 'junge Leute', 'Vereine', 'Schulen'],
    nutzen: ['erzählt Geschichten aus den Regionen', 'kommt ohne Werbung aus', 'läuft auch im Funkloch', 'erklärt Nachrichten in einfacher Sprache'],
    ort: ['im Studio', 'im Schnitt', 'in der Redaktion', 'am Drehort'],
    stoff: ['Rechte', 'Studiozeit', 'Papier', 'Serverleistung'],
    leute: [['Redakteurin', true], ['Kameramann', false], ['Cutterin', true], ['Tontechniker', false]],
    kunde: ['Rundfunkverbund Mittelland', 'Verlagshaus Möwenhafen', 'Schulverband Schilfwangen am See', 'Kinoring Küste'],
    lieferant: ['Druckerei Mühlhagen', 'Studio Hollerbrunn', 'Rechenzentrum Grauwerder'],
    sorge: ['pl:Werbeeinnahmen', 'pl:Rechtekosten', 'f:Aufmerksamkeit des Publikums'],
    markt: ['Werbemarkt', 'Markt für Filme und Serien', 'Lesermarkt'],
    stolz: ['gute Geschichten', 'eine treue Zuschauerschaft', 'sorgfältige Recherche'],
  },
  materials: {
    prod: ['m:Werkstoff', 'f:Legierung', 'f:Beschichtung', 'm:Klebstoff', 'n:Granulat', 'm:Dünger'],
    kunden: ['Autozulieferer', 'Bauunternehmen', 'Landwirte', 'Verpackungshersteller', 'Werften'],
    nutzen: ['hält Rost auch an der Küste ab', 'ist leichter als Stahl', 'lässt sich vollständig wiederverwerten', 'härtet schon bei Zimmertemperatur aus'],
    ort: ['im Chemiepark', 'an der Schmelze', 'im Labor', 'am Hochofen'],
    stoff: ['Erz', 'Erdgas', 'Kalk', 'Salze'],
    leute: [['Chemikantin', true], ['Schmelzer', false], ['Werkstoffprüferin', true], ['Anlagenfahrer', false]],
    kunde: ['Rheinstein Automobilzulieferer', 'Bauunion Krähenfurt', 'Agrargenossenschaft Rapsfelde', 'Werft Marschhaven'],
    lieferant: ['Erzhandel Steinfurth', 'Kalkwerk Bergwiesen', 'Salinen Salzkoog', 'Morhaus Chemie'],
    sorge: ['m:Gaspreis', 'pl:Umweltauflagen', 'pl:Rohstoffpreise|Rohstoffpreisen'],
    markt: ['Rohstoffmarkt', 'Chemiemarkt', 'Markt für Spezialwerkstoffe'],
    stolz: ['reine Qualität', 'sichere Anlagen', 'gleichbleibende Chargen'],
  },
  health: {
    prod: ['n:Diagnosegerät', 'n:Praxisnetz', 'f:Pflegesoftware', 'n:Blutdruckgerät', 'm:Pflegedienst', 'f:Reha-Einrichtung'],
    kunden: ['Hausarztpraxen', 'Pflegeheime', 'Kliniken', 'Krankenkassen', 'Apotheken'],
    nutzen: ['spart Pflegekräften Schreibarbeit', 'liefert Befunde noch während des Termins', 'erinnert an Medikamente', 'vernetzt Praxis und Klinik'],
    ort: ['auf Station', 'in der Praxis', 'im Labor', 'in der Pflegezentrale'],
    stoff: ['Medizintechnik', 'Verbandsmaterial', 'Prüfstreifen', 'Software-Lizenzen'],
    leute: [['Pflegerin', true], ['Medizintechniker', false], ['Arzthelferin', true], ['Pfleger', false]],
    kunde: ['Klinikum Sankt Algis', 'Pflegewerk Eichental', 'Krankenkasse Mittelland', 'Ärztenetz Rabensfeld'],
    lieferant: ['Medizintechnik Kranichsee', 'Verbandstoffe Ellernbrook', 'Laborbedarf Fernstedt'],
    sorge: ['m:Personalmangel in der Pflege', 'f:Abrechnung mit den Kassen', 'm:Datenschutz'],
    markt: ['Gesundheitsmarkt', 'Pflegemarkt', 'Markt für Medizintechnik'],
    stolz: ['menschliche Pflege', 'verlässliche Geräte', 'kurze Wartezeiten'],
  },
};
/** Sorge als Nomen mit allen Fällen: 'g:Kern' oder 'pl:Kern|Dativ' ({sorge|dat} → „den Rohstoffpreisen“) */
export const sorgeN = (s) => { const [a, dat] = String(s).split('|'); const i = a.indexOf(':'); return nomen(a.slice(0, i), a.slice(i + 1), dat ? { dat } : {}); };
export const branche = (sector) => BRANCHE[sector] ?? BRANCHE.industry;
export const sektorName = (sector) => SECTORS[sector]?.name ?? 'Industrie';

/** Hausbanken, Beratungen, Analysehäuser, Kanzleien (fiktiv) */
export const BANKEN = ['Hanse-Kreditbank Wiborg', 'Sparkasse Talheim', 'Landesbank Mittelland', 'Volksbank Kesselbach', 'Kontorbank Nordhafen', 'Genossenschaftsbank Oberwald', 'Privatbank Haberland & Söhne'];
export const BERATER = ['Kanzlei Rautenberg & Partner', 'Beratungshaus Sommerfeld', 'Prüfgesellschaft Overbeck', 'Wendland Unternehmensberatung', 'Kontor Tessendorf'];
export const ANALYSEHAEUSER = ['Analysehaus Kranz', 'Wertpapierhaus Leutner', 'Analysekontor Nordhafen', 'Bankhaus Petersen', 'Kapitalmarkthaus Albers', 'Brokerhaus Seemann'];

/** Firma als Nomen mit Artikel (Spielerfirmen enden auf AG oder SE) */
export const firmaN = (name) => firma(name);
/** Personenname mit Anrede-Pronomen (weiblich bei Vornamen aus der Liste) */
export const pron = (w) => (w ? { er: 'sie', sein: 'ihr', ihn: 'sie', ihm: 'ihr', Er: 'Sie', Sein: 'Ihr' } : { er: 'er', sein: 'sein', ihn: 'ihn', ihm: 'ihm', Er: 'Er', Sein: 'Sein' });

/** Region des Hauptsitzes (firmrules REGIONS) als Ortsangabe „im …“ */
export const REGION_ORT = {
  wiborg: 'in der Hauptstadtregion Wiborg', nordhafen: 'in Nordhafen an der Küste', talheim: 'im Talheimer Mittelland',
  kesselbach: 'im Kesselbacher Industriegürtel', oberwald: 'im Oberwälder Bergland', rotenmoor: 'in der Rotenmoor-Ebene',
};
/** Beruf aus b.leute mit unbestimmtem Artikel: {ein: „eine Laborantin“, wer: „Laborantin“, w} */
export const beruf = ([wer, w]) => ({ wer, w: !!w, ein: `${w ? 'eine' : 'ein'} ${wer}` });
/** Relativpronomen zum Geschlecht eines Nomens (Nominativ) */
export const relPron = (n) => ({ m: 'der', f: 'die', n: 'das', pl: 'die' })[n?.g] ?? 'das';
