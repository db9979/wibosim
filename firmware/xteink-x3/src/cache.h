// Seiten-Zwischenspeicher im Flash (ab Firmware 1.2.0): je Seite eine Datei /p<N>.bin auf LittleFS (Datenpartition
// „spiffs“ der Standard-Partitionstabelle – vorhanden seit 1.0, OTA-Updates ändern die Partitionstabelle nicht).
// Inhalt: kleiner Kopf (ETag, Seiten-Kennung, Ausrichtung) und das Schwarzweiß-Bild (EPD_PLANE = 52 272 Byte).
// Geschrieben wird erst in eine Hilfsdatei und nach vollständigem Empfang umbenannt: ein abgebrochener Abruf lässt die
// alte Kopie stehen. Wann eine Seite zuletzt geholt oder bestätigt (304) wurde, steht im RTC-Speicher (main.cpp) – so
// schreibt ein 304 nichts in den Flash.
// Ab 1.3.2 (Kopf „WBC2“): je Datei Seitennummer, Kennung der Seitenauswahl (X-Page-Set) und eine Prüfsumme (CRC-32) des
// Bilds am Ende. Beschädigte, falsch benannte oder zu einer anderen Seitenauswahl gehörende Dateien gelten als ungültig
// (beschädigte werden gelöscht). Dateien aus 1.2.0–1.3.1 („WBC1“, ohne Prüfsumme) bleiben lesbar, bis sie ersetzt werden.
// Ersetzen über rename() auf die bestehende Datei (LittleFS ersetzt atomar); eine beim Stromausfall liegengebliebene
// Hilfsdatei wird beim Start gelöscht.
// Ab 1.4.0 Unterseiten (Einträge einer Seite): Datei /p<N>s<k>.bin. Alle Funktionen nehmen einen Schlüssel „Seite | k << 8“
// (key(), k = 0 die Seite selbst – also wie bisher die Seitennummer). Im Kopf steht der Schlüssel (Feld page) und bei der
// Seite die Zahl ihrer Unterseiten (Feld res, bisher 0): so blättert das Gerät auch ohne WLAN durch die Einträge.
// Ab 1.8.0 (Kopf „WBC3“): gepackt (PackBits wie vom Server, ≈ 13–19 KB statt 52 KB je Seite; Prüfsumme über das entpackte
// Bild, dazu die Uhrzeit des Servers beim Speichern). Lesen entpackt direkt in den Bildpuffer. So passen alle 20 Plätze samt
// Unterseiten in den Flash, Schreiben dauert etwa ein Drittel und schont den Flash. Reicht der Platz im Flash nicht (Reserve
// WIBO_FLASH_MIN_FREE, für Unterseiten WIBO_SUB_MIN_FREE), kommt die Kopie auf die SD-Karte (Ordner /wibosim, gleiches
// Format, ebenfalls Hilfsdatei und Umbenennen). Die Karte wird nur eingebunden, wenn sie gebraucht wird (Flash voll bzw. eine
// Kopie liegt dort); fehlt sie oder streikt sie, bleibt alles beim Flash. Welche Kopien auf der Karte liegen, merkt sich ein
// Index im RTC-Speicher (nach einem Neustart einmal aus dem Ordner gelesen). Dateien „WBC2“ bleiben lesbar.
#pragma once
#include <Arduino.h>
#include <WiFiClient.h>

#include "diff.h"
#include "epd.h"

namespace cache {
struct Meta {
  char etag[48] = {0};
  char id[16] = {0};      // X-Page-Id ("markt", "merkliste" …)
  uint8_t orient = 0;     // Ausrichtung, in der das Bild gerendert wurde
  char set[12] = {0};     // ab 1.3.2: Kennung der Seitenauswahl (X-Page-Set; leer = unbekannt, ältere Datei)
  uint8_t subs = 0;       // ab 1.4.0: Zahl der Unterseiten (nur bei der Seite selbst, X-Subs)
  uint32_t at = 0;        // ab 1.8.0: Uhrzeit des Servers beim Speichern (Sekunden seit 1970; 0 = unbekannt)
  uint8_t where = 0;      // ab 1.8.0: 0 Flash, 1 SD-Karte (nur gelesen)
};

// ab 1.4.0: Schlüssel einer Seite bzw. Unterseite
inline int key(int page, int sub) { return page | (sub << 8); }
inline int pageOf(int key) { return key & 0xFF; }
inline int subOf(int key) { return key >> 8; }

// Dateisystem einbinden (beim ersten Mal formatieren); false = Zwischenspeicher aus
bool begin();
bool ready();
// Kopf einer Seite lesen (false = keine gültige Kopie)
bool meta(int page, Meta &m);
// Bild einer Seite in den Speicher (malloc, EPD_PLANE Byte; nullptr = keine Kopie)
uint8_t *load(int page, Meta *m = nullptr);
// Bild aus dem Datenstrom (genau EPD_PLANE Byte, ungepackt) in die Datei der Seite (nur Flash, Server ohne gepackte Bilder);
// false = abgebrochen (alte Kopie bleibt)
bool store(int page, const Meta &m, WiFiClient *s, uint32_t timeoutMs);
// Bild aus dem Speicher in die Datei der Seite – ab 1.8.0 gepackt, im Flash oder (Flash voll) auf der SD-Karte
bool storePlane(int page, const Meta &m, const uint8_t *plane);
// ab 1.8.0: ist Platz für eine (weitere) Kopie dieses Schlüssels? Flash mit Reserve oder eine nutzbare SD-Karte
bool room(int page);
// alle Kopien löschen (andere Seitenauswahl, Ausrichtung, Abmelden, Werksreset); keep = diese Seite behalten (ab 1.3.2
// ohne sie neu zu schreiben). Ab 1.8.0 auch auf der SD-Karte
void wipe(int keep = 0);
// ab 1.6.0: Kopie einer Seite löschen (Differenz passte nicht dazu)
void drop(int page);
// ab 1.3.2: Anzahl gültiger Kopien der Seiten 1…pages (nur Köpfe lesen; für X-Diag cv)
int count(int pages);
// Kennung der Seitenauswahl, zu der die gespeicherten Seiten gehören (übersteht auch einen Neustart; "" = unbekannt)
String setKey();
void setKey(const String &key);
// Seiten oberhalb von pages löschen (ab 1.4.0 samt ihren Unterseiten)
void trim(int pages);
// ab 1.4.0: Unterseiten einer Seite oberhalb von n löschen; freier Platz im Flash in Byte
void trimSubs(int page, int n);
size_t freeBytes();
// Teilaktualisierung (ab 1.3.0): Kopie des gerade angezeigten Bilds (/shown.bin) und Vergleich Zeile für Zeile
bool storeShown(const uint8_t *plane, uint8_t orient);
// geänderte Bänder zwischen plane und der angezeigten Kopie (ab 1.7.0 Bänder, diff.h); false = keine gültige Kopie (dann voll)
bool diffShown(const uint8_t *plane, uint8_t orient, diff::Result &r, int gap, int maxBands);
// ab 1.3.2: das angezeigte Bild (/shown.bin) in den Speicher (malloc; nullptr = keine gültige Kopie in dieser Ausrichtung)
uint8_t *loadShown(uint8_t orient);
void dropShown();
// belegter und gesamter Platz in Byte (Selbsttest)
size_t usedBytes();
size_t totalBytes();

// ---------------------------------------------------------------- ab 1.8.0
// Uhrzeit des Servers (Versatz zur Systemzeit, X-Now) – für das Feld „at“ neuer Kopien
void setEpoch(int32_t offset, bool ok);
// vor dem Tiefschlaf: SD-Karte abmelden (falls eingebunden)
void sleep();
// Zustand der SD-Karte: 0 nicht eingebaut (WIBO_SD 0 oder kein Pin), 1 eingebunden, 2 Fehler (keine/defekte Karte),
// 3 pausiert nach Fehlern, 4 nicht gebraucht (alles passt in den Flash)
uint8_t sdState();
// Kopien auf der SD-Karte (laut Index), Dauer des letzten Einbindens in ms, freier Platz auf der Karte in KB (0 = unbekannt)
int sdCount();
uint32_t sdMountMs();
uint32_t sdFreeKb();
// Byte der zuletzt gespeicherten Kopie (gepackt) und Dauer des Schreibens in ms (Kennwerte)
uint32_t lastBytes();
uint32_t lastWriteMs();
}  // namespace cache
