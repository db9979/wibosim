// Bildschirme, die das Gerät selbst zeichnet (ohne Server): WLAN-Einrichtung, Fehler, Hinweise.
// Alles andere (Seiten, Kopplungscode mit QR-Code) rendert der Server.
#pragma once
#include <Arduino.h>

namespace screens {
// Überschrift, bis zu vier Absätze, Fußzeile; Texte in UTF-8 (Umlaute werden umgesetzt)
void message(const char *title, const char *const *lines, size_t n, const char *footer = nullptr);
void portal(const char *apName, const char *ip);
void noWifi(const char *ssid);
void serverError(const char *detail);
void revoked();
void blocked();
void lowBattery(int percent);
void updating(const char *version);
void factoryReset();
}  // namespace screens
