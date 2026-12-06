// Einrichtungs-WLAN „WiBoSim-Monitor“ mit Captive Portal: Heim-WLAN, Passwort und Adresse des Spiels eintragen.
#pragma once
#include "settings.h"

namespace portal {
// läuft, bis gespeichert wurde (dann Neustart) oder die Zeit abläuft (dann Tiefschlaf)
[[noreturn]] void run(Settings &s);
}
