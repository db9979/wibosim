#include "api.h"

#include <HTTPClient.h>
#include <Update.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <mbedtls/sha256.h>

#include "cache.h"
#include "certs.h"
#include "config.h"
#include "epd.h"
#include "hw.h"
#include "lut_gray.h"
#include "rollback.h"

namespace api {
namespace {
constexpr uint32_t kReadTimeoutMs = 15000;

// eine Verbindung (TLS nur bei https://); auf dem Heap, damit der Stapel klein bleibt.
// reuse: Keep-Alive – weitere Anfragen an denselben Server laufen über dieselbe (TLS-)Verbindung.
struct Conn {
  WiFiClient plain;
  WiFiClientSecure tls;
  HTTPClient http;
  bool reuse = false;
  bool open(const String &url) {
    http.setTimeout(kReadTimeoutMs);
    http.setReuse(reuse);
    http.setUserAgent("WiBoSim-Infomonitor/" WIBO_FW_VERSION);
    if (url.startsWith("https://")) {
      tls.setCACert(WIBO_CA_PEM);
      return http.begin(tls, url);
    }
    return http.begin(plain, url);
  }
};

const char *kHeaders[] = {"ETag", "X-Refresh", "X-Page", "X-Pages", "X-Firmware-Target", "X-Firmware-Version", "X-Firmware-Sha256", "X-Orient", "X-Home", "X-Rest", "X-Page-Id", "X-Page-Set", "X-Config", "X-Note", "X-Parts"};
uint8_t grayChoice = 0;
String extraDiag, extraKeys, extraRollback, extraActs;

// Verbindung für die Seitenabrufe eines Durchgangs (bleibt offen bis disconnect())
Conn *pageConn = nullptr;
bool pageConnUsed = false;  // schon eine Anfrage darüber gelaufen (dann kann der Server sie inzwischen geschlossen haben)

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
  uint8_t *plane = (uint8_t *)malloc(EPD_PLANE);
  if (!plane) {
    Serial.println("[bild] kein Speicher frei");
    return false;
  }
  bool ok = pipe(s, EPD_PLANE, plane);
  if (!gray) {
    if (ok) epd::showBw(plane);
    else Serial.println("[bild] Übertragung abgebrochen");
    free(plane);
    return ok;
  }
  // Graustufen (ab 1.3.0): Ebene „hoch“ und „niedrig“ nacheinander durch denselben Puffer, ausgerichtet wie Schwarzweiß
  if (ok) ok = epd::grayBegin(grayChoice);
  if (ok) {
    epd::grayPlane(0x10, plane);
    ok = pipe(s, EPD_PLANE, plane);
    if (ok) {
      epd::grayPlane(0x13, plane);
      ok = epd::grayEnd();
    } else {
      Serial.println("[bild] Übertragung abgebrochen");
      epd::sleep();
    }
  }
  free(plane);
  return ok;
}

// Schwarzweiß-Bild vom Server vollständig in den Speicher (52 KB); gezeichnet wird später (WLAN dann schon aus)
uint8_t *load(HTTPClient &http) {
  const int len = http.getSize();
  if (len != (int)EPD_PLANE) {
    Serial.printf("[bild] unerwartete Größe %d statt %u\n", len, (unsigned)EPD_PLANE);
    return nullptr;
  }
  uint8_t *plane = (uint8_t *)malloc(EPD_PLANE);
  if (!plane) {
    Serial.println("[bild] kein Speicher frei");
    return nullptr;
  }
  if (pipe(http.getStreamPtr(), EPD_PLANE, plane)) return plane;
  Serial.println("[bild] Übertragung abgebrochen");
  free(plane);
  return nullptr;
}

String fmtParams() { return String("fmt=") + (grayMode() ? "planes" : "bw") + "&rot=" + WIBO_ROT; }
}  // namespace

bool grayMode() { return grayChoice > 0; }
void setGray(uint8_t lut) { grayChoice = lut <= kGrayLutCount ? lut : 0; }
uint8_t grayLut() { return grayChoice; }
void setExtra(const String &diag, const String &keys, const String &rollback) {
  extraDiag = diag;
  extraKeys = keys;
  extraRollback = rollback;
}
void setActs(const String &acts) { extraActs = acts; }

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

void show(Frame &f) {
  if (!f.plane) return;
  epd::showBw(f.plane);
  release(f);
}

void release(Frame &f) {
  free(f.plane);
  f.plane = nullptr;
}

void disconnect() {
  if (!pageConn) return;
  pageConn->http.end();
  pageConn->tls.stop();
  pageConn->plain.stop();
  delete pageConn;
  pageConn = nullptr;
  pageConnUsed = false;
}

namespace {
Frame frameOnce(const Settings &s, int page, const String &etag, int battery, int rssi, const char *wake, bool toCache, bool prefetch) {
  Frame f;
  const uint32_t t0 = millis();
  if (!pageConn) {
    pageConn = new Conn();
    pageConn->reuse = true;
  }
  Conn *c = pageConn;
  if (!c->open(s.server + "/api/device/frame?page=" + page + "&" + fmtParams())) {
    disconnect();
    return f;
  }
  pageConnUsed = true;
  c->http.collectHeaders(kHeaders, sizeof(kHeaders) / sizeof(kHeaders[0]));
  c->http.addHeader("Authorization", "Bearer " + s.key);
  c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
  if (battery >= 0) c->http.addHeader("X-Battery", String(battery));
  if (rssi < 0) c->http.addHeader("X-RSSI", String(rssi));
  if (etag.length()) c->http.addHeader("If-None-Match", etag);
  if (wake && *wake) c->http.addHeader("X-Wake", wake);
  if (prefetch) c->http.addHeader("X-Prefetch", "1");
  if (extraDiag.length()) c->http.addHeader("X-Diag", extraDiag);
  if (extraKeys.length()) c->http.addHeader("X-Keys", extraKeys);
  if (extraRollback.length()) c->http.addHeader("X-Rollback", extraRollback);
  if (extraActs.length()) c->http.addHeader("X-Acts", extraActs);
  f.http = c->http.GET();
  if (f.http == 200 || f.http == 304) {
    f.refresh = c->http.header("X-Refresh").toInt();
    f.page = c->http.header("X-Page").toInt();
    f.pages = c->http.header("X-Pages").toInt();
    f.etag = c->http.header("ETag");
    f.firmwareTarget = c->http.header("X-Firmware-Target");
    f.pageId = c->http.header("X-Page-Id");
    f.pageSet = c->http.header("X-Page-Set");
    f.config = c->http.header("X-Config");
    f.note = c->http.header("X-Note");
    const String hm = c->http.header("X-Home");
    if (hm.length() && isDigit(hm[0])) f.homeSecs = hm.toInt();
    const String rs = c->http.header("X-Rest");  // ältere Server senden es nicht
    if (rs.length() && isDigit(rs[0])) f.restSecs = rs.toInt();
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
    else if (grayMode()) f.result = (f.drawn = toDisplay(c->http, true)) ? OK : NET_ERROR;
    else if (toCache && f.pageId != "nacht" && cache::ready()) {
      if (c->http.getSize() != (int)EPD_PLANE) {
        Serial.printf("[bild] unerwartete Größe %d statt %u\n", c->http.getSize(), (unsigned)EPD_PLANE);
        f.result = NET_ERROR;
      } else {
        cache::Meta m;
        strlcpy(m.etag, f.etag.c_str(), sizeof(m.etag));
        strlcpy(m.id, f.pageId.c_str(), sizeof(m.id));
        strlcpy(m.set, f.pageSet.c_str(), sizeof(m.set));
        m.orient = epd::orient();
        f.result = (f.stored = cache::store(f.page, m, c->http.getStreamPtr(), kReadTimeoutMs)) ? OK : NET_ERROR;
      }
    } else f.result = (f.plane = load(c->http)) ? OK : NET_ERROR;
  } else if (f.http == 401) f.result = REVOKED;
  else if (f.http == 403) f.result = BLOCKED;
  else if (f.http > 0) f.result = SERVER_ERROR;
  else f.result = NET_ERROR;
  c->http.end();  // mit Keep-Alive bleibt die Verbindung offen
  if (f.result != OK && f.result != NOT_MODIFIED) disconnect();
  f.ms = millis() - t0;
  Serial.printf("[zeit] Abruf Seite %d%s: %lu ms (HTTP %d%s)\n", page, prefetch ? " (Zwischenspeicher)" : "", (unsigned long)f.ms, f.http,
                f.http == 200 ? (f.stored ? ", in den Flash" : ", in den RAM") : "");
  return f;
}
}  // namespace

Frame frame(const Settings &s, int page, const String &etag, int battery, int rssi, const char *wake, bool toCache, bool prefetch) {
  const bool reused = pageConn && pageConnUsed;
  Frame f = frameOnce(s, page, etag, battery, rssi, wake, toCache, prefetch);
  // Der Server kann eine wiederverwendete Verbindung inzwischen geschlossen haben (Leerlauf): einmal neu verbinden
  if (reused && f.http < 0) {
    Serial.println("[netz] Verbindung war geschlossen – neu verbinden");
    f = frameOnce(s, page, etag, battery, rssi, wake, toCache, prefetch);
  }
  return f;
}

namespace {
// eine Textzeile (bis \n) aus dem Datenstrom; false = Abbruch, zu lang oder Zeit um. Tasten werden dabei weiter gemerkt.
bool readLine(WiFiClient *s, char *buf, size_t cap, size_t &used) {
  size_t n = 0;
  uint32_t last = millis();
  for (;;) {
    if (!s->available()) {
      if (!s->connected() || millis() - last > kReadTimeoutMs) return false;
      hw::poll();
      delay(1);
      continue;
    }
    const int c = s->read();
    if (c < 0) continue;
    used++;
    last = millis();
    if (c == '\n') {
      buf[n] = 0;
      return true;
    }
    if (n + 1 >= cap) return false;
    buf[n++] = (char)c;
  }
}

// n Byte aus dem Datenstrom verwerfen
bool skipBytes(WiFiClient *s, size_t n) {
  static uint8_t buf[512];
  uint32_t last = millis();
  while (n) {
    const size_t avail = s->available();
    if (!avail) {
      if (!s->connected() || millis() - last > kReadTimeoutMs) return false;
      hw::poll();
      delay(2);
      continue;
    }
    const size_t k = s->read(buf, min(min(avail, sizeof(buf)), n));
    n -= k;
    last = millis();
  }
  return true;
}

Batch framesOnce(const Settings &s, int skip, const String *have, int n) {
  Batch b;
  const uint32_t t0 = millis();
  if (!pageConn) {
    pageConn = new Conn();
    pageConn->reuse = true;
  }
  Conn *c = pageConn;
  if (!c->open(s.server + "/api/device/frames?skip=" + skip + "&" + fmtParams())) {
    disconnect();
    return b;
  }
  pageConnUsed = true;
  String hv;
  for (int p = 1; p <= n && p <= WIBO_CACHE_MAX_PAGES; p++) {
    if (p == skip || !have[p - 1].length()) continue;
    if (hv.length()) hv += ',';
    hv += String(p) + "=" + have[p - 1];
  }
  c->http.collectHeaders(kHeaders, sizeof(kHeaders) / sizeof(kHeaders[0]));
  c->http.addHeader("Authorization", "Bearer " + s.key);
  c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
  if (hv.length()) c->http.addHeader("X-Have", hv);
  b.http = c->http.GET();
  bool ok = b.http == 200;
  if (ok) {
    b.pageSet = c->http.header("X-Page-Set");
    const int total = c->http.getSize();
    WiFiClient *st = c->http.getStreamPtr();
    size_t used = 0;
    char line[160];
    while (ok && total > 0 && used < (size_t)total) {
      if (!readLine(st, line, sizeof(line), used)) { ok = false; break; }
      int page = 0, status = 0, len = -1;
      char etag[64] = {0}, id[20] = {0};
      if (sscanf(line, "%d %d %d %63s %19s", &page, &status, &len, etag, id) != 5 || len < 0 || used + (size_t)len > (size_t)total) { ok = false; break; }
      const bool mine = page >= 1 && page <= WIBO_CACHE_MAX_PAGES && page != skip && strcmp(id, "nacht") != 0;
      if (status == 304 && len == 0) {
        if (mine) { b.state[page - 1] = 1; b.same++; }
        continue;
      }
      if (status == 200 && len == (int)EPD_PLANE && mine) {
        cache::Meta m;
        strlcpy(m.etag, etag, sizeof(m.etag));
        strlcpy(m.id, id, sizeof(m.id));
        strlcpy(m.set, b.pageSet.c_str(), sizeof(m.set));
        m.orient = epd::orient();
        if (!cache::store(page, m, st, kReadTimeoutMs)) {  // Datenstrom nicht mehr in Takt: Verbindung schließen
          b.state[page - 1] = 3;
          b.failed++;
          ok = false;
          break;
        }
        used += len;
        b.state[page - 1] = 2;
        b.stored++;
        continue;
      }
      if (!skipBytes(st, len)) { ok = false; break; }
      used += len;
    }
  } else if (b.http > 0) (void)c->http.getString();  // kurze Fehlerantwort lesen, damit die Verbindung wiederverwendbar bleibt
  c->http.end();
  if (!ok) disconnect();
  b.ms = millis() - t0;
  Serial.printf("[zeit] Sammelabruf: %lu ms (HTTP %d, %d neu, %d unverändert%s)\n", (unsigned long)b.ms, b.http, b.stored, b.same,
                ok || b.http != 200 ? "" : ", abgebrochen");
  b.broken = b.http == 200 && !ok;
  return b;
}

// kleine authentifizierte POST-Anfrage mit JSON; liefert den HTTP-Status (<= 0 = Netzfehler)
int postJson(const Settings &s, const char *path, const String &json) {
  auto *c = new Conn();
  int code = -1;
  if (c->open(s.server + path)) {
    c->http.addHeader("Content-Type", "application/json");
    c->http.addHeader("Authorization", "Bearer " + s.key);
    c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
    code = c->http.POST(json);
    c->http.end();
  }
  delete c;
  return code;
}
}  // namespace

Batch frames(const Settings &s, int skip, const String *have, int n) {
  if (!cache::ready()) return Batch();
  const bool reused = pageConn && pageConnUsed;
  Batch b = framesOnce(s, skip, have, n);
  // wie bei frame(): eine inzwischen geschlossene Keep-Alive-Verbindung einmal neu aufbauen
  if (reused && b.http < 0) {
    Serial.println("[netz] Verbindung war geschlossen – neu verbinden");
    b = framesOnce(s, skip, have, n);
  }
  return b;
}

bool report(const Settings &s, const String &json) {
  const int code = postJson(s, "/api/device/report", json);
  Serial.printf("[selbsttest] Bericht an den Server: HTTP %d (%u Byte)\n", code, (unsigned)json.length());
  return code == 200;
}

int keyCal(const Settings &s, const String &json) {
  auto *c = new Conn();
  int rev = -1, code = -1;
  if (c->open(s.server + "/api/device/keycal")) {
    c->http.addHeader("Content-Type", "application/json");
    c->http.addHeader("Authorization", "Bearer " + s.key);
    c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
    code = c->http.POST(json);
    if (code == 200) rev = max(0, jsonInt(c->http.getString(), "rev", 0));
    c->http.end();
  }
  delete c;
  Serial.printf("[tasten] Einmessung an den Server: HTTP %d, Stand %d\n", code, rev);
  return rev;
}

bool noteDone(const Settings &s, const String &id) {
  const int code = postJson(s, "/api/device/note/done", String("{\"id\":") + q(id) + "}");
  Serial.printf("[meldung] als gelesen markieren: HTTP %d\n", code);
  return code == 200;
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
      if (streamOk && want == hex && Update.end(true)) {
        ok = true;
        rollback::armed(expectVersion);  // die neue Firmware muss sich bewähren, sonst zurück auf diese Partition
      }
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
