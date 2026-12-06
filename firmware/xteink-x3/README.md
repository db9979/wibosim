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

Alles Weitere – Protokoll, Bitformat, Einstellungen, Fehlersuche, Quellen und was an der Hardware ungewiss ist:
[`docs/INFOMONITOR.md`](../../docs/INFOMONITOR.md).
