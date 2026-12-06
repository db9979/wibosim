# Infomonitor (E-Ink): Xteink X3 als WiBoSim-Anzeige

Ein Xteink X3 (E-Ink-Lesegerät, ESP32-C3, Display 792 × 528 Pixel) bekommt eine eigene Firmware und zeigt danach fünf Seiten
des Spielers – auch wenn WiBoSim nirgends offen ist:

| Seite | Inhalt |
|---|---|
| Markt & Depot | WIBO-10 mit Tagesverlauf, Börsenstatus, Depotwert und Tagesveränderung, größte Bewegungen im Depot (sonst im Markt) |
| Meldungen & Termine | wichtigste Meldung, weitere Schlagzeilen (eigene Werte und Ad-hoc zuerst), nächster großer Termin, Termine der Woche |
| Meine Firma & Clan | eigene Firma (Kurs, Rang, Bewertung, Vertrauen, Quartalsfortschritt) und Clan (Rang, Fonds) |
| Aufgaben & Ligen | Ligaplatz mit Veränderung seit gestern, Tagesaufgaben mit Fortschritt, laufendes Battle |
| Merkliste | gemerkte Werte (Stern unter Handel) in der Reihenfolge des Spielers: Kürzel, Name, Kurs, Veränderung mit Pfeil und Vorzeichen, Tagesverlauf, Markierung „Depot“/„Short“; bis 9 Werte, sonst 8 und „+N weitere“; außerhalb der Handelszeit vorbörsliche Indikation („Ind.“) bzw. Schlusskurs |
| Benachrichtigungen (zuschaltbar) | die eigenen Benachrichtigungen der letzten 24 Stunden mit Uhrzeit, neue markiert (siehe „Benachrichtigungen“) |

Dazu auf jeder Seite ein **Meldungsband** unter der Kopfzeile mit der neuesten ungezeigten Benachrichtigung.

**Grundsatz: Der Server rendert, das Gerät zeigt nur an.** Das Gerät kennt kein Spiel, keine Kurse und keine Logik; es lädt ein
fertiges Bild, schreibt es ins Display und schläft bis zur nächsten Aktualisierung. Neue Inhalte brauchen deshalb nie ein
Firmware-Update.

Code: Server `server/src/eink/` und `server/src/routes/eink.js`, Spieler-Oberfläche `server/public/js/infomonitor.js`,
Admin `server/public/js/admineink.js`, Firmware `firmware/xteink-x3/`, Tests `server/src/eink.test.js`.

## Für Spieler

Alles steht im Spiel unter **Einstellungen › Infomonitor** (auch im Kontomenü) und im Handbuch-Kapitel „Infomonitor (E-Ink)“.

1. **Firmware installieren** – am Rechner mit Chrome oder Edge (Web Serial; Safari, Firefox und Handys können das nicht).
   Gerät per USB-C anschließen, „Firmware installieren“, Anschluss „USB JTAG/serial“ bzw. „ESP32-C3“ wählen. Die Originalfirmware
   wird ersetzt. „Alles löschen“ löscht zusätzlich gespeicherte WLANs und Kopplung.
2. **WLAN einrichten** – das Gerät öffnet das WLAN `WiBoSim-Monitor` mit Einrichtungsseite (Captive Portal, sonst
   `http://192.168.4.1`): WLAN (2,4 GHz), Passwort und – falls nicht beim Bauen eingetragen – die Adresse des Spiels.
   Bis zu **fünf WLANs** lassen sich speichern (z. B. Zuhause und Büro); das Gerät nimmt automatisch ein verfügbares
   (siehe „Mehrere WLANs und Standortwechsel“). „Fertig – jetzt verbinden“ schließt das Einrichtungs-WLAN und verbindet.
3. **Koppeln** – das Display zeigt einen sechsstelligen Code (10 Minuten gültig) und einen QR-Code, der das Spiel mit
   eingetragenem Code öffnet. Code im Spiel eingeben, fertig.

Bedienung: Tasten blättern vor/zurück, langer Druck lädt sofort neu. Nach 10 Minuten ohne Tastendruck zeigt das Gerät wieder
Seite 1. Der Einschaltknopf weckt das Gerät aus dem Tiefschlaf und blättert eine Seite weiter.
**WLANs verwalten:** „Zurück“ gedrückt halten, den Einschaltknopf kurz drücken und „Zurück“ noch 3 Sekunden halten – das
Gerät öffnet das Einrichtungs-WLAN (15 Minuten, Passwort auf dem Display). Das Gerät wacht nur über den Einschaltknopf auf;
„Zurück“ wird deshalb direkt nach dem Start abgefragt (beim Einschalten mit dem Knopf oder nach Einstecken/Neustart).
**Werkseinstellungen:** beim Start die Taste „Weiter“ 10 Sekunden halten (löscht alle WLANs und die Kopplung).

### Mehrere WLANs und Standortwechsel

Das Gerät speichert bis zu fünf WLANs (Name und Passwort im NVS-Speicher). Bei jedem Aufwachen:

1. **Schnellstart:** Das zuletzt erfolgreiche WLAN wird mit gemerktem Zugangspunkt (BSSID) und Kanal direkt angesprochen
   (RTC-Speicher, übersteht den Tiefschlaf), höchstens 6 Sekunden. Das spart die Suche – wichtig, weil das Gerät alle 5 bis 60
   Minuten aufwacht.
2. **Suche:** Klappt das nicht, sucht das Gerät alle WLANs in Reichweite (etwa 2–3 Sekunden) und probiert unter den
   gespeicherten, sichtbaren das **stärkste** zuerst (je Netz der stärkste Zugangspunkt), höchstens drei Netze à 10 Sekunden.
3. **Kein bekanntes WLAN (neuer Standort):** Ist keines erreichbar (oder schlägt die Verbindung fehl), öffnet das Gerät beim
   **ersten Fehlschlag am Stück** für einige Minuten (Vorgabe 5, auf der Einrichtungsseite einstellbar, 0 = nie) das
   Einrichtungs-WLAN `WiBoSim-Monitor`. Das Display zeigt „Kein bekanntes WLAN“ mit Anleitung und dem Passwort des
   Einrichtungs-WLANs. Danach schläft es mit dem üblichen Rückzug (2, 4 … 60 Minuten) und sucht nur noch; das Display sagt
   dann, wie man die Einrichtung wieder öffnet. Ein **Druck auf den Einschaltknopf** öffnet das Einrichtungs-WLAN erneut –
   sonst nie automatisch, damit der Akku an einem fremden Ort nicht leerläuft. Eine Taste während der Einrichtung beendet sie
   und sucht sofort erneut.

Ist schon ein WLAN gespeichert, hat das Einrichtungs-WLAN ein **zufälliges Passwort (8 Ziffern), das nur auf dem Display
steht** – sonst könnte jeder in der Nähe Netze löschen oder die Adresse des Spiels ändern. Bei der Ersteinrichtung (noch kein
WLAN) ist es wie bisher offen.

Die Einrichtungsseite listet die gespeicherten WLANs (nur Namen, **nie Passwörter**) mit „Löschen“, bietet sichtbare Netze
zur Auswahl (oder Namen eintippen, z. B. für versteckte Netze – diese findet die Suche allerdings nicht, siehe Fehlersuche)
und das Passwort. Ein schon gespeichertes Netz mit neuem Passwort ersetzt das alte; leeres Feld behält es. Die **Kopplung
bleibt** bei allen WLAN-Änderungen erhalten; nur eine andere Adresse des Spiels erfordert neues Koppeln. Nach einer Änderung
schließt das Gerät das Einrichtungs-WLAN mit „Fertig – jetzt verbinden“ oder zwei Minuten nach der letzten Eingabe und
verbindet sich.

**Update von 1.0.x:** Das bisher gespeicherte einzelne WLAN wird beim ersten Start von 1.1.0 der erste Eintrag der Liste
(serielle Meldung `[einstellungen] gespeichertes WLAN aus Version 1.0 übernommen`). Ein Zurückspielen auf 1.0.x findet die
WLANs danach nicht mehr (dann Einrichtung neu).

Serielle Meldungen (Einstellungen › Infomonitor › „Gerätemeldungen anzeigen“), Passwörter erscheinen nie:

```
[wlan] 2 WLANs gespeichert
[wlan] Schnellstart mit "Zuhause" (Kanal 6) …
[wlan] "Zuhause": Netz nicht gefunden nach 1550 ms
[wlan] suche WLANs …
[wlan] 9 WLANs in Reichweite (Suche 2140 ms)
[wlan] bekannt und sichtbar: "Buero" -58 dBm, Kanal 11
[wlan] verbinde mit "Buero" …
[wlan] verbunden mit "Buero" nach 2310 ms, Signal -58 dBm, Kanal 11, IP 192.168.1.40
[wlan] keines der gespeicherten WLANs ist in Reichweite
[wlan] Kein bekanntes WLAN – öffne das Einrichtungs-WLAN für 5 Minuten (erster Fehlschlag)
[portal] Einrichtungs-WLAN "WiBoSim-Monitor" offen (Passwort steht auf dem Display), http://192.168.4.1, 5 Minuten
[portal] WLAN "Buero" hinzugefügt (2 von 5)
```

## Taktung

Der Server sagt dem Gerät mit jedem Bild, wann es wiederkommen soll (`X-Refresh`, `eink/devices.js` → `refreshSecs`):

| Einstellung | Takt |
|---|---|
| Nach Börsenzeit (Standard) | Vorbörse bis Schlussauktion alle 5 Minuten · an Handelstagen 12–22 Uhr außerhalb des Handels alle 30 Minuten · nachts, am Wochenende und an Feiertagen stündlich · nie über die nächste Vorbörse hinaus (+30 s) |
| Alle 15 Minuten | fest 900 s |
| Stündlich | fest 3600 s (schont den Akku) |

Liegt das Gerät nicht auf Seite 1, schläft es höchstens bis zum Ende der 10 Minuten und springt dann zurück. Unveränderte Seiten
(gleicher ETag) werden nicht neu übertragen und nicht neu gezeichnet – das spart Strom und Displayverschleiß.

Wartet eine **eilige Benachrichtigung** (Order ausgeführt, Margin, Kursalarm), ist der Takt während der Handelszeit
(Vorbörse bis Schlussauktion sowie Abend- und Wochenendhandel) höchstens 300 s – auch bei „Alle 15 Minuten“ und „Stündlich“
(`urgentSecs`). Bei „Nach Börsenzeit“ ändert sich dadurch nichts.

## Benachrichtigungen

Im Benachrichtigungs-Dialog (Einstellungen › Benachrichtigungen, `public/js/notifyprefs.js`) gibt es den Weg **Infomonitor**
(Schlüssel `eink`, Symbol `chip`). Ohne gekoppeltes Gerät ist die Spalte ausgegraut („Kein Infomonitor gekoppelt“; das Profil
liefert dazu `einkDevices`). Die Prüfung steht wie für alle Wege in `public/js/notifycore.js`.

| Thema | Vorgabe |
|---|---|
| Kursalarme, Fristen deiner Firma | an |
| Orders (ausgeführt, gelöscht, angepasst), Margin & Depotsperre, Ad-hoc-Meldungen deiner Werte, Hebelprodukte, Börsenaufsicht, Nachrichten der Spielleitung | an (Zeilen nur für den Infomonitor) |
| Firmenmeldungen, Interviews, Zeitung, Battles, Clan, Politik, Wochenbrief, Coach, Erfolge, Freunde, Saison & Karriere | aus |
| Private Nachrichten | nicht angeboten |

Pflichtmeldungen (Orders, Margin, Börsenaufsicht, Spielleitung, Hebelprodukte) kommen auf den anderen Wegen weiterhin immer;
für den Infomonitor sind sie eigene Zeilen (`EINK_SYS_CATS`). Ruhezeiten gelten für den Infomonitor nicht (lautlos).
**Übernahme alter Einstellungen** (gespeichert ohne `v: 2`): Ein Thema, das auf allen bisherigen Wegen aus war, bleibt auch auf
dem Infomonitor aus; sonst gilt die Vorgabe.

Sammeln (`server/src/eink/notes.js`): nur solange ein Gerät gekoppelt ist, am Spieler (`einkNotes`, im Diagnose-Export als
personenbezogen ausgenommen), höchstens 20 Meldungen, keine älter als 24 Stunden. Quellen: `social.notify` (alle Meldungen mit
Weg `eink`), die Live-Nachricht `fill` (ausgeführte Orders; Teilausführungen derselben Order innerhalb von 3 Minuten werden eine
Meldung mit Durchschnittskurs) und Ad-hoc-Meldungen der Spielwelt zu Werten im Depot bzw. der eigenen Firma (`addNews`).

Anzeige: Das **Band** (schwarz mit weißer Schrift, fett, höchstens zwei Zeilen, „+N weitere“) zeigt die neueste offene Meldung;
der Seiteninhalt rückt gleichmäßig verkleinert darunter. Offen ist eine Meldung, bis das Gerät sie 15 Minuten lang gezeigt hat
(ab dem ersten Abruf, der sie enthält) oder bis sie im Spiel im Posteingang gelesen, archiviert oder gelöscht wurde. Die Seite
**Benachrichtigungen** (`id: benachrichtigungen`, ab Werk aus, in der Seitenliste zuschaltbar) listet die letzten Meldungen mit
Uhrzeit, offene mit „NEU“. Band und Liste sind Teil des Seitenmodells – neue oder erledigte Meldungen ändern Bildhash und ETag;
eine neue Meldung verwirft zudem den Bildzwischenspeicher des Spielers. Das Gerät lässt sich nicht anstoßen: Meldungen
erscheinen beim nächsten Abruf. Tests: `server/src/einknotes.test.js`.

## Protokoll

Alle Routen mit Antwortfeldern: `docs/API.md`, Abschnitt „Infomonitor (E-Ink)“.

```
Gerät                                   Server                                  Spieler (Browser)
POST /api/device/pair/start {model,fw}  → {id, secret, code, expiresIn, poll}
POST /api/device/pair/screen {id,secret,fmt,rot} → Einrichtungsbild mit Code + QR
                                                                                POST /api/eink/pair {code}
POST /api/device/pair/poll {id,secret}  → {status:"paired", key:"wbd_…", name, player}
GET  /api/device/frame?page=1&fmt=bw&rot=cw
     Authorization: Bearer wbd_…, If-None-Match, X-Battery, X-RSSI, X-Firmware
                                        → 200 Bild | 304 · ETag, X-Refresh, X-Page, X-Pages, X-Page-Id, X-Firmware-Target
GET  /api/device/firmware               → OTA-Abbild, X-Firmware-Version, X-Firmware-Sha256
```

- `page` zählt über die eingeschalteten Seiten und läuft im Kreis (`page=6` bei 5 Seiten = Seite 1); `X-Page` ist die
  tatsächlich gelieferte Seite.
- Fehler: 401 `{code: "unknown"|"revoked"}` → Gerät löscht den Schlüssel und koppelt neu; 403 `{code: "blocked"}` → Hinweis,
  Gerät schläft eine Stunde; 5xx/Netz → Fehlerbild ab dem zweiten Fehlschlag, dann Rückzug 1, 2, 4 … 60 Minuten.

### Sicherheit

- **Lese-Schlüssel**: `wbd_` + 40 Zeichen (240 Bit Zufall). Gespeichert wird nur der SHA-256-Hash (wie bei Sitzungen und
  MCP-Schlüsseln). Er gilt **nur** für `/api/device/*`; Spiel-API, WebSocket, MCP und Admin lehnen ihn ab (Test
  `eink.test.js`). Er kann nichts verändern und sieht nur die eigenen Seiten. Abmelden im Spiel oder durch die Spielleitung
  wirkt sofort.
- **Kopplung**: Code 6 Ziffern, 10 Minuten, einmal verwendbar; dazu ein Geräte-Geheimnis (256 Bit), ohne das niemand den
  Schlüssel abholen kann – ein abgelesener Code allein hilft also nur dem, der ihn im eigenen Konto eingibt. Grenzen: 8 falsche
  Codes je Spieler und 10 Minuten, 20 Versuche je Anschluss und 10 Minuten, 12 Kopplungsstarts je Anschluss und Stunde,
  höchstens 500 offene Kopplungen, 5 Geräte je Spieler.
- **Daten am Gerät**: nur der Spielername (für die Kopfzeile der Einrichtung) – keine E-Mail, kein Passwort, keine IDs anderer
  Spieler. Im Protokoll des Servers stehen Geräte-ID und Spielername, nie Schlüssel oder Geheimnis.
- **Transport**: Bei `https://` prüft die Firmware das Serverzertifikat (Vorgabe: ISRG Root X1/X2; eigene Zertifizierungsstelle
  mit `tools/ca.py`, siehe unten). `http://` ist im Heimnetz erlaubt (z. B. `http://<pi>:8086`); der Schlüssel kann dann im WLAN
  mitgelesen werden, erlaubt aber nur das Lesen der Seiten dieses Spielers.
- WLAN-Passwort und Schlüssel liegen im NVS-Speicher des ESP32-C3 (nicht verschlüsselt; wer das Gerät per USB ausliest, kommt
  daran). Verlorenes Gerät: im Spiel abmelden.
- Größen: Anfragen an die Gerät-Routen dürfen höchstens 64 KB JSON enthalten (allgemeiner Parser der API), Bilder haben feste Größen; Formate,
  Drehung und Seiten werden gegen Listen geprüft.

## Bildformat

Der Server zeichnet jede Seite als SVG im **Hochformat 528 × 792** (`eink/pages.js`), rastert mit resvg und den mitgelieferten
Inter-Schnitten (`eink/fonts/`, SIL OFL 1.1) und quantisiert auf **4 Graustufen**:

| Stufe | Wert | 2 Bit | Ebene hoch | Ebene niedrig |
|---|---|---|---|---|
| Schwarz | `#000` | `00` | 0 | 0 |
| Dunkelgrau | `#555` | `01` | 0 | 1 |
| Hellgrau | `#aaa` | `10` | 1 | 0 |
| Weiß | `#fff` | `11` | 1 | 1 |

Schwellen beim Quantisieren: < 43 Schwarz, < 128 Dunkelgrau, < 213 Hellgrau, sonst Weiß.

| `fmt` | Größe | Aufbau |
|---|---|---|
| `gray2` | 104.544 Byte | Hochformat, Zeile für Zeile von oben, je Zeile 132 Byte, 4 Pixel je Byte, **höchstwertige Bits zuerst** (Pixel 0 = Bits 7–6). Identisch mit den Bilddaten eines PNG mit Farbtyp 0 und Bittiefe 2. |
| `planes` | 2 × 52.272 Byte | zuerst Ebene „hoch“, dann Ebene „niedrig“; jede Ebene im **Querformat 792 × 528** (Controller-Sicht), 99 Byte je Zeile, 8 Pixel je Byte, MSB zuerst, **Bit 1 = hell**. |
| `bw` | 52.272 Byte | nur Ebene „hoch“ (Schwarz/Dunkelgrau → schwarz, Hellgrau/Weiß → weiß) |
| `png` | variabel | Vorschau (Spieler-Oberfläche, Fehlersuche) |

Drehung `rot` (nur `planes`/`bw`): `cw` (Standard) – Hochformat-Pixel (x, y) landet im Querformat auf (791 − y, x);
`ccw` – auf (y, 527 − x); `none` – ohne Drehung (dann ist die Ebene 66 × 792 Byte groß, nur für eigene Experimente).

Die Firmware schreibt Ebene „hoch“ in den Speicher `0x10` und Ebene „niedrig“ in `0x13` des Controllers (Graustufen-Wellenform)
bzw. im Schwarzweißbetrieb `0x10` = weiß und `0x13` = `bw`. Gelesen wird in Blöcken zu 1 KB direkt aus dem Netz in das
Display – ohne Bildpuffer im RAM. Bricht die Übertragung ab, wird nicht aktualisiert; das alte Bild bleibt stehen.

ETag = Hash des Datenmodells der Seite (ohne Uhrzeit) + Format + Drehung. Die Uhrzeit „Stand“ ändert den ETag also nicht – das
Bild wird erst neu übertragen, wenn sich ein Inhalt ändert. Bilder liegen 20 Sekunden im Zwischenspeicher (je Spieler, Seite und
Akkustufe, bei der Merkliste zusätzlich je Inhalt der Merkliste – ein neu gemerkter Wert erscheint sofort), sodass mehrere
Geräte und die Vorschau nicht mehrfach rendern.

Seitenauswahl (`p.eink.pages`, Reihenfolge = Blätterreihenfolge): Neben der Auswahl merkt sich der Server die Seiten, die es beim
Speichern gab (`p.eink.known`). Kommt später eine Seite dazu, ist sie bei bestehenden Auswahlen eingeschaltet und steht hinten;
Auswahlen ohne `known` (vor der Merkliste gespeichert) gelten als Auswahl aus den ersten vier Seiten. Eine bewusst
ausgeschaltete Seite bleibt aus.

## Firmware bauen und flashen

Voraussetzung: [PlatformIO](https://platformio.org/) (`pipx install platformio`). Plattform `espressif32@^6.9.0`
(Arduino-Kern 2.0.x), Board `esp32-c3-devkitm-1`, Bibliothek Adafruit GFX (nur für lokale Bildschirme mit der eingebauten
Schrift).

```sh
cd firmware/xteink-x3
WIBO_SERVER_URL=http://192.168.178.21:8086 pio run -e x3     # Adresse fest einbauen (optional)
pio run -e x3 -t upload                                     # per USB flashen (Boot-Taste beim Einstecken, falls nötig)
pio device monitor                                          # serielle Ausgabe 115200 Baud
```

Nach dem Bauen schreibt `tools/pack.py` nach `dist/<env>/`:

- `wibosim-x3-<version>-full.bin` – Bootloader, Partitionstabelle, `boot_app0` und App zusammengefügt, Adresse 0 (Web-Flasher,
  `esptool.py --chip esp32c3 write_flash 0 …`)
- `wibosim-x3-<version>-ota.bin` – nur die App (OTA)
- `manifest.json` – `{name, version, chip, built, full{file, size, sha256, offset}, ota{file, size, sha256}}`

**Firmware auf den Server**: Inhalt von `dist/x3/` nach `<DATA_DIR>/firmware/xteink-x3/` kopieren (bei Docker: Volume `/data`,
also `/data/firmware/xteink-x3/`) oder einen Ordner per `FIRMWARE_DIR` angeben. Danach bieten Einstellungen › Infomonitor den
Web-Flasher an, und gekoppelte Geräte aktualisieren sich bei der nächsten Seite selbst (OTA), sofern die Version höher ist.
Das Docker-Image aus der CI bringt die Firmware bereits mit (`server/firmware/xteink-x3/`, gebaut im Job „image“);
`<DATA_DIR>` hat Vorrang. Der Workflow `.github/workflows/firmware.yml` baut beide Varianten als Artefakt
`infomonitor-firmware` (manuell auch mit fest eingebauter Adresse).

**Neue Version**: `WIBO_FW_VERSION` in `platformio.ini` erhöhen (Format `x.y.z`). OTA läuft nur bei höherer Version, mindestens
30 % Akku und passender SHA-256-Prüfsumme (sonst wird das Abbild verworfen und diese Version nicht noch einmal versucht).

**Eigene Zertifizierungsstelle** (Caddy mit `tls internal` aus `Caddyfile`):

```sh
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt ./root.crt
python3 firmware/xteink-x3/tools/ca.py root.crt   # schreibt src/ca_local.h (nicht einchecken)
```

### Einstellungen beim Bauen (`src/config.h`, als `-D` in `platformio.ini`)

| Flag | Vorgabe | Bedeutung |
|---|---|---|
| `WIBO_PIN_EPD_CS/DC/RST/BUSY` | 21 / 4 / 5 / 6 | Display-Steuerleitungen; BUSY aktiv-low (`WIBO_EPD_BUSY_LOW`) |
| `WIBO_PIN_SCLK/MOSI` | 8 / 10 | SPI (MOSI teilt sich das Display mit der SD-Karte; `WIBO_PIN_SD_CS` wird hochgehalten, falls gesetzt) |
| `WIBO_SPI_HZ` | 10 MHz | SPI-Takt |
| `WIBO_EPD_PSR_LUT` / `WIBO_EPD_TRES` / `WIBO_EPD_CDI` | 0x3F / 03 18 02 58 / A9 07 | Panel-Register (Wellenform immer aus den Registern 0x20–0x24) |
| `WIBO_EPD_INVERT` | 0 | 1 = Schwarz und Weiß tauschen |
| `WIBO_ROT` | `"cw"` | Drehung, die beim Server angefordert wird |
| `WIBO_GRAY` | 0 (`x3`), 1 (`x3-gray`) | Graustufen-Versuch (siehe unten) |
| `WIBO_PIN_BTN_ADC1/2`, `WIBO_PIN_POWER` | 1, 2, 3 | Tastenleitern (ADC) und Einschaltknopf (weckt, aktiv-low) |
| `WIBO_BTN_IDLE_MV` / `WIBO_BTN1_BANDS` / `WIBO_BTN2_SPLIT_MV` | 2850 / 600,1550,2270 / 800 | Tastenleitern (Stufen wie beim baugleichen X4): darüber keine Taste; Leiter 1 abwechselnd „Weiter“/„Zurück“ je Stufe, Leiter 2 unten „Weiter“, oben „Zurück“. Jeder Tastendruck steht mit Spannung in den Gerätemeldungen. |
| `WIBO_WAKE_ADC_PINS` | 0 | 1 = die unterste Taste jeder Leiter darf aus dem Tiefschlaf wecken. Am X3 aus: die Leitungen melden im Tiefschlaf „gedrückt“, das Gerät wachte dauernd auf und blätterte weiter (Firmware 1.1.0/1.1.1). Es weckt nur der Einschaltknopf; die Seitentasten wirken, solange das Gerät wach ist (30 s nach jeder Seite). |
| Seite halten | Spiel | Einstellungen › Infomonitor: nach 10 Min., 1 Std. oder nie zurück zu Seite 1 (Kopfzeile `X-Home`, Sekunden, 0 = nie; ab Firmware 1.1.2). |
| `WIBO_EPD_ORIENT` | 5 | Ausrichtung als Bits (1 Spalten, 2 Zeilen umkehren, 4 Farben umkehren). Wird im Spiel je Gerät eingestellt (Einstellungen › Infomonitor: „Um 180° drehen“, „Spiegeln“, „Farben umkehren“) und kommt mit jedem Bild (Kopfzeile `X-Orient`); das Gerät merkt sie sich. |
| `WIBO_DEBUG_BUTTONS` | 0 | 1 = ADC-Werte seriell ausgeben (zum Einmessen) |
| `WIBO_PIN_SDA/SCL`, `WIBO_FG_ADDR` | 20, 0, 0x55 | Ladestandsmesser BQ27220 (Register 0x2C = Ladestand) |
| `WIBO_PIN_BAT_ADC`, `WIBO_BAT_DIVIDER` | −1, 2.0 | Ersatz: Akkuspannung am ADC |
| `WIBO_AWAKE_MS` | 30000 | nach einer Seite so lange auf Tasten warten |
| `WIBO_HOME_AFTER_MS` | 600000 | zurück auf Seite 1 |
| `WIBO_RESET_HOLD_MS` | 10000 | Werkseinstellungen beim Start |
| `WIBO_PORTAL_HOLD_MS` | 3000 | beim Start „Zurück“ so lange halten = Einrichtungs-WLAN von Hand |
| `WIBO_PORTAL_TIMEOUT_MS` | 900000 | Ersteinrichtung und von Hand geöffnetes Einrichtungs-WLAN danach aus |
| `WIBO_PORTAL_AUTO_MIN` | 5 | Vorgabe: Einrichtungs-WLAN bei unbekanntem Standort (Minuten; auf der Einrichtungsseite 0–30) |
| `WIBO_MAX_WIFI` | 5 | Anzahl speicherbarer WLANs |
| `WIBO_WIFI_FAST_MS` | 6000 | Schnellstart mit dem zuletzt genutzten WLAN |
| `WIBO_WIFI_CONNECT_MS` / `WIBO_WIFI_TRIES` | 10000 / 3 | je Netz nach der Suche / so viele Netze probieren |

### Graustufen

Die Vorgabe `x3` zeigt **schwarzweiß** mit der Wellenform aus dem Display-Speicher (OTP) – das ist sicher und funktioniert mit
jedem Panel dieses Controllertyps. Für vier Graustufen braucht der Controller eine eigene Wellenform in den Registern
0x20–0x24 (je 42 Byte). Die des X3-Panels ist nicht öffentlich dokumentiert; `src/lut_gray.h` ist deshalb leer
(`kGrayLutReady = false`), und auch der Build `x3-gray` fordert dann `bw` an. Wer eine eingemessene Wellenform hat, trägt sie dort
ein. Falsche Wellenformen können Geisterbilder hinterlassen; Spannungen bleiben die der Originalinitialisierung.

## Fehlersuche

| Anzeige / Verhalten | Ursache und Abhilfe |
|---|---|
| Nach dem Flashen bleibt das alte Bild stehen | E-Ink behält das letzte Bild auch ohne Strom. Firmware 1.0.0 schickte dem Display keine Wellenform (Einstellung 0x1F „aus dem Display-Speicher“); das X3-Panel hat dort keine nutzbare und zeichnet dann nichts. Ab 1.0.1 lädt die Firmware die Wellenform der Originalfirmware (0x3F, Register 0x20–0x24) und schreibt das Bild wie diese in beide Speicherebenen. Neu flashen; danach USB abziehen und den Einschaltknopf kurz drücken. Erscheint das WLAN „WiBoSim-Monitor“, läuft die Firmware. |
| Unklar, was das Gerät macht | Einstellungen › Infomonitor › „Gerätemeldungen anzeigen“ liest die serielle Ausgabe (115200 Baud) über USB mit, z. B. `[epd] Bild gezeichnet` oder `[epd] Zeichnen: keine Rückmeldung`. |
| Browser findet keinen Anschluss | Chrome/Edge am Rechner nutzen; Datenkabel statt Ladekabel; USB abziehen, Boot-Taste halten, einstecken, loslassen. Unter Linux Benutzer in die Gruppe `dialout`. |
| „Firmware nicht verfügbar“ im Dialog | Kein `manifest.json` auf dem Server (siehe „Firmware auf den Server“) oder Prüfsumme passt nicht (Server-Log `[infomonitor] Firmware … nicht verwendbar`). |
| Einrichtungs-WLAN erscheint nicht | Gerät ist schon eingerichtet → „Zurück“ halten, Einschaltknopf kurz drücken, „Zurück“ noch 3 s halten (WLANs verwalten). Nach 15 Minuten (an neuem Standort nach der eingestellten Zeit) schaltet es ab; Einschaltknopf. |
| Passwort für „WiBoSim-Monitor“ unbekannt | Steht auf dem Display (8 Ziffern, bei jedem Öffnen neu). Nur die Ersteinrichtung ist offen. |
| „Kein bekanntes WLAN“ | Keines der gespeicherten Netze ist zu sehen. Im Einrichtungs-WLAN das hiesige hinzufügen (Kopplung bleibt). Danach Rückzug 2 … 60 Minuten; Einschaltknopf öffnet die Einrichtung erneut. Versteckte WLANs (SSID nicht gesendet) findet die Suche nicht – im Router sichtbar schalten. |
| „Keine WLAN-Verbindung“ | Netz ist sichtbar, Verbindung scheitert: Passwort prüfen (in der Einrichtung neu eingeben ersetzt es). Meldung `[wlan] "…": abgelehnt (Passwort?)`. |
| Gerät nimmt das falsche WLAN | Es bleibt beim zuletzt erfolgreichen, solange das erreichbar ist (Schnellstart), auch wenn ein anderes stärker ist; erst wenn es nicht klappt, wird gesucht. Unerwünschtes Netz in der Einrichtung löschen. |
| „Server nicht erreichbar“ | Adresse prüfen (so wie im Browser, mit Port). Bei `https` mit eigener CA: `tools/ca.py`. Serielle Ausgabe zeigt den HTTP-Status. |
| Code wird nicht angenommen | Abgelaufen (10 Minuten) → am Gerät lange drücken für einen neuen Code. Nach 8 Fehlversuchen 10 Minuten warten. |
| „Gerät abgemeldet“ | Im Spiel oder von der Spielleitung entfernt; das Gerät zeigt sofort einen neuen Code. |
| Bild invertiert / gespiegelt / gedreht | Ab Firmware 1.1.0 im Spiel umstellen (Einstellungen › Infomonitor › Gerät: „Um 180° drehen“, „Spiegeln“, „Farben umkehren“); wirkt beim nächsten Abruf, Taste lang drücken = sofort. Gilt für Schwarzweiß; die (unfertige) Graustufen-Variante wird nicht gedreht. |
| Tasten reagieren nicht | Im Tiefschlaf wecken nur der Einschaltknopf und die unterste Taste je Leiter. Sonst „Gerätemeldungen anzeigen“: jeder erkannte Druck steht als `[tasten] Weiter (Leiter 1: … mV …)`; fehlt die Zeile, liegt die Spannung über `WIBO_BTN_IDLE_MV` – Werte mit `WIBO_DEBUG_BUTTONS=1` ablesen und die Grenzen anpassen. |
| Akku immer „–“ | Ladestandsmesser antwortet nicht unter 0x55 an SDA 20/SCL 0 → Pins prüfen oder `WIBO_PIN_BAT_ADC` setzen. |

Admin: **Protokoll & Sicherungen → Betrieb → Infomonitore** zeigt alle Geräte (Spieler, zuletzt gesehen, Akku, Firmware,
Abrufe, Fehler) mit Sperren/Abmelden sowie Kennzahlen ohne Personenbezug (`devices.diag()`: Bilder, 304, Fehler,
Renderzeit, Firmwarestände). Einen Diagnose-Export gibt es in dieser Version nicht; `diag()` ist dafür vorbereitet.

## Was ungewiss ist (Hardware)

Die Firmware ist gebaut, aber **nicht an einem echten X3 erprobt**. Unsicher und deshalb einstellbar:

- **Display-Controller und Initialisierung**: Die Befehlsfolge stammt aus der Untersuchung der Originalfirmware (Quelle 1).
  Spätere X3-Serien nutzen laut Quelle 2 einen anderen Controller (UC8279d statt UC8253-Basis); deren Befehle können abweichen.
- **Pins**: Display und SPI aus Quelle 1; Tasten, I²C und Ladestandsmesser aus Quelle 2 und der Belegung des Schwestermodells X4
  (Quelle 3), das dieselbe ESP32-C3-Belegung nutzt. Die Spannungsstufen der Tastenleitern sind geschätzt.
- **Tiefschlaf-Wecken**: nur über den Einschaltknopf (GPIO 3, aktiv-low); die Tasten an den ADC-Leitern wecken nicht.
- **Graustufen**: ohne Wellenform nur schwarzweiß (siehe oben).
- **Mehrere WLANs (ab 1.1.0)**: gebaut, aber nicht am Gerät erprobt – insbesondere Schnellstart-Zeiten, die Taste „Zurück“
  beim Start (Spannung der Tastenleiter geschätzt) und das Einrichtungs-WLAN mit Passwort bei laufender Suche.
- **Flash-Größe**: Partitionstabelle für 4 MB (`default.csv`, zwei App-Bereiche für OTA); größerer Flash wird nicht genutzt.

## Quellen

1. CrazyCoder: „Xteink X3 hardware notes“ (Gist) – Display-Pins, SPI-Takt, Puffergröße, Initialisierungsbefehle der
   Originalfirmware: https://gist.github.com/CrazyCoder/82fec0bbd0e515dcc237d3db7451ec6f
2. FreeInk SDK (MIT), README – Displaycontroller-Varianten des X3, Ladestandsmesser BQ27220, RTC, IMU, I²C-Pins:
   https://github.com/Free-Ink/freeink-sdk
3. Adafruit: „CircuitPython on the Xteink X4 eReader“, Abschnitt Pinouts – Tasten an Widerstandsleitern (ADC):
   https://learn.adafruit.com/circuitpython-on-the-xteink-x4-ereader/pinouts
4. Espressif: ESP32-C3 Technical Reference / Arduino-ESP32 2.0 (Tiefschlaf, GPIO-Wecken, `Update`, `WiFiClientSecure`).
5. esptool-js (Apache-2.0, npm `esptool-js`) für den Web-Flasher; Web Serial API (Chrome/Edge).

Aus den Quellen übernommen wurden nur Fakten (Pins, Registerwerte, Größen); Code wurde nicht kopiert.

## Abhängigkeiten

| Paket | Lizenz | Wofür |
|---|---|---|
| `@resvg/resvg-js` (Server) | MPL-2.0 | SVG → Pixel, vorgebaut für linux-x64/arm64 (glibc und musl, also auch `node:22-alpine` auf dem Pi) – kein Kompilieren, keine Systembibliotheken |
| `esptool-js` (Server, nur ausgeliefert) | Apache-2.0 | Flashen über Web Serial im Browser; vom eigenen Server unter `/vendor/esptool.js`, kein CDN |
| Inter (Schriftdateien, Teilmengen) | SIL OFL 1.1 | Schrift der Gerätebilder (`server/src/eink/fonts/OFL.txt`) |
| Adafruit GFX Library (Firmware) | BSD | Text auf lokalen Bildschirmen (eingebaute 5×7-Schrift) |
| Arduino-ESP32 (Firmware) | LGPL-2.1 | Laufzeit |
