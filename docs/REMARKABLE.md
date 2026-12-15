# reMarkable: Morgenausgabe und Wochenplan als PDF

Spieler koppeln ihr reMarkable (Hauptziel: **Paper Pro Move**, 7,3″ Farb-E-Ink, 954 × 1696 Pixel bei 264 ppi; lesbar
auch auf reMarkable 2 und Paper Pro) über die reMarkable-Cloud. Jeden Handelstag morgens liegt der **Wiborische Kurier**
im Ordner „WiBoSim“ auf dem Gerät, montags zusätzlich der **Wochenplan** mit Notizfeldern. Termine fürs Handy gibt es
weiterhin über das Kalender-Abo (iCal, `docs/API.md` → „Kalender-Abo“) – der Move kann über die Cloud keine Kalender
abonnieren, dafür ist der Wochenplan da.

## Aufbau

| Teil | Datei | Aufgabe |
|---|---|---|
| Verschlüsselung | `server/src/secretbox.js` | AES-256-GCM, Schlüssel aus `WIBOSIM_SECRET_KEY`, je Zweck eigener Unterschlüssel (HKDF), Spieler-ID als AAD |
| Cloud-Anbindung | `server/src/remarkable/rmapi.js` | Einmalcode → Geräte-Token (eigener HTTP-Aufruf), Aufruf von rmapi mit Zeitlimit in privatem Ordner, Fehlerarten |
| Inhalt | `server/src/remarkable/kurier.js` | Modelle von Kurier und Wochenplan aus vorhandenen Daten (Schlussglocke, Szenenbilder, Depot, Merkliste, Kursursachen, Termine, Coach, Konjunktur, Battles) |
| Satz | `server/src/remarkable/pdf.js` | PDF mit pdfkit: Spalten, Inter aus `src/eink/fonts`, echte Schrift (durchsuchbar), Lesezeichen, Seitenzahlen |
| Bilder | `server/src/eink/sceneart.js` `sceneJpeg`, `scenejob.js`, `colorjob.js` | Szenenbilder im Worker (resvg wie beim Infomonitor), in Farbe als JPEG, Tonwerte für E-Ink, Zwischenspeicher im Speicher und unter `DATA_DIR/papier-bilder` |
| Dienst | `server/src/remarkable/service.js` | Tabelle `remarkable`, Zeitplan, Warteschlange, Drosselung, Posteingang, Admin- und Diagnosezahlen |
| HTTP | `server/src/routes/remarkable.js` | `/api/remarkable…`, `/rm/vorschau/<schlüssel>.pdf`, `/api/admin/remarkable` |
| Oberfläche | `server/public/js/remarkable.js`, `adminremarkable.js` | Profil → Selten gebraucht → „reMarkable koppeln“; Admin → Betrieb → Karte „reMarkable“ |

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
2. `put --force "<Name>.pdf" /WiBoSim` – Namen `Wiborischer Kurier JJJJ-MM-TT`, `Wochenplan JJJJ-KWnn`
3. `-json ls /WiBoSim` und `rm` für die ältesten eigenen Ausgaben über „Aufbewahren“ hinaus (Vorgabe 7; nur Dokumente
   mit genau diesem Namensmuster – andere Dateien im Ordner bleiben)

Danach wird der Ordner gelöscht, auch bei Fehlern und Zeitüberschreitung. Ordner eines abgestürzten Laufs (älter als
eine Stunde, eigener Benutzer, Muster `wibo-rm-xxxxxx`) räumt der nächste Start weg.

**Warteschlange:** höchstens ein rmapi-Auftrag zugleich im ganzen Server, je Spieler und Art höchstens einer, 30 s
Abstand zwischen zwei Aufträgen desselben Spielers. Fehler (Cloud nicht erreichbar, Zeitlimit, Ablehnung): neuer Versuch
nach 2, 10 und 30 Minuten, danach aufgegeben (der Termin gilt als erledigt). **Kopplung abgelaufen** (rmapi leert bei 401
selbst das Geräte-Token, „missing token“) oder Schlüssel gewechselt: Zustand „abgelaufen“, alle Aufträge des Spielers
gestrichen, einmal eine Meldung im Posteingang (Art `info`). Kein Fehler dieses Teils erreicht das Spiel – Zeitplan und
Warteschlange fangen alles ab.

**Zeitplan** (jede Minute, Uhrzeit in der Zeitzone der Börse = Spielzeit, Echtzeit): Morgenausgabe an Handelstagen zur
gewählten Zeit (Vorgabe: 30 Minuten vor der Eröffnung, also 08:30), Wochenplan montags (Vorgabe 07:00). Verpasst (Server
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
- Laufzeit: Ein PDF entsteht in etwa 0,3–0,6 s auf einem Laptop (Pi: grob das Drei- bis Vierfache) im Hauptprozess;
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
- Tests: `server/src/remarkable.test.js` mit dem Ersatzprogramm `server/test/fake-rmapi.mjs` (protokolliert Aufrufe
  ohne Token, simuliert Cloud, abgelaufene Kopplung, Netzfehler, Zeitüberschreitung) und einem nachgebauten
  Anmeldedienst – ohne Konto und ohne Netz zu reMarkable.
