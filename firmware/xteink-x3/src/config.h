// Einstellungen beim Bauen. Jeder Wert lässt sich in platformio.ini mit -D NAME=wert überschreiben.
// Die Pinbelegung des Xteink X3 ist nicht offiziell dokumentiert; die Vorgaben stammen aus öffentlichen
// Untersuchungen der Hardware (Quellen in docs/INFOMONITOR.md) und sind deshalb alle änderbar.
#pragma once

#ifndef WIBO_FW_VERSION
#define WIBO_FW_VERSION "1.9.0"
#endif
// Adresse des Spiels (z. B. https://boerse.example.org); leer = im Einrichtungs-WLAN eintragen
#ifndef WIBO_SERVER_URL
#define WIBO_SERVER_URL ""
#endif
#define WIBO_MODEL "Xteink X3"

// ---------------------------------------------------------------- Display (SPI)
#ifndef WIBO_PIN_EPD_CS
#define WIBO_PIN_EPD_CS 21
#endif
#ifndef WIBO_PIN_EPD_DC
#define WIBO_PIN_EPD_DC 4
#endif
#ifndef WIBO_PIN_EPD_RST
#define WIBO_PIN_EPD_RST 5
#endif
#ifndef WIBO_PIN_EPD_BUSY
#define WIBO_PIN_EPD_BUSY 6
#endif
#ifndef WIBO_PIN_SCLK
#define WIBO_PIN_SCLK 8
#endif
#ifndef WIBO_PIN_MOSI
#define WIBO_PIN_MOSI 10
#endif
// Chip-Select der SD-Karte (teilt sich SCLK/MOSI mit dem Display, MISO gehört allein der Karte; wird hochgehalten, solange
// das Display beschrieben wird). -1 = nicht vorhanden/unbekannt. Vorgabe bleibt -1: Beim X4 liegt der CS an GPIO 12, am X3 ist
// das nicht nachgemessen, und GPIO 12 ist beim ESP32-C3 die HOLD-Leitung des Flash-Chips (SPIHD) – ein LOW dort könnte den
// Flash anhalten. Erst nach Prüfung am Gerät mit -D WIBO_PIN_SD_CS=12 bauen; die Firmware bindet die Karte dann nur ein, wenn
// sie gebraucht wird, und fällt bei Fehlern still auf den Flash zurück (WIBO_SD 0 = gar nicht).
#ifndef WIBO_PIN_SD_CS
#define WIBO_PIN_SD_CS -1
#endif
// ab 1.7.0: Schreibtakt 20 MHz (bis 1.6.0: 10 MHz). Das Display wird nur beschrieben (keine Lesezugriffe über SPI, BUSY ist ein
// eigener Pin). Meldet sich das Display bei 20 MHz nicht (kein BUSY nach dem Zeichenbefehl oder BUSY-Zeitüberschreitung),
// zeichnet die Firmware sofort mit WIBO_SPI_SAFE_HZ neu und bleibt dabei (NVS „spf“, X-Spi „10/k“ bzw. „10/b“). Im Spiel lässt
// sich der sichere Takt fest einstellen (X-Config sp=10). WIBO_SPI_AUTO 0 = immer WIBO_SPI_SAFE_HZ. Am Gerät zu prüfen (README).
#ifndef WIBO_SPI_HZ
#define WIBO_SPI_HZ 20000000
#endif
#ifndef WIBO_SPI_SAFE_HZ
#define WIBO_SPI_SAFE_HZ 10000000
#endif
#ifndef WIBO_SPI_AUTO
#define WIBO_SPI_AUTO 1
#endif
// BUSY ist beim X3 aktiv-low (LOW = Display arbeitet)
#ifndef WIBO_EPD_BUSY_LOW
#define WIBO_EPD_BUSY_LOW 1
#endif
// Displaygröße im Querformat (Controller-Sicht)
#define EPD_W 792
#define EPD_H 528
#define EPD_ROW (EPD_W / 8)               // 99 Byte je Zeile
#define EPD_PLANE (EPD_ROW * EPD_H)       // 52.272 Byte je Bitebene
// Panel-Einstellung: Wellenform immer aus den Registern 0x20–0x24 (das X3-Panel hat keine nutzbare im Display-Speicher)
#ifndef WIBO_EPD_PSR_LUT
#define WIBO_EPD_PSR_LUT 0x3F
#endif
#ifndef WIBO_EPD_PSR2
#define WIBO_EPD_PSR2 0x0A
#endif
// Auflösungsregister (TRES) wie in der Originalfirmware beobachtet
#ifndef WIBO_EPD_TRES
#define WIBO_EPD_TRES 0x03, 0x18, 0x02, 0x58
#endif
// Rahmen/Datenpolarität (CDI) für vollständige Aktualisierung
#ifndef WIBO_EPD_CDI
#define WIBO_EPD_CDI 0xA9, 0x07
#endif
// Ausrichtung als Bits: 1 = Spalten umkehren, 2 = Zeilen umkehren, 4 = Farben umkehren (Panel-Richtung).
// Der Server schickt die im Spiel eingestellte Ausrichtung mit jedem Bild (Kopfzeile X-Orient); das Gerät merkt sie sich.
// Vorgabe 5 = um 180° gedreht, gespiegelt und invertiert (so erschien das Bild am X3 ohne Korrektur falsch).
#ifndef WIBO_EPD_ORIENT
#define WIBO_EPD_ORIENT 5
#endif
// MISO des gemeinsamen SPI-Busses (SD-Karte); das Display liest nicht, die Angabe vermeidet nur eine Fehlermeldung
#ifndef WIBO_PIN_MISO
#define WIBO_PIN_MISO 7
#endif
// 1 = Bits vor dem Senden umkehren (falls Weiß und Schwarz vertauscht erscheinen)
#ifndef WIBO_EPD_INVERT
#define WIBO_EPD_INVERT 0
#endif
// 1 = vier Graustufen (Versuch, braucht src/lut_gray.h); 0 = schwarzweiß
#ifndef WIBO_GRAY
#define WIBO_GRAY 0
#endif
// Drehung: Bilder kommen hochkant (528 × 792); "cw" = im Uhrzeigersinn auf das Querformat-Panel gedreht
#ifndef WIBO_ROT
#define WIBO_ROT "cw"
#endif

// ---------------------------------------------------------------- Tasten
// Zwei Widerstandsleitern an ADC-Pins (mehrere Tasten je Pin) und der Einschaltknopf (digital, aktiv-low,
// weckt aus dem Tiefschlaf). Werte in Millivolt (ADC mit 11 dB Dämpfung, ab 1.3.1 ausdrücklich gesetzt). Ab 1.3.1 lassen sich
// die Tasten im Spiel einmessen (Einstellungen › Infomonitor › Gerät: „Tasten einmessen“); dann gelten die gemessenen
// Zentren (NVS „wibokeys“) statt der Stufen unten. Serielle Rohwerte: WIBO_DEBUG_BUTTONS=1.
#ifndef WIBO_PIN_BTN_ADC1
#define WIBO_PIN_BTN_ADC1 1
#endif
#ifndef WIBO_PIN_BTN_ADC2
#define WIBO_PIN_BTN_ADC2 2
#endif
#ifndef WIBO_PIN_POWER
#define WIBO_PIN_POWER 3
#endif
// Tastenleitern (Spannung in mV, Mittelwerte wie beim baugleichen X4: Leiter 1 ≈ 3 / 1110 / 1980 / 2560, Leiter 2 ≈ 3 / 1660).
// Grenzen zwischen den Stufen; darüber WIBO_BTN_IDLE_MV = keine Taste. Jede Taste meldet sich seriell mit ihrem Wert.
#ifndef WIBO_BTN_IDLE_MV
#define WIBO_BTN_IDLE_MV 2850     // darüber: keine Taste gedrückt – nur, solange der Ruhewert unbekannt ist (sonst s. u.)
#endif
// ab 1.3.1: „frei ab“ = beim Start gemessener Ruhewert minus diesem Abstand (am X3 ruht Leiter 1 bei ≈ 2940 mV, die feste
// Grenze 2850 lag nur 90 mV darunter). Nie tiefer als die oberste Stufe von Leiter 1 + 150 mV.
#ifndef WIBO_BTN_FREE_GAP_MV
#define WIBO_BTN_FREE_GAP_MV 250
#endif
// ab 1.3.1: Rohdaten-Protokoll und Einmessen – eine Leiter gilt als „abweichend“, wenn sie so weit unter ihrem Ruhewert liegt,
// und als ruhig, wenn sie WIBO_BTN_STABLE_MS lang um höchstens WIBO_BTN_STABLE_MV schwankt
#ifndef WIBO_BTN_DEV_MV
#define WIBO_BTN_DEV_MV 200
#endif
#ifndef WIBO_BTN_STABLE_MS
#define WIBO_BTN_STABLE_MS 150
#endif
#ifndef WIBO_BTN_STABLE_MV
#define WIBO_BTN_STABLE_MV 120
#endif
// ab 1.3.1: Tasten einmessen (im Spiel angestoßen) – so lange insgesamt
#ifndef WIBO_KEYCAL_MS
#define WIBO_KEYCAL_MS 120000
#endif
#ifndef WIBO_BTN1_BANDS
#define WIBO_BTN1_BANDS 600, 1550, 2270   // Leiter 1: unter 600 Weiter, bis 1550 Zurück, bis 2270 Weiter, darüber Zurück
#endif
#ifndef WIBO_BTN2_SPLIT_MV
#define WIBO_BTN2_SPLIT_MV 800    // Leiter 2: darunter Weiter, darüber Zurück
#endif
// Tasten, die das Gerät aus dem Tiefschlaf wecken dürfen (Leitungen auf ~0 V: je eine Taste pro Leiter); 0 = nur Einschaltknopf.
// Aus: am X3 liegen die Leitungen im Tiefschlaf offenbar auf „gedrückt“ – das Gerät wachte sofort wieder auf und blätterte weiter.
#ifndef WIBO_WAKE_ADC_PINS
#define WIBO_WAKE_ADC_PINS 0
#endif
#ifndef WIBO_DEBUG_BUTTONS
#define WIBO_DEBUG_BUTTONS 0
#endif
#ifndef WIBO_LONG_MS
#define WIBO_LONG_MS 900          // langer Druck = sofort neu laden
#endif
#ifndef WIBO_RESET_HOLD_MS
#define WIBO_RESET_HOLD_MS 10000  // beim Start „Weiter“ so lange halten = Werkseinstellungen
#endif
#ifndef WIBO_PORTAL_HOLD_MS
#define WIBO_PORTAL_HOLD_MS 3000  // beim Start „Zurück“ so lange halten = Einrichtungs-WLAN öffnen (WLANs verwalten)
#endif
// Gesten im Wachzustand (ab 1.3.0). Ein kurzer langer Druck (WIBO_LONG_MS bis unter diese Zeiten) lädt wie bisher neu.
#ifndef WIBO_NOTE_HOLD_MS
#define WIBO_NOTE_HOLD_MS 3000    // „Weiter“ (Seitentaste) so lange halten = Meldung im Band als gelesen markieren
#endif
#ifndef WIBO_SELFTEST_HOLD_MS
#define WIBO_SELFTEST_HOLD_MS 5000  // „Zurück“ so lange halten = Selbsttest (Diagnose, Tasten einmessen, Graustufen)
#endif
// Aktionen per Taste (ab 1.5.0): „Weiter“ bzw. „Zurück“ ab WIBO_LONG_MS = erste bzw. zweite Aktion der Seite (Tagestipp,
// Abstimmung), „Zurück“ ab dieser Zeit (bis unter WIBO_SELFTEST_HOLD_MS) = dritte Aktion (Enthaltung)
#ifndef WIBO_ACT_HOLD2_MS
#define WIBO_ACT_HOLD2_MS 2500
#endif
#ifndef WIBO_SELFTEST_TIMEOUT_MS
#define WIBO_SELFTEST_TIMEOUT_MS 180000  // Selbsttest bzw. Graustufen-Einmessen ohne Tastendruck so lange offen
#endif

// ---------------------------------------------------------------- Akku (Ladestandsmesser BQ27220 über I²C)
// Halteleitung der Stromversorgung (Xteink-C3-Boards: GPIO13). Im Tiefschlaf verliert ein Pin ohne „Hold“ seinen Pegel; dann
// fiel am Akku die Versorgung ab und der Zeitgeber konnte nicht mehr wecken – nur der Einschaltknopf startete neu.
// Wir treiben sie HIGH und halten sie durch den Schlaf (Vorbild: CrossPoint/freeink-sdk). -1 = nicht anfassen.
#ifndef WIBO_PIN_LATCH
#define WIBO_PIN_LATCH 13
#endif

#ifndef WIBO_PIN_SDA
#define WIBO_PIN_SDA 20
#endif
#ifndef WIBO_PIN_SCL
#define WIBO_PIN_SCL 0
#endif
#ifndef WIBO_FG_ADDR
#define WIBO_FG_ADDR 0x55
#endif
// Ersatz: Akkuspannung über einen Spannungsteiler an einem ADC-Pin (-1 = nicht vorhanden)
#ifndef WIBO_PIN_BAT_ADC
#define WIBO_PIN_BAT_ADC -1
#endif
#ifndef WIBO_BAT_DIVIDER
#define WIBO_BAT_DIVIDER 2.0f
#endif
// Laden erkannt, wenn der Ladestandsmesser mehr als so viel Strom in den Akku meldet (mA) oder USB am Rechner hängt
#ifndef WIBO_CHARGE_MA
#define WIBO_CHARGE_MA 5
#endif
// Vorgabe für „Akku kritisch“ (Prozent): Bild „Bitte laden“, Tiefschlaf bis zum Einschaltknopf; der Server kann es ändern
#ifndef WIBO_BATT_CRIT
#define WIBO_BATT_CRIT 5
#endif

// ---------------------------------------------------------------- Ablauf
#ifndef WIBO_OFF_MS
#define WIBO_OFF_MS 3000          // Einschaltknopf so lange halten = ausschalten („Ausgeschaltet“-Bild, Tiefschlaf ohne Wecker)
#endif

#ifndef WIBO_AWAKE_MS
#define WIBO_AWAKE_MS 30000       // nach Tastendruck, Einschaltknopf oder Start so lange auf Tasten warten, dann Tiefschlaf
#endif
#ifndef WIBO_AWAKE_AUTO_MS
#define WIBO_AWAKE_AUTO_MS 3000   // nach einem von selbst (Wecker) geholten Bild nur so kurz auf Tasten warten
#endif
// Stromsparen beim Warten auf Tasten: CPU-Takt herunter (80 MHz, WLAN aus). Light-Sleep zwischen zwei Tastenabfragen ist ab
// 1.3.1 ab Werk AUS: Am X3 gingen die Seitentasten auf Akku nicht, am USB (dort nie Light-Sleep) schon – sonst ist der Ablauf
// gleich. Mehrverbrauch ≈ 15 mA nur im Wachfenster: 3 s nach dem Wecker ≈ 0,0125 mAh, 30 s nach einem Tastendruck ≈ 0,125 mAh.
// 1 = wieder Light-Sleep (höchstens 20 ms am Stück, danach ADC neu einstellen); mit USB am Rechner nie.
#ifndef WIBO_LIGHT_SLEEP
#define WIBO_LIGHT_SLEEP 0
#endif
#ifndef WIBO_IDLE_POLL_MS
#define WIBO_IDLE_POLL_MS 20      // Abstand der Tastenabfragen im Light-Sleep (höchstens 20 ms; ohne Light-Sleep immer 20 ms)
#endif
#ifndef WIBO_CPU_IDLE_MHZ
#define WIBO_CPU_IDLE_MHZ 80      // Takt beim Warten und Zeichnen (WLAN aus)
#endif
#ifndef WIBO_CPU_WIFI_MHZ
#define WIBO_CPU_WIFI_MHZ 160     // Takt mit WLAN (Verbinden, TLS, Laden)
#endif
// ab 1.7.0: ohne WLAN nur kurz auf vollen Takt – Lesen aus dem Flash, Vergleichen, Drehen und Senden ans Display; beim Warten
// auf BUSY und auf Tasten WIBO_CPU_IDLE_MHZ (nicht tiefer: unter 80 MHz sinkt auch der Bustakt, aus dem der SPI-Takt kommt)
#ifndef WIBO_CPU_FAST_MHZ
#define WIBO_CPU_FAST_MHZ 160
#endif
// Seiten-Zwischenspeicher im Flash (LittleFS auf der Datenpartition „spiffs“ der Standard-Partitionstabelle): beim
// planmäßigen Aufwachen alle Seiten holen, Tastendruck zeichnet die Nachbarseite ohne WLAN. Nur Schwarzweiß.
#ifndef WIBO_PAGE_CACHE
#define WIBO_PAGE_CACHE 1         // 0 = wie bis 1.1.2: jede Seite beim Blättern über das WLAN holen
#endif
// ab 1.8.0: 20 Plätze (alle gleichzeitig möglichen Seiten, Server MAX_ON_PAGES) – die Kopien sind gepackt (≈ 13–19 KB)
#ifndef WIBO_CACHE_MAX_PAGES
#define WIBO_CACHE_MAX_PAGES 20   // höchstens so viele Seiten speichern (bis 1.7.0: 12)
#endif
// ab 1.8.0: im Flash mindestens so viel frei lassen (Hilfsdatei, /shown.bin); darunter kommen Seiten auf die SD-Karte
#ifndef WIBO_FLASH_MIN_FREE
#define WIBO_FLASH_MIN_FREE (64 * 1024)
#endif
// ab 1.8.0: SD-Karte als Überlauf des Zwischenspeichers (nur wenn der Flash voll ist; Ordner WIBO_SD_DIR, nie formatieren).
// Nach WIBO_SD_FAIL_MAX misslungenen Versuchen am Stück WIBO_SD_PAUSE Aufwachen lang nicht mehr versuchen.
#ifndef WIBO_SD
#define WIBO_SD 1
#endif
#ifndef WIBO_SD_HZ
#define WIBO_SD_HZ 20000000
#endif
#ifndef WIBO_SD_DIR
#define WIBO_SD_DIR "/wibosim"
#endif
#ifndef WIBO_SD_FAIL_MAX
#define WIBO_SD_FAIL_MAX 3
#endif
#ifndef WIBO_SD_PAUSE
#define WIBO_SD_PAUSE 48
#endif
// ab 1.8.0: neben der nächsten auch die vorige Seite während des Zeichnens in den RAM vorladen (zweiter Puffer, 52 KB; nur mit
// genug freiem Speicher, WIBO_PREFETCH_RESERVE)
#ifndef WIBO_PREFETCH_PREV
#define WIBO_PREFETCH_PREV 1
#endif
#ifndef WIBO_CACHE_MIN_AGE_S
#define WIBO_CACHE_MIN_AGE_S 600  // Kopie gilt mindestens so lange als frisch, sonst 2 × Takt (X-Refresh außerhalb der Nachtruhe)
#endif
// ab 1.3.2: beim Blättern eine Seite, deren Kopie nicht mehr frisch ist, trotzdem sofort aus dem Flash zeichnen und erst danach
// bedingt nachladen. 0 = jede gültige Kopie (Vorgabe), sonst nur Kopien bis zu diesem Alter in Sekunden
#ifndef WIBO_CACHE_STALE_MAX_S
#define WIBO_CACHE_STALE_MAX_S 0
#endif
// ab 1.3.2: planmäßig alle übrigen Seiten in einem Sammelabruf (GET /api/device/frames); 0 = einzeln wie bis 1.3.1
#ifndef WIBO_BATCH
#define WIBO_BATCH 1
#endif
#ifndef WIBO_HOME_AFTER_MS
#define WIBO_HOME_AFTER_MS 600000 // 10 Minuten ohne Tastendruck → zurück auf Seite 1
#endif
#ifndef WIBO_PORTAL_TIMEOUT_MS
#define WIBO_PORTAL_TIMEOUT_MS 900000  // Einrichtung (noch kein WLAN) und manuell geöffnetes Einrichtungs-WLAN
#endif
// Einrichtungs-WLAN bei unbekanntem Standort: so viele Minuten offen (Vorgabe, im Einrichtungs-WLAN änderbar; 0 = nie)
#ifndef WIBO_PORTAL_AUTO_MIN
#define WIBO_PORTAL_AUTO_MIN 5
#endif

// ---------------------------------------------------------------- WLAN
#ifndef WIBO_MAX_WIFI
#define WIBO_MAX_WIFI 5           // so viele WLANs lassen sich speichern
#endif
#ifndef WIBO_WIFI_FAST_MS
#define WIBO_WIFI_FAST_MS 6000    // Schnellstart: zuletzt genutztes Netz (Kanal + Zugangspunkt bekannt) so lange probieren
#endif
#ifndef WIBO_WIFI_CONNECT_MS
#define WIBO_WIFI_CONNECT_MS 10000  // je Netz nach der Suche
#endif
// ab 1.3.2: Suche erst so lange je Kanal (ms); ohne bekanntes Netz noch einmal mit 300 ms (Vorgabe von Arduino)
#ifndef WIBO_WIFI_SCAN_MS
#define WIBO_WIFI_SCAN_MS 120
#endif
// ab 1.6.0: Adresse aus dem DHCP so lange (Sekunden) fest weiterverwenden – nur für das zuletzt genutzte Netz und denselben
// Zugangspunkt; geht keine Verbindung zum Server, einmal mit DHCP und die Adresse verwerfen. 0 = immer DHCP
#ifndef WIBO_LEASE_S
#define WIBO_LEASE_S (12 * 3600)
#endif
// ab 1.3.2: 1 = Funk ohne Stromsparpausen, solange das WLAN an ist (schnellere Antworten, kürzere WLAN-Zeit insgesamt)
#ifndef WIBO_WIFI_NO_PS
#define WIBO_WIFI_NO_PS 1
#endif
// ab 1.4.0: Reihenfolge der gespeicherten WLANs (Priorität, im Spiel einstellbar) gilt unter allen Netzen mit mindestens
// diesem Signal; schwächere kommen danach, nach Stärke
#ifndef WIBO_WIFI_PRIO_RSSI
#define WIBO_WIFI_PRIO_RSSI -75
#endif
#ifndef WIBO_WIFI_TRIES
#define WIBO_WIFI_TRIES 3         // so viele sichtbare bekannte Netze nacheinander probieren (stärkstes zuerst)
#endif
#ifndef WIBO_OTA_MIN_BATTERY
#define WIBO_OTA_MIN_BATTERY 30
#endif
// Rückfall nach einem Update (ab 1.3.0): so viele Starts der neuen Firmware mit WLAN, aber ohne erfolgreichen Abruf,
// dann zurück auf die vorige App-Partition (eigener Zähler im NVS, src/rollback.cpp)
#ifndef WIBO_ROLLBACK_BOOTS
#define WIBO_ROLLBACK_BOOTS 3
#endif

// ---------------------------------------------------------------- Teilaktualisierung (ab 1.3.0, Versuch)
// Nur Bereiche neu zeichnen, die sich geändert haben (Partial-Fenster 0x90/0x91/0x92 des UC81xx). Ob der X3-Controller das
// so kann, ist nicht erprobt: deshalb im Spiel abschaltbar; ab Firmware 1.6.0 ab Werk AN (kommt mit jedem Bild, Kopfzeile
// X-Config). 0 = gar nicht einbauen.
#ifndef WIBO_PARTIAL
#define WIBO_PARTIAL 1
#endif
// geänderter Anteil der Fläche, ab dem doch voll gezeichnet wird (Prozent)
// ab 1.6.0: Kälte (Temperatur des Akku-Messchips in Zehntel °C): darunter nur volle Bilder bzw. Stufe „Frost“
#ifndef WIBO_COLD_C10
#define WIBO_COLD_C10 100
#endif
#ifndef WIBO_FROST_C10
#define WIBO_FROST_C10 0
#endif
#ifndef WIBO_PARTIAL_MAX_PCT
#define WIBO_PARTIAL_MAX_PCT 60
#endif
// Vorgabe: nach so vielen Teilbildern wieder ein volles Bild (der Server schickt den eingestellten Wert)
#ifndef WIBO_PARTIAL_FULL_EVERY
#define WIBO_PARTIAL_FULL_EVERY 10
#endif
// ab 1.4.0: spätestens nach so vielen Minuten wieder ein volles Bild (gegen Geisterbilder; der Server schickt den Wert, pm)
#ifndef WIBO_PARTIAL_FULL_MIN
#define WIBO_PARTIAL_FULL_MIN 30
#endif

// ---------------------------------------------------------------- ab 1.7.0
// Schnelles Blättern: Seitenwechsel per Taste mit der schnellen Wellenform (nur geänderte Pixel, kein Flackern, src/epd.cpp).
// Volles Bild nach WIBO_FAST_EVERY schnellen Wechseln (der Server schickt den eingestellten Wert, fn), wenn mehr als
// WIBO_FAST_MAX_PCT Prozent der Pixel wechseln oder die Summe seit dem letzten vollen Bild WIBO_FAST_GHOST_PCT übersteigt
// (Geisterbilder), außerdem wie bisher nach der Nachtruhe, bei Kälte, nach Hinweisbildern und nach pm Minuten. Graustufen nur
// mit vollem Bild. 0 = nicht einbauen; im Spiel abschaltbar (X-Config ft=0).
#ifndef WIBO_FAST
#define WIBO_FAST 1
#endif
#ifndef WIBO_FAST_EVERY
#define WIBO_FAST_EVERY 6
#endif
#ifndef WIBO_FAST_FRAMES
#define WIBO_FAST_FRAMES 12       // Bilder der treibenden Phase der schnellen Wellenform (mehr = satter, langsamer)
#endif
#ifndef WIBO_FAST_MAX_PCT
#define WIBO_FAST_MAX_PCT 40
#endif
#ifndef WIBO_FAST_GHOST_PCT
#define WIBO_FAST_GHOST_PCT 150
#endif
// Fenster: geänderte Zeilen mit Lücken bis zu so vielen Zeilen bilden ein Band; höchstens so viele Fenster je Bild (src/diff.h)
#ifndef WIBO_WIN_GAP_ROWS
#define WIBO_WIN_GAP_ROWS 24
#endif
#ifndef WIBO_WIN_MAX
#define WIBO_WIN_MAX 3
#endif
// Vorladen: während das Display zeichnet (BUSY), die nächste Seite aus dem Flash in einen zweiten Puffer lesen – „Weiter“
// zeichnet dann ohne Lesen. Nur wenn danach noch WIBO_PREFETCH_RESERVE Byte am Stück frei bleiben. 0 = aus
#ifndef WIBO_PREFETCH
#define WIBO_PREFETCH 1
#endif
#ifndef WIBO_PREFETCH_RESERVE
#define WIBO_PREFETCH_RESERVE (40 * 1024)
#endif
// planmäßig: angezeigte Seite und alle übrigen in EINER Anfrage (GET /api/device/bundle; ältere Server: 404 → wie bisher)
#ifndef WIBO_BUNDLE
#define WIBO_BUNDLE 1
#endif
// nach einem Tastendruck mit Bild aus dem Netz: Nachbarseiten holen, während das Display zeichnet (statt danach) – das WLAN
// ist so um die Zeichendauer kürzer an. 0 = erst nach dem Zeichnen; nie unter WIBO_BUSY_NET_MIN_BATT Prozent Akku
#ifndef WIBO_BUSY_NET
#define WIBO_BUSY_NET 1
#endif
#ifndef WIBO_BUSY_NET_MIN_BATT
#define WIBO_BUSY_NET_MIN_BATT 15
#endif

// ---------------------------------------------------------------- ab 1.4.0
// Schnellwahl: zweiter Druck auf den Einschaltknopf binnen so vieler ms → Lieblingsseite (X-Fav). Nach dem Wecken aus dem
// Tiefschlaf wartet das Gerät so lange nach dem Loslassen auf den zweiten Druck.
#ifndef WIBO_DOUBLE_MS
#define WIBO_DOUBLE_MS 600
#endif
// Unterseiten (Einträge einer Seite): höchstens so viele je Seite im Flash; vor dem Speichern muss so viel frei bleiben
#ifndef WIBO_SUB_MAX
#define WIBO_SUB_MAX 5
#endif
// (ab 1.8.0 mit gepackten Kopien: Unterseiten in den Flash, solange so viel frei bleibt, sonst auf die SD-Karte)
#ifndef WIBO_SUB_MIN_FREE
#define WIBO_SUB_MIN_FREE (3 * 53 * 1024)
#endif
// Firmware-Update nur planmäßig (Wecker) und erst so viele Sekunden nach dem letzten Tastendruck
#ifndef WIBO_IDLE_UPDATE_S
#define WIBO_IDLE_UPDATE_S 300
#endif
// Testmuster der Teilaktualisierung (im Spiel angestoßen, X-Config pt=1): so viele Teilbilder nach dem vollen
#ifndef WIBO_PTEST_STEPS
#define WIBO_PTEST_STEPS 5
#endif
#define WIBO_AP_NAME "WiBoSim-Monitor"
