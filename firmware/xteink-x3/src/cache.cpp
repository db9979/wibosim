#include "cache.h"

#include <LittleFS.h>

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

// nur vorhandene Dateien anfassen: sonst meldet das Dateisystem jedes Mal einen Fehler im Protokoll
void rm(const String &p) {
  if (LittleFS.exists(p)) LittleFS.remove(p);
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
  if (!LittleFS.exists(path(page))) return false;
  File f = LittleFS.open(path(page), "r");
  if (!f) return false;
  const bool ok = readHead(f, m);
  f.close();
  return ok;
}

uint8_t *load(int page, Meta *mo) {
  if (!valid(page)) return nullptr;
  if (!LittleFS.exists(path(page))) return nullptr;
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
  if (!mounted || !LittleFS.exists(kSet)) return "";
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
}  // namespace cache
