# reMarkable: Morgenausgabe, Wochenplan und weitere Unterlagen

Spieler koppeln ihr reMarkable (Hauptziel: **Paper Pro Move**, 7,3″ Farb-E-Ink, 954 × 1696 Pixel bei 264 ppi; lesbar
auch auf reMarkable 2 und Paper Pro) über die reMarkable-Cloud. Jeden Handelstag morgens liegt der **Wiborische Kurier**
im Ordner „WiBoSim/Zeitung“ auf dem Gerät, montags zusätzlich der **Wochenplan** mit Notizfeldern. Termine fürs Handy gibt es
weiterhin über das Kalender-Abo (iCal, `docs/API.md` → „Kalender-Abo“) – der Move kann über die Cloud keine Kalender
abonnieren, dafür ist der Wochenplan da.

Dazu kommen (Schritt 2) weitere Unterlagen in derselben Bauweise – gleiche Typografie, Gerätewahl, Vorschau im Browser,
Warteschlange, je Art ein- und ausschaltbar, Aufräumen je Art:

| Unterlage | Wann | Vorgabe | Name auf dem Gerät |
|---|---|---|---|
| Abendbericht | Handelstage, 30 min nach Handelsschluss (18:00) | aus | `Abendbericht JJJJ-MM-TT` |
| Wochenbericht | samstags 09:00 | an | `Wochenbericht JJJJ-KWnn` |
| Analystenmappe | Knopf „Auf reMarkable senden“ auf der Wertpapier-Seite; automatisch für Depotwerte am Vortag der Quartalszahlen | Automatik aus | `Analystenmappe SYM JJJJ-MM-TT AM-XXXXX` (mit Formularkennung, siehe unten) |
| Börsenprospekt | neuer Börsengang in der Zeichnungsfrist: für alle, die es einschalten, sonst wenn die Aktie auf der Merkliste steht | aus (Merkliste immer) | `Börsenprospekt SYM JJJJ-MM-TT` |
| HV-Einladung | offene Hauptversammlung einer Aktie im Depot | an | `HV-Einladung SYM JJJJ-MM-TT` |
| Vorstandsmappe | nach dem Quartalsbericht der eigenen Spielerfirma (wahlweise auch Monats-Zwischenstand) | aus | `Vorstandsmappe SYM JJJJ-MM-TT` |
| Handbuch (PDF, wahlweise EPUB) | Knopf „Handbuch senden“ | PDF | `WiBoSim Handbuch` (ersetzt die vorige Fassung, auch beim Formatwechsel) |

Inhalte:

- **Abendbericht:** Tagesbilanz des Depots (Wert, Tagesveränderung, Balken je Wert, Gewinner und Verlierer), Orders des
  Tages, WIBO-10 und Branchen (Balken), wichtigste Kursursachen (`marketwhy`, eigene Werte zuerst), Termine des nächsten
  Handelstags, Notizlinien.
- **Wochenbericht:** Woche gegen den Index (Linien Depot/WIBO-10 seit Wochenstart und über 20 Handelstage), Werte im Depot
  (Balken), Rangliste der Woche, beste und schlechteste Entscheidungen (geschlossene Trades, `tradejournal.js`),
  Lernimpuls aus der Trade-Auswertung bzw. vom Coach, Vorsätze, dann **„Deine Woche in Notizen“**: die beim Abholen
  gespeicherten Tagebuchseiten (Tabelle `rm_diary`, siehe Rückkanal) von Montag bis Sonntag der Woche – je Seite eine
  PDF-Seite, auf die Satzfläche eingepasst (Seitenverhältnis bleibt), mit Wochentag, Datum, Dokument und Seitenzahl;
  höchstens 10 Seiten (`WEEK_PAGES_MAX`, älteste zuerst), gezeichnet nur die Striche aus dem gespeicherten SVG (keine
  Texterkennung, Graustufen auf dem reMarkable 2). Ohne Tagebuchseiten in der Woche fehlt der Teil samt Eintrag im
  Inhaltsverzeichnis. Nichts wird zusätzlich gespeichert: Es gilt die bestehende Aufbewahrung (`DIARY_KEEP`).
  `server/src/remarkable/wochennotizen.js`.
- **Analystenmappe:** Firmenporträt, Geschäftsmodell, Produkte, Geschichte, Chancen und Risiken, Kursverlauf (Linien
  Aktie/Index/Branche, auf 100 gesetzt) mit Zeiträumen, Bilanzverlauf (Quartale, Geschäftsjahr), Kennzahlen,
  Analystenstimmen (fiktive Häuser), Fazit, Wettbewerber, Chronik und Meldungen (nur Spielinhalte). Auf jeder Seite ein
  breiter **Notizrand** rechts (Move 32 %, große Geräte 30 % der Satzbreite) mit Linien. Zum Schluss die Seite
  **„Zum Ankreuzen“** (Formular `AM`, siehe Rückkanal): Merkliste (aufnehmen bzw. streichen, je nachdem, ob die Aktie
  schon darauf steht), Kursalarm (steigt bzw. fällt um 5 oder 10 %, dazu „unter/über“ einer Marke: ein Euro-Betrag aus
  dem Fazit, 2–50 % vom Kurs entfernt, sonst das mittlere Kursziel der Analysten; ohne Marke fehlt das Kästchen) und
  „morgen in die Ordermappe aufnehmen“, dazu Notizlinien. Formularkennung in Kopfzeile, Fußzeile jeder Seite und im
  Dokumentnamen.
- **Börsenprospekt:** Angebot (Spanne, Aktien, Streubesitz, Volumen, Zeichnungsfrist), Geschäftsmodell, Geschichte,
  Mittelverwendung, Chancen und Risiken, „So zeichnest du“.
- **HV-Einladung:** Anschreiben, Tagesordnung mit Empfehlungen (Stimmrechtsberatung, Aktionärsvereinigung,
  Markterwartung), Stimmzettel zum Ankreuzen, Ablauf.
- **Vorstandsmappe:** Zahlen des letzten Berichts, Ergebnis je Quartal, Bilanz, Gewinnbrücke mit Brief des Vorstands,
  Kasse, Termine und offene Aufgaben, Gründergruppe, letzte Beschlüsse, **Tageszahlen**, Notizen. „Vertraulich“: nur für
  Beteiligte. Die Seite „Tageszahlen“ (aus `firmdaily.view`, Modell `docs.js` `tagesModel`) zeigt den heutigen Tag
  (Umsatz nach Herkunft, Kosten nach Art, Ergebnis, Kassenwirkung), die letzten 30 Handelstage als Balkenpaare Umsatz/Kosten
  (Graustufen: Umsatz voll, Kosten schraffiert mit Rand; Quartalsbericht gepunktet, Beschluss als Dreieck, vorläufige Tage
  gestrichelt unterstrichen; Achsen und Legende beschriftet), den Vergleich mit Plan und Branche (in Worten „besser“/
  „schwächer“), „Wo gegensteuern?“ (Stufe als Wort, Wirkung, Verweis auf den Beschlussbogen) und die Hochrechnung fürs
  Quartal. Mit jeder Vorstandsmappe kommt der **Beschlussbogen** nach `WiBoSim/Formulare` (im selben Auftrag, keine
  eigene Sendung), sofern der Spieler gerade einen Hebel ändern darf.
- **Handbuch** (`handbuch.js`, `epub.js`): aus den Texten des Spiels – Kapitel aus `helptext.js` `MANUAL`, die
  Karten-Hilfen (`CARD_HELP`) beim Kapitel, zu dem sie gehören („Karten im Spiel“), das Glossar aus `TERMS` und
  `public/js/glossary.js`, dazu ein eigenes Kapitel **reMarkable** (`REMARKABLE_CHAPTER`: Koppeln, was kommt wann, Ordner,
  Formulare, Tipp-Bogen mit Fristen, Abholen, Vorschläge bestätigen – Text der Hilfe „Vorschläge vom reMarkable“ –,
  Ersatz nach dem Bestätigen, Beschlussbogen, Tagebuch, Einstellungen). **Gliederung** (`bookModel()`, für PDF und EPUB
  gleich): sieben Teile mit kurzer Einleitung – I Erste Schritte (start, app), II Handeln & Märkte (handeln, kurse,
  bilanz, werkzeuge, hebel, steuern, feierabend), III Deine Firma, IV Politik & Wirtschaft (wirtschaft, energie,
  politik), V Wettbewerbe & Wertung (wettbewerb, punkte), VI reMarkable & Infomonitor, VII Nachschlagen (Glossar) –,
  Kapitel fortlaufend nummeriert (1–18), Abschnitte „3.2“, Glossar alphabetisch mit Buchstabenköpfen (Umlaute unter dem
  Grundbuchstaben, Ziffern unter „0–9“). Ein neues `MANUAL`-Kapitel ohne Teil landet am Ende von Teil VI (nichts geht
  verloren; Test prüft die Zuordnung).
  - **PDF (Vorgabe):** Satz mit `pdf.js` `Layout` wie die übrigen Unterlagen (Inter, Graustufen-tauglich), Seitengröße =
    Bildschirm, Move eine Spalte, Paper Pro und reMarkable 2 zwei; Grundschrift 9 pt × Gerätefaktor (Move etwa
    Taschenbuchgröße). Seite 1: Titel und Inhaltsverzeichnis (Teile und Kapitel mit Seitenzahlen aus dem Probelauf,
    antippbar), Lesezeichen in drei Ebenen (Teil, Kapitel, Abschnitt bzw. Buchstabe), Kopfzeile mit Kapitel und
    Seitenzahl. Rechts im Kopf jeder Seite ab Seite 2 ein umrandetes Feld „Inhalt“ mit Dreieck: Antippen springt zum
    benannten Ziel `inhalt` auf Seite 1 (Layout-Option `back` in `pdf.js`; Tippfläche vom oberen Seitenrand bis unter
    die Kopflinie über „Inhalt“ und Seitenzahl, damit sie mit Finger oder Stift sicher trifft). Text mit Auszeichnung (fett) und Tabellen (Raster, wenn die Spalten genug Breite haben, sonst je Zeile
    gestapelt), Hinweiskästen grau hinterlegt. Jeder Teil beginnt auf einer neuen Seite, das erste Kapitel folgt direkt
    unter der Teileinleitung; ein weiteres Kapitel beginnt auf derselben Seite, solange mindestens die Hälfte frei ist,
    sonst auf einer neuen. **Keine leere Seite:** Seitenwechsel nur über `fresh()` – eine gerade begonnene, noch leere
    Seite wird nicht noch einmal umgebrochen –, Überschriften halten Platz für die ersten Zeilen (`keep`), der Hinweis
    unter dem Inhaltsverzeichnis entfällt, wenn er nicht mehr auf Seite 1 passt. Etwa 310 Seiten (Move) bzw. 140 (Paper
    Pro), 1,1 MB, Satz im Worker 4–5 s (Laptop).
  - **EPUB** (Einstellung „Handbuch als: EPUB“): EPUB 3, Titelseite mit Übersicht der Teile, je Kapitel eine Datei (der
    Teilkopf steht vor dem ersten Kapitel des Teils, keine Datei nur für einen Titel), Glossar auf wenige Dateien
    (an Buchstabengrenzen, kein kleiner Rest), Inhaltsverzeichnis `nav.xhtml` und `toc.ncx` in drei Ebenen. CSS ohne
    `page-break-*`/`break-*`, ohne Prozent-Abstände und nur mit Abständen nach oben (`margin-top`). Das ZIP schreibt
    `epub.js` selbst (`zlib`, keine neue Abhängigkeit): `mimetype` als erster Eintrag unkomprimiert,
    `META-INF/container.xml`, `OEBPS/content.opf` (stabile `urn:uuid`), XHTML wohlgeformt (erlaubt:
    `b i em strong code kbd sub sup small`). Etwa 185 KB.
  - **Leere Seiten im früheren EPUB (bis 0.209):** eigene Titeldatei mit nur drei Zeilen (`margin-top: 30%`), Karten-Hilfen
    als eigener Anhang, `page-break-after: avoid` an jeder Überschrift und untere Ränder an Listen, Kästen und `dd`: Füllt
    ein Kapitel die letzte Seite fast, schiebt der untere Rand des letzten Elements eine leere Seite nach (in der
    Nachstellung mit Seitenrand 3 leere Seiten auf dem Move, z. B. am Ende von „WiBoSim als App“). Der Leser des
    reMarkable bricht EPUBs selbst um – darum ist das Handbuch jetzt als PDF mit festen Seiten die Vorgabe.
  - Wechselt das Format, löscht der Versand vorher jedes Dokument `WiBoSim Handbuch` im Ordner (`put --force` ersetzt
    ein EPUB nicht durch ein PDF gleichen Namens). Jeder Versand ersetzt die Fassung auf dem Gerät, auch bei gleicher Version.
  - Satz: Das Handbuch-PDF (Move über 300 Seiten) darf im PDF-Worker bis zu 5 Minuten brauchen (`pdfjob.js` `JOB_MS_OF`,
    sonst 60 s), das Hochladen bis zu 4 Minuten. Es ist für alle Spieler gleich und wird je Version, Gerät und Tag nur
    einmal gesetzt (Zwischenspeicher im Dienst, höchstens vier Fassungen). Scheitert ein Versand auf Knopfdruck
    (Handbuch, Analystenmappe) auch nach den Wiederholungen, bekommt der Spieler eine Nachricht im Posteingang.

Diagramme sind Vektorgrafik (pdfkit): farbige Linien mit Strichmustern (Depot durchgezogen, Index gestrichelt, Branche
gepunktet), Balken grün/rot – auf dem reMarkable 2 in Grautönen. Satz je Gerät: Move eine Spalte, Paper Pro und
reMarkable 2 zwei Spalten (Analystenmappe überall eine Spalte plus Notizrand).

**Tagesgrenze:** höchstens 6 Sendungen je Spieler und Tag (Admin-Einstellung `remarkableDailyMax`, 1–50, bzw.
`REMARKABLE_DAILY_MAX`; der Spieler kann weniger wählen). Es zählt jeder eingereihte Auftrag aller Arten – auch die
Analystenmappe und das Handbuch auf Knopfdruck (darüber `429`) –, nur der Testversand nicht. Eine geplante Ausgabe über
der Grenze wird für diesen Termin ausgelassen. Zähler je Spieler im Datensatz (`daily {day, n}`), Tag in der Zeitzone
der Börse.

**Ordner auf dem Gerät:** alles liegt unter `/WiBoSim` in Unterordnern (`service.js` `SUB`, `DIR_OF`):

| Ordner | Inhalt |
|---|---|
| `WiBoSim/Zeitung` | Morgenausgabe, Wochenplan, Abend- und Wochenbericht |
| `WiBoSim/Mappen` | Analystenmappe (auch zum Abholen, siehe unten), Börsenprospekt, HV-Einladung, Vorstandsmappe |
| `WiBoSim/Formulare` | nur offene Formulare |
| `WiBoSim/Formulare/Erledigt` | nur mit Einstellung „Abgelaufene Formulare: verschieben“: abgelöste und verfallene Formulare, höchstens 30 (älteste zuerst weg) |
| `WiBoSim/Tagebuch` | Tagebuch-Vorlage und eigene Notizbücher |
| `WiBoSim/Handbuch` | Handbuch (PDF oder EPUB) |

Ordner legt der Dienst bei Bedarf an (`mkdir` je Ebene, je Auftrag einmal; „entry already exists“ ist in Ordnung).
Aufräumen („Aufbewahren“, je Art) läuft im Ordner der Art. **Umstellung:** Vor dem ersten Auftrag nach dem Update
verschiebt der Dienst einmal je Kopplung die frühere flache Ablage aus `/WiBoSim` mit `rmapi mv <Dokument> <Ordner>` in
die Unterordner – nur Dokumente mit eigenem Namensmuster (Ausgaben, Formulare je Zustand nach `Formulare` bzw.
`Formulare/Erledigt`, Tagebuch-Vorlagen); fremde Dokumente bleiben. Liegt im Ziel schon ein gleichnamiges Dokument,
bleibt das alte liegen. Fehlertolerant: Was nicht verschoben werden kann, bleibt am alten Ort (Abholen sucht offene
Formulare dort weiter, `dir: ''` am Formular); der Merker `rec.dirs = {v: 1, at, moved, failed}` wird trotzdem
gesetzt, damit nicht jeder Auftrag es neu versucht. Zähler `verschoben`, `ordnerUmgestellt` in der Admin-Karte.

**Formulare des Tages** (Einstellung „Formulare täglich mit der Morgenausgabe“, `prefs.formulare.on`; neue Kopplungen:
an, bestehende: aus, bis der Spieler es einschaltet): an Handelstagen zur Uhrzeit der Morgenausgabe ein Auftrag
`formulare` mit allen Formularen, die Inhalt haben – Ordermappe (Depot/Merkliste nicht leer), Tipp-Bogen (offene
Fragen), Zeichnungsschein nur bei laufendem Börsengang, Stimmzettel nur bei anstehender Hauptversammlung; leere
Formulare werden nicht geschickt. Jedes Formular ist ein eigenes Dokument in `WiBoSim/Formulare`; der ganze Durchgang
zählt als **eine** Sendung für die Tagesgrenze (und kostet nichts zusätzlich, wenn die Morgenausgabe im selben Takt
eingereiht wird). Ablauf im Auftrag: erst abholen (Kreuze vom Vortag werden noch ausgewertet), dann die neuen Formulare
senden, dann ältere offene Formulare derselben Art auf „erledigt“ setzen und wegräumen (siehe „Abgelaufene
Formulare“). Erkannte Vorschläge erledigter Formulare bleiben bestätigbar, bis das Formular verfällt. Ist nichts zu
senden, gilt der Tag als erledigt (`last.formulare`), ohne Sendung. **Tipp-Bögen** löst kein neuer Bogen ab: Sie laufen
mit dem Tippschluss ihrer letzten Frage ab, und ein neuer Bogen (morgens, abends) enthält nur Fragen, die auf keinem
offenen Tipp-Bogen stehen (`formModel(…, {skipQids})`) – so kommt keine Frage zweimal. Von Hand gesendete Tipp-Bögen
enthalten alle offenen Fragen.

**Tipp-Bogen am Abend** (Einstellung „Tipp-Bogen abends“, `prefs.tippabend.on`, Vorgabe an; wirkt nur, wenn
„Formulare täglich“ an ist): Die meisten Tippfragen (Abendrunde des Tippspiels) entstehen erst nach Handelsschluss und
schließen zur Vorbörse um 08:00 – vor der Morgenausgabe um 08:30. Deshalb kommt an Handelstagen zur Uhrzeit des
Abendberichts (`prefs.abend.time`, Vorgabe Schluss + 30 = 18:00; auch wenn der Abendbericht selbst aus ist) ein
eigener Auftrag `tippabend` mit einem Tipp-Bogen, wenn es Fragen gibt, die auf keinem offenen Bogen stehen. Mit dem
Abendbericht im selben Takt zusammen **eine** Sendung, sonst eine eigene. Einmal je Abend (`last.tippabend`). Am Formular
steht `evening: true`.

**Ersatz nach dem Bestätigen** (`#maybeRenew`, seit 0.209.1): Sind alle Vorschläge eines abgeholten Formulars
entschieden (bestätigt oder verworfen; unklare oder offene halten es), gilt es als erledigt: Auftrag `ersatz` (je
Formular einer, zählt nicht zur Tagesgrenze) räumt es vom Gerät (Einstellung „Abgelaufene Formulare“: entfernen oder
nach Erledigt) und legt ein leeres Formular derselben Art mit neuer ID hin – nur wenn es gerade Inhalt gibt und noch
kein neueres derselben Art offen ist. Gilt für Ordermappe, Zeichnungsschein, Tipp-Bogen, Stimmzettel und
Beschlussbogen; nicht für die Analystenmappe (Lesestoff in `WiBoSim/Mappen`) und die Tagebuch-Vorlage.

**Tipp-Bogen nach Börsenstart** (Einstellung „Tipp-Bogen nach Börsenstart“, `prefs.tippstart.on`, Vorgabe an; wirkt
nur mit „Formulare täglich“): Die Tagesrunde des Tippspiels entsteht mit der Eröffnung (`predict.onOpen` → `#dayRound`:
„Schließt der WIBO-10 höher?“ bis Handelsschluss, Zahlen und Zinsentscheid bis zur nächsten Vorbörse) – nach der
Morgenausgabe. Darum an Handelstagen 15 Minuten nach der Eröffnung (`tipStartMin()`, Eröffnung aus der Spielleitung +
`TIPSTART_AFTER_OPEN_MIN`, Vorgabe 09:15; nachgeholt bis 3 Stunden) ein eigener Auftrag `tippstart` mit einem kurzen
Tipp-Bogen, nur mit Fragen, die auf keinem offenen Bogen stehen. Eigene Sendung (zählt zur Tagesgrenze), einmal je Tag
(`last.tippstart`). Am Formular steht `slot: 'start'`. Abends kommen dann nur die neuen Fragen der Abendrunde.

**Beschlussbogen täglich** (Einstellung `prefs.beschluss.on`, Vorgabe aus, nur Gründern angezeigt): der Bogen kommt
zusätzlich mit den Formularen des Tages (auch wenn die übrigen Formulare des Tages aus sind), wenn gerade ein Hebel
änderbar ist. Sonst nur mit der Vorstandsmappe. Auswertung: Kreuze werden Vorschläge – alle Hebel der Vorstandssitzung
zusammen ein Vorschlag (ein Beschluss je Quartal, dazu die Kapitalmaßnahme), Lohn, Werbung und jede Absicherung je
einer, Umbau und Nachhaltigkeitsbericht zusammen einer; ein Kreuz bei „jetzt“ heißt „bleibt“ (bei Kapital, Absicherung
und Verantwortung „keine“ = nichts Neues). Bestätigen ruft dieselben Funktionen wie die Oberfläche (`firm.decide` wie
`firmDecide`, auch `capital`; `firm.staff` wie `firmStaff`; `firm.brand` wie `firmBrand`; `firm.hedge` wie `firmHedge`
mit `side: 'long'`, `quarters: 2`; `firm.esg` wie `firmEsg`, ohne Überziehen des Quartalsbudgets) mit allen ihren
Prüfungen; scheitert eine, bleibt der Vorschlag offen und zeigt den Grund im Wortlaut des Spiels. **Absicherung:** Der
Bogen nennt je Stufe die genaue Bankgebühr (ganze Euro, mit Rabatt des Finanzvorstands; `hedgeFee` rechnet wie
`firmops.hedgeQuote`), die Bestätigung im Spiel zeigt die Gebühr, die jetzt gebucht würde (`live.cost`, „Bankgebühr“).
Ein Bogen hat nie mehr Absicherungszeilen, als neben den offenen noch erlaubt sind (höchstens sechs). Mehrere offene
Absicherungs-Vorschläge (auch aus verschiedenen Bögen) werden zusammen gegen die Grenzen gezählt (`hedgeCheck`): je
Instrument höchstens `firmHedgeMaxK` der Bezugsgröße, höchstens sechs offene – der ältere Vorschlag hat Vorrang, ein
späterer, der zusammen darüber käme, wird mit Grund und den noch passenden Stufen abgelehnt. Der Bogen hat am Move
höchstens zwei Seiten, auch bei einer notierten Firma mit allen Teilen und Empfehlungen (Hebel der
Vorstandssitzung ohne eigene Unterzeile – der Teilkopf sagt „alle Kreuze zusammen ein Beschluss je Quartal“; vier
Stufen wie Kredit, Dividende und Absicherung stehen in einer Zeile im Raster, statt umzubrechen); ein Teilkopf steht
nie allein unten. Gespeicherte ältere Bögen werden mit ihrer Lage unverändert gesetzt und ausgewertet.
Nur der Gründer sieht die Art und kann bestätigen (`beschluss.js`).

**Ereignisse** prüft der Minutentakt (`#events`): je Ereignis nur einmal (`seen[art]`, die letzten 60 Kennungen je
Art). Fehlen beim Satz die Daten (Börsengang vorbei, Versammlung geschlossen), gibt der Auftrag ohne neuen Versuch auf.

**Satz im Worker:** Der Hauptthread baut nur das Modell (reines JSON, 1–40 ms) und schickt es an einen Worker-Thread
(`pdfjob.js` → `pdfworker.js`), der alle Unterlagen nacheinander setzt; nach 60 s ohne Arbeit endet er, je Auftrag 60 s
Zeitlimit, bei Absturz setzt der nächste Auftrag einen neuen auf; geht kein Worker, wird im Hauptthread gesetzt
(`RM_PDF_INLINE=1` erzwingt das). Gemessen (Laptop, Move): Satz 0,14–0,84 s je Unterlage; der Hauptthread blockiert
dabei höchstens 6–14 ms am Stück statt 0,17–0,84 s. Größen (Move): 28–43 KB, 2–5 Seiten.

## Aufbau

| Teil | Datei | Aufgabe |
|---|---|---|
| Verschlüsselung | `server/src/secretbox.js` | AES-256-GCM, Schlüssel aus `WIBOSIM_SECRET_KEY`, je Zweck eigener Unterschlüssel (HKDF), Spieler-ID als AAD |
| Cloud-Anbindung | `server/src/remarkable/rmapi.js` | Einmalcode → Geräte-Token (eigener HTTP-Aufruf), Aufruf von rmapi mit Zeitlimit in privatem Ordner, Fehlerarten |
| Inhalt | `server/src/remarkable/kurier.js` | Modelle von Kurier und Wochenplan aus vorhandenen Daten (Schlussglocke, Szenenbilder, Depot, Merkliste, Kursursachen, Termine, Coach, Konjunktur, Battles) |
| Inhalt (Schritt 2) | `server/src/remarkable/docs.js` | Modelle von Abendbericht, Wochenbericht, Analystenmappe, Börsenprospekt, HV-Einladung, Vorstandsmappe |
| Satz | `server/src/remarkable/pdf.js` | PDF mit pdfkit: Spalten, Notizrand, Linien- und Balkendiagramme, Inter aus `src/eink/fonts`, echte Schrift (durchsuchbar), Lesezeichen, Seitenzahlen |
| Satz (Schritt 2) | `server/src/remarkable/mappen.js` | Satz der weiteren Unterlagen (`DRAW`) |
| Worker | `server/src/remarkable/pdfjob.js`, `pdfworker.js` | PDF-Satz in einem Worker-Thread, Rückfall in den Hauptthread |
| Handbuch | `server/src/remarkable/handbuch.js`, `epub.js` | Gliederung (`bookModel`), Kapitel reMarkable, Satz als PDF je Gerät; EPUB 3 aus derselben Gliederung, ZIP ohne Abhängigkeit |
| Bilder | `server/src/eink/sceneart.js` `sceneJpeg`, `scenejob.js`, `colorjob.js` | Szenenbilder im Worker (resvg wie beim Infomonitor), in Farbe als JPEG, Tonwerte für E-Ink, Zwischenspeicher im Speicher und unter `DATA_DIR/papier-bilder` |
| Dienst | `server/src/remarkable/service.js` | Tabelle `remarkable`, Zeitplan, Warteschlange, Drosselung, Posteingang, Admin- und Diagnosezahlen |
| HTTP | `server/src/routes/remarkable.js` | `/api/remarkable…`, `/rm/vorschau/<schlüssel>.pdf\|.epub` (Handbuch im gewählten Format), `/api/admin/remarkable` |
| Oberfläche | `server/public/js/remarkable.js`, `adminremarkable.js` | Profil → Selten gebraucht → „reMarkable koppeln“ (alle Arten, Tagesgrenze, Vorschau-Auswahl, „Handbuch als“ PDF/EPUB, „Handbuch senden“); Wertpapier-Seite → „Auf reMarkable senden“; Admin → Betrieb → Karte „reMarkable“ |
| Rückkanal: ZIP | `server/src/remarkable/rmzip.js` | `.rmdoc` sicher lesen (nur zlib): Größen-, Anzahl-, Verhältnis- und Zeitgrenzen, keine Pfade mit `..`, CRC |
| Rückkanal: Striche | `server/src/remarkable/rmlines.js` | Parser für das Format v6 (`.rm`) ohne Python; Schreiber für Tests |
| Rückkanal: Formulare | `server/src/remarkable/formulare.js` | Ordermappe, Zeichnungsschein, Tipp-Bogen, Stimmzettel, Beschlussbogen (Kästchen und ihre Lage), Tagebuch-Vorlage |
| Beschlussbogen | `server/src/remarkable/beschluss.js` | Hebel und Stufen, Modell, Vorschläge, Ausführung über `firm.decide`/`staff`/`brand`/`hedge`/`esg` |
| Rückkanal: Auswertung | `server/src/remarkable/rueck.js` | Dokument lesen, Abbildung je Gerät finden, Tinte je Kästchen messen, entscheiden; Tagebuchseite als SVG |
| Rückkanal: Vorschläge | `server/src/remarkable/vorschlaege.js` | Vorschläge bilden, ohne Dubletten zusammenführen, Kurs/Kosten/Warnungen, Ausführen nur nach Bestätigung |
| Oberfläche Rückkanal | `server/public/js/rmback.js` | Dialog „Vom reMarkable“ (Vorschläge, Formulare, Tagebuch); geöffnet aus dem Posteingang und den Einstellungen |
| Hinweis im Spiel | `server/src/remarkable/hinweis.js` | Zahl offener Vorschläge, Stapel je Abholen, Eintrag in „Mein Tag“, `GET /api/remarkable/hinweis`, Testhaken (nur `NODE_ENV=test`) |
| Oberfläche Hinweis | `server/public/js/rmhint.js`, `rmhintcore.js` | Symbol mit Zahl neben der Glocke, Einblendung je Stapel, Seitenleiste mit der Bestätigungsliste |

### Kopplung

1. Spieler holt auf `https://my.remarkable.com/device/browser/connect` einen Einmalcode (8 Zeichen) und gibt ihn im
   Spiel ein.
2. Der Server tauscht ihn selbst gegen ein Geräte-Token: `POST {auth}/token/json/2/device/new` mit
   `{code, deviceDesc: "desktop-linux", deviceID: <uuid>}` und `Authorization: Bearer` – genau die Anfrage von rmapi
   (`api/auth.go`). rmapi fragt den Code nur interaktiv ab und bricht mit `-ni` ohne Token ab, darum macht das Node.
   Auth-Host: `https://webapp-prod.cloud.remarkable.engineering` (überschreibbar mit `RMAPI_AUTH` bzw. `RMAPI_HOST`).
3. Das Token wird in der Form abgelegt, die rmapi erwartet (YAML `devicetoken`/`usertoken`, wie `config/config.go`),
   verschlüsselt mit `secretbox.seal('remarkable', <spieler-id>, …)` und in der Tabelle `remarkable` gespeichert.
4. Beim ersten Versand holt rmapi selbst das kurzlebige Nutzer-Token und schreibt es in die Konfiguration zurück; der
   Dienst verschlüsselt die geänderte Konfiguration neu.

### Versand

Je Auftrag ein privater Arbeitsordner unter `os.tmpdir()` (`wibo-rm-*`, Rechte 0700): darin die entschlüsselte
Konfiguration (0600), das PDF und der Zwischenspeicher des Dokumentbaums von rmapi. `RMAPI_CONFIG`, `HOME` und
`XDG_CACHE_HOME` zeigen dorthin; an rmapi gehen nur `PATH`, die `RMAPI_*`-Variablen, Proxy und Zertifikate – nie
`WIBOSIM_SECRET_KEY`. Aufrufe (`rmapi -ni …`, je 90 s Zeitlimit, danach SIGKILL):

1. `mkdir /WiBoSim` und `mkdir /WiBoSim/<Ordner>` (existiert schon: in Ordnung); beim ersten Auftrag einer Kopplung
   die Umstellung (oben)
2. `put --force "<Name>.pdf" /WiBoSim/<Ordner>` – Namen `Wiborischer Kurier JJJJ-MM-TT`, `Wochenplan JJJJ-KWnn` und die Namen
   der weiteren Unterlagen (Tabelle oben); das Handbuch als `WiBoSim Handbuch.pdf` bzw. `.epub` (vorher `rm` einer
   vorhandenen Fassung)
3. `-json ls /WiBoSim/<Ordner>` und `rm` für die ältesten eigenen Ausgaben **dieser Art** über „Aufbewahren“ hinaus (Vorgabe 7;
   sortiert nach dem Datumsstempel am Namensende, Mappen aller Aktien zusammen; nur Dokumente mit genau dem
   Namensmuster der Art – andere Dateien im Ordner bleiben)
4. nicht mehr offene Formulare aus `WiBoSim/Formulare` wegräumen: `rm` (Vorgabe) bzw. `mv` nach
   `WiBoSim/Formulare/Erledigt` (Einstellung „Abgelaufene Formulare“; höchstens 10 je Auftrag; schon fehlende gelten
   als weggeräumt; nach drei Fehlschlägen nicht mehr verfolgt)

Danach wird der Ordner gelöscht, auch bei Fehlern und Zeitüberschreitung. Ordner eines abgestürzten Laufs (älter als
eine Stunde, eigener Benutzer, Muster `wibo-rm-xxxxxx`) räumt der nächste Start weg.

**Warteschlange:** höchstens ein rmapi-Auftrag zugleich im ganzen Server, je Spieler, Art und Bezug (Aktie,
Börsengang, Versammlung) höchstens einer, 30 s
Abstand zwischen zwei Aufträgen desselben Spielers. Fehler (Cloud nicht erreichbar, Zeitlimit, Ablehnung): neuer Versuch
nach 2, 10 und 30 Minuten, danach aufgegeben (der Termin gilt als erledigt). **Kopplung abgelaufen** (rmapi leert bei 401
selbst das Geräte-Token, „missing token“) oder Schlüssel gewechselt: Zustand „abgelaufen“, alle Aufträge des Spielers
gestrichen, einmal eine Meldung im Posteingang (Art `info`). Kein Fehler dieses Teils erreicht das Spiel – Zeitplan und
Warteschlange fangen alles ab.

**Zeitplan** (jede Minute, Uhrzeit in der Zeitzone der Börse = Spielzeit, Echtzeit): Morgenausgabe an Handelstagen zur
gewählten Zeit (Vorgabe: 30 Minuten vor der Eröffnung, also 08:30), Wochenplan montags (Vorgabe 07:00), Abendbericht an
Handelstagen (Vorgabe 18:00, aus), Wochenbericht samstags (Vorgabe 09:00). Ältere Datensätze bekommen die Vorgaben der
neuen Arten beim Lesen ergänzt (`mergePrefs`). Verpasst (Server
aus): bis zu drei Stunden später nachgeholt, sonst ausgelassen. Nach Handelsschluss merkt sich der Dienst die
Kursursachen des Tages (nur im Speicher) – vor der Eröffnung zeigt die Analyse sonst noch keine Bewegung.

### Inhalt der Morgenausgabe

Seite 1: Kopf mit Datum, Spieltag, WIBO-10 und Stimmung, großes Szenenbild der wichtigsten Geschichte (Aufmacher der
Schlussglocke), Schlagzeile, Text und Inhaltsverzeichnis mit Seitenzahlen. Danach: Depot mit Tagesveränderung, Platz und
Positionen, Merkliste; Top-Meldungen mit Bildern; weitere Meldungen; Kursursachen in Klartext („Warum sich die Kurse
bewegten“, `marketwhy`); Artikel der Schlussglocke; Termine heute, morgen und diese Woche (eigene Werte markiert);
Coach-Tipp; Konjunktur und Stimmung; Notizlinien bis zum Spaltenende. Nur Spielinhalte: Meldungen aus echten
RSS-Quellen und Texte, die sie zitieren, werden ausgelassen; in Bildern stehen nie echte Schlagzeilen.

Satz je Gerät (`pdf.js` `DEVICES`): Move 2 Spalten, Paper Pro 3 Spalten, reMarkable 2 3 Spalten; Seitengröße in Punkt
aus Pixeln und ppi des Geräts. Sparsame Farbe (Dunkelrot für Rubriken, Grün/Rot für Kurse). Bilder als JPEG in
Spaltenbreite bei Geräteauflösung (Aufmacher ca. 860 × 490, Meldungen ca. 410 × 260 Pixel beim Move), typisch
200–400 KB je Ausgabe (Ziel: unter 3 MB).

Foto vom Bildmodell (ab 0.214.0, [BILDMODELL.md](BILDMODELL.md)): Hat der Aufmacher ein Foto (Aufmacher der Schlussglocke
oder Meldung mit `gimg`), steht es statt des gezeichneten Bilds im selben Rahmen über der Schlagzeile – `pdf.js`
`einkPhoto`: mittig auf das Seitenverhältnis des Rahmens zugeschnitten, höchstens so breit wie der Rahmen in Gerätepixeln
(nie vergrößert, also höchstens 960 Pixel), Graustufen, Kontrast vom 1-%- zum 99-%-Perzentil gestreckt, Mitteltöne leicht
aufgehellt, JPEG (jpeg-js, Qualität 85). Bildunterschrift „KI-Bild: …“. Seitenzahl und Satz bleiben wie mit dem
gezeichneten Bild. Ohne Foto (oder wenn es sich nicht lesen lässt) bleibt alles wie bisher; kein leerer Rahmen.

## Rückkanal: vom Stift ins Spiel (Schritt 3)

Der Spieler lässt sich Formulare zum Ankreuzen aufs Gerät schicken, füllt sie mit dem Stift aus und holt sie im Spiel
ab. Daraus werden **Vorschläge** – gehandelt, gezeichnet, getippt oder abgestimmt wird **erst nach Bestätigung im
Spiel** (einzeln oder „Alle klaren bestätigen“). Ohne Bestätigung passiert nichts.

| Formular | Inhalt je Block | Kästchen |
|---|---|---|
| **Ordermappe** (`OM-xxxxx`) | Wertpapier vorgedruckt: erst Depot (nach Wert), dann Merkliste, höchstens 10 | Kauf / Verkauf · feste Menge 1, 5, 10, 25, 50, 100, 250, 500, 1000, „alle“ (nur bei Bestand) · Limit Markt / 1 % / 2 % / 5 % · gültig heute / 1 Woche |
| **Zeichnungsschein** (`ZS-…`) | laufende Börsengänge (Spanne, Restfrist, bisherige Zeichnung), höchstens 4 | feste Menge wie oben · „streichen“ (0 Stück) |
| **Tipp-Bogen** (`TB-…`) | offene Fragen des Prognose-Tippspiels, höchstens 8 | eine Antwort · Sicherheit vorsichtig / normal / sicher |
| **Stimmzettel** (`SZ-…`) | offene Hauptversammlungen von Depotwerten, höchstens 4 | je Tagesordnungspunkt Ja / Nein / Enthaltung |
| **Beschlussbogen** (`BB-…`, vertraulich) | Hebel der eigenen Spielerfirma, die der Spieler **jetzt** ändern darf (dieselben Regeln wie im Spiel: nur der Gründer; Vorstandssitzung einmal je Quartal und nicht in der Zeichnungsfrist, Dividende, Prognose und Kapitalmaßnahme erst nach dem Börsengang; Lohnniveau einmal je Quartal; Steuerung eingeschaltet; Absicherung nur mit Stufen, die neben den offenen Absicherungen noch in die Grenze je Instrument passen, und nicht bei sechs offenen; Umbau und Nachhaltigkeitsbericht je einmal im Quartal und nur mit eingeschaltetem Verantwortungs-Rating). Je Hebel der jetzige Wert („jetzt“) und die Empfehlung aus „Wo gegensteuern?“ („empfohlen“, mit grober Wirkung; „Energiepreise über normal“ → 50 % Absicherung des Energie-Instruments mit der größten Bezugsgröße und kleiner Umbau) | feste Stufen: Preis Masse/Premium · Forschung wenig/normal/offensiv · Ausrichtung ausgewogen/Wachstum/Sparen · Kredit keiner/wenig/mittel/viel · Dividende 0/25/50/75 % · Prognose vorsichtig/realistisch/optimistisch · Kapitalmaßnahme keine/Aktienrückkauf/Kapitalerhöhung · Lohn unter Tarif/Tarif/über Tarif · Werbung keine/wenig/viel · je Instrument mit eigenem Bedarf (Strom, Erdgas, Rohöl, US-Dollar; höchstens 2, größte Bezugsgröße zuerst) Absicherung keine/25/50/100 % gegen steigende Preise, 2 Quartale, mit Gebührenhinweis · Umbau keiner/kleiner/großer (mit Kosten) · Nachhaltigkeitsbericht keiner/sachlich/offensiv |
| **Tagebuch-Vorlage** (`TG-…`) | je Seite ein Handelstag (20) mit Linien, dazu 2 freie Seiten | – (Handschrift) |
| **Analystenmappe** (`AM-…`) | letzte Seite „Zum Ankreuzen“ der Mappe, eine Aktie | Merkliste aufnehmen bzw. streichen · Kursalarm steigt um 5 / 10 %, fällt um 5 / 10 %, unter/über Marke · morgen in die Ordermappe |

- Im Kopf jedes Formulars steht die **Formular-ID** (`OM-7K3QX`, 5 Zeichen ohne 0/O/1/I), auch im Dokumentnamen
  („Ordermappe 2026-12-16 OM-7K3QX“) und in der Fußzeile jeder Seite. Inhalt (Zeilen) und **Lage jedes Kästchens in pt**
  werden beim Senden in der Tabelle `rm_forms` gespeichert; ausgewertet wird immer gegen diese gespeicherte Lage, nie
  gegen ein neu berechnetes Layout.
- **Passermarken** (Fadenkreuze) in allen vier Ecken. **Einheitliches Raster** (Lage-Fassung `layout.v = 2`,
  `formulare.js` `geometry`/`formLayout`): alle Kästchen eines Formulars gleich groß, gleiche Strichstärke (0,8 pt),
  feste Spalten (Move 6, Paper Pro 10, reMarkable 2 6) mit Beschriftungsspalte links; die letzte Spalte ist breiter
  für längere Beschriftungen. Kästchen **Move 12 pt ≈ 4,2 mm** (seit 0.209 nach dem
  Test am Move, vorher 13 pt ≈ 4,6 mm; gespeicherte Formulare behalten ihre Lage), **Paper Pro und reMarkable 2 18,4 pt
  = 6,5 mm** (Move kleiner als die Zielgröße 6,5 mm, damit mehr auf eine Seite passt; Erkennung mit Kreuzläufen geprüft,
  `remarkable4.test.js`; 12 pt ist zugleich die Untergrenze); Beschriftung
  neben dem Kästchen, nicht darin; Abstand zwischen Kästchen ≥ 3 pt. Ordermappe: Move 5 Werte je Seite, Paper Pro 8.
- **Mengen:** nur feste Mengen statt Ziffernreihen. „alle“ steht nur bei Werten im Depot und heißt: ganze Position
  verkaufen (beim Ausführen der aktuelle Bestand); „alle“ mit Kauf ist unklar. Zwei angekreuzte Mengen sind unklar –
  im Spiel stehen die angekreuzten Mengen zur Auswahl, jede andere Zahl kann man eintippen.
- **Ältere Formulare** (Lage-Fassung 1, mit Ziffern T/H/Z/E) werden weiter gegen ihre gespeicherte Lage ausgewertet
  (Fixture `server/test/fixtures/rmform-v1.json`).
- Formulare zählen zur Tagesgrenze, Abholen nicht. **Gültigkeit** (`expires`, im Kopf als echte Frist, `validText`,
  z. B. „gültig bis Fr 18.12. 23:59 Uhr“): Ordermappe, Zeichnungsschein und Beschlussbogen **3 Handelstage** (bis
  23:59:59 Uhr Börsenzeit des dritten Handelstags, Wochenenden und Feiertage zählen nicht); der Stimmzettel höchstens bis
  zum Ende der letzten Abstimmung darauf; der **Tipp-Bogen bis zum spätesten Tippschluss (`lockAt`) seiner Fragen**.
  Danach „verfallen“: offene Vorschläge sind hinfällig, Hinweis im Posteingang („… ausgeführt wurde nichts“; beim
  Tipp-Bogen mit den geschlossenen Fragen und ihrer Uhrzeit). Die Tagebuch-Vorlage läuft 25 Handelstage und verfällt
  still. Gespeicherte Formulare älterer Fassung (ohne `validText`) behalten den bisherigen Kopf.
- **Tipp-Bogen:** nur Fragen, die beim Erstellen noch mindestens 20 Minuten offen sind (`TIP_LEAD_MS`), nach Frist
  sortiert. Unter jeder Frage steht ihr Tippschluss („Tipp bis heute 17:30“, „Tipp bis morgen (Do) 08:00“, „Tipp bis
  Mo 21.12. 08:00“; Zeile `lockAt`/`until`). Im Tippspiel schließen die Abendrunde zur nächsten Vorbörse (08:00,
  `preOpenTime`), die Frage „Schließt der WIBO-10 höher?“ der Tagesrunde zum Handelsschluss (17:30), Zahlen und
  Zinsentscheid der Tagesrunde zur nächsten Vorbörse. Schließt eine Frage, bevor ihr Vorschlag bestätigt ist, verfällt
  dieser mit Grund („Frage schloss um 17:30 Uhr – nicht rechtzeitig bestätigt“) und einem Hinweis im Posteingang. Kreuze
  zu einer Frage, die **beim Abholen schon geschlossen** ist, werden gleich ein verfallener Vorschlag („Frage schloss um
  08:00 Uhr – beim Abholen um 08:10 Uhr war es zu spät“, Hinweis „Tipp kam zu spät“, Zähler `tippZuSpaet`), nicht
  „zu bestätigen“.
- **Analystenmappe als Formular** (Art `analyse`, `formulare.js` `mappeFormModel`/`mappeFormLayout`/`appendMappeCheck`):
  Jede gesendete Analystenmappe (Knopf oder Automatik, nicht die Vorschau und nicht der Testversand) bekommt eine
  Formular-ID `AM-xxxxx`. Die Ankreuzseite nutzt dasselbe Raster wie die übrigen Formulare (`geometry`: gleiche
  Kästchen, Spalten, Passermarken), Seitengröße = Bildschirm wie bei allen Formularen. Die Lage wird relativ zur
  Ankreuzseite berechnet und nach dem Satz auf die tatsächliche PDF-Seite verschoben (`shiftLayout`, die Mappe ist je
  nach Inhalt unterschiedlich lang); gespeichert wird sie wie bei allen Formularen in `rm_forms`. Die Mappe bleibt in
  `WiBoSim/Mappen` und wird **dort abgeholt** (`f.dir`, gleicher Ablauf wie in `WiBoSim/Formulare`, auch für den
  zyklischen Takt und die festen Termine, solange sie offen ist); sie wird nicht nach `Formulare/Erledigt` verschoben.
  Das Aufräumen in `WiBoSim/Mappen` lässt offene Mappen-Formulare liegen. Gültig 3 Handelstage; verfällt still, wenn
  nichts angekreuzt war (sonst wie oben mit Hinweis). Scheitert der Versand, steht das Formular auf „fehler“.

### Abholen

- Knopf **„Formulare abholen“** (höchstens 6 je Stunde, 1 je Minute) oder **zyklisch**: nur solange ein Formular
  offen ist, frühestens alle 15 Minuten; ohne Änderung verdoppelt sich der Abstand bis 2 Stunden, nach einer Änderung
  wieder 15 Minuten.
- **Feste Termine** an Handelstagen zusätzlich zum Takt (`fetchSlots`, Zeitzone und Handelszeiten aus der
  Konfiguration): 10 Minuten vor der Eröffnung (08:50), mittags (12:00) und 30 Minuten vor Schluss (17:00). Nur bei
  offenen Formularen; entfällt, wenn in den 10 Minuten davor schon abgeholt wurde; nie doppelt eingereiht. Zähler
  `abholTermine`.
- **Vor einer Frist:** Solange ein Tipp-Bogen offen ist, zusätzlich 15 Minuten vor dem Tippschluss jeder Frage darauf
  (`FETCH_BEFORE_LOCK_MS`, z. B. 07:45 vor der Vorbörse, 17:15 vor Schluss) – auch außerhalb der Handelstage; entfällt,
  wenn seit diesem Zeitpunkt schon abgeholt wurde; dieselbe Warteschlange (je Spieler ein Abholauftrag, Abstand,
  Wiederholungen nach 2/10/30 Minuten). Zähler `abholFristen`.

### Abgelaufene Formulare

Einstellung „Abgelaufene Formulare“ (`prefs.abgelaufen.mode`): **„entfernen“** (Vorgabe) oder **„verschieben“** (wie
bisher nach `WiBoSim/Formulare/Erledigt`). Gilt für verfallene sowie erledigte (vom Formular des nächsten Tages bzw.
einem neuen Beschlussbogen abgelöste) Formulare im Ordner `WiBoSim/Formulare`.

- Verfällt ein Formular, reiht der Takt **sofort** einen eigenen Auftrag `aufraeumen` ein (zählt nicht zur Tagesgrenze;
  je Spieler höchstens einer; Abstand und Wiederholungen wie jeder Auftrag; nicht bei abgelaufener Kopplung oder
  ausgeschalteter Anbindung). Abgelöste Formulare räumt der Auftrag weg, der sie ablöst; jeder andere Auftrag räumt
  Liegengebliebenes mit auf.
- Ablauf: `-json ls /WiBoSim/Formulare`; liegt das Dokument nicht mehr dort (vom Spieler gelöscht oder verschoben),
  gilt es als weggeräumt (`goneAt`). Sonst `rm /WiBoSim/Formulare/<Name>` (Zähler `entfernt`, `removedAt`) bzw. `mv`
  nach `Formulare/Erledigt`. Scheitert es, höchstens drei Versuche je Formular (`archiveTries`), danach nicht mehr
  verfolgt. Höchstens 10 Formulare je Auftrag.
- Die Vorschläge bleiben im Spiel sichtbar („Erledigt und verfallen“); erkannte Kreuze erledigter Formulare bleiben
  bestätigbar, solange das Formular gilt.
- **Mappen** (Analystenmappe, Börsenprospekt, HV-Einladung, Vorstandsmappe in `WiBoSim/Mappen`) sind Lesestoff und
  keine Formulare: Sie haben keinen Verfall und werden hierbei nie gelöscht (nur „Aufbewahren“ je Art wie bisher).
  Tagebuch-Vorlagen bleiben ebenfalls liegen.
- Ablauf: `rmapi -json ls /WiBoSim/Formulare` (dazu `/WiBoSim` für noch nicht verschobene) → je offenem Formular Vergleich von `version` und `modifiedClient` mit dem letzten
  Stand (unverändert: kein Download) → `rmapi get` lädt `<Name>.rmdoc` in den privaten Arbeitsordner → nur reguläre
  Datei, höchstens 20 MB, sofort gelöscht → auswerten → Vorschläge zusammenführen → Posteingang „Vom reMarkable:
  n Vorschläge zum Bestätigen“ mit Knopf „Vom reMarkable öffnen“.
- Hinweis im Spiel (`hinweis.js`, `rmhint.js`): Gekoppelte Spieler mit offenen Vorschlägen (offen und unklar, Formular
  gültig) sehen neben der Glocke ein Tablet-Symbol mit der Zahl; ein Klick öffnet die Bestätigungsliste als Seitenleiste
  über der aktuellen Seite (am Handy ganzer Bildschirm; Escape, Schließen und „Zurück“ schließen, der Fokus kehrt zurück).
  Ein **Stapel** ist das Ergebnis eines Abholens (gleicher Zeitpunkt `updated` der neuen bzw. geänderten Vorschläge).
  Je Stapel erscheint einmal unten rechts die Einblendung „Vom reMarkable: 3 Vorschläge – 2 Orders, 1 Tipp“ mit „Jetzt
  prüfen“ und „Später“; sie bleibt bis zum Klick, hebt Orders mit mehr als 3 % Kursbewegung seit dem Formular hervor und
  kommt für denselben Stapel auch nach Neuladen nicht wieder (gemerkt im Browser je Spieler). In „Mein Tag“ steht der
  Eintrag „Vom reMarkable: n Vorschläge bestätigen“ (Heute fällig, zählt zu „zu tun“, nicht ausblendbar, in „Als Nächstes“
  gleich nach Dringendem). Live kommt alles mit der Nachricht „todo“ über den WebSocket; ohne Verbindung fragt der Client
  jede Minute `GET /api/remarkable/hinweis` ab.
- Push: Die Posteingangsmeldung hat die Art `remarkable` (Kategorie „reMarkable-Vorschläge“ in den
  Benachrichtigungs-Einstellungen; Posteingang, Push und Infomonitor, Vorgabe an). Gepusht wird wie jede Meldung nur ohne
  offenen Tab, mit Ruhezeit und Grenze je Stunde – je Stapel genau einmal, Text „3 Vorschläge vom reMarkable warten auf
  deine Bestätigung.“, Ziel `/#vom-remarkable` (öffnet die Liste).
- Tagebuch: die Vorlage und **eigene Notizbücher im Unterordner `WiBoSim/Tagebuch`** (höchstens 10 je Abholung, Namen
  nur aus Buchstaben, Ziffern und `äöüß .,()+&-`). Neue oder geänderte Seiten (Prüfsumme der `.rm`-Datei) werden als SVG
  gespeichert (Tabelle `rm_diary`, höchstens 120 Seiten je Spieler), Datum aus der Vorlage bzw. Tag des Abholens.
  Suche nach Datum (`JJJJ`, `JJJJ-MM`, `JJJJ-MM-TT`). **Wochenansicht** im Spiel (Tagebuch → „Woche“,
  `public/js/rmweek.js`): Seiten einer Woche (Montag bis Sonntag) nach Tagen gruppiert, vorige/nächste Woche, Sprung
  zu Wochen mit Seiten (`GET /api/remarkable/tagebuch?woche=JJJJ-MM-TT` → `{week, today, pages, weeks}`). **Keine Texterkennung:** Die angebundenen Sprachmodelle sind
  reine Text-Schnittstellen (OpenAI-kompatibel, ohne Bildeingang); Handschrift bleibt Bild.

### Format und Koordinaten (Annahmen)

- `.rmdoc` = ZIP mit `<id>.content` (JSON: `cPages.pages[]` mit `id`, `idx.value` zur Sortierung, `redir.value` =
  Seite im PDF, `deleted`; ältere Dateien: `pages[]` plus `redirectionPageMap`), `<id>.metadata`, `<id>.pdf` (nicht
  gelesen) und je beschriebener Seite `<id>/<seiten-id>.rm` (Format v6). Eingefügte leere Seiten haben kein `redir`
  und werden bei Formularen übergangen.
- v6: 43 Byte Kopf, dann Blöcke (Länge u32, 0, Mindest- und aktuelle Version, Typ). Gelesen werden Strich (`0x05`),
  Grabstein (`0x08`) und Szene (`0x0D`, Papiergröße); alles andere wird übersprungen. Punkte: Version 2 = 14 Byte
  (x, y f32, Geschwindigkeit, Breite u16, Richtung, Druck u8), Version 1 = 24 Byte. Radierer und Textmarker zählen nicht
  als Tinte.
- **Koordinaten:** x = 0 in der Seitenmitte, y = 0 oben, Einheit = Bildschirmpixel des Geräts; pt = Einheit × 72 / dpi.
  Raster: **Move** 954 × 1696 bei 264 dpi, **Paper Pro** 1620 × 2160 bei 229 dpi, **reMarkable 2** 1404 × 1872 bei
  226 dpi. Die Formular-PDFs sind genau so groß wie der Bildschirm des gewählten Geräts (Seite = Bildschirm, keine
  Ränder durch Einpassen).
- Annahme: **Zoom und Drehen ändern nur die Ansicht**, nicht die gespeicherten Koordinaten. Querformat wird nicht
  unterstützt (Formulare sind Hochformat).
- **Kalibrierung:** Vorgabe ist das Raster aus der Papiergröße der Datei (sonst das in den Einstellungen gewählte
  Gerät) ohne Skalierung. Probiert werden alle drei Raster mit ±0,5…2 % Skalierung; Wert = Tinte mittig in Kästchen
  minus Tinte auf Rändern. Eine andere Abbildung gewinnt nur deutlich (> 3 pt und > 15 %) und mit positivem Wert – sonst
  ginge z. B. ein einzelnes Kreuz auf dem Rand verloren. Liefert das zweitbeste Raster fast denselben Wert (≥ 85 %) und
  eine andere Entscheidung, wird die Gruppe „unklar – Lage auf der Seite nicht eindeutig“. Fast gleiche Werte
(≤ 0,5 pt oder 1 %) gelten als gleich; dann gewinnt die Vorgabe.

### Erkennung

Je Kästchen wird die Länge der Tinte gemessen (Strecken in Stücken ≤ 1 pt): im Inneren (12 % Abstand vom Rand), im
ganzen Kästchen und im Ring bis 30 % außerhalb. Größe s = Kantenlänge. Bei kleinen Kästchen reicht ein großes Kreuz
leicht in den Ring des Nachbarn; darum gehört **jeder Strich nur dem Kästchen, in dem er die meiste Tinte hat**
(Ring und Inneres eines Nachbarn zählen für diesen Strich nicht). Für „ausgemalt“ zählt zusätzlich die
**Abdeckung**: das Kästchen in 4 × 4 Felder geteilt, ein Feld gilt als bedeckt ab Tinte ≥ 0,35 × Feldkante.

| Zustand | Regel |
|---|---|
| **angekreuzt** | Tinte innen ≥ 0,9 s und Ring ≤ 1,2 × innen (Kreuz, Haken, Schrägstrich) |
| **korrigiert** | mindestens 14 von 16 Feldern bedeckt und Tinte im Kästchen ≥ 3 s (ausgemalt) – zählt nicht, wird beim Vorschlag vermerkt; ein mehrfach nachgezogenes Kreuz bleibt ein Kreuz |
| **unklar** | Tinte innen ≥ 0,3 s oder Ring ≥ 0,9 s, ohne klar angekreuzt zu sein (Kreuz auf dem Rand, zu klein, verrutscht) |
| leer | sonst |

Je Gruppe: genau ein Kreuz → Wert; keins → leer; mehrere Kreuze oder ein unklares → **unklar** mit Kandidaten, der
Spieler entscheidet im Spiel (Auswahl bzw. Stückzahl eintippen). Einfache Korrektur: verschrieben → Kästchen ausmalen
und das richtige ankreuzen. Vorgaben der Ordermappe: Limit leer = Markt, Gültigkeit leer = heute; fehlt Kauf/Verkauf oder
die Stückzahl, ist der Vorschlag unklar. Stückzahl: genau eine feste Menge; „alle“ nur mit Verkauf. Ältere
Formulare (Ziffern T/H/Z/E): leere Stellen zählen als 0 (105 = H 1, Z leer oder 0, E 5); eine unklare Ziffer macht die
Stückzahl unklar.

### Vorschläge

- Kennung `<Formular-ID>.<Zeile>.<Fassung>`, Zustände `offen`, `unklar`, `bestaetigt`, `verworfen`, `verfallen`.
- **Keine Dubletten:** Prüfsumme über Art und Werte je Zeile. Gleiches Ergebnis beim nächsten Abholen → nichts Neues.
  Anderes Ergebnis bei offenem Vorschlag → derselbe Vorschlag wird aktualisiert („Auf dem Gerät geändert“). Nach einer
  Entscheidung → neue Fassung. Auf dem Gerät wieder gelöscht → verworfen.
- Vor der Bestätigung zeigt die Karte: aktuellen Kurs, Limitpreis (Kauf unter, Verkauf über dem Kurs), Kosten bzw. Erlös
  mit Gebühr, Warnungen (zu wenig Geld, große Order > 30 % des Depotwerts, Limit weit weg, Kurs seit dem Formular um
  > 3 % bewegt, Leerverkauf, Börse nicht fortlaufend, bisherige Zeichnung/Tipp wird ersetzt, keine Aktien der Firma).
- Bestätigen ruft die normalen Spielfunktionen auf (`placeOrder` mit fester `clientId` je Vorschlag, `ipo.subscribe`,
  `predict.tip`, `agm.vote`); deren Prüfungen gelten unverändert. Scheitert etwas, bleibt der Vorschlag offen.
- **Analystenmappe** (`vorschlaege.js` `buildMappe`/`liveMappe`/`executeMappe`), je Kästchengruppe ein Vorschlag:
  *Merkliste* → `toggleWatch` (nur wenn sich der Zustand dadurch ändert; steht die Aktie inzwischen schon auf bzw.
  nicht mehr auf der Liste, gibt es nur einen Hinweis). *Kursalarm* → `addAlert` wie im Spiel (Abstand 0,1–50 %,
  Höchstzahl, nicht delistet), Notiz „aus der Analystenmappe“; die Prozentmarke wird vom **Kurs bei der Bestätigung**
  aus gerechnet (die Karte zeigt „Alarm bei … €“), die Marke aus dem Fazit fest; ist sie schon überschritten, lässt
  sich der Vorschlag nicht bestätigen. 5 und 10 % zugleich angekreuzt → unklar, der Spieler wählt. *Vormerken* („morgen
  in die Ordermappe“) → Merker `rec.omInclude` (höchstens 5 Werte, je 5 Handelstage gültig): Die nächste Ordermappe
  (Formulare des Tages oder Knopf) führt diese Werte zuerst, gekennzeichnet „vorgemerkt aus der Analystenmappe“, auch
  wenn sie weder im Depot noch auf der Merkliste stehen; danach ist der Merker verbraucht. Kein eigener Speicher, keine
  Order: gehandelt wird erst über die Ordermappe. Ein fremder Spieler kann Vorschläge nicht sehen, bestätigen oder
  verwerfen (404).

### Sicherheit (heruntergeladene Dateien sind nicht vertrauenswürdig)

| Grenze | Wert |
|---|---|
| Dokument (Download) | 20 MB, nur reguläre Datei (kein Link), danach gelöscht |
| ZIP | 2000 Einträge, je Eintrag 25 MB entpackt, zusammen 60 MB, Verhältnis höchstens 200 : 1, 5 s; nur Methoden 0 und 8, keine Verschlüsselung, kein ZIP64, CRC geprüft; Namen ohne `..`, ohne absolute Pfade, Laufwerke, `\` und Steuerzeichen; nicht benötigte Einträge (PDF) werden nicht entpackt |
| Seiten | Formular 40, Tagebuch 200; Seiten-IDs nur `[A-Za-z0-9_-]` |
| `.rm`-Seite | 8 MB, 200 000 Blöcke, 20 000 Striche, 20 000 Punkte je Strich, 1 Mio. Punkte, 2 s |
| Dokument gesamt | 8 s |
| SVG | 400 KB je Seite, nur Zahlen und feste Farben (kein Text aus der Datei) |

Der Parser liest jeden Block nur innerhalb seiner Länge, jede Schleife rückt vor; kaputte Blöcke werden übersprungen,
kaputte Seiten bleiben ohne Striche. Fuzz-Test: 4000 Dateien aus Zufallsbytes und Mutationen der Vorlagen.
Token und Geheimnisse stehen in keiner Ansicht, keinem Export und keinem Protokoll; die Admin-Ansicht zeigt nur Zahlen.

### Test auf dem echten Gerät

1. Einstellungen → reMarkable: Gerät wählen (Move / Paper Pro / reMarkable 2), dann „Vom reMarkable“ → Reiter
   „Formulare“ → „Ordermappe senden“. Auf dem Gerät erscheint „Ordermappe <Datum> <ID>“ im Ordner „WiBoSim/Formulare“.
2. Prüfen: Formular füllt den Bildschirm ohne Rand, alle vier Passermarken sichtbar.
3. Mit dem Fineliner ankreuzen: Zeile 1 Kauf, Menge 25, Limit 2 %; Zeile 2 Verkauf, „alle“, ein
   Kästchen bewusst ausmalen (Korrektur); Zeile 3 zwei Kreuze bei Kauf und Verkauf. Eine Zeile gezoomt
   ankreuzen (prüft die Annahme, dass Zoom die Koordinaten nicht ändert).
4. Synchronisieren lassen (WLAN), im Spiel „Formulare abholen“. Erwartet: zwei klare Vorschläge, einer „unklar“ mit
   Auswahl Kauf/Verkauf; im Reiter „Formulare“ kein Hinweis „Lage nicht eindeutig“. Zusätzlich eine Zeile mit zwei
   Mengen ankreuzen → „unklar“ mit beiden Mengen zur Auswahl.
4a. Formulare des Tages: Einstellung einschalten; am nächsten Handelstag liegen zur Uhrzeit der Morgenausgabe die
   Formulare in „WiBoSim/Formulare“, das vom Vortag ist dort verschwunden (Einstellung „verschieben“: in
   „WiBoSim/Formulare/Erledigt“); beim ersten Auftrag nach dem Update werden ältere Dokumente aus „WiBoSim“ in die
   Unterordner verschoben.
4b. Tipp-Bogen: abends zur Uhrzeit des Abendberichts liegt ein Tipp-Bogen mit „Tipp bis morgen (Do) 08:00“ unter jeder
   Frage; nach 08:00 (bzw. nach der letzten Frist) verschwindet er innerhalb weniger Minuten vom Gerät.
5. Nichts bestätigen und Depot prüfen: keine Order. Dann einzeln bestätigen → Order im Orderbuch.
6. Gleich noch einmal abholen: keine neuen Vorschläge. Auf dem Gerät eine Stückzahl ändern, abholen: Vorschlag
   aktualisiert bzw. neue Fassung.
7. Tagebuch-Vorlage senden, auf die erste Seite schreiben, abholen → Reiter „Tagebuch“ zeigt die Seite mit Datum.
8. Bei Abweichungen: Admin → Betrieb → reMarkable (Zahlen) und im Reiter „Formulare“ den Zustand; die erkannte
   Abbildung (`grid`, Skalierung) steht im gespeicherten Formular (`rm_forms.data.cal`).

## Datenschutz

- Das Geräte-Token und die rmapi-Konfiguration liegen nur verschlüsselt in der Datenbank (Feld `box`). Klartext gibt es
  nur im Arbeitsspeicher während eines Auftrags und kurz als Datei im privaten Arbeitsordner.
- Nie in Antworten an den Browser, Protokollen, Fehlermeldungen (rmapi-Texte werden nicht weitergegeben, nur die
  Fehlerart), Diagnose-Export (Abschnitt `remarkable`: nur Zahlen) oder Admin-Ansicht (nur Zahlen, keine Spieler).
- Der Schlüssel `WIBOSIM_SECRET_KEY` steht nur in `.env`, nicht im Datenverzeichnis: Eine Sicherung allein öffnet die
  Token nicht. Wird er geändert oder geht er verloren, lassen sich die Einträge nicht mehr öffnen – betroffene Spieler
  sehen „Kopplung abgelaufen“ und koppeln neu.
- Entkoppeln löscht die Zeile (Token, Einstellungen) und alle Aufträge. Die Verbindung „desktop-linux“ bleibt im Konto
  des Spielers bei reMarkable stehen, bis er sie dort entfernt (rmapi kann das nicht).
- Die Vorschau im Browser läuft über eine einmalige Adresse (`/rm/vorschau/<zufall>.pdf`, 2 Minuten gültig, einmal
  abrufbar); das PDF enthält Depotwerte des Spielers.

## Grenzen

- **Inoffizielle Schnittstelle.** reMarkable bietet keine öffentliche API; rmapi (github.com/ddvk/rmapi) bildet die
  Cloud-Anfragen der eigenen Apps nach. Ändert reMarkable etwas, kann der Versand ausfallen, bis eine neue rmapi-Version
  im Image ist. Das Spiel läuft davon unberührt.
- **Connect-Abo.** Ob die Synchronisation über die Cloud ohne Abo „Connect“ für jedes Konto und Gerät geht, legt
  reMarkable fest; die Oberfläche weist darauf hin.
- **Netz.** Der Pi braucht ausgehend HTTPS (Port 443) zu `webapp-prod.cloud.remarkable.engineering` (Anmeldung),
  `internal.cloud.remarkable.com` (Dokumente, Sync 1.5) und – für ältere Konten – `document-storage-production-dot-remarkable-production.appspot.com`
  (Hosts von rmapi v0.0.35, `config/url.go`). Der Spieler selbst braucht `my.remarkable.com` für den Einmalcode.
- Eigene Cloud (rmfakecloud): `RMAPI_HOST=https://…` in `.env` setzt alle Hosts (wie bei rmapi).
- Laufzeit: Ein PDF entsteht in etwa 0,15–0,85 s auf einem Laptop (Pi: grob das Drei- bis Vierfache) im PDF-Worker;
  die Bilder rechnet der Szenen-Worker. Aufträge laufen nacheinander.

## Betrieb

- `.env` auf dem Pi: `WIBOSIM_SECRET_KEY=<64 Hex-Zeichen>` (z. B. `openssl rand -hex 32`), dann
  `docker compose up -d`. Ohne Schlüssel zeigt das Spiel „noch kein Schlüssel eingerichtet“ und koppelt nicht.
- Image: rmapi `v0.0.35` als Release-Binary für linux/amd64 und linux/arm64 mit fester sha256-Prüfsumme
  (`Dockerfile`, Stufe `rmapi`); amd64 braucht `gcompat`. Pfad: `RMAPI_BIN` (im Image `/usr/local/bin/rmapi`).
- Abschalten: Admin → Einstellungen → Datenpflege & Betrieb → reMarkable, oder `REMARKABLE=off` in `.env`. Die
  Test-Instanz schaltet es immer ab.
- Admin → Betrieb → Karte „reMarkable“: Kopplungen (aktiv, abgelaufen), Versand, Wiederholungen, Fehler nach Art,
  Voraussetzungen (Schlüssel, Programm), Hinweis bei gewechseltem Schlüssel.
- Neue rmapi-Version: `RMAPI_VERSION` und beide `RMAPI_SHA256_*` im `Dockerfile` ändern (sha256 der
  `rmapi-linux-<arch>.tar.gz` aus dem GitHub-Release).
- Abhängigkeiten: `pdfkit` (PDF) und `jpeg-js` (JPEG der Szenenbilder); beide werden erst bei Bedarf geladen. Fehlen
  sie, sind nur Vorschau und Versand aus.
- Tests Rückkanal: `server/src/remarkable3.test.js` (Parser mit Vorlagen aus rmscene, MIT, `server/test/fixtures/rmscene/`; Fuzz; ZIP-Schutz; Koordinaten je Gerät; Erkennung; Vorschläge; Ende zu Ende mit `fake-rmapi.mjs get`, das vorbereitete Dokumente aus `<RMAPI_FAKE_LOG>.docs/<Name>.rmdoc` liefert; synthetische Dokumente: `server/test/rmsynth.js`).
- Tests Raster, Ordner und Formulare des Tages: `server/src/remarkable4.test.js` (gleich große Kästchen und Spalten je
  Gerät, Werte je Seite; Kreuzläufe auf kleinen Kästchen mit großen, schiefen, mehrfach nachgezogenen Kreuzen und
  Nachbarn; „alle“ und „streichen“; ältere Formulare mit Ziffern aus `server/test/fixtures/rmform-v1.json`; Formulare des
  Tages als eine Sendung; feste Abholtermine; Umstellung der flachen Ablage mit `fake-rmapi.mjs mv`, auch mit
  `RMAPI_FAKE_MODE=mvfail`).
- Tests Hinweis im Spiel: `server/src/rmhint.test.js` (Zahl, Stapel, Arten, Kursbewegung; Eintrag in „Mein Tag“ und
  Versand über das Gateway; genau ein Push je Stapel, Einstellung und offener Tab; Antwort der Abfrage; Testhaken nur mit
  `NODE_ENV=test`; Einblendung). Im Browser: `scripts/smoke.mjs` (Schritt „remarkable-hinweis“).
- Tests Beschlussbogen und Tageszahlen: `server/src/remarkable5.test.js` (Raster und Seite je Gerät, Kreuze aus
  `rmsynth` → Vorschlag → Bestätigung → Hebel geändert, gescheiterte Prüfung bleibt offen, kein Zugang ohne Gründer,
  Tageszahlen in der Vorstandsmappe, Bogen mit der Mappe, Einstellung „täglich“).
- Tests Beschlussbogen mit Kapital, Absicherung und Verantwortung: `server/src/remarkable8.test.js` (Stufen und Schlüssel
  wie `firmmodel` `CAPITAL`, `firmrules` `HEDGE`/`HEDGE_FEE` und `firmesg` Umbau/Bericht; Zeilen nur, wenn erlaubt:
  Kapital nur notiert, Absicherung nach Bezugsgröße, Grenze je Instrument und sechs offenen, Umbau/Bericht schon im
  Quartal, Rating bzw. Steuerung abgeschaltet; Empfehlung „Energie“; Kreuze → Vorschlag → Bestätigung → Absicherung über
  `firm.hedge` mit Umfang und 2 Quartalen, Umbau und Bericht über `firm.esg`, Kapitalerhöhung über `firm.decide`;
  Verwerfen ändert nichts; fremder Spieler `404`; gescheiterte Prüfung mit dem Wortlaut des Spiels, Vorschlag bleibt
  offen; Satz am Move).
- Tests Analystenmappe als Formular und Woche in Notizen: `server/src/remarkable6.test.js` (Ankreuzseite im Raster und
  auf der Seite, Formular-ID auf allen Seiten, Move/Paper Pro/reMarkable 2; Ende zu Ende senden → `WiBoSim/Mappen` →
  Kreuze mit `rmsynth` → Abholen → Vorschläge → Bestätigen über `toggleWatch`/`addAlert`, fremder Spieler `404`,
  Vormerken in der nächsten Ordermappe, stilles Verfallen; Wochenbericht mit und ohne Tagebuchseiten; Wochenansicht).
- Tests Fristen und Wegräumen: `server/src/remarkable7.test.js` (Tipp-Bogen mit Frist je Frage aus `lockAt` und
  Gültigkeit bis zur letzten Frage, gedruckte Fristen im PDF; Abholen 15 Minuten vor dem Tippschluss; Verfall mit Grund
  und sofortigem `rm`; Tipp-Bogen am Abend mit dem Abendbericht als eine Sendung, keine doppelten Fragen; zu spät
  abgeholte Kreuze; Einstellung „verschieben“, schon gelöschte Dokumente, `RMAPI_FAKE_MODE=rmfail`; Analystenmappe
  bleibt; Tipp-Bogen nach Börsenstart um 09:15 mit den Tagesfragen, einmal je Tag, eigene Sendung, abschaltbar, nicht
  am Wochenende).
- Tests: `server/src/remarkable.test.js` und `server/src/remarkable2.test.js` (alle Unterlagen auf allen Geräten,
  Worker, EPUB-Aufbau, Einstellungen, Tagesgrenze, Auslöser Börsengang/HV/Quartalszahlen/Firmenbericht, Aufräumen) mit dem Ersatzprogramm `server/test/fake-rmapi.mjs` (protokolliert Aufrufe
  ohne Token, simuliert Cloud, abgelaufene Kopplung, Netzfehler, Zeitüberschreitung) und einem nachgebauten
  Anmeldedienst – ohne Konto und ohne Netz zu reMarkable.
