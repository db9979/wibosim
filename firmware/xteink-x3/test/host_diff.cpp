// Test auf dem Rechner (nicht auf dem Gerät): Bänder und Zeichenart aus src/diff.cpp (ab Firmware 1.7.0).
// Aufruf über test/host_diff.sh.
#include <stdio.h>
#include <string.h>

#include <string>
#include <vector>

#include "../src/diff.h"

static const int kRow = 99, kRows = 528;
static const uint32_t kTotal = (uint32_t)kRow * 8 * kRows;

static int fails = 0;
static void check(bool ok, const std::string &what) {
  printf("%s %s\n", ok ? "ok  " : "FEHLER", what.c_str());
  if (!ok) fails++;
}

// Rechteck (Bytespalten x0…x1, Zeilen y0…y1) in b umdrehen
static void flip(std::vector<uint8_t> &b, int x0, int y0, int x1, int y1, uint8_t mask = 0xFF) {
  for (int y = y0; y <= y1; y++)
    for (int x = x0; x <= x1; x++) b[(size_t)y * kRow + x] ^= mask;
}

int main() {
  std::vector<uint8_t> a((size_t)kRow * kRows, 0xFF), b = a;
  diff::Result r;

  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  check(r.empty() && r.changed == 0, "gleiche Ebenen: keine Bänder");

  // ein Feld oben (Uhr) und eines unten (Zustandsfeld): zwei getrennte Bänder
  flip(b, 80, 4, 95, 30);
  flip(b, 2, 500, 60, 520);
  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  check(r.n == 2, "zwei entfernte Felder: zwei Bänder");
  check(r.b[0].x0 == 80 && r.b[0].x1 == 95 && r.b[0].y0 == 4 && r.b[0].y1 == 30, "erstes Band genau");
  check(r.b[1].x0 == 2 && r.b[1].x1 == 60 && r.b[1].y0 == 500 && r.b[1].y1 == 520, "zweites Band genau");
  check(r.changed == (uint32_t)(16 * 27 + 59 * 21) * 8, "Zahl geänderter Pixel");
  check(r.rows == 27 + 21, "Zahl geänderter Zeilen");
  diff::Band bx = r.box();
  check(bx.x0 == 2 && bx.x1 == 95 && bx.y0 == 4 && bx.y1 == 520, "umschließendes Rechteck");

  // nahe Felder (Lücke ≤ gap) gehören zu einem Band
  b = a;
  flip(b, 10, 100, 20, 110);
  flip(b, 30, 130, 40, 140);  // Lücke 19 Zeilen
  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  check(r.n == 1 && r.b[0].x0 == 10 && r.b[0].x1 == 40 && r.b[0].y0 == 100 && r.b[0].y1 == 140, "nahe Felder vereinigt");
  diff::compare(a.data(), b.data(), kRow, kRows, 10, 3, r);
  check(r.n == 2, "kleinere Lücke: getrennt");

  // mehr Felder als erlaubt: die mit der kleinsten Lücke werden vereinigt
  b = a;
  flip(b, 0, 0, 1, 1);
  flip(b, 0, 100, 1, 101);
  flip(b, 0, 140, 1, 141);  // kleinste Lücke zum vorigen
  flip(b, 0, 400, 1, 401);
  diff::compare(a.data(), b.data(), kRow, kRows, 5, 3, r);
  check(r.n == 3, "Höchstzahl Bänder eingehalten");
  check(r.b[1].y0 == 100 && r.b[1].y1 == 141, "kleinste Lücke vereinigt");
  diff::compare(a.data(), b.data(), kRow, kRows, 5, 1, r);
  check(r.n == 1 && r.b[0].y0 == 0 && r.b[0].y1 == 401, "ein Band: alles umschlossen");
  diff::compare(a.data(), b.data(), kRow, kRows, 5, 8, r);
  check(r.n == 4, "acht erlaubt: vier Bänder");

  // einzelnes Bit
  b = a;
  b[(size_t)7 * kRow + 50] ^= 0x10;
  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  check(r.n == 1 && r.changed == 1 && r.b[0].area() == 8, "ein Pixel: ein Byte breites Band");
  check(diff::changedPct(r, kTotal) == 1, "Prozent aufgerundet");

  // zeilenweiser Vergleich (wie aus der Datei) = ganzer Vergleich
  b = a;
  flip(b, 5, 50, 70, 300, 0x0F);
  diff::Result r2;
  diff::Differ d;
  d.begin(kRow, kRows, 24, 3);
  for (int y = 0; y < kRows; y++) d.row(y, &a[(size_t)y * kRow], &b[(size_t)y * kRow]);
  d.finish(r2);
  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  check(r2.n == r.n && r2.changed == r.changed && r2.b[0].y1 == r.b[0].y1, "zeilenweise = ganz");

  // Zeichenart
  diff::Policy p;
  p.total = kTotal;
  diff::Result none;
  check(diff::plan(none, p) == diff::NONE, "unverändert: nichts");

  b = a;
  flip(b, 80, 4, 95, 30);  // kleines Feld
  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  check(diff::plan(r, p) == diff::FULL, "ohne Teil/schnell: voll");
  p.partial = true;
  check(diff::plan(r, p) == diff::WINDOWS, "kleines Feld: Fenster");
  p.fast = true;
  check(diff::plan(r, p) == diff::FAST_WINDOWS, "schnell erlaubt: schnelle Fenster");
  p.partialN = p.partialMax;
  check(diff::plan(r, p) == diff::FAST, "zu viele Teilbilder: schnelle ganze Fläche");
  p.fastN = p.fastMax;
  check(diff::plan(r, p) == diff::FULL, "N schnelle Wechsel erreicht: voll");
  p.fastN = 0;
  p.ghost = p.ghostMax;
  check(diff::plan(r, p) == diff::FULL, "Geisterbild-Summe voll: voll");
  p.ghost = 0;
  p.fast = false;
  p.fieldOnly = true;
  check(diff::plan(r, p) == diff::NONE, "nur Feld, kein Fenster möglich: nichts");
  p.fieldOnly = false;
  p.partialN = 0;

  // ganze Seite neu (viele Pixel): voll, auch wenn schnell erlaubt
  b = a;
  flip(b, 0, 0, kRow - 1, kRows - 1);
  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  p.fast = true;
  check(diff::plan(r, p) == diff::FULL, "ganze Seite umgedreht: voll");
  // Seitenwechsel mit großer Fläche, aber wenigen Pixeln (Text): schnell
  b = a;
  for (int y = 40; y < 500; y += 3) flip(b, 2, y, 96, y, 0x11);
  diff::compare(a.data(), b.data(), kRow, kRows, 24, 3, r);
  check(diff::plan(r, p) == diff::FAST, "Textseite: schnell");
  check(diff::changedPct(r, kTotal) <= 40, "Textseite unter der Grenze");
  check(strcmp(diff::modeName(diff::FAST_WINDOWS), "schnelle Fenster") == 0, "Name der Zeichenart");

  printf("%s (%d Fehler)\n", fails ? "FEHLGESCHLAGEN" : "alles in Ordnung", fails);
  return fails ? 1 : 0;
}
