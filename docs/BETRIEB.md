# Betrieb: Sicherung außer Haus, Speicherwarnungen, Lasttest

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
`--prof ordner` (CPU-Profil des Servers), `--pi-factor`, `--keep`.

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
- **Offen (größter Posten):** Die Marktdaten machen 87 % der Datenmenge aus, etwa 45 kB je Takt und Client. Davon sind
  40 kB die vollständige Kursliste mit festen Feldern wie Name, Branche und Segment, dazu 4,5 kB Konjunkturdaten in
  jedem Takt. Auf dem Pi kostet das Senden über das Netz den größten Teil der CPU-Zeit. Abhilfe wäre, nur geänderte
  Felder zu senden, also Deltas. Das braucht eine Änderung im Client und war für diese Runde zu groß.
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
- **Netz:** Im Hybridmodus kommen etwa 27 kB/s je Client, bei 50 Spielern also etwa 1,4 MB/s (≈ 11 Mbit/s). Im Heimnetz
  ist das kein Problem. Über einen DSL-Upload nach außen wird es eng. Hier ist die Delta-Übertragung der wichtigste
  nächste Schritt.
- **SD-Karte:** Die Datenbank wächst um einige 100 kB je Handelstag, je nach Handelsvolumen. Die Warnung im Admin
  meldet ungewöhnliches Wachstum.
