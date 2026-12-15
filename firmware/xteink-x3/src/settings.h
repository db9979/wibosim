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
  // ab 1.3.0, kommen vom Server (Kopfzeile X-Config, im Spiel je Gerät einstellbar); Vorgaben = sicher
  bool partial = false;                          // Teilaktualisierung (Versuch, ab Werk aus)
  uint8_t fullEvery = WIBO_PARTIAL_FULL_EVERY;   // nach so vielen Teilbildern ein volles Bild
  uint8_t slideMin = 0;                          // Diashow am Netzteil: alle so viele Minuten weiterblättern (0 = aus)
  uint8_t battCrit = WIBO_BATT_CRIT;             // Akku kritisch (Prozent): „Bitte laden“ und Tiefschlaf
  bool grayAllowed = true;                       // Server erlaubt die am Gerät gewählte Graustufen-Wellenform
  // am Gerät gewählt (Graustufen einmessen, Selbsttest): 0 = schwarzweiß, 1 … = Kandidat aus lut_gray.h
  uint8_t grayLut = 0;
  // ab 1.4.0, kommen vom Server: Lieblingsseite (Schnellwahl, X-Fav), Seite für „zurück nach …“ (Tageszeit-Profil,
  // X-Home-Page), volles Bild spätestens alle fullMin Minuten (X-Config pm)
  uint8_t fav = 1;
  uint8_t homePage = 1;
  uint8_t fullMin = WIBO_PARTIAL_FULL_MIN;
  // ab 1.7.0, kommen vom Server (X-Config ft, fn, fx, sp): schnelles Blättern, volles Bild nach so vielen schnellen Wechseln,
  // Treiben der schnellen Wellenform tauschen, sicherer SPI-Takt fest; dazu am Gerät: Rückfall auf den sicheren Takt nach einer
  // Störung (bleibt, bis im Spiel einmal „sicher“ und wieder „automatisch“ gewählt wird) und sein Grund (1 BUSY-Zeit, 2 kein BUSY)
  bool fast = WIBO_FAST;
  uint8_t fastEvery = WIBO_FAST_EVERY;
  bool fastSwap = false;
  bool spiSafe = false;
  bool spiFall = false;
  uint8_t spiWhy = 0;
  // ab 1.4.0: WLAN aus dem Spiel, noch nicht geprüft (wird beim nächsten Aufwachen versucht; scheitert es, bleibt alles beim Alten)
  WifiNet cand;
  String candId;
  uint8_t candPrio = 0;
  // Ergebnis der Prüfung, bis der Server es hat: Auftrag, ok, Grund
  String candResId, candResWhy;
  bool candResOk = false;

  void load();
  void save();
  void clearKey();
  // Einstellungen aus der Kopfzeile X-Config („pu=1;pf=10;ss=2;bc=5;g=1“, ab 1.4.0 auch pm) übernehmen; true = geändert
  // (und gespeichert)
  bool applyConfig(const String &cfg);
  // ab 1.7.0: Rückfall auf den sicheren SPI-Takt merken (NVS)
  void setSpiFall(bool on, uint8_t why);
  // ab 1.4.0: Lieblingsseite und Seite für „zurück nach …“ übernehmen (0 = nicht gesendet); true = geändert (gespeichert)
  bool applyPages(int fav, int homePage);
  // ab 1.4.0: WLAN-Kandidat aus dem Spiel merken bzw. nach der Prüfung als Ergebnis ablegen (NVS)
  void setCandidate(const String &id, const String &ssid, const String &pass, uint8_t prio);
  void candidateDone(bool ok, const String &why);
  void clearCandidateResult();
  // Netz an Position prio (1 = zuerst) verschieben
  void moveWifi(int index, int prio);
  static void wipe();
  bool hasWifi() const { return netCount > 0; }
  bool paired() const { return key.startsWith("wbd_"); }
  // Index des Netzes mit diesem Namen, -1 = unbekannt
  int find(const String &ssid) const;
  // fügt hinzu oder ersetzt das Passwort eines bekannten Netzes; false = Liste voll
  bool addWifi(const String &ssid, const String &pass);
  void removeWifi(int index);
};
