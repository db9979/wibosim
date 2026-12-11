// E-Ink-Display des X3 (Querformat 792 × 528, Controller mit UC81xx-Befehlssatz).
// Bilder werden ohne Zwischenpuffer direkt in den Displayspeicher geschrieben:
//   beginPlane(0x10) … write(...) … endPlane(), dann beginPlane(0x13) … endPlane(), dann refresh().
// Bit = 1 heißt Weiß. Graustufen: Ebene „hoch“ in 0x10, Ebene „niedrig“ in 0x13 (Wellenform aus lut_gray.h).
// Ab 1.7.0: SPI-Takt zur Laufzeit (20 MHz mit Rückfall auf 10 MHz), schnelle Wellenform (altes Bild in 0x10, neues in 0x13,
// nur geänderte Pixel werden getrieben), mehrere Fenster je Bild, Arbeit während BUSY (setBusyHook).
#pragma once
#include <Arduino.h>

namespace epd {
void begin();
// Display wecken und einstellen; lut = 0: Schwarzweiß-Wellenform der Originalfirmware, 1 … = Graustufen-Kandidat
// aus lut_gray.h (ungültig → schwarzweiß), kLutFast = schnelle Wellenform (ab 1.7.0)
constexpr uint8_t kLutFast = 0xFE;
bool init(uint8_t lut);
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

// ab 1.3.0 ------------------------------------------------------------------------------------------------
// geänderter Bereich einer Ebene in Bild-Koordinaten (vor der Ausrichtung): Zeilen y0…y1, Bytespalten x0…x1 (je 8 Pixel)
struct Rect {
  int x0 = 0, y0 = 0, x1 = -1, y1 = -1;
  bool empty() const { return x1 < x0 || y1 < y0; }
  int area() const { return empty() ? 0 : (x1 - x0 + 1) * 8 * (y1 - y0 + 1); }
};
// Teilaktualisierung (Versuch): nur das Rechteck r neu zeichnen (Partial-Fenster 0x91/0x90/0x92), Wellenform wie beim
// vollen Bild; false = Controller meldete sich nicht (dann voll zeichnen und Teilaktualisierung meiden)
bool showBwWindow(const uint8_t *plane, const Rect &r);
// Graustufen: init(lut), dann beide Ebenen (je EPD_PLANE Byte, ausgerichtet wie showBw) senden, dann grayEnd()
bool grayBegin(uint8_t lut);
void grayPlane(uint8_t cmd, const uint8_t *plane);
bool grayEnd();

// ab 1.7.0 ------------------------------------------------------------------------------------------------
// SPI-Takt zum Schreiben (der X3 liest nichts über SPI; BUSY ist ein eigener Pin und hängt nicht am Takt)
void setSpiHz(uint32_t hz);
uint32_t spiHz();
// Störung beim letzten Bild: 0 keine, 1 BUSY-Zeitüberschreitung, 2 kein BUSY nach dem Zeichenbefehl (Befehl kam nicht an)
uint8_t fault();
// Rückfall: showBw hat bei einer Störung mit hohem Takt selbst auf safeHz gewechselt und neu gezeichnet. Liefert den Grund
// (1/2, s. o.) einmal und setzt ihn zurück; 0 = kein Rückfall seit dem letzten Aufruf
void setSafeHz(uint32_t hz);
uint8_t takeFallback();
// schnelle Wellenform: ganze Fläche (n = 0) oder Fenster; old = angezeigtes Bild (Bildkoordinaten wie plane).
// false = Störung oder keine Rückmeldung (dann voll zeichnen)
bool showFast(const uint8_t *old, const uint8_t *plane, const Rect *wins, int n);
// mehrere Fenster mit der vollen Wellenform (wie showBwWindow, je Fenster ein Zeichenvorgang)
bool showBwWindows(const uint8_t *plane, const Rect *wins, int n);
// Treiben für „schwarz → weiß“ und „weiß → schwarz“ tauschen (falls der schnelle Wechsel falsche Farben zeigt; X-Config fx)
void setFastSwap(bool on);
// Arbeit während der BUSY-Phase des nächsten Bilds (einmal, nach dem Senden der Daten – die Ebenen sind dann frei)
typedef void (*Hook)();
void setBusyHook(Hook h);
// Zeiten des letzten Bilds: SPI-Übertragung, BUSY (ohne die Arbeit im Hook), Arbeit im Hook (ms)
uint32_t lastTxMs();
uint32_t lastBusyMs();
uint32_t lastHookMs();
}  // namespace epd
