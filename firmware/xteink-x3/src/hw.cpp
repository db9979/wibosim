#include "hw.h"

#include <Preferences.h>
#include <Wire.h>
#include <esp_sleep.h>
#include <driver/gpio.h>

#include "config.h"

namespace hw {
namespace {
bool wireReady = false;
bool lowPower = false;
// ab 1.3.2: bis zu 3 Drücke während Laden/Zeichnen merken (vorher nur einen); volle Warteschlange und gescheitertes
// Entprellen werden gezählt (X-Acts)
constexpr int kLatchMax = 3;
Button latched[kLatchMax] = {NONE, NONE, NONE};
uint8_t latchN = 0, latchFull = 0, bounced = 0;
bool latchDown = true;  // eine beim Start gehaltene Taste (z. B. die Wecktaste) zählt erst nach dem Loslassen

constexpr int kBands1[] = {WIBO_BTN1_BANDS};
// „frei ab“ nie tiefer als knapp über der obersten Standardstufe von Leiter 1
constexpr int kFreeMin = kBands1[2] + 150;

// Tastendrücke mit Spannungen (zum Einmessen aus der Ferne, Kopfzeile X-Keys); bleiben im Tiefschlaf erhalten
RTC_DATA_ATTR KeySample rtcSamples[kMaxSamples];
RTC_DATA_ATTR uint8_t rtcSampleN = 0;
RTC_DATA_ATTR uint32_t rtcSampleMagic = 0;
// letzter brauchbarer Ruhewert (falls beim Start gerade eine Taste gehalten wird)
RTC_DATA_ATTR int16_t rtcIdle[4] = {-1, -1, -1, -1};
constexpr uint32_t kSampleMagic = 0x4B455932;  // „KEY2“ (ab 1.3.1 mit Rohwerten)
KeySample last{-1, -1, -1, -1, 0, 0, 0, -1};
bool lastPower = false;
int idle1 = -1, idle2 = -1, idleR1 = -1, idleR2 = -1;
uint32_t lastLightMs = 0;  // Ende des letzten Light-Sleeps (0 = noch keiner)

KeyTable table;
constexpr uint32_t kTableMagic = 0x4B544231;  // „KTB1“

void remember(const KeySample &s) {
  last = s;
  if (rtcSampleMagic != kSampleMagic) { rtcSampleMagic = kSampleMagic; rtcSampleN = 0; }
  if (rtcSampleN < kMaxSamples) rtcSamples[rtcSampleN++] = s;
  else {
    memmove(rtcSamples, rtcSamples + 1, sizeof(KeySample) * (kMaxSamples - 1));
    rtcSamples[kMaxSamples - 1] = s;
  }
}

// „frei ab“ der Leiter (darüber keine Taste): eingestellt, sonst Ruhewert − Abstand, sonst die feste Vorgabe.
// Am X3 liegt Leiter 1 in Ruhe bei ≈ 2940 mV – die feste Grenze 2850 war nur 90 mV entfernt (zu knapp).
int freeOf(int row) {
  const int set = table.free[row - 1];
  if (set > 0) return set;
  const int idle = row == 1 ? idle1 : idle2;
  if (idle < 0) return WIBO_BTN_IDLE_MV;
  return constrain(idle - WIBO_BTN_FREE_GAP_MV, kFreeMin, 3300);
}

// Standardgrenzen (ohne Einmessung) wie bisher
Button fromMvDefault(int row, int mv) {
  if (mv >= freeOf(row)) return NONE;
  if (row == 2) return mv < WIBO_BTN2_SPLIT_MV ? NEXT : PREV;
  if (mv < kBands1[0]) return NEXT;
  if (mv < kBands1[1]) return PREV;
  if (mv < kBands1[2]) return NEXT;
  return PREV;
}

// Spannung einer Tastenleiter → Taste (row 1 oder 2); mit eingemessenen Tasten die nächstgelegene dieser Leiter
Button classify(int row, int mv, int *idx = nullptr) {
  if (idx) *idx = -1;
  if (mv < 0) return NONE;
  int best = -1, bestD = 1 << 30;
  for (int i = 0; i < table.n; i++) {
    if (table.k[i].ladder != row) continue;
    const int d = abs(mv - table.k[i].mv);
    if (d < bestD) { bestD = d; best = i; }
  }
  if (best < 0) return fromMvDefault(row, mv);
  if (mv >= freeOf(row)) return NONE;
  if (idx) *idx = best;
  return (Button)table.k[best].act;
}

Button fromMv(int row, int mv) { return classify(row, mv); }

// eine Leiter lesen: Rohwert und mV (zwei Wandlungen)
void readPin(int pin, int &mv, int &raw) {
  if (pin < 0) { mv = raw = -1; return; }
  raw = analogRead(pin);
  mv = analogReadMilliVolts(pin);
}

// Dämpfung ausdrücklich setzen (ab 1.3.1; 11 dB = Messbereich bis ≈ 3,1 V) – beim Start und nach jedem Light-Sleep
void adcSetup() {
  analogReadResolution(12);
  if (WIBO_PIN_BTN_ADC1 >= 0) analogSetPinAttenuation(WIBO_PIN_BTN_ADC1, ADC_11db);
  if (WIBO_PIN_BTN_ADC2 >= 0) analogSetPinAttenuation(WIBO_PIN_BTN_ADC2, ADC_11db);
}

bool lightRecently() { return lastLightMs && millis() - lastLightMs < 2000; }

uint8_t sampleFlags() {
  return (usbPlugged() ? kFlagUsb : 0) | (lightRecently() ? kFlagLight : 0) | (table.n ? kFlagTable : 0);
}

// Abweichung vom Ruhewert verfolgen: jede deutliche Abweichung, die ≥ WIBO_BTN_STABLE_MS ruhig steht, wird einmal je Druck
// protokolliert (auch ohne erkannte Taste); ein kürzerer Druck beim Loslassen.
struct Track {
  uint32_t since = 0;  // Beginn der ruhigen Abweichung (0 = in Ruhe)
  int ref = 0;         // Bezugswert (mV) der abweichenden Leiter
  int polls = 0;
  bool logged = false;
  KeySample s{};
} trk;

bool deviates(int row, int mv) {
  if (mv < 0) return false;
  const int idle = row == 1 ? idle1 : idle2;
  if (idle >= 0) return idle - mv > WIBO_BTN_DEV_MV;
  return mv < freeOf(row);
}

void track(int a, int ra, int b, int rb, Button x, int idx) {
  const bool d1 = deviates(1, a), d2 = deviates(2, b);
  const uint32_t now = millis();
  if (!d1 && !d2) {
    if (trk.since && !trk.logged && trk.polls >= 2) remember(trk.s);  // kurzer Druck: beim Loslassen
    trk = Track();
    return;
  }
  const int v = d1 && (!d2 || (idle1 - a) >= (idle2 - b)) ? a : b;
  if (!trk.since || abs(v - trk.ref) > WIBO_BTN_STABLE_MV) {
    if (trk.logged) { trk.ref = v; return; }  // schon gemeldet: Wackeln beim Halten nicht noch einmal
    trk.since = now ? now : 1;
    trk.ref = v;
    trk.polls = 0;
  }
  trk.polls++;
  trk.s = KeySample{(int16_t)a, (int16_t)b, (int16_t)ra, (int16_t)rb, (uint8_t)x, 0, sampleFlags(), (int8_t)idx};
  if (!trk.logged && now - trk.since >= WIBO_BTN_STABLE_MS) {
    remember(trk.s);
    trk.logged = true;
    Serial.printf("[tasten] Abweichung: L1 %d mV (roh %d), L2 %d mV (roh %d) -> %s%s%s\n", a, ra, b, rb,
                  x == NEXT ? "Weiter" : x == PREV ? "Zurück" : x == RELOAD ? "Neu laden" : "keine Taste",
                  usbPlugged() ? ", USB" : "", lightRecently() ? ", nach Light-Sleep" : "");
  }
}

void loadTable() {
  Preferences p;
  if (!p.begin("wibokeys", false)) return;  // schreibend öffnen: legt den Bereich an (lesend gäbe „nvs_open failed: NOT_FOUND“)
  uint32_t magic = 0;
  KeyTable t;
  if (p.getBytesLength("t") == sizeof(uint32_t) + sizeof(KeyTable)) {
    uint8_t buf[sizeof(uint32_t) + sizeof(KeyTable)];
    p.getBytes("t", buf, sizeof(buf));
    memcpy(&magic, buf, sizeof(magic));
    memcpy(&t, buf + sizeof(magic), sizeof(t));
  }
  p.end();
  if (magic != kTableMagic || t.n > kMaxCal) return;
  for (int i = 0; i < t.n; i++)
    if ((t.k[i].ladder != 1 && t.k[i].ladder != 2) || t.k[i].act > RELOAD) return;
  table = t;
}

void saveTable() {
  Preferences p;
  if (!p.begin("wibokeys", false)) return;
  uint8_t buf[sizeof(uint32_t) + sizeof(KeyTable)];
  memcpy(buf, &kTableMagic, sizeof(kTableMagic));
  memcpy(buf + sizeof(kTableMagic), &table, sizeof(table));
  p.putBytes("t", buf, sizeof(buf));
  p.end();
}

void logTable(const char *why) {
  Serial.printf("[tasten] %s: %d eingemessene Taste%s (Stand %u%s), frei ab %d / %d mV\n", why, table.n, table.n == 1 ? "" : "n", table.rev,
                table.pending ? ", Server noch nicht bestätigt" : "", freeOf(1), freeOf(2));
  for (int i = 0; i < table.n; i++)
    Serial.printf("[tasten]   %d: Leiter %u, %d mV -> %s\n", i + 1, table.k[i].ladder, table.k[i].mv,
                  table.k[i].act == NEXT ? "Weiter" : table.k[i].act == PREV ? "Zurück" : table.k[i].act == RELOAD ? "Neu laden" : "nichts");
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
  // ab 1.4.2: Sperren aus dem Tiefschlaf lösen (gpio_deep_sleep_hold_en hält alle digitalen Pins; Display, Tasten und I2C
  // müssen danach wieder frei schaltbar sein)
  gpio_deep_sleep_hold_dis();
  for (int pin = 0; pin <= 21; pin++) {
    if (pin >= 11 && pin <= 17 && pin != WIBO_PIN_LATCH) continue;   // Flash-Leitungen nicht anfassen
    gpio_hold_dis((gpio_num_t)pin);
  }
  // Halteleitung sofort HIGH: eine Sperre aus dem letzten Schlaf lösen, sonst bliebe das Schreiben wirkungslos
  if (WIBO_PIN_LATCH >= 0) {
    gpio_hold_dis((gpio_num_t)WIBO_PIN_LATCH);
    pinMode(WIBO_PIN_LATCH, OUTPUT);
    digitalWrite(WIBO_PIN_LATCH, HIGH);
  }
  if (WIBO_PIN_POWER >= 0) pinMode(WIBO_PIN_POWER, INPUT_PULLUP);
  if (WIBO_PIN_BTN_ADC1 >= 0) pinMode(WIBO_PIN_BTN_ADC1, INPUT);
  if (WIBO_PIN_BTN_ADC2 >= 0) pinMode(WIBO_PIN_BTN_ADC2, INPUT);
  adcSetup();
  if (WIBO_PIN_SDA >= 0 && WIBO_PIN_SCL >= 0) wireReady = Wire.begin(WIBO_PIN_SDA, WIBO_PIN_SCL, 100000);
  loadTable();
  // Ruhewerte der Leitern (Mittel aus 4 Messungen). Nur übernehmen, wenn die Leiter sicher in Ruhe ist (über der
  // Mindestgrenze + Abstand); sonst – z. B. beim Start gehaltene Taste – den letzten brauchbaren Wert aus dem RTC-Speicher.
  int m[2] = {0, 0}, r[2] = {0, 0};
  const int pins[2] = {WIBO_PIN_BTN_ADC1, WIBO_PIN_BTN_ADC2};
  for (int k = 0; k < 4; k++)
    for (int i = 0; i < 2; i++) {
      int mv, raw;
      readPin(pins[i], mv, raw);
      m[i] += mv;
      r[i] += raw;
    }
  for (int i = 0; i < 2; i++) {
    const int mv = m[i] / 4, raw = r[i] / 4;
    const bool ok = pins[i] >= 0 && mv >= kFreeMin + WIBO_BTN_FREE_GAP_MV;
    if (ok) { rtcIdle[i] = (int16_t)mv; rtcIdle[2 + i] = (int16_t)raw; }
    (i ? idle2 : idle1) = ok ? mv : rtcIdle[i];
    (i ? idleR2 : idleR1) = ok ? raw : rtcIdle[2 + i];
  }
  Serial.printf("[tasten] Ruhewerte: L1 %d mV (roh %d), L2 %d mV (roh %d); frei ab %d / %d mV; Light-Sleep beim Warten %s\n", idle1, idleR1,
                idle2, idleR2, freeOf(1), freeOf(2), WIBO_LIGHT_SLEEP ? "an" : "aus");
  if (table.n || table.rev) logTable("eingemessen");
}

Button pressed() {
  static bool powerWas = false;
  if (WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW) {
    if (!powerWas) { lastPower = true; powerWas = true; }
    return NEXT;
  }
  powerWas = false;
  int a, ra, b, rb;
  readPin(WIBO_PIN_BTN_ADC1, a, ra);
  readPin(WIBO_PIN_BTN_ADC2, b, rb);
#if WIBO_DEBUG_BUTTONS
  static uint32_t dbg = 0;
  if (millis() - dbg > 250) { Serial.printf("[tasten] ADC1=%d mV (roh %d) ADC2=%d mV (roh %d)\n", a, ra, b, rb); dbg = millis(); }
#endif
  int idx = -1;
  Button x = classify(1, a, &idx);
  if (x == NONE) x = classify(2, b, &idx);
  static Button lastLogged = NONE;
  if (x != lastLogged) {
    if (x != NONE) Serial.printf("[tasten] %s (Leiter 1: %d mV, Leiter 2: %d mV)\n", x == NEXT ? "Weiter" : x == PREV ? "Zurück" : "Neu laden", a, b);
    lastLogged = x;
  }
  track(a, ra, b, rb, x, idx);
  return x;
}

void poll() {
  static uint32_t upAt = 0;  // seit wann losgelassen (ab 1.3.2: ein Prellen beim Loslassen zählt nicht als zweiter Druck)
  const Button b = pressed();
  if (b != NONE && !latchDown && millis() - upAt >= 40) {
    if (latchN < kLatchMax) latched[latchN++] = b;
    else if (latchFull < 255) latchFull++;
  }
  if (b == NONE && latchDown) upAt = millis();
  latchDown = b != NONE;
}

Button peekLatched() { return latchN ? latched[0] : NONE; }

void takeRejects(uint8_t &full, uint8_t &bounce) {
  full = latchFull;
  bounce = bounced;
  latchFull = bounced = 0;
}

Button takeLatched() {
  if (!latchN) return NONE;
  const Button b = latched[0];
  for (int i = 1; i < latchN; i++) latched[i - 1] = latched[i];
  latched[--latchN] = NONE;
  return b;
}

// eine Abfragepause. Ab 1.3.1 ab Werk ohne Light-Sleep (WIBO_LIGHT_SLEEP 0): Am X3 reagierten die Seitentasten auf Akku nicht,
// am USB (dort schlief das Gerät nie) dagegen schon – der einzige Unterschied im Ablauf war der Light-Sleep zwischen den
// Abfragen. Eingebaut (WIBO_LIGHT_SLEEP 1) schläft es höchstens 20 ms und stellt danach den ADC neu ein (Dämpfung, eine
// Messung verwerfen).
static bool napTimer = false;  // Light-Sleep-Zeitgeber gesetzt? (sonst meldet das Abschalten einen Fehler)

static void nap(uint32_t ms) {
#if WIBO_LIGHT_SLEEP
  if (lowPower && !usbPlugged()) {
    Serial.flush();  // sonst gehen angefangene Zeilen verloren
    esp_sleep_enable_timer_wakeup((uint64_t)min<uint32_t>(ms, 20) * 1000ULL);
    napTimer = true;
    if (esp_light_sleep_start() == ESP_OK) {
      lastLightMs = millis();
      if (!lastLightMs) lastLightMs = 1;
      adcSetup();
      if (WIBO_PIN_BTN_ADC1 >= 0) (void)analogRead(WIBO_PIN_BTN_ADC1);  // erste Messung nach dem Aufwachen verwerfen
      if (WIBO_PIN_BTN_ADC2 >= 0) (void)analogRead(WIBO_PIN_BTN_ADC2);
      return;
    }
  }
#endif
  delay(ms);
}

bool lightSleepActive() { return WIBO_LIGHT_SLEEP && lowPower && !usbPlugged(); }

bool usbPlugged() {
#if ARDUINO_USB_MODE && ARDUINO_USB_CDC_ON_BOOT
  return HWCDC::isPlugged();
#else
  return false;
#endif
}

static bool boosted = false;
void cpuBoost(bool on) {
  if (!lowPower || on == boosted || WIBO_CPU_FAST_MHZ == WIBO_CPU_IDLE_MHZ) return;
  boosted = on;
  setCpuFrequencyMhz(on ? WIBO_CPU_FAST_MHZ : WIBO_CPU_IDLE_MHZ);
}

void setLowPower(bool on) {
  if (on == lowPower) return;
  lowPower = on;
  boosted = false;
  setCpuFrequencyMhz(on ? WIBO_CPU_IDLE_MHZ : WIBO_CPU_WIFI_MHZ);
  if (!on && napTimer) {
    esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_TIMER);
    napTimer = false;
  }  // Zeitgeber des Light-Sleep nicht in den Tiefschlaf mitnehmen
  Serial.printf("[strom] %s (CPU %lu MHz%s)\n", on ? "sparen" : "normal", (unsigned long)getCpuFrequencyMhz(),
                on ? (WIBO_LIGHT_SLEEP ? (usbPlugged() ? ", USB angeschlossen: kein Light-Sleep" : ", Light-Sleep beim Warten") : ", ohne Light-Sleep") : "");
}

// Sicherung: eine Leiter, die länger als so lange „gedrückt“ meldet, gilt als gestört (sonst hinge das Warten für immer)
constexpr uint32_t kStuckMs = 20000;

Press waitPress(uint32_t timeoutMs, Button &which) {
  which = NONE;
  uint32_t t0 = millis();
  while (millis() - t0 < timeoutMs) {
    Button b = pressed();
    if (b != NONE) {
      delay(30);  // entprellen
      if (pressed() != b) {
        if (bounced < 255) bounced++;
        continue;
      }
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
              while (pressed() != NONE && millis() - down < kStuckMs) delay(10);
              delay(50);  // losgelassen und entprellt, sonst weckt der Knopf sofort wieder
              return OFF;
            }
            delay(10);
          }
          // Seitentaste weiter gehalten: ab 1.3.0 Gesten nach Haltedauer (gemessen bis zum Loslassen)
          while (pressed() != NONE) {
            if (WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW) powerSeen = true;
            if (millis() - down >= kStuckMs) {
              Serial.println("[tasten] Leiter meldet seit 20 s eine Taste – gestört, ignoriert");
              which = NONE;
              return NO_PRESS;
            }
            delay(10);
          }
          const uint32_t held = millis() - down;
          if (!power && !powerSeen) {
            if (b == PREV && held >= WIBO_SELFTEST_HOLD_MS) return SELFTEST;
            if (b == NEXT && held >= WIBO_NOTE_HOLD_MS) return NOTE;
            if (b == PREV && held >= WIBO_ACT_HOLD2_MS) return LONG2;  // ab 1.5.0: dritte Aktion (sonst wie LONG)
          }
          return LONG;
        }
        if (WIBO_PIN_POWER >= 0 && digitalRead(WIBO_PIN_POWER) == LOW) powerSeen = true;
        delay(10);
      }
      which = b;
      return SHORT;
    }
    nap(lightSleepActive() ? WIBO_IDLE_POLL_MS : 20);
  }
  return NO_PRESS;
}

// Taste an den Tastenleitern – ohne den Einschaltknopf (der zählt beim Blättern als „Weiter“, hier aber nicht:
// sonst löst langes Halten des Einschaltknopfs zum Ausschalten nach 10 s die Werkseinstellungen aus)
static bool ladderIs(Button want) {
  if (WIBO_PIN_BTN_ADC1 >= 0 && fromMv(1, analogReadMilliVolts(WIBO_PIN_BTN_ADC1)) == want) return true;
  return WIBO_PIN_BTN_ADC2 >= 0 && fromMv(2, analogReadMilliVolts(WIBO_PIN_BTN_ADC2)) == want;
}
static bool nextLadderDown() { return ladderIs(NEXT); }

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

bool backDown() { return ladderIs(PREV); }

uint32_t backHoldTime(uint32_t limitMs) {
  uint32_t t0 = millis();
  while (backDown() && millis() - t0 < limitMs) delay(20);
  return millis() - t0;
}

Adc readAdc() {
  Adc r;
  readPin(WIBO_PIN_BTN_ADC1, r.l1, r.r1);
  readPin(WIBO_PIN_BTN_ADC2, r.l2, r.r2);
  r.key = classify(1, r.l1, &r.idx);
  if (r.key == NONE) r.key = classify(2, r.l2, &r.idx);
  r.power = powerDown();
  return r;
}

void idleRaw(int &r1, int &r2) {
  r1 = idleR1;
  r2 = idleR2;
}

void freeMv(int &f1, int &f2) {
  f1 = freeOf(1);
  f2 = freeOf(2);
}

const KeyTable &keyTable() { return table; }

void setKeyTable(const KeyTable &t) {
  table = t;
  saveTable();
  logTable("neu eingemessen");
}

void resetKeyTable() {
  table = KeyTable();
  saveTable();
}

namespace {
// Teil „name=…“ aus X-Config („a=1;b=2“); leer = fehlt
String cfgPart(const String &cfg, const char *name) {
  int start = 0;
  const String key = String(name) + "=";
  while (start < (int)cfg.length()) {
    int end = cfg.indexOf(';', start);
    if (end < 0) end = cfg.length();
    if (cfg.substring(start, start + key.length()) == key) return cfg.substring(start + key.length(), end);
    start = end + 1;
  }
  return "";
}
}  // namespace

bool calRequested(const String &cfg) { return cfgPart(cfg, "kc") == "1"; }

bool applyKeyConfig(const String &cfg) {
  const String v = cfgPart(cfg, "kt");
  if (!v.length()) return false;
  if (table.pending) return false;  // eigene Einmessung wartet noch auf den Server
  KeyTable t;
  int field = 0, start = 0;
  for (;;) {
    int end = v.indexOf(',', start);
    if (end < 0) end = v.length();
    const String tok = v.substring(start, end);
    if (field == 0) t.rev = (uint16_t)constrain(tok.toInt(), 0, 65535);
    else if (field <= 2) t.free[field - 1] = (int16_t)constrain(tok.toInt(), 0, 3300);
    else if (tok.length() >= 3) {
      if (t.n >= kMaxCal) return false;
      const char l = tok[0], a = tok[1];
      const int mv = tok.substring(2).toInt();
      if ((l != '1' && l != '2') || mv < 0 || mv > 3300) return false;
      CalKey &k = t.k[t.n++];
      k.ladder = l - '0';
      k.act = a == 'N' ? NEXT : a == 'P' ? PREV : a == 'R' ? RELOAD : NONE;
      k.mv = (int16_t)mv;
      k.raw = -1;
      for (int i = 0; i < table.n; i++)  // Rohwert der eigenen Messung behalten (nur Anzeige)
        if (table.k[i].ladder == k.ladder && abs(table.k[i].mv - mv) < 30) k.raw = table.k[i].raw;
    }
    field++;
    if (end >= (int)v.length()) break;
    start = end + 1;
  }
  if (field < 3) return false;
  if (t.rev == table.rev) return false;
  table = t;
  saveTable();
  logTable(t.n ? "vom Server" : "vom Server zurückgesetzt");
  return true;
}

int measureKey(uint32_t timeoutMs, int &mv, int &raw) {
  const uint32_t t0 = millis();
  int ref = -1, row = 0;
  uint32_t since = 0;
  long sum = 0, sumRaw = 0;
  int cnt = 0;
  while (millis() - t0 < timeoutMs) {
    if (powerDown()) {
      while (powerDown()) delay(10);
      delay(50);
      return -1;
    }
    int a, ra, b, rb;
    readPin(WIBO_PIN_BTN_ADC1, a, ra);
    readPin(WIBO_PIN_BTN_ADC2, b, rb);
    const bool d1 = deviates(1, a), d2 = deviates(2, b);
    if (!d1 && !d2) {
      ref = -1;
      delay(10);
      continue;
    }
    const int r = d1 && (!d2 || (idle1 - a) >= (idle2 - b)) ? 1 : 2;
    const int v = r == 1 ? a : b, vr = r == 1 ? ra : rb;
    if (ref < 0 || r != row || abs(v - ref) > WIBO_BTN_STABLE_MV) {
      ref = v;
      row = r;
      since = millis();
      sum = sumRaw = cnt = 0;
    }
    sum += v;
    sumRaw += vr;
    cnt++;
    if (millis() - since >= WIBO_BTN_STABLE_MS && cnt >= 5) {
      mv = (int)(sum / cnt);
      raw = (int)(sumRaw / cnt);
      // Loslassen abwarten (höchstens 10 s)
      const uint32_t t1 = millis();
      while (millis() - t1 < 10000) {
        int x, xr, y, yr;
        readPin(WIBO_PIN_BTN_ADC1, x, xr);
        readPin(WIBO_PIN_BTN_ADC2, y, yr);
        if (!deviates(1, x) && !deviates(2, y)) break;
        delay(10);
      }
      delay(80);
      return row;
    }
    delay(10);
  }
  return 0;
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
  if (rtcSampleMagic != kSampleMagic) return 0;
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
  // Halteleitung durch den Tiefschlaf HIGH halten (sonst Akku aus, kein Wecken per Zeitgeber)
  if (WIBO_PIN_LATCH >= 0) {
    const gpio_num_t l = (gpio_num_t)WIBO_PIN_LATCH;
    gpio_hold_dis(l);
    pinMode(WIBO_PIN_LATCH, OUTPUT);
    digitalWrite(WIBO_PIN_LATCH, HIGH);
    gpio_hold_en(l);
    gpio_deep_sleep_hold_en();
  }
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
