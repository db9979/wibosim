// WiBoSim-Infomonitor – Firmware für das Xteink X3 (ESP32-C3, E-Ink 792 × 528).
// Ablauf je Aufwachen: WLAN → (Kopplung) → Seite holen und anzeigen → kurz auf Tasten warten → Tiefschlaf bis zur
// nächsten Aktualisierung (Takt bestimmt der Server über X-Refresh). Protokoll und Bitformat: docs/INFOMONITOR.md.
#include <Arduino.h>
#include <WiFi.h>
#include <time.h>

#include "api.h"
#include "config.h"
#include "epd.h"
#include "hw.h"
#include "portal.h"
#include "screens.h"
#include "settings.h"

namespace {
constexpr uint32_t kMagic = 0x57423031;  // „WB01“
constexpr int kEtags = 8;

// bleibt im Tiefschlaf erhalten (RTC-Speicher)
RTC_DATA_ATTR uint32_t rtcMagic = 0;
RTC_DATA_ATTR int rtcPage = 1;
RTC_DATA_ATTR int rtcPages = 1;
RTC_DATA_ATTR time_t rtcLastInput = 0;
RTC_DATA_ATTR uint8_t rtcFails = 0;
RTC_DATA_ATTR bool rtcErrorShown = false;
RTC_DATA_ATTR bool rtcBlockedShown = false;
RTC_DATA_ATTR char rtcEtag[kEtags][48];
RTC_DATA_ATTR char rtcOtaFailed[16];

Settings cfg;
int batteryPct = -1;

void clearEtags() { memset(rtcEtag, 0, sizeof(rtcEtag)); }
char *etagSlot(int page) { return rtcEtag[(page - 1) % kEtags]; }
uint32_t sinceInput() { return (uint32_t)(time(nullptr) - rtcLastInput); }

[[noreturn]] void sleepFor(uint32_t seconds) {
  WiFi.disconnect(true);
  WiFi.mode(WIFI_OFF);
  hw::deepSleep(seconds);
}

// nach Fehlern seltener versuchen: 1, 2, 4 … höchstens 60 Minuten
[[noreturn]] void sleepBackoff() {
  uint32_t s = 60u << min<uint8_t>(rtcFails, 6);
  sleepFor(min<uint32_t>(s, 3600));
}

void failed(void (*show)()) {
  if (rtcFails < 250) rtcFails++;
  if (rtcFails >= 2 && !rtcErrorShown) {
    show();
    rtcErrorShown = true;
    clearEtags();  // nach dem Fehlerbild die nächste Seite sicher neu zeichnen
  }
}

bool connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.setHostname("wibosim-monitor");
  WiFi.begin(cfg.ssid.c_str(), cfg.pass.c_str());
  const uint32_t t0 = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - t0 < 15000) delay(100);
  return WiFi.status() == WL_CONNECTED;
}

// Werkseinstellungen: beim Start „Weiter“ lange halten
void checkFactoryReset() {
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER) return;
  if (hw::pressed() != hw::NEXT) return;
  Serial.println("[reset] Taste gehalten …");
  if (hw::holdTime(WIBO_RESET_HOLD_MS) < WIBO_RESET_HOLD_MS) return;
  Settings::wipe();
  rtcMagic = 0;
  screens::factoryReset();
  delay(500);
  ESP.restart();
}

// Kopplung: Code anzeigen (Bild vom Server) und warten, bis er im Spiel eingegeben wurde
void pair() {
  for (int attempt = 0; attempt < 3; attempt++) {
    api::Pairing p;
    if (!api::pairStart(cfg, p)) {
      failed([] { screens::serverError("Kopplung konnte nicht beginnen."); });
      sleepBackoff();
    }
    if (!api::pairScreen(cfg, p)) {
      String a = String("Code: ") + p.code.substring(0, 3) + " " + p.code.substring(3);
      const char *lines[] = {a.c_str(), "Im Spiel unter Einstellungen > Infomonitor eingeben. Der Code gilt 10 Minuten."};
      screens::message("Gerät koppeln", lines, 2);
    }
    const uint32_t deadline = millis() + (uint32_t)p.expiresIn * 1000;
    bool restart = false;
    while (!restart && (int32_t)(deadline - millis()) > 0) {
      hw::Button b;
      if (hw::waitPress((uint32_t)p.poll * 1000, b) == hw::LONG) break;  // lang drücken: neuer Code
      String key, name;
      const String st = api::pairPoll(cfg, p, key, name);
      if (st == "paired") {
        cfg.key = key;
        cfg.name = name;
        cfg.save();
        rtcFails = 0;
        rtcErrorShown = false;
        rtcBlockedShown = false;
        rtcPage = 1;
        rtcLastInput = time(nullptr);
        clearEtags();
        Serial.println("[koppeln] gekoppelt");
        return;
      }
      if (st == "expired" || st == "unknown" || st == "revoked") restart = true;
    }
  }
  const char *lines[] = {"Es wurde kein Code eingegeben.", "Einschaltknopf drücken, um es erneut zu versuchen."};
  screens::message("Kopplung abgebrochen", lines, 2);
  sleepFor(0);
}

void maybeUpdate(const String &target) {
  if (!target.length() || api::cmpVersion(target, WIBO_FW_VERSION) <= 0) return;
  if (target == rtcOtaFailed) return;
  if (batteryPct >= 0 && batteryPct < WIBO_OTA_MIN_BATTERY) return;
  screens::updating(target.c_str());
  clearEtags();
  if (api::ota(cfg, target)) {
    Serial.println("[ota] installiert, Neustart");
    delay(300);
    ESP.restart();
  }
  strlcpy(rtcOtaFailed, target.c_str(), sizeof(rtcOtaFailed));
}
}  // namespace

void setup() {
  Serial.begin(115200);
  delay(50);
  Serial.printf("\n[start] WiBoSim-Infomonitor %s\n", WIBO_FW_VERSION);
  hw::begin();
  epd::begin();
  if (rtcMagic != kMagic) {
    rtcMagic = kMagic;
    rtcPage = 1;
    rtcPages = 1;
    rtcLastInput = time(nullptr);
    rtcFails = 0;
    rtcErrorShown = rtcBlockedShown = false;
    clearEtags();
    memset(rtcOtaFailed, 0, sizeof(rtcOtaFailed));
  }
  checkFactoryReset();
  cfg.load();
  if (!cfg.hasWifi() || !cfg.server.length()) portal::run(cfg);

  batteryPct = hw::battery();
  if (batteryPct >= 0 && batteryPct <= 3) {
    if (!rtcErrorShown) { screens::lowBattery(batteryPct); rtcErrorShown = true; clearEtags(); }
    sleepFor(0);
  }

  // Seite wählen: Knopf weckt = weiterblättern; nach 10 Minuten ohne Tastendruck zurück auf Seite 1
  int page = rtcPage;
  if (sinceInput() * 1000ULL >= WIBO_HOME_AFTER_MS) page = 1;
  else if (hw::wokeByButton()) { page = page % max(1, rtcPages) + 1; rtcLastInput = time(nullptr); }

  if (!connectWifi()) {
    failed([] { screens::noWifi(cfg.ssid.c_str()); });
    sleepBackoff();
  }
  if (!cfg.paired()) pair();

  for (;;) {
    api::Frame f = api::frame(cfg, page, String(etagSlot(page)), batteryPct, WiFi.RSSI());
    switch (f.result) {
      case api::OK:
      case api::NOT_MODIFIED:
        strlcpy(etagSlot(f.page), f.etag.c_str(), sizeof(rtcEtag[0]));
        page = rtcPage = f.page;
        rtcPages = f.pages;
        rtcFails = 0;
        rtcErrorShown = rtcBlockedShown = false;
        maybeUpdate(f.firmwareTarget);
        break;
      case api::REVOKED:
        cfg.clearKey();
        clearEtags();
        screens::revoked();
        pair();
        continue;
      case api::BLOCKED:
        if (!rtcBlockedShown) { screens::blocked(); rtcBlockedShown = true; clearEtags(); }
        sleepFor(3600);
      case api::SERVER_ERROR:
      case api::NET_ERROR:
        failed([] { screens::serverError("Bitte später erneut versuchen."); });
        sleepBackoff();
    }

    // kurz wach bleiben für Tasten: kurz = blättern, lang = sofort neu laden
    hw::Button b;
    const hw::Press pr = hw::waitPress(WIBO_AWAKE_MS, b);
    if (pr == hw::NO_PRESS) {
      uint32_t s = (uint32_t)f.refresh;
      if (page != 1) {
        const uint32_t since = sinceInput();
        const uint32_t home = WIBO_HOME_AFTER_MS / 1000;
        s = min<uint32_t>(s, since >= home ? 60 : home - since + 5);
      }
      sleepFor(s);
    }
    rtcLastInput = time(nullptr);
    if (pr == hw::LONG) etagSlot(page)[0] = 0;
    else if (b == hw::NEXT) page = page % f.pages + 1;
    else page = (page + f.pages - 2) % f.pages + 1;
  }
}

void loop() {}
