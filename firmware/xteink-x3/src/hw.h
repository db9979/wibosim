// Tasten, Akku und Schlafen.
#pragma once
#include <Arduino.h>

namespace hw {
// RELOAD (ab 1.3.1) = eine eingemessene Taste, der im Spiel „Neu laden“ zugeordnet ist (wirkt wie langer Druck)
enum Button : uint8_t { NONE = 0, PREV, NEXT, RELOAD };
// OFF = Einschaltknopf WIBO_OFF_MS lang gehalten; NOTE = „Weiter“ (Seitentaste) WIBO_NOTE_HOLD_MS gehalten;
// SELFTEST = „Zurück“ WIBO_SELFTEST_HOLD_MS gehalten (ab 1.3.0, nur im Wachzustand); LONG2 (ab 1.5.0) = „Zurück“
// WIBO_ACT_HOLD2_MS bis unter WIBO_SELFTEST_HOLD_MS gehalten – dritte Aktion einer Seite, sonst wie LONG
enum Press : uint8_t { NO_PRESS = 0, SHORT, LONG, OFF, NOTE, SELFTEST, LONG2 };

// Werte der Tastenleitern (mV und Rohwert 0…4095) und daraus erkannte Taste
struct Adc {
  int l1 = -1, l2 = -1;  // mV
  int r1 = -1, r2 = -1;  // Rohwert (analogRead, 12 Bit, 11 dB)
  Button key = NONE;
  int idx = -1;          // Nummer der eingemessenen Taste (-1 = Standardgrenzen bzw. keine)
  bool power = false;
};
// Ladestandsmesser BQ27220: Ladestand %, Spannung mV, Strom mA (positiv = lädt), Mittelstrom mA, Temperatur in 0,1 °C
struct Fuel {
  bool ok = false;
  int soc = -1, mv = -1, ma = 0, avgMa = 0, temp10 = -2730;
};
// ein gemessener Tastendruck. Ab 1.3.1 jede deutliche, stabile Abweichung einer Leiter vom Ruhewert – auch wenn keine Taste
// erkannt wurde – mit mV und Rohwert beider Leitern und Umständen (USB, Light-Sleep), zum Einmessen aus der Ferne.
struct KeySample {
  int16_t l1, l2;  // mV
  int16_t r1, r2;  // Rohwert
  uint8_t key;     // Button (NONE = Abweichung ohne erkannte Taste)
  uint8_t power;   // 1 = Einschaltknopf
  uint8_t flags;   // Bits: 1 USB angeschlossen, 2 kurz vorher Light-Sleep, 4 eingemessene Grenzen aktiv
  int8_t idx;      // eingemessene Taste (-1 = keine)
};
constexpr uint8_t kFlagUsb = 1, kFlagLight = 2, kFlagTable = 4;

// Eingemessene Tasten (ab 1.3.1, NVS „wibokeys“): Zentrum je Taste (mV) und Leiter, zugeordnete Wirkung. Grenzen = Mitte
// zwischen benachbarten Zentren derselben Leiter; „frei ab“ je Leiter (0 = Ruhewert − WIBO_BTN_FREE_GAP_MV).
// rev = Stand vom Server (X-Config kt); pending = am Gerät eingemessen, Server hat es noch nicht bestätigt.
constexpr int kMaxCal = 6;
struct CalKey {
  uint8_t ladder;  // 1 oder 2
  uint8_t act;     // Button: NEXT, PREV, RELOAD oder NONE (= nichts)
  int16_t mv;      // Zentrum
  int16_t raw;     // Zentrum als Rohwert (nur zur Anzeige, -1 = unbekannt)
};
struct KeyTable {
  uint16_t rev = 0;
  uint8_t pending = 0;
  uint8_t n = 0;
  int16_t free[2] = {0, 0};
  CalKey k[kMaxCal];
};

void begin();
// aktuell gedrückte Taste (ohne Entprellung)
Button pressed();
// während langer Vorgänge (Laden, Zeichnen) aufrufen: merkt sich einen neuen Tastendruck
void poll();
// gemerkten Tastendruck abholen (NONE = keiner); ab 1.3.2 eine Warteschlange mit bis zu 3 Drücken, ältester zuerst
Button takeLatched();
// ältesten gemerkten Tastendruck nur ansehen (bleibt gemerkt)
Button peekLatched();
// ab 1.3.2: verworfene Drücke seit dem letzten Abholen – Warteschlange voll, Entprellen gescheitert (danach 0)
void takeRejects(uint8_t &full, uint8_t &bounce);
// wartet höchstens timeoutMs auf einen Tastendruck; liefert Taste und Art (kurz/lang).
// Im Stromsparmodus (setLowPower) schläft das Gerät zwischen den Abfragen kurz (Light-Sleep); Entprellen und Halten
// werden wach gemessen.
Press waitPress(uint32_t timeoutMs, Button &which);
// Stromsparmodus für das Warten auf Tasten: an = CPU auf WIBO_CPU_IDLE_MHZ und Light-Sleep zwischen den Abfragen
// (nur mit ausgeschaltetem WLAN!), aus = CPU auf WIBO_CPU_WIFI_MHZ (vor dem Verbinden)
void setLowPower(bool on);
// ab 1.7.0: im Stromsparmodus kurz auf vollen Takt (WIBO_CPU_FAST_MHZ) für Rechnen, Lesen aus dem Flash und Senden ans
// Display; aus = zurück auf WIBO_CPU_IDLE_MHZ. Mit WLAN (kein Stromsparmodus) ohne Wirkung.
void cpuBoost(bool on);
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
constexpr int kMaxSamples = 12;
int samples(KeySample *out, int max);
void clearSamples();
// Ruhespannungen der Leitern beim Start (keine Taste gedrückt; -1 = unbekannt)
void idleMv(int &l1, int &l2);
// ab 1.3.1: Ruhewerte als Rohwert, wirksame „frei ab“-Grenzen (mV) je Leiter
void idleRaw(int &r1, int &r2);
void freeMv(int &f1, int &f2);
// Light-Sleep beim Warten auf Tasten eingebaut und gerade möglich? (ab 1.3.1 ab Werk aus, WIBO_LIGHT_SLEEP)
bool lightSleepActive();
// eingemessene Tasten
const KeyTable &keyTable();
void setKeyTable(const KeyTable &t);  // speichert im NVS
void resetKeyTable();                 // zurück auf die Standardgrenzen
// X-Config: „kt=rev,frei1,frei2,1N5,1P1110,…“ übernehmen (nicht, solange eine eigene Einmessung unbestätigt ist);
// true = geändert
bool applyKeyConfig(const String &cfg);
// X-Config: „kc=1“ = Server bittet um das Einmessen der Tasten
bool calRequested(const String &cfg);
// Einmessen: wartet höchstens timeoutMs auf eine stabile Abweichung einer Leiter (≥ 150 ms ruhig) und danach auf das Loslassen.
// Liefert 1/2 (Leiter) mit Zentrum in mv/raw, 0 = Zeit um, -1 = Einschaltknopf gedrückt
int measureKey(uint32_t timeoutMs, int &mv, int &raw);
}  // namespace hw
