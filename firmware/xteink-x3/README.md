# WiBoSim-Infomonitor – Firmware für das Xteink X3

PlatformIO-Projekt (Arduino, ESP32-C3). Das Gerät lädt fertig gerenderte Seiten vom WiBoSim-Server und zeigt sie an.

```sh
pio run -e x3                 # bauen → dist/x3/ (manifest.json, Voll- und OTA-Abbild)
pio run -e x3 -t upload       # per USB flashen
```

| Datei | Inhalt |
|---|---|
| `src/main.cpp` | Ablauf: WLAN (Schnellstart, stärkstes bekanntes Netz, neuer Standort), Kopplung, alle Seiten laden, Blättern aus dem Flash, Tasten, Tiefschlaf, OTA-Auslöser, `[zeit]`-Messungen; ab 1.3.0 Selbsttest, Graustufen-Wahl, Teilaktualisierung, Diashow am Netzteil, „Bitte laden“ |
| `src/cache.cpp` | Seiten-Zwischenspeicher im Flash (LittleFS auf der Datenpartition `spiffs`), zuletzt gezeigtes Bild für die Teilaktualisierung (`/shown.bin`, zeilenweiser Vergleich) |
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
  dafür/dagegen/Enthaltung. Bewusst keine Orders.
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

## Serverseitig: Schriftgröße, Querformat, Fußzeile (keine Firmware-Änderung)

- Mindestschrift 17 px und die Einstellung „Schriftgröße“ (Normal/Groß/Sehr groß) sind reine Serversache; das Bildformat bleibt.
- Querformat (Depot im Detail, Kurse, Termine, Merkliste): Der Server dreht das Bild selbst in 528 × 792. Solche Seiten melden
  in `X-Field` nur `ns` (kein Zustandsfeld, keine Uhr-/Countdown-Felder). Eine Firmware muss dafür nichts tun; ältere, die das
  Zustandsfeld fest setzen, treffen dort nur den leeren Randstreifen.
- Fußzeile: `SLEEP_FIELD` {x 20, y 775, w 210, h 17} und die Uhr-Felder sind unverändert.

Alles Weitere – Protokoll, Bitformat, Einstellungen, Fehlersuche, Quellen und was an der Hardware ungewiss ist:
[`docs/INFOMONITOR.md`](../../docs/INFOMONITOR.md).
