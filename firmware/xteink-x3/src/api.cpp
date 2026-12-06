#include "api.h"

#include <HTTPClient.h>
#include <Update.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <mbedtls/sha256.h>

#include "certs.h"
#include "config.h"
#include "epd.h"
#include "hw.h"
#include "lut_gray.h"

namespace api {
namespace {
constexpr uint32_t kReadTimeoutMs = 15000;

// eine Verbindung (TLS nur bei https://); auf dem Heap, damit der Stapel klein bleibt
struct Conn {
  WiFiClient plain;
  WiFiClientSecure tls;
  HTTPClient http;
  bool open(const String &url) {
    http.setTimeout(kReadTimeoutMs);
    http.setReuse(false);
    http.setUserAgent("WiBoSim-Infomonitor/" WIBO_FW_VERSION);
    if (url.startsWith("https://")) {
      tls.setCACert(WIBO_CA_PEM);
      return http.begin(tls, url);
    }
    return http.begin(plain, url);
  }
};

const char *kHeaders[] = {"ETag", "X-Refresh", "X-Page", "X-Pages", "X-Firmware-Target", "X-Firmware-Version", "X-Firmware-Sha256", "X-Orient", "X-Home"};

String jsonStr(const String &body, const char *key) {
  String k = String("\"") + key + "\":\"";
  int i = body.indexOf(k);
  if (i < 0) return "";
  i += k.length();
  int j = body.indexOf('"', i);
  return j < 0 ? "" : body.substring(i, j);
}

int jsonInt(const String &body, const char *key, int def) {
  String k = String("\"") + key + "\":";
  int i = body.indexOf(k);
  return i < 0 ? def : body.substring(i + k.length()).toInt();
}

// JSON-Text sicher in Anführungszeichen (nur druckbares ASCII aus eigenen Werten)
String q(const String &s) {
  String o = "\"";
  for (char c : s) if (c >= 0x20 && c != '"' && c != '\\') o += c;
  return o + "\"";
}

// genau n Byte aus dem Datenstrom in die gerade offene Displayebene schreiben
// n Byte aus dem Datenstrom lesen: ins Display (dst == nullptr) oder in den Speicher
bool pipe(WiFiClient *s, size_t n, uint8_t *dst = nullptr) {
  static uint8_t buf[1024];
  uint32_t last = millis();
  while (n) {
    size_t avail = s->available();
    if (!avail) {
      if (!s->connected() || millis() - last > kReadTimeoutMs) return false;
      hw::poll();
      delay(2);
      continue;
    }
    uint8_t *to = dst ? dst : buf;
    size_t k = s->read(to, dst ? min(avail, n) : min(min(avail, sizeof(buf)), n));
    if (k == 0) continue;
    if (dst) dst += k;
    else epd::write(buf, k);
    n -= k;
    last = millis();
  }
  return true;
}

// Bild vom Server ins Display. Schwarzweiß: erst vollständig in den Speicher (52 KB), dann wie die Originalfirmware
// als neues und altes Bild schreiben – ein abgebrochener Download lässt das alte Bild unberührt.
bool toDisplay(HTTPClient &http, bool gray) {
  const int len = http.getSize();
  const size_t expect = gray ? 2 * EPD_PLANE : EPD_PLANE;
  if (len != (int)expect) {
    Serial.printf("[bild] unerwartete Größe %d statt %u\n", len, (unsigned)expect);
    return false;
  }
  WiFiClient *s = http.getStreamPtr();
  if (!gray) {
    uint8_t *plane = (uint8_t *)malloc(EPD_PLANE);
    if (!plane) {
      Serial.println("[bild] kein Speicher frei");
      return false;
    }
    const bool ok = pipe(s, EPD_PLANE, plane);
    if (ok) epd::showBw(plane);
    else Serial.println("[bild] Übertragung abgebrochen");
    free(plane);
    return ok;
  }
  if (!epd::init(gray)) return false;
  epd::beginPlane(0x10);
  bool ok = pipe(s, EPD_PLANE);
  epd::endPlane();
  if (ok) {
    epd::beginPlane(0x13);
    ok = pipe(s, EPD_PLANE);
    epd::endPlane();
  }
  if (ok) ok = epd::refresh();
  epd::sleep();
  return ok;
}

String fmtParams() { return String("fmt=") + (grayMode() ? "planes" : "bw") + "&rot=" + WIBO_ROT; }
}  // namespace

bool grayMode() { return WIBO_GRAY && kGrayLutReady; }

int cmpVersion(const String &a, const String &b) {
  int x[3] = {0, 0, 0}, y[3] = {0, 0, 0};
  sscanf(a.c_str(), "%d.%d.%d", &x[0], &x[1], &x[2]);
  sscanf(b.c_str(), "%d.%d.%d", &y[0], &y[1], &y[2]);
  for (int i = 0; i < 3; i++) if (x[i] != y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

bool pairStart(const Settings &s, Pairing &p) {
  auto *c = new Conn();
  bool ok = false;
  if (c->open(s.server + "/api/device/pair/start")) {
    c->http.addHeader("Content-Type", "application/json");
    int code = c->http.POST(String("{\"model\":") + q(WIBO_MODEL) + ",\"fw\":" + q(WIBO_FW_VERSION) + "}");
    if (code == 200) {
      String b = c->http.getString();
      p.id = jsonStr(b, "id");
      p.secret = jsonStr(b, "secret");
      p.code = jsonStr(b, "code");
      p.expiresIn = jsonInt(b, "expiresIn", 600);
      p.poll = max(3, jsonInt(b, "poll", 5));
      ok = p.id.length() && p.secret.length() && p.code.length() == 6;
    } else Serial.printf("[koppeln] Start: HTTP %d\n", code);
    c->http.end();
  }
  delete c;
  return ok;
}

bool pairScreen(const Settings &s, const Pairing &p) {
  auto *c = new Conn();
  bool ok = false;
  if (c->open(s.server + "/api/device/pair/screen")) {
    c->http.addHeader("Content-Type", "application/json");
    const bool gray = grayMode();
    int code = c->http.POST(String("{\"id\":") + q(p.id) + ",\"secret\":" + q(p.secret) + ",\"fmt\":\"" + (gray ? "planes" : "bw") + "\",\"rot\":\"" WIBO_ROT "\"}");
    if (code == 200) ok = toDisplay(c->http, gray);
    else Serial.printf("[koppeln] Bild: HTTP %d\n", code);
    c->http.end();
  }
  delete c;
  return ok;
}

String pairPoll(const Settings &s, const Pairing &p, String &key, String &name) {
  auto *c = new Conn();
  String status;
  if (c->open(s.server + "/api/device/pair/poll")) {
    c->http.addHeader("Content-Type", "application/json");
    int code = c->http.POST(String("{\"id\":") + q(p.id) + ",\"secret\":" + q(p.secret) + "}");
    if (code > 0) {
      String b = c->http.getString();
      status = jsonStr(b, "status");
      if (status == "paired") {
        key = jsonStr(b, "key");
        name = jsonStr(b, "name");
        if (!key.startsWith("wbd_")) status = "";
      }
    }
    c->http.end();
  }
  delete c;
  return status;
}

Frame frame(const Settings &s, int page, const String &etag, int battery, int rssi) {
  Frame f;
  auto *c = new Conn();
  if (!c->open(s.server + "/api/device/frame?page=" + page + "&" + fmtParams())) {
    delete c;
    return f;
  }
  c->http.collectHeaders(kHeaders, sizeof(kHeaders) / sizeof(kHeaders[0]));
  c->http.addHeader("Authorization", "Bearer " + s.key);
  c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
  if (battery >= 0) c->http.addHeader("X-Battery", String(battery));
  if (rssi < 0) c->http.addHeader("X-RSSI", String(rssi));
  if (etag.length()) c->http.addHeader("If-None-Match", etag);
  f.http = c->http.GET();
  if (f.http == 200 || f.http == 304) {
    f.refresh = c->http.header("X-Refresh").toInt();
    f.page = c->http.header("X-Page").toInt();
    f.pages = c->http.header("X-Pages").toInt();
    f.etag = c->http.header("ETag");
    f.firmwareTarget = c->http.header("X-Firmware-Target");
    const String hm = c->http.header("X-Home");
    if (hm.length() && isDigit(hm[0])) f.homeSecs = hm.toInt();
    // Ausrichtung aus dem Spiel: gilt schon für dieses Bild
    const String o = c->http.header("X-Orient");
    if (o.length() && isDigit(o[0])) {
      const uint8_t bits = (uint8_t)(o.toInt() & 7);
      if (bits != epd::orient()) {
        Serial.printf("[bild] neue Ausrichtung %u (vorher %u)\n", bits, epd::orient());
        epd::setOrient(bits);
        f.orientChanged = true;
      }
    }
    if (f.refresh < 60) f.refresh = 300;
    if (f.pages < 1) f.pages = 1;
    if (f.page < 1) f.page = 1;
    if (f.http == 304) f.result = NOT_MODIFIED;
    else f.result = toDisplay(c->http, grayMode()) ? OK : NET_ERROR;
  } else if (f.http == 401) f.result = REVOKED;
  else if (f.http == 403) f.result = BLOCKED;
  else if (f.http > 0) f.result = SERVER_ERROR;
  else f.result = NET_ERROR;
  c->http.end();
  delete c;
  return f;
}

bool ota(const Settings &s, const String &expectVersion) {
  auto *c = new Conn();
  bool ok = false;
  if (c->open(s.server + "/api/device/firmware")) {
    c->http.collectHeaders(kHeaders, sizeof(kHeaders) / sizeof(kHeaders[0]));
    c->http.addHeader("Authorization", "Bearer " + s.key);
    c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
    int code = c->http.GET();
    const String ver = c->http.header("X-Firmware-Version");
    String want = c->http.header("X-Firmware-Sha256");
    want.toLowerCase();
    const int len = c->http.getSize();
    if (code == 200 && ver == expectVersion && want.length() == 64 && len > 0 && cmpVersion(ver, WIBO_FW_VERSION) > 0 && Update.begin(len, U_FLASH)) {
      mbedtls_sha256_context sha;
      mbedtls_sha256_init(&sha);
      mbedtls_sha256_starts(&sha, 0);
      WiFiClient *st = c->http.getStreamPtr();
      static uint8_t buf[1024];
      int left = len;
      uint32_t last = millis();
      bool streamOk = true;
      while (left > 0) {
        size_t avail = st->available();
        if (!avail) {
          if (!st->connected() || millis() - last > kReadTimeoutMs) { streamOk = false; break; }
          delay(2);
          continue;
        }
        size_t k = st->read(buf, min(min(avail, sizeof(buf)), (size_t)left));
        if (!k) continue;
        mbedtls_sha256_update(&sha, buf, k);
        if (Update.write(buf, k) != k) { streamOk = false; break; }
        left -= k;
        last = millis();
      }
      uint8_t digest[32];
      mbedtls_sha256_finish(&sha, digest);
      mbedtls_sha256_free(&sha);
      char hex[65];
      for (int i = 0; i < 32; i++) sprintf(hex + 2 * i, "%02x", digest[i]);
      if (streamOk && want == hex && Update.end(true)) ok = true;
      else {
        Serial.println("[ota] Prüfsumme oder Übertragung fehlerhaft – verworfen");
        Update.abort();
      }
    } else Serial.printf("[ota] nicht möglich (HTTP %d, Version %s)\n", code, ver.c_str());
    c->http.end();
  }
  delete c;
  return ok;
}
}  // namespace api
