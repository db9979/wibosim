// E-Ink-Display des X3 (Querformat 792 × 528, Controller mit UC81xx-Befehlssatz).
// Bilder werden ohne Zwischenpuffer direkt in den Displayspeicher geschrieben:
//   beginPlane(0x10) … write(...) … endPlane(), dann beginPlane(0x13) … endPlane(), dann refresh().
// Bit = 1 heißt Weiß. Graustufen: Ebene „hoch“ in 0x10, Ebene „niedrig“ in 0x13 (Wellenform aus lut_gray.h).
#pragma once
#include <Arduino.h>

namespace epd {
void begin();
// Display wecken und einstellen; gray = Graustufen-Wellenform laden (nur mit WIBO_GRAY)
bool init(bool gray);
void beginPlane(uint8_t cmd);
void write(const uint8_t *data, size_t n);
void fill(uint8_t value, size_t n);
void endPlane();
// Bild anzeigen (wartet, bis das Display fertig ist)
bool refresh();
// Display abschalten (Bild bleibt stehen)
void sleep();
// Ausrichtung (Bits: 1 Spalten umkehren, 2 Zeilen umkehren, 4 Farben umkehren) – gilt für showBw
void setOrient(uint8_t bits);
uint8_t orient();
// komplette Ebene aus dem RAM (Bilder vom Server und lokale Bildschirme)
void showBw(const uint8_t *plane);
}  // namespace epd
