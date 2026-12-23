# Bildmodell: Fotos zu Meldungen, zur Zeitung, zu den Firmensitzen und zu den Orten

Stufe 1 (0.213.0): Meldungen der Nachrichtenliste bekommen ein Foto von einem Bildmodell statt der gezeichneten Szene.
Stufe 2 (0.214.0): Die Titelseite der Schlussglocke (Aufmacher und bis zu zwei Nebengeschichten je Ausgabe) bekommt Fotos,
der Wiborische Kurier (reMarkable) setzt das Foto des Aufmachers in Graustufen.
Stufe 3 (0.217.0): Jeder Firmensitz (Spielerfirmen und notierte Computerfirmen) bekommt ein Foto zu seinem Zustand (Stufe,
normal, Krise, Baustelle); seit 0.219 nur noch bei Tag, jede Firma mit eigenem Gebäude.
0.219: **Fotos immer bei Tageslicht** – für alle Arten (Meldungen, Zeitung, Firmensitze, Orte). Nachtfotos waren viel zu dunkel,
und das unabhängig erzeugte Nachtfoto eines Firmensitzes zeigte ein anderes Gebäude als das Tagfoto. Die Zeichnungen behalten
ihre echte Tageszeit.
Stufe 4 (0.218.0): Ortsbilder – je Region drei Tagesansichten (Landschaft, Hauptort, Wirtschaft) oben in der Detailtafel der
großen Karte, je Stadt mit Firmensitz ein Ortsbild neben dem Lageplan des Firmensitzes.
Stufe 5 (0.220.0): Porträtfotos erfundener Figuren – je Person ernst, freundlich und besorgt (dieselbe Person) statt der
gezeichneten Porträts; Spieler behalten ihren Avatar.
Stufe 6 (0.221): Szenen der Bevölkerung – Proteste und Streiks nach Ort, Thema, Gruppe, Größe und Jahreszeit sowie der ruhige
Alltag (Markt, Café, Park je Jahreszeit) als Foto; gleiche Kombination, gleiches Foto. Dazu das Kopfbild „Mein Tag“ als Foto bei Tag.

Das Spiel braucht das Bildmodell nie: Ist es aus, nicht erreichbar, zu langsam, über dem Stundenbudget, die Sicherung
ausgelöst, die Datei unbrauchbar oder ein Bild verworfen, zeigt das Spiel wie bisher die gezeichneten Bilder (`public/js/art`);
fehlt ein Ortsbild, steht an seiner Stelle nichts (die Karte bleibt rein gezeichnet).

Code: `server/src/imagegen.js` (Dienst), `server/src/imageprompt.js` (Beschreibung), `server/src/routes/imagegen.js` (Routen),
`server/public/js/adminbild.js` (Admin-Bereich), `server/public/js/art/ill.js` (Anzeige im Spiel), `server/public/js/press.js`
(Titelseite der Zeitung), `server/public/js/art/newsart.js` (`articleSpec`, `frontSpecs`: Bildpläne der Titelseite, gemeinsam für
Spiel, Server und E-Ink), `server/src/remarkable/pdf.js` (`einkPhoto`, Kurier). Tests: `server/src/imagegen.test.js` (Stufe 1),
`server/src/imagegen2.test.js` (Zeitung und Kurier), `server/src/imagegen3.test.js` (Nachholen), `server/src/imagegen4.test.js`
(Firmensitze), `server/src/imagegen5.test.js` (Orte), `server/src/imagegen6.test.js` (nur Tagfotos, eigenes Gebäude je Firma), `server/src/imagegen7.test.js` (Nachtlauf), `server/src/imagegen9.test.js` (Personen). Firmensitz im Spiel: `server/public/js/karte.js` `hqFigHtml`; Ortsbilder:
`karte.js` `regionPhotoHtml`, `townPhotoHtml`, Detailtafel `server/public/js/art/map.js` `panelHtml`.

## Ablauf

1. Eine Meldung erscheint in der Nachrichtenliste (`game.addNews`, nur sichtbare Meldungen; unsichtbare echte Meldungen
   bekommen kein Bild). Ist das Bildmodell an und die Art „Meldungen“ eingeschaltet, kommt ein Auftrag in die Warteschlange.
2. Die Warteschlange arbeitet **eine Anfrage zur Zeit** ab, nach Vorrang (Testbild, Neu erzeugen, Meldungen, Zeitung,
   Firmensitze der Spielerfirmen, Orte (Städte der Spielerfirmen und Regionen), zuletzt Nachholen samt Firmensitzen der
   Computerfirmen und den übrigen Städten). Aufträge älter als zwei Stunden verfallen, höchstens 40 warten.
3. Aus der Meldung wird der Szenenplan berechnet wie im Spiel (`newsSpec` und `planScene`, Variante 0) und daraus die
   Beschreibung (`imageprompt.js`).
4. Anfrage `POST <Endpunkt>/images/generations` mit `{model, prompt, size, n: 1, response_format: 'b64_json'}` und
   `Authorization: Bearer <Schlüssel>`, falls einer eingetragen ist. Zeitlimit über `AbortSignal`, keine Weiterleitungen.
5. Antwort: `data[0].b64_json` oder `data[0].url`. Eine Adresse wird nur geladen, wenn sie auf denselben Rechner und Port
   zeigt wie der Endpunkt (sonst abgelehnt), mit Größengrenze.
6. Prüfen und umrechnen: `inspectImage` (Signatur, Aufbau, nur PNG/JPEG/WebP, keine HTML-/SVG-Zeichen, höchstens 12 MB),
   Kantenlänge 64 bis 4096 Pixel, dann mit resvg mittig füllend auf **960 × 540** (Firmensitze und Firmenbilder bis 1600 × 900, siehe dort) zugeschnitten und mit jpeg-js als JPEG
   (Qualität 82) neu kodiert. Metadaten fallen dabei weg.
7. Optional Prüfmodell (siehe unten). Abgelehnt → einmal neu mit anderer Bildaufteilung, dann bleibt das gezeichnete Bild.
8. Speichern in der Tabelle `genimages`. Die Meldung bekommt `gimg = '<sha256>.jpg'` und `gtod` (Tageszeit/Wetter der
   Beschreibung), der Spielstand wird als geändert markiert, alle Browser bekommen `{type: 'newsImg', id, gimg, gtod}`.

## Zeitung (Stufe 2)

1. Eine Ausgabe der Schlussglocke erscheint (`press.js` `publish`, auch Vorab-, Wochenend-, Sonntags-, Feiertags-, Morgen-
   und Firmenausgabe). Sobald ihre Texte stehen (Vorlage bzw. Modelltexte, `ready`), ruft die Zeitung `imagegen.onPaper`.
   Ist das Bildmodell an und die Art „Zeitung“ eingeschaltet, kommt je Bild der Titelseite ein Auftrag in die Warteschlange:
   der Aufmacher (`x.lead`) und bis zu zwei Nebengeschichten (erste zwei von `politics, events, players, pop, budget, feature,
   weekend` mit Überschrift und Text) – genau die Bilder, die `frontHtml` im Spiel zeigt. `ref = '<Ausgabe>|lead'` bzw.
   `'<Ausgabe>|<Rubrik>'`, Vorrang nach den Meldungen.
2. Der Szenenplan entsteht wie im Spiel: `frontSpecs` (Startwert `<Ausgabe>|lead` bzw. `<Ausgabe>|<Rubrik>`, Kategorie
   Firmen/Börse bzw. nach Rubrik, Stimmung aus dem Index, bei Ereignissen und Bevölkerung nie freundlich) und `articleSpec`
   (Bildbezug aus Kicker, Überschrift und Text über `newsmatch.js`). Daraus die Beschreibung wie bei Meldungen; Überschrift
   und Text wählen nur das Motiv, kein Wort davon geht in die Beschreibung. Die Prüfung auf Namen der echten Welt gilt ebenso.
3. Das Foto hängt am Artikel (`gimg`, `gtod`, im Spielstand der Zeitung); Rundruf
   `{type: 'paperImg', id: <Ausgabe>, key: 'lead'|<Rubrik>, gimg, gtod}`. Der Artikel wird beim Anhängen neu gesucht (die
   Modelltexte ersetzen Artikel-Objekte); passt seine Szene nicht mehr (Ausgabe inzwischen neu gesetzt), bekommt er das Bild
   nicht, und der neue Artikel wird neu bestellt.
4. Keine doppelten Aufträge: Ein Artikel mit Foto, ein wartender oder laufender Auftrag für dieselbe `ref` wird nicht neu
   bestellt. Wird eine Ausgabe neu gesetzt (z. B. Vorab- und danach Abendausgabe desselben Tags, gleiche Kennung), bekommt ein
   Artikel mit **derselben Szene** (erster Satz der Beschreibung: Motiv, Ort, Licht, Ausschnitt, Stimmung) das vorhandene Bild
   sofort und ohne Anfrage – auch eine neu erzeugte Variante. Hat die Spielleitung das Bild dieser Szene verworfen, wird es
   nicht neu bestellt. Ändert sich die Szene, gibt es ein neues Bild.
5. Galerie: Art „Zeitung“ mit der Überschrift des Artikels; „Verwerfen“ nimmt `gimg`/`gtod` vom Artikel und schickt
   `{type: 'paperImg', id, key, gimg: null}`, „Neu erzeugen“ bestellt eine andere Bildaufteilung (ersetzt das alte Bild),
   solange die Ausgabe im Archiv ist.
6. Pflege wie bei Meldungen: nach 30 Tagen gelöscht; Artikel, deren Bild nicht mehr da ist, zeigen wieder die Zeichnung.

Im Spiel (`public/js/press.js` `frontHtml`): Die Pläne kommen aus `frontSpecs`, `genPlan` (`art/ill.js`) hängt das Foto an,
`illHtml` zeigt es wie bei Meldungen (ohne Wetterebene, Rückfall auf die Zeichnung, wenn es nicht lädt; Spieler-Einstellung
„Fotos vom Bildmodell“). Bildunterschrift dann „KI-Bild: Redaktion“ statt „Illustration: Redaktion“. `paperImg`
aktualisiert die offene Ausgabe ohne Neuladen. Die Titelblätter im Archiv haben keine Bilder.

Wiborischer Kurier (reMarkable, `remarkable/kurier.js`, `pdf.js`): Hat der Aufmacher ein Foto (Aufmacher der Schlussglocke
oder Meldung mit `gimg`), steht es im Rahmen des gezeichneten Bilds über der Schlagzeile – Graustufen, Kontrast gestreckt,
für E-Ink (`einkPhoto`, jpeg-js), Bildunterschrift „KI-Bild: …“. Ohne Foto bleibt die Ausgabe wie bisher. Siehe
[REMARKABLE.md](REMARKABLE.md).

## Firmensitze (Stufe 3)

1. **Wer:** alle Firmen der Karte (`geo.js` `geoFirms`, dieselbe Liste wie `geoView`): notierte Computerfirmen und Spielerfirmen,
   die nicht geschlossen sind. Zustand je Firma: Stufe (`npcStage` bzw. `firmStage`, 0 übernommener Betrieb … 4 Campus; Spielerfirmen seit Paket 9 Stufe 0, solange sie in der
   Firmenstufe „Kleiner Mittelstand“ sind, danach Firmenstufe + 1), Krise (Computerfirma
   in der Phase `niedergang`, Spielerfirma mit `crisis`) und Baustelle (Phase `wachstum`/`erneuerung` bzw. laufendes Projekt).
   Krise geht vor Baustelle.
2. **Was:** je Firma und Zustand ein Foto bei Tag. Kennung (zugleich `ref` in `genimages`, Art `firmen`):
   `firma|<Kürzel>|<Stufe>|<normal|krise|bau>|day`. **Keine Nachtfotos** (seit 0.219): Sie waren zu dunkel, und weil Tag- und
   Nachtfoto zwei unabhängige Anfragen waren, zeigte das Nachtfoto ein anderes Gebäude (andere Fassade, Höhe, Kranstellung).
   Alte Zeilen mit `|night` nimmt der erste Abgleich nach dem Start außer Gebrauch (`status = 'verworfen'`, `reason = 'ersetzt'`,
   Bytes frei); sie stehen nicht mehr in `himg`, die Galerie zeigt sie als „Nachtfoto, nicht mehr im Spiel“ ohne „Neu
   erzeugen“, und ein alter Nachtauftrag fällt ohne Anfrage weg.
3. **Wann:** Abgleich `ImageGen.onGeo()` im Takt des Nachholens (alle 5 Minuten, `backfill`) und sofort, wenn `geoView` eine
   Firma in einem neuen Zustand sieht (`hqImgFor` stößt den Abgleich an). Spielerfirmen zuerst (Vorrang „Firmensitze“, aus dem
   ganzen Stundenbudget), Computerfirmen mit dem Vorrang des Nachholens und nur aus dem Rest des Stundenbudgets (ein Viertel
   bleibt frei); Computerfirmen nur bei eingeschaltetem Nachholen (`bildNachholen`) oder mit „Jetzt nachholen“. Wartende oder
   laufende Aufträge derselben Kennung werden nicht doppelt bestellt; nach einem Fehler oder einer Ablehnung durch das
   Prüfmodell wartet die Kennung 6 Stunden, von der Spielleitung verworfene Fotos werden nicht neu bestellt.
   **Neues Gebäude:** Passt der erste Satz (`sceneOf`, das Gebäude) eines gespeicherten Fotos nicht mehr zur heutigen
   Beschreibung (z. B. Fotos von vor 0.219), holt das Nachholen es mit seinem Vorrang und aus dem Rest des Budgets neu
   (`refit`); das alte bleibt sichtbar, bis das neue da ist. Fotos mit `checkedBy = 'admin'` bleiben.
4. **Rückkehr:** Fotos früherer Zustände bleiben gespeichert. Kehrt eine Firma in einen Zustand zurück (z. B. nach der Krise),
   gelten die gespeicherten Fotos sofort und ohne neue Anfrage.
5. **Zuordnung:** Kürzel → `{day, night}` der Fotos zum aktuellen Zustand, im Speicher (`ImageGen.hq`), aus `genimages`
   aufgebaut. `geoView` hängt an jede Firma mit Foto `himg: {day}` (nur vorhandene, nie `night`). Ändert sich etwas (neues Foto,
   anderer Zustand, verworfen), bekommen alle Browser `{type: 'hqImg', sym, himg}`.
6. **Beschreibung** (`imageprompt.js` `hqPrompt`, Merkmale `hqLook`) – jede Firma bekommt ein eigenes Gebäude (seit 0.219;
   vorher sahen die Sitze fast gleich aus: Glasblock zwischen Fachwerkhäusern, Platz davor):
   - Bauform nach `firmKind` wie in der Zeichnung (übernommener Betrieb – Schlüssel `garage` –, kleines Büro, Bürohaus, Werk für Industrie, Auto, Chemie,
     Verteidigung und Logistik ab Stufe 2, Hochhaus, Campus). Je Bauform ein Wörterbuch von Baustilen (`HQ_STYLES`, 7 bis 12
     je Bauform): Büro- und Werkstattbau der 1970er, Backsteinwerkstatt mit Bürotrakt, Gewerbebau der 1980er, Bürohaus vor
     Werkhalle, Sheddachwerkstatt, Gewerbebau mit Blechfassade, umgebauter Hof (kleiner Betrieb seit Paket 8: der übernommene
     Betrieb eines kleinen Mittelständlers, daneben eine Werkhalle mit offenem Rolltor und ein Hof mit Lieferwagen, etwas in die
     Jahre gekommen; bis dahin Wohnhaus mit Garage der Gründer); Gründerzeit-Stadthaus, Pavillon aus Holz und Glas, umgebaute Werkstatt, Eckhaus, Villa, Speicher am Wasser
     (kleines Büro); Backstein-Loft, Backsteinbau um 1900 mit Uhrturm ohne Ziffern, Betonbau im Stil des Brutalismus,
     geschwungene Glasfassade, weißer Kubus auf Stützen, Terrassenbau mit begrünten Dächern, klassizistischer Steinbau wie eine
     alte Bank (Bürohaus); Sheddachhalle, Backsteinfabrik, Wellblechhalle, alte Mühle, Hochregalhalle, Tonnendach-Hallen, Silos
     (Werk); Glasturm mit runden Ecken, Rundturm, Stufenturm, Turm mit Steinlisenen, Turm mit Stahlgitter, Turm auf Sockelbau,
     Turm mit Sonnenlamellen, Backsteinturm, gedrehter Turm (Hochhaus); Holz-Glas-Campus, Ringbau um einen Hof, begrünte Bauten
     am Hang, weiße Kuben, Fabrik-Campus, langer Bau am Seeufer (Campus). Die Branche gewichtet passende Stile doppelt.
   - Eigene Merkmale aus dem Startwert der Firma (Kürzel, gut gemischter Hash je Merkmal): Höhe, Fassadenmaterial mit Farbe
     (Ziegel, Klinker, Sandstein, Putz, Sichtbeton, Keramik, Holz, Metall, getöntes Glas), Fensterbild, Dach bzw. Turmkrone,
     Eingang, Vordergrund (Allee, Parkplatz, Kai, Platz, Hang, Park, Kreuzung, Werkhof, Bahngleis …), Umgebung über `BG_EN`
     (passend zum Vordergrund; Altstadt nur noch eine von vielen) und Kamerastandpunkt (frontal, Ecke, leicht erhöht,
     Straßenhöhe …). Firmenfarbe wie in der Zeichnung (`firmTraits`). Ab Stufe 2 ein Branchendetail (`HQ_SECTOR_EN`, z. B.
     Antennen, Laborflügel, Laderampen mit Lkw, Funkmast). Alles gleich für normal, Krise, Baustelle und den zweiten Versuch;
     Material und Firmenfarbe auch über alle Stufen. Ein Test verlangt bei 20 Firmen derselben Bauform mindestens 15
     verschiedene Kombinationen aus Stil, Material, Vordergrund und Umgebung.
   - Firmenfarbe nur am Vordach und an einigen Fassadendetails; kein Schild, keine Tafel, keine leeren Felder am Gebäude (seit
     0.221.2; vorher eine leere Schildtafel, die wie ein unbefülltes Feld wirkte; solche Fotos holt das Nachholen bzw. der
     Nachtlauf neu). Nie Name, Kürzel oder Region.
   - Immer Tageslicht. **Nie Wetter, nie Nacht.**
   - Krise: Gerüst mit Netz an der Fassade, viele dunkle Fenster, leerer Vorplatz, keine Menschen. Baustelle: Turmdrehkran,
     Rohbau und Bauzaun neben dem Gebäude (beim kleinen Betrieb ein kleiner Mobilkran).
   - Fester Anhang (`SUFFIX`) und Prüfung auf Namen der echten Welt (`realHit`); bei einem Treffer eine neutrale Beschreibung.
7. **Im Spiel** (`karte.js` `hqFigHtml`, Firmenporträt, öffentliche Firmenansicht, Meine Firma): Hat die Firma in den
   Kartendaten ein Foto zum gezeigten Zustand und sind „Fotos vom Bildmodell“ an (`ill.js` `genUsable`), steht das Foto über
   einer ruhigen Fläche in Firmenfarbe mit Logo da; ohne Foto bleibt in öffentlichen Ansichten (`pub`) die Fläche, eine
   Zeichnung gibt es nur im Cockpit von „Meine Firma“ bei ausgeschaltetem Bildmodell – zu jeder Uhrzeit das Tagfoto, ohne Abdunkeln (die Zeichnung ohne Foto folgt weiter `hqTod`). Gleiche
   Darstellung wie bei Meldungen (`photoHtml`: ohne Wetterebene, `data-wfx-w`); lädt es nicht, zeichnet der Platzhalter den
   Firmensitz wie bisher. Bildunterschrift mit „KI-Bild“. `hqImg` aktualisiert Kartendaten und Bild ohne Neuladen.
8. **Galerie:** Art „Firmensitz“ mit Firmenname, Stufe und Zustand; Filter „Firmensitze“, Zählerzeile
   „Firmensitze: n von m mit Foto“ (`status().firmen`). „Verwerfen“ nimmt das Foto aus `himg` (Rundruf `hqImg`), das Spiel zeigt
   wieder die Zeichnung; „Neu erzeugen“ bestellt eine andere Kameraposition und ersetzt das alte Foto.
9. **Pflege:** Kein Löschen nach 30 Tagen. Fotos einer Firma gehen erst, wenn sie von der Börse genommen oder geschlossen ist
   (stündliche Pflege, nur wenn Firmen geladen sind).

## Orte (Stufe 4)

1. **Was:** je Region (`geodata.js` `REGIONS`: wiborg, nordhafen, talheim, kesselbach, oberwald, rotenmoor) drei Tagesansichten –
   `landschaft` (typische Landschaft), `ort` (Hauptort, typisches Ortsbild der Region), `wirtschaft` (typische Wirtschaft nach
   `REGIONS[k].econ`: Regierungsviertel und Bankenviertel, Seehafen mit Werft und Windrädern vor der Küste, Weinberge und
   Obstgärten am See, Stahlwerk und Chemiepark, Talsperre und Sägewerk im Gebirge, Solarparks, Getreidefelder und Biogas) –,
   zusammen 18 Fotos; dazu je Stadt aus `places.js` `SITZE`, in der gerade eine Firma ihren Sitz hat (`geoFirms`, Feld `hq`), ein
   Ortsbild. Nur Tageslicht, nie Wetter. Kennung (zugleich `ref` in `genimages`, Art `orte`): `ort|region|<Region>|<Ansicht>`
   bzw. `ort|stadt|<Stadt>`.
2. **Wann und wer zuerst:** im Takt des Nachholens (`backfill`, alle 5 Minuten, `ImageGen.onPlaces`). Städte der Spielerfirmen
   zuerst (Vorrang „Orte“, aus dem ganzen Stundenbudget, auch bei ausgeschaltetem Nachholen), dann die 18 Regionsansichten
   (Vorrang „Orte“) und die übrigen Städte (Vorrang des Nachholens) – beide nur aus dem Rest des Stundenbudgets (ein Viertel
   bleibt frei) und nur bei eingeschaltetem Nachholen (`bildNachholen`) oder mit „Jetzt nachholen“. Wartende oder laufende
   Aufträge derselben Kennung werden nicht doppelt bestellt (mehrere Firmen in derselben Stadt: ein Bild); nach einem Fehler oder
   einer Ablehnung durch das Prüfmodell wartet die Kennung 6 Stunden, von der Spielleitung verworfene Fotos werden nicht neu
   bestellt.
3. **Beschreibung** (`imageprompt.js` `regionPrompt`, `townPrompt`), nur aus festen Wörterbüchern:
   - Regionen: `REGION_EN` (Bildinhalt je Region und Ansicht), Ausschnitt je Ansicht (Panorama von einem erhöhten Punkt,
     Straßenansicht, Überblick über die Wirtschaft), Menschen nur, wo sie hingehören.
   - Städte: Charakter aus Region und Wortteilen des Namens (`townType`, `TOWN_RULES`): -hafen, -haven, -münde, -koog, -wiek,
     Anker, Kutter → Hafenstadt (an der Küste Seehafen, sonst Binnenhafen am Kanal); -zeche, -schacht und -feld im Industriegürtel
     → Bergbaustadt, sonst Bauerndorf; Eisen → Stahlstadt; -quell, -brunn → Kurort; Reben, Traube, Kelter, Lese → Weindorf;
     Hopfen, Blüte/Obst, Moor, Sonne, -mühl, -stein, -burg, -brück/-furt; -wald, -grund, Tann, Nadel → im Bergland Bergdorf, sonst
     Waldort. Ohne Treffer der Charakter der Region (Vorort der Hauptstadt, Küstenort, Marktstädtchen, Industriestadt, Bergdorf,
     Bauerndorf). Dazu die Umgebung der Region (`TOWN_SETTING_EN`). Mehrere Fassungen eines Charakters werden fest nach dem
     Namen verteilt (gleiche Stadt, gleiche Beschreibung). Der Name selbst steht nie in der Beschreibung.
   - Licht immer „in natural daylight, soft shadows“, kein Wetter, keine Tageszeit außer Tag. Fester Anhang `SUFFIX`, Prüfung
     auf Namen der echten Welt (`realHit`); bei einem Treffer eine neutrale Ersatzbeschreibung (`ORT_NEUTRAL`).
4. **Zuordnung:** im Speicher (`ImageGen.plc`, aus `genimages` aufgebaut, bei jedem Abgleich neu): Region → Ansicht → Datei,
   Stadt → Datei. `geoView` liefert `places: {regions: {<Region>: {landschaft?, ort?, wirtschaft?}}, towns: {<Stadt>: <Datei>}}`
   (nur vorhandene Fotos, nur Städte mit Firmensitz; Schalter `bildOrte` aus: leer). Neues Foto oder verworfen: Rundruf
   `{type: 'placeImg', region, view, file}` bzw. `{type: 'placeImg', town, file}` (`file: null` nach dem Verwerfen).
5. **Im Spiel** (`karte.js`): 
   - Detailtafel einer Region auf der großen Karte (`map.js` `panelHtml`, über `state.photo`): oben das Foto einer Ansicht,
     ohne eigene Wahl die des Spieltags (`day % 3`, wechselt täglich), darunter „<Ansicht> · KI-Bild“ und kleine Knöpfe
     „Landschaft“, „Ort“, „Wirtschaft“ (`aria-pressed`, nur vorhandene Ansichten) zum Umschalten. Die Wahl gilt je Karte und
     Region, solange die Seite offen ist.
   - Standort (`karte.js` `siteHtml`; Klappe „Standort“ in Firmenporträt, Aktienseite und öffentlicher Firmenansicht): ein
     Bild der Stadt mit der Unterschrift „<Stadt> · KI-Bild“ (breit höchstens 420 px) neben dem Satz zur Lage.
   - Darstellung wie bei Meldungen (`ill.js` `genImgHtml`: lazy, `/img/gen/<sha256>.jpg`, `data-wfx-w`, keine Wetterebene).
     Fehlt das Foto, ist es verworfen, lädt es nicht, ist der Schalter aus oder hat der Spieler „Fotos vom Bildmodell“
     abgeschaltet, steht dort nichts (kein Ersatzbild, die Karte bleibt unverändert gezeichnet). `placeImg` aktualisiert offene
     Detailtafeln und Firmensitze ohne Neuladen.
6. **Galerie:** Art „Ort“ mit Titel „<Region>: <Ansicht>“ bzw. „<Stadt> (<Region>)“; Filter „Orte“, Zählerzeile „Orte: n von m
   mit Foto“ (`status().orte`, 18 Regionsansichten plus je Firmensitz-Stadt eins). „Verwerfen“ nimmt das Foto aus `places`
   (Rundruf `placeImg` mit `file: null`), „Neu erzeugen“ bestellt eine andere Kameraposition und ersetzt das alte Foto.
7. **Pflege:** Kein Löschen nach 30 Tagen. Regionsfotos bleiben; Ortsbilder einer Stadt gehen, wenn keine Firma mehr ihren
   Sitz dort hat (stündliche Pflege, nur wenn Firmen geladen sind).

## Personen (Stufe 5)

Code: `server/src/imageperson.js` (Wer, Beschreibung, Anfragen, Zuordnung, Pflege; `imagegen.js` ruft es für die Art
`personen`), `server/public/js/art/personphoto.js` (Kennung, Ausdruck, Plakette; ohne DOM), `server/public/js/personimg.js`
(Karte laden, Rundruf), `art/pplui.js` `pplPic` und `art/crowd.js` `moodFaces` (Anzeige). Test: `server/src/imagegen9.test.js`.

1. **Wer** (`personsOf(g)`): feste Figuren – Schlüsselpersonen der Spielerfirmen (Organigramm, `firm.list[].keys`, zuerst),
   Bewerber (`cands`), Vorstandschefs der Computerfirmen (`s.strat.ceo`), Regierungschef/in und Kabinett (`gov.coalition.head`,
   `gov.ministers`, Rolle `minister`), Redner der Regierungserklärung und der Debatten (`coalition.declaration`,
   `pol.pipeline[].debate`) und Spitzenkandidaten (`gov.election.pledges`, Rolle `politik`) – und Bürger: Stimmen aus dem Volk zum
   letzten Gesetz (`pop.lastLaw.voices`), Reportage des Stimmungsberichts (`pop.voice.week.reportage.lines`) und je
   Bevölkerungsgruppe die drei Gesichter (`moodFaces`, Merkmale aus `groupTraits` wie im Spiel). Je Startwert einmal.
   Spielernamen kommen nie auf die Liste (Spieler behalten ihren Avatar; Regierungschef/in oder Minister/in, die Spieler sind,
   fehlen ebenso). Die Antworten von „Frag das Volk“ sind persönlich und bleiben gezeichnet. Journalisten haben im Spiel kein
   Porträt und daher kein Foto.
2. **Startwert** genau wie im Spiel: `pplPic(name, {seed, role})` → `seed ?? name`, Bürgerstimmen `<wer>|<Text>`, Reportage
   `<wer>|<Gruppe>|rep`, Gesichter `<Gruppe>||<0..2>`. Name und Rolle der Liste sind die des Spiels, damit `portraitTraits` dieselben
   Merkmale liefert. Zeigt das Spiel denselben Startwert mit einer anderen Rolle (z. B. ein Minister als Redner), gilt das Foto
   der zuerst gelisteten Rolle – es ist dieselbe Person.
3. **Was:** je Person drei Fotos derselben Person. Zuerst **ernst** (`POST <Endpunkt>/images/generations`, Größe `1024x1024`),
   dann **freundlich** und **besorgt** aus dem gespeicherten ernsten JPEG über `POST <Endpunkt>/images/edits` (multipart/form-data:
   `model`, `image` (JPEG), `prompt` „Same person, same face, same hairstyle, same clothing, same background and framing. Only change
   the facial expression to …“, `size`, `n=1`, `response_format=b64_json`; gleiches Zeitlimit, keine Weiterleitung, Fehlertexte
   ohne Adresse und Schlüssel). Antwortet der Dienst beim Bearbeiten mit 404, 405, 501 oder einem anderen 4xx außer 401, 403, 408
   und 429, merkt er sich das 24 Stunden (`status().personen.edits: false`): keine Ausdrücke, alle Stimmungen zeigen das ernste
   Foto – nie ein zweites, unabhängig erzeugtes Foto (das wäre eine andere Person). Seit 0.221.1: Ein Serverfehler (5xx) beim
   Bearbeiten wird einmal ohne `size`, `n` und `response_format` wiederholt; Fehler beim Bearbeiten lösen nie die Sicherung aus;
   nach `EDIT_FAILS_MAX` = 3 Fehlern nacheinander gilt Bearbeiten ebenfalls 24 Stunden als nicht unterstützt. Für das Bearbeiten
   kann ein eigenes Bildmodell eingestellt werden (`bildEditModel`, leer = `bildModel`). Gespeichert wird quadratisch **512 × 512**
   (mittig füllend, JPEG neu kodiert). Kennung (`ref`): `person|<Startwert>|<ernst|freundlich|besorgt>`.
4. **Wann und wer zuerst:** im Takt des Nachholens (`backfill` → `person.sync`). Schlüsselpersonen der Spielerfirmen mit Vorrang
   „Personen“ (5, wie Orte) aus dem ganzen Stundenbudget, auch bei ausgeschaltetem Nachholen; alle anderen mit dem Vorrang des
   Nachholens, nur aus dem Rest (ein Viertel bleibt frei) und nur bei eingeschaltetem Nachholen oder mit „Jetzt nachholen“ – die
   Bürger also vor allem im Nachholen (auch nachts). Ist das ernste Foto fertig, werden die beiden Ausdrücke gleich angeschlossen
   (wenn Platz im Budget ist, sonst beim nächsten Abgleich). Nichts doppelt; nach einem Fehler oder einer Ablehnung durch das
   Prüfmodell wartet die Kennung 6 Stunden; von der Spielleitung verworfene Fotos werden nicht neu bestellt (bei Ausdrücken zählen
   nur Versuche seit dem aktuellen ernsten Foto).
5. **Beschreibung** (`personPrompt`, nur feste englische Wörterbücher, nie Name, Firma, Ort oder Spielbegriff): Pressefoto einer
   Wirtschaftszeitung, Kopf und Schultern, Geschlecht und Altersklasse (immer erwachsen: Mitte zwanzig bis Ende sechzig), Hautton
   (`SKIN_EN`, zwölf neutrale Stufen), Gesichtsform, Augenfarbe, Frisur und Haarfarbe bzw. Kopftuch, Hidschab, Turban oder Mütze,
   Bart, Brille, Sommersprossen, Ohrschmuck, Kleidung nach Rolle mit Farbe (Anzug mit Krawatte, Blazer, Laborkittel, Warnweste
   ohne Aufdruck …, Einstecktuch, Anstecknadel ohne Zeichen, Schal, Helm ohne Aufdruck), ernster Ausdruck, unscharfer Hintergrund
   zur Rolle (Büroflur, Ingenieurbüro, Flur eines Regierungsgebäudes, Werkhof, Hof mit Feldern, Werkstatt, Wohnstraße), immer
   Tageslicht. Fester Anhang `PERSON_SUFFIX`: echtes Pressefoto, respektvoll und natürlich, keine Karikatur, keine übertriebenen
   Merkmale, erwachsene erfundene Person, keine echte oder bekannte Person, keine Schrift, kein Logo, kein Namensschild, kein
   Ausweis mit Schrift, keine Flagge, kein Wappen. Prüfung auf Namen der echten Welt (`realHit`); bei einem Treffer die neutrale
   Beschreibung `PERSON_NEUTRAL`. Das Prüfmodell (falls eingerichtet) prüft jedes Foto wie bei den anderen Arten.
6. **Zuordnung und Browser:** Startwert → `{ernst, freundlich?, besorgt?}` im Speicher (aus `genimages`, jüngstes Foto je Kennung,
   Ausdrücke nur, wenn jünger als das ernste Foto). Der Browser holt beim Start `GET /api/personimg` (`{persons: {<Kennung>: …}}`,
   Kennung = `personId(Startwert)`, eine Prüfsumme statt des Startwerts, damit keine Texte der Bürgerstimmen in der Karte stehen)
   und bekommt `{type: 'personImg', id, img}` bei jeder Änderung (`img: null` nach dem Verwerfen des ernsten Fotos).
7. **Im Spiel** (`pplPic`, `moodFaces`): Gibt es ein Foto und sind „Fotos vom Bildmodell“ an (`ill.js` `genUsable`), liegt das Foto
   rund beschnitten über der Zeichnung (lazy). Ausdruck nach der Stimmung der Zeichnung: lächelnd/jubelnd → freundlich, besorgt
   (auch Stimmung unter 25) → besorgt, gelassen/ernst → ernst; fehlt der Ausdruck, das ernste Foto. Lädt das Foto nicht, wird es
   entfernt und die Zeichnung bleibt (nach einer Minute versucht die nächste Darstellung es wieder). Ein später eintreffendes Foto
   erscheint ohne Neuzeichnen (Plaketten tragen `data-pid`, `data-px`, `data-ps`). **Kleine Größen:** unter 28 px bleibt die
   Zeichnung (dort ist ein Foto nicht mehr zu erkennen); bis 40 px rückt das Foto näher ans Gesicht (`ppl-ph-s`, Ausschnitt um
   ein Drittel vergrößert). So zeigen auch Bürgerstimmen (36 px), Gesichter der Gruppen (32 px) und das Kabinett (32 px) Fotos.
   Spieler-Avatare (`avatar.js`, z. B. Gründer/in und Aufsichtsrat im Organigramm) bleiben immer, wie sie sind.
8. **Galerie:** Art „Person“ mit Rolle, Name und Ausdruck (z. B. „Technikvorstand Lena Kerner (Firma) · freundlich“; der Name steht
   nur hier, nie in der Beschreibung); Filter „Personen“, Zählerzeile „Personen: n von m mit Foto“ (`status().personen`).
   „Verwerfen“ eines Ausdrucks nimmt nur ihn (die Stimmung zeigt dann das ernste Foto); „Verwerfen“ des ernsten Fotos nimmt die
   Ausdrücke mit (dieselbe Person), das Spiel zeigt wieder die Zeichnung. „Neu erzeugen“ des ernsten Fotos ersetzt es, macht die
   Ausdrücke ungültig und leitet beide aus dem neuen Foto neu ab; „Neu erzeugen“ eines Ausdrucks bearbeitet das aktuelle ernste
   Foto erneut.
9. **Pflege:** Kein Löschen nach 30 Tagen für Figuren im Spiel. Fotos von Personen, die nicht mehr im Spiel sind (z. B. Bürgerstimme
   eines älteren Gesetzes, entlassene Schlüsselperson), werden nach 30 Tagen ohne Nutzung gelöscht (stündliche Pflege, nur wenn
   Figuren geladen sind).

## Szenen (Stufe 6)

Seit 0.221: Fotos zu den Szenen der Bevölkerung im Reiter „Bevölkerung“ der Politik (Abschnitt „Proteste, Streiks &
Zugeständnisse“): die Protest- oder Streikszene (`crowd.js` `crowd`), solange ein Protest läuft, sonst die ruhige Alltagsszene
(`streetScene`: Wochenmarkt, Straßencafé, Stadtpark). Das Stimmungsbarometer (`moodGauge`) bleibt gezeichnet (ein Diagramm),
die Gesichterreihe (`moodFaces`) gehört zu den Porträts. Code: `server/src/imagescene.js` (Dienst und Beschreibung),
`server/public/js/art/scenespec.js` (Kennung, gemeinsam für Spiel und Server), `server/public/js/art/scenephoto.js` (Anzeige, ohne DOM), `server/public/js/sceneimg.js` (Karte laden, Rundruf),
`pplui.js` `volkSceneHtml`. Test: `server/src/imagegen8.test.js`.

1. **Kennung aus der gezeichneten Szene, nicht aus der Protest-ID** (zugleich `ref` in `genimages`, Art `szenen`):
   - Protest: `szene|protest|<Ort>|<Thema>|<Gruppe>|<Größe>|<Jahreszeit>`. Ort und Gruppe genau wie in der Zeichnung
     (`crowd.js` `crowdPlan`, Startwert Protest-ID: Platz, Straße, vor dem Parlament, Werkstor, Landstraße); Thema aus der
     Überschrift über feste Regeln (`topicOf`: Löhne, Arbeitsplätze, Renten, Mieten, Energiepreise, Preise, Landwirtschaft, Klima,
     Bildung, Mittelstand), ohne Treffer das Thema der Gruppe; Größe aus der gezeichneten Teilnehmerzahl (`protestN`, auch nach
     Stimmung): `klein` unter 3000, `mittel` unter 15 000, sonst `gross`; Jahreszeit nach dem Monat.
   - Alltag: `szene|alltag|<markt|cafe|park>|<Jahreszeit>|<1|2>`. Art wie in der Zeichnung (`streetPlan`, Startwert
     `alltag|<Handelstag>`), zwei Fassungen je Art und Jahreszeit (fest nach dem Handelstag), damit es nicht jeden Tag gleich aussieht.
   - Kommt dieselbe Kombination wieder (anderer Protest derselben Gruppe am selben Ort, gleicher Größe und Jahreszeit), gilt das
     gespeicherte Foto sofort und ohne Anfrage.
2. **Wann und wer zuerst** (Abgleich `scn.sync` im Takt des Nachholens, `backfill`): der laufende Protest (`activeProtest`) und die
   Alltagsszene des Tages mit Vorrang „Szenen“ (wie „Orte“) aus dem ganzen Stundenbudget, auch bei ausgeschaltetem Nachholen;
   danach nur bei eingeschaltetem Nachholen (`bildNachholen`) oder „Jetzt nachholen“, mit dem Vorrang des Nachholens und aus dem
   Rest des Stundenbudgets (ein Viertel bleibt frei): die Kombinationen der Proteste und Streiks der letzten zehn Handelstage, die
   wahrscheinlichen Kombinationen jeder Gruppe mit Stimmung bis 35 (Protest droht: ihre Orte × mögliche Größen, Thema der Gruppe)
   und alle 24 Alltagsszenen (3 Arten × 4 Jahreszeiten × 2 Fassungen), die aktuelle Jahreszeit zuerst. Im Nachtlauf ohne
   Stundengrenze. Nur wenn die Stimmung der Bevölkerung eingeschaltet ist (sonst zeigt das Spiel keine Szene). Wartende oder
   laufende Aufträge derselben Kennung werden nicht doppelt bestellt; nach Fehler oder Ablehnung wartet die Kennung 6 Stunden;
   von der Spielleitung verworfene Fotos werden nicht neu bestellt.
3. **Beschreibung** (`imagescene.js` `scenePrompt`, nur feste Wörterbücher): dokumentarisches Pressefoto; Größe (kleine
   Kundgebung von etwa dreißig, Demonstration von einigen Hundert, große Demonstration von Tausenden), Gruppe (Beschäftigte in
   Arbeitskleidung, Warnwesten und Helmen; Rentner in Mänteln; Selbstständige und Handwerker; Schüler und Studierende; Bauern,
   auf der Landstraße mit einer Traktorkolonne), Thema (bei Beschäftigten vor dem Werk und auf der Straße ein Warnstreik), Ort,
   Jahreszeit (Frühling, Sommer, Herbstlaub, Schnee bei klarem Winterwetter) und **immer Tageslicht – nie Nacht, nie Regen**.
   Friedlich, keine Polizeigewalt, keine Verletzten, keine Waffen. **Keine Schilder, Tafeln oder Transparente (leere Flächen wirken
   wie unbefüllte Felder); stattdessen einfarbige Stofffahnen und Schals in erfundenen Farben, keine Buchstaben, Wörter, Zahlen,
   Zeichen; keine Flaggen echter Länder.** Fotos mit leeren Plakaten (vor 0.221.2) nimmt der Dienst beim Start aus dem Gebrauch
   und bestellt sie neu. Alltag: Markt, Café oder Park je Fassung,
   im Winter mit Decken bzw. Schnee; Markisen und Schirme ohne Schrift. Nie die Überschrift oder Losungen des Protests. Fester
   Anhang `SUFFIX`, Prüfung auf Namen der echten Welt (`realHit`), bei einem Treffer eine neutrale Ersatzbeschreibung. Ein Test
   prüft alle Kombinationen.
4. **Zuordnung:** Kennung → Datei im Speicher (`ImageGen.scn`, aus `genimages`), `GET /api/sceneimg` → `{on, map}`; neues Foto
   oder verworfen: Rundruf `{type: 'sceneImg', ref, file}` (`file: null` nach dem Verwerfen).
5. **Im Spiel** (`scenephoto.js` `sceneFigHtml`, verdrahtet in `js/sceneimg.js`): Hat die Kennung der gezeigten Szene ein Foto und sind „Fotos vom Bildmodell“ an
   (`ill.js` `genUsable`), steht das Foto im selben Rahmen (Seitenverhältnis 16:9 bzw. 2:1 beim Alltag, füllend zugeschnitten, lazy)
   mit der Bildunterschrift „<Überschrift> · KI-Bild“ bzw. „Ruhiger Alltag in Wiborien · KI-Bild“, sonst die Zeichnung wie bisher.
   Lädt das Foto nicht, kommt die Zeichnung zurück (nach einer Minute neuer Versuch). `sceneImg` und das Umschalten der
   Spieler-Einstellung tauschen offene Szenen ohne Neuladen.
6. **Galerie:** Art „Szene“ mit deutschem Titel („Großdemonstration vor dem Parlament: Rentner, Thema Renten (Winter)“ bzw.
   „Alltag: Wochenmarkt im Herbst (Fassung 2)“); Filter „Szenen“, Zählerzeile „Szenen: n von m mit Foto“ (`status().szenen`,
   gewünschte Kennungen wie oben). „Verwerfen“ nimmt das Foto aus der Zuordnung (Spiel zeigt die Zeichnung), „Neu erzeugen“
   bestellt eine andere Kameraposition und ersetzt das alte Foto.
7. **Pflege:** Kein Löschen nach 30 Tagen – die Fotos sind wiederverwendbar und bleiben.
8. **Kopfbild „Mein Tag“** (`today.js` `paintScene`): Kennung `szene|kopf|<stier|baer|glocke|laufschrift>|<bankenviertel|skyline|
   kanal|promenade|altstadt>` (4 × 5 = 20 Fotos). Beschreibung wie das Foto einer Meldung zum Motiv: `promptFor(planScene({category:
   'boerse', motif, bg, tod: 'day', framing: 'wide'}))` (`imagescene.js` `kopfPlan`), immer bei Tag, ohne Wetter. Bestellt mit dem
   Vorrang des Nachholens nach den Protesten der letzten Tage, die Kulisse des Tages zuerst; auch ohne Stimmung der Bevölkerung
   (nur mit Handelstag). Im Spiel: Foto zum gewünschten Motiv (nach dem Leitindex, unabhängig von Tageszeit und Wetter) und der
   Kulisse des Tages im selben 16:9-Band, sofort geladen, ohne Wetterebene und ohne Abdunkeln bei Nacht; Gruß, Wettertext und
   Index bleiben als Text darüber. Ohne Foto oder wenn es nicht lädt: die Zeichnung wie bisher. `sceneImg` (Ereignis
   `wibo:sceneimg`) tauscht es ohne Neuladen.

## Motive (Pressemitteilungen, Posteingang, Gesetze)

Drei Stellen zeigen ein Szenenbild, das nicht zu einer Meldung der Nachrichtenliste oder einem Artikel der Zeitung gehört:
das kleine Bild je Pressemitteilung (Spielerfirmen: `firminfo.js` `pressPic`; Computerfirmen: `npcpress.js` `npcPressPlan`),
das Bild im Lesebereich des Posteingangs (`inbox.js` `picHtml`, nur Zeitung, Interview, Politik, Firmenereignisse, Börsengang)
und das Bild zur Gesetzesvorlage in der Abstimmung (`politics.js` `votePic`). Statt eines Fotos je Text gibt es hier **ein Foto
je Szenenmotiv** (Schalter `bildMotive`, Art `motive`). Code: `server/src/imagemotif.js` (Dienst und Beschreibung),
`server/public/js/art/motifspec.js` (Artikelangaben der drei Stellen, gemeinsam für Spiel und Server), `ill.js`
`motifPhoto`/`articleMotifPlan`/`motifRefresh` (Anzeige), `server/public/js/motifimg.js` (Karte laden, Rundruf). Test:
`server/src/imagegen10.test.js`.

1. **Kennung = Motiv des gezeichneten Plans** (zugleich `ref` in `genimages`): `motiv|<Kategorie>:<Motiv>` – genau das Motiv,
   das `ill.js` `articlePlan` für die Stelle wählt (`motifspec.js` liefert Kicker, Überschrift, Text, Kürzel, Startwert,
   Kategorie und Stimmung; Branche und Name aus dem Kurszettel). Alle 143 Motive der Szenen sind möglich. Kein Foto je
   Mitteilung oder Meldung: Zwei Mitteilungen mit demselben Motiv zeigen dasselbe Foto.
2. **Kein Text geht ans Bildmodell.** Die Texte der Pressemitteilungen, des Posteingangs (auch persönliche Meldungen) und der
   Vorlagen wählen am Server nur aus, welche Motive gerade gebraucht werden; die Kennung wird lokal berechnet. Die Beschreibung
   entsteht nur aus dem Motiv: `promptFor(planScene({seed: 'motiv|<Motiv>', category, motif, tod: 'day', framing: 'wide'}))`
   (`imagemotif.js` `motifPlan`/`motifPrompt`) – **immer bei Tag**, weiter Ausschnitt, neutrale Stimmung, fester Anhang `SUFFIX`,
   Prüfung auf Namen der echten Welt (`realHit`, sonst eine neutrale Straßenszene). Nur Motive, deren Wetter das Motiv selbst ist
   (Gewitter, Windhose, Schneesturm, Unwetterfront), zeigen dieses Wetter.
3. **Wann und wer zuerst** (Abgleich `mot.sync` im Takt des Nachholens, `backfill`): zuerst die Motive, die gerade zu sehen
   sind – die letzten Pressemitteilungen der Spielerfirmen (bis sechs je Firma, drei Tage), die jüngsten 60 Mitteilungen der
   Computerfirmen, alle Vorlagen im Gesetzgebungsgang und die Meldungen mit Bild im Posteingang der letzten drei Tage (höchstens
   300), neueste zuerst – mit Vorrang „Motive“ (wie „Szenen“) aus dem ganzen Stundenbudget, auch bei ausgeschaltetem Nachholen;
   danach nur bei eingeschaltetem Nachholen oder „Jetzt nachholen“, mit dem Vorrang des Nachholens und aus dem Rest des
   Stundenbudgets, alle übrigen Motive. Im Nachtlauf ohne Stundengrenze. Nur mit laufendem Spiel (Handelstag). Nichts doppelt;
   nach Fehler oder Ablehnung wartet ein Motiv 6 Stunden; von der Spielleitung verworfene Fotos werden nicht neu bestellt.
4. **Zuordnung:** Motiv → Datei im Speicher (`ImageGen.mot`, aus `genimages`), `GET /api/motifimg` → `{on, map}`; neues Foto
   oder verworfen: Rundruf `{type: 'motifImg', key, file}` (`file: null` nach dem Verwerfen).
5. **Im Spiel:** Hat das Motiv des Plans ein Foto und sind „Fotos vom Bildmodell“ an, steht das Foto statt der Zeichnung da
   (Tageslicht, ohne Wetterebene, Bildbeschreibung „Foto: <Motiv>“), sonst die Zeichnung wie bisher; lädt das Foto nicht, kommt
   die Zeichnung zurück. Die Platzhalter tragen `data-motif`; `motifImg` und das Umschalten der Einstellung tauschen offene Bilder
   ohne Neuzeichnen der Seite (`motifRefresh`). Das Foto des Firmensitzes ersetzt das Motivfoto nicht (Firmenmotive sind
   allgemeine Gebäude, nicht der Sitz der Firma).
6. **Galerie:** Art „Motiv“ mit Titel „<Kategorie>: <Motiv>“; Filter „Motive“, Zählerzeile „Motive: n von m mit Foto, davon gerade
   gezeigt …“ (`status().motive: {total, withPhoto, current, currentWithPhoto}`). „Verwerfen“ nimmt das Foto aus der Zuordnung,
   „Neu erzeugen“ bestellt eine andere Kameraposition und ersetzt das alte Foto. Diagnose: nur Zahlen.
7. **Pflege:** Kein Löschen nach 30 Tagen – die Fotos sind wiederverwendbar und bleiben.

## Firmenbilder: Serie und Produkte je Spielerfirma (Art `firmszenen`, ohne Spielwirkung)

Fotos aus den Spielerfirmen (Schalter `bildFirmSzenen`). Code: `server/src/imageserie.js` (Merkmale der Firma, Serie, Wörterbuch
der Produktarten), `server/src/imagefirm.js` (Wörterbuch der Branchen `FS_SECTOR`, gemeinsame Motive, Dienst `FirmSceneImages`),
`server/src/imageconv.js` (Umrechnen), Anzeige `server/public/js/firmscene.js`. Tests: `imageserie.test.js`, `imagegen11.test.js`,
`firmbilder.test.js`.

1. **Kennungen:**
   - `firmserie|<Kürzel>|<Stufe 0–4>|<Motiv>`: eigene Bilder der Firma, `halle` (Halle bzw. Büro), `belegschaft` (Team), `vorstand`,
     `logistik` (Lager). Das Gebäude ist der Firmensitz (Stufe 3 oben).
   - `firmprodukt|<Kürzel>|<Branche>.<Art>|<Fassung 0–5>|<Kennung des Produkts>`: ein Bild je Produkt.
   - `firmszene|<Branche>|<Stufe>|<Motiv>|<Fassung 0–1>`: gemeinsame Bilder. Neu bestellt nur noch `markteinfuehrung`, `spatenstich`
     und `hv` (Hauptversammlung, nur notiert); vorhandene der übrigen Motive gelten weiter, bis das eigene da ist.
2. **Merkmale der Firma** (`firmLook`): Baustoff (derselbe wie beim Gebäude), Firmenfarbe in Worten (aus der Farbe der Bildmarke,
   `colorWord`), Licht mit Farbstimmung, Kamera. Sie kommen aus Kürzel und Bildmarke, ändern sich nie von selbst und stehen in jeder
   Beschreibung der Serie; Farbe und Farbstimmung auch in der des Gebäudes. Räume ohne Fenster (Reinraum, Leitwarte) haben
   Kunstlicht statt Tageslicht; das Team steht dann in der Eingangshalle mit Glaswand.
3. **Produktarten** (`PRODUCTS`): je Branche vier bis sechs Arten mit je drei Bildern (Produkt im Einsatz, im Mittelpunkt, Menschen
   und Umgebung weicher). Die Art kommt aus dem Namen des Projekts, bei selbst benannten Produkten zuerst aus dem Namen des
   Spielers; der hintere Teil zählt („Zahnroboter“ ist ein Roboter). Der Name wählt nur, er steht nie in der Beschreibung. Ohne
   Hinweis (Pharma: „Wirkstoff WX-123“) wählt die Kennung des Produkts eine Art, die die Firma noch nicht zeigt. Zwei Produkte
   einer Firma haben nie dieselbe Art und dasselbe Bild. Benennt ein Spieler um und ändert sich die Art, gilt das alte Bild bis
   zum neuen.
4. **Beschreibung nur aus festen Wörterbüchern:** nie Firmenname, Kürzel, Produkt- oder Projektname oder sonst ein Text der Spieler,
   keine Marken, Flaggen, Schrift; geprüft mit `realHit`. Bildaufbau: Wichtiges in der Mitte mit Rand, untere linke Ecke ruhig,
   weil das Spiel dort das Logo als eigene Ebene zeigt (nie im Foto).
5. **Größe:** angefragt in `bildFirmSize` (Standard 1664 × 928), gespeichert höchstens 1600 × 900, **nie vergrößert** (liefert das
   Modell 1024 × 576, wird genau das gespeichert), dazu eine kleine Fassung 800 × 450 (`thumb`), wenn das Foto mindestens 960 breit
   ist. Unter 640 Pixeln Breite nach dem Zuschnitt gilt die Datei als unbrauchbar. Lehnt das Modell die Größe ab oder überschreitet
   sie das Zeitlimit, folgt sofort ein Versuch in `bildSize`; gelingt er, bleibt es einen Tag dabei (Hinweis im Admin-Bereich).
   Dasselbe gilt für Firmensitze. Umgerechnet wird in einem eigenen Thread, der Spieltakt steht nicht still.
6. **Alte Fotos** (Spalte `w` leer) bleiben gültig. Ersetzt werden sie nach allen fehlenden: Firmensitze der Spielerfirmen, gemeinsame
   Firmenbilder, ganz zuletzt Firmensitze der Computerfirmen. Von der Spielleitung geprüfte Firmensitze bleiben.
7. **Budget und Vorrang:** nach den Firmensitzen, aus dem ganzen Stundenbudget, aber höchstens `bildFirmSzenenAnteil` Prozent davon
   je Stunde (Standard 25 % von 30 = 7); im Nachtlauf ohne diese Grenze. Reihenfolge: Halle aller Firmen, Produkte, Team, Vorstand,
   Lager, gemeinsame Anlässe. Je Firma 4 Bilder der Serie und 2 bis 4 Produkte, dazu einmal das Gebäude in groß; jede neue Stufe
   bringt 5 neue. Bei 20 Firmen sind das rund 150 Bilder, am Tag etwa 20 Stunden.
8. **Zuordnung:** `GET /api/firmimg?sym=<Kürzel>` → `scenes: {Motiv: [Kennungen, beste zuerst]}` (eigenes Foto, eigenes einer anderen
   Stufe, gemeinsames), `products: {Produkt: {refs, label}}`, `map`, `w`. Neues Foto oder verworfen: Rundruf
   `{type: 'firmSceneImg', ref, file, w?}`.
9. **Im Spiel:** Kopfbild über die volle Breite (PC flach, Handy 16:10) in Sitzung, Hauptversammlung, Kunden & Vertrieb, Einkauf &
   Lager, Lage & Krisen, Belegschaft, Tarif und Wachstum; Produktbild groß neben dem Namen; Tippen öffnet die Großansicht. Der
   Browser wählt über `srcset` und `sizes` die passende Fassung (Handy mit doppelter Pixeldichte: die kleine).
10. **Ein Stil:** Ist das Bildmodell an und fehlt ein Foto (oder lädt es nicht), steht eine ruhige Fläche in Firmenfarbe mit Logo da,
    keine Zeichnung. Personen auf den Seiten der eigenen Firma zeigen ihr Foto, sonst Initialen; Spieler ihr eigenes Bild, sonst
    Initialen. Fehlt das Gebäude zum heutigen Zustand (Baustelle, Krise, neue Stufe), gilt so lange das vorhandene der Firma. Ist das
    Bildmodell ganz aus (Server oder Einstellung am Gerät), entfallen Kopf- und Produktbilder, und das Gebäude ist gezeichnet.
11. **Galerie:** Art „Firmenbild“, Titel mit Firmenname. „Verwerfen“ nimmt das Foto aus der Zuordnung und bestellt nichts neu, „Neu
    erzeugen“ bestellt eine andere Kameraposition.
12. **Pflege:** Eigene Fotos gehen mit der Firma bzw. dem Produkt; die einer früheren Stufe oder Produktart, wenn das heutige Foto
    seit 30 Tagen da ist. Gemeinsame Fotos bleiben.

## Beschreibung (Prompt)

- Englisch, Stil Pressefoto, fotorealistisch und lebendig.
- Nur aus festen Wörterbüchern: Motiv (`MOTIF_EN`, 143 Motive der Szenen und 20 reine Fotomotive), Umgebung (`BG_EN`), Tageszeit und Wetter (`TOD_EN`,
  für Innenräume das Licht durch die Fenster), Bildausschnitt und Stimmung des Szenenplans.
- **Motiv passend zur Meldung** (seit 0.216.0, `imageprompt.js` `fotoMotif`/`fitPlan`): Die gezeichnete Szene wählt ihr
  Motiv mit Abwechslung und Zufall; für ein Foto war das zu ungenau (Solaranlagen als Staudamm, Kakao und Kaffee als
  Weizenfeld, Halbleiter als Bärenskulptur). Jetzt bestimmt eine feste Themenliste (`FOTO_RULES`, 42 Regeln, spezielle
  vor allgemeinen) das Motiv, zuerst aus der Schlagzeile, dann aus dem Meldungstext des Spiels (Wiborien-Fassung; bei der
  Zeitung Überschrift und Text des Artikels). Ohne Treffer bleibt das Motiv der Szene. Umgebung, Tageszeit und Stimmung
  kommen weiter aus dem Szenenplan und laufen durch dieselben Regeln für Ort und Licht. Für Themen ohne Vektorszene gibt es
  eigene Fotomotive (`foto:*`, z. B. Stellenabbau, Cyberangriff, Autowerk, Autohaus, Ladesäule, Kaffee und Kakao,
  Rüstungswerk, Goldbarren, Immobilien, Supermarktregal, Glasfaserbau, Güterbahnhof, Containerschiff, Pharmaproduktion).
  Gelesen werden die Texte nur zur Wahl; in die Beschreibung gelangt nur der feste englische Text des Motivs.
  Seit 0.217.1: Marktberichte (Schlagzeile mit WIBO-10, Leitindex, Börse, Kurse, Punkte, Markt) behalten das Motiv der
  Szene, denn ihr Text zählt meist nur Branchen auf (Fall: „Der WIBO-10 hebt ab“ zeigte Lkw, weil im Text Logistik stand).
  Aus dem Text zählt nur der erste Satz. Die Bildunterschrift eines Fotos (`gcap`, `photoCap`) beschreibt das Motiv des
  Fotos, nicht das der Zeichnung. Auch Fotos der Zeitung aus den letzten 24 h werden beim Nachholen ersetzt, wenn ihr Motiv
  nicht mehr passt.
- **Nachziehen:** Beim Nachholen (alle 5 Minuten, nur mit übrigem Kontingent) bekommen Meldungen der letzten 24 h
  (`REFIT_MS`), deren Foto nach der alten Wahl ein anderes Motiv zeigt, ein neues Foto. Ausgenommen sind Fotos, die die
  Spielleitung geprüft hat. `backfill()` meldet die Zahl als `refit`. Seit 0.219 ebenso Fotos der letzten 24 h, die bei Nacht,
  in der Dämmerung oder am Morgen entstanden (`tod` der Zeile `night`/`dusk`/`dawn` oder Nachtwörter im ersten Satz,
  `DARK_RE`) – für Meldungen und die Zeitung; ältere bleiben.
- **Tageszeit: Fotos immer bei Tageslicht** (seit 0.219, `PHOTO_DAY`): Morgen, Abend und Nacht des Szenenplans werden für das
  Foto zu Tag; Wetter (bedeckt, Regen, Schnee, Nebel, Gewitter) bleibt, wo es zum Motiv passt. `gtod` des Fotos ist damit nie
  eine Nacht. Die Zeichnung behält ihre Tageszeit. Motive mit Abendwörtern (Kaufhaus, Mahnwache) sind tagsüber beschrieben.
- **Nie** Schlagzeile, Meldungstext, Quelle oder Link – weder das Original eines echten Feeds (das steht ohnehin nur im
  Admin-Protokoll, `wibonews.js`) noch die Wiborien-Fassung. Auch keine Orts- oder Firmennamen aus Wiborien (das Modell
  würde sie als Schrift ins Bild setzen).
- Fester Anhang: realistische Proportionen und Licht, erfundener Ort, **keine Schrift, keine Buchstaben, keine Zahlen, keine
  Logos, keine Markennamen, keine Flaggen, keine Wappen, keine erkennbaren echten Personen, kein Wasserzeichen**.
- Motive, die von Natur aus Schrift tragen (Kurstafel, Anzeigetafel, Zeitungen, Preistafel), werden ohne lesbare Zeichen
  beschrieben; Fahnen als leere Fahnenmasten bzw. einfarbige Schals.
- Die fertige Beschreibung läuft durch die Prüfung auf Namen der echten Welt (`kicheck.js` `REAL`: Märkte, Orte, Marken).
  Bei einem Treffer gilt eine neutrale Ersatzbeschreibung (Stadtplatz mit Brunnen). Ein Test prüft alle Motive in allen
  Umgebungen und Tageszeiten.
- **Physikalisch und räumlich stimmig** (`imageprompt.js`): Die Vektorszene darf Motiv, Umgebung und Wetter frei
  kombinieren, ein Foto nicht. Darum:
  - Innenräume ohne Fenster (`VAULT`: Tresor, Rechenzentrum, Reinraum, Fabrikhalle, Lager) nur mit Kunstlicht, ohne
    Umgebung, Tageszeit und Wetter; Innenräume mit Fenstern (`ROOM`) zeigen Licht und Wetter nur durch die Fenster;
    Nahaufnahmen (`MACRO`: Chip, Münzen, Medaillen, Pokal) vor neutralem Hintergrund.
  - Motive mit eigener Umgebung (`SETTING`) nehmen die Umgebung des Plans nur, wenn sie passt – Schiffe auf Reede an der
    Küste statt im Moor, Staudamm im Gebirge, Straßenbahn in der Innenstadt –, sonst ihre natürliche.
  - Tageszeit und Wetter passend zum Motiv (`TOD_OK`): Ernte nicht im Schnee, Hitze und Dürre nicht im Regen, Gewitter im
    Gewitter; danach immer Tageslicht (`PHOTO_DAY`).
  - Menschen nur, wo sie hingehören; leere Szenen (`EMPTY`: gesperrte Straße, leerer Hafen, verschlossenes Werkstor) ohne.
  - Fester Anhang: richtige Perspektive und Größenverhältnisse, eine Lichtquelle mit passenden Schatten, einheitliches
    Wetter, jeder Gegenstand an seinem natürlichen Ort, keine unmögliche Architektur, nichts Verschmolzenes oder
    Schwebendes, natürliche Anatomie.
  - Die Tageszeit, die an der Meldung landet (`gtod`), trägt drinnen und bei Nahaufnahmen kein Wetter (die gezeichnete
    Ersatzszene bleibt so ebenfalls trocken).
  - Das Prüfmodell (falls eingerichtet) fragt zusätzlich `implausible` ab (Innenausstattung in der Landschaft, Tresor mit
    Fenstern, uneinheitliches Wetter, unmögliche Bauten, verzerrte Körper) und verwirft solche Bilder.
  - Ein Test prüft alle Motive mit allen Umgebungen und Tageszeiten auf diese Regeln.

## Einstellungen

Im Admin-Bereich **Bildmodell** (und unter Einstellungen → Nachrichten & KI → Bildmodell), Abschnitt `news`:

| Schlüssel | Standard | Bedeutung |
|---|---|---|
| `bildOn` | an, wenn `IMAGE_LLM_URL` gesetzt ist | Bildmodell für das Spiel einschalten |
| `bildUrl` | `IMAGE_LLM_URL` | Endpunkt, OpenAI-kompatibel, z. B. `http://192.168.178.171:4000/v1` |
| `bildModel` | `IMAGE_LLM_MODEL` bzw. `qwen-image-2.1` | Modellname |
| `bildKey` | `IMAGE_LLM_KEY` | API-Schlüssel (geheim, siehe unten); leer, wenn keiner nötig ist |
| `bildSize` | `1024x576` | angefragte Größe (gespeichert wird 960 × 540) |
| `bildFirmSize` | `1664x928` | angefragte Größe für Firmensitze und Firmenbilder (gespeichert bis 1600 × 900 und klein 800 × 450); „wie die übrigen Bilder“ schaltet die große Größe ab |
| `bildPerHour` | 30 | Stundenbudget (alle Anfragen ans Bildmodell inkl. zweiter Versuch und Testbild) |
| `bildTimeoutSec` | 120 | Zeitlimit je Bild |
| `bildNews` | an | Bilder für Meldungen |
| `bildZeitung` | an | Bilder für die Titelseite der Zeitung (Stufe 2; wie `bildNews` an, gebremst durch `bildOn` und das Stundenbudget). Bestehende Installationen, deren `settings.json` den alten Wert `false` enthält, schalten es im Admin-Bereich ein. |
| `bildSzenen` | an | Fotos der Szenen der Bevölkerung (Stufe 6; Proteste und Streiks nach Ort, Thema, Gruppe, Größe, Jahreszeit; Alltag auf Markt, Café, Park). Aus: keine Aufträge, das Spiel zeigt die Zeichnung. |
| `bildMotive` | an | Fotos je Szenenmotiv für Pressemitteilungen, Posteingang und Gesetzesvorlagen (gerade gezeigte Motive zuerst; Beschreibung nur aus dem Motiv). Aus: keine Aufträge, das Spiel zeigt die Zeichnung. |
| `bildNachholen` | an | ältere Meldungen und Zeitungsartikel ohne Foto nachholen, ebenso die Firmensitze der Computerfirmen, die Regionsfotos und die Städte ohne Spielerfirma (siehe unten) |
| `bildNachtVon` | 1 | Nachtlauf ab dieser Stunde (Ortszeit des Spiels): fehlende Bilder ohne Stundengrenze nachholen; gleich `bildNachtBis` = aus |
| `bildNachtBis` | 4 | Ende des Nachtlaufs (Stunde, ausschließlich) |
| `bildFirmen` | an | Fotos der Firmensitze (Stufe 3; ein Tagfoto je Firma und Zustand). Aus: keine Aufträge, das Spiel zeigt die Zeichnung. Bestehende Installationen, deren `settings.json` den alten Wert `false` enthält, schalten es im Admin-Bereich ein. |
| `bildOrte` | an | Ortsbilder (Stufe 4; drei Tagesansichten je Region, ein Ortsbild je Stadt mit Firmensitz). Aus: keine Aufträge, keine Ortsbilder im Spiel. Bestehende Installationen, deren `settings.json` den alten Wert `false` enthält, schalten es im Admin-Bereich ein. |
| `bildFirmSzenen` | an | Bilder der Spielerfirmen (Serie, Produkte, gemeinsame Anlässe). Aus: keine Aufträge, leere Karte, das Spiel zeigt keine dieser Fotos. |
| `bildFirmSzenenAnteil` | 25 | Firmenbilder: höchstens so viel Prozent des Stundenbudgets je Stunde (im Nachtlauf ohne Grenze) |
| `bildPersonen` | an | Porträtfotos erfundener Figuren (Stufe 5; je Person ernst, freundlich, besorgt). Aus: keine Aufträge, leere Karte, das Spiel zeigt die Zeichnungen. |
| `bildCheckModel` | leer | Prüfmodell mit Bildverständnis; leer = keine automatische Prüfung |
| `bildCheckUrl` | leer | Endpunkt des Prüfmodells; leer = derselbe wie beim Bildmodell, gleicher Schlüssel |

Der **Schlüssel** wird wie der Schlüssel des Sprachmodells (`llmKey`) behandelt: In Antworten des Servers steht nur
`••••••`; wer den maskierten Wert speichert, ändert nichts. Er steht in keinem Protokoll, keiner Fehlermeldung (Fehlertexte
werden bereinigt) und nicht im Diagnose-Export (dort nur „gesetzt“/„leer“, ebenso für die Endpunkte).

## Sicherung und Budget

- Drei Fehlschläge in Folge (Zeitlimit, Verbindung, HTTP-Fehler, kein JSON) lösen die Sicherung aus: 1 Minute Sperre,
  bei erneutem Auslösen doppelt so lang, höchstens 30 Minuten. Während der Sperre fallen Aufträge weg (gezeichnetes Bild).
  Danach versucht der nächste Auftrag es wieder; ein Erfolg setzt die Sicherung zurück. Unbrauchbare Dateien zählen als
  Fehler, lösen die Sicherung aber nicht aus.
- Über dem Stundenbudget fallen Aufträge weg (nicht im Nachtlauf, siehe unten).
- Zahlen seit dem Start: ok, Fehler, verworfen, wegen Budget/Sicherung ausgelassen, verfallen, mittlere Dauer, letzter Fehler.

## Nachholen

War das Bildmodell aus, nicht erreichbar oder das Budget erschöpft, als eine Meldung oder Ausgabe erschien, behält sie das
gezeichnete Bild. `ImageGen.backfill()` holt das nach (alle 5 Minuten über `tick`, im Nachtlauf jede Minute, `routes/imagegen.js`; sofort mit
„Jetzt nachholen“ im Admin-Bereich, `POST /api/admin/imagegen/backfill`, auch wenn `bildNachholen` aus ist):

- Kandidaten: alle Meldungen der Liste (höchstens 100, neueste zuerst) und die Artikel der Titelseiten aller Ausgaben im
  Archiv (neueste zuerst), soweit die Art eingeschaltet ist und sie kein `gimg` haben.
- Gibt es zur Meldung schon ein gültiges Bild in `genimages`, wird es ohne Anfrage angehängt.
- Nicht nachgeholt: von der Spielleitung verworfene Bilder. Nach einem Fehler oder einer Ablehnung durch das Prüfmodell
  wartet die Meldung 6 Stunden.
- Nicht bei ausgeschaltetem Bildmodell oder ausgelöster Sicherung. Bestellt wird nur aus dem Rest des Stundenbudgets;
  ein Viertel bleibt für neue Meldungen frei, und nachgeholte Aufträge haben den kleinsten Vorrang
  (`PRIO.nachholen`), neue Meldungen und Ausgaben kommen also zuerst dran.
- Der Admin-Bereich zeigt, wie viele noch das gezeichnete Bild zeigen und wann zuletzt nachgeholt wurde.

Die Firmensitze (Stufe 3), die Orte (Stufe 4), die Personen (Stufe 5) und die Szenen (Stufe 6) laufen im selben Takt mit (siehe
dort); `backfill()` meldet sie unter `firmen`, `orte`, `personen`, `szenen` bzw. `motive`, alle aus demselben Rest des Stundenbudgets.

### Nachtlauf (seit 0.219)

Von `bildNachtVon` bis `bildNachtBis` Uhr (Standard 01:00–04:00, Ortszeit des Spiels nach der Einstellung `timezone`, nicht nach
der Uhr des Rechners; über Mitternacht möglich; gleiche Stunden schalten ihn ab) holt das Spiel fehlende Bilder ohne
Beschränkung nach (`ImageGen.nightActive`, `tick`):

- Kein Stundenbudget und keine Reserve – weder fürs Bestellen noch beim Abarbeiten (`#next`, zweiter Versuch).
- Das Nachholen läuft jede Minute statt alle 5 Minuten (`NIGHT_TICK`), für alle Arten wie „Jetzt nachholen“ (Meldungen,
  Zeitung, Firmensitze, Orte samt Nachbesserungen) und hält bis zu `NIGHT_BATCH` = 20 Aufträge in der Warteschlange; abgearbeitet
  wird weiter eines nach dem anderen.
- Es gelten weiter: Pause von 6 Stunden nach Fehler oder Ablehnung, die Sicherung, von der Spielleitung verworfene Bilder.
- Seit 0.219.1: Bleibt nach allen fehlenden Bildern noch Platz, erneuert der Nachtlauf auch ältere Fotos von Meldungen und
  Ausgaben (älter als 24 Stunden, bis 30 Tage, `REFIT_OLD_MS`) nach den heutigen Regeln: unpassendes Motiv oder bei Nacht
  aufgenommen. Von der Spielleitung geprüfte Fotos bleiben. Tagsüber gilt das wie bisher nur für die letzten 24 Stunden.
- Ab dem Ende des Fensters gilt wieder das Stundenbudget, auch für Aufträge, die dann noch warten (sie fallen weg, wenn die
  Stunde schon voll ist; das nächste Nachholen bestellt sie wieder).
- Admin-Bereich: „Nachtlauf aktiv bis 04:00“ bzw. „Nachtlauf 01:00–04:00“ und die Zahl der Fotos des letzten Laufs
  (`status().night: {from, to, on, active, lastStart, lastAt, lastMade}`; die Zahl lebt im Speicher und beginnt nach einem
  Neustart neu).

## Prüfung

- **Automatisch** (wenn `bildCheckModel` gesetzt): `POST <bildCheckUrl oder bildUrl>/chat/completions` mit dem fertigen JPEG
  als `image_url` (data-URL) und einer strengen Frage. Verlangt wird genau
  `{"text": bool, "logo": bool, "flag": bool, "realPerson": bool, "violence": bool, "implausible": bool}`. Ein `true`, eine unlesbare oder
  unvollständige Antwort oder ein Fehler des Prüfmodells verwirft das Bild (Status `verworfen`, geprüft `auto`, mit Grund).
  Danach ein zweiter Versuch mit anderer Bildaufteilung; wird auch er verworfen, bleibt das gezeichnete Bild.
- **Von Hand**: Galerie im Admin-Bereich mit Vorschau, Art, Meldung, Beschreibung, Status und Prüfergebnis.
  „Verwerfen“ (mit Grund) nimmt das Bild sofort aus dem Spiel: Die Meldung verliert `gimg`, alle Browser bekommen
  `{type: 'newsImg', id, gimg: null}`, `/img/gen/…` liefert 404. „Neu erzeugen“ bestellt ein Bild mit anderer
  Bildaufteilung; das neue ersetzt das alte. Beides steht im Audit-Log (`bildVerworfen`, `bildNeu`).

## Anzeige im Spiel

- `public/js/art/ill.js`: Pläne aus `newsPlans`/`newsPlan` tragen `gimg` und `gtod` der Meldung. `illHtml` zeigt dann
  `<img src="/img/gen/<sha256>.jpg" loading="lazy">` (füllend, `object-fit: cover`) mit derselben Bildbeschreibung
  (`aria-label` aus `sceneLabel`). Seit 0.215.3 liegt über Fotos keine Wetterebene mehr (weder still noch bewegt): Das
  Wetter steckt schon im Foto. `data-wfx-w` am Platzhalter hält die Wetter-Animation fern.
- Lädt das Foto nicht (Server startet gerade neu, Netz weg), ersetzt der Platzhalter es durch die gezeichnete Szene; nach
  einer Minute versucht die nächste Darstellung das Foto wieder. Ein vorhandenes Foto bleibt also, bis es verworfen oder
  gelöscht ist.
- Kommt dieselbe Meldung mehrfach (gleiche Überschrift, z. B. aus mehreren Feeds oder nach einem Neustart), übernimmt die
  Kopie das vorhandene Foto ohne neue Anfrage (`#twin`); „Verwerfen“ nimmt es allen Kopien.
- Auch die Meldungen des Firmenporträts tragen `gimg`/`gtod`; das Foto erscheint im Lesemodus, die Liste zeigt nur Text.
- Die Galerie im Admin-Bereich zeigt zuerst die 12 neuesten Bilder, weitere mit „… weitere zeigen“.
- `newsImg` aktualisiert Nachrichtenliste, „Mein Tag“, Briefing, Firmenseite (`press.js`) und den offenen Lesemodus
  (`newsread.js`) ohne Neuladen.
- Spieler können die Fotos unter Profil → Einstellungen → Darstellung abschalten („Fotos vom Bildmodell“, je Gerät, Standard an).

## Speicher

Tabelle `genimages` (`store.js`, steckt in jeder Sicherung): `id, key, kind ('news'|'zeitung'|'firmen'|'firmszenen'|'orte'|'personen'|'szenen'|'motive'|'test'), ref (Kennung der Meldung
bzw. '<Ausgabe>|<Teil>' bzw. 'firma|<Kürzel>|<Stufe>|<Zustand>|<day|night>' bzw. 'ort|region|<Region>|<Ansicht>' oder 'ort|stadt|<Stadt>' bzw. 'szene|…'), sha256, bytes (JPEG),
prompt, status ('ok'|'verworfen'|'fehler'), checkedBy ('auto'|'admin'|null), reason, created, ms, variant, tod, w, thumb`. `w` ist die
Breite großer Fotos (`firmen`, `firmszenen`; leer bei Fotos vor dieser Fassung), `thumb` ihre kleine Fassung; älteren Datenbanken trägt
`store.js` beide Spalten beim Start nach. Verworfene
Bilder verlieren sofort ihre Bytes. Bilder zu Meldungen und zur Zeitung werden nach 30 Tagen gelöscht, Testbilder nach einem Tag (stündliche
Pflege); Firmensitze bleiben, bis die Firma von der Börse geht oder schließt; Regionsfotos, Szenen und gemeinsame Firmenbilder bleiben immer, Ortsbilder einer Stadt,
bis dort keine Firma mehr ihren Sitz hat. Meldungen und Zeitungsartikel, deren Bild nicht mehr da ist, zeigen wieder die Zeichnung. `gimg`/`gtod` stehen an der Meldung bzw. am Artikel im
Spielstand und überstehen einen Neustart.

## Endpunkte

Siehe [API.md](API.md#bildmodell-fotos-zu-meldungen-srcimagegenjs-srcroutesimagegenjs): `GET /img/gen/<sha256>.jpg`,
`GET /api/sceneimg`, `GET /api/motifimg`, `GET /api/firmimg[?sym=]`, `GET /api/admin/imagegen` (`?kind=firmen`, `?kind=orte`, `?kind=szenen` usw. filtert die Galerie), `POST /api/admin/imagegen/test`, `POST /api/admin/imagegen/backfill`, `POST /api/admin/imagegen/:id` (`reject` | `regen`).

## Annahmen zum Endpunkt

- OpenAI-kompatibel wie LiteLLM: `/v1/images/generations` mit `response_format: 'b64_json'`. Liefert der Dienst stattdessen
  eine Adresse, muss sie auf demselben Rechner liegen wie der Endpunkt.
- Es wird kein `seed` geschickt (nicht jeder Dienst kennt ihn); der zweite Versuch unterscheidet sich über die Beschreibung.
- Das Prüfmodell muss Bilder im Chat-Format (`image_url` mit data-URL) annehmen.
