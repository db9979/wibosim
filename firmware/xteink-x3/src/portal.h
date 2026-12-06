// Einrichtungs-WLAN „WiBoSim-Monitor“ mit Captive Portal: WLANs (bis zu WIBO_MAX_WIFI) verwalten, Adresse des Spiels eintragen.
#pragma once
#include "settings.h"

namespace portal {
enum class Mode : uint8_t {
  SETUP,    // noch kein WLAN gespeichert: offen, ohne Passwort
  NO_WIFI,  // kein bekanntes WLAN erreichbar (neuer Standort): mit Passwort auf dem Display
  MANUAL,   // beim Start „Zurück“ gehalten: mit Passwort auf dem Display
};

enum class Result : uint8_t {
  TIMEOUT,  // Zeit abgelaufen, nichts geändert
  BUTTON,   // Taste am Gerät gedrückt (nicht bei SETUP): beenden, sofort erneut suchen
  CHANGED,  // „Fertig“ gewählt oder etwas gespeichert (dann zwei Minuten ohne weitere Eingabe)
};

// Öffnet das Einrichtungs-WLAN für höchstens timeoutMs und schaltet es danach wieder ab (WLAN aus). Der Aufrufer verbindet
// sich danach neu bzw. schläft. title/reason: Überschrift und Grund für den Bildschirm bei NO_WIFI.
// Das Display zeigt danach noch die Anleitung – der Aufrufer muss die nächste Seite neu zeichnen lassen.
Result run(Settings &s, Mode mode, uint32_t timeoutMs, const char *title = nullptr, const char *reason = nullptr);
}  // namespace portal
