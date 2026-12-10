#include "cache.h"

#include <LittleFS.h>
#include <esp_rom_crc.h>
#include <sys/stat.h>

#include "config.h"
#include "hw.h"

namespace cache {
namespace {
constexpr uint32_t kMagic1 = 0x57424331;  // „WBC1“ (1.2.0–1.3.1: Kopf ohne Seite/Auswahl, keine Prüfsumme)
constexpr uint32_t kMagic2 = 0x57424332;  // „WBC2“ (ab 1.3.2)
// Kopf bis 1.3.1 (Aufbau wie damals: Magic + ETag + Seiten-Kennung + Ausrichtung, auf 72 Byte aufgefüllt)
struct HeadV1 {
  uint32_t magic;
  char etag[48];
  char id[16];
  uint8_t orient;
};
static_assert(sizeof(HeadV1) == 72, "Kopf 1.3.1");
// ab 1.3.2: dazu Seitennummer und Kennung der Seitenauswahl; nach dem Bild 4 Byte CRC-32 des Bilds
struct HeadV2 {
  uint32_t magic;
  uint16_t page;
  uint16_t res;
  char etag[48];
  char id[16];
  char set[12];
  uint8_t orient;
  uint8_t pad[3];
};
constexpr size_t kSizeV1 = sizeof(HeadV1) + EPD_PLANE;
constexpr size_t kSizeV2 = sizeof(HeadV2) + EPD_PLANE + 4;
bool mounted = false;
String curSet;          // Kennung der Seitenauswahl (aus /set.txt, im RAM gehalten)
bool curSetRead = false;

String path(int k) {
  const int sub = subOf(k);
  return sub ? String("/p") + pageOf(k) + "s" + sub + ".bin" : String("/p") + pageOf(k) + ".bin";
}
const char *kTmp = "/tmp.bin";
const char *kSet = "/set.txt";
const char *kShown = "/shown.bin";
constexpr uint32_t kShownMagic = 0x57425331;  // „WBS1“

bool valid(int k) { return mounted && pageOf(k) >= 1 && pageOf(k) <= WIBO_CACHE_MAX_PAGES && subOf(k) >= 0 && subOf(k) <= WIBO_SUB_MAX; }

uint32_t crc(uint32_t c, const uint8_t *d, size_t n) { return esp_rom_crc32_le(c, d, n); }

// Kopf lesen und prüfen; v2 = Datei mit Prüfsumme (dann steht sie am Ende)
bool readHead(File &f, int page, Meta &m, bool &v2) {
  const size_t size = f.size();
  m = Meta();
  if (size == kSizeV2) {
    HeadV2 h;
    if (f.read((uint8_t *)&h, sizeof(h)) != sizeof(h) || h.magic != kMagic2 || h.page != page) return false;
    memcpy(m.etag, h.etag, sizeof(m.etag));
    memcpy(m.id, h.id, sizeof(m.id));
    memcpy(m.set, h.set, sizeof(m.set));
    m.orient = h.orient;
    m.subs = (uint8_t)min<int>(h.res & 0xFF, WIBO_SUB_MAX);
    v2 = true;
  } else if (size == kSizeV1 && subOf(page) == 0) {
    HeadV1 h;
    if (f.read((uint8_t *)&h, sizeof(h)) != sizeof(h) || h.magic != kMagic1) return false;
    memcpy(m.etag, h.etag, sizeof(m.etag));
    memcpy(m.id, h.id, sizeof(m.id));
    m.orient = h.orient;
    v2 = false;
  } else return false;
  m.etag[sizeof(m.etag) - 1] = 0;
  m.id[sizeof(m.id) - 1] = 0;
  m.set[sizeof(m.set) - 1] = 0;
  // gehört zu einer anderen Seitenauswahl? (beide bekannt und verschieden)
  if (m.set[0] && setKey().length() && setKey() != m.set) return false;
  return true;
}

HeadV2 headOf(int page, const Meta &m) {
  HeadV2 h;
  memset(&h, 0, sizeof(h));
  h.magic = kMagic2;
  h.page = (uint16_t)page;
  strlcpy(h.etag, m.etag, sizeof(h.etag));
  strlcpy(h.id, m.id, sizeof(h.id));
  strlcpy(h.set, m.set, sizeof(h.set));
  h.orient = m.orient;
  h.res = m.subs;
  return h;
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

// Hilfsdatei an die Stelle der Seite: rename() ersetzt bei LittleFS atomar (alte Kopie bleibt bis zuletzt gültig);
// nur falls das scheitert, erst löschen
bool commit(const char *from, const String &to) {
  if (LittleFS.rename(from, to)) return true;
  rm(to);
  return LittleFS.rename(from, to);
}
}  // namespace

bool begin() {
  if (mounted) return true;
#if WIBO_PAGE_CACHE
  const uint32_t t0 = millis();
  // Datenpartition „spiffs“ (Standard-Partitionstabelle); beim ersten Start formatieren (dauert einige Sekunden)
  mounted = LittleFS.begin(true, "/littlefs", 4, "spiffs");
  if (mounted) {
    rm(kTmp);  // Rest eines abgebrochenen Schreibvorgangs (Stromausfall)
    Serial.printf("[speicher] Seiten-Zwischenspeicher bereit (%u von %u KB belegt, %lu ms)\n", (unsigned)(LittleFS.usedBytes() / 1024),
                  (unsigned)(LittleFS.totalBytes() / 1024), (unsigned long)(millis() - t0));
  } else Serial.println("[speicher] Flash-Zwischenspeicher nicht verfügbar – Seiten kommen über das WLAN");
#endif
  return mounted;
}

bool ready() { return mounted; }

bool meta(int page, Meta &m) {
  if (!valid(page)) return false;
  if (!has(path(page))) return false;
  File f = LittleFS.open(path(page), "r");
  if (!f) return false;
  bool v2 = false;
  const bool ok = readHead(f, page, m, v2);
  f.close();
  return ok;
}

uint8_t *load(int page, Meta *mo) {
  if (!valid(page)) return nullptr;
  if (!has(path(page))) return nullptr;
  File f = LittleFS.open(path(page), "r");
  if (!f) return nullptr;
  Meta m;
  bool v2 = false, broken = false;
  uint8_t *plane = nullptr;
  if (readHead(f, page, m, v2) && (plane = (uint8_t *)malloc(EPD_PLANE))) {
    uint32_t want = 0;
    if (f.read(plane, EPD_PLANE) != EPD_PLANE) broken = true;
    else if (v2 && (f.read((uint8_t *)&want, 4) != 4 || want != crc(0, plane, EPD_PLANE))) broken = true;
    if (broken) {
      free(plane);
      plane = nullptr;
    } else if (mo) *mo = m;
  }
  f.close();
  if (broken) {
    Serial.printf("[speicher] Seite %d.%d beschädigt (Länge/Prüfsumme) – verworfen\n", pageOf(page), subOf(page));
    rm(path(page));
  }
  return plane;
}

bool store(int page, const Meta &m, WiFiClient *s, uint32_t timeoutMs) {
  if (!valid(page)) return false;
  File f = LittleFS.open(kTmp, "w");
  if (!f) return false;
  const HeadV2 h = headOf(page, m);
  bool ok = f.write((const uint8_t *)&h, sizeof(h)) == sizeof(h);
  static uint8_t buf[1024];
  size_t n = EPD_PLANE;
  uint32_t last = millis(), c = 0;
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
    c = crc(c, buf, k);
    if (f.write(buf, k) != k) { ok = false; break; }
    n -= k;
    last = millis();
    hw::poll();
  }
  if (ok) ok = f.write((const uint8_t *)&c, 4) == 4;
  f.close();
  if (ok) ok = commit(kTmp, path(page));
  else rm(kTmp);
  if (!ok) Serial.printf("[speicher] Seite %d.%d nicht gespeichert\n", pageOf(page), subOf(page));
  return ok;
}

bool storePlane(int page, const Meta &m, const uint8_t *plane) {
  if (!valid(page) || !plane) return false;
  File f = LittleFS.open(kTmp, "w");
  if (!f) return false;
  const HeadV2 h = headOf(page, m);
  const uint32_t c = crc(0, plane, EPD_PLANE);
  bool ok = f.write((const uint8_t *)&h, sizeof(h)) == sizeof(h) && f.write(plane, EPD_PLANE) == EPD_PLANE && f.write((const uint8_t *)&c, 4) == 4;
  f.close();
  if (ok) ok = commit(kTmp, path(page));
  else rm(kTmp);
  return ok;
}

void drop(int page) {
  if (mounted && valid(page)) rm(path(page));
}

void wipe(int keep) {
  if (!mounted) return;
  for (int p = 1; p <= WIBO_CACHE_MAX_PAGES; p++)
    for (int k = 0; k <= WIBO_SUB_MAX; k++)
      if (key(p, k) != keep) rm(path(key(p, k)));
  rm(kTmp);
  Serial.println(keep ? "[speicher] Zwischenspeicher geleert (bis auf die gerade geholte Seite)" : "[speicher] Zwischenspeicher geleert");
}

int count(int pages) {
  int n = 0;
  Meta m;
  for (int p = 1; p <= min(pages, WIBO_CACHE_MAX_PAGES); p++) n += meta(p, m) ? 1 : 0;
  return n;
}

String setKey() {
  if (!mounted) return "";
  if (!curSetRead) {
    curSetRead = true;
    curSet = "";
    if (has(kSet)) {
      File f = LittleFS.open(kSet, "r");
      if (f) {
        curSet = f.readString();
        f.close();
        curSet.trim();
      }
    }
  }
  return curSet;
}

void setKey(const String &key) {
  if (!mounted || setKey() == key) return;  // unverändert: nichts schreiben (Flash schonen)
  File f = LittleFS.open(kSet, "w");
  if (!f) return;
  f.print(key);
  f.close();
  curSet = key;
}

void trim(int pages) {
  if (!mounted) return;
  for (int p = max(1, pages + 1); p <= WIBO_CACHE_MAX_PAGES; p++)
    for (int k = 0; k <= WIBO_SUB_MAX; k++) rm(path(key(p, k)));
}

void trimSubs(int page, int n) {
  if (!mounted || page < 1 || page > WIBO_CACHE_MAX_PAGES) return;
  for (int k = max(1, n + 1); k <= WIBO_SUB_MAX; k++) rm(path(key(page, k)));
}

int countSubs(int pages) {
  int n = 0;
  Meta m;
  for (int p = 1; p <= min(pages, WIBO_CACHE_MAX_PAGES); p++)
    for (int k = 1; k <= WIBO_SUB_MAX; k++) n += meta(key(p, k), m) ? 1 : 0;
  return n;
}

size_t freeBytes() { return mounted && LittleFS.totalBytes() > LittleFS.usedBytes() ? LittleFS.totalBytes() - LittleFS.usedBytes() : 0; }
bool storeShown(const uint8_t *plane, uint8_t orient) {
  if (!mounted || !plane) return false;
  File f = LittleFS.open(kTmp, "w");
  if (!f) return false;
  const uint32_t head[2] = {kShownMagic, orient};
  bool ok = f.write((const uint8_t *)head, sizeof(head)) == sizeof(head) && f.write(plane, EPD_PLANE) == EPD_PLANE;
  f.close();
  if (ok) ok = commit(kTmp, kShown);
  else rm(kTmp);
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

uint8_t *loadShown(uint8_t orient) {
  if (!mounted || !has(kShown)) return nullptr;
  File f = LittleFS.open(kShown, "r");
  if (!f) return nullptr;
  uint32_t head[2];
  uint8_t *plane = nullptr;
  if (f.size() == sizeof(head) + EPD_PLANE && f.read((uint8_t *)head, sizeof(head)) == sizeof(head) && head[0] == kShownMagic && head[1] == orient &&
      (plane = (uint8_t *)malloc(EPD_PLANE)) && f.read(plane, EPD_PLANE) != EPD_PLANE) {
    free(plane);
    plane = nullptr;
  }
  f.close();
  return plane;
}

void dropShown() {
  if (mounted) rm(kShown);
}

size_t usedBytes() { return mounted ? LittleFS.usedBytes() : 0; }
size_t totalBytes() { return mounted ? LittleFS.totalBytes() : 0; }
}  // namespace cache
