#include "epd.h"

#include <SPI.h>

#include "config.h"
#include "hw.h"
#include "lut_gray.h"

namespace epd {
namespace {
// ab 1.7.0: Takt zur Laufzeit (setSpiHz); Vorgabe der sichere Takt, bis main.cpp den gewählten setzt
uint32_t curHz = WIBO_SPI_SAFE_HZ, safeHz = WIBO_SPI_SAFE_HZ;
SPISettings spiCfg(WIBO_SPI_SAFE_HZ, MSBFIRST, SPI_MODE0);
bool inPlane = false;
uint8_t orientBits = WIBO_EPD_ORIENT;
// ab 1.7.0: Störung des letzten Bilds, Rückfall auf den sicheren Takt, Arbeit während BUSY, Zeiten
uint8_t lastFault = 0, fellBack = 0;
bool fastSwap = false;
Hook busyHook = nullptr;
uint32_t txMs = 0, busyMs = 0, hookMs = 0, txT0 = 0;

void command(uint8_t c) {
  SPI.beginTransaction(spiCfg);
  digitalWrite(WIBO_PIN_EPD_DC, LOW);
  digitalWrite(WIBO_PIN_EPD_CS, LOW);
  SPI.transfer(c);
  digitalWrite(WIBO_PIN_EPD_CS, HIGH);
  SPI.endTransaction();
}

void data(std::initializer_list<uint8_t> bytes) {
  SPI.beginTransaction(spiCfg);
  digitalWrite(WIBO_PIN_EPD_DC, HIGH);
  digitalWrite(WIBO_PIN_EPD_CS, LOW);
  for (uint8_t b : bytes) SPI.transfer(b);
  digitalWrite(WIBO_PIN_EPD_CS, HIGH);
  SPI.endTransaction();
}

void dataBuf(const uint8_t *d, size_t n) {
  SPI.beginTransaction(spiCfg);
  digitalWrite(WIBO_PIN_EPD_DC, HIGH);
  digitalWrite(WIBO_PIN_EPD_CS, LOW);
  SPI.writeBytes(d, n);
  digitalWrite(WIBO_PIN_EPD_CS, HIGH);
  SPI.endTransaction();
}

// Wellenform „Bild schreiben“ der Originalfirmware (Register 0x20–0x24, je 42 Byte = 7 Phasen × 6 Byte; Phasen 4–7 leer).
// Das X3-Panel hat keine nutzbare Wellenform im Display-Speicher: ohne diese Tabellen zeichnet es nichts neu.
// Quelle: Analyse der Originalfirmware (docs/INFOMONITOR.md, Quelle 1) – nur die Registerwerte.
const uint8_t kLutImage[5][42] = {
    {0x00, 0x08, 0x0B, 0x02, 0x03, 0x01, 0x00, 0x0C, 0x02, 0x07, 0x02, 0x01, 0x00, 0x01, 0x00, 0x02, 0x00, 0x01},  // VCOM
    {0xA8, 0x08, 0x0B, 0x02, 0x03, 0x01, 0x44, 0x0C, 0x02, 0x07, 0x02, 0x01, 0x04, 0x01, 0x00, 0x02, 0x00, 0x01},  // WW
    {0x80, 0x08, 0x0B, 0x02, 0x03, 0x01, 0x62, 0x0C, 0x02, 0x07, 0x02, 0x01, 0x00, 0x01, 0x00, 0x02, 0x00, 0x01},  // BW
    {0x88, 0x08, 0x0B, 0x02, 0x03, 0x01, 0x60, 0x0C, 0x02, 0x07, 0x02, 0x01, 0x00, 0x01, 0x00, 0x02, 0x00, 0x01},  // WB
    {0x00, 0x08, 0x0B, 0x02, 0x03, 0x01, 0x4A, 0x0C, 0x02, 0x07, 0x02, 0x01, 0x88, 0x01, 0x00, 0x02, 0x00, 0x01},  // BB
};

bool busy() { return digitalRead(WIBO_PIN_EPD_BUSY) == (WIBO_EPD_BUSY_LOW ? LOW : HIGH); }

bool waitIdle(uint32_t timeoutMs) {
  uint32_t t0 = millis();
  hw::cpuBoost(false);  // ab 1.7.0: beim Warten auf das Display reicht der niedrige Takt
  delay(1);
  while (busy()) {
    if (millis() - t0 > timeoutMs) {
      Serial.println("[epd] BUSY-Zeitüberschreitung");
      return false;
    }
    hw::poll();  // Tastendruck während des Zeichnens merken
    delay(2);    // ab 1.7.0: feiner prüfen (vorher 5 ms) – das Ende des Zeichnens wird früher bemerkt
  }
  return true;
}

// ab 1.7.0: schnelle Wellenform – nur Pixel, die sich ändern, werden getrieben (WW und BB bleiben ohne Spannung: kein
// Flackern). Pegelwahl wie in der Tabelle der Originalfirmware: 01 treibt zu Weiß, 10 zu Schwarz (so enden dort WW bzw. BB).
// Register 0x22 = „schwarz → weiß“, 0x23 = „weiß → schwarz“ (Benennung alt → neu wie in den UC8176-Tabellen von Waveshare und
// GxEPD2). Bildzahl WIBO_FAST_FRAMES, danach 2 Bilder Ruhe. ABGELEITET, am X3 nicht erprobt (README: was am Gerät zu prüfen ist);
// zeigt der Wechsel vertauschte Farben, tauscht X-Config fx=1 die beiden Register.
void fastLut(uint8_t reg, uint8_t out[42]) {
  memset(out, 0, 42);
  uint8_t sel = 0;
  if (reg == 2) sel = fastSwap ? 0x80 : 0x40;       // schwarz → weiß
  else if (reg == 3) sel = fastSwap ? 0x40 : 0x80;  // weiß → schwarz
  out[0] = sel;
  out[1] = WIBO_FAST_FRAMES;
  out[2] = 2;
  out[5] = 1;
}

void txBegin() {
  hw::cpuBoost(true);  // ab 1.7.0: Drehen/Spiegeln und Senden mit vollem Takt
  txT0 = millis();
}
void txEnd() { txMs += millis() - txT0; }
}  // namespace

void begin() {
  pinMode(WIBO_PIN_EPD_CS, OUTPUT);
  digitalWrite(WIBO_PIN_EPD_CS, HIGH);
  if (WIBO_PIN_SD_CS >= 0) {
    pinMode(WIBO_PIN_SD_CS, OUTPUT);
    digitalWrite(WIBO_PIN_SD_CS, HIGH);
  }
  pinMode(WIBO_PIN_EPD_DC, OUTPUT);
  pinMode(WIBO_PIN_EPD_RST, OUTPUT);
  pinMode(WIBO_PIN_EPD_BUSY, INPUT);
  SPI.begin(WIBO_PIN_SCLK, WIBO_PIN_MISO, WIBO_PIN_MOSI, WIBO_PIN_EPD_CS);
}

bool init(uint8_t lut) {
  // Ablauf wie in der Originalfirmware: Reset, Panel-Einstellung mit Wellenform aus den Registern, Auflösung …
  digitalWrite(WIBO_PIN_EPD_RST, HIGH);
  delay(10);
  digitalWrite(WIBO_PIN_EPD_RST, LOW);
  delay(15);
  digitalWrite(WIBO_PIN_EPD_RST, HIGH);
  delay(15);
  if (!waitIdle(5000)) Serial.println("[epd] nach dem Reset noch beschäftigt – BUSY-Pin/Polarität prüfen");
  command(0x00);  // Panel-Einstellung: Wellenform aus den Registern (0x20–0x24)
  data({(uint8_t)WIBO_EPD_PSR_LUT, WIBO_EPD_PSR2});
  command(0x61);  // Auflösung
  data({WIBO_EPD_TRES});
  waitIdle(5000);
  command(0x65);  // Startposition
  data({0x00, 0x00, 0x00, 0x00});
  command(0x03);  // Abschaltfolge
  data({0x20});
  command(0x01);  // Spannungen
  data({0x07, 0x17, 0x3F, 0x3F, 0x17});
  command(0x82);  // VCOM
  data({0x24});
  command(0x06);  // Booster
  data({0x25, 0x25, 0x3C, 0x37});
  command(0x30);  // Taktfrequenz
  data({0x09});
  command(0xE1);
  data({0x02});
  command(0x50);  // Rahmen und Datenpolarität
  data({WIBO_EPD_CDI});
  // Wellenform: Graustufen-Kandidat (am Gerät gewählt) oder die Schwarzweiß-Tabelle der Originalfirmware
  const bool fast = lut == kLutFast;
  const bool gray = !fast && lut >= 1 && lut <= kGrayLutCount;
  for (uint8_t i = 0; i < 5; i++) {
    command(0x20 + i);
    if (fast) {
      uint8_t t[42];
      fastLut(i, t);
      dataBuf(t, 42);
    } else dataBuf(gray ? kGrayLuts[lut - 1].lut[i] : kLutImage[i], 42);
  }
  if (gray) Serial.printf("[epd] bereit (Graustufen, Kandidat %u)\n", lut);
  else Serial.printf("[epd] bereit (%s, SPI %lu MHz)\n", fast ? "schnell" : "voll", (unsigned long)(curHz / 1000000));
  return true;
}

void beginPlane(uint8_t cmd) {
  command(cmd);
  SPI.beginTransaction(spiCfg);
  digitalWrite(WIBO_PIN_EPD_DC, HIGH);
  digitalWrite(WIBO_PIN_EPD_CS, LOW);
  inPlane = true;
}

void write(const uint8_t *d, size_t n) {
  if (!inPlane) return;
#if WIBO_EPD_INVERT
  uint8_t tmp[64];
  while (n) {
    size_t k = n < sizeof(tmp) ? n : sizeof(tmp);
    for (size_t i = 0; i < k; i++) tmp[i] = ~d[i];
    SPI.writeBytes(tmp, k);
    d += k;
    n -= k;
  }
#else
  SPI.writeBytes(d, n);
#endif
}

void fill(uint8_t value, size_t n) {
  uint8_t tmp[64];
  memset(tmp, value, sizeof(tmp));
  while (n) {
    size_t k = n < sizeof(tmp) ? n : sizeof(tmp);
    write(tmp, k);
    n -= k;
  }
}

void endPlane() {
  if (!inPlane) return;
  digitalWrite(WIBO_PIN_EPD_CS, HIGH);
  SPI.endTransaction();
  inPlane = false;
}

bool refresh() {
  command(0x04);  // Spannungen einschalten
  if (!waitIdle(5000)) Serial.println("[epd] Einschalten: keine Rückmeldung");
  command(0x12);  // Bild zeichnen
  const uint32_t t0 = millis();
  // ab 1.7.0: meldet sich BUSY gar nicht, kam der Befehl nicht an (z. B. SPI zu schnell) – Grund für den Rückfall auf 10 MHz
  bool seen = false;
  for (int i = 0; i < 25 && !(seen = busy()); i++) delay(1);
  // ab 1.7.0: Arbeit während BUSY (Daten sind gesendet): angezeigtes Bild merken, nächste Seite vorladen, Nachbarseiten holen
  uint32_t h = 0;
  if (busyHook && seen) {
    const Hook fn = busyHook;
    busyHook = nullptr;
    const uint32_t th = millis();
    fn();
    h = millis() - th;
  }
  const bool ok = seen && waitIdle(40000);
  hookMs += h;
  busyMs += millis() - t0 - h;
  lastFault = !seen ? 2 : !ok ? 1 : lastFault;
  Serial.println(ok ? "[epd] Bild gezeichnet" : seen ? "[epd] Zeichnen: keine Rückmeldung" : "[epd] Zeichnen: kein BUSY-Signal");
  return ok;
}

void sleep() {
  command(0x02);  // ausschalten
  waitIdle(3000);
  command(0x07);  // Tiefschlaf
  data({0xA5});
}

void setOrient(uint8_t bits) { orientBits = bits & 7; }
uint8_t orient() { return orientBits; }

namespace {
uint8_t rev8(uint8_t b) {
  b = (b & 0xF0) >> 4 | (b & 0x0F) << 4;
  b = (b & 0xCC) >> 2 | (b & 0x33) << 2;
  return (b & 0xAA) >> 1 | (b & 0x55) << 1;
}

// eine Ebene zeilenweise senden, gedreht/gespiegelt/invertiert nach orientBits
void sendPlane(uint8_t cmd, const uint8_t *plane) {
  const bool fx = orientBits & 1, fy = orientBits & 2, inv = orientBits & 4;
  uint8_t row[EPD_ROW];
  txBegin();
  beginPlane(cmd);
  for (int y = 0; y < EPD_H; y++) {
    const uint8_t *src = plane + (size_t)(fy ? EPD_H - 1 - y : y) * EPD_ROW;
    for (int i = 0; i < EPD_ROW; i++) {
      uint8_t v = fx ? rev8(src[EPD_ROW - 1 - i]) : src[i];
      row[i] = inv ? (uint8_t)~v : v;
    }
    write(row, EPD_ROW);
  }
  endPlane();
  txEnd();
}

void resetStats() {
  txMs = busyMs = hookMs = 0;
  lastFault = 0;
}

// Störung mit hohem Takt: auf den sicheren Takt wechseln (main.cpp merkt es sich im NVS)
bool fallBack() {
  if (!lastFault || curHz <= safeHz) return false;
  Serial.printf("[epd] Störung (%s) bei %lu MHz – zurück auf %lu MHz\n", lastFault == 2 ? "kein BUSY" : "BUSY-Zeitüberschreitung",
                (unsigned long)(curHz / 1000000), (unsigned long)(safeHz / 1000000));
  fellBack = lastFault;
  setSpiHz(safeHz);
  return true;
}

void showBwOnce(const uint8_t *plane) {
  if (!init(0)) return;
  // wie die Originalfirmware: neues Bild (0x13) und dasselbe Bild als „altes“ (0x10)
  sendPlane(0x13, plane);
  sendPlane(0x10, plane);
  refresh();
  sleep();
}
}  // namespace

void showBw(const uint8_t *plane) {
  resetStats();
  showBwOnce(plane);
  // ab 1.7.0: Störung mit 20 MHz → einmal mit dem sicheren Takt neu zeichnen
  if (fallBack()) {
    lastFault = 0;
    showBwOnce(plane);
  }
  busyHook = nullptr;
}

namespace {
// Fensterdaten einer Ebene senden: Controller-Zeilen cy0…cy1, Bytespalten cx0…cx1 (Controller-Sicht)
void sendWindow(uint8_t cmd, const uint8_t *plane, int cx0, int cx1, int cy0, int cy1) {
  const bool fx = orientBits & 1, fy = orientBits & 2, inv = orientBits & 4;
  uint8_t row[EPD_ROW];
  txBegin();
  beginPlane(cmd);
  for (int y = cy0; y <= cy1; y++) {
    const uint8_t *src = plane + (size_t)(fy ? EPD_H - 1 - y : y) * EPD_ROW;
    int k = 0;
    for (int i = cx0; i <= cx1; i++) {
      uint8_t v = fx ? rev8(src[EPD_ROW - 1 - i]) : src[i];
      row[k++] = inv ? (uint8_t)~v : v;
    }
    write(row, k);
  }
  endPlane();
  txEnd();
}

// Fenster (Bildkoordinaten) → Controller-Koordinaten und Partial-Fenster setzen (0x90)
void windowCmd(const Rect &r, int &cx0, int &cx1, int &cy0, int &cy1) {
  const bool fx = orientBits & 1, fy = orientBits & 2;
  cx0 = fx ? EPD_ROW - 1 - r.x1 : r.x0;
  cx1 = fx ? EPD_ROW - 1 - r.x0 : r.x1;
  cy0 = fy ? EPD_H - 1 - r.y1 : r.y0;
  cy1 = fy ? EPD_H - 1 - r.y0 : r.y1;
  const int x = cx0 * 8, xe = cx1 * 8 + 7;
  command(0x90);  // Fenster: HRST, HRED (Vielfache von 8), VRST, VRED, PT_SCAN (Format wie UC8176/UC8179)
  data({(uint8_t)(x >> 8), (uint8_t)(x & 0xF8), (uint8_t)(xe >> 8), (uint8_t)(xe | 0x07), (uint8_t)(cy0 >> 8), (uint8_t)(cy0 & 0xFF),
        (uint8_t)(cy1 >> 8), (uint8_t)(cy1 & 0xFF), 0x01});
}

// n Fenster nacheinander zeichnen (je Fenster: Partial an, Fenster, Daten, Zeichnen, Partial aus); old = nullptr: neues Bild in
// beide Ebenen (volle Wellenform wie 1.3.0), sonst altes Bild in 0x10 und neues in 0x13 (schnelle Wellenform)
bool windows(const uint8_t *old, const uint8_t *plane, const Rect *wins, int n) {
  bool ok = true;
  // die Arbeit während BUSY erst beim letzten Fenster: bis dahin braucht es die Ebenen noch
  const Hook h = busyHook;
  busyHook = nullptr;
  int last = -1;
  for (int i = 0; i < n; i++)
    if (!wins[i].empty()) last = i;
  for (int i = 0; i < n && ok; i++) {
    if (wins[i].empty()) continue;
    if (i == last) busyHook = h;
    int cx0, cx1, cy0, cy1;
    command(0x91);  // Partial-Modus an
    windowCmd(wins[i], cx0, cx1, cy0, cy1);
    sendWindow(0x13, plane, cx0, cx1, cy0, cy1);
    sendWindow(0x10, old ? old : plane, cx0, cx1, cy0, cy1);
    ok = refresh();
    command(0x92);  // Partial-Modus aus
    Serial.printf("[epd] Fenster %d/%d: x %d-%d, y %d-%d (%s)\n", i + 1, n, cx0 * 8, cx1 * 8 + 7, cy0, cy1, ok ? "ok" : "keine Rückmeldung");
  }
  return ok;
}
}  // namespace

bool showBwWindow(const uint8_t *plane, const Rect &r) { return showBwWindows(plane, &r, 1); }

bool showBwWindows(const uint8_t *plane, const Rect *wins, int n) {
  resetStats();
  if (n <= 0) return true;
  if (!init(0)) return false;
  const bool ok = windows(nullptr, plane, wins, n);
  sleep();
  busyHook = nullptr;
  fallBack();
  return ok;
}

bool showFast(const uint8_t *old, const uint8_t *plane, const Rect *wins, int n) {
  resetStats();
  if (!old || !init(kLutFast)) return false;
  bool ok;
  if (n > 0) ok = windows(old, plane, wins, n);
  else {
    sendPlane(0x10, old);    // angezeigtes Bild
    sendPlane(0x13, plane);  // neues Bild: nur die Unterschiede werden getrieben
    ok = refresh();
  }
  sleep();
  busyHook = nullptr;
  fallBack();
  return ok;
}

void setSpiHz(uint32_t hz) {
  if (hz < 1000000) hz = WIBO_SPI_SAFE_HZ;
  curHz = hz;
  spiCfg = SPISettings(hz, MSBFIRST, SPI_MODE0);
}
uint32_t spiHz() { return curHz; }
void setSafeHz(uint32_t hz) { safeHz = hz; }
uint8_t fault() { return lastFault; }
uint8_t takeFallback() {
  const uint8_t f = fellBack;
  fellBack = 0;
  return f;
}
void setFastSwap(bool on) { fastSwap = on; }
void setBusyHook(Hook h) { busyHook = h; }
uint32_t lastTxMs() { return txMs; }
uint32_t lastBusyMs() { return busyMs; }
uint32_t lastHookMs() { return hookMs; }

bool grayBegin(uint8_t lut) {
  resetStats();
  return init(lut);
}

void grayPlane(uint8_t cmd, const uint8_t *plane) {
  // Farben umkehren heißt bei Graustufen: beide Ebenen umkehren (Schwarz ↔ Weiß, Dunkel- ↔ Hellgrau) – wie sendPlane
  sendPlane(cmd, plane);
}

bool grayEnd() {
  const bool ok = refresh();
  sleep();
  return ok;
}
}  // namespace epd
