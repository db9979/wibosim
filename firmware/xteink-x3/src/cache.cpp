#include "cache.h"

#include <LittleFS.h>
#include <sys/stat.h>

#include "config.h"
#include "hw.h"

namespace cache {
namespace {
constexpr uint32_t kMagic = 0x57424331;  // „WBC1“
struct Head {
  uint32_t magic;
  Meta m;
};
bool mounted = false;

String path(int page) { return String("/p") + page + ".bin"; }
const char *kTmp = "/tmp.bin";
const char *kSet = "/set.txt";
const char *kShown = "/shown.bin";
constexpr uint32_t kShownMagic = 0x57425331;  // „WBS1“

bool valid(int page) { return mounted && page >= 1 && page <= WIBO_CACHE_MAX_PAGES; }

bool readHead(File &f, Meta &m) {
  Head h;
  if (f.size() != sizeof(Head) + EPD_PLANE) return false;
  if (f.read((uint8_t *)&h, sizeof(h)) != sizeof(h) || h.magic != kMagic) return false;
  h.m.etag[sizeof(h.m.etag) - 1] = 0;
  h.m.id[sizeof(h.m.id) - 1] = 0;
  m = h.m;
  return true;
}

// Gibt es die Datei? Über stat() statt LittleFS.exists(): exists() öffnet die Datei intern und schreibt bei fehlenden Dateien
// „[E][vfs_api.cpp] open(): … does not exist, no permits for creation“ ins Protokoll (ab 1.3.1 behoben)
bool has(const String &p) {
  struct stat st;
  return stat((String("/littlefs") + p).c_str(), &st) == 0;
}
bool has(const char *p) { return has(String(p)); }

// nur vorhandene Dateien anfassen: sonst meldet das Dateisystem jedes Mal einen Fehler im Protokoll
void rm(const String &p) {
  if (has(p)) LittleFS.remove(p);
}

bool commit(int page) {
  rm(path(page));
  return LittleFS.rename(kTmp, path(page));
}
}  // namespace

bool begin() {
  if (mounted) return true;
#if WIBO_PAGE_CACHE
  const uint32_t t0 = millis();
  // Datenpartition „spiffs“ (Standard-Partitionstabelle); beim ersten Start formatieren (dauert einige Sekunden)
  mounted = LittleFS.begin(true, "/littlefs", 4, "spiffs");
  if (mounted) Serial.printf("[speicher] Seiten-Zwischenspeicher bereit (%u von %u KB belegt, %lu ms)\n", (unsigned)(LittleFS.usedBytes() / 1024),
                             (unsigned)(LittleFS.totalBytes() / 1024), (unsigned long)(millis() - t0));
  else Serial.println("[speicher] Flash-Zwischenspeicher nicht verfügbar – Seiten kommen über das WLAN");
#endif
  return mounted;
}

bool ready() { return mounted; }

bool meta(int page, Meta &m) {
  if (!valid(page)) return false;
  if (!has(path(page))) return false;
  File f = LittleFS.open(path(page), "r");
  if (!f) return false;
  const bool ok = readHead(f, m);
  f.close();
  return ok;
}

uint8_t *load(int page, Meta *mo) {
  if (!valid(page)) return nullptr;
  if (!has(path(page))) return nullptr;
  File f = LittleFS.open(path(page), "r");
  if (!f) return nullptr;
  Meta m;
  uint8_t *plane = nullptr;
  if (readHead(f, m) && (plane = (uint8_t *)malloc(EPD_PLANE))) {
    if (f.read(plane, EPD_PLANE) != EPD_PLANE) {
      free(plane);
      plane = nullptr;
    } else if (mo) *mo = m;
  }
  f.close();
  return plane;
}

bool store(int page, const Meta &m, WiFiClient *s, uint32_t timeoutMs) {
  if (!valid(page)) return false;
  File f = LittleFS.open(kTmp, "w");
  if (!f) return false;
  Head h{kMagic, m};
  bool ok = f.write((const uint8_t *)&h, sizeof(h)) == sizeof(h);
  static uint8_t buf[1024];
  size_t n = EPD_PLANE;
  uint32_t last = millis();
  while (ok && n) {
    const size_t avail = s->available();
    if (!avail) {
      if (!s->connected() || millis() - last > timeoutMs) { ok = false; break; }
      hw::poll();
      delay(2);
      continue;
    }
    const size_t k = s->read(buf, min(min(avail, sizeof(buf)), n));
    if (!k) continue;
    if (f.write(buf, k) != k) { ok = false; break; }
    n -= k;
    last = millis();
    hw::poll();
  }
  f.close();
  if (ok) ok = commit(page);
  else rm(kTmp);
  if (!ok) Serial.printf("[speicher] Seite %d nicht gespeichert\n", page);
  return ok;
}

bool storePlane(int page, const Meta &m, const uint8_t *plane) {
  if (!valid(page) || !plane) return false;
  File f = LittleFS.open(kTmp, "w");
  if (!f) return false;
  Head h{kMagic, m};
  bool ok = f.write((const uint8_t *)&h, sizeof(h)) == sizeof(h) && f.write(plane, EPD_PLANE) == EPD_PLANE;
  f.close();
  if (ok) ok = commit(page);
  else rm(kTmp);
  return ok;
}

void wipe() {
  if (!mounted) return;
  for (int p = 1; p <= WIBO_CACHE_MAX_PAGES; p++) rm(path(p));
  rm(kTmp);
  Serial.println("[speicher] Zwischenspeicher geleert");
}

String setKey() {
  if (!mounted || !has(kSet)) return "";
  File f = LittleFS.open(kSet, "r");
  if (!f) return "";
  String k = f.readString();
  f.close();
  k.trim();
  return k;
}

void setKey(const String &key) {
  if (!mounted || setKey() == key) return;
  File f = LittleFS.open(kSet, "w");
  if (!f) return;
  f.print(key);
  f.close();
}

void trim(int pages) {
  if (!mounted) return;
  for (int p = max(1, pages + 1); p <= WIBO_CACHE_MAX_PAGES; p++) rm(path(p));
}
bool storeShown(const uint8_t *plane, uint8_t orient) {
  if (!mounted || !plane) return false;
  File f = LittleFS.open(kTmp, "w");
  if (!f) return false;
  const uint32_t head[2] = {kShownMagic, orient};
  bool ok = f.write((const uint8_t *)head, sizeof(head)) == sizeof(head) && f.write(plane, EPD_PLANE) == EPD_PLANE;
  f.close();
  if (ok) {
    rm(kShown);
    ok = LittleFS.rename(kTmp, kShown);
  } else rm(kTmp);
  return ok;
}

bool diffShown(const uint8_t *plane, uint8_t orient, epd::Rect &r) {
  r = epd::Rect();
  if (!mounted || !plane || !has(kShown)) return false;
  File f = LittleFS.open(kShown, "r");
  if (!f) return false;
  uint32_t head[2];
  bool ok = f.size() == sizeof(head) + EPD_PLANE && f.read((uint8_t *)head, sizeof(head)) == sizeof(head) && head[0] == kShownMagic && head[1] == orient;
  // Zeile für Zeile vergleichen (8 Zeilen je Lesezugriff, kein zweiter Bildpuffer nötig)
  static uint8_t buf[EPD_ROW * 8];
  int minX = EPD_ROW, maxX = -1, minY = EPD_H, maxY = -1;
  for (int y = 0; ok && y < EPD_H; y += 8) {
    const int rows = min(8, EPD_H - y);
    if (f.read(buf, (size_t)rows * EPD_ROW) != (size_t)rows * EPD_ROW) { ok = false; break; }
    for (int k = 0; k < rows; k++) {
      const uint8_t *a = buf + k * EPD_ROW, *b = plane + (size_t)(y + k) * EPD_ROW;
      if (!memcmp(a, b, EPD_ROW)) continue;
      int x0 = 0, x1 = EPD_ROW - 1;
      while (a[x0] == b[x0]) x0++;
      while (a[x1] == b[x1]) x1--;
      minX = min(minX, x0); maxX = max(maxX, x1);
      minY = min(minY, y + k); maxY = max(maxY, y + k);
    }
  }
  f.close();
  if (!ok) return false;
  if (maxY >= 0) { r.x0 = minX; r.x1 = maxX; r.y0 = minY; r.y1 = maxY; }
  return true;
}

void dropShown() {
  if (mounted) rm(kShown);
}

size_t usedBytes() { return mounted ? LittleFS.usedBytes() : 0; }
size_t totalBytes() { return mounted ? LittleFS.totalBytes() : 0; }
}  // namespace cache
