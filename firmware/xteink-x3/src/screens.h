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
void updateFailed(const char *version);
void factoryReset();
void poweredOff();

// ab 1.3.2: Einblendungen in ein Seitenbild aus dem Flash (Ebene im RAM, vor dem Zeichnen; Hochformat-Koordinaten wie
// beim Server). Zustandsfeld unten links unter „Stand“ (Server: pages.js SLEEP_FIELD, x 20…229, y 775…791): Text mit
// gefülltem Punkt, z. B. „Tasten bereit“ oder „lädt Seite 3 ...“
void stampField(uint8_t *plane, const char *text);
// Hinweis unten mittig, weiß auf schwarz, z. B. „Offline - Stand vor 12 Min.“ (Seite aus dem Flash ohne Verbindung)
void stampNote(uint8_t *plane, const char *text);
// ab 1.6.0: Uhr-Feld (X-Field) mit Text überschreiben: Kasten x/y/w/h (Hochformat) leeren, Text mit der eingebauten Schrift
// in Größe size (2 = 12 × 16 Pixel je Zeichen; passt er nicht, eine Stufe kleiner), inv = weiß auf Schwarz, right = rechtsbündig;
// ab 1.9.0 center = waagrecht mittig, Größe bis 16 (großer Countdown)
void stampText(uint8_t *plane, int x, int y, int w, int h, int size, bool inv, bool right, const char *text, bool center = false);
// ab 1.4.0: Testmuster der Teilaktualisierung in eine Ebene zeichnen: step 0 = volles Bild (Felder leer), 1 … steps = Feld
// step schwarz und Zähler (kleiner geänderter Bereich)
void testPattern(uint8_t *plane, int step, int steps);
}  // namespace screens
