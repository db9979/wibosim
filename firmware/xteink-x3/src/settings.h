// Gespeicherte Einstellungen (NVS): WLAN, Adresse des Spiels, Lese-Schlüssel des Geräts.
#pragma once
#include <Arduino.h>

struct Settings {
  String ssid, pass, server, key, name;
  void load();
  void save();
  void clearKey();
  static void wipe();
  bool hasWifi() const { return ssid.length() > 0; }
  bool paired() const { return key.startsWith("wbd_"); }
};
