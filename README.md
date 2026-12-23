# WiBoSim – Wirtschafts- & Börsensimulation

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-support-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/zquu1xu570)

**Du hast 100.000 € Startkapital, eine Börse voller Mitspieler – und das Parlament stimmt heute Abend über die Gaspreisbremse ab.**

WiBoSim ist ein Multiplayer-Börsenspiel im Browser. Alle handeln an **einer gemeinsamen Börse mit echtem Orderbuch**:
Jede Order, die du abschickst, bewegt den Kurs für alle anderen. Dazu kommt eine lebendige Wirtschaft im fiktiven
Land Wiborien. Die Zentralbank dreht an den Zinsen, Firmen melden Quartalszahlen, Gesetze verändern ganze Branchen,
und echte Wirtschaftsnachrichten aus dem Netz sorgen für Überraschungen.

Kaufen, leerverkaufen, mit Stopps absichern – oder im Parlament mitstimmen und schauen, was das mit deinen Aktien macht.
Fordere Freunde zum **Battle** heraus, gründe einen **Clan**, steig in den **Ligen** auf und schnapp dir den
**Wochenturnier**-Pokal. Wer abends noch Lust hat, handelt mit dem Market Maker im **Abend- und Wochenendhandel**.

Das Spiel läuft **in Echtzeit zu Börsenzeiten**: einmal morgens die Tagesnotiz lesen, mittags eine Order setzen,
abends sehen, wer vorne liegt. Für Neue gibt es einen Einsteiger-Modus mit Klartext zu jeder Order, eine
geführte erste Woche und einen Börsencoach. Alle Firmen, Personen und Institutionen sind frei erfunden.

<p align="center">
  <img src="docs/screenshots/2026-12/handel.jpg" alt="Handel: Kurs, Orderbuch, Order-Ticket mit Klartext" width="100%">
</p>

| | |
|:---:|:---:|
| <img src="docs/screenshots/2026-12/depot.jpg" alt="Depot" width="100%"><br>**Depot** – Positionen, Rendite, Margin auf einen Blick | <img src="docs/screenshots/2026-12/politik.jpg" alt="Politik und Parlament" width="100%"><br>**Politik** – Abstimmungen, Debatte, Markterwartung |
| <img src="docs/screenshots/2026-12/firmenportraet.jpg" alt="Firmenporträt" width="100%"><br>**Firmenporträt** – Geschichte, Produkte, Kennzahlen, Chancen & Risiken | <img src="docs/screenshots/2026-12/nachrichten.jpg" alt="Nachrichten" width="100%"><br>**Nachrichten** – Meldungen, Jahresrückblick, betroffene Aktien |
| <img src="docs/screenshots/2026-12/mein-tag.jpg" alt="Mein Tag" width="100%"><br>**Mein Tag** – geführter Einstieg mit Aufgaben und XP | <img src="docs/screenshots/2026-12/iphone-markt.jpg" alt="iPhone: Markt" width="40%"> <img src="docs/screenshots/2026-12/iphone-depot.jpg" alt="iPhone: Depot" width="40%"><br>**Unterwegs** – voll spielbar auf dem Handy |

## Was das Spiel kann

**Börse wie in echt**
- Handelstag Mo–Fr nach Xetra-Vorbild: Vorbörse ab 08:00, **Eröffnungsauktion** (~09:00, zufälliges Ende),
  fortlaufender Handel, **Schlussauktion** 17:30–17:35. Wochenenden und Börsenfeiertage sind geschlossen.
- **Volatilitätsunterbrechungen** (statischer und dynamischer Preiskorridor) und marktweite Unterbrechung.
- Ordertypen: Limit, Market, Stop, Stop-Limit, Take-Profit, Trailing-Stop, **OCO**, **Bracket**, **Iceberg**;
  Gültigkeit Tag, GTC, GTD, IOC, FOK. Orders außerhalb der Handelszeit werden für die Auktion gesammelt.
- Leerverkauf mit Margin (offene Orders zählen mit), Teil-Glattstellung beim Margin Call,
  **Wertpapierleihe** mit auslastungsabhängiger Gebühr, „hard to borrow“ und Rückrufen.
- Maker-/Taker-Gebühren plus Fixentgelt, Börsenaufsicht (Vermögensverschiebung, Spoofing, Mehrfachkonten,
  Battle-Absprachen, Handel nach eigener Stimmabgabe).

**Wirtschaft & Politik**
- 60 fiktive Aktiengesellschaften in 15 Branchen und drei Segmenten (Leitindex, Mid Caps, Small Caps), Indizes WIBO-10 (zehn Standardwerte), WIBO-Mid, WIBO-Small und WIBO-All-Share mit vierteljährlicher Überprüfung, Händler-Archetypen als Gegenspieler.
- **Börsengänge**: Während der Saison gehen neue fiktive Unternehmen an die Börse – mit Preisspanne, Zeichnungsfrist,
  Zuteilung bei Überzeichnung und Erstnotiz in der Eröffnungsauktion. Echte Meldungen über Börsengänge lösen einen
  fiktiven Börsengang derselben Branche aus.
- **Feierabend & Wochenende**: Abend- und Wochenendhandel über einen Market Maker (breiterer Spread, begrenzte Größe),
  Hauptversammlungen mit Abstimmungen über Dividende, Rückkauf, Kapitalerhöhung und Vergütung, Prognose-Tippspiel für den
  nächsten Handelstag, Plan für Montag (Orders, Kursalarme, Watchlist, Termine), Wochenrückblick, Analysen mit Trefferquote,
  Parlamentsabstimmungen am Abend, Wahlkampf am Wochenende mit TV-Duell und ein Clan-Wochenziel.
- **WiboCoin**: fiktive Kryptowährung, rund um die Uhr handelbar (auch nachts und am Wochenende), getrieben von Hype,
  Krypto-Meldungen, Risikoappetit und Zinsen. Keine Leerverkäufe.
- **Weitere Anlageklassen**: Staatsanleihen mit 2 und 10 Jahren Laufzeit (Zinskurve, Kupon, Rendite, Duration),
  Rohöl, Erdgas, Gold und US-Dollar – alle im selben Orderbuch, auch leerverkaufbar. Öl, Gas und Dollar wirken auf
  Inflation, Wachstum und die Gewinne der Branchen; der Risikoaufschlag aus dem Staatshaushalt verteuert Kredite.
- **Erdgas** (`GAS`, je MWh): im Winter teurer als im Sommer (Spielmonate), dazu der **Füllstand der Gasspeicher**
  (im Sommer gefüllt, im Winter geleert; knapp vor oder im Winter → teuer). Teures Gas treibt die Inflation, drückt
  Stimmung und Konsum, hilft Versorgern und belastet Stahl und Industrie. Gesetze: Gaspreisbremse, Speicherpflicht.
- **Frühindikatoren** (Einkaufsmanagerindex, Klimaindex) und **Lieferketten**: Schocks bei Zulieferern erreichen
  die Abnehmerbranchen gedämpft ein bis zwei Tage später.
- **Unternehmensereignisse**: Kapitalerhöhung, Aktienrückkauf, Übernahmeangebote mit Andienung durch die Spieler
  (Prüfung durch das Wettbewerbsamt, Abfindungsangebot), Studienergebnisse in der Pharmabranche.
- Konjunkturdaten mit Konsensprognosen, Zentralbankrat aus Falken und Tauben mit Forward Guidance,
  Quartalszahlen, Dividenden am Ex-Tag, Gewinnwarnungen, Analystenspannen.
- **Erwartungen sind eingepreist**: Zinsentscheide, Abstimmungen und Zahlen bewegen den Kurs nur um die Überraschung.
- Parlament von Wiborien mit **Gesetzgebungsverfahren**: Erste Lesung → Ausschuss (ggf. Kompromissfassung) →
  Abstimmung (Quorum, gewichtete Spielerstimmen, verdeckte Schlussphase, Interessenregister) → Länderkammer →
  ggf. Verfassungsgericht → Inkrafttreten. Der Markt preist für jede Stufe die Wahrscheinlichkeit ein.
- **Parteien & Wahlen**: fünf fiktive Parteien mit Programm, Umfragen, Parlamentswahl zur Saisonmitte
  (5-%-Hürde, 200 Sitze), Koalitionsbildung mit Koalitionsvertrag, Ministerien. Spieler treten Parteien bei oder gründen
  eigene, bringen **eigene Gesetzesvorlagen** mit Mitzeichnern ein, spenden ins öffentliche **Lobbyregister** und
  stimmen über Misstrauensvoten ab. Wer ein Ministerium leitet, darf Aktien der zuständigen Branchen nur abbauen.
- **Bevölkerung**: fünf Gruppen (Beschäftigte, Rentner, Unternehmen, junge Leute, Land) reagieren auf Arbeitslosigkeit,
  Inflation, Wachstum, Haushaltskrisen und jedes beschlossene Gesetz (mit Gewöhnung; Aufhebungen wirken spiegelbildlich).
  Ihre Stimmung bewegt die Umfragen, das **Konsumklima** (Konsum- und Autowerte) und führt bei Unmut zu **Protesten
  und Streiks** bis hin zu Zugeständnissen der Regierung. „Wer gewinnt, wer verliert?“ schon während der Abstimmung,
  Bürgerstimmen in den Nachrichten; optional schätzt ein Sprachmodell Spielervorlagen ein und formuliert die Stimmen.
- **Staatshaushalt**: Schulden, Defizit, Rating und Risikoaufschlag; Gesetze kosten Geld, Haushaltskrisen bewegen Anleihen.
- **Szenario-Saisons**: Zinswende, KI-Blase, Energiekrise, Rezession, Schuldenkrise (Admin-Menü).

**Alles erklärt**
- Hilfe-„?“ an jeder Karte (Worum geht’s, so funktioniert’s, Wirkung im Spiel, Tipp), ausführliches Glossar mit
  Beispielen, **Handbuch** mit Suche, Begriffen A–Z und Wirkungsketten.
- **„Warum bewegt sich der Kurs?“** auf jeder Wertpapier-Seite: Ursachen der Veränderung des inneren Werts mit ihrem
  ungefähren Beitrag. **Klartext** im Orderticket und Hinweise beim ersten Kontakt mit neuen Funktionen.
- **Käfer-Knopf 🐞**: Spieler melden Fehler mit Screenshot, Client-Protokoll und Fehlermeldungen. Der Bericht wird
  auf dem Server gespeichert (Admin-Menü → Fehlerberichte) und per E-Mail an die Spielleitung geschickt.

**Faires Spiel: Bot-Erkennung**
- Erkennt Konten, die von Skripten, Bots oder ferngesteuerten Browsern gesteuert werden: Verbindung ohne Browser,
  Skript- oder Headless-Kennung, WebDriver, Handelsbefehle ohne Maus-/Tastatur-/Touch-Eingabe, übermenschliches Tempo,
  maschinell gleichmäßige Abstände, Dauerbetrieb rund um die Uhr, Nutzung der REST-Schnittstelle für Spielaktionen.
- Jedes Signal bringt Punkte, die mit 24 Stunden Halbwertszeit abklingen; erst mehrere Signale zusammen ergeben einen
  Verdacht (Standard: 60 Punkte). Dann wird die Spielleitung benachrichtigt (im Spiel und per E-Mail) und – einstellbar –
  eine **Menschen-Bestätigung** verlangt (ein echter Klick auf einen zufällig platzierten Knopf), gebremst oder der
  Handel pausiert. Im Admin-Menü unter **Bot-Erkennung**: Punkte und Gründe je Konto, „unbedenklich“ (z. B. für erlaubte
  Test-Skripte), zurücksetzen oder sperren. Computergesteuerte Rivalen sind ausgenommen.

**Echte Nachrichten**
- **Quellen:** öffentliche, deutschsprachige RSS-Feeds aus einem Katalog (`server/src/feeds.js`, rund 30 Feeds in den
  Kategorien Wirtschaft Deutschland, Weltwirtschaft, Finanzen & Börse, Ausland & Geopolitik, Technologie, Notenbanken &
  Statistik, Allgemeine Nachrichten). Empfohlen und für neue Installationen aktiv sind zehn: tagesschau Wirtschaft und
  Ausland, DW Wirtschaft, Deutschlandfunk Wirtschaft, ZDFheute, ORF, SRF Wirtschaft, Handelsblatt, n-tv Wirtschaft,
  SPIEGEL Wirtschaft. Bestehende Installationen behalten ihre Liste. Admin-Menü → Einstellungen → *Nachrichtenquellen*:
  Feeds je Kategorie an- und abschalten, eigene Adressen hinzufügen und mit **„Feeds prüfen“** vom Server aus testen
  (Status, Anzahl Meldungen, Anteil erkannter Meldungen, Beispiel-Schlagzeilen mit erkannter Wirkung – ohne Kursimpulse).
  Verwendet werden nur Schlagzeile, Anrisstext (zur Auswertung, nicht gespeichert) und Link; die Quelle steht an jeder
  Meldung. Die Feeds werden über das Abrufintervall verteilt nacheinander abgerufen (je Anbieter nicht direkt hintereinander).
- **Mehr Quellen, nicht mehr Ausschläge:** Dieselbe Geschichte aus mehreren Quellen wird gebündelt (gleicher Wortlaut oder
  gleiches Hauptthema in gleicher Richtung mit gleichem Gegenstand und Akteur) und wirkt nur einmal voll; jede weitere Meldung
  dazu schwächer (30 %, dann jeweils 60 % davon). Je Thema, Branche und Börsenstimmung gilt ein sättigendes Wirkungsbudget
  über 6 Stunden, und das Gewicht der Quelle fließt ein. Messung: `node scripts/newsload.mjs`, Ergebnisse in
  [docs/BALANCING.md](docs/BALANCING.md#11-wirkungsbudget-für-echte-nachrichten).
- Die Feeds werden alle paar Minuten abgerufen und ausgewertet. Die Auswertung erkennt
  ganze Wörter auch in Komposita („Strafzölle“, „Stahlwerke“), **Verneinungen** („keine Rezession“), Verstärker
  („drastisch“) und **Themen mit Richtung**: Ölpreis, Gaspreis/Gasspeicher, Zinsen, Inflation, Dollar, Gold, Krisenrisiko, Zölle,
  Arbeitsmarkt, Konjunktur, Lieferketten („Ölpreis steigt“, „EZB senkt Leitzins“, „Arbeitslosigkeit sinkt“,
  „Frachtraten steigen“) – auch Weltgeschehen: Fed, EZB, Bank of Japan und andere Notenbanken, Zölle und
  Exportkontrollen, Opec-Förderung, Seewege und Häfen, Kriege und Waffenruhen, Wahlen und Regierungskrisen,
  Konjunkturdaten der USA und Chinas, Kupfer und Getreide, Ernte und Unwetter, Cyberangriffe und Pandemien.
- Themen wirken direkt auf die passenden Märkte: Öl, Gas, Gold, Dollar und Anleihen sowie die abhängigen Branchen
  (Rüstung profitiert von Krisen, Energie von teurem Öl, Banken von steigenden Zinsen). Dieselbe Geschichte aus
  mehreren Quellen wirkt als **Folgemeldung** schwächer; starke Meldungen erscheinen als **Eilmeldung**.
- Unter jeder Meldung erklärt „Warum?“ die Bewertung und welche Werte sie bewegt hat.
- Passende Gesetzesvorlagen rücken auf die Tagesordnung des Parlaments, wenn ihr Thema in den Nachrichten ist.
- **Optional: Sprachmodell** über einen OpenAI-kompatiblen Endpunkt (z. B. Ollama oder LM Studio im Heimnetz,
  oder ein Cloud-Anbieter). Admin-Menü → Einstellungen → *KI-Auswertung*: Endpunkt (z. B. `http://192.168.178.30:11434/v1`),
  Modell (z. B. `qwen2.5:7b`), bei Bedarf API-Schlüssel. Die Antwort wird streng geprüft; bei Fehlern oder
  Zeitüberschreitung gilt automatisch das Regelwerk. Unter *Meldungen → Nachrichten-Auswertung testen* lassen sich
  Regelwerk und Modell an einer Schlagzeile vergleichen. Es werden nur die öffentlichen Schlagzeilen und Anrisstexte
  übertragen, keine Spielerdaten.

**Spielerlebnis**
- Einführung, Glossar und Einsteiger-Modus · tägliche und wöchentliche Aufgaben mit XP und Level.
- **Ligen** mit Auf- und Abstieg · Ranglisten (Saison, Tag, Woche, Sharpe, Elo) · Saison-Rückblick · Ruhmeshalle.
- **Battles**: Herausforderung, Schnell-Battle per Warteschlange (oder gegen den Index-Bot), Revanche,
  Live-Kurve, Zuschauen · 4 Modi (Hauptdepot, Arena, Nur Long, 3 Aktien).
- **Turniere** im K.-o.-System (siehe unten) · **Clans mit eigenem Fonds** (siehe unten).
- **Rivalen**: computergesteuerte Mitspieler mit Charakter, die bei wenigen Spielern das Feld auffüllen (siehe unten).
- Ereigniskalender und Morgenbriefing · Posteingang mit Browser-Benachrichtigungen · E-Mail-Berichte (Opt-in).
- Spielerprofile, Freunde, Kommentare zu Aktien und Gesetzesvorlagen.
- Mobiles Layout, Tastaturbedienung, reduzierte Bewegung, **Hell- und Dunkelmodus** (oder nach Systemeinstellung).
- **Versionsnummer** im Menü, **Änderungsprotokoll** („Was ist neu?“ nach jedem Update) und automatisches Neuladen,
  wenn der Server eine neue Version bekommen hat.

👉 Konzept & Architektur: **[docs/KONZEPT.md](docs/KONZEPT.md)** · Schnittstellen: **[docs/API.md](docs/API.md)** ·
Expertenreview & Umsetzungsstand: **[docs/EXPERTENREVIEW.md](docs/EXPERTENREVIEW.md)**

### Clans & Fonds

- Clan gründen (Name 3–24 Zeichen, eindeutiges Kürzel aus 2–4 Großbuchstaben), offen oder nur auf Einladung;
  höchstens 12 Mitglieder (Admin-Menü „Clans & Fonds“). Beitreten, austreten; der Gründer kann Mitglieder entfernen.
  Geht der Gründer, übernimmt das älteste Mitglied. Pinnwand nur für Mitglieder.
- Clan-Rangliste: durchschnittliche Wertungsrendite der Mitglieder mit mindestens der Mindestzahl an Trades; Rang ab drei
  gewerteten Mitgliedern.
- **Clan-Fonds**: Der Gründer eröffnet ihn und verwaltet ihn als Fondsmanager. Im Orderticket wählt er dafür das Konto
  „Clan-Fonds“ (nur long, kein Margin). Spieler zahlen aus ihrem Hauptdepot zum aktuellen Anteilswert (NAV, Start 100) ein
  und lösen Anteile wieder ein, aber nur aus freiem Fondsguthaben; sonst muss der Manager erst verkaufen. Anteile zählen
  zum Depotwert und zur Saisonrendite, nicht aber zur Kaufkraft oder zum Margin. Optional gibt es eine jährliche
  Verwaltungsgebühr für den Manager und eine Obergrenze je Spieler. Zum Saisonende wird der Fonds aufgelöst und ausgezahlt.
  Geschäfte zwischen dem Fonds und einem eigenen Depot des Managers werden nicht gegeneinander ausgeführt und von der
  Börsenaufsicht geahndet.

### Turniere

- Die Spielleitung legt Turniere an (Admin-Menü → Steuerung: Name, 4/8/16 Spieler, Battle-Modus, Rundendauer,
  Anmeldeschluss). Optional legt das Spiel jede Woche automatisch ein Turnier an (Einstellungsgruppe „Turniere“).
- Anmelden und Abmelden ist bis zum Anmeldeschluss möglich. Danach wird nach Elo gesetzt und im K.-o.-System gespielt.
  Freilose gehen an die besten Setzplätze. Jede Paarung ist ein normales Battle und unter „Live zuschauen“ zu sehen.
- Bei Gleichstand entscheidet die höhere Rendite auf 4 Nachkommastellen, sonst der besser Gesetzte. Wer beim
  Rundenstart schon in einem anderen Battle spielt, verliert kampflos.
- Der Sieger bekommt XP, den Erfolg „Turniersieger“ und einen Eintrag in der Ruhmeshalle. Alle Teilnehmer erhalten
  in jeder Runde eine Nachricht im Posteingang.

## Installation auf dem Raspberry Pi (Docker)

Voraussetzung: Raspberry Pi 4/5 mit **64-bit** Raspberry Pi OS.

```bash
git clone https://github.com/db9979/wibosim.git ~/wibosim
```

```bash
cd ~/wibosim && ./scripts/deploy-pi.sh
```

Das Skript installiert Docker bei Bedarf, legt eine `.env` an, holt das fertige Image für arm64 von
`ghcr.io/db9979/wibosim` (oder baut lokal, falls es nicht erreichbar ist) und startet den Container. Danach:

- Spiel: **http://192.168.178.21:8086**
- Admin-Menü: **http://192.168.178.21:8086/admin**

### Admin einrichten

Beim ersten Start schreibt der Server einen **Einrichtungscode** ins Log:

```bash
docker compose logs wibosim | grep Einrichtungscode
```

Registriere dich im Spiel und gib den Code unter **Profil → Admin einrichten** ein. Alternativ einen festen Code
in der `.env` setzen (`ADMIN_SETUP_CODE=…`). Sobald es einen Admin gibt, ist die Einrichtung geschlossen.

**Nur mit Einladung:** Admin-Menü → Einstellungen → Spieler & Saison → „Registrierung nur mit Einladung“ (oder `INVITE_ONLY=true`).
Dann braucht jede Registrierung einen Einladungscode: den persönlichen Link eines Spielers (`/e/CODE`) oder einen Code aus
Admin-Menü → Spieler → Einladungscodes (einmalig oder für mehrere Registrierungen, widerrufbar). Der Einrichtungscode
funktioniert immer als Einladungscode – so lässt sich auch ein leerer Server im Einladungsmodus einrichten. Einladungen per
E-Mail gibt es nur mit eingerichtetem SMTP; gespeichert wird nur ein Prüfwert der Adresse, dessen Schlüssel in
`DATA_DIR/invite.key` liegt (oder per `INVITE_SECRET`). Bei Verlust dieser Datei gelten frühere Abmeldungen nicht mehr –
also mitsichern. `INVITES=off` schaltet die Funktion ganz ab.

**Fehlerberichte per E-Mail:** SMTP im Admin-Menü (oder `.env`) einrichten und unter „E-Mail → Fehlerberichte an“
bzw. `ADMIN_EMAIL` eine Adresse eintragen (leer = alle Admins mit hinterlegter E-Mail-Adresse). Ohne SMTP erscheinen
die Berichte nur im Admin-Menü unter **Fehlerberichte** (dort mit Screenshot, als erledigt markieren oder löschen).
Gespeichert wird in `DATA_DIR/bugreports/` (höchstens 200 Berichte); E-Mail-Adressen und Tokens werden vorher entfernt.

**E-Mail einrichten (Beispiel iCloud):** Admin-Menü → Einstellungen → E-Mail → Vorlage „iCloud“ (Server `smtp.mail.me.com`,
Port 587, Verschlüsselung STARTTLS). Benutzer = vollständige iCloud-Adresse, Passwort = **app-spezifisches Passwort**
(account.apple.com → Anmelden und Sicherheit → App-spezifische Passwörter), Absender leer lassen. Speichern, dann
„Testmail senden“ – schlägt sie fehl, erklärt das Admin-Menü die Ursache. Per `.env`: `SMTP_HOST`, `SMTP_PORT`,
`SMTP_TLS` (`auto`/`starttls`/`ssl`/`none`), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.

### Update, Rollback, Sicherung

Update von Hand (holt das neueste Image):

```bash
cd ~/wibosim && ./scripts/deploy-pi.sh
```

**Automatisches Update**: Jeder Push auf `main` baut bei GitHub ein neues Image. Mit

```bash
cd ~/wibosim && ./scripts/install-autoupdate.sh
```

holt der Pi alle 5 Minuten ein neues Image, spielt es aber erst im **Update-Fenster** ein (Standard 03:00–05:00 oder
wenn die Börse zu ist und kein Battle läuft; einstellbar im Admin-Menü unter Einstellungen → Datenpflege & Betrieb →
Update-Fenster, dort auch „Jetzt einspielen“ und „Zurücksetzen“). Spieler, die online sind, bekommen 5 Minuten vorher
einen Hinweis. Unmittelbar vor dem Neustart entsteht eine Sicherung; wird die neue Version nicht gesund, geht es
automatisch zurück auf die vorige (notfalls samt Spielstand), und die Spielleitung bekommt eine Ausfall-Meldung.
Dringende Versionen (`urgent: true` im Changelog-Eintrag) kommen sofort. Einzelheiten und Umstellung bestehender Pis:
[docs/BETRIEB.md](docs/BETRIEB.md#updates-fenster-sicherung-zurücksetzen). Protokoll: `autoupdate.log`.
Ausschalten: `./scripts/install-autoupdate.sh --remove`.
Ist mit `rollback.sh` eine feste Version gesetzt, pausiert das automatische Update, bis wieder `latest` gilt.
Während „Börse neu aufsetzen“ läuft (Simulation, Vorschau oder Übernahme), wird das Update verschoben, damit nichts abbricht.
Von Hand pausieren: `touch .autoupdate-pause` im Projektordner, fortsetzen mit `rm .autoupdate-pause`.
Das Admin-Menü zeigt die laufende Version und ob auf GitHub schon eine neuere liegt.

**Versionen**: Die Versionsnummer steht in `server/package.json`, das Änderungsprotokoll für Spieler in
`server/src/changelog.js` (neueste Version oben; ein Test prüft, dass beides zusammenpasst).

Zurück auf eine frühere Version (Tags `sha-…` stehen auf der Paketseite bei GitHub):

```bash
./scripts/rollback.sh --vorher          # Version vor dem letzten automatischen Update (fragt nach)
./scripts/rollback.sh sha-abc1234
```

Der Spielstand liegt als SQLite-Datenbank im Docker-Volume `wibosim-data`. Nach jedem Handelsschluss wird
eine Sicherung angelegt (7 Generationen, `/data/backups`). Zurückspielen:

```bash
./scripts/rollback.sh --restore wibosim-2026-12-03.db
```

Im Admin-Menü unter **Protokoll → Sicherungen** lässt sich jede Sicherung herunterladen und – nach Eintippen von
„WIEDERHERSTELLEN“ – im laufenden Betrieb wiederherstellen (der aktuelle Stand wird vorher selbst gesichert, alle Spieler
laden die Seite neu).

Zusätzlich kann jede tägliche Sicherung **außer Haus** kopiert werden (NAS oder USB-Stick, mit SHA-256-Prüfung und
Aufbewahrung); das Admin-Menü warnt bei wenig freiem Speicher und starkem Datenbankwachstum. Einrichtung und
Lasttest: [docs/BETRIEB.md](docs/BETRIEB.md).

### Börse neu aufsetzen (mit Vorgeschichte)

Admin-Menü → **Spielsteuerung → Neu aufsetzen**. Für einen frischen Start, der sich trotzdem wie eine Börse mit
Geschichte anfühlt:

1. Stimmung fürs Jahr wählen (Gemischt, Ruhiges Jahr, Boomjahr, Krisenjahr), „NEU AUFSETZEN“ eintippen,
   **Vorjahr simulieren**. Das Spiel läuft währenddessen normal weiter; pausiert wird erst beim Übernehmen für wenige Sekunden.
2. Die Engine rechnet in einem eigenen Thread auf einer temporären Datenbank die letzten zwölf Monate durch – die
   echten Handelstage mit Feiertagen bis gestern, mit Konjunktur, Zentralbank, Quartalszahlen, Dividenden,
   Hauptversammlungen, Börsengängen, Gesetzen und genau einer Parlamentswahl. Erdgas folgt den echten Jahreszeiten,
   alle Meldungen sind erfunden (keine RSS-Meldungen). Die ersten Tage laufen grob (12 Takte im Handel), die letzten
   fünf im Minutentakt. Der Fortschrittsbalken zeigt den simulierten Tag. Dauer: im Entwicklungscontainer rund 20 s,
   auf einem Raspberry Pi 4 etwa 1,5–2 Minuten.
3. **Vorschau**: Verlauf der vier Indizes, Kennzahlen (WIBO-10, Leitzins, Wahl, Gesetze, Quartalsberichte, Gewinner
   und Verlierer) und die wichtigsten Ereignisse. Dann **Übernehmen**, **Neu würfeln** oder **Verwerfen** (Wartung endet,
   nichts ändert sich). Eine Vorschau verfällt nach einer Stunde oder sobald ein neuer Handelstag begonnen hat.
4. **Übernehmen** legt zuerst die Sicherung `backups/wibosim-vor-neuaufsetzen-….db` an (eigene Rotation, die letzten
   drei bleiben), setzt die Depots zurück und lädt den neuen Spielstand. Alle Clients laden neu; in den Nachrichten
   steht der Rückblick „Das Börsenjahr …“.

**Bleibt erhalten:** Konten, Passwörter, Sitzungen, Admin-Rechte, Freunde, Erfahrungspunkte, Level, Erfolge, Clans
(Clan-Fonds werden vorher ausgezahlt), Einladungen, Rivalen, Spielerparteien, Analysten-Ruf, Ruhmeshalle, Kommentare,
Audit-Log und Journal früherer Saisons.
**Startet neu:** Depots mit Startkapital wie zum Saisonstart, Orders, Hebelprodukte, laufende Battles und das
Tippspiel. Es beginnt die **nächste Saison** (fortlaufende Nummer, damit Journal und Saisonzähler sauber bleiben) –
ohne Rückblick und Ligawertung für die abgebrochene Saison. Kurse, Unternehmen (inkl. Börsengänge),
Wirtschaft, Regierung, Gesetze, Indizes, Bilanz- und Ratinghistorie kommen aus der Simulation; Charts (1M bis Max)
haben damit ein Jahr echten Verlauf.

Läuft der Server mit der internen schnellen Uhr (nur Entwicklung), wird das Vorjahr trotzdem auf dem Echtzeit-Kalender gerechnet.

Ein alter Spielstand aus Phase 1/2 (`state.json`) wird beim ersten Start automatisch übernommen
(Spieler, Depots, Erfolge, Anmeldungen; Kurse starten neu).

> Hinweis: Das Image wird von GitHub Actions gebaut. Falls `docker compose pull` eine Anmeldung verlangt,
> das Paket `wibosim` auf GitHub unter *Packages → Package settings* auf **public** stellen
> oder einmalig `docker login ghcr.io` ausführen.

### HTTPS im Heimnetz (optional)

```bash
docker compose --profile https up -d
```

Startet Caddy mit lokal erzeugtem Zertifikat (`tls internal`) vor dem Spiel. In der `.env` dann
`WIBOSIM_BIND=127.0.0.1` (Port 8086 nur noch auf dem Pi selbst) und ggf. `WIBOSIM_HOST` sowie `ALLOWED_ORIGINS`
setzen. `TRUST_PROXY` setzt `docker-compose.yml` fest auf die Adresse von Caddy – ein altes `TRUST_PROXY=1` in der
`.env` wird überschrieben und kann weg. Anderer Proxy: `WIBOSIM_TRUST_PROXY` (Adresse/Netz des Proxys, `loopback`
oder – nur mit `WIBOSIM_BIND=127.0.0.1` – eine Hop-Zahl); leer = niemandem vertrauen. Details: [docs/BETRIEB.md](docs/BETRIEB.md#hinter-einem-proxy-trust_proxy).

Gegen Überlastung nimmt der Server höchstens `WS_MAX_PER_IP` (Standard 50) WebSocket-Verbindungen je Adresse,
`WS_MAX_TOTAL` (Standard 400) insgesamt und ohne Anmeldung `WS_MAX_ANON` (Standard 100, je Adresse
`WS_MAX_ANON_PER_IP` = 20) an; nicht angemeldete Verbindungen schließt er nach `WS_ANON_IDLE_MS` (10 Minuten). Als
Adresse zählt der Absender der Verbindung – `X-Forwarded-For` nur, wenn er ein mit `TRUST_PROXY` eingetragener Proxy
ist. **`TRUST_PROXY=true` hebelt alle Grenzen je Adresse aus**, sobald der Port direkt erreichbar ist.

`/metrics` und `/api/players/online` antworten nur aus dem Container selbst oder mit `OPS_TOKEN`
(Kopfzeile `x-ops-token` oder `Authorization: Bearer …`).

## Zeit

Gespielt wird seit 0.88 nur noch in **Echtzeit**: echte Börsenzeiten Mo–Fr 9:00–17:35, echtes Tempo der Wirtschaft –
Spieljahr 252 Handelstage, Quartal 63, Zentralbank alle 30 Tage, Saison drei Monate (91 Tage). Einen Zeitmodus zum
Umschalten gibt es nicht mehr; das Admin-Menü zeigt den Spielkalender nur zur Information.

Eine Welt aus dem früheren Hybrid- oder Turbo-Betrieb wird beim ersten Start **einmalig** umgestellt
(`server/src/game/timemigrate.js`): Termine, die in Quartalen oder Spieljahren vereinbart sind (nächste
Quartalszahlen, Absicherungen, Anleihen), werden im Verhältnis der Quartalslängen gestreckt, laufende Projektstufen
behalten ihren angekündigten Termin. Das Saisonende bleibt, erst die nächste Saison dauert 91 Tage. Die Umstellung
steht im Server-Log und im Admin-Protokoll.

Für Tests und Messläufe gibt es intern eine schnelle Uhr (`TIME_MODE=turbo|hybrid`, `DAY_MS`). Sie gilt nur mit
`NODE_ENV=test` oder `WIBO_DEV_CLOCK=1`; im Betrieb wird `TIME_MODE` ignoriert (mit Hinweis im Log).

Nach Börsenschluss handelt ein Market Maker bis 22 Uhr (Abendhandel) und am Wochenende von 10 bis 18 Uhr. `EVENING=off` schaltet Abend- und
Wochenendhandel ab; Zeiten, Spread und Ordergröße stehen im Admin-Menü in der Gruppe „Abend & Wochenende“.

## Lokale Entwicklung (ohne Docker)

```bash
cd server && npm install && WIBO_DEV_CLOCK=1 TIME_MODE=turbo npm run dev   # schnelle Uhr nur zum Entwickeln
```

Tests (Orderbuch, Auktionen, Kalender, Margin, Orders, Dividenden, Neustart, Battles, Aufsicht, Parlament, Saison, Gateway, Clans & Fonds, Turniere):

```bash
cd server && npm test
```

Balancing-Simulation (40 Handelstage mit der schnellen Test-Uhr, ohne Netzwerk):

```bash
cd server && npm run sim -- 40
```

## Rivalen (computergesteuerte Mitspieler)

Damit auch mit wenigen Spielern etwas los ist, füllen bis zu acht Rivalen das Feld auf. Jeder hat ein echtes Konto
(Kennzeichen „KI“, nicht anmeldbar) mit demselben Startkapital, handelt über dasselbe Orderbuch und unterliegt denselben
Regeln (Gebühren, Margin, Börsenaufsicht). Rivalen sehen nur öffentliche Informationen – Kurse, Nachrichten samt Auswertung,
veröffentlichte Konjunkturdaten, Analystenziele, Gesetzgebung –, nie den inneren Wert.

| Rivale | Charakter | Spielweise |
|---|---|---|
| Max Momentum | Der Zocker | folgt Trends, konzentriert, auch Leerverkäufe |
| Doris Dividende | Die Vorsichtige | Dividendenwerte, Anleihen, etwas Gold, keine Shorts |
| Nina Newsflash | Die Nachrichtenhändlerin | handelt Eilmeldungen sofort, hält nur kurz |
| Kurt Kontra | Der Querdenker | kauft Panik, hält gegen Euphorie |
| Stefan Strippe | Der Strippenzieher | gründet eine Partei, Vorlagen, Lobby; handelt die Gesetzgebung |
| Rita Rohstoff | Die Makro-Strategin | Anleihen, Gold, Öl, Gas, Dollar nach Konjunktur und Nachrichtenlage |
| Viktor Value | Der Bewerter | Kurs gegen Analystenziel |
| Ingrid Index | Die Gelassene | breit gestreut, gelegentlich rebalancieren |

Rivalen treten Parteien bei, wählen, stimmen über Vorlagen ab (nach eigenem Depot oder Haltung), zeichnen mit, nehmen
Battle-Einladungen an, fordern online-Spieler gelegentlich heraus (höchstens alle 12 Stunden je Spieler), springen in
der Schnell-Battle-Warteschlange statt des Index-Bots ein, melden sich zu Turnieren an (höchstens das halbe Feld) und
kommentieren selten im eigenen Ton.

Admin-Menü → Einstellungen → **Rivalen**: an/aus, *Auffüllen bis Teilnehmerzahl* (Menschen der letzten 7 Tage +
Rivalen, Standard 8), Mindest- und Höchstzahl, *in den Ligen mitspielen* (Standard aus: „außer Konkurrenz“ – sie stehen
in den Ranglisten, nehmen aber keinen Rang, keinen Ligaplatz und keinen Saison-Podestplatz weg), Politik, Battles,
Kommentare und Aktivität. Nicht benötigte Rivalen pausieren. Unter Spielsteuerung steht eine Übersicht; ein gelöschter
Rivale wird nicht neu angelegt, bis man ihn wieder zulässt. Per `.env`: `RIVALS=off`, `RIVALS_TARGET`, `RIVALS_MIN`, `RIVALS_MAX`.

**Mit Sprachmodell (optional).** Ist unter „KI-Auswertung“ ein OpenAI-kompatibler Endpunkt eingerichtet, nutzen die
Rivalen ihn zusätzlich – gehandelt wird aber weiter nach Regeln (schnell, testbar, fair):
1. *Kommentare*: Reaktionen auf Eilmeldungen und eigene Trades sowie Battle-Sprüche frei im Ton des Charakters.
2. *Lagebild*: Alle 30–60 Minuten (`rivalsLlmViewMin`) bekommt jeder Rivale eine Zusammenfassung der öffentlichen Lage
   (Index, Branchen, Anlagen, veröffentlichte Konjunktur, Nachrichten der letzten 24 h, Gesetzgebung, eigenes Depot) und
   legt eine Einschätzung je Branche/Anlage fest. Die Regeln gewichten danach, bauen keine Positionen gegen die eigene
   Einschätzung auf und eröffnen bei klarer Überzeugung eigene Positionen. Das Lagebild steht im Profil.
3. *Politik*: Abstimmungsentscheidung mit Begründung als Debattenbeitrag.

Schutz: Stundenbudget (`rivalsLlmPerHour`, Standard 60; Lagebilder haben Vorrang vor Politik und Kommentaren), höchstens
zwei gleichzeitige Anfragen, jede Antwort wird streng geprüft (nur bekannte Branchen/Anlagen, Zahlen begrenzt, Texte ohne
Links und HTML, gekürzt). Fällt das Modell aus, spielen die Rivalen nach Regeln weiter. Status, Budget und die letzten
Gedanken stehen im Admin-Menü unter Spielsteuerung → Rivalen.

## KI-Agenten anbinden (MCP)

WiBoSim bietet unter `/mcp` eine MCP-Schnittstelle (Model Context Protocol, Streamable HTTP). Damit kann ein KI-Agent
wie Claude Code für dich Kurse, Depot, Nachrichten und Termine lesen und – wenn du es erlaubst – Orders platzieren.
Es gelten exakt dieselben Spielregeln wie im Browser.

1. Im Spiel **Profil & Einstellungen → KI-Agenten (MCP)** öffnen, einen Namen vergeben und den Umfang wählen
   („Nur lesen“ oder „Lesen + Handeln“), dann **Schlüssel erzeugen**. Der Schlüssel (`wbs_…`) wird nur einmal angezeigt.
2. Den angezeigten Befehl im Terminal ausführen (der Dialog setzt Adresse und Schlüssel schon ein):

   ```bash
   claude mcp add --transport http --scope user wibosim https://dein-server/mcp --header "Authorization: Bearer <DEIN-SCHLÜSSEL>"
   ```

   Andere MCP-Clients bekommen im Dialog einen JSON-Schnipsel (`type: "http"`, `url`, `headers`).
3. Schlüssel lassen sich dort jederzeit widerrufen (höchstens 5 je Spieler). Wer per Agent handelt, trägt in der
   Rangliste das Kennzeichen „Agent“.

Für Betreiber (auch im Admin-Menü unter *Einstellungen → Aufsicht & Sicherheit*): `MCP=off` schaltet die Schnittstelle
ab, `MCP_TRADE=off` erlaubt nur Lesen, `MCP_RATE_LIMIT` (Standard 60) und `MCP_ORDER_LIMIT` (Standard 10) begrenzen
Aufrufe bzw. Orders je Schlüssel und Minute, `MCP_ORIGINS` gibt Browser-Origins für CORS frei (Standard: keine – Programme
und Kommandozeile brauchen das nicht). Übersicht und Widerruf aller Schlüssel unter *Bot-Erkennung & Agenten*;
Details in [docs/API.md](docs/API.md#ki-agenten-mcp).

## Energiedaten (Strom & Gas)

Echte, öffentliche Energiedaten aus Deutschland bestimmen sanft die **Energielage Wiboriens** (Nachrichten → Energie).
Im Spiel treten nur erfundene Institutionen auf (Netzagentur Wiborien); die Quellen stehen im Handbuch (Kapitel Energie).

| Quelle | Inhalt | Abruf | Lizenz |
|---|---|---|---|
| SMARD (Bundesnetzagentur), `https://www.smard.de/app/chart_data/{filter}/DE/…` | Netzlast `410`, Day-Ahead-Preis DE/LU `4169`, Erzeugung: Wind an Land `4067`, Wind auf See `1225`, Photovoltaik `4068`, Biomasse `4066`, Wasserkraft `1226`, sonstige Erneuerbare `1228`, Erdgas `4071`, Braunkohle `1223`, Steinkohle `4069`, sonstige Konventionelle `1227`, Pumpspeicher `4070` | Stundenwerte der letzten zwei Wochen, Tageswerte der Vorjahre (einmal geladen, dann in SQLite) | CC BY 4.0 |
| Bundesnetzagentur / Trading Hub Europe, CSV-Export `id=870330` | Gasverbrauch Deutschland je Kalenderwoche (GWh/Tag) mit Vorjahren | stündlich | Datenlizenz Deutschland – Namensnennung – 2.0 |
| Bundesnetzagentur, CSV-Export `id=870304` | Füllstand der Gasspeicher (%) je Gasjahr | stündlich | Datenlizenz Deutschland – Namensnennung – 2.0 |
| optional AGSI+ (GIE), nur mit `GIE_API_KEY` | Speicherfüllstand inkl. fünf Vorjahre | stündlich | AGSI-Nutzungsbedingungen |

**Normal** = dieselben Kalendertage (Strom, Median über `historyYears` Jahre, Standard 3) bzw. Kalenderwochen (Gas,
Mittel der Vorjahre) früherer Jahre; Speicher gegenüber dem Vorjahr. Aus den Abweichungen (Preis, Gasverbrauch, Last,
Ökostrom-Anteil, Speicher – jede gedeckelt, veraltete Daten blenden aus) entsteht der **Energieindex** (100 = üblich).
Er wirkt über die Bewertung (Ursache „Energielage (Strom & Gas)“): je Aktie höchstens ±5 % (spürbar; leicht ½, stark ×1,6,
hart 8 %), Erdgas ±10 % (hart 12 %), angenähert mit höchstens 2 % je Handelstag und nur im fortlaufenden Handel – die
Kurse entstehen weiter im Orderbuch innerhalb der Korridore. Dazu Energiekosten der Bevölkerung und, gedrosselt
(Standard alle 12 Stunden, je Art seltener), Meldungen der Netzagentur Wiborien.

Robust: Zeitlimit 15 s je Anfrage, höchstens 1 MB, jede Quelle einzeln abgesichert; bei Fehlern bleibt der letzte gute
Stand (auch über Neustarts), ohne Daten wirkt der Index neutral. Die Vorgeschichte ruft nichts ab.
Einstellungen und Status im Admin-Menü unter *Einstellungen → Energiedaten* (an/aus, Stärke, Intervall, Quellen,
„Jetzt abrufen“). Umgebung: `ENERGY=off`, `ENERGY_STRENGTH=leicht|spuerbar|stark`, `GIE_API_KEY` (nur in der `.env`,
nie im Repo); für Tests `SMARD_BASE`, `BNETZA_BASE`, `AGSI_BASE`. Benötigte Hosts: `www.smard.de`,
`www.bundesnetzagentur.de`, optional `agsi.gie.eu`.

## Taby auf dem Mac anbinden (Erinnerungen, Notizen, Animationen)

Taby ist eine Mac-App mit lokalem MCP-Server. WiBoSim kann
von einem Browser aus Kursalarme und Termine als Erinnerung, ein Börsentagebuch als Notiz und Animationen bei
ausgeführten Orders, Knock-outs und Rangaufstiegen an Taby schicken. Weil Taby Anfragen aus dem Browser (mit
Origin-Header) ablehnt, läuft dazwischen die kleine Brücke `taby-bridge.py` (Python 3, nur Standardbibliothek).

1. Brücke laden: `curl -fsSLO https://dein-server/tools/taby-bridge.py`
2. Taby-Token einmalig in den Schlüsselbund legen (Eingabe verdeckt):
   `security add-generic-password -U -s wibosim-taby -a taby -w`
   (alternativ für einen Versuch: Umgebungsvariable `TABY_TOKEN`)
3. Starten: `python3 taby-bridge.py` – die Brücke lauscht nur auf `127.0.0.1:43128` und zeigt einen **Kopplungscode**.
   Läuft das Spiel unter einer anderen Adresse als den Standards (`https://wibosim.metaluna9.i234.me`,
   `http://192.168.178.21:8080`): `--allow-origin https://deine-adresse` (oder `WIBOSIM_TABY_ORIGINS`, kommagetrennt).
4. Im Spiel **Profil & Einstellungen → Taby (Mac)**: Kopplungscode eintragen, „Verbindung testen“, Funktionen wählen.
   Die Einstellungen liegen nur im Browser dieses Geräts; das Token sieht das Spiel nie.
5. Optional Autostart: `python3 taby-bridge.py --print-launchagent > ~/Library/LaunchAgents/de.wibosim.taby-bridge.plist`
   und `launchctl load ~/Library/LaunchAgents/de.wibosim.taby-bridge.plist` (Protokoll unter `~/Library/Logs/`).

Die Brücke reicht nur `initialize`, `ping`, `tools/list` (gefiltert) und `tools/call` für diese Werkzeuge durch:
`reminders_create`, `schedule_create`, `notes_create`, `tasks_create`, `animations_list`, `animations_play`,
`device_status`, `time_context`, `agenda_query` – Löschen, Blockieren oder Fokus-Steuerung sind gesperrt. Dazu
CORS nur für freigegebene Seiten (inkl. Private Network Access), Kopplungscode im Header `X-Wibo-Pair`, höchstens
30 Werkzeug-Aufrufe pro Minute, 64 KB je Anfrage. `GET /status` zeigt, ob Taby erreichbar ist; `--new-pair` erzeugt
einen neuen Code (gespeichert in `~/.config/wibosim-taby/pair`, Rechte 600), `--help` listet alle Optionen.

**Browser:** Chrome, Edge und Firefox erlauben einer https-Seite den Zugriff auf `http://127.0.0.1` (Chrome fragt
ggf. nach „Geräten im lokalen Netzwerk“). Safari blockiert das als unsicheren Inhalt; dort WiBoSim über die
http-Adresse im Heimnetz öffnen oder einen anderen Browser nutzen. Tests der Brücke: `python3 -m unittest discover -s server/test/taby`
(laufen auch in `npm test`, sofern python3 vorhanden ist).

## Konfiguration

Alle Werte lassen sich per `.env` (siehe [.env.example](.env.example)) **oder zur Laufzeit im Admin-Menü** ändern
(gruppiert, mit Einheiten und Grenzen; jede Änderung landet im Audit-Log): Handelszeiten, Markt
(Korridore, Nachrichtenwirkung, Fehlbewertung), Gebühren und Order-Limits, Leerverkauf/Margin/Leihe, Börsenaufsicht,
Politik (Quorum, Spielergewicht, verdeckte Phase), Saison/Ligen/Battles, Clans & Fonds, Turniere, Rivalen, Börsengänge, Nachrichtenquellen und SMTP.

Monitoring: `GET /api/health` (503, wenn der Spieltakt hängt) und `GET /metrics` (Prometheus).

## Projektstruktur

```
server/src/
  index.js          HTTP/REST, WebSocket-Gateway, Spieltakt, Metriken
  game.js           Spielkern: Handelstag, Persistenz, Ansichten, Admin
  assets.js         Anleihen, Zinskurve, Rohstoffe, Devisen, WiboCoin
  ipo.js            Börsengänge (Zeichnung, Preisfindung, Zuteilung, Erstnotiz)
  corporate.js      Kapitalerhöhung, Rückkauf, Übernahme, Studien
  government.js     Parteien, Wahlen, Koalition, Ministerien, Lobbyregister, Staatshaushalt
  scenarios.js      Szenario-Saisons
  calendar.js       Börsenkalender & Spieluhr (Feiertage, Sommerzeit, Zeitmodi)
  orderbook.js      Matching-Engine, Auktionen
  exchange.js       Orderannahme, Abrechnung, Korridore, bedingte Orders, Margin, Wertpapierleihe
  economy.js        Makro, Zentralbank, Preisprozess, Nachrichtenwirkung
  fundamentals.js   Bewertung, Quartalszahlen, Dividenden, Analysten
  world.js          Unternehmen, Sektoren, Makromodell, Zentralbankrat, Gesetzesvorlagen
  politics.js       Gesetzgebungsverfahren im Parlament von Wiborien
  regulator.js      Börsenaufsicht
  battles.js        Battles, Warteschlange, Index-Bot
  rivals.js         Rivalen: computergesteuerte Mitspieler mit Charakter
  clubs.js          Clans, Clan-Fonds (NAV, Ein-/Auszahlung, Gebühr, Liquidation)
  tournaments.js    Turniere im K.-o.-System (Setzliste, Freilose, Ruhmeshalle)
  progress.js       Aufgaben, XP, Ligen, Ranglisten, Saison-Rückblick
  social.js         Posteingang, Freunde, Profile, Kommentare
  store.js          SQLite (einzige Wahrheit), Sicherungen
  auth.js           Passwörter, Sitzungen
  news.js           RSS-Abruf (gestaffelt), Feed-Prüfung, simulierte Meldungen
  feeds.js          Katalog der RSS-Feeds (Kategorie, Gewicht, Empfehlung)
  newsbudget.js     Wirkungsbudget: Geschichten bündeln, Sättigung je Thema/Branche
  newsanalysis.js   Auswertung von Meldungen (Regelwerk, optional Sprachmodell)
  version.js        Version, Build, Update-Prüfung · changelog.js  Änderungsprotokoll für Spieler
  causes.js         „Warum bewegt sich der Kurs?“ – Ursachen der Bewertungsänderungen
  population.js     Bevölkerung: Stimmung der Gruppen, Konsumklima, Proteste, Bürgerstimmen
  energydata.js     Energiedaten abrufen (SMARD, Gasverbrauch, Gasspeicher), Normal aus Vorjahren
  energy.js         Energieindex Wiborien: Wirkung auf Bewertung, Erdgas, Bevölkerung, Meldungen
  botguard.js       Bot-Erkennung (Signale, Punkte, Menschen-Bestätigung)
  bugreport.js      Fehlerberichte (Speicherung, Schwärzung, E-Mail an Admins)
  bots.js, accounts.js, achievements.js, mailer.js, reports.js, settings.js, migrate.js
server/public/      Browser-Client und Admin-Menü (tools/taby-bridge.py: Brücke zur Mac-App Taby)
server/test/taby/   Tests der Taby-Brücke (Python, gegen eine Taby-Nachbildung)
server/scripts/     Balancing-Simulation
scripts/            deploy-pi.sh, rollback.sh, auto-update.sh, install-autoupdate.sh, lib-update.sh
.github/workflows/  CI: Tests + Multi-Arch-Image
Dockerfile, docker-compose.yml, Caddyfile
```

Alle Unternehmen und Institutionen im Spiel sind frei erfunden. Kein echtes Geld, keine Anlageberatung.

## Unterstützen

WiBoSim ist kostenlos und werbefrei. Wer das Projekt unterstützen möchte, kann einen Kaffee spendieren:

[![Buy me a coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-support-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/zquu1xu570)
