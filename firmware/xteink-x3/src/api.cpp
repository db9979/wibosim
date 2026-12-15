#include "api.h"

#include <HTTPClient.h>
#include <Update.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <mbedtls/base64.h>
#include <mbedtls/gcm.h>
#include <mbedtls/md.h>
#include <mbedtls/sha256.h>

#include "cache.h"
#include "codec.h"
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

const char *kHeaders[] = {"ETag", "X-Refresh", "X-Page", "X-Pages", "X-Firmware-Target", "X-Update-Now", "X-Firmware-Version", "X-Firmware-Sha256", "X-Orient", "X-Home", "X-Rest", "X-Page-Id", "X-Page-Set", "X-Config", "X-Note", "X-Parts",
                          "X-Sub", "X-Subs", "X-Fav", "X-Home-Page", "X-Jump", "X-Wifi", "X-Act", "X-Enc", "X-Img-Crc", "X-Base", "X-Field", "X-Now", "X-Ttl"};
uint8_t grayChoice = 0;
String extraDiag, extraKeys, extraRollback, extraActs, extraNets, extraSpi;

// Zahl aus einer Kopfzeile (-1 = fehlt)
int headerInt(HTTPClient &http, const char *name) {
  const String v = http.header(name);
  return v.length() && isDigit(v[0]) ? v.toInt() : -1;
}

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

bool skipBytes(WiFiClient *s, size_t n);
bool skipStream(WiFiClient *s, int n) { return n <= 0 || skipBytes(s, (size_t)n); }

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

// ab 1.6.0: gepacktes Bild (enc 1) bzw. Differenz (enc 2) aus dem Datenstrom (genau len Byte) entpacken – direkt in einen
// 52-KB-Puffer, bei der Differenz in die Kopie aus dem Flash (baseKey, ETag baseEtag). Danach CRC-32 der Ebene prüfen.
// Liefert den Puffer (malloc) oder nullptr; bad = Daten passen nicht (Prüfsumme, Basis fehlt) – der Datenstrom ist dann
// trotzdem vollständig gelesen (die Verbindung bleibt nutzbar), außer read = false.
uint8_t *receive(WiFiClient *s, int len, uint8_t enc, const char *crcHex, int baseKey, const char *baseEtag, bool &bad, bool &read) {
  bad = false;
  read = true;
  uint32_t want = 0;
  uint8_t *plane = nullptr;
  if (!codec::parseHex32(crcHex, want) || len < (enc == 2 ? 4 : 1)) bad = true;
  if (!bad && enc == 2) {
    cache::Meta m;
    plane = cache::load(baseKey, &m);
    if (!plane || (baseEtag && *baseEtag && strcmp(m.etag, baseEtag) != 0)) bad = true;
  } else if (!bad) {
    plane = (uint8_t *)malloc(EPD_PLANE);
    if (!plane) bad = true;
  }
  if (bad) {
    if (plane) free(plane);
    read = skipStream(s, len);
    return nullptr;
  }
  codec::Unpack u;
  static uint8_t buf[512];
  size_t n = (size_t)len, got = 0;
  uint8_t head[4];
  if (enc == 1) u.begin(plane, EPD_PLANE, false);
  uint32_t last = millis();
  while (n) {
    const size_t avail = s->available();
    if (!avail) {
      if (!s->connected() || millis() - last > kReadTimeoutMs) { read = false; break; }
      hw::poll();
      delay(2);
      continue;
    }
    size_t k = s->read(buf, min(min(avail, sizeof(buf)), n));
    if (!k) continue;
    n -= k;
    last = millis();
    size_t off = 0;
    while (enc == 2 && got < 4 && off < k) head[got++] = buf[off++];
    if (enc == 2 && got == 4 && off > 0 && u.dst == nullptr) {
      uint16_t y0, cnt;
      if (!codec::deltaHead(head, EPD_H, y0, cnt)) u.err = true;
      else u.begin(plane + (size_t)y0 * EPD_ROW, (size_t)cnt * EPD_ROW, true);
    }
    if (u.dst && off < k) u.feed(buf + off, k - off);
  }
  if (enc == 2 && got == 4 && !u.dst) u.err = true;
  const bool ok = read && (u.done() || (enc == 2 && got == 4 && u.len == 0)) && codec::crc32(0, plane, EPD_PLANE) == want;
  if (!ok) {
    free(plane);
    bad = read;
    if (read) Serial.printf("[bild] %s passt nicht (Prüfsumme) – verworfen\n", enc == 2 ? "Differenz" : "gepacktes Bild");
    return nullptr;
  }
  return plane;
}

String fmtParams() { return String("fmt=") + (grayMode() ? "planes" : "bw") + "&rot=" + WIBO_ROT; }
}  // namespace

Field parseField(const char *s) {
  Field out;
  while (s && *s && *s != '-') {
    char k[4] = {0};
    int x, y, w, h, sz, fl;
    long t;
    if (sscanf(s, "%3[a-z]:%d:%d:%d:%d:%d:%d:%ld", k, &x, &y, &w, &h, &sz, &fl, &t) == 8) {
      if (!strcmp(k, "ns")) out.ns = 1;
      else if (!out.k && (!strcmp(k, "wh") || !strcmp(k, "cd") || !strcmp(k, "cg")) && w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= 528 && y + h <= 792) {
        // ab 1.9.0: „cg“ = großer Countdown „H:MM“ (Seite Countdown), Schrift bis Größe 16, Flag 4 = mittig
        const bool big = !strcmp(k, "cg");
        out.k = k[0] == 'w' ? 1 : big ? 3 : 2;
        out.x = (int16_t)x; out.y = (int16_t)y; out.w = (int16_t)w; out.h = (int16_t)h;
        out.s = (uint8_t)constrain(sz, 1, big ? 16 : 3); out.f = (uint8_t)(fl & 7); out.t = (int32_t)t;
      }
    }
    s = strchr(s, '+');
    if (s) s++;
  }
  return out;
}

bool grayMode() { return grayChoice > 0; }
void setGray(uint8_t lut) { grayChoice = lut <= kGrayLutCount ? lut : 0; }
uint8_t grayLut() { return grayChoice; }
void setExtra(const String &diag, const String &keys, const String &rollback) {
  extraDiag = diag;
  extraKeys = keys;
  extraRollback = rollback;
}
void setActs(const String &acts) { extraActs = acts; }
void setNets(const String &nets) { extraNets = nets; }
void setSpi(const String &spi) { extraSpi = spi; }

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
// Kopfzeilen jeder Seitenanfrage (frame, frames, bundle)
void stdHeaders(Conn *c, const Settings &s) {
  c->http.collectHeaders(kHeaders, sizeof(kHeaders) / sizeof(kHeaders[0]));
  c->http.addHeader("Authorization", "Bearer " + s.key);
  c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
  c->http.addHeader("X-Cap", WIBO_CAPS);  // ab 1.5.0: Aktionen per Taste (X-Act); ab 1.6.0: gepackt, Differenz, Uhr-Felder; ab 1.7.0/1.8.0/1.9.0 s. api.h
  if (extraSpi.length()) c->http.addHeader("X-Spi", extraSpi);  // ab 1.7.0
}
// Kopfzeilen einer angezeigten Seite (frame und bundle)
void frameHeaders(Conn *c, const String &etag, int battery, int rssi, const char *wake, bool prefetch) {
  if (battery >= 0) c->http.addHeader("X-Battery", String(battery));
  if (rssi < 0) c->http.addHeader("X-RSSI", String(rssi));
  if (etag.length()) c->http.addHeader("If-None-Match", etag);
  if (wake && *wake) c->http.addHeader("X-Wake", wake);
  if (prefetch) c->http.addHeader("X-Prefetch", "1");
  if (extraDiag.length()) c->http.addHeader("X-Diag", extraDiag);
  if (extraKeys.length()) c->http.addHeader("X-Keys", extraKeys);
  if (extraRollback.length()) c->http.addHeader("X-Rollback", extraRollback);
  if (extraActs.length()) c->http.addHeader("X-Acts", extraActs);
  if (extraNets.length() && !prefetch) c->http.addHeader("X-Nets", extraNets);
}
// Antwort-Kopfzeilen einer Seite lesen (ab 1.7.0 auch für den Abruf mit Bild und Sammelteil)
void readFrameHead(HTTPClient &http, Frame &f) {
  f.refresh = http.header("X-Refresh").toInt();
  f.page = http.header("X-Page").toInt();
  f.pages = http.header("X-Pages").toInt();
  f.etag = http.header("ETag");
  f.firmwareTarget = http.header("X-Firmware-Target");
  f.updateNow = http.header("X-Update-Now") == "1";
  f.pageId = http.header("X-Page-Id");
  f.pageSet = http.header("X-Page-Set");
  f.config = http.header("X-Config");
  f.note = http.header("X-Note");
  f.act = http.header("X-Act");  // ab 1.5.0
  f.field = http.header("X-Field");  // ab 1.6.0: Uhr-Felder, Uhrzeit des Servers
  f.now = (uint32_t)strtoul(http.header("X-Now").c_str(), nullptr, 10);
  // ab 1.4.0
  f.subs = headerInt(http, "X-Subs");
  f.sub = f.subs >= 0 ? max(0, headerInt(http, "X-Sub")) : 0;
  if (f.sub > WIBO_SUB_MAX) f.sub = 0;
  f.fav = headerInt(http, "X-Fav");
  f.homePage = headerInt(http, "X-Home-Page");
  f.wifi = headerInt(http, "X-Wifi");
  f.jump = http.header("X-Jump");
  const String hm = http.header("X-Home");
  if (hm.length() && isDigit(hm[0])) f.homeSecs = hm.toInt();
  const String rs = http.header("X-Rest");  // ältere Server senden es nicht
  if (rs.length() && isDigit(rs[0])) f.restSecs = rs.toInt();
  // Ausrichtung aus dem Spiel: gilt schon für dieses Bild
  const String o = http.header("X-Orient");
  if (o.length() && isDigit(o[0])) {
    const uint8_t bits = (uint8_t)(o.toInt() & 7);
    if (bits != epd::orient()) {
      Serial.printf("[bild] neue Ausrichtung %u (vorher %u)\n", bits, epd::orient());
      epd::setOrient(bits);
      f.orientChanged = true;
    }
  }
  f.ttl = headerInt(http, "X-Ttl");  // ab 1.8.0
  if (f.refresh < 60) f.refresh = 300;
  if (f.pages < 1) f.pages = 1;
  if (f.page < 1) f.page = 1;
}

cache::Meta metaOf(const char *etag, const char *id, const char *set, int subs) {
  cache::Meta m;
  strlcpy(m.etag, etag, sizeof(m.etag));
  strlcpy(m.id, id, sizeof(m.id));
  strlcpy(m.set, set, sizeof(m.set));
  m.orient = epd::orient();
  m.subs = (uint8_t)constrain(subs, 0, WIBO_SUB_MAX);
  return m;
}

// Bild der angezeigten Seite (200, Schwarzweiß) aus dem Datenstrom: gepackt/Differenz → RAM und Flash, roh → Flash bzw. RAM.
// read = false: Datenstrom nicht mehr in Takt (Verbindung schließen)
void mainBody(WiFiClient *st, int len, uint8_t enc, const char *crc, const char *base, Frame &f, int page, int sub, bool toCache, bool &read) {
  read = true;
  if (enc) {
    // ab 1.6.0: gepackt bzw. Differenz zur Kopie im Flash – entpackt in den RAM, dann wie bisher in den Flash
    bool bad = false;
    f.enc = enc;
    uint8_t *pl = receive(st, len, enc, crc, cache::key(page, sub), base, bad, read);
    if (!pl) {
      if (bad && enc == 2) f.enc = 3;  // Differenz passt nicht: frame() holt gleich das volle Bild
      f.result = NET_ERROR;
    } else if (toCache && f.pageId != "nacht" && cache::ready() && cache::room(cache::key(f.page, f.sub))) {
      f.stored = cache::storePlane(cache::key(f.page, f.sub), metaOf(f.etag.c_str(), f.pageId.c_str(), f.pageSet.c_str(), f.subs), pl);
      if (f.stored) free(pl);
      else f.plane = pl;
      f.result = OK;
    } else {
      f.plane = pl;
      f.result = OK;
    }
    return;
  }
  if (len != (int)EPD_PLANE) {
    Serial.printf("[bild] unerwartete Größe %d statt %u\n", len, (unsigned)EPD_PLANE);
    f.result = NET_ERROR;
    read = false;
    return;
  }
  // ab 1.4.0: Unterseiten nur, solange im Flash genug Platz bleibt (die Seiten selbst gehen vor); roh nur in den Flash
  if (toCache && f.pageId != "nacht" && cache::ready() && !(f.sub > 0 && cache::freeBytes() < (size_t)WIBO_SUB_MIN_FREE)) {
    f.stored = cache::store(cache::key(f.page, f.sub), metaOf(f.etag.c_str(), f.pageId.c_str(), f.pageSet.c_str(), f.subs), st, kReadTimeoutMs);
    f.result = f.stored ? OK : NET_ERROR;
    read = f.stored;
    return;
  }
  uint8_t *plane = (uint8_t *)malloc(EPD_PLANE);
  if (plane && pipe(st, EPD_PLANE, plane)) {
    f.plane = plane;
    f.result = OK;
    return;
  }
  Serial.println(plane ? "[bild] Übertragung abgebrochen" : "[bild] kein Speicher frei");
  free(plane);
  f.result = NET_ERROR;
  read = false;
}

Frame frameOnce(const Settings &s, int page, int sub, const String &etag, int battery, int rssi, const char *wake, bool toCache, bool prefetch) {
  Frame f;
  const uint32_t t0 = millis();
  if (!pageConn) {
    pageConn = new Conn();
    pageConn->reuse = true;
  }
  Conn *c = pageConn;
  if (!c->open(s.server + "/api/device/frame?page=" + page + (sub > 0 ? String("&sub=") + sub : String()) + "&" + fmtParams())) {
    disconnect();
    return f;
  }
  pageConnUsed = true;
  stdHeaders(c, s);
  frameHeaders(c, etag, battery, rssi, wake, prefetch);
  f.http = c->http.GET();
  if (f.http == 200 || f.http == 304) {
    readFrameHead(c->http, f);
    // ab 1.6.0: Art der Daten, Prüfsumme, Basis der Differenz
    const String en = c->http.header("X-Enc");
    const uint8_t enc = en == "rle" ? 1 : en == "delta" ? 2 : 0;
    const String ic = c->http.header("X-Img-Crc"), base = c->http.header("X-Base");
    if (f.http == 200 && c->http.getSize() > 0) f.wire = (uint32_t)c->http.getSize();
    if (f.http == 304) f.result = NOT_MODIFIED;
    else if (grayMode()) f.result = (f.drawn = toDisplay(c->http, true)) ? OK : NET_ERROR;
    else {
      bool rd = true;
      mainBody(c->http.getStreamPtr(), c->http.getSize(), enc, ic.c_str(), base.c_str(), f, page, sub, toCache, rd);
    }
  } else if (f.http == 401) f.result = REVOKED;
  else if (f.http == 403) f.result = BLOCKED;
  else if (f.http > 0) f.result = SERVER_ERROR;
  else f.result = NET_ERROR;
  c->http.end();  // mit Keep-Alive bleibt die Verbindung offen
  if (f.result != OK && f.result != NOT_MODIFIED) disconnect();
  f.ms = millis() - t0;
  Serial.printf("[zeit] Abruf Seite %d.%d%s: %lu ms (HTTP %d%s)\n", page, sub, prefetch ? " (Zwischenspeicher)" : "", (unsigned long)f.ms, f.http,
                f.http == 200 ? (f.stored ? ", in den Flash" : ", in den RAM") : "");
  return f;
}
}  // namespace

Frame frame(const Settings &s, int page, int sub, const String &etag, int battery, int rssi, const char *wake, bool toCache, bool prefetch) {
  const bool reused = pageConn && pageConnUsed;
  Frame f = frameOnce(s, page, sub, etag, battery, rssi, wake, toCache, prefetch);
  // ab 1.6.0: Differenz passte nicht zur Kopie im Flash (Prüfsumme) → Kopie verwerfen, volles Bild holen
  if (f.enc == 3) {
    cache::drop(cache::key(page, sub));
    f = frameOnce(s, page, sub, String(), battery, rssi, wake, toCache, prefetch);
    if (f.enc == 0 || f.enc == 1) f.enc = 3;
    return f;
  }
  // Der Server kann eine wiederverwendete Verbindung inzwischen geschlossen haben (Leerlauf): einmal neu verbinden
  if (reused && f.http < 0) {
    Serial.println("[netz] Verbindung war geschlossen – neu verbinden");
    f = frameOnce(s, page, sub, etag, battery, rssi, wake, toCache, prefetch);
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

// ab 1.7.0: erste Zeile des Abrufs mit Bild = angezeigte Seite (Kopfzeilen kamen schon mit der Antwort)
struct MainPart {
  Frame *f = nullptr;
  int page = 0, sub = 0;
  bool done = false;
};

// Teile einer Sammelantwort: je Teil eine Zeile „<seite>[.<unterseite>] <status> <länge> <etag> <id>[ <unterseiten>[ <aktionen>
// [ <enc> <crc> <felder>[ <ttl>]]]]“ (Unterseiten ab 1.4.0, nur mit subs=1 oder acts=1; Aktionen ab 1.5.0 mit acts=1, „-“ = keine;
// ab 1.6.0 mit z=1 Art der Daten, Prüfsumme und Uhr-Felder; ab 1.8.0 mit ttl=1 die Gültigkeit in Sekunden), danach <länge> Byte
// Bild. false = Datenstrom nicht mehr in Takt
bool readParts(WiFiClient *st, int total, Batch &b, int skip, MainPart *mp) {
  size_t used = 0;
  bool ok = true;
  char line[256];
  while (ok && total > 0 && used < (size_t)total) {
    if (!readLine(st, line, sizeof(line), used)) { ok = false; break; }
    int page = 0, sub = 0, status = 0, len = -1, subs = -1, ttl = -1;
    char etag[64] = {0}, id[20] = {0}, act[28] = {0}, enc[8] = {0}, crc[12] = {0}, fld[72] = {0};
    char *sp = strchr(line, ' ');
    if (sp) *sp = 0;
    page = atoi(line);
    const char *dot = strchr(line, '.');
    if (dot) sub = atoi(dot + 1);
    const int got = sp ? sscanf(sp + 1, "%d %d %63s %19s %d %27s %7s %11s %71s %d", &status, &len, etag, id, &subs, act, enc, crc, fld, &ttl) : 0;
    if (got < 4 || len < 0 || used + (size_t)len > (size_t)total) { ok = false; break; }
    const uint8_t ec = got >= 9 ? (strcmp(enc, "rle") == 0 ? 1 : strcmp(enc, "delta") == 0 ? 2 : 0) : 0;
    if (mp && !mp->done && page == mp->page && sub == mp->sub) {
      // ab 1.7.0: die angezeigte Seite (Kopfzeilen schon gelesen) – wie frame(), Basis einer Differenz ist die Kopie im Flash
      mp->done = true;
      Frame &f = *mp->f;
      if (got >= 10 && f.ttl < 0) f.ttl = ttl;  // ab 1.8.0 (sonst aus X-Ttl)
      if (status == 304 && len == 0) {
        f.result = NOT_MODIFIED;
        continue;
      }
      if (status != 200) {
        f.result = SERVER_ERROR;
        if (!skipBytes(st, len)) { ok = false; break; }
        used += len;
        continue;
      }
      f.wire = (uint32_t)len;
      bool rd = true;
      mainBody(st, len, ec, crc, nullptr, f, page, sub, true, rd);
      if (!rd) { ok = false; break; }
      used += len;
      continue;
    }
    const bool mine = page >= 1 && page <= WIBO_CACHE_MAX_PAGES && (page != skip || sub > 0) && sub >= 0 && sub <= WIBO_SUB_MAX && strcmp(id, "nacht") != 0;
    if (mine && sub == 0 && subs >= 0) b.subs[page - 1] = (uint8_t)min(subs, WIBO_SUB_MAX);
    if (got >= 6) {
      b.acts = true;
      if (mine && sub == 0) strlcpy(b.act[page - 1], strcmp(act, "-") == 0 ? "" : act, sizeof(b.act[0]));
    }
    if (got >= 9 && mine && sub == 0) b.field[page - 1] = parseField(fld);
    if (got >= 10 && mine && ttl >= 0) b.ttl[page - 1][sub] = (int16_t)min(ttl / 60, 32767);  // ab 1.8.0 (Minuten)
    if (status == 200) b.wire += (uint32_t)len;
    uint8_t *state = !mine ? nullptr : sub ? &b.subState[page - 1][sub - 1] : &b.state[page - 1];
    if (status == 304 && len == 0) {
      if (state) { *state = 1; b.same++; }
      continue;
    }
    const bool room = cache::room(cache::key(page, sub));  // ab 1.8.0: Flash mit Reserve oder SD-Karte
    if (status == 200 && ec && state && room) {
      // ab 1.6.0: gepackt bzw. Differenz zur Kopie im Flash (Basis = ETag aus X-Have, geprüft über die Prüfsumme)
      bool bad = false, rd = true;
      uint8_t *pl = receive(st, len, ec, crc, cache::key(page, sub), nullptr, bad, rd);
      if (!rd) { *state = 3; b.failed++; ok = false; break; }
      used += len;
      if (!pl) {
        *state = 3;
        b.failed++;
        if (ec == 2) { b.deltaBad++; cache::drop(cache::key(page, sub)); }  // Kopie passt nicht: beim nächsten Mal voll
        continue;
      }
      const bool okw = cache::storePlane(cache::key(page, sub), metaOf(etag, id, b.pageSet.c_str(), sub == 0 && subs > 0 ? subs : 0), pl);
      free(pl);
      *state = okw ? 2 : 3;
      if (okw) b.stored++;
      else b.failed++;
      continue;
    }
    if (status == 200 && len == (int)EPD_PLANE && state && room) {
      if (!cache::store(cache::key(page, sub), metaOf(etag, id, b.pageSet.c_str(), sub == 0 && subs > 0 ? subs : 0), st, kReadTimeoutMs)) {
        *state = 3;  // Datenstrom nicht mehr in Takt: Verbindung schließen
        b.failed++;
        ok = false;
        break;
      }
      used += len;
      *state = 2;
      b.stored++;
      continue;
    }
    if (!skipBytes(st, len)) { ok = false; break; }
    used += len;
  }
  return ok;
}

// X-Have: ETags der Kopien im Flash („2="etag",3.1="etag"“), ohne die Seite skip selbst
String haveHeader(int skip, const String *have, int n, bool wantSubs, const String (*haveSub)[WIBO_SUB_MAX]) {
  String hv;
  for (int p = 1; p <= n && p <= WIBO_CACHE_MAX_PAGES; p++) {
    if (p == skip || !have[p - 1].length()) continue;
    if (hv.length()) hv += ',';
    hv += String(p) + "=" + have[p - 1];
  }
  for (int p = 1; wantSubs && haveSub && p <= n && p <= WIBO_CACHE_MAX_PAGES; p++)
    for (int k = 1; k <= WIBO_SUB_MAX; k++) {
      if (!haveSub[p - 1][k - 1].length()) continue;
      if (hv.length()) hv += ',';
      hv += String(p) + "." + k + "=" + haveSub[p - 1][k - 1];
    }
  return hv;
}

Batch framesOnce(const Settings &s, int skip, const String *have, int n, bool wantSubs, const String (*haveSub)[WIBO_SUB_MAX]) {
  Batch b;
  const uint32_t t0 = millis();
  if (!pageConn) {
    pageConn = new Conn();
    pageConn->reuse = true;
  }
  Conn *c = pageConn;
  if (!c->open(s.server + "/api/device/frames?skip=" + skip + (wantSubs ? "&subs=1" : "") + "&acts=1&z=1&ttl=1&" + fmtParams())) {
    disconnect();
    return b;
  }
  pageConnUsed = true;
  const String hv = haveHeader(skip, have, n, wantSubs, haveSub);
  stdHeaders(c, s);
  if (hv.length()) c->http.addHeader("X-Have", hv);
  b.http = c->http.GET();
  bool ok = b.http == 200;
  if (ok) {
    b.pageSet = c->http.header("X-Page-Set");
    ok = readParts(c->http.getStreamPtr(), c->http.getSize(), b, skip, nullptr);
  } else if (b.http > 0) (void)c->http.getString();  // kurze Fehlerantwort lesen, damit die Verbindung wiederverwendbar bleibt
  c->http.end();
  if (!ok) disconnect();
  b.ms = millis() - t0;
  Serial.printf("[zeit] Sammelabruf: %lu ms (HTTP %d, %d neu, %d unverändert%s)\n", (unsigned long)b.ms, b.http, b.stored, b.same,
                ok || b.http != 200 ? "" : ", abgebrochen");
  b.broken = b.http == 200 && !ok;
  return b;
}

// ab 1.7.0: angezeigte Seite und alle übrigen in einer Anfrage (GET /api/device/bundle): Kopfzeilen wie bei frame(), Inhalt
// wie beim Sammelabruf mit der angezeigten Seite als erstem Teil. onHead läuft nach den Kopfzeilen, vor den Bildern (Seitenauswahl,
// Ausrichtung: Zwischenspeicher verwerfen, bevor neue Kopien hineinkommen)
Frame bundleOnce(const Settings &s, int page, int sub, const String &etag, int battery, int rssi, const char *wake, const String *have, int n, bool wantSubs,
                 const String (*haveSub)[WIBO_SUB_MAX], Batch &b, void (*onHead)(Frame &)) {
  Frame f;
  b = Batch();
  const uint32_t t0 = millis();
  if (!pageConn) {
    pageConn = new Conn();
    pageConn->reuse = true;
  }
  Conn *c = pageConn;
  if (!c->open(s.server + "/api/device/bundle?page=" + page + (sub > 0 ? String("&sub=") + sub : String()) + (wantSubs ? "&subs=1" : "") + "&acts=1&z=1&ttl=1&" + fmtParams())) {
    disconnect();
    return f;
  }
  pageConnUsed = true;
  const String hv = haveHeader(page, have, n, wantSubs, haveSub);
  stdHeaders(c, s);
  frameHeaders(c, etag, battery, rssi, wake, false);
  if (hv.length()) c->http.addHeader("X-Have", hv);
  f.http = b.http = c->http.GET();
  bool ok = f.http == 200;
  if (ok) {
    readFrameHead(c->http, f);
    if (onHead) onHead(f);
    b.pageSet = f.pageSet;
    f.result = NET_ERROR;  // bis die Zeile der angezeigten Seite gelesen ist
    MainPart mp;
    mp.f = &f;
    mp.page = f.page;
    mp.sub = f.sub;
    ok = readParts(c->http.getStreamPtr(), c->http.getSize(), b, f.page, &mp);
    if (!mp.done) Serial.println("[bild] Abruf mit Bild ohne die angezeigte Seite");
  } else if (f.http == 401) f.result = REVOKED;
  else if (f.http == 403) f.result = BLOCKED;
  else if (f.http > 0) {
    f.result = SERVER_ERROR;
    (void)c->http.getString();
  } else f.result = NET_ERROR;
  c->http.end();
  if (!ok) disconnect();
  b.broken = f.http == 200 && !ok;
  f.ms = b.ms = millis() - t0;
  Serial.printf("[zeit] Abruf mit Bild (Seite %d.%d und %d weitere): %lu ms (HTTP %d, %d neu, %d unverändert%s)\n", f.page, f.sub, b.stored + b.same,
                (unsigned long)f.ms, f.http, b.stored, b.same, b.broken ? ", abgebrochen" : "");
  return f;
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

Batch frames(const Settings &s, int skip, const String *have, int n, bool wantSubs, const String (*haveSub)[WIBO_SUB_MAX]) {
  if (!cache::ready()) return Batch();
  const bool reused = pageConn && pageConnUsed;
  Batch b = framesOnce(s, skip, have, n, wantSubs, haveSub);
  // wie bei frame(): eine inzwischen geschlossene Keep-Alive-Verbindung einmal neu aufbauen
  if (reused && b.http < 0) {
    Serial.println("[netz] Verbindung war geschlossen – neu verbinden");
    b = framesOnce(s, skip, have, n, wantSubs, haveSub);
  }
  return b;
}

Frame bundle(const Settings &s, int page, int sub, const String &etag, int battery, int rssi, const char *wake, const String *have, int n, bool wantSubs,
             const String (*haveSub)[WIBO_SUB_MAX], Batch &b, void (*onHead)(Frame &)) {
  if (!cache::ready() || grayMode()) {
    b = Batch();
    b.http = 404;
    return Frame();
  }
  const bool reused = pageConn && pageConnUsed;
  Frame f = bundleOnce(s, page, sub, etag, battery, rssi, wake, have, n, wantSubs, haveSub, b, onHead);
  if (reused && f.http < 0) {
    Serial.println("[netz] Verbindung war geschlossen – neu verbinden");
    f = bundleOnce(s, page, sub, etag, battery, rssi, wake, have, n, wantSubs, haveSub, b, onHead);
  }
  // Differenz der angezeigten Seite passte nicht (Prüfsumme): Kopie verwerfen, diese Seite einzeln voll holen
  if (f.enc == 3) {
    cache::drop(cache::key(f.page, f.sub));
    const int pg = f.page, sb = f.sub;
    Frame g = frameOnce(s, pg, sb, String(), battery, rssi, wake, true, false);
    g.headDone = f.headDone;
    if (g.enc == 0 || g.enc == 1) g.enc = 3;
    return g;
  }
  return f;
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

int act(const Settings &s, int page, const String &id, const String &nonce) {
  const int code = postJson(s, "/api/device/act", String("{\"page\":") + page + ",\"act\":" + q(id) + ",\"nonce\":" + q(nonce) + "}");
  Serial.printf("[aktion] Seite %d, %s: HTTP %d\n", page, id.c_str(), code);
  return code;
}

// ---------------------------------------------------------------- WLANs aus dem Spiel (ab 1.4.0)
namespace {
// JSON-Text ab Position i (direkt hinter dem öffnenden Anführungszeichen) bis zum schließenden lesen; \uXXXX → UTF-8
bool jText(const String &b, int &i, String &out) {
  out = "";
  while (i < (int)b.length()) {
    char c = b[i++];
    if (c == '"') return true;
    if (c != '\\') {
      out += c;
      continue;
    }
    if (i >= (int)b.length()) return false;
    c = b[i++];
    switch (c) {
      case 'n': out += '\n'; break;
      case 't': out += '\t'; break;
      case 'r': out += '\r'; break;
      case 'b': out += '\b'; break;
      case 'f': out += '\f'; break;
      case 'u': {
        if (i + 4 > (int)b.length()) return false;
        const uint32_t cp = strtoul(b.substring(i, i + 4).c_str(), nullptr, 16);
        i += 4;
        if (cp < 0x80) out += (char)cp;
        else if (cp < 0x800) {
          out += (char)(0xC0 | (cp >> 6));
          out += (char)(0x80 | (cp & 0x3F));
        } else {
          out += (char)(0xE0 | (cp >> 12));
          out += (char)(0x80 | ((cp >> 6) & 0x3F));
          out += (char)(0x80 | (cp & 0x3F));
        }
        break;
      }
      default: out += c;  // \" \\ \/
    }
  }
  return false;
}
// Wert eines Schlüssels in einem flachen JSON-Objekt (Text oder Zahl als Text); false = fehlt
bool jField(const String &obj, const char *key, String &out) {
  const String k = String("\"") + key + "\":";
  int i = obj.indexOf(k);
  if (i < 0) return false;
  i += k.length();
  while (i < (int)obj.length() && obj[i] == ' ') i++;
  if (i < (int)obj.length() && obj[i] == '"') {
    i++;
    return jText(obj, i, out);
  }
  int j = i;
  while (j < (int)obj.length() && (isDigit(obj[j]) || obj[j] == '-')) j++;
  out = obj.substring(i, j);
  return j > i;
}
// base64url → Bytes; Länge oder -1
int b64url(const String &in, uint8_t *out, size_t cap) {
  String t = in;
  t.replace('-', '+');
  t.replace('_', '/');
  while (t.length() % 4) t += '=';
  size_t n = 0;
  if (mbedtls_base64_decode(out, cap, &n, (const uint8_t *)t.c_str(), t.length()) != 0) return -1;
  return (int)n;
}
// Passwort entschlüsseln: AES-256-GCM, Schlüssel HMAC-SHA-256(Lese-Schlüssel, "wibo-wifi-wire-v1"), Zusatzdaten = Auftrags-ID
bool openPass(const Settings &s, const String &id, const String &iv64, const String &ct64, const String &tag64, String &pass) {
  uint8_t key[32], iv[16], tag[16], ct[96], pt[97];
  const char *label = "wibo-wifi-wire-v1";
  if (mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), (const uint8_t *)s.key.c_str(), s.key.length(), (const uint8_t *)label,
                      strlen(label), key) != 0)
    return false;
  const int nIv = b64url(iv64, iv, sizeof(iv)), nTag = b64url(tag64, tag, sizeof(tag));
  const int nCt = ct64.length() ? b64url(ct64, ct, sizeof(ct)) : 0;
  if (nIv != 12 || nTag != 16 || nCt < 0 || nCt > 63) return false;
  mbedtls_gcm_context g;
  mbedtls_gcm_init(&g);
  const bool ok = mbedtls_gcm_setkey(&g, MBEDTLS_CIPHER_ID_AES, key, 256) == 0 &&
                  mbedtls_gcm_auth_decrypt(&g, nCt, iv, nIv, (const uint8_t *)id.c_str(), id.length(), tag, nTag, ct, pt) == 0;
  mbedtls_gcm_free(&g);
  memset(key, 0, sizeof(key));
  if (ok) {
    pt[nCt] = 0;
    pass = String((const char *)pt);
  }
  memset(pt, 0, sizeof(pt));
  return ok;
}
}  // namespace

int wifiFetch(const Settings &s, WifiOp *ops, int max) {
  if (!s.server.startsWith("https://")) {
    Serial.println("[wlan] Aufträge aus dem Spiel nur über HTTPS - übersprungen");
    return -2;
  }
  auto *c = new Conn();
  int n = -1;
  if (c->open(s.server + "/api/device/wifi")) {
    c->http.addHeader("Authorization", "Bearer " + s.key);
    c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
    const int code = c->http.GET();
    if (code == 200) {
      const String b = c->http.getString();
      n = 0;
      // Objekte des Felds „ops“ nacheinander (flach, ohne verschachtelte Objekte); Texte dürfen Klammern enthalten
      int i = b.indexOf("\"ops\"");
      while (i >= 0 && n < max) {
        int a = -1, e = -1, depth = 0;
        bool str = false, esc = false;
        for (int j = i; j < (int)b.length(); j++) {
          const char ch = b[j];
          if (str) {
            if (esc) esc = false;
            else if (ch == '\\') esc = true;
            else if (ch == '"') str = false;
            continue;
          }
          if (ch == '"') str = true;
          else if (ch == '{') {
            if (depth++ == 0) a = j;
          } else if (ch == '}' && depth > 0 && --depth == 0) {
            e = j;
            break;
          } else if (ch == ']' && depth == 0) break;
        }
        if (a < 0 || e < 0) break;
        const String obj = b.substring(a, e + 1);
        i = e + 1;
        WifiOp &o = ops[n];
        o = WifiOp();
        String prio, iv, ct, tag;
        if (!jField(obj, "id", o.id) || !jField(obj, "op", o.op) || !jField(obj, "ssid", o.ssid)) continue;
        if (jField(obj, "prio", prio)) o.prio = prio.toInt();
        if (o.op == "add") {
          jField(obj, "ct", ct);
          o.ok = jField(obj, "iv", iv) && jField(obj, "tag", tag) && openPass(s, o.id, iv, ct, tag, o.pass);
        }
        if (o.ssid.length() == 0 || o.ssid.length() > 32 || o.id.length() > 24) continue;
        n++;
      }
    } else Serial.printf("[wlan] Aufträge aus dem Spiel: HTTP %d\n", code);
    c->http.end();
  }
  delete c;
  return n;
}

bool wifiAck(const Settings &s, const String &json) {
  const int code = postJson(s, "/api/device/wifi/ack", json);
  Serial.printf("[wlan] Rückmeldung an den Server: HTTP %d\n", code);
  return code == 200;
}

bool ota(const Settings &s, const String &expectVersion, OtaError *err) {
  auto *c = new Conn();
  bool ok = false;
  OtaError e;
  e.code = OTA_CONNECT;
  if (c->open(s.server + "/api/device/firmware")) {
    c->http.collectHeaders(kHeaders, sizeof(kHeaders) / sizeof(kHeaders[0]));
    c->http.addHeader("Authorization", "Bearer " + s.key);
    c->http.addHeader("X-Firmware", WIBO_FW_VERSION);
    int code = c->http.GET();
    const String ver = c->http.header("X-Firmware-Version");
    String want = c->http.header("X-Firmware-Sha256");
    want.toLowerCase();
    const int len = c->http.getSize();
    e.http = (int16_t)constrain(code, -99, 999);
    if (code != 200) e.code = OTA_HTTP;
    else if (ver != expectVersion || want.length() != 64 || len <= 0 || cmpVersion(ver, WIBO_FW_VERSION) <= 0) e.code = OTA_ANSWER;
    else if (!Update.begin(len, U_FLASH)) {
      e.code = OTA_BEGIN;
      e.err = Update.getError();
    } else {
      mbedtls_sha256_context sha;
      mbedtls_sha256_init(&sha);
      mbedtls_sha256_starts(&sha, 0);
      WiFiClient *st = c->http.getStreamPtr();
      static uint8_t buf[1024];
      int left = len;
      uint32_t last = millis();
      bool streamOk = true, writeOk = true;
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
        if (Update.write(buf, k) != k) { writeOk = false; break; }
        left -= k;
        last = millis();
      }
      uint8_t digest[32];
      mbedtls_sha256_finish(&sha, digest);
      mbedtls_sha256_free(&sha);
      char hex[65];
      for (int i = 0; i < 32; i++) sprintf(hex + 2 * i, "%02x", digest[i]);
      if (!writeOk) { e.code = OTA_WRITE; e.err = Update.getError(); }
      else if (!streamOk) e.code = OTA_STREAM;
      else if (want != hex) e.code = OTA_SHA;
      else if (!Update.end(true)) { e.code = OTA_END; e.err = Update.getError(); }
      else {
        ok = true;
        e.code = OTA_OK;
        rollback::armed(expectVersion);  // die neue Firmware muss sich bewähren, sonst zurück auf diese Partition
      }
      if (!ok) {
        Serial.printf("[ota] Übertragung, Prüfsumme oder Abschluss fehlerhaft (Grund %u, Fehler %d) – verworfen\n", e.code, e.err);
        Update.abort();
      }
    }
    if (e.code == OTA_HTTP || e.code == OTA_ANSWER || e.code == OTA_BEGIN) Serial.printf("[ota] nicht möglich (Grund %u, HTTP %d, Version %s)\n", e.code, code, ver.c_str());
    c->http.end();
  }
  delete c;
  if (err) *err = e;
  return ok;
}
}  // namespace api
