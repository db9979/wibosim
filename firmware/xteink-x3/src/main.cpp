// WiBoSim-Infomonitor – Firmware für das Xteink X3 (ESP32-C3, E-Ink 792 × 528).
// Ablauf je planmäßigem Aufwachen: WLAN (zuletzt genutztes zuerst, sonst das stärkste bekannte) → (Kopplung) → angezeigte
// Seite und alle übrigen Seiten über eine Verbindung holen (unverändert = 304) und im Flash zwischenspeichern (cache.h) →
// WLAN aus, CPU auf 80 MHz → angezeigte Seite zeichnen, falls sie sich geändert hat → kurz auf Tasten warten (nach dem
// Wecker 3 s, nach Tastendruck 30 s, dazwischen Light-Sleep) → Tiefschlaf bis zur nächsten Aktualisierung (Takt bestimmt
// der Server über X-Refresh, in der Nachtruhe bis zu ihrem Ende, X-Rest).
// Tastendruck: Nachbarseite sofort aus dem Flash zeichnen, ohne WLAN; nur ohne frische Kopie (älter als 2 × Takt) über das
// WLAN holen. Lang drücken: alle Seiten frisch holen. Zeiten je Schritt seriell als „[zeit] …“. Protokoll: docs/INFOMONITOR.md.
#include <Arduino.h>
#include <WiFi.h>
#include <time.h>

#include "api.h"
#include "cache.h"
#include "config.h"
#include "epd.h"
#include "hw.h"
#include "portal.h"
#include "screens.h"
#include "settings.h"

namespace {
constexpr uint32_t kMagic = 0x57423032;  // „WB02“ (ab 1.2.0: anderer Inhalt des RTC-Speichers)

// bleibt im Tiefschlaf erhalten (RTC-Speicher)
RTC_DATA_ATTR uint32_t rtcMagic = 0;
RTC_DATA_ATTR int rtcPage = 1;
RTC_DATA_ATTR int rtcPages = 1;
RTC_DATA_ATTR time_t rtcLastInput = 0;
RTC_DATA_ATTR uint8_t rtcFails = 0;
RTC_DATA_ATTR bool rtcErrorShown = false;
RTC_DATA_ATTR bool rtcBlockedShown = false;
// was das Display zeigt: Seite (0 = etwas anderes, z. B. ein Hinweis) und ETag des Bilds
RTC_DATA_ATTR int rtcShown = 0;
RTC_DATA_ATTR char rtcShownTag[48];
// Seiten-Zwischenspeicher: wann jede Seite zuletzt geholt bzw. vom Server bestätigt wurde (time(), 0 = unbekannt),
// Kennung der Seitenauswahl (X-Page-Set), Takt außerhalb der Nachtruhe, nächstes planmäßiges Aufwachen
RTC_DATA_ATTR uint32_t rtcCacheAt[WIBO_CACHE_MAX_PAGES];
RTC_DATA_ATTR char rtcPageSet[12];
RTC_DATA_ATTR uint32_t rtcTakt = 300;
RTC_DATA_ATTR uint32_t rtcNextAt = 0;
RTC_DATA_ATTR bool rtcRest = false;
RTC_DATA_ATTR char rtcOtaFailed[16];
// Schnellstart: zuletzt erfolgreiches WLAN mit Zugangspunkt und Kanal (spart die Suche und damit Strom)
RTC_DATA_ATTR char rtcSsid[33];
RTC_DATA_ATTR uint8_t rtcBssid[6];
RTC_DATA_ATTR uint8_t rtcChannel = 0;
// Aufwachen ohne WLAN am Stück (0 = letztes Mal verbunden); das Einrichtungs-WLAN öffnet nur beim ersten oder nach Tastendruck
RTC_DATA_ATTR uint8_t rtcNoWifi = 0;

Settings cfg;
int batteryPct = -1;

bool useCache = false;  // Seiten-Zwischenspeicher im Flash aktiv (Schwarzweiß und Dateisystem bereit)

// Das Display zeigt etwas anderes (Hinweis, Fehler, Anleitung): nächste Seite sicher neu zeichnen
void forgetShown() {
  rtcShown = 0;
  rtcShownTag[0] = 0;
}

void dropCache(int keep = 0) {
  for (int p = 1; p <= WIBO_CACHE_MAX_PAGES; p++)
    if (p != keep) rtcCacheAt[p - 1] = 0;
  if (!useCache) return;
  if (!keep) cache::wipe();
  else {  // alle außer der gerade geholten Seite
    cache::Meta m;
    uint8_t *plane = cache::load(keep, &m);
    cache::wipe();
    if (plane) {
      cache::storePlane(keep, m, plane);
      free(plane);
    }
  }
}

uint32_t nowSecs() { return (uint32_t)time(nullptr); }

// gilt die Kopie einer Seite im Flash noch als frisch? (höchstens 2 × Takt alt, mindestens WIBO_CACHE_MIN_AGE_S)
bool fresh(int page) {
  if (!useCache || page < 1 || page > WIBO_CACHE_MAX_PAGES) return false;
  const uint32_t at = rtcCacheAt[page - 1], now = nowSecs();
  if (!at || now < at || now - at > max<uint32_t>(WIBO_CACHE_MIN_AGE_S, 2 * rtcTakt)) return false;
  cache::Meta m;
  return cache::meta(page, m) && m.orient == epd::orient();
}

// ETag für den Abruf einer Seite: mit Zwischenspeicher der der Kopie im Flash, sonst der des angezeigten Bilds
String tagFor(int page) {
  if (useCache) {
    cache::Meta m;
    return cache::meta(page, m) && m.orient == epd::orient() ? String(m.etag) : String();
  }
  return rtcShown == page ? String(rtcShownTag) : String();
}

void markShown(int page, const String &tag) {
  rtcShown = page;
  strlcpy(rtcShownTag, tag.c_str(), sizeof(rtcShownTag));
}

// Seite aus dem Flash zeichnen
bool drawCached(int page) {
  const uint32_t t0 = millis();
  cache::Meta m;
  uint8_t *plane = cache::load(page, &m);
  if (!plane) return false;
  const uint32_t t1 = millis();
  epd::showBw(plane);
  free(plane);
  Serial.printf("[zeit] Seite %d aus dem Flash: lesen %lu ms, zeichnen %lu ms\n", page, (unsigned long)(t1 - t0), (unsigned long)(millis() - t1));
  markShown(page, String(m.etag));
  return true;
}
uint32_t sinceInput() { return (uint32_t)(time(nullptr) - rtcLastInput); }

// WLAN ganz aus (Funk spart am meisten), CPU herunter
void radioOff() {
  api::disconnect();
  if (WiFi.getMode() != WIFI_OFF) {
    WiFi.disconnect(true);
    WiFi.mode(WIFI_OFF);
    Serial.println("[wlan] aus");
  }
  hw::setLowPower(true);
}

[[noreturn]] void sleepFor(uint32_t seconds) {
  radioOff();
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
    forgetShown();  // nach dem Fehlerbild die nächste Seite sicher neu zeichnen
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
    forgetShown();  // das Display zeigt die Anleitung: nächste Seite sicher neu zeichnen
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
      forgetShown();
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
  forgetShown();  // das Display zeigt noch die Anleitung: nächste Seite sicher neu zeichnen
}

// Werkseinstellungen: beim Start „Weiter“ lange halten
void checkFactoryReset() {
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER) return;
  if (!hw::nextDown()) return;
  Serial.println("[reset] Taste gehalten …");
  if (hw::holdTime(WIBO_RESET_HOLD_MS) < WIBO_RESET_HOLD_MS) return;
  Settings::wipe();
  if (cache::begin()) cache::wipe();  // Seiten-Zwischenspeicher gehört zum alten Konto
  rtcMagic = 0;
  screens::factoryReset();
  delay(500);
  ESP.restart();
}

// Ausschalten: Einschaltknopf 3 s halten – auch aus dem Tiefschlaf heraus (der Druck weckt, das Halten schaltet aus)
[[noreturn]] void powerOff() {
  Serial.println("[tasten] Einschaltknopf gehalten → ausschalten");
  screens::poweredOff();
  forgetShown();  // nach dem Einschalten die Seite sicher neu zeichnen
  while (hw::powerDown()) delay(10);
  delay(50);      // losgelassen und entprellt, sonst weckt der Knopf sofort wieder
  sleepFor(0);    // nur der Einschaltknopf weckt
}

void checkPowerOff() {
  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER || !hw::powerDown() || hw::backDown()) return;
  const uint32_t ms = hw::powerHoldTime(WIBO_OFF_MS);
  Serial.printf("[tasten] Einschaltknopf beim Start %lu ms gehalten\n", (unsigned long)ms);
  if (ms >= WIBO_OFF_MS) powerOff();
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
        forgetShown();
        dropCache();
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

bool wantsUpdate(const String &target) {
  if (!target.length() || api::cmpVersion(target, WIBO_FW_VERSION) <= 0) return false;
  if (target == rtcOtaFailed) return false;
  return !(batteryPct >= 0 && batteryPct < WIBO_OTA_MIN_BATTERY);
}

// Update braucht das WLAN: deshalb vor dem Abschalten (das geladene Bild wird verworfen, nach dem Neustart neu geholt)
void maybeUpdate(api::Frame &f) {
  const String &target = f.firmwareTarget;
  if (!wantsUpdate(target)) return;
  api::release(f);
  api::disconnect();  // die Seitenverbindung freigeben (Speicher für die TLS-Sitzung des Updates)
  screens::updating(target.c_str());
  forgetShown();
  if (api::ota(cfg, target)) {
    Serial.println("[ota] installiert, Neustart");
    delay(300);
    ESP.restart();
  }
  strlcpy(rtcOtaFailed, target.c_str(), sizeof(rtcOtaFailed));
}

// WLAN verbinden, falls aus (beim Start und nach Tastendruck); ohne Verbindung schläft das Gerät (noWifi)
void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  hw::setLowPower(false);
  const uint32_t t0 = millis();
  const Net n = connectWifi();
  if (n != Net::OK) noWifi(n);
  rtcNoWifi = 0;
  Serial.printf("[zeit] WLAN %lu ms\n", (unsigned long)(millis() - t0));
}

// übrige Seiten in den Flash-Zwischenspeicher holen (über dieselbe Verbindung). Reihenfolge: nächste, vorige, dann der Rest.
// all = alle (planmäßig, unveränderte kosten nur ein 304), sonst nur die nicht frischen – und Abbruch, sobald jemand blättert.
void prefetch(int cur, int pages, bool all, const char *wake) {
  if (!useCache || pages < 2) return;
  const int n = min(pages, WIBO_CACHE_MAX_PAGES);
  const uint32_t t0 = millis();
  int done = 0;
  for (int k = 1; k < n; k++) {
    // k = 1 → nächste, 2 → vorige, 3 → übernächste …
    const int off = (k % 2) ? (k + 1) / 2 : n - k / 2;
    const int p = (cur - 1 + off) % n + 1;
    if (p == cur || (!all && fresh(p))) continue;
    if (!all && hw::peekLatched() != hw::NONE) break;  // jemand blättert schon: nicht aufhalten
    api::Frame g = api::frame(cfg, p, tagFor(p), batteryPct, WiFi.RSSI(), wake, true, true);
    api::release(g);
    if (g.result != api::OK && g.result != api::NOT_MODIFIED) break;
    if (g.pageId != "nacht" && g.page <= WIBO_CACHE_MAX_PAGES && (g.stored || g.result == api::NOT_MODIFIED)) rtcCacheAt[g.page - 1] = nowSecs();
    done++;
  }
  if (done) Serial.printf("[zeit] %d weitere Seite%s für den Zwischenspeicher: %lu ms\n", done, done == 1 ? "" : "n", (unsigned long)(millis() - t0));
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
    forgetShown();
    memset(rtcOtaFailed, 0, sizeof(rtcOtaFailed));
    memset(rtcSsid, 0, sizeof(rtcSsid));
    rtcChannel = 0;
    rtcNoWifi = 0;
    memset(rtcCacheAt, 0, sizeof(rtcCacheAt));  // Kopien im Flash bleiben, gelten aber erst nach einer Bestätigung als frisch
    memset(rtcPageSet, 0, sizeof(rtcPageSet));
    rtcTakt = 300;
    rtcNextAt = 0;
    rtcRest = false;
  }
  checkFactoryReset();
  cfg.load();
  epd::setOrient(cfg.orient);
  checkPowerOff();
  checkManualPortal();
  if (!cfg.hasWifi() || !cfg.server.length()) {
    Serial.println("[start] noch nicht eingerichtet");
    portal::run(cfg, cfg.hasWifi() ? portal::Mode::MANUAL : portal::Mode::SETUP, WIBO_PORTAL_TIMEOUT_MS);
    forgetShown();
    if (!cfg.hasWifi() || !cfg.server.length()) sleepFor(0);  // nur der Einschaltknopf weckt
  }

  batteryPct = hw::battery();
  if (batteryPct >= 0 && batteryPct <= 3) {
    if (!rtcErrorShown) { screens::lowBattery(batteryPct); rtcErrorShown = true; forgetShown(); }
    sleepFor(0);
  }

  // vom Wecker (timer) oder vom Menschen (Einschaltknopf, Einstecken, Neustart): bestimmt, wie lange auf Tasten gewartet wird,
  // und in der Nachtruhe, ob der Server das Nachtbild oder die gewählte Seite schickt
  bool user = esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_TIMER;
  useCache = WIBO_PAGE_CACHE && !api::grayMode() && cache::begin();

  // Seite wählen: Knopf weckt = weiterblättern; nach 10 Minuten ohne Tastendruck zurück auf Seite 1
  int page = rtcPage;
  if (cfg.homeSecs > 0 && sinceInput() >= cfg.homeSecs) page = 1;
  else if (hw::wokeByButton()) { page = page % max(1, rtcPages) + 1; rtcLastInput = time(nullptr); }

  if (!cfg.paired()) {
    ensureWifi();
    pair();
  }

  bool force = false;  // lang gedrückt: angezeigte Seite neu zeichnen und alle Seiten frisch holen
  for (;;) {
    const uint32_t tStep = millis();
    // planmäßiger Abruf fällig? (Ein Wecker nur für den Sprung zu Seite 1 kommt vorher und braucht kein WLAN.)
    const bool due = !user && (!rtcNextAt || nowSecs() + 30 >= rtcNextAt);
    const bool pass = due || force;  // Durchgang: alle Seiten holen
    if (!pass && fresh(page)) {
      // Kopie im Flash ist frisch: sofort zeichnen, ohne WLAN
      radioOff();
      if (rtcShown == page && tagFor(page) == rtcShownTag) Serial.printf("[seite] Seite %d wird schon angezeigt\n", page);
      else if (!drawCached(page)) {
        rtcCacheAt[page - 1] = 0;  // Kopie unlesbar: über das WLAN holen
        continue;
      }
      rtcPage = page;
      Serial.printf("[zeit] Seitenwechsel ohne WLAN: %lu ms\n", (unsigned long)(millis() - tStep));
    } else {
      ensureWifi();
      // ETag: der Kopie im Flash – in der Nachtruhe der des angezeigten Nachtbilds (das nicht zwischengespeichert wird)
      const String tag = force ? String() : rtcRest && !user && rtcShown == page ? String(rtcShownTag) : tagFor(page);
      api::Frame f = api::frame(cfg, page, tag, batteryPct, WiFi.RSSI(), user ? "button" : "timer", useCache);
      switch (f.result) {
        case api::OK:
        case api::NOT_MODIFIED:
          break;
        case api::REVOKED:
          cfg.clearKey();
          forgetShown();
          dropCache();
          screens::revoked();
          pair();
          continue;
        case api::BLOCKED:
          if (!rtcBlockedShown) { screens::blocked(); rtcBlockedShown = true; forgetShown(); }
          sleepFor(3600);
        case api::SERVER_ERROR:
        case api::NET_ERROR:
          failed([] { screens::serverError("Bitte später erneut versuchen."); });
          sleepBackoff();
      }
      if (f.homeSecs >= 0 && (uint32_t)f.homeSecs != cfg.homeSecs) {
        Serial.printf("[seite] zurück zu Seite 1 nach %d s (0 = nie)\n", f.homeSecs);
        cfg.homeSecs = (uint32_t)f.homeSecs;
        if (!f.orientChanged) cfg.save();
      }
      if (f.orientChanged) {
        cfg.orient = epd::orient();
        cfg.save();
        forgetShown();  // alle Seiten in der neuen Ausrichtung neu holen
        dropCache(f.stored ? f.page : 0);
        if (f.result == api::NOT_MODIFIED) {
          force = true;  // diese Seite gleich neu holen und zeichnen
          continue;
        }
      }
      // andere Seitenauswahl oder Reihenfolge: Zwischenspeicher verwerfen (ältere Server ohne X-Page-Set: Seitenzahl)
      // nach einem Neustart ist der RTC-Speicher leer: dann zählt die im Flash gemerkte Kennung
      if (!rtcPageSet[0] && useCache) strlcpy(rtcPageSet, cache::setKey().c_str(), sizeof(rtcPageSet));
      const bool setChanged = f.pageSet.length() ? f.pageSet != rtcPageSet : f.pages != rtcPages;
      if (setChanged && useCache) {
        Serial.println("[speicher] Seitenauswahl geändert");
        dropCache(f.stored ? f.page : 0);
      }
      strlcpy(rtcPageSet, f.pageSet.c_str(), sizeof(rtcPageSet));
      if (useCache) cache::setKey(f.pageSet);
      page = rtcPage = f.page;
      rtcPages = f.pages;
      rtcFails = 0;
      rtcErrorShown = rtcBlockedShown = false;
      rtcRest = f.restSecs > 0;
      if (!rtcRest) rtcTakt = (uint32_t)f.refresh;
      rtcNextAt = nowSecs() + (uint32_t)f.refresh;
      if (useCache && f.pageId != "nacht" && f.page <= WIBO_CACHE_MAX_PAGES && (f.stored || f.result == api::NOT_MODIFIED))
        rtcCacheAt[f.page - 1] = nowSecs();
      maybeUpdate(f);
      // angezeigte Seite neu zeichnen? (geändert, andere Seite oder lang gedrückt)
      const bool redraw = force || f.plane || f.drawn || rtcShown != f.page || f.etag != rtcShownTag;
      auto draw = [&]() {
        const uint32_t t0 = millis();
        if (f.drawn) markShown(f.page, f.etag);  // Graustufen: schon im Display
        else if (f.plane) {
          if (useCache && f.pageId != "nacht" && f.page <= WIBO_CACHE_MAX_PAGES) {  // ohne Zwischenspeicher geholt: nachtragen
            cache::Meta m;
            strlcpy(m.etag, f.etag.c_str(), sizeof(m.etag));
            strlcpy(m.id, f.pageId.c_str(), sizeof(m.id));
            m.orient = epd::orient();
            if (cache::storePlane(f.page, m, f.plane)) rtcCacheAt[f.page - 1] = nowSecs();
          }
          api::show(f);
          markShown(f.page, f.etag);
          Serial.printf("[zeit] Zeichnen %lu ms\n", (unsigned long)(millis() - t0));
        } else if (redraw && !drawCached(f.page)) {
          Serial.println("[bild] keine lesbare Kopie – Seite neu holen");
          rtcCacheAt[f.page - 1] = 0;
          return false;
        }
        return true;
      };
      bool ok = true;
      if (pass) {
        // planmäßig: erst alle übrigen Seiten (WLAN ist ohnehin an), dann WLAN aus und zeichnen – spart Strom
        if (!rtcRest && f.pageId != "nacht") prefetch(f.page, f.pages, true, user ? "button" : "timer");
        radioOff();
        if (redraw) ok = draw();
      } else {
        // jemand wartet auf das Bild: erst zeichnen, dann die Nachbarseiten nachladen, falls nicht frisch
        if (redraw) ok = draw();
        if (ok && f.pageId != "nacht") prefetch(f.page, f.pages, false, user ? "button" : "timer");
        radioOff();
      }
      api::release(f);
      cache::trim(f.pages);
      force = false;
      if (!ok) {
        force = true;
        continue;
      }
      Serial.printf("[zeit] Durchgang bis Bild %lu ms\n", (unsigned long)(millis() - tStep));
    }

    // kurz wach bleiben für Tasten: kurz = blättern, lang = alles neu laden
    // ein Druck während Laden/Zeichnen geht nicht verloren
    hw::Button b = hw::takeLatched();
    radioOff();
    // Einschaltknopf während Laden/Zeichnen gedrückt und noch gehalten: zum Ausschalten weiter messen
    if (hw::powerDown() && hw::powerHoldTime(WIBO_OFF_MS) >= WIBO_OFF_MS) powerOff();
    const hw::Press pr = b != hw::NONE ? hw::SHORT : hw::waitPress(user ? WIBO_AWAKE_MS : WIBO_AWAKE_AUTO_MS, b);
    if (pr == hw::NO_PRESS) {
      const uint32_t now = nowSecs();
      uint32_t s = rtcNextAt > now + 20 ? rtcNextAt - now : 20;
      if (rtcRest) Serial.printf("[nacht] Nachtruhe – nächstes Bild in %lu s\n", (unsigned long)s);
      else if (page != 1) {  // in der Nachtruhe nicht vorher zu Seite 1 springen (kein Neuzeichnen in der Nacht)
        const uint32_t since = sinceInput();
        const uint32_t home = cfg.homeSecs;
        if (home > 0) s = min<uint32_t>(s, since >= home ? 60 : home - since + 5);
      }
      Serial.printf("[zeit] wach insgesamt %lu ms\n", (unsigned long)millis());
      sleepFor(s);
    }
    if (pr == hw::OFF) powerOff();
    rtcLastInput = time(nullptr);
    user = true;  // ab jetzt bedient jemand das Gerät: wieder 30 s wach
    const int n = max(1, rtcPages);
    if (pr == hw::LONG) {
      Serial.println("[tasten] lang gedrückt → alle Seiten neu laden");
      force = true;
    } else {
      Serial.printf("[tasten] %s → Seite wechseln\n", b == hw::NEXT ? "Weiter" : "Zurück");
      page = b == hw::NEXT ? page % n + 1 : (page + n - 2) % n + 1;
    }
  }
}

void loop() {}
