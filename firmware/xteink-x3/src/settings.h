// Gespeicherte Einstellungen (NVS): bis zu WIBO_MAX_WIFI WLANs, Adresse des Spiels, Lese-Schlüssel des Geräts.
#pragma once
#include <Arduino.h>

#include "config.h"

struct WifiNet {
  String ssid, pass;
};

struct Settings {
  WifiNet nets[WIBO_MAX_WIFI];
  int netCount = 0;
  String server, key, name;
  // Einrichtungs-WLAN automatisch öffnen, wenn kein bekanntes WLAN erreichbar ist (Minuten, 0 = nie)
  uint8_t portalMin = WIBO_PORTAL_AUTO_MIN;
  // Ausrichtung des Displays (Bits wie epd::setOrient), kommt vom Server
  uint8_t orient = WIBO_EPD_ORIENT;
  // Sekunden ohne Tastendruck bis zurück zu Seite 1 (0 = nie), kommt vom Server
  uint32_t homeSecs = WIBO_HOME_AFTER_MS / 1000;

  void load();
  void save();
  void clearKey();
  static void wipe();
  bool hasWifi() const { return netCount > 0; }
  bool paired() const { return key.startsWith("wbd_"); }
  // Index des Netzes mit diesem Namen, -1 = unbekannt
  int find(const String &ssid) const;
  // fügt hinzu oder ersetzt das Passwort eines bekannten Netzes; false = Liste voll
  bool addWifi(const String &ssid, const String &pass);
  void removeWifi(int index);
};
