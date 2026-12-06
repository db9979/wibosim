// Tasten, Akku und Schlafen.
#pragma once
#include <Arduino.h>

namespace hw {
enum Button : uint8_t { NONE = 0, PREV, NEXT };
enum Press : uint8_t { NO_PRESS = 0, SHORT, LONG };

void begin();
// aktuell gedrückte Taste (ohne Entprellung)
Button pressed();
// während langer Vorgänge (Laden, Zeichnen) aufrufen: merkt sich einen neuen Tastendruck
void poll();
// gemerkten Tastendruck abholen (NONE = keiner)
Button takeLatched();
// wartet höchstens timeoutMs auf einen Tastendruck; liefert Taste und Art (kurz/lang)
Press waitPress(uint32_t timeoutMs, Button &which);
// wie lange wird „Weiter“ beim Start gehalten (bricht nach limitMs ab)
uint32_t holdTime(uint32_t limitMs);
// ist „Zurück“ gedrückt? (nur die Tastenleitern, auch wenn gleichzeitig der Einschaltknopf gedrückt ist)
bool backDown();
// wie lange wird „Zurück“ gehalten (bricht nach limitMs ab)
uint32_t backHoldTime(uint32_t limitMs);
// Ladestand in Prozent (-1 = unbekannt)
int battery();
// Tiefschlaf: Wecker nach seconds (0 = nur per Einschaltknopf)
[[noreturn]] void deepSleep(uint32_t seconds);
// wurde per Knopf geweckt?
bool wokeByButton();
}  // namespace hw
