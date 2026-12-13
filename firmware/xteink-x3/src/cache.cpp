#include "cache.h"

#include <LittleFS.h>
#include <SD.h>
#include <SPI.h>
#include <esp_rom_crc.h>
#include <sys/stat.h>

#include "codec.h"
#include "config.h"
#include "hw.h"

namespace cache {
namespace {
constexpr uint32_t kMagic1 = 0x57424331;  // „WBC1“ (1.2.0–1.3.1: Kopf ohne Seite/Auswahl, keine Prüfsumme)
constexpr uint32_t kMagic2 = 0x57424332;  // „WBC2“ (ab 1.3.2)
constexpr uint32_t kMagic3 = 0x57424333;  // „WBC3“ (ab 1.8.0: gepackt)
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
// ab 1.8.0: wie V2, dazu Art (0 roh, 1 PackBits), Uhrzeit des Servers, Länge der Daten und CRC-32 des entpackten Bilds
// (die Prüfsumme steht im Kopf: geschrieben wird in zwei Durchgängen – erst zählen, dann schreiben, kein Zurückspulen)
struct HeadV3 {
  uint32_t magic;
  uint16_t page;
  uint8_t subs;
  uint8_t enc;
  char etag[48];
  char id[16];
  char set[12];
  uint8_t orient;
  uint8_t pad[3];
  uint32_t at;
  uint32_t clen;
  uint32_t crc;
};
static_assert(sizeof(HeadV3) == 100, "Kopf 1.8.0");
constexpr size_t kSizeV1 = sizeof(HeadV1) + EPD_PLANE;
constexpr size_t kSizeV2 = sizeof(HeadV2) + EPD_PLANE + 4;
constexpr size_t kPackRows = 8;                    // je Stück 8 Zeilen packen (≈ 800 Byte Puffer)
constexpr int kKeys = WIBO_CACHE_MAX_PAGES * (WIBO_SUB_MAX + 1);
bool mounted = false;
String curSet;          // Kennung der Seitenauswahl (aus /set.txt, im RAM gehalten)
bool curSetRead = false;
int32_t epochOff = 0;
bool epochOk = false;
uint32_t lastLen = 0, lastMs = 0;

// Ablage: LittleFS im Flash oder FAT auf der SD-Karte (gleiche Dateien, auf der Karte im Ordner WIBO_SD_DIR)
struct Store {
  fs::FS *fs;
  const char *mp;   // Einhängepunkt im VFS (für stat())
  const char *dir;  // Ordner der Dateien ("" = Wurzel)
  uint8_t where;
};
Store flashS{&LittleFS, "/littlefs", "", 0};
Store sdS{&SD, "/sd", WIBO_SD_DIR, 1};

String path(const Store &st, int k) {
  const int sub = subOf(k);
  return String(st.dir) + (sub ? String("/p") + pageOf(k) + "s" + sub + ".bin" : String("/p") + pageOf(k) + ".bin");
}
String tmpPath(const Store &st) { return String(st.dir) + "/tmp.bin"; }
const char *kSet = "/set.txt";
const char *kShown = "/shown.bin";
const char *kSdSeen = "/sd.txt";  // ab 1.8.0: die SD-Karte wurde schon einmal als Zwischenspeicher genutzt
constexpr uint32_t kShownMagic = 0x57425331;  // „WBS1“

bool valid(int k) { return mounted && pageOf(k) >= 1 && pageOf(k) <= WIBO_CACHE_MAX_PAGES && subOf(k) >= 0 && subOf(k) <= WIBO_SUB_MAX; }
int slot(int k) { return (pageOf(k) - 1) * (WIBO_SUB_MAX + 1) + subOf(k); }

uint32_t crc(uint32_t c, const uint8_t *d, size_t n) { return esp_rom_crc32_le(c, d, n); }

// Gibt es die Datei? Über stat() statt exists(): exists() öffnet die Datei intern und schreibt bei fehlenden Dateien
// „[E][vfs_api.cpp] open(): … does not exist, no permits for creation“ ins Protokoll (ab 1.3.1 behoben)
bool has(const Store &st, const String &p) {
  struct stat s;
  return stat((String(st.mp) + p).c_str(), &s) == 0;
}
// nur vorhandene Dateien anfassen: sonst meldet das Dateisystem jedes Mal einen Fehler im Protokoll
void rm(const Store &st, const String &p) {
  if (has(st, p)) st.fs->remove(p);
}
// Hilfsdatei an die Stelle der Seite: rename() ersetzt bei LittleFS atomar (alte Kopie bleibt bis zuletzt gültig); FAT kann das
// nicht – dort (und falls es scheitert) erst löschen. Eine dabei verlorene Kopie ist nur ein Zwischenspeicher.
bool commit(const Store &st, const String &from, const String &to) {
  if (st.fs->rename(from, to)) return true;
  rm(st, to);
  return st.fs->rename(from, to);
}

// ---------------------------------------------------------------- SD-Karte (ab 1.8.0)
// Index im RTC-Speicher: welche Schlüssel auf der Karte liegen (gilt, solange known gesetzt ist; nach einem Neustart einmal
// aus dem Ordner gelesen). fails/pause: nach WIBO_SD_FAIL_MAX misslungenen Versuchen WIBO_SD_PAUSE Aufwachen lang nicht.
constexpr uint32_t kIdxMagic = 0x57425344;  // „WBSD“
RTC_DATA_ATTR uint32_t rtcIdxMagic = 0;
RTC_DATA_ATTR uint8_t rtcSdBits[(kKeys + 7) / 8];
RTC_DATA_ATTR bool rtcSdKnown = false;
RTC_DATA_ATTR uint8_t rtcSdFails = 0;
RTC_DATA_ATTR uint8_t rtcSdPause = 0;
RTC_DATA_ATTR int8_t rtcTrimmed = -1;  // trim() schon für diese Seitenzahl gelaufen (spart je Durchgang bis zu 120 Dateiabfragen)
bool sdUp = false, sdTried = false, sdSeen = false;
uint32_t sdMs = 0;

bool sdBuilt() { return WIBO_SD && WIBO_PIN_SD_CS >= 0; }
bool sdBit(int k) { return valid(k) && rtcSdKnown && (rtcSdBits[slot(k) / 8] & (1 << (slot(k) % 8))); }
void sdSetBit(int k, bool on) {
  if (!valid(k)) return;
  if (on) rtcSdBits[slot(k) / 8] |= (uint8_t)(1 << (slot(k) % 8));
  else rtcSdBits[slot(k) / 8] &= (uint8_t)~(1 << (slot(k) % 8));
}
// Schlüssel aus einem Dateinamen „p3.bin“ bzw. „p3s2.bin“ (0 = keiner)
int keyOfName(const char *n) {
  const char *b = strrchr(n, '/');
  b = b ? b + 1 : n;
  int p = 0, s = 0;
  char tail[8] = {0};
  if (sscanf(b, "p%ds%d%7s", &p, &s, tail) == 3 && !strcmp(tail, ".bin")) return key(p, s);
  s = 0;
  if (sscanf(b, "p%d%7s", &p, tail) == 2 && !strcmp(tail, ".bin")) return key(p, 0);
  return 0;
}
// Ordner lesen und den Index aufbauen; fremde und liegengebliebene Dateien (Hilfsdatei) im eigenen Ordner löschen
void sdScan() {
  memset(rtcSdBits, 0, sizeof(rtcSdBits));
  File d = SD.open(WIBO_SD_DIR);
  if (!d || !d.isDirectory()) return;
  String drop[kKeys + 4];
  int nd = 0;
  for (File f = d.openNextFile(); f; f = d.openNextFile()) {
    const String n = f.name();
    const bool dir = f.isDirectory();
    f.close();
    if (dir) continue;
    const int k = keyOfName(n.c_str());
    const String full = String(WIBO_SD_DIR) + "/" + (n.lastIndexOf('/') >= 0 ? n.substring(n.lastIndexOf('/') + 1) : n);
    if ((!k || !valid(k)) && nd < kKeys + 4) drop[nd++] = full;
    else if (k) sdSetBit(k, true);
  }
  d.close();
  for (int i = 0; i < nd; i++) SD.remove(drop[i]);
  rtcSdKnown = true;
}
// Karte einbinden (höchstens einmal je Aufwachen versuchen); false = nicht nutzbar
bool sdMount() {
  if (sdUp) return true;
  if (!sdBuilt() || !mounted || sdTried || rtcSdPause) return false;
  sdTried = true;
  const uint32_t t0 = millis();
  bool ok = SD.begin((uint8_t)WIBO_PIN_SD_CS, SPI, WIBO_SD_HZ, "/sd", 3, false);  // nie formatieren: die Karte gehört dem Menschen
  if (ok && SD.cardType() == CARD_NONE) {
    SD.end();
    ok = false;
  }
  if (ok && !SD.exists(WIBO_SD_DIR) && !SD.mkdir(WIBO_SD_DIR)) {
    SD.end();
    ok = false;
  }
  sdMs = millis() - t0;
  if (!ok) {
    pinMode(WIBO_PIN_SD_CS, OUTPUT);
    digitalWrite(WIBO_PIN_SD_CS, HIGH);  // Karte sicher abgewählt lassen (der Bus gehört wieder dem Display)
    if (++rtcSdFails >= WIBO_SD_FAIL_MAX) {
      rtcSdFails = 0;
      rtcSdPause = WIBO_SD_PAUSE;
      if (sdSeen) {
        LittleFS.remove(kSdSeen);  // Karte offenbar entfernt: Kopien dort nicht mehr suchen
        sdSeen = false;
      }
      rtcSdKnown = false;
    }
    Serial.printf("[sd] SD-Karte nicht nutzbar (%lu ms) – Zwischenspeicher nur im Flash\n", (unsigned long)sdMs);
    return false;
  }
  rtcSdFails = 0;
  sdUp = true;
  if (!sdSeen) {
    File f = LittleFS.open(kSdSeen, "w");
    if (f) {
      f.print("1");
      f.close();
    }
    sdSeen = true;
  }
  if (!rtcSdKnown) sdScan();
  rm(sdS, tmpPath(sdS));
  Serial.printf("[sd] SD-Karte bereit (%lu ms, %d Kopien, %lu MB frei)\n", (unsigned long)sdMs, sdCount(),
                (unsigned long)((SD.totalBytes() - SD.usedBytes()) / (1024 * 1024)));
  return true;
}
// Liegen auf der Karte vielleicht Kopien? (Index; nach einem Neustart: Karte schon einmal genutzt → einbinden und lesen)
bool sdMaybe(int k) {
  if (!sdBuilt() || !sdSeen || rtcSdPause) return false;
  if (rtcSdKnown) return sdBit(k);
  return sdMount() && sdBit(k);
}
bool sdUsable() { return sdBuilt() && mounted && !rtcSdPause && (sdUp || !sdTried); }

// ---------------------------------------------------------------- Dateien
// Kopf lesen und prüfen; fmt = 1 (V1), 2 (V2, Prüfsumme am Ende), 3 (V3, gepackt)
bool readHead(File &f, int page, Meta &m, int &fmt, HeadV3 &h3) {
  const size_t size = f.size();
  m = Meta();
  fmt = 0;
  // Art an der Kennung erkennen (die Länge allein könnte bei gepackten Dateien zufällig passen)
  uint32_t magic = 0;
  if (size < sizeof(HeadV1) || f.read((uint8_t *)&magic, 4) != 4 || !f.seek(0)) return false;
  if (magic == kMagic3) {
    if (f.read((uint8_t *)&h3, sizeof(h3)) != sizeof(h3) || h3.page != page || h3.enc > 1 ||
        h3.clen > codec::packBound(EPD_PLANE) || size != sizeof(HeadV3) + h3.clen)
      return false;
    memcpy(m.etag, h3.etag, sizeof(m.etag));
    memcpy(m.id, h3.id, sizeof(m.id));
    memcpy(m.set, h3.set, sizeof(m.set));
    m.orient = h3.orient;
    m.subs = (uint8_t)min<int>(h3.subs, WIBO_SUB_MAX);
    m.at = h3.at;
    fmt = 3;
  } else if (magic == kMagic2 && size == kSizeV2) {
    HeadV2 h;
    if (f.read((uint8_t *)&h, sizeof(h)) != sizeof(h) || h.magic != kMagic2 || h.page != page) return false;
    memcpy(m.etag, h.etag, sizeof(m.etag));
    memcpy(m.id, h.id, sizeof(m.id));
    memcpy(m.set, h.set, sizeof(m.set));
    m.orient = h.orient;
    m.subs = (uint8_t)min<int>(h.res & 0xFF, WIBO_SUB_MAX);
    fmt = 2;
  } else if (magic == kMagic1 && size == kSizeV1 && subOf(page) == 0) {
    HeadV1 h;
    if (f.read((uint8_t *)&h, sizeof(h)) != sizeof(h) || h.magic != kMagic1) return false;
    memcpy(m.etag, h.etag, sizeof(m.etag));
    memcpy(m.id, h.id, sizeof(m.id));
    m.orient = h.orient;
    fmt = 1;
  } else return false;
  m.etag[sizeof(m.etag) - 1] = 0;
  m.id[sizeof(m.id) - 1] = 0;
  m.set[sizeof(m.set) - 1] = 0;
  // gehört zu einer anderen Seitenauswahl? (beide bekannt und verschieden)
  if (m.set[0] && setKey().length() && setKey() != m.set) return false;
  return true;
}

HeadV2 headV2(int page, const Meta &m) {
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

bool metaIn(const Store &st, int k, Meta &m) {
  const String p = path(st, k);
  if (!has(st, p)) return false;
  File f = st.fs->open(p, "r");
  if (!f) return false;
  int fmt = 0;
  HeadV3 h3;
  const bool ok = readHead(f, k, m, fmt, h3);
  f.close();
  m.where = st.where;
  return ok;
}

// Bild lesen und prüfen; broken = Datei beschädigt (wird gelöscht)
uint8_t *loadIn(const Store &st, int k, Meta *mo, bool &found) {
  const String p = path(st, k);
  found = has(st, p);
  if (!found) return nullptr;
  File f = st.fs->open(p, "r");
  if (!f) return nullptr;
  Meta m;
  int fmt = 0;
  HeadV3 h3;
  bool broken = false;
  uint8_t *plane = nullptr;
  if (readHead(f, k, m, fmt, h3) && (plane = (uint8_t *)malloc(EPD_PLANE))) {
    if (fmt == 3 && h3.enc == 1) {
      // gepackt: in Stücken lesen und direkt in den Bildpuffer entpacken
      static uint8_t buf[1024];
      codec::Unpack u;
      u.begin(plane, EPD_PLANE, false);
      size_t left = h3.clen;
      while (left && !u.err) {
        const size_t n = f.read(buf, min(left, sizeof(buf)));
        if (!n) break;
        u.feed(buf, n);
        left -= n;
      }
      broken = left || !u.done() || crc(0, plane, EPD_PLANE) != h3.crc;
    } else {
      uint32_t want = 0;
      if (f.read(plane, EPD_PLANE) != EPD_PLANE) broken = true;
      else if (fmt == 3) broken = crc(0, plane, EPD_PLANE) != h3.crc;
      else if (fmt == 2 && (f.read((uint8_t *)&want, 4) != 4 || want != crc(0, plane, EPD_PLANE))) broken = true;
    }
    if (broken) {
      free(plane);
      plane = nullptr;
    } else if (mo) {
      m.where = st.where;
      *mo = m;
    }
  }
  f.close();
  if (broken) {
    Serial.printf("[speicher] Seite %d.%d %s beschädigt (Länge/Prüfsumme) – verworfen\n", pageOf(k), subOf(k), st.where ? "auf der SD-Karte" : "im Flash");
    rm(st, p);
    if (st.where) sdSetBit(k, false);
  }
  return plane;
}

// gepackt schreiben: erst zählen (Länge für den Kopf), dann Kopf und Stücke in die Hilfsdatei, dann umbenennen
bool writePacked(const Store &st, int k, const Meta &m, const uint8_t *plane) {
  const uint32_t t0 = millis();
  static uint8_t blk[codec::packBound(EPD_ROW * kPackRows)];
  uint32_t clen = 0;
  for (int y = 0; y < EPD_H; y += kPackRows) {
    const size_t rows = min<size_t>(kPackRows, EPD_H - y);
    clen += codec::pack(plane + (size_t)y * EPD_ROW, rows * EPD_ROW, blk);
  }
  HeadV3 h;
  memset(&h, 0, sizeof(h));
  h.magic = kMagic3;
  h.page = (uint16_t)k;
  h.subs = m.subs;
  h.enc = 1;
  strlcpy(h.etag, m.etag, sizeof(h.etag));
  strlcpy(h.id, m.id, sizeof(h.id));
  strlcpy(h.set, m.set, sizeof(h.set));
  h.orient = m.orient;
  h.at = epochOk ? (uint32_t)((int64_t)time(nullptr) + epochOff) : 0;
  h.clen = clen;
  h.crc = crc(0, plane, EPD_PLANE);
  const String tmp = tmpPath(st);
  File f = st.fs->open(tmp, "w");
  if (!f) return false;
  bool ok = f.write((const uint8_t *)&h, sizeof(h)) == sizeof(h);
  uint32_t wrote = 0;
  for (int y = 0; ok && y < EPD_H; y += kPackRows) {
    const size_t rows = min<size_t>(kPackRows, EPD_H - y);
    const size_t n = codec::pack(plane + (size_t)y * EPD_ROW, rows * EPD_ROW, blk);
    ok = f.write(blk, n) == n;
    wrote += n;
    if ((y & 63) == 0) hw::poll();  // Tasten auch beim Schreiben merken
  }
  f.close();
  ok = ok && wrote == clen;
  if (ok) ok = commit(st, tmp, path(st, k));
  else rm(st, tmp);
  if (ok) {
    lastLen = sizeof(h) + clen;
    lastMs = millis() - t0;
  }
  return ok;
}

size_t flashFree() { return mounted && LittleFS.totalBytes() > LittleFS.usedBytes() ? LittleFS.totalBytes() - LittleFS.usedBytes() : 0; }
// Reserve im Flash: Seiten selbst WIBO_FLASH_MIN_FREE, Unterseiten mehr (die Seiten gehen vor)
size_t needFree(int k) { return subOf(k) ? (size_t)WIBO_SUB_MIN_FREE : (size_t)WIBO_FLASH_MIN_FREE; }

// Kopie auf der Karte löschen (falls der Index sie kennt)
void sdDrop(int k) {
  if (!sdBit(k)) return;
  if (sdMount()) rm(sdS, path(sdS, k));
  sdSetBit(k, false);
}
}  // namespace

bool begin() {
  if (mounted) return true;
#if WIBO_PAGE_CACHE
  const uint32_t t0 = millis();
  // Datenpartition „spiffs“ (Standard-Partitionstabelle); beim ersten Start formatieren (dauert einige Sekunden)
  mounted = LittleFS.begin(true, "/littlefs", 4, "spiffs");
  if (mounted) {
    rm(flashS, tmpPath(flashS));  // Rest eines abgebrochenen Schreibvorgangs (Stromausfall)
    if (rtcIdxMagic != kIdxMagic) {
      rtcIdxMagic = kIdxMagic;
      memset(rtcSdBits, 0, sizeof(rtcSdBits));
      rtcSdKnown = false;
      rtcSdFails = 0;
      rtcSdPause = 0;
      rtcTrimmed = -1;
    }
    if (rtcSdPause) rtcSdPause--;
    sdSeen = sdBuilt() && has(flashS, kSdSeen);
    Serial.printf("[speicher] Seiten-Zwischenspeicher bereit (%u von %u KB belegt, %lu ms%s)\n", (unsigned)(LittleFS.usedBytes() / 1024),
                  (unsigned)(LittleFS.totalBytes() / 1024), (unsigned long)(millis() - t0), sdSeen ? ", SD-Karte als Überlauf" : "");
  } else Serial.println("[speicher] Flash-Zwischenspeicher nicht verfügbar – Seiten kommen über das WLAN");
#endif
  return mounted;
}

bool ready() { return mounted; }

bool meta(int page, Meta &m) {
  if (!valid(page)) return false;
  if (metaIn(flashS, page, m)) return true;
  return sdMaybe(page) && sdMount() && metaIn(sdS, page, m);
}

uint8_t *load(int page, Meta *mo) {
  if (!valid(page)) return nullptr;
  bool found = false;
  uint8_t *p = loadIn(flashS, page, mo, found);
  if (p || found) return p;
  if (!sdMaybe(page) || !sdMount()) return nullptr;
  return loadIn(sdS, page, mo, found);
}

bool store(int page, const Meta &m, WiFiClient *s, uint32_t timeoutMs) {
  if (!valid(page)) return false;
  const String tmp = tmpPath(flashS);
  File f = LittleFS.open(tmp, "w");
  if (!f) return false;
  const HeadV2 h = headV2(page, m);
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
  if (ok) ok = commit(flashS, tmp, path(flashS, page));
  else rm(flashS, tmp);
  if (ok) sdDrop(page);  // ältere Kopie auf der Karte gilt nicht mehr
  else Serial.printf("[speicher] Seite %d.%d nicht gespeichert\n", pageOf(page), subOf(page));
  return ok;
}

bool storePlane(int page, const Meta &m, const uint8_t *plane) {
  if (!valid(page) || !plane) return false;
  // Flash, solange die Reserve bleibt (eine Seite selbst ohne nutzbare Karte auch darunter); sonst die SD-Karte
  const bool flashFirst = flashFree() >= needFree(page) || (subOf(page) == 0 && !sdUsable());
  if (flashFirst && writePacked(flashS, page, m, plane)) {
    sdDrop(page);
    return true;
  }
  if (sdMount() && writePacked(sdS, page, m, plane)) {
    rm(flashS, path(flashS, page));  // ältere Kopie im Flash weg (gibt Platz frei, Lesen fragt den Flash zuerst)
    sdSetBit(page, true);
    return true;
  }
  if (!flashFirst && subOf(page) == 0 && writePacked(flashS, page, m, plane)) return true;  // Karte streikt: doch in den Flash
  Serial.printf("[speicher] Seite %d.%d nicht gespeichert (Flash %u KB frei%s)\n", pageOf(page), subOf(page), (unsigned)(flashFree() / 1024),
                sdBuilt() ? ", SD-Karte nicht nutzbar" : "");
  return false;
}

bool room(int page) { return valid(page) && (flashFree() >= needFree(page) || sdUsable()); }

void drop(int page) {
  if (!valid(page)) return;
  rm(flashS, path(flashS, page));
  sdDrop(page);
}

void wipe(int keep) {
  if (!mounted) return;
  for (int p = 1; p <= WIBO_CACHE_MAX_PAGES; p++)
    for (int k = 0; k <= WIBO_SUB_MAX; k++)
      if (key(p, k) != keep) rm(flashS, path(flashS, key(p, k)));
  rm(flashS, tmpPath(flashS));
  rtcTrimmed = -1;
  // ab 1.8.0: auf der SD-Karte alles bis auf keep (nur wenn sie schon einmal genutzt wurde)
  if (sdSeen && sdMount()) {
    for (int p = 1; p <= WIBO_CACHE_MAX_PAGES; p++)
      for (int k = 0; k <= WIBO_SUB_MAX; k++)
        if (key(p, k) != keep && sdBit(key(p, k))) {
          rm(sdS, path(sdS, key(p, k)));
          sdSetBit(key(p, k), false);
        }
  } else if (!sdSeen) memset(rtcSdBits, 0, sizeof(rtcSdBits));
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
    if (has(flashS, kSet)) {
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
  if (!mounted || pages == rtcTrimmed) return;
  rtcTrimmed = (int8_t)constrain(pages, 0, 127);
  for (int p = max(1, pages + 1); p <= WIBO_CACHE_MAX_PAGES; p++)
    for (int k = 0; k <= WIBO_SUB_MAX; k++) {
      rm(flashS, path(flashS, key(p, k)));
      sdDrop(key(p, k));
    }
}

void trimSubs(int page, int n) {
  if (!mounted || page < 1 || page > WIBO_CACHE_MAX_PAGES) return;
  for (int k = max(1, n + 1); k <= WIBO_SUB_MAX; k++) {
    rm(flashS, path(flashS, key(page, k)));
    sdDrop(key(page, k));
  }
}

size_t freeBytes() { return flashFree(); }

bool storeShown(const uint8_t *plane, uint8_t orient) {
  if (!mounted || !plane) return false;
  const String tmp = tmpPath(flashS);
  File f = LittleFS.open(tmp, "w");
  if (!f) return false;
  const uint32_t head[2] = {kShownMagic, orient};
  bool ok = f.write((const uint8_t *)head, sizeof(head)) == sizeof(head) && f.write(plane, EPD_PLANE) == EPD_PLANE;
  f.close();
  if (ok) ok = commit(flashS, tmp, kShown);
  else rm(flashS, tmp);
  return ok;
}

bool diffShown(const uint8_t *plane, uint8_t orient, diff::Result &r, int gap, int maxBands) {
  r = diff::Result();
  if (!mounted || !plane || !has(flashS, kShown)) return false;
  File f = LittleFS.open(kShown, "r");
  if (!f) return false;
  uint32_t head[2];
  bool ok = f.size() == sizeof(head) + EPD_PLANE && f.read((uint8_t *)head, sizeof(head)) == sizeof(head) && head[0] == kShownMagic && head[1] == orient;
  // Zeile für Zeile vergleichen (8 Zeilen je Lesezugriff, kein zweiter Bildpuffer nötig); ab 1.7.0 Bänder statt eines Rechtecks
  static uint8_t buf[EPD_ROW * 8];
  diff::Differ d;
  d.begin(EPD_ROW, EPD_H, gap, maxBands);
  for (int y = 0; ok && y < EPD_H; y += 8) {
    const int rows = min(8, EPD_H - y);
    if (f.read(buf, (size_t)rows * EPD_ROW) != (size_t)rows * EPD_ROW) { ok = false; break; }
    for (int k = 0; k < rows; k++) d.row(y + k, buf + k * EPD_ROW, plane + (size_t)(y + k) * EPD_ROW);
  }
  f.close();
  if (!ok) return false;
  d.finish(r);
  return true;
}

uint8_t *loadShown(uint8_t orient) {
  if (!mounted || !has(flashS, kShown)) return nullptr;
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
  if (mounted) rm(flashS, kShown);
}

size_t usedBytes() { return mounted ? LittleFS.usedBytes() : 0; }
size_t totalBytes() { return mounted ? LittleFS.totalBytes() : 0; }

void setEpoch(int32_t offset, bool ok) {
  epochOff = offset;
  epochOk = ok;
}

void sleep() {
  if (!sdUp) return;
  SD.end();
  sdUp = false;
  pinMode(WIBO_PIN_SD_CS, OUTPUT);
  digitalWrite(WIBO_PIN_SD_CS, HIGH);
}

uint8_t sdState() {
  if (!sdBuilt()) return 0;
  if (sdUp) return 1;
  if (rtcSdPause) return 3;
  if (sdTried) return 2;
  return 4;
}

int sdCount() {
  if (!rtcSdKnown) return 0;
  int n = 0;
  for (size_t i = 0; i < sizeof(rtcSdBits); i++) n += __builtin_popcount(rtcSdBits[i]);
  return n;
}
uint32_t sdMountMs() { return sdMs; }
uint32_t sdFreeKb() { return sdUp ? (uint32_t)((SD.totalBytes() - SD.usedBytes()) / 1024) : 0; }
uint32_t lastBytes() { return lastLen; }
uint32_t lastWriteMs() { return lastMs; }
}  // namespace cache
