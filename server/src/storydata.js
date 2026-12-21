// Bausteine der Firmengeschichte (story.js): je Branche mehrere Varianten für Kurzbeschreibung, Geschäftsmodell,
// Anfänge, Produkte, Meilensteine, Chancen, Risiken und die Mittelverwendung beim Börsengang. Alles frei erfunden.
// Platzhalter: {name} Firma, {hq} Sitz, {stem} erstes Wort des Namens.

/** Gründer (Dativ, für „gegründet von …“) */
export const FOUNDERS = [
  'zwei Ingenieurinnen', 'drei Studienfreunden', 'einem Handwerksmeister und seinem Lehrling', 'einer Gruppe von Tüftlern',
  'einer Kaufmannsfamilie', 'ehemaligen Beschäftigten eines Großbetriebs', 'einer Genossenschaft aus der Region', 'einer Ärztin und einem Kaufmann',
];

/** Erster Satz der Gründungsgeschichte ({year}, {hq}, {founders}, {origin}) */
export const OPENERS = [
  '{name} wurde {year} in {hq} von {founders} gegründet – zunächst {origin}.',
  'Die Geschichte von {name} beginnt {year} in {hq}, wo das Unternehmen von {founders} gegründet wurde, zunächst {origin}.',
  'Am Anfang stand {year} in {hq} eine Idee von {founders}: ein kleiner Betrieb, zunächst {origin}.',
  'Im Jahr {year} wurde in {hq} der Grundstein für {name} gelegt – von {founders}, damals {origin}.',
];
/** Mittelteil (zwei verschiedene werden gewählt) */
export const GROWTH = [
  'In den folgenden Jahren wuchs der Betrieb Schritt für Schritt und gewann Kunden in immer mehr Landesteilen Wiboriens.',
  'Der Durchbruch kam mit der Marke {prod}, die bis heute zum Kern des Angebots gehört.',
  'Mehrere schwierige Jahre überstand das Unternehmen, weil es früh auf treue Stammkunden und eine vorsichtige Finanzierung setzte.',
  'Aus der kleinen Werkstatt wurde mit der Zeit ein Haus mit eigener Entwicklung, eigener Fertigung und eigenem Vertrieb.',
  'Ein Generationswechsel an der Spitze brachte neue Ideen, ohne die alten Tugenden über Bord zu werfen.',
  'Wichtige Aufträge aus {hq} und dem Umland gaben dem jungen Unternehmen früh eine sichere Grundlage.',
];
/** Schlusssatz mit Beschäftigten ({emp}) */
export const CLOSERS = [
  'Heute beschäftigt {name} rund {emp} Menschen; der Sitz ist nach wie vor in {hq}.',
  'Mit rund {emp} Beschäftigten ist {name} heute ein fester Name in {hq} und weit darüber hinaus.',
  'Inzwischen arbeiten rund {emp} Menschen für das Unternehmen, das in {hq} fest verwurzelt geblieben ist.',
];
/** Zusatzsatz bei einem Börsengang */
export const IPO_LINE = [
  'Mit dem Börsengang will {name} das nächste Kapitel aufschlagen.',
  'Der Gang an die Börse soll das weitere Wachstum finanzieren.',
  'Nun öffnet sich das Unternehmen erstmals für Aktionärinnen und Aktionäre.',
];
/**
 * Junge Spielerfirmen (firm.js): Gründung im laufenden Jahr, keine Vorgeschichte (kein Traditionsbetrieb, kein
 * Generationswechsel). Keine Personennamen – die Gründer stehen im Gründerregister, nicht in der Geschichte.
 */
/**
 * Spielerfirmen (Paket 7): Die Gründer übernehmen den Betrieb eines eingeführten, frei erfundenen Mittelständlers
 * ({prev}, seit {pyear} in {hq}); die neue Firma ({name}) entsteht {year} mit der Übernahme. Platzhalter wie oben, dazu
 * {prev} (Name des Vorgängers) und {pyear} (dessen Gründungsjahr, 8 bis 30 Jahre vor der Übernahme).
 */
export const FIRM_STORY = {
  prev: ['{brand} GmbH', '{brand} {hq} GmbH', '{brand}-Betriebe GmbH'],
  open: [
    '{name} wurde {year} in {hq} gegründet, um den Betrieb der {prev} zu übernehmen – eines mittelständischen Unternehmens, das {pyear} in {hq} gegründet worden war.',
    'Im Jahr {year} übernahmen die Gründer von {name} die {prev} aus {hq}, einen eingeführten Mittelständler, der {pyear} entstanden war.',
    '{name} ging {year} aus der Übernahme der {prev} hervor; den Betrieb in {hq} gibt es seit {pyear}.',
  ],
  hist: [
    'Die {prev} hatte sich über die Jahre einen festen Kundenstamm in {hq} und dem Umland aufgebaut, war zuletzt aber kaum noch gewachsen.',
    'Unter den bisherigen Eigentümern lief das Geschäft solide, doch für neue Produkte und größere Märkte fehlten Kapital und Pläne.',
    'Die bisherigen Eigentümer wollten sich zurückziehen und suchten einen Käufer, der Belegschaft und Standort erhält.',
  ],
  grow: [
    'Mit dem Kaufpreis gingen Anlagen, Vorräte, Verträge und die eingespielte Belegschaft an die neue Firma über.',
    'Das Geld für die Übernahme stammt aus den Einlagen der Gründer.',
    'Die neuen Eigentümer wollen den Betrieb modernisieren und mit eigenen Projekten neue Produkte auf den Markt bringen.',
    'Jedes Quartal zeigt nun, ob die neue Führung aus dem soliden Bestand ein wachsendes Unternehmen machen kann.',
  ],
  close: [
    'Derzeit arbeiten rund {emp} Menschen für {name}.',
    'Rund {emp} Beschäftigte führen den Betrieb in {hq} unter neuer Leitung weiter.',
  ],
  // Vorgeschichte des Vorgängers (Jahre zwischen {pyear} und {year}); Meilensteine der neuen Firma kommen live aus dem
  // Spielstand (firm.js storyFacts), story.view stellt die Vorgeschichte davor
  first: 'Gründung der {prev} in {hq}',
  steps: ['Bezug eines eigenen Betriebsgeländes in {hq}', 'Erste Aufträge aus anderen Landesteilen Wiboriens', 'Ausbau der Fertigung und der Lagerflächen', 'Auszeichnung der Handelskammer Wiborien für Ausbildung', 'Neuordnung der Verwaltung'],
  last: 'Übernahme der {prev} durch {name}',
};

/** Allgemeine Meilensteine (zusätzlich zu den Branchenschritten) */
export const STEPS = [
  'Umzug in einen größeren Standort in {hq}', 'Eröffnung von Niederlassungen in mehreren Landesteilen Wiboriens', 'Umwandlung in eine Aktiengesellschaft',
  'Auszeichnung der Handelskammer Wiborien für Ausbildung', 'Einführung der Marke {prod}', 'Neuordnung der Führung und Konzentration auf das Kerngeschäft',
];
/** Markennamen (frei erfunden) */
export const BRANDS = [
  'Eisvogel', 'Kranich', 'Nordlicht', 'Silberfuchs', 'Leuchtturm', 'Bergkristall', 'Morgenrot', 'Feldlerche', 'Wegweiser', 'Funkenflug',
  'Tannenzweig', 'Glimmer', 'Ahornblatt', 'Sternwarte', 'Zirkel', 'Quellgrund', 'Taubenblau', 'Lindenhof', 'Falkenhorst', 'Wellenkamm',
  'Sonnwend', 'Hagebutte', 'Kieselstein', 'Mühlrad',
];
/** Aufteilungen der Mittelverwendung (Prozent, Summe 100) */
export const SPLITS = [[50, 30, 20], [45, 35, 20], [40, 35, 25], [60, 25, 15], [55, 25, 20], [40, 40, 20]];

/**
 * Je Branche: short (Kurzbeschreibung bei Neulingen), model (Geschäftsmodell), origin (Anfänge, nach „zunächst“),
 * prod (Produktarten), steps (Meilensteine), chances, risks, uses ([Kurzname, Wendung nach „in“ mit Akkusativ]).
 */
export const SECTOR_STORY = {
  tech: {
    short: ['{name} entwickelt Software und Rechentechnik für Betriebe in ganz Wiborien.', 'Technologiehaus aus {hq}, das Daten für Industrie, Handel und Verwaltung nutzbar macht.', '{name} verbindet eigene Chips mit Software und verkauft beides als Paket an Unternehmen.'],
    model: ['Verdient an Lizenzen und Abonnements; Wartung und Beratung sorgen für wiederkehrende Einnahmen.', 'Verkauft Geräte mit passender Software und rechnet Cloud-Dienste monatlich nach Nutzung ab.', 'Arbeitet vor allem für Geschäftskunden: erst Projekte zur Einführung, danach laufende Gebühren für Betrieb und Updates.'],
    origin: ['als kleines Softwarebüro über einer Werkstatt', 'als Ausgründung aus einem Rechenzentrum der Universität', 'mit einer selbst gebauten Steuerplatine für Kühlhäuser'],
    prod: ['Datenplattform für Fabriken', 'Sicherheitssoftware für den Mittelstand', 'Sensorchip für Maschinen', 'Planungswerkzeug für Lager', 'Cloud-Speicher für Behörden', 'Sprachassistent für Kundendienste'],
    steps: ['erstes Produkt für Industriekunden', 'Eröffnung eines eigenen Rechenzentrums in {hq}', 'Umstellung des Angebots auf Abonnements', 'Entwicklung eines eigenen Chips', 'Großauftrag einer wiborischen Landesverwaltung', 'Gründung eines Forschungslabors'],
    chances: ['Viele Betriebe in Wiborien digitalisieren ihre Abläufe erst jetzt.', 'Wiederkehrende Abo-Einnahmen machen das Geschäft planbarer.', 'Eigene Technik schafft Abstand zu Nachahmern.', 'Behörden schreiben zunehmend digitale Dienste aus.'],
    risks: ['Fachkräfte sind knapp und teuer.', 'Größere Wettbewerber können die Preise drücken.', 'Ein Sicherheitsvorfall könnte Kunden verschrecken.', 'Technik veraltet schnell – Entwicklungen müssen sich rasch auszahlen.'],
    uses: [['Forschung & Entwicklung', 'Forschung und Entwicklung'], ['Rechenzentren', 'den Ausbau der Rechenzentren'], ['Vertrieb', 'den Vertrieb in weiteren Landesteilen'], ['Zukäufe', 'Übernahmen kleinerer Softwarehäuser'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  energy: {
    short: ['{name} plant, baut und betreibt Wind-, Solar- und Speicheranlagen in Wiborien.', 'Energieerzeuger aus {hq} mit eigenen Kraftwerken und wachsendem Speichergeschäft.', '{name} liefert Strom aus erneuerbaren Quellen und vermarktet ihn an Stadtwerke und Industrie.'],
    model: ['Verkauft Strom über langfristige Abnahmeverträge und am Großhandelsmarkt; Speicher glätten Spitzen.', 'Entwickelt Projekte bis zur Baureife, betreibt die besten selbst und verkauft den Rest an Investoren.', 'Verdient an Erzeugung, Netzdienstleistungen und der Wartung von Anlagen für andere Betreiber.'],
    origin: ['mit einem einzelnen Windrad auf einem Bauernhof', 'als Ingenieurbüro für Solaranlagen auf Scheunendächern', 'als Bürgerenergie-Projekt einer Gemeinde'],
    prod: ['Windpark-Betrieb', 'Großbatteriespeicher', 'Solardächer für Gewerbe', 'Ökostromtarif für Haushalte', 'Wartungsdienst für Anlagen', 'Wärmepumpen-Contracting'],
    steps: ['Inbetriebnahme des ersten eigenen Windparks', 'Bau eines Großspeichers bei {hq}', 'erster langfristiger Liefervertrag mit Stadtwerken', 'Einstieg in die Wartung fremder Anlagen', 'Start eines Ökostromtarifs', 'Ausbau der Solarsparte'],
    chances: ['Der Ausbau erneuerbarer Energie wird politisch gefördert.', 'Speicher werden mit mehr Wind- und Sonnenstrom immer wichtiger.', 'Langfristige Lieferverträge sichern stabile Einnahmen.', 'Steigende Strompreise verbessern die Wirtschaftlichkeit neuer Anlagen.'],
    risks: ['Wetter und Wind schwanken von Jahr zu Jahr.', 'Genehmigungen ziehen sich oft lange hin.', 'Höhere Zinsen verteuern neue Projekte.', 'Sinkende Großhandelspreise drücken die Erlöse.'],
    uses: [['Neue Anlagen', 'den Bau neuer Wind- und Solarparks'], ['Speicher', 'Großbatteriespeicher'], ['Netzanschlüsse', 'Netzanschlüsse und Umspannwerke'], ['Schuldenabbau', 'den Abbau von Schulden'], ['Projektplanung', 'die Planung weiterer Standorte']],
  },
  auto: {
    short: ['{name} entwickelt Antriebe, Batterien und Mobilitätsdienste für Wiborien.', 'Fahrzeugspezialist aus {hq}, der vom Bauteil bis zum fertigen Antrieb alles aus einer Hand liefert.', '{name} baut Elektroantriebe und betreibt eigene Ladepunkte.'],
    model: ['Liefert Bauteile und Module an Fahrzeughersteller und verdient an Ersatzteilen und Service.', 'Verkauft Fahrzeuge und Antriebe und ergänzt das Geschäft um Leasing und Ladedienste.', 'Entwickelt im Auftrag der Hersteller und fertigt anschließend in Serie.'],
    origin: ['als Reparaturwerkstatt für Landmaschinen', 'mit einem selbst umgebauten Elektro-Lieferwagen', 'als Zulieferer für Sitzbezüge'],
    prod: ['Elektromotor für Kleinwagen', 'Batteriemodul für Lieferwagen', 'Schnellladesäule', 'Leasingangebot für Flotten', 'Getriebe für Busse', 'App für Carsharing'],
    steps: ['Serienstart des ersten Elektroantriebs', 'Bau eines Batteriewerks bei {hq}', 'erster Großauftrag eines Fahrzeugherstellers', 'Start eines Ladenetzes entlang der Fernstraßen', 'Gründung einer Leasingtochter', 'Einweihung eines Prüfgeländes'],
    chances: ['Der Umstieg auf Elektroantriebe schafft neue Aufträge.', 'Ladedienste bringen laufende Einnahmen.', 'Eigene Batterietechnik macht unabhängiger von Lieferanten.', 'Flottenkunden suchen Komplettangebote.'],
    risks: ['Die Autobranche schwankt stark mit der Konjunktur.', 'Rohstoffe für Batterien sind teuer und knapp.', 'Wenige Großkunden haben viel Verhandlungsmacht.', 'Neue Technik erfordert hohe Vorleistungen.'],
    uses: [['Batteriewerk', 'den Bau eines Batteriewerks'], ['Entwicklung', 'die Entwicklung neuer Antriebe'], ['Ladenetz', 'den Ausbau des Ladenetzes'], ['Schuldenabbau', 'den Abbau von Schulden'], ['Fertigung', 'die Modernisierung der Fertigung']],
  },
  banks: {
    short: ['{name} bietet Konten, Kredite und Versicherungen – vor allem digital.', 'Finanzhaus aus {hq} für Privatkunden und den Mittelstand.', '{name} verbindet Online-Banking mit persönlicher Beratung in ausgewählten Filialen.'],
    model: ['Verdient an der Zinsspanne zwischen Einlagen und Krediten sowie an Gebühren für Zahlungen und Depots.', 'Vermittelt Versicherungen und Fonds und erhält dafür laufende Provisionen.', 'Finanziert Betriebe und Bauvorhaben und ergänzt das Geschäft um Zahlungsdienste.'],
    origin: ['als kleine Spar- und Darlehenskasse für Handwerker', 'als Versicherungsverein von Landwirten', 'als App für das gemeinsame Haushaltsbuch'],
    prod: ['Girokonto ohne Grundgebühr', 'Baufinanzierung für Familien', 'Firmenkredit für Handwerk', 'Fondssparplan', 'Hausratversicherung', 'Bezahlkarte für Jugendliche'],
    steps: ['Start des Online-Bankings', 'Übernahme einer regionalen Privatbank', 'Einführung einer eigenen Banking-App', 'Erlaubnis für das Versicherungsgeschäft', 'Eröffnung eines Beratungszentrums in {hq}', 'Start der Baufinanzierung'],
    chances: ['Immer mehr Kunden erledigen ihre Bankgeschäfte digital.', 'Höhere Zinsen verbessern die Marge im Einlagengeschäft.', 'Der Mittelstand sucht verlässliche Kreditgeber.', 'Gebühreneinnahmen machen unabhängiger vom Zins.'],
    risks: ['Kreditausfälle steigen in einer Rezession.', 'Strenge Aufsicht und Eigenkapitalregeln binden Mittel.', 'Neue Anbieter kämpfen mit niedrigen Gebühren um Kunden.', 'Sinkende Zinsen drücken die Marge.'],
    uses: [['Eigenkapital', 'die Stärkung des Eigenkapitals'], ['Digitalisierung', 'die Digitalisierung der Abläufe'], ['Kreditwachstum', 'zusätzliche Kredite an den Mittelstand'], ['Zukäufe', 'die Übernahme kleinerer Anbieter']],
  },
  pharma: {
    short: ['{name} forscht an neuen Wirkstoffen; die wichtigsten Mittel stecken noch in der Erprobung.', 'Arzneimittelhersteller aus {hq} mit eigenem Labor und eigener Fertigung.', '{name} entwickelt Medikamente gegen seltene Krankheiten und stellt bewährte Präparate her.'],
    model: ['Verdient heute an bewährten Präparaten und steckt einen großen Teil davon in die Forschung.', 'Lizenziert eigene Wirkstoffe an größere Hersteller und erhält dafür Meilenstein- und Lizenzzahlungen.', 'Entwickelt bis zur Zulassung selbst und vertreibt die Mittel über Apotheken und Kliniken.'],
    origin: ['als Labor in einem ehemaligen Kühlhaus', 'als Ausgründung aus einem Universitätsklinikum', 'als Apothekerfamilie mit eigener Salbenküche'],
    prod: ['Wirkstoff gegen Entzündungen', 'Impfstoff für Reisende', 'Salbe gegen Hautausschläge', 'Schnelltest für Infektionen', 'Mittel gegen Migräne', 'Präparat gegen eine seltene Stoffwechselkrankheit'],
    steps: ['Zulassung des ersten eigenen Mittels', 'Bau eines Forschungszentrums in {hq}', 'Partnerschaft mit einem Universitätsklinikum', 'Start einer großen Zulassungsstudie', 'Inbetriebnahme einer neuen Abfüllanlage', 'Erwerb von Rechten an einem Wirkstoff'],
    chances: ['Eine erfolgreiche Studie kann das Unternehmen auf ein neues Niveau heben.', 'Eine alternde Bevölkerung braucht mehr Arzneimittel.', 'Eigene Fertigung macht unabhängiger von Lieferketten.', 'Partnerschaften teilen Kosten und Risiken der Forschung.'],
    risks: ['Studien können scheitern – Jahre der Arbeit wären dann verloren.', 'Zulassungen dauern lange und sind ungewiss.', 'Preisvorgaben der Krankenkassen begrenzen die Erlöse.', 'Nach Ablauf von Patenten drängen Nachahmer auf den Markt.'],
    uses: [['Studien', 'klinische Studien'], ['Forschung', 'die Forschung an neuen Wirkstoffen'], ['Fertigung', 'den Ausbau der Fertigung'], ['Vertrieb', 'den Aufbau eines eigenen Vertriebs'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  consumer: {
    short: ['{name} stellt Markenartikel her und verkauft sie im Laden und online.', 'Konsumgüterhaus aus {hq} mit bekannten Marken und treuer Kundschaft.', '{name} verbindet eigene Marken mit einem wachsenden Onlineshop.'],
    model: ['Verdient an Markenartikeln mit festen Preisen; der Handel und der eigene Onlineshop sorgen für den Absatz.', 'Betreibt Filialen und einen Versandhandel und ergänzt das Sortiment um Eigenmarken.', 'Verkauft über Supermärkte und Fachhändler; Werbung und Markenpflege sichern die Preise.'],
    origin: ['als Wochenmarktstand', 'als kleine Rösterei hinter einem Café', 'als Familienbetrieb mit einer einzigen Filiale'],
    prod: ['Kaffeemischung', 'Pflegeserie für die Haut', 'Kinderspielzeug aus Holz', 'Bio-Brotaufstrich', 'Freizeitmode', 'Haushaltsreiniger'],
    steps: ['Eröffnung der ersten eigenen Filiale', 'Start des Onlineshops', 'Bau eines Logistikzentrums bei {hq}', 'Einführung einer Bio-Linie', 'Übernahme einer bekannten Traditionsmarke', 'Umstellung auf Mehrwegverpackungen'],
    chances: ['Starke Marken erlauben stabile Preise.', 'Der Onlineshop erreicht neue, jüngere Kunden.', 'Nachhaltige Produkte gewinnen Anteile.', 'Treue Stammkunden sorgen für planbaren Absatz.'],
    risks: ['Steigende Rohstoff- und Energiekosten drücken die Marge.', 'Handelsketten verlangen Rabatte.', 'Geschmack und Moden ändern sich schnell.', 'Eine schwache Kauflaune trifft das Geschäft direkt.'],
    uses: [['Filialen', 'neue Filialen'], ['Onlineshop', 'den Ausbau des Onlineshops'], ['Logistik', 'ein neues Logistikzentrum'], ['Marken', 'den Aufbau neuer Marken'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  industry: {
    short: ['{name} baut Maschinen und Anlagen für die Industrie und wartet sie über Jahrzehnte.', 'Mittelständischer Maschinenbauer aus {hq} mit starkem Exportgeschäft.', '{name} fertigt Präzisionsteile und ganze Fertigungslinien nach Maß.'],
    model: ['Verkauft Maschinen und verdient danach lange an Ersatzteilen, Wartung und Umrüstung.', 'Plant und baut komplette Anlagen im Auftrag; Anzahlungen finanzieren die Fertigung.', 'Fertigt Komponenten in Serie für andere Maschinenbauer.'],
    origin: ['als Schlosserei am Stadtrand', 'als Gießerei für Ersatzteile', 'mit einer selbst entwickelten Fräsmaschine'],
    prod: ['Fräszentrum', 'Roboterarm für Montagelinien', 'Industriepumpe', 'Laserschneider', 'Prüfstand für Getriebe', 'Steuerung für Fertigungslinien'],
    steps: ['Bau einer neuen Fertigungshalle in {hq}', 'erster Auslandsauftrag', 'Gründung eines Servicenetzes', 'Einführung der ersten Robotersteuerung', 'Übernahme eines Zulieferers', 'Eröffnung eines Ausbildungszentrums'],
    chances: ['Automatisierung ist in vielen Branchen gefragt.', 'Das Servicegeschäft bringt stabile Einnahmen.', 'Ein voller Auftragsbestand gibt Planungssicherheit.', 'Energiesparende Maschinen ersetzen ältere Anlagen.'],
    risks: ['Aufträge brechen in einem Abschwung schnell ein.', 'Energie- und Stahlpreise schwanken.', 'Ein großer Teil des Geschäfts hängt am Export.', 'Fachkräfte für die Fertigung sind schwer zu finden.'],
    uses: [['Neues Werk', 'den Bau eines neuen Werks in {hq}'], ['Automatisierung', 'die Automatisierung der eigenen Fertigung'], ['Service', 'den Ausbau des Servicenetzes'], ['Schuldenabbau', 'den Abbau von Schulden'], ['Zukäufe', 'Übernahmen von Zulieferern']],
  },
  defense: {
    short: ['{name} liefert Schutz-, Ortungs- und Kommunikationstechnik für Behörden.', 'Sicherheitstechnik aus {hq}: Sensoren, Funk und Satellitendienste.', '{name} entwickelt Systeme zum Schutz von Netzen, Gebäuden und Grenzen.'],
    model: ['Arbeitet mit langen Verträgen der öffentlichen Hand; Wartung und Ausbildung laufen über Jahre.', 'Entwickelt im Auftrag und liefert anschließend Ersatzteile und Updates.', 'Verkauft Ortungs- und Funktechnik an Behörden und an die Betreiber wichtiger Anlagen.'],
    origin: ['als Funkwerkstatt', 'als Ingenieurbüro für Radartechnik', 'als Hersteller von Schließanlagen'],
    prod: ['Radarsensor', 'verschlüsseltes Funkgerät', 'Satellitenverbindung für Einsatzkräfte', 'Schutzsoftware für Netze', 'Überwachung für Häfen', 'Simulator für die Ausbildung'],
    steps: ['erster Auftrag des Verteidigungsministeriums', 'Bau eines Testgeländes bei {hq}', 'Start eines eigenen Satellitendienstes', 'Gründung einer Sparte für Netzschutz', 'Übernahme eines Sensorherstellers', 'Inbetriebnahme eines Ausbildungszentrums'],
    chances: ['Höhere Verteidigungsausgaben bringen neue Aufträge.', 'Langfristige Verträge machen die Einnahmen planbar.', 'Der Schutz von Netzen gewinnt an Bedeutung.', 'Eigene Technik ist schwer zu ersetzen.'],
    risks: ['Aufträge hängen an politischen Entscheidungen.', 'Exportregeln sind streng.', 'Große Projekte können sich verzögern.', 'Ausgabenkürzungen im Haushalt treffen das Geschäft.'],
    uses: [['Entwicklung', 'die Entwicklung neuer Systeme'], ['Fertigung', 'den Ausbau der Fertigung'], ['Testgelände', 'ein neues Testgelände'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  realestate: {
    short: ['{name} baut und vermietet Wohnungen und Gewerbeflächen in wachsenden Städten.', 'Wohnungsunternehmen aus {hq} mit Beständen in mehreren Städten Wiboriens.', '{name} entwickelt Stadtquartiere und behält einen Teil der Wohnungen im eigenen Bestand.'],
    model: ['Lebt von Mieten; Neubauten und Modernisierungen erhöhen den Wert des Bestands.', 'Entwickelt Projekte, verkauft einen Teil und vermietet den Rest langfristig.', 'Vermietet Büros, Läden und Hallen mit langen Mietverträgen.'],
    origin: ['als Baugenossenschaft für Arbeiterfamilien', 'mit einem einzigen Mehrfamilienhaus', 'als Hausverwaltung'],
    prod: ['Wohnquartier am Stadtrand', 'Studentenwohnheim', 'Bürohaus mit Begrünung', 'Logistikhalle', 'Seniorenwohnanlage', 'Mieter-App'],
    steps: ['Fertigstellung des ersten großen Wohnquartiers', 'Kauf eines Wohnungsbestands in {hq}', 'Start der energetischen Sanierung', 'Einstieg in Gewerbeimmobilien', 'Gründung einer Hausverwaltung', 'Bau eines Studentenwohnheims'],
    chances: ['Wohnraum in den Städten bleibt knapp.', 'Indexmieten steigen mit der Inflation.', 'Sanierungen senken Nebenkosten und erhöhen den Wert.', 'Lange Mietverträge sorgen für stabile Einnahmen.'],
    risks: ['Steigende Zinsen verteuern die Finanzierung.', 'Neue Regeln können Mieterhöhungen begrenzen.', 'Baukosten steigen.', 'Leerstand bei Büros drückt die Erträge.'],
    uses: [['Neubau', 'neue Wohnungen'], ['Sanierung', 'die energetische Sanierung'], ['Schuldenabbau', 'den Abbau von Schulden'], ['Zukäufe', 'den Kauf weiterer Bestände']],
  },
  utilities: {
    short: ['{name} versorgt Haushalte und Betriebe mit Wasser, Wärme und Strom.', 'Regionaler Versorger aus {hq} mit eigenen Netzen.', '{name} betreibt Leitungen, Wasserwerke und Wärmenetze mit geregelten Erträgen.'],
    model: ['Verdient an regulierten Netzentgelten und am Verkauf von Wasser, Wärme und Strom.', 'Betreibt Netze im Auftrag von Gemeinden und erhält feste Vergütungen.', 'Liefert Wärme über lange Verträge und baut die Netze Stück für Stück aus.'],
    origin: ['als Wasserwerk einer Kleinstadt', 'als Gaswerk am Bahnhof', 'als Zusammenschluss mehrerer Gemeindewerke'],
    prod: ['Fernwärmenetz', 'Trinkwasserversorgung', 'Stromtarif für Haushalte', 'Wärmepumpen-Service', 'Kläranlage', 'Ladestrom für Gemeinden'],
    steps: ['Bau eines neuen Wasserwerks', 'Start des Fernwärmenetzes in {hq}', 'Übernahme benachbarter Gemeindewerke', 'Umstellung auf erneuerbare Wärme', 'Modernisierung der Leitungsnetze', 'Inbetriebnahme einer neuen Kläranlage'],
    chances: ['Geregelte Netzentgelte sorgen für planbare Einnahmen.', 'Der Umbau der Wärmeversorgung bringt Investitionen mit fester Vergütung.', 'Wasser und Wärme braucht man in jeder Konjunkturlage.', 'Gemeinden suchen erfahrene Betreiber.'],
    risks: ['Hohe Investitionen binden viel Kapital.', 'Steigende Zinsen machen die Finanzierung teurer.', 'Die Regulierung legt die Erträge fest.', 'Alte Leitungen verursachen Reparaturkosten.'],
    uses: [['Netze', 'die Modernisierung der Netze'], ['Wärme', 'den Ausbau der Fernwärme'], ['Wasserwerk', 'ein neues Wasserwerk'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  telecom: {
    short: ['{name} baut Glasfaser- und Funknetze und vermietet Kapazität an andere Anbieter.', 'Netzbetreiber aus {hq}, der schnelles Internet aufs Land bringt.', '{name} betreibt Funktürme und Leitungen und verkauft Anschlüsse an Haushalte und Betriebe.'],
    model: ['Verdient an monatlichen Anschlussgebühren und vermietet Leitungen und Masten an andere Netzbetreiber.', 'Baut Netze mit Fördergeldern und vermarktet die Anschlüsse über viele Jahre.', 'Verkauft Mobilfunk- und Internetverträge mit festen Laufzeiten.'],
    origin: ['als Kabelfernsehnetz einer Stadt', 'als Funkverein von Bastlern', 'als Ingenieurbüro für Leitungsbau'],
    prod: ['Glasfaseranschluss', 'Funkmast zur Miete', 'Mobilfunktarif', 'Firmennetz', 'Rechenzentrumsanbindung', 'Router mit Kundenservice'],
    steps: ['Anschluss des ersten Dorfes an Glasfaser', 'Bau eines Funkturms in {hq}', 'Start eines Mobilfunkangebots', 'Übernahme eines regionalen Kabelnetzes', 'Eröffnung eines Rechenzentrums', 'Ausbauprogramm für ländliche Regionen'],
    chances: ['Der Bedarf an schnellem Internet wächst weiter.', 'Feste Verträge sorgen für wiederkehrende Einnahmen.', 'Vermietete Masten und Leitungen bringen stabile Erträge.', 'Förderprogramme senken die Kosten des Ausbaus.'],
    risks: ['Der Ausbau verschlingt viel Kapital.', 'Preiskampf um Kunden drückt die Erlöse.', 'Bauarbeiten verzögern sich oft.', 'Höhere Zinsen verteuern den Ausbau.'],
    uses: [['Glasfaser', 'den Glasfaserausbau'], ['Funknetz', 'neue Funkmasten'], ['Schuldenabbau', 'den Abbau von Schulden'], ['Zukäufe', 'die Übernahme regionaler Netze']],
  },
  logistics: {
    short: ['{name} bringt Pakete, Paletten und Container sicher ans Ziel.', 'Logistikdienstleister aus {hq} mit Lagern, Lastwagen und Umschlagplätzen.', '{name} übernimmt für Händler Lagerung, Versand und Rücksendungen.'],
    model: ['Verdient an Transporten und Lagerung, oft mit mehrjährigen Verträgen großer Händler.', 'Betreibt ein Netz aus Umschlagplätzen und berechnet je Sendung.', 'Organisiert Fracht auf Schiene und Straße und verdient an der Vermittlung.'],
    origin: ['mit einem einzigen Lastwagen', 'als Speditionskontor am Hafen', 'als Fahrradkurier in der Innenstadt'],
    prod: ['Paketdienst für Onlinehändler', 'Kühllager', 'Schienenfracht-Verbindung', 'Sendungsverfolgung per App', 'Lieferung am selben Tag', 'Rücksendeservice'],
    steps: ['Eröffnung des ersten großen Lagers bei {hq}', 'Start eines Paketdienstes', 'Umstellung der Flotte auf Elektro-Transporter', 'Anschluss an das Schienennetz', 'Großauftrag eines Versandhändlers', 'Bau eines Umschlagzentrums'],
    chances: ['Der Onlinehandel wächst weiter.', 'Lange Lagerverträge sorgen für stabile Auslastung.', 'Elektro-Transporter senken langfristig die Kosten.', 'Händler lagern Logistik zunehmend aus.'],
    risks: ['Treibstoffpreise schwanken stark.', 'Fahrerinnen und Fahrer sind knapp.', 'Der Preisdruck in der Branche ist hoch.', 'Ein Abschwung senkt die Mengen schnell.'],
    uses: [['Lager', 'neue Lager und Umschlagzentren'], ['Fahrzeuge', 'elektrische Fahrzeuge'], ['Technik', 'die Automatisierung der Lager'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  media: {
    short: ['{name} produziert Serien, Podcasts und Nachrichten und vermarktet Werbung.', 'Medienhaus aus {hq} mit Streaming, Radio und Verlag.', '{name} verbindet eigene Inhalte mit einer wachsenden Streaming-Plattform.'],
    model: ['Verdient an Abonnements und Werbung; erfolgreiche Formate werden an andere Sender lizenziert.', 'Vermarktet Werbeflächen in eigenen und fremden Medien.', 'Produziert Inhalte im Auftrag und verwertet die Rechte selbst.'],
    origin: ['als Lokalzeitung', 'als Radiosender in einem Hinterhof', 'als Filmstudio in einer alten Lagerhalle'],
    prod: ['Krimiserie', 'Nachrichten-Podcast', 'Streaming-Abo', 'Regionalzeitung', 'Hörbuchreihe', 'Werbeplattform für Händler'],
    steps: ['Start des eigenen Radiosenders', 'erste eigene Serie', 'Start der Streaming-Plattform', 'Übernahme eines Verlags in {hq}', 'Umbau der Zeitung zum Digitalabo', 'Bau eines neuen Studios'],
    chances: ['Eigene Inhalte lassen sich mehrfach verwerten.', 'Digitale Abos bringen planbare Einnahmen.', 'Regionale Werbung bleibt gefragt.', 'Podcasts erreichen neue Zielgruppen.'],
    risks: ['Werbeeinnahmen fallen in einem Abschwung schnell.', 'Erfolge einzelner Formate sind schwer planbar.', 'Große Plattformen konkurrieren um Aufmerksamkeit.', 'Produktionen werden teurer.'],
    uses: [['Inhalte', 'neue Serien und Formate'], ['Plattform', 'den Ausbau der Streaming-Plattform'], ['Zukäufe', 'die Übernahme kleinerer Studios'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  materials: {
    short: ['{name} stellt Spezialchemie und Werkstoffe für Industrie und Bau her.', 'Chemiehersteller aus {hq} mit eigenen Anlagen und Laboren.', '{name} liefert Kunststoffe, Lacke und Baustoffe an Betriebe in ganz Wiborien.'],
    model: ['Verkauft Grundstoffe in großen Mengen und veredelt einen Teil zu Spezialprodukten mit höherer Marge.', 'Entwickelt Rezepturen mit Kunden und liefert über lange Rahmenverträge.', 'Betreibt Anlagen im Verbund, damit Nebenprodukte weiterverwertet werden.'],
    origin: ['als Farbenmühle', 'als Ziegelei', 'als Labor für Klebstoffe'],
    prod: ['Spezialkleber', 'Dämmstoff', 'Lack für Maschinen', 'Kunststoffgranulat', 'Zusatz für Beton', 'Dünger aus Reststoffen'],
    steps: ['Bau der ersten Großanlage bei {hq}', 'Gründung eines Forschungslabors', 'Umstellung auf Recycling-Rohstoffe', 'Übernahme einer Lackfabrik', 'Inbetriebnahme eines eigenen Kraftwerks', 'Start einer Baustoffsparte'],
    chances: ['Spezialprodukte erzielen höhere Preise.', 'Recycling senkt Rohstoffkosten.', 'Bau und Industrie brauchen neue Werkstoffe.', 'Enge Zusammenarbeit bindet Kunden.'],
    risks: ['Hohe Energie- und Gaspreise belasten die Kosten.', 'Umweltauflagen erfordern teure Umbauten.', 'Die Nachfrage schwankt mit der Konjunktur.', 'Rohstoffpreise sind schwer vorherzusagen.'],
    uses: [['Neue Anlage', 'eine neue Produktionsanlage'], ['Recycling', 'Anlagen für Recycling'], ['Energie', 'eine eigene Energieversorgung'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
  health: {
    short: ['{name} betreibt Praxen, Labore und Reha-Kliniken.', 'Gesundheitsdienstleister aus {hq} mit Kliniken und Pflegeeinrichtungen.', '{name} verbindet Labordiagnostik mit einem Netz aus Praxen.'],
    model: ['Rechnet Leistungen mit Krankenkassen ab; hohe Auslastung der Einrichtungen ist entscheidend.', 'Bietet Labortests für Praxen und Kliniken an und berechnet je Untersuchung.', 'Betreibt Pflegeheime und ambulante Dienste mit festen Sätzen.'],
    origin: ['als Gemeinschaftspraxis', 'als Kurhaus', 'als kleines Labor im Keller einer Praxis'],
    prod: ['Reha-Programm für den Rücken', 'Labortest für Blutwerte', 'ambulanter Pflegedienst', 'Praxis-App für Termine', 'Kurklinik', 'Schlaflabor'],
    steps: ['Eröffnung der ersten Reha-Klinik', 'Bau eines Großlabors in {hq}', 'Übernahme mehrerer Praxen', 'Start eines Pflegedienstes', 'Einführung digitaler Terminbuchung', 'Eröffnung eines Ausbildungszentrums für Pflege'],
    chances: ['Eine älter werdende Bevölkerung braucht mehr Versorgung.', 'Digitale Abläufe sparen Zeit und Kosten.', 'Labordiagnostik ist wenig konjunkturabhängig.', 'Kleinere Praxen suchen starke Partner.'],
    risks: ['Pflegekräfte sind knapp.', 'Die Vergütung der Kassen wird politisch festgelegt.', 'Löhne sind der größte Kostenblock.', 'Strenge Auflagen erhöhen den Aufwand.'],
    uses: [['Kliniken', 'neue Kliniken und Praxen'], ['Labor', 'den Ausbau der Labore'], ['Digitalisierung', 'die Digitalisierung'], ['Schuldenabbau', 'den Abbau von Schulden']],
  },
};

/** Abspaltung: eigene Wendungen ({parent}, {unit}, {pyear} Gründung der Mutter, {year} Abspaltung) */
export const SPIN = {
  short: [
    '{unitDesc} – hervorgegangen aus der {unit}-Sparte der {parent}.',
    'Eigenständig seit {year}: {name} führt das {unit}-Geschäft der {parent} weiter ({unitDesc}).',
    '{name} ist die frühere {unit}-Sparte der {parent}; Schwerpunkt: {unitDesc}.',
  ],
  open: [
    'Die Wurzeln von {name} reichen bis {pyear} zurück, als {parent} in {hq} gegründet wurde.',
    'Die gemeinsame Geschichte mit {parent} beginnt {pyear} in {hq}.',
    'Als {parent} {pyear} in {hq} entstand, ahnte noch niemand, dass daraus einmal zwei Börsenunternehmen werden würden.',
  ],
  grow: [
    'Innerhalb des Konzerns wuchs die Sparte {unit} über die Jahre zu einem eigenen Geschäft mit eigenen Kunden heran.',
    'Die Sparte {unit} entwickelte sich vom Nebenzweig zu einem wichtigen Standbein des Konzerns.',
    'Mit der Zeit bekam die Sparte {unit} eigene Werkstätten, einen eigenen Vertrieb und eine eigene Führung.',
  ],
  split: [
    '{year} beschloss {parent}, die Sparte abzuspalten, damit sich beide Unternehmen auf ihr Kerngeschäft konzentrieren können.',
    'Im Jahr {year} folgte die Abspaltung: Die Aktionäre der {parent} erhalten Aktien der neuen Gesellschaft.',
    'Seit der Abspaltung {year} geht {name} eigene Wege, bleibt der {parent} aber als Partner verbunden.',
  ],
  steps: ['Aufbau der Sparte {unit} innerhalb der {parent}', 'eigene Fertigung und eigener Vertrieb für das {unit}-Geschäft', 'erster großer Auftrag der Sparte {unit}', 'Bündelung aller {unit}-Aktivitäten in {hq}'],
  chances: ['Als eigenständiges Unternehmen kann {name} schneller entscheiden.', 'Die gemeinsame Herkunft mit {parent} öffnet Türen bei bestehenden Kunden.'],
  risks: ['Gemeinsame Dienste mit {parent} müssen erst ersetzt werden.', 'Ohne den Rückhalt des Konzerns ist die Finanzierung anspruchsvoller.'],
};
