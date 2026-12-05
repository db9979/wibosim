# Betrieb: Sicherung außer Haus, Speicherwarnungen, Wiederherstellungsprobe, Ausfall-Meldungen, Mehrfachkonten, Smoketest, Lasttest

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

## Ausfall-Meldungen an die Spielleitung

Der Server prüft jede Minute, ob im Betrieb etwas klemmt (`server/src/sysalerts.js`), und meldet es:

| Was | Wann |
|---|---|
| Sicherung außer Haus | letzte Kopie fehlgeschlagen oder Zielordner nicht bereit (NAS nicht eingehängt …) |
| Wiederherstellungsprobe | letzte Probe fehlgeschlagen |
| Speicherplatz | gleiche Schwellen wie die Speicherwarnungen (SD-Karte und Ziel), zwei Prüfungen in Folge |
| Sprachmodell | länger als X Minuten nicht erreichbar (Sicherung im KI-Leitstand offen bzw. Fehlschläge in Folge), Standard 30 min |
| Fehler im Spieltakt | mindestens N Fehler in 10 Minuten (Standard 5) |
| Spieltakt | Takt dauert im Schnitt länger als die Schwelle (Standard 2500 ms) oder es kommt gar kein Takt mehr |

Wege: **Posteingang** aller Admins (immer), **E-Mail** über den vorhandenen Mailversand (an die Adresse für
Fehlerberichte, sonst an alle Admins mit E-Mail-Adresse) und **Taby**: Die Meldung geht an die Browser der
angemeldeten Admins; wer dort Taby verbunden hat, bekommt eine Taby-Erinnerung. Der Server selbst kennt keine
Taby-Zugangsdaten, und es wird nichts davon gespeichert oder protokolliert.

Entprellung: Dieselbe Meldung kommt höchstens alle N Stunden erneut (Standard 6), solange die Störung anhält. Läuft es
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
Markierungen stehen im Audit-Log (`multiMark`).

**Datenschutz:** Gespeichert werden nur Hashes der Kennungen (mit einem geheimen, zufälligen Salz je Installation) und
Zeitpunkte, höchstens 60 je Konto und höchstens so lange wie eingestellt (Standard 30 Tage, dann gelöscht). Keine
IP-Adressen, keine Browser-Kennungen im Klartext. Rivalen sind ausgenommen. Einstellungen unter **Einstellungen →
Aufsicht & Sicherheit → Mehrfachkonten** (abschaltbar, auch mit `MULTI_DETECT=off`).

## Browser-Smoketest

`server/scripts/smoke.mjs` startet einen eigenen Server mit frischen Testdaten im Turbo-Modus (freier Port, temporärer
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

Weitere Schalter: `--guests`, `--think` (ms), `--warmup`, `--mode turbo|hybrid`, `--port`, `--json datei`,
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

