# reMarkable: Morgenausgabe, Wochenplan und weitere Unterlagen

Spieler koppeln ihr reMarkable (Hauptziel: **Paper Pro Move**, 7,3″ Farb-E-Ink, 954 × 1696 Pixel bei 264 ppi; lesbar
auch auf reMarkable 2 und Paper Pro) über die reMarkable-Cloud. Jeden Handelstag morgens liegt der **Wiborische Kurier**
im Ordner „WiBoSim“ auf dem Gerät, montags zusätzlich der **Wochenplan** mit Notizfeldern. Termine fürs Handy gibt es
weiterhin über das Kalender-Abo (iCal, `docs/API.md` → „Kalender-Abo“) – der Move kann über die Cloud keine Kalender
abonnieren, dafür ist der Wochenplan da.

Dazu kommen (Schritt 2) weitere Unterlagen in derselben Bauweise – gleiche Typografie, Gerätewahl, Vorschau im Browser,
Warteschlange, je Art ein- und ausschaltbar, Aufräumen je Art:

| Unterlage | Wann | Vorgabe | Name auf dem Gerät |
|---|---|---|---|
| Abendbericht | Handelstage, 30 min nach Handelsschluss (18:00) | aus | `Abendbericht JJJJ-MM-TT` |
| Wochenbericht | samstags 09:00 | an | `Wochenbericht JJJJ-KWnn` |
| Analystenmappe | Knopf „Auf reMarkable senden“ auf der Wertpapier-Seite; automatisch für Depotwerte am Vortag der Quartalszahlen | Automatik aus | `Analystenmappe SYM JJJJ-MM-TT` |
| Börsenprospekt | neuer Börsengang in der Zeichnungsfrist: für alle, die es einschalten, sonst wenn die Aktie auf der Merkliste steht | aus (Merkliste immer) | `Börsenprospekt SYM JJJJ-MM-TT` |
| HV-Einladung | offene Hauptversammlung einer Aktie im Depot | an | `HV-Einladung SYM JJJJ-MM-TT` |
| Vorstandsmappe | nach dem Quartalsbericht der eigenen Spielerfirma (wahlweise auch Monats-Zwischenstand) | aus | `Vorstandsmappe SYM JJJJ-MM-TT` |
| Handbuch (EPUB) | Knopf „Handbuch senden“ | – | `WiBoSim Handbuch` (ersetzt die vorige Fassung) |

Inhalte:

- **Abendbericht:** Tagesbilanz des Depots (Wert, Tagesveränderung, Balken je Wert, Gewinner und Verlierer), Orders des
  Tages, WIBO-10 und Branchen (Balken), wichtigste Kursursachen (`marketwhy`, eigene Werte zuerst), Termine des nächsten
  Handelstags, Notizlinien.
- **Wochenbericht:** Woche gegen den Index (Linien Depot/WIBO-10 seit Wochenstart und über 20 Handelstage), Werte im Depot
  (Balken), Rangliste der Woche, beste und schlechteste Entscheidungen (geschlossene Trades, `tradejournal.js`),
  Lernimpuls aus der Trade-Auswertung bzw. vom Coach, Vorsätze.
- **Analystenmappe:** Firmenporträt, Geschäftsmodell, Produkte, Geschichte, Chancen und Risiken, Kursverlauf (Linien
  Aktie/Index/Branche, auf 100 gesetzt) mit Zeiträumen, Bilanzverlauf (Quartale, Geschäftsjahr), Kennzahlen,
  Analystenstimmen (fiktive Häuser), Fazit, Wettbewerber, Chronik und Meldungen (nur Spielinhalte). Auf jeder Seite ein
  breiter **Notizrand** rechts (Move 32 %, große Geräte 30 % der Satzbreite) mit Linien.
- **Börsenprospekt:** Angebot (Spanne, Aktien, Streubesitz, Volumen, Zeichnungsfrist), Geschäftsmodell, Geschichte,
  Mittelverwendung, Chancen und Risiken, „So zeichnest du“.
- **HV-Einladung:** Anschreiben, Tagesordnung mit Empfehlungen (Stimmrechtsberatung, Aktionärsvereinigung,
  Markterwartung), Stimmzettel zum Ankreuzen, Ablauf.
- **Vorstandsmappe:** Zahlen des letzten Berichts, Ergebnis je Quartal, Bilanz, Gewinnbrücke mit Brief des Vorstands,
  Kasse, Termine und offene Aufgaben, Gründergruppe, letzte Beschlüsse, Notizen. „Vertraulich“: nur für Beteiligte.
- **Handbuch:** EPUB 3 aus den vorhandenen Hilfetexten (`helptext.js`), Handbuchkapiteln (`handbook.js`) und dem Glossar
  (`public/js/glossary.js` und Fachbegriffe), mit Inhaltsverzeichnis (`nav.xhtml`, dazu `toc.ncx`), Titelseite und
  Glossar von A bis Z. Das ZIP schreibt `epub.js` selbst (`zlib`, keine neue Abhängigkeit): `mimetype` als erster
  Eintrag unkomprimiert, `META-INF/container.xml`, `OEBPS/content.opf` (stabile `urn:uuid` je Version), XHTML
  wohlgeformt (erlaubt: `b i em strong code kbd sub sup small`). Etwa 170 KB.

Diagramme sind Vektorgrafik (pdfkit): farbige Linien mit Strichmustern (Depot durchgezogen, Index gestrichelt, Branche
gepunktet), Balken grün/rot – auf dem reMarkable 2 in Grautönen. Satz je Gerät: Move eine Spalte, Paper Pro und
reMarkable 2 zwei Spalten (Analystenmappe überall eine Spalte plus Notizrand).

**Tagesgrenze:** höchstens 6 Sendungen je Spieler und Tag (Admin-Einstellung `remarkableDailyMax`, 1–50, bzw.
`REMARKABLE_DAILY_MAX`; der Spieler kann weniger wählen). Es zählt jeder eingereihte Auftrag aller Arten – auch die
Analystenmappe und das Handbuch auf Knopfdruck (darüber `429`) –, nur der Testversand nicht. Eine geplante Ausgabe über
der Grenze wird für diesen Termin ausgelassen. Zähler je Spieler im Datensatz (`daily {day, n}`), Tag in der Zeitzone
der Börse.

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
| Handbuch | `server/src/remarkable/epub.js` | EPUB 3 aus Hilfe, Handbuch und Glossar; ZIP ohne Abhängigkeit |
| Bilder | `server/src/eink/sceneart.js` `sceneJpeg`, `scenejob.js`, `colorjob.js` | Szenenbilder im Worker (resvg wie beim Infomonitor), in Farbe als JPEG, Tonwerte für E-Ink, Zwischenspeicher im Speicher und unter `DATA_DIR/papier-bilder` |
| Dienst | `server/src/remarkable/service.js` | Tabelle `remarkable`, Zeitplan, Warteschlange, Drosselung, Posteingang, Admin- und Diagnosezahlen |
| HTTP | `server/src/routes/remarkable.js` | `/api/remarkable…`, `/rm/vorschau/<schlüssel>.pdf\|.epub`, `/api/admin/remarkable` |
| Oberfläche | `server/public/js/remarkable.js`, `adminremarkable.js` | Profil → Selten gebraucht → „reMarkable koppeln“ (alle Arten, Tagesgrenze, Vorschau-Auswahl, „Handbuch senden“); Wertpapier-Seite → „Auf reMarkable senden“; Admin → Betrieb → Karte „reMarkable“ |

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

1. `mkdir /WiBoSim` (existiert schon: in Ordnung)
2. `put --force "<Name>.pdf" /WiBoSim` – Namen `Wiborischer Kurier JJJJ-MM-TT`, `Wochenplan JJJJ-KWnn` und die Namen
   der weiteren Unterlagen (Tabelle oben); das Handbuch als `WiBoSim Handbuch.epub`
3. `-json ls /WiBoSim` und `rm` für die ältesten eigenen Ausgaben **dieser Art** über „Aufbewahren“ hinaus (Vorgabe 7;
   sortiert nach dem Datumsstempel am Namensende, Mappen aller Aktien zusammen; nur Dokumente mit genau dem
   Namensmuster der Art – andere Dateien im Ordner bleiben)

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
- Tests: `server/src/remarkable.test.js` und `server/src/remarkable2.test.js` (alle Unterlagen auf allen Geräten,
  Worker, EPUB-Aufbau, Einstellungen, Tagesgrenze, Auslöser Börsengang/HV/Quartalszahlen/Firmenbericht, Aufräumen) mit dem Ersatzprogramm `server/test/fake-rmapi.mjs` (protokolliert Aufrufe
  ohne Token, simuliert Cloud, abgelaufene Kopplung, Netzfehler, Zeitüberschreitung) und einem nachgebauten
  Anmeldedienst – ohne Konto und ohne Netz zu reMarkable.
