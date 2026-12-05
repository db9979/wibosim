// Änderungsprotokoll für Spieler („Was ist neu?“). Neueste Version zuerst.
// Beim Veröffentlichen einer neuen Version: Eintrag oben ergänzen und package.json-Version anheben.
// type: neu | besser | fix
export const CHANGELOG = [
  { version: '0.86.0', date: '2026-12-05', title: 'Meine Firma: Zeitleiste, Gehälter und KI-Texte', items: [
    { type: 'neu', text: 'Projekt-Zeitleiste im Reiter „Projekte“: Zeitbalken bis zur Entscheidung, alle Stufen mit Kosten und Erfolgschance, erwarteter Markteintritt, Beschleunigung sichtbar; abgeschlossene Projekte mit Verweis aufs Produkt.' },
    { type: 'neu', text: 'Karte „Gehälter und Personalkosten“: Führungsgehälter, bisher gezahlt, Anteil am Gewinn, Lohnniveau der Belegschaft und Bewerber im Vergleich (Kosten gegen Wirkung in €, mit Lebenslauf).' },
    { type: 'neu', text: 'KI-Texte für Spielerfirmen: Vorstandsbrief zum Quartalsbericht, Sätze des Gründer-Coachs, Artikel der Börsenzeitung, Antworten beim Investorentag, Lebensläufe der Bewerber, ausformulierte Krisen und Produktnamen – immer mit Vorlage als Rückfall, ohne neue Zahlen und ohne Wirkung auf Kurs oder Spielwerte.' },
    { type: 'neu', text: 'Spielleitung: KI-Vorprüfung der Pressemitteilungen als Hinweis in der Moderation (nie automatische Sperre); Einstellungsgruppe „Spielerfirmen: KI-Texte“.' },
    { type: 'fix', text: 'Gehälter, Antrittsgeld und Ablöse wurden als „0,0 Mio. €“ angezeigt – Beträge unter einer Million jetzt in €.' },
    { type: 'fix', text: 'Zwei Projekte einer Firma konnten denselben Namen bekommen.' },
  ] },
  { version: '0.85.0', date: '2026-12-05', title: 'Ruhigere Wochenenden, spielbarer WiboCoin', items: [
    { type: 'besser', text: 'Ruhigere Wochenenden: Nachrichten wirken bei geschlossener Börse nur halb, und bis zur nächsten Eröffnung bewegen sie einen Wert höchstens um 3 %.' },
    { type: 'besser', text: 'WiboCoin schwankt spielbarer: Krypto-Ereignisse sind schwächer, Hype-Schübe haben ein Tagesbudget, und Panikkäufe bzw. -verkäufe gegen den Freitagsschluss gibt es nicht mehr. Typisch sind jetzt etwa 5–8 % am Tag, über 20 % nur selten.' },
    { type: 'besser', text: 'Keine planbaren Kurslücken mehr am Zahlentag: Das erwartete Gewinnwachstum fließt zwischen den Quartalszahlen täglich in den Wert ein, am Zahlentag wirkt nur noch die Überraschung.' },
    { type: 'besser', text: 'Nebenwerte reagieren weniger heftig auf einzelne Orders. Alle neuen Stellschrauben stehen in den Admin-Einstellungen (Markt, Märkte, Abend & Wochenende).' },
    { type: 'fix', text: 'Zwei Tests hingen von der Uhrzeit bzw. von zufälligen Abwerbeangeboten ab.' },
  ] },
  { version: '0.84.0', date: '2026-12-05', title: 'Meine Firma: Überblick, Berichte und Pressemitteilungen', items: [
    { type: 'neu', text: '„Als Nächstes“ in der Firmenübersicht: alle Fristen der eigenen Firma mit Warnfarben (Krise, Quartalszahlen, Projektstufen, Förderauflage, Absicherungen, Anleihen, Hauptversammlung, Handelsfenster …), auch in „Mein Tag“. Einmalige Benachrichtigung vor Krisenfristen, bei verletzter Förderauflage und fälliger Absicherung (abschaltbar: „Fristen deiner Firma“).' },
    { type: 'neu', text: 'Gründer-Coach: bis zu vier Hinweise aus euren eigenen Zahlen (Stimmung, Projektwert, Absicherung, Förderauflage, Kasse, Handelsfenster, Marke, Krise) mit „Erklären“.' },
    { type: 'neu', text: 'Zwischenstand etwa nach jedem Drittel des Quartals: Umsatz, erwarteter Gewinn, Kasse, Stimmung, Marke und Projektkosten mit Verlauf – ohne zusätzliches Insiderwissen.' },
    { type: 'neu', text: 'Neuer Reiter „Berichte“ mit Gewinnbrücke: Wasserfall vom Vorquartal zum aktuellen Gewinn, nach Ursachen zerlegt (auch Produkte, Führungskräfte und Zukäufe). Öffentlich nur grob (Grundgeschäft, Sondereffekte).' },
    { type: 'neu', text: 'Pressemitteilungen: Gründer veröffentlichen kurze Texte im Ticker, in der Chronik und im Porträt – ohne Kurswirkung und ohne Kennzahlen; Mitspieler können melden, die Spielleitung löschen oder sperren.' },
  ] },
  { version: '0.83.0', date: '2026-12-05', title: 'Meine Firma bekommt Tiefe', items: [
    { type: 'neu', text: 'Produkte mit Lebenszyklus (Anlauf, Wachstum, Reife, Rückgang): erfolgreiche Markteinführungen werden Produkte, höchstens 4 gleichzeitig; ein Relaunch verlängert die Reife (höchstens zweimal je Produkt). Bestehende Firmen werden übernommen.' },
    { type: 'neu', text: 'Marktanteil in der Branche mit Verlauf je Quartal – abgeleitet aus den Umsätzen aller Firmen der Branche, sichtbar im Reiter Marke und im Porträt.' },
    { type: 'neu', text: 'Bis zu drei Schlüsselpersonen (Technik, Finanzen, Vertrieb) aus einer Bewerberliste je Quartal; andere Firmen können sie abwerben – Gegenangebot oder Ablöse an die Firma (gedeckelt).' },
    { type: 'neu', text: 'Meilensteine der Firma mit Abzeichen, Feier und bis zu 25 Punkten in der Unternehmer-Rangliste.' },
    { type: 'neu', text: 'Zukäufe: Notierte Firmen können einmal je Saison ein Startup oder eine kleine Computerfirma kaufen – mit Zustimmung bzw. Aktionärsentscheid, Prüfung durch die Börsenaufsicht und Barauszahlung.' },
    { type: 'neu', text: 'Spielleitung: Kachel „Firmenkauf prüfen/stoppen“, Fehlerkorrektur auch für Schlüsselpersonen, Einstellungsgruppe „Spielerfirmen: Tiefe“; neues MCP-Werkzeug player_firm_depth.' },
  ] },
  { version: '0.82.3', date: '2026-12-05', title: 'Fehlerkorrektur auch für Standorte und Förderungen', items: [
    { type: 'neu', text: 'Spielleitung: Die Fehlerkorrektur nimmt jetzt auch Standorte zurück (Eröffnungskosten zurück, keine Abfindung, Kosten- und Wachstumswirkung wieder heraus; der Hauptsitz bleibt), laufende Förderungen (der Betrag geht an den Staat zurück, der Fördertopf der Saison wird wieder frei) und Rückforderungen (110 % zurück an die Firma, Ansehen wieder hergestellt). Danach kann der Gründer neu eröffnen bzw. neu beantragen.' },
  ] },
  { version: '0.82.2', date: '2026-12-05', title: 'Fehlerkorrektur für Spielerfirmen', items: [
    { type: 'neu', text: 'Spielleitung: Unter Spielsteuerung → Spielerfirmen nimmt die Kachel „Fehlerkorrektur“ nach einem gemeldeten Spielfehler eine offene Absicherung oder ein laufendes Projekt zurück. Die Kosten gehen in die Firmenkasse zurück (beim Joint Venture auch beim Partner), es gibt keine Abschreibung. Der Gründer wird benachrichtigt und kann die Aktion neu ausführen. Alles steht im Verlauf und im Audit-Log.' },
  ] },
  { version: '0.82.1', date: '2026-12-05', title: 'Meine Firma: Auswahl bleibt, Projekte ehrlich bewertet', items: [
    { type: 'fix', text: 'Absicherung: Wer Strom, Öl oder Dollar wählte, bekam Erdgas. Während der Rückfrage zeichnete die Seite neu und setzte die Auswahl zurück. Jetzt gilt, was beim Klick ausgewählt war – auch bei Standort, Anleihe, Ausschreibung, Investorentag und Gründung.' },
    { type: 'fix', text: 'Projekte: Der angezeigte Wert lässt das zusätzliche Wachstum nach einer Markteinführung nicht mehr weg und war deshalb zu niedrig, meist sogar negativ.' },
    { type: 'besser', text: 'Projekte: Laufende Projekte und „Neues Projekt starten“ sind klar getrennt, das Budget eines laufenden Projekts ist beschriftet und schmaler.' },
  ] },
  { version: '0.82.0', date: '2026-12-05', title: 'Spielerfirmen werden zum Unternehmen, eigene Bilder', items: [
    { type: 'neu', text: 'Meine Firma hat neue Reiter: Übersicht mit Kacheln, Projekte, Lage & Krisen, Personal & Standorte, Finanzierung, Partner und Marke.' },
    { type: 'neu', text: 'Unternehmensführung: Produktprojekte, Krisen mit Frist, Lohn und Stimmung der Belegschaft, Standorte in den Regionen Wiboriens, Absicherung von Strom, Gas, Öl und Dollar.' },
    { type: 'neu', text: 'Staat und Markt: Förderprogramme mit Auflagen (bei Verstoß 110 % zurück), Staatsaufträge des Beschaffungsamts, eigene Firmenanleihen zum Zeichnen, Joint Ventures und Lieferverträge, Preiskampf, Aufsichtsrat der Großaktionäre, Marke und Investorentag mit Fragen der Mitspieler.' },
    { type: 'neu', text: 'Vor dem Börsengang kann ein Startup 0, 25 oder 50 % des Quartalsgewinns an alle Inhaber ausschütten (ins Depot, nach Abgeltungsteuer). Gründer und Mitgründer können einmal je Quartal Geld aus dem Depot nachschießen – zum Buchwert, ohne die anderen zu verwässern. Nach einem Nachschuss ruht die Ausschüttung zwei Quartalsberichte.' },
    { type: 'neu', text: 'Eigenes Profilbild: Unter „Profil & Einstellungen“ ein Bild hochladen und den Ausschnitt wählen. Es erscheint in Ranglisten, Battles, Nachrichten, Clans und im Profil. Ortsangaben und andere Kameradaten werden entfernt; „Entfernen“ bringt die Initialen zurück.' },
    { type: 'neu', text: 'Eigenes Firmenlogo für Gründer: im Gründungsformular oder später mit „Logo ändern“. Sichtbar nach Freigabe durch die Spielleitung, bis dahin gilt das bisherige Logo.' },
    { type: 'neu', text: 'Unpassende Profilbilder lassen sich mit „Bild melden“ melden.' },
    { type: 'neu', text: 'Spielleitung: Bereich „Bilder“ (Freigeben, Ablehnen mit Grund, Entfernen, Upload-Sperre), Kacheln „Krise auslösen“ und „Staatsauftrag ausschreiben“, Einstellungen für Finanzierung und eigene Bilder.' },
    { type: 'fix', text: 'Ein Test zur Hauptversammlung schlug gelegentlich fehl, wenn die echte Versammlung die Entlastung schon verweigert hatte.' },
  ] },
  { version: '0.81.4', date: '2026-12-05', title: 'Widersprüche aufgeräumt', items: [
    { type: 'fix', text: 'Coach-Tagesnotiz: Setzt oder löschst du nach der Notiz einen Stop, wird sie neu geschrieben – sie behauptet also nicht mehr „ohne Stop“, wenn längst einer gesetzt ist.' },
    { type: 'fix', text: 'Marktliste: Außerhalb der Börsenzeit steht neben dem Datum jetzt „Börse zu · letzter Handelstag“, „Abendhandel“ oder „Wochenendhandel“ – am Samstag wirkt „Fr 04.12.“ so nicht mehr falsch.' },
    { type: 'fix', text: 'Turnierbaum: Bei Montags-Tipp-Runden steht die mittlere Abweichung („Ø 1,2 % Abw.“) statt einer negativen Prozentzahl.' },
    { type: 'fix', text: 'Battles: Bei Wochenend-Modi zeigt das gesperrte Dauerfeld „fest – bis zur Wertung am Montag“ statt einer Stundenzahl.' },
    { type: 'fix', text: 'Ein weiterer Test zur Spielerfirma schlug gelegentlich wegen einer zufälligen Insiderinformation fehl.' },
  ] },
  { version: '0.81.3', date: '2026-12-05', title: 'Stop löschen, ehrliche Stop-Meldung', items: [
    { type: 'neu', text: 'Im Depot unter „Absichern“ gibt es jetzt „Stop löschen“ (bei mehreren Stops „Alle Stops löschen“) – mit Rückfrage, weil die Position danach ungeschützt ist.' },
    { type: 'fix', text: 'Der Coach meldete bei einem ausgelösten Stop immer „ausgeführt“, auch wenn im Orderbuch kein Gegenüber war und die Aktien noch im Depot lagen. Er sagt jetzt, wie viele Stück wirklich verkauft wurden; bei keiner oder nur teilweiser Ausführung kommt zusätzlich eine Mitteilung, dass der Rest ohne Stop ist.' },
    { type: 'fix', text: 'Ein Test zur Spielerfirma schlug gelegentlich fehl, wenn zufällig eine Insiderinformation anstand.' },
  ] },
  { version: '0.81.2', date: '2026-12-05', title: 'Firmengeschichte von Gründerfirmen', items: [
    { type: 'fix', text: 'Verwaltung → Firmengeschichte „Geschichte neu schreiben“ meldete bei Gründerfirmen vor dem Börsengang „Unbekannte Firma“. Jetzt entsteht eine neue Vorlage mit der Kurzbeschreibung des Gründers, die KI-Fassung folgt im Hintergrund.' },
    { type: 'besser', text: 'Ändert ein Gründer die Kurzbeschreibung, wird die Firmengeschichte dazu passend neu geschrieben.' },
  ] },
  { version: '0.81.1', date: '2026-12-05', title: 'Wochenendhandel: Chartzeiten, Orderbuch und Orderticket', items: [
    { type: 'fix', text: 'Tageschart im Abend- und Wochenendhandel: Er zeigt den ganzen Handelstag einschließlich Wochenende. Reicht er über zwei Kalendertage, tragen Zeitachse und Fadenkreuz jetzt den Wochentag (z. B. „Fr 17:20“, „Sa 16:57“) – vorher sah es so aus, als lägen Freitagskerzen in der Zukunft.' },
    { type: 'besser', text: 'Das Orderbuch zeigt im Abend- und Wochenendhandel die Kurse des Market Makers (Brief, Geld, Stückgrenze) statt „keine Orders“.' },
    { type: 'fix', text: 'Orderticket: Über der Stückgrenze des Market Makers ist der Knopf gesperrt („Höchstens … Stück je Order“), die Schnellwahl 10–100 % hält die Grenze ein, und der Klartext nennt bei zu wenig Kaufkraft den Fehlbetrag statt „0,00 € danach“.' },
    { type: 'fix', text: 'Hinweise im Wochenendhandel: „Wochenendhandel – sofort“ statt „Abendhandel“, und der Hinweis über dem Chart erklärt, welche Orders sofort ausgeführt und welche für die Eröffnung gesammelt werden.' },
  ] },
  { version: '0.81.0', date: '2026-12-05', title: 'Meine Firma: Beschreibung ändern', items: [
    { type: 'neu', text: 'Gründer können die Kurzbeschreibung ihrer Firma ändern („Beschreibung ändern“ im Firmenkopf), höchstens alle 5 Handelstage (einstellbar). Die Änderung steht öffentlich im Beschlussverlauf; während der Zeichnung eines Börsengangs bleibt der Prospekttext.' },
    { type: 'besser', text: 'Beschreibungen dürfen keine Kennzahlen wie Mitarbeiterzahl, Umsatz oder Standorte enthalten – die ergeben sich im Spiel aus den Unternehmenszahlen und würden sonst widersprechen.' },
    { type: 'fix', text: 'Zwei Tests hingen von der Uhrzeit bzw. von Zufallskursen ab.' },
  ] },
  { version: '0.80.1', date: '2026-12-05', title: 'Meine Firma: Formulare bleiben beim Ausfüllen stehen', items: [
    { type: 'fix', text: 'Auf der Seite „Meine Firma“ schlossen sich Auswahllisten und gingen Eingaben verloren, wenn die Seite im Hintergrund aktualisiert wurde. Während du ein Feld bearbeitest, wird jetzt nicht neu gezeichnet, und geänderte Felder behalten ihren Wert bis zum Absenden.' },
    { type: 'besser', text: 'Formularfelder stehen bündig nebeneinander; auf dem Handy untereinander in voller Breite, damit die Auswahl lesbar bleibt.' },
  ] },
  { version: '0.80.0', date: '2026-12-05', title: 'Battles am Wochenende: Uhr ruht, neue Modi', items: [
    { type: 'neu', text: 'Die Battle-Uhr läuft nur, solange gehandelt werden kann (Auktionen, Handelszeit, Abend- und Wochenendhandel, wenn geöffnet). Die Karte zeigt „pausiert bis …“, die Restzeit und das voraussichtliche Ende. Krypto-Battles laufen rund um die Uhr.' },
    { type: 'neu', text: 'Neue Wochenend-Modi: Krypto-Battle, Montags-Tipp (Eröffnungskurse tippen) und Wochenend-Portfolio (Gewichte bis Sonntagabend, Wertung Montag 12:00) – auch gegen Rivalen und den Index-Bot.' },
    { type: 'neu', text: 'Das Wochenend-Turnier wechselt zwischen Krypto-Nacht, Montags-Orakel und Wochenend-Depot-Cup (einstellbar in der Verwaltung).' },
    { type: 'besser', text: 'Wer im Battle-Depot noch nichts gekauft hat, bekommt einen Hinweis mit direktem Weg zum Handel.' },
    { type: 'fix', text: 'Eigene Tipps waren nach dem Neuladen leer.' },
  ] },
  { version: '0.79.0', date: '2026-12-05', title: 'Meine Firma an der Börse (Spielerfirmen, Schritt B)', items: [
    { type: 'neu', text: 'Notierte Spielerfirmen halten eine eigene Hauptversammlung ab: Sonderdividende, Kapitalerhöhung, Aktiensplit, gedeckelte Vorstandsvergütung und Entlastung – bei Interessenkonflikt ohne die Stimmen der Gründer.' },
    { type: 'neu', text: 'Ad-hoc-Meldungen aus festen Bausteinen: Die nächsten Zahlen müssen sie decken, sonst greift die Börsenaufsicht Wiborien mit Hinweis und Bußgeld. Insiderinformationen müssen gemeldet werden, bis dahin ist das Handelsfenster zu.' },
    { type: 'neu', text: 'Lobbyarbeit für die eigene Branche, öffentlich im Lobbyregister; sie kostet Ansehen und kann einen Skandal auslösen.' },
    { type: 'neu', text: 'Übernahme, Fusion, freiwilliger Rückzug und Insolvenz können eine notierte Spielerfirma beenden; die Spielleitung kann notierte Firmen beenden.' },
    { type: 'neu', text: 'Rangliste „Unternehmer der Saison“ mit Ruhmeshalle, vier Unternehmer-Erfolge, Analysten mit Kursziel und KI-Rivalen, die selbst gründen.' },
    { type: 'besser', text: 'Beim Neuaufsetzen der Börse bleiben Spielerfirmen erhalten und werden neu bewertet (abwählbar: „Spielerfirmen auflösen“ zahlt die Einlagen zurück).' },
  ] },
  { version: '0.78.0', date: '2026-12-05', title: 'Charts mit Kursfluss und feinerem Kursraster', items: [
    { type: 'neu', text: 'Der laufende Kurs gleitet im Chart weich, ein Punkt pulsiert am letzten Kurs (aus bei „Bewegung reduzieren“).' },
    { type: 'neu', text: 'Zwischen den Spieltakten bewegt sich der Kurs im Chart in kleinen Schritten innerhalb von Geld und Brief. Das ist nur Anzeige: Orders, Stopps und Depot richten sich weiter nach echten Kursen. Abschaltbar unter Verwaltung → Einstellungen → Markt & Handel.' },
    { type: 'neu', text: 'Im Tageschart zoomst du bis zu 30-, 15- und 5-Sekunden-Kerzen der letzten Stunde.' },
    { type: 'neu', text: 'Kursraster nach Preis: unter 10 € Schritte von 0,001 €, von 10 bis unter 50 € von 0,005 €, ab 50 € von 0,01 €. Das Orderticket zeigt die Schrittweite und setzt Limits auf Knopfdruck aufs Raster.' },
    { type: 'besser', text: 'Linie und Fläche sind geglättet, ohne Hochs oder Tiefs zu erfinden; das Volumen der laufenden Kerze wächst mit.' },
  ] },
  { version: '0.77.1', date: '2026-12-05', title: 'Firmengeschichten per KI seltener abgelehnt', items: [
    { type: 'fix', text: 'KI-Firmengeschichten werden nicht mehr verworfen, nur weil Chancen, Risiken oder die Kurzbeschreibung fehlen oder anders geformt sind (Fließtext, Hüllobjekt, große Schlüssel). Fehlende Teile kommen aus der Vorlage; alle Prüfungen auf echte Namen, Zahlen und Jahre gelten weiter.' },
    { type: 'besser', text: 'Mehr Platz für die Antwort des Modells, damit lange Geschichten nicht abgeschnitten werden.' },
  ] },
  { version: '0.77.0', date: '2026-12-05', title: 'Firmengründung vorzeitig freigeben', items: [
    { type: 'neu', text: 'Admin → Spieler: „Firma vorzeitig freigeben“ erlaubt einzelnen Spielern die Firmengründung schon vor der Mindeststufe. Alle anderen Bedingungen (Kapital, Name, Plätze je Saison) gelten weiter; die Freigabe lässt sich zurücknehmen.' },
    { type: 'besser', text: 'Die Gründerseite zeigt an, wenn die Spielleitung die Gründung vorzeitig freigegeben hat.' },
  ] },
  { version: '0.76.0', date: '2026-12-05', title: 'Stabiler Lauf: Befunde aus dem Saison-Zeitraffer', items: [
    { type: 'fix', text: 'Kursaussetzer bei WiboCoin und ETFs beendet: Volatilitätsunterbrechungen enden jetzt zuverlässig mit einer Auktion, auch über den Tageswechsel; bei Unterbrechungen kurz hintereinander wird der Korridor schrittweise weiter.' },
    { type: 'besser', text: 'Viel weniger Schreiblast auf der SD-Karte (im Turbo etwa 66 → 5 MB je Minute): Kerzen in eigener Tabelle, der Spielstand wird gebündelt gespeichert. Die tägliche Sicherung läuft im Hintergrund und bremst den Takt nicht mehr.' },
    { type: 'fix', text: 'Turniere: kein kampfloses Ausscheiden mehr durch parallele Battles – wer im Turnier ist, kann keine anderen Battles starten; Turnierspiele warten kurz auf beschäftigte Spieler. Keine Turniere ohne Sieger in der Ruhmeshalle.' },
    { type: 'besser', text: 'Battles, die über das Saisonende laufen würden, werden vorher angekündigt (Hinweis, Nachricht, Hilfetext).' },
    { type: 'fix', text: 'Turbo: Saison zählt in Handelstagen (Voreinstellung 20), Sonderturniere stapeln sich nicht mehr, der Abendhandel ist erreichbar, der Kalender springt nicht beim Ändern der Tageslänge.' },
    { type: 'fix', text: 'Sauberes Beenden: Firmengeschichte, Porträt und Spielstand werden vor dem Schließen vollständig gespeichert.' },
  ] },
  { version: '0.75.0', date: '2026-12-05', title: 'Meine Firma: eigene Aktiengesellschaft gründen', items: [
    { type: 'neu', text: 'Meine Firma: Ab Stufe 5 gründest du deine eigene Aktiengesellschaft in Wiborien – mit Steckbrief, Logo aus dem Logo-Pool, Firmengeschichte und Mitgründern aus Freunden oder Clan.' },
    { type: 'neu', text: 'Startup-Phase: Du führst die Firma Quartal für Quartal über Preis, Investitionen, Ausrichtung und Kredit und bringst sie nach zwei Quartalen mit Zahlen über einen echten Börsengang an die Börse – Mitspieler und Rivalen zeichnen, der Erlös geht in die Firmenkasse.' },
    { type: 'neu', text: 'Vorstandssitzung je Quartal: Dividende, Rückkauf, Kapitalerhöhung, Kredit, Expansion und Prognose. Alles wirkt verzögert über die Unternehmenszahlen, nie direkt auf den Kurs.' },
    { type: 'neu', text: 'Faire Regeln: Haltefrist nach dem Börsengang, Eigengeschäfte nur im Handelsfenster nach den Zahlen und öffentlich als Directors’ Dealings, geschönte Prognosen kosten dauerhaft Glaubwürdigkeit, die Gründergruppe hält höchstens 75 %. Dein Beteiligungswert zählt in der Rangliste.' },
    { type: 'neu', text: 'Admin: Reiter „Spielerfirmen“ unter Spielsteuerung und alle Grenzen unter Einstellungen → Unternehmen → Spielerfirmen.' },
  ] },
  { version: '0.74.0', date: '2026-12-05', title: 'Admin aufgeräumt', items: [
    { type: 'besser', text: 'Admin: „Ereignisse & Meldungen“ und „Turniere“ sind jetzt Kacheln wie „Wirtschaft & Politik“ – eine Aktion je Kachel, gefährliche Aktionen abgesetzt, rechts eine Lage-Spalte zum Lesen.' },
    { type: 'besser', text: 'Logo-Pool im Admin kompakt: jede Branche einklappbar mit Zählern (frei, vergeben, gesperrt) und Filter.' },
    { type: 'besser', text: 'Spielerliste: Depot zurücksetzen, Sperren und Löschen stehen getrennt von den übrigen Aktionen; auf dem Handy wird jeder Spieler als Karte gezeigt.' },
    { type: 'besser', text: '„Protokoll & Sicherungen“ hat Unter-Reiter (Sicherungen, Betrieb, Audit-Log); „Bot-Erkennung“ fasst Meldungen und Erklärungen einklappbar zusammen.' },
    { type: 'besser', text: 'Einstellungen: neue Kategorien „Unternehmen“ und „Freischaltungen“; Aktiensplit, KI-Stil, Märkte, Hauptversammlungen sowie Analysen & Tippspiel sind richtig einsortiert, „Sonstiges“ ist leer.' },
  ] },
  { version: '0.73.0', date: '2026-12-05', title: 'Admin: Wirtschaft & Politik aufgeräumt', items: [
    { type: 'besser', text: 'Admin → Spielsteuerung → Wirtschaft & Politik: jede Aktion steht jetzt in einer eigenen Kachel mit Titel, Feldern untereinander und dem Knopf unten rechts – gruppiert nach Saison, Unternehmen sowie Rohstoffe & Krypto. „Von der Börse nehmen“ ist deutlich abgesetzt.' },
    { type: 'fix', text: 'Haushalt: Die Tabelle der Jahresabschlüsse lässt sich auf dem iPhone seitlich scrollen, statt die Spalten zu quetschen.' },
  ] },
  { version: '0.72.0', date: '2026-12-05', title: '375 neue Firmenlogos', items: [
    { type: 'neu', text: 'Der Logo-Pool hat jetzt 32 statt 7 Bildmarken je Branche (insgesamt 480) – mehr Vielfalt für neue Börsenwerte und später für eigene Firmen. Alle Marken sind für WiBoSim neu gezeichnet und auch klein gut lesbar.' },
  ] },
  { version: '0.71.0', date: '2026-12-05', title: 'Nur noch mit Konto', items: [
    { type: 'besser', text: 'Zuschauen ohne Konto gibt es nicht mehr: Wer nicht angemeldet ist, sieht die Startseite mit Registrieren und Anmelden – sie lässt sich nicht mehr wegklicken.' },
    { type: 'besser', text: 'Einladungslinks von Freunden öffnen direkt das Registrierformular mit eingetragenem Code; auf dem Handy steht es ganz oben.' },
  ] },
  { version: '0.70.0', date: '2026-12-05', title: 'Sicherheitsprüfung umgesetzt', items: [
    { type: 'besser', text: 'Anmeldung: Fehlversuche bremsen jetzt je Name und Anschluss (wachsende Wartezeit statt langer Sperre für alle). Ein Angreifer kann dein Konto nicht mehr für dich aussperren.' },
    { type: 'besser', text: 'Beim Passwortwechsel werden auf Wunsch (voreingestellt) auch die MCP-Schlüssel widerrufen.' },
    { type: 'besser', text: 'Verbindungen ohne Anmeldung sind begrenzt und ruhen nach 10 Minuten; ein Tipp oder Klick setzt die Kurse fort.' },
    { type: 'fix', text: 'Server-Härtung: Dateien werden im Hintergrund gepackt, Grenzen je Anschluss lassen sich nicht mehr umgehen, Fehlerberichte ohne Anmeldung sind gedeckelt, Einladungsmails ohne Links, längere Einrichtungscodes, strengere Sicherheitsregeln für den Browser, Container ohne Sonderrechte, Update-Bausteine fest angeheftet.' },
  ] },
  { version: '0.69.0', date: '2026-12-05', title: 'WiBoSim als App mit Push', items: [
    { type: 'neu', text: 'WiBoSim lässt sich auf iPhone, iPad, Android und Desktop als App installieren (iPhone: Teilen → „Zum Home-Bildschirm“) und schickt echte Push-Benachrichtigungen – auch wenn die App geschlossen ist.' },
    { type: 'neu', text: 'Einstellungen → Benachrichtigungen → „Auf diesem Gerät“: Push einschalten, Test-Push, Geräteliste. Ein Tipp auf die Benachrichtigung öffnet die passende Stelle im Spiel.' },
    { type: 'neu', text: 'Private Nachrichten als Push (mehrere kurz hintereinander werden gebündelt). Auf dem Sperrbildschirm steht standardmäßig nur der Absender – den Textanfang kannst du einschalten.' },
    { type: 'neu', text: 'Margin-Warnungen kommen als Push mit Link ins Depot, auch in der Ruhezeit, aber höchstens alle 30 Minuten je Stufe.' },
    { type: 'neu', text: 'Zahl am App-Symbol: ungelesene Meldungen und Nachrichten.' },
  ] },
  { version: '0.68.0', date: '2026-12-05', title: 'Kurschart zum Zoomen', items: [
    { type: 'neu', text: 'Der Kurschart im Handel ist jetzt interaktiv: mit Mausrad oder zwei Fingern (Pinch) zoomen, mit Ziehen oder Wischen verschieben, Doppelklick bzw. Doppeltipp zeigt wieder alles. Senkrechtes Wischen scrollt weiter die Seite.' },
    { type: 'neu', text: 'Fadenkreuz mit Preis und Uhrzeit (am Handy: lange drücken), oben links Eröffnung, Hoch, Tief, Schluss, Änderung und Volumen der Kerze.' },
    { type: 'neu', text: 'Neue Darstellung „Fläche“, einblendbare Indikatoren: gleitende Durchschnitte 20 und 50, Bollinger-Bänder – die Auswahl wird gemerkt.' },
    { type: 'neu', text: 'Vollbild für den Chart, am Handy auch quer. Schließen mit Esc, Knopf oder Zurück.' },
    { type: 'besser', text: 'Schärfere Darstellung, ruhigere Achsen, aktueller Kurs und Vortagesschluss als Marken an der Preisachse. Neue Kerzen setzen einen gezoomten Ausschnitt nicht mehr zurück. Bedienbar auch per Tastatur (Pfeile, +/−, 0).' },
  ] },
  { version: '0.67.0', date: '2026-12-05', title: 'Aufgeräumt unter der Haube', items: [
    { type: 'besser', text: 'Großer Umbau ohne sichtbare Änderung: Server und Admin-Menü sind in kleinere Module aufgeteilt. Das macht künftige Erweiterungen schneller und sicherer. Kurse, Takt und Datenmenge bleiben gleich (mit Simulation und Lasttest geprüft).' },
    { type: 'fix', text: 'Einladungslinks: Die Willkommensseite brach mit einem Skriptfehler ab und zeigte keine Karte.' },
  ] },
  { version: '0.66.0', date: '2026-12-05', title: 'Staatshaushalt', items: [
    { type: 'neu', text: 'Politik → Haushalt & Lobby zeigt jetzt den ganzen Staatshaushalt: Einnahmen nach Steuerart und Ausgaben nach Bereich, in Mrd. € und % des BIP, mit Vergleich zum Vorjahr. Die Summe ergibt immer genau das Defizit.' },
    { type: 'neu', text: 'Spielersteuer im Haushalt: Die Abgeltungsteuer, die alle Spieler zusammen tatsächlich gezahlt haben, steht als eigener Posten – ehrlich in der Größenordnung.' },
    { type: 'neu', text: 'Jede Gesetzesvorlage zeigt, was sie pro Jahr kostet oder bringt und welchen Bereich sie betrifft – bei der Abstimmung, im Verfahren, bei Bausteinen und beschlossenen Gesetzen.' },
    { type: 'neu', text: 'Jährlicher Haushaltsabschluss in der Börsenzeitung und als Meldung, dazu Hinweise, wenn Zinslast oder Defizit stark springen.' },
    { type: 'neu', text: 'Für KI-Agenten: neues Lesewerkzeug get_budget.' },
    { type: 'besser', text: 'Schulden, Defizit, Rating und Anleihezinsen werden genau wie bisher berechnet – neu ist nur die Aufschlüsselung.' },
    { type: 'fix', text: 'Clan-Fonds: Anteile zurückgeben wurde in seltenen Fällen wegen eines Rundungsunterschieds unter einem Cent abgelehnt.' },
  ] },
  { version: '0.65.3', date: '2026-12-05', title: 'Rücksicherung geübt', items: [
    { type: 'fix', text: 'Sicherungen: Wer eine Wiederherstellung in derselben Minute rückgängig machen wollte, bekam den falschen Stand – die automatische Sicherung „vor dem Wiederherstellen“ überschrieb die Datei, die zurückgespielt werden sollte. Gleichnamige Sicherungen bekommen jetzt einen Zusatz.' },
    { type: 'besser', text: 'Rücksicherung komplett geübt (Admin-Menü, Rückgängig, Totalverlust mit Kopie außer Haus, defekte Datenbank) und in der Betriebsanleitung festgehalten.' },
  ] },
  { version: '0.65.2', date: '2026-12-05', title: 'Neue Bilder auf der Projektseite', items: [
    { type: 'besser', text: 'Die Projektseite auf GitHub hat eine neue Einleitung und aktuelle Bilder: Handel, Depot, Politik, Firmenporträt, Nachrichten, Mein Tag und die Handy-Ansicht.' },
  ] },
  { version: '0.65.1', date: '2026-12-05', title: 'Wochenend-Battles mit Leben', items: [
    { type: 'fix', text: 'KI-Rivalen handeln in einem laufenden Battle jetzt auch im Abend- und Wochenendhandel über den Market Maker. Bisher warteten sie auf den fortlaufenden Handel – ein Sonderturnier am Samstag zwischen zwei Rivalen stand deshalb bei ±0,00 %.' },
  ] },
  { version: '0.65.0', date: '2026-12-05', title: 'Firmengeschichten', items: [
    { type: 'neu', text: 'Jede Firma hat jetzt eine eigene Geschichte: Kurzbeschreibung, Geschäftsmodell, Produkte und Marken, Gründung, Meilensteine sowie Chancen und Risiken – im Firmenporträt unter „Geschichte & Geschäftsmodell“, auch im Druck.' },
    { type: 'neu', text: 'Börsengänge bringen einen Kurzprospekt mit: wofür das Geld verwendet wird und wie groß die Emission ist.' },
    { type: 'neu', text: 'Abspaltungen erzählen ihre Herkunft aus der Mutterfirma.' },
    { type: 'besser', text: 'Neue Firmen haben keine gleichlautenden Branchenbeschreibungen mehr. Mit Sprachmodell entstehen die Texte individuell, ohne Modell aus abwechslungsreichen Bausteinen; alle Namen sind frei erfunden.' },
    { type: 'neu', text: 'Admin: Probelauf im KI-Leitstand und „Geschichte neu schreiben“ je Firma.' },
  ] },
  { version: '0.64.2', date: '2026-12-05', title: 'Stabilere Prüfungen', items: [
    { type: 'fix', text: 'Eine interne Prüfung der Verbindungsgrenze schlug auf langsamen Rechnern zufällig fehl, dadurch wurde 0.64.0 nicht ausgeliefert. Keine Änderung am Spiel.' },
  ] },
  { version: '0.64.1', date: '2026-12-05', title: 'Firmenporträt: echte Dividenden, realistische Margen', items: [
    { type: 'besser', text: 'Firmenporträt: Die Dividende je Quartal ist jetzt die tatsächlich gezahlte; nur ältere Quartale aus bestehenden Spielständen sind mit „≈“ geschätzt.' },
    { type: 'besser', text: 'Umsätze und Margen sind branchentypisch (z. B. Software hoch, Logistik niedrig) und schwanken mit Konjunktur und Energiepreisen. Gewinne, Kurse und Bewertungen bleiben unverändert.' },
    { type: 'besser', text: 'Banken zeigen „Erträge“, Versicherungen „Beitragseinnahmen“ statt Umsatz.' },
    { type: 'fix', text: 'Analystenfazit: korrekt gerundete Zahlen (z. B. „12,0 %“) werden nicht mehr fälschlich abgelehnt; nach einer Ablehnung wird nicht ständig neu beim Sprachmodell angefragt.' },
    { type: 'fix', text: 'Firmenporträt per Direktlink: Einführung und Startseite liegen nicht mehr darüber; bei nicht mehr notierten Firmen fehlt der Knopf „Handeln“.' },
  ] },
  { version: '0.64.0', date: '2026-12-05', title: 'Ruhigere Updates und „Neu seit deinem letzten Besuch“', items: [
    { type: 'neu', text: 'Beim nächsten Besuch zeigt ein kurzer Überblick alle Neuerungen seit deinem letzten Besuch – gebündelt statt einzeln.' },
    { type: 'besser', text: 'Updates werden nur noch in einem ruhigen Zeitfenster eingespielt (Standard nachts oder wenn die Börse zu ist und kein Battle läuft); einige Minuten vorher erscheint ein Hinweis.' },
    { type: 'besser', text: 'Vor jedem Update wird der Spielstand gesichert; startet die neue Version nicht sauber, geht es automatisch auf die vorherige zurück.' },
    { type: 'neu', text: 'Admin: Karte „Update“ mit wartender Version, „Jetzt einspielen“ und „Zurücksetzen“; Einstellungsgruppe „Update-Fenster“.' },
    { type: 'neu', text: 'Admin: optionale Test-Instanz mit Kopie der Spieldaten auf eigenem Port (docker compose --profile test).' },
  ] },
  { version: '0.63.0', date: '2026-12-05', title: 'Firmenporträt: alles über eine Firma auf einer Seite – auch als PDF', items: [
    { type: 'neu', text: 'Firmenporträt: Knopf beim Wert öffnet eine ausführliche Seite mit Kopfdaten, Kennzahlen über bis zu zwölf Quartale, langem Kursverlauf mit Vergleich zu Index und Branche, Aktionären und Leihe, Chronik, Meldungen, Wirkung von Zins, Konjunktur und Energie sowie einem Vergleich mit den Wettbewerbern.' },
    { type: 'neu', text: '„Drucken / als PDF“ erzeugt ein sauberes mehrseitiges Dokument mit Kopf- und Fußzeile.' },
    { type: 'neu', text: 'Analystenfazit zu jeder Firma – nur aus den Zahlen der Seite, ohne Kaufempfehlung oder Kursziel.' },
    { type: 'neu', text: 'Porträts lassen sich teilen (Adresse /firma/KÜRZEL) und gibt es auch für Firmen, die nicht mehr notiert sind.' },
    { type: 'neu', text: 'KI-Agenten (MCP): Werkzeug get_company_portrait.' },
  ] },
  { version: '0.62.2', date: '2026-12-05', title: 'Stabilere Prüfungen', items: [
    { type: 'fix', text: 'Interne Prüfung der Bilanzhistorie schlug gelegentlich zufällig fehl; dadurch wurden zwei Versionen nicht ausgeliefert. Keine Änderung am Spiel.' },
  ] },
  { version: '0.62.1', date: '2026-12-05', title: 'Coach-Notiz mit Datum', items: [
    { type: 'fix', text: 'Die Tagesnotiz des Börsencoaches zeigt jetzt Wochentag und Datum (z. B. „Fr 04.12.26 · Handelstag 254“). Stammt sie vom letzten Handelsschluss, steht dabei, wann sie geschrieben wurde – spätere Orders sind darin noch nicht enthalten, die Hinweise darunter sind aktuell.' },
  ] },
  { version: '0.62.0', date: '2026-12-05', title: 'Feinschliff: Freischaltungen, Hilfe, Profil aufgeräumt', items: [
    { type: 'besser', text: 'Profil & Einstellungen: breiter und in zwei Spalten; selten gebrauchte Bereiche (KI-Agenten, Taby) zum Aufklappen.' },
    { type: 'besser', text: 'Neue Spieler bekommen nur Aufgaben zu Funktionen, die schon freigeschaltet sind.' },
    { type: 'neu', text: 'Gesperrte Bereiche (Battles, Clans & Fonds, Politik-Vorlagen) zeigen in der Navigation ein Schloss mit „ab Stufe X“ – Zuschauen geht trotzdem.' },
    { type: 'neu', text: 'Hilfe und Handbuch: neue Begriffe und ein Kapitel „Werkzeuge: Absichern, Rechner & Alarme“.' },
    { type: 'besser', text: 'Orderticket: Prozent-Knöpfe für den Auslöser in einer eigenen Reihe; am Handy steht „Trades“ neben Hoch/Tief.' },
    { type: 'besser', text: 'Taby zeigt bei Prozent-Kursalarmen die Bewegung in Prozent statt eines Euro-Zielkurses.' },
    { type: 'neu', text: 'Saisonrückblick-Bild mit den Saisonzielen („3 von 4 erreicht“).' },
    { type: 'besser', text: '„Während du weg warst“ funktioniert auch nach einem Server-Absturz.' },
    { type: 'fix', text: 'Leihe & Orderfluss: der unbeschriftete Balken unter der Liste steht jetzt als Auslastungsbalken direkt neben dem Prozentwert.' },
  ] },
  { version: '0.61.2', date: '2026-12-05', title: '„Mehr“-Menü repariert', items: [
    { type: 'fix', text: 'Im „Mehr“-Menü der Navigation erschienen bei schmalerem Fenster riesige Bilder statt der Einträge. Jetzt stehen dort wieder kleine Symbole mit Namen.' },
  ] },
  { version: '0.61.1', date: '2026-12-05', title: 'Wochenturnier mit lesbarem Namen', items: [
    { type: 'fix', text: 'Wochenturniere heißen jetzt z. B. „Wochenturnier KW 49 · 30.11.–6.12.2026“ statt „Wochenturnier 2026-11-30“ – das Datum wirkte wie ein vergangener Termin. Bestehende Turniere werden umbenannt.' },
  ] },
  { version: '0.61.0', date: '2026-12-05', title: 'Weniger Datenverkehr: Delta-Takt und komprimierte Seiten', items: [
    { type: 'besser', text: 'Kurse kommen je Takt nur noch als Änderungen statt als ganze Kursliste – rund 80 % weniger Datenverkehr je Spieler.' },
    { type: 'besser', text: 'Orderbuch, Rangliste und Depot werden nur noch geschickt, wenn sich etwas geändert hat.' },
    { type: 'besser', text: 'Tabs im Hintergrund bekommen seltener Daten; beim Zurückkehren ist sofort alles aktuell.' },
    { type: 'besser', text: 'Die Seite lädt deutlich schneller, besonders auf dem Handy: Skripte und Stile werden komprimiert ausgeliefert.' },
    { type: 'neu', text: 'Admin: neue Einstellungsgruppe „Netz“ unter Datenpflege & Betrieb; Messwerte zum Datenverkehr unter /metrics.' },
  ] },
  { version: '0.60.1', date: '2026-12-05', title: 'Datenschutzhinweis: Anschrift mehrzeilig', items: [
    { type: 'fix', text: 'Datenschutzhinweis: Die Betreiber-Angabe wird jetzt wie im Admin beschrieben an jedem Komma in eine neue Zeile umgebrochen (Name, Straße, Ort untereinander).' },
  ] },
  { version: '0.60.0', date: '2026-12-05', title: 'Unternehmensanleihen, Weizen und Krypto-Grenze', items: [
    { type: 'neu', text: 'Unternehmensanleihen: Sechs Firmen mit unterschiedlicher Bonität haben handelbare Anleihen mit Kupon und Fälligkeit. Die Rendite ergibt sich aus der Staatsanleihe plus Risikoaufschlag nach Rating; Herab- und Heraufstufungen bewegen den Kurs. Zinsen werden ausgezahlt, zur Fälligkeit gibt es 100 zurück – bei einem Zahlungsausfall nur die Rückzahlungsquote, aber vor den Aktionären.' },
    { type: 'neu', text: 'Weizen (WEIZ): neuer Rohstoff mit Saisonmuster, Ernteberichten, Wetter- und Weltmarktereignissen. Zwei neue Gesetzesvorlagen (Exportstopp, Getreidereserve); Weizen wirkt auf Inflation, einige Branchen und die Stimmung der Landbevölkerung.' },
    { type: 'neu', text: 'Krypto-Grenze: Höchstens 25 % des Depotwerts dürfen in Krypto gekauft werden (einstellbar). Das Orderticket zeigt, wie viele Stück noch erlaubt sind. Kursgewinne über die Grenze führen zu keinem Zwangsverkauf.' },
    { type: 'besser', text: 'Die Marktliste trennt jetzt Staatsanleihen und Unternehmensanleihen; Anleihen zeigen Restlaufzeit und Rückzahlung.' },
    { type: 'fix', text: 'Das Mausrad blieb manchmal hängen, wenn der Mauszeiger über einer breiten Tabelle oder einer Liste stand (z. B. der Marktliste an ihrem Ende) – erst nach Ziehen der Bildlaufleiste ging es wieder. Jetzt scrollt die Seite in diesen Fällen normal weiter.' },
  ] },
  { version: '0.59.0', date: '2026-12-05', title: 'Stufen: Funktionen Schritt für Schritt', items: [
    { type: 'neu', text: 'Neue Konten starten mit den Grundlagen (Aktien, Depot, Zeitung, Mein Tag, Wählen) und schalten weitere Funktionen mit Stufe, Trades und Spieltagen frei – z. B. ETFs, Battles, Anleihen, erweiterte Ordertypen, Rohstoffe und Krypto, Clans, Leerverkauf, Politik, Optionsscheine und Turbos, Übernahmen.' },
    { type: 'neu', text: 'Neuer Reiter „Stufen“ unter Aufgaben & Ligen: was schon frei ist, was als Nächstes kommt und was dafür noch fehlt. Beim Freischalten gibt es einen Hinweis mit Erklärung.' },
    { type: 'besser', text: 'Gesperrte Funktionen bleiben sichtbar („ab Stufe X“), Zuschauen und Stöbern geht immer; Verkaufen, Streichen und Eindecken sind nie gesperrt.' },
    { type: 'besser', text: 'Bestehende Spieler behalten alles. Erfahrene können im Profil alle Funktionen sofort freischalten. Die Schwellen sind im Admin einstellbar (Gruppe „Freischaltungen“), dort lässt sich die Stufung auch ganz abschalten.' },
  ] },
  { version: '0.58.0', date: '2026-12-05', title: 'Datenschutz, Nutzungsstatistik und Umfrage', items: [
    { type: 'neu', text: 'Profil → Meine Daten: Du kannst dein Konto selbst löschen (mit Passwort und Namen bestätigt) und alle deine Daten als Datei herunterladen.' },
    { type: 'neu', text: 'Datenschutzhinweis unter /datenschutz – verlinkt in der Navigation, im Kontomenü und bei der Anmeldung. Er beschreibt ehrlich, was gespeichert wird und wie lange.' },
    { type: 'neu', text: 'Umfrage am Saisonende: Im Saisonrückblick kannst du freiwillig drei kurze Fragen beantworten. Die Antworten werden ohne Bezug zu deinem Konto gespeichert.' },
    { type: 'neu', text: 'Admin: Bereich „Daten & Datenschutz“ mit anonymer Nutzungsstatistik (welche Ansichten und Funktionen genutzt werden, wo neue Spieler aufhören), Auswertung der Umfrage und Löschanfragen. Es werden nur Tageszähler gespeichert, keine Verläufe einzelner Spieler.' },
  ] },
  { version: '0.57.0', date: '2026-12-05', title: 'Wache: Wiederherstellungsprobe, Ausfall-Meldungen, Mehrfachkonten', items: [
    { type: 'neu', text: 'Admin: Einmal pro Woche (bei geschlossener Börse) wird die neueste Sicherung probeweise wiederhergestellt und geprüft – Prüfsumme, Datenbank-Integrität, Spielstand ladbar. Ergebnis in der Karte „Sicherung außer Haus“, mit Knopf „Jetzt prüfen“.' },
    { type: 'neu', text: 'Admin: Ausfall-Meldungen per Posteingang, E-Mail oder Taby bei fehlgeschlagener Sicherung, wenig Speicher, länger gestörtem Sprachmodell, Fehlern oder Stillstand im Spieltakt – mit Entprellung und Entwarnung. Testknopf im Protokoll.' },
    { type: 'neu', text: 'Betrieb: Neuer Gesundheits-Endpunkt /healthz mit Docker-Healthcheck; docs/BETRIEB.md beschreibt einen einfachen externen Wächter für den Pi oder das NAS.' },
    { type: 'neu', text: 'Admin: Hinweise auf mögliche Mehrfachkonten (gleiches Gerät oder gleicher Anschluss, Werte-Verschiebung über Orders, Fonds oder Battles, gekoppelte Anmeldungen) mit Begründung – es wird nie automatisch gesperrt. Gespeichert werden nur Hashes, standardmäßig 30 Tage.' },
    { type: 'besser', text: 'Bei jeder neuen Version prüft ein automatischer Browser-Test die wichtigsten Ansichten auf Desktop und Handy.' },
  ] },
  { version: '0.56.0', date: '2026-12-05', title: 'Absichern, Positionsgröße, Trades im Chart, Prozent-Alarme', items: [
    { type: 'neu', text: 'Depot: Knopf „Absichern“ an jeder Position – Stop-Loss mit 5, 10 oder 15 % Abstand (auf Wunsch als Trailing-Stop) für die ganze Stückzahl, mit Klartext zu Auslösekurs und möglichem Ergebnis. Gibt es schon einen Stop, heißt der Knopf „Stop ändern“; die Position ist dabei nie ungeschützt.' },
    { type: 'neu', text: 'Orderticket: Positionsgrößen-Rechner – gib an, wie viel du riskieren willst (in % vom Depot oder in €), und das Spiel schlägt die Stückzahl passend zum Stop-Abstand vor, inklusive Gebühren und Kaufkraft.' },
    { type: 'neu', text: 'Kurschart: Deine Käufe und Verkäufe erscheinen als Markierungen, aktive Stops, Limits und Take-Profits als Linien. Abschaltbar über „Meine Trades“.' },
    { type: 'neu', text: 'Kursalarme in Prozent: „±X % seit Kauf“ und „Tagesbewegung über X %“ zusätzlich zum Alarm auf einen Kurs in €.' },
    { type: 'fix', text: 'Kursalarme überstehen Aktiensplits und Umstellungen jetzt korrekt.' },
  ] },
  { version: '0.55.0', date: '2026-12-05', title: 'Willkommen zurück, Leserbriefe und Saisonziele', items: [
    { type: 'neu', text: '„Während du weg warst“: Nach längerer Pause (ab 12 Stunden) fasst das Spiel einmal zusammen, was passiert ist – Depot und Rang, ausgeführte Orders und ausgelöste Stops, Dividenden und Meldungen zu deinen Werten, beschlossene Gesetze, neue Nachrichten und verpasste Zeitungen.' },
    { type: 'neu', text: 'Leserbriefe: Zur aktuellen Ausgabe der Schlussglocke kannst du einen kurzen Leserbrief schreiben (höchstens 400 Zeichen, einer pro Tag). Die Spielleitung wählt aus; veröffentlichte Briefe erscheinen in der nächsten Ausgabe mit deinem Namen.' },
    { type: 'neu', text: 'Saisonziele: Zu Saisonbeginn wählst du bis zu zwei persönliche Ziele – z. B. den WIBO-10 schlagen, höchstens 15 % Rückgang zwischendurch, mindestens vier Branchen, ohne Hebel oder eine Trefferquote über 50 %. Fortschritt in „Mein Tag“, Auswertung mit Erfahrungspunkten und Abzeichen im Saisonrückblick.' },
  ] },
  { version: '0.54.0', date: '2026-12-05', title: 'Die Stimme des Volkes', items: [
    { type: 'neu', text: 'Stimmungsbericht der Woche: In Politik → Bevölkerung steht einmal pro Woche ein kurzer Bericht, warum welche Gruppe zufrieden oder unzufrieden ist – mit den echten Zahlen. Am Berichtstag auch in der Zeitung.' },
    { type: 'neu', text: 'Bürgerstimmen gibt es jetzt auch zu Inflationssprüngen, steigender Arbeitslosigkeit, Haushaltskrisen, Energiepreis-Schocks und dem Beginn von Protesten – selten, höchstens zwei am Tag.' },
    { type: 'besser', text: 'Proteste und Streiks werden ausführlicher gemeldet: Ort, Verband, Sprecherin oder Sprecher, Forderungen und ein Zitat. Stärke und Kurswirkung sind unverändert.' },
    { type: 'neu', text: 'Umfrage-Kommentar zu Beginn des Wahlkampfs und kurz vor der Wahl: Welche Bevölkerungsgruppe wandert zu welcher Partei?' },
    { type: 'neu', text: '„Frag das Volk“: Mitglieder einer Partei können eine Gesetzesvorlage vor dem Einbringen testen – Einschätzung je Bevölkerungsgruppe und Bürgerstimmen. Einmal pro Handelstag, kostet 500 € Spielgeld. Das Ergebnis ist ein Hinweis; die echte Wirkung beim Beschluss bleibt wie bisher.' },
    { type: 'besser', text: 'Alle neuen Texte können vom Sprachmodell formuliert werden (mit Zahlen- und Namensprüfung, Probelauf im KI-Leitstand); ohne Modell erscheint eine Vorlage.' },
  ] },
  { version: '0.53.3', date: '2026-12-05', title: 'Klarere Tageszusammenfassung im Admin', items: [
    { type: 'besser', text: 'KI-Leitstand: Die Überschrift der Tageszusammenfassung nennt jetzt, welche Bereiche Aufmerksamkeit brauchen (z. B. „1 Punkt braucht Aufmerksamkeit: Markt“), und die betroffene Zeile sagt, warum (z. B. Leitindex um 3 % oder mehr bewegt).' },
    { type: 'fix', text: 'Der KI-Text der Tageszusammenfassung verwendet keine englischen Begriffe wie „GDP“ oder „Sentiment“ mehr und schlägt nicht mehr vor, die Stimmung der Spieler zu steuern.' },
  ] },
  { version: '0.53.2', date: '2026-12-05', title: 'Stabilerer Testlauf', items: [
    { type: 'fix', text: 'Ein Test zum Squeeze-out schlug gelegentlich fehl, wenn am simulierten Folgetag zufällig ein Aktienrückkauf stattfand. Das Spiel selbst war nicht betroffen.' },
  ] },
  { version: '0.53.1', date: '2026-12-05', title: 'Stop-Loss in Prozent', items: [
    { type: 'neu', text: 'Orderticket: Stop-Loss, Stop-Limit und Take-Profit lassen sich jetzt in Prozent zum Kurs einstellen – eigenes Feld „Abstand unter/über dem Kurs“ und Schnellwahl 2, 5, 10, 15 und 20 %. Der Auslösekurs in € wird daraus berechnet und folgt dem Kurs, bis du einen Betrag selbst eintippst.' },
  ] },
  { version: '0.53.0', date: '2026-12-05', title: 'Zeitung mit Spielerteil und Politikbericht, Sicherung außer Haus, Lasttest', items: [
    { type: 'neu', text: 'Die Schlussglocke hat einen neuen Teil „Vom Parkett“: Tagessieger unter den Spielern, wer an der Spitze der Gesamtwertung steht (mit Hinweis bei einem Wechsel) und der stärkste Clan.' },
    { type: 'besser', text: 'Der Politikteil der Zeitung berichtet jetzt über Beschlüsse und gescheiterte Vorlagen seit der letzten Ausgabe (mit Namen der Spieler, die sie eingebracht haben), laufende Gesetzesvorlagen mit ihrer Stufe und Spieler in Regierungsämtern.' },
    { type: 'besser', text: 'Die Zeitung per E-Mail enthält jetzt auch den Spielerteil und die Turniere.' },
    { type: 'neu', text: 'Admin: Sicherung außer Haus. Die tägliche Sicherung wird in einen einstellbaren Ordner kopiert (z. B. NAS oder USB-Stick), mit Prüfsumme und Aufbewahrung; Status unter Protokoll. Anleitung in docs/BETRIEB.md.' },
    { type: 'neu', text: 'Admin: Warnungen bei wenig freiem Speicher, stark wachsender Datenbank oder zu alter bzw. fehlgeschlagener Kopie.' },
    { type: 'besser', text: 'Schnellerer Server: Zahlen werden schneller formatiert und Takt-Nachrichten nur noch einmal für alle Spieler erzeugt. Lasttest mit 50 Spielern ohne Fehler.' },
  ] },
  { version: '0.52.0', date: '2026-12-05', title: 'Ruhigeres Depot, Barrierefreiheit, Balancing der Bonität', items: [
    { type: 'fix', text: 'Das Depot wurde etwa alle 3 Sekunden komplett neu gezeichnet (Flackern, Akku, Scrollen). Jetzt ändern sich nur noch die Zahlen, die sich wirklich geändert haben; ebenso im Orderticket und in der Kopfzeile.' },
    { type: 'fix', text: 'Kein Text läuft mehr über seinen Kasten: lange Kurse in der Marktliste, Hoch/Tief, Branchennamen, Schilder bei Energie, Kartentitel auf dem iPhone.' },
    { type: 'besser', text: 'Barrierefreiheit: bessere Kontraste, Dialoge halten den Fokus, Reiter mit Pfeiltasten bedienbar, Kurschart und Orderticket mit Textbeschreibung für Bildschirmleser, keine Dauer-Ansagen sich ständig ändernder Zahlen.' },
    { type: 'besser', text: 'Die Teilen-Karte des Saisonrückblicks zeigt jetzt den Erzähltext.' },
    { type: 'besser', text: 'Balancing: Bonitätsnoten rutschen nicht mehr schleichend nach unten (Altkredite behalten ihren Zins, Firmen tilgen aus dem freien Cashflow, schwache Firmen kürzen die Dividende). Aktien entwickeln sich unterschiedlicher, Splits kommen nach starken Kursanstiegen vor, Zahlungsausfälle selten und vor allem in Rezessionen.' },
  ] },
  { version: '0.51.0', date: '2026-12-05', title: 'Einstieg, Trade-Auswertung, Sonderturniere, Benachrichtigungen', items: [
    { type: 'neu', text: 'Geführter Einstieg für neue Spieler: sieben kleine Aufgaben in der ersten Woche (erster Kauf, Limit-Order, Stopp, Streuung, Zeitung, Hauptversammlung, Coach) mit Erklärungen, XP und dem Abzeichen „Gut gestartet“. Überspringbar.' },
    { type: 'neu', text: 'Auswertung deiner Trades im Depot: Trefferquote, Haltedauer, Ergebnis je Branche und Produktart, beste und schlechteste Entscheidung, Gebührenanteil und Verhaltensmuster (z. B. Gewinne zu früh mitgenommen, Verluste laufen gelassen). Der Coach erklärt sie auf Wunsch.' },
    { type: 'neu', text: 'Sonderturniere am Wochenende („Nur Nebenwerte“, „Ohne Hebel“, „Branchen-Duell“) und eine Saisonfinale-Woche mit eigener Wertung – mit neuen Erfolgen und einem Abschnitt in der Zeitung.' },
    { type: 'neu', text: 'Benachrichtigungen selbst einstellen: je Thema (Kursalarme, Firmenmeldungen zum Depot, Interviews, Zeitung, Battles, Clan, Politik, Coach, Erfolge, Freunde) und Weg (App, Posteingang, Push, Taby), mit Ruhezeiten. Interview-Hinweise kommen standardmäßig nur noch bei Bezug zum Rivalen.' },
    { type: 'neu', text: 'Die Börsenzeitung lässt sich jetzt in „Mein Tag“ direkt öffnen und per E-Mail abonnieren (Profil → E-Mail-Benachrichtigungen).' },
    { type: 'neu', text: 'Admin: Probelauf im KI-Leitstand (Vorlage, Rohantwort und geprüfter Text nebeneinander, mit Ablehnungsgrund), Ablehnungsstatistik je Funktion, Ton und Länge je KI-Funktion einstellbar, gerundete Zahlen in Zeitungstexten erlaubt.' },
    { type: 'besser', text: 'Coach-Notizen, Stopp-Erklärungen und Entwürfe im Leitstand überstehen einen Neustart.' },
    { type: 'besser', text: 'Battle-Einladungen: Annehmen und Ablehnen stehen in einer Zeile neben dem Text.' },
  ] },
  { version: '0.50.1', date: '2026-12-05', title: 'Sprachmodell stabiler', items: [
    { type: 'fix', text: 'Denkende Sprachmodelle (z. B. Qwen3) lieferten oft „kein JSON in der Antwort“, weil das Nachdenken das Tokenlimit aufbrauchte. Der Denkmodus wird jetzt abgeschaltet (abschaltbar unter KI-Auswertung), jede Antwort bekommt genug Platz, und JSON wird auch in Codeblöcken, mit Text drumherum, kleinen Formfehlern oder im Denkfeld gefunden.' },
    { type: 'fix', text: 'Unbrauchbare Antworten eines erreichbaren Modells lösen die Sicherung nicht mehr aus – nur echte Ausfälle (keine Verbindung, Zeitüberschreitung, Serverfehler). Der KI-Leitstand zeigt unbrauchbare Antworten getrennt mit dem Anfang der Antwort.' },
    { type: 'fix', text: 'Aktionärsstruktur: Werte laufen nicht mehr über den Rand des Kastens.' },
  ] },
  { version: '0.50.0', date: '2026-12-05', title: 'KI im Spiel: Coach, Zeitung, Interviews und mehr', items: [
    { type: 'neu', text: 'Börsencoach im Depot: Hinweise zu Klumpenrisiko, Branchenballung, Gebühren, Hebelprodukten, Leerverkäufen und fehlenden Stopps, eine Tagesnotiz und Erklärungen auf Abruf – auch „Warum hat mein Stopp ausgelöst?“. Fragen an den Coach sind möglich (nur im Spiel, keine Anlageberatung).' },
    { type: 'neu', text: 'Hilfe-Chat: Fragen zum Spiel werden aus Handbuch, Glossar und Bereichshilfen beantwortet, mit Verweisen auf die passenden Stellen.' },
    { type: 'neu', text: 'Börsenzeitung „Die Schlussglocke“: nach jedem Handelsschluss eine Ausgabe mit Aufmacher, Marktbericht, Gewinnern und Verlierern, Branchen, Firmenmeldungen, Politik, Konjunktur und Kommentar; Archiv der letzten Ausgaben unter Nachrichten → Zeitung.' },
    { type: 'neu', text: 'Firmenmeldungen (Quartalszahlen, Rating, Kapitalmaßnahmen, Fusion, Split, Börsengang, Rückzug …) bekommen einen ausführlicheren Meldungstext.' },
    { type: 'neu', text: 'Saisonrückblick mit persönlichem Erzähltext „Deine Saison in Worten“.' },
    { type: 'neu', text: 'Politik: Rede und Gegenrede zu Gesetzesvorlagen, Regierungserklärungen der Koalition und Aussagen der Spitzenkandidaten im Wahlkampf.' },
    { type: 'neu', text: 'Rivalen geben nach großen Gewinnen oder Verlusten Interviews – zu lesen in der Community („Interviews vom Parkett“) und im Profil des Rivalen.' },
    { type: 'besser', text: 'Alle diese Texte formuliert ein Sprachmodell, wenn eines eingerichtet ist (kleines „KI“-Kürzel). Ohne Modell oder bei einem Ausfall erscheinen sofort regelbasierte Texte – nichts wartet, nichts fehlt. Das Modell schreibt nur Texte und entscheidet nie über Kurse, Aufträge oder Geld.' },
    { type: 'neu', text: 'Admin: neuer KI-Leitstand mit Status der Sicherung, Warteschlange und Budgets je Funktion, Verbindungstest, Tageszusammenfassung und Entwürfen für Durchsagen.' },
    { type: 'fix', text: 'Sehr kleine Anteile in der Aktionärsstruktur werden nicht mehr als 0,0000 % angezeigt.' },
  ] },
  { version: '0.49.0', date: '2026-12-05', title: 'Squeeze-out, Battle-Nachrücker und KI-Grundlage', items: [
    { type: 'neu', text: 'Squeeze-out durch Spieler: Wer nach einem Pflichtangebot genug Aktien im Hauptdepot hält, kann die übrigen Aktionäre gegen eine Abfindung herausdrängen. Die Abfindung ist der höchste Wert aus Angebotspreis, Durchschnittskurs, eigenem höchsten Kaufpreis und letztem Kurs; die Aktie wird danach von der Börse genommen. Neuer Erfolg „Alleineigentümer“.' },
    { type: 'neu', text: 'Battles „3 Aktien“: Wird eine Aktie während des Battles von der Börse genommen, rückt ein vergleichbarer Wert aus Segment und Branche nach; beide Teilnehmer werden benachrichtigt.' },
    { type: 'besser', text: 'Solange eine Abspaltung, Fusion oder ein Split angekündigt ist, kann kein Pflichtangebot starten.' },
    { type: 'neu', text: 'Grundlage für mehr KI im Spiel: Alle Anfragen an das Sprachmodell laufen über eine Warteschlange mit Vorrang, Budgets und einer Sicherung. Ist das Modell nicht erreichbar, schaltet das Spiel automatisch auf Vorlagen um und versucht es später erneut.' },
    { type: 'fix', text: 'Einladungslinks verwenden nur noch die eingestellte Spieladresse; zu große Antworten des Sprachmodells werden abgewiesen.' },
    { type: 'fix', text: 'Abendkurse und die Schutzfrist bei Hebelprodukten überstehen einen Neustart; nach einer Fusion zeigt die Bilanzhistorie die zusammengeführten Werte.' },
    { type: 'besser', text: 'Kleinere Verbesserungen in der App: Datumsangaben im Admin, ruhigere Animationen, bessere Scroll-Darstellung.' },
  ] },
  { version: '0.48.0', date: '2026-12-05', title: 'Prüfung: Hebel-Schutz und Balancing', items: [
    { type: 'fix', text: 'Hebelprodukte ließen sich risikolos ausnutzen, indem man den Kurs der Aktie mit einer eigenen Order kurz verschob. Wer gerade selbst im Basiswert gehandelt hat, bekommt vom Emittenten für eine Weile den ungünstigeren Kurs; außerdem ist das Emissionsvolumen je Basiswert an die Markttiefe gekoppelt.' },
    { type: 'fix', text: 'Eindecken eines Leerverkaufs mit anschließendem Kauf wurde doppelt gegen die Kaufkraft gerechnet; nicht mehr gedeckte Orders verfallen jetzt sauber statt im Orderbuch liegen zu bleiben.' },
    { type: 'fix', text: 'Zeichnungen für Börsengänge werden beim Saisonende verworfen und blockieren kein neues Startkapital mehr. Fondsanteile gelöschter Spieler gehen nicht mehr verloren.' },
    { type: 'besser', text: 'Balancing: Analysten-Kursziele verraten den inneren Wert nicht mehr fast eins zu eins und werden gestaffelt revidiert – „unter Kursziel kaufen“ ist keine sichere Masche mehr.' },
    { type: 'besser', text: 'Balancing: Börsengänge kommen seltener, sobald genug Aktien gelistet sind (Markt bleibt um die Zielgröße statt ständig zu wachsen); Aktienrückkäufe sind seltener.' },
    { type: 'besser', text: 'Mehrere Tests laufen jetzt unabhängig vom Zufall stabil.' },
  ] },
  { version: '0.47.0', date: '2026-12-05', title: 'Prüfung: Konzernereignisse und App-Tempo', items: [
    { type: 'fix', text: 'Gerät eine Firma während einer laufenden Fusion, Abspaltung, Hauptversammlung oder eines Übernahmeangebots in die Sanierung, wird die Maßnahme jetzt abgesagt (mit Meldung). Vorher hätte die Verwässerung beim Vollzug falsche Stückzahlen und Preise ergeben.' },
    { type: 'fix', text: 'Wird eine Aktie von der Börse genommen, werden angekündigte Splits, Abspaltungen und Fusionen sofort abgesagt und aus dem Kalender genommen.' },
    { type: 'besser', text: 'Bei einer Abspaltung wird der Kursverlauf der Mutter rückwirkend bereinigt – kein künstlicher Kurssturz im Chart; ebenso Kursziele, Analysen und Pflichtangebotspreise.' },
    { type: 'fix', text: 'Battles mit drei Aktien: Nach einer Fusion ersetzt der Käufer das Ziel, nach einer Abspaltung ist die Tochter handelbar.' },
    { type: 'fix', text: 'Stopp- und Ziel-Beine von Orders, die durch Abspaltung, Fusion oder Zusammenlegung gelöscht werden, bleiben nicht mehr liegen.' },
    { type: 'besser', text: 'Die App rechnet auf dem iPhone deutlich weniger: Marktliste, Orderbuch und Charts werden nur aktualisiert, wenn sie zu sehen sind, und bei Kursänderungen nur die Kurszellen ersetzt. Dauer-Animationen laufen sparsamer – spürbar flüssiger und akkuschonender.' },
    { type: 'fix', text: 'Weitere Datumsangaben statt „Tag N“ (Anleiheausfall, Gesetzeswirkung, Zeichnungsfrist, Chart-Tooltip); größere Trefferflächen für Stern und Wert-Chips.' },
  ] },
  { version: '0.46.1', date: '2026-12-04', title: 'Stabilere Tests', items: [
    { type: 'fix', text: 'Interne Tests zum Aktiensplit hängen nicht mehr davon ab, ob eine Stopp- oder Limit-Order im Tagesverlauf ausgeführt wurde.' },
  ] },
  { version: '0.46.0', date: '2026-12-04', title: 'Prüfung: Sicherheit und Handel', items: [
    { type: 'fix', text: 'Mehrere ruhende Kauforders oder Auktionsteilnahmen konnten zusammen über die Kaufkraft hinaus ausgeführt werden (Konto im Minus). Jede Teilausführung prüft jetzt den laufenden Stand.' },
    { type: 'fix', text: 'Fill-or-Kill-Orders werden nicht mehr teilweise ausgeführt, wenn eine Gegenorder beim Ausführen nicht mehr gedeckt ist.' },
    { type: 'fix', text: 'Nach einem Neustart gingen Referenzkurs der Auktion, Leihdaten und Rückrufe verloren; ein Neustart während einer Volatilitätsunterbrechung konnte das Orderbuch bis Handelsschluss blockieren.' },
    { type: 'fix', text: 'Ein Passwortwechsel meldet andere Geräte jetzt sofort ab. Falsche Passwörter sperren nur noch den Zugang von der betreffenden Adresse, nicht das Konto für alle.' },
    { type: 'besser', text: 'Schutz gegen Überlastung: begrenzte Anzahl gleichzeitiger Verbindungen je Adresse; interne Fehlermeldungen und Serverpfade werden nicht mehr angezeigt; Fehler in Nebenaufgaben können den Server nicht mehr beenden.' },
    { type: 'besser', text: 'Der Spieltakt ist rund 40 % schneller (wichtig für den Raspberry Pi).' },
    { type: 'fix', text: 'Battle-Zuschauer werden beim Schließen der Seite abgemeldet; auslaufende Hebelprodukte bleiben nicht mehr ewig im Spielstand.' },
    { type: 'besser', text: 'Die Prüf-Simulation prüft zusätzlich Steuer-Töpfe, Margin, Wertpapierleihe und Hebelprodukte.' },
  ] },
  { version: '0.45.0', date: '2026-12-04', title: 'Abspaltung und Fusion', items: [
    { type: 'neu', text: 'Abspaltung: Ein Konzern bringt eine Sparte als eigene Firma an die Börse. Zum Stichtag bekommen Aktionäre je N alten Aktien eine neue ins Depot, Bruchteile in bar; der Kurs der Mutter sinkt genau um den Wert der Tochter. Der Einstand wird steuerfrei nach Wertverhältnis aufgeteilt.' },
    { type: 'neu', text: 'Fusion per Aktientausch: Ankündigung mit Umtauschverhältnis, dann Hauptversammlung und Kartellprüfung – beide können scheitern. Bei Vollzug werden Aktien des Ziels in Aktien des Käufers getauscht, das Ziel verlässt die Börse.' },
    { type: 'neu', text: 'Auf der Aktienseite zeigt eine Karte laufende Abspaltungen und Fusionen mit Zeitleiste, Verhältnis, Umtauschwert, Spanne zum aktuellen Kurs und deinem Bestand. Marktliste und Kalender kennzeichnen die Termine.' },
    { type: 'besser', text: 'Leerverkäufe werden mit umgestellt, Kursalarme und Merkliste wandern bei einer Fusion zum Käufer, Hebelprodukte und Indizes werden angepasst.' },
    { type: 'besser', text: 'Die Prüf-Simulation deckt jetzt auch Split, Zusammenlegung, Abspaltung und Fusion ab.' },
    { type: 'neu', text: 'Spielleitung: Abspaltung und Fusion von Hand ankündigen, Einstellungen unter „Abspaltung & Fusion“.' },
  ] },
  { version: '0.44.0', date: '2026-12-04', title: 'Aktiensplit, Firmenchronik und Ehemalige Firmen', items: [
    { type: 'neu', text: 'Aktiensplit: Steht eine Aktie längere Zeit sehr hoch, kündigt die Firma einen Split an (2:1 bis 10:1), wirksam zum Handelsbeginn. Unter 1 € gibt es Zusammenlegungen; Bruchteile werden in bar ausgeglichen.' },
    { type: 'neu', text: 'Beim Split werden Bestände, Einstandskurse, offene und bedingte Orders, Kursalarme, Hebelprodukte, Indizes, ETFs und der ganze Kursverlauf automatisch umgerechnet. Der Depotwert bleibt gleich, das Journal zeigt „Aktiensplit 4:1“.' },
    { type: 'neu', text: 'Firmenchronik auf der Aktienseite: Zeitleiste mit Börsengang, Kapitalmaßnahmen, Ratingwechseln, Insolvenz, Sanierung, Übernahmeangeboten, Hauptversammlungen, Splits und Rückzug.' },
    { type: 'neu', text: 'Neuer Bereich „Ehemalige Firmen“ unter Nachrichten: alle von der Börse genommenen Firmen mit Grund, Datum, Abfindung, letztem Kurs und Chronik.' },
    { type: 'fix', text: 'Zuteilungen aus Börsengängen stehen jetzt im Journal und mindern über die Gebühr die Steuer.' },
    { type: 'fix', text: 'Stopp- und Gewinnmitnahme-Beine einer gelöschten Order bleiben nicht mehr verwaist liegen; eine entfallene bedingte Order taucht nach einem Neustart nicht wieder auf.' },
    { type: 'fix', text: 'Börsenneulinge erscheinen sofort im richtigen Index-Segment, nicht erst nach einem Neustart. Verlaufslisten werden beim Neustart nicht mehr gekürzt.' },
    { type: 'besser', text: 'Neue Prüf-Simulation spielt viele Handelstage mit allen Ereignissen und Neustarts durch und prüft, dass kein Geld und keine Aktie verloren geht.' },
    { type: 'neu', text: 'Spielleitung: Split von Hand auslösen, Einstellungen unter „Aktiensplit“.' },
  ] },
  { version: '0.43.0', date: '2026-12-04', title: 'Erfolge rund ums Firmenleben und Datenpflege', items: [
    { type: 'neu', text: 'Zwölf neue Erfolge im Abschnitt „Firmenleben“: zum Beispiel für Zuteilungen bei Börsengängen, einen Börsenneuling mit +50 %, eine Abfindung beim Rückzug von der Börse, den rechtzeitigen Ausstieg vor einer Insolvenz („Rettungsboot“) oder einen Leerverkauf auf eine Pleitefirma („Pleitegeier“).' },
    { type: 'neu', text: 'Datenpflege für lange Laufzeiten: Nachts bei geschlossener Börse werden alte Tagesbalken zu Wochenbalken verdichtet, der Verlauf eingestellter Firmen ausgedünnt, alte Protokolle aufgeräumt und die Datenbankdatei verkleinert. Spieler-Journale, Steuer, Ranglisten und Erfolge bleiben immer erhalten.' },
    { type: 'besser', text: 'Beim Speichern werden unveränderte Spielstandsteile übersprungen – deutlich weniger Schreiblast auf der SD-Karte.' },
    { type: 'neu', text: 'Spielleitung: Übersicht der Datenbankgröße mit den größten Tabellen, letzter Wartungslauf, Knopf „Wartung jetzt“ und Einstellungen unter „Datenpflege“.' },
  ] },
  { version: '0.42.0', date: '2026-12-04', title: 'Saisonrückblick', items: [
    { type: 'neu', text: 'Saisonrückblick: Zum Saisonende bekommt jeder Spieler eine persönliche Karte mit Rendite gegen den WIBO-10, Endplatz, Ranglistenverlauf, bestem Trade, größtem Fehlgriff, meistgehandelter Aktie und Erfolgen der Saison.' },
    { type: 'neu', text: 'Je nach Spielweise vergibt der Rückblick bis zu drei Titel, etwa „Ruhige Hand“, „Daytrader“ oder „Dividendenjäger“.' },
    { type: 'neu', text: 'Vergangene Saisons bleiben abrufbar; die laufende Saison lässt sich als Zwischenstand ansehen. Erreichbar über Depot, Kontomenü und Fortschritt.' },
    { type: 'neu', text: 'Mit „Als Bild speichern“ lässt sich die Karte als Bild herunterladen und teilen.' },
  ] },
  { version: '0.41.0', date: '2026-12-04', title: 'Logo-Pool für neue Firmen und Rückzug von der Börse', items: [
    { type: 'neu', text: 'Börsenneulinge bekommen ein eigenes Logo aus einem Pool von 105 Bildmarken, sieben je Branche. Jede Marke gehört immer nur einer aktiven Firma.' },
    { type: 'neu', text: 'Rückzug von der Börse: Nach einer Insolvenz ohne Sanierung oder nach einer Übernahme mit sehr hoher Annahmequote (Squeeze-out) wird eine Aktie eingestellt. Alle Positionen werden automatisch glattgestellt, Orders, Kursalarme und Merklisten bereinigt, Hebelprodukte abgerechnet.' },
    { type: 'neu', text: 'Im Index rückt für eine eingestellte Aktie ein Nachfolger nach, ohne dass der Indexstand springt; ETFs werden angepasst.' },
    { type: 'neu', text: 'Alte Links auf eingestellte Aktien zeigen einen Hinweis mit Datum, Grund und Abfindung. Das Journal führt die Buchung unter „Börsenrückzug“.' },
    { type: 'besser', text: 'Das Logo einer eingestellten Firma wird erst nach einer Saison neu vergeben. Ist der Pool einer Branche leer, entsteht ein Logo mit Branchensymbol in der Branchenfarbe.' },
    { type: 'besser', text: 'Sind nach Rückzügen weniger Aktien gelistet als vorgesehen, kommen Börsengänge häufiger.' },
    { type: 'neu', text: 'Spielleitung: Übersicht aller Logos (frei, vergeben, gesperrt) mit Umweisen, Aktie manuell von der Börse nehmen, neue Einstellungen „Börsenrückzug“.' },
  ] },
  {
    version: '0.40.0', date: '2026-12-04', title: 'Politik, Diagramme und Nachrichten aufgehübscht',
    items: [
      { type: 'besser', text: 'Gesetzgebung: Die Etappen (Lesung, Ausschuss, Abstimmung, Länderkammer, Gericht) als Stepper mit Symbolen – erledigt grün, aktuell gold und pulsierend, kommend gestrichelt.' },
      { type: 'neu', text: 'Parteiwappen in Parteifarbe mit Kürzel – in Sitzverteilung, Koalition, Kabinett, Stimmzettel, Wahlergebnis, Umfragen und Parteientabelle.' },
      { type: 'besser', text: '„Wer gewinnt, wer verliert?“ zeigt Branchen mit eigenem Symbol und farbigem Balken statt reiner Text-Chips.' },
      { type: 'besser', text: 'Verlaufsdiagramme mit farbiger Fläche unter der Linie und markiertem aktuellen Wert (Konsumklima, Schulden, Defizit, Einkaufsmanagerindex, Strompreis, Rating- und Verschuldungsverlauf).' },
      { type: 'besser', text: 'Nachrichten: Stimmungsstreifen links (grün, rot, grau), Rubrik mit farbigem Symbol (z. B. Politik, Zentralbank, Konjunktur, Energie, Unternehmen), betroffene Werte als Logo-Chips, Eilmeldungen golden hervorgehoben. Ereignisse mit farbigen Symbolen je Art.' },
    ],
  },
  {
    version: '0.39.0', date: '2026-12-04', title: 'Termine als Kalenderblätter, farbige Meldungen, Ausführung mit Logo',
    items: [
      { type: 'besser', text: 'Termine & Briefing: Jeder Tag als Kalenderblatt (Wochentag, Tageszahl, Monat), Termine mit Uhrzeit, farbigem Chip je Art und Firmenlogo bei Quartalszahlen; „Heute“ und „Morgen“ hervorgehoben. Kartenköpfe mit kleinen Abzeichen.' },
      { type: 'besser', text: 'Posteingang und Meldungen: runde, farbige Abzeichen je Art – Aufgabe, Spielernachricht, Warnung, Aufsicht, Kursalarm, Dividende, Battle, Clan, System – in Liste, Lesebereich, Vorschau und Einblendungen.' },
      { type: 'neu', text: 'Kursalarme erscheinen jetzt auch als Einblendung im Spiel (Logo mit Glocke), nicht nur als Browser-Benachrichtigung.' },
      { type: 'neu', text: 'Ausgeführte Orders melden sich mit Firmenlogo: „10 × NVLT gekauft zu 144,97 €“ (verkauft, eingedeckt, leer verkauft), grün oder rot getönt, mit Funken – bei Gewinn mit Münzen. Teilausführungen werden zusammengefasst.' },
      { type: 'besser', text: 'Der Kaufen-/Verkaufen-Knopf bestätigt das Absenden mit einem gezeichneten Haken.' },
    ],
  },
  {
    version: '0.38.0', date: '2026-12-04', title: 'Depot, Aufgaben und Ranglisten in neuem Look',
    items: [
      { type: 'besser', text: 'Depot: großer Depotwert mit Rendite- und Tages-Chip, Wertverlauf als Fläche und ein Ring mit der Aufteilung (Bargeld, Aktien, ETFs, Anleihen, Rohstoffe, Devisen, Krypto, Hebelprodukte, Short, Fondsanteile).' },
      { type: 'besser', text: 'Depot: Kennzahlen als Kacheln mit Symbol, Rang mit Pokal, Margin-Auslastung als Ampel-Balken; Positionen mit Gewinn/Verlust-Balken und Depotanteil, auf dem Handy als Karten.' },
      { type: 'besser', text: 'Aufgaben: Level als Fortschrittsring, jede Aufgabe mit eigenem Bild, Erfahrungspunkte als Chip, farbige Fortschrittsbalken und ein Funkeln beim Erledigen.' },
      { type: 'neu', text: 'Ranglisten mit Siegerpodest für die ersten drei (Krone, Gold-, Silber- und Bronzemedaille).' },
      { type: 'neu', text: 'Spieler-Avatare: jede Spielerin und jeder Spieler bekommt eine eigene farbige Plakette mit Initialen – in Ranglisten, Liga, Freundesliste, Profil, Kommentaren, Nachrichten, Battles und Clans.' },
      { type: 'besser', text: 'Die Hinweise zu Abendhandel, Wochenendhandel, geschlossener Börse und Vorbörse sind jetzt ein schmales Band mit Bild: eine Zeile, aufklappbar für Details und bis zur nächsten Phase ausblendbar.' },
    ],
  },
  {
    version: '0.37.1', date: '2026-12-04', title: 'Datum statt Handelstag – überall',
    items: [
      { type: 'fix', text: 'Diagramme und Listen zeigen das Datum statt „Tag 123“: Bilanz- und Ratinghistorie, Ratingwechsel, Konjunktur (Einkaufsmanagerindex), Umfragen, Konsumklima, Staatsschulden und Defizit, Analystenstimmung, Unternehmensereignisse, ETF-Ausschüttungen, Kursursachen und Orderfluss.' },
      { type: 'besser', text: 'Termine in der Zukunft ebenfalls als Datum: Fälligkeit von Optionsscheinen und Turbos, Inkrafttreten von Gesetzen, Streikende.' },
      { type: 'besser', text: 'Oben in der Marktliste steht der Wochentag mit Datum statt „Tag N“; die letzte Achsenbeschriftung heißt „Heute“, beim Antippen erscheinen Wochentag und Datum.' },
      { type: 'besser', text: 'Im Turbo-Modus, in dem viele Handelstage an einem Kalendertag liegen, bleibt es bei Handelstagen.' },
    ],
  },
  {
    version: '0.37.0', date: '2026-12-04', title: 'Markt & Handel aufgehübscht',
    items: [
      { type: 'besser', text: 'Firmenlogos mit Glanz: Farbverlauf auf der Platte, Glanzlicht und leichter Schatten unter der Bildmarke – überall in Listen, Depot und Nachrichten.' },
      { type: 'besser', text: 'Große Logos (Aktienseite, Firmenprofile) als 3D-Kachel mit dunkler Unterkante; ab und zu läuft ein Lichtstreifen darüber.' },
      { type: 'neu', text: 'Index-Kacheln im Markt zeigen den Tagesverlauf als kleine Grafik ab dem Vortagesschluss – grün bei Plus, rot bei Minus; läuft auch im Abend- und Wochenendhandel mit.' },
      { type: 'besser', text: '„Merken“ und „Kursalarm“ mit farbigem Stern und farbiger Glocke; gemerkte Werte leuchten golden, aktive Kursalarme orange.' },
    ],
  },
  {
    version: '0.36.1', date: '2026-12-04', title: 'Index-Verlauf mit Datum und aktuellem Stand',
    items: [
      { type: 'fix', text: 'Der Verlauf der Aktienindizes zeigt auf der Zeitachse jetzt Datumsangaben statt fortlaufender Handelstage („Tag 1 … Tag 254“); im Turbo-Modus bleiben Handelstage.' },
      { type: 'besser', text: 'Der aktuelle Indexstand ist am rechten Ende als Punkt mit Wert markiert, der laufende Handelstag ist als „Heute“ beschriftet und bewegt sich live mit.' },
      { type: 'fix', text: 'Die letzte Beschriftung der Zeitachse wird nicht mehr am Rand abgeschnitten (betrifft alle Liniendiagramme).' },
      { type: 'besser', text: 'Beim Antippen des Verlaufs erscheinen Wochentag und Datum; auch „Letzte Wechsel“ nennt das Datum.' },
    ],
  },
  {
    version: '0.36.0', date: '2026-12-04', title: 'Bilder vom ersten Besuch bis zur Hilfe',
    items: [
      { type: 'besser', text: 'Die Startseite zeigt ihre drei Stärken mit eigenen Bildern (Kerzenchart, Parlament, Pokal), die Anmeldung einen Aktenkoffer, Begrüßung und Einladung haben ein Bild, und der erste Schritt der Einführung zeigt den Doktorhut.' },
      { type: 'besser', text: '„Was ist neu?“ funkelt, „Fehler melden“ zeigt den Käfer, die Bot-Abfrage einen winkenden Roboter, eine getrennte Verbindung einen Stecker mit Funken und die Wartung ein Zahnrad.' },
      { type: 'besser', text: 'Am breiten Bildschirm hat die obere Navigation kleine Bilder, die sich beim Darüberfahren bewegen. Im Handbuch sind die Kapitel-Symbole farbig, im Posteingang die Ordner.' },
    ],
  },
  {
    version: '0.35.0', date: '2026-12-04', title: 'Bilder für leere Bereiche und Seitenköpfe',
    items: [
      { type: 'besser', text: 'Leere Bereiche zeigen statt „Keine.“ ein passendes Bild mit kurzem Hinweis und – wo sinnvoll – einem Knopf: leerer Aktenkoffer im Depot, Schwerter bei den Battles, Sprechblasen bei den Nachrichten, Wahlurne bei Hauptversammlungen und Vorlagen, Rakete bei Börsengängen, Pokal bei Turnieren und Ranglisten, Glocke bei den Kursalarmen und mehr.' },
      { type: 'besser', text: 'Im Posteingang hat jeder leere Ordner sein eigenes Bild („Alles gelesen“ funkelt), bei „Mein Tag“ dampft eine Kaffeetasse, wenn alles erledigt ist.' },
      { type: 'besser', text: 'Depot, Termine, Politik, Battles, Clans, Aufgaben & Ligen, Community, Nachrichten und Handbuch beginnen mit einem farbigen Seitenkopf mit Bild und einem Satz, worum es dort geht. Markt und Handeln bleiben bewusst schlicht.' },
    ],
  },
  {
    version: '0.34.0', date: '2026-12-04', title: 'Erfolge werden gefeiert',
    items: [
      { type: 'neu', text: 'Große Momente bekommen eine eigene Feier-Karte mit Bild und Effekt: Level-Aufstieg (Stern mit Funkenregen), freigeschaltete Erfolge (Medaille mit Konfetti), gewonnene Battles (Pokal und Konfetti), der Start einer neuen Saison und das Ende der Einführung.' },
      { type: 'neu', text: 'Auch Niederlagen sind freundlicher: Ein verlorenes Battle zeigt eine Wolke, hinter der schon die Sonne hervorkommt – mit Knopf zur Revanche. Erfolge, die eher Lehrgeld sind (z. B. Margin Call), kommen ohne Konfetti.' },
      { type: 'neu', text: 'Kleine Momente: Erledigte Aufgaben funkeln, Dividenden lassen Münzen springen, eine Zuteilung beim Börsengang startet mit einer Rakete.' },
      { type: 'besser', text: 'Der Saisonrückblick zeigt einen Pokal, meldet Auf- oder Abstieg deutlich und feiert eine gute Saison mit Konfetti.' },
      { type: 'besser', text: 'Erfolge erscheinen als farbige Medaillen (noch gesperrte grau), die Ligastufen Bronze bis Diamant in ihren Metallfarben – die eigene Liga glänzt.' },
      { type: 'besser', text: 'Feier-Karten schließen sich nach ein paar Sekunden selbst, kommen nacheinander statt übereinander und bleiben bei „Bewegung reduzieren“ ohne Effekte.' },
    ],
  },
  {
    version: '0.33.0', date: '2026-12-04', title: 'Neue Bild-Icons im Menü',
    items: [
      { type: 'besser', text: 'Das Menü „Mehr“ hat neue, farbige Bild-Icons mit kleinen Animationen: der Kalender mit laufender Uhr, das Parlament mit wehender Fahne, klirrende Schwerter, ein glänzendes Clan-Wappen, ein Pokal mit Konfetti, Freunde beim Chatten, eine Zeitung mit wachsender Kurve, ein Buch, das umblättert, ein Brief, der in den Posteingang fällt, und mehr.' },
      { type: 'besser', text: 'Jede Kachel hat ihre eigene Farbe und eine kurze Beschreibung, was dich dort erwartet. Die Kacheln erscheinen mit einer kleinen Einblendung, am Rechner heben sie sich beim Darüberfahren an.' },
      { type: 'besser', text: 'Die untere Leiste am Telefon zeigt den aktiven Bereich jetzt mit einer farbigen Markierung und einem kleinen Sprung des Symbols.' },
      { type: 'besser', text: 'Ist auf deinem Gerät „Bewegung reduzieren“ eingeschaltet, bleiben alle Bilder ruhig.' },
    ],
  },
  {
    version: '0.32.0', date: '2026-12-04', title: 'Nachrichten zwischen Spielern',
    items: [
      { type: 'neu', text: 'Im Posteingang gibt es den Ordner „Nachrichten“: Unterhaltungen mit anderen Spielern als Verlauf mit Sprechblasen, „Neue Nachricht“ mit Empfänger, Antworten direkt unten im Eingabefeld (Strg/Cmd+Enter sendet). Neue Nachrichten kommen sofort an – mit Hinweis, Zahl an der Glocke und im Ordner.' },
      { type: 'neu', text: 'Im Profil eines Spielers gibt es den Knopf „Nachricht schreiben“. Geht das nicht, steht dort warum und wie es klappt.' },
      { type: 'neu', text: 'Wer darf dir schreiben? Einstellbar unter Profil → Einstellungen: Alle Spieler, Nur Freunde & Clan (Voreinstellung: wer dir folgt oder in deinem Clan ist) oder Niemand. Auf Unterhaltungen, die du selbst begonnen hast, kann dein Gegenüber immer antworten.' },
      { type: 'neu', text: 'Unterhaltungen lassen sich markieren, archivieren, löschen (nur bei dir) und durchsuchen. Spieler kannst du blockieren und einzelne Nachrichten melden – ein Admin prüft sie, kann sie entfernen und den Absender für 24 Stunden stummschalten.' },
      { type: 'neu', text: 'Bist du offline, kann dich eine E-Mail über neue Nachrichten informieren (abschaltbar unter Benachrichtigungen).' },
      { type: 'besser', text: 'Schutz vor Spam: Links sind in Nachrichten nicht erlaubt, und es gibt Obergrenzen für neue Unterhaltungen und Nachrichten pro Tag.' },
    ],
  },
  {
    version: '0.31.0', date: '2026-12-04', title: 'Posteingang wie ein Mailprogramm',
    items: [
      { type: 'neu', text: 'Der Posteingang ist jetzt eine eigene Seite mit Ordnern: Alle, Ungelesen, Markiert, Markt & Kursalarme, Orders & Depot, Unternehmen, Politik, Battles & Soziales, Fortschritt, System und Archiv – jeweils mit Zahl der ungelesenen Meldungen. Die Glocke führt direkt dorthin.' },
      { type: 'neu', text: 'Am großen Bildschirm drei Spalten: Ordner, kompakte Liste (nach Tagen gruppiert: Heute, Gestern, Diese Woche, Älter) und eine Lesespalte mit passenden Knöpfen – z. B. „Zu WIBC“ und „Kursalarme WIBC“ bei einem Kursalarm. Am Telefon wischst du durch die Ordner, eine Meldung öffnet sich mit „Zurück“.' },
      { type: 'neu', text: 'Markieren mit Stern (markierte Meldungen werden nie automatisch gelöscht), Archivieren, Löschen, als ungelesen markieren, „Alle gelesen“ je Ordner, Mehrfachauswahl und Suche über alle Ordner.' },
      { type: 'neu', text: 'Tastaturkürzel am Rechner: j/k blättern, e archivieren, s markieren, u ungelesen, x auswählen, # löschen, / suchen, Esc zurück.' },
      { type: 'besser', text: 'Weniger Lärm: Mehrere erledigte Aufgaben eines Tages erscheinen als eine Zeile mit Summe („3 Aufgaben erledigt (+85 XP)“), ebenso mehrere Kursalarme zum selben Wert – aufklappbar. Der Posteingang behält jetzt bis zu 200 Meldungen.' },
    ],
  },
  {
    version: '0.30.8', date: '2026-12-04', title: 'Stabilere Prüfungen',
    items: [
      { type: 'fix', text: 'Eine automatische Prüfung der Bilanz-Historie schlug gelegentlich fehl, wenn am Tag der Quartalszahlen zusätzlich eine Kapitalmaßnahme das Rating änderte. Am Spiel ändert sich nichts.' },
    ],
  },
  {
    version: '0.30.7', date: '2026-12-04', title: 'Depot merkt sich die Auswahl',
    items: [
      { type: 'besser', text: 'Das Depot öffnet sich mit der zuletzt gewählten Ansicht (Hauptdepot, Battle-Depot oder Fonds) – auch nach dem Neuladen. Ist das gewählte Depot gerade nicht da, siehst du das Hauptdepot; deine Wahl bleibt trotzdem gespeichert.' },
    ],
  },
  {
    version: '0.30.6', date: '2026-12-04', title: 'Aktienseite merkt sich den Tab',
    items: [
      { type: 'besser', text: 'Die Aktienseite öffnet sich mit dem Tab, den du zuletzt gewählt hast (Unternehmen, Leihe & Orderfluss, Aktionäre, Nachrichten, Analysen & Kommentare oder Hebelprodukte) – auch nach dem Neuladen und bei jedem anderen Wert.' },
      { type: 'fix', text: 'Konnten die Analysen bei Verbindungsproblemen nicht geladen werden, versuchte der Tab es pausenlos erneut und die Seite hing. Jetzt erscheint ein Hinweis, und sie werden nachgeladen, sobald die Verbindung steht.' },
    ],
  },
  {
    version: '0.30.5', date: '2026-12-04', title: 'Aufgeklappt bleibt aufgeklappt – auch nach dem Neuladen',
    items: [
      { type: 'besser', text: 'Ob „Warum bewegt sich der Kurs?“ und andere aufklappbare Blöcke offen oder zu sind, merkt sich das Spiel jetzt auch über das Neuladen der Seite hinaus (in diesem Browser).' },
    ],
  },
  {
    version: '0.30.4', date: '2026-12-04', title: 'Aufklappbare Blöcke bleiben, wie du sie gelassen hast',
    items: [
      { type: 'fix', text: '„Warum bewegt sich der Kurs?“ klappte bei jeder Kursänderung wieder auf. Jetzt bleibt ein Block zu oder offen, so wie du ihn eingestellt hast – das gilt für alle aufklappbaren Blöcke, die sich laufend aktualisieren.' },
    ],
  },
  {
    version: '0.30.3', date: '2026-12-04', title: 'Kursalarme bearbeiten',
    items: [
      { type: 'neu', text: 'Aktive Kursalarme lassen sich jetzt ändern: Alarmkurs anpassen oder löschen – direkt im Kursalarm-Dialog auf der Seite eines Werts und unter Termine & Briefing → Dein Plan → „Alarme bearbeiten“.' },
      { type: 'neu', text: 'Jeder Alarm kann eine kurze Notiz bekommen (z. B. „Stop nachziehen“). Sie steht in der Meldung beim Auslösen und, falls verbunden, auch in der Taby-Erinnerung.' },
      { type: 'besser', text: 'Der Dialog zeigt, wie weit der Kurs noch steigen oder fallen muss, und bietet Schnellwahl-Knöpfe (±2, ±5, ±10 %). Dein Plan zeigt den Abstand in Prozent.' },
    ],
  },
  {
    version: '0.30.2', date: '2026-12-04', title: 'Taby: Animationen, Erinnerungen und Notizen im echten Taby-Format',
    items: [
      { type: 'fix', text: 'Die Liste der Taby-Animationen blieb leer, und der Gerätestatus fehlte – Taby verpackt seine Antworten anders als erwartet. Jetzt erscheinen alle Animationen (mit deutschen Namen, wo es passt), passende werden vorgeschlagen (Daumen hoch, Enttäuscht, Pokal), und „Verbindung testen“ zeigt, ob das Taby-Gerät verbunden ist.' },
      { type: 'fix', text: 'Erinnerungen kommen mit Datum, Uhrzeit und Zeitzone so an, wie Taby es verlangt; Kursalarme melden sich sofort (in einer Minute). Animationen werden auf App und Gerät gespielt, Notizen behalten ihre Überschrift.' },
    ],
  },
  {
    version: '0.30.1', date: '2026-12-04', title: 'Taby: Kopplungscode wie im Terminal',
    items: [
      { type: 'besser', text: 'Der Taby-Kopplungscode wird im Profil wieder mit Bindestrich angezeigt (ABCD-EFGH), so wie ihn die Brücke im Terminal zeigt. Ob mit oder ohne Bindestrich eingegeben, spielt keine Rolle.' },
    ],
  },
  {
    version: '0.30.0', date: '2026-12-04', title: 'Taby auf dem Mac anbinden',
    items: [
      { type: 'neu', text: 'Wer auf dem Mac die App Taby nutzt, kann WiBoSim damit verbinden (Profil & Einstellungen → Taby): Kursalarme, Knock-out-Nähe und Margin-Warnungen werden zu Taby-Erinnerungen, Zahlen-Termine, Hauptversammlungen und Fälligkeiten deiner Werte landen als Erinnerung mit Uhrzeit in Taby, ausgeführte Orders, Knock-outs und Aufstiege in der Rangliste spielen eine Animation auf dem Taby-Gerät, und nach Handelsschluss schreibt WiBoSim einmal pro Spieltag eine Notiz ins Börsentagebuch.' },
      { type: 'neu', text: 'Dafür läuft auf dem Mac eine kleine Brücke (Python, ohne Installation), die du direkt vom Spielserver lädst. Dein Taby-Token bleibt im Schlüsselbund des Macs – nie im Spiel oder auf dem Server. Die Brücke antwortet nur der WiBoSim-Seite mit deinem Kopplungscode, und das Spiel darf in Taby nur anlegen und Animationen abspielen, nie löschen, sperren oder den Fokus steuern.' },
      { type: 'besser', text: 'Jede Funktion ist einzeln abschaltbar, die Animationen sind frei zuordenbar. Hinweis: Safari blockiert den Zugriff einer https-Seite auf die Brücke – dort WiBoSim über die Heimnetz-Adresse öffnen oder Chrome/Firefox nutzen.' },
    ],
  },
  {
    version: '0.29.0', date: '2026-12-04', title: 'Energielage: echte Strom- und Gasdaten',
    items: [
      { type: 'neu', text: 'Wiborien hat jetzt eine Energielage: Der Energieindex (100 = jahreszeitlich üblich) richtet sich nach echten, öffentlich verfügbaren Strom- und Gasdaten – Strompreis, Stromverbrauch, Ökostrom-Anteil, Gasverbrauch und Füllstand der Gasspeicher, jeweils verglichen mit derselben Jahreszeit der Vorjahre.' },
      { type: 'neu', text: 'Spürbare Wirkung auf die Kurse: Ist Energie knapp oder teuer, geraten energiehungrige Branchen (etwa Chemie & Rohstoffe) unter Druck, Versorger und Erdgas profitieren – und umgekehrt. Die Wirkung baut sich über Tage auf, ist je Wert begrenzt und läuft wie alles andere über das Orderbuch.' },
      { type: 'neu', text: 'Neuer Reiter Nachrichten → Energie: Index mit Einschätzung, Kennzahlen gegen „üblich“, Strommix der letzten 7 Tage, Strompreis je Tag, Gasverbrauch je Woche und welche Branchen gerade wie betroffen sind. Bei deutlichen Ausschlägen meldet die Netzagentur Wiborien das in den Nachrichten; die Energiekosten fließen auch in die Stimmung der Bevölkerung ein.' },
      { type: 'neu', text: 'Admin: Einstellungen „Energiedaten“ (an/aus, Stärke leicht/spürbar/stark, Abrufintervall, Quellen einzeln, Meldungen) mit Statusanzeige je Quelle und Knopf „Jetzt abrufen“. Fällt eine Quelle aus, gilt der letzte gute Stand weiter.' },
      { type: 'besser', text: 'Hilfe, Glossar („Energieindex“) und Handbuch erklären die Energielage; dort stehen auch die Datenquellen.' },
    ],
  },
  {
    version: '0.28.4', date: '2026-12-04', title: 'Orderticket und Orderbuch bleiben ruhig',
    items: [
      { type: 'fix', text: 'Lag dein Limit nahe am Brief- oder Geldkurs, erschien und verschwand im Orderticket bei jeder Kursbewegung der Hinweis „wartet im Orderbuch“ – Orderbuch und alles darunter hüpften auf und ab. Jetzt steht immer ein Hinweis da (sofort ausgeführt oder wartet im Buch), und Orderticket, Orderbuch und Kopf des Wertpapiers behalten ihre Höhe, solange du beim selben Wert bleibst.' },
    ],
  },
  {
    version: '0.28.3', date: '2026-12-04', title: 'Seiten springen nicht mehr',
    items: [
      { type: 'fix', text: 'Kamen in einem Block weiter oben neue Zeilen hinzu (Umsätze, Nachrichten, Orderbuch, Mein Tag …), rutschte vor allem in Safari auf iPhone und Mac die ganze Seite nach unten – lesen war kaum möglich. Jetzt bleibt die Stelle, die du gerade liest, beim Aktualisieren fest stehen, in allen Browsern gleich.' },
    ],
  },
  {
    version: '0.28.2', date: '2026-12-04', title: 'E-Mails im Börse-Look',
    items: [
      { type: 'besser', text: 'Alle E-Mails von WiBoSim kommen jetzt im Look des Farbschemas „Börse“: Nachtblau mit Lichtschein, App-Signet im Kopf, Lichtkante von Blau nach Grün, abgerundete Kennzahl-Karten und ein blauer Knopf. In Mailprogrammen ohne Verläufe (etwa Outlook) bleibt alles mit festen Farben gut lesbar.' },
      { type: 'fix', text: 'Auf dem Handy liefen in E-Mails Datum und Kopfzeile ineinander, und die untereinander gestapelten Kennzahlen hatten unpassend gerundete Ecken.' },
    ],
  },
  {
    version: '0.28.1', date: '2026-12-04', title: 'Index-Kacheln auf dem iPhone',
    items: [
      { type: 'fix', text: 'Auf dem iPhone überlagerten sich in den Index-Kacheln (WIBO-10, WIBO-Mid …) Punktestand und Tagesänderung. Wird es eng, steht die Änderung jetzt in einer eigenen Zeile darunter.' },
    ],
  },
  {
    version: '0.28.0', date: '2026-12-04', title: 'KI-Agenten anbinden (MCP)',
    items: [
      { type: 'neu', text: 'WiBoSim hat jetzt eine MCP-Schnittstelle: Unter Profil & Einstellungen → KI-Agenten (MCP) erzeugst du einen persönlichen Schlüssel („Nur lesen“ oder „Lesen + Handeln“). Damit kann ein KI-Agent, etwa Claude Code, Kurse, Nachrichten, Unternehmen, Depot, Orders, Termine und Rangliste abfragen und – wenn erlaubt – Orders aufgeben und streichen. Der Befehl zum Einrichten steht zum Kopieren bereit.' },
      { type: 'neu', text: 'Schlüssel werden nur einmal im Klartext angezeigt und nur verschlüsselt gespeichert; höchstens 5 je Spieler, jederzeit widerrufbar. Die Liste zeigt, wann ein Schlüssel zuletzt benutzt wurde und wie viele Aufrufe und Orders er hatte.' },
      { type: 'besser', text: 'Fairness: Wer in der Saison per Agent handelt, trägt in Rangliste und Liga das Kennzeichen „Agent“. Agenten-Orders laufen durch dieselben Regeln wie deine eigenen – Handelszeiten, Preisspanne, Margin, Steuer und Aufsicht – und haben eigene Mengenbegrenzungen.' },
      { type: 'neu', text: 'Admin: Einstellungen „KI-Agenten (MCP)“ (an/aus, Handeln erlaubt, Grenzen je Minute, freigegebene Herkunftsadressen), Übersicht aller aktiven Schlüssel mit Widerruf und Einträge im Audit-Protokoll.' },
    ],
  },
  {
    version: '0.27.2', date: '2026-12-04', title: 'Schönere Scrollbalken',
    items: [
      { type: 'besser', text: 'Scrollbalken sind jetzt schmal, abgerundet und passen zum Farbschema – im Schema „Börse“ mit Blau-Grün-Verlauf – statt der breiten grauen Systembalken (etwa in Safari mit „Rollbalken immer einblenden“).' },
      { type: 'fix', text: 'Ein Turbo-Test schlug selten fehl, wenn der Zufallskurs schon nahe der Knock-out-Schwelle lag.' },
    ],
  },
  {
    version: '0.27.1', date: '2026-12-04', title: 'Neues Farbschema „Börse“ – jetzt Standard',
    items: [
      { type: 'neu', text: 'Farbschema „Börse“ im Look der Startseite: tiefes Nachtblau mit Raster und Lichthöfen, gläserne Kopfzeile und Navigation mit leuchtender Lichtkante, Karten mit Verlauf, Index-Kacheln mit grüner oder roter Lichtkante je nach Richtung, pulsierender Handelsstatus und Knöpfe mit Farbverlauf. „Börse“ ist ab jetzt der Standard für alle, die noch kein Farbschema gewählt haben. Wer lieber Hell, Dunkel oder System möchte, wechselt über den Farbschema-Knopf oben (System → Hell → Dunkel → Börse) oder unter Profil & Einstellungen → Darstellung; die Wahl bleibt gespeichert.' },
      { type: 'fix', text: 'Ein Steuertest schlug wegen einer Cent-Rundung bei Teilausführungen gelegentlich fehl.' },
      { type: 'besser', text: 'Auf dem Handy mit weniger Unschärfe, damit es flüssig bleibt; bei „Bewegung reduzieren“ pulsiert nichts, bei „Transparenz reduzieren“ sind Kopfzeile und Navigation deckend.' },
    ],
  },
  {
    version: '0.27.0', date: '2026-12-04', title: 'Abgeltungsteuer, ETFs und Meldeschwellen',
    items: [
      { type: 'neu', text: 'Abgeltungsteuer: 25 % plus Solidaritätszuschlag (26,375 %) auf realisierte Gewinne, Dividenden, Kupons und Hebelprodukte – direkt beim Verkauf einbehalten, wie bei einer Bank. Mit Sparerpauschbetrag (1.000 € je Saison), Aktien-Verlusttopf und allgemeinem Verlusttopf; spätere Verluste in der Saison bringen eine Erstattung. Im Depot zeigt eine Steuerkarte alles auf einen Blick, das Orderticket sagt vorher „Verkauf löst ca. … € Steuer aus“. Battle-Depots bleiben steuerfrei. Der Admin kann die Steuer abschalten; neu eingeschaltet gilt sie ab der nächsten Saison.' },
      { type: 'neu', text: 'Acht ETFs des fiktiven Anbieters WiboInvest: auf WIBO-10, WIBO-Mid, WIBO-Small und WIBO-All-Share sowie auf Technologie, Banken, Energie und Gesundheit. Gehandelt wie Aktien, Market Maker halten den Kurs nahe am Inventarwert (NAV). Mit laufenden Kosten (0,10–0,45 % im Jahr), vierteljährlicher Ausschüttung und 30 % Teilfreistellung bei der Steuer. Eigener Filter in der Marktliste und eine Detailseite mit allen Bestandteilen und Gewichten.' },
      { type: 'neu', text: 'Meldeschwellen: Wer 3, 5, 10, 15, 20, 25, 30, 50 oder 75 % einer Firma über- oder unterschreitet, erscheint mit Namen als Stimmrechtsmitteilung in den Nachrichten – Spieler, Clan-Fonds und Rivalen. Ab 30 % muss ein Pflichtangebot an alle übrigen Aktionäre folgen (Mindestpreis aus höchstem eigenen Kaufpreis und Durchschnittskurs); andere Spieler können andienen. Die Order dafür braucht eine Bestätigung und genug Geld, der Gegenwert wird reserviert.' },
      { type: 'neu', text: 'Neuer Reiter „Aktionäre“ auf jeder Aktienseite: Großaktionäre ab 3 %, Streubesitz, Anteil aller Spieler und dein eigener Anteil mit der nächsten Schwelle. Neues Handbuchkapitel „Steuer, ETFs & Großaktionäre“ und passende Glossarbegriffe.' },
      { type: 'besser', text: 'Bestehende Spielstände bekommen die ETFs beim nächsten Start (Kursverlauf ab dann; nach „Börse neu aufsetzen“ mit einem Jahr Historie). Die Steuer greift in einer laufenden Saison nur, wenn darin noch niemand gehandelt hat – sonst ab der nächsten Saison.' },
    ],
  },
  {
    version: '0.26.3', date: '2026-12-04', title: 'Kein automatisches Update während des Neuaufsetzens',
    items: [
      { type: 'fix', text: 'Das automatische Update auf dem Server wartet jetzt, solange „Börse neu aufsetzen“ läuft – während der Simulation, solange die Vorschau auf eine Entscheidung wartet und während der Übernahme. Vorher konnte ein Update mitten hinein den Server neu starten und die Simulation abbrechen.' },
      { type: 'besser', text: 'Updates lassen sich auf dem Server auch von Hand anhalten: Datei .autoupdate-pause im Projektordner anlegen, zum Fortsetzen wieder löschen.' },
    ],
  },
  {
    version: '0.26.2', date: '2026-12-04', title: 'Kein Handelsstopp während der Vorjahres-Vorschau',
    items: [
      { type: 'fix', text: 'Beim Neuaufsetzen der Börse blieb der Handel pausiert, solange die Vorschau auf eine Entscheidung wartete – bis zu einer Stunde. Jetzt läuft das Spiel während Rechnung und Vorschau normal weiter; der Wartungshinweis erscheint nur noch für die wenigen Sekunden der Übernahme.' },
    ],
  },
  {
    version: '0.26.1', date: '2026-12-04', title: 'Abmelden mit einem Klick',
    items: [
      { type: 'besser', text: 'Ein Klick auf deinen Namen oben rechts öffnet jetzt ein Kontomenü mit „Profil & Einstellungen“, „Abmelden“ und – für Admins – dem Admin-Bereich. Bisher war Abmelden nur ganz unten im Profil-Fenster zu finden.' },
      { type: 'besser', text: 'Auf dem Handy gibt es unter „Mehr“ eine eigene Kachel „Abmelden“, und im Admin-Bereich steht oben ein Abmelden-Knopf.' },
    ],
  },
  {
    version: '0.26.0', date: '2026-12-04', title: 'Börse neu aufsetzen – mit einem simulierten Vorjahr',
    items: [
      { type: 'neu', text: 'Im Admin-Menü (Spielsteuerung → Neu aufsetzen) lässt sich die Börse komplett neu starten – mit Vorgeschichte: Das letzte Jahr wird auf den echten Börsentagen samt Feiertagen im Zeitraffer durchgerechnet, mit Konjunktur, Zentralbank, Quartalszahlen, Dividenden, Hauptversammlungen, Börsengängen, Gesetzen und einer Wahl. Danach haben alle Aktien, Indizes, Bilanzen und Ratings von Anfang an ein Jahr Historie, und die Charts 1T bis Max zeigen echten Verlauf.' },
      { type: 'neu', text: 'Vorschau vor dem Übernehmen: Jahresverlauf aller vier Indizes, Hoch und Tief, Zinsschritte, Gewinner und Verlierer sowie die wichtigsten Ereignisse. Mit „Neu würfeln“ gibt es ein anderes Jahr; wählbar ist die Stimmung: gemischt, ruhig, Boom oder Krisenjahr. Die Rechnung läuft neben dem Spiel, ohne es zu bremsen.' },
      { type: 'neu', text: 'Beim Übernehmen bleiben Konten, Freunde, Erfahrungspunkte, Erfolge, Clans und Einladungen erhalten. Depots, Orders, Hebelprodukte und Battles starten in einer neuen Saison mit dem Startkapital. In den Nachrichten steht ein Rückblick auf das Börsenjahr.' },
      { type: 'neu', text: 'Sicherheit: Vor dem Neuaufsetzen wird automatisch eine Sicherung angelegt. Sicherungen lassen sich jetzt unter „Protokoll & Sicherungen“ herunterladen und wiederherstellen (mit Bestätigung). Während der Übernahme pausiert der Handel mit einem Hinweis für alle Spieler.' },
      { type: 'fix', text: 'Auf dem Handy überlagerten sich im Kopf der Aktienseite Kürzel, Merken- und Kursalarm-Knopf; der Firmenname war nicht zu sehen.' },
    ],
  },
  {
    version: '0.25.2', date: '2026-12-04', title: 'Historie für Bilanz & Bonität',
    items: [
      { type: 'neu', text: 'Unter „Bilanz & Bonität“ lässt sich jetzt eine Historie aufklappen: der Ratingverlauf als Stufenlinie mit Investment-Grade-Grenze und markierten Hoch- und Herabstufungen, dazu der Verlauf der Verschuldung (Nettoschulden/EBITDA, bei Banken die Eigenkapitalquote).' },
      { type: 'neu', text: 'Tabelle der letzten bis zu 12 Bilanzstichtage: Rating mit Ausblick, Verschuldung, Zinsdeckung, Nettoschulden, Buchwert und Gewinn je Aktie samt Überraschung – jeweils mit der Veränderung zum Vorquartal, grün für besser, rot für schlechter. Bei Banken stehen Eigenkapitalquote, Eigenkapitalrendite und Eigenkapital.' },
      { type: 'neu', text: 'Liste aller Ratingwechsel mit Anlass, Kennzahlen-Begründung und Ausblick, inklusive Verlust oder Rückkehr ins Investment Grade. Dieselbe Historie steht auch im Detail jeder Unternehmensanleihe.' },
      { type: 'besser', text: 'Bestehende Spielstände bekommen die Historie automatisch; für bereits gespielte Quartale sind Gewinn und Rating rekonstruiert, Bilanzwerte gibt es ab dem nächsten Quartal.' },
      { type: 'fix', text: 'Nach dem 12. Quartal hieß jedes neue Quartal gleich („Q1/4“) – die Zählung läuft jetzt richtig weiter.' },
    ],
  },
  {
    version: '0.25.1', date: '2026-12-04', title: 'Neue Startseite für Besucher',
    items: [
      { type: 'neu', text: 'Wer nicht angemeldet ist, landet auf einer eigenen Startseite im Börsenlook: laufende Kerzencharts im Hintergrund, die vier Indizes mit Verlauf, die aktuelle Handelsphase, wie viele gerade online sind, und unten ein Laufband mit Kursen und Nachrichten – alles live aus dem laufenden Spiel.' },
      { type: 'neu', text: 'Registrieren und Anmelden direkt auf der Startseite, ohne extra Fenster: umschalten mit einem Klick, Fehler erscheinen gleich am Formular. Nach dem Registrieren startet wie gewohnt die Einführungstour.' },
      { type: 'neu', text: '„Erst mal nur zuschauen“ blendet die Startseite für diese Browsersitzung aus, damit man sich Markt und Nachrichten ohne Konto ansehen kann. Nach dem Abmelden erscheint sie wieder, dann direkt im Anmeldemodus.' },
      { type: 'besser', text: 'Einladungslinks öffnen die Startseite mit Willkommenskarte und bereits eingetragenem Code.' },
    ],
  },
  {
    version: '0.25.0', date: '2026-12-04', title: '60 Aktien, drei Segmente, neue Indizes',
    items: [
      { type: 'neu', text: '37 neue (fiktive) Firmen: Die Börse hat jetzt 60 Aktien – 10 im Leitindex, 20 Mid Caps und 30 Small Caps. Dazu sieben neue Branchen: Immobilien, Versorger, Telekommunikation, Logistik & Transport, Medien & Unterhaltung, Chemie & Rohstoffe und Gesundheit.' },
      { type: 'neu', text: 'Neue Indizes WIBO-Mid, WIBO-Small und WIBO-All-Share neben dem WIBO-10, nach Börsenwert gewichtet mit Obergrenze je Wert. Zum Quartalsende werden sie überprüft: Auf- und Abstiege zwischen den Segmenten gibt es als Nachricht. Alles im Detail unter Nachrichten → Aktienindizes, und alle vier laufen im Laufband mit.' },
      { type: 'neu', text: 'Marktliste mit Index-Kacheln, Suche (Name, Kürzel, Branche – auch ohne Umlaute), Filter nach Segment, Branche und Merkliste sowie Sortierung nach Gewinnern, Verlierern, Umsatz oder Börsenwert. Mit dem Stern kommt eine Aktie auf die Merkliste.' },
      { type: 'besser', text: 'Small Caps sind weniger liquide: breitere Spannen zwischen Geld und Brief und kräftigere Ausschläge. Optionsscheine und Turbos gibt es weiterhin nur auf die großen Werte. Im Battle-Modus „3 Aktien“ kommt je eine Aktie aus jedem Segment.' },
      { type: 'besser', text: 'Schnellerer Server-Takt: Trotz fast dreimal so vieler Aktien braucht ein Spieltag weniger Rechenzeit als vorher, und die Marktnachrichten sind kleiner. Bestehende Spielstände bekommen die neuen Aktien beim nächsten Start automatisch; Depots und Orders bleiben unverändert.' },
      { type: 'fix', text: 'Zwei Tests, die gelegentlich zufällig fehlschlugen, laufen jetzt zuverlässig.' },
    ],
  },
  {
    version: '0.24.6', date: '2026-12-04', title: 'Live-Laufband mit Nachrichten',
    items: [
      { type: 'neu', text: 'Laufband wie im Börsenfernsehen: Die aktuellen Nachrichten laufen mit Uhrzeit, Quelle und Stimmungspfeil durch, Eilmeldungen sind gelb markiert. Dazwischen stehen Indexstand sowie die größten Gewinner und Verlierer des Tages. Am Computer sitzt es am unteren Rand, auf dem Handy unter dem Kopf.' },
      { type: 'neu', text: 'Kommt eine neue Meldung herein, blinkt das Live-Zeichen kurz auf („Neu“ bzw. „Eilmeldung“) und das Band beginnt mit der neuesten Meldung. Ein Klick auf eine Schlagzeile öffnet die Nachrichten, ein Klick auf ein Kürzel die Aktie.' },
      { type: 'neu', text: 'Mit der Maus darüber hält das Band an (auf dem Handy: antippen), dazu gibt es einen Pause-Knopf. Das Kreuz blendet es aus; unter „Nachrichten“ lässt es sich wieder einblenden. Wer im System „Bewegung reduzieren“ eingestellt hat, sieht die Meldungen einzeln nacheinander statt laufend.' },
    ],
  },
  {
    version: '0.24.5', date: '2026-12-04', title: 'Mehr Nachrichtenquellen aus aller Welt',
    items: [
      { type: 'neu', text: 'Katalog mit 31 RSS-Quellen (Wirtschaft, Finanzen, Ausland, Technik, Notenbanken & Statistik); 10 davon sind empfohlen. Im Admin-Menü (Einstellungen → Nachrichten & KI) lassen sich Quellen an- und abwählen, eigene Adressen ergänzen und mit „Feeds prüfen“ testen – mit Status, Anzahl Meldungen und Beispielen, was das Regelwerk daraus machen würde, ohne Kursimpulse auszulösen. Bestehende Installationen behalten ihre bisherigen Quellen.' },
      { type: 'neu', text: 'Wirkungsbudget: Dieselbe Geschichte aus vielen Quellen wirkt nur einmal voll, Folgemeldungen deutlich schwächer, und je Thema sättigt die Wirkung über einige Stunden. Mehr Quellen bringen mehr Überblick, nicht mehr Kursausschläge. „Warum?“ an der Meldung zeigt die Zahl der Quellen.' },
      { type: 'besser', text: 'Das Regelwerk erkennt mehr Weltgeschehen: Lieferketten (Containerstau, Chipmangel, Kanäle, Hafenstreiks), Notenbanken weltweit, Exportkontrollen und Sanktionen, Opec und Embargos, Cyberangriffe, Regierungskrisen, Unwetter sowie Agrar- und Metallpreise. Verneinungen („Zölle ausgesetzt“) drehen die Richtung.' },
      { type: 'fix', text: '„Opec kürzt Förderung“ ließ den Ölpreis fallen statt steigen.' },
    ],
  },
  {
    version: '0.24.4', date: '2026-12-04', title: 'Admin-Menü neu geordnet',
    items: [
      { type: 'besser', text: 'Admin → Einstellungen: statt einer langen Kachelwand gibt es jetzt links acht Themen (Zeit & Handelszeiten, Markt & Handel, Politik & Wirtschaft, Spieler & Gemeinschaft, Rivalen, Aufsicht & Sicherheit, Nachrichten & KI, E-Mail), rechts nur die Einstellungen des gewählten Themas in einer gut lesbaren Spalte. Auf dem Handy liegen die Themen als wischbare Leiste oben.' },
      { type: 'neu', text: 'Suchfeld in den Einstellungen: findet passende Felder in allen Themen. Ungespeicherte Änderungen werden je Thema mit einer Zahl markiert; die Speichern-Leiste zeigt nur noch die Anzahl (Details beim Darüberfahren).' },
      { type: 'besser', text: 'Admin → Spielsteuerung ist in Reiter aufgeteilt: Ereignisse & Meldungen, Wirtschaft & Politik, Rivalen, Turniere. Der zuletzt gewählte Reiter bleibt erhalten.' },
      { type: 'besser', text: 'Hinweise wie „Einstellungen → E-Mail“ oder „Einstellungen → Rivalen“ sind jetzt Links und springen direkt zum passenden Thema. Die Admin-Navigation ist auf dem Handy eine wischbare Zeile statt drei Zeilen.' },
    ],
  },
  {
    version: '0.24.3', date: '2026-12-04', title: 'Admin: Sprachmodell aus Liste wählen',
    items: [
      { type: 'neu', text: 'Admin → Einstellungen → KI-Auswertung: „Modelle abfragen“ holt die verfügbaren Modelle direkt vom eingetragenen Server (Ollama oder OpenAI-kompatibel) und bietet sie zur Auswahl an. Endpunkt und Schlüssel dürfen dafür noch ungespeichert sein; ist schon ein Endpunkt gespeichert, wird die Liste beim Öffnen automatisch geladen.' },
    ],
  },
  {
    version: '0.24.2', date: '2026-12-04', title: 'Orderticket „Erweitert“ aufgeräumt',
    items: [
      { type: 'besser', text: 'Im Orderticket unter „Erweitert“ steht die Gültigkeit jetzt über die volle Breite (nichts mehr abgeschnitten), darunter Datum und Iceberg auf einer Linie. Bracket und OCO sind eigene, abgetrennte Abschnitte; bei Bracket steht die Absicherung oben, Stop und Take-Profit darunter nebeneinander.' },
      { type: 'fix', text: 'Die Beschriftungen „Bracket: Stop & Take-Profit anhängen“ und „OCO: Gegenstück anlegen“ brechen nicht mehr mitten auseinander.' },
    ],
  },
  {
    version: '0.24.1', date: '2026-12-04', title: 'Einheitliche Felder im Orderticket',
    items: [
      { type: 'fix', text: 'Safari am Mac: Das Auswahlfeld „Ordertyp“ war flacher als die übrigen Felder, Zahlenfelder zeigten eigene Pfeile. Alle Auswahl- und Eingabefelder haben jetzt dieselbe Höhe und einen einheitlichen Pfeil – in jedem Browser.' },
      { type: 'besser', text: 'Orderticket am Desktop: Die Schnellknöpfe (−20 % … +20 %, 10 % … Max) sind so hoch wie die Eingabefelder – ein ruhiges, gleichmäßiges Raster.' },
    ],
  },
  {
    version: '0.24.0', date: '2026-12-04', title: 'Hebelprodukte: Optionsscheine und Turbos',
    items: [
      { type: 'neu', text: 'Neuer Reiter „Hebelprodukte“ auf der Wertpapierseite: Optionsscheine (Call/Put) und Turbo-Zertifikate (Long/Short) der (erfundenen) Wiborischen Handelsbank – auf liquide Aktien, den WIBO-10, Gold, Öl, Gas und WiboCoin. Du handelst direkt mit der Bank zu Geld- und Briefkurs.' },
      { type: 'neu', text: 'Optionsscheine mit Laufzeiten von einem Monat, einem Quartal und einem Jahr, fair bewertet nach Volatilität, Zins und Dividende. Das Ticket zeigt Hebel, Delta, Aufgeld, Break-even, Zeitwertverlust je Tag und erklärt im Klartext, ab wann du verdienst. Am Fälligkeitstag wird automatisch abgerechnet.' },
      { type: 'neu', text: 'Turbos ohne Laufzeitende mit Hebel 2 bis 20 und Knock-out-Schwelle: Berührt der Basiswert die Schwelle, ist der Turbo sofort wertlos – du bekommst sofort eine Meldung.' },
      { type: 'neu', text: 'Eigene Gruppe im Depot mit Hebel und Abstand zum Knock-out bzw. Restlaufzeit; „Mein Tag“ und Kalender warnen vor Fälligkeiten und nahem Knock-out. Drei neue Erfolge.' },
      { type: 'neu', text: 'Sicherheitsnetz: Im Einsteiger-Modus ausgeblendet, vor dem ersten Kauf musst du das Risiko bestätigen. Grenzen je Order und je Basiswert; im Clan-Fonds nicht erlaubt; zum Saisonende wird alles zum Geldkurs ausgebucht.' },
      { type: 'besser', text: 'Handbuch-Kapitel „Hebelprodukte“ mit Rechenbeispielen und 16 neuen Begriffen.' },
    ],
  },
  {
    version: '0.23.1', date: '2026-12-04', title: 'Navigation bleibt sichtbar',
    items: [
      { type: 'fix', text: 'Am Desktop bleibt die Navigationsleiste (Mein Tag, Handel, Depot …) beim Herunterscrollen unter dem Kopf stehen. Die Marktliste schließt direkt darunter an – keine Lücke mehr über „Markt“.' },
    ],
  },
  {
    version: '0.23.0', date: '2026-12-04', title: 'Bilanzen, Ratings und Unternehmensanleihen',
    items: [
      { type: 'neu', text: 'Jede Firma hat eine Bilanz: Eigenkapital, Schulden, Kasse, Buchwert je Aktie, KBV, Verschuldungsgrad und Zinsdeckung – im Reiter „Unternehmen“ unter „Bilanz & Bonität“. Die Bilanz lebt mit: Gewinne, Dividenden, Kapitalerhöhungen, Rückkäufe und Übernahmen verändern sie.' },
      { type: 'neu', text: 'Hoch verschuldete Firmen reagieren stärker auf Zinserhöhungen und Rezessionen; wer zu viele Schulden hat, kann kaum noch Dividende zahlen.' },
      { type: 'neu', text: 'Ratings von AAA bis D durch die (erfundene) Agentur Meridian, mit Ausblick. Hoch- und Herabstufungen bewegen Kurse, stehen im Kalender und werden Haltern gemeldet; das Rating steht auch in der Marktliste.' },
      { type: 'neu', text: 'Sieben handelbare Unternehmensanleihen (z. B. NVLT5, HLIO10, Hochzinsanleihen RADL4 und GRNH5): Rendite = Staatsrendite plus Risikoaufschlag nach Rating. Im Ernstfall fällt eine Firma aus – die Anleihen werden zum Restwert abgerechnet.' },
      { type: 'neu', text: 'Gewinnserien: Wer mehrere Quartale in Folge zulegt, bekommt am Markt ein Aufgeld – reißt die Serie, gibt es einen Enttäuschungsabschlag. Sichtbar in Quartalsmeldung, Kalender und „Warum bewegt sich der Kurs?“.' },
      { type: 'neu', text: 'Branchenausblick: Welche Branchen Konjunktur, Inflation, Zinsen und Stimmung gerade begünstigen – unter Nachrichten → Wirtschaft, im Briefing und auf der Unternehmensseite.' },
      { type: 'besser', text: 'Handbuch-Kapitel „Bilanz, Rating & Unternehmensanleihen“ mit Wirkungskette und acht neuen Begriffen; Value-Investoren und Market Maker achten jetzt auf Bilanz und Rating.' },
    ],
  },
  {
    version: '0.22.0', date: '2026-12-04', title: 'Neues Aussehen: eigene Icons, Firmenlogos und Feinschliff für Handy und Desktop',
    items: [
      { type: 'neu', text: 'Eigene, gestochen scharfe Icons statt Emojis – überall im Spiel, in hellem und dunklem Design.' },
      { type: 'neu', text: 'Jede Firma und jede Anlageklasse (Gold, Öl, Gas, WiboCoin, Dollar, Anleihen, WIBO-10) hat ein eigenes Logo – in der Marktliste, auf der Kursseite, im Ticket, im Depot, in Terminen und Nachrichten. Börsenneulinge bekommen automatisch ein passendes Logo.' },
      { type: 'neu', text: 'App-Symbol für den Home-Bildschirm (iPhone und Android) und ein neues Signet.' },
      { type: 'besser', text: 'Knopfgrößen passen sich an: am Desktop kompakter, am Handy mindestens 44 px große Tippflächen – auch für kleine ?-Knöpfe und Chips.' },
      { type: 'fix', text: '„Steigt/Fällt“ bei Analysen, die Abstimmung bei Hauptversammlungen und die Art im Fehlerbericht sind jetzt saubere Umschalter statt riesiger Kreise.' },
      { type: 'besser', text: 'iPhone: Kein Hineinzoomen mehr beim Antippen von Eingabefeldern, Rücksicht auf Notch und Home-Leiste, Dialoge als Blatt von unten ohne sofort aufspringende Tastatur.' },
      { type: 'besser', text: 'Android: Die Zurück-Geste schließt den offenen Dialog bzw. führt zur vorigen Ansicht, statt das Spiel zu verlassen.' },
      { type: 'besser', text: 'Preise mit Komma oder Punkt eingeben – beides geht.' },
      { type: 'besser', text: 'Handy: Chart auf der Kursseite früher sichtbar, Kennzahlen als wischbare Zeile; die untere Kaufen-Leiste verschwindet, sobald das Orderticket zu sehen ist.' },
      { type: 'fix', text: 'Desktop: Die Navigation läuft bei schmalen Fenstern nicht mehr über – was nicht passt, steht unter „Mehr“. Die Spalte „Änd.“ der Marktliste wird nicht mehr abgeschnitten.' },
      { type: 'fix', text: '„Termine & Briefing“ scrollt am Handy nicht mehr seitlich; Mein Tag und die Zähler der unteren Leiste passen auch auf größere Handys.' },
      { type: 'besser', text: 'Bessere Kontraste im dunklen Design, einheitlicher Fokusrahmen, Meldungen liegen nicht mehr über Dialogen.' },
    ],
  },
  {
    version: '0.21.2', date: '2026-12-04', title: 'Spielmonat nach Kalender, Projekt unterstützen',
    items: [
      { type: 'fix', text: 'Im Echtzeitbetrieb folgt der Spielmonat (Heizsaison, Gasspeicher, Saisonaufschlag beim Gas) jetzt dem echten Kalender – im Dezember steht dort Dezember statt April. Nur im Turbo-Modus läuft das Jahr weiter im Zeitraffer über die Handelstage.' },
      { type: 'neu', text: 'Projekt unterstützen: Wer mag, kann WiBoSim einen Kaffee spendieren – Knopf oben rechts in der Leiste, Kachel unter „Mehr“ und Hinweis bei „Was ist neu?“. Freiwillig und ohne Vorteile im Spiel.' },
      { type: 'fix', text: 'Die Gestaltung von „Freunde einladen“ fehlte auf Desktop und Tablet (eine nicht geschlossene Klammer im Stylesheet) – jetzt überall vollständig.' },
    ],
  },
  {
    version: '0.21.1', date: '2026-12-04', title: 'Limit leichter setzen',
    items: [
      { type: 'besser', text: 'Bei Limit- und Stop-Limit-Orders steht unter dem Eingabefeld die erlaubte Spanne („erlaubt 114,01 – 170,99 €“, höchstens ±20 % vom Kurs).' },
      { type: 'neu', text: 'Schnellknöpfe fürs Limit: −20 %, Geld, Mitte, Brief und +20 % übernehmen den passenden Preis mit einem Tipp.' },
      { type: 'besser', text: 'Liegt das Limit außerhalb der Spanne, ist der Order-Knopf gesperrt und die Warnung bietet „Auf X € setzen“ an – statt dass die Order erst beim Absenden abgelehnt wird.' },
    ],
  },
  {
    version: '0.21.0', date: '2026-12-04', title: 'Freunde einladen',
    items: [
      { type: 'neu', text: 'Jeder Spieler hat einen persönlichen Einladungslink (Community und Profil). Wer ihn öffnet, sieht „<Name> lädt dich zu WiBoSim ein“ und kann sich direkt anmelden – danach seid ihr automatisch befreundet, und der neue Spieler kann dich gleich zu einem ersten Battle herausfordern.' },
      { type: 'neu', text: 'Teilen am Handy über das normale Teilen-Menü (WhatsApp, Nachrichten, Mail …), Link kopieren oder QR-Code zum Vorzeigen.' },
      { type: 'neu', text: 'Einladung per E-Mail direkt aus dem Spiel – im Börsenbrief-Stil und mit persönlicher Nachricht. Höchstens 5 Einladungen pro Tag und eine pro Adresse und Woche; Empfänger können weitere Einladungen mit einem Klick abbestellen. Die Adresse deines Freundes wird nicht im Klartext gespeichert.' },
      { type: 'neu', text: '„Meine Einladungen“ zeigt, wer eingeladen ist, wer sich angemeldet hat und wer schon handelt.' },
      { type: 'neu', text: 'Belohnung beim ersten Handel deines Freundes: Erfahrungspunkte für euch beide und der Erfolg „Netzwerker“ (Stufen bei 1, 3 und 10 Freunden). Kein Spielgeld – die Rangliste bleibt fair.' },
      { type: 'neu', text: 'Admin: Einladungen ein-/ausschalten, Tageslimit festlegen und optional „Registrierung nur mit Einladung“ – dann können nur eingeladene Spieler mitmachen. Für die ersten Spieler lassen sich im Admin-Menü Einladungscodes erzeugen und widerrufen.' },
    ],
  },
  {
    version: '0.20.0', date: '2026-12-04', title: 'Mein Tag: alles, was auf dich wartet, auf einen Blick',
    items: [
      { type: 'neu', text: '„Mein Tag“ ist die neue erste Seite (am Handy in der unteren Leiste): Alles, was gerade auf dich wartet, steht in einer Liste – sortiert nach „Sofort handeln“, „Heute fällig“, „Abholen“ und „Im Blick behalten“, jeweils mit Frist und einem Knopf, der direkt an die richtige Stelle springt.' },
      { type: 'neu', text: 'Erfasst werden u. a. Margin-Warnungen und Nachschussforderungen, Übernahmeangebote, Parlamentsabstimmungen und Wahlen, Hauptversammlungen deiner Aktien, Zeichnungsfristen von Börsengängen, offene Tipps, Battle- und Clan-Einladungen, Turnier-Anmeldungen, verfallende Tagesorders, erledigte Aufgaben und neue Erfolge, Quartalszahlen und Dividendentermine deiner Werte sowie ausgelöste Kursalarme.' },
      { type: 'neu', text: 'Zähler statt Suchen: Neben der Glocke steht „N zu tun“ (rot, wenn etwas dringend ist), und jeder Menüpunkt zeigt eine Zahl, wenn dort etwas wartet – auch im „Mehr“-Menü am Handy.' },
      { type: 'neu', text: 'Erledigtes verschwindet von selbst; einzelne Einträge lassen sich für heute ausblenden.' },
      { type: 'besser', text: 'Die Einsteiger-Tipps der bisherigen Leiste „Nächster Schritt“ stehen jetzt in „Mein Tag“ unter „Erste Schritte“ – oben gibt es keine doppelten Hinweise mehr.' },
      { type: 'neu', text: 'Morgenbriefing-Mail: neuer Abschnitt „Heute für dich zu tun“ mit den wichtigsten Einträgen und ihren Fristen.' },
    ],
  },
  {
    version: '0.19.2', date: '2026-12-04', title: 'Übersichtlicher Klartext im Orderticket',
    items: [
      { type: 'besser', text: 'Orderticket: Der Klartext steht jetzt in festen, kurzen Zeilen – Du kaufst, Ausführung, Kosten, Danach, Kaufkraft. Die Box behält ihre Höhe und springt nicht mehr, wenn sich Kurs oder Menge ändern.' },
      { type: 'besser', text: 'Bei Rohstoffen, Devisen und Anleihen zeigt der Klartext, was die Stückzahl bedeutet – z. B. „10 × GOLD (= 100 g Gold)“ oder „5 × USD (= 500 $)“. Der missverständliche Hinweis „Kurs in € je Coin“ unter dem Ticket entfällt.' },
    ],
  },
  {
    version: '0.19.1', date: '2026-12-04', title: 'Kaufen-Knopf bleibt stehen',
    items: [
      { type: 'fix', text: 'Orderticket: Der Kaufen-/Verkaufen-Knopf springt nicht mehr. Klartext und Hinweise (z. B. „Kaufkraft reicht voraussichtlich nicht“), deren Länge sich mit jedem Kurs ändert, stehen jetzt unter dem Knopf.' },
      { type: 'fix', text: 'Auf der Handelsseite erscheinen Meldungen am Desktop unten links, damit sie das Orderticket nicht verdecken.' },
    ],
  },
  {
    version: '0.19.0', date: '2026-12-04', title: 'Kursverlauf über 1 Tag bis Max',
    items: [
      { type: 'neu', text: 'Kurschart mit Zeitraumwahl: 1T (heute, Minutenkerzen), 1W, 1M, 1Q, 1J und Max (alles seit Spielbeginn). Die Zeiträume richten sich nach dem Spielkalender – im Hybrid-Modus ist ein Spieljahr 84 Handelstage lang.' },
      { type: 'neu', text: 'Neben den Knöpfen steht die Veränderung im gewählten Zeitraum (z. B. „+6,5 % in 1J“) mit Hoch und Tief. Bei langen Zeiträumen werden Tage zu Wochen- oder Monatsbalken zusammengefasst.' },
      { type: 'neu', text: 'Umschalter Linie/Kerzen: Kurze Zeiträume starten als Kerzen, lange als Linie mit Fläche in Grün oder Rot. Deine Wahl und der zuletzt gewählte Zeitraum werden gemerkt.' },
      { type: 'neu', text: 'Fahre mit der Maus über den Chart oder tippe am Handy darauf: Datum bzw. Uhrzeit, Kurs, Veränderung seit Beginn des Zeitraums und Umsatz. Senkrechtes Wischen scrollt weiterhin die Seite.' },
      { type: 'besser', text: 'Der Chart aktualisiert sich bei allen Zeiträumen live; für Werte mit kurzer Historie steht „Daten seit Tag N“.' },
    ],
  },
  {
    version: '0.18.0', date: '2026-12-04', title: 'Spürbare Rückmeldung bei jedem Klick',
    items: [
      { type: 'neu', text: 'Knöpfe zeigen, ob ein Befehl angekommen ist: Beim Klick dreht sich ein kleiner Kreisel und der Knopf ist gesperrt (kein versehentlicher Doppelklick). Danach kurz grün mit ✓ – oder rot mit ✗ und dem Grund in der Meldung.' },
      { type: 'neu', text: 'Bestätigungen mit Inhalt, z. B. „Kauf 10 NVLT ausgeführt zu 139,40 € · Gebühr 1,60 €“, „Limit-Order liegt im Orderbuch“, „Stimme gezählt“ oder „Tipp abgegeben“. Teilausführungen werden zu einer Meldung mit Durchschnittspreis zusammengefasst.' },
      { type: 'neu', text: 'Orders erscheinen sofort unter dem Orderticket („Deine Orders“) als „wird übermittelt …“ und wechseln dann auf ausgeführt, offen oder abgelehnt – mit Grund. Offene Orders lassen sich dort direkt streichen.' },
      { type: 'neu', text: 'Verbindung: Reißt sie ab, erscheint oben ein deutlicher Balken mit Countdown und „Jetzt verbinden“; Handelsknöpfe sind solange gesperrt. Kommt auf einen Befehl 8 Sekunden keine Antwort, weist ein Hinweis darauf hin, die Orderliste zu prüfen.' },
      { type: 'neu', text: 'Schutz vor doppelten Aufträgen: Wird eine Order nach einem Verbindungsabbruch erneut gesendet, führt der Server sie nicht ein zweites Mal aus.' },
      { type: 'neu', text: 'Profil: „Meine letzten Aktionen“ mit Zeit, Aktion und Ergebnis – und ein abschaltbarer leiser Bestätigungston bei ausgeführten Orders (standardmäßig aus).' },
      { type: 'besser', text: 'Knöpfe geben beim Drücken sichtbar nach, die Tastaturauswahl ist deutlich umrandet. Wer reduzierte Bewegung eingestellt hat, bekommt keine Wackel-Animation.' },
    ],
  },
  {
    version: '0.17.0', date: '2026-12-04', title: 'Erdgas: neuer Rohstoff mit Heizsaison und Gasspeicher',
    items: [
      { type: 'neu', text: 'Erdgas (GAS, 1 MWh) ist handelbar – zu den Börsenzeiten wie Rohöl. Gas schwankt deutlich stärker als Öl und folgt der Heizsaison: im Winter teurer, im Sommer günstiger.' },
      { type: 'neu', text: 'Gasspeicher: Der Füllstand steht in der Wirtschaftsübersicht. Im Sommer wird eingespeichert, im Winter entnommen. Ist der Speicher vor dem Winter knapp, steigt der Gaspreis; die Netzagentur Wiborien meldet regelmäßig den Stand.' },
      { type: 'neu', text: 'Nachrichten über Gaspreis, Speicher, Pipelines und Flüssiggas (LNG) bewegen jetzt Erdgas statt Rohöl. Teures Gas hilft Versorgern und Energieerzeugern, belastet Industrie, Autobauer und Konsum, treibt die Inflation und drückt über die Heizkosten auf die Stimmung der Bevölkerung – vor allem bei Rentnern und auf dem Land. Ein normaler Winter allein bewegt Wirtschaft und Aktien nicht.' },
      { type: 'neu', text: 'Politik: zwei neue Gesetzesvorlagen – die Gaspreisbremse (entlastet Haushalte, dämpft die Inflation, kostet den Haushalt) und die Speicherpflicht (höherer Füllstand, weniger Versorgungsschocks).' },
      { type: 'neu', text: 'Hilfe: Glossar zu Erdgas, Gasspeicher und Heizsaison sowie ein Handbuchkapitel „Energie: Öl & Erdgas“ mit Wirkungskette. Das Szenario „Energiekrise“ umfasst jetzt auch Gas.' },
    ],
  },
  {
    version: '0.16.3', date: '2026-12-04', title: 'Ruhigere Kurse, treffendere Nachrichten',
    items: [
      { type: 'fix', text: 'Kursverlauf: WiboCoin und einige marktenge Werte (z. B. Gold) schwankten in einem fast gleichmäßigen Auf und Ab mit rund 30 Minuten Takt. Ursache war eine Rückkopplung der Trendfolger-Händler mit ihrem eigenen Kurseinfluss. Ihre Ordergröße richtet sich jetzt nach der Markttiefe – die Kurse bewegen sich wieder unregelmäßig, kräftige Tagesbewegungen bei WiboCoin bleiben.' },
      { type: 'fix', text: 'Nachrichten: Allgemeine Börsenberichte bewegen WiboCoin nicht mehr; Krypto reagiert nur auf Meldungen, die Krypto in der Überschrift nennen, und deutlich maßvoller als bisher.' },
      { type: 'fix', text: 'Nachrichten: Wendungen wie „gerät ins Stocken“, „verpufft“ oder „kommt zum Erliegen“ werden erkannt – eine stockende Erholung gilt nicht mehr als gute Nachricht. Neu erkannt werden auch „Rally“, „Zinsangst“, „belastet“ und „unter Druck“.' },
      { type: 'fix', text: 'Tageschart: Die Kerzen füllen die ganze Breite, links bleibt keine leere Fläche mehr.' },
    ],
  },
  {
    version: '0.16.2', date: '2026-12-04', title: 'Feinschliff an Diagrammen und Orderticket',
    items: [
      { type: 'fix', text: 'Diagramme: Die Beschriftung von Hilfslinien (z. B. „Mehrheit“, „100“) steht rechts am Linienende über den Kurven und verdeckt keine Achsenwerte mehr. Legenden brechen bei wenig Platz in eine zweite Zeile um, statt abgeschnitten zu werden – etwa im Battle-Verlauf am Handy.' },
      { type: 'fix', text: 'Orderticket: Ordertyp heißt jetzt kurz „Bestens (Market)“ und wird in Safari nicht mehr abgeschnitten; Geld/Brief im Orderbuch-Kopf kleiner und ohne Umbruch.' },
      { type: 'fix', text: 'Admin-Menü: Lange Platzhalter gekürzt; die Beschreibung der Battle-Modi steht bei Turnieren unter dem Auswahlfeld.' },
    ],
  },
  {
    version: '0.16.1', date: '2026-12-04', title: 'Aufgeräumte Oberfläche',
    items: [
      { type: 'besser', text: 'Kopfzeile und Navigation: Die Börsenphase bleibt lesbar, nichts wird mehr abgeschnitten – auch bei mittleren Fensterbreiten und in Safari.' },
      { type: 'besser', text: 'Handel: Das „?“ steht direkt hinter jeder Kartenüberschrift, Orderbuch-Kopf und Reiter brechen nicht mehr um, Unternehmensdaten und „Warum bewegt sich der Kurs?“ sind vollständig lesbar. Auf Tablet und Handy folgt das Orderticket direkt auf den Chart.' },
      { type: 'besser', text: 'Depot: Aktionsknöpfe stehen nebeneinander, am Handy ein sauberes Kennzahlen-Raster und scrollbare Tabellen mit fester erster Spalte.' },
      { type: 'besser', text: 'Admin-Menü: Einstellungen in übersichtlichen Spalten mit vollständig lesbaren Feldern und mitlaufender Speichern-Leiste; Menü auch am Handy und bei mittleren Breiten erreichbar; gleichmäßige Übersicht, Kartenköpfe und Tabellen.' },
      { type: 'besser', text: 'Politik: Reiter, Verfahrensleiste, Sitzlegende, Kabinett und Parteien sauber angeordnet – am Handy erscheinen die Parteien als Karten mit allen Knöpfen. Bevölkerung mit festem Raster, Konsumklima-Achse mit Nachkommastellen, Spendenformular am Handy einspaltig.' },
      { type: 'besser', text: 'Termine & Briefing, Nachrichten und Hilfe: kein unnötiger Leerraum mehr im Briefing, Frühindikatoren passen aufs Handy, Handbuch-Kapitel am Handy als Chips, Wirkungsketten übersichtlich.' },
      { type: 'fix', text: 'Zahlen und Einheiten („12,5 %“, „1.234 €“) und Countdowns werden nicht mehr auseinandergerissen.' },
      { type: 'besser', text: 'Battles, Clans & Fonds, Aufgaben & Ligen, Community und Profil: Battle-Karte mit gleich breiten Seiten, Kennzahlen als Raster, Ranglisten und Tabellen scrollen am Handy in ihrem Kasten, gesperrte Erfolge im hellen Design lesbar, lange Namen und Dialogtitel sauber gekürzt.' },
      { type: 'fix', text: 'Battles zwischen zwei Spielern: Der eingeladene Spieler wurde fälschlich wie der Index-Bot gerechnet (Rendite „+9.999.900 %“, kein eigenes Battle-Depot). Behoben; betroffene laufende Battles werden annulliert.' },
      { type: 'fix', text: 'Ligen: In kleinen Gruppen steht nicht mehr „steigen die besten 0 auf“.' },
      { type: 'fix', text: 'Journal: Auktionsausführungen heißen jetzt „Auktion“ statt „auction“.' },
      { type: 'fix', text: 'Interessenregister: Wer eine Vorlage einbringt und selbst abstimmt, steht nur noch einmal darin.' },
    ],
  },
  {
    version: '0.16.0', date: '2026-12-04', title: 'Der Börsenbrief',
    items: [
      { type: 'neu', text: 'E-Mails im Börsenbrief-Look: dunkles Layout mit Kurs-Laufband, Kennzahlen, farbigen Kursbewegungen und Knopf ins Spiel – fürs Handy angepasst, mit Textfassung für einfache Mailprogramme. Morgenbriefing (Kalender, Nachrichtenlage, Depot vorbörslich) und Tagesbericht (Gewinner/Verlierer, deine Positionen mit G/V) sind deutlich ausführlicher; Benachrichtigungen, Fehlerberichte und Bot-Meldungen nutzen dieselbe Vorlage. Im Admin-Menü gibt es Beispiel-Mails zum Ausprobieren.' },
      { type: 'neu', text: 'E-Mail-Einstellungen: Verschlüsselung wählbar (STARTTLS für Port 587 wie bei iCloud, SSL/TLS für 465), Vorlagen für iCloud, Gmail, GMX, web.de und Outlook. Der Absender ist standardmäßig die eigene Adresse.' },
      { type: 'fix', text: 'Testmail: prüft erst Verbindung und Anmeldung und erklärt Fehler verständlich (z. B. app-spezifisches Passwort, falscher Port, Absender abgelehnt).' },
      { type: 'fix', text: 'Langfristig realistische Börse: Gewinnwarnungen nehmen schlechte Quartalszahlen nur vorweg (statt sie zu verdoppeln), und Konjunkturdellen erholen sich wieder. Über viele Spieljahre steigt der WIBO-10 nun im Schnitt um rund 5 % im Jahr, statt langsam abzurutschen; Rezessionen wirken innerhalb einer Saison spürbar.' },
      { type: 'neu', text: 'Glossar: Orderfluss und Arbitrageure erklärt (Reiter „Leihe & Orderfluss“).' },
    ],
  },
  {
    version: '0.15.0', date: '2026-12-04', title: 'Die Bevölkerung reagiert',
    items: [
      { type: 'neu', text: 'Stimmung im Land: Beschäftigte, Rentner, Unternehmen, junge Leute und Landbevölkerung reagieren auf Jobs, Preise, Wachstum – und auf jedes Gesetz. Unter Politik → Bevölkerung siehst du, wie zufrieden jede Gruppe ist und warum.' },
      { type: 'neu', text: '„Wer gewinnt, wer verliert?“: Schon während einer Abstimmung zeigt das Spiel, welche Gruppen ein Gesetz freut oder ärgert. Nach dem Beschluss gibt es Bürgerstimmen in den Nachrichten.' },
      { type: 'neu', text: 'Die Stimmung bewegt die Umfragen: Zufriedene Wähler stärken die Regierung, unzufriedene laufen zur Opposition über – das kann Wahlen und Misstrauensvoten entscheiden.' },
      { type: 'neu', text: 'Konsumklima: Die Kauflaune der Bevölkerung wirkt auf die Gewinne von Konsum- und Autowerten.' },
      { type: 'neu', text: 'Proteste und Streiks: Kippt die Stimmung, gehen Gruppen auf die Straße. Streiks drücken eine Branche bis zur Tarifeinigung, wiederholte Proteste zwingen die Regierung zu Zugeständnissen, die den Haushalt belasten.' },
      { type: 'neu', text: 'Mit eingerichtetem Sprachmodell schätzt das Spiel bei Spielervorlagen genauer ein, wen sie treffen, und formuliert die Bürgerstimmen – begrenzt und gemischt mit festen Regeln.' },
      { type: 'fix', text: 'Darstellung: Die Handelsseite ragt nicht mehr über den Bildschirmrand (Orderbuch), die Kursliste wird in Safari nicht mehr abgeschnitten, das „?“ im Aktienkopf rutscht nicht mehr in eine eigene Zeile.' },
      { type: 'fix', text: 'Adminbereich: Ein Klick in ein Einstellungsfeld (z. B. E-Mail/IMAP) leert nicht mehr die Seite.' },
    ],
  },
  {
    version: '0.14.0', date: '2026-12-03', title: 'Alles erklärt: Hilfe, Handbuch und Fehlermeldungen',
    items: [
      { type: 'neu', text: 'Hilfe-„?“ an jeder Karte: Worum geht’s, so funktioniert’s, Wirkung im Spiel und ein Tipp – dazu die passenden Fachbegriffe zum Antippen.' },
      { type: 'neu', text: 'Ausführliches Glossar: Unterstrichene Begriffe zeigen eine Kurzerklärung, ein Klick öffnet Erklärung, Beispiel und Wirkung im Spiel.' },
      { type: 'neu', text: 'Handbuch unter „Hilfe“: Kapitel von den ersten Schritten bis zu Politik und Wettbewerb, Suche, Begriffe A–Z und Wirkungsketten, die zeigen, wie ein Ereignis bis zum Kurs durchschlägt.' },
      { type: 'neu', text: '„Warum bewegt sich der Kurs?“ auf jeder Wertpapier-Seite: Nachrichten, Quartalszahlen, Zinsentscheide, Gesetze und Unternehmensereignisse mit ihrem ungefähren Beitrag.' },
      { type: 'neu', text: 'Klartext im Orderticket: In einem Satz steht, was mit deiner Order passiert – Preis, Kosten, Gebühren und was danach im Depot liegt, bei Leerverkäufen mit Leihzins und Sicherheit.' },
      { type: 'neu', text: '„Neu für dich“: Beim ersten Kontakt mit Abendhandel, Leerverkauf, Anleihen, WiboCoin, Hauptversammlungen oder Politik gibt es einen kurzen Hinweis mit Link zur Erklärung.' },
      { type: 'neu', text: 'Faires Spiel: Eine Bot-Erkennung achtet darauf, dass Menschen spielen – nicht Skripte oder ferngesteuerte Browser. Bei Verdacht bittest du nur kurz per Klick um Bestätigung, dass du selbst spielst.' },
      { type: 'besser', text: 'Fairerer Markt: Arbitrageure nehmen veraltete Limits nach Kurssprüngen sofort mit – reines Market Making mit Spielerorders ist kein sicherer Gewinn mehr.' },
      { type: 'besser', text: 'Simulierte Meldungen sind jetzt ausgewogen gute und schlechte Nachrichten für jede Branche; Energie und Rüstung steigen nicht mehr einseitig.' },
      { type: 'besser', text: 'Gesetze: Ein geltendes Gesetz kommt nicht erneut zur Abstimmung, doppelte Beschlüsse wirken nicht doppelt. Stattdessen können Aufhebungen eingebracht werden, die die Wirkung genau zurücknehmen.' },
      { type: 'besser', text: 'Banken leiden unter einem steigenden Risikoaufschlag des Staates (Verluste auf Staatsanleihen), statt davon zu profitieren. Übernahmen nur noch mit passendem, deutlich größerem Bieter aus derselben oder einer verwandten Branche.' },
      { type: 'fix', text: 'Dollar-Meldungen werden in mehr Formulierungen erkannt („US-Währung“, „Greenback“, „wertet auf/ab“, „Talfahrt/Höhenflug“).' },
      { type: 'neu', text: 'Käfer-Knopf: Fehler melden mit Beschreibung, optionalem Screenshot, Protokoll und Fehlermeldungen – du siehst vorher genau, was gesendet wird. Die Meldung geht per E-Mail an die Spielleitung.' },
    ],
  },
  {
    version: '0.13.0', date: '2026-12-03', title: 'Feierabend: Abendhandel, Hauptversammlungen, Tippspiel',
    items: [
      { type: 'neu', text: 'Abend- und Wochenendhandel: Nach Börsenschluss (bis 22 Uhr) und am Wochenende (10–18 Uhr) stellt ein Market Maker Kurse – mit breiterem Spread und begrenzter Ordergröße. Der Abendkurs zeigt, wohin die Eröffnung tendiert.' },
      { type: 'neu', text: 'Hauptversammlungen: Jede Aktie lädt einmal pro Saison ein. Als Aktionär stimmst du über Sonderdividende, Aktienrückkauf, Kapitalerhöhung und Vorstandsvergütung ab – einig auftretende Spieler können die Fonds überstimmen. Beschlüsse wirken zum nächsten Handelsstart.' },
      { type: 'neu', text: 'Prognose-Tippspiel: Nach Handelsschluss tippst du auf den nächsten Handelstag – Indexeröffnung, Quartalszahlen, Zinsentscheid, Börsengänge, WiboCoin und Branchen. Punkte, Serien, XP und die Rangliste „Prognose-Profis“.' },
      { type: 'neu', text: '„Dein Plan für den nächsten Handelstag“ unter Termine: offene Orders für die Eröffnungsauktion, Kursalarme, Watchlist mit Abendkurs und die Termine deiner Werte. Dazu nach dem letzten Handelstag der Woche ein Wochenrückblick mit bestem und schlechtestem Trade und dem Vergleich mit Index und Rivalen.' },
      { type: 'neu', text: 'Merken und Kursalarm direkt auf der Seite jeder Aktie – Alarme lösen auch im Abendhandel und bei WiboCoin aus.' },
      { type: 'neu', text: 'Analysen: Veröffentliche eine Einschätzung (steigt/fällt, optional mit Kursziel). Andere markieren sie als hilfreich, nach fünf Handelstagen wird abgerechnet – wer richtig lag, steigt in der Analysten-Rangliste.' },
      { type: 'neu', text: 'Politik am Abend: Parlamentsabstimmungen enden um 20 Uhr, der Markt preist das Ergebnis im Abendhandel und zur Eröffnung ein. Vor der Wahl gibt es am Wochenende Wahlkampf mit Kundgebungen und Umfragen und kurz vorher ein TV-Duell.' },
      { type: 'neu', text: 'Clan-Wochenziel: Tipps, HV-Stimmen und Abendtrades der Mitglieder zählen gemeinsam – bei Erfolg gibt es XP für alle. Am Wochenende ist bei WiboCoin mehr los, und Zeichnungsfristen für Börsengänge laufen bevorzugt übers Wochenende.' },
      { type: 'fix', text: 'Links auf Aktien in Kalender, Politik und Clans öffnen wieder die Aktie; Trailing-Stops und Dividendenanpassungen werden zuverlässig gespeichert.' },
    ],
  },
  {
    version: '0.12.0', date: '2026-12-03', title: 'Mehr Aktien, WiboCoin und Börsengänge',
    items: [
      { type: 'neu', text: '13 neue Aktien in allen Branchen – vom Spielestudio über Windparks und E-Bikes bis zur Raumfahrt. Der Index WIBO-10 bleibt bei seinen zehn Standardwerten.' },
      { type: 'neu', text: 'WiboCoin: eine fiktive Kryptowährung, die rund um die Uhr handelt – auch nachts und am Wochenende. Sie schwankt stark, lebt von Hype und Krypto-Meldungen und lässt sich nicht leerverkaufen.' },
      { type: 'neu', text: 'Börsengänge: Neue Unternehmen kündigen ihren Börsengang an. Unter „Termine & Briefing“ zeichnest du Aktien in der Preisspanne; bei Überzeichnung wird anteilig zugeteilt, bei zu wenig Nachfrage wird abgesagt. Echte Meldungen über Börsengänge lösen einen fiktiven Börsengang derselben Branche aus.' },
      { type: 'besser', text: 'Rivalen handeln auch WiboCoin und zeichnen Börsengänge – jeder nach seinem Charakter.' },
    ],
  },
  {
    version: '0.11.0', date: '2026-12-03', title: 'Rivalen denken mit – und das Spiel erklärt sich besser',
    items: [
      { type: 'neu', text: 'Ist ein Sprachmodell eingerichtet, machen sich die Rivalen regelmäßig ein eigenes Lagebild aus Nachrichten, Konjunktur und Gesetzgebung und handeln danach. Ihr aktuelles Lagebild steht im Profil.' },
      { type: 'neu', text: 'Rivalen kommentieren Eilmeldungen und ihre Trades frei im eigenen Ton und schicken nach Battles einen persönlichen Spruch.' },
      { type: 'neu', text: 'Im Parlament entscheiden Rivalen selbst und begründen ihre Stimme in der Debatte.' },
      { type: 'neu', text: '„Nächster Schritt“: Neue Spieler bekommen jeweils einen passenden Vorschlag, was als Nächstes zu tun ist.' },
      { type: 'besser', text: 'Orderticket: Limitpreis folgt dem Markt, bis du selbst einen eingibst; klarere Gebührenhinweise; Einsteiger-Modus schaltet zuverlässig.' },
      { type: 'besser', text: 'Bessere Darstellung auf Handy und mittelgroßen Bildschirmen, Kalender im Turbo-Modus nach Handelstagen, Gegnervorschläge bei Battles.' },
      { type: 'besser', text: 'Verbindungsabbruch wird deutlich angezeigt, die Verbindung kehrt beim Zurückkommen sofort zurück.' },
    ],
  },
  {
    version: '0.10.0', date: '2026-12-03', title: 'Rivalen mit Charakter',
    items: [
      { type: 'neu', text: 'Rivalen: computergesteuerte Mitspieler mit eigenem Charakter – vom Zocker Max Momentum über die vorsichtige Doris Dividende bis zum Strippenzieher Stefan Strippe. Sie handeln über dasselbe Orderbuch, nach denselben Regeln und sehen nur, was du auch siehst.' },
      { type: 'neu', text: 'Rivalen machen Politik (Parteien, Abstimmungen, Vorlagen, Lobby), nehmen Battle-Herausforderungen an, fordern dich ab und zu heraus und spielen Turniere. Ohne passenden Gegner in der Schnell-Battle-Warteschlange springt ein Rivale ein.' },
      { type: 'neu', text: 'In Ranglisten und Profilen sind Rivalen mit „KI“ gekennzeichnet; standardmäßig spielen sie außer Konkurrenz und nehmen dir keinen Rang und keinen Ligaplatz weg.' },
      { type: 'besser', text: 'Nachrichten-Auswertung noch genauer: trennbare Verben („ziehen wieder an“), Umkehrungen („Rezession abgewendet“), Firmenmeldungen und weniger Fehltreffer.' },
      { type: 'fix', text: 'Viele Randfälle behoben, u. a. bei Wahlen nach Parteiauflösung, Übernahmen, Szenarien und Ministern im eigenen Sektor; mehr Schutz gegen doppelte Anfragen und Missbrauch.' },
    ],
  },
  {
    version: '0.9.0', date: '2026-12-03', title: 'Politik, neue Anlageklassen und klügere Nachrichten',
    items: [
      { type: 'neu', text: 'Politik: Parteien gründen, wählen, Koalitionen, Ministerien, Misstrauensvotum, Lobbyregister und Staatshaushalt mit Rating.' },
      { type: 'neu', text: 'Gesetzgebung in Stufen: Lesung, Ausschuss, Abstimmung, Länderkammer und Verfassungsgericht – der Markt preist jede Stufe ein. Eigene Vorlagen mit Mitzeichnern.' },
      { type: 'neu', text: 'Neue Anlageklassen: Staatsanleihen (2 und 10 Jahre) mit Zinskurve und Kupon, Rohöl, Gold und US-Dollar.' },
      { type: 'neu', text: 'Unternehmensereignisse: Übernahmeangebote zum Andienen, Kapitalerhöhungen, Aktienrückkäufe und Pharmastudien.' },
      { type: 'neu', text: 'Szenario-Saisons: Zinswende, KI-Blase, Energiekrise, Rezession, Schuldenkrise.' },
      { type: 'neu', text: 'Frühindikatoren (Einkaufsmanagerindex, Klimaindex) und Lieferketten: Schocks springen auf andere Branchen über.' },
      { type: 'neu', text: 'Clans mit gemeinsamen Fonds und K.-o.-Turniere.' },
      { type: 'besser', text: 'Nachrichten werden viel genauer ausgewertet: Themen wie Ölpreis, Zinsen, Inflation, Dollar, Gold, Zölle und Krisen wirken direkt auf die passenden Märkte. Verneinungen („keine Rezession“) werden erkannt, doppelte Meldungen wirken schwächer. Unter jeder Meldung zeigt „Warum?“ die Begründung.' },
      { type: 'neu', text: 'Optional bewertet ein Sprachmodell die Meldungen (falls vom Betreiber eingerichtet).' },
      { type: 'neu', text: 'Hell- und Dunkelmodus (oder automatisch nach Systemeinstellung).' },
      { type: 'neu', text: 'Versionsnummer und dieses Änderungsprotokoll; das Spiel lädt sich nach einem Update selbst neu.' },
      { type: 'besser', text: 'Ordermaske: Gebührenschätzung unterscheidet Maker und Taker; bedingte Orders außerhalb des Handels werden als „vorgemerkt“ angezeigt.' },
    ],
  },
  {
    version: '0.3.0', date: '2026-12-03', title: 'Echtzeit-Börse',
    items: [
      { type: 'neu', text: 'Echter Handelstag mit Vorbörse, Eröffnungs- und Schlussauktion sowie Volatilitätsunterbrechungen.' },
      { type: 'neu', text: 'Neue Ordertypen: Stop, Stop-Limit, Trailing Stop, OCO und zeitlich begrenzte Orders.' },
      { type: 'neu', text: 'Parlament mit Abstimmungen über Gesetze, die Branchen bewegen.' },
      { type: 'neu', text: 'Battles gegen andere Spieler, Ligen, Erfolge, Community-Funktionen und Ereigniskalender.' },
    ],
  },
  {
    version: '0.2.0', date: '2026-12-03', title: 'Leerverkauf und Quartalszahlen',
    items: [
      { type: 'neu', text: 'Leerverkauf mit Margin, Quartalszahlen der Unternehmen, Handelsunterbrechungen und Börsenaufsicht.' },
      { type: 'besser', text: 'Bessere Darstellung auf dem Handy.' },
    ],
  },
  {
    version: '0.1.0', date: '2026-12-03', title: 'Erste spielbare Version',
    items: [{ type: 'neu', text: 'Börsenspiel mit Orderbuch, Wirtschaft, Zentralbank und echten Nachrichten.' }],
  },
];
