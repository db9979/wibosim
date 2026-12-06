#include "epd.h"

#include <SPI.h>

#include "config.h"
#include "lut_gray.h"

namespace epd {
namespace {
SPISettings spiCfg(WIBO_SPI_HZ, MSBFIRST, SPI_MODE0);
bool inPlane = false;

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

bool busy() { return digitalRead(WIBO_PIN_EPD_BUSY) == (WIBO_EPD_BUSY_LOW ? LOW : HIGH); }

bool waitIdle(uint32_t timeoutMs) {
  uint32_t t0 = millis();
  delay(2);
  while (busy()) {
    if (millis() - t0 > timeoutMs) {
      Serial.println("[epd] BUSY-Zeitüberschreitung");
      return false;
    }
    delay(5);
  }
  return true;
}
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
  SPI.begin(WIBO_PIN_SCLK, -1, WIBO_PIN_MOSI, WIBO_PIN_EPD_CS);
}

bool init(bool gray) {
  digitalWrite(WIBO_PIN_EPD_RST, HIGH);
  delay(10);
  digitalWrite(WIBO_PIN_EPD_RST, LOW);
  delay(10);
  digitalWrite(WIBO_PIN_EPD_RST, HIGH);
  delay(10);
  if (!waitIdle(2000)) return false;
  const bool lut = gray && WIBO_GRAY && kGrayLutReady;
  command(0x00);  // Panel-Einstellung
  data({(uint8_t)(lut ? WIBO_EPD_PSR_LUT : WIBO_EPD_PSR_OTP), WIBO_EPD_PSR2});
  command(0x61);  // Auflösung
  data({WIBO_EPD_TRES});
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
  if (lut) {
    for (uint8_t i = 0; i < 5; i++) {
      command(0x20 + i);
      dataBuf(kGrayLut[i], sizeof(kGrayLut[i]));
    }
  }
  command(0x50);  // Rahmen und Datenpolarität
  data({WIBO_EPD_CDI});
  command(0x04);  // einschalten
  return waitIdle(2000);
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
  command(0x12);
  return waitIdle(40000);
}

void sleep() {
  command(0x02);  // ausschalten
  waitIdle(3000);
  command(0x07);  // Tiefschlaf
  data({0xA5});
}

void showBw(const uint8_t *plane) {
  if (!init(false)) return;
  beginPlane(0x10);
  fill(0xFF, EPD_PLANE);
  endPlane();
  beginPlane(0x13);
  write(plane, EPD_PLANE);
  endPlane();
  refresh();
  sleep();
}
}  // namespace epd
