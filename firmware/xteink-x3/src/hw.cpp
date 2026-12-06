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

// Tastendrücke mit Spannungen (zum Einmessen aus der Ferne, Kopfzeile X-Keys); bleiben im Tiefschlaf erhalten
RTC_DATA_ATTR KeySample rtcSamples[kMaxSamples];
RTC_DATA_ATTR uint8_t rtcSampleN = 0;
RTC_DATA_ATTR uint32_t rtcSampleMagic = 0;
KeySample last{-1, -1, 0, 0};
bool lastPower = false;
int idle1 = -1, idle2 = -1;

void remember(int a, int b, Button x, bool power) {
  last = KeySample{(int16_t)a, (int16_t)b, (uint8_t)x, (uint8_t)power};
  lastPower = power;
  if (rtcSampleMagic != 0x4B455931) { rtcSampleMagic = 0x4B455931; rtcSampleN = 0; }
  if (rtcSampleN < kMaxSamples) rtcSamples[rtcSampleN++] = last;
  else {
    memmove(rtcSamples, rtcSamples + 1, sizeof(KeySample) * (kMaxSamples - 1));
    rtcSamples[kMaxSamples - 1] = last;
  }
}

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
  // Ruhespannung der Leitern (nur wenn gerade nichts gedrückt ist)
  const int a = WIBO_PIN_BTN_ADC1 >= 0 ? analogReadMilliVolts(WIBO_PIN_BTN_ADC1) : -1;
  const int b = WIBO_PIN_BTN_ADC2 >= 0 ? analogReadMilliVolts(WIBO_PIN_BTN_ADC2) : -1;
  if (fromMv(1, a) == NONE && fromMv(2, b) == NONE) { idle1 = a; idle2 = b; }
}

Button pressed() {
  static bool powerWas = false;
  if (WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW) {
    if (!powerWas) { lastPower = true; powerWas = true; }
    return NEXT;
  }
  powerWas = false;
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
    if (x != NONE) {
      Serial.printf("[tasten] %s (Leiter 1: %d mV, Leiter 2: %d mV)\n", x == NEXT ? "Weiter" : "Zurück", a, b);
      remember(a, b, x, false);
    }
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
      // Einschaltknopf oder Seitentaste? (der Einschaltknopf zählt beim Blättern als „Weiter“)
      bool power = WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW;
      lastPower = power;
      bool powerSeen = power;  // irgendwann während des Haltens den Einschaltknopf gedrückt (z. B. Geste „WLANs verwalten“)
      while (pressed() == b) {
        if (millis() - down >= WIBO_LONG_MS) {
          which = b;
          // Einschaltknopf weiter gehalten: ausschalten statt neu laden
          while (power && digitalRead(WIBO_PIN_POWER) == LOW) {
            if (millis() - down >= WIBO_OFF_MS) {
              while (pressed() != NONE) delay(10);
              delay(50);  // losgelassen und entprellt, sonst weckt der Knopf sofort wieder
              return OFF;
            }
            delay(10);
          }
          // Seitentaste weiter gehalten: ab 1.3.0 Gesten nach Haltedauer (gemessen bis zum Loslassen)
          while (pressed() != NONE) {
            if (WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW) powerSeen = true;
            delay(10);
          }
          const uint32_t held = millis() - down;
          if (!power && !powerSeen) {
            if (b == PREV && held >= WIBO_SELFTEST_HOLD_MS) return SELFTEST;
            if (b == NEXT && held >= WIBO_NOTE_HOLD_MS) return NOTE;
          }
          return LONG;
        }
        if (WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW) powerSeen = true;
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

Adc readAdc() {
  Adc r;
  r.l1 = WIBO_PIN_BTN_ADC1 >= 0 ? analogReadMilliVolts(WIBO_PIN_BTN_ADC1) : -1;
  r.l2 = WIBO_PIN_BTN_ADC2 >= 0 ? analogReadMilliVolts(WIBO_PIN_BTN_ADC2) : -1;
  r.key = fromMv(1, r.l1);
  if (r.key == NONE) r.key = fromMv(2, r.l2);
  r.power = powerDown();
  return r;
}

// Befehlscodes des BQ27220 (Datenblatt TI, „Standard Commands“): 0x06 Temperatur (0,1 K), 0x08 Spannung (mV),
// 0x0C Strom (mA, vorzeichenbehaftet, positiv = Laden), 0x14 mittlerer Strom, 0x2C Ladestand (%)
Fuel fuel() {
  Fuel f;
  const int soc = fgRead(0x2C);
  if (soc < 0 || soc > 100) return f;
  f.ok = true;
  f.soc = soc;
  f.mv = fgRead(0x08);
  const int i = fgRead(0x0C), a = fgRead(0x14), t = fgRead(0x06);
  f.ma = i < 0 ? 0 : (int16_t)i;
  f.avgMa = a < 0 ? 0 : (int16_t)a;
  f.temp10 = t < 0 ? -2730 : t - 2731;
  return f;
}

bool charging() {
  if (usbPlugged()) return true;
  const Fuel f = fuel();
  return f.ok && (f.ma > WIBO_CHARGE_MA || f.avgMa > WIBO_CHARGE_MA);
}

bool lastWasPower() { return lastPower; }
KeySample lastSample() { return last; }

int samples(KeySample *out, int max) {
  if (rtcSampleMagic != 0x4B455931) return 0;
  const int n = min<int>(rtcSampleN, max);
  memcpy(out, rtcSamples + (rtcSampleN - n), sizeof(KeySample) * n);
  return n;
}

void clearSamples() { rtcSampleN = 0; }

void idleMv(int &l1, int &l2) {
  l1 = idle1;
  l2 = idle2;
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
