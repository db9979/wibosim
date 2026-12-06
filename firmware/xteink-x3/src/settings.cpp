#include "settings.h"

#include <Preferences.h>
#include <nvs_flash.h>

namespace {
String k(char prefix, int i) { return String(prefix) + i; }
}  // namespace

void Settings::load() {
  Preferences p;
  // beim allerersten Start gibt es den Bereich noch nicht: schreibend öffnen legt ihn an (sonst „nvs_open failed: NOT_FOUND“)
  if (!p.begin("wibo", true)) p.begin("wibo", false);
  netCount = 0;
  bool migrate = false;
  if (p.isKey("n")) {
    const int n = p.getUChar("n", 0);
    for (int i = 0; i < n && i < WIBO_MAX_WIFI; i++) {
      const String s = p.getString(k('s', i).c_str(), "");
      if (!s.length()) continue;
      nets[netCount].ssid = s;
      nets[netCount].pass = p.getString(k('p', i).c_str(), "");
      netCount++;
    }
  } else if (p.isKey("ssid")) {
    // Firmware bis 1.0.x: ein einzelnes WLAN unter "ssid"/"pass" → wird erster Eintrag der Liste
    const String s = p.getString("ssid", "");
    if (s.length()) {
      nets[0].ssid = s;
      nets[0].pass = p.getString("pass", "");
      netCount = 1;
    }
    migrate = true;
  }
  server = p.getString("server", WIBO_SERVER_URL);
  key = p.getString("key", "");
  name = p.getString("name", "");
  portalMin = p.getUChar("pmin", WIBO_PORTAL_AUTO_MIN);
  orient = p.getUChar("orient", WIBO_EPD_ORIENT) & 7;
  homeSecs = p.getULong("home", WIBO_HOME_AFTER_MS / 1000);
  p.end();
  while (server.endsWith("/")) server.remove(server.length() - 1);
  if (migrate) {
    Serial.printf("[einstellungen] gespeichertes WLAN aus Version 1.0 übernommen (%d Netz)\n", netCount);
    save();
  }
}

void Settings::save() {
  Preferences p;
  p.begin("wibo", false);
  p.putUChar("n", (uint8_t)netCount);
  for (int i = 0; i < WIBO_MAX_WIFI; i++) {
    const String s = k('s', i), pw = k('p', i);
    if (i < netCount) {
      p.putString(s.c_str(), nets[i].ssid);
      p.putString(pw.c_str(), nets[i].pass);
    } else {
      if (p.isKey(s.c_str())) p.remove(s.c_str());
      if (p.isKey(pw.c_str())) p.remove(pw.c_str());
    }
  }
  if (p.isKey("ssid")) p.remove("ssid");  // altes Format (bis 1.0.x)
  if (p.isKey("pass")) p.remove("pass");
  p.putString("server", server);
  p.putString("key", key);
  p.putString("name", name);
  p.putUChar("pmin", portalMin);
  p.putUChar("orient", orient);
  p.putULong("home", homeSecs);
  p.end();
}

void Settings::clearKey() {
  key = "";
  name = "";
  save();
}

void Settings::wipe() {
  nvs_flash_erase();  // löscht alle WLANs, Adresse, Schlüssel und Einstellungen
  nvs_flash_init();
}

int Settings::find(const String &ssid) const {
  for (int i = 0; i < netCount; i++)
    if (nets[i].ssid == ssid) return i;
  return -1;
}

bool Settings::addWifi(const String &ssid, const String &pass) {
  const int i = find(ssid);
  if (i >= 0) {
    nets[i].pass = pass;
    return true;
  }
  if (netCount >= WIBO_MAX_WIFI) return false;
  nets[netCount].ssid = ssid;
  nets[netCount].pass = pass;
  netCount++;
  return true;
}

void Settings::removeWifi(int index) {
  if (index < 0 || index >= netCount) return;
  for (int i = index; i < netCount - 1; i++) nets[i] = nets[i + 1];
  netCount--;
  nets[netCount] = WifiNet();
}
