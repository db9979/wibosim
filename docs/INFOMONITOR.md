# Infomonitor (E-Ink): Xteink X3 als WiBoSim-Anzeige

Ein Xteink X3 (E-Ink-Lesegerät, ESP32-C3, Display 792 × 528 Pixel) bekommt eine eigene Firmware und zeigt danach bis zu zwanzig
Seiten des Spielers gleichzeitig (Auswahl aus allen Seiten unten, siehe „Seitenzahl“) – auch wenn WiBoSim nirgends offen ist:

| Seite | Inhalt |
|---|---|
| Markt & Depot | WIBO-10 mit Tagesverlauf, Börsenstatus, Depotwert und Tagesveränderung, größte Bewegungen im Depot (sonst im Markt) |
| Meldungen & Termine | Kopfzeile mit Wochentag und Datum (keine zweite Uhrzeit neben dem Stand); wichtigste Meldung, weitere Schlagzeilen (eigene Werte und Ad-hoc zuerst), nächster großer Termin, Termine der Woche |
| Meine Firma & Clan | eigene Firma (Kurs, Rang, Bewertung, Vertrauen, Quartalsfortschritt) und Clan (Rang, Fonds) |
| Aufgaben & Ligen | Ligaplatz mit Veränderung seit gestern (die Stufe steht nur in der Kopfzeile), Tagesaufgaben mit Fortschritt, laufendes Battle |
| Merkliste | gemerkte Werte (Stern unter Handel) in der Reihenfolge des Spielers: Kürzel, Name, Kurs, Veränderung mit Pfeil und Vorzeichen, Tagesverlauf, Markierung „Depot“/„Short“; bis 9 Werte, sonst 8 und „+N weitere“; außerhalb der Handelszeit vorbörsliche Indikation („Ind.“) bzw. Schlusskurs |
| Morgen-Briefing (zuschaltbar, `briefing`) | Eröffnung mit Countdown, WIBO-10 (vorbörslich als Indikation), bis 5 Depot- und Merklistenwerte (Depot zuerst, nach Wert) mit vorbörslicher Indikation („Ind.“) bzw. Schlusskurs, wichtigste Meldung seit Börsenschluss (Ad-hoc und eigene Werte zuerst), Termine des (nächsten) Handelstags: eigene Werte sowie Konjunktur und Zinsentscheid. Gibt es eine offene WIBO-10-Frage des Prognose-Tippspiels, steht darunter der **Tagestipp** (Frage, eigener Tipp, Tippschluss; dafür ein Wert weniger) – ab Firmware 1.5.0 per Taste abzugeben (siehe „Ab Firmware 1.5.0: Aktionen per Taste“). Wahlweise das **Nachtbild** in der Nachtruhe (oben rechts „Nachtruhe bis 7:00“, ohne Seitenpunkte) – auch wenn die Seite nicht eingeschaltet ist |
| Abendbilanz (zuschaltbar, `abend`) | dein Tag: Depot ± in Euro und Prozent, Depotwert und Saisonrendite, beste und schwächste Position (Euro und Prozent), erledigte Tagesaufgaben mit XP, Ligaplatz mit Veränderung seit gestern, WIBO-10 heute. Im Handel als „Zwischenstand“, am Wochenende „Letzter Handelstag“ |
| Benachrichtigungen (zuschaltbar) | die eigenen Benachrichtigungen der letzten 24 Stunden mit Uhrzeit, neue markiert (siehe „Benachrichtigungen“) |
| Kurse (zuschaltbar, `kurse`) | bis 4 Kursbilder: die größten Depotwerte (höchstens 2, wenn die Merkliste Werte hat) und die Merkliste. Je Wert Kürzel, Name, Kurs, Veränderung (Basis wie im Spiel, `dayChangePct`) und ein Kursbild als scharfe 1-Bit-Linie mit Achsenmarken rechts (Hoch, Tief, letzter Kurs schwarz hinterlegt), gestrichelt der Vortagesschluss, die Fläche darunter und die Abendhandels-Zone hinterlegt (Raster bzw. Hellgrau, abschaltbar). Zeitraum Tag (Minutenkerzen der Sitzung auf fester Zeitachse mit Uhrzeiten aus den echten Sitzungszeiten, z. B. 9:00, 12:00, 15:00, 17:30; WiboCoin 24 Stunden mit Marken alle 6 Stunden; im Handel füllt sich das Bild von links; fehlen Kerzen ab der Eröffnung, steht „Verlauf ab 12:30“ im leeren Bereich), 1 Woche oder 1 Monat (Tagesschlusskurse, gestrichelt der Schluss davor). Nach dem Schluss reicht die Achse bis zum Ende des Abendhandels (22:00) und über die Fenster des Wochenendhandels: senkrechte Marke „Schluss“, außerbörsliche Kurse rechts davon dünn gepunktet. Eine klare Kurszeile: ohne außerbörslichen Kurs groß „Schluss“ mit Tagesveränderung, darunter ausgeschrieben „Eröffnung morgen voraussichtlich …“ (Indikation); mit Abend-/Wochenendkurs (`s.ah`) groß dieser Kurs, gekennzeichnet „Abendhandel“/„Wochenendhandel“, mit Veränderung zum Schluss, darunter „Schluss …“. Nach dem Abendhandel, nachts, in der Vorbörse und am Wochenende außerhalb des Wochenendhandels (Morgen-Modus) zeigt das Kursbild den ganzen Tag samt Abend und rechts die erwartete Eröffnung als Pfeil, darunter „Eröffnung Do 9:00 voraussichtlich …“. Kopfzeile: „Abendhandel bis 22:00“ nur, wenn ein gezeigter Wert einen Abendkurs hat, sonst „Börse zu · Eröffnung Do 9:00“ |
| Großanzeige (zuschaltbar, `gross`) | ein Wert riesig, lesbar aus der Entfernung: Depotwert (mit Tages-Euro, Saisonrendite, Positionen) oder ein Kürzel (Kurs, Tagesveränderung wie im Spiel, Kursbild des Tages); darunter die Art des Kurses (Börsenkurs, Schlusskurs, außerbörslich); der Börsenstatus steht nur in der Kopfzeile, der Stand nur in der Fußzeile (früher zusätzlich als schwarzer Kasten bzw. „Stand“ im Inhalt). Die Depotzeilen nutzen den Platz bis zur Fußzeile |
| Battle live (zuschaltbar, `battle`, **nur während eines laufenden Battles**) | Gegner, Modus, Platz (1 oder 2), Abstand in Punkten, beide Renditen (Wochenend-Modi: Wertung) als Balken um die Nulllinie, Restzeit und Ende, ruhende Battle-Uhr, Battle-Depot; im Clan der Fortschritt des Clan-Wochenziels „Feierabend“ |
| Abend- & Wochenendhandel (zuschaltbar, `abendhandel`, **nur außerhalb der Börsenzeit**: geschlossen oder Vorbörse) | Abend- bzw. Wochenendhandel bis …, Vorbörse und Eröffnung mit Countdown; bis 5 Depot- und Merklistenwerte (ohne Krypto) mit Indikation zur Eröffnung, außerbörslichem Kurs mit Zeit, Schluss mit Tagesveränderung und Geld/Brief des Market Makers (`g.ex.eveningQuote`) |
| Bedienung: Tasten / Gesten & Tipps (zuschaltbar, `bedienung`, `gesten`) | Kurzanleitung auf zwei Seiten: Aufwecken, Schnellwahl und alle Tasten mit Haltezeiten; Gesten beim Einschalten und Tipps. Wer `bedienung` vor der Teilung gewählt hatte, bekommt `gesten` direkt dahinter (`prefs`, solange `known` sie nicht kennt) (`eink/pages.js`) |
| Börsennachrichten (zuschaltbar, `boersennews`) | Marktlage (WIBO-10, Börsenstatus, positive/negative Meldungen heute) und börsenrelevante Meldungen der letzten 24 Stunden (Spielmeldungen und echte Weltnachrichten mit spürbarer Wirkung auf Wiborien, keine Redaktion; echte Meldungen tragen ein Regionsschild Inland/Europa/USA/Asien/Weltmarkt, die Wirkung auf Wiborien in Prozent und die Quelle): Depot- und Merklistenwerte zuerst, dann Wirkungsstärke, dann Zeit. Je Meldung Uhrzeit, Rubrik-Schild, Überschrift (2 Zeilen), bis 3 Kürzel mit Tagesveränderung, Wirkung (Stimmung, Themen, Branchen), Markierung DEPOT/MERKLISTE; Rest als Einzeiler und „+N weitere“ (`eink/bizpages.js`) |
| Chefbüro (zuschaltbar, `chef`, **nur mit eigener Firma**) | Aufbau wie die Übersicht unter „Meine Firma“ (`eink/chefpage.js`): Foto des Firmensitzes (Bildmodell, sonst die Zeichnung aus `art/v3/firma.js`; 130 px hoch, bei großer Schrift 100 px, bei sehr großer keins), Name, Status und eigener Anteil, vier Kennzahlen mit Veränderung (Anteil im Depot, Ergebnis des Quartals, Kasse, Kurs bzw. vor dem Börsengang der Firmenwert nach `firmvalue.stakeTotal`), die dringendste Entscheidung mit bis zu drei Möglichkeiten und dem, was ohne Entscheidung gilt (derselbe Baustein wie im Spiel: `firm.decideView` → `firmchoice.js decisions`), Umsatz und Ergebnis je Quartal als Balken, dann übrige Entscheidungen und Termine, soweit Platz ist. Was als Entscheidung dasteht, erscheint nicht noch einmal als Termin. Warnzeile bei Bonität ab CCC und leerer oder knapper Kasse. Unterseiten: „Termine & Projekte“ und „Zahlen & Team“. Ohne Firma: Voraussetzung zum Gründen (`firm.canFound`) |
| Termine (zuschaltbar, `termine`) | die nächsten Spieltermine, gruppiert nach Heute, Morgen, Diese Woche: zuerst Hauptversammlung, Quartalszahlen und Dividenden der Depot- und Merklistenwerte (Markierung DEPOT/MERKLISTE), dann Battle-Ende, Fristen der eigenen Firma, Saisonende, Wahl und Zinsentscheid (`g.calendar`, `g.bat`, `firm.chefInfo`), dazu Produkttermine und Investorentage eigener Werte (`kind: corporate`); weitere als „+N weitere“. Bleibt unten Platz für mindestens zwei Zeilen, folgt „Neu bei deinen Werten“: bis 4 Ereignisse (Watchlist-Alarme des Tages, Mitteilungen der Firmen; `steckbrief.js watchEvents`). Takt mittel. Die frühere Seite `heute` („Heute: Termine & Watchlist“) ist darin aufgegangen (siehe „Seitenaufbau und Reihenfolge“) (`eink/morepages.js`) |
| Rangliste & Liga (zuschaltbar, `rangliste`) | eigener Platz in der Gesamtwertung und in der Liga (Stufe, Gruppe, Auf-/Abstiegsplätze), direkte Nachbarn darüber und darunter mit Abstand – Reihenfolge und Werte wie im Spiel: Wertungsrendite in Prozentpunkten, ohne Schwankungsabzug (`prog.riskOn`) Euro (Gesamt) bzw. Rendite (Liga), Top 3 der Saison, Clan-Platz im Clan; Saisonende als Datum, ohne Countdown. Ohne genug Trades: wie viele noch fehlen (`g.prog`, `g.clubs.ranking`) |
| Depot im Detail (zuschaltbar, `depotdetail`) | Depotwert mit Bargeld, Positionen und Saisonrendite; alle Positionen nach Wert (größte zuerst): Kürzel, Name, Stück, Einstand → Kurs, G/V in Euro und Prozent, Anteil am Depot als Balken; ab 12 Positionen der Rest als „+N weitere“ mit Summe |
| Wochenrückblick (zuschaltbar, `woche`, **nur vom Freitagsschluss bis zur Vorbörse am Montag**) | Wochenrendite gegenüber dem WIBO-10, Depotlinie der Woche (Schlusswerte seit Montag), beste und schwächste Position der Woche, Trades der Woche (Käufe, Verkäufe, geschlossene Trades mit Ergebnis), erreichte Erfolge, Platzänderung seit Wochenbeginn |
| Zeitung lesen (zuschaltbar, `zeitung`) | Lesemodus für die Börsenzeitung (Kopfzeile „Titelseite“, auf den Unterseiten „Seite 2 von 5“; Ausgabe und Nummer stehen nur im Zeitungskopf): Titelseite der aktuellen Ausgabe der „Schlussglocke“ (Abend-, Vorab-, Wochenend-, Sonntags-, Feiertags- oder Morgenausgabe; `g.press.issues`) mit WIBO-10, Aufmacher (mit Titelbild, sobald es gezeichnet ist; siehe „Szenenbilder“) und Inhaltsverzeichnis mit Seitenzahlen, darunter die Sonntagsausgabe „Firmen der Woche“ (`firmweek.js`), solange sie im Archiv ist. Die Zeitungsseiten sind **Unterseiten** (Taste kurz = umblättern): Artikel in 20-Pixel-Schrift, Rubrik, Überschrift, Text; lange Artikel laufen mit „(Fortsetzung)“ auf die nächste Seite. Höchstens 5 Zeitungsseiten (Tagesausgabe zuerst, „Firmen der Woche“ bis zu zwei); was nicht passt, endet mit „…“ und „Weiter im Spiel unter Zeitung“, im Inhaltsverzeichnis „im Spiel“. Ohne Ausgabe: Hinweis (`eink/lesepages.js`) |
| Bilder des Tages (zuschaltbar, `bilder`) | Die Illustrationen des Tages groß: zuerst das Titelbild des Aufmachers der aktuellen Ausgabe (bis 36 Stunden alt), dann Szenen zu den stärksten Spielmeldungen der letzten 24 Stunden, höchstens 6, je Motiv nur eines. Je Bild Rubrik, Überschrift, Zeitpunkt und Bildbeschreibung; echte Schlagzeilen kommen nie vor. Die Seite zeigt ein Bild (Bild i von n): auf Akku bleibt das beste stehen (kein neues Bild, spart Strom), mit „Diashow am Netzteil“ beim Laden alle 5 Minuten das nächste. Auch im Querformat (Bild links, Text rechts). Gibt es ein Foto vom Bildmodell, steht es statt der Zeichnung da, hochkant ganz in 16 : 9 (476 × 268), darunter die weiteren Bilder des Tages. Ist das Bild noch nicht gezeichnet, steht die Textfassung mit den weiteren Bildern des Tages da (`eink/bildpages.js`) |
| Firmen-Steckbrief (zuschaltbar, `steckbrief`) | Steckbrief einer Computerfirma (`steckbrief.js factCard`); Kopfzeile „Wert 1 von 6“ (Stelle in der Reihe), das Kürzel steht nur groß im Inhalt: Kürzel, Name, Kurs mit Tagesveränderung, Wochenlinie (Tagesschluss), Phase, Strategie, Vorstand mit Amtszeit, Note des Vorstandszeugnisses und Glaubwürdigkeit, bei Zahlungsschwierigkeiten zuerst die Warnung mit Frist (`npcdistress.js`), Umbau (Stufe 1–4 als Balken), Aktivist, Jahresprognose (Gewinn je Aktie, angehoben/gesenkt), nächste Termine. Wert: Anzeige-Einstellung `card` – ein Kürzel oder „reihum“ (Vorgabe): Übersicht = größter Depotwert, **Unterseiten** = weitere Depot- und Merklistenwerte (höchstens 5). Spielerfirmen und Rohstoffe: Hinweis „keine Aktie“/„Spielerfirma“; ohne Werte: Hinweis. QR-Code öffnet das Firmenporträt (`eink/lesepages.js`) |
| Politik & Volk (zuschaltbar, `politik`) | Regierung (Koalition, Regierungschef, Sitze), Umfragewerte der Parteien als Balken (Regierungsparteien schwarz, 5-%-Hürde gestrichelt; neueste Umfrage, sonst Prognose), anstehende Abstimmungen und Wahlen mit Tag und Uhrzeit (Parlamentswahl, Misstrauensvotum, Abstimmungsende und Stufen der Gesetzesvorlagen), Stimmung je Bevölkerungsgruppe mit Punkten, `moodWord` und `trendWord` (`popvoice.js`), Konsumklima, Auszug der Reportage „Stimmung in Wiborien“ (sonst des Stimmungsberichts), falls vorhanden; rechts oben die Bonität (`eink/lagepages.js`) |
| Konjunktur & Energie (zuschaltbar, `konjunktur`) | Leitzins mit letzter Entscheidung, nächster Sitzung der Zentralbank (Datum aus dem Kalender) und Markterwartung; Kacheln Inflation (mit Ziel), Wachstum (die Konjunkturlage steht nur in der Kopfzeile), Arbeitslosigkeit (Einkaufsmanagerindex); Strompreis (Tagesmittel der Energiedaten, Abweichung vom Normal) und Gaspreis (Kurs von Erdgas, Wochenveränderung) als Wochenlinie, Gasspeicher; Rohstoffe OEL, GOLD, WEIZ mit Kurs und Tagesveränderung (GAS nur oben bei der Energie, nicht zweimal; im Modell weiter alle vier). Ohne Stromdaten: Hinweis (`eink/lagepages.js`) |
| Berichtssaison (zuschaltbar, `berichtssaison`, **nur in der Woche der Quartalszahlen der Computerfirmen**) | wer heute und am nächsten Handelstag berichtet (Kürzel, eigene Werte schwarz hinterlegt), danach je Bericht der Saison: Überraschung gegenüber dem Konsens, Kursreaktion (am Berichtstag die Tagesveränderung, vor der Eröffnung die Indikation „Ind.“, sonst Schluss zu Schluss aus den Tagesbalken), Jahresprognose (angehoben, gesenkt, bestätigt, neu – nur wenn am Berichtstag gesetzt, `npcguide.js`) und Ton der Telefonkonferenz (häufigster Ton der Antworten, `npccall.js`). Depot- und Merklistenwerte zuerst, markiert DEPOT/MERKLISTE; bis 8 Berichte, sonst „+N weitere“ (`eink/eventpages.js`) |
| Orders & Risiko (zuschaltbar, `orders`) | Warnkasten bei Turbo nahe der Knock-out-Schwelle bzw. hoher Margin-Auslastung; Margin-Auslastung des Hauptdepots als Balken mit Marke an der Warnschwelle (Leerverkauft, Spielraum); Hebelprodukte (auch Battle-Depots): Turbos mit Abstand zur Knock-out-Schwelle in Prozent (nahe schwarz hinterlegt), Optionsscheine mit Restlaufzeit; offene Orders (Orderbuch und bedingte Orders) mit Abstand des Kurses zu Limit bzw. Auslöser in Prozent, nächste zuerst; heute ausgeführte Orders (Teilausführungen zusammengefasst). Löst den Ereignis-Sprung aus (siehe dort) |
| Kampagne & HV live (zuschaltbar, `kampagne`, **nur solange etwas läuft**) | eigene Aktionärskampagne bzw. eine, der man sich angeschlossen oder entgegengestellt hat (`playeractivist.js`): Forderung, Rolle, Unterstützung dafür und dagegen in Prozent der Aktien (Balken, Maßstab `pActFullPct`), Zusagen, Rückhalt, Weg (Gegenantrag auf der Hauptversammlung mit Stichtag oder Antwort des Vorstands) und Countdown dazu; Bieterkämpfe um gehaltene Werte (`corporate.js`): Gebot A gegen B mit Preis und Erfolgschance (`warOdds`), vorn liegendes Gebot schwarz, eigene Andienung, weißer Ritter, Ende der Annahmefrist mit Countdown. Höchstens zwei Einträge, eigene Kampagne zuerst |
| Abstimmungen (zuschaltbar, `abstimmung`) | offene Abstimmungen des Spielers: Hauptversammlungen mit Stimmrecht (je Tagesordnungspunkt, auch Gegenanträge von Aktionären) und laufende Aktionärskampagnen zu eigenen Aktien. Oben groß der nächste Punkt ohne eigene Stimme (Versammlung, Punkt x von y, Frist, Beschreibung, Empfehlung des Stimmrechtsberaters), darunter die Liste mit „jetzt“, „offen“ bzw. der abgegebenen Stimme. Ab Firmware 1.5.0 per Taste: dafür, dagegen, Enthaltung; ältere Firmware zeigt den Hinweis auf das Spiel (`eink/actions.js`) |
| Karte von Wiborien (zuschaltbar, `karte`) | Karte in Graustufen mit den sechs Regionen (Grundkarte aus `public/js/art/geopaths.js`, Namen aus `geodata.js`; Meer und See als Raster bzw. Hellgrau wie „Flächen in Kursbildern“), Sitze der Werte im Depot (gefüllter Punkt) und auf der Merkliste (Ring), die eigene Firma als Raute mit schwarz hinterlegtem Kürzel; Kürzel neben den wichtigsten Sitzen, soweit Platz ist. Je Region ein Schild mit dem Namen; darunter die Zeichenerklärung und je Region Wetter (Symbol, Wort, Temperatur des Tages, `geo.js geoView`) und die eigenen Kürzel – das Wetter steht nur in dieser Liste (früher zusätzlich auf den Schildern), dadurch bleibt auf der Karte mehr Platz für Kürzel. Lage der Sitze wie auf der Karte im Spiel (`map.js placeFirms`); bringt eine Firma eigene Koordinaten mit, gelten diese, ohne Lage der Beschriftungspunkt der Region. Keine Ortsnamen auf dem Bild (`eink/zusatzpages.js`) |
| Saisonkurve (zuschaltbar, `saison`) | Depotwert und Saisonrendite groß, Platz in der Saisonwertung; Linienbild seit Saisonstart: dein Depot (dick, durchgezogen), WIBO-10 auf das Startkapital umgerechnet (gestrichelt), die Spieler direkt über (gepunktet) und unter dir (Strich-Punkt) – nur nach Strichart unterschieden, also auch im Schwarzweißbild lesbar, am Linienende beschriftet (deshalb im Hochformat ohne eigene Zeichenerklärung; im Querformat steht sie neben dem Bild), Startkapital als Bezugslinie. Oben rechts Platz bzw. fehlende Trades und Saisonrendite; darunter drei Kacheln: bester Wert, größter Rückgang vom Höchststand, Abstand zum WIBO-10 in Prozentpunkten (große Schrift: Zeilen statt Kacheln). Verlauf aus `seasonTrack` bzw. `eqHist`, Index aus dem Saisonrückblick (`seasonreview.js`), höchstens 60 Punkte je Linie (`eink/zusatzpages.js`) |
| Clan & Freunde (zuschaltbar, `freunde`) | die neuesten Beiträge der Clan-Pinnwand (bis 3) und die letzten Direktnachrichten (bis 4, „NEU“ bei Ungelesenem, „Du:“ vor eigenen) mit Absender, Zeit und kurzem Auszug. Nur lesen: Die Anzeige markiert nichts als gelesen. Nur die eigenen Unterhaltungen des Gerätebesitzers; Beiträge und Nachrichten blockierter, gesperrter und stummgeschalteter Spieler fehlen, ebenso archivierte und gelöschte Unterhaltungen. Unterseiten: die Pinnwand ausführlicher, dann je Unterhaltung die letzten Nachrichten (`eink/zusatzpages.js`) |
| Begriff des Tages (zuschaltbar, `begriff`) | jeden Tag ein Begriff aus dem Glossar (`public/js/helptext.js` `TERMS`, Auswahl aus Handel, Kennzahlen, Firmen und Wirtschaft) – reihum, fest je Tag und Spieler, kein Zufall: Kurzfassung, Anfang der ausführlichen Erklärung, ein Beispiel **an deinem Depot**, wenn es passt (KGV, Dividende, Klumpenrisiko, Meldeschwelle, Kaufkraft, Rendite, Rating, Quartalszahlen …, gerundet), sonst das Beispiel des Glossars, „Im Spiel“ und verwandte Begriffe. Unterseiten: ausführliche Erklärung und bis zu zwei verwandte Begriffe (`eink/zusatzpages.js`) |

| Battle-Einladungen (zuschaltbar, `einladung`) | offene Einladungen zum Battle: Gegner groß, Modus mit Beschreibung, Dauer („60 Min. Battle-Zeit“, bei Wochenend-Modi „Wertung am nächsten Handelstag“), Elo beider Seiten, Frist; darunter bis zu drei weitere Einladungen. Ab Firmware 1.5.0 per Taste annehmen oder ablehnen (siehe „Battle-Einladungen, Tippspiel, Order freigeben“); läuft schon ein Battle, nur ablehnen |
| Tippspiel (zuschaltbar, `tipps`) | offene Fragen des Prognose-Tippspiels (alle Arten: WIBO-10, Zinsentscheid, Zahlen, Börsengang, WiboCoin, beste Branche) mit Antworten als Liste und Punkten bei Treffer/Fehltipp (Sicherheit „normal“), dazu im laufenden Montags-Tipp-Battle die Eröffnungskurse: tiefer / gleich / höher als der Schluss (±1 %). Tippschluss oben rechts. Ab Firmware 1.5.0 per Taste: Auswahl wechseln, abgeben, nächste Frage |
| Order freigeben (zuschaltbar, `freigabe`) | eine im Spiel vorbereitete Order („Am Infomonitor freigeben …“ im Orderformular): Kauf/Verkauf, Stück, Wert, Ordertyp (Limit bzw. Market), Gültigkeit, Kurs jetzt mit Bewegung seit der Vorbereitung, Gegenwert, Börsenstatus, Ablauf der Freigabe. Ab Firmware 1.5.0 mit doppeltem Druck senden. **Nie freie Ordereingabe am Gerät** |
| Countdown (zuschaltbar, `countdown`) | der nächste Termin groß, lesbar aus einigen Metern: Eröffnung, Schlussauktion, Handelsschluss, Ende des Abend-/Wochenendhandels, Battle-Ende bzw. Abgabeschluss und Wertung eines Wochenend-Battles, die Parlamentswahl in der Woche davor – der früheste zuerst, als „H:MM“ in der eingebauten Schrift der Firmware. Darunter die folgenden Termine mit Uhrzeit. Ab Firmware 1.9.0 zählt das Gerät die großen Ziffern ohne WLAN weiter (Uhr-Feld `cg`), ältere zeigen den Stand des letzten Abrufs |

### Seitenaufbau und Reihenfolge

**Reihenfolge** (`PAGES` in `eink/pages.js`): ab Werk eingeschaltet sind Markt & Depot, Merkliste, Meldungen & Termine,
Aufgaben & Ligen und Meine Firma & Clan – in dieser Reihenfolge (Überblick zuerst; die Firmenseite, die ohne Firma und Clan
fast leer ist, zuletzt). Die zuschaltbaren Seiten stehen in der Liste im Spiel nach Themen: Börse & Depot (Kurse, Großanzeige,
Depot im Detail, Orders & Risiko, Morgen-Briefing, Abend- & Wochenendhandel, Abendbilanz, Wochenrückblick, Saisonkurve),
Nachrichten & Termine (Benachrichtigungen, Börsennachrichten, Termine, Berichtssaison, Zeitung, Bilder des Tages,
Steckbrief), Spiel & Gemeinschaft (Rangliste & Liga, Battle live, Chefbüro, Clan & Freunde, Kampagne & HV live,
Abstimmungen, Battle-Einladungen, Tippspiel, Order freigeben, Countdown), Wiborien (Politik & Volk, Konjunktur & Energie, Karte) und Wissen & Gerät (Begriff des Tages, Bedienung).
Gespeicherte Auswahlen behalten ihre Reihenfolge; nur Spieler ohne eigene Auswahl bekommen die neue.

**Aufbau jeder Seite:** Kopfzeile „WiBoSim · Titel“ und rechts die Lage (Börsenstatus, Datum, Platz, Stelle in der Reihe),
darunter groß der Hauptwert, dann die Details absteigend, unten Stand, Seitenzahl und QR-Code. **Jeder Wert steht nur einmal
auf dem Bild:** Was die Kopfzeile zeigt (Börsenstatus, Stufe, Kürzel, Ausgabe, Konjunkturlage), wiederholt der Inhalt nicht,
und neben dem „Stand“ der Fußzeile steht keine zweite Uhrzeit. Texte richten sich nach der gezeichneten Schriftgröße (auch
Groß/Sehr groß: Benachrichtigungen, Kurse und Chefbüro rücken Zeilen auseinander statt zu überlappen).

**Zusammengelegte Seiten** (`PAGE_MOVED` in `eink/devices.js`): Eine entfernte Seiten-ID verschwindet nicht ersatzlos,
sondern wird auf ihre Nachfolgerin abgebildet – in der gespeicherten Auswahl (an derselben Stelle; war die Nachfolgerin schon
gewählt, bleibt sie an ihrem Platz und es gibt keine Doppelung), in Lieblingsseite und Tageszeit-Profilen, beim Speichern
(`PUT /api/eink/prefs`) und in der Vorschau (`/api/eink/preview/<alte ID>`). So bekommt kein Gerät eine unbekannte oder leere
Seite.

| alte Seite | Nachfolgerin | Grund |
|---|---|---|
| `heute` („Heute: Termine & Watchlist“) | `termine` | dieselben Termine eigener Werte wie „Termine“ (und „Meldungen & Termine“); die Ereignisse eigener Werte und die Produkttermine/Investorentage stehen jetzt auf „Termine“ |


**Nachtbild** (Anzeige & Takt › Anzeige › Nachtbild): ab Werk das **Tagesfazit** – großer Depotwert, Tagesergebnis, ein Satz zum
Tag (gegenüber dem WIBO-10), die Depotlinie der Woche als ruhige Grafik und „Nachtruhe bis 7:00“ –, wahlweise das Morgen-Briefing.
Es wird nur einmal zu Beginn der Nachtruhe gezeichnet.

**Urkunde** (abschaltbar unter Anzeige): Nach einem Stufenaufstieg oder am Saisonende zeigt das Gerät beim nächsten
angezeigten Abruf einmal statt der Seite eine Urkunde mit Rahmen, Namen, neuer Stufe bzw. Saisonplatz (mit Liga und Rendite)
und Datum. Vorabrufe und Nachtbilder lösen sie nicht aus; es warten höchstens drei, danach geht es normal weiter
(`p.eink.award`). Keine Änderung an Gerät oder Firmware nötig.

**Akku-Kurve** (Infomonitor › Diagnose › Akku): bis 30 Tage je Gerät, höchstens ein Punkt je Stunde (`eink_devices.bh`, beim
Laden mit Ladekennung aus X-Diag). Der Verbrauch in %/Tag und mAh/Tag (650 mAh) wird nur aus Entladezeiten gemessen – Ladezeiten
und Pausen über 36 Stunden zählen nicht –, daraus die Prognose mit Datum. Dazu eine Schätzung, was am meisten Strom kostet
(„Seite Kurse im 5-Minuten-Takt: ca. 45 % des Verbrauchs“): Weckabrufe je Seite und Takt, Tastendrücke, gemeldete WLAN-, Zeichen-
und Wachzeiten (`eink_devices.use`) mit Datenblatt-Strömen (WLAN 90 mA, Zeichnen 25 mA, Warten 15 mA, Tiefschlaf 0,05 mA;
`eink/akku.js`).

Ein **Meldungsband** über den Seiten gibt es seit 0.133.1 nicht mehr (es störte beim Lesen, und es kommt auch nicht wieder);
Benachrichtigungen stehen nur auf der Seite „Benachrichtigungen“. Damit eilige Meldungen auch ohne diese Seite ankommen, gilt
**„Eilige Meldungen einmal als eigene Seite zeigen“** (Übersicht › Benachrichtigungen, ab Werk an, `p.eink.noteAuto`,
`PUT /api/eink/prefs {noteAuto}`): Wartet eine eilige Meldung (Margin, Kursalarm, ausgeführte Order – `EINK_URGENT`), die das
Gerät noch nie gezeigt hat, zeigt es beim nächsten angezeigten Abruf einmal die Seite „Benachrichtigungen“ statt der
angefragten Seite – wie die Urkunde: Seitennummer, `X-Page`/`X-Pages` und Seitenliste (`X-Page-Set`) bleiben unverändert,
`X-Page-Id` ist `benachrichtigungen`. Danach gelten die eiligen Meldungen als gezeigt, und die Reihe läuft normal weiter.
Kein schnellerer Takt (der Takt richtet sich nach der eigentlichen Seite), nicht in der Nachtruhe, nicht bei Vorabrufen und
im Sammelabruf (dort ohne die Unterseiten der verdrängten Seite), nicht zugleich mit Urkunde oder Ereignis-Sprung (dann beim
nächsten Abruf). Ist die Seite „Benachrichtigungen“ eingeschaltet, wird nichts eingeschoben. Nicht eilige Meldungen erzwingen
nie eine Seite. Ohne Tastendruck kann der Zwischenspeicher des Geräts an diesem Platz bis zum nächsten Abruf die
Benachrichtigungen zeigen. Dazu – abschaltbar –
ein **QR-Code** unten rechts, der den passenden Bereich im Spiel öffnet (siehe „QR-Codes“).

**Grundsatz: Der Server rendert, das Gerät zeigt nur an.** Das Gerät kennt kein Spiel, keine Kurse und keine Logik; es lädt ein
fertiges Bild, schreibt es ins Display und schläft bis zur nächsten Aktualisierung. Neue Inhalte brauchen deshalb nie ein
Firmware-Update.

Code: Server `server/src/eink/` (Seiten `pages.js`, weitere Seiten, Anzeige-Einstellungen und QR-Codes `livepages.js`, `bizpages.js`, Chefbüro `chefpage.js`, `morepages.js`, Zeitung und Steckbrief `lesepages.js`, Politik und Konjunktur `lagepages.js`, Karte, Saisonkurve, Clan & Freunde und Begriff des Tages `zusatzpages.js`, Berichtssaison, Orders & Risiko und Kampagne `eventpages.js`, Akku-Auswertung `akku.js`) und
`server/src/routes/eink.js`, Spieler-Oberfläche `server/public/js/infomonitor.js`,
Admin `server/public/js/admineink.js`, Firmware `firmware/xteink-x3/`, Tests `server/src/eink.test.js`, `einknotes.test.js`, `einkakku.test.js` (Taktung, Nachtruhe, Akku, neue Seiten), `einklive.test.js` (Kurse, Großanzeige, Battle live, Abend- & Wochenendhandel, QR-Codes), `einkbiz.test.js` (Börsennachrichten, Chefbüro samt Unterseiten), `einkueberlapp.test.js` (kein Text auf Text: jede Seite, jede Schriftgröße, hoch und quer), `einkmore.test.js` (Termine mit Ereignissen eigener Werte und Umzug der Seite „Heute“, Rangliste & Liga, Depot im Detail, Wochenrückblick, Tagesfazit, Urkunde, Akku-Auswertung), `einklese.test.js` (Zeitung, Steckbrief, Politik & Volk, Konjunktur & Energie, Seitenzahl), `einkzusatz.test.js` (Karte, Saisonkurve, Clan & Freunde, Begriff des Tages), `einkevent.test.js` (Berichtssaison, Orders & Risiko mit Risiko-Sprung, Kampagne & HV live, Seitenpunkte bei vielen Seiten).

## Für Spieler

Alles steht im Spiel unter **Einstellungen › Infomonitor** (auch im Kontomenü) und im Handbuch-Kapitel „Infomonitor (E-Ink)“.

1. **Firmware installieren** – am Rechner mit Chrome oder Edge (Web Serial; Safari, Firefox und Handys können das nicht).
   Gerät per USB-C anschließen, „Firmware installieren“, Anschluss „USB JTAG/serial“ bzw. „ESP32-C3“ wählen. Die Originalfirmware
   wird ersetzt. „Alles löschen“ löscht zusätzlich gespeicherte WLANs und Kopplung.
2. **WLAN einrichten** – das Gerät öffnet das WLAN `WiBoSim-Monitor` mit Einrichtungsseite (Captive Portal, sonst
   `http://192.168.4.1`): WLAN (2,4 GHz), Passwort und – falls nicht beim Bauen eingetragen – die Adresse des Spiels.
   Bis zu **fünf WLANs** lassen sich speichern (z. B. Zuhause und Büro); das Gerät nimmt automatisch ein verfügbares
   (siehe „Mehrere WLANs und Standortwechsel“). „Fertig – jetzt verbinden“ schließt das Einrichtungs-WLAN und verbindet.
3. **Koppeln** – das Display zeigt einen sechsstelligen Code (10 Minuten gültig) und einen QR-Code, der das Spiel mit
   eingetragenem Code öffnet. Code im Spiel eingeben, fertig.

Bedienung: Tasten blättern vor/zurück, langer Druck lädt alle Seiten sofort neu. **Ausschalten** (ab Firmware 1.2.1): den
Einschaltknopf 3 Sekunden halten (ab 1.2.3 auch aus dem Tiefschlaf: der Druck weckt, das Halten schaltet aus) – das Display zeigt „Ausgeschaltet“, das
Gerät holt keine Bilder mehr, bis der Einschaltknopf wieder kurz gedrückt wird. Ein E-Ink-Bild bleibt auch ohne Strom stehen;
jedes andere Bild heißt also „an“. Im Spiel steht beim Gerät „an · nächster Abruf bis …“ (oder „an · Nachtruhe bis …“);
meldet es sich 15 Minuten nach dem angekündigten Abruf nicht, steht dort „meldet sich nicht – ausgeschaltet, ohne WLAN oder
Akku leer“. Nach 10 Minuten ohne Tastendruck zeigt das
Gerät wieder Seite 1. Der Einschaltknopf weckt das Gerät aus dem Tiefschlaf und blättert eine Seite weiter. Wach (und damit für
die Seitentasten bereit) ist es ab Firmware 1.2.0 nach Einschaltknopf, Tastendruck oder Start 30 Sekunden, nach einem von
selbst geholten Bild nur 3 Sekunden. Ab 1.2.0 zeichnet ein Tastendruck die Nachbarseite **aus dem Flash-Zwischenspeicher, ohne
WLAN** (siehe „Seiten-Zwischenspeicher“); nur ohne frische Kopie verbindet es das WLAN neu (Schnellstart, etwa 1–2 Sekunden).
**WLANs verwalten:** „Zurück“ gedrückt halten, den Einschaltknopf kurz drücken und „Zurück“ noch 3 Sekunden halten – das
Gerät öffnet das Einrichtungs-WLAN (15 Minuten, Passwort auf dem Display). Das Gerät wacht nur über den Einschaltknopf auf;
„Zurück“ wird deshalb direkt nach dem Start abgefragt (beim Einschalten mit dem Knopf oder nach Einstecken/Neustart).
**Werkseinstellungen:** die Seitentaste „Weiter“ gedrückt halten, den Einschaltknopf kurz drücken und „Weiter“ noch 10 Sekunden halten (löscht alle WLANs und die Kopplung). Ab 1.2.3 zählt dabei nur die Seitentaste – langes Halten des Einschaltknopfs schaltet aus und setzt nie zurück.

### Gesten, Selbsttest und Geräte-Einstellungen (ab Firmware 1.3.0)

Alle Gesten gelten, solange das Gerät **wach** ist (erst den Einschaltknopf kurz drücken). Seitentasten wecken das Gerät nie
aus dem Tiefschlaf (unverändert, siehe `WIBO_WAKE_ADC_PINS`). Die Gesten beim Start (WLANs verwalten, Werkseinstellungen)
bleiben wie oben; die neuen Gesten werden erst nach dem Start im Wachbetrieb ausgewertet und kollidieren deshalb nicht.

**Halteleitung (ab Firmware 1.4.1).** Auf Akku meldete sich das Gerät nach dem Einschlafen nicht mehr von selbst; nur der
Einschaltknopf startete es neu. Auf den Xteink-C3-Boards hängt an GPIO13 die Halteleitung der Stromversorgung. Die
CrossPoint-Firmware bzw. das freeink-SDK beschreibt sie als Akku-MOSFET und hält sie über `gpio_hold_en` fest. Unsere
Firmware fasste den Pin nicht an. Im Tiefschlaf verlor er damit seinen Pegel, und vermutlich fiel dabei der Akkustrom ab. Ab 1.4.1 treibt `hw::begin()` die Leitung
sofort HIGH, `hw::deepSleep()` hält sie durch den Schlaf (`gpio_hold_en` + `gpio_deep_sleep_hold_en`). Abschaltbar mit
`WIBO_PIN_LATCH -1`. Prüfen lässt es sich am Server: Weckgrund „Zeitgeber“ auf Akku statt nur Tastendrücke. Ab 1.4.2 löst `hw::begin()` nach jedem Aufwachen alle Pin-Sperren (`gpio_deep_sleep_hold_dis` und `gpio_hold_dis` je Pin außer den Flash-Leitungen). Ein fehlgeschlagenes Update zeigt „Update fehlgeschlagen“, statt „wird installiert“ stehen zu lassen. Ab 1.4.3 schickt der Server bei der Einstellung „Sofort“ zusätzlich `X-Update-Now: 1`. Das Gerät installiert dann auch nach einem Tastendruck, statt auf einen zeitgesteuerten Abruf zu warten. Ab 1.4.4 meldet die Firmware den Grund eines misslungenen Updates und die Nummer der Wachphase in `X-Diag`; der Server zählt die Weckgründe je Gerät und warnt, wenn es am Akku nicht von selbst aufwacht (Abschnitt „Weckgrund und Grund eines misslungenen Updates“).

| Geste | Wirkung |
|---|---|
| Seitentaste kurz | blättern |
| Seitentaste 0,9 s bis unter 3 s („Weiter“) bzw. unter 5 s („Zurück“) | alle Seiten neu laden (wie bisher „langer Druck“) |
| **„Weiter“ mindestens 3 Sekunden halten** | **Meldung im Band als erledigt markieren** – sie gilt dann auch im Posteingang des Spiels als gelesen; das Bild wird sofort neu geladen (Band zeigt die nächste offene Meldung). Ohne offene Meldung passiert nichts außer dem Neuladen. Seit 0.133.1 gibt es kein Band mehr, die Taste lädt also nur neu; die Tastenhilfe nennt sie seit 0.264.0 nicht mehr. |
| **„Zurück“ mindestens 5 Sekunden halten** | **Selbsttest** (nur wenn dabei der Einschaltknopf nicht gedrückt ist) |
| Einschaltknopf 3 Sekunden | ausschalten (wie bisher) |
| ab Firmware 1.5.0 auf Seiten mit Aktionen: „Weiter“ 1 s, „Zurück“ 1 s, „Zurück“ 3 s (2,5 bis unter 5 s) | Aktion statt Neuladen (Tagestipp, Abstimmung; siehe „Ab Firmware 1.5.0: Aktionen per Taste“). Neu laden dort mit dem Einschaltknopf 1 s |

Die Geste wird beim Loslassen ausgewertet: Wer „Weiter“ 3 Sekunden hält, bekommt nie ein zusätzliches Neuladen dazu.

**Selbsttest** zeigt eine Liste und schickt sie als Bericht an den Server (Einstellungen › Infomonitor › Gerät › Diagnose):
Firmware und Partition, Weckgrund und Neustartgrund, Rohspannungen beider Tastenleitern mit erkannter Taste und den
Grenzen aus `config.h`, Ladestandsmesser BQ27220 (Ladestand, Spannung, Strom, Mittelstrom, Temperatur, lädt ja/nein), WLAN
(SSID, Signal, Kanal), freier Arbeitsspeicher (auch kleinster und größter Block), freier App-Bereich im Flash, belegter
Seitenspeicher, die Zeiten des letzten Abrufs (WLAN, Abruf, Zeichnen, wach), Teilaktualisierung und Graustufen-Wahl.
Bedienung im Selbsttest:

| Taste | Wirkung |
|---|---|
| Seitentaste kurz | Spannung dieser Taste messen und anzeigen (wird für den Bericht gesammelt) |
| „Zurück“ lang | Bericht erneut senden |
| „Weiter“ lang | Graustufen einmessen (siehe „Graustufen“) |
| Einschaltknopf kurz, oder 3 Minuten nichts | Selbsttest beenden (wurden Tasten gemessen, geht der Bericht noch einmal mit) |

**Geräte-Einstellungen im Spiel** (Einstellungen › Infomonitor › Gerät › „Geräte-Einstellungen“, je Gerät; das Gerät
übernimmt sie beim nächsten Abruf über die Kopfzeile `X-Config`):

| Einstellung | Vorgabe | Wirkung |
|---|---|---|
| Teilaktualisierung (Test) | aus | nur die geänderten Zeilen neu zeichnen (siehe „Teilaktualisierung“) |
| volles Bild alle N Bilder | 10 | nach so vielen Teilbildern wieder voll (2–50 im Spiel, 1–100 im Protokoll) |
| Diashow am Netzteil | aus | beim Laden alle X Minuten weiterblättern (1, 2, 5, 10, 15, 30; Vorgabe 2) |
| Akku-Warnung | ab 15 % | Benachrichtigung (aus, 10, 15, 20, 25, 30 %) |
| Graustufen erlauben | an | aus = das Gerät zeigt immer schwarzweiß, auch wenn am Gerät Graustufen gewählt sind (ab dem nächsten Start) |

Unter „Diagnose“ stehen die letzten drei Selbsttest-Berichte, die Kennwerte des letzten Abrufs, die zuletzt gemessenen
Tastendrücke mit Spannungen, Ereignisse (Akku-Warnung, Update, Rückfall) und – nach einem misslungenen Update – „Update erneut
versuchen“.

### Seitentasten auf Akku und Tasten einmessen (ab Firmware 1.3.1)

**Ursache „Tasten gehen nur am USB“ (bis 1.3.0):** Das Gerät wartet nach einem Bild auf Tasten. Am USB-Kabel eines
Rechners wartet es mit `delay`, auf Akku schlief es zwischen zwei Abfragen kurz im Light-Sleep (40 ms Zeitgeber). Sonst ist der
Ablauf auf Akku und am USB gleich (80 MHz, WLAN aus, gleiche Wachzeit, gleiche Grenzen). Gemeldet war: am USB wirken alle
Drücke (Gerätemeldungen `[tasten] Weiter (Leiter 1: 2942 mV, Leiter 2: 3–6 mV)`), auf Akku keiner. Ab 1.3.1 ist der Light-Sleep
im Wachfenster deshalb **ab Werk aus** (`WIBO_LIGHT_SLEEP 0`): Das Gerät fragt die Tasten auf Akku genauso ab wie am USB, alle
20 ms. Wer ihn wieder einbaut (`WIBO_LIGHT_SLEEP=1`), bekommt höchstens 20 ms am Stück und nach jedem Aufwachen eine neu
eingestellte ADC-Dämpfung (11 dB) und eine verworfene erste Messung. Mehrverbrauch ohne Light-Sleep: ≈ 15 mA nur im Wachfenster,
also ≈ 0,0125 mAh je Wecker-Bild (3 s) und ≈ 0,125 mAh je Bedienung (30 s) – bei 96 Abrufen am Tag ≈ 1,2 mAh, gegenüber
≈ 0,1 mAh je Abruf für das WLAN. Dazu ab 1.3.1:

- **Grenze „frei“ relativ zum Ruhewert:** Leiter 1 ruht am X3 bei ≈ 2940 mV, die feste Grenze 2850 mV lag nur 90 mV darunter.
  Jetzt misst das Gerät beim Start den Ruhewert beider Leitern (Mittel aus 4 Messungen) und erkennt eine Taste erst
  `WIBO_BTN_FREE_GAP_MV` (250 mV) darunter (nie tiefer als die oberste Standardstufe + 150 mV). Ein beim Start gehaltener
  Knopf verfälscht den Ruhewert nicht (dann gilt der letzte brauchbare aus dem RTC-Speicher). Der Ruhewert wird nur beim Start
  gemessen, nie nach einem Light-Sleep.
- **ADC-Dämpfung ausdrücklich** `analogSetPinAttenuation(pin, ADC_11db)` für beide Leitern (beim Start und nach jedem
  Light-Sleep).
- **Sicherung:** Meldet eine Leiter 20 s lang ununterbrochen „gedrückt“, gilt sie als gestört; das Warten hängt nicht mehr.
- **Rohdaten immer melden:** Jede deutliche Abweichung einer Leiter vom Ruhewert (mehr als `WIBO_BTN_DEV_MV` = 200 mV darunter,
  `WIBO_BTN_STABLE_MS` = 150 ms ruhig; kürzere Drücke beim Loslassen) wird mit mV **und** Rohwert (0–4095) beider Leitern,
  erkannter Taste (auch „keine“), USB ja/nein und „kurz vorher Light-Sleep“ gespeichert und mit dem nächsten Abruf gemeldet
  (`X-Keys`, bis zu 12). Die Ruhewerte beider Leitern (mV und roh) und die wirksamen Grenzen gehen bei **jedem** Abruf mit
  (`X-Diag`). Im Spiel: Einstellungen › Infomonitor › Gerät › Diagnose, Tabelle **„Tastendrücke (roh)“**.

**Wachfenster:** Die Seitentasten wecken das Gerät nie aus dem Tiefschlaf (`WIBO_WAKE_ADC_PINS 0`, unverändert). Erst den
**Einschaltknopf** kurz drücken – danach sind die Seitentasten **30 Sekunden** bereit, jeder Druck verlängert um weitere 30 s.
Nach einem von selbst geholten Bild ist das Gerät nur 3 s wach.

**Tasten einmessen** (ohne funktionierende Seitentasten möglich):

1. Im Spiel: Einstellungen › Infomonitor › Gerät › **Tasten** › „Tasten einmessen“.
2. Am Gerät den **Einschaltknopf** kurz drücken. Das Gerät holt ein Bild; der Server schickt mit `X-Config` die Bitte `kc=1`.
3. Das Gerät zeigt „Tasten einmessen – Drücke jetzt Taste 1 von 6 …“. Jede Seitentaste einmal etwa eine halbe Sekunde drücken
   und loslassen, Reihenfolge egal; nach jedem Druck warten, bis sich die Anzeige erneuert hat (sie nennt die gemessene
   Leiter und Spannung; eine schon gemessene Taste wird erkannt und nicht doppelt gezählt).
4. Nach 6 Tasten endet es von selbst; der **Einschaltknopf** beendet vorher (ohne gemessene Taste: Abbruch, alles bleibt).
   Nach 2 Minuten endet es ebenfalls.
5. Das Gerät rechnet: Zentrum je Taste (Mittel über die ruhige Phase), Grenzen in der Mitte zwischen benachbarten Zentren
   derselben Leiter, „frei ab“ in der Mitte zwischen oberstem Zentrum und Ruhewert. Zuordnung je Leiter in Reihenfolge der
   Zentren abwechselnd Weiter, Zurück (wie die Standardgrenzen). Gespeichert im NVS (Bereich `wibokeys`, übersteht Updates;
   Werkseinstellungen löschen es) und an den Server gemeldet (`POST /api/device/keycal`).
6. Im Spiel steht danach je Taste Leiter, Zentrum (mV, roh) und eine Auswahl **Weiter / Zurück / Neu laden / nichts**
   (mindestens einmal Weiter und einmal Zurück). „Einmessung zurücksetzen“ führt zurück zu den Standardgrenzen.

Nicht gemessene Tasten werden der nächstgelegenen gemessenen Taste derselben Leiter zugeordnet; eine Leiter ganz ohne
gemessene Taste nutzt weiter die Standardgrenzen. **Tastengrenzen von Hand** (Diagnose › „Tastengrenzen von Hand setzen“):
Zentren je Leiter in mV aus der Rohdaten-Tabelle eintragen, „frei ab“ leer = automatisch – zum Einmessen aus der Ferne.
Der Server prüft: höchstens 6 Tasten, Leiter 1 oder 2, 0–3300 mV, Zentren derselben Leiter mindestens 100 mV auseinander,
„frei ab“ mindestens 50 mV über dem obersten Zentrum (ohne Zentren: über der obersten Standardstufe).

Abgleich Gerät ↔ Server: Jede Änderung im Spiel bekommt einen neuen Stand (`rev`); das Gerät übernimmt `kt=…` nur bei anderem
Stand und nie, solange eine eigene Einmessung noch nicht beim Server angekommen ist (dann meldet es sie beim nächsten Abruf
erneut). Den Stand am Gerät zeigt `X-Diag kr` („vom Gerät übernommen“ im Spiel).

### Mehrere WLANs und Standortwechsel

Das Gerät speichert bis zu fünf WLANs (Name und Passwort im NVS-Speicher). Bei jedem Aufwachen:

1. **Schnellstart:** Das zuletzt erfolgreiche WLAN wird mit gemerktem Zugangspunkt (BSSID) und Kanal direkt angesprochen
   (RTC-Speicher, übersteht den Tiefschlaf), höchstens 6 Sekunden. Das spart die Suche – wichtig, weil das Gerät alle 5 bis 60
   Minuten aufwacht.
2. **Suche:** Klappt das nicht, sucht das Gerät alle WLANs in Reichweite (etwa 2–3 Sekunden) und probiert unter den
   gespeicherten, sichtbaren das **stärkste** zuerst (je Netz der stärkste Zugangspunkt), höchstens drei Netze à 10 Sekunden.
3. **Kein bekanntes WLAN (neuer Standort):** Ist keines erreichbar (oder schlägt die Verbindung fehl), öffnet das Gerät beim
   **ersten Fehlschlag am Stück** für einige Minuten (Vorgabe 5, auf der Einrichtungsseite einstellbar, 0 = nie) das
   Einrichtungs-WLAN `WiBoSim-Monitor`. Das Display zeigt „Kein bekanntes WLAN“ mit Anleitung und dem Passwort des
   Einrichtungs-WLANs. Danach schläft es mit dem üblichen Rückzug (2, 4 … 60 Minuten) und sucht nur noch; das Display sagt
   dann, wie man die Einrichtung wieder öffnet. Ein **Druck auf den Einschaltknopf** öffnet das Einrichtungs-WLAN erneut –
   sonst nie automatisch, damit der Akku an einem fremden Ort nicht leerläuft. Eine Taste während der Einrichtung beendet sie
   und sucht sofort erneut.

Ist schon ein WLAN gespeichert, hat das Einrichtungs-WLAN ein **zufälliges Passwort (8 Ziffern), das nur auf dem Display
steht** – sonst könnte jeder in der Nähe Netze löschen oder die Adresse des Spiels ändern. Bei der Ersteinrichtung (noch kein
WLAN) ist es wie bisher offen.

Die Einrichtungsseite listet die gespeicherten WLANs (nur Namen, **nie Passwörter**) mit „Löschen“, bietet sichtbare Netze
zur Auswahl (oder Namen eintippen, z. B. für versteckte Netze – diese findet die Suche allerdings nicht, siehe Fehlersuche)
und das Passwort. Ein schon gespeichertes Netz mit neuem Passwort ersetzt das alte; leeres Feld behält es. Die **Kopplung
bleibt** bei allen WLAN-Änderungen erhalten; nur eine andere Adresse des Spiels erfordert neues Koppeln. Nach einer Änderung
schließt das Gerät das Einrichtungs-WLAN mit „Fertig – jetzt verbinden“ oder zwei Minuten nach der letzten Eingabe und
verbindet sich.

**Update von 1.0.x:** Das bisher gespeicherte einzelne WLAN wird beim ersten Start von 1.1.0 der erste Eintrag der Liste
(serielle Meldung `[einstellungen] gespeichertes WLAN aus Version 1.0 übernommen`). Ein Zurückspielen auf 1.0.x findet die
WLANs danach nicht mehr (dann Einrichtung neu).

Serielle Meldungen (Einstellungen › Infomonitor › „Gerätemeldungen anzeigen“), Passwörter erscheinen nie:

```
[wlan] 2 WLANs gespeichert
[wlan] Schnellstart mit "Zuhause" (Kanal 6) …
[wlan] "Zuhause": Netz nicht gefunden nach 1550 ms
[wlan] suche WLANs …
[wlan] 9 WLANs in Reichweite (Suche 2140 ms)
[wlan] bekannt und sichtbar: "Buero" -58 dBm, Kanal 11
[wlan] verbinde mit "Buero" …
[wlan] verbunden mit "Buero" nach 2310 ms, Signal -58 dBm, Kanal 11, IP 192.168.1.40
[wlan] keines der gespeicherten WLANs ist in Reichweite
[wlan] Kein bekanntes WLAN – öffne das Einrichtungs-WLAN für 5 Minuten (erster Fehlschlag)
[portal] Einrichtungs-WLAN "WiBoSim-Monitor" offen (Passwort steht auf dem Display), http://192.168.4.1, 5 Minuten
[portal] WLAN "Buero" hinzugefügt (2 von 5)
```

## Taktung

Der Server sagt dem Gerät mit jedem Bild, wann es wiederkommen soll (`X-Refresh`, `eink/devices.js` → `refreshSecs`):

| Einstellung | Takt |
|---|---|
| Nach Börsenzeit (Standard) | Vorbörse bis Schlussauktion alle 5 Minuten · an Handelstagen 12–22 Uhr außerhalb des Handels alle 30 Minuten · nachts, am Wochenende und an Feiertagen stündlich · nie über die nächste Vorbörse hinaus (+30 s) |
| Akku schonen (`akku`) | Vorbörse bis Schlussauktion alle 15 Minuten · an Handelstagen 12–22 Uhr außerhalb des Handels stündlich · nachts gar nicht (bis zur Vorbörse +30 s) · an Wochenenden und Feiertagen um 8, 13 und 18 Uhr (`AKKU_SLOTS`) |
| Alle 15 Minuten | fest 900 s |
| Stündlich | fest 3600 s |

Liegt das Gerät nicht auf Seite 1, schläft es höchstens bis zum Ende der 10 Minuten und springt dann zurück (außer in der
Nachtruhe, ab Firmware 1.2.0). Unveränderte Seiten (gleicher ETag) werden nicht neu übertragen und nicht neu gezeichnet – das
spart Strom und Displayverschleiß.

Wartet eine **eilige Benachrichtigung** (Order ausgeführt, Margin, Kursalarm), ist der Takt während der Handelszeit
(Vorbörse bis Schlussauktion sowie Abend- und Wochenendhandel) höchstens 300 s – auch bei „Akku schonen“, „Alle 15 Minuten“ und
„Stündlich“ (`urgentSecs`). Bei „Nach Börsenzeit“ ändert sich dadurch nichts. In der Nachtruhe gilt das nicht.

**Takt je Seite und am Netzteil (ab Server mit Firmware 1.3.2, `pageSecs`)**: Während Handel und Abend-/Wochenendhandel
richtet sich der Takt zusätzlich nach der **angezeigten** Seite. Der gewählte Modus bleibt die Obergrenze für den Verbrauch –
ruhige Seiten werden nur seltener geholt, nie öfter. Feste Takte („Alle 15 Minuten“, „Stündlich“) und die Nachtruhe bleiben,
eilige Meldungen wirken danach wie oben, nie über die nächste Vorbörse hinaus.

| Seiten (`PAGE_PACE`) | Takt im Handel / Abendhandel | am Netzteil |
|---|---|---|
| live: Markt & Depot, Merkliste, Kurse, Großanzeige, Battle live, Abend- & Wochenendhandel | wie der Modus | alle 90 s |
| mittel: Meldungen & Termine, Benachrichtigungen, Firma & Clan, Aufgaben & Ligen, Firmen-Steckbrief, Konjunktur & Energie, Saisonkurve, Clan & Freunde | mindestens 15 Minuten | alle 5 Minuten |
| ruhig: Morgen-Briefing, Abendbilanz, Zeitung lesen, Politik & Volk, Karte von Wiborien, Begriff des Tages | mindestens 30 Minuten | alle 15 Minuten |

„Am Netzteil“ heißt: die Kennwerte des Abrufs (`X-Diag`, ab Firmware 1.3.0) melden Ladestrom (`ch=1`) oder USB am Rechner
(`us=1`), höchstens 15 Minuten alt. Strom kostet dann nichts, und ein unverändertes Bild ist nur ein 304 – neu gezeichnet wird
weiterhin nur bei echter Änderung. Ein voll geladener Akku meldet oft keinen Ladestrom mehr; dann gilt wieder der normale Takt.
Die Firmware verlängert `X-Refresh` nie (Diashow und „Seite halten“ verkürzen höchstens).

### Nachtruhe

Einstellung je Spieler (Einstellungen › Infomonitor, `p.eink.night`): **aus**, **22–7** (Vorgabe, auch für bestehende
Spieler), **23–6** oder **eigene Zeiten** in vollen Stunden (Beginn ≠ Ende; über Mitternacht oder innerhalb eines Tages, z. B.
1–5). Es zählt die Uhrzeit des Spiels (`timezone`).

- Fragt das Gerät in der Ruhezeit **von selbst** (`X-Wake: timer`), bekommt es das **Nachtbild** (Morgen-Briefing mit „Nachtruhe
  bis 7:00“, `X-Page-Id: nacht`) – egal ob das Briefing eingeschaltet ist.
- `X-Refresh` und `X-Rest` = Sekunden bis zum Ende der Ruhe, aber nie über die nächste Vorbörse hinaus (+30 s). Bei „Akku
  schonen“ bis zum nächsten Termin dieses Takts nach dem Ende (an Handelstagen die Vorbörse, am Wochenende 8 Uhr) – so gibt es
  kein zusätzliches Bild um 7 Uhr.
- Der **Einschaltknopf** weckt jederzeit (`X-Wake: button`): Das Gerät zeigt die gewählte Seite, bleibt 30 s für Tasten wach
  und schläft dann wieder bis zum Ende der Ruhe. Während der Nacht wird nichts neu gezeichnet.
- Firmware bis 1.1.2 (ohne `X-Wake`): Seite 1 wird zum Nachtbild, andere Seiten bleiben; sie kennt `X-Rest` nicht und wacht nach
  der Zeit „Seite halten“ einmal auf, um zu Seite 1 zu springen.

### Nur bei echter Änderung neu zeichnen

Der ETag ist der Hash des Seitenmodells. Weil schon kleine Kursbewegungen das Modell ändern, merkt sich der Server je Gerät,
Seite, Format und Drehung das zuletzt **gesendete** Modell (`Devices.sent`, nur im Speicher) und vergleicht das neue damit
(`material`):

| Änderung | wesentlich? |
|---|---|
| Benachrichtigungsband, Seite (Art, Nummer, Anzahl), Akkustufe (5 %), Update-Hinweis, Nachtruhe-Hinweis, alle Texte | immer |
| Kurse, Indexstand, Depotwert und andere Zahlen | ab 0,1 % (relativ) |
| Prozentwerte (Veränderung, Tages-, Saisonrendite) | ab 0,1 Prozentpunkten |
| Tages-Euro (Depot ±, Position ±) | ab 0,1 % des Depotwerts |
| Kurven (Tagesverlauf) | mehr als 3 Punkte dazu oder Ende, Tief oder Hoch ab 0,1 % |
| Uhrzeit („Stand“, Uhr der Meldungsseite, Stand der Großanzeige), Countdown (Eröffnung, Vorbörse, Battle-Restzeit), WLAN-Stärke | nie (Schlüssel `clock` und `countdown` im Modell) |
| QR-Code an/aus (Fußzeile `foot.qr`) | immer |

Ist die Änderung unwesentlich und das angezeigte Bild jünger als **30 Minuten** (Handel und Abend-/Wochenendhandel) bzw.
**2 Stunden** (sonst), antwortet der Server mit 304 und dem ETag des angezeigten Bilds; das Gerät zeichnet nichts. Nach einem
Neustart des Servers fehlt der gemerkte Stand: Dann zählt wie früher nur der ETag.

### Akku-Prognose

Mit jedem Abruf meldet das Gerät den Ladestand (`X-Battery`). Der Server merkt sich je Gerät einen Verlauf (`d.bh`, Paare
[Minute, Prozent], höchstens ein Punkt je Stunde, 14 Tage, in `eink_devices`) und schätzt daraus (`batteryForecast`):

- **Entladephase**: vom neuesten Punkt rückwärts, solange der Ladestand nicht um mehr als 1 Prozentpunkt steigt (Schwankungen
  des Ladestandsmessers); ein größerer Anstieg gilt als **Laden** und beginnt eine neue Phase.
- Ausgleichsgerade über die Phase → Verbrauch je Tag → „reicht noch etwa 3 Wochen“ (Tage, Wochen oder Monate).
- Erst ab 2 Tagen Entladen und mindestens 2 % Verbrauch, sonst „Prognose nach ein paar Tagen“; ein gerade gestiegener Stand
  zeigt „wird geladen“; kaum Verbrauch über eine Woche „reicht noch viele Monate“.
- Anzeige in Einstellungen › Infomonitor bei jedem Gerät („Akku 64 % · reicht noch etwa 3 Wochen“); der Verlauf selbst geht
  nicht an den Browser.

### Seiten-Zwischenspeicher (ab Firmware 1.2.0)

Bis 1.1.2 holte jeder Tastendruck die Seite neu: neue TLS-Verbindung, Rendern auf dem Server, 52 KB laden, dann zeichnen –
zusammen etwa 5–9 Sekunden (Schätzung), mit 1.2.0 ohne Zwischenspeicher wegen des abgeschalteten WLANs noch 1–2 Sekunden mehr.
Deshalb:

- **Firmware**: Beim planmäßigen Aufwachen holt das Gerät die angezeigte und danach **alle übrigen eingeschalteten Seiten**
  (Kopfzeile `X-Prefetch: 1`, je Seite eigener ETag; unverändert = 304, kostet nur eine kurze Rückfrage) und legt jede Seite als
  Datei im Flash ab (`src/cache.cpp`: LittleFS auf der Datenpartition `spiffs` der Standard-Partitionstabelle `default.csv`,
  1,4 MB, seit 1.0.0 vorhanden und bisher ungenutzt – die Partitionstabelle ändert sich nicht, OTA von 1.1.x genügt; beim
  ersten Start wird sie einmal formatiert, das dauert einige Sekunden). Gezeichnet wird nur die angezeigte Seite, und nur
  bei Änderung. Erst wird in eine Hilfsdatei geschrieben und nach vollständigem Empfang umbenannt.
- **Tastendruck**: Ist die Kopie der Nachbarseite frisch (höchstens 2 × Takt alt, mindestens 10 Minuten,
  `WIBO_CACHE_MIN_AGE_S`), zeichnet das Gerät sie sofort aus dem Flash, ohne WLAN. Sonst verbindet es sich, holt die Seite,
  zeichnet sie und lädt danach die übrigen nicht frischen Seiten nach (nächste und vorige zuerst; ein weiterer Tastendruck
  bricht das ab). **Lang drücken**: angezeigte Seite neu zeichnen und alle Seiten frisch holen. Wann eine Seite zuletzt geholt
  oder per 304 bestätigt wurde, steht im RTC-Speicher – ein 304 schreibt nichts in den Flash.
- **Verwerfen**: Ändert sich die Seitenauswahl oder ihre Reihenfolge (`X-Page-Set`; ältere Server ohne diese Kopfzeile: die
  Seitenzahl `X-Pages`) oder die Ausrichtung, werden die Kopien gelöscht; ebenso beim Abmelden, Neukoppeln und bei den
  Werkseinstellungen. Das Nachtbild wird nicht zwischengespeichert.
- **Eine Verbindung**: Alle Seiten eines Durchgangs laufen über eine Verbindung (`HTTPClient` mit Keep-Alive, eine
  TLS-Sitzung). Node hält eine ruhende Verbindung 5 Sekunden offen; hat der Server sie inzwischen geschlossen, verbindet die
  Firmware einmal neu. Ein Reverse-Proxy davor sollte Keep-Alive zum Gerät erlauben (Standard bei nginx und Caddy).
- **Server**: Nach dem Abruf der angezeigten Seite rendert der Server die übrigen Seiten des Spielers im Hintergrund voraus
  (`Devices.#prerender`, eine Seite je Schritt, nur für Firmware ab 1.2.0 und nicht für das Nachtbild); der Bildspeicher
  (`CACHE_MS` 20 s) reicht für einen Durchgang. Abrufe mit `X-Prefetch` gelten nicht als angezeigt (Benachrichtigungen,
  zuletzt gezeigte Seite). Renderzeit je Seite in den Admin-Kennzahlen (`diag().renderPages`).
- **Zeiten**: Die Firmware schreibt jede Dauer seriell mit (Einstellungen › Infomonitor › „Gerätemeldungen anzeigen“):
  `[zeit] WLAN 1234 ms`, `[zeit] Abruf Seite 2: 812 ms (HTTP 200, in den Flash)`, `[zeit] 4 weitere Seiten für den
  Zwischenspeicher: 2100 ms`, `[zeit] Seite 3 aus dem Flash: lesen 45 ms, zeichnen 2900 ms`, `[zeit] Seitenwechsel ohne
  WLAN: 3000 ms`, `[zeit] wach insgesamt …`.

| Seitenwechsel per Taste (Schätzung) | Zeit bis zum neuen Bild |
|---|---|
| 1.1.2 (WLAN noch an, neue TLS-Verbindung, Rendern, 52 KB, Zeichnen) | ≈ 5–8 s |
| 1.2.0 ohne Zwischenspeicher (zusätzlich WLAN neu verbinden) | ≈ 6–10 s |
| 1.2.0 mit frischer Kopie im Flash (lesen ≈ 0,05 s, Zeichnen) | ≈ 3–3,5 s |
| ab 1.3.2: siehe „Schneller blättern“ unten | |

Den Rest bestimmt das Zeichnen selbst (Vollbild mit der Wellenform der Originalfirmware, etwa 3 Sekunden). Eine schnellere
Wellenform für den Seitenwechsel (Teil-Aktualisierung) wäre möglich, ist aber ohne Test am Gerät bewusst nicht eingebaut.
Flash-Verschleiß: eine geänderte Seite schreibt 52 KB; bei 5 Seiten, die sich im Handel alle 5 Minuten ändern, sind das gut
30 MB am Tag auf 1,4 MB mit Verschleißausgleich – bei üblichen 100 000 Löschzyklen weit über zehn Jahre.

### Schneller blättern, Sammelabruf, stabiler Zwischenspeicher (ab Firmware 1.3.2)

Gemeldet war: Die Tasten werden auf Akku erkannt (Diagnose: sechs Drücke „Weiter (Taste 5)“ in einer Minute), trotzdem
„gehen sie nicht wirklich“, der letzte Abruf brauchte für das WLAN 4207 ms. Der Engpass liegt also **nach** der Erkennung:
Lag die Seite nicht frisch im Flash, wartete das Gerät erst auf WLAN, TLS und den Abruf (≈ 8–10 s), Drücke während des
Verbindens gingen verloren (dort wurde nicht abgefragt), und während des Ladens wurde höchstens ein Druck gemerkt. 1.3.2:

- **Immer zuerst aus dem Flash**: Gibt es irgendeine gültige Kopie der Seite (auch eine ältere; `WIBO_CACHE_STALE_MAX_S`
  0 = ohne Altersgrenze), wird sie sofort gezeichnet. Gleichzeitig verbindet sich das WLAN im Hintergrund (Schnellstart mit
  Kanal und Zugangspunkt aus dem RTC-Speicher), danach fragt das Gerät die Seite **bedingt** ab: unverändert (304) = fertig, kein
  zweites Bild; geändert = das neue Bild folgt (mit Teilaktualisierung nur der geänderte Bereich). Wartet schon der nächste
  Druck, wird gar nicht erst nachgeladen. Gilt auch für den Einschaltknopf aus dem Tiefschlaf.
- **Warteschlange**: Bis zu 3 Drücke während Laden/Zeichnen werden gemerkt (`hw::poll`, ein Prellen beim Loslassen unter
  40 ms zählt nicht). Mehrmals „Weiter“ blättert entsprechend weiter; gezeichnet wird nur die Endseite. Auch während des
  WLAN-Verbindens und der Suche wird jetzt abgefragt. Lücke: Während des TLS-Handshakes (blockierend, ≈ 0,5–1,5 s) kann ein
  sehr kurzer Druck weiterhin verloren gehen.
- **Rückmeldung ohne Kopie**: Liegt die Seite gar nicht im Flash, zeigt das Gerät „lädt Seite N ...“ im Zustandsfeld – nur
  per Teilaktualisierung (im Spiel eingeschaltet), sonst nichts (kein riskantes Zusatzbild).
- **WLAN**: Funk ohne Stromsparpausen, solange er an ist (`WIBO_WIFI_NO_PS`, sonst wartet jede Antwort auf das nächste
  Beacon), Suche erst 120 ms je Kanal (`WIBO_WIFI_SCAN_MS`), nur ohne bekanntes Netz noch einmal mit 300 ms. **Nicht** eingebaut:
  feste IP-Werte aus der letzten DHCP-Zuteilung (bei abgelaufener Zuteilung droht eine doppelte Adresse, die das Gerät nicht
  sicher erkennt), eigener DNS-Zwischenspeicher (bringt im Heimnetz ≈ 10–50 ms) und TLS-Sitzungen über mehrere Aufwachen
  (`WiFiClientSecure` kann sie nicht wiederaufnehmen). Ein ECDSA-Zertifikat am Reverse-Proxy verkürzt den Handshake spürbar.
- **Sammelabruf** (`GET /api/device/frames`): Planmäßig fragt das Gerät nur die angezeigte Seite bedingt ab und holt danach
  alle übrigen in **einer** Antwort, mit dem ETag jeder Kopie (`X-Have`). Unveränderte (auch nur unwesentlich geänderte) Seiten
  kosten eine Kopfzeile und werden nicht neu geschrieben. Der Server rendert die Seiten nacheinander mit `setImmediate`
  dazwischen. Ältere Server antworten 404: dann holt die Firmware einzeln wie bisher und fragt erst nach 48 Durchgängen erneut.
- **Server**: kodierte Bilder (Format/Drehung) liegen beim Bild im Zwischenspeicher (`#encode`, auch beim Vorausrendern im
  Format des Geräts), das PNG wird für Gerätebilder nicht mehr erzeugt (`renderAll(…, {png: false})`, Deflate Stufe 9 sparte
  sonst nichts). Kennzahlen: `batches`, `batchParts`, `batchUnchanged`, `encodeHits`, `chargeFrames` (Admin, `diag()`).
- **Zwischenspeicher stabil** (`src/cache.cpp`, Kopf „WBC2“): je Datei Seitennummer, Kennung der Seitenauswahl
  (`X-Page-Set`) und CRC-32 des Bilds. Beim Lesen werden Länge und Prüfsumme geprüft, beschädigte Dateien gelöscht, Dateien
  einer anderen Seitenauswahl gelten nicht. Ersetzen per `rename()` auf die bestehende Datei (atomar), eine liegengebliebene
  Hilfsdatei wird beim Start gelöscht. Bei geänderter Seitenauswahl bleibt die gerade geholte Seite liegen, ohne neu
  geschrieben zu werden; Seiten über der Seitenzahl werden gelöscht. 304 schreibt weiterhin nichts. Dateien aus 1.2.0–1.3.1
  („WBC1“) bleiben lesbar, bis sie ersetzt werden.
- **Ohne Server** (Netz- oder Serverfehler): statt des Fehlerbilds die Seite aus dem Flash mit dezentem Hinweis unten
  („Offline - Stand vor 12 Min.“) – wenn jemand wartet sofort, beim Wecker ab dem zweiten Fehlschlag am Stück. Das Einrichtungs-WLAN
  bei unbekanntem Standort bleibt wie bisher.
- **Wirkung jedes Tastendrucks** (`X-Acts`, Spalte „Wirkung“ in Gerät › Diagnose › „Tastendrücke (roh)“ und Liste „Wirkung der
  Tastendrücke“): Aktion, Übernahme (kurz, lang, gemerkt während Laden/Zeichnen, verworfen wegen voller Warteschlange oder
  gescheitertem Entprellen), Bildquelle (Flash, alte Kopie und dann Netz, Netz, unverändert, übersprungen, Fehler) und ms vom
  Druck bis zum Bild. Gemeldet mit dem nächsten Abruf. `X-Diag` dazu: `fi` ms bis zum Bild, `sb` Sammelabruf genutzt,
  `cv` gültige Seiten im Flash, `zf` Zustandsfeld per Teilaktualisierung.

| Zeit bis zum Bild (Schätzung aus den Code-Pfaden, **nicht am Gerät gemessen**) | 1.3.1 | 1.3.2 |
|---|---|---|
| Seitentaste, frische Kopie im Flash | ≈ 3–3,5 s | gleich (≈ 3–3,5 s) |
| Seitentaste, ältere Kopie im Flash (erstes Blättern nach Pause, Nachtruhe, fehlgeschlagener Abruf) | ≈ 8–10 s (WLAN ≈ 4 s, TLS und Abruf ≈ 1–2 s, Zeichnen ≈ 3 s) | ≈ 3–3,5 s, danach bei Änderung das neue Bild nach weiteren ≈ 3–5 s (WLAN lief parallel) |
| Seitentaste, keine Kopie | ≈ 8–10 s, ohne Rückmeldung | ≈ 7–9 s; mit Teilaktualisierung „lädt Seite N ...“ nach ≈ 1–3 s |
| Einschaltknopf aus dem Tiefschlaf, Kopie vorhanden | frisch ≈ 3,5–4 s, sonst ≈ 8–10 s | ≈ 3,5–4 s |
| 3 × „Weiter“ schnell hintereinander | 1. Seite, die übrigen Drücke meist verloren | Endseite (+3), einmal gezeichnet |
| Planmäßig 5 Seiten, alle unverändert: WLAN-Zeit nach dem Verbinden | ≈ 1,5–3 s (5 Anfragen) | ≈ 1–2 s (2 Anfragen) |
| WLAN-Suche (Schnellstart scheitert) | ≈ 2–4 s | ≈ 1,5–2 s (Rückfall 300 ms je Kanal, wenn nichts gefunden) |

Die Zeiten stehen seriell als `[zeit] …` und im Spiel (Diagnose: `fi`, Spalte „Wirkung“) – am Gerät nachmessen.

### Zustandsfeld: wach oder schläft? (ab Firmware 1.3.2)

Unten links unter „Stand“ ist ein festes Feld (Hochformat x 20–229, y 775–791, `SLEEP_FIELD` in `pages.js`). Der Server
zeichnet für Firmware ab 1.3.2 dort immer einen Mond (Vektor, kein Emoji) und „Schläft · Einschaltknopf“ – so zeigt das Bild
im Tiefschlaf den richtigen Zustand, ohne dass das Gerät vor dem Schlafen etwas zeichnen muss. Das Feld ist Teil des Bilds und
ändert den ETag nur einmal (beim Wechsel auf 1.3.2).

**Gewählter Weg**: Die Teilaktualisierung ist am X3 nicht erprobt (Wellenform, Ghosting) und deshalb ab Werk aus. Ab Werk steht
das Feld daher **statisch** auf „Schläft · Einschaltknopf“, auch während der 30 s Wachzeit – kein zusätzliches Neuzeichnen je
Weckzyklus. Ist die Teilaktualisierung im Spiel eingeschaltet, schreibt das Gerät bei Bedienung (Einschaltknopf, Taste) „Tasten
bereit“ mit gefülltem Punkt in das Feld – beim Zeichnen einer neuen Seite gleich mit, bei unveränderter Seite nur das Feld als
Teilbild – und stellt vor dem Tiefschlaf nur das Feld wieder her. Gelingt ein Teilbild nicht (Teilaktualisierung aus oder
gestört, volles Bild fällig), zeichnet es lieber nichts als ein zusätzliches Vollbild. Nach dem Wecker (3 s) wird das Feld nie
angefasst. Ein Hinweis „bereit bis hh:mm:ss“ fehlt bewusst: Die Firmware kennt die Uhrzeit nicht (kein Zeitserver), und ein
Fortschrittsbalken bräuchte laufende Teilbilder.

Im Spiel (Einstellungen › Infomonitor › Gerät) steht aus dem letzten Abruf abgeleitet „wach (seit hh:mm:ss) · Tasten bereit“
(bis 30 s nach einem Abruf per Taste bzw. 3 s nach dem Wecker, mit 15 s Spielraum) oder „an · schläft – nächster Abruf um hh:mm“.
Die Firmware meldet dafür nichts zusätzlich (nur `X-Wake`, das sie ohnehin schickt). Die Anzeige erneuert sich beim Öffnen.

### Stromverbrauch (Schätzung)

**Alle Werte sind Schätzungen** aus Datenblattwerten des ESP32-C3 und typischen Zeiten, nicht am X3 gemessen. Angenommen:
Akku etwa 650 mAh, Ruhestrom im Tiefschlaf samt Ladestandsmesser etwa 50 µA (≈ 1,2 mAh am Tag; der echte Wert der Platine ist
unbekannt und begrenzt bei seltenen Abrufen die Laufzeit), WLAN aktiv etwa 90 mA im Mittel.

| Abschnitt je Aufwachen | 1.1.2 | ab 1.2.0 |
|---|---|---|
| Start, WLAN (Schnellstart), Abruf | ≈ 4 s × 90 mA ≈ 0,10 mAh | gleich |
| Zeichnen (≈ 3 s) | WLAN noch an, ≈ 0,04 mAh | WLAN aus, 80 MHz, ≈ 0,02 mAh – und nur bei echter Änderung |
| Auf Tasten warten | 30 s mit WLAN an und 160 MHz, ≈ 0,25–0,3 mAh | 3 s (nach dem Wecker), ab 1.3.1 ohne Light-Sleep ≈ 0,0125 mAh (bis 1.3.0 mit Light-Sleep < 0,01 mAh) |
| Übrige Seiten für den Zwischenspeicher (z. B. 4 Seiten, davon 2 geändert) | – | ≈ 2 s × 90 mA ≈ 0,05 mAh |
| **Summe** | **≈ 0,4 mAh** | **≈ 0,16 mAh** |

| Takt (Werktag/Wochenendtag, Aufwachen) | 1.1.2 | ab 1.2.0 |
|---|---|---|
| Nach Börsenzeit, ohne Nachtruhe | ≈ 134 / 24 → ≈ 300 mAh je Woche → **etwa 2 Wochen** | ≈ 134 / 24 → ≈ 125 mAh je Woche → etwa 5 Wochen |
| Nach Börsenzeit, Nachtruhe 22–7 | – | ≈ 127 / 15 → ≈ 115 mAh je Woche → **etwa 4–6 Wochen** |
| Akku schonen, Nachtruhe 22–7 | – | ≈ 44 / 3 → ≈ 45 mAh je Woche → **etwa 2–4 Monate** |

**Ab 1.3.2 je planmäßigem Aufwachen** (Schätzung, WLAN 4,2 s wie zuletzt gemeldet, 90 mA mit WLAN, 25 mA beim Zeichnen):

| Aufwachen | 1.3.1 | 1.3.2 |
|---|---|---|
| angezeigte Seite unverändert (304), übrige 4 Seiten unverändert | WLAN 4,2 s + TLS/Abruf 1,2 s + 4 × 0,3 s → ≈ 6,6 s × 90 mA ≈ 0,165 mAh + Wachfenster 0,0125 → **≈ 0,18 mAh** | WLAN 4,2 s + TLS/Abruf 1,2 s + Sammelabruf 0,4 s → ≈ 5,8 s → ≈ 0,145 + 0,0125 → **≈ 0,16 mAh** |
| angezeigte Seite neu (52 KB, Flash, Zeichnen 3 s) | + ≈ 0,035 mAh → **≈ 0,21 mAh** | + ≈ 0,035 mAh → **≈ 0,19 mAh** |
| je weitere geänderte Seite | + ≈ 0,0125 mAh (0,5 s WLAN) | gleich |

| Modus (Werktag/Wochenendtag, Aufwachen; Nachtruhe 22–7; Mix aus 304 und neuen Bildern) | 1.3.1 | 1.3.2 |
|---|---|---|
| Nach Börsenzeit, Seite Markt (live) | 127/15 → ≈ 141 mAh je Woche → etwa 4,5 Wochen | ≈ 128 mAh je Woche → **etwa 5 Wochen** |
| Nach Börsenzeit, ruhige Seite (Briefing) angezeigt | wie oben | im Handel nur alle 30 Min. → ≈ 60/15 → ≈ 75 mAh je Woche → **etwa 8–9 Wochen** |
| Akku schonen | 44/3 → ≈ 54 mAh je Woche → etwa 12 Wochen | ≈ 49 mAh je Woche → **etwa 13 Wochen** |
| Alle 15 Minuten (jedes Mal neues Bild mit Uhrzeit, alle Seiten neu) | ≈ 60/60 → ≈ 126 mAh je Woche → etwa 5 Wochen | ≈ 118 mAh je Woche → **etwa 5,5 Wochen** |
| Stündlich | ≈ 15/15 → ≈ 38 mAh je Woche → etwa 4 Monate | ≈ 36 mAh je Woche → **etwa 4 Monate** |
| Am Netzteil im Handel (alle 90 s) | – | Strom aus dem Netzteil, für den Akku ohne Belang |

Ein Tastendruck mit älterer Kopie kostet ab 1.3.2 etwa gleich viel wie bisher (Zeichnen ≈ 0,02 mAh, WLAN und Abruf ≈ 0,13 mAh),
das WLAN läuft aber parallel zum Zeichnen – die Wachzeit sinkt um ≈ 3 s (≈ 0,01 mAh). Ein zweites Bild nach dem Nachladen
kommt nur bei echter Änderung dazu (≈ 0,02 mAh). Funk ohne Stromsparpausen erhöht den Strom zwischen zwei Paketen, verkürzt
aber die Zeit mit WLAN; insgesamt geschätzt neutral bis günstiger.

**Ab 1.6.0** (Schätzung wie oben; gemessen sind nur die Datenmengen): Die gespeicherte Adresse spart die DHCP-Runde, je nach
Router etwa 0,3–1,5 s WLAN (angenommen 0,8 s ≈ 0,02 mAh je Aufwachen). Ein neues Bild kommt gepackt mit ≈ 15 statt 52 KB
bzw. als Differenz mit ≈ 1 KB: bei ≈ 100 KB/s über TLS ≈ 0,35–0,5 s weniger Funk (≈ 0,01 mAh) je geänderter Seite.

| Aufwachen | 1.3.2 … 1.5.0 | ab 1.6.0 |
|---|---|---|
| angezeigte Seite unverändert (304), übrige unverändert | ≈ 0,16 mAh | WLAN ≈ 3,4 s → **≈ 0,14 mAh** |
| angezeigte Seite neu | ≈ 0,19 mAh | Differenz statt 52 KB → **≈ 0,16 mAh** |
| je weitere geänderte Seite (Sammelabruf) | ≈ 0,0125 mAh | **≈ 0,002 mAh** |

Damit etwa 10–15 % weniger je Aufwachen; „Nach Börsenzeit, Seite Markt“ ≈ 110 statt 128 mAh je Woche (**etwa 6 Wochen**),
„Akku schonen“ ≈ 43 mAh je Woche (**etwa 15 Wochen**). Unter 20 % Akku halbiert der gestreckte Takt die Abrufe, unter 10 %
viertelt er sie – die letzten 20 % reichen damit etwa doppelt so lange. Die Uhr am Netzteil kostet nur Netzstrom; auf Akku
weckt sie nicht zusätzlich. Ein Minuten-Teilbild am Netzteil ≈ 0,3 s × 25 mA.

Mit nur einer Seite entfällt der Zwischenspeicher-Anteil (≈ 0,11 mAh je Aufwachen). Ein Tastendruck kostet ab 1.2.0 mit
frischer Kopie nur das Zeichnen (≈ 0,01–0,02 mAh), ohne Kopie etwa 0,1 mAh (Neuverbinden und Abruf) – bis 1.1.2 waren es
etwa 0,1 mAh plus 30 s wach mit WLAN. Schwaches WLAN, `https` mit langem TLS-Handshake
und Kälte verkürzen die Laufzeit. Die Prognose am Gerät (oben) misst den echten Verbrauch.

## Benachrichtigungen

Im Benachrichtigungs-Dialog (Einstellungen › Benachrichtigungen, `public/js/notifyprefs.js`) gibt es den Weg **Infomonitor**
(Schlüssel `eink`, Symbol `chip`). Ohne gekoppeltes Gerät ist die Spalte ausgegraut („Kein Infomonitor gekoppelt“; das Profil
liefert dazu `einkDevices`). Die Prüfung steht wie für alle Wege in `public/js/notifycore.js`.

| Thema | Vorgabe |
|---|---|
| Kursalarme, Fristen deiner Firma | an |
| Orders (ausgeführt, gelöscht, angepasst), Margin & Depotsperre, Ad-hoc-Meldungen deiner Werte, Hebelprodukte, Börsenaufsicht, Nachrichten der Spielleitung | an (Zeilen nur für den Infomonitor) |
| Firmenmeldungen, Interviews, Zeitung, Battles, Clan, Politik, Wochenbrief, Coach, Erfolge, Freunde, Saison & Karriere | aus |
| Private Nachrichten | nicht angeboten |

Pflichtmeldungen (Orders, Margin, Börsenaufsicht, Spielleitung, Hebelprodukte) kommen auf den anderen Wegen weiterhin immer;
für den Infomonitor sind sie eigene Zeilen (`EINK_SYS_CATS`). Ruhezeiten gelten für den Infomonitor nicht (lautlos).
**Übernahme alter Einstellungen** (gespeichert ohne `v: 2`): Ein Thema, das auf allen bisherigen Wegen aus war, bleibt auch auf
dem Infomonitor aus; sonst gilt die Vorgabe.

Sammeln (`server/src/eink/notes.js`): nur solange ein Gerät gekoppelt ist, am Spieler (`einkNotes`, im Diagnose-Export als
personenbezogen ausgenommen), höchstens 20 Meldungen, keine älter als 24 Stunden. Quellen: `social.notify` (alle Meldungen mit
Weg `eink`) und Ad-hoc-Meldungen der Spielwelt zu Werten im Depot bzw. der eigenen Firma (`addNews`). Orders (ausgeführt,
gelöscht, angepasst) kommen seit 0.150.2 nicht mehr als Meldung aufs Gerät (`FILL_NOTES = false`, keine Kategorie `orders` mehr
in `EINK_SYS_CATS`); ältere Order-Meldungen blendet `noteState` aus. Ausgeführte Orders des Tages stehen auf „Orders & Risiko“.

Anzeige: Ein Band über den Seiten gibt es seit 0.133.1 nicht mehr (nur noch die kurze Bestätigung einer Aktion per Taste).
Eilige Meldungen schiebt der Server einmal als Seite „Benachrichtigungen“ ein (siehe oben, `noteAuto`). Offen ist eine Meldung, bis das Gerät sie 15 Minuten lang gezeigt hat
(ab dem ersten Abruf, der sie enthält) oder bis sie im Spiel im Posteingang gelesen, archiviert oder gelöscht wurde. Die Seite
**Benachrichtigungen** (`id: benachrichtigungen`, ab Werk aus, in der Seitenliste zuschaltbar) listet die letzten Meldungen mit
Uhrzeit, offene mit „NEU“. Die Liste ist Teil des Seitenmodells – neue oder erledigte Meldungen ändern Bildhash und ETag;
eine neue Meldung verwirft zudem den Bildzwischenspeicher des Spielers. Das Gerät lässt sich nicht anstoßen: Meldungen
erscheinen beim nächsten Abruf. Tests: `server/src/einknotes.test.js`.

**Am Gerät erledigen (ab Firmware 1.3.0):** Jedes Bild trägt die ID der Meldung im Band (`X-Note`). „Weiter“ 3 Sekunden
halten schickt `POST /api/device/note/done {id}`; der Server markiert die Meldung als erledigt (`done`, gilt nicht mehr als
offen) und die verknüpfte Posteingangs-Meldung als gelesen (`social.inboxAct`, wie im Spiel). Ohne passende ID nimmt er die
neueste offene. Antwort 404 `{code: "none"}`, wenn keine offen ist.

**Meldungen des Geräts selbst** (Thema „Infomonitor-Gerät“, `einkdev`, Arten `einkbatt` und `einkfw`, Wege In der App,
Posteingang, Push – alle ab Werk an, nicht auf dem Infomonitor):

- **Akku schwach:** erreicht der gemeldete Ladestand die Schwelle (Vorgabe 15 %, je Gerät einstellbar oder aus), einmal je
  Entladung. Wieder scharf erst, wenn der Ladestand 5 Prozentpunkte über der Schwelle lag; während das Gerät lädt
  (Kennwert `ch=1`), keine Warnung.
- **Update misslungen / Rückfall** (siehe „Rückfall nach misslungenem Update“).

## Protokoll

Alle Routen mit Antwortfeldern: `docs/API.md`, Abschnitt „Infomonitor (E-Ink)“.

```
Gerät                                   Server                                  Spieler (Browser)
POST /api/device/pair/start {model,fw}  → {id, secret, code, expiresIn, poll}
POST /api/device/pair/screen {id,secret,fmt,rot} → Einrichtungsbild mit Code + QR
                                                                                POST /api/eink/pair {code}
POST /api/device/pair/poll {id,secret}  → {status:"paired", key:"wbd_…", name, player}
GET  /api/device/frame?page=1&fmt=bw&rot=cw
     Authorization: Bearer wbd_…, If-None-Match, X-Battery, X-RSSI, X-Firmware, X-Wake, X-Prefetch
                                        → 200 Bild | 304 · ETag, X-Refresh, X-Page, X-Pages, X-Page-Id,
                                          X-Page-Set, X-Home, X-Orient, X-Rest, X-Firmware-Target
GET  /api/device/firmware               → OTA-Abbild, X-Firmware-Version, X-Firmware-Sha256
ab Firmware 1.3.0 zusätzlich:
GET  /api/device/frame …  X-Diag, X-Keys, X-Rollback → zusätzlich X-Config, X-Note
POST /api/device/report {Selbsttest-Bericht}         → {ok, at}
POST /api/device/note/done {id}                      → {ok, id, inbox} | 404 {code:"none"}
ab Firmware 1.3.1 zusätzlich:
POST /api/device/keycal {status, keys:[{l,mv,raw}], free, idle} → {ok, rev} (immer 200; ungültig: ok false, rev 0)
ab Firmware 1.3.2 zusätzlich:
GET  /api/device/frames?skip=1&fmt=bw&rot=cw   X-Have: 2="…",3="…"
                                        → 200 je Seite „<seite> <200|304> <länge> <etag> <seiten-id>\n“ + Bild · X-Pages,
                                          X-Page-Set, X-Parts (ältere Server: 404 → einzeln holen)
GET  /api/device/frame …  X-Acts (Wirkung der Tastendrücke) → X-Refresh je Seite und am Netzteil
                                                                                PATCH /api/eink/devices/:id {keys:{cal}|{act}|{table,free}|{reset}}
                                                                                PATCH /api/eink/devices/:id {opt} | {otaRetry:true}
ab Firmware 1.4.0 zusätzlich (nur für Geräte mit X-Firmware ≥ 1.4.0):
GET  /api/device/frame?page=P&sub=k …  X-Nets  → X-Sub, X-Subs, X-Fav, X-Home-Page, X-Wifi, X-Jump (p|e)
GET  /api/device/frames?…&subs=1  X-Have: 2="…",2.1="…" → Zeilen „<P[.k]> <200|304> <länge> <etag> <seiten-id> <unterseiten>“
GET  /api/device/wifi  (nur HTTPS)      → {ops:[{id, op, ssid, prio, iv, ct, tag}]}
POST /api/device/wifi/ack {got:[id], res:[{id,ok,why}]} → {ok, n}
                                                                                PUT   /api/eink/prefs {subs, fav, prof, ev, noteAuto}
                                                                                PATCH /api/eink/devices/:id {opt:{upd, fullMin}} | {ptest:true} | {wifi:{op,…}}
                                                                                POST  /api/admin/eink/:id {op:"force"|"unforce"}
ab Firmware 1.5.0 zusätzlich (X-Firmware ≥ 1.5.0 oder X-Cap: act):
GET  /api/device/frame …  X-Cap: act           → X-Act „<nonce>/<n>/<p>/<e>“ (Aktionen der Seite, fehlt = keine)
GET  /api/device/frames?…&acts=1                → Zeilen „<P[.k]> <200|304> <länge> <etag> <seiten-id> <unterseiten> <aktionen|->“
POST /api/device/act {page, act, nonce}         → 200 {ok:true, text} | 409 {code:"stale"|"same"} | 410 {code:"expired"}
                                                  | 400 {code:"invalid"} | 422 {code:"refused"} | 429 {code:"rate"}
ab Firmware 1.8.0 zusätzlich (X-Firmware ≥ 1.8.0 oder X-Cap: ttl, p20):
GET  /api/device/frame|bundle …  X-Cap: ttl     → X-Ttl <sekunden> (Gültigkeit der Kopie, 0 = nicht aufheben)
GET  /api/device/frames|bundle?…&ttl=1          → Zeilen mit 11. Feld „<ttl|->“
     X-Cap: p20                                 → Plätze 1–20 mit Unterseiten (sonst 1–12), bis 16 Unterseiten je Abruf
```

- `page` zählt über die eingeschalteten Seiten und läuft im Kreis (`page=6` bei 5 Seiten = Seite 1); `X-Page` ist die
  tatsächlich gelieferte Seite.
- Kopfzeilen seit Firmware 1.2.0 (Server und Firmware kommen mit älteren Gegenstellen klar – Unbekanntes wird ignoriert):

  | Kopfzeile | Richtung | Inhalt |
  |---|---|---|
  | `X-Wake` | Gerät → Server | `timer` = von selbst aufgewacht, `button` = Einschaltknopf, Seitentaste oder Start (Einstecken, Neustart). Fehlt bei Firmware bis 1.1.2. In der Nachtruhe bekommt `timer` das Nachtbild, `button` die gewählte Seite; ohne `X-Wake` gilt: Seite 1 = Nachtbild, andere Seiten bleiben. |
  | `X-Rest` | Server → Gerät | nur in der Nachtruhe: Sekunden bis zu ihrem Ende (gleich `X-Refresh`). Firmware ab 1.2.0 springt dann nicht vorher zu Seite 1 zurück (kein Neuzeichnen in der Nacht); ältere Firmware wacht dafür nach `X-Home` einmal auf. |
  | `X-Prefetch` | Gerät → Server | `1` = Seite nur für den Flash-Zwischenspeicher (gilt nicht als angezeigt: Benachrichtigungen bleiben „ungezeigt“, zuletzt gezeigte Seite bleibt) |
  | `X-Page-Set` | Server → Gerät | Kennung der Seitenauswahl samt Reihenfolge (8 Hex-Zeichen); ändert sie sich, verwirft die Firmware ihren Zwischenspeicher. Ältere Server senden sie nicht (dann zählt `X-Pages`). |
  | `X-Page-Id` | Server → Gerät | zusätzlich `nacht` für das Nachtbild (`X-Page`/`X-Pages` bleiben die angefragte Seite, damit das Blättern stimmt) |
  | `X-Home` | Server → Gerät | Sekunden bis zurück zu Seite 1 (0 = nie), ab Firmware 1.1.2 |
  | `X-Orient` | Server → Gerät | Ausrichtung (Bits), ab Firmware 1.1.0 |
  | `X-Config` | Server → Gerät | ab 1.3.0: Geräte-Einstellungen, z. B. `pu=0;pf=10;ss=0;bc=5;g=1` (`pu` Teilaktualisierung 0/1, `pf` volles Bild alle N, `ss` Diashow-Minuten beim Laden, 0 = aus, `bc` kritischer Ladestand in %, `g` Graustufen erlaubt). Ab 1.3.1 dazu `kt=rev,frei1,frei2,1N5,1P1110,…` (Tastentabelle: Stand, „frei ab“ je Leiter in mV, 0 = automatisch, dann je Taste Leiter, Wirkung `N`/`P`/`R` Neu laden/`X` nichts und Zentrum in mV; ohne Tasten = Standardgrenzen; fehlt, solange der Server keine Tabelle kennt) und `kc=1` (bitte Tasten einmessen; verfällt nach 24 h). Ältere Firmware ignoriert sie. |
  | `X-Note` | Server → Gerät | ab 1.3.0: ID der Meldung im Band (fehlt ohne Band) – für „erledigt“ |
  | `X-Diag` | Gerät → Server | ab 1.3.0, bei jedem Abruf: Kennwerte `mv` Akkuspannung, `ma` Strom (mA, + = lädt), `tc` Temperatur (0,1 °C), `hk` freier Speicher (KB), `wm`/`fm`/`dm`/`am` Zeiten WLAN/Abruf/Zeichnen/wach des vorigen Durchgangs (ms), `i1`/`i2` Ruhespannung beider Tastenleitern (mV), `rr` Neustartgrund, `pn` Teilbilder seit dem letzten vollen, `pb` Teilaktualisierung gestört, `gl` gewählte Graustufen-Wellenform, `ch` lädt, `ob` Starts ohne Abruf (Rückfallzähler). Ab 1.3.1 bei wirklich jedem Abruf (nicht nur dem ersten nach dem Aufwachen) und dazu `r1`/`r2` Ruhewerte als Rohwert (0–4095), `f1`/`f2` wirksame „frei ab“-Grenzen (mV), `kr` Stand der Tastentabelle, `kn` eingemessene Tasten, `kp` Einmessung noch nicht beim Server, `ls` Light-Sleep beim Warten eingebaut, `us` USB angeschlossen |
  | `X-Keys` | Gerät → Server | ab 1.3.0: seit dem letzten Abruf gedrückte Tasten mit Spannungen beider Leitern, z. B. `N1110/2950,P2010/2951` (`N` Weiter, `P` Zurück, `E` Einschaltknopf, `-` nicht erkannt), höchstens 8 – zum Einmessen der geschätzten Tastengrenzen aus der Ferne. Ab 1.3.1 jede deutliche Abweichung einer Leiter vom Ruhewert, auch ohne erkannte Taste, höchstens 12: `N2942/5/3650/8/1/-1` = Taste (`R` Neu laden), mV L1/L2, Rohwert L1/L2, Bits (1 USB, 2 kurz vorher Light-Sleep, 4 eingemessene Tasten aktiv), Nummer der eingemessenen Taste (0–5, -1 = keine) |
  | `X-Rollback` | Gerät → Server | ab 1.3.0: Version, von der das Gerät nach Fehlstarts zurückgefallen ist; bis zum nächsten erfolgreichen Abruf |
  | `X-Acts` | Gerät → Server | ab 1.3.2: Wirkung der Tastendrücke seit dem letzten Abruf, je Eintrag `A/H/Q/ms/l1/l2`: Aktion (`N` Weiter, `P` Zurück, `R` neu laden, `W` Wecken per Einschaltknopf, `O` anderes), Übernahme (`S` kurz, `L` lang, `Q` während Laden/Zeichnen gemerkt, `W` Wecken; verworfen `D` Warteschlange voll, `B` Entprellen – dann ms = Anzahl), Bildquelle (`F` Flash, `A` ältere Kopie, dann Netz, `N` Netz, `U` unverändert, `Z` übersprungen, `X` Fehler, `-` ohne Bild), ms vom Druck bis zum Bild, Spannungen des Drucks. Der Server hängt den Text als „Wirkung“ an die Rohdaten mit denselben Spannungen. `X-Diag` ab 1.3.2 dazu `fi`, `sb`, `cv`, `zf` |
  | `X-Have` | Gerät → Server | ab 1.3.2, nur beim Sammelabruf: ETags der Kopien im Flash je Seite (`2="…",3="…"`) |
  | `X-Cap` | Gerät → Server | ab 1.5.0: Fähigkeiten, `act` = Aktionen per Taste (ab 1.8.0 zusätzlich `ttl`, `p20`; ab 1.9.0 `cg`, großer Countdown). Der Server schaltet sie auch über `X-Firmware` ≥ 1.5.0 frei; `X-Cap` erlaubt es eigenen Builds mit anderer Versionsnummer |
  | `X-Act` | Server → Gerät | ab 1.5.0, nur für fähige Geräte: `<nonce>/<n>/<p>/<e>` – nonce (12 Hex-Zeichen) und je Taste eine kurze Aktions-ID oder `-` (`n` = „Weiter“ 1 s, `p` = „Zurück“ 1 s, `e` = „Zurück“ 3 s). Fehlt auf Seiten ohne Aktion, auf dem Nachtbild, der Urkunde und Unterseiten; kommt auch mit 304 |

- Fehler: 401 `{code: "unknown"|"revoked"}` → Gerät löscht den Schlüssel und koppelt neu; 403 `{code: "blocked"}` → Hinweis,
  Gerät schläft eine Stunde; 5xx/Netz → Fehlerbild ab dem zweiten Fehlschlag, dann Rückzug 1, 2, 4 … 60 Minuten.

### Sicherheit

- **Lese-Schlüssel**: `wbd_` + 40 Zeichen (240 Bit Zufall). Gespeichert wird nur der SHA-256-Hash (wie bei Sitzungen und
  MCP-Schlüsseln). Er gilt **nur** für `/api/device/*`; Spiel-API, WebSocket, MCP und Admin lehnen ihn ab (Test
  `eink.test.js`). Er sieht nur die eigenen Seiten und kann nur die Aktionen der Seiten auslösen (Tipp, Stimme, Einladung,
  Freigabe einer im Spiel vorbereiteten Order – nie eine eigene Order anlegen; jede Freigabe steht im Audit-Log). Abmelden im Spiel oder durch die Spielleitung
  wirkt sofort.
- **Kopplung**: Code 6 Ziffern, 10 Minuten, einmal verwendbar; dazu ein Geräte-Geheimnis (256 Bit), ohne das niemand den
  Schlüssel abholen kann – ein abgelesener Code allein hilft also nur dem, der ihn im eigenen Konto eingibt. Grenzen: 8 falsche
  Codes je Spieler und 10 Minuten, 20 Versuche je Anschluss und 10 Minuten, 12 Kopplungsstarts je Anschluss und Stunde,
  höchstens 500 offene Kopplungen, 5 Geräte je Spieler.
- **Daten am Gerät**: nur der Spielername (für die Kopfzeile der Einrichtung) – keine E-Mail, kein Passwort, keine IDs anderer
  Spieler. Im Protokoll des Servers stehen Geräte-ID und Spielername, nie Schlüssel oder Geheimnis.
- **Transport**: Bei `https://` prüft die Firmware das Serverzertifikat (Vorgabe: ISRG Root X1/X2; eigene Zertifizierungsstelle
  mit `tools/ca.py`, siehe unten). `http://` ist im Heimnetz erlaubt (z. B. `http://<pi>:8086`); der Schlüssel kann dann im WLAN
  mitgelesen werden, erlaubt aber nur das Lesen der Seiten dieses Spielers.
- WLAN-Passwort und Schlüssel liegen im NVS-Speicher des ESP32-C3 (nicht verschlüsselt; wer das Gerät per USB ausliest, kommt
  daran). Verlorenes Gerät: im Spiel abmelden.
- Größen: Anfragen an die Gerät-Routen dürfen höchstens 64 KB JSON enthalten (allgemeiner Parser der API), Bilder haben feste Größen; Formate,
  Drehung und Seiten werden gegen Listen geprüft.

## Diagnose, Rückfall, Akku und Diashow (ab Firmware 1.3.0)

### Selbsttest-Bericht und Kennwerte

`POST /api/device/report` (Geräteschlüssel, JSON) nimmt nur feste Felder an (`reason`, `fw`, `wake`, `reset`, `adc`, `keys`,
`bat`, `wifi`, `mem`, `t`, `ota`, `cfg`, `partial`), Zahlen werden begrenzt, alles andere fällt weg. Die **SSID wird nie im
Klartext gespeichert**: am Gerät steht ein je Gerät gesalzener Hash (8 Hex-Zeichen) und ein Hinweis aus erstem Zeichen und Länge
(„Z… (7 Zeichen)“) für die Anzeige beim Spieler. Gespeichert werden die letzten 5 Berichte, die letzten 60 Tastendrücke
(`X-Keys` und Bericht) und 12 Ereignisse je Gerät (`server/src/eink/devices.js`, Tabelle `eink_devices`). Kennwerte aus
`X-Diag` ersetzen jeweils die vorigen.

Im **Diagnose-Export** steht der Abschnitt `infomonitorGeraete` (`diagsections.js`): je Gerät nur eine laufende Nummer,
Firmware, Einstellungen, Kennwerte, Tastendrücke, Berichte (SSID nur als Hash, ohne Hinweis) und Ereignisse; dazu je Taste
Anzahl, Minimum, Median und Maximum beider Leiterspannungen – damit lassen sich `WIBO_BTN1_BANDS` und `WIBO_BTN2_SPLIT_MV`
aus der Ferne einmessen. Keine Geräte-ID, kein Spieler, kein Gerätename.

### Rückfall nach misslungenem Update

Firmware ab 1.3.0 (`src/rollback.cpp`) zählt im NVS (Namensraum `wibo_ota`) die Starts der neuen Version **ohne erfolgreichen
Abruf**. Ein erfolgreicher Abruf (Bild oder 304) bestätigt die Version (Zähler 0). Starts ohne WLAN zählen nicht (sonst
fiele ein Gerät an einem fremden Ort zurück). Nach **3** Fehlstarts setzt die Firmware die vorige App-Partition als Startpartition
(`esp_ota_set_boot_partition`) und startet neu; klappt das nicht, über den ESP-IDF-Rollback
(`esp_ota_mark_app_invalid_rollback_and_reboot`, das Arduino-ESP32-Bootloader-Abbild hat `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE`).
Die alte Version (ab 1.3.0) meldet den Rückfall mit `X-Rollback`, bis ein Abruf gelingt.

Ältere Firmware (bis 1.2.3) kennt das nicht – fällt sie selbst zurück (z. B. Bootloader-Rollback) oder installiert das Update
nicht, erkennt der Server das trotzdem: Nach dem Ausliefern (`GET /api/device/firmware`) erwartet er beim nächsten Abruf die
neue Version. Meldet sich das Gerät zweimal hintereinander mit der alten, gilt das Update als **fehlgeschlagen**.

In beiden Fällen bietet der Server diese Version dem Gerät nicht noch einmal an (`X-Firmware-Target` fehlt), schickt eine
Meldung (Thema „Infomonitor-Gerät“) und zeigt beim Gerät „Update … fehlgeschlagen“ bzw. „… zurückgefallen“. „Update erneut
versuchen“ (Diagnose) hebt die Sperre auf; eine neuere Version wird ohnehin wieder angeboten.

### Weckgrund und Grund eines misslungenen Updates (Zählung ab Firmware 1.3.1, Grund ab 1.4.4)

**Weckgrund.** Der Server zählt je Gerät jede Wachphase einmal (`d.wk` in `eink_devices`: Stundenfächer über 7 Tage, letzter
Weckgrund, letzter Zeitgeber am Akku). Gezählt wird nur der Abruf der angezeigten Seite, der `X-Diag` trägt (Firmware ab 1.3.1),
nicht der Sammelabruf. Ab 1.4.4 schickt die Firmware in `X-Diag` `wn=` (Nummer der Wachphase seit dem Kaltstart); bei älterer
Firmware gelten zwei Abrufe mehr als 60 s auseinander als zwei Wachphasen. Einordnung aus `X-Wake` und `rr`
(`esp_reset_reason_t`, ESP-IDF 4.4):

| `rr` | Bedeutung | Klasse |
|---|---|---|
| 8 | `ESP_RST_DEEPSLEEP`: Aufwachen aus dem Tiefschlaf | `X-Wake: timer` → **Zeitgeber**, `button` → **Knopf** |
| 1 | `ESP_RST_POWERON`: Strom an (Akku eingesteckt, Halteleitung losgelassen) | **Kaltstart** |
| 9 | `ESP_RST_BROWNOUT`: Unterspannung | **Kaltstart** |
| 2, 0 | `ESP_RST_EXT` (externer Reset), `ESP_RST_UNKNOWN` | **Kaltstart** |
| 3 | `ESP_RST_SW`: `esp_restart()`, etwa nach einem Update | **Neustart** |
| 4–7 | `ESP_RST_PANIC`, `ESP_RST_INT_WDT`, `ESP_RST_TASK_WDT`, `ESP_RST_WDT`: Absturz, Watchdog | **Neustart** |
| 10 | `ESP_RST_SDIO` | **Neustart** |

Am Netzteil zählt eine Wachphase, wenn `X-Diag` `ch=1` oder `us=1` meldet. Im Spiel steht beim Gerät (Übersicht)
„Aufgewacht (24 h): 12× Zeitgeber, 3× Knopf, 0× Kaltstart“ mit dem letzten Weckgrund, ob am Akku oder am Netzteil; der
Reiter Diagnose zeigt dazu 7 Tage und den letzten Zeitgeber am Akku, die Admin-Geräteliste dieselben Zahlen kompakt.

**„Wacht am Akku nicht von selbst auf“.** Kommt das Gerät am Akku (nicht am Netzteil) nur per Knopf, Kaltstart oder
Neustart, führt der Server eine Strecke: Beginn, Anzahl dieser Wachphasen und wie oft der angekündigte planmäßige Abruf
(`nextAt` + 15 Minuten) dabei schon verstrichen war. Die Warnung gilt ab mindestens 6 Stunden Strecke, zwei Wachphasen und
einem ausgefallenen Abruf; ein Zeitgeber am Akku beendet sie. Einmal je Strecke, höchstens einmal am Tag, kommt sie zusätzlich
als Benachrichtigung (Thema „Infomonitor-Gerät“) und als Ereignis `weckt-nicht`. Wartet in dieser Lage ein Update, steht
„Update wartet – Einstellung ‚Sofort‘ wählen oder ans Netzteil“ (Firmware vor 1.4.3 kennt `X-Update-Now` nicht: dann nur
„ans Netzteil“). Typische Ursache ist die Halteleitung der Stromversorgung (`WIBO_PIN_LATCH`, siehe oben).

**Grund eines misslungenen Updates.** Ab 1.4.4 merkt sich die Firmware den Grund im RTC-Speicher und schickt ihn mit dem
nächsten Abruf in `X-Diag`, bis der Server ihn hat: `of` (Grund), `oh` (HTTP-Status bzw. Fehler von `HTTPClient` < 0; bei
`of=8` der Ladestand), `oe` (`Update.getError()`), `ov` (Version als `a·10000 + b·100 + c`).

| `of` | Grund |
|---|---|
| 1 | Server antwortet nicht mit 200 (`oh` = Status) |
| 2 | Antwort ohne passende Version, Prüfsumme oder Länge |
| 3 | `Update.begin` fehlgeschlagen (zu wenig Platz) |
| 4 | Übertragung abgebrochen (Verbindung zu, Zeitüberschreitung) |
| 5 | `Update.write` fehlgeschlagen |
| 6 | SHA-256 stimmt nicht |
| 7 | `Update.end` fehlgeschlagen |
| 8 | zu wenig Akku (unter `WIBO_OTA_MIN_BATTERY`), einmal je Version – das Update ist nur verschoben |
| 9 | keine Verbindung zum Server |

Der Server legt je Wachphase einmal das Ereignis `update-fehler` („Update fehlgeschlagen: Grund“) bzw. `update-verschoben`
an und zeigt den Grund beim Gerät, bis es die Version hat. Im Diagnose-Export stehen je Gerät `updateFehler` und `wecken`,
in `infomonitor` die Zählung je Grund und die Zahl der Geräte mit Warnung.

### Akku kritisch: „Bitte laden“

Liegt der Ladestand bei **5 %** oder darunter (`bc` aus `X-Config`, mindestens 3 %) und lädt das Gerät nicht, zeichnet es einmal
das Bild „Bitte laden“ und geht in den Tiefschlaf **ohne Wecker** – nur der Einschaltknopf weckt es. Ist der Akku dann noch
kritisch, schläft es sofort wieder (ohne neu zu zeichnen); lädt es (USB oder Strom > 5 mA), läuft es normal weiter.

### Diashow am Netzteil

Ist „Diashow am Netzteil“ eingeschaltet und das Gerät **lädt** (BQ27220-Strom über 5 mA oder USB erkannt), schläft es höchstens
die eingestellten Minuten und blättert dann eine Seite weiter – aus dem Flash-Zwischenspeicher, ohne WLAN, solange die Kopie
frisch ist. Der Server-Takt bleibt (die Seiten werden wie sonst neu geholt). Nie auf Akku und nie in der Nachtruhe; die
Rückkehr zu Seite 1 („Seite halten“) gilt während der Diashow nicht.

Dafür gibt es die Seite **„Bilder des Tages“** (`bilder`): Während der Diashow liefert der Server alle 5 Minuten das nächste
Szenenbild des Tages (eigener Bild-Zwischenspeicher-Schlüssel), auf Akku bleibt das beste Bild stehen.

### Teilaktualisierung (Test)

Bis Firmware 1.5 ab Werk **aus**, ab 1.6.0 ab Werk **an** (siehe „Ab Firmware 1.6.0“). Eingeschaltet merkt sich das Gerät das zuletzt gezeigte Bild im Flash (`/shown.bin`, 52 KB) und vergleicht
das neue Zeile für Zeile. Gezeichnet wird nur das Rechteck der geänderten Zeilen (in Spalten auf 8 Pixel gerundet) über das
UC81xx-Teilfenster (Befehle 0x91 Teilmodus an, 0x90 Fenster, 0x92 aus). Ein volles Bild kommt nach N Teilbildern (Vorgabe 10),
nach der Nachtruhe, nach jedem lokalen Bildschirm (Fehler, Einrichtung, Ausgeschaltet …), wenn mehr als 60 %
(`WIBO_PARTIAL_MAX_PCT`) geändert sind, beim Einschalten der Einstellung und nach jedem Neustart. Unverändertes Bild:
nichts zeichnen. Meldet der Controller beim Teilbild keine Rückmeldung, schaltet die Firmware die Teilaktualisierung bis zum
nächsten Neustart ab (Kennwert `pb=1`). Nur schwarzweiß und nur mit Seiten-Zwischenspeicher. Ganz ausbauen: `WIBO_PARTIAL=0`.

## Ab Firmware 1.4.0: Unterseiten, Schnellwahl, Profile, Ereignis-Sprung, Update-Fenster, WLANs aus dem Spiel

**Ehrlich vorweg:** Alles in diesem Abschnitt ist gebaut, auf dem Server mit Tests (`server/src/einkfw14.test.js`) geprüft und
für `x3` und `x3-gray` fehlerfrei übersetzt – aber **noch nicht am Gerät erprobt**. Was am Gerät zu prüfen ist, steht am Ende
des Abschnitts.

Firmware 1.2.x bis 1.3.2 läuft unverändert weiter: Der Server schickt die neuen Kopfzeilen, `pm=`/`pt=1` in `X-Config` und die
Unterseiten nur an Geräte, die sich mit `X-Firmware` ≥ 1.4.0 melden. Neue Endpunkte kommen nur dazu.

### Unterseiten

Seiten mit Unterseiten (`server/src/eink/subpages.js`, im Spiel je Seite schaltbar unter Infomonitor → Seiten):

| Seite | Unterseite | Vorgabe |
|---|---|---|
| Kurse | je Wert die Großanzeige | an |
| Merkliste | je Wert die Großanzeige | aus |
| Börsennachrichten | je Meldung eine ganze Seite (Spielmeldungen mit Szenenbild, wenn Platz ist) | an |
| Benachrichtigungen | je Meldung eine ganze Seite | an |
| Zeitung lesen | je Zeitungsseite eine Unterseite (Übersicht = Titelseite) | an |
| Firmen-Steckbrief | reihum: je weiterer Depot-/Merklistenwert ein Steckbrief (nur bei `card` = reihum) | an |
| Clan & Freunde | Clan-Pinnwand ausführlich, dann je Unterhaltung die letzten Nachrichten (nichts gilt als gelesen) | an |
| Begriff des Tages | ausführliche Erklärung, dann bis zu zwei verwandte Begriffe | an |

Höchstens 5 Einträge je Seite (`SUB_MAX`), höchstens 8 Unterseiten in einem Sammelabruf. Am Gerät: **kurz** blättert von der
Übersicht (Unterseite 0) Eintrag für Eintrag und nach dem letzten zur nächsten Seite (rückwärts entsprechend), **lang** auf einer
Seitentaste wechselt auf Seiten mit Unterseiten gleich die Seite (auf Seiten ohne Unterseiten wie bisher: alles neu laden). Der
Einschaltknopf 1 s lädt immer alles neu.

Protokoll: `GET /api/device/frame?page=P&sub=k` → Kopfzeilen `X-Sub` (gelieferte Unterseite), `X-Subs` (Anzahl der Unterseiten
dieser Seite; 0 = keine). Sammelabruf mit `subs=1`: je Zeile `<P[.k]> <200|304> <länge> <etag> <seiten-id> <unterseiten>`,
`X-Have` nimmt auch `P.k="etag"`. Die Firmware legt Unterseiten als `/p<P>s<k>.bin` ab (Schlüssel `P | k << 8`), nur solange
mindestens `WIBO_SUB_MIN_FREE` (3 Bilder) im Dateisystem frei bleiben; sonst zeigt sie die Unterseite nur aus dem Netz.
Weniger Unterseiten als vorher: überzählige Dateien werden gelöscht (`cache::trimSubs`).

### Schnellwahl (Einschaltknopf zweimal)

Zweiter Druck auf den Einschaltknopf binnen **600 ms** (`WIBO_DOUBLE_MS`) nach dem Loslassen des ersten → Lieblingsseite
(`X-Fav`, im Spiel „Lieblingsseite“, Vorgabe Seite 1). Gilt im Wachzustand und beim Wecken aus dem Tiefschlaf (der erste Druck
weckt, die Firmware wartet dann auf den zweiten). Folge: **Ein einfacher Druck auf den Einschaltknopf wirkt 600 ms später** als
bisher. Wird der zweite Druck gehalten, schaltet das Gerät wie gewohnt nach 3 s aus. Die Seitentasten wecken weiterhin nicht
(`WIBO_WAKE_ADC_PINS 0`); `hw.cpp` ist unverändert. In der Diagnose erscheint die Schnellwahl als Aktion `F`.

### Tageszeit-Profile

Im Spiel einschaltbar (Vorgabe aus): je Zeitfenster eine Seite – morgens bis zur Eröffnung (Vorgabe Briefing), Handel (Markt),
abends (Abendhandel), Wochenende und Feiertage („auto“ = Wochenendhandel, sonst Abendhandel); nur zwischen `from` und `to`
(Vorgabe 6–22 Uhr). Der Server merkt sich das Fenster je Gerät; **beginnt ein neues Fenster**, schickt er beim nächsten
planmäßigen Abruf (`X-Wake: timer`, kein Vorabruf, nicht in der Nachtruhe) einmal dessen Seite mit `X-Jump: p` – nur wenn
`X-Diag ui` (Sekunden seit dem letzten Tastendruck) mindestens 300 ist (bei „Seite halten: nie“ 1800). Das allererste Fenster
löst keinen Sprung aus. `X-Home-Page` nennt die Seite, zu der das Gerät ohne Tastendruck zurückkehrt (Profilseite statt Seite 1).

### Ereignis-Sprung

Einmal je Ereignis (abschaltbar, Vorgabe an), nur beim planmäßigen Abruf und mit `ui` ≥ 120: laufendes Battle → „Battle live“;
eiliger Kursalarm → Kurse (Unterseite des Werts); ausgeführte Order → Depot bzw. Markt; sonst neue wichtige Meldung →
Benachrichtigungen. Ist „Orders & Risiko“ eingeschaltet, springt das Gerät nach einem Battle-Start und vor den Meldungen dorthin,
sobald ein Turbo (Haupt- oder Battle-Depot) näher als die Knock-out-Schwelle steht als eingestellt (Vorgabe 3 %, wählbar 1, 2, 3, 5,
8 %) oder die Margin-Auslastung des Hauptdepots die Schwelle erreicht (Vorgabe 80 %, wählbar 60, 70, 80, 90 %) – je Turbo bzw.
Margin und Handelstag einmal (`r:ko:<Produkt>:<Tag>`, `r:mg:<Tag>`; alle gerade anstehenden Alarme gelten mit einem Sprung als
erledigt). Schwellen je Spieler in `p.eink.risk` (`PUT /api/eink/risk`, Einstellungen › Infomonitor › Seiten › „Orders & Risiko“;
`eink/eventpages.js` `riskAlarms`). `X-Jump: e`. Erledigte Ereignisse merkt der Server je Gerät (`evDone`, höchstens 40). Nach jedem Sprung gilt
für die Rückkehr zur Startseite die Zeit ab dem Sprung (`sinceHold`).

### Update-Fenster

Je Gerät (Infomonitor → Gerät → Firmware): **Nachts** (Vorgabe; in der Nachtruhe, ohne Nachtruhe 1–5 Uhr; wartet ein Update schon 48 h, kommt es
beim nächsten planmäßigen Abruf auch außerhalb, `UPD_WAIT_MAX_MS`), **Sofort**, **Nur am
Netzteil** (ohne Rückfall). `X-Firmware-Target` kommt nur, wenn (1) der Abruf planmäßig ist (`X-Wake` nicht `button`), (2) ab 1.4.0 seit dem
letzten Tastendruck mindestens 300 s vergangen sind (`ui`) und (3) das Fenster offen ist. Die Spielleitung kann je Gerät „Update
erzwingen“ (Admin → Betrieb → Infomonitore): dann gilt (3) nicht, (1) und (2) schon. Bei **Sofort** gelten (1) bis (3) nicht: das Update kommt beim nächsten Abruf, auch nach Tastendruck. Rückfall nach Fehlstarts und „Update
erneut versuchen“ bleiben wie bisher. Firmware bis 1.3.2 meldet kein `ui`; sie bekommt das Update im Fenster bei einem
planmäßigen Abruf. Beim Gerät steht „Update X nachts“ bzw. „am Netzteil“, solange es wartet.

### Teilaktualisierung: volles Bild nach Zeit, Testmuster, Kennwerte

- Zusätzlich zu „volles Bild alle N Teilbilder“ zeichnet die Firmware spätestens nach `pm` Minuten (`X-Config pm=`, wählbar 10,
  30, 60, 120; Vorgabe 30) wieder voll.
- **Testmuster** (Gerät → „Testmuster zeichnen“, `PATCH {ptest:true}`, verfällt nach 2 h): `X-Config pt=1`. Das Gerät zeichnet
  ein volles Bild mit Raster und danach 5 Teilbilder mit je einem geänderten Feld – auch wenn die Teilaktualisierung aus ist – und
  meldet mit dem nächsten Abruf `pt=1`, `fd` (Dauer volles Bild), `pd` (Dauer letztes Teilbild). Danach zeichnet es die Seite
  wieder aus dem Flash. Nur schwarzweiß (nicht im Graustufen-Modus).
- `X-Diag` ab 1.4.0 dazu: `ui` Sekunden seit dem letzten Tastendruck, `pq` Teilbilder seit dem Start, `pd`/`fd` Dauer des
  letzten Teil- bzw. vollen Bildes (ms), `cs` Unterseiten im Flash, `pt` Testmuster gezeichnet.

### WLANs aus dem Spiel

Unter Infomonitor → Gerät → „WLANs am Gerät“: Liste der gespeicherten SSIDs (Gerät meldet sie in `X-Nets`, prozentkodiert,
**nie Passwörter**), hinzufügen (SSID, Passwort, Priorität 1–5), entfernen, Priorität ändern, offene Aufträge zurücknehmen. Die
Geste „WLANs verwalten“ am Gerät bleibt.

Ablauf: Spiel `PATCH /api/eink/devices/:id {wifi:{op:'add',ssid,pass,prio}}` → Server verschlüsselt sofort und legt einen
Auftrag an → nächster Abruf: `X-Wifi: <offene Aufträge>` → Gerät holt `GET /api/device/wifi` → `{ops:[{id,op,ssid,prio,iv,ct,tag}]}`
→ Gerät bestätigt `POST /api/device/wifi/ack {got:[id]}` (Server löscht das Passwort sofort) → beim **nächsten Aufwachen**
probiert das Gerät zuerst das neue WLAN; klappt es, wird es gespeichert (an die gewünschte Stelle), sonst behält es die alten und
meldet `{res:[{id,ok:false,why}]}` (Spiel zeigt den Grund, Meldung Thema „Infomonitor-Gerät“). Entfernen und Priorität wirken
sofort beim Abholen; das gerade genutzte und das letzte WLAN bleiben.

Sicherheit:

- **Liegezeit**: Das Passwort liegt nur, bis das Gerät den Empfang bestätigt, höchstens **24 h** (`WIFI_TTL_MS`), dann wird es
  gelöscht (Auftrag „abgelaufen“). Neu koppeln verwirft offene Passwörter.
- **Verschlüsselt gespeichert**: Aus dem Lese-Schlüssel des Geräts (entsteht beim Koppeln, auf dem Server liegt nur sein Hash)
  leitet der Server ein X25519-Schlüsselpaar ab (`HMAC-SHA-256(Schlüssel, "wibo-wifi-store-v1")`); gespeichert wird nur der
  öffentliche Teil (`wpub`). Passwörter werden mit ECIES verschlüsselt (flüchtiger X25519-Schlüssel, AES-256-GCM, Zusatzdaten
  Gerät|Auftrag|SSID). Entschlüsseln kann der Server nur, während das Gerät mit seinem Schlüssel anfragt – eine gestohlene
  Datenbank allein reicht nicht. Ersatz für Geräte, die sich noch nicht mit 1.4.0 gemeldet haben: Server-Geheimnis
  `EINK_WIFI_SECRET` (mindestens 16 Zeichen) aus der Umgebung. Ist keins von beiden da, ist die Funktion aus und das Spiel nennt
  den Grund.
- **Übertragung**: nur über HTTPS (`GET /api/device/wifi` antwortet über HTTP mit 403; die Firmware fragt bei `http://`-Servern
  gar nicht erst), in einer eigenen Antwort statt in Kopfzeilen, und zusätzlich mit AES-256-GCM verschlüsselt (Schlüssel
  `HMAC-SHA-256(Lese-Schlüssel, "wibo-wifi-wire-v1")`, Zusatzdaten = Auftrags-ID). Das Gerät entschlüsselt mit mbedTLS.
- **Nie** in Logs, Ereignissen, Diagnose, Admin-Liste oder Diagnose-Export: `eink_devices.wifi`, `.nets` und `.wpub` sind in
  `server/src/diagsections.js` ausdrücklich mit `excludeDiagnose` ausgenommen; die Admin-Ansicht (`view`) enthält keine
  WLAN-Daten, nur der Besitzer sieht SSIDs (`ownView`).
- Am Gerät liegt das Kandidaten-WLAN bis zur Prüfung im NVS (wie die übrigen WLAN-Passwörter, unverschlüsselt).

Priorität: Die Firmware probiert die Netze in der gespeicherten Reihenfolge, solange ihr Signal mindestens
`WIBO_WIFI_PRIO_RSSI` (−75 dBm) hat; schwächere danach nach Signalstärke.

### Am Gerät noch zu prüfen

- Doppeldruck: Wird der zweite Druck aus dem Tiefschlaf sicher erkannt (Startzeit bis `secondPower`)? Stört die zusätzliche
  Wartezeit von 600 ms beim einfachen Druck?
- Langer Druck auf eine Seitentaste auf „Kurse“ wechselt die Seite, auf anderen Seiten lädt er neu.
- Platz im Flash mit Unterseiten (`cs` in der Diagnose), Verhalten bei vollem Dateisystem.
- Testmuster: Bleiben Schatten? Wie lang sind `pd`/`fd`?
- WLAN aus dem Spiel: Abholen über HTTPS, Prüfen beim nächsten Aufwachen, falsches Passwort (alte WLANs bleiben, Meldung
  kommt), Entfernen/Priorität. Hinter einem Proxy muss `trust proxy` stimmen, sonst antwortet der Server mit 403.
- Update-Fenster „nachts“: Mit Nachtruhe kommt das Update beim ersten planmäßigen Abruf in der Nachtruhe (dem, der das
  Nachtbild holt). Ohne Nachtruhe und mit „Akku schonen“ wacht das Gerät zwischen 1 und 5 Uhr oft nicht auf – dann
  kommt das Update nach 48 h Wartezeit beim nächsten planmäßigen Abruf ohne Bedienung (Rückfall, am Gerät zu prüfen).

## Ab Firmware 1.5.0: Aktionen per Taste

Zwei Dinge lassen sich am Gerät erledigen, ohne das Spiel zu öffnen: der **Tagestipp** des Prognose-Tippspiels (WIBO-10) im
Morgen-Briefing und **Abstimmungen** (Hauptversammlung samt Aktionärsanträgen, Aktionärskampagnen) auf der Seite
„Abstimmungen“. Dazu kamen später Battle-Einladungen, das Tippspiel und das Freigeben einer im Spiel vorbereiteten Order
(siehe „Battle-Einladungen, Tippspiel, Order freigeben“). **Keine freie Ordereingabe am Gerät** – kein Kauf, kein Verkauf,
kein Limit, das nicht vorher im Spiel angelegt wurde.

### Tasten

| Taste | Morgen-Briefing (Tagestipp) | Abstimmungen (aktueller Punkt) |
|---|---|---|
| „Weiter“ 1 s (0,9 s bis unter 3 s) | steigt (`up`) | dafür (`yes`) |
| „Zurück“ 1 s (0,9 s bis unter 2,5 s) | fällt (`dn`) | dagegen (`no`) |
| „Zurück“ 3 s (2,5 s bis unter 5 s) | – (wie „Zurück“ 1 s) | Enthaltung (`abs`) |

- Die Tasten stehen im Bild (schwarze Schilder „Weiter 1 s“ usw.), nur auf Geräten, die Aktionen können. Der eigene Tipp
  fällt als Taste weg („Dein Tipp: steigt“ – „Zurück 1 s fällt“ ändert ihn bis zum Tippschluss).
- Auf Seiten ohne Aktion bleibt alles wie bisher: langer Druck lädt neu bzw. wechselt die Seite (Unterseiten), „Weiter“ 3 s
  markiert die Meldung im Band, „Zurück“ 5 s öffnet den Selbsttest. „Zurück“ 2,5 bis 5 s wirkt dort wie ein langer Druck.
- Der Einschaltknopf löst nie eine Aktion aus (kurz blättern, 1 s neu laden, zweimal Schnellwahl, 3 s aus). Auf Seiten mit
  Aktionen lädt man mit dem Einschaltknopf 1 s neu.
- Abstimmungen gehen Punkt für Punkt: Nach der Stimme zeigt die Seite den nächsten Punkt ohne eigene Stimme. Bei einer
  Kampagne heißt „dafür“ anschließen, „dagegen“ dagegenstellen, „Enthaltung“ keine Zusage (der Punkt gilt dann als erledigt).

### Ablauf

1. Der Server ermittelt beim Zeichnen den Zustand der Seite (`eink/actions.js` `actState`): Frage bzw. aktueller Punkt und
   eigene Stimme. Daraus entsteht die **nonce** = SHA-256(`wibo-act|<Gerät>|<Seite>|<Zustand>`), gekürzt auf 12 Hex-Zeichen.
   Sie steckt mit den Tasten in `X-Act` (bzw. im 7. Feld des Sammelabrufs mit `acts=1`).
2. Die Firmware merkt sich `X-Act` je Seite im RTC-Speicher, passend zur Kopie im Flash. Langer Druck auf eine Seitentaste:
   `POST /api/device/act {page, act, nonce}` (Seitennummer wie beim Blättern), danach holt sie die Seite neu.
3. Der Server prüft der Reihe nach: Grenze je Gerät (8 in 10 Minuten → 429), bekannte Aktion (400), Seite und nonce
   (passt nicht → 409 `stale`: das Bild war veraltet, z. B. inzwischen im Spiel getippt oder von einem anderen Gerät
   abgestimmt; nonce gehört zu einem anderen Gerät → ebenfalls `stale`), Frist (Tippschluss bzw. Versammlungsende vorbei →
   410 `expired`), Doppelabgabe (gleiche Wahl mit dem alten Bild noch einmal → 409 `same`). Dann gibt er den Tipp bzw. die
   Stimme über dieselben Funktionen ab wie das Spiel (`predict.tip`, `agm.vote`, `pAct.pledge`) – lehnt das Spiel ab, 422.
4. Die Bestätigung steht 3 Minuten im Band der Seite: „Tipp: steigt – gespeichert“, „Stimme NVLT Sonderdividende: dafür –
   gespeichert“; Ablehnungen ebenso („Frist abgelaufen – nicht gespeichert“, „Anzeige war veraltet – nichts gespeichert“).

**Ältere Firmware** (ohne `X-Firmware` ≥ 1.5.0 und ohne `X-Cap: act`) bekommt weder `X-Act` noch Tastenhinweise; das
Briefing zeigt den Tagestipp nur zum Lesen, „Abstimmungen“ den Hinweis „Abstimmen im Spiel (QR-Code) oder ab Firmware 1.5.0
per Taste“. Die Firmware 1.5.0 schickt `X-Cap: act` und kommt mit älteren Servern klar (ohne `X-Act` keine Aktion, langer
Druck lädt wie bisher neu). Die Zählung der Tastendrücke (`X-Acts`) kennt dafür die Aktion `T`. Der RTC-Speicher bekommt
eine neue Kennung („WB05“): Nach dem Update startet das Gerät einmal mit leerem RTC-Stand (wie bei jedem Format-Wechsel).

Statistik: `stats.acts` (gespeichert) und `stats.actsRejected` (abgelehnt) im Admin-Bereich des Infomonitors.

### Battle-Einladungen, Tippspiel, Order freigeben

Drei weitere zuschaltbare Seiten nutzen dieselben Aktionen (`X-Act`, `POST /api/device/act`, nonce, Frist, Bestätigung im
Band; `eink/actpages.js`). Nur Server – jede Firmware ab 1.5.0 kann sie, ältere zeigen den Hinweis aufs Spiel.

| Seite | „Weiter“ 1 s | „Zurück“ 1 s | „Zurück“ 3 s |
|---|---|---|---|
| Battle-Einladungen | annehmen (`acc`) | ablehnen (`dec`) | – |
| Tippspiel | Auswahl wechseln (`nx`) | gewählte Antwort abgeben (`ok`) | nächste Frage (`sk`) |
| Order freigeben | freigeben (`fr`), danach: jetzt senden (`ok`) | verwerfen (`vw`), danach: abbrechen (`ab`) | – |

- **Battle-Einladungen**: die älteste offene Einladung an den Spieler (`g.bat.invites`), angenommen bzw. abgelehnt über
  `battles.js respond` wie im Spiel. Läuft schon ein Battle (oder ein Turnier), gibt es nur „ablehnen“ und einen Hinweis.
  Frist = Ablauf der Einladung. Wochenend-Modi (Montags-Tipp, Wochenend-Portfolio) haben keine Dauer: „Wertung am nächsten
  Handelstag“.
- **Tippspiel**: Fragen nach Tippschluss sortiert, die erste ohne eigenen Tipp ist dran. Die Auswahl merkt sich der Server
  (`p.eink.tsel`), übersprungene Fragen `p.eink.tskip` (sind alle übersprungen, geht es von vorn los). Abgegeben wird mit
  Sicherheit „normal“ über `predict.tip` bzw. beim Montags-Tipp über `bat.wkEntry` – dort ergänzt der Tipp die bisherige
  Abgabe (andere Werte bleiben). Am Gerät gibt es für den Montags-Tipp nur tiefer / gleich / höher (Schluss −1 %, Schluss,
  +1 %, `MON_STEP_PCT`); genauere Kurse im Spiel. Lange Antwortlisten (beste Branche) zeigen einen Ausschnitt um die Auswahl.
- **Order freigeben**: Die Order entsteht **nur im Spiel**: im Orderformular „Am Infomonitor freigeben …“ (nur mit gekoppeltem
  Gerät, Hauptdepot, Limit- oder Market-Order an der Börse, gültig bis Handelsschluss oder auf Widerruf, ohne Bracket/OCO/
  Iceberg) → `PUT /api/eink/prep`. Eine neue Vorbereitung ersetzt die alte. Sie gilt 15 Minuten, 1, 4 oder 24 Stunden
  (Einstellungen › Infomonitor › Seiten, „Vorbereitete Order gilt“, Vorgabe 1 Stunde) und lässt sich dort auch verwerfen
  (`DELETE /api/eink/prep`). Am Gerät: „Weiter“ 1 s = freigeben, dann binnen **2 Minuten** (`ARM_MS`) „Weiter“ 1 s noch einmal =
  senden (das Bild zeigt dazwischen „Wirklich senden?“). Beim Senden:
  1. **Sicherheitsband** (`PREP_BAND_PCT` 5 %, Einstellung `einkPrepBandPct`): Hat sich der Kurs seit der Vorbereitung um mehr
     bewegt oder liegt ein Limit weiter vom aktuellen Kurs weg, lehnt der Server mit Grund ab („Kurs hat sich seit der
     Vorbereitung um +8,0 % bewegt (erlaubt ±5 %) – nicht gesendet“, 422). Die Seite zeigt den Grund schon vorher an.
  2. **Dieselben Prüfungen wie im Spiel**: `g.placeOrder` (Kaufkraft, Kursraster, ±20 %, Sperren, Insiderregeln,
     Meldeschwellen/Pflichtangebot, höchstens offene Orders …). Die Kennung der Vorbereitung ist die `clientId` – ein doppelter
     Druck kann keine zweite Order erzeugen.
  3. **Protokoll**: Audit-Log `einkPrep`, `einkOrder` (mit Geräte-ID, Kurs bei Vorbereitung und beim Senden), `einkOrderRefused`,
     `einkPrepDrop`; dazu eine Benachrichtigung „Order am Infomonitor freigegeben“.
- **Grenzen**: Wechseln der Auswahl, nächste Frage, freigeben und abbrechen zählen getrennt (40 in 10 Minuten,
  `ACT_NAV_RATE`); alles, was etwas speichert oder sendet, wie bisher 8 in 10 Minuten.

### Am Gerät noch zu prüfen

- Trifft man „Zurück“ 3 s sicher (2,5 s bis unter 5 s), ohne versehentlich den Selbsttest (5 s) oder nur „Zurück“ 1 s zu
  erwischen? Schwelle notfalls über `WIBO_ACT_HOLD2_MS` verschieben.
- Bestätigung im Band: Kommt sie nach dem Druck schnell (WLAN-Aufbau, `POST`, dann Abruf der Seite) und bleibt sie bis zum
  nächsten Bild stehen?
- Kopie aus dem Flash nach einem Sammelabruf: Passt die gemerkte `X-Act` zur gezeigten Kopie (z. B. nach einem Tipp im Spiel
  → „Anzeige war veraltet“ statt einer falschen Abgabe)?
- Raster und Hellgrau in den Kursbildern auf dem echten Panel (siehe „Flächen in Kursbildern“): Moiré, Lesbarkeit der Linie,
  Geisterbilder bei Teilaktualisierung.

## Ab Firmware 1.6.0: schneller, sparsamer, Uhr ohne WLAN, Tastenschilder

Alles Neue verhandelt das Gerät mit dem Server: Die Firmware schickt `X-Cap: act,rle,delta,clk` (Aktionen, gepackte
Bilder, Differenzbilder, Uhr-Felder). Ohne diese Kennungen bzw. mit älterer Firmware (`X-Firmware` < 1.6.0) bleibt alles wie
bisher – gleiche Bilder, gleiche Kopfzeilen, gleicher Takt. Das RTC-Format wechselt auf „WB06“ (nach dem Update beginnt das
Gerät mit leerem RTC-Stand; die Kopien im Flash bleiben gültig).

### Schneller ins WLAN: gespeicherte Adresse

Neben Netz, Kanal und Zugangspunkt merkt sich das Gerät im RTC-Speicher die Adresse aus dem DHCP (IP, Gateway, Netzmaske, zwei
DNS-Server). Beim nächsten Schnellstart mit **demselben Netz und demselben Zugangspunkt** setzt es sie fest (`WiFi.config`)
und spart die DHCP-Runde. Die Adresse gilt höchstens 12 Stunden (`WIBO_LEASE_S`), danach wieder DHCP und neu merken. Klappt
der Schnellstart mit der gespeicherten Adresse nicht – oder kommt danach keine Verbindung zum Server zustande –, verwirft
das Gerät sie und versucht es **einmal** mit DHCP. Suche und andere Netze laufen immer über DHCP. `X-Diag wi` meldet die Art
(0 DHCP, 1 gespeicherte Adresse, 2 Rückfall auf DHCP); die WLAN-Zeit steht wie bisher in `wm`.

### Gepackte Bilder und Differenzbilder

Nur Format `bw` (Schwarzweiß, 52 272 Byte); Graustufen bleiben ungepackt.

- **Gepackt (`X-Enc: rle`)**: PackBits auf den Bytes der Ebene (Kopfbyte 0…127 = so viele + 1 Byte wörtlich, 129…255 =
  nächstes Byte 257 − n mal). Das Gerät entpackt im Datenstrom direkt in den 52-KB-Puffer, kein zweiter Puffer, keine
  Bibliothek (`src/codec.cpp`, ≈ 100 Zeilen).
- **Differenz (`X-Enc: delta`, `X-Base: <etag>`)**: Hat das Gerät eine Kopie (ETag in `If-None-Match` bzw. `X-Have`), schickt
  der Server nur die geänderten Zeilen: Kopf y0 und n (je u16 LE), dann PackBits von alt XOR neu über diese Zeilen. Der Server
  hält dafür je Gerät und Seite das zuletzt gesendete Bild (gepackt) vor, höchstens 8 MB insgesamt und 12 Stunden
  (`eink/codec.js` BaseStore; am längsten nicht genutzte zuerst raus). Ist die Differenz größer als das gepackte Bild, kommt das
  gepackte.
- **Prüfsumme**: `X-Img-Crc` = CRC-32 (wie zlib) über die entpackte neue Ebene. Passt sie nicht (falsche Basis, Übertragung),
  verwirft das Gerät die Kopie und holt das volle Bild (ohne `If-None-Match`); im Sammelabruf wird die Seite beim nächsten Mal
  voll geholt. `X-Diag ze` (0 roh, 1 gepackt, 2 Differenz, 3 Differenz verworfen) und `zb` (Byte über die Leitung).
- **ETag und Bild-Hash** beziehen sich immer auf das ungepackte Bild. Der **Flash-Zwischenspeicher bleibt ungepackt**: das
  Zeichnen aus dem Flash (Blättern ohne WLAN) braucht kein Entpacken, die Prüfsumme der Datei bleibt wie bisher, die Kopie ist
  direkt Basis für die nächste Differenz, und Platz ist genug (12 Seiten samt Unterseiten passen).
- Sammelabruf mit `z=1`: je Zeile zusätzlich `<enc> <crc> <felder>` (`-` = keine).

Gemessen mit `server/scripts/einkgroessen.mjs` (alle 29 Seiten eines frischen Spielstands, Format bw):

| | Byte je Seite | Anteil |
|---|---|---|
| ungepackt (bis 1.5.0) | 52 272 | 100 % |
| gepackt, Mittel (Spanne) | ≈ 15 000 (7 300 Rangliste … 23 900 Konjunktur) | ≈ 29 % (14–46 %) |
| Differenz nach 7 Minuten (Akkustand, Uhrzeit, Kurse geändert), Mittel | ≈ 820 (750 … 1 600) | ≈ 1,6 % |

Rechenzeit am Server je Bild (Node, ein Kern): packen ≈ 0,2 ms, Differenz ≈ 0,15 ms, CRC ≈ 0,02 ms. Entpacken und Differenz
anwenden prüft `firmware/xteink-x3/test/host_codec.sh` auf dem Rechner gegen Beispieldaten des Servers (g++).

### Uhr und Countdown ohne WLAN

Seiten beschreiben ein kleines Feld, das die Firmware selbst weiterzählt (`X-Field: k:x:y:w:h:s:f:t`, mehrere mit `+`;
Koordinaten im Hochformat wie das Zustandsfeld; `pages.js fieldsOf`):

- `wh`: Wochentag und Uhrzeit oben rechts auf **Meldungen** („Mi 10:35“), `t` = Zeitzonen-Versatz in Sekunden.
- `cd`: Countdown bis zur Eröffnung im **Morgen-Briefing** (im schwarzen Kasten, weiß auf schwarz), `t` = Ziel in Sekunden
  seit 1970; die Firmware zählt nur unter einer Stunde („in 35 Min.“, wie der Server), darüber bleibt der Text des Servers.
- `ns`: auf diesem Bild kein Zustandsfeld (Tastenschild unten links, siehe unten).
- Nur ohne Meldungsband und ohne QR-Code (sonst ist der Seiteninhalt verkleinert und die Lage nicht fest).

Die Uhrzeit kommt mit jedem Abruf als `X-Now` (Sekunden seit 1970, nach der Uhr des Servers); die Firmware merkt sich den
Versatz zur eigenen Systemzeit, die im Tiefschlaf weiterläuft. Gezeichnet wird mit der eingebauten 5×7-Schrift (Größe 2 =
12 × 16 Pixel; passt der Text nicht, eine Stufe kleiner) und **nur per Teilaktualisierung** (Teilaktualisierung an, nicht
gestört, nicht zu kalt). Wann: solange das Gerät wach ist zu jedem Minutenwechsel; **am Netzteil** weckt es sich dafür jede
Minute ohne WLAN (Teilbild aus dem Flash, dann weiterschlafen); **auf Akku** nur beim nächsten planmäßigen Aufwachen – kein
zusätzliches Aufwachen. Die Kopie im Flash bleibt ohne Uhr; `X-Diag tk` zählt die nachgezeichneten Felder.

### Kälte

Den Temperaturfühler des Displays (UC8253, Befehl 0x40) kann die Firmware **nicht lesen**: Lesen über die Datenleitung ist
am X3 nicht verdrahtet (die Leitung MISO gehört der SD-Karte, das Display wird nur beschrieben). Statt dessen zählt die
Temperatur des Akku-Messchips BQ27220 (liegt im selben Gehäuse; `X-Diag tc`, schon seit 1.3.0). Unter **10 °C**
(`WIBO_COLD_C10`) zeichnet das Gerät nur volle Bilder (keine Teilbilder, damit auch keine Uhr-Felder), unter **0 °C**
(`WIBO_FROST_C10`) meldet es Stufe 2 („Frost“ im Spiel: Anzeige träge, Kontrast schwächer). Eine längere Wellenform bei
Frost ist nicht eingebaut: die Werte dafür sind ohne Messung am Panel geraten; der Controller wählt seine eingebaute
Wellenform ohnehin nach seinem eigenen Fühler. 1 °C Abstand beim Zurückschalten. `X-Diag cl` (0, 1, 2); Diagnose und Admin
zeigen Temperatur und Stufe.

### Teilaktualisierung ab Werk an

Ab Firmware 1.6.0 ist die Teilaktualisierung **ab Werk an** (`X-Config pu=1`; die Firmware selbst nimmt bis zum ersten Abruf
ebenfalls „an“). Schutz wie bisher: volles Bild nach N Teilbildern und spätestens nach der gewählten Zeit, nach der
Nachtruhe, über 60 % Änderung, `pb=1` schaltet bei einem Fehler des Controllers bis zum Neustart ab, dazu neu: Kälte. Im
Spiel abschaltbar; wer sie **selbst ausschaltet**, behält das (der Server merkt sich die Wahl, `opt.partialSet`). Einschränkung:
Einstellungen, die vor Server 1.6.0 gespeichert wurden, enthalten „aus“ auch dann, wenn nur eine andere Einstellung geändert
wurde – ein bewusstes Aus lässt sich davon nicht unterscheiden, es gilt deshalb die neue Vorgabe. Ältere Firmware: wie bisher
ab Werk aus.

### Takt bei schwachem Akku

Nicht am Netzteil streckt der Server den Takt (`X-Refresh`): unter **20 %** doppelt so lang, unter **10 %** viermal so lang,
höchstens bis 4 Stunden (längere Takte bleiben). Eilige Benachrichtigungen und die Nachtruhe gehen weiter vor. Am Netzteil
sofort wieder normal. Im Spiel steht beim Gerät und in der Akku-Karte „Akku schwach: Takt gestreckt“; die Prognose rechnet
weiter mit dem gemessenen Verbrauch (eher zu knapp). Nur für Firmware ab 1.6.0.

### Tastenschilder am Bildrand

Lage der Knöpfe am X3 (hochkant wie im Alltag, Bild 528 × 792 nach der Drehung; nach einem Foto, `eink/keylabels.js`
`KEY_POS`): Einschaltknopf oben am Gehäuse rechts (≈ 85 % der Breite), eine Seitentaste links am Rand (≈ 11–34 % der Höhe),
eine rechts am Rand (≈ 6–33 %), vier Tasten unter dem Display (zwei Wippen, Mitten bei ≈ 14, 45, 64 und 92 % der Breite).

- **Einmessung nach Lage**: Ab 1.6.0 fragt die Einmessung der Reihe nach „die Taste links am Rand“, „rechts am Rand“, „unten
  ganz links“, „unten zweite von links“, „unten dritte“, „unten ganz rechts“ und meldet je Taste die Lage mit
  (`POST /api/device/keycal`, Feld `pos`: `rl`, `rr`, `b1`…`b4`). Ältere Einmessungen: im Spiel je Taste „Lage“ wählen.
  Ohne bekannte Lage keine Schilder, nur die bisherige Textzeile.
- **Schilder**: schwarzes Kästchen direkt am Rand neben dem Knopf (an den Seiten senkrecht beschriftet, mit Kerbe zum Rand),
  unten 12 Pixel hoch, oben rechts „Neu laden 1 s“ am Einschaltknopf. Auf Seiten mit **Aktionen** (Tagestipp, Abstimmungen)
  steht die Aktion der Taste (Weiter-Tasten: „steigt“/„dafür“, Zurück-Tasten: „fällt“/„dagegen“, dazu „1 s“ bzw. „3 s:
  Enthaltung“). **Nach dem Aufwecken** (Abruf mit `X-Wake: button`) auf jeder Seite die normale Belegung (Weiter, Zurück,
  Neu laden).
- **Platz**: Der Seiteninhalt beginnt bei x = 26 (links und rechts), die Schilder liegen in 0…23 bzw. 505…528, oben in
  0…12 (über der Kopfzeile, Text ab y ≈ 28), unten in 780…792 (unter der Fußzeile). Unten links weicht das Zustandsfeld
  „Schläft · Einschaltknopf“ einem Schild (`X-Field ns`, die Firmware zeichnet dann auch kein „Tasten bereit“). Unter dem
  QR-Code (unten rechts) kein Schild, seine Ruhezone bleibt frei.
- **Drehung**: Bei `rot=ccw` oder „Um 180° drehen“ anders als ab Werk wandern die Schilder mit (links ↔ rechts, oben ↔ unten,
  Lage gespiegelt); nur „Spiegeln“ tauscht links und rechts. Querformat (`rot=none`): keine Schilder.
- **Einstellung** „Tastenschilder“ (Gerät): aus / nur bei Aktionen / auch nach dem Aufwecken (Vorgabe).
- **Bildhash und „Nur bei echter Änderung“**: Die Schilder gehören zum Seitenmodell (Fußteil) und damit zum Hash und ETag.
  Neue Schilder kommen immer an (der weiche 304 greift nicht, wenn das Gerät sie noch nicht hat). Wegfallende Schilder allein
  sind keine wesentliche Änderung (`material`): Die Tastenhilfe nach dem Aufwecken verschwindet mit dem nächsten Bild, das
  ohnehin kommt (spätestens nach 30 Minuten im Handel bzw. 2 Stunden) – sie erzwingt kein zusätzliches Neuzeichnen.

### Am Gerät noch zu prüfen

- Gespeicherte Adresse: Wie viel WLAN-Zeit spart sie wirklich (`wm` vorher/nachher)? Fällt sie bei Router-Neustart sauber auf
  DHCP zurück (`wi=2`, danach wieder `wi=1`)?
- Entpacken im Datenstrom: Zeit für gepackte Seiten und Differenzen (`fm`, `zb`, `ze`), freier Speicher (`hk`) beim Laden der
  Basis aus dem Flash.
- Uhr-Felder: Lage und Lesbarkeit der eingebauten Schrift im schwarzen Kasten des Briefings und oben rechts auf Meldungen;
  Geisterbilder nach vielen Minuten-Teilbildern am Netzteil (volles Bild kommt weiter nach `pm` Minuten); Stromaufnahme des
  Minuten-Weckers am Netzteil.
- Kälte: Stimmt die Akku-Temperatur grob mit der Umgebung überein (Gerät lag eine Stunde im Kalten)? Sieht ein volles Bild
  unter 0 °C brauchbar aus?
- Teilaktualisierung ab Werk: Bleiben auf dem echten Panel nach Tagen Schatten? (Testmuster im Spiel.)
- Tastenschilder: Passen die Lagen zum Gehäuse (Foto-Schätzung), auch nach „Um 180° drehen“? Sind 10-Pixel-Schrift unten und
  die senkrechte Schrift an den Seiten lesbar? Lässt die Einmessung nach Lage sich ohne Anleitung durchlaufen?

## Ab Firmware 1.7.0: schneller blättern, kürzer wach

Die Firmware schickt `X-Cap: act,rle,delta,clk,fast,bundle,spi`. Geräte mit `X-Firmware` < 1.7.0 bzw. ohne diese Kennungen
sehen nichts davon (gleiche Kopfzeilen, gleiche Einstellungen im Spiel). RTC-Format „WB07“. Einzelheiten und was am Gerät
zu prüfen ist: [`firmware/xteink-x3/README.md`](../firmware/xteink-x3/README.md#neu-in-170).

- **Abruf mit Bild** `GET /api/device/bundle?page=&sub=&subs=1&acts=1&z=1&fmt=bw&rot=…`: Kopf wie `/frame` (If-None-Match,
  X-Battery, X-Diag, X-Acts …) plus `X-Have` wie `/frames`. Antwort 200 mit allen Kopfzeilen von `/frame` (ETag, X-Refresh,
  X-Page, X-Config, X-Enc, X-Field …) und `X-Pages`, `X-Page-Set`, `X-Parts`; Körper wie der Sammelabruf mit `z=1`, die
  angezeigte Seite als **erste** Zeile (200 oder 304; Differenz zur Kopie aus If-None-Match), danach die übrigen Seiten und
  Unterseiten. Nachtbild/Nachtruhe: nur die erste Zeile. Ältere Server: 404 → die Firmware holt `/frame` und `/frames`
  wie bisher (und fragt etwa einen Tag lang nicht erneut). `devices.js bundle()`.
- Schnelles Blättern ist ab Werk **aus** (`ft=0`), bis die Wellenform am eigenen Gerät geprüft ist; einschalten unter Einstellungen › Infomonitor › Gerät.
- **X-Config** dazu `ft` (schnelles Blättern 0/1), `fn` (volles Bild nach N schnellen Seitenwechseln: 3, 6, 10, 15),
  `fx` (schnelle Wellenform umgekehrt), `sp` (SPI-Takt: 20 = automatisch mit Rückfall, 10 = sicher). Einstellungen im
  Spiel unter Infomonitor › Gerät (`opt.fast`, `fastEvery`, `fastSwap`, `spi`; nur für Geräte ab 1.7.0 sichtbar).
- **X-Spi** (Gerät → Server): „20“ oder „10/k“ (Rückfall: kein BUSY nach dem Zeichenbefehl), „10/b“ (Rückfall:
  BUSY-Zeitüberschreitung), „10/s“ (im Spiel sicher), „10/c“ (beim Bauen festgelegt). Gespeichert als `d.spi`, Rückfall
  einmal als Ereignis „SPI-Takt auf 10 MHz zurückgefallen“.
- **X-Diag** dazu sp, sq, sd, vh, vs, wo, bu, hm, tx, bz, wk (Bedeutung in `devices.js DIAG_KEYS`).
- **X-Acts** mit optionalem 7. Feld Zeichenart (v voll, s schnell, t Teilbild, - keine) und Quelle `V` (Bild aus dem
  Vorab-Puffer im RAM); 6 Felder wie bisher bleiben gültig.

## Ab Firmware 1.8.0: Cache auf SD-Karte und Vorabladen

Ziel: noch schneller blättern und kürzer im WLAN, indem das Gerät seinen Speicher ausnutzt. Die Firmware schickt
`X-Cap: act,rle,delta,clk,fast,bundle,spi,ttl,p20`. Geräte mit `X-Firmware` < 1.8.0 bzw. ohne `ttl`/`p20` sehen nichts davon
(12 Plätze, Zeilen mit 10 Feldern, keine `X-Ttl`). RTC-Format „WB08“. Einzelheiten:
[`firmware/xteink-x3/README.md`](../firmware/xteink-x3/README.md#neu-in-180).

**Stufen des Zwischenspeichers**

| Stufe | Inhalt | Wann |
|---|---|---|
| RAM | angezeigtes Bild (Vergleich fürs nächste Bild), **nächste und vorige** Seite (je 52 KB, `WIBO_PREFETCH_PREV`) | während das Display zeichnet; nur wenn danach 40 KB am Stück frei bleiben |
| Flash (LittleFS, 1,4 MB) | alle Seiten und Unterseiten, **gepackt** (PackBits wie `z=1`, typisch 13–19 KB statt 52 KB) | immer zuerst, solange danach `WIBO_FLASH_MIN_FREE` (64 KB) frei bleiben |
| SD-Karte (FAT, Ordner `/wibosim`) | Überlauf: was nicht mehr in den Flash passt | nur wenn eine Karte steckt und der Flash voll ist |

- **Dateiformat „WBC3“**: Kopf (100 Byte: Seite, Unterseiten, ETag, Seiten-ID, Seitenauswahl, Ausrichtung, Server-Zeit des
  Bilds, gepackte Länge, CRC32 der **entpackten** Ebene), danach die gepackte Ebene. Geschrieben wird in eine `.tmp`-Datei und
  erst nach vollständigem Schreiben umbenannt (auf FAT: altes löschen, dann umbenennen) – ein Stromausfall hinterlässt nie
  eine halbe Kopie. Beim Lesen wird entpackt und die CRC geprüft; falsche Kopien werden gelöscht. Alte Kopien („WBC1“/„WBC2“,
  ungepackt) bleiben lesbar und werden beim nächsten Abruf ersetzt.
- **Verschleiß**: gepackt schreibt das Gerät etwa ein Drittel der Bytes. Unveränderte Seiten (304) schreiben nichts; geändert
  wird nur, was sich geändert hat (Differenz `delta`). Das Aufräumen läuft nur, wenn sich die Seitenzahl ändert.
- **SD-Karte** (geteilter SPI-Bus mit dem Display; ab Werk aus, `WIBO_PIN_SD_CS` = −1. Beim X4 liegt der CS an GPIO 12; am X3 ist das nicht nachgemessen, und GPIO 12 ist beim ESP32-C3 die HOLD-Leitung des Flash-Chips. Erst nach Prüfung am Gerät mit `-D WIBO_PIN_SD_CS=12` bauen):
  Das Gerät bindet die Karte **nur bei Bedarf** ein – wenn der Flash überläuft oder schon Kopien auf der Karte liegen (Merker
  `/sd.txt` im Flash) –, höchstens einmal je Aufwachen, und gibt sie vor dem Tiefschlaf frei (CS hoch). Formatiert wird
  nie; fremde Dateien im Ordner `/wibosim` werden gelöscht, alles außerhalb bleibt unberührt. Welche Kopien auf der Karte
  liegen, merkt sich das Gerät im RTC-Speicher (ohne Verzeichnis-Durchlauf je Aufwachen). Keine oder kaputte Karte: nach
  3 Fehlern (`WIBO_SD_FAIL_MAX`) 48 Aufwachen Pause (`WIBO_SD_PAUSE`), Merker weg – das Gerät arbeitet still nur mit dem Flash
  weiter. `WIBO_SD=0` schaltet die Karte ganz ab.
- **Vorabladen aller Seiten**: Plätze **1–20** statt 1–12 (`WIBO_CACHE_MAX_PAGES`, Server `cacheSlots`, `parseHave`) mit
  Unterseiten; der Abruf mit Bild (`/bundle`) und der Sammelabruf liefern je Durchgang bis zu 16 Unterseiten (vorher 8).
  Seiten ab Platz 13 blättern damit ohne WLAN.
- **Gültigkeit je Seite** (`X-Ttl`, Sekunden; Zeilen im Sammelabruf mit `&ttl=1` bekommen ein 11. Feld, `-` = keine Angabe):
  statische Seiten (Bedienung, Gesten, Begriff des Tages) gelten bis kurz nach Mitternacht (höchstens 24 h), alle anderen
  2 × ihr eigener Takt (10 Min. bis 6 Std.). Nachtbild und Ersatzbilder: 0. Solange eine Kopie gilt, blättert das Gerät ohne
  WLAN; danach wie bisher (Kopie mit „Stand vor …“ zeigen, nachladen). Ohne `X-Ttl` (älterer Server) gilt die alte Regel
  (`WIBO_CACHE_MIN_AGE_S`, 2 × Takt).
- **„Stand vor …“**: Die Zeit stammt aus der letzten Bestätigung (200 oder 304) bzw. – nach einem Neustart, wenn die
  RTC-Werte weg sind – aus der im Kopf gespeicherten Server-Zeit des Bilds; so stimmt sie auch für Kopien von der Karte.
- **Server**: rendert beim Abruf mit Bild erst, wenn die Pixel gebraucht werden (unveränderte Seiten nur Modell und Prüfsumme,
  kein Rastern) – spart Rechenzeit und Antwortzeit nach einem Neustart. `devices.js copyTtl`, `cacheSlots`, `subBatchMax`.
- **X-Diag** dazu sk (SD: 0 nicht eingebaut, 1 eingebunden, 2 Fehler, 3 Pause, 4 nicht gebraucht), sn (Kopien auf der Karte),
  sm (Einbinden, ms), fk (freier Flash, KiB), cb/cw (Größe/Schreibdauer der letzten Kopie), ol/on (Seitenwechsel per Taste
  ohne/mit WLAN seit dem Start).

Erwartete Zeiten (gerechnet, nicht gemessen):

| Vorgang | 1.7.0 | 1.8.0 |
|---|---|---|
| Kopie aus dem Flash lesen (52 KB bzw. ≈ 17 KB gepackt) | ≈ 50–150 ms | ≈ 15–40 ms + Entpacken ≈ 5 ms |
| Kopie in den Flash schreiben (im WLAN-Fenster des Sammelabrufs) | ≈ 200–500 ms | ≈ 60–150 ms |
| Blättern zur vorigen Seite | aus dem Flash | aus dem RAM (0 ms Lesen) |
| Blättern auf Platz 13–20 | jedes Mal WLAN (≈ 2–4 s) | aus dem Speicher |
| Statische Seite nach einer Stunde | WLAN (Kopie zu alt) | aus dem Speicher bis Mitternacht |
| SD-Karte einbinden (nur bei Überlauf) | – | ≈ 50–200 ms, ohne Karte bis ≈ 1 s (danach Pause) |

Die Zeichenzeit des Displays (schnell ≈ 0,5 s, voll ≈ 3 s) bleibt der größte Posten; der Gewinn liegt im ausgelassenen WLAN
(≈ 2–4 s und der Strom dafür) und in kürzeren Schreibzeiten im WLAN-Fenster.

**Am Gerät noch zu prüfen**: ob GPIO 12 am X3 wirklich die SD-Karte wählt (`[sd]`-Meldungen, `X-Diag sk`); ob der geteilte
Bus Display-Bilder stört (Streifen nach Einbinden der Karte); Strom im Tiefschlaf mit eingesteckter Karte; Lese- und
Schreibzeiten (`cb`, `cw`, `[zeit]`-Meldungen).

## Ab Firmware 1.9.0: großer Countdown ohne WLAN

Die Seite **Countdown** (`countdown`) zeigt die Zeit bis zum nächsten Termin als „H:MM“ in der eingebauten 5×7-Schrift der
Firmware (Größe 14: Ziffern 70 × 98 Pixel, `eink/actpages.js` `CG_BOX`, `pixelText`). Der Server zeichnet die Ziffern Pixel
für Pixel genauso wie die Firmware (Lage, Größe, Mitte), damit sich Bild und nachgezeichnetes Feld nicht unterscheiden.

- **Feld `cg`** in `X-Field` (bzw. im Sammelabruf): `cg:26:150:476:124:14:4:<ziel>` – Lage im Hochformat, Schriftgröße 14,
  Flag 4 = waagrecht mittig, Ziel in Sekunden seit 1970. Die Firmware ab 1.9.0 rechnet wie der Server (Minuten aufgerundet)
  und zeichnet das Feld wie die Uhr-Felder aus 1.6.0 per Teilaktualisierung: wach zu jedem Minutenwechsel, am Netzteil jede
  Minute ohne WLAN, auf Akku beim nächsten planmäßigen Aufwachen. Ab 100 Stunden bleibt der Text des Servers („4 Tage“).
- **Ältere Firmware** (1.6.0 bis 1.8.0) übergeht die unbekannte Kennung (`parseField` nimmt nur `wh`/`cd`) und zeigt das Bild des
  letzten Abrufs. Der Countdown-Text ist im Modell „weich“ (Schlüssel `countdown`); eine grobe Stufe (`step`: unter 2 Stunden
  alle 5 Minuten, unter einem Tag alle 30 Minuten, sonst alle 6 Stunden) sorgt dafür, dass auch ältere Geräte beim Abruf ab
  und zu ein frisches Bild bekommen. Bis 1.4.x gibt es keine Felder – das Bild bleibt wie gezeichnet.
- **X-Cap** dazu `cg` (`act,rle,delta,clk,fast,bundle,spi,ttl,p20,cg`); der Server schickt das Feld unabhängig davon immer mit.
- RTC-Format unverändert („WB08“): das Feld hat in der bestehenden Struktur Platz (`k` = 3, Größe bis 16).
- Termine (Spieluhr, frühester zuerst): geschlossen → Vorbörse, Eröffnung; Vorbörse/Eröffnungsauktion → Eröffnung; Handel →
  Schlussauktion; Schlussauktion → Handelsschluss (ungefähr, das Ende ist zufällig); Abend-/Wochenendhandel → sein Ende;
  laufendes Battle → Battle-Ende (ruht die Battle-Uhr, steht „Battle-Uhr ruht bis …“ statt eines Termins), bei Wochenend-Battles
  Abgabeschluss und Wertung; die nächste Parlamentswahl (nur alle zwei Saisons), sobald sie weniger als eine Woche entfernt
  ist (`g.gov.election`, nur gelesen).

Am Gerät noch zu prüfen: Lesbarkeit der großen Ziffern aus 2–3 m, Dauer des Teilbilds (476 × 124 Pixel) und Geisterbilder nach
vielen Minutenwechseln.

## Bildformat

Der Server zeichnet jede Seite als SVG im **Hochformat 528 × 792** (`eink/pages.js`), rastert mit resvg und den mitgelieferten
Inter-Schnitten (`eink/fonts/`, SIL OFL 1.1) und quantisiert auf **4 Graustufen**:

| Stufe | Wert | 2 Bit | Ebene hoch | Ebene niedrig |
|---|---|---|---|---|
| Schwarz | `#000` | `00` | 0 | 0 |
| Dunkelgrau | `#555` | `01` | 0 | 1 |
| Hellgrau | `#aaa` | `10` | 1 | 0 |
| Weiß | `#fff` | `11` | 1 | 1 |

Schwellen beim Quantisieren: < 43 Schwarz, < 128 Dunkelgrau, < 213 Hellgrau, sonst Weiß.

| `fmt` | Größe | Aufbau |
|---|---|---|
| `gray2` | 104.544 Byte | Hochformat, Zeile für Zeile von oben, je Zeile 132 Byte, 4 Pixel je Byte, **höchstwertige Bits zuerst** (Pixel 0 = Bits 7–6). Identisch mit den Bilddaten eines PNG mit Farbtyp 0 und Bittiefe 2. |
| `planes` | 2 × 52.272 Byte | zuerst Ebene „hoch“, dann Ebene „niedrig“; jede Ebene im **Querformat 792 × 528** (Controller-Sicht), 99 Byte je Zeile, 8 Pixel je Byte, MSB zuerst, **Bit 1 = hell**. |
| `bw` | 52.272 Byte | nur Ebene „hoch“ (Schwarz/Dunkelgrau → schwarz, Hellgrau/Weiß → weiß) |
| `png` | variabel | Vorschau (Spieler-Oberfläche, Fehlersuche) |

Drehung `rot` (nur `planes`/`bw`): `cw` (Standard) – Hochformat-Pixel (x, y) landet im Querformat auf (791 − y, x);
`ccw` – auf (y, 527 − x); `none` – ohne Drehung (dann ist die Ebene 66 × 792 Byte groß, nur für eigene Experimente).

Die Firmware schreibt Ebene „hoch“ in den Speicher `0x10` und Ebene „niedrig“ in `0x13` des Controllers (Graustufen-Wellenform)
bzw. im Schwarzweißbetrieb `0x10` = weiß und `0x13` = `bw`. Gelesen wird in Blöcken zu 1 KB direkt aus dem Netz in das
Display – ohne Bildpuffer im RAM. Bricht die Übertragung ab, wird nicht aktualisiert; das alte Bild bleibt stehen.

ETag = Hash des Datenmodells der Seite (ohne Uhrzeit) + Format + Drehung. Die Uhrzeit „Stand“ ändert den ETag also nicht – das
Bild wird erst neu übertragen, wenn sich ein Inhalt ändert. Zusätzlich gilt „nur bei echter Änderung neu zeichnen“ (siehe
Taktung): Der Server merkt sich je Gerät, Seite und Format das zuletzt gesendete Modell und antwortet auf eine nur unwesentlich
geänderte Seite mit 304 und dem ETag des angezeigten Bilds. Bilder liegen 20 Sekunden im Zwischenspeicher (je Spieler, Seite und
Akkustufe, bei der Merkliste zusätzlich je Inhalt der Merkliste – ein neu gemerkter Wert erscheint sofort), sodass mehrere
Geräte und die Vorschau nicht mehrfach rendern.

Countdowns sind höchstens minutengenau, über einer Stunde auf 10 Minuten gerundet; sie ändern den Hash nur dann, wenn ohnehin ein
neues Bild fällig wäre, sonst gibt es 304 (Takt und Akku bleiben unverändert).

Seitenauswahl (`p.eink.pages`, Reihenfolge = Blätterreihenfolge): Neben der Auswahl merkt sich der Server die Seiten, die es beim
Speichern gab (`p.eink.known`). Kommt später eine Seite aus `DEFAULT_PAGES` dazu (wie die Merkliste), ist sie bei bestehenden
Auswahlen eingeschaltet und steht hinten; Auswahlen ohne `known` (vor der Merkliste gespeichert) gelten als Auswahl aus den ersten
vier Seiten. Eine bewusst ausgeschaltete Seite bleibt aus. Die zuschaltbaren Seiten (`OPTIONAL_PAGES`: Benachrichtigungen,
Morgen-Briefing, Abendbilanz, Kurse, Großanzeige, Battle live, Abend- & Wochenendhandel und alle später dazugekommenen wie Zeitung,
Steckbrief, Politik, Konjunktur, Berichtssaison, Orders & Risiko, Kampagne, Abstimmungen, Battle-Einladungen, Tippspiel, Order freigeben und Countdown) sind ab Werk aus und kommen auch zu bestehenden Auswahlen nicht von selbst dazu – der Spieler
schaltet sie in der Seitenliste ein.

**Seitenzahl.** Die Firmware kennt keine feste Obergrenze für die Zahl der Seiten (`X-Pages` als Zahl, Blättern im Kreis), aber
Flash-Zwischenspeicher, Vorabruf und Unterseiten gibt es nur für die Plätze 1–12 (`WIBO_CACHE_MAX_PAGES`, `rtcSubs` je Platz;
Server `BATCH_MAX` bzw. `cacheSlots`; ab Firmware 1.8.0 Plätze 1–20, also alle gleichzeitig einschaltbaren Seiten). Bis 1.7.0 gilt: Seiten ab Platz 13 holt das Gerät beim Blättern jedes Mal übers WLAN
(langsamer, mehr Strom) und ohne Unterseiten – der Server meldet dort `X-Subs: 0`, damit das Gerät nichts Unerreichbares
erwartet. Weil es inzwischen mehr als zwanzig Seiten gibt, gilt serverseitig eine Grenze für **gleichzeitig eingeschaltete**
Seiten: höchstens `MAX_ON_PAGES` = 20 (`PUT /api/eink/prefs` antwortet sonst 400 „Höchstens 20 Seiten gleichzeitig“; die
Fußzeile mit den Seitenpunkten bleibt so lesbar). Eine ältere, längere Auswahl bleibt gültig und lässt sich ordnen und
verkleinern, aber nicht vergrößern. Im Spiel steht der Hinweis unter der Seitenliste: Seiten mit Unterseiten (Zeitung,
Steckbrief, Kurse) gehören nach vorn. Keine Firmware-Änderung nötig. Weitere Einstellungen in `p.eink`: `mode` (Takt), `home` (Seite halten), `night`
(`{from, to}` oder `false`; fehlt = 22–7), `lg` (Ligaplatz des Vortags), `view` (Anzeige, siehe unten).

**Bedingte Seiten** (`CONDITIONAL_PAGES` in `livepages.js`): „Battle live“ erscheint nur, solange der Spieler in einem laufenden
Battle ist (`g.bat.active`), „Abend- & Wochenendhandel“ nur außerhalb der Börsenzeit (Phase `closed` oder `preopen`).
`visiblePages(g, p, pages)` filtert die eingeschalteten Seiten (Reihenfolge bleibt, nie leer – sonst `markt`); Blättern, `X-Pages`
und `X-Page-Set` richten sich nach den sichtbaren Seiten, die Firmware verwirft beim Wechsel ihren Seiten-Zwischenspeicher.
Ist eine bedingte Seite trotzdem zu sehen (Vorschau im Spiel), zeigt sie einen Hinweis („Kein laufendes Battle“, „Die Börse ist offen“).
„Berichtssaison“ erscheint, wenn mindestens drei Computerfirmen in den Handelstagen um heute (±4) berichten und heute oder am
nächsten Handelstag eine berichtet bzw. am Vortag eine berichtet hat – vom Vortag der ersten bis zum Tag nach den letzten Zahlen
(`seasonVisible`; sonst Hinweis „Gerade keine Berichtssaison“ mit dem nächsten Zahlentermin). „Kampagne & HV live“ erscheint, solange
eine Kampagne mit eigener Beteiligung (Initiator, Clan, Zusage dafür oder dagegen) läuft oder ein Bieterkampf um einen Wert im
Hauptdepot (`campaignVisible`; sonst Hinweis „Keine laufende Kampagne“). Beide in `eink/eventpages.js` (`eventVisible`).

**Leere Seiten überspringen** (`view.skip`, Vorgabe an): Zusätzlich blendet `pageVisible` Seiten aus, auf denen gerade nichts
steht (`EMPTY_SKIP`/`pageEmpty` in `livepages.js`, billige Prüfungen ohne Modellaufbau): Merkliste ohne Werte, Depot im Detail und
Kurse ohne Positionen und Merkliste, Steckbrief ohne Wert, Zeitung ohne Artikel, Orders & Risiko ohne offene Orders, Turbos und
Margin, keine laufende Abstimmung, keine eigene Firma, keine Benachrichtigungen. Steht wieder etwas darauf, ist die Seite von selbst
wieder da (neues `X-Page-Set`). Ausgeschaltet zeigen leere Seiten wie bisher einen Hinweis.

**Seitenpunkte bei vielen Seiten:** Die Seitenpunkte in der Fußzeile rücken zwischen „Stand“ und dem rechten Rand (bzw. QR-Code)
enger zusammen, höchstens 26 Pixel Abstand. Wären es weniger als 17 Pixel, steht statt der Punkte „k / n“ (etwa „4 / 18“).

**Anzeige** (`p.eink.view`, Einstellungen › Infomonitor › Anzeige, `PUT /api/eink/view`):

| Schlüssel | Vorgabe | Bedeutung |
|---|---|---|
| `qr` | `true` | QR-Code unten rechts auf jeder Seite |
| `range` | `tag` | Zeitraum der Kursbilder: `tag` (Minutenkerzen), `woche`, `monat` (Tagesschlusskurse) |
| `fill` | `true` | Flächen in Kursbildern und Depotlinien hinterlegen: unter der Kurslinie hell, die Abendhandels-Zone rechts der Schluss-Marke (Raster im Schwarzweißbild, Hellgrau bei Graustufen; siehe „Flächen in Kursbildern“). Gilt für Kurse, Großanzeige, Merkliste, Wochenrückblick und Tagesfazit/Nachtbild |
| `big` | `depot` | Großanzeige: Depotwert oder ein gelistetes Kürzel (Auswahl im Spiel: Depot und Merkliste) |
| `card` | `auto` | Firmen-Steckbrief: `auto` = reihum Depot (nach Wert) und Merkliste, sonst ein gelistetes Kürzel (Auswahl im Spiel: Depot und Merkliste) |
| `font` | `normal` | Schriftgröße: `normal` (kleinste Schrift 17 px), `gross` (20 px), `sehrgross` (24 px); siehe „Lesbarkeit“ |
| `land` | `aus` | Querformat für Depot im Detail, Kurse, Termine, Merkliste und Bilder des Tages: `aus`, `links` (Tasten links), `rechts` (Tasten rechts) |
| `skip` | `true` | leere Seiten überspringen (siehe oben) |

Nach dem Speichern verwirft der Server die Bilder des Spielers (`devices.invalidate`). Im Diagnose-Export zählt der Abschnitt
`infomonitorAnsicht` die Einstellungen und die zugeschalteten neuen Seiten (ohne Spieler, ohne Kürzel), dazu `schrift`
(je Schriftgröße), `quer` und `leereZeigen`.

### Lesbarkeit: Mindestschrift, Schriftgröße, Folgeseiten

- **Mindestschrift 17 px** auf allen Seiten (`eink/textstyle.js`). Die gemeinsame Textfunktion `T()` in `pages.js` hebt jede
  kleinere Angabe auf das Minimum der gewählten Schriftgröße an (`effSize`), setzt Text unter 20 px halbfett (`effWeight`) und
  zeichnet kleinen Text schwarz statt dunkelgrau; Hellgrau gibt es für Text nur noch auf schwarzem Grund (wird dort weiß).
  `fontmetrics.js` misst mit derselben Größe und Stärke, Kürzen und Umbrechen passen also zum Bild. Läuft ein Text dennoch über den
  Rand, wird er mit „…“ gekürzt. Der Test `src/einkfont.test.js` rendert jede Seite (leerer und voller Spieler, mit Meldungsband,
  jede Schriftgröße, Querformat) und schlägt fehl, wenn ein Text kleiner als das Minimum oder klein und grau ist.
- **Scharfe kleine Schrift:** Text bis 20 px wird ohne Kantenglättung gezeichnet (`text-rendering="optimizeSpeed"`, resvg) und auf
  ganze Pixel gesetzt – rein schwarz-weiß, ohne graue Ränder, die das Panel verwischt. Bildformate und Quantisierung bleiben gleich.
- **Schriftgröße** (`view.font`): `gross` (mindestens 20 px) und `sehrgross` (24 px) zeigen größere Zahlen und weniger Zeilen
  (`rowsFor`: eine bzw. zwei Zeilen weniger, mindestens 3) und lassen Nebenspalten weg: Einstand und Anteil im Depot, Firmennamen
  in Merkliste, Kursen, Briefing, Berichtssaison und Rohstoffen. Die Schriftgröße steht im Seitenmodell (`m.font`), gehört also zum
  Hash: Ein Wechsel ändert jeden ETag, und `PUT /api/eink/view` verwirft zusätzlich die Bilder des Spielers.
- **Folgeseiten statt „+3 weitere“:** Depot im Detail und Merkliste zeigen je Seite höchstens 6 Zeilen (`DEPOT_ROWS`,
  `WATCH_ROWS`, bei großer Schrift weniger). Der Rest steht auf Folgeseiten („2/3“ im Kopf, Hinweis „Weiter-Taste: Seite 2 von 3“),
  die als Unterseiten (`subpages.js`, Art `part`) mit der Weiter-Taste erreichbar sind – höchstens 6 Seiten (`PART_MAX`), danach
  „+N … im Spiel“. Die Merkliste zeigt zuerst die Großanzeigen je Wert (falls eingeschaltet), dann die Folgeseiten.
- **Aufgeräumt:** Ohne Tagesverlauf zeigen Markt, Kurse und Großanzeige statt „Noch kein Verlauf“ den letzten Kurs, die
  Monatsspanne und den Handelsbeginn. Die Stimmung auf „Politik & Volk“ lässt „kaum verändert“ weg.

### Fußzeile

Linie bei y = 744, darunter (Grundlinie 767): links **„Stand hh:mm“** in 20 px fett, in der Mitte die Seitenpunkte (aktiv
gefüllter Kreis mit Radius 7,5, sonst Ring 5,5 mit 2,5 px Strich), rechts der Akku – **nur unter 30 %** (`AKKU_SHOW_BELOW`), dann
20 px fett. Hinweise „Update verfügbar“ und „WLAN schwach“ stehen in einer eigenen Zeile über der Linie (y = 726); „WLAN gut“ und
„WLAN mittel“ entfallen. Die Felder für die Firmware bleiben unverändert: Uhr-/Countdown-Felder wie bisher, das Zustandsfeld
`SLEEP_FIELD` {x 20, y 775, w 210, h 17} unter der Fußzeile („Schläft · Einschaltknopf“, 17 px halbfett, Grundlinie 788).

### Szenenbilder (Illustrationen der Nachrichten)

Die Szenen der Zeitung (`public/js/art/v3`, dieselben Pläne wie im Spiel, `ill.js`-Logik nachgebildet in
`eink/sceneart.js`) erscheinen auch auf dem Gerät: als **Titelbild des Aufmachers** auf „Zeitung lesen“ (476 × 196), als Bild je
**Börsennachricht** auf deren Unterseite (476 × 268, 224 oder 180 – je nachdem, wie viel Platz der Text lässt; reicht es nicht,
bleibt die Seite ohne Bild) und auf **„Bilder des Tages“** (476 × 436, quer 740 × 330). Echte Meldungen bekommen kein Bild, und in
Bilder steht nie Text (die Szenen werden ohne Beschriftung gezeichnet).

**Fotos vom Bildmodell.** Hat eine Meldung, ein Artikel oder der eigene Firmensitz ein Foto (`gimg` bzw. `himg.day`,
BILDMODELL.md), nimmt `sceneart.js pictureRef` das Foto statt der Zeichnung – auf „Bilder des Tages“, im Aufmacher der Zeitung, auf
den Unterseiten der Börsennachrichten und im Chefbüro. Der Weg ist derselbe (Warteschlange, Kindprozess, Zwischenspeicher):
`eink/photojob.js` entpackt die kleine Fassung (800 px), schneidet auf das Format zu, mittelt auf die Zielgröße und rastert mit
`dither.js`, etwas weicher abgestimmt als bei Zeichnungen (`PHOTO_TONE`; bei Änderungen `PHOTO_REV` erhöhen). Dauer 15 bis 130 ms
je Bild auf dem Entwicklungsrechner. Solange das Foto vorbereitet wird, bleibt eine schon fertige Zeichnung stehen; fehlt oder scheitert es, gilt
die Zeichnung. Die Kennung enthält den Hash der Bilddatei, ein neues Foto ergibt also ein neues Bild.

**Ablauf.** Die Art-Module sind reines ESM und brauchen kein DOM; der Server lädt sie unverändert und erzeugt das SVG. resvg rastert
es in genau der Zielgröße (Ausschnitt wie `slice` im Spiel), danach rechnet `eink/dither.js` auf 4 Graustufen bzw. schwarzweiß
um: Helligkeit (Rec. 601) plus Farbgegensätze, damit gleich helle Farben nicht verschwimmen; Histogramm strecken, automatische
Belichtung (Gamma, Median auf Mittelgrau), sanfte S-Kurve, lokaler Kontrast und Unschärfemaske; große ruhige Flächen rasten auf
eine Stufe ein (kein Rauschen am Himmel). Graustufen: Floyd–Steinberg mit Serpentinen, gedämpft und an Kanten zurückgehalten;
schwarzweiß: heller abgestimmt, Atkinson (wirkt auf 1 Bit ruhiger). Das fertige Bild steckt als 2-Bit-PNG mit
`image-rendering="optimizeSpeed"` im Seiten-SVG und kommt pixelgenau auf dem Gerät an (die Seite wird ohnehin auf dieselben
4 Stufen gebracht).

**Nie im Weg.** Gezeichnet wird in einem **eigenen Kindprozess** (`eink/scenejob.js`, `fork`), nacheinander, mit Vorrang für Bilder,
die ein Gerät gerade braucht. Grund: resvg 2.6 bricht bei manchen Szenen (Ebenen ganz außerhalb des Bildes, riesige Filterflächen)
mit einem Rust-Panic ab, der den ganzen Prozess beenden würde. Der Server bereinigt das SVG vorher (solche Ebenen fallen weg,
Filterflächen werden auf den sichtbaren Ausschnitt begrenzt; danach 300 von 300 Zufallsszenen ohne Absturz). Bei flachen und
hohen Ausschnitten (z. B. 1280 × 380 oder 1280 × 1700) gab es einen zweiten Absturz (`geom.rs`, `unwrap` auf leerem Rechteck):
eine Ebene (Deckkraft, Ausschnitt, Filter) in einer Ebene, deren Inhalt weit über das Bild hinausragt (Hochhaus 600 Einheiten
über dem oberen Rand). resvg begrenzt die innere Ebene mit dem Höchstrahmen der Leinwand, rechnet sie aber in den verschobenen
Koordinaten der äußeren – das Rechteck wird leer. Abhilfe in `sanitize`: Pfade, die weit hinausragen, werden auf den sichtbaren
Bereich plus Rand geklemmt (`clampPath`, nur wo sich im Inneren nichts ändert: achsparallele Kanten oder Kanten ganz außerhalb,
keine Verläufe relativ zur Form), und eine Deckkraft-Gruppe um genau einen Pfad wird zur Deckkraft des Pfads (`flatOpacity`,
keine eigene Ebene). Danach alle Prüfsatz-Schlagzeilen × 3 Varianten bei 1280 × 380, 1280 × 720 und 1280 × 1700 ohne Absturz
(`einkszene.test.js` prüft beide auslösenden Szenen im Kindprozess). Stürzt der
Kindprozess trotzdem ab, schlägt nur dieses Bild fehl (6 Stunden gesperrt), der nächste Auftrag startet einen neuen Prozess.
Zeitlimit 20 s je Bild. Der Seitenabruf wartet nie: Ist das Bild noch nicht fertig, zeichnet der Server die Textfassung und gibt
den Auftrag in die Warteschlange (höchstens 48); sobald das Bild da ist, ändert sich das Seitenmodell und damit das ETag, das Gerät
bekommt beim nächsten Abruf die Seite mit Bild.

**Vorausberechnung.** Im Minutentakt des Infomonitors (`routes/eink.js`) prüft `eink/scenewarm.js` für Geräte der letzten zwei
Tage mit „Zeitung lesen“, „Börsennachrichten“, „Bilder des Tages“ oder „Chefbüro“, ob sich Ausgabe, Meldungen oder 5-Minuten-Fenster geändert
haben, und bestellt die Bilder dann ohne Vorrang – in der Regel ist alles fertig, bevor das Gerät fragt.

**Zwischenspeicher.** Schlüssel = Plan + Größe + Modus (grau/sw) + Stand der Art-Dateien und des Rasters (Hash), also neue Bilder
nach einem Update der Zeichnungen. Im Speicher höchstens 6 MB (LRU), auf der Platte unter `DATA_DIR/eink-szenen/` höchstens
600 Dateien bzw. 30 MB (älteste zuerst weg). Der Kindprozess beendet sich nach 90 s ohne Auftrag und nach 40 Bildern (frischer
Speicher).

**Kosten** (gemessen auf x64 mit 4 Kernen unter Last, je Bild inkl. SVG, Bereinigung, Raster, Dithering): 476 × 196 ≈ 0,2 s,
476 × 268 ≈ 0,3 s, 476 × 436 ≈ 0,4 s, 740 × 330 ≈ 0,4 s (ohne Fremdlast etwa die Hälfte). Kindprozess 70–100 MB, solange er
läuft; der Hauptprozess hält nur den Speicher-Zwischenspeicher. Auf einem Raspberry Pi 4 rechnen wir mit dem 3- bis 5-Fachen
(etwa 0,5–2 s je Bild), auf einem Pi 5 mit dem 1,5- bis 2,5-Fachen – alles im Hintergrund.

**Abschalten:** Umgebungsvariable `EINK_SCENES=0` (in Tests ist es ohnehin aus). Dann bleibt es bei der Textfassung.

### Querformat (`view.land`)

Für ein quer aufgestelltes Gerät zeichnet der Server Depot im Detail, Kurse, Termine, Merkliste, Karte von Wiborien, Saisonkurve, Clan & Freunde, Begriff des Tages und Bilder des Tages als **792 × 528** und dreht das
Ergebnis selbst in das Hochformat-Bild 528 × 792 (`eink/landpages.js`): `links` (Tasten links, Gerät im Uhrzeigersinn gedreht)
mit `translate(0 792) rotate(-90)`, `rechts` mit `translate(528 0) rotate(90)`. Die Bildformate, Drehung `rot` und die
Ausrichtung des Geräts bleiben unverändert – **keine Firmware-Änderung nötig**. Querformat-Seiten melden in `X-Field` nur `ns`
(kein Zustandsfeld, also kein „Tasten bereit“) und keine Uhr-/Countdown-Felder – die Firmware würde sie hochkant hineinzeichnen.
Eine ältere Firmware, die das Zustandsfeld fest setzt, trifft im Querformat nur den leeren Randstreifen (links: x 1–17,
y 20–229 im gedrehten Bild; rechts: x 775–791, y 299–508).
Alle anderen Seiten bleiben im Hochformat. Inhalt: Depot als Spaltentabelle (Stück, Einstand, Kurs, Anteil, G/V € und %; groß
ohne Einstand und Anteil, Folgeseiten wie oben), Kurse 2 × 2 Kursbilder, Termine mit Datum, Text und Kennzeichen, Merkliste mit
Name, Verlaufslinie, Kurs und Veränderung. Karte links mit Zeichenerklärung und Regionen rechts, Saisonkurve links mit
Depotwert, Platz, Kennzahlen und Zeichenerklärung rechts, Clan & Freunde in zwei Spalten (Pinnwand, Nachrichten), Begriff des
Tages über die ganze Breite. Unterseiten bleiben im Hochformat.

### Flächen in Kursbildern: Raster oder Hellgrau

Kursbilder (Kurse, Großanzeige, Merkliste) und Depotlinien (Tagesfazit/Nachtbild, Wochenrückblick) hinterlegen die Fläche unter
der Linie; im Tageschart ist die Zone des Abendhandels (rechts der Schluss-Marke) ruhiger hinterlegt (`eink/shade.js`):

- **Schwarzweiß** (`fmt=bw`, Vorschau): feines Punktraster aus einzelnen schwarzen Pixeln, das die 1-Bit-Quantisierung
  übersteht (Hellgrau würde im `bw`-Bild weiß). Unter der Linie 1 Pixel je 8 (Muster 4 × 4, diagonal versetzt), die Abendzone
  1 Pixel je 18 (6 × 6). Ein weißer Saum hält das Raster 2 Pixel von der Linie fern, damit sie scharf bleibt.
- **Graustufen** (`fmt=planes`/`gray2`, das Gerät zeigt Graustufen): echtes Hellgrau `#aaa` statt Raster.
- **Aus**: Anzeige › „Flächen in Kursbildern und Depotlinien hinterlegen“ (`fill`, Vorgabe an).

Die Muster liegen auf dem festen Seitenraster (`patternUnits="userSpaceOnUse"`): gleiches Modell, Pixel für Pixel gleiches Bild.
Der Modus steht im Seitenmodell (`data.shade`), gehört also zum Hash – ETag und „Nur bei echter Änderung neu zeichnen“ bleiben
stabil; Schwarzweiß- und Graustufen-Geräte bekommen getrennte Bilder (Zwischenspeicher je Modus).

### QR-Codes

Unten rechts ein QR-Code (Byte-Modus, Fehlerkorrektur M, `public/js/qr.js` wie beim Kopplungsbild; Module 3 × 3 Pixel,
ganzzahlig und `crispEdges`, Ruhezone links und oben mindestens 10 Pixel). Er enthält die Adresse des Spiels mit Hash-Route
(`pwacore.js navTarget`, `app.js` öffnet den Bereich beim Start):

| Seite | Ziel |
|---|---|
| Markt & Depot | `#markt` |
| Meldungen & Termine | `#news` |
| Meine Firma & Clan | `#gruender` |
| Aufgaben & Ligen | `#fortschritt` |
| Merkliste, Abend- & Wochenendhandel | `#handeln` |
| Morgen-Briefing, Nachtbild | `#heute` |
| Abendbilanz, Kurse, Großanzeige (Depotwert) | `#depot` |
| Großanzeige (Kürzel) | `#firma/<Kürzel>` (Firmenporträt) |
| Battle live | `#battles` |
| Berichtssaison | `#termine` |
| Orders & Risiko | `#depot` |
| Kampagne & HV live | `#firma/<Kürzel>` des ersten Eintrags (sonst `#depot`) |
| Benachrichtigungen | `#post` |
| Zeitung lesen | `#news` |
| Firmen-Steckbrief | `#firma/<Kürzel>` (Firmenporträt), ohne Wert `#markt` |
| Politik & Volk | `#parlament` |
| Konjunktur & Energie | `#markt` |
| Karte von Wiborien | `#parlament` (dort steht die Karte) |
| Saisonkurve | `#fortschritt` |
| Clan & Freunde | `#post` |
| Begriff des Tages | `#hilfe` |

Adresse: so, wie das Gerät den Server erreicht (Host seiner Anfrage, nur im Speicher je Spieler); bis zum ersten Abruf eines Geräts
die Adresse der Vorschau im Browser. Ohne bekannte Adresse kein QR-Code. Die Fußzeile rückt links neben den Code (Seitenpunkte
enger); die Seiten enden über dem Code (Unterkante je Seite, nichts wird verkleinert – die Mindestschrift bleibt). Ohne QR-Code
nutzen alle Seiten die volle Höhe.

## Firmware bauen und flashen

Voraussetzung: [PlatformIO](https://platformio.org/) (`pipx install platformio`). Plattform `espressif32@^6.9.0`
(Arduino-Kern 2.0.x), Board `esp32-c3-devkitm-1`, Bibliothek Adafruit GFX (nur für lokale Bildschirme mit der eingebauten
Schrift).

```sh
cd firmware/xteink-x3
WIBO_SERVER_URL=http://192.168.178.21:8086 pio run -e x3     # Adresse fest einbauen (optional)
pio run -e x3 -t upload                                     # per USB flashen (Boot-Taste beim Einstecken, falls nötig)
pio device monitor                                          # serielle Ausgabe 115200 Baud
```

Nach dem Bauen schreibt `tools/pack.py` nach `dist/<env>/`:

- `wibosim-x3-<version>-full.bin` – Bootloader, Partitionstabelle, `boot_app0` und App zusammengefügt, Adresse 0 (Web-Flasher,
  `esptool.py --chip esp32c3 write_flash 0 …`)
- `wibosim-x3-<version>-ota.bin` – nur die App (OTA)
- `manifest.json` – `{name, version, chip, built, full{file, size, sha256, offset}, ota{file, size, sha256}}`

**Firmware auf den Server**: Inhalt von `dist/x3/` nach `<DATA_DIR>/firmware/xteink-x3/` kopieren (bei Docker: Volume `/data`,
also `/data/firmware/xteink-x3/`) oder einen Ordner per `FIRMWARE_DIR` angeben. Danach bieten Einstellungen › Infomonitor den
Web-Flasher an, und gekoppelte Geräte aktualisieren sich bei der nächsten Seite selbst (OTA), sofern die Version höher ist.
Das Docker-Image aus der CI bringt die Firmware bereits mit (`server/firmware/xteink-x3/`, gebaut im Job „image“);
`<DATA_DIR>` hat Vorrang. Der Workflow `.github/workflows/firmware.yml` baut beide Varianten als Artefakt
`infomonitor-firmware` (manuell auch mit fest eingebauter Adresse).

**Neue Version**: `WIBO_FW_VERSION` in `platformio.ini` erhöhen (Format `x.y.z`). OTA läuft nur bei höherer Version, mindestens
30 % Akku und passender SHA-256-Prüfsumme (sonst wird das Abbild verworfen und diese Version nicht noch einmal versucht).

**Eigene Zertifizierungsstelle** (Caddy mit `tls internal` aus `Caddyfile`):

```sh
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./root.crt
python3 firmware/xteink-x3/tools/ca.py root.crt   # schreibt src/ca_local.h (nicht einchecken)
```

### Einstellungen beim Bauen (`src/config.h`, als `-D` in `platformio.ini`)

| Flag | Vorgabe | Bedeutung |
|---|---|---|
| `WIBO_PIN_EPD_CS/DC/RST/BUSY` | 21 / 4 / 5 / 6 | Display-Steuerleitungen; BUSY aktiv-low (`WIBO_EPD_BUSY_LOW`) |
| `WIBO_PIN_SCLK/MOSI` | 8 / 10 | SPI (geteilt mit der SD-Karte; MISO gehört der Karte) |
| `WIBO_PIN_SD_CS` | −1 | ab 1.8.0: CS der SD-Karte (−1 = keine Karte, Vorgabe; beim X4 GPIO 12, am X3 erst nach Prüfung setzen, GPIO 12 ist sonst Flash-HOLD). Wird hochgehalten, solange das Display spricht |
| `WIBO_SD` / `WIBO_SD_HZ` / `WIBO_SD_DIR` | 1 / 20 MHz / `/wibosim` | ab 1.8.0: SD-Karte als Überlauf des Zwischenspeichers (0 = aus), Takt, Ordner |
| `WIBO_SD_FAIL_MAX` / `WIBO_SD_PAUSE` | 3 / 48 | ab 1.8.0: nach so vielen Fehlern beim Einbinden so viele Aufwachen Pause |
| `WIBO_FLASH_MIN_FREE` | 64 KB | ab 1.8.0: so viel bleibt im Flash frei; was nicht passt, geht auf die Karte |
| `WIBO_PREFETCH_PREV` | 1 | ab 1.8.0: auch die vorige Seite in den RAM vorladen |
| `WIBO_SPI_HZ` | 10 MHz | SPI-Takt |
| `WIBO_EPD_PSR_LUT` / `WIBO_EPD_TRES` / `WIBO_EPD_CDI` | 0x3F / 03 18 02 58 / A9 07 | Panel-Register (Wellenform immer aus den Registern 0x20–0x24) |
| `WIBO_EPD_INVERT` | 0 | 1 = Schwarz und Weiß tauschen |
| `WIBO_ROT` | `"cw"` | Drehung, die beim Server angefordert wird |
| `WIBO_GRAY` | 0 (`x3`), 1 (`x3-gray`) | Altlast bis 1.2.x; ab 1.3.0 ohne Wirkung – Graustufen wählt man am Gerät (siehe unten) |
| `WIBO_PIN_BTN_ADC1/2`, `WIBO_PIN_POWER` | 1, 2, 3 | Tastenleitern (ADC) und Einschaltknopf (weckt, aktiv-low) |
| `WIBO_BTN_IDLE_MV` / `WIBO_BTN1_BANDS` / `WIBO_BTN2_SPLIT_MV` | 2850 / 600,1550,2270 / 800 | Tastenleitern (Stufen wie beim baugleichen X4): darüber keine Taste; Leiter 1 abwechselnd „Weiter“/„Zurück“ je Stufe, Leiter 2 unten „Weiter“, oben „Zurück“. Jeder Tastendruck steht mit Spannung in den Gerätemeldungen. Ab 1.3.1 gilt `WIBO_BTN_IDLE_MV` nur, solange der Ruhewert unbekannt ist; eingemessene Tasten (im Spiel) ersetzen die Stufen. |
| `WIBO_BTN_FREE_GAP_MV` / `WIBO_BTN_DEV_MV` / `WIBO_BTN_STABLE_MS` / `WIBO_BTN_STABLE_MV` | 250 / 200 / 150 / 120 | ab 1.3.1: „frei ab“ = Ruhewert − 250 mV; Rohdaten-Protokoll und Einmessen werten eine Leiter als gedrückt, wenn sie 200 mV unter dem Ruhewert liegt und 150 ms um höchstens 120 mV schwankt |
| `WIBO_KEYCAL_MS` | 120000 | ab 1.3.1: Höchstdauer des Assistenten „Tasten einmessen“ |
| `WIBO_WAKE_ADC_PINS` | 0 | 1 = die unterste Taste jeder Leiter darf aus dem Tiefschlaf wecken. Am X3 aus: die Leitungen melden im Tiefschlaf „gedrückt“, das Gerät wachte dauernd auf und blätterte weiter (Firmware 1.1.0/1.1.1). Es weckt nur der Einschaltknopf; die Seitentasten wirken, solange das Gerät wach ist (30 s nach Tastendruck/Einschaltknopf, 3 s nach einem von selbst geholten Bild). |
| Seite halten | Spiel | Einstellungen › Infomonitor: nach 10 Min., 1 Std. oder nie zurück zu Seite 1 (Kopfzeile `X-Home`, Sekunden, 0 = nie; ab Firmware 1.1.2). |
| `WIBO_EPD_ORIENT` | 5 | Ausrichtung als Bits (1 Spalten, 2 Zeilen umkehren, 4 Farben umkehren). Wird im Spiel je Gerät eingestellt (Einstellungen › Infomonitor: „Um 180° drehen“, „Spiegeln“, „Farben umkehren“) und kommt mit jedem Bild (Kopfzeile `X-Orient`); das Gerät merkt sie sich. |
| `WIBO_DEBUG_BUTTONS` | 0 | 1 = ADC-Werte seriell ausgeben (zum Einmessen) |
| `WIBO_PIN_SDA/SCL`, `WIBO_FG_ADDR` | 20, 0, 0x55 | Ladestandsmesser BQ27220 (Register 0x2C = Ladestand) |
| `WIBO_PIN_BAT_ADC`, `WIBO_BAT_DIVIDER` | −1, 2.0 | Ersatz: Akkuspannung am ADC |
| `WIBO_AWAKE_MS` | 30000 | nach Einschaltknopf, Tastendruck oder Start so lange auf Tasten warten |
| `WIBO_AWAKE_AUTO_MS` | 3000 | nach einem von selbst (Wecker) geholten Bild so lange auf Tasten warten (ab 1.2.0) |
| `WIBO_LIGHT_SLEEP` | 0 | ab 1.3.1 aus (Seitentasten gingen auf Akku nicht, siehe „Seitentasten auf Akku“). 1 = beim Warten auf Tasten zwischen den Abfragen Light-Sleep (höchstens 20 ms, danach ADC neu einstellen); mit USB am Rechner nie |
| `WIBO_IDLE_POLL_MS` | 20 | Abstand der Tastenabfragen im Light-Sleep (ohne Light-Sleep immer 20 ms); Entprellen (30 ms) und langer Druck werden wach gemessen |
| `WIBO_CPU_IDLE_MHZ` / `WIBO_CPU_WIFI_MHZ` | 80 / 160 | CPU-Takt beim Zeichnen und Warten (WLAN aus) bzw. mit WLAN |
| `WIBO_PAGE_CACHE` | 1 | Seiten-Zwischenspeicher im Flash (ab 1.2.0, nur Schwarzweiß); 0 = jede Seite beim Blättern über das WLAN holen |
| `WIBO_CACHE_MAX_PAGES` | 20 | höchstens so viele Seiten speichern (bis 1.7.0: 12, je 52 KB; ab 1.8.0 gepackt) |
| `WIBO_CACHE_MIN_AGE_S` | 600 | Kopie gilt mindestens so lange als frisch, sonst bis 2 × Takt |
| `WIBO_HOME_AFTER_MS` | 600000 | zurück auf Seite 1 |
| `WIBO_RESET_HOLD_MS` | 10000 | Werkseinstellungen beim Start |
| `WIBO_PORTAL_HOLD_MS` | 3000 | beim Start „Zurück“ so lange halten = Einrichtungs-WLAN von Hand |
| `WIBO_PORTAL_TIMEOUT_MS` | 900000 | Ersteinrichtung und von Hand geöffnetes Einrichtungs-WLAN danach aus |
| `WIBO_PORTAL_AUTO_MIN` | 5 | Vorgabe: Einrichtungs-WLAN bei unbekanntem Standort (Minuten; auf der Einrichtungsseite 0–30) |
| `WIBO_MAX_WIFI` | 5 | Anzahl speicherbarer WLANs |
| `WIBO_WIFI_FAST_MS` | 6000 | Schnellstart mit dem zuletzt genutzten WLAN |
| `WIBO_LEASE_S` | 43200 | ab 1.6.0: Adresse aus dem DHCP so lange fest weiterverwenden (0 = immer DHCP) |
| `WIBO_COLD_C10` / `WIBO_FROST_C10` | 100 / 0 | ab 1.6.0: Kälte-Schwellen in Zehntel °C (Akku-Temperatur): darunter nur volle Bilder bzw. Stufe „Frost“ |
| `WIBO_WIFI_CONNECT_MS` / `WIBO_WIFI_TRIES` | 10000 / 3 | je Netz nach der Suche / so viele Netze probieren |
| `WIBO_NOTE_HOLD_MS` | 3000 | ab 1.3.0: „Weiter“ so lange halten = Meldung erledigt |
| `WIBO_SELFTEST_HOLD_MS` / `WIBO_SELFTEST_TIMEOUT_MS` | 5000 / 180000 | „Zurück“ so lange halten = Selbsttest / Selbsttest endet nach so langer Ruhe |
| `WIBO_ACT_HOLD2_MS` | 2500 | ab 1.5.0: „Zurück“ so lange (bis unter `WIBO_SELFTEST_HOLD_MS`) halten = dritte Aktion der Seite (Enthaltung); ohne Aktion wie langer Druck |
| `WIBO_CHARGE_MA` | 5 | ab diesem Strom (BQ27220) gilt das Gerät als „lädt“ (Diashow, „Bitte laden“) |
| `WIBO_BATT_CRIT` | 5 | kritischer Ladestand, bis der Server `bc` schickt |
| `WIBO_ROLLBACK_BOOTS` | 3 | Starts ohne erfolgreichen Abruf bis zum Rückfall auf die vorige Firmware |
| `WIBO_PARTIAL` / `WIBO_PARTIAL_MAX_PCT` / `WIBO_PARTIAL_FULL_EVERY` | 1 / 60 / 10 | Teilaktualisierung einbauen (eingeschaltet wird sie im Spiel) / höchstens so viel Fläche als Teilbild / Vorgabe für „volles Bild alle N“ |

### Graustufen

Die Vorgabe ist **schwarzweiß** mit der Wellenform der Originalfirmware – sicher und der Weg zurück, der immer funktioniert.
Für vier Graustufen braucht der Controller eine eigene Wellenform in den Registern 0x20–0x24 (je 42 Byte). Die des X3-Panels
ist nicht öffentlich dokumentiert. Ab 1.3.0 gibt es deshalb **Kandidaten**, die man am Gerät vergleicht und auswählt
(`src/lut_gray.h`):

| Nr. | Kandidat | Herkunft |
|---|---|---|
| 0 | schwarzweiß | Wellenform der Originalfirmware (Vorgabe, immer wählbar) |
| 1 | Waveshare 4,2″ (UC8176) | veröffentlichte 4-Graustufen-Tabelle `EPD_4IN2_4Gray_lut_*` aus der Waveshare-e-Paper-Bibliothek (MIT-artige Lizenz, Copyright Waveshare 2017; Lizenztext in `lut_gray.h`) |
| 2 | Kandidat 1, länger | **abgeleitet**: Bildzahlen der graustufenbildenden Phase × 1,5 – eine Vermutung, nicht veröffentlicht |
| 3 | Kandidat 1, kürzer | **abgeleitet**: dieselbe Phase × 0,67 – eine Vermutung |

**Einmessen:** Selbsttest („Zurück“ 5 s), dann „Weiter“ lang. Das Gerät zeichnet ein Testbild mit vier Graustufenbalken und
einem feinen Keil mit dem jeweiligen Kandidaten. „Weiter“/„Zurück“ kurz blättern durch die Kandidaten (0 = schwarzweiß),
„Weiter“ lang übernimmt die Wahl (NVS, Schlüssel `gl`) und startet neu, der Einschaltknopf bricht ab (alte Wahl bleibt).
Gut ist ein Kandidat, wenn die vier Balken klar unterscheidbar sind und Weiß ohne Schleier bleibt.

**Rückweg:** am Gerät Kandidat 0 wählen, oder im Spiel „Graustufen erlauben“ ausschalten (`g=0`, wirkt beim nächsten Start
und übersteuert die Wahl am Gerät), oder Werkseinstellungen. In Graustufen gibt es keinen Flash-Zwischenspeicher und keine
Teilaktualisierung (die Seiten kommen als `planes` über das WLAN).

**Ehrlich gesagt:** Keine der Tabellen ist für das X3-Panel (UC8253-Basis bzw. UC8279d) gemacht; eine veröffentlichte
UC8253-Graustufen-Wellenform haben wir nicht gefunden. Die Kandidaten sind ein Testrahmen. Falsche Wellenformen können
Geisterbilder hinterlassen, die nach einem schwarzweißen Vollbild wieder verschwinden sollten; die Spannungen bleiben die der
Originalinitialisierung (nur die Register 0x20–0x24 ändern sich). Wer eine passende Wellenform hat, trägt sie in
`lut_gray.h` als weiteren Kandidaten ein.

## Fehlersuche

| Anzeige / Verhalten | Ursache und Abhilfe |
|---|---|
| Nach dem Flashen bleibt das alte Bild stehen | E-Ink behält das letzte Bild auch ohne Strom. Firmware 1.0.0 schickte dem Display keine Wellenform (Einstellung 0x1F „aus dem Display-Speicher“); das X3-Panel hat dort keine nutzbare und zeichnet dann nichts. Ab 1.0.1 lädt die Firmware die Wellenform der Originalfirmware (0x3F, Register 0x20–0x24) und schreibt das Bild wie diese in beide Speicherebenen. Neu flashen; danach USB abziehen und den Einschaltknopf kurz drücken. Erscheint das WLAN „WiBoSim-Monitor“, läuft die Firmware. |
| Unklar, was das Gerät macht | Einstellungen › Infomonitor › „Gerätemeldungen anzeigen“ liest die serielle Ausgabe (115200 Baud) über USB mit, z. B. `[epd] Bild gezeichnet` oder `[epd] Zeichnen: keine Rückmeldung`. |
| Browser findet keinen Anschluss | Chrome/Edge am Rechner nutzen; Datenkabel statt Ladekabel; USB abziehen, Boot-Taste halten, einstecken, loslassen. Unter Linux Benutzer in die Gruppe `dialout`. |
| „Firmware nicht verfügbar“ im Dialog | Kein `manifest.json` auf dem Server (siehe „Firmware auf den Server“) oder Prüfsumme passt nicht (Server-Log `[infomonitor] Firmware … nicht verwendbar`). |
| Einrichtungs-WLAN erscheint nicht | Gerät ist schon eingerichtet → „Zurück“ halten, Einschaltknopf kurz drücken, „Zurück“ noch 3 s halten (WLANs verwalten). Nach 15 Minuten (an neuem Standort nach der eingestellten Zeit) schaltet es ab; Einschaltknopf. |
| Passwort für „WiBoSim-Monitor“ unbekannt | Steht auf dem Display (8 Ziffern, bei jedem Öffnen neu). Nur die Ersteinrichtung ist offen. |
| „Kein bekanntes WLAN“ | Keines der gespeicherten Netze ist zu sehen. Im Einrichtungs-WLAN das hiesige hinzufügen (Kopplung bleibt). Danach Rückzug 2 … 60 Minuten; Einschaltknopf öffnet die Einrichtung erneut. Versteckte WLANs (SSID nicht gesendet) findet die Suche nicht – im Router sichtbar schalten. |
| „Keine WLAN-Verbindung“ | Netz ist sichtbar, Verbindung scheitert: Passwort prüfen (in der Einrichtung neu eingeben ersetzt es). Meldung `[wlan] "…": abgelehnt (Passwort?)`. |
| Gerät nimmt das falsche WLAN | Es bleibt beim zuletzt erfolgreichen, solange das erreichbar ist (Schnellstart), auch wenn ein anderes stärker ist; erst wenn es nicht klappt, wird gesucht. Unerwünschtes Netz in der Einrichtung löschen. |
| „Server nicht erreichbar“ | Adresse prüfen (so wie im Browser, mit Port). Bei `https` mit eigener CA: `tools/ca.py`. Serielle Ausgabe zeigt den HTTP-Status. |
| Code wird nicht angenommen | Abgelaufen (10 Minuten) → am Gerät lange drücken für einen neuen Code. Nach 8 Fehlversuchen 10 Minuten warten. |
| „Gerät abgemeldet“ | Im Spiel oder von der Spielleitung entfernt; das Gerät zeigt sofort einen neuen Code. |
| Bild invertiert / gespiegelt / gedreht | Ab Firmware 1.1.0 im Spiel umstellen (Einstellungen › Infomonitor › Gerät: „Um 180° drehen“, „Spiegeln“, „Farben umkehren“); wirkt beim nächsten Abruf, Taste lang drücken = sofort. Gilt für Schwarzweiß; die (unfertige) Graustufen-Variante wird nicht gedreht. |
| Tasten reagieren nicht | Im Tiefschlaf weckt nur der Einschaltknopf; die Seitentasten wirken nur, solange das Gerät wach ist (ab 1.2.0 nach einem von selbst geholten Bild nur 3 s – erst den Einschaltknopf drücken, dann 30 s blättern). Sonst „Gerätemeldungen anzeigen“: jeder erkannte Druck steht als `[tasten] Weiter (Leiter 1: … mV …)`; fehlt die Zeile, liegt die Spannung über `WIBO_BTN_IDLE_MV` – Werte mit `WIBO_DEBUG_BUTTONS=1` ablesen und die Grenzen anpassen. Gehen sie nur am USB-Kabel: Firmware 1.3.1 installieren (kein Light-Sleep mehr im Wachfenster). Passen die Grenzen nicht: im Spiel „Tasten einmessen“ (Gerät › Tasten), dann den Einschaltknopf drücken; jede Abweichung steht in Diagnose › „Tastendrücke (roh)“. |
| Blättern dauert lange | Gerätemeldungen: `[zeit] Seitenwechsel ohne WLAN` sollte erscheinen. Steht stattdessen `[zeit] WLAN …` und `[zeit] Abruf Seite …`, war keine frische Kopie da (erstes Blättern nach langer Pause, Nachtruhe, andere Seitenauswahl). `[speicher] Flash-Zwischenspeicher nicht verfügbar` = Datenpartition fehlt (eigene Partitionstabelle?); dann geht alles über das WLAN. |
| Akku hält kürzer als erwartet | Einstellungen › Infomonitor: „Akku schonen“ und Nachtruhe wählen; die Prognose am Gerät zeigt nach ein paar Tagen den echten Verbrauch. Gerätemeldungen: `[strom] sparen (CPU 80 MHz, Light-Sleep beim Warten)` und `[wlan] aus` sollten nach jedem Bild stehen; `USB angeschlossen: kein Light-Sleep` ist am Rechner normal. |
| Akku immer „–“ | Ladestandsmesser antwortet nicht unter 0x55 an SDA 20/SCL 0 → Pins prüfen oder `WIBO_PIN_BAT_ADC` setzen. |
| Display zeigt „Bitte laden“ und reagiert nicht | Akku kritisch (ab 1.3.0): per USB-C laden, dann den Einschaltknopf drücken. |
| Bild nach Teilaktualisierung fleckig, Reste alter Inhalte | Im Spiel „Teilaktualisierung (Test)“ ausschalten; das nächste Bild kommt voll. Diagnose: `pb=1` = Controller hat das Teilbild abgelehnt. |
| Graustufen sehen falsch aus / Geisterbilder | Selbsttest › „Weiter“ lang › Kandidat 0 (schwarzweiß) wählen, oder im Spiel „Graustufen erlauben“ aus und Gerät neu starten (Einschaltknopf). |
| „Update fehlgeschlagen“ / „zurückgefallen“ | Das Gerät läuft mit der vorigen Firmware weiter. Diagnose zeigt Kennwerte und Ereignisse; „Update erneut versuchen“ gibt es wieder frei. |
| Tastengrenzen passen nicht | Selbsttest: jede Taste kurz drücken (Spannungen erscheinen und gehen mit dem Bericht an den Server); Diagnose-Export `infomonitorGeraete.tastenJeTaste` zeigt Minimum/Median/Maximum je Taste; ab 1.3.1 dazu je Gerät `ruhewerte`, `tastenTabelle` (Zentren, „frei ab“, Stand am Gerät) und Rohwerte je Druck. Abhilfe: „Tasten einmessen“ oder „Tastengrenzen von Hand setzen“ im Spiel. |

Admin: **Protokoll & Sicherungen → Betrieb → Infomonitore** zeigt alle Geräte (Spieler, zuletzt gesehen, Akku, Firmware,
Abrufe, Fehler) mit Sperren/Abmelden sowie Kennzahlen ohne Personenbezug (`devices.diag()`: Bilder, 304, davon wegen
unwesentlicher Änderung, Nachtbilder, Abrufe für den Zwischenspeicher, vorausgerenderte Seiten, Fehler, Renderzeit gesamt und
je Seite, Firmwarestände, Spieler je Takt und Nachtruhe, Median der
Akku-Prognosen). Derselbe Abschnitt steht im Diagnose-Export als `infomonitor` (`diagsections.js`, deckt `table:eink_devices`
mit dem Akku-Verlauf und `player:eink` ab – beides nur als Zählung bzw. Median, nie je Gerät oder Spieler). Ab 1.3.0 zählt
er zusätzlich Geräte-Einstellungen und misslungene Updates; die Gerätemeldungen selbst stehen im Abschnitt
`infomonitorGeraete` (siehe „Selbsttest-Bericht und Kennwerte“).

## Was ungewiss ist (Hardware)

Die Firmware ist gebaut, aber **nicht an einem echten X3 erprobt**. Unsicher und deshalb einstellbar:

- **Display-Controller und Initialisierung**: Die Befehlsfolge stammt aus der Untersuchung der Originalfirmware (Quelle 1).
  Spätere X3-Serien nutzen laut Quelle 2 einen anderen Controller (UC8279d statt UC8253-Basis); deren Befehle können abweichen.
- **Pins**: Display und SPI aus Quelle 1; Tasten, I²C und Ladestandsmesser aus Quelle 2 und der Belegung des Schwestermodells X4
  (Quelle 3), das dieselbe ESP32-C3-Belegung nutzt. Die Spannungsstufen der Tastenleitern sind geschätzt.
- **Tiefschlaf-Wecken**: nur über den Einschaltknopf (GPIO 3, aktiv-low); die Tasten an den ADC-Leitern wecken nicht.
- **Graustufen**: nur Kandidaten fremder Panels bzw. davon abgeleitete Vermutungen (siehe oben); Vorgabe schwarzweiß.
- **Teilaktualisierung (ab 1.3.0)**: Das Fensterformat (0x90 mit 9 Byte, x auf 8 Pixel ausgerichtet) stammt aus der
  UC8176/UC8179-Familie und ist am X3 nicht erprobt; ebenso, ob die OTP-Wellenform im Teilmodus sauber zeichnet. Deshalb ab
  Werk aus, im Spiel schaltbar, und nach einem Fehler bis zum Neustart aus.
- **Ladestandsmesser (ab 1.3.0)**: Register 0x06 (Temperatur, 0,1 K), 0x08 (Spannung), 0x0C (Strom, mit Vorzeichen), 0x14
  (Mittelstrom), 0x2C (Ladestand) sind die des BQ27220-Datenblatts, am X3 nicht nachgemessen. Ob das Vorzeichen „+ = lädt“
  stimmt, entscheidet über Diashow und „Bitte laden“ – zusätzlich zählt erkannter USB-Anschluss.
- **Gesten (ab 1.3.0)**: Haltezeiten und das Messen bis zum Loslassen setzen voraus, dass die Leiterspannungen beim Halten
  stabil bleiben; geschätzte Tastengrenzen lassen sich mit Selbsttest und `X-Keys` einmessen.
- **Rückfall (ab 1.3.0)**: Der ESP-IDF-Rollback ist im Bootloader-Abbild von Arduino-ESP32 eingeschaltet; ein echter
  Fehlstart der neuen Version (Absturz vor dem ersten Abruf) wurde nicht am Gerät nachgestellt.
- **Stromsparen (ab 1.2.0)**: Light-Sleep zwischen den Tastenabfragen, 80 MHz, WLAN aus vor dem Zeichnen und Neuverbinden
  nach Tastendruck sind gebaut, aber nicht am Gerät erprobt – insbesondere ob die ADC-Tastenleitern nach dem Light-Sleep
  sofort richtige Werte liefern und ob kurze Tastendrücke (unter etwa 70 ms) erkannt werden. Notfalls `WIBO_LIGHT_SLEEP=0`
  (dann nur 80 MHz und `delay`). Die Stromwerte im Abschnitt „Stromverbrauch“ sind Schätzungen. **Ab 1.3.1:** Am Gerät
  bestätigt, dass die Seitentasten auf Akku (mit Light-Sleep) nicht gingen, am USB (ohne) schon – Light-Sleep im Wachfenster
  deshalb ab Werk aus. Ob es am ADC nach dem Aufwachen oder an den Abtastlücken lag, ist nicht geklärt; die Rohdaten (`X-Keys`,
  Bit „nach Light-Sleep“) zeigen es, falls jemand `WIBO_LIGHT_SLEEP=1` wieder einbaut. Der Einmess-Assistent ist nicht am
  Gerät erprobt.
- **Seiten-Zwischenspeicher (ab 1.2.0)**: LittleFS, Keep-Alive über TLS und die Zeiten sind nicht am Gerät gemessen –
  insbesondere die Schreibdauer in den Flash und ob die Verbindung zwischen zwei Seiten offen bleibt (`[netz] Verbindung war
  geschlossen` in den Gerätemeldungen). Notfalls `WIBO_PAGE_CACHE=0`.
- **SD-Karte (ab 1.8.0)**: CS an GPIO 12 ist vom X4 übernommen und am X3 nicht nachgemessen; ebenso, ob die Karte vor dem
  Einbinden (noch im SD-Modus) den Display-Verkehr auf dem geteilten Bus stört, wie viel Strom sie im Tiefschlaf zieht und
  wie lange das Einbinden dauert. Fehlt die Karte oder klappt es nicht, arbeitet das Gerät nur mit dem Flash (`X-Diag sk`).
  Notfalls `WIBO_SD=0`.
- **Mehrere WLANs (ab 1.1.0)**: gebaut, aber nicht am Gerät erprobt – insbesondere Schnellstart-Zeiten, die Taste „Zurück“
  beim Start (Spannung der Tastenleiter geschätzt) und das Einrichtungs-WLAN mit Passwort bei laufender Suche.
- **Flash-Größe**: Partitionstabelle für 4 MB (`default.csv`, zwei App-Bereiche für OTA, Datenpartition `spiffs` für den
  Seiten-Zwischenspeicher); größerer Flash wird nicht genutzt. Ab 1.8.0 belegt die Firmware ≈ 93 % ihres App-Bereichs
  (≈ 94 KB frei); gepackt passen alle 20 Seiten samt Unterseiten meist in die 1,4 MB Datenpartition.

## Quellen

1. CrazyCoder: „Xteink X3 hardware notes“ (Gist) – Display-Pins, SPI-Takt, Puffergröße, Initialisierungsbefehle der
   Originalfirmware: https://gist.github.com/CrazyCoder/82fec0bbd0e515dcc237d3db7451ec6f
2. FreeInk SDK (MIT), README – Displaycontroller-Varianten des X3, Ladestandsmesser BQ27220, RTC, IMU, I²C-Pins:
   https://github.com/Free-Ink/freeink-sdk
3. Adafruit: „CircuitPython on the Xteink X4 eReader“, Abschnitt Pinouts – Tasten an Widerstandsleitern (ADC):
   https://learn.adafruit.com/circuitpython-on-the-xteink-x4-ereader/pinouts
4. Espressif: ESP32-C3 Technical Reference / Arduino-ESP32 2.0 (Tiefschlaf, GPIO-Wecken, `Update`, `WiFiClientSecure`).
5. esptool-js (Apache-2.0, npm `esptool-js`) für den Web-Flasher; Web Serial API (Chrome/Edge).
6. Waveshare e-Paper-Bibliothek, `Arduino/epd4in2/epd4in2.cpp` (Tabellen `EPD_4IN2_4Gray_lut_*`, UC8176/IL0398), MIT-artige
   Lizenz, Copyright Waveshare 2017: https://github.com/waveshareteam/e-Paper – Registerwerte des Graustufen-Kandidaten 1
   (Lizenztext in `src/lut_gray.h`).
7. Texas Instruments: BQ27220 Technical Reference (Standardbefehle 0x06, 0x08, 0x0C, 0x14, 0x2C).

Aus den Quellen übernommen wurden nur Fakten (Pins, Registerwerte, Größen); Code wurde nicht kopiert. Die Waveshare-Tabelle ist
mit Lizenzhinweis übernommen.

## Abhängigkeiten

| Paket | Lizenz | Wofür |
|---|---|---|
| `@resvg/resvg-js` (Server) | MPL-2.0 | SVG → Pixel (Seiten und Szenenbilder), vorgebaut für linux-x64/arm64 (glibc und musl, also auch `node:22-alpine` auf dem Pi) – kein Kompilieren, keine Systembibliotheken |
| `esptool-js` (Server, nur ausgeliefert) | Apache-2.0 | Flashen über Web Serial im Browser; vom eigenen Server unter `/vendor/esptool.js`, kein CDN |
| Inter (Schriftdateien, Teilmengen) | SIL OFL 1.1 | Schrift der Gerätebilder (`server/src/eink/fonts/OFL.txt`) |
| Adafruit GFX Library (Firmware) | BSD | Text auf lokalen Bildschirmen (eingebaute 5×7-Schrift) |
| Arduino-ESP32 (Firmware) | LGPL-2.1 | Laufzeit |
