// Bildschirme, die das Gerät selbst zeichnet (ohne Server): WLAN-Einrichtung, Fehler, Hinweise.
// Alles andere (Seiten, Kopplungscode mit QR-Code) rendert der Server.
#pragma once
#include <Arduino.h>

namespace screens {
// Überschrift, bis zu vier Absätze, Fußzeile; Texte in UTF-8 (Umlaute werden umgesetzt)
void message(const char *title, const char *const *lines, size_t n, const char *footer = nullptr);
// Ersteinrichtung (noch kein WLAN gespeichert; Einrichtungs-WLAN ohne Passwort)
void portal(const char *apName, const char *ip);
// Einrichtungs-WLAN mit Passwort bei bekanntem Gerät: reason = nullptr → manuell geöffnet („WLANs verwalten“)
void wifiPortal(const char *title, const char *reason, const char *apName, const char *apPass, const char *ip, int minutes);
// kein WLAN, Einrichtungs-WLAN geschlossen; reopenMin = so lange öffnet es nach Druck auf den Einschaltknopf (0 = nie)
void wifiLost(const char *title, const char *reason, int reopenMin);
void serverError(const char *detail);
void revoked();
void blocked();
// Akku kritisch: dauerhaftes Bild „Bitte laden“ (das Gerät schläft danach bis zum Einschaltknopf)
void lowBattery(int percent);
// Selbsttest (ab 1.3.0): kompakte Liste von Zeilen
void selfTest(const char *const *lines, size_t n, const char *footer);
// Graustufen einmessen: Testbild (Graukeil, Text) mit Kandidat lut (0 = schwarzweiß), idx/count für die Anzeige
void grayTest(uint8_t lut, const char *name, int idx, int count);
void updating(const char *version);
void factoryReset();
void poweredOff();
}  // namespace screens
