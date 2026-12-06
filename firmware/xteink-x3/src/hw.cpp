#include "hw.h"

#include <Wire.h>
#include <esp_sleep.h>

#include "config.h"

namespace hw {
namespace {
bool wireReady = false;
bool lowPower = false;
Button latched = NONE;
bool latchDown = true;  // eine beim Start gehaltene Taste (z. B. die Wecktaste) zählt erst nach dem Loslassen

const int kBands1[] = {WIBO_BTN1_BANDS};

// Spannung einer Tastenleiter → Taste (row 1 oder 2)
Button fromMv(int row, int mv) {
  if (mv >= WIBO_BTN_IDLE_MV) return NONE;
  if (row == 2) return mv < WIBO_BTN2_SPLIT_MV ? NEXT : PREV;
  if (mv < kBands1[0]) return NEXT;
  if (mv < kBands1[1]) return PREV;
  if (mv < kBands1[2]) return NEXT;
  return PREV;
}

// 16-Bit-Wert aus dem Ladestandsmesser (Little Endian); -1 bei Fehler
int fgRead(uint8_t reg) {
  if (!wireReady) return -1;
  Wire.beginTransmission(WIBO_FG_ADDR);
  Wire.write(reg);
  if (Wire.endTransmission(false) != 0) return -1;
  if (Wire.requestFrom((int)WIBO_FG_ADDR, 2) != 2) return -1;
  int lo = Wire.read(), hi = Wire.read();
  return lo | (hi << 8);
}
}  // namespace

void begin() {
  if (WIBO_PIN_POWER >= 0) pinMode(WIBO_PIN_POWER, INPUT_PULLUP);
  if (WIBO_PIN_BTN_ADC1 >= 0) pinMode(WIBO_PIN_BTN_ADC1, INPUT);
  if (WIBO_PIN_BTN_ADC2 >= 0) pinMode(WIBO_PIN_BTN_ADC2, INPUT);
  analogReadResolution(12);
  if (WIBO_PIN_SDA >= 0 && WIBO_PIN_SCL >= 0) wireReady = Wire.begin(WIBO_PIN_SDA, WIBO_PIN_SCL, 100000);
}

Button pressed() {
  if (WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW) return NEXT;
  int a = WIBO_PIN_BTN_ADC1 >= 0 ? analogReadMilliVolts(WIBO_PIN_BTN_ADC1) : 4000;
  int b = WIBO_PIN_BTN_ADC2 >= 0 ? analogReadMilliVolts(WIBO_PIN_BTN_ADC2) : 4000;
#if WIBO_DEBUG_BUTTONS
  static uint32_t last = 0;
  if (millis() - last > 250) { Serial.printf("[tasten] ADC1=%d mV ADC2=%d mV\n", a, b); last = millis(); }
#endif
  Button x = fromMv(1, a);
  if (x == NONE) x = fromMv(2, b);
  static Button lastLogged = NONE;
  if (x != lastLogged) {
    if (x != NONE) Serial.printf("[tasten] %s (Leiter 1: %d mV, Leiter 2: %d mV)\n", x == NEXT ? "Weiter" : "Zurück", a, b);
    lastLogged = x;
  }
  return x;
}

void poll() {
  const Button b = pressed();
  if (b != NONE && !latchDown && latched == NONE) latched = b;
  latchDown = b != NONE;
}

Button peekLatched() { return latched; }

Button takeLatched() {
  const Button b = latched;
  latched = NONE;
  return b;
}

// eine Abfragepause: im Stromsparmodus Light-Sleep (Zeitgeber), sonst delay
static bool napTimer = false;  // Light-Sleep-Zeitgeber gesetzt? (sonst meldet das Abschalten einen Fehler)

static void nap(uint32_t ms) {
#if WIBO_LIGHT_SLEEP
  if (lowPower && !usbPlugged()) {
    Serial.flush();  // sonst gehen angefangene Zeilen verloren
    esp_sleep_enable_timer_wakeup((uint64_t)ms * 1000ULL);
    napTimer = true;
    if (esp_light_sleep_start() == ESP_OK) return;
  }
#endif
  delay(ms);
}

bool usbPlugged() {
#if ARDUINO_USB_MODE && ARDUINO_USB_CDC_ON_BOOT
  return HWCDC::isPlugged();
#else
  return false;
#endif
}

void setLowPower(bool on) {
  if (on == lowPower) return;
  lowPower = on;
  setCpuFrequencyMhz(on ? WIBO_CPU_IDLE_MHZ : WIBO_CPU_WIFI_MHZ);
  if (!on && napTimer) {
    esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_TIMER);
    napTimer = false;
  }  // Zeitgeber des Light-Sleep nicht in den Tiefschlaf mitnehmen
  Serial.printf("[strom] %s (CPU %lu MHz%s)\n", on ? "sparen" : "normal", (unsigned long)getCpuFrequencyMhz(),
                on && WIBO_LIGHT_SLEEP ? (usbPlugged() ? ", USB angeschlossen: kein Light-Sleep" : ", Light-Sleep beim Warten") : "");
}

Press waitPress(uint32_t timeoutMs, Button &which) {
  which = NONE;
  uint32_t t0 = millis();
  while (millis() - t0 < timeoutMs) {
    Button b = pressed();
    if (b != NONE) {
      delay(30);  // entprellen
      if (pressed() != b) continue;
      uint32_t down = millis();
      while (pressed() == b) {
        if (millis() - down >= WIBO_LONG_MS) {
          which = b;
          // Einschaltknopf weiter gehalten: ausschalten statt neu laden
          const bool power = WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW;
          while (power && digitalRead(WIBO_PIN_POWER) == LOW) {
            if (millis() - down >= WIBO_OFF_MS) {
              while (pressed() != NONE) delay(10);
              delay(50);  // losgelassen und entprellt, sonst weckt der Knopf sofort wieder
              return OFF;
            }
            delay(10);
          }
          while (pressed() != NONE) delay(10);
          return LONG;
        }
        delay(10);
      }
      which = b;
      return SHORT;
    }
    nap(lowPower ? WIBO_IDLE_POLL_MS : 20);
  }
  return NO_PRESS;
}

// „Weiter“ an den Tastenleitern – ohne den Einschaltknopf (der zählt beim Blättern als „Weiter“, hier aber nicht:
// sonst löst langes Halten des Einschaltknopfs zum Ausschalten nach 10 s die Werkseinstellungen aus)
static bool nextLadderDown() {
  if (WIBO_PIN_BTN_ADC1 >= 0 && fromMv(1, analogReadMilliVolts(WIBO_PIN_BTN_ADC1)) == NEXT) return true;
  return WIBO_PIN_BTN_ADC2 >= 0 && fromMv(2, analogReadMilliVolts(WIBO_PIN_BTN_ADC2)) == NEXT;
}

uint32_t holdTime(uint32_t limitMs) {
  uint32_t t0 = millis();
  while (nextLadderDown() && millis() - t0 < limitMs) delay(20);
  return millis() - t0;
}

bool nextDown() { return nextLadderDown(); }

bool powerDown() { return WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW; }

uint32_t powerHoldTime(uint32_t limitMs) {
  uint32_t t0 = millis();
  while (powerDown() && millis() - t0 < limitMs) delay(20);
  return millis() - t0;
}

bool backDown() {
  if (WIBO_PIN_BTN_ADC1 >= 0 && fromMv(1, analogReadMilliVolts(WIBO_PIN_BTN_ADC1)) == PREV) return true;
  return WIBO_PIN_BTN_ADC2 >= 0 && fromMv(2, analogReadMilliVolts(WIBO_PIN_BTN_ADC2)) == PREV;
}

uint32_t backHoldTime(uint32_t limitMs) {
  uint32_t t0 = millis();
  while (backDown() && millis() - t0 < limitMs) delay(20);
  return millis() - t0;
}

int battery() {
  int soc = fgRead(0x2C);  // StateOfCharge in %
  if (soc >= 0 && soc <= 100) return soc;
  if (WIBO_PIN_BAT_ADC >= 0) {
    float v = analogReadMilliVolts(WIBO_PIN_BAT_ADC) * WIBO_BAT_DIVIDER / 1000.0f;
    // grobe Kennlinie für Li-Ion: 3,3 V leer … 4,15 V voll
    int p = (int)((v - 3.3f) / (4.15f - 3.3f) * 100.0f);
    return p < 0 ? 0 : p > 100 ? 100 : p;
  }
  return -1;
}

void deepSleep(uint32_t seconds) {
  esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_ALL);  // nichts vom Light-Sleep übernehmen (sonst weckt der 40-ms-Zeitgeber)
  if (seconds) esp_sleep_enable_timer_wakeup((uint64_t)seconds * 1000000ULL);
  if (WIBO_PIN_POWER >= 0 && WIBO_PIN_POWER <= 5) {
    esp_deep_sleep_enable_gpio_wakeup(1ULL << WIBO_PIN_POWER, ESP_GPIO_WAKEUP_GPIO_LOW);
  }
#if WIBO_WAKE_ADC_PINS
  // die unterste Taste jeder Leiter zieht die Leitung fast auf 0 V und kann so wecken (nur GPIO 0–5); nur wenn die Leitung
  // gerade in Ruhe ist, sonst wacht das Gerät sofort wieder auf
  for (int pin : {WIBO_PIN_BTN_ADC1, WIBO_PIN_BTN_ADC2}) {
    if (pin < 0 || pin > 5 || analogReadMilliVolts(pin) < WIBO_BTN_IDLE_MV) continue;
    esp_deep_sleep_enable_gpio_wakeup(1ULL << pin, ESP_GPIO_WAKEUP_GPIO_LOW);
  }
#endif
  Serial.printf("[schlaf] %lu s\n", (unsigned long)seconds);
  Serial.flush();
  esp_deep_sleep_start();
}

// nur der Einschaltknopf zählt als „per Knopf geweckt“ (blättert eine Seite weiter)
bool wokeByButton() {
  if (esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_GPIO) return false;
  if (WIBO_PIN_POWER < 0) return false;
  const uint64_t mask = esp_sleep_get_gpio_wakeup_status();
  const bool power = mask == 0 || (mask & (1ULL << WIBO_PIN_POWER));  // 0 = unbekannt: dann war es der einzige Weckpin
  Serial.printf("[start] geweckt per Taste (GPIO-Maske 0x%llx)%s\n", (unsigned long long)mask, power ? "" : " – nicht der Einschaltknopf, kein Blättern");
  return power;
}
}  // namespace hw
