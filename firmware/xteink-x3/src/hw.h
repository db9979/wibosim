// Tasten, Akku und Schlafen.
#pragma once
#include <Arduino.h>

namespace hw {
enum Button : uint8_t { NONE = 0, PREV, NEXT };
// OFF = Einschaltknopf WIBO_OFF_MS lang gehalten; NOTE = „Weiter“ (Seitentaste) WIBO_NOTE_HOLD_MS gehalten;
// SELFTEST = „Zurück“ WIBO_SELFTEST_HOLD_MS gehalten (ab 1.3.0, nur im Wachzustand)
enum Press : uint8_t { NO_PRESS = 0, SHORT, LONG, OFF, NOTE, SELFTEST };

// Rohwerte der Tastenleitern (mV) und daraus erkannte Taste
struct Adc {
  int l1 = -1, l2 = -1;
  Button key = NONE;
  bool power = false;
};
// Ladestandsmesser BQ27220: Ladestand %, Spannung mV, Strom mA (positiv = lädt), Mittelstrom mA, Temperatur in 0,1 °C
struct Fuel {
  bool ok = false;
  int soc = -1, mv = -1, ma = 0, avgMa = 0, temp10 = -2730;
};
// ein gemessener Tastendruck (Spannungen beim Erkennen)
struct KeySample {
  int16_t l1, l2;
  uint8_t key;    // Button
  uint8_t power;  // 1 = Einschaltknopf
};

void begin();
// aktuell gedrückte Taste (ohne Entprellung)
Button pressed();
// während langer Vorgänge (Laden, Zeichnen) aufrufen: merkt sich einen neuen Tastendruck
void poll();
// gemerkten Tastendruck abholen (NONE = keiner)
Button takeLatched();
// gemerkten Tastendruck nur ansehen (bleibt gemerkt)
Button peekLatched();
// wartet höchstens timeoutMs auf einen Tastendruck; liefert Taste und Art (kurz/lang).
// Im Stromsparmodus (setLowPower) schläft das Gerät zwischen den Abfragen kurz (Light-Sleep); Entprellen und Halten
// werden wach gemessen.
Press waitPress(uint32_t timeoutMs, Button &which);
// Stromsparmodus für das Warten auf Tasten: an = CPU auf WIBO_CPU_IDLE_MHZ und Light-Sleep zwischen den Abfragen
// (nur mit ausgeschaltetem WLAN!), aus = CPU auf WIBO_CPU_WIFI_MHZ (vor dem Verbinden)
void setLowPower(bool on);
// hängt das Gerät am USB eines Rechners? (dann kein Light-Sleep, damit die serielle Ausgabe bleibt)
bool usbPlugged();
// wie lange wird „Weiter“ (Seitentaste, nicht der Einschaltknopf) beim Start gehalten (bricht nach limitMs ab)
uint32_t holdTime(uint32_t limitMs);
// ist „Weiter“ an den Tastenleitern gedrückt? (ohne Einschaltknopf)
bool nextDown();
// ist der Einschaltknopf gedrückt?
bool powerDown();
// wie lange wird der Einschaltknopf gehalten (bricht nach limitMs ab)
uint32_t powerHoldTime(uint32_t limitMs);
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
// ab 1.3.0: Rohwerte, Ladestandsmesser, Laden, Tastendrücke zum Einmessen
Adc readAdc();
Fuel fuel();
// lädt der Akku? (Strom > WIBO_CHARGE_MA oder USB am Rechner)
bool charging();
// war der letzte erkannte Druck der Einschaltknopf?
bool lastWasPower();
// Spannungen des letzten erkannten Drucks
KeySample lastSample();
// gesammelte Tastendrücke seit dem letzten Abholen (übersteht den Tiefschlaf), höchstens kMaxSamples
constexpr int kMaxSamples = 8;
int samples(KeySample *out, int max);
void clearSamples();
// Ruhespannungen der Leitern beim Start (keine Taste gedrückt; -1 = unbekannt)
void idleMv(int &l1, int &l2);
}  // namespace hw
