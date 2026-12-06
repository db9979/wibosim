// Geräte-API des Spiels (server/src/routes/eink.js). Der Lese-Schlüssel geht nur als Bearer an /api/device/*.
#pragma once
#include <Arduino.h>

#include "settings.h"

namespace api {
struct Pairing {
  String id, secret, code;
  int expiresIn = 600;
  int poll = 5;
};

enum Result : uint8_t { OK, NOT_MODIFIED, REVOKED, BLOCKED, NET_ERROR, SERVER_ERROR };

struct Frame {
  Result result = NET_ERROR;
  int http = 0;
  int refresh = 300;  // Sekunden bis zum nächsten Bild
  int page = 1, pages = 1;
  String etag, firmwareTarget;
  bool orientChanged = false;
  int homeSecs = -1;  // Sekunden ohne Tastendruck bis zurück zu Seite 1 (0 = nie, -1 = nicht gesendet)  // Server hat eine andere Ausrichtung geschickt (schon übernommen)
};

// Graustufen nur, wenn eine Wellenform vorliegt; sonst „bw“
bool grayMode();
bool pairStart(const Settings &s, Pairing &p);
// Einrichtungsbild mit Code und QR-Code vom Server auf das Display
bool pairScreen(const Settings &s, const Pairing &p);
// "waiting" | "paired" | "expired" | "unknown" | "revoked" | "" (Netzfehler); bei "paired" sind key und name gesetzt
String pairPoll(const Settings &s, const Pairing &p, String &key, String &name);
// Seite holen und direkt auf das Display schreiben (bei 304 bleibt das Display unberührt)
Frame frame(const Settings &s, int page, const String &etag, int battery, int rssi);
// OTA: Abbild laden, SHA-256 prüfen, installieren; true = Neustart nötig
bool ota(const Settings &s, const String &expectVersion);
// Versionsvergleich "1.2.3": -1, 0, 1
int cmpVersion(const String &a, const String &b);
}  // namespace api
