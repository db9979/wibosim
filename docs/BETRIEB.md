# Betrieb: Proxy und Grenzen, Updates im Update-Fenster, WiBoSim als App und Push, Test-Instanz, Sicherung außer Haus, Speicherwarnungen, Wiederherstellungsprobe, Ausfall-Meldungen, Mehrfachkonten, Smoketest, Lasttest, Zwischenkurse

## Sicherung außer Haus (NAS oder USB-Stick)

Nach jedem Handelsschluss legt der Server eine Sicherung im Datenverzeichnis an (`/data/backups`, sieben
Generationen). Die liegt auf derselben SD-Karte wie der Spielstand. Fällt die Karte aus, sind beide weg. Deshalb kann
der Server die neueste Sicherung zusätzlich in einen **Zielordner** kopieren, etwa auf ein NAS oder einen USB-Stick.

So läuft die Kopie (`server/src/backupsync.js`):

- Spätestens eine Minute nach einer neuen Sicherung wird die Datei kopiert. Dabei entsteht zuerst `.<name>.part`, die
  Prüfsumme (SHA-256) wird schon beim Schreiben berechnet. Danach liest der Server die Kopie vom Ziel zurück und
  vergleicht sie. Erst wenn beide Werte gleich sind, bekommt die Datei ihren endgültigen Namen.
- Neben jeder Kopie liegt `<name>.sha256` im Format von `sha256sum`. Auf dem NAS lässt sich das so prüfen:
  `cd /pfad && sha256sum -c wibosim-2026-12-03.db.sha256`.
- Im Ziel bleiben die neuesten N Kopien (Einstellung, Standard 14). Gelöscht werden nur eigene Dateien
  (`wibosim-*.db` und die zugehörige `.sha256`).
- **Schutz vor einem nicht eingehängten NAS:** Ist das NAS nicht eingehängt, ist der Einhängepunkt nur ein leerer
  Ordner auf der SD-Karte. Liegt der Zielordner auf demselben Datenträger wie die Spieldaten, kopiert der Server
  standardmäßig nicht und warnt stattdessen. Wer das bewusst will, etwa zum Testen, kann es freischalten.
- Kopiert wird nur die fertige Sicherungsdatei, nie die laufende Datenbank. Das Kopieren läuft asynchron, der
  Spieltakt wartet nicht darauf.

### Einstellungen

Admin-Menü → **Einstellungen → Datenpflege → Sicherung außer Haus**:

| Einstellung | Standard | Bedeutung |
|---|---|---|
| Zielordner | leer (aus) | absoluter Pfad **im Container**, z. B. `/backup-nas`; auch per Umgebungsvariable `BACKUP_DIR` |
| Kopien behalten | 14 | ältere Kopien im Ziel werden gelöscht (`BACKUP_KEEP`) |
| Gleicher Datenträger erlaubt | aus | siehe oben |
| Warnen, wenn letzte Kopie älter als | 48 Std. | 0 = nie |
| Freier Speicher: Warnschwelle | 1024 MB bzw. 10 % | gilt für das Datenverzeichnis (SD) und das Ziel |
| Datenbankwachstum: Warnschwelle | 20 MB/Tag | Schnitt der letzten 7 Tage; Verkleinerungen durch die Datenpflege zählen als 0 |

**Was auf dem Pi nötig ist** (Namen, keine Werte): ein auf dem Pi eingehängtes NAS bzw. ein USB-Stick, die
Volume-Zeile in `docker-compose.yml` (siehe unten) und der Zielordner im Admin-Menü **oder** `BACKUP_DIR` in der `.env`
neben `docker-compose.yml` (optional `BACKUP_KEEP`). Zugangsdaten für das NAS gehören nur in die Mount-Konfiguration des
Pi (z. B. eine root-lesbare credentials-Datei), nie in WiBoSim-Einstellungen oder die `.env` – der Server sieht nur
den eingehängten Ordner.

**Nicht eingerichtet ist kein Fehler:** Ohne Zielordner zeigt die Karte nur den ruhigen Hinweis „Kopie außer Haus nicht
eingerichtet“, und die Spielleitung bekommt **einmal** einen Hinweis in den Posteingang (nicht bei jedem Lauf). Ein
Klick auf „Jetzt kopieren“ ohne Zielordner wird nicht als Fehlschlag gespeichert. Ältere Versionen haben genau das
getan und dann alle paar Stunden „Störung: Sicherung außer Haus – Kopie außer Haus fehlgeschlagen: kein Zielordner
eingestellt“ gemeldet; ein so gespeicherter Fehlschlag wird beim Start verworfen.

**Eingerichtet, aber fehlgeschlagen:** Die erste Störungsmeldung kommt sofort, danach höchstens **einmal täglich** eine
Erinnerung (mit Dauer), und sobald eine Kopie wieder klappt, eine Entwarnung. Der Grund steht auf Deutsch in der
Meldung (z. B. „Zielordner [Pfad] nicht erreichbar – ist das NAS bzw. der USB-Stick eingehängt?“, „liegt auf demselben
Datenträger“, „Keine Schreibrechte“, „Zu wenig Platz“). Pfade, Adressen und Zugangsdaten werden in Posteingang und Mail
ausgeblendet; den vollständigen Pfad zeigt nur das Admin-Menü.

Status und Kopien stehen unter **Protokoll → Sicherung außer Haus**. Dort gibt es auch die Knöpfe „Jetzt kopieren“
und „Kopien prüfen“, wobei die zweite Funktion jede Kopie neu einliest und mit ihrer Prüfsumme vergleicht. Warnungen
erscheinen zusätzlich oben in der **Übersicht**. Jede Kopie bekommt einen Eintrag im Audit-Log (`backupSync`).

### NAS im Docker-Container einbinden

Der Container sieht nur, was in `docker-compose.yml` eingebunden ist. Deshalb wird das NAS zuerst **auf dem Pi**
eingehängt und dann als Ordner an den Container weitergereicht.

1. NAS-Freigabe auf dem Pi einhängen (Beispiel SMB/CIFS, Freigabe `//nas.fritz.box/backup`):

   ```bash
   sudo apt install cifs-utils
   sudo mkdir -p /mnt/wibosim-backup
   # Zugangsdaten nicht in die fstab schreiben, sondern in eine eigene Datei (nur für root lesbar):
   sudo sh -c 'printf "username=wibosim\npassword=…\n" > /root/.nas-wibosim && chmod 600 /root/.nas-wibosim'
   ```

   In `/etc/fstab` eintragen. Der Container läuft als Benutzer `node` (uid 1000), deshalb `uid=1000,gid=1000`:

   ```
   //nas.fritz.box/backup  /mnt/wibosim-backup  cifs  credentials=/root/.nas-wibosim,uid=1000,gid=1000,file_mode=0640,dir_mode=0750,_netdev,nofail,x-systemd.automount  0  0
   ```

   Für NFS lautet die Zeile entsprechend
   `nas.fritz.box:/volume1/backup /mnt/wibosim-backup nfs _netdev,nofail,x-systemd.automount 0 0`, und der Ordner auf
   dem NAS muss für uid 1000 beschreibbar sein.

   USB-Stick: am besten ext4 formatieren und per UUID einhängen, etwa
   `UUID=… /mnt/wibosim-backup ext4 defaults,nofail 0 2`. Danach einmal `sudo chown 1000:1000 /mnt/wibosim-backup`.

   Anschließend `sudo mount -a` ausführen und mit `df -h /mnt/wibosim-backup` prüfen, ob dort wirklich das NAS bzw. der
   Stick hängt.

2. In `docker-compose.yml` unter `wibosim:` → `volumes:` die vorbereitete Zeile einkommentieren:

   ```yaml
   volumes:
     - wibosim-data:/data
     - /mnt/wibosim-backup:/backup-nas
   ```

   Danach `docker compose up -d` ausführen.

3. Im Admin-Menü als Zielordner `/backup-nas` eintragen und speichern. Dann **Protokoll → Sicherung außer Haus →
   Jetzt kopieren** wählen. Die Kopie sollte als „Prüfsumme stimmt“ erscheinen.

Ist das NAS beim Start des Pi nicht erreichbar, verhindert `nofail` einen hängenden Start. Docker bindet dann den leeren
Einhängepunkt ein. Der Server erkennt, dass der Ordner auf der SD-Karte liegt, kopiert nichts und zeigt eine Warnung.
Sobald das NAS wieder da ist (Automount), wird die fehlende Kopie spätestens eine Minute später nachgeholt.

**Wiederherstellen von einer Kopie:** Die Datei in `/data/backups` des Containers legen, zum Beispiel mit
`docker cp wibosim-2026-12-03.db wibosim:/data/backups/`. Danach im Admin-Menü unter **Protokoll → Sicherungen**
„Wiederherstellen …“ wählen oder `./scripts/rollback.sh --restore wibosim-2026-12-03.db` ausführen.

## Wiederherstellungsprobe

Eine Sicherung ist erst etwas wert, wenn sie sich zurückspielen lässt. Deshalb prüft der Server regelmäßig, ob die
neueste Sicherung wirklich lesbar ist (`server/src/restoreprobe.js`):

1. Die neueste **Kopie außer Haus** (sonst die neueste lokale Sicherung) wird in einen temporären Ordner im
   Datenverzeichnis kopiert (`/data/.probe-…`, nicht `/tmp`: das liegt auf dem Pi oft im Arbeitsspeicher).
2. Die Prüfsumme wird verglichen: Kopie außer Haus gegen ihre `.sha256`-Datei, lokale Sicherung gegen die Quelle.
3. Die Kopie wird mit `node:sqlite` geöffnet, `PRAGMA integrity_check` muss `ok` liefern.
4. Kerntabellen werden gezählt (Spieler, Depots, Orders, Journal, Tagesbalken, Audit-Log, Spielzustand) und der
   Spielstand wird probeweise geladen, genau wie beim Serverstart, aber ohne ihn zu übernehmen. Geprüft wird, ob der
   Spielzustand mit Handelstag vorhanden ist, jeder Spieler Kennung und Namen hat und alle Depots zu Spielern gehören.
5. Der temporäre Ordner wird gelöscht.

Die Probe läuft nur bei **geschlossener Börse** und nur, wenn gerade keine Sicherung, Datenpflege oder Kopie läuft.
Die Datenbankprüfung läuft in einem eigenen Worker-Thread mit niedriger Priorität, damit der Spieltakt nicht wartet. Die
laufende Datenbank wird nie geöffnet.

Einstellungen unter **Einstellungen → Datenpflege → Sicherung außer Haus**: Probe an/aus (Standard an, abschaltbar
auch mit `RESTORE_PROBE=off`) und Abstand (Standard 7 Tage). Nach einem Fehlschlag wird am nächsten Tag erneut
geprüft. Ergebnis, Zeit und Kennzahlen stehen in der Karte **Protokoll → Sicherung außer Haus**, dort gibt es auch den
Knopf **„Jetzt prüfen“**. Jede Probe steht im Audit-Log (`restoreProbe`). Schlägt sie fehl, erscheint eine Warnung in der
Übersicht und es geht eine Ausfall-Meldung raus (siehe unten).

## Rücksicherungsübung (5. Dezember 2026)

Geübt mit einem echten Server (Zeitraffer), zwei Spielern mit Käufen und Verkäufen, einer manuellen Sicherung und weiteren
Trades danach. Ergebnis nach dem Fix in 0.65.3: alle 21 Prüfungen bestanden.

| Weg | Vorgehen | Ergebnis |
|---|---|---|
| Admin-Menü | Protokoll → Sicherungen → „Wiederherstellen …“ (Bestätigungswort `WIEDERHERSTELLEN`) | Stand der Sicherung exakt wieder da (Bargeld, Positionen, Spieler), Dauer unter 0,1 s; ohne Bestätigungswort abgelehnt |
| Rückgängig | die automatisch angelegte Sicherung `vor-wiederherstellen-…` zurückspielen | Stand von vorher wieder da. **Fehler gefunden und behoben (0.65.3):** in derselben Minute überschrieb die neue `vor-wiederherstellen`-Sicherung genau die Datei, die zurückgespielt werden sollte. Jetzt bekommt eine gleichnamige Sicherung einen Zusatz (`-2`, `-3` …); nur die tägliche Sicherung ersetzt sich selbst |
| Totalverlust | Datenverzeichnis weg, nur die Kopie „außer Haus“ übrig: Datei nach `/data/backups/` legen, `./scripts/rollback.sh --restore <datei>` (Befehl ohne Docker nachgestellt) | Server startet mit dem gesicherten Stand, Anmeldung klappt, bestehende Sitzungen gelten weiter |
| Defekte Datenbank | `wibosim.db` beim Start unlesbar | wird als `wibosim.db.defekt-<Zeit>` beiseitegelegt, die neueste Sicherung automatisch eingesetzt (Meldung im Log `[store]`) |

Hinweise: Beim Zurückspielen geht alles verloren, was nach der Sicherung gespielt wurde (auch neu registrierte Spieler).
Die automatische Rückfalllösung nimmt die **neueste** Datei in `/data/backups` – das kann auch eine `vor-update`- oder
`vor-wiederherstellen`-Sicherung sein. Die Übung einmal im Quartal wiederholen; die wöchentliche Wiederherstellungsprobe
prüft nur, ob die neueste Sicherung lesbar ist, nicht den ganzen Weg zurück.

## Ausfall-Meldungen an die Spielleitung

Der Server prüft jede Minute, ob im Betrieb etwas klemmt (`server/src/sysalerts.js`), und meldet es:

| Was | Wann |
|---|---|
| Sicherung außer Haus | nur wenn ein Zielordner eingestellt ist: letzte Kopie fehlgeschlagen oder Zielordner nicht bereit (NAS nicht eingehängt …) |
| Wiederherstellungsprobe | letzte Probe fehlgeschlagen |
| Speicherplatz | gleiche Schwellen wie die Speicherwarnungen (SD-Karte und Ziel), zwei Prüfungen in Folge |
| Sprachmodell | länger als X Minuten nicht erreichbar (Sicherung im KI-Leitstand offen bzw. Fehlschläge in Folge), Standard 30 min |
| Fehler im Spieltakt | mindestens N Fehler in 10 Minuten (Standard 5) |
| Spieltakt | Takt dauert im Schnitt länger als die Schwelle (Standard 2500 ms) oder es kommt gar kein Takt mehr |

Wege: **Posteingang** aller Admins (immer), **E-Mail** über den vorhandenen Mailversand (an die Adresse für
Fehlerberichte, sonst an alle Admins mit E-Mail-Adresse) und **Taby**: Die Meldung geht an die Browser der
angemeldeten Admins; wer dort Taby verbunden hat, bekommt eine Taby-Erinnerung. Der Server selbst kennt keine
Taby-Zugangsdaten, und es wird nichts davon gespeichert oder protokolliert.

Entprellung: Dieselbe Meldung kommt höchstens alle N Stunden erneut (Standard 6), solange die Störung anhält – bei der
Sicherung außer Haus höchstens einmal täglich, weil sie ohnehin nur einmal am Tag läuft. Ohne Zielordner gibt es dazu
keine Störung, nur einmal einen Hinweis „nicht eingerichtet“. Läuft es
wieder, kommt eine **Entwarnung**, aber nur, wenn vorher gemeldet wurde. Alles einstellbar unter **Einstellungen →
Datenpflege → Ausfall-Meldungen**. Die Karte **Protokoll → Ausfall-Meldungen** zeigt aktuelle Störungen, die letzten
Meldungen mit Ergebnis je Weg und hat den Knopf **„Testmeldung senden“** (Audit-Log: `sysAlertTest`).

### Wenn der ganze Server ausfällt

Ein abgestürzter oder hängender Server kann sich nicht selbst melden. Dafür gibt es den Endpunkt **`/healthz`**: Er
antwortet ohne Anmeldung mit `200 ok`, solange der Spieltakt läuft, und mit `503`, wenn er steht. Ausführlichere Werte
liefert weiterhin `/api/health` (JSON).

1. **Docker-Healthcheck** (ist in `docker-compose.yml` und im Image eingetragen): `docker ps` zeigt `healthy` bzw.
   `unhealthy`. `restart: unless-stopped` startet den Container neu, wenn der Prozess endet.
2. **Externer Wächter per Cron** auf dem Pi selbst (fängt Hänger ab) oder besser auf einem zweiten Gerät, etwa dem NAS
   (fängt auch einen ausgefallenen Pi ab). Ein Einzeiler für `crontab -e`, der alle 5 Minuten prüft und bei Ausfall eine
   Nachricht über einen Push-Dienst wie ntfy schickt (Thema frei wählen, z. B. selbst gehostet):

   ```
   */5 * * * * curl -fsS -m 10 http://192.168.178.21:8086/healthz >/dev/null || curl -fsS -m 10 -d "WiBoSim antwortet nicht" https://ntfy.sh/mein-geheimes-wibosim-thema >/dev/null
   ```

   Ohne Push-Dienst geht auch eine Mail über das Mailprogramm des NAS, oder auf dem Pi ein Neustart bei Hänger:

   ```
   */5 * * * * curl -fsS -m 10 http://127.0.0.1:8086/healthz >/dev/null || docker restart wibosim
   ```

   Damit das nicht direkt nach einem Update zuschlägt, prüft der Docker-Healthcheck erst nach 60 Sekunden Anlaufzeit;
   beim Cron reicht der Abstand von 5 Minuten.

## Diagnose-Export

**Admin → Protokoll & Sicherungen → Betrieb → „Diagnose-Export“.** Die Karte erzeugt eine anonymisierte Datei
`wibosim-diagnose-<version>-<datum>.json.gz`. Sie hilft beim Balancing und bei der Fehlersuche, ohne dass jemand auf den
Pi muss. Typisch sind 20–200 KB gzip (Ziel: deutlich unter 5 MB, ein Test prüft das), und das Erstellen dauert unter einer Sekunde.
„Kurzfassung kopieren“ legt den Prüfbericht als Text (höchstens 15 KB) in die Zwischenablage, damit er direkt in einen
Chat passt. Jeder Abruf steht im Audit-Log (`diagnose`). Höchstens 4 Abrufe in 10 Minuten sind möglich.

**Zeitraum:** Neben den Knöpfen wählt man „letzte 7 Handelstage“, „letzte 30 Handelstage“ oder „ganze Saison“
(Standard). Danach richten sich die Abschnitte mit Verlauf (`tagesreihen`, `verlauf.tage`, `zeitreihen`,
`geldstroeme.jeTag`); der gewählte Zeitraum steht oben unter `zeitraum` (`wahl`, `vonTag`, `bisTag`). Weniger Tage als
gewählt bedeuten: Die Aufzeichnung ist jünger (`aufzeichnungAb`), etwa weil sie erst mit einem Update begann.

**Kurzbefund** (`kurzbefund`, ganz oben): alle roten und gelben Punkte – die Kennzahlen aus `ziele.kennzahlen` mit
`seitTag` (erster Handelstag der laufenden Strecke mit dieser Ampel, aus der täglich mitgeschriebenen Kennzahlenreihe;
`seitMindestens`: Die Strecke beginnt vor der Aufzeichnung) und die übrigen roten und gelben Punkte des Prüfberichts.

**Inhalt** (je Abschnitt ein Eintrag im Register, `server/src/diagsections.js`):

| Abschnitt | Inhalt |
|---|---|
| `meta` | Version, Commit, Laufzeit, Kalender, Saison mit Fortschritt, Spieltakt |
| `einstellungen` | nur Abweichungen vom Standard; Schlüssel, Passwörter und Zugangsdaten nur als „gesetzt“ oder „leer“ |
| `invarianten` | Live-Prüfung (Geld, Bestände, Orderbuch, Kurse endlich) mit Dauer je Prüfung; Prüfungen, die das Hauptbuch der Simulation brauchen, sind als übersprungen markiert |
| `maerkte` | je Wert Kurs, Saisonrendite, realisierte Vola gegenüber Ziel-Vola, Umsatzanteile Spieler/Rivalen/Bots/Market Maker; Indizes |
| `konjunktur`, `staat`, `politik`, `bevoelkerung`, `energie` | Zustand und Verlauf der Saison |
| `ereignisse` | Ereigniszähler der Saison (Margin Calls, Unterbrechungen, Pleiten …) |
| `geldstroeme` | Geldquellen und -senken je Buchungsart, getrennt für Spieler und Rivalen |
| `handel` | Orders nach Ergebnis, Ablehnungsgründe je Aktion, Auktion/Abend/Wochenende, Slippage |
| `hebel` | Margin, Shorts, Hebelprodukte, Zwangseindeckungen |
| `kursursachen` | Zerlegung der Kursbewegung: Nachrichten, Quartalszahlen, Zinsen, Politik …, Rest = Handel |
| `spieler` | Verteilungen und eine Liste mit Kürzeln S01, S02 … (Rendite, Trades, Gebühren, Aufsichtsfälle) |
| `firmen`, `rivalen` | Spielerfirmen (Takt: Entscheidungen, Zwischenberichte, Krisen), Rivalen mit Spielnamen |
| `nachrichten` | RSS-Feeds (Abrufe, Fehler, Dubletten, Verzögerung), Wirkung nach Quelle, Stimmung, Branche, Thema und Region (mit Herkunft der Region und Standardregion je Feed), Stichprobe der letzten 200 Meldungen |
| `ki` | Sprachmodell eingerichtet?, Aufrufe, Rückfälle auf Regelwerk oder Vorlage |
| `betrieb` | Spieltakt, Speicher, Datenbankgröße, Warn- und Fehlerprotokoll (Ringpuffer), Antwortzeiten je Route, Fehler aus den Browsern; `sicherung`: je Art (`taeglich`, `ausserHaus`) letzter Lauf mit Zeitpunkt, Ergebnis, Dauer und Fehlermeldung, Ziel (ohne Pfad) und `grund`, wenn sie nie lief oder nicht laufen kann (nicht eingerichtet, abgeschaltet, Zielordner nicht erreichbar …) |
| `missbrauch`, `spielerlebnis`, `eingriffe` | Mehrfachkonten- und Bot-Hinweise, Spielerpaare; Aktivität, Rückkehr; Eingriffe der Spielleitung (Audit-Log, nur Art und Anzahl) |
| `verlauf`, `zeitreihen` | Tagesschnappschüsse (aufbewahrt 180 Handelstage) und ausgedünnte Zeitreihen im gewählten Zeitraum |
| `tagesreihen` | je Handelstag (Tabelle `diag_days`, 200 Handelstage): je Aktie Schlusskurs, innerer Wert, Abstand Kurs ÷ innerer Wert − 1, Bestand des Market Makers, Volatilitätsunterbrechungen, Tagesrendite, realisierte Schwankung im Tagesverlauf, Umsatz (Spaltenlisten, Achse `tage`); WIBO-10; Nachrichtenbilanz (Summe der positiven und negativen Verschiebung des inneren Werts in Prozentpunkten aus `causes.js`, Zahl der Meldungen, Anteil negativer Meldungen) je Gruppe Weltgeschehen, Firmen, Konjunktur, Politik, Rohstoffe, Börse, Spielwelt, Sonstige; Konjunktur und Stimmung (BIP, Inflation, Zins, Arbeitslosigkeit, Börsen- und Branchenstimmung, `volX`); Kennzahlen aus `ziele` |
| `versionen` | Versionsverlauf: jeder Versionswechsel mit Commit, Zeitpunkt, Spieltag und Zahl der Starts; die letzten 20 Starts |
| `ziele` | Kennzahlen mit Ampel gegen die Zielwerte aus `server/src/diagtargets.js` |

**Nicht enthalten**, und zwar mit Begründung im Export unter `ausgenommen`: Namen, E-Mail-Adressen, Passwörter,
Anmeldungen und Sitzungen, IP-Adressen, private Nachrichten, Kommentare, Leserbriefe, Texte von Fehlerberichten,
Push-Abos, Profilbilder und Einladungscodes. Danach läuft eine zweite Stufe über **alle** Texte und Schlüssel: Sie
ersetzt verbliebene Spielernamen, Spieler-IDs, Clan-Namen, E-Mail-Adressen, IPv4- und IPv6-Adressen sowie
Token-artige Zeichenketten durch `S01`, `K01`, `[E-Mail]`, `[IP]` und `[Token]`. Rivalen und Bots behalten ihre
Spielnamen.

**Auswerten** im Ordner `server`:

```
node scripts/diagnose.mjs wibosim-diagnose-0.89.2-2026-12-06.json.gz          # Prüfbericht mit Ampel
node scripts/diagnose.mjs alt.json.gz neu.json.gz                             # Vergleich zweier Exporte
node scripts/diagnose.mjs export.json.gz --json                               # Prüfpunkte als JSON
```

Der Bericht prüft Invarianten, die Balancing-Ziele, Spieler, Geldströme, das Fehlerprotokoll, die KI, Feeds und
Nachrichten (Dauerfehler, veraltete Feeds, eine Quelle oder ein Thema mit Übergewicht, auffällig starke Wirkung,
Meldungen mit negativen Wörtern, aber positiver Einordnung) sowie Missbrauch. Der Exit-Code ist 1, wenn die Ampel rot
ist. Zu Beginn einer Saison sind die hochgerechneten Kennzahlen unsicher; der Bericht weist darauf hin.

**Zielwerte** stehen an genau einer Stelle: `BALANCE_TARGETS` in `server/src/diagtargets.js`. Export, Prüfbericht und
Kurzfassung lesen dieselbe Tabelle. Wer ein Ziel ändert, ändert es dort und begründet es im Feld `why`.

**Gespeichert** wird das Diagnose-Protokoll (Zähler der Saison, Feed-Statistik, Antwortzeiten, Browser-Fehler) gebündelt
mit dem Spielstand: alle 5 Minuten, Nachrichten alle 15 Minuten, der Tagesverlauf einmal je Handelsschluss. Das schont
die SD-Karte. Die Zähler beginnen mit jeder Saison neu; die letzten 4 Saisons bleiben als Zusammenfassung erhalten.
Die Tagesreihen stehen in einer eigenen Tabelle `diag_days` (eine Zeile je Handelstag, etwa 5–8 KB, die ältesten über
200 Handelstage werden gelöscht) und nicht im Meta-Schnappschuss, der bei jedem Speichern ganz geschrieben wird. Der
Versionsverlauf (`diagVersions`) wird einmal je Serverstart geschrieben, der letzte Lauf der täglichen Sicherung
(`sysDailyBackup`) nach jeder Sicherung.

### Marktgesundheit (Admin → Protokoll & Sicherungen → Betrieb)

Die Karte zeigt ohne Export, wie ruhig der Markt läuft – gedacht, um die Kursregeln aus 0.192 (Korridor nach Volatilität,
schnellere Rückkehr zum inneren Wert, gleitender Preisabschlag des Market Makers) im echten Spiel nachzumessen. Je
Kennzahl: Ampel, Wert, Verlauf der letzten 30 Handelstage mit den Ampelgrenzen als Hilfslinien und eine kurze Erklärung;
darüber der Stand des laufenden Tags. Die Ampel zählt nur abgeschlossene Handelstage.

| Kennzahl | Messung | grün / gelb (darüber rot) |
| --- | --- | --- |
| Handelsstopps je Tag | Volatilitätsunterbrechungen einzelner Werte, Mittel der letzten 7 Handelstage; je Klasse und betroffene Werte im Detail | ≤ 2 / ≤ 4 |
| Marktweite Handelsstopps | alle Werte zugleich angehalten, Summe der letzten 7 Handelstage | 0 / 1 |
| Abstand zum inneren Wert | Median von \|Kurs ÷ innerer Wert − 1\| der Aktien am letzten Handelsschluss (wie die Marktprüfung im Dauerlauf) | ≤ 15 % / ≤ 30 % |
| Lager des Market Makers | \|Preisabschlag\| ÷ Grenze je Klasse gemittelt, höchstes Klassenmittel (ohne Krypto); dazu Aktien: Bestand ÷ Aktienzahl, Median ≤ 2 % / 8 %, größter ≤ 10 % / 30 % – es gilt die schlechtere Ampel | ≤ 50 % / ≤ 80 % |
| Große Kurssprünge je Tag | einmal je Minute die Mitte aus Geld und Brief, Sprung ab Aktien/Rohstoffe 1,5 %, ETFs 1 %, Anleihen 0,75 %, Devisen 0,25 % (ohne Eröffnung, Unterbrechung, Krypto); Mittel 7 Tage | ≤ 5 / ≤ 15 |
| Sprünge des Preisabschlags je Tag | Preisabschlag des Market Makers ändert sich in einer Minute um ≥ 0,1 Prozentpunkte; Mittel 7 Tage | ≤ 2 / ≤ 10 |
| Ersatztexte statt Sprachmodell | Vorlagen ÷ (Antworten + Vorlagen) über die letzten 7 Handelstage; ohne Sprachmodell offen | ≤ 20 % / ≤ 50 % |

Die Schwellen orientieren sich an den Messungen in docs/BALANCING.md, Abschnitt 63 (Start wie live etwa 1,6
Handelsstopps je Tag, Abstand über 91 Tage etwa 12 %; nach 0.192 praktisch keine Sprünge des Preisabschlags) und an den
Grenzen der Marktprüfungen des Dauerlaufs (`test/soak-run.js`, `MARKET_LIMITS`); im Code: `HEALTH_LIMITS` in
`server/src/markthealth.js`. Die Werte stehen auch im Diagnose-Export (Abschnitt `marktgesundheit`).

Gespeichert wird eine Zeile je Handelstag im eigenen Meta-Eintrag `mktHealth` (nicht im Meta-Schnappschuss), höchstens
60 Handelstage, etwa 0,3 KB je Tag (rund 20 KB voll). Der laufende Tag wird gebündelt alle 5 Minuten gesichert, die
Tageszeile sofort zum Handelsschluss. Die Zähler des Sprachmodells beginnen mit jedem Serverstart neu; die Karte zählt nur
den Zuwachs. Ältere Spielstände ohne Eintrag zeigen bis zum ersten Handelsschluss „offen“. Schnittstelle (nur Admins):
`GET /api/admin/markthealth`.

## Quote der Sprachmodell-Texte (Dezember 2026)

Live kamen nur rund 49–83 % der Texte vom Sprachmodell. Ein großer Teil der Ersatztexte lag nicht am Modell, sondern an
Prüfungen, die korrekte Antworten verwarfen. Messung mit `node scripts/llmquote.mjs` (im Ordner `server/`, ohne Netz:
Spiel im Speicher, Antworten über den echten Weg LlmAnalyzer → LlmHub-Probelauf; `--detail` zeigt jeden Fall, `--json`
für Vergleiche). Für 14 Zwecke mit Beispiel-Erzeuger entstehen aus der Vorlage typische korrekte Antworten (andere
Schreibweisen der Zahlen, sinnvoll gerundet, andere Anführungszeichen und Striche, Firmenname ohne Rechtsform, Hinweis
„keine Anlageempfehlung“, JSON-Formfehler) und falsche Antworten (fremde Zahl, fremder Betrag, falsch gerundet, echte
Firma, echtes Land, Anlageempfehlung, Kaufaufforderung).

| | korrekte Antworten | davon verworfen | falsche Antworten | davon verworfen |
| --- | --- | --- | --- | --- |
| vorher (0.199.0) | 192 | 86 (45 %) | 93 | 77 |
| nachher | 195 | 2 (1 %) | 93 | 91 |

Ursachen vorher: JSON-Formfehler (Komma am Ende zusammen mit „…“ im Text, roher Zeilenumbruch, typografische
Anführungszeichen als JSON-Zeichen, ungeschützte Anführungszeichen, anderer Feldname) in allen Zwecken; Zahlen in anderer
Schreibweise („15 €“ bei 15,00 €) und sinnvoll gerundete Zahlen bei Analystenreaktion, Telefonkonferenz und
Leerverkäufer-Studie (dort galt fest „nur exakt“); „Firmenname fehlt“ ohne Rechtsform (Leerverkäufer-Studie); das
Firmenporträt-Fazit verwarf jeden Text mit dem Hinweis „keine Empfehlung“. Die beiden verbleibenden Fälle sind gewollt
(gerundetes Kursziel in der Analystenreaktion, „0,9“ bei 0,86 – eine Stelle, 4,7 % daneben). Neu verworfen werden
echte Firmen und Orte im Hilfe-Chat und im Coach, direkte Kaufaufforderungen („Kaufen Sie“, „wir empfehlen“) im Coach
und in der Analystenreaktion sowie Anlageempfehlungen in den Bevölkerungstexten. Kein vorher verworfener falscher Fall
wird nachher angenommen; offen bleiben fremde Zahlen im Hilfe-Chat (er hat keine Zahlendaten zum Abgleich). Die Zahlen
schwanken zwischen Läufen leicht, weil das Spiel im Speicher nicht ganz gleich startet.

Dazu fragt der Hub nach einer Ablehnung einmal gezielt neu (Grund als Hinweis, gleiche Prüfung, zählt aufs Budget;
Einstellungen `llmRetry`, `llmRetryQueueMax` unter KI-Auswertung). Die häufigsten Ablehnungsgründe aller Zwecke stehen im
KI-Leitstand über der Liste der Zwecke; je Zweck zeigt die Liste „zweiter Versuch, … übernommen“. Nicht abgedeckt vom
Skript sind Zwecke mit eigenem JSON-Format (popVoices, popAsk, story, coach-Notiz).

## Hinter einem Proxy (TRUST_PROXY)

Grenzen je Adresse (Login-Bremse, Ratenbegrenzung für Anmeldung, Registrierung und Fehlerberichte, WebSocket-Grenzen)
brauchen die echte Adresse des Spielers. Hinter einem Reverse-Proxy steht sie nur im Kopf `X-Forwarded-For` – und den
darf das Spiel nur übernehmen, wenn die Anfrage wirklich vom Proxy kommt. Sonst könnte sich jeder mit einem selbst
gesetzten Kopf eine beliebige Adresse geben.

- **Caddy (Profil `https`):** `docker-compose.yml` gibt Caddy eine feste Adresse (`10.86.86.10` im Netz `proxy`) und
  setzt `TRUST_PROXY` **fest** darauf. In der `.env` nur noch `WIBOSIM_BIND=127.0.0.1` eintragen: Port 8086 ist dann
  nur noch auf dem Pi selbst erreichbar (für die Update-Skripte), Spieler kommen ausschließlich über Caddy.
  Ein altes `TRUST_PROXY=1` aus der `.env` wird überschrieben und kann gelöscht werden. Ist `10.86.86.0/28` bei dir
  belegt: Netz, Caddy-Adresse und `WIBOSIM_TRUST_PROXY` passend ändern.
- **Anderer Proxy** (z. B. Reverse-Proxy der NAS): `WIBOSIM_TRUST_PROXY=<Adresse des Proxys>` in die `.env`, mehrere
  durch Komma, auch Netze (`192.168.178.30/32`) und Namen wie `loopback` sind möglich.
- **Hop-Zahl** (`WIBOSIM_TRUST_PROXY=1`, `2` …): wird als Anzahl vertrauter Stationen gelesen (Express-Semantik) –
  der nächsten Station wird dann **ohne Prüfung ihrer Adresse** geglaubt. Nur sinnvoll, wenn Port 8086 nicht direkt
  erreichbar ist (`WIBOSIM_BIND=127.0.0.1`); der Server meldet das beim Start als WARNUNG. Eine Adresse ist besser.
- **Ohne Wert** (oder `false`, `0`): niemandem vertrauen – `req.ip` ist der Absender der Verbindung. Das ist der
  sichere Standard ohne Proxy.
- **Tippfehler** (ungültige Einträge) brechen den Start nicht ab: sie werden mit WARNUNG ignoriert, die gültigen
  Einträge gelten weiter; bleibt keiner übrig, wird niemandem vertraut.
- **Wofür die Adresse zählt:** Ratenbegrenzung (Anmeldung, Registrierung, Fehlerberichte), Login-Bremse,
  WebSocket-Grenzen je Anschluss und die Erkennung von Mehrfachkonten (gemeinsamer Anschluss). REST und WebSocket
  rechnen die Adresse auf dieselbe Weise aus (`server/src/server/security.js`, `parseTrustProxy` und `clientIp`).
- **Nie `TRUST_PROXY=true`:** das vertraut jedem Absender. Ist der Port im Netz erreichbar, kann jeder per
  `X-Forwarded-For` beliebig viele Adressen vortäuschen – alle Grenzen je Adresse sind dann wirkungslos. Der Server
  meldet das beim Start als WARNUNG.
- **Warnung im Protokoll:** Kommen Anfragen mit `X-Forwarded-For` von einer privaten Adresse, die `TRUST_PROXY` nicht
  abdeckt, steht höchstens einmal je Stunde `WARNUNG: Anfragen kommen über einen Proxy …` im Protokoll
  (`docker logs wibosim`). Dann teilen sich alle Spieler eine Adresse: zehn falsche Passwörter eines Spielers bremsen
  die Anmeldung für alle, 20 Anmeldeversuche je Minute gelten für alle zusammen.

**Login-Bremse:** Falsche Passwörter zählen je Name und Adresse. Ab dem dritten Fehlversuch wächst die Wartezeit (1 s,
2 s, 4 s … höchstens 15 Minuten). Andere Adressen bleiben frei. Gesperrt wird ein Name für alle erst bei verteiltem
Raten (mindestens 100 Fehlversuche von mindestens 10 Adressen in einer Stunde) – und auch dann nicht für eine Adresse,
von der sich der Spieler schon angemeldet hat und die selbst keine Fehlversuche hat.

**WebSocket-Grenzen** (Umgebungsvariablen, Standard in Klammern): `WS_MAX_TOTAL` (400 – passend für den Pi),
`WS_MAX_PER_IP` (50), ohne Anmeldung `WS_MAX_ANON` (100) und `WS_MAX_ANON_PER_IP` (20); ohne Anmeldung trennt der
Server nach `WS_ANON_IDLE_MS` (600000 = 10 Minuten), der Browser verbindet sich bei der nächsten Eingabe neu.

**Nur lokal oder mit `OPS_TOKEN`:** `/metrics` und `/api/players/online` (sowie wie bisher `/api/ops/*`). Prometheus
oder Lasttest von außen: `OPS_TOKEN` (mindestens 16 Zeichen) in die `.env` und als `x-ops-token` bzw.
`Authorization: Bearer …` mitschicken (`OPS_TOKEN=… node scripts/loadtest.mjs --url …`). `/api/health` und `/healthz`
bleiben offen.

**Härtung des Containers:** `no-new-privileges` und `cap_drop: [ALL]` für `wibosim` und `wibosim-test` (der Server
läuft als Benutzer `node` und braucht keine Capabilities). Ein schreibgeschütztes Dateisystem (`read_only: true`) ist
noch nicht eingestellt: das Neuaufsetzen der Börse schreibt nach `/tmp` – dafür wäre zusätzlich `tmpfs: [/tmp]` nötig.

## Integrität der Updates (Vorschlag, noch nicht eingebaut)

Der Pi holt automatisch `ghcr.io/db9979/wibosim:latest` und startet es. Wer das Paket bei GitHub (oder das Konto)
übernimmt, könnte so beliebigen Code auf den Pi bringen. Die Actions in `.github/workflows/ci.yml` sind deshalb auf
Commit-SHAs festgelegt (Version als Kommentar; Aktualisieren z. B. mit Dependabot). Ein weiterer Schritt wäre, jedes Image
zu signieren und vor dem Einspielen zu prüfen:

1. **Signieren in der CI (keyless, ohne eigenen Schlüssel):** im Job `image` `permissions: id-token: write` ergänzen,
   `sigstore/cosign-installer` (auf SHA festgelegt) einbinden und nach dem Push
   `cosign sign --yes ghcr.io/db9979/wibosim@${{ steps.build.outputs.digest }}` ausführen. Die Signatur bindet das
   Image an diesen Workflow im Repository (OIDC-Identität von GitHub, Eintrag im öffentlichen Transparenz-Log).
2. **Prüfen auf dem Pi vor dem `up`:** in `scripts/auto-update.sh` nach dem `docker compose pull`
   `cosign verify ghcr.io/db9979/wibosim@<digest> --certificate-identity-regexp '^https://github.com/db9979/wibosim/\.github/workflows/ci\.yml@refs/(heads/main|tags/v.*)$' --certificate-oidc-issuer https://token.actions.githubusercontent.com`
   – schlägt die Prüfung fehl, wird nicht eingespielt und die Spielleitung bekommt eine Meldung (wie bei einem
   fehlgeschlagenen Update).
3. **Festlegen auf den geprüften Digest:** nach erfolgreicher Prüfung `WIBOSIM_TAG` bzw. das Image per Digest
   (`@sha256:…`) starten, damit zwischen Prüfung und Start nicht ein anderes Image geholt wird.

Dazu muss `cosign` auf dem Pi installiert sein (arm64-Binärdatei aus den Releases von sigstore, Prüfsumme vergleichen).

## Updates: Fenster, Sicherung, Zurücksetzen

Jeder Push auf `main` baut bei GitHub ein neues Image. Früher startete der Pi es spätestens fünf Minuten später neu,
auch mitten im Handel. Jetzt gilt (`scripts/auto-update.sh`, Server `server/src/updgate.js`):

1. **Holen sofort, einspielen später.** Der Timer holt das Image weiterhin alle 5 Minuten. Bevor er neu startet, fragt
   er das laufende Spiel, ob er darf (`POST /api/ops/update-ok`, aufgerufen mit `docker exec wibosim wget …` – die
   Endpunkte `/api/ops/*` nehmen nur Anfragen aus dem Container selbst an).
2. **Wann eingespielt wird** (Admin-Menü → Einstellungen → Datenpflege & Betrieb → **Update-Fenster**):

   | Einstellung | Standard | Bedeutung |
   |---|---|---|
   | Update-Fenster von / bis | 03:00 / 05:00 | Zeitzone der Börse; über Mitternacht möglich (23:00 bis 01:00); gleiche Zeiten = kein Fenster |
   | Auch in ruhigen Zeiten | an | außerhalb des Fensters, wenn die Börse zu ist (kein Abend- oder Wochenendhandel) und kein Battle bzw. Turnierspiel läuft |
   | Sofort einspielen | aus | Verhalten wie früher (jede Version sofort); Vorbelegung `UPD_IMMEDIATE=on` |
   | Dringende sofort | an | Versionen mit `urgent: true` im Changelog-Eintrag (siehe unten) |
   | Hinweis an Spieler | 5 min | wer online ist, sieht vorher „Kurzes Update um 03:00 Uhr – etwa 1 Minute“; 0 = ohne Hinweis |
   | Warten auf „gesund“ | 120 s | so lange muss `/healthz` nach dem Neustart `ok` melden, sonst geht es zurück |
   | Sicherungen vor Updates | 5 | so viele `wibosim-vor-update-….db` bleiben liegen |

   Während „Börse neu aufsetzen“ läuft, wird nie eingespielt. Liegt `.autoupdate-pause` im Projektordner, auch nicht.
3. **Sicherung unmittelbar vor dem Neustart:** Das Spiel schreibt seinen Stand und legt mit `VACUUM INTO` eine
   konsistente Kopie an (`/data/backups/wibosim-vor-update-<Zeit>-auf-<Version>.db`, eigene Rotation, zählt nicht zu
   den sieben täglichen). Antwortet das Spiel nicht (z. B. eine ältere Version ohne diesen Endpunkt), macht das Skript
   dasselbe mit `node:sqlite` direkt im Container. Schlägt die Sicherung fehl, wird **nicht** eingespielt (Ausfall-Meldung).
4. **Gesundheitsprüfung und Zurücksetzen:** Meldet `/healthz` nicht rechtzeitig gesund, startet das Skript wieder das
   vorige Image (Tag `vorher`) und merkt sich die kaputte Version (`.autoupdate-skip`, sie wird nicht erneut versucht).
   Wird auch die vorige Version nicht gesund (etwa weil die neue die Datenbank umgebaut hat), spielt es die Sicherung
   aus Schritt 3 zurück. Die Spielleitung bekommt in jedem dieser Fälle eine **Ausfall-Meldung** (Posteingang,
   E-Mail, Taby – wie unter „Ausfall-Meldungen“ eingestellt).
5. **Rückfall:** Ist das Spiel nicht erreichbar, spielt das Skript ein – eine neue Version kann ja gerade die Lösung sein.

Im Admin-Menü zeigt die Karte **Protokoll → Update** (auch unter der Einstellungsgruppe): „Neue Version x.y.z wartet
auf das Update-Fenster“ mit der nächsten Gelegenheit, ob die Spieler informiert sind, wann sich das Skript zuletzt
gemeldet hat, die Sicherungen vor Updates und den Verlauf. Knöpfe:

- **Jetzt einspielen** – nach Rückfrage; der nächste Lauf des Skripts (höchstens 5 Minuten) spielt ohne Fenster ein.
- **Zurücksetzen …** – nach Eintippen von „ZURÜCK“; der nächste Lauf startet die Version vor dem letzten Update.
  Mit Häkchen zusätzlich den Spielstand von unmittelbar vor dem Update (alles seitdem Gespielte geht verloren).
- **Anforderung zurücknehmen**.

Auf dem Pi geht dasselbe mit `./scripts/rollback.sh --vorher` bzw. `./scripts/rollback.sh --vorher --mit-daten`
(beide fragen nach; `-y` ohne Rückfrage). `./scripts/rollback.sh` ohne Angabe listet Images und Sicherungen vor Updates.

**Dringende Versionen markieren** (nur für Entwickler): im Eintrag der Version in `server/src/changelog.js` das Feld
`urgent: true` setzen, z. B. `{ version: '0.62.1', date: '…', title: '…', urgent: true, items: [ … ] }`. Das Skript
liest vor dem Einspielen aus dem neuen Image `node src/updinfo.js` (Versionsnummer und Liste der dringenden
Versionen); ist eine davon neuer als die laufende, wird sofort eingespielt (Einstellung „Dringende sofort“). Für
Spieler ändert das nichts an der Anzeige.

Protokoll auf dem Pi: `autoupdate.log` im Projektordner (jede wartende Version und jeder Grund nur einmal).

### Einrichtung (neuer Pi)

```bash
curl -fsSL https://raw.githubusercontent.com/db9979/wibosim/main/scripts/deploy-pi.sh | AUTOUPDATE=1 bash
```

Das richtet den systemd-Timer ein (alle 5 Minuten `scripts/auto-update.sh`). Danach im Admin-Menü das Update-Fenster
prüfen. Nach spätestens 5 Minuten steht in **Protokoll → Update** „Update-Skript: zuletzt vor … Minuten“.

### Umstellung eines bestehenden Pi (einmalig)

Das alte Skript holt die neuen Skripte bei seinem nächsten Lauf selbst (`git pull`). Das erste Update auf diese Version
kommt noch nach der alten Regel (sofort); ab dann gilt das Fenster. Einmal von Hand prüfen:

1. `cd ~/wibosim && git status` – sind `docker-compose.yml` oder Skripte lokal geändert (z. B. NAS-Zeile
   einkommentiert), scheitert `git pull --ff-only` still und die neuen Skripte kommen nie an. Dann:
   `git stash && git pull --ff-only && git stash pop` (bei Konflikten die eigene Zeile von Hand wieder eintragen).
   Besser für Dauer: eigene Einträge in eine `docker-compose.override.yml` legen, die Git nicht kennt.
2. `git log -1 --oneline` und `ls scripts/lib-update.sh` – die neuen Skripte sind da.
3. Steht in `.env` noch `AUTOUPDATE_WINDOW=…`, gilt es zusätzlich (nach Uhrzeit des Pi). Am einfachsten löschen und
   das Fenster nur noch im Admin-Menü einstellen.
4. `systemctl list-timers wibosim-update.timer` – der Timer läuft. (Mit cron: `crontab -l | grep auto-update`.)
5. Nach dem nächsten Update im Admin-Menü **Protokoll → Update** öffnen: „Update-Skript zuletzt …“ muss erscheinen.
   Bleibt es bei „hat sich noch nie gemeldet“: `docker exec wibosim wget -qO- --post-data '{}' --header
   'Content-Type: application/json' http://127.0.0.1:8086/api/ops/update-ok` von Hand ausführen – das muss JSON liefern.
6. Optional die Test-Instanz anlegen (unten).

### Was tun, wenn …

- **… eine wichtige Korrektur nicht bis zur Nacht warten kann?** Admin-Menü → Protokoll → Update → „Jetzt einspielen“.
  Oder als Entwickler die Version im Changelog mit `urgent: true` markieren.
- **… es wieder sofort einspielen soll (z. B. am Testabend)?** Einstellung „Sofort einspielen“ an.
- **… eine Version Fehler macht, aber gesund meldet?** „Zurücksetzen …“ im Admin-Menü oder `./scripts/rollback.sh --vorher`.
  Die Version wird übersprungen, bis eine neuere kommt.
- **… die neue Version Daten kaputt gemacht hat?** „Zurücksetzen …“ mit Häkchen „auch den Spielstand“ oder
  `./scripts/rollback.sh --vorher --mit-daten`. Ältere Sicherungen: `./scripts/rollback.sh --restore <datei>`.
- **… das Admin-Menü „wartet“ zeigt, obwohl das Fenster offen ist?** Sind Spieler online, kommt zuerst der Hinweis; das
  Update folgt beim nächsten Lauf nach Ablauf der Hinweiszeit. Läuft „Börse neu aufsetzen“, wird gewartet.
- **… „Update-Skript: zuletzt vor über 20 Minuten“ dasteht?** Timer prüfen (`systemctl status wibosim-update.timer`,
  `journalctl -u wibosim-update -n 50`), dann `autoupdate.log`. Kein Internet: es wird nur nichts geholt.
- **… „Sicherung vor dem Update fehlgeschlagen“ gemeldet wird?** Meist voller Speicher: `df -h`, alte Images
  `docker image prune`, alte Sicherungen löschen. Danach versucht es der nächste Lauf erneut.
- **… alles hängt?** `docker compose logs --tail 200`, `cat autoupdate.log`, notfalls `touch .autoupdate-pause` und
  von Hand `./scripts/rollback.sh`.

## WiBoSim als App und Push-Benachrichtigungen

Spieler können WiBoSim auf iPhone, iPad, Android und am Computer als App auf den Home-Bildschirm legen und bekommen
echte Push-Benachrichtigungen, auch wenn die App zu ist (`server/src/webpush.js`, `server/public/sw.js`,
`server/public/js/pwa.js`). Es gibt keine neue Abhängigkeit: Verschlüsselung (RFC 8291) und Anmeldung beim Push-Dienst
(VAPID, RFC 8292) macht der Server mit `node:crypto`.

**Was auf dem Pi nötig ist**

- **HTTPS ist Pflicht.** Service Worker und Push gibt es nur über HTTPS, und das Zertifikat muss das Gerät als gültig
  ansehen. Caddy (`docker compose --profile https up -d`) liefert HTTPS. Mit `tls internal` (Caddyfile) stammt das
  Zertifikat von Caddys eigener Stelle: deren Stammzertifikat (`/data/caddy/pki/authorities/local/root.crt` im Volume
  `caddy-data`) muss auf jedem Gerät installiert **und** vertraut sein (iPhone: Profil installieren, dann Einstellungen →
  Allgemein → Info → Zertifikatsvertrauenseinstellungen → „Volles Vertrauen“). Ohne das meldet der Browser keinen
  Service Worker an und der Abschnitt „Auf diesem Gerät“ zeigt „nicht unterstützt“. Einfacher für viele Spieler: ein
  öffentlicher Name mit echtem Zertifikat (Caddy holt es selbst, wenn der Name auf den Pi zeigt).
- **Ausgehend** muss der Pi die Push-Dienste erreichen: `web.push.apple.com` (bzw. `*.push.apple.com`),
  `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com` (alle über Port 443). Andere Ziele
  nimmt der Server nicht an (Schutz davor, dass ein Abo auf Rechner im Heimnetz zeigt).
- **Adresse des Spiels:** Unter Admin → Einstellungen → E-Mail „Adresse des Spiels“ die https-Adresse eintragen (oder
  unter „Push-Benachrichtigungen“ den Kontakt). Sie geht als VAPID-Kontakt (`sub`) an Apple, Google usw. Steht dort
  `https://localhost`, lehnen manche Dienste ab. Keine private E-Mail-Adresse nötig.
- **Schlüssel:** Beim ersten Start legt der Server `vapid.json` im Datenverzeichnis an (`/data/vapid.json`, nur für den
  Server-Benutzer lesbar). Er gehört nicht ins Repository. Die täglichen Sicherungen enthalten nur die Datenbank – die
  Datei daher **einmal von Hand sichern** (sie ändert sich nie): `docker cp wibosim:/data/vapid.json ~/wibosim-vapid.json`.
  Geht sie verloren, entsteht ein neues Schlüsselpaar und alle Spieler müssen Push neu einschalten (die Abos in der
  Datenbank werden ungültig und beim ersten Versuch entfernt). Alternativ die Schlüssel in `.env` setzen:
  `VAPID_PUBLIC_KEY=…` und `VAPID_PRIVATE_KEY=…` (base64url, Rohschlüssel; die Umgebung hat Vorrang vor der Datei).
- **Einstellungen** (Admin → Einstellungen → Datenpflege & Betrieb → Push-Benachrichtigungen): an/aus
  (`WEB_PUSH=off` schaltet die Vorgabe ab), höchstens N Pushes je Spieler und Stunde (Standard 12, `PUSH_PER_HOUR`),
  Kontakt (`VAPID_SUBJECT`). Die Test-Instanz pusht nie.
- **Admin → Protokoll & Sicherungen → Push-Benachrichtigungen:** Zahl der Abos, gesendete und fehlgeschlagene Pushes
  seit dem Start, letzter Fehler, „Test-Push an mich“ (vorher auf dem eigenen Gerät Push einschalten).

**Wann gepusht wird:** Nur Meldungen, die der Spieler in Einstellungen → Benachrichtigungen in der Spalte „Push“
eingeschaltet hat; Ruhezeiten gelten. Hat der Spieler WiBoSim gerade sichtbar offen (irgendein Gerät, Tab im
Vordergrund – das meldet der Client ohnehin für den Delta-Takt), kommt kein Push, der Hinweis erscheint im Spiel.
Antwortet der Push-Dienst mit 404 oder 410, ist das Abo abgelaufen und wird entfernt.

- **Private Nachrichten:** eigene Zeile „Private Nachrichten“ (nur Push, Vorgabe an) mit Auswahl „Nur den Absender“
  (Vorgabe, damit auf dem Sperrbildschirm kein Inhalt steht) oder „Absender und Textanfang“. Kein Push von blockierten, gesperrten oder stummgeschalteten Absendern und nicht,
  solange der Empfänger eine Nachricht dieses Absenders gemeldet hat und die Meldung offen ist. Mehrere Nachrichten
  derselben Unterhaltung werden gebündelt: die erste sofort, danach höchstens ein Push je zwei Minuten
  („3 neue Nachrichten von …“). Ruhezeit und Grenze je Stunde gelten. Ein Tipp öffnet die Unterhaltung.
- **Margin** (Auslastung über 80 %, Margin Call, Depot gesperrt/entsperrt): Pflichtmeldung, kommt auch in der
  Ruhezeit und über der Grenze je Stunde, aber je Stufe höchstens alle 30 Minuten (Dringlichkeit „high“, Ziel Depot).

**Sicherheit der Abos:** Erneuert der Browser ein Abo von sich aus (`pushsubscriptionchange`), meldet der Service Worker
das neue ohne Anmeldung an `/api/push/renew`. Das geht nur mit dem Erneuerungs-Geheimnis, das das Gerät beim Einschalten
bekommen hat (im Browser in IndexedDB, am Server nur als Hash), nur beim selben Push-Dienst und höchstens zehnmal in
zehn Minuten je Anschluss. Der Server folgt beim Zustellen keinen Weiterleitungen. Passwortwechsel und „Überall abmelden“
lassen die Abos bestehen (Abmelden auf einem Gerät löst dieses Gerät); „Konto löschen“ und eine Sperre durch die
Spielleitung entfernen alle Abos des Kontos. Geräte aus der Zeit vor dem Geheimnis holen es beim nächsten Öffnen der App.

**Service Worker und Updates:** Der Service Worker (`/sw.js`, `Cache-Control: no-cache`, `Service-Worker-Allowed: /`)
speichert bewusst keine App-Dateien – nur eine kleine Offline-Seite und das Symbol. Nach einem Update holt der Browser
alles wie bisher frisch vom Server; eine neue `sw.js` übernimmt sofort (skipWaiting, clients.claim).

**Was tun, wenn …**

- **… im Abschnitt „Auf diesem Gerät“ „nicht unterstützt“ steht?** Meist kein gültiges HTTPS (siehe oben) oder ein alter
  Browser. Auf dem iPhone: nur als Home-Bildschirm-App und ab iOS 16.4.
- **… der Test-Push nicht ankommt?** Admin-Karte „Letzter Fehler“ ansehen. Antwort 403: Kontakt/Schlüssel prüfen;
  keine Verbindung: Pi erreicht den Push-Dienst nicht (Firewall, DNS). Auf dem Gerät: Mitteilungen für WiBoSim erlaubt?
  Fokus/Nicht stören aus?

## reMarkable (Morgenausgabe als PDF)

Spieler können ihr reMarkable koppeln und bekommen morgens den „Wiborischen Kurier“ und montags den Wochenplan als PDF
(Einzelheiten: `docs/REMARKABLE.md`). Einmalig auf dem Pi:

- **Schlüssel** in `.env` eintragen und neu starten:
  `echo "WIBOSIM_SECRET_KEY=$(openssl rand -hex 32)" >> .env && docker compose up -d`.
  Er verschlüsselt die Zugangsdaten zur reMarkable-Cloud in der Datenbank und steht bewusst nicht im Datenverzeichnis.
  **Mit sichern** (z. B. im Passwort-Manager): Ohne ihn lassen sich die gespeicherten Kopplungen nicht mehr öffnen; nach
  einem Wechsel müssen alle Spieler neu koppeln (die Admin-Karte zeigt, wie viele betroffen sind).
- **Netz:** ausgehend HTTPS zu `webapp-prod.cloud.remarkable.engineering`, `internal.cloud.remarkable.com` und
  `document-storage-production-dot-remarkable-production.appspot.com`. Eine Firewall-Freigabe für diese Namen genügt.
- **Programm:** rmapi ist im Image (`/usr/local/bin/rmapi`, Version und Prüfsumme im `Dockerfile`). Beim Selbstbauen
  lädt der Build es von GitHub; die Prüfsumme muss stimmen, sonst bricht der Build ab.
- **Prüfen:** Admin → Betrieb → Karte „reMarkable“ zeigt „Schlüssel eingerichtet“ und „Programm vorhanden“. Im eigenen
  Profil → Selten gebraucht → „reMarkable koppeln“ → „Jetzt testweise senden“.
- **Abschalten:** Admin → Einstellungen → Datenpflege & Betrieb → reMarkable, oder `REMARKABLE=off` in `.env`. Die
  Test-Instanz sendet nie.
- **Wenn es hakt:** Die Schnittstelle ist inoffiziell. Fehler stehen nur als Zahl je Art in der Admin-Karte
  („Cloud nicht erreichbar“, „Zeitüberschreitung“, „Kopplung abgelaufen“ …); im Protokoll erscheint höchstens
  `[remarkable] Morgenausgabe nicht übertragen (netz)` – ohne Zugangsdaten. Das Spiel läuft in jedem Fall weiter.
  Fällt der Versand für alle aus, ist meist eine neue rmapi-Version nötig (Dockerfile: `RMAPI_VERSION` und Prüfsummen).

## Test-Instanz auf dem Pi

Eine zweite, unabhängige Instanz zum Ausprobieren einer neuen Version mit echten Daten – während die Live-Instanz noch
auf ihr Update-Fenster wartet. Dienst `wibosim-test` in `docker-compose.yml` (Profil `test`, startet nur auf Wunsch):

- eigener Port **8087** (`WIBOSIM_TEST_PORT`), eigenes Volume `wibosim-test-data`, höchstens 320 MB Speicher;
- Image-Tag `WIBOSIM_TEST_TAG` (Standard `latest`, also die neueste geholte Version; z. B. `sha-abc1234` für eine bestimmte);
- beim ersten Start kopiert sie die **neueste Sicherung** der Live-Instanz als Spielstand (das Live-Volume ist nur lesend
  als `/live` eingebunden; kopiert wird nie die laufende Datenbank) und deren `settings.json`;
- **abgeschaltet:** E-Mails, Push-Benachrichtigungen, Taby, Sicherung außer Haus, Update-Hinweis von GitHub;
- im Kopf steht deutlich **TESTINSTANZ**, der Fenstertitel beginnt mit „TEST“.

```bash
cd ~/wibosim
docker compose --profile test up -d wibosim-test        # starten → http://<pi>:8087
docker compose --profile test logs -f wibosim-test      # zusehen
docker compose --profile test stop wibosim-test         # stoppen (Spielstand der Kopie bleibt)
```

Aktualisieren:

```bash
docker compose --profile test pull wibosim-test && docker compose --profile test up -d wibosim-test    # neueste Version
WIBOSIM_TEST_TAG=sha-abc1234 docker compose --profile test up -d wibosim-test                           # bestimmte Version
# frische Kopie der Live-Daten (neueste Sicherung) beim nächsten Start:
docker compose --profile test run --rm --no-deps --entrypoint touch wibosim-test /data/.neu-kopieren
docker compose --profile test restart wibosim-test
# ganz entfernen (samt Daten der Kopie):
docker compose --profile test rm -sf wibosim-test && docker volume rm wibosim_wibosim-test-data
```

Für eine aktuelle Kopie vorher im Admin-Menü der Live-Instanz **Protokoll → Sicherungen → Jetzt sichern** drücken.
Anmelden mit denselben Konten wie live (andere Adresse, daher neu anmelden). Was in der Test-Instanz passiert, wirkt
nie auf das echte Spiel. Der automatische Update-Timer kümmert sich nur um die Live-Instanz.

## Umstellung auf Echtzeit (0.88, einmalig)

Seit 0.88 gibt es nur noch den Echtzeit-Kalender (Spieljahr 252 Handelstage, Quartal 63, Saison 91 Tage). Beim ersten
Start der neuen Version passiert auf dem Pi (Live- wie Test-Instanz) automatisch:

1. `settings.json` enthält noch `timeMode: "hybrid"` → die Echtzeit-Voreinstellungen werden übernommen und gespeichert
   (Log: `[einstellungen] Zeitmodus „Hybrid (intern)“ auf Echtzeit umgestellt …`). Ein `TIME_MODE` in `.env` oder
   `docker-compose.yml` wird ignoriert (Hinweis im Log).
2. Beim Laden des Spielstands (`server/src/game/timemigrate.js`): nächste Quartalszahlen, Absicherungen, Firmen- und
   Marktanleihen werden ×3 gestreckt (Restlaufzeit), laufende Projektstufen behalten ihren angekündigten Termin
   (ebenfalls gestreckt), danach gelten eigene Laufzeiten je Stufe. Krisenfristen, Haltefristen, Handelsfenster,
   Investorentag, Hebelprodukte, Battles, Turniere und Abstimmungen bleiben, ebenso das Ende der laufenden Saison.
   Log und Admin-Protokoll: `Welt auf Echtzeit umgestellt (vorher hybrid) …`.
3. Der Spielstand merkt sich danach `core.timeMode = "realtime"`; weitere Neustarts stellen nichts mehr um.

Ein Spielstand ohne Vermerk und ohne gespeicherten Zeitmodus wird am Abstand der letzten Quartalsberichte erkannt.
Probe vorher: Test-Instanz mit frischer Kopie starten und das Log ansehen.

Die schnelle Uhr für Entwicklung und Messläufe (`TIME_MODE=turbo|hybrid`, `DAY_MS`) gilt nur mit `NODE_ENV=test` oder
`WIBO_DEV_CLOCK=1`.

## Mehrfachkonten

Unter **Bot-Erkennung & Agenten → Mehrfachkonten** stehen Kontenpaare, die auffällig zusammenhängen
(`server/src/multiacct.js`). Es wird **nie automatisch gesperrt**. Je Paar gibt es einen Punktwert (bis 100) mit
Begründung:

| Signal | Punkte (höchstens) |
|---|---|
| gleiche Geräte-Kennung (zufällige Kennung im Browser) | 50 |
| gleicher Anschluss (IP), mehrere gemeinsame Anschlüsse zählen mehr | 40 |
| Werte-Verschiebung: gegenseitige Orders abseits des Mittelkurses, netto ab 1.000 € in eine Richtung | 45 |
| auffällig häufiger Handel miteinander (ab 6 Geschäften an mehreren Tagen) | 10 |
| Einzahlungen in den Clan-Fonds des anderen (ab 5.000 €), Verluste beim Auszahlen | 30 |
| Battle-Absprachen: mindestens 3 Battles, fast immer derselbe Sieger; mehrfach abgebrochen | 35 |
| zeitlich gekoppelte Anmeldungen (beide innerhalb weniger Minuten, in mindestens 3 verschiedenen Stunden) | 25 |

Sind an einem Anschluss mehr als acht Konten (Schule, Firma, Mobilfunk), zählt er nicht. Der Admin markiert ein Paar als
„gesehen“ oder „okay“ (z. B. Geschwister); ein „okay“-Paar erscheint erst wieder, wenn sein Punktwert um 20 steigt.
Markierungen stehen im Audit-Log (`multiMark`). „Okay“ ändert nur die Liste – Sperren hebt erst eine **Freigabe** auf.

### Gemeinsamer Anschluss: Meldung, Antrag, Freigabe

Familien, WGs und Schulen spielen oft hinter einer IP-Adresse. Ohne Freigabe gelten zwischen solchen Konten die Sperren
wegen gleichen Anschlusses (`game.sharedIp`): kein Einladungs-Bonus, keine Firmenverträge, keine Aktionärsanträge gegen
die Gründergruppe, kein Abwerben, und die Börsenaufsicht meldet wiederholten Handel (`multiaccount`).

- **Meldung:** Taucht ein neues Kontenpaar mit gleichem Anschluss auf, bekommen alle Admins eine Nachricht im Posteingang
  (wie andere Meldungen der Spielleitung, je nach Einstellung auch als Push) mit beiden Namen, seit wann und weiteren
  Signalen. Je Paar einmal (bis die Markierung entfernt wird), gebündelt höchstens alle 10 Minuten, nicht für freigegebene
  oder als „okay“ markierte Paare. Abschaltbar: `guardMultiNotify`.
- **Antrag:** Spieler sehen unter *Profil & Einstellungen* „Ein anderes Konto spielt von deinem Anschluss“ – nie einen Namen,
  keine Anzahl – und können eine Freigabe beantragen (Grund + kurzer Text, gefiltert wie andere Freitexte). Der Antrag hängt am
  Anschluss-Hash. Erst wenn beide Konten eines Paars beantragt haben, erscheint das Paar als **Antrag** (mit Nachricht an die
  Admins). Zurückziehen jederzeit. Abschaltbar: `guardIpRequests`.
- **Freigabe:** je Paar *Freigeben …* (bis Saisonende, 30 Tage oder unbefristet) oder *Ablehnen …* (Begründung nur im
  Audit-Log, die Spieler bekommen eine neutrale Nachricht). `sharedIp()` liefert für freigegebene Paare `false` – alle
  Aufrufer (Einladungen, Börsenaufsicht, Firmenmarkt, Firmen-Nähe, Aktionärsanträge, Abwerben) folgen damit automatisch.
  Audit: `multiAllow`, `multiReject`, `multiAllowEnd`, `multiAllowLost`, `multiGroupAllow`, `multiGroupEnd`, `multiRequest`.
- **Betrugsschutz:** Die Freigabe gilt nur für das Signal „gleicher Anschluss“. Kommt Werte-Verschiebung, Clan-Fonds oder
  Battle-Absprache neu dazu oder steigt der Punktwert ohne den Anschluss um 20, fällt die Freigabe weg, das Paar ist wieder
  offen und die Admins bekommen eine Nachricht.
- **Gruppen:** Hängen mindestens `guardGroupMin` Konten (Standard 5) am selben Anschluss-Hash, zeigt die Liste eine Gruppe
  statt vieler Paare. *Ganzen Anschluss freigeben …* mit Bezeichnung (z. B. „Schule“) und Frist gilt für alle Paare dort;
  jedes Paar fällt bei neuen Auffälligkeiten einzeln heraus. Gespeichert wird nur der Hash, nie die IP.

Gespeichert (im Meta-Eintrag `guardMulti`): Anträge (Grund, Text, Anschluss-Hashes) so lange wie die Kennungen,
Freigaben bis Fristende, Meldungen und Ablehnungen `guardKeepDays` Tage. Der Diagnose-Export (`missbrauch`) enthält davon nur
Zählungen, keine Hashes oder Namen. Der Datenexport des Spielers enthält den eigenen Antrag.

**Datenschutz:** Gespeichert werden nur Hashes der Kennungen (mit einem geheimen, zufälligen Salz je Installation) und
Zeitpunkte, höchstens 60 je Konto und höchstens so lange wie eingestellt (Standard 30 Tage, dann gelöscht). Keine
IP-Adressen, keine Browser-Kennungen im Klartext. Rivalen sind ausgenommen. Einstellungen unter **Einstellungen →
Aufsicht & Sicherheit → Mehrfachkonten** (abschaltbar, auch mit `MULTI_DETECT=off`).

## Browser-Smoketest

`server/scripts/smoke.mjs` startet einen eigenen Server mit frischen Testdaten und der internen schnellen Uhr (`NODE_ENV=test`, freier Port, temporärer
Datenordner), registriert einen Spieler, öffnet alle Hauptansichten auf Desktop (1440 px) und iPhone-Größe, gibt eine
Order über das Orderticket auf und öffnet die Admin-Hauptseiten. Jeder Seitenfehler und jede Fehlermeldung in der
Browser-Konsole lässt ihn scheitern.

```bash
cd server
node scripts/smoke.mjs                      # beide Größen
node scripts/smoke.mjs --only phone --shots /tmp/smoke   # nur iPhone, mit Bildschirmfotos
```

Braucht Playwright mit Chromium (`npm i --no-save playwright && npx playwright install chromium`). In der CI läuft er
als eigener Job `smoke` parallel zu den Unit-Tests (Chromium wird zwischengespeichert); das Image wird nur gebaut, wenn
beide grün sind. Bei einem Fehlschlag liegen die Bildschirmfotos als Artefakt `smoke-screenshots` am Lauf.

## Lasttest

`server/scripts/loadtest.mjs` simuliert N Spieler und zusätzlich Gäste per WebSocket. Die Spieler registrieren sich,
melden sich mit dem Token an, wechseln Ansichten (Kurs abonnieren, Unternehmen, Chart, Rangliste, Zeitung, Parlament,
Kalender, Briefing, Depot, Journal, „Mein Tag“) und handeln (Limit-, Market-Orders, Verkäufe, Stornos). Dabei verhalten
sie sich wie der Browser-Client: Origin-Header, „clientEnv“, Eingabezähler, unregelmäßige Denkpausen von im Mittel 4 s.
Die Bot-Erkennung bleibt eingeschaltet.

```bash
cd server
node scripts/loadtest.mjs --players 30 --duration 180            # eigener Server mit frischer Welt (Turbo)
node scripts/loadtest.mjs --players 50 --data /pfad/zur/datenkopie   # Kopie eines Spielstands als Vorlage
node scripts/loadtest.mjs --players 50 --day-ms 60000            # kurze Handelstage: misst auch den Börsenschluss
node scripts/loadtest.mjs --url http://127.0.0.1:8086 --pid 1234 --data /data --players 10   # laufender Server
```

Weitere Schalter: `--guests`, `--think` (ms), `--warmup`, `--mode turbo|hybrid` (interne schnelle Uhr, der Testserver
läuft dafür mit `WIBO_DEV_CLOCK=1`), `--port`, `--json datei`,
`--prof ordner` (CPU-Profil des Servers), `--pi-factor`, `--keep`, `--no-delta` (alter Client), `--hidden 0.3`
(Anteil der Tabs im Hintergrund), `--no-deflate`, `--server-env NAME=wert,…` (Umgebung des Testservers).

Ohne `--url` startet das Skript einen eigenen Server auf einem freien Port und mit einer eigenen Datenkopie. Das
Original wird nie verändert. CPU und RSS werden dann direkt aus `/proc` gelesen.

Gemessen werden:

- Antwortzeit und Antwortgröße je Befehl
- Abstand der Marktdaten beim Client
- Taktdauer laut Server, aus dem neuen Histogramm `wibosim_tick_duration_ms` in `/metrics`
- Antwortzeit von `/api/health`
- Datenmenge je Client, aufgeteilt nach Nachrichtentyp
- CPU und Speicher des Servers
- Größe von Datenbank, WAL und Sicherungen

Gegen einen echten Server, etwa den Pi selbst, darf der Test nur mit Absicht laufen: Er legt Konten an.

### Messung (Dezember 2026, Version 0.50.0 und Korrekturen dieser Runde)

Messrechner: Xeon mit 2,3 GHz und 4 Kernen. Lastgenerator und Server liefen auf derselben Maschine über Loopback. Die
Welt war frisch, Modus Turbo mit **1 s Takt**, also doppelt so viele Takte wie im Standardmodus „Echtzeit-Hybrid“ mit
2 s Takt. Messzeit 180 s nach 15 s Aufwärmen, die ganze Zeit fortlaufender Handel, Denkpause im Mittel 4 s.

| | 30 Spieler + 6 Gäste | 50 Spieler + 10 Gäste |
|---|---|---|
| Anfragen | 1596 (8,8/s), 0 Fehler | 2750 (15,2/s), 0 Fehler |
| Antwortzeit p50 / p95 / p99 / max | 0,8 / 5,3 / 21 / 60 ms | 0,8 / 5,4 / 31 / 92 ms |
| Taktdauer Mittel / p95 / längster | 19 / ≈ 46 / 103 ms | 26 / ≈ 72 / 103 ms |
| Abstand der Marktdaten p50 / p95 | 1018 / 1038 ms | 1023 / 1064 ms |
| CPU Server (Mittel / Spitze, Anteil eines Kerns) | 2 % / 5 % | 3 % / 8 % |
| Speicher (RSS, Spitze) | 245 MB | 248 MB |
| Datenmenge je Client | 54 kB/s | 55 kB/s (gesamt 3,3 MB/s) |

Mit kurzen Handelstagen (`--day-ms 60000`, 50 Spieler, vier Börsenschlüsse in 240 s) war der längste Takt **403 ms**.
Das ist der Börsenschluss mit Tagesabschluss und Sicherung. RSS-Spitze 257 MB, Datenbank etwa 0,4 MB je Handelstag.

**Engpässe und Korrekturen:**

- `fmt()` (Beträge formatieren) baute bei jedem Aufruf einen neuen Zahlenformatierer und war damit rund 40-mal
  langsamer als nötig. Kalender und Briefing formatieren je Aufruf über hundert Beträge. Jetzt gibt es einen
  gemeinsamen Formatierer mit unveränderter Ausgabe. Bei 50 Spielern sank die Antwortzeit des Kalenders (p50) von 2,7
  auf 1,0 ms, die des Briefings von 7,0 auf 2,2 ms.
- Die Takt-Nachrichten (Marktdaten, Orderbuch, Rangliste) werden jetzt einmal kodiert und als derselbe Puffer an alle
  Clients geschickt, statt für jeden Client neu. Zusammen mit der ersten Korrektur sank die mittlere Taktdauer bei 50
  Spielern von 30 auf 26 ms (p95 von ≈ 78 auf ≈ 72 ms).
- Die Marktdaten machten 87 % der Datenmenge aus, etwa 45 kB je Takt und Client. Seit dem Delta-Takt (siehe
  „Datenmenge je Client“ unten) sind es etwa 6 kB.
- Die Rangliste (alle 5 Takte) wächst mit der Spielerzahl: bei 50 Spielern 12–15 kB.

### Was das für den Raspberry Pi bedeutet (Schätzung)

Ein Pi 4 (Cortex-A72, 1,5–1,8 GHz) ist für Node.js je Kern etwa 3- bis 5-mal langsamer als der Messrechner. Der
Lasttest rechnet mit Faktor 4 (`--pi-factor`). Ein Pi 5 liegt eher bei Faktor 2. Daraus folgt für den Standardmodus
(Hybrid, 2 s Takt) mit 50 Spielern:

- **Takt:** im Mittel etwa 100 ms, p95 etwa 300 ms. Das sind 5–15 % des 2-s-Takts, also genug Luft. Der Börsenschluss
  dauert einmal am Tag etwa 1,5 s, dabei verzögert sich ein Takt.
- **CPU:** etwa 6–12 % eines Kerns. Der Pi hat vier Kerne.
- **Speicher:** hängt nicht vom Prozessor ab. Mit etwa 250 MB RSS bei 50 Spielern (Spitze 257 MB) ist das Limit von
  384 MB in `docker-compose.yml` zu etwa zwei Dritteln belegt. Bis etwa 50 Spieler reicht das. Für deutlich mehr
  Spieler sollte das Limit steigen.
- **Netz:** Vor dem Delta-Takt kamen im Hybridmodus etwa 25 kB/s je Client, bei 50 Spielern also etwa 1,4 MB/s. Jetzt
  sind es etwa 4,5 kB/s je Client, bei 50 Spielern und 10 Gästen etwa 0,3 MB/s (≈ 2,2 Mbit/s). Das passt auch durch
  einen DSL-Upload (siehe „Datenmenge je Client“).
- **SD-Karte:** Die Datenbank wächst um einige 100 kB je Handelstag, je nach Handelsvolumen. Die Warnung im Admin
  meldet ungewöhnliches Wachstum.

## Datenmenge je Client (Delta-Takt, Dezember 2026)

Bis Version 0.53 schickte der Server in jedem Takt allen Clients die vollständige Kursliste mit allen festen Feldern
(Name, Branche, Art, Segment …) und die kompletten Konjunkturdaten, etwa 45 kB je Takt. Jetzt gilt:

- **Delta-Takt** (`server/src/netdelta.js`, Client `public/js/mkdelta.js` und `netsync.js`): Der Client meldet beim
  Verbindungsaufbau, dass er Deltas versteht (Nachricht `net`, Protokoll 2). Er bekommt dann ein **Schlüsselbild**
  (die gewohnte Nachricht `market` mit Sequenznummer) und danach je Takt nur die geänderten Felder (`mkd`, etwa 6 kB).
  Häufige Feldnamen stehen dort als Nummer. Feste Felder und Konjunkturdaten erscheinen nur, wenn sie sich ändern.
  Die Nachricht wird weiterhin **einmal für alle** kodiert. Fehlt ein Takt (Sequenznummer springt), fordert der Client
  ein Schlüsselbild an. Bei Verbindung und Wiederverbindung gibt es sofort eines, auf Wunsch zusätzlich alle N Takte.
  Alte Clients, etwa aus dem Browser-Cache, handeln nichts aus und bekommen weiter die volle Liste.
- **Orderbuch** (`book`/`bkd`): ebenfalls als Delta und nur, wenn es sich ändert. Neue Umsätze werden vorne angefügt,
  statt die ganze Umsatzliste neu zu schicken.
- **Rangliste und Depot:** nur, wenn sie sich seit der letzten Sendung an diesen Client geändert haben.
- **Anzeige-Rundung:** Marktstimmung, Branchenstimmung und Zinskurve werden auf vier Nachkommastellen gerundet. Sonst
  zitterten sie in jedem Takt an der sechsten Stelle. Angezeigt werden höchstens zwei Stellen.
- **Tab im Hintergrund:** Der Client meldet `document.visibilityState`. Im Hintergrund gibt es nur alle N Takte ein
  Schlüsselbild, aber kein Orderbuch und keine Rangliste. Beim Zurückkehren schickt der Server sofort ein
  Schlüsselbild.
- **Statische Dateien:** Skripte, Stile, HTML und SVG werden beim ersten Abruf einmal mit Brotli bzw. gzip gepackt
  und im Speicher gehalten (`server/src/staticzip.js`), mit ETag und 304. Die Cache-Regel bleibt `no-cache`: Nach
  einem Update laden alle Clients sofort die neuen Dateien.

Einstellungen im Admin-Menü, Gruppe **Netz**:

| Einstellung | Standard | Bedeutung |
|---|---|---|
| `netDelta` | an | Delta-Takt für Clients, die es können (`NET_DELTA=off` schaltet ihn ab) |
| `netKeyEvery` | 300 | zusätzlich alle … Takte ein Schlüsselbild an alle (0 = nur bei Bedarf) |
| `netBgEvery` | 30 | Tab im Hintergrund: Marktdaten nur alle … Takte (0 = wie im Vordergrund) |
| `netDeflate` | 0 (aus) | WebSocket-Kompression für Nachrichten ab … Bytes; wirkt nach einem Neustart |

`/metrics` zählt gesendete Schlüsselbilder, Deltas und ausgelassene Nachrichten (`wibosim_net_sent_total`) und zeigt
die Größe des letzten Schlüsselbilds und Deltas (`wibosim_net_frame_bytes`) sowie den JS-Heap
(`wibosim_heap_used_bytes`, `wibosim_heap_limit_bytes`).

### Messung vorher/nachher

Gleicher Messrechner wie oben, Turbo mit 1 s Takt, frische Welt, 120 s Messzeit (CPU- und Taktwerte aus zwei
abwechselnden Läufen mit je 90 s, weil der Rechner zeitweise stark ausgelastet war). Der Lasttest misst jetzt auch
die Bytes je Nachrichtentyp und auf der Leitung. Er verhält sich wie der Browser: Er handelt den Delta-Takt aus,
setzt die Deltas zusammen und fordert bei einer Lücke ein Schlüsselbild an. Mit `--no-delta` verhält er sich wie ein
alter Client, mit `--hidden 0.3` liegt ein Drittel der Tabs im Hintergrund, mit `--server-env NET_DEFLATE=1024`
läuft der Server mit Kompression.

Korrektur: Bisher zählte der Lasttest auch Daten, die nach dem Ende der Messung ankamen. Die alten Werte von 54–56 kB/s
lagen deshalb um etwa 10 % zu hoch. Richtig sind etwa 50 kB/s.

| 50 Spieler + 10 Gäste | vorher (0.53.2) | nachher |
|---|---|---|
| Datenmenge je Client | 50 kB/s | **9,3 kB/s** (−82 %) |
| Datenmenge gesamt | 3,0 MB/s | **0,56 MB/s** |
| davon Marktdaten | 44 kB/s (45 kB je Takt) | 6,2 kB/s (6,4 kB je Takt) |
| davon Orderbuch | 3,4 kB/s | 0,65 kB/s |
| mit einem Drittel der Tabs im Hintergrund | – | 7,0 kB/s |
| Taktdauer Mittel / p95 | 11 / ≈ 24 ms | 13–15 / ≈ 25–38 ms |
| CPU Server (Mittel) | 3–4 % | 4 % |
| RSS Spitze / JS-Heap | 252 MB / – | 248 MB / 70 MB |

Mit 30 Spielern sank die Datenmenge von 50 auf 9,3 kB/s je Client, gesamt von 1,8 auf 0,33 MB/s.

Der Delta-Takt kostet je Takt etwa 2–4 ms zusätzlich (Kodieren, Vergleich mit dem vorigen Stand). Über Loopback
kostet das Senden kaum CPU. Über ein echtes Netz spart der Pi dagegen das Verschicken von rund 2,5 MB/s.

**WebSocket-Kompression** (permessage-deflate, Stufe 1, gemessen vor dem Orderbuch-Delta):

| 50 Spieler | ohne | mit (ab 1 kB) |
|---|---|---|
| Delta-Client: Leitung je Client | 11,8 kB/s | 3,7 kB/s |
| alter Client: Leitung je Client | 49,5 kB/s | 11,6 kB/s |
| CPU Server (Mittel) | 3 % | 6–7 % |
| RSS Spitze | 251 MB | 321 MB |

Jede Verbindung hat einen eigenen Kompressor. CPU und Speicher wachsen deshalb mit der Zahl der Clients, und eine
gemeinsam kodierte Nachricht wird für jeden Client einzeln gepackt. Mit 321 MB liegt der Speicher nahe am Limit von
384 MB. Deshalb ist die Kompression standardmäßig **aus**. Sinnvoll ist sie nur bei knapper Leitung, etwa beim Spielen
über einen DSL-Upload, und dann mit höherem `mem_limit`.

**Start der Seite** (iPhone-Größe, „langsames 4G“ mit 1,6 Mbit/s und 150 ms Latenz, CPU 4-fach gedrosselt, ohne Cache,
Median aus drei Läufen):

| | vorher | nachher |
|---|---|---|
| übertragenes JavaScript | 1175 kB | 432 kB |
| übertragenes CSS | 316 kB | 58 kB |
| erste Anzeige (First Contentful Paint) | 6,3 s | 1,0 s |
| Kursliste sichtbar | 9,7 s | 5,3 s |

### Raspberry Pi (Schätzung, Hybrid mit 2 s Takt, 50 Spieler + 10 Gäste)

- **Netz:** etwa 4,5 kB/s je Client, gesamt etwa 0,3 MB/s statt 1,4 MB/s. Tabs im Hintergrund brauchen noch weniger.
- **Takt:** etwa 10–15 ms mehr für das Kodieren, also im Mittel etwa 55–60 ms von 2000 ms. Dafür entfällt das
  Verschicken von rund 1,2 MB/s über die Netzwerkkarte.
- **Speicher:** unverändert etwa 250 MB RSS, davon etwa 70 MB JS-Heap. `docker-compose.yml` setzt jetzt
  `NODE_OPTIONS=--max-old-space-size=192`. So räumt der Garbage Collector auf, bevor der Container an das Limit von
  384 MB stößt. Ändern lässt sich das mit `WIBOSIM_NODE_OPTIONS` in `.env`.
- **Datenbank:** Sie schreibt schon inkrementell, also nur geänderte Spieler und Orders, eine Transaktion je Takt,
  Meta-Daten höchstens einmal je Minute oder bei Änderung. WAL mit `synchronous = NORMAL` und automatischem
  Checkpoint alle 1000 Seiten (≈ 4 MB). Neu ist `journal_size_limit` mit 16 MB: Nach großen Transaktionen
  (Tagesabschluss, Datenpflege) schrumpft die WAL-Datei beim nächsten Checkpoint wieder.


## Schreiblast auf der SD-Karte (Spielstand, Dezember 2026)

Der Saison-Zeitraffer zeigte: Der Meta-Eintrag `stocks` war rund 1,9 MB groß (davon 1,6 MB Intraday-Kerzen) und wurde
bei jeder Änderung des Meta-Stands komplett neu geschrieben, im Turbo also praktisch jede Sekunde. Das sind rund
70 MB je Minute auf die SD-Karte des Pi. Seit dieser Version gilt:

- **Kerzen** stehen in einer eigenen Tabelle `candles` (eine Zeile je Wert und Kerze; so viele wie im Speicher:
  bei Minutenkerzen 1.800 je Wert – ganzer Handelstag samt Abend- und Wochenendhandel, WiboCoin 24 Stunden, `candlecap.js`;
  vorher 300, nach einem Neustart am Nachmittag fehlte dann der Vormittag im Tageschart). Rund 100 Byte je Zeile: bei
  91 Werten etwa 16 MB in der Datenbank (vorher gut 2 MB) und rund 26 MB im Speicher (vorher 7 MB bei 500 Kerzen).
  Geschrieben werden nur neue Kerzen und die zuletzt geänderte. Eine ausgetauschte Liste (Split, Abspaltung,
  Datenpflege) wird für diesen Wert einmal komplett neu geschrieben.
- **Bilanzdaten** (`fund`) stehen im eigenen Meta-Eintrag `stockFund`. Sie ändern sich nur zu Quartalszahlen,
  Ratings und Ähnlichem. Unveränderte Meta-Einträge schreibt der Store ohnehin nicht neu.
- Der **Meta-Stand** wird höchstens alle 5 s geschrieben, auch wenn er sich öfter ändert. Ohne Änderung wird er
  spätestens nach einer Minute geschrieben. Tagesschluss, Beenden und Admin-Aktionen schreiben sofort (`flush(true)`).
  Spieler, Depots, Orders und Ausführungen werden wie bisher in jedem Takt geschrieben.
- **Alte Datenbanken** brauchen nichts: Beim Laden gelten Kerzen und Bilanzdaten im Eintrag `stocks` weiter. Das erste
  Speichern stellt auf das neue Format um. `store.load()` führt beides wieder unter `meta.stocks` zusammen, Werkzeuge
  und Tests sehen also dasselbe wie vorher. Eine neu aufgesetzte Welt (Vorgeschichte) bringt ihre Kerzen im Eintrag
  `stocks` mit; die alten Zeilen der Tabelle `candles` werden dabei gelöscht.
- Achtung beim Zurückgehen auf eine ältere Version ohne Sicherung: Die ältere Version kennt die Tabelle `candles` und
  den Eintrag `stockFund` nicht. Sie verliert die Minutenkerzen und erzeugt die Bilanzdaten neu. Vor einem Update legt
  das Update-Fenster ohnehin eine Sicherung an, mit der man vollständig zurückkehrt.

### Messung vorher/nachher

Gemessen mit `write_bytes` aus `/proc/<pid>/io`: Spiel mit echter SQLite-Datenbank im Turbo, nach drei Stunden Spielzeit
mit 300 Kerzen je Wert, dann 60 s Echtzeit mit einem Takt je Sekunde (wie im Betrieb).

| | vorher (0.73.0) | nachher |
|---|---:|---:|
| Meta-Eintrag `stocks` | 2,18 MB | 0,06 MB (dazu `stockFund` 0,17 MB, selten geändert) |
| geschrieben je Minute | 65,9 MB | 5,3 MB |
| Takt im Mittel / höchstens | 22,7 ms / 153 ms | 9,2 ms / 66 ms |

Der Rest stammt vor allem aus den Depots und Orders je Takt und aus den Einträgen `derivs` und `causes`, wenn sie sich
ändern.

Gegenprobe am echten Server (`node src/index.js`, Turbo, 1-Minuten-Handelstage, frische Datenbank, 220 s nach 20 s
Anlauf): 5,4 MB je Minute `write_bytes`.

## Dauerlauf: Marktprüfungen und Größe des Meta-Stands (Dezember 2026)

`node scripts/soak.mjs` prüft neben den Invarianten jetzt auch den Markt über den ganzen Lauf (`MARKET_LIMITS` in
`server/test/soak-run.js`, Rahmen aus BALANCING.md, bewusst großzügig):

| Prüfung | Warnung | Verstoß (Exit-Code) |
|---|---|---|
| Indexrendite WIBO-10 je Lauf und je Fenster von 15 Tagen | außerhalb 11 % p. a. ± 3 σ | ± 5 σ (σ aus 0,9 % je Tag) |
| Tagesschwankung des Index (auf ein Jahr gerechnet) | außerhalb 0,2–2,0 % je Tag | außerhalb 0,05–3,5 % je Tag |
| Volatilitätsunterbrechungen je Handelstag | über 4 | über 12 |
| Median \|Kurs ÷ innerer Wert − 1\| (Lauf, größter Tag) | über 15 % | über 30 % |
| Bestand des Market Makers ÷ Aktienzahl (Median, größter Einzelwert) | 2 % bzw. 10 % | 8 % bzw. 30 % |

Die Ausgabe steht unter „Marktprüfungen:“ mit `[OK]`, `[HINWEIS]`, `[WARNUNG]` oder `[VERSTOSS]`. Seit Abschnitt 63
(BALANCING.md) sind alle Prüfungen hart – bis auf die Indexrendite unter der Stressprobe: Der Dauerlauf schickt jeden
Abend absichtlich 25 negative Meldungen, jeden zweiten Morgen 10 weitere und eine Lieferkettenfolge (Prüfung der
Eröffnungslücke); dort fällt der Index also erwartbar. Die Indexrendite steht dann als `[HINWEIS]` da („unter der
Meldungsflut erwartet“), ohne Exit-Code. Hart geprüft wird sie im **normalen Nachrichtenmix**:

    node scripts/soak.mjs --days 20 --seed 7 --news mix

Dort sind gute und schlechte Meldungen gleich häufig und gleich stark, die Lieferkettenfolge hat ein zufälliges
Vorzeichen, und die erzwungene Insolvenz oder Sanierung trifft keinen WIBO-10-Wert (sonst kostet sie den Index auf
einen Schlag 10–25 %). Jeder Verstoß (auch die Indexrendite) beendet den Lauf mit Exit-Code 1. Der Test `src/soakmarkt.test.js`
prüft das in vier kurzen Läufen bei jedem Testlauf. Der Abstand zum inneren Wert ist auch unter der Flut hart.

**Reproduzierbar:** Derselbe Startwert liefert dasselbe Ergebnis. Vorher hing der Lauf an der Wanduhr (`Date.now`: Drossel
des Meta-Stands, Wirkungsbudget der Nachrichten, Zeitstempel) – je nach Rechnerlast fiel ein Absturz vor oder nach dem
letzten gesicherten Meta-Stand, und `--days 20 --seed 7` endete bei −42,7 % oder −52,7 %. Jetzt läuft `Date.now` im Lauf auf
der Uhr der Simulation (`test/soak-run.js`) und wird danach zurückgesetzt; ebenso kommen die Kennungen (`uid`) aus dem
Startwert statt aus `crypto` (`util.js setUidSource`, nur im Prüflauf). Gemessen: zwei gleichzeitige Läufe
`--days 20 --seed 7` liefern dieselbe Ausgabe bis auf die Laufzeit.

Der **Meta-Stand** wird gemessen, wie er gespeichert wird (`metaSnapshot({ split: true })`, Kerzen in der Tabelle
`candles`). Über eine ganze Saison (91 Tage, rund 100 Rückzüge im Dauerlauf) wuchs er auf rund 6 MB. Gekürzt wird jetzt:

- **Eingestellte Aktien** (`slimDelisted`, `game/persist.js`): ohne Umsatzband, Bilanzverlauf, Strategie, Ratingverlauf,
  Analystenliste und alte Quartale; Bilanzwerte auf 6 gültige Stellen. Gut 13 KB → rund 2 KB je Wert. „Ehemalige
  Firmen“ zeigt weiter Grund, Kurse, Tagesbalken und Chronik.
- **Chronik** (`chronicle.js`): eingestellte Firmen behalten die 4 neuesten Einträge, „Produkte & Forschung“ je Firma
  die 6 neuesten.
- **Ursachen der Kursbewegung** (`causes.js`): je Wert und Tag 8 statt 30 Ursachen (gezeigt werden 6), im Fenster seit
  Handelsschluss 16 statt 24; eingestellte Werte fallen heraus.
- **Archive**: Telefonkonferenzen 100 statt 160, Firmenmitteilungen 240 statt 300, Direktorengeschäfte 300 statt 400.
  Das Satzgedächtnis der Offline-Texte bleibt bei 48 Sätzen je Zweck (32 senkte die Satzvielfalt zu stark).

Ergebnis `soak.mjs --days 91 --seed 11`: höchstens 3,98 MB (vorher 5,98 MB, Warnungen ab Tag 38), Wachstum zuletzt
rund 19 KB je Tag. Die Tagesreihen des Diagnose-Exports stehen in der eigenen Tabelle `diag_days`, nicht im Meta-Stand.

**Kompakte Form (Dezember 2026, BALANCING.md 63.6):** Die Meta-Einträge in der Datenbank stehen jetzt in Spaltenform
(`server/src/metapack.js`): Listen gleichartiger Objekte mit den Schlüsseln einmal je Liste (`"$k$"`), den Werten je
Eintrag (`"$r$"`) und Zeitstempeln als Abstand zum vorigen Eintrag (`"$t$"`). Verlustfrei; die Ursachen der Kursbewegung
werden mit 7 Nachkommastellen gespeichert. Ergebnis `soak.mjs --days 91 --seed 11`: höchstens 3 518 kB (vorher 4 131 kB),
also 578 kB Reserve unter 4 MB, Wachstum 19,3 kB je Tag. Ältere, ungepackte Einträge lädt der Server unverändert
und schreibt sie beim nächsten Speichern gepackt. **Rückweg:** Eine ältere Server-Version kann den gepackten Stand nicht
lesen (die Listen kämen als Objekte an). Wer zurück muss, spielt die Sicherung von vor dem Update ein
(`/data/backups`, `./scripts/rollback.sh --restore <datei>`).

Dabei gefunden: Kommt ein neuer Wert hinzu (Börsengang, Abspaltung, Anleihe), schreibt `flush` den Meta-Stand jetzt
sofort mit. Vorher konnte die Drossel (5 s) dazwischenliegen; nach einem Absturz stand dann eine zugeteilte Position in
einem Wert, den der geladene Stand nicht kannte (Dauerlauf: „unbekanntes Symbol“ nach Absturz).

## Tägliche Sicherung ohne Stillstand

Die tägliche Sicherung (`VACUUM INTO`) lief früher synchron im Tagesabschluss. Das hielt den Takt bis zu 300 ms an,
im Turbo nach jedem Handelstag. Jetzt läuft sie in einem eigenen Thread mit eigener Leseverbindung. Sie schreibt erst in eine
Zwischendatei `wibosim-<Datum>.db.<pid>-<n>.tmp` und benennt die Datei danach um, eine halbe Datei wird also nie verwendet. Gibt es die
Sicherung von heute schon und ist sie jünger als eine Stunde, wird sie übersprungen. Im Echtzeitbetrieb ändert sich
dadurch nichts, im Turbo entsteht höchstens eine Sicherung je Stunde. Fehler stehen im Server-Log
(`[backup] Tägliche Sicherung fehlgeschlagen: …`) und in der Admin-Übersicht (`dailyBackup`). Während die Sicherung
läuft, wartet die Datenpflege wie bisher.
## Zwischenkurse für die Anzeige (Kursfluss, Dezember 2026)

Zwischen zwei echten Spieltakten bekommt der Kurschart etwa alle 0,5 s einen Zwischenkurs. Er schwankt zufällig und
kehrt zum echten Kurs zurück (`server/src/displayticks.js`) und bleibt immer innerhalb von Geld und Brief. Er ist **nur
Anzeige**: Orders, Ausführungen, Stopps, Kursalarme, Hebelprodukte, Rangliste und Kurshistorie sehen ihn nie. Der
Server schreibt nichts in den Spielstand und zieht keinen Zufall aus dem Spiel; ein Test vergleicht zwei gleich
gesetzte Spielläufe mit und ohne Zwischenkurse.

Einstellung in der Verwaltung unter **Markt & Handel → „Zwischenkurse für die Anzeige“**: an/aus und Takt (Standard 500 ms,
200–5000 ms). Aus = altes Verhalten. Für den Start ohne Verwaltung gibt es `DISPLAY_TICKS=off` und
`DISPLAY_TICK_MS=…` in der `.env`.

Versand: Der Zwischenkurs wird je Takt einmal je Wert berechnet und geht nur an Clients im Vordergrund, die diesen
Wert geöffnet haben, und nur wenn er sich geändert hat. Eine Nachricht ist etwa 35 Byte groß
(`{"type":"px","s":"ABC","p":12.345}`). `/metrics` zählt `wibosim_display_ticks_total{kind="sent|steps"}` und zeigt
neu auch die Verzögerung der Ereignisschleife (`wibosim_eventloop_delay_ms{q="p50|p99|max"}`, 10-s-Fenster) und den
Speicher der feinen Kerzen (`wibosim_fine_candles_bytes`).

### Lastmessung vorher/nachher

Gleicher Messrechner (4 Kerne), Turbo mit 2 s Takt und Minutenkerzen wie im Hybrid-Betrieb, frische Welt, 20 s
Anlauf und 150 s Messzeit. „Vorher“ = `DISPLAY_TICKS=off`, „nachher“ = an mit 500 ms. Alle Clients haben einen Wert
geöffnet und liegen im Vordergrund (ungünstigster Fall).

| | 60 Clients aus | 60 Clients an | 100 Clients aus | 100 Clients an |
|---|---|---|---|---|
| CPU Server Mittel / Spitze | 3,7 % / 10 % | 3,8 % / 8 % | 3,7 % / 7 % | 4,3 % / 14 % |
| Ereignisschleife p99 (Ø der 10-s-Fenster / höchstens) | 12,0 / 13,5 ms | 11,9 / 13,5 ms | 14,9 / 21 ms | 13,3 / 15 ms |
| Ereignisschleife längste Verzögerung | 93 ms | 56 ms | 98 ms | 101 ms |
| Taktdauer Mittel / p95 | 22 / 49 ms | 19 / 43 ms | 41 / 90 ms | 30 / 73 ms |
| Datenmenge je Client | 6,7 kB/s | 6,7 kB/s | 7,2 kB/s | 7,3 kB/s |
| davon Zwischenkurse | – | 0,03 kB/s (0,94 Nachrichten/s) | – | 0,03 kB/s (0,91 Nachrichten/s) |
| RSS Spitze | 262 MB | 262 MB | 281 MB | 289 MB |

Der p50 der Ereignisschleife liegt in allen Läufen bei 10 ms; das ist die Messauflösung von
`monitorEventLoopDelay`, nicht eine echte Wartezeit. Die Unterschiede bei Taktdauer und längster Verzögerung liegen im
Rauschen (die Läufe „an“ waren teils schneller als „aus“). Messbar ist nur die Datenmenge: rund 30 Byte/s je Client,
also unter 0,5 % des bisherigen Verkehrs. Weniger als 2 Nachrichten je Sekunde kommen an, weil der Zwischenstand nach
dem Runden aufs Kursraster oft gleich bleibt und dann nicht gesendet wird.

**Raspberry Pi 4 (Schätzung, Faktor 4):** Ein Zwischenschritt kostet je geöffnetem Wert eine Zufallszahl und je
Client ein `send` von 35 Byte. Bei 100 Clients sind das etwa 200 kleine Sendungen je Sekunde, auf dem Pi grob 1–2 %
eines Kerns, und etwa 3 kB/s auf der Leitung. Das passt. Eine Drosselung ist nicht nötig. Wird es doch eng (viele
Clients über eine langsame Leitung), hilft zuerst ein längerer Takt (z. B. 1000 ms), sonst ausschalten.

Reproduzieren: `node scripts/loadtest.mjs --players 50 --guests 10 --duration 150 --warmup 20 --mode turbo
--day-ms 5400000 --server-env "TICK_MS=2000,CANDLE_MS=60000,DISPLAY_TICKS=on"` (bzw. `=off`).

