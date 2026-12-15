# WiBoSim-Infomonitor – Firmware für das Xteink X3

PlatformIO-Projekt (Arduino, ESP32-C3). Das Gerät lädt fertig gerenderte Seiten vom WiBoSim-Server und zeigt sie an.

```sh
pio run -e x3                 # bauen → dist/x3/ (manifest.json, Voll- und OTA-Abbild)
pio run -e x3 -t upload       # per USB flashen
```

| Datei | Inhalt |
|---|---|
| `src/main.cpp` | Ablauf: WLAN (Schnellstart, stärkstes bekanntes Netz, neuer Standort), Kopplung, alle Seiten laden, Blättern aus dem Flash, Tasten, Tiefschlaf, OTA-Auslöser, `[zeit]`-Messungen; ab 1.3.0 Selbsttest, Graustufen-Wahl, Teilaktualisierung, Diashow am Netzteil, „Bitte laden“ |
| `src/diff.cpp` | ab 1.7.0: Vergleich zweier Ebenen (Bänder, geänderte Pixel) und Wahl der Zeichenart (voll, schnell, Fenster); reines C++, Test `sh test/host_diff.sh` |
| `src/cache.cpp` | Seiten-Zwischenspeicher im Flash (LittleFS auf der Datenpartition `spiffs`, ab 1.8.0 gepackt, SD-Karte als Überlauf), zuletzt gezeigtes Bild für die Teilaktualisierung (`/shown.bin`, zeilenweiser Vergleich) |
| `src/rollback.cpp` | Rückfall nach misslungenem Update: zählt Starts ohne erfolgreichen Abruf, nach 3 zurück auf die vorige App-Partition (ESP-IDF-Rollback + NVS-Zähler) |
| `src/api.cpp` | Geräte-API (Kopplung, Seiten über eine Keep-Alive-Verbindung in RAM oder Flash, OTA mit SHA-256) |
| `src/epd.cpp` | Displaytreiber (UC81xx-Befehlssatz, Werte aus `config.h`), Teilfenster (0x90/0x91/0x92), Graustufen mit wählbarer Wellenform |
| `src/portal.cpp` | Einrichtungs-WLAN „WiBoSim-Monitor“ mit Captive Portal (bis zu 5 WLANs verwalten) |
| `src/settings.cpp` | gespeicherte Einstellungen (NVS), Übernahme des einzelnen WLANs aus 1.0.x |
| `src/screens.cpp` | lokale Bildschirme (Einrichtung, Fehler, Update, Selbsttest, Graustufen-Testbild, „Bitte laden“) |
| `src/hw.cpp` | Tasten (mit Rohspannungen und Gesten), Akku (BQ27220: Ladestand, Spannung, Strom, Temperatur), Laden erkennen, Tiefschlaf |
| `src/config.h` | alle Pins und Einstellungen (per `-D` überschreibbar) |
| `src/lut_gray.h` | Kandidaten-Wellenformen für Graustufen (Quelle und Lizenz in der Datei); Wahl am Gerät, 0 = schwarzweiß |
| `tools/pack.py` | erzeugt nach dem Bauen `dist/<env>/` für Server und Web-Flasher |
| `tools/ca.py` | eigenes Stammzertifikat einbauen |

## Bedienung ab 1.3.0 (Kurzfassung)

| Geste (Gerät wach) | Wirkung |
|---|---|
| Seitentaste kurz | blättern (wie bisher) |
| Seitentaste 0,9–3 s | alle Seiten neu laden (wie bisher) |
| „Weiter“ ≥ 3 s halten | Meldung im Band als erledigt markieren (auch im Spiel-Posteingang gelesen) |
| „Zurück“ ≥ 5 s halten | Selbsttest (ohne gleichzeitig gedrückten Einschaltknopf) |
| Einschaltknopf ≥ 3 s | ausschalten (wie bisher) |

Im Selbsttest: Seitentaste kurz → Spannung der Taste anzeigen; „Weiter“ lang → Graustufen-Wahl; „Zurück“ lang → Bericht
erneut senden; Einschaltknopf kurz oder 3 Minuten nichts → zurück. Seitentasten wecken das Gerät nie aus dem Tiefschlaf.

## Tasten ab 1.3.1

- Seitentasten gehen jetzt auch auf Akku: kein Light-Sleep mehr im Wachfenster (`WIBO_LIGHT_SLEEP 0`; bis 1.3.0 gingen sie
  nur am USB-Kabel). Erst den Einschaltknopf drücken, dann sind die Seitentasten 30 s bereit.
- „frei ab“ = beim Start gemessener Ruhewert − 250 mV (statt fest 2850 mV); ADC-Dämpfung 11 dB ausdrücklich gesetzt.
- Jede deutliche Abweichung einer Leiter geht mit mV und Rohwert beider Leitern, USB und Light-Sleep an den Server
  (`X-Keys`), Ruhewerte bei jedem Abruf (`X-Diag`) – im Spiel unter Gerät › Diagnose › „Tastendrücke (roh)“.
- **Tasten einmessen:** im Spiel „Tasten einmessen“ wählen, Einschaltknopf drücken; das Gerät führt durch bis zu 6
  Seitentasten (Einschaltknopf = fertig), speichert die Zentren im NVS (`wibokeys`) und meldet sie (`POST /api/device/keycal`).
  Zuordnung je Taste (Weiter / Zurück / Neu laden / nichts), Grenzen von Hand und Zurücksetzen im Spiel (`X-Config kt=…`).
- Kein `[E][vfs_api.cpp] open(): … does not exist`-Rauschen mehr im Protokoll (Dateiprüfung über `stat()`).

## Schneller ab 1.3.2

- Seitentaste und Einschaltknopf zeichnen **immer zuerst** eine Kopie aus dem Flash, auch eine ältere
  (`WIBO_CACHE_STALE_MAX_S 0`); das WLAN verbindet sich derweil, danach bedingt nachladen (304 = kein zweites Bild).
- Bis zu 3 Drücke werden während Laden, WLAN-Verbinden und Zeichnen gemerkt; mehrmals „Weiter“ zeichnet nur die Endseite.
  Die Wirkung jedes Drucks (Aktion, übernommen/verworfen, Bildquelle, ms bis zum Bild) geht als `X-Acts` an den Server.
- Planmäßig: angezeigte Seite bedingt, alle übrigen in einem Sammelabruf (`GET /api/device/frames`, `X-Have`;
  `WIBO_BATCH`). Ältere Server: einzeln wie bisher.
- Zwischenspeicher „WBC2“ mit Seitenauswahl und CRC-32, atomares Ersetzen, Beschädigtes wird gelöscht. Ohne Server: Seite
  aus dem Flash mit „Offline - Stand vor …“.
- WLAN ohne Stromsparpausen solange an (`WIBO_WIFI_NO_PS`), kürzere Suche (`WIBO_WIFI_SCAN_MS`).
- Zustandsfeld unten links: der Server zeichnet „Schläft · Einschaltknopf“ mit Mond; nur mit Teilaktualisierung schaltet das
  Gerät es auf „Tasten bereit“ bzw. „lädt Seite N ...“ und vor dem Schlaf zurück (nie per Vollbild).
- Neue RTC-Kennung: nach dem Aufspielen beginnt das Gerät einmal ohne gemerkte Werte (WLAN-Schnellstart, Alter der Kopien).

## Aktionen per Taste ab 1.5.0

- Auf Seiten mit Aktionen (Server schickt `X-Act: <nonce>/<n>/<p>/<e>`) löst ein langer Druck auf eine Seitentaste die
  Aktion aus statt neu zu laden: „Weiter“ 1 s = `n`, „Zurück“ 1 s = `p`, „Zurück“ 3 s (2,5 bis unter 5 s,
  `WIBO_ACT_HOLD2_MS`) = `e` (fehlt `e`, dann `p`). Morgen-Briefing: Tagestipp steigt/fällt; Seite „Abstimmungen“:
  dafür/dagegen/Enthaltung. Keine freie Ordereingabe (später nur die Freigabe einer im Spiel vorbereiteten Order, rein
  serverseitig, siehe docs/INFOMONITOR.md).
- Das Gerät schickt `POST /api/device/act {page, act, nonce}` und holt die Seite danach neu (Bestätigung im Band, z. B.
  „Tipp: steigt – gespeichert“). Der Einschaltknopf löst nie eine Aktion aus (1 s = neu laden).
- `X-Act` je Seite im RTC-Speicher, auch aus dem Sammelabruf (`acts=1`, 7. Feld); `X-Cap: act` bei jedem Seitenabruf.
  Ohne `X-Act` (ältere Server, andere Seiten) bleibt alles wie bisher; „Zurück“ 2,5–5 s wirkt dort wie ein langer Druck.
- Neue RTC-Kennung „WB05“: nach dem Aufspielen beginnt das Gerät einmal ohne gemerkte Werte.
- `dist/` und `.pio/` sind nicht eingecheckt (`.gitignore`); die Abbilder für Server und Web-Flasher baut die CI
  (`server/firmware/xteink-x3/`).

## Ab 1.6.0

- `X-Cap: act,rle,delta,clk`. Bilder im Format bw kommen gepackt (PackBits, im Mittel ≈ 29 % von 52 KB) oder als
  Differenz zur Kopie im Flash (meist unter 2 KB); Prüfsumme `X-Img-Crc` (CRC-32), bei Abweichung volles Bild.
  Entpacken im Datenstrom ohne zweiten Puffer (`src/codec.cpp`, reines C++); Test auf dem Rechner: `sh test/host_codec.sh`
  (g++, Beispieldaten vom Server). Der Flash-Zwischenspeicher bleibt ungepackt.
- WLAN: Adresse aus dem DHCP im RTC (je Netz und Zugangspunkt, 12 h, `WIBO_LEASE_S`), beim Schnellstart fest gesetzt;
  klappt es nicht, einmal mit DHCP. `X-Diag wi`.
- Uhr-Felder (`X-Field`, `X-Now`): Uhrzeit auf „Meldungen“, Countdown im Morgen-Briefing zählt die Firmware selbst weiter
  (eingebaute Schrift, nur per Teilaktualisierung): wach jede Minute, am Netzteil mit Minuten-Wecker ohne WLAN, auf Akku
  beim planmäßigen Aufwachen.
- Kälte nach der Akku-Temperatur (BQ27220; den Fühler des Displays kann die Firmware nicht lesen): unter 10 °C nur volle
  Bilder, unter 0 °C Stufe „Frost“ (`X-Diag cl`).
- Teilaktualisierung ab Werk an (Server schickt `pu=1`, im Spiel abschaltbar).
- Einmessung fragt die Tasten nach Lage ab (links am Rand, rechts am Rand, unten von links nach rechts) und meldet `pos`
  mit – Grundlage der Tastenschilder, die der Server neben die Knöpfe zeichnet.
- Neue RTC-Kennung „WB06“: nach dem Aufspielen beginnt das Gerät einmal ohne gemerkte Werte.

## Neu in 1.9.0

Großer Countdown ohne WLAN für die Seite „Countdown“ (docs/INFOMONITOR.md „Ab Firmware 1.9.0: großer Countdown ohne WLAN“):

- Neues Uhr-Feld `cg` in `X-Field` (`k` = 3): Text „H:MM“ bis zum Ziel `t` (Sekunden seit 1970), Minuten aufgerundet wie
  beim Server; ab 100 Stunden bleibt der Text des Servers. Schriftgröße bis 16 (bisher 3), Flag 4 = waagrecht mittig
  (`screens::stampText`, Parameter `center`). Gezeichnet wie die Uhr-Felder aus 1.6.0 (Teilaktualisierung, wach jede
  Minute, am Netzteil jede Minute ohne WLAN).
- `X-Cap` zusätzlich `cg`. Kein neues RTC-Format (das Feld passt in die bestehende Struktur), keine neuen Einstellungen.
- Ältere Firmware übergeht `cg`; neuere Firmware mit älterem Server bekommt einfach kein solches Feld.
- Gebaut mit `pio run -e x3`: Flash 90,5 % (1 185 702 Byte), RAM 16,8 %.

### Am Gerät prüfen (1.9.0 ist am X3 noch nicht erprobt)

1. Seite „Countdown“ einschalten, Einschaltknopf: Die großen Ziffern springen zum Minutenwechsel um (Teilbild), ohne dass
   das übrige Bild flackert; `X-Diag tk` zählt mit.
2. Am Netzteil: jede Minute ein Teilbild ohne WLAN; auf Akku nur beim planmäßigen Aufwachen.
3. Lesbarkeit aus 2–3 m, Geisterbilder nach vielen Teilbildern (volles Bild nach N Teilbildern greift wie bisher).

## Neu in 1.8.0

Ziel: Speicher ausnutzen, seltener ins WLAN. Neu verhandelt über `X-Cap: …,ttl,p20`; ältere Server bleiben wie bisher
(12 Plätze, alte Frische-Regel). Ausführlich: [`docs/INFOMONITOR.md`](../../docs/INFOMONITOR.md#ab-firmware-180-cache-auf-sd-karte-und-vorabladen).

- **Gepackt im Flash** (Format „WBC3“): Kopien werden mit PackBits gepackt (`codec::pack`, gleiches Verfahren wie `z=1`),
  typisch 13–19 KB statt 52 KB je Seite; CRC32 über die entpackte Ebene, Schreiben über `.tmp` und Umbenennen. Alte Kopien
  (WBC1/2) bleiben lesbar.
- **SD-Karte als Überlauf** (`WIBO_SD`, CS `WIBO_PIN_SD_CS`, ab Werk −1 = aus; zum Prüfen mit `-D WIBO_PIN_SD_CS=12` bauen, Ordner `/wibosim`): nur eingebunden, wenn der Flash unter
  `WIBO_FLASH_MIN_FREE` (64 KB) fallen würde oder schon Kopien auf der Karte liegen; nie formatiert; nach 3 Fehlern 48
  Aufwachen Pause. Ohne Karte merkt man nichts.
- **20 Plätze** (`WIBO_CACHE_MAX_PAGES`, vorher 12) mit Unterseiten, bis 16 Unterseiten je Abruf.
- **Gültigkeit vom Server** (`X-Ttl`, 11. Feld im Sammelabruf mit `ttl=1`): statische Seiten bis Mitternacht, sonst
  2 × Takt; so lange blättert das Gerät ohne WLAN.
- **Vorige Seite im RAM** (`WIBO_PREFETCH_PREV`): neben der nächsten auch die vorige Seite vorladen („Zurück“ ohne Flash).
- **„Stand vor …“** auch nach einem Neustart richtig (Server-Zeit im Kopf der Kopie).
- `X-Diag` sk, sn, sm, fk, cb, cw, ol, on; RTC-Kennung „WB08“ (einmal ohne gemerkte Werte, Kopien bleiben). Hauptschleife
  mit 12 KB Stack.

### Am Gerät prüfen (1.8.0 ist am X3 noch nicht erprobt)

1. Ohne Karte: `X-Diag sk=0` oder `4`, keine Verzögerung beim Aufwachen, `fk` (freier Flash) bleibt über 64 KB.
2. Gepackte Kopien: `cb` (Größe) ≈ 13–19 KB, `cw` (Schreibdauer) notieren; Blättern über alle Seiten ohne WLAN (`ol` steigt,
   `on` kaum).
3. Mit Karte (FAT32): erst wenn der Flash voll ist, `[sd]`-Meldungen und `sk=1`; danach Bilder ohne Streifen (geteilter Bus);
   Strom im Tiefschlaf mit Karte vergleichen. Wählt GPIO 12 die Karte nicht, `WIBO_PIN_SD_CS` anpassen oder `WIBO_SD=0`.

## Neu in 1.7.0

Ziel: kürzer wach, schneller blättern. Alles Neue verhandelt das Gerät mit dem Server (`X-Cap: …,fast,bundle,spi`); ältere
Server bzw. 1.6.0-Geräte bleiben wie bisher.

- **SPI 20 MHz** (`WIBO_SPI_HZ`, vorher 10 MHz) für die Bilddaten. Meldet sich das Display nach dem Zeichenbefehl nicht
  (kein BUSY in 25 ms) oder läuft BUSY in die Zeitgrenze, zeichnet der Treiber dasselbe Bild sofort noch einmal mit
  `WIBO_SPI_SAFE_HZ` (10 MHz); das Gerät merkt sich den Rückfall im NVS und bleibt bei 10 MHz. Im Spiel: „SPI-Takt“
  automatisch/sicher (`X-Config sp=20|10`; „sicher“ und wieder „automatisch“ löscht den Rückfall). `WIBO_SPI_AUTO=0` = fest
  der sichere Takt. Kopf `X-Spi` („20“, „10/k“ kein BUSY, „10/b“ BUSY-Zeit, „10/s“ im Spiel sicher, „10/c“ beim Bauen) –
  sichtbar im Spiel (Gerät › SPI-Takt) und im Admin über die Kennwerte (`X-Diag sp`).
- **Schnelles Blättern**: Seitenwechsel per Taste mit eigener Wellenform (Register 0x20–0x24 im KW-Modus: nur
  schwarz→weiß und weiß→schwarz werden getrieben, `WIBO_FAST_FRAMES` = 12 Frames + 2 Ruhe statt ≈ 50 Frames der
  Original-Wellenform), ohne Löschen. Alte Ebene nach 0x10, neue nach 0x13. Volles Bild nach `fn` schnellen Wechseln
  (im Spiel 3/6/10/15, Vorgabe 6, `WIBO_FAST_EVERY`), wenn mehr als 40 % der Pixel wechseln (`WIBO_FAST_MAX_PCT`), wenn die
  Summe der geänderten Prozent seit dem letzten vollen Bild 150 übersteigt (`WIBO_FAST_GHOST_PCT`, Geisterbilder), nach
  der Nachtruhe, nach Hinweisbildern und wie bisher nach Minuten. Graustufen nur im vollen Bild (Graustufen-Betrieb: nie
  schnell). Planmäßige Abrufe ohne Tastendruck zeichnen nie schnell. Im Spiel: „Schnelles Blättern“, „volles Bild nach
  N Seitenwechseln“, „Schnelle Wellenform umgekehrt“ (`X-Config ft`, `fn`, `fx`).
- **Mehrere Fenster** statt eines umschließenden Rechtecks: geänderte Zeilen werden zu Bändern zusammengefasst (Lücke bis
  24 Zeilen gehört dazu, `WIBO_WIN_GAP_ROWS`), höchstens 3 Fenster (`WIBO_WIN_MAX`, die nächstgelegenen werden vereinigt),
  je Fenster nur die geänderten Bytespalten. Ist die Fläche zu groß (`WIBO_PARTIAL_MAX_PCT`), volles bzw. schnelles Bild.
  Mehrere Fenster laufen nacheinander in einer Init-Runde (der Controller behält seinen RAM nach dem Reset nicht).
- **Arbeit während BUSY**: Solange das Display zeichnet (Hunderte ms bis Sekunden), legt das Gerät das Bild als
  „angezeigt“ ab (Kopie im RAM, `/shown.bin`), lädt die **nächste Seite** (wie „Weiter“) aus dem Flash in einen zweiten
  Puffer (52 KB, nur wenn danach noch `WIBO_PREFETCH_RESERVE` = 40 KB am Stück frei sind, sonst ausgelassen, `X-Diag vs`)
  und holt nach einem Tastendruck mit Bild aus dem Netz die Nachbarseiten (`WIBO_BUSY_NET`, ab 15 % Akku). Vor dem WLAN
  gibt das Gerät die RAM-Puffer frei, wenn TLS den Platz braucht. Der Vergleich fürs nächste Bild läuft gegen die Kopie im
  RAM statt gegen den Flash.
- **Ein Abruf statt zwei**: planmäßig holt das Gerät angezeigte Seite und übrige Seiten in einer Anfrage
  (`GET /api/device/bundle`, Kopfzeilen wie `/frame`, Körper wie `/frames?z=1`, angezeigte Seite zuerst). Ältere Server
  antworten 404 – dann etwa einen Tag lang wie bisher getrennt. WLAN aus direkt nach dem letzten Byte (`[zeit] WLAN an
  insgesamt`, `X-Diag wo`).
- **CPU**: 80 MHz beim Warten (BUSY, Tasten), 160 MHz nur für Entpacken, Vergleich, Drehen und Senden (`WIBO_CPU_FAST_MHZ`);
  nie unter 80 MHz (APB-Takt für SPI). Wartezeiten verkürzt (BUSY-Abfrage alle 2 ms, WLAN-Verbindung alle 10 ms).
- **Messungen**: `[zeit] Bild voll|schnell|Teilbild: Übertragung … ms (SPI … MHz), BUSY … ms, nebenher … ms`,
  `[zeit] WLAN an insgesamt …`, `[zeit] Abruf mit Bild …`. `X-Diag`: sp (MHz), sq/sd (schnelle Bilder, Dauer des letzten),
  vh/vs (Vorladen getroffen/ausgelassen), wo (WLAN-Zeit), bu (Abruf mit Bild), hm (kleinster freier Speicher, KB),
  tx/bz (Übertragung/BUSY des letzten Bilds), wk (Fenster). `X-Acts` mit 7. Feld Zeichenart (v voll, s schnell, t
  Teilbild) und Quelle `V` (Vorab-Puffer).
- Neue RTC-Kennung „WB07“: nach dem Aufspielen beginnt das Gerät einmal ohne gemerkte Werte (Kopien im Flash bleiben).

Erwartete Zeiten (gerechnet, nicht gemessen): Übertragung einer Ebene 52 KB bei 10 MHz ≈ 42 ms, bei 20 MHz ≈ 21 ms
(volles Bild schreibt zwei Ebenen: ≈ 84 → 42 ms). Schnelle Wellenform 14 statt ≈ 50 Frames: BUSY etwa ein Drittel
(geschätzt ≈ 1,5 s → 0,5 s, je nach Temperatur und Ein-/Ausschalten der Spannungen). Blättern aus dem Vorab-Puffer spart
Lesen und Prüfsumme aus dem Flash (≈ 50–150 ms). Ein Abruf statt zwei spart je planmäßigem Aufwachen eine HTTP-Runde
(≈ 100–300 ms WLAN-Zeit, je nach TLS und Netz).

### Am Gerät prüfen (1.7.0 ist am X3 noch nicht erprobt)

1. **SPI 20 MHz**: serielle Ausgabe `[epd] bereit (…, SPI 20 MHz)`, Bilder sauber (keine Streifen, keine verschobenen
   Zeilen), kein `SPI-Rückfall gespeichert`. Im Spiel „Gerät meldet: 20 MHz“. Bei Streifen ohne Rückfall: im Spiel „sicher“.
2. **Schnelle Wellenform**: mehrmals blättern – Text schwarz auf weiß (sonst „Schnelle Wellenform umgekehrt“ einschalten
   und melden), Restschatten der vorigen Seite erträglich, nach 6 Wechseln ein volles Bild. Zu blass: `WIBO_FAST_FRAMES`
   erhöhen (15–20), zu viel Schatten: `WIBO_FAST_EVERY` kleiner. `[zeit] Bild schnell` mit BUSY-Zeit notieren.
3. **Mehrere Fenster**: Uhr-Feld oben und Zustandsfeld unten ändern sich – `[epd] Fenster: 2 Fenster …`, keine Reste
   außerhalb der Fenster.
4. **Arbeit während BUSY**: keine Abstürze/Unterspannung beim gleichzeitigen Zeichnen und WLAN (Nachbarseiten nach
   Tastendruck); `X-Diag hm` (kleinster freier Speicher) sollte über 40 KB bleiben; `vh` steigt beim Blättern.
5. **Ein Abruf**: `[zeit] Abruf mit Bild (Seite … und … weitere)` beim planmäßigen Aufwachen, `X-Diag bu=1`, und die
   WLAN-Zeit `wo` gegenüber 1.6.0 (`wm` + Sammelabruf) vergleichen.

## Serverseitig: Schriftgröße, Querformat, Fußzeile (keine Firmware-Änderung)

- Mindestschrift 17 px und die Einstellung „Schriftgröße“ (Normal/Groß/Sehr groß) sind reine Serversache; das Bildformat bleibt.
- Querformat (Depot im Detail, Kurse, Termine, Merkliste): Der Server dreht das Bild selbst in 528 × 792. Solche Seiten melden
  in `X-Field` nur `ns` (kein Zustandsfeld, keine Uhr-/Countdown-Felder). Eine Firmware muss dafür nichts tun; ältere, die das
  Zustandsfeld fest setzen, treffen dort nur den leeren Randstreifen.
- Fußzeile: `SLEEP_FIELD` {x 20, y 775, w 210, h 17} und die Uhr-Felder sind unverändert.

Alles Weitere – Protokoll, Bitformat, Einstellungen, Fehlersuche, Quellen und was an der Hardware ungewiss ist:
[`docs/INFOMONITOR.md`](../../docs/INFOMONITOR.md).
