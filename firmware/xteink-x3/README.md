# WiBoSim-Infomonitor – Firmware für das Xteink X3

PlatformIO-Projekt (Arduino, ESP32-C3). Das Gerät lädt fertig gerenderte Seiten vom WiBoSim-Server und zeigt sie an.

```sh
pio run -e x3                 # bauen → dist/x3/ (manifest.json, Voll- und OTA-Abbild)
pio run -e x3 -t upload       # per USB flashen
```

| Datei | Inhalt |
|---|---|
| `src/main.cpp` | Ablauf: WLAN (Schnellstart, stärkstes bekanntes Netz, neuer Standort), Kopplung, alle Seiten laden, Blättern aus dem Flash, Tasten, Tiefschlaf, OTA-Auslöser, `[zeit]`-Messungen |
| `src/cache.cpp` | Seiten-Zwischenspeicher im Flash (LittleFS auf der Datenpartition `spiffs`) |
| `src/api.cpp` | Geräte-API (Kopplung, Seiten über eine Keep-Alive-Verbindung in RAM oder Flash, OTA mit SHA-256) |
| `src/epd.cpp` | Displaytreiber (UC81xx-Befehlssatz, Werte aus `config.h`) |
| `src/portal.cpp` | Einrichtungs-WLAN „WiBoSim-Monitor“ mit Captive Portal (bis zu 5 WLANs verwalten) |
| `src/settings.cpp` | gespeicherte Einstellungen (NVS), Übernahme des einzelnen WLANs aus 1.0.x |
| `src/screens.cpp` | lokale Bildschirme (Einrichtung, Fehler, Update) |
| `src/hw.cpp` | Tasten, Akku (BQ27220), Tiefschlaf |
| `src/config.h` | alle Pins und Einstellungen (per `-D` überschreibbar) |
| `src/lut_gray.h` | Wellenform für Graustufen (leer → schwarzweiß) |
| `tools/pack.py` | erzeugt nach dem Bauen `dist/<env>/` für Server und Web-Flasher |
| `tools/ca.py` | eigenes Stammzertifikat einbauen |

Alles Weitere – Protokoll, Bitformat, Einstellungen, Fehlersuche, Quellen und was an der Hardware ungewiss ist:
[`docs/INFOMONITOR.md`](../../docs/INFOMONITOR.md).
