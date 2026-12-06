// WiBoSim-Infomonitor – Firmware für das Xteink X3 (ESP32-C3, E-Ink 792 × 528).
// Ablauf je Aufwachen: WLAN (zuletzt genutztes zuerst, sonst das stärkste bekannte) → (Kopplung) → Seite holen und anzeigen → kurz auf Tasten warten → Tiefschlaf bis zur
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
// Schnellstart: zuletzt erfolgreiches WLAN mit Zugangspunkt und Kanal (spart die Suche und damit Strom)
RTC_DATA_ATTR char rtcSsid[33];
RTC_DATA_ATTR uint8_t rtcBssid[6];
RTC_DATA_ATTR uint8_t rtcChannel = 0;
// Aufwachen ohne WLAN am Stück (0 = letztes Mal verbunden); das Einrichtungs-WLAN öffnet nur beim ersten oder nach Tastendruck
RTC_DATA_ATTR uint8_t rtcNoWifi = 0;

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

const char *wifiStatus(wl_status_t st) {
  switch (st) {
    case WL_CONNECTED: return "verbunden";
    case WL_NO_SSID_AVAIL: return "Netz nicht gefunden";
    case WL_CONNECT_FAILED: return "abgelehnt (Passwort?)";
    case WL_CONNECTION_LOST: return "Verbindung verloren";
    case WL_DISCONNECTED: return "keine Antwort";
    default: return "unbekannt";
  }
}

// eine Verbindung versuchen; channel/bssid optional (beschleunigt, wenn bekannt)
bool tryJoin(const WifiNet &n, int32_t channel, const uint8_t *bssid, uint32_t timeoutMs) {
  WiFi.disconnect();
  WiFi.begin(n.ssid.c_str(), n.pass.length() ? n.pass.c_str() : nullptr, channel, bssid);
  const uint32_t t0 = millis();
  wl_status_t st = WiFi.status();
  while (millis() - t0 < timeoutMs) {
    st = WiFi.status();
    if (st == WL_CONNECTED) break;
    // eindeutige Absage erst nach einer Weile werten (direkt nach begin() kann noch der alte Zustand stehen)
    if (millis() - t0 > 1500 && (st == WL_CONNECT_FAILED || st == WL_NO_SSID_AVAIL)) break;
    delay(50);
  }
  if (st == WL_CONNECTED) {
    Serial.printf("[wlan] verbunden mit \"%s\" nach %lu ms, Signal %d dBm, Kanal %d, IP %s\n", n.ssid.c_str(),
                  (unsigned long)(millis() - t0), WiFi.RSSI(), WiFi.channel(), WiFi.localIP().toString().c_str());
    strlcpy(rtcSsid, n.ssid.c_str(), sizeof(rtcSsid));
    memcpy(rtcBssid, WiFi.BSSID(), sizeof(rtcBssid));
    rtcChannel = (uint8_t)WiFi.channel();
    return true;
  }
  Serial.printf("[wlan] \"%s\": %s nach %lu ms\n", n.ssid.c_str(), wifiStatus(st), (unsigned long)(millis() - t0));
  return false;
}

enum class Net : uint8_t { OK, NONE_VISIBLE, FAILED };
String failedSsid;  // bei FAILED: stärkstes sichtbares bekanntes Netz

Net connectWifi() {
  WiFi.persistent(false);  // Zugangsdaten nicht zusätzlich in den WLAN-Speicher des Chips schreiben (Flash schonen)
  WiFi.mode(WIFI_STA);
  WiFi.setHostname("wibosim-monitor");
  Serial.printf("[wlan] %d WLAN%s gespeichert\n", cfg.netCount, cfg.netCount == 1 ? "" : "s");

  // 1. Schnellstart: zuletzt erfolgreiches Netz direkt (ohne Suche)
  const int last = rtcChannel ? cfg.find(String(rtcSsid)) : -1;
  if (last >= 0) {
    Serial.printf("[wlan] Schnellstart mit \"%s\" (Kanal %d) …\n", rtcSsid, rtcChannel);
    if (tryJoin(cfg.nets[last], rtcChannel, rtcBssid, WIBO_WIFI_FAST_MS)) return Net::OK;
    rtcChannel = 0;  // beim nächsten Mal nicht wieder blind probieren
  }

  // 2. Suchen und unter den bekannten sichtbaren Netzen das stärkste nehmen
  Serial.println("[wlan] suche WLANs …");
  WiFi.disconnect();
  const uint32_t t0 = millis();
  const int found = WiFi.scanNetworks();
  Serial.printf("[wlan] %d WLAN%s in Reichweite (Suche %lu ms)\n", found < 0 ? 0 : found, found == 1 ? "" : "s",
                (unsigned long)(millis() - t0));
  struct Cand {
    int net, rssi;
    int32_t channel;
    uint8_t bssid[6];
  } cand[WIBO_MAX_WIFI];
  int nc = 0;
  for (int i = 0; i < found; i++) {
    const int k = cfg.find(WiFi.SSID(i));
    if (k < 0) continue;
    int j = 0;
    while (j < nc && cand[j].net != k) j++;
    if (j == nc) nc++;
    else if (WiFi.RSSI(i) <= cand[j].rssi) continue;  // gleiches Netz, mehrere Zugangspunkte: den stärksten nehmen
    cand[j].net = k;
    cand[j].rssi = WiFi.RSSI(i);
    cand[j].channel = WiFi.channel(i);
    memcpy(cand[j].bssid, WiFi.BSSID(i), 6);
  }
  WiFi.scanDelete();
  for (int i = 1; i < nc; i++)
    for (int j = i; j > 0 && cand[j].rssi > cand[j - 1].rssi; j--) std::swap(cand[j], cand[j - 1]);
  if (!nc) {
    Serial.println("[wlan] keines der gespeicherten WLANs ist in Reichweite");
    return Net::NONE_VISIBLE;
  }
  for (int i = 0; i < nc; i++)
    Serial.printf("[wlan] bekannt und sichtbar: \"%s\" %d dBm, Kanal %ld\n", cfg.nets[cand[i].net].ssid.c_str(), cand[i].rssi,
                  (long)cand[i].channel);
  for (int i = 0; i < nc && i < WIBO_WIFI_TRIES; i++) {
    Serial.printf("[wlan] verbinde mit \"%s\" …\n", cfg.nets[cand[i].net].ssid.c_str());
    if (tryJoin(cfg.nets[cand[i].net], cand[i].channel, cand[i].bssid, WIBO_WIFI_CONNECT_MS)) return Net::OK;
  }
  failedSsid = cfg.nets[cand[0].net].ssid;
  return Net::FAILED;
}

// Kein WLAN: beim ersten Fehlschlag am Stück oder nach Druck auf den Einschaltknopf das Einrichtungs-WLAN öffnen,
// sonst nur schlafen (wachsender Abstand). So läuft der Akku an einem fremden Ort nicht leer.
// Kehrt nur zurück, wenn nach der Einrichtung doch eine Verbindung zustande kam.
void noWifi(Net why) {
  static String reason;
  const bool none = why == Net::NONE_VISIBLE;
  const char *title = none ? "Kein bekanntes WLAN" : "Keine WLAN-Verbindung";
  reason = none ? String("Keines der gespeicherten WLANs ist hier erreichbar.")
                : String("Das WLAN \"") + failedSsid + "\" ist da, aber die Verbindung klappt nicht. Passwort prüfen.";
  const bool first = rtcNoWifi == 0;
  if (rtcNoWifi < 250) rtcNoWifi++;
  WiFi.disconnect(true);
  if (cfg.portalMin > 0 && (first || hw::wokeByButton())) {
    Serial.printf("[wlan] %s – öffne das Einrichtungs-WLAN für %d Minuten (%s)\n", title, cfg.portalMin,
                  first ? "erster Fehlschlag am Stück" : "Einschaltknopf");
    const portal::Result r = portal::run(cfg, portal::Mode::NO_WIFI, (uint32_t)cfg.portalMin * 60000UL, title, reason.c_str());
    clearEtags();  // das Display zeigt die Anleitung: nächste Seite sicher neu zeichnen
    if (r != portal::Result::TIMEOUT) {
      Serial.println("[wlan] Einrichtung beendet, suche erneut …");
      if (connectWifi() == Net::OK) return;
    }
    screens::wifiLost(title, reason.c_str(), cfg.portalMin);  // Einrichtungs-WLAN ist zu: Hinweis anpassen
    rtcErrorShown = true;
  } else {
    Serial.printf("[wlan] %s (%u. Mal am Stück), nächster Versuch später\n", title, rtcNoWifi);
    if (!rtcErrorShown) {
      screens::wifiLost(title, reason.c_str(), cfg.portalMin);
      rtcErrorShown = true;
      clearEtags();
    }
  }
  if (rtcFails < 250) rtcFails++;
  sleepBackoff();
}

// Einrichtungs-WLAN von Hand: beim Start „Zurück“ halten (Gerät wacht nur über den Einschaltknopf auf)
void checkManualPortal() {
  if (!cfg.hasWifi() || esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER) return;  // ohne WLAN öffnet es ohnehin
  if (!hw::backDown()) return;
  Serial.println("[portal] \"Zurück\" gehalten …");
  if (hw::backHoldTime(WIBO_PORTAL_HOLD_MS) < WIBO_PORTAL_HOLD_MS) return;
  Serial.println("[portal] von Hand geöffnet");
  portal::run(cfg, portal::Mode::MANUAL, WIBO_PORTAL_TIMEOUT_MS);
  clearEtags();  // das Display zeigt noch die Anleitung: nächste Seite sicher neu zeichnen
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
    memset(rtcSsid, 0, sizeof(rtcSsid));
    rtcChannel = 0;
    rtcNoWifi = 0;
  }
  checkFactoryReset();
  cfg.load();
  epd::setOrient(cfg.orient);
  checkManualPortal();
  if (!cfg.hasWifi() || !cfg.server.length()) {
    Serial.println("[start] noch nicht eingerichtet");
    portal::run(cfg, cfg.hasWifi() ? portal::Mode::MANUAL : portal::Mode::SETUP, WIBO_PORTAL_TIMEOUT_MS);
    clearEtags();
    if (!cfg.hasWifi() || !cfg.server.length()) sleepFor(0);  // nur der Einschaltknopf weckt
  }

  batteryPct = hw::battery();
  if (batteryPct >= 0 && batteryPct <= 3) {
    if (!rtcErrorShown) { screens::lowBattery(batteryPct); rtcErrorShown = true; clearEtags(); }
    sleepFor(0);
  }

  // Seite wählen: Knopf weckt = weiterblättern; nach 10 Minuten ohne Tastendruck zurück auf Seite 1
  int page = rtcPage;
  if (cfg.homeSecs > 0 && sinceInput() >= cfg.homeSecs) page = 1;
  else if (hw::wokeByButton()) { page = page % max(1, rtcPages) + 1; rtcLastInput = time(nullptr); }

  const Net net = connectWifi();
  if (net != Net::OK) noWifi(net);
  rtcNoWifi = 0;
  if (!cfg.paired()) pair();

  for (;;) {
    api::Frame f = api::frame(cfg, page, String(etagSlot(page)), batteryPct, WiFi.RSSI());
    switch (f.result) {
      case api::OK:
      case api::NOT_MODIFIED:
        if (f.homeSecs >= 0 && (uint32_t)f.homeSecs != cfg.homeSecs) {
          Serial.printf("[seite] zurück zu Seite 1 nach %d s (0 = nie)\n", f.homeSecs);
          cfg.homeSecs = (uint32_t)f.homeSecs;
          if (!f.orientChanged) cfg.save();
        }
        if (f.orientChanged) {
          cfg.orient = epd::orient();
          cfg.save();
          clearEtags();  // alle Seiten in der neuen Ausrichtung neu holen
          if (f.result == api::NOT_MODIFIED) continue;  // diese Seite gleich neu zeichnen
        }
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
    // ein Druck während Laden/Zeichnen geht nicht verloren
    hw::Button b = hw::takeLatched();
    const hw::Press pr = b != hw::NONE ? hw::SHORT : hw::waitPress(WIBO_AWAKE_MS, b);
    if (b != hw::NONE) Serial.printf("[tasten] %s → Seite wechseln\n", b == hw::NEXT ? "Weiter" : "Zurück");
    if (pr == hw::NO_PRESS) {
      uint32_t s = (uint32_t)f.refresh;
      if (page != 1) {
        const uint32_t since = sinceInput();
        const uint32_t home = cfg.homeSecs;
        if (home > 0) s = min<uint32_t>(s, since >= home ? 60 : home - since + 5);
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
