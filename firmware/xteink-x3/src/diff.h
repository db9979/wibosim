// Vergleich zweier Schwarzweiß-Ebenen und Wahl der Zeichenart (ab Firmware 1.7.0). Reines C++ ohne Arduino – so lässt es
// sich auf dem Rechner prüfen (test/host_diff.sh).
//  - Bänder: geänderte Zeilen werden zu Bändern zusammengefasst (Lücken bis gap Zeilen gehören dazu), je Band die geänderten
//    Bytespalten. Mehr als maxBands Bänder: die beiden mit der kleinsten Lücke werden vereinigt, bis es passt. So zeichnet ein
//    Uhr-Feld oben und das Zustandsfeld unten zwei kleine Fenster statt eines Fensters über die ganze Höhe.
//  - Zahl der geänderten Pixel (Bits): Maß für die Gefahr von Geisterbildern bei der schnellen Wellenform.
//  - plan(): voll, schnell (ganze Fläche, schnelle Wellenform), Fenster (volle Wellenform) oder schnelle Fenster.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace diff {
// Band in Bild-Koordinaten (vor der Ausrichtung): Bytespalten x0…x1 (je 8 Pixel), Zeilen y0…y1
struct Band {
  int16_t x0 = 0, y0 = 0, x1 = -1, y1 = -1;
  uint32_t area() const { return x1 < x0 || y1 < y0 ? 0 : (uint32_t)(x1 - x0 + 1) * 8 * (uint32_t)(y1 - y0 + 1); }
};
constexpr int kMaxBands = 8;

struct Result {
  int n = 0;                 // Zahl der Bänder (0 = unverändert)
  Band b[kMaxBands];
  uint32_t changed = 0;      // geänderte Pixel
  uint32_t rows = 0;         // geänderte Zeilen
  bool empty() const { return n == 0; }
  uint32_t area() const;     // Fläche aller Bänder (Pixel)
  Band box() const;          // umschließendes Rechteck
};

// Vergleich Zeile für Zeile (aufsteigend); a = angezeigtes Bild, b = neues
class Differ {
 public:
  void begin(int rowBytes, int rows, int gap, int maxBands);
  void row(int y, const uint8_t *a, const uint8_t *b);
  void finish(Result &out);

 private:
  void close();
  int rowBytes_ = 0, rows_ = 0, gap_ = 0, max_ = 1;
  Result r_;
  bool open_ = false;
  Band cur_;
};
// ganze Ebenen vergleichen
void compare(const uint8_t *a, const uint8_t *b, int rowBytes, int rows, int gap, int maxBands, Result &out);

enum Mode : uint8_t { NONE = 0, FULL, FAST, WINDOWS, FAST_WINDOWS };
struct Policy {
  uint32_t total = 0;        // Pixel der Ebene
  bool partial = false;      // Teilaktualisierung (Fenster) erlaubt
  bool fast = false;         // schnelle Wellenform erlaubt
  bool fieldOnly = false;    // nur Fenster, sonst gar nichts (Zustandsfeld, Ladehinweis)
  int partialN = 0, partialMax = 10;   // Teilbilder seit dem letzten vollen Bild / Grenze
  int fastN = 0, fastMax = 6;          // schnelle Seitenwechsel seit dem letzten vollen Bild / Grenze
  int winMaxPct = 60;        // Fensterfläche bis zu so viel Prozent der Ebene
  int fastMaxPct = 40;       // schnelle Wellenform nur bis zu so viel Prozent geänderter Pixel
  uint32_t ghost = 0;        // Summe der geänderten Prozent seit dem letzten vollen Bild
  uint32_t ghostMax = 150;   // darüber: volles Bild (Geisterbilder)
};
Mode plan(const Result &r, const Policy &p);
const char *modeName(Mode m);
// geänderte Prozent (aufgerundet) für die Geisterbild-Summe
uint32_t changedPct(const Result &r, uint32_t total);
}  // namespace diff
